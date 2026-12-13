/**
 * Working contact forms (spec 3.5).
 *
 * A FORM with ACTION delivers for real: the generated page POSTs
 * the fields as JSON to the endpoint, shows the success message
 * only after a confirmed 2xx response, and shows an honest error
 * otherwise. A honeypot field (bots fill it, humans never see it)
 * drops spam silently; a 3s resubmit cooldown blunts click-spam
 * (real rate limiting is the endpoint's job — there is no Kelik
 * server in this path) and fetches use credentials:'omit' so a
 * same-origin endpoint never receives cookies (no CSRF surface).
 * A FORM without ACTION — or a Web3Forms
 * form whose KEY is missing/placeholder — refuses to send and
 * says so, instead of the old fake "received" message.
 *
 * This module is the single source for form configuration: the
 * HTML renderer, the canvas scene, the proof record and the
 * verifier all read the same FormConfig.
 */

import { getProp, walkBody, type FormNode, type ProgramNode } from "./ast.js";

export const WEB3FORMS_ENDPOINT = "https://api.web3forms.com/submit";

export const DEFAULT_FORM_SUCCESS = "Thank you! Your message has been received.";
export const DEFAULT_FORM_ERROR =
  "Sorry — your message could not be sent. Please try again or contact us directly.";
export const FORM_NOT_CONNECTED =
  "This form is not connected to an inbox yet, so your message was not sent.";
export const FORM_SENDING = "Sending…";

/** Honeypot field name (Web3Forms' convention; generic endpoints ignore it). */
export const HONEYPOT_FIELD = "botcheck";

/** One named delivery destination (spec 3.10). */
export interface FormDestination {
  name: string;
  /** POST endpoint (the Web3Forms preset resolves to its API URL). */
  endpoint: string;
  web3forms: boolean;
  /** Field names (INPUT NAME values) routed to this destination. */
  fields: string[];
}

export interface FormConfig {
  /** POST endpoint, or null when the form has no ACTION. */
  endpoint: string | null;
  /** True when ACTION is the "web3forms" preset. */
  web3forms: boolean;
  /** Usable Web3Forms access key, or null (missing/placeholder). */
  key: string | null;
  subject: string | null;
  success: string;
  error: string;
  /** Endpoint present and (for Web3Forms) a usable key: the form can send. */
  configured: boolean;
  /**
   * Declared DESTINATIONs with their routed fields (spec 3.10),
   * including the implicit "action" destination when ACTION is
   * present and fields SEND to it. Empty for legacy forms.
   */
  destinations: FormDestination[];
  /** True when checked routing applies (DESTINATIONs declared or any SEND). */
  taintMode: boolean;
}

function propText(node: FormNode, name: string): string | null {
  const prop = getProp(node.props ?? [], name);
  return prop && typeof prop.value === "string" ? prop.value : null;
}

function usableKey(raw: string | null): string | null {
  if (raw === null) return null;
  const key = raw.trim();
  if (key === "" || /^(replace|your_|placeholder|changeme)/i.test(key)) return null;
  return key;
}

/** A destination endpoint the runtime may POST to (https, localhost, or the preset). */
function destinationEndpoint(raw: string): { endpoint: string; web3forms: boolean } | null {
  const value = raw.trim();
  if (value.toLowerCase() === "web3forms") return { endpoint: WEB3FORMS_ENDPOINT, web3forms: true };
  try {
    const url = new URL(value);
    const ok =
      url.protocol === "https:" ||
      (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
    return ok ? { endpoint: value, web3forms: false } : null;
  } catch {
    return null;
  }
}

export function formConfig(node: FormNode): FormConfig {
  const action = propText(node, "ACTION")?.trim() ?? null;
  const web3forms = action !== null && action.toLowerCase() === "web3forms";
  const endpoint = action === null ? null : web3forms ? WEB3FORMS_ENDPOINT : action;
  const rawKey = usableKey(propText(node, "KEY"));

  // Spec 3.10 destinations: declared DESTINATIONs plus the
  // implicit "action" destination. Fields route by SEND.
  const inputs: { name: string; send: string[] }[] = [];
  walkBody(node.children, (child) => {
    if (child.kind !== "Input") return;
    const nameProp = getProp(child.props, "NAME");
    const sendProp = getProp(child.props, "SEND");
    inputs.push({
      name: nameProp !== undefined && typeof nameProp.value === "string" ? nameProp.value : "field",
      send:
        sendProp !== undefined && typeof sendProp.value === "string"
          ? sendProp.value.split(",").map((n) => n.trim()).filter((n) => n !== "")
          : [],
    });
  });
  const destinations: FormDestination[] = [];
  const seenNames = new Set<string>();
  for (const prop of node.props ?? []) {
    if (prop.name !== "DESTINATION") continue;
    const name = typeof prop.arg === "string" ? prop.arg : "";
    if (!/^[a-z][a-z0-9-]*$/.test(name) || name === "action" || seenNames.has(name)) continue;
    const resolved = destinationEndpoint(typeof prop.value === "string" ? prop.value : "");
    if (resolved === null) continue;
    seenNames.add(name);
    destinations.push({
      name,
      endpoint: resolved.endpoint,
      web3forms: resolved.web3forms,
      fields: inputs.filter((i) => i.send.includes(name)).map((i) => i.name),
    });
  }
  const taintMode = destinations.length > 0 || inputs.some((i) => i.send.length > 0);
  if (taintMode && endpoint !== null) {
    destinations.push({
      name: "action",
      endpoint,
      web3forms,
      fields: inputs.filter((i) => i.send.includes("action")).map((i) => i.name),
    });
  }
  const anyWeb3Forms = web3forms || destinations.some((d) => d.web3forms);
  const key = anyWeb3Forms ? rawKey : null;
  const destinationsConfigured =
    destinations.length > 0 &&
    destinations.every((d) => !d.web3forms || key !== null) &&
    (endpoint === null || !web3forms || key !== null);
  return {
    endpoint,
    web3forms,
    key,
    subject: propText(node, "SUBJECT"),
    success: propText(node, "SUCCESS") ?? DEFAULT_FORM_SUCCESS,
    error: propText(node, "ERROR") ?? DEFAULT_FORM_ERROR,
    configured: taintMode
      ? destinationsConfigured
      : endpoint !== null && (!web3forms || key !== null),
    destinations,
    taintMode,
  };
}

/** Every FORM on the page with its resolved config, in source order. */
export function pageForms(ast: ProgramNode): { node: FormNode; config: FormConfig }[] {
  const forms: { node: FormNode; config: FormConfig }[] = [];
  walkBody(ast.page?.body?.children ?? [], (node) => {
    if (node.kind === "Form") forms.push({ node, config: formConfig(node) });
  });
  return forms;
}

export interface ProofFormsClaim {
  /** Number of FORM blocks on the page. */
  count: number;
  /** Endpoint hosts the forms POST to (sorted, unique; [] when none). */
  hosts: string[];
  /** Forms that can actually send (endpoint + usable key). */
  configured: number;
  /** The honeypot field name every form carries. */
  honeypot: string;
  /**
   * Declared destinations across all forms (spec 3.10): name,
   * endpoint host, routed field names (sorted by name, then host).
   * Absent when no form routes fields; verify recomputes it from
   * the document's data-destinations attributes / scene dst lists.
   */
  destinations?: { name: string; host: string; fields: string[] }[];
}

export function proofFormsClaim(ast: ProgramNode): ProofFormsClaim | undefined {
  const forms = pageForms(ast);
  if (forms.length === 0) return undefined;
  const hosts = new Set<string>();
  const destinations: { name: string; host: string; fields: string[] }[] = [];
  for (const { config } of forms) {
    const endpoints = new Set<string>();
    if (config.endpoint !== null) endpoints.add(config.endpoint);
    for (const d of config.destinations) endpoints.add(d.endpoint);
    for (const endpoint of endpoints) {
      try {
        hosts.add(new URL(endpoint).host);
      } catch {
        /* semantic analysis rejects malformed endpoints upstream */
      }
    }
    for (const d of config.destinations) {
      let host = "";
      try {
        host = new URL(d.endpoint).host;
      } catch {
        /* semantic analysis rejects malformed endpoints upstream */
      }
      destinations.push({ name: d.name, host, fields: [...d.fields] });
    }
  }
  destinations.sort((a, b) =>
    a.name === b.name ? a.host.localeCompare(b.host) : a.name.localeCompare(b.name),
  );
  return {
    count: forms.length,
    hosts: [...hosts].sort(),
    configured: forms.filter((f) => f.config.configured).length,
    honeypot: HONEYPOT_FIELD,
    // Absent when no form routes fields (canonical empty claim).
    ...(destinations.length > 0 ? { destinations } : {}),
  };
}

/** The data-destinations JSON the renderers emit for routed forms. */
export function destinationsAttr(config: FormConfig): string | null {
  if (!config.taintMode || config.destinations.length === 0) return null;
  return JSON.stringify(
    config.destinations.map((d) => ({
      n: d.name,
      u: d.endpoint,
      f: d.fields,
      ...(d.web3forms ? { w: 1 } : {}),
    })),
  );
}

/**
 * The HTML-target form runtime (spec 3.5). Fixed compiler-owned
 * string: intercepts .kelik-form submits, drops honeypot-filled
 * (bot) submissions silently, POSTs JSON, and reports success
 * only on a confirmed 2xx (for Web3Forms, its JSON success flag
 * must not be false). Unconfigured forms say so honestly.
 */
export const FORM_RUNTIME_JS =
  "document.querySelectorAll('.kelik-form').forEach(function(f){" +
  "var st=f.querySelector('.kelik-form-status');" +
  "function say(msg,ok){if(st){st.textContent=msg;st.setAttribute('data-kelik-state',ok?'ok':'error')}}" +
  "f.addEventListener('submit',function(e){e.preventDefault();" +
  "var hp=f.querySelector('[name=\"botcheck\"]');" +
  "if(hp&&hp.checked){f.reset();say(f.getAttribute('data-success')||'',true);return}" +
  "var now=Date.now();if(f._kelikLast&&now-f._kelikLast<3000){say('Please wait a few seconds before sending again.',false);return}f._kelikLast=now;" +
  "var ep=f.getAttribute('data-endpoint');" +
  "if(!ep||f.getAttribute('data-configured')!=='1'){say('This form is not connected to an inbox yet, so your message was not sent.',false);return}" +
  "var btn=f.querySelector('button[type=\"submit\"]');" +
  "if(btn)btn.disabled=true;say('Sending\\u2026',true);" +
  "var data={};new FormData(f).forEach(function(v,k){if(k!=='botcheck')data[k]=v});" +
  "var key=f.getAttribute('data-key');if(key)data.access_key=key;" +
  "var subj=f.getAttribute('data-subject');if(subj)data.subject=subj;" +
  "fetch(ep,{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(data)})" +
  ".then(function(r){return r.text().then(function(t){var j=null;try{j=JSON.parse(t)}catch(x){}return{ok:r.ok,j:j}})})" +
  ".then(function(res){if(btn)btn.disabled=false;if(res.ok&&(!res.j||res.j.success!==false)){say(f.getAttribute('data-success')||'',true);f.reset();try{f.dispatchEvent(new CustomEvent('kelik:form-success',{bubbles:true}))}catch(e){}}else{say(f.getAttribute('data-error')||'',false)}})" +
  ".catch(function(){if(btn)btn.disabled=false;say(f.getAttribute('data-error')||'',false)});" +
  "})});";

/**
 * The routed-delivery runtime (spec 3.10), emitted instead of
 * FORM_RUNTIME_JS when any form on the page declares
 * destinations: each destination receives only its routed
 * fields, and success requires every destination to confirm.
 * Legacy pages keep the smaller runtime above byte-for-byte.
 */
export const FORM_RUNTIME_ROUTED_JS =
  "document.querySelectorAll('.kelik-form').forEach(function(f){" +
  "var st=f.querySelector('.kelik-form-status');" +
  "function say(msg,ok){if(st){st.textContent=msg;st.setAttribute('data-kelik-state',ok?'ok':'error')}}" +
  "f.addEventListener('submit',function(e){e.preventDefault();" +
  "var hp=f.querySelector('[name=\"botcheck\"]');" +
  "if(hp&&hp.checked){f.reset();say(f.getAttribute('data-success')||'',true);return}" +
  "var now=Date.now();if(f._kelikLast&&now-f._kelikLast<3000){say('Please wait a few seconds before sending again.',false);return}f._kelikLast=now;" +
  "var ep=f.getAttribute('data-endpoint');" +
  "var dsts=null;try{dsts=JSON.parse(f.getAttribute('data-destinations')||'null')}catch(x){}" +
  "if(f.getAttribute('data-configured')!=='1'||(!ep&&!(dsts&&dsts.length))){say('This form is not connected to an inbox yet, so your message was not sent.',false);return}" +
  "var btn=f.querySelector('button[type=\"submit\"]');" +
  "if(btn)btn.disabled=true;say('Sending\\u2026',true);" +
  "var all={};new FormData(f).forEach(function(v,k){if(k!=='botcheck')all[k]=v});" +
  "var key=f.getAttribute('data-key');var subj=f.getAttribute('data-subject');" +
  "function send(u,data){return fetch(u,{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(data)})" +
  ".then(function(r){return r.text().then(function(t){var j=null;try{j=JSON.parse(t)}catch(x){}return r.ok&&(!j||j.success!==false)})})}" +
  "var jobs;" +
  "if(dsts&&dsts.length){jobs=dsts.map(function(d){var data={};(d.f||[]).forEach(function(k){if(k in all)data[k]=all[k]});if(d.w){if(key)data.access_key=key;if(subj)data.subject=subj}return send(d.u,data)})}" +
  "else{var data={};for(var k in all)data[k]=all[k];if(key)data.access_key=key;if(subj)data.subject=subj;jobs=[send(ep,data)]}" +
  "Promise.all(jobs).then(function(oks){if(btn)btn.disabled=false;if(oks.every(function(o){return o})){say(f.getAttribute('data-success')||'',true);f.reset();try{f.dispatchEvent(new CustomEvent('kelik:form-success',{bubbles:true}))}catch(e){}}else{say(f.getAttribute('data-error')||'',false)}})" +
  ".catch(function(){if(btn)btn.disabled=false;say(f.getAttribute('data-error')||'',false)});" +
  "})});";

/** True when any form on the page uses routed destinations. */
export function pageHasRoutedForms(ast: ProgramNode): boolean {
  return pageForms(ast).some(({ config }) => config.taintMode);
}
