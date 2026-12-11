/**
 * Brief Builder localhost server (spec 3.11): serves the Create
 * Website wizard and its small API on 127.0.0.1 only.
 *
 *   GET  /                        wizard (standalone or Studio-embedded)
 *   GET  /api/meta                packs, tones, sections manifest
 *   POST /api/progress            shared progress model for a draft
 *   POST /api/contrast            brand contrast assessment (live)
 *   POST /api/validate            plain-language brief validation
 *   POST /api/generate            full pipeline → site + summary
 *   GET  /preview/<slug>/<file>   generated site preview (dist/)
 *
 * Security: binds loopback only; request bodies are size-capped;
 * preview paths are resolved inside the project's dist folder
 * (no traversal); photos are magic-byte checked in the pipeline
 * and re-encoded by the asset pipeline when sharp is present.
 * Nothing here needs the terminal after the one `kelik brief`
 * command.
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { PACKS } from "../engine/packs.js";
import { TONES } from "../engine/brief.js";
import { assessContrast, validateForm, type BriefFormInput } from "./model.js";
import { runBriefPipeline, type PhotoPayload } from "./pipeline.js";
import { briefSectionsManifest, computeBriefProgress, type BriefDraftState } from "./sections.js";
import { wizardHtml } from "./wizard.js";

export interface BriefServerOptions {
  port?: number;
  /** Parent directory generated projects are created under. */
  outBase?: string;
}

const MAX_BODY_BYTES = 48 * 1024 * 1024;

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".xml": "application/xml",
  ".txt": "text/plain; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
};

function sendJson(res: ServerResponse, status: number, value: unknown): void {
  const body = JSON.stringify(value);
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(body);
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = chunk as Buffer;
    total += buf.length;
    if (total > MAX_BODY_BYTES) throw new Error("request too large");
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return text === "" ? {} : (JSON.parse(text) as unknown);
}

function decodeDataUrl(dataUrl: string): Uint8Array | null {
  const match = /^data:[^;,]*;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) return null;
  return new Uint8Array(Buffer.from(match[1] as string, "base64"));
}

interface GeneratePayload {
  form: BriefFormInput;
  photos: { name: string; alt: string; caption?: string; hero?: boolean; dataUrl: string }[];
  logo?: { name: string; dataUrl: string } | null;
  force?: boolean;
}

export function createBriefServer(options: BriefServerOptions = {}): Server {
  const outBase = path.resolve(options.outBase ?? process.cwd());
  const html = wizardHtml();

  const server = createServer((req, res) => {
    void handle(req, res).catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      sendJson(res, 500, { ok: false, error: message });
    });
  });

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const method = req.method ?? "GET";

    if (method === "GET" && url.pathname === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(html);
      return;
    }
    if (method === "GET" && url.pathname === "/api/meta") {
      sendJson(res, 200, {
        packs: Object.values(PACKS).map((p) => ({ id: p.id, label: p.label })),
        tones: TONES,
        ...briefSectionsManifest(),
      });
      return;
    }
    if (method === "POST" && url.pathname === "/api/progress") {
      const body = (await readJsonBody(req)) as { draft?: BriefDraftState };
      sendJson(res, 200, computeBriefProgress(body.draft ?? {}));
      return;
    }
    if (method === "POST" && url.pathname === "/api/contrast") {
      const body = (await readJsonBody(req)) as { brand?: BriefFormInput["brand"] };
      sendJson(res, 200, assessContrast(body.brand));
      return;
    }
    if (method === "POST" && url.pathname === "/api/validate") {
      const body = (await readJsonBody(req)) as { form: BriefFormInput; photoCount?: number };
      const srcs = Array.from({ length: body.photoCount ?? 0 }, (_, i) => `assets/photo-${i + 1}.jpg`);
      const result = validateForm(body.form, srcs);
      sendJson(res, 200, { ok: result.ok, diagnostics: result.diagnostics });
      return;
    }
    if (method === "POST" && url.pathname === "/api/generate") {
      const body = (await readJsonBody(req)) as GeneratePayload;
      const photos: PhotoPayload[] = [];
      for (const p of body.photos ?? []) {
        const bytes = decodeDataUrl(p.dataUrl ?? "");
        if (bytes === null) {
          sendJson(res, 400, { ok: false, photoErrors: [`“${p.name}” could not be read. Please add it again.`], diagnostics: [] });
          return;
        }
        photos.push({ name: p.name, alt: p.alt, caption: p.caption, hero: p.hero, bytes });
      }
      let logo: { name: string; bytes: Uint8Array } | null = null;
      if (body.logo) {
        const bytes = decodeDataUrl(body.logo.dataUrl ?? "");
        if (bytes !== null) logo = { name: body.logo.name, bytes };
      }
      const result = await runBriefPipeline({ form: body.form, photos, logo, outBase, force: body.force });
      sendJson(res, 200, result);
      return;
    }
    if (method === "GET" && url.pathname.startsWith("/preview/")) {
      servePreview(url.pathname, res);
      return;
    }
    sendJson(res, 404, { ok: false, error: "not found" });
  }

  function servePreview(pathname: string, res: ServerResponse): void {
    const rest = pathname.slice("/preview/".length);
    const slash = rest.indexOf("/");
    if (slash < 0) {
      sendJson(res, 404, { ok: false, error: "not found" });
      return;
    }
    const slug = decodeURIComponent(rest.slice(0, slash));
    const file = decodeURIComponent(rest.slice(slash + 1)) || "index.html";
    if (!/^[a-z0-9-]+$/.test(slug)) {
      sendJson(res, 400, { ok: false, error: "bad project name" });
      return;
    }
    const distDir = path.join(outBase, slug, "dist");
    const target = path.resolve(distDir, file);
    if (!target.startsWith(distDir + path.sep) && target !== distDir) {
      sendJson(res, 400, { ok: false, error: "bad path" });
      return;
    }
    if (!existsSync(target) || !statSync(target).isFile()) {
      sendJson(res, 404, { ok: false, error: "not found" });
      return;
    }
    const mime = MIME[path.extname(target).toLowerCase()] ?? "application/octet-stream";
    res.writeHead(200, { "content-type": mime, "cache-control": "no-store" });
    res.end(readFileSync(target));
  }

  return server;
}

export async function startBriefServer(options: BriefServerOptions = {}): Promise<{ server: Server; port: number; url: string }> {
  const port = options.port ?? 4318;
  const server = createBriefServer(options);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  const actualPort = typeof address === "object" && address !== null ? address.port : port;
  return { server, port: actualPort, url: `http://localhost:${actualPort}` };
}
