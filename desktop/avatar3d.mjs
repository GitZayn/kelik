/* Kelik 3D avatar — realistic human character for Robot Simulator.
   Character + animations: Microsoft Rocketbox library (Male_Adult_15),
   MIT License, Copyright (c) 2020 Microsoft. Licence text ships in
   assets/avatar/3d/LICENSE-ROCKETBOX.md. Conversion to GLB via the
   rocketbox-threejs project (MIT). Renderer: three.js (MIT).
   The white kurta/thobe texture is recoloured dark green at runtime
   (near-white, low-saturation pixels only; skin/hair untouched).
   No runtime downloads: model, animations and this bundle are local. */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

const D2R = Math.PI / 180;
let renderer, scene, camera, mixer, model, root, bones = {}, morphs = [];
let clips = {}, current = null, currentName = "";
let action = "idle", actionP = 0, actionAt = performance.now();
let mirrorT = null, mirrorAt = 0, face = { smile: 0.35, mouthOpen: 0, brow: 0, blink: 0, speaking: 0 };
let ready = false, failed = false, lastT = performance.now();
let retarget = null, retargetAt = 0, restLocal = {};
let fpsCount = 0, fpsAt = performance.now(), renderFps = 0, poseUpdates = 0, poseRate = 0;
let smoothDirs = null; /* per-frame interpolated bone targets: render stays smooth between pose updates */
let spring = { x: 0, v: 0, lean: 0, leanV: 0 };
const CLIP_FOR = { idle: "idle_breathe", stand: "idle_breathe", wave: "wave",
  walk: "walk", step: "walk", sit: "sit_down_chair", talk: "talk",
  look: "idle_look_around", listen: "listen" };

function recolorKurta(mat) {
  const img = mat.map && mat.map.image;
  if (!img || !img.width) return;
  const c = document.createElement("canvas");
  c.width = img.width; c.height = img.height;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), px = d.data;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], gg = px[i + 1], b = px[i + 2];
    const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
    const lum = (r + gg + b) / 3, sat = mx ? (mx - mn) / mx : 0;
    /* white/cream cloth -> dark green, keep shading folds */
    if (lum > 105 && sat < 0.22) {
      const k = lum / 255;
      const f = Math.pow(k, 1.35); px[i] = 6 + 20 * f; px[i + 1] = 30 + 46 * f; px[i + 2] = 19 + 27 * f;
    }
  }
  g.putImageData(d, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = mat.map.flipY;
  tex.wrapS = mat.map.wrapS; tex.wrapT = mat.map.wrapT;
  mat.map = tex; mat.needsUpdate = true;
}

function playClip(name, fade = 0.35) {
  if (!clips[name] || currentName === name) return;
  const next = mixer.clipAction(clips[name]);
  next.reset(); next.setLoop(THREE.LoopRepeat, Infinity);
  next.enabled = true; next.setEffectiveWeight(1); next.play();
  if (current) current.crossFadeTo(next, fade, false);
  current = next; currentName = name;
}

function bone(name) { return bones[("Bip01 " + name).replace(/[\s_]/g, "")]; }
function rot(name, x = 0, y = 0, z = 0) {
  const b = bone(name); if (!b) return;
  if (x) b.rotateX(x * D2R);
  if (y) b.rotateY(y * D2R);
  if (z) b.rotateZ(z * D2R);
}
const smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

function overlay(now) {
  const t = (now - actionAt) / 1000;
  const ph = actionP;
  /* reset root transform (fall/dance/mirror write it below) */
  root.rotation.set(0, 0, 0); root.position.set(0, 0, 0);
  camera.position.set(0.16, 1.36, 3.18); camera.lookAt(0, 0.88, 0);
  const mirroring = mirrorT && now - mirrorAt < 900;
  if (mirroring && (action === "idle" || action === "stand" || action === "mirror")) {
    const T = mirrorT;
    rot("R UpperArm", 0, 0, -Math.max(0, T.shR || 0));
    rot("L UpperArm", 0, 0, -Math.min(0, T.shL || 0) * -1);
    rot("R Forearm", -(T.elR || 0) * 0.8, 0, 0);
    rot("L Forearm", (T.elL || 0) * 0.8, 0, 0);
    rot("Head", 0, (T.head || 0) * 0.8, (T.head || 0) * 0.25);
    rot("Spine1", (T.torso || 0) * 0.5, 0, (T.hip || 0) * 0.4);
    root.position.x = (T.rootX || 0) / 220;
    root.position.y = -Math.max(0, T.rootY || 0) / 300;
    return;
  }
  if (action === "idle" || action === "stand" || action === "look" || action === "listen" || action === "talk") {
    const sway = Math.sin(now / 2600), br = Math.sin(now / 950);
    root.position.x = sway * 0.012;
    rot("Pelvis", 0, sway * 2.2, sway * 1.6);
    rot("Spine1", br * 1.1, -sway * 1.8, 0);
    rot("Head", br * 0.7, Math.sin(now / 3400) * 5, sway * 1.2);
    rot("R UpperArm", br * 1.4, 0, -1.5); rot("L UpperArm", -br * 1.4, 0, 1.5);
  } else if (action === "dance" || action === "sway") {
    const beat = action === "dance" ? 2.1 : 1.1;
    const s = Math.sin(t * Math.PI * beat), c = Math.cos(t * Math.PI * beat);
    const amp = action === "dance" ? 1 : 0.55;
    root.position.x = s * 0.07 * amp;
    root.position.y = Math.abs(c) * 0.045 * amp;
    rot("Pelvis", 0, s * 14 * amp, s * 7 * amp);
    rot("Spine1", 6 * amp, -s * 12 * amp, -s * 6 * amp);
    rot("Spine2", 0, -s * 8 * amp, 0);
    rot("Head", Math.abs(c) * 7 * amp, s * 10 * amp, s * 6 * amp);
    /* arms up and alternating, elbows bent, springy lag on forearms */
    rot("R UpperArm", -12 * amp, 0, -(92 + s * 38) * amp);
    rot("L UpperArm", 12 * amp, 0, (92 - s * 38) * amp);
    rot("R Forearm", 0, 0, -(26 + c * 22) * amp);
    rot("L Forearm", 0, 0, -(26 - c * 22) * amp);
    spring.v += ((s - spring.x) * 90 - spring.v * 9) * 0.016; spring.x += spring.v * 0.016;
    rot("R Forearm", 0, 0, spring.x * 14 * amp); rot("L Forearm", 0, 0, -spring.x * 14 * amp);
    rot("Head", 0, spring.x * 7 * amp, 0);
    rot("R Thigh", Math.max(0, s) * 24 * amp, 0, 4);
    rot("L Thigh", Math.max(0, -s) * 24 * amp, 0, -4);
    rot("R Foot", Math.max(0, c) * 16 * amp, 0, 0);
    rot("L Foot", Math.max(0, -c) * 16 * amp, 0, 0);
    rot("R Calf", -(10 + Math.abs(c) * 22) * amp, 0, 0);
    rot("L Calf", -(10 + Math.abs(c) * 22) * amp, 0, 0);
  } else if (action === "nod") {
    const n = Math.pow(Math.abs(Math.sin(t * Math.PI * 1.6)), 1.3);
    rot("Head", 0, 0, n * 17); rot("Neck", 0, 0, n * 7);
    rot("Spine2", 0, 0, n * 5);
  } else if (action === "raise_hand") {
    const e = smooth(Math.min(1, t * 2.2));
    rot("R UpperArm", 0, 0, -152 * e);
    rot("R Forearm", -12 * e, 0, 0);
    rot("Head", -6 * e, -8 * e, 0);
    rot("Spine1", 0, 0, 4 * e);
  } else if (action === "turn") {
    root.rotation.y = Math.sin(t * Math.PI * 0.9) * 0.85;
    rot("Head", 0, Math.sin(t * Math.PI * 0.9 + 0.5) * 16, 0);
  } else if (action === "fall" || action === "get_up") {
    /* staged fall: stagger -> knees buckle -> side collapse -> lie ->
       push up -> kneel -> stand. p comes from robot.html keyframes. */
    const p = action === "fall" ? ph : 0.55 + ph * 0.45;
    const down = p < 0.30 ? smooth(p / 0.30) * 0.35
      : p < 0.55 ? 0.35 + smooth((p - 0.30) / 0.25) * 0.65
      : p < 0.78 ? 1 : 1 - smooth((p - 0.78) / 0.22);
    const buckle = Math.sin(Math.min(1, p / 0.55) * Math.PI);
    root.rotation.z = -down * 1.38;
    root.rotation.x = down * 0.10;
    root.position.y = -down * 0.30 + buckle * -0.08;
    root.position.x = -down * 0.88;
    camera.position.set(0.16, 1.36 - down * 0.35, 3.18 + down * 1.25);
    camera.lookAt(-down * 0.35, 0.90 - down * 0.45, 0);
    rot("Pelvis", buckle * 22, 0, down * 10);
    rot("Spine1", buckle * 26 - down * 8, down * 14, 0);
    rot("Head", -buckle * 20 + down * 10, down * 18, down * 12);
    if (p > 0.55 && p < 0.78) root.position.y += Math.abs(Math.sin((p - 0.55) / 0.23 * Math.PI)) * 0.012;
    rot("R UpperArm", -buckle * 40, 0, -(30 + down * 105));
    rot("L UpperArm", buckle * 25, 0, 38 + down * 55);
    rot("R Forearm", -(20 + buckle * 45), 0, 0);
    rot("L Forearm", -(15 + down * 40), 0, 0);
    rot("R Thigh", buckle * 34 + down * 12, 0, 6);
    rot("L Thigh", buckle * 26 - down * 16, 0, -8);
    rot("R Calf", -(buckle * 52 + down * 18), 0, 0);
    rot("L Calf", -(buckle * 44 + down * 30), 0, 0);
  }
}

/* --- Pose retargeting: bones follow the source video/camera ---
   Each bone is aimed so its segment direction matches the person's
   segment direction (pose-retarget.cjs). Aiming is absolute (from
   current world direction to target), processed parent-first, so
   bending/turning/rotation copy the video, not a staged clip. */
const SEGMENTS = [
  ["Pelvis", "Spine", "spine", 0.16],
  ["Spine", "Spine1", "spine", 0.26],
  ["Spine1", "Spine2", "spine", 0.30],
  ["Spine2", "Neck", "spine", 0.38],
  ["Neck", "Head", "head", 0.55],
  ["Head", null, "head", 0.55],
  ["L Clavicle", "L UpperArm", "clavicleL", 0.7],
  ["R Clavicle", "R UpperArm", "clavicleR", 0.7],
  ["L UpperArm", "L Forearm", "upperArmL", 1],
  ["R UpperArm", "R Forearm", "upperArmR", 1],
  ["L Forearm", "L Hand", "forearmL", 1],
  ["R Forearm", "R Hand", "forearmR", 1],
  ["L Hand", "L Finger1", "handL", 0.8],
  ["R Hand", "R Finger1", "handR", 0.8],
  ["L Thigh", "L Calf", "thighL", 1],
  ["R Thigh", "R Calf", "thighR", 1],
  ["L Calf", "L Foot", "calfL", 1],
  ["R Calf", "R Foot", "calfR", 1],
  ["L Foot", "L Toe0", "footL", 0.85],
  ["R Foot", "R Toe0", "footR", 0.85],
];
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(),
  _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(),
  _qi = new THREE.Quaternion();
function aimBone(boneName, childName, dir, weight) {
  const b = bone(boneName); if (!b || !dir) return;
  b.updateWorldMatrix(true, false);
  b.getWorldPosition(_v1);
  if (childName && bone(childName)) bone(childName).getWorldPosition(_v2);
  else { /* head: aim local +Y-ish using bone world quaternion */
    _v2.set(0, 1, 0).applyQuaternion(b.getWorldQuaternion(_q1)).add(_v1); }
  const cur = _v2.sub(_v1).normalize();
  const tgt = _v3.set(dir.x, dir.y, dir.z).normalize();
  /* Twist/bend limit: never rotate a bone past a human range in
     one aim (bad landmarks must not snap limbs through the body). */
  const ang = cur.angleTo(tgt), maxAng = 2.9;
  if (ang > maxAng) tgt.copy(cur).lerp(tgt, maxAng / ang).normalize();
  _q1.setFromUnitVectors(cur, tgt);
  if (weight < 1) _q1.slerp(_qi, 1 - weight);
  b.getWorldQuaternion(_q2);
  _q2.premultiply(_q1); /* desired world quaternion */
  if (b.parent) {
    b.parent.updateWorldMatrix(true, false);
    b.parent.getWorldQuaternion(_q1).invert();
    b.quaternion.copy(_q1.multiply(_q2));
  } else b.quaternion.copy(_q2);
  b.updateWorldMatrix(false, true);
}
function applyRetarget(now) {
  if (!retarget || now - retargetAt > 1600) return false;
  const T = retarget;
  root.rotation.set(0, T.root.yaw || 0, 0);
  root.position.set(T.root.x || 0, -(T.root.drop || 0) * 1.35, 0);
  const pull = T.lying ? 1.15 : (T.root.drop || 0) * 0.9;
  camera.position.set(0.16, 1.36 - (T.root.drop || 0) * 0.45, 3.18 + pull);
  camera.lookAt((T.root.x || 0) * 0.5, 0.88 - (T.root.drop || 0) * 0.5, 0);
  /* Interpolate targets every render frame (adaptive: big changes
     snap fast, small jitter eases) so motion is smooth even when
     pose updates arrive slower than the display. */
  if (!smoothDirs) smoothDirs = {};
  for (const key in T.dirs) {
    const d = T.dirs[key], sd = smoothDirs[key];
    if (!sd) { smoothDirs[key] = { x: d.x, y: d.y, z: d.z }; continue; }
    const dist = Math.hypot(d.x - sd.x, d.y - sd.y, d.z - sd.z);
    const a = Math.min(1, 0.45 + dist * 1.6);
    sd.x += (d.x - sd.x) * a; sd.y += (d.y - sd.y) * a; sd.z += (d.z - sd.z) * a;
    const l = Math.hypot(sd.x, sd.y, sd.z) || 1;
    sd.x /= l; sd.y /= l; sd.z /= l;
  }
  for (const [bn, child, key, w] of SEGMENTS) {
    const conf = T.conf && T.conf[key] !== undefined ? T.conf[key] : 1;
    if (conf < 0.3) continue; /* occluded joint: hold, never guess */
    aimBone(bn, child, smoothDirs[key] || T.dirs[key], w * Math.min(1, conf + 0.25));
  }
  /* Floor contact: feet/body never sink below ground and a lying
     body rests on the floor instead of floating. */
  root.updateMatrixWorld(true);
  let minY = Infinity;
  for (const n of ["L Foot", "R Foot", "L Toe0", "R Toe0", "Pelvis", "Head", "L Hand", "R Hand"]) {
    const b = bone(n); if (!b) continue;
    b.getWorldPosition(_v1); if (_v1.y < minY) minY = _v1.y;
  }
  if (Number.isFinite(minY)) {
    if (minY < 0.04) root.position.y += 0.04 - minY;
    else if (T.lying && minY > 0.22) root.position.y -= minY - 0.10;
  }
  return true;
}

function applyFace(now) {
  if (!morphs.length) return;
  const bp = (now % 3400) / 170; const blinkAuto = bp < 1 ? Math.sin(bp * Math.PI) : 0;
  const blink = Math.max(face.blink || 0, blinkAuto);
  const open = Math.max(face.mouthOpen || 0,
    face.speaking ? Math.abs(Math.sin(now / 130)) * 0.45 : 0);
  const set = (name, v) => {
    for (const m of morphs) {
      const i = m.dict[name];
      if (i !== undefined) m.mesh.morphTargetInfluences[i] = Math.max(0, Math.min(1, v));
    }
  };
  set("AK_44_MouthSmileLeft", face.smile * 0.75);
  set("AK_45_MouthSmileRight", face.smile * 0.75);
  set("AK_25_JawOpen", open * 0.8);
  set("AK_03_BrowInnerUp", face.brow || 0);
  set("AK_09_EyeBlinkLeft", blink);
  set("AK_10_EyeBlinkRight", blink);
}

function frame() {
  requestAnimationFrame(frame);
  if (!ready) return;
  const now = performance.now();
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  if (!applyRetarget(now)) { mixer.update(dt); overlay(now); }
  applyFace(now);
  renderer.render(scene, camera);
  fpsCount++;
  if (now - fpsAt >= 1000) {
    renderFps = Math.round(fpsCount * 1000 / (now - fpsAt));
    poseRate = Math.round(poseUpdates * 1000 / (now - fpsAt));
    fpsCount = 0; poseUpdates = 0; fpsAt = now;
  }
}

async function init(canvas) {
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(1); /* canvas is already sharp; 1.25x cost ~56% more pixels for no visible gain */
    /* Adaptive quality: software GL (no real GPU) gets a smaller
       render target + no shadow pass so motion stays smooth;
       a real GPU keeps full size and shadows. */
    let softwareGL = false;
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
      softwareGL = /swiftshader|llvmpipe|software/i.test(name);
    } catch (e) { /* keep full quality */ }
    if (softwareGL) renderer.setSize(360, 461, false);
    else renderer.setSize(canvas.width, canvas.height, false);
    renderer.shadowMap.enabled = !softwareGL;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    scene = new THREE.Scene();
    /* warm studio backdrop: vertical gradient + soft floor disc */
    const bgc = document.createElement("canvas"); bgc.width = 4; bgc.height = 512;
    const bg = bgc.getContext("2d"); const grad = bg.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, "#f9efdb"); grad.addColorStop(0.62, "#f1dfc0");
    grad.addColorStop(0.78, "#e6d2ab"); grad.addColorStop(1, "#dcc49a");
    bg.fillStyle = grad; bg.fillRect(0, 0, 4, 512);
    const bgTex = new THREE.CanvasTexture(bgc); bgTex.colorSpace = THREE.SRGBColorSpace;
    scene.background = bgTex;
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.55;
    camera = new THREE.PerspectiveCamera(32, canvas.width / canvas.height, 0.1, 50);
    camera.position.set(0.18, 1.38, 2.92);
    camera.lookAt(0, 0.90, 0);
    scene.add(new THREE.HemisphereLight(0xfff4e0, 0x8a7a5c, 0.55));
    const key = new THREE.DirectionalLight(0xfff1dd, 2.9);
    key.position.set(1.6, 3.2, 2.4); key.castShadow = !softwareGL;
    key.shadow.mapSize.set(512, 512);
    key.shadow.camera.left = -1.4; key.shadow.camera.right = 1.4;
    key.shadow.camera.top = 2.2; key.shadow.camera.bottom = -0.4;
    key.shadow.radius = 4; key.shadow.bias = -0.0004;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xffe2b8, 1.25);
    rim.position.set(-2.2, 2.0, -1.8); scene.add(rim);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(8, 8),
      new THREE.ShadowMaterial({ opacity: 0.24 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
    scene.add(ground);
    const fc = document.createElement("canvas"); fc.width = fc.height = 256;
    const fg = fc.getContext("2d");
    const rg = fg.createRadialGradient(128, 128, 10, 128, 128, 128);
    rg.addColorStop(0, "rgba(120,92,52,0.34)"); rg.addColorStop(0.55, "rgba(120,92,52,0.16)");
    rg.addColorStop(1, "rgba(120,92,52,0)");
    fg.fillStyle = rg; fg.fillRect(0, 0, 256, 256);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.15, 48),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(fc), transparent: true, depthWrite: false }));
    disc.rotation.x = -Math.PI / 2; disc.position.y = 0.002; scene.add(disc);
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const [man, anims] = await Promise.all([
      loader.loadAsync("/assets/avatar/3d/kelik-man.glb"),
      loader.loadAsync("/assets/avatar/3d/kelik-anims.glb"),
    ]);
    model = man.scene;
    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true; o.frustumCulled = false;
        if (o.morphTargetDictionary)
          morphs.push({ mesh: o, dict: o.morphTargetDictionary });
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m) continue;
          m.envMapIntensity = 0.65;
          if (m.map) m.map.anisotropy = renderer.capabilities.getMaxAnisotropy();
          if (m.normalMap) { m.normalMap.anisotropy = 8; m.normalScale = new THREE.Vector2(0.85, 0.85); }
          if (/body/.test(m.name || "")) { m.roughness = 0.82; recolorKurta(m); }
          if (/head/.test(m.name || "")) m.roughness = 0.58;
        }
      }
      if (o.isBone || o.type === "Bone") bones[o.name.replace(/[\s_]/g, "")] = o;
    });
    /* scale to ~1.76m, feet on ground */
    const box = new THREE.Box3().setFromObject(model);
    const h = box.max.y - box.min.y;
    const s = 1.76 / h; model.scale.setScalar(s);
    model.position.y = -box.min.y * s;
    root = new THREE.Group(); root.add(model); scene.add(root);
    for (const clip of anims.animations) {
      for (const tr of clip.tracks) {
        if (/\.position$/.test(tr.name) && /Pelvis|Bip01\./.test(tr.name)) {
          const v = tr.values;
          for (let i = 0; i < v.length; i += 3) { v[i] = v[0]; v[i + 2] = v[2]; }
        }
      }
      clips[clip.name] = clip;
    }
    model.updateMatrixWorld(true);
    for (const k in bones) restLocal[k] = bones[k].quaternion.clone();
    mixer = new THREE.AnimationMixer(model);
    playClip("idle_breathe", 0);
    ready = true;
    frame();
    return true;
  } catch (e) {
    failed = true;
    console.warn("Kelik 3D avatar failed, 2D fallback stays:", e);
    return false;
  }
}

window.KelikAvatar3D = {
  init,
  get ready() { return ready; },
  get failed() { return failed; },
  pose(a, p, T, f) {
    retarget = null; smoothDirs = null;
    if (a !== action) { action = a; actionAt = performance.now(); }
    actionP = p || 0;
    if (f) face = f;
    if (ready) playClip(CLIP_FOR[a] || "idle_breathe");
  },
  mirror(T, f) {
    mirrorT = T; mirrorAt = performance.now();
    if (f) face = f;
    if (action !== "dance" && action !== "wave") action = "mirror";
    if (ready) playClip("idle_breathe");
  },
  retarget(T, f) {
    if (!ready || !T || !T.active) return false;
    if (!retarget) { /* entering: rest pose base, staged clip off */
      for (const k in bones) if (restLocal[k]) bones[k].quaternion.copy(restLocal[k]);
      if (current) { current.stop(); current = null; currentName = ""; }
      action = "retarget";
    }
    retarget = T; retargetAt = performance.now(); poseUpdates++;
    if (f) face = f;
    return true;
  },
  get retargeting() { return Boolean(retarget && performance.now() - retargetAt < 1600); },
  get fps() { return renderFps; },
  get poseRate() { return poseRate; },
  neutral(f) {
    action = "idle"; actionP = 0; mirrorT = null; retarget = null;
    if (f) face = f;
    if (ready) playClip("idle_breathe");
  },
  setFace(f) { if (f) face = f; },
};
