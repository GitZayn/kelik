/**
 * Web answers (3.20.43): when Kelik has no answer or does not
 * understand a clear question, it searches the internet and
 * answers in simple words with the source — instead of
 * "I don't know". No API key needed: DuckDuckGo Lite HTML
 * first, Wikipedia summary as fallback. If nothing is found,
 * Kelik says so honestly. Unclear speech still gets a
 * clarification first (voice-interface); this is only for
 * clear questions Kelik lacks knowledge for. Kelik Mini
 * routes; an external model, when configured, already answers
 * through the agent path before this is reached.
 */

export interface WebAnswer {
  ok: boolean;
  answer: string;
  sourceName?: string;
  sourceUrl?: string;
}

type FetchImpl = (url: string, init?: { headers?: Record<string, string> }) =>
  Promise<{ ok: boolean; status: number; text(): Promise<string>; json(): Promise<unknown> }>;

/** Is this a clear knowledge question (not a PC command)? */
export function isKnowledgeQuestion(raw: string): boolean {
  const t = String(raw ?? "").trim().toLowerCase().replace(/^(hey |hi )?(kelik[, ]*)/, "");
  if (/\b(open|close|play|search for|google|click|scroll|type|create|make a website|band karo|kholo|chalao)\b/.test(t)) return false;
  return /^(what|who|when|where|why|how|which|is|are|was|were|do|does|did|can|could|tell me|explain|kya|kaun|kab|kahan|kyun|kaise)\b/.test(t)
    || /\b(kya hai|kaun hai|kab hai|batao|samjhao)\b/.test(t)
    || t.endsWith("?");
}

function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Parse DuckDuckGo Lite results: first title/snippet/link. */
export function parseDuckResults(html: string): { title: string; snippet: string; url: string }[] {
  const out: { title: string; snippet: string; url: string }[] = [];
  const linkRe = /<a[^>]+class=['"]result-link['"][^>]+href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
  const snipRe = /<td[^>]+class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/gi;
  const snippets = [...html.matchAll(snipRe)].map((m) => stripTags(m[1] ?? ""));
  let i = 0;
  for (const m of html.matchAll(linkRe)) {
    let url = m[1] ?? "";
    const uddg = /[?&]uddg=([^&]+)/.exec(url);
    if (uddg) { try { url = decodeURIComponent(uddg[1] ?? ""); } catch { /* keep */ } }
    out.push({ title: stripTags(m[2] ?? ""), snippet: snippets[i] ?? "", url });
    i += 1;
    if (out.length >= 3) break;
  }
  return out;
}

function simpleAnswer(query: string, results: { title: string; snippet: string; url: string }[]): WebAnswer {
  const best = results.find((r) => r.snippet.length > 40) ?? results[0];
  if (!best) {
    return {
      ok: false,
      answer: `I searched the internet for "${query}" but I could not find a clear answer. Try asking in different words, or say "search ${query}" and I will open the results in Kelik Browser.`,
    };
  }
  let host = best.url;
  try { host = new URL(best.url).hostname.replace(/^www\./, ""); } catch { /* keep */ }
  const snippet = best.snippet.replace(/\s+/g, " ").slice(0, 420);
  return {
    ok: true,
    answer: `${snippet} (Source: ${host} — ${best.url})`,
    sourceName: host,
    sourceUrl: best.url,
  };
}

/** Search the web (no key) and answer in simple words + source. */
export async function answerFromWeb(
  query: string,
  options: { fetchImpl?: FetchImpl; timeoutMs?: number } = {},
): Promise<WebAnswer> {
  const q = String(query ?? "").trim().replace(/^(hey |hi )?(kelik[, ]*)/i, "");
  if (!q) return { ok: false, answer: "Ask me a question and I will search the internet for the answer." };
  const fetchImpl = options.fetchImpl || (globalThis.fetch as unknown as FetchImpl);
  const timeoutMs = options.timeoutMs ?? 12_000;
  const withTimeout = <T,>(p: Promise<T>): Promise<T> => Promise.race([
    p,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), timeoutMs)),
  ]);
  try {
    const res = await withTimeout(fetchImpl(
      `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(q)}`,
      { headers: { "user-agent": "Kelik/3.20.43 (local voice assistant)" } },
    ));
    if (res.ok) {
      const results = parseDuckResults(await res.text());
      if (results.length) return simpleAnswer(q, results);
    }
  } catch { /* fall through to Wikipedia */ }
  try {
    const title = encodeURIComponent(q.replace(/\?+$/, "").trim());
    const res = await withTimeout(fetchImpl(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${title}`,
      { headers: { "user-agent": "Kelik/3.20.43 (local voice assistant)" } },
    ));
    if (res.ok) {
      const data = await res.json() as { extract?: string; content_urls?: { desktop?: { page?: string } } };
      if (data.extract) {
        const url = data.content_urls?.desktop?.page ?? "https://en.wikipedia.org";
        return {
          ok: true,
          answer: `${data.extract.slice(0, 420)} (Source: Wikipedia — ${url})`,
          sourceName: "Wikipedia",
          sourceUrl: url,
        };
      }
    }
  } catch { /* honest not-found below */ }
  return {
    ok: false,
    answer: `I searched the internet for "${q}" but I could not find a clear answer. Check your internet connection, or ask in different words.`,
  };
}
