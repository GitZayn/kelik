import { describe, expect, it } from "vitest";
import type { Brief } from "../src/engine/brief.js";
import {
  designForBrief, designSimilarity, layoutArchetypesFor, planDesign,
} from "../src/engine/design.js";

const driving = (name: string, city: string, extra: Partial<Brief> = {}): Brief => ({
  name, type: "driving-school", tagline: "Driving lessons",
  location: { city },
  services: [
    { name: "Manual lessons", price: "£38 per hour" },
    { name: "Automatic lessons", price: "£42 per hour" },
  ],
  ...extra,
});

const RESTAURANT: Brief = {
  name: "Saffron House", type: "restaurant", tagline: "Modern Indian kitchen",
  location: { city: "Leeds" },
  services: [
    { name: "Butter Chicken", price: "£14.95" },
    { name: "Lamb Biryani", price: "£16.50" },
  ],
};
const SALON: Brief = {
  name: "Velvet Rose Salon", type: "salon", tagline: "Hair and beauty salon",
  location: { city: "Leeds" },
  services: [
    { name: "Cut and finish", price: "£45" },
    { name: "Balayage", price: "£120" },
  ],
};

describe("layout archetypes registry", () => {
  it("driving-school, restaurant and salon each have 3+ distinct archetypes", () => {
    for (const industry of ["driving-school", "restaurant", "salon-beauty"]) {
      const variants = layoutArchetypesFor(industry);
      expect(variants.length).toBeGreaterThanOrEqual(3);
      // Distinct as whole systems, not one knob at a time.
      expect(new Set(variants.map((v) => v.id)).size).toBe(variants.length);
      expect(new Set(variants.map((v) => v.hero)).size).toBeGreaterThanOrEqual(3);
      expect(new Set(variants.map((v) => v.palette.brand)).size).toBe(variants.length);
      expect(new Set(variants.map((v) => `${v.typography.heading}/${v.typography.body}`)).size)
        .toBeGreaterThanOrEqual(3);
      expect(new Set(variants.map((v) => v.shape)).size).toBeGreaterThanOrEqual(3);
      expect(new Set(variants.map((v) => v.composition)).size).toBeGreaterThanOrEqual(2);
      expect(new Set(variants.map((v) => v.imagery.treatment)).size).toBeGreaterThanOrEqual(3);
      for (const v of variants) {
        // Every composition is a full permutation of the sections.
        expect([...v.sectionOrder].sort()).toEqual(
          ["areas", "counters", "faq", "reviews", "services", "steps", "why"],
        );
        expect(v.imagery.direction.length).toBeGreaterThan(20);
        expect(v.imagery.subjects.length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("other industries also get multiple archetypes (derived systems)", () => {
    for (const industry of ["barber", "trades-home", "fitness", "generic-business"]) {
      const variants = layoutArchetypesFor(industry);
      expect(variants.length).toBeGreaterThanOrEqual(3);
      expect(new Set(variants.map((v) => v.hero)).size).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("per-brief unique design system", () => {
  it("two driving schools differ in fingerprint, hero and palette", () => {
    const a = designForBrief(driving("PassFirst Driving School", "Manchester"));
    const b = designForBrief(driving("City Wheels Driving School", "Leeds"));
    expect(a.archetype).toBe("driving-school");
    expect(b.archetype).toBe("driving-school");
    expect(a.layoutArchetype).not.toBe(b.layoutArchetype);
    expect(a.fingerprint).not.toBe(b.fingerprint);
    expect(a.layout.hero).not.toBe(b.layout.hero);
    expect(a.palette.brand).not.toBe(b.palette.brand);
    expect(designSimilarity(a, b)).toBeLessThan(0.6);
  });

  it("a spread of driving schools uses several archetypes, not one template", () => {
    const names: [string, string][] = [
      ["PassFirst Driving School", "Manchester"],
      ["City Wheels Driving School", "Leeds"],
      ["Apex Driving Academy", "Birmingham"],
      ["Calm Road Driving School", "York"],
      ["Swift Pass Driving", "London"],
      ["Northern Driving School", "Newcastle"],
      ["Green Light Driving School", "Sheffield"],
      ["RoadReady Driving School", "Liverpool"],
    ];
    const plans = names.map(([n, c]) => designForBrief(driving(n, c)));
    expect(new Set(plans.map((p) => p.layoutArchetype)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(plans.map((p) => p.fingerprint)).size).toBe(plans.length);
    expect(new Set(plans.map((p) => p.layout.hero)).size).toBeGreaterThanOrEqual(3);
  });

  it("brief signals steer the archetype (nervous vs intensive)", () => {
    const calm = designForBrief(driving("Gentle Gears", "Bath", {
      tagline: "Patient, calm lessons for nervous learners",
      description: "A gentle female instructor who builds confidence with anxious and older learners.",
    }));
    expect(calm.layoutArchetype).toBe("driving-editorial-calm");
    expect(calm.layout.hero).toBe("editorial");

    const intensive = designForBrief(driving("Rapid Pass", "Bath", {
      tagline: "Intensive crash course — pass fast",
      description: "Test ready in two weeks with motorway and advanced driving included.",
    }));
    expect(intensive.layoutArchetype).toBe("driving-full-bleed-bold");
    expect(intensive.layout.hero).toBe("full-bleed");
  });

  it("restaurant vs salon are clearly different designs", () => {
    const r = designForBrief(RESTAURANT);
    const s = designForBrief(SALON);
    expect(r.archetype).toBe("restaurant");
    expect(s.archetype).toBe("salon-beauty");
    expect(r.fingerprint).not.toBe(s.fingerprint);
    expect(r.palette.brand).not.toBe(s.palette.brand);
    expect(r.typography.heading).not.toBe(s.typography.heading);
    expect(r.imagery.subjects.join()).not.toBe(s.imagery.subjects.join());
    expect(designSimilarity(r, s)).toBeLessThan(0.35);
  });

  it("deterministic: same brief, same design system", () => {
    const brief = driving("PassFirst Driving School", "Manchester");
    expect(designForBrief(brief)).toEqual(designForBrief(brief));
    expect(planDesign(RESTAURANT)).toEqual(planDesign(RESTAURANT));
  });

  it("owner brand colours still win, archetype still chosen", () => {
    const plan = designForBrief(driving("Brand Motors Driving", "Hull", {
      brand: { primary: "#123456", accent: "#ABCDEF" },
    }));
    expect(plan.palette.brand).toBe("#123456");
    expect(plan.palette.accent).toBe("#ABCDEF");
    expect(plan.layoutArchetype).toMatch(/^driving-/);
    expect(plan.imagery.direction.length).toBeGreaterThan(20);
  });

  it("already-issued fingerprint re-varies to another archetype", () => {
    const brief = driving("PassFirst Driving School", "Manchester");
    const first = designForBrief(brief);
    const second = designForBrief({
      ...brief, design: { avoidFingerprints: [first.fingerprint] },
    });
    expect(second.fingerprint).not.toBe(first.fingerprint);
    expect(second.layoutArchetype).not.toBe(first.layoutArchetype);
  });

  it("backward compatible: existing DesignPlan fields keep their meaning", () => {
    const plan = designForBrief(RESTAURANT);
    expect(plan.palette).toEqual(expect.objectContaining({
      brand: expect.stringMatching(/^#[0-9A-F]{6}$/),
      accent: expect.stringMatching(/^#[0-9A-F]{6}$/),
      paper: expect.stringMatching(/^#[0-9A-F]{6}$/),
      ink: expect.stringMatching(/^#[0-9A-F]{6}$/),
    }));
    expect(plan.typography.heading).not.toBe("Arial");
    expect(plan.layout.sectionOrder).toContain("services");
    expect(plan.layout.cardRadius).toMatch(/px$/);
    expect(plan.layout.buttonRadius).toMatch(/px$/);
    expect(typeof plan.layout.headerDark).toBe("boolean");
    expect(plan.genericScore).toBeLessThan(40);
    expect(plan.rationale.join(" ")).toContain("Layout archetype");
  });
});
