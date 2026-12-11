/**
 * Kelik Studio — community plugins (spec 3.15, Plugin SDK).
 *
 * Third-party extensions install through a stricter door than
 * first-party registry components:
 *
 * 1. **Inspect** — the package is loaded hostile-safe, the full
 *    gauntlet runs (manifest, permission audit, compiled test
 *    page, proof, budgets, XSS fuzz), and Studio shows the
 *    plain-language permissions screen derived from the manifest.
 * 2. **Approve** — install requires the owner to have approved
 *    exactly those permissions. Community-badge packages need a
 *    second explicit acknowledgement ("not CI-verified").
 * 3. **Install** — snapshot → write components + records → full
 *    site build gate → restore on any failure (KL3159). The
 *    content hash is pinned in kelik.json; a later package with
 *    the same version but different bytes is refused.
 * 4. **Update** — the new package is gauntleted again, permission
 *    changes are diffed (anything newly granted needs fresh
 *    approval), then the same gate applies. Downgrades refuse.
 * 5. **Uninstall** — removes components and records; USE blocks
 *    are removed only with force; the extension's data tables
 *    stay unless the owner explicitly chooses to delete them
 *    (deleting data removes the DATA declarations the install
 *    scaffolded and is itself gated).
 *
 * Data scaffolding: when an extension declares a table the site
 * does not have, install creates it as a LOCAL typed table on a
 * generated page (`src/ext-<name>-data.kelik`, not in the menu)
 * carrying the manifest's seed rows, and records that file so
 * uninstall can offer to remove it. Pages that USE the
 * extension's components get the DATA declaration inserted on
 * insert when missing (see insertPluginComponent).
 */
import type { EditorStore } from "../editor/store.js";
import { type ExtensionPermissions } from "../plugins-sdk/manifest.js";
import { type ExtensionBadge, type MarketplaceEntry, type RegistryFetchBytes } from "../plugins-sdk/marketplace.js";
import { type ExtensionPackage } from "../plugins-sdk/package.js";
export interface InstalledPlugin {
    name: string;
    version: string;
    author: string;
    description: string;
    category: string;
    badge: ExtensionBadge | "local";
    hash: string;
    source: string;
    components: {
        name: string;
        slug: string;
        file: string;
    }[];
    settings: {
        name: string;
        label: string;
        type: string;
        choices?: string[];
        help?: string;
    }[];
    settingValues: Record<string, string>;
    permissions: ExtensionPermissions;
    permissionLines: string[];
    dataFile: string | null;
    usedIn: string[];
}
export interface PluginInspection {
    ok: boolean;
    name: string;
    version: string;
    author: string;
    description: string;
    category: string;
    badge: ExtensionBadge | "local";
    hash: string;
    permissionLines: string[];
    gauntlet: {
        ok: boolean;
        checks: {
            name: string;
            ok: boolean;
            detail: string;
        }[];
    };
    problems: string[];
    /** Installed version when this plugin is already present. */
    installedVersion: string | null;
    /** Permission additions an update would newly grant. */
    permissionAdditions: string[];
}
/** Inspect a package: gauntlet + permissions screen data. No writes. */
export declare function inspectPlugin(store: EditorStore, pkg: ExtensionPackage, badge: ExtensionBadge | "local"): PluginInspection;
export interface InstallOptions {
    badge: ExtensionBadge | "local";
    /** Owner approved the permissions screen. */
    approved: boolean;
    /** Owner acknowledged a community (not CI-verified) package. */
    communityAck?: boolean;
    source: string;
}
/**
 * Install or update a plugin package. Refuses (KL3159) when:
 * permissions were not approved, a community package was not
 * acknowledged, the gauntlet fails, the version is a downgrade,
 * the same version carries different bytes than the pinned hash,
 * an update newly grants permissions without fresh approval, or
 * the site build gate fails.
 */
export declare function installPlugin(store: EditorStore, pkg: ExtensionPackage, options: InstallOptions): Promise<InstalledPlugin>;
/** Uninstall a plugin. Data tables stay unless deleteData is true. */
export declare function uninstallPlugin(store: EditorStore, name: string, options: {
    force: boolean;
    deleteData: boolean;
}): Promise<void>;
/**
 * Insert a plugin component into a page, scaffolding any DATA
 * declaration the page needs for the component's tables.
 */
export declare function insertPluginComponent(store: EditorStore, name: string, componentName: string, pageFile: string): Promise<void>;
/** Apply plugin settings (validated, gated, USE sites rewritten). */
export declare function applyPluginSettings(store: EditorStore, name: string, values: Record<string, string>): Promise<InstalledPlugin>;
/** All installed community plugins. */
export declare function listPlugins(store: EditorStore): InstalledPlugin[];
/** Inspect an uploaded zip (Studio drag-drop). No writes. */
export declare function inspectPluginZip(store: EditorStore, bytes: Buffer): {
    inspection: PluginInspection | null;
    problems: string[];
};
/** Install an uploaded zip after approval. */
export declare function installPluginZip(store: EditorStore, bytes: Buffer, options: {
    approved: boolean;
    communityAck?: boolean;
}): Promise<InstalledPlugin>;
/** Marketplace gallery + installed state. */
export declare function pluginGallery(store: EditorStore, options?: {
    registryUrl?: string;
    fetchBytes?: RegistryFetchBytes;
    projectDir?: string;
}): Promise<{
    entries: (MarketplaceEntry & {
        installedVersion: string | null;
        updateAvailable: boolean;
    })[];
    cached: boolean;
    source: string;
    problems: string[];
}>;
/** Install (or update) from the marketplace by name. */
export declare function installPluginFromRegistry(store: EditorStore, name: string, options: {
    approved: boolean;
    communityAck?: boolean;
    registryUrl?: string;
    fetchBytes?: RegistryFetchBytes;
    projectDir?: string;
}): Promise<InstalledPlugin>;
/** Inspect a marketplace entry without installing. */
export declare function inspectPluginFromRegistry(store: EditorStore, name: string, options?: {
    registryUrl?: string;
    fetchBytes?: RegistryFetchBytes;
    projectDir?: string;
}): Promise<PluginInspection>;
/** Load a package from a folder/zip path (CLI + tests). */
export declare function loadPluginPackage(source: string): {
    pkg: ExtensionPackage | null;
    problems: string[];
};
