export interface AssetPlanOptions {
  widths?: number[];
  formats?: ("webp" | "jpg")[];
  quality?: number;
}

export const DEFAULT_WIDTHS: number[] = [480, 960, 1440];
export const DEFAULT_FORMATS: ("webp" | "jpg")[] = ["webp", "jpg"];
export const DEFAULT_QUALITY = 80;

export function variantPath(src: string, width: number, format: string): string {
  const clean = src.split("?")[0]!.split("#")[0]!;
  const slash = clean.lastIndexOf("/");
  const dot = clean.lastIndexOf(".");
  const base = dot > slash ? clean.slice(0, dot) : clean;
  return `${base}-${width}.${format}`;
}

export function planVariants(
  src: string,
  intrinsicWidth: number,
  intrinsicHeight: number,
  options?: AssetPlanOptions,
): { src: string; width: number; height: number; format: string }[] {
  const widths = options?.widths ?? DEFAULT_WIDTHS;
  const formats = options?.formats ?? DEFAULT_FORMATS;
  const usable = [...new Set(widths)].filter((w) => w > 0 && w < intrinsicWidth).sort((a, b) => a - b);
  const chosen = usable.length > 0 ? usable : [intrinsicWidth];
  const out: { src: string; width: number; height: number; format: string }[] = [];
  for (const width of chosen) {
    const height = Math.max(1, Math.round((intrinsicHeight * width) / intrinsicWidth));
    for (const format of formats) {
      out.push({ src: variantPath(src, width, format), width, height, format });
    }
  }
  return out;
}

export function isProcessableImage(path: string): boolean {
  const clean = path.split("?")[0]!.split("#")[0]!;
  const dot = clean.lastIndexOf(".");
  if (dot < 0) return false;
  const ext = clean.slice(dot + 1).toLowerCase();
  return ext === "jpg" || ext === "jpeg" || ext === "png" || ext === "webp";
}

/**
 * Default `sizes` attribute matching Kelik's layout breakpoints
 * (760px mobile, 1200px tablet, 1140px max content width).
 */
export function sizesAttr(): string {
  return "(max-width: 760px) 100vw, (max-width: 1200px) 80vw, 1140px";
}
