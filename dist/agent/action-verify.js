/**
 * Phase 3 — verify before claiming (Zain, 2026-12-15: "karo 123").
 *
 * Kelik must never say "done / opening / clicked" from intention alone.
 * Every action claim is checked against an observable snapshot taken
 * after the action: click → page/DOM/target changed; open → window or
 * page actually open; search → results loaded; create/send → artefact
 * exists; mouse test → cursor visibly moved. Unverified = honest
 * "couldn't confirm", one retry by a different route, never fake done.
 *
 * Pure and injectable: callers supply snapshot/attempt functions, so
 * desktop (Electron/PowerShell), web Agent and tests share one rule.
 */
const norm = (s) => (s ?? "").trim().toLowerCase();
function changed(before, after) {
    return (norm(before.url) !== norm(after.url) ||
        norm(before.title) !== norm(after.title) ||
        (before.domFingerprint ?? "") !== (after.domFingerprint ?? "") ||
        norm(before.visibleText) !== norm(after.visibleText));
}
function includes(list, needle) {
    if (!needle)
        return false;
    const n = norm(needle);
    return (list ?? []).some((item) => norm(item).includes(n) || n.includes(norm(item)));
}
/** Strip internal model/provider/log details from any user message. */
export function cleanUserMessage(message) {
    return message
        .replace(/#<\s*CLIXML[\s\S]*?(?:<\/Objs>|$)/gi, " ")
        .replace(/<Objs\b[\s\S]*?<\/Objs>/gi, " ")
        .replace(/https?:\/\/[^\s"']+/gi, "this page")
        .replace(/\bBrain:\s*[^.]+\.\s*/gi, "")
        .replace(/\b(?:groq|openai|gemini|openrouter|cloudflare|workers ai|llama|gpt-oss)[\w./-]*\b/gi, "Kelik")
        .replace(/\bThe model did not give a usable action[^.]*\.\s*/gi, "")
        .replace(/\b(?:Last step|Doing|Understood):\s*[\w -]+\.\s*/gi, "")
        .replace(/^\s*Done[.!]\s*/i, "")
        .replace(/\b(?:search_web|open_url|play_song|click_text)\b/g, "that step")
        .replace(/\s{2,}/g, " ")
        .trim();
}
export function verifyAction(before, after, expect) {
    const target = expect.target ?? "that";
    let verified = false;
    let evidence = "no observable change";
    switch (expect.kind) {
        case "click":
            verified =
                changed(before, after) ||
                    (expect.stateKey ? after.states?.[expect.stateKey] === true && before.states?.[expect.stateKey] !== true : false);
            evidence = verified ? "page/DOM/state changed after click" : "page unchanged after click";
            break;
        case "open":
            verified =
                includes(after.openWindows, expect.target) ||
                    (expect.target ? norm(after.url).includes(norm(expect.target).replace(/\s+/g, "")) || norm(after.title).includes(norm(expect.target)) : false) ||
                    (changed(before, after) && Boolean(after.url));
            evidence = verified ? "window/page open" : "target window/page not observed";
            break;
        case "search":
            verified = (after.resultsCount ?? 0) > 0 || (changed(before, after) && norm(after.visibleText).includes(norm(expect.target)));
            evidence = verified ? `results loaded (${after.resultsCount ?? "text match"})` : "no results observed";
            break;
        case "create":
        case "send":
            verified = includes(after.artifacts, expect.artifact ?? expect.target);
            evidence = verified ? "artefact exists" : "artefact not found";
            break;
        case "mouse-test": {
            const b = before.cursor;
            const a = after.cursor;
            // Cursor was hidden before and is visible now, or it moved.
            verified = Boolean(a?.visible && (!b?.visible || Math.abs(a.x - b.x) > 20 || Math.abs(a.y - b.y) > 20));
            evidence = verified ? "cursor visibly moved" : "cursor movement not observed";
            break;
        }
        default:
            verified = changed(before, after);
            evidence = verified ? "observable change" : "no observable change";
    }
    const success = {
        click: `Clicked ${target} — take a look.`,
        open: `There you go — ${target} is open.`,
        search: `Here's what I found for ${target}.`,
        create: `${target} is ready for you.`,
        send: `Sent ${target} for you.`,
        "mouse-test": "See that? The cursor moved where you can watch it.",
        generic: "All set — I checked, it worked.",
    };
    return {
        verified,
        evidence,
        userMessage: cleanUserMessage(verified ? success[expect.kind] : `I tried, but I couldn't confirm ${target} worked — I don't want to claim it did. I will keep trying another way myself — you do not need to repeat it.`),
    };
}
/**
 * Snapshot → attempt → snapshot → verify. On no-change, retry once by
 * the caller's different route, then report honestly either way.
 */
export async function runVerified(opts) {
    const before = await opts.snapshot();
    await opts.attempt();
    let result = verifyAction(before, await opts.snapshot(), opts.expect);
    opts.log?.({ kind: opts.expect.kind, verified: result.verified, evidence: result.evidence, attempt: 1 });
    if (!result.verified && opts.retry) {
        await opts.retry();
        result = verifyAction(before, await opts.snapshot(), opts.expect);
        opts.log?.({ kind: opts.expect.kind, verified: result.verified, evidence: result.evidence, attempt: 2 });
        return { ...result, attempts: 2 };
    }
    return { ...result, attempts: 1 };
}
//# sourceMappingURL=action-verify.js.map