/**
 * Kelik Studio — media edit model (pure, browser-safe).
 *
 * Crop, rotate, scale and flip as a *plan*: this module does
 * the transform maths (output dimensions, crop rectangles,
 * regenerated sizes) and validates the request, but it never
 * touches pixels. The honest split, stated wherever the UI
 * shows it: pixel work runs at edit time in the browser canvas
 * (hosted Studio) or through sharp on the server (editor
 * Studio), following the plan this module computes. Both
 * runtimes therefore produce the same sizes from the same plan.
 */

export const MEDIA_EDIT_RUNTIME_NOTE =
  "This plan is computed by Kelik; the pixels themselves are " +
  "edited in your browser (or by the image engine on the " +
  "server) when you save. The original file is kept until you " +
  "confirm the edit.";

export interface EditableImage {
  path: string;
  width: number;
  height: number;
  bytes?: number;
  kind?: string;
}

export type MediaEditOp =
  | { op: "crop"; x: number; y: number; width: number; height: number }
  | { op: "rotate"; degrees: number }
  | { op: "scale"; width?: number; height?: number }
  | { op: "flip"; axis: "horizontal" | "vertical" };

export interface Dimensions {
  width: number;
  height: number;
}

export interface MediaEditStep {
  op: MediaEditOp;
  input: Dimensions;
  output: Dimensions;
  /** Plain-language instruction for the pixel runtime. */
  instruction: string;
}

export type ImageSizeName = "thumbnail" | "medium" | "large" | "full";

export interface RegeneratedSize extends Dimensions {
  name: ImageSizeName;
  /** File path for this size (full = the edited file itself). */
  path: string;
  /** Thumbnail is a square crop; the others fit inside a box. */
  cropped: boolean;
}

export interface MediaEditPlan {
  source: EditableImage;
  steps: MediaEditStep[];
  final: Dimensions;
  sizes: RegeneratedSize[];
  runtimeNote: string;
}

/** Size boxes the library regenerates after every edit. */
export const IMAGE_SIZE_BOXES: Record<Exclude<ImageSizeName, "full">, Dimensions & { cropped: boolean }> = {
  thumbnail: { width: 150, height: 150, cropped: true },
  medium: { width: 300, height: 300, cropped: false },
  large: { width: 1024, height: 1024, cropped: false },
};

const MAX_DIMENSION = 8000;
const MAX_UPSCALE = 4;

function isPositiveInt(value: number): boolean {
  return Number.isInteger(value) && value > 0;
}

function checkImage(image: EditableImage, problems: string[]): void {
  if (!image.path.trim()) problems.push("The image has no file path.");
  if (!isPositiveInt(image.width) || !isPositiveInt(image.height)) {
    problems.push("The image size is unknown, so it cannot be edited safely. Re-upload it so Kelik can measure it.");
  }
}

/** Dimensions after one op, or a problem message. */
function stepOutput(
  input: Dimensions,
  op: MediaEditOp,
): { output: Dimensions; instruction: string } | { problem: string } {
  switch (op.op) {
    case "crop": {
      if (![op.x, op.y, op.width, op.height].every((n) => Number.isInteger(n))) {
        return { problem: "Crop values must be whole pixels." };
      }
      if (op.width <= 0 || op.height <= 0) {
        return { problem: "The crop area is empty — drag a box with some width and height." };
      }
      if (op.x < 0 || op.y < 0 || op.x + op.width > input.width || op.y + op.height > input.height) {
        return {
          problem: `The crop box (${op.x},${op.y} ${op.width}×${op.height}) falls outside the ${input.width}×${input.height} image.`,
        };
      }
      return {
        output: { width: op.width, height: op.height },
        instruction: `Crop to x=${op.x}, y=${op.y}, ${op.width}×${op.height}.`,
      };
    }
    case "rotate": {
      if (!Number.isFinite(op.degrees) || op.degrees === 0) {
        return { problem: "Choose an angle to rotate by." };
      }
      const radians = (Math.abs(op.degrees) * Math.PI) / 180;
      const cos = Math.abs(Math.cos(radians));
      const sin = Math.abs(Math.sin(radians));
      const width = Math.round(input.width * cos + input.height * sin);
      const height = Math.round(input.width * sin + input.height * cos);
      return {
        output: { width, height },
        instruction: `Rotate ${op.degrees}° (canvas grows to fit, corners stay transparent/blank).`,
      };
    }
    case "scale": {
      if (op.width === undefined && op.height === undefined) {
        return { problem: "Give a new width, a new height, or both." };
      }
      if ((op.width !== undefined && !isPositiveInt(op.width)) ||
          (op.height !== undefined && !isPositiveInt(op.height))) {
        return { problem: "New sizes must be whole pixels above zero." };
      }
      let width = op.width;
      let height = op.height;
      if (width !== undefined && height === undefined) {
        height = Math.max(1, Math.round((input.height * width) / input.width));
      }
      if (height !== undefined && width === undefined) {
        width = Math.max(1, Math.round((input.width * height) / input.height));
      }
      const out = { width: width as number, height: height as number };
      if (out.width > MAX_DIMENSION || out.height > MAX_DIMENSION) {
        return { problem: `That size is too large — ${MAX_DIMENSION}px per side is the limit.` };
      }
      if (out.width > input.width * MAX_UPSCALE || out.height > input.height * MAX_UPSCALE) {
        return {
          problem: `Scaling up more than ${MAX_UPSCALE}× would look blurry and is refused. Start from a larger original.`,
        };
      }
      const stretched = op.width !== undefined && op.height !== undefined &&
        Math.abs(op.width / op.height - input.width / input.height) > 0.01;
      return {
        output: out,
        instruction: stretched
          ? `Scale to ${out.width}×${out.height} (this stretches the image — the shape changes).`
          : `Scale to ${out.width}×${out.height}, keeping the shape.`,
      };
    }
    case "flip":
      return {
        output: { ...input },
        instruction: op.axis === "horizontal" ? "Flip left-to-right." : "Flip top-to-bottom.",
      };
    default:
      return { problem: "That edit is not supported." };
  }
}

/** Every problem with a proposed edit, in plain language. */
export function validateMediaEdit(image: EditableImage, ops: MediaEditOp[]): string[] {
  const problems: string[] = [];
  checkImage(image, problems);
  if (ops.length === 0) problems.push("No edit chosen yet.");
  if (problems.length > 0) return problems;
  let current: Dimensions = { width: image.width, height: image.height };
  for (const op of ops) {
    const step = stepOutput(current, op);
    if ("problem" in step) {
      problems.push(step.problem);
      break; // later steps depend on this one's size
    }
    current = step.output;
  }
  return problems;
}

/** Fit `dims` inside `box` without upscaling, keeping the shape. */
export function fitWithin(dims: Dimensions, box: Dimensions): Dimensions {
  const scale = Math.min(1, box.width / dims.width, box.height / dims.height);
  return {
    width: Math.max(1, Math.round(dims.width * scale)),
    height: Math.max(1, Math.round(dims.height * scale)),
  };
}

/** Insert "-300x200" before the extension (library variant naming). */
export function sizedPath(path: string, dims: Dimensions): string {
  const dot = path.lastIndexOf(".");
  const slash = path.lastIndexOf("/");
  if (dot <= slash) return `${path}-${dims.width}x${dims.height}`;
  return `${path.slice(0, dot)}-${dims.width}x${dims.height}${path.slice(dot)}`;
}

/**
 * The sizes to regenerate for an edited image: thumbnail
 * (square crop, capped at the image's smaller side), medium
 * and large (fit-in-box, never upscaled), and full.
 */
export function regenerateSizesList(image: EditableImage, final?: Dimensions): RegeneratedSize[] {
  const dims = final ?? { width: image.width, height: image.height };
  const thumbSide = Math.min(IMAGE_SIZE_BOXES.thumbnail.width, dims.width, dims.height);
  const sizes: RegeneratedSize[] = [
    {
      name: "thumbnail",
      width: thumbSide,
      height: thumbSide,
      cropped: true,
      path: sizedPath(image.path, { width: thumbSide, height: thumbSide }),
    },
  ];
  for (const name of ["medium", "large"] as const) {
    const fitted = fitWithin(dims, IMAGE_SIZE_BOXES[name]);
    sizes.push({ name, ...fitted, cropped: false, path: sizedPath(image.path, fitted) });
  }
  sizes.push({ name: "full", ...dims, cropped: false, path: image.path });
  return sizes;
}

/**
 * Compute the full edit plan. Throws with the plain-language
 * problems when the edit is not valid — a refused edit changes
 * nothing.
 */
export function planMediaEdit(image: EditableImage, ops: MediaEditOp[]): MediaEditPlan {
  const problems = validateMediaEdit(image, ops);
  if (problems.length > 0) throw new Error(problems.join(" "));
  const steps: MediaEditStep[] = [];
  let current: Dimensions = { width: image.width, height: image.height };
  for (const op of ops) {
    const step = stepOutput(current, op) as { output: Dimensions; instruction: string };
    steps.push({ op, input: { ...current }, output: step.output, instruction: step.instruction });
    current = step.output;
  }
  return {
    source: { ...image },
    steps,
    final: current,
    sizes: regenerateSizesList(image, current),
    runtimeNote: MEDIA_EDIT_RUNTIME_NOTE,
  };
}

/**
 * A centred crop rectangle for an aspect ratio ("16:9", 1.5),
 * optionally centred on a focal point (0–1 across/down).
 */
export function cropForAspect(
  image: EditableImage,
  ratio: string | number,
  focal: { x: number; y: number } = { x: 0.5, y: 0.5 },
): Extract<MediaEditOp, { op: "crop" }> {
  let target: number;
  if (typeof ratio === "string") {
    const match = /^(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)$/.exec(ratio.trim());
    if (!match) throw new Error(`"${ratio}" is not an aspect ratio like 16:9.`);
    target = Number(match[1]) / Number(match[2]);
  } else {
    target = ratio;
  }
  if (!Number.isFinite(target) || target <= 0) {
    throw new Error("That aspect ratio is not usable.");
  }
  const problems: string[] = [];
  checkImage(image, problems);
  if (problems.length > 0) throw new Error(problems.join(" "));
  let width = image.width;
  let height = Math.round(width / target);
  if (height > image.height) {
    height = image.height;
    width = Math.round(height * target);
  }
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const x = Math.round(Math.min(
    Math.max(0, clamp(focal.x) * image.width - width / 2),
    image.width - width,
  ));
  const y = Math.round(Math.min(
    Math.max(0, clamp(focal.y) * image.height - height / 2),
    image.height - height,
  ));
  return { op: "crop", x, y, width, height };
}

/**
 * Apply a finished plan to the library metadata entry. The
 * entry keeps every other field (alt, folder, caption, usage);
 * width/height move to the edited size and the edit is
 * recorded. Byte size is only updated when the runtime reports
 * the real new size — never guessed.
 */
export function applyEditToMetadata<T extends EditableImage>(
  entry: T,
  plan: MediaEditPlan,
  options: { now?: Date; newBytes?: number } = {},
): T & { editedAt: string; editHistory: string[] } {
  if (entry.path !== plan.source.path) {
    throw new Error("That edit plan was made for a different image.");
  }
  const prior = (entry as { editHistory?: unknown }).editHistory;
  return {
    ...entry,
    width: plan.final.width,
    height: plan.final.height,
    ...(options.newBytes !== undefined ? { bytes: options.newBytes } : {}),
    editedAt: (options.now ?? new Date()).toISOString(),
    editHistory: [
      ...(Array.isArray(prior) ? prior.filter((h): h is string => typeof h === "string") : []),
      plan.steps.map((s) => s.instruction).join(" "),
    ],
  };
}
