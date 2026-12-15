import { describe, it, expect } from "vitest";
import { deflateSync } from "node:zlib";
import {
  parsePointRequest, detectColourPoint, colourPointInImage,
  parseVisionPoint, clientColourPoint,
} from "../src/agent/image-point.js";

function rgba(w: number, h: number, paint: (x: number, y: number) => [number, number, number]) {
  const buf = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = paint(x, y), i = (y * w + x) * 4;
    buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = 255;
  }
  return buf;
}

function png(w: number, h: number, pixels: Buffer): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c;
  });
  const chunk = (kind: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(kind), data]);
    let crc = 0xffffffff;
    for (const byte of body) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    const crcBuf = Buffer.alloc(4); crcBuf.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
    return Buffer.concat([len, body, crcBuf]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const rows: Buffer[] = [];
  for (let y = 0; y < h; y++) rows.push(Buffer.concat([Buffer.from([0]), pixels.subarray(y * w * 4, (y + 1) * w * 4)]));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr), chunk("IDAT", deflateSync(Buffer.concat(rows))), chunk("IEND", Buffer.alloc(0)),
  ]);
}

describe("image point (Zain red test)", () => {
  it("parses Zain's Roman Urdu ask and English", () => {
    expect(parsePointRequest("jahan pr red color hai uder mouse point karo")).toEqual({ colour: "red" });
    expect(parsePointRequest("point to the blue button")).toEqual({ colour: "blue" });
    expect(parsePointRequest("lal rang par ishara karo")).toEqual({ colour: "red" });
    expect(parsePointRequest("what is in this image?")).toBeNull();
  });

  it("finds the red dot centroid at the known position", () => {
    // 200x100, red disc centre (144,35) => (0.72, 0.35)
    const px = rgba(200, 100, (x, y) =>
      (x - 144) ** 2 + (y - 35) ** 2 < 15 ** 2 ? [220, 30, 30] : [240, 244, 248]);
    const point = detectColourPoint(px, 200, 100, "red")!;
    expect(Math.abs(point.x - 0.72)).toBeLessThan(0.01);
    expect(Math.abs(point.y - 0.35)).toBeLessThan(0.01);
  });

  it("points at the largest red blob, not stray red text", () => {
    const px = rgba(200, 100, (x, y) =>
      ((x - 150) ** 2 + (y - 60) ** 2 < 18 ** 2) || (x < 8 && y < 8) ? [220, 30, 30] : [255, 255, 255]);
    const point = detectColourPoint(px, 200, 100, "red")!;
    expect(point.x).toBeGreaterThan(0.7);
    expect(point.y).toBeGreaterThan(0.55);
  });

  it("decodes a real PNG through colourPointInImage", () => {
    const px = rgba(120, 80, (x, y) =>
      (x - 30) ** 2 + (y - 60) ** 2 < 10 ** 2 ? [225, 25, 25] : [20, 30, 60]);
    const image = { base64: png(120, 80, px).toString("base64"), mimeType: "image/png", bytes: 0 };
    const point = colourPointInImage(image, "red")!;
    expect(Math.abs(point.x - 0.25)).toBeLessThan(0.02);
    expect(Math.abs(point.y - 0.75)).toBeLessThan(0.02);
    expect(colourPointInImage({ ...image, mimeType: "image/jpeg" }, "red")).toBeNull();
  });

  it("no red -> honest null; vision/client points validated", () => {
    const px = rgba(50, 50, () => [240, 244, 248]);
    expect(detectColourPoint(px, 50, 50, "red")).toBeNull();
    expect(parseVisionPoint('{"x":720,"y":350}')).toMatchObject({ x: 0.72, y: 0.35 });
    expect(parseVisionPoint('{"x":-1,"y":-1}')).toBeNull();
    expect(clientColourPoint({ x: 0.5, y: 2 }, "red")).toBeNull();
    expect(clientColourPoint({ x: 0.72, y: 0.35 }, "red")).toMatchObject({ x: 0.72, y: 0.35 });
  });
});
