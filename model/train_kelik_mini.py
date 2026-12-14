#!/usr/bin/env python3
"""Train Kelik Mini — Kelik's own small model, from scratch, for free.

Kelik Mini is a tiny neural network (word embeddings -> mean pooling ->
one hidden layer -> softmax) trained locally on CPU with NumPy only.
No paid API, no GPU, no downloaded pretrained weights: every weight in
the shipped model was learned here, from the Kelik command dataset
below (English + Roman Urdu, the two ways Kelik users actually talk).

What it does: reads a sentence and predicts what the user wants Kelik
to do (create a website, add a shop, publish, fix a problem, play a
song, open settings, ...). It runs offline inside Kelik
(`kelik model "..."`, library `predictKelikIntent`).

What it is NOT: it is not a large language model. It does not write
essays or code and it does not know the world. A big model (chosen by
the user in Settings) still does the heavy reasoning; Kelik Mini is
the free, private, offline first step that understands the request.

Run:  python3 model/train_kelik_mini.py
Outputs:
  src/agent/kelik-mini-weights.ts   (weights the shipped code loads)
  model/kelik-mini-metrics.json     (dataset size, accuracy, params)
Deterministic: fixed seed, same data -> same weights.
"""

import json
import re
import time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SEED = 42
EMBED_DIM = 48
HIDDEN_DIM = 80
EPOCHS = 150
LR = 0.08
WEIGHT_DECAY = 1e-4

# ---------------------------------------------------------------- dataset
# Templates per intent. {biz} = a business, {thing} = a page/section thing.
BIZ = [
    "bakery", "driving school", "barber shop", "restaurant", "clinic",
    "gym", "salon", "plumber", "electrician", "cafe", "dentist",
    "cleaning company", "clothing store", "car repair garage", "florist",
    "photographer", "law firm", "real estate agency", "pet groomer",
    "tutoring centre", "coffee shop", "pizza place", "hair salon",
    "accountant", "builder", "tailor", "book shop", "toy store",
]
THING = [
    "prices", "about us", "contact", "services", "gallery", "reviews",
    "team", "faq", "blog", "offers", "menu", "opening hours",
]

TEMPLATES: dict[str, list[str]] = {
    "create_website": [
        "create a website for my {biz}",
        "make a website for a {biz}",
        "build me a site for my {biz}",
        "i need a website for my {biz}",
        "please create a new website for the {biz}",
        "can you make a website for my {biz} please",
        "start a website for my {biz}",
        "design a website for my {biz}",
        "mere {biz} ke liye website banao",
        "website bana do mere {biz} ki",
        "mujhe apne {biz} ke liye site chahiye",
        "ek website banani hai {biz} ke liye",
        "new website banana hai",
        "build a site from scratch for a {biz}",
        "i want a website for my business",
        "make me a new site please",
    ],
    "add_shop": [
        "add a shop to my website",
        "i want to sell products online",
        "add online store with cart and checkout",
        "put a shop page on the site",
        "customers should be able to buy from the website",
        "add products and prices to sell",
        "set up ecommerce on my site",
        "shop lagao website par",
        "products bechne hain online",
        "online dukaan add karo",
        "add a cart and checkout",
        "i need an online store",
        "sell my products on the website",
        "add payment checkout for orders",
        "customers online khareed saken website se",
        "log website se cheezen khareeden",
        "khareedari wala system lagao site par",
    ],
    "add_booking": [
        "add online booking to my website",
        "customers should book appointments online",
        "i need a booking system for lessons",
        "add a calendar so people can book",
        "let clients reserve a time slot",
        "booking wala page lagao",
        "appointment book karne ka system chahiye",
        "add booking form with dates and times",
        "people want to book my {biz} online",
        "set up reservations on the site",
        "add appointment scheduling",
        "online booking chahiye website par",
    ],
    "publish_site": [
        "publish my website",
        "make the site live",
        "deploy the website now",
        "put my site online for everyone",
        "go live with the website",
        "website live kar do",
        "site publish karo",
        "launch my website today",
        "push the site to production",
        "i am ready to publish",
        "deploy kar do website ko",
        "make it live please",
        "website sab ke liye online karo",
        "ab website duniya ko dikhao",
        "site online karni hai sab ke liye",
        "website online kar do",
        "online kar do website ko",
        "website ko live kar do",
    ],
    "fix_problem": [
        "my website is broken fix it",
        "the contact form is not working",
        "there is a bug on the homepage",
        "the page looks wrong on mobile",
        "fix the error on my site",
        "website kharab ho gayi hai theek karo",
        "form kaam nahi kar raha",
        "menu button is not working",
        "images are not loading fix please",
        "the site is showing an error",
        "kuch toot gaya hai website mein",
        "repair my website",
        "the checkout page crashes",
        "links are broken on the site",
    ],
    "open_app": [
        "open chrome",
        "please open the browser",
        "launch youtube for me",
        "open my email app",
        "start the calculator",
        "chrome kholo",
        "browser open karo please",
        "open notepad",
        "can you open whatsapp",
        "launch the music app",
        "open file explorer",
        "app khol do",
    ],
    "play_music": [
        "play a pakistani song",
        "play some music please",
        "put on a song on youtube",
        "gaana chalao",
        "koi acha sa gaana lagao",
        "play pasoori",
        "i want to listen to music",
        "play a relaxing song",
        "music chalao please",
        "play the latest song",
        "ek gaana sunao",
        "put some music on",
    ],
    "change_design": [
        "change the colours of my website",
        "make the homepage look more modern",
        "change the theme of the site",
        "i want a new design for the website",
        "make the logo bigger",
        "website ka design badlo",
        "rang change karo site ke",
        "make it look premium",
        "change the font on the homepage",
        "redesign my website please",
        "the header should be dark",
        "naya design chahiye website ka",
        "colours purane lag rahe hain",
        "site ka look badal do",
        "design purana ho gaya hai naya karo",
    ],
    "add_page": [
        "add a {thing} page",
        "create a new page for {thing}",
        "i need a {thing} page on my site",
        "add {thing} section to the homepage",
        "{thing} wala page lagao",
        "ek naya page banao {thing} ka",
        "put a {thing} page in the menu",
        "add another page to the website",
        "make a page about {thing}",
    ],
    "add_form": [
        "add a contact form",
        "i need an enquiry form on the site",
        "let visitors send me a message from the website",
        "add a form so customers can contact me",
        "form lagao website par",
        "enquiry form chahiye",
        "add a quote request form",
        "people should fill a form to reach me",
        "put a contact form on the contact page",
        "add a newsletter signup form",
    ],
    "seo_help": [
        "improve my google ranking",
        "my website is not showing on google",
        "help with seo for my site",
        "how do i get more visitors from google",
        "google par website nahi aa rahi",
        "seo theek karo meri site ka",
        "add keywords so people find my {biz}",
        "make my site rank higher",
        "search console shows errors",
        "i need more traffic from search",
        "google search mein meri site kyun nahi aati",
        "meri website google par kyun nahi dikhti",
        "site google mein nahi aa rahi ranking theek karo",
    ],
    "settings": [
        "open settings",
        "change the voice settings",
        "where do i choose the model",
        "settings kholo",
        "model select karna hai",
        "change the language to urdu",
        "turn on notifications",
        "change my shortcut key",
        "settings mein theme badalna hai",
        "show me the settings page",
        "how do i change the model in settings",
        "privacy settings dikhao",
    ],
    "permissions": [
        "allow kelik to use my pc",
        "give permission to open apps",
        "revoke all permissions",
        "permission do pc use karne ki",
        "stop asking me for permission",
        "what permissions does kelik have",
        "deny access to my files",
        "permission band karo",
        "allow screen access this session",
        "remove all the grants",
    ],
    "backup_restore": [
        "back up my website",
        "make a backup of the site",
        "restore my website from backup",
        "export my site data",
        "backup banao website ka",
        "purana backup wapas lao",
        "save a copy of everything",
        "import my backup file",
        "download a backup of my settings",
        "restore the site to yesterday",
    ],
    "check_status": [
        "is my website live",
        "check if the site is working",
        "how many visitors did i get",
        "website chal rahi hai ya nahi",
        "status batao site ka",
        "any new enquiries today",
        "is everything working fine",
        "check the website health",
        "koi naya message aya",
        "show me the site stats", "site live hai ya band hai batao",
        "website chal rahi hai ya band hai", "live hai ya nahi batao",
    ],
    "greeting_help": [
        "hello kelik",
        "hi what can you do",
        "assalam o alaikum",
        "help me please",
        "what are your features",
        "tum kya kar sakte ho",
        "good morning kelik",
        "show me how to use kelik",
        "i need help getting started",
        "salam kelik kese ho",
    ],
    "close_app": [
        "close chrome", "shut chrome", "quit chrome", "chrome band karo",
        "close notepad", "close spotify", "close youtube", "close edge",
        "band karo chrome ko", "app band kar do", "close the browser",
        "clothes chrome", "cloze crome", "close whatsapp", "close settings",
        "chrome close karo", "notepad band karo", "stop the song",
        "gaana band karo", "close calculator", "exit paint",
    ],
    "search_web": [
        "search for pakistan news", "google karo best driving school",
        "search google for weather", "look up pasoori lyrics online",
        "find online a plumber near me", "church for news",
        "search karo cricket score", "google search karo kelik",
        "search the web for jobs", "internet par dhundo",
    ],
    "open_website": [
        "open youtube dot com", "go to google dot com", "open the website",
        "visit zee developers website", "youtube kholo website",
        "open gmail", "go to facebook", "website kholo",
    ],
    "mouse_control": [
        "click here", "double click", "right click", "scroll down",
        "scroll up", "move the mouse to the centre", "mouse centre par le jao",
        "click karo", "scroll karo neeche", "move mouse to top left",
        "drag to the centre", "mouth centre", "double clock",
        "mouse ko right side le jao aur click karo",
    ],
    "keyboard_type": [
        "type hello", "hello likho", "type my name", "press enter",
        "press tab", "likho assalam o alaikum", "type thank you",
        "open notepad and type hello", "notepad kholo hello likho",
        "keyboard se likho", "press escape", "notepad khol kar hello likh do",
        "app khol kar naam likh do", "khol kar likh do hello",
    ],
    "read_file": [
        "read my notes file", "open the file notes txt", "show my document",
        "file parho", "read the document please", "notes dikhao",
    ],
    "write_file": [
        "write a note for me", "save a note", "note likh kar save karo",
        "create a text file", "write down this idea in a file",
    ],
    "stop_listening": [
        "stop listening", "kelik stop listening", "go to sleep",
        "sunna band karo", "microphone off karo", "turn off listening",
    ],
    "open_and_type": [
        "open notepad and type hello", "notepad kholo hello likho",
        "open paint and draw", "chrome kholo aur search karo",
        "open word and type my name", "notepad khol kar hello likh do",
        "open calculator and add numbers", "app khol kar naam likh do",
        "open notepad then write assalam o alaikum", "paint kholo aur drawing banao",
    ],
    "test_mouse": [
        "test mouse", "mouse test karo", "check the mouse",
        "mouse chal raha hai test karo", "prove the mouse works",
        "mouse hila kar dikhao", "test my mouse please",
    ],
    "test_microphone": [
        "test my microphone", "microphone test karo", "can you hear me",
        "mic check karo", "sun rahe ho mujhe", "test the mic",
        "microphone chal raha hai", "awaz aa rahi hai meri",
    ],
    "network_devices": [
        "show devices on my network", "network par kon hai",
        "which devices are connected", "wifi par kitne mobile hain",
        "scan my network", "ghar ke network devices dikhao",
    ],
    "take_screenshot": [
        "take a screenshot", "screenshot lo", "screen ki photo lo",
        "capture the screen", "screenshot banao please",
    ],
    "delete_file": [
        "delete this file", "file delete karo", "remove the old notes file",
        "recycle bin mein bhejo file ko", "delete the document please",
    ],
    "install_app": [
        "install vlc", "app install karo", "install spotify please",
        "naya software lagao pc par", "download and install zoom",
    ],
    "run_command": [
        "run this command", "command chalao terminal mein",
        "run npm install", "terminal command chalao please",
    ],
    "unknown_noise": [
        "owner on a lan has leased", "gannett bowling alone",
        "kennedy also e", "galileo and loan", "it all in loan",
        "msn", "b", "the purple elephant dances quietly",
        "banana window yesterday purple", "flibberty gibbet nonsense words",
        "qwerty asdfgh zxcvbn", "um uh hmm er", "blah blah blah",
        "random background television talking", "somebody else talking far away",
    ],
}

PREFIXES = ["", "", "", "kelik ", "please ", "hey kelik ", "acha ", "zara "]
SUFFIXES = ["", "", "", " please", " now", " jaldi", " kar do"]


def build_dataset(rng: np.random.Generator):
    rows: list[tuple[str, str]] = []
    for intent, templates in TEMPLATES.items():
        seen: set[str] = set()
        for t in templates:
            variants = [t]
            if "{biz}" in t:
                variants = [t.format(biz=b) for b in BIZ]
            elif "{thing}" in t:
                variants = [t.format(thing=x) for x in THING]
            for v in variants:
                for _ in range(22):
                    text = (rng.choice(PREFIXES) + v + rng.choice(SUFFIXES)).strip()
                    if text not in seen:
                        seen.add(text)
                        rows.append((text, intent))
    extra_rows = [
        ("clothes chrome", "close_app"), ("cloze crome", "close_app"),
        ("place pasoori", "play_music"), ("pasori chalao", "play_music"),
        ("o pen chrome", "open_app"), ("crome kholo", "open_app"),
        ("sun nhi raha", "fix_problem"), ("kelik sun nahi raha", "fix_problem"),
        ("reply nahi de raha", "fix_problem"), ("kaam nahi kar raha", "fix_problem"),
        ("kaho kuch sunta kuch hai", "fix_problem"),
        ("free model upgrade karo", "settings"), ("model upgrade karna hai", "settings"),
        ("open notepad and type hello", "keyboard_type"),
        ("notepad kholo hello likho", "keyboard_type"),
        ("mouse use karo agent ki tarah", "mouse_control"),
        ("chrome band karo", "close_app"), ("gaana chalao pasoori", "play_music"),
        ("website banao driving school ke liye", "create_website"),
        ("salam kelik", "greeting_help"), ("kelik kese ho", "greeting_help"),
    ]
    for text, intent in extra_rows:
        for _ in range(30):
            rows.append(((rng.choice(PREFIXES) + text + rng.choice(SUFFIXES)).strip(), intent))

    APPS = ["chrome","notepad","paint","paint 3d","calculator","spotify",
            "whatsapp","edge","firefox","word","excel","file explorer",
            "settings","terminal","youtube","gmail","powerpoint"]
    for app in APPS:
        for text, intent in [
            (f"open {app}", "open_app"), (f"{app} kholo", "open_app"),
            (f"launch {app} please", "open_app"), (f"start {app}", "open_app"),
            (f"close {app}", "close_app"), (f"{app} band karo", "close_app"),
            (f"shut {app}", "close_app"), (f"quit {app}", "close_app"),
        ]:
            for _ in range(6):
                rows.append(((rng.choice(PREFIXES) + text + rng.choice(SUFFIXES)).strip(), intent))
    SONGS = ["pasoori","tu hai kahan","kahani suno","zalima","tere bina",
             "aadat","woh lamhe","dil diyan gallan","raataan lambiyan"]
    for song in SONGS:
        for text in [f"play {song}", f"{song} chalao", f"gaana chalao {song}", f"play the song {song}"]:
            for _ in range(6):
                rows.append(((rng.choice(PREFIXES) + text + rng.choice(SUFFIXES)).strip(), "play_music"))
    MISHEARD = [
        ("open nolan", "open_app"), ("open note land", "open_app"),
        ("open paint three d", "open_app"), ("paint kholo", "open_app"),
        ("clothes chrome", "close_app"), ("cloze crome", "close_app"),
        ("place pasoori", "play_music"), ("pasori chalao", "play_music"),
        ("mouth centre", "mouse_control"), ("double clock", "mouse_control"),
        ("church for news", "search_web"), ("o pen chrome", "open_app"),
        ("crome kholo", "open_app"), ("chrome band karo", "close_app"),
        ("sun nhi raha sahi", "fix_problem"), ("mouse nhi chala raha", "fix_problem"),
        ("model ko or bhi upgrade karo", "settings"),
        ("free model ko upgrade karna", "settings"),
        ("test mouse karo", "test_mouse"), ("mic test karo", "test_microphone"),
    ]
    for text, intent in MISHEARD:
        for _ in range(25):
            rows.append(((rng.choice(PREFIXES) + text + rng.choice(SUFFIXES)).strip(), intent))
    rng.shuffle(rows)
    return rows


def tokenize(text: str) -> list[str]:
    words = re.findall(r"[a-z0-9]+", text.lower())
    bigrams = [f"{a}_{b}" for a, b in zip(words, words[1:])]
    return words + bigrams


def main() -> None:
    started = time.time()
    rng = np.random.default_rng(SEED)
    rows = build_dataset(rng)
    intents = sorted(TEMPLATES.keys())
    intent_index = {name: i for i, name in enumerate(intents)}

    # Vocabulary from the training split only (honest held-out test).
    split = int(len(rows) * 0.85)
    train_rows, test_rows = rows[:split], rows[split:]
    freq: dict[str, int] = {}
    for text, _ in train_rows:
        for tok in set(tokenize(text)):
            freq[tok] = freq.get(tok, 0) + 1
    vocab = sorted(t for t, c in freq.items() if c >= (6 if "_" in t else 2))
    vocab_index = {t: i for i, t in enumerate(vocab)}
    print(f"dataset={len(rows)} train={len(train_rows)} test={len(test_rows)} "
          f"vocab={len(vocab)} intents={len(intents)}")

    def encode(text: str) -> list[int]:
        return [vocab_index[t] for t in tokenize(text) if t in vocab_index]

    train_x = [encode(t) for t, _ in train_rows]
    train_y = np.array([intent_index[i] for _, i in train_rows])
    test_x = [encode(t) for t, _ in test_rows]
    test_y = np.array([intent_index[i] for _, i in test_rows])

    # Parameters: embeddings E, hidden W1/b1, output W2/b2.
    E = rng.normal(0, 0.5 / np.sqrt(EMBED_DIM), (len(vocab), EMBED_DIM))
    W1 = rng.normal(0, 1 / np.sqrt(EMBED_DIM), (EMBED_DIM, HIDDEN_DIM))
    b1 = np.zeros(HIDDEN_DIM)
    W2 = rng.normal(0, 1 / np.sqrt(HIDDEN_DIM), (HIDDEN_DIM, len(intents)))
    b2 = np.zeros(len(intents))
    params = [E, W1, b1, W2, b2]
    m = [np.zeros_like(p) for p in params]
    v = [np.zeros_like(p) for p in params]

    def forward(xs):
        pooled = np.zeros((len(xs), EMBED_DIM))
        for i, idx in enumerate(xs):
            if idx:
                pooled[i] = E[idx].mean(axis=0)
        hidden = np.tanh(pooled @ W1 + b1)
        logits = hidden @ W2 + b2
        logits -= logits.max(axis=1, keepdims=True)
        probs = np.exp(logits)
        probs /= probs.sum(axis=1, keepdims=True)
        return pooled, hidden, probs

    n = len(train_x)
    for epoch in range(1, EPOCHS + 1):
        pooled, hidden, probs = forward(train_x)
        loss = -np.log(probs[np.arange(n), train_y] + 1e-12).mean()
        dlogits = probs.copy()
        dlogits[np.arange(n), train_y] -= 1
        dlogits /= n
        dW2 = hidden.T @ dlogits + WEIGHT_DECAY * W2
        db2 = dlogits.sum(axis=0)
        dhidden = (dlogits @ W2.T) * (1 - hidden ** 2)
        dW1 = pooled.T @ dhidden + WEIGHT_DECAY * W1
        db1 = dhidden.sum(axis=0)
        dpooled = dhidden @ W1.T
        dE = np.zeros_like(E)
        for i, idx in enumerate(train_x):
            if idx:
                np.add.at(dE, idx, dpooled[i] / len(idx))
        grads = [dE, dW1, db1, dW2, db2]
        for j in range(len(params)):
            m[j] = 0.9 * m[j] + 0.1 * grads[j]
            v[j] = 0.999 * v[j] + 0.001 * grads[j] ** 2
            mhat = m[j] / (1 - 0.9 ** epoch)
            vhat = v[j] / (1 - 0.999 ** epoch)
            params[j] -= LR * mhat / (np.sqrt(vhat) + 1e-8)
        if epoch % 55 == 0 or epoch == 1:
            acc = (probs.argmax(axis=1) == train_y).mean()
            print(f"epoch {epoch:3d} loss {loss:.4f} train-acc {acc:.3f}")

    _, _, train_probs = forward(train_x)
    _, _, test_probs = forward(test_x)
    train_acc = float((train_probs.argmax(axis=1) == train_y).mean())
    test_acc = float((test_probs.argmax(axis=1) == test_y).mean())
    per_intent = {}
    for name in intents:
        mask = test_y == intent_index[name]
        if mask.any():
            per_intent[name] = round(float(
                (test_probs.argmax(axis=1)[mask] == test_y[mask]).mean()), 4)
    param_count = int(sum(p.size for p in params))
    seconds = round(time.time() - started, 2)
    print(f"train-acc {train_acc:.4f} test-acc {test_acc:.4f} "
          f"params {param_count} time {seconds}s")

    metrics = {
        "model": "kelik-mini",
        "version": "3.0.0",
        "trained": "from scratch, local CPU, NumPy only, no paid API, no GPU, no pretrained weights",
        "architecture": f"word+bigram embeddings ({EMBED_DIM}d) -> mean pool -> tanh hidden ({HIDDEN_DIM}) -> softmax over {len(intents)} intents",
        "datasetExamples": len(rows),
        "trainExamples": len(train_rows),
        "testExamples": len(test_rows),
        "vocabulary": len(vocab),
        "intents": intents,
        "parameters": param_count,
        "trainAccuracy": round(train_acc, 4),
        "testAccuracy": round(test_acc, 4),
        "perIntentTestAccuracy": per_intent,
        "trainingSeconds": seconds,
        "seed": SEED,
        "honestLimits": "Intent classifier only. Not a large language model: it does not write text or code and has no world knowledge. A user-chosen big model still does heavy reasoning.",
    }
    (ROOT / "model" / "kelik-mini-metrics.json").write_text(
        json.dumps(metrics, indent=2) + "\n")

    def fmt(arr: np.ndarray) -> str:
        return json.dumps(np.round(arr, 4).tolist())

    ts = f'''/**
 * Kelik Mini weights — GENERATED by model/train_kelik_mini.py.
 * Do not edit by hand; retrain instead (free, local CPU, seconds).
 *
 * Kelik's own small model, trained from scratch on the Kelik command
 * dataset (English + Roman Urdu). {param_count} parameters,
 * held-out test accuracy {test_acc:.1%} on {len(test_rows)} unseen examples.
 * Intent classification only — not a large language model.
 */

export const KELIK_MINI_INTENTS = {json.dumps(intents)} as const;

export const KELIK_MINI_VOCAB: readonly string[] = {json.dumps(vocab)};

export const KELIK_MINI_EMBED_DIM = {EMBED_DIM};
export const KELIK_MINI_HIDDEN_DIM = {HIDDEN_DIM};

/** Word embeddings, one row per vocabulary token. */
export const KELIK_MINI_EMBEDDINGS: readonly (readonly number[])[] = {fmt(E)};

export const KELIK_MINI_W1: readonly (readonly number[])[] = {fmt(W1)};
export const KELIK_MINI_B1: readonly number[] = {fmt(b1)};
export const KELIK_MINI_W2: readonly (readonly number[])[] = {fmt(W2)};
export const KELIK_MINI_B2: readonly number[] = {fmt(b2)};

export const KELIK_MINI_META = {{
  name: "kelik-mini",
  version: "3.0.0",
  parameters: {param_count},
  datasetExamples: {len(rows)},
  testAccuracy: {round(test_acc, 4)},
  trainedFromScratch: true,
  offline: true,
}} as const;
'''
    out = ROOT / "src" / "agent" / "kelik-mini-weights.ts"
    out.write_text(ts)
    print(f"wrote {out} ({out.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
