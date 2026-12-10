/**
 * Voice authoring (spec 2.3, §13.3): a deterministic, rule-based
 * parser that turns spoken-style command transcripts into Kelik
 * source. No LLM, no network, no randomness — the same transcript
 * always produces byte-identical source, exactly like the compiler
 * itself.
 *
 * Speech-to-text is out of scope: this module consumes TEXT (a
 * transcript). In Kelik Studio the browser's Web Speech API
 * (SpeechRecognition) produces the transcript and feeds it here
 * (docs/VOICE.md defines that contract); on the CLI,
 * `kelik voice --transcript <file|->` reads a transcript file or
 * stdin. Free-form intent ("make a website for my bakery…") is the
 * AI-agent path (grammar.json + AGENTS.md), not this parser — the
 * parser understands commands, not descriptions.
 *
 * Transcript format: UTF-8 text, one command per line OR
 * sentence-separated ("Add a heading Welcome. Add a paragraph …").
 * Matching is case-insensitive and punctuation-tolerant; payload
 * text keeps its spoken case. Unknown lines never abort the run:
 * the understood commands still generate source, and every skipped
 * line is reported with a reason and the closest understood command.
 */

import { compile } from "./compiler.js";
import {
  error,
  hasErrors,
  warning,
  type Diagnostic,
} from "./diagnostics.js";
import { kelikLiteral } from "./edit.js";
import { parseBudget } from "./proof.js";

/* ------------------------------------------------------------------ */
/* Public types                                                        */
/* ------------------------------------------------------------------ */

/** One transcript line the parser could not turn into Kelik. */
export interface VoiceSkipped {
  /** 1-based line number in the transcript. */
  line: number;
  /** The line's text (trimmed), for display. */
  text: string;
  /** Why it was skipped, in plain English. */
  reason: string;
  /** Closest understood command example, when one is near. */
  suggestion?: string;
}

export interface VoiceOptions {
  /** Page title used when the transcript never creates a page. */
  defaultTitle?: string;
  /**
   * Run the compiler's check on the generated source and merge its
   * diagnostics in (default true). Generated source is built only
   * from understood commands, so a check error here is a parser bug
   * — it is still reported, never hidden.
   */
  check?: boolean;
}

export interface VoiceResult {
  /** Generated Kelik source (always a complete, checkable page). */
  source: string;
  /**
   * Voice diagnostics (KV#### codes, spans point at transcript
   * lines) followed by any diagnostics from checking the generated
   * source (KL#### codes, spans point at the generated source).
   */
  diagnostics: Diagnostic[];
  /** Lines that were not understood, with reasons. */
  skipped: VoiceSkipped[];
  /** True when every line was understood and the source checks clean. */
  ok: boolean;
  /** True when some lines were skipped but source was generated. */
  partial: boolean;
  /** How many transcript commands were understood. */
  commands: number;
  /** The page title in the generated source. */
  title: string;
}

/* ------------------------------------------------------------------ */
/* Colours                                                             */
/* ------------------------------------------------------------------ */

/**
 * Spoken colour names → hex. Values are the standard CSS colour
 * keywords (so "green" is CSS green #008000, not lime), plus two
 * documented extras: "kelik green" #04AA6D (the Kelik brand green)
 * and "cream" #FFFDD0. A literal hex ("#04AA6D", or "hash 04AA6D")
 * is accepted as-is. docs/VOICE.md carries the same table.
 */
export const VOICE_COLOURS: Record<string, string> = {
  red: "#FF0000",
  green: "#008000",
  blue: "#0000FF",
  black: "#000000",
  white: "#FFFFFF",
  yellow: "#FFFF00",
  orange: "#FFA500",
  purple: "#800080",
  pink: "#FFC0CB",
  gray: "#808080",
  grey: "#808080",
  brown: "#A52A2A",
  navy: "#000080",
  gold: "#FFD700",
  silver: "#C0C0C0",
  teal: "#008080",
  maroon: "#800000",
  lime: "#00FF00",
  "kelik green": "#04AA6D",
  "dark green": "#006400",
  "light blue": "#ADD8E6",
  "dark blue": "#00008B",
  cream: "#FFFDD0",
};

/** Resolve a spoken colour (name or hex) to a hex string, or null. */
export function resolveColour(raw: string): string | null {
  const text = raw.trim().toLowerCase().replace(/\s+/g, " ");
  const hex = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/.exec(text.replace(/^hash\s+/, ""));
  if (text.startsWith("#") || text.startsWith("hash ")) {
    if (hex === null) return null;
    const digits = hex[1] as string;
    const full =
      digits.length === 3
        ? digits.split("").map((c) => c + c).join("")
        : digits;
    return `#${full.toUpperCase()}`;
  }
  return VOICE_COLOURS[text] ?? null;
}

/** Pick readable text colour on a background (WCAG luminance). */
function textOn(background: string): string {
  const r = parseInt(background.slice(1, 3), 16) / 255;
  const g = parseInt(background.slice(3, 5), 16) / 255;
  const b = parseInt(background.slice(5, 7), 16) / 255;
  const lin = (c: number): number =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  const luminance = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return luminance > 0.35 ? "#172B4D" : "#FFFFFF";
}

/* ------------------------------------------------------------------ */
/* Numbers (budget amounts)                                            */
/* ------------------------------------------------------------------ */

const ENGLISH_ONES: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19,
};
const ENGLISH_TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90,
};
/** Zarvik number words (Language Guide v1.0, §9 Numbers). */
const ZARVIK_NUMBERS: Record<string, number> = {
  un: 1, du: 2, tri: 3, kar: 4, pen: 5, sik: 6, sev: 7, ok: 8,
  nav: 9, dek: 10,
};

/** Parse a spoken amount: digits, English words, or Zarvik words. */
function parseAmount(raw: string): number | null {
  const text = raw.trim().toLowerCase().replace(/-/g, " ");
  if (/^\d+(?:\.\d+)?$/.test(text)) return Number(text);
  const zarvik = /^dek\s+(un|du|tri|kar|pen|sik|sev|ok|nav)$/.exec(text);
  if (zarvik) return 10 + (ZARVIK_NUMBERS[zarvik[1] as string] as number);
  if (ZARVIK_NUMBERS[text] !== undefined) return ZARVIK_NUMBERS[text] as number;
  const parts = text.split(/\s+/).filter((p) => p !== "and");
  if (parts.length === 1 && ENGLISH_ONES[parts[0] as string] !== undefined) {
    return ENGLISH_ONES[parts[0] as string] as number;
  }
  if (parts.length === 1 && ENGLISH_TENS[parts[0] as string] !== undefined) {
    return ENGLISH_TENS[parts[0] as string] as number;
  }
  if (
    parts.length === 2 &&
    ENGLISH_TENS[parts[0] as string] !== undefined &&
    ENGLISH_ONES[parts[1] as string] !== undefined &&
    (ENGLISH_ONES[parts[1] as string] as number) < 10
  ) {
    return (ENGLISH_TENS[parts[0] as string] as number) +
      (ENGLISH_ONES[parts[1] as string] as number);
  }
  if (parts.length >= 2 && parts[parts.length - 1] === "hundred") {
    const head = ENGLISH_ONES[parts[0] as string];
    if (head !== undefined) {
      const rest = parts.length > 2 ? parseAmount(parts.slice(2).join(" ")) : 0;
      if (rest !== null) return head * 100 + rest;
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Transcript splitting                                                */
/* ------------------------------------------------------------------ */

interface TranscriptCommand {
  /** 1-based line number the command came from. */
  line: number;
  /** Command text, trailing sentence punctuation stripped. */
  text: string;
}

/**
 * Split a transcript into commands: one per line, and within a line
 * one per sentence. Sentence splits happen on ". "/"! "/"? " before
 * a letter, so URLs ("example.com/menu.") and decimals ("1.5 MB")
 * survive. Blank lines and `//` comment lines are ignored.
 */
export function splitTranscript(transcript: string): TranscriptCommand[] {
  const commands: TranscriptCommand[] = [];
  const lines = transcript.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (line === "" || line.startsWith("//")) return;
    const sentences = line.split(/(?<=[.!?])\s+(?=[A-Za-z])/);
    for (const sentence of sentences) {
      const text = sentence.trim().replace(/[.!?;]+$/, "").trim();
      if (text !== "") commands.push({ line: index + 1, text });
    }
  });
  return commands;
}

/* ------------------------------------------------------------------ */
/* Command catalogue (for suggestions and --help)                      */
/* ------------------------------------------------------------------ */

/** Every understood command shape, as a spoken example. */
export const VOICE_COMMANDS: { example: string; does: string }[] = [
  { example: "create a page called My Bakery", does: "starts the page and sets its title" },
  { example: "set the description to Fresh bread daily", does: "sets the search-engine description" },
  { example: "add a heading Welcome", does: "adds a heading (H1 first, then H2; \"big\" = H1, \"small\" = H3)" },
  { example: "add a paragraph We bake every morning", does: "adds a paragraph" },
  { example: "add a button Order Now", does: "adds a button (\"dark button\" for the dark style)" },
  { example: "add a link to example.com called Visit us", does: "adds a link" },
  { example: "add a list item Sourdough", does: "adds a list item (consecutive items form one list)" },
  { example: "add a list with items Bread, Cakes and Pies", does: "adds a whole list at once" },
  { example: "add an image /shop.jpg described as Our shop front", does: "adds an image (alt text required)" },
  { example: "add a contact form", does: "adds a form with name, email and message fields" },
  { example: "add a form field Phone Number", does: "adds a field to the current form" },
  { example: "add an email field", does: "adds an email field to the current form" },
  { example: "add a section called Our Menu", does: "starts a section with a heading" },
  { example: "add a table with columns Item and Price", does: "starts a table" },
  { example: "add a row Sourdough, 4 pounds", does: "adds a row to the current table" },
  { example: "make the heading green", does: "colours the headings" },
  { example: "make buttons blue", does: "colours the buttons" },
  { example: "set the background to cream", does: "sets the page background" },
  { example: "use the canvas", does: "renders the page on the canvas target" },
  { example: "set a budget of 20 KB", does: "caps the page weight (BUDGET)" },
  { example: "keli page My Bakery", does: "Zarvik alias: create a page (keli = create verb; guide §6)" },
];

/** Token-set similarity (Jaccard) between two phrases. */
function similarity(a: string, b: string): number {
  const tokens = (s: string): Set<string> =>
    new Set(s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean));
  const left = tokens(a);
  const right = tokens(b);
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared += 1;
  return shared / (left.size + right.size - shared);
}

/** The closest understood command example for an unknown phrase. */
export function closestCommand(text: string): string | null {
  let best: string | null = null;
  let bestScore = 0;
  for (const command of VOICE_COMMANDS) {
    const score = similarity(text, command.example);
    if (score > bestScore) {
      bestScore = score;
      best = command.example;
    }
  }
  return bestScore >= 0.12 ? best : null;
}

/* ------------------------------------------------------------------ */
/* Page builder state                                                  */
/* ------------------------------------------------------------------ */

type BodyNode =
  | { kind: "leaf"; tag: string; text: string }
  | { kind: "button"; text: string; dark: boolean; submit: boolean }
  | { kind: "link"; text: string; url: string }
  | { kind: "image"; source: string; alt: string }
  | { kind: "list"; items: string[] }
  | { kind: "table"; rows: string[][] }
  | { kind: "section"; heading: string; children: BodyNode[] }
  | { kind: "form"; title: string; fields: FormField[]; submitLabel: string | null };

interface FormField {
  name: string;
  type: string;
  required: boolean;
}

interface BuilderState {
  title: string;
  pageCreated: boolean;
  description: string | null;
  target: string | null;
  budget: string | null;
  body: BodyNode[];
  currentSection: Extract<BodyNode, { kind: "section" }> | null;
  currentList: Extract<BodyNode, { kind: "list" }> | null;
  currentTable: Extract<BodyNode, { kind: "table" }> | null;
  currentForm: Extract<BodyNode, { kind: "form" }> | null;
  headingSeen: boolean;
  styleProps: Map<string, string>;
  styleRules: Map<string, Map<string, string>>;
  usedInputNames: Set<string>;
}

function newState(defaultTitle: string): BuilderState {
  return {
    title: defaultTitle,
    pageCreated: false,
    description: null,
    target: null,
    budget: null,
    body: [],
    currentSection: null,
    currentList: null,
    currentTable: null,
    currentForm: null,
    headingSeen: false,
    styleProps: new Map(),
    styleRules: new Map(),
    usedInputNames: new Set(),
  };
}

/** Append a node at the current position (section or top level). */
function appendNode(state: BuilderState, node: BodyNode): void {
  if (state.currentSection) state.currentSection.children.push(node);
  else state.body.push(node);
}

/** Close list/table/form grouping when a different command arrives. */
function closeGroups(state: BuilderState, keep?: "list" | "table" | "form"): void {
  if (keep !== "list") state.currentList = null;
  if (keep !== "table") state.currentTable = null;
  if (keep !== "form") state.currentForm = null;
}

function setStyleRule(state: BuilderState, selector: string, prop: string, value: string): void {
  let rule = state.styleRules.get(selector);
  if (!rule) {
    rule = new Map();
    state.styleRules.set(selector, rule);
  }
  rule.set(prop, value);
}

/** Unique INPUT NAME per page (duplicate names are KL3013 errors). */
function uniqueFieldName(state: BuilderState, name: string): string {
  let candidate = name;
  let counter = 2;
  while (state.usedInputNames.has(candidate.toLowerCase())) {
    candidate = `${name} ${counter}`;
    counter += 1;
  }
  state.usedInputNames.add(candidate.toLowerCase());
  return candidate;
}

/* ------------------------------------------------------------------ */
/* Payload helpers                                                     */
/* ------------------------------------------------------------------ */

/** Clean a spoken payload: strip quotes and filler lead-ins. */
function cleanPayload(raw: string): string {
  let text = raw.trim();
  text = text.replace(/^(?:saying|that says|called|named|titled)\s+/i, "");
  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith("'") && text.endsWith("'"))
  ) {
    text = text.slice(1, -1).trim();
  }
  return text.replace(/[.!?;]+$/, "").trim();
}

/**
 * Normalise a spoken URL: "example dot com slash menu" →
 * "example.com/menu"; bare domains gain https://. Returns null for
 * anything outside the Kelik URL allowlist (http:, https:, mailto:,
 * tel:, relative) so voice can never emit a KL3003 page.
 */
export function normalizeUrl(raw: string): string | null {
  let url = raw.trim().replace(/[.!?;]+$/, "").trim();
  url = url
    .replace(/\s+dot\s+/gi, ".")
    .replace(/\s+slash\s+/gi, "/")
    .replace(/\s+at\s+/gi, "@");
  url = url.replace(/\s+/g, "");
  if (url === "") return null;
  if (/^(https?|mailto|tel):/i.test(url)) return url;
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return null; // javascript: etc.
  if (url.startsWith("/") || url.startsWith("#") || url.startsWith("./") || url.startsWith("../")) {
    return url;
  }
  if (/^[^\s.]+\.[a-z]{2,}(\/\S*)?$/i.test(url)) return `https://${url}`;
  if (/^[\w./-]+$/.test(url)) return url; // relative path like images/shop.jpg
  return null;
}

/** Split "Bread, Cakes and Pies" into items. */
function splitItems(raw: string): string[] {
  return raw
    .split(/\s*,\s*|\s+and\s+/i)
    .map((item) => cleanPayload(item))
    .filter((item) => item !== "");
}

/** Infer an INPUT TYPE from a spoken field label. */
function fieldTypeFor(label: string): string {
  const text = label.toLowerCase();
  if (/\bemail\b/.test(text)) return "EMAIL";
  if (/\b(password|passcode)\b/.test(text)) return "PASSWORD";
  if (/\b(phone|telephone|mobile|tel)\b/.test(text)) return "TEL";
  if (/\b(date|birthday|birth)\b/.test(text)) return "DATE";
  if (/\b(age|number|quantity|how many|count|amount)\b/.test(text)) return "NUMBER";
  return "TEXT";
}

/* ------------------------------------------------------------------ */
/* The command parser                                                  */
/* ------------------------------------------------------------------ */

interface ParseOutcome {
  understood: boolean;
  reason?: string;
}

const FAIL = (reason: string): ParseOutcome => ({ understood: false, reason });
const OK: ParseOutcome = { understood: true };

/** Strip spoken filler from the front of a command. */
function stripFiller(text: string): string {
  return text
    .replace(/^(?:please|can you|could you|now|then|next|okay|ok)\s+/i, "")
    .replace(/^miri\s+/i, "") // Zarvik miri = to speak (guide §6): a spoken-command introducer
    .trim();
}

function parseCommand(state: BuilderState, rawText: string): ParseOutcome {
  const text = stripFiller(rawText);
  const lower = text.toLowerCase();
  let match: RegExpExecArray | null;

  /* --- page creation (English + Zarvik keli/bera/zena) --- */
  match =
    /^(?:create|make|build|start|keli)(?:\s+a)?\s+(?:page|website|site|bera)(?:\s+(?:called|named|titled|zena))?\s+(.+)$/i.exec(text) ??
    // Bare "keli <Title>" creates a page — unless the next word is a
    // command noun ("keli heading …" is a heading, handled below).
    /^keli\s+(?!(?:heading|button|section|list|link|image|form|paragraph|text|table|row|item)\b)(.+)$/i.exec(text);
  if (match) {
    const title = cleanPayload(match[1] as string);
    if (title === "") return FAIL("the page needs a title — say \"create a page called My Bakery\"");
    state.title = title;
    state.pageCreated = true;
    return OK;
  }
  match = /^(?:set\s+the\s+title\s+to|title\s+the\s+page)\s+(.+)$/i.exec(text);
  if (match) {
    state.title = cleanPayload(match[1] as string);
    state.pageCreated = true;
    return OK;
  }

  /* --- description --- */
  match = /^(?:set\s+the\s+description\s+to|add\s+a\s+description|description)\s+(.+)$/i.exec(text);
  if (match) {
    state.description = cleanPayload(match[1] as string);
    return OK;
  }

  /* --- target & budget --- */
  if (/^(?:use\s+(?:the\s+)?canvas|make\s+it\s+canvas|canvas\s+please)$/i.test(text)) {
    state.target = "canvas";
    return OK;
  }
  if (/^(?:use\s+(?:the\s+)?html|make\s+it\s+html)$/i.test(text)) {
    state.target = "html";
    return OK;
  }
  match =
    /^(?:set\s+(?:a\s+|the\s+)?budget\s+(?:of|to)|budget(?:\s+of)?)\s+(.+?)\s*(kilobytes?|kibibytes?|megabytes?|mebibytes?|kb|kib|mb|mib|bytes?|b)$/i.exec(text);
  if (match) {
    const amount = parseAmount(match[1] as string);
    const unitWord = (match[2] as string).toLowerCase();
    const unit = unitWord.startsWith("kibi") || unitWord === "kib"
      ? "KiB"
      : unitWord.startsWith("mebi") || unitWord === "mib"
        ? "MiB"
        : unitWord.startsWith("mega") || unitWord === "mb"
          ? "MB"
          : unitWord.startsWith("kilo") || unitWord === "kb"
            ? "KB"
            : "B";
    if (amount === null) {
      return FAIL(`could not read the budget amount in "${rawText}" — say e.g. "set a budget of 20 KB"`);
    }
    const budget = `${amount}${unit}`;
    if (parseBudget(budget) === null) {
      return FAIL(`"${budget}" is not a valid budget — say e.g. "set a budget of 20 KB"`);
    }
    state.budget = budget;
    return OK;
  }

  /* --- section --- */
  match = /^(?:add|create|start|keli)(?:\s+a)?\s+section(?:\s+(?:called|named|titled))?\s+(.+)$/i.exec(text);
  if (match) {
    const heading = cleanPayload(match[1] as string);
    if (heading === "") return FAIL("the section needs a heading — say \"add a section called Our Menu\"");
    const section: Extract<BodyNode, { kind: "section" }> = {
      kind: "section",
      heading,
      children: [],
    };
    state.body.push(section);
    state.currentSection = section;
    state.headingSeen = true;
    closeGroups(state);
    return OK;
  }
  if (/^(?:end|close|finish)\s+the\s+section$/i.test(text)) {
    state.currentSection = null;
    closeGroups(state);
    return OK;
  }

  /* --- headings --- */
  match =
    /^(?:add|create|put|insert|keli)(?:\s+an?)?\s+(big|large|small|main)?\s*heading\s*(?:level\s+(one|two|three|1|2|3))?\s*(.*)$/i.exec(text) ??
    /^(?:add|create|put|insert)(?:\s+an?)?\s+(h1|h2|h3)\s+(.+)$/i.exec(text);
  if (match) {
    let level: number;
    let payload: string;
    if (/^h[123]$/i.test(match[1] as string)) {
      level = Number((match[1] as string).slice(1));
      payload = match[2] as string;
    } else {
      const size = (match[1] ?? "").toLowerCase();
      const levelWord = (match[2] ?? "").toLowerCase();
      payload = match[3] as string;
      if (levelWord !== "") {
        level = { one: 1, two: 2, three: 3 }[levelWord] ?? Number(levelWord);
      } else if (size === "big" || size === "large" || size === "main") {
        level = 1;
      } else if (size === "small") {
        level = 3;
      } else {
        level = state.headingSeen ? 2 : 1;
      }
    }
    const heading = cleanPayload(payload);
    if (heading === "") return FAIL("the heading needs text — say \"add a heading Welcome\"");
    appendNode(state, { kind: "leaf", tag: `H${level}`, text: heading });
    state.headingSeen = true;
    closeGroups(state);
    return OK;
  }

  /* --- paragraph / text --- */
  match =
    /^(?:add|create|put|insert)(?:\s+a)?\s+(?:paragraph|text)(?:\s+saying)?\s+(.+)$/i.exec(text) ??
    /^add\s+some\s+text\s+(.+)$/i.exec(text);
  if (match) {
    const paragraph = cleanPayload(match[1] as string);
    if (paragraph === "") return FAIL("the paragraph needs text — say \"add a paragraph We bake daily\"");
    appendNode(state, { kind: "leaf", tag: "P", text: paragraph });
    closeGroups(state);
    return OK;
  }

  /* --- contact form --- */
  if (/^(?:add|create|keli)(?:\s+a)?\s+contact\s+form$/i.test(text)) {
    const form: Extract<BodyNode, { kind: "form" }> = {
      kind: "form",
      title: "Contact Form",
      fields: [
        { name: uniqueFieldName(state, "Full Name"), type: "TEXT", required: true },
        { name: uniqueFieldName(state, "Email"), type: "EMAIL", required: true },
        { name: uniqueFieldName(state, "Message"), type: "TEXT", required: true },
      ],
      submitLabel: "Send",
    };
    appendNode(state, form);
    closeGroups(state);
    return OK;
  }

  /* --- form fields --- */
  const formFieldMatch =
    /^(?:add|create)(?:\s+a)?\s+(required\s+)?form\s+field(?:\s+(?:called|named|for))?\s+(.+)$/i.exec(text);
  match =
    formFieldMatch ??
    /^(?:add|create)(?:\s+an?)?\s+(required\s+)?(email|password|phone|date|number|text)?\s*field(?:\s+(?:called|named|for))?\s*(.*)$/i.exec(text);
  if (match) {
    const requiredWord = (match[1] ?? "").toLowerCase().includes("required");
    const typeWord = formFieldMatch ? "" : (match[2] ?? "").toLowerCase();
    const labelRaw = (formFieldMatch ? (match[2] as string) : (match[3] ?? "")).trim();
    const label =
      labelRaw !== ""
        ? cleanPayload(labelRaw)
        : typeWord === "email"
          ? "Email"
          : typeWord === "phone"
            ? "Phone Number"
            : typeWord === "password"
              ? "Password"
              : typeWord === "date"
                ? "Date"
                : typeWord === "number"
                  ? "Number"
                  : "";
    if (label === "") {
      return FAIL("the field needs a label — say \"add a form field Phone Number\" or \"add an email field\"");
    }
    if (!state.currentForm) {
      const form: Extract<BodyNode, { kind: "form" }> = {
        kind: "form",
        title: "Form",
        fields: [],
        submitLabel: null,
      };
      appendNode(state, form);
      state.currentForm = form;
    }
    const type =
      typeWord === "email" ? "EMAIL"
      : typeWord === "password" ? "PASSWORD"
      : typeWord === "phone" ? "TEL"
      : typeWord === "date" ? "DATE"
      : typeWord === "number" ? "NUMBER"
      : fieldTypeFor(label);
    state.currentForm.fields.push({
      name: uniqueFieldName(state, label),
      type,
      required: requiredWord || type === "EMAIL",
    });
    closeGroups(state, "form");
    return OK;
  }

  /* --- submit button (inside the current form) --- */
  match = /^(?:add|create)(?:\s+a)?\s+submit\s+button(?:\s+(?:saying|called))?\s*(.*)$/i.exec(text);
  if (match) {
    const label = cleanPayload(match[1] as string) || "Submit";
    if (!state.currentForm) {
      return FAIL("a submit button needs a form first — say \"add a contact form\" or \"add a form field Email\"");
    }
    state.currentForm.submitLabel = label;
    closeGroups(state);
    return OK;
  }

  /* --- buttons --- */
  match = /^(?:add|create|put|insert|keli)(?:\s+a)?\s+(dark\s+)?button(?:\s+(?:saying|called|that\s+says))?\s+(.+)$/i.exec(text);
  if (match) {
    const label = cleanPayload(match[2] as string);
    if (label === "") return FAIL("the button needs a label — say \"add a button Order Now\"");
    appendNode(state, {
      kind: "button",
      text: label,
      dark: (match[1] ?? "").toLowerCase().includes("dark"),
      submit: false,
    });
    closeGroups(state);
    return OK;
  }

  /* --- links (English + Zarvik lumi = to go) --- */
  match =
    /^(?:add|create)(?:\s+a)?\s+link\s+to\s+(\S+(?:\s+(?:dot|slash)\s+\S+)*)\s+called\s+(.+)$/i.exec(text) ??
    /^lumi\s+(?:to\s+)?(\S+(?:\s+(?:dot|slash)\s+\S+)*)(?:\s+called\s+(.+))?$/i.exec(text) ??
    /^(?:add|create)(?:\s+a)?\s+link\s+(.+?)\s+to\s+(\S+(?:\s+(?:dot|slash)\s+\S+)*)$/i.exec(text) ??
    /^(?:add|create)(?:\s+a)?\s+link\s+to\s+(\S+(?:\s+(?:dot|slash)\s+\S+)*)$/i.exec(text);
  if (match) {
    const groups = match.slice(1).filter((g) => g !== undefined) as string[];
    let urlRaw: string;
    let label: string;
    if (/^lumi/i.test(text)) {
      urlRaw = groups[0] as string;
      label = groups[1] ? cleanPayload(groups[1]) : "";
    } else if (/link\s+to\s/i.test(text) && groups.length === 2 && /called/i.test(text)) {
      urlRaw = groups[0] as string;
      label = cleanPayload(groups[1] as string);
    } else if (groups.length === 2) {
      label = cleanPayload(groups[0] as string);
      urlRaw = groups[1] as string;
    } else {
      urlRaw = groups[0] as string;
      label = "";
    }
    const url = normalizeUrl(urlRaw);
    if (url === null) {
      return FAIL(`"${urlRaw}" is not a usable link address — Kelik allows http:, https:, mailto:, tel: and relative links`);
    }
    appendNode(state, { kind: "link", text: label || url, url });
    closeGroups(state);
    return OK;
  }

  /* --- lists --- */
  match = /^(?:add|create|keli)(?:\s+a)?\s+list\s+with\s+items?\s+(.+)$/i.exec(text);
  if (match) {
    const items = splitItems(match[1] as string);
    if (items.length === 0) return FAIL("the list needs items — say \"add a list with items Bread, Cakes and Pies\"");
    const list: Extract<BodyNode, { kind: "list" }> = { kind: "list", items };
    appendNode(state, list);
    state.currentList = list;
    closeGroups(state, "list");
    return OK;
  }
  match = /^(?:add|create)(?:\s+an?)?\s+(?:list\s+)?item\s+(.+)$/i.exec(text);
  if (match) {
    const item = cleanPayload(match[1] as string);
    if (item === "") return FAIL("the list item needs text — say \"add a list item Sourdough\"");
    if (!state.currentList) {
      const list: Extract<BodyNode, { kind: "list" }> = { kind: "list", items: [] };
      appendNode(state, list);
      state.currentList = list;
    }
    state.currentList.items.push(item);
    closeGroups(state, "list");
    return OK;
  }

  /* --- images (English + Zarvik vidi = to see) --- */
  match =
    /^(?:add|create|insert)(?:\s+an?)?\s+image\s+(\S+(?:\s+(?:dot|slash)\s+\S+)*)(?:\s+(?:described\s+as|with\s+alt(?:\s+text)?|alt)\s+(.+))?$/i.exec(text) ??
    /^vidi\s+(\S+(?:\s+(?:dot|slash)\s+\S+)*)(?:\s+(?:described\s+as|with\s+alt(?:\s+text)?|alt)\s+(.+))?$/i.exec(text);
  if (match) {
    const sourceRaw = match[1] as string;
    const alt = match[2] ? cleanPayload(match[2]) : "";
    if (alt === "") {
      return FAIL(
        `the image needs alt text for accessibility — say "add an image ${sourceRaw} described as <what the image shows>"`,
      );
    }
    const source = normalizeUrl(sourceRaw);
    if (source === null) {
      return FAIL(`"${sourceRaw}" is not a usable image address — use an http:, https: or relative path`);
    }
    appendNode(state, { kind: "image", source, alt });
    closeGroups(state);
    return OK;
  }

  /* --- tables --- */
  match = /^(?:add|create)(?:\s+a)?\s+table\s+with\s+columns?\s+(.+)$/i.exec(text);
  if (match) {
    const columns = splitItems(match[1] as string);
    if (columns.length === 0) return FAIL("the table needs columns — say \"add a table with columns Item and Price\"");
    const table: Extract<BodyNode, { kind: "table" }> = { kind: "table", rows: [columns] };
    appendNode(state, table);
    state.currentTable = table;
    closeGroups(state, "table");
    return OK;
  }
  match = /^(?:add|create)(?:\s+a)?\s+row\s+(.+)$/i.exec(text);
  if (match) {
    if (!state.currentTable) {
      return FAIL("a row needs a table first — say \"add a table with columns Item and Price\"");
    }
    const cells = splitItems(match[1] as string);
    if (cells.length === 0) return FAIL("the row needs cells — say \"add a row Sourdough, 4 pounds\"");
    state.currentTable.rows.push(cells);
    closeGroups(state, "table");
    return OK;
  }

  /* --- styles --- */
  match =
    /^(?:make|set)\s+(?:the\s+)?(headings?|buttons?|links?|paragraphs?|text|background)(?:\s+colou?r)?\s+(?:to\s+)?(.+)$/i.exec(text) ??
    /^(?:set\s+the\s+background\s+to|background)\s+(.+)$/i.exec(text);
  if (match) {
    const groups = match.slice(1).filter((g) => g !== undefined) as string[];
    const targetWord = groups.length === 2 ? (groups[0] as string).toLowerCase() : "background";
    const colourRaw = groups[groups.length - 1] as string;
    const colour = resolveColour(colourRaw);
    if (colour === null) {
      return FAIL(
        `unknown colour "${colourRaw}" — use a colour name (${Object.keys(VOICE_COLOURS).slice(0, 8).join(", ")}, …) or a hex like #04AA6D`,
      );
    }
    if (targetWord.startsWith("heading")) {
      for (const selector of ["H1", "H2", "H3"]) setStyleRule(state, selector, "COLOR", colour);
    } else if (targetWord.startsWith("button")) {
      setStyleRule(state, "BUTTON", "BACKGROUND", colour);
      setStyleRule(state, "BUTTON", "COLOR", textOn(colour));
    } else if (targetWord.startsWith("link")) {
      setStyleRule(state, "LINK", "COLOR", colour);
    } else if (targetWord.startsWith("paragraph")) {
      setStyleRule(state, "P", "COLOR", colour);
    } else if (targetWord === "text") {
      state.styleProps.set("COLOR", colour);
    } else {
      state.styleProps.set("BACKGROUND", colour);
    }
    return OK;
  }

  void lower;
  return FAIL("not an understood command");
}

/* ------------------------------------------------------------------ */
/* Source generation                                                   */
/* ------------------------------------------------------------------ */

function renderNode(node: BodyNode, indent: string, out: string[]): void {
  switch (node.kind) {
    case "leaf":
      out.push(`${indent}${node.tag} ${kelikLiteral(node.text)}`);
      return;
    case "button":
      if (node.dark) {
        out.push(`${indent}BUTTON`);
        out.push(`${indent}    TEXT ${kelikLiteral(node.text)}`);
        out.push(`${indent}    VARIANT "dark"`);
        out.push(`${indent}END`);
      } else {
        out.push(`${indent}BUTTON ${kelikLiteral(node.text)}`);
      }
      return;
    case "link":
      out.push(`${indent}LINK`);
      out.push(`${indent}    TEXT ${kelikLiteral(node.text)}`);
      out.push(`${indent}    URL ${kelikLiteral(node.url)}`);
      out.push(`${indent}END`);
      return;
    case "image":
      out.push(`${indent}IMAGE`);
      out.push(`${indent}    SOURCE ${kelikLiteral(node.source)}`);
      out.push(`${indent}    ALT ${kelikLiteral(node.alt)}`);
      out.push(`${indent}END`);
      return;
    case "list":
      out.push(`${indent}LIST`);
      for (const item of node.items) out.push(`${indent}    ITEM ${kelikLiteral(item)}`);
      out.push(`${indent}END`);
      return;
    case "table":
      out.push(`${indent}TABLE`);
      for (const row of node.rows) {
        out.push(`${indent}    ROW`);
        for (const cell of row) out.push(`${indent}        CELL ${kelikLiteral(cell)}`);
        out.push(`${indent}    END`);
      }
      out.push(`${indent}END`);
      return;
    case "section":
      out.push(`${indent}SECTION`);
      out.push(`${indent}    H2 ${kelikLiteral(node.heading)}`);
      for (const child of node.children) renderNode(child, `${indent}    `, out);
      out.push(`${indent}END`);
      return;
    case "form":
      out.push(`${indent}FORM ${kelikLiteral(node.title)}`);
      for (const field of node.fields) {
        out.push(`${indent}    INPUT`);
        out.push(`${indent}        TYPE ${kelikLiteral(field.type)}`);
        out.push(`${indent}        NAME ${kelikLiteral(field.name)}`);
        if (field.required) out.push(`${indent}        REQUIRED TRUE`);
        out.push(`${indent}    END`);
      }
      if (node.submitLabel !== null) {
        out.push(`${indent}    BUTTON`);
        out.push(`${indent}        TEXT ${kelikLiteral(node.submitLabel)}`);
        out.push(`${indent}        ACTION "SUBMIT_FORM"`);
        out.push(`${indent}    END`);
      }
      out.push(`${indent}END`);
      return;
  }
}

function renderSource(state: BuilderState): string {
  const out: string[] = [];
  out.push(`PAGE ${kelikLiteral(state.title)}`);
  out.push("");
  out.push("HEAD");
  out.push(`    TITLE ${kelikLiteral(state.title)}`);
  if (state.description !== null) out.push(`    DESCRIPTION ${kelikLiteral(state.description)}`);
  if (state.target !== null) out.push(`    TARGET ${kelikLiteral(state.target)}`);
  if (state.budget !== null) out.push(`    BUDGET ${kelikLiteral(state.budget)}`);
  out.push("END HEAD");
  if (state.styleProps.size > 0 || state.styleRules.size > 0) {
    out.push("");
    out.push("STYLE");
    for (const [prop, value] of state.styleProps) {
      out.push(`    ${prop} ${kelikLiteral(value)}`);
    }
    for (const [selector, rule] of state.styleRules) {
      out.push(`    ${selector}`);
      for (const [prop, value] of rule) out.push(`        ${prop} ${kelikLiteral(value)}`);
      out.push("    END");
    }
    out.push("END STYLE");
  }
  out.push("");
  out.push("BODY");
  if (state.body.length === 0) {
    out.push(`    H1 ${kelikLiteral(state.title)}`);
  }
  for (const node of state.body) renderNode(node, "    ", out);
  out.push("END BODY");
  out.push("");
  out.push("END PAGE");
  out.push("");
  return out.join("\n");
}

/* ------------------------------------------------------------------ */
/* voiceToKelik — the programmatic API                                 */
/* ------------------------------------------------------------------ */

/**
 * Convert a spoken-style command transcript into Kelik source.
 * Deterministic and offline. Never throws on a bad transcript:
 * ununderstood lines land in `skipped` with reasons, and the
 * understood commands still produce a complete page.
 */
export function voiceToKelik(transcript: string, options: VoiceOptions = {}): VoiceResult {
  const state = newState(options.defaultTitle ?? "My Page");
  const skipped: VoiceSkipped[] = [];
  const diagnostics: Diagnostic[] = [];
  let commands = 0;

  for (const command of splitTranscript(transcript)) {
    const outcome = parseCommand(state, command.text);
    if (outcome.understood) {
      commands += 1;
    } else {
      const suggestion = closestCommand(command.text);
      const reason = outcome.reason ?? "not an understood command";
      skipped.push({
        line: command.line,
        text: command.text,
        reason,
        ...(suggestion ? { suggestion } : {}),
      });
      diagnostics.push(
        error(
          reason.startsWith("not an understood") ? "KV1001" : "KV1002",
          `line ${command.line}: "${command.text}" — ${reason}` +
            (suggestion ? `. Closest understood command: "${suggestion}"` : "") +
            `. Run "kelik voice --help" for the full list.`,
          { line: command.line, column: 1, endLine: command.line, endColumn: command.text.length + 1 },
        ),
      );
    }
  }

  if (!state.pageCreated) {
    diagnostics.push(
      warning(
        "KV1003",
        `no "create a page" command found; using the default title "${state.title}". Say "create a page called <Title>" first to name the page.`,
        { line: 1, column: 1, endLine: 1, endColumn: 1 },
      ),
    );
  }

  const source = renderSource(state);

  let checkOk = true;
  if (options.check !== false) {
    const result = compile(source);
    checkOk = !hasErrors(result.diagnostics);
    for (const diagnostic of result.diagnostics) {
      diagnostics.push({
        ...diagnostic,
        message: `generated source: ${diagnostic.message}`,
      });
    }
  }

  return {
    source,
    diagnostics,
    skipped,
    ok: skipped.length === 0 && checkOk,
    partial: skipped.length > 0 && checkOk,
    commands,
    title: state.title,
  };
}

/** The `kelik voice --help` text: grammar summary for humans. */
export function voiceHelpText(): string {
  const lines: string[] = [
    "kelik voice — turn spoken-style commands into Kelik source",
    "",
    "Usage:",
    "  kelik voice --transcript <file.txt> [-o page.kelik] [--json]",
    "  kelik voice --transcript - [--stdout] [--json]     (read stdin)",
    "  kelik voice <file.txt>                             (positional transcript)",
    "",
    "The transcript is text: one command per line, or sentences",
    "separated by full stops. Matching ignores case and trailing",
    "punctuation. Speech-to-text is out of scope — in Kelik Studio",
    "the browser microphone (Web Speech API) produces this text.",
    "",
    "Understood commands (examples):",
  ];
  for (const command of VOICE_COMMANDS) {
    lines.push(`  "${command.example}" — ${command.does}`);
  }
  lines.push(
    "",
    "Colours: " +
      Object.entries(VOICE_COLOURS)
        .map(([name, hex]) => `${name} ${hex}`)
        .join(", ") +
      ", or a hex like #04AA6D.",
    "",
    "Exit codes: 0 = every command understood and the generated",
    "source checks clean; 1 = partial success (some lines skipped,",
    "source still written) or the generated source failed check;",
    "2 = usage error. --json prints { ok, partial, output, source,",
    "diagnostics, skipped } for tools (Kelik Studio).",
    "",
    "Free-form requests (\"make a website for my bakery…\") are the",
    "AI-agent path, not this parser — see docs/VOICE.md.",
  );
  return lines.join("\n");
}
