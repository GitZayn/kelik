/**
 * Safe Interactions runtime for the HTML target (spec 3.7).
 *
 * A fixed compiler-owned script: it interprets the declarative
 * data attributes the HTML generator emits (data-kelik-onclick,
 * data-kelik-tabs, data-kelik-acc, dialog[data-kelik-modal],
 * [data-reveal], [data-countdown], [data-hours], [data-showif]).
 * It contains no eval/Function and never executes author strings —
 * COPY text and labels are only ever assigned via textContent or
 * the clipboard API. Parts are feature-gated: a page with only a
 * countdown ships only the countdown code.
 *
 * Accessibility contract: toggles keep aria-expanded in sync on
 * every controller; tabs implement the WAI-ARIA tabs pattern
 * (roving tabindex, Arrow/Home/End keys); accordion headers are
 * buttons with aria-expanded/aria-controls; modals use the native
 * <dialog> (Esc/backdrop close, focus returns to the opener);
 * reveal animations are disabled under prefers-reduced-motion and
 * content is visible when JavaScript is absent (the k-js class
 * gates the hidden initial state).
 */
const PRELUDE = "document.documentElement.classList.add('k-js');" +
    "function kq(s,r){return (r||document).querySelector(s)}" +
    "function kqa(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}" +
    "function kReduced(){return window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches}" +
    "function kPad(n){return (n<10?'0':'')+n}";
const TOGGLE_JS = "function kSetExpanded(id,open){kqa('[data-kelik-onclick]').forEach(function(b){var a=b.getAttribute('data-kelik-onclick')||'';var c=a.indexOf(':');if(c<0)return;var v=a.slice(0,c),t=a.slice(c+1);if(t===id&&(v==='TOGGLE'||v==='SHOW'||v==='HIDE'))b.setAttribute('aria-expanded',open?'true':'false')})}" +
    "function kToggle(id,mode){var el=document.getElementById(id);if(!el)return;var open=mode==='SHOW'?true:mode==='HIDE'?false:el.hasAttribute('hidden');if(open)el.removeAttribute('hidden');else el.setAttribute('hidden','');kSetExpanded(id,open)}";
const MODAL_JS = "var kLastFocus=null;" +
    "function kOpenModal(id,opener){var d=document.getElementById(id);if(!d)return;kLastFocus=opener||document.activeElement;if(typeof d.showModal==='function'){if(!d.open)d.showModal()}else{d.setAttribute('open','');d.classList.add('k-dialog-fallback');var f=d.querySelector('button,[href],input,select,textarea');if(f)f.focus()}}" +
    "function kCloseModal(id){var d=document.getElementById(id);if(!d)return;if(typeof d.close==='function'&&d.open)d.close();else{d.removeAttribute('open');d.classList.remove('k-dialog-fallback')}if(kLastFocus&&kLastFocus.focus)kLastFocus.focus()}" +
    "kqa('dialog[data-kelik-modal]').forEach(function(d){d.addEventListener('click',function(e){if(e.target===d)kCloseModal(d.id)});d.addEventListener('close',function(){if(kLastFocus&&kLastFocus.focus)kLastFocus.focus()})});";
const COPY_SHARE_JS = "var kLive=null;function kAnnounce(msg){if(!kLive){kLive=document.createElement('p');kLive.className='k-sr';kLive.setAttribute('role','status');kLive.setAttribute('aria-live','polite');document.body.appendChild(kLive)}kLive.textContent=msg}" +
    "function kCopy(text,btn){function done(){kAnnounce('Copied');if(btn){var old=btn.textContent;btn.textContent='Copied';setTimeout(function(){btn.textContent=old},1600)}}if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(text).then(done,function(){kCopyFallback(text);done()})}else{kCopyFallback(text);done()}}" +
    "function kCopyFallback(text){var ta=document.createElement('textarea');ta.value=text;ta.setAttribute('readonly','');ta.style.position='absolute';ta.style.left='-9999px';document.body.appendChild(ta);ta.select();try{document.execCommand('copy')}catch(e){}document.body.removeChild(ta)}" +
    "function kShare(title,btn){var data={title:title||document.title,url:location.href};if(navigator.share){navigator.share(data).catch(function(){})}else kCopy(location.href,btn)}";
const CLICK_JS = "document.addEventListener('click',function(e){var t=e.target;var el=t&&t.closest?t.closest('[data-kelik-onclick]'):null;if(!el)return;var a=el.getAttribute('data-kelik-onclick')||'';var c=a.indexOf(':');var v=c<0?a:a.slice(0,c);var arg=c<0?'':a.slice(c+1);" +
    "if(v==='TOGGLE'||v==='SHOW'||v==='HIDE')kToggle(arg,v);" +
    "else if(v==='OPEN')kOpenModal(arg,el);" +
    "else if(v==='CLOSE')kCloseModal(arg);" +
    "else if(v==='COPY')kCopy(arg,el);" +
    "else if(v==='SHARE')kShare(arg,el)});";
const TABS_JS = "kqa('[data-kelik-tabs]').forEach(function(root){var tabs=kqa('[role=\"tab\"]',root);var panels=kqa('[role=\"tabpanel\"]',root);" +
    "function select(i,focus){tabs.forEach(function(t,j){var on=j===i;t.setAttribute('aria-selected',on?'true':'false');t.tabIndex=on?0:-1;if(panels[j]){if(on)panels[j].removeAttribute('hidden');else panels[j].setAttribute('hidden','')}});if(focus&&tabs[i])tabs[i].focus()}" +
    "tabs.forEach(function(t,i){t.addEventListener('click',function(){select(i,false)});t.addEventListener('keydown',function(e){var n=tabs.length;if(e.key==='ArrowRight'){e.preventDefault();select((i+1)%n,true)}else if(e.key==='ArrowLeft'){e.preventDefault();select((i-1+n)%n,true)}else if(e.key==='Home'){e.preventDefault();select(0,true)}else if(e.key==='End'){e.preventDefault();select(n-1,true)}})});" +
    "var start=0;tabs.forEach(function(t,i){if(t.getAttribute('aria-selected')==='true')start=i});select(start,false)});";
const ACCORDION_JS = "kqa('[data-kelik-acc]').forEach(function(root){var multi=root.getAttribute('data-multi')==='1';var heads=kqa('[data-kelik-acc-head]',root);" +
    "heads.forEach(function(h){h.addEventListener('click',function(){var panel=document.getElementById(h.getAttribute('aria-controls')||'');if(!panel)return;var open=h.getAttribute('aria-expanded')==='true';" +
    "if(!multi&&!open){heads.forEach(function(o){if(o!==h){o.setAttribute('aria-expanded','false');var p=document.getElementById(o.getAttribute('aria-controls')||'');if(p)p.setAttribute('hidden','')}})}" +
    "h.setAttribute('aria-expanded',open?'false':'true');if(open)panel.setAttribute('hidden','');else panel.removeAttribute('hidden')})})});";
const REVEAL_JS = "var kRevealEls=kqa('[data-reveal]');if(kReduced()||!('IntersectionObserver' in window)){kRevealEls.forEach(function(el){el.classList.add('k-in')})}else{var kIO=new IntersectionObserver(function(entries){entries.forEach(function(en){if(en.isIntersecting){en.target.classList.add('k-in');kIO.unobserve(en.target)}})},{threshold:0.12});kRevealEls.forEach(function(el){kIO.observe(el)})}";
const COUNTDOWN_JS = "function kTickCountdown(){kqa('[data-countdown]').forEach(function(el){var target=el.getAttribute('data-countdown')||'';var ms=Date.parse(target.replace(' ','T'));if(isNaN(ms))return;var diff=ms-Date.now();var label=el.getAttribute('data-label')||'';var done=el.getAttribute('data-done')||'Countdown finished';" +
    "if(diff<=0){el.textContent=(label?label+' ':'')+done;el.setAttribute('aria-label',done);return}" +
    "var s=Math.floor(diff/1000);var d=Math.floor(s/86400);var h=Math.floor((s%86400)/3600);var m=Math.floor((s%3600)/60);var sec=s%60;" +
    "var txt=(d>0?d+'d ':'')+kPad(h)+'h '+kPad(m)+'m '+kPad(sec)+'s';" +
    "el.textContent=(label?label+' ':'')+txt;" +
    "var aria=[];if(d>0)aria.push(d+(d===1?' day':' days'));if(h>0)aria.push(h+(h===1?' hour':' hours'));aria.push(m+(m===1?' minute':' minutes'));el.setAttribute('aria-label',aria.join(', ')+' remaining')})}" +
    "kTickCountdown();setInterval(kTickCountdown,1000);";
const HOURS_JS = "function kParseHours(raw){var week=[[],[],[],[],[],[],[]];var days={su:0,mo:1,tu:2,we:3,th:4,fr:5,sa:6};var segs=raw.split(';');for(var i=0;i<segs.length;i++){var seg=segs[i].trim();if(!seg)continue;var m=/^([A-Za-z,-]+)\\s+(.+)$/.exec(seg);if(!m)return null;var ds=[];var parts=m[1].split(',');for(var j=0;j<parts.length;j++){var p=parts[j].trim().toLowerCase();var r=/^([a-z]{2})-([a-z]{2})$/.exec(p);if(r){var f=days[r[1]],t=days[r[2]];if(f===undefined||t===undefined)return null;var d=f;for(var k=0;k<7;k++){ds.push(d);if(d===t)break;d=(d+1)%7}}else{if(days[p]===undefined)return null;ds.push(days[p])}}var rest=m[2].trim();if(/^closed$/i.test(rest))continue;var ranges=rest.split(',');for(var q=0;q<ranges.length;q++){var rm=/(\\d{1,2}):(\\d{2})-(\\d{1,2}):(\\d{2})/.exec(ranges[q].trim());if(!rm)return null;var open=Number(rm[1])*60+Number(rm[2]);var close=Number(rm[3])*60+Number(rm[4]);if(close<=open)close+=1440;for(var x=0;x<ds.length;x++)week[ds[x]].push([open,close])}}for(var y=0;y<7;y++)week[y].sort(function(a,b){return a[0]-b[0]});return week}" +
    "function kMinLabel(mins){var m=((mins%1440)+1440)%1440;return kPad(Math.floor(m/60))+':'+kPad(m%60)}" +
    "function kTickHours(){kqa('[data-hours]').forEach(function(el){var raw=el.getAttribute('data-hours')||'';var week=kParseHours(raw);if(!week)return;var now=new Date();var day=now.getDay();var mins=now.getHours()*60+now.getMinutes();var open=false,closes='',next='';" +
    "var yest=week[(day+6)%7];for(var i=0;i<yest.length;i++){if(yest[i][1]>1440&&mins<yest[i][1]-1440){open=true;closes=kMinLabel(yest[i][1])}}" +
    "if(!open){var today=week[day];for(var j=0;j<today.length;j++){if(mins>=today[j][0]&&mins<today[j][1]){open=true;closes=kMinLabel(today[j][1])}}}" +
    "if(!open){var names=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];outer:for(var ahead=0;ahead<8;ahead++){var d=(day+ahead)%7;for(var q=0;q<week[d].length;q++){if(ahead*1440+week[d][q][0]-mins>0){next=(ahead===0?'today':ahead===1?'tomorrow':names[d])+' '+kMinLabel(week[d][q][0]);break outer}}}}" +
    "var tpl=open?(el.getAttribute('data-open')||'Open now'):(el.getAttribute('data-closed')||'Closed');" +
    "el.textContent=tpl.replace(/\\{next\\}/g,next).replace(/\\{closes\\}/g,closes).replace(/\\{hours\\}/g,raw).replace(/\\s+/g,' ').trim();" +
    "el.classList.toggle('k-open',open);el.classList.toggle('k-closed',!open)})}" +
    "kTickHours();setInterval(kTickHours,60000);";
const SHOWIF_JS = "function kShowIfValue(form,slug){var els=kqa('[data-kelik-field]',form);for(var i=0;i<els.length;i++){if(els[i].getAttribute('data-kelik-field')===slug){var el=els[i];if(el.type==='checkbox')return el.checked?'true':'';return el.value||''}}return ''}" +
    "function kShowIfMatch(cond,val){var v=(val||'').trim();if(cond.op==='EQUALS')return v.toLowerCase()===cond.value.trim().toLowerCase();if(cond.op==='NOTEQUALS')return v.toLowerCase()!==cond.value.trim().toLowerCase();if(cond.op==='EMPTY')return v==='';return v!==''}" +
    "function kApplyShowIf(form){kqa('[data-showif]',form).forEach(function(el){var cond;try{cond=JSON.parse(el.getAttribute('data-showif')||'{}')}catch(e){return}var show=kShowIfMatch(cond,kShowIfValue(form,cond.field));if(show)el.removeAttribute('hidden');else el.setAttribute('hidden','');kqa('input,select,textarea',el).forEach(function(f){f.disabled=!show});if(el.matches&&el.matches('input,select,textarea'))el.disabled=!show})}" +
    "kqa('form').forEach(function(form){if(!kq('[data-showif]',form))return;kApplyShowIf(form);form.addEventListener('input',function(){kApplyShowIf(form)});form.addEventListener('change',function(){kApplyShowIf(form)})});";
/**
 * Build the HTML interactions runtime with only the parts the
 * page's inventory needs. Returns "" when the page has no
 * interactions (plain pages ship zero interaction JS).
 */
export function buildInteractionsRuntime(inv) {
    const needsClick = inv.clicks.length > 0;
    if (!needsClick &&
        !inv.hasTabs &&
        !inv.hasAccordion &&
        !inv.hasReveal &&
        !inv.hasCountdown &&
        !inv.hasOpenHours &&
        !inv.hasShowIf) {
        return "";
    }
    let js = PRELUDE;
    if (inv.hasToggle || inv.hasModal)
        js += TOGGLE_JS;
    if (inv.hasModal)
        js += MODAL_JS;
    if (inv.hasCopy || inv.hasShare)
        js += COPY_SHARE_JS;
    if (needsClick)
        js += CLICK_JS;
    if (inv.hasTabs)
        js += TABS_JS;
    if (inv.hasAccordion)
        js += ACCORDION_JS;
    if (inv.hasReveal)
        js += REVEAL_JS;
    if (inv.hasCountdown)
        js += COUNTDOWN_JS;
    if (inv.hasOpenHours)
        js += HOURS_JS;
    if (inv.hasShowIf)
        js += SHOWIF_JS;
    return js;
}
/**
 * Accessibility baseline CSS (spec 3.7), shipped on every HTML
 * page: skip-to-content link, visible focus ring, and the
 * screen-reader-only helper the copy feedback uses.
 */
export const BASE_A11Y_CSS = [
    "html{-webkit-tap-highlight-color:transparent}",
    // Pointer/touch activation shows no outline (Zain, 2026-12-10);
    // keyboard focus keeps the :focus-visible ring below (WCAG 2.4.7).
    ":focus:not(:focus-visible){outline:none}",
    ".k-skip{position:absolute;left:-9999px;top:0;background:#111;color:#fff;padding:10px 16px;z-index:200;border-radius:0 0 8px 0}",
    ".k-skip:focus{left:0}",
    ":focus-visible{outline:3px solid #1B5FD9;outline-offset:2px}",
    ".k-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}",
].join("");
/**
 * Interaction CSS (spec 3.7): tabs, accordion, dialog, reveal,
 * skip link, focus-visible and screen-reader-only helpers.
 * Reveal initial states apply only under .k-js (added by the
 * runtime), so no-JS visitors always see content; reduced-motion
 * disables the animation entirely.
 */
export const INTERACTIONS_CSS = [
    "[data-kelik-tabs] .k-tablist{display:flex;gap:4px;flex-wrap:wrap;border-bottom:2px solid rgba(127,127,127,0.35)}",
    "[data-kelik-tabs] [role=tab]{background:none;border:0;border-bottom:3px solid transparent;padding:10px 16px;font:inherit;cursor:pointer;color:inherit;min-height:44px}",
    "[data-kelik-tabs] [role=tab][aria-selected=true]{border-bottom-color:#1B5FD9;font-weight:700}",
    "[data-kelik-tabs] [role=tabpanel]{padding:16px 4px}",
    "[data-kelik-acc] .k-acc-item{border-bottom:1px solid rgba(127,127,127,0.35)}",
    "[data-kelik-acc] [data-kelik-acc-head]{display:flex;justify-content:space-between;align-items:center;width:100%;background:none;border:0;padding:14px 4px;font:inherit;font-weight:700;cursor:pointer;color:inherit;text-align:left;min-height:44px}",
    "[data-kelik-acc] [data-kelik-acc-head]::after{content:'+';font-weight:700;margin-left:12px}",
    "[data-kelik-acc] [data-kelik-acc-head][aria-expanded=true]::after{content:'−'}",
    "[data-kelik-acc] .k-acc-panel{padding:4px 4px 16px}",
    "dialog[data-kelik-modal]{border:0;border-radius:16px;padding:24px;max-width:min(560px,92vw);width:100%;box-shadow:0 24px 64px rgba(0,0,0,0.35)}",
    "dialog[data-kelik-modal]::backdrop{background:rgba(0,0,0,0.5)}",
    "dialog[data-kelik-modal].k-dialog-fallback{position:fixed;inset:0;margin:auto;height:fit-content;z-index:300}",
    ".k-modal-close{margin-top:16px}",
    ".k-js [data-reveal]{opacity:0;transition:opacity .6s ease,transform .6s ease}",
    ".k-js [data-reveal=slide]{transform:translateY(24px)}",
    ".k-js [data-reveal=zoom]{transform:scale(.96)}",
    ".k-js [data-reveal].k-in{opacity:1;transform:none}",
    "[data-countdown]{font-variant-numeric:tabular-nums}",
    ".k-hours-badge{display:inline-block;padding:6px 12px;border-radius:999px;font-weight:700}",
    ".k-hours-badge.k-open{background:#e6f4ea;color:#137333}",
    ".k-hours-badge.k-closed{background:#fce8e6;color:#a50e0e}",
    "@media (prefers-reduced-motion: reduce){.k-js [data-reveal]{opacity:1;transform:none;transition:none}}",
].join("");
//# sourceMappingURL=runtime.js.map