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
import { type FormNode, type ProgramNode } from "./ast.js";
export declare const WEB3FORMS_ENDPOINT = "https://api.web3forms.com/submit";
export declare const DEFAULT_FORM_SUCCESS = "Thank you! Your message has been received.";
export declare const DEFAULT_FORM_ERROR = "Sorry \u2014 your message could not be sent. Please try again or contact us directly.";
export declare const FORM_NOT_CONNECTED = "This form is not connected to an inbox yet, so your message was not sent.";
export declare const FORM_SENDING = "Sending\u2026";
/** Honeypot field name (Web3Forms' convention; generic endpoints ignore it). */
export declare const HONEYPOT_FIELD = "botcheck";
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
export declare function formConfig(node: FormNode): FormConfig;
/** Every FORM on the page with its resolved config, in source order. */
export declare function pageForms(ast: ProgramNode): {
    node: FormNode;
    config: FormConfig;
}[];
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
    destinations?: {
        name: string;
        host: string;
        fields: string[];
    }[];
}
export declare function proofFormsClaim(ast: ProgramNode): ProofFormsClaim | undefined;
/** The data-destinations JSON the renderers emit for routed forms. */
export declare function destinationsAttr(config: FormConfig): string | null;
/**
 * The HTML-target form runtime (spec 3.5). Fixed compiler-owned
 * string: intercepts .kelik-form submits, drops honeypot-filled
 * (bot) submissions silently, POSTs JSON, and reports success
 * only on a confirmed 2xx (for Web3Forms, its JSON success flag
 * must not be false). Unconfigured forms say so honestly.
 */
export declare const FORM_RUNTIME_JS: string;
/**
 * The routed-delivery runtime (spec 3.10), emitted instead of
 * FORM_RUNTIME_JS when any form on the page declares
 * destinations: each destination receives only its routed
 * fields, and success requires every destination to confirm.
 * Legacy pages keep the smaller runtime above byte-for-byte.
 */
export declare const FORM_RUNTIME_ROUTED_JS: string;
/** True when any form on the page uses routed destinations. */
export declare function pageHasRoutedForms(ast: ProgramNode): boolean;
