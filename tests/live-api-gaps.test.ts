import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compile } from "../src/compiler.js";
import { generateSqlApiFiles } from "../src/data/sql/api-template.js";
import { formatSource } from "../src/fmt.js";
import { liveApiScript } from "../src/live/api-runtime.js";
import { SHOP_RUNTIME_JS } from "../src/shop.js";
import { verifyDocument } from "../src/verify.js";

/* Gaps found verifying 3.20.24 end-to-end (after the audit
 * regressions): a Kelik page had no way to emit the live-content
 * hook, a newly published product never appeared on a shop page
 * without a hand-written placeholder, a snapshot sale price
 * overrode the live price, the Vercel API 404'd every sub-path,
 * and renaming a slug/SKU in Studio duplicated the row. */

const page = (body: string) => `PAGE "Home"
HEAD
    TITLE "Home"
    DESCRIPTION "Home page"
END HEAD
BODY
    MAIN
        H1 "Home"
${body}
    END MAIN
END BODY
END PAGE
`;

const LIVE = `        LIVECONTENT "welcome"
            TITLE "Snapshot welcome"
            BODY "Snapshot body"
        END LIVECONTENT
`;

describe("LIVECONTENT construct", () => {
  it("emits the live hook with a static snapshot (html + canvas, verify PASS)", () => {
    const html = compile(page(LIVE), {
      sourceName: "index.kelik",
      sql: { apiUrl: "https://api.example.co.uk" },
    });
    expect(html.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(html.html).toContain('data-kelik-live-content="welcome"');
    expect(html.html).toContain('<h2 data-kelik-field="title">Snapshot welcome</h2>');
    expect(html.html).toContain('<div data-kelik-field="body">Snapshot body</div>');
    // Empty snapshot excerpt renders hidden so a live value can appear.
    expect(html.html).toContain('<p data-kelik-field="excerpt" hidden></p>');
    expect(html.html).toContain("/live/content");
    expect(verifyDocument(html.html as string).ok).toBe(true);

    const canvas = compile(page(LIVE), {
      sourceName: "index.kelik",
      target: "canvas",
      sql: { apiUrl: "https://api.example.co.uk" },
    });
    expect(canvas.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(canvas.html).toContain("Snapshot welcome");
    expect(verifyDocument(canvas.html as string).ok).toBe(true);
  });

  it("KL3184: bad slug, missing snapshot TITLE, bad PHOTO", () => {
    const badSlug = compile(page(LIVE.replace('"welcome"', '"Welcome Page"')), {
      sourceName: "index.kelik",
    });
    expect(badSlug.diagnostics.some((d) => d.code === "KL3184")).toBe(true);
    const noTitle = compile(
      page(`        LIVECONTENT "welcome"\n            BODY "x"\n        END LIVECONTENT\n`),
      { sourceName: "index.kelik" },
    );
    expect(noTitle.diagnostics.some((d) => d.code === "KL3184")).toBe(true);
    const badPhoto = compile(
      page(LIVE.replace('BODY "Snapshot body"', 'PHOTO "javascript:alert(1)"')),
      { sourceName: "index.kelik" },
    );
    expect(badPhoto.diagnostics.some((d) => d.code === "KL3184")).toBe(true);
  });

  it("formats stably (fmt round-trip keeps the block)", () => {
    const once = formatSource(page(LIVE)).output;
    expect(once).toContain('LIVECONTENT "welcome"');
    expect(formatSource(once).output).toBe(once);
  });
});

describe("live runtime + shop cart gaps", () => {
  it("newly published products append to the shop grid; fields unhide on fill", () => {
    const script = liveApiScript("https://api.example.co.uk");
    expect(script).toContain('[data-kelik-shop] .k-shop-grid');
    expect(script).toContain("f.hidden=false");
  });

  it("emitted runtime scripts parse as JavaScript", () => {
    const script = liveApiScript("https://api.example.co.uk")
      .replace(/^<script>/, "").replace(/<\/script>$/, "");
    expect(() => new Function(script)).not.toThrow();
    expect(() => new Function(SHOP_RUNTIME_JS)).not.toThrow();
  });

  it("live price clears a snapshot sale price in the cart", () => {
    expect(SHOP_RUNTIME_JS).toContain("p.salePriceMinor=null");
  });

  it("generated Vercel API routes sub-paths (catch-all sibling)", () => {
    const files = generateSqlApiFiles([], "mysql", "vercel");
    expect(files["api/kelik.mjs"]).toContain("DATABASE_URL");
    expect(files["api/kelik/[...path].mjs"]).toContain("from '../kelik.mjs'");
  });

  it("Studio slug/SKU are fixed once created, identical in both Studios", () => {
    const root = join(__dirname, "..");
    const studio = readFileSync(join(root, "studio/live-api.js"), "utf8");
    const editor = readFileSync(join(root, "editor/ui/live-api.js"), "utf8");
    expect(editor).toBe(studio);
    expect(studio).toContain("slug.disabled = true");
    expect(studio).toContain("sku.disabled = true");
  });
});
