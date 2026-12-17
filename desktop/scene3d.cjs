"use strict";
/**
 * Kelik 3D scene maker (Zain 2026-12-17).
 * Patterns inspired by Fable-Kawaii-3D-ThreeJS (MIT): tiny
 * self-contained Three.js dioramas, rounded toy-like forms,
 * warm light, gentle looping motion, zero external assets in
 * the downloaded file (three.js inlined on download).
 * User describes a scene EN/Roman Urdu -> template + objects
 * -> single-file HTML. Pure logic, no deps: same file embeds
 * in the web agent page.
 */
const TEMPLATES = {
  nature:   { label: "Nature",   sky: 0xbfe3ff, fog: 0xd8f0ff, ground: 0x7ec850, base: 0x8a5a3b, accent: 0xff8fab, roof: 0xe4572e, wall: 0xfff3d6 },
  town:     { label: "Town",     sky: 0xaedcff, fog: 0xd6ecff, ground: 0x9ccc65, base: 0x795548, accent: 0xffb703, roof: 0xc0392b, wall: 0xfff8e7 },
  market:   { label: "Market",   sky: 0xffe3b3, fog: 0xfff0d6, ground: 0xd9b380, base: 0x8d6e63, accent: 0xef476f, roof: 0x06d6a0, wall: 0xfff6e5 },
  interior: { label: "Interior", sky: 0x2b2118, fog: 0x2b2118, ground: 0xb08968, base: 0x6f4e37, accent: 0xffb703, roof: 0x9c6644, wall: 0xf3e5d8 },
  night:    { label: "Night",    sky: 0x0b1026, fog: 0x141b3d, ground: 0x2e4a3a, base: 0x3e2f4f, accent: 0xffd166, roof: 0x5e60ce, wall: 0xe8e6ff },
  school:   { label: "School",   sky: 0xbfe3ff, fog: 0xd8f0ff, ground: 0x7ec850, base: 0x8a5a3b, accent: 0xffb703, roof: 0x4361ee, wall: 0xfff3d6 },
  classroom:{ label: "Classroom",sky: 0xf3e5d8, fog: 0xf3e5d8, ground: 0xb08968, base: 0x6f4e37, accent: 0x2a9d8f, roof: 0x9c6644, wall: 0xf7ead9 },
};
const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const urdu = (t) => /\b(bana|banao|karo|chahiye|meri|mera|chhoti|choti|ghar|dukan|bazaar|raat|bagh|kamra|ki|ka|ke|ek)\b/i.test(t || "");

function parseScene(prompt) {
  const t = String(prompt || "").toLowerCase();
  let template = "nature";
  if (/\b(class ?room|classroom|jammat|darja)\b/.test(t)) template = "classroom";
  else if (/\b(school|madrasa|college|university|playground)\b/.test(t)) template = "school";
  else if (/\b(night|raat|stars?|sitare|moon|chand|observatory|galaxy|space)\b/.test(t)) template = "night";
  else if (/\b(interior|room|kamra|living|bedroom|kitchen|study|fireplace|sofa|library|andar)\b/.test(t)) template = "interior";
  else if (/\b(market|bazaar|shop|dukan|bakery|stall|cafe|chai|tea stall|store)\b/.test(t)) template = "market";
  else if (/\b(town|city|sheher|village|gaon|street|gali|station|train|clock|plaza)\b/.test(t)) template = "town";
  const has = (re) => re.test(t);
  const objects = {
    house: has(/\b(house|home|ghar|cottage|bakery|shop|dukan|cafe|building)\b/) || template === "town" || template === "market",
    trees: has(/\b(tree|trees|darakht|forest|jangal|garden|bagh|park)\b/) || template === "nature" || template === "night",
    pond: has(/\b(pond|talab|lake|jheel|water|pani|river|nadi|stream)\b/),
    mountains: has(/\b(mountain|pahad|pahar|hill|hills)\b/),
    lamps: has(/\b(lamp|lamps|light|lights|lantern|roshni)\b/) || template === "night" || template === "town",
    bridge: has(/\b(bridge|pul)\b/),
    train: has(/\b(train|station)\b/),
    cat: has(/\b(cat|billi|kitten|dog|kutta|bunny|rabbit|khargosh)\b/),
    snow: has(/\b(snow|barf|winter|sardi)\b/),
    flowers: has(/\b(flower|flowers|phool|gulab|rose|tulip)\b/) || template === "nature",
  };
  let title = String(prompt || "My 3D scene")
    .replace(/^(please\s+)?(make|create|build|banao|bana do|bana)\s+(me\s+)?(a\s+|ek\s+)?/i, "")
    .replace(/\b(3d|three\.?js|scene|diorama|bana do|banao|bana|dikhao|wali|wala|ko|ki|ka|ek|mein|main)\b/gi, "").replace(/\s+/g, " ").trim();
  if (!title || title.length < 3) title = TEMPLATES[template].label + " diorama";
  title = title.charAt(0).toUpperCase() + title.slice(1, 60);
  return { prompt: String(prompt || ""), template, title, objects, palette: TEMPLATES[template] };
}

/* Runtime JS embedded in the generated HTML. Uses global THREE. */
function sceneRuntime(cfg) {
  return `
var CFG=${JSON.stringify(cfg).replace(/</g, "\\u003c")};
var renderer=new THREE.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
var scene=new THREE.Scene();scene.background=new THREE.Color(CFG.palette.sky);
scene.fog=new THREE.Fog(CFG.palette.fog,26,60);
var camera=new THREE.PerspectiveCamera(42,innerWidth/innerHeight,.1,120);
var yaw=.7,pitch=.62,dist=17;
function cam(){camera.position.set(Math.sin(yaw)*Math.cos(pitch)*dist,Math.sin(pitch)*dist,Math.cos(yaw)*Math.cos(pitch)*dist);camera.lookAt(0,1.2,0)}
scene.add(new THREE.HemisphereLight(0xffffff,CFG.palette.ground,CFG.template==="night"?.55:.95));
var sun=new THREE.DirectionalLight(CFG.template==="night"?0xbfd4ff:0xfff2d9,CFG.template==="night"?.8:1.6);
sun.position.set(8,14,6);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
sun.shadow.camera.left=-12;sun.shadow.camera.right=12;sun.shadow.camera.top=12;sun.shadow.camera.bottom=-12;
scene.add(sun);
var world=new THREE.Group();scene.add(world);
var anim=[];
function mat(c,r){return new THREE.MeshStandardMaterial({color:c,roughness:r==null?.85:r,metalness:.02})}
function add(geo,c,x,y,z,parent){var m=new THREE.Mesh(geo,mat(c));m.position.set(x||0,y||0,z||0);m.castShadow=true;m.receiveShadow=true;(parent||world).add(m);return m}
function box(w,h,d,c,x,y,z,p){return add(new THREE.BoxGeometry(w,h,d),c,x,y,z,p)}
function cyl(rt,rb,h,c,x,y,z,p,seg){return add(new THREE.CylinderGeometry(rt,rb,h,seg||24),c,x,y,z,p)}
function sph(r,c,x,y,z,p){return add(new THREE.SphereGeometry(r,28,22),c,x,y,z,p)}
function cone(r,h,c,x,y,z,p,seg){return add(new THREE.ConeGeometry(r,h,seg||24),c,x,y,z,p)}
/* toybox base */
cyl(6.4,6.9,1.1,CFG.palette.base,0,-.55,0,world,48);
cyl(6.4,6.4,.28,CFG.objects.snow?0xf4f8ff:CFG.palette.ground,0,.1,0,world,48);
function tree(x,z,s,pine){var g=new THREE.Group();g.position.set(x,.2,z);world.add(g);
 cyl(.13*s,.18*s,1.1*s,0x7a4a2b,0,.55*s,0,g);
 if(pine){cone(1.05*s,2.3*s,0x2e7d4f,0,2*s,0,g);cone(.75*s,1.7*s,0x35965f,0,2.9*s,0,g)}
 else{sph(1.05*s,0x3fae5a,0,1.9*s,0,g);sph(.7*s,0x57c46e,.65*s,1.45*s,.25*s,g);sph(.62*s,0x2f9e4f,-.62*s,1.5*s,-.2*s,g)}
 anim.push({o:g,k:"sway",p:Math.random()*6});return g}
function house(x,z,ry,wall,roof,big){var g=new THREE.Group();g.position.set(x,.24,z);g.rotation.y=ry||0;world.add(g);
 var w=big?3.2:2.3,h=big?2.3:1.8,d=big?2.7:2.1;
 box(w,h,d,wall,0,h/2,0,g);
 var r=cone(Math.max(w,d)*.78,1.25,roof,0,h+.6,0,g,4);r.rotation.y=Math.PI/4;r.scale.z=d/w;
 box(.55,.95,.08,0x6d4c2f,0,.48,d/2+.03,g);
 [-w/4,w/4].forEach(function(wx){var win=box(.48,.55,.07,CFG.template==="night"||CFG.template==="interior"?0xffd166:0xbfe8ff,wx,h*.62,d/2+.03,g);
  win.material.emissive=new THREE.Color(CFG.template==="night"?0xffaa33:0x224455);win.material.emissiveIntensity=CFG.template==="night"?.9:.25});
 box(.34,.8,.34,0xb08968,w*.32,h+1.05,-d*.2,g);
 if(CFG.template==="market"){var aw=box(w*.92,.09,1,CFG.palette.accent,0,1.32,d/2+.48,g);aw.rotation.x=-.28}
 return g}
function lamp(x,z){var g=new THREE.Group();g.position.set(x,.24,z);world.add(g);
 cyl(.06,.08,1.7,0x374151,0,.85,0,g);var bulb=sph(.24,0xffd166,0,1.85,0,g);
 bulb.material.emissive=new THREE.Color(0xffaa33);bulb.material.emissiveIntensity=1.4;
 var pl=new THREE.PointLight(0xffc266,CFG.template==="night"?14:5,7);pl.position.set(0,1.9,0);g.add(pl);
 anim.push({o:bulb,k:"glow",p:Math.random()*6});return g}
function critter(x,z){var g=new THREE.Group();g.position.set(x,.24,z);world.add(g);
 sph(.42,0xffffff,0,.42,0,g);sph(.3,0xffffff,0,.92,.08,g);
 cone(.13,.3,0xffc2d4,-.17,1.22,0,g);cone(.13,.3,0xffc2d4,.17,1.22,0,g);
 sph(.05,0x222222,-.11,.97,.34,g);sph(.05,0x222222,.11,.97,.34,g);
 sph(.045,0xff8fab,0,.88,.37,g);
 var tail=cyl(.05,.05,.55,0xffffff,.38,.55,-.3,g);tail.rotation.z=-.8;
 anim.push({o:g,k:"bob",p:0});return g}
function stall(x,z,ry,c){var g=new THREE.Group();g.position.set(x,.24,z);g.rotation.y=ry;world.add(g);
 box(1.9,.85,1,0xa9744f,0,.43,0,g);
 [-.85,.85].forEach(function(px){cyl(.05,.05,1.7,0x7a4a2b,px,.85,.42,g);cyl(.05,.05,1.7,0x7a4a2b,px,.85,-.42,g)});
 var top=box(2.2,.1,1.35,c,0,1.78,0,g);top.rotation.x=.12;
 for(var i=0;i<5;i++)sph(.16,[0xff5964,0xffd166,0x6ee7a0,0xff9f68,0xc39bff][i],-.65+i*.33,1.02,.18,g);
 return g}
if(CFG.template==="classroom"){
 box(10,.3,7.6,0xc9a06c,0,.1,0);box(10,4.8,.3,CFG.palette.wall,0,2.5,-3.8);box(.3,4.8,7.6,0xead9bd,-5,2.5,0);
 /* blackboard + whiteboard */
 box(4.6,2.1,.12,0x14532d,-1.4,2.9,-3.6);box(4.8,.14,.16,0x8a5a3b,-1.4,1.82,-3.58);
 for(var ln=0;ln<4;ln++)box(2.6-ln*.35,.07,.03,0xffffff,-2+ln*.18,3.55-ln*.42,-3.52);
 box(2.2,2.1,.12,0xffffff,3.1,2.9,-3.6);box(1.5,.09,.03,0x4361ee,3,3.4,-3.52);box(1.1,.09,.03,0xef476f,2.85,2.95,-3.52);
 /* clock */
 var ck=cyl(.42,.42,.1,0xffffff,.6,4.35,-3.6,world,28);ck.rotation.x=Math.PI/2;
 box(.06,.3,.04,0x222222,.6,4.45,-3.53);var ch2=box(.24,.06,.04,0x222222,.7,4.35,-3.53);
 /* windows on left wall */
 [-1.8,.6].forEach(function(wz){box(.1,1.9,1.7,0xbfe8ff,-4.82,3,wz);box(.12,.1,1.7,0xffffff,-4.8,3,wz);box(.12,1.9,.1,0xffffff,-4.8,3,wz)});
 /* teacher desk + chair + globe */
 box(2.2,.16,1,0x8a5a3b,-1.4,1.05,-2.2);box(2,.85,.85,0xa9744f,-1.4,.55,-2.2);
 box(.65,.12,.65,0x4361ee,-1.4,.75,-1.25);box(.65,.9,.12,0x4361ee,-1.4,1.25,-.95);
 sph(.34,0x4cc9f0,-2.15,1.55,-2.2);sph(.16,0x57c46e,-2.05,1.62,-1.95);
 box(.7,.1,.5,0xef476f,-.75,1.18,-2.2);
 /* student desks rows */
 for(var r3=0;r3<3;r3++)for(var c3=0;c3<3;c3++){var dx=-2.9+c3*2.6,dz=-.2+r3*1.55;
  box(1.35,.12,.8,0xd9b380,dx,.92,dz);box(.1,.85,.7,0x8a5a3b,dx-.58,.45,dz);box(.1,.85,.7,0x8a5a3b,dx+.58,.45,dz);
  box(.55,.1,.55,[0xef476f,0xffb703,0x06d6a0,0x4cc9f0][(r3+c3)%4],dx,.62,dz+.75);
  box(.55,.7,.1,[0xef476f,0xffb703,0x06d6a0,0x4cc9f0][(r3+c3)%4],dx,1,dz+1);
  box(.42,.07,.32,[0xffffff,0xffe5ec,0xdbeafe][(r3*3+c3)%3],dx-.18,1.02,dz);
  cyl(.05,.05,.22,0xffd166,dx+.35,1.08,dz+.12)}
 /* bookshelf */
 box(.4,3,2,0x7a4a2b,4.6,1.7,-1.6);
 for(var s3=0;s3<3;s3++)for(var b3=0;b3<5;b3++)box(.22,.55,.26,[0xef476f,0xffd166,0x06d6a0,0x4cc9f0,0xc39bff][(s3+b3)%5],4.36,.95+s3*.85,-2.25+b3*.34);
 critter(3.6,2.6);
}else if(CFG.template==="school"){
 house(-.6,-2.2,0,CFG.palette.wall,CFG.palette.roof,true);
 house(-3.6,-1.4,.35,0xdbeafe,0xef476f);house(2.6,-1.6,-.3,0xffe5ec,0xffb703);
 /* flag pole */
 cyl(.05,.07,3.4,0x9ca3af,1.2,1.9,.4);var flag=box(1.05,.62,.05,0x2a9d8f,1.78,3.25,.4);
 anim.push({o:flag,k:"sway",p:1});
 /* playground slide + swing */
 box(.65,.1,2.1,0xef476f,-3.2,.95,2.2).rotation.x=.55;cyl(.06,.06,1.5,0x374151,-3.2,.85,1.35);
 cyl(.06,.06,1.9,0x374151,2.9,1.15,2);cyl(.06,.06,1.9,0x374151,4.3,1.15,2);
 box(1.6,.09,.09,0x374151,3.6,2.05,2);box(.62,.09,.5,0xffb703,3.6,.72,2);
 cyl(.025,.025,1.25,0x6b7280,3.38,1.4,2);cyl(.025,.025,1.25,0x6b7280,3.82,1.4,2);
 box(6.5,.07,1.15,0xd9b380,0,.27,1.1);
 tree(-4.6,-2.8,.95);tree(4.6,-2.6,.9,true);tree(-4.8,1,.8);lamp(-1.6,.6);lamp(2,.6);
 critter(.2,3);critter(-2.2,3.2);
}else if(CFG.template==="interior"){
 box(9,.3,7,0xb08968,0,.1,0);box(9,4.6,.3,CFG.palette.wall,0,2.4,-3.5);box(.3,4.6,7,0xe9d8c3,-4.5,2.4,0);
 box(2.4,1.7,.1,0x1d3557,1.8,2.9,-3.32);
 for(var i=0;i<26;i++){var st=sph(.035,0xffffff,.8+Math.random()*2,2.3+Math.random()*1.2,-3.24);st.material.emissive=new THREE.Color(0xffffff)}
 sph(.28,0xfff3b0,2.55,3.35,-3.22);
 /* fireplace */
 box(1.9,1.7,.55,0x9c6644,-2.7,1.05,-3.15);box(1.05,.95,.2,0x2b2118,-2.7,.78,-2.84);
 var fire=cone(.42,1,0xff8500,-2.7,.85,-2.78);fire.material.emissive=new THREE.Color(0xff6d00);fire.material.emissiveIntensity=1.6;
 anim.push({o:fire,k:"fire",p:0});
 var fl=new THREE.PointLight(0xff9e45,18,9);fl.position.set(-2.7,1.2,-2.2);world.add(fl);
 /* sofa + rug + table */
 cyl(2.1,2.1,.07,0xef476f,.4,.3,.6,world,36);
 box(2.7,.75,1.05,0x2a9d8f,.4,.72,1.65);box(2.7,1,.28,0x21867a,.4,1.35,2.05);
 box(.4,.95,1.05,0x21867a,-1.05,.95,1.65);box(.4,.95,1.05,0x21867a,1.85,.95,1.65);
 cyl(.75,.75,.12,0x8a5a3b,.4,.72,.35,world,28);cyl(.09,.13,.6,0x6d4c2f,.4,.38,.35);
 sph(.22,0xffd166,.4,.95,.35);
 /* bookshelf */
 box(.35,3,1.9,0x7a4a2b,-4.25,1.75,.8);
 for(var s2=0;s2<3;s2++)for(var b=0;b<5;b++)box(.2,.55,.24,[0xef476f,0xffd166,0x06d6a0,0x4cc9f0,0xc39bff][(s2+b)%5],-4.02,.95+s2*.85,.15+b*.32);
 lamp(3.4,-2.4);critter(1.9,.9);
}else{
 if(CFG.objects.mountains){cone(2.6,3.6,0x8d99ae,-3.6,1.9,-3.2);cone(1.1,1.5,0xffffff,-3.6,3.55,-3.2);
  cone(2,2.8,0x74839a,3.9,1.5,-3.4);cone(.85,1.15,0xffffff,3.9,2.85,-3.4)}
 if(CFG.objects.pond){var pond=cyl(1.75,1.75,.09,0x4cc9f0,2.7,.28,2.3,world,40);
  pond.material.roughness=.15;anim.push({o:pond,k:"ripple",p:0});
  sph(.3,0x57c46e,2.15,.38,1.9);sph(.22,0xff8fab,3.25,.4,2.7)}
 if(CFG.template==="market"){
  house(-2.4,-1.9,.25,CFG.palette.wall,0xef476f,true);
  stall(2.5,-1.4,-.3,0x06d6a0);stall(.2,2.9,.15,0xffd166);stall(-3.4,1.8,.7,0x4cc9f0);
  tree(4.3,1.6,.9);tree(-4.5,-2.6,.8,true);lamp(1.6,.4);lamp(-1.4,1.2);
 }else if(CFG.template==="town"){
  house(-2.8,-2,.2,0xfff3d6,0xc0392b,true);house(2.7,-2.2,-.2,0xdbeafe,0x4361ee);house(.1,-3.4,0,0xffe5ec,0xef476f);
  var tower=cyl(.65,.8,3.6,0xf1fa8c,4.1,2,-.4,world,8);cone(1,1.2,0xc0392b,4.1,4.4,-.4,world,8);
  var clock=cyl(.42,.42,.1,0xffffff,4.1,3.35,.32,world,28);clock.rotation.x=Math.PI/2;
  box(7,.06,1.25,0x6b7280,0,.27,1.5);
  if(CFG.objects.train){var tr=new THREE.Group();tr.position.set(-1.8,.62,1.5);world.add(tr);
   box(2.2,.85,.95,0xef476f,0,.25,0,tr);box(.8,.7,.9,0xffd166,1.45,.35,0,tr);
   [-.8,0,.8,1.45].forEach(function(wx){var wh=cyl(.24,.24,.12,0x222222,wx,-.25,.5,tr,20);wh.rotation.x=Math.PI/2});
   anim.push({o:tr,k:"train",p:0})}
  tree(-4.4,.6,.9);tree(3.6,3.2,.8);lamp(-1.8,.5);lamp(2,.5);
 }else if(CFG.template==="night"){
  house(-1.6,-1.7,.2,CFG.palette.wall,CFG.palette.roof,true);
  var dome=sph(1.25,0x9db4ff,3.1,1.15,-2.2);dome.scale.y=.72;cyl(1.25,1.35,1.1,0xe8e6ff,3.1,.75,-2.2,world,28);
  var moon=sph(.85,0xfff3b0,-4.6,5.6,-5);moon.material.emissive=new THREE.Color(0xffdf8a);moon.material.emissiveIntensity=.8;
  var starGeo=new THREE.BufferGeometry(),pts=[];
  for(var i2=0;i2<420;i2++){var a=Math.random()*Math.PI*2,e=Math.random()*Math.PI*.48,r2=34;
   pts.push(Math.cos(a)*Math.cos(e)*r2,Math.sin(e)*r2+2,Math.sin(a)*Math.cos(e)*r2)}
  starGeo.setAttribute("position",new THREE.Float32BufferAttribute(pts,3));
  scene.add(new THREE.Points(starGeo,new THREE.PointsMaterial({color:0xffffff,size:.14})));
  tree(-4.2,1.2,1,true);tree(4.4,1.4,.9,true);tree(1.8,3.4,.75);lamp(.8,.6);lamp(-3.2,2.8);
 }else{
  if(CFG.objects.house)house(-1.7,-1.8,.25,CFG.palette.wall,CFG.palette.roof,true);
  tree(3.4,-2.2,1.1);tree(-4.3,.7,.9,true);tree(4.4,1.2,.85);tree(.6,-3.8,.8);
  if(!CFG.objects.pond){tree(2.5,2.6,.95);tree(-2.8,2.9,.8)}
  lamp(1.2,.8);
 }
 if(CFG.objects.bridge){var br=box(3.4,.22,1,0xa9744f,2.7,.75,2.3);br.rotation.y=.5;
  [-.45,.45].forEach(function(off){var rail=box(3.4,.1,.09,0x7a4a2b,2.7+Math.sin(.5)*off,1.15,2.3+Math.cos(.5)*off);rail.rotation.y=.5})}
 if(CFG.objects.flowers)for(var f=0;f<34;f++){var fa=Math.random()*6.28,fr=2.2+Math.random()*3.6;
  sph(.11,[0xff8fab,0xffd166,0xc39bff,0xff5964,0xffffff][f%5],Math.cos(fa)*fr,.42,Math.sin(fa)*fr)}
 if(CFG.objects.cat)critter(1.4,2.2);
 else if(CFG.template!=="town")critter(-.4,2.5);
 if(CFG.objects.snow){var sg=new THREE.BufferGeometry(),sp=[];
  for(var sn=0;sn<500;sn++)sp.push((Math.random()-.5)*22,Math.random()*12,(Math.random()-.5)*22);
  sg.setAttribute("position",new THREE.Float32BufferAttribute(sp,3));
  var snow=new THREE.Points(sg,new THREE.PointsMaterial({color:0xffffff,size:.13}));scene.add(snow);
  anim.push({o:snow,k:"snow",p:0})}
}
var dragging=false,lx=0,ly=0,auto=true;
addEventListener("pointerdown",function(e){dragging=true;auto=false;lx=e.clientX;ly=e.clientY});
addEventListener("pointerup",function(){dragging=false});
addEventListener("pointermove",function(e){if(!dragging)return;yaw-=(e.clientX-lx)*.008;pitch=Math.max(.18,Math.min(1.25,pitch+(e.clientY-ly)*.006));lx=e.clientX;ly=e.clientY});
addEventListener("wheel",function(e){dist=Math.max(9,Math.min(26,dist+e.deltaY*.02))},{passive:true});
addEventListener("resize",function(){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)});
var clockT=new THREE.Clock();
function tick(){requestAnimationFrame(tick);var t=clockT.getElapsedTime();
 if(auto&&!dragging)yaw+=.0016;
 anim.forEach(function(a){
  if(a.k==="sway")a.o.rotation.z=Math.sin(t*1.4+a.p)*.035;
  if(a.k==="bob")a.o.position.y=.24+Math.abs(Math.sin(t*2.4))*.14;
  if(a.k==="glow")a.o.material.emissiveIntensity=1.25+Math.sin(t*3+a.p)*.35;
  if(a.k==="fire"){a.o.scale.set(1+Math.sin(t*9)*.12,1+Math.sin(t*11)*.18,1);a.o.rotation.y=t*2}
  if(a.k==="ripple")a.o.scale.set(1+Math.sin(t*1.8)*.025,1,1+Math.cos(t*1.8)*.025);
  if(a.k==="train")a.o.position.x=-1.8+Math.sin(t*.45)*1.7;
  if(a.k==="snow")a.o.position.y=-(t*.55%3);
 });
 cam();renderer.render(scene,camera)}
tick();
window.__kelikSceneReady=true;
`;
}

function buildSceneHtml(prompt, opts = {}) {
  const cfg = parseScene(prompt);
  const threeTag = opts.threeSource
    ? "<script>\n" + String(opts.threeSource).replace(/<\/script>/gi, "<\\/script>") + "\n</script>"
    : '<script src="' + esc(opts.threeUrl || "/vendor/three.min.js") + '"></script>';
  return "<!DOCTYPE html>\n<html lang=\"en\"><head><meta charset=\"utf-8\">" +
    "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">" +
    "<title>" + esc(cfg.title) + " — Kelik 3D</title>" +
    "<style>html,body{margin:0;height:100%;overflow:hidden;background:#0b0b0c;font-family:system-ui,sans-serif}" +
    "#t{position:fixed;left:16px;top:14px;z-index:2;color:#fff;background:rgba(10,10,12,.55);padding:9px 14px;border-radius:999px;font-weight:700;font-size:15px;backdrop-filter:blur(8px)}" +
    "#h{position:fixed;right:16px;bottom:14px;z-index:2;color:#fff;background:rgba(10,10,12,.45);padding:7px 12px;border-radius:999px;font-size:12px}" +
    "canvas{display:block;touch-action:none}</style></head><body>" +
    "<div id=\"t\">" + esc(cfg.title) + "</div><div id=\"h\">Drag to look around · Scroll to zoom</div>" +
    threeTag + "<script>" + sceneRuntime(cfg) + "</script></body></html>";
}

function isSceneRequest(text) {
  const t = String(text || "");
  if (/\b(3d|three\.?js|diorama)\b/i.test(t) &&
    /\b(make|create|build|generate|bana|banao|bana do|dikhao|show|chahiye|wala|wali)\b/i.test(t)) return true;
  // "school ki 3d scene", "ek 3d school", "3d classroom bana do"
  if (/\b3d\b/i.test(t) && /\b(school|class ?room|ghar|house|market|bazaar|town|sheher|garden|bagh|room|kamra|night|raat)\b/i.test(t)) return true;
  return false;
}
/* Follow-ups in a scene chat: "school ka class room", "classroom",
   "banao", "haan bana do" after a scene was asked/built. Returns the
   prompt to build, or null. Context = last scene prompt (string). */
function resolveScenePrompt(text, lastPrompt) {
  const t = String(text || "").trim();
  if (!t) return null;
  if (isSceneRequest(t)) return t;
  if (!lastPrompt) return null;
  const low = t.toLowerCase();
  if (/^(banao|bana do|bana|haan|han|yes|ok|theek hai|kar do|dikhao)[.! ]*$/i.test(low)) return lastPrompt;
  if (/\b(class ?room|classroom)\b/i.test(low) && low.split(/\s+/).length <= 6)
    return "3d classroom scene banao";
  if (/\b(school|playground)\b/i.test(low) && low.split(/\s+/).length <= 6)
    return "3d school scene banao";
  return null;
}
function handleCommand(text, opts = {}) {
  const prompt = resolveScenePrompt(text, opts.lastScenePrompt || (opts.context && opts.context.lastScenePrompt));
  if (!prompt) return null;
  const cfg = parseScene(prompt);
  const html = buildSceneHtml(prompt, opts);
  const reply = urdu(text) || urdu(prompt)
    ? "Bana di hai yar — " + cfg.title + " ki 3D scene khul gayi hai. Drag karke ghumao, zoom bhi hota hai. Download HTML dabao to file offline bhi chalegi."
    : "Your 3D scene is ready — " + cfg.title + ". Drag to look around. Download HTML saves one file that also works offline.";
  return { reply, kind: "scene3d", scene: { title: cfg.title, template: cfg.template, prompt, html } };
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = { handleCommand, buildSceneHtml, parseScene, isSceneRequest, resolveScenePrompt, TEMPLATES };
}
