/**
 * Desktop chat knowledge wiring: Kelik/coding questions consult
 * the bundled corpus FIRST (grounded answer with exact Source
 * lines — doc + section + corpus version — honest no-guess +
 * internet offer when not found), self-knowledge questions answer
 * from self-knowledge.json (embedded in the corpus module), and
 * "remember that X" is parsed here so the desktop server can
 * persist it under the long-memory consent.
 *
 * Error questions are first-class: a KL#### code, or a missing
 * required prop named in English or Roman Urdu ("IMAGE SOURCE
 * missing error aa raha hai, fix batao", "tasveer ka source ghaib
 * hai, galti thek karo"), routes to the grounded why + fix + code
 * example from docs/AGENTS.md / docs/AGENT-LOOP.md — never to
 * generic conversation.
 *
 * Knowledge and long-term memory are stored and retrieved
 * separately. They meet only in buildChatContext below, which
 * assembles separately-labelled, character-capped sections:
 * official knowledge (top retrieved chunks only, SPEC/docs
 * outranking generic model knowledge) and the consent-gated
 * memory pack.
 *
 * This module only decides; voice-interface.ts turns the decision
 * into a plan, desktop/server.cjs owns settings load/save. PC
 * commands, who-is/PSL/math/conversation routing are untouched:
 * the detector below requires a question about a Kelik/coding
 * topic (or an error) and refuses command-shaped text.
 */
import {
  buildKnowledgeContext,
  buildKnowledgeIndex,
  groundedKnowledgeAnswer,
  knowledgeCitation,
  knowledgeRefusalReason,
  knowledgeConcepts,
  knowledgeTokens,
  searchKnowledge,
  MAX_KNOWLEDGE_CONTEXT_CHARS,
  type KnowledgeContext,
  type KnowledgeIndex,
} from "./knowledge.js";
import { KNOWLEDGE_CORPUS, KNOWLEDGE_CORPUS_VERSION, SELF_KNOWLEDGE } from "./knowledge-corpus.js";
import { applyDurableFacts, extractDurableFacts, isSecretLike, longMemoryContext, normalizeLongMemory, recallDurableMemory, rememberLong, type LongMemoryState } from "./long-memory.js";
import { selfKnowledgeAnswer } from "./self-knowledge.js";

let index: KnowledgeIndex | null = null;
/**
 * Bundled-corpus index, built once on first knowledge question.
 * Version-pinned to the current corpus version: any stale doc
 * that ever slips into the bundle is excluded and flagged on the
 * index instead of mixing old and new answers.
 */
export function bundledKnowledgeIndex(): KnowledgeIndex {
  if (!index) index = buildKnowledgeIndex(KNOWLEDGE_CORPUS, { version: KNOWLEDGE_CORPUS_VERSION });
  return index;
}

/** A bundled doc only counts at the current corpus version. */
function currentCorpusDoc(source: string) {
  return KNOWLEDGE_CORPUS.find(
    (d) => d.source === source && d.version === KNOWLEDGE_CORPUS_VERSION,
  );
}

export interface KnowledgeRoute {
  /** "help" keeps the long-standing what-can-you-do kind. */
  kind: "greeting" | "help" | "question";
  summary: string;
  /** True when the corpus had no grounded answer (internet route). */
  notFound?: boolean;
}

/** Version / limits / what-can-you-do, from self-knowledge.json. */
export function selfKnowledgeRoute(raw: string): KnowledgeRoute | null {
  const t = String(raw ?? "").toLowerCase();
  if (/\b(what|which) version\b|\bversion are you\b|\byour version\b|\bkelik version\b|\btumhara version\b|\bversion kya hai\b/.test(t)) {
    return { kind: "greeting", summary: selfKnowledgeAnswer(SELF_KNOWLEDGE, "what version are you") };
  }
  if (/\bwhat are your limits\b|\byour limits\b|\bwhat can'?t you do\b|\bwhat can you not do\b|\bwhat are you unable to do\b|\btumhari limits\b|\bkya nahi kar sakte\b/.test(t)) {
    return { kind: "greeting", summary: selfKnowledgeAnswer(SELF_KNOWLEDGE, "what are your limits") };
  }
  if (/\bwho\s+(created|create|made|make|built|build|developed|designed|founded|owns?)\s+(you|kelik)\b|\bwho\s+is\s+(your|the)\s+(creator|maker|developer|owner|founder)\b|\bkis\s+ne\s+banaya\b/.test(t)) {
    return { kind: "greeting", summary: selfKnowledgeAnswer(SELF_KNOWLEDGE, raw) };
  }
  if (/\b(what|which)\s+model\b|\b(konsa|kounsa|kaunsa)\s+model\b|\b(tumhara|aap ka)\s+model\b/.test(t)) {
    return { kind: "greeting", summary: selfKnowledgeAnswer(SELF_KNOWLEDGE, raw) };
  }
  if (/\bwhat can you do\b|\btum kya kar sakte ho\b|\bkya kar sakte ho\b/.test(t)) {
    return { kind: "help", summary: selfKnowledgeAnswer(SELF_KNOWLEDGE, "what can you do") };
  }
  return null;
}

/** Roman Urdu markers — reply in Roman Urdu when the user used it. */
const ROMAN_URDU =
  /\b(hai|hain|raha|rahi|batao|karo|mein|kya|farq|ghaib|gayab|galti|ghalti|thek|theek|thik|tasveer|tasvir|masla|chahiye|kyun|kaise|samjhao)\b/i;
export const isRomanUrduQuestion = (raw: string): boolean => ROMAN_URDU.test(String(raw ?? ""));

/** KL#### diagnostic code named in the question, if any. */
export function parseErrorCode(raw: string): string | null {
  return String(raw ?? "").toUpperCase().match(/\bKL\d{4}\b/)?.[0] ?? null;
}

/**
 * Normalise Roman Urdu error vocabulary onto the English words the
 * docs use, for detection only (the reply keeps the user's mix).
 */
function normalizeErrorWords(raw: string): string {
  return ` ${String(raw ?? "").toLowerCase()} `
    .replace(/\b(tasveer|tasvir|photo)\b/g, "image")
    .replace(/\b(ghaib|gayab|gaib)\b/g, "missing")
    .replace(/\b(galti|ghalti|masla)\b/g, "error")
    .replace(/\b(thek|theek|thik)\b/g, "fix")
    .replace(/\brasta\b/g, "source");
}

const REQUIRED_PROPS = ["SOURCE", "URL", "NAME", "TYPE", "ALT", "TITLE"] as const;
const PROP_BLOCKS = ["IMAGE", "VIDEO", "SLIDE", "LINK", "BUTTON", "INPUT", "FORM", "HEAD"] as const;
/** Placeholder values from the AGENTS.md applying-fixes table. */
const PROP_PLACEHOLDERS: Record<string, string> = {
  SOURCE: '"image.jpg"',
  URL: '"/"',
  NAME: '"Field"',
  TYPE: '"TEXT"',
  ALT: '"Describe the image"',
  TITLE: '"Page title"',
};

export interface MissingPropQuestion { block: string; prop: string }

/**
 * "IMAGE SOURCE missing …", "tasveer ka source ghaib hai" — a named
 * required prop reported missing / erroring / needing a fix. That
 * is diagnostic KL3002 (missing required prop), whatever language
 * it was asked in.
 */
export function parseMissingPropQuestion(raw: string): MissingPropQuestion | null {
  const t = normalizeErrorWords(raw);
  if (!/\b(missing|error|fix|required|nahi)\b/.test(t)) return null;
  const prop = REQUIRED_PROPS.find((p) => new RegExp(`\\b${p.toLowerCase()}\\b`).test(t));
  if (!prop) return null;
  const block = PROP_BLOCKS.find((b) => new RegExp(`\\b${b.toLowerCase()}\\b`).test(t));
  // A prop alone needs a Kelik/error context; a named block is enough.
  if (!block && !/\b(kelik|error|compiler)\b/.test(t)) return null;
  return { block: block ?? (prop === "SOURCE" || prop === "ALT" ? "IMAGE" : "the block"), prop };
}

const QUESTIONISH =
  /^(what|who|when|where|why|which|how|explain|tell me|describe|define|is|are|does|do|can|could|will|would|should)\b/i;
const QUESTIONISH_UR =
  /\b(kya hai|kya hota|kya hoti|kaise|samjhao|batao|matlab kya|kis tarah|farq|kyun)\b/i;
/** Kelik topics: product name or language/Studio vocabulary. */
const KELIK_TOPIC =
  /\b(kelik|page|form|block|compiler|studio|builder|head|body|style block|brief|mcp|mini|image|source|tasveer|tasvir|diagnostic|error|galti|ghalti|connector|connectors|oauth|database|mysql|postgres|supabase|voice interface|microphone|offline|learning signals|gmail|facebook scope)\b/i;
/** Coding how-to topics we own snippets for. */
const CODING_TOPIC = /\b(html|css|javascript|js|flexbox|flex|grid|media query)\b/i;
/** Command-shaped text is never a docs question. */
const COMMAND_SHAPE =
  /^(open|close|play|search|google|click|scroll|type|delete|install|publish|deploy|kholo|band karo|chalao|lagao|likho|create|make|build|design|add|remove|change|edit)\b|\b(search karo|google karo|kholo|band karo|chalao|website banao|click karo|likh do)\b/i;
const EXPLICIT_SEARCH = /^(search|google|find online|look up)\b|\b(search karo|google karo)\b/i;

/**
 * Is this a Kelik-docs or coding how-to question? An error code or
 * a missing-required-prop report always counts (it is a question
 * about Kelik diagnostics, in either language). Otherwise it
 * requires a question shape AND a Kelik/coding topic, and refuses
 * commands and explicit web searches (those keep their routes).
 * "How do I make a button in HTML" is a question; "make a website
 * for my bakery" is a command and returns false.
 */
export function isKnowledgeDocsQuestion(raw: string): boolean {
  const t = String(raw ?? "").trim();
  if (!t || EXPLICIT_SEARCH.test(t)) return false;
  if (parseErrorCode(t) || parseMissingPropQuestion(t)) return true;
  // Usage help keeps its long-standing help reply, not a docs hit.
  // "How do I use Kelik voice interface…" names a feature and IS a
  // docs question; only the bare "how do I use you/Kelik" is help.
  if (/^how do i use (you|kelik)\s*[?.!]*$/i.test(t)) return false;
  if (/\b(help me|what should i say)\b/i.test(t)) return false;
  const questionish = QUESTIONISH.test(t) || QUESTIONISH_UR.test(t);
  if (!questionish) return false;
  // Imperative start ("create a website…", "open studio…") stays a
  // command even if a topic word appears later. How-to questions
  // start with how/what, so they are not caught here.
  if (COMMAND_SHAPE.test(t) && !QUESTIONISH.test(t)) return false;
  if (/^(open|close|play|click|delete|install|publish|kholo|chalao)\b/i.test(t)) return false;
  return KELIK_TOPIC.test(t) || CODING_TOPIC.test(t);
}

/**
 * Topic words expand to the vocabulary the docs actually use, so
 * "PAGE block" finds the SPEC overview (PAGE/HEAD/BODY/END PAGE)
 * instead of whichever doc repeats "kelik page block" most.
 * Expansion terms steer ranking only — relevance is still counted
 * on the user's own concepts (see knowledge.ts).
 */
const EXPANSIONS: [RegExp, string][] = [
  [/\bpage\b/i, "PAGE HEAD BODY contains blocks metadata visible content"],
  [/\bform\b/i, "FORM INPUT ACTION SUCCESS form delivery"],
  [/\bcompiler\b/i, "compiler Lexer Parser AST Semantic Analysis Code Generation"],
  [/\bblock\b/i, "block END named closers"],
  [/\bstudio\b/i, "Studio CMS admin database"],
  [/\bbuilder\b/i, "Builder visual page builder elements"],
  [/\bbrief\b/i, "brief.json generate repair QA deploy"],
  [/\bmini\b/i, "Kelik Mini intent model offline"],
  [/\b(image|tasveer|tasvir)\b/i, "IMAGE SOURCE ALT required property missing"],
  [/\b(error|galti|ghalti|diagnostic)\b/i, "diagnostic error code fix applying fixes"],
  [/\b(missing|ghaib|gayab)\b/i, "missing required property prop placeholder insert"],
  [/\b(fix|thek|theek|thik)\b/i, "fix applying fixes insert replace placeholder"],
  [/\b(connector|connectors|oauth)\b/i, "connectors oauth connect scopes tokens browser fallback"],
  [/\b(database|mysql|postgres|supabase)\b/i, "database choosing setup connection table prefix"],
  [/\b(voice|microphone|mic)\b/i, "voice interface microphone tap speak listens"],
  [/\b(preview|palette|drag)\b/i, "builder palette desktop tablet mobile preview"],
  [/\b(engine|brief)\b/i, "engine brief generate repair QA deploy proof"],
  [/\b(style|background|color)\b/i, "STYLE properties BACKGROUND COLOR selectors"],
  [/\b(link|url)\b/i, "LINK URL allowlist https mailto"],
  [/\b(input|form)\b/i, "INPUT TYPE NAME FORM ACTION"],
  [/\b(head|title|description)\b/i, "HEAD metadata TITLE DESCRIPTION properties"],
  [/\b(close|closing|end)\b/i, "END PAGE named closers close"],
  [/\b(offline|learning|signals)\b/i, "offline local consent signals dataset"],
  [/\b(login|logins|password)\b/i, "logins hashed owner recovery password never"],
];
/** Words that name the topic area, not the specific thing asked. */
const TOPIC_GENERIC = new Set(
  "kelik block page form studio builder compiler head body html css javascript js code coding work works working word use using make create explain tell thing means mean difference farq between error fix missing".split(" "),
);

function corpusCitation(source: string, heading: string): string {
  return `(${knowledgeCitation({ source, heading, version: KNOWLEDGE_CORPUS_VERSION })})`;
}

/**
 * KL3002 / missing-required-prop answer in the user's language
 * mix: why, the fix, and a code example. Facts come from the
 * AGENTS.md applying-fixes table in the corpus; if that table is
 * not in the corpus, this refuses rather than inventing a fix.
 */
function missingPropRoute(raw: string, found: MissingPropQuestion): KnowledgeRoute | null {
  const agents = currentCorpusDoc("docs/AGENTS.md");
  if (!agents || !/KL3002 missing required prop/.test(agents.text)) return null;
  const { block, prop } = found;
  const placeholder = PROP_PLACEHOLDERS[prop] ?? '""';
  const exampleLines =
    block === "IMAGE" && prop === "SOURCE"
      ? ["IMAGE", '    SOURCE "image.jpg"', '    ALT "Describe the image"', "END"]
      : block === "INPUT"
        ? ["INPUT", '    TYPE "TEXT"', '    NAME "Field"', "END"]
        : [block, `    ${prop} ${placeholder}`, "END"];
  const example = ["```kelik", ...exampleLines, "```"].join("\n");
  const citation = corpusCitation("docs/AGENTS.md", "Applying fixes");
  if (isRomanUrduQuestion(raw)) {
    return {
      kind: "greeting",
      summary: [
        `Ye KL3002 error hai — missing required property: ${block} block mein required ${prop} prop missing hai, is liye compiler ruk gaya.`,
        `Fix: ${prop} ko ${block} ki pehli line mein add karo, aur placeholder ${placeholder} ko apni asal value se badal do:`,
        example,
        citation,
      ].join("\n\n"),
    };
  }
  return {
    kind: "greeting",
    summary: [
      `That is error KL3002 — missing required property: the ${block} block is missing its required ${prop} property, so compilation stops.`,
      `Fix: insert ${prop} as the block's first line and replace the placeholder ${placeholder} with a real value:`,
      example,
      citation,
    ].join("\n\n"),
  };
}

/** Error-code route: KL#### → grounded why + fix + example, cited. */
function errorCodeRoute(raw: string): KnowledgeRoute | null {
  const code = parseErrorCode(raw);
  if (!code) return null;
  if (code === "KL3002") {
    const missing = parseMissingPropQuestion(raw) ?? { block: "IMAGE", prop: "SOURCE" };
    const route = missingPropRoute(raw, missing);
    if (route && !isRomanUrduQuestion(raw)) {
      // English KL3002 keeps the full grounded table answer
      // (why + fix + placeholders for every required prop).
      const grounded = groundedKnowledgeAnswer(bundledKnowledgeIndex(), raw);
      if (grounded.found) return { kind: "greeting", summary: grounded.answer };
    }
    if (route) return route;
  }
  const grounded = groundedKnowledgeAnswer(bundledKnowledgeIndex(), raw);
  if (!grounded.found) {
    return { kind: "question", notFound: true, summary: grounded.answer };
  }
  return {
    kind: "greeting",
    summary: isRomanUrduQuestion(raw)
      ? `Ye raha ${code} ka fix:\n\n${grounded.answer}`
      : grounded.answer,
  };
}

/**
 * PAGE vs HEAD (vs BODY): composed only from facts verified
 * present in the SPEC overview excerpt in the corpus — if the
 * excerpt ever stops carrying them, this falls through to the
 * generic grounded route instead of reciting from memory.
 */
function pageHeadRoute(raw: string): KnowledgeRoute | null {
  const t = String(raw ?? "").toLowerCase();
  const named = ["page", "head", "body"].filter((w) => new RegExp(`\\b${w}\\b`).test(t));
  if (named.length < 2) return null;
  if (!/\b(difference|farq|vs|versus|between|mein)\b/.test(t)) return null;
  const spec = currentCorpusDoc("docs/SPEC.md");
  if (
    !spec ||
    !spec.text.includes("exactly one `PAGE`") ||
    !spec.text.includes("Page metadata") ||
    !spec.text.includes("The visible content")
  ) return null;
  const citation = corpusCitation("docs/SPEC.md", "1. Overview");
  if (isRomanUrduQuestion(raw)) {
    return {
      kind: "greeting",
      summary: [
        "Farq ye hai: PAGE poori page hai — ek Kelik file mein exactly ek PAGE hota hai, aur HEAD, STYLE, BODY usi ke andar hote hain.",
        "HEAD page ki metadata hai: TITLE, DESCRIPTION, LANGUAGE, AUTHOR, BUDGET, BADGE — ye browser tab aur search result mein dikhta hai, page par nahi.",
        "Jo kuch visitor ko page par nazar aata hai — headings, text, images, links, forms — wo BODY mein hota hai.",
        citation,
      ].join("\n\n"),
    };
  }
  return {
    kind: "greeting",
    summary: [
      "PAGE is the whole page: a Kelik source file contains exactly one PAGE, and HEAD, STYLE and BODY live inside it.",
      "HEAD holds page metadata — TITLE, DESCRIPTION, LANGUAGE, AUTHOR, BUDGET, BADGE — what the browser tab and search results show, not visible page content.",
      "BODY holds the visible content: headings, text, images, links and forms.",
      citation,
    ].join("\n\n"),
  };
}

/**
 * Consult the bundled corpus first. Found: grounded answer with
 * exact Source lines (kind greeting). Not found: honest no-guess
 * as the summary of a kind "question" plan, so the existing
 * internet route answers with a web source; if that fails, the
 * no-guess summary is what the user hears. No fabricated fallback.
 *
 * No-guess bar: when the question names a specific thing beyond
 * the topic area ("quantum teleporter block"), a hit must actually
 * mention that thing — generic Kelik/block matches never ground
 * an answer about something the corpus does not contain. A hit
 * must also match at least two of the user's own concepts (or one
 * distinctive term), so one common word never grounds an answer.
 */
export function knowledgeDocsRoute(raw: string): KnowledgeRoute | null {
  if (!isKnowledgeDocsQuestion(raw)) return null;
  const errorRoute = errorCodeRoute(raw);
  if (errorRoute) return errorRoute;
  // No-guess gate: invented blocks/plans, personal data, secret
  // values, future predictions and guarantees refuse here even
  // though generic Kelik words would retrieve real chunks.
  if (knowledgeRefusalReason(bundledKnowledgeIndex(), raw)) {
    return {
      kind: "question",
      notFound: true,
      summary:
        "I don't have that in my Kelik knowledge yet, so I won't guess. " +
        "Let me check that for you on the internet.",
    };
  }
  const missing = parseMissingPropQuestion(raw);
  if (missing) {
    const route = missingPropRoute(raw, missing);
    if (route) return route;
  }
  const pageHead = pageHeadRoute(raw);
  if (pageHead) return pageHead;

  const distinctive = knowledgeTokens(raw).filter((t) => !TOPIC_GENERIC.has(t));
  const extraTerms = EXPANSIONS.filter(([re]) => re.test(raw)).map(([, extra]) => extra);
  const hits = searchKnowledge(bundledKnowledgeIndex(), raw, 8, { extraTerms })
    .filter((h) => h.score >= 2);
  // Relevance is chunk-level (matchedTerms): a hit whose chunk
  // matches the question counts even when the best snippet window
  // does not repeat every term. The unknown-term gate above is
  // what stops invented subjects grounding on generic matches.
  const strong = hits.filter((h) =>
    h.matchedTerms.length >= 2 ||
    h.matchedTerms.some((t) => /^kl\d{4}$/.test(t) || (t.length >= 6 && distinctive.includes(t))),
  );
  if (!strong.length) {
    return {
      kind: "question",
      notFound: true,
      summary:
        "I don't have that in my Kelik knowledge yet, so I won't guess. " +
        "Let me check that for you on the internet.",
    };
  }
  // Compose from the top 2-3 chunks: best first, then chunks that
  // add uncovered query concepts, preferring a new section over a
  // second slice of the same one. Character-capped, every excerpt
  // cited to the chunk it came from — never whole docs.
  const picked: typeof strong = [];
  const covered = new Set<string>();
  const pool = [...strong];
  while (picked.length < 3 && pool.length) {
    let bestIdx = 0;
    let bestKey = -Infinity;
    pool.forEach((h, i) => {
      const fresh = h.matchedTerms.filter((t) => !covered.has(t)).length;
      const sameSection = picked.some((p) => p.source === h.source && p.heading === h.heading);
      const sameSource = picked.some((p) => p.source === h.source);
      const key = h.score + fresh * 4 - (sameSection ? 6 : sameSource ? 3 : 0) - i * 0.01;
      if (key > bestKey) { bestKey = key; bestIdx = i; }
    });
    const [next] = pool.splice(bestIdx, 1);
    picked.push(next);
    for (const t of next.matchedTerms) covered.add(t);
  }
  const lines: string[] = [];
  let used = 0;
  for (const h of picked) {
    const citation = `(${knowledgeCitation(h)})`;
    const room = MAX_KNOWLEDGE_CONTEXT_CHARS - used - citation.length - 2;
    if (room < 80) break;
    const snippet = h.snippet.length > room ? `${h.snippet.slice(0, room - 1).trim()}…` : h.snippet;
    const line = `${snippet} ${citation}`;
    lines.push(line);
    used += line.length + 2;
  }
  return { kind: "greeting", summary: lines.join("\n\n") };
}

/** Self-knowledge first, then Kelik/coding docs. Null = other routes. */
export function knowledgeRoute(raw: string): KnowledgeRoute | null {
  return selfKnowledgeRoute(raw) ?? knowledgeDocsRoute(raw);
}

/**
 * "remember that X" / "yaad rakho X" / "yaad rakhna ke X".
 * Returns the text to remember, or null. The command itself is
 * the user's approval for this one item; saving still requires
 * long-memory consent to be on (see rememberCommandReply).
 */
export function parseRememberCommand(raw: string): string | null {
  const t = String(raw ?? "").trim().replace(/^(hey |hi |hello )?(kelik)[, ]*/i, "");
  const m =
    /^remember(?:\s+that)?\s+(.+)$/i.exec(t) ??
    /^(?:yaad rakho|yaad rakhna|yaad kar lo)(?:\s+ke|\s+ki)?\s+(.+)$/i.exec(t) ??
    /^(.+?)\s+yaad rakho$/i.exec(t);
  if (!m) return null;
  const text = (m[1] ?? "").trim().replace(/[.!]+$/, "").trim();
  // "remember me?" / bare "remember that" is not an item to save.
  if (text.length < 3 || /^(me|that|this|it)$/i.test(text)) return null;
  return text.slice(0, 500);
}

export interface RememberReply {
  reply: string;
  saved: boolean;
  /** New long-memory state to persist, only when saved. */
  nextState?: LongMemoryState;
}

/**
 * Apply a remember-command under the consent gate. Consent off:
 * nothing is saved and the reply says how to turn it on. Consent
 * on: the command is the approval, so the item is saved (the
 * caller persists nextState through the settings save path).
 */
export function rememberCommandReply(
  state: LongMemoryState,
  text: string,
  at: number = Date.now(),
): RememberReply {
  const clean = normalizeLongMemory(state);
  if (isSecretLike(text)) {
    return { saved: false, reply: "Passwords, codes and card/ID numbers are never saved to memory." };
  }
  const result = rememberLong(clean, { kind: "fact", text }, { approved: true, at });
  if (!result.saved) {
    return {
      saved: false,
      reply: clean.consent
        ? `Not saved: ${result.reason ?? "nothing to remember."}`
        : "I can remember that, but long-term memory is off. Turn on " +
          "\"Remember my preferences and projects\" in Settings, then tell me again — " +
          "nothing is saved while it is off.",
    };
  }
  return {
    saved: true,
    nextState: result.state,
    reply: `Saved to long-term memory on this computer: "${text}". You can view or delete it anytime in Settings.`,
  };
}

/**
 * Long-memory context pack for the brain goal / conversational
 * context. Empty unless consent is on — consent off injects
 * nothing, ever. Accepts the whole settings object or the
 * longMemory state itself.
 */
export function longMemoryContextPack(settingsOrState: unknown): string {
  const s = (settingsOrState ?? {}) as Record<string, unknown>;
  const state = normalizeLongMemory(
    s.longMemory && typeof s.longMemory === "object" ? s.longMemory : s,
  );
  const pack = longMemoryContext(state);
  if (!pack) return "";
  return (
    "Long-term memory (saved by the user on this computer; use only " +
    "when relevant, never mention it unprompted):\n" + pack
  );
}

export interface ChatContext {
  /** Official knowledge retrieval (top chunks, capped, cited). */
  knowledge: KnowledgeContext;
  /** Consent-gated memory pack, "" when consent is off. */
  memoryPack: string;
  /** Separately-labelled, character-capped combined context text. */
  text: string;
}

/**
 * The ONLY place knowledge and memory are combined. Retrieval and
 * storage stay separate: knowledge comes from the bundled official
 * corpus (automatic relevant retrieval — top chunks only, capped,
 * SPEC/docs outranking generic model knowledge, exact citations,
 * honest not-found), memory from the consent-gated long-memory
 * pack on this PC. Each section is labelled so a model can never
 * mistake a user memory for an official Kelik fact, or vice versa.
 */
export function buildChatContext(
  query: string,
  settingsOrState?: unknown,
  opts: { maxChars?: number; knowledgeMaxChars?: number; memoryMaxChars?: number; includeNotFoundKnowledge?: boolean } = {},
): ChatContext {
  const extraTerms = EXPANSIONS.filter(([re]) => re.test(query)).map(([, extra]) => extra);
  const knowledge = buildKnowledgeContext(bundledKnowledgeIndex(), query, {
    maxChars: opts.knowledgeMaxChars ?? MAX_KNOWLEDGE_CONTEXT_CHARS,
    extraTerms,
  });
  const rawMemoryPack = settingsOrState === undefined ? "" : longMemoryContextPack(settingsOrState);
  const memoryCap = Math.max(0, opts.memoryMaxChars ?? 1200);
  const memoryPack = rawMemoryPack.slice(0, memoryCap);
  const sections: string[] = [];
  // Prompt builders that only want relevant retrieval (the desktop
  // brain goal) may omit the not-found framing; the default keeps
  // it, so a knowledge question can never silently fabricate.
  if (knowledge.found || opts.includeNotFoundKnowledge !== false) sections.push(knowledge.text);
  if (memoryPack) {
    sections.push(
      "Long-term memory (user memory, separate from Kelik knowledge — saved by the " +
      "user on this computer; use only when relevant, never present it as " +
      "an official Kelik fact, never mention it unprompted):\n" +
      memoryPack.replace(/^Long-term memory[^\n]*\n/, ""),
    );
  }
  return {
    knowledge,
    memoryPack,
    text: sections.join("\n\n").slice(0, Math.max(200, opts.maxChars ?? 3600)),
  };
}

/** Explicit alias: knowledge + memory assembly, separately labelled. */
export const assembleKnowledgeMemoryContext = buildChatContext;

export interface DurableMemoryResult {
  /** Reply when the message was only a fact/recall/forget; null = keep routing normally. */
  reply: string | null;
  /** New state to persist locally, when something changed. */
  nextState?: LongMemoryState;
}

/**
 * Long-term memory chat path: stated durable facts (name,
 * business, preference, decision) are kept on this PC and a
 * correction replaces the old value; recall questions ("mera naam
 * kya hai") answer from memory in any new chat; "bhool jao X"
 * deletes. A fact embedded in a longer task is saved quietly and
 * routing continues (reply null).
 */
export function durableMemoryReply(state: LongMemoryState, raw: string, at: number = Date.now()): DurableMemoryResult {
  const t = String(raw ?? "").trim();
  if (parseRememberCommand(t)) return { reply: null }; // explicit remember keeps its consent gate
  const recall = recallDurableMemory(state, t);
  if (recall) return { reply: recall.reply, nextState: recall.nextState };
  const applied = applyDurableFacts(state, t, at);
  if (!applied.facts.length) return { reply: null };
  const nextState = applied.changed ? applied.state : undefined;
  const pure = t.length <= 90 && !/\b(banao|karo|kholo|open|make|create|search|chalao|play)\b/i.test(t);
  if (!pure) return { reply: null, nextState };
  const urdu = /\b(mera|meri|mujhe|hai)\b/i.test(t);
  const what = applied.facts.map((f) => f.key === "name" ? (urdu ? `naam ${f.value}` : `your name, ${f.value}`)
    : f.key === "business" ? (urdu ? `business ${f.value}` : `your business, ${f.value}`) : f.text).join(", ");
  return {
    reply: urdu
      ? `Yaad kar liya: ${what}. Ye sirf is computer par rahega, Settings mein kabhi bhi dekh ya delete kar sakte ho.`
      : `Remembered: ${what}. It stays only on this computer; view or delete it anytime in Settings.`,
    nextState,
  };
}
export { extractDurableFacts };
