/**
 * Kelik CMS/Studio — Shop management (spec 3.17/3.18, extended
 * 3.19): the visual admin layer built ON the Kelik language.
 * Shop constructs and guarantees belong to the language
 * (src/shop.ts, grammar, compiler); this module is how Studio
 * manages them — products/variations, shipping/tax/checkout
 * fields, orders, refunds, customers, reports, reviews and
 * team invites — over the same model the compiler verifies.
 * Studio edits source (so the build gate re-verifies price,
 * stock, shipping and tax guarantees on every publish), reads
 * orders from the merchant backend for the inbox, and derives
 * customers/reports from those orders. Role checks use
 * TEAM_PERMISSIONS — enforced server-side where a backend
 * exists; local mode is labelled and never trusted for payments.
 * No shop/order/customer data is stored by Kelik.
 */

import {
  abandonedReminderDue,
  abandonedReminderMessage,
  addOrderNote,
  cartTotals,
  createRefund,
  customersFromOrders,
  inviteTeamMember,
  lowStockProducts,
  lowStockVariations,
  orderStatusEmail,
  parseMoneyMinor,
  reviewAggregate,
  salesReport,
  salesReportCsv,
  searchCustomers,
  setRefundStatus,
  teamCan,
  type AbandonedCart,
  type CartLine,
  type CartOptions,
  type OrderStatus,
  type SalesReport,
  type ShopConfig,
  type ShopCustomer,
  type ShopOrder,
  type ShopRefund,
  type ShopReview,
  type TeamMember,
  type TeamRole,
} from "../shop.js";

export {
  abandonedReminderDue, abandonedReminderMessage, customersFromOrders,
  inviteTeamMember, lowStockProducts, lowStockVariations, reviewAggregate,
  salesReport, salesReportCsv, searchCustomers, teamCan,
};
export type {
  AbandonedCart, OrderStatus, SalesReport, ShopCustomer, ShopOrder,
  ShopRefund, ShopReview, TeamMember, TeamRole,
};

/** Orders inbox rows, newest first, with status transitions. */
export function ordersInbox(orders: ShopOrder[]): ShopOrder[] {
  return [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function setOrderStatus(
  orders: ShopOrder[],
  actor: TeamMember,
  orderId: string,
  status: ShopOrder["status"],
): ShopOrder[] {
  if (!teamCan(actor.role, "manage-orders")) {
    throw new Error(`Role "${actor.role}" cannot manage orders`);
  }
  return orders.map((o) => (o.id === orderId ? { ...o, status } : o));
}

/** Payment/settings changes are owner-only — editors are refused. */
export function assertCanChangePayments(actor: TeamMember): void {
  if (!teamCan(actor.role, "change-payments")) {
    throw new Error(`Role "${actor.role}" cannot change payment settings — owner only`);
  }
}

export function assertCanEditProducts(actor: TeamMember): void {
  if (!teamCan(actor.role, "edit-products")) {
    throw new Error(`Role "${actor.role}" is read-only and cannot edit products`);
  }
}

function quote(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** Append a PRODUCT block inside the first SHOP block in source. */
export function addProductToSource(
  source: string,
  actor: TeamMember,
  product: { sku: string; name: string; price: string; stock?: string; photo?: string; alt?: string; description?: string },
): string {
  assertCanEditProducts(actor);
  const endShop = source.search(/^\s*END SHOP\s*$/m);
  if (endShop < 0) throw new Error("No SHOP block in this page — add SHOP first");
  const lines = [
    `        PRODUCT ${quote(product.sku)}`,
    `            NAME ${quote(product.name)}`,
    `            PRICE ${quote(product.price)}`,
  ];
  if (product.photo) lines.push(`            PHOTO ${quote(product.photo)}`);
  if (product.alt) lines.push(`            ALT ${quote(product.alt)}`);
  if (product.stock !== undefined) lines.push(`            STOCK ${quote(product.stock)}`);
  if (product.description) lines.push(`            DESCRIPTION ${quote(product.description)}`);
  lines.push("        END PRODUCT");
  return source.slice(0, endShop) + lines.join("\n") + "\n" + source.slice(endShop);
}

/** Low-stock summary line for the Studio Shop tab. */
export function lowStockSummary(config: ShopConfig, threshold = 3): string {
  const low = lowStockProducts(config, threshold);
  if (low.length === 0) return "Stock healthy — nothing low.";
  return `Low stock: ${low.map((p) => `${p.name} (${p.stock} left)`).join(", ")}`;
}

/* ---------------- Product / discount editing (spec 3.18) ---------------- */

export interface StudioVariationInput {
  sku: string;
  /** "Size=M; Colour=Red" */
  options: string;
  price: string;
  salePrice?: string;
  stock?: string;
  photo?: string;
  alt?: string;
  weight?: string;
  shippingClass?: string;
  taxClass?: string;
  virtual?: boolean;
  downloadable?: boolean;
  download?: string;
  backorders?: boolean;
}

export interface StudioProductInput {
  sku: string;
  name: string;
  price: string;
  stock?: string;
  photo?: string;
  alt?: string;
  description?: string;
  /* --- spec 3.19 --- */
  type?: string;
  salePrice?: string;
  saleFrom?: string;
  saleTo?: string;
  categories?: string;
  tags?: string;
  weight?: string;
  shippingClass?: string;
  taxClass?: string;
  taxStatus?: string;
  virtual?: boolean;
  downloadable?: boolean;
  download?: string;
  related?: string;
  upsell?: string;
  crossSell?: string;
  featured?: boolean;
  backorders?: boolean;
  lowStock?: string;
  soldIndividually?: boolean;
  group?: string;
  externalUrl?: string;
  externalButton?: string;
  attributes?: { name: string; values: string; hidden?: boolean }[];
  variations?: StudioVariationInput[];
}

export interface StudioDiscountInput {
  code: string;
  percent?: string;
  amount?: string;
  /* --- spec 3.19 coupon limits --- */
  expires?: string;
  minSpend?: string;
  maxSpend?: string;
  usageLimit?: string;
  products?: string;
  categories?: string;
  freeShipping?: boolean;
}

export function skuFromName(name: string): string {
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug || "product";
}

function productBlock(p: StudioProductInput): string {
  const lines = [`        PRODUCT ${quote(p.sku)}`, `            NAME ${quote(p.name)}`];
  const push = (name: string, value: string | undefined): void => {
    if (value !== undefined && value !== "") lines.push(`            ${name} ${quote(value)}`);
  };
  const pushBool = (name: string, value: boolean | undefined): void => {
    if (value) lines.push(`            ${name} TRUE`);
  };
  push("TYPE", p.type);
  if (p.price) lines.push(`            PRICE ${quote(p.price)}`);
  push("SALEPRICE", p.salePrice);
  push("SALEFROM", p.saleFrom);
  push("SALETO", p.saleTo);
  push("PHOTO", p.photo);
  push("ALT", p.alt);
  push("STOCK", p.stock);
  push("DESCRIPTION", p.description);
  push("CATEGORIES", p.categories);
  push("TAGS", p.tags);
  push("WEIGHT", p.weight);
  push("SHIPPINGCLASS", p.shippingClass);
  push("TAXCLASS", p.taxClass);
  push("TAXSTATUS", p.taxStatus);
  pushBool("VIRTUAL", p.virtual);
  pushBool("DOWNLOADABLE", p.downloadable);
  push("DOWNLOAD", p.download);
  push("RELATED", p.related);
  push("UPSELL", p.upsell);
  push("CROSSSELL", p.crossSell);
  pushBool("FEATURED", p.featured);
  pushBool("BACKORDERS", p.backorders);
  push("LOWSTOCK", p.lowStock);
  pushBool("SOLDINDIVIDUALLY", p.soldIndividually);
  push("GROUP", p.group);
  push("EXTERNALURL", p.externalUrl);
  push("EXTERNALBUTTON", p.externalButton);
  for (const attribute of p.attributes ?? []) {
    lines.push(`            ATTRIBUTE ${quote(attribute.name)}`);
    lines.push(`                VALUES ${quote(attribute.values)}`);
    if (attribute.hidden) lines.push("                HIDDEN TRUE");
    lines.push("            END ATTRIBUTE");
  }
  for (const variation of p.variations ?? []) {
    lines.push(`            VARIATION ${quote(variation.sku)}`);
    lines.push(`                OPTIONS ${quote(variation.options)}`);
    lines.push(`                PRICE ${quote(variation.price)}`);
    const vpush = (name: string, value: string | undefined): void => {
      if (value !== undefined && value !== "") lines.push(`                ${name} ${quote(value)}`);
    };
    vpush("SALEPRICE", variation.salePrice);
    vpush("STOCK", variation.stock);
    vpush("PHOTO", variation.photo);
    vpush("ALT", variation.alt);
    vpush("WEIGHT", variation.weight);
    vpush("SHIPPINGCLASS", variation.shippingClass);
    vpush("TAXCLASS", variation.taxClass);
    if (variation.virtual) lines.push("                VIRTUAL TRUE");
    if (variation.downloadable) lines.push("                DOWNLOADABLE TRUE");
    vpush("DOWNLOAD", variation.download);
    if (variation.backorders) lines.push("                BACKORDERS TRUE");
    lines.push("            END VARIATION");
  }
  lines.push("        END PRODUCT");
  return lines.join("\n");
}

function discountBlock(d: StudioDiscountInput): string {
  const lines = [`        DISCOUNT ${quote(d.code.trim().toUpperCase())}`];
  if (d.percent) lines.push(`            PERCENT ${quote(d.percent)}`);
  else if (d.amount) lines.push(`            AMOUNT ${quote(d.amount)}`);
  const push = (name: string, value: string | undefined): void => {
    if (value !== undefined && value !== "") lines.push(`            ${name} ${quote(value)}`);
  };
  push("EXPIRES", d.expires);
  push("MINSPEND", d.minSpend);
  push("MAXSPEND", d.maxSpend);
  push("USAGELIMIT", d.usageLimit);
  push("PRODUCTS", d.products);
  push("CATEGORIES", d.categories);
  if (d.freeShipping) lines.push("            FREESHIPPING TRUE");
  lines.push("        END DISCOUNT");
  return lines.join("\n");
}

function validateProduct(p: StudioProductInput): void {
  if (!p.name.trim()) throw new Error("Product name is required");
  const hasVariations = (p.variations ?? []).length > 0;
  if (!hasVariations && p.type !== "grouped" && !/^\d+(?:\.\d{1,2})?$/.test(p.price.trim())) {
    throw new Error("Price must look like 12.50");
  }
  for (const variation of p.variations ?? []) {
    if (!variation.sku.trim() || !variation.options.trim()) {
      throw new Error("Each variation needs a SKU and options such as Size=M");
    }
    if (!/^\d+(?:\.\d{1,2})?$/.test(variation.price.trim())) {
      throw new Error(`Variation "${variation.sku}" price must look like 18.00`);
    }
  }
  if (p.stock !== undefined && p.stock !== "" && !/^\d+$/.test(p.stock.trim())) {
    throw new Error("Stock must be a whole number of units (0 means out of stock)");
  }
}

/** Replace one PRODUCT block (matched by SKU) with edited values. */
export function updateProductInSource(source: string, actor: TeamMember, product: StudioProductInput): string {
  assertCanEditProducts(actor);
  validateProduct(product);
  const re = new RegExp(`^[ \\t]*PRODUCT\\s+${quote(product.sku).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s\\S]*?^[ \\t]*END PRODUCT[ \\t]*$`, "m");
  if (!re.test(source)) throw new Error(`Product "${product.sku}" was not found in this page`);
  return source.replace(re, productBlock(product));
}

/** Add a product, creating a minimal SHOP block when none exists. */
export function upsertProductInSource(source: string, actor: TeamMember, product: StudioProductInput): string {
  assertCanEditProducts(actor);
  validateProduct(product);
  if (new RegExp(`PRODUCT\\s+${quote(product.sku).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(source)) {
    return updateProductInSource(source, actor, product);
  }
  if (/^\s*END SHOP\s*$/m.test(source)) {
    return addProductToSource(source, actor, product);
  }
  const endBody = source.search(/^\s*END BODY\s*$/m);
  const shop = [
    `    SHOP "main"`,
    `        CURRENCY "£"`,
    `        COD TRUE`,
    `        ACCOUNTS TRUE`,
    productBlock(product),
    "    END SHOP",
  ].join("\n");
  if (endBody < 0) throw new Error("No BODY block in this page — fix the page source first");
  return source.slice(0, endBody) + shop + "\n" + source.slice(endBody);
}

export function deleteProductFromSource(source: string, actor: TeamMember, sku: string): string {
  assertCanEditProducts(actor);
  const re = new RegExp(`^[ \\t]*PRODUCT\\s+${quote(sku).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s\\S]*?^[ \\t]*END PRODUCT[ \\t]*\\n?`, "m");
  if (!re.test(source)) throw new Error(`Product "${sku}" was not found in this page`);
  return source.replace(re, "");
}

/** Create or edit a DISCOUNT code inside the first SHOP block. */
export function upsertDiscountInSource(source: string, actor: TeamMember, discount: StudioDiscountInput): string {
  if (!teamCan(actor.role, "manage-discounts")) {
    throw new Error(`Role "${actor.role}" cannot manage discount codes`);
  }
  const code = discount.code.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{2,32}$/.test(code)) throw new Error("Discount code must be 2–32 letters, numbers, - or _");
  const hasPercent = Boolean(discount.percent?.trim());
  const hasAmount = Boolean(discount.amount?.trim());
  if (hasPercent === hasAmount) throw new Error("Give exactly one of percent off or amount off");
  if (hasPercent && !(Number(discount.percent) > 0 && Number(discount.percent) <= 100)) {
    throw new Error("Percent off must be between 1 and 100");
  }
  if (hasAmount && !/^\d+(?:\.\d{1,2})?$/.test((discount.amount ?? "").trim())) {
    throw new Error("Amount off must look like 5.00");
  }
  const existing = new RegExp(`^[ \\t]*DISCOUNT\\s+"${code}"[\\s\\S]*?^[ \\t]*END DISCOUNT[ \\t]*$`, "mi");
  if (existing.test(source)) return source.replace(existing, discountBlock({ ...discount, code }));
  const endShop = source.search(/^\s*END SHOP\s*$/m);
  if (endShop < 0) throw new Error("No SHOP block in this page — add a product first");
  return source.slice(0, endShop) + discountBlock({ ...discount, code }) + "\n" + source.slice(endShop);
}

export function deleteDiscountFromSource(source: string, actor: TeamMember, code: string): string {
  if (!teamCan(actor.role, "manage-discounts")) {
    throw new Error(`Role "${actor.role}" cannot manage discount codes`);
  }
  const re = new RegExp(`^[ \\t]*DISCOUNT\\s+"${code.trim().toUpperCase()}"[\\s\\S]*?^[ \\t]*END DISCOUNT[ \\t]*\\n?`, "mi");
  if (!re.test(source)) throw new Error(`Discount code "${code}" was not found in this page`);
  return source.replace(re, "");
}

/** Products + discounts currently declared in page source (Studio list). */
export function shopItemsFromSource(source: string): {
  products: StudioProductInput[];
  discounts: StudioDiscountInput[];
  hasShop: boolean;
} {
  const products: StudioProductInput[] = [];
  const productRe = /PRODUCT\s+"([^"]+)"([\s\S]*?)END PRODUCT/g;
  let m: RegExpExecArray | null;
  const get = (body: string, name: string): string => {
    const hit = new RegExp(`^\\s*${name}\\s+"([^"]*)"`, "m").exec(body);
    return hit ? (hit[1] as string) : "";
  };
  const getBool = (body: string, name: string): boolean =>
    new RegExp(`^\\s*${name}\\s+TRUE`, "m").test(body);
  while ((m = productRe.exec(source)) !== null) {
    const body = m[2] as string;
    const attributes: NonNullable<StudioProductInput["attributes"]> = [];
    const attributeRe = /ATTRIBUTE\s+"([^"]+)"([\s\S]*?)END ATTRIBUTE/g;
    let am: RegExpExecArray | null;
    while ((am = attributeRe.exec(body)) !== null) {
      attributes.push({
        name: am[1] as string,
        values: get(am[2] as string, "VALUES"),
        hidden: getBool(am[2] as string, "HIDDEN"),
      });
    }
    const variations: StudioVariationInput[] = [];
    const variationRe = /VARIATION\s+"([^"]+)"([\s\S]*?)END VARIATION/g;
    let vm: RegExpExecArray | null;
    while ((vm = variationRe.exec(body)) !== null) {
      const vbody = vm[2] as string;
      variations.push({
        sku: vm[1] as string,
        options: get(vbody, "OPTIONS"),
        price: get(vbody, "PRICE"),
        salePrice: get(vbody, "SALEPRICE"),
        stock: get(vbody, "STOCK"),
        photo: get(vbody, "PHOTO"),
        alt: get(vbody, "ALT"),
        weight: get(vbody, "WEIGHT"),
        shippingClass: get(vbody, "SHIPPINGCLASS"),
        taxClass: get(vbody, "TAXCLASS"),
        virtual: getBool(vbody, "VIRTUAL"),
        downloadable: getBool(vbody, "DOWNLOADABLE"),
        download: get(vbody, "DOWNLOAD"),
        backorders: getBool(vbody, "BACKORDERS"),
      });
    }
    // Product-level props live outside ATTRIBUTE/VARIATION blocks.
    const ownBody = body
      .replace(/ATTRIBUTE\s+"[^"]+"[\s\S]*?END ATTRIBUTE/g, "")
      .replace(/VARIATION\s+"[^"]+"[\s\S]*?END VARIATION/g, "");
    products.push({
      sku: m[1] as string,
      name: get(ownBody, "NAME"),
      price: get(ownBody, "PRICE"),
      photo: get(ownBody, "PHOTO"),
      alt: get(ownBody, "ALT"),
      stock: get(ownBody, "STOCK"),
      description: get(ownBody, "DESCRIPTION"),
      type: get(ownBody, "TYPE"),
      salePrice: get(ownBody, "SALEPRICE"),
      saleFrom: get(ownBody, "SALEFROM"),
      saleTo: get(ownBody, "SALETO"),
      categories: get(ownBody, "CATEGORIES"),
      tags: get(ownBody, "TAGS"),
      weight: get(ownBody, "WEIGHT"),
      shippingClass: get(ownBody, "SHIPPINGCLASS"),
      taxClass: get(ownBody, "TAXCLASS"),
      taxStatus: get(ownBody, "TAXSTATUS"),
      virtual: getBool(ownBody, "VIRTUAL"),
      downloadable: getBool(ownBody, "DOWNLOADABLE"),
      download: get(ownBody, "DOWNLOAD"),
      related: get(ownBody, "RELATED"),
      upsell: get(ownBody, "UPSELL"),
      crossSell: get(ownBody, "CROSSSELL"),
      featured: getBool(ownBody, "FEATURED"),
      backorders: getBool(ownBody, "BACKORDERS"),
      lowStock: get(ownBody, "LOWSTOCK"),
      soldIndividually: getBool(ownBody, "SOLDINDIVIDUALLY"),
      group: get(ownBody, "GROUP"),
      externalUrl: get(ownBody, "EXTERNALURL"),
      externalButton: get(ownBody, "EXTERNALBUTTON"),
      attributes,
      variations,
    });
  }
  const discounts: StudioDiscountInput[] = [];
  const discountRe = /DISCOUNT\s+"([^"]+)"([\s\S]*?)END DISCOUNT/g;
  while ((m = discountRe.exec(source)) !== null) {
    const body = m[2] as string;
    discounts.push({
      code: m[1] as string,
      percent: get(body, "PERCENT"),
      amount: get(body, "AMOUNT"),
      expires: get(body, "EXPIRES"),
      minSpend: get(body, "MINSPEND"),
      maxSpend: get(body, "MAXSPEND"),
      usageLimit: get(body, "USAGELIMIT"),
      products: get(body, "PRODUCTS"),
      categories: get(body, "CATEGORIES"),
      freeShipping: getBool(body, "FREESHIPPING"),
    });
  }
  return { products, discounts, hasShop: /^\s*SHOP\s+"/m.test(source) };
}

/* ---------------- Shipping / tax / checkout fields / currencies ----------------
 * Studio edits these language constructs in source; the compiler
 * gate (KL3168-KL3171) re-verifies every edit before publish. */

export type StudioShopBlockKind = "SHIPPING" | "TAX" | "CHECKOUTFIELD" | "FXRATE";

export interface StudioShopBlockInput {
  id: string;
  /** Prop name -> value; TRUE/FALSE strings write boolean props. */
  props: Record<string, string>;
}

function shopBlockText(kind: StudioShopBlockKind, input: StudioShopBlockInput): string {
  const lines = [`        ${kind} ${quote(input.id)}`];
  for (const [name, value] of Object.entries(input.props)) {
    if (value === "") continue;
    if (value === "TRUE" || value === "FALSE") lines.push(`            ${name} ${value}`);
    else lines.push(`            ${name} ${quote(value)}`);
  }
  lines.push(`        END ${kind}`);
  return lines.join("\n");
}

export function upsertShopBlockInSource(
  source: string,
  actor: TeamMember,
  kind: StudioShopBlockKind,
  input: StudioShopBlockInput,
): string {
  if (!teamCan(actor.role, "edit-products")) {
    throw new Error(`Role "${actor.role}" is read-only and cannot edit shop settings`);
  }
  if (!input.id.trim()) throw new Error(`${kind} needs an id`);
  const existing = new RegExp(
    `^[ \\t]*${kind}\\s+${quote(input.id).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s\\S]*?^[ \\t]*END ${kind}[ \\t]*$`,
    "m",
  );
  if (existing.test(source)) return source.replace(existing, shopBlockText(kind, input));
  const endShop = source.search(/^\s*END SHOP\s*$/m);
  if (endShop < 0) throw new Error("No SHOP block in this page — add a product first");
  return source.slice(0, endShop) + shopBlockText(kind, input) + "\n" + source.slice(endShop);
}

export function deleteShopBlockFromSource(
  source: string,
  actor: TeamMember,
  kind: StudioShopBlockKind,
  id: string,
): string {
  if (!teamCan(actor.role, "edit-products")) {
    throw new Error(`Role "${actor.role}" is read-only and cannot edit shop settings`);
  }
  const re = new RegExp(
    `^[ \\t]*${kind}\\s+${quote(id).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s\\S]*?^[ \\t]*END ${kind}[ \\t]*\\n?`,
    "m",
  );
  if (!re.test(source)) throw new Error(`${kind} "${id}" was not found in this page`);
  return source.replace(re, "");
}

/** Duplicate a product under a new SKU (variations get suffixed SKUs). */
export function duplicateProductInSource(
  source: string,
  actor: TeamMember,
  sku: string,
  newSku: string,
): string {
  assertCanEditProducts(actor);
  const { products } = shopItemsFromSource(source);
  const original = products.find((p) => p.sku === sku);
  if (!original) throw new Error(`Product "${sku}" was not found in this page`);
  if (products.some((p) => p.sku === newSku)) throw new Error(`Product "${newSku}" already exists`);
  const copy: StudioProductInput = {
    ...original,
    sku: newSku,
    name: `${original.name} copy`,
    variations: (original.variations ?? []).map((v) => ({ ...v, sku: `${v.sku}-copy` })),
  };
  return upsertProductInSource(source, actor, copy);
}

/** Adjust stock in source (product or one variation); build gate re-checks. */
export function setStockInSource(
  source: string,
  actor: TeamMember,
  sku: string,
  stock: number,
  variationSku?: string,
): string {
  assertCanEditProducts(actor);
  if (!Number.isInteger(stock) || stock < 0) throw new Error("Stock must be a whole number of units");
  const { products } = shopItemsFromSource(source);
  const product = products.find((p) => p.sku === sku);
  if (!product) throw new Error(`Product "${sku}" was not found in this page`);
  if (variationSku) {
    const variation = (product.variations ?? []).find((v) => v.sku === variationSku);
    if (!variation) throw new Error(`Variation "${variationSku}" was not found on "${sku}"`);
    variation.stock = String(stock);
  } else {
    product.stock = String(stock);
  }
  return updateProductInSource(source, actor, product);
}

/* ---------------- Orders: search, notes, refunds, status mail ---------------- */

export function searchOrders(
  orders: ShopOrder[],
  filter: { query?: string; status?: OrderStatus; from?: string; to?: string } = {},
): ShopOrder[] {
  const query = (filter.query ?? "").trim().toLowerCase();
  return ordersInbox(orders).filter((order) => {
    if (filter.status && order.status !== filter.status) return false;
    const day = order.createdAt.slice(0, 10);
    if (filter.from && day < filter.from) return false;
    if (filter.to && day > filter.to) return false;
    if (!query) return true;
    const haystack = [
      order.id, order.customerEmail ?? "", order.customerName ?? "",
      order.customerPhone ?? "", order.status, order.method,
      ...order.lines.map((l) => `${l.sku} ${l.name}`),
    ].join(" ").toLowerCase();
    return haystack.includes(query);
  });
}

function assertCanManageOrders(actor: TeamMember): void {
  if (!teamCan(actor.role, "manage-orders")) {
    throw new Error(`Role "${actor.role}" cannot manage orders`);
  }
}

export function addOrderNoteInStudio(
  orders: ShopOrder[],
  actor: TeamMember,
  orderId: string,
  note: { text: string; visibility?: "internal" | "customer" },
): ShopOrder[] {
  assertCanManageOrders(actor);
  return orders.map((o) =>
    o.id === orderId ? addOrderNote(o, { ...note, author: actor.email }) : o);
}

/**
 * Change an order status and build the customer email model.
 * Sending uses the merchant mail endpoint / SMTP settings —
 * Kelik never sends from a central server.
 */
export function setOrderStatusWithEmail(
  orders: ShopOrder[],
  actor: TeamMember,
  config: ShopConfig,
  orderId: string,
  status: OrderStatus,
): { orders: ShopOrder[]; email: ReturnType<typeof orderStatusEmail> } {
  assertCanManageOrders(actor);
  const next = orders.map((o) => (o.id === orderId ? { ...o, status } : o));
  const order = next.find((o) => o.id === orderId);
  return { orders: next, email: order ? orderStatusEmail(config, order, status) : null };
}

/**
 * Record a refund from Studio. With a merchant REFUNDS endpoint
 * this returns the gateway request that backend executes with
 * its own secret keys; without one the refund is manual.
 */
export function refundOrderInStudio(
  orders: ShopOrder[],
  actor: TeamMember,
  config: ShopConfig,
  orderId: string,
  input: { amount: string; reason?: string; restock?: boolean },
): { orders: ShopOrder[]; refund: ShopRefund; gatewayRequest: { endpoint: string; body: Record<string, unknown> } | null } {
  assertCanManageOrders(actor);
  const order = orders.find((o) => o.id === orderId);
  if (!order) throw new Error(`Order "${orderId}" was not found`);
  const amountMinor = parseMoneyMinor(input.amount);
  if (amountMinor === null) throw new Error("Refund amount must look like 12.50");
  const result = createRefund(order, {
    amountMinor,
    reason: input.reason,
    restock: input.restock,
    createdBy: actor.email,
    gatewayEndpoint: config.refundsEndpoint || undefined,
  });
  return {
    orders: orders.map((o) => (o.id === orderId ? result.order : o)),
    refund: result.refund,
    gatewayRequest: result.gatewayRequest,
  };
}

export function setRefundStatusInStudio(
  orders: ShopOrder[],
  actor: TeamMember,
  orderId: string,
  refundId: string,
  status: ShopRefund["status"],
): ShopOrder[] {
  assertCanManageOrders(actor);
  return orders.map((o) => (o.id === orderId ? setRefundStatus(o, refundId, status) : o));
}

/** Manual order (phone/invoice) priced by the same exact cart math. */
export function createManualOrder(
  config: ShopConfig,
  actor: TeamMember,
  input: {
    lines: CartLine[];
    customerEmail?: string;
    customerName?: string;
    customerPhone?: string;
    address?: string;
    discountCode?: string;
    options?: CartOptions;
    now?: Date;
  },
): ShopOrder {
  assertCanManageOrders(actor);
  const totals = cartTotals(config, input.lines, input.discountCode, input.options);
  const createdAt = (input.now ?? new Date()).toISOString();
  return {
    id: `ord-manual-${createdAt}`,
    customerEmail: input.customerEmail?.trim().toLowerCase() || null,
    customerName: input.customerName ?? "",
    customerPhone: input.customerPhone ?? "",
    address: input.address ?? "",
    country: input.options?.country ?? config.country ?? "",
    postcode: input.options?.postcode ?? "",
    lines: totals.lines,
    subtotalMinor: totals.subtotalMinor,
    discountMinor: totals.discountMinor,
    discountCode: input.discountCode ?? "",
    shippingMinor: totals.shippingMinor,
    shippingName: totals.shippingName,
    taxMinor: totals.taxMinor,
    totalMinor: totals.totalMinor,
    currency: config.currencyCode ?? config.currency,
    notes: [],
    refunds: [],
    status: "new",
    method: "manual",
    createdAt,
  };
}

/* ---------------- Customers, reports, reviews, abandoned carts ---------------- */

/** Customer list for Studio, derived from merchant-backend orders. */
export function studioCustomers(orders: ShopOrder[], query = ""): ShopCustomer[] {
  return searchCustomers(customersFromOrders(orders), query);
}

export function updateCustomerNote(
  customers: ShopCustomer[],
  actor: TeamMember,
  email: string,
  notes: string,
): ShopCustomer[] {
  assertCanManageOrders(actor);
  const clean = email.trim().toLowerCase();
  return customers.map((c) => (c.email === clean ? { ...c, notes } : c));
}

/** Sales report for Studio (revenue/orders/top products/date range). */
export function studioSalesReport(
  orders: ShopOrder[],
  range: { from?: string; to?: string } = {},
): SalesReport {
  return salesReport(orders, range);
}

export function moderateReview(
  reviews: ShopReview[],
  actor: TeamMember,
  reviewId: string,
  status: ShopReview["status"],
): ShopReview[] {
  assertCanManageOrders(actor);
  return reviews.map((r) => (r.id === reviewId ? { ...r, status } : r));
}

export function dueAbandonedCarts(
  carts: AbandonedCart[],
  delayHours: number,
  now: Date = new Date(),
): AbandonedCart[] {
  return carts.filter((cart) => abandonedReminderDue(cart, delayHours, now));
}

/* ---------------- Product CSV import/export ---------------- */

const CSV_COLUMNS = [
  "sku", "name", "price", "salePrice", "stock", "categories", "tags",
  "weight", "shippingClass", "taxClass", "description", "photo", "alt",
] as const;

function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function productsToCsv(products: StudioProductInput[]): string {
  const rows = [CSV_COLUMNS.join(",")];
  for (const p of products) {
    rows.push(CSV_COLUMNS.map((column) => csvCell(String(p[column] ?? ""))).join(","));
  }
  return rows.join("\n");
}

export function productsFromCsv(csv: string): StudioProductInput[] {
  const lines = csv.split(/\r?\n/).filter((line) => line.trim() !== "");
  if (lines.length < 2) return [];
  const parseRow = (line: string): string[] => {
    const cells: string[] = [];
    let current = "";
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i] as string;
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') { current += '"'; i += 1; }
        else if (ch === '"') quoted = false;
        else current += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ",") { cells.push(current); current = ""; }
      else current += ch;
    }
    cells.push(current);
    return cells;
  };
  const header = parseRow(lines[0] as string).map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const cells = parseRow(line);
    const get = (column: string): string => cells[header.indexOf(column)]?.trim() ?? "";
    return {
      sku: get("sku") || skuFromName(get("name")),
      name: get("name"),
      price: get("price"),
      salePrice: get("salePrice"),
      stock: get("stock"),
      categories: get("categories"),
      tags: get("tags"),
      weight: get("weight"),
      shippingClass: get("shippingClass"),
      taxClass: get("taxClass"),
      description: get("description"),
      photo: get("photo"),
      alt: get("alt"),
    };
  }).filter((p) => p.name !== "");
}

export function importProductsCsvToSource(
  source: string,
  actor: TeamMember,
  csv: string,
): string {
  assertCanEditProducts(actor);
  let next = source;
  for (const product of productsFromCsv(csv)) {
    next = upsertProductInSource(next, actor, product);
  }
  return next;
}

/* ---------------- Shop setup / settings (spec 3.20.1) ----------------
 * The editor Studio Shop screen: a site without a SHOP block
 * still shows Shop with a setup flow. Enabling writes a SHOP
 * block into the page source (the build gate then verifies the
 * checkout route, links and guarantees like any other edit);
 * settings rewrite only the SHOP leading props, never products.
 * Payment settings are owner-only (assertCanChangePayments). */

export interface StudioShopSettings {
  storeName: string;
  currency: string;
  currencyCode: string;
  country: string;
  whatsapp: string;
  stripe: string;
  paypal: string;
  cod: boolean;
  accounts: boolean;
  orders: string;
  auth: string;
  taxIncluded: boolean;
  taxDisplay: string;
}

export const SHOP_SETTINGS_DEFAULTS: StudioShopSettings = {
  storeName: "",
  currency: "£",
  currencyCode: "GBP",
  country: "GB",
  whatsapp: "",
  stripe: "",
  paypal: "",
  cod: true,
  accounts: true,
  orders: "",
  auth: "",
  taxIncluded: true,
  taxDisplay: "incl",
};

const SHOP_PROP_ORDER: [keyof StudioShopSettings, string, "string" | "boolean"][] = [
  ["storeName", "STORENAME", "string"],
  ["currency", "CURRENCY", "string"],
  ["currencyCode", "CURRENCYCODE", "string"],
  ["country", "COUNTRY", "string"],
  ["whatsapp", "WHATSAPP", "string"],
  ["stripe", "STRIPE", "string"],
  ["paypal", "PAYPAL", "string"],
  ["cod", "COD", "boolean"],
  ["accounts", "ACCOUNTS", "boolean"],
  ["orders", "ORDERS", "string"],
  ["auth", "AUTH", "string"],
  ["taxIncluded", "TAXINCLUDED", "boolean"],
  ["taxDisplay", "TAXDISPLAY", "string"],
];

function validateShopSettings(settings: StudioShopSettings): StudioShopSettings {
  const clean: StudioShopSettings = {
    ...settings,
    storeName: settings.storeName.trim(),
    currency: settings.currency.trim() || "£",
    currencyCode: settings.currencyCode.trim().toUpperCase(),
    country: settings.country.trim().toUpperCase(),
    whatsapp: settings.whatsapp.replace(/[^\d]/g, ""),
    stripe: settings.stripe.trim(),
    paypal: settings.paypal.trim(),
    orders: settings.orders.trim(),
    auth: settings.auth.trim(),
    taxDisplay: settings.taxDisplay.trim().toLowerCase() || "incl",
  };
  if (clean.currencyCode && !/^[A-Z]{3}$/.test(clean.currencyCode)) {
    throw new Error("Currency code must be three letters, such as GBP");
  }
  if (clean.country && !/^[A-Z]{2}$/.test(clean.country)) {
    throw new Error("Country must be a two-letter code, such as GB");
  }
  if (clean.whatsapp && (clean.whatsapp.length < 7 || clean.whatsapp.length > 15)) {
    throw new Error("WhatsApp number must be international digits, such as 447700900123");
  }
  const https = (value: string, label: string): void => {
    if (value && !/^https:\/\/[^\s"<>]+$/i.test(value)) {
      throw new Error(`${label} must be an https link`);
    }
    if (/sk_(live|test)_|rk_(live|test)_/.test(value)) {
      throw new Error(`${label} looks like a secret key — secret keys never go in Kelik source; use your public payment link`);
    }
  };
  https(clean.stripe, "Stripe payment link");
  https(clean.paypal, "PayPal payment link");
  https(clean.orders, "Orders endpoint");
  https(clean.auth, "Customer accounts endpoint");
  if (!["incl", "excl"].includes(clean.taxDisplay)) {
    throw new Error('Tax display must be "incl" or "excl"');
  }
  if (!clean.cod && !clean.whatsapp && !clean.stripe && !clean.paypal) {
    throw new Error("Pick at least one checkout route: Cash on Delivery, WhatsApp, a Stripe payment link, or a PayPal link");
  }
  return clean;
}

function shopSettingsLines(settings: StudioShopSettings): string[] {
  const lines: string[] = [];
  for (const [key, prop, kind] of SHOP_PROP_ORDER) {
    const value = settings[key];
    if (kind === "boolean") {
      if (value === true) lines.push(`        ${prop} TRUE`);
    } else if (typeof value === "string" && value !== "") {
      lines.push(`        ${prop} ${quote(value)}`);
    }
  }
  return lines;
}

/** Current SHOP settings declared in page source (defaults when none). */
export function shopSettingsFromSource(source: string): StudioShopSettings {
  const settings = { ...SHOP_SETTINGS_DEFAULTS };
  const shopHead = /^[ \t]*SHOP\s+"[^"]*"[ \t]*$/m.exec(source);
  if (!shopHead) return settings;
  const rest = source.slice(shopHead.index + shopHead[0].length);
  const childAt = rest.search(/^[ \t]*(PRODUCT|DISCOUNT|SHIPPING|TAX|CHECKOUTFIELD|FXRATE)\s+"/m);
  const head = childAt >= 0 ? rest.slice(0, childAt) : rest;
  for (const [key, prop, kind] of SHOP_PROP_ORDER) {
    if (kind === "boolean") {
      const hit = new RegExp(`^[ \\t]*${prop}[ \\t]+(TRUE|FALSE)`, "m").exec(head);
      if (hit) (settings[key] as boolean) = hit[1] === "TRUE";
      else if (prop === "COD" || prop === "ACCOUNTS" || prop === "TAXINCLUDED") {
        (settings[key] as boolean) = false;
      }
    } else {
      const hit = new RegExp(`^[ \\t]*${prop}[ \\t]+"([^"]*)"`, "m").exec(head);
      if (hit) (settings[key] as string) = hit[1] as string;
    }
  }
  return settings;
}

/** SHIPPING / TAX blocks currently declared in page source. */
export function shopBlocksFromSource(source: string): {
  shipping: StudioShopBlockInput[];
  tax: StudioShopBlockInput[];
} {
  const read = (kind: "SHIPPING" | "TAX"): StudioShopBlockInput[] => {
    const blocks: StudioShopBlockInput[] = [];
    const re = new RegExp(`${kind}\\s+"([^"]+)"([\\s\\S]*?)END ${kind}`, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(source)) !== null) {
      const props: Record<string, string> = {};
      for (const line of (m[2] as string).split("\n")) {
        const hit = /^[ \t]*([A-Z]+)[ \t]+(?:"([^"]*)"|(TRUE|FALSE))[ \t]*$/.exec(line);
        if (hit) props[hit[1] as string] = hit[2] ?? (hit[3] as string);
      }
      blocks.push({ id: m[1] as string, props });
    }
    return blocks;
  };
  return { shipping: read("SHIPPING"), tax: read("TAX") };
}

/**
 * Turn the shop on for a page: insert a SHOP block before END BODY
 * (owner-only, like every payment change). A page that already has
 * a shop gets its settings updated instead — never a second block.
 */
export function enableShopInSource(
  source: string,
  actor: TeamMember,
  settings: StudioShopSettings,
): string {
  assertCanChangePayments(actor);
  const clean = validateShopSettings(settings);
  if (/^[ \t]*SHOP\s+"/m.test(source)) {
    return updateShopSettingsInSource(source, actor, clean);
  }
  const endBody = source.search(/^[ \t]*END BODY[ \t]*$/m);
  if (endBody < 0) throw new Error("No BODY block in this page — fix the page source first");
  const shop = [
    `    SHOP "main"`,
    ...shopSettingsLines(clean),
    "    END SHOP",
  ].join("\n");
  return source.slice(0, endBody) + shop + "\n" + source.slice(endBody);
}

/** Rewrite the SHOP leading props; products/discounts untouched. */
export function updateShopSettingsInSource(
  source: string,
  actor: TeamMember,
  settings: StudioShopSettings,
): string {
  assertCanChangePayments(actor);
  const clean = validateShopSettings(settings);
  const shopHead = /^([ \t]*)SHOP\s+"([^"]*)"[ \t]*$/m.exec(source);
  if (!shopHead) throw new Error("No SHOP block in this page — turn the shop on first");
  const headEnd = shopHead.index + shopHead[0].length;
  const rest = source.slice(headEnd);
  const childAt = rest.search(/^[ \t]*(PRODUCT|DISCOUNT|SHIPPING|TAX|CHECKOUTFIELD|FXRATE)\s+"/m);
  const endShopAt = rest.search(/^[ \t]*END SHOP[ \t]*$/m);
  const propsEnd = childAt >= 0 ? childAt : endShopAt;
  if (propsEnd < 0) throw new Error("SHOP block is not closed — fix the page source first");
  // Preserve any non-prop lines the owner wrote by hand (comments).
  const oldHead = rest.slice(0, propsEnd);
  const knownProps = new Set(SHOP_PROP_ORDER.map(([, prop]) => prop));
  const kept = oldHead.split("\n").filter((line) => {
    const hit = /^[ \t]*([A-Z]+)[ \t]+/.exec(line);
    return line.trim() !== "" && !(hit && knownProps.has(hit[1] as string));
  });
  const nextHead = "\n" + [...shopSettingsLines(clean), ...kept].join("\n") + "\n";
  return source.slice(0, headEnd) + nextHead + rest.slice(propsEnd);
}
