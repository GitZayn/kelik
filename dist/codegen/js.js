/**
 * JavaScript generation.
 *
 * The runtime is emitted ONLY when at least one BUTTON carries an
 * ACTION — a page with no actions ships zero JavaScript. The runtime
 * is a fixed, minified string: it contains no eval/Function and no
 * user-supplied code (SCRIPT blocks are ignored in v1.0).
 */
import { walkBody } from "../ast.js";
import { buildDataRuntime, dataConfigFromAst } from "../data/runtime.js";
import { buildSupabaseRuntime } from "../data/supabase/runtime.js";
import { buildSqlRuntime } from "../data/sql/runtime.js";
import { FORM_RUNTIME_JS, FORM_RUNTIME_ROUTED_JS, pageHasRoutedForms } from "../forms.js";
import { interactionInventory } from "../interactions/model.js";
import { buildInteractionsRuntime } from "../interactions/runtime.js";
import { effectsInventory } from "../effects/model.js";
import { buildEffectsRuntime } from "../effects/runtime.js";
import { collectBindings } from "../live/model.js";
import { buildLiveRuntime } from "../live/runtime.js";
import { extractDataSchema } from "../data/schema.js";
import { PLAYGROUND_SHARE_JS } from "./playground-share.js";
import { SHOP_RUNTIME_JS } from "../shop.js";
function hasAction(props) {
    return props.some((p) => p.name.toUpperCase() === "ACTION" &&
        typeof p.value === "string" &&
        p.value.trim() !== "");
}
const RUNTIME_JS = "document.addEventListener('click',function(e){var t=e.target;var el=t&&t.closest?t.closest('[data-kelik-action]'):null;if(!el)return;if(el.getAttribute('data-kelik-action')==='OPEN_CONTACT'){var f=document.querySelector('.kelik-form');if(f){f.scrollIntoView({behavior:'smooth'});var i=f.querySelector('input:not([type=\"hidden\"]):not(.kelik-honey)');if(i)i.focus()}else{location.assign('mailto:info@zee-developers.co.uk')}}});";
/**
 * Carousel runtime (spec 3.0): arrows scroll the snap track by one
 * page, dots jump to a slide and track the scroll position, and the
 * carousel auto-advances every 5s, pausing while hovered or while
 * focus is inside it. Emitted only when the page has a CAROUSEL.
 */
const CAROUSEL_JS = "document.querySelectorAll('[data-car]').forEach(function(car){var track=car.querySelector('.car-track');var slides=track.children;var dots=car.querySelectorAll('.car-dot');var paused=false;function page(){return track.clientWidth}function go(i){var s=slides[Math.max(0,Math.min(i,slides.length-1))];if(s)track.scrollTo({left:s.offsetLeft-track.offsetLeft,behavior:'smooth'})}function current(){var best=0,bd=1e9;for(var i=0;i<slides.length;i++){var d=Math.abs(slides[i].offsetLeft-track.offsetLeft-track.scrollLeft);if(d<bd){bd=d;best=i}}return best}function sync(){var c=current();dots.forEach(function(d,i){d.classList.toggle('active',i===c)})}car.querySelector('.car-prev').addEventListener('click',function(){track.scrollBy({left:-page(),behavior:'smooth'})});car.querySelector('.car-next').addEventListener('click',function(){track.scrollBy({left:page(),behavior:'smooth'})});dots.forEach(function(d){d.addEventListener('click',function(){go(parseInt(d.getAttribute('data-i'),10)||0)})});track.addEventListener('scroll',function(){sync()},{passive:true});car.addEventListener('pointerenter',function(){paused=true});car.addEventListener('pointerleave',function(){paused=false});car.addEventListener('focusin',function(){paused=true});car.addEventListener('focusout',function(){paused=false});car.addEventListener('keydown',function(e){if(e.key==='ArrowRight'){e.preventDefault();track.scrollBy({left:page(),behavior:'smooth'})}else if(e.key==='ArrowLeft'){e.preventDefault();track.scrollBy({left:-page(),behavior:'smooth'})}});setInterval(function(){if(paused||slides.length<2)return;var c=current();if(track.scrollLeft+track.clientWidth>=track.scrollWidth-4){go(0)}else{go(c+1)}},5000)});";
/**
 * PLAYGROUND runtime (spec 3.9, share links 3.10): wires each
 * [data-kelik-playground] to the real compiler bundle
 * (window.Kelik.compile, loaded from the COMPILER URL). Edits
 * recompile after a short debounce; the preview iframe shows
 * the genuine compiled document, diagnostics render with their
 * machine fixes, and the status line reports the real output
 * size and proof state. No canned output anywhere.
 *
 * Share links (3.10): the Share button encodes the editor
 * source into the URL hash (deflate + base64url, raw fallback;
 * see playground-share.ts) and copies the link. Opening a link
 * whose hash carries a share payload loads that source into
 * the first playground on the page; an invalid hash is ignored
 * and the default preset loads.
 */
const PLAYGROUND_JS = "document.querySelectorAll('[data-kelik-playground]').forEach(function(pg,pgIndex){" +
    PLAYGROUND_SHARE_JS +
    "var src=pg.querySelector('.k-pg-src');var out=pg.querySelector('.k-pg-out');var status=pg.querySelector('.k-pg-status');var diags=pg.querySelector('.k-pg-diags');var target=pg.querySelector('.k-pg-target');var shareBtn=pg.querySelector('.k-pg-share');var presets=[];try{presets=JSON.parse(pg.querySelector('.k-pg-data').textContent)}catch(e){}var timer=null;function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}function run(){var K=window.Kelik;if(!K||!K.compile){status.textContent='Compiler bundle did not load — check the COMPILER URL.';return}var t0=performance.now();var r;try{r=K.compile(src.value,{target:target.value})}catch(e){status.textContent='Compiler error: '+e.message;return}var ms=Math.max(1,Math.round(performance.now()-t0));var errs=(r.diagnostics||[]).filter(function(d){return d.severity==='error'});var warns=(r.diagnostics||[]).filter(function(d){return d.severity==='warning'});if(r.html){out.srcdoc=r.html;var p=r.proof;status.textContent='Compiled in '+ms+'ms · '+r.bytes.toLocaleString('en-GB')+' bytes'+(p?' · proof '+(p.mirrorOk?'PASS':'check mirror')+' · gzip '+p.gzip.toLocaleString('en-GB')+' B (measured in-browser)':'')}else{status.textContent='Not compiled — '+errs.length+' error(s) to fix.'}var html='';(r.diagnostics||[]).forEach(function(d){html+='<div class=\"k-pg-diag '+(d.severity==='error'?'err':'warn')+'\"><b>'+esc(d.code)+'</b> '+esc(d.message)+(d.fix&&d.fix.description?' <span class=\"k-pg-fix\">Fix: '+esc(d.fix.description)+'</span>':'')+'</div>'});diags.innerHTML=html||'<div class=\"k-pg-diag ok\">No diagnostics — clean compile.</div>'}function queue(){clearTimeout(timer);timer=setTimeout(run,250)}src.addEventListener('input',queue);target.addEventListener('change',run);function clearHash(){try{history.replaceState(null,'',location.pathname+location.search)}catch(e){}}pg.querySelectorAll('[data-pg-preset]').forEach(function(b){b.addEventListener('click',function(){var i=parseInt(b.getAttribute('data-pg-preset'),10)||0;pg.querySelectorAll('[data-pg-preset]').forEach(function(x){x.setAttribute('aria-pressed','false')});b.setAttribute('aria-pressed','true');if(presets[i]){src.value=presets[i].code;clearHash();run()}})});pg.querySelector('.k-pg-download').addEventListener('click',function(){var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([src.value],{type:'text/plain'}));a.download='page.kelik';a.click();setTimeout(function(){URL.revokeObjectURL(a.href)},2000)});function copyLink(url){function fallback(){var ta=document.createElement('textarea');ta.value=url;ta.setAttribute('readonly','');ta.style.position='absolute';ta.style.left='-9999px';document.body.appendChild(ta);ta.select();var ok=false;try{ok=document.execCommand('copy')}catch(e){}document.body.removeChild(ta);status.textContent=ok?'Share link copied — anyone opening it sees this exact source.':'Copy this share link: '+url}if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(url).then(function(){status.textContent='Share link copied — anyone opening it sees this exact source.'},fallback)}else{fallback()}}if(shareBtn){shareBtn.addEventListener('click',function(){kpgEncode(src.value).then(function(payload){var url=location.href.split('#')[0]+'#'+payload;try{history.replaceState(null,'',url)}catch(e){}copyLink(url)},function(){status.textContent='Could not build a share link for this source.'})})}function start(){if(window.Kelik&&window.Kelik.compile){run()}else{var tries=0;var iv=setInterval(function(){tries++;if(window.Kelik&&window.Kelik.compile){clearInterval(iv);run()}else if(tries>40){clearInterval(iv);run()}},150)}}if(pgIndex===0&&location.hash){kpgDecode(location.hash).then(function(shared){if(shared){src.value=shared;pg.querySelectorAll('[data-pg-preset]').forEach(function(x){x.setAttribute('aria-pressed','false')})}start()},function(){start()})}else{start()}});";
export function generateJs(ast) {
    const children = ast.page?.body?.children ?? [];
    let needsRuntime = false;
    let needsCarousel = false;
    let needsForm = false;
    let needsPlayground = false;
    let needsShop = false;
    walkBody(children, (node) => {
        if (node.kind === "Button" && hasAction(node.props)) {
            needsRuntime = true;
        }
        if (node.kind === "Container" && node.tag === "CAROUSEL") {
            needsCarousel = true;
        }
        if (node.kind === "Form") {
            needsForm = true;
        }
        if (node.kind === "Playground") {
            needsPlayground = true;
        }
        if (node.kind === "Shop") {
            needsShop = true;
        }
    });
    // Kelik Data (spec 3.3/3.7): runtimes are fixed strings; all
    // per-page schema arrives via the embedded JSON config. Each
    // backend's runtime ships only when the page uses that backend.
    const dataConfig = ast.page ? dataConfigFromAst(ast.page) : null;
    const needsGithubData = (dataConfig?.tables ?? []).some((t) => (t.backend ?? "github") === "github");
    const needsSupabaseData = (dataConfig?.tables ?? []).some((t) => t.backend === "supabase") ||
        (dataConfig?.payments.length ?? 0) > 0;
    const needsSqlData = (dataConfig?.tables ?? []).some((t) => t.backend === "mysql" || t.backend === "postgres");
    // Safe Interactions (spec 3.6): feature-gated runtime parts.
    const interactionsJs = buildInteractionsRuntime(interactionInventory(ast));
    // Effects (spec 3.11): particles/parallax runtime, only when used.
    const effectsJs = buildEffectsRuntime(effectsInventory(ast));
    // Live-Data (spec 3.12): snapshot-refresh runtime, only when a
    // live BIND exists. Gating needs no project config — the read
    // URLs ride the embedded live config.
    const liveJs = ast.page
        ? buildLiveRuntime(collectBindings(ast.page, extractDataSchema(ast.page)))
        : "";
    return ((needsRuntime ? RUNTIME_JS : "") +
        (needsForm ? (pageHasRoutedForms(ast) ? FORM_RUNTIME_ROUTED_JS : FORM_RUNTIME_JS) : "") +
        (needsCarousel ? CAROUSEL_JS : "") +
        (needsGithubData ? buildDataRuntime() : "") +
        (needsSupabaseData ? buildSupabaseRuntime() : "") +
        (needsSqlData ? buildSqlRuntime() : "") +
        (needsPlayground ? PLAYGROUND_JS : "") +
        (needsShop ? SHOP_RUNTIME_JS : "") +
        interactionsJs +
        effectsJs +
        liveJs);
}
//# sourceMappingURL=js.js.map