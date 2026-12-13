/**
 * Kelik Studio — verified badge toggle store layer (spec
 * 3.20.7): per-website on/off behind the build gate. Pure
 * source transforms live in badge-pure.ts so the hosted Studio
 * shares them. Existing websites keep their current setting;
 * only an explicit toggle rewrites pages.
 */
import type { EditorStore } from "../editor/store.js";
export { applyBadgeToSource, badgeFromSource } from "./badge-pure.js";
export interface BadgeView {
    /** On when any page of the website currently shows the badge. */
    on: boolean;
    pages: {
        file: string;
        label: string;
        on: boolean;
    }[];
}
export declare function getBadge(store: EditorStore): BadgeView;
/** Flip the badge for the whole website behind the build gate. */
export declare function applyBadge(store: EditorStore, on: boolean): Promise<BadgeView>;
