/**
 * Component registry (spec 3.10): local-first distribution of
 * reusable COMPONENTs.
 *
 * A registry is an index JSON plus one .kelik file per
 * component. The kelik package ships a built-in registry
 * (registry/ in the package); projects may point at a remote
 * registry (e.g. a GitHub-hosted index) via --registry or the
 * kelik.json "registry" URL. Remote registries must be https —
 * plain http is refused except for localhost (tests).
 *
 * `kelik add <name>` copies the component source into the
 * project's components/ directory and records {version,
 * component, file, registry} in kelik.json "components". The
 * compiler loads installed components through the expansion
 * phase, so pages instantiate them with USE "<Component>".
 *
 * Security: registry content is Kelik source — the closed
 * vocabulary cannot execute arbitrary code — but it is still
 * validated before install: the index must match the schema
 * below, component files must parse as COMPONENT blocks, and
 * the declared component name must match the index entry.
 * Nothing is installed from an index that fails validation.
 */
import type { ComponentNode } from "./ast.js";
import { type Diagnostic } from "./diagnostics.js";
import { type KelikProject } from "./project.js";
export interface RegistryProp {
    name: string;
    type: string;
    required?: boolean;
    default?: string;
}
/**
 * One user-facing setting an extension declares (spec 3.13).
 * Settings map onto the component's props: changing a setting in
 * Studio rewrites the USE prop values across the site's pages.
 */
export interface ExtensionSetting {
    /** Prop name the setting controls. */
    name: string;
    /** Plain-language label shown in Studio. */
    label: string;
    type: "TEXT" | "NUMBER" | "BOOL" | "CHOICE";
    default?: string;
    /** Allowed values for CHOICE settings. */
    choices?: string[];
}
/**
 * Extension manifest block (spec 3.13): how a registry component
 * presents itself in Studio's Extensions section. Designed so
 * third-party registries can ship extensions later; every field
 * is validated here, and installing still runs the full
 * proof/verify gate regardless of origin.
 */
export interface ExtensionManifest {
    /** Gallery grouping, e.g. "Header & footer". */
    category?: string;
    /** Minimum Kelik version the extension needs, e.g. "3.13". */
    minKelik?: string;
    settings?: ExtensionSetting[];
}
export interface RegistryComponent {
    /** Registry slug used by `kelik add <name>`, e.g. "contact-form". */
    name: string;
    /** The COMPONENT name pages pass to USE, e.g. "ContactForm". */
    component: string;
    /** Component version, e.g. "1.0.0". */
    version: string;
    description: string;
    /** Component source path, relative to the index (or absolute https URL). */
    file: string;
    tags?: string[];
    props: RegistryProp[];
    /** Studio Extensions manifest (spec 3.13); absent = derive from props. */
    extension?: ExtensionManifest;
}
export interface RegistryIndex {
    registryVersion: 1;
    name?: string;
    description?: string;
    components: RegistryComponent[];
}
export declare class RegistryError extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}
/** Directory holding the built-in registry (registry/ in the package). */
export declare function builtinRegistryDir(): string;
/** True for localhost hostnames where plain http is allowed (tests). */
export declare function isLocalhost(hostname: string): boolean;
/**
 * Enforce the registry transport rule: https everywhere, http
 * only for localhost. Throws RegistryError (KL4080) otherwise.
 */
export declare function assertRegistryUrlAllowed(rawUrl: string): URL;
/**
 * Validate a parsed registry index against the schema. Returns
 * the typed index, or throws RegistryError (KL4081) naming the
 * first problem. Nothing installs from an invalid index.
 */
export declare function validateRegistryIndex(raw: unknown): RegistryIndex;
/** Load and validate the built-in registry index. */
export declare function loadBuiltinRegistry(dir?: string): RegistryIndex;
export type RegistryFetch = (url: string) => Promise<{
    ok: boolean;
    status: number;
    text(): Promise<string>;
}>;
/** Fetch and validate a remote registry index. */
export declare function fetchRegistryIndex(indexUrl: string, fetchFn?: RegistryFetch): Promise<RegistryIndex>;
export interface ResolvedRegistry {
    index: RegistryIndex;
    /** "builtin", or the index URL the registry came from. */
    source: string;
    /** Read one component's source by its index entry. */
    readComponent(entry: RegistryComponent): Promise<string>;
}
/**
 * Resolve the registry to use: an explicit URL wins, then the
 * project's kelik.json "registry", then the built-in registry.
 */
export declare function resolveRegistry(options: {
    registryUrl?: string;
    project?: KelikProject | null;
    builtinDir?: string;
    fetchFn?: RegistryFetch;
}): Promise<ResolvedRegistry>;
export interface InstallResult {
    name: string;
    component: string;
    version: string;
    previousVersion: string | null;
    /** True when the installed version differs from the previous record. */
    changed: boolean;
    /** Project-relative path the component was written to. */
    file: string;
    source: string;
}
/**
 * Install one component into a project: validate its source
 * (parses as COMPONENT blocks, declares the component the index
 * promises), write components/<name>.kelik, and record the
 * install in kelik.json. Re-adding reports the version change.
 */
export declare function installComponent(projectDir: string, name: string, options?: {
    registryUrl?: string;
    builtinDir?: string;
    fetchFn?: RegistryFetch;
}): Promise<InstallResult>;
/** Search a registry index by name, component, description and tags. */
export declare function searchRegistry(index: RegistryIndex, term: string): RegistryComponent[];
/**
 * Load a project's installed components for the expansion phase:
 * parse each recorded component file, tag its spans with the
 * file path, and collect diagnostics (missing files and parse
 * errors are KL3070 errors naming the file).
 */
export declare function loadInstalledComponents(projectDir: string, project: KelikProject): {
    components: ComponentNode[];
    diagnostics: Diagnostic[];
};
