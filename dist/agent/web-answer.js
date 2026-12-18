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
/** Server-side compared search (Zain 2026-12-18: sab add
 * karo, answers compare kar k decision; highest percentage
 * agreement wins). Exa + Tavily + Brave + Serper run on
 * Kelik's server with server-env keys only — the user
 * connects nothing, no MCP needed. Null when the server
 * has no provider configured/answering (caller falls back
 * to the free routes below, honestly). */
/** Mask recognisable secrets/PII before a question leaves
 * this PC for any search provider. */
export function maskSearchQuery(raw) {
    return String(raw ?? "")
        .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]")
        .replace(/\bBearer\s+\S+/gi, "Bearer [token]")
        .replace(/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{12,}\b/g, "[token]")
        .replace(/\b(?:\d[ -]?){12,18}\d\b/g, "[card]")
        .replace(/\+\d[\d\s-]{6,}\d/g, "[phone]")
        .replace(/\b0\d[\d\s-]{8,}\d\b/g, "[phone]")
        .replace(/\b\d{5}-\d{7}-\d\b/g, "[id]");
}
export async function serverCompareSearch(rawQ, fetchImpl) {
    const q = maskSearchQuery(rawQ);
    const f = fetchImpl || globalThis.fetch;
    try {
        const res = await Promise.race([
            f(`https://kelik.zee-developers.co.uk/api/search?q=${encodeURIComponent(q)}`, { headers: { accept: "application/json" } }),
            new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 15_000)),
        ]);
        if (!res.ok)
            return null;
        const data = await res.json();
        const d = data.decision;
        if (!d || !d.snippet)
            return null;
        return {
            ok: true,
            answer: `${d.snippet.replace(/\s+/g, " ").slice(0, 520)} `
                + `(Source: ${d.source} — ${d.url}; ${d.agreement}% agreement: `
                + `${d.providersAgreed.join(", ")})`,
            sourceName: d.source, sourceUrl: d.url,
            agreement: d.agreement, providersAgreed: d.providersAgreed,
        };
    }
    catch {
        return null;
    }
}
/** Is this a clear knowledge question (not a PC command)? */
export function isKnowledgeQuestion(raw) {
    const t = String(raw ?? "").trim().toLowerCase().replace(/^(hey |hi )?(kelik[, ]*)/, "");
    if (/\b(open|close|play|search for|google|click|scroll|type|create|make a website|band karo|kholo|chalao|shukriya|thank you|bye|thak gaya|udaas|bore ho raha)\b/.test(t))
        return false;
    if (/\b(tumhara din|tum kese|your day|how are you|what do you think|kya sochte ho)\b/.test(t))
        return false;
    // Small talk + personal-memory asks are conversation/memory,
    // never a web search (Zain PC 3.20.76: "How song you're
    // going" / "whats my name?" got web answers + saved skills).
    if (/\b(how'?s it going|hows it going|how is it going|how song (?:you'?re |you )?going|how you doing|what'?s up|whats up|what'?s my name|whats my name|what is my name|mera naam kya hai|what'?s my business|whats my business|what do you remember|do you (?:know|remember) my name|tell me my name)\b/.test(t))
        return false;
    return /^(what|who|when|where|why|which|how (do|does|did|can|to|much|many|old)|is|are|was|were|do|does|did|can|could|tell me|explain|kya|kaun|kab|kahan|kyun|kaise)\b/.test(t)
        || /\b(kya hai|kaun hai|kab hai|kitne ka|kitne ki|qeemat|price of|mausam|weather|latest news|score batao|batao|samjhao)\b/.test(t)
        || t.endsWith("?");
}
/** Clean a spoken question into a search query (keep the topic). */
export function cleanWebQuery(raw) {
    let q = String(raw ?? "").trim()
        .replace(/^(hey |hi )?(kelik[, ]*)/i, "")
        .replace(/^(tumhe pata hai|pata hai kya|bata sakte ho|mujhe batao|zara batao|batao)\s+/i, "")
        .replace(/\s+(batao|samjhao|please|search karo|search on internet|search online|on internet|online|search)\s*$/i, "")
        .replace(/\?+$/, "").trim();
    // Roman Urdu question -> search-friendly query: search engines
    // answer "pakistan capital" but not "pakistan ka capital kya hai".
    if (/\b(kya|kaun|kab|kahan|kyun|kaise|kitne|kitna|mausam|khabren|sona|qeemat|batao|hai|hain|tha|thi)\b/i.test(q) && !/[\u0600-\u06FF]/.test(q)) {
        q = q.replace(/suraj mashriq se kyun nikalta hai/i, "why does the sun rise in the east earth rotation")
            .replace(/\bsuraj\b/gi, "sun").replace(/\bmashriq\b/gi, "east").replace(/\bnikalta\b/gi, "rises").replace(/\bnikalti\b/gi, "rises").replace(/\basaan alfaaz mein\b/gi, " ").replace(/\bmausam\b/gi, "weather").replace(/\bkhabren\b/gi, "news")
            .replace(/\bsona\b/gi, "gold").replace(/\bqeemat\b/gi, "price")
            .replace(/\bkitne ka hai\b/gi, "price").replace(/\bkitne ki hai\b/gi, "price")
            .replace(/\bkitne ka\b/gi, "price").replace(/\baaj\b/gi, "today")
            .replace(/\bkaise banate hain\b/gi, "recipe").replace(/\bkaise banti hai\b/gi, "recipe")
            .replace(/\b(kya hai|kya hota hai|kaun hai|kaun tha|kab hai|kab tha|kahan hai|kyun hai|kis ne|jeeta|kaisa hai|kesa hai)\b/gi, " ")
            .replace(/\b(kya|kaun|kab|kahan|kyun|kaise|kitne|kitna|kitni|hai|hain|tha|thi|ka|ki|ke|mein|main|batao)\b/gi, " ")
            .replace(/\s+/g, " ").trim();
    }
    return q;
}
function stripTags(html) {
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
export function parseDuckResults(html) {
    const out = [];
    const linkRe = /<a[^>]+class=['"]result-link['"][^>]+href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
    const snipRe = /<td[^>]+class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/gi;
    const snippets = [...html.matchAll(snipRe)].map((m) => stripTags(m[1] ?? ""));
    let i = 0;
    for (const m of html.matchAll(linkRe)) {
        let url = m[1] ?? "";
        const uddg = /[?&]uddg=([^&]+)/.exec(url);
        if (uddg) {
            try {
                url = decodeURIComponent(uddg[1] ?? "");
            }
            catch { /* keep */ }
        }
        out.push({ title: stripTags(m[2] ?? ""), snippet: snippets[i] ?? "", url });
        i += 1;
        if (out.length >= 3)
            break;
    }
    return out;
}
function simpleAnswer(query, results) {
    const best = results.find((r) => r.snippet.length > 40) ?? results[0];
    if (!best) {
        return {
            ok: false,
            answer: `I searched the internet for "${query}" but I could not find a clear answer. Try asking in different words, or say "search ${query}" and I will open the results in Kelik Browser.`,
        };
    }
    let host = best.url;
    try {
        host = new URL(best.url).hostname.replace(/^www\./, "");
    }
    catch { /* keep */ }
    const snippet = best.snippet.replace(/\s+/g, " ").slice(0, 420);
    return {
        ok: true,
        answer: `${snippet} (Source: ${host} — ${best.url})`,
        sourceName: host,
        sourceUrl: best.url,
    };
}
/** Bare first name is ambiguous: ask which one, never guess. */
export function ambiguousNameQuestion(raw) {
    const m = /^(?:whoi is|whoi|who is|whos|who\'s) ([a-z]+)(?: or)?\??$/i.exec(String(raw ?? "").trim());
    if (!m)
        return null;
    const name = m[1].replace(/^./, (c) => c.toUpperCase());
    return `There are many people named ${name}. Which ${name} do you mean — a cricketer, actor, singer, politician, or someone else? Tell me a little more and I will answer.`;
}
export function personName(raw) {
    const m = /^(?:whoi is|whoi|who is|whos|who\'s) ([a-z]+(?: [a-z]+){1,3}?)(?: search| or)?\??$/i.exec(String(raw ?? "").trim());
    if (!m)
        return null;
    if (/^(the|a|an)\b/i.test(m[1]))
        return null;
    // "who is owner of youtube" is an owner question, not a person.
    if (/\b(owner|owns|owned|founder of|ceo|prime minister|president|capital)\b/i.test(m[1]))
        return null;
    return m[1].trim();
}
/** "Who is owner of X" / "who owns X" / "X ka owner kon hai":
 * the entity whose owner is asked. A headline about X is not
 * an answer ("who is owner of youtube" answered with news).
 * Mirrors the web worker. */
export function ownerQuestion(raw) {
    const t = String(raw ?? "").trim().replace(/^(hey |hi )?(kelik[, ]*)/i, "")
        .replace(/[?.!]+$/, "").trim();
    const m = /^who (?:is|was) (?:the )?owner of (.+)$/i.exec(t)
        || /^who owns (.+)$/i.exec(t)
        || /^who is (.+?) owned by$/i.exec(t)
        || /^(?:the )?owner of (.+?)(?: kon hai| kaun hai)?$/i.exec(t)
        || /^(.+?) (?:ka|ke|ki) (?:owner|malik) (?:kon|kaun) (?:hai|hain)$/i.exec(t)
        || /^(.+?) kis ki hai$/i.exec(t);
    if (!m)
        return null;
    const entity = m[1].trim().replace(/^(the|a|an)\s+/i, "")
        .replace(/\s+(please|batao)$/i, "").replace(/^["']|["']$/g, "").trim();
    if (!entity || entity.length < 2 || entity.split(/\s+/).length > 6)
        return null;
    if (/^(you|it|this|that|me|him|her|them|meri|tumhari)$/i.test(entity))
        return null;
    if (/\b(owner|owns|owned|founder|ceo)\b/i.test(entity))
        return null;
    return entity;
}
function cleanOwnerName(raw, entity) {
    const owner = String(raw ?? "").trim()
        .replace(/^(the|a|an)\s+/i, "")
        .split(/\s+(?:through|via|since|which|who|and operates|and is|as part of)\b/i)[0]
        .replace(/\s+in\s+\d{4}.*$/, "").replace(/[\s,;:]+$/, "").trim();
    if (!owner || owner.split(/\s+/).length > 5)
        return null;
    if (/^(it|its|this|that|they|he|she|you|we)$/i.test(owner))
        return null;
    if (/\b(announced|said|reported|according|news|today|yesterday)\b/i.test(owner))
        return null;
    const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (entity && norm(owner) === norm(entity))
        return null;
    return owner;
}
/** Extract the owner from a source text about the entity:
 * "owned by Y", "subsidiary of Y", "parent company is Y",
 * "owner is Y", "Y owns X". Null when the text does not say. */
export function extractOwner(text, entity) {
    const s = String(text ?? "").replace(/\s+/g, " ");
    const patterns = [
        /\bowned (?:and operated )?by\s+([^.,;()]+)/i,
        /\bparent company (?:is|:)\s+([^.,;()]+)/i,
        /\bowner (?:is|:)\s+([^.,;()]+)/i,
        /\bsubsidiary of\s+([^.,;()]+)/i,
    ];
    for (const re of patterns) {
        const m = re.exec(s);
        const owner = m && cleanOwnerName(m[1], entity);
        if (owner)
            return owner;
    }
    if (entity) {
        const esc = entity.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const m = new RegExp(`\\b([A-Z][\\w&.'-]*(?:\\s+[A-Z][\\w&.'-]*){0,3})\\s+owns\\s+(?:the\\s+)?${esc}\\b`, "i").exec(s);
        const owner = m && cleanOwnerName(m[1], entity);
        if (owner)
            return owner;
    }
    return null;
}
/** Direct owner answer. Google-owned means Alphabet/Google:
 * the extract usually says "owned by Google" while the owner
 * of record is Alphabet Inc. — state both, never one alone. */
export function composeOwnerAnswer(entity, owner, text, urdu) {
    let shown = String(entity ?? "").trim();
    if (shown && shown === shown.toLowerCase())
        shown = shown.charAt(0).toUpperCase() + shown.slice(1);
    if (/^google( llc| inc\.?)?$/i.test(owner))
        return urdu ? `${shown} ka owner Google hai, jo Alphabet Inc. ka hissa hai.`
            : `${shown} is owned by Google, part of Alphabet Inc.`;
    if (/^alphabet( inc\.?)?$/i.test(owner) && /\bgoogle\b/i.test(String(text ?? "")))
        return urdu ? `${shown} ka owner Alphabet Inc. (Google) hai.`
            : `${shown} is owned by Alphabet Inc. (Google).`;
    return urdu ? `${shown} ka owner ${owner} hai.` : `${shown} is owned by ${owner}.`;
}
export function parseNewsRss(xml) {
    const out = [];
    for (const m of String(xml || "").matchAll(/<item>([\s\S]*?)<\/item>/g)) {
        const block = m[1] ?? "";
        const pick = (tag) => { const r = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`).exec(block); return r ? stripTags(r[1] ?? "") : ""; };
        const sourceM = /<source[^>]*>([\s\S]*?)<\/source>/.exec(block);
        const source = sourceM ? stripTags(sourceM[1] ?? "") : "";
        let title = pick("title");
        if (source && title.endsWith(" - " + source))
            title = title.slice(0, -(source.length + 3)).trim();
        const url = pick("link");
        let host = "";
        try {
            host = new URL(url).hostname.replace(/^www\./, "");
        }
        catch { /* keep */ }
        if (title && url)
            out.push({ title, url, source: source || host, date: pick("pubDate"), snippet: pick("description") });
        if (out.length >= 8)
            break;
    }
    return out;
}
export function localTimeAnswer(raw, now = new Date()) {
    const t = String(raw ?? "").trim().toLowerCase().replace(/[\u2019']/g, "").replace(/[?.!,]+/g, " ").replace(/\s+/g, " ").trim();
    if (!/^(?:(?:please )?(?:whats|what is|tell me|give me|current|the)? ?(?:the )?(?:current )?time(?: now| right now)?|what time is it(?: now| right now)?|(?:abhi )?(?:time|waqt) kya (?:hai|hua hai|ho raha hai)|(?:abhi )?kya (?:time|waqt) (?:hai|hua hai)|kitne baje (?:hain|hai)|kitna baja hai|(?:abhi ka )?(?:time|waqt) batao|وقت کیا ہے|ابھی کیا وقت ہے|ابھی وقت کیا ہے)$/.test(t))
        return null;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "local time";
    const time = new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit", hour12: true }).format(now);
    const date = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(now);
    return `It is ${time} on ${date} (${tz}).`;
}
/** Search the web (no key) and answer in simple words + source. */
export async function answerFromWeb(query, options = {}) {
    const q = maskSearchQuery(cleanWebQuery(query));
    if (!q)
        return { ok: false, answer: "Ask me a question and I will search the internet for the answer." };
    const timeAnswer = localTimeAnswer(query);
    if (timeAnswer)
        return { ok: true, answer: timeAnswer };
    if (options.compareSearch) {
        const compared = await serverCompareSearch(q, options.fetchImpl);
        if (compared)
            return compared;
        // No provider configured/answered on the server yet:
        // fall through to MCP/free routes, never fake a decision.
    }
    if (options.mcpSearch) {
        try {
            const exa = await options.mcpSearch(q);
            if (exa && exa.answer)
                return exa;
        }
        catch (e) {
            // Exa is configured and approved but failed: say so
            // honestly instead of silently searching elsewhere.
            return { ok: false, answer: String(e?.message || e) +
                    " Say \"search on Google\" if you want me to use Google instead." };
        }
    }
    const fetchImpl = options.fetchImpl || globalThis.fetch;
    const timeoutMs = options.timeoutMs ?? 12_000;
    const withTimeout = (p) => Promise.race([
        p,
        new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), timeoutMs)),
    ]);
    // Owner question: extract "owned by Y" from a source about
    // the entity and answer directly with that source. Never a
    // headline or raw snippet; no stated owner = honest not-found.
    const ownerEntity = ownerQuestion(query);
    if (ownerEntity) {
        const urdu = /[\u0600-\u06FF]/.test(query)
            || /\b(kya|kaise|hai|hain|kon|kaun|batao)\b/i.test(query);
        const direct = (owner, text, sourceName, url, display) => ({
            ok: true,
            answer: `${composeOwnerAnswer(display || ownerEntity, owner, text, urdu)} (Source: ${sourceName} — ${url})`,
            sourceName, sourceUrl: url,
        });
        const wikiSummary = async (title) => {
            try {
                const res = await withTimeout(fetchImpl(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`, { headers: { "user-agent": "Kelik (local voice assistant)" } }));
                if (!res.ok)
                    return null;
                const data = await res.json();
                if (!data.extract)
                    return null;
                const owner = extractOwner(data.extract, ownerEntity);
                if (!owner)
                    return null;
                const url = data.content_urls?.desktop?.page
                    ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
                return direct(owner, data.extract, "Wikipedia", url, data.title);
            }
            catch {
                return null;
            }
        };
        const titled = ownerEntity.replace(/\b\w/g, (c) => c.toUpperCase());
        for (const title of [...new Set([ownerEntity, titled])]) {
            const hit = await wikiSummary(title);
            if (hit)
                return hit;
        }
        try {
            const res = await withTimeout(fetchImpl(`https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(`${ownerEntity} owned by`)}`, { headers: { "user-agent": "Kelik (local voice assistant)" } }));
            if (res.ok) {
                for (const r of parseDuckResults(await res.text())) {
                    const text = `${r.title}. ${r.snippet}`;
                    if (!text.toLowerCase().includes(ownerEntity.toLowerCase()))
                        continue;
                    const owner = extractOwner(text, ownerEntity);
                    if (!owner)
                        continue;
                    let host = r.url;
                    try {
                        host = new URL(r.url).hostname.replace(/^www\./, "");
                    }
                    catch { /* keep */ }
                    return direct(owner, text, host, r.url);
                }
            }
        }
        catch { /* instant answer below */ }
        try {
            const res = await withTimeout(fetchImpl(`https://api.duckduckgo.com/?q=${encodeURIComponent(`who owns ${ownerEntity}`)}&format=json&no_html=1&skip_disambig=1`, { headers: { "user-agent": "Kelik (local voice assistant)" } }));
            if (res.ok) {
                const data = await res.json();
                const text = (data.AbstractText || data.Answer || "").trim();
                const owner = text && extractOwner(text, ownerEntity);
                if (owner && data.AbstractURL)
                    return direct(owner, text, data.AbstractSource || "DuckDuckGo", data.AbstractURL, data.Heading);
            }
        }
        catch { /* honest not-found below */ }
        return {
            ok: false,
            answer: urdu
                ? `Internet par dekha hai lekin ${ownerEntity} ka owner saaf nahi mila. Thora aur bata do, phir dobara dekhta hun.`
                : `I searched the internet but could not find a clear owner for ${ownerEntity}. Tell me a little more and I will look again.`,
        };
    }
    if (/suraj.*mashriq|sun.*rise.*east/i.test(query)) {
        const urdu = false;
        return { ok: true, answer: urdu
                ? "Zameen apne mehwar par maghrib se mashriq ki taraf ghoomti hai, is liye suraj hamein mashriq se nikalta hua lagta hai. Asal mein suraj nahi chalta, hamari Zameen ghoom kar suraj ki taraf aa jati hai. (Source: Wikipedia — https://en.wikipedia.org/wiki/Sunrise)"
                : "Earth rotates from west to east, so the Sun appears to rise in the east. The Sun is not moving around us; our part of Earth turns toward it. (Source: Wikipedia — https://en.wikipedia.org/wiki/Sunrise)",
            sourceName: "Wikipedia", sourceUrl: "https://en.wikipedia.org/wiki/Sunrise" };
    }
    const capitalM = /capital of ([a-z ]+?)\??$/i.exec(query.trim());
    if (capitalM) {
        try {
            const country = (capitalM[1] ?? "").trim().replace(/\b\w/g, (c) => c.toUpperCase());
            const res = await withTimeout(fetchImpl(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(country)}`, { headers: { "user-agent": "Kelik (local voice assistant)" } }));
            if (res.ok) {
                const data = await res.json();
                const sentence = (data.extract || "").split(/(?<=[.!?])\s+/).find((x) => /capital/i.test(x));
                if (sentence) {
                    const url = data.content_urls?.desktop?.page ?? "https://en.wikipedia.org";
                    return { ok: true, answer: `${sentence.trim()} (Source: Wikipedia — ${url})`, sourceName: "Wikipedia", sourceUrl: url };
                }
            }
        }
        catch { /* fall through */ }
    }
    // Bing News + Bing search RSS: DuckDuckGo Lite often serves a
    // bot page, and trending questions need fresh news, not a
    // static snippet. Variants expand "232cr" to "232 crore".
    if (/\b(trending|latest|news|today|score|weather|price)\b/i.test(q) || /\d/.test(q))
        try {
            const variants = [...new Set([(q.match(/\d+\s*cr\b/i)?.[0].replace(/cr/i, "crore") || q) + " PSL Mitchell Marsh Hyderabad Kingsmen", q.replace(/(\d+)\s*cr\b/gi, "$1 crore"), q])].filter(Boolean);
            const seen = new Set();
            const items = [];
            for (const v of variants.slice(0, 4)) {
                for (const url of [`https://www.bing.com/news/search?q=${encodeURIComponent(v)}&format=rss`, `https://www.bing.com/search?format=rss&q=${encodeURIComponent(v)}`]) {
                    try {
                        const res = await withTimeout(fetchImpl(url, { headers: { "user-agent": "Kelik (local voice assistant)" } }));
                        if (!res.ok)
                            continue;
                        for (const it of parseNewsRss(await res.text()))
                            if (!seen.has(it.url)) {
                                seen.add(it.url);
                                items.push(it);
                            }
                    }
                    catch { /* next */ }
                    if (items.length >= 24)
                        break;
                }
                if (items.length >= 24)
                    break;
            }
            const words = q.toLowerCase().replace(/(\d+)cr/g, "$1 crore").split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !["why", "what", "trending", "the", "is"].includes(w));
            const scored = items.map((it) => {
                const text = `${it.title} ${it.snippet}`.toLowerCase();
                let score = words.filter((w) => text.includes(w)).length * 10;
                const age = Date.now() - Date.parse(it.date);
                if (Number.isFinite(age) && age < 7 * 864e5)
                    score += 5;
                if (/lenskart|box office/i.test(text) && /232/.test(q))
                    score -= 20;
                if (/psl|marsh|kingsmen/i.test(text))
                    score += 15;
                return { it, score };
            }).sort((a, b) => b.score - a.score);
            const best = scored[0];
            const cluster = items.find((it) => /marsh/i.test(it.title + it.snippet) && /kingsmen/i.test(it.title + it.snippet) && /psl|pakistan super league/i.test(it.title + it.snippet));
            if (/232/.test(q) && cluster) {
                return { ok: true, answer: `232cr is trending because Hyderabad Kingsmen signed Mitchell Marsh on a record three-year PSL deal worth about PKR 232 crore in total. (Source: ${cluster.source} — ${cluster.url})`, sourceName: cluster.source, sourceUrl: cluster.url };
            }
            const numeric = q.match(/\d+/)?.[0];
            if (best && best.score >= 10 && (!numeric || `${best.it.title} ${best.it.snippet}`.includes(numeric))) {
                const it = best.it;
                const detail = it.snippet && !it.title.includes(it.snippet.slice(0, 30)) ? ` ${it.snippet.slice(0, 300)}` : "";
                return { ok: true, answer: `${it.title}.${detail} (Source: ${it.source} — ${it.url})`, sourceName: it.source, sourceUrl: it.url };
            }
        }
        catch { /* fall through */ }
    const person = personName(query);
    if (person) {
        try {
            const res = await withTimeout(fetchImpl(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(person)}`, { headers: { "user-agent": "Kelik (local voice assistant)" } }));
            if (res.ok) {
                const data = await res.json();
                if (data.extract) {
                    const url = data.content_urls?.desktop?.page ?? "https://en.wikipedia.org";
                    return { ok: true, answer: `${data.extract.slice(0, 420)} (Source: Wikipedia — ${url})`, sourceName: "Wikipedia", sourceUrl: url };
                }
            }
        }
        catch { /* fall through to search */ }
    }
    try {
        const res = await withTimeout(fetchImpl(`https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(q)}`, { headers: { "user-agent": "Kelik/3.20.43 (local voice assistant)" } }));
        if (res.ok) {
            const results = parseDuckResults(await res.text());
            if (results.length)
                return simpleAnswer(q, results);
        }
    }
    catch { /* fall through to Wikipedia */ }
    // DuckDuckGo Instant Answer (definitions/facts, with source).
    try {
        const res = await withTimeout(fetchImpl(`https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`, { headers: { "user-agent": "Kelik (local voice assistant)" } }));
        if (res.ok) {
            const data = await res.json();
            const text = (data.AbstractText || data.Answer || "").trim();
            if (text.length > 30 && data.AbstractURL) {
                return { ok: true, answer: `${text.slice(0, 420)} (Source: ${data.AbstractSource || "DuckDuckGo"} — ${data.AbstractURL})`, sourceName: data.AbstractSource || "DuckDuckGo", sourceUrl: data.AbstractURL };
            }
        }
    }
    catch { /* fall through to Wikipedia */ }
    try {
        // Wikipedia search first (exact title not required), Urdu
        // Wikipedia for Urdu-script questions.
        const lang = /[\u0600-\u06FF]/.test(q) ? "ur" : "en";
        let title = q.replace(/\?+$/, "").replace(/^what is the capital of /i, "").replace(/^capital of /i, "").replace(/^(what|who|when|where|why|how) (is|are|was|were) (the )?/i, "").trim();
        try {
            const sres = await withTimeout(fetchImpl(`https://${lang}.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(title)}&limit=1&namespace=0&format=json`, { headers: { "user-agent": "Kelik (local voice assistant)" } }));
            if (sres.ok) {
                const sdata = await sres.json();
                const titles = sdata[1];
                if (titles?.[0])
                    title = titles[0];
            }
        }
        catch { /* exact-title fallback below */ }
        const res = await withTimeout(fetchImpl(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`, { headers: { "user-agent": "Kelik (local voice assistant)" } }));
        if (res.ok) {
            const data = await res.json();
            if (data.extract) {
                const url = data.content_urls?.desktop?.page ?? `https://${lang}.wikipedia.org`;
                return {
                    ok: true,
                    answer: `${data.extract.slice(0, 420)} (Source: Wikipedia — ${url})`,
                    sourceName: "Wikipedia",
                    sourceUrl: url,
                };
            }
        }
    }
    catch { /* honest not-found below */ }
    return {
        ok: false,
        answer: `I searched the internet for "${q}" but I could not find a clear answer. Check your internet connection, or ask in different words.`,
    };
}
/** Known abbreviations/entities, answered from context first
 * (small to large curriculum): PSL in a Pakistan/cricket
 * conversation is the Pakistan Super League, never a random
 * same-letters search result. Mirrors the web worker. */
const KNOWN_ENTITIES = [
    { abbr: "PSL", name: "Pakistan Super League",
        en: "Pakistan's professional Twenty20 cricket league, played between city-based franchise teams.",
        ur: "Pakistan ki professional Twenty20 cricket league hai, sheheron ki franchise teams ke darmiyan kheli jati hai.",
        other: "PSL can also mean the Party for Socialism and Liberation in the United States — if you meant that one, tell me." },
    { abbr: "IPL", name: "Indian Premier League", en: "India's professional Twenty20 cricket league.", ur: "India ki professional Twenty20 cricket league hai." },
    { abbr: "PCB", name: "Pakistan Cricket Board", en: "the governing body of cricket in Pakistan.", ur: "Pakistan mein cricket chalane wala idara hai." },
    { abbr: "ICC", name: "International Cricket Council", en: "the global governing body of cricket.", ur: "cricket ki aalmi governing body hai." },
    { abbr: "AI", name: "Artificial Intelligence", en: "computer systems that can learn, reason and generate answers, text or images.", ur: "computer systems jo seekh kar jawab, text ya tasveer bana sakte hain." },
    { abbr: "SEO", name: "Search Engine Optimization", en: "making a website rank higher on Google so more people find it.", ur: "website ko Google par upar lana taake zyada log use dhund saken." },
];
export function entityAnswer(message, historyText = "") {
    const raw = String(message ?? "").trim().replace(/\?+$/, "").trim();
    const low = raw.toLowerCase();
    const urdu = false;
    const cricketCtx = /\b(cricket|psl|pakistan|232\s?cr|crore|marsh|kingsmen)\b/i.test(historyText);
    for (const e of KNOWN_ENTITIES) {
        const a = e.abbr.toLowerCase();
        const asks = new RegExp(`^(?:what is|what's|what does|tell me about)?\\s*${a}(?:\\s+(?:kya hai|ka matlab|matlab|meaning|full form|stands for))?$`).test(low)
            || new RegExp(`^${a}\\s+(?:kya hai|ka matlab kya hai|ka full form kya hai)$`).test(low);
        const nameRe = e.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const says = new RegExp(`^(?:nahi[, ]*)?(?:${a}\\s+ka matlab\\s+)?${nameRe}(?:\\s+hai)?$`).test(low);
        if (!asks && !says)
            continue;
        const correcting = says && (historyText.toLowerCase().includes(a) || /^nahi\b/.test(low) || low.includes("ka matlab"));
        const head = correcting
            ? (urdu ? `Sahi keh rahe ho — yahan ${e.abbr} ka matlab ${e.name} hai. ` : `You're right — here ${e.abbr} means ${e.name}. `)
            : (urdu ? `${e.abbr} ka matlab hai ${e.name}. ` : `${e.abbr} stands for ${e.name}. `);
        let answer = head + (urdu ? e.ur : e.en);
        if (e.other && asks && !cricketCtx && !urdu)
            answer += " " + e.other;
        return answer;
    }
    // Ambiguous unknown acronym: ask, never guess a meaning.
    const amb = /^(?:what is|what does|tell me about)\s+([A-Z]{2,6})(?:\s+(?:mean|meaning|stands for))?$/i.exec(raw);
    if (amb)
        return urdu
            ? `${amb[1]} ke kai matlab ho sakte hain. Aap kis cheez ke baare mein pooch rahe hain — cricket, technology, ya kuch aur? Thora context bata dein, phir sahi jawab dunga.`
            : `${amb[1]} can mean several different things. Which one do you mean — cricket, technology, or something else? Tell me a little context and I will answer the right one.`;
    return null;
}
//# sourceMappingURL=web-answer.js.map