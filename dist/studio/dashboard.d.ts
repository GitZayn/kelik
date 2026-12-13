/**
 * Kelik Studio — Dashboard home model (pure, browser-safe).
 *
 * The dashboard home screen as data, shared by both Studios:
 * at-a-glance counts, the recent-activity feed, quick drafts,
 * screen options (which widgets show, persisted per user), help
 * tabs, the top toolbar, and the command palette (fuzzy search
 * over screens and actions, keyboard-ready).
 *
 * Nothing here touches the DOM, the filesystem or the network.
 * Counts and events are supplied by the caller from wherever
 * they already live (this website's own database or the
 * labelled local-only store) — there is no central store.
 * Quick drafts publish into the existing post shape (blog.ts);
 * the import is type-only so this module stays browser-safe.
 */
import type { Post } from "./blog.js";
import { type Capability, type StudioRole } from "./users.js";
export interface DashboardCounts {
    pages?: number;
    posts?: number;
    draftPosts?: number;
    scheduledPosts?: number;
    media?: number;
    comments?: number;
    pendingComments?: number;
    products?: number;
    orders?: number;
    pendingOrders?: number;
    users?: number;
    formSubmissions?: number;
    bookings?: number;
}
export interface AtAGlanceItem {
    id: keyof DashboardCounts;
    label: string;
    count: number;
    /** Studio screen the count links to. */
    href: string;
    /** Short plain-language hint, e.g. what needs attention. */
    hint: string;
    /** True when the count is work waiting for the owner. */
    needsAttention: boolean;
}
/**
 * At-a-glance rows in a fixed order. Only counts the caller
 * supplied are shown (a site with no shop should not show
 * "0 products"); supplied values are cleaned to whole,
 * non-negative numbers.
 */
export declare function atAGlance(counts: DashboardCounts): AtAGlanceItem[];
/** Total work waiting (pending comments + pending orders). */
export declare function attentionTotal(counts: DashboardCounts): number;
export type ActivityKind = "post-published" | "post-draft" | "page-edited" | "media-uploaded" | "comment" | "order" | "form-submission" | "booking" | "user-joined" | "theme-changed" | "published" | "other";
export interface ActivityEvent {
    id: string;
    kind: ActivityKind;
    /** What happened, in plain words, e.g. the post title. */
    title: string;
    actor?: string;
    /** ISO datetime. */
    at: string;
    href?: string;
}
export interface ActivityItem extends ActivityEvent {
    /** "Published a post", "New comment", … */
    label: string;
    /** "just now", "5 minutes ago", "3 days ago", or the date. */
    when: string;
}
export declare const ACTIVITY_LABELS: Record<ActivityKind, string>;
export declare function relativeTime(at: string, now?: Date): string;
/**
 * Newest first, capped at `limit` (default 10). Events with an
 * unreadable date sort last rather than disappearing, and the
 * caller's array is never mutated.
 */
export declare function activityFeed(events: ActivityEvent[], options?: {
    limit?: number;
    now?: Date;
}): ActivityItem[];
export interface QuickDraft {
    id: string;
    title: string;
    body: string;
    createdAt: string;
    updatedAt: string;
}
export declare function createQuickDraft(input: {
    title?: string;
    body?: string;
}, options?: {
    now?: Date;
    id?: string;
}): QuickDraft;
/** Newest edited first. */
export declare function listQuickDrafts(drafts: QuickDraft[]): QuickDraft[];
export declare function updateQuickDraft(drafts: QuickDraft[], id: string, patch: {
    title?: string;
    body?: string;
}, now?: Date): QuickDraft[];
export declare function deleteQuickDraft(drafts: QuickDraft[], id: string): QuickDraft[];
/**
 * Turn a quick draft into a real post in the existing post
 * shape (blog.ts). Publishing is the caller's explicit choice:
 * `publish: false` (default) saves it as a normal draft post.
 */
export declare function quickDraftToPost(draft: QuickDraft, options?: {
    author?: string;
    existingSlugs?: Iterable<string>;
    publish?: boolean;
    now?: Date;
}): Post;
/** Publish one quick draft: returns the post and the remaining drafts. */
export declare function publishQuickDraft(drafts: QuickDraft[], id: string, options?: {
    author?: string;
    existingSlugs?: Iterable<string>;
    now?: Date;
}): {
    post: Post;
    drafts: QuickDraft[];
};
export interface DashboardWidget {
    id: string;
    label: string;
    description: string;
    defaultVisible: boolean;
    capability?: Capability;
}
export declare const DASHBOARD_WIDGETS: DashboardWidget[];
/**
 * The persisted shape (stored with the user's own settings in
 * this website's database / local store — never centrally).
 * `hidden` lists widgets switched off; `order` is the owner's
 * widget order when they have rearranged the dashboard.
 */
export interface ScreenOptions {
    version: 1;
    hidden: string[];
    order: string[];
}
export declare function defaultScreenOptions(): ScreenOptions;
/** Read a persisted value tolerantly: unknown ids are dropped. */
export declare function parseScreenOptions(value: unknown): ScreenOptions;
export declare function toggleWidget(options: ScreenOptions, widgetId: string, visible?: boolean): ScreenOptions;
/** Widgets to render, in the owner's order, gated by role. */
export declare function visibleWidgets(options: ScreenOptions, role?: StudioRole): DashboardWidget[];
export interface HelpTab {
    id: string;
    label: string;
    body: string[];
}
/** Help tabs for a Studio screen id ("dashboard", "posts", …). */
export declare function helpTabs(screen?: string): HelpTab[];
export interface ToolbarItem {
    id: string;
    label: string;
    href: string;
    group: "site" | "new" | "attention" | "account";
    capability?: Capability;
}
/** Top-toolbar items this role may use (capabilities from users.ts). */
export declare function toolbarItems(role: StudioRole): ToolbarItem[];
export interface CommandItem {
    id: string;
    label: string;
    group: "Screens" | "Actions" | "Settings";
    href: string;
    keywords: string[];
    capability?: Capability;
}
export declare const COMMAND_ITEMS: CommandItem[];
export interface CommandResult {
    item: CommandItem;
    score: number;
    /** Position in the result list — the keyboard selection index. */
    index: number;
}
/**
 * Fuzzy score: exact/prefix/substring matches on the label beat
 * keyword matches, which beat a scattered subsequence match
 * ("mdlb" finds "Media library"). Returns -1 for no match.
 */
export declare function fuzzyScore(query: string, text: string): number;
/**
 * Search screens and actions for the command palette. Results
 * are keyboard-ready: render them in order, track one selected
 * `index`, move it with moveCommandSelection, Enter opens href.
 * An empty query lists everything the role may use, in order.
 */
export declare function searchCommands(query: string, options?: {
    role?: StudioRole;
    extra?: CommandItem[];
    limit?: number;
}): CommandResult[];
/** Move the palette selection by `delta`, wrapping at both ends. */
export declare function moveCommandSelection(current: number, delta: number, count: number): number;
