/**
 * Brief Builder tests (spec 3.11): image sniffing, form→brief
 * mapping, contrast warnings, the shared progress model, the
 * full generate pipeline with real photos, and the localhost
 * server round-trip.
 */

import { deflateSync } from "node:zlib";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  assessContrast,
  computeBriefProgress,
  formToBrief,
  runBriefPipeline,
  safePhotoName,
  sniffImage,
  startBriefServer,
  suggestAlt,
  validateForm,
  type BriefFormInput,
} from "../src/brief-builder/index.js";

/* Minimal valid PNG encoder (truecolour, no filtering tricks). */
function crc32(buf: Buffer): number {
  let table = crc32.table as number[] | undefined;
  if (!table) {
    table = [];
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table.push(c >>> 0);
    }
    crc32.table = table;
  }
  let crc = 0xffffffff;
  for (const byte of buf) crc = (table[(crc ^ byte) & 0xff] as number) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
crc32.table = undefined as number[] | undefined;

function makePng(width: number, height: number, rgb: [number, number, number]): Uint8Array {
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolour
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x += 1) {
    row[1 + x * 3] = rgb[0];
    row[2 + x * 3] = rgb[1];
    row[3 + x * 3] = rgb[2];
  }
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", ihdr),
      chunk("IDAT", deflateSync(raw)),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}

const gymForm: BriefFormInput = {
  name: "Pulse Fitness",
  type: "generic-business",
  tagline: "Stronger every week",
  city: "Leeds",
  areas: ["Headingley", "Roundhay"],
  phone: "07700 900456",
  whatsapp: "07700 900456",
  email: "hello@pulsefitness.example",
  hoursText: "Monday to Saturday, 6am to 10pm",
  services: [
    { name: "Monthly membership", price: "£30 per month", description: "Full gym access, no contract" },
    { name: "Personal training", price: "£35 per session", description: "One-to-one coaching" },
  ],
  photos: [],
  reviews: [{ author: "Sarah", text: "Brilliant gym, staff really care.", rating: 5 }],
  brand: { primary: "#0B6E4F", accent: "#B45309", background: "#FFFFFF", ink: "#14213D" },
  tone: "friendly",
  effects: { particles: true, reveal: true, parallax: true, gradient: true },
};

describe("image sniffing", () => {
  it("accepts a real PNG and reads its dimensions", () => {
    const sniffed = sniffImage(makePng(24, 16, [10, 110, 79]));
    expect(sniffed?.kind).toBe("png");
    expect(sniffed?.width).toBe(24);
    expect(sniffed?.height).toBe(16);
  });

  it("rejects a renamed non-image (text file with .jpg name)", () => {
    const fake = new TextEncoder().encode("this is not a jpeg at all, honest");
    expect(sniffImage(fake)).toBeNull();
  });

  it("rejects SVG (script-carrying format)", () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(sniffImage(svg)).toBeNull();
  });

  it("builds safe filenames with the sniffed extension", () => {
    expect(safePhotoName("../../etc/passwd.jpg", 0, "png")).not.toContain("/");
    expect(safePhotoName("IMG_2041.JPG", 2, "jpg")).toBe("photo-3.jpg");
    expect(safePhotoName("team-at-work.png", 0, "png")).toBe("team-at-work-1.png");
  });

  it("suggests alt text from filenames", () => {
    expect(suggestAlt("team-at-work.jpg")).toBe("Team at work");
    expect(suggestAlt("IMG_2041.jpg", "Pulse Fitness")).toBe("Pulse Fitness photo");
  });
});

describe("form mapping", () => {
  it("never invents prices: noPrices drops them, empty stays empty", () => {
    const brief = formToBrief({ ...gymForm, noPrices: true }, []);
    expect(brief.services?.every((s) => s.price === undefined)).toBe(true);
    const withPrices = formToBrief(gymForm, []);
    expect(withPrices.services?.[0]?.price).toBe("£30 per month");
  });

  it("validates end-to-end with plain diagnostics", () => {
    // Nothing is required: a blank name defaults, only the
    // typed-wrong email fails, with a plain diagnostic.
    const bad = validateForm({ ...gymForm, name: "", email: "not-an-email" }, []);
    expect(bad.ok).toBe(false);
    expect(bad.diagnostics.some((d) => d.plain.includes("business name"))).toBe(false);
    expect(bad.diagnostics.some((d) => d.plain.toLowerCase().includes("email"))).toBe(true);
    const blankName = validateForm({ ...gymForm, name: "" }, []);
    expect(blankName.ok).toBe(true);
    const good = validateForm(gymForm, []);
    expect(good.ok).toBe(true);
  });

  it("warns on a colour pair that fails contrast", () => {
    const bad = assessContrast({ primary: "#FFE600", accent: "#B45309", background: "#FFFFFF", ink: "#FFFFFF" });
    expect(bad.ok).toBe(false);
    expect(bad.warning).not.toBeNull();
    const good = assessContrast({ primary: "#0B6E4F", accent: "#B45309", background: "#FFFFFF", ink: "#14213D" });
    expect(good.ok).toBe(true);
    expect(good.warning).toBeNull();
  });
});

describe("shared progress model", () => {
  it("tracks onboarding steps 2–5 and the next action", () => {
    const empty = computeBriefProgress({});
    expect(empty.percent).toBe(0);
    expect(empty.readyToCreate).toBe(false);
    expect(empty.nextAction).toContain("business name");
    const ready = computeBriefProgress({
      name: "Pulse Fitness", type: "generic-business", phone: "07700 900456",
      services: [{ name: "Membership" }], photoCount: 2, visited: ["business", "services", "photos-reviews"],
    });
    expect(ready.readyToCreate).toBe(true);
    expect(ready.sections.map((s) => s.onboardingStep)).toEqual([2, 3, 4, 5]);
    expect(ready.percent).toBeGreaterThan(50);
  });
});

describe("pipeline round-trip", () => {
  it("form + 3 photos → brief validates → site builds, verifies, QA clean", async () => {
    const outBase = mkdtempSync(path.join(tmpdir(), "kelik-brief-"));
    const result = await runBriefPipeline({
      form: gymForm,
      photos: [
        { name: "gym-floor.png", alt: "Members training on the gym floor", bytes: makePng(48, 32, [11, 110, 79]) },
        { name: "weights-area.png", alt: "Free weights area", hero: true, bytes: makePng(48, 32, [20, 33, 61]) },
        { name: "class.png", alt: "Morning spin class", bytes: makePng(48, 32, [180, 83, 9]) },
      ],
      outBase,
    });
    expect(result.photoErrors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.projectDir).not.toBeNull();
    const dir = result.projectDir as string;
    // Hero photo is first in the brief.
    const briefJson = JSON.parse(readFileSync(path.join(dir, "brief.json"), "utf8")) as {
      photos: { src: string }[];
      effects?: Record<string, boolean>;
    };
    expect(briefJson.photos[0]?.src).toContain("weights-area");
    expect(briefJson.effects?.particles).toBe(true);
    // Real photos referenced, no placeholder SVGs left.
    const home = readFileSync(path.join(dir, "dist", "index.html"), "utf8");
    expect(home).toContain("weights-area");
    expect(home).not.toContain("Placeholder image");
    expect(existsSync(path.join(dir, "assets", path.basename(briefJson.photos[0]?.src as string)))).toBe(true);
    // Every page verified; QA has no failures.
    expect(result.pages.length).toBeGreaterThan(1);
    expect(result.pages.every((p) => p.verified)).toBe(true);
    expect(result.qa?.fail).toBe(0);
    // Effects were injected and the page still verifies.
    expect(result.effectsApplied).toContain("particles");
    expect(result.effectsApplied).toContain("reveal");
  });

  it("rejects a fake photo and keeps going with the real ones", async () => {
    const outBase = mkdtempSync(path.join(tmpdir(), "kelik-brief-"));
    const result = await runBriefPipeline({
      form: gymForm,
      photos: [
        { name: "evil.jpg", alt: "nope", bytes: new TextEncoder().encode("not an image, just text pretending") },
        { name: "real.png", alt: "Real photo", bytes: makePng(16, 16, [1, 2, 3]) },
      ],
      outBase,
    });
    expect(result.photoErrors.length).toBe(1);
    expect(result.photoErrors[0]).toContain("evil.jpg");
    expect(result.ok).toBe(true);
    expect(result.photos.length).toBe(1);
  });
});

describe("localhost server", () => {
  it("serves the wizard, progress, generate and preview", async () => {
    const outBase = mkdtempSync(path.join(tmpdir(), "kelik-brief-srv-"));
    const { server, url } = await startBriefServer({ port: 0, outBase });
    try {
      const home = await fetch(`${url}/`);
      expect(home.status).toBe(200);
      expect(await home.text()).toContain("Create your website");

      const progress = await fetch(`${url}/api/progress`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ draft: { name: "Pulse Fitness", type: "generic-business" } }),
      });
      const progressJson = (await progress.json()) as { readyToCreate: boolean };
      expect(progressJson.readyToCreate).toBe(true);

      const png = Buffer.from(makePng(32, 24, [11, 110, 79])).toString("base64");
      const generated = await fetch(`${url}/api/generate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          form: gymForm,
          photos: [{ name: "gym.png", alt: "Gym floor", hero: true, dataUrl: `data:image/png;base64,${png}` }],
          logo: null,
        }),
      });
      const result = (await generated.json()) as { ok: boolean; slug: string };
      expect(result.ok).toBe(true);

      const preview = await fetch(`${url}/preview/${result.slug}/index.html`);
      expect(preview.status).toBe(200);
      expect(await preview.text()).toContain("Pulse Fitness");

      const traversal = await fetch(`${url}/preview/${result.slug}/../brief.json`);
      expect(traversal.status).not.toBe(200);
    } finally {
      server.close();
    }
  });
});
