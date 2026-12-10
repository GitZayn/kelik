// ../kelik-demo-orders/e2e.ts
import { createServer as createServer2 } from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

// tests/mock-github.ts
import { createServer } from "node:http";
var shaCounter = 0;
function nextSha() {
  shaCounter += 1;
  return `sha-${shaCounter.toString(16).padStart(8, "0")}`;
}
function b64encode(text) {
  return Buffer.from(text, "utf8").toString("base64");
}
function b64decode(text) {
  return Buffer.from(text.replace(/\s/g, ""), "base64").toString("utf8");
}
async function startMockGitHub() {
  const repos = /* @__PURE__ */ new Map();
  let failNextPut = false;
  const server2 = createServer((req, res) => {
    const send = (status, body) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, X-GitHub-Api-Version",
        "Access-Control-Allow-Methods": "GET, PUT, POST, OPTIONS"
      });
      res.end(JSON.stringify(body));
    };
    if (req.method === "OPTIONS") {
      send(204, {});
      return;
    }
    const url = new URL(req.url ?? "/", "http://mock");
    const path = url.pathname;
    const authed = (req.headers.authorization ?? "") === "Bearer test-token";
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      let body = {};
      try {
        body = raw === "" ? {} : JSON.parse(raw);
      } catch {
        body = {};
      }
      const method = req.method ?? "GET";
      if (path === "/user" && method === "GET") {
        if (!authed) return send(401, { message: "Bad credentials" });
        return send(200, { login: "GitZayn" });
      }
      if (path === "/user/repos" && method === "POST") {
        if (!authed) return send(401, { message: "Bad credentials" });
        const name = String(body.name ?? "");
        const full2 = `GitZayn/${name}`;
        if (repos.has(full2)) return send(422, { message: "name already exists on this account" });
        const branches = /* @__PURE__ */ new Map();
        branches.set("main", /* @__PURE__ */ new Map([["README.md", { text: `# ${name}
`, sha: nextSha() }]]));
        repos.set(full2, {
          private: body.private === true,
          defaultBranch: "main",
          branches,
          pulls: [],
          protection: null
        });
        return send(201, { full_name: full2, private: body.private === true, default_branch: "main" });
      }
      const repoMatch = /^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/.exec(path);
      if (repoMatch === null) return send(404, { message: "Not Found" });
      const full = `${repoMatch[1]}/${repoMatch[2]}`;
      const rest = repoMatch[3] ?? "";
      const repo = repos.get(full);
      if (repo === void 0) return send(404, { message: "Not Found" });
      if (repo.private && !authed) return send(404, { message: "Not Found" });
      if (rest === "" && method === "GET") {
        return send(200, { full_name: full, private: repo.private, default_branch: repo.defaultBranch });
      }
      const contentsMatch = /^\/contents\/(.+)$/.exec(rest);
      if (contentsMatch !== null) {
        const filePath = decodeURIComponent(contentsMatch[1]);
        if (method === "GET") {
          const ref = url.searchParams.get("ref") ?? repo.defaultBranch;
          const branch = repo.branches.get(ref);
          const file = branch?.get(filePath);
          if (file === void 0) return send(404, { message: "Not Found" });
          return send(200, { content: b64encode(file.text), sha: file.sha });
        }
        if (method === "PUT") {
          if (!authed) return send(401, { message: "Bad credentials" });
          if (failNextPut) {
            failNextPut = false;
            return send(409, { message: "sha does not match" });
          }
          const branchName = typeof body.branch === "string" ? body.branch : repo.defaultBranch;
          const branch = repo.branches.get(branchName);
          if (branch === void 0) return send(404, { message: "Branch not found" });
          const existing = branch.get(filePath);
          if (existing !== void 0 && body.sha === void 0) {
            return send(422, { message: "sha wasn't supplied" });
          }
          if (existing !== void 0 && body.sha !== existing.sha) {
            return send(409, { message: "sha does not match" });
          }
          const sha = nextSha();
          branch.set(filePath, { text: b64decode(String(body.content ?? "")), sha });
          return send(existing === void 0 ? 201 : 200, { content: { sha } });
        }
      }
      const refMatch = /^\/git\/ref\/heads\/(.+)$/.exec(rest);
      if (refMatch !== null && method === "GET") {
        const branchName = decodeURIComponent(refMatch[1]);
        if (!repo.branches.has(branchName)) return send(404, { message: "Not Found" });
        return send(200, { object: { sha: `ref-${branchName}` } });
      }
      if (rest === "/git/refs" && method === "POST") {
        if (!authed) return send(401, { message: "Bad credentials" });
        const ref = String(body.ref ?? "");
        const branchName = ref.replace(/^refs\/heads\//, "");
        if (repo.branches.has(branchName)) return send(422, { message: "Reference already exists" });
        const fromSha = String(body.sha ?? "");
        const sourceBranch = fromSha.startsWith("ref-") ? fromSha.slice(4) : repo.defaultBranch;
        const source = repo.branches.get(sourceBranch) ?? /* @__PURE__ */ new Map();
        repo.branches.set(branchName, new Map([...source].map(([k, v]) => [k, { ...v }])));
        return send(201, { ref });
      }
      if (rest === "/pulls" && method === "POST") {
        if (!authed) return send(401, { message: "Bad credentials" });
        const number = repo.pulls.length + 1;
        const pull = {
          number,
          title: String(body.title ?? ""),
          body: String(body.body ?? ""),
          head: String(body.head ?? ""),
          base: String(body.base ?? repo.defaultBranch),
          merged: false
        };
        repo.pulls.push(pull);
        return send(201, { number, html_url: `https://github.com/${full}/pull/${number}` });
      }
      const mergeMatch = /^\/pulls\/(\d+)\/merge$/.exec(rest);
      if (mergeMatch !== null && method === "PUT") {
        if (!authed) return send(401, { message: "Bad credentials" });
        const pull = repo.pulls.find((p) => p.number === Number(mergeMatch[1]));
        if (pull === void 0) return send(404, { message: "Not Found" });
        const head = repo.branches.get(pull.head);
        const base = repo.branches.get(pull.base);
        if (head !== void 0 && base !== void 0) {
          for (const [k, v] of head) base.set(k, { text: v.text, sha: nextSha() });
        }
        pull.merged = true;
        return send(200, { merged: true });
      }
      const protectionMatch = /^\/branches\/([^/]+)\/protection$/.exec(rest);
      if (protectionMatch !== null && method === "PUT") {
        if (!authed) return send(401, { message: "Bad credentials" });
        repo.protection = body;
        return send(200, {});
      }
      return send(404, { message: "Not Found" });
    });
  });
  await new Promise((resolve) => server2.listen(0, "127.0.0.1", resolve));
  const address = server2.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  return {
    server: server2,
    base: `http://127.0.0.1:${port}`,
    repos,
    failNextPutWith409: () => {
      failNextPut = true;
    },
    close: () => new Promise((resolve) => server2.close(() => resolve()))
  };
}

// dist/grammar.js
var SPEC_VERSION = "3.3";
var TARGETS = ["html", "canvas"];
var DEFAULT_TARGET = "html";
var ACTIONS = ["OPEN_CONTACT", "SUBMIT_FORM"];
var INPUT_TYPES = [
  "TEXT",
  "EMAIL",
  "PASSWORD",
  "NUMBER",
  "TEL",
  "DATE"
];
var FIELD_TYPES = [...INPUT_TYPES];
var SUBMIT_MODES = ["direct", "pr"];
var REPO_VISIBILITIES = ["private", "public"];
var LOGIN_MODES = ["github"];
var HEAD_PROPS = [
  { name: "TITLE", type: "string", required: false, description: "Page title (browser tab / search result title). Missing TITLE warns (KL3009)." },
  { name: "DESCRIPTION", type: "string", required: false, description: "Meta description for search engines." },
  { name: "LANGUAGE", type: "string", required: false, description: 'Page language, e.g. "English".' },
  { name: "AUTHOR", type: "string", required: false, description: "Page author." },
  { name: "BUDGET", type: "string", required: false, description: 'Page-weight budget contract, e.g. "20KB" (decimal units: 1KB = 1000 bytes, 1MB = 1000000 bytes; KiB/MiB are binary). Compilation fails with KL3022 when the emitted output exceeds the budget (KL3021 when the format is invalid). A kelik.json "budget" sets the project default; a page BUDGET overrides it.' },
  { name: "BADGE", type: "boolean", required: false, description: 'TRUE renders a small footer badge ("Built with Kelik \xB7 {size} \xB7 verified") linking to the Kelik commands page. Default FALSE; zero output cost when absent.' },
  { name: "TARGET", type: "string", required: false, values: ["html", "canvas"], description: 'Output target for this page: "html" (semantic HTML/CSS, the default since spec 2.0) or "canvas" (canvas-drawn page with semantic mirror and Reader view). The CLI --target flag overrides it; a kelik.json "target" overrides it in project builds. Any other value is error KL3024.' },
  { name: "EDIT", type: "boolean", required: false, description: 'TRUE enables Click-to-Edit mode (spec 2.1): the page compiles to an editable canvas page (page.edit.html) where clicking text edits it in place and Save downloads the updated .kelik source. Edit mode selects the canvas target, overriding TARGET "html" (the CLI prints a note). The CLI --edit flag enables it for one compile. Default FALSE; zero output cost when absent.' }
];
var STYLE_PROPS = [
  { name: "BACKGROUND", type: "string", required: false, description: 'Background color, e.g. "#F5F8FC".' },
  { name: "COLOR", type: "string", required: false, description: 'Text color, e.g. "#172B4D".' },
  { name: "FONT", type: "string", required: false, description: 'Font family, e.g. "Arial".' },
  { name: "SIZE", type: "string", required: false, description: 'Font size, e.g. "16px".' },
  { name: "RADIUS", type: "string", required: false, description: 'Border radius, e.g. "8px".' },
  { name: "PADDING", type: "string", required: false, description: 'Inner spacing, e.g. "12px".' },
  { name: "MARGIN", type: "string", required: false, description: 'Outer spacing, e.g. "8px".' },
  { name: "WIDTH", type: "string", required: false, description: `Width, e.g. "100%" or "600px". As a page-level STYLE property (spec 3.0) it sets the content column max-width instead: a px value between 480px and 1600px (default 860px; KL3026 outside that range). In an element rule or on a container it is that element's width.` },
  { name: "HEIGHT", type: "string", required: false, description: 'Height, e.g. "auto".' },
  { name: "ALIGN", type: "string", required: false, description: 'Text alignment: "left", "center" or "right".' },
  { name: "WEIGHT", type: "string", required: false, description: 'Font weight, e.g. "bold" or "700".' },
  { name: "BORDER", type: "string", required: false, description: 'Border, e.g. "1px solid #DDDDDD".' },
  { name: "DISPLAY", type: "string", required: false, description: 'Display mode, e.g. "block" or "flex".' },
  { name: "GAP", type: "string", required: false, description: 'Gap between flex/grid children, e.g. "16px". On COLUMNS it sets the column gap (default 24px); on CAROUSEL the slide gap (default 18px).' },
  { name: "LINEHEIGHT", type: "string", required: false, description: 'Line height, e.g. "1.5".' },
  { name: "STICKY", type: "string", required: false, description: 'Spec 3.0. On HEADER (rule or instance): "true" pins the header band to the top of the viewport while the page scrolls (canvas: the band and its links stay fixed; HTML: position:sticky). "false" (default) scrolls normally. Anywhere else it warns KL3025 and is ignored; other values are KL3010.' },
  { name: "SHADOW", type: "string", required: false, description: 'Spec 3.0. Box shadow preset for bands and cards: "none" (default), "card" (strong, 0 12px 34px) or "soft" (0 6px 18px). Anything else is KL3010.' },
  { name: "LETTERSPACING", type: "string", required: false, description: 'Spec 3.0. Letter spacing, e.g. "2px" or "0.18em" (KL3026 when malformed).' },
  { name: "TRANSFORM", type: "string", required: false, description: 'Spec 3.0. Text transform: "uppercase", "lowercase", "capitalize" or "none" (KL3010 otherwise). Visual only \u2014 the mirror keeps the authored text.' },
  { name: "BACKGROUNDIMAGE", type: "string", required: false, description: "Spec 3.0. Hero background image URL for a SECTION/HEADER/FOOTER/DIV (cover-cropped behind the band's content). Pair with OVERLAY and BGALT; a missing BGALT warns KL3027. The URL follows the \xA76.3 policy (KL3003)." },
  { name: "OVERLAY", type: "string", required: false, description: 'Spec 3.0. Colour wash over a BACKGROUNDIMAGE: "dark" (rgba(0,0,0,0.45)), "light" (rgba(255,255,255,0.55)) or a CSS colour such as "rgba(1,10,30,0.6)" (KL3010 otherwise).' },
  { name: "BGALT", type: "string", required: false, description: "Spec 3.0. Accessible description of a BACKGROUNDIMAGE, carried into the mirror and the HTML alt text exactly like an IMAGE ALT. Required in practice: BACKGROUNDIMAGE without BGALT warns KL3027." },
  { name: "MARGINTOP", type: "string", required: false, description: 'Spec 3.0. Top margin, e.g. "24px"; negative values such as "-70px" overlap the previous element (KL3026 when malformed).' },
  { name: "MARGINBOTTOM", type: "string", required: false, description: 'Spec 3.0. Bottom margin, e.g. "24px" (KL3026 when malformed).' },
  { name: "VISIBLE", type: "string", required: false, description: 'Spec 3.0. On CAROUSEL: slides visible at once on wide screens, "1" to "4" (default "1"; narrow screens always show one). KL3010 outside that range.' }
];
var BODY_COMMANDS = [
  "H1",
  "H2",
  "H3",
  "P",
  "TEXT",
  "ITEM",
  "CODE",
  "CELL",
  "HEADER",
  "NAV",
  "MAIN",
  "SECTION",
  "FOOTER",
  "DIV",
  "LIST",
  "TABLE",
  "SIDEBAR",
  "ROW",
  "COLUMNS",
  "CAROUSEL",
  "CALLBAR",
  "IMAGE",
  "LINK",
  "BUTTON",
  "INPUT",
  "VIDEO",
  "FORM",
  "SLIDE",
  "DATATABLE",
  "DATAFORM"
];
var BUTTON_VARIANTS = ["primary", "dark", "outline", "pill"];
var SHADOW_PRESETS = ["none", "card", "soft"];
var TEXT_TRANSFORMS = ["uppercase", "lowercase", "capitalize", "none"];
var IMAGE_POSITIONS = ["top", "center", "bottom"];
function leaf(name, example, description) {
  return { name, kind: "leaf", props: [], example, description };
}
function container(name, example, description) {
  return { name, kind: "container", props: [], children: [...BODY_COMMANDS], example, description };
}
var COMMANDS = [
  {
    name: "PAGE",
    kind: "page",
    props: [],
    children: ["HEAD", "STYLE", "BODY", "SCRIPT", "ACCOUNT", "DATA"],
    example: 'PAGE "Home"\nBODY\n    H1 "Hello"\nEND BODY\nEND PAGE',
    description: "Root block. Exactly one per file. Takes an optional quoted page name; closed by END PAGE."
  },
  {
    name: "HEAD",
    kind: "block",
    props: HEAD_PROPS,
    example: 'HEAD\n    TITLE "Home"\nEND HEAD',
    description: "Page metadata. Property lines only; closed by END HEAD."
  },
  {
    name: "STYLE",
    kind: "block",
    props: STYLE_PROPS,
    example: 'STYLE\n    BACKGROUND "#F5F8FC"\n    BUTTON\n        BACKGROUND "#1677FF"\n    END\nEND STYLE',
    description: "Global style properties plus per-element rules (an element keyword line opens a rule block closed by END). Closed by END STYLE."
  },
  {
    name: "BODY",
    kind: "block",
    props: [],
    children: [...BODY_COMMANDS],
    example: 'BODY\n    H1 "Hello"\nEND BODY',
    description: "Page content. Required (KL3012 when missing); closed by END BODY."
  },
  {
    name: "SCRIPT",
    kind: "block",
    props: [],
    example: "SCRIPT\nEND SCRIPT",
    description: "Reserved raw lines, stored in the AST and never executed or emitted in v1.0. Closed by END SCRIPT."
  },
  leaf("H1", 'H1 "Main heading"', 'Top-level heading. Takes one quoted string on the same line, or block form (spec 3.1) with a TEXT line plus ACCENT lines colouring exact substrings: H1 / TEXT "LEARN. DRIVE. SUCCEED." / ACCENT "DRIVE." "#1B5FD9" / END. An ACCENT segment that does not occur in TEXT (in order, non-overlapping) or has an invalid colour is KL3028. The plain text used by the mirror, proof and screen readers is always the TEXT string.'),
  leaf("H2", 'H2 "Section heading"', "Second-level heading. One quoted string, or the spec 3.1 block form with TEXT + ACCENT lines (see H1)."),
  leaf("H3", 'H3 "Sub heading"', "Third-level heading. One quoted string, or the spec 3.1 block form with TEXT + ACCENT lines (see H1)."),
  leaf("P", 'P "A paragraph of text."', "Paragraph. Takes one quoted string."),
  leaf("TEXT", 'TEXT "Inline text"', "Plain text line. Takes one quoted string."),
  leaf("ITEM", 'ITEM "First item"', "List item. Only renders inside LIST (KL3010 elsewhere). Takes one quoted string."),
  leaf("CODE", 'CODE "PAGE \\"Hello\\"\\nBODY"', "Code sample, rendered in monospace in a bordered box. Takes one quoted string; use \\n for line breaks. The text is never executed."),
  leaf("CELL", 'CELL "Lightweight"', "Table cell. Only renders inside ROW (KL3020 elsewhere). Takes one quoted string."),
  container("HEADER", 'HEADER\n    H1 "Site name"\nEND', 'Page header container. With a BACKGROUND (rule or instance props) it is a full-bleed band: the background spans the viewport width, the content stays in the content column. STICKY "true" pins it while scrolling (spec 3.0). On screens narrower than 760px a header with a NAV collapses to a hamburger menu (spec 3.1): brand (shrunk to fit, never clipped), menu button, and the NAV links plus any pill CTA inside the opened panel; the mirror and Reader view always expose the same links. Containers accept leading style prop lines (BACKGROUND, PADDING, \u2026) that style that one instance.'),
  container("NAV", 'NAV\n    LINK\n        TEXT "Home"\n        URL "/"\n    END\nEND', "Navigation container, typically holding LINK blocks. Inside HEADER it becomes the hamburger panel on narrow screens (spec 3.1); elsewhere on narrow screens its links lay out as a tidy wrapped chip row instead of a ragged multi-line wrap."),
  container("MAIN", 'MAIN\n    SECTION\n        P "Content"\n    END\nEND', "Main content container. Transparent for layout: SECTION bands inside MAIN still bleed full-width (spec 3.0)."),
  container("SECTION", 'SECTION\n    H2 "Services"\nEND', "Content section container. With a BACKGROUND it is a full-bleed band at page level (background edge-to-edge, content in the column); nested inside COLUMNS or a DIV it renders as an inset card instead. BACKGROUNDIMAGE + OVERLAY + BGALT make a hero band (spec 3.0)."),
  container("FOOTER", 'FOOTER\n    P "Copyright 2026"\nEND', "Page footer container. With a BACKGROUND it is a full-bleed band like SECTION (spec 3.0)."),
  container("DIV", 'DIV\n    P "Grouped content"\nEND', "Generic grouping container. Leading style props (BACKGROUND, BORDER, RADIUS, PADDING, SHADOW, WIDTH, \u2026) make it a card; COLOR/SIZE/ALIGN on a DIV are inherited by its text."),
  {
    name: "COLUMNS",
    kind: "container",
    props: [],
    children: ["DIV", "SECTION"],
    example: 'COLUMNS\n    DIV\n        H3 "One"\n        P "First column."\n    END\n    DIV\n        H3 "Two"\n        P "Second column."\n    END\nEND',
    description: "Side-by-side columns (spec 3.0). Holds 2\u20134 column children, each a DIV or SECTION with its own content; fewer, more, or non-container children warn KL3025 and still render. Columns are equal width with a 24px gap (GAP style prop changes it), side by side at 760px viewport and wider; below that they stack, except that fixed-width children (WIDTH style prop) flow into wrapped rows and four plain (unstyled) children form a 2x2 grid (spec 3.1). Reading/focus order is column order. Equal widths only in 3.0."
  },
  {
    name: "CAROUSEL",
    kind: "container",
    props: [],
    children: ["SLIDE"],
    example: 'CAROUSEL\n    SLIDE\n        SOURCE "/photos/one.jpg"\n        ALT "First pass"\n        CAPTION "Jobin \u2014 Passed in Leighton Buzzard"\n    END\n    SLIDE\n        SOURCE "/photos/two.jpg"\n        ALT "Second pass"\n    END\nEND',
    description: 'Image carousel (spec 3.0): SLIDE children with prev/next arrows, dots and 5-second auto-advance (paused on hover/focus; arrow keys work when a control is focused). HEIGHT (rule or instance) sets the uniform slide-image height with cover cropping; VISIBLE "3" shows three slides at once on wide screens (one on narrow). Non-SLIDE children warn KL3025.'
  },
  {
    name: "CALLBAR",
    kind: "container",
    props: [],
    children: ["LINK", "BUTTON"],
    example: 'CALLBAR\n    LINK\n        TEXT "Call 07729 820644"\n        URL "tel:+447729820644"\n        BACKGROUND "#D90416"\n    END\n    LINK\n        TEXT "WhatsApp"\n        URL "https://wa.me/447729820644"\n        BACKGROUND "#1FAA55"\n    END\nEND',
    description: 'Sticky mobile call bar (spec 3.1): a bottom-fixed row of LINK/BUTTON actions shown only on screens narrower than 760px (canvas: drawn fixed above the scrolling page; HTML: position:fixed in a max-width media query). Direct child of BODY; 2-4 actions share the bar width equally. Non-LINK/BUTTON children or a nested CALLBAR warn KL3029. The mirror and Reader view expose the same links as a "Quick contact" navigation landmark. Page content gains bottom padding so the bar never covers the footer.'
  },
  container("LIST", 'LIST\n    ITEM "One"\n    ITEM "Two"\nEND', "List container; ITEM children render as list items."),
  {
    name: "TABLE",
    kind: "container",
    props: [],
    children: ["ROW"],
    example: 'TABLE\n    ROW\n        CELL "Feature"\n        CELL "Meaning"\n    END\n    ROW\n        CELL "Lightweight"\n        CELL "356 bytes"\n    END\nEND',
    description: "Data table. Children are ROW blocks of CELL leaves; the first ROW renders as the header row. Non-ROW children are KL3020 and render as plain stacked content (v1.0 compatibility)."
  },
  {
    name: "ROW",
    kind: "container",
    props: [],
    children: ["CELL"],
    example: 'ROW\n    CELL "One"\n    CELL "Two"\nEND',
    description: "Table row. Only meaningful inside TABLE (KL3020 elsewhere). CELL children are its columns."
  },
  {
    name: "SIDEBAR",
    kind: "container",
    props: [],
    children: ["H3", "LINK"],
    example: 'SIDEBAR\n    H3 "Tutorial"\n    LINK\n        TEXT "Home"\n        URL "/"\n        ACTIVE TRUE\n    END\nEND',
    description: `Tutorial sidebar. As a direct child of BODY it becomes the page's left column (H3 group headings + LINK chapter links; ACTIVE TRUE highlights the current chapter). On narrow screens it collapses behind a "Chapters" toggle, closed by default, so the article is not pushed below a link dump (spec 3.1); the mirror and Reader view keep every link. Other children are KL3020.`
  },
  {
    name: "IMAGE",
    kind: "propBlock",
    props: [
      { name: "SOURCE", type: "string", required: true, description: "Image URL or path (http:, https: or relative)." },
      { name: "ALT", type: "string", required: false, description: "Alternative text for accessibility (KL3014 when missing)." },
      { name: "WIDTH", type: "string", required: false, description: 'Display width, e.g. "600px". The image never exceeds its column width; aspect ratio is preserved unless HEIGHT is set.' },
      { name: "HEIGHT", type: "string", required: false, description: 'Display height, e.g. "340px". With HEIGHT the image fills the box with cover cropping (uniform card/slider images); without it the natural aspect ratio is kept (spec 3.0). "auto" keeps the aspect ratio.' },
      { name: "RADIUS", type: "string", required: false, description: 'Corner radius, e.g. "12px" (spec 3.0; px/em/rem/% \u2014 KL3026 otherwise). A TEXT line after the IMAGE is the caption pattern.' },
      { name: "POSITION", type: "string", required: false, values: [...IMAGE_POSITIONS], description: 'Cover-crop anchor when HEIGHT is set: "top", "center" (default) or "bottom" (KL3010 otherwise).' }
    ],
    example: 'IMAGE\n    SOURCE "/images/hero.jpg"\n    ALT "Hero image"\n    RADIUS "12px"\nEND',
    description: "Image block. SOURCE is required (KL3002). Caption pattern: follow the IMAGE with a TEXT line."
  },
  {
    name: "SLIDE",
    kind: "propBlock",
    props: [
      { name: "SOURCE", type: "string", required: true, description: "Slide image URL or path (http:, https: or relative)." },
      { name: "ALT", type: "string", required: false, description: "Alternative text for accessibility (KL3014 when missing)." },
      { name: "CAPTION", type: "string", required: false, description: 'Caption under the slide image. Text before " \u2014 " renders bold as the slide title.' }
    ],
    example: 'SLIDE\n    SOURCE "/photos/pass.jpg"\n    ALT "A learner who just passed"\n    CAPTION "Jobin \u2014 Passed in Leighton Buzzard"\nEND',
    description: "One carousel slide (spec 3.0). Only meaningful inside CAROUSEL (KL3025 elsewhere, where it renders as an image with its caption)."
  },
  {
    name: "LINK",
    kind: "propBlock",
    props: [
      { name: "TEXT", type: "string", required: false, description: "Visible link text." },
      { name: "URL", type: "string", required: true, description: "Link target: http:, https:, mailto:, tel: or a relative URL (KL3003 otherwise)." },
      { name: "ACTIVE", type: "boolean", required: false, description: `TRUE marks the current page's link; inside SIDEBAR it renders highlighted. In HTML output it adds class="active" and aria-current="page".` },
      { name: "BACKGROUND", type: "string", required: false, description: "Spec 3.0. With BACKGROUND the link renders as a pill button (call/WhatsApp CTAs) instead of underlined text." },
      { name: "COLOR", type: "string", required: false, description: "Spec 3.0. Text colour for a pill link (default: the LINK style colour, or white on a BACKGROUND)." },
      { name: "RADIUS", type: "string", required: false, description: 'Spec 3.0. Pill corner radius, e.g. "999px" (default pill radius).' },
      { name: "BORDER", type: "string", required: false, description: 'Spec 3.0. Pill border, e.g. "1px solid rgba(255,255,255,0.2)" (ghost buttons).' },
      { name: "WIDTH", type: "string", required: false, description: 'Spec 3.0. "full" stretches a pill link to its column width; a size such as "220px" fixes its width.' },
      { name: "INLINE", type: "boolean", required: false, description: "Spec 3.1. TRUE makes the link flow in a wrapping row with neighbouring INLINE or pill links (chip rows) instead of stacking one per line. Pill links (with BACKGROUND) flow automatically in runs of two or more." }
    ],
    example: 'LINK\n    TEXT "About"\n    URL "/about"\nEND',
    description: "Hyperlink block. URL is required (KL3002). ACTIVE TRUE highlights the link (sidebar current chapter). BACKGROUND turns it into a pill CTA link (spec 3.0)."
  },
  {
    name: "BUTTON",
    kind: "propBlock",
    props: [
      { name: "TEXT", type: "string", required: false, description: 'Button label. The inline form BUTTON "Label" sets this without a block.' },
      { name: "ACTION", type: "string", required: false, values: [...ACTIONS], description: "OPEN_CONTACT scrolls to the contact form; SUBMIT_FORM submits the enclosing form (KL3004 otherwise)." },
      { name: "VARIANT", type: "string", required: false, values: [...BUTTON_VARIANTS], description: "primary (default, the BUTTON style colours), dark (dark #282A35 background, white text), outline (transparent with a coloured border and text) or pill (fully rounded) (KL3010 otherwise)." },
      { name: "BACKGROUND", type: "string", required: false, description: "Spec 3.0. This button's background colour, overriding the BUTTON style (e.g. a red call button beside a green WhatsApp button)." },
      { name: "COLOR", type: "string", required: false, description: "Spec 3.0. This button's text colour, overriding the BUTTON style." },
      { name: "WIDTH", type: "string", required: false, description: 'Spec 3.0. "full" stretches the button to its column width; a size such as "220px" fixes its width (KL3010 otherwise).' },
      { name: "INLINE", type: "boolean", required: false, description: "Spec 3.1. TRUE makes the button flow in a wrapping row with neighbouring INLINE buttons/links instead of taking its own line." }
    ],
    example: 'BUTTON\n    TEXT "Get Started"\n    ACTION "OPEN_CONTACT"\nEND',
    description: 'Button block, or inline: BUTTON "Label" on one line. VARIANT "dark" renders the dark secondary style; "outline" and "pill" are the spec-3.0 variants.'
  },
  {
    name: "INPUT",
    kind: "propBlock",
    props: [
      { name: "TYPE", type: "string", required: true, values: [...INPUT_TYPES], description: "Field type (KL3008 otherwise)." },
      { name: "NAME", type: "string", required: true, description: "Field name; also derives the element ID, so names must be unique per page (KL3013)." },
      { name: "PLACEHOLDER", type: "string", required: false, description: "Placeholder text shown in the empty field." },
      { name: "REQUIRED", type: "boolean", required: false, description: "TRUE makes the field required." }
    ],
    example: 'INPUT\n    TYPE "EMAIL"\n    NAME "Email"\n    REQUIRED TRUE\nEND',
    description: "Form field. TYPE and NAME are required (KL3002). Only submits inside FORM (KL3011 elsewhere)."
  },
  {
    name: "VIDEO",
    kind: "propBlock",
    props: [
      { name: "SOURCE", type: "string", required: true, description: "Video URL or path (http:, https: or relative)." },
      { name: "WIDTH", type: "string", required: false, description: 'Display width, e.g. "640px".' },
      { name: "HEIGHT", type: "string", required: false, description: 'Display height, e.g. "360px".' }
    ],
    example: 'VIDEO\n    SOURCE "/videos/intro.mp4"\nEND',
    description: "Video block. SOURCE is required (KL3002)."
  },
  {
    name: "FORM",
    kind: "form",
    props: [],
    children: [...BODY_COMMANDS],
    example: 'FORM "Contact Form"\n    INPUT\n        TYPE "TEXT"\n        NAME "Full Name"\n    END\nEND',
    description: 'Form container with an optional quoted title. INPUT children submit with the form; BUTTON ACTION "SUBMIT_FORM" submits it.'
  },
  {
    name: "ACCOUNT",
    kind: "block",
    props: [
      { name: "LOGIN", type: "string", required: true, values: [...LOGIN_MODES], description: 'Login provider for Kelik Data pages. Only "github" exists (spec 3.3): the visitor signs in with a GitHub token entered at runtime \u2014 tokens are never written in source (KL3030) and never embedded in output.' }
    ],
    example: 'ACCOUNT\n    LOGIN "github"\nEND',
    description: 'Kelik Data login (spec 3.3). A page-level block (direct child of PAGE) declaring that data panels on this page sign in with GitHub. The generated sign-in bar asks for a GitHub token and a password at runtime; the token is stored only in the browser, encrypted with a key derived from the password. LOGIN is required and must be "github" (KL3035). Writes (DATATABLE EDITABLE TRUE, DATAFORM SUBMIT "direct") require an ACCOUNT block (KL3034).'
  },
  {
    name: "DATA",
    kind: "block",
    props: [
      { name: "GITHUB", type: "string", required: true, description: 'GitHub repository holding the table, as "owner/repo" (KL3032 otherwise). May be written on the DATA line (DATA "orders" GITHUB "owner/repo") or as a GITHUB prop line inside the block.' },
      { name: "REPO", type: "string", required: false, values: [...REPO_VISIBILITIES], description: 'Repository visibility: "private" (default) or "public". A table with PRIVATE fields in a public repository fails compilation (KL3033) \u2014 private client data never goes to a public repo, not even encrypted. A kelik.json "data" entry written by kelik db create records the real visibility and overrides this declaration.' },
      { name: "SUBMIT", type: "string", required: false, values: [...SUBMIT_MODES], description: 'Default write mode for forms bound to this table: "direct" (signed-in writes commit straight to the data file) or "pr" (submissions open a branch + Pull Request for the owner to merge; signed-out visitors get a prefilled GitHub issue link instead, since anonymous API writes are impossible). Default "direct".' }
    ],
    children: ["FIELD"],
    example: 'DATA "orders" GITHUB "owner/repo"\n    FIELD "name" TEXT PRIVATE\n    FIELD "phone" TEL PRIVATE\n    FIELD "sofa" TEXT\nEND',
    description: "A GitHub-backed data table (spec 3.3, Kelik Data). Page-level block (direct child of PAGE). The table lives in the named repository as data/<table>.json with its schema in schema.json; reads and writes go through the GitHub Contents API with SHA-checked commits and bounded conflict retry. FIELD lines declare columns; PRIVATE fields are encrypted in the browser with AES-GCM (key derived from the user's password via PBKDF2) before anything is sent \u2014 the repository only ever holds ciphertext for them, and there is no opt-out. Create the repository with kelik db create; evolve it with kelik db migrate."
  },
  {
    name: "FIELD",
    kind: "leaf",
    props: [],
    example: 'FIELD "phone" TEL PRIVATE',
    description: 'One column of a DATA table (spec 3.3). Form: FIELD "name" TYPE [PRIVATE] [REQUIRED]. TYPE is one of TEXT, EMAIL, PASSWORD, NUMBER, TEL, DATE (KL3031 otherwise). PRIVATE marks client data: values are AES-GCM-encrypted client-side before storage and the compiler refuses PRIVATE fields in public repositories (KL3033). Names are lowercase slugs (KL3037 for invalid or reserved names: id, created, updated). FIELD only belongs inside DATA.'
  },
  {
    name: "DATATABLE",
    kind: "propBlock",
    props: [
      { name: "TITLE", type: "string", required: false, description: "Heading shown above the table. Default: the table name, capitalised." },
      { name: "EDITABLE", type: "boolean", required: false, description: "TRUE shows Add / Edit / Delete controls to signed-in users (requires ACCOUNT, KL3034). Default FALSE: read-only view (private repositories still need sign-in to read)." }
    ],
    example: 'DATATABLE "orders"\n    TITLE "Orders"\n    EDITABLE TRUE\nEND',
    description: 'A live table bound to a DATA table (spec 3.3): DATATABLE "orders" renders the records from the GitHub repository, decrypting PRIVATE fields after sign-in. Offline, it shows the last synced copy with an honest "offline" banner. The table name must match a DATA block (KL3034). Dynamic rows are never part of the static mirror or proof text \u2014 the mirror carries the heading, field labels and sign-in note only.'
  },
  {
    name: "DATAFORM",
    kind: "propBlock",
    props: [
      { name: "TITLE", type: "string", required: false, description: 'Form heading. Default: "Add to <table>".' },
      { name: "SUBMIT", type: "string", required: false, values: [...SUBMIT_MODES], description: `Write mode for this form: "direct" commits the record (requires ACCOUNT, KL3034); "pr" opens a Pull Request for the owner to merge (signed-out visitors get a prefilled GitHub issue link). Default: the table's SUBMIT.` },
      { name: "BUTTON", type: "string", required: false, description: 'Submit button label. Default "Send".' }
    ],
    example: 'DATAFORM "orders"\n    TITLE "Ask about a sofa"\n    SUBMIT "pr"\n    BUTTON "Send enquiry"\nEND',
    description: "An add-record form generated from a DATA table's FIELD definitions (spec 3.3). PRIVATE fields are encrypted in the browser before submission in every mode. The table name must match a DATA block (KL3034)."
  }
];
var ERROR_CODES = [
  { code: "KL1001", meaning: "Unterminated string: missing closing quote before end of line." },
  { code: "KL1002", meaning: "Unexpected character (including digit-led runs such as 16px, which must be quoted strings)." },
  { code: "KL1003", meaning: "Invalid escape sequence in a string; the character is treated literally." },
  { code: "KL2001", meaning: "Expected token: a required token or end of line was not found." },
  { code: "KL2002", meaning: "Unclosed block: end of input reached inside an open block." },
  { code: "KL2003", meaning: "Unexpected END: an END with no matching open block." },
  { code: "KL2004", meaning: "Missing string: a leaf command (H1, P, ...) reached end of line without its quoted string." },
  { code: "KL2005", meaning: "END name mismatch: END <NAME> does not match the innermost open block." },
  { code: "KL2006", meaning: "Content outside PAGE: a file must contain exactly one PAGE block." },
  { code: "KL2007", meaning: "Duplicate PAGE block: a program may contain only one PAGE." },
  { code: "KL3001", meaning: "Unknown command or style selector in this position." },
  { code: "KL3002", meaning: "Missing required property (e.g. IMAGE without SOURCE)." },
  { code: "KL3003", meaning: "Invalid URL: scheme not in the allowlist (http:, https:, mailto:, tel:, relative), or empty URL." },
  { code: "KL3004", meaning: "Invalid ACTION: only OPEN_CONTACT and SUBMIT_FORM are allowed; SUBMIT_FORM must be inside a FORM (error); OPEN_CONTACT without a FORM falls back to an email link (warning)." },
  { code: "KL3005", meaning: "Duplicate block: a second HEAD, STYLE, BODY or SCRIPT in one page (the first wins)." },
  { code: "KL3006", meaning: "Unknown property for the enclosing block; the property is ignored (warning)." },
  { code: "KL3007", meaning: "Duplicate property; the first occurrence wins (warning)." },
  { code: "KL3008", meaning: "Invalid INPUT TYPE: allowed types are TEXT, EMAIL, PASSWORD, NUMBER, TEL and DATE." },
  { code: "KL3009", meaning: "Missing TITLE in HEAD (warning)." },
  { code: "KL3010", meaning: "ITEM outside LIST (warning); also invalid plugin property value kind or value outside its allowlist (error)." },
  { code: "KL3011", meaning: "INPUT outside FORM: inputs only submit inside a FORM (warning)." },
  { code: "KL3012", meaning: "Missing BODY block (error), or empty BODY rendering no content (warning)." },
  { code: "KL3013", meaning: "Duplicate generated element ID: two INPUT NAMEs produce the same ID." },
  { code: "KL3014", meaning: "IMAGE missing ALT text for accessibility (warning)." },
  { code: "KL3015", meaning: "Unknown plugin command: no registered plugin provides this plugin:NAME command." },
  { code: "KL3016", meaning: "Spec version mismatch: the file declares a different // kelik: X.Y version than the compiler implements (warning)." },
  { code: "KL3017", meaning: "Invalid plugin: a plugin or command shape is malformed, a command is registered twice, or a plugin check() threw." },
  { code: "KL3019", meaning: "Invalid style value: contains < > { } ; url( or expression(." },
  { code: "KL3020", meaning: "Misplaced structural command: CELL outside ROW, ROW outside TABLE, a non-ROW child of TABLE, a non-H3/LINK child of SIDEBAR, or SIDEBAR not a direct child of BODY (warning; the content still renders in a fallback form)." },
  { code: "KL3021", meaning: 'Invalid BUDGET format: expected a size such as "20KB", "1500B" or "1.5MB" (decimal units; KiB/MiB binary).' },
  { code: "KL3022", meaning: "Budget exceeded: the emitted output is larger than the page BUDGET (or the kelik.json default budget). The message reports actual bytes, budget bytes, overage and the largest contributors." },
  { code: "KL3023", meaning: "Near budget: the emitted output is within 10% of the BUDGET limit (warning; compilation still succeeds)." },
  { code: "KL3024", meaning: 'Invalid HEAD TARGET: the value must be "html" or "canvas" (spec 2.0; the CLI --target flag overrides TARGET, and with neither the target is "html").' },
  { code: "KL3025", meaning: "Layout structure (spec 3.0): COLUMNS with fewer than 2 or more than 4 column children or a non-DIV/SECTION child; CAROUSEL with a non-SLIDE child or no slides; SLIDE outside CAROUSEL; STICKY outside HEADER (warning; the content still renders in a fallback form)." },
  { code: "KL3026", meaning: "Invalid size value (spec 3.0): IMAGE RADIUS/WIDTH/HEIGHT, page-level STYLE WIDTH (a px value between 480px and 1600px), LETTERSPACING or MARGINTOP/MARGINBOTTOM is malformed or out of range (error, with a fix)." },
  { code: "KL3027", meaning: "BACKGROUNDIMAGE without BGALT (spec 3.0): a hero background image needs an accessible description (warning)." },
  { code: "KL3028", meaning: "Invalid heading ACCENT (spec 3.1): the segment does not occur in the heading TEXT (segments must occur in order and must not overlap), the segment is empty, or the colour is not a valid CSS colour (error, with a fix)." },
  { code: "KL3029", meaning: "Misplaced CALLBAR content (spec 3.1): CALLBAR holds LINK/BUTTON actions only (2-4 of them) and belongs as a direct child of BODY (warning; other children still render in a fallback form)." },
  { code: "KL3030", meaning: "Secret in source (spec 3.3): a GitHub-token-shaped string (ghp_/github_pat_/\u2026) or a TOKEN property appears in the source. Tokens are entered at runtime and never written in source or embedded in output (error; remove the secret and rotate it if it was real)." },
  { code: "KL3031", meaning: "Invalid DATA schema (spec 3.3): table name is not a lowercase slug, a table has no FIELD lines, a FIELD type is not one of TEXT/EMAIL/PASSWORD/NUMBER/TEL/DATE, a field name repeats, two DATA blocks share a table name, or FIELD appears outside DATA (error)." },
  { code: "KL3032", meaning: 'Invalid DATA repository reference (spec 3.3): GITHUB is missing or is not "owner/repo", or REPO is not "private"/"public" (error).' },
  { code: "KL3033", meaning: "PRIVATE fields in a public repository (spec 3.3): a DATA table with PRIVATE fields targets a public GitHub repository. Private client data never goes to a public repo, not even encrypted \u2014 make the repository private (error)." },
  { code: "KL3034", meaning: 'Data binding problem (spec 3.3): DATATABLE/DATAFORM names a table with no DATA block, a write view (EDITABLE TRUE or SUBMIT "direct") has no ACCOUNT block, or a DATA table is never displayed (error for bindings/writes, warning for an unused table).' },
  { code: "KL3035", meaning: 'Invalid ACCOUNT block (spec 3.3): LOGIN is missing or is not "github", a second ACCOUNT block appears, or ACCOUNT declares login on a page with no DATA table (error; warning when unused).' },
  { code: "KL3036", meaning: 'Invalid SUBMIT mode (spec 3.3): expected "direct" or "pr" (error, with a fix).' },
  { code: "KL3037", meaning: "Invalid FIELD name (spec 3.3): field names are lowercase slugs (a-z, 0-9, _) and must not be the reserved record keys id, created or updated (error)." },
  { code: "KL4001", meaning: "Project file problem: kelik.json cannot be read or is not valid JSON." },
  { code: "KL4002", meaning: "Invalid project field value in kelik.json." }
];
function pluginCommandName(name) {
  return /^plugin:/i.test(name) ? `plugin:${name.slice("plugin:".length)}` : `plugin:${name}`;
}
function buildGrammarJson(registry) {
  const commands = COMMANDS.map((cmd) => ({
    ...cmd,
    props: cmd.props.map((p) => ({ ...p })),
    ...cmd.children ? { children: [...cmd.children] } : {}
  }));
  const pluginByCommand = /* @__PURE__ */ new Map();
  for (const plugin of registry?.plugins ?? []) {
    for (const cmd of plugin.commands) {
      pluginByCommand.set(cmd.name.replace(/^plugin:/i, "").toUpperCase(), plugin.name);
    }
  }
  for (const pluginCmd of registry?.list?.() ?? []) {
    const name = pluginCommandName(pluginCmd.name);
    const kind = pluginCmd.kind === "leaf" ? "leaf" : pluginCmd.kind === "container" ? "container" : "propBlock";
    const children = pluginCmd.children ?? (kind === "container" ? [...BODY_COMMANDS] : void 0);
    commands.push({
      name,
      kind,
      props: (pluginCmd.props ?? []).map((p) => ({ ...p })),
      ...children ? { children: [...children] } : {},
      example: pluginCmd.example ?? `${name}
END`,
      ...pluginCmd.description ? { description: pluginCmd.description } : {},
      plugin: pluginCmd.plugin ?? pluginByCommand.get(name.slice("plugin:".length).toUpperCase()) ?? "plugin"
    });
  }
  return {
    specVersion: SPEC_VERSION,
    language: "Kelik",
    commands,
    styleProps: STYLE_PROPS.map((p) => ({ ...p })),
    headProps: HEAD_PROPS.map((p) => ({ ...p })),
    actions: [...ACTIONS],
    inputTypes: [...INPUT_TYPES],
    fieldTypes: [...FIELD_TYPES],
    submitModes: [...SUBMIT_MODES],
    repoVisibilities: [...REPO_VISIBILITIES],
    loginModes: [...LOGIN_MODES],
    buttonVariants: [...BUTTON_VARIANTS],
    shadowPresets: [...SHADOW_PRESETS],
    textTransforms: [...TEXT_TRANSFORMS],
    imagePositions: [...IMAGE_POSITIONS],
    targets: [...TARGETS],
    defaultTarget: DEFAULT_TARGET,
    errorCodes: ERROR_CODES.map((e) => ({ ...e }))
  };
}
var GRAMMAR = buildGrammarJson();

// dist/proof.js
var encoder = new TextEncoder();

// dist/data/schema.js
function tableSchemaObject(table) {
  return {
    fields: table.fields.map((f) => ({
      name: f.name,
      type: f.type,
      private: f.private,
      required: f.required
    })),
    submit: table.submit,
    visibility: table.visibility
  };
}
function schemaFileJson(tables) {
  const sorted = [...tables].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const obj = { kelikData: 1, tables: {} };
  const tablesObj = obj.tables;
  for (const table of sorted)
    tablesObj[table.name] = tableSchemaObject(table);
  return `${JSON.stringify(obj, null, 2)}
`;
}
function emptyTableFile(table) {
  return { kelikData: 1, table: table.name, records: [] };
}
function tableFileJson(file) {
  return `${JSON.stringify(file, null, 2)}
`;
}
function parseTableFile(text, tableName) {
  try {
    const parsed = JSON.parse(text);
    const records = Array.isArray(parsed.records) ? parsed.records.filter((r) => typeof r === "object" && r !== null && typeof r.id === "string" && typeof r.fields === "object" && r.fields !== null) : [];
    return {
      kelikData: 1,
      table: typeof parsed.table === "string" ? parsed.table : tableName,
      records: records.map((r) => ({
        id: r.id,
        created: typeof r.created === "string" ? r.created : "",
        updated: typeof r.updated === "string" ? r.updated : "",
        fields: r.fields
      }))
    };
  } catch {
    return { kelikData: 1, table: tableName, records: [] };
  }
}

// dist/data/github.js
var GitHubError = class extends Error {
  status;
  constructor(status, message) {
    super(message);
    this.status = status;
  }
};
function encodeBase64Utf8(text) {
  return Buffer.from(text, "utf8").toString("base64");
}
function decodeBase64Utf8(text) {
  return Buffer.from(text.replace(/\s/g, ""), "base64").toString("utf8");
}
var GitHubClient = class {
  token;
  apiBase;
  fetchFn;
  constructor(options = {}) {
    this.token = options.token;
    this.apiBase = (options.apiBase ?? "https://api.github.com").replace(/\/+$/, "");
    this.fetchFn = options.fetchFn ?? fetch;
  }
  async request(method, path, body) {
    const headers = {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28"
    };
    if (this.token)
      headers.Authorization = `Bearer ${this.token}`;
    if (body !== void 0)
      headers["Content-Type"] = "application/json";
    const res = await this.fetchFn(`${this.apiBase}${path}`, {
      method,
      headers,
      body: body === void 0 ? void 0 : JSON.stringify(body)
    });
    if (res.status === 404)
      throw new GitHubError(404, `Not found: ${method} ${path}`);
    if (!res.ok) {
      let detail = "";
      try {
        const data = await res.json();
        detail = data.message ?? "";
      } catch {
      }
      throw new GitHubError(res.status, `GitHub API ${method} ${path} failed (${res.status})${detail ? `: ${detail}` : ""}`);
    }
    return await res.json();
  }
  async getAuthenticatedUser() {
    return this.request("GET", "/user");
  }
  async getRepo(owner, repo) {
    const data = await this.request("GET", `/repos/${owner}/${repo}`);
    return { fullName: data.full_name, private: data.private, defaultBranch: data.default_branch };
  }
  async createRepo(name, opts) {
    const data = await this.request("POST", "/user/repos", {
      name,
      private: opts.private,
      auto_init: true,
      description: opts.description ?? "Kelik Data database (GitHub-as-Database)"
    });
    return { fullName: data.full_name, private: data.private, defaultBranch: data.default_branch };
  }
  /** Read a file; null when it does not exist yet. */
  async getFile(owner, repo, path, ref) {
    try {
      const data = await this.request("GET", `/repos/${owner}/${repo}/contents/${path}${ref ? `?ref=${encodeURIComponent(ref)}` : ""}`);
      return { text: decodeBase64Utf8(data.content), sha: data.sha };
    } catch (err) {
      if (err instanceof GitHubError && err.status === 404)
        return null;
      throw err;
    }
  }
  async putFile(owner, repo, path, text, message, opts = {}) {
    const data = await this.request("PUT", `/repos/${owner}/${repo}/contents/${path}`, {
      message,
      content: encodeBase64Utf8(text),
      ...opts.sha ? { sha: opts.sha } : {},
      ...opts.branch ? { branch: opts.branch } : {}
    });
    return { sha: data.content.sha };
  }
  async getBranchSha(owner, repo, branch) {
    const data = await this.request("GET", `/repos/${owner}/${repo}/git/ref/heads/${branch}`);
    return data.object.sha;
  }
  async createBranch(owner, repo, branch, fromSha) {
    await this.request("POST", `/repos/${owner}/${repo}/git/refs`, {
      ref: `refs/heads/${branch}`,
      sha: fromSha
    });
  }
  async createPullRequest(owner, repo, opts) {
    const data = await this.request("POST", `/repos/${owner}/${repo}/pulls`, { title: opts.title, body: opts.body, head: opts.head, base: opts.base });
    return { number: data.number, htmlUrl: data.html_url };
  }
  /**
   * Best-effort branch protection: require a Pull Request for
   * changes on the default branch, but let the owner merge their
   * own PRs (no required approvals, admins not enforced) so the
   * moderation flow stays one click. Failures are reported, never
   * fatal — protection is unavailable on some plans/repos.
   */
  async protectBranch(owner, repo, branch) {
    try {
      await this.request("PUT", `/repos/${owner}/${repo}/branches/${branch}/protection`, {
        required_status_checks: null,
        enforce_admins: false,
        required_pull_request_reviews: { required_approving_review_count: 0 },
        restrictions: null
      });
      return { ok: true, detail: `branch protection set on ${branch} (Pull Request required, owner may merge)` };
    } catch (err) {
      return {
        ok: false,
        detail: `branch protection not set (${err instanceof Error ? err.message : String(err)}) \u2014 set it in GitHub Settings \u2192 Branches if you want PR-only changes`
      };
    }
  }
};

// ../kelik-demo-orders/e2e.ts
var DEMO_DIR = new URL(".", import.meta.url).pathname;
var SHOTS = `${DEMO_DIR}screenshots`;
mkdirSync(SHOTS, { recursive: true });
var TABLE = {
  name: "orders",
  repo: "GitZayn/kelik-demo-orders",
  visibility: "private",
  submit: "pr",
  fields: [
    { name: "name", type: "TEXT", private: true, required: true },
    { name: "phone", type: "TEL", private: true, required: false },
    { name: "item", type: "TEXT", private: false, required: true },
    { name: "status", type: "TEXT", private: false, required: false }
  ]
};
function assert(condition, message) {
  if (!condition) throw new Error(`ASSERT FAILED: ${message}`);
  console.log(`  ok: ${message}`);
}
var mock = await startMockGitHub();
console.log(`mock GitHub: ${mock.base}`);
var client = new GitHubClient({ token: "test-token", apiBase: mock.base });
await client.createRepo("kelik-demo-orders", { private: true });
await client.putFile("GitZayn", "kelik-demo-orders", "schema.json", schemaFileJson([TABLE]), "Kelik Data schema");
await client.putFile("GitZayn", "kelik-demo-orders", "data/orders.json", tableFileJson(emptyTableFile(TABLE)), "Kelik Data table orders");
console.log("seeded private repo GitZayn/kelik-demo-orders");
var pages = {
  "/": readFileSync(`${DEMO_DIR}index.html`, "utf8"),
  "/canvas.html": readFileSync(`${DEMO_DIR}canvas.html`, "utf8")
};
var inject = (html) => html.replace("</head>", `<script>window.KELIK_DATA_API="${mock.base}"</script></head>`);
var server = createServer2((req, res) => {
  const html = pages[req.url ?? "/"];
  if (html === void 0) {
    res.writeHead(404);
    res.end("not found");
    return;
  }
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(inject(html));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
var appBase = `http://127.0.0.1:${server.address().port}`;
console.log(`demo app: ${appBase}`);
var browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--no-sandbox"]
});
var page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
page.on("pageerror", (err) => console.log(`  [pageerror] ${err.message}`));
try {
  console.log("1. signed-out view");
  await page.goto(appBase, { waitUntil: "networkidle" });
  await page.evaluate(() => window.KelikData.ready);
  await page.screenshot({ path: `${SHOTS}/01-signed-out.png`, fullPage: true });
  const signedOutText = await page.textContent("body");
  assert(signedOutText.includes("Sign in to view these records"), "private table asks for sign-in");
  console.log("2. owner sign-in + direct add (ciphertext at rest)");
  await page.evaluate(() => window.KelikData.unlock("demo-password", "test-token"));
  await page.evaluate(
    () => window.KelikData.addRecord("orders", {
      name: "Aisha Khan",
      phone: "+44 7700 900123",
      item: "3-seater sofa",
      status: "New"
    })
  );
  const repoFile1 = await client.getFile("GitZayn", "kelik-demo-orders", "data/orders.json");
  assert(!repoFile1.text.includes("Aisha Khan"), "customer name is NOT plaintext in the repo");
  assert(!repoFile1.text.includes("900123"), "phone number is NOT plaintext in the repo");
  assert(repoFile1.text.includes('"k": "aes-gcm"'), "PRIVATE fields stored as AES-GCM ciphertext");
  assert(repoFile1.text.includes("3-seater sofa"), "non-private field stored as plain JSON");
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/02-owner-table.png`, fullPage: true });
  const tableText = await page.textContent('[data-kelik-view="table"]');
  assert(tableText.includes("Aisha Khan"), "owner sees the decrypted name in the table");
  console.log("3. customer PR-mode submission");
  const pr = await page.evaluate(
    () => window.KelikData.submitForm("orders", {
      name: "Bilal Ahmed",
      phone: "+44 7700 900456",
      item: "Dining table",
      status: "New"
    })
  );
  assert(pr.number === 1, "Pull Request #1 created");
  const repo = mock.repos.get("GitZayn/kelik-demo-orders");
  assert(repo.pulls[0].head === `kelik-submit/orders-${repo.pulls[0].head.split("-").slice(-1)[0]}` || repo.pulls[0].head.startsWith("kelik-submit/orders-"), "PR branch follows kelik-submit/<table>-<id>");
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/03-pr-submitted.png`, fullPage: true });
  const mainBefore = parseTableFile(
    (await client.getFile("GitZayn", "kelik-demo-orders", "data/orders.json")).text,
    "orders"
  );
  assert(mainBefore.records.length === 1, "main still has 1 record before merge (moderation)");
  console.log("4. merge + seal on next sign-in");
  const mergeRes = await fetch(`${mock.base}/repos/GitZayn/kelik-demo-orders/pulls/1/merge`, {
    method: "PUT",
    headers: { Authorization: "Bearer test-token" }
  });
  assert(mergeRes.ok, "PR merged");
  await page.evaluate(() => window.KelikData.unlock("demo-password", "test-token"));
  const records = await page.evaluate(() => window.KelikData.getRecords("orders"));
  assert(records.length === 2, "both records visible after merge");
  assert(records.some((r) => r.fields.name === "Bilal Ahmed"), "merged record decrypts for the owner");
  const repoFile2 = await client.getFile("GitZayn", "kelik-demo-orders", "data/orders.json");
  assert(!repoFile2.text.includes("Bilal Ahmed"), "merged PRIVATE fields were sealed (ciphertext) on sign-in");
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/04-after-merge.png`, fullPage: true });
  console.log("5. mobile viewport");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/05-mobile.png`, fullPage: true });
  console.log("6. canvas target");
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.goto(`${appBase}/canvas.html`, { waitUntil: "networkidle" });
  await page.evaluate(() => window.KelikData.ready);
  await page.evaluate(() => window.KelikData.unlock("demo-password", "test-token"));
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/06-canvas.png` });
  const canvasText = await page.textContent('[data-kelik-view="table"]');
  assert(canvasText.includes("Aisha Khan"), "canvas panel shows decrypted records");
  console.log("\nE2E PASS");
  console.log(JSON.stringify({
    repo: "GitZayn/kelik-demo-orders",
    records: records.map((r) => ({ id: r.id, item: r.fields.item, nameDecrypted: r.fields.name })),
    pr: { number: pr.number, branch: pr.branch },
    ciphertextAtRest: true
  }, null, 2));
} finally {
  await browser.close();
  server.close();
  await mock.close();
}
