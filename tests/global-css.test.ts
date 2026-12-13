/**
 * Global custom CSS (site-wide, one place) + default container/
 * flex/col system. Studio state (`siteTools.globalStyles.
 * customCss`) stamps HEAD GLOBALCSS lines (layout, else every
 * page); compilation emits it after Kelik's CSS on every page
 * (the Builder canvas preview loads the same compiled page),
 * overriding the default utilities. Imports / javascript: URLs
 * are refused in plain language in Studio and by the compiler
 * (KL3183); the proof claims the CSS unverified and verify
 * recomputes it.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import { compile } from "../src/compiler.js";
import { verifyDocument } from "../src/verify.js";
import {
  DEFAULT_GLOBAL_CSS,
  applyGlobalCssToSource,
  globalCssFromSource,
  validateGlobalCss,
} from "../src/global-css.js";
import {
  GLOBAL_STYLES_DEFAULTS,
  parseGlobalStyles,
  validateGlobalStyles,
} from "../src/studio/global-styles.js";
import {
  SITE_TOOLS_EMPTY,
  applySiteToolsToPages,
  parseSiteTools,
  type SiteToolsPage,
  type SiteToolsState,
} from "../src/studio/site-tools.js";
import { prepareBlog } from "../src/studio/blog.js";
import { parseProjectJson } from "../src/project.js";
import type { FileProvider } from "../src/editor/model.js";

const UTILITIES = [
  ".flex-row { display: flex; flex-direction: row; gap: 16px; }",
  ".flex-col { display: flex; flex-direction: column; }",
  "@media (max-width: 760px) {",
  "  .flex-row { flex-direction: column; }",
  "}",
].join("\n");

function page(title: string, body: string, headExtra = ""): string {
  return [
    `PAGE "${title}"`, "HEAD", `    TITLE "${title}"`, headExtra, "END HEAD",
    "BODY", "MAIN", body, "END", "END BODY", "END PAGE", "",
  ].filter((l) => l !== "").join("\n");
}

const HOME = page("Home", [
  "    DIV",
  '        CLASS "container"',
  "        DIV",
  '            CLASS "flex-row"',
  "            DIV",
  '                CLASS "col-8 col-md-6 col-sm-12"',
  '                P "Wide"',
  "            END",
  "            DIV",
  '                CLASS "col-4 col-md-6 col-sm-12"',
  '                P "Narrow"',
  "            END",
  "        END",
  "    END",
].join("\n"));

function stateWithCss(css: string): SiteToolsState {
  return {
    ...JSON.parse(JSON.stringify(SITE_TOOLS_EMPTY)) as SiteToolsState,
    globalStyles: { ...GLOBAL_STYLES_DEFAULTS, customCss: css },
  };
}

describe("global custom CSS validation (plain English)", () => {
  it("accepts utility classes, element rules and media queries", () => {
    expect(validateGlobalCss(UTILITIES)).toEqual([]);
    expect(validateGlobalCss("body { letter-spacing: .01em; } a:hover { color: #123456; }")).toEqual([]);
    expect(validateGlobalCss('.x { background: url(assets/hero.png); }')).toEqual([]);
    expect(validateGlobalCss("")).toEqual([]);
  });

  it("refuses imports, external urls and javascript: urls", () => {
    expect(validateGlobalCss('@import url("https://evil.example/x.css");').join(" ")).toMatch(/@import is refused/);
    expect(validateGlobalCss("@\\69mport 'x.css';").join(" ")).toMatch(/@import is refused/);
    expect(validateGlobalCss(".x { background: url(https://evil.example/x.png); }").join(" "))
      .toMatch(/External files/);
    expect(validateGlobalCss(".x { background: url(javascript:alert(1)); }").join(" "))
      .toMatch(/javascript:/);
    expect(validateGlobalCss(".x { width: expression(alert(1)); }").join(" ")).toMatch(/expression/);
    expect(validateGlobalCss("</style><script>alert(1)</script>").join(" ")).toMatch(/HTML tags are refused/);
  });

  it("refuses unbalanced CSS and secrets, naming the fix", () => {
    expect(validateGlobalCss(".x { color: red;").join(" ")).toMatch(/never closed/);
    expect(validateGlobalCss(".x } color: red; {").join(" ")).toMatch(/closing \}/);
    expect(validateGlobalCss("/* oops .x { color: red; }").join(" ")).toMatch(/comment/);
    expect(validateGlobalCss(".x { content: 'sk_live_12345678'; }").join(" ")).toMatch(/secret|Stripe/);
  });

  it("Studio validation surfaces the same problems", () => {
    const bad = { ...GLOBAL_STYLES_DEFAULTS, customCss: "@import 'x.css';" };
    expect(validateGlobalStyles(bad).join(" ")).toMatch(/@import is refused/);
    expect(() => applySiteToolsToPages(
      [{ file: "a.kelik", path: "index.html", label: "A", source: HOME }],
      stateWithCss("@import 'x.css';"),
    )).toThrow(/@import is refused/);
  });
});

describe("default container/flex/col system (shipped, overridable)", () => {
  it("container widths per breakpoint + flex + col media queries compile with no definitions", () => {
    const r = compile(HOME);
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    // Desktop container, tablet + mobile media queries.
    expect(r.html).toMatch(/\.container\{[^}]*width:100%[^}]*max-width:1140px[^}]*margin-left:auto/);
    expect(r.html).toMatch(/@media\(min-width:761px\) and \(max-width:1024px\)\{[^}]*\.container\{max-width:720px\}/);
    expect(r.html).toMatch(/@media\(max-width:760px\)\{[^}]*\.container\{[^}]*max-width:100%[^}]*padding-left:16px/);
    // flex-row default + col system media queries.
    expect(r.html).toMatch(/\.flex-row\{[^}]*display:flex[^}]*flex-direction:row[^}]*flex-wrap:wrap/);
    expect(r.html).toMatch(/\.col-8\{[^}]*flex-basis:66\.6667%/);
    expect(r.html).toMatch(/@media\(min-width:761px\) and \(max-width:1024px\)\{[\s\S]*?\.col-md-6\{[^}]*50%/);
    expect(r.html).toMatch(/@media\(max-width:760px\)\{[\s\S]*?\.col-sm-12\{[^}]*100%/);
    // Only used utilities ship.
    expect(r.html).not.toContain(".container-fluid{");
    expect(r.html).not.toContain(".col-7{");
  });

  it("DEFAULT_GLOBAL_CSS documents the same widths/breakpoints", () => {
    for (const needle of ["max-width: 1140px", "max-width: 720px", "max-width: 100%",
      "761px", "1024px", "760px", ".flex-row", ".flex-col", ".col-md-", ".col-sm-"]) {
      expect(DEFAULT_GLOBAL_CSS).toContain(needle);
    }
    expect(validateGlobalCss(DEFAULT_GLOBAL_CSS)).toEqual([]);
  });

  it("user global CSS is emitted after the defaults and overrides them", () => {
    const pages: SiteToolsPage[] = [{ file: "index.kelik", path: "index.html", label: "Home", source: HOME }];
    const applied = applySiteToolsToPages(pages, stateWithCss(".container { max-width: 900px; }"));
    const r = compile(applied.pages[0]?.source ?? "");
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const html = r.html ?? "";
    expect(html).toContain('<style data-kelik-global-css>.container { max-width: 900px; }</style>');
    expect(html.indexOf(".container{")).toBeLessThan(html.indexOf("data-kelik-global-css"));
  });
});

describe("one place, every page (Studio apply)", () => {
  it("CSS-only save stamps every page without restyling the design", () => {
    const pages: SiteToolsPage[] = [
      { file: "index.kelik", path: "index.html", label: "Home", source: HOME },
      { file: "about.kelik", path: "about.html", label: "About", source: page("About", '    P "About us"') },
    ];
    const applied = applySiteToolsToPages(pages, stateWithCss(UTILITIES));
    for (const p of applied.pages) {
      expect(p.source).toContain('GLOBALCSS ".flex-row { display: flex; flex-direction: row; gap: 16px; }"');
      expect(globalCssFromSource(p.source)).toBe(UTILITIES);
      // No customizer defaults stamped by a CSS-only save.
      expect(p.source).not.toContain('BACKGROUND "#FFFFFF"');
      const r = compile(p.source);
      expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(r.html).toContain("data-kelik-global-css");
      expect(r.html).toContain(".flex-row { display: flex; flex-direction: row; gap: 16px; }");
    }
    // Idempotent: applying again changes nothing.
    const again = applySiteToolsToPages(applied.pages, stateWithCss(UTILITIES));
    expect(again.pages.map((p) => p.source)).toEqual(applied.pages.map((p) => p.source));
  });

  it("clearing the CSS box removes the stamp from every page", () => {
    const stamped = applyGlobalCssToSource(HOME, UTILITIES);
    expect(stamped).toContain("GLOBALCSS");
    const cleared = applySiteToolsToPages(
      [{ file: "index.kelik", path: "index.html", label: "Home", source: stamped }],
      stateWithCss(""),
    );
    expect(cleared.pages[0]?.source).not.toContain("GLOBALCSS");
    expect(compile(cleared.pages[0]?.source ?? "").html).not.toContain("data-kelik-global-css");
  });

  it("layout HEAD carries the CSS and pages inherit it; a page set replaces the layout set", () => {
    const layout = [
      'LAYOUT "main"', "HEAD", '    TITLE "Site"',
      ...UTILITIES.split("\n").map((l) => `    GLOBALCSS "${l.replace(/"/g, '\\"')}"`),
      "END HEAD", "BODY", "    HEADER", '        TEXT "Site"', "    END",
      "    SLOT", "END BODY", "END LAYOUT", "",
    ].join("\n");
    const home = [
      'PAGE "Home"', "HEAD", '    TITLE "Home"', "END HEAD", 'LAYOUT "main"',
      "BODY", '    H1 "Home"', "END BODY", "END PAGE", "",
    ].join("\n");
    const opts = {
      expand: {
        defaultLayout: "main",
        resolveLayout: (name: string) => (name === "main" ? { source: layout, file: "layouts/main.kelik" } : null),
      },
    };
    const r = compile(home, opts);
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(r.html).toContain(".flex-row { display: flex; flex-direction: row; gap: 16px; }");
    // Page set replaces (does not concatenate with) the layout set.
    const own = applyGlobalCssToSource(home, ".only-page { color: #123456; }");
    const r2 = compile(own, opts);
    expect(r2.html).toContain(".only-page { color: #123456; }");
    expect(r2.html).not.toContain("gap: 16px");
  });

  it("persists in project state and survives parse round-trip whole", () => {
    const long = `${UTILITIES}\n${".pad { margin: 0; }\n".repeat(60)}`.trim();
    expect(long.length).toBeGreaterThan(300);
    const parsed = parseSiteTools(JSON.parse(JSON.stringify(stateWithCss(long))));
    expect(parsed.globalStyles.customCss).toBe(long);
    expect(parseGlobalStyles({ customCss: long }).customCss).toBe(long);
    expect(parseGlobalStyles({}).customCss).toBe("");
  });

  it("hand-written GLOBALCSS is compiler-checked (KL3183) and proof-verified", () => {
    const bad = applyGlobalCssToSource(HOME, "@import url(https://evil.example/x.css);");
    const rBad = compile(bad);
    expect(rBad.html).toBeNull();
    expect(rBad.diagnostics.some((d) => d.code === "KL3183" && /@import is refused/.test(d.message))).toBe(true);

    const good = compile(applyGlobalCssToSource(HOME, UTILITIES));
    expect(good.html).not.toBeNull();
    expect(good.proof?.integrations?.globalCss?.unverified).toBe(true);
    expect(verifyDocument(good.html ?? "").ok).toBe(true);
    const tampered = (good.html ?? "").replace("gap: 16px", "gap: 99px");
    expect(verifyDocument(tampered).ok).toBe(false);
  });

  it("canvas target carries the CSS block too (Reader/mirror)", () => {
    const r = compile(applyGlobalCssToSource(HOME, UTILITIES), { target: "canvas" });
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(r.html).toContain("data-kelik-global-css");
  });

  it("generated blog pages carry the same global CSS", () => {
    const config = {
      name: "blogsite", entry: "main.kelik",
      blog: { title: "News", path: "blog.html" },
      pages: [
        { file: "main.kelik", path: "index.html", label: "Home" },
        { file: "src/blog.kelik", path: "blog.html", label: "News" },
      ],
      siteTools: stateWithCss(UTILITIES),
    };
    const files: Record<string, string> = {
      "kelik.json": JSON.stringify(config),
      "main.kelik": HOME,
      "blog/posts.json": JSON.stringify({
        posts: [{
          slug: "hello", title: "Hello", body: "First post.", excerpt: "First",
          cover: "", coverAlt: "", categories: [], tags: [], author: "",
          status: "published", publishAt: "2026-12-01T09:00:00Z",
          createdAt: "2026-12-01T09:00:00Z", updatedAt: "2026-12-01T09:00:00Z",
        }],
      }),
    };
    const provider: FileProvider = {
      read: (f) => files[f] ?? null,
      list: () => Object.keys(files),
    } as FileProvider;
    const { project } = parseProjectJson(files["kelik.json"] as string);
    const prepared = prepareBlog(project, provider, new Date("2026-12-13T12:00:00Z"));
    expect(prepared).not.toBeNull();
    const blogSource = prepared?.files.read("src/blog.kelik") ?? "";
    expect(globalCssFromSource(blogSource)).toBe(UTILITIES);
    const postSource = prepared?.files.read("src/blog/hello.kelik") ?? "";
    expect(globalCssFromSource(postSource)).toBe(UTILITIES);
  });
});

describe("both Studios expose the one CSS place", () => {
  it("editor + hosted Customizer screens have textarea, default CSS and save", () => {
    const editor = readFileSync("editor/ui/site-tools.js", "utf8");
    for (const hook of ["Global custom CSS (whole website)", "Save global CSS",
      "Default global CSS (always shipped)", "gs.customCss", ".container { max-width: 900px; }"]) {
      expect(editor, hook).toContain(hook);
    }
    const hosted = readFileSync("studio/site-tools.js", "utf8");
    for (const hook of ["Global custom CSS (whole website)", "gsCustomCss", "gsCssSave",
      "DEFAULT_GLOBAL_CSS", "Save global CSS"]) {
      expect(hosted, hook).toContain(hook);
    }
  });
});

describe("editor Studio store (layout site)", () => {
  it("stamps the layout only, persists kelik.json, every built page carries it", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync, readFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const path = (await import("node:path")).default;
    const { LocalStore } = await import("../src/editor/store.js");
    const { buildSite } = await import("../src/editor/publish.js");
    const { applySiteTools, getSiteTools } = await import("../src/studio/site-tools-store.js");

    const dir = mkdtempSync(path.join(tmpdir(), "kelik-global-css-"));
    mkdirSync(path.join(dir, "src"), { recursive: true });
    mkdirSync(path.join(dir, "layouts"), { recursive: true });
    writeFileSync(path.join(dir, "kelik.json"), JSON.stringify({
      name: "acme",
      entry: "src/index.kelik",
      layouts: { main: "layouts/main.kelik" },
      pages: [
        { file: "src/index.kelik", path: "index.html", label: "Home" },
        { file: "src/about.kelik", path: "about.html", label: "About" },
      ],
    }, null, 2));
    writeFileSync(path.join(dir, "layouts/main.kelik"), [
      'LAYOUT "main"', "HEAD", '    TITLE "Acme"', "END HEAD",
      "BODY", "    HEADER", '        TEXT "Acme"', "    END", "    SLOT",
      "END BODY", "END LAYOUT", "",
    ].join("\n"));
    const withLayout = (title: string, body: string) => [
      `PAGE "${title}"`, "HEAD", `    TITLE "${title}"`, "END HEAD", 'LAYOUT "main"',
      "BODY", body, "END BODY", "END PAGE", "",
    ].join("\n");
    // A stale per-page stamp must not survive a layout save.
    writeFileSync(path.join(dir, "src/index.kelik"),
      applyGlobalCssToSource(withLayout("Home", '    H1 "Home"'), ".stale { color: red; }"));
    writeFileSync(path.join(dir, "src/about.kelik"), withLayout("About", '    H1 "About"'));

    const store = new LocalStore(dir);
    const before = getSiteTools(store);
    // Hand-written stamp adopted into the box.
    expect(before.state.globalStyles.customCss).toContain(".stale");

    const view = await applySiteTools(store, {
      ...before.state,
      globalStyles: { ...before.state.globalStyles, customCss: UTILITIES },
    });
    expect(view.state.globalStyles.customCss).toBe(UTILITIES);
    const layoutSource = readFileSync(path.join(dir, "layouts/main.kelik"), "utf8");
    expect(globalCssFromSource(layoutSource)).toBe(UTILITIES);
    for (const file of ["src/index.kelik", "src/about.kelik"]) {
      expect(readFileSync(path.join(dir, file), "utf8")).not.toContain("GLOBALCSS");
    }
    const config = JSON.parse(readFileSync(path.join(dir, "kelik.json"), "utf8")) as {
      siteTools: { globalStyles: { customCss: string } };
    };
    expect(config.siteTools.globalStyles.customCss).toBe(UTILITIES);

    const built = buildSite(store.project(), store.files());
    expect(built.ok).toBe(true);
    for (const out of ["index.html", "about/index.html"]) {
      expect(built.files[out]).toContain("data-kelik-global-css");
      expect(built.files[out]).toContain(".flex-row { display: flex; flex-direction: row; gap: 16px; }");
      expect(built.files[out]).not.toContain(".stale");
    }
  });
});
