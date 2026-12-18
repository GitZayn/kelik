/**
 * Language regression (Zain 2026-12-16): exact Zain-style prompts
 * in English, Roman Urdu, Urdu script, mixed and mis-heard forms.
 * Reply language mirrors the user, UI stays English, no internal
 * names leak, chat vs browser routing is right, create-website
 * collects details in chat (no Studio), MCP naming (Exa/Canva),
 * subscribe/change-song, transfer/goal.
 * Plus the Kelik programming-language layer: spec/compiler/package
 * version alignment, every examples/*.kelik compiles (project
 * builds for project examples, standalone compile for PAGE
 * examples, named failure only for the plugin example without its
 * plugin registered), and chat details generate real .kelik
 * source with trained design rules compiling to HTML with
 * proof/budget/a11y checks.
 * Sandbox tests only — Zain PC proof is separate.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { createVoiceSession, handleVoiceUtterance, voiceInterfaceHtml } from "../src/agent/voice-interface.js";
import { compile } from "../src/compiler.js";
import { COMPILER_VERSION, SPEC_VERSION } from "../src/grammar.js";
import { buildProject } from "../src/engine/project-io.js";
import { generateSite } from "../src/engine/generate.js";
import { DESIGN_PALETTES, DESIGN_PAGE_FOCUS, DESIGN_STYLES } from "../src/engine/design.js";
import { parseChatWebsiteBrief } from "../src/agent/website-brief.js";

const root = join(import.meta.dirname, "..");
const INTERNAL = /Unknown Kelik command|fill-form|search-web|play-song|create-website|__brief|stack trace|TypeError|undefined is not|Groq|Gemini|OpenAI|Claude|GPT-/i;
const turn = (p: string) => handleVoiceUtterance(createVoiceSession(), p);

describe("English replies to every language, no internal names", () => {
  const cases: [string, RegExp][] = [
    ["play pasoori song", /Opening YouTube/],
    ["youtube par jhol song chalao", /Opening YouTube/],
    ["main thak gaya hun, kaam nahi ho raha", /Rest a bit/],
    ["mera favourite colour green hai, yaad rakho", /I can remember that/],
    ["capital of France kya hai?", /internet/],
    ["what is the capital of France?", /internet/],
    ["تم کون ہو؟", /Kelik AI/],
    ["website banao", /no Studio will open/],
    ["create a website", /no Studio will open/],
  ];
  for (const [prompt, replyRe] of cases) {
    it(prompt, () => {
      const t = turn(prompt);
      expect(t.reply).toMatch(replyRe);
      expect(t.reply).not.toMatch(INTERNAL);
    });
  }
  it("identity: Kelik AI + Kelik Mini only, every language", () => {
    for (const p of ["Who created you", "tumhe kis ne banaya", "what model do you use"]) {
      const t = turn(p);
      expect(t.reply, p).toContain("Kelik Mini");
      expect(t.reply, p).not.toMatch(INTERNAL);
      expect(t.readyToRun, p).not.toBe(true);
    }
    expect(turn("Who created you").reply).toContain("Kelik AI");
  });
  it("UI stays English", () => {
    const html = voiceInterfaceHtml(COMPILER_VERSION);
    expect(html).toContain("Settings");
    // Visible UI labels (outside scripts, where Urdu reply
    // templates legitimately live) stay English.
    const visible = html.replace(/<script[\s\S]*?<\/script>/g, "");
    expect(visible).not.toMatch(/[\u0600-\u06FF]/);
  });
});

describe("chat vs browser, command vs question, mis-heard", () => {
  it("browser commands route to browser kinds", () => {
    expect(turn("youtube par jhol song chalao").plan).toMatchObject({ kind: "play-song", target: "jhol" });
    expect(turn("play pasoori song").plan.kind).toBe("play-song");
    expect(turn("search driving lessons").plan).toMatchObject({ kind: "search-web", target: "driving lessons" });
    expect(turn("یوٹیوب پر جھول گانا چلاؤ").plan.kind).toBe("play-song");
  });
  it("chat questions do not open browser", () => {
    for (const p of ["orders queue mein phans rahe hain, ek banda slow hai, kya karun?",
      "mujhe clients chahiye, plan banao", "Who created you", "main thak gaya hun, kaam nahi ho raha"]) {
      const t = turn(p);
      expect(t.readyToRun, p).not.toBe(true);
      expect(t.reply, p).not.toMatch(INTERNAL);
    }
    expect(turn("orders queue mein phans rahe hain, ek banda slow hai, kya karun?").reply).toMatch(/narrow pipe|bottleneck|usool/i);
    expect(turn("mujhe clients chahiye, plan banao").reply).toMatch(/Here is the plan/);
    expect(turn("mujhe clients chahiye, plan banao").plan.kind).not.toBe("play-song");
  });
  it("subscribe / change-song / skip add / Jhol py / unsubscribe", () => {
    expect(turn("click subscribe").plan.kind).toBe("mouse");
    expect(turn("change song").plan).toMatchObject({ kind: "mouse", target: "next song" });
    expect(turn("song change karo").plan.target).toBe("next song");
    expect(turn("dusra gaana chalao").plan.target).toBe("next song");
    expect(turn("skip add").plan).toMatchObject({ kind: "mouse", target: "skip ad" });
    expect(turn("Jhol py click karo").plan.kind).toBe("mouse");
    expect(turn("unsubscribe karo").plan).toMatchObject({ kind: "mouse", target: "click unsubscribe" });
  });
  it("follow-up: bare create asks in chat, next answer builds", () => {
    const t1 = turn("create a website");
    expect(t1.plan.target).toBe("__brief_chat__");
    expect(t1.readyToRun).not.toBe(true);
    const t2 = handleVoiceUtterance(t1.session,
      "Bright Driving School, automatic lessons in Birmingham, booking and prices, phone 07123456789");
    expect(t2.plan.kind).toBe("create-website");
    expect(t2.readyToRun).toBe(true);
  });
});

describe("create-website details in chat, design training wired", () => {
  it("design-idea prompt builds, never searches", () => {
    const t = turn("gym home page, bold style, black white red");
    expect(t.plan.kind).toBe("create-website");
    expect(t.reply).toMatch(/no Studio will open/);
  });
  it("chat brief -> real .kelik -> HTML with proof/budget/a11y", () => {
    const brief = parseChatWebsiteBrief(
      "Bright Driving School, automatic lessons in Birmingham, booking and prices, phone 07123456789, bold style, black and white with red, home page",
      "Bright Driving School");
    const gen = generateSite(brief);
    expect(gen.ok).toBe(true);
    expect(Object.keys(gen.files).some((f) => f.endsWith(".kelik"))).toBe(true);
    expect(gen.design?.requestedPalette).toBe("black and white with red");
    const build = buildProject(gen.files);
    expect(build.ok).toBe(true);
    expect(build.pages.length).toBeGreaterThan(1);
    for (const page of build.pages) {
      expect(page.result.html, page.file).toBeTruthy();
      expect(page.result.proof, page.file).toBeTruthy();
      expect(page.result.proof?.a11y.contrast.every((c) => c[4] !== false), page.file).toBe(true);
      expect(page.result.bytes, page.file).toBeGreaterThan(0);
    }
    // UK design prior: home page starts steps -> areas.
    expect(gen.design?.layout.sectionOrder.slice(0, 2)).toEqual(["steps", "areas"]);
  });
  it("trained design sets are complete: 10 styles, 10+ palettes, 10 page focuses", () => {
    expect(DESIGN_STYLES.length).toBe(10);
    expect(Object.keys(DESIGN_PALETTES).length).toBeGreaterThanOrEqual(10); // 10 trained + red-and-gold
    expect(Object.keys(DESIGN_PAGE_FOCUS).length).toBeGreaterThanOrEqual(10); // 10 trained + about/booking
  });
});

describe("MCP naming: Exa not Google, Canva sign-in guidance", () => {
  it("Exa search has clean query, no destination leak", () => {
    const t = turn("Exa MCP se search karo driving lessons");
    expect(t.plan).toMatchObject({ kind: "search-web", target: "driving lessons" });
    expect(t.reply).toMatch(/Exa/);
  });
  it("Canva connect is chat guidance, never a search", () => {
    const t = turn("Canva MCP connect karo");
    expect(t.plan.kind).toBe("greeting");
    expect(t.reply).toContain("https://mcp.canva.com/mcp");
    expect(t.reply).toMatch(/sign-in|sign in/i);
    expect(t.reply).not.toMatch(INTERNAL);
  });
});

describe("Kelik programming language layer", () => {
  it("spec/compiler/package versions align", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string };
    const desktop = JSON.parse(readFileSync(join(root, "desktop/package.json"), "utf8")) as { version: string };
    expect(COMPILER_VERSION).toBe(pkg.version);
    expect(desktop.version).toBe(pkg.version);
    expect(COMPILER_VERSION.startsWith(SPEC_VERSION)).toBe(true);
  });
  it("every examples/*.kelik compiles or is a named failure", () => {
    const load = (dir: string) => {
      const files: Record<string, string> = {};
      const walk = (d: string) => {
        for (const e of readdirSync(d, { withFileTypes: true })) {
          const p = join(d, e.name);
          if (e.isDirectory()) walk(p);
          else files[relative(dir, p)] = readFileSync(p, "utf8");
        }
      };
      walk(dir);
      return files;
    };
    // Project examples build as projects (layouts/partials/styles
    // fragments compile through their pages, not standalone).
    for (const dir of ["examples/engine-demo/site", "examples/multi-page",
      "examples/live-gym", "examples/showcase-driving-school"]) {
      const build = buildProject(load(join(root, dir)));
      expect(build.ok, dir).toBe(true);
      expect(build.pages.length, dir).toBeGreaterThan(0);
    }
    // Standalone PAGE examples compile directly.
    const standalone = [
      "examples/budget.kelik", "examples/contact.kelik", "examples/edit-demo.kelik",
      "examples/layout.kelik", "examples/mobile.kelik", "examples/plain.kelik",
      "examples/tutorial.kelik", "examples/voice-demo.kelik", "examples/zee-developers.kelik",
      "examples/restaurant/restaurant.kelik",
      "examples/seo-test/seo-test-html.kelik", "examples/seo-test/seo-test-canvas.kelik",
      "examples/showcase-driving-school/index.kelik",
    ];
    for (const f of standalone) {
      const r = compile(readFileSync(join(root, f), "utf8"), { sourceName: f });
      expect(r.diagnostics.filter((d) => d.severity === "error"), f).toEqual([]);
      expect(r.html, f).toBeTruthy();
      expect(r.proof, f).toBeTruthy();
    }
    // Named failure: testimonial needs its plugin registered
    // (examples/kelik.json plugins) — without it, only KL3015.
    const t = compile(readFileSync(join(root, "examples/testimonial.kelik"), "utf8"));
    const codes = [...new Set(t.diagnostics.filter((d) => d.severity === "error").map((d) => d.code))];
    expect(codes).toEqual(["KL3015"]);
  });
});
