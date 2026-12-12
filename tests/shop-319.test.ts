/**
 * Kelik Shop 3.19 tranche: variable products, categories/filter,
 * shipping zones/methods/classes, tax rates/classes, refunds,
 * Studio customers/reports, order notes/status mail, verified
 * reviews, linked products, downloadable/virtual, checkout
 * fields, abandoned cart, multi-currency display.
 *
 * Layer boundary: constructs/guarantees are the Kelik language;
 * management functions are the CMS/Studio layer over the model.
 */
import { describe, expect, it } from "vitest";

import { walkBody } from "../src/ast.js";
import { compile } from "../src/compiler.js";
import { formatSource } from "../src/fmt.js";
import { buildGrammarJson } from "../src/grammar.js";
import { parse } from "../src/parser.js";
import { print } from "../src/printer.js";
import { extractTokens, normaliseTokens } from "../src/proof.js";
import { verifyDocument } from "../src/verify.js";
import {
  abandonedReminderDue,
  abandonedReminderMessage,
  addOrderNote,
  cartTotals,
  convertMinor,
  createRefund,
  createReview,
  customersFromOrders,
  displayMoney,
  displayPriceMinor,
  downloadEntitlements,
  downloadLinkRequest,
  filterProducts,
  findVariation,
  linkedProducts,
  orderStatusEmail,
  parseRateBps,
  renderShopHtml,
  reviewAggregate,
  salesReport,
  shopConfigFromNode,
  shopVisibleTokens,
  validateCheckoutFields,
  type ShopConfig,
  type ShopOrder,
  type TeamMember,
} from "../src/shop.js";
import {
  createManualOrder,
  duplicateProductInSource,
  importProductsCsvToSource,
  moderateReview,
  productsToCsv,
  refundOrderInStudio,
  searchOrders,
  setOrderStatusWithEmail,
  setStockInSource,
  shopItemsFromSource,
  studioCustomers,
  studioSalesReport,
  upsertShopBlockInSource,
} from "../src/studio/shop.js";

const FULL_SOURCE = `// kelik: 3.18
PAGE "home"
HEAD
    TITLE "Tee Shop"
    DESCRIPTION "Tees and mugs"
END HEAD
BODY
    MAIN
        H1 "Tee Shop"
        SHOP "main"
            CURRENCY "£"
            CURRENCYCODE "GBP"
            STORENAME "Tee Shop"
            COUNTRY "GB"
            WHATSAPP "447700900123"
            COD TRUE
            TAXDISPLAY "incl"
            REVIEWS "https://shop.example.co.uk/api/reviews"
            DOWNLOADS "https://shop.example.co.uk/api/downloads"
            REFUNDS "https://shop.example.co.uk/api/refunds"
            MAIL "https://shop.example.co.uk/api/mail"
            ABANDONED "https://shop.example.co.uk/api/abandoned"
            PRODUCT "tee"
                NAME "T-shirt"
                CATEGORIES "Clothing"
                TAGS "cotton"
                RELATED "mug"
                UPSELL "hoodie"
                CROSSSELL "mug"
                ATTRIBUTE "Size"
                    VALUES "M, L"
                END ATTRIBUTE
                ATTRIBUTE "Colour"
                    VALUES "Red, Blue"
                END ATTRIBUTE
                VARIATION "tee-m-red"
                    OPTIONS "Size=M; Colour=Red"
                    PRICE "18.00"
                    STOCK "5"
                    PHOTO "images/tee-red.jpg"
                    ALT "Red t-shirt"
                    WEIGHT "200"
                END VARIATION
                VARIATION "tee-l-red"
                    OPTIONS "Size=L; Colour=Red"
                    PRICE "20.00"
                    STOCK "0"
                    WEIGHT "220"
                END VARIATION
            END PRODUCT
            PRODUCT "hoodie"
                NAME "Hoodie"
                PRICE "40.00"
                STOCK "3"
                CATEGORIES "Clothing"
            END PRODUCT
            PRODUCT "mug"
                NAME "Mug"
                PRICE "12.50"
                STOCK "20"
                CATEGORIES "Kitchen"
                WEIGHT "500"
                SHIPPINGCLASS "fragile"
            END PRODUCT
            PRODUCT "ebook"
                NAME "Guide ebook"
                PRICE "9.99"
                TAXCLASS "reduced"
                VIRTUAL TRUE
                DOWNLOADABLE TRUE
                DOWNLOAD "guide-pdf"
                CATEGORIES "Digital"
            END PRODUCT
            DISCOUNT "CLOTH10"
                PERCENT "10"
                CATEGORIES "Clothing"
                MINSPEND "10.00"
                EXPIRES "2027-12-31"
            END DISCOUNT
            SHIPPING "uk-standard"
                ZONE "UK"
                NAME "Standard delivery"
                TYPE "flat"
                COUNTRIES "GB"
                PRICE "4.99"
                FREEOVER "50.00"
                TAXABLE TRUE
            END SHIPPING
            SHIPPING "uk-pickup"
                ZONE "UK"
                NAME "Local pickup"
                TYPE "pickup"
                COUNTRIES "GB"
            END SHIPPING
            TAX "uk-vat"
                NAME "VAT"
                CLASS "standard"
                RATE "20"
                COUNTRIES "GB"
                ONSHIPPING TRUE
            END TAX
            TAX "uk-reduced"
                NAME "Reduced VAT"
                CLASS "reduced"
                RATE "5"
                COUNTRIES "GB"
            END TAX
            CHECKOUTFIELD "gift-note"
                LABEL "Gift note"
                TYPE "textarea"
            END CHECKOUTFIELD
            CHECKOUTFIELD "delivery-slot"
                LABEL "Delivery slot"
                TYPE "select"
                REQUIRED TRUE
                OPTIONS "Morning, Afternoon"
            END CHECKOUTFIELD
            FXRATE "USD"
                SYMBOL "$"
                RATE "1.27"
            END FXRATE
        END SHOP
    END MAIN
END BODY
END PAGE
`;

function configFrom(source: string): ShopConfig {
  const parsed = parse(source);
  let found: Parameters<typeof shopConfigFromNode>[0] | null = null;
  walkBody(parsed.ast?.page?.body?.children ?? [], (node) => {
    if (node.kind === "Shop") found = node;
  });
  if (!found) throw new Error("shop node not found");
  return shopConfigFromNode(found);
}

const config = configFrom(FULL_SOURCE);
const owner: TeamMember = { email: "owner@shop.co.uk", role: "owner", invitedBy: "", status: "active" };
const viewer: TeamMember = { email: "view@shop.co.uk", role: "viewer", invitedBy: owner.email, status: "active" };

describe("3.19 language constructs", () => {
  it("compiles full shop to HTML + canvas, mirror-exact, verify passes", () => {
    for (const target of ["html", "canvas"] as const) {
      const result = compile(FULL_SOURCE, { target });
      expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(result.html).toContain("T-shirt");
      // Prices entered excl. tax, TAXDISPLAY incl at 20% VAT.
      expect(result.html).toContain("£21.60 – £24.00");
      expect(verifyDocument(result.html ?? "").ok).toBe(true);
    }
    const html = renderShopHtml(config);
    expect(normaliseTokens(extractTokens(html))).toBe(normaliseTokens(shopVisibleTokens(config)));
  });

  it("round-trips through printer and formatter", () => {
    const parsed = parse(FULL_SOURCE);
    const printed = print(parsed.ast as NonNullable<typeof parsed.ast>);
    for (const word of ["ATTRIBUTE", "VARIATION", "SHIPPING", "TAX", "CHECKOUTFIELD", "FXRATE"]) {
      expect(printed).toContain(word);
    }
    expect(compile(printed).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const formatted = formatSource(FULL_SOURCE);
    expect(compile(formatted.output).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(formatSource(formatted.output).output).toBe(formatted.output);
  });

  it("grammar exposes the new constructs and error codes", () => {
    const grammar = buildGrammarJson();
    const names = grammar.commands.map((c) => c.name);
    for (const name of ["ATTRIBUTE", "VARIATION", "SHIPPING", "TAX", "CHECKOUTFIELD", "FXRATE"]) {
      expect(names).toContain(name);
    }
    const codes = grammar.errorCodes.map((e) => e.code);
    for (const code of ["KL3167", "KL3168", "KL3169", "KL3170", "KL3171", "KL3172"]) {
      expect(codes).toContain(code);
    }
  });

  it("semantic guarantees: variation, shipping, tax, field, fx, download", () => {
    const badVariation = FULL_SOURCE.replace('OPTIONS "Size=M; Colour=Red"', 'OPTIONS "Size=XL; Colour=Red"');
    expect(compile(badVariation).diagnostics.some((d) => d.code === "KL3167")).toBe(true);
    const badVariationPrice = FULL_SOURCE.replace(
      'VARIATION "tee-m-red"\n                    OPTIONS "Size=M; Colour=Red"\n                    PRICE "18.00"',
      'VARIATION "tee-m-red"\n                    OPTIONS "Size=M; Colour=Red"\n                    PRICE "18.00"\n                    CHECKOUTPRICE "19.00"',
    );
    expect(compile(badVariationPrice).diagnostics.some((d) => d.code === "KL3162")).toBe(true);
    const badShipping = FULL_SOURCE.replace('TYPE "flat"', 'TYPE "teleport"');
    expect(compile(badShipping).diagnostics.some((d) => d.code === "KL3168")).toBe(true);
    const badTax = FULL_SOURCE.replace('RATE "20"', 'RATE "lots"');
    expect(compile(badTax).diagnostics.some((d) => d.code === "KL3169")).toBe(true);
    const badField = FULL_SOURCE.replace('OPTIONS "Morning, Afternoon"\n', "");
    expect(compile(badField).diagnostics.some((d) => d.code === "KL3170")).toBe(true);
    const badFx = FULL_SOURCE.replace('RATE "1.27"', 'RATE "0"');
    expect(compile(badFx).diagnostics.some((d) => d.code === "KL3171")).toBe(true);
    const noDownloads = FULL_SOURCE.replace('DOWNLOADS "https://shop.example.co.uk/api/downloads"\n', "");
    expect(compile(noDownloads).diagnostics.some((d) => d.code === "KL3172")).toBe(true);
    const publicFile = FULL_SOURCE.replace('DOWNLOAD "guide-pdf"', 'DOWNLOAD "https://files.example.co.uk/guide.pdf"');
    expect(compile(publicFile).diagnostics.some((d) => d.code === "KL3172")).toBe(true);
    const secretInVariation = FULL_SOURCE.replace('PHOTO "images/tee-red.jpg"', 'PHOTO "sk_live_1234567890abcdef"');
    expect(compile(secretInVariation).diagnostics.some((d) => d.code === "KL3166")).toBe(true);
  });
});

describe("variable products + catalogue", () => {
  it("finds variations by attribute selection", () => {
    const tee = config.products[0] as NonNullable<(typeof config.products)[0]>;
    expect(findVariation(tee, { Size: "M", Colour: "Red" })?.sku).toBe("tee-m-red");
    expect(findVariation(tee, { Size: "M", Colour: "Blue" })).toBeNull();
  });

  it("variation price shown is charged; per-variation stock gates", () => {
    const totals = cartTotals(config, [{ sku: "tee", variationSku: "tee-m-red", qty: 2 }], undefined, { country: "GB" });
    expect(totals.lines[0]?.unitMinor).toBe(1800);
    expect(totals.lines[0]?.optionsLabel).toBe("Size: M, Colour: Red");
    expect(() => cartTotals(config, [{ sku: "tee", qty: 1 }])).toThrow(/Choose options/);
    expect(() => cartTotals(config, [{ sku: "tee", variationSku: "tee-l-red", qty: 1 }])).toThrow(/out of stock/);
    const clamped = cartTotals(config, [{ sku: "tee", variationSku: "tee-m-red", qty: 99 }], undefined, { country: "GB" });
    expect(clamped.lines[0]?.qty).toBe(5);
  });

  it("categories/tags/search/filter/sort", () => {
    expect(filterProducts(config, { category: "Clothing" }).map((p) => p.sku)).toEqual(["tee", "hoodie"]);
    expect(filterProducts(config, { query: "mug" }).map((p) => p.sku)).toEqual(["mug"]);
    expect(filterProducts(config, { tag: "cotton" }).map((p) => p.sku)).toEqual(["tee"]);
    expect(filterProducts(config, { sort: "price-asc" }).map((p) => p.sku)).toEqual(["ebook", "mug", "tee", "hoodie"]);
    expect(filterProducts(config, { inStockOnly: true }).length).toBe(4);
    expect(filterProducts(config, { attributeName: "Size", attributeValue: "L" }).map((p) => p.sku)).toEqual(["tee"]);
  });

  it("related/upsell/cross-sell resolve and never self-reference", () => {
    expect(linkedProducts(config, "tee", "related").map((p) => p.sku)).toEqual(["mug"]);
    expect(linkedProducts(config, "tee", "upsell").map((p) => p.sku)).toEqual(["hoodie"]);
    expect(linkedProducts(config, "tee", "crossSell").map((p) => p.sku)).toEqual(["mug"]);
    expect(linkedProducts(config, "hoodie", "related").map((p) => p.sku)).toEqual(["tee"]);
  });
});

describe("money math: discount + shipping + tax, integer exact", () => {
  it("category coupon, flat shipping, tax excl: exact grand total", () => {
    const totals = cartTotals(
      config,
      [{ sku: "tee", variationSku: "tee-m-red", qty: 2 }, { sku: "mug", qty: 1 }],
      "CLOTH10",
      { country: "GB", shippingMethodId: "uk-standard" },
    );
    expect(totals.subtotalMinor).toBe(4850);
    expect(totals.discountMinor).toBe(360); // 10% of clothing only
    expect(totals.shippingMinor).toBe(499);
    // Tax base 4490 at 20% = 898; shipping 499 at 20% = 100 (99.8 rounds up)
    expect(totals.taxMinor).toBe(998);
    expect(totals.totalMinor).toBe(4490 + 499 + 998);
  });

  it("tax-included prices extract tax, never add it twice", () => {
    const incl: ShopConfig = { ...config, taxIncluded: true };
    const totals = cartTotals(
      incl,
      [{ sku: "tee", variationSku: "tee-m-red", qty: 2 }, { sku: "mug", qty: 1 }],
      "CLOTH10",
      { country: "GB", shippingMethodId: "uk-standard" },
    );
    expect(totals.totalMinor).toBe(4490 + 499);
    expect(totals.taxMinor).toBe(748 + 83);
    expect(totals.taxLines.every((t) => t.included)).toBe(true);
  });

  it("free shipping over threshold, pickup, weight and class fees", () => {
    const free = cartTotals(config, [{ sku: "hoodie", qty: 2 }], undefined, { country: "GB", shippingMethodId: "uk-standard" });
    expect(free.shippingMinor).toBe(0);
    const pickup = cartTotals(config, [{ sku: "mug", qty: 1 }], undefined, { country: "GB", shippingMethodId: "uk-pickup" });
    expect(pickup.shippingMinor).toBe(0);
    const weighted: ShopConfig = {
      ...config,
      shipping: [{
        id: "weight", zone: "UK", name: "By weight", type: "weight", countries: ["GB"],
        postcodes: [], priceMinor: 300, freeOverMinor: null, perKgMinor: 150,
        shippingClass: "", classFeeMinor: null, taxable: false, taxClass: "standard",
      }, {
        id: "fragile", zone: "UK", name: "Fragile care", type: "flat", countries: ["GB"],
        postcodes: [], priceMinor: 200, freeOverMinor: null, perKgMinor: null,
        shippingClass: "fragile", classFeeMinor: 100, taxable: false, taxClass: "standard",
      }],
      taxes: [],
    };
    // 2 mugs = 1kg started: 300 + 150 = 450
    expect(cartTotals(weighted, [{ sku: "mug", qty: 2 }], undefined, { country: "GB", shippingMethodId: "weight" }).shippingMinor).toBe(450);
    // fragile: 200 + 100 per mug
    expect(cartTotals(weighted, [{ sku: "mug", qty: 2 }], undefined, { country: "GB", shippingMethodId: "fragile" }).shippingMinor).toBe(400);
    expect(() => cartTotals(config, [{ sku: "mug", qty: 1 }], undefined, { country: "FR" })).toThrow(/No shipping method/);
  });

  it("virtual/downloadable-only cart pays no shipping, reduced tax applies", () => {
    const totals = cartTotals(config, [{ sku: "ebook", qty: 1 }], undefined, { country: "GB" });
    expect(totals.requiresShipping).toBe(false);
    expect(totals.shippingMinor).toBe(0);
    expect(totals.taxMinor).toBe(50); // 999 * 5% = 49.95 -> 50
    expect(totals.totalMinor).toBe(999 + 50);
  });

  it("coupon expiry, min spend, usage limit and free-shipping coupon", () => {
    const expired = cartTotals(config, [{ sku: "hoodie", qty: 1 }], "CLOTH10", { country: "GB", now: new Date("2028-01-01") });
    expect(expired.discountMinor).toBe(0);
    const limited: ShopConfig = {
      ...config,
      discounts: [{ code: "SHIP0", percent: null, amountMinor: 0, freeShipping: true, usageLimit: 2 }],
    };
    const used = cartTotals(limited, [{ sku: "mug", qty: 1 }], "SHIP0", { country: "GB", shippingMethodId: "uk-standard", discountUsageCount: 2 });
    expect(used.shippingMinor).toBe(499);
    const fresh = cartTotals(limited, [{ sku: "mug", qty: 1 }], "SHIP0", { country: "GB", shippingMethodId: "uk-standard", discountUsageCount: 1 });
    expect(fresh.shippingMinor).toBe(0);
  });

  it("sale price window, tax display and rate parsing", () => {
    expect(parseRateBps("20")).toBe(2000);
    expect(parseRateBps("5.5")).toBe(550);
    expect(parseRateBps("8.875")).toBe(888);
    const sale: ShopConfig = {
      ...config, shipping: [], taxes: [],
      products: [{
        sku: "x", name: "X", priceMinor: 1000, salePriceMinor: 750,
        saleFrom: "2026-12-01", saleTo: "2026-12-31",
        photo: "", alt: "X", stock: 9, description: "",
      }],
    };
    expect(cartTotals(sale, [{ sku: "x", qty: 1 }], undefined, { now: new Date("2026-12-12") }).totalMinor).toBe(750);
    expect(cartTotals(sale, [{ sku: "x", qty: 1 }], undefined, { now: new Date("2027-01-05") }).totalMinor).toBe(1000);
    // Entered excl, display incl at 20% GB: 1000 -> 1200 shown, charged via tax line.
    expect(displayPriceMinor(config, 1000, "standard", "taxable", { country: "GB" })).toBe(1200);
    const inclDisplayExcl: ShopConfig = { ...config, taxIncluded: true, taxDisplay: "excl" };
    expect(displayPriceMinor(inclDisplayExcl, 1200, "standard", "taxable", { country: "GB" })).toBe(1000);
  });

  it("multi-currency display converts exactly, charging stays base", () => {
    expect(convertMinor(1000, "1.27")).toBe(1270);
    expect(convertMinor(333, "1.005")).toBe(335);
    expect(displayMoney(config, 1000, "USD")).toBe("$12.70");
    expect(displayMoney(config, 1000, "GBP")).toBe("£10.00");
    expect(() => convertMinor(100, "0")).toThrow(/Invalid currency rate/);
  });
});

const paidOrder: ShopOrder = {
  id: "ord-1",
  customerEmail: "a@example.co.uk",
  customerName: "Amina",
  lines: [{
    sku: "tee", variationSku: "tee-m-red", name: "T-shirt", optionsLabel: "Size: M, Colour: Red",
    qty: 2, unitMinor: 1800, lineMinor: 3600, categories: ["Clothing"], taxClass: "standard",
    taxStatus: "taxable", virtual: false, downloadable: false, downloadId: "",
    weightGrams: 200, shippingClass: "", backorder: false,
  }, {
    sku: "ebook", variationSku: "", name: "Guide ebook", optionsLabel: "",
    qty: 1, unitMinor: 999, lineMinor: 999, categories: ["Digital"], taxClass: "reduced",
    taxStatus: "taxable", virtual: true, downloadable: true, downloadId: "guide-pdf",
    weightGrams: 0, shippingClass: "", backorder: false,
  }],
  subtotalMinor: 4599, discountMinor: 0, shippingMinor: 499, shippingName: "Standard delivery",
  taxMinor: 770, totalMinor: 5868, status: "paid", method: "card",
  createdAt: "2026-12-10T10:00:00Z", notes: [], refunds: [],
};

describe("orders: notes, refunds, status mail, downloads", () => {
  it("order notes keep internal notes internal", () => {
    const noted = addOrderNote(paidOrder, { text: "Fragile", author: owner.email });
    const customer = addOrderNote(noted, { text: "Arriving Friday", visibility: "customer", author: owner.email });
    expect(customer.notes).toHaveLength(2);
    const email = orderStatusEmail(config, customer, "shipped");
    expect(email?.text).toContain("Arriving Friday");
    expect(email?.text).not.toContain("Fragile");
    expect(email?.endpoint).toBe("https://shop.example.co.uk/api/mail");
  });

  it("refunds never exceed paid minus earlier refunds; gateway via merchant endpoint", () => {
    const first = createRefund(paidOrder, {
      amountMinor: 1000, reason: "Damaged", createdBy: owner.email,
      gatewayEndpoint: config.refundsEndpoint,
    });
    expect(first.refund.status).toBe("requested");
    expect(first.gatewayRequest?.endpoint).toBe("https://shop.example.co.uk/api/refunds");
    expect(() => createRefund(first.order, { amountMinor: 999999, createdBy: owner.email }))
      .toThrow(/refundable/);
    const manual = createRefund(paidOrder, { amountMinor: 5868, createdBy: owner.email });
    expect(manual.refund.route).toBe("manual");
    expect(manual.order.status).toBe("refunded");
    const studio = refundOrderInStudio([paidOrder], owner, config, "ord-1", { amount: "5.00" });
    expect(studio.refund.amountMinor).toBe(500);
    expect(() => refundOrderInStudio([paidOrder], viewer, config, "ord-1", { amount: "5.00" }))
      .toThrow(/cannot manage/);
  });

  it("download entitlements only after payment, secure link via backend", () => {
    expect(downloadEntitlements(paidOrder)).toHaveLength(1);
    expect(downloadEntitlements({ ...paidOrder, status: "new" })).toEqual([]);
    const request = downloadLinkRequest(config, downloadEntitlements(paidOrder)[0] as never);
    expect(request.endpoint).toBe("https://shop.example.co.uk/api/downloads");
    expect(JSON.stringify(request)).not.toContain("http://files");
  });

  it("status change builds email through merchant mail endpoint", () => {
    const result = setOrderStatusWithEmail([paidOrder], owner, config, "ord-1", "shipped");
    expect(result.orders[0]?.status).toBe("shipped");
    expect(result.email?.subject).toContain("shipped");
    expect(searchOrders([paidOrder], { query: "amina" })).toHaveLength(1);
    expect(searchOrders([paidOrder], { status: "new" })).toEqual([]);
  });
});

describe("reviews, checkout fields, abandoned cart", () => {
  it("only verified buyers can review; aggregate counts approved", () => {
    const review = createReview([paidOrder], {
      productSku: "tee", email: "a@example.co.uk", rating: 5, text: "Great fit",
    });
    expect(review.verifiedBuyer).toBe(true);
    expect(() => createReview([paidOrder], {
      productSku: "tee", email: "stranger@example.co.uk", rating: 5, text: "Fake",
    })).toThrow(/verified buyers/);
    const approved = moderateReview([review], owner, review.id, "approved");
    expect(reviewAggregate(approved, "tee")).toEqual({ count: 1, average: 5 });
    expect(() => moderateReview([review], viewer, review.id, "approved")).toThrow(/cannot manage/);
  });

  it("checkout fields validate required/select/email", () => {
    const fields = config.checkoutFields ?? [];
    expect(validateCheckoutFields(fields, {}).ok).toBe(false);
    expect(validateCheckoutFields(fields, { "delivery-slot": "Evening" }).ok).toBe(false);
    expect(validateCheckoutFields(fields, { "delivery-slot": "Morning", "gift-note": "Hi" }).ok).toBe(true);
  });

  it("abandoned reminder needs consent, contact and delay", () => {
    const cart = {
      id: "cart-1", shopId: "main", email: "a@example.co.uk", phone: "447700900123",
      lines: [{ sku: "mug", qty: 1 }], totalMinor: 1250, currency: "GBP",
      consent: true, capturedAt: "2026-12-10T10:00:00Z", recoveredOrderId: "",
    };
    expect(abandonedReminderDue(cart, 24, new Date("2026-12-11T09:00:00Z"))).toBe(false);
    expect(abandonedReminderDue(cart, 24, new Date("2026-12-11T11:00:00Z"))).toBe(true);
    expect(abandonedReminderDue({ ...cart, consent: false }, 24, new Date("2026-12-12T11:00:00Z"))).toBe(false);
    const message = abandonedReminderMessage(config, cart, "https://shop.example.co.uk");
    expect(message.email?.endpoint).toBe("https://shop.example.co.uk/api/mail");
    expect(message.whatsappUrl.startsWith("https://wa.me/447700900123")).toBe(true);
  });
});

describe("Studio (CMS layer): customers, reports, source editing", () => {
  const secondOrder: ShopOrder = {
    ...paidOrder, id: "ord-2", customerEmail: "b@example.co.uk", customerName: "Bilal",
    totalMinor: 2000, status: "completed", method: "cod", createdAt: "2026-12-11T10:00:00Z",
    refunds: [{
      id: "ref-1", orderId: "ord-2", amountMinor: 500, reason: "", status: "processed",
      route: "manual", restock: false, createdBy: owner.email, createdAt: "2026-12-11T12:00:00Z",
    }],
  };

  it("customers derived from orders with spend minus refunds", () => {
    const customers = studioCustomers([paidOrder, secondOrder]);
    expect(customers).toHaveLength(2);
    expect(customers[0]?.email).toBe("a@example.co.uk");
    expect(customers[0]?.spentMinor).toBe(5868);
    expect(studioCustomers([paidOrder, secondOrder], "bilal")[0]?.spentMinor).toBe(1500);
    expect(customersFromOrders([{ ...paidOrder, customerEmail: null }])).toEqual([]);
  });

  it("sales report: revenue, orders, top products, date range", () => {
    const report = studioSalesReport([paidOrder, secondOrder], { from: "2026-12-10", to: "2026-12-11" });
    expect(report.orderCount).toBe(2);
    expect(report.grossMinor).toBe(7868);
    expect(report.netMinor).toBe(7868 - 500);
    expect(report.refundMinor).toBe(500);
    expect(report.topProducts[0]?.sku).toBe("tee-m-red");
    expect(report.byDay).toHaveLength(2);
    const oneDay = salesReport([paidOrder, secondOrder], { from: "2026-12-11", to: "2026-12-11" });
    expect(oneDay.orderCount).toBe(1);
  });

  it("Studio source edits preserve variations and pass the build gate", () => {
    const items = shopItemsFromSource(FULL_SOURCE);
    const tee = items.products.find((p) => p.sku === "tee");
    expect(tee?.variations).toHaveLength(2);
    expect(tee?.attributes).toHaveLength(2);
    const restocked = setStockInSource(FULL_SOURCE, owner, "tee", 9, "tee-m-red");
    expect(restocked).toContain('STOCK "9"');
    expect(compile(restocked).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const withShipping = upsertShopBlockInSource(FULL_SOURCE, owner, "SHIPPING", {
      id: "eu-standard",
      props: { ZONE: "EU", NAME: "EU delivery", TYPE: "flat", COUNTRIES: "FR, DE", PRICE: "9.99" },
    });
    expect(compile(withShipping).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const duplicated = duplicateProductInSource(FULL_SOURCE, owner, "mug", "mug-2");
    expect(compile(duplicated).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(() => setStockInSource(FULL_SOURCE, viewer, "mug", 1)).toThrow(/read-only/);
  });

  it("manual orders use exact cart math; CSV round-trips", () => {
    const manual = createManualOrder(config, owner, {
      lines: [{ sku: "mug", qty: 1 }], customerEmail: "phone@example.co.uk",
      options: { country: "GB", shippingMethodId: "uk-pickup" },
    });
    expect(manual.method).toBe("manual");
    expect(manual.totalMinor).toBe(1250 + 250); // 20% VAT on mug, pickup free
    const csv = productsToCsv(shopItemsFromSource(FULL_SOURCE).products);
    expect(csv).toContain("sku,name,price");
    const imported = importProductsCsvToSource(
      FULL_SOURCE, owner,
      "sku,name,price,stock,categories\ncap,Cap,15.00,7,Clothing\n",
    );
    expect(imported).toContain('PRODUCT "cap"');
    expect(compile(imported).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });
});
