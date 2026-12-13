/**
 * Live-Data runtime for the HTML target (spec 3.12).
 *
 * A fixed compiler-owned script, emitted only when the page
 * carries a live BIND binding. The page already shows the
 * build-time snapshot (real HTML — SEO, no-JS and first paint
 * are complete without this script). The runtime then:
 *
 *   1. fetches each live binding's collection JSON,
 *   2. validates every row against the typed FIELD schema
 *      (the same rules as the server-side write validator),
 *   3. swaps the rows in place in a single frame — the
 *      container's height is reserved first, so a same-count
 *      update shifts nothing.
 *
 * The backend is untrusted input: template HTML comes from the
 * compiler's own config (never from the backend), values are
 * assigned through textContent only, href/src substitutions
 * pass an allowlist (http/https/mailto/tel/relative), and any
 * malformed or schema-invalid payload is rejected wholesale —
 * the last good rows stay on screen. Fetch failures are silent
 * (the snapshot is the fallback); the container records its
 * state in data-kelik-live-state for observability.
 *
 * Freshness: stale-while-revalidate. The snapshot paints
 * immediately; the fetch revalidates in the background.
 * Responses carrying an ETag (or a `version` field in the
 * Kelik live envelope) are revalidated with If-None-Match;
 * REFRESH bindings revalidate on an interval. `window.KelikLive`
 * exposes refresh() and per-binding state for tooling/tests.
 */

import type { LiveBinding } from "./model.js";

/**
 * The live runtime script. Feature-gated: returns "" when no
 * binding is live, so static pages ship zero live bytes.
 */
export function buildLiveRuntime(bindings: LiveBinding[]): string {
  if (!bindings.some((b) => b.live)) return "";
  return LIVE_RUNTIME_JS;
}

const LIVE_RUNTIME_JS = `
(function(){
var cfgEl=document.getElementById('kelik-live-config');
if(!cfgEl)return;
var CFG;try{CFG=JSON.parse(cfgEl.textContent||'{}')}catch(e){return}
var bindings=(CFG&&CFG.bindings)||[];
var state={};
function fieldOk(f,v){
  var t=(v===undefined||v===null)?'':String(v).trim();
  if(f.rq&&t==='')return false;
  if(t==='')return true;
  switch(f.ty){
    case 'EMAIL':return /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(t);
    case 'NUMBER':return /^[+-]?(\\d+(\\.\\d+)?|\\.\\d+)([eE][+-]?\\d+)?$/.test(t);
    case 'MONEY':return /^[£$€]?\\d+(\\.\\d{1,2})?$/.test(t);
    case 'TEL':return /^\\+?[0-9][0-9\\s().-]{5,19}$/.test(t);
    case 'DATE':{var m=/^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(t);if(!m)return false;var d=new Date(Date.UTC(+m[1],+m[2]-1,+m[3]));return d.getUTCFullYear()===+m[1]&&d.getUTCMonth()===+m[2]-1&&d.getUTCDate()===+m[3]}
    case 'BOOL':return /^(true|false)$/i.test(t);
    case 'CHOICE':return !f.ch||f.ch.length===0||f.ch.indexOf(t)>=0;
    case 'URL':return urlOk(t);
    case 'IMAGE':{if(!urlOk(t))return false;var p=t.split(/[?#]/)[0];return /\\.(png|jpe?g|gif|webp|svg|avif)$/i.test(p)}
    default:return true;
  }
}
function urlOk(t){
  // Browsers strip tabs/newlines and leading C0 controls and treat
  // backslashes as slashes when resolving URLs, so "java\\tscript:…"
  // or "\\\\evil.example" would not mean what this check sees.
  // Reject any whitespace/control/backslash outright.
  if(/[\\s\\\\\\u0000-\\u001f\\u007f]/.test(t))return false;
  if(/^https?:\\/\\//i.test(t)){try{var u=new URL(t);return u.hostname!==''&&!u.username&&!u.password}catch(e){return false}}
  if(/^(mailto|tel):/i.test(t))return t.length>7;
  if(/^[a-z][a-z0-9+.-]*:/i.test(t))return false;
  if(/^\\/\\//.test(t))return false;
  return t!=='';
}
function parsePayload(payload,fields){
  var names={};fields.forEach(function(f){names[f.n]=1});
  function project(values){
    var row={};
    for(var i=0;i<fields.length;i++){var raw=values[fields[i].n];row[fields[i].n]=(raw===undefined||raw===null)?'':String(raw)}
    return row;
  }
  function fromRecords(records){
    var rows=[];
    for(var i=0;i<records.length;i++){
      var rec=records[i];
      if(!rec||typeof rec!=='object'||Array.isArray(rec))return null;
      if(rec.deleted===true||rec._deleted===true)continue;
      var values=(rec.fields&&typeof rec.fields==='object'&&!Array.isArray(rec.fields))?rec.fields:rec;
      rows.push(project(values));
    }
    return rows;
  }
  if(Array.isArray(payload))return fromRecords(payload);
  if(payload&&typeof payload==='object'){
    if(Array.isArray(payload.rows))return fromRecords(payload.rows);
    if(Array.isArray(payload.records))return fromRecords(payload.records);
  }
  return null;
}
function rowsValid(fields,rows){
  var names={};fields.forEach(function(f){names[f.n]=1});
  for(var i=0;i<rows.length;i++){
    var row=rows[i];
    for(var k in row){if(!names[k])return false}
    for(var j=0;j<fields.length;j++){if(!fieldOk(fields[j],row[fields[j].n]))return false}
  }
  return true;
}
function subst(text,row){
  return String(text).replace(/\\{\\{|\\{([a-z][a-z0-9_-]*)\\}/g,function(whole,name){
    if(whole==='{{')return '{';
    return row[name]!==undefined?row[name]:'';
  });
}
function cleanHref(v){
  if(/^[a-z][a-z0-9+.-]*:/i.test(v)||v.indexOf('//')===0||v.charAt(0)==='#')return v;
  var parts=v.split(/([?#].*)$/);var path=parts[0];var suffix=parts[1]||'';
  if(/(^|\\/)index\\.html?$/i.test(path))path=path.replace(/index\\.html?$/i,'');
  else if(/\\.html?$/i.test(path))path=path.replace(/\\.html?$/i,'')+'/';
  if(path.charAt(0)!=='/'&&location.pathname.length>1&&location.pathname.charAt(location.pathname.length-1)==='/')path='../'+path.replace(/^\\.\\//,'');
  return path+suffix;
}
function renderRows(binding,rows){
  var host=document.querySelector('[data-kelik-bind="'+binding.id+'"]');
  if(!host)return;
  var rowsEl=host.querySelector('[data-kelik-bind-rows]');
  var emptyEl=host.querySelector('[data-kelik-bind-empty]');
  if(!rowsEl)return;
  var parsed=new DOMParser().parseFromString(binding.tpl,"text/html");
  var tplRow=parsed.body.firstElementChild;
  var frag=document.createDocumentFragment();
  rows.forEach(function(row){
    var node=tplRow?document.importNode(tplRow,true):document.createElement("div");
    var walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
    var texts=[];var tn;
    while((tn=walker.nextNode()))texts.push(tn);
    texts.forEach(function(t){if(t.nodeValue.indexOf('{')>=0)t.nodeValue=subst(t.nodeValue,row)});
    // Include the template root itself (querySelectorAll only sees
    // descendants, so a root <a href="{url}"> would skip the check).
    // Every href/src — substituted or static — must pass urlOk, and
    // event-handler/srcdoc attributes never survive the swap: the
    // template is compiler-generated, but a tampered config must
    // not turn the row swap into a markup-injection sink. Values
    // themselves only ever land in text nodes / setAttribute.
    var all=[node].concat(Array.prototype.slice.call(node.querySelectorAll('*')));
    all.forEach(function(el){
      if(!el.attributes)return;
      Array.prototype.slice.call(el.attributes).forEach(function(a){
        if(/^on/i.test(a.name)||a.name==='srcdoc'||a.name==='formaction')el.removeAttribute(a.name);
      });
      ['href','src'].forEach(function(attr){
        var v=el.getAttribute(attr);
        if(v===null)return;
        var next=v.indexOf('{')>=0?subst(v,row):v;
        if(urlOk(next))el.setAttribute(attr,attr==='href'?cleanHref(next):next);else el.removeAttribute(attr);
      });
      ['alt','title','aria-label'].forEach(function(attr){
        var v=el.getAttribute(attr);
        if(v&&v.indexOf('{')>=0)el.setAttribute(attr,subst(v,row));
      });
    });
    frag.appendChild(node);
  });
  var h=rowsEl.offsetHeight;
  if(h>0)rowsEl.style.minHeight=h+'px';
  rowsEl.replaceChildren(frag);
  if(emptyEl)emptyEl.hidden=rows.length>0;
  host.setAttribute('data-kelik-live-rows',String(rows.length));
}
function fetchBinding(binding){
  if(!binding.live||!binding.url)return Promise.resolve(false);
  var st=state[binding.id]||(state[binding.id]={etag:'',version:'',rows:binding.snapshot,fresh:false});
  var headers={};
  if(binding.key){headers['apikey']=binding.key;headers['Authorization']='Bearer '+binding.key}
  if(st.etag)headers['If-None-Match']=st.etag;
  return fetch(binding.url,{headers:headers,cache:'no-cache'}).then(function(res){
    if(res.status===304)return false;
    if(!res.ok)throw new Error('live fetch '+res.status);
    var etag=res.headers.get('ETag')||'';
    return res.json().then(function(payload){
      var rows=parsePayload(payload,binding.fields);
      if(rows===null||!rowsValid(binding.fields,rows))return false;
      var version=(payload&&typeof payload==='object'&&typeof payload.version==='string')?payload.version:'';
      st.etag=etag;st.version=version;st.rows=rows;st.fresh=true;
      renderRows(binding,rows);
      var host=document.querySelector('[data-kelik-bind="'+binding.id+'"]');
      if(host)host.setAttribute('data-kelik-live-state','fresh');
      return true;
    });
  }).catch(function(){
    var host=document.querySelector('[data-kelik-bind="'+binding.id+'"]');
    if(host)host.setAttribute('data-kelik-live-state',st.fresh?'stale':'snapshot');
    return false;
  });
}
function refresh(id){
  var jobs=bindings.filter(function(b){return b.live&&(!id||b.id===id)}).map(fetchBinding);
  return Promise.all(jobs);
}
bindings.forEach(function(b){
  state[b.id]={etag:'',version:'',rows:b.snapshot,fresh:false};
});
window.KelikLive={refresh:refresh,state:state,bindings:bindings};
function start(){
  refresh();
  bindings.forEach(function(b){
    if(b.live&&b.refresh>0)setInterval(function(){fetchBinding(b)},b.refresh*1000);
  });
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
`.trim();

/**
 * Live-binding CSS (spec 3.12), shipped only when the page
 * carries a BIND. Rows reserve their height during a swap via
 * an inline min-height set by the runtime; the empty note is a
 * plain paragraph. No animation — content swaps are instant so
 * reduced-motion needs no special case. The rows default is a
 * :where() rule so a theme's k-bind-rows class (blog columns/gap)
 * overrides it.
 */
export const LIVE_CSS = [
  ":where(.k-bind-rows){display:grid;gap:20px}",
  ".k-bind-row{display:block;min-width:0}",
  ".k-bind-empty{margin:0}",
].join("");
