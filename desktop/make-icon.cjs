"use strict";
/**
 * Generate desktop/assets/icon.png (512x512) with no dependencies:
 * navy rounded square, Kelik-green circle, white microphone glyph.
 * Run automatically before start/dist (see package.json scripts),
 * so the icon is never a binary blob that has to be committed.
 */
const { deflateSync } = require("node:zlib");
const { mkdirSync, writeFileSync } = require("node:fs");
const path = require("node:path");

const S = 512;
const px = new Uint8Array(S * S * 4);

function set(x, y, [r, g, b, a]) {
  if (x < 0 || y < 0 || x >= S || y >= S) return;
  const i = (y * S + x) * 4;
  px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = a;
}
function inRoundedRect(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.max(x0 + r, Math.min(x, x1 - r));
  const cy = Math.max(y0 + r, Math.min(y, y1 - r));
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r || (x >= x0 + r && x <= x1 - r) || (y >= y0 + r && y <= y1 - r);
}

const NAVY = [16, 32, 58, 255];
const EDGE = [43, 61, 95, 255];
const GREEN = [4, 170, 109, 255];
const WHITE = [255, 255, 255, 255];
const cx = S / 2;

for (let y = 0; y < S; y++) {
  for (let x = 0; x < S; x++) {
    if (inRoundedRect(x, y, 16, 16, S - 16, S - 16, 112)) {
      const border = !inRoundedRect(x, y, 22, 22, S - 22, S - 22, 106);
      set(x, y, border ? EDGE : NAVY);
    }
    if ((x - cx) ** 2 + (y - cx) ** 2 <= 150 ** 2) set(x, y, GREEN);
    // Microphone head
    if (inRoundedRect(x, y, cx - 34, 150, cx + 34, 300, 34)) set(x, y, WHITE);
    // Cradle arc (lower half ring)
    const d = Math.hypot(x - cx, y - 274);
    if (y >= 274 && d >= 67 && d <= 89) set(x, y, WHITE);
    // Stem and base
    if (x >= cx - 11 && x <= cx + 11 && y >= 340 && y <= 382) set(x, y, WHITE);
    if (inRoundedRect(x, y, cx - 52, 378, cx + 52, 400, 11)) set(x, y, WHITE);
  }
}

// Minimal PNG encoder (RGBA, filter 0 per row).
const crcTable = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(S, 0);
ihdr.writeUInt32BE(S, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
const raw = Buffer.alloc(S * (S * 4 + 1));
for (let y = 0; y < S; y++) {
  raw[y * (S * 4 + 1)] = 0;
  Buffer.from(px.buffer, y * S * 4, S * 4).copy(raw, y * (S * 4 + 1) + 1);
}
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

const out = path.join(__dirname, "assets", "icon.png");
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, png);
console.log(`Kelik icon written: ${out} (${png.length} bytes)`);
