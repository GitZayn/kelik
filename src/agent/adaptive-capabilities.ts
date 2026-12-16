/**
 * Adaptive capabilities for Kelik (Zain, 2026-12-16):
 * continual & few-shot learning, persistent long-term memory
 * recall, metacognition, native multimodality routing, autonomous
 * tool-use planning, and social/emotional comprehension.
 *
 * Honest limits (never claim more than this):
 * - Few-shot here means learning a named skill from a handful of
 *   user-approved examples stored on the user's own PC, recalled by
 *   similarity. It is NOT retraining a neural network live, and it
 *   does not make Kelik generally smarter — only better at that
 *   taught skill. A forgetting guard rejects an update that breaks
 *   previously taught skills (rehearsal probes), so new learning
 *   does not silently wipe old learning.
 * - Long-term memory already exists (long-memory.ts, consent OFF by
 *   default, per-item approval). This module adds relevance-ranked
 *   recall + consolidation on top; it never bypasses consent.
 * - Metacognition is explicit confidence accounting (sources,
 *   memory hits, contradictions, staleness) that chooses between
 *   answering, caveating, searching, using a tool or asking the
 *   user. It is not self-awareness.
 * - Multimodality is routed, not a unified world model: text,
 *   voice in/out, image in (needs a vision-capable brain), image
 *   out and code are real; video understanding/generation and
 *   spatial/3D are NOT supported and are refused honestly with the
 *   nearest real alternative (screenshot frames / still image).
 * - Agency is planned tool use inside Kelik + Chrome/Kelik Browser
 *   with permission gates and a verify step. No robotics, no
 *   installed-PC-app control in this version, risky actions
 *   (send/pay/delete/post/buy) always need approval.
 * - Social/emotional reading builds on emotion.ts (mood) and adds
 *   intent + unspoken constraints (hurry, budget, privacy, "don't
 *   ask", short reply). It reads words, not minds; when unsure it
 *   says so instead of guessing a feeling.
 */
import { readMood, type Mood } from "./emotion.js";
import {
  isExpiredLongMemoryItem,
  type LongMemoryItem,
  type LongMemoryState,
} from "./long-memory.js";

export const CAPABILITY_LIMITS: string[] = [
  "Few-shot learning stores user-approved examples on this PC and recalls them by similarity; it is not live neural-network training.",
  "Long-term memory is off by default and every item needs approval; Kelik does not silently remember everything.",
  "Confidence checks are explicit accounting of sources and gaps, not self-awareness.",
  "Text, voice, image and code are supported; video and spatial/3D understanding are not — Kelik will say so and offer the nearest real alternative.",
  "Tool use runs inside Kelik and Chrome/Kelik Browser with approval for risky actions; no robotics and no installed-app control yet.",
  "Mood and intent are read from words only; Kelik never claims to be human or to truly feel.",
];

const STOP = new Set("the a an and or of to in on for with is are was were be been it its this that i you he she we they my your our me him her us them do does did can could will would should please karo kar do hai hain mein main ka ki ke ko se par per aur ya bhi nahi nhi".split(" "));
export function capabilityTokens(text: string): string[] {
  return [...new Set(String(text ?? "").toLowerCase().replace(/[^a-z0-9\u0600-\u06FF\s]/g, " ").split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w)))];
}
/** 0..1 similarity: Jaccard blended with containment of the smaller set. */
export function textSimilarity(a: string, b: string): number {
  const A = new Set(capabilityTokens(a)), B = new Set(capabilityTokens(b));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  if (!inter) return 0;
  const jaccard = inter / (A.size + B.size - inter);
  const containment = inter / Math.min(A.size, B.size);
  return Math.round((0.5 * jaccard + 0.5 * containment) * 1000) / 1000;
}

/* ------------------------------------------------------------------ */
/* Continual & few-shot learning                                       */
/* ------------------------------------------------------------------ */

export interface SkillExample { input: string; output: string; at: number }
export interface LearnedSkill { name: string; examples: SkillExample[]; version: number; updatedAt: number }
export interface SkillStore { consent: boolean; skills: LearnedSkill[] }
export const MAX_SKILLS = 100;
export const MAX_EXAMPLES_PER_SKILL = 50;

export const defaultSkillStore = (): SkillStore => ({ consent: false, skills: [] });

export function normalizeSkillStore(input: unknown): SkillStore {
  const s = (input ?? {}) as Record<string, any>;
  return {
    consent: s.consent === true,
    skills: Array.isArray(s.skills)
      ? s.skills.filter((k: any) => k && typeof k.name === "string" && k.name.trim()).slice(0, MAX_SKILLS).map((k: any) => ({
          name: String(k.name).slice(0, 80),
          version: Math.max(1, Math.floor(Number(k.version) || 1)),
          updatedAt: Number(k.updatedAt) || 0,
          examples: Array.isArray(k.examples)
            ? k.examples.filter((e: any) => e && typeof e.input === "string" && typeof e.output === "string" && e.input.trim() && e.output.trim())
                .slice(0, MAX_EXAMPLES_PER_SKILL)
                .map((e: any) => ({ input: String(e.input).slice(0, 500), output: String(e.output).slice(0, 1000), at: Number(e.at) || 0 }))
            : [],
        }))
      : [],
  };
}

/**
 * Learn (or extend) a skill from a handful of examples. Consent +
 * explicit approval required, exactly like long-term memory.
 * Examples merge and dedupe; older examples are kept (continual),
 * capped per skill with the newest retained.
 */
export function learnSkill(
  store: SkillStore,
  name: string,
  examples: { input: string; output: string }[],
  opts: { approved: boolean; at?: number },
): { store: SkillStore; learned: boolean; reason?: string; exampleCount?: number } {
  if (!store.consent) return { store, learned: false, reason: "Skill learning is off. Turn it on in Settings first." };
  if (!opts.approved) return { store, learned: false, reason: "Not learned — you didn't approve teaching this." };
  const cleanName = String(name ?? "").trim().slice(0, 80);
  const clean = (examples ?? []).filter((e) => e?.input?.trim() && e?.output?.trim())
    .map((e) => ({ input: e.input.trim().slice(0, 500), output: e.output.trim().slice(0, 1000), at: opts.at ?? 0 }));
  if (!cleanName) return { store, learned: false, reason: "Give the skill a name first." };
  if (!clean.length) return { store, learned: false, reason: "Show me at least one example to learn from." };
  const existing = store.skills.find((k) => k.name.toLowerCase() === cleanName.toLowerCase());
  if (!existing && store.skills.length >= MAX_SKILLS) return { store, learned: false, reason: `Skill store is full (${MAX_SKILLS}). Delete an old skill first.` };
  const merged = [...(existing?.examples ?? [])];
  for (const e of clean) {
    if (!merged.some((m) => m.input.toLowerCase() === e.input.toLowerCase())) merged.push(e);
  }
  const kept = merged.slice(-MAX_EXAMPLES_PER_SKILL);
  const skill: LearnedSkill = { name: existing?.name ?? cleanName, examples: kept, version: (existing?.version ?? 0) + 1, updatedAt: opts.at ?? 0 };
  const skills = existing ? store.skills.map((k) => (k === existing ? skill : k)) : [...store.skills, skill];
  return { store: { consent: true, skills }, learned: true, exampleCount: kept.length };
}

export interface SkillRecall { skill: string; example: SkillExample; score: number }
/** Best taught example for a new input, or null below threshold. */
export function recallSkill(store: SkillStore, query: string, threshold = 0.34): SkillRecall | null {
  if (!store.consent) return null;
  let best: SkillRecall | null = null;
  for (const skill of store.skills) {
    for (const example of skill.examples) {
      const score = textSimilarity(query, example.input);
      if (score >= threshold && (!best || score > best.score)) best = { skill: skill.name, example, score };
    }
  }
  return best;
}

export interface SkillProbe { query: string; expectSkill: string }
export interface ForgettingReport { accept: boolean; before: number; after: number; regressions: SkillProbe[] }
/**
 * Anti-forgetting guard: rehearsal probes for previously taught
 * skills must still recall correctly after an update. Any probe
 * that passed before and fails after rejects the update.
 */
export function forgettingGuard(before: SkillStore, after: SkillStore, probes: SkillProbe[]): ForgettingReport {
  const pass = (store: SkillStore, p: SkillProbe) => recallSkill(store, p.query)?.skill.toLowerCase() === p.expectSkill.toLowerCase();
  const regressions = probes.filter((p) => pass(before, p) && !pass(after, p));
  const acc = (store: SkillStore) => (probes.length ? probes.filter((p) => pass(store, p)).length / probes.length : 1);
  return { accept: regressions.length === 0, before: acc(before), after: acc(after), regressions };
}

/** Learn with the forgetting guard: a breaking update is refused whole. */
export function learnSkillSafely(
  store: SkillStore,
  name: string,
  examples: { input: string; output: string }[],
  probes: SkillProbe[],
  opts: { approved: boolean; at?: number },
): { store: SkillStore; learned: boolean; reason?: string; guard?: ForgettingReport } {
  const attempt = learnSkill(store, name, examples, opts);
  if (!attempt.learned) return attempt;
  const guard = forgettingGuard(store, attempt.store, probes);
  if (!guard.accept) {
    return { store, learned: false, guard, reason: `Not learned — it would break ${guard.regressions.length} previously taught skill check(s) (${guard.regressions.map((r) => r.expectSkill).join(", ")}). Old skills kept.` };
  }
  return { ...attempt, guard };
}

export const forgetSkill = (store: SkillStore, name: string): SkillStore =>
  ({ ...store, skills: store.skills.filter((k) => k.name.toLowerCase() !== String(name).toLowerCase()) });

/* ------------------------------------------------------------------ */
/* Persistent long-term memory: relevance recall + consolidation       */
/* ------------------------------------------------------------------ */

export interface MemoryRecall { item: LongMemoryItem; score: number }
/**
 * Recall the memories relevant to this message (not the whole
 * store), ranked by wording overlap with a small recency boost.
 * Consent off or expired episodic items are never returned.
 */
export function recallLongMemory(
  state: LongMemoryState,
  query: string,
  opts: { limit?: number; now?: number } = {},
): MemoryRecall[] {
  if (!state.consent) return [];
  const now = opts.now ?? Date.now();
  const limit = Math.max(1, Math.min(20, opts.limit ?? 5));
  return state.items
    .filter((i) => !isExpiredLongMemoryItem(i, now, state.retentionDays))
    .map((item) => {
      const sim = textSimilarity(query, item.text);
      const ageDays = item.at > 0 ? Math.max(0, (now - item.at) / 86400000) : 365;
      const recency = 0.05 / (1 + ageDays / 30);
      return { item, score: Math.round((sim + (sim > 0 ? recency : 0)) * 1000) / 1000 };
    })
    .filter((r) => r.score > 0.05)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Merge near-duplicate memories, keeping the longer/newer wording. */
export function consolidateLongMemory(state: LongMemoryState): { state: LongMemoryState; removed: LongMemoryItem[] } {
  const kept: LongMemoryItem[] = [];
  const removed: LongMemoryItem[] = [];
  for (const item of state.items) {
    const dupIdx = kept.findIndex((k) => k.kind === item.kind && textSimilarity(k.text, item.text) >= 0.85);
    if (dupIdx === -1) { kept.push(item); continue; }
    const existing = kept[dupIdx] as LongMemoryItem;
    const winner = item.text.length > existing.text.length || item.at > existing.at ? item : existing;
    removed.push(winner === item ? existing : item);
    kept[dupIdx] = winner;
  }
  return { state: { ...state, items: kept }, removed };
}

/* ------------------------------------------------------------------ */
/* Metacognition: know what you don't know                             */
/* ------------------------------------------------------------------ */

export type KnowledgeLevel = "known" | "likely" | "uncertain" | "unknown";
export type KnowledgeAction = "answer" | "answer-with-caveat" | "search" | "use-tool" | "ask-user";
export interface KnowledgeAssessment {
  level: KnowledgeLevel;
  confidence: number; // 0..1
  action: KnowledgeAction;
  gaps: string[];
  guidance: string;
}
export function assessKnowledge(input: {
  topic: string;
  /** Independent sources that agree. */
  agreeingSources?: number;
  /** Sources/memory that disagree with each other. */
  contradictions?: number;
  /** Relevant long-term memory hits. */
  memoryHits?: number;
  /** A tool can check this directly (browser, file, calculator…). */
  checkableByTool?: boolean;
  /** Only the user can know this (their preference, password, plan). */
  onlyUserKnows?: boolean;
  /** Age of the newest evidence, in days. */
  evidenceAgeDays?: number;
  /** Facts that change fast (prices, news, versions, scores). */
  fastChanging?: boolean;
}): KnowledgeAssessment {
  const gaps: string[] = [];
  let confidence = 0.25;
  const sources = Math.max(0, input.agreeingSources ?? 0);
  const contradictions = Math.max(0, input.contradictions ?? 0);
  if (sources >= 3) confidence += 0.55;
  else if (sources === 2) confidence += 0.45;
  else if (sources === 1) confidence += 0.28;
  else gaps.push("no source checked yet");
  if ((input.memoryHits ?? 0) > 0) confidence += 0.12;
  if (contradictions > 0) { confidence -= 0.22 * Math.min(2, contradictions); gaps.push(`${contradictions} contradicting source(s)`); }
  if (input.fastChanging && (input.evidenceAgeDays ?? 0) > 7) { confidence -= 0.2; gaps.push("evidence may be stale for a fast-changing fact"); }
  if (input.onlyUserKnows) gaps.push("only the user knows this");
  confidence = Math.max(0.02, Math.min(0.98, Math.round(confidence * 100) / 100));
  const level: KnowledgeLevel = confidence >= 0.8 ? "known" : confidence >= 0.55 ? "likely" : confidence >= 0.35 ? "uncertain" : "unknown";
  let action: KnowledgeAction;
  if (input.onlyUserKnows) action = "ask-user";
  else if (level === "known") action = "answer";
  else if (level === "likely" && !input.fastChanging) action = "answer-with-caveat";
  else if (input.checkableByTool) action = "use-tool";
  else action = "search";
  const guidance =
    action === "answer" ? "Answer directly; the evidence is strong."
    : action === "answer-with-caveat" ? "Answer, but say plainly what is not fully confirmed."
    : action === "ask-user" ? "Ask the user — guessing this would be inventing it."
    : action === "use-tool" ? "Check with a tool before answering; do not guess."
    : "Look it up first and answer with a source; do not guess.";
  return { level, confidence, action, gaps, guidance };
}

export interface MistakeNote { what: string; cause: string; lesson: string; at: number }
export const MAX_MISTAKES = 200;
/** Record a mistake + its lesson so the same failure is not repeated. */
export function recordMistake(log: MistakeNote[], note: Omit<MistakeNote, "at">, at = 0): MistakeNote[] {
  const clean = { what: String(note.what ?? "").trim().slice(0, 300), cause: String(note.cause ?? "").trim().slice(0, 300), lesson: String(note.lesson ?? "").trim().slice(0, 300), at };
  if (!clean.what || !clean.lesson) return log;
  if (log.some((m) => m.what.toLowerCase() === clean.what.toLowerCase())) return log;
  return [...log, clean].slice(-MAX_MISTAKES);
}
/** The lesson most relevant to a new situation, if one was learned. */
export function lessonFor(log: MistakeNote[], situation: string, threshold = 0.3): MistakeNote | null {
  let best: { note: MistakeNote; score: number } | null = null;
  for (const note of log) {
    const score = Math.max(textSimilarity(situation, note.what), textSimilarity(situation, note.cause));
    if (score >= threshold && (!best || score > best.score)) best = { note, score };
  }
  return best?.note ?? null;
}

/* ------------------------------------------------------------------ */
/* Native multimodality routing (honest registry)                      */
/* ------------------------------------------------------------------ */

export type Modality = "text" | "voice" | "image" | "code" | "video" | "spatial";
export interface ModalitySupport { input: boolean; output: boolean; note: string }
export const MODALITY_SUPPORT: Record<Modality, ModalitySupport> = {
  text: { input: true, output: true, note: "English, Roman Urdu and Urdu script." },
  voice: { input: true, output: true, note: "Mic listening + spoken replies; voice-only call, no camera." },
  image: { input: true, output: true, note: "Reading a photo needs a vision-capable brain connected; Kelik can also generate/paint images." },
  code: { input: true, output: true, note: "Reads, writes and runs code inside Kelik projects." },
  video: { input: false, output: false, note: "Not supported yet. Nearest real alternative: screenshot frames from a video, or a still image." },
  spatial: { input: false, output: false, note: "Not supported yet. Nearest real alternative: a 2D layout/image description." },
};
export interface ModalityRoute { plan: string[]; unsupported: Modality[]; honestMessage: string }
export function routeModalities(parts: { kind: Modality; direction: "input" | "output" }[]): ModalityRoute {
  const plan: string[] = [];
  const unsupported: Modality[] = [];
  for (const part of parts ?? []) {
    const support = MODALITY_SUPPORT[part.kind];
    if (!support) continue;
    if (support[part.direction]) plan.push(`${part.direction === "input" ? "Read" : "Produce"} ${part.kind}: ${support.note}`);
    else if (!unsupported.includes(part.kind)) unsupported.push(part.kind);
  }
  const honestMessage = unsupported.length
    ? `Kelik cannot do ${unsupported.join(" or ")} yet. ${unsupported.map((m) => MODALITY_SUPPORT[m].note).join(" ")}`
    : "";
  return { plan, unsupported, honestMessage };
}

/* ------------------------------------------------------------------ */
/* Autonomous tool use & agency (permission-gated planning)            */
/* ------------------------------------------------------------------ */

export interface ToolSpec { name: string; description: string; keywords?: string[]; risky?: boolean }
export interface ToolStep { tool: string; purpose: string; needsApproval: boolean; verify: string }
export interface ToolPlan { steps: ToolStep[]; gap: string | null; guidance: string }
const RISKY_VERBS = /\b(send|pay|payment|delete|remove|post|publish|buy|purchase|checkout|transfer|bhejo|bhej do|ada karo|delete karo|post karo|kharido)\b/i;
/**
 * Plan end-to-end tool use for a goal: match tools by wording,
 * gate risky steps behind approval, and always end with a verify
 * step. No matching tool = an honest gap, never a fake plan.
 * Scope: Kelik + Chrome/Kelik Browser tools only — no robotics,
 * no installed-app control in this version.
 */
export function planToolUse(goal: string, tools: ToolSpec[], opts: { maxSteps?: number } = {}): ToolPlan {
  const maxSteps = Math.max(1, Math.min(12, opts.maxSteps ?? 8));
  const goalTokens = new Set(capabilityTokens(goal));
  const riskyGoal = RISKY_VERBS.test(String(goal ?? ""));
  const matched = (tools ?? [])
    .map((tool) => {
      const words = new Set([...capabilityTokens(tool.name), ...capabilityTokens(tool.description), ...(tool.keywords ?? []).flatMap((k) => capabilityTokens(k))]);
      let hits = 0;
      for (const w of goalTokens) if (words.has(w)) hits++;
      return { tool, hits };
    })
    .filter((m) => m.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, maxSteps - 1);
  if (!matched.length) {
    return { steps: [], gap: "No available tool matches this goal.", guidance: "Say plainly that Kelik has no tool for this yet, and offer the nearest thing it can do. Never fake it." };
  }
  const steps: ToolStep[] = matched.map(({ tool }) => ({
    tool: tool.name,
    purpose: tool.description,
    needsApproval: Boolean(tool.risky) || riskyGoal,
    verify: `Check the visible result of ${tool.name} before claiming it worked.`,
  }));
  steps.push({ tool: "verify", purpose: "Confirm the goal actually happened on screen/in the result.", needsApproval: false, verify: "Result seen and matches the goal; otherwise retry from the failed step, never from step one." });
  return {
    steps,
    gap: null,
    guidance: riskyGoal
      ? "Risky action in this goal: stop for the user's approval before the risky step, then verify."
      : "Work step by step with a visible mouse, verify each step, and stop honestly if blocked.",
  };
}

/* ------------------------------------------------------------------ */
/* Social & emotional comprehension                                    */
/* ------------------------------------------------------------------ */

export type SocialIntent = "request" | "venting" | "complaint" | "joke" | "thanks" | "urgent" | "decision-help" | "chat";
export interface SocialCues {
  intent: SocialIntent;
  mood: Mood;
  constraints: { hurry: boolean; budget: boolean; privacy: boolean; noQuestions: boolean; shortReply: boolean; formal: boolean };
  guidance: string;
}
/** Read intent + unspoken constraints from the user's words (EN + Roman Urdu). */
export function readSocialCues(text: string): SocialCues {
  const t = String(text ?? "");
  const low = t.toLowerCase();
  const mood = readMood(t).mood;
  const constraints = {
    hurry: /\b(jaldi|quick|fast|asap|urgent|abhi|foran|hurry|deadline)\b/i.test(low),
    budget: /\b(sasta|cheap|budget|kam paisay|paisay nahi|free|discount|mehnga|expensive)\b/i.test(low),
    privacy: /\b(private|secret|kisi ko na batana|don't tell|dont tell|confidential|personal hai)\b/i.test(low),
    noQuestions: /\b(sawal na pooch|mat pooch|don't ask|dont ask|no questions|bas kar do|seedha kar do)\b/i.test(low),
    shortReply: /\b(short|chota jawab|mukhtasar|one line|ek line|brief)\b/i.test(low),
    formal: /\b(aap|janab|sir|madam|please kindly|meherbani farma)\b/i.test(low),
  };
  let intent: SocialIntent = "chat";
  if (constraints.hurry || /\b(emergency|bohat zaroori)\b/i.test(low)) intent = "urgent";
  else if (/\b(gussa|naraz|bakwas|bekar|useless|frustrat|tang aa gaya|pareshan kar diya)\b/i.test(low)) intent = "complaint";
  else if (/\b(dil udaas|udaas hun|thak gaya|thak gayi|rona|akela|feel sad|feel lonely|tension hai|pareshan hun)\b/i.test(low)) intent = "venting";
  else if (/\b(joke|hasao|mazaq|latifa|funny)\b/i.test(low)) intent = "joke";
  else if (/\b(shukriya|thanks|thank you|meherbani|jazakallah)\b/i.test(low)) intent = "thanks";
  else if (/\b(kya karun|kya karna chahiye|should i|which is better|konsa behtar|raaye|opinion|decide)\b/i.test(low)) intent = "decision-help";
  else if (/\b(karo|kar do|kholo|banao|likho|dhundo|batao|please|can you|could you|make|open|create|find|write)\b/i.test(low)) intent = "request";
  const notes: string[] = [];
  if (intent === "venting") notes.push("They are venting: listen first, empathy before solutions, no jokes.");
  if (intent === "complaint") notes.push("They are unhappy with Kelik: plain sorry, own it, fix it — no excuses.");
  if (intent === "urgent") notes.push("Time matters: act first, keep words minimal, report the result.");
  if (intent === "decision-help") notes.push("They want a recommendation: give one clear pick with the reason, not a menu.");
  if (constraints.budget) notes.push("Money is tight: lead with the cheapest honest option, state costs plainly.");
  if (constraints.privacy) notes.push("This is private: keep it on this PC/chat, never share it elsewhere.");
  if (constraints.noQuestions) notes.push("They said no questions: decide sensibly and do it; ask only if truly blocked.");
  if (constraints.shortReply) notes.push("Keep the reply short.");
  if (constraints.formal) notes.push("Use a respectful tone.");
  return { intent, mood, constraints, guidance: notes.join(" ") };
}

/**
 * Guidance pack for the brain: social cues + metacognition when the
 * user signals uncertainty. Empty when nothing special applies, so
 * ordinary commands are unchanged.
 */
export function adaptiveGuidance(text: string): string {
  const cues = readSocialCues(text);
  const parts: string[] = [];
  if (cues.guidance) parts.push(`Social read: ${cues.guidance}`);
  if (/\b(shayad|maybe|not sure|pata nahi|maloom nahi|confused|samajh nahi|i don't know|dont know)\b/i.test(String(text ?? ""))) {
    parts.push("Metacognition: uncertainty is in play — separate what is known from what is guessed, check with a source/tool or ask one clear question; never present a guess as a fact.");
  }
  return parts.join("\n");
}
