# Kelik movement data

Best source: CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu).
Attribution: The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.
Terms: free for all uses; may be included in commercially-sold products; may not resell the data directly, even in converted form. Ship curves inside Kelik as part of the product, never sell/share them as a standalone motion pack.

`kelik-motion-curves.json` (589 KB): wave, dance, walk, sit_stand, fall, get_up joint-angle curves at 30 fps, converted from the ASF/AMC clips in `cmu/`. Player must interpolate + ease, drive joints (shoulder/elbow/wrist, hip/knee/ankle, spine/head), plant feet, add cloth lag. Never rigid-rotate the whole avatar.
Fall clip CMU 85_15 is acrobatic/stylised; for a natural fall use GMDCSA-24 (CC BY 4.0, attribution) pose landmarks as reference/eval and CMU 113_08 lay-down/get-up timing.
