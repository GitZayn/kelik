/**
 * Studio Shop (spec 3.17): product/order/team management over the
 * same shop model the compiler verifies (src/shop.ts). Studio
 * edits products in source (so the build gate re-verifies price
 * and stock guarantees on every publish), reads orders for the
 * inbox, flags low stock, and manages team invites. Role checks
 * use TEAM_PERMISSIONS — enforced server-side where a backend
 * exists; local mode is labelled and never trusted for payments.
 */

import {
  inviteTeamMember,
  lowStockProducts,
  teamCan,
  type ShopConfig,
  type ShopOrder,
  type TeamMember,
  type TeamRole,
} from "../shop.js";

export { inviteTeamMember, lowStockProducts, teamCan };
export type { ShopOrder, TeamMember, TeamRole };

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

export interface StudioProductInput {
  sku: string;
  name: string;
  price: string;
  stock?: string;
  photo?: string;
  alt?: string;
  description?: string;
}

export interface StudioDiscountInput {
  code: string;
  percent?: string;
  amount?: string;
}

export function skuFromName(name: string): string {
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug || "product";
}

function productBlock(p: StudioProductInput): string {
  const lines = [
    `        PRODUCT ${quote(p.sku)}`,
    `            NAME ${quote(p.name)}`,
    `            PRICE ${quote(p.price)}`,
  ];
  if (p.photo) lines.push(`            PHOTO ${quote(p.photo)}`);
  if (p.alt) lines.push(`            ALT ${quote(p.alt)}`);
  if (p.stock !== undefined && p.stock !== "") lines.push(`            STOCK ${quote(p.stock)}`);
  if (p.description) lines.push(`            DESCRIPTION ${quote(p.description)}`);
  lines.push("        END PRODUCT");
  return lines.join("\n");
}

function discountBlock(d: StudioDiscountInput): string {
  const lines = [`        DISCOUNT ${quote(d.code.trim().toUpperCase())}`];
  if (d.percent) lines.push(`            PERCENT ${quote(d.percent)}`);
  else if (d.amount) lines.push(`            AMOUNT ${quote(d.amount)}`);
  lines.push("        END DISCOUNT");
  return lines.join("\n");
}

function validateProduct(p: StudioProductInput): void {
  if (!p.name.trim()) throw new Error("Product name is required");
  if (!/^\d+(?:\.\d{1,2})?$/.test(p.price.trim())) throw new Error("Price must look like 12.50");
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
    const hit = new RegExp(`${name}\\s+"([^"]*)"`).exec(body);
    return hit ? (hit[1] as string) : "";
  };
  while ((m = productRe.exec(source)) !== null) {
    const body = m[2] as string;
    products.push({
      sku: m[1] as string,
      name: get(body, "NAME"),
      price: get(body, "PRICE"),
      photo: get(body, "PHOTO"),
      alt: get(body, "ALT"),
      stock: get(body, "STOCK"),
      description: get(body, "DESCRIPTION"),
    });
  }
  const discounts: StudioDiscountInput[] = [];
  const discountRe = /DISCOUNT\s+"([^"]+)"([\s\S]*?)END DISCOUNT/g;
  while ((m = discountRe.exec(source)) !== null) {
    const body = m[2] as string;
    discounts.push({ code: m[1] as string, percent: get(body, "PERCENT"), amount: get(body, "AMOUNT") });
  }
  return { products, discounts, hasShop: /^\s*SHOP\s+"/m.test(source) };
}
