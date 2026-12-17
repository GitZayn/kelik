import { describe, expect, it } from "vitest";
import {
  DESIGN_PAGE_FOCUS,
  ukPriorSectionOrder, DESIGN_PALETTES, DESIGN_STYLES,
  designForBrief, parseDesignDirection,
} from "../src/engine/design.js";
import { validateBrief } from "../src/engine/brief.js";
import { PACK_IDS } from "../src/engine/packs.js";
import { generateSite } from "../src/engine/generate.js";

/**
 * Zain's 200,000 design ideas (2026-12-16): 200 businesses x
 * 10 pages x 10 styles x 10 palettes. Kelik must USE the named
 * style/palette/page, not ignore it for the industry template.
 */
const idea = (text: string) => ({
  name: text.split(":")[0] as string,
  type: "generic-business",
  request: text,
});

describe("explicit design direction from design ideas", () => {
  it("registry covers all 10 styles, 10 palettes, 12 page focuses (10 trained + about/booking)", () => {
    expect(DESIGN_STYLES).toHaveLength(10);
    expect(Object.keys(DESIGN_PALETTES)).toHaveLength(11);
    expect(Object.keys(DESIGN_PAGE_FOCUS)).toHaveLength(12);
    // Styles are distinct systems, not one knob.
    expect(new Set(DESIGN_STYLES.map((s) => s.id)).size).toBe(10);
    expect(new Set(DESIGN_STYLES.map((s) => `${s.hero}/${s.heading}/${s.shape}`)).size)
      .toBeGreaterThanOrEqual(8);
  });

  it("bold brutalist + black/white/red is applied exactly (gym)", () => {
    const p = designForBrief(idea(
      "Gym: home page, bold brutalist style, black and white with red palette"));
    expect(p.archetype).toBe("fitness");
    expect(p.requestedStyle).toBe("bold-brutalist");
    expect(p.requestedPalette).toBe("black and white with red");
    expect(p.pageFocus).toBe("home page");
    expect(p.palette).toEqual(DESIGN_PALETTES["black and white with red"]);
    expect(p.layout.hero).toBe("bold-dark");
    expect(p.layout.cardRadius).toBe("0px");
    expect(p.typography.headingTransform).toBe("uppercase");
  });

  it("soft rounded + teal/coral + booking flow (dental)", () => {
    const p = designForBrief(idea(
      "Dental practice: booking or enquiry flow, soft rounded style, teal and coral palette"));
    expect(p.archetype).toBe("health");
    expect(p.requestedStyle).toBe("soft-rounded");
    expect(p.palette).toEqual(DESIGN_PALETTES["teal and coral"]);
    expect(p.layout.shape).toBe("pill");
    expect(p.layout.sectionOrder[0]).toBe("steps");
    expect(p.emphasis[0]).toContain("booking");
  });

  it("every style x palette combination survives designForBrief", () => {
    for (const style of DESIGN_STYLES) {
      for (const [paletteName, palette] of Object.entries(DESIGN_PALETTES)) {
        const p = designForBrief(idea(
          `Plumbing company: pricing page, ${style.label} style, ${paletteName} palette`));
        expect(p.requestedStyle).toBe(style.id);
        expect(p.requestedPalette).toBe(paletteName);
        expect(p.palette).toEqual(palette); // never hue-shifted away
        expect(p.layout.hero).toBe(style.hero);
        expect(p.pageFocus).toBe("pricing page");
      }
    }
  });

  it("every page focus leads with its own composition", () => {
    for (const page of Object.keys(DESIGN_PAGE_FOCUS)) {
      const p = designForBrief(idea(
        `Hotel: ${page}, photo-led style, forest and cream palette`));
      expect(p.archetype).toBe("hospitality-events");
      expect(p.pageFocus).toBe(page);
      // UK design priors reorder the trained focus order (home: steps -> areas first).
      expect(p.layout.sectionOrder).toEqual(ukPriorSectionOrder(page, DESIGN_PAGE_FOCUS[page]?.order ?? []));
    }
  });

  it("businesses across the 200 map to a real industry, not generic", () => {
    const cases: [string, string][] = [
      ["Web development agency", "tech"], ["Plumbing company", "trades-home"],
      ["Dental practice", "health"], ["Hair salon", "salon-beauty"],
      ["Dog grooming salon", "pet-services"], ["Gym", "fitness"],
      ["Tutoring agency", "education"], ["Law firm", "legal-professional"],
      ["Bakery", "cafe-bakery"], ["Restaurant", "restaurant"],
      ["Clothing boutique", "retail"], ["Taxi firm", "automotive-logistics"],
      ["Hotel", "hospitality-events"], ["Estate agency", "property-home"],
      ["Dairy farm", "farm-outdoor"], ["Cleaning company", "cleaning"],
      ["Barbershop", "barber"], ["Driving school", "driving-school"],
    ];
    for (const [name, archetype] of cases) {
      const p = designForBrief(idea(
        `${name}: home page, Swiss grid style, navy and amber palette`));
      expect(p.archetype, name).toBe(archetype);
    }
  });

  it("structured brief.design fields work and validate", () => {
    const v = validateBrief({
      name: "City Gym", type: "generic-business",
      design: { style: "bold brutalist style", palette: "charcoal and lime palette", pageFocus: "pricing page" },
    }, PACK_IDS);
    expect(v.ok).toBe(true);
    const p = designForBrief(v.brief!);
    expect(p.requestedStyle).toBe("bold-brutalist");
    expect(p.palette).toEqual(DESIGN_PALETTES["charcoal and lime"]);
    expect(p.pageFocus).toBe("pricing page");
  });

  it("owner brand colour still wins over a named palette", () => {
    const p = designForBrief({
      ...idea("Gym: home page, bold brutalist style, black and white with red palette"),
      brand: { primary: "#123456" },
    });
    expect(p.palette.brand).toBe("#123456");
    expect(p.requestedStyle).toBe("bold-brutalist");
  });

  it("ordinary brief words do not trigger a style by accident", () => {
    const dir = parseDesignDirection({
      name: "Warm Welcome Cleaning", type: "generic-business",
      description: "A warm, soft, rounded service with photo-led reviews",
    });
    expect(dir.style).toBeUndefined();
    expect(dir.paletteName).toBeUndefined();
  });

  it("generated site carries the requested palette and type", () => {
    const g = generateSite({
      name: "Iron Gym", type: "generic-business",
      request: "Gym: home page, bold brutalist style, black and white with red palette",
      contact: { phone: "07700 900123" },
      services: [{ name: "Membership", price: "£30 per month" }],
    });
    expect(g.design?.requestedStyle).toBe("bold-brutalist");
    expect(g.files["design.json"]).toContain("bold-brutalist");
    expect(g.files["design.json"]).toContain("#D92323");
    expect(g.files["layouts/main.kelik"]).toContain("Archivo");
  });
});
