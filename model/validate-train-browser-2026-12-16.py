#!/usr/bin/env python3
"""Validate Zain's browser-task file and train a tiny candidate prior.

Source is only 20 tasks (40 EN/Roman-Urdu commands), not 5,000. This does
NOT retrain/ship Kelik Mini weights. It trains a transparent Naive Bayes
candidate that predicts website + task type + approval need, evaluated by
grouped leave-one-task-out CV (both languages held out together).
"""
import json, re, math, collections, hashlib
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent
SRC = Path.home() / "workspace/user/files/deepseek_jsonl_20261216_9feedf.txt"

TASK_TYPE = {
 "task_00001":"search","task_00002":"subscribe","task_00003":"like",
 "task_00004":"comment","task_00005":"post","task_00006":"message",
 "task_00007":"like","task_00008":"join","task_00009":"email-send",
 "task_00010":"search","task_00011":"create-label","task_00012":"search",
 "task_00013":"search","task_00014":"directions","task_00015":"search",
 "task_00016":"search","task_00017":"add-to-cart","task_00018":"track-order",
 "task_00019":"citation","task_00020":"search",
}
# Outward/account-changing final actions need explicit approval in Kelik.
APPROVAL = {"comment","post","message","email-send","add-to-cart","subscribe","join"}
ALLOWED_ACTIONS = {"open","click","type","press","scroll"}

def toks(s): return re.findall(r"[a-z0-9']+", s.lower())

class NB:
    def fit(self, xs, ys):
        self.classes = sorted(set(ys)); self.vocab = set()
        self.count = {c: collections.Counter() for c in self.classes}
        self.n = collections.Counter(ys); self.total = {c:0 for c in self.classes}
        for x,y in zip(xs,ys):
            for t in toks(x):
                self.vocab.add(t); self.count[y][t]+=1; self.total[y]+=1
        return self
    def predict(self,x):
        best=None
        for c in self.classes:
            score=math.log(self.n[c]/sum(self.n.values()))
            denom=self.total[c]+len(self.vocab)
            for t in toks(x):
                score+=math.log((self.count[c][t]+1)/denom)
            if best is None or score>best[1]: best=(c,score)
        return best[0]
    def dump(self):
        return {"classes":self.classes,"class_counts":dict(self.n),
                "token_counts":{c:dict(self.count[c]) for c in self.classes},
                "vocab_size":len(self.vocab)}

def main():
    rows=[]; errors=[]
    for i,line in enumerate(SRC.read_text().splitlines(),1):
        if not line.strip(): continue
        try: rows.append(json.loads(line))
        except Exception as e: errors.append(f"line {i}: {e}")
    required=["id","command_en","command_ur","website","url","steps","verify"]
    for r in rows:
        for k in required:
            if not r.get(k): errors.append(f"{r.get('id')}: missing {k}")
        if urlparse(r.get("url","")).scheme!="https": errors.append(f"{r.get('id')}: non-https url")
        if not r.get("steps") or r["steps"][0].get("action")!="open":
            errors.append(f"{r.get('id')}: first step is not open")
        for s in r.get("steps",[]):
            if s.get("action") not in ALLOWED_ACTIONS: errors.append(f"{r['id']}: bad action {s.get('action')}")
            if not s.get("target"): errors.append(f"{r['id']}: step without target")
            if s.get("action")=="type" and not s.get("value"): errors.append(f"{r['id']}: type without value")
    ids=[r["id"] for r in rows]
    dup=len(ids)-len(set(ids))
    websites=collections.Counter(r["website"] for r in rows)
    actions=collections.Counter(s["action"] for r in rows for s in r["steps"])
    approval_ids=[r["id"] for r in rows if TASK_TYPE[r["id"]] in APPROVAL]

    enriched=[]
    for r in rows:
        e=dict(r); e["task_type"]=TASK_TYPE[r["id"]]
        e["needs_approval"]=e["task_type"] in APPROVAL
        e["source"]="zain-browser-file-2026-12-16"; e["synthetic"]=True
        if e["needs_approval"]:
            e["steps"]=r["steps"][:-1]+[{"action":"ask-approval","target":"user",
                "value":"Approve this outward/account-changing action?"}]+r["steps"][-1:]
        enriched.append(e)
    # deterministic grouped split: every 5th task to test (4 tasks)
    test=[e for i,e in enumerate(enriched) if i%5==4]
    train=[e for i,e in enumerate(enriched) if i%5!=4]
    for name,data in [("train",train),("test",test)]:
        p=ROOT/f"browser-tasks-2026-12-16.{name}.jsonl"
        p.write_text("\n".join(json.dumps(x,ensure_ascii=False) for x in data)+"\n")

    # grouped LOO: hold out both language versions of one task
    texts=[]; labels={"website":[],"task_type":[],"needs_approval":[]}
    for e in enriched:
        for lang in ("command_en","command_ur"):
            texts.append(e[lang]); labels["website"].append(e["website"])
            labels["task_type"].append(e["task_type"])
            labels["needs_approval"].append(str(e["needs_approval"]))
    results={}
    for label,ys in labels.items():
        correct=0; majority=collections.Counter(ys).most_common(1)[0][0]
        base=sum(y==majority for y in ys)
        for hold in range(len(enriched)):
            idx=[i for i in range(len(texts)) if i//2!=hold]
            model=NB().fit([texts[i] for i in idx],[ys[i] for i in idx])
            for i in (hold*2,hold*2+1):
                correct += model.predict(texts[i])==ys[i]
        results[label]={"baseline_majority":base/len(ys),"loo":correct/len(ys),
                        "correct":correct,"n":len(ys),"majority":majority}
    final={label:NB().fit(texts,ys).dump() for label,ys in labels.items()}
    model_out={"kind":"browser-task-prior-candidate","version":"2026-12-16",
               "trained_tasks":len(enriched),"trained_texts":len(texts),
               "shipped":False,"models":final,"loo":results}
    (ROOT/"browser-task-priors-2026-12-16.json").write_text(json.dumps(model_out,indent=2))

    report=f"""# Browser dataset validate + train — 2026-12-16

Source: `{SRC.name}` — **{len(rows)} tasks / {len(texts)} commands (EN + Roman Urdu), not 5,000.**

## Validation
- Parse/schema errors: {len(errors)} {errors if errors else ''}
- Duplicate ids: {dup}
- Websites: {dict(websites)}
- Step actions: {dict(actions)}; total steps {sum(actions.values())}
- Every row has EN command, Roman-Urdu command, https URL, steps starting with open, and a verify line.
- Approval-needed tasks with no approval step in source: {len(approval_ids)} {approval_ids}. Converted rows insert an `ask-approval` step before the final outward/account-changing action.
- Quality limits: no login/secure-card, cookie, captcha, ad-skip, own-tab, visible-mouse, per-step verification, or failure/alternate-route steps. Task 9 says compose but sends, invents the email body, and uses “Ali” instead of an email address. Some verify lines are unreliable (like-button colour/count, bell icon, “Liked”). Order id in task 18 is treated as synthetic sample data, never a real order.

## Training (candidate only, not shipped)
Transparent Naive Bayes prior predicting website, task type, and approval need from the command. Kelik Mini weights were not changed: 20 tasks are far too few to retrain/ship Mini.

Grouped leave-one-task-out CV (both languages held out together, n=40 texts):

| label | majority baseline | trained LOO |
|---|---:|---:|
| website | {results['website']['baseline_majority']:.1%} | {results['website']['loo']:.1%} ({results['website']['correct']}/40) |
| task_type | {results['task_type']['baseline_majority']:.1%} | {results['task_type']['loo']:.1%} ({results['task_type']['correct']}/40) |
| needs_approval | {results['needs_approval']['baseline_majority']:.1%} | {results['needs_approval']['loo']:.1%} ({results['needs_approval']['correct']}/40) |

Honest read: only website prediction improved (site name is usually in the command); task-type and approval prediction are worse than the majority baseline. 20 tasks do not train this usefully. This is a seed set, not proof Kelik can do these tasks live. Real gain needs thousands of varied examples plus live task tests on Zain's PC.

Files: browser-tasks-2026-12-16.train.jsonl ({len(train)} tasks), .test.jsonl ({len(test)} tasks), browser-task-priors-2026-12-16.json.
Source SHA-256: {hashlib.sha256(SRC.read_bytes()).hexdigest()}
"""
    (ROOT/"browser-dataset-report-2026-12-16.md").write_text(report)
    print(report)

if __name__=="__main__": main()
