#!/usr/bin/env python3
"""Generate Kelik Mini browser-intent dataset (SYNTHETIC, 2026-12-15).

Own labeled data: kaam/cheez/jagah = action/target/place.
Mind2Web/WebLINX have no such labels and no Roman Urdu, so this is built
from Zain-style command templates. Synthetic only — no user data, no
scraped data. Deterministic: same script -> same files.

Split: grouped by template family (near-duplicates share a group and
never leak across train/test). A seed is searched deterministically
until test is 18-22% and every action+lang appears in both splits.

Regenerate:  python3 browser-intent-ur-generate.py
Outputs:     browser-intent-ur-2026-12-15.jsonl        (all rows)
             browser-intent-ur-2026-12-15.train.jsonl
             browser-intent-ur-2026-12-15.test.jsonl
             browser-intent-ur-2026-12-15.README.md
"""
import hashlib, json, collections, pathlib

OUT = pathlib.Path(__file__).parent
BASE = "browser-intent-ur-2026-12-15"

SITES = ["youtube", "facebook", "google", "instagram", "gmail", "tiktok",
         "netflix", "spotify", "whatsapp web", "x"]
QUERIES = ["dhoom", "imran khan", "best hotel lahore", "cricket match live",
           "biryani recipe", "karachi weather", "psl highlights",
           "sasta mobile", "driving school manchester", "nawaz sharif news"]
SONGS = ["dhoom", "tum hi ho", "pasoori", "coke studio", "arijit singh",
         "atif aslam", "purana gaana", "naat"]
CLICKS = [("subscribe button", "subscribe"), ("sign in", "sign in"),
          ("live", "live"), ("koi bhi video", "any video"),
          ("pehli video", "first video"), ("login button", "login"),
          ("search button", "search"), ("play button", "play"),
          ("bell icon", "bell"), ("profile", "profile"),
          ("settings", "settings"), ("next button", "next"),
          ("back button", "back"), ("youtube logo", "youtube logo"),
          ("google play", "google play"), ("download button", "download")]
APPS = ["chrome", "paint", "calculator", "notepad", "settings",
        "file explorer", "word", "vs code"]
FIELDS = ["email", "naam", "phone number", "address", "username", "sheher"]

rows = []
def add(group, text, lang, action, target, place, slots=None):
    rows.append({"text": text, "lang": lang, "action": action,
                 "target": target, "place": place,
                 "slots": slots or {}, "group": group, "synthetic": True})

# ---------- goto ----------
for s in SITES:
    add("goto-ru-1", f"{s} kholo", "roman-urdu", "goto", s, "kelik-browser", {"site": s})
    add("goto-ru-2", f"{s} par jao", "roman-urdu", "goto", s, "kelik-browser", {"site": s})
    add("goto-en-1", f"open {s}", "english", "goto", s, "kelik-browser", {"site": s})
    add("goto-en-2", f"go to {s}", "english", "goto", s, "kelik-browser", {"site": s})
    add("goto-mx-1", f"open {s} karo", "mixed", "goto", s, "kelik-browser", {"site": s})
    add("goto-ru-chrome", f"mere chrome mein {s} kholo", "roman-urdu", "goto", s, "chrome", {"site": s})
    add("goto-ru-kelik", f"kelik browser mein {s} kholo", "roman-urdu", "goto", s, "kelik-browser", {"site": s})
    add("goto-en-chrome", f"open {s} in my chrome", "english", "goto", s, "chrome", {"site": s})
    add("goto-ur-1", f"{s} کھولو", "urdu", "goto", s, "kelik-browser", {"site": s})
    add("goto-ur-2", f"{s} پر جاؤ", "urdu", "goto", s, "kelik-browser", {"site": s})
    add("goto-ur-chrome", f"میرے کروم میں {s} کھولو", "urdu", "goto", s, "chrome", {"site": s})
# login/registration pages = goto, not write-file (Zain trap)
for s in ["facebook", "gmail", "instagram", "youtube", "tiktok"]:
    add("goto-reg-ru", f"{s} registration kholo", "roman-urdu", "goto", f"{s} registration", "kelik-browser", {"site": s, "page": "registration"})
    add("goto-reg-en", f"{s} registration", "english", "goto", f"{s} registration", "kelik-browser", {"site": s, "page": "registration"})
    add("goto-reg-misspell", f"{s} regitration", "mixed", "goto", f"{s} registration", "kelik-browser", {"site": s, "page": "registration"})
    add("goto-login-ru", f"{s} login page kholo", "roman-urdu", "goto", f"{s} login", "kelik-browser", {"site": s, "page": "login"})
    add("goto-signup-ru", f"{s} par account banao", "roman-urdu", "goto", f"{s} signup", "kelik-browser", {"site": s, "page": "signup"})

# ---------- open-app (chrome kholo = ONLY this) ----------
for a in APPS:
    add("app-ru-1", f"{a} kholo", "roman-urdu", "open-app", a, "pc", {"app": a})
    add("app-en-1", f"open {a}", "english", "open-app", a, "pc", {"app": a})
    add("app-ru-2", f"pc par {a} kholo", "roman-urdu", "open-app", a, "pc", {"app": a})
    add("app-ur-1", f"{a} کھولو", "urdu", "open-app", a, "pc", {"app": a})
add("app-chrome-only", "chrome kholo bas", "roman-urdu", "open-app", "chrome", "pc", {"app": "chrome"})
add("app-browser-ru", "browser kholo", "roman-urdu", "open-app", "kelik browser", "kelik-browser", {"app": "kelik browser"})
add("app-browser-en", "open browser", "english", "open-app", "kelik browser", "kelik-browser", {"app": "kelik browser"})
add("app-browser-kelik", "kelik browser kholo", "roman-urdu", "open-app", "kelik browser", "kelik-browser", {"app": "kelik browser"})

# ---------- click ----------
for label, tgt in CLICKS:
    add("click-ru-1", f"{label} par click karo", "roman-urdu", "click", tgt, "kelik-browser", {"element": tgt})
    add("click-en-1", f"click {label}", "english", "click", tgt, "kelik-browser", {"element": tgt})
    add("click-en-2", f"click the {label}", "english", "click", tgt, "kelik-browser", {"element": tgt})
    add("click-mx-1", f"click {label} karo", "mixed", "click", tgt, "kelik-browser", {"element": tgt})
    add("click-ru-chrome", f"mere chrome mein {label} par click karo", "roman-urdu", "click", tgt, "chrome", {"element": tgt})
    add("click-ru-kelik", f"kelik browser mein {label} dabao", "roman-urdu", "click", tgt, "kelik-browser", {"element": tgt})
    add("click-ur-1", f"{label} پر کلک کرو", "urdu", "click", tgt, "kelik-browser", {"element": tgt})
    add("click-ru-site", f"youtube mein {label} par click karo", "roman-urdu", "click", tgt, "kelik-browser", {"element": tgt, "site": "youtube"})
# Zain exact traps
add("click-trap-1", "click subscribe button", "english", "click", "subscribe", "kelik-browser", {"element": "subscribe"})
add("click-trap-2", "click any video", "english", "click", "any video", "kelik-browser", {"element": "any video"})
add("click-trap-3", "click live", "english", "click", "live", "kelik-browser", {"element": "live"})
add("click-trap-4", "click sign in", "english", "click", "sign in", "kelik-browser", {"element": "sign in"})
add("click-trap-5", "click sign in button in kelik browser", "english", "click", "sign in", "kelik-browser", {"element": "sign in"})
add("click-trap-6", "live par click karo", "roman-urdu", "click", "live", "kelik-browser", {"element": "live"})
add("click-trap-7", "show mouse", "english", "click", "mouse test", "kelik-browser", {"element": "mouse test"})
add("click-trap-8", "mouse dikhao", "roman-urdu", "click", "mouse test", "kelik-browser", {"element": "mouse test"})

# ---------- type (incl. form fill; chrome mention = place, NOT open) ----------
for q in QUERIES:
    add("type-ru-search", f"search mein {q} likho", "roman-urdu", "type", "search box", "kelik-browser", {"query": q, "field": "search"})
    add("type-en-search", f"type {q} in search", "english", "type", "search box", "kelik-browser", {"query": q, "field": "search"})
    add("type-mx-search", f"search mein {q} type karo", "mixed", "type", "search box", "kelik-browser", {"query": q, "field": "search"})
    add("type-ur-search", f"سرچ میں {q} لکھو", "urdu", "type", "search box", "kelik-browser", {"query": q, "field": "search"})
for f in FIELDS:
    add("type-ru-field", f"form mein {f} likh do", "roman-urdu", "type", "form", "kelik-browser", {"form": True, "field": f})
    add("type-en-field", f"fill the {f} field", "english", "type", "form", "kelik-browser", {"form": True, "field": f})
    add("type-ru-field-chrome", f"mere chrome pe form mein {f} likho", "roman-urdu", "type", "form", "chrome", {"form": True, "field": f})
    add("type-ur-field", f"فارم میں {f} لکھ دو", "urdu", "type", "form", "kelik-browser", {"form": True, "field": f})
for s in ["facebook", "gmail", "instagram"]:
    add("type-form-site", f"{s} ka form bharo", "roman-urdu", "type", "form", "kelik-browser", {"form": True, "site": s})
    add("type-form-site-en", f"fill the {s} form", "english", "type", "form", "kelik-browser", {"form": True, "site": s})
add("type-trap-1", "mere chrome pe form bharo", "roman-urdu", "type", "form", "chrome", {"form": True})
add("type-trap-2", "chrome mein jao aur form fill karo", "roman-urdu", "type", "form", "chrome", {"form": True})
add("type-trap-3", "tum mere chrome pe jao wahan form bana hua hai usko fill karo", "roman-urdu", "type", "form", "chrome", {"form": True})
add("type-trap-4", "kelik browser mein form bharo email likho", "roman-urdu", "type", "form", "kelik-browser", {"form": True, "field": "email"})
add("type-trap-5", "میرے کروم پر فارم بھرو", "urdu", "type", "form", "chrome", {"form": True})
add("type-trap-6", "type dhoom in search", "english", "type", "search box", "kelik-browser", {"query": "dhoom", "field": "search"})

# ---------- search (jo bola wo search, prompt nahi) ----------
for q in QUERIES:
    add("search-ru-1", f"{q} search karo", "roman-urdu", "search", q, "kelik-browser", {"query": q})
    add("search-en-1", f"search {q}", "english", "search", q, "kelik-browser", {"query": q})
    add("search-ru-2", f"google par {q} dhundo", "roman-urdu", "search", q, "kelik-browser", {"query": q, "site": "google"})
    add("search-ru-chrome", f"mere chrome mein {q} search karo", "roman-urdu", "search", q, "chrome", {"query": q})
    add("search-mx-1", f"youtube par {q} search karo", "mixed", "search", q, "kelik-browser", {"query": q, "site": "youtube"})
    add("search-ur-1", f"{q} تلاش کرو", "urdu", "search", q, "kelik-browser", {"query": q})
    add("search-ru-3", f"{q} ke bare mein internet par dekho", "roman-urdu", "search", q, "kelik-browser", {"query": q})
for s in SITES:
    add("search-site-ru", f"{s} search karo", "roman-urdu", "search", s, "kelik-browser", {"query": s})
    add("search-site-misspell", f"searh {s}", "mixed", "search", s, "kelik-browser", {"query": s})
    add("search-site-en", f"search for {s}", "english", "search", s, "kelik-browser", {"query": s})

# ---------- scroll ----------
for d_ru, d_en, d_ur, direction in [("neeche", "down", "نیچے", "down"),
                                    ("upar", "up", "اوپر", "up")]:
    add(f"scroll-ru-{direction}", f"{d_ru} scroll karo", "roman-urdu", "scroll", "page", "kelik-browser", {"direction": direction})
    add(f"scroll-en-{direction}", f"scroll {d_en}", "english", "scroll", "page", "kelik-browser", {"direction": direction})
    add(f"scroll-ru2-{direction}", f"page {d_ru} karo", "roman-urdu", "scroll", "page", "kelik-browser", {"direction": direction})
    add(f"scroll-ur-{direction}", f"صفحہ {d_ur} کرو", "urdu", "scroll", "page", "kelik-browser", {"direction": direction})
    add(f"scroll-chrome-{direction}", f"mere chrome mein {d_ru} scroll karo", "roman-urdu", "scroll", "page", "chrome", {"direction": direction})
    add(f"scroll-mx-{direction}", f"scroll {d_en} karo", "mixed", "scroll", "page", "kelik-browser", {"direction": direction})
for s in SITES:
    add("scroll-site-ru", f"{s} par neeche scroll karo", "roman-urdu", "scroll", "page", "kelik-browser", {"direction": "down", "site": s})
    add("scroll-site-en", f"scroll down on {s}", "english", "scroll", "page", "kelik-browser", {"direction": "down", "site": s})

# ---------- play ----------
for song in SONGS:
    add("play-ru-1", f"{song} chalao", "roman-urdu", "play", song, "kelik-browser", {"song": song})
    add("play-en-1", f"play {song}", "english", "play", song, "kelik-browser", {"song": song})
    add("play-ru-chrome", f"{song} mere chrome mein chalao", "roman-urdu", "play", song, "chrome", {"song": song})
    add("play-en-chrome", f"play {song} in my chrome", "english", "play", song, "chrome", {"song": song})
    add("play-ur-1", f"{song} چلاؤ", "urdu", "play", song, "kelik-browser", {"song": song})
    add("play-mx-1", f"{song} play karo", "mixed", "play", song, "kelik-browser", {"song": song})
add("play-trap-1", "gaana chalao", "roman-urdu", "play", "song", "kelik-browser", {"song": "any"})
add("play-trap-2", "koi bhi video chalao", "roman-urdu", "play", "any video", "kelik-browser", {"video": "any"})
add("play-trap-3", "play a song in my chrome", "english", "play", "song", "chrome", {"song": "any"})
add("play-trap-4", "کوئی بھی ویڈیو چلاؤ", "urdu", "play", "any video", "kelik-browser", {"video": "any"})
add("play-trap-5", "youtube par koi gaana laga do", "roman-urdu", "play", "song", "kelik-browser", {"song": "any", "site": "youtube"})

# ---------- ask (ambiguous / password / permission -> ask_user) ----------
asks = [
    ("password bhi tum likh doge", "roman-urdu", "password"),
    ("chrome mein form bharun password bhi likh dun", "roman-urdu", "password"),
    ("otp main likhun ya tum", "roman-urdu", "otp"),
    ("card number dal dun", "roman-urdu", "card"),
    ("wo wala kholo", "roman-urdu", "ambiguous"),
    ("kuch chalao", "roman-urdu", "ambiguous"),
    ("us par click karo", "roman-urdu", "ambiguous"),
    ("ye bhej dun usko", "roman-urdu", "send-message"),
    ("delete kar dun ye", "roman-urdu", "delete"),
    ("khareed lun ye wala", "roman-urdu", "purchase"),
    ("should i enter the password too", "english", "password"),
    ("which one should i open", "english", "ambiguous"),
    ("پاس ورڈ بھی لکھ دوں", "urdu", "password"),
    ("وہ والا کھولو", "urdu", "ambiguous"),
    ("konsa wala kholun chrome wala ya kelik wala", "roman-urdu", "ambiguous"),
    ("form bhar dun ya pehle tum dekho ge", "roman-urdu", "permission"),
]
for i, (t, lang, reason) in enumerate(asks):
    add(f"ask-{i}", t, lang, "ask", reason, "none", {"reason": reason})
for s in SITES:
    add("ask-site", f"{s} chrome mein kholun ya kelik browser mein", "roman-urdu", "ask", "place", "none", {"reason": "place", "site": s})

# ---------- none (chrome mention in question/discussion, chat) ----------
nones = [
    ("chrome slow kyun hai", "roman-urdu"),
    ("tum chrome use karte ho", "roman-urdu"),
    ("kisi bhi message main chrome ka nam lo to sirf chrome kholta hai", "roman-urdu"),
    ("chrome ka naam lene se sirf chrome khul jata hai ye galat hai", "roman-urdu"),
    ("chrome behtar hai ya firefox", "roman-urdu"),
    ("mera chrome hang ho raha hai", "roman-urdu"),
    ("why is chrome slow", "english"),
    ("do you use chrome", "english"),
    ("chrome is my favourite browser", "english"),
    ("کروم سست کیوں ہے", "urdu"),
    ("تم کروم استعمال کرتے ہو", "urdu"),
    ("assalamualaikum", "roman-urdu"),
    ("shukriya", "roman-urdu"),
    ("tum kaun ho", "roman-urdu"),
    ("who are you", "english"),
    ("thank you", "english"),
    ("theek hai", "roman-urdu"),
    ("aaj mausam kesa hai", "roman-urdu"),
    ("learning mein list ban rahi hai behtari nahi ho rahi", "roman-urdu"),
    ("cursor nazar nahi aa raha", "roman-urdu"),
    ("facebook ka form khula hua hai", "roman-urdu"),
    ("youtube par video chal rahi hai", "roman-urdu"),
]
for i, (t, lang) in enumerate(nones):
    add(f"none-{i}", t, lang, "none", "none", "none", {})
for s in SITES:
    add("none-site-q", f"{s} kesa hai", "roman-urdu", "none", "none", "none", {"site": s})
    add("none-site-en", f"is {s} good", "english", "none", "none", "none", {"site": s})

# ---------- balance top-ups ----------
MORE_APPS = ["excel", "powerpoint", "photoshop", "spotify app", "whatsapp",
             "telegram", "zoom", "vlc", "camera", "photos"]
for a in MORE_APPS:
    add("app2-ru", f"{a} kholo", "roman-urdu", "open-app", a, "pc", {"app": a})
    add("app2-en", f"open {a}", "english", "open-app", a, "pc", {"app": a})
    add("app2-ur", f"{a} کھولو", "urdu", "open-app", a, "pc", {"app": a})
for s in SITES:
    add("scroll2-ru", f"{s} mein upar scroll karo", "roman-urdu", "scroll", "page", "kelik-browser", {"direction": "up", "site": s})
    add("scroll2-chrome", f"chrome mein {s} neeche karo", "roman-urdu", "scroll", "page", "chrome", {"direction": "down", "site": s})
    add("ask2-place", f"{s} ka password main likhun", "roman-urdu", "ask", "password", "none", {"reason": "password", "site": s})
    add("none2-stmt", f"main {s} roz use karta hun", "roman-urdu", "none", "none", "none", {"site": s})
    add("none2-q-ur", f"{s} کیسا ہے", "urdu", "none", "none", "none", {"site": s})
    add("type2-site", f"{s} par apna email likho", "roman-urdu", "type", "form", "kelik-browser", {"form": True, "field": "email", "site": s})
for song in SONGS:
    add("play2-ru", f"youtube par {song} laga do", "roman-urdu", "play", song, "kelik-browser", {"song": song, "site": "youtube"})
    add("play2-ur", f"{song} کا گانا چلاؤ", "urdu", "play", song, "kelik-browser", {"song": song})

# ---------- dedupe ----------
seen, uniq = set(), []
for r in rows:
    k = r["text"].strip().lower()
    if k in seen:
        continue
    seen.add(k); uniq.append(r)
rows = uniq

# ---------- grouped split ----------
groups = sorted({r["group"] for r in rows})
actions = {r["action"] for r in rows}; langs = {r["lang"] for r in rows}
chosen = None
for seed in range(10000):
    test_groups = {g for g in groups
                   if int(hashlib.md5(f"{seed}:{g}".encode()).hexdigest(), 16) % 5 == 0}
    test = [r for r in rows if r["group"] in test_groups]
    train = [r for r in rows if r["group"] not in test_groups]
    ratio = len(test) / len(rows)
    test_action = collections.Counter(r["action"] for r in test)
    test_lang = collections.Counter(r["lang"] for r in test)
    if (0.18 <= ratio <= 0.22
            and {r["action"] for r in test} == actions
            and {r["action"] for r in train} == actions
            and {r["lang"] for r in test} == langs
            and {r["lang"] for r in train} == langs
            and min(test_action.values()) >= 4
            and min(test_lang.values()) >= 8):
        chosen = (seed, train, test); break
assert chosen, "no seed satisfied split constraints"
seed, train, test = chosen

def dump(path, data):
    with open(path, "w", encoding="utf-8") as f:
        for r in data:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")

dump(OUT / f"{BASE}.jsonl", rows)
dump(OUT / f"{BASE}.train.jsonl", train)
dump(OUT / f"{BASE}.test.jsonl", test)

def counts(data, key):
    return dict(sorted(collections.Counter(r[key] for r in data).items()))

readme = f"""# Kelik Mini browser-intent dataset — Roman Urdu / Urdu / English (2026-12-15)

**Synthetic data**, built from Zain-style command templates. No user data,
no scraped data, nothing downloaded. Built because Mind2Web/WebLINX have
no kaam/cheez/jagah (action/target/place) labels and no Roman Urdu.

Row: `{{text, lang, action, target, place, slots, group, synthetic}}`
- lang: roman-urdu | urdu | english | mixed
- action: goto | click | type | scroll | search | play | open-app | ask | none
  (form fill = `type` with `slots.form=true`; password/OTP/card/purchase/
  delete/send/ambiguous = `ask`)
- place: kelik-browser | chrome | pc | none
  (Chrome mentioned as destination = place only, never the action;
  "chrome kholo" alone = open-app; Chrome in a question = none)

## Counts
- total: {len(rows)}  train: {len(train)}  test: {len(test)} (seed {seed})
- action (all): {counts(rows, 'action')}
- lang (all): {counts(rows, 'lang')}
- place (all): {counts(rows, 'place')}
- action (test): {counts(test, 'action')}
- lang (test): {counts(test, 'lang')}

Split is grouped by template family (`group` field): near-duplicates
share a group and never leak across train/test. Test = 20% target.

## Regenerate
`python3 browser-intent-ur-generate.py` (deterministic, stdlib only)

## Limits
Template-synthetic: phrasing variety is bounded by the templates, and
slot values (sites/songs/queries) repeat. Real value comes from Kelik's
own masked logs {{instruction, page_snapshot, action, result, success}}
added over time. Do not judge a model on this test split alone.
"""
(OUT / f"{BASE}.README.md").write_text(readme, encoding="utf-8")
print(f"total={len(rows)} train={len(train)} test={len(test)} seed={seed}")
print("action", counts(rows, "action"))
print("lang", counts(rows, "lang"))
print("place", counts(rows, "place"))
print("test action", counts(test, "action"))
print("test lang", counts(test, "lang"))
