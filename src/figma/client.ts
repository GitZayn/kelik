/**
 * Figma REST API client (spec 3.16).
 *
 * Reads a design file with a personal access token and exports
 * image fills as PNGs. The token is used only in the
 * X-Figma-Token request header: it is never written to disk,
 * never included in generated files, and never logged.
 */

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

import type { FigmaFileResponse, FigmaImagesResponse } from "./types.js";

/**
 * Where a user's own Figma token may live locally (spec 3.16).
 * Every Kelik user creates their OWN free token in their OWN
 * Figma account — there is no shared or embedded token. The
 * file lives outside every project (~/.kelik/figma-token,
 * mode 0600) and is written only by `kelik figma --save-token`.
 */
export function figmaTokenFilePath(homeDir: string = homedir()): string {
  return path.join(homeDir, ".kelik", "figma-token");
}

/** Read the saved token file, or null when absent/empty. */
export function readSavedFigmaToken(homeDir: string = homedir()): string | null {
  const file = figmaTokenFilePath(homeDir);
  try {
    if (!existsSync(file)) return null;
    const token = readFileSync(file, "utf8").trim();
    return token === "" ? null : token;
  } catch {
    return null;
  }
}

/**
 * Token resolution order: --token flag, then FIGMA_TOKEN env,
 * then the saved ~/.kelik/figma-token file. Returns null when
 * the user has not provided one anywhere.
 */
export function resolveFigmaToken(flagToken?: string, homeDir: string = homedir()): string | null {
  if (flagToken !== undefined && flagToken.trim() !== "") return flagToken.trim();
  const env = process.env.FIGMA_TOKEN;
  if (env !== undefined && env.trim() !== "") return env.trim();
  return readSavedFigmaToken(homeDir);
}

export type FetchFn = (url: string, init?: { headers?: Record<string, string> }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  arrayBuffer(): Promise<ArrayBuffer>;
}>;

export class FigmaError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "FigmaError";
    this.status = status;
  }
}

/** The exact guidance shown when no token is available. */
export const MISSING_TOKEN_MESSAGE = [
  "No Figma token found. Every Kelik user uses their OWN Figma token (free, from your own Figma account) — there is no shared token. To create yours:",
  "  1. Open Figma and go to Settings → Security → Personal access tokens.",
  "  2. Create a token (read access to files is enough) and copy it.",
  "  3. Save it once with: kelik figma --save-token   (paste when asked; stored in ~/.kelik/figma-token, readable only by you)",
  "     or pass it per run: kelik figma <file-url> --token <your-token>",
  "     or set the FIGMA_TOKEN environment variable.",
  "The token is only sent to api.figma.com in a header — Kelik never writes it into your project files.",
].join("\n");

/**
 * Extract the file key from a Figma URL or a bare key.
 * Accepts figma.com/design/<key>/..., figma.com/file/<key>/...,
 * figma.com/proto/<key>/... and bare keys (alphanumeric, 10+ chars).
 */
export function parseFigmaFileKey(input: string): string {
  const trimmed = input.trim();
  const urlMatch = /figma\.com\/(?:design|file|proto|board)\/([A-Za-z0-9]+)/.exec(trimmed);
  if (urlMatch) return urlMatch[1] as string;
  if (/^[A-Za-z0-9]{10,}$/.test(trimmed)) return trimmed;
  throw new FigmaError(
    `Could not find a Figma file key in "${input}". Paste the full Figma file URL (figma.com/design/<key>/...) or the file key itself.`,
  );
}

export interface FigmaClientOptions {
  token?: string;
  fetchFn?: FetchFn;
  baseUrl?: string;
  /** Home directory override for the saved-token lookup (tests). */
  homeDir?: string;
}

export class FigmaClient {
  private readonly token: string;
  private readonly fetchFn: FetchFn;
  private readonly baseUrl: string;

  constructor(options: FigmaClientOptions = {}) {
    const token = resolveFigmaToken(options.token, options.homeDir);
    if (token === null) {
      throw new FigmaError(MISSING_TOKEN_MESSAGE);
    }
    this.token = token;
    this.fetchFn = options.fetchFn ?? ((url, init) => fetch(url, init) as ReturnType<FetchFn>);
    this.baseUrl = (options.baseUrl ?? "https://api.figma.com").replace(/\/+$/, "");
  }

  private async getJson<T>(path: string): Promise<T> {
    let response: Awaited<ReturnType<FetchFn>>;
    try {
      response = await this.fetchFn(`${this.baseUrl}${path}`, {
        headers: { "X-Figma-Token": this.token },
      });
    } catch {
      throw new FigmaError("Could not reach api.figma.com. Check your internet connection and try again.");
    }
    if (!response.ok) {
      if (response.status === 403) {
        throw new FigmaError(
          "Figma refused the request (403). The token may be wrong, expired, or missing access to this file. Create a fresh token in Figma → Settings → Security → Personal access tokens and try again.",
          403,
        );
      }
      if (response.status === 404) {
        throw new FigmaError(
          "Figma could not find that file (404). Check the file URL or key — and make sure the token's account can open the file in Figma.",
          404,
        );
      }
      if (response.status === 429) {
        throw new FigmaError("Figma rate-limited the request (429). Wait a minute and run the import again.", 429);
      }
      throw new FigmaError(`Figma API error (HTTP ${response.status}). Try again; if it persists, check status.figma.com.`, response.status);
    }
    return (await response.json()) as T;
  }

  /** GET /v1/files/{key} — the full document tree. */
  async getFile(fileKey: string): Promise<FigmaFileResponse> {
    const file = await this.getJson<FigmaFileResponse>(`/v1/files/${encodeURIComponent(fileKey)}`);
    if (!file || typeof file !== "object" || !file.document) {
      throw new FigmaError("Figma returned an unexpected response (no document). The file may be empty or the token may lack access.");
    }
    return file;
  }

  /**
   * GET /v1/images/{key}?ids=...&format=png&scale=2 — export URLs
   * for the given node ids. Nodes Figma cannot render map to null.
   */
  async getImageUrls(fileKey: string, nodeIds: string[]): Promise<Record<string, string | null>> {
    if (nodeIds.length === 0) return {};
    const ids = nodeIds.map((id) => encodeURIComponent(id)).join(",");
    const result = await this.getJson<FigmaImagesResponse>(
      `/v1/images/${encodeURIComponent(fileKey)}?ids=${ids}&format=png&scale=2`,
    );
    return result.images ?? {};
  }

  /** Download an exported image URL as bytes (no token header: Figma URLs are signed). */
  async downloadImage(url: string): Promise<Uint8Array> {
    let response: Awaited<ReturnType<FetchFn>>;
    try {
      response = await this.fetchFn(url);
    } catch {
      throw new FigmaError("Could not download an exported image from Figma. Check your connection and try again.");
    }
    if (!response.ok) {
      throw new FigmaError(`Downloading an exported image failed (HTTP ${response.status}). Re-run the import to retry.`, response.status);
    }
    return new Uint8Array(await response.arrayBuffer());
  }
}
