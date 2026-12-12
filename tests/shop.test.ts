/**
 * Kelik Shop (spec 3.17): constructs, guarantees, cart math,
 * checkout routes, team roles and customer accounts.
 */
import { describe, expect, it } from "vitest";

import { compile } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import { print } from "../src/printer.js";
import { verifyDocument } from "../src/verify.js";
import {
  cartTotals,
  inviteTeamMember,
  ordersForCustomer,
  teamCan,
  whatsappOrderUrl,
  type ShopConfig,
  type ShopOrder,
  type TeamMember,
} from "../src/shop.js";
import {
  addProductToSource,
  assertCanChangePayments,
  assertCanEditProducts,
  lowStockSummary,
  setOrderStatus,
} from "../src/studio/shop.js";

const SHOP_SOURCE = `// kelik: 3.17
PAGE "home"
HEAD
    TITLE "Mug Shop"
    DESCRIPTION "Mugs for sale"
END HEAD
BODY
    MAIN
        H1 "Mug Shop"
        SHOP "main"
            CURRENCY "£"
            WHATSAPP "447700900123"
            COD TRUE
            ACCOUNTS TRUE
            PRODUCT "mug"
                NAME "Blue mug"
                PRICE "12.50"
                STOCK "20"
                DESCRIPTION "A sturdy mug"
            END PRODUCT
            PRODUCT "plate"
                NAME "Plate"
                PRICE "8.00"
                STOCK "0"
            END PRODUCT
            DISCOUNT "WELCOME10"
                PERCENT "10"
            END DISCOUNT
        END SHOP
    END MAIN
END BODY
END PAGE
`;

const config: ShopConfig = {
  id: "main",
  currency: "£",
  whatsapp: "447700900123",
  stripeLink: "",
  paypalLink: "",
  cod: true,
  orderEndpoint: "",
  accounts: true,
  authEndpoint: "",
  products: [
    { sku: "mug", name: "Blue mug", priceMinor: 1250, photo: "", alt: "Blue mug", stock: 20, description: "" },
    { sku: "plate", name: "Plate", priceMinor: 800, photo: "", alt: "Plate", stock: 0, description: "" },
  ],
  discounts: [{ code: "WELCOME10", percent: 10, amountMinor: null }],
};

describe("shop language + guarantees", () => {
  it("compiles to HTML with cart, checkout routes and out-of-stock", () => {
    const result = compile(SHOP_SOURCE, { target: "html" });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain("Blue mug");
    expect(result.html).toContain("£12.50");
    expect(result.html).toContain("Out of stock");
    expect(result.html).toContain("Cash on delivery");
    expect(result.html).toContain("Order on WhatsApp");
    expect(result.html).toContain("data-kelik-shop");
    expect(verifyDocument(result.html ?? "").ok).toBe(true);
  });

  it("compiles to canvas with mirror equivalence", () => {
    const result = compile(SHOP_SOURCE, { target: "canvas" });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain('"view":"shop"');
    expect(verifyDocument(result.html ?? "").ok).toBe(true);
  });

  it("price mismatch fails the build (KL3162)", () => {
    const bad = SHOP_SOURCE.replace('PRICE "12.50"', 'PRICE "12.50"\n                CHECKOUTPRICE "15.00"');
    const result = compile(bad, { target: "html" });
    expect(result.diagnostics.some((d) => d.code === "KL3162")).toBe(true);
  });

  it("dead checkout fails (KL3164) and bad routes fail (KL3163)", () => {
    const noRoute = SHOP_SOURCE.replace('WHATSAPP "447700900123"\n            COD TRUE\n', "");
    expect(compile(noRoute).diagnostics.some((d) => d.code === "KL3164")).toBe(true);
    const badStripe = SHOP_SOURCE.replace('COD TRUE', 'STRIPE "https://example.com/pay"');
    expect(compile(badStripe).diagnostics.some((d) => d.code === "KL3163")).toBe(true);
  });

  it("duplicate SKU and bad discount fail (KL3161/KL3165)", () => {
    const dup = SHOP_SOURCE.replace('PRODUCT "plate"', 'PRODUCT "mug"');
    expect(compile(dup).diagnostics.some((d) => d.code === "KL3161")).toBe(true);
    const badDiscount = SHOP_SOURCE.replace('PERCENT "10"', 'PERCENT "10"\n                AMOUNT "5.00"');
    expect(compile(badDiscount).diagnostics.some((d) => d.code === "KL3165")).toBe(true);
  });

  it("round-trips through the printer", () => {
    const parsed = parse(SHOP_SOURCE);
    expect(parsed.ast).not.toBeNull();
    const printed = print(parsed.ast as NonNullable<typeof parsed.ast>);
    expect(printed).toContain('SHOP "main"');
    expect(printed).toContain('PRODUCT "mug"');
    expect(printed).toContain('DISCOUNT "WELCOME10"');
    expect(compile(printed).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });
});

describe("cart arithmetic", () => {
  it("totals and percent discount are integer-exact", () => {
    const totals = cartTotals(config, [{ sku: "mug", qty: 2 }], "welcome10");
    expect(totals.subtotalMinor).toBe(2500);
    expect(totals.discountMinor).toBe(250);
    expect(totals.totalMinor).toBe(2250);
  });

  it("out-of-stock cannot be ordered; quantities clamp to stock", () => {
    expect(() => cartTotals(config, [{ sku: "plate", qty: 1 }])).toThrow(/out of stock/);
    const clamped = cartTotals(config, [{ sku: "mug", qty: 999 }]);
    expect(clamped.lines[0]?.qty).toBe(20);
  });

  it("WhatsApp order carries the full cart and total", () => {
    const url = whatsappOrderUrl(config, [{ sku: "mug", qty: 1 }]);
    expect(url.startsWith("https://wa.me/447700900123?text=")).toBe(true);
    expect(decodeURIComponent(url)).toContain("1 x Blue mug — £12.50");
    expect(decodeURIComponent(url)).toContain("Total: £12.50");
  });
});

describe("multi-user: team roles + customer accounts", () => {
  const owner: TeamMember = { email: "owner@shop.co.uk", role: "owner", invitedBy: "", status: "active" };
  const editor: TeamMember = { email: "ed@shop.co.uk", role: "editor", invitedBy: owner.email, status: "active" };
  const viewer: TeamMember = { email: "view@shop.co.uk", role: "viewer", invitedBy: owner.email, status: "active" };

  it("editor cannot change payments; viewer cannot edit; owner can do all", () => {
    expect(teamCan("editor", "change-payments")).toBe(false);
    expect(teamCan("editor", "edit-products")).toBe(true);
    expect(teamCan("viewer", "edit-products")).toBe(false);
    expect(teamCan("viewer", "view")).toBe(true);
    expect(teamCan("owner", "change-payments")).toBe(true);
    expect(() => assertCanChangePayments(editor)).toThrow(/owner only/);
    expect(() => assertCanEditProducts(viewer)).toThrow(/read-only/);
  });

  it("only owners invite; duplicate invites are refused", () => {
    const team = inviteTeamMember([owner], owner, "new@shop.co.uk", "editor");
    expect(team).toHaveLength(2);
    expect(() => inviteTeamMember(team, editor, "x@shop.co.uk", "viewer")).toThrow(/owner/);
    expect(() => inviteTeamMember(team, owner, "new@shop.co.uk", "viewer")).toThrow(/already/);
  });

  it("customer sees only their own orders; guest orders stay private", () => {
    const orders: ShopOrder[] = [
      { id: "1", customerEmail: "a@example.co.uk", lines: [], totalMinor: 100, status: "new", method: "cod", createdAt: "2026-12-12T10:00:00Z" },
      { id: "2", customerEmail: "b@example.co.uk", lines: [], totalMinor: 200, status: "paid", method: "card", createdAt: "2026-12-12T11:00:00Z" },
      { id: "3", customerEmail: null, lines: [], totalMinor: 300, status: "new", method: "whatsapp", createdAt: "2026-12-12T12:00:00Z" },
    ];
    expect(ordersForCustomer(orders, "a@example.co.uk").map((o) => o.id)).toEqual(["1"]);
    expect(() => setOrderStatus(orders, viewer, "1", "shipped")).toThrow(/cannot manage/);
    expect(setOrderStatus(orders, editor, "1", "shipped")[0]?.status).toBe("shipped");
  });

  it("Studio adds products to source and flags low stock", () => {
    const next = addProductToSource(SHOP_SOURCE, editor, { sku: "cup", name: "Cup", price: "6.00", stock: "2" });
    expect(next).toContain('PRODUCT "cup"');
    expect(compile(next).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(() => addProductToSource(SHOP_SOURCE, viewer, { sku: "x", name: "X", price: "1.00" })).toThrow(/read-only/);
    expect(lowStockSummary(config)).toContain("Plate (0 left)");
  });
});

describe("privacy hard rule: no user data/keys/logins with Kelik", () => {
  it("secret key in SHOP config fails the build (KL3166)", () => {
    const bad = SHOP_SOURCE.replace('COD TRUE', 'STRIPE "sk_live_1234567890abcdef"');
    expect(compile(bad).diagnostics.some((d) => d.code === "KL3166")).toBe(true);
  });

  it("generated output contains no secret patterns; verify fails if one is injected", () => {
    const result = compile(SHOP_SOURCE, { target: "html" });
    expect(result.html).not.toMatch(/sk_(live|test)_/);
    const tampered = (result.html ?? "").replace("</body>", "<p>sk_live_1234567890abcdef</p></body>");
    const report = verifyDocument(tampered);
    expect(report.ok).toBe(false);
    expect(report.claims.some((c) => c.name === "no-secrets" && !c.ok)).toBe(true);
  });
});
