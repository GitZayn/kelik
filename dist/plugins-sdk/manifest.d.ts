/**
 * Kelik Plugin SDK — extension manifest (spec 3.15).
 *
 * A third-party extension is a declarative package: a
 * `kelik-extension.json` manifest plus one or more `.kelik`
 * COMPONENT files. There is no code to run. The manifest is the
 * contract: identity, components, user-facing settings, the DATA
 * schemas the extension needs, and a permissions declaration
 * naming everything the extension touches (data tables it reads
 * or writes, form destinations, external hosts, effect budgets).
 * The compiler-side audit (audit.ts) proves the components stay
 * inside that declaration; anything outside it is refused before
 * install (KL3157).
 *
 * This is the structural difference from WordPress plugins: a
 * WordPress plugin is arbitrary PHP with full site access. A
 * Kelik extension cannot execute code, cannot inject HTML/JS,
 * cannot reach data it did not declare, and cannot ship a page
 * that fails proof verification. The worst it can do is render
 * content the owner can read, refuse, or remove.
 *
 * Diagnostics are KL3150–KL3159, each with a plain fix.
 */
export interface ExtensionDiagnostic {
    code: string;
    severity: "error" | "warning";
    message: string;
    /** JSON path inside the manifest/package, when known. */
    path?: string;
    /** Plain-language fix the author can apply. */
    fix?: string;
}
export type SettingType = "TEXT" | "NUMBER" | "BOOL" | "CHOICE" | "COLOR" | "URL" | "TEL";
export interface ExtensionSettingDecl {
    /** Setting id (also the Studio field key). Lowercase slug. */
    name: string;
    /** COMPONENT the setting controls. */
    component: string;
    /** PROP on that component the setting writes. */
    prop: string;
    label: string;
    type: SettingType;
    default?: string;
    required?: boolean;
    choices?: string[];
    help?: string;
}
export interface ExtensionComponentDecl {
    /** COMPONENT name pages pass to USE. */
    name: string;
    /** Package-relative .kelik file declaring it. */
    file: string;
    description?: string;
}
export interface ExtensionFieldDecl {
    name: string;
    /** Kelik FIELD type: TEXT/EMAIL/TEL/NUMBER/MONEY/DATE/BOOL/CHOICE/URL. */
    type: string;
    required?: boolean;
    choices?: string[];
}
export interface ExtensionDataDecl {
    /** Table slug, e.g. "reviews". */
    table: string;
    fields: ExtensionFieldDecl[];
    /** Seed rows used by the test harness and first install. */
    seed?: Record<string, string>[];
}
export interface FormDestinationDecl {
    /** Destination name used by SEND / the implicit ACTION. */
    name: string;
    /** "web3forms" (owner's Web3Forms key) or an https endpoint host. */
    kind: "web3forms" | "https";
    /** For kind "https": the exact endpoint URL forms may POST to. */
    url?: string;
}
export interface ExtensionPermissions {
    data: {
        read: string[];
        write: string[];
    };
    forms: {
        destinations: FormDestinationDecl[];
    };
    /** True when a BIND may be LIVE (runtime refresh from a backend). */
    liveData: boolean;
    /** Hosts LINK/BUTTON URLs may point at (exact host or *.host). */
    externalLinks: string[];
    /** Hosts IMAGE/VIDEO sources may load from. */
    externalMedia: string[];
    effects: {
        particles: number;
    };
    budgets: {
        maxDeltaBytes: number;
        maxExternalRequests: number;
    };
}
export interface ExtensionManifest {
    manifestVersion: 1;
    name: string;
    version: string;
    author: string;
    homepage?: string;
    description: string;
    category: string;
    minKelik: string;
    license: string;
    components: ExtensionComponentDecl[];
    settings: ExtensionSettingDecl[];
    data: ExtensionDataDecl[];
    permissions: ExtensionPermissions;
}
export declare const MANIFEST_FILE = "kelik-extension.json";
export declare const CATEGORIES: string[];
/** Reject prototype-pollution keys anywhere in parsed JSON. */
export declare function findPollutionKey(value: unknown, path?: string): string | null;
/** Parse JSON refusing pollution keys and duplicate-ish abuse. */
export declare function parseExtensionJson(text: string, label: string): {
    value: unknown;
    diagnostics: ExtensionDiagnostic[];
};
/** Compare two semver-ish versions: -1, 0, 1. */
export declare function compareVersions(a: string, b: string): number;
/** True when `host` matches a declared pattern (exact or *.suffix). */
export declare function hostAllowed(host: string, patterns: string[]): boolean;
/** Parse + validate a permissions object (manifest or registry index). */
export declare function parsePermissions(raw: unknown, out: ExtensionDiagnostic[]): ExtensionPermissions;
/**
 * Validate a parsed manifest. Returns the typed manifest when
 * there are no errors, plus every diagnostic found (validation
 * collects all problems instead of stopping at the first).
 */
export declare function validateManifest(raw: unknown): {
    manifest: ExtensionManifest | null;
    diagnostics: ExtensionDiagnostic[];
};
/**
 * Validate one setting value against its declared type.
 * Returns a plain problem suffix, or null when valid. Empty is
 * valid unless the setting is required.
 */
export declare function validateSettingValue(setting: ExtensionSettingDecl, value: string): string | null;
/**
 * The plain-language permissions screen: exactly what owners see
 * before approving an install. Derived only from the manifest
 * declaration — the audit proves the components match it.
 */
export declare function permissionLines(manifest: ExtensionManifest): string[];
/** Canonical JSON (sorted keys) for hashing — deterministic. */
export declare function canonicalJson(value: unknown): string;
