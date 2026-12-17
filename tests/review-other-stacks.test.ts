import { describe, expect, it } from "vitest";
import { reviewProject, fixProject, proofProject, detectStacks } from "../src/review.js";
import { callTool, MCP_TOOLS } from "../src/mcp/tools.js";

const reactSite = {
  "package.json": JSON.stringify({ dependencies: { react: "^18", next: "^14" } }),
  "index.html": `<!DOCTYPE html>\n<html>\n<head><title>Document</title></head>\n<body><h1>Bright Driving School</h1><p>Driving lessons in Luton for beginners and nervous drivers, manual and automatic cars available every week.</p><img src="/hero-driving-lesson.jpg"><a href="#" target="_blank">Book</a><a href="missing.html">Prices</a><p>Lessons £35 per hour</p><p>★★★★★ "Best instructor" — Sara</p><form><input name="email" type="text" placeholder="Email"><button class="h-8 bg-white text-gray-300">Send</button></form></body></html>`,
  "src/App.tsx": `import React from "react";\nexport default function App(){ return <div class="hero"><label for="email">Email</label><div dangerouslySetInnerHTML={{__html: window.name}} /></div>; }`,
  "src/styles.css": `.hero{width:1200px;color:#aaaaaa;background:#ffffff}\nbutton{height:32px}`,
};

const vueSite = {
  "package.json": JSON.stringify({ dependencies: { vue: "^3" } }),
  "src/App.vue": `<template><div v-html="bio"></div><img src="team-photo.jpg"></template>`,
};
const phpSite = {
  "style.css": "/* Theme Name: Shop Theme */\nbody{color:#111;background:#fff}",
  "header.php": `<?php get_header(); ?><html><head><title>Shop</title></head><body><h1>Shop</h1><?php echo $_GET['q']; ?>`,
  "functions.php": `<?php add_action('wp_enqueue_scripts', fn() => null);`,
};
const djangoSite = {
  "app/views.py": "from django.shortcuts import render\ndef home(r): return render(r,'home.html')",
  "templates/home.html": `<html><head><title>Clinic</title></head><body><h1>Clinic</h1><form method="post" action="/book/"><input name="phone"></form></body></html>`,
};
const svelteAngularRails = {
  "src/routes/+page.svelte": `<h1>Hi</h1>{@html userBio}<img src="x.jpg">`,
  "src/app/app.component.html": `<div [innerHTML]="bio"></div>`,
  "app/views/home/index.html.erb": `<h1>Hi</h1><%= raw @bio %>`,
};

describe("kelik review other stacks", () => {
  it("detects stacks", () => {
    expect(detectStacks(reactSite)).toContain("react");
    expect(detectStacks(reactSite)).toContain("next");
    expect(detectStacks(vueSite)).toContain("vue");
    expect(detectStacks(phpSite)).toContain("wordpress");
    expect(detectStacks(djangoSite)).toContain("django");
    expect(detectStacks(svelteAngularRails)).toEqual(expect.arrayContaining(["svelte", "angular", "rails"]));
  });

  it("finds seeded flaws in a React site with file/line/fix", () => {
    const r = reviewProject(reactSite);
    const codes = r.findings.map((f) => f.code);
    for (const code of ["KR001", "KR002", "KR003", "KR004", "KR010", "KR020", "KR021", "KR022", "KR030", "KR032", "KR033", "KR040", "KR041", "KR042", "KR050", "KR051", "KR060", "KR061", "KR062"]) {
      expect(codes, code).toContain(code);
    }
    expect(r.findings.every((f) => f.file && f.line >= 1 && f.fix)).toBe(true);
    expect(r.summary.score).toBeLessThan(60);
  });

  it("fix applies safe fixes only, never touches prices/reviews", () => {
    const fix = fixProject(reactSite);
    const html = fix.files["index.html"]!;
    expect(html).toContain('lang="en"');
    expect(html).toContain('name="viewport"');
    expect(html).toContain("<title>Bright Driving School</title>");
    expect(html).toContain('alt="hero driving lesson"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('aria-label="Email"');
    expect(html).toContain('type="email"');
    expect(html).toContain("£35 per hour"); // price untouched
    expect(html).toContain("Best instructor"); // review untouched
    expect(fix.files["src/App.tsx"]).toContain('className="hero"');
    expect(fix.files["src/App.tsx"]).toContain('htmlFor="email"');
    expect(fix.files["src/styles.css"]).toContain("max-width: 1200px");
    expect(fix.files["src/styles.css"]).toContain("min-height: 44px");
    expect(fix.diff).toContain("+++");
    expect(fix.after.summary.score).toBeGreaterThan(fix.before.summary.score);
    // remaining: dead/broken links, form delivery, honesty flags
    const left = fix.after.findings.map((f) => f.code);
    expect(left).toContain("KR021");
    expect(left).toContain("KR030");
    expect(left).toContain("KR050");
  });

  it("vue/php/django/svelte/angular/rails sinks and csrf", () => {
    expect(reviewProject(vueSite).findings.map((f) => f.code)).toContain("KR060");
    expect(reviewProject(phpSite).findings.map((f) => f.code)).toContain("KR070");
    const dj = fixProject(djangoSite);
    expect(dj.files["templates/home.html"]).toContain("{% csrf_token %}");
    expect(reviewProject(svelteAngularRails).findings.filter((f) => f.code === "KR060").length).toBe(3);
  });

  it("proof verdict is honest", () => {
    const proof = proofProject(reactSite);
    expect(proof.scoreAfter).toBeGreaterThan(proof.scoreBefore);
    expect(proof.verdict).toContain("NOT READY");
    expect(proof.categories.find((c) => c.category === "mobile")?.status).toBeDefined();
    const clean = proofProject({
      "index.html": `<!DOCTYPE html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Bright Driving School Luton</title><meta name="description" content="Driving lessons in Luton."><script type="application/ld+json">{}</script></head><body><h1>Bright Driving School</h1><img src="car.jpg" alt="Lesson car" width="800" height="600"><form action="https://example.com/hook"><label for="e">Email</label><input id="e" name="email" type="email"></form></body></html>`,
    });
    expect(clean.verdict).toContain("PASS");
  });

  it("no false positives on real Next.js patterns (vercel/commerce)", () => {
    const r = reviewProject({
      "package.json": JSON.stringify({ dependencies: { react: "^19", next: "^15" } }),
      "app/layout.tsx": `export const metadata = { title: { default: "Shop", template: "%s | Shop" }, description: "A shop." };\nexport default function L({children}){ return <html lang="en"><body>{children}</body></html>; }`,
      "components/gallery.tsx": `export default function G(){ return <form><button formAction={() => go(1)}>Next</button></form>; }`,
      "components/search.tsx": `import Form from "next/form";\nexport default function S(){ return <Form action="/search"><input type="text" name="q" placeholder="Search for products..." className="w-full rounded-lg" /></Form>; }`,
    });
    const codes = r.findings.map((f) => f.code);
    expect(codes).not.toContain("KR003"); // metadata title
    expect(codes).not.toContain("KR004"); // metadata description
    expect(codes).not.toContain("KR030"); // formAction / next/form action
    const label = r.findings.find((f) => f.code === "KR032");
    expect(label?.fix).toContain('aria-label="Search for products"'); // not className soup
  });

  it("MCP tools registered and callable", async () => {
    const names = MCP_TOOLS.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["kelik_review", "kelik_fix", "kelik_proof"]));
    const r = await callTool("kelik_review", { files: reactSite });
    expect(r.isError).toBeFalsy();
    expect((r.data as { stack: string }).stack).toBeDefined();
    const f = await callTool("kelik_fix", { files: reactSite });
    expect((f.data as { applied: unknown[] }).applied.length).toBeGreaterThan(5);
    const p = await callTool("kelik_proof", { files: reactSite });
    expect((p.data as { verdict: string }).verdict).toContain("NOT READY");
  });
});
