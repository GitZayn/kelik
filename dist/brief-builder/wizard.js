/**
 * Brief Builder wizard UI (spec 3.11): the "Create Website"
 * screens. One action per screen, plain words, an example on
 * every field — written for a first-time user with zero technical
 * knowledge.
 *
 * The same markup serves both homes:
 *   - standalone: `kelik brief` (its own progress header), and
 *   - embedded: Kelik Studio's Create Website section (onboarding
 *     steps 2–5). When embedded, the wizard posts progress to the
 *     shell over postMessage and accepts goto messages — see
 *     sections.ts WIZARD_MESSAGES. Sections render from
 *     BRIEF_SECTIONS so shell and wizard never drift.
 */
import { BRIEF_SECTIONS } from "./sections.js";
export function wizardHtml() {
    const sectionsJson = JSON.stringify(BRIEF_SECTIONS);
    return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Create your website — Kelik</title>
<style>
:root{--ink:#14213D;--brand:#0B57D0;--accent:#B45309;--paper:#fff;--muted:#5B6B82;--line:#D8E1EE;--good:#0B6E4F;--bad:#B3261E;--warn:#8A5A00}
*{box-sizing:border-box}body{margin:0;font-family:Arial,Helvetica,sans-serif;color:var(--ink);background:#EEF3FA}
header{background:var(--ink);color:#fff;padding:16px}
header h1{font-size:22px;margin:0 0 4px}header p{margin:0;color:#C7D5EA;font-size:14px}
.progress-wrap{background:#fff;border-bottom:1px solid var(--line);padding:10px 16px;position:sticky;top:0;z-index:5}
.bar{height:8px;background:var(--line);border-radius:99px;overflow:hidden}.bar i{display:block;height:100%;background:var(--brand);width:0;transition:width .3s}
.steps{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}.steps span{font-size:12px;padding:4px 10px;border-radius:99px;border:1px solid var(--line);color:var(--muted)}
.steps span.now{background:var(--brand);color:#fff;border-color:var(--brand)}.steps span.done{background:var(--good);color:#fff;border-color:var(--good)}
.next{font-size:13px;color:var(--muted);margin-top:6px}
main{max-width:760px;margin:0 auto;padding:16px}
.card{background:var(--paper);border:1px solid var(--line);border-radius:16px;padding:20px;margin-bottom:16px}
.card h2{margin:0 0 6px;font-size:20px}.intro{color:var(--muted);margin:0 0 16px;line-height:1.5}
label{display:block;font-weight:700;margin:16px 0 6px}label:first-of-type{margin-top:0}
.hint{font-size:13px;color:var(--muted);margin:4px 0 0;line-height:1.4}
input[type=text],input[type=tel],input[type=email],textarea,select{width:100%;padding:12px;border:1px solid var(--line);border-radius:10px;font-size:16px;font-family:inherit}
textarea{min-height:84px}
.row{border:1px solid var(--line);border-radius:12px;padding:12px;margin:10px 0;background:#F8FAFE}
.row .grid{display:grid;gap:8px}@media(min-width:640px){.row .grid{grid-template-columns:1fr 1fr}}
.btn{display:inline-block;background:var(--brand);color:#fff;border:0;border-radius:10px;padding:14px 22px;font-size:16px;font-weight:700;cursor:pointer;min-height:48px}
.btn.ghost{background:#fff;color:var(--brand);border:1px solid var(--brand)}
.btn.small{padding:8px 14px;font-size:14px;min-height:40px}
.btn:disabled{opacity:.5}
.nav{display:flex;justify-content:space-between;gap:10px;margin-top:20px}
.drop{border:2px dashed var(--line);border-radius:12px;padding:24px;text-align:center;color:var(--muted);cursor:pointer}
.drop.over{border-color:var(--brand);background:#EAF1FD}
.photos{display:grid;gap:12px;margin-top:12px}@media(min-width:640px){.photos{grid-template-columns:1fr 1fr}}
.photo{border:1px solid var(--line);border-radius:12px;padding:10px;background:#fff}
.photo img{width:100%;height:150px;object-fit:cover;border-radius:8px}
.photo .meta{font-size:12px;color:var(--muted);margin:6px 0}
.photo .tools{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.chip{font-size:12px;padding:6px 10px;border-radius:99px;border:1px solid var(--line);background:#fff;cursor:pointer;min-height:36px}
.chip.on{background:var(--good);color:#fff;border-color:var(--good)}
.colours{display:grid;gap:12px}@media(min-width:640px){.colours{grid-template-columns:1fr 1fr}}
.colour{display:flex;gap:10px;align-items:center;border:1px solid var(--line);border-radius:12px;padding:10px}
.colour input[type=color]{width:52px;height:44px;border:0;background:none;padding:0}
.swatch{border:1px solid var(--line);border-radius:12px;padding:16px;margin-top:12px}
.alert{border-radius:12px;padding:12px 14px;margin:12px 0;line-height:1.5}
.alert.warn{background:#FFF6E0;border:1px solid #E5C76B;color:var(--warn)}
.alert.bad{background:#FDECEA;border:1px solid #E5A49F;color:var(--bad)}
.alert.good{background:#E7F5EE;border:1px solid #9FD4BC;color:var(--good)}
.toggle{display:flex;gap:10px;align-items:flex-start;border:1px solid var(--line);border-radius:12px;padding:12px;margin:10px 0}
.toggle input{width:22px;height:22px;margin-top:2px}
.summary li{margin:6px 0;line-height:1.5}
iframe.preview{width:100%;height:520px;border:1px solid var(--line);border-radius:12px;background:#fff}
.hidden{display:none}
.stars{display:flex;gap:4px}.stars button{font-size:22px;background:none;border:0;cursor:pointer;color:#C9D4E6;min-width:36px;min-height:36px}.stars button.on{color:var(--accent)}
footer{max-width:760px;margin:0 auto;padding:0 16px 32px;color:var(--muted);font-size:13px;line-height:1.5}
</style>
</head>
<body>
<header>
  <h1>Create your website</h1>
  <p>Answer a few simple questions. We build and check your site — nothing is made up, and you can change everything later.</p>
</header>
<div class="progress-wrap" id="progressWrap">
  <div class="bar"><i id="barFill"></i></div>
  <div class="steps" id="stepChips"></div>
  <div class="next" id="nextAction"></div>
</div>
<main id="app"></main>
<footer>Your answers stay on this computer. Photos are only used on your website. Prices and reviews come only from you — Kelik never invents them.</footer>
<script>
const SECTIONS = ${sectionsJson};
const embedded = window.parent !== window;
const state = {
  step: 0, visited: [],
  form: { name:"", type:"generic-business", tagline:"", city:"", areas:"", phone:"", whatsapp:"", email:"", hoursText:"",
    services:[{name:"",price:"",description:""}], noPrices:false, reviews:[], tone:"friendly",
    brand:{primary:"#0B57D0",accent:"#B45309",background:"#FFFFFF",ink:"#14213D"},
    effects:{particles:false,reveal:true,parallax:false,gradient:false}, force:false },
  photos: [], logo: null, packs: [], contrast: null, result: null, generating: false, errors: []
};
const $ = (s, el=document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function suggestAlt(name){
  const words = name.replace(/\\.[^.]*$/,"").replace(/[-_]+/g," ").replace(/\\b(img|dsc|pxl|photo|image|screenshot|copy|final|new)\\b/gi," ").replace(/\\d+/g," ").replace(/\\s+/g," ").trim().toLowerCase();
  if (words.length >= 3) return words.charAt(0).toUpperCase() + words.slice(1);
  return (state.form.name ? state.form.name + " photo" : "Business photo");
}
function fmtBytes(n){ if(n<1024) return n+" B"; if(n<1048576) return Math.round(n/1024)+" KB"; return (n/1048576).toFixed(1)+" MB"; }
function draft(){
  return { name: state.form.name, type: state.form.type, phone: state.form.phone, whatsapp: state.form.whatsapp, email: state.form.email,
    services: state.form.services, noPrices: state.form.noPrices, photoCount: state.photos.length,
    reviewCount: state.form.reviews.filter(r=>r.author&&r.text).length, visited: state.visited, generated: Boolean(state.result && state.result.ok) };
}
async function refreshProgress(){
  try{
    const r = await fetch("/api/progress",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({draft:draft()})});
    const p = await r.json();
    $("#barFill").style.width = p.percent + "%";
    $("#nextAction").textContent = p.nextAction;
    $("#stepChips").innerHTML = p.sections.map((s,i)=>'<span class="'+(i===state.step?"now":s.state==="done"?"done":"")+'">Step '+s.onboardingStep+" · "+esc(s.title)+"</span>").join("");
    if (embedded) window.parent.postMessage({type:"kelik-brief:progress", progress:p, draft:draft()}, "*");
  }catch(e){}
}
window.addEventListener("message", (e)=>{
  if (e.data && e.data.type === "kelik-brief:goto"){
    const i = SECTIONS.findIndex(s=>s.id===e.data.sectionId);
    if (i>=0){ state.step=i; render(); }
  }
});
function field(id){
  for (const s of SECTIONS) for (const f of s.fields) if (f.id===id) return f;
  return {label:id};
}
function textField(id, key, type="text"){
  const f = field(id);
  return '<label for="f-'+id+'">'+esc(f.label)+(f.required?" *":"")+'</label>'+
    '<input type="'+type+'" id="f-'+id+'" value="'+esc(state.form[key])+'" data-key="'+key+'">'+
    (f.example?'<p class="hint">'+esc(f.example)+"</p>":"");
}
function sectionBusiness(){
  const f = field("type");
  const packs = state.packs.map(p=>'<option value="'+esc(p.id)+'"'+(state.form.type===p.id?" selected":"")+">"+esc(p.label)+"</option>").join("");
  return '<h2>Step 2 · Your business</h2><p class="intro">'+esc(SECTIONS[0].intro)+"</p>"+
    textField("name","name")+
    '<label for="f-type">'+esc(f.label)+' *</label><select id="f-type" data-key="type">'+packs+'</select><p class="hint">'+esc(f.example)+"</p>"+
    textField("tagline","tagline")+textField("city","city")+
    '<label for="f-areas">'+esc(field("areas").label)+'</label><textarea id="f-areas" data-key="areas">'+esc(state.form.areas)+'</textarea><p class="hint">'+esc(field("areas").example)+"</p>"+
    textField("phone","phone","tel")+textField("whatsapp","whatsapp","tel")+textField("email","email","email")+textField("hoursText","hoursText");
}
function sectionServices(){
  const rows = state.form.services.map((s,i)=>
    '<div class="row"><div class="grid">'+
    '<div><label>Service</label><input type="text" data-svc="'+i+'" data-k="name" value="'+esc(s.name)+'" placeholder="Boiler repair"></div>'+
    '<div><label>Price</label><input type="text" data-svc="'+i+'" data-k="price" value="'+esc(s.price)+'" placeholder="£85" '+(state.form.noPrices?"disabled":"")+'></div>'+
    '</div><label>One line about it (optional)</label><input type="text" data-svc="'+i+'" data-k="description" value="'+esc(s.description)+'" placeholder="Fixed-price repair, parts included">'+
    '<div class="nav"><span></span><button type="button" class="btn ghost small" data-del-svc="'+i+'">Remove</button></div></div>').join("");
  return '<h2>Step 3 · Services &amp; prices</h2><p class="intro">'+esc(SECTIONS[1].intro)+"</p>"+rows+
    '<button type="button" class="btn ghost small" id="addSvc">+ Add another service</button>'+
    '<div class="toggle"><input type="checkbox" id="noPrices" '+(state.form.noPrices?"checked":"")+'><div><strong>No prices yet</strong><p class="hint">Your site will say “Ask for a quote”. Add real prices later from your admin panel.</p></div></div>';
}
function photoCard(p,i){
  return '<div class="photo"><img src="'+p.dataUrl+'" alt="">'+
    '<p class="meta">'+esc(p.name)+" · "+fmtBytes(p.size)+(p.width?" · "+p.width+"×"+p.height:"")+"</p>"+
    '<label>Describe this photo</label><input type="text" data-photo-alt="'+i+'" value="'+esc(p.alt)+'"><p class="hint">Helps Google and visitors who cannot see the photo.</p>'+
    '<div class="tools"><button type="button" class="chip '+(p.hero?"on":"")+'" data-hero="'+i+'">'+(p.hero?"★ Main photo":"Make main photo")+'</button>'+
    '<button type="button" class="chip" data-up="'+i+'">↑</button><button type="button" class="chip" data-down="'+i+'">↓</button>'+
    '<button type="button" class="chip" data-del-photo="'+i+'">Remove</button></div></div>';
}
function sectionPhotos(){
  const total = state.photos.reduce((a,p)=>a+p.size,0);
  const warn = total > 4*1048576 ? '<div class="alert warn">Your photos add up to '+(total/1048576).toFixed(1)+' MB. Kelik will shrink them for the web, but fewer or smaller photos load faster.</div>' : "";
  const reviews = state.form.reviews.map((r,i)=>
    '<div class="row"><label>Customer name</label><input type="text" data-rev="'+i+'" data-k="author" value="'+esc(r.author)+'" placeholder="Sarah">'+
    '<label>What they said</label><textarea data-rev="'+i+'" data-k="text" placeholder="Brilliant job, came same day.">'+esc(r.text)+"</textarea>"+
    '<label>Stars</label><div class="stars">'+[1,2,3,4,5].map(n=>'<button type="button" data-star="'+i+":"+n+'" class="'+(r.rating>=n?"on":"")+'">★</button>').join("")+"</div>"+
    '<div class="nav"><span></span><button type="button" class="btn ghost small" data-del-rev="'+i+'">Remove</button></div></div>').join("");
  return '<h2>Step 4 · Photos &amp; reviews</h2><p class="intro">'+esc(SECTIONS[2].intro)+"</p>"+warn+
    '<div class="drop" id="drop">Drag your photos here, or tap to choose<br><small>JPG, PNG, WebP or GIF · up to 12 photos</small></div>'+
    '<input type="file" id="fileInput" accept="image/*" multiple class="hidden">'+
    '<div class="photos">'+state.photos.map(photoCard).join("")+"</div>"+
    '<label>Your logo (optional)</label><div class="drop" id="logoDrop">'+(state.logo?esc(state.logo.name)+" — tap to change":"Tap to choose your logo")+'</div>'+
    '<input type="file" id="logoInput" accept="image/*" class="hidden">'+
    '<h3 style="margin-top:24px">Customer reviews</h3><p class="hint">Copy real reviews only — never invent them. No reviews yet? Skip this and add them later.</p>'+reviews+
    '<button type="button" class="btn ghost small" id="addRev">+ Add a review</button>';
}
function sectionLook(){
  const c = state.contrast;
  const warn = c && c.warning ? '<div class="alert warn">'+esc(c.warning)+"</div>" : (c ? '<div class="alert good">These colours are easy to read. Good choice.</div>' : "");
  const sw = c ? '<div class="swatch" style="background:'+c.resolved.paper+';color:'+c.resolved.ink+'"><strong style="font-size:20px">Your headline will look like this</strong><p>And your normal text like this.</p><span style="display:inline-block;background:'+c.resolved.brand+';color:'+c.resolved.onBrand+';padding:10px 18px;border-radius:10px;font-weight:700">Get in touch</span></div>' : "";
  const colour = (key,label)=>'<div class="colour"><input type="color" data-colour="'+key+'" value="'+state.form.brand[key]+'"><div><strong>'+label+'</strong><br><small>'+state.form.brand[key]+'</small></div></div>';
  const tones = [["friendly","Friendly","Warm and welcoming — suits most local businesses"],["professional","Professional","Clear and businesslike"],["premium","Premium","Polished and high-end"],["playful","Playful","Light and fun"]];
  const eff = [["particles","Floating dots","Gentle dots drift behind your main section"],["reveal","Reveal on scroll","Sections fade in as visitors scroll"],["gradient","Soft gradient","A gentle colour wash behind your main section"],["parallax","Parallax","The background moves a little slower than the page"]];
  return '<h2>Step 5 · Look &amp; create</h2><p class="intro">'+esc(SECTIONS[3].intro)+"</p>"+
    '<label>Your colours</label><div class="colours">'+colour("primary","Main colour")+colour("accent","Accent colour")+colour("background","Background")+colour("ink","Text colour")+"</div>"+warn+sw+
    '<label>How should your site sound?</label>'+tones.map(t=>'<div class="toggle"><input type="radio" name="tone" value="'+t[0]+'" '+(state.form.tone===t[0]?"checked":"")+'><div><strong>'+t[1]+'</strong><p class="hint">'+t[2]+'</p></div></div>').join("")+
    '<label>Motion &amp; effects</label><p class="hint">Effects turn off automatically for visitors who prefer no motion, and never slow the page down.</p>'+
    eff.map(e=>'<div class="toggle"><input type="checkbox" data-effect="'+e[0]+'" '+(state.form.effects[e[0]]?"checked":"")+'><div><strong>'+e[1]+'</strong><p class="hint">'+e[2]+'</p></div></div>').join("")+
    '<h3 style="margin-top:24px">Check &amp; create</h3><ul class="summary">'+summaryItems()+"</ul>"+
    (state.errors.length?'<div class="alert bad">'+state.errors.map(esc).join("<br>")+"</div>":"")+
    '<div class="toggle"><input type="checkbox" id="force" '+(state.form.force?"checked":"")+'><div><strong>Replace an existing project with the same name</strong><p class="hint">Only needed if you created this site before.</p></div></div>'+
    '<button type="button" class="btn" id="generate" '+(state.generating?"disabled":"")+">"+(state.generating?"Creating your website…":"Create my website")+"</button>"+
    (state.result?resultHtml():"");
}
function summaryItems(){
  const f = state.form;
  const items = [];
  items.push("<li><strong>"+esc(f.name||"Your business")+"</strong>"+(f.city?" in "+esc(f.city):"")+"</li>");
  items.push("<li>"+f.services.filter(s=>s.name).length+" service(s)"+(f.noPrices?" — prices to add later":"")+"</li>");
  items.push("<li>"+state.photos.length+" photo(s)"+(state.logo?", plus your logo":"")+"</li>");
  items.push("<li>"+f.reviews.filter(r=>r.author&&r.text).length+" review(s)</li>");
  items.push("<li>Contact: "+esc(f.phone||f.whatsapp||f.email||"not added yet")+"</li>");
  return items.join("");
}
function resultHtml(){
  const r = state.result;
  if (!r.ok) return '<div class="alert bad">Your website could not be created yet. Please fix the points above and try again.</div>';
  const qa = r.qa ? "<p><strong>Checks:</strong> "+r.qa.pass+" passed"+(r.qa.fail?", "+r.qa.fail+" need attention":"")+". Every page passed verification.</p>" : "";
  const todos = r.todos && r.todos.length ? "<h3>Still to add (when you are ready)</h3><ul class='summary'>"+r.todos.map(t=>"<li>"+esc(t.plain)+"</li>").join("")+"</ul>" : "";
  const notes = r.notes && r.notes.length ? r.notes.map(n=>'<div class="alert good">'+esc(n)+"</div>").join("") : "";
  return '<div class="alert good"><strong>Your website is ready.</strong> Preview it below — this is exactly what visitors will see.</div>'+qa+notes+
    '<iframe class="preview" src="/preview/'+encodeURIComponent(r.slug)+'/index.html" title="Your website preview"></iframe>'+todos+
    '<p class="hint">Project saved on this computer at <code>'+esc(r.projectDir||"")+'</code>. Edit anything later from your site admin panel, or ask Kelik to change it.</p>';
}
function render(){
  const builders = [sectionBusiness, sectionServices, sectionPhotos, sectionLook];
  const id = SECTIONS[state.step].id;
  if (!state.visited.includes(id)) state.visited.push(id);
  $("#app").innerHTML = '<div class="card">'+builders[state.step]()+
    '<div class="nav">'+(state.step>0?'<button type="button" class="btn ghost" id="back">← Back</button>':"<span></span>")+
    (state.step<3?'<button type="button" class="btn" id="next">Continue →</button>':"")+"</div></div>";
  bind();
  refreshProgress();
  window.scrollTo(0,0);
}
function bind(){
  document.querySelectorAll("[data-key]").forEach(el=>el.addEventListener("input",()=>{ state.form[el.dataset.key]=el.value; refreshProgress(); }));
  document.querySelectorAll("[data-svc]").forEach(el=>el.addEventListener("input",()=>{ state.form.services[+el.dataset.svc][el.dataset.k]=el.value; refreshProgress(); }));
  document.querySelectorAll("[data-rev]").forEach(el=>el.addEventListener("input",()=>{ state.form.reviews[+el.dataset.rev][el.dataset.k]=el.value; refreshProgress(); }));
  document.querySelectorAll("[data-photo-alt]").forEach(el=>el.addEventListener("input",()=>{ state.photos[+el.dataset.photoAlt].alt=el.value; }));
  document.querySelectorAll("[data-colour]").forEach(el=>el.addEventListener("input",()=>{ state.form.brand[el.dataset.colour]=el.value.toUpperCase(); checkContrast(); }));
  document.querySelectorAll("[data-effect]").forEach(el=>el.addEventListener("change",()=>{ state.form.effects[el.dataset.effect]=el.checked; }));
  document.querySelectorAll('input[name="tone"]').forEach(el=>el.addEventListener("change",()=>{ state.form.tone=el.value; }));
  const back=$("#back"), next=$("#next");
  if (back) back.onclick=()=>{ state.step--; render(); };
  if (next) next.onclick=()=>{ state.step++; render(); };
  const addSvc=$("#addSvc"); if (addSvc) addSvc.onclick=()=>{ state.form.services.push({name:"",price:"",description:""}); render(); };
  document.querySelectorAll("[data-del-svc]").forEach(el=>el.onclick=()=>{ state.form.services.splice(+el.dataset.delSvc,1); if(!state.form.services.length) state.form.services.push({name:"",price:"",description:""}); render(); });
  const np=$("#noPrices"); if (np) np.onchange=()=>{ state.form.noPrices=np.checked; render(); };
  const addRev=$("#addRev"); if (addRev) addRev.onclick=()=>{ state.form.reviews.push({author:"",text:"",rating:5}); render(); };
  document.querySelectorAll("[data-del-rev]").forEach(el=>el.onclick=()=>{ state.form.reviews.splice(+el.dataset.delRev,1); render(); });
  document.querySelectorAll("[data-star]").forEach(el=>el.onclick=()=>{ const [i,n]=el.dataset.star.split(":").map(Number); state.form.reviews[i].rating=n; render(); });
  const drop=$("#drop"), fi=$("#fileInput");
  if (drop){ drop.onclick=()=>fi.click();
    drop.ondragover=(e)=>{e.preventDefault();drop.classList.add("over")};
    drop.ondragleave=()=>drop.classList.remove("over");
    drop.ondrop=(e)=>{e.preventDefault();drop.classList.remove("over");addFiles(e.dataTransfer.files);};
    fi.onchange=()=>addFiles(fi.files);
  }
  const ld=$("#logoDrop"), li=$("#logoInput");
  if (ld){ ld.onclick=()=>li.click(); li.onchange=()=>{ if(li.files[0]) readFile(li.files[0]).then(d=>{ state.logo={name:li.files[0].name,dataUrl:d}; render(); }); }; }
  document.querySelectorAll("[data-hero]").forEach(el=>el.onclick=()=>{ state.photos.forEach((p,i)=>p.hero=i===+el.dataset.hero); render(); });
  document.querySelectorAll("[data-del-photo]").forEach(el=>el.onclick=()=>{ state.photos.splice(+el.dataset.delPhoto,1); render(); });
  document.querySelectorAll("[data-up]").forEach(el=>el.onclick=()=>{ const i=+el.dataset.up; if(i>0){ [state.photos[i-1],state.photos[i]]=[state.photos[i],state.photos[i-1]]; render(); } });
  document.querySelectorAll("[data-down]").forEach(el=>el.onclick=()=>{ const i=+el.dataset.down; if(i<state.photos.length-1){ [state.photos[i+1],state.photos[i]]=[state.photos[i],state.photos[i+1]]; render(); } });
  const force=$("#force"); if (force) force.onchange=()=>{ state.form.force=force.checked; };
  const gen=$("#generate"); if (gen) gen.onclick=generate;
}
function readFile(file){ return new Promise((res,rej)=>{ const r=new FileReader(); r.onload=()=>res(r.result); r.onerror=rej; r.readAsDataURL(file); }); }
async function addFiles(files){
  for (const file of files){
    if (state.photos.length>=12){ state.errors=["Please use at most 12 photos."]; break; }
    if (!file.type.startsWith("image/")){ state.errors=["“"+file.name+"” is not a photo we can use."]; continue; }
    const dataUrl = await readFile(file);
    const dims = await new Promise(res=>{ const img=new Image(); img.onload=()=>res({width:img.naturalWidth,height:img.naturalHeight}); img.onerror=()=>res({}); img.src=dataUrl; });
    state.photos.push({ name:file.name, dataUrl, size:file.size, width:dims.width, height:dims.height, alt:suggestAlt(file.name), hero: state.photos.length===0 });
  }
  render();
}
let contrastTimer=null;
function checkContrast(){
  clearTimeout(contrastTimer);
  contrastTimer=setTimeout(async()=>{
    try{
      const r=await fetch("/api/contrast",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({brand:state.form.brand})});
      state.contrast=await r.json();
      if (state.step===3) render();
    }catch(e){}
  },250);
}
async function generate(){
  state.generating=true; state.errors=[]; render();
  const payload = {
    form: { ...state.form, areas: state.form.areas.split(/\\n|,/).map(s=>s.trim()).filter(Boolean),
      photos: state.photos.map(p=>({name:p.name,alt:p.alt,hero:p.hero})) },
    photos: state.photos.map(p=>({name:p.name,alt:p.alt,hero:p.hero,dataUrl:p.dataUrl})),
    logo: state.logo, force: state.form.force
  };
  try{
    const r=await fetch("/api/generate",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)});
    const result=await r.json();
    state.result=result;
    state.errors=[...(result.photoErrors||[]), ...(result.diagnostics||[]).filter(d=>d.severity==="error").map(d=>d.plain)];
    if (embedded) window.parent.postMessage({type:"kelik-brief:generated", result:{ok:result.ok, slug:result.slug, projectDir:result.projectDir}}, "*");
  }catch(e){ state.errors=["Something went wrong while creating your website. Please try again."]; }
  state.generating=false; render();
}
(async function init(){
  try{ const r=await fetch("/api/meta"); const meta=await r.json(); state.packs=meta.packs; }catch(e){ state.packs=[{id:"generic-business",label:"Other business"}]; }
  render(); checkContrast();
  if (embedded) window.parent.postMessage({type:"kelik-brief:ready"}, "*");
})();
</script>
</body>
</html>`;
}
//# sourceMappingURL=wizard.js.map