/**
 * MCP attachments (3.20.41): files a connected agent hands Kelik,
 * and the downloadable ZIP Kelik hands back.
 *
 * Why this exists: an agent in ChatGPT (or any MCP host) generated a
 * site through kelik_generate and correctly reported "this
 * integration did not provide a downloadable ZIP" — and when the
 * user asks for images in the website, the images must come from
 * the connected agent (Kelik does not generate photos), or the user
 * must be told plainly that the agent cannot make them.
 *
 * Contract:
 *  - Input attachments: [{ name, mimeType, dataBase64, alt?, role? }]
 *    Images (png/jpg/webp/gif/svg) become website photos; other
 *    safe files (pdf/txt/md/json/csv/ico/woff/woff2) ride along in
 *    the ZIP under attachments/. Executables and scripts are refused.
 *  - Image bytes are checked against their claimed type (magic
 *    bytes; SVG must be script-free) — a renamed file is refused,
 *    never silently embedded.
 *  - Output: one ZIP attachment (store-only, deterministic) holding
 *    the compiled site, the editable project sources and every
 *    accepted attachment, returned as an MCP embedded resource so
 *    the host can offer it as a download.
 */

export interface McpAttachmentInput {
  name: string;
  mimeType: string;
  dataBase64: string;
  alt?: string;
  /** "photo" (default for images) | "logo" | "file" */
  role?: string;
}

export interface AcceptedAttachment {
  name: string;
  mimeType: string;
  bytes: Uint8Array;
  alt: string;
  role: "photo" | "logo" | "file";
  /** Path inside the ZIP / generated site. */
  path: string;
  isImage: boolean;
}

export const MAX_ATTACHMENTS = 12;
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const MAX_ATTACHMENTS_TOTAL_BYTES = 15 * 1024 * 1024;

const IMAGE_TYPES: Record<string, string[]> = {
  "image/png": [".png"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/webp": [".webp"],
  "image/gif": [".gif"],
  "image/svg+xml": [".svg"],
  "image/x-icon": [".ico"],
  "image/vnd.microsoft.icon": [".ico"],
};

const FILE_TYPES: Record<string, string[]> = {
  "application/pdf": [".pdf"],
  "text/plain": [".txt"],
  "text/markdown": [".md"],
  "application/json": [".json"],
  "text/csv": [".csv"],
  "font/woff": [".woff"],
  "font/woff2": [".woff2"],
};

function safeName(raw: string): string | null {
  const base = raw.replace(/\\/g, "/").split("/").pop()?.trim() ?? "";
  if (!base || base === "." || base === "..") return null;
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(base)) return null;
  return base;
}

/**
 * Whole-file SVG active-content check. The old gate scanned only
 * the first 4096 bytes for <script/onload, so a script (or an
 * onerror / javascript: href / foreignObject) placed after a long
 * comment or path shipped straight into the site and ZIP. SVG is
 * an XML document that can carry script, so the WHOLE file is
 * decoded and rejected if it carries any active content — no
 * partial sanitising that could leave a bypass behind. Plain
 * artwork (paths, gradients, <style> with ordinary CSS, fragment
 * hrefs, embedded raster data: images) still passes.
 */
export function svgIsSafe(b: Uint8Array): boolean {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(b);
  } catch {
    return false;
  }
  // Root must be <svg> (after BOM / XML declaration / comments):
  // an HTML polyglot that merely contains an <svg> is refused.
  const root = text
    .replace(/^\uFEFF/, "")
    .replace(/^\s*<\?xml[\s\S]*?\?>/i, "")
    .replace(/^(\s*<!--[\s\S]*?-->)+/, "")
    .trimStart();
  if (!/^<svg[\s>]/i.test(root)) return false;
  const lower = text.toLowerCase();
  // Entity-decoded copy catches href="&#106;avascript:..." and
  // friends; a whitespace/control-stripped copy catches
  // "java\tscript:" scheme smuggling.
  const decoded = lower
    .replace(/&#x([0-9a-f]+);?/g, (_m, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);?/g, (_m, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&colon;/g, ":")
    .replace(/&tab;|&newline;/g, "");
  const squashed = decoded.replace(/[\u0000-\u0020]+/g, "");
  for (const haystack of [lower, decoded]) {
    // Script-bearing / embedding elements and SMIL animation
    // (animate/set can retarget href and fire handlers).
    if (/<\s*(script|foreignobject|iframe|object|embed|form|input|button|handler|listener|animate|animatetransform|animatemotion|set|mpath|base|meta|link|audio|video|source)\b/.test(haystack)) return false;
    // XXE / entity expansion, and non-XML processing instructions
    // (e.g. <?xml-stylesheet href=...>).
    if (/<!doctype|<!entity/.test(haystack)) return false;
    if (/<\?(?!xml[\s?])/.test(haystack)) return false;
    // Any on* event-handler attribute, anywhere in the file.
    if (/[\s/]on[a-z]+\s*=/.test(haystack)) return false;
    // CSS active content.
    if (/@import|expression\s*\(|-moz-binding|behavior\s*:/.test(haystack)) return false;
    // href / xlink:href / src / action: fragment references and
    // embedded raster images only — no javascript:, data:text,
    // http(s):, file: or other external/active targets.
    for (const m of haystack.matchAll(/\b(?:xlink:href|href|src|action|formaction)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
      const value = (m[1] ?? m[2] ?? m[3] ?? "").replace(/[\u0000-\u0020]+/g, "");
      if (value.startsWith("#")) continue;
      if (/^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=]+$/.test(value)) continue;
      return false;
    }
    // CSS url(): fragment paint servers / embedded rasters only.
    for (const m of haystack.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\)/g)) {
      const value = (m[1] ?? m[2] ?? m[3] ?? "").trim().replace(/[\u0000-\u0020]+/g, "");
      if (value.startsWith("#")) continue;
      if (/^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=]+$/.test(value)) continue;
      return false;
    }
  }
  if (/javascript:|vbscript:|data:text\/html|data:image\/svg/.test(squashed)) return false;
  return true;
}

function magicOk(mimeType: string, b: Uint8Array): boolean {
  const starts = (...bytes: number[]) => bytes.every((v, i) => b[i] === v);
  switch (mimeType) {
    case "image/png":
      return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case "image/jpeg":
      return starts(0xff, 0xd8, 0xff);
    case "image/gif":
      return starts(0x47, 0x49, 0x46, 0x38); // GIF8
    case "image/webp":
      return starts(0x52, 0x49, 0x46, 0x46) && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50;
    case "image/x-icon":
    case "image/vnd.microsoft.icon":
      return starts(0x00, 0x00, 0x01, 0x00);
    case "application/pdf":
      return starts(0x25, 0x50, 0x44, 0x46); // %PDF
    case "image/svg+xml":
      return svgIsSafe(b);
    default:
      return true; // text/font formats: extension + mime check is the gate
  }
}

/**
 * Validate agent-supplied attachments. Returns accepted files or a
 * plain-English problem — never a partial silent drop.
 */
export function acceptAttachments(
  input: unknown,
): { ok: true; attachments: AcceptedAttachment[] } | { ok: false; error: string } {
  if (input === undefined || input === null) return { ok: true, attachments: [] };
  if (!Array.isArray(input)) return { ok: false, error: "attachments must be an array of {name, mimeType, dataBase64, alt?}" };
  if (input.length > MAX_ATTACHMENTS) {
    return { ok: false, error: `too many attachments: ${input.length} (max ${MAX_ATTACHMENTS}) — send the images the site actually uses` };
  }
  const out: AcceptedAttachment[] = [];
  const usedPaths = new Set<string>();
  let total = 0;
  for (const [i, entry] of input.entries()) {
    const e = entry as Partial<McpAttachmentInput> | null;
    if (!e || typeof e !== "object" || typeof e.name !== "string" || typeof e.mimeType !== "string" || typeof e.dataBase64 !== "string") {
      return { ok: false, error: `attachments[${i}] needs name, mimeType and dataBase64 (base64 of the file bytes)` };
    }
    const name = safeName(e.name);
    if (!name) return { ok: false, error: `attachments[${i}].name "${e.name}" is not a plain file name (letters, numbers, dot, dash, underscore)` };
    const mimeType = e.mimeType.toLowerCase().split(";")[0]?.trim() ?? "";
    const isImage = mimeType in IMAGE_TYPES;
    const exts = IMAGE_TYPES[mimeType] ?? FILE_TYPES[mimeType];
    if (!exts) {
      return {
        ok: false,
        error: `attachments[${i}] "${name}": type ${mimeType || "(none)"} is not accepted — images (png, jpg, webp, gif, svg, ico) and safe files (pdf, txt, md, json, csv, woff, woff2) only; executables and scripts are refused`,
      };
    }
    const lower = name.toLowerCase();
    if (!exts.some((ext) => lower.endsWith(ext))) {
      return { ok: false, error: `attachments[${i}] "${name}" does not end with ${exts.join(" or ")} for ${mimeType} — rename it to match its real type` };
    }
    let bytes: Uint8Array;
    try {
      const buf = Buffer.from(e.dataBase64.replace(/\s+/g, ""), "base64");
      bytes = new Uint8Array(buf);
      // Round-trip guard: Buffer.from silently ignores bad base64.
      if (buf.toString("base64").replace(/=+$/, "") !== e.dataBase64.replace(/\s+/g, "").replace(/=+$/, "")) {
        return { ok: false, error: `attachments[${i}] "${name}": dataBase64 is not valid base64` };
      }
    } catch {
      return { ok: false, error: `attachments[${i}] "${name}": dataBase64 is not valid base64` };
    }
    if (bytes.length === 0) return { ok: false, error: `attachments[${i}] "${name}" is empty` };
    if (bytes.length > MAX_ATTACHMENT_BYTES) {
      return { ok: false, error: `attachments[${i}] "${name}" is ${(bytes.length / 1024 / 1024).toFixed(1)} MB (max ${MAX_ATTACHMENT_BYTES / 1024 / 1024} MB each) — resize/compress it first` };
    }
    total += bytes.length;
    if (total > MAX_ATTACHMENTS_TOTAL_BYTES) {
      return { ok: false, error: `attachments total over ${MAX_ATTACHMENTS_TOTAL_BYTES / 1024 / 1024} MB — send fewer or smaller images` };
    }
    if (!magicOk(mimeType, bytes)) {
      return {
        ok: false,
        error: mimeType === "image/svg+xml"
          ? `attachments[${i}] "${name}": SVG rejected — Kelik accepts only plain, script-free SVG artwork (no script, event handlers, foreignObject, animation, external or javascript: references anywhere in the file); export a clean SVG or send PNG/JPG instead`
          : `attachments[${i}] "${name}": the bytes do not look like ${mimeType} — Kelik embeds only real files of the claimed type`,
      };
    }
    const role = e.role === "logo" ? "logo" : e.role === "file" || !isImage ? "file" : "photo";
    const folder = isImage ? "images" : "attachments";
    let path = `${folder}/${name}`;
    let n = 2;
    while (usedPaths.has(path)) {
      const dot = name.lastIndexOf(".");
      path = `${folder}/${name.slice(0, dot)}-${n}${name.slice(dot)}`;
      n += 1;
    }
    usedPaths.add(path);
    out.push({
      name,
      mimeType,
      bytes,
      alt: typeof e.alt === "string" && e.alt.trim() ? e.alt.trim() : name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "),
      role,
      path,
      isImage,
    });
  }
  return { ok: true, attachments: out };
}

/* ------------------------------------------------------------------ */
/* Deterministic store-only ZIP                                        */
/* ------------------------------------------------------------------ */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const b of bytes) crc = (CRC_TABLE[(crc ^ b) & 0xff] as number) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export interface ZipEntry {
  path: string;
  bytes: Uint8Array;
}

/** Build a ZIP (stored, fixed 1980 timestamp — same input, same bytes). */
export function buildZip(entries: ZipEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.path);
    const crc = crc32(entry.bytes);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true); // version needed
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true); // store
    local.setUint16(10, 0, true); // time
    local.setUint16(12, 0x21, true); // date 1980-01-01
    local.setUint32(14, crc, true);
    local.setUint32(18, entry.bytes.length, true);
    local.setUint32(22, entry.bytes.length, true);
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, 0, true);
    chunks.push(new Uint8Array(local.buffer), nameBytes, entry.bytes);

    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint16(10, 0, true);
    cen.setUint16(12, 0, true);
    cen.setUint16(14, 0x21, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, entry.bytes.length, true);
    cen.setUint32(24, entry.bytes.length, true);
    cen.setUint16(28, nameBytes.length, true);
    cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), nameBytes);
    offset += 30 + nameBytes.length + entry.bytes.length;
  }
  const centralSize = central.reduce((sum, c) => sum + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const total = all.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of all) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

export interface ZipAttachment {
  filename: string;
  mimeType: "application/zip";
  bytes: number;
  entries: string[];
  dataBase64: string;
}

export function zipAttachment(filename: string, entries: ZipEntry[]): ZipAttachment {
  const zip = buildZip(entries);
  return {
    filename,
    mimeType: "application/zip",
    bytes: zip.length,
    entries: entries.map((e) => e.path),
    dataBase64: Buffer.from(zip).toString("base64"),
  };
}

/* ------------------------------------------------------------------ */
/* Images: who makes them, and what the user is told                   */
/* ------------------------------------------------------------------ */

export interface ImagesReport {
  status: "attached" | "from-brief" | "needed-from-agent" | "agent-cannot-generate" | "not-declared";
  /** Plain words for the end user — the agent must pass this on. */
  userMessage: string;
  /** Instruction for the connected agent. */
  agentInstruction: string;
  attached: { path: string; alt: string; role: string }[];
}

/**
 * Decide the images story for a generation. Kelik never generates
 * photos and never pretends placeholder art is real imagery: either
 * the connected agent supplies real images as attachments, or the
 * user is told plainly why there are none.
 */
export function imagesReport(opts: {
  attachments: AcceptedAttachment[];
  briefPhotoCount: number;
  agentCanGenerateImages?: boolean;
}): ImagesReport {
  const attached = opts.attachments
    .filter((a) => a.isImage)
    .map((a) => ({ path: a.path, alt: a.alt, role: a.role }));
  if (attached.length > 0) {
    return {
      status: "attached",
      userMessage: `Images: ${attached.length} image${attached.length === 1 ? "" : "s"} from your agent ${attached.length === 1 ? "is" : "are"} in the website and in the ZIP (${attached.map((a) => a.path).join(", ")}).`,
      agentInstruction: "The attached images are embedded as website photos and included in the ZIP. Show the user the ZIP download.",
      attached,
    };
  }
  if (opts.briefPhotoCount > 0) {
    return {
      status: "from-brief",
      userMessage: "Images: the photos named in the brief are used; local photo files that were not attached are placeholders until the real files are added.",
      agentInstruction: "Brief photos were used. For local photo paths, attach the real image files next time so they ship in the ZIP instead of placeholders.",
      attached,
    };
  }
  if (opts.agentCanGenerateImages === true) {
    return {
      status: "needed-from-agent",
      userMessage: "Images: this website has no photos yet. Your agent can generate images — ask it to create the hero and gallery images and Kelik will put them in the website and the ZIP.",
      agentInstruction:
        "You (the connected agent) declared you can generate images, and this site has none. Generate suitable hero/gallery images for this business, then call kelik_generate again with the same brief plus attachments: [{name, mimeType, dataBase64, alt}] for each image. Kelik itself does not generate photos. Tell the user the images are coming from you.",
      attached,
    };
  }
  if (opts.agentCanGenerateImages === false) {
    return {
      status: "agent-cannot-generate",
      userMessage:
        "Images: this website has no photos, because the connected agent cannot generate images and Kelik does not invent photos. Upload real photos of the business (or connect an agent that can generate images) and they will be added to the website and the ZIP.",
      agentInstruction:
        "Tell the user plainly, in your own reply, that you cannot generate images, so the website has no photos yet and Kelik does not invent them. Ask the user to upload real photos; when they do, call kelik_generate again with those files as attachments.",
      attached,
    };
  }
  return {
    status: "not-declared",
    userMessage:
      "Images: this website has no photos yet. If your agent can generate images it should create them for the site; if it cannot, it must tell you so — Kelik does not invent photos. You can also upload real photos.",
    agentInstruction:
      "Declare your capability honestly: if you can generate images, generate hero/gallery images and call kelik_generate again with attachments and agentCanGenerateImages: true. If you cannot generate images, pass agentCanGenerateImages: false and tell the user plainly that the site has no photos because you cannot make them — never present placeholder art as real imagery.",
    attached,
  };
}
