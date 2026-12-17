import { mkdtempSync, mkdirSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseDesignEditCommand } from "../src/agent/design-edit.js";
import { applyDesignEditToProject } from "../src/agent/design-edit-fs.js";
import { parseChatWebsiteBrief } from "../src/agent/website-brief.js";
import { generateSite } from "../src/engine/generate.js";

const APEX = `Build a website. **Business Name:** Apex Driving Academy
**Tagline:** Your Journey. Your Freedom. Your Success.
**Location:** Manchester
**Phone:** 0161 555 0189
**Email:** hello@apexdrivingacademy.co.uk
## Services
- Beginner Driving Lessons
- Intensive Driving Courses
## Pricing
| Single Lesson (1 Hour) | £38 |
| 2-Hour Lesson | £72 |
## Pages
1. Home
2. Pricing
3. Contact Us
Headline: "Learn to Drive. Gain Confidence."`;

function project(): string {
  const gen = generateSite(parseChatWebsiteBrief(APEX, APEX));
  expect(gen.ok).toBe(true);
  const dir = mkdtempSync(join(tmpdir(), "kelik-chat-edit-"));
  for (const [rel, content] of Object.entries(gen.files)) {
    const target = join(dir, rel);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content, "utf8");
  }
  return dir;
}
const html = (dir: string) => readFileSync(join(dir, "index.html"), "utf8");

describe("chat website editing (Apex)", () => {
  it("parses EN/Roman Urdu edits", () => {
    expect(parseDesignEditCommand("price £38 se £40 kar do")?.kind).toBe("price");
    expect(parseDesignEditCommand("change the price from £38 to £40")?.kind).toBe("price");
    expect(parseDesignEditCommand("rang neela kar do")?.kind).toBe("colour");
    expect(parseDesignEditCommand('headline "Pass First Time" kar do')?.kind).toBe("text");
    expect(parseDesignEditCommand("gallery page add karo")?.kind).toBe("add-page");
    expect(parseDesignEditCommand("faq section hata do")?.kind).toBe("remove");
    expect(parseDesignEditCommand("undo karo")?.kind).toBe("undo");
  });

  it("price, colour, text, page, remove, undo — rebuilt + verified", () => {
    const dir = project();
    let r = applyDesignEditToProject(dir, "price £38 se £40 kar do");
    expect(r.ok, r.message).toBe(true);
    expect(html(dir)).toContain("£40");
    expect(r.message).toMatch(/preview:/);

    r = applyDesignEditToProject(dir, "rang neela kar do");
    expect(r.ok, r.message).toBe(true);
    expect(html(dir).toUpperCase()).toContain("#1D4ED8");

    r = applyDesignEditToProject(dir, 'headline "Pass First Time, Drive for Life" kar do');
    expect(r.ok, r.message).toBe(true);
    expect(html(dir)).toContain("Pass First Time");

    r = applyDesignEditToProject(dir, "gallery page add karo");
    expect(r.ok, r.message).toBe(true);
    expect(existsSync(join(dir, "gallery.html"))).toBe(true);

    r = applyDesignEditToProject(dir, "gallery page hata do");
    expect(r.ok, r.message).toBe(true);
    expect(existsSync(join(dir, "gallery.kelik"))).toBe(false);

    r = applyDesignEditToProject(dir, "undo karo");
    expect(r.ok, r.message).toBe(true);
    expect(existsSync(join(dir, "gallery.kelik"))).toBe(true);
  });

  it("never guesses a price", () => {
    const dir = project();
    const r = applyDesignEditToProject(dir, "price £99 kar do");
    expect(r.ok).toBe(false);
  });
});
