/**
 * Kelik Plugin SDK (spec 3.15) — build extensions people can
 * trust. Declarative packages, permission-audited, proof-gated.
 * See docs/PLUGINS.md.
 */

export {
  MANIFEST_FILE,
  CATEGORIES,
  canonicalJson,
  compareVersions,
  findPollutionKey,
  hostAllowed,
  parseExtensionJson,
  permissionLines,
  validateManifest,
  validateSettingValue,
  type ExtensionComponentDecl,
  type ExtensionDataDecl,
  type ExtensionDiagnostic,
  type ExtensionFieldDecl,
  type ExtensionManifest,
  type ExtensionPermissions,
  type ExtensionSettingDecl,
  type FormDestinationDecl,
  type SettingType,
} from "./manifest.js";
export {
  MAX_FILES,
  MAX_FILE_BYTES,
  MAX_TOTAL_BYTES,
  loadPackage,
  loadPackageFromDir,
  loadPackageFromZip,
  packageHash,
  readZipPackage,
  safePackagePath,
  writeZip,
  type ExtensionPackage,
  type PackageFile,
} from "./package.js";
export { auditPackage, type AuditResult } from "./audit.js";
export {
  buildTestPageSource,
  testExtension,
  testPackage,
  type GauntletCheck,
  type GauntletReport,
} from "./gauntlet.js";
export { scaffoldExtension, type ScaffoldResult } from "./scaffold.js";
export {
  DEFAULT_EXTENSIONS_REGISTRY,
  fetchMarketplacePackage,
  latestEntries,
  loadMarketplaceIndex,
  permissionDiff,
  validateMarketplaceIndex,
  type ExtensionBadge,
  type LoadedIndex,
  type MarketplaceEntry,
  type MarketplaceIndex,
  type RegistryFetchBytes,
} from "./marketplace.js";
