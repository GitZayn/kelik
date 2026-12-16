/**
 * Kelik Browser (3.20.43): Kelik's own browser window inside
 * the desktop app — address bar, back/forward/reload, page
 * title, one window (tabs are next, said honestly in the UI).
 * Voice/typed open/search/play commands and the agent's
 * open_url/search_web/play_song open here when Settings ->
 * Browser = Kelik Browser, instead of external Chrome.
 *
 * Login stays the user's: Kelik never stores passwords, never
 * types them, and the page runs in its own webview partition.
 * The agent can read the page title/text and click/type by
 * visible text through the host (desktop/main.cjs).
 */
/**
 * Turn typed/spoken text into a URL — step-by-step rule:
 * direct navigation only opens the named website's home
 * page. Search words open Google's home page, where the
 * search is typed into the search bar visibly; never a
 * direct search-results URL.
 */
export function normalizeBrowserUrl(input) {
    const text = String(input ?? "").trim();
    if (!text)
        return "https://www.google.com/";
    if (/^https?:\/\//i.test(text) || (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(text) && !text.includes(" "))) {
        try {
            const u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
            return `${u.protocol}//${u.hostname}/`;
        }
        catch {
            return "https://www.google.com/";
        }
    }
    return "https://www.google.com/";
}
export function kelikBrowserHtml(version = "", startUrl = "") {
    const start = normalizeBrowserUrl(startUrl || "google.com");
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kelik Browser${version ? ` ${version}` : ""}</title>
<style>
  *{box-sizing:border-box} body{margin:0;font-family:ui-rounded,system-ui,-apple-system,"Segoe UI",sans-serif;background:#fff6ea;color:#17352b;height:100vh;display:flex;flex-direction:column}
  #bar{display:flex;gap:8px;align-items:center;padding:10px 12px;background:#fffdf8;border-bottom:1px solid #f0ddc2;flex-wrap:wrap}
  #bar button{padding:9px 13px;border-radius:10px;border:1px solid #f0ddc2;background:#ffedd6;color:#17352b;font-weight:600;cursor:pointer}
  #bar button:disabled{opacity:.45;cursor:default}
  #addr{flex:1;min-width:180px;padding:10px 12px;border-radius:10px;border:1px solid #f0ddc2;background:#fff6ea;color:#17352b;font-size:15px}
  #brand{font-weight:800;color:#e85d3d;white-space:nowrap}
  #title{padding:6px 12px;color:#6f7d72;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  webview{flex:1;width:100%;background:#fff}
  #note{padding:6px 12px;color:#6f7d72;font-size:12px;background:#fff6ea}
  #controlToggle{background:#ff7a59;border-color:#ff7a59;color:#fff;white-space:nowrap}
  #controlToggle.user{background:#b7791f;border-color:#b7791f}
  #controlBanner{display:none;padding:9px 12px;background:#3a2b12;color:#ffd98a;font-weight:700;font-size:14px;border-bottom:1px solid #b7791f}
  #controlBanner.show{display:block}
</style>
</head>
<body>
<div id="dragHandle" title="Drag to resize" style="position:fixed;left:0;top:0;width:8px;height:100vh;cursor:ew-resize;background:#f0ddc2;z-index:10000"></div>
<div id="bar" style="margin-left:8px">
  <span id="brand">Kelik Browser${version ? ` ${version}` : ""}</span>
  <button id="back" type="button" aria-label="Back">←</button>
  <button id="fwd" type="button" aria-label="Forward">→</button>
  <button id="reload" type="button">Reload</button>
  <input id="addr" type="text" autocomplete="off" spellcheck="false" placeholder="Type a website, then Enter">
  <button id="go" type="button">Go</button>
  <button id="chromeTab" type="button" title="Show your real Chrome tab here (live mirror, click to control)">Chrome tab</button>
  <button id="controlToggle" type="button" aria-pressed="false" title="Pause Kelik in this browser and take control yourself">Take control</button>
  <button id="closePanel" type="button" aria-label="Close browser panel">✕ Close</button>
</div>
<div id="controlBanner" role="status">You have control — Kelik is paused in this browser and will not click, type or navigate. Press “Give control to Kelik” and it continues from this same page.</div>
<div id="title">Loading…</div>
<div id="mirrorWrap" style="display:none;flex:1;flex-direction:column;min-height:0;background:#fff6ea">
<div id="mirrorTabs" role="tablist" aria-label="Kelik tabs in Chrome" style="display:flex;gap:6px;padding:8px 10px;overflow-x:auto;background:#fffdf8;border-bottom:1px solid #f0ddc2"></div>
<div id="mirror" tabindex="0" aria-label="Live Chrome tab. Press Take control to click or type." style="flex:1;overflow:hidden;background:#17352b;position:relative;outline:none">
<canvas id="mirrorCanvas" style="width:100%;height:100%;display:none;object-fit:contain;background:#17352b"></canvas>
<img id="mirrorImg" alt="Your Chrome tab, live" style="width:100%;display:none">
<div id="mirrorLive" style="position:absolute;top:10px;left:10px;background:rgba(23,53,43,.88);color:#fff;font-size:12px;font-weight:700;padding:5px 10px;border-radius:999px;display:none">● LIVE</div>
<div id="mirrorLock" style="position:absolute;inset:0;display:flex;align-items:flex-end;justify-content:center;padding:18px;cursor:not-allowed">
<div id="mirrorLockMsg" style="display:none;background:rgba(23,53,43,.94);color:#fff;padding:12px 16px;border-radius:14px;font-size:14px;font-weight:600;text-align:center;box-shadow:0 8px 28px rgba(0,0,0,.35)">Kelik has control — press <b>Take control</b> to click or type here.</div></div>
<div id="mirrorMsg" style="color:#17352b;padding:18px;font-size:15px;line-height:1.5;background:#fff6ea">Connecting to your Kelik tab in Chrome…<br><button id="mirrorRepair" type="button" style="margin-top:12px;padding:10px 18px;border-radius:999px;border:0;background:#ff7a59;color:#fff;font-weight:700;cursor:pointer">Repair connection</button></div>
</div></div>
<div id="pageWrap" style="flex:1;display:flex;position:relative;min-height:0">
<div id="pageLock" style="position:absolute;inset:0;z-index:50;display:flex;align-items:flex-end;justify-content:center;padding:18px;cursor:not-allowed">
<div id="pageLockMsg" style="display:none;background:rgba(23,53,43,.94);color:#fff;padding:12px 16px;border-radius:14px;font-size:14px;font-weight:600;text-align:center;box-shadow:0 8px 28px rgba(0,0,0,.35)">Kelik has control — press <b>Take control</b> to click or type here.</div></div>
<webview id="page" src="${start.replace(/"/g, "&quot;")}" partition="persist:kelik-browser" allowpopups style="flex:1"></webview></div>
<div id="kelikCursor" style="position:fixed;left:0;top:0;width:22px;height:22px;pointer-events:none;z-index:9999;display:none;transition:left .55s ease,top .55s ease"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M1 1 L17 11 L9.5 12.5 L13 20 L10 21.5 L6.5 13.5 L1 18 Z" fill="#ff7a59" stroke="#fff" stroke-width="1.5"/></svg><span id="kelikCursorLabel" style="position:absolute;left:18px;top:14px;background:#ff7a59;color:#fff;font-size:12px;font-weight:700;padding:2px 8px;border-radius:8px;white-space:nowrap"></span></div>
<div id="note">Kelik has its own cursor inside Kelik Browser — it glides to what Kelik is about to click, without moving your real mouse. Press “Take control” any time: Kelik pauses in this browser, and “Give control to Kelik” resumes from the same page, with nothing reloaded. Side panel — drag its left edge to resize, ✕ Close hides it. Tabs are next. Kelik never stores passwords; login is always yours. Change where websites open in Settings → Browser.</div>
<script>
var page=document.getElementById("page"),addr=document.getElementById("addr"),title=document.getElementById("title");
function norm(t){t=String(t||"").trim();if(!t)return "https://www.google.com/";
  if(/^[\\w-]+(\\.[\\w-]+)+(\\/\\S*)?$/.test(t)&&t.indexOf(" ")===-1){try{var u=new URL(/^https?:\\/\\//i.test(t)?t:"https://"+t);return u.protocol+"//"+u.hostname+"/";}catch(e){}}
  return "https://www.google.com/";}
function go(){page.src=norm(addr.value)}
document.getElementById("go").addEventListener("click",go);
addr.addEventListener("keydown",function(e){if(e.key==="Enter")go()});
document.getElementById("back").addEventListener("click",function(){if(page.canGoBack())page.goBack()});
document.getElementById("fwd").addEventListener("click",function(){if(page.canGoForward())page.goForward()});
document.getElementById("reload").addEventListener("click",function(){page.reload()});
function sync(){try{addr.value=page.getURL();title.textContent=page.getTitle()||page.getURL();
  document.getElementById("back").disabled=!page.canGoBack();
  document.getElementById("fwd").disabled=!page.canGoForward();}catch(e){}}
page.addEventListener("did-navigate",sync);
page.addEventListener("did-navigate-in-page",sync);
page.addEventListener("page-title-updated",sync);
page.addEventListener("did-finish-load",sync);
window.__kelikBrowserGo=function(url){addr.value=url;go();};
document.getElementById("closePanel").addEventListener("click",function(){if(window.kelikDesktop&&window.kelikDesktop.browserPanel)window.kelikDesktop.browserPanel({action:"close"})});
(function(){var drag=false,lastX=0;var h=document.getElementById("dragHandle");
h.addEventListener("mousedown",function(e){drag=true;lastX=e.clientX;e.preventDefault()});
window.addEventListener("mousemove",function(e){if(!drag)return;var dx=e.clientX-lastX;lastX=e.clientX;if(window.kelikDesktop&&window.kelikDesktop.browserPanel)window.kelikDesktop.browserPanel({action:"resize",deltaX:dx})});
window.addEventListener("mouseup",function(){drag=false});})();
var kelikStopped=false;
var controlToggle=document.getElementById("controlToggle");
var controlBanner=document.getElementById("controlBanner");
function setControlUi(userHasControl){
  kelikStopped=Boolean(userHasControl);
  controlToggle.textContent=userHasControl?"Give control to Kelik":"Take control";
  controlToggle.classList.toggle("user",Boolean(userHasControl));
  controlToggle.setAttribute("aria-pressed",userHasControl?"true":"false");
  controlToggle.title=userHasControl
    ?"Give the browser back to Kelik — it continues from this same page"
    :"Pause Kelik in this browser and take control yourself";
  controlBanner.classList.toggle("show",Boolean(userHasControl));
  // Input lock (Zain): Kelik control = user cannot click/type
  // in either browser; Take control unlocks, Give back re-locks
  // and Kelik resumes. Take control button always visible.
  document.getElementById("pageLock").style.display=userHasControl?"none":"flex";
  document.getElementById("mirrorLock").style.display=userHasControl?"none":"flex";
  if(userHasControl){document.getElementById("pageLockMsg").style.display="none";
    document.getElementById("mirrorLockMsg").style.display="none";}
  ["back","fwd","reload","go","addr"].forEach(function(id){
    document.getElementById(id).disabled=!userHasControl;});
  fetch("/api/extension/mirror-control",{method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({userControl:Boolean(userHasControl)})}).catch(function(){});
  if(userHasControl){
    document.getElementById("kelikCursor").style.display="none";
    title.textContent="You have control — Kelik is paused in this browser.";
  }
}
window.__kelikBrowserControl=function(state){setControlUi(Boolean(state&&state.userHasControl));};
controlToggle.addEventListener("click",function(){
  var taking=!kelikStopped;
  // Update the button immediately; the host confirms the state.
  setControlUi(taking);
  try{page.executeJavaScript(taking
    ?"window.__kelikUserControl=true;window.__kelikStop=true;var c=document.getElementById('kelik-cursor');if(c)c.remove();"
    :"window.__kelikUserControl=false;window.__kelikStop=false;");}catch(e){}
  if(window.kelikDesktop&&window.kelikDesktop.browserPanel){
    window.kelikDesktop.browserPanel({action:taking?"take-control":"give-control"});
  }
  if(!taking)title.textContent="Kelik has control again — continuing from this same page.";
});
["pageLock","mirrorLock"].forEach(function(id){
  var el=document.getElementById(id);
  ["mousedown","click","wheel","touchstart"].forEach(function(ev){
    el.addEventListener(ev,function(e){e.preventDefault();e.stopPropagation();
      var msg=document.getElementById(id+"Msg");msg.style.display="block";
      clearTimeout(el._t);el._t=setTimeout(function(){msg.style.display="none"},3500);
    },{passive:false});});
});
document.addEventListener("keydown",function(e){
  if(kelikStopped)return;
  var t=e.target;if(t&&(t.tagName==="INPUT"||t.tagName==="TEXTAREA"))return;
  if(document.getElementById("mirrorWrap").style.display!=="none"||document.activeElement===document.body){
    e.preventDefault();
    var msg=document.getElementById(mirrorOn?"mirrorLockMsg":"pageLockMsg");
    msg.style.display="block";setTimeout(function(){msg.style.display="none"},3500);
  }
},true);
var mirrorOn=false,mirrorTimer=null,mirrorWs=null,mirrorFrames=0,mirrorFpsAt=Date.now(),mirrorFps=0,mirrorMode="";
function mirrorTabsRender(tabs,selectedId){
  var strip=document.getElementById("mirrorTabs");strip.innerHTML="";
  if(!tabs||!tabs.length){strip.innerHTML='<span style="color:#6f7d72;font-size:13px;padding:4px">No Kelik tab yet — ask Kelik to open a website.</span>';return;}
  tabs.forEach(function(t){
    var b=document.createElement("button");b.type="button";b.setAttribute("role","tab");
    var active=t.id===selectedId||t.active;
    b.textContent=(active?"● ":"")+String(t.title||t.url||"Tab").slice(0,42);
    b.title=t.url||"";
    b.style.cssText="white-space:nowrap;padding:8px 12px;border-radius:10px 10px 0 0;cursor:pointer;font-weight:"+(active?"800":"600")
      +";border:1px solid #f0ddc2;border-bottom:"+(active?"3px solid #ff7a59":"1px solid #f0ddc2")
      +";background:"+(active?"#ffedd6":"#fff6ea")+";color:#17352b;max-width:240px;overflow:hidden;text-overflow:ellipsis";
    b.addEventListener("click",function(){
      fetch("/api/extension/mirror-select",{method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({tabId:t.id})}).catch(function(){});
    });
    strip.appendChild(b);
  });
}
function mirrorDraw(blob){
  var canvas=document.getElementById("mirrorCanvas");
  createImageBitmap(blob).then(function(bmp){
    if(canvas.width!==bmp.width||canvas.height!==bmp.height){canvas.width=bmp.width;canvas.height=bmp.height;}
    canvas.getContext("2d").drawImage(bmp,0,0);bmp.close&&bmp.close();
    canvas.style.display="block";
    document.getElementById("mirrorImg").style.display="none";
    document.getElementById("mirrorMsg").style.display="none";
    mirrorFrames++;
    var now=Date.now();
    if(now-mirrorFpsAt>=1000){mirrorFps=Math.round(mirrorFrames*1000/(now-mirrorFpsAt));
      mirrorFrames=0;mirrorFpsAt=now;
      var live=document.getElementById("mirrorLive");live.style.display="block";
      live.textContent="● LIVE "+mirrorFps+" fps"+(mirrorMode==="fallback"?" (still pictures)":"");}
  }).catch(function(){});
}
function mirrorConnectWs(){
  fetch("/api/extension/mirror-ticket").then(function(r){return r.json()}).then(function(d){
    if(!d||!d.ticket||!mirrorOn)return;
    mirrorWs=new WebSocket("ws://127.0.0.1:"+(d.port||47653)+"/mirror-consumer?ticket="+encodeURIComponent(d.ticket));
    mirrorWs.binaryType="blob";
    mirrorWs.onmessage=function(ev){if(ev.data instanceof Blob)mirrorDraw(ev.data);};
    mirrorWs.onclose=function(){mirrorWs=null;if(mirrorOn)setTimeout(mirrorConnectWs,1200);};
  }).catch(function(){if(mirrorOn)setTimeout(mirrorConnectWs,2000);});
}
document.getElementById("chromeTab").addEventListener("click",function(){
  mirrorOn=!mirrorOn;
  document.getElementById("chromeTab").textContent=mirrorOn?"Kelik Browser":"Chrome tab";
  document.getElementById("mirrorWrap").style.display=mirrorOn?"flex":"none";
  document.getElementById("pageWrap").style.display=mirrorOn?"none":"flex";
  fetch("/api/extension/mirror-wanted",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({wanted:mirrorOn})}).catch(function(){});
  if(mirrorOn){title.textContent="Your Kelik tab in Chrome — live. Kelik has control; press Take control to click or type.";
    mirrorConnectWs();
    var tick=function(){if(!mirrorOn)return;
      fetch("/api/extension/mirror").then(function(r){return r.json()}).then(function(d){
        var msg=document.getElementById("mirrorMsg"),img=document.getElementById("mirrorImg");
        mirrorTabsRender(d&&d.tabs,d&&d.selectedId);
        mirrorMode=(d&&d.stats&&d.stats.mode)||mirrorMode;
        var streaming=d&&d.streaming&&d.stats&&!d.stale;
        if(streaming){msg.style.display="none";}
        else if(d&&d.frame&&d.frame.image&&!d.stale){img.src=d.frame.image;img.style.display="block";msg.style.display="none";
          document.getElementById("mirrorCanvas").style.display="none";
          var live=document.getElementById("mirrorLive");live.style.display="block";
          live.textContent="Still pictures ~2 fps"+(d.stats&&d.stats.reason?" — "+d.stats.reason:"");
          if(d.frame.title)title.textContent="Chrome (Kelik tab): "+d.frame.title;}
        else if(!document.getElementById("mirrorCanvas").width||document.getElementById("mirrorCanvas").style.display==="none"){
          msg.style.display="block";
          msg.firstChild.textContent=d&&d.connected===false?"Chrome extension is not connected yet. Tap Repair connection — one tap, then Allow in the extension popup if Chrome asks.":d&&d.paused?"Kelik is paused in Chrome. Tap Repair connection to resume.":"Connecting live stream to your Kelik tab in Chrome… if this stays, tap Repair connection.";}
      }).catch(function(){}).finally(function(){mirrorTimer=setTimeout(tick,1000)});};
    tick();
  } else {if(mirrorTimer)clearTimeout(mirrorTimer);
    if(mirrorWs){try{mirrorWs.close()}catch(e){}mirrorWs=null;}}
});
document.getElementById("mirrorRepair").addEventListener("click",function(){
  var msg=document.getElementById("mirrorMsg");msg.firstChild.textContent="Repairing… pairing again automatically.";
  fetch("/api/extension/repair",{method:"POST",headers:{"content-type":"application/json"},body:"{}"}).catch(function(){});
  fetch("/api/extension/mirror-wanted",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({wanted:true})}).catch(function(){});
});
function mirrorSendInput(input){
  if(!kelikStopped)return; // locked while Kelik has control
  fetch("/api/extension/mirror-input",{method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({input:input})}).catch(function(){});
}
(function(){
  var el=document.getElementById("mirror");var lastMove=0;
  function frac(e){var c=document.getElementById("mirrorCanvas");
    var r=(c.style.display!=="none"?c:document.getElementById("mirrorImg")).getBoundingClientRect();
    // object-fit:contain letterbox correction
    var scale=Math.min(r.width/(c.width||r.width),r.height/(c.height||r.height));
    var w=(c.width||r.width)*scale,h=(c.height||r.height)*scale;
    var ox=r.left+(r.width-w)/2,oy=r.top+(r.height-h)/2;
    return {x:Math.min(1,Math.max(0,(e.clientX-ox)/w)),y:Math.min(1,Math.max(0,(e.clientY-oy)/h))};}
  el.addEventListener("mousemove",function(e){var now=Date.now();
    if(now-lastMove<50)return;lastMove=now;var f=frac(e);
    mirrorSendInput({kind:"move",x:f.x,y:f.y});});
  el.addEventListener("mousedown",function(e){el.focus();var f=frac(e);
    mirrorSendInput({kind:"down",x:f.x,y:f.y});});
  el.addEventListener("mouseup",function(e){var f=frac(e);
    mirrorSendInput({kind:"up",x:f.x,y:f.y});});
  el.addEventListener("wheel",function(e){if(!kelikStopped)return;e.preventDefault();
    var f=frac(e);mirrorSendInput({kind:"wheel",x:f.x,y:f.y,deltaX:e.deltaX,deltaY:e.deltaY});},{passive:false});
  el.addEventListener("keydown",function(e){if(!kelikStopped)return;e.preventDefault();
    if(e.key&&e.key.length===1&&!e.ctrlKey&&!e.metaKey)mirrorSendInput({kind:"text",text:e.key});
    else mirrorSendInput({kind:"key",key:e.key,code:e.code,keyCode:e.keyCode});});
})();
setControlUi(false);
window.__kelikCursorGlide=function(x,y,label){
  if(kelikStopped)return false;
  var c=document.getElementById("kelikCursor");
  c.style.display="block";
  document.getElementById("kelikCursorLabel").textContent=label||"Kelik";
  requestAnimationFrame(function(){c.style.left=x+"px";c.style.top=y+"px";});
  return true;
};
</script>
</body>
</html>`;
}
//# sourceMappingURL=browser-page.js.map