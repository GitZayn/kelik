/**
 * Zain PC 2026-12-17: long master-prompt brief (Apex Driving
 * Academy, 12 pages, price table, hex palette) failed generic
 * on 3.20.69. A long brief is a build order: parse business /
 * services / prices / pages / colours, build every page,
 * verify brief facts landed on the pages.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { parseChatWebsiteBrief } from "../src/agent/website-brief.js";
import { generateSite, buildProject } from "../src/engine/index.js";
import { parseVoiceIntent } from "../src/agent/voice-interface.js";

const require = createRequire(import.meta.url);
const { executePlan } = require("../desktop/execute.cjs");

const APEX = `Act as a senior UI/UX designer, award-winning web developer. Your task is to design and develop a premium, modern, fully responsive, production-quality website for a UK driving school. Do not create a generic template.

## 1. Business Information
**Business Name:** Apex Driving Academy
**Tagline:** Your Journey. Your Freedom. Your Success.
**Location:** Manchester, Greater Manchester, United Kingdom
**Phone:** 0161 555 0189
**Email:** hello@apexdrivingacademy. co. uk
**Address:** 125 Oxford Road, Manchester, M1 7DU
**Business Hours:** Monday-Saturday, 8:00 AM-7:00 PM. Sunday: Closed.

## 2. Services
- Beginner Driving Lessons
- Intensive Driving Courses
- Automatic Driving Lessons
- Manual Driving Lessons
- Refresher Driving Lessons
- Nervous Driver Lessons
- Pass Plus Training
- Mock Driving Tests
- Motorway Driving Lessons

## 3. Pricing
| Service | Price |
|---|---:|
| Single Lesson (1 Hour) | £38 |
| 2-Hour Lesson | £72 |
| 10-Hour Package | £350 |
| 20-Hour Package | £680 |
| Intensive Course | From £499 |
| Mock Driving Test | £45 |

## 4. Website Design Direction
**Colour palette:**
- Primary: Deep Navy (#101D35)
- Secondary: Electric Blue (#2878FF)
- Accent: Warm Orange (#FF9B45)
- Background: White (#FFFFFF)
- Light Sections: #F4F7FC
- Text: #202B3C
Typography: Manrope, Inter or Plus Jakarta Sans.

## 5. Website Pages
1. Home
2. About Us
3. Driving Lessons
4. Automatic Driving Lessons
5. Manual Driving Lessons
6. Intensive Courses
7. Pricing
8. Areas We Cover
9. Contact Us
10. Privacy Policy
11. Terms & Conditions
12. Cancellation & Refund Policy

Areas We Cover:
- Salford
- Trafford
- Didsbury
- Stockport
- Oldham
- Eccles
- Stretford
- Chorlton

Headline: "Learn to Drive. Gain Confidence. Pass with Confidence."
Primary CTA: Book Your First Lesson
Do not create fake payment processing or pretend bookings have been confirmed.`;

describe("long master-prompt brief (Apex)", () => {
  it("routes to create-website, never generic/payment", () => {
    expect(parseVoiceIntent(APEX).kind).toBe("create-website");
  });

  it("parses business, services, prices, pages, colours", () => {
    const brief = parseChatWebsiteBrief(APEX, APEX);
    expect(brief.name).toBe("Apex Driving Academy");
    expect(brief.type).toBe("driving-school");
    expect(brief.tagline).toMatch(/Your Journey/);
    expect(brief.location?.city).toBe("Manchester");
    expect(brief.location?.areas).toContain("Salford");
    expect(brief.contact?.phoneDisplay).toBe("0161 555 0189");
    expect(brief.contact?.email).toBe("hello@apexdrivingacademy.co.uk");
    expect(brief.contact?.address).toMatch(/125 Oxford Road/);
    expect(brief.services?.length).toBe(9);
    expect(brief.pricingPlans?.length).toBe(6);
    expect(brief.pricingPlans?.[0]).toMatchObject({ price: "£38" });
    expect(brief.pricingPlans?.[4]?.price).toBe("From £499");
    expect(brief.brand?.primary).toBe("#101D35");
    expect(brief.brand?.accent).toBe("#FF9B45");
    expect(brief.pages?.length).toBe(12);
    expect(brief.hero?.headline).toMatch(/Learn to Drive/);
  });

  it("builds all 12 pages, facts on pages", () => {
    const gen = generateSite(parseChatWebsiteBrief(APEX, APEX));
    expect(gen.ok).toBe(true);
    const build = buildProject(gen.files);
    expect(build.ok).toBe(true);
    const paths = build.pages.map((p) => p.path);
    for (const page of ["index.html", "about-us.html", "driving-lessons.html",
      "automatic-driving-lessons.html", "manual-driving-lessons.html",
      "intensive-courses.html", "pricing.html", "areas-we-cover.html",
      "contact-us.html", "privacy-policy.html", "terms-and-conditions.html",
      "cancellation-and-refund-policy.html"])
      expect(paths).toContain(page);
    const html = build.pages.map((p) => p.result.html ?? "").join("\n");
    expect(html).toContain("Apex Driving Academy");
    expect(html).toContain("£38");
    expect(html).toContain("£350");
    expect(html.toUpperCase()).toContain("#101D35");
  });

  it("executePlan builds in Documents with progress, no generic fail", async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "kelik-apex-"));
    const progress: string[] = [];
    const result = await executePlan(
      { kind: "create-website", request: APEX, target: APEX },
      { home, narrate: (m: string) => progress.push(m) });
    expect(result.ok).toBe(true);
    expect(result.message).toMatch(/Apex Driving Academy/);
    expect(result.message).toMatch(/brief facts on pages \d+\/\d+/);
    expect(progress.length).toBeGreaterThanOrEqual(2);
    const dir = path.join(home, "Documents", "Kelik Websites", "apex-driving-academy");
    expect(fs.existsSync(path.join(dir, "index.html"))).toBe(true);
    expect(fs.existsSync(path.join(dir, "pricing.html"))).toBe(true);
    expect(fs.readdirSync(dir).filter((f) => f.endsWith(".html")).length)
      .toBeGreaterThanOrEqual(12);
  }, 60000);
});
