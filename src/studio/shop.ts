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
  product: { sku: string; name: string; price: string; stock?: string; photo?: string; description?: string },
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
