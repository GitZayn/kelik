/**
 * Kelik Plugin SDK — extension packages (spec 3.15).
 *
 * A package is a folder or a .zip containing `kelik-extension.json`,
 * the declared `.kelik` component files, and optionally README /
 * LICENSE / test fixtures. Loading is hostile-input safe:
 *
 * - Paths are normalized and confined: no absolute paths, no `..`,
 *   no drive letters, no backslash tricks, no symlinks.
 * - Only declarative file types are allowed (.kelik, .json, .md,
 *   .txt). A .js/.html/.php file in the package is KL3155 — an
 *   extension has no code to ship.
 * - Size and count caps (64 files, 5 MB total, 1 MB per file) are
 *   enforced on the *uncompressed* sizes, so zip bombs fail.
 * - The content hash (SHA-256 over the canonical manifest plus
 *   every file's bytes, path-sorted) is recorded at install;
 *   a package whose bytes change under the same version cannot
 *   silently replace the installed one (KL3159).
 *
 * The zip reader/writer is dependency-free (store + deflate via
 * node:zlib) so the SDK adds no supply-chain surface.
 */
import { type ExtensionDiagnostic, type ExtensionManifest } from "./manifest.js";
export interface PackageFile {
    /** Package-relative path with forward slashes. */
    path: string;
    content: Buffer;
}
export interface ExtensionPackage {
    manifest: ExtensionManifest;
    /** Raw manifest JSON value (pre-validation shape). */
    manifestRaw: unknown;
    files: PackageFile[];
    /** Component sources by package-relative path. */
    componentSources: Map<string, string>;
    /** Optional test settings (test/settings.json), when shipped. */
    testSettings: Record<string, string> | null;
    /** sha256 content hash, hex. */
    hash: string;
    /** Where the package came from: a folder path, zip path, or URL. */
    origin: string;
}
export declare const MAX_FILES = 64;
export declare const MAX_TOTAL_BYTES: number;
export declare const MAX_FILE_BYTES: number;
/**
 * Normalize a package-relative path, or return null when it
 * escapes the package (absolute, drive letter, `..`, empty).
 */
export declare function safePackagePath(raw: string): string | null;
/** Content hash: canonical manifest + sorted file bytes. */
export declare function packageHash(manifestRaw: unknown, files: PackageFile[]): string;
/** Load an extension package from a folder. */
export declare function loadPackageFromDir(dir: string): {
    pkg: ExtensionPackage | null;
    diagnostics: ExtensionDiagnostic[];
};
/** Read a zip buffer into package files, enforcing every cap. */
export declare function readZipPackage(data: Buffer, origin: string): {
    pkg: ExtensionPackage | null;
    diagnostics: ExtensionDiagnostic[];
};
/** Load a package from a .zip file on disk. */
export declare function loadPackageFromZip(zipPath: string): {
    pkg: ExtensionPackage | null;
    diagnostics: ExtensionDiagnostic[];
};
/** Load a package from a folder or .zip path (auto-detected). */
export declare function loadPackage(source: string): {
    pkg: ExtensionPackage | null;
    diagnostics: ExtensionDiagnostic[];
};
/** Write a deterministic zip (deflate) for `kelik extension pack`. */
export declare function writeZip(files: PackageFile[]): Buffer;
