/**
 * Kelik Studio — Create Website, inside Kelik (Zain
 * 2026-12-16): "create website" must never go to a browser
 * search. It opens this side panel: brief form on the left,
 * live preview on the right, Build saves the site on this PC
 * through the local server. No external browser, no search.
 */
export function studioCreateHtml(version = "", brief = "") {
    const safeBrief = String(brief || "").replace(/</g, "\\u003c").slice(0, 2000);
    return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kelik Studio — Create Website${version ? ` ${version}` : ""}</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:ui-rounded,system-ui,-apple-system,"Segoe UI",sans-serif;background:#fff6ea;color:#17352b;height:100vh;display:flex;flex-direction:column}
header{display:flex;gap:10px;align-items:center;padding:12px 16px;background:#fffdf8;border-bottom:1px solid #f0ddc2}
header b{color:#e85d3d;font-size:18px}header span{color:#6f7d72;font-size:13px}
#close{margin-left:auto;padding:9px 13px;border-radius:10px;border:1px solid #f0ddc2;background:#ffedd6;font-weight:700;cursor:pointer}
main{flex:1;display:flex;min-height:0}
#form{width:340px;max-width:46%;overflow:auto;padding:16px;background:#fffdf8;border-right:1px solid #f0ddc2}
#form label{display:block;font-weight:700;font-size:13px;margin:14px 0 5px}
#form input,#form textarea,#form select{width:100%;padding:10px 12px;border:1px solid #f0ddc2;border-radius:10px;background:#fff6ea;color:#17352b;font:inherit}
#form textarea{min-height:74px;resize:vertical}
.checks{display:flex;gap:14px;flex-wrap:wrap;margin-top:6px}
.checks label{display:flex;gap:6px;align-items:center;font-weight:600;margin:0}
.checks input{width:auto}
#build{width:100%;margin-top:20px;padding:13px;border:0;border-radius:999px;background:#ff7a59;color:#fff;font-weight:800;font-size:15px;cursor:pointer}
#status{margin-top:12px;font-size:13px;color:#6f7d72;line-height:1.5}
#previewWrap{flex:1;display:flex;flex-direction:column;min-width:0}
#previewBar{padding:8px 12px;font-size:12px;font-weight:700;color:#6f7d72;background:#fffdf8;border-bottom:1px solid #f0ddc2}
#preview{flex:1;border:0;background:#fff;width:100%}
@media(max-width:760px){body{height:100dvh}header{flex-wrap:wrap}header span{display:none}main{flex-direction:column}#form{width:100%;max-width:none;flex:0 1 54%;min-height:0;border-right:0;border-bottom:1px solid #f0ddc2}#previewWrap{flex:1 1 46%;min-height:220px}#preview{min-height:0}}
</style></head><body>
<header><b>Kelik Studio</b><span>Create Website — brief left, live preview right. Inside Kelik, no browser search.</span>
<button id="close" type="button">✕ Close</button></header>
<main>
<section id="form" aria-label="Website brief">
<label for="name">Business / website name</label><input id="name" placeholder="e.g. Bright Driving School">
<label for="type">What is it for?</label><input id="type" placeholder="e.g. driving school, salon, shop">
<label for="services">Services (one per line)</label><textarea id="services" placeholder="Automatic lessons&#10;Manual lessons&#10;Intensive courses"></textarea>
<label for="prices">Prices</label><textarea id="prices" placeholder="£35 per hour&#10;10 lessons £320"></textarea>
<label>Include</label><div class="checks">
<label><input type="checkbox" id="booking"> Booking</label>
<label><input type="checkbox" id="contact" checked> Contact form</label>
<label><input type="checkbox" id="gallery"> Gallery</label></div>
<label for="phone">Phone / WhatsApp</label><input id="phone" placeholder="07…">
<label for="email">Email</label><input id="email" placeholder="you@example.co.uk">
<label for="area">Area you cover</label><input id="area" placeholder="e.g. Birmingham">
<label for="colour">Main colour</label><input id="colour" type="color" value="#ff7a59">
<label for="brief">Anything else?</label><textarea id="brief">${safeBrief.replace(/&/g, "&amp;")}</textarea>
<button id="build" type="button">Build my website</button>
<div id="status" role="status">Fill the brief — the preview updates as you type. Build saves it on this PC.</div>
</section>
<section id="previewWrap"><div id="previewBar">● LIVE PREVIEW</div>
<iframe id="preview" title="Website preview"></iframe></section>
</main>
<script>
var $=function(id){return document.getElementById(id)};
function esc(s){return String(s||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}
function lines(id){return $(id).value.split(/\\n+/).map(function(x){return x.trim()}).filter(Boolean)}
function siteHtml(){
  var name=$("name").value.trim()||"Your Business",type=$("type").value.trim(),
      colour=$("colour").value||"#ff7a59",phone=$("phone").value.trim(),
      email=$("email").value.trim(),area=$("area").value.trim();
  var services=lines("services"),prices=lines("prices");
  var svc=services.length?services.map(function(s){return "<article><h3>"+esc(s)+"</h3><p>Quality "+esc(s.toLowerCase())+(area?" in "+esc(area):"")+".</p></article>"}).join("")
    :"<article><h3>Our services</h3><p>Tell Kelik your services and they appear here.</p></article>";
  var price=prices.length?"<section><h2>Prices</h2><ul>"+prices.map(function(p){return "<li>"+esc(p)+"</li>"}).join("")+"</ul></section>":"";
  var bookingBtn=$("contact").checked?"<a class=btn href='#contact'>Book</a>":(phone?"<a class=btn href='tel:"+esc(phone.replace(/\\s/g,""))+"'>Call to book</a>":"");
  var booking=$("booking").checked?"<section><h2>Book now</h2><p>Pick a time that suits you"+(phone?" — call or WhatsApp "+esc(phone):"")+".</p>"+bookingBtn+"</section>":"";
  var gallery=$("gallery").checked?"<section><h2>Gallery</h2><p>Your photos will appear here.</p></section>":"";
  var contactScript="<script>function kelikContact(f){var n=f.elements.name.value.trim(),ph=f.elements.phone.value.trim(),m=f.elements.message.value.trim();"
    +"var to="+JSON.stringify(email).replace(/</g,"\\u003c")+";"
    +"if(to){location.href='mailto:'+to+'?subject='+encodeURIComponent('Enquiry from '+n)+'&body='+encodeURIComponent(m+'\\\\n\\\\nFrom: '+n+(ph?'\\\\nPhone: '+ph:''));"
    +"document.getElementById('contactStatus').textContent='Your email app should open with the enquiry ready to send.';}"
    +"else{document.getElementById('contactStatus').textContent='Online enquiries are not switched on yet"+(phone?" — please call "+esc(phone):"")+".';}"
    +"return false}<\\/script>";
  var contact=$("contact").checked?"<section id=contact><h2>Contact</h2>"+(phone?"<p>Phone: <a href='tel:"+esc(phone.replace(/\\s/g,""))+"'>"+esc(phone)+"</a></p>":"")+(email?"<p>Email: <a href='mailto:"+esc(email)+"'>"+esc(email)+"</a></p>":"")
    +"<form onsubmit='return kelikContact(this)'><label>Your name<input name=name required autocomplete=name placeholder='Your name'></label>"
    +"<label>Your phone<input name=phone type=tel autocomplete=tel placeholder='Your phone'></label>"
    +"<label>How can we help?<textarea name=message required placeholder='How can we help?'></textarea></label>"
    +"<button class=btn type=submit>Send enquiry</button><p id=contactStatus role=status></p></form>"+contactScript+"</section>":"";
  return "<!DOCTYPE html><html lang=en><head><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><title>"+esc(name)+"</title>"
   +"<style>*{box-sizing:border-box}body{margin:0;font-family:system-ui,sans-serif;color:#17352b}a{overflow-wrap:anywhere}header{background:"+colour+";color:#fff;padding:56px 24px;text-align:center}"
   +"h1{font-size:clamp(30px,7vw,42px);margin:0 0 10px;overflow-wrap:anywhere}section{max-width:960px;margin:auto;padding:36px 24px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:16px}"
   +"#contact label{display:block;font-weight:600;margin:10px 0}#contact input,#contact textarea{display:block;width:100%;padding:10px;margin-top:5px;border:1px solid #ddd;border-radius:8px;font:inherit}"
   +"article{background:#fff6ea;border-radius:16px;padding:20px}.btn{display:inline-block;background:"+colour+";color:#fff;border:0;padding:12px 22px;border-radius:999px;font-weight:700;text-decoration:none;cursor:pointer}"
   +"footer{text-align:center;padding:28px;color:#6f7d72}</style></head><body>"
   +"<header><h1>"+esc(name)+"</h1><p>"+esc(type||"Welcome")+(area?" in "+esc(area):"")+"</p>"
   +(phone?"<a class=btn href='tel:"+esc(phone.replace(/\\s/g,""))+"'>Call "+esc(phone)+"</a>":"")+"</header>"
   +"<section id=services><h2>Services</h2><div class=grid>"+svc+"</div></section>"+price+booking+gallery+contact
   +"<footer>"+esc(name)+(area?" · "+esc(area):"")+"</footer></body></html>";
}
function render(){$("preview").srcdoc=siteHtml()}
["name","type","services","prices","phone","email","area","colour","brief"].forEach(function(id){
  $(id).addEventListener("input",render)});
["booking","contact","gallery"].forEach(function(id){$(id).addEventListener("change",render)});
// Prefill from a spoken brief when Kelik already has one.
(function(){var b=$("brief").value;if(!b)return;
  var m=/for (?:a |an )?([a-z ]+?)(?: in ([A-Z][a-z]+))?[.,]/i.exec(b);
  if(m){$("type").value=m[1].trim();if(m[2])$("area").value=m[2];}
  if(/booking/i.test(b))$("booking").checked=true;
  var ph=/(07\\d[\\d ]{8,})/.exec(b);if(ph)$("phone").value=ph[1].trim();
})();
render();
$("build").addEventListener("click",function(){
  if(!$("name").value.trim()){$("status").textContent="Pehle business ka naam likho — phir Build dabao.";$("name").focus();return;}
  $("status").textContent="Building…";
  fetch("/api/studio/save",{method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({name:$("name").value.trim(),html:siteHtml(),
      brief:{type:$("type").value,services:lines("services"),prices:lines("prices"),
        booking:$("booking").checked,contact:$("contact").checked,gallery:$("gallery").checked,
        phone:$("phone").value,email:$("email").value,area:$("area").value,
        colour:$("colour").value,notes:$("brief").value}})})
  .then(function(r){return r.json()}).then(function(d){
    $("status").textContent=d&&d.ok?("Built ✓ Saved on this PC: "+d.file+" — preview on the right is your website. Open Kelik Studio Builder to edit it further.")
      :("Could not save: "+((d&&d.error)||"unknown error"));
  }).catch(function(e){$("status").textContent="Could not save: "+e.message;});
});
// Close must ALWAYS work (Zain 2026-12-17: Studio khula to
// band nahi hota tha). In the desktop side panel the bridge
// closes the panel; opened full-window from the sidebar there
// is no panel, so go back to chat instead of doing nothing.
function closeStudio(){
  var inPanel=/[?&]panel=1\\b/.test(location.search);
  if(inPanel&&window.kelikDesktop&&window.kelikDesktop.browserPanel){
    window.kelikDesktop.browserPanel({action:"close"});return;}
  location.href="/";
}
$("close").addEventListener("click",closeStudio);
document.addEventListener("keydown",function(e){if(e.key==="Escape")closeStudio()});
</script></body></html>`;
}
//# sourceMappingURL=studio-create-page.js.map