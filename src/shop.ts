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

import type { Prop, ShopNode } from "./ast.js";
import { safeUrl } from "./safety.js";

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
  /* --- spec 3.19 (optional so pre-3.19 configs keep compiling) --- */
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
  /* --- spec 3.19 coupon limits --- */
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
  /* --- spec 3.19 (optional for back-compat) --- */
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
function list(raw: string | undefined): string[] {
  return (raw ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}
function intOrNull(raw: string | undefined): number | null {
  return raw !== undefined && /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : null;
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

/** Parse a percent string ("20", "5.5", "8.875") to basis points, integer exact. */
export function parseRateBps(raw: string): number | null {
  const m = /^(\d+)(?:\.(\d{1,3}))?$/.exec(raw.trim());
  if (!m) return null;
  // Thousandths of a percent -> basis points, rounding half up.
  const milli = Number(m[1]) * 1000 + Number((m[2] ?? "").padEnd(3, "0") || 0);
  return Math.floor((milli + 5) / 10);
}

/** Round half up for non-negative integer division. */
function divRoundHalfUp(numerator: number, denominator: number): number {
  return Math.floor((numerator * 2 + denominator) / (denominator * 2));
}

export function shopConfigFromNode(node: ShopNode): ShopConfig {
  return {
    id: node.id,
    currency: prop(node.props, "CURRENCY") ?? "£",
    currencyCode: (prop(node.props, "CURRENCYCODE") ?? "").toUpperCase(),
    storeName: prop(node.props, "STORENAME") ?? "",
    country: (prop(node.props, "COUNTRY") ?? "").toUpperCase(),
    whatsapp: (prop(node.props, "WHATSAPP") ?? "").replace(/[^\d]/g, ""),
    stripeLink: prop(node.props, "STRIPE") ?? "",
    paypalLink: prop(node.props, "PAYPAL") ?? "",
    cod: propBool(node.props, "COD"),
    orderEndpoint: prop(node.props, "ORDERS") ?? "",
    accounts: propBool(node.props, "ACCOUNTS"),
    authEndpoint: prop(node.props, "AUTH") ?? "",
    taxIncluded: propBool(node.props, "TAXINCLUDED"),
    taxDisplay: (prop(node.props, "TAXDISPLAY") ?? "").toLowerCase() === "excl" ? "excl" : "incl",
    reviewsEndpoint: prop(node.props, "REVIEWS") ?? "",
    downloadsEndpoint: prop(node.props, "DOWNLOADS") ?? "",
    refundsEndpoint: prop(node.props, "REFUNDS") ?? "",
    mailEndpoint: prop(node.props, "MAIL") ?? "",
    abandonedEndpoint: prop(node.props, "ABANDONED") ?? "",
    abandonedDelayHours: intOrNull(prop(node.props, "ABANDONEDDELAY")) ?? 24,
    className: (prop(node.props, "CLASS") ?? "")
      .split(/\s+/)
      .filter((name) => /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(name))
      .join(" "),
    products: node.products.map((p) => {
      const variations: ShopVariation[] = (p.variations ?? []).map((v) => ({
        sku: v.sku,
        options: parseVariationOptions(prop(v.props, "OPTIONS") ?? ""),
        priceMinor: parseMoneyMinor(prop(v.props, "PRICE") ?? "") ?? 0,
        salePriceMinor: parseMoneyMinor(prop(v.props, "SALEPRICE") ?? ""),
        stock: intOrNull(prop(v.props, "STOCK")),
        photo: safeUrl(prop(v.props, "PHOTO") ?? ""),
        alt: prop(v.props, "ALT") ?? "",
        description: prop(v.props, "DESCRIPTION") ?? "",
        weightGrams: intOrNull(prop(v.props, "WEIGHT")),
        shippingClass: (prop(v.props, "SHIPPINGCLASS") ?? "").toLowerCase(),
        taxClass: (prop(v.props, "TAXCLASS") ?? "").toLowerCase(),
        virtual: propBool(v.props, "VIRTUAL"),
        downloadable: propBool(v.props, "DOWNLOADABLE"),
        downloadId: prop(v.props, "DOWNLOAD") ?? "",
        backorders: propBool(v.props, "BACKORDERS"),
      }));
      const typeRaw = (prop(p.props, "TYPE") ?? "").toLowerCase();
      return {
        sku: p.sku,
        name: prop(p.props, "NAME") ?? p.sku,
        priceMinor: parseMoneyMinor(prop(p.props, "PRICE") ?? "") ?? 0,
        salePriceMinor: parseMoneyMinor(prop(p.props, "SALEPRICE") ?? ""),
        saleFrom: prop(p.props, "SALEFROM") ?? "",
        saleTo: prop(p.props, "SALETO") ?? "",
        photo: safeUrl(prop(p.props, "PHOTO") ?? ""),
        alt: prop(p.props, "ALT") ?? prop(p.props, "NAME") ?? p.sku,
        stock: intOrNull(prop(p.props, "STOCK")),
        description: prop(p.props, "DESCRIPTION") ?? "",
        type: (["simple", "variable", "grouped", "external"].includes(typeRaw)
          ? typeRaw
          : variations.length > 0 ? "variable" : "simple") as ShopProductType,
        categories: list(prop(p.props, "CATEGORIES")),
        tags: list(prop(p.props, "TAGS")),
        attributes: (p.attributes ?? []).map((a) => ({
          name: a.name,
          values: list(prop(a.props, "VALUES")),
          visible: !propBool(a.props, "HIDDEN"),
        })),
        variations,
        weightGrams: intOrNull(prop(p.props, "WEIGHT")),
        shippingClass: (prop(p.props, "SHIPPINGCLASS") ?? "").toLowerCase(),
        taxClass: (prop(p.props, "TAXCLASS") ?? "standard").toLowerCase(),
        taxStatus: ((prop(p.props, "TAXSTATUS") ?? "taxable").toLowerCase() as ShopProduct["taxStatus"]),
        virtual: propBool(p.props, "VIRTUAL"),
        downloadable: propBool(p.props, "DOWNLOADABLE"),
        downloadId: prop(p.props, "DOWNLOAD") ?? "",
        related: list(prop(p.props, "RELATED")),
        upsell: list(prop(p.props, "UPSELL")),
        crossSell: list(prop(p.props, "CROSSSELL")),
        featured: propBool(p.props, "FEATURED"),
        backorders: propBool(p.props, "BACKORDERS"),
        lowStockThreshold: intOrNull(prop(p.props, "LOWSTOCK")),
        soldIndividually: propBool(p.props, "SOLDINDIVIDUALLY"),
        group: list(prop(p.props, "GROUP")),
        externalUrl: safeUrl(prop(p.props, "EXTERNALURL") ?? ""),
        externalButton: prop(p.props, "EXTERNALBUTTON") ?? "Buy now",
      };
    }),
    discounts: node.discounts.map((d) => ({
      code: d.code.toUpperCase(),
      percent: /^\d+(?:\.\d+)?$/.test((prop(d.props, "PERCENT") ?? "").trim())
        ? Number(prop(d.props, "PERCENT"))
        : null,
      amountMinor: parseMoneyMinor(prop(d.props, "AMOUNT") ?? ""),
      expires: prop(d.props, "EXPIRES") ?? "",
      minSpendMinor: parseMoneyMinor(prop(d.props, "MINSPEND") ?? ""),
      maxSpendMinor: parseMoneyMinor(prop(d.props, "MAXSPEND") ?? ""),
      usageLimit: intOrNull(prop(d.props, "USAGELIMIT")),
      products: list(prop(d.props, "PRODUCTS")),
      categories: list(prop(d.props, "CATEGORIES")),
      freeShipping: propBool(d.props, "FREESHIPPING"),
    })),
    shipping: (node.shipping ?? []).map((s) => ({
      id: s.id,
      zone: prop(s.props, "ZONE") ?? "",
      name: prop(s.props, "NAME") ?? s.id,
      type: ((prop(s.props, "TYPE") ?? "flat").toLowerCase() as ShippingMethodType),
      countries: list(prop(s.props, "COUNTRIES")).map((c) => c.toUpperCase()),
      postcodes: list(prop(s.props, "POSTCODES")).map((c) => c.toUpperCase()),
      priceMinor: parseMoneyMinor(prop(s.props, "PRICE") ?? "") ?? 0,
      freeOverMinor: parseMoneyMinor(prop(s.props, "FREEOVER") ?? ""),
      perKgMinor: parseMoneyMinor(prop(s.props, "PERKG") ?? ""),
      shippingClass: (prop(s.props, "CLASS") ?? "").toLowerCase(),
      classFeeMinor: parseMoneyMinor(prop(s.props, "CLASSFEE") ?? ""),
      taxable: propBool(s.props, "TAXABLE"),
      taxClass: (prop(s.props, "TAXCLASS") ?? "standard").toLowerCase(),
    })),
    taxes: (node.taxes ?? []).map((t) => ({
      id: t.id,
      name: prop(t.props, "NAME") ?? t.id,
      taxClass: (prop(t.props, "CLASS") ?? "standard").toLowerCase(),
      rateBps: parseRateBps(prop(t.props, "RATE") ?? "") ?? 0,
      countries: list(prop(t.props, "COUNTRIES")).map((c) => c.toUpperCase()),
      postcodes: list(prop(t.props, "POSTCODES")).map((c) => c.toUpperCase()),
      compound: propBool(t.props, "COMPOUND"),
      onShipping: propBool(t.props, "ONSHIPPING"),
    })),
    checkoutFields: (node.checkoutFields ?? []).map((f) => ({
      id: f.id,
      label: prop(f.props, "LABEL") ?? f.id,
      type: ((prop(f.props, "TYPE") ?? "text").toLowerCase() as ShopCheckoutField["type"]),
      required: propBool(f.props, "REQUIRED"),
      placeholder: prop(f.props, "PLACEHOLDER") ?? "",
      options: list(prop(f.props, "OPTIONS")),
    })),
    fxRates: (node.fxRates ?? []).map((f) => ({
      code: f.id.toUpperCase(),
      symbol: prop(f.props, "SYMBOL") ?? f.id.toUpperCase(),
      rate: prop(f.props, "RATE") ?? "",
    })),
  };
}

/** "Size=M; Colour=Red" -> { Size: "M", Colour: "Red" }. */
export function parseVariationOptions(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of raw.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    out[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
  }
  return out;
}

export function variationLabel(variation: ShopVariation): string {
  return Object.entries(variation.options).map(([k, v]) => `${k}: ${v}`).join(", ");
}

/** Find the variation matching a full attribute selection, if any. */
export function findVariation(
  product: ShopProduct,
  selection: Record<string, string>,
): ShopVariation | null {
  return (product.variations ?? []).find((v) =>
    Object.entries(v.options).every(([k, val]) => selection[k] === val),
  ) ?? null;
}

function dateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Effective unit price: sale price inside its window, else regular. */
export function effectivePriceMinor(
  item: { priceMinor: number; salePriceMinor?: number | null; saleFrom?: string; saleTo?: string },
  now: Date = new Date(),
): number {
  if (item.salePriceMinor === null || item.salePriceMinor === undefined) return item.priceMinor;
  const today = dateOnly(now);
  if (item.saleFrom && today < item.saleFrom) return item.priceMinor;
  if (item.saleTo && today > item.saleTo) return item.priceMinor;
  return item.salePriceMinor;
}

export function productPriceRangeMinor(
  product: ShopProduct,
  now: Date = new Date(),
): { minMinor: number; maxMinor: number } {
  const variations = product.variations ?? [];
  if (variations.length === 0) {
    const price = effectivePriceMinor(product, now);
    return { minMinor: price, maxMinor: price };
  }
  const prices = variations.map((v) => effectivePriceMinor(
    { priceMinor: v.priceMinor, salePriceMinor: v.salePriceMinor, saleFrom: product.saleFrom, saleTo: product.saleTo },
    now,
  ));
  return { minMinor: Math.min(...prices), maxMinor: Math.max(...prices) };
}

export function productInStock(product: ShopProduct): boolean {
  const variations = product.variations ?? [];
  if (variations.length > 0) {
    return variations.some((v) => v.stock === null || v.stock > 0 || v.backorders);
  }
  return product.stock === null || product.stock > 0 || Boolean(product.backorders);
}

/* ---------------- Catalogue: categories, filter, search, sort ---------------- */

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

export function shopCategories(config: ShopConfig): string[] {
  return [...new Set(config.products.flatMap((p) => p.categories ?? []))].sort();
}
export function shopTags(config: ShopConfig): string[] {
  return [...new Set(config.products.flatMap((p) => p.tags ?? []))].sort();
}

export function filterProducts(config: ShopConfig, filter: ProductFilter = {}): ShopProduct[] {
  const query = (filter.query ?? "").trim().toLowerCase();
  let out = config.products.filter((p) => {
    if (filter.category && !(p.categories ?? []).some((c) => c.toLowerCase() === filter.category?.toLowerCase())) return false;
    if (filter.tag && !(p.tags ?? []).some((t) => t.toLowerCase() === filter.tag?.toLowerCase())) return false;
    if (filter.inStockOnly && !productInStock(p)) return false;
    if (filter.featuredOnly && !p.featured) return false;
    if (filter.attributeName && filter.attributeValue) {
      const attr = (p.attributes ?? []).find((a) => a.name.toLowerCase() === filter.attributeName?.toLowerCase());
      const inVariations = (p.variations ?? []).some((v) =>
        Object.entries(v.options).some(([k, val]) =>
          k.toLowerCase() === filter.attributeName?.toLowerCase() && val === filter.attributeValue));
      if (!attr?.values.includes(filter.attributeValue) && !inVariations) return false;
    }
    const range = productPriceRangeMinor(p);
    if (filter.minPriceMinor !== undefined && range.maxMinor < filter.minPriceMinor) return false;
    if (filter.maxPriceMinor !== undefined && range.minMinor > filter.maxPriceMinor) return false;
    if (query) {
      const haystack = [p.name, p.sku, p.description, ...(p.categories ?? []), ...(p.tags ?? [])]
        .join(" ").toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
  switch (filter.sort) {
    case "name":
      out = [...out].sort((a, b) => a.name.localeCompare(b.name));
      break;
    case "price-asc":
      out = [...out].sort((a, b) => productPriceRangeMinor(a).minMinor - productPriceRangeMinor(b).minMinor);
      break;
    case "price-desc":
      out = [...out].sort((a, b) => productPriceRangeMinor(b).maxMinor - productPriceRangeMinor(a).maxMinor);
      break;
    case "featured":
      out = [...out].sort((a, b) => Number(b.featured ?? false) - Number(a.featured ?? false));
      break;
    default:
      break; // authored order ("newest" = reverse authored order below)
  }
  if (filter.sort === "newest") out = [...out].reverse();
  return out;
}

/**
 * Linked products. RELATED falls back to same-category products
 * when the merchant did not pick any; UPSELL/CROSSSELL are
 * explicit only. Self-references and unknown SKUs never render.
 */
export function linkedProducts(
  config: ShopConfig,
  sku: string,
  kind: "related" | "upsell" | "crossSell",
  limit = 4,
): ShopProduct[] {
  const product = config.products.find((p) => p.sku === sku);
  if (!product) return [];
  const explicit = (kind === "related" ? product.related : kind === "upsell" ? product.upsell : product.crossSell) ?? [];
  let picks = explicit
    .filter((s) => s !== sku)
    .map((s) => config.products.find((p) => p.sku === s))
    .filter((p): p is ShopProduct => Boolean(p));
  if (kind === "related" && picks.length === 0) {
    const cats = new Set((product.categories ?? []).map((c) => c.toLowerCase()));
    picks = config.products.filter((p) =>
      p.sku !== sku && (p.categories ?? []).some((c) => cats.has(c.toLowerCase())));
  }
  return picks.slice(0, limit);
}

/* ---------------- Multi-currency display (merchant rates) ---------------- */

/** Parse a decimal rate string to an exact rational. */
export function parseDecimalRational(raw: string): { num: number; den: number } | null {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(raw.trim());
  if (!m) return null;
  const frac = m[2] ?? "";
  const den = 10 ** frac.length;
  const num = Number(m[1]) * den + Number(frac || 0);
  return num > 0 ? { num, den } : null;
}

/**
 * Convert minor units at a merchant-set display rate, integer
 * exact (round half up). Display only: the charged amount is
 * always the base-currency total — the page says so.
 */
export function convertMinor(minor: number, rate: string): number {
  const rational = parseDecimalRational(rate);
  if (!rational) throw new Error(`Invalid currency rate "${rate}"`);
  const sign = minor < 0 ? -1 : 1;
  return sign * divRoundHalfUp(Math.abs(minor) * rational.num, rational.den);
}

export function displayMoney(config: ShopConfig, minor: number, code?: string): string {
  if (!code || code.toUpperCase() === (config.currencyCode ?? "").toUpperCase()) {
    return formatMoney(config.currency, minor);
  }
  const fx = (config.fxRates ?? []).find((f) => f.code === code.toUpperCase());
  if (!fx) return formatMoney(config.currency, minor);
  return formatMoney(fx.symbol, convertMinor(minor, fx.rate));
}

/* ---------------- Cart arithmetic: discount + shipping + tax ---------------- */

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

function zoneMatches(countries: string[], postcodes: string[], country?: string, postcode?: string): boolean {
  const countryOk = countries.length === 0 || countries.includes("*")
    || (country !== undefined && country !== "" && countries.includes(country.toUpperCase()));
  if (!countryOk) return false;
  if (postcodes.length === 0) return true;
  if (!postcode) return false;
  const pc = postcode.replace(/\s+/g, "").toUpperCase();
  return postcodes.some((prefix) => pc.startsWith(prefix.replace(/\s+/g, "")));
}

/** Shipping methods a cart may choose, priced, cheapest first. */
export function shippingQuotes(
  config: ShopConfig,
  lines: CartLineTotal[],
  merchandiseMinor: number,
  options: CartOptions = {},
): { method: ShopShippingMethod; priceMinor: number }[] {
  const physical = lines.filter((l) => !l.virtual && !l.downloadable);
  if (physical.length === 0) return [];
  const weightGrams = physical.reduce((sum, l) => sum + l.weightGrams * l.qty, 0);
  const quotes: { method: ShopShippingMethod; priceMinor: number; index: number }[] = [];
  (config.shipping ?? []).forEach((method, index) => {
    if (!zoneMatches(method.countries, method.postcodes, options.country ?? config.country, options.postcode)) return;
    if (method.shippingClass && !physical.some((l) => l.shippingClass === method.shippingClass)) return;
    let price: number | null = null;
    if (method.type === "pickup") price = 0;
    else if (method.type === "free") {
      price = method.freeOverMinor === null || merchandiseMinor >= method.freeOverMinor ? 0 : null;
    } else if (method.type === "weight") {
      const kg = Math.max(1, Math.ceil(weightGrams / 1000));
      price = method.priceMinor + (method.perKgMinor ?? 0) * kg;
    } else {
      price = method.priceMinor;
      if (method.freeOverMinor !== null && merchandiseMinor >= method.freeOverMinor) price = 0;
    }
    if (price === null) return;
    if (method.shippingClass && method.classFeeMinor) {
      const units = physical
        .filter((l) => l.shippingClass === method.shippingClass)
        .reduce((sum, l) => sum + l.qty, 0);
      price += method.classFeeMinor * units;
    }
    quotes.push({ method, priceMinor: price, index });
  });
  return quotes
    .sort((a, b) => a.priceMinor - b.priceMinor || a.index - b.index)
    .map(({ method, priceMinor }) => ({ method, priceMinor }));
}

function applicableTaxRates(
  config: ShopConfig,
  taxClass: string,
  options: CartOptions,
): ShopTaxRate[] {
  return (config.taxes ?? []).filter((rate) =>
    rate.taxClass === taxClass
    && zoneMatches(rate.countries, rate.postcodes, options.country ?? config.country, options.postcode));
}

/**
 * Tax for one class base. Prices excluding tax: tax is added
 * (compound rates stack). Prices including tax: the tax inside
 * the gross is extracted — never added twice.
 */
function taxForBase(
  config: ShopConfig,
  taxClass: string,
  baseMinor: number,
  options: CartOptions,
  onShippingOnly = false,
): TaxLineTotal[] {
  const rates = applicableTaxRates(config, taxClass, options)
    .filter((r) => !onShippingOnly || r.onShipping);
  const lines: TaxLineTotal[] = [];
  let running = baseMinor;
  for (const rate of rates) {
    let tax: number;
    if (config.taxIncluded) {
      // gross = net * (1 + r)  =>  tax = gross - gross/(1+r)
      const net = divRoundHalfUp(running * 10000, 10000 + rate.rateBps);
      tax = running - net;
      if (rate.compound) running = net;
    } else {
      tax = divRoundHalfUp(running * rate.rateBps, 10000);
      if (rate.compound) running += tax;
    }
    if (tax > 0 || baseMinor > 0) {
      lines.push({
        id: rate.id, name: rate.name, taxClass, rateBps: rate.rateBps,
        baseMinor, taxMinor: tax, included: Boolean(config.taxIncluded),
      });
    }
  }
  return lines;
}

/**
 * Price as displayed for one unit, honouring tax display mode:
 * entered incl + display excl shows the net; entered excl +
 * display incl shows gross (at the default-country rate).
 * The charged total never depends on display mode.
 */
export function displayPriceMinor(
  config: ShopConfig,
  unitMinor: number,
  taxClass = "standard",
  taxStatus: ShopProduct["taxStatus"] = "taxable",
  options: CartOptions = {},
): number {
  if (taxStatus === "none" || (config.taxes ?? []).length === 0) return unitMinor;
  const display = config.taxDisplay ?? "incl";
  if (Boolean(config.taxIncluded) === (display === "incl")) return unitMinor;
  const rates = applicableTaxRates(config, taxClass, options);
  const bps = rates.reduce((sum, r) => sum + r.rateBps, 0);
  if (bps === 0) return unitMinor;
  if (config.taxIncluded) return divRoundHalfUp(unitMinor * 10000, 10000 + bps);
  return unitMinor + divRoundHalfUp(unitMinor * bps, 10000);
}

/**
 * Exact cart arithmetic. Out-of-stock, unknown and
 * variation-less lines are refused (never silently charged),
 * quantities clamp to stock (backorders excepted), discount
 * restrictions/expiry/min-spend are honoured, and the grand
 * total is subtotal - discount + shipping + tax (tax added
 * only when entered prices exclude it) — all integer minor.
 */
export function cartTotals(
  config: ShopConfig,
  cart: CartLine[],
  discountCode?: string,
  options: CartOptions = {},
): CartTotals {
  const now = options.now ?? new Date();
  const lines: CartLineTotal[] = [];
  let subtotal = 0;
  for (const line of cart) {
    const product = config.products.find((p) => p.sku === line.sku);
    if (!product) throw new Error(`Unknown product "${line.sku}"`);
    if (product.type === "grouped") {
      throw new Error(`"${product.name}" is a grouped product — add its items individually`);
    }
    if (product.type === "external") {
      throw new Error(`"${product.name}" is sold on another site and cannot be added to the cart`);
    }
    const variations = product.variations ?? [];
    let variation: ShopVariation | null = null;
    if (variations.length > 0) {
      if (!line.variationSku) {
        throw new Error(`Choose options for "${product.name}" before adding it to the cart`);
      }
      variation = variations.find((v) => v.sku === line.variationSku) ?? null;
      if (!variation) throw new Error(`Unknown variation "${line.variationSku}" for "${product.name}"`);
    }
    const stock = variation ? variation.stock : product.stock;
    const backorders = variation ? variation.backorders : Boolean(product.backorders);
    if (stock !== null && stock <= 0 && !backorders) {
      throw new Error(`"${product.name}" is out of stock and cannot be ordered`);
    }
    let qty = Math.max(0, Math.floor(line.qty));
    if (product.soldIndividually) qty = Math.min(qty, 1);
    if (stock !== null && !backorders) qty = Math.min(qty, stock);
    if (qty === 0) continue;
    const unitMinor = variation
      ? effectivePriceMinor(
        { priceMinor: variation.priceMinor, salePriceMinor: variation.salePriceMinor, saleFrom: product.saleFrom, saleTo: product.saleTo },
        now,
      )
      : effectivePriceMinor(product, now);
    const lineMinor = unitMinor * qty;
    subtotal += lineMinor;
    lines.push({
      sku: product.sku,
      variationSku: variation?.sku ?? "",
      name: product.name,
      optionsLabel: variation ? variationLabel(variation) : "",
      qty,
      unitMinor,
      lineMinor,
      categories: product.categories ?? [],
      taxClass: (variation?.taxClass || product.taxClass || "standard").toLowerCase(),
      taxStatus: product.taxStatus ?? "taxable",
      virtual: variation ? variation.virtual || Boolean(product.virtual) : Boolean(product.virtual),
      downloadable: variation ? variation.downloadable || Boolean(product.downloadable) : Boolean(product.downloadable),
      downloadId: variation?.downloadId || product.downloadId || "",
      weightGrams: variation?.weightGrams ?? product.weightGrams ?? 0,
      shippingClass: (variation?.shippingClass || product.shippingClass || "").toLowerCase(),
      backorder: stock !== null && qty > stock,
    });
  }

  /* Discount: restrictions narrow the eligible base. */
  let discount = 0;
  let freeShippingCoupon = false;
  if (discountCode) {
    const found = config.discounts.find((d) => d.code === discountCode.trim().toUpperCase());
    if (found) {
      const expired = Boolean(found.expires) && dateOnly(now) > (found.expires as string);
      const overUsed = found.usageLimit !== null && found.usageLimit !== undefined
        && options.discountUsageCount !== undefined
        && options.discountUsageCount >= found.usageLimit;
      const spendOk = (found.minSpendMinor === null || found.minSpendMinor === undefined || subtotal >= found.minSpendMinor)
        && (found.maxSpendMinor === null || found.maxSpendMinor === undefined || subtotal <= found.maxSpendMinor);
      if (!expired && !overUsed && spendOk) {
        const eligible = lines
          .filter((l) => {
            const productOk = !found.products?.length || found.products.includes(l.sku);
            const categoryOk = !found.categories?.length
              || l.categories.some((c) => found.categories?.some((fc) => fc.toLowerCase() === c.toLowerCase()));
            return productOk && categoryOk;
          })
          .reduce((sum, l) => sum + l.lineMinor, 0);
        if (found.percent !== null && found.percent !== undefined) {
          discount = divRoundHalfUp(eligible * Math.round(found.percent * 100), 10000);
        } else if (found.amountMinor) {
          discount = Math.min(found.amountMinor, eligible);
        }
        freeShippingCoupon = Boolean(found.freeShipping) && eligible > 0;
      }
    }
  }
  discount = Math.min(discount, subtotal);
  const merchandise = subtotal - discount;

  /* Shipping: virtual/downloadable-only carts never pay shipping. */
  const requiresShipping = lines.some((l) => !l.virtual && !l.downloadable);
  let shippingMinor = 0;
  let shippingMethodId = "";
  let shippingName = "";
  let shippingTaxable = false;
  let shippingTaxClass = "standard";
  if (requiresShipping && (config.shipping ?? []).length > 0) {
    const quotes = shippingQuotes(config, lines, merchandise, options);
    if (quotes.length === 0) {
      throw new Error("No shipping method is available for this address — check the delivery country/postcode");
    }
    const chosen = options.shippingMethodId
      ? quotes.find((q) => q.method.id === options.shippingMethodId)
      : quotes[0];
    if (!chosen) throw new Error(`Shipping method "${options.shippingMethodId}" is not available for this address`);
    shippingMinor = freeShippingCoupon ? 0 : chosen.priceMinor;
    shippingMethodId = chosen.method.id;
    shippingName = chosen.method.name;
    shippingTaxable = chosen.method.taxable;
    shippingTaxClass = chosen.method.taxClass;
  }

  /* Tax: discount is allocated across tax classes by line share,
     largest-remainder exact, so class bases sum to merchandise. */
  const taxLines: TaxLineTotal[] = [];
  if ((config.taxes ?? []).length > 0 && lines.length > 0) {
    const classBase = new Map<string, number>();
    for (const line of lines) {
      if (line.taxStatus !== "taxable") continue;
      classBase.set(line.taxClass, (classBase.get(line.taxClass) ?? 0) + line.lineMinor);
    }
    const taxableSubtotal = [...classBase.values()].reduce((a, b) => a + b, 0);
    if (taxableSubtotal > 0) {
      // Share of the discount that falls on taxable lines.
      const taxableDiscount = subtotal > 0
        ? divRoundHalfUp(discount * taxableSubtotal, subtotal)
        : 0;
      const entries = [...classBase.entries()];
      const allocated = entries.map(([taxClass, base]) => {
        const exact = taxableDiscount * base;
        return { taxClass, base, floor: Math.floor(exact / taxableSubtotal), remainder: exact % taxableSubtotal };
      });
      let leftover = taxableDiscount - allocated.reduce((sum, a) => sum + a.floor, 0);
      for (const entry of [...allocated].sort((a, b) => b.remainder - a.remainder)) {
        if (leftover <= 0) break;
        entry.floor += 1;
        leftover -= 1;
      }
      for (const entry of allocated) {
        taxLines.push(...taxForBase(config, entry.taxClass, entry.base - entry.floor, options));
      }
    }
    if (shippingTaxable && shippingMinor > 0) {
      taxLines.push(...taxForBase(config, shippingTaxClass, shippingMinor, options, true));
    }
  }
  const taxMinor = taxLines.reduce((sum, t) => sum + t.taxMinor, 0);
  const totalMinor = Math.max(
    0,
    merchandise + shippingMinor + (config.taxIncluded ? 0 : taxMinor),
  );
  return {
    subtotalMinor: subtotal,
    discountMinor: discount,
    shippingMinor,
    shippingMethodId,
    shippingName,
    taxMinor,
    taxLines,
    totalMinor,
    totalWeightGrams: lines.reduce((sum, l) => sum + l.weightGrams * l.qty, 0),
    requiresShipping,
    lines,
  };
}

/** WhatsApp order message carrying the full cart (built-in route). */
export function whatsappOrderUrl(
  config: ShopConfig,
  cart: CartLine[],
  discountCode?: string,
  options: CartOptions = {},
): string {
  const totals = cartTotals(config, cart, discountCode, options);
  const rows = totals.lines.map(
    (l) => `${l.qty} x ${l.name}${l.optionsLabel ? ` (${l.optionsLabel})` : ""} — ${formatMoney(config.currency, l.lineMinor)}`,
  );
  if (totals.discountMinor > 0) {
    rows.push(`Discount — -${formatMoney(config.currency, totals.discountMinor)}`);
  }
  if (totals.shippingName) {
    rows.push(`Shipping (${totals.shippingName}) — ${formatMoney(config.currency, totals.shippingMinor)}`);
  }
  if (totals.taxMinor > 0) {
    rows.push(config.taxIncluded
      ? `Includes tax — ${formatMoney(config.currency, totals.taxMinor)}`
      : `Tax — ${formatMoney(config.currency, totals.taxMinor)}`);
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
  | "manage-enquiries"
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
    "view", "edit-products", "edit-content", "manage-orders", "manage-enquiries", "manage-discounts",
    "change-payments", "change-settings", "invite-users", "publish",
  ],
  editor: ["view", "edit-products", "edit-content", "manage-orders", "manage-enquiries", "manage-discounts", "publish"],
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

/* ---------------- Orders, notes, refunds (spec 3.19) ---------------- */

export type OrderStatus =
  | "new" | "on-hold" | "paid" | "processing" | "shipped"
  | "completed" | "cancelled" | "failed" | "refunded";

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
  /* --- spec 3.19 --- */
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
export function ordersForCustomer(orders: ShopOrder[], email: string): ShopOrder[] {
  const clean = email.trim().toLowerCase();
  return orders.filter((o) => o.customerEmail?.toLowerCase() === clean);
}

export function addOrderNote(
  order: ShopOrder,
  note: { text: string; visibility?: OrderNote["visibility"]; author: string; now?: Date },
): ShopOrder {
  const text = note.text.trim();
  if (!text) throw new Error("Order note text is required");
  const createdAt = (note.now ?? new Date()).toISOString();
  const entry: OrderNote = {
    id: `note-${createdAt}-${(order.notes ?? []).length + 1}`,
    text,
    visibility: note.visibility ?? "internal",
    author: note.author,
    createdAt,
  };
  return { ...order, notes: [...(order.notes ?? []), entry] };
}

/** Money already refunded (processed/approved) against an order. */
export function refundedMinor(order: ShopOrder): number {
  return (order.refunds ?? [])
    .filter((r) => r.status === "processed" || r.status === "approved" || r.status === "manual")
    .reduce((sum, r) => sum + r.amountMinor, 0);
}

export function refundableMinor(order: ShopOrder): number {
  return Math.max(0, order.totalMinor - refundedMinor(order));
}

/**
 * Record a refund. Kelik never moves money: with a merchant
 * REFUNDS endpoint the refund is a gateway *request* that
 * backend executes with its own secret keys; without one it is
 * recorded as manual (merchant refunds in their provider and
 * marks it processed). Amount can never exceed what was paid
 * minus earlier refunds.
 */
export function createRefund(
  order: ShopOrder,
  input: { amountMinor: number; reason?: string; restock?: boolean; createdBy: string; gatewayEndpoint?: string; now?: Date },
): { order: ShopOrder; refund: ShopRefund; gatewayRequest: { endpoint: string; body: Record<string, unknown> } | null } {
  if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new Error("Refund amount must be a positive whole number of minor units");
  }
  if (order.status === "cancelled" || order.status === "failed") {
    throw new Error(`Order ${order.id} is ${order.status} — there is nothing to refund`);
  }
  const refundable = refundableMinor(order);
  if (input.amountMinor > refundable) {
    throw new Error(
      `Refund exceeds the refundable amount for order ${order.id} (paid minus earlier refunds)`,
    );
  }
  const createdAt = (input.now ?? new Date()).toISOString();
  const gateway = Boolean(input.gatewayEndpoint);
  const refund: ShopRefund = {
    id: `ref-${createdAt}-${(order.refunds ?? []).length + 1}`,
    orderId: order.id,
    amountMinor: input.amountMinor,
    reason: (input.reason ?? "").trim(),
    status: gateway ? "requested" : "manual",
    route: gateway ? "gateway" : "manual",
    restock: Boolean(input.restock),
    createdBy: input.createdBy,
    createdAt,
  };
  const fullyRefunded = refundedMinor(order) + input.amountMinor >= order.totalMinor;
  const next: ShopOrder = {
    ...order,
    refunds: [...(order.refunds ?? []), refund],
    status: fullyRefunded && refund.status !== "requested" ? "refunded" : order.status,
  };
  return {
    order: next,
    refund,
    gatewayRequest: gateway
      ? {
        endpoint: input.gatewayEndpoint as string,
        body: {
          action: "refund", orderId: order.id, refundId: refund.id,
          amountMinor: refund.amountMinor, reason: refund.reason, restock: refund.restock,
        },
      }
      : null,
  };
}

export function setRefundStatus(order: ShopOrder, refundId: string, status: RefundStatus): ShopOrder {
  const refunds = (order.refunds ?? []).map((r) => (r.id === refundId ? { ...r, status } : r));
  const next: ShopOrder = { ...order, refunds };
  if (refundedMinor(next) >= next.totalMinor && next.totalMinor > 0) next.status = "refunded";
  return next;
}

/**
 * Status-change email model. Sending happens through the
 * merchant's own mail endpoint / SMTP settings (Studio ops) —
 * Kelik never sends from a central server.
 */
export function orderStatusEmail(
  config: Pick<ShopConfig, "currency" | "storeName" | "mailEndpoint">,
  order: ShopOrder,
  status: OrderStatus,
): { to: string; subject: string; text: string; kind: "order-status"; endpoint: string } | null {
  if (!order.customerEmail) return null;
  const store = config.storeName || "the shop";
  const total = formatMoney(config.currency, order.totalMinor);
  const lines: Record<OrderStatus, string> = {
    new: `Thank you — order ${order.id} (${total}) is received and being prepared.`,
    "on-hold": `Order ${order.id} (${total}) is on hold. We will email when it moves again.`,
    paid: `Payment received for order ${order.id} (${total}). Thank you.`,
    processing: `Order ${order.id} (${total}) is being prepared.`,
    shipped: `Order ${order.id} (${total}) has shipped.`,
    completed: `Order ${order.id} (${total}) is complete. Thank you for shopping with ${store}.`,
    cancelled: `Order ${order.id} (${total}) has been cancelled.`,
    failed: `Payment for order ${order.id} (${total}) did not go through. Please try again or contact ${store}.`,
    refunded: `Order ${order.id} (${total}) has been refunded.`,
  };
  const customerNotes = (order.notes ?? []).filter((n) => n.visibility === "customer");
  const noteText = customerNotes.length > 0
    ? `\n\nNote from ${store}: ${customerNotes[customerNotes.length - 1]?.text}`
    : "";
  return {
    to: order.customerEmail.toLowerCase(),
    subject: `Order ${order.id} — ${status}`,
    text: `${lines[status]}${noteText}`,
    kind: "order-status",
    endpoint: config.mailEndpoint ?? "",
  };
}

/** Low-stock alert list for Studio (product + variation level). */
export function lowStockProducts(
  config: ShopConfig,
  threshold = 3,
): ShopProduct[] {
  return config.products.filter((p) => {
    const limit = p.lowStockThreshold ?? threshold;
    if ((p.variations ?? []).length > 0) {
      return (p.variations ?? []).some((v) => v.stock !== null && v.stock <= limit);
    }
    return p.stock !== null && p.stock <= limit;
  });
}

export function lowStockVariations(
  config: ShopConfig,
  threshold = 3,
): { product: ShopProduct; variation: ShopVariation }[] {
  const out: { product: ShopProduct; variation: ShopVariation }[] = [];
  for (const product of config.products) {
    const limit = product.lowStockThreshold ?? threshold;
    for (const variation of product.variations ?? []) {
      if (variation.stock !== null && variation.stock <= limit) out.push({ product, variation });
    }
  }
  return out;
}

/* ---------------- Verified-buyer reviews (spec 3.19) ---------------- */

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

const REVIEWABLE_STATUSES: OrderStatus[] = ["paid", "processing", "shipped", "completed"];

/**
 * A review is only ever accepted from a verified buyer: the
 * email must match an order that contains the product and was
 * paid/completed. The merchant backend re-checks the same rule
 * server-side (this model is the shared contract).
 */
export function canReview(orders: ShopOrder[], email: string, productSku: string): ShopOrder | null {
  const clean = email.trim().toLowerCase();
  return orders.find((o) =>
    o.customerEmail?.toLowerCase() === clean
    && REVIEWABLE_STATUSES.includes(o.status)
    && o.lines.some((l) => l.sku === productSku)) ?? null;
}

export function createReview(
  orders: ShopOrder[],
  input: { productSku: string; email: string; name?: string; rating: number; title?: string; text: string; now?: Date },
): ShopReview {
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
    throw new Error("Rating must be a whole number from 1 to 5");
  }
  if (!input.text.trim()) throw new Error("Review text is required");
  const order = canReview(orders, input.email, input.productSku);
  if (!order) {
    throw new Error("Only verified buyers can review this product — no paid order for this email contains it");
  }
  const createdAt = (input.now ?? new Date()).toISOString();
  return {
    id: `rev-${createdAt}-${input.productSku}`,
    productSku: input.productSku,
    orderId: order.id,
    customerEmail: input.email.trim().toLowerCase(),
    customerName: (input.name ?? "").trim(),
    rating: input.rating,
    title: (input.title ?? "").trim(),
    text: input.text.trim(),
    status: "pending",
    verifiedBuyer: true,
    createdAt,
  };
}

export function reviewAggregate(reviews: ShopReview[], productSku: string): { count: number; average: number } {
  const approved = reviews.filter((r) => r.productSku === productSku && r.status === "approved");
  if (approved.length === 0) return { count: 0, average: 0 };
  const average = approved.reduce((sum, r) => sum + r.rating, 0) / approved.length;
  return { count: approved.length, average: Math.round(average * 10) / 10 };
}

/* ---------------- Downloadable / virtual delivery (spec 3.19) ---------------- */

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
export function downloadEntitlements(order: ShopOrder): DownloadEntitlement[] {
  if (!REVIEWABLE_STATUSES.includes(order.status)) return [];
  return order.lines
    .filter((l) => l.downloadable && l.downloadId)
    .map((l) => ({
      orderId: order.id,
      productSku: l.sku,
      variationSku: l.variationSku,
      downloadId: l.downloadId,
      customerEmail: order.customerEmail,
    }));
}

export function downloadLinkRequest(
  config: Pick<ShopConfig, "downloadsEndpoint">,
  entitlement: DownloadEntitlement,
): { endpoint: string; body: Record<string, unknown> } {
  if (!config.downloadsEndpoint) {
    throw new Error("This shop has no merchant download endpoint connected — secure links cannot be issued");
  }
  return {
    endpoint: config.downloadsEndpoint,
    body: { action: "download-link", ...entitlement },
  };
}

/* ---------------- Checkout fields (spec 3.19) ---------------- */

export function validateCheckoutFields(
  fields: ShopCheckoutField[],
  values: Record<string, string>,
): { ok: boolean; errors: Record<string, string>; clean: Record<string, string> } {
  const errors: Record<string, string> = {};
  const clean: Record<string, string> = {};
  for (const field of fields) {
    const value = (values[field.id] ?? "").trim();
    clean[field.id] = value;
    if (field.required && !value) {
      errors[field.id] = `${field.label} is required`;
      continue;
    }
    if (!value) continue;
    if (field.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      errors[field.id] = `${field.label} must be a valid email`;
    } else if (field.type === "select" && field.options.length > 0 && !field.options.includes(value)) {
      errors[field.id] = `${field.label} must be one of: ${field.options.join(", ")}`;
    } else if (field.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      errors[field.id] = `${field.label} must be a date (YYYY-MM-DD)`;
    } else if (field.type === "checkbox" && !["true", "false", "yes", "no"].includes(value.toLowerCase())) {
      errors[field.id] = `${field.label} must be yes or no`;
    }
  }
  return { ok: Object.keys(errors).length === 0, errors, clean };
}

/* ---------------- Customers (Studio model, spec 3.19) ---------------- */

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

const PAID_STATUSES: OrderStatus[] = ["paid", "processing", "shipped", "completed"];

/** Derive the customer list from orders (guest + account buyers). */
export function customersFromOrders(orders: ShopOrder[]): ShopCustomer[] {
  const byEmail = new Map<string, ShopCustomer>();
  for (const order of [...orders].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const email = order.customerEmail?.trim().toLowerCase();
    if (!email) continue;
    const existing = byEmail.get(email) ?? {
      email, name: "", phone: "", address: "", country: "",
      orderCount: 0, spentMinor: 0, lastOrderAt: "", lastOrderId: "",
      guest: true, notes: "",
    };
    existing.orderCount += 1;
    if (PAID_STATUSES.includes(order.status)) {
      existing.spentMinor += order.totalMinor - refundedMinor(order);
    }
    if (order.customerName) existing.name = order.customerName;
    if (order.customerPhone) existing.phone = order.customerPhone;
    if (order.address) existing.address = order.address;
    if (order.country) existing.country = order.country;
    existing.lastOrderAt = order.createdAt;
    existing.lastOrderId = order.id;
    byEmail.set(email, existing);
  }
  return [...byEmail.values()].sort((a, b) => b.spentMinor - a.spentMinor);
}

export function searchCustomers(customers: ShopCustomer[], query: string): ShopCustomer[] {
  const q = query.trim().toLowerCase();
  if (!q) return customers;
  return customers.filter((c) =>
    [c.email, c.name, c.phone, c.country].join(" ").toLowerCase().includes(q));
}

/* ---------------- Sales reports (Studio model, spec 3.19) ---------------- */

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
  topProducts: { sku: string; name: string; qty: number; revenueMinor: number }[];
  byDay: { date: string; orders: number; grossMinor: number; netMinor: number }[];
  byStatus: Record<string, number>;
  byMethod: Record<string, number>;
}

export function salesReport(
  orders: ShopOrder[],
  range: { from?: string; to?: string } = {},
): SalesReport {
  const from = range.from ?? "";
  const to = range.to ?? "";
  const inRange = orders.filter((o) => {
    const day = o.createdAt.slice(0, 10);
    return (!from || day >= from) && (!to || day <= to);
  });
  const counted = inRange.filter((o) => o.status !== "cancelled" && o.status !== "failed");
  const paid = counted.filter((o) => PAID_STATUSES.includes(o.status));
  const refundMinor = counted.reduce((sum, o) => sum + refundedMinor(o), 0);
  const grossMinor = counted.reduce((sum, o) => sum + o.totalMinor, 0);
  const netMinor = paid.reduce((sum, o) => sum + o.totalMinor, 0) - refundMinor;
  const productMap = new Map<string, { sku: string; name: string; qty: number; revenueMinor: number }>();
  const dayMap = new Map<string, { date: string; orders: number; grossMinor: number; netMinor: number }>();
  const byStatus: Record<string, number> = {};
  const byMethod: Record<string, number> = {};
  for (const order of inRange) byStatus[order.status] = (byStatus[order.status] ?? 0) + 1;
  for (const order of counted) {
    byMethod[order.method] = (byMethod[order.method] ?? 0) + 1;
    const day = order.createdAt.slice(0, 10);
    const entry = dayMap.get(day) ?? { date: day, orders: 0, grossMinor: 0, netMinor: 0 };
    entry.orders += 1;
    entry.grossMinor += order.totalMinor;
    if (PAID_STATUSES.includes(order.status)) entry.netMinor += order.totalMinor - refundedMinor(order);
    dayMap.set(day, entry);
    if (!PAID_STATUSES.includes(order.status)) continue;
    for (const line of order.lines) {
      const key = line.variationSku || line.sku;
      const product = productMap.get(key) ?? { sku: key, name: line.name, qty: 0, revenueMinor: 0 };
      product.qty += line.qty;
      product.revenueMinor += line.lineMinor;
      productMap.set(key, product);
    }
  }
  return {
    from, to,
    orderCount: counted.length,
    paidOrderCount: paid.length,
    grossMinor,
    netMinor,
    refundMinor,
    discountMinor: counted.reduce((sum, o) => sum + (o.discountMinor ?? 0), 0),
    shippingMinor: counted.reduce((sum, o) => sum + (o.shippingMinor ?? 0), 0),
    taxMinor: counted.reduce((sum, o) => sum + (o.taxMinor ?? 0), 0),
    itemsSold: paid.reduce((sum, o) => sum + o.lines.reduce((s, l) => s + l.qty, 0), 0),
    averageOrderMinor: paid.length > 0 ? Math.round(netMinor / paid.length) : 0,
    topProducts: [...productMap.values()]
      .sort((a, b) => b.revenueMinor - a.revenueMinor || b.qty - a.qty)
      .slice(0, 10),
    byDay: [...dayMap.values()].sort((a, b) => a.date.localeCompare(b.date)),
    byStatus,
    byMethod,
  };
}

export function salesReportCsv(report: SalesReport): string {
  const rows = [
    "date,orders,gross_minor,net_minor",
    ...report.byDay.map((d) => `${d.date},${d.orders},${d.grossMinor},${d.netMinor}`),
    "",
    "sku,product,qty,revenue_minor",
    ...report.topProducts.map((p) =>
      `${p.sku},"${p.name.replace(/"/g, '""')}",${p.qty},${p.revenueMinor}`),
  ];
  return rows.join("\n");
}

/* ---------------- Abandoned cart (spec 3.19) ---------------- */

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

export function abandonedReminderDue(
  cart: AbandonedCart,
  delayHours: number,
  now: Date = new Date(),
): boolean {
  if (!cart.consent || cart.recoveredOrderId || cart.lines.length === 0) return false;
  if (!cart.email && !cart.phone) return false;
  const dueAt = new Date(cart.capturedAt).getTime() + delayHours * 3600_000;
  return now.getTime() >= dueAt;
}

export function abandonedReminderMessage(
  config: Pick<ShopConfig, "currency" | "storeName" | "whatsapp" | "mailEndpoint">,
  cart: AbandonedCart,
  shopUrl: string,
): { email: { to: string; subject: string; text: string; kind: "abandoned-cart"; endpoint: string } | null; whatsappUrl: string } {
  const store = config.storeName || "the shop";
  const total = formatMoney(config.currency, cart.totalMinor);
  const text = `You left items worth ${total} in your cart at ${store}. `
    + `Finish your order here: ${shopUrl} — no account needed.`;
  return {
    email: cart.email
      ? {
        to: cart.email.toLowerCase(),
        subject: `Your cart at ${store} is waiting`,
        text,
        kind: "abandoned-cart",
        endpoint: config.mailEndpoint ?? "",
      }
      : null,
    whatsappUrl: cart.phone
      ? `https://wa.me/${cart.phone.replace(/[^\d]/g, "")}?text=${encodeURIComponent(text)}`
      : "",
  };
}

/* ---------------- Rendering ---------------- */

export function escapeShopHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
export function escapeShopAttr(s: string): string {
  return escapeShopHtml(s).replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function priceText(config: ShopConfig, product: ShopProduct): string {
  const range = productPriceRangeMinor(product);
  const shown = (minor: number) => formatMoney(
    config.currency,
    displayPriceMinor(config, minor, product.taxClass ?? "standard", product.taxStatus ?? "taxable"),
  );
  if ((product.variations ?? []).length > 0) {
    return range.minMinor === range.maxMinor
      ? shown(range.minMinor)
      : `${shown(range.minMinor)} – ${shown(range.maxMinor)}`;
  }
  return shown(range.minMinor);
}

function isOnSale(product: ShopProduct): boolean {
  return (product.variations ?? []).length === 0
    && effectivePriceMinor(product) < product.priceMinor;
}

function stockText(product: ShopProduct): string {
  if ((product.variations ?? []).length > 0) {
    return productInStock(product) ? "" : "Out of stock";
  }
  if (product.stock !== null && product.stock <= 0) {
    return product.backorders ? "Available on backorder" : "Out of stock";
  }
  const limit = product.lowStockThreshold ?? 3;
  if (product.stock !== null && product.stock <= limit) return `Only ${product.stock} left`;
  return "";
}

/** Visible text tokens of a rendered shop, in render order (mirror). */
export function shopVisibleTokens(config: ShopConfig): string[] {
  const tokens: string[] = ["Shop", "Cart (0)"];
  tokens.push("Search products");
  const categories = shopCategories(config);
  if (categories.length > 0) tokens.push("Category", "All categories", ...categories);
  const tags = shopTags(config);
  if (tags.length > 0) tokens.push("Tag", "All tags", ...tags);
  tokens.push("Sort by", "Featured", "Name", "Price: low to high", "Price: high to low", "Newest");
  tokens.push("In stock only");
  if ((config.fxRates ?? []).length > 0) {
    tokens.push("Currency", config.currencyCode || config.currency,
      ...(config.fxRates ?? []).map((f) => f.code));
  }
  for (const p of config.products) {
    if (p.photo) tokens.push(p.alt);
    if (p.featured) tokens.push("Featured");
    tokens.push(p.name);
    if ((p.categories ?? []).length > 0) tokens.push((p.categories ?? []).join(", "));
    if (p.description) tokens.push(p.description);
    for (const attr of p.attributes ?? []) {
      if (!attr.visible) continue;
      if ((p.variations ?? []).length > 0) {
        tokens.push(attr.name, `Choose ${attr.name}`, ...attr.values);
      } else {
        tokens.push(`${attr.name}: ${attr.values.join(", ")}`);
      }
    }
    if (p.type === "grouped") {
      for (const childSku of p.group ?? []) {
        const child = config.products.find((c) => c.sku === childSku);
        if (!child) continue;
        tokens.push(child.name, priceText(config, child));
        tokens.push(productInStock(child) ? "Add to cart" : "Out of stock");
      }
    } else if (p.type === "external") {
      tokens.push(priceText(config, p), p.externalButton || "Buy now");
    } else {
      if (isOnSale(p)) {
        tokens.push(formatMoney(config.currency, displayPriceMinor(
          config, p.priceMinor, p.taxClass ?? "standard", p.taxStatus ?? "taxable",
        )));
      }
      tokens.push(priceText(config, p));
      if ((config.taxes ?? []).length > 0 && p.taxStatus !== "none") {
        tokens.push((config.taxDisplay ?? "incl") === "incl" ? "Includes tax" : "Excludes tax");
      }
      if (p.downloadable) tokens.push("Digital download");
      else if (p.virtual) tokens.push("No shipping needed");
      const stock = stockText(p);
      if (stock) tokens.push(stock);
      if (stock !== "Out of stock") tokens.push("Add to cart");
    }
    for (const kind of ["upsell", "related"] as const) {
      const linked = linkedProducts(config, p.sku, kind);
      if (linked.length === 0) continue;
      tokens.push(kind === "upsell" ? "Upgrade to" : "You may also like");
      for (const item of linked) tokens.push(item.name, priceText(config, item));
    }
  }
  tokens.push("Your cart", "Your cart is empty.");
  const crossSells = [...new Map(
    config.products.flatMap((p) => linkedProducts(config, p.sku, "crossSell"))
      .map((p) => [p.sku, p]),
  ).values()];
  if (crossSells.length > 0) {
    tokens.push("Add to your order");
    for (const item of crossSells) {
      tokens.push(item.name, priceText(config, item));
      tokens.push(productInStock(item) ? "Add to cart" : "Out of stock");
    }
  }
  tokens.push("Discount code", "Apply");
  if ((config.shipping ?? []).length > 0 || (config.taxes ?? []).length > 0) {
    tokens.push("Delivery country (code)", "Postcode");
  }
  if ((config.shipping ?? []).length > 0) {
    tokens.push("Shipping method", "Calculated from your address");
  }
  const zero = formatMoney(config.currency, 0);
  tokens.push("Subtotal", zero, "Discount", zero, "Shipping", zero, "Tax", zero, "Total", zero);
  if ((config.fxRates ?? []).length > 0) {
    tokens.push(`Display prices in another currency are guidance only — you are charged in ${config.currencyCode || config.currency}.`);
  }
  tokens.push("Your name", "Your email", "Your phone", "Delivery address");
  for (const field of config.checkoutFields ?? []) {
    tokens.push(field.label + (field.required ? " (required)" : ""));
    if (field.type === "select") tokens.push("Choose", ...field.options);
    if (field.type === "checkbox") tokens.push("Yes");
  }
  if (config.abandonedEndpoint) {
    tokens.push("Email me a reminder if I leave items in my cart");
  }
  if (config.stripeLink) tokens.push("Pay by card");
  if (config.paypalLink) tokens.push("Pay with PayPal");
  if (config.cod) tokens.push("Cash on delivery");
  if (config.whatsapp) tokens.push("Order on WhatsApp");
  if (config.reviewsEndpoint) {
    tokens.push(
      "Reviews",
      "Only verified buyers can review — your email must match a paid order containing the product.",
      "Product",
      ...config.products.filter((p) => p.type !== "external").map((p) => p.name),
      "Your email",
      "Rating",
      "5", "4", "3", "2", "1",
      "Your review",
      "Submit review",
    );
  }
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
 * the runtime (SHOP_RUNTIME_JS) wires filter/cart/checkout.
 * No-JS visitors still see products, prices and the WhatsApp route.
 */
export function renderShopHtml(config: ShopConfig): string {
  const data = escapeShopAttr(JSON.stringify(config));
  const categories = shopCategories(config);
  const tags = shopTags(config);
  const toolbar =
    `<div class="k-shop-tools">` +
    `<label class="k-shop-field">Search products<input type="search" data-kelik-search autocomplete="off"></label>` +
    (categories.length > 0
      ? `<label class="k-shop-field">Category<select data-kelik-category><option value="">All categories</option>${categories.map((c) => `<option value="${escapeShopAttr(c)}">${escapeShopHtml(c)}</option>`).join("")}</select></label>`
      : "") +
    (tags.length > 0
      ? `<label class="k-shop-field">Tag<select data-kelik-tag><option value="">All tags</option>${tags.map((t) => `<option value="${escapeShopAttr(t)}">${escapeShopHtml(t)}</option>`).join("")}</select></label>`
      : "") +
    `<label class="k-shop-field">Sort by<select data-kelik-sort>` +
    `<option value="featured">Featured</option><option value="name">Name</option>` +
    `<option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option>` +
    `<option value="newest">Newest</option></select></label>` +
    `<label class="k-shop-check"><input type="checkbox" data-kelik-instock> In stock only</label>` +
    ((config.fxRates ?? []).length > 0
      ? `<label class="k-shop-field">Currency<select data-kelik-currency><option value="${escapeShopAttr(config.currencyCode ?? "")}">${escapeShopHtml(config.currencyCode || config.currency)}</option>${(config.fxRates ?? []).map((f) => `<option value="${escapeShopAttr(f.code)}">${escapeShopHtml(f.code)}</option>`).join("")}</select></label>`
      : "") +
    `</div>`;

  const linkedHtml = (p: ShopProduct): string => {
    let html = "";
    for (const kind of ["upsell", "related"] as const) {
      const linked = linkedProducts(config, p.sku, kind);
      if (linked.length === 0) continue;
      html += `<p class="k-shop-linked-title">${kind === "upsell" ? "Upgrade to" : "You may also like"}</p><ul class="k-shop-linked">`
        + linked.map((item) =>
          `<li><a href="#${escapeShopAttr(item.sku)}">${escapeShopHtml(item.name)}</a> <span data-kelik-price-for="${escapeShopAttr(item.sku)}">${escapeShopHtml(priceText(config, item))}</span></li>`,
        ).join("")
        + `</ul>`;
    }
    return html;
  };

  const cards = config.products
    .map((p) => {
      const stock = stockText(p);
      const range = productPriceRangeMinor(p);
      let body = "";
      if (p.type === "grouped") {
        body = `<div class="k-shop-group">` + (p.group ?? []).map((childSku) => {
          const child = config.products.find((c) => c.sku === childSku);
          if (!child) return "";
          return `<div class="k-shop-group-row"><span>${escapeShopHtml(child.name)}</span>`
            + `<span data-kelik-price-for="${escapeShopAttr(child.sku)}">${escapeShopHtml(priceText(config, child))}</span>`
            + (productInStock(child)
              ? `<button type="button" class="k-shop-add" data-kelik-add="${escapeShopAttr(child.sku)}">Add to cart</button>`
              : `<span class="k-shop-out">Out of stock</span>`)
            + `</div>`;
        }).join("") + `</div>`;
      } else if (p.type === "external") {
        body = `<p class="k-shop-price" data-kelik-price-for="${escapeShopAttr(p.sku)}">${escapeShopHtml(priceText(config, p))}</p>`
          + `<a class="k-shop-add" href="${escapeShopAttr(safeUrl(p.externalUrl ?? "") || "#")}" rel="noopener">${escapeShopHtml(p.externalButton || "Buy now")}</a>`;
      } else {
        const attrs = (p.attributes ?? []).filter((a) => a.visible).map((attr) =>
          (p.variations ?? []).length > 0
            ? `<label class="k-shop-field">${escapeShopHtml(attr.name)}<select data-kelik-attr="${escapeShopAttr(attr.name)}"><option value="">Choose ${escapeShopHtml(attr.name)}</option>${attr.values.map((v) => `<option value="${escapeShopAttr(v)}">${escapeShopHtml(v)}</option>`).join("")}</select></label>`
            : `<p class="k-shop-attr">${escapeShopHtml(attr.name)}: ${escapeShopHtml(attr.values.join(", "))}</p>`,
        ).join("");
        body = attrs
          + (isOnSale(p)
            ? `<p class="k-shop-was"><s>${escapeShopHtml(formatMoney(config.currency, displayPriceMinor(config, p.priceMinor, p.taxClass ?? "standard", p.taxStatus ?? "taxable")))}</s></p>`
            : "")
          + `<p class="k-shop-price" data-kelik-price-for="${escapeShopAttr(p.sku)}">${escapeShopHtml(priceText(config, p))}</p>`
          + ((config.taxes ?? []).length > 0 && p.taxStatus !== "none"
            ? `<p class="k-shop-taxnote">${(config.taxDisplay ?? "incl") === "incl" ? "Includes tax" : "Excludes tax"}</p>`
            : "")
          + (p.downloadable
            ? `<p class="k-shop-kind">Digital download</p>`
            : p.virtual ? `<p class="k-shop-kind">No shipping needed</p>` : "")
          + (stock ? `<p class="k-shop-out">${escapeShopHtml(stock)}</p>` : "")
          + (stock !== "Out of stock"
            ? `<button type="button" class="k-shop-add" data-kelik-add="${escapeShopAttr(p.sku)}">Add to cart</button>`
            : "");
      }
      return (
        `<article class="k-shop-card" id="${escapeShopAttr(p.sku)}" data-kelik-card="${escapeShopAttr(p.sku)}" data-kelik-categories="${escapeShopAttr((p.categories ?? []).join(","))}" data-kelik-tags="${escapeShopAttr((p.tags ?? []).join(","))}" data-kelik-price-min="${range.minMinor}" data-kelik-price-max="${range.maxMinor}" data-kelik-featured="${p.featured ? "1" : "0"}" data-kelik-instock="${productInStock(p) ? "1" : "0"}">` +
        (p.photo
          ? `<img class="k-shop-photo" data-kelik-photo src="${escapeShopAttr(safeUrl(p.photo))}" alt="${escapeShopAttr(p.alt)}" loading="lazy" decoding="async">`
          : "") +
        (p.featured ? `<p class="k-shop-badge">Featured</p>` : "") +
        `<h3 class="k-shop-name">${escapeShopHtml(p.name)}</h3>` +
        ((p.categories ?? []).length > 0
          ? `<p class="k-shop-cats">${escapeShopHtml((p.categories ?? []).join(", "))}</p>` : "") +
        (p.description ? `<p class="k-shop-desc">${escapeShopHtml(p.description)}</p>` : "") +
        body +
        linkedHtml(p) +
        `</article>`
      );
    })
    .join("");

  const crossSells = [...new Map(
    config.products.flatMap((p) => linkedProducts(config, p.sku, "crossSell"))
      .map((p) => [p.sku, p]),
  ).values()];
  const zero = escapeShopHtml(formatMoney(config.currency, 0));
  const customFields = (config.checkoutFields ?? []).map((field) => {
    const label = escapeShopHtml(field.label + (field.required ? " (required)" : ""));
    if (field.type === "select") {
      return `<label class="k-shop-field">${label}<select data-kelik-field="${escapeShopAttr(field.id)}"><option value="">Choose</option>${field.options.map((o) => `<option value="${escapeShopAttr(o)}">${escapeShopHtml(o)}</option>`).join("")}</select></label>`;
    }
    if (field.type === "checkbox") {
      return `<label class="k-shop-check"><input type="checkbox" data-kelik-field="${escapeShopAttr(field.id)}"> ${label} <span>Yes</span></label>`;
    }
    if (field.type === "textarea") {
      return `<label class="k-shop-field">${label}<textarea data-kelik-field="${escapeShopAttr(field.id)}" placeholder="${escapeShopAttr(field.placeholder)}"></textarea></label>`;
    }
    const inputType = ["text", "email", "tel", "number", "date"].includes(field.type) ? field.type : "text";
    return `<label class="k-shop-field">${label}<input type="${inputType}" data-kelik-field="${escapeShopAttr(field.id)}" placeholder="${escapeShopAttr(field.placeholder)}"></label>`;
  }).join("");

  return (
    `<section class="k-shop${config.className ? ` ${escapeShopAttr(config.className)}` : ""}" data-kelik-shop="${escapeShopAttr(config.id)}" data-kelik-shop-config="${data}">` +
    `<div class="k-shop-head"><h2>Shop</h2>` +
    `<button type="button" class="k-shop-cartbtn" data-kelik-cart-open>Cart (0)</button></div>` +
    toolbar +
    `<div class="k-shop-grid">${cards}</div>` +
    `<div class="k-shop-checkout" data-kelik-checkout>` +
    `<h3>Your cart</h3>` +
    `<p class="k-shop-empty" data-kelik-cart-empty>Your cart is empty.</p>` +
    `<div class="k-shop-lines" data-kelik-cart-lines></div>` +
    (crossSells.length > 0
      ? `<p class="k-shop-linked-title">Add to your order</p><div class="k-shop-cross">`
        + crossSells.map((item) =>
          `<div class="k-shop-group-row"><span>${escapeShopHtml(item.name)}</span>`
          + `<span data-kelik-price-for="${escapeShopAttr(item.sku)}">${escapeShopHtml(priceText(config, item))}</span>`
          + (productInStock(item)
            ? `<button type="button" class="k-shop-add" data-kelik-add="${escapeShopAttr(item.sku)}">Add to cart</button>`
            : `<span class="k-shop-out">Out of stock</span>`)
          + `</div>`,
        ).join("") + `</div>`
      : "") +
    `<label class="k-shop-field">Discount code<input type="text" data-kelik-discount autocomplete="off"></label>` +
    `<button type="button" class="k-shop-apply" data-kelik-apply>Apply</button>` +
    ((config.shipping ?? []).length > 0 || (config.taxes ?? []).length > 0
      ? `<label class="k-shop-field">Delivery country (code)<input type="text" data-kelik-country autocomplete="country" value="${escapeShopAttr(config.country ?? "")}"></label>`
        + `<label class="k-shop-field">Postcode<input type="text" data-kelik-postcode autocomplete="postal-code"></label>`
      : "") +
    ((config.shipping ?? []).length > 0
      ? `<label class="k-shop-field">Shipping method<select data-kelik-shipping><option value="">Calculated from your address</option></select></label>`
      : "") +
    `<p class="k-shop-row">Subtotal</p><p class="k-shop-amount" data-kelik-subtotal>${zero}</p>` +
    `<p class="k-shop-row">Discount</p><p class="k-shop-amount" data-kelik-discount-amount>${zero}</p>` +
    `<p class="k-shop-row">Shipping</p><p class="k-shop-amount" data-kelik-shipping-amount>${zero}</p>` +
    `<p class="k-shop-row">Tax</p><p class="k-shop-amount" data-kelik-tax-amount>${zero}</p>` +
    `<p class="k-shop-row">Total</p><p class="k-shop-amount" data-kelik-total>${zero}</p>` +
    ((config.fxRates ?? []).length > 0
      ? `<p class="k-shop-note">Display prices in another currency are guidance only — you are charged in ${escapeShopHtml(config.currencyCode || config.currency)}.</p>`
      : "") +
    `<label class="k-shop-field">Your name<input type="text" data-kelik-name autocomplete="name"></label>` +
    `<label class="k-shop-field">Your email<input type="email" data-kelik-email autocomplete="email"></label>` +
    `<label class="k-shop-field">Your phone<input type="tel" data-kelik-phone autocomplete="tel"></label>` +
    `<label class="k-shop-field">Delivery address<input type="text" data-kelik-address autocomplete="street-address"></label>` +
    customFields +
    (config.abandonedEndpoint
      ? `<label class="k-shop-check"><input type="checkbox" data-kelik-abandoned-consent> Email me a reminder if I leave items in my cart</label>`
      : "") +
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
    (config.reviewsEndpoint
      ? `<div class="k-shop-reviews" data-kelik-reviews><h3>Reviews</h3>`
        + `<p class="k-shop-note">Only verified buyers can review — your email must match a paid order containing the product.</p>`
        + `<label class="k-shop-field">Product<select data-kelik-review-product>${config.products.filter((p) => p.type !== "external").map((p) => `<option value="${escapeShopAttr(p.sku)}">${escapeShopHtml(p.name)}</option>`).join("")}</select></label>`
        + `<label class="k-shop-field">Your email<input type="email" data-kelik-review-email autocomplete="email"></label>`
        + `<label class="k-shop-field">Rating<select data-kelik-review-rating><option value="5">5</option><option value="4">4</option><option value="3">3</option><option value="2">2</option><option value="1">1</option></select></label>`
        + `<label class="k-shop-field">Your review<textarea data-kelik-review-text></textarea></label>`
        + `<button type="button" class="k-shop-paybtn" data-kelik-review-submit>Submit review</button></div>`
      : "") +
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

/** Shop CSS (8-point spacing, 44px tap targets, no click border).
 * Grid/card/photo/badge/price defaults are :where() rules
 * (specificity 0): a theme's k-shop-grid/k-shop-card/k-shop-photo/
 * k-shop-badge/k-shop-price classes in STYLES override them even
 * though this built-in CSS is emitted after author classes. */
export const SHOP_CSS = [
  ".k-shop{max-width:1100px;margin:0 auto;padding:24px 16px;box-sizing:border-box}",
  ".k-shop *{box-sizing:border-box;min-width:0}",
  ".k-shop a{overflow-wrap:anywhere}",
  ".k-shop-head{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:24px}",
  ".k-shop-head h2{margin:0}",
  ".k-shop-cartbtn,.k-shop-add,.k-shop-apply,.k-shop-paybtn{min-height:44px;padding:12px 20px;border-radius:999px;border:2px solid currentColor;background:transparent;color:inherit;font:inherit;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;text-decoration:none}",
  ".k-shop-cartbtn:focus-visible,.k-shop-add:focus-visible,.k-shop-apply:focus-visible,.k-shop-paybtn:focus-visible{outline:3px solid currentColor;outline-offset:2px}",
  ".k-shop-tools{display:flex;flex-wrap:wrap;gap:16px;align-items:end;margin-bottom:24px}",
  ".k-shop-tools .k-shop-field{flex:1 1 160px}",
  ".k-shop-check{display:flex;align-items:center;gap:8px;min-height:44px;font-weight:600}",
  ".k-shop-check input{width:24px;height:24px;flex:none}",
  ":where(.k-shop-grid){display:grid;grid-template-columns:repeat(auto-fill,minmax(min(240px,100%),1fr));gap:24px}",
  ":where(.k-shop-card){display:flex;flex-direction:column;gap:8px}",
  ":where(.k-shop-photo){width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:16px;display:block}",
  ":where(.k-shop-badge){margin:0;font-weight:800;text-transform:uppercase;letter-spacing:.04em}",
  ".k-shop-name{margin:8px 0 0}",
  ".k-shop-cats,.k-shop-desc,.k-shop-attr,.k-shop-taxnote,.k-shop-kind,.k-shop-note{margin:0;overflow-wrap:anywhere}",
  ":where(.k-shop-price){margin:0;font-weight:800;font-size:1.125rem}",
  ".k-shop-was{margin:0;opacity:.65}",
  ".k-shop-out{margin:0;font-weight:700;opacity:.65}",
  ".k-shop-add{margin-top:auto;align-self:flex-start}",
  ".k-shop-linked-title{margin:8px 0 0;font-weight:700}",
  ".k-shop-linked{margin:0;padding-left:20px;display:grid;gap:4px}",
  ".k-shop-group,.k-shop-cross{display:grid;gap:8px}",
  ".k-shop-group-row{display:flex;align-items:center;gap:8px;justify-content:space-between;flex-wrap:wrap}",
  ".k-shop-checkout{margin-top:40px;display:grid;gap:16px;max-width:560px}",
  ".k-shop-checkout h3{margin:0}",
  ".k-shop-lines{display:grid;gap:8px}",
  ".k-shop-line{display:flex;align-items:center;gap:8px;justify-content:space-between}",
  ".k-shop-line button{min-width:44px;min-height:44px;border-radius:999px;border:2px solid currentColor;background:transparent;color:inherit;font:inherit;cursor:pointer}",
  ".k-shop-field{display:grid;gap:8px;font-weight:600}",
  ".k-shop-field input,.k-shop-field select,.k-shop-field textarea{min-height:44px;padding:8px 12px;border-radius:12px;border:2px solid currentColor;background:transparent;color:inherit;font:inherit;width:100%}",
  ".k-shop-row{margin:0}",
  ".k-shop-amount{margin:0;font-weight:800}",
  ".k-shop-pay{display:flex;flex-wrap:wrap;gap:16px}",
  ".k-shop-status{margin:0;min-height:24px}",
  ".k-shop-reviews{display:grid;gap:16px}",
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
 * config only — payment links and merchant endpoints, never
 * secret keys, never downloadable file URLs). Totals use the
 * same integer-minor arithmetic the compiler verified.
 */
export const SHOP_RUNTIME_JS = `document.querySelectorAll('[data-kelik-shop]').forEach(function(root){
var cfg;try{cfg=JSON.parse(root.getAttribute('data-kelik-shop-config'))}catch(e){return}
cfg.products=cfg.products||[];cfg.discounts=cfg.discounts||[];cfg.shipping=cfg.shipping||[];cfg.taxes=cfg.taxes||[];cfg.checkoutFields=cfg.checkoutFields||[];cfg.fxRates=cfg.fxRates||[];
var cart={};var discount='';var displayCode=cfg.currencyCode||'';
function el(sel){return root.querySelector(sel)}
function els(sel){return Array.prototype.slice.call(root.querySelectorAll(sel))}
function status(msg){var s=el('[data-kelik-shop-status]');if(s)s.textContent=msg}
function money(m){var s=m<0?'-':'';m=Math.abs(m);return s+cfg.currency+Math.floor(m/100)+'.'+('0'+(m%100)).slice(-2)}
function convert(m,rate){var parts=String(rate).split('.');var den=parts[1]?Math.pow(10,parts[1].length):1;var num=parseInt(parts[0],10)*den+(parts[1]?parseInt(parts[1],10):0);if(!num)return m;var sign=m<0?-1:1;return sign*Math.floor((Math.abs(m)*num*2+den)/(den*2))}
function dmoney(m){if(!displayCode||displayCode===(cfg.currencyCode||''))return money(m);var fx=null;cfg.fxRates.forEach(function(f){if(f.code===displayCode)fx=f});if(!fx)return money(m);var v=convert(m,fx.rate);var s=v<0?'-':'';v=Math.abs(v);return s+fx.symbol+Math.floor(v/100)+'.'+('0'+(v%100)).slice(-2)}
function today(){return new Date().toISOString().slice(0,10)}
function eff(item,parent){var sale=item.salePriceMinor;if(sale===null||sale===undefined)return item.priceMinor;var from=(parent&&parent.saleFrom)||item.saleFrom||'';var to=(parent&&parent.saleTo)||item.saleTo||'';var t=today();if(from&&t<from)return item.priceMinor;if(to&&t>to)return item.priceMinor;return sale}
function product(sku){var found=null;cfg.products.forEach(function(p){if(p.sku===sku)found=p});return found}
function variation(p,sku){var found=null;(p.variations||[]).forEach(function(v){if(v.sku===sku)found=v});return found}
function rangeText(p){var vars=p.variations||[];if(!vars.length)return dmoney(displayPrice(eff(p),p));var prices=vars.map(function(v){return eff(v,p)});var mn=Math.min.apply(null,prices),mx=Math.max.apply(null,prices);return mn===mx?dmoney(displayPrice(mn,p)):dmoney(displayPrice(mn,p))+' – '+dmoney(displayPrice(mx,p))}
function zoneOk(countries,postcodes,country,postcode){var ok=!countries||!countries.length||countries.indexOf('*')>=0||(country&&countries.indexOf(country.toUpperCase())>=0);if(!ok)return false;if(!postcodes||!postcodes.length)return true;if(!postcode)return false;var pc=postcode.replace(/\\s+/g,'').toUpperCase();return postcodes.some(function(pre){return pc.indexOf(pre.replace(/\\s+/g,''))===0})}
function taxRates(taxClass,country,postcode){return cfg.taxes.filter(function(r){return r.taxClass===taxClass&&zoneOk(r.countries,r.postcodes,country,postcode)})}
function displayPrice(minor,p){if(!cfg.taxes.length||p.taxStatus==='none')return minor;var display=cfg.taxDisplay||'incl';if(Boolean(cfg.taxIncluded)===(display==='incl'))return minor;var country=(el('[data-kelik-country]')||{}).value||cfg.country||'';var postcode=(el('[data-kelik-postcode]')||{}).value||'';var bps=0;taxRates(p.taxClass||'standard',country,postcode).forEach(function(r){bps+=r.rateBps});if(!bps)return minor;if(cfg.taxIncluded)return Math.floor((minor*10000*2+(10000+bps))/((10000+bps)*2));return minor+Math.floor((minor*bps*2+10000)/20000)}
function divRound(n,d){return Math.floor((n*2+d)/(d*2))}
function cartLines(){return Object.keys(cart).map(function(key){var parts=key.split('|');return{sku:parts[0],variationSku:parts[1]||'',qty:cart[key]}}).filter(function(l){return l.qty>0})}
function totals(){
var lines=[],sub=0;
cartLines().forEach(function(line){var p=product(line.sku);if(!p)return;var v=line.variationSku?variation(p,line.variationSku):null;if((p.variations||[]).length&&!v)return;var stock=v?v.stock:p.stock;var back=v?v.backorders:p.backorders;var q=Math.floor(line.qty);if(p.soldIndividually)q=Math.min(q,1);if(stock!==null&&stock!==undefined&&!back)q=Math.min(q,stock);if(q<=0)return;var unit=v?eff(v,p):eff(p);var label=v?Object.keys(v.options||{}).map(function(k){return k+': '+v.options[k]}).join(', '):'';sub+=unit*q;lines.push({sku:p.sku,variationSku:v?v.sku:'',name:p.name,optionsLabel:label,qty:q,unitMinor:unit,lineMinor:unit*q,categories:p.categories||[],taxClass:((v&&v.taxClass)||p.taxClass||'standard').toLowerCase(),taxStatus:p.taxStatus||'taxable',virtual:Boolean((v&&v.virtual)||p.virtual),downloadable:Boolean((v&&v.downloadable)||p.downloadable),downloadId:(v&&v.downloadId)||p.downloadId||'',weightGrams:(v&&v.weightGrams!==null&&v&&v.weightGrams!==undefined?v.weightGrams:(p.weightGrams||0)),shippingClass:((v&&v.shippingClass)||p.shippingClass||'').toLowerCase(),backorder:stock!==null&&stock!==undefined&&q>stock})});
var disc=0,freeShip=false;
if(discount){var found=null;cfg.discounts.forEach(function(d){if(d.code===discount)found=d});if(found){var expired=found.expires&&today()>found.expires;var spendOk=(found.minSpendMinor===null||found.minSpendMinor===undefined||sub>=found.minSpendMinor)&&(found.maxSpendMinor===null||found.maxSpendMinor===undefined||sub<=found.maxSpendMinor);if(!expired&&spendOk){var eligible=0;lines.forEach(function(l){var pOk=!found.products||!found.products.length||found.products.indexOf(l.sku)>=0;var cOk=!found.categories||!found.categories.length||l.categories.some(function(c){return found.categories.some(function(fc){return fc.toLowerCase()===c.toLowerCase()})});if(pOk&&cOk)eligible+=l.lineMinor});if(found.percent!==null&&found.percent!==undefined)disc=divRound(eligible*Math.round(found.percent*100),10000);else if(found.amountMinor)disc=Math.min(found.amountMinor,eligible);freeShip=Boolean(found.freeShipping)&&eligible>0}}}
disc=Math.min(disc,sub);var merch=sub-disc;
var country=((el('[data-kelik-country]')||{}).value||cfg.country||'').trim();var postcode=((el('[data-kelik-postcode]')||{}).value||'').trim();
var physical=lines.filter(function(l){return !l.virtual&&!l.downloadable});var requires=physical.length>0;
var ship=0,shipId='',shipName='',shipTaxable=false,shipTaxClass='standard',quotes=[];
if(requires&&cfg.shipping.length){var weight=physical.reduce(function(s,l){return s+l.weightGrams*l.qty},0);cfg.shipping.forEach(function(m,idx){if(!zoneOk(m.countries,m.postcodes,country,postcode))return;if(m.shippingClass&&!physical.some(function(l){return l.shippingClass===m.shippingClass}))return;var price=null;if(m.type==='pickup')price=0;else if(m.type==='free')price=(m.freeOverMinor===null||m.freeOverMinor===undefined||merch>=m.freeOverMinor)?0:null;else if(m.type==='weight')price=m.priceMinor+(m.perKgMinor||0)*Math.max(1,Math.ceil(weight/1000));else{price=m.priceMinor;if(m.freeOverMinor!==null&&m.freeOverMinor!==undefined&&merch>=m.freeOverMinor)price=0}if(price===null)return;if(m.shippingClass&&m.classFeeMinor){var units=physical.filter(function(l){return l.shippingClass===m.shippingClass}).reduce(function(s,l){return s+l.qty},0);price+=m.classFeeMinor*units}quotes.push({method:m,priceMinor:price,index:idx})});quotes.sort(function(a,b){return a.priceMinor-b.priceMinor||a.index-b.index});
var wanted=(el('[data-kelik-shipping]')||{}).value||'';var chosen=null;quotes.forEach(function(q){if(wanted&&q.method.id===wanted)chosen=q});if(!chosen)chosen=quotes[0]||null;
if(lines.length&&!chosen)throw new Error('No shipping method is available for this address — check the delivery country/postcode');
if(chosen){ship=freeShip?0:chosen.priceMinor;shipId=chosen.method.id;shipName=chosen.method.name;shipTaxable=chosen.method.taxable;shipTaxClass=chosen.method.taxClass}}
var taxLines=[];
function taxFor(taxClass,base,onShip){var running=base;taxRates(taxClass,country,postcode).filter(function(r){return !onShip||r.onShipping}).forEach(function(r){var tax;if(cfg.taxIncluded){var net=divRound(running*10000,10000+r.rateBps);tax=running-net;if(r.compound)running=net}else{tax=divRound(running*r.rateBps,10000);if(r.compound)running+=tax}taxLines.push({id:r.id,name:r.name,taxClass:taxClass,rateBps:r.rateBps,baseMinor:base,taxMinor:tax,included:Boolean(cfg.taxIncluded)})})}
if(cfg.taxes.length&&lines.length){var classBase={};lines.forEach(function(l){if(l.taxStatus==='taxable')classBase[l.taxClass]=(classBase[l.taxClass]||0)+l.lineMinor});var taxableSub=Object.keys(classBase).reduce(function(s,k){return s+classBase[k]},0);if(taxableSub>0){var taxableDisc=sub>0?divRound(disc*taxableSub,sub):0;var entries=Object.keys(classBase).map(function(k){var exact=taxableDisc*classBase[k];return{taxClass:k,base:classBase[k],floor:Math.floor(exact/taxableSub),remainder:exact%taxableSub}});var leftover=taxableDisc-entries.reduce(function(s,e){return s+e.floor},0);entries.slice().sort(function(a,b){return b.remainder-a.remainder}).forEach(function(e){if(leftover>0){e.floor+=1;leftover-=1}});entries.forEach(function(e){taxFor(e.taxClass,e.base-e.floor,false)})}if(shipTaxable&&ship>0)taxFor(shipTaxClass,ship,true)}
var tax=taxLines.reduce(function(s,t){return s+t.taxMinor},0);
return{subtotalMinor:sub,discountMinor:disc,shippingMinor:ship,shippingMethodId:shipId,shippingName:shipName,taxMinor:tax,taxLines:taxLines,totalMinor:Math.max(0,merch+ship+(cfg.taxIncluded?0:tax)),requiresShipping:requires,lines:lines,quotes:quotes,country:country,postcode:postcode}}
function refreshPrices(){els('[data-kelik-price-for]').forEach(function(node){var p=product(node.getAttribute('data-kelik-price-for'));if(!p)return;var card=node.closest?node.closest('[data-kelik-card]'):null;var sel=card&&card.getAttribute('data-kelik-selected-variation');var v=sel?variation(p,sel):null;node.textContent=v?dmoney(displayPrice(eff(v,p),p)):rangeText(p)})}
function snapshotAbandoned(t){if(!cfg.abandonedEndpoint)return;var consent=el('[data-kelik-abandoned-consent]');var email=(el('[data-kelik-email]')||{}).value||'';if(!consent||!consent.checked||!email.trim()||!t.lines.length)return;fetch(cfg.abandonedEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'cart-'+cfg.id+'-'+email.trim().toLowerCase(),shopId:cfg.id,email:email.trim().toLowerCase(),phone:(el('[data-kelik-phone]')||{}).value||'',lines:cartLines(),totalMinor:t.totalMinor,currency:cfg.currencyCode||cfg.currency,consent:true,capturedAt:new Date().toISOString(),recoveredOrderId:''})}).catch(function(){})}
function render(){var t;try{t=totals()}catch(e){status(e.message);t={lines:[],subtotalMinor:0,discountMinor:0,shippingMinor:0,taxMinor:0,totalMinor:0,quotes:[]}}
var count=0;t.lines.forEach(function(l){count+=l.qty});el('[data-kelik-cart-open]').textContent='Cart ('+count+')';
var box=el('[data-kelik-cart-lines]');box.innerHTML='';el('[data-kelik-cart-empty]').style.display=t.lines.length?'none':'';
t.lines.forEach(function(l){var key=l.sku+'|'+l.variationSku;var row=document.createElement('div');row.className='k-shop-line';var label=document.createElement('span');label.textContent=l.qty+' x '+l.name+(l.optionsLabel?' ('+l.optionsLabel+')':'')+' — '+dmoney(l.lineMinor);row.appendChild(label);var minus=document.createElement('button');minus.type='button';minus.textContent='-';minus.setAttribute('aria-label','Remove one '+l.name);minus.addEventListener('click',function(){cart[key]=Math.max(0,(cart[key]||0)-1);render()});row.appendChild(minus);var plus=document.createElement('button');plus.type='button';plus.textContent='+';plus.setAttribute('aria-label','Add one '+l.name);plus.addEventListener('click',function(){cart[key]=(cart[key]||0)+1;render()});row.appendChild(plus);box.appendChild(row)});
var shipSel=el('[data-kelik-shipping]');if(shipSel){var current=shipSel.value;shipSel.innerHTML='';var first=document.createElement('option');first.value='';first.textContent='Calculated from your address';shipSel.appendChild(first);(t.quotes||[]).forEach(function(q){var o=document.createElement('option');o.value=q.method.id;o.textContent=q.method.name+' — '+dmoney(q.priceMinor);shipSel.appendChild(o)});shipSel.value=current||t.shippingMethodId||''}
el('[data-kelik-subtotal]').textContent=dmoney(t.subtotalMinor);el('[data-kelik-discount-amount]').textContent=dmoney(t.discountMinor);el('[data-kelik-shipping-amount]').textContent=dmoney(t.shippingMinor);el('[data-kelik-tax-amount]').textContent=dmoney(t.taxMinor);el('[data-kelik-total]').textContent=dmoney(t.totalMinor);refreshPrices();snapshotAbandoned(t);return t}
function applyFilters(){var q=((el('[data-kelik-search]')||{}).value||'').trim().toLowerCase();var cat=(el('[data-kelik-category]')||{}).value||'';var tag=(el('[data-kelik-tag]')||{}).value||'';var inStock=el('[data-kelik-instock]')&&el('[data-kelik-instock]').checked;var sort=(el('[data-kelik-sort]')||{}).value||'featured';var cards=els('[data-kelik-card]');cards.forEach(function(card){var show=true;if(q&&card.textContent.toLowerCase().indexOf(q)<0)show=false;if(cat&&(card.getAttribute('data-kelik-categories')||'').split(',').indexOf(cat)<0)show=false;if(tag&&(card.getAttribute('data-kelik-tags')||'').split(',').indexOf(tag)<0)show=false;if(inStock&&card.getAttribute('data-kelik-instock')!=='1')show=false;card.style.display=show?'':'none'});
var grid=el('.k-shop-grid');if(grid){var sorted=cards.slice();if(sort==='name')sorted.sort(function(a,b){return a.textContent.localeCompare(b.textContent)});else if(sort==='price-asc')sorted.sort(function(a,b){return Number(a.getAttribute('data-kelik-price-min'))-Number(b.getAttribute('data-kelik-price-min'))});else if(sort==='price-desc')sorted.sort(function(a,b){return Number(b.getAttribute('data-kelik-price-max'))-Number(a.getAttribute('data-kelik-price-max'))});else if(sort==='featured')sorted.sort(function(a,b){return Number(b.getAttribute('data-kelik-featured'))-Number(a.getAttribute('data-kelik-featured'))});else if(sort==='newest')sorted.reverse();sorted.forEach(function(card){grid.appendChild(card)})}}
['[data-kelik-search]','[data-kelik-category]','[data-kelik-tag]','[data-kelik-sort]','[data-kelik-instock]'].forEach(function(sel){var node=el(sel);if(node){node.addEventListener('input',applyFilters);node.addEventListener('change',applyFilters)}});
var currencySel=el('[data-kelik-currency]');if(currencySel)currencySel.addEventListener('change',function(){displayCode=currencySel.value;render();status(displayCode&&displayCode!==(cfg.currencyCode||'')?'Showing '+displayCode+' for guidance — you are charged in '+(cfg.currencyCode||cfg.currency)+'.':'')});
els('[data-kelik-card]').forEach(function(card){var p=product(card.getAttribute('data-kelik-card'));if(!p||!(p.variations||[]).length)return;var selects=Array.prototype.slice.call(card.querySelectorAll('[data-kelik-attr]'));function choose(){var selection={};var complete=true;selects.forEach(function(s){selection[s.getAttribute('data-kelik-attr')]=s.value;if(!s.value)complete=false});var v=null;if(complete){(p.variations||[]).forEach(function(candidate){var ok=Object.keys(candidate.options||{}).every(function(k){return selection[k]===candidate.options[k]});if(ok)v=candidate})}if(v){card.setAttribute('data-kelik-selected-variation',v.sku);var img=card.querySelector('[data-kelik-photo]');if(img&&v.photo){img.src=v.photo;if(v.alt)img.alt=v.alt}status(v.stock!==null&&v.stock!==undefined&&v.stock<=0&&!v.backorders?p.name+' ('+Object.keys(v.options).map(function(k){return v.options[k]}).join(', ')+') is out of stock.':'')}else{card.removeAttribute('data-kelik-selected-variation')}refreshPrices()}selects.forEach(function(s){s.addEventListener('change',choose)})});
root.addEventListener('click',function(ev){var btn=ev.target&&ev.target.closest?ev.target.closest('[data-kelik-add]'):null;if(!btn||btn.disabled)return;var sku=btn.getAttribute('data-kelik-add');var p=product(sku);if(!p)return;var card=btn.closest?btn.closest('[data-kelik-card]'):null;var vSku='';if((p.variations||[]).length){vSku=card?card.getAttribute('data-kelik-selected-variation')||'':'';if(!vSku){status('Choose options for '+p.name+' first.');return}var v=variation(p,vSku);if(v&&v.stock!==null&&v.stock!==undefined&&v.stock<=0&&!v.backorders){status(p.name+' in that option is out of stock.');return}}else if(p.stock!==null&&p.stock!==undefined&&p.stock<=0&&!p.backorders){status(p.name+' is out of stock.');return}var key=sku+'|'+vSku;cart[key]=(cart[key]||0)+1;render();var co=el('[data-kelik-checkout]');if(co)co.scrollIntoView({behavior:'smooth'})});
el('[data-kelik-cart-open]').addEventListener('click',function(){el('[data-kelik-checkout]').scrollIntoView({behavior:'smooth'})});
el('[data-kelik-apply]').addEventListener('click',function(){discount=el('[data-kelik-discount]').value.trim().toUpperCase();var t=render();status(t.discountMinor>0?'Discount applied: -'+dmoney(t.discountMinor):'That code did not match, has expired, or needs a higher spend.')});
['[data-kelik-country]','[data-kelik-postcode]','[data-kelik-shipping]','[data-kelik-email]'].forEach(function(sel){var node=el(sel);if(node){node.addEventListener('change',render);node.addEventListener('input',render)}});
function checkoutValues(){var values={},errors=[];cfg.checkoutFields.forEach(function(f){var node=el('[data-kelik-field="'+f.id+'"]');var value=node?(node.type==='checkbox'?(node.checked?'yes':'no'):node.value.trim()):'';values[f.id]=value;if(f.required&&(!value||value==='no'))errors.push(f.label+' is required');if(value&&f.type==='email'&&!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(value))errors.push(f.label+' must be a valid email');if(value&&f.type==='select'&&f.options&&f.options.length&&f.options.indexOf(value)<0)errors.push(f.label+' must be one of: '+f.options.join(', '))});return{values:values,errors:errors}}
function orderId(){try{if(window.crypto&&crypto.randomUUID)return 'ord-'+crypto.randomUUID()}catch(e){}return 'ord-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,14)}
function saveLocalOrder(o){try{var key='kelik-orders-'+cfg.id;var saved=JSON.parse(localStorage.getItem(key)||'[]');if(!saved.some(function(x){return x.id===o.id}))saved.push(o);localStorage.setItem(key,JSON.stringify(saved))}catch(e){}}
function order(method){var t;try{t=totals()}catch(e){status(e.message);return Promise.resolve(null)}if(!t.lines.length){status('Your cart is empty.');return Promise.resolve(null)}var fields=checkoutValues();if(fields.errors.length){status(fields.errors.join('. '));return Promise.resolve(null)}
var email=(el('[data-kelik-email]').value||'').trim();var name=el('[data-kelik-name]').value;
if(cfg.orderEndpoint&&(!name.trim()||!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email))){status('Enter your name and a valid email so the shop can confirm your order.');return Promise.resolve(null)}
var o={id:orderId(),customerEmail:email||null,customerName:name,customerPhone:(el('[data-kelik-phone]')||{}).value||'',address:el('[data-kelik-address]').value,country:t.country||'',postcode:t.postcode||'',lines:t.lines,subtotalMinor:t.subtotalMinor,discountMinor:t.discountMinor,discountCode:discount,shippingMinor:t.shippingMinor,shippingName:t.shippingName,taxMinor:t.taxMinor,totalMinor:t.totalMinor,total:money(t.totalMinor),currency:cfg.currencyCode||cfg.currency,checkoutFields:fields.values,notes:[],refunds:[],status:'new',method:method,createdAt:new Date().toISOString()};
if(!cfg.orderEndpoint){saveLocalOrder(o);return Promise.resolve(o)}
status('Placing your order\u2026');
return fetch(cfg.orderEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(o)}).then(function(r){return r.json().catch(function(){return{}}).then(function(data){if(!r.ok)throw new Error((data.error&&data.error.message)||'The shop could not accept that order. Please try again or contact the shop.');return data})}).then(function(data){if(data.order&&data.order.id)o.id=data.order.id;saveLocalOrder(o);return o}).catch(function(err){status(err.message||'Could not reach the shop. Your cart is unchanged — please try again.');return null})}
var placingOrder=false;
els('[data-kelik-pay]').forEach(function(btn){btn.addEventListener('click',function(){if(placingOrder)return;var method=btn.getAttribute('data-kelik-pay');placingOrder=true;els('[data-kelik-pay]').forEach(function(b){b.disabled=true});order(method).then(function(o){placingOrder=false;els('[data-kelik-pay]').forEach(function(b){b.disabled=false});if(!o)return;var digital=o.lines.some(function(l){return l.downloadable});
if(method==='card'&&cfg.stripeLink){status('Taking you to secure card payment\u2026');location.assign(cfg.stripeLink)}
else if(method==='paypal'&&cfg.paypalLink){status('Taking you to PayPal\u2026');location.assign(cfg.paypalLink)}
else if(method==='whatsapp'&&cfg.whatsapp){var rows=o.lines.map(function(l){return l.qty+' x '+l.name+(l.optionsLabel?' ('+l.optionsLabel+')':'')+' — '+money(l.lineMinor)});if(o.discountMinor>0)rows.push('Discount — -'+money(o.discountMinor));if(o.shippingName)rows.push('Shipping ('+o.shippingName+') — '+money(o.shippingMinor));if(o.taxMinor>0)rows.push((cfg.taxIncluded?'Includes tax':'Tax')+' — '+money(o.taxMinor));rows.push('Total: '+money(o.totalMinor));location.assign('https://wa.me/'+cfg.whatsapp+'?text='+encodeURIComponent('Hello, I would like to order:\\n'+rows.join('\\n')))}
else if(method==='cod'){status('Order placed. Please keep '+money(o.totalMinor)+' ready for cash on delivery.'+(digital?' Your secure download link will be sent by the shop after payment.':''));cart={};discount='';render()}})})});
var reviewBtn=el('[data-kelik-review-submit]');if(reviewBtn)reviewBtn.addEventListener('click',function(){var email=el('[data-kelik-review-email]').value.trim();var text=el('[data-kelik-review-text]').value.trim();if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)||!text){status('Enter the email from your order and write your review.');return}fetch(cfg.reviewsEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'review',productSku:el('[data-kelik-review-product]').value,email:email,rating:Number(el('[data-kelik-review-rating]').value),text:text})}).then(function(r){status(r.ok?'Thank you — your verified-buyer review was sent for approval.':'The shop could not verify that purchase, so the review was not accepted.')}).catch(function(){status('Could not reach the shop review backend. Please try again later.')})});
var acct=root.querySelector('[data-kelik-accounts]');
if(acct){var form=acct.querySelector('[data-kelik-acct-form]');var mode='guest';
function myOrders(email){var box=acct.querySelector('[data-kelik-my-orders]');var lines=acct.querySelector('[data-kelik-my-order-lines]');lines.innerHTML='';var mine=[];try{var all=JSON.parse(localStorage.getItem('kelik-orders-'+cfg.id)||'[]');mine=all.filter(function(o){return o.customerEmail&&o.customerEmail.toLowerCase()===email.toLowerCase()})}catch(e){}
box.hidden=false;if(!mine.length){var p=document.createElement('p');p.textContent='No orders on this device yet for '+email+'.';lines.appendChild(p)}
mine.forEach(function(o){var p=document.createElement('p');p.textContent=o.id+' — '+(o.total||money(o.totalMinor))+' — '+o.status;lines.appendChild(p)})}
acct.querySelectorAll('[data-kelik-acct-mode]').forEach(function(btn){btn.addEventListener('click',function(){mode=btn.getAttribute('data-kelik-acct-mode');
acct.querySelectorAll('[data-kelik-acct-mode]').forEach(function(b){b.setAttribute('aria-pressed',b===btn?'true':'false')});
form.hidden=mode==='guest';
acct.querySelector('[data-kelik-acct-submit]').hidden=mode!=='signin';
acct.querySelector('[data-kelik-acct-signup]').hidden=mode!=='signup';
acct.querySelector('[data-kelik-acct-password]').setAttribute('autocomplete',mode==='signup'?'new-password':'current-password');
if(mode==='guest')status('Guest checkout — no account needed.');else status(mode==='signup'?'Create your account with this shop.':'Sign in to this shop.')})});
function auth(action){var email=acct.querySelector('[data-kelik-acct-email]').value.trim();var pw=acct.querySelector('[data-kelik-acct-password]').value;
if(!email||pw.length<8){status('Enter your email and a password of at least 8 characters.');return}
if(!cfg.authEndpoint){status('This shop has not connected its account backend yet, so accounts are not live here. Guest checkout below works now — your password was not stored anywhere.');acct.querySelector('[data-kelik-acct-password]').value='';return}
fetch(cfg.authEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'include',body:JSON.stringify({action:action,email:email,password:pw})}).then(function(r){acct.querySelector('[data-kelik-acct-password]').value='';
if(!r.ok){status('The shop backend could not '+(action==='signup'?'create that account':'sign you in')+'. Check your details or continue as guest.');return}
root.querySelector('[data-kelik-email]').value=email;status('Signed in as '+email+'. Guest checkout stays available any time.');myOrders(email)}).catch(function(){acct.querySelector('[data-kelik-acct-password]').value='';status('Could not reach the shop account backend. Guest checkout below still works.')})}
form.addEventListener('submit',function(ev){ev.preventDefault();auth('signin')});
acct.querySelector('[data-kelik-acct-signup]').addEventListener('click',function(){auth('signup')})}
document.addEventListener('kelik-live-products',function(ev){var rows=(ev.detail&&ev.detail.products)||[];rows.forEach(function(lp){var sku=lp.sku||lp.id;var p=product(sku);if(p){p.name=lp.name||p.name;p.description=lp.description||p.description;p.priceMinor=lp.priceMinor;p.salePriceMinor=null;p.saleFrom='';p.saleTo='';p.stock=lp.stock;if(lp.photo)p.photo=lp.photo}else{cfg.products.push({sku:sku,name:lp.name||sku,description:lp.description||'',priceMinor:lp.priceMinor,stock:lp.stock,photo:lp.photo||'',type:'simple',variations:[],categories:[],tags:[],attributes:[],weightGrams:0,taxStatus:'taxable',taxClass:'standard',virtual:false,downloadable:false,backorders:false})}});refreshPrices();render();applyFilters()});
render();applyFilters()});
`;
