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
 * gates the hidden initial state). Reveal is an enhancement, never
 * a gate: threshold 0 + rootMargin, a stuck-element check, an
 * absolute fallback timeout, beforeprint/focus/full-height-resize
 * instant reveals and print CSS all guarantee no section can stay
 * blank in a screenshot, in print, or if the observer never fires.
 */
const PRELUDE = "document.documentElement.classList.add('k-js');" +
    "function kq(s,r){return (r||document).querySelector(s)}" +
    "function kqa(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}" +
    "function kReduced(){return window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches}" +
    "function kPad(n){return (n<10?'0':'')+n}";
const TOGGLE_JS = "function kSetExpanded(id,open){kqa('[data-kelik-onclick]').forEach(function(b){var a=b.getAttribute('data-kelik-onclick')||'';var c=a.indexOf(':');if(c<0)return;var v=a.slice(0,c),t=a.slice(c+1);if(t===id&&(v==='TOGGLE'||v==='SHOW'||v==='HIDE'))b.setAttribute('aria-expanded',open?'true':'false')})}" +
    "function kToggle(id,mode){var el=document.getElementById(id);if(!el)return;var open=mode==='SHOW'?true:mode==='HIDE'?false:el.hasAttribute('hidden');if(open)el.removeAttribute('hidden');else el.setAttribute('hidden','');kSetExpanded(id,open)}";
const MODAL_JS = "var kLastFocus=null;" +
    "function kOpenModal(id,opener){var d=document.getElementById(id);if(!d)return;if(typeof kDisplayMatches===\"function\"&&!kDisplayMatches(d))return;kLastFocus=opener||document.activeElement;if(typeof d.showModal==='function'){if(!d.open)d.showModal()}else{d.setAttribute('open','');d.classList.add('k-dialog-fallback');var f=d.querySelector('button,[href],input,select,textarea');if(f)f.focus()}}" +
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
/**
 * Reveal runtime. The old threshold:0.12 could never fire for a
 * section taller than ~8x the viewport (12% of it is never on
 * screen at once), and nothing rescued content when the observer
 * simply never ran — full-page screenshots (viewport resized to
 * the whole document, capture before the .6s transition) and
 * print (no scroll at all) showed blank sections. Layers, in
 * order: threshold 0 with a rootMargin that starts the fade just
 * before entry; a 1s stuck check for elements already in/above
 * the viewport the observer missed; an absolute 3.5s fallback
 * that reveals everything left (animation is polish, visible
 * content is the contract — a section reached after that simply
 * appears without animating); instant (transition-free) reveal
 * on beforeprint, on keyboard focus landing inside a hidden
 * section, and on a resize that makes the whole document fit
 * the viewport (the full-page-screenshot shape), applied
 * synchronously in the resize handler so the first painted
 * frame after the resize is already opaque.
 */
const REVEAL_JS = "var kRevealEls=kqa('[data-reveal]'),kIO=null;" +
    "function kReveal(el,instant){if(el.classList.contains('k-in'))return;if(instant)el.classList.add('k-instant');el.classList.add('k-in');if(kIO)kIO.unobserve(el)}" +
    "function kRevealAll(instant){kRevealEls.forEach(function(el){kReveal(el,instant)});if(kIO)kIO.disconnect()}" +
    "if(kReduced()||!('IntersectionObserver' in window)){kRevealAll(true)}else{" +
    "kIO=new IntersectionObserver(function(entries){entries.forEach(function(en){if(en.isIntersecting)kReveal(en.target,false)})},{threshold:0,rootMargin:'0px 0px 12% 0px'});" +
    "kRevealEls.forEach(function(el){kIO.observe(el)});" +
    "setTimeout(function(){var vh=window.innerHeight||document.documentElement.clientHeight;kRevealEls.forEach(function(el){if(!el.classList.contains('k-in')&&el.getBoundingClientRect().top<vh*1.12)kReveal(el,false)})},1000);" +
    "setTimeout(function(){kRevealAll(false)},3500);" +
    "window.addEventListener('beforeprint',function(){kRevealAll(true)});" +
    "document.addEventListener('focusin',function(e){var el=e.target&&e.target.closest?e.target.closest('[data-reveal]'):null;if(el)kReveal(el,true)});" +
    "window.addEventListener('resize',function(){var pending=kRevealEls.some(function(el){return !el.classList.contains('k-in')});if(pending&&document.documentElement.scrollHeight<=(window.innerHeight||0)+2)kRevealAll(true)})" +
    "}";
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
const CARDKEY_JS = "document.addEventListener('keydown',function(e){if(e.key!=='Enter'&&e.key!==' ')return;var t=e.target;if(!t||!t.matches||!t.matches('[data-kelik-onclick][role=\"button\"]'))return;e.preventDefault();t.click()});";
const COUNTER_JS = "function kFmtNum(v,dec){return v.toLocaleString('en-GB',{minimumFractionDigits:dec,maximumFractionDigits:dec})}" +
    "function kRunCounter(el){var target=parseFloat(el.getAttribute('data-value')||'0');var dec=parseInt(el.getAttribute('data-decimals')||'0',10)||0;var pre=el.getAttribute('data-prefix')||'';var suf=el.getAttribute('data-suffix')||'';var dur=parseInt(el.getAttribute('data-duration')||'1600',10)||0;var num=el.querySelector('.k-counter-num');if(!num)return;if(kReduced()||dur<=0||!isFinite(target)){num.textContent=pre+kFmtNum(target,dec)+suf;return}var t0=null;function step(ts){if(t0===null)t0=ts;var p=Math.min(1,(ts-t0)/dur);var e=1-Math.pow(1-p,3);num.textContent=pre+kFmtNum(target*e,dec)+suf;if(p<1)requestAnimationFrame(step)}requestAnimationFrame(step)}" +
    "var kCounters=kqa('[data-kelik-counter]');if('IntersectionObserver' in window){var kCIO=new IntersectionObserver(function(entries){entries.forEach(function(en){if(en.isIntersecting){kRunCounter(en.target);kCIO.unobserve(en.target)}})},{threshold:0.3});kCounters.forEach(function(el){kCIO.observe(el)})}else{kCounters.forEach(kRunCounter)}";
const AUTOTABS_JS = "kqa('[data-kelik-tabs][data-auto]').forEach(function(root){if(kReduced())return;var ms=parseInt(root.getAttribute('data-auto')||'0',10);if(!ms||ms<2000)return;var tabs=kqa('[role=\"tab\"]',root);var bar=root.querySelector('.k-tab-progress span');var paused=false,timer=null,raf=null,t0=0;" +
    "function current(){var c=0;tabs.forEach(function(t,i){if(t.getAttribute('aria-selected')==='true')c=i});return c}" +
    "function stop(){if(timer)clearTimeout(timer);timer=null;if(raf)cancelAnimationFrame(raf);raf=null;if(bar)bar.style.width='0%'}" +
    "function tick(){if(paused)return;var p=Math.min(1,(Date.now()-t0)/ms);if(bar)bar.style.width=(p*100)+'%';if(p>=1){tabs[(current()+1)%tabs.length].click();start();return}raf=requestAnimationFrame(tick)}" +
    "function start(){stop();if(paused)return;t0=Date.now();raf=requestAnimationFrame(tick)}" +
    "root.addEventListener('pointerenter',function(){paused=true;stop()});root.addEventListener('pointerleave',function(){paused=false;start()});root.addEventListener('focusin',function(){paused=true;stop()});root.addEventListener('focusout',function(){paused=false;start()});tabs.forEach(function(t){t.addEventListener('click',function(){start()})});start()});";
const WIZARD_JS = "kqa('form[data-kelik-wizard]').forEach(function(form){var steps=kqa('.k-step',form);if(steps.length<2)return;var progress=form.querySelector('[data-kelik-wiz-progress]');var bar=form.querySelector('.k-wiz-bar span');var prev=form.querySelector('.k-wiz-prev');var next=form.querySelector('.k-wiz-next');var cur=0;" +
    "function validatePills(scope){var ok=true;kqa('.k-pills[data-required]',scope).forEach(function(fs){var boxes=kqa('input[type=\"checkbox\"]',fs);var any=boxes.some(function(b){return b.checked});if(boxes[0])boxes[0].setCustomValidity(any?'':'Please choose at least one option');if(!any)ok=false});return ok}" +
    "function show(i){cur=Math.max(0,Math.min(i,steps.length-1));steps.forEach(function(s,j){if(j===cur)s.removeAttribute('hidden');else s.setAttribute('hidden','')});if(progress)progress.textContent='Step '+(cur+1)+' of '+steps.length;if(bar)bar.style.width=((cur+1)/steps.length*100)+'%';if(prev)prev.disabled=cur===0;if(next)next.style.display=cur===steps.length-1?'none':''}" +
    "function validStep(i){var scope=steps[i];validatePills(scope);var fields=kqa('input,select,textarea',scope);for(var k=0;k<fields.length;k++){if(!fields[k].checkValidity()){fields[k].reportValidity();return false}}return true}" +
    "if(next)next.addEventListener('click',function(){if(validStep(cur))show(cur+1)});if(prev)prev.addEventListener('click',function(){show(cur-1)});" +
    "form.addEventListener('submit',function(){for(var i=0;i<steps.length;i++){validatePills(steps[i]);var fields=kqa('input,select,textarea',steps[i]);var bad=false;for(var k=0;k<fields.length;k++){if(!fields[k].checkValidity()){bad=true;break}}if(bad){show(i);break}}},true);" +
    "form.addEventListener('change',function(){validatePills(form)});validatePills(form);show(0)});" +
    "kqa('.k-pills[data-required]').forEach(function(fs){var form=fs.closest('form');if(form&&form.hasAttribute('data-kelik-wizard'))return;function check(){var boxes=kqa('input[type=\"checkbox\"]',fs);var any=boxes.some(function(b){return b.checked});if(boxes[0])boxes[0].setCustomValidity(any?'':'Please choose at least one option')}fs.addEventListener('change',check);check()});";
const MEGA_JS = "kqa('[data-kelik-mega]').forEach(function(nav){var openBtn=nav.previousElementSibling;var closeBtn=nav.querySelector('[data-kelik-mega-close]');var lastFocus=null;" +
    "function focusables(){return kqa('a[href],button:not([disabled])',nav).filter(function(el){return el.offsetParent!==null})}" +
    "function open(){lastFocus=document.activeElement;nav.classList.add('k-mega-open-state');if(openBtn)openBtn.setAttribute('aria-expanded','true');var f=focusables();if(f[0])f[0].focus();document.addEventListener('keydown',onKey,true)}" +
    "function close(){nav.classList.remove('k-mega-open-state');if(openBtn)openBtn.setAttribute('aria-expanded','false');document.removeEventListener('keydown',onKey,true);if(lastFocus&&lastFocus.focus)lastFocus.focus()}" +
    "function onKey(e){if(e.key==='Escape'){e.preventDefault();close()}else if(e.key==='Tab'){var f=focusables();if(!f.length)return;var first=f[0],last=f[f.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}}" +
    "if(openBtn)openBtn.addEventListener('click',open);if(closeBtn)closeBtn.addEventListener('click',close);kqa('a[href]',nav).forEach(function(a){a.addEventListener('click',close)})});";
const VIDEO_JS = "kqa('video[data-kelik-onview]').forEach(function(v){if(kReduced())return;if(!('IntersectionObserver' in window))return;var io=new IntersectionObserver(function(entries){entries.forEach(function(en){if(en.isIntersecting){var p=v.play();if(p&&p.catch)p.catch(function(){})}else v.pause()})},{threshold:0.35});io.observe(v)});" +
    "kqa('[data-kelik-videobg] video').forEach(function(v){if(kReduced()){v.pause();v.style.display='none'}});" +
    "kqa('[data-kelik-lightbox-open]').forEach(function(link){link.addEventListener('click',function(e){var d=document.getElementById(link.getAttribute('data-kelik-lightbox-open')||'');if(!d||typeof d.showModal!=='function')return;e.preventDefault();d.showModal();var v=d.querySelector('video');if(v){var p=v.play();if(p&&p.catch)p.catch(function(){})}})});" +
    "kqa('dialog[data-kelik-lightbox]').forEach(function(d){var closeBtn=d.querySelector('.k-vlight-close');function stop(){var v=d.querySelector('video');if(v)v.pause()}if(closeBtn)closeBtn.addEventListener('click',function(){d.close()});d.addEventListener('close',stop);d.addEventListener('click',function(e){if(e.target===d)d.close()})});";
const PEEK_JS = "kqa('[data-car][data-kelik-peek]').forEach(function(car){var track=car.querySelector('.car-track');var prev=car.querySelector('.car-prev');var next=car.querySelector('.car-next');function sync(){var max=track.scrollWidth-track.clientWidth-2;if(prev)prev.disabled=track.scrollLeft<=2;if(next)next.disabled=track.scrollLeft>=max}track.addEventListener('scroll',sync,{passive:true});window.addEventListener('resize',sync);sync()});";
const CONSENT_JS = "kqa('[data-kelik-consent]').forEach(function(banner){var stored=null;try{stored=localStorage.getItem('kelik-consent')}catch(e){}if(stored){banner.setAttribute('hidden','');return}function choose(value){try{localStorage.setItem('kelik-consent',value)}catch(e){}document.cookie='kelik-consent='+value+';path=/;max-age=31536000;SameSite=Lax';banner.setAttribute('hidden','');if(value==='accepted'&&window.kelikLoadAnalytics)window.kelikLoadAnalytics()}var acc=banner.querySelector('[data-kelik-consent-accept]');var ref=banner.querySelector('[data-kelik-consent-refuse]');if(acc)acc.addEventListener('click',function(){choose('accepted')});if(ref)ref.addEventListener('click',function(){choose('refused')})});";
const TOP_JS = "kqa('[data-kelik-top]').forEach(function(link){function sync(){link.classList.toggle('k-show',window.scrollY>600)}window.addEventListener('scroll',sync,{passive:true});sync();link.addEventListener('click',function(e){e.preventDefault();window.scrollTo({top:0,behavior:kReduced()?'auto':'smooth'})})});";
const SHOWIF_JS = "function kShowIfValue(form,slug){var els=kqa('[data-kelik-field]',form);for(var i=0;i<els.length;i++){if(els[i].getAttribute('data-kelik-field')===slug){var el=els[i];if(el.type==='checkbox')return el.checked?'true':'';return el.value||''}}return ''}" +
    "function kShowIfMatch(cond,val){var v=(val||'').trim();if(cond.op==='EQUALS')return v.toLowerCase()===cond.value.trim().toLowerCase();if(cond.op==='NOTEQUALS')return v.toLowerCase()!==cond.value.trim().toLowerCase();if(cond.op==='EMPTY')return v==='';return v!==''}" +
    "function kApplyShowIf(form){kqa('[data-showif]',form).forEach(function(el){var cond;try{cond=JSON.parse(el.getAttribute('data-showif')||'{}')}catch(e){return}var show=kShowIfMatch(cond,kShowIfValue(form,cond.field));if(show)el.removeAttribute('hidden');else el.setAttribute('hidden','');kqa('input,select,textarea',el).forEach(function(f){f.disabled=!show});if(el.matches&&el.matches('input,select,textarea'))el.disabled=!show})}" +
    "kqa('form').forEach(function(form){if(!kq('[data-showif]',form))return;kApplyShowIf(form);form.addEventListener('input',function(){kApplyShowIf(form)});form.addEventListener('change',function(){kApplyShowIf(form)})});";
/**
 * Display-condition runtime: evaluates the JSON payload in
 * data-kelik-display against visitor facts (device width, user
 * signal, referrer, campaign, date, page path/type, author
 * meta). Category/tag clauses only reach the runtime when the
 * compile had no context for them; they cannot be proven here
 * and never match (the compiler warns KL3179 in that case).
 * The user signal is a documented hook: a site backend may set
 * localStorage/cookie "kelik-user" to "signed-in" or role names;
 * Kelik Data session keys also count as signed-in.
 */
const DISPLAY_JS = `
function kSlug(v){return String(v||'').trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')}
function kNormPath(p){return String(p||'').trim().toLowerCase().replace(/^\\/+/, '').replace(/\\.html?$/,'').replace(/\\/index$/,'').replace(/\\/$/,'')}
function kPageType(p){var s=kNormPath(p);if(s===''||s==='index')return 'home';if(s==='404')return '404';if(s==='search')return 'search';if(s==='blog'||s==='archive'||s.slice(-8)==='/archive')return 'archive';if(s.indexOf('blog/')===0)return 'post';if(s==='shop'||s==='store')return 'shop';if(s.indexOf('shop/')===0||s.indexOf('product/')===0||s.indexOf('products/')===0)return 'product';return 'page'}
function kDevice(){var w=window.innerWidth||document.documentElement.clientWidth||1024;return w<=760?'mobile':w<=1024?'tablet':'desktop'}
function kUserRoles(){var roles=[];try{var raw=localStorage.getItem('kelik-user');if(raw)roles=roles.concat(raw.split(/[\\s,]+/))}catch(e){}
 if(!roles.length){var m=/(?:^|;\\s*)kelik-user=([^;]*)/.exec(document.cookie||'');if(m)roles=roles.concat(decodeURIComponent(m[1]).split(/[\\s,]+/))}
 try{if(localStorage.getItem('kelik-sb-session')||sessionStorage.getItem('kelik-sql-session'))roles.push('signed-in')}catch(e){}
 roles=roles.map(kSlug).filter(Boolean);
 if(roles.length&&roles.indexOf('signed-in')<0&&roles.indexOf('signed-out')<0)roles.push('signed-in');
 if(!roles.length)roles.push('signed-out');
 return roles}
function kClause(c){var key=c[0],vals=c[1]||[];var i,v;
 if(key==='page'){var type=kPageType(location.pathname),slug=kNormPath(location.pathname);
  for(i=0;i<vals.length;i++){v=vals[i];if(v===type||(v==='single'&&type==='post')||(v==='post'&&type==='single')||v===slug||v===slug.split('/').pop())return true}return false}
 if(key==='path'){var s2=kNormPath(location.pathname);
  for(i=0;i<vals.length;i++){var want=kNormPath(vals[i]);if(want.slice(-2)==='/*'?s2.indexOf(want.slice(0,-1))===0:s2===want)return true}return false}
 if(key==='author'){var meta=document.querySelector('meta[name="author"]');var author=meta?meta.getAttribute('content')||'':'';
  for(i=0;i<vals.length;i++)if(kSlug(vals[i])===kSlug(author)&&author)return true;return false}
 if(key==='user'){var roles=kUserRoles();for(i=0;i<vals.length;i++)if(roles.indexOf(kSlug(vals[i]))>=0)return true;return false}
 if(key==='device')return vals.indexOf(kDevice())>=0;
 if(key==='referrer'){var ref=(document.referrer||'').toLowerCase();
  for(i=0;i<vals.length;i++){if(vals[i]==='direct'?ref==='':ref.indexOf(vals[i])>=0)return true}return false}
 if(key==='campaign'){var camp='';try{camp=new URLSearchParams(location.search).get('utm_campaign')||''}catch(e){}
  for(i=0;i<vals.length;i++)if(kSlug(vals[i])===kSlug(camp)&&camp)return true;return false}
 if(key==='after'||key==='before'||key==='date'){var now=Date.now();
  for(i=0;i<vals.length;i++){v=vals[i];
   if(key==='after'&&now>=Date.parse(v.replace(' ','T')))return true;
   if(key==='before'&&now<Date.parse(v.replace(' ','T')))return true;
   if(key==='date'){var r=v.split('..');var from=Date.parse(r[0].replace(' ','T'));var toRaw=r[1]||r[0];
    var to=Date.parse(toRaw.replace(' ','T'))+(/^\\d{4}-\\d{2}-\\d{2}$/.test(toRaw)?86400000:0);
    if(now>=from&&now<to)return true}}
  return false}
 return false}
function kDisplayMatches(el){var raw=el.getAttribute('data-kelik-display');if(!raw)return true;
 var cond;try{cond=JSON.parse(raw)}catch(e){return true}
 if(cond.never)return false;
 var s=cond.s||[],h=cond.h||[],i;
 for(i=0;i<s.length;i++)if(!kClause(s[i]))return false;
 for(i=0;i<h.length;i++)if(kClause(h[i]))return false;
 return true}
function kApplyDisplay(){kqa('[data-kelik-display]').forEach(function(el){
 if(el.tagName==='DIALOG')return;
 if(kDisplayMatches(el))el.removeAttribute('hidden');else el.setAttribute('hidden','')})}
kApplyDisplay();
var kDspTimer=null;window.addEventListener('resize',function(){clearTimeout(kDspTimer);kDspTimer=setTimeout(kApplyDisplay,150)});
`;
/**
 * Popup runtime: automatic triggers (load delay, scroll depth,
 * scroll-to-element, inactivity, exit intent) gated by
 * frequency (once/session/cap in browser storage), device,
 * referrer and schedule rules, plus the modal's display
 * condition. A popup only counts against its frequency when
 * it actually opens. Close-after-submit listens for the form
 * runtime's confirmed-success event and closes shortly after,
 * so the visitor sees the confirmation first.
 */
const POPUP_JS = `
function kPopupRules(d){try{return JSON.parse(d.getAttribute('data-kelik-popup')||'null')}catch(e){return null}}
function kPopupOpens(id){try{return JSON.parse(localStorage.getItem('kelik-popup:'+id)||'[]')}catch(e){return []}}
function kPopupFrequencyAllows(d,rules){var f=rules.f||['always'],kind=f[0];
 if(kind==='always')return true;
 if(kind==='session'){try{return !sessionStorage.getItem('kelik-popup:'+d.id)}catch(e){return true}}
 var opens=kPopupOpens(d.id),now=Date.now();
 if(kind==='once')return opens.length===0;
 if(kind==='cap'){var cap=f[1]||1,days=f[2];
  var recent=days?opens.filter(function(t){return now-t<days*86400000}):opens;
  return recent.length<cap}
 return true}
function kPopupRecord(d,rules){var kind=(rules.f||['always'])[0];
 try{if(kind==='session')sessionStorage.setItem('kelik-popup:'+d.id,'1');
  else if(kind!=='always'){var opens=kPopupOpens(d.id);opens.push(Date.now());
   localStorage.setItem('kelik-popup:'+d.id,JSON.stringify(opens.slice(-100)))}}catch(e){}}
function kPopupRulesAllow(d,rules){
 if(rules.d&&rules.d.length&&rules.d.indexOf(kDevice())<0)return false;
 if(rules.r&&rules.r.length){var ref=(document.referrer||'').toLowerCase();var ok=false;
  for(var i=0;i<rules.r.length;i++){if(rules.r[i]==='direct'?ref==='':ref.indexOf(rules.r[i])>=0)ok=true}
  if(!ok)return false}
 var now=Date.now();
 if(rules.from&&now<Date.parse(String(rules.from).replace(' ','T')))return false;
 if(rules.to){var to=Date.parse(String(rules.to).replace(' ','T'))+(/^\\d{4}-\\d{2}-\\d{2}$/.test(rules.to)?86400000:0);
  if(now>=to)return false}
 return kDisplayMatches(d)}
function kPopupTryOpen(d,rules){if(d.open)return false;
 if(!kPopupRulesAllow(d,rules))return false;
 if(!kPopupFrequencyAllows(d,rules))return false;
 kPopupRecord(d,rules);kOpenModal(d.id,null);return true}
kqa('dialog[data-kelik-popup]').forEach(function(d){var rules=kPopupRules(d);if(!rules)return;
 (rules.t||[]).forEach(function(trigger){var kind=trigger[0],value=trigger[1];
  if(kind==='load'){setTimeout(function(){kPopupTryOpen(d,rules)},Math.max(0,(value||0)*1000))}
  else if(kind==='scroll'){var onScroll=function(){var doc=document.documentElement;
    var max=doc.scrollHeight-window.innerHeight;var depth=max<=0?100:(window.scrollY/max)*100;
    if(depth>=value){window.removeEventListener('scroll',onScroll);kPopupTryOpen(d,rules)}};
   window.addEventListener('scroll',onScroll,{passive:true});onScroll()}
  else if(kind==='element'){var target=document.getElementById(String(value));if(!target)return;
   if('IntersectionObserver' in window){var io=new IntersectionObserver(function(entries){
     entries.forEach(function(en){if(en.isIntersecting){io.disconnect();kPopupTryOpen(d,rules)}})},{threshold:0.25});
    io.observe(target)}}
  else if(kind==='idle'){var timer=null;var arm=function(){clearTimeout(timer);
     timer=setTimeout(function(){kPopupTryOpen(d,rules)},Math.max(1,value||30)*1000)};
   ['pointerdown','keydown','scroll','touchstart'].forEach(function(ev){
     window.addEventListener(ev,arm,{passive:true})});arm()}
  else if(kind==='exit'){var onLeave=function(e){if(e.clientY<=0){
     document.removeEventListener('mouseleave',onLeave);kPopupTryOpen(d,rules)}};
   document.addEventListener('mouseleave',onLeave)}})});
document.addEventListener('kelik:form-success',function(e){
 var form=e.target;var d=form&&form.closest?form.closest('dialog[data-kelik-popup]'):null;
 if(!d)return;var rules=kPopupRules(d);
 if(rules&&rules.close)setTimeout(function(){kCloseModal(d.id)},1200)});
`;
/**
 * Build the HTML interactions runtime with only the parts the
 * page's inventory needs. Returns "" when the page has no
 * interactions (plain pages ship zero interaction JS).
 */
export function buildInteractionsRuntime(inv) {
    const needsClick = inv.clicks.length > 0;
    const hasFitLabJs = inv.hasCounter || inv.hasWizard || inv.hasMega || inv.hasConsent ||
        inv.hasBackToTop || inv.hasVideoHero || inv.hasVideoLightbox ||
        inv.hasAutoTabs || inv.hasPeek;
    if (!needsClick &&
        !inv.hasTabs &&
        !inv.hasAccordion &&
        !inv.hasReveal &&
        !inv.hasCountdown &&
        !inv.hasOpenHours &&
        !inv.hasShowIf &&
        !inv.hasDisplay &&
        !inv.hasPopup &&
        !hasFitLabJs) {
        return "";
    }
    let js = PRELUDE;
    if (inv.hasDisplay || inv.hasPopup)
        js += DISPLAY_JS;
    if (inv.hasToggle || inv.hasModal)
        js += TOGGLE_JS;
    if (inv.hasModal)
        js += MODAL_JS;
    if (inv.hasPopup)
        js += POPUP_JS;
    if (inv.hasCopy || inv.hasShare)
        js += COPY_SHARE_JS;
    if (needsClick)
        js += CLICK_JS + CARDKEY_JS;
    if (inv.hasTabs)
        js += TABS_JS;
    if (inv.hasAutoTabs)
        js += AUTOTABS_JS;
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
    if (inv.hasCounter)
        js += COUNTER_JS;
    if (inv.hasWizard)
        js += WIZARD_JS;
    if (inv.hasMega)
        js += MEGA_JS;
    if (inv.hasVideoHero || inv.hasVideoLightbox)
        js += VIDEO_JS;
    if (inv.hasPeek)
        js += PEEK_JS;
    if (inv.hasConsent)
        js += CONSENT_JS;
    if (inv.hasBackToTop)
        js += TOP_JS;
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
    // Instant reveal (print/focus/full-height resize): no transition,
    // and !important so REVEALDURATION/DELAY rules cannot re-delay it.
    ".k-js [data-reveal].k-instant{transition:none!important}",
    "[data-countdown]{font-variant-numeric:tabular-nums}",
    ".k-hours-badge{display:inline-block;padding:6px 12px;border-radius:999px;font-weight:700}",
    ".k-hours-badge.k-open{background:#e6f4ea;color:#137333}",
    ".k-hours-badge.k-closed{background:#fce8e6;color:#a50e0e}",
    "@media (prefers-reduced-motion: reduce){.k-js [data-reveal]{opacity:1;transform:none;transition:none}}",
    // Print never scrolls, so unrevealed sections would print blank.
    // !important beats the REVEALDURATION/DELAY rule appended later.
    "@media print{.k-js [data-reveal]{opacity:1!important;transform:none!important;transition:none!important}}",
].join("");
/**
 * FitLab pack CSS (spec 3.11): counters, wizard, pills, mega
 * menu, video hero/lightbox, peek carousel, sticky-split, hover
 * cards, steps, mosaic, consent, back-to-top and word reveal.
 * Every hidden initial state is gated on .k-js (or hover-capable
 * media) so no-JS and touch visitors always see the content.
 */
export const FITLAB_CSS = [
    ".k-counter{text-align:center}",
    ".k-counter-num{font-size:2.6rem;font-weight:800;line-height:1.1;margin:0;font-variant-numeric:tabular-nums}",
    ".k-counter-label{margin:6px 0 0;opacity:.85}",
    ".k-js [data-reveal=words]{opacity:1;transform:none}",
    ".k-js [data-reveal=words] .k-word{opacity:0;transform:translateY(8px);display:inline-block;transition:opacity .45s ease,transform .45s ease}",
    ".k-js [data-reveal=words].k-in .k-word{opacity:1;transform:none}",
    // Word spans carry inline stagger transition-delays; only an
    // !important transition:none makes instant/print reveal truly instant.
    ".k-js [data-reveal=words].k-instant .k-word{transition:none!important}",
    "@media print{.k-js [data-reveal=words] .k-word{opacity:1!important;transform:none!important;transition:none!important}}",
    ".k-vbg{position:absolute;inset:0;overflow:hidden;pointer-events:none}",
    ".k-vbg-poster,.k-vbg-video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}",
    ".k-vlight-open{position:relative;display:inline-block}",
    ".k-vlight-open img{display:block;width:100%;height:auto}",
    "dialog[data-kelik-lightbox]{border:0;border-radius:16px;padding:16px;max-width:min(880px,94vw);width:100%;background:#000}",
    "dialog[data-kelik-lightbox]::backdrop{background:rgba(0,0,0,0.75)}",
    "dialog[data-kelik-lightbox] video{width:100%;height:auto;display:block}",
    ".k-tab-progress{height:3px;background:rgba(127,127,127,0.25);overflow:hidden}",
    ".k-tab-progress span{display:block;height:100%;width:0;background:#1B5FD9}",
    ".car-peek .car-track{scroll-snap-type:x mandatory}",
    ".car-peek .car-track>figure{flex:0 0 82%;scroll-snap-align:start}",
    ".car-peek .car-prev[disabled],.car-peek .car-next[disabled]{opacity:.35;cursor:default}",
    ".k-wiz-progress{font-weight:700;margin:0 0 6px}",
    ".k-wiz-bar{height:6px;border-radius:999px;background:rgba(127,127,127,0.25);overflow:hidden;margin:0 0 16px}",
    ".k-wiz-bar span{display:block;height:100%;background:#1B5FD9;transition:width .3s ease}",
    ".k-step{border:0;padding:0;margin:0 0 16px;min-width:0}",
    ".k-step legend{font-weight:800;font-size:1.1rem;margin-bottom:10px;padding:0}",
    ".k-wiz-nav{display:none;gap:10px;margin-top:8px}",
    ".k-js .k-wiz-nav{display:flex}",
    ".k-pills{border:0;padding:0;margin:0 0 14px;min-width:0}",
    ".k-pills legend{font-weight:700;margin-bottom:8px;padding:0}",
    ".k-pill{display:inline-flex;align-items:center;gap:7px;border:2px solid rgba(127,127,127,0.45);border-radius:999px;padding:8px 14px;margin:0 8px 8px 0;cursor:pointer;min-height:44px}",
    ".k-pill:has(input:checked){border-color:#1B5FD9;background:rgba(27,95,217,0.1);font-weight:700}",
    ".k-pill input{width:18px;height:18px;margin:0}",
    ".k-mega-open{display:none}",
    ".k-mega-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:20px}",
    ".k-mega-col a{display:block;padding:6px 0}",
    ".k-mega-featured{border-radius:14px;padding:16px;background:rgba(127,127,127,0.12)}",
    ".k-mega-close{display:none}",
    ".k-js .k-mega-open{display:inline-flex;align-items:center;min-height:44px;background:none;border:0;font:inherit;font-weight:700;cursor:pointer;color:inherit;padding:10px 12px}",
    ".k-js .k-mega{position:fixed;inset:0;z-index:250;background:var(--k-page-bg,#fff);color:inherit;padding:28px;overflow:auto;opacity:0;visibility:hidden;transition:opacity .25s ease,visibility .25s}",
    ".k-js .k-mega.k-mega-open-state{opacity:1;visibility:visible}",
    ".k-js .k-mega-close{display:inline-flex;align-items:center;min-height:44px;background:none;border:0;font:inherit;font-weight:700;cursor:pointer;color:inherit;margin-bottom:18px;padding:10px 4px}",
    ".k-split-grid{display:grid;grid-template-columns:5fr 7fr;gap:32px;align-items:start}",
    ".k-split-sticky{position:sticky;top:96px}",
    "@media (max-width:820px){.k-split-grid{grid-template-columns:1fr}.k-split-sticky{position:static}}",
    ".k-hovercard{position:relative;overflow:hidden}",
    ".k-hover-overlay{position:absolute;inset:auto 0 0 0;padding:16px;background:linear-gradient(transparent,rgba(0,0,0,0.72));color:#fff;opacity:0;transform:translateY(10px);transition:opacity .3s ease,transform .3s ease}",
    ".k-hovercard:hover .k-hover-overlay,.k-hovercard:focus-within .k-hover-overlay,.k-hovercard:focus .k-hover-overlay{opacity:1;transform:none}",
    "@media (hover:none){.k-hover-overlay{position:static;opacity:1;transform:none;background:none;color:inherit;padding:12px 0 0}}",
    ".k-steps{list-style:none;counter-reset:kstep;padding:0;margin:0;display:grid;gap:18px}",
    ".k-steps>li{counter-increment:kstep;display:grid;grid-template-columns:52px 1fr;gap:16px;align-items:start}",
    ".k-steps>li::before{content:counter(kstep);display:flex;align-items:center;justify-content:center;width:52px;height:52px;border-radius:50%;background:#1B5FD9;color:#fff;font-weight:800;font-size:1.25rem}",
    ".k-steps h3{margin:8px 0 6px}",
    ".k-mosaic{display:grid;grid-template-columns:repeat(4,1fr);grid-auto-rows:150px;grid-auto-flow:dense;gap:12px}",
    ".k-mosaic .k-tile{position:relative;margin:0;overflow:hidden;border-radius:14px}",
    ".k-mosaic .k-tile img{width:100%;height:100%;object-fit:cover;display:block}",
    ".k-mosaic .k-tile:first-child{grid-row:span 2;grid-column:span 2}",
    ".k-mosaic .k-tile:nth-child(4n){grid-column:span 2}",
    ".k-mosaic figcaption{position:absolute;left:0;right:0;bottom:0;padding:22px 14px 10px;color:#fff;background:linear-gradient(transparent,rgba(0,0,0,0.65));font-weight:700}",
    "@media (max-width:700px){.k-mosaic{grid-template-columns:repeat(2,1fr);grid-auto-rows:130px}}",
    ".k-consent{position:fixed;left:16px;right:16px;bottom:16px;z-index:260;background:#111;color:#fff;border-radius:16px;padding:18px;box-shadow:0 18px 48px rgba(0,0,0,0.35);max-width:640px;margin:0 auto}",
    ".k-consent p{margin:0 0 12px}",
    ".k-consent-btns{display:flex;gap:10px;flex-wrap:wrap;align-items:center}",
    ".k-consent-btns button{min-height:44px;padding:10px 18px;border-radius:999px;border:0;font:inherit;font-weight:700;cursor:pointer}",
    ".k-consent-btns [data-kelik-consent-accept]{background:#1B5FD9;color:#fff}",
    ".k-consent-btns a{color:#fff}",
    ".k-top{position:fixed;right:16px;bottom:16px;z-index:240;display:inline-flex;align-items:center;min-height:44px;padding:10px 16px;border-radius:999px;background:#111;color:#fff;text-decoration:none;font-weight:700;box-shadow:0 10px 28px rgba(0,0,0,0.3)}",
    ".k-js .k-top{opacity:0;visibility:hidden;transition:opacity .25s ease,visibility .25s}",
    ".k-js .k-top.k-show{opacity:1;visibility:visible}",
    "@media (prefers-reduced-motion: reduce){.k-js [data-reveal=words] .k-word{opacity:1;transform:none;transition:none}.k-wiz-bar span,.k-hover-overlay,.k-js .k-mega,.k-js .k-top{transition:none}}",
].join("");
//# sourceMappingURL=runtime.js.map