/**
 * Kelik Data Supabase runtime (spec 3.7, full-stack 3.8) — the browser half of
 * the Supabase backend. A small fetch-based client (no SDK):
 * PostgREST for CRUD/RPC, GoTrue for email/password + magic-link
 * auth, and the Realtime websocket (Phoenix protocol) for LIVE
 * tables with a polling fallback. Mounts into the same
 * [data-kelik-table] panels as the GitHub runtime; the two
 * runtimes coexist on mixed-backend pages, each handling only
 * its own tables.
 *
 * Security model: the anon key in the config is public by
 * design — row-level security (generated SQL) decides what it
 * may do. Sessions live in localStorage (Supabase's own model);
 * ENCRYPTED fields are AES-GCM-encrypted with a key derived
 * from the sign-in password, held in memory only.
 *
 * Test hook: window.KELIK_SUPABASE_API may point at a loopback
 * mock (same rule as the GitHub runtime's KELIK_DATA_API), and
 * window.KELIK_SB_POLL_MS shortens the LIVE polling fallback.
 * Neither can redirect credentials to a third-party origin.
 */
export declare function buildSupabaseRuntime(): string;
