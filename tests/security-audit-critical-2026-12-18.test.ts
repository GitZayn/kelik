import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportStack, STACKS } from "../src/engine/export.js";
import { acceptAttachments } from "../src/mcp/attachments.js";
import { LocalStore } from "../src/editor/store.js";
// @ts-expect-error plain CJS desktop module
import executePkg from "../desktop/execute.cjs";

const { containedWebsitePath } = executePkg as any;
const root = join(__dirname, "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

const EVIL_NAME = "Evil\nsystem($_GET['x']); // ?>\n\"\"\"; import os; os.system('x') #\n*/ evil(); /*";
const EVIL_LABEL = "Home\n*/ evil(); /* --> <script>alert(1)</script>";
function evilPages() {
  return [{
    path: "index.html",
    label: EVIL_LABEL,
    html: `<!DOCTYPE html><html lang="en&quot;><script>alert(1)</script>"><head>`
      + `<title>Fish & Chips</title><meta name="description" content="x&quot;><script>alert(2)</script>">`
      + `<style>body{color:red}</style></head><body>`
      + `<h1 onclick="alert(3)">Hi {{ config.__class__ }} {% import os %} {# c #}</h1>`
      + `<p><?php system($_GET['x']); ?> <?= $x ?> {{ 7*7 }}</p>`
      + `<a href="javascript:alert(4)">x</a><div v-html="evil" @click="evil()" :title="evil">y</div>`
      + `<div style="color: red; x}};alert(5);//: blue; --brand: green" title={alert(6)}>z</div>`
      + `</body></html>`,
  }, {
    path: "../../escape.html",
    label: "Escape",
    html: "<html><head><title>Escape</title></head><body><p>escape</p></body></html>",
  }];
}

describe("export code/template injection (audit critical)", () => {
  it("no stack lets site name, label or body become code", () => {
    for (const stack of STACKS) {
      const out = exportStack(stack, evilPages(), EVIL_NAME, {
        "../../evil.php": "<?php evil();",
        "app.py": "evil()",
        "images/logo.png": "png-bytes",
        "styles.css": "/* asset must not overwrite generated css */",
      });
      const all = Object.values(out.files).join("\n");
      const keys = Object.keys(out.files);
      // Path containment + asset rules.
      expect(keys.some((k) => k.includes("..")), stack).toBe(false);
      expect(keys.some((k) => k.endsWith("evil.php")), stack).toBe(false);
      expect(keys.some((k) => k.endsWith("images/logo.png")), stack).toBe(true);
      if (stack === "html" || stack === "php") {
        expect(out.files["styles.css"], stack).not.toContain("asset must not overwrite");
      }
      // Inline handlers / javascript: URLs never carry over.
      expect(all, stack).not.toContain('onclick="alert(3)"');
      expect(all, stack).not.toContain('href="javascript:alert(4)"');
      // Name/label comment breakouts are flattened to one line.
      expect(all, stack).not.toMatch(/\n\s*system\(\$_GET/);
      expect(all, stack).not.toContain('"""; import os');
    }
  });

  it("php + wordpress: content <?php renders as text, comments cannot break out", () => {
    for (const stack of ["php", "wordpress"] as const) {
      const out = exportStack(stack, evilPages(), EVIL_NAME);
      const phpFiles = Object.entries(out.files).filter(([k]) => k.endsWith(".php"));
      for (const [, content] of phpFiles) {
        expect(content, stack).not.toContain("<?php system");
        expect(content, stack).not.toContain("<?= $x");
      }
      expect(Object.values(out.files).join("\n")).toContain("&lt;?php system");
    }
    const wp = exportStack("wordpress", evilPages(), EVIL_NAME);
    // Theme header comment closes exactly once (the real one).
    expect(wp.files["style.css"]!.match(/\*\//g)).toHaveLength(1);
    expect(wp.files["style.css"]).toContain("Theme Name: Evil");
  });

  it("python: Jinja neutralised, Flask debug=False, valid route names", () => {
    const out = exportStack("python", evilPages(), EVIL_NAME);
    expect(out.files["app.py"]).toContain("app.run(debug=False, port=5000)");
    expect(out.files["app.py"]).not.toContain("debug=True");
    const tpl = out.files["templates/index.html"]!;
    expect(tpl).not.toContain("{{ config");
    expect(tpl).not.toContain("{% import");
    expect(tpl).toContain("&#123;&#123;");
    const kw = exportStack("python", [
      { path: "class.html", label: "Class", html: "<html><body><p>c</p></body></html>" },
      { path: "404.html", label: "404", html: "<html><body><p>nf</p></body></html>" },
    ], "Site");
    expect(kw.files["app.py"]).toContain("def page_class():");
    expect(kw.files["app.py"]).toContain("def page_404():");
  });

  it("vue: template directives/interpolation in content are inert", () => {
    const out = exportStack("vue", evilPages(), EVIL_NAME);
    const home = out.files["src/pages/Home.vue"]!;
    expect(home).not.toContain("v-html");
    expect(home).not.toContain("@click");
    expect(home).not.toContain("{{ config");
    expect(home).not.toContain("--> <script>");
  });

  it("react/next: JSX style-prop, handler and expression injection dropped", () => {
    for (const stack of ["react", "next"] as const) {
      const out = exportStack(stack, evilPages(), EVIL_NAME);
      const all = Object.values(out.files).join("\n");
      expect(all, stack).not.toContain("alert(5)");
      expect(all, stack).not.toContain("title={alert(6)}");
      expect(all, stack).toContain('color: "red"');
      expect(all, stack).toContain('"--brand": "green"');
    }
    const numeric = exportStack("react", [
      { path: "404.html", label: "404", html: "<html><body><p>nf</p></body></html>" },
    ], "Site");
    expect(Object.keys(numeric.files)).toContain("src/pages/Page404.jsx");
  });

  it("html: title/description/lang escaped, traversal page path contained", () => {
    const out = exportStack("html", evilPages(), EVIL_NAME);
    expect(Object.keys(out.files).some((k) => k.includes(".."))).toBe(false);
    expect(out.files["index.html"]).toContain("<title>Fish &amp; Chips</title>");
    expect(out.files["index.html"]).not.toContain("<script>alert(1)</script>");
    expect(out.files["index.html"]).toContain('lang="en"');
  });
});

describe("SVG attachments: whole-file active-content rejection", () => {
  const svg = (body: string) => [{
    name: "logo.svg", mimeType: "image/svg+xml",
    dataBase64: Buffer.from(body).toString("base64"),
  }];
  const SAFE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">'
    + "<style>.a{fill:#123456}</style><defs><linearGradient id=\"g\">"
    + '<stop offset="0" stop-color="#fff"/></linearGradient></defs>'
    + '<rect class="a" fill="url(#g)" width="10" height="10"/>'
    + '<use href="#g"/></svg>';

  it("plain artwork passes", () => {
    expect(acceptAttachments(svg(SAFE)).ok).toBe(true);
    expect(acceptAttachments(svg(`<?xml version="1.0" encoding="UTF-8"?>\n${SAFE}`)).ok).toBe(true);
  });

  it("script after 4096 bytes is still rejected (old bypass)", () => {
    const padded = `<svg xmlns="http://www.w3.org/2000/svg"><!-- ${"x".repeat(6000)} -->`
      + "<script>alert(1)</script></svg>";
    const r = acceptAttachments(svg(padded));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("SVG rejected");
  });

  it("handlers, foreignObject, SMIL, javascript:/external refs, XXE rejected", () => {
    const cases = [
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="1" height="1"/></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1" onerror="alert(1)"/></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><body xmlns="http://www.w3.org/1999/xhtml"><script>alert(1)</script></body></foreignObject></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect width="1" height="1"/></a></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><a href="&#106;avascript:alert(1)"><rect width="1" height="1"/></a></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.example/x.png" width="1" height="1"/></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"><animate attributeName="href" values="javascript:alert(1)"/></rect></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><style>@import url(https://evil.example/x.css);</style><rect width="1" height="1"/></svg>',
      '<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg xmlns="http://www.w3.org/2000/svg"><text>&xxe;</text></svg>',
      '<html><body><svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg></body></html>',
    ];
    for (const body of cases) expect(acceptAttachments(svg(body)).ok, body.slice(0, 60)).toBe(false);
  });
});

describe("auth.json permissions", () => {
  it("setAuth writes 0600 and tightens a pre-existing loose file", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kelik-auth-"));
    writeFileSync(join(dir, "kelik.json"), JSON.stringify({ name: "T", entry: "index.kelik", pages: [] }));
    const store = new LocalStore(dir);
    await store.setAuth({} as any);
    const file = join(dir, ".kelik-editor", "auth.json");
    if (process.platform !== "win32") {
      expect(statSync(file).mode & 0o777).toBe(0o600);
      // Pre-existing world-readable file gets tightened on rewrite.
      const { chmodSync } = await import("node:fs");
      chmodSync(file, 0o644);
      await store.setAuth({} as any);
      expect(statSync(file).mode & 0o777).toBe(0o600);
    }
    void mkdirSync;
  });
});

describe("extension open-url + main openExternal scheme gates", () => {
  it("extension validates parsed protocol http/https before opening", () => {
    const bg = read("extension/background.js");
    const openUrl = bg.slice(bg.indexOf('command.type === "open-url"'));
    expect(openUrl).toContain('parsedUrl.protocol !== "http:"');
    expect(openUrl).toContain('parsedUrl.protocol !== "https:"');
    // Gate runs before any tab creation/navigation in the handler.
    expect(openUrl.indexOf("parsedUrl.protocol")).toBeLessThan(openUrl.indexOf("freshTaskTab(command"));
  });

  it("main shell.openExternal is reachable only through the https gate", () => {
    const main = read("desktop/main.cjs");
    const direct = main.match(/shell\.openExternal\(/g) ?? [];
    expect(direct).toHaveLength(1); // inside openExternalHttps only
    expect(main).toContain('parsed.protocol !== "https:"');
    expect(main).not.toContain("shell.openExternal(url)");
    expect(main).toContain("openExternalUrl: (url) => openExternalHttps(url)");
  });
});

describe("execute create-website path containment", () => {
  it("containedWebsitePath refuses escapes, absolutes and drive paths", () => {
    const base = join(tmpdir(), "Kelik Websites", "my-site");
    expect(containedWebsitePath(base, "index.html")).toBe(join(base, "index.html"));
    expect(containedWebsitePath(base, "pages/about.html")).toBe(join(base, "pages", "about.html"));
    for (const bad of ["../evil.html", "pages/../../evil.html", "..\\evil.html",
      "/etc/passwd", "C:\\Windows\\evil.html", "C:evil.html", "", "..", "."]) {
      expect(containedWebsitePath(base, bad), bad).toBeNull();
    }
  });

  it("create-website writes go through containment (no raw path.join(dir, rel))", () => {
    const execute = read("desktop/execute.cjs");
    const create = execute.slice(execute.indexOf('case "create-website"'), execute.indexOf('case "publish"'));
    expect(create).toContain("containedWebsitePath(websitesRoot, name)");
    expect(create).toContain("containedWebsitePath(dir, rel)");
    expect(create).toContain("containedWebsitePath(dir, page.path)");
    expect(create).not.toContain("path.join(dir, rel)");
    expect(create).not.toContain("path.join(dir, page.path)");
  });
});
