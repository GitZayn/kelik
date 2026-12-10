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

export function generateJs(ast: ProgramNode): string {
  const children = ast.page?.body?.children ?? [];
  let needsRuntime = false;
  walkBody(children, (node) => {
    if (node.kind === "Button" && hasAction(node.props)) {
      needsRuntime = true;
    }
  });
  return needsRuntime ? RUNTIME_JS : "";
}
