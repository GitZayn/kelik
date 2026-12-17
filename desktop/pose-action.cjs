"use strict";
/* Local (offline) pose -> robot action classifier.
   Input: MediaPipe Pose Landmarker landmarks (33 points, x/y in
   0..1 image coords, y down) plus a short history of recent
   frames [{t, landmarks}] for motion actions (wave/nod/walk).
   No cloud, no cap. If the pose is unclear the answer is
   "unknown" with low confidence — never an invented action.
   Works in Node (tests) and in the browser UI (window.PoseAction). */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.PoseAction = api;
})(typeof window !== "undefined" ? window : null, function () {
  // MediaPipe landmark indices
  const NOSE = 0, L_SH = 11, R_SH = 12, L_EL = 13, R_EL = 14,
        L_WR = 15, R_WR = 16, L_HIP = 23, R_HIP = 24,
        L_KNEE = 25, R_KNEE = 26, L_ANK = 27, R_ANK = 28;

  const ok = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y) &&
    (p.visibility === undefined || p.visibility >= 0.4);
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function angleAt(a, b, c) { // angle ABC in degrees
    const v1 = { x: a.x - b.x, y: a.y - b.y }, v2 = { x: c.x - b.x, y: c.y - b.y };
    const d = (v1.x * v2.x + v1.y * v2.y) /
      ((Math.hypot(v1.x, v1.y) || 1e-6) * (Math.hypot(v2.x, v2.y) || 1e-6));
    return Math.acos(Math.max(-1, Math.min(1, d))) * 180 / Math.PI;
  }

  /* Oscillation of a scalar series: range + direction changes.
     Wave/nod/step are back-and-forth motions, not one drift. */
  function oscillation(values) {
    if (values.length < 4) return { range: 0, turns: 0 };
    let turns = 0, prevDir = 0;
    for (let i = 1; i < values.length; i++) {
      const d = values[i] - values[i - 1];
      if (Math.abs(d) < 0.004) continue;
      const dir = d > 0 ? 1 : -1;
      if (prevDir && dir !== prevDir) turns++;
      prevDir = dir;
    }
    return { range: Math.max(...values) - Math.min(...values), turns };
  }

  function series(history, idx, axis) {
    const out = [];
    for (const f of history || []) {
      const p = f && f.landmarks && f.landmarks[idx];
      if (ok(p)) out.push(p[axis]);
    }
    return out;
  }

  /**
   * classifyPose(landmarks, history)
   * -> {action, confidence 0..1, reason, person:boolean}
   * action is one of the robot whitelist or "unknown".
   */
  function classifyPose(lm, history) {
    if (!Array.isArray(lm) || lm.length < 29 || !ok(lm[L_SH]) || !ok(lm[R_SH])) {
      return { action: "unknown", confidence: 0, person: false,
        reason: "No person clearly in frame." };
    }
    const sh = mid(lm[L_SH], lm[R_SH]);
    const shoulderW = Math.max(0.05, dist(lm[L_SH], lm[R_SH]));
    const hipsOk = ok(lm[L_HIP]) && ok(lm[R_HIP]);
    const hip = hipsOk ? mid(lm[L_HIP], lm[R_HIP]) : null;
    const torso = hip ? Math.max(0.05, dist(sh, hip)) : shoulderW * 1.4;
    const hist = Array.isArray(history) ? history.slice(-24) : [];

    // --- fall / gir gaya FIRST: torso far from vertical and/or hips
    // dropped toward the floor over the recent sequence. Simulator
    // only: avatar does a controlled fall + get-up; a real robot
    // must never be commanded to fall. Bending/sitting keep hips
    // high and torso nearer vertical, so they do not trigger this.
    if (hipsOk) {
      const torsoVec = { x: sh.x - hip.x, y: sh.y - hip.y };
      const torsoAngle = Math.atan2(Math.abs(torsoVec.x), Math.abs(torsoVec.y)) * 180 / Math.PI;
      const headHipDy = ok(lm[NOSE]) ? Math.abs(hip.y - lm[NOSE].y) : torso;
      const ankleY = ok(lm[L_ANK]) && ok(lm[R_ANK]) ? (lm[L_ANK].y + lm[R_ANK].y) / 2 : null;
      const hipNearFloor = ankleY !== null && ankleY - hip.y < torso * 0.75;
      const hipYs = hist.map(f => {
        const a=f&&f.landmarks&&f.landmarks[L_HIP], b=f&&f.landmarks&&f.landmarks[R_HIP];
        return ok(a)&&ok(b)?(a.y+b.y)/2:null;
      }).filter(v=>v!==null);
      const hipDrop = hipYs.length>2 ? hip.y-Math.min(...hipYs) : 0;
      const wasUpright = hist.some(f=>{
        const a=f&&f.landmarks; if(!a||!ok(a[L_SH])||!ok(a[R_SH])||!ok(a[L_HIP])||!ok(a[R_HIP]))return false;
        const s2=mid(a[L_SH],a[R_SH]),h2=mid(a[L_HIP],a[R_HIP]);
        return h2.y-s2.y>Math.max(0.08,dist(s2,h2)*0.72);
      });
      const horizontal = torsoAngle>52 || headHipDy<torso*0.55;
      if ((horizontal && (hipNearFloor || hipDrop>torso*0.35 || wasUpright)) ||
          (wasUpright && hipDrop>torso*0.65 && torsoAngle>34)) {
        return { action:"fall", confidence: horizontal&&hipNearFloor?0.9:0.8, person:true,
          reason:"Fallen — body horizontal, hips low." };
      }
      // Getting up: was horizontal/low in history, now torso rising.
      const wasLow = hist.some(f=>{
        const a=f&&f.landmarks; if(!a||!ok(a[L_SH])||!ok(a[R_SH])||!ok(a[L_HIP])||!ok(a[R_HIP]))return false;
        const s2=mid(a[L_SH],a[R_SH]),h2=mid(a[L_HIP],a[R_HIP]);
        return Math.abs(h2.y-s2.y)<dist(s2,h2)*0.55;
      });
      if (wasLow && torsoAngle<38 && hip.y>sh.y+torso*0.45 && hipDrop<torso*0.2) {
        return { action:"get_up", confidence:0.72, person:true,
          reason:"Getting up." };
      }
    }

    // --- raised arm FIRST (priority over stand/nod), even upper-body
    // only. Zain PC bug 2026-12-17: left hand clearly beside head was
    // called "stand 62%" because the old threshold demanded the wrist
    // be torso*0.35 above the shoulder and skipped the arm entirely
    // when elbow visibility was low. A hand beside/above the head, or
    // a wrist above its elbow and above the shoulder line, IS raised.
    const wristOk = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y) &&
      (p.visibility === undefined || p.visibility >= 0.25);

    // --- dance: arms up/side + body sway/bounce over the history.
    // Safe slow dance only; checked before single-arm raise so a
    // dancing person is not flattened to raise_hand.
    if (wristOk(lm[L_WR]) && wristOk(lm[R_WR])) {
      const bothUp = lm[L_WR].y < lm[L_SH].y && lm[R_WR].y < lm[R_SH].y;
      const oneUpSide = (lm[L_WR].y < lm[L_SH].y) !== (lm[R_WR].y < lm[R_SH].y) &&
        Math.abs(lm[L_WR].x - lm[R_WR].x) > shoulderW * 1.8;
      const hipOsc = oscillation(series(hist, L_HIP, "x"));
      const shOsc = oscillation(series(hist, L_SH, "x"));
      const bounce = oscillation(series(hist, L_SH, "y"));
      const sway = Math.max(hipOsc.range, shOsc.range);
      const swayTurns = Math.max(hipOsc.turns, shOsc.turns);
      if ((bothUp || oneUpSide) && sway > shoulderW * 0.28 && swayTurns >= 1) {
        return { action: "dance", confidence: 0.82, person: true,
          reason: "Arms up, body swaying." };
      }
      if (bothUp && bounce.range > torso * 0.12 && bounce.turns >= 1) {
        return { action: "dance", confidence: 0.76, person: true,
          reason: "Both arms up, body bouncing." };
      }
    }
    let armsDown = true;
    for (const side of [{ sh: L_SH, el: L_EL, wr: L_WR, name: "left" },
                        { sh: R_SH, el: R_EL, wr: R_WR, name: "right" }]) {
      if (!wristOk(lm[side.wr])) continue;
      const wr = lm[side.wr], shP = lm[side.sh];
      const wristAboveShoulder = shP.y - wr.y; // >0 means up
      const elbowOk = wristOk(lm[side.el]);
      const wristAboveElbow = elbowOk ? lm[side.el].y - wr.y : 0;
      const besideHead = ok(lm[NOSE]) && wr.y <= lm[NOSE].y + shoulderW * 0.45 &&
        wr.y < shP.y && Math.abs(wr.x - lm[NOSE].x) < shoulderW * 1.6;
      const raised = besideHead ||
        wristAboveShoulder > torso * 0.12 ||
        (wristAboveShoulder > 0 && wristAboveElbow > torso * 0.10);
      if (!raised) continue;
      armsDown = false;
      const wiggle = oscillation(series(hist, side.wr, "x"));
      if (wiggle.range > shoulderW * 0.22 && wiggle.turns >= 1) {
        return { action: "wave", confidence: 0.88, person: true,
          reason: `${side.name} hand up, waving.` };
      }
      const strong = besideHead || wristAboveShoulder > torso * 0.3;
      return { action: "raise_hand", confidence: strong ? 0.86 : 0.68, person: true,
        reason: besideHead
          ? `${side.name} hand raised beside head.`
          : `${side.name} hand raised above shoulder.` };
    }

    // --- legs: sit / step / walk / stand (needs hips+knees)
    if (hipsOk && ok(lm[L_KNEE]) && ok(lm[R_KNEE])) {
      const knee = mid(lm[L_KNEE], lm[R_KNEE]);
      const thighDrop = knee.y - hip.y; // small when sitting (thigh horizontal)
      const anklesOk = ok(lm[L_ANK]) && ok(lm[R_ANK]);
      if (thighDrop < torso * 0.45) {
        return { action: "sit", confidence: 0.8, person: true,
          reason: "Hips at knee level — sitting." };
      }
      if (anklesOk) {
        const ankleOscL = oscillation(series(hist, L_ANK, "y"));
        const ankleOscR = oscillation(series(hist, R_ANK, "y"));
        const hipX = series(hist, L_HIP, "x");
        const hipTravel = hipX.length > 3 ? Math.abs(hipX[hipX.length - 1] - hipX[0]) : 0;
        const stepping = (ankleOscL.range > torso * 0.18 && ankleOscL.turns >= 1) ||
                         (ankleOscR.range > torso * 0.18 && ankleOscR.turns >= 1);
        if (stepping && hipTravel > shoulderW * 0.8) {
          return { action: "walk", confidence: 0.8, person: true,
            reason: "Legs alternating, moving forward." };
        }
        if (stepping) {
          return { action: "step", confidence: 0.74, person: true,
            reason: "Legs lifting in place." };
        }
      }
    }

    // --- head: nod (nose y oscillates) / look (nose x offset swings)
    if (ok(lm[NOSE])) {
      const noseY = series(hist, NOSE, "y");
      const shY = series(hist, L_SH, "y");
      const relY = noseY.map((y, i) => y - (shY[i] ?? sh.y));
      const nodOsc = oscillation(relY);
      if (nodOsc.range > torso * 0.16 && nodOsc.turns >= 1) {
        return { action: "nod", confidence: 0.78, person: true,
          reason: "Head moving up and down." };
      }
      const noseX = series(hist, NOSE, "x");
      const shX = series(hist, L_SH, "x");
      const relX = noseX.map((x, i) => x - (shX[i] ?? sh.x));
      const lookOsc = oscillation(relX);
      if (lookOsc.range > shoulderW * 0.55 && lookOsc.turns >= 1) {
        return { action: "look", confidence: 0.7, person: true,
          reason: "Head turning side to side." };
      }
    }

    // --- standing still only when arms are DOWN and nothing else
    // matched. A raised hand must never fall through to stand.
    if (armsDown && hipsOk && hip.y > sh.y + torso * 0.5) {
      return { action: "stand", confidence: 0.62, person: true,
        reason: "Standing still." };
    }
    /* Talking-head framing: hips/legs out of frame, head upright
       above shoulders, arms not raised. Honest low-confidence
       stand (upper body only) beats a dead-end unknown. */
    if (armsDown && !hipsOk && ok(lm[NOSE]) && lm[NOSE].y < sh.y - shoulderW * 0.3) {
      return { action: "stand", confidence: 0.5, person: true,
        reason: "Upper body only, upright." };
    }
    return { action: "unknown", confidence: 0.3, person: true,
      reason: "Person seen, action unclear." };
  }

  /* Frame-change hash for cloud-vision send reduction: tiny
     grayscale signature; similar frames reuse the last answer. */
  function frameSignature(gray) { // gray: array-like 0..255, any length
    if (!gray || !gray.length) return "";
    let s = "";
    const step = Math.max(1, Math.floor(gray.length / 64));
    for (let i = 0; i < gray.length && s.length < 64; i += step) {
      s += Math.min(15, Math.floor(gray[i] / 16)).toString(16);
    }
    return s;
  }
  function signatureDistance(a, b) {
    if (!a || !b || a.length !== b.length) return 1;
    let d = 0;
    for (let i = 0; i < a.length; i++) d += Math.abs(parseInt(a[i], 16) - parseInt(b[i], 16));
    return d / (a.length * 15);
  }

  return { classifyPose, frameSignature, signatureDistance, oscillation };
});
