/**
 * JavaScript generation.
 *
 * The runtime is emitted ONLY when at least one BUTTON carries an
 * ACTION — a page with no actions ships zero JavaScript. The runtime
 * is a fixed, minified string: it contains no eval/Function and no
 * user-supplied code (SCRIPT blocks are ignored in v1.0).
 */

import type { ProgramNode, Prop } from "../ast.js";
import { walkBody } from "../ast.js";
import { buildDataRuntime } from "../data/runtime.js";

function hasAction(props: Prop[]): boolean {
  return props.some(
    (p) =>
      p.name.toUpperCase() === "ACTION" &&
      typeof p.value === "string" &&
      p.value.trim() !== "",
  );
}

const RUNTIME_JS =
  "document.addEventListener('click',function(e){var t=e.target;var el=t&&t.closest?t.closest('[data-kelik-action]'):null;if(!el)return;if(el.getAttribute('data-kelik-action')==='OPEN_CONTACT'){var f=document.querySelector('.kelik-form');if(f){f.scrollIntoView({behavior:'smooth'});var i=f.querySelector('input');if(i)i.focus()}else{location.assign('mailto:info@zee-developers.co.uk')}}});" +
  "document.querySelectorAll('.kelik-form').forEach(function(f){f.addEventListener('submit',function(e){e.preventDefault();var n=document.createElement('p');n.textContent='Thank you! Your message has been received.';f.appendChild(n);f.reset()})});";

/**
 * Carousel runtime (spec 3.0): arrows scroll the snap track by one
 * page, dots jump to a slide and track the scroll position, and the
 * carousel auto-advances every 5s, pausing while hovered or while
 * focus is inside it. Emitted only when the page has a CAROUSEL.
 */
const CAROUSEL_JS =
  "document.querySelectorAll('[data-car]').forEach(function(car){var track=car.querySelector('.car-track');var slides=track.children;var dots=car.querySelectorAll('.car-dot');var paused=false;function page(){return track.clientWidth}function go(i){var s=slides[Math.max(0,Math.min(i,slides.length-1))];if(s)track.scrollTo({left:s.offsetLeft-track.offsetLeft,behavior:'smooth'})}function current(){var best=0,bd=1e9;for(var i=0;i<slides.length;i++){var d=Math.abs(slides[i].offsetLeft-track.offsetLeft-track.scrollLeft);if(d<bd){bd=d;best=i}}return best}function sync(){var c=current();dots.forEach(function(d,i){d.classList.toggle('active',i===c)})}car.querySelector('.car-prev').addEventListener('click',function(){track.scrollBy({left:-page(),behavior:'smooth'})});car.querySelector('.car-next').addEventListener('click',function(){track.scrollBy({left:page(),behavior:'smooth'})});dots.forEach(function(d){d.addEventListener('click',function(){go(parseInt(d.getAttribute('data-i'),10)||0)})});track.addEventListener('scroll',function(){sync()},{passive:true});car.addEventListener('pointerenter',function(){paused=true});car.addEventListener('pointerleave',function(){paused=false});car.addEventListener('focusin',function(){paused=true});car.addEventListener('focusout',function(){paused=false});car.addEventListener('keydown',function(e){if(e.key==='ArrowRight'){e.preventDefault();track.scrollBy({left:page(),behavior:'smooth'})}else if(e.key==='ArrowLeft'){e.preventDefault();track.scrollBy({left:-page(),behavior:'smooth'})}});setInterval(function(){if(paused||slides.length<2)return;var c=current();if(track.scrollLeft+track.clientWidth>=track.scrollWidth-4){go(0)}else{go(c+1)}},5000)});";

export function generateJs(ast: ProgramNode): string {
  const children = ast.page?.body?.children ?? [];
  let needsRuntime = false;
  let needsCarousel = false;
  walkBody(children, (node) => {
    if (node.kind === "Button" && hasAction(node.props)) {
      needsRuntime = true;
    }
    if (node.kind === "Container" && node.tag === "CAROUSEL") {
      needsCarousel = true;
    }
  });
  // Kelik Data (spec 3.3): the data runtime is a fixed string; all
  // per-page schema arrives via the embedded JSON config.
  const needsData = (ast.page?.data.length ?? 0) > 0;
  return (
    (needsRuntime ? RUNTIME_JS : "") +
    (needsCarousel ? CAROUSEL_JS : "") +
    (needsData ? buildDataRuntime() : "")
  );
}
