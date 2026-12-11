export interface AssetVariant {
    src: string;
    width: number;
    height: number;
    format: "webp" | "jpg" | "png";
    bytes: number;
}
export interface AssetEntry {
    src: string;
    width: number;
    height: number;
    bytes: number;
    variants: AssetVariant[];
}
export interface AssetManifest {
    version: 1;
    assets: Record<string, AssetEntry>;
}
export declare function emptyManifest(): AssetManifest;
export declare function parseManifest(json: string): AssetManifest | null;
/** Typical variant bytes for one entry: width closest to but not exceeding 960, else smallest. */
export declare function typicalBytesFor(entry: AssetEntry): number;
export declare function manifestBytesFor(manifest: AssetManifest, srcs: string[]): number;
export declare function srcsetFor(entry: AssetEntry): string;
export declare function pickVariant(entry: AssetEntry, neededWidth: number): AssetVariant | null;
