/**
 * Kelik Shop (spec 3.17): e-commerce constructs with guarantees.
 *
 * A SHOP block declares products, discount codes and checkout
 * routes. Kelik never sees card data and never holds money:
 * card checkout hands off to the merchant's own hosted payment
 * page (Stripe Payment Link / PayPal link configured in source —
 * public links only, never secret keys), Cash on Delivery and
 * WhatsApp order are built in, and an optional order endpoint
 * receives order JSON for the Studio orders inbox.
 *
 * Guarantees enforced by semantic analysis (KL3160-KL3165):
 * the price shown is the price charged (a CHECKOUTPRICE that
 * differs from PRICE fails the build), stock 0 renders
 * out-of-stock and cannot be ordered, totals arithmetic is
 * integer-pence exact, and a shop with no working checkout
 * route fails instead of shipping a dead checkout button.
 *
 * Multi-user foundation (spec 3.17): team roles owner/editor/
 * viewer with a server-side permission matrix (this module is
 * the single source of truth Studio and backends enforce), and
 * optional customer accounts where a customer only ever sees
 * their own orders. Guest checkout is always available.
 */

import type { Prop, ShopNode } from "./ast.js";

export interface ShopProduct {
  sku: string;
  name: string;
  /** Price in minor units (pence/cents), integer exact. */
  priceMinor: number;
  photo: string;
  alt: string;
  stock: number | null;
  description: string;
}

export interface ShopDiscount {
  code: string;
  percent: number | null;
  amountMinor: number | null;
}

export interface ShopConfig {
  id: string;
  currency: string;
  whatsapp: string;
  stripeLink: string;
  paypalLink: string;
  cod: boolean;
  orderEndpoint: string;
  accounts: boolean;
  /** Merchant backend auth endpoint (https); passwords go only there. */
  authEndpoint: string;
  products: ShopProduct[];
  discounts: ShopDiscount[];
}

function prop(props: Prop[], name: string): string | undefined {
  const found = props.find((p) => p.name.toUpperCase() === name);
  return typeof found?.value === "string" ? found.value : undefined;
}
function propBool(props: Prop[], name: string): boolean {
  const found = props.find((p) => p.name.toUpperCase() === name);
  if (!found) return false;
  if (typeof found.value === "boolean") return found.value;
  return String(found.value).trim().toUpperCase() !== "FALSE";
}

/** Parse "24", "24.5", "24.50" to minor units; null when malformed. */
export function parseMoneyMinor(raw: string): number | null {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(raw.trim());
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0") || 0);
}

export function formatMoney(currency: string, minor: number): string {
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  return `${sign}${currency}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export function shopConfigFromNode(node: ShopNode): ShopConfig {
  return {
    id: node.id,
    currency: prop(node.props, "CURRENCY") ?? "£",
    whatsapp: (prop(node.props, "WHATSAPP") ?? "").replace(/[^\d]/g, ""),
    stripeLink: prop(node.props, "STRIPE") ?? "",
    paypalLink: prop(node.props, "PAYPAL") ?? "",
    cod: propBool(node.props, "COD"),
    orderEndpoint: prop(node.props, "ORDERS") ?? "",
    accounts: propBool(node.props, "ACCOUNTS"),
    authEndpoint: prop(node.props, "AUTH") ?? "",
    products: node.products.map((p) => ({
      sku: p.sku,
      name: prop(p.props, "NAME") ?? p.sku,
      priceMinor: parseMoneyMinor(prop(p.props, "PRICE") ?? "") ?? 0,
      photo: prop(p.props, "PHOTO") ?? "",
      alt: prop(p.props, "ALT") ?? prop(p.props, "NAME") ?? p.sku,
      stock: /^\d+$/.test((prop(p.props, "STOCK") ?? "").trim())
        ? Number(prop(p.props, "STOCK"))
        : null,
      description: prop(p.props, "DESCRIPTION") ?? "",
    })),
    discounts: node.discounts.map((d) => ({
      code: d.code.toUpperCase(),
      percent: /^\d+(?:\.\d+)?$/.test((prop(d.props, "PERCENT") ?? "").trim())
        ? Number(prop(d.props, "PERCENT"))
        : null,
      amountMinor: parseMoneyMinor(prop(d.props, "AMOUNT") ?? ""),
    })),
  };
}

export interface CartLine {
  sku: string;
  qty: number;
}
export interface CartTotals {
  subtotalMinor: number;
  discountMinor: number;
  totalMinor: number;
  lines: { sku: string; name: string; qty: number; unitMinor: number; lineMinor: number }[];
}

/**
 * Exact cart arithmetic. Out-of-stock and unknown SKUs are
 * refused (never silently charged), quantities clamp to stock.
 */
export function cartTotals(
  config: ShopConfig,
  cart: CartLine[],
  discountCode?: string,
): CartTotals {
  const lines: CartTotals["lines"] = [];
  let subtotal = 0;
  for (const line of cart) {
    const product = config.products.find((p) => p.sku === line.sku);
    if (!product) throw new Error(`Unknown product "${line.sku}"`);
    if (product.stock !== null && product.stock <= 0) {
      throw new Error(`"${product.name}" is out of stock and cannot be ordered`);
    }
    let qty = Math.max(0, Math.floor(line.qty));
    if (product.stock !== null) qty = Math.min(qty, product.stock);
    if (qty === 0) continue;
    const lineMinor = product.priceMinor * qty;
    subtotal += lineMinor;
    lines.push({ sku: product.sku, name: product.name, qty, unitMinor: product.priceMinor, lineMinor });
  }
  let discount = 0;
  if (discountCode) {
    const found = config.discounts.find((d) => d.code === discountCode.trim().toUpperCase());
    if (found?.percent !== null && found?.percent !== undefined) {
      discount = Math.round((subtotal * found.percent) / 100);
    } else if (found?.amountMinor) {
      discount = Math.min(found.amountMinor, subtotal);
    }
  }
  return {
    subtotalMinor: subtotal,
    discountMinor: discount,
    totalMinor: Math.max(0, subtotal - discount),
    lines,
  };
}

/** WhatsApp order message carrying the full cart (built-in route). */
export function whatsappOrderUrl(config: ShopConfig, cart: CartLine[], discountCode?: string): string {
  const totals = cartTotals(config, cart, discountCode);
  const rows = totals.lines.map(
    (l) => `${l.qty} x ${l.name} — ${formatMoney(config.currency, l.lineMinor)}`,
  );
  if (totals.discountMinor > 0) {
    rows.push(`Discount — -${formatMoney(config.currency, totals.discountMinor)}`);
  }
  rows.push(`Total: ${formatMoney(config.currency, totals.totalMinor)}`);
  return `https://wa.me/${config.whatsapp}?text=${encodeURIComponent(`Hello, I would like to order:\n${rows.join("\n")}`)}`;
}

/**
 * Hard rule (Zain, 2026-12-12): we never hold users' data, API
 * keys or logins. Secret-key patterns must never appear in site
 * config or generated output — only publishable/public
 * identifiers and provider-hosted links. Merchant secret keys
 * stay in the merchant's own backend/hosting environment;
 * customer passwords and team roles live in the merchant's
 * chosen backend. There is no central Kelik database of shops,
 * orders or customers.
 */
export const SECRET_KEY_PATTERN =
  /\b(?:sk_live|sk_test|rk_live|rk_test|whsec)_[A-Za-z0-9]{8,}\b|\bAKIA[0-9A-Z]{16}\b|-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/;

export function containsSecretKey(text: string): boolean {
  return SECRET_KEY_PATTERN.test(text);
}

/* ---------------- Multi-user: team roles (spec 3.17) ---------------- */

export type TeamRole = "owner" | "editor" | "viewer";
export type TeamAction =
  | "view"
  | "edit-products"
  | "edit-content"
  | "manage-orders"
  | "manage-discounts"
  | "change-payments"
  | "change-settings"
  | "invite-users"
  | "publish";

/**
 * The permission matrix. Enforced server-side wherever a backend
 * exists (Studio API / Supabase policies generated from this same
 * table); the client only hides what the server would refuse.
 * Editor: products/content/orders/discounts, never payments or
 * settings. Viewer: read-only. Owner: everything.
 */
export const TEAM_PERMISSIONS: Record<TeamRole, TeamAction[]> = {
  owner: [
    "view", "edit-products", "edit-content", "manage-orders", "manage-discounts",
    "change-payments", "change-settings", "invite-users", "publish",
  ],
  editor: ["view", "edit-products", "edit-content", "manage-orders", "manage-discounts", "publish"],
  viewer: ["view"],
};

export function teamCan(role: TeamRole, action: TeamAction): boolean {
  return TEAM_PERMISSIONS[role]?.includes(action) ?? false;
}

export interface TeamMember {
  email: string;
  role: TeamRole;
  invitedBy: string;
  status: "invited" | "active";
}

/** Invite validation: only owners invite; one role per email per site. */
export function inviteTeamMember(
  members: TeamMember[],
  actor: TeamMember,
  email: string,
  role: TeamRole,
): TeamMember[] {
  if (!teamCan(actor.role, "invite-users")) {
    throw new Error("Only the site owner can invite team members");
  }
  const clean = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) throw new Error(`"${email}" is not a valid email`);
  if (members.some((m) => m.email === clean)) throw new Error(`${clean} is already on the team`);
  return [...members, { email: clean, role, invitedBy: actor.email, status: "invited" }];
}

/* ---------------- Multi-user: customer accounts ---------------- */

export interface ShopOrder {
  id: string;
  /** Customer account email, or null for guest checkout. */
  customerEmail: string | null;
  lines: CartTotals["lines"];
  totalMinor: number;
  status: "new" | "paid" | "shipped";
  method: "card" | "paypal" | "cod" | "whatsapp";
  createdAt: string;
}

/** A customer sees only their own orders — never anyone else's. */
export function ordersForCustomer(orders: ShopOrder[], email: string): ShopOrder[] {
  const clean = email.trim().toLowerCase();
  return orders.filter((o) => o.customerEmail?.toLowerCase() === clean);
}

/** Low-stock alert list for Studio (stock at or under threshold). */
export function lowStockProducts(config: ShopConfig, threshold = 3): ShopProduct[] {
  return config.products.filter((p) => p.stock !== null && p.stock <= threshold);
}

/* ---------------- Rendering ---------------- */

export function escapeShopHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
export function escapeShopAttr(s: string): string {
  return escapeShopHtml(s).replace(/"/g, "&quot;");
}

/** Visible text tokens of a rendered shop, in render order (mirror). */
export function shopVisibleTokens(config: ShopConfig): string[] {
  const tokens: string[] = ["Shop", "Cart (0)"];
  for (const p of config.products) {
    if (p.photo) tokens.push(p.alt);
    tokens.push(p.name);
    if (p.description) tokens.push(p.description);
    tokens.push(formatMoney(config.currency, p.priceMinor));
    if (p.stock !== null && p.stock <= 0) tokens.push("Out of stock");
    else tokens.push("Add to cart");
  }
  tokens.push("Your cart", "Your cart is empty.", "Discount code", "Apply");
  tokens.push("Subtotal", formatMoney(config.currency, 0));
  tokens.push("Total", formatMoney(config.currency, 0));
  tokens.push("Your name", "Your email", "Delivery address");
  if (config.stripeLink) tokens.push("Pay by card");
  if (config.paypalLink) tokens.push("Pay with PayPal");
  if (config.cod) tokens.push("Cash on delivery");
  if (config.whatsapp) tokens.push("Order on WhatsApp");
  if (config.accounts) {
    tokens.push(
      "Checkout as guest",
      "Sign in",
      "Create account",
      "Sign in for faster checkout and order history. Guest checkout is always available. Your password goes only to this shop's own backend — never to Kelik.",
      "Account email",
      "Password",
      "Sign in",
      "Create account",
      "Your orders",
    );
  }
  return tokens;
}

/**
 * Shop HTML shared by the HTML target and the canvas DOM panel.
 * Static first paint shows every product with its exact price;
 * the runtime (SHOP_RUNTIME_JS) wires cart/checkout. No-JS
 * visitors still see products, prices and the WhatsApp route.
 */
export function renderShopHtml(config: ShopConfig): string {
  const data = escapeShopAttr(JSON.stringify(config));
  const cards = config.products
    .map((p) => {
      const out = p.stock !== null && p.stock <= 0;
      return (
        `<article class="k-shop-card">` +
        (p.photo
          ? `<img class="k-shop-photo" src="${escapeShopAttr(p.photo)}" alt="${escapeShopAttr(p.alt)}" loading="lazy" decoding="async">`
          : "") +
        `<h3 class="k-shop-name">${escapeShopHtml(p.name)}</h3>` +
        (p.description ? `<p class="k-shop-desc">${escapeShopHtml(p.description)}</p>` : "") +
        `<p class="k-shop-price">${escapeShopHtml(formatMoney(config.currency, p.priceMinor))}</p>` +
        (out
          ? `<p class="k-shop-out">Out of stock</p>`
          : `<button type="button" class="k-shop-add" data-kelik-add="${escapeShopAttr(p.sku)}">Add to cart</button>`) +
        `</article>`
      );
    })
    .join("");
  const zero = escapeShopHtml(formatMoney(config.currency, 0));
  return (
    `<section class="k-shop" data-kelik-shop="${escapeShopAttr(config.id)}" data-kelik-shop-config="${data}">` +
    `<div class="k-shop-head"><h2>Shop</h2>` +
    `<button type="button" class="k-shop-cartbtn" data-kelik-cart-open>Cart (0)</button></div>` +
    `<div class="k-shop-grid">${cards}</div>` +
    `<div class="k-shop-checkout" data-kelik-checkout>` +
    `<h3>Your cart</h3>` +
    `<p class="k-shop-empty" data-kelik-cart-empty>Your cart is empty.</p>` +
    `<div class="k-shop-lines" data-kelik-cart-lines></div>` +
    `<label class="k-shop-field">Discount code<input type="text" data-kelik-discount autocomplete="off"></label>` +
    `<button type="button" class="k-shop-apply" data-kelik-apply>Apply</button>` +
    `<p class="k-shop-row">Subtotal</p><p class="k-shop-amount" data-kelik-subtotal>${zero}</p>` +
    `<p class="k-shop-row">Total</p><p class="k-shop-amount" data-kelik-total>${zero}</p>` +
    `<label class="k-shop-field">Your name<input type="text" data-kelik-name autocomplete="name"></label>` +
    `<label class="k-shop-field">Your email<input type="email" data-kelik-email autocomplete="email"></label>` +
    `<label class="k-shop-field">Delivery address<input type="text" data-kelik-address autocomplete="street-address"></label>` +
    `<div class="k-shop-pay">` +
    (config.stripeLink
      ? `<button type="button" class="k-shop-paybtn" data-kelik-pay="card">Pay by card</button>`
      : "") +
    (config.paypalLink
      ? `<button type="button" class="k-shop-paybtn" data-kelik-pay="paypal">Pay with PayPal</button>`
      : "") +
    (config.cod
      ? `<button type="button" class="k-shop-paybtn" data-kelik-pay="cod">Cash on delivery</button>`
      : "") +
    (config.whatsapp
      ? `<button type="button" class="k-shop-paybtn" data-kelik-pay="whatsapp">Order on WhatsApp</button>`
      : "") +
    `</div>` +
    (config.accounts
      ? `<div class="k-shop-accounts" data-kelik-accounts>` +
        `<div class="k-shop-acct-toggle" role="group" aria-label="Checkout account">` +
        `<button type="button" class="k-shop-acctbtn" data-kelik-acct-mode="guest" aria-pressed="true">Checkout as guest</button>` +
        `<button type="button" class="k-shop-acctbtn" data-kelik-acct-mode="signin" aria-pressed="false">Sign in</button>` +
        `<button type="button" class="k-shop-acctbtn" data-kelik-acct-mode="signup" aria-pressed="false">Create account</button>` +
        `</div>` +
        `<p class="k-shop-acct-note">Sign in for faster checkout and order history. Guest checkout is always available. Your password goes only to this shop's own backend — never to Kelik.</p>` +
        `<form class="k-shop-acct-form" data-kelik-acct-form hidden>` +
        `<label class="k-shop-field">Account email<input type="email" data-kelik-acct-email autocomplete="email" required></label>` +
        `<label class="k-shop-field">Password<input type="password" data-kelik-acct-password autocomplete="current-password" required minlength="8"></label>` +
        `<button type="submit" class="k-shop-paybtn" data-kelik-acct-submit>Sign in</button>` +
        `<button type="button" class="k-shop-paybtn" data-kelik-acct-signup hidden>Create account</button>` +
        `</form>` +
        `<div class="k-shop-myorders" data-kelik-my-orders hidden><p class="k-shop-myorders-title"><strong>Your orders</strong></p><div data-kelik-my-order-lines></div></div>` +
        `</div>`
      : "") +
    `<p class="k-shop-status" data-kelik-shop-status role="status"></p>` +
    `</div></section>`
  );
}

/** Shop CSS (8-point spacing, 44px tap targets, no click border). */
export const SHOP_CSS = [
  ".k-shop{max-width:1100px;margin:0 auto;padding:24px 16px;box-sizing:border-box}",
  ".k-shop *{box-sizing:border-box;min-width:0}",
  ".k-shop a{overflow-wrap:anywhere}",
  ".k-shop-head{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:24px}",
  ".k-shop-head h2{margin:0}",
  ".k-shop-cartbtn,.k-shop-add,.k-shop-apply,.k-shop-paybtn{min-height:44px;padding:12px 20px;border-radius:999px;border:2px solid currentColor;background:transparent;color:inherit;font:inherit;font-weight:700;cursor:pointer}",
  ".k-shop-cartbtn:focus-visible,.k-shop-add:focus-visible,.k-shop-apply:focus-visible,.k-shop-paybtn:focus-visible{outline:3px solid currentColor;outline-offset:2px}",
  ".k-shop-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(240px,100%),1fr));gap:24px}",
  ".k-shop-card{display:flex;flex-direction:column;gap:8px}",
  ".k-shop-photo{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:16px;display:block}",
  ".k-shop-name{margin:8px 0 0}",
  ".k-shop-desc{margin:0;overflow-wrap:anywhere}",
  ".k-shop-price{margin:0;font-weight:800;font-size:1.125rem}",
  ".k-shop-out{margin:0;font-weight:700;opacity:.65}",
  ".k-shop-add{margin-top:auto;align-self:flex-start}",
  ".k-shop-checkout{margin-top:40px;display:grid;gap:16px;max-width:560px}",
  ".k-shop-checkout h3{margin:0}",
  ".k-shop-lines{display:grid;gap:8px}",
  ".k-shop-line{display:flex;align-items:center;gap:8px;justify-content:space-between}",
  ".k-shop-line button{min-width:44px;min-height:44px;border-radius:999px;border:2px solid currentColor;background:transparent;color:inherit;font:inherit;cursor:pointer}",
  ".k-shop-field{display:grid;gap:8px;font-weight:600}",
  ".k-shop-field input{min-height:44px;padding:8px 12px;border-radius:12px;border:2px solid currentColor;background:transparent;color:inherit;font:inherit;width:100%}",
  ".k-shop-row{margin:0}",
  ".k-shop-amount{margin:0;font-weight:800}",
  ".k-shop-pay{display:flex;flex-wrap:wrap;gap:16px}",
  ".k-shop-status{margin:0;min-height:24px}",
  ".k-shop-accounts{display:grid;gap:16px}",
  ".k-shop-acct-toggle{display:flex;flex-wrap:wrap;gap:8px}",
  ".k-shop-acctbtn{min-height:44px;padding:8px 16px;border-radius:999px;border:2px solid currentColor;background:transparent;color:inherit;font:inherit;font-weight:700;cursor:pointer}",
  ".k-shop-acctbtn[aria-pressed='true']{text-decoration:underline;text-underline-offset:4px;border-width:3px}",
  ".k-shop-acctbtn:focus-visible{outline:3px solid currentColor;outline-offset:2px}",
  ".k-shop-acct-note{margin:0;overflow-wrap:anywhere}",
  ".k-shop-acct-form{display:grid;gap:16px}",
  ".k-shop-acct-form[hidden]{display:none}",
  ".k-shop-myorders-title{margin:0 0 8px}",
].join("");

/**
 * Cart/checkout runtime. Fixed compiler-owned string; shop data
 * arrives via the data-kelik-shop-config JSON attribute (public
 * config only — payment links, never secret keys). Totals use
 * the same integer-minor arithmetic the compiler verified.
 */
export const SHOP_RUNTIME_JS =
  "document.querySelectorAll('[data-kelik-shop]').forEach(function(root){" +
  "var cfg;try{cfg=JSON.parse(root.getAttribute('data-kelik-shop-config'))}catch(e){return}" +
  "var cart={};var discount='';" +
  "function money(m){var s=m<0?'-':'';m=Math.abs(m);return s+cfg.currency+Math.floor(m/100)+'.'+('0'+(m%100)).slice(-2)}" +
  "function totals(){var sub=0,lines=[];Object.keys(cart).forEach(function(sku){var p=null;cfg.products.forEach(function(x){if(x.sku===sku)p=x});if(!p||cart[sku]<=0)return;var q=cart[sku];if(p.stock!==null&&p.stock!==undefined)q=Math.min(q,p.stock);if(q<=0)return;sub+=p.priceMinor*q;lines.push({sku:sku,name:p.name,qty:q,unitMinor:p.priceMinor,lineMinor:p.priceMinor*q})});var disc=0;if(discount){cfg.discounts.forEach(function(d){if(d.code===discount){if(d.percent!==null&&d.percent!==undefined)disc=Math.round(sub*d.percent/100);else if(d.amountMinor)disc=Math.min(d.amountMinor,sub)}})}return{subtotalMinor:sub,discountMinor:disc,totalMinor:Math.max(0,sub-disc),lines:lines}}" +
  "function render(){var t=totals();var count=0;t.lines.forEach(function(l){count+=l.qty});root.querySelector('[data-kelik-cart-open]').textContent='Cart ('+count+')';" +
  "var box=root.querySelector('[data-kelik-cart-lines]');box.innerHTML='';" +
  "root.querySelector('[data-kelik-cart-empty]').style.display=t.lines.length?'none':'';" +
  "t.lines.forEach(function(l){var row=document.createElement('div');row.className='k-shop-line';" +
  "var label=document.createElement('span');label.textContent=l.qty+' x '+l.name+' — '+money(l.lineMinor);row.appendChild(label);" +
  "var minus=document.createElement('button');minus.type='button';minus.textContent='-';minus.setAttribute('aria-label','Remove one '+l.name);minus.addEventListener('click',function(){cart[l.sku]=Math.max(0,(cart[l.sku]||0)-1);render()});row.appendChild(minus);" +
  "var plus=document.createElement('button');plus.type='button';plus.textContent='+';plus.setAttribute('aria-label','Add one '+l.name);plus.addEventListener('click',function(){cart[l.sku]=(cart[l.sku]||0)+1;render()});row.appendChild(plus);" +
  "box.appendChild(row)});" +
  "root.querySelector('[data-kelik-subtotal]').textContent=money(t.subtotalMinor);" +
  "root.querySelector('[data-kelik-total]').textContent=money(t.totalMinor);return t}" +
  "root.querySelectorAll('[data-kelik-add]').forEach(function(btn){btn.addEventListener('click',function(){var sku=btn.getAttribute('data-kelik-add');cart[sku]=(cart[sku]||0)+1;render();root.querySelector('[data-kelik-checkout]').scrollIntoView({behavior:'smooth'})})});" +
  "root.querySelector('[data-kelik-cart-open]').addEventListener('click',function(){root.querySelector('[data-kelik-checkout]').scrollIntoView({behavior:'smooth'})});" +
  "root.querySelector('[data-kelik-apply]').addEventListener('click',function(){discount=root.querySelector('[data-kelik-discount]').value.trim().toUpperCase();var t=render();status(t.discountMinor>0?'Discount applied: -'+money(t.discountMinor):'That code did not match.')});" +
  "function status(msg){root.querySelector('[data-kelik-shop-status]').textContent=msg}" +
  "function order(method){var t=totals();if(!t.lines.length){status('Your cart is empty.');return null}" +
  "var o={id:'ord-'+Date.now().toString(36),customerEmail:(root.querySelector('[data-kelik-email]').value||'').trim()||null," +
  "name:root.querySelector('[data-kelik-name]').value,address:root.querySelector('[data-kelik-address]').value," +
  "lines:t.lines,subtotalMinor:t.subtotalMinor,discountMinor:t.discountMinor,totalMinor:t.totalMinor,total:money(t.totalMinor)," +
  "status:method==='cod'||method==='whatsapp'?'new':'new',method:method,createdAt:new Date().toISOString()};" +
  "if(cfg.orderEndpoint){fetch(cfg.orderEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(o)}).catch(function(){})}" +
  "try{var key='kelik-orders-'+cfg.id;var saved=JSON.parse(localStorage.getItem(key)||'[]');saved.push(o);localStorage.setItem(key,JSON.stringify(saved))}catch(e){}" +
  "return o}" +
  "root.querySelectorAll('[data-kelik-pay]').forEach(function(btn){btn.addEventListener('click',function(){var method=btn.getAttribute('data-kelik-pay');var o=order(method);if(!o)return;" +
  "if(method==='card'&&cfg.stripeLink){status('Taking you to secure card payment…');location.assign(cfg.stripeLink)}" +
  "else if(method==='paypal'&&cfg.paypalLink){status('Taking you to PayPal…');location.assign(cfg.paypalLink)}" +
  "else if(method==='whatsapp'&&cfg.whatsapp){var rows=o.lines.map(function(l){return l.qty+' x '+l.name+' — '+money(l.lineMinor)});if(o.discountMinor>0)rows.push('Discount — -'+money(o.discountMinor));rows.push('Total: '+money(o.totalMinor));location.assign('https://wa.me/'+cfg.whatsapp+'?text='+encodeURIComponent('Hello, I would like to order:\\n'+rows.join('\\n')))}" +
  "else if(method==='cod'){status('Order placed. Please keep '+money(o.totalMinor)+' ready for cash on delivery.');cart={};discount='';render()}" +
  "})});" +
  "var acct=root.querySelector('[data-kelik-accounts]');" +
  "if(acct){var form=acct.querySelector('[data-kelik-acct-form]');var mode='guest';" +
  "function myOrders(email){var box=acct.querySelector('[data-kelik-my-orders]');var lines=acct.querySelector('[data-kelik-my-order-lines]');lines.innerHTML='';var mine=[];try{var all=JSON.parse(localStorage.getItem('kelik-orders-'+cfg.id)||'[]');mine=all.filter(function(o){return o.customerEmail&&o.customerEmail.toLowerCase()===email.toLowerCase()})}catch(e){}" +
  "box.hidden=false;if(!mine.length){var p=document.createElement('p');p.textContent='No orders on this device yet for '+email+'.';lines.appendChild(p)}" +
  "mine.forEach(function(o){var p=document.createElement('p');p.textContent=o.id+' — '+(o.total||money(o.totalMinor))+' — '+o.status;lines.appendChild(p)})}" +
  "acct.querySelectorAll('[data-kelik-acct-mode]').forEach(function(btn){btn.addEventListener('click',function(){mode=btn.getAttribute('data-kelik-acct-mode');" +
  "acct.querySelectorAll('[data-kelik-acct-mode]').forEach(function(b){b.setAttribute('aria-pressed',b===btn?'true':'false')});" +
  "form.hidden=mode==='guest';" +
  "acct.querySelector('[data-kelik-acct-submit]').hidden=mode!=='signin';" +
  "acct.querySelector('[data-kelik-acct-signup]').hidden=mode!=='signup';" +
  "acct.querySelector('[data-kelik-acct-password]').setAttribute('autocomplete',mode==='signup'?'new-password':'current-password');" +
  "if(mode==='guest')status('Guest checkout — no account needed.');else status(mode==='signup'?'Create your account with this shop.':'Sign in to this shop.')})});" +
  "function auth(action){var email=acct.querySelector('[data-kelik-acct-email]').value.trim();var pw=acct.querySelector('[data-kelik-acct-password]').value;" +
  "if(!email||pw.length<8){status('Enter your email and a password of at least 8 characters.');return}" +
  "if(!cfg.authEndpoint){status('This shop has not connected its account backend yet, so accounts are not live here. Guest checkout below works now — your password was not stored anywhere.');acct.querySelector('[data-kelik-acct-password]').value='';return}" +
  "fetch(cfg.authEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'include',body:JSON.stringify({action:action,email:email,password:pw})}).then(function(r){acct.querySelector('[data-kelik-acct-password]').value='';" +
  "if(!r.ok){status('The shop backend could not '+(action==='signup'?'create that account':'sign you in')+'. Check your details or continue as guest.');return}" +
  "root.querySelector('[data-kelik-email]').value=email;status('Signed in as '+email+'. Guest checkout stays available any time.');myOrders(email)}).catch(function(){acct.querySelector('[data-kelik-acct-password]').value='';status('Could not reach the shop account backend. Guest checkout below still works.')})}" +
  "form.addEventListener('submit',function(ev){ev.preventDefault();auth('signin')});" +
  "acct.querySelector('[data-kelik-acct-signup]').addEventListener('click',function(){auth('signup')})}" +
  "render()});";
