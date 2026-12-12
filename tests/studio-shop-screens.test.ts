/**
 * Spec 3.19 — Studio Shop tab screens wired to the pure models in
 * src/studio/shop.ts (Kelik CMS/Studio layer): customers, reports,
 * refunds, review moderation and abandoned carts, role-gated, plus
 * the Builder undo-history hook for shop-tab source edits.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  dueAbandonedCarts,
  moderateReview,
  refundOrderInStudio,
  setRefundStatusInStudio,
  studioCustomers,
  studioSalesReport,
  updateCustomerNote,
  type ShopOrder,
  type ShopReview,
  type TeamMember,
} from "../src/studio/shop.js";
import { salesReportCsv, type AbandonedCart } from "../src/shop.js";

const app = readFileSync(new URL("../studio/app.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../studio/studio.css", import.meta.url), "utf8");

const owner: TeamMember = { email: "owner@studio.local", role: "owner", invitedBy: "", status: "active" };
const editor: TeamMember = { email: "editor@studio.local", role: "editor", invitedBy: "", status: "active" };
const viewer: TeamMember = { email: "viewer@studio.local", role: "viewer", invitedBy: "", status: "active" };

const order: ShopOrder = {
  id: "ord-1",
  customerEmail: "priya@example.co.uk",
  customerName: "Priya Shah",
  customerPhone: "+44 7123 456789",
  lines: [{ sku: "mug", variationSku: "", name: "Blue mug", optionsLabel: "", qty: 2, unitMinor: 1250, lineMinor: 2500 }],
  subtotalMinor: 2500,
  shippingMinor: 399,
  taxMinor: 500,
  totalMinor: 2899,
  currency: "GBP",
  notes: [],
  refunds: [],
  status: "paid",
  method: "cod",
  createdAt: "2026-12-12T10:00:00.000Z",
};

describe("studio shop screens wiring (3.19)", () => {
  it("wires every screen to its studio/shop model", () => {
    for (const model of [
      "studioCustomers", "updateCustomerNote", "studioSalesReport",
      "salesReportCsv", "refundOrderInStudio", "setRefundStatusInStudio",
      "moderateReview", "reviewAggregate", "dueAbandonedCarts",
      "abandonedReminderMessage", "searchOrders", "setOrderStatusWithEmail",
      "addOrderNoteInStudio", "inviteTeamMember", "teamCan",
    ]) {
      expect(app, model).toContain(model);
    }
    for (const screen of ["Customers", "Reports", "Refunds", "Reviews", "Abandoned carts"]) {
      expect(app, screen).toContain(screen);
    }
  });

  it("role-gates the screens: viewer read-only, invites owner-only", () => {
    expect(app).toContain('teamCan(actor.role, "manage-orders")');
    expect(app).toContain('teamCan(actor.role, "edit-products")');
    expect(app).toContain('teamCan(actor.role, "invite-users")');
    expect(app).toContain("read-only");
    expect(app).toContain("Only the owner can invite team members");
  });

  it("records shop-tab source edits in Builder undo history", () => {
    const applyShopEdit = app.slice(app.indexOf("function applyShopEdit"));
    const recordAt = applyShopEdit.indexOf("builder.record(next)");
    const refreshAt = applyShopEdit.indexOf("refresh();", recordAt);
    expect(recordAt).toBeGreaterThan(-1);
    expect(refreshAt).toBeGreaterThan(recordAt);
  });

  it("keeps the screens overflow-safe and competitor-free", () => {
    expect(css).toContain(".shop-table-wrap { overflow-x: auto;");
    expect(css).toContain("overflow-wrap: anywhere");
    for (const name of ["WooCommerce", "WordPress", "Elementor", "WPBakery", "Gutenberg"]) {
      expect(app, name).not.toContain(name);
    }
  });
});

describe("studio shop screen models (3.19)", () => {
  it("customers derive from orders; notes need manage-orders", () => {
    const customers = studioCustomers([order], "priya");
    expect(customers).toHaveLength(1);
    expect(customers[0]?.orderCount).toBe(1);
    expect(customers[0]?.spentMinor).toBe(2899);
    expect(updateCustomerNote(customers, editor, "priya@example.co.uk", "VIP")[0]?.notes).toBe("VIP");
    expect(() => updateCustomerNote(customers, viewer, "priya@example.co.uk", "x")).toThrow(/cannot manage orders/);
  });

  it("reports total gross/net and export CSV", () => {
    const report = studioSalesReport([order]);
    expect(report.grossMinor).toBe(2899);
    expect(report.netMinor).toBe(2899);
    expect(report.topProducts[0]?.sku).toBe("mug");
    expect(salesReportCsv(report)).toContain("2026-12-12,1,2899,2899");
  });

  it("refunds record and move status; viewer is refused", () => {
    const config = { currency: "£", storeName: "Bloom & Co." } as never;
    const { orders, refund } = refundOrderInStudio([order], owner, config, "ord-1", {
      amount: "5.00", reason: "Chipped", restock: true,
    });
    expect(refund.amountMinor).toBe(500);
    expect(refund.route).toBe("manual");
    const done = setRefundStatusInStudio(orders, editor, "ord-1", refund.id, "processed");
    expect(done[0]?.refunds?.[0]?.status).toBe("processed");
    expect(() => refundOrderInStudio([order], viewer, config, "ord-1", { amount: "1.00" }))
      .toThrow(/cannot manage orders/);
  });

  it("review moderation is role-gated", () => {
    const review: ShopReview = {
      id: "rev-1", productSku: "mug", orderId: "ord-1",
      customerEmail: "priya@example.co.uk", customerName: "Priya Shah",
      rating: 5, title: "Lovely", text: "Great mug.", status: "pending",
      verifiedBuyer: true, createdAt: "2026-12-12T11:00:00.000Z",
    };
    expect(moderateReview([review], editor, "rev-1", "approved")[0]?.status).toBe("approved");
    expect(() => moderateReview([review], viewer, "rev-1", "approved")).toThrow(/cannot manage orders/);
  });

  it("abandoned reminders are consent-only and due after the delay", () => {
    const cart: AbandonedCart = {
      id: "cart-1", shopId: "main", email: "priya@example.co.uk", phone: "",
      lines: [{ sku: "mug", qty: 1 }], totalMinor: 1250, currency: "GBP",
      consent: true, capturedAt: "2026-12-10T10:00:00.000Z", recoveredOrderId: "",
    };
    const now = new Date("2026-12-12T10:00:00.000Z");
    expect(dueAbandonedCarts([cart], 24, now)).toHaveLength(1);
    expect(dueAbandonedCarts([{ ...cart, consent: false }], 24, now)).toHaveLength(0);
    expect(dueAbandonedCarts([{ ...cart, recoveredOrderId: "ord-9" }], 24, now)).toHaveLength(0);
  });
});
