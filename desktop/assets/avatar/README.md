# Kelik avatar layers (reference-derived, both arms down)

Cut directly from the AI-generated reference
`~/workspace/imagine_media/media-generation-edit-the-first-image-keep-the-0-41c2f147-ac3d-4795-aeaf-9adf503df6c6.webp`
(1152×2048, adult man in dark green shalwar kameez, brown Peshawari chappal,
watch on viewer-right wrist, **both arms down, both hands visible, no pocket
hand**, plain beige background). **Generated-reference-derived artwork — not
a photograph of a real person and not a real robot.** No new AI generation:
beige background removed by colour/flood-fill (PIL + NumPy + SciPy), edge
alpha feathered, beige fringe decontaminated, figure segmented with
hand-placed polygons measured from silhouette/green/skin row scans + grid
crops of this image. Flat 2D puppet rig — not exact 3D.

Rebuild any time with `python3 build_layers.py` (same folder; also writes
the preview sheet to `~/workspace/your_files/kelik-3.20.68-proof/avatar-rig-preview.jpg`).
`build_joint_layers.py` is the OLD raised-arm/pocket-hand pose — superseded,
do not run.

Naming: `arm_right`/`leg_right` = person's right = **viewer-left**;
`arm_left`/`leg_left` = viewer-right (watch arm).

## Layers (1152×2048 canvas coords; offset = cropped PNG top-left)

| Layer | Offset | Size | Pivot (full) | Pivot (local) | Order |
|---|---|---|---|---|---|
| leg_right_thigh | 345,1010 | 217×601 | hip 468,1090 | 123,80 | 10 |
| leg_right_shin | 228,1390 | 328×610 | knee 448,1500 | 220,110 | 11 |
| leg_left_thigh | 584,1010 | 214×601 | hip 688,1090 | 104,80 | 12 |
| leg_left_shin | 588,1390 | 209×616 | knee 692,1500 | 104,110 | 13 |
| kurta_lower | 345,980 | 481×488 | waist 595,1060 | 250,80 | 20 |
| torso_upper | 384,376 | 468×775 | waist 595,1060 | 211,684 | 30 |
| arm_right_upper | 311,444 | 175×447 | shoulder 420,505 | 109,61 | 40 |
| arm_right_forearm | 291,750 | 128×495 | elbow 360,820 | 69,70 | 41 |
| arm_left_upper | 730,439 | 193×462 | shoulder 798,505 | 68,66 | 42 |
| arm_left_forearm | 735,760 | 188×454 | elbow 862,830 | 127,70 | 43 |
| head | 436,96 | 250×377 | neck 590,430 | 154,334 | 50 |
| full (fallback) | 228,96 | 695×1910 | — | — | — |

Joint placement measured from the image: elbows at sleeve-crease clusters
(R y780–860, L y760–900); knees at hip→ankle midpoint just below the kurta
hem (y~1435); hips hidden under the kurta on the leg centrelines.

## Joint quality

- Elbow/knee splits are **rounded caps centred on the joint pivot**:
  proximal extends past the joint and distal extends above it — arms 65px
  each way, legs 105px each way (leg cap must exceed half the ~200px baggy
  shalwar width or a 40–60° shin bend opens a background wedge). Overlap
  pixels are duplicated identically, so rest pose recomposes the cutout
  (mean abs diff 0.031, 24 uncovered fg px of 758,560) and the concentric
  caps keep the joint covered through rotation.
- **Thigh is a real hip→knee segment** (y1010–1611 with cap), shin is
  knee→chappal (y1390–2006). The thigh's top is duplicated kurta cloth
  drawn **behind** `kurta_lower` (hip is hidden under the kurta), tapered
  toward the hip so a rotated thigh doesn't flap past the kurta edge.
- Upper arm is shoulder→elbow, forearm elbow→hand (left forearm includes
  watch + hand). Arm layers extend into the torso at the shoulder;
  torso/kurta subtract the arm masks below the shoulder so raising an arm
  reveals the kurta edge, not a leftover sleeve.
- Kurta cloth behind both hands is **inpainted** into `kurta_lower`
  (smooth per-row cloth profile, only where the hand actually was), so
  lifting a forearm reveals cloth, not a hole or a leftover hand.

Draw in draw_order. **Parent distal to proximal (FK):** forearm follows
upper, shin follows thigh, arms/head follow torso, all follow hip/root.
Canvas pattern per layer (scale `s` = display height / 2048), after FK
transform of the pivot:

```js
ctx.save();
ctx.translate(pivotFull.x * s, pivotFull.y * s);
ctx.rotate(angleRad); // canvas: clockwise-positive (PIL preview is CCW+)
ctx.drawImage(img, (offset.x - pivotFull.x) * s, (offset.y - pivotFull.y) * s,
              img.width * s, img.height * s);
ctx.restore();
```

## Safe envelopes (eyeballed in preview sheet: rest / wave / knee-bent / dance)

- **Elbow:** flexion to ~150° (wave: upper −28°, forearm −150° rel. upper,
  hand up beside head, no gap), extension/outward ~60°.
- **Shoulder:** ±~55° outward raise tested in dance (±28° + forearm ±100°);
  armpit wedge is natural background, torso edge intact.
- **Knee:** shin ±~55° tested (right −52°, left +38° in preview), no wedge.
- **Hip/thigh:** ±~15–20° (kurta hem is the limit; beyond that thigh cloth
  shows at the kurta side as a same-green fold).
- **Head:** ±~10° tilt/nod around neck; collar copy under head hides seam.
- **Kurta sway:** ±3–4° around waist. **Torso:** ±4°.
- Dance = arms out/up + legs apart + knee bends + head tilt + kurta sway +
  whole-group bounce. Fall/get-up = rotate whole group around ground pivot
  (~590,1990) + soft ellipse shadow (floor shadow removed from cutout).

## Known limits (honest)

- Flat 2D puppet: no turning, no new poses; hands/feet can't re-pose
  (wave hand keeps its rest orientation, palm reads sideways).
- Revealed kurta behind the left hand shows a soft hand-shaped shading
  patch (inpaint + the original hand shadow/side-pocket slit) — visible on
  close zoom, reads as a pocket/fold at avatar display size.
- A small sole/contact-shadow remnant stays under the left chappal; reads
  as contact shadow.
- Full-resolution layers (~2.1 MB + 1.3 MB full.png). Downscale copies for
  the desktop app if bundle size matters (height 1024 = halve all coords).
