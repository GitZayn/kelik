/**
 * Figma import (spec 3.16): URL parsing, token handling,
 * node mapping, and a full import → build → verify run over
 * a mocked Figma API. No network: fetch is injected.
 */

import { describe, expect, it } from "vitest";

import {
  FigmaClient,
  FigmaError,
  MISSING_TOKEN_MESSAGE,
  figmaTokenFilePath,
  parseFigmaFileKey,
  resolveFigmaToken,
  type FetchFn,
} from "../src/figma/client.js";
import { mapFigmaFile } from "../src/figma/map.js";
import { importFigma } from "../src/figma/import.js";
import { buildProject } from "../src/engine/project-io.js";
import { qaProjectFiles } from "../src/engine/qa.js";
import { verifyDocument } from "../src/verify.js";
import type { FigmaFileResponse, FigmaNode } from "../src/figma/types.js";

/* ------------------------------------------------------------------ */
/* Fixture: a landing page as the Figma API returns it                 */
/* ------------------------------------------------------------------ */

function solid(r: number, g: number, b: number, a = 1) {
  return { type: "SOLID", color: { r, g, b, a } };
}

const INK = solid(0.08, 0.13, 0.24); // #14213D-ish
const BRAND = solid(0.04, 0.43, 0.31); // green
const PAPER = solid(1, 1, 1);
const MIST = solid(0.95, 0.97, 0.95);

function text(id: string, name: string, characters: string, size: number, weight = 400, fill = INK, align = "LEFT"): FigmaNode {
  return {
    id,
    name,
    type: "TEXT",
    characters,
    fills: [fill],
    style: { fontFamily: "Inter", fontSize: size, fontWeight: weight, lineHeightPx: Math.round(size * 1.3), textAlignHorizontal: align },
  };
}

const FIXTURE: FigmaFileResponse = {
  name: "Bright Smiles Landing",
  document: {
    id: "0:0",
    name: "Document",
    type: "DOCUMENT",
    children: [
      {
        id: "0:1",
        name: "Page 1",
        type: "CANVAS",
        children: [
          {
            id: "1:1",
            name: "Home",
            type: "FRAME",
            layoutMode: "VERTICAL",
            fills: [PAPER],
            absoluteBoundingBox: { x: 0, y: 0, width: 1440, height: 2200 },
            children: [
              {
                id: "1:2",
                name: "Navbar",
                type: "FRAME",
                layoutMode: "HORIZONTAL",
                itemSpacing: 32,
                paddingTop: 16,
                paddingBottom: 16,
                paddingLeft: 40,
                paddingRight: 40,
                fills: [PAPER],
                absoluteBoundingBox: { x: 0, y: 0, width: 1440, height: 72 },
                children: [
                  text("1:3", "Logo", "Bright Smiles", 22, 800),
                  text("1:4", "Nav link", "Home", 16),
                  text("1:5", "Nav link", "Services", 16),
                  text("1:6", "Nav link", "Contact", 16),
                  {
                    id: "1:7",
                    name: "Button / Book",
                    type: "FRAME",
                    layoutMode: "HORIZONTAL",
                    cornerRadius: 999,
                    fills: [BRAND],
                    absoluteBoundingBox: { x: 1180, y: 16, width: 180, height: 44 },
                    children: [text("1:8", "Label", "Book a visit", 16, 700, PAPER, "CENTER")],
                  },
                ],
              },
              {
                id: "2:1",
                name: "Hero",
                type: "FRAME",
                layoutMode: "VERTICAL",
                itemSpacing: 20,
                paddingTop: 72,
                paddingBottom: 72,
                paddingLeft: 40,
                paddingRight: 40,
                fills: [MIST],
                absoluteBoundingBox: { x: 0, y: 72, width: 1440, height: 520 },
                children: [
                  text("2:2", "Eyebrow", "DENTISTRY IN LEEDS", 14, 700, BRAND),
                  text("2:3", "Headline", "Gentle dentistry, honest prices", 56, 800),
                  text("2:4", "Subcopy", "Check-ups, whitening and implants with clear prices agreed before we start. Evening appointments available.", 19),
                  {
                    id: "2:5",
                    name: "Button / Primary",
                    type: "FRAME",
                    layoutMode: "HORIZONTAL",
                    cornerRadius: 999,
                    fills: [BRAND],
                    absoluteBoundingBox: { x: 40, y: 420, width: 220, height: 52 },
                    children: [text("2:6", "Label", "See our prices", 17, 700, PAPER, "CENTER")],
                  },
                  {
                    id: "2:7",
                    name: "Hero photo",
                    type: "RECTANGLE",
                    fills: [{ type: "IMAGE", imageRef: "abc123" }],
                    cornerRadius: 16,
                    absoluteBoundingBox: { x: 40, y: 500, width: 900, height: 420 },
                  },
                ],
              },
              {
                id: "3:1",
                name: "Services",
                type: "FRAME",
                layoutMode: "VERTICAL",
                itemSpacing: 24,
                paddingTop: 64,
                paddingBottom: 64,
                paddingLeft: 40,
                paddingRight: 40,
                fills: [PAPER],
                absoluteBoundingBox: { x: 0, y: 592, width: 1440, height: 560 },
                children: [
                  text("3:2", "Section title", "Popular treatments", 34, 800),
                  {
                    id: "3:3",
                    name: "Card row",
                    type: "FRAME",
                    layoutMode: "HORIZONTAL",
                    itemSpacing: 24,
                    absoluteBoundingBox: { x: 40, y: 700, width: 1360, height: 260 },
                    children: [
                      {
                        id: "3:4",
                        name: "Card / Check-up",
                        type: "FRAME",
                        layoutMode: "VERTICAL",
                        itemSpacing: 12,
                        paddingTop: 24,
                        paddingBottom: 24,
                        paddingLeft: 24,
                        paddingRight: 24,
                        cornerRadius: 16,
                        fills: [PAPER],
                        strokes: [solid(0.89, 0.91, 0.94)],
                        strokeWeight: 1,
                        effects: [{ type: "DROP_SHADOW", radius: 18, offset: { x: 0, y: 6 }, color: { r: 0, g: 0, b: 0, a: 0.12 } }],
                        absoluteBoundingBox: { x: 40, y: 700, width: 430, height: 260 },
                        children: [
                          text("3:5", "Card title", "Check-up & clean", 22, 700),
                          text("3:6", "Card body", "A full check-up with X-rays and a scale and polish.", 16),
                          text("3:7", "Price", "£49", 20, 800, BRAND),
                        ],
                      },
                      {
                        id: "3:8",
                        name: "Card / Whitening",
                        type: "FRAME",
                        layoutMode: "VERTICAL",
                        itemSpacing: 12,
                        paddingTop: 24,
                        paddingBottom: 24,
                        paddingLeft: 24,
                        paddingRight: 24,
                        cornerRadius: 16,
                        fills: [PAPER],
                        strokes: [solid(0.89, 0.91, 0.94)],
                        strokeWeight: 1,
                        effects: [{ type: "DROP_SHADOW", radius: 18, offset: { x: 0, y: 6 }, color: { r: 0, g: 0, b: 0, a: 0.12 } }],
                        absoluteBoundingBox: { x: 494, y: 700, width: 430, height: 260 },
                        children: [
                          text("3:9", "Card title", "Teeth whitening", 22, 700),
                          text("3:10", "Card body", "One visit, a take-home kit, and results that last.", 16),
                          text("3:11", "Price", "£199", 20, 800, BRAND),
                        ],
                      },
                      {
                        id: "3:12",
                        name: "Card / Implants",
                        type: "FRAME",
                        layoutMode: "VERTICAL",
                        itemSpacing: 12,
                        paddingTop: 24,
                        paddingBottom: 24,
                        paddingLeft: 24,
                        paddingRight: 24,
                        cornerRadius: 16,
                        fills: [PAPER],
                        strokes: [solid(0.89, 0.91, 0.94)],
                        strokeWeight: 1,
                        effects: [{ type: "DROP_SHADOW", radius: 18, offset: { x: 0, y: 6 }, color: { r: 0, g: 0, b: 0, a: 0.12 } }],
                        absoluteBoundingBox: { x: 948, y: 700, width: 430, height: 260 },
                        children: [
                          text("3:13", "Card title", "Dental implants", 22, 700),
                          text("3:14", "Card body", "A fixed replacement that looks and feels like your own tooth.", 16),
                          text("3:15", "Price", "From £1,450", 20, 800, BRAND),
                        ],
                      },
                    ],
                  },
                ],
              },
              {
                id: "4:1",
                name: "Promo band",
                type: "FRAME",
                layoutMode: "VERTICAL",
                paddingTop: 48,
                paddingBottom: 48,
                paddingLeft: 40,
                paddingRight: 40,
                fills: [
                  {
                    type: "GRADIENT_RADIAL",
                    gradientStops: [
                      { position: 0, color: { r: 0.1, g: 0.35, b: 0.25, a: 1 } },
                      { position: 1, color: { r: 0.04, g: 0.2, b: 0.14, a: 1 } },
                    ],
                  },
                ],
                absoluteBoundingBox: { x: 0, y: 1152, width: 1440, height: 240 },
                children: [
                  text("4:2", "Promo title", "New patients: check-up and clean £49", 30, 800, PAPER, "CENTER"),
                  { id: "4:3", name: "Sparkle vector", type: "VECTOR", absoluteBoundingBox: { x: 700, y: 1200, width: 40, height: 40 } },
                ],
              },
              {
                id: "5:1",
                name: "Footer",
                type: "FRAME",
                layoutMode: "VERTICAL",
                itemSpacing: 8,
                paddingTop: 40,
                paddingBottom: 32,
                paddingLeft: 40,
                paddingRight: 40,
                fills: [INK],
                absoluteBoundingBox: { x: 0, y: 1392, width: 1440, height: 200 },
                children: [
                  text("5:2", "Footer line", "Bright Smiles Dental · 12 High Street, Leeds · 0113 496 0000", 15, 400, PAPER),
                  text("5:3", "Footer hours", "Open Monday to Saturday, 8am to 6pm", 15, 400, PAPER),
                ],
              },
            ],
          },
        ],
      },
    ],
  },
};

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64",
);

function mockFetch(calls: { url: string; token: string | null }[]): FetchFn {
  return async (url, init) => {
    calls.push({ url, token: init?.headers?.["X-Figma-Token"] ?? null });
    if (url.includes("/v1/files/")) {
      return { ok: true, status: 200, json: async () => FIXTURE, arrayBuffer: async () => new ArrayBuffer(0) };
    }
    if (url.includes("/v1/images/")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ images: { "2:7": "https://figma-cdn.example/hero.png" } }),
        arrayBuffer: async () => new ArrayBuffer(0),
      };
    }
    if (url.includes("figma-cdn.example")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({}),
        arrayBuffer: async () => PNG_1X1.buffer.slice(PNG_1X1.byteOffset, PNG_1X1.byteOffset + PNG_1X1.byteLength) as ArrayBuffer,
      };
    }
    return { ok: false, status: 404, json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) };
  };
}

/* ------------------------------------------------------------------ */

describe("figma file key parsing", () => {
  it("parses design and file URLs and bare keys", () => {
    expect(parseFigmaFileKey("https://www.figma.com/design/AbC123xYz9/Bright-Smiles?node-id=1-2")).toBe("AbC123xYz9");
    expect(parseFigmaFileKey("https://www.figma.com/file/AbC123xYz9/Old-Name")).toBe("AbC123xYz9");
    expect(parseFigmaFileKey("AbC123xYz9")).toBe("AbC123xYz9");
  });

  it("rejects input with no key, plainly", () => {
    expect(() => parseFigmaFileKey("https://example.com/nope")).toThrow(/file key/);
  });
});

describe("figma token handling", () => {
  it("missing token error walks through creating one", () => {
    expect(MISSING_TOKEN_MESSAGE).toContain("Settings → Security → Personal access tokens");
    expect(MISSING_TOKEN_MESSAGE).toContain("--save-token");
    expect(MISSING_TOKEN_MESSAGE).toContain("FIGMA_TOKEN");
    expect(() => new FigmaClient({ homeDir: "/nonexistent-home" })).toThrow(FigmaError);
  });

  it("token file lives outside projects at ~/.kelik/figma-token", () => {
    expect(figmaTokenFilePath("/home/tester")).toBe("/home/tester/.kelik/figma-token");
  });

  it("flag token wins over env and saved file", () => {
    const previous = process.env.FIGMA_TOKEN;
    process.env.FIGMA_TOKEN = "env-token";
    try {
      expect(resolveFigmaToken("flag-token", "/nonexistent-home")).toBe("flag-token");
      expect(resolveFigmaToken(undefined, "/nonexistent-home")).toBe("env-token");
    } finally {
      if (previous === undefined) delete process.env.FIGMA_TOKEN;
      else process.env.FIGMA_TOKEN = previous;
    }
  });

  it("403 and 404 produce plain messages", async () => {
    const forbidden: FetchFn = async () => ({ ok: false, status: 403, json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) });
    await expect(new FigmaClient({ token: "t", fetchFn: forbidden }).getFile("AbC123xYz9")).rejects.toThrow(/403/);
    const missing: FetchFn = async () => ({ ok: false, status: 404, json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) });
    await expect(new FigmaClient({ token: "t", fetchFn: missing }).getFile("AbC123xYz9")).rejects.toThrow(/404/);
  });
});

describe("figma mapping", () => {
  it("maps frames, tokens, classes and buttons", () => {
    const result = mapFigmaFile(FIXTURE, { imageFiles: new Map([["2:7", "images/hero-photo.png"]]) });
    expect(result.pages).toHaveLength(1);
    expect(result.pages[0]?.path).toBe("index.html");
    expect(result.tokens.paper).toBe("#FFFFFF");
    expect(result.tokens.brand).toBeDefined();
    expect(result.tokens.ink).toBeDefined();

    const page = result.files["src/index.kelik"] ?? "";
    expect(page).toContain("Gentle dentistry, honest prices");
    expect(page).toContain("H1");
    expect(page).toContain("Popular treatments");
    expect(page).toContain("COLUMNS");
    expect(page).toContain("Check-up & clean");
    expect(page).toContain('SOURCE "images/hero-photo.png"');
    expect(page).toContain('ALT "Hero photo"');
    expect(page).toContain("See our prices");

    const styles = result.files["styles.kelik"] ?? "";
    expect(styles).toContain('CLASS "card"');
    expect(styles).toContain("SHADOW");
    expect(styles).toContain("RADIUS");

    const layout = result.files["layouts/main.kelik"] ?? "";
    expect(layout).toContain("HEADER");
    expect(layout).toContain("FOOTER");
    expect(layout).toContain("0113 496 0000");
    expect(layout).toContain('SLOT "content"');

    const json = JSON.parse(result.files["kelik.json"] ?? "{}") as { tokens: Record<string, string> };
    expect(json.tokens.brand).toBe(result.tokens.brand);
  });

  it("reports unsupported nodes by name instead of dropping them", () => {
    const result = mapFigmaFile(FIXTURE, { imageFiles: new Map([["2:7", "images/hero-photo.png"]]) });
    const names = result.todos.map((t) => t.nodeName);
    expect(names).toContain("Sparkle vector");
    expect(names).toContain("Promo band");
    const gradientTodo = result.todos.find((t) => t.nodeName === "Promo band");
    expect(gradientTodo?.kind).toBe("gradient");
    const page = result.files["src/index.kelik"] ?? "";
    expect(page).toContain("TODO(figma)");
    expect(page).toContain("Sparkle vector");
  });

  it("collects image nodes for export when no files are wired", () => {
    const result = mapFigmaFile(FIXTURE);
    expect(result.imageNodeIds).toContain("2:7");
  });

  it("maps multiple top-level frames to multiple pages", () => {
    const twoPages: FigmaFileResponse = JSON.parse(JSON.stringify(FIXTURE)) as FigmaFileResponse;
    const canvas = twoPages.document.children?.[0] as FigmaNode;
    canvas.children?.push({
      id: "9:1",
      name: "Contact",
      type: "FRAME",
      layoutMode: "VERTICAL",
      fills: [PAPER],
      absoluteBoundingBox: { x: 1600, y: 0, width: 1440, height: 900 },
      children: [
        {
          id: "9:2",
          name: "Contact hero",
          type: "FRAME",
          layoutMode: "VERTICAL",
          paddingTop: 64,
          paddingBottom: 64,
          paddingLeft: 40,
          paddingRight: 40,
          fills: [PAPER],
          absoluteBoundingBox: { x: 1600, y: 0, width: 1440, height: 400 },
          children: [
            text("9:3", "Title", "Talk to us", 48, 800),
            text("9:4", "Body", "Call 0113 496 0000 or send the form and we will reply the same working day.", 17),
          ],
        },
      ],
    });
    const result = mapFigmaFile(twoPages, { imageFiles: new Map([["2:7", "images/hero-photo.png"]]) });
    expect(result.pages.map((p) => p.path)).toEqual(["index.html", "contact.html"]);
    expect(result.files["src/contact.kelik"]).toContain("Talk to us");
    // Never invent sections: the design has no form elements,
    // so no page may gain an enquiry FORM the design lacks.
    for (const content of Object.values(result.files)) {
      expect(content).not.toContain('FORM "Send an enquiry"');
      expect(content).not.toContain("web3forms");
    }
    const build = buildProject(result.files);
    expect(build.ok).toBe(true);
  });
});

describe("figma import end to end (mocked API)", () => {
  it("imports, builds and verifies; token never reaches project files", async () => {
    const calls: { url: string; token: string | null }[] = [];
    const result = await importFigma("https://www.figma.com/design/AbC123xYz9/Bright-Smiles", {
      token: "test-token-secret",
      fetchFn: mockFetch(calls),
    });

    // Token went to api.figma.com as a header, nowhere else.
    expect(calls[0]?.token).toBe("test-token-secret");
    expect(calls[0]?.url).toContain("/v1/files/AbC123xYz9");
    expect(calls.some((c) => c.url.includes("/v1/images/") && c.url.includes("format=png"))).toBe(true);
    for (const content of Object.values(result.map.files)) {
      expect(content).not.toContain("test-token-secret");
    }

    // Image exported and wired.
    expect(result.assets).toHaveLength(1);
    expect(result.assets[0]?.path).toBe("images/hero-photo.png");
    expect(result.assets[0]?.bytes.length).toBe(PNG_1X1.length);

    // Project builds and every page verifies against its proof.
    const build = buildProject(result.map.files);
    expect(build.ok).toBe(true);
    for (const page of build.pages) {
      expect(page.result.html).not.toBeNull();
      const report = verifyDocument(page.result.html as string);
      expect(report.ok).toBe(true);
    }
    // Static QA passes too (contrast, tap targets, placeholders).
    // Binary assets live outside the text map; on disk they exist,
    // so mirror their paths the way readProjectFiles would.
    const qaFiles = { ...result.map.files };
    for (const asset of result.assets) qaFiles[asset.path] = "";
    const qa = await qaProjectFiles(qaFiles, { browser: false });
    expect(qa.checks.filter((c) => c.status === "fail")).toEqual([]);

    // Report names pages, tokens, images and approximations.
    expect(result.reportMarkdown).toContain("index.html");
    expect(result.reportMarkdown).toContain("images/hero-photo.png");
    expect(result.reportMarkdown).toContain("Sparkle vector");
    expect(result.map.files["FIGMA-IMPORT.md"]).toBe(result.reportMarkdown);
  });
});
