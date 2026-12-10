/**
 * Canvas code generation (the PRIMARY target).
 *
 * Output is a minimal HTML shell whose only body element is a
 * <canvas>; the entire page is drawn by generated JavaScript.
 * There are no HTML/CSS content elements and no content styling:
 * the only CSS in the shell is (a) a body/canvas sizing reset and
 * (b) the visually-hidden utility for the text mirror below.
 * Both are shell mechanics, not content presentation.
 *
 * SEO / accessibility hybrid: alongside the canvas, the shell
 * carries a semantic text mirror (<div class="kelik-mirror">) that
 * contains EXACTLY the same strings, in the same order, as the
 * canvas draws — headings, paragraphs, links, image alt text,
 * form labels, button text. It exists so crawlers and assistive
 * technology can read the page. It adds no keywords and no
 * bot-only text (anti-cloaking): visible canvas content and
 * mirror content are identical by construction, because both are
 * generated from the same scene tree. A <noscript> style un-hides
 * the mirror so the page still reads correctly with JS off.
 *
 * All strings embedded in the generated JS go through
 * JSON.stringify (with <, >, & and line-separator escaping), so
 * user text can never break out of a string literal or the
 * <script> element. No eval/Function is emitted. SCRIPT blocks
 * are ignored in v1.0.
 */

import type {
  BodyNode,
  ProgramNode,
  Prop,
  PropBlockNode,
} from "../ast.js";
import { escapeAttr, escapeHtml, pluginCommand, pluginHelpers } from "./html.js";
import type { CanvasOp, PluginRegistry } from "../plugins.js";

/* ------------------------------------------------------------------ */
/* Small helpers (mirroring html.ts semantics)                         */
/* ------------------------------------------------------------------ */

function propString(props: Prop[], name: string): string | undefined {
  const prop = props.find((p) => p.name.toUpperCase() === name);
  if (!prop) return undefined;
  return typeof prop.value === "string" ? prop.value : undefined;
}

function propTruthy(props: Prop[], name: string): boolean {
  const prop = props.find((p) => p.name.toUpperCase() === name);
  if (!prop) return false;
  if (prop.value === true) return true;
  return typeof prop.value === "string" && prop.value.trim().toUpperCase() === "TRUE";
}

function safeUrl(url: string): string {
  const trimmed = url.trim();
  if (/^(javascript|vbscript)\s*:/i.test(trimmed)) return "#";
  if (/^data\s*:\s*text\/html/i.test(trimmed)) return "#";
  return trimmed;
}

const LANGUAGES: Record<string, string> = {
  english: "en",
  urdu: "ur",
  arabic: "ar",
  german: "de",
  spanish: "es",
  french: "fr",
};

function langCode(language: string | undefined): string {
  if (!language) return "en";
  const value = language.trim().toLowerCase();
  const mapped = LANGUAGES[value];
  if (mapped) return mapped;
  if (/^[a-z]{2}$/.test(value)) return value;
  return "en";
}

/** Accept only plain CSS colours; anything else falls back. */
function safeColor(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const v = value.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(v)) return v;
  if (/^(rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)$/.test(v)) return v;
  if (/^[a-zA-Z]+$/.test(v)) return v;
  return fallback;
}

function parsePx(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const n = parseFloat(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function safeFont(value: string | undefined): string {
  const fallback = "system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
  if (!value) return fallback;
  const v = value.replace(/[^a-zA-Z0-9 ,'"-]/g, "").trim();
  return v || fallback;
}

function safeAlign(value: string | undefined): "left" | "center" | "right" {
  const v = (value ?? "").trim().toLowerCase();
  return v === "center" || v === "right" ? v : "left";
}

/** JSON for embedding in <script>: string literals stay inert. */
function embedJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/* ------------------------------------------------------------------ */
/* Scene tree: the single source both the canvas and mirror render    */
/* ------------------------------------------------------------------ */

type SceneNode =
  | { t: "h"; l: number; x: string }
  | { t: "p"; x: string }
  | { t: "li"; x: string }
  | { t: "box"; k: "stack" | "nav" | "list"; c: SceneNode[] }
  | { t: "a"; href: string; x: string }
  | { t: "btn"; x: string; act: string; sub?: number }
  | { t: "img"; src: string; alt: string; w: number; h: number }
  | { t: "in"; name: string; type: string; ph: string; req: number }
  | { t: "form"; title: string; c: SceneNode[] }
  | { t: "vid"; src: string }
  | { t: "quote"; x: string; attr: string }
  | { t: "spacer"; h: number }
  | { t: "plugin"; html: string; ops: SceneNode[]; c: SceneNode[] };

function scenePropBlock(node: PropBlockNode, inForm: boolean): SceneNode {
  const props = node.props;
  switch (node.kind) {
    case "Image":
      return {
        t: "img",
        src: safeUrl(propString(props, "SOURCE") ?? propString(props, "SRC") ?? ""),
        alt: propString(props, "ALT") ?? "",
        w: parsePx(propString(props, "WIDTH"), 0),
        h: parsePx(propString(props, "HEIGHT"), 0),
      };
    case "Link":
      return {
        t: "a",
        href: safeUrl(propString(props, "URL") ?? "#"),
        x: propString(props, "TEXT") ?? node.text ?? propString(props, "URL") ?? "Link",
      };
    case "Button": {
      const act = (propString(props, "ACTION") ?? "").trim().toUpperCase();
      const btn: SceneNode = {
        t: "btn",
        x: propString(props, "TEXT") ?? node.text ?? "Button",
        act,
      };
      if (inForm && act === "SUBMIT_FORM") btn.sub = 1;
      return btn;
    }
    case "Input":
      return {
        t: "in",
        name: propString(props, "NAME") ?? "field",
        type: (propString(props, "TYPE") ?? "TEXT").trim().toUpperCase(),
        ph: propString(props, "PLACEHOLDER") ?? "",
        req: propTruthy(props, "REQUIRED") ? 1 : 0,
      };
    case "Video":
      return { t: "vid", src: safeUrl(propString(props, "SOURCE") ?? propString(props, "SRC") ?? "") };
  }
}

/** Convert one plugin CanvasOp into a scene node for the layout engine. */
function opToScene(op: CanvasOp): SceneNode {
  switch (op.op) {
    case "heading":
      return { t: "h", l: op.level, x: op.text };
    case "text":
      return { t: "p", x: op.text };
    case "quote":
      return { t: "quote", x: op.text, attr: op.attribution ?? "" };
    case "button":
      return { t: "btn", x: op.text, act: (op.action ?? "").trim().toUpperCase() };
    case "image":
      return { t: "img", src: safeUrl(op.src), alt: op.alt, w: 0, h: 0 };
    case "spacer":
      return { t: "spacer", h: Math.max(0, op.height) };
    default:
      return { t: "spacer", h: 0 };
  }
}

function sceneNode(node: BodyNode, inForm: boolean, registry?: PluginRegistry): SceneNode {
  switch (node.kind) {
    case "Plugin": {
      const command = pluginCommand(registry, node);
      // Unknown plugin command: render nothing (semantic reports
      // KL3015 upstream).
      if (!command) return { t: "spacer", h: 0 };
      return {
        t: "plugin",
        html: command.renderHtml(node, pluginHelpers),
        ops: command.renderCanvas(node, pluginHelpers).map(opToScene),
        c: node.children.map((c) => sceneNode(c, inForm, registry)),
      };
    }
    case "Leaf":
      if (node.tag === "H1") return { t: "h", l: 1, x: node.text };
      if (node.tag === "H2") return { t: "h", l: 2, x: node.text };
      if (node.tag === "H3") return { t: "h", l: 3, x: node.text };
      if (node.tag === "ITEM") return { t: "li", x: node.text };
      return { t: "p", x: node.text };
    case "Container": {
      const k = node.tag === "NAV" ? "nav" : node.tag === "LIST" ? "list" : "stack";
      return { t: "box", k, c: node.children.map((c) => sceneNode(c, inForm, registry)) };
    }
    case "Form":
      return {
        t: "form",
        title: node.title ?? "",
        c: node.children.map((c) => sceneNode(c, true, registry)),
      };
    default:
      return scenePropBlock(node, inForm);
  }
}

/* ------------------------------------------------------------------ */
/* Theme from STYLE                                                    */
/* ------------------------------------------------------------------ */

interface Theme {
  bg: string;
  fg: string;
  font: string;
  base: number;
  align: string;
  btnBg: string;
  btnFg: string;
  btnR: number;
  link: string;
  h1: { s: number; c: string; a: string };
  h2: { s: number; c: string; a: string };
  h3: { s: number; c: string; a: string };
  p: { s: number; c: string; a: string };
}

function buildTheme(ast: ProgramNode): Theme {
  const style = ast.page?.style;
  const global = style?.props ?? [];
  const rules = new Map<string, Prop[]>();
  for (const rule of style?.rules ?? []) {
    rules.set(rule.selector.toUpperCase(), rule.props);
  }
  const ruleProp = (selector: string, name: string): string | undefined => {
    const props = rules.get(selector);
    return props ? propString(props, name) : undefined;
  };

  const fg = safeColor(propString(global, "COLOR"), "#111111");
  const base = parsePx(propString(global, "SIZE"), 16);
  const align = safeAlign(propString(global, "ALIGN"));

  const heading = (level: number, scale: number) => ({
    s: parsePx(ruleProp(`H${level}`, "SIZE"), Math.round(base * scale)),
    c: safeColor(ruleProp(`H${level}`, "COLOR"), fg),
    a: safeAlign(ruleProp(`H${level}`, "ALIGN") ?? align),
  });

  return {
    bg: safeColor(propString(global, "BACKGROUND"), "#ffffff"),
    fg,
    font: safeFont(propString(global, "FONT")),
    base,
    align,
    btnBg: safeColor(ruleProp("BUTTON", "BACKGROUND"), "#0b57d0"),
    btnFg: safeColor(ruleProp("BUTTON", "COLOR"), "#ffffff"),
    btnR: parsePx(ruleProp("BUTTON", "RADIUS"), 8),
    link: safeColor(ruleProp("LINK", "COLOR"), "#0b57d0"),
    h1: heading(1, 2.2),
    h2: heading(2, 1.7),
    h3: heading(3, 1.35),
    p: {
      s: parsePx(ruleProp("P", "SIZE"), base),
      c: safeColor(ruleProp("P", "COLOR"), fg),
      a: safeAlign(ruleProp("P", "ALIGN") ?? align),
    },
  };
}

/* ------------------------------------------------------------------ */
/* Semantic text mirror (identical strings, same order)                */
/* ------------------------------------------------------------------ */

function mirrorNode(node: SceneNode): string {
  switch (node.t) {
    case "h":
      return `<h${node.l}>${escapeHtml(node.x)}</h${node.l}>`;
    case "p":
      return `<p>${escapeHtml(node.x)}</p>`;
    case "li":
      return `<li>${escapeHtml(node.x)}</li>`;
    case "a":
      return `<a href="${escapeAttr(node.href)}">${escapeHtml(node.x)}</a>`;
    case "btn":
      return `<p>${escapeHtml(node.x)}</p>`;
    case "img": {
      let html = `<img src="${escapeAttr(node.src)}" alt="${escapeAttr(node.alt)}"`;
      if (node.w) html += ` width="${node.w}"`;
      if (node.h) html += ` height="${node.h}"`;
      return html + ">";
    }
    case "in":
      return `<p>${escapeHtml(node.name)}</p>`;
    case "vid":
      return "<p>Video</p>";
    case "quote": {
      const attr = node.attr ? `<p>${escapeHtml(node.attr)}</p>` : "";
      return `<blockquote><p>${escapeHtml(node.x)}</p>${attr}</blockquote>`;
    }
    case "spacer":
      return "";
    case "plugin":
      // The mirror uses the plugin's own HTML rendering (the same
      // strings its canvas ops draw), plus any child content.
      return node.html + node.c.map(mirrorNode).join("");
    case "form": {
      const title = node.title ? `<h2>${escapeHtml(node.title)}</h2>` : "";
      return title + node.c.map(mirrorNode).join("");
    }
    case "box": {
      if (node.k === "list") {
        const items = node.c
          .map((c) => (c.t === "li" ? mirrorNode(c) : `<li>${mirrorNode(c)}</li>`))
          .join("");
        return `<ul>${items}</ul>`;
      }
      if (node.k === "nav") {
        return `<nav>${node.c.map(mirrorNode).join("")}</nav>`;
      }
      return node.c.map(mirrorNode).join("");
    }
  }
}

function firstHeading(nodes: SceneNode[]): string | undefined {
  for (const node of nodes) {
    if (node.t === "h") return node.x;
    if (node.t === "box" || node.t === "form") {
      const found = firstHeading(node.c);
      if (found) return found;
    }
    if (node.t === "plugin") {
      const found = firstHeading(node.ops) ?? firstHeading(node.c);
      if (found) return found;
    }
  }
  return undefined;
}

/* ------------------------------------------------------------------ */
/* Canvas runtime (generated JS). Fixed compiler-owned code; the      */
/* only embedded data is the JSON scene + theme above it.             */
/* ------------------------------------------------------------------ */

const RUNTIME = `
var cv=document.getElementById('z'),cx=cv.getContext('2d');
var W=0,H=0,DPR=1,items=[],hits=[],contentH=0,scrollY=0,focusIdx=-1,hoverIdx=-1,caretOn=true,formY=-1,firstInput=-1;
var imgs={},vids={};
function font(s,b){return (b?'bold ':'')+s+'px '+T.font}
function setup(){DPR=window.devicePixelRatio||1;W=document.documentElement.clientWidth;H=document.documentElement.clientHeight;cv.width=Math.round(W*DPR);cv.height=Math.round(H*DPR);cv.style.width=W+'px';cv.style.height=H+'px'}
function colW(){return Math.min(W-40,1100)}
function colX(){return (W-colW())/2}
function wrap(txt,f,mw){cx.font=f;var words=String(txt).split(/\\s+/).filter(Boolean);if(!words.length)return[''];var lines=[],cur=words[0];for(var i=1;i<words.length;i++){var t=cur+' '+words[i];if(cx.measureText(t).width<=mw){cur=t}else{lines.push(cur);cur=words[i]}}lines.push(cur);return lines}
function alignX(a,x,w,lw){return a==='center'?x+(w-lw)/2:a==='right'?x+w-lw:x}
function addText(txt,style,x,w,y,mb){var f=font(style.s,style.b),lh=Math.round(style.s*1.35),lines=wrap(txt,f,w),out=[];cx.font=f;for(var i=0;i<lines.length;i++){var lw=cx.measureText(lines[i]).width;out.push({s:lines[i],x:alignX(style.a,x,w,lw),y:y+i*lh})}items.push({k:'tx',lines:out,font:f,color:style.c});return y+lines.length*lh+mb}
function rr(x,y,w,h,r){r=Math.min(r,w/2,h/2);cx.beginPath();cx.moveTo(x+r,y);cx.arcTo(x+w,y,x+w,y+h,r);cx.arcTo(x+w,y+h,x,y+h,r);cx.arcTo(x,y+h,x,y,r);cx.arcTo(x,y,x+w,y,r);cx.closePath()}
function imgFor(src){if(!imgs[src]){var im=new Image();im.onload=function(){layout();draw()};im.src=src;imgs[src]=im}return imgs[src]}
function vidFor(src){if(!vids[src]){var v=document.createElement('video');v.src=src;v.preload='metadata';vids[src]=v}return vids[src]}
function layout(){items=[];hits=[];formY=-1;firstInput=-1;var y=24;var x=colX(),w=colW();for(var i=0;i<S.length;i++){y=lay(S[i],x,w,y)}contentH=y+24;var ms=Math.max(0,contentH-H);if(scrollY>ms)scrollY=ms;if(scrollY<0)scrollY=0}
function lay(n,x,w,y){
 if(n.t==='h'){var st=n.l===1?T.h1:n.l===2?T.h2:T.h3;return addText(n.x,{s:st.s,b:1,c:st.c,a:st.a},x,w,y+10,12)}
 if(n.t==='p'){return addText(n.x,{s:T.p.s,b:0,c:T.p.c,a:T.p.a},x,w,y,12)}
 if(n.t==='li'){var f=font(T.p.s,0),lh=Math.round(T.p.s*1.35),lines=wrap(n.x,f,w-20),out=[];for(var i=0;i<lines.length;i++)out.push({s:lines[i],x:x+20,y:y+i*lh});items.push({k:'tx',lines:[{s:'\\u2022',x:x,y:y}].concat(out),font:f,color:T.p.c});return y+lines.length*lh+6}
 if(n.t==='a'){var f2=font(T.p.s,0);cx.font=f2;var tw=cx.measureText(n.x).width,ax=alignX(T.p.a,x,w,tw);items.push({k:'a',x:ax,y:y,w:tw,h:T.p.s+4,txt:n.x,font:f2});hits.push({x:ax,y:y,w:tw,h:T.p.s+4,kind:'a',n:n});return y+T.p.s+16}
 if(n.t==='btn'){var f3=font(T.base,1);cx.font=f3;var bw=Math.max(120,cx.measureText(n.x).width+44),bh=T.base+24,bx=alignX(T.align,x,w,bw);items.push({k:'btn',x:bx,y:y,w:bw,h:bh,txt:n.x,font:f3});hits.push({x:bx,y:y,w:bw,h:bh,kind:'btn',n:n});return y+bh+14}
 if(n.t==='img'){var im=imgFor(n.src),iw,ih;if(n.w){iw=Math.min(n.w,w)}else if(im.naturalWidth){iw=Math.min(im.naturalWidth,w)}else{iw=Math.min(w,640)}if(n.h){ih=n.h*(iw/(n.w||iw))}else if(im.naturalWidth){ih=iw*im.naturalHeight/im.naturalWidth}else{ih=Math.min(360,iw*0.5625)}items.push({k:'img',x:alignX(T.align,x,w,iw),y:y,w:iw,h:ih,im:im,alt:n.alt});return y+ih+14}
 if(n.t==='vid'){var vw=Math.min(w,800),vh=vw*0.5625;items.push({k:'vid',x:alignX(T.align,x,w,vw),y:y,w:vw,h:vh,n:n});hits.push({x:alignX(T.align,x,w,vw),y:y,w:vw,h:vh,kind:'vid',n:n});return y+vh+14}
 if(n.t==='in'){var iw2=Math.min(420,w);items.push({k:'tx',lines:[{s:n.name,x:x,y:y}],font:font(T.base-2,1),color:T.fg});y+=T.base+2;items.push({k:'in',x:x,y:y,w:iw2,h:40,n:n});var hi=hits.length;hits.push({x:x,y:y,w:iw2,h:40,kind:'in',n:n});if(firstInput<0)firstInput=hi;return y+52}
 if(n.t==='form'){if(formY<0)formY=y;var fy=y;if(n.title)fy=addText(n.title,{s:T.h2.s,b:1,c:T.h2.c,a:T.h2.a},x,w,fy+8,10);for(var i2=0;i2<n.c.length;i2++)fy=lay(n.c[i2],x,w,fy);if(n.done)fy=addText('Thank you! Your message has been received.',{s:T.p.s,b:1,c:'#137333',a:'left'},x,w,fy,12);return fy+10}
 if(n.t==='quote'){var qf='italic '+font(T.p.s,0),qlh=Math.round(T.p.s*1.4),qlines=wrap(n.x,qf,w-20),qout=[];for(var qi=0;qi<qlines.length;qi++)qout.push({s:qlines[qi],x:x+16,y:y+qi*qlh});var qh=qlines.length*qlh;items.push({k:'bar',x:x,y:y,w:4,h:qh});items.push({k:'tx',lines:qout,font:qf,color:T.p.c});var qy=y+qh+4;if(n.attr)qy=addText('\\u2014 '+n.attr,{s:T.base-2,b:0,c:T.p.c,a:'left'},x+16,w-16,qy,8);return qy+10}
 if(n.t==='spacer'){return y+n.h}
 if(n.t==='plugin'){var py=y;for(var pi=0;pi<n.ops.length;pi++)py=lay(n.ops[pi],x,w,py);for(var pj=0;pj<n.c.length;pj++)py=lay(n.c[pj],x,w,py);return py}
 if(n.t==='box'){if(n.k==='nav'){var nx=x,ny=y;for(var i3=0;i3<n.c.length;i3++){var c=n.c[i3];if(c.t==='a'){var f4=font(T.base,0);cx.font=f4;var tw2=cx.measureText(c.x).width;if(nx+tw2>x+w&&nx>x){nx=x;ny+=T.base+14}items.push({k:'a',x:nx,y:ny,w:tw2,h:T.base+4,txt:c.x,font:f4});hits.push({x:nx,y:ny,w:tw2,h:T.base+4,kind:'a',n:c});nx+=tw2+20}else{ny=lay(c,x,w,ny);nx=x}}return ny+T.base+18}var by=y;for(var i4=0;i4<n.c.length;i4++)by=lay(n.c[i4],x,w,by);return by+8}
 return y}
function draw(){cx.setTransform(1,0,0,1,0,0);cx.fillStyle=T.bg;cx.fillRect(0,0,cv.width,cv.height);cx.setTransform(DPR,0,0,DPR,0,-scrollY*DPR);cx.textBaseline='top';
 for(var i=0;i<items.length;i++){var it=items[i];
  if(it.k==='tx'){cx.font=it.font;cx.fillStyle=it.color;for(var j=0;j<it.lines.length;j++)cx.fillText(it.lines[j].s,it.lines[j].x,it.lines[j].y)}
  else if(it.k==='bar'){cx.fillStyle=T.link;cx.fillRect(it.x,it.y,it.w,it.h)}
  else if(it.k==='a'){cx.font=it.font;cx.fillStyle=T.link;cx.fillText(it.txt,it.x,it.y);cx.fillRect(it.x,it.y+it.h-2,it.w,1)}
  else if(it.k==='btn'){rr(it.x,it.y,it.w,it.h,T.btnR);cx.fillStyle=T.btnBg;cx.fill();cx.font=it.font;cx.fillStyle=T.btnFg;var tw=cx.measureText(it.txt).width;cx.fillText(it.txt,it.x+(it.w-tw)/2,it.y+(it.h-T.base)/2)}
  else if(it.k==='img'){if(it.im.naturalWidth){cx.drawImage(it.im,it.x,it.y,it.w,it.h)}else{cx.fillStyle='#dddddd';cx.fillRect(it.x,it.y,it.w,it.h);cx.font=font(T.base-2,0);cx.fillStyle='#555555';cx.fillText(it.alt,it.x+8,it.y+8)}}
  else if(it.k==='vid'){var v=vidFor(it.n.src);cx.fillStyle='#000000';cx.fillRect(it.x,it.y,it.w,it.h);if(v.readyState>=2){cx.drawImage(v,it.x,it.y,it.w,it.h)}if(v.paused){cx.fillStyle='#ffffff';cx.beginPath();var px=it.x+it.w/2,py=it.y+it.h/2;cx.moveTo(px-14,py-18);cx.lineTo(px+18,py);cx.lineTo(px-14,py+18);cx.closePath();cx.fill();cx.font=font(T.base-2,0);cx.fillText('Video',it.x+8,it.y+8)}}
  else if(it.k==='in'){var foc=focusIdx>=0&&hits[focusIdx]&&hits[focusIdx].n===it.n;rr(it.x,it.y,it.w,it.h,6);cx.fillStyle='#ffffff';cx.fill();cx.lineWidth=foc?2:1;cx.strokeStyle=it.n.inv?'#d93025':foc?'#1a73e8':'#999999';cx.stroke();cx.font=font(T.base,0);var val=it.n.type==='PASSWORD'?String(it.n.v||'').replace(/./g,'\\u2022'):(it.n.v||'');if(val){cx.fillStyle='#111111';cx.fillText(val,it.x+10,it.y+11)}else if(it.n.ph){cx.fillStyle='#888888';cx.fillText(it.n.ph,it.x+10,it.y+11)}if(foc&&caretOn){cx.fillStyle='#111111';var cw2=cx.measureText(val).width;cx.fillRect(it.x+11+cw2,it.y+10,1,20)}}
 }
 if(focusIdx>=0&&hits[focusIdx]){var fh=hits[focusIdx];cx.lineWidth=2;cx.strokeStyle='#1a73e8';cx.strokeRect(fh.x-3,fh.y-3,fh.w+6,fh.h+6)}}
function hitAt(px,py){var y=py+scrollY;for(var i=hits.length-1;i>=0;i--){var h=hits[i];if(px>=h.x&&px<=h.x+h.w&&y>=h.y&&y<=h.y+h.h)return i}return -1}
function scrollToY(y){var ms=Math.max(0,contentH-H);scrollY=Math.max(0,Math.min(y,ms));draw()}
function ensureVisible(h){if(h.y<scrollY)scrollToY(h.y-10);else if(h.y+h.h>scrollY+H)scrollToY(h.y+h.h-H+10);else draw()}
function findForm(n){if(n.t==='form')return n;if(n.c){for(var i=0;i<n.c.length;i++){var f=findForm(n.c[i]);if(f)return f}}return null}
function submitForm(f){var ok=true;for(var i=0;i<f.c.length;i++){var c=f.c[i];if(c.t==='in'){c.inv=c.req&&!String(c.v||'').trim()?1:0;if(c.inv)ok=false}}if(ok){f.done=1;for(var j=0;j<f.c.length;j++){if(f.c[j].t==='in')f.c[j].v=''}layout()}draw()}
function activate(h){if(!h)return;var n=h.n;
 if(h.kind==='a'){location.assign(n.href);return}
 if(h.kind==='vid'){var v=vidFor(n.src);if(v.paused){v.play();(function loop(){draw();if(!v.paused)requestAnimationFrame(loop)})()}else{v.pause();draw()}return}
 if(h.kind==='btn'){if(n.sub){var f=findForm({c:S});if(f)submitForm(f);return}
  if(n.act==='OPEN_CONTACT'){var f2=findForm({c:S});if(f2&&formY>=0){scrollToY(formY-20);if(firstInput>=0){focusIdx=firstInput;ensureVisible(hits[focusIdx])}}else{location.assign('mailto:info@zee-developers.co.uk')}return}
  if(n.act==='SUBMIT_FORM'){var f3=findForm({c:S});if(f3)submitForm(f3)}}}
cv.addEventListener('click',function(e){var r=cv.getBoundingClientRect();var i=hitAt(e.clientX-r.left,e.clientY-r.top);focusIdx=i;if(i>=0)activate(hits[i]);draw()});
cv.addEventListener('mousemove',function(e){var r=cv.getBoundingClientRect();var i=hitAt(e.clientX-r.left,e.clientY-r.top);if(i!==hoverIdx){hoverIdx=i;cv.style.cursor=i>=0?'pointer':'default'}});
cv.addEventListener('wheel',function(e){e.preventDefault();scrollToY(scrollY+e.deltaY)},{passive:false});
var touchY=null;cv.addEventListener('touchstart',function(e){touchY=e.touches[0].clientY},{passive:true});
cv.addEventListener('touchmove',function(e){if(touchY===null)return;var y=e.touches[0].clientY;scrollToY(scrollY+(touchY-y));touchY=y;e.preventDefault()},{passive:false});
cv.addEventListener('keydown',function(e){
 if(e.key==='Tab'){e.preventDefault();if(!hits.length)return;focusIdx=e.shiftKey?(focusIdx<=0?hits.length-1:focusIdx-1):(focusIdx+1)%hits.length;ensureVisible(hits[focusIdx]);return}
 var h=focusIdx>=0?hits[focusIdx]:null;
 if(e.key==='Enter'){if(h&&h.kind==='in'){var f=findForm({c:S});if(f)submitForm(f)}else if(h){activate(h)}return}
 if(h&&h.kind==='in'){if(e.key==='Backspace'){h.n.v=String(h.n.v||'').slice(0,-1);h.n.inv=0;e.preventDefault();draw()}else if(e.key.length===1){h.n.v=String(h.n.v||'')+e.key;h.n.inv=0;draw()}return}
 if(e.key==='PageDown'){scrollToY(scrollY+H*0.9)}else if(e.key==='PageUp'){scrollToY(scrollY-H*0.9)}});
setInterval(function(){caretOn=!caretOn;if(focusIdx>=0&&hits[focusIdx]&&hits[focusIdx].kind==='in')draw()},530);
window.addEventListener('resize',function(){setup();layout();draw()});
setup();layout();draw();
`;

/* ------------------------------------------------------------------ */
/* Document assembly                                                   */
/* ------------------------------------------------------------------ */

// Shell-only CSS: canvas sizing reset + the visually-hidden mirror
// utility. No content is styled by CSS in this target.
const SHELL_CSS =
  "html,body{margin:0;padding:0;overflow:hidden}canvas{display:block}" +
  ".kelik-mirror{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap}";

const NOSCRIPT_CSS =
  "html,body{overflow:auto}.kelik-mirror{position:static;width:auto;height:auto;overflow:visible;clip:auto;clip-path:none;white-space:normal}";

export function generateCanvas(ast: ProgramNode, registry?: PluginRegistry): string {
  const page = ast.page;
  const headProps = page?.head?.props ?? [];

  const title = propString(headProps, "TITLE") ?? page?.name ?? "Kelik Website";
  const description = propString(headProps, "DESCRIPTION");
  const author = propString(headProps, "AUTHOR");
  const lang = langCode(propString(headProps, "LANGUAGE"));

  const scene = (page?.body?.children ?? []).map((c) => sceneNode(c, false, registry));
  const theme = buildTheme(ast);

  // JSON-LD structured data (fields omitted when absent).
  const ld: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: title,
  };
  if (description) ld.description = description;
  if (author) ld.author = { "@type": "Person", name: author };
  const jsonLd = JSON.stringify(ld).replace(/</g, "\\u003c");

  const heading = firstHeading(scene);
  const summary = heading
    ? `${title}: ${heading}`
    : description
      ? `${title}: ${description}`
      : title;

  const mirror = scene.map(mirrorNode).join("");

  let html = `<!DOCTYPE html><html lang="${lang}"><head>`;
  html += `<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">`;
  html += `<title>${escapeHtml(title)}</title>`;
  if (description) html += `<meta name="description" content="${escapeAttr(description)}">`;
  if (author) html += `<meta name="author" content="${escapeAttr(author)}">`;
  html += `<script type="application/ld+json">${jsonLd}</script>`;
  html += `<style>${SHELL_CSS}</style>`;
  html += `<noscript><style>${NOSCRIPT_CSS}</style></noscript>`;
  html += "</head><body>";
  html += `<canvas id="z" role="img" aria-label="${escapeAttr(summary)}" aria-describedby="kelik-text" tabindex="0"></canvas>`;
  html += `<div class="kelik-mirror" id="kelik-text">${mirror}</div>`;
  html += `<script>var S=${embedJson(scene)};var T=${embedJson(theme)};${RUNTIME}</script>`;
  html += "</body></html>";
  return html;
}
