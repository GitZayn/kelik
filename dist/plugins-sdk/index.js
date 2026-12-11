/**
 * Kelik Plugin SDK (spec 3.15) — build extensions people can
 * trust. Declarative packages, permission-audited, proof-gated.
 * See docs/PLUGINS.md.
 */
export { MANIFEST_FILE, CATEGORIES, canonicalJson, compareVersions, findPollutionKey, hostAllowed, parseExtensionJson, permissionLines, validateManifest, validateSettingValue, } from "./manifest.js";
export { MAX_FILES, MAX_FILE_BYTES, MAX_TOTAL_BYTES, loadPackage, loadPackageFromDir, loadPackageFromZip, packageHash, readZipPackage, safePackagePath, writeZip, } from "./package.js";
export { auditPackage } from "./audit.js";
export { buildTestPageSource, testExtension, testPackage, } from "./gauntlet.js";
export { scaffoldExtension } from "./scaffold.js";
export { DEFAULT_EXTENSIONS_REGISTRY, fetchMarketplacePackage, latestEntries, loadMarketplaceIndex, permissionDiff, validateMarketplaceIndex, } from "./marketplace.js";
//# sourceMappingURL=index.js.map