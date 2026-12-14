/**
 * Kelik Browser (3.20.43): Kelik's own browser window inside
 * the desktop app — address bar, back/forward/reload, page
 * title, one window (tabs are next, said honestly in the UI).
 * Voice/typed open/search/play commands and the agent's
 * open_url/search_web/play_song open here when Settings ->
 * Browser = Kelik Browser, instead of external Chrome.
 *
 * Login stays the user's: Kelik never stores passwords, never
 * types them, and the page runs in its own webview partition.
 * The agent can read the page title/text and click/type by
 * visible text through the host (desktop/main.cjs).
 */
/** Turn typed/spoken text into a URL: site, or a web search. */
export declare function normalizeBrowserUrl(input: string): string;
export declare function kelikBrowserHtml(version?: string, startUrl?: string): string;
