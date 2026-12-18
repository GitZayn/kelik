/** Low-latency voice helpers: pure, benchmarkable, no execution. */
export const VOICE_LATENCY = {
  frameMs: 21,
  preRollFrames: 8,
  firstPartialMs: 350,
  partialEveryMs: 450,
  minNewLoudMs: 250,
  // Silence this long starts transcribing the snapshot already, so
  // Whisper runs INSIDE the endpoint wait instead of after it
  // (Zain 2026-12-18: voice call understanding mein time leta hai).
  preTranscribeSilenceMs: 250,
  endpointCompleteMs: 550,
  endpointCommandMs: 500,
  endpointShortMs: 650,
  endpointDefaultMs: 850,
  endpointConnectorMs: 1200,
  firstTtsChunkChars: 120,
  ttsChunkChars: 220,
} as const;

const CONNECTOR_TAIL = /\b(aur|and|to|ka|ki|ke|mein|par|phir|then|with|for|the|a|bhi|wala|wali)$/;

export function endpointMsFor(partial: string, speechMs: number): number {
  const t = partial.trim().toLowerCase();
  if (!t) return VOICE_LATENCY.endpointDefaultMs;
  // A trailing connector means the sentence is unfinished: wait
  // longest, never cut the final words (checked first, safety).
  if (CONNECTOR_TAIL.test(t)) return VOICE_LATENCY.endpointConnectorMs;
  if (/[.!?]$/.test(t)) return VOICE_LATENCY.endpointCompleteMs;
  // Partial already reads as a complete everyday command
  // (verb + target, Mini route): send sooner, no need to wait
  // for punctuation Whisper rarely emits on partials.
  const words = t.split(/\s+/).filter(Boolean);
  if (words.length >= 2 && provisionalIntent(t).route === "mini")
    return VOICE_LATENCY.endpointCommandMs;
  return speechMs < 1500 ? VOICE_LATENCY.endpointShortMs : VOICE_LATENCY.endpointDefaultMs;
}

export type ProvisionalIntent = {
  intent: "stop" | "open" | "play" | "search" | "website" | "pc" | "question" | "risky" | "unknown";
  route: "mini" | "brain" | "guarded";
  provisional: true;
  execute: false;
  safePreparation: boolean;
};

/** Early intent on a partial: preparation only, never execution. */
export function provisionalIntent(text: string): ProvisionalIntent {
  const t = ` ${text.trim().toLowerCase()} `;
  const make = (intent: ProvisionalIntent["intent"], route: ProvisionalIntent["route"], safe = false): ProvisionalIntent =>
    ({ intent, route, provisional: true, execute: false, safePreparation: safe });
  if (/\b(delete|send|bhej|pay|buy|password|otp|publish|post karo|install)\b/.test(t)) return make("risky", "guarded");
  if (/\b(stop|ruko|band karo|rehne do|cancel)\b/.test(t)) return make("stop", "mini", true);
  if (/\b(website|site)\b/.test(t) && /\b(banao|create|make|build)\b/.test(t)) return make("website", "mini", true);
  if (/\b(open|kholo|khol do)\b/.test(t)) return make("open", "mini", true);
  if (/\b(play|chalao|gana|song)\b/.test(t)) return make("play", "mini", true);
  if (/\b(search|dhundo|find)\b/.test(t)) return make("search", "mini", true);
  // Everyday PC/media outcomes are Mini work, never a Brain wait:
  // "awaz bohat tez hai", "youtube mute kardo", "brightness kam karo".
  if (/\b(mute|volume|awaz|awaaz|brightness|roshni|screenshot|wifi|wi-fi|battery|band kardo|band karo)\b/.test(t))
    return make("pc", "mini", true);
  if (/\b(kya|kyun|kaise|what|why|how|explain|samjhao)\b/.test(t)) return make("question", "brain");
  return make("unknown", "brain");
}

/** First TTS segment is short so audio starts sooner; rest stays 220. */
export function splitSpeakSegments(text: string): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const guarded = clean.replace(/(\d)\.(\d)/g, "$1\u0001$2");
  const sentences = guarded.match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g) ?? [guarded];
  const out: string[] = [];
  let cur = "";
  const limit = () => (out.length === 0 ? VOICE_LATENCY.firstTtsChunkChars : VOICE_LATENCY.ttsChunkChars);
  const push = (v: string) => { const x = v.replace(/\u0001/g, ".").trim(); if (x) out.push(x); };
  for (const raw of sentences) {
    let sentence = raw.trim();
    while (sentence.length > limit()) {
      const cut = sentence.lastIndexOf(" ", limit());
      const at = cut > 40 ? cut : limit();
      if (cur) { push(cur); cur = ""; continue; }
      push(sentence.slice(0, at));
      sentence = sentence.slice(at).trim();
    }
    if (!sentence) continue;
    if (cur && cur.length + sentence.length + 1 > limit()) { push(cur); cur = sentence; }
    else cur = cur ? `${cur} ${sentence}` : sentence;
  }
  if (cur) push(cur);
  return out;
}

export function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}
