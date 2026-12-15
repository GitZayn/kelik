import { describe, expect, it } from "vitest";
import { PAINTING_CLIENT_JS, parsePaintCommand } from "../src/agent/painting.js";
import { parseVoiceIntent, voiceInterfaceHtml } from "../src/agent/voice-interface.js";
import { parseImageRequest } from "../src/agent/image-generation.js";

// Load the exact client JS shipped in the page.
const client = new Function(
  `${PAINTING_CLIENT_JS}; return { kelikParsePaint, kelikPaintPlan };`,
)() as {
  kelikParsePaint: (t: string) => string | null;
  kelikPaintPlan: (p: string) => {
    scene: string;
    strokes: { c: string; w: number; a: number; pts: number[] }[];
  };
};

describe("realtime cursor painting", () => {
  it("parses paint commands EN + Roman Urdu", () => {
    expect(parsePaintCommand("paint a sunset")?.scene).toBe("sunset");
    expect(parsePaintCommand("Paint a sunset over the sea")?.prompt).toContain("sunset");
    expect(parsePaintCommand("draw a landscape with mountains")?.scene).toBe("landscape");
    expect(parsePaintCommand("painting banao sunset ki")?.prompt).toBeTruthy();
    expect(parsePaintCommand("sunset ki painting banao")?.scene).toBe("sunset");
    expect(parsePaintCommand("paint abstract with red and blue")?.colours).toEqual(["red", "blue"]);
    expect(parsePaintCommand("paint something")?.prompt).toBe("a sunset");
  });

  it("does not steal other commands", () => {
    expect(parsePaintCommand("open paint")).toBeNull();
    expect(parsePaintCommand("how to paint a wall")).toBeNull();
    expect(parsePaintCommand("draw a logo for my shop")).toBeNull();
    expect(parsePaintCommand("open YouTube and play Pasoori")).toBeNull();
    expect(parsePaintCommand("create a website for my bakery")).toBeNull();
  });

  it("routes as paint intent, everyday, no permission scope", () => {
    const plan = parseVoiceIntent("paint a sunset");
    expect(plan.kind).toBe("paint");
    expect(plan.scope).toBeUndefined();
    expect(parseImageRequest("make a painting of a sunset")).toBeNull();
  });

  it("client parser agrees with TS parser", () => {
    for (const t of ["paint a sunset", "sunset ki painting banao", "open paint", "hello"]) {
      expect(Boolean(client.kelikParsePaint(t))).toBe(Boolean(parsePaintCommand(t)));
    }
  });

  it("stroke plans are rich, in-bounds and deterministic per scene", () => {
    for (const prompt of [
      "a sunset", "a landscape with a house", "the sea and beach",
      "night with stars and moon", "a garden of flowers", "abstract red blue",
    ]) {
      const plan = client.kelikPaintPlan(prompt);
      expect(plan.strokes.length).toBeGreaterThan(120);
      for (const st of plan.strokes) {
        expect(st.pts.length % 2).toBe(0);
        expect(st.w).toBeGreaterThan(0);
        for (let i = 0; i < st.pts.length; i += 2) {
          expect(st.pts[i]).toBeGreaterThanOrEqual(-80);
          expect(st.pts[i]).toBeLessThanOrEqual(1080);
          expect(st.pts[i + 1]).toBeGreaterThanOrEqual(-40);
          expect(st.pts[i + 1]).toBeLessThanOrEqual(665);
        }
      }
      expect(client.kelikPaintPlan(prompt)).toEqual(plan);
    }
    expect(client.kelikPaintPlan("a sunset").scene).toBe("sunset");
    expect(client.kelikPaintPlan("abstract red blue").scene).toBe("abstract");
  });

  it("page ships canvas, brush cursor, stop and download", () => {
    const html = voiceInterfaceHtml("3.20.54");
    expect(html).toContain("kelikPaintPlan");
    expect(html).toContain("paintCanvas");
    expect(html).toContain("paintBrush");
    expect(html).toContain("Download PNG");
    expect(html).toContain("handlePaintCommand(text,!typed)");
  });
});

describe("paint anything (generate then trace)", () => {
  it("page generates first, traces, honest offline fallback", () => {
    const html = voiceInterfaceHtml("3.20.54");
    expect(html).toContain("/api/paint-image");
    expect(html).toContain("kelikTracePlan");
    expect(html).toContain("fallbackPainting");
    expect(html).toContain("offline style");
    expect(parsePaintCommand("paint a cat")?.prompt).toContain("cat");
    expect(parsePaintCommand("paint a red car on a road")?.prompt).toContain("car");
  });

  it("image route works anonymous (painting before login)", async () => {
    const { generateImageForPrompt } = await import("../src/agent/image-generation.js");
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]).toString("base64");
    let seenAuth = "unset";
    const { normalizeSettings } = await import("../src/agent/settings.js");
    const made = await generateImageForPrompt(normalizeSettings({}), "a cat, detailed painting", {
      fetchImpl: async (url, init) => {
        seenAuth = String((init.headers as Record<string, string>).authorization || "none");
        expect(url).toContain("/image/generate");
        return { ok: true, status: 200, json: async () => ({ ok: true, imageBase64: png, mimeType: "image/png" }), text: async () => "" };
      },
    });
    expect(made.ok).toBe(true);
    expect(made.route).toBe("cloudflare");
    expect(seenAuth).toBe("none");
  });
});
