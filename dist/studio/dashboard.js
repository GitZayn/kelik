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
import { roleCan } from "./users.js";
function cleanCount(value) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0)
        return 0;
    return Math.floor(value);
}
const GLANCE_DEFS = [
    { id: "pages", label: "Pages", href: "#/pages", hint: (n) => (n === 1 ? "1 page on the site" : `${n} pages on the site`) },
    { id: "posts", label: "Posts", href: "#/posts", hint: (n) => (n === 1 ? "1 published post" : `${n} published posts`) },
    { id: "draftPosts", label: "Draft posts", href: "#/posts?status=draft", hint: (n) => (n === 0 ? "No drafts waiting" : "Drafts not live yet") },
    { id: "scheduledPosts", label: "Scheduled posts", href: "#/posts?status=scheduled", hint: () => "Set to go live later" },
    { id: "media", label: "Media files", href: "#/media", hint: () => "Images and files in the library" },
    { id: "comments", label: "Comments", href: "#/comments", hint: () => "Approved comments" },
    {
        id: "pendingComments", label: "Comments to review", href: "#/comments?status=pending",
        hint: (n) => (n === 0 ? "Nothing waiting for review" : "Waiting for your approval"), attention: true,
    },
    { id: "products", label: "Products", href: "#/shop/products", hint: () => "Products in the shop" },
    { id: "orders", label: "Orders", href: "#/shop/orders", hint: () => "Orders received" },
    {
        id: "pendingOrders", label: "Orders to handle", href: "#/shop/orders?status=pending",
        hint: (n) => (n === 0 ? "No orders waiting" : "Orders waiting to be handled"), attention: true,
    },
    { id: "formSubmissions", label: "Form submissions", href: "#/inbox", hint: () => "Messages from site forms" },
    { id: "bookings", label: "Bookings", href: "#/booking", hint: () => "Bookings on the calendar" },
    { id: "users", label: "Users", href: "#/users", hint: () => "People who can sign in" },
];
/**
 * At-a-glance rows in a fixed order. Only counts the caller
 * supplied are shown (a site with no shop should not show
 * "0 products"); supplied values are cleaned to whole,
 * non-negative numbers.
 */
export function atAGlance(counts) {
    const items = [];
    for (const def of GLANCE_DEFS) {
        if (counts[def.id] === undefined)
            continue;
        const count = cleanCount(counts[def.id]);
        items.push({
            id: def.id,
            label: def.label,
            count,
            href: def.href,
            hint: def.hint(count),
            needsAttention: def.attention === true && count > 0,
        });
    }
    return items;
}
/** Total work waiting (pending comments + pending orders). */
export function attentionTotal(counts) {
    return cleanCount(counts.pendingComments) + cleanCount(counts.pendingOrders);
}
export const ACTIVITY_LABELS = {
    "post-published": "Published a post",
    "post-draft": "Saved a draft",
    "page-edited": "Edited a page",
    "media-uploaded": "Uploaded media",
    comment: "New comment",
    order: "New order",
    "form-submission": "Form submission",
    booking: "New booking",
    "user-joined": "User joined",
    "theme-changed": "Changed the theme",
    published: "Published the site",
    other: "Activity",
};
export function relativeTime(at, now = new Date()) {
    const then = Date.parse(at);
    if (Number.isNaN(then))
        return "";
    const seconds = Math.floor((now.getTime() - then) / 1000);
    if (seconds < 60)
        return "just now";
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60)
        return minutes === 1 ? "1 minute ago" : `${minutes} minutes ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24)
        return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
    const days = Math.floor(hours / 24);
    if (days < 30)
        return days === 1 ? "1 day ago" : `${days} days ago`;
    return at.slice(0, 10);
}
/**
 * Newest first, capped at `limit` (default 10). Events with an
 * unreadable date sort last rather than disappearing, and the
 * caller's array is never mutated.
 */
export function activityFeed(events, options = {}) {
    const now = options.now ?? new Date();
    const limit = Math.max(0, Math.floor(options.limit ?? 10));
    return [...events]
        .sort((a, b) => {
        const ta = Date.parse(a.at);
        const tb = Date.parse(b.at);
        if (Number.isNaN(ta) && Number.isNaN(tb))
            return a.id.localeCompare(b.id);
        if (Number.isNaN(ta))
            return 1;
        if (Number.isNaN(tb))
            return -1;
        return tb - ta || a.id.localeCompare(b.id);
    })
        .slice(0, limit)
        .map((event) => ({
        ...event,
        label: ACTIVITY_LABELS[event.kind] ?? ACTIVITY_LABELS.other,
        when: relativeTime(event.at, now),
    }));
}
let draftCounter = 0;
export function createQuickDraft(input, options = {}) {
    const title = (input.title ?? "").trim();
    const body = input.body ?? "";
    if (title === "" && body.trim() === "") {
        throw new Error("Write a title or some text first — an empty quick draft saves nothing.");
    }
    const at = (options.now ?? new Date()).toISOString();
    draftCounter += 1;
    return {
        id: options.id ?? `quick-${Date.parse(at)}-${draftCounter}`,
        title,
        body,
        createdAt: at,
        updatedAt: at,
    };
}
/** Newest edited first. */
export function listQuickDrafts(drafts) {
    return [...drafts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
}
export function updateQuickDraft(drafts, id, patch, now = new Date()) {
    if (!drafts.some((d) => d.id === id)) {
        throw new Error("That quick draft no longer exists.");
    }
    return drafts.map((d) => d.id === id
        ? {
            ...d,
            title: patch.title !== undefined ? patch.title.trim() : d.title,
            body: patch.body !== undefined ? patch.body : d.body,
            updatedAt: now.toISOString(),
        }
        : d);
}
export function deleteQuickDraft(drafts, id) {
    return drafts.filter((d) => d.id !== id);
}
function slugifyTitle(title) {
    const slug = title
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 80)
        .replace(/-+$/g, "");
    return slug === "" ? "post" : slug;
}
function uniqueSlug(base, taken) {
    if (!taken.has(base))
        return base;
    for (let n = 2;; n += 1) {
        const candidate = `${base}-${n}`;
        if (!taken.has(candidate))
            return candidate;
    }
}
/**
 * Turn a quick draft into a real post in the existing post
 * shape (blog.ts). Publishing is the caller's explicit choice:
 * `publish: false` (default) saves it as a normal draft post.
 */
export function quickDraftToPost(draft, options = {}) {
    const title = draft.title.trim() || "Untitled";
    const taken = new Set([...(options.existingSlugs ?? [])].map((s) => s.toLowerCase()));
    const firstLine = draft.body.split(/\n\s*\n/)[0]?.replace(/\s+/g, " ").trim() ?? "";
    return {
        slug: uniqueSlug(slugifyTitle(title), taken),
        title,
        body: draft.body,
        excerpt: firstLine.length > 200 ? `${firstLine.slice(0, 197)}…` : firstLine,
        cover: "",
        coverAlt: "",
        categories: [],
        tags: [],
        author: (options.author ?? "").trim(),
        status: options.publish === true ? "published" : "draft",
        publishAt: null,
        seoTitle: "",
        seoDescription: "",
        updatedAt: (options.now ?? new Date()).toISOString(),
        featured: false,
    };
}
/** Publish one quick draft: returns the post and the remaining drafts. */
export function publishQuickDraft(drafts, id, options = {}) {
    const draft = drafts.find((d) => d.id === id);
    if (!draft)
        throw new Error("That quick draft no longer exists.");
    return {
        post: quickDraftToPost(draft, { ...options, publish: true }),
        drafts: deleteQuickDraft(drafts, id),
    };
}
export const DASHBOARD_WIDGETS = [
    { id: "at-a-glance", label: "At a glance", description: "Counts of pages, posts, media and work waiting.", defaultVisible: true },
    { id: "activity", label: "Activity", description: "The most recent changes and submissions.", defaultVisible: true },
    { id: "quick-draft", label: "Quick draft", description: "Jot a post idea without opening the editor.", defaultVisible: true, capability: "edit_own_posts" },
    { id: "site-health", label: "Site health", description: "Checks that need attention, honestly reported.", defaultVisible: true, capability: "manage_settings" },
    { id: "shop", label: "Shop", description: "Recent orders and sales.", defaultVisible: true, capability: "manage_shop" },
    { id: "welcome", label: "Welcome", description: "Getting-started links for a new site.", defaultVisible: false },
];
export function defaultScreenOptions() {
    return {
        version: 1,
        hidden: DASHBOARD_WIDGETS.filter((w) => !w.defaultVisible).map((w) => w.id),
        order: DASHBOARD_WIDGETS.map((w) => w.id),
    };
}
/** Read a persisted value tolerantly: unknown ids are dropped. */
export function parseScreenOptions(value) {
    const defaults = defaultScreenOptions();
    if (value === null || typeof value !== "object" || Array.isArray(value))
        return defaults;
    const raw = value;
    const known = new Set(DASHBOARD_WIDGETS.map((w) => w.id));
    const clean = (list) => Array.isArray(list)
        ? [...new Set(list.filter((v) => typeof v === "string" && known.has(v)))]
        : [];
    const order = clean(raw.order);
    for (const id of defaults.order)
        if (!order.includes(id))
            order.push(id);
    return { version: 1, hidden: clean(raw.hidden), order };
}
export function toggleWidget(options, widgetId, visible) {
    if (!DASHBOARD_WIDGETS.some((w) => w.id === widgetId)) {
        throw new Error(`Unknown dashboard widget "${widgetId}".`);
    }
    const isHidden = options.hidden.includes(widgetId);
    const show = visible ?? isHidden;
    return {
        version: 1,
        order: [...options.order],
        hidden: show
            ? options.hidden.filter((id) => id !== widgetId)
            : isHidden
                ? [...options.hidden]
                : [...options.hidden, widgetId],
    };
}
/** Widgets to render, in the owner's order, gated by role. */
export function visibleWidgets(options, role) {
    const byId = new Map(DASHBOARD_WIDGETS.map((w) => [w.id, w]));
    return options.order
        .map((id) => byId.get(id))
        .filter((w) => w !== undefined)
        .filter((w) => !options.hidden.includes(w.id))
        .filter((w) => !w.capability || role === undefined || roleCan(role, w.capability));
}
const HELP = {
    dashboard: [
        {
            id: "overview", label: "Overview",
            body: [
                "This is your dashboard: counts of everything on the site, recent activity, and a quick-draft box for post ideas.",
                "Use Screen options to show or hide widgets. Your choice is saved with your own account on this website.",
            ],
        },
        {
            id: "actions", label: "What you can do",
            body: [
                "Open any count to jump to that screen. Items marked as needing attention are waiting on you — comments to review and orders to handle.",
                "A quick draft is private until you publish it or save it as a draft post.",
            ],
        },
        {
            id: "shortcuts", label: "Keyboard",
            body: [
                "Press Ctrl+K (Cmd+K on a Mac) anywhere in Studio to search screens and actions, then use the arrow keys and Enter.",
            ],
        },
    ],
};
const GENERIC_HELP = [
    {
        id: "overview", label: "Overview",
        body: ["This screen is part of Kelik Studio. Changes save as a draft first and only go live when you publish, which re-checks the whole site."],
    },
    {
        id: "shortcuts", label: "Keyboard",
        body: ["Press Ctrl+K (Cmd+K on a Mac) to search screens and actions, then use the arrow keys and Enter."],
    },
];
/** Help tabs for a Studio screen id ("dashboard", "posts", …). */
export function helpTabs(screen = "dashboard") {
    return (HELP[screen] ?? GENERIC_HELP).map((tab) => ({ ...tab, body: [...tab.body] }));
}
const TOOLBAR = [
    { id: "view-site", label: "View site", href: "/", group: "site" },
    { id: "dashboard", label: "Dashboard", href: "#/dashboard", group: "site", capability: "view_dashboard" },
    { id: "new-post", label: "New post", href: "#/posts/new", group: "new", capability: "edit_own_posts" },
    { id: "new-page", label: "New page", href: "#/pages/new", group: "new", capability: "edit_pages" },
    { id: "upload-media", label: "Upload media", href: "#/media/upload", group: "new", capability: "upload_media" },
    { id: "comments", label: "Comments", href: "#/comments", group: "attention", capability: "moderate_comments" },
    { id: "orders", label: "Orders", href: "#/shop/orders", group: "attention", capability: "manage_shop" },
    { id: "command-palette", label: "Search Studio (Ctrl+K)", href: "#/search", group: "account" },
    { id: "profile", label: "Your profile", href: "#/profile", group: "account" },
];
/** Top-toolbar items this role may use (capabilities from users.ts). */
export function toolbarItems(role) {
    return TOOLBAR.filter((item) => !item.capability || roleCan(role, item.capability))
        .map((item) => ({ ...item }));
}
export const COMMAND_ITEMS = [
    { id: "dashboard", label: "Dashboard", group: "Screens", href: "#/dashboard", keywords: ["home", "overview", "at a glance"], capability: "view_dashboard" },
    { id: "pages", label: "Pages", group: "Screens", href: "#/pages", keywords: ["page", "edit page"], capability: "edit_pages" },
    { id: "posts", label: "Posts", group: "Screens", href: "#/posts", keywords: ["blog", "article", "news"], capability: "edit_own_posts" },
    { id: "media", label: "Media library", group: "Screens", href: "#/media", keywords: ["images", "photos", "files", "upload"], capability: "upload_media" },
    { id: "comments", label: "Comments", group: "Screens", href: "#/comments", keywords: ["moderation", "spam", "approve"], capability: "moderate_comments" },
    { id: "menus", label: "Menus", group: "Screens", href: "#/menus", keywords: ["navigation", "nav", "links"], capability: "edit_pages" },
    { id: "widgets", label: "Widgets", group: "Screens", href: "#/widgets", keywords: ["sidebar", "footer areas"], capability: "edit_pages" },
    { id: "themes", label: "Themes", group: "Screens", href: "#/themes", keywords: ["design", "colours", "fonts", "appearance"], capability: "manage_settings" },
    { id: "patterns", label: "Patterns", group: "Screens", href: "#/patterns", keywords: ["sections", "reusable", "templates"], capability: "edit_pages" },
    { id: "users", label: "Users", group: "Screens", href: "#/users", keywords: ["team", "roles", "invite"], capability: "manage_users" },
    { id: "shop", label: "Shop", group: "Screens", href: "#/shop", keywords: ["products", "orders", "store"], capability: "manage_shop" },
    { id: "booking", label: "Booking", group: "Screens", href: "#/booking", keywords: ["calendar", "appointments"], capability: "manage_shop" },
    { id: "inbox", label: "Form inbox", group: "Screens", href: "#/inbox", keywords: ["submissions", "messages", "enquiries"], capability: "edit_pages" },
    { id: "site-health", label: "Site health", group: "Screens", href: "#/site-health", keywords: ["checks", "ssl", "status"], capability: "manage_settings" },
    { id: "new-post", label: "Write a new post", group: "Actions", href: "#/posts/new", keywords: ["add post", "blog"], capability: "edit_own_posts" },
    { id: "new-page", label: "Add a new page", group: "Actions", href: "#/pages/new", keywords: ["add page"], capability: "edit_pages" },
    { id: "upload-media", label: "Upload media", group: "Actions", href: "#/media/upload", keywords: ["add image", "photo"], capability: "upload_media" },
    { id: "publish", label: "Publish the site", group: "Actions", href: "#/publish", keywords: ["go live", "deploy"], capability: "publish_pages" },
    { id: "view-site", label: "View the live site", group: "Actions", href: "/", keywords: ["preview", "visit"] },
    { id: "settings-general", label: "General settings", group: "Settings", href: "#/settings/general", keywords: ["site title", "tagline", "timezone"], capability: "manage_settings" },
    { id: "settings-permalinks", label: "Permalink settings", group: "Settings", href: "#/settings/permalinks", keywords: ["urls", "redirects", "slugs"], capability: "manage_settings" },
    { id: "settings-database", label: "Database settings", group: "Settings", href: "#/settings/database", keywords: ["mysql", "postgres", "connection"], capability: "manage_database" },
    { id: "profile", label: "Your profile", group: "Settings", href: "#/profile", keywords: ["password", "account", "name"] },
];
/**
 * Fuzzy score: exact/prefix/substring matches on the label beat
 * keyword matches, which beat a scattered subsequence match
 * ("mdlb" finds "Media library"). Returns -1 for no match.
 */
export function fuzzyScore(query, text) {
    const q = query.trim().toLowerCase();
    const t = text.toLowerCase();
    if (q === "")
        return 0;
    if (t === q)
        return 100;
    if (t.startsWith(q))
        return 80;
    const at = t.indexOf(q);
    if (at >= 0)
        return 60 - Math.min(20, at);
    // Word-initials match: "ml" → "Media library".
    const initials = t.split(/[^a-z0-9]+/).filter(Boolean).map((w) => w[0]).join("");
    if (initials.startsWith(q.replace(/\s+/g, "")))
        return 45;
    let pos = 0;
    let gaps = 0;
    for (const ch of q.replace(/\s+/g, "")) {
        const found = t.indexOf(ch, pos);
        if (found < 0)
            return -1;
        gaps += found - pos;
        pos = found + 1;
    }
    return Math.max(1, 30 - gaps);
}
/**
 * Search screens and actions for the command palette. Results
 * are keyboard-ready: render them in order, track one selected
 * `index`, move it with moveCommandSelection, Enter opens href.
 * An empty query lists everything the role may use, in order.
 */
export function searchCommands(query, options = {}) {
    const pool = [...COMMAND_ITEMS, ...(options.extra ?? [])].filter((item) => !item.capability || options.role === undefined || roleCan(options.role, item.capability));
    const scored = pool
        .map((item, order) => {
        const score = Math.max(fuzzyScore(query, item.label), ...item.keywords.map((k) => fuzzyScore(query, k) - 5), fuzzyScore(query, item.group) - 10);
        return { item, score, order };
    })
        .filter((r) => query.trim() === "" || r.score > 0)
        .sort((a, b) => b.score - a.score || a.order - b.order);
    const limit = Math.max(0, Math.floor(options.limit ?? 12));
    return scored.slice(0, limit).map((r, index) => ({ item: r.item, score: r.score, index }));
}
/** Move the palette selection by `delta`, wrapping at both ends. */
export function moveCommandSelection(current, delta, count) {
    if (count <= 0)
        return -1;
    return (((current + delta) % count) + count) % count;
}
//# sourceMappingURL=dashboard.js.map