import { type AssetManifest } from "./manifest.js";
import { variantPath, type AssetPlanOptions } from "./plan.js";
export interface ProcessOptions extends AssetPlanOptions {
    outDir: string;
    baseDir: string;
}
export declare function processAssets(srcs: string[], options: ProcessOptions): Promise<{
    manifest: AssetManifest;
    processed: string[];
    skipped: {
        src: string;
        reason: string;
    }[];
    savedBytes: number;
}>;
export declare function writeManifest(manifest: AssetManifest, path: string): Promise<void>;
export { variantPath };
