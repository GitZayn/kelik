#!/usr/bin/env python3
"""Rebalanced alternatives dose (Zain accepted trade-off 2026-12-15:
Mind2Web 99->91 acceptable vs search/goto 4->67, 1->95; recover
click/type if possible). Arms, 5 seeds, same held-out sets as
eval-alternatives-derived.py:
A base own868 + Mind2Web capped300
B previous dose (AgentNet search150 goto100 click80 type50 play/scroll20
  + WebVoyager200 + AssistantBench33)
C rebalanced: search60 goto60 click150 type120 play/scroll20
  + WebVoyager100 + AB33 + extra unique Mind2Web click150/type150
D stronger: search40 goto40 click200 type170 play/scroll20
  + WebVoyager60 + AB33 + extra Mind2Web click150/type150
E C but Mind2Web click/type dose repeated x2 (weight, no new texts)
Overall = macro mean of synthetic/Mind2Web/AgentNet/WebVoyager.
Held-out rows never train. Dev-seen debug only.
"""
import collections, hashlib, importlib.util, json
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
spec=importlib.util.spec_from_file_location("ev",ROOT/"scripts/eval-mind2web-derived.py")
ev=importlib.util.module_from_spec(spec); spec.loader.exec_module(ev)
def load(p): return [json.loads(l) for l in Path(p).open() if l.strip()]
base=[(r["text"],r["action"]) for r in load(ROOT/"model/browser-intent-ur-2026-12-15.train.jsonl")]
actions=sorted({a for _,a in base})
dose,full,mind_held=ev.derived_dose(load(ROOT/"model/mind2web-derived-2026-12-15.jsonl"))
# extra unique Mind2Web click/type beyond capped dose (train tasks only)
dose_texts={t for t,_ in dose}
extra_mind=[]
for act in ("click","type"):
    pool=sorted([t for t,a in full if a==act and t not in dose_texts],
                key=lambda t:hashlib.sha256(t.encode()).hexdigest())
    extra_mind += [(t,act) for t in pool[:150]]
alt=load(ROOT/"model/alternatives-derived-2026-12-15.jsonl")
def pick(rows,n):
    rows=sorted(rows,key=lambda r:hashlib.sha256(r["text"].encode()).hexdigest())
    seen=set(); out=[]
    for r in rows:
        if r["text"] in seen: continue
        seen.add(r["text"]); out.append((r["text"],r["browser_action"]))
        if len(out)>=n: break
    return out
agent=[r for r in alt if r["source"].startswith("agentnet") and not r["heldout"]]
wv=[r for r in alt if r["source"].startswith("webvoyager") and not r["heldout"]]
ab=[(r["text"],r["browser_action"]) for r in alt if r["source"].startswith("assistantbench")]
def agent_dose(search,goto,click,typ,other=20):
    return (pick([r for r in agent if r["browser_action"]=="search"],search)
     +pick([r for r in agent if r["browser_action"]=="goto"],goto)
     +pick([r for r in agent if r["browser_action"]=="click"],click)
     +pick([r for r in agent if r["browser_action"]=="type"],typ)
     +pick([r for r in agent if r["browser_action"] in("play","scroll")],other))
synthetic=load(ROOT/"model/browser-intent-ur-2026-12-15.test.jsonl")
def evrows(rows): return [{"text":r["text"],"action":r["browser_action"],"lang":"english"} for r in rows]
eval_sets={
 "synthetic_overall":synthetic,
 "mind2web_heldout":mind_held,
 "agentnet_heldout":evrows([r for r in alt if r["source"].startswith("agentnet") and r["heldout"]][:600]),
 "webvoyager_heldout":evrows([r for r in alt if r["source"].startswith("webvoyager") and r["heldout"]]),
 "dev_seen_DEBUG_ONLY":load(ROOT/"model/browser-intent-dev-seen-2026-12-15.jsonl"),
}
arms={
 "A without alternatives": base+dose,
 "B previous dose": base+dose+agent_dose(150,100,80,50)+pick(wv,200)+ab,
 "C rebalanced": base+dose+extra_mind+agent_dose(60,60,150,120)+pick(wv,100)+ab,
 "D stronger rebalance": base+dose+extra_mind+agent_dose(40,40,200,170)+pick(wv,60)+ab,
 "E C + mind dose x2 weight": base+dose+dose+agent_dose(60,60,150,120)+pick(wv,100)+ab,
 "F intermediate": base+dose+extra_mind+agent_dose(100,80,120,100)+pick(wv,150)+ab,
 "G B + extra mind": base+dose+extra_mind+agent_dose(150,100,80,50)+pick(wv,200)+ab,
}
import os
only=os.environ.get('ARMS','')
results=[]
for name,train in arms.items():
    if only and name[0] not in only.split(','): continue
    print(name,"train",len(train),collections.Counter(a for _,a in train),flush=True)
    r=ev.score_arm(name,train,actions,eval_sets)
    r["overall_macro"]=round(sum(r[k]["mean_accuracy"] for k in
        ("synthetic_overall","mind2web_heldout","agentnet_heldout","webvoyager_heldout"))/4,4)
    results.append(r)
    for k in eval_sets:
        s=r[k]; print(f"  {k:<22} n={s['n']} mean={s['mean_accuracy']:.1%} traps={s['chrome_traps_wrong_per_seed']}/{s['chrome_traps_n']}")
    print(f"  click/type synthetic {r['synthetic_overall_click_type']} overall_macro={r['overall_macro']:.1%}")
Path(ROOT/"model/alternatives-rebalanced-eval-2026-12-15.json").write_text(json.dumps(results,indent=2)+"\n")
best=max(results,key=lambda r:r["overall_macro"])
print("BEST overall:",best["arm"],f"{best['overall_macro']:.1%}")
