import { describe, expect, it } from "vitest";
import { generateSite } from "../src/engine/generate.js";
import { designForBrief, designSimilarity, DESIGN_PRIORS } from "../src/engine/design.js";
import { validateBrief } from "../src/engine/brief.js";
import { PACK_IDS } from "../src/engine/packs.js";

const RESTAURANT = {
  name: "Saffron House", type: "restaurant", tagline: "Modern Indian kitchen",
  location: { city: "Leeds" }, contact: { phone: "0113 496 0000" },
  services: [
    { name: "Butter Chicken", price: "£14.95", description: "Creamy tomato makhani" },
    { name: "Lamb Biryani", price: "£16.50", description: "Sealed and slow-cooked" },
  ],
};
const PLUMBER = {
  name: "Aire Valley Plumbing", type: "trades", tagline: "Boiler repair and bathrooms",
  location: { city: "Leeds", areas: ["Headingley", "Roundhay"] },
  contact: { phone: "07700 900123" },
  services: [
    { name: "Boiler repair", price: "£85", description: "Same-week callouts" },
    { name: "Bathroom fitting", price: "£2,400", description: "Full refits" },
  ],
};
const BARBER = {
  name: "Kings Cut Barbers", type: "generic-business", tagline: "Fades, shaves, walk-ins",
  location: { city: "Bradford" }, contact: { phone: "01274 496000" },
  services: [
    { name: "Skin fade", price: "£18", description: "Sharp finish" },
    { name: "Hot towel shave", price: "£15", description: "Traditional shave" },
  ],
};

describe("design-thinking stage", () => {
  it("different industries get clearly different designs", () => {
    const r = generateSite(RESTAURANT);
    const p = generateSite(PLUMBER);
    const b = generateSite(BARBER);
    expect(r.design?.archetype).toBe("restaurant");
    expect(p.design?.archetype).toBe("trades-home");
    expect(b.design?.archetype).toBe("barber");
    const prints = new Set([r.design?.fingerprint, p.design?.fingerprint, b.design?.fingerprint]);
    expect(prints.size).toBe(3);
    // Not the old one-template output.
    for (const g of [r, p, b]) {
      expect(g.design?.palette.brand).not.toBe("#0B57D0");
      expect(g.design?.typography.heading).not.toBe("Arial");
      expect(g.files["design.json"]).toContain(g.design?.fingerprint as string);
      expect(g.files["layouts/main.kelik"]).toContain(g.design?.typography.heading as string);
    }
    expect(r.design?.layout.hero).toBe("centred");
    expect(b.design?.layout.hero).toBe("dark-band");
    expect(designSimilarity(r.design!, p.design!)).toBeLessThan(0.5);
  });

  it("same industry, different businesses: different design", () => {
    const a = generateSite(RESTAURANT);
    const c = generateSite({ ...RESTAURANT, name: "Olive Grove", location: { city: "York" } });
    expect(a.design?.fingerprint).not.toBe(c.design?.fingerprint);
  });

  it("already-issued fingerprint is re-varied, never repeated", () => {
    const first = generateSite(PLUMBER);
    const second = generateSite({
      ...PLUMBER,
      design: { avoidFingerprints: [first.design?.fingerprint as string] },
    });
    expect(second.design?.fingerprint).not.toBe(first.design?.fingerprint);
    expect(second.design?.referenceMode).toBe(false);
  });

  it("reference mode is the explicit allowed match", () => {
    const ref = generateSite(RESTAURANT);
    const matched = generateSite({
      ...PLUMBER,
      design: {
        reference: {
          fingerprint: ref.design?.fingerprint,
          palette: ref.design?.palette,
          headingFont: ref.design?.typography.heading,
          hero: ref.design?.layout.hero,
        },
      },
    });
    expect(matched.design?.referenceMode).toBe(true);
    expect(matched.design?.fingerprint).toBe(ref.design?.fingerprint);
    expect(matched.design?.palette.brand).toBe(ref.design?.palette.brand);
  });

  it("owner brand colour still wins over the plan", () => {
    const g = generateSite({ ...RESTAURANT, brand: { primary: "#123456" } });
    expect(g.files["kelik.json"]).toContain("#123456");
  });

  it("dataset priors nudge emphasis with rationale", () => {
    const g = generateSite(PLUMBER);
    expect(DESIGN_PRIORS["trades-home"]?.n).toBeGreaterThanOrEqual(25);
    expect(g.design?.rationale.join(" ")).toContain("Dataset check (WebSight sample");
    expect(g.design?.emphasis.join(" ")).toContain("photo gallery");
  });

  it("deterministic: same brief, same design", () => {
    const brief = validateBrief(RESTAURANT, PACK_IDS).brief!;
    expect(designForBrief(brief).fingerprint).toBe(designForBrief(brief).fingerprint);
  });
});

describe("synthetic design briefs (labelled synthetic)", () => {
  it("archetype + uniqueness on generated briefs", async () => {
    const fs = await import("node:fs");
    const rows = fs.readFileSync(new URL("../model/synthetic-design-briefs.jsonl", import.meta.url), "utf8")
      .trim().split("\n").map((l) => JSON.parse(l));
    let correct = 0; const prints = new Set<string>();
    for (const row of rows) {
      expect(row.source).toBe("synthetic");
      const g = generateSite(row.brief);
      if (g.design?.archetype === row.expectedArchetype) correct += 1;
      prints.add(g.design?.fingerprint as string);
    }
    expect(correct / rows.length).toBeGreaterThanOrEqual(0.9);
    expect(prints.size).toBe(rows.length);
  });
});
