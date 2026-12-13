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
export declare function buildLiveRuntime(bindings: LiveBinding[]): string;
/**
 * Live-binding CSS (spec 3.12), shipped only when the page
 * carries a BIND. Rows reserve their height during a swap via
 * an inline min-height set by the runtime; the empty note is a
 * plain paragraph. No animation — content swaps are instant so
 * reduced-motion needs no special case. The rows default is a
 * :where() rule so a theme's k-bind-rows class (blog columns/gap)
 * overrides it.
 */
export declare const LIVE_CSS: string;
