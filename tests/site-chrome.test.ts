/**
 * Same header, same footer on every page (Zain, 2026-12-13).
 *
 * The website's shared layout defines the header/footer once;
 * every page — normal page, post, archive, single, 404, search,
 * shop — carries the identical chrome automatically. Editing the
 * layout once updates all pages. A page hides the shared chrome
 * only explicitly with LAYOUT "none", and a page's own duplicate
 * top-level HEADER/FOOTER never doubles the site chrome.
 */
import { describe, expect, it } from "vitest";

import { compile } from "../src/compiler.js";
import { defaultLayoutName } from "../src/expand.js";
import { emptySiteEditorState } from "../src/studio/site-editor.js";
import { generateSitePages } from "../src/studio/template-generation.js";
import type { Post } from "../src/studio/blog.js";

const LAYOUT = `// kelik: 3.20
LAYOUT "main"
HEAD
    LANGUAGE "English"
END HEAD
STYLE
    BACKGROUND "#FFFFFF"
    COLOR "#172B4D"
    FONT "Arial"
    SIZE "17px"
    LINEHEIGHT "1.6"
    HEADER
        BACKGROUND "#172B4D"
        COLOR "#FFFFFF"
    END
    FOOTER
        BACKGROUND "#172B4D"
        COLOR "#FFFFFF"
    END
END STYLE
BODY
    HEADER
        H2 "Acme Driving"
        NAV
            ARIA "Primary"
            LINK
                TEXT "Home"
                URL "index.html"
            END
            LINK
                TEXT "Shop"
                URL "shop.html"
            END
        END
    END
    MAIN
        SLOT "content"
    END
    FOOTER
        P "Copyright Acme Driving"
        P "Call 01234 567890"
    END
END BODY
END LAYOUT
`;

function page(title: string, body: string, extra = ""): string {
  return `// kelik: 3.20
PAGE "${title}"
HEAD
    TITLE "${title}"
    DESCRIPTION "${title} page of Acme Driving, with the same header and footer as every other page."
END HEAD
${extra}
BODY
${body}
END BODY
END PAGE
`;
}

function compilePage(source: string, path: string, layout = LAYOUT): string {
  const result = compile(source, {
    target: "html",
    expand: {
      defaultLayout: "main",
      resolveLayout: (name) =>
        name === "main" ? { source: layout, file: "layouts/main.kelik" } : null,
      pagePath: path,
      pages: [
        { file: "index.kelik", path: "index.html", label: "Home" },
        { file: "shop.kelik", path: "shop.html", label: "Shop" },
      ],
    },
  });
  expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  expect(result.html).not.toBeNull();
  return result.html as string;
}

/** The visible header/footer markup, minus per-page ACTIVE marks. */
function chrome(html: string): { header: string; footer: string } {
  const header = /<header[\s\S]*?<\/header>/.exec(html)?.[0] ?? "";
  const footer = /<footer[\s\S]*?<\/footer>/.exec(html)?.[0] ?? "";
  // Identical chrome; the only per-page difference allowed is the
  // current-page nav highlight (aria-current / link class).
  const normalise = (s: string) =>
    s
      .replace(/\saria-current="page"/g, "")
      .replace(/\sclass="k-link"/g, "")
      .replace(/\sclass="[^"]*active[^"]*"/g, "")
      // Clean-URL depth: pages in their own folder link ../shop/,
      // home links shop/ — same chrome, different relative depth.
      .replace(/href="\.\.\//g, 'href="')
      .replace(/href="\.\//g, 'href="');
  return { header: normalise(header), footer: normalise(footer) };
}

describe("same header/footer on every page", () => {
  it("applies the shared layout automatically to pages that never mention it", () => {
    const home = compilePage(page("Home", '    SECTION\n        H1 "Home"\n    END SECTION'), "index.html");
    const about = compilePage(page("About", '    SECTION\n        H1 "About"\n    END SECTION'), "about.html");
    const shop = compilePage(
      page("Shop", '    SECTION\n        H1 "Shop"\n        P "Lessons and gift vouchers."\n    END SECTION'),
      "shop.html",
    );
    for (const html of [home, about, shop]) {
      expect(html).toContain("Acme Driving");
      expect(html).toContain("Copyright Acme Driving");
    }
    expect(chrome(about)).toEqual(chrome(home));
    expect(chrome(shop)).toEqual(chrome(home));
  });

  it("editing the layout once updates every page", () => {
    const edited = LAYOUT.replaceAll("Acme Driving", "Acme Driving School");
    const home = compilePage(page("Home", '    SECTION\n        H1 "Home"\n    END SECTION'), "index.html", edited);
    const about = compilePage(page("About", '    SECTION\n        H1 "About"\n    END SECTION'), "about.html", edited);
    expect(home).toContain("Copyright Acme Driving School");
    expect(about).toContain("Copyright Acme Driving School");
    expect(chrome(about)).toEqual(chrome(home));
  });

  it("LAYOUT \"none\" is the explicit hide — and only that hides it", () => {
    const landing = compilePage(
      page("Landing", '    SECTION\n        H1 "Landing"\n    END SECTION', 'LAYOUT "none"'),
      "landing.html",
    );
    expect(landing).not.toContain("Copyright Acme Driving");
    expect(chrome(landing).header).toBe("");
  });

  it("a page's own duplicate HEADER/FOOTER never doubles the site chrome", () => {
    const source = page(
      "About",
      [
        "    HEADER",
        '        H2 "Different header"',
        "    END HEADER",
        "    SECTION",
        '        H1 "About"',
        "    END SECTION",
        "    FOOTER",
        '        P "Different footer"',
        "    END FOOTER",
      ].join("\n"),
    );
    const result = compile(source, {
      target: "html",
      expand: {
        defaultLayout: "main",
        resolveLayout: () => ({ source: LAYOUT, file: "layouts/main.kelik" }),
        pagePath: "about.html",
      },
    });
    const html = result.html as string;
    expect(html).toContain("Copyright Acme Driving");
    expect(html).not.toContain("Different header");
    expect(html).not.toContain("Different footer");
    expect(html.match(/<header/g)).toHaveLength(1);
    expect(html.match(/<footer/g)).toHaveLength(1);
    expect(result.diagnostics.some((d) => d.message.includes("shared layout"))).toBe(true);
  });

  it("defaultLayoutName picks main, else first, else an on-disk main", () => {
    expect(defaultLayoutName({ main: "layouts/main.kelik", alt: "x" })).toBe("main");
    expect(defaultLayoutName({ alt: "layouts/alt.kelik" })).toBe("alt");
    expect(defaultLayoutName({}, true)).toBe("main");
    expect(defaultLayoutName({})).toBeNull();
  });

  it("generated single/archive/404/search pages carry the same chrome", () => {
    const post: Post = {
      slug: "hello",
      title: "Hello",
      body: "First post body.",
      excerpt: "",
      author: "Zain",
      categories: [],
      tags: [],
      cover: "",
      coverAlt: "",
      status: "published",
      publishAt: "2026-12-01T09:00:00.000Z",
      updatedAt: "2026-12-01T09:00:00.000Z",
      seoTitle: "",
      seoDescription: "",
    } as Post;
    const pages = generateSitePages(emptySiteEditorState(), {
      posts: [post],
      siteTitle: "Acme Driving",
      now: new Date("2026-12-13T09:00:00Z"),
    });
    expect(pages.map((p) => p.kind).sort()).toEqual(["404", "archive", "search", "single"]);
    for (const generated of pages) {
      expect(generated.source).toContain("HEADER");
      expect(generated.source).toContain('H2 "Acme Driving"');
      expect(generated.source).toContain("FOOTER");
      expect(generated.source).toContain('P "© Acme Driving"');
      expect(generated.source).not.toContain("Your site");
    }
    const headers = pages.map((p) => /HEADER[\s\S]*?END HEADER/.exec(p.source)?.[0]);
    expect(new Set(headers).size).toBe(1);
    const footers = pages.map((p) => /FOOTER[\s\S]*?END FOOTER/.exec(p.source)?.[0]);
    expect(new Set(footers).size).toBe(1);
  });
});
