# SUPERSEDED 2026-12-17: old raised-arm/pocket-hand pose. Do NOT run -
# it rewrites layers/manifest with old offsets. Use build_layers.py
# (new both-arms-down reference, jointed layers built in one pass).
#!/usr/bin/env python3
"""Split leg_left / leg_right / arm_left into jointed proximal+distal layers.

Flat 2D puppet rig, same 1152x2048 full-canvas coordinates as manifest.json.
Joint placement measured from the artwork:
  - Kurta hem ~y1425 sits at/just above the knee (kurta length); hip(hidden
    under kurta, ~y1010-1120) to ankle (~y1880) midpoint puts the knee centre
    at ~y1450-1500. Knees placed y=1500, x = leg centreline there
    (left cx~692, right cx~447 from alpha row scans).
  - Left elbow: shoulder pivot (838,500), wrist/watch ~y990 -> midpoint
    ~y745; sleeve crease cluster y760-870, outer silhouette widest y~802
    (x929) then narrows. Elbow centre placed (865,805).
Split: rounded caps centred on the joint pivot. Proximal layer extends
R px past the joint, distal extends R px above it (R=65 legs, 60 arm),
tapering to a straight split at the silhouette edges. Overlap pixels are
duplicated identically, so rest pose recomposes and +/-40deg distal
rotation keeps the concentric caps covering the joint (no gap).
The thin torso sliver duplicated inside arm_left (x<806, y660-950, left of
the arm/torso gap) is trimmed from both arm splits; torso_upper already
covers those pixels at rest (verified by rest-composite diff below).
Old layers are kept in the manifest; new layers REPLACE them in the rig
(do not draw both). Distal pivots must be parented: apply proximal
rotation first, then distal rotation about the moved joint.
"""
import json, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont

BASE = '/home/hatch/workspace/kelik/desktop/assets/avatar'
PROOF = '/home/hatch/workspace/your_files/kelik-3.20.68-proof/avatar-joints-preview.jpg'
W, H = 1152, 2048

# src: (offset, proximal_name, proximal_pivot, distal_name, joint_pivot, axis_u, R, orders)
SPLITS = {
    'leg_right': ((221, 1434), 'leg_right_thigh', (450, 1470),
                  'leg_right_shin', (448, 1500), (-0.121, 0.993), 65, (10, 11)),
    'leg_left':  ((549, 1434), 'leg_left_thigh', (690, 1470),
                  'leg_left_shin', (690, 1500), (-0.054, 0.999), 65, (12, 13)),
    'arm_left':  ((742, 452), 'arm_left_upper', (838, 500),
                  'arm_left_forearm', (865, 805), (-0.160, 0.987), 60, (40, 43)),
}

yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

def load_full(name, offset):
    c = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    c.alpha_composite(Image.open(f'{BASE}/{name}.png').convert('RGBA'), offset)
    return np.array(c).astype(np.float32)

def split_layers(src):
    offset, pname, ppivot, dname, joint, u, R, orders = SPLITS[src]
    img = load_full(src, offset)
    dx, dy = xx - joint[0], yy - joint[1]
    t = dx * u[0] + dy * u[1]          # along limb, + distal
    s = -dx * u[1] + dy * u[0]         # across limb
    cap = np.sqrt(np.maximum(R * R - s * s, 0))
    prox_m = np.clip((cap - t + 2) / 2.0, 0, 1)      # full to t=+cap, feather beyond
    dist_m = np.clip((t + cap + 2) / 2.0, 0, 1)      # full from t=-cap, feather beyond
    if src == 'arm_left':
        # trim duplicated torso sliver left of arm/torso gap, y660-950
        band = np.clip((yy - 650) / 30, 0, 1) * np.clip((960 - yy) / 30, 0, 1)
        keep = 1 - band * np.clip(0.5 + (806 - xx) / 2.0, 0, 1)
        prox_m *= keep
        dist_m *= keep
        # trim kurta pocket cloth left/below the hand (y>1000, left of the
        # hand-skin diagonal) from forearm; kurta_lower covers it at rest
        xb = 760 + 0.28 * (yy - 1000)
        pocket = np.clip((yy - 995) / 20, 0, 1) * np.clip(0.5 + (xb - xx) / 2.0, 0, 1)
        dist_m *= (1 - pocket)
        dist_m *= np.clip((1094 - yy) / 4, 0, 1)  # below hand tip = kurta slit cloth
    out = {}
    for name, m, pivot, order in [(pname, prox_m, ppivot, orders[0]),
                                  (dname, dist_m, joint, orders[1])]:
        a = img.copy()
        a[..., 3] *= m
        out[name] = (Image.fromarray(a.astype(np.uint8)), pivot, order, src)
    return out

def save_cropped(name, img):
    a = np.array(img)[..., 3]
    ys, xs = np.where(a > 4)
    x0, x1 = max(xs.min() - 4, 0), min(xs.max() + 5, W)
    y0, y1 = max(ys.min() - 4, 0), min(ys.max() + 5, H)
    img.crop((x0, y0, x1, y1)).save(f'{BASE}/{name}.png', optimize=True)
    return int(x0), int(y0), int(x1 - x0), int(y1 - y0)

new_layers = {}
for src in SPLITS:
    new_layers.update(split_layers(src))

# Kurta slit cloth below the left hand (x~782-816, y>1090) existed ONLY in
# arm_left; trimmed from forearm above, so duplicate it into kurta_lower
# (its actual garment) or rest pose would hole. Idempotent union, same
# offset/size (slit is inside kurta_lower's existing bbox).
_kurta = load_full('kurta_lower', (339, 1024))
_arm = load_full('arm_left', (742, 452))
_slit = (yy > 1088) & (_arm[..., 3] > _kurta[..., 3])
_kurta[_slit] = _arm[_slit]
_kimg = Image.fromarray(_kurta.astype(np.uint8))
_kx, _ky, _kw, _kh = save_cropped('kurta_lower', _kimg)
print('kurta_lower slit union: offset', _kx, _ky, 'size', _kw, _kh)

manifest = json.load(open(f'{BASE}/manifest.json'))
manifest['layers'] = [l for l in manifest['layers'] if l['name'] not in new_layers]
for name, (img, pivot, order, src) in new_layers.items():
    x, y, w, h = save_cropped(name, img)
    entry = {'name': name, 'file': f'{name}.png', 'draw_order': order,
             'offset': [x, y], 'size': [w, h],
             'pivot_full': list(pivot), 'pivot_local': [pivot[0] - x, pivot[1] - y],
             'replaces': src}
    manifest['layers'].append(entry)
    print(name, 'offset', x, y, 'size', w, h, 'pivot_full', pivot,
          'pivot_local', entry['pivot_local'], 'order', order)
manifest['layers'].sort(key=lambda l: l['draw_order'])
manifest['note'] = ('Generated-reference-derived cutout layers, not a photo of a real person/robot. '
  'Rest pose recomposes the cutout; overlaps duplicate pixels at joints. '
  'Jointed layers leg_*_thigh/shin and arm_left_upper/forearm REPLACE leg_left/leg_right/arm_left '
  '(kept for fallback) - do not draw both. Parent distal rotation to proximal.')
with open(f'{BASE}/manifest.json', 'w') as f:
    json.dump(manifest, f, indent=2)

# ---- compose rig (new layers replace old) ----
rig = {}
for l in manifest['layers']:
    if l['name'] in SPLITS:      # skip replaced originals
        continue
    c = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    c.alpha_composite(Image.open(f"{BASE}/{l['file']}").convert('RGBA'), tuple(l['offset']))
    rig[l['name']] = (c, tuple(l['pivot_full']), l['draw_order'])

def compose(angles):
    """angles: name->deg PIL CCW+. Distal parented to proximal."""
    parent = {'leg_left_shin': 'leg_left_thigh', 'leg_right_shin': 'leg_right_thigh',
              'arm_left_forearm': 'arm_left_upper'}
    canvas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    for name, (img, pivot, order) in sorted(rig.items(), key=lambda kv: kv[1][2]):
        im = img
        if angles.get(name):
            im = im.rotate(angles[name], resample=Image.BICUBIC, center=pivot)
        p = parent.get(name)
        if p and angles.get(p):
            im = im.rotate(angles[p], resample=Image.BICUBIC, center=rig[p][1])
        canvas.alpha_composite(im)
    return canvas

rest = compose({})
full = Image.new('RGBA', (W, H), (0, 0, 0, 0))
full.alpha_composite(Image.open(f'{BASE}/full.png').convert('RGBA'), (179, 97))
diff = np.abs(np.array(rest).astype(int) - np.array(full).astype(int))
print('rest(new rig) vs full: max', diff.max(), 'mean', round(float(diff.mean()), 4),
      'alpha>10 diff px', int((diff[..., 3] > 10).sum()))

bent_a = compose({'leg_left_thigh': 6, 'leg_left_shin': 32,
                  'leg_right_thigh': -5, 'leg_right_shin': -20,
                  'arm_left_upper': 4, 'arm_left_forearm': -35})
bent_b = compose({'leg_left_thigh': -4, 'leg_left_shin': -32,
                  'leg_right_thigh': 5, 'leg_right_shin': 30,
                  'arm_left_upper': -4, 'arm_left_forearm': 28})

# joint map: tint new layers, mark pivots
tints = {'leg_right_thigh': (255, 90, 90), 'leg_right_shin': (255, 170, 60),
         'leg_left_thigh': (90, 200, 255), 'leg_left_shin': (90, 255, 170),
         'arm_left_upper': (255, 90, 220), 'arm_left_forearm': (255, 240, 90)}
jmap = Image.new('RGBA', (W, H), (0, 0, 0, 0))
for name, (img, pivot, order) in sorted(rig.items(), key=lambda kv: kv[1][2]):
    im = img
    if name in tints:
        a = np.array(im).astype(np.float32)
        a[..., :3] = a[..., :3] * 0.45 + np.array(tints[name]) * 0.55
        im = Image.fromarray(a.astype(np.uint8))
    jmap.alpha_composite(im)
d = ImageDraw.Draw(jmap)
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 30)
    font_s = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 24)
    font_t = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 20)
except Exception:
    font = font_s = font_t = ImageFont.load_default()
for name, (img, pivot, order) in rig.items():
    if name in tints:
        d.ellipse([pivot[0] - 12, pivot[1] - 12, pivot[0] + 12, pivot[1] + 12],
                  outline=(255, 255, 255), width=4)
        lx = pivot[0] - 16 - d.textlength(name, font=font_s) if pivot[0] > 800 else pivot[0] + 16
        d.text((lx, pivot[1] - 14), name, fill=(255, 255, 255), font=font_s)

CROP = (140, 70, 1010, 2048)
panels = [('REST (jointed layers)', rest),
          ('BENT A knees+32/-20 elbow-35', bent_a),
          ('BENT B knees-32/+30 elbow+28', bent_b),
          ('JOINT MAP (pivots circled)', jmap)]
pw = 430
ph = int(pw * (CROP[3] - CROP[1]) / (CROP[2] - CROP[0]))
sheet = Image.new('RGB', (pw * 4, ph + 44 + 330), (18, 22, 30))
for i, (label, im) in enumerate(panels):
    bg = Image.new('RGBA', (W, H), (24, 30, 40, 255))
    bg.alpha_composite(im)
    sheet.paste(bg.crop(CROP).resize((pw, ph), Image.LANCZOS).convert('RGB'), (i * pw, 44))
    ImageDraw.Draw(sheet).text((i * pw + 10, 12), label, fill=(255, 230, 120), font=font_t)
# zoom row from BENT A: knees + elbow
zooms = [('BENT A knees zoom', bent_a, (220, 1380, 900, 2048)),
         ('BENT A elbow zoom', bent_a, (600, 650, 1010, 1200)),
         ('BENT B knees zoom', bent_b, (220, 1380, 900, 2048)),
         ('BENT B elbow zoom', bent_b, (600, 650, 1010, 1200))]
for i, (label, im, crop) in enumerate(zooms):
    bg = Image.new('RGBA', (W, H), (24, 30, 40, 255))
    bg.alpha_composite(im)
    z = bg.crop(crop)
    z.thumbnail((pw, 300), Image.LANCZOS)
    sheet.paste(z.convert('RGB'), (i * pw + (pw - z.width) // 2, ph + 44 + 30))
    ImageDraw.Draw(sheet).text((i * pw + 10, ph + 50), label, fill=(160, 220, 255), font=font_s)
os.makedirs(os.path.dirname(PROOF), exist_ok=True)
sheet.save(PROOF, quality=92)
print('preview ->', PROOF, sheet.size)
