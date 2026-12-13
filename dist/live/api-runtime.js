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
export function isLiveApiUrlAllowed(value) {
    const url = String(value || "").trim();
    // A public base URL only: no credentials, no query/fragment
    // (a "?token=…" would be published in every page and would
    // also break the "/live/…" suffix the runtime appends), no
    // backslashes or whitespace the URL parser would reinterpret.
    if (/[\s\\"'<>?#]/.test(url))
        return false;
    if (/^(password|secret|token|mysql|postgres|postgresql):/i.test(url))
        return false;
    if (/@/.test(url.replace(/^https?:\/\//i, "").split("/")[0] ?? ""))
        return false;
    return (/^https:\/\/[A-Za-z0-9.-]+(?::\d+)?(?:\/[A-Za-z0-9._~%/-]*)?$/i.test(url) ||
        /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/[A-Za-z0-9._~%/-]*)?$/i.test(url));
}
export function liveApiScript(apiUrl) {
    const base = JSON.stringify(String(apiUrl).replace(/\/+$/, ""));
    return `<script>(function(){var API=${base};function asset(v){if(!v||/^[a-z][a-z0-9+.-]*:/i.test(v)||v.indexOf("//")===0||v.charAt(0)==="/"||v.charAt(0)==="#")return v;return location.pathname.length>1&&location.pathname.charAt(location.pathname.length-1)==="/"? "../"+(v.indexOf("./")===0?v.slice(2):v):v}
function get(p){return fetch(API+p,{cache:"no-store",headers:{Accept:"application/json"}}).then(function(r){if(!r.ok)throw new Error(r.status);return r.json()})}
function money(minor){return "£"+(Number(minor||0)/100).toFixed(2)}
get("/live/content").then(function(data){var rows=(data&&data.content)||[];var by={};rows.forEach(function(r){by[r.slug||r.id]=r});
document.querySelectorAll("[data-kelik-live-content]").forEach(function(node){var row=by[node.getAttribute("data-kelik-live-content")];if(!row)return;
var fields=node.querySelectorAll("[data-kelik-field]");if(!fields.length){node.textContent=row.body||row.excerpt||row.title||node.textContent;return}
fields.forEach(function(f){var key=f.getAttribute("data-kelik-field");var value=row[key];if(value===undefined||value===null||value==="")return;
f.hidden=false;if(key==="photo"&&(f.tagName==="IMG")){f.src=asset(value)}else if(key==="photo"){f.style.backgroundImage="url("+JSON.stringify(asset(value))+")"}else{f.textContent=value}})});
document.dispatchEvent(new CustomEvent("kelik-live-content",{detail:{content:rows}}))}).catch(function(){});
get("/live/products").then(function(data){var rows=(data&&data.products)||[];
rows.forEach(function(p){document.querySelectorAll('[data-kelik-card="'+CSS.escape(p.sku||p.id)+'"]').forEach(function(card){
card.setAttribute("data-kelik-price-min",p.priceMinor);card.setAttribute("data-kelik-price-max",p.priceMinor);
card.setAttribute("data-kelik-instock",p.stock===null||p.stock===undefined||p.stock>0?"1":"0");
var name=card.querySelector(".k-shop-name,h3,h2");if(name&&p.name)name.textContent=p.name;
var desc=card.querySelector(".k-shop-desc,p");if(desc&&p.description)desc.textContent=p.description;
var img=card.querySelector("img");if(img&&p.photo)img.src=asset(p.photo);
card.querySelectorAll("[data-kelik-price-for]").forEach(function(n){n.textContent=money(p.priceMinor)});
var add=card.querySelector("[data-kelik-add]");if(add){var out=p.stock!==null&&p.stock!==undefined&&p.stock<=0;add.disabled=out;add.textContent=out?"Out of stock":"Add to cart"}})});
function liveCard(p){var card=document.createElement("article");card.className="k-shop-card k-live-product";card.setAttribute("data-kelik-card",p.sku||p.id);
card.setAttribute("data-kelik-price-min",p.priceMinor);card.setAttribute("data-kelik-price-max",p.priceMinor);
card.setAttribute("data-kelik-instock",p.stock===null||p.stock===undefined||p.stock>0?"1":"0");
if(p.photo){var img=document.createElement("img");img.className="k-shop-photo";img.src=asset(p.photo);img.alt=p.name||"";card.appendChild(img)}
var h=document.createElement("h3");h.className="k-shop-name";h.textContent=p.name||"";card.appendChild(h);
if(p.description){var d=document.createElement("p");d.className="k-shop-desc";d.textContent=p.description;card.appendChild(d)}
var price=document.createElement("p");price.className="k-shop-price";price.setAttribute("data-kelik-price-for",p.sku||p.id);price.textContent=money(p.priceMinor);card.appendChild(price);
var btn=document.createElement("button");btn.type="button";btn.className="k-shop-add";btn.setAttribute("data-kelik-add",p.sku||p.id);
var out=p.stock!==null&&p.stock!==undefined&&p.stock<=0;btn.disabled=out;btn.textContent=out?"Out of stock":"Add to cart";card.appendChild(btn);
return card}
var boxes=document.querySelectorAll("[data-kelik-live-products]");
if(boxes.length){boxes.forEach(function(box){box.innerHTML="";rows.forEach(function(p){box.appendChild(liveCard(p))})})}
else{var grid=document.querySelector("[data-kelik-shop] .k-shop-grid");if(grid){rows.forEach(function(p){
if(!document.querySelector('[data-kelik-card="'+CSS.escape(p.sku||p.id)+'"]'))grid.appendChild(liveCard(p))})}}
document.dispatchEvent(new CustomEvent("kelik-live-products",{detail:{products:rows}}))}).catch(function(){});
window.KelikLive={apiUrl:API,refresh:function(){location.reload()}}})();</script>`;
}
//# sourceMappingURL=api-runtime.js.map