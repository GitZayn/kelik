export interface AssetPlanOptions {
    widths?: number[];
    formats?: ("webp" | "jpg")[];
    quality?: number;
}
export declare const DEFAULT_WIDTHS: number[];
export declare const DEFAULT_FORMATS: ("webp" | "jpg")[];
export declare const DEFAULT_QUALITY = 80;
export declare function variantPath(src: string, width: number, format: string): string;
export declare function planVariants(src: string, intrinsicWidth: number, intrinsicHeight: number, options?: AssetPlanOptions): {
    src: string;
    width: number;
    height: number;
    format: string;
}[];
export declare function isProcessableImage(path: string): boolean;
/**
 * Default `sizes` attribute matching Kelik's layout breakpoints
 * (760px mobile, 1200px tablet, 1140px max content width).
 */
export declare function sizesAttr(): string;
