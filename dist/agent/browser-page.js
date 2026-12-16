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
<div id="mirror" style="display:none;flex:1;overflow:auto;background:#fff6ea;position:relative"><img id="mirrorImg" alt="Your Chrome tab, live" style="width:100%;display:none;cursor:pointer"><div id="mirrorMsg" style="color:#17352b;padding:18px;font-size:15px;line-height:1.5">Connecting to your Kelik tab in Chrome…<br><button id="mirrorRepair" type="button" style="margin-top:12px;padding:10px 18px;border-radius:999px;border:0;background:#ff7a59;color:#fff;font-weight:700;cursor:pointer">Repair connection</button></div></div>
<webview id="page" src="${start.replace(/"/g, "&quot;")}" partition="persist:kelik-browser" allowpopups></webview>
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
var mirrorOn=false,mirrorTimer=null;
document.getElementById("chromeTab").addEventListener("click",function(){
  mirrorOn=!mirrorOn;
  document.getElementById("chromeTab").textContent=mirrorOn?"Kelik Browser":"Chrome tab";
  document.getElementById("mirror").style.display=mirrorOn?"block":"none";
  page.style.display=mirrorOn?"none":"flex";
  fetch("/api/extension/mirror-wanted",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({wanted:mirrorOn})}).catch(function(){});
  if(mirrorOn){title.textContent="Your Chrome tab (live mirror) — click in the picture to click in Chrome. Video plays in Chrome itself.";
    var tick=function(){if(!mirrorOn)return;
      fetch("/api/extension/mirror").then(function(r){return r.json()}).then(function(d){
        var msg=document.getElementById("mirrorMsg"),img=document.getElementById("mirrorImg");
        if(d&&d.frame&&d.frame.image&&!d.stale){img.src=d.frame.image;img.style.display="block";msg.style.display="none";
          if(d.frame.title)title.textContent="Chrome (Kelik tab): "+d.frame.title;}
        else{img.style.display="none";msg.style.display="block";
          msg.firstChild.textContent=d&&d.connected===false?"Chrome extension is not connected yet. Tap Repair connection — one tap, then Allow in the extension popup if Chrome asks.":d&&d.paused?"Kelik is paused in Chrome. Tap Repair connection to resume.":"Waiting for the first picture from your Kelik tab in Chrome… if this stays, tap Repair connection.";}
      }).catch(function(){}).finally(function(){mirrorTimer=setTimeout(tick,900)});};
    tick();
  } else if(mirrorTimer)clearTimeout(mirrorTimer);
});
document.getElementById("mirrorRepair").addEventListener("click",function(){
  var msg=document.getElementById("mirrorMsg");msg.firstChild.textContent="Repairing… pairing again automatically.";
  fetch("/api/extension/repair",{method:"POST",headers:{"content-type":"application/json"},body:"{}"}).catch(function(){});
  fetch("/api/extension/mirror-wanted",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({wanted:true})}).catch(function(){});
});
document.getElementById("mirrorImg").addEventListener("click",function(e){
  var r=e.target.getBoundingClientRect();
  fetch("/api/extension/mirror-click",{method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height})}).catch(function(){});
});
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