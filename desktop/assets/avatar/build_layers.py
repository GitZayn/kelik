#!/usr/bin/env python3
"""Kelik avatar rig layers v2 - NEW reference, both arms down, hands visible.

Source: imagine_media/media-generation-edit-the-first-image-keep-the-0-
41c2f147-ac3d-4795-aeaf-9adf503df6c6.webp (1152x2048, same man, dark green
shalwar kameez, Peshawari chappal, watch on viewer-right wrist, NO pocket
hand). Generated-reference-derived cutout - not a photo of a real person,
not a real robot. Flat 2D puppet rig; no new AI generation.

Method: beige bg removed by colour model + flood-connect to border +
enclosed-pocket removal (arm/torso wedges), feathered alpha, beige fringe
decontaminated. Figure segmented with hand-placed polygons measured from
silhouette/green/skin row scans + grid crops of THIS image:
  neck (590,430) collar y385-465, chin ~370
  shoulder R(viewer-left) (420,505), L(viewer-right) (798,505)
  elbow R (360,820) sleeve-crease cluster y780-860, arm 318-400 wide
  elbow L (862,830) crease y760-900, arm 813-916 wide
  wrist R y~1045 hand to y1220; watch y1025-1085, hand L to y~1205
  waist (595,1060); kurta hem y~1435
  hip R (468,1090) L (688,1090) - hidden under kurta, leg centreline x
  knee R (448,1500) L (692,1500) - hip->ankle(1860) midpoint, just below hem
Joint splits: rounded caps centred on the joint pivot. Proximal extends
R px past the joint, distal R px above it (arms R=65, legs R=105 - leg cap
must exceed half the ~200px baggy-shalwar width or a 40-60deg shin bend
opens a background wedge at the silhouette edge). Overlap pixels are
duplicated identically, rest pose recomposes the cutout.
Thigh = real hip->knee segment: its top (y1020-1435) is duplicated kurta
cloth drawn BEHIND kurta_lower, so at rest it is hidden and rotating the
thigh only moves the shalwar below the hem. Shin = knee->chappal.
Kurta cloth behind both hands is inpainted (mirrored adjacent kurta) into
kurta_lower, restricted to where the hand/arm actually was, so lifting a
forearm reveals cloth, not a hole or a leftover hand. Torso/kurta masks
subtract the arm masks (below the shoulder cap) for the same reason.
Parent distal rotation to proximal (FK): forearm follows upper, shin
follows thigh, arms/head follow torso, everything follows hip/root.
"""
import json, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage

SRC = '/home/hatch/workspace/imagine_media/media-generation-edit-the-first-image-keep-the-0-41c2f147-ac3d-4795-aeaf-9adf503df6c6.webp'
OUT = '/home/hatch/workspace/kelik/desktop/assets/avatar'
PROOF = '/home/hatch/workspace/your_files/kelik-3.20.68-proof/avatar-rig-preview.jpg'
os.makedirs(OUT, exist_ok=True)
W, H = 1152, 2048
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

# ---------- cutout ----------
rgb = np.array(Image.open(SRC).convert('RGB')).astype(np.int16)
R, G, B = rgb[..., 0], rgb[..., 1], rgb[..., 2]
bg_like = (R > 165) & (G > 140) & ((R - B) > 28) & ((R - B) < 75) & ((G - B) > 12) & ((G - B) < 50)
lab, nlab = ndimage.label(bg_like)
border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
remove = set(border); enclosed = np.zeros_like(bg_like)
for i in range(1, nlab + 1):
    if i in border:
        continue
    m = lab == i
    if m.sum() > 200 and float((R - B)[m].mean()) < 48:
        remove.add(i); enclosed |= m
fg = ~np.isin(lab, list(remove))
lab2, n2 = ndimage.label(fg)
sizes = ndimage.sum(fg, lab2, range(1, n2 + 1))
fg = ndimage.binary_fill_holes(lab2 == (np.argmax(sizes) + 1))
fg &= ~ndimage.binary_dilation(enclosed, iterations=3)
# floor-shadow cores at soles
shadow = (yy > 1900) & (R > 115) & ((R - B) > 18) & ((R - B) < 72) & ((G - B) > 8) & ((G - B) < 45)
print('shadow px removed', int((fg & shadow).sum()))
fg &= ~shadow
d = ndimage.distance_transform_edt(fg) - ndimage.distance_transform_edt(~fg)
alpha = np.clip(0.5 + d / 2.0, 0, 1).astype(np.float32)
bg_est = np.array([243, 226, 200], dtype=np.float32)
c = rgb.astype(np.float32); a3 = alpha[..., None]
fg_rgb = np.clip(np.where(a3 > 0.02, (c - (1 - a3) * bg_est) / np.maximum(a3, 0.02), 0), 0, 255)
full_rgba = np.dstack([fg_rgb, alpha * 255]).astype(np.uint8)

def poly_mask(points, blur=1.2):
    m = Image.new('L', (W, H), 0)
    ImageDraw.Draw(m).polygon(points, fill=255)
    a = np.array(m.filter(ImageFilter.GaussianBlur(blur)), dtype=np.float32) / 255.0
    return np.clip((a - 0.5) * 3 + 0.5, 0, 1)  # ~1px feather; complements sum to 1

# ---------- whole-limb / body region polygons (full-canvas coords) ----------
# arm_right = person's right = viewer-left; arm_left = viewer-right (watch)
ARM_R = [(480,450),(350,440),(315,600),(300,800),(295,1000),(290,1080),
         (290,1245),(392,1245),(392,1080),(400,980),(410,880),(414,760),
         (420,640),(438,540),(480,500)]
ARM_L = [(735,450),(862,440),(920,600),(928,820),(908,1000),(878,1040),
         (872,1120),(862,1245),(728,1245),(733,1075),(800,995),(812,880),
         (808,730),(792,580),(735,520)]
LEG_R = [(375,1015),(562,1015),(560,1300),(560,1460),(550,1600),(518,1750),
         (478,1880),(472,1965),(228,2012),(238,1938),(328,1880),(333,1700),
         (338,1500),(350,1300)]
LEG_L = [(588,1015),(762,1015),(796,1300),(794,1460),(786,1600),(762,1780),
         (732,1885),(748,1965),(742,2012),(588,2012),(590,1900),(600,1750),
         (590,1580),(586,1400)]
TORSO = [(455,395),(545,380),(595,425),(655,380),(762,415),(852,460),
         (816,560),(812,700),(812,900),(798,985),(776,1025),(776,1110),(800,1145),
         (392,1145),(396,1020),(400,900),(408,700),(400,540),(384,475)]
KURTA = [(388,985),(800,985),(812,1150),(822,1450),(798,1462),(348,1462),
         (356,1300),(366,1150),(384,1030)]
HEAD  = [(428,82),(722,82),(722,358),(676,396),(642,442),(590,468),
         (536,442),(500,400),(428,378)]

arm_r_m, arm_l_m = poly_mask(ARM_R), poly_mask(ARM_L)
arm_any = np.maximum(arm_r_m, arm_l_m)
# thighs are behind kurta; never carry hand/thumb pixels that overlap them
leg_r_m = poly_mask(LEG_R) * (1 - arm_any)
leg_l_m = poly_mask(LEG_L) * (1 - arm_any)
# forearms must not carry kurta cloth beside/under the hand (it would stick
# out past the hand when the forearm rotates up): trim dark-green pixels
# inside the estimated kurta silhouette below the cuff line.
skin = ((R > 90) & ((R - B) > 30)).astype(np.float32)
greenish = 1.0 - skin  # kurta cloth + its shadow; skin hand exempt
watch_zone = ((yy > 1015) & (yy < 1095) & (xx > 775)).astype(np.float32)
greenish_l = greenish * (1 - watch_zone)
edge_l0 = np.minimum(800 + np.maximum(yy - 1000, 0) * 0.083, 820)
edge_r0 = 398 - np.maximum(yy - 1030, 0) * 0.133
arm_r_m = arm_r_m * (1 - np.clip((yy - 1045) / 20, 0, 1) * greenish * np.clip((xx - (edge_r0 - 6)) / 4, 0, 1))
arm_l_m = arm_l_m * (1 - np.clip((yy - 1005) / 20, 0, 1) * greenish_l * np.clip(((edge_l0 + 4) - xx) / 4, 0, 1))
arm_any = np.maximum(arm_r_m, arm_l_m)

# torso/kurta: subtract arms below shoulder cap (y>565) so a raised arm
# reveals kurta edge, not a duplicated sleeve/hand. Shoulder cloth above
# stays duplicated in torso (it is the shoulder the arm rotates around).
below_shoulder = np.clip((yy - 545) / 40.0, 0, 1)
torso_m = poly_mask(TORSO) * (1 - arm_any * below_shoulder)
kurta_m = poly_mask(KURTA) * (1 - arm_any)
head_m = poly_mask(HEAD)

# ---------- inpainted kurta cloth behind hands (into kurta_lower) ----------
# Fill only where hand/arm actually was (arm mask dilated) AND inside the
# estimated kurta silhouette; colour mirrored from adjacent kurta cloth.
def mirror_src(mirror_x):
    sx = np.clip((2 * mirror_x - xx).astype(int), 0, W - 1)
    return fg_rgb[yy.astype(int), sx]

kurta_rgba = np.dstack([fg_rgb, np.minimum(alpha, kurta_m) * 255]).astype(np.float32)
arm_dil = ndimage.binary_dilation(arm_any > 0.5, iterations=6)
# left hand/watch over kurta front: kurta right edge ~800@1000 -> 820@1240
edge_l = np.minimum(800 + np.maximum(yy - 1000, 0) * 0.083, 820)
fill_l = arm_dil & (yy > 1005) & (yy < 1245) & (xx > 725) & (xx < edge_l)
# right thumb/hand on kurta left edge: edge ~398@1030 -> 370@1240
edge_r = 398 - np.maximum(yy - 1030, 0) * 0.133
fill_r = arm_dil & (yy > 1055) & (yy < 1245) & (xx < 405) & (xx > edge_r)
def profile_src(col0, col1, shade_from, shade_to):
    # smooth cloth: per-row colour from adjacent kurta column band, shaded
    # toward the kurta edge. No mirrored fold shapes / flap outlines.
    prof = fg_rgb[:, col0:col1].mean(axis=1)          # (H,3)
    t = np.clip((xx - shade_from) / max(shade_to - shade_from, 1), 0, 1)
    shade = 1.0 - 0.06 * t
    return prof[yy.astype(int)] * shade[..., None]
for fill, src, inside in [
        (fill_l, profile_src(695, 725, 725, 815), xx < edge_l),
        (fill_r, profile_src(415, 445, 405, 365), xx > edge_r)]:
    fa = ndimage.gaussian_filter(fill.astype(np.float32), 8)
    fa = (np.clip(fa * 1.2, 0, 1) * inside)[..., None]
    kurta_rgba[..., :3] = kurta_rgba[..., :3] * (1 - fa) + src * fa
    kurta_rgba[..., 3] = np.maximum(kurta_rgba[..., 3], fa[..., 0] * 255)
    print('kurta inpaint fill px', int(fill.sum()))

_skin_in_kurta = (kurta_rgba[..., 3] > 10) & (rgb[..., 0] > 90) & ((rgb[..., 0] - rgb[..., 2]) > 30) & (yy > 1000)
kurta_rgba[_skin_in_kurta, :3] = profile_src(695, 725, 725, 815)[_skin_in_kurta]
print('skin fringe px cleaned in kurta', int(_skin_in_kurta.sum()))

# ---------- rounded-cap joint split ----------
def cap_split(mask, joint, axis_u, cap_r):
    """proximal/distal masks from a whole-limb mask. Each extends cap_r px
    past the joint along the limb axis, tapering round the pivot."""
    dx, dy = xx - joint[0], yy - joint[1]
    t = dx * axis_u[0] + dy * axis_u[1]
    s = -dx * axis_u[1] + dy * axis_u[0]
    cap = np.sqrt(np.maximum(cap_r * cap_r - s * s, 0))
    prox = mask * np.clip((cap - t + 2) / 2.0, 0, 1)
    dist = mask * np.clip((t + cap + 2) / 2.0, 0, 1)
    return prox.astype(np.float32), dist.astype(np.float32)

# name, mask, pivot_full, draw_order  (arm_right=viewer-left, arm_left=viewer-right+watch)
arm_r_up, arm_r_fo = cap_split(arm_r_m, (360, 820), (-0.09, 0.996), 65)
arm_l_up, arm_l_fo = cap_split(arm_l_m, (862, 830), (0.10, 0.995), 65)
leg_r_th, leg_r_sh = cap_split(leg_r_m, (448, 1500), (-0.03, 1.0), 105)
leg_l_th, leg_l_sh = cap_split(leg_l_m, (692, 1500), (0.0, 1.0), 105)
for _th, _cx in [(leg_r_th, 455), (leg_l_th, 690)]:
    _hw = 108 - np.clip((1500 - yy) / 350, 0, 1) * 53  # 108@knee -> 55@hip
    _th *= np.clip((_hw - np.abs(xx - _cx)) / 6 + 0.5, 0, 1)

LAYERS = [
    ('leg_right_thigh', leg_r_th, (468, 1090), 10),
    ('leg_right_shin',  leg_r_sh, (448, 1500), 11),
    ('leg_left_thigh',  leg_l_th, (688, 1090), 12),
    ('leg_left_shin',   leg_l_sh, (692, 1500), 13),
    ('kurta_lower',     None,     (595, 1060), 20),   # kurta_rgba (inpainted)
    ('torso_upper',     torso_m,  (595, 1060), 30),
    ('arm_right_upper', arm_r_up, (420, 505),  40),
    ('arm_right_forearm', arm_r_fo, (360, 820), 41),
    ('arm_left_upper',  arm_l_up, (798, 505),  42),
    ('arm_left_forearm', arm_l_fo, (862, 830), 43),
    ('head',            head_m,   (590, 430),  50),
]

def save_layer(name, rgba):
    ys, xs = np.where(rgba[..., 3] > 4)
    x0, x1 = max(int(xs.min()) - 4, 0), min(int(xs.max()) + 5, W)
    y0, y1 = max(int(ys.min()) - 4, 0), min(int(ys.max()) + 5, H)
    Image.fromarray(rgba[y0:y1, x0:x1].astype(np.uint8)).save(f'{OUT}/{name}.png', optimize=True)
    return x0, y0, x1 - x0, y1 - y0

manifest = {'canvas': {'width': W, 'height': H},
            'source': 'imagine_media/media-generation-edit-the-first-image-keep-the-0-41c2f147-ac3d-4795-aeaf-9adf503df6c6.webp',
            'note': ('Generated-reference-derived cutout layers (both arms down, hands visible, '
                     'watch on viewer-right wrist), not a photo of a real person/robot. Flat 2D puppet. '
                     'arm_right/leg_right = person right = viewer-left; arm_left/leg_left = viewer-right. '
                     'Rest pose recomposes the cutout; rounded-cap overlaps duplicate pixels at elbows/knees '
                     '(arms extend 65px past joint, legs 105px). Thigh top is duplicated kurta cloth behind '
                     'kurta_lower (hip hidden under kurta). Kurta cloth behind hands inpainted in kurta_lower. '
                     'Parent distal to proximal: forearm->upper->torso, shin->thigh, head->torso.'),
            'joints': {'neck': [590, 430], 'waist': [595, 1060],
                       'shoulder_right': [420, 505], 'elbow_right': [360, 820],
                       'shoulder_left': [798, 505], 'elbow_left': [862, 830],
                       'hip_right': [468, 1090], 'knee_right': [448, 1500],
                       'hip_left': [688, 1090], 'knee_left': [692, 1500]},
            'layers': []}
fx, fy, fw, fh = save_layer('full', full_rgba)
manifest['full'] = {'file': 'full.png', 'offset': [fx, fy], 'size': [fw, fh]}
print('full offset', fx, fy, 'size', fw, fh)

layer_imgs = {}
coverage = np.zeros((H, W), bool)
for name, mask, pivot, order in LAYERS:
    if name == 'kurta_lower':
        rgba = kurta_rgba
    else:
        rgba = np.dstack([fg_rgb, np.minimum(alpha, mask) * 255]).astype(np.float32)
    x, y, w, h = save_layer(name, rgba)
    coverage |= rgba[..., 3] > 127
    layer_imgs[name] = (Image.fromarray(rgba.astype(np.uint8)), pivot, order)
    manifest['layers'].append({'name': name, 'file': f'{name}.png', 'draw_order': order,
        'offset': [x, y], 'size': [w, h], 'pivot_full': list(pivot),
        'pivot_local': [pivot[0] - x, pivot[1] - y]})
    print(name, 'offset', x, y, 'size', w, h, 'pivot_full', pivot, 'pivot_local', pivot[0]-x, pivot[1]-y)

missing = fg & ~coverage
print('fg px', int(fg.sum()), 'uncovered fg px', int(missing.sum()))
if missing.sum():
    ul, un = ndimage.label(missing)
    for i in range(1, un + 1):
        m = ul == i
        if m.sum() > 40:
            ys2, xs2 = np.where(m)
            print('  uncovered cluster', int(m.sum()), 'x', xs2.min(), xs2.max(), 'y', ys2.min(), ys2.max())

with open(f'{OUT}/manifest.json', 'w') as f:
    json.dump(manifest, f, indent=2)

# ---------- compose with FK parenting (PIL rotate: CCW positive) ----------
PARENT = {'arm_right_forearm': 'arm_right_upper', 'arm_left_forearm': 'arm_left_upper',
          'leg_right_shin': 'leg_right_thigh', 'leg_left_shin': 'leg_left_thigh'}
def compose(angles, dy=0):
    canvas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    for name, (img, pivot, order) in sorted(layer_imgs.items(), key=lambda kv: kv[1][2]):
        im = img
        if angles.get(name):
            im = im.rotate(angles[name], resample=Image.BICUBIC, center=pivot)
        p = PARENT.get(name)
        if p and angles.get(p):
            im = im.rotate(angles[p], resample=Image.BICUBIC, center=layer_imgs[p][1])
        canvas.alpha_composite(im, (0, dy))
    return canvas

rest = compose({})
diff = np.abs(np.array(rest).astype(int) - full_rgba.astype(int))
print('rest vs full: max', diff.max(), 'mean', round(float(diff.mean()), 4),
      'alpha>10 diff px', int((diff[..., 3] > 10).sum()))

# wave: right (viewer-left) upper out 28deg CW + forearm up 150deg CW rel. upper
wave = compose({'arm_right_upper': -28, 'arm_right_forearm': -150, 'head': 6})
# knee-bent: right shin -52 (foot out), left shin +38, thighs slight
knee = compose({'leg_right_thigh': 8, 'leg_right_shin': -52,
                'leg_left_thigh': -6, 'leg_left_shin': 38})
# dance: arms out/up, legs apart + knee bends, head/kurta sway, bounce up
dance = compose({'arm_right_upper': -28, 'arm_right_forearm': -100,
                 'arm_left_upper': 28, 'arm_left_forearm': 100,
                 'leg_right_thigh': 14, 'leg_right_shin': -30,
                 'leg_left_thigh': -14, 'leg_left_shin': 30,
                 'head': -8, 'kurta_lower': 3}, dy=-35)

# joint map
tints = {'leg_right_thigh': (255,90,90), 'leg_right_shin': (255,170,60),
         'leg_left_thigh': (90,200,255), 'leg_left_shin': (90,255,170),
         'arm_right_upper': (255,90,220), 'arm_right_forearm': (255,240,90),
         'arm_left_upper': (160,120,255), 'arm_left_forearm': (90,255,240)}
jmap = Image.new('RGBA', (W, H), (0, 0, 0, 0))
for name, (img, pivot, order) in sorted(layer_imgs.items(), key=lambda kv: kv[1][2]):
    im = img
    if name in tints:
        a = np.array(im).astype(np.float32)
        a[..., :3] = a[..., :3] * 0.45 + np.array(tints[name]) * 0.55
        im = Image.fromarray(a.astype(np.uint8))
    jmap.alpha_composite(im)
d = ImageDraw.Draw(jmap)
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 24)
    font_t = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 21)
except Exception:
    font = font_t = ImageFont.load_default()
for poly in ([(385,1015),(545,1015),(552,1605),(355,1605)],
             [(618,1015),(758,1015),(790,1605),(600,1605)]):  # thigh extent (behind kurta)
    d.line(poly + [poly[0]], fill=(255, 255, 255), width=3)
for name, (img, pivot, order) in layer_imgs.items():
    if name in tints or name in ('head', 'kurta_lower'):
        d.ellipse([pivot[0]-11, pivot[1]-11, pivot[0]+11, pivot[1]+11], outline=(255,255,255), width=4)
        lx = pivot[0] - 15 - d.textlength(name, font=font) if pivot[0] > 760 else pivot[0] + 15
        d.text((lx, pivot[1]-13), name, fill=(255,255,255), font=font)

CROP = (0, 40, 1152, 2048)
panels = [('REST', rest), ('WAVE foreR up', wave), ('KNEE-BENT 52/38', knee),
          ('DANCE', dance), ('JOINT MAP', jmap)]
pw = 372  # 5 panels x 372 = 1860 wide sheet
ph = int(pw * (CROP[3]-CROP[1]) / (CROP[2]-CROP[0]))
sheet = Image.new('RGB', (pw*5, ph + 40 + 340), (18, 22, 30))
for i, (label, im) in enumerate(panels):
    bg = Image.new('RGBA', (W, H), (24, 30, 40, 255)); bg.alpha_composite(im)
    sheet.paste(bg.crop(CROP).resize((pw, ph), Image.LANCZOS).convert('RGB'), (i*pw, 40))
    ImageDraw.Draw(sheet).text((i*pw+8, 10), label, fill=(255,230,120), font=font_t)
zooms = [('WAVE elbow zoom', wave, (120, 380, 620, 1050)),
         ('DANCE kurta reveal L', dance, (620, 920, 1020, 1360)),
         ('KNEE zoom 52/38', knee, (180, 1320, 960, 2048)),
         ('DANCE elbows zoom', dance, (60, 300, 1090, 1000)),
         ('REST hands zoom', rest, (260, 950, 960, 1300))]
for i, (label, im, crop) in enumerate(zooms):
    bg = Image.new('RGBA', (W, H), (24, 30, 40, 255)); bg.alpha_composite(im)
    z = bg.crop(crop); z.thumbnail((pw, 300), Image.LANCZOS)
    sheet.paste(z.convert('RGB'), (i*pw + (pw-z.width)//2, ph+40+32))
    ImageDraw.Draw(sheet).text((i*pw+8, ph+46), label, fill=(160,220,255), font=font_t)
os.makedirs(os.path.dirname(PROOF), exist_ok=True)
sheet.save(PROOF, quality=92)
print('preview ->', PROOF, sheet.size)
print('done ->', OUT)
