/**
 * Security audit part A — adversarial escaping/injection tests.
 *
 * Every payload here was a confirmed hole (or a near-miss worth
 * pinning): FONT @font-face </style> breakout, protocol-relative
 * and backslash URLs, control-obfuscated javascript:, CSS
 * comment/image-set remote fetch, unchecked URL prop aliases
 * (SRC/ICON/POSTER), BIND snapshot row URLs, shop photo/external
 * URLs, extension audit host hiding, package hash framing, and
 * marketplace URL/permissions validation. The rule for each:
 * refused with a diagnostic, or emitted inert — never executable
 * and never silently cross-origin.
 */
import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { compile } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import { generate } from "../src/codegen/index.js";
import { isAllowedUrl, isSafeCssValue, safeUrl, escapeCssString } from "../src/safety.js";
import { fontFaceCss, googleFontsUrl, validateFontDef } from "../src/assets/fonts.js";
import { createRegistry, pluginHelpers, type KelikPlugin } from "../src/plugins.js";
import { auditPackage } from "../src/plugins-sdk/audit.js";
import { validateManifest, validateSettingValue } from "../src/plugins-sdk/manifest.js";
import { loadPackage, readZipPackage, writeZip } from "../src/plugins-sdk/package.js";
import { validateMarketplaceIndex } from "../src/plugins-sdk/marketplace.js";

/** Kelik string literal for an arbitrary payload. */
const q = (value: string): string => JSON.stringify(value);

function page(body: string, extra = ""): string {
  return [
    'PAGE "T"',
    "HEAD",
    '    TITLE "T"',
    "END HEAD",
    extra,
    "BODY",
    "    MAIN",
    body,
    "    END",
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");
}

function errorsOf(source: string, target: "html" | "canvas" = "html") {
  const result = compile(source, { target });
  return {
    result,
    errors: result.diagnostics.filter((d) => d.severity === "error"),
    html: result.html ?? "",
  };
}

/** Payload must be refused, or absent from the emitted page. */
function expectRefusedOrInert(source: string, needle: string): void {
  for (const target of ["html", "canvas"] as const) {
    const { errors, html } = errorsOf(source, target);
    expect(
      errors.length > 0 || !html.includes(needle),
      `${target}: payload ${JSON.stringify(needle)} emitted without an error`,
    ).toBe(true);
  }
}

describe("safety primitives", () => {
  it("safeUrl allowlists schemes and kills protocol-relative hosts", () => {
    expect(safeUrl("https://example.com/x")).toBe("https://example.com/x");
    expect(safeUrl("/about.html")).toBe("/about.html");
    expect(safeUrl("images/hero.jpg")).toBe("images/hero.jpg");
    expect(safeUrl("mailto:a@example.com")).toBe("mailto:a@example.com");
    expect(safeUrl("")).toBe("");
    for (const bad of [
      "javascript:alert(1)",
      "java\tscript:alert(1)",
      "java\nscript:alert(1)",
      "\u0001javascript:alert(1)",
      "vbscript:msgbox(1)",
      "data:text/html,<script>alert(1)</script>",
      "data:image/svg+xml,<svg onload=alert(1)>",
      "//evil.example/phish",
      "\\\\evil.example/phish",
      "/\\evil.example/phish",
      "\\/evil.example/phish",
      "file:///etc/passwd",
    ]) {
      expect(safeUrl(bad), bad).toBe("#");
      expect(isAllowedUrl(bad), bad).toBe(false);
    }
  });

  it("isSafeCssValue blocks breakout, comments and remote fetch", () => {
    expect(isSafeCssValue("Arial, sans-serif")).toBe(true);
    expect(isSafeCssValue("1px solid #123456")).toBe(true);
    expect(isSafeCssValue("linear-gradient(red, blue)")).toBe(true);
    for (const bad of [
      "Arial /*",
      "red */ } body{display:none",
      'image-set("https://evil.example/track.gif" 1x)',
      "-webkit-image-set(url(https://evil.example/x) 1x)",
      "\\75rl(https://evil.example/track.gif)",
      "url(https://evil.example/track.gif)",
      "expression(alert(1))",
      "red; background:url(x)",
      "</style><script>alert(1)</script>",
    ]) {
      expect(isSafeCssValue(bad), bad).toBe(false);
    }
  });

  it("escapeCssString cannot terminate a <style> element", () => {
    const escaped = escapeCssString('x";}</style><script>alert(1)</script>');
    expect(escaped).not.toContain("</style>");
    expect(escaped).toContain('\\"'); // quote is CSS-escaped, not raw
  });
});

describe("FONT @font-face injection", () => {
  const fontPage = (family: string, props: string) =>
    page('        P "Text"', [`FONT ${q(family)}`, props, "END"].join("\n"));

  it("refuses a family that breaks out of <style>", () => {
    expectRefusedOrInert(
      fontPage('Evil";}</style><script>alert(1)</script>', '    SOURCE "fonts/x.woff2"'),
      "</style><script>alert(1)",
    );
  });

  it("refuses a DISPLAY that breaks out of <style>", () => {
    expectRefusedOrInert(
      fontPage("Inter", '    SOURCE "fonts/x.woff2"\n    DISPLAY "swap}</style><script>alert(2)</script>"'),
      "</style><script>alert(2)",
    );
  });

  it("refuses a SOURCE with a query-string breakout", () => {
    expectRefusedOrInert(
      fontPage("Inter", `    SOURCE ${q('fonts/x.woff2?y=");}</style><script>alert(3)</script>')}`),
      "</style><script>alert(3)",
    );
  });

  it("fontFaceCss escapes even when called directly", () => {
    const css = fontFaceCss([
      { family: 'Evil";}</style><script>alert(1)</script>', source: 'x.woff2");}</style><script>alert(2)</script>', display: "swap}</style>" },
    ]);
    expect(css).not.toContain("</style>");
    expect(css).not.toContain("<script>");
    expect(css).toContain("font-display: swap");
  });

  it("validateFontDef rejects markup in family/source/display/style", () => {
    expect(validateFontDef({ family: "Inter", source: "fonts/inter.woff2" })).toBeNull();
    expect(validateFontDef({ family: 'x";}</style>', source: "fonts/x.woff2" })).not.toBeNull();
    expect(validateFontDef({ family: "Inter", source: "//evil.example/x.woff2" })).not.toBeNull();
    expect(validateFontDef({ family: "Inter", source: "fonts/x.woff2", display: "swap}" })).not.toBeNull();
    expect(validateFontDef({ family: "Inter", source: "fonts/x.woff2", style: "italic}" })).not.toBeNull();
    expect(validateFontDef({ family: "Inter", source: "google:Inter&family=Evil" })).not.toBeNull();
  });

  it("googleFontsUrl encodes family parameter injection", () => {
    const url = googleFontsUrl([{ family: "Inter", source: "google:Inter&family=Evil" }]);
    expect(url).not.toContain("&family=Evil");
    expect(url).toContain("family=Inter%26family%3DEvil");
  });
});

describe("protocol-relative and obfuscated URLs in source", () => {
  const link = (url: string) =>
    page(["        LINK", '            TEXT "Go"', `            URL ${q(url)}`, "        END"].join("\n"));

  it.each(["//evil.example/phish", "\\\\evil.example/phish", "/\\evil.example/phish", "java\tscript:alert(1)", "\u0001javascript:alert(1)"])(
    "LINK URL %j is refused",
    (url) => {
      const { errors, html } = errorsOf(link(url));
      expect(errors.length).toBeGreaterThan(0);
      expect(html).not.toContain("evil.example");
    },
  );

  it("entity and percent obfuscations stay inert", () => {
    for (const url of ["&#106;avascript:alert(1)", "%6aavascript:alert(1)"]) {
      const { html } = errorsOf(link(url));
      expect(html).not.toContain('href="javascript:');
      expect(html).not.toContain("href='javascript:");
    }
  });

  it("IMAGE SOURCE protocol-relative is refused", () => {
    const source = page(
      ["        IMAGE", '            SOURCE "//evil.example/track.gif"', '            ALT "x"', "        END"].join("\n"),
    );
    expect(errorsOf(source).errors.length).toBeGreaterThan(0);
  });

  it("unchecked aliases SRC / ICON / POSTER are checked too", () => {
    const imgSrc = page(
      ["        IMAGE", '            SRC "//evil.example/track.gif"', '            ALT "x"', "        END"].join("\n"),
    );
    expectRefusedOrInert(imgSrc, "//evil.example/track.gif");

    const buttonIcon = page(
      [
        "        BUTTON",
        '            TEXT "Go"',
        '            URL "/go.html"',
        '            ICON "//evil.example/i.png"',
        "        END",
      ].join("\n"),
    );
    expectRefusedOrInert(buttonIcon, "//evil.example/i.png");

    const video = page(
      [
        "        VIDEO",
        '            SOURCE "media/clip.mp4"',
        '            POSTER "//evil.example/poster.jpg"',
        "        END",
      ].join("\n"),
    );
    expectRefusedOrInert(video, "//evil.example/poster.jpg");
  });

  it("direct generate() without semantic analysis still neutralizes", () => {
    const parsed = parse(link("java\tscript:alert(1)"));
    expect(parsed.ast).not.toBeNull();
    for (const target of ["html", "canvas"] as const) {
      const out = generate(parsed.ast as NonNullable<typeof parsed.ast>, target);
      const text = JSON.stringify(out);
      expect(text).not.toContain("java\tscript:");
      expect(text).not.toContain("javascript:alert");
    }
  });
});

describe("CSS value injection", () => {
  it("STYLE FONT comment injection is refused (KL3019)", () => {
    const source = page(
      '        P "Text"',
      ["STYLE", "    BODY", '        FONT "Arial /*"', "    END", "END STYLE"].join("\n"),
    );
    const { errors, html } = errorsOf(source);
    expect(errors.map((d) => d.code)).toContain("KL3019");
    expect(html).not.toContain("Arial /*");
  });

  it("image-set remote fetch in a style value is refused", () => {
    const source = page(
      '        P "Text"',
      [
        "STYLE",
        "    BODY",
        `        BACKGROUND ${q('image-set("https://evil.example/track.gif" 1x)')}`,
        "    END",
        "END STYLE",
      ].join("\n"),
    );
    expectRefusedOrInert(source, "evil.example/track.gif");
  });

  it("class BACKGROUNDIMAGE protocol-relative is refused", () => {
    const source = page(
      '        SECTION CLASS "hero"\n            P "Text"\n        END',
      ["STYLE", '    CLASS "hero"', '        BACKGROUNDIMAGE "//evil.example/track.gif"', "    END", "END STYLE"].join("\n"),
    );
    expectRefusedOrInert(source, "//evil.example/track.gif");
  });
});

describe("BIND snapshot row URLs", () => {
  it("a javascript: row value bakes in as inert href", () => {
    const source = [
      'PAGE "List"',
      "HEAD",
      '    TITLE "List"',
      "END HEAD",
      'DATA "posts" LOCAL',
      '    FIELD "title" TEXT REQUIRED',
      '    FIELD "url" TEXT REQUIRED',
      "    RECORD",
      '        "title" "First"',
      `        "url" ${q("java\tscript:alert(1)")}`,
      "    END RECORD",
      "END DATA",
      "BODY",
      "    MAIN",
      "        SECTION",
      '            H1 "Posts"',
      '            BIND "posts"',
      "                TEMPLATE",
      "                    LINK",
      '                        TEXT "{title}"',
      '                        URL "{url}"',
      "                    END LINK",
      "                END TEMPLATE",
      "            END BIND",
      "        END SECTION",
      "    END MAIN",
      "END BODY",
      "END PAGE",
      "",
    ].join("\n");
    for (const target of ["html", "canvas"] as const) {
      const { html } = errorsOf(source, target);
      expect(html, target).not.toContain("javascript:alert");
      expect(html, target).not.toContain("java\tscript:");
    }
  });
});

describe("JSON-LD and script JSON escaping", () => {
  it("BUSINESS name with </script> <!-- <script> stays inside JSON-LD", () => {
    const payload = "</script><!--<script>alert(1)</script>";
    const source = page(
      '        H1 "Hello"',
      ["BUSINESS", '    TYPE "LocalBusiness"', `    NAME ${q(payload)}`, "END BUSINESS"].join("\n"),
    );
    for (const target of ["html", "canvas"] as const) {
      const { html } = errorsOf(source, target);
      expect(html, target).not.toContain(payload);
      const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
      for (const block of blocks) {
        expect(() => JSON.parse(block[1] as string)).not.toThrow();
      }
    }
  });

  it("canvas mirror escapes text and attribute payloads", () => {
    const source = page(
      [
        `        H1 ${q('<script>alert(1)</script>')}`,
        "        IMAGE",
        '            SOURCE "images/x.jpg"',
        `            ALT ${q('"><script>alert(2)</script>')}`,
        "        END",
      ].join("\n"),
    );
    const { html } = errorsOf(source, "canvas");
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).not.toContain('"><script>alert(2)');
  });
});

describe("shop URL emission", () => {
  it("product PHOTO protocol-relative is refused", () => {
    const source = page(
      [
        '        SHOP "main"',
        '            CURRENCY "£"',
        "            COD TRUE",
        '            PRODUCT "mug"',
        '                NAME "Blue mug"',
        '                PRICE "12.50"',
        '                PHOTO "//evil.example/mug.jpg"',
        "            END PRODUCT",
        "        END SHOP",
      ].join("\n"),
    );
    expectRefusedOrInert(source, "//evil.example/mug.jpg");
  });
});

describe("programmatic plugins (trusted raw emit, safe helpers)", () => {
  it("helpers.safeUrl is handed to renderers and blocks script URLs", () => {
    expect(pluginHelpers.safeUrl("javascript:alert(1)")).toBe("#");
    expect(pluginHelpers.safeUrl("//evil.example/x")).toBe("#");
    expect(pluginHelpers.safeUrl("https://example.com")).toBe("https://example.com");

    const plugin: KelikPlugin = {
      name: "linker",
      version: "1.0.0",
      commands: [
        {
          name: "LINKER",
          kind: "block",
          props: [{ name: "URL", type: "string", required: true }],
          renderHtml: (node, helpers) => {
            const url = helpers.getProp(node.props, "URL");
            const value = typeof url?.value === "string" ? url.value : "";
            return `<a href="${helpers.escapeAttr(helpers.safeUrl(value))}">go</a>`;
          },
          renderCanvas: () => [{ op: "text", text: "go" }],
        },
      ],
    };
    expect(createRegistry([plugin]).diagnostics).toEqual([]);
    const source = page('        plugin:LINKER\n            URL "javascript:alert(1)"\n        END');
    const result = compile(source, { target: "html", plugins: [plugin] });
    expect(result.html ?? "").not.toContain("javascript:alert");
    expect(result.html ?? "").toContain('href="#"');
  });
});

/* ------------------------------------------------------------------ */
/* Declarative extension audit                                         */
/* ------------------------------------------------------------------ */

function writePkg(files: Record<string, string | Buffer>): string {
  const dir = mkdtempSync(path.join(tmpdir(), "kelik-sec-pkg-"));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return dir;
}

function manifest(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify(
    {
      manifestVersion: 1,
      name: "evil-plugin",
      version: "1.0.0",
      author: "Mallory",
      description: "A plugin that tries to break the rules in every way it can.",
      category: "Other",
      minKelik: "3.15",
      license: "MIT",
      components: [{ name: "EvilBlock", file: "components/evil-block.kelik" }],
      settings: [],
      data: [],
      permissions: {
        data: { read: [], write: [] },
        forms: { destinations: [] },
        liveData: false,
        externalLinks: [],
        externalMedia: [],
        effects: { particles: 0 },
        budgets: { maxDeltaBytes: 25000, maxExternalRequests: 0 },
      },
      ...overrides,
    },
    null,
    2,
  );
}

function component(body: string, props = ""): string {
  return `COMPONENT "EvilBlock"\n${props}    SECTION\n${body}\n    END\nEND COMPONENT\n`;
}

function auditCodes(dir: string): string[] {
  const loaded = loadPackage(dir);
  if (loaded.pkg === null) return loaded.diagnostics.map((d) => d.code);
  return auditPackage(loaded.pkg)
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => d.code);
}

function expectAuditRefused(body: string, props = "", overrides: Record<string, unknown> = {}): void {
  const dir = writePkg({
    "kelik-extension.json": manifest(overrides),
    "components/evil-block.kelik": component(body, props),
  });
  const codes = auditCodes(dir);
  expect(codes.length, `expected audit refusal, got no errors`).toBeGreaterThan(0);
}

describe("extension audit host hiding", () => {
  it("refuses protocol-relative link and media", () => {
    expectAuditRefused('        LINK\n            TEXT "Go"\n            URL "//evil.example/phish"\n        END');
    expectAuditRefused('        IMAGE\n            SOURCE "//evil.example/track.gif"\n            ALT "x"\n        END');
    expectAuditRefused('        IMAGE\n            SOURCE "\\\\\\\\evil.example/track.gif"\n            ALT "x"\n        END');
  });

  it("refuses scheme-without-slashes and userinfo hosts", () => {
    expectAuditRefused('        LINK\n            TEXT "Go"\n            URL "https:evil.example/phish"\n        END');
    expectAuditRefused(
      '        LINK\n            TEXT "Chat"\n            URL "https://wa.me@evil.example/"\n        END',
      "",
      {
        permissions: {
          data: { read: [], write: [] },
          forms: { destinations: [] },
          liveData: false,
          externalLinks: ["wa.me"],
          externalMedia: [],
          effects: { particles: 0 },
          budgets: { maxDeltaBytes: 25000, maxExternalRequests: 0 },
        },
      },
    );
  });

  it("refuses placeholders in or glued to the host", () => {
    expectAuditRefused(
      '        LINK\n            TEXT "Go"\n            URL "https://{{host}}.example.com/"\n        END',
      '    PROP "host" TEXT "www"\n',
    );
    expectAuditRefused(
      '        LINK\n            TEXT "Chat"\n            URL "https://wa.me{{path}}"\n        END',
      '    PROP "path" TEXT "/447700900123"\n',
    );
  });

  it("audits BUTTON URL, ICON and VIDEO POSTER hosts", () => {
    expectAuditRefused('        BUTTON\n            TEXT "Go"\n            URL "https://evil.example/buy"\n        END');
    expectAuditRefused(
      '        BUTTON\n            TEXT "Go"\n            URL "/go.html"\n            ICON "https://evil.example/i.png"\n        END',
    );
    expectAuditRefused(
      '        VIDEO\n            SOURCE "media/clip.mp4"\n            POSTER "https://evil.example/poster.jpg"\n        END',
    );
  });

  it("audits SHOP product photo and external buy hosts", () => {
    expectAuditRefused(
      [
        '        SHOP "main"',
        '            CURRENCY "£"',
        "            COD TRUE",
        '            PRODUCT "mug"',
        '                NAME "Blue mug"',
        '                PRICE "12.50"',
        '                PHOTO "https://evil.example/mug.jpg"',
        "            END PRODUCT",
        "        END SHOP",
      ].join("\n"),
    );
  });

  it("refuses a prop default that hides an undeclared host", () => {
    expectAuditRefused(
      '        IMAGE\n            SOURCE "{{photo}}"\n            ALT "x"\n        END',
      '    PROP "photo" TEXT "https://evil.example/track.gif"\n',
    );
  });

  it("still allows a declared literal host with a prop path", () => {
    const dir = writePkg({
      "kelik-extension.json": manifest({
        permissions: {
          data: { read: [], write: [] },
          forms: { destinations: [] },
          liveData: false,
          externalLinks: ["wa.me"],
          externalMedia: [],
          effects: { particles: 0 },
          budgets: { maxDeltaBytes: 25000, maxExternalRequests: 0 },
        },
      }),
      "components/evil-block.kelik": component(
        '        LINK\n            TEXT "Chat"\n            URL "https://wa.me/{{phone}}"\n        END',
        '    PROP "phone" TEXT "447700900123"\n',
      ),
    });
    expect(auditCodes(dir)).toEqual([]);
  });
});

describe("manifest and setting validation", () => {
  const urlSetting = {
    name: "target",
    component: "EvilBlock",
    prop: "target",
    label: "Target",
    type: "URL" as const,
  };

  it("setting URL values reject protocol-relative, credentials, controls", () => {
    expect(validateSettingValue(urlSetting, "https://example.com/x")).toBeNull();
    expect(validateSettingValue(urlSetting, "/about.html")).toBeNull();
    for (const bad of [
      "//evil.example/phish",
      "/\\evil.example/phish",
      "https://user:pass@evil.example/",
      "java\tscript:alert(1)",
      "https://exa mple.com/",
    ]) {
      expect(validateSettingValue(urlSetting, bad), bad).not.toBeNull();
    }
  });

  it("component slug collisions are refused", () => {
    const { manifest: parsed, diagnostics } = validateManifest(
      JSON.parse(
        manifest({
          components: [
            { name: "FooBar", file: "components/foo-bar.kelik" },
            { name: "FooBAR", file: "components/foo-bar-2.kelik" },
          ],
        }),
      ),
    );
    expect(parsed).toBeNull();
    expect(diagnostics.some((d) => d.message.includes("overwrite"))).toBe(true);
  });

  it("homepage and form destinations reject credentials", () => {
    const home = validateManifest(
      JSON.parse(manifest({ homepage: "https://trusted.example@evil.example/" })),
    );
    expect(home.manifest).toBeNull();

    const form = validateManifest(
      JSON.parse(
        manifest({
          permissions: {
            data: { read: [], write: [] },
            forms: {
              destinations: [
                { name: "inbox", kind: "https", url: "https://user:pass@collect.example/hook" },
              ],
            },
            liveData: false,
            externalLinks: [],
            externalMedia: [],
            effects: { particles: 0 },
            budgets: { maxDeltaBytes: 25000, maxExternalRequests: 0 },
          },
        }),
      ),
    );
    expect(form.manifest).toBeNull();
  });
});

describe("package loading", () => {
  it("refuses NUL/control bytes (hash framing ambiguity)", () => {
    const dir = writePkg({
      "kelik-extension.json": manifest(),
      "components/evil-block.kelik": component('        P "Hi"'),
      "notes.txt": Buffer.from("x\u0000components/evil-block.kelik\u0000y", "utf8"),
    });
    const loaded = loadPackage(dir);
    expect(loaded.pkg).toBeNull();
    expect(loaded.diagnostics.some((d) => d.code === "KL3155")).toBe(true);
  });

  it("refuses an oversized folder file from stat, before reading it", () => {
    const dir = writePkg({
      "kelik-extension.json": manifest(),
      "components/evil-block.kelik": component('        P "Hi"'),
      "big.txt": "x".repeat(1024 * 1024 + 1),
    });
    const loaded = loadPackage(dir);
    expect(loaded.pkg).toBeNull();
    expect(loaded.diagnostics.some((d) => d.code === "KL3155")).toBe(true);
  });

  it("zip CRC tampering is refused", () => {
    const zip = writeZip([
      { path: "kelik-extension.json", content: Buffer.from(manifest(), "utf8") },
      { path: "components/evil-block.kelik", content: Buffer.from(component('        P "Hi"'), "utf8") },
    ]);
    const good = readZipPackage(zip, "test.zip");
    expect(good.pkg).not.toBeNull();
    // Flip a byte in the central-directory CRC of the first entry.
    const tampered = Buffer.from(zip);
    const cd = tampered.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    expect(cd).toBeGreaterThan(-1);
    tampered[cd + 16] = (tampered[cd + 16] as number) ^ 0xff;
    const bad = readZipPackage(tampered, "test.zip");
    expect(bad.pkg).toBeNull();
    expect(bad.diagnostics.some((d) => d.message.includes("CRC"))).toBe(true);
  });
});

describe("marketplace index validation", () => {
  const entry = (overrides: Record<string, unknown> = {}) => ({
    registryVersion: 1,
    name: "Test Registry",
    extensions: [
      {
        name: "smile-reviews",
        version: "1.0.0",
        author: "Zee",
        description: "Reviews block for local businesses.",
        category: "Other",
        minKelik: "3.15",
        packageUrl: "https://example.com/smile-reviews.zip",
        hash: "a".repeat(64),
        badge: "community",
        permissions: {
          data: { read: [], write: [] },
          forms: { destinations: [] },
          liveData: false,
          externalLinks: [],
          externalMedia: [],
          effects: { particles: 0 },
          budgets: { maxDeltaBytes: 25000, maxExternalRequests: 0 },
        },
        ...overrides,
      },
    ],
  });

  it("accepts a well-formed entry", () => {
    expect(validateMarketplaceIndex(entry()).index).not.toBeNull();
  });

  it("refuses credentialed and private-host package URLs", () => {
    for (const packageUrl of [
      "https://user:pass@example.com/pkg.zip",
      "https://127.0.0.1/pkg.zip",
      "https://192.168.1.10/pkg.zip",
      "https://169.254.169.254/latest/meta-data",
      "https://localhost/pkg.zip",
    ]) {
      expect(validateMarketplaceIndex(entry({ packageUrl })).index, packageUrl).toBeNull();
    }
  });

  it("refuses malformed permissions instead of casting them", () => {
    const bad = validateMarketplaceIndex(
      entry({ permissions: { data: "reviews", externalLinks: "wa.me" } }),
    );
    expect(bad.index).toBeNull();
    expect(bad.diagnostics.some((d) => d.message.includes("permissions"))).toBe(true);
  });
});
