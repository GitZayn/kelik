/**
 * Live API runtime for published pages (3.20.24).
 *
 * The published site stays static (snapshot first paint, SEO,
 * no-JS fallback). When kelik.json carries "sql": { apiUrl }
 * — the public base URL of the owner's generated database API
 * — this small runtime fetches published content/products from
 * that API and updates the page in place, so Studio edits go
 * live with no rebuild and no redeploy. It carries no secrets:
 * the API URL is public, database credentials and the signing
 * secret live only in the API environment. Any fetch failure
 * keeps the last good static snapshot untouched.
 *
 * Hooks a page/theme can use:
 *   <article data-kelik-live-content="welcome">
 *     <h2 data-kelik-field="title">Snapshot title</h2>
 *     <p data-kelik-field="excerpt">…</p>
 *     <div data-kelik-field="body">…</div>
 *     <img data-kelik-field="photo" src="snapshot.jpg" alt="">
 *   </article>
 *   <div data-kelik-live-products></div>  (simple live cards)
 * A Kelik page emits the content hook with LIVECONTENT "slug".
 * Existing SHOP cards are updated by SKU (name/price/stock/
 * photo/description); a newly published simple product with no
 * card on the page is appended to the shop grid (or to a
 * data-kelik-live-products box when the page has one) so it can
 * be added to the cart; checkout posts to /live/orders through
 * the shop's order endpoint (set by the compiler).
 */
export declare function isLiveApiUrlAllowed(value: string): boolean;
export declare function liveApiScript(apiUrl: string): string;
