/**
 * Kelik Studio Shop screen (spec 3.20.1) — regression for the
 * missing-Shop bug: the editor Studio sidebar had no Shop entry
 * at all, so a site without a SHOP block had no setup flow and a
 * site with one had no management screens in the editor.
 */
import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { EditorApi, type ApiRequest } from "../src/editor/api.js";
import { LocalStore } from "../src/editor/store.js";
import { totpCode } from "../src/editor/totp.js";
import {
  SHOP_SETTINGS_DEFAULTS,
  enableShopInSource,
  shopBlocksFromSource,
  shopSettingsFromSource,
  updateShopSettingsInSource,
} from "../src/studio/shop.js";
import type { TeamMember } from "../src/shop.js";

const OWNER: TeamMember = { email: "owner@example.com", role: "owner", invitedBy: "owner@example.com", status: "active" };
const VIEWER: TeamMember = { email: "viewer@example.com", role: "viewer", invitedBy: "owner@example.com", status: "active" };

const PAGE = `// kelik: 3.20
PAGE "Home"
HEAD
    TITLE "Savaira — Home"
    DESCRIPTION "Mental health care in Pakistan."
END HEAD
BODY
    MAIN
        SECTION
            H1 "Savaira"
            P "Accessible, affordable mental health care."
        END SECTION
    END MAIN
END BODY
END PAGE
`;

describe("shop setup source edits", () => {
  it("enables a shop on a page without one, settings round-trip", () => {
    const next = enableShopInSource(PAGE, OWNER, {
      ...SHOP_SETTINGS_DEFAULTS,
      storeName: "Savaira Shop",
      whatsapp: "+44 7700 900123",
      cod: true,
    });
    expect(next).toContain('SHOP "main"');
    expect(next).toContain('STORENAME "Savaira Shop"');
    expect(next).toContain('WHATSAPP "447700900123"');
    expect(next.indexOf('SHOP "main"')).toBeLessThan(next.indexOf("END BODY"));
    const settings = shopSettingsFromSource(next);
    expect(settings.storeName).toBe("Savaira Shop");
    expect(settings.cod).toBe(true);
    expect(settings.currency).toBe("£");
  });

  it("enabling twice updates settings, never a second SHOP block", () => {
    const once = enableShopInSource(PAGE, OWNER, { ...SHOP_SETTINGS_DEFAULTS });
    const twice = enableShopInSource(once, OWNER, {
      ...SHOP_SETTINGS_DEFAULTS, stripe: "https://buy.stripe.com/test123",
    });
    expect(twice.match(/SHOP "main"/g)).toHaveLength(1);
    expect(twice).toContain('STRIPE "https://buy.stripe.com/test123"');
  });

  it("settings update keeps products and hand-written comments", () => {
    const withProduct = enableShopInSource(PAGE, OWNER, { ...SHOP_SETTINGS_DEFAULTS })
      .replace("    END SHOP", `        // owner note
        PRODUCT "mug"
            NAME "Mug"
            PRICE "12.50"
        END PRODUCT
    END SHOP`);
    const next = updateShopSettingsInSource(withProduct, OWNER, {
      ...SHOP_SETTINGS_DEFAULTS, cod: false, paypal: "https://www.paypal.com/paypalme/example",
    });
    expect(next).toContain('PRODUCT "mug"');
    expect(next).toContain("// owner note");
    expect(next).not.toContain("COD TRUE");
    expect(shopSettingsFromSource(next).cod).toBe(false);
  });

  it("refuses no checkout route, secret keys and non-owner payment changes", () => {
    expect(() => enableShopInSource(PAGE, OWNER, {
      ...SHOP_SETTINGS_DEFAULTS, cod: false,
    })).toThrow(/checkout route/);
    expect(() => enableShopInSource(PAGE, OWNER, {
      ...SHOP_SETTINGS_DEFAULTS, stripe: "https://example.com/sk_live_123",
    })).toThrow(/secret key/);
    expect(() => enableShopInSource(PAGE, VIEWER, { ...SHOP_SETTINGS_DEFAULTS }))
      .toThrow(/owner only/);
  });

  it("reads shipping and tax blocks back for the Studio screens", () => {
    const source = enableShopInSource(PAGE, OWNER, { ...SHOP_SETTINGS_DEFAULTS })
      .replace("    END SHOP", `        SHIPPING "uk-standard"
            NAME "Standard delivery"
            PRICE "3.99"
            FREEOVER "50.00"
        END SHIPPING
        TAX "uk-vat"
            NAME "VAT"
            RATE "20"
        END TAX
    END SHOP`);
    const blocks = shopBlocksFromSource(source);
    expect(blocks.shipping[0]?.props.PRICE).toBe("3.99");
    expect(blocks.tax[0]?.props.RATE).toBe("20");
  });
});

function makeProject(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "kelik-shop-editor-"));
  mkdirSync(path.join(dir, "src"), { recursive: true });
  writeFileSync(path.join(dir, "kelik.json"), JSON.stringify({
    name: "savaira-like",
    entry: "src/index.kelik",
    outDir: "dist",
    target: "html",
    admin: true,
    pages: [{ file: "src/index.kelik", path: "index.html", label: "Home" }],
  }, null, 2));
  writeFileSync(path.join(dir, "src", "index.kelik"), PAGE);
  return dir;
}

function req(method: string, pathName: string, body?: unknown, extra?: Partial<ApiRequest>): ApiRequest {
  return { method, path: pathName, headers: {}, body, secure: false, host: "localhost:4317", ...extra };
}

describe("editor Studio shop routes", () => {
  it("sidebar always carries Shop; setup flow enables, sells, ships, taxes", async () => {
    const adminJs = readFileSync(new URL("../editor/ui/admin.js", import.meta.url), "utf8");
    expect(adminJs).toContain('{ id: "shop", label: "Shop"');
    expect(adminJs).toContain('state.view === "shop"');

    const dir = makeProject();
    const store = new LocalStore(dir);
    const api = new EditorApi({
      mode: "site",
      siteId: "savaira-like",
      storeFor: (id) => (id === "savaira-like" ? store : null),
      listSites: () => [{ id: "savaira-like", name: "Savaira" }],
      authStore: store,
    });
    const setup = await api.handle(req("POST", "/api/auth/setup", { username: "owner", password: "velvet compass harvest 42" }));
    const secret = (setup.json as { totpSecret: string }).totpSecret;
    const confirm = await api.handle(req("POST", "/api/auth/setup/confirm", { code: totpCode(secret) }));
    const cookie = (confirm.headers?.["set-cookie"] as string).split(";")[0] as string;
    const csrf = (confirm.json as { csrf: string }).csrf;
    const authed = (method: string, p: string, body?: unknown) =>
      req(method, p, body, { headers: { cookie, "x-kelik-csrf": csrf, origin: "http://localhost:4317" } });

    // No shop yet: setup state, honest orders note.
    const before = await api.handle(authed("GET", "/api/site/savaira-like/shop"));
    expect(before.status).toBe(200);
    const beforeJson = before.json as { hasShop: boolean; ordersNote: string; products: unknown[] };
    expect(beforeJson.hasShop).toBe(false);
    expect(beforeJson.products).toEqual([]);
    expect(beforeJson.ordersNote).toContain("Kelik never stores your orders");

    const enable = await api.handle(authed("POST", "/api/site/savaira-like/shop/enable", {
      storeName: "Savaira Shop", currency: "£", currencyCode: "GBP", country: "GB",
      whatsapp: "447700900123", stripe: "", paypal: "", cod: true,
      accounts: true, orders: "", auth: "", taxIncluded: true, taxDisplay: "incl",
      product: {
        sku: "", name: "Wellbeing journal", price: "14.00", salePrice: "",
        stock: "25", photo: "", alt: "", description: "A guided journal.",
        categories: "Wellbeing", tags: "", weight: "",
      },
    }));
    expect(enable.status).toBe(200);

    const product = await api.handle(authed("POST", "/api/site/savaira-like/shop/product", {
      sku: "", name: "Breathing cards", price: "9.50", salePrice: "",
      stock: "40", photo: "", alt: "", description: "Pocket breathing exercises.",
      categories: "Wellbeing", tags: "", weight: "",
    }));
    expect(product.status).toBe(200);

    const shipping = await api.handle(authed("POST", "/api/site/savaira-like/shop/block", {
      kind: "SHIPPING", id: "uk-standard",
      props: { NAME: "Standard delivery", PRICE: "3.99", FREEOVER: "50.00", COUNTRIES: "GB" },
      delete: false,
    }));
    expect(shipping.status).toBe(200);
    const tax = await api.handle(authed("POST", "/api/site/savaira-like/shop/block", {
      kind: "TAX", id: "uk-vat",
      props: { NAME: "VAT", RATE: "20", COUNTRIES: "GB" },
      delete: false,
    }));
    expect(tax.status).toBe(200);

    const after = await api.handle(authed("GET", "/api/site/savaira-like/shop"));
    const afterJson = after.json as {
      hasShop: boolean;
      products: { name: string; price: string }[];
      shipping: { id: string }[];
      tax: { id: string }[];
      settings: { storeName: string; whatsapp: string };
    };
    expect(afterJson.hasShop).toBe(true);
    expect(afterJson.products[0]?.name).toBe("Wellbeing journal");
    expect(afterJson.shipping[0]?.id).toBe("uk-standard");
    expect(afterJson.tax[0]?.id).toBe("uk-vat");
    expect(afterJson.settings.storeName).toBe("Savaira Shop");

    // Build gate: a broken product price is refused, source intact.
    const bad = await api.handle(authed("POST", "/api/site/savaira-like/shop/product", {
      sku: "bad", name: "Bad", price: "not-a-price", salePrice: "", stock: "",
      photo: "", alt: "", description: "", categories: "", tags: "", weight: "",
    }));
    expect(bad.status).not.toBe(200);
    const source = readFileSync(path.join(dir, "src", "index.kelik"), "utf8");
    expect(source).not.toContain("not-a-price");
    expect(source).toContain("Wellbeing journal");
    expect(source).toContain("Breathing cards");
  });
});
