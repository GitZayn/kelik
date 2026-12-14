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
/** Turn typed/spoken text into a URL: site, or a web search. */
export function normalizeBrowserUrl(input) {
    const text = String(input ?? "").trim();
    if (!text)
        return "https://www.google.com";
    if (/^https?:\/\//i.test(text))
        return text;
    if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(text) && !text.includes(" ")) {
        return `https://${text}`;
    }
    return `https://www.google.com/search?q=${encodeURIComponent(text)}`;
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
  *{box-sizing:border-box} body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#0b1220;color:#eef2f7;height:100vh;display:flex;flex-direction:column}
  #bar{display:flex;gap:8px;align-items:center;padding:10px 12px;background:#16213a;border-bottom:1px solid #2b3d5f;flex-wrap:wrap}
  #bar button{padding:9px 13px;border-radius:10px;border:1px solid #2b3d5f;background:#24365a;color:#eef2f7;font-weight:600;cursor:pointer}
  #bar button:disabled{opacity:.45;cursor:default}
  #addr{flex:1;min-width:180px;padding:10px 12px;border-radius:10px;border:1px solid #2b3d5f;background:#111c31;color:#eef2f7;font-size:15px}
  #brand{font-weight:800;color:#7ee2b8;white-space:nowrap}
  #title{padding:6px 12px;color:#9fb0c3;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  webview{flex:1;width:100%;background:#fff}
  #note{padding:6px 12px;color:#9fb0c3;font-size:12px;background:#111c31}
</style>
</head>
<body>
<div id="dragHandle" title="Drag to resize" style="position:fixed;left:0;top:0;width:8px;height:100vh;cursor:ew-resize;background:#2b3d5f;z-index:10000"></div>
<div id="bar" style="margin-left:8px">
  <span id="brand">Kelik Browser${version ? ` ${version}` : ""}</span>
  <button id="back" type="button" aria-label="Back">←</button>
  <button id="fwd" type="button" aria-label="Forward">→</button>
  <button id="reload" type="button">Reload</button>
  <input id="addr" type="text" autocomplete="off" spellcheck="false" placeholder="Type a website or search, then Enter">
  <button id="go" type="button">Go</button>
  <button id="stopKelik" type="button" style="background:#5a2430">Stop Kelik</button>
  <button id="closePanel" type="button" aria-label="Close browser panel">✕ Close</button>
</div>
<div id="title">Loading…</div>
<webview id="page" src="${start.replace(/"/g, "&quot;")}" partition="persist:kelik-browser" allowpopups></webview>
<div id="kelikCursor" style="position:fixed;left:0;top:0;width:22px;height:22px;pointer-events:none;z-index:9999;display:none;transition:left .55s ease,top .55s ease"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 2 L20 12 L12 13 L9 21 Z" fill="#04aa6d" stroke="#fff" stroke-width="1.5"/></svg><span id="kelikCursorLabel" style="position:absolute;left:18px;top:14px;background:#04aa6d;color:#fff;font-size:12px;font-weight:700;padding:2px 8px;border-radius:8px;white-space:nowrap"></span></div>
<div id="note">Kelik has its own cursor inside Kelik Browser — it glides to what Kelik is about to click, without moving your real mouse. Press Stop Kelik any time. Side panel — drag its left edge to resize, ✕ Close hides it. Tabs are next. Kelik never stores passwords; login is always yours. Change where websites open in Settings → Browser.</div>
<script>
var page=document.getElementById("page"),addr=document.getElementById("addr"),title=document.getElementById("title");
function norm(t){t=String(t||"").trim();if(!t)return "https://www.google.com";
  if(/^https?:\\/\\//i.test(t))return t;
  if(/^[\\w-]+(\\.[\\w-]+)+(\\/\\S*)?$/.test(t)&&t.indexOf(" ")===-1)return "https://"+t;
  return "https://www.google.com/search?q="+encodeURIComponent(t);}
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
document.getElementById("stopKelik").addEventListener("click",function(){
  kelikStopped=true;
  document.getElementById("kelikCursor").style.display="none";
  title.textContent="Kelik stopped. Your mouse and browser are yours.";
  try{page.executeJavaScript("window.__kelikStop=true;var c=document.getElementById('kelik-cursor');if(c)c.remove();")}catch(e){}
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