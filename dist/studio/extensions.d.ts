/**
 * Kelik Studio — Extensions (spec 3.13, Studio Power Pack).
 *
 * The WordPress-plugins analogue with Kelik's guarantee intact:
 * an extension is a registry component, and installing one runs
 * the full build + proof/verify gate over the whole site. A
 * component that would break any page — or fail any proof
 * claim — cannot be installed; Studio shows the plain reason
 * and the site is left exactly as it was (KL3134).
 *
 * Every mutation (install, uninstall, settings, insert) follows
 * the same pattern: snapshot the touched files, apply the
 * change, run buildSite; on failure restore the snapshot. The
 * live site is never touched by these operations — publishing
 * stays a separate, step-up-gated action.
 *
 * Settings map onto component props: applying a setting rewrites
 * the USE prop values on every page that uses the component,
 * then re-runs the gate.
 */
import { type ExtensionSetting, type RegistryComponent, type RegistryIndex } from "../registry.js";
import type { EditorStore } from "../editor/store.js";
export interface ExtensionInfo {
    name: string;
    component: string;
    version: string;
    description: string;
    category: string;
    tags: string[];
    installed: boolean;
    installedVersion: string | null;
    updateAvailable: boolean;
    settings: ExtensionSetting[];
    /** Current values: USE-site values, else declared defaults. */
    settingValues: Record<string, string>;
    /** Page files that USE this component. */
    usedIn: string[];
    minKelik: string | null;
    /** True when this Kelik is older than the extension needs. */
    needsNewerKelik: boolean;
}
/** Declared settings, or every prop as a TEXT setting. */
export declare function extensionSettings(entry: RegistryComponent): ExtensionSetting[];
/** The Extensions gallery: every registry entry + install state. */
export declare function listExtensions(store: EditorStore, index?: RegistryIndex): ExtensionInfo[];
/**
 * Install (or update) an extension. The component source is
 * validated like `kelik add` (parse + name match), then the
 * whole site must still build and verify.
 */
export declare function installExtension(store: EditorStore, name: string, options?: {
    index?: RegistryIndex;
    registryDir?: string;
}): Promise<ExtensionInfo>;
/** Uninstall an extension; refuses while pages still USE it. */
export declare function uninstallExtension(store: EditorStore, name: string, force: boolean, options?: {
    index?: RegistryIndex;
}): Promise<void>;
/**
 * Apply extension settings: rewrite USE prop values on every
 * page using the component, record the values in kelik.json,
 * and re-run the gate.
 */
export declare function applyExtensionSettings(store: EditorStore, name: string, values: Record<string, string>, options?: {
    index?: RegistryIndex;
}): Promise<ExtensionInfo>;
/**
 * Insert an installed extension at the end of a page's BODY
 * (inside MAIN when the page has one), then re-run the gate.
 */
export declare function insertExtension(store: EditorStore, name: string, pageFile: string, options?: {
    index?: RegistryIndex;
}): Promise<void>;
