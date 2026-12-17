#!/usr/bin/env python3
"""Kelik Mini robot-command dataset (2026-12-17).

Licence-clean: every row is our own template writing (English + Roman
Urdu), generated locally. No external dataset, no scraped text.
Train and held-out use DIFFERENT template families (different
phrasings), so held-out accuracy measures generalisation, not
memorised templates. Hard negatives teach robot words in non-robot
requests (song/search/settings/website/chat).
"""
import json, itertools, random
from pathlib import Path

HERE = Path(__file__).parent
rng = random.Random(20261217)

WHO = ["", "robot ", "kelik robot ", "chhote robot ", "kelik "]
POLITE = ["", " please", " zara", " jaldi", " abhi"]
DIR = ["", " aage", " peeche", " left", " right", " seedha"]
NUM = ["", " ek dafa", " do dafa", " teen dafa", " once", " twice"]

# intent -> (train template families, held-out template families)
FAMILIES = {
 "robot_wave": (
  ["{w}wave karo", "{w}haath hilao", "{w}hath hilao", "{w}wave your hand",
   "{w}haath hila kar salam karo", "{w}wave at me", "{w}haath hilana shuru karo",
   "{w}wave hello", "{w}salam ke liye haath hilao", "{w}haath wave karo"],
  ["{w}wave kar do", "{w}apna haath hilao", "{w}give me a wave",
   "{w}haath hila do", "{w}wave to the camera", "{w}camera ki taraf haath hilao"]),
 "robot_raise_hand": (
  ["{w}haath uthao", "{w}hath uthao", "{w}raise your hand", "{w}haath upar karo",
   "{w}ek haath uthao", "{w}raise a hand", "{w}haath uthana hai",
   "{w}apna haath upar uthao", "{w}haath sar se upar karo",
   "{w}haath khara kar do upar", "{w}dono haath upar uthao", "{w}hand up karo",
   "{w}haath utha kar dikhao", "{w}haath upar ki taraf uthao"],
  ["{w}haath upar uthao", "{w}put your hand up", "{w}haath khara karo",
   "{w}lift your hand", "{w}haath uthao zara", "{w}dono haath uthao"]),
 "robot_nod": (
  ["{w}sar hilao", "{w}nod karo", "{w}nod your head", "{w}haan mein sar hilao",
   "{w}sar hila kar haan bolo", "{w}nod yes", "{w}sar upar neeche karo",
   "{w}apna sar hilao"],
  ["{w}sar hila do", "{w}give a nod", "{w}haan wala sar hilao",
   "{w}nod karo zara", "{w}sar se haan karo", "{w}head nod karo"]),
 "robot_walk": (
  ["{w}aage chalo", "{w}walk karo", "{w}walk forward", "{w}chalna shuru karo",
   "{w}chalo aage", "{w}walk ahead", "{w}aage badho", "{w}chalte raho",
   "{w}walk karo aage", "{w}seedha chalo",
   "{w}peeche peeche aao chalte hue", "{w}saath saath chalna hai",
   "{w}walking karte raho aage", "{w}chalte jao rukna nahi", "{w}mere saath saath chalte raho"],
  ["{w}chalo mere peeche", "{w}keep walking", "{w}aage chalna hai",
   "{w}walk karte raho", "{w}mere saath chalo", "{w}chalna hai aage"]),
 "robot_step": (
  ["{w}ek qadam uthao", "{w}step lo", "{w}take a step", "{w}qadam badhao",
   "{w}ek step aage lo", "{w}step forward", "{w}chhota qadam lo",
   "{w}ek qadam aage badho"],
  ["{w}qadam uthao", "{w}one step please", "{w}ek step lo",
   "{w}qadam aage rakho", "{w}take one step", "{w}sirf ek qadam chalo"]),
 "robot_turn": (
  ["{w}ghoom jao", "{w}turn karo", "{w}turn around", "{w}mur jao",
   "{w}peeche ghoom jao", "{w}turn left", "{w}turn right",
   "{w}left mur jao", "{w}right mur jao", "{w}ghoom kar peeche dekho",
   "{w}ulta ghoom jao", "{w}peeche ki taraf mur jao", "{w}gol chakkar lagao ahista",
   "{w}mur kar doosri taraf dekho"],
  ["{w}mur kar khare ho", "{w}turn to your left", "{w}doosri taraf ghoom jao",
   "{w}right taraf mur jao", "{w}spin around slowly", "{w}gol ghoom jao"]),
 "robot_look": (
  ["{w}idhar udhar dekho", "{w}look around", "{w}dekho idhar",
   "{w}chaaron taraf dekho", "{w}look at me", "{w}meri taraf dekho",
   "{w}camera ki taraf dekho", "{w}upar dekho", "{w}neeche dekho",
   "{w}left side dekho", "{w}right side dekho", "{w}is taraf dekho",
   "{w}dekho samne kya hai", "{w}nazren idhar karo"],
  ["{w}look left", "{w}left taraf dekho", "{w}look up",
   "{w}dekho kaun hai", "{w}idhar dekho zara", "{w}look this way"]),
 "robot_sit": (
  ["{w}baith jao", "{w}sit down", "{w}baitho", "{w}neeche baith jao",
   "{w}sit karo", "{w}baith kar aaram karo", "{w}zameen par baith jao"],
  ["{w}baith jao zara", "{w}please sit", "{w}baithna hai tumhein",
   "{w}sit ho jao", "{w}neeche baitho", "{w}chair par baith jao"]),
 "robot_stand": (
  ["{w}khare ho jao", "{w}stand up", "{w}khara ho", "{w}uth kar khare ho jao",
   "{w}stand karo", "{w}seedha khara ho jao", "{w}khare ho kar dikhao"],
  ["{w}khare ho", "{w}get up and stand", "{w}uth jao khare ho",
   "{w}stand straight", "{w}khara ho jao zara", "{w}apne paon par khare ho"]),
 "robot_stop": (
  ["{w}ruk jao", "{w}stop karo", "{w}bas ruk jao", "{w}wahin ruk jao",
   "{w}stop moving", "{w}hilna band karo", "{w}rukna hai ab",
   "{w}freeze ho jao", "{w}wahin khare ruk jao",
   "{w}wahin thehar jao", "{w}ab aur aage mat badho", "{w}chalna band kar do",
   "{w}stop ho kar khare raho", "{w}ab bas rukna hai"],
  ["{w}ruk jao wahin", "{w}please stop", "{w}ab ruk jao",
   "{w}stop ho jao", "{w}aur mat chalo ruk jao", "{w}wahin tham jao"]),
 "robot_learn": (
  ["{w}video se seekho", "{w}dekh kar seekho", "{w}learn from the video",
   "{w}watch and learn", "{w}camera se seekho", "{w}mera action seekho",
   "{w}dekh kar wahi karo seekho", "{w}live dekh kar seekho",
   "{w}ye action seekh lo", "{w}jo main karun wo seekho",
   "{w}action dekh kar seekhna hai", "{w}meri harkat seekho", "{w}dekh dekh kar seekhte raho"],
  ["{w}seekho dekh kar", "{w}learn this action", "{w}video dekh kar seekh lo",
   "{w}jo kar raha hun wo seekho", "{w}watch me and learn",
   "{w}camera dekh kar action seekho"]),
}

NEGATIVES_TRAIN = [
 ("pasoori chalao", "play_music"), ("gaana chalao", "play_music"),
 ("wave wala gaana chalao", "play_music"), ("haath wala song play karo", "play_music"),
 ("robot wala gaana chalao", "play_music"), ("chalte chalte gaana chalao", "play_music"),
 ("baith kar gaana sunao", "play_music"), ("ruk jao gaana band karo", "close_app"),
 ("search karo robot kese chalta hai", "search_web"),
 ("google par dekho humanoid robot kya hai", "search_web"),
 ("robot ki price search karo", "search_web"), ("wave ka matlab search karo", "search_web"),
 ("robot settings kholo", "settings"), ("settings kholo", "settings"),
 ("volume tez karo", "settings"), ("robot ki website banao", "create_website"),
 ("meri dukaan ki website banao", "create_website"),
 ("website banao gym ke liye", "create_website"),
 ("mujhe robot boht pasand hai", "conversation_chat"),
 ("haath mein dard ho raha hai", "conversation_chat"),
 ("aaj main boht thak gaya hun", "conversation_chat"),
 ("baith kar baat karte hain", "conversation_chat"),
 ("chalna sehat ke liye acha hai", "conversation_chat"),
 ("sar dard kar raha hai yar", "conversation_chat"),
 ("tum kese ho kelik", "greeting_help"), ("salam kelik", "greeting_help"),
 ("chrome kholo", "open_app"), ("youtube kholo", "open_website"),
 ("stop listening", "stop_listening"), ("sunna band karo", "stop_listening"),
 ("screenshot lo", "take_screenshot"), ("mouse idhar le jao", "mouse_control"),
 ("scroll down karo", "mouse_control"), ("ye file delete karo", "delete_file"),
 ("dekho google par aaj ki khabar kya hai", "search_web"),
 ("search karo dekho mausam kesa hai", "search_web"),
 ("dekho dollar ka rate kya hai search karo", "search_web"),
 ("seekho english kese bolte hain search karo", "search_web"),
 ("haath dhone ka sahi tareeqa search karo", "search_web"),
 ("chalna kese shuru karen bacha search karo", "search_web"),
 ("sar dard ki dawa search karo", "search_web"),
 ("baithne ki exercise search karo", "search_web"),
]
NEGATIVES_HELD = [
 ("haath hilane wala gaana chalao", "play_music"),
 ("robot dance wala song play karo", "play_music"),
 ("search karo chhota robot kitne ka hai", "search_web"),
 ("robot seekhta kese hai google karo", "search_web"),
 ("meri website ka design change karo", "change_design"),
 ("robot shop ki website bana do", "create_website"),
 ("aaj dil udaas hai baat karo", "conversation_chat"),
 ("mere sar mein dard hai", "conversation_chat"),
 ("settings mein ja kar awaz band karo", "settings"),
 ("gaana rukwa do band karo", "close_app"),
]

def expand(templates, intent, split):
    rows, seen = [], set()
    for t in templates:
        for w, p in itertools.product(WHO, POLITE):
            text = " ".join((t.format(w=w) + p).split())
            if text not in seen:
                seen.add(text); rows.append({"text": text, "intent": intent, "split": split,
                                            "source": "own-template-2026-12-17"})
    return rows

def main():
    train, held = [], []
    for intent, (tr, he) in FAMILIES.items():
        train += expand(tr, intent, "train")
        held += expand(he, intent, "heldout")
    # direction/number variants only on train walk/step/turn/nod/wave
    extra = []
    for base, intent in [("aage chalo", "robot_walk"), ("walk karo", "robot_walk"),
                         ("ek qadam lo", "robot_step"), ("ghoom jao", "robot_turn"),
                         ("sar hilao", "robot_nod"), ("haath hilao", "robot_wave")]:
        for d in DIR + NUM:
            extra.append({"text": (base + d).strip(), "intent": intent,
                          "split": "train", "source": "own-template-2026-12-17"})
    train += extra
    for text, intent in NEGATIVES_TRAIN:
        for w in ["", "kelik "]:
            train.append({"text": w + text, "intent": intent, "split": "train",
                          "source": "own-hard-negative-2026-12-17"})
    for text, intent in NEGATIVES_HELD:
        held.append({"text": text, "intent": intent, "split": "heldout",
                     "source": "own-hard-negative-2026-12-17"})
    # dedupe, held-out wins removal from train (no leakage)
    held_texts = {r["text"] for r in held}
    train = [r for r in train if r["text"] not in held_texts]
    seen, uniq = set(), []
    for r in train:
        if r["text"] not in seen:
            seen.add(r["text"]); uniq.append(r)
    train = uniq
    rng.shuffle(train); rng.shuffle(held)
    for name, rows in [("robot-commands.train.jsonl", train),
                       ("robot-commands.heldout.jsonl", held)]:
        (HERE / name).write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + "\n")
    from collections import Counter
    print("train", len(train), Counter(r["intent"] for r in train))
    print("heldout", len(held), Counter(r["intent"] for r in held))

if __name__ == "__main__":
    main()
