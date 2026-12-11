/**
 * Kelik Client Editor — image uploads (spec 3.11,
 * docs/EDITOR-SECURITY.md §5).
 *
 * Defence in depth, in order:
 * 1. Size cap (8 MB) enforced before any parsing.
 * 2. Magic-byte sniffing — the file's own bytes decide the type,
 *    never the filename or the client's Content-Type. Only PNG,
 *    JPEG, WebP and GIF pass. SVG is REJECTED (it is XML that can
 *    carry script; sanitizing it reliably is a bigger claim than
 *    v1 makes — the message tells the client to export a PNG).
 * 3. Re-encode with sharp (resize to max 1600px wide, strip all
 *    metadata): embedded payloads (polyglots, appended scripts,
 *    EXIF payloads) do not survive re-encoding. When sharp is not
 *    available the upload is rejected with a clear message rather
 *    than stored raw.
 * 4. Server-generated filename (random, no client input): no path
 *    traversal, no overwrite, no double extensions.
 */

import { randomBytes } from "node:crypto";

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
export const MAX_IMAGE_WIDTH = 1600;

export type ImageKind = "png" | "jpeg" | "webp" | "gif";

/** Sniff the image type from magic bytes; null when not an allowed raster. */
export function sniffImage(bytes: Buffer): ImageKind | null {
  if (bytes.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) return "png";
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  // WebP: RIFF....WEBP
  if (
    bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP"
  ) return "webp";
  // GIF: GIF87a / GIF89a
  const gif = bytes.toString("ascii", 0, 6);
  if (gif === "GIF87a" || gif === "GIF89a") return "gif";
  return null;
}

/** True when the bytes look like SVG/XML (rejected with guidance). */
export function looksLikeSvg(bytes: Buffer): boolean {
  const head = bytes.subarray(0, 512).toString("utf8").trimStart().toLowerCase();
  return head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"));
}

export interface ProcessedUpload {
  /** Server-generated filename, e.g. "img-9f3ka2b8.jpg". */
  filename: string;
  bytes: Buffer;
  kind: ImageKind;
  width: number;
  height: number;
}

export class UploadError extends Error {
  readonly code = "KE-UPLOAD";
}

/**
 * Validate + re-encode an uploaded image. Throws UploadError with
 * a client-plain message on any failure.
 */
export async function processUpload(bytes: Buffer): Promise<ProcessedUpload> {
  if (bytes.length === 0) throw new UploadError("The image file is empty.");
  if (bytes.length > MAX_UPLOAD_BYTES) {
    throw new UploadError("That image is too large — please use one under 8 MB.");
  }
  if (looksLikeSvg(bytes)) {
    throw new UploadError(
      "SVG files cannot be uploaded here because they can contain code. Please export the image as a PNG or JPG and try again.",
    );
  }
  const kind = sniffImage(bytes);
  if (kind === null) {
    throw new UploadError("That file is not a PNG, JPG, WebP or GIF image.");
  }

  let sharp: any;
  try {
    const mod: any = await import("sharp");
    sharp = mod.default ?? mod;
  } catch {
    throw new UploadError(
      "Image processing is not available on this server, so uploads are paused. Ask your web designer to install the image tools (npm install sharp).",
    );
  }

  let pipeline = sharp(bytes, { failOn: "error" });
  const meta = await pipeline.metadata().catch(() => null);
  if (!meta || !meta.width || !meta.height) {
    throw new UploadError("That image could not be read — it may be damaged. Please try a different file.");
  }
  if (meta.width > MAX_IMAGE_WIDTH) {
    pipeline = pipeline.resize({ width: MAX_IMAGE_WIDTH });
  }
  // Re-encode: metadata (EXIF etc.) is dropped by default in sharp.
  // A decoder failure (corrupt or polyglot file) rejects the upload.
  let out: { data: Buffer; info: { width: number; height: number } };
  try {
    out =
      kind === "png"
        ? await pipeline.png().toBuffer({ resolveWithObject: true })
        : kind === "webp"
          ? await pipeline.webp({ quality: 82 }).toBuffer({ resolveWithObject: true })
          : kind === "gif"
            ? await pipeline.gif().toBuffer({ resolveWithObject: true })
            : await pipeline.jpeg({ quality: 85 }).toBuffer({ resolveWithObject: true });
  } catch {
    throw new UploadError("That image could not be read — it may be damaged. Please try a different file.");
  }

  const ext = kind === "jpeg" ? "jpg" : kind;
  const filename = `img-${randomBytes(6).toString("hex")}.${ext}`;
  return {
    filename,
    bytes: out.data,
    kind,
    width: out.info.width,
    height: out.info.height,
  };
}
