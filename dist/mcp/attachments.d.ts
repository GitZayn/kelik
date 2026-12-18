/**
 * MCP attachments (3.20.41): files a connected agent hands Kelik,
 * and the downloadable ZIP Kelik hands back.
 *
 * Why this exists: an agent in ChatGPT (or any MCP host) generated a
 * site through kelik_generate and correctly reported "this
 * integration did not provide a downloadable ZIP" — and when the
 * user asks for images in the website, the images must come from
 * the connected agent (Kelik does not generate photos), or the user
 * must be told plainly that the agent cannot make them.
 *
 * Contract:
 *  - Input attachments: [{ name, mimeType, dataBase64, alt?, role? }]
 *    Images (png/jpg/webp/gif/svg) become website photos; other
 *    safe files (pdf/txt/md/json/csv/ico/woff/woff2) ride along in
 *    the ZIP under attachments/. Executables and scripts are refused.
 *  - Image bytes are checked against their claimed type (magic
 *    bytes; SVG must be script-free) — a renamed file is refused,
 *    never silently embedded.
 *  - Output: one ZIP attachment (store-only, deterministic) holding
 *    the compiled site, the editable project sources and every
 *    accepted attachment, returned as an MCP embedded resource so
 *    the host can offer it as a download.
 */
export interface McpAttachmentInput {
    name: string;
    mimeType: string;
    dataBase64: string;
    alt?: string;
    /** "photo" (default for images) | "logo" | "file" */
    role?: string;
}
export interface AcceptedAttachment {
    name: string;
    mimeType: string;
    bytes: Uint8Array;
    alt: string;
    role: "photo" | "logo" | "file";
    /** Path inside the ZIP / generated site. */
    path: string;
    isImage: boolean;
}
export declare const MAX_ATTACHMENTS = 12;
export declare const MAX_ATTACHMENT_BYTES: number;
export declare const MAX_ATTACHMENTS_TOTAL_BYTES: number;
/**
 * Whole-file SVG active-content check. The old gate scanned only
 * the first 4096 bytes for <script/onload, so a script (or an
 * onerror / javascript: href / foreignObject) placed after a long
 * comment or path shipped straight into the site and ZIP. SVG is
 * an XML document that can carry script, so the WHOLE file is
 * decoded and rejected if it carries any active content — no
 * partial sanitising that could leave a bypass behind. Plain
 * artwork (paths, gradients, <style> with ordinary CSS, fragment
 * hrefs, embedded raster data: images) still passes.
 */
export declare function svgIsSafe(b: Uint8Array): boolean;
/**
 * Validate agent-supplied attachments. Returns accepted files or a
 * plain-English problem — never a partial silent drop.
 */
export declare function acceptAttachments(input: unknown): {
    ok: true;
    attachments: AcceptedAttachment[];
} | {
    ok: false;
    error: string;
};
export declare function crc32(bytes: Uint8Array): number;
export interface ZipEntry {
    path: string;
    bytes: Uint8Array;
}
/** Build a ZIP (stored, fixed 1980 timestamp — same input, same bytes). */
export declare function buildZip(entries: ZipEntry[]): Uint8Array;
export interface ZipAttachment {
    filename: string;
    mimeType: "application/zip";
    bytes: number;
    entries: string[];
    dataBase64: string;
}
export declare function zipAttachment(filename: string, entries: ZipEntry[]): ZipAttachment;
export interface ImagesReport {
    status: "attached" | "from-brief" | "needed-from-agent" | "agent-cannot-generate" | "not-declared";
    /** Plain words for the end user — the agent must pass this on. */
    userMessage: string;
    /** Instruction for the connected agent. */
    agentInstruction: string;
    attached: {
        path: string;
        alt: string;
        role: string;
    }[];
}
/**
 * Decide the images story for a generation. Kelik never generates
 * photos and never pretends placeholder art is real imagery: either
 * the connected agent supplies real images as attachments, or the
 * user is told plainly why there are none.
 */
export declare function imagesReport(opts: {
    attachments: AcceptedAttachment[];
    briefPhotoCount: number;
    agentCanGenerateImages?: boolean;
}): ImagesReport;
