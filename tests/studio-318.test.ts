/**
 * Spec 3.18 fixes: Studio shop editing, customer accounts UI,
 * SMTP/update/domain models, media variant grouping, and the
 * Publish-screen guards. Basics first: every edit must still
 * compile through the build gate.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { compile } from "../src/compiler.js";
import {
  deleteDiscountFromSource,
  deleteProductFromSource,
  shopItemsFromSource,
  skuFromName,
  upsertDiscountInSource,
  upsertProductInSource,
} from "../src/studio/shop.js";
import {
  checkPropagation,
  compareKelikVersions,
  domainDnsRecords,
  groupMediaVariants,
  isValidDomain,
  normaliseDomain,
  sendMailViaBackend,
  smtpEnvBlock,
  testEmailMessage,
  updateStatus,
  validateSmtpSettings,
  type SmtpSettings,
} from "../src/studio/ops.js";
import type { TeamMember } from "../src/shop.js";

const owner: TeamMember = { email: "owner@example.co.uk", role: "owner", invitedBy: "", status: "active" };
const viewer: TeamMember = { email: "view@example.co.uk", role: "viewer", invitedBy: "owner@example.co.uk", status: "active" };

const PAGE = `// kelik: 3.18
PAGE "Shop"
HEAD
    TITLE "Shop"
    DESCRIPTION "A shop."
END HEAD
BODY
    MAIN
        H1 "Shop"
        SHOP "main"
            CURRENCY "£"
            COD TRUE
            ACCOUNTS TRUE
            PRODUCT "mug"
                NAME "Mug"
                PRICE "10.00"
                STOCK "5"
            END PRODUCT
        END SHOP
    END MAIN
END BODY
END PAGE
`;

describe("studio shop editing (3.18)", () => {
  it("adds a product that compiles clean", () => {
    const next = upsertProductInSource(PAGE, owner, {
      sku: skuFromName("Blue Kettle!"),
      name: "Blue Kettle",
      price: "24.50",
      photo: "images/kettle.jpg",
      alt: "Blue kettle",
      stock: "3",
      description: "Rapid boil.",
    });
    expect(next).toContain('PRODUCT "blue-kettle"');
    const result = compile(next);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain("Blue Kettle");
  });

  it("edits and deletes a product by SKU", () => {
    const edited = upsertProductInSource(PAGE, owner, { sku: "mug", name: "Big mug", price: "12.00", stock: "0" });
    expect(shopItemsFromSource(edited).products).toEqual([
      expect.objectContaining({ sku: "mug", name: "Big mug", price: "12.00", stock: "0" }),
    ]);
    expect(compile(edited).html).toContain("Out of stock");
    const deleted = deleteProductFromSource(edited, owner, "mug");
    expect(shopItemsFromSource(deleted).products).toEqual([]);
  });

  it("creates a SHOP block when the page has none", () => {
    const bare = PAGE.replace(/ {8}SHOP[\s\S]*?END SHOP\n/, "");
    const next = upsertProductInSource(bare, owner, { sku: "mug", name: "Mug", price: "10.00" });
    expect(next).toContain('SHOP "main"');
    expect(compile(next).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("rejects bad price/stock and read-only roles before writing", () => {
    expect(() => upsertProductInSource(PAGE, owner, { sku: "x", name: "X", price: "ten" })).toThrow(/12\.50/);
    expect(() => upsertProductInSource(PAGE, owner, { sku: "x", name: "X", price: "1.00", stock: "-1" })).toThrow(/whole number/);
    expect(() => upsertProductInSource(PAGE, viewer, { sku: "x", name: "X", price: "1.00" })).toThrow(/read-only/);
  });

  it("creates, edits and deletes discount codes", () => {
    const added = upsertDiscountInSource(PAGE, owner, { code: "welcome10", percent: "10" });
    expect(added).toContain('DISCOUNT "WELCOME10"');
    expect(compile(added).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const edited = upsertDiscountInSource(added, owner, { code: "WELCOME10", amount: "5.00" });
    expect(shopItemsFromSource(edited).discounts).toEqual([
      expect.objectContaining({ code: "WELCOME10", amount: "5.00" }),
    ]);
    expect(shopItemsFromSource(deleteDiscountFromSource(edited, owner, "WELCOME10")).discounts).toEqual([]);
    expect(() => upsertDiscountInSource(PAGE, owner, { code: "X1", percent: "10", amount: "5.00" })).toThrow(/exactly one/);
    expect(() => upsertDiscountInSource(PAGE, viewer, { code: "X1", percent: "10" })).toThrow(/cannot manage/);
  });
});

describe("customer accounts UI (3.18)", () => {
  it("renders guest/sign-in/create-account toggle with a real form", () => {
    const html = compile(PAGE).html ?? "";
    expect(html).toContain("Checkout as guest");
    expect(html).toContain('data-kelik-acct-mode="signin"');
    expect(html).toContain('data-kelik-acct-mode="signup"');
    expect(html).toContain('type="password"');
    expect(html).toContain("Your orders");
    expect(html).toContain("never to Kelik");
  });

  it("AUTH must be https on the merchant backend", () => {
    const bad = PAGE.replace("ACCOUNTS TRUE", 'ACCOUNTS TRUE\n            AUTH "http://example.co.uk/auth"');
    expect(compile(bad).diagnostics.some((d) => d.code === "KL3163")).toBe(true);
    const good = PAGE.replace("ACCOUNTS TRUE", 'ACCOUNTS TRUE\n            AUTH "https://example.co.uk/api/auth"');
    const result = compile(good);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain("https://example.co.uk/api/auth");
  });

  it("runtime never stores the password", () => {
    const html = compile(PAGE).html ?? "";
    expect(html).not.toMatch(/localStorage\.setItem\([^)]*password/i);
    expect(html).not.toMatch(/sessionStorage\.setItem\([^)]*password/i);
  });
});

const SMTP: SmtpSettings = {
  host: "smtp.example.co.uk",
  port: 587,
  secure: false,
  username: "hello@example.co.uk",
  fromName: "Northgate",
  fromEmail: "hello@example.co.uk",
  endpoint: "",
};

describe("smtp / update / domain models (3.18)", () => {
  it("validates SMTP and keeps the password out of the env block value", () => {
    expect(validateSmtpSettings(SMTP)).toEqual([]);
    expect(validateSmtpSettings({ ...SMTP, host: "nope", port: 0 })).toHaveLength(2);
    const env = smtpEnvBlock(SMTP);
    expect(env).toContain("KELIK_SMTP_PASSWORD=<set this only in your backend/hosting environment>");
    expect(testEmailMessage(SMTP, " Owner@Example.co.uk ").to).toBe("owner@example.co.uk");
  });

  it("refuses to pretend-send without a backend endpoint", async () => {
    const result = await sendMailViaBackend(SMTP, testEmailMessage(SMTP, "a@example.co.uk"));
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("never holds your SMTP password");
  });

  it("sends through the merchant endpoint when connected", async () => {
    let seen = "";
    const fakeFetch = (async (url: string, init: { body: string }) => {
      seen = `${url} ${init.body}`;
      return { ok: true, status: 200 };
    }) as unknown as typeof fetch;
    const result = await sendMailViaBackend(
      { ...SMTP, endpoint: "https://example.co.uk/api/mail" },
      testEmailMessage(SMTP, "a@example.co.uk"),
      fakeFetch,
    );
    expect(result.ok).toBe(true);
    expect(seen).toContain("https://example.co.uk/api/mail");
  });

  it("update status compares versions and gates the switch on verify", () => {
    expect(compareKelikVersions("3.18.0", "3.17.0")).toBeGreaterThan(0);
    expect(compareKelikVersions("3.18.0", "3.18.0")).toBe(0);
    const status = updateStatus("3.17.0", "3.18.0");
    expect(status.available).toBe(true);
    expect(status.command).toBe("npm update -g kelik");
    expect(status.switchPlan.join(" ")).toContain("verify gate");
    expect(updateStatus("3.18.0", null).available).toBe(false);
  });

  it("domain wizard emits copyable records with labelled placeholders", () => {
    expect(normaliseDomain("https://www.Example.co.uk/shop")).toBe("example.co.uk");
    expect(isValidDomain("example.co.uk")).toBe(true);
    expect(isValidDomain("not a domain")).toBe(false);
    const records = domainDnsRecords("example.co.uk", { cnameTarget: "cname.vercel-dns.com" });
    expect(records.map((r) => `${r.type}:${r.host}`)).toEqual([
      "CNAME:www",
      "CNAME:admin",
      "TXT:@",
      "TXT:default._domainkey",
    ]);
    expect(records[2]?.value).toContain("<your-mail-provider>");
  });

  it("propagation check reads DNS-over-HTTPS answers", async () => {
    const fakeFetch = (async () => ({
      ok: true,
      json: async () => ({ Answer: [{ data: "cname.vercel-dns.com." }] }),
    })) as unknown as typeof fetch;
    const result = await checkPropagation("www.example.co.uk", "CNAME", fakeFetch);
    expect(result).toEqual({ host: "www.example.co.uk", type: "CNAME", found: ["cname.vercel-dns.com."], ok: true });
  });
});

describe("media variant grouping (3.18)", () => {
  it("groups responsive variants under one original", () => {
    const groups = groupMediaVariants([
      "images/photo.jpg",
      "images/photo-480.webp",
      "images/photo-960.jpg",
      "images/photo-1440.webp",
      "images/other.png",
      "images/other-480.webp",
    ]);
    expect(groups).toEqual([
      { original: "images/other.png", variants: ["images/other-480.webp"] },
      {
        original: "images/photo.jpg",
        variants: ["images/photo-1440.webp", "images/photo-480.webp", "images/photo-960.jpg"],
      },
    ]);
  });

  it("keeps a lone sized file as its own photo when no original exists", () => {
    expect(groupMediaVariants(["images/team-2024.jpg"])).toEqual([
      { original: "images/team-2024.jpg", variants: [] },
    ]);
  });
});

describe("publish screen guards (3.18)", () => {
  const admin = readFileSync(new URL("../editor/ui/admin.js", import.meta.url), "utf8");
  it("audit rows and history are shape-guarded with a load catch", () => {
    expect(admin).toContain("Array.isArray(r.audit)");
    expect(admin).toContain("Publish could not load your site");
    expect(admin).toContain("entry.totalBytes || 0");
  });
  it("h() accepts a single child — Publish History cell regression", () => {
    // Root cause of the tutorial-capture failure: the History table
    // passed one element (Live badge / rollback button) as h()'s
    // children, and (children || []).forEach threw once a site had
    // any publish history. Extract the real helper and exercise it
    // against a minimal fake document.
    const start = admin.indexOf("function h(tag, attrs, children) {");
    const end = admin.indexOf("\n  function field(", start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    type FakeEl = { tag: string; children: unknown[]; className: string; textContent: string; setAttribute: () => void; addEventListener: () => void; appendChild: (c: unknown) => void };
    const fakeDocument = {
      createElement: (tag: string): FakeEl => {
        const el: FakeEl = {
          tag,
          children: [],
          className: "",
          textContent: "",
          setAttribute: () => undefined,
          addEventListener: () => undefined,
          appendChild: (c: unknown) => {
            el.children.push(c);
          },
        };
        return el;
      },
      createTextNode: (text: string) => ({ text }),
    };
    const makeH = new Function("document", `${admin.slice(start, end)}\nreturn h;`) as (
      doc: typeof fakeDocument,
    ) => (tag: string, attrs: Record<string, string>, children?: unknown) => FakeEl;
    const h = makeH(fakeDocument);
    const badge = h("span", { class: "badge badge-live", text: "Live" });
    // The exact pre-fix call shape: a lone element, not an array.
    expect(h("td", {}, badge).children).toEqual([badge]);
    expect(h("td", {}, "Live").children).toEqual([{ text: "Live" }]);
    expect(h("td", {}, [badge, null, "x"]).children).toEqual([badge, { text: "x" }]);
    expect(h("td", {}).children).toEqual([]);
    expect(h("td", {}, null).children).toEqual([]);
    // And the History call site itself now passes an array.
    expect(admin).toContain('h("td", {}, [idx === 0');
  });
  it("studio shop tab is editable, not read-only", () => {
    const app = readFileSync(new URL("../studio/app.js", import.meta.url), "utf8");
    expect(app).toContain("Add a product");
    expect(app).toContain("upsertProductInSource");
    expect(app).toContain("upsertDiscountInSource");
    expect(app).toContain("build gate passed");
  });
});
