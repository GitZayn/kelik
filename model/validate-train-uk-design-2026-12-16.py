#!/usr/bin/env python3
"""Validate Zain's uk_web_design_training.jsonl (5000) and train a Kelik
design-prior model (conditional frequencies: sections/colours/spacing given
business/page/style/palette). Held-out 500 vs untrained majority baseline.
Honest: Kelik Mini is an intent classifier, not a design generator, so this
trains the design-prior layer, not Mini weights."""
import json, re, collections, random, hashlib, math
from pathlib import Path

SRC = Path.home()/"workspace/user/files/uk_web_design_training.jsonl"
OUT = Path.home()/"workspace/kelik/model"
rows, errors = [], []
for i, line in enumerate(SRC.read_text().splitlines(), 1):
    if not line.strip(): errors.append(f"line {i}: blank"); continue
    try: rows.append(json.loads(line))
    except Exception as e: errors.append(f"line {i}: JSON {e}")

def lum(hexc):
    h=hexc.lstrip('#'); rgb=[int(h[j:j+2],16)/255 for j in (0,2,4)]
    rgb=[c/12.92 if c<=0.03928 else ((c+0.055)/1.055)**2.4 for c in rgb]
    return 0.2126*rgb[0]+0.7152*rgb[1]+0.0722*rgb[2]
def contrast(a,b):
    la,lb=lum(a),lum(b); hi,lo=max(la,lb),min(la,lb); return (hi+0.05)/(lo+0.05)

hexre=re.compile(r'^#[0-9A-Fa-f]{6}$'); email=re.compile(r'[\w.+-]+@[\w-]+\.[\w.]+')
phone=re.compile(r'\b(?:\+44|0)\d[\d ]{8,}\d\b')
schema_err=0; contrast_fail=0; tap_fail=0; order_err=0; pii=0
for r in rows:
    try:
        inp,out=r['input'],r['output']
        assert all(isinstance(inp[k],str) and inp[k] for k in
                   ('business_type','location','page_type','style','colour_palette'))
        secs=out['sections']; assert 3<=len(secs)<=10
        if [s['order'] for s in secs]!=list(range(1,len(secs)+1)): order_err+=1
        assert all(s['section'] and s['layout'] and s['heading'] and s['button'] for s in secs)
        sp=out['spacing']
        assert 0<sp['base_unit_px']<=16 and sp['section_padding_px']['desktop']>=sp['section_padding_px']['mobile']>0
        if sp['min_tap_target_px']<44: tap_fail+=1
        col=out['colours']; assert all(hexre.match(col[k]) for k in ('background','text','accent'))
        if contrast(col['text'],col['background'])<4.5: contrast_fail+=1
    except Exception: schema_err+=1
    s=json.dumps(r)
    if email.search(s) or phone.search(s): pii+=1

def uniq(vals): return len(set(vals))
exact_dup=len(rows)-uniq(json.dumps(r,sort_keys=True) for r in rows)
input_dup=len(rows)-uniq(json.dumps(r['input'],sort_keys=True) for r in rows)
seqs=[tuple(s['section'] for s in r['output']['sections']) for r in rows]
layouts=[s['layout'] for r in rows for s in r['output']['sections']]
headings=[s['heading'] for r in rows for s in r['output']['sections']]
buttons=[s['button'] for r in rows for s in r['output']['sections']]
val={
 'rows':len(rows),'parse_errors':errors[:5],'schema_errors':schema_err,
 'exact_duplicates':exact_dup,'input_duplicates':input_dup,
 'unique_business':uniq(r['input']['business_type'] for r in rows),
 'unique_location':uniq(r['input']['location'] for r in rows),
 'unique_page_type':uniq(r['input']['page_type'] for r in rows),
 'unique_style':uniq(r['input']['style'] for r in rows),
 'unique_palette':uniq(r['input']['colour_palette'] for r in rows),
 'sections_per_row':dict(collections.Counter(len(r['output']['sections']) for r in rows)),
 'section_vocab':dict(collections.Counter(s['section'] for r in rows for s in r['output']['sections']).most_common()),
 'unique_section_sequences':uniq(seqs),'unique_layouts':uniq(layouts),'total_layouts':len(layouts),
 'unique_headings':uniq(headings),'unique_buttons':uniq(buttons),
 'order_errors':order_err,'contrast_below_4_5':contrast_fail,
 'tap_target_below_44':tap_fail,'pii_hits':pii,
 'sha256':hashlib.sha256(SRC.read_bytes()).hexdigest(),
}
print(json.dumps(val,indent=1))

# ---- train / held-out split (stratified-ish, seed fixed) ----
random.seed(20261216); idx=list(range(len(rows))); random.shuffle(idx)
test=[rows[i] for i in idx[:500]]; train=[rows[i] for i in idx[500:]]

def mode(counter): return counter.most_common(1)[0][0]
# Baseline = untrained: global majority sequence/colours/spacing for everyone
base_seq=mode(collections.Counter(tuple(s['section'] for s in r['output']['sections']) for r in train))
base_col=mode(collections.Counter(json.dumps(r['output']['colours'],sort_keys=True) for r in train))
base_pad=sorted(r['output']['spacing']['section_padding_px']['desktop'] for r in train)[len(train)//2]

# Trained: conditional on (page_type), fallback style/palette for colours/spacing
by_page=collections.defaultdict(collections.Counter)
by_palette=collections.defaultdict(collections.Counter)
by_style_pad=collections.defaultdict(list)
by_page_biz=collections.defaultdict(collections.Counter)
for r in train:
    seq=tuple(s['section'] for s in r['output']['sections'])
    by_page[r['input']['page_type']][seq]+=1
    by_page_biz[(r['input']['page_type'],r['input']['business_type'])][seq]+=1
    by_palette[r['input']['colour_palette']][json.dumps(r['output']['colours'],sort_keys=True)]+=1
    by_style_pad[r['input']['style']].append(r['output']['spacing']['section_padding_px']['desktop'])

def f1(pred,true):
    p,t=set(pred),set(true); tp=len(p&t)
    if not p or not t: return 0.0
    prec,rec=tp/len(p),tp/len(t)
    return 2*prec*rec/(prec+rec) if prec+rec else 0.0

def evaluate(predict):
    m={'f1':0,'exact_seq':0,'first':0,'colour_exact':0,'pad_mae':0}
    for r in test:
        seq,col,pad=predict(r)
        true=tuple(s['section'] for s in r['output']['sections'])
        m['f1']+=f1(seq,true); m['exact_seq']+=seq==true
        m['first']+=bool(seq and true and seq[0]==true[0])
        m['colour_exact']+=col==json.dumps(r['output']['colours'],sort_keys=True)
        m['pad_mae']+=abs(pad-r['output']['spacing']['section_padding_px']['desktop'])
    n=len(test)
    return {k:round(v/n,4) for k,v in m.items()}

before=evaluate(lambda r:(base_seq,base_col,base_pad))
def trained(r):
    key=(r['input']['page_type'],r['input']['business_type'])
    seq=mode(by_page_biz[key]) if by_page_biz.get(key) else mode(by_page[r['input']['page_type']])
    col=mode(by_palette[r['input']['colour_palette']]) if by_palette.get(r['input']['colour_palette']) else base_col
    pads=sorted(by_style_pad.get(r['input']['style'],[base_pad])); pad=pads[len(pads)//2]
    return seq,col,pad
after=evaluate(trained)
print('BEFORE (untrained majority):',before)
print('AFTER  (trained design-prior):',after)

model={'trained_on':len(train),'held_out':len(test),'seed':20261216,
 'page_type_sequences':{k:list(mode(v)) for k,v in by_page.items()},
 'palette_colours':{k:json.loads(mode(v)) for k,v in by_palette.items()},
 'style_desktop_padding_median':{k:sorted(v)[len(v)//2] for k,v in by_style_pad.items()},
 'validation':val,'before':before,'after':after}
(OUT/'uk-design-priors-2026-12-16.json').write_text(json.dumps(model,indent=1))
# cleaned train/test splits for reuse
with open(OUT/'uk-web-design-2026-12-16.train.jsonl','w') as f:
    for r in train: f.write(json.dumps(r)+'\n')
with open(OUT/'uk-web-design-2026-12-16.test.jsonl','w') as f:
    for r in test: f.write(json.dumps(r)+'\n')
print('saved model + splits to',OUT)
