import { describe, expect, it } from "vitest";
import { generateSite } from "../src/engine/generate.js";
import { buildProject } from "../src/engine/project-io.js";
import { detectStack, exportStack, normalizeStack, STACKS } from "../src/engine/export.js";

const brief = {
  name: "Saffron House",
  type: "restaurant",
  location: { city: "Leeds" },
  contact: { phone: "+44 113 496 0000" },
  services: [{ name: "Butter Chicken", price: "£12.50", description: "Creamy tomato curry." }],
};

function pages() {
  const generated = generateSite(brief);
  expect(generated.ok).toBe(true);
  const build = buildProject(generated.files);
  expect(build.ok).toBe(true);
  return build.pages.map((p) => ({
    path: p.path,
    label: generated.pages.find((g) => g.path === p.path)?.label ?? p.path,
    html: p.result.output as string,
  }));
}

describe("stack detection (synthetic request examples)", () => {
  const examples: [string, string][] = [
    ["React mein website banao", "react"],
    ["mujhe PHP mein website chahiye", "php"],
    ["build it in Next.js please", "next"],
    ["WordPress theme bana do", "wordpress"],
    ["python flask website", "python"],
    ["Vue.js mein bana do", "vue"],
    ["sirf HTML CSS JS chahiye", "html"],
    ["ek achi website banao", ""],
  ];
  for (const [request, stack] of examples) {
    it(`"${request}" -> ${stack || "none"}`, () => {
      expect(detectStack(request) ?? "").toBe(stack);
    });
  }
  it("normalizes aliases", () => {
    expect(normalizeStack("Next.js")).toBe("next");
    expect(normalizeStack("WP")).toBe("wordpress");
    expect(normalizeStack("cobol")).toBeNull();
  });
});

describe("stack exports", () => {
  it("every stack exports a runnable project with the same content", () => {
    const sitePages = pages();
    for (const stack of STACKS) {
      const out = exportStack(stack, sitePages, "Saffron House");
      const all = Object.values(out.files).join("\n");
      expect(all, stack).toContain("Saffron House");
      expect(out.run.length, stack).toBeGreaterThan(3);
      expect(Object.keys(out.files).some((f) => f.startsWith("README")), stack).toBe(true);
    }
  });

  it("react: Vite app with JSX pages, no class= left", () => {
    const out = exportStack("react", pages(), "Saffron House");
    expect(out.files["package.json"]).toContain('"react"');
    expect(out.files["src/pages/Home.jsx"]).toContain("export default function Home");
    expect(out.files["src/pages/Home.jsx"]).not.toMatch(/\bclass=/);
    expect(out.files["src/App.jsx"]).toContain("hashchange");
  });

  it("next: app router pages with metadata", () => {
    const out = exportStack("next", pages(), "Saffron House");
    expect(out.files["app/page.js"]).toContain("export const metadata");
    expect(out.files["app/layout.js"]).toContain("globals.css");
    expect(Object.keys(out.files).some((f) => /^app\/[a-z-]+\/page\.js$/.test(f))).toBe(true);
  });

  it("php + python + wordpress shapes", () => {
    const sitePages = pages();
    const php = exportStack("php", sitePages, "Saffron House");
    expect(php.files["index.php"]).toContain("<?php");
    const py = exportStack("python", sitePages, "Saffron House");
    expect(py.files["app.py"]).toContain("Flask");
    expect(py.files["templates/index.html"]).toContain("Saffron House");
    const wp = exportStack("wordpress", sitePages, "Saffron House");
    expect(wp.files["style.css"]).toContain("Theme Name: Saffron House");
    expect(wp.files["index.php"]).toContain("get_header()");
    expect(wp.files["functions.php"]).toContain("wp_enqueue_style");
  });

  it("vue: SFC pages", () => {
    const out = exportStack("vue", pages(), "Saffron House");
    expect(out.files["src/pages/Home.vue"]).toContain("<template>");
    expect(out.files["src/main.js"]).toContain("createApp");
  });
});
