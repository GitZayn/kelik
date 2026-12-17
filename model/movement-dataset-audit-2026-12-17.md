# Movement dataset audit — Kelik avatar (2026-12-17)

Goal: natural wave/nod/walk/dance/fall/get-up/sit/stand/turn for the 2D Pakistani avatar, licence-clean for a shipped (possibly paid) app, small download, no paid signup. Not legal advice; re-check terms before commercial release.

## Verdict

**Use CMU Graphics Lab Motion Capture Database as the primary movement source**, plus **100STYLE (CC BY 4.0)** for stylised walk/dance locomotion variety, **GMDCSA-24 (CC BY 4.0)** fall videos as fall reference/eval, and **MediaPipe Pose/Face Landmarker (Apache-2.0)** for live mirroring (already bundled). Mixamo is a useful manual extra only (Adobe ID, no raw redistribution, no AI training).

Converted and ready for the avatar builder: `movement-data/kelik-motion-curves.json` (589 KB, 30 fps joint-angle curves: wave, dance, walk, sit_stand, fall, get_up) from CMU ASF/AMC clips in `movement-data/cmu/` (5.5 MB). Attribution + terms in `movement-data/README.md`.

## Candidates

| Source | Licence / commercial | Redistribution in shipped app | Format / size | Actions | Decision |
|---|---|---|---|---|---|
| CMU Mocap (mocap.cs.cmu.edu) | Free for all uses; may include in commercially-sold products; may NOT resell data directly even converted. Attribution requested for publications. | Yes, embedded in product; not as standalone data pack | ASF/AMC, C3D; BVH conversions exist; per-clip 0.2–1.5 MB | Wave (141_16, 113_27), dance twist (141_12), walk (141_19), sit stool (141_17), lay down/get up (113_08), sit/get up (113_15), fall (85_15 acrobatic) | **USE — primary** |
| 100STYLE (Zenodo 8127870) | CC BY 4.0 — commercial OK with attribution | Yes with credit | BVH, 100 locomotion styles, 4M+ frames, ~1.5 GB full; take single clips only | Stylised walk/run/idle/transitions, dance-like styles; no fall/wave | **USE — secondary, cherry-pick clips** |
| GMDCSA-24 fall (Zenodo 13354453) | CC BY 4.0 (dataset deposit; paper CC BY; repo code MIT — do not rely on code licence for videos) | Yes with attribution | RGB video, 160 clips (81 falls, 79 ADL), ~1.95 GB full | Natural falls + ADL, get-up in ADL | **USE — fall reference/eval, extract landmarks, don't bundle videos** |
| Mixamo (Adobe) | Royalty-free personal/commercial/non-profit incl. games; free with Adobe ID | Embedded in finished product yes; raw character/animation files NO; asset packs/templates NO; AI/ML training NO | FBX/DAE, per-animation download via website, no public API | Excellent wave/dance/fall/get-up/sit/walk library | Optional manual extra; needs Zain Adobe ID; never train Mini on it, never ship raw FBX |
| MediaPipe Pose/Face Landmarker | Apache-2.0 (framework + model card) | Yes | .task models, lite ~5 MB | Live 33 body + face landmarks | **USE — live mirroring (already in app)** |
| Three.js examples | Code MIT; example models/textures have own licences, some non-commercial | Code yes; assets check each | glTF examples | Idle/walk/run sample rigs | Code patterns only; don't ship example models unchecked |
| AMASS | Non-commercial research/education/art only; commercial + training for commercial prohibited; no redistribution | No | SMPL params, registration | Broad | **REJECT for shipping** (eval/research only) |
| HumanML3D | Derived from AMASS/HumanAct12; inherits non-commercial terms | No | Joint sequences + text | Text-to-motion | **REJECT for shipping** |
| AIST++ / AIST Dance DB | Annotations CC BY 4.0, but source DB: academic/research free; product/service use needs AIST commercial licence; redistribution prohibited | No without AIST licence | 3D dance + music | Dance | **REJECT for shipping** (reference only) |
| NTU RGB+D 60/120 | Academic research only; commercial needs ROSE Lab permission | No | Skeleton/RGB/depth, huge | Fall, wave, sit/stand etc. | **REJECT for shipping** (eval only) |
| Kinetics / UCF101 | Annotations CC BY 4.0 (Kinetics) / unclear (UCF101); videos are third-party YouTube, rights stay with uploaders | No for videos | Video clips, huge | Action classes | **REJECT for shipping assets/training** |
| BVH/FBX libraries generally | Varies per pack; many CC BY-NC-ND (e.g. LAFAN1) | Check each | BVH/FBX | Varies | Only CMU/100STYLE/ACCAD (CC BY 3.0) verified clean here |

## Integration notes for avatar builder

- Drive joints from curves, not whole-sprite transforms: root height/tilt, spine, head, shoulder/elbow/wrist, hip/knee/ankle. Interpolate (catmull-rom/ease), add anticipation + follow-through, cloth lag on kameez hem/sleeves/shalwar.
- Fall: CMU 85_15 is acrobatic (90 twists fall) — use its timing/hip-drop only, staged as knees→hips→torso→arms brace; natural-fall shape from GMDCSA-24 landmarks; get-up from CMU 113_08 second half.
- Trim walk to a clean loop (2 steps), wave to one greeting, dance twist loop to beat.
- Keep attribution in app About/licences: CMU line, 100STYLE CC BY 4.0 if used, GMDCSA-24 CC BY 4.0 if landmarks shipped, MediaPipe Apache-2.0.
- Never sell/share the curves as a motion pack (CMU term); embedded in Kelik only.

Sources checked 2026-12-17: mocap.cs.cmu.edu (+ subject pages 141/113/85), Adobe Mixamo FAQ/Additional Terms summaries, amass.is.tue.mpg.de/license.html, google.github.io/aistplusplus_dataset, aistdancedb terms, Zenodo 8127870 (100STYLE CC BY 4.0), GMDCSA-24 Data in Brief/Zenodo 13354453, MediaPipe model card/Apache-2.0, three.js MIT licence.
