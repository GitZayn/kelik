/**
 * Kelik Studio — generating pages from edited site-editor
 * templates (parity depth). Pure and browser-safe.
 *
 * site-editor.ts models templates/parts and resolution; this
 * module is the generation step that was missing: turning the
 * owner's edited single/archive/404/search templates into real
 * Kelik page sources for the publish pipeline.
 *
 * Template tokens (inside Kelik source):
 *   Inline:  H1 "{{title}}"        — replaced with escaped text
 *   Block:   a line containing only {{content}} / {{posts}} /
 *            {{results}}           — replaced with generated lines
 * Unknown tokens are reported as problems, never silently
 * dropped. If a template has no content/posts/results block,
 * the generated block is appended with a warning, so a post
 * body can never vanish because a template forgot the token.
 *
 * Visibility: only visible posts (published + due) are ever
 * generated or listed — the same isVisiblePost gate as blog.ts.
 * Draft/scheduled posts produce no page and appear in no list.
 * Seeded (untouched starter) templates still generate, but the
 * result is flagged `seeded` so the UI can say so honestly.
 */

import {
  bodyToKelikLines,
  dateLabel,
  excerptFromBody,
  postFile,
  postPath,
  relFrom,
  visiblePosts,
  type Post,
} from "./blog.js";
import {
  resolveTemplate,
  type SiteEditorState,
  type SiteTemplateKind,
} from "./site-editor.js";

export type GeneratablePost = Post & { sticky?: boolean; format?: string };

export interface GeneratedPage {
  kind: Extract<SiteTemplateKind, "single" | "archive" | "404" | "search">;
  /** Public path, e.g. "blog/my-post.html". */
  path: string;
  /** Project source file, e.g. "src/blog/my-post.kelik". */
  file: string;
  title: string;
  source: string;
  templateId: string;
  /** True while the template is still the untouched starter. */
  seeded: boolean;
  warnings: string[];
}

export interface TemplateExpansion {
  source: string;
  /** Unknown tokens / structural problems, plain English. */
  problems: string[];
  /** Block tokens that were present and filled. */
  blocksUsed: string[];
}

const TOKEN_RE = /\{\{\s*([a-zA-Z][a-zA-Z0-9_.]*)\s*\}\}/g;

function escapeInline(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, " ");
}

function q(value: string): string {
  return `"${escapeInline(value)}"`;
}

/**
 * Expand one template source. `values` fill inline tokens;
 * `blocks` fill whole-line block tokens with Kelik lines.
 */
export function expandTemplate(
  source: string,
  values: Record<string, string>,
  blocks: Record<string, string[]> = {},
): TemplateExpansion {
  const problems: string[] = [];
  const blocksUsed: string[] = [];
  const outLines: string[] = [];
  for (const line of source.replace(/\r\n/g, "\n").split("\n")) {
    const blockMatch = /^(\s*)\{\{\s*([a-zA-Z][a-zA-Z0-9_.]*)\s*\}\}\s*$/.exec(line);
    if (blockMatch && blocks[blockMatch[2] as string] !== undefined) {
      const name = blockMatch[2] as string;
      blocksUsed.push(name);
      const indent = blockMatch[1] as string;
      for (const generated of blocks[name] as string[])
        outLines.push(generated === "" ? "" : indent + generated);
      continue;
    }
    outLines.push(
      line.replace(TOKEN_RE, (_whole, name: string) => {
        if (values[name] !== undefined) return escapeInline(values[name] as string);
        if (blocks[name] !== undefined) {
          problems.push(
            `{{${name}}} must sit on its own line — it expands to whole sections, not inline text.`,
          );
          return "";
        }
        problems.push(`Unknown template token {{${name}}} — it was left out of the generated page.`);
        return "";
      }),
    );
  }
  return {
    source: `${outLines.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`,
    problems: [...new Set(problems)],
    blocksUsed,
  };
}

/** Visible posts in archive order: sticky first, then blog order. */
export function archiveOrder(posts: GeneratablePost[], now: Date): GeneratablePost[] {
  const visible = visiblePosts(posts, now) as GeneratablePost[];
  return [...visible.filter((p) => p.sticky), ...visible.filter((p) => !p.sticky)];
}

function postListLines(posts: GeneratablePost[], fromPath: string): string[] {
  if (posts.length === 0) return [`P "Nothing here yet."`];
  const lines: string[] = [];
  for (const post of posts) {
    lines.push("SECTION");
    lines.push(`    H2 ${q(post.title)}`);
    const meta = [dateLabel(post.publishAt, post.updatedAt), post.author, post.sticky ? "Pinned" : ""]
      .filter((s) => s !== "")
      .join(" · ");
    if (meta !== "") lines.push(`    P ${q(meta)}`);
    const excerpt = post.excerpt !== "" ? post.excerpt : excerptFromBody(post.body);
    if (excerpt !== "") lines.push(`    P ${q(excerpt)}`);
    lines.push("    LINK");
    lines.push(`        TEXT "Read more"`);
    lines.push(`        URL ${q(relFrom(fromPath, postPath(post)))}`);
    lines.push("    END");
    lines.push("END SECTION");
  }
  return lines;
}

function partSource(
  state: SiteEditorState,
  kind: "header" | "footer" | "sidebar",
  siteTitle = "",
): string | null {
  const part = state.parts.find((p) => p.kind === kind);
  if (part && !part.seeded) return part.source.trim();
  // Same header/footer on every page: even before the owner edits
  // the header/footer parts, generated pages (single, archive,
  // 404, search) carry the website's chrome — built from the real
  // site title, never the seeded "Your site" placeholder. Editing
  // the part once in Appearance → Site editor replaces this on
  // every generated page at the next build.
  if (kind === "sidebar") return null;
  const name = siteTitle.trim();
  if (name === "") return null;
  return kind === "header"
    ? ["HEADER", `    H2 ${q(name)}`, "END HEADER"].join("\n")
    : ["FOOTER", `    P ${q(`© ${name}`)}`, "END FOOTER"].join("\n");
}

function assemble(
  state: SiteEditorState,
  body: string,
  options: { sidebar: boolean; siteTitle?: string },
): string {
  const pieces: string[] = [];
  const header = partSource(state, "header", options.siteTitle);
  if (header) pieces.push(header);
  pieces.push(body.trim());
  if (options.sidebar) {
    const sidebar = partSource(state, "sidebar");
    if (sidebar) pieces.push(sidebar);
  }
  const footer = partSource(state, "footer", options.siteTitle);
  if (footer) pieces.push(footer);
  return `${pieces.join("\n\n")}\n`;
}

export interface GenerateSitePagesInput {
  posts: GeneratablePost[];
  now?: Date;
  siteTitle?: string;
  /** Archive public path; default "blog.html" (the blog index). */
  archivePath?: string;
  archiveTitle?: string;
  /** Static search: results are generated for this query at build time. */
  searchQuery?: string;
  /** Extra searchable pages (title/path/plain text). */
  searchPages?: { title: string; path: string; text: string }[];
}

/**
 * Generate single (one per visible post), archive, 404 and
 * search pages from the resolved templates. The caller writes
 * `file` sources into the project and runs the normal draft →
 * build → proof gate; generation alone publishes nothing.
 */
export function generateSitePages(
  state: SiteEditorState,
  input: GenerateSitePagesInput,
): GeneratedPage[] {
  const now = input.now ?? new Date();
  const siteTitle = input.siteTitle ?? "";
  const archivePath = input.archivePath ?? "blog.html";
  const ordered = archiveOrder(input.posts, now);
  const pages: GeneratedPage[] = [];

  const finish = (
    kind: GeneratedPage["kind"],
    path: string,
    file: string,
    title: string,
    expansion: TemplateExpansion,
    templateId: string,
    seeded: boolean,
    extraWarnings: string[],
    sidebar: boolean,
  ) => {
    pages.push({
      kind,
      path,
      file,
      title,
      source: assemble(state, expansion.source, { sidebar, siteTitle }),
      templateId,
      seeded,
      warnings: [
        ...expansion.problems,
        ...extraWarnings,
        ...(seeded
          ? [`The ${kind} template is still the starter version — edit it in the site editor to make it yours.`]
          : []),
      ],
    });
  };

  /* Single posts */
  const single = resolveTemplate(state, { kind: "single", postType: "post" }).template;
  for (const post of ordered) {
    const path = postPath(post);
    const expansion = expandTemplate(
      single.source,
      {
        title: post.title,
        "post.title": post.title,
        "post.excerpt": post.excerpt !== "" ? post.excerpt : excerptFromBody(post.body),
        "post.author": post.author,
        "post.date": dateLabel(post.publishAt, post.updatedAt),
        "post.categories": post.categories.join(", "),
        "post.tags": post.tags.join(", "),
        "post.format": post.format ?? "standard",
        "site.title": siteTitle,
      },
      { content: bodyToKelikLines(post.body, path) },
    );
    const warnings: string[] = [];
    let source = expansion.source;
    if (!expansion.blocksUsed.includes("content")) {
      warnings.push(
        "The single-post template has no {{content}} block, so the post body was added at the end. Add {{content}} where the body should sit.",
      );
      source = `${source.trim()}\n\n${bodyToKelikLines(post.body, path).join("\n")}\n`;
    }
    finish("single", path, postFile(post), post.title,
      { ...expansion, source }, single.id, single.seeded, warnings, true);
  }

  /* Archive */
  const archive = resolveTemplate(state, { kind: "archive", postType: "post" }).template;
  const archiveTitle = input.archiveTitle ?? "Latest posts";
  const archiveExpansion = expandTemplate(
    archive.source,
    { title: archiveTitle, "archive.title": archiveTitle, "site.title": siteTitle, count: String(ordered.length) },
    { posts: postListLines(ordered, archivePath) },
  );
  {
    const warnings: string[] = [];
    let source = archiveExpansion.source;
    if (!archiveExpansion.blocksUsed.includes("posts")) {
      warnings.push(
        "The archive template has no {{posts}} block, so the post list was added at the end. Add {{posts}} where the list should sit.",
      );
      source = `${source.trim()}\n\n${postListLines(ordered, archivePath).join("\n")}\n`;
    }
    finish("archive", archivePath, "src/blog.kelik", archiveTitle,
      { ...archiveExpansion, source }, archive.id, archive.seeded, warnings, true);
  }

  /* 404 */
  const notFound = resolveTemplate(state, { kind: "404" }).template;
  const notFoundExpansion = expandTemplate(notFound.source, {
    title: "Page not found",
    "site.title": siteTitle,
    home: "index.html",
  });
  finish("404", "404.html", "src/404.kelik", "Page not found",
    notFoundExpansion, notFound.id, notFound.seeded, [], false);

  /* Search (static: results baked for the query, index otherwise) */
  const search = resolveTemplate(state, { kind: "search" }).template;
  const query = (input.searchQuery ?? "").trim();
  const needle = query.toLowerCase();
  const matchingPosts = needle === ""
    ? ordered
    : ordered.filter((post) =>
        [post.title, post.excerpt, post.body, post.categories.join(" "), post.tags.join(" ")]
          .join(" ")
          .toLowerCase()
          .includes(needle),
      );
  const matchingPages = (input.searchPages ?? []).filter(
    (page) => needle === "" || `${page.title} ${page.text}`.toLowerCase().includes(needle),
  );
  const resultLines = postListLines(matchingPosts, "search.html");
  for (const page of matchingPages) {
    resultLines.push("SECTION", `    H2 ${q(page.title)}`, "    LINK",
      `        TEXT "Open"`, `        URL ${q(relFrom("search.html", page.path))}`,
      "    END", "END SECTION");
  }
  if (needle !== "" && matchingPosts.length === 0 && matchingPages.length === 0)
    resultLines.splice(0, resultLines.length, `P ${q(`No results for "${query}".`)}`);
  const searchExpansion = expandTemplate(
    search.source,
    {
      title: query === "" ? "Search" : `Search results for ${query}`,
      query,
      "site.title": siteTitle,
      count: String(matchingPosts.length + matchingPages.length),
    },
    { results: resultLines },
  );
  {
    const warnings: string[] = [
      "Search results are generated when the site is built. A visitor typing a new search needs the live search on the published site — this page is the static fallback/index.",
    ];
    let source = searchExpansion.source;
    if (!searchExpansion.blocksUsed.includes("results")) {
      warnings.push(
        "The search template has no {{results}} block, so results were added at the end. Add {{results}} where they should sit.",
      );
      source = `${source.trim()}\n\n${resultLines.join("\n")}\n`;
    }
    finish("search", "search.html", "src/search.kelik",
      query === "" ? "Search" : `Search results for ${query}`,
      { ...searchExpansion, source }, search.id, search.seeded, warnings, true);
  }

  return pages;
}
