import { describe, it, expect } from "vitest";
import { gzipSync } from "node:zlib";
import { compile } from "../src/compiler.js";
import { verifyDocument } from "../src/verify.js";
import { generateSite } from "../src/engine/generate.js";
import { validateBrief } from "../src/engine/brief.js";
import { buildEffectsRuntime, EFFECTS_CSS } from "../src/effects/runtime.js";
import { buildScene, sceneVisibleTokens } from "../src/codegen/canvas.js";
import { parse } from "../src/parser.js";

function page(body: string): string {
  return [
    'PAGE "Effects"',
    "HEAD",
    '    TITLE "Effects"',
    "END HEAD",
    "BODY",
    "    MAIN",
    body,
    "    END",
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");
}

const HERO_FX = page(
  [
    "        SECTION",
    '            EFFECT PARTICLES COUNT "80" COLOR "#6E9BFF" SPEED slow LINKED',
    '            EFFECT GRADIENT FROM "#E8F0FE" TO "#F3E8FD" ANGLE "135"',
    '            EFFECT PARALLAX DEPTH "0.3"',
    '            EFFECT REVEAL WORDS STAGGER "80"',
    '            H1 "Welcome to the studio"',
    '            P "Gentle motion, honest guarantees."',
    "        END",
    "        SECTION",
    '            EFFECT REVEAL STAGGER "90"',
    '            H2 "Second section"',
    '            P "Revealed on scroll."',
    "        END",
  ].join("\n"),
);

describe("effects grammar + diagnostics", () => {
  it("compiles the full effects hero on both targets and verifies", () => {
    for (const target of ["html", "canvas"] as const) {
      const result = compile(HERO_FX, { target });
      expect(result.html, target).not.toBeNull();
      const report = verifyDocument(result.html as string);
      expect(report.ok, `${target}: ${JSON.stringify(report.claims.filter((c) => !c.ok))}`).toBe(true);
    }
  });

  it("rejects an unknown effect kind with KL3100 and a fix", () => {
    const result = compile(page('        SECTION\n            EFFECT SPARKLES\n            H1 "Hi"\n        END'), { target: "html" });
    const diag = result.diagnostics.find((d) => d.code === "KL3100");
    expect(diag?.severity).toBe("error");
    expect(diag?.fix).toBeTruthy();
  });

  it("rejects invalid values with KL3101 (speed, depth, stagger, colour)", () => {
    const cases = [
      "EFFECT PARTICLES SPEED warp",
      'EFFECT PARALLAX DEPTH "2"',
      'EFFECT REVEAL STAGGER "99999"',
      'EFFECT PARTICLES COLOR "blue-ish"',
    ];
    for (const line of cases) {
      const result = compile(page(`        SECTION\n            ${line}\n            H1 "Hi"\n        END`), { target: "html" });
      expect(result.diagnostics.some((d) => d.code === "KL3101"), line).toBe(true);
    }
  });

  it("enforces the particle budget (KL3102) and honours RELAXED with a reason", () => {
    const over = compile(page('        SECTION\n            EFFECT PARTICLES COUNT "200"\n            H1 "Hi"\n        END'), { target: "html" });
    expect(over.diagnostics.some((d) => d.code === "KL3102")).toBe(true);
    expect(over.html).toBeNull();

    const relaxed = compile(
      page('        SECTION\n            EFFECT PARTICLES COUNT "200" RELAXED "launch-day hero, measured on a mid-range phone"\n            H1 "Hi"\n        END'),
      { target: "html" },
    );
    expect(relaxed.html).not.toBeNull();
    expect(relaxed.diagnostics.some((d) => d.code === "KL3103" && d.severity === "warning")).toBe(true);
    const report = verifyDocument(relaxed.html as string);
    expect(report.ok).toBe(true);
  });

  it("requires a reason for RELAXED (KL3104)", () => {
    const result = compile(page('        SECTION\n            EFFECT PARTICLES COUNT "200" RELAXED\n            H1 "Hi"\n        END'), { target: "html" });
    expect(result.diagnostics.some((d) => d.code === "KL3104")).toBe(true);
  });

  it("rejects misplaced and duplicate effects (KL3105/KL3106)", () => {
    const misplaced = compile(page('        EFFECT PARTICLES\n        H1 "Hi"'), { target: "html" });
    expect(misplaced.diagnostics.some((d) => d.code === "KL3105")).toBe(true);
    const dup = compile(
      page('        SECTION\n            EFFECT PARTICLES\n            EFFECT PARTICLES COUNT "40"\n            H1 "Hi"\n        END'),
      { target: "html" },
    );
    expect(dup.diagnostics.some((d) => d.code === "KL3106")).toBe(true);
  });

  it("warns on a dead effect (KL3107) and bad gradient contrast (KL3108)", () => {
    const dead = compile(page("        SECTION\n            EFFECT REVEAL\n        END"), { target: "html" });
    expect(dead.diagnostics.some((d) => d.code === "KL3107" && d.severity === "warning")).toBe(true);
    const contrast = compile(
      page('        SECTION\n            EFFECT GRADIENT FROM "#111111" TO "#222222"\n            H1 "Dark on dark"\n        END'),
      { target: "html" },
    );
    expect(contrast.diagnostics.some((d) => d.code === "KL3108")).toBe(true);
  });
});

describe("effects HTML target", () => {
  it("emits the effects runtime only when effects are used", () => {
    const plain = compile(page('        H1 "Plain"'), { target: "html" });
    expect(plain.html).not.toContain("k-fx-canvas");
    expect(plain.html).not.toContain("data-kelik-fx");
    const fx = compile(HERO_FX, { target: "html" });
    expect(fx.html).toContain("k-fx-canvas");
    expect(fx.html).toContain('aria-hidden="true"');
    expect(fx.html).toContain("data-fx-particles");
  });

  it("keeps reveal content visible without JS (hiding gated on .k-js)", () => {
    const fx = compile(HERO_FX, { target: "html" });
    expect(fx.html).toContain(".k-js [data-reveal]");
    expect(fx.html).not.toMatch(/(^|})\[data-reveal\]\{opacity:0/);
  });

  it("disables every effect under prefers-reduced-motion", () => {
    expect(EFFECTS_CSS).toContain("prefers-reduced-motion");
    const fx = compile(HERO_FX, { target: "html" });
    expect(fx.html).toContain("prefers-reduced-motion");
  });

  it("splits word reveal into per-word spans with stagger delays", () => {
    const fx = compile(HERO_FX, { target: "html" });
    expect(fx.html).toContain('data-reveal="words"');
    expect(fx.html).toContain('class="k-word"');
    expect(fx.html).toContain("transition-delay:80ms");
    // Full text stays in the document (SEO/no-JS).
    expect(fx.html).toContain("Welcome");
    expect(fx.html).toContain("studio");
  });

  it("records effects in the proof and verify recomputes them", () => {
    const fx = compile(HERO_FX, { target: "html" });
    expect(fx.proof?.effects?.kinds).toEqual(
      expect.arrayContaining(["particles", "gradient", "parallax", "reveal"]),
    );
    expect(fx.proof?.effects?.particles?.[0]).toBe(80);
    const report = verifyDocument(fx.html as string);
    expect(report.claims.find((c) => c.name === "effects")?.ok).toBe(true);
  });

  it("reports a small effects runtime (gzip)", () => {
    const runtime = buildEffectsRuntime({ particles: true, parallax: true });
    const gz = gzipSync(Buffer.from(runtime, "utf8")).length;
    // Documented ceiling: the whole effects runtime gzips under 2.5 KB.
    expect(gz).toBeLessThan(2560);
    expect(gz).toBeGreaterThan(0);
  });
});

describe("effects canvas target", () => {
  it("carries fx scene data and keeps mirror tokens identical", () => {
    const parsed = parse(HERO_FX);
    expect(parsed.ast).not.toBeNull();
    const scene = buildScene(parsed.ast as never);
    const json = JSON.stringify(scene);
    expect(json).toContain('"fx"');
    expect(json).toContain('"wr":1');
    const tokens = sceneVisibleTokens(scene);
    expect(tokens).toContain("Welcome to the studio");
    const canvas = compile(HERO_FX, { target: "canvas" });
    expect(canvas.html).toContain("fxband");
    expect(verifyDocument(canvas.html as string).ok).toBe(true);
  });
});

describe("effects engine brief", () => {
  const brief = {
    name: "Flow Plumbing",
    type: "trades",
    tagline: "Plumbers in Leeds",
    location: { city: "Leeds", areas: ["Leeds", "York"] },
    contact: { phone: "0113 496 0000" },
    services: [{ name: "Boiler repair", price: "£85 call-out" }],
    brand: { primary: "#0B57D0", accent: "#B45309" },
    effects: { particles: { count: 70, linked: true }, reveal: { words: true }, parallax: true, gradient: true },
  };

  it("validates effects (KB1019) and rejects over-budget counts", () => {
    expect(validateBrief(brief, ["trades"]).ok).toBe(true);
    const bad = validateBrief(
      { ...brief, effects: { particles: { count: 500 } } },
      ["trades"],
    );
    expect(bad.ok).toBe(false);
    expect(bad.diagnostics.some((d) => d.code === "KB1019")).toBe(true);
  });

  it("generates a hero with particles + gradient + parallax and reveal sections", () => {
    const generated = generateSite(brief);
    expect(generated.ok).toBe(true);
    const home = generated.files["index.kelik"] as string;
    expect(home).toContain('EFFECT PARTICLES COUNT "70"');
    expect(home).toContain("LINKED");
    expect(home).toContain("EFFECT GRADIENT");
    expect(home).toContain("EFFECT PARALLAX");
    expect(home).toContain("EFFECT REVEAL WORDS");
    expect(home).toContain("// kelik: 3.13");
  });
});
