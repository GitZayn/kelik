/**
 * Kelik Shop (spec 3.17, extended 3.19): e-commerce constructs
 * with guarantees.
 *
 * Layer boundary (Zain, 2026-12-12): SHOP / PRODUCT / VARIATION /
 * SHIPPING / TAX / CHECKOUTFIELD / FXRATE are Kelik *language*
 * constructs — grammar, compiler guarantees, MCP and CLI. The
 * visual shop management UI (products, orders, customers,
 * reports, refunds) belongs to Kelik CMS/Studio, built on the
 * language, and lives in src/studio/shop.ts over this same model.
 *
 * A SHOP block declares products (simple, variable, grouped,
 * external, virtual, downloadable), categories/tags, discount
 * codes, shipping zones/methods/classes, tax rates/classes,
 * checkout fields, display currencies and checkout routes. Kelik
 * never sees card data and never holds money: card checkout
 * hands off to the merchant's own hosted payment page (public
 * links only, never secret keys), Cash on Delivery and WhatsApp
 * order are built in, and optional merchant-backend endpoints
 * receive orders, reviews, download-link requests, refund
 * requests, status mail and abandoned-cart snapshots. No shop,
 * order or customer data is stored by Kelik.
 *
 * Guarantees enforced by semantic analysis (KL3160-KL3172) and
 * by the exact arithmetic below: the price shown is the price
 * charged (a CHECKOUTPRICE that differs from PRICE — product or
 * variation — fails the build), per-variation stock 0 renders
 * out-of-stock and cannot be ordered, totals including discount,
 * shipping and tax are integer-minor exact, a downloadable
 * product without a merchant download endpoint fails instead of
 * promising a file nobody can deliver, and a shop with no
 * working checkout route fails instead of shipping a dead
 * checkout button.
 *
 * Multi-user foundation (spec 3.17): team roles owner/editor/
 * viewer with a server-side permission matrix (this module is
 * the single source of truth Studio and backends enforce), and
 * optional customer accounts where a customer only ever sees
 * their own orders. Guest checkout is always available.
 */
import type { ShopNode } from "./ast.js";
export interface ShopAttribute {
    name: string;
    values: string[];
    visible: boolean;
}
export interface ShopVariation {
    sku: string;
    /** Attribute name -> chosen value, e.g. { Size: "M", Colour: "Red" }. */
    options: Record<string, string>;
    priceMinor: number;
    salePriceMinor: number | null;
    stock: number | null;
    photo: string;
    alt: string;
    description: string;
    weightGrams: number | null;
    shippingClass: string;
    taxClass: string;
    virtual: boolean;
    downloadable: boolean;
    downloadId: string;
    backorders: boolean;
}
export type ShopProductType = "simple" | "variable" | "grouped" | "external";
export interface ShopProduct {
    sku: string;
    name: string;
    /** Price in minor units (pence/cents), integer exact. 0 for variable/grouped parents. */
    priceMinor: number;
    photo: string;
    alt: string;
    stock: number | null;
    description: string;
    type?: ShopProductType;
    salePriceMinor?: number | null;
    saleFrom?: string;
    saleTo?: string;
    categories?: string[];
    tags?: string[];
    attributes?: ShopAttribute[];
    variations?: ShopVariation[];
    weightGrams?: number | null;
    shippingClass?: string;
    taxClass?: string;
    /** "taxable" (default), "shipping" (tax only via shipping), "none". */
    taxStatus?: "taxable" | "shipping" | "none";
    virtual?: boolean;
    downloadable?: boolean;
    /** Merchant-backend file id — never a public file URL. */
    downloadId?: string;
    related?: string[];
    upsell?: string[];
    crossSell?: string[];
    featured?: boolean;
    backorders?: boolean;
    lowStockThreshold?: number | null;
    soldIndividually?: boolean;
    /** SKUs inside a grouped product. */
    group?: string[];
    externalUrl?: string;
    externalButton?: string;
}
export interface ShopDiscount {
    code: string;
    percent: number | null;
    amountMinor: number | null;
    expires?: string;
    minSpendMinor?: number | null;
    maxSpendMinor?: number | null;
    /** Enforced by the merchant backend (usage lives there, not in Kelik). */
    usageLimit?: number | null;
    /** Restrict to these product SKUs (empty = all). */
    products?: string[];
    /** Restrict to these categories (empty = all). */
    categories?: string[];
    freeShipping?: boolean;
}
export type ShippingMethodType = "flat" | "free" | "pickup" | "weight";
export interface ShopShippingMethod {
    id: string;
    /** Zone name this method belongs to, e.g. "UK". */
    zone: string;
    name: string;
    type: ShippingMethodType;
    /** Country codes (ISO, uppercase); "*" or empty = everywhere. */
    countries: string[];
    /** Postcode prefixes; empty = whole zone. */
    postcodes: string[];
    priceMinor: number;
    /** Free shipping at/above this merchandise total (after discount). */
    freeOverMinor: number | null;
    /** Weight methods: charge per started kilogram. */
    perKgMinor: number | null;
    /** Only for carts containing this shipping class (empty = any). */
    shippingClass: string;
    /** Extra fee per unit of shippingClass in the cart. */
    classFeeMinor: number | null;
    taxable: boolean;
    taxClass: string;
}
export interface ShopTaxRate {
    id: string;
    name: string;
    /** Tax class this rate applies to, e.g. "standard". */
    taxClass: string;
    /** Rate in basis points: 20% = 2000, 5.5% = 550. Integer exact. */
    rateBps: number;
    countries: string[];
    postcodes: string[];
    /** Compound rates apply on top of earlier rates for the class. */
    compound: boolean;
    /** Also tax shipping at this rate when the method is taxable. */
    onShipping: boolean;
}
export interface ShopCheckoutField {
    id: string;
    label: string;
    type: "text" | "email" | "tel" | "textarea" | "select" | "checkbox" | "date";
    required: boolean;
    placeholder: string;
    options: string[];
}
export interface ShopFxRate {
    /** ISO currency code, e.g. "USD". Display only — charging stays base. */
    code: string;
    symbol: string;
    /** Merchant-set rate: 1 base major unit = rate display major units. */
    rate: string;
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
    /** ISO code of the base (charged) currency, e.g. "GBP". */
    currencyCode?: string;
    storeName?: string;
    /** Default checkout country (ISO) for shipping/tax zones. */
    country?: string;
    /** TRUE when entered prices already include tax. */
    taxIncluded?: boolean;
    /** Show prices including or excluding tax. */
    taxDisplay?: "incl" | "excl";
    shipping?: ShopShippingMethod[];
    taxes?: ShopTaxRate[];
    checkoutFields?: ShopCheckoutField[];
    fxRates?: ShopFxRate[];
    /** Merchant backend endpoints (https). Data goes only there. */
    reviewsEndpoint?: string;
    downloadsEndpoint?: string;
    refundsEndpoint?: string;
    /** Merchant mail endpoint (SMTP settings live in that backend). */
    mailEndpoint?: string;
    abandonedEndpoint?: string;
    /** Hours before an abandoned-cart reminder is due. */
    abandonedDelayHours?: number;
    /** Author/theme classes from the SHOP CLASS prop, rendered on the shop section. */
    className?: string;
}
/** Parse "24", "24.5", "24.50" to minor units; null when malformed. */
export declare function parseMoneyMinor(raw: string): number | null;
export declare function formatMoney(currency: string, minor: number): string;
/** Parse a percent string ("20", "5.5", "8.875") to basis points, integer exact. */
export declare function parseRateBps(raw: string): number | null;
export declare function shopConfigFromNode(node: ShopNode): ShopConfig;
/** "Size=M; Colour=Red" -> { Size: "M", Colour: "Red" }. */
export declare function parseVariationOptions(raw: string): Record<string, string>;
export declare function variationLabel(variation: ShopVariation): string;
/** Find the variation matching a full attribute selection, if any. */
export declare function findVariation(product: ShopProduct, selection: Record<string, string>): ShopVariation | null;
/** Effective unit price: sale price inside its window, else regular. */
export declare function effectivePriceMinor(item: {
    priceMinor: number;
    salePriceMinor?: number | null;
    saleFrom?: string;
    saleTo?: string;
}, now?: Date): number;
export declare function productPriceRangeMinor(product: ShopProduct, now?: Date): {
    minMinor: number;
    maxMinor: number;
};
export declare function productInStock(product: ShopProduct): boolean;
export interface ProductFilter {
    query?: string;
    category?: string;
    tag?: string;
    attributeName?: string;
    attributeValue?: string;
    inStockOnly?: boolean;
    featuredOnly?: boolean;
    minPriceMinor?: number;
    maxPriceMinor?: number;
    sort?: "featured" | "name" | "price-asc" | "price-desc" | "newest";
}
export declare function shopCategories(config: ShopConfig): string[];
export declare function shopTags(config: ShopConfig): string[];
export declare function filterProducts(config: ShopConfig, filter?: ProductFilter): ShopProduct[];
/**
 * Linked products. RELATED falls back to same-category products
 * when the merchant did not pick any; UPSELL/CROSSSELL are
 * explicit only. Self-references and unknown SKUs never render.
 */
export declare function linkedProducts(config: ShopConfig, sku: string, kind: "related" | "upsell" | "crossSell", limit?: number): ShopProduct[];
/** Parse a decimal rate string to an exact rational. */
export declare function parseDecimalRational(raw: string): {
    num: number;
    den: number;
} | null;
/**
 * Convert minor units at a merchant-set display rate, integer
 * exact (round half up). Display only: the charged amount is
 * always the base-currency total — the page says so.
 */
export declare function convertMinor(minor: number, rate: string): number;
export declare function displayMoney(config: ShopConfig, minor: number, code?: string): string;
export interface CartLine {
    sku: string;
    qty: number;
    /** Required when the product has variations. */
    variationSku?: string;
}
export interface CartLineTotal {
    sku: string;
    variationSku: string;
    name: string;
    /** "Size: M, Colour: Red" for variations, "" otherwise. */
    optionsLabel: string;
    qty: number;
    unitMinor: number;
    lineMinor: number;
    categories: string[];
    taxClass: string;
    taxStatus: "taxable" | "shipping" | "none";
    virtual: boolean;
    downloadable: boolean;
    downloadId: string;
    weightGrams: number;
    shippingClass: string;
    backorder: boolean;
}
export interface TaxLineTotal {
    id: string;
    name: string;
    taxClass: string;
    rateBps: number;
    /** Taxable base the rate was applied to (after discount). */
    baseMinor: number;
    taxMinor: number;
    /** True when the tax is already inside entered prices. */
    included: boolean;
}
export interface CartTotals {
    subtotalMinor: number;
    discountMinor: number;
    shippingMinor: number;
    shippingMethodId: string;
    shippingName: string;
    /** Total tax; added on top only when prices exclude tax. */
    taxMinor: number;
    taxLines: TaxLineTotal[];
    totalMinor: number;
    totalWeightGrams: number;
    requiresShipping: boolean;
    lines: CartLineTotal[];
}
export interface CartOptions {
    country?: string;
    postcode?: string;
    shippingMethodId?: string;
    now?: Date;
    /** Prior uses of the discount code (merchant backend count). */
    discountUsageCount?: number;
}
/** Shipping methods a cart may choose, priced, cheapest first. */
export declare function shippingQuotes(config: ShopConfig, lines: CartLineTotal[], merchandiseMinor: number, options?: CartOptions): {
    method: ShopShippingMethod;
    priceMinor: number;
}[];
/**
 * Price as displayed for one unit, honouring tax display mode:
 * entered incl + display excl shows the net; entered excl +
 * display incl shows gross (at the default-country rate).
 * The charged total never depends on display mode.
 */
export declare function displayPriceMinor(config: ShopConfig, unitMinor: number, taxClass?: string, taxStatus?: ShopProduct["taxStatus"], options?: CartOptions): number;
/**
 * Exact cart arithmetic. Out-of-stock, unknown and
 * variation-less lines are refused (never silently charged),
 * quantities clamp to stock (backorders excepted), discount
 * restrictions/expiry/min-spend are honoured, and the grand
 * total is subtotal - discount + shipping + tax (tax added
 * only when entered prices exclude it) — all integer minor.
 */
export declare function cartTotals(config: ShopConfig, cart: CartLine[], discountCode?: string, options?: CartOptions): CartTotals;
/** WhatsApp order message carrying the full cart (built-in route). */
export declare function whatsappOrderUrl(config: ShopConfig, cart: CartLine[], discountCode?: string, options?: CartOptions): string;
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
export declare const SECRET_KEY_PATTERN: RegExp;
export declare function containsSecretKey(text: string): boolean;
export type TeamRole = "owner" | "editor" | "viewer";
export type TeamAction = "view" | "edit-products" | "edit-content" | "manage-orders" | "manage-enquiries" | "manage-discounts" | "change-payments" | "change-settings" | "invite-users" | "publish";
/**
 * The permission matrix. Enforced server-side wherever a backend
 * exists (Studio API / Supabase policies generated from this same
 * table); the client only hides what the server would refuse.
 * Editor: products/content/orders/discounts, never payments or
 * settings. Viewer: read-only. Owner: everything.
 */
export declare const TEAM_PERMISSIONS: Record<TeamRole, TeamAction[]>;
export declare function teamCan(role: TeamRole, action: TeamAction): boolean;
export interface TeamMember {
    email: string;
    role: TeamRole;
    invitedBy: string;
    status: "invited" | "active";
}
/** Invite validation: only owners invite; one role per email per site. */
export declare function inviteTeamMember(members: TeamMember[], actor: TeamMember, email: string, role: TeamRole): TeamMember[];
export type OrderStatus = "new" | "on-hold" | "paid" | "processing" | "shipped" | "completed" | "cancelled" | "failed" | "refunded";
export interface OrderNote {
    id: string;
    text: string;
    /** "customer" notes are emailed/shown to the buyer; "internal" never leave Studio. */
    visibility: "internal" | "customer";
    author: string;
    createdAt: string;
}
export type RefundStatus = "requested" | "approved" | "processed" | "rejected" | "manual";
export interface ShopRefund {
    id: string;
    orderId: string;
    amountMinor: number;
    reason: string;
    status: RefundStatus;
    /** How the money goes back: merchant gateway endpoint, or manual. */
    route: "gateway" | "manual";
    restock: boolean;
    createdBy: string;
    createdAt: string;
}
export interface ShopOrder {
    id: string;
    /** Customer account email, or null for guest checkout. */
    customerEmail: string | null;
    lines: CartTotals["lines"];
    totalMinor: number;
    status: OrderStatus;
    method: "card" | "paypal" | "cod" | "whatsapp" | "manual";
    createdAt: string;
    customerName?: string;
    customerPhone?: string;
    address?: string;
    country?: string;
    postcode?: string;
    subtotalMinor?: number;
    discountMinor?: number;
    discountCode?: string;
    shippingMinor?: number;
    shippingName?: string;
    taxMinor?: number;
    currency?: string;
    checkoutFields?: Record<string, string>;
    notes?: OrderNote[];
    refunds?: ShopRefund[];
}
/** A customer sees only their own orders — never anyone else's. */
export declare function ordersForCustomer(orders: ShopOrder[], email: string): ShopOrder[];
export declare function addOrderNote(order: ShopOrder, note: {
    text: string;
    visibility?: OrderNote["visibility"];
    author: string;
    now?: Date;
}): ShopOrder;
/** Money already refunded (processed/approved) against an order. */
export declare function refundedMinor(order: ShopOrder): number;
export declare function refundableMinor(order: ShopOrder): number;
/**
 * Record a refund. Kelik never moves money: with a merchant
 * REFUNDS endpoint the refund is a gateway *request* that
 * backend executes with its own secret keys; without one it is
 * recorded as manual (merchant refunds in their provider and
 * marks it processed). Amount can never exceed what was paid
 * minus earlier refunds.
 */
export declare function createRefund(order: ShopOrder, input: {
    amountMinor: number;
    reason?: string;
    restock?: boolean;
    createdBy: string;
    gatewayEndpoint?: string;
    now?: Date;
}): {
    order: ShopOrder;
    refund: ShopRefund;
    gatewayRequest: {
        endpoint: string;
        body: Record<string, unknown>;
    } | null;
};
export declare function setRefundStatus(order: ShopOrder, refundId: string, status: RefundStatus): ShopOrder;
/**
 * Status-change email model. Sending happens through the
 * merchant's own mail endpoint / SMTP settings (Studio ops) —
 * Kelik never sends from a central server.
 */
export declare function orderStatusEmail(config: Pick<ShopConfig, "currency" | "storeName" | "mailEndpoint">, order: ShopOrder, status: OrderStatus): {
    to: string;
    subject: string;
    text: string;
    kind: "order-status";
    endpoint: string;
} | null;
/** Low-stock alert list for Studio (product + variation level). */
export declare function lowStockProducts(config: ShopConfig, threshold?: number): ShopProduct[];
export declare function lowStockVariations(config: ShopConfig, threshold?: number): {
    product: ShopProduct;
    variation: ShopVariation;
}[];
export interface ShopReview {
    id: string;
    productSku: string;
    orderId: string;
    customerEmail: string;
    customerName: string;
    rating: number;
    title: string;
    text: string;
    status: "pending" | "approved" | "rejected" | "spam";
    verifiedBuyer: true;
    createdAt: string;
}
/**
 * A review is only ever accepted from a verified buyer: the
 * email must match an order that contains the product and was
 * paid/completed. The merchant backend re-checks the same rule
 * server-side (this model is the shared contract).
 */
export declare function canReview(orders: ShopOrder[], email: string, productSku: string): ShopOrder | null;
export declare function createReview(orders: ShopOrder[], input: {
    productSku: string;
    email: string;
    name?: string;
    rating: number;
    title?: string;
    text: string;
    now?: Date;
}): ShopReview;
export declare function reviewAggregate(reviews: ShopReview[], productSku: string): {
    count: number;
    average: number;
};
export interface DownloadEntitlement {
    orderId: string;
    productSku: string;
    variationSku: string;
    downloadId: string;
    customerEmail: string | null;
}
/**
 * What a paid order may download. The file itself never appears
 * in the page: the merchant backend checks this entitlement and
 * issues a short-lived secure link (DOWNLOADS endpoint).
 */
export declare function downloadEntitlements(order: ShopOrder): DownloadEntitlement[];
export declare function downloadLinkRequest(config: Pick<ShopConfig, "downloadsEndpoint">, entitlement: DownloadEntitlement): {
    endpoint: string;
    body: Record<string, unknown>;
};
export declare function validateCheckoutFields(fields: ShopCheckoutField[], values: Record<string, string>): {
    ok: boolean;
    errors: Record<string, string>;
    clean: Record<string, string>;
};
export interface ShopCustomer {
    email: string;
    name: string;
    phone: string;
    address: string;
    country: string;
    orderCount: number;
    /** Paid/completed spend in minor units, minus processed refunds. */
    spentMinor: number;
    lastOrderAt: string;
    lastOrderId: string;
    guest: boolean;
    notes: string;
}
/** Derive the customer list from orders (guest + account buyers). */
export declare function customersFromOrders(orders: ShopOrder[]): ShopCustomer[];
export declare function searchCustomers(customers: ShopCustomer[], query: string): ShopCustomer[];
export interface SalesReport {
    from: string;
    to: string;
    orderCount: number;
    paidOrderCount: number;
    /** All non-cancelled/failed order totals. */
    grossMinor: number;
    /** Paid/completed totals minus processed refunds. */
    netMinor: number;
    refundMinor: number;
    discountMinor: number;
    shippingMinor: number;
    taxMinor: number;
    itemsSold: number;
    averageOrderMinor: number;
    topProducts: {
        sku: string;
        name: string;
        qty: number;
        revenueMinor: number;
    }[];
    byDay: {
        date: string;
        orders: number;
        grossMinor: number;
        netMinor: number;
    }[];
    byStatus: Record<string, number>;
    byMethod: Record<string, number>;
}
export declare function salesReport(orders: ShopOrder[], range?: {
    from?: string;
    to?: string;
}): SalesReport;
export declare function salesReportCsv(report: SalesReport): string;
export interface AbandonedCart {
    id: string;
    shopId: string;
    email: string | null;
    phone: string;
    lines: CartLine[];
    totalMinor: number;
    currency: string;
    /** Reminder consent — no consent, no reminder. */
    consent: boolean;
    capturedAt: string;
    recoveredOrderId: string;
}
export declare function abandonedReminderDue(cart: AbandonedCart, delayHours: number, now?: Date): boolean;
export declare function abandonedReminderMessage(config: Pick<ShopConfig, "currency" | "storeName" | "whatsapp" | "mailEndpoint">, cart: AbandonedCart, shopUrl: string): {
    email: {
        to: string;
        subject: string;
        text: string;
        kind: "abandoned-cart";
        endpoint: string;
    } | null;
    whatsappUrl: string;
};
export declare function escapeShopHtml(s: string): string;
export declare function escapeShopAttr(s: string): string;
/** Visible text tokens of a rendered shop, in render order (mirror). */
export declare function shopVisibleTokens(config: ShopConfig): string[];
/**
 * Shop HTML shared by the HTML target and the canvas DOM panel.
 * Static first paint shows every product with its exact price;
 * the runtime (SHOP_RUNTIME_JS) wires filter/cart/checkout.
 * No-JS visitors still see products, prices and the WhatsApp route.
 */
export declare function renderShopHtml(config: ShopConfig): string;
/** Shop CSS (8-point spacing, 44px tap targets, no click border).
 * Grid/card/photo/badge/price defaults are :where() rules
 * (specificity 0): a theme's k-shop-grid/k-shop-card/k-shop-photo/
 * k-shop-badge/k-shop-price classes in STYLES override them even
 * though this built-in CSS is emitted after author classes. */
export declare const SHOP_CSS: string;
/**
 * Cart/checkout runtime. Fixed compiler-owned string; shop data
 * arrives via the data-kelik-shop-config JSON attribute (public
 * config only — payment links and merchant endpoints, never
 * secret keys, never downloadable file URLs). Totals use the
 * same integer-minor arithmetic the compiler verified.
 */
export declare const SHOP_RUNTIME_JS = "document.querySelectorAll('[data-kelik-shop]').forEach(function(root){\nvar cfg;try{cfg=JSON.parse(root.getAttribute('data-kelik-shop-config'))}catch(e){return}\ncfg.products=cfg.products||[];cfg.discounts=cfg.discounts||[];cfg.shipping=cfg.shipping||[];cfg.taxes=cfg.taxes||[];cfg.checkoutFields=cfg.checkoutFields||[];cfg.fxRates=cfg.fxRates||[];\nvar cart={};var discount='';var displayCode=cfg.currencyCode||'';\nfunction el(sel){return root.querySelector(sel)}\nfunction els(sel){return Array.prototype.slice.call(root.querySelectorAll(sel))}\nfunction status(msg){var s=el('[data-kelik-shop-status]');if(s)s.textContent=msg}\nfunction money(m){var s=m<0?'-':'';m=Math.abs(m);return s+cfg.currency+Math.floor(m/100)+'.'+('0'+(m%100)).slice(-2)}\nfunction convert(m,rate){var parts=String(rate).split('.');var den=parts[1]?Math.pow(10,parts[1].length):1;var num=parseInt(parts[0],10)*den+(parts[1]?parseInt(parts[1],10):0);if(!num)return m;var sign=m<0?-1:1;return sign*Math.floor((Math.abs(m)*num*2+den)/(den*2))}\nfunction dmoney(m){if(!displayCode||displayCode===(cfg.currencyCode||''))return money(m);var fx=null;cfg.fxRates.forEach(function(f){if(f.code===displayCode)fx=f});if(!fx)return money(m);var v=convert(m,fx.rate);var s=v<0?'-':'';v=Math.abs(v);return s+fx.symbol+Math.floor(v/100)+'.'+('0'+(v%100)).slice(-2)}\nfunction today(){return new Date().toISOString().slice(0,10)}\nfunction eff(item,parent){var sale=item.salePriceMinor;if(sale===null||sale===undefined)return item.priceMinor;var from=(parent&&parent.saleFrom)||item.saleFrom||'';var to=(parent&&parent.saleTo)||item.saleTo||'';var t=today();if(from&&t<from)return item.priceMinor;if(to&&t>to)return item.priceMinor;return sale}\nfunction product(sku){var found=null;cfg.products.forEach(function(p){if(p.sku===sku)found=p});return found}\nfunction variation(p,sku){var found=null;(p.variations||[]).forEach(function(v){if(v.sku===sku)found=v});return found}\nfunction rangeText(p){var vars=p.variations||[];if(!vars.length)return dmoney(displayPrice(eff(p),p));var prices=vars.map(function(v){return eff(v,p)});var mn=Math.min.apply(null,prices),mx=Math.max.apply(null,prices);return mn===mx?dmoney(displayPrice(mn,p)):dmoney(displayPrice(mn,p))+' \u2013 '+dmoney(displayPrice(mx,p))}\nfunction zoneOk(countries,postcodes,country,postcode){var ok=!countries||!countries.length||countries.indexOf('*')>=0||(country&&countries.indexOf(country.toUpperCase())>=0);if(!ok)return false;if(!postcodes||!postcodes.length)return true;if(!postcode)return false;var pc=postcode.replace(/\\s+/g,'').toUpperCase();return postcodes.some(function(pre){return pc.indexOf(pre.replace(/\\s+/g,''))===0})}\nfunction taxRates(taxClass,country,postcode){return cfg.taxes.filter(function(r){return r.taxClass===taxClass&&zoneOk(r.countries,r.postcodes,country,postcode)})}\nfunction displayPrice(minor,p){if(!cfg.taxes.length||p.taxStatus==='none')return minor;var display=cfg.taxDisplay||'incl';if(Boolean(cfg.taxIncluded)===(display==='incl'))return minor;var country=(el('[data-kelik-country]')||{}).value||cfg.country||'';var postcode=(el('[data-kelik-postcode]')||{}).value||'';var bps=0;taxRates(p.taxClass||'standard',country,postcode).forEach(function(r){bps+=r.rateBps});if(!bps)return minor;if(cfg.taxIncluded)return Math.floor((minor*10000*2+(10000+bps))/((10000+bps)*2));return minor+Math.floor((minor*bps*2+10000)/20000)}\nfunction divRound(n,d){return Math.floor((n*2+d)/(d*2))}\nfunction cartLines(){return Object.keys(cart).map(function(key){var parts=key.split('|');return{sku:parts[0],variationSku:parts[1]||'',qty:cart[key]}}).filter(function(l){return l.qty>0})}\nfunction totals(){\nvar lines=[],sub=0;\ncartLines().forEach(function(line){var p=product(line.sku);if(!p)return;var v=line.variationSku?variation(p,line.variationSku):null;if((p.variations||[]).length&&!v)return;var stock=v?v.stock:p.stock;var back=v?v.backorders:p.backorders;var q=Math.floor(line.qty);if(p.soldIndividually)q=Math.min(q,1);if(stock!==null&&stock!==undefined&&!back)q=Math.min(q,stock);if(q<=0)return;var unit=v?eff(v,p):eff(p);var label=v?Object.keys(v.options||{}).map(function(k){return k+': '+v.options[k]}).join(', '):'';sub+=unit*q;lines.push({sku:p.sku,variationSku:v?v.sku:'',name:p.name,optionsLabel:label,qty:q,unitMinor:unit,lineMinor:unit*q,categories:p.categories||[],taxClass:((v&&v.taxClass)||p.taxClass||'standard').toLowerCase(),taxStatus:p.taxStatus||'taxable',virtual:Boolean((v&&v.virtual)||p.virtual),downloadable:Boolean((v&&v.downloadable)||p.downloadable),downloadId:(v&&v.downloadId)||p.downloadId||'',weightGrams:(v&&v.weightGrams!==null&&v&&v.weightGrams!==undefined?v.weightGrams:(p.weightGrams||0)),shippingClass:((v&&v.shippingClass)||p.shippingClass||'').toLowerCase(),backorder:stock!==null&&stock!==undefined&&q>stock})});\nvar disc=0,freeShip=false;\nif(discount){var found=null;cfg.discounts.forEach(function(d){if(d.code===discount)found=d});if(found){var expired=found.expires&&today()>found.expires;var spendOk=(found.minSpendMinor===null||found.minSpendMinor===undefined||sub>=found.minSpendMinor)&&(found.maxSpendMinor===null||found.maxSpendMinor===undefined||sub<=found.maxSpendMinor);if(!expired&&spendOk){var eligible=0;lines.forEach(function(l){var pOk=!found.products||!found.products.length||found.products.indexOf(l.sku)>=0;var cOk=!found.categories||!found.categories.length||l.categories.some(function(c){return found.categories.some(function(fc){return fc.toLowerCase()===c.toLowerCase()})});if(pOk&&cOk)eligible+=l.lineMinor});if(found.percent!==null&&found.percent!==undefined)disc=divRound(eligible*Math.round(found.percent*100),10000);else if(found.amountMinor)disc=Math.min(found.amountMinor,eligible);freeShip=Boolean(found.freeShipping)&&eligible>0}}}\ndisc=Math.min(disc,sub);var merch=sub-disc;\nvar country=((el('[data-kelik-country]')||{}).value||cfg.country||'').trim();var postcode=((el('[data-kelik-postcode]')||{}).value||'').trim();\nvar physical=lines.filter(function(l){return !l.virtual&&!l.downloadable});var requires=physical.length>0;\nvar ship=0,shipId='',shipName='',shipTaxable=false,shipTaxClass='standard',quotes=[];\nif(requires&&cfg.shipping.length){var weight=physical.reduce(function(s,l){return s+l.weightGrams*l.qty},0);cfg.shipping.forEach(function(m,idx){if(!zoneOk(m.countries,m.postcodes,country,postcode))return;if(m.shippingClass&&!physical.some(function(l){return l.shippingClass===m.shippingClass}))return;var price=null;if(m.type==='pickup')price=0;else if(m.type==='free')price=(m.freeOverMinor===null||m.freeOverMinor===undefined||merch>=m.freeOverMinor)?0:null;else if(m.type==='weight')price=m.priceMinor+(m.perKgMinor||0)*Math.max(1,Math.ceil(weight/1000));else{price=m.priceMinor;if(m.freeOverMinor!==null&&m.freeOverMinor!==undefined&&merch>=m.freeOverMinor)price=0}if(price===null)return;if(m.shippingClass&&m.classFeeMinor){var units=physical.filter(function(l){return l.shippingClass===m.shippingClass}).reduce(function(s,l){return s+l.qty},0);price+=m.classFeeMinor*units}quotes.push({method:m,priceMinor:price,index:idx})});quotes.sort(function(a,b){return a.priceMinor-b.priceMinor||a.index-b.index});\nvar wanted=(el('[data-kelik-shipping]')||{}).value||'';var chosen=null;quotes.forEach(function(q){if(wanted&&q.method.id===wanted)chosen=q});if(!chosen)chosen=quotes[0]||null;\nif(lines.length&&!chosen)throw new Error('No shipping method is available for this address \u2014 check the delivery country/postcode');\nif(chosen){ship=freeShip?0:chosen.priceMinor;shipId=chosen.method.id;shipName=chosen.method.name;shipTaxable=chosen.method.taxable;shipTaxClass=chosen.method.taxClass}}\nvar taxLines=[];\nfunction taxFor(taxClass,base,onShip){var running=base;taxRates(taxClass,country,postcode).filter(function(r){return !onShip||r.onShipping}).forEach(function(r){var tax;if(cfg.taxIncluded){var net=divRound(running*10000,10000+r.rateBps);tax=running-net;if(r.compound)running=net}else{tax=divRound(running*r.rateBps,10000);if(r.compound)running+=tax}taxLines.push({id:r.id,name:r.name,taxClass:taxClass,rateBps:r.rateBps,baseMinor:base,taxMinor:tax,included:Boolean(cfg.taxIncluded)})})}\nif(cfg.taxes.length&&lines.length){var classBase={};lines.forEach(function(l){if(l.taxStatus==='taxable')classBase[l.taxClass]=(classBase[l.taxClass]||0)+l.lineMinor});var taxableSub=Object.keys(classBase).reduce(function(s,k){return s+classBase[k]},0);if(taxableSub>0){var taxableDisc=sub>0?divRound(disc*taxableSub,sub):0;var entries=Object.keys(classBase).map(function(k){var exact=taxableDisc*classBase[k];return{taxClass:k,base:classBase[k],floor:Math.floor(exact/taxableSub),remainder:exact%taxableSub}});var leftover=taxableDisc-entries.reduce(function(s,e){return s+e.floor},0);entries.slice().sort(function(a,b){return b.remainder-a.remainder}).forEach(function(e){if(leftover>0){e.floor+=1;leftover-=1}});entries.forEach(function(e){taxFor(e.taxClass,e.base-e.floor,false)})}if(shipTaxable&&ship>0)taxFor(shipTaxClass,ship,true)}\nvar tax=taxLines.reduce(function(s,t){return s+t.taxMinor},0);\nreturn{subtotalMinor:sub,discountMinor:disc,shippingMinor:ship,shippingMethodId:shipId,shippingName:shipName,taxMinor:tax,taxLines:taxLines,totalMinor:Math.max(0,merch+ship+(cfg.taxIncluded?0:tax)),requiresShipping:requires,lines:lines,quotes:quotes,country:country,postcode:postcode}}\nfunction refreshPrices(){els('[data-kelik-price-for]').forEach(function(node){var p=product(node.getAttribute('data-kelik-price-for'));if(!p)return;var card=node.closest?node.closest('[data-kelik-card]'):null;var sel=card&&card.getAttribute('data-kelik-selected-variation');var v=sel?variation(p,sel):null;node.textContent=v?dmoney(displayPrice(eff(v,p),p)):rangeText(p)})}\nfunction snapshotAbandoned(t){if(!cfg.abandonedEndpoint)return;var consent=el('[data-kelik-abandoned-consent]');var email=(el('[data-kelik-email]')||{}).value||'';if(!consent||!consent.checked||!email.trim()||!t.lines.length)return;fetch(cfg.abandonedEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'cart-'+cfg.id+'-'+email.trim().toLowerCase(),shopId:cfg.id,email:email.trim().toLowerCase(),phone:(el('[data-kelik-phone]')||{}).value||'',lines:cartLines(),totalMinor:t.totalMinor,currency:cfg.currencyCode||cfg.currency,consent:true,capturedAt:new Date().toISOString(),recoveredOrderId:''})}).catch(function(){})}\nfunction render(){var t;try{t=totals()}catch(e){status(e.message);t={lines:[],subtotalMinor:0,discountMinor:0,shippingMinor:0,taxMinor:0,totalMinor:0,quotes:[]}}\nvar count=0;t.lines.forEach(function(l){count+=l.qty});el('[data-kelik-cart-open]').textContent='Cart ('+count+')';\nvar box=el('[data-kelik-cart-lines]');box.innerHTML='';el('[data-kelik-cart-empty]').style.display=t.lines.length?'none':'';\nt.lines.forEach(function(l){var key=l.sku+'|'+l.variationSku;var row=document.createElement('div');row.className='k-shop-line';var label=document.createElement('span');label.textContent=l.qty+' x '+l.name+(l.optionsLabel?' ('+l.optionsLabel+')':'')+' \u2014 '+dmoney(l.lineMinor);row.appendChild(label);var minus=document.createElement('button');minus.type='button';minus.textContent='-';minus.setAttribute('aria-label','Remove one '+l.name);minus.addEventListener('click',function(){cart[key]=Math.max(0,(cart[key]||0)-1);render()});row.appendChild(minus);var plus=document.createElement('button');plus.type='button';plus.textContent='+';plus.setAttribute('aria-label','Add one '+l.name);plus.addEventListener('click',function(){cart[key]=(cart[key]||0)+1;render()});row.appendChild(plus);box.appendChild(row)});\nvar shipSel=el('[data-kelik-shipping]');if(shipSel){var current=shipSel.value;shipSel.innerHTML='';var first=document.createElement('option');first.value='';first.textContent='Calculated from your address';shipSel.appendChild(first);(t.quotes||[]).forEach(function(q){var o=document.createElement('option');o.value=q.method.id;o.textContent=q.method.name+' \u2014 '+dmoney(q.priceMinor);shipSel.appendChild(o)});shipSel.value=current||t.shippingMethodId||''}\nel('[data-kelik-subtotal]').textContent=dmoney(t.subtotalMinor);el('[data-kelik-discount-amount]').textContent=dmoney(t.discountMinor);el('[data-kelik-shipping-amount]').textContent=dmoney(t.shippingMinor);el('[data-kelik-tax-amount]').textContent=dmoney(t.taxMinor);el('[data-kelik-total]').textContent=dmoney(t.totalMinor);refreshPrices();snapshotAbandoned(t);return t}\nfunction applyFilters(){var q=((el('[data-kelik-search]')||{}).value||'').trim().toLowerCase();var cat=(el('[data-kelik-category]')||{}).value||'';var tag=(el('[data-kelik-tag]')||{}).value||'';var inStock=el('[data-kelik-instock]')&&el('[data-kelik-instock]').checked;var sort=(el('[data-kelik-sort]')||{}).value||'featured';var cards=els('[data-kelik-card]');cards.forEach(function(card){var show=true;if(q&&card.textContent.toLowerCase().indexOf(q)<0)show=false;if(cat&&(card.getAttribute('data-kelik-categories')||'').split(',').indexOf(cat)<0)show=false;if(tag&&(card.getAttribute('data-kelik-tags')||'').split(',').indexOf(tag)<0)show=false;if(inStock&&card.getAttribute('data-kelik-instock')!=='1')show=false;card.style.display=show?'':'none'});\nvar grid=el('.k-shop-grid');if(grid){var sorted=cards.slice();if(sort==='name')sorted.sort(function(a,b){return a.textContent.localeCompare(b.textContent)});else if(sort==='price-asc')sorted.sort(function(a,b){return Number(a.getAttribute('data-kelik-price-min'))-Number(b.getAttribute('data-kelik-price-min'))});else if(sort==='price-desc')sorted.sort(function(a,b){return Number(b.getAttribute('data-kelik-price-max'))-Number(a.getAttribute('data-kelik-price-max'))});else if(sort==='featured')sorted.sort(function(a,b){return Number(b.getAttribute('data-kelik-featured'))-Number(a.getAttribute('data-kelik-featured'))});else if(sort==='newest')sorted.reverse();sorted.forEach(function(card){grid.appendChild(card)})}}\n['[data-kelik-search]','[data-kelik-category]','[data-kelik-tag]','[data-kelik-sort]','[data-kelik-instock]'].forEach(function(sel){var node=el(sel);if(node){node.addEventListener('input',applyFilters);node.addEventListener('change',applyFilters)}});\nvar currencySel=el('[data-kelik-currency]');if(currencySel)currencySel.addEventListener('change',function(){displayCode=currencySel.value;render();status(displayCode&&displayCode!==(cfg.currencyCode||'')?'Showing '+displayCode+' for guidance \u2014 you are charged in '+(cfg.currencyCode||cfg.currency)+'.':'')});\nels('[data-kelik-card]').forEach(function(card){var p=product(card.getAttribute('data-kelik-card'));if(!p||!(p.variations||[]).length)return;var selects=Array.prototype.slice.call(card.querySelectorAll('[data-kelik-attr]'));function choose(){var selection={};var complete=true;selects.forEach(function(s){selection[s.getAttribute('data-kelik-attr')]=s.value;if(!s.value)complete=false});var v=null;if(complete){(p.variations||[]).forEach(function(candidate){var ok=Object.keys(candidate.options||{}).every(function(k){return selection[k]===candidate.options[k]});if(ok)v=candidate})}if(v){card.setAttribute('data-kelik-selected-variation',v.sku);var img=card.querySelector('[data-kelik-photo]');if(img&&v.photo){img.src=v.photo;if(v.alt)img.alt=v.alt}status(v.stock!==null&&v.stock!==undefined&&v.stock<=0&&!v.backorders?p.name+' ('+Object.keys(v.options).map(function(k){return v.options[k]}).join(', ')+') is out of stock.':'')}else{card.removeAttribute('data-kelik-selected-variation')}refreshPrices()}selects.forEach(function(s){s.addEventListener('change',choose)})});\nroot.addEventListener('click',function(ev){var btn=ev.target&&ev.target.closest?ev.target.closest('[data-kelik-add]'):null;if(!btn||btn.disabled)return;var sku=btn.getAttribute('data-kelik-add');var p=product(sku);if(!p)return;var card=btn.closest?btn.closest('[data-kelik-card]'):null;var vSku='';if((p.variations||[]).length){vSku=card?card.getAttribute('data-kelik-selected-variation')||'':'';if(!vSku){status('Choose options for '+p.name+' first.');return}var v=variation(p,vSku);if(v&&v.stock!==null&&v.stock!==undefined&&v.stock<=0&&!v.backorders){status(p.name+' in that option is out of stock.');return}}else if(p.stock!==null&&p.stock!==undefined&&p.stock<=0&&!p.backorders){status(p.name+' is out of stock.');return}var key=sku+'|'+vSku;cart[key]=(cart[key]||0)+1;render();var co=el('[data-kelik-checkout]');if(co)co.scrollIntoView({behavior:'smooth'})});\nel('[data-kelik-cart-open]').addEventListener('click',function(){el('[data-kelik-checkout]').scrollIntoView({behavior:'smooth'})});\nel('[data-kelik-apply]').addEventListener('click',function(){discount=el('[data-kelik-discount]').value.trim().toUpperCase();var t=render();status(t.discountMinor>0?'Discount applied: -'+dmoney(t.discountMinor):'That code did not match, has expired, or needs a higher spend.')});\n['[data-kelik-country]','[data-kelik-postcode]','[data-kelik-shipping]','[data-kelik-email]'].forEach(function(sel){var node=el(sel);if(node){node.addEventListener('change',render);node.addEventListener('input',render)}});\nfunction checkoutValues(){var values={},errors=[];cfg.checkoutFields.forEach(function(f){var node=el('[data-kelik-field=\"'+f.id+'\"]');var value=node?(node.type==='checkbox'?(node.checked?'yes':'no'):node.value.trim()):'';values[f.id]=value;if(f.required&&(!value||value==='no'))errors.push(f.label+' is required');if(value&&f.type==='email'&&!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(value))errors.push(f.label+' must be a valid email');if(value&&f.type==='select'&&f.options&&f.options.length&&f.options.indexOf(value)<0)errors.push(f.label+' must be one of: '+f.options.join(', '))});return{values:values,errors:errors}}\nfunction orderId(){try{if(window.crypto&&crypto.randomUUID)return 'ord-'+crypto.randomUUID()}catch(e){}return 'ord-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,14)}\nfunction saveLocalOrder(o){try{var key='kelik-orders-'+cfg.id;var saved=JSON.parse(localStorage.getItem(key)||'[]');if(!saved.some(function(x){return x.id===o.id}))saved.push(o);localStorage.setItem(key,JSON.stringify(saved))}catch(e){}}\nfunction order(method){var t;try{t=totals()}catch(e){status(e.message);return Promise.resolve(null)}if(!t.lines.length){status('Your cart is empty.');return Promise.resolve(null)}var fields=checkoutValues();if(fields.errors.length){status(fields.errors.join('. '));return Promise.resolve(null)}\nvar email=(el('[data-kelik-email]').value||'').trim();var name=el('[data-kelik-name]').value;\nif(cfg.orderEndpoint&&(!name.trim()||!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email))){status('Enter your name and a valid email so the shop can confirm your order.');return Promise.resolve(null)}\nvar o={id:orderId(),customerEmail:email||null,customerName:name,customerPhone:(el('[data-kelik-phone]')||{}).value||'',address:el('[data-kelik-address]').value,country:t.country||'',postcode:t.postcode||'',lines:t.lines,subtotalMinor:t.subtotalMinor,discountMinor:t.discountMinor,discountCode:discount,shippingMinor:t.shippingMinor,shippingName:t.shippingName,taxMinor:t.taxMinor,totalMinor:t.totalMinor,total:money(t.totalMinor),currency:cfg.currencyCode||cfg.currency,checkoutFields:fields.values,notes:[],refunds:[],status:'new',method:method,createdAt:new Date().toISOString()};\nif(!cfg.orderEndpoint){saveLocalOrder(o);return Promise.resolve(o)}\nstatus('Placing your order\u2026');\nreturn fetch(cfg.orderEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(o)}).then(function(r){return r.json().catch(function(){return{}}).then(function(data){if(!r.ok)throw new Error((data.error&&data.error.message)||'The shop could not accept that order. Please try again or contact the shop.');return data})}).then(function(data){if(data.order&&data.order.id)o.id=data.order.id;saveLocalOrder(o);return o}).catch(function(err){status(err.message||'Could not reach the shop. Your cart is unchanged \u2014 please try again.');return null})}\nvar placingOrder=false;\nels('[data-kelik-pay]').forEach(function(btn){btn.addEventListener('click',function(){if(placingOrder)return;var method=btn.getAttribute('data-kelik-pay');placingOrder=true;els('[data-kelik-pay]').forEach(function(b){b.disabled=true});order(method).then(function(o){placingOrder=false;els('[data-kelik-pay]').forEach(function(b){b.disabled=false});if(!o)return;var digital=o.lines.some(function(l){return l.downloadable});\nif(method==='card'&&cfg.stripeLink){status('Taking you to secure card payment\u2026');location.assign(cfg.stripeLink)}\nelse if(method==='paypal'&&cfg.paypalLink){status('Taking you to PayPal\u2026');location.assign(cfg.paypalLink)}\nelse if(method==='whatsapp'&&cfg.whatsapp){var rows=o.lines.map(function(l){return l.qty+' x '+l.name+(l.optionsLabel?' ('+l.optionsLabel+')':'')+' \u2014 '+money(l.lineMinor)});if(o.discountMinor>0)rows.push('Discount \u2014 -'+money(o.discountMinor));if(o.shippingName)rows.push('Shipping ('+o.shippingName+') \u2014 '+money(o.shippingMinor));if(o.taxMinor>0)rows.push((cfg.taxIncluded?'Includes tax':'Tax')+' \u2014 '+money(o.taxMinor));rows.push('Total: '+money(o.totalMinor));location.assign('https://wa.me/'+cfg.whatsapp+'?text='+encodeURIComponent('Hello, I would like to order:\\n'+rows.join('\\n')))}\nelse if(method==='cod'){status('Order placed. Please keep '+money(o.totalMinor)+' ready for cash on delivery.'+(digital?' Your secure download link will be sent by the shop after payment.':''));cart={};discount='';render()}})})});\nvar reviewBtn=el('[data-kelik-review-submit]');if(reviewBtn)reviewBtn.addEventListener('click',function(){var email=el('[data-kelik-review-email]').value.trim();var text=el('[data-kelik-review-text]').value.trim();if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)||!text){status('Enter the email from your order and write your review.');return}fetch(cfg.reviewsEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'review',productSku:el('[data-kelik-review-product]').value,email:email,rating:Number(el('[data-kelik-review-rating]').value),text:text})}).then(function(r){status(r.ok?'Thank you \u2014 your verified-buyer review was sent for approval.':'The shop could not verify that purchase, so the review was not accepted.')}).catch(function(){status('Could not reach the shop review backend. Please try again later.')})});\nvar acct=root.querySelector('[data-kelik-accounts]');\nif(acct){var form=acct.querySelector('[data-kelik-acct-form]');var mode='guest';\nfunction myOrders(email){var box=acct.querySelector('[data-kelik-my-orders]');var lines=acct.querySelector('[data-kelik-my-order-lines]');lines.innerHTML='';var mine=[];try{var all=JSON.parse(localStorage.getItem('kelik-orders-'+cfg.id)||'[]');mine=all.filter(function(o){return o.customerEmail&&o.customerEmail.toLowerCase()===email.toLowerCase()})}catch(e){}\nbox.hidden=false;if(!mine.length){var p=document.createElement('p');p.textContent='No orders on this device yet for '+email+'.';lines.appendChild(p)}\nmine.forEach(function(o){var p=document.createElement('p');p.textContent=o.id+' \u2014 '+(o.total||money(o.totalMinor))+' \u2014 '+o.status;lines.appendChild(p)})}\nacct.querySelectorAll('[data-kelik-acct-mode]').forEach(function(btn){btn.addEventListener('click',function(){mode=btn.getAttribute('data-kelik-acct-mode');\nacct.querySelectorAll('[data-kelik-acct-mode]').forEach(function(b){b.setAttribute('aria-pressed',b===btn?'true':'false')});\nform.hidden=mode==='guest';\nacct.querySelector('[data-kelik-acct-submit]').hidden=mode!=='signin';\nacct.querySelector('[data-kelik-acct-signup]').hidden=mode!=='signup';\nacct.querySelector('[data-kelik-acct-password]').setAttribute('autocomplete',mode==='signup'?'new-password':'current-password');\nif(mode==='guest')status('Guest checkout \u2014 no account needed.');else status(mode==='signup'?'Create your account with this shop.':'Sign in to this shop.')})});\nfunction auth(action){var email=acct.querySelector('[data-kelik-acct-email]').value.trim();var pw=acct.querySelector('[data-kelik-acct-password]').value;\nif(!email||pw.length<8){status('Enter your email and a password of at least 8 characters.');return}\nif(!cfg.authEndpoint){status('This shop has not connected its account backend yet, so accounts are not live here. Guest checkout below works now \u2014 your password was not stored anywhere.');acct.querySelector('[data-kelik-acct-password]').value='';return}\nfetch(cfg.authEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'include',body:JSON.stringify({action:action,email:email,password:pw})}).then(function(r){acct.querySelector('[data-kelik-acct-password]').value='';\nif(!r.ok){status('The shop backend could not '+(action==='signup'?'create that account':'sign you in')+'. Check your details or continue as guest.');return}\nroot.querySelector('[data-kelik-email]').value=email;status('Signed in as '+email+'. Guest checkout stays available any time.');myOrders(email)}).catch(function(){acct.querySelector('[data-kelik-acct-password]').value='';status('Could not reach the shop account backend. Guest checkout below still works.')})}\nform.addEventListener('submit',function(ev){ev.preventDefault();auth('signin')});\nacct.querySelector('[data-kelik-acct-signup]').addEventListener('click',function(){auth('signup')})}\ndocument.addEventListener('kelik-live-products',function(ev){var rows=(ev.detail&&ev.detail.products)||[];rows.forEach(function(lp){var sku=lp.sku||lp.id;var p=product(sku);if(p){p.name=lp.name||p.name;p.description=lp.description||p.description;p.priceMinor=lp.priceMinor;p.salePriceMinor=null;p.saleFrom='';p.saleTo='';p.stock=lp.stock;if(lp.photo)p.photo=lp.photo}else{cfg.products.push({sku:sku,name:lp.name||sku,description:lp.description||'',priceMinor:lp.priceMinor,stock:lp.stock,photo:lp.photo||'',type:'simple',variations:[],categories:[],tags:[],attributes:[],weightGrams:0,taxStatus:'taxable',taxClass:'standard',virtual:false,downloadable:false,backorders:false})}});refreshPrices();render();applyFilters()});\nrender();applyFilters()});\n";
