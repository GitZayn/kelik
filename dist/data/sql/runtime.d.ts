/**
 * Kelik Data MySQL/PostgreSQL runtime (spec 3.8) — the browser
 * half of the SQL backends. Talks HTTPS JSON to the generated
 * API (see api-template.ts); it never sees database credentials.
 * Mounts into the same [data-kelik-table] panels as the other
 * runtimes; each runtime handles only its own tables.
 *
 * Security model: the API enforces the PERMIT matrix and strips
 * PRIVATE fields for callers who may not see them. Sessions are
 * bearer tokens kept in sessionStorage; ENCRYPTED fields are
 * AES-GCM-encrypted with a key derived from the sign-in password
 * (memory only), and public queue submissions seal ENCRYPTED
 * fields to the owner's X25519 key (SEALKEY) exactly like the
 * Supabase backend.
 *
 * Test hook: window.KELIK_SQL_API may point at a loopback mock.
 */
export declare function buildSqlRuntime(): string;
