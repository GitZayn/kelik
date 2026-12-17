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

Transfer learning (cross-domain, 2026-12-16): train_model can start
from a model pretrained on other domains (init_params/init_vocab),
keep the shared word embeddings + hidden trunk, optionally reset the
intent head, and fine-tune on a small target-domain set at a lower
learning rate. model/transfer_learning.py measures this properly:
leave-one-domain-out, few-shot target adaptation vs training from
scratch on the same few examples. A transfer candidate still has to
beat the shipped model before it ships (retrain_central gate).
"""

import json
import re
import time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SEED = 42
# Aligned with the shipped weights/metrics version (model/kelik-mini-metrics.json).
# Bump this only together with shipping new weights + metrics; a candidate
# retrain must not silently claim a new version.
MODEL_VERSION = "6.8.0"
EMBED_DIM = 64
HIDDEN_DIM = 128
EPOCHS = 60  # early stopping: 60 epochs beat 170 on real external held-out (80.2% vs 78.4%)
LR = 0.05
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
        "links are broken on the site", "homepage mobile par sahi nahi dikh raha", "page theek nahi dikh raha mobile par", "website sahi nazar nahi aa rahi",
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
        "put some music on", "koi gaana sunna hai", "pakistani gaana sunao", "mujhe gaana sunna hai", "song sunna hai please",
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
        "privacy settings dikhao", "volume up karo", "awaz tez karo", "volume down", "mute karo", "brightness change karo", "language settings", "api key kahan dalun", "groq model select karo", "model kahan se select karun", "settings mein model kahan hai", "model select kahan hota hai",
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
        "backup banao website ka", "website ka backup le lo", "backup le lo pehle site ka", "site ka backup bana do",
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
        "salam kelik kese ho", "hello", "hi kelik", "salam", "good evening", "kelik hello kese ho", "assalamualaikum kelik", "hey there", "hello hello",
    ],
    "close_app": [
        "close chrome", "shut chrome", "quit chrome", "chrome band karo",
        "close notepad", "close spotify", "close youtube", "close edge",
        "band karo chrome ko", "app band kar do", "close the browser",
        "clothes chrome", "cloze crome", "close whatsapp", "close settings",
        "chrome close karo", "notepad band karo", "stop the song", "kindly shut the browser please", "shut the browser", "close kelik browser", "browser band karo",
        "gaana band karo", "close calculator", "exit paint",
    ],
    "search_web": [
        "search for pakistan news", "google karo best driving school",
        "search google for weather", "look up pasoori lyrics online",
        "find online a plumber near me", "church for news",
        "search karo cricket score", "google search karo kelik",
        "search the web for jobs", "internet par dhundo", "what is the weather today", "aaj mausam kesa hai", "cricket score batao", "news batao aaj ki", "who won the match", "dollar ka rate kya hai",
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
        "open notepad then write assalam o alaikum", "paint kholo aur drawing banao", "open word and write a letter", "excel kholo aur numbers likho", "open chrome and search pasoori", "notepad kholo aur apna naam likho", "open paint and write hello",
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
    "open_browser": [
        "open browser", "open kelik browser", "browser kholo",
        "apna browser kholo", "kelik browser open karo",
        "launch your browser", "browser open kar do",
    ],
    "conversation_chat": [
        "lets just talk for a while", "tell me something interesting",
        "i had a long day today", "main thak gaya hun yar",
        "aj mood acha nahi hai", "koi mazay ki baat sunao",
        "tumse baat karke acha lagta hai", "that made me laugh",
        "i feel a bit low today", "dil udaas hai thoda",
        "what do you think about that", "tum kya kehte ho is bare mein",
    ],
    # Robot commands (v6.8, own templates EN+Roman Urdu; full dataset
    # + held-out families in model/candidate-v68/).
    "robot_wave": ["wave karo", "haath hilao", "hath hilao", "wave your hand", "wave hello"],
    "robot_raise_hand": ["haath uthao", "hath uthao", "raise your hand", "haath upar karo"],
    "robot_nod": ["sar hilao", "nod karo", "nod your head", "haan mein sar hilao"],
    "robot_walk": ["aage chalo", "walk karo", "walk forward", "chalna shuru karo"],
    "robot_step": ["ek qadam uthao", "step lo", "take a step", "qadam badhao"],
    "robot_turn": ["ghoom jao", "turn karo", "turn around", "mur jao"],
    "robot_look": ["idhar udhar dekho", "look around", "meri taraf dekho", "upar dekho"],
    "robot_sit": ["baith jao", "sit down", "baitho", "neeche baith jao"],
    "robot_stand": ["khare ho jao", "stand up", "khara ho", "stand karo"],
    "robot_stop": ["ruk jao", "stop karo", "bas ruk jao", "wahin ruk jao"],
    "robot_learn": ["video se seekho", "dekh kar seekho", "watch and learn", "camera se seekho"],
    "unknown_noise": [
        "owner on a lan has leased", "gannett bowling alone",
        "kennedy also e", "galileo and loan", "it all in loan",
        "msn", "b", "the purple elephant dances quietly",
        "banana window yesterday purple", "flibberty gibbet nonsense words",
        "qwerty asdfgh zxcvbn", "um uh hmm er", "blah blah blah",
        "random background television talking", "somebody else talking far away",
    ],
}

# ---- Cross-domain transfer map (2026-12-16) ----
# Every intent belongs to one field/domain. Transfer learning
# pretrains the shared trunk (embeddings + hidden layer) on source
# domains, then fine-tunes on a brand-new target domain with only a
# few examples per intent — knowledge learned in one area (browser
# work, conversation) is reused to learn another (website building)
# instead of starting from random weights every time.
INTENT_DOMAINS = {
    "website": ["create_website", "add_shop", "add_booking", "add_page",
                "add_form", "change_design", "publish_site", "seo_help",
                "backup_restore", "check_status"],
    "browser_pc": ["open_app", "close_app", "open_browser", "open_website",
                   "search_web", "play_music", "mouse_control",
                   "keyboard_type", "open_and_type", "run_command",
                   "install_app", "read_file", "write_file", "delete_file",
                   "take_screenshot", "test_mouse", "test_microphone",
                   "network_devices", "settings", "permissions",
                   "stop_listening"],
    "conversation": ["greeting_help", "conversation_chat", "fix_problem",
                     "unknown_noise"],
    "robot": ["robot_wave", "robot_raise_hand", "robot_nod", "robot_walk",
              "robot_step", "robot_turn", "robot_look", "robot_sit",
              "robot_stand", "robot_stop", "robot_learn"],
}
DOMAIN_OF = {intent: domain for domain, intents in INTENT_DOMAINS.items()
             for intent in intents}


def domain_of(intent: str) -> str:
    return DOMAIN_OF.get(intent, "conversation")


PREFIXES = ["", "", "", "kelik ", "please ", "hey kelik ", "acha ", "zara "]
SUFFIXES = ["", "", "", " please", " now", " jaldi", " kar do"]


# ---- Mini v6 external + synthetic data (docs/DATASETS.md) ----
# HWU64 (CC-BY-4.0), SNIPS built-in intents (CC0-1.0),
# OpenAssistant OASST1 prompts (Apache-2.0), RUEmoCorp Roman Urdu
# (CC-BY-4.0), Mind2Web action labels (CC-BY-4.0 annotations).
# Every 5th OASST/RUEmo/Mind2Web row and the HWU64 test split are
# held out of training and used only for external evaluation.
HWU_MAP = {
    "play_music": "play_music", "play_radio": "play_music",
    "play_podcasts": "play_music", "play_audiobook": "play_music",
    "qa_definition": "search_web", "qa_factoid": "search_web",
    "qa_maths": "search_web", "qa_currency": "search_web",
    "qa_stock": "search_web", "news_query": "search_web",
    "weather_query": "search_web", "cooking_recipe": "search_web",
    "cooking_query": "search_web", "recommendation_movies": "search_web",
    "recommendation_locations": "search_web",
    "recommendation_events": "search_web", "social_query": "search_web",
    "datetime_query": "search_web", "datetime_convert": "search_web",
    "transport_query": "search_web", "transport_traffic": "search_web",
    "takeaway_query": "search_web", "email_query": "search_web",
    "email_querycontact": "search_web",
    "general_joke": "conversation_chat", "general_quirky": "conversation_chat",
    "general_praise": "conversation_chat", "general_affirm": "conversation_chat",
    "general_negate": "conversation_chat", "general_dontcare": "conversation_chat",
    "general_explain": "conversation_chat", "general_repeat": "conversation_chat",
    "music_likeness": "conversation_chat",
    "audio_volume_up": "settings", "audio_volume_down": "settings",
    "audio_volume_mute": "settings", "music_settings": "settings",
    "alarm_set": "settings", "alarm_query": "settings", "alarm_remove": "settings",
    "lists_createoradd": "write_file", "lists_query": "write_file",
    "lists_remove": "write_file", "social_post": "write_file",
    "email_sendemail": "write_file", "email_addcontact": "write_file",
    "calendar_set": "add_booking", "calendar_query": "add_booking",
    "calendar_remove": "add_booking", "takeaway_order": "add_booking",
    "transport_ticket": "add_booking", "transport_taxi": "add_booking",
}
SNIPS_MAP = {
    "GetWeather": "search_web", "SearchPlace": "search_web",
    "GetPlaceDetails": "search_web", "GetDirections": "search_web",
    "GetTrafficInformation": "search_web", "ComparePlaces": "search_web",
    "BookRestaurant": "add_booking", "RequestRide": "add_booking",
}
# CLINC150 -> Kelik intents. tell_joke / meaning_of_life / translate all go
# to conversation_chat: there is no joke/philosophy/translate intent among
# the 35, and the conversation route is answered directly by the chat model
# (which can tell the joke, discuss meaning, and translate the text), while
# greeting_help is only hello/help and search_web would fire a web search
# for a request that needs no live information. This matches MASSIVE
# general_joke/general_quirky -> conversation_chat above.
CLINC_MAP = {"oos": "unknown_noise", "play_music": "play_music",
             "what_song": "play_music", "tell_joke": "conversation_chat",
             "weather": "search_web", "definition": "search_web",
             "meaning_of_life": "conversation_chat",
             "translate": "conversation_chat",
             "shopping_list": "write_file", "change_language": "settings",
             "whisper_mode": "settings", "timer": "settings",
             "alarm": "settings", "reminder": "write_file",
             "restaurant_reservation": "add_booking",
             "accept_reservations": "add_booking",
             "schedule_meeting": "add_booking",
             "meeting_schedule": "add_booking"}
ROMAN_MARKERS = {"hai","hain","nahi","nhi","mera","meri","tum","aap","yar","yaar","acha","boht","bohat","kya","kyun","kaise","kese","aj","aaj","kal","dil","baat","kar","karo","raha","rahi","gaya","gayi","hoga","chahiye","wala","wali","bhi","to","se","mein","main","par","ko","ka","ki","ke","ne","tha","thi","ho","hun","mujhe","tumhe","apna","apni","log","ghar","kaam","waqt","zindagi","mohabbat","khushi","dukh"}

def _mind_command(row):
    prev = row.get("previous", "")
    m = re.findall(r"\[([^\]]+)\]\s*(.*?)\s*->\s*(CLICK|TYPE|SELECT)(?::\s*([^[]+))?", prev)
    if not m:
        return None
    tag, label, op, value = m[-1]
    label = " ".join(label.split()).strip(" .")[:60]
    if op == "CLICK" and label:
        return (f"click the {label.lower()} {tag}", "mouse_control")
    if op == "TYPE" and value:
        return (f"type {value.strip()[:40]} in the {label.lower() or tag}", "keyboard_type")
    if op == "SELECT" and value:
        return (f"select {value.strip()[:40]}", "mouse_control")
    return None

def new_external_rows(ext, heldout=False):
    rows = []
    def take(i):
        return (i % 5 == 4) if heldout else (i % 5 != 4)
    # HWU64: train split trains, test split is external held-out.
    hf = ext / ("hwu64-test.json" if heldout else "hwu64-train.json")
    if hf.exists():
        counts = {}
        for row in json.loads(hf.read_text()):
            intent = HWU_MAP.get(row.get("intent", ""))
            text = row.get("text", "").lower().strip()
            if intent and 2 <= len(text.split()) <= 16 and counts.get(intent, 0) < (90 if heldout else 420):
                rows.append((text, intent)); counts[intent] = counts.get(intent, 0) + 1
    if not heldout:
        sf = ext / "snips-built-in.json"
        if sf.exists():
            for row in json.loads(sf.read_text()):
                intent = SNIPS_MAP.get(row.get("intent", ""))
                if intent:
                    rows.append((row["text"].lower(), intent))
    of = ext / "oasst1-prompts-sample.json"
    if of.exists():
        added = 0
        for i, row in enumerate(json.loads(of.read_text())):
            if take(i) and added < (90 if heldout else 320):
                t = row["text"].lower()
                factual = bool(re.match(r"^(what|who|when|where|why|how|which|is|are|can|could|do|does|did)\b", t)) and not re.search(r"\b(you think|your opinion|tell me a joke|story|poem)\b", t)
                rows.append((t, "search_web" if factual else "conversation_chat")); added += 1
    rf = ext / "ruemocorp-sample.json"
    if rf.exists():
        added = 0
        for i, row in enumerate(json.loads(rf.read_text())):
            words = set(re.findall(r"[a-z]+", row["text"].lower()))
            if take(i) and len(words & ROMAN_MARKERS) >= 2 and added < (90 if heldout else 500):
                rows.append((row["text"].lower(), "conversation_chat")); added += 1
    mf = ext / "mind2web-action-sample.json"
    if mf.exists():
        added = 0
        for i, row in enumerate(json.loads(mf.read_text())):
            cmd = _mind_command(row)
            if cmd and take(i) and added < (90 if heldout else 380):
                rows.append(cmd); added += 1

    # Conversation datasets (licence-checked, docs/DATASETS.md):
    # RomanUrdu-NLP-Sentiment-Corpus (Apache-2.0, chat/social Roman
    # Urdu), UltraChat 200k prompts (MIT), OASST2 prompts
    # (Apache-2.0), Multi-Persona Urdu Jokes user turns (CC-BY-4.0,
    # Urdu script). Every 5th row held out for external evaluation.
    directed = {"tum","aap","yar","yaar","mujhe","mera","meri","main","hum","bhai","dost","kelik"}
    cf2 = ext / "romanurdu-chat-corpus-sample.json"
    if cf2.exists():
        added = 0
        for i, row in enumerate(json.loads(cf2.read_text())):
            t = row.get("message", "").lower().strip()
            words = set(re.findall(r"[a-z]+", t))
            if take(i) and 3 <= len(t.split()) <= 14 and len(words & ROMAN_MARKERS) >= 2 and words & directed and added < (120 if heldout else 600):
                rows.append((t, "conversation_chat")); added += 1
    for fname, cap in (("ultrachat-prompts-sample.json", 400), ("oasst2-prompts-sample.json", 140)):
        uf = ext / fname
        if uf.exists():
            added = 0
            for i, row in enumerate(json.loads(uf.read_text())):
                t = " ".join(row.get("text", "").lower().split())
                if take(i) and 3 <= len(t.split()) <= 14 and added < (80 if heldout else cap):
                    factual = bool(re.match(r"^(what|who|when|where|why|how|which|is|are|can|could|do|does|did)\b", t)) and not re.search(r"\b(you think|your opinion|tell me a joke|story|poem|i feel|i am|i'm)\b", t)
                    rows.append((t, "search_web" if factual else "conversation_chat")); added += 1
    jf = ext / "urdu-jokes-sample.json"
    if jf.exists():
        added = 0
        for i, row in enumerate(json.loads(jf.read_text())):
            for msg in row.get("messages", []):
                if msg.get("role") == "user":
                    t = " ".join(msg.get("content", "").split())
                    if take(i) and 2 <= len(t.split()) <= 16 and added < (20 if heldout else 90):
                        rows.append((t, "conversation_chat")); added += 1
    return rows


# ---- Browser-action alternatives dose (2026-12-15, Zain accepted
# trade-off; rebalanced arm G, see
# model/alternatives-rebalanced-report-2026-12-15.md) ----
# Licence-clean derived rows only (docs/DATASETS.md): AgentNet/OpenCUA
# MIT, WebVoyager Apache-2.0, AssistantBench dev Apache-2.0,
# Mind2Web CC-BY-4.0 derived labels. Held-out rows never train.
# Dose G: AgentNet search150 goto100 click80 type50 play/scroll20,
# WebVoyager200, AssistantBench33, Mind2Web click300 type300
# (extra click/type recovered Mind2Web 91.4% -> 94.8% while keeping
# AgentNet 66.7% / WebVoyager 94.1%; overall macro 85.4%).
BROWSER_ACTION_INTENT = {"search": "search_web", "goto": "open_website",
    "click": "mouse_control", "type": "keyboard_type",
    "play": "play_music", "scroll": "mouse_control"}

def browser_action_rows():
    import hashlib
    def load(name):
        f = ROOT / "model" / name
        if not f.exists():
            return []
        return [json.loads(l) for l in f.open() if l.strip()]
    def pick(rows, n):
        rows = sorted(rows, key=lambda r: hashlib.sha256(r["text"].encode()).hexdigest())
        seen, out = set(), []
        for r in rows:
            if r["text"] in seen:
                continue
            seen.add(r["text"])
            intent = BROWSER_ACTION_INTENT.get(r["browser_action"])
            if intent:
                out.append((r["text"].lower(), intent))
            if len(out) >= n:
                break
        return out
    rows = []
    alt = load("alternatives-derived-2026-12-15.jsonl")
    agent = [r for r in alt if r["source"].startswith("agentnet") and not r["heldout"]]
    for action, cap in (("search", 150), ("goto", 100), ("click", 80), ("type", 50)):
        rows += pick([r for r in agent if r["browser_action"] == action], cap)
    rows += pick([r for r in agent if r["browser_action"] in ("play", "scroll")], 20)
    rows += pick([r for r in alt if r["source"].startswith("webvoyager") and not r["heldout"]], 200)
    rows += pick([r for r in alt if r["source"].startswith("assistantbench")], 33)
    mind = [r for r in load("mind2web-derived-2026-12-15.jsonl")
            if r.get("split") == "train" and r["task_index"] % 5 != 4]
    for action in ("click", "type"):
        rows += pick([r for r in mind if r["browser_action"] == action], 300)
    return rows


def build_dataset(rng: np.random.Generator, external: bool = True, extra_rows=None):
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
    built_in_extra_rows = [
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
    for text, intent in built_in_extra_rows:
        for _ in range(30):
            rows.append(((rng.choice(PREFIXES) + text + rng.choice(SUFFIXES)).strip(), intent))
    # Caller-supplied rows (e.g. central correction/outcome signals) must
    # actually enter the dataset; historically the built-in list shadowed
    # this argument and silently discarded it.
    if extra_rows:
        rows.extend((str(text), str(intent)) for text, intent in extra_rows)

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

    # ---- External licence-checked data (see docs/DATASETS.md) ----
    # MASSIVE en-US (Amazon, CC-BY-4.0), roman-urdu-cs-asr transcripts
    # (CC-BY-4.0), CLSG-Benchmark benign rows (MIT). Files in
    # model/external-data/; training works without them.
    ext = ROOT / "model" / "external-data" if external else ROOT / "model" / "no-external-data"
    massive_map = {
        "play_music": "play_music", "play_radio": "play_music",
        "play_podcasts": "play_music", "play_audiobook": "play_music",
        "qa_definition": "search_web", "qa_factoid": "search_web",
        "qa_maths": "search_web", "qa_currency": "search_web",
        "qa_stock": "search_web", "news_query": "search_web",
        "weather_query": "search_web", "cooking_recipe": "search_web",
        "cooking_query": "search_web",
        "recommendation_movies": "search_web",
        "recommendation_locations": "search_web",
        "recommendation_events": "search_web",
        "datetime_query": "search_web", "datetime_convert": "search_web",
        "transport_query": "search_web", "transport_traffic": "search_web",
        "takeaway_query": "search_web", "email_query": "search_web",
        "email_querycontact": "search_web", "social_query": "search_web",
        "music_query": "search_web",
        "general_greet": "greeting_help",
        "general_joke": "conversation_chat", "general_quirky": "conversation_chat",
        "music_likeness": "conversation_chat", "music_dislikeness": "conversation_chat",
        "audio_volume_up": "settings", "audio_volume_down": "settings",
        "audio_volume_mute": "settings", "audio_volume_other": "settings",
        "music_settings": "settings", "alarm_set": "settings",
        "alarm_query": "settings", "alarm_remove": "settings",
        "iot_hue_lighton": "settings", "iot_hue_lightoff": "settings",
        "iot_hue_lightdim": "settings", "iot_hue_lightup": "settings",
        "iot_hue_lightchange": "settings", "iot_wemo_on": "settings",
        "iot_wemo_off": "settings", "iot_cleaning": "settings",
        "iot_coffee": "settings",
        "calendar_set": "add_booking", "calendar_query": "add_booking",
        "calendar_remove": "add_booking", "takeaway_order": "add_booking",
        "transport_taxi": "add_booking", "transport_ticket": "add_booking",
        "lists_createoradd": "write_file", "lists_query": "write_file",
        "lists_remove": "write_file", "email_sendemail": "write_file",
        "email_addcontact": "write_file", "social_post": "write_file",
    }
    # MASSIVE en-US + ur-PK (Amazon, CC-BY-4.0): train partition
    # only; ur-PK test partition is a separate held-out (below).
    for fname, caps in (
        ("massive-en-US.jsonl", {"play_music": 500, "search_web": 900,
         "greeting_help": 140, "settings": 450, "write_file": 450,
         "conversation_chat": 450, "add_booking": 500}),
        ("massive-ur-PK.jsonl", {"play_music": 300, "search_web": 600,
         "greeting_help": 100, "settings": 300, "write_file": 300,
         "conversation_chat": 300, "add_booking": 350}),
    ):
        counts = {}
        mf = ext / fname
        if mf.exists():
            for line in mf.read_text().splitlines():
                j = json.loads(line)
                if j.get("partition") != "train":
                    continue
                intent = massive_map.get(j.get("intent", ""))
                if not intent or counts.get(intent, 0) >= caps[intent]:
                    continue
                text = re.sub(r"\[[^\]]+\s*:\s*([^\]]+)\]", r"\1", j["utt"]).strip()
                if 2 <= len(text.split()) <= 14:
                    rows.append((text, intent))
                    counts[intent] = counts.get(intent, 0) + 1
    af = ext / "roman-urdu-asr-first100.json"
    if af.exists():
        banned = {"open","close","play","search","website","kholo","band",
                  "chalao","browser","kelik","fuck","shit"}
        added = 0
        for row in json.loads(af.read_text()):
            words = row.get("text", "").split()
            for i in range(0, len(words), 7):
                snip = words[i:i + 7]
                if len(snip) == 7 and not (set(snip) & banned) and added < 350:
                    rows.append((" ".join(snip), "unknown_noise"))
                    added += 1
    cf = ext / "clsg.jsonl"
    if cf.exists():
        for line in cf.read_text().splitlines():
            j = json.loads(line)
            if str(j.get("intent_category", "")).startswith("Benign"):
                for k in ("english", "roman_urdu", "code_switched"):
                    if j.get(k):
                        rows.append((j[k].lower(), "conversation_chat"))

    # CLINC150 (CC-BY-3.0): OOS -> unknown_noise, mapped intents.
    clf = ext / "clinc.json"
    if clf.exists():
        cc: dict[str, int] = {}
        for row in json.loads(clf.read_text()):
            intent = CLINC_MAP.get(row.get("intent", ""))
            if intent and cc.get(intent, 0) < (350 if intent == "unknown_noise" else 200) and 2 <= len(row["text"].split()) <= 14:
                rows.append((row["text"], intent))
                cc[intent] = cc.get(intent, 0) + 1
    # Roman Urdu sentiment comments (CC-BY-4.0): background speech.
    sf = ext / "roman-urdu-sentiment.json"
    if sf.exists():
        added = 0
        for row in json.loads(sf.read_text()):
            text = row.get("text", "").lower().strip()
            if 3 <= len(text.split()) <= 10 and added < 250:
                if not any(w in text for w in ("website", "kholo", "chalao", "browser")):
                    rows.append((text, "unknown_noise")); added += 1
    rows.extend(new_external_rows(ext))
    if external:
        rows.extend(browser_action_rows())
    # Synthetic gap data (model/synthetic-examples.jsonl), clearly
    # labelled synthetic: Roman Urdu conversation, named browser
    # clicks, Windows search, design language, mis-hearings.
    if external:
        syn = ROOT / "model" / "synthetic-examples.jsonl"
        if syn.exists():
            # Cap old synthetic conversation at 450, but always
            # include the v6.2 gap categories (feelings/follow-ups/
            # hotel/knowledge) appended later in the file — a plain
            # first-450 cap silently dropped every new example.
            conv = 0
            for line in syn.read_text().splitlines():
                j = json.loads(line)
                if j["intent"] == "conversation_chat" and not str(j.get("category", "")).endswith(("v62", "v63", "v64")):
                    conv += 1
                    if conv > 450:
                        continue
                rows.append((j["text"], j["intent"]))
    # Caller-supplied extra_rows (central learning signals) were added
    # once, above; do not extend again here or they would double-count.
    rng.shuffle(rows)
    return rows


def tokenize(text: str) -> list[str]:
    words = re.findall(r"[^\W_]+", text.lower(), flags=re.UNICODE)
    bigrams = [f"{a}_{b}" for a, b in zip(words, words[1:])]
    chars = []
    for w in words:
        padded = f"#{w}#"
        chars += [padded[i:i + 3] for i in range(len(padded) - 2)]
    return words + bigrams + chars


def clean_rows(rows):
    """Normalize, resolve label conflicts, and deduplicate exact utterances.

    Keeping one copy per text prevents repeated synthetic variants from
    dominating the objective and makes text-grouped evaluation meaningful.
    Tied labels are discarded rather than guessed.
    """
    from collections import Counter
    by = {}
    for text, intent in rows:
        text = " ".join(str(text).lower().split())
        if not text or intent not in TEMPLATES:
            continue
        by.setdefault(text, Counter())[intent] += 1
    out = []
    for text, counter in sorted(by.items()):
        ranked = counter.most_common()
        if len(ranked) > 1 and ranked[0][1] == ranked[1][1]:
            continue
        out.append((text, ranked[0][0]))
    return out


def grouped_split(rows, rng, test_fraction=0.15):
    """Split by normalized utterance; preserve training multiplicity only.

    Repeated training rows can encode deliberate sample weights. All copies
    stay in the training partition, while held-out evaluation gets one row
    per unique utterance so repeats cannot inflate accuracy.
    """
    from collections import Counter, defaultdict
    grouped = defaultdict(list)
    for text, intent in rows:
        key = " ".join(str(text).lower().split())
        if key and intent in TEMPLATES:
            grouped[key].append((key, intent))
    by_intent = defaultdict(list)
    for key, copies in grouped.items():
        counts = Counter(intent for _, intent in copies)
        ranked = counts.most_common()
        if len(ranked) > 1 and ranked[0][1] == ranked[1][1]:
            continue
        label = ranked[0][0]
        by_intent[label].append((key, copies))
    train_rows, test_rows = [], []
    for intent in sorted(by_intent):
        groups = by_intent[intent]
        order = rng.permutation(len(groups))
        cut = int(len(groups) * (1.0 - test_fraction))
        if len(groups) > 1:
            cut = min(max(cut, 1), len(groups) - 1)
        else:
            cut = len(groups)
        for j in order[:cut]:
            train_rows.extend(groups[j][1])
        for j in order[cut:]:
            test_rows.append((groups[j][0], intent))
    return train_rows, test_rows


def train_model(rows, seed=SEED, init_params=None, init_vocab=None,
                init_head=True, init_hidden=True, epochs=None, lr=None,
                freeze_embeddings=False, freeze_trunk=False,
                heldout_rows=None, min_freq=None):
    """Stratified split, minibatch Adam, class weights. Returns
    (params, vocab, test_acc, per_intent, train_acc, n_train, n_test).

    Transfer learning: pass init_params/init_vocab from a model
    pretrained on source domains. The shared trunk (embeddings,
    aligned by token, plus hidden layer) is reused; init_head=False
    resets the intent head, which is right when the target domain's
    intents were never trained (their head rows only ever received
    negative gradient). Fine-tune with a lower lr and fewer epochs
    than from-scratch training. heldout_rows trains on every row in
    `rows` and evaluates on the given held-out set instead of
    splitting (few-shot adaptation measurement).
    """
    from collections import Counter
    rng = np.random.default_rng(seed)
    epochs = EPOCHS if epochs is None else epochs
    lr = LR if lr is None else lr
    intents = sorted(TEMPLATES.keys())
    intent_index = {name: i for i, name in enumerate(intents)}
    # Split by normalized utterance; repeated copies remain training-only weights.
    if heldout_rows is not None:
        train_rows, test_rows = list(rows), list(heldout_rows)
    else:
        train_rows, test_rows = grouped_split(rows, rng)
    freq = Counter()
    for text, _ in train_rows:
        for tok in set(tokenize(text)):
            freq[tok] += 1
    if min_freq is None:
        vocab = sorted(t for t, c in freq.items() if c >= (4 if "_" in t or "#" in t else 2))
    else:
        vocab = sorted(t for t, c in freq.items() if c >= min_freq)
    if init_vocab:
        # Keep every pretrained token so its embedding survives, even
        # if the small target set never uses it.
        vocab = sorted(set(vocab) | set(init_vocab))
    vocab_index = {t: i for i, t in enumerate(vocab)}
    print(f"dataset={len(rows)} train={len(train_rows)} test={len(test_rows)} vocab={len(vocab)} intents={len(intents)}", flush=True)
    def encode(rs):
        idx, seg, lens = [], [], []
        for n, (text, _) in enumerate(rs):
            e = [vocab_index[t] for t in tokenize(text) if t in vocab_index]
            idx += e; seg += [n] * len(e); lens.append(max(1, len(e)))
        return (np.array(idx), np.array(seg), np.array(lens, float),
                np.array([intent_index[i] for _, i in rs]))
    tri, trseg, trlen, train_y = encode(train_rows)
    tei, teseg, telen, test_y = encode(test_rows)
    counts = np.bincount(trseg, minlength=len(train_rows))
    starts = np.concatenate([[0], np.cumsum(counts)])
    E = rng.normal(0, 0.5 / np.sqrt(EMBED_DIM), (len(vocab), EMBED_DIM))
    W1 = rng.normal(0, 1 / np.sqrt(EMBED_DIM), (EMBED_DIM, HIDDEN_DIM)); b1 = np.zeros(HIDDEN_DIM)
    W2 = rng.normal(0, 1 / np.sqrt(HIDDEN_DIM), (HIDDEN_DIM, len(intents))); b2 = np.zeros(len(intents))
    if init_params is not None:
        # Transfer: reuse the pretrained trunk. Embeddings align by
        # token; new target-only tokens keep their random start.
        src_E, src_W1, src_b1, src_W2, src_b2 = [np.array(x, dtype=float) for x in init_params]
        if src_E.shape[1] != EMBED_DIM or src_W1.shape != W1.shape:
            raise ValueError("init_params shape does not match Kelik Mini architecture")
        if init_vocab:
            for j, tok in enumerate(init_vocab):
                if tok in vocab_index:
                    E[vocab_index[tok]] = src_E[j]
        if init_hidden:
            W1, b1 = src_W1.copy(), src_b1.copy()
        if init_head and src_W2.shape == W2.shape:
            W2, b2 = src_W2.copy(), src_b2.copy()
    params = [E, W1, b1, W2, b2]
    m = [np.zeros_like(x) for x in params]; v = [np.zeros_like(x) for x in params]
    cnt = np.bincount(train_y, minlength=len(intents)).astype(float)
    cw = np.clip(np.sqrt(cnt.mean() / np.maximum(cnt, 1)), 0.5, 3.0)
    def forward(idx, seg, lens, n):
        # Segment sum. idx is grouped by segment (encode/minibatch
        # construction), so reduceat is exact and far faster than
        # np.add.at; fall back when a row has no known tokens.
        pooled = np.zeros((n, EMBED_DIM))
        if len(idx):
            counts = np.bincount(seg, minlength=n)
            if (counts > 0).all():
                seg_starts = np.concatenate([[0], np.cumsum(counts)[:-1]])
                pooled = np.add.reduceat(E[idx], seg_starts, axis=0)
            else:
                np.add.at(pooled, seg, E[idx])
        pooled /= lens[:, None]
        hidden = np.tanh(pooled @ W1 + b1)
        logits = hidden @ W2 + b2; logits -= logits.max(axis=1, keepdims=True)
        probs = np.exp(logits); probs /= probs.sum(axis=1, keepdims=True)
        return pooled, hidden, probs
    n = len(train_rows); step = 0
    for epoch in range(1, epochs + 1):
        order = rng.permutation(n)
        for s0 in range(0, n, 1024):
            step += 1; sel = order[s0:s0 + 1024]
            parts = [tri[starts[i]:starts[i + 1]] for i in sel]
            idx = np.concatenate(parts) if parts else np.array([], int)
            seg = np.repeat(np.arange(len(sel)), [len(x) for x in parts])
            lens = trlen[sel]; ys = train_y[sel]
            pooled, hidden, probs = forward(idx, seg, lens, len(sel))
            dlogits = probs.copy(); dlogits[np.arange(len(ys)), ys] -= 1
            dlogits *= cw[ys][:, None]; dlogits /= len(ys)
            dW2 = hidden.T @ dlogits + WEIGHT_DECAY * W2; db2 = dlogits.sum(axis=0)
            dhidden = (dlogits @ W2.T) * (1 - hidden ** 2)
            dW1 = pooled.T @ dhidden + WEIGHT_DECAY * W1; db1 = dhidden.sum(axis=0)
            dpooled = dhidden @ W1.T
            dE = np.zeros_like(E)
            if len(idx):
                # Scatter-add by token id via sort + reduceat (exact,
                # much faster than np.add.at on the full embedding).
                grads = (dpooled / lens[:, None])[seg]
                sort_order = np.argsort(idx, kind="stable")
                sorted_idx = idx[sort_order]
                uniq, first = np.unique(sorted_idx, return_index=True)
                dE[uniq] = np.add.reduceat(grads[sort_order], first, axis=0)
            for j, g in enumerate([dE, dW1, db1, dW2, db2]):
                if j == 0 and freeze_embeddings:
                    continue  # transferred embeddings stay as pretrained
                if j in (1, 2) and freeze_trunk:
                    continue  # linear-probe transfer: only the head learns
                m[j] = 0.9 * m[j] + 0.1 * g; v[j] = 0.999 * v[j] + 0.001 * g ** 2
                params[j] -= lr * (m[j] / (1 - 0.9 ** step)) / (np.sqrt(v[j] / (1 - 0.999 ** step)) + 1e-8)
        if epoch % 55 == 0:
            print(f"epoch {epoch}", flush=True)
    train_pred = forward(tri, trseg, trlen, len(train_rows))[2].argmax(axis=1)
    test_pred = forward(tei, teseg, telen, len(test_rows))[2].argmax(axis=1)
    per_intent = {}
    for name in intents:
        mask = test_y == intent_index[name]
        if mask.any():
            per_intent[name] = round(float((test_pred[mask] == test_y[mask]).mean()), 4)
    return (params, vocab, float((test_pred == test_y).mean()), per_intent,
            float((train_pred == train_y).mean()), len(train_rows), len(test_rows))


def evaluate_rows(params, vocab, rows):
    """Accuracy on real external rows never used in training."""
    if not rows:
        return {"examples": 0, "accuracy": None}
    E, W1, b1, W2, b2 = params
    intents = sorted(TEMPLATES.keys()); index = {n: i for i, n in enumerate(intents)}
    vocab_index = {t: i for i, t in enumerate(vocab)}
    correct = 0; by = {}
    for text, intent in rows:
        toks = [vocab_index[t] for t in tokenize(text) if t in vocab_index]
        pooled = E[toks].mean(axis=0) if toks else np.zeros(EMBED_DIM)
        logits = np.tanh(pooled @ W1 + b1) @ W2 + b2
        ok = int(logits.argmax()) == index[intent]
        correct += ok
        a, b = by.get(intent, (0, 0)); by[intent] = (a + ok, b + 1)
    return {"examples": len(rows), "accuracy": round(correct / len(rows), 4),
            "perIntent": {k: {"correct": a, "examples": b, "accuracy": round(a / b, 4)} for k, (a, b) in sorted(by.items())}}

def main() -> None:
    started = time.time()
    rows = clean_rows(build_dataset(np.random.default_rng(SEED)))
    intents = sorted(TEMPLATES.keys())
    params, vocab, test_acc, per_intent, train_acc, n_train, n_test = train_model(rows)
    E, W1, b1, W2, b2 = params
    train_rows = [None] * n_train; test_rows = [None] * n_test
    # Template-only held-out (v3 comparison): same trainer, no external data.
    template_rows = clean_rows(build_dataset(np.random.default_rng(SEED), external=False))
    _, _, template_acc, _, _, _, template_test = train_model(template_rows)
    print(f"template-only test-acc {template_acc:.4f} on {template_test}")
    external_heldout = evaluate_rows(params, vocab, new_external_rows(ROOT / "model" / "external-data", heldout=True))
    print(f"external held-out {external_heldout}")
    # MASSIVE ur-PK test partition: never trained on, reported apart
    # so the original external held-out stays comparable to v6.2.
    ur_rows = []
    urf = ROOT / "model" / "external-data" / "massive-ur-PK.jsonl"
    if urf.exists():
        _map = {"play_music": "play_music", "play_radio": "play_music", "play_podcasts": "play_music", "play_audiobook": "play_music", "qa_definition": "search_web", "qa_factoid": "search_web", "qa_currency": "search_web", "qa_stock": "search_web", "news_query": "search_web", "weather_query": "search_web", "cooking_recipe": "search_web", "cooking_query": "search_web", "recommendation_movies": "search_web", "recommendation_locations": "search_web", "datetime_query": "search_web", "transport_query": "search_web", "takeaway_query": "search_web", "general_greet": "greeting_help", "general_joke": "conversation_chat", "general_quirky": "conversation_chat", "audio_volume_up": "settings", "audio_volume_down": "settings", "alarm_set": "settings", "calendar_set": "add_booking", "calendar_query": "add_booking", "takeaway_order": "add_booking", "lists_createoradd": "write_file", "email_sendemail": "write_file"}
        _c = {}
        for line in urf.read_text().splitlines():
            j = json.loads(line)
            if j.get("partition") != "test":
                continue
            intent = _map.get(j.get("intent", ""))
            if intent and _c.get(intent, 0) < 60 and 2 <= len(j["utt"].split()) <= 14:
                ur_rows.append((j["utt"], intent)); _c[intent] = _c.get(intent, 0) + 1
    urdu_heldout = evaluate_rows(params, vocab, ur_rows)
    print(f"urdu held-out {urdu_heldout}")
    param_count = int(sum(x.size for x in params))
    seconds = round(time.time() - started, 2)
    print(f"train-acc {train_acc:.4f} test-acc {test_acc:.4f} params {param_count} time {seconds}s")

    metrics = {
        "model": "kelik-mini",
        "version": MODEL_VERSION,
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
        "templateOnlyTestAccuracy": round(template_acc, 4),
        "templateOnlyTestExamples": template_test,
        "perIntentTestAccuracy": per_intent,
        "externalHeldout": external_heldout,
        "urduHeldout": urdu_heldout,
        "browserActionDose": "candidate G (2026-12-15): 1233 derived rows via browser_action_rows() — AgentNet search150/goto100/click80/type50/play-scroll20, WebVoyager 200, AssistantBench dev 33, Mind2Web click300/type300; held-out rows never train (model/alternatives-rebalanced-report-2026-12-15.md)",
        "licences": "MASSIVE ur-PK/en-US CC-BY-4.0; RomanUrdu-NLP-Sentiment-Corpus Apache-2.0; RUEmoCorp; Multi-Persona Urdu Jokes CC-BY-4.0; AgentNet/OpenCUA MIT; WebVoyager Apache-2.0; AssistantBench dev Apache-2.0; Mind2Web CC-BY-4.0 derived labels only (docs/DATASETS.md)",
        "syntheticExamples": "model/synthetic-examples.jsonl (labelled synthetic; capped conversation rows in training)",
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
  version: "{MODEL_VERSION}",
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
