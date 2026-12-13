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
    const setup = await api.handle(req("POST", "/api/auth/setup", { username: "owner", password: "velvet compass harvest 42", database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true } }));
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

describe("editor Studio pages + Builder", () => {
  it("sidebar always carries Shop, Builder and Pages", () => {
    const adminJs = readFileSync(new URL("../editor/ui/admin.js", import.meta.url), "utf8");
    for (const entry of [
      '{ id: "shop", label: "Shop"',
      '{ id: "builder", label: "Builder"',
      '{ id: "menus", label: "Pages"',
      '{ id: "edit", label: "Edit"',
      '{ id: "publish", label: "Publish"',
    ]) {
      expect(adminJs).toContain(entry);
    }
    expect(adminJs).toContain('state.view === "builder"');
    expect(adminJs).toContain("Add a page");
  });

  it("adds an About page, edits it in Builder, nav shows both, delete is link-guarded", async () => {
    const dir = makeProject();
    const store = new LocalStore(dir);
    const api = new EditorApi({
      mode: "site",
      siteId: "savaira-like",
      storeFor: (id) => (id === "savaira-like" ? store : null),
      listSites: () => [{ id: "savaira-like", name: "Savaira" }],
      authStore: store,
    });
    const setup = await api.handle(req("POST", "/api/auth/setup", { username: "owner", password: "velvet compass harvest 42", database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true } }));
    const secret = (setup.json as { totpSecret: string }).totpSecret;
    const confirm = await api.handle(req("POST", "/api/auth/setup/confirm", { code: totpCode(secret) }));
    const cookie = (confirm.headers?.["set-cookie"] as string).split(";")[0] as string;
    const csrf = (confirm.json as { csrf: string }).csrf;
    const authed = (method: string, p: string, body?: unknown) =>
      req(method, p, body, { headers: { cookie, "x-kelik-csrf": csrf, origin: "http://localhost:4317" } });

    const add = await api.handle(authed("POST", "/api/site/savaira-like/menus/add", {
      title: "About", slug: "", duplicateOf: "", inMenu: true,
    }));
    expect(add.status).toBe(200);
    const menus = (add.json as { menus: { path: string; label: string }[] }).menus;
    expect(menus.map((m) => m.path)).toEqual(["index.html", "about.html"]);

    const builder = await api.handle(authed("GET", "/api/site/savaira-like/builder/src%2Fabout.kelik"));
    expect(builder.status).toBe(200);
    const builderJson = builder.json as {
      blocks: { label: string }[];
      palette: { id: string }[];
      pages: { path: string }[];
    };
    expect(builderJson.pages.map((p) => p.path)).toEqual(["index.html", "about.html"]);
    expect(builderJson.palette.length).toBeGreaterThan(10);
    expect(builderJson.blocks.length).toBeGreaterThan(0);

    const addBlock = await api.handle(authed("POST", "/api/site/savaira-like/builder/op", {
      file: "src/about.kelik", op: "add", blockId: builderJson.palette[0]?.id,
    }));
    expect(addBlock.status).toBe(200);

    const dup = await api.handle(authed("POST", "/api/site/savaira-like/menus/add", {
      title: "About copy", slug: "", duplicateOf: "src/about.kelik", inMenu: false,
    }));
    expect(dup.status).toBe(200);

    const delCopy = await api.handle(authed("POST", "/api/site/savaira-like/menus/delete", {
      file: "src/about-copy.kelik",
    }));
    expect(delCopy.status).toBe(200);

    const delHome = await api.handle(authed("POST", "/api/site/savaira-like/menus/delete", {
      file: "src/index.kelik",
    }));
    expect(delHome.status).not.toBe(200);
  });
});

describe("database risk alerts", () => {
  it("export works; database locked — switch/disconnect refused (3.20.5)", async () => {
    const dir = makeProject();
    const store = new LocalStore(dir);
    const api = new EditorApi({
      mode: "site",
      siteId: "savaira-like",
      storeFor: (id) => (id === "savaira-like" ? store : null),
      listSites: () => [{ id: "savaira-like", name: "Savaira" }],
      authStore: store,
    });
    const setup = await api.handle(req("POST", "/api/auth/setup", { username: "owner", password: "velvet compass harvest 42", database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true } }));
    const secret = (setup.json as { totpSecret: string }).totpSecret;
    const confirm = await api.handle(req("POST", "/api/auth/setup/confirm", { code: totpCode(secret) }));
    const cookie = (confirm.headers?.["set-cookie"] as string).split(";")[0] as string;
    const csrf = (confirm.json as { csrf: string }).csrf;
    const authed = (method: string, p: string, body?: unknown) =>
      req(method, p, body, { headers: { cookie, "x-kelik-csrf": csrf, origin: "http://localhost:4317" } });

    // Database installed once at setup-confirm; never asked again,
    // so a later install attempt is locked (export still works).
    expect((confirm.json as { databaseInstalled: boolean }).databaseInstalled).toBe(true);
    const install = await api.handle(authed("POST", "/api/site/savaira-like/database/install", { backend: "local" }));
    expect((install.json as { ok: boolean }).ok).toBe(false);
    expect((install.json as { code?: string }).code).toBe("KE-DB-LOCKED");

    const exported = await api.handle(authed("POST", "/api/site/savaira-like/database/export", {}));
    expect((exported.json as { ok: boolean }).ok).toBe(true);

    const switchNoRisk = await api.handle(authed("POST", "/api/site/savaira-like/database/install", {
      backend: "github", repo: "owner/data",
    }));
    expect((switchNoRisk.json as { code?: string }).code).toBe("KE-DB-LOCKED");
    expect((switchNoRisk.json as { message: string }).message).toContain("start over");

    const disconnect = await api.handle(authed("POST", "/api/site/savaira-like/database/disconnect", {
      confirm: "DISCONNECT", riskConfirmed: true, exported: true,
    }));
    expect((disconnect.json as { ok: boolean }).ok).toBe(false);
    expect((disconnect.json as { code?: string }).code).toBe("KE-DB-LOCKED");
  });

  it("risk modal is English, export-first, cancel-safe", () => {
    const adminJs = readFileSync(new URL("../editor/ui/admin.js", import.meta.url), "utf8");
    expect(adminJs).toContain("Risk warning — please read before you continue.");
    expect(adminJs).toContain("Export database first (recommended)");
    expect(adminJs).toContain("Cancel — keep everything as it is");
    expect(adminJs).toContain("I understand the risk");
  });
});

describe("layout themes + import", () => {
  it("six themes differ in layout, not only colour; retired ids migrate", async () => {
    const { THEME_PRESETS, resolveThemePreset, planTheme } = await import("../src/studio/themes.js");
    expect(THEME_PRESETS.map((p) => p.id)).toEqual([
      "editorial", "bold-commerce", "minimal-portfolio", "warm-local", "dark-studio", "classic-corporate",
    ]);
    const layouts = new Set(THEME_PRESETS.map((p) => JSON.stringify(p.layout)));
    expect(layouts.size).toBe(6);
    expect(resolveThemePreset("studio-ink")?.preset.id).toBe("classic-corporate");
    expect(resolveThemePreset("studio-ink")?.migratedFrom).toBe("studio-ink");

    const dir = makeProject();
    const store = new LocalStore(dir);
    const widths = new Set<string>();
    for (const preset of THEME_PRESETS) {
      const plan = planTheme(store.project(), store.files(), preset);
      const page = Object.values(plan.pageSources)[0] ?? "";
      expect(page).toContain(preset.layout.h1Size);
      widths.add(preset.layout.containerWidth);
    }
    expect(widths.size).toBeGreaterThanOrEqual(5);
  });

  it("imports a theme zip, refuses unsafe zips, applies with risk confirm", async () => {
    const { themeManifest, THEME_PRESETS } = await import("../src/studio/themes.js");
    const { deflateRawSync } = await import("node:zlib");
    const zipOf = (entries: { name: string; data: Buffer }[]): Buffer => {
      const parts: Buffer[] = [];
      for (const entry of entries) {
        const name = Buffer.from(entry.name);
        const compressed = deflateRawSync(entry.data);
        const header = Buffer.alloc(30);
        header.writeUInt32LE(0x04034b50, 0);
        header.writeUInt16LE(8, 8);
        header.writeUInt32LE(compressed.length, 18);
        header.writeUInt32LE(entry.data.length, 22);
        header.writeUInt16LE(name.length, 26);
        parts.push(header, name, compressed);
      }
      return Buffer.concat(parts);
    };
    const manifest = { ...themeManifest(THEME_PRESETS[3] as never), name: "My Warm Copy" };
    const goodZip = zipOf([{ name: "kelik-theme.json", data: Buffer.from(JSON.stringify(manifest)) }]);
    const badZip = zipOf([
      { name: "kelik-theme.json", data: Buffer.from(JSON.stringify(manifest)) },
      { name: "evil.js", data: Buffer.from("alert(1)") },
    ]);

    const dir = makeProject();
    const store = new LocalStore(dir);
    const api = new EditorApi({
      mode: "site",
      siteId: "savaira-like",
      storeFor: (id) => (id === "savaira-like" ? store : null),
      listSites: () => [{ id: "savaira-like", name: "Savaira" }],
      authStore: store,
    });
    const setup = await api.handle(req("POST", "/api/auth/setup", { username: "owner", password: "velvet compass harvest 42", database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true } }));
    const secret = (setup.json as { totpSecret: string }).totpSecret;
    const confirm = await api.handle(req("POST", "/api/auth/setup/confirm", { code: totpCode(secret) }));
    const cookie = (confirm.headers?.["set-cookie"] as string).split(";")[0] as string;
    const csrf = (confirm.json as { csrf: string }).csrf;
    const authed = (method: string, p: string, body?: unknown) =>
      req(method, p, body, { headers: { cookie, "x-kelik-csrf": csrf, origin: "http://localhost:4317" } });

    const imported = await api.handle(authed("POST", "/api/site/savaira-like/themes/import", {
      filename: "my-theme.zip", base64: goodZip.toString("base64"),
    }));
    expect(imported.status).toBe(200);
    expect((imported.json as { theme: { name: string } }).theme.name).toBe("My Warm Copy");

    const refused = await api.handle(authed("POST", "/api/site/savaira-like/themes/import", {
      filename: "bad.zip", base64: badZip.toString("base64"),
    }));
    expect(refused.status).not.toBe(200);

    const noRisk = await api.handle(authed("POST", "/api/site/savaira-like/themes/apply", {
      imported: (imported.json as { manifest: unknown }).manifest,
    }));
    expect((noRisk.json as { code?: string }).code).toBe("KE-RISK");

    const applied = await api.handle(authed("POST", "/api/site/savaira-like/themes/apply", {
      imported: (imported.json as { manifest: unknown }).manifest, riskConfirmed: true,
    }));
    expect(applied.status).toBe(200);
  });
});
