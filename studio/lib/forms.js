/**
 * Working contact forms (spec 3.5).
 *
 * A FORM with ACTION delivers for real: the generated page POSTs
 * the fields as JSON to the endpoint, shows the success message
 * only after a confirmed 2xx response, and shows an honest error
 * otherwise. A honeypot field (bots fill it, humans never see it)
 * drops spam silently. A FORM without ACTION — or a Web3Forms
 * form whose KEY is missing/placeholder — refuses to send and
 * says so, instead of the old fake "received" message.
 *
 * This module is the single source for form configuration: the
 * HTML renderer, the canvas scene, the proof record and the
 * verifier all read the same FormConfig.
 */
import { getProp, walkBody } from "./ast.js";
export const WEB3FORMS_ENDPOINT = "https://api.web3forms.com/submit";
export const DEFAULT_FORM_SUCCESS = "Thank you! Your message has been received.";
export const DEFAULT_FORM_ERROR = "Sorry — your message could not be sent. Please try again or contact us directly.";
export const FORM_NOT_CONNECTED = "This form is not connected to an inbox yet, so your message was not sent.";
export const FORM_SENDING = "Sending…";
/** Honeypot field name (Web3Forms' convention; generic endpoints ignore it). */
export const HONEYPOT_FIELD = "botcheck";
function propText(node, name) {
    const prop = getProp(node.props ?? [], name);
    return prop && typeof prop.value === "string" ? prop.value : null;
}
function usableKey(raw) {
    if (raw === null)
        return null;
    const key = raw.trim();
    if (key === "" || /^(replace|your_|placeholder|changeme)/i.test(key))
        return null;
    return key;
}
export function formConfig(node) {
    const action = propText(node, "ACTION")?.trim() ?? null;
    const web3forms = action !== null && action.toLowerCase() === "web3forms";
    const endpoint = action === null ? null : web3forms ? WEB3FORMS_ENDPOINT : action;
    const key = web3forms ? usableKey(propText(node, "KEY")) : null;
    return {
        endpoint,
        web3forms,
        key,
        subject: propText(node, "SUBJECT"),
        success: propText(node, "SUCCESS") ?? DEFAULT_FORM_SUCCESS,
        error: propText(node, "ERROR") ?? DEFAULT_FORM_ERROR,
        configured: endpoint !== null && (!web3forms || key !== null),
    };
}
/** Every FORM on the page with its resolved config, in source order. */
export function pageForms(ast) {
    const forms = [];
    walkBody(ast.page?.body?.children ?? [], (node) => {
        if (node.kind === "Form")
            forms.push({ node, config: formConfig(node) });
    });
    return forms;
}
export function proofFormsClaim(ast) {
    const forms = pageForms(ast);
    if (forms.length === 0)
        return undefined;
    const hosts = new Set();
    for (const { config } of forms) {
        if (config.endpoint === null)
            continue;
        try {
            hosts.add(new URL(config.endpoint).host);
        }
        catch {
            /* semantic analysis rejects malformed endpoints upstream */
        }
    }
    return {
        count: forms.length,
        hosts: [...hosts].sort(),
        configured: forms.filter((f) => f.config.configured).length,
        honeypot: HONEYPOT_FIELD,
    };
}
/**
 * The HTML-target form runtime (spec 3.5). Fixed compiler-owned
 * string: intercepts .kelik-form submits, drops honeypot-filled
 * (bot) submissions silently, POSTs JSON, and reports success
 * only on a confirmed 2xx (for Web3Forms, its JSON success flag
 * must not be false). Unconfigured forms say so honestly.
 */
export const FORM_RUNTIME_JS = "document.querySelectorAll('.kelik-form').forEach(function(f){" +
    "var st=f.querySelector('.kelik-form-status');" +
    "function say(msg,ok){if(st){st.textContent=msg;st.setAttribute('data-kelik-state',ok?'ok':'error')}}" +
    "f.addEventListener('submit',function(e){e.preventDefault();" +
    "var hp=f.querySelector('[name=\"botcheck\"]');" +
    "if(hp&&hp.checked){f.reset();say(f.getAttribute('data-success')||'',true);return}" +
    "var ep=f.getAttribute('data-endpoint');" +
    "if(!ep||f.getAttribute('data-configured')!=='1'){say('This form is not connected to an inbox yet, so your message was not sent.',false);return}" +
    "var btn=f.querySelector('button[type=\"submit\"]');" +
    "if(btn)btn.disabled=true;say('Sending\\u2026',true);" +
    "var data={};new FormData(f).forEach(function(v,k){if(k!=='botcheck')data[k]=v});" +
    "var key=f.getAttribute('data-key');if(key)data.access_key=key;" +
    "var subj=f.getAttribute('data-subject');if(subj)data.subject=subj;" +
    "fetch(ep,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(data)})" +
    ".then(function(r){return r.text().then(function(t){var j=null;try{j=JSON.parse(t)}catch(x){}return{ok:r.ok,j:j}})})" +
    ".then(function(res){if(btn)btn.disabled=false;if(res.ok&&(!res.j||res.j.success!==false)){say(f.getAttribute('data-success')||'',true);f.reset()}else{say(f.getAttribute('data-error')||'',false)}})" +
    ".catch(function(){if(btn)btn.disabled=false;say(f.getAttribute('data-error')||'',false)});" +
    "})});";
//# sourceMappingURL=forms.js.map