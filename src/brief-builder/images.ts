/**
 * Brief Builder image handling (spec 3.11): magic-byte sniffing,
 * dimension parsing, safe filenames and alt-text suggestions for
 * photos submitted through the brief form.
 *
 * Security: a file is accepted only when its bytes match a known
 * image signature — the filename/extension is never trusted. SVG
 * is rejected (it can carry script); accepted raster images are
 * re-encoded by the pipeline when sharp is available, which strips
 * embedded payloads and metadata.
 */

export type ImageKind = "jpeg" | "png" | "webp" | "gif";

export interface SniffedImage {
  kind: ImageKind;
  /** Canonical extension for the sniffed kind, e.g. "jpg". */
  ext: string;
  width: number | null;
  height: number | null;
}

const EXT_BY_KIND: Record<ImageKind, string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
  gif: "gif",
};

/** Sniff an image by magic bytes. Returns null for non-images. */
export function sniffImage(bytes: Uint8Array): SniffedImage | null {
  if (bytes.length < 12) return null;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    const dims = jpegDimensions(bytes);
    return { kind: "jpeg", ext: EXT_BY_KIND.jpeg, width: dims?.width ?? null, height: dims?.height ?? null };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A, IHDR at offset 8
  if (
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    const dims = pngDimensions(bytes);
    return { kind: "png", ext: EXT_BY_KIND.png, width: dims?.width ?? null, height: dims?.height ?? null };
  }
  // WebP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    const dims = webpDimensions(bytes);
    return { kind: "webp", ext: EXT_BY_KIND.webp, width: dims?.width ?? null, height: dims?.height ?? null };
  }
  // GIF: "GIF8"
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    const width = bytes[6] | ((bytes[7] as number) << 8);
    const height = bytes[8] | ((bytes[9] as number) << 8);
    return { kind: "gif", ext: EXT_BY_KIND.gif, width, height };
  }
  return null;
}

function pngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  // IHDR: length(4) "IHDR" width(4 BE) height(4 BE) starting at 8.
  if (bytes.length < 24) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

function jpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1] as number;
    // SOF0/SOF1/SOF2 carry dimensions.
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const height = ((bytes[offset + 5] as number) << 8) | (bytes[offset + 6] as number);
      const width = ((bytes[offset + 7] as number) << 8) | (bytes[offset + 8] as number);
      return { width, height };
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      offset += 2;
      continue;
    }
    const length = ((bytes[offset + 2] as number) << 8) | (bytes[offset + 3] as number);
    if (length < 2) return null;
    offset += 2 + length;
  }
  return null;
}

function webpDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  const fourcc = String.fromCharCode(bytes[12] as number, bytes[13] as number, bytes[14] as number, bytes[15] as number);
  if (fourcc === "VP8X" && bytes.length >= 30) {
    const width = 1 + ((bytes[24] as number) | ((bytes[25] as number) << 8) | ((bytes[26] as number) << 16));
    const height = 1 + ((bytes[27] as number) | ((bytes[28] as number) << 8) | ((bytes[29] as number) << 16));
    return { width, height };
  }
  if (fourcc === "VP8L" && bytes.length >= 25) {
    const b0 = bytes[21] as number, b1 = bytes[22] as number, b2 = bytes[23] as number, b3 = bytes[24] as number;
    const width = 1 + (((b1 & 0x3f) << 8) | b0);
    const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
    return { width, height };
  }
  if (fourcc === "VP8 " && bytes.length >= 30) {
    const width = ((bytes[27] as number) << 8) | (bytes[26] as number);
    const height = ((bytes[29] as number) << 8) | (bytes[28] as number);
    return { width: width & 0x3fff, height: height & 0x3fff };
  }
  return null;
}

/**
 * Safe project filename for an uploaded photo. The name is built
 * from a slug of the original name (or "photo") plus its position,
 * with the extension taken from the sniffed bytes — never from the
 * supplied filename. No path separators survive.
 */
export function safePhotoName(originalName: string, index: number, ext: string): string {
  const base = originalName
    .replace(/\.[^.]*$/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const stem = base === "" || /^(img|dsc|photo|image|pxl|screenshot)[-0-9]*$/.test(base)
    ? `photo-${index + 1}`
    : `${base}-${index + 1}`;
  return `${stem}.${ext}`;
}

/** Suggest alt text from a filename: "team-at-work.jpg" -> "Team at work". */
export function suggestAlt(originalName: string, businessName?: string): string {
  const words = originalName
    .replace(/\.[^.]*$/, "")
    .replace(/[-_]+/g, " ")
    .replace(/\b(img|dsc|pxl|photo|image|screenshot|copy|final|new)\b/gi, " ")
    .replace(/\d+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  if (words.length >= 3) {
    return words.charAt(0).toUpperCase() + words.slice(1);
  }
  return businessName ? `${businessName} photo` : "Business photo";
}

export interface PhotoBudget {
  totalBytes: number;
  photoCount: number;
  /** Plain-language warning when photos are heavy, else null. */
  warning: string | null;
}

/** Total photo weight budget: warn past 4 MB of source photos. */
export const PHOTO_BUDGET_BYTES = 4 * 1024 * 1024;
export const MAX_PHOTO_BYTES = 12 * 1024 * 1024;
export const MAX_PHOTOS = 12;

export function photoBudget(sizes: number[]): PhotoBudget {
  const totalBytes = sizes.reduce((a, b) => a + b, 0);
  const mb = (totalBytes / (1024 * 1024)).toFixed(1);
  return {
    totalBytes,
    photoCount: sizes.length,
    warning:
      totalBytes > PHOTO_BUDGET_BYTES
        ? `Your photos add up to ${mb} MB. Kelik will shrink them for the web, but fewer or smaller photos load faster for visitors.`
        : null,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
