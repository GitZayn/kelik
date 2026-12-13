/**
 * Menus safety-refused bug (Zain, MAK site): applying a menu with
 * hand-typed page links ("Home2", "builder-page") was refused by
 * the safety check with the same unreadable sentence repeated,
 * and a successful save could corrupt the shared layout — the
 * first NAV found (topbar/social/footer column) was replaced,
 * and untouched global-style defaults were written into it.
 */
import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { compile } from "../src/compiler.js";
import { dedupePlainReasons } from "../src/editor/plain.js";
import { LocalStore } from "../src/editor/store.js";
import {
  applyMenusToSource,
  normalizeMenuUrl,
  validateMenuUrl,
  type SiteMenusState,
} from "../src/studio/site-menus.js";
import { parseSiteTools } from "../src/studio/site-tools.js";
import { applySiteTools } from "../src/studio/site-tools-store.js";

const LAYOUT = `LAYOUT "main"
HEAD
    TITLE "MAK"
END HEAD
BODY
    HEADER
        DIV
            NAV
                LINK
                    TEXT "Call us"
                    URL "tel:+441234567890"
                END
            END
        END
        DIV
            TEXT "MAK Driving"
            NAV
                PAGES
            END NAV
            NAV
                LINK
                    TEXT "facebook"
                    URL "https://facebook.com/"
                END
            END
        END
    END HEADER
    SLOT
    FOOTER
        NAV
            LINK
                TEXT "Privacy"
                URL "privacy.html"
            END
        END
        TEXT "Copyright MAK"
    END FOOTER
END BODY
END LAYOUT
`;

function pageSource(title: string): string {
  return `PAGE "${title}"
HEAD
    TITLE "${title}"
    DESCRIPTION "${title} page"
END HEAD
LAYOUT "main"
BODY
    MAIN
        SECTION
            H1 "${title}"
            P "Welcome to ${title}."
        END SECTION
    END MAIN
END BODY
END PAGE
`;
}

const PAGES = [
  { file: "src/index.kelik", path: "index.html", label: "Home" },
  { file: "src/home2.kelik", path: "home2.html", label: "Home2" },
  { file: "src/builder-page.kelik", path: "builder-page.html", label: "Builder Page" },
  { file: "src/privacy.kelik", path: "privacy.html", label: "Privacy" },
];

function makeProject(): { dir: string; store: LocalStore } {
  const dir = mkdtempSync(path.join(tmpdir(), "kelik-menus-fix-"));
  mkdirSync(path.join(dir, "src"), { recursive: true });
  mkdirSync(path.join(dir, "layouts"), { recursive: true });
  writeFileSync(
    path.join(dir, "kelik.json"),
    JSON.stringify(
      {
        name: "mak",
        entry: "src/index.kelik",
        outDir: "dist",
        target: "html",
        layouts: { main: "layouts/main.kelik" },
        pages: PAGES,
      },
      null,
      2,
    ),
  );
  writeFileSync(path.join(dir, "layouts/main.kelik"), LAYOUT);
  for (const p of PAGES) writeFileSync(path.join(dir, p.file), pageSource(p.label));
  return { dir, store: new LocalStore(dir) };
}

function menuState(items: [string, string][], locations: Partial<SiteMenusState["locations"]> = {}) {
  const state = parseSiteTools(undefined);
  state.menus = {
    menus: [
      {
        id: "main",
        name: "Main",
        items: items.map(([label, url], i) => ({
          id: `i${i}`,
          label,
          url,
          kind: "page" as const,
          children: [],
        })),
      },
    ],
    locations: { header: "main", footer: null, sidebar: null, mobile: null, ...locations },
  };
  return state;
}

describe("menu page-link spellings (Home2 / builder-page.html)", () => {
  it("validateMenuUrl accepts root-relative and source spellings", () => {
    for (const url of ["/builder-page.html", "/home2", "./home2.html", "src/home2.kelik", "Home2", "builder-page.html#top"]) {
      expect(validateMenuUrl(url), url).toBeNull();
    }
    expect(validateMenuUrl("javascript:alert(1)")).not.toBeNull();
  });

  it("normalizeMenuUrl rewrites typed spellings to the real page path", () => {
    const known = PAGES.map((p) => p.path);
    expect(normalizeMenuUrl("Home2", "page", known)).toBe("home2.html");
    expect(normalizeMenuUrl("src/builder-page.kelik", "page", known)).toBe("builder-page.html");
    expect(normalizeMenuUrl("/builder-page", "page", known)).toBe("builder-page.html");
    expect(normalizeMenuUrl("index.kelik", "page", known)).toBe("index.html");
    expect(normalizeMenuUrl("Home2.html#team", "page", known)).toBe("home2.html#team");
    expect(normalizeMenuUrl("https://example.com/Home2", "custom", known)).toBe("https://example.com/Home2");
    expect(normalizeMenuUrl("assets/price-list.pdf", "page", known)).toBe("assets/price-list.pdf");
  });

  it("link checking accepts every spelling of a real page, still refuses a missing one", () => {
    const knownPages = {
      paths: PAGES.map((p) => p.path),
      authoritative: true,
      currentPage: "index.html",
    };
    for (const url of ["Home2", "Home2.html", "home2", "src/home2.kelik", "/builder-page", "builder-page.html"]) {
      const src = pageSource("Home").replace(
        '            P "Welcome to Home."',
        `            LINK\n                TEXT "Go"\n                URL "${url}"\n            END`,
      );
      const r = compile(src, { knownPages });
      expect(r.diagnostics.filter((d) => d.code === "KL3094"), url).toEqual([]);
    }
    const broken = compile(
      pageSource("Home").replace(
        '            P "Welcome to Home."',
        '            LINK\n                TEXT "Go"\n                URL "no-such-page.html"\n            END',
      ),
      { knownPages },
    );
    expect(broken.diagnostics.some((d) => d.code === "KL3094")).toBe(true);
  });
});

describe("menu apply does not corrupt the shared layout", () => {
  it("replaces only the PAGES nav; topbar, socials and footer nav survive; no default STYLE injected", async () => {
    const { dir, store } = makeProject();
    await applySiteTools(
      store,
      menuState([
        ["Home", "index.kelik"],
        ["Home2", "Home2"],
        ["Builder", "builder-page"],
      ]),
    );
    const layout = readFileSync(path.join(dir, "layouts/main.kelik"), "utf8");
    expect(layout).toContain('URL "tel:+441234567890"'); // topbar kept
    expect(layout).toContain('URL "https://facebook.com/"'); // socials kept
    expect(layout).toContain('URL "privacy.html"'); // footer nav kept
    expect(layout).toContain('ID "kelik-menu-header"');
    expect(layout).toContain('URL "home2.html"');
    expect(layout).toContain('URL "builder-page.html"');
    expect(layout).not.toContain("PAGES"); // automatic nav adopted
    expect(layout).not.toContain("STYLE"); // untouched defaults not written
    expect(layout.match(/kelik-menu-header/g)).toHaveLength(1);

    // Re-applying replaces the stamped block, never duplicates it.
    await applySiteTools(store, menuState([["Home2", "home2.html"]], { footer: "main" }));
    const again = readFileSync(path.join(dir, "layouts/main.kelik"), "utf8");
    expect(again.match(/kelik-menu-header/g)).toHaveLength(1);
    expect(again.match(/kelik-menu-footer/g)).toHaveLength(1);
    expect(again).toContain('URL "privacy.html"');
    expect(again).toContain('URL "tel:+441234567890"');
  });

  it("sidebar menu lands before SLOT in a layout, not before the header", () => {
    const state: SiteMenusState = {
      menus: [{ id: "m", name: "M", items: [{ id: "a", label: "Home2", url: "Home2", kind: "page", children: [] }] }],
      locations: { header: null, footer: null, sidebar: "m", mobile: null },
    };
    const { source } = applyMenusToSource(LAYOUT, state, PAGES.map((p) => p.path));
    expect(source.indexOf("kelik-menu-sidebar")).toBeGreaterThan(source.indexOf("END HEADER"));
    expect(source.indexOf("kelik-menu-sidebar")).toBeLessThan(source.indexOf("SLOT"));
    expect(source).toContain('URL "home2.html"');
    // Re-apply keeps the SECTION wrapper (no structure drift).
    const again = applyMenusToSource(source, state, PAGES.map((p) => p.path)).source;
    expect(again.match(/kelik-menu-sidebar/g)).toHaveLength(2); // SECTION id + NAV id
    expect(again).toContain("SECTION");
  });
});

describe("refusal message is readable and not duplicated", () => {
  it("dedupePlainReasons collapses repeats and names the actual problem once", () => {
    const problems = [
      { code: "KL3094", severity: "error" as const, plain: "A link points to a page that does not exist on this site.", technical: 'Broken local link "nope.html"', file: "src/index.kelik" },
      { code: "KL3094", severity: "error" as const, plain: "A link points to a page that does not exist on this site.", technical: 'Broken local link "nope.html"', file: "src/home2.kelik" },
      { code: "KL2001", severity: "error" as const, plain: "Something needs fixing before this can go live.", technical: "Parse error", file: "src/index.kelik" },
      { code: "KL3026", severity: "error" as const, plain: "Something needs fixing before this can go live.", technical: "Bad size", file: "src/index.kelik" },
    ];
    const reasons = dedupePlainReasons(problems);
    expect(reasons).toHaveLength(2);
    expect(reasons[0]).toContain("nope.html");
    expect(reasons.join(" ").match(/does not exist/g)).toHaveLength(1);
  });

  it("a genuinely broken menu link is refused once, layout unchanged", async () => {
    const { dir, store } = makeProject();
    await expect(
      applySiteTools(store, menuState([["Nope", "no-such-page.html"]])),
    ).rejects.toThrow(/refused by the safety check: A link points to a page that does not exist[^]*no-such-page\.html/);
    expect(readFileSync(path.join(dir, "layouts/main.kelik"), "utf8")).toBe(LAYOUT);
  });
});
