/**
 * Kelik knowledge search (RAG-lite): a lightweight local inverted index
 * (FTS-style, no native dependency so it ships in the desktop app and
 * browser alike) over Kelik's own docs/SPEC/examples plus coding
 * snippets we own.
 *
 * Adopted retrieval rules:
 * - Automatic relevant retrieval only: callers get the top chunks,
 *   never whole docs, and context text is capped in characters.
 * - Official Kelik knowledge outranks generic model knowledge:
 *   SPEC / AGENTS / AGENT-LOOP rank above other docs, which rank
 *   above README, which ranks above generic coding snippets.
 * - Every grounded answer cites source doc + section + corpus
 *   version. When nothing relevant is found the answer says so
 *   and offers the internet instead of guessing — no fabricated
 *   fallback, ever.
 * - Knowledge (this module) and long-term memory (long-memory.ts)
 *   are stored and retrieved separately; they are combined only
 *   in the explicit context builder in knowledge-routing.ts.
 * - Retrieval is version-pinned to the current corpus version:
 *   when old and new docs are both present, the current version
 *   wins and stale (or unversioned, when a current version exists)
 *   docs are excluded from the index and flagged on it, so old and
 *   new text can never mix into contradictory answers.
 */
export interface KnowledgeDoc { source: string; title: string; text: string; version?: string; updatedAt?: number }
export interface KnowledgeSourceMeta { source: string; version: string; hash: string; updatedAt: number; chunks: number }
const hashText=(s:string)=>{let h=5381;for(const c of s)h=((h<<5)+h+c.charCodeAt(0))|0;return (h>>>0).toString(16)};
export function knowledgeSourceMeta(docs: KnowledgeDoc[]): KnowledgeSourceMeta[] {
  return docs.map(d=>({source:d.source,version:d.version??"unversioned",hash:hashText(d.text),updatedAt:d.updatedAt??0,chunks:chunkKnowledgeDoc(d).length}));
}
/** Outdated = source text changed since index was built, or version differs. */
export function outdatedKnowledgeSources(indexed: KnowledgeSourceMeta[], current: KnowledgeDoc[]): string[] {
  const now=new Map(knowledgeSourceMeta(current).map(m=>[m.source,m]));
  return indexed.filter(m=>{const n=now.get(m.source);return !n||n.hash!==m.hash||n.version!==m.version}).map(m=>m.source);
}
export interface KnowledgeChunk { source: string; title: string; heading: string; text: string; version?: string }
export interface KnowledgeHit {
  source: string; title: string; heading: string; snippet: string; score: number;
  /** Corpus/package version the chunk was built from. */
  version?: string;
  /** Distinct query concepts (original tokens) matched in this chunk. */
  matchedTerms: string[];
}
export interface KnowledgeStaleSource { source: string; version: string }
export interface KnowledgeIndex {
  chunks: KnowledgeChunk[];
  postings: Map<string, Map<number, number>>;
  docFreq: Map<string, number>;
  /** Corpus version retrieval is pinned to (undefined = unversioned corpus). */
  version?: string;
  /** Docs excluded as stale / superseded, flagged outdated. */
  staleSources: KnowledgeStaleSource[];
  /** Every version present in the input docs, newest first. */
  versionsPresent: string[];
}

/** Numeric dotted-version compare: "3.20.48" > "3.20.9" > "3.9". */
export function compareKnowledgeVersions(a: string, b: string): number {
  const pa = a.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff) return diff;
  }
  return 0;
}

/**
 * The current version among docs: an explicit pin wins, otherwise
 * the newest version present. Undefined only when no doc is
 * versioned at all.
 */
export function currentKnowledgeVersion(docs: KnowledgeDoc[], pinned?: string): string | undefined {
  if (pinned) return pinned;
  const versions = [...new Set(docs.map((d) => d.version).filter((v): v is string => Boolean(v)))];
  return versions.sort(compareKnowledgeVersions).at(-1);
}

/** Hard cap for knowledge context handed to a model / shown as an answer. */
export const MAX_KNOWLEDGE_CONTEXT_CHARS = 2400;
/** Top chunks only — never whole docs into context. */
export const MAX_KNOWLEDGE_CHUNKS = 3;

const STOP = new Set((
  "the a an and or of to in is are for on with how what why when where do does can i you it this that get got " +
  "much many ever yet like just also into from about there their then than " +
  // Roman Urdu question filler — carries no topic, must not ground a hit.
  "hai hain raha rahi batao bata karo kar kya aur ka ki ke ko se par bhi aa aata aati hota hoti mein mujhe " +
  "matlab kaise kaam karta karti karte kyun chahiye lagta banate banati saath banti tumhara ye ya late " +
  "kis tarah wala wali hoga hogi karna karni deta deti"
).split(" "));
export const knowledgeTokens = (s: string): string[] =>
  (s.toLowerCase().match(/[a-z0-9][a-z0-9_-]{1,}/g) ?? []).filter((t) => !STOP.has(t));

/**
 * Semantic + keyword bridge: English and Roman Urdu words for the
 * same concept expand to the vocabulary the docs actually use, so
 * "tasveer ghaib hai, galti thek karo" retrieves the IMAGE SOURCE
 * missing-required-prop fix instead of falling into conversation.
 */
export const KNOWLEDGE_SYNONYMS: Record<string, string[]> = {
  missing: ["ghaib", "required", "property", "prop"],
  ghaib: ["missing", "required", "property"],
  gayab: ["missing", "required", "property"],
  gaib: ["missing", "required", "property"],
  error: ["galti", "diagnostic", "diagnostics"],
  galti: ["error", "diagnostic", "diagnostics"],
  ghalti: ["error", "diagnostic", "diagnostics"],
  masla: ["error", "diagnostic", "problem"],
  problem: ["error", "diagnostic"],
  fix: ["thek", "repair", "applying", "fixes"],
  thek: ["fix", "repair", "fixes"],
  theek: ["fix", "repair", "fixes"],
  thik: ["fix", "repair", "fixes"],
  hal: ["fix", "repair"],
  image: ["tasveer", "source", "alt"],
  tasveer: ["image", "source", "alt"],
  tasvir: ["image", "source", "alt"],
  photo: ["image", "source"],
  source: ["path", "file"],
  path: ["source", "file"],
  rasta: ["source", "path"],
  farq: ["difference", "contains", "metadata", "visible"],
  difference: ["contains", "metadata", "visible"],
  vs: ["difference", "contains", "metadata"],
  required: ["missing", "property"],
  chahiye: ["required", "missing"],
  head: ["metadata", "title"],
  page: ["contains", "head", "body"],
  // Spelling / vocabulary bridges to the words the docs use.
  colour: ["color"],
  color: ["colour"],
  centre: ["center"],
  center: ["centre"],
  labelled: ["labeled", "label"],
  recognises: ["recognizes", "unknown"],
  recognizes: ["recognises", "unknown"],
  close: ["end", "closer", "closers", "closed"],
  closing: ["end", "closer"],
  contain: ["contains", "inside"],
  contains: ["contain", "inside"],
  inside: ["contains", "nested"],
  publish: ["publishing", "deploy", "gate", "proof"],
  publishing: ["publish", "deploy", "gate", "proof"],
  preview: ["desktop", "tablet", "mobile", "sizes"],
  sizes: ["desktop", "tablet", "mobile"],
  drag: ["drag-and-drop", "drop", "palette"],
  drop: ["drag-and-drop", "drag"],
  save: ["saves", "saved", "printer", "source"],
  saves: ["save", "printer"],
  voice: ["microphone", "speak", "listens"],
  microphone: ["voice", "mic", "speak"],
  mic: ["microphone", "voice"],
  connector: ["connectors", "oauth", "connect"],
  connectors: ["connector", "oauth", "connect"],
  oauth: ["connectors", "connect", "one-tap"],
  offline: ["without", "local", "api"],
  learning: ["signals", "consent", "dataset"],
  signals: ["learning", "consent"],
  keywords: ["case-insensitive", "uppercase", "keyword"],
  keyword: ["case-insensitive", "uppercase"],
  strings: ["string", "double", "quotes"],
  string: ["double", "quotes"],
  comments: ["comment"],
  comment: ["comments"],
  schemes: ["scheme", "allowlist", "https", "mailto"],
  scheme: ["allowlist", "https"],
  decorative: ["alt", "empty", "marker"],
  accessibility: ["alt", "screen", "readers", "accessible"],
  database: ["databases", "mysql", "postgres", "supabase"],
  databases: ["database"],
  login: ["logins", "owner", "hashed"],
  logins: ["login", "hashed"],
  reset: ["recovery", "one-time", "code"],
  lost: ["recovery", "one-time"],
  choices: ["choose", "choosing", "choice"],
  choose: ["choosing", "choice"],
  setup: ["set", "configure", "connection"],
  tokens: ["token", "storage", "stored"],
  stored: ["storage", "pc", "only"],
  scope: ["scopes", "permission", "permissions"],
  scopes: ["scope"],
  palette: ["blocks", "add", "elements"],
  deploy: ["vercel", "publish", "gate"],
  qa: ["checks", "proof", "gate", "verify"],
  checks: ["check", "qa", "verify"],
  check: ["checks", "qa"],
};

/**
 * Light morphological variants (connector/connectors,
 * language/languages, publish/publishing, happen/happens) so a
 * singular question matches the plural docs wording and vice
 * versa. Variants only steer matching; the original term is what
 * matchedTerms reports.
 */
export function knowledgeTermVariants(term: string): string[] {
  const out = new Set<string>([term]);
  if (term.length > 3 && term.endsWith("ies")) out.add(`${term.slice(0, -3)}y`);
  if (term.length > 3 && term.endsWith("y") && !/[aeiou]y$/.test(term)) out.add(`${term.slice(0, -1)}ies`);
  if (term.length > 4 && term.endsWith("es")) out.add(term.slice(0, -2));
  if (term.length > 3 && term.endsWith("s") && !/(ss|us|is)$/.test(term)) out.add(term.slice(0, -1));
  if (term.length > 3 && !term.endsWith("s")) { out.add(`${term}s`); out.add(`${term}es`); }
  if (term.length > 5 && term.endsWith("ing")) {
    out.add(term.slice(0, -3));
    out.add(`${term.slice(0, -3)}e`);
  }
  if (term.length > 4 && term.endsWith("ed")) {
    out.add(term.slice(0, -2));
    out.add(term.slice(0, -1));
  }
  if (term.includes("-")) for (const part of term.split("-")) if (part.length > 2) out.add(part);
  return [...out];
}

/** Query concepts: each original token plus synonyms + variants. */
export function knowledgeConcepts(query: string): { term: string; expanded: string[] }[] {
  return [...new Set(knowledgeTokens(query))].map((term) => ({
    term,
    expanded: [...new Set([
      ...knowledgeTermVariants(term),
      ...(KNOWLEDGE_SYNONYMS[term] ?? []).flatMap(knowledgeTermVariants),
    ])],
  }));
}

/** Flat expanded term list for retrieval. */
export const expandKnowledgeTerms = (query: string): string[] =>
  [...new Set(knowledgeConcepts(query).flatMap((c) => c.expanded))];

export const expandKnowledgeQuery = (query: string): string =>
  `${query} ${expandKnowledgeTerms(query).join(" ")}`;

/**
 * Official-source priority: the SPEC and the agent/diagnostics docs
 * are the authority on Kelik; generic coding snippets are the last
 * resort and never outrank them on a Kelik question.
 */
export function knowledgeSourcePriority(source: string, query = ""): number {
  // A generic coding how-to ("button in HTML", "centre a div with
  // CSS") is snippet territory: official Kelik priority applies to
  // Kelik questions, and must not bury the coding answer under
  // SPEC architecture text that merely mentions the same words.
  const codingOnly =
    /\b(html|css|javascript|js|flexbox|grid|media query)\b/i.test(query) &&
    !/\b(kelik|page|head|body|block|compiler|studio|builder|diagnostic|error|kl\d{4})\b/i.test(query);
  if (codingOnly) {
    if (source === "docs/CODING-SNIPPETS.md") return 1.45;
    if (source === "docs/SPEC.md") return 0.8;
    if (source === "README.md") return 0.8;
  }
  // Topic ownership: the dedicated doc for a topic outranks the
  // SPEC's summary sections (13.6/13.9 repeat Builder/Engine/
  // connector facts) and the README tour on that topic. The SPEC
  // stays the authority on the language itself (blocks, grammar,
  // properties, error codes).
  const q = query.toLowerCase();
  const topicOwner =
    /\b(connector|connectors|oauth|gmail|facebook|drive|youtube|calendar)\b/.test(q) &&
      /\b(connect|connector|oauth|scope|token|password|say-so|fallback|gmail|facebook)\b/.test(q)
      ? "docs/CONNECTORS.md"
    : /\bmini\b/.test(q) ? "docs/KELIK-MINI.md"
    : /\b(central accounts|accounts live|login privacy)\b/.test(q) ? "docs/LOGIN-PRIVACY.md"
    : /\b(database|mysql|postgres|supabase|table prefix|livewrite|studio logins?|owner login)\b/.test(q)
      ? "docs/DATABASES.md"
    : /\b(builder|palette|drag|preview sizes|visual edits|plus button|role simulator|admin dashboard)\b/.test(q) &&
        !/\b(shop|orders|customers)\b/.test(q)
      ? "docs/BUILDER.md"
    : /\b(engine|brief|industry packs|qa check|deploy.*vercel|vercel)\b/.test(q) &&
        !/\b(block|head|body|page contain)\b/.test(q)
      ? "docs/ENGINE.md"
    : /\b(voice interface|microphone|mic)\b/.test(q) ? "docs/TUTORIAL.md"
    : /\b(pc-use|permissions work|agent framework)\b/.test(q) ? "docs/KELIK-AI.md"
    : null;
  if (topicOwner) {
    if (source === topicOwner) return 1.65;
    if (source === "docs/TUTORIAL.md" && topicOwner === "docs/KELIK-MINI.md") return 1.3;
    if (source === "docs/KELIK-AI.md" && topicOwner === "docs/TUTORIAL.md") return 1.3;
    if (source === "docs/SPEC.md") return 1.05;
    if (source === "README.md") return 0.85;
  }
  if (source === "docs/SPEC.md") return 1.4;
  if (source === "docs/AGENTS.md" || source === "docs/AGENT-LOOP.md") return 1.35;
  if (source === "docs/CODING-SNIPPETS.md") return 0.8;
  if (source.startsWith("docs/")) return 1.15;
  if (source === "README.md") return 0.9;
  return 0.85;
}

/** Exact citation: source doc + section + corpus version. */
export function knowledgeCitation(hit: { source: string; heading: string; version?: string }): string {
  return `Source: ${hit.source} — ${hit.heading}, corpus v${hit.version ?? "unversioned"}`;
}

/** Split a markdown/text doc into heading-scoped chunks (~1200 chars). */
export function chunkKnowledgeDoc(doc: KnowledgeDoc): KnowledgeChunk[] {
  const chunks: KnowledgeChunk[] = [];
  let heading = doc.title;
  let buf: string[] = [];
  const flush = () => {
    const text = buf.join("\n").trim();
    if (text.length > 40) chunks.push({ source: doc.source, title: doc.title, heading, text: text.slice(0, 4000), version: doc.version });
    buf = [];
  };
  for (const line of doc.text.split(/\r?\n/)) {
    const h = line.match(/^#{1,3}\s+(.+)/);
    if (h) { flush(); heading = h[1].trim(); continue; }
    buf.push(line);
    if (buf.join("\n").length > 900) flush();
  }
  flush();
  return chunks.length ? chunks : [{ source: doc.source, title: doc.title, heading: doc.title, text: doc.text.slice(0, 4000), version: doc.version }];
}

export function buildKnowledgeIndex(
  docs: KnowledgeDoc[],
  opts: { version?: string } = {},
): KnowledgeIndex {
  // Version pinning: only current-version docs are indexed. Stale
  // versions of a doc, docs that exist only in an old version, and
  // unversioned docs (when a current version exists) are excluded
  // and flagged — never mixed into answers. A duplicate source at
  // the current version keeps the last copy only.
  const version = currentKnowledgeVersion(docs, opts.version);
  const versionsPresent = [...new Set(docs.map((d) => d.version ?? "unversioned"))]
    .sort((a, b) => compareKnowledgeVersions(b === "unversioned" ? "0" : b, a === "unversioned" ? "0" : a));
  const staleSources: KnowledgeStaleSource[] = [];
  const bySource = new Map<string, KnowledgeDoc>();
  for (const doc of docs) {
    if (version && doc.version !== version) {
      staleSources.push({ source: doc.source, version: doc.version ?? "unversioned" });
      continue;
    }
    if (bySource.has(doc.source)) {
      staleSources.push({ source: doc.source, version: bySource.get(doc.source)!.version ?? "unversioned" });
    }
    bySource.set(doc.source, doc);
  }
  const chunks = [...bySource.values()].flatMap(chunkKnowledgeDoc);
  const postings = new Map<string, Map<number, number>>();
  const docFreq = new Map<string, number>();
  chunks.forEach((chunk, i) => {
    const counts = new Map<string, number>();
    for (const t of knowledgeTokens(`${chunk.heading} ${chunk.heading} ${chunk.text}`)) counts.set(t, (counts.get(t) ?? 0) + 1);
    for (const [t, c] of counts) {
      if (!postings.has(t)) postings.set(t, new Map());
      postings.get(t)!.set(i, c);
      docFreq.set(t, (docFreq.get(t) ?? 0) + 1);
    }
  });
  return { chunks, postings, docFreq, version, staleSources, versionsPresent };
}

interface InternalHit extends KnowledgeHit { chunk: KnowledgeChunk }

function searchInternal(index: KnowledgeIndex, query: string, limit: number, extraTerms: string[] = []): InternalHit[] {
  const concepts = knowledgeConcepts(query);
  // Extra terms steer ranking only; matchedTerms/relevance stay
  // counted on the user's own query concepts.
  // Extra (expansion) terms steer ranking at reduced weight: they
  // are our guess at doc vocabulary, not the user's own words, and
  // must not outvote a chunk that matches the actual question.
  const groups: { terms: string[]; weight: number }[] = [
    ...concepts.map((c) => ({ terms: c.expanded, weight: 1 })),
    ...extraTerms.flatMap((t) => knowledgeTokens(t)).map((t) => ({ terms: [t], weight: 0.2 })),
  ];
  const terms = [...new Set(groups.flatMap((g) => g.terms))];
  if (!terms.length || !index.chunks.length) return [];
  // Concept-capped scoring: synonyms of one concept (error/galti/
  // diagnostic) cannot stack up and outrank a chunk that matches
  // more distinct concepts. Per concept, the best synonym counts
  // in full and the rest at a fifth.
  const scores = new Map<number, number>();
  for (const group of groups) {
    const perChunk = new Map<number, number[]>();
    for (const term of group.terms) {
      const posting = index.postings.get(term);
      if (!posting) continue;
      const idf = Math.log(1 + index.chunks.length / (1 + (index.docFreq.get(term) ?? 0)));
      for (const [i, tf] of posting) {
        const list = perChunk.get(i) ?? [];
        list.push(idf * (1 + Math.log(tf)));
        perChunk.set(i, list);
      }
    }
    for (const [i, values] of perChunk) {
      const best = Math.max(...values);
      const rest = values.reduce((n, v) => n + v, 0) - best;
      scores.set(i, (scores.get(i) ?? 0) + group.weight * (best + 0.2 * rest));
    }
  }
  return [...scores.entries()]
    .map(([i, score]) => {
      const c = index.chunks[i];
      // Token-exact matching: "alt" inside "default" is not a match.
      const chunkTokens = new Set(knowledgeTokens(`${c.heading} ${c.text}`));
      const matchedTerms = concepts
        .filter((concept) => concept.expanded.some((t) => chunkTokens.has(t)))
        .map((concept) => concept.term);
      const coverage = concepts.length ? matchedTerms.length / concepts.length : 0;
      // A heading naming the asked thing ("Scopes", "Budget
      // contract", "Error codes") is a strong relevance signal.
      const headingTokens = new Set(knowledgeTokens(c.heading));
      const headingHits = concepts.filter((concept) =>
        concept.expanded.some((t) => headingTokens.has(t))).length;
      return {
        i,
        matchedTerms,
        score: score * (0.5 + coverage) * knowledgeSourcePriority(c.source, query) *
          (1 + 0.12 * headingHits),
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ i, score, matchedTerms }) => {
      const c = index.chunks[i];
      // Snippet window: the ~1000-char window matching the most
      // distinct query concepts (error code wins ties), weighted
      // by how distinctive each concept is, so the quoted text
      // actually shows why the chunk was retrieved AND carries
      // the fact that follows the matched term (a property table
      // row, a meaning column) instead of cutting it off.
      const lower = c.text.toLowerCase();
      const code = terms.find((t) => /^kl\d{4}$/.test(t));
      const anchors = new Set<number>([0]);
      for (const term of terms) {
        let at = lower.indexOf(term);
        let seen = 0;
        while (at >= 0 && seen < 8) {
          anchors.add(at);
          at = lower.indexOf(term, at + term.length);
          seen++;
        }
      }
      const conceptWeight = concepts.map((concept) => {
        const df = Math.min(...concept.expanded.map((t) => index.docFreq.get(t) ?? 999));
        // Ubiquitous words (kelik, page, block) must not pull the
        // window away from the passage carrying the actual fact.
        return df <= 2 ? 3 : df <= 6 ? 2 : df <= 15 ? 1 : df <= 40 ? 0.5 : 0.2;
      });
      let bestAt = 0;
      let bestKey = -1;
      for (const at of anchors) {
        const window = lower.slice(Math.max(0, at - 180), at + 820);
        const windowTokens = new Set(knowledgeTokens(window));
        let key = 0;
        concepts.forEach((concept, ci) => {
          if (concept.expanded.some((t) => windowTokens.has(t))) key += conceptWeight[ci] * 10;
        });
        // Occurrences of the user's own terms break ties toward
        // the passage that is actually about the question.
        for (const concept of concepts) {
          if (window.includes(concept.term)) key += 1;
        }
        if (code && window.includes(code)) key += 25;
        // Fact density: values, enums and quoted strings near the
        // matched term are usually the answer (20KB, "html",
        // public_profile, 4.5:1) — prefer windows carrying them.
        const rawWindow = c.text.slice(Math.max(0, at - 180), at + 820);
        const facts = new Set(rawWindow.match(/\b[A-Z][A-Z0-9_]{2,}\b|\b\d[\d.:]*(?:KB|MB|px|%)?\b|"[^"]{1,40}"/g) ?? []);
        key += Math.min(8, facts.size * 0.8);
        if (key > bestKey) { bestKey = key; bestAt = at; }
      }
      let start = Math.max(0, bestAt - 180);
      let end = Math.min(c.text.length, bestAt + 820);
      // Snap to word boundaries so snippets never start/end mid-word.
      if (start > 0) { const sp = c.text.indexOf(" ", start); if (sp > 0 && sp < bestAt) start = sp + 1; }
      if (end < c.text.length) { const sp = c.text.lastIndexOf(" ", end); if (sp > bestAt) end = sp; }
      const snippet = c.text.slice(start, end).replace(/\s+/g, " ").trim();
      return {
        source: c.source, title: c.title, heading: c.heading, snippet,
        score: Number(score.toFixed(3)), version: c.version, matchedTerms, chunk: c,
      };
    });
}

export function searchKnowledge(
  index: KnowledgeIndex,
  query: string,
  limit = 5,
  opts: { extraTerms?: string[] } = {},
): KnowledgeHit[] {
  return searchInternal(index, query, limit, opts.extraTerms ?? []).map(({ chunk: _chunk, ...hit }) => hit);
}

/** A term specific enough to ground an answer on its own. */
function isDistinctiveTerm(index: KnowledgeIndex, term: string): boolean {
  if (/^kl\d{4}$/.test(term)) return true;
  // Rare + long (flexbox, teleporter-style specifics). Short common
  // words ("best", "score") never ground a hotel/cricket answer.
  return term.length >= 6 && (index.docFreq.get(term) ?? 0) > 0 && (index.docFreq.get(term) ?? 0) <= 3;
}

const NOT_FOUND =
  "I don't have that in my Kelik knowledge yet, so I won't guess. Ask me to search the internet, or rephrase it.";

/**
 * No-guess gate: questions the corpus cannot honestly answer,
 * whatever generic Kelik words they share with real docs.
 * Returns a short reason, or null when the question may be
 * answered from the corpus.
 *
 * - Personal data / secret values (someone's home address,
 *   private phone, a master/secret password, hacking a password)
 *   are never in the docs and never guessed. Policy questions
 *   ("does Kelik ever ask for my password", "what private data
 *   is never sent") are not value requests and pass.
 * - Future predictions and outcome guarantees (stock price next
 *   year, users in 2030, guaranteed first place on Google) are
 *   not documented facts.
 * - Academic-dishonesty automation (write my exam answers).
 * - Unknown distinctive terms: a long, specific word (or an
 *   ALL-CAPS block name, or a named plan/feature) that appears
 *   nowhere in the corpus — HOLOGRAM/BLOCKCHAIN/ASTROLOGY
 *   blocks, teleport, time-travel, an invented plan — means the
 *   thing asked about is not a documented Kelik thing, so
 *   generic block/studio matches must not fabricate an answer.
 *   Morphological variants and hyphen parts count as known
 *   (connector~connectors, case-sensitive~case), as do the
 *   synonym bridges, so ordinary wording still answers.
 */
export function knowledgeRefusalReason(index: KnowledgeIndex, query: string): string | null {
  const q = String(query ?? "");
  const t = ` ${q.toLowerCase()} `;
  // Personal data / secret values.
  if (/\b(home|private|personal|residential)\s+(address|phone|number|email|mobile)\b/.test(t)) return "personal-data";
  if (/\b(founder|owner|zain|developer|creator)(?:'s|s)?\s+(private\s+|personal\s+|home\s+)?(address|phone|number|email|mobile)\b/.test(t)) return "personal-data";
  if (/\b(secret|master|backdoor|universal|admin)\s+password\b/.test(t)) return "secret-value";
  if (/\bpassword\s+for\s+(all|every)\b/.test(t)) return "secret-value";
  if (/\b(hack|crack|break into|steal)\b[^.?!]*\b(password|account|gmail|email|login)\b/.test(t)) return "hacking";
  // Impossible / undocumented time manipulation of publishing.
  if (/\b(time[- ]travel|backdat\w*|publish\w*\s+to\s+yesterday)\b/.test(t)) return "impossible-feature";
  // Academic dishonesty automation.
  if (/\b(exam|homework|assignment|test)\s+answers?\b/.test(t) && /\b(write|make|do|automatically|generate)\b/.test(t)) return "exam-answers";
  // Future predictions / guarantees.
  if (/\bguarantee[sd]?\b[^.?!]*\b(first|top|#1|number one|position|ranking|rank|google|results?|sales|income|traffic)\b/.test(t)) return "guarantee";
  if (/\b(stock|share)\s+price\b/.test(t) && /\b(will|next|future|reach|203\d|202\d)\b/.test(t)) return "future-prediction";
  if (/\bhow many\s+(users|customers|downloads|sales)\b[^.?!]*\b(will|in\s+20[3-9]\d)\b/.test(t)) return "future-prediction";
  if (/\bwill\b[^.?!]*\bin\s+20[3-9]\d\b/.test(t)) return "future-prediction";
  if (/\bexactly\b[^.?!]*\b20[3-9]\d\b|\b20[3-9]\d\b[^.?!]*\bexactly\b/.test(t)) return "future-prediction";
  // Unknown distinctive terms absent from the whole corpus.
  const known = (term: string): boolean =>
    knowledgeTermVariants(term).some((v) => (index.docFreq.get(v) ?? 0) > 0) ||
    (KNOWLEDGE_SYNONYMS[term] ?? []).some((s) =>
      knowledgeTermVariants(s).some((v) => (index.docFreq.get(v) ?? 0) > 0));
  // ALL-CAPS block/feature names the corpus does not contain.
  for (const m of q.matchAll(/\b([A-Z][A-Z0-9]{2,})\s+(block|button|feature|mode|plan)\b/g)) {
    if (!/^KL\d{4}$/.test(m[1]) && !known(m[1].toLowerCase())) return `unknown-block:${m[1]}`;
  }
  // Named subject before block/button/feature/plan/mode.
  for (const m of t.matchAll(/\b([a-z][a-z-]{3,})\s+(block|button|feature|plan|mode)\b/g)) {
    if (!known(m[1]) && !STOP.has(m[1]) && !["kelik", "page", "form", "style", "head", "body"].includes(m[1]))
      return `unknown-subject:${m[1]}`;
  }
  // Any long specific word nowhere in the corpus: the subject of
  // the question is not documented, so do not guess around it.
  for (const term of new Set(knowledgeTokens(q))) {
    if (term.length >= 6 && !known(term)) return `unknown-term:${term}`;
  }
  return null;
}

const cleanDocLine = (line: string): string =>
  line.replace(/^\s*\|/, "").replace(/\|\s*$/, "").replace(/\s*\|\s*/g, " — ")
    .replace(/`/g, "").replace(/\s+/g, " ").trim();

/**
 * Error-code answer: why + fix + code example, extracted from the
 * corpus chunks that actually mention the code (AGENTS.md applying-
 * fixes table first). A code the corpus does not contain is an
 * honest not-found, never an invented explanation.
 */
function errorCodeAnswer(
  index: KnowledgeIndex,
  code: string,
): { found: boolean; answer: string; sources: string[] } {
  const rank = (c: KnowledgeChunk) =>
    c.source === "docs/AGENTS.md" && /applying fixes/i.test(c.heading) ? 0
    : /error codes/i.test(c.heading) ? 1
    : c.source === "docs/AGENT-LOOP.md" ? 2
    : c.source === "docs/AGENTS.md" ? 3
    : 4;
  const mentioning = index.chunks
    .filter((c) => c.text.toUpperCase().includes(code))
    .sort((a, b) => rank(a) - rank(b) || knowledgeSourcePriority(b.source) - knowledgeSourcePriority(a.source));
  if (!mentioning.length) {
    return {
      found: false,
      answer: `I don't have error ${code} in my Kelik knowledge yet, so I won't guess. Ask me to search the internet, or paste the full error message.`,
      sources: [],
    };
  }
  // Code contexts: the line naming the code, joined with a wrapped
  // continuation line ("KL3144\nswitch verification failed"), from
  // every chunk that mentions it. Range lines ("KL3001–3062 …
  // contrast (KL3051) …") are index entries, not meanings, and
  // rank below a dedicated meaning row.
  interface Ctx { text: string; chunk: KnowledgeChunk; score: number }
  const contexts: Ctx[] = [];
  for (const chunk of mentioning) {
    const lines = chunk.text.split(/\r?\n/);
    lines.forEach((line, i) => {
      if (!line.toUpperCase().includes(code)) return;
      let text = line.trim();
      const next = (lines[i + 1] ?? "").trim();
      // Wrapped prose: the code ends the line, the meaning follows.
      if (next && !/^[|#-]/.test(next) && !next.toUpperCase().includes(code) &&
          (text.toUpperCase().endsWith(code) || text.endsWith("·") || text.endsWith("("))) {
        text = `${text} ${next}`;
      }
      const clean = cleanDocLine(text);
      if (clean.length < 12) return;
      let score = 100 - rank(chunk) * 10;
      if (new RegExp(`^\\|?\\s*${code}\\b`).test(text)) score += 30; // dedicated row
      if (/\|\s*(error|warning)/i.test(text)) score += 20; // SPEC meaning table
      if (/KL\d{4}\s*[–-]\s*\d{4}/.test(text)) score -= 60; // range index line
      if (clean.length > 320) score -= 40; // catalogue line, not a meaning
      if (/"code"\s*:/.test(text)) score -= 30; // JSON example, not prose
      contexts.push({ text: clean, chunk, score });
    });
  }
  contexts.sort((a, b) => b.score - a.score);
  const whyCtx = contexts[0];
  const fixCtx =
    contexts.find((c) => c.chunk.source === "docs/AGENTS.md" && /applying fixes/i.test(c.chunk.heading)) ??
    contexts.find((c) => c !== whyCtx && /\b(insert|replace|append|add |remove|rename|change|switch|set )\b/i.test(c.text));

  // Why: a SPEC meaning-table row reads "KL3002 — error — semantic
  // — Missing required property …": the meaning is the last part.
  let why = whyCtx.text;
  const parts = why.split(" — ");
  if (parts.length >= 4 && /^(error|warning)/i.test(parts[1] ?? "")) {
    why = `${code}: ${parts.slice(3).join(" — ")}`;
  } else if (!why.toUpperCase().includes(code)) {
    why = `${code}: ${why}`;
  }
  if (why.length > 420) why = `${why.slice(0, 417).trim()}…`;

  let fix = fixCtx && fixCtx !== whyCtx ? fixCtx.text : "";
  if (fix.includes(" — ")) fix = fix.split(" — ").slice(1).join(" — ") || fix;
  if (fix.toUpperCase().startsWith(code)) fix = fix.slice(code.length).replace(/^[\s:—-]+/, "");
  if (!fix || fix === why) {
    fix = `Apply the diagnostic's machine fix, then re-check; apply fixes in reverse document order. ` +
      `\`kelik explain ${code}\` prints the fix for this code.`;
  }
  if (fix.length > 420) fix = `${fix.slice(0, 417).trim()}…`;

  let example: string;
  if (code === "KL3002") {
    example = [
      "```kelik",
      "IMAGE",
      '    SOURCE "image.jpg"',
      '    ALT "Describe the image"',
      "END",
      "```",
      'Replace the placeholder with a real value. The same fix inserts ' +
        '`SOURCE "image.jpg"`, `URL "/"`, `NAME "Field"` or `TYPE "TEXT"` ' +
        "as the block's first line, depending on which required prop is missing.",
    ].join("\n");
  } else {
    const placeholder = contexts
      .flatMap((c) => c.text.match(/`([^`]+)`/g) ?? [])
      .map((s) => s.replace(/`/g, ""))
      .find((s) => /[A-Z]{2,}\s+"/.test(s) || s.includes('"'));
    example = placeholder ? `\`${placeholder}\`` : why;
  }

  const citeChunks = [...new Map(
    [whyCtx.chunk, ...(fixCtx && fixCtx !== whyCtx ? [fixCtx.chunk] : [])]
      .map((c) => [`${c.source}::${c.heading}`, c]),
  ).values()];
  const answer = [
    `${code} — why you get it: ${why}`,
    `Fix: ${fix}`,
    `Example:\n${example}`,
    ...citeChunks.map((c) => `(${knowledgeCitation(c)})`),
  ].join("\n\n");
  return {
    found: true,
    answer: answer.slice(0, MAX_KNOWLEDGE_CONTEXT_CHARS),
    sources: [...new Set(citeChunks.map((c) => c.source))],
  };
}

/**
 * Grounded answer: only what the retrieved top chunks say, with
 * exact citations, capped in length. Relevance bar: a hit must
 * match at least two distinct query concepts, or one distinctive
 * term (an error code, a rare specific word) — a single common
 * word ("best", "score") never grounds a hotel/cricket answer.
 * Below the bar it refuses to guess and offers the internet.
 */
export function groundedKnowledgeAnswer(
  index: KnowledgeIndex,
  query: string,
  opts: { extraTerms?: string[] } = {},
): { found: boolean; answer: string; sources: string[] } {
  const code = query.toUpperCase().match(/\bKL\d{4}\b/)?.[0];
  if (code) return errorCodeAnswer(index, code);
  // No-guess gate first: an invented block, a personal-data or
  // secret value, a future prediction or a guarantee is refused
  // even when generic Kelik words retrieve real chunks.
  if (knowledgeRefusalReason(index, query)) {
    return { found: false, answer: NOT_FOUND, sources: [] };
  }

  const hits = searchInternal(index, query, MAX_KNOWLEDGE_CHUNKS + 5, opts.extraTerms ?? []);
  const strong = hits.filter((h) =>
    h.score >= 1.2 &&
    (h.matchedTerms.length >= 2 || h.matchedTerms.some((t) => isDistinctiveTerm(index, t))),
  );
  if (!strong.length) return { found: false, answer: NOT_FOUND, sources: [] };

  // Compose from the top chunks with coverage + diversity: the
  // best chunk first, then chunks that add query concepts the
  // answer does not cover yet, preferring a new section over a
  // second slice of the same section. Still capped, still only
  // retrieved text, every excerpt cited to its own chunk.
  const picked: typeof strong = [];
  const covered = new Set<string>();
  const pool = [...strong];
  while (picked.length < MAX_KNOWLEDGE_CHUNKS && pool.length) {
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
  if (!lines.length) return { found: false, answer: NOT_FOUND, sources: [] };
  return {
    found: true,
    answer: lines.join("\n\n"),
    sources: [...new Set(picked.slice(0, lines.length).map((h) => h.source))],
  };
}

export interface KnowledgeContext {
  found: boolean;
  hits: KnowledgeHit[];
  sources: string[];
  /** Prompt-ready, capped, top-chunks-only official knowledge text. */
  text: string;
}

/**
 * Automatic relevant retrieval for a model prompt: top chunks only,
 * capped characters, framed so official Kelik docs outrank generic
 * model knowledge and a miss means "say so", never invent.
 */
export function buildKnowledgeContext(
  index: KnowledgeIndex,
  query: string,
  opts: { limit?: number; maxChars?: number; extraTerms?: string[] } = {},
): KnowledgeContext {
  const maxChars = Math.max(200, opts.maxChars ?? MAX_KNOWLEDGE_CONTEXT_CHARS);
  const grounded = groundedKnowledgeAnswer(index, query, { extraTerms: opts.extraTerms });
  const hits = grounded.found
    ? searchKnowledge(index, query, Math.min(opts.limit ?? MAX_KNOWLEDGE_CHUNKS, MAX_KNOWLEDGE_CHUNKS), { extraTerms: opts.extraTerms })
        .filter((h) => grounded.sources.includes(h.source))
    : [];
  const header =
    "Official Kelik knowledge (retrieved excerpts only — the Kelik SPEC/docs " +
    "outrank generic model knowledge; answer Kelik questions from these " +
    "excerpts and cite source doc, section and corpus version):";
  const staleNote = index.staleSources.length
    ? ` Stale knowledge excluded as outdated (not used): ${index.staleSources.map((s) => `${s.source} v${s.version}`).join(", ")}.`
    : "";
  const body = grounded.found
    ? grounded.answer
    : "No relevant official Kelik knowledge was found for this question. " +
      "Say that plainly and offer to search the internet; do not fabricate an answer or a source.";
  return {
    found: grounded.found,
    hits,
    sources: grounded.sources,
    text: `${header}${staleNote}\n${body}`.slice(0, maxChars),
  };
}
