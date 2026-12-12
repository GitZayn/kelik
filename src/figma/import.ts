/**
 * Figma import orchestration (spec 3.16): fetch the file,
 * export image fills, map to a Kelik project, and (for the
 * CLI) write it to disk. Image bytes travel separately from
 * the text file map so binary PNGs are never mangled by
 * UTF-8 string handling.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { slugifyName } from "../engine/brief.js";
import { FigmaClient, parseFigmaFileKey, type FetchFn } from "./client.js";
import { figmaImportReport, mapFigmaFile, type FigmaMapResult } from "./map.js";
import type { FigmaNode } from "./types.js";

export interface FigmaAsset {
  /** Project-relative path, e.g. "images/hero.png". */
  path: string;
  bytes: Uint8Array;
  nodeId: string;
}

export interface FigmaImportResult {
  map: FigmaMapResult;
  assets: FigmaAsset[];
  reportMarkdown: string;
  fileKey: string;
}

export interface FigmaImportOptions {
  token?: string;
  fetchFn?: FetchFn;
  homeDir?: string;
}

function findParent(root: FigmaNode, id: string): FigmaNode | null {
  for (const child of root.children ?? []) {
    if (child.id === id) return root;
    const found = findParent(child, id);
    if (found) return found;
  }
  return null;
}

function firstText(node: FigmaNode): string | null {
  if (node.type === "TEXT" && (node.characters ?? "").trim() !== "") {
    return (node.characters as string).trim();
  }
  for (const child of node.children ?? []) {
    const found = firstText(child);
    if (found) return found;
  }
  return null;
}

function findNode(root: FigmaNode, id: string): FigmaNode | null {
  if (root.id === id) return root;
  for (const child of root.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

/**
 * Exported image file name. Generic layer names ("image 3" × 4)
 * used to produce image-3.png, image-3-2.png … in export order,
 * which shuffled service/blog photos between cards. A generic
 * name now borrows the nearest card heading (the first text in
 * the image's parent frame), so files read
 * controlled-demolition.png and assignment stays by node id.
 */
function imageFileName(root: FigmaNode, node: FigmaNode, used: Set<string>): string {
  let base = slugifyName(node.name);
  if (!base || /^(image|rectangle|frame|group|vector|mask-group)(-\d+)?$/.test(base)) {
    const parent = findParent(root, node.id);
    const heading = parent ? firstText(parent) : null;
    if (heading) base = slugifyName(heading);
  }
  base = base || "image";
  let name = `${base}.png`;
  let n = 2;
  while (used.has(name)) {
    name = `${base}-${n}.png`;
    n += 1;
  }
  used.add(name);
  return `images/${name}`;
}

/** Placeholder SVG used when Figma cannot export an image fill. */
function placeholderSvg(label: string, brand: string, ink: string): string {
  const esc = label.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">`,
    `  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">`,
    `    <stop offset="0" stop-color="${brand}"/><stop offset="1" stop-color="${ink}"/>`,
    `  </linearGradient></defs>`,
    `  <rect width="1200" height="800" fill="url(#g)"/>`,
    `  <text x="600" y="400" font-family="Arial, sans-serif" font-size="40" fill="#FFFFFF" text-anchor="middle">${esc}</text>`,
    `  <text x="600" y="450" font-family="Arial, sans-serif" font-size="24" fill="#FFFFFF" opacity="0.8" text-anchor="middle">Placeholder — Figma export failed, replace with the real image</text>`,
    `</svg>`,
    ``,
  ].join("\n");
}

/**
 * Import a Figma file (URL or key) into a Kelik project.
 * Two passes: map once to discover image nodes, export them,
 * then map again with the image files wired in. Nodes whose
 * export fails get an SVG placeholder plus a report TODO —
 * never a broken IMAGE source.
 */
export async function importFigma(input: string, options: FigmaImportOptions = {}): Promise<FigmaImportResult> {
  const fileKey = parseFigmaFileKey(input);
  const client = new FigmaClient({ token: options.token, fetchFn: options.fetchFn, homeDir: options.homeDir });
  const file = await client.getFile(fileKey);

  const firstPass = mapFigmaFile(file, { fileName: file.name });
  const assets: FigmaAsset[] = [];
  const imageFiles = new Map<string, string>();
  const usedNames = new Set<string>();
  const placeholderFiles: Record<string, string> = {};

  if (firstPass.imageNodeIds.length > 0) {
    const urls = await client.getImageUrls(fileKey, firstPass.imageNodeIds);
    for (const nodeId of firstPass.imageNodeIds) {
      const node = findNode(file.document, nodeId);
      const url = urls[nodeId] ?? null;
      let downloaded: Uint8Array | null = null;
      if (url) {
        try {
          downloaded = await client.downloadImage(url);
        } catch {
          downloaded = null;
        }
      }
      if (downloaded && downloaded.length > 0 && node) {
        const filePath = imageFileName(file.document, node, usedNames);
        imageFiles.set(nodeId, filePath);
        assets.push({ path: filePath, bytes: downloaded, nodeId });
      } else if (node) {
        const filePath = imageFileName(file.document, node, usedNames).replace(/\.png$/, ".svg");
        imageFiles.set(nodeId, filePath);
        placeholderFiles[filePath] = placeholderSvg(
          node.name,
          firstPass.tokens.brand ?? "#0B57D0",
          firstPass.tokens.ink ?? "#14213D",
        );
        firstPass.todos.push({
          nodeId,
          nodeName: node.name,
          kind: "image",
          message: `Figma could not export this image fill; "${filePath}" is a placeholder. Export the image from Figma manually and replace the file.`,
        });
      }
    }
  }

  const mapped = mapFigmaFile(file, { fileName: file.name, imageFiles });
  mapped.todos.push(...firstPass.todos.filter((t) => t.kind === "image" && t.message.includes("placeholder")));
  Object.assign(mapped.files, placeholderFiles);

  const reportMarkdown = figmaImportReport(
    mapped,
    assets.map((a) => ({ nodeId: a.nodeId, file: a.path })),
  );
  mapped.files["FIGMA-IMPORT.md"] = reportMarkdown;

  return { map: mapped, assets, reportMarkdown, fileKey };
}

/** Write an import result to disk (text files + binary assets). */
export function writeFigmaProject(dir: string, result: FigmaImportResult): string[] {
  const written: string[] = [];
  for (const [relative, content] of Object.entries(result.map.files)) {
    const absolute = path.join(dir, relative);
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, content, "utf8");
    written.push(relative);
  }
  for (const asset of result.assets) {
    const absolute = path.join(dir, asset.path);
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, asset.bytes);
    written.push(asset.path);
  }
  return written.sort();
}
