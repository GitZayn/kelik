/**
 * `kelik verify` — recompute a proof record from the emitted file.
 *
 * The verifier trusts nothing in the proof: it extracts the record,
 * then re-derives every claim from the document itself (byte size,
 * gzip size, build hash, visible/mirror text hashes, request
 * count, ALT coverage, heading order, contrast pairs, budget and
 * badge) and compares. Flipping any content byte breaks the build
 * hash; tampering with any proof field breaks either its own claim
 * or the build hash (the normalisation zeroes only bytes/gzip/
 * build, so every other field is covered by the hash).
 *
 * Overall PASS means: the proof is present and self-consistent,
 * every claim recomputes exactly, the mirror is equivalent to the
 * visible content, and the budget (when one applies) is met — or
 * explicitly relaxed with a recorded reason (spec 3.10).
 * Accessibility findings inside the proof (a contrast pair below
 * 4.5, a skipped heading level) are reported claims: verification
 * passes when they recompute accurately, and the report shows
 * them — `kelik verify` proves the record is truthful, it does
 * not gate on WCAG perfection. A missing or malformed a11y
 * section, however, fails verification outright.
 */
import { type ProofRecord } from "./proof.js";
export interface VerifyClaim {
    name: string;
    ok: boolean;
    detail: string;
    expected?: unknown;
    actual?: unknown;
}
export interface VerifyReport {
    ok: boolean;
    /** Detected target of the document ("canvas" | "html" | null). */
    target: string | null;
    bytes: number;
    proof: ProofRecord | null;
    claims: VerifyClaim[];
}
/**
 * Re-derive the CUSTOM claim from a document's data-kelik-custom
 * markers (HTML iframe / canvas mirror placeholder), and check the
 * sandbox contract on the HTML target: every custom iframe carries
 * sandbox="allow-scripts" exactly (never allow-same-origin), a
 * srcdoc payload and a non-empty title. Canvas placeholders must
 * not carry an iframe at all — custom code never executes there.
 */
export declare function deriveCustom(doc: string, target: "canvas" | "html"): {
    count: number;
    names: string[];
    problems: string[];
};
/**
 * Re-derive the Safe Interactions claim (spec 3.6) from a
 * document's markers, mirroring interactions/model.ts inventory
 * semantics: count = ONCLICK controllers + widgets (tabs,
 * accordion, modal, countdown, openhours) + reveal elements.
 * The generated modal close button is not an author controller
 * and is excluded.
 */
export declare function deriveInteractions(doc: string, target: "canvas" | "html"): {
    kinds: string[];
    count: number;
};
/**
 * Re-derive the Effects claim (spec 3.11) from a document's
 * markers. HTML: data-kelik-fx kind tokens on host elements and
 * particle counts in data-fx-particles JSON. Canvas: "fx"
 * objects in the scene JSON (p/g/px/rv keys). The RELAXED
 * reasons themselves are covered by the build hash; verify
 * checks that over-budget usage carries reasons.
 */
export declare function deriveEffects(doc: string, target: "canvas" | "html"): {
    kinds: string[];
    count: number;
    particles?: [number, number];
};
/**
 * Re-derive the Live-Data bindings a document carries (spec
 * 3.12). HTML: the embedded #kelik-live-config JSON. Canvas:
 * bind nodes in the scene JSON. Each derived binding carries
 * the recomputed snapshot hash; snapshot rows are validated
 * against the embedded field specs, and live fetch URLs must
 * be https (http only for localhost). The runtime flag is
 * true exactly when the document carries the live runtime
 * (KelikLive on HTML, liveBindsOf on canvas).
 */
export declare function deriveLive(doc: string, target: "canvas" | "html"): {
    bindings: {
        id: string;
        table: string;
        live: boolean;
        rows: number;
        snapshot: string;
        fields: string[];
    }[];
    runtime: boolean;
    problems: string[];
};
/** Verify an emitted Kelik document against its embedded proof. */
export declare function verifyDocument(doc: string): VerifyReport;
