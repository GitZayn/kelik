/**
 * Kelik Studio — attachment detail + replace-file-keeping-URL
 * model (parity depth). Pure and browser-safe.
 *
 * media.ts owns the store writes (upload/replace/delete through
 * the hardened pipeline, sidecar + manifest). This module is
 * the detail layer a mature media library shows per attachment
 * — title, caption, description, alt (or an explicit
 * "decorative" decision), credit, focal point, attachment-page
 * slug, sizes, usage, replace history — plus the *plan* for
 * replacing a file while keeping its URL: what stays, what is
 * regenerated, and what must be refused (a different image
 * type under the old extension would make the kept URL lie).
 * The caller executes an approved plan via media.ts
 * replaceMedia at the same path; nothing here writes files.
 */

export interface AttachmentSize {
  name: string;
  src: string;
  width: number;
  height: number;
  format: string;
}

export interface AttachmentReplaceRecord {
  replacedAt: string;
  previousKind: string;
  previousBytes: number;
  previousWidth: number;
  previousHeight: number;
  note: string;
}

export interface AttachmentDetail {
  /** Library path, e.g. "assets/team.jpg" — also the public URL path. */
  path: string;
  title: string;
  caption: string;
  description: string;
  alt: string;
  /** Explicit decorative decision: empty alt is then intentional, not missing. */
  decorative: boolean;
  credit: string;
  folder: string;
  kind: string;
  bytes: number;
  width: number;
  height: number;
  addedAt: string;
  uploadedBy: string;
  /** Focal point for crops, 0–1 across/down. Null = centre. */
  focalPoint: { x: number; y: number } | null;
  /** Attachment-page slug, e.g. "team-photo" → /media/team-photo/. */
  slug: string;
  sizes: AttachmentSize[];
  usedIn: string[];
  replaceHistory: AttachmentReplaceRecord[];
}

export const ATTACHMENT_LIMITS = {
  title: 200,
  caption: 500,
  description: 2000,
  alt: 500,
  credit: 200,
} as const;

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function attachmentSlugFromPath(path: string): string {
  const base = path.split("/").pop() ?? path;
  const stem = base.replace(/\.[a-z0-9]+$/i, "");
  const slug = stem.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug === "" ? "attachment" : slug;
}

/** Build a detail record from a media-library listing entry. */
export function attachmentDetailFromListing(entry: {
  path: string;
  alt: string;
  title?: string;
  caption?: string;
  folder?: string;
  kind: string;
  bytes: number;
  width?: number;
  height?: number;
  addedAt: string;
  variants?: { src: string; width: number; format: string }[];
  usedIn?: string[];
}): AttachmentDetail {
  return {
    path: entry.path,
    title: entry.title ?? "",
    caption: entry.caption ?? "",
    description: "",
    alt: entry.alt,
    decorative: false,
    credit: "",
    folder: entry.folder ?? "",
    kind: entry.kind,
    bytes: entry.bytes,
    width: entry.width ?? 0,
    height: entry.height ?? 0,
    addedAt: entry.addedAt,
    uploadedBy: "",
    focalPoint: null,
    slug: attachmentSlugFromPath(entry.path),
    sizes: (entry.variants ?? []).map((v) => ({
      name: `${v.width}w`,
      src: v.src,
      width: v.width,
      height: 0,
      format: v.format,
    })),
    usedIn: entry.usedIn ?? [],
    replaceHistory: [],
  };
}

export interface AttachmentDetailPatch {
  title?: string;
  caption?: string;
  description?: string;
  alt?: string;
  decorative?: boolean;
  credit?: string;
  folder?: string;
  uploadedBy?: string;
  focalPoint?: { x: number; y: number } | null;
  slug?: string;
}

/** Plain-English problems with a patch; empty = safe to apply. */
export function validateAttachmentPatch(
  detail: AttachmentDetail,
  patch: AttachmentDetailPatch,
  allDetails: AttachmentDetail[] = [],
): string[] {
  const problems: string[] = [];
  const length = (label: string, value: string | undefined, max: number) => {
    if (value !== undefined && value.trim().length > max)
      problems.push(`${label} is over ${max} characters — shorten it.`);
  };
  length("Title", patch.title, ATTACHMENT_LIMITS.title);
  length("Caption", patch.caption, ATTACHMENT_LIMITS.caption);
  length("Description", patch.description, ATTACHMENT_LIMITS.description);
  length("Alt text", patch.alt, ATTACHMENT_LIMITS.alt);
  length("Credit", patch.credit, ATTACHMENT_LIMITS.credit);

  const alt = (patch.alt ?? detail.alt).trim();
  const decorative = patch.decorative ?? detail.decorative;
  if (decorative && alt !== "")
    problems.push(
      "This image is marked decorative but also has alt text. Pick one: decorative images are skipped by screen readers, described images are read out.",
    );
  if (patch.focalPoint !== undefined && patch.focalPoint !== null) {
    const { x, y } = patch.focalPoint;
    if (!(x >= 0 && x <= 1) || !(y >= 0 && y <= 1))
      problems.push("The focal point must sit inside the image (both values between 0 and 1).");
  }
  if (patch.slug !== undefined) {
    const slug = patch.slug.trim();
    if (!SLUG_RE.test(slug))
      problems.push("The attachment-page address must be lowercase letters, numbers and dashes.");
    else if (allDetails.some((d) => d.path !== detail.path && d.slug === slug))
      problems.push(`Another attachment already uses the address "${slug}".`);
  }
  for (const [label, value] of [
    ["Title", patch.title],
    ["Caption", patch.caption],
    ["Description", patch.description],
    ["Alt text", patch.alt],
    ["Credit", patch.credit],
  ] as const) {
    if (value !== undefined && /<\s*(script|iframe)/i.test(value))
      problems.push(`${label} cannot contain script or iframe markup.`);
  }
  return problems;
}

/** Apply a validated patch; path/kind/dimensions never change here. */
export function updateAttachmentDetail(
  detail: AttachmentDetail,
  patch: AttachmentDetailPatch,
  allDetails: AttachmentDetail[] = [],
): AttachmentDetail {
  const problems = validateAttachmentPatch(detail, patch, allDetails);
  if (problems.length > 0) throw new Error(problems.join(" "));
  const clean = (value: string | undefined, fallback: string) =>
    value === undefined ? fallback : value.trim();
  return {
    ...detail,
    title: clean(patch.title, detail.title),
    caption: clean(patch.caption, detail.caption),
    description: clean(patch.description, detail.description),
    alt: clean(patch.alt, detail.alt),
    decorative: patch.decorative ?? detail.decorative,
    credit: clean(patch.credit, detail.credit),
    folder: clean(patch.folder, detail.folder),
    uploadedBy: clean(patch.uploadedBy, detail.uploadedBy),
    focalPoint:
      patch.focalPoint === undefined
        ? detail.focalPoint
        : patch.focalPoint === null
          ? null
          : { x: patch.focalPoint.x, y: patch.focalPoint.y },
    slug: patch.slug === undefined ? detail.slug : patch.slug.trim(),
  };
}

export interface AttachmentDetailView {
  detail: AttachmentDetail;
  /** Public attachment-page path. */
  pagePath: string;
  /** True only when alt is empty AND not marked decorative. */
  missingAlt: boolean;
  warnings: string[];
  /** Human size, e.g. "1.4 MB". */
  sizeLabel: string;
  dimensionsLabel: string;
}

export function attachmentDetailView(detail: AttachmentDetail): AttachmentDetailView {
  const warnings: string[] = [];
  const missingAlt = detail.alt.trim() === "" && !detail.decorative;
  if (missingAlt)
    warnings.push("No alt text. Describe the image for screen readers, or mark it decorative if it carries no information.");
  if (detail.usedIn.length === 0)
    warnings.push("Not used anywhere yet. It still ships with the site if published — delete it if it is not needed.");
  if (detail.bytes > 2 * 1024 * 1024)
    warnings.push("This file is over 2 MB. Large originals slow the site down even with responsive sizes.");
  if (detail.width > 0 && detail.width < 480)
    warnings.push("This image is narrower than 480px, so it may look soft on phones and larger screens.");
  const sizeLabel =
    detail.bytes >= 1024 * 1024
      ? `${(detail.bytes / (1024 * 1024)).toFixed(1)} MB`
      : `${Math.max(1, Math.round(detail.bytes / 1024))} KB`;
  return {
    detail,
    pagePath: `media/${detail.slug}/`,
    missingAlt,
    warnings,
    sizeLabel,
    dimensionsLabel:
      detail.width > 0 && detail.height > 0 ? `${detail.width} × ${detail.height}px` : "Unknown size",
  };
}

/* ------------------------------------------------------------------ */
/* Replace file, keep URL                                              */
/* ------------------------------------------------------------------ */

export interface ReplacementFile {
  /** Original filename of the new file (its name is NOT kept — the URL is). */
  filename: string;
  /** Sniffed kind, e.g. "jpeg" | "png" | "webp" (never trust the extension alone). */
  kind: string;
  bytes: number;
  width: number;
  height: number;
}

export interface ReplaceFilePlan {
  /** Always the existing path — every reference and the URL keep working. */
  path: string;
  urlKept: true;
  /** Metadata fields carried over untouched. */
  metadataPreserved: string[];
  /** Variant paths that must be regenerated from the new pixels. */
  variantsToRegenerate: string[];
  /** Old variant paths no longer produced (delete after regeneration). */
  staleVariants: string[];
  warnings: string[];
  /** Non-empty = do not execute; the reasons in plain English. */
  refusals: string[];
}

const KIND_ALIASES: Record<string, string> = { jpg: "jpeg", jpe: "jpeg" };
const normaliseKind = (kind: string) => KIND_ALIASES[kind.toLowerCase()] ?? kind.toLowerCase();

/**
 * Plan a replace-keeping-URL. `plannedVariantSrcs` is what the
 * asset pipeline will produce for the new dimensions (caller
 * supplies it, e.g. from assets/plan planVariants); when
 * omitted, every current variant is regenerated in place.
 */
export function planReplaceFileKeepingUrl(
  detail: AttachmentDetail,
  replacement: ReplacementFile,
  options: { plannedVariantSrcs?: string[]; maxBytes?: number } = {},
): ReplaceFilePlan {
  const warnings: string[] = [];
  const refusals: string[] = [];
  const oldKind = normaliseKind(detail.kind);
  const newKind = normaliseKind(replacement.kind);

  if (!/^(assets|images)\//.test(detail.path) || detail.path.includes(".."))
    refusals.push("That file is not in the media library, so it cannot be replaced in place.");
  if (replacement.bytes <= 0) refusals.push("The replacement file is empty.");
  const maxBytes = options.maxBytes ?? 25 * 1024 * 1024;
  if (replacement.bytes > maxBytes)
    refusals.push(`The replacement is over ${Math.round(maxBytes / (1024 * 1024))} MB — resize it before uploading.`);
  if (newKind !== oldKind)
    refusals.push(
      `The new file is ${newKind} but the kept address ends in .${detail.path.split(".").pop() ?? oldKind}. ` +
        `Keeping the URL would make the address lie about the file type, so upload it as a new attachment instead, or convert it to ${oldKind} first.`,
    );
  if (replacement.width <= 0 || replacement.height <= 0)
    refusals.push("The replacement's dimensions could not be read, so its responsive sizes cannot be planned.");

  if (detail.width > 0 && replacement.width > 0) {
    const oldRatio = detail.width / detail.height;
    const newRatio = replacement.width / replacement.height;
    if (Math.abs(oldRatio - newRatio) / oldRatio > 0.05)
      warnings.push(
        "The new image has a different shape (aspect ratio) from the old one. Pages that crop it may show it differently — check the pages that use it after replacing.",
      );
    if (replacement.width < detail.width / 2)
      warnings.push("The new image is less than half the width of the old one and may look soft where the old one was sharp.");
  }
  if (detail.usedIn.length > 0)
    warnings.push(
      `This image is used in ${detail.usedIn.length} place${detail.usedIn.length === 1 ? "" : "s"} (${detail.usedIn.join(", ")}). ` +
        "The address stays the same, so no page needs editing — but every one of them will show the new image.",
    );
  warnings.push("Visitors and search engines may keep showing the old image from cache for a while after replacing.");

  const currentVariants = detail.sizes.map((s) => s.src);
  const planned = options.plannedVariantSrcs ?? currentVariants;
  return {
    path: detail.path,
    urlKept: true,
    metadataPreserved: [
      "title", "caption", "description", "alt", "decorative",
      "credit", "folder", "slug", "focalPoint", "uploadedBy", "addedAt",
    ],
    variantsToRegenerate: [...planned],
    staleVariants: currentVariants.filter((src) => !planned.includes(src)),
    warnings,
    refusals,
  };
}

/**
 * The detail record after an executed replace: same path, slug
 * and metadata; new kind/bytes/dimensions; history appended.
 * Throws when the plan was refused — a refused plan must never
 * be recorded as done.
 */
export function applyReplaceToDetail(
  detail: AttachmentDetail,
  plan: ReplaceFilePlan,
  replacement: ReplacementFile,
  now: Date = new Date(),
  note = "",
): AttachmentDetail {
  if (plan.refusals.length > 0)
    throw new Error(`This replacement was refused: ${plan.refusals.join(" ")}`);
  if (plan.path !== detail.path)
    throw new Error("The replace plan is for a different file than this attachment.");
  return {
    ...detail,
    kind: normaliseKind(replacement.kind),
    bytes: replacement.bytes,
    width: replacement.width,
    height: replacement.height,
    sizes: detail.sizes.filter((s) => !plan.staleVariants.includes(s.src)),
    replaceHistory: [
      ...detail.replaceHistory,
      {
        replacedAt: now.toISOString(),
        previousKind: detail.kind,
        previousBytes: detail.bytes,
        previousWidth: detail.width,
        previousHeight: detail.height,
        note: note.trim(),
      },
    ],
  };
}

/** Tolerant read of a persisted detail map (path → detail). */
export function parseAttachmentDetails(value: unknown): AttachmentDetail[] {
  if (value === null || typeof value !== "object") return [];
  const rows = Array.isArray(value) ? value : Object.values(value as Record<string, unknown>);
  const out: AttachmentDetail[] = [];
  for (const row of rows) {
    if (row === null || typeof row !== "object" || Array.isArray(row)) continue;
    const r = row as Record<string, unknown>;
    if (typeof r.path !== "string" || r.path === "") continue;
    const base = attachmentDetailFromListing({
      path: r.path,
      alt: typeof r.alt === "string" ? r.alt : "",
      title: typeof r.title === "string" ? r.title : "",
      caption: typeof r.caption === "string" ? r.caption : "",
      folder: typeof r.folder === "string" ? r.folder : "",
      kind: typeof r.kind === "string" ? r.kind : "",
      bytes: typeof r.bytes === "number" ? r.bytes : 0,
      width: typeof r.width === "number" ? r.width : 0,
      height: typeof r.height === "number" ? r.height : 0,
      addedAt: typeof r.addedAt === "string" ? r.addedAt : "",
      usedIn: Array.isArray(r.usedIn) ? r.usedIn.filter((u): u is string => typeof u === "string") : [],
    });
    out.push({
      ...base,
      description: typeof r.description === "string" ? r.description : "",
      decorative: r.decorative === true,
      credit: typeof r.credit === "string" ? r.credit : "",
      uploadedBy: typeof r.uploadedBy === "string" ? r.uploadedBy : "",
      slug: typeof r.slug === "string" && SLUG_RE.test(r.slug) ? r.slug : base.slug,
      focalPoint:
        r.focalPoint !== null && typeof r.focalPoint === "object" &&
        typeof (r.focalPoint as Record<string, unknown>).x === "number" &&
        typeof (r.focalPoint as Record<string, unknown>).y === "number"
          ? {
              x: Math.min(1, Math.max(0, (r.focalPoint as { x: number }).x)),
              y: Math.min(1, Math.max(0, (r.focalPoint as { y: number }).y)),
            }
          : null,
      sizes: Array.isArray(r.sizes)
        ? (r.sizes as AttachmentSize[]).filter((s) => s && typeof s.src === "string")
        : base.sizes,
      replaceHistory: Array.isArray(r.replaceHistory)
        ? (r.replaceHistory as AttachmentReplaceRecord[]).filter(
            (h) => h && typeof h.replacedAt === "string",
          )
        : [],
    });
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}
