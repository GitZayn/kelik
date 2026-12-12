/**
 * Speed-budget measurement (3.20): total page weight and request
 * count, extending the BUDGET/REQUESTS proof contract (KL3022 /
 * KL3023 / KL3085).
 *
 * The document alone is not the page weight: a 3 KB page that
 * references a 4 MB local hero image and a 200 KB local font is a
 * 4.2 MB page. This module extracts every subresource a browser
 * downloads for the emitted document (images, video/audio,
 * stylesheets, font preloads and @font-face files, scripts,
 * CSS url()s, canvas scene sources), classifies each as local or
 * external, and — given the build's measured local file sizes —
 * totals the real page weight with the largest contributors named.
 *
 * Honest limits: external file sizes are unknowable at build time
 * (they count toward the request budget, not the byte budget);
 * srcset variants are not summed (a browser downloads one variant;
 * the asset manifest's typical-variant bytes already count);
 * lazy/below-fold media still counts (conservative); URLs built
 * at runtime by interactions are not seen.
 */
export interface WeightContributor {
    /** Referenced URL/path as emitted (document parts use their part name). */
    url: string;
    kind: "document" | "local" | "external" | "manifest";
    /** Measured bytes; null when unknowable (external / missing local). */
    bytes: number | null;
}
export interface PageWeight {
    /** UTF-8 bytes of the document itself. */
    documentBytes: number;
    /** Sum of known local subresource file sizes. */
    localBytes: number;
    /** Typical-variant manifest bytes (already counted by spec 3.6). */
    manifestBytes: number;
    /** documentBytes + localBytes + manifestBytes. */
    totalBytes: number;
    /** Distinct subresource URLs (local + external; document excluded). */
    totalRequests: number;
    /** Distinct external (http/https/protocol-relative) subresources. */
    externalRequests: number;
    /** Local references whose file size the build did not supply. */
    unknownLocal: string[];
    /** Contributors, largest known first (unknown/external last). */
    contributors: WeightContributor[];
}
/** True for http(s):// and protocol-relative // URLs. */
export declare function isExternalUrl(url: string): boolean;
/**
 * Normalise a local reference to the project-relative path the
 * build measures: strips ./ and leading /, query and fragment.
 */
export declare function normaliseLocalPath(url: string): string;
/**
 * Distinct subresource URLs a browser downloads for `doc`.
 * Anchor hrefs are navigation, not subresources, and are excluded;
 * preconnect/dns-prefetch hints download no file and are excluded.
 */
export declare function extractSubresourceUrls(doc: string): string[];
/**
 * Measure total page weight. `assetSizes` maps project-relative
 * local paths to file sizes (supplied by `kelik build`/`compile`);
 * `manifestPaths` are local images whose typical-variant bytes
 * (`manifestBytes`) already count, so their original file size is
 * not double-counted. `parts` names document-internal contributors
 * (runtime/scene/css/...) for the diagnostic.
 */
export declare function measurePageWeight(doc: string, documentBytes: number, options?: {
    assetSizes?: Record<string, number>;
    manifestBytes?: number;
    manifestPaths?: ReadonlySet<string>;
    parts?: Record<string, number>;
}): PageWeight;
/** "images/hero.jpg 4,200,000 bytes, runtime 12,000 bytes, ..." (largest first). */
export declare function largestWeightContributors(weight: PageWeight, count?: number): string;
