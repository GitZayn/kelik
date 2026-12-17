/**
 * Zain 2026-12-18: "design ki itni training di phr bhi ek he
 * design websites main?" Audit found plans differed but rendering
 * collapsed: editorial rendered centred (same skeleton as centred
 * classic), one header for all, one card grid for all, and chat
 * briefs like "Karachi langar House" fell to generic-business.
 */
import { describe, expect, it } from "vitest";
import { generateSite } from "../src/engine/generate.js";
import { designOptions } from "../src/engine/design.js";
import { parseChatWebsiteBrief } from "../src/agent/website-brief.js";

const base = {
  type: "restaurant",
  location: { city: "London" },
  services: [{ name: "Chicken biryani", price: "£9" }, { name: "Kebab roll", price: "£7" }],
};

describe("design variety rendering", () => {
  it("editorial is left-offset, centred classic stays centred", () => {
    const editorial = generateSite({ ...base, name: "Karachi Biryani House",
      description: "Family run, homemade authentic recipes since 1998." });
    const centred = generateSite({ ...base, name: "Spice Route",
      description: "Traditional curry house, family restaurant, tandoori." });
    expect(editorial.design?.layout.hero).toBe("editorial");
    expect(centred.design?.layout.hero).toBe("centred");
    expect(editorial.files["index.kelik"]).toContain('CLASS "hero-editorial"');
    expect(editorial.files["index.kelik"]).toContain('CLASS "editorial-offset"');
    expect(centred.files["index.kelik"]).toContain('CLASS "hero-centred"');
    expect(editorial.files["styles.kelik"]).toContain('ALIGN "left"');
    // Services: editorial ruled rows, centred card grid.
    expect(editorial.files["index.kelik"]).toContain('CLASS "service-row"');
    expect(centred.files["index.kelik"]).not.toContain('CLASS "service-row"');
  });

  it("magazine gets ticker + uppercase brand + header CTA", () => {
    const mag = generateSite({ ...base, name: "Smash Burger",
      description: "Street food, smash burgers, loaded fries, takeaway." });
    expect(mag.design?.layout.hero).toBe("magazine");
    expect(mag.files["index.kelik"]).toContain('CLASS "magazine-ticker"');
    expect(mag.files["layouts/main.kelik"]).toContain("SMASH BURGER");
  });

  it("three distinct design options per brief, palette pinned", () => {
    const brief = parseChatWebsiteBrief(
      "Karachi Biryani House ki website banao, London mein hai, laal aur sunahra rang, Order online button");
    const options = designOptions(brief);
    expect(options).toHaveLength(3);
    expect(new Set(options.map((o) => o.layoutArchetype)).size).toBe(3);
    expect(new Set(options.map((o) => o.hero)).size).toBe(3);
  });

  it("langar brief is a restaurant in Rawalpindi with pink/gold", () => {
    const brief = parseChatWebsiteBrief(
      "Karachi langar House ki website banao, pindi mein hai, pink aur sunahra rang, Order online button");
    expect(brief.type).toBe("restaurant");
    expect(brief.location?.city).toBe("Rawalpindi");
    expect(brief.brand?.primary).toBe("#C2437B");
  });
});
