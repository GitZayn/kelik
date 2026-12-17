"use strict";
/* Pose retargeting: MediaPipe Pose landmarks -> avatar bone target
   directions, so the 3D avatar's bones bend/turn/move exactly as
   the person in the video/camera does (Zain, 2026-12-17: "Bones ki
   bending wagera turn move rotate wagera usi video k hisab sy Karna
   chayea"). No staged animation while a pose is visible; staged
   actions are only the fallback when no person is detected.
   Input: 33 landmarks (x/y 0..1 image coords, y down, z depth with
   negative = closer to camera, visibility 0..1).
   Output: unit direction per bone segment in avatar space
   (x = screen right, y = up, z = toward viewer), root offset/yaw,
   per-segment confidence. Mirror mode flips x and swaps sides so
   the avatar behaves like a mirror (live camera); non-mirror mode
   matches the video screen side-for-side (video file copy).
   Works in Node (tests) and browser (window.PoseRetarget). */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.PoseRetarget = api;
})(typeof window !== "undefined" ? window : null, function () {
  const NOSE = 0, L_EAR = 7, R_EAR = 8, L_SH = 11, R_SH = 12,
    L_EL = 13, R_EL = 14, L_WR = 15, R_WR = 16, L_IDX = 19, R_IDX = 20,
    L_HIP = 23, R_HIP = 24, L_KNEE = 25, R_KNEE = 26,
    L_ANK = 27, R_ANK = 28, L_FOOT = 31, R_FOOT = 32;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 });
  function norm(v) {
    const l = Math.hypot(v.x, v.y, v.z);
    if (!l || !Number.isFinite(l)) return null;
    return { x: v.x / l, y: v.y / l, z: v.z / l };
  }
  const vis = (p) => (p && p.visibility !== undefined ? p.visibility : 0.9);

  function createRetargeter(options) {
    let mirror = Boolean(options && options.mirror);
    let smoothed = null;      // EMA landmarks in image space
    let torsoRef = null;      // calibrated torso length (image units)
    let rootSm = { x: 0, drop: 0, yaw: 0 };
    let lastGoodAt = 0;

    function reset() { smoothed = null; torsoRef = null; rootSm = { x: 0, drop: 0, yaw: 0 }; }
    function setMirror(m) { mirror = Boolean(m); smoothed = null; }

    /* Convert one image landmark to avatar space. aspect = video
       width/height so x distances are not squashed. */
    function toAvatar(p, aspect) {
      return {
        x: (mirror ? -1 : 1) * (p.x - 0.5) * (aspect || 1),
        y: -(p.y - 0.5),
        z: -(p.z || 0) * 0.9,
      };
    }

    function update(lm, opts) {
      const o = opts || {};
      const now = o.now || Date.now();
      const aspect = o.aspect || 1;
      if (!lm || lm.length < 33) {
        return { active: false, confidence: 0, staleMs: now - lastGoodAt };
      }
      /* Smooth landmarks; low-visibility points hold their last
         position instead of jumping to a guessed one. */
      if (!smoothed) smoothed = lm.map((p) => ({ x: p.x, y: p.y, z: p.z || 0, visibility: vis(p) }));
      else {
        for (let i = 0; i < 33; i++) {
          const p = lm[i], s = smoothed[i];
          if (!p) continue;
          /* Adaptive (One-Euro style): slow movement smoothed hard
             against jitter, fast movement tracked almost raw so
             smoothing adds no visible delay/lag. */
          const speed = Math.hypot(p.x - s.x, p.y - s.y);
          const a = clamp(0.35 + vis(p) * 0.3 + speed * 6, 0.35, 0.95);
          if (vis(p) >= 0.3) {
            s.x += (p.x - s.x) * a; s.y += (p.y - s.y) * a;
            s.z += ((p.z || 0) - s.z) * a;
          }
          s.visibility = vis(p);
        }
      }
      const P = smoothed.map((p) => toAvatar(p, aspect));
      /* Person side -> avatar side. Mirror: person's left drives
         avatar's right (like a mirror). Copy: screen side matches. */
      const side = mirror
        ? { L: { sh: R_SH, el: R_EL, wr: R_WR, idx: R_IDX, hip: R_HIP, knee: R_KNEE, ank: R_ANK, foot: R_FOOT },
            R: { sh: L_SH, el: L_EL, wr: L_WR, idx: L_IDX, hip: L_HIP, knee: L_KNEE, ank: L_ANK, foot: L_FOOT } }
        : { L: { sh: L_SH, el: L_EL, wr: L_WR, idx: L_IDX, hip: L_HIP, knee: L_KNEE, ank: L_ANK, foot: L_FOOT },
            R: { sh: R_SH, el: R_EL, wr: R_WR, idx: R_IDX, hip: R_HIP, knee: R_KNEE, ank: R_ANK, foot: R_FOOT } };

      const hipMid = mid(P[L_HIP], P[R_HIP]);
      const shMid = mid(P[L_SH], P[R_SH]);
      const earMid = mid(P[L_EAR], P[R_EAR]);
      const dirs = {}, conf = {};
      const seg = (name, a, b, ia, ib) => {
        const d = norm(sub(b, a));
        if (d) dirs[name] = d;
        conf[name] = Math.min(vis(smoothed[ia]), vis(smoothed[ib]));
      };
      seg("spine", hipMid, shMid, L_HIP, L_SH);
      seg("head", shMid, earMid.y > shMid.y ? earMid : P[NOSE], L_SH, NOSE);
      seg("pelvisRight", P[side.R.hip], P[side.L.hip], side.R.hip, side.L.hip);
      seg("shoulderRight", P[side.R.sh], P[side.L.sh], side.R.sh, side.L.sh);
      for (const s of ["L", "R"]) {
        const i = side[s];
        seg("clavicle" + s, shMid, P[i.sh], L_SH, i.sh);
        seg("upperArm" + s, P[i.sh], P[i.el], i.sh, i.el);
        seg("forearm" + s, P[i.el], P[i.wr], i.el, i.wr);
        seg("hand" + s, P[i.wr], P[i.idx], i.wr, i.idx);
        seg("thigh" + s, P[i.hip], P[i.knee], i.hip, i.knee);
        seg("calf" + s, P[i.knee], P[i.ank], i.knee, i.ank);
        seg("foot" + s, P[i.ank], P[i.foot], i.ank, i.foot);
      }

      /* Calibration: torso length while reasonably upright sets the
         scale for root drop (fall/sit) so proportions match. */
      const torsoLen = Math.hypot(shMid.x - hipMid.x, shMid.y - hipMid.y, shMid.z - hipMid.z);
      const spineUp = dirs.spine ? dirs.spine.y : 0;
      if (torsoLen > 0.05 && spineUp > 0.75)
        torsoRef = torsoRef === null ? torsoLen : torsoRef * 0.92 + torsoLen * 0.08;
      const scale = torsoRef || torsoLen || 0.3;

      /* Root: sideways follow + drop when hips sink toward ankles
         (sit/fall) measured against calibrated torso length. */
      const ankMid = mid(P[L_ANK], P[R_ANK]);
      const legRatio = (hipMid.y - ankMid.y) / scale; // standing ~1.5-1.8
      const drop = clamp((1.55 - legRatio) * 0.55, 0, 1.0);
      const rootX = clamp(hipMid.x * 0.45, -0.35, 0.35);
      /* Full 360-degree facing: forward = shoulder-right x spine-up.
         Facing camera -> forward +z (yaw 0); side -> +-90deg; back
         to camera -> yaw 180deg. Unwrapped against the previous yaw
         so a continuous turn keeps rotating instead of snapping. */
      const right = norm(sub(P[side.R.sh], P[side.L.sh])) || { x: -1, y: 0, z: 0 };
      const up = dirs.spine || { x: 0, y: 1, z: 0 };
      const fwd = { x: up.y * right.z - up.z * right.y,
                    y: up.z * right.x - up.x * right.z,
                    z: up.x * right.y - up.y * right.x };
      let yaw = Math.atan2(fwd.x, fwd.z);
      while (yaw - rootSm.yaw > Math.PI) yaw -= Math.PI * 2;
      while (yaw - rootSm.yaw < -Math.PI) yaw += Math.PI * 2;
      rootSm.x += (rootX - rootSm.x) * 0.7;
      rootSm.drop += (drop - rootSm.drop) * 0.75;
      rootSm.yaw += (yaw - rootSm.yaw) * 0.65;
      /* Lean clamp: robe/occlusion landmarks exaggerate spine lean.
         Cap spine/head tilt from vertical unless truly lying. */
      const lyingNow = spineUp < 0.45;
      for (const key of ["spine", "head"]) {
        const d = dirs[key]; if (!d || lyingNow) continue;
        const maxTilt = key === "spine" ? 0.62 : 0.85; // ~38 / ~50 deg
        const horiz = Math.hypot(d.x, d.z);
        if (horiz > maxTilt) {
          const f = maxTilt / horiz;
          dirs[key] = norm({ x: d.x * f, y: Math.max(d.y, 0.55), z: d.z * f }) || d;
        }
      }

      const coreConf = Math.min(conf.spine || 0,
        Math.max(conf.upperArmL || 0, conf.upperArmR || 0));
      const active = coreConf >= 0.32 && Boolean(dirs.spine);
      if (active) lastGoodAt = now;
      return {
        active, confidence: coreConf, dirs, conf,
        root: { x: rootSm.x, drop: rootSm.drop, yaw: rootSm.yaw },
        lying: spineUp < 0.45,
        staleMs: now - lastGoodAt,
      };
    }
    return { update, reset, setMirror, get mirror() { return mirror; } };
  }
  return { createRetargeter };
});
