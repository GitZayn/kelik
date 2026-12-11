/**
 * Effects runtime for the HTML target (spec 3.11).
 *
 * A fixed compiler-owned script, feature-gated like the
 * interactions runtime: a page without effects ships none of it,
 * a page with only a gradient ships no JavaScript at all
 * (gradient animation is pure CSS), and reveal rides the
 * interactions runtime's IntersectionObserver.
 *
 * Particles: each <canvas data-fx-particles> gets a deterministic
 * particle field (seeded PRNG — same page, same field) drawn
 * behind the section content. The field is devicePixelRatio-
 * aware, resize-safe, pauses off-screen, scales its count down
 * on narrow screens, and carries a frame guard: if measured
 * frame time stays high, the active particle count steps down
 * automatically (and recovers when frames speed up). LINKED
 * draws faint lines between nearby particles.
 *
 * Parallax: a rAF-throttled scroll handler translates each
 * host's decorative layer (.k-fx-layer — background image,
 * gradient or particles canvas) by a clamped fraction of the
 * host's distance from the viewport centre. Layers are
 * overscanned in CSS so the translation never exposes an edge.
 *
 * Accessibility contract: under prefers-reduced-motion the
 * runtime does nothing (CSS also hides the particle canvas and
 * freezes the gradient), every layer is pointer-events:none and
 * aria-hidden, and no effect ever moves content — transforms
 * apply to decorative layers only, so layout shift is zero.
 */
const PARTICLES_JS = "function kFxSeed(n){var s=n>>>0||1;return function(){s=(s*1664525+1013904223)>>>0;return s/4294967296}}" +
    "function kFxRgba(hex,a){var m=/^#([0-9a-fA-F]{3,8})$/.exec(hex||'');if(!m)return 'rgba(110,155,255,'+a+')';var h=m[1];if(h.length===3||h.length===4)h=h.split('').map(function(c){return c+c}).join('');var r=parseInt(h.slice(0,2),16),g=parseInt(h.slice(2,4),16),b=parseInt(h.slice(4,6),16);return 'rgba('+r+','+g+','+b+','+a+')'}" +
    "function kFxParticles(cv,idx){var cfg;try{cfg=JSON.parse(cv.getAttribute('data-fx-particles')||'{}')}catch(e){cfg={}}var total=Math.max(1,cfg.n||90);var speed=cfg.s||0.7;var linked=!!cfg.l;var dot=kFxRgba(cfg.c,0.55);var line=kFxRgba(cfg.c,0.16);var cx=cv.getContext('2d');if(!cx)return;var W=0,H=0,DPR=1,parts=[],active=total,visible=true,ema=16,slowFrames=0,lastT=0;" +
    "function build(){var rnd=kFxSeed(1234567+idx*7919+total*131);parts=[];for(var i=0;i<total;i++){var ang=rnd()*6.2832;var sp=(0.25+rnd()*0.75)*speed;parts.push({x:rnd(),y:rnd(),vx:Math.cos(ang)*sp,vy:Math.sin(ang)*sp,r:1.1+rnd()*1.4})}}" +
    "function resize(){var rect=cv.getBoundingClientRect();DPR=Math.min(2,window.devicePixelRatio||1);W=Math.max(1,Math.round(rect.width));H=Math.max(1,Math.round(rect.height));cv.width=Math.round(W*DPR);cv.height=Math.round(H*DPR);var scale=Math.max(0.35,Math.min(1,W/900));active=Math.max(8,Math.round(total*scale))}" +
    "function frame(t){if(!visible){lastT=0;requestAnimationFrame(frame);return}if(lastT){var dt=t-lastT;ema=ema*0.92+dt*0.08;if(ema>26){slowFrames++;if(slowFrames>50&&active>12){active=Math.max(12,Math.round(active*0.8));slowFrames=0}}else if(ema<17&&slowFrames>0){slowFrames--}}lastT=t;var step=Math.min(3,Math.max(0.2,(t-(frame.p||t))/16.7));frame.p=t;cx.setTransform(DPR,0,0,DPR,0,0);cx.clearRect(0,0,W,H);cx.fillStyle=dot;for(var i=0;i<active;i++){var p=parts[i];p.x+=p.vx*step/W;p.y+=p.vy*step/H;if(p.x<0)p.x+=1;if(p.x>1)p.x-=1;if(p.y<0)p.y+=1;if(p.y>1)p.y-=1;cx.beginPath();cx.arc(p.x*W,p.y*H,p.r,0,6.2832);cx.fill()}if(linked){cx.strokeStyle=line;cx.lineWidth=1;var maxD=110;for(var a=0;a<active;a++){for(var b=a+1;b<active;b++){var dx=(parts[a].x-parts[b].x)*W,dy=(parts[a].y-parts[b].y)*H;var d2=dx*dx+dy*dy;if(d2<maxD*maxD){cx.beginPath();cx.moveTo(parts[a].x*W,parts[a].y*H);cx.lineTo(parts[b].x*W,parts[b].y*H);cx.stroke()}}}}requestAnimationFrame(frame)}" +
    "build();resize();if('ResizeObserver' in window){new ResizeObserver(resize).observe(cv)}else{window.addEventListener('resize',resize)}if('IntersectionObserver' in window){new IntersectionObserver(function(es){es.forEach(function(en){visible=en.isIntersecting})}).observe(cv)}requestAnimationFrame(frame)}" +
    "document.querySelectorAll('canvas[data-fx-particles]').forEach(function(cv,i){kFxParticles(cv,i)});";
const PARALLAX_JS = "var kFxHosts=[];document.querySelectorAll('[data-kelik-parallax]').forEach(function(host){var layer=host.querySelector('.k-fx-layer');if(layer)kFxHosts.push({host:host,layer:layer,depth:parseFloat(host.getAttribute('data-kelik-parallax'))||0})});" +
    "var kFxTick=false;function kFxParallax(){kFxTick=false;var vh=window.innerHeight||800;kFxHosts.forEach(function(h){var r=h.host.getBoundingClientRect();if(r.bottom<-80||r.top>vh+80)return;var centre=r.top+r.height/2-vh/2;var maxOff=r.height*0.12;var off=Math.max(-maxOff,Math.min(maxOff,centre*h.depth*0.4));h.layer.style.transform='translate3d(0,'+off.toFixed(1)+'px,0)'})}" +
    "function kFxQueue(){if(!kFxTick){kFxTick=true;requestAnimationFrame(kFxParallax)}}window.addEventListener('scroll',kFxQueue,{passive:true});window.addEventListener('resize',kFxQueue);kFxParallax();";
/**
 * Build the HTML effects runtime with only the parts the page
 * needs. Returns "" when the page has no particles/parallax
 * (gradient is CSS-only; reveal rides the interactions runtime).
 * Under prefers-reduced-motion the emitted script is inert.
 */
export function buildEffectsRuntime(inv) {
    if (!inv.hasParticles && !inv.hasParallax)
        return "";
    let js = "if(!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)){";
    if (inv.hasParticles)
        js += PARTICLES_JS;
    if (inv.hasParallax)
        js += PARALLAX_JS;
    js += "}";
    return js;
}
/**
 * Effects CSS (spec 3.11), shipped only when the page uses
 * effects. Layers are absolute, pointer-events:none and behind
 * the content wrap; parallax layers overscan by 12% top/bottom
 * so translation never exposes an edge; reduced-motion freezes
 * the gradient and hides the particle canvas.
 */
export const EFFECTS_CSS = [
    ".k-fx-host{position:relative;overflow:hidden}",
    ".k-fx-canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}",
    ".k-fx-grad{position:absolute;inset:0;pointer-events:none;background-size:220% 220%;animation:k-fx-grad 14s ease-in-out infinite alternate}",
    "@keyframes k-fx-grad{from{background-position:0% 40%}to{background-position:100% 60%}}",
    ".k-fx-layer{will-change:transform}",
    ".k-fx-host>.wrap{position:relative}",
    "[data-kelik-parallax] .k-fx-grad{inset:-12% 0}",
    "[data-kelik-parallax] .k-bg{top:-12%;height:124%}",
    "[data-kelik-parallax] .k-fx-canvas{top:-12%;height:124%}",
    "@media (prefers-reduced-motion: reduce){.k-fx-grad{animation:none}.k-fx-canvas{display:none}}",
].join("");
//# sourceMappingURL=runtime.js.map