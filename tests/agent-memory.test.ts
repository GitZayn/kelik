/**
 * Agent memory layer tests: project indexing (symbols, imports,
 * resolved dependencies, architecture), serializable long-term memory,
 * budgeted context packs, checkpoints/rollback via safeEdit, and
 * generated documentation.
 */

import { describe, expect, it } from "vitest";

import {
  checkpoint,
  contextPack,
  createProjectMemory,
  diffCheckpoints,
  extractImports,
  extractSymbols,
  generateDocs,
  indexProject,
  rememberDecision,
  restoreCheckpoint,
  safeEdit,
  updateProjectMemory,
} from "../src/agent/memory.js";
import { hashText } from "../src/agent/types.js";
import type { AgentFiles } from "../src/agent/types.js";

function sampleProject(): AgentFiles {
  return {
    "index.kelik": [
      'PAGE "Home"',
      'INCLUDE "partials/header.kelik"',
      'USE "PriceCard"',
      'SECTION "Hero"',
      'FORM "Contact"',
      "END PAGE",
      "",
    ].join("\n"),
    "partials/header.kelik": 'COMPONENT "Header"\nSECTION "Nav"\n',
    "components/price-card.kelik": 'COMPONENT "PriceCard"\n',
    "about.html": [
      "<!doctype html>",
      "<html><head><title>About Us</title>",
      '<link rel="stylesheet" href="css/site.css">',
      '<script src="js/app.js"></script></head>',
      "<body><h1>About the team</h1><h2>Our story</h2>",
      '<form id="newsletter" action="subscribe.php"></form>',
      '<a href="index.kelik">Home</a> <a href="https://example.com">External</a>',
      '<a href="#top">Top</a> <a href="mailto:hi@example.com">Mail</a>',
      "</body></html>",
      "",
    ].join("\n"),
    "css/site.css": [
      '@import "reset.css";',
      ".hero-banner { background: url(../img/hero.png); padding: 1.5rem; }",
      ".card .card-title { color: red; }",
      "",
    ].join("\n"),
    "css/reset.css": "* { margin: 0; }\n",
    "js/app.js": [
      'import { loginUser } from "./auth.js";',
      'import "./polyfill";',
      'const helper = require("./util.js");',
      "export function startApp() { return loginUser(helper); }",
      "export class AppShell {}",
      "const config = { debug: true };",
      "",
    ].join("\n"),
    "js/auth.ts": [
      "export async function loginUser(name: string) { return name; }",
      "export interface Session { user: string }",
      "export const SESSION_KEY = 'session';",
      "",
    ].join("\n"),
    "js/util.js": "export const shout = (s) => s.toUpperCase();\n",
    "js/polyfill.js": "// polyfill\n",
    "subscribe.php": [
      "<?php",
      "require_once __DIR__ . '/lib/mailer.php';",
      "include 'lib/config.php';",
      "function handleSubscribe() {}",
      "class Subscriber {}",
      "",
    ].join("\n"),
    "lib/mailer.php": "<?php\nfunction sendMail() {}\n",
    "lib/config.php": "<?php\nconst APP_NAME = 'Demo';\n",
    "data/prices.json": JSON.stringify({ starter: 250, standard: 450 }),
    "README.md": "# Demo Project\n\n## Getting started\n",
  };
}

describe("indexProject", () => {
  it("indexes per-file metadata sorted by path", () => {
    const files = sampleProject();
    const index = indexProject(files);
    const paths = index.files.map((f) => f.path);
    expect(paths).toEqual([...paths].sort());
    expect(paths).toHaveLength(Object.keys(files).length);

    const home = index.files.find((f) => f.path === "index.kelik");
    expect(home).toBeDefined();
    expect(home?.language).toBe("kelik");
    expect(home?.hash).toBe(hashText(files["index.kelik"]));
    expect(home?.bytes).toBe(new TextEncoder().encode(files["index.kelik"]).length);
    expect(home?.lines).toBe(6);
  });

  it("counts lines and bytes for empty and unicode content", () => {
    const index = indexProject({ "empty.txt": "", "uni.txt": "héllo\nwörld" });
    const empty = index.files.find((f) => f.path === "empty.txt");
    const uni = index.files.find((f) => f.path === "uni.txt");
    expect(empty?.lines).toBe(0);
    expect(empty?.bytes).toBe(0);
    expect(uni?.lines).toBe(2);
    expect(uni?.bytes).toBeGreaterThan("héllo\nwörld".length);
  });

  it("extracts kelik PAGE/COMPONENT/SECTION/FORM symbols", () => {
    const index = indexProject(sampleProject());
    const home = index.files.find((f) => f.path === "index.kelik");
    expect(home?.symbols).toContain("PAGE:Home");
    expect(home?.symbols).toContain("SECTION:Hero");
    expect(home?.symbols).toContain("FORM:Contact");
    const header = index.files.find((f) => f.path === "partials/header.kelik");
    expect(header?.symbols).toContain("COMPONENT:Header");
  });

  it("extracts JS/TS function, class, const, type and export symbols", () => {
    const index = indexProject(sampleProject());
    const app = index.files.find((f) => f.path === "js/app.js");
    expect(app?.symbols).toContain("function:startApp");
    expect(app?.symbols).toContain("class:AppShell");
    expect(app?.symbols).toContain("const:config");
    const auth = index.files.find((f) => f.path === "js/auth.ts");
    expect(auth?.symbols).toContain("function:loginUser");
    expect(auth?.symbols).toContain("type:Session");
    expect(auth?.symbols).toContain("const:SESSION_KEY");
    expect(extractSymbols("x.js", "export { a, b as c };\n")).toEqual(
      expect.arrayContaining(["export:a", "export:c"]),
    );
  });

  it("extracts PHP, HTML, CSS, JSON and Markdown symbols", () => {
    const index = indexProject(sampleProject());
    const byPath = new Map(index.files.map((f) => [f.path, f]));
    expect(byPath.get("subscribe.php")?.symbols).toContain("function:handleSubscribe");
    expect(byPath.get("subscribe.php")?.symbols).toContain("class:Subscriber");
    expect(byPath.get("lib/config.php")?.symbols).toContain("const:APP_NAME");
    expect(byPath.get("about.html")?.symbols).toContain("form:newsletter");
    expect(byPath.get("about.html")?.symbols).toContain("heading:About the team");
    expect(byPath.get("about.html")?.symbols).toContain("title:About Us");
    expect(byPath.get("css/site.css")?.symbols).toContain("class:hero-banner");
    expect(byPath.get("css/site.css")?.symbols).toContain("class:card-title");
    // url(../img/hero.png) and 1.5rem must not become class selectors.
    expect(byPath.get("css/site.css")?.symbols).not.toContain("class:png");
    expect(byPath.get("data/prices.json")?.symbols).toContain("key:starter");
    expect(byPath.get("README.md")?.symbols).toContain("heading:Demo Project");
    expect(extractSymbols("db.sql", "CREATE TABLE users (id INT);")).toContain("table:users");
    expect(extractSymbols("bad.json", "{nope")).toEqual([]);
  });

  it("caps symbol and import lists", () => {
    const manyClasses = Array.from({ length: 80 }, (_, i) => `.cls-${i} { color: red; }`).join("\n");
    expect(extractSymbols("big.css", manyClasses)).toHaveLength(50);
    const manyImports = Array.from({ length: 80 }, (_, i) => `import "./m${i}.js";`).join("\n");
    expect(extractImports("big.js", manyImports)).toHaveLength(50);
  });

  it("records raw imports per file, dropping anchors and mailto links", () => {
    const index = indexProject(sampleProject());
    const about = index.files.find((f) => f.path === "about.html");
    expect(about?.imports).toContain("css/site.css");
    expect(about?.imports).toContain("js/app.js");
    expect(about?.imports).toContain("https://example.com");
    expect(about?.imports).not.toContain("#top");
    expect(about?.imports).not.toContain("mailto:hi@example.com");
    const home = index.files.find((f) => f.path === "index.kelik");
    expect(home?.imports).toEqual(
      expect.arrayContaining(["partials/header.kelik", "PriceCard"]),
    );
  });

  it("resolves relative dependencies across kelik, html, css, js/ts and php", () => {
    const index = indexProject(sampleProject());
    const edges = index.dependencies.map((e) => `${e.from} -> ${e.to} (${e.kind})`);
    expect(edges).toContain("index.kelik -> partials/header.kelik (include)");
    expect(edges).toContain("index.kelik -> components/price-card.kelik (use)");
    expect(edges).toContain("about.html -> css/site.css (stylesheet)");
    expect(edges).toContain("about.html -> js/app.js (script)");
    expect(edges).toContain("about.html -> subscribe.php (link)");
    expect(edges).toContain("about.html -> index.kelik (link)");
    expect(edges).toContain("css/site.css -> css/reset.css (import)");
    // ESM "./auth.js" resolves to the authored auth.ts; extensionless too.
    expect(edges).toContain("js/app.js -> js/auth.ts (import)");
    expect(edges).toContain("js/app.js -> js/polyfill.js (import)");
    expect(edges).toContain("js/app.js -> js/util.js (require)");
    expect(edges).toContain("subscribe.php -> lib/mailer.php (require)");
    expect(edges).toContain("subscribe.php -> lib/config.php (include)");
    // External URLs never become edges.
    expect(index.dependencies.some((e) => e.to.includes("example.com"))).toBe(false);
  });

  it("resolves ../, root-relative, query strings and directory index files", () => {
    const index = indexProject({
      "pages/deep/page.html":
        '<link rel="stylesheet" href="../../css/site.css?v=2"><a href="/about">About</a><a href="../../docs/">Docs</a>',
      "css/site.css": ".x { color: red; }",
      "about.html": "<h1>About</h1>",
      "docs/index.html": "<h1>Docs</h1>",
    });
    const targets = index.dependencies.map((e) => e.to);
    expect(targets).toContain("css/site.css");
    expect(targets).toContain("about.html");
    expect(targets).toContain("docs/index.html");
  });

  it("ignores bare package imports and missing files", () => {
    const index = indexProject({
      "main.ts": 'import React from "react";\nimport { x } from "./missing.js";\n',
    });
    expect(index.dependencies).toEqual([]);
    expect(index.files[0]?.imports).toEqual(["react", "./missing.js"]);
  });

  it("classifies architecture buckets and entry points", () => {
    const index = indexProject(sampleProject());
    const arch = index.architecture;
    expect(arch.pages).toContain("index.kelik");
    expect(arch.pages).toContain("about.html");
    expect(arch.pages).toContain("subscribe.php");
    expect(arch.pages).not.toContain("lib/mailer.php");
    expect(arch.components).toContain("partials/header.kelik");
    expect(arch.components).toContain("components/price-card.kelik");
    expect(arch.styles).toEqual(["css/reset.css", "css/site.css"]);
    expect(arch.scripts).toContain("js/app.js");
    expect(arch.scripts).toContain("js/auth.ts");
    expect(arch.data).toContain("data/prices.json");
    expect(arch.entryPoints).toContain("index.kelik");
    expect(arch.entryPoints).not.toContain("partials/header.kelik");
  });

  it("treats main/app/index scripts as entry points", () => {
    const index = indexProject({
      "src/main.ts": 'import "./util.js";\n',
      "src/util.ts": "export const u = 1;\n",
    });
    expect(index.architecture.entryPoints).toContain("src/main.ts");
  });

  it("computes totals and a summary string", () => {
    const files = sampleProject();
    const index = indexProject(files);
    expect(index.totals.files).toBe(Object.keys(files).length);
    expect(index.totals.dependencies).toBe(index.dependencies.length);
    expect(index.totals.bytes).toBe(
      index.files.reduce((sum, f) => sum + f.bytes, 0),
    );
    expect(index.totals.languages.kelik).toBe(3);
    expect(index.totals.languages.php).toBe(3);
    expect(index.summary).toContain(`${index.totals.files} files`);
    expect(index.summary).toContain("dependencies");
  });

  it("handles an empty project and does not mutate its input", () => {
    const files = sampleProject();
    const snapshot = { ...files };
    indexProject(files);
    expect(files).toEqual(snapshot);

    const empty = indexProject({});
    expect(empty.files).toEqual([]);
    expect(empty.dependencies).toEqual([]);
    expect(empty.totals.files).toBe(0);
    expect(empty.summary).toContain("0 files");
  });
});

describe("project memory", () => {
  it("creates serializable memory with hashes, summary, notes, no decisions", () => {
    const files = sampleProject();
    const memory = createProjectMemory(files, ["Uses Kelik pages", "  ", ""]);
    expect(memory.version).toBe(1);
    expect(memory.createdFrom["index.kelik"]).toBe(hashText(files["index.kelik"]));
    expect(Object.keys(memory.createdFrom)).toHaveLength(Object.keys(files).length);
    expect(memory.summary).toContain("files");
    expect(memory.notes).toEqual(["Uses Kelik pages"]);
    expect(memory.decisions).toEqual([]);
    expect(memory.architecture.pages).toContain("index.kelik");
    // Fully JSON-serializable round-trip.
    expect(JSON.parse(JSON.stringify(memory))).toEqual(memory);
  });

  it("accepts a single note string or no notes", () => {
    expect(createProjectMemory({}, "one note").notes).toEqual(["one note"]);
    expect(createProjectMemory({}).notes).toEqual([]);
  });

  it("updateProjectMemory reports added/changed/removed and preserves notes+decisions", () => {
    const files = sampleProject();
    let memory = createProjectMemory(files, "keep me");
    memory = rememberDecision(memory, "Prices live in data/prices.json");

    const next: AgentFiles = { ...files };
    next["index.kelik"] = 'PAGE "Home v2"\n';
    next["new-page.kelik"] = 'PAGE "New"\n';
    delete next["README.md"];

    const update = updateProjectMemory(memory, next);
    expect(update.added).toEqual(["new-page.kelik"]);
    expect(update.changed).toEqual(["index.kelik"]);
    expect(update.removed).toEqual(["README.md"]);
    expect(update.memory.notes).toEqual(["keep me"]);
    expect(update.memory.decisions).toEqual([
      { text: "Prices live in data/prices.json" },
    ]);
    expect(update.memory.createdFrom["index.kelik"]).toBe(hashText(next["index.kelik"]));
    expect(update.memory.createdFrom["README.md"]).toBeUndefined();
    // Original memory untouched.
    expect(memory.createdFrom["README.md"]).toBeDefined();
    expect(memory.createdFrom["index.kelik"]).toBe(hashText(files["index.kelik"]));
  });

  it("updateProjectMemory with no changes reports empty diffs", () => {
    const files = sampleProject();
    const update = updateProjectMemory(createProjectMemory(files), { ...files });
    expect(update.added).toEqual([]);
    expect(update.changed).toEqual([]);
    expect(update.removed).toEqual([]);
  });

  it("rememberDecision appends without mutating and rejects empty text", () => {
    const memory = createProjectMemory(sampleProject());
    const withOne = rememberDecision(memory, "  Use PriceCard everywhere  ");
    const withTwo = rememberDecision(withOne, { text: "Ship Friday", at: "2026-12-14" });
    expect(memory.decisions).toEqual([]);
    expect(withOne.decisions).toEqual([{ text: "Use PriceCard everywhere" }]);
    expect(withTwo.decisions).toEqual([
      { text: "Use PriceCard everywhere" },
      { text: "Ship Friday", at: "2026-12-14" },
    ]);
    expect(() => rememberDecision(memory, "   ")).toThrow(TypeError);
  });
});

describe("contextPack", () => {
  it("ranks keyword-matching files first with reasons", () => {
    const pack = contextPack(sampleProject(), "fix the login session handling");
    expect(pack.task).toBe("fix the login session handling");
    expect(pack.files.length).toBeGreaterThan(0);
    expect(pack.files[0]?.path).toBe("js/auth.ts");
    expect(pack.files[0]?.reason).toContain("login");
    expect(pack.files[0]?.excerpt).toContain("loginUser");
    for (const file of pack.files) {
      expect(file.reason.length).toBeGreaterThan(0);
      expect(file.score).toBeGreaterThanOrEqual(0);
    }
    const scores = pack.files.map((f) => f.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it("matches keywords in paths and symbols (camelCase split)", () => {
    const pack = contextPack(sampleProject(), "update the PriceCard component");
    expect(pack.files[0]?.path).toBe("components/price-card.kelik");
    expect(pack.files[0]?.reason).toMatch(/price|card/i);
  });

  it("respects the character budget and lists omitted files", () => {
    const files = sampleProject();
    const pack = contextPack(files, "login", 600);
    expect(pack.totalChars).toBeLessThanOrEqual(600);
    expect(pack.totalChars).toBe(
      pack.files.reduce((sum, f) => sum + f.excerpt.length, 0),
    );
    expect(pack.omitted.length).toBeGreaterThan(0);
    const accounted = [...pack.files.map((f) => f.path), ...pack.omitted].sort();
    expect(accounted).toEqual(Object.keys(files).sort());
  });

  it("with a generous budget includes every file and omits none", () => {
    const files = sampleProject();
    const pack = contextPack(files, "anything at all", 1_000_000);
    expect(pack.omitted).toEqual([]);
    expect(pack.files).toHaveLength(Object.keys(files).length);
  });

  it("with a zero budget includes nothing", () => {
    const files = sampleProject();
    const pack = contextPack(files, "login", 0);
    expect(pack.files).toEqual([]);
    expect(pack.totalChars).toBe(0);
    expect(pack.omitted).toHaveLength(Object.keys(files).length);
  });

  it("centres the excerpt on the keyword hit in a large file", () => {
    const filler = "lorem ipsum dolor sit amet\n".repeat(400);
    const files: AgentFiles = {
      "big.txt": `${filler}the needleword is here\n${filler}`,
      "small.txt": "nothing relevant\n",
    };
    const pack = contextPack(files, "needleword", 2000);
    expect(pack.files[0]?.path).toBe("big.txt");
    expect(pack.files[0]?.excerpt).toContain("needleword");
    expect(pack.totalChars).toBeLessThanOrEqual(2000);
  });

  it("is deterministic and does not mutate input", () => {
    const files = sampleProject();
    const snapshot = { ...files };
    const a = contextPack(files, "login form prices");
    const b = contextPack(files, "login form prices");
    expect(a).toEqual(b);
    expect(files).toEqual(snapshot);
  });

  it("handles an empty project", () => {
    const pack = contextPack({}, "login");
    expect(pack.files).toEqual([]);
    expect(pack.omitted).toEqual([]);
    expect(pack.totalChars).toBe(0);
  });
});

describe("checkpoint / diff / restore", () => {
  it("creates a deterministic checkpoint holding an independent copy", () => {
    const files = sampleProject();
    const a = checkpoint(files, "before edit");
    const b = checkpoint({ ...files }, "before edit");
    expect(a.id).toBe(b.id);
    expect(a.id).toMatch(/^cp-[0-9a-f]{16}$/);
    expect(a.label).toBe("before edit");
    expect(a.hashes["index.kelik"]).toBe(hashText(files["index.kelik"]));
    expect(checkpoint(files, "other label").id).not.toBe(a.id);

    files["index.kelik"] = "mutated";
    expect(a.files["index.kelik"]).not.toBe("mutated");
  });

  it("diffs checkpoints into added/changed/removed", () => {
    const before = checkpoint({ "a.txt": "1", "b.txt": "2", "c.txt": "3" }, "before");
    const after = checkpoint({ "a.txt": "1", "b.txt": "changed", "d.txt": "4" }, "after");
    expect(diffCheckpoints(before, after)).toEqual({
      added: ["d.txt"],
      changed: ["b.txt"],
      removed: ["c.txt"],
    });
    expect(diffCheckpoints(before, before)).toEqual({
      added: [],
      changed: [],
      removed: [],
    });
  });

  it("restores an independent copy of the checkpoint files", () => {
    const files = sampleProject();
    const cp = checkpoint(files, "snap");
    const restored = restoreCheckpoint(cp);
    expect(restored).toEqual(files);
    restored["index.kelik"] = "changed after restore";
    expect(cp.files["index.kelik"]).toBe(files["index.kelik"]);
  });
});

describe("safeEdit", () => {
  it("applies edits and deletions when the guard passes", () => {
    const files = sampleProject();
    const result = safeEdit(
      files,
      { "index.kelik": 'PAGE "Home v2"\n', "extra.txt": "hi", "README.md": null },
      () => ({ ok: true, reasons: [] }),
    );
    expect(result.accepted).toBe(true);
    expect(result.rollback).toBeNull();
    expect(result.files["index.kelik"]).toBe('PAGE "Home v2"\n');
    expect(result.files["extra.txt"]).toBe("hi");
    expect(result.files["README.md"]).toBeUndefined();
    expect(result.added).toEqual(["extra.txt"]);
    expect(result.changed).toEqual(["index.kelik"]);
    expect(result.removed).toEqual(["README.md"]);
    // Input untouched.
    expect(files["README.md"]).toBeDefined();
    expect(files["extra.txt"]).toBeUndefined();
  });

  it("rolls back to the original files when the guard fails", () => {
    const files = sampleProject();
    const result = safeEdit(
      files,
      { "index.kelik": "broken", "README.md": null },
      (next) => ({
        ok: next["index.kelik"].includes("PAGE"),
        reasons: ["index.kelik must keep its PAGE declaration"],
      }),
    );
    expect(result.accepted).toBe(false);
    expect(result.files).toEqual(files);
    expect(result.files).not.toBe(files);
    expect(result.reasons).toEqual(["index.kelik must keep its PAGE declaration"]);
    expect(result.rollback?.restored).toBe(true);
    expect(result.rollback?.attemptedPaths).toEqual(["README.md", "index.kelik"]);
    expect(result.rollback?.reasons).toEqual(result.reasons);
    expect(files["index.kelik"]).toContain('PAGE "Home"');
  });

  it("treats a throwing guard as rejection", () => {
    const files = sampleProject();
    const result = safeEdit(files, { "x.txt": "y" }, () => {
      throw new Error("validator exploded");
    });
    expect(result.accepted).toBe(false);
    expect(result.files).toEqual(files);
    expect(result.reasons[0]).toContain("validator exploded");
  });

  it("guard cannot mutate the accepted result", () => {
    const files = sampleProject();
    const result = safeEdit(files, { "x.txt": "y" }, (next) => {
      next["x.txt"] = "tampered";
      delete next["index.kelik"];
      return { ok: true, reasons: [] };
    });
    expect(result.accepted).toBe(true);
    expect(result.files["x.txt"]).toBe("y");
    expect(result.files["index.kelik"]).toBe(files["index.kelik"]);
  });

  it("supplies a default reason when the guard gives none", () => {
    const result = safeEdit({ "a.txt": "1" }, { "a.txt": "2" }, () => ({
      ok: false,
      reasons: [],
    }));
    expect(result.accepted).toBe(false);
    expect(result.reasons.length).toBeGreaterThan(0);
    expect(result.files).toEqual({ "a.txt": "1" });
  });
});

describe("generateDocs", () => {
  it("produces markdown with architecture, file table, symbols, dependencies, entry points", () => {
    const docs = generateDocs(sampleProject());
    expect(docs).toContain("# Project Documentation");
    expect(docs).toContain("## Architecture");
    expect(docs).toContain("### Pages");
    expect(docs).toContain("### Components");
    expect(docs).toContain("## Entry Points");
    expect(docs).toContain("`index.kelik`");
    expect(docs).toContain("## Files");
    expect(docs).toContain("| Path | Language | Bytes | Lines | Symbols |");
    expect(docs).toContain("| `js/auth.ts` | typescript |");
    expect(docs).toContain("## Symbols");
    expect(docs).toContain("`PAGE:Home`");
    expect(docs).toContain("`function:loginUser`");
    expect(docs).toContain("## Dependencies");
    expect(docs).toContain("| `index.kelik` | `partials/header.kelik` | include |");
    expect(docs.endsWith("\n")).toBe(true);
  });

  it("handles an empty project", () => {
    const docs = generateDocs({});
    expect(docs).toContain("# Project Documentation");
    expect(docs).toContain("_No files._");
    expect(docs).toContain("_No resolved dependencies._");
  });

  it("escapes pipes in paths and symbols", () => {
    const docs = generateDocs({ "we|rd.html": "<h1>A | B</h1>" });
    expect(docs).toContain("we\\|rd.html");
    expect(docs).toContain("heading:A \\| B");
  });
});
