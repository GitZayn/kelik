/**
 * Kelik agent verification layer (3.20.27).
 *
 * Deterministic, model-agnostic checks an AI agent runs before it
 * claims work is done: self-debug (reproduce → root cause → fix →
 * test → regression), regression baselines/guards, requirement
 * checklists verified against evidence in the file map, and static
 * security / performance / code-review / visual / dependency audits.
 *
 * Everything here is a pure function of the file map: no disk, no
 * network, no randomness, no timestamps. Findings use stable codes:
 *   KSEC### security, KPERF### performance, KREV### code review,
 *   KVIS### visual, KDEP### dependency, KREG### regression.
 * Compiler diagnostics keep their original KL#### codes.
 */
import { compile } from "../compiler.js";
import { buildProject } from "../engine/project-io.js";
import { repairProjectFiles } from "../engine/repair.js";
import { hashText, languageOf, lineOf } from "./types.js";
/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */
const SEVERITY_RANK = { error: 0, warning: 1, info: 2 };
function sortFindings(findings) {
    return [...findings].sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
        (a.file ?? "").localeCompare(b.file ?? "") ||
        (a.line ?? 0) - (b.line ?? 0) ||
        a.code.localeCompare(b.code) ||
        a.message.localeCompare(b.message));
}
function dedupeFindings(findings) {
    const seen = new Set();
    const out = [];
    for (const f of findings) {
        const key = `${f.code}|${f.file ?? ""}|${f.line ?? ""}|${f.message}`;
        if (seen.has(key))
            continue;
        seen.add(key);
        out.push(f);
    }
    return out;
}
/** Sorted [path, content] entries, skipping binary-marked blobs. */
function entries(files) {
    return Object.entries(files)
        .filter(([, content]) => typeof content === "string" && !content.startsWith("\u0000"))
        .sort(([a], [b]) => a.localeCompare(b));
}
function basename(path) {
    return path.split("/").pop() ?? path;
}
function stem(path) {
    const base = basename(path);
    const dot = base.lastIndexOf(".");
    return dot > 0 ? base.slice(0, dot) : base;
}
function dirname(path) {
    const i = path.lastIndexOf("/");
    return i < 0 ? "" : path.slice(0, i);
}
/** Resolve `ref` relative to `fromFile`'s directory (POSIX, no disk). */
function resolveRef(fromFile, ref) {
    const clean = ref.split(/[?#]/)[0] ?? ref;
    const parts = clean.startsWith("/")
        ? clean.slice(1).split("/")
        : [...(dirname(fromFile) ? dirname(fromFile).split("/") : []), ...clean.split("/")];
    const out = [];
    for (const part of parts) {
        if (part === "" || part === ".")
            continue;
        if (part === "..")
            out.pop();
        else
            out.push(part);
    }
    return out.join("/");
}
function isExternalRef(ref) {
    return /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(ref) || /^(?:mailto|tel|sms|data|blob|javascript|#)/i.test(ref);
}
/**
 * Build the project and collect diagnostics per page. Falls back to
 * compiling every .kelik file directly when the project config names
 * no existing entry page (so a loose file map still gets verified).
 */
function collectPages(files) {
    const build = buildProject(files);
    const pages = build.pages.map((page) => ({
        file: page.file,
        ok: page.result.html !== null && !page.result.diagnostics.some((d) => d.severity === "error"),
        errorCodes: page.result.diagnostics.filter((d) => d.severity === "error").map((d) => d.code),
        html: page.result.html,
        diagnostics: page.result.diagnostics.map((d) => ({
            severity: d.severity,
            code: d.code,
            message: d.message,
            line: d.span.line,
            file: d.span.file ?? page.file,
            fixable: d.fix !== undefined,
            fix: d.fix?.description,
        })),
    }));
    if (pages.length > 0)
        return pages;
    for (const [file, source] of entries(files)) {
        if (languageOf(file) !== "kelik")
            continue;
        const result = compile(source, { sourceName: basename(file) });
        pages.push({
            file,
            ok: result.html !== null && !result.diagnostics.some((d) => d.severity === "error"),
            errorCodes: result.diagnostics.filter((d) => d.severity === "error").map((d) => d.code),
            html: result.html,
            diagnostics: result.diagnostics.map((d) => ({
                severity: d.severity,
                code: d.code,
                message: d.message,
                line: d.span.line,
                file: d.span.file ?? file,
                fixable: d.fix !== undefined,
                fix: d.fix?.description,
            })),
        });
    }
    return pages;
}
function countDiagnostics(pages) {
    let errors = 0;
    let warnings = 0;
    for (const page of pages) {
        for (const d of page.diagnostics) {
            if (d.severity === "error")
                errors += 1;
            else
                warnings += 1;
        }
    }
    return { errors, warnings };
}
/**
 * Reproduce by building, group diagnostics into root causes by code
 * (pulling in dependency-ish same-stem files, e.g. index.kelik +
 * index.css), run the engine repair loop, then re-verify the result
 * and guard it against regressions versus the original.
 */
export function selfDebug(files, opts = {}) {
    const steps = [];
    const beforePages = collectPages(files);
    const before = countDiagnostics(beforePages);
    const reproduced = before.errors > 0;
    steps.push(reproduced
        ? `Reproduce: build failed with ${before.errors} error(s) and ${before.warnings} warning(s) across ${beforePages.length} page(s).`
        : `Reproduce: build produced no errors (${before.warnings} warning(s) across ${beforePages.length} page(s)); nothing to debug.`);
    // Group by diagnostic code; related files share the affected stem.
    const byCode = new Map();
    const allPaths = Object.keys(files);
    for (const page of beforePages) {
        for (const d of page.diagnostics) {
            let group = byCode.get(d.code);
            if (!group) {
                group = { code: d.code, message: d.message, count: 0, files: [], fixable: false, affected: new Set() };
                byCode.set(d.code, group);
            }
            group.count += 1;
            group.affected.add(d.file);
            group.fixable = group.fixable || d.fixable;
        }
    }
    const rootCauses = [...byCode.values()]
        .map((group) => {
        const related = new Set(group.affected);
        for (const affected of group.affected) {
            for (const path of allPaths) {
                if (stem(path) === stem(affected) && path !== affected)
                    related.add(path);
            }
        }
        return {
            code: group.code,
            message: group.message,
            count: group.count,
            files: [...related].sort(),
            fixable: group.fixable,
        };
    })
        .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
    steps.push(rootCauses.length === 0
        ? "Root cause: no diagnostics to group."
        : `Root cause: ${rootCauses.length} distinct code(s) — ${rootCauses
            .map((r) => `${r.code} ×${r.count} in ${r.files.join(", ")}${r.fixable ? " (machine-fixable)" : ""}`)
            .join("; ")}.`);
    const { files: repaired, report } = repairProjectFiles({ ...files }, { maxIterations: opts.maxIterations });
    const changed = new Set(report.changedFiles);
    for (const path of new Set([...Object.keys(files), ...Object.keys(repaired)])) {
        if (files[path] !== repaired[path])
            changed.add(path);
    }
    const changedFiles = [...changed].sort();
    steps.push(report.fixesApplied > 0
        ? `Fix: repair loop applied ${report.fixesApplied} fix(es), changing ${changedFiles.join(", ") || "no files"}.`
        : "Fix: repair loop found no machine-applicable fixes; nothing was guessed at.");
    const afterPages = collectPages(repaired);
    const after = countDiagnostics(afterPages);
    const remaining = sortFindings(dedupeFindings(afterPages.flatMap((page) => page.diagnostics.map((d) => ({
        severity: d.severity,
        code: d.code,
        message: d.message,
        file: d.file,
        line: d.line,
        ...(d.fix ? { fix: d.fix } : {}),
    })))));
    steps.push(`Test: rebuilt the repaired project — ${after.errors} error(s), ${after.warnings} warning(s) remaining.`);
    const guard = regressionGuard(regressionBaseline(files), repaired);
    steps.push(guard.verdict === "accept"
        ? `Regression: guard accepted the repair (${guard.improvements.join("; ") || "no regressions"}).`
        : `Regression: guard rejected the repair — ${guard.regressions.map((r) => r.message).join("; ")}. Roll back: ${guard.rollback.join(", ")}.`);
    return {
        reproduced,
        rootCauses,
        fixesApplied: report.fixesApplied,
        changedFiles,
        files: repaired,
        remaining,
        verified: after.errors === 0 && guard.verdict === "accept",
        steps,
    };
}
/** Snapshot hashes + build health so a later change can be guarded. */
export function regressionBaseline(files) {
    const hashes = {};
    for (const [path, content] of entries(files))
        hashes[path] = hashText(content);
    const pages = collectPages(files);
    const { errors, warnings } = countDiagnostics(pages);
    return {
        hashes,
        errors,
        warnings,
        pages: pages.map((p) => ({ file: p.file, ok: p.ok, errorCodes: [...p.errorCodes] })),
        ok: pages.length > 0 && errors === 0,
    };
}
/**
 * Compare a candidate file map against a baseline. Rejects when a new
 * error code appears, the error count grows, or a previously-ok page
 * breaks (or vanishes).
 */
export function regressionGuard(baseline, nextFiles) {
    const next = regressionBaseline(nextFiles);
    const regressions = [];
    const improvements = [];
    const basePages = new Map(baseline.pages.map((p) => [p.file, p]));
    const nextPages = new Map(next.pages.map((p) => [p.file, p]));
    for (const [file, base] of basePages) {
        const candidate = nextPages.get(file);
        if (!candidate) {
            if (base.ok) {
                regressions.push({
                    severity: "error",
                    code: "KREG002",
                    message: `Previously-ok page ${file} is missing from the candidate project.`,
                    file,
                    fix: `Restore ${file} or update the baseline deliberately.`,
                });
            }
            else {
                improvements.push(`Broken page ${file} was removed.`);
            }
            continue;
        }
        const baseCounts = new Map();
        for (const code of base.errorCodes)
            baseCounts.set(code, (baseCounts.get(code) ?? 0) + 1);
        const newCodes = new Map();
        for (const code of candidate.errorCodes) {
            const left = baseCounts.get(code) ?? 0;
            if (left > 0)
                baseCounts.set(code, left - 1);
            else
                newCodes.set(code, (newCodes.get(code) ?? 0) + 1);
        }
        for (const [code, count] of [...newCodes.entries()].sort()) {
            regressions.push({
                severity: "error",
                code: "KREG001",
                message: `New error ${code} ×${count} on ${file} (not present in the baseline).`,
                file,
                fix: `Fix ${code} on ${file} or roll the change back.`,
            });
        }
        if (base.ok && !candidate.ok && newCodes.size === 0) {
            regressions.push({
                severity: "error",
                code: "KREG002",
                message: `Previously-ok page ${file} no longer builds clean.`,
                file,
                fix: `Restore the last working version of ${file}.`,
            });
        }
        if (!base.ok && candidate.ok)
            improvements.push(`Page ${file} now builds clean.`);
    }
    for (const [file, candidate] of nextPages) {
        if (basePages.has(file))
            continue;
        if (!candidate.ok) {
            regressions.push({
                severity: "error",
                code: "KREG001",
                message: `New page ${file} introduces error(s): ${[...new Set(candidate.errorCodes)].join(", ") || "build failure"}.`,
                file,
                fix: `Fix ${file} before accepting it.`,
            });
        }
        else {
            improvements.push(`New page ${file} builds clean.`);
        }
    }
    if (next.errors > baseline.errors && regressions.length === 0) {
        regressions.push({
            severity: "error",
            code: "KREG003",
            message: `Total errors grew from ${baseline.errors} to ${next.errors}.`,
            fix: "Fix the additional errors or roll the change back.",
        });
    }
    if (next.errors < baseline.errors) {
        improvements.push(`Errors reduced from ${baseline.errors} to ${next.errors}.`);
    }
    if (next.warnings < baseline.warnings) {
        improvements.push(`Warnings reduced from ${baseline.warnings} to ${next.warnings}.`);
    }
    const verdict = regressions.length > 0 ? "reject" : "accept";
    const rollback = verdict === "accept"
        ? []
        : [...new Set([...Object.keys(baseline.hashes), ...Object.keys(next.hashes)])]
            .filter((path) => baseline.hashes[path] !== next.hashes[path])
            .sort();
    return { ok: verdict === "accept", regressions: sortFindings(regressions), improvements, verdict, rollback };
}
const p = (label, re) => ({ label, re });
const FORM_SURFACE = [p("form element", /<form[\s>]|\bFORM\s+"/i)];
const HANDLER_SURFACE = [
    p("submit handler", /addEventListener\(\s*["']submit|onsubmit|SUBMIT_FORM|action\s*=\s*["'][^"']+\.(?:php|js)|\$_POST|\$_REQUEST|fetch\(|XMLHttpRequest/i),
];
const STORAGE = [
    p("database write", /\bINSERT\s+INTO\b|->insert\(|\.insert\(|createRecord|saveRecord/i),
    p("file/storage write", /file_put_contents|localStorage\.setItem|writeFile|appendFile/i),
    p("form endpoint service", /web3forms|formspree|ACTION\s+"https?:/i),
];
const EMAIL_SEND = [
    p("mail send call", /\bmail\s*\(|sendMail|sendEmail|nodemailer|createTransport|wp_mail/i),
    p("form-to-email service", /web3forms|formspree/i),
];
const VALIDATION = [
    p("required field", /\brequired\b|REQUIRED\s+TRUE/i),
    p("typed input", /type\s*=\s*["'](?:email|tel|number|date)["']|TYPE\s+"(?:EMAIL|TEL|NUMBER|DATE)"/i),
    p("validation logic", /validat|checkValidity|filter_var|preg_match|pattern\s*=/i),
];
/** Actual delivery: endpoint, server handler, storage or mail.
 * A SUBMIT_FORM button alone delivers nothing, so it is excluded. */
const DELIVERY = [
    p("form endpoint", /action\s*=\s*["'][^"']+\.(?:php|js)|ACTION\s+"https?:/i),
    p("server handler", /\$_POST|\$_REQUEST|addEventListener\(\s*["']submit|fetch\(/i),
    ...STORAGE,
    ...EMAIL_SEND,
];
const SUCCESS_FEEDBACK = [
    p("success message", /thank|success|received|confirmed|we(?:'| wi)ll be in touch/i),
    p("redirect after submit", /header\(\s*["']Location:|window\.location|redirect/i),
];
const DUPLICATE_PROTECTION = [
    p("unique constraint", /\bUNIQUE\b|unique\s*[:=]\s*true/i),
    p("duplicate check", /already\s+(?:exists|registered|subscribed|booked)|duplicate|ON\s+DUPLICATE/i),
    p("idempotency/token guard", /idempotency|csrf|nonce|one-?time\s+token/i),
];
const ADMIN_SURFACE = [p("admin route/page", /\badmin\b/i)];
const AUTH_GUARD = [
    p("session check", /session_start|\$_SESSION|getSession|auth\(\)|requireAuth|isLoggedIn|currentUser/i),
    p("login redirect guard", /Location:\s*[^"']*login|redirect[^;\n]*login/i),
];
const DOMAINS = [
    {
        domain: "booking",
        keywords: /\b(book|booking|appointment|reservation|reserve|schedule|slot|availability)\b/i,
        checks: [
            { id: "booking-form", label: "Booking form is present", kind: "ui", static: true,
                patterns: [p("booking form", /<form[^>]*(?:book|appointment|reserv)|FORM\s+"[^"]*(?:book|appointment|reserv)/i), p("form with date field", /<form[\s\S]*?type\s*=\s*["']date["']|FORM[\s\S]*?TYPE\s+"DATE"/i)] },
            { id: "booking-date", label: "Date (and time/service) can be chosen", kind: "field", static: true,
                patterns: [p("date field", /type\s*=\s*["']date["']|TYPE\s+"DATE"|name\s*=\s*["'][^"']*date/i), p("time field", /type\s*=\s*["']time["']|name\s*=\s*["'][^"']*(?:time|slot)/i)] },
            { id: "booking-handler", label: "Booking submissions are handled/stored", kind: "storage", surface: FORM_SURFACE,
                patterns: [...STORAGE, p("booking insert", /INSERT\s+INTO\s+\w*book/i)] },
            { id: "booking-confirmation", label: "Customer gets a booking confirmation", kind: "email", surface: HANDLER_SURFACE,
                patterns: [...EMAIL_SEND, p("confirmation wording", /booking\s+confirm|confirm(?:ation|ed)\b[^<\n]{0,40}book/i)] },
            { id: "booking-duplicate", label: "Double-booking / duplicate slots are prevented", kind: "validation", surface: HANDLER_SURFACE,
                patterns: [...DUPLICATE_PROTECTION, p("availability check", /availab|slot\s+(?:taken|unavailable)|already\s+booked/i)] },
            { id: "booking-validation", label: "Booking inputs are validated", kind: "validation", surface: FORM_SURFACE, patterns: VALIDATION },
            { id: "booking-admin", label: "Bookings are viewable in an admin area", kind: "admin", surface: STORAGE,
                patterns: [p("admin bookings view", /admin[\s\S]{0,200}book|book[\s\S]{0,200}admin/i)] },
        ],
    },
    {
        domain: "shop",
        keywords: /\b(shop|store|e-?commerce|product|cart|checkout|sell|order)\b/i,
        checks: [
            { id: "shop-products", label: "Products are listed", kind: "content", static: true,
                patterns: [p("product listing", /product|shop|catalog/i)] },
            { id: "shop-prices", label: "Product prices are shown", kind: "content", static: true,
                patterns: [p("price", /price|£\s?\d|\$\s?\d|PRICE\s+"/i)] },
            { id: "shop-cart", label: "A cart exists (add/remove items)", kind: "ui", surface: [p("product listing", /product/i)],
                patterns: [p("cart logic", /\bcart\b|addToCart|basket/i)] },
            { id: "shop-checkout", label: "Checkout flow exists", kind: "ui", surface: [p("cart", /\bcart\b/i)],
                patterns: [p("checkout", /checkout/i)] },
            { id: "shop-payment", label: "Payment is taken via a provider", kind: "integration", surface: [p("checkout", /checkout/i)],
                patterns: [p("payment provider", /stripe|paypal|paddle|checkout\.sessions|paymentIntent/i)] },
            { id: "shop-orders", label: "Orders are stored", kind: "storage", surface: [p("checkout", /checkout/i)],
                patterns: [...STORAGE, p("order insert", /INSERT\s+INTO\s+\w*order/i)] },
            { id: "shop-admin", label: "Orders/products are manageable in admin", kind: "admin", surface: STORAGE,
                patterns: [p("admin orders/products", /admin[\s\S]{0,200}(?:order|product)|(?:order|product)[\s\S]{0,200}admin/i)] },
        ],
    },
    {
        domain: "auth",
        keywords: /\b(login|log\s*in|sign\s*(?:in|up)|register|registration|account|password|auth|user\s*account)\b/i,
        checks: [
            { id: "auth-form", label: "Login/registration form is present", kind: "ui", static: true,
                patterns: [p("auth form", /<form[\s\S]{0,400}type\s*=\s*["']password["']|FORM\s+"[^"]*(?:login|sign|register)|TYPE\s+"PASSWORD"/i)] },
            { id: "auth-password-field", label: "Password field is masked (type=password)", kind: "field", static: true,
                patterns: [p("password input", /type\s*=\s*["']password["']|TYPE\s+"PASSWORD"/i)] },
            { id: "auth-identifier", label: "Email/username identifier field exists", kind: "field", static: true,
                patterns: [p("identifier field", /type\s*=\s*["']email["']|TYPE\s+"EMAIL"|name\s*=\s*["'](?:username|email)/i)] },
            { id: "auth-hashing", label: "Passwords are hashed, never stored plain", kind: "security", surface: HANDLER_SURFACE,
                patterns: [p("password hashing", /password_hash|password_verify|bcrypt|argon2|scrypt|pbkdf2|hashPassword/i)] },
            { id: "auth-session", label: "A session/token is established after login", kind: "security", surface: HANDLER_SURFACE,
                patterns: [p("session handling", /session_start|\$_SESSION|setcookie|jwt|createSession|signIn/i)] },
            { id: "auth-guard", label: "Protected pages check authentication", kind: "security", surface: ADMIN_SURFACE,
                patterns: AUTH_GUARD },
            { id: "auth-validation", label: "Credentials inputs are validated", kind: "validation", surface: FORM_SURFACE, patterns: VALIDATION },
        ],
    },
    {
        domain: "form",
        keywords: /\b(form|submit|submission|enquir|inquir|quote\s*request|lead)\b/i,
        checks: [
            { id: "form-present", label: "A form is present", kind: "ui", static: true, patterns: FORM_SURFACE },
            { id: "form-handler", label: "Submissions go somewhere (handler/endpoint)", kind: "handler", surface: FORM_SURFACE,
                patterns: DELIVERY },
            { id: "form-validation", label: "Form inputs are validated", kind: "validation", surface: FORM_SURFACE, patterns: VALIDATION },
            { id: "form-feedback", label: "User sees success/failure feedback", kind: "ui", surface: HANDLER_SURFACE, patterns: SUCCESS_FEEDBACK },
            { id: "form-spam", label: "Spam/duplicate submissions are guarded", kind: "security", surface: HANDLER_SURFACE,
                patterns: [...DUPLICATE_PROTECTION, p("captcha/honeypot", /captcha|honeypot|turnstile|recaptcha/i)] },
        ],
    },
    {
        domain: "contact",
        keywords: /\b(contact|get\s+in\s+touch|reach\s+us|enquir|message\s+us)\b/i,
        checks: [
            { id: "contact-form", label: "Contact form is present", kind: "ui", static: true,
                patterns: [p("contact form", /<form|FORM\s+"[^"]*contact/i)] },
            { id: "contact-details", label: "Direct contact details (email/phone) are shown", kind: "content", static: true,
                patterns: [p("email address", /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/), p("phone link", /href\s*=\s*["']tel:|\+?\d[\d\s()-]{8,}\d/)] },
            { id: "contact-handler", label: "Contact submissions are delivered/stored", kind: "handler", surface: FORM_SURFACE,
                patterns: DELIVERY },
            { id: "contact-validation", label: "Contact inputs are validated", kind: "validation", surface: FORM_SURFACE, patterns: VALIDATION },
            { id: "contact-feedback", label: "Sender sees a confirmation", kind: "ui", surface: HANDLER_SURFACE, patterns: SUCCESS_FEEDBACK },
        ],
    },
    {
        domain: "search",
        keywords: /\b(search|filter|find\s+a|lookup)\b/i,
        checks: [
            { id: "search-input", label: "Search input is present", kind: "ui", static: true,
                patterns: [p("search input", /type\s*=\s*["']search["']|name\s*=\s*["'][^"']*(?:search|query|q)["']|placeholder\s*=\s*["'][^"']*search|SEARCH/i)] },
            { id: "search-logic", label: "Search/filter logic runs over real data", kind: "handler", surface: [p("search input", /search/i)],
                patterns: [p("filter/query logic", /\.filter\(|WHERE[\s\S]{0,80}LIKE|searchParams|indexOf\(|includes\(/i)] },
            { id: "search-results", label: "Results are rendered", kind: "ui", surface: [p("search input", /search/i)],
                patterns: [p("results rendering", /results?|no\s+results|found\s+\d/i)] },
            { id: "search-empty", label: "Empty/no-results state is handled", kind: "ui", surface: [p("results", /results?/i)],
                patterns: [p("empty state", /no\s+(?:results|matches)|nothing\s+found|try\s+(?:another|a\s+different)/i)] },
        ],
    },
    {
        domain: "newsletter",
        keywords: /\b(newsletter|subscribe|subscription|mailing\s*list)\b/i,
        checks: [
            { id: "newsletter-email", label: "Email capture field is present", kind: "field", static: true,
                patterns: [p("email field", /type\s*=\s*["']email["']|TYPE\s+"EMAIL"/i)] },
            { id: "newsletter-handler", label: "Subscriptions are handled/stored", kind: "storage", surface: FORM_SURFACE,
                patterns: [...STORAGE, p("mailing provider", /mailchimp|convertkit|buttondown|brevo|sendinblue/i)] },
            { id: "newsletter-duplicate", label: "Duplicate subscriptions are prevented", kind: "validation", surface: HANDLER_SURFACE,
                patterns: DUPLICATE_PROTECTION },
            { id: "newsletter-confirmation", label: "Subscriber gets confirmation / can unsubscribe", kind: "email", surface: HANDLER_SURFACE,
                patterns: [...EMAIL_SEND, p("unsubscribe", /unsubscribe/i)] },
            { id: "newsletter-validation", label: "Email input is validated", kind: "validation", surface: FORM_SURFACE, patterns: VALIDATION },
        ],
    },
    {
        domain: "payment",
        keywords: /\b(pay|payment|paid|stripe|paypal|card|billing|invoice)\b/i,
        checks: [
            { id: "payment-provider", label: "A payment provider/checkout is integrated", kind: "integration", static: true,
                patterns: [p("payment provider", /stripe|paypal|paddle|square|checkout\.sessions|paymentIntent/i)] },
            { id: "payment-amount", label: "Amount/price is passed to the provider", kind: "handler", surface: [p("provider", /stripe|paypal|paddle/i)],
                patterns: [p("amount", /amount|unit_amount|price_data|total/i)] },
            { id: "payment-outcome", label: "Success and failure outcomes are handled", kind: "handler", surface: [p("provider", /stripe|paypal|paddle/i)],
                patterns: [p("success handling", /success_url|payment.*success|paid\b/i), p("failure handling", /cancel_url|payment.*(?:fail|cancel)|declined/i)], minMatches: 2 },
            { id: "payment-verification", label: "Payment is verified server-side (webhook/signature)", kind: "security", surface: [p("provider", /stripe|paypal|paddle/i)],
                patterns: [p("webhook verification", /webhook|constructEvent|signature/i)] },
            { id: "payment-no-card-storage", label: "Raw card numbers are not handled/stored", kind: "security", static: true,
                patterns: [p("hosted checkout (no raw card fields)", /stripe|paypal|paddle/i)] },
        ],
    },
    {
        domain: "blog",
        keywords: /\b(blog|article|post|news\s*section|stories)\b/i,
        checks: [
            { id: "blog-listing", label: "Posts are listed", kind: "content", static: true,
                patterns: [p("post listing", /blog|articles?|posts?\b/i)] },
            { id: "blog-detail", label: "Individual post pages exist", kind: "content", surface: [p("blog", /blog|post/i)],
                patterns: [p("post detail", /post[-_/]?(?:detail|page|slug)|article\b|single[-_]?post/i)] },
            { id: "blog-meta", label: "Posts show author/date metadata", kind: "content", surface: [p("blog", /blog|post/i)],
                patterns: [p("author/date", /\bauthor\b|published|posted\s+on|<time/i)] },
            { id: "blog-admin", label: "Posts can be created/edited in admin", kind: "admin", surface: ADMIN_SURFACE,
                patterns: [p("admin posts", /admin[\s\S]{0,200}post|post[\s\S]{0,200}admin|new\s+post|edit\s+post/i)] },
        ],
    },
    {
        domain: "admin",
        keywords: /\b(admin|dashboard|cms|manage|back\s*office|panel)\b/i,
        checks: [
            { id: "admin-area", label: "An admin area/page exists", kind: "admin", static: true, patterns: ADMIN_SURFACE },
            { id: "admin-guard", label: "Admin area is behind authentication", kind: "security", surface: ADMIN_SURFACE, patterns: AUTH_GUARD },
            { id: "admin-list", label: "Admin lists records (submissions/orders/posts)", kind: "admin", surface: ADMIN_SURFACE,
                patterns: [p("record listing", /SELECT\s+[\s\S]{0,60}FROM|<table|list|inbox|submissions|orders|bookings/i)] },
            { id: "admin-edit", label: "Admin can edit/delete records", kind: "admin", surface: ADMIN_SURFACE,
                patterns: [p("edit/delete actions", /\b(?:edit|delete|update|remove)\b/i)] },
            { id: "admin-validation", label: "Admin inputs are validated", kind: "validation", surface: FORM_SURFACE, patterns: VALIDATION },
        ],
    },
];
const FIELD_DEFS = [
    { field: "name", keywords: /\b(?:full\s+)?name\b/i, coveredBy: [],
        patterns: [p("name field", /name\s*=\s*["'][^"']*name|NAME\s+"[^"]*name|placeholder\s*=\s*["'][^"']*name/i)] },
    { field: "email", keywords: /\bemail\b/i, coveredBy: ["contact-details", "newsletter-email", "auth-identifier"],
        patterns: [p("email field", /type\s*=\s*["']email["']|TYPE\s+"EMAIL"|name\s*=\s*["'][^"']*email/i)] },
    { field: "phone", keywords: /\b(phone|mobile|telephone)\b/i, coveredBy: [],
        patterns: [p("phone field", /type\s*=\s*["']tel["']|TYPE\s+"TEL"|name\s*=\s*["'][^"']*(?:phone|mobile|tel)/i)] },
    { field: "date", keywords: /\bdate\b/i, coveredBy: ["booking-date"],
        patterns: [p("date field", /type\s*=\s*["']date["']|TYPE\s+"DATE"|name\s*=\s*["'][^"']*date/i)] },
    { field: "time", keywords: /\btime\b/i, coveredBy: ["booking-date"],
        patterns: [p("time field", /type\s*=\s*["']time["']|name\s*=\s*["'][^"']*time/i)] },
    { field: "message", keywords: /\bmessage\b/i, coveredBy: [],
        patterns: [p("message field", /<textarea|name\s*=\s*["'][^"']*message|NAME\s+"[^"]*message/i)] },
    { field: "password", keywords: /\bpassword\b/i, coveredBy: ["auth-password-field"],
        patterns: [p("password field", /type\s*=\s*["']password["']|TYPE\s+"PASSWORD"/i)] },
    { field: "address", keywords: /\baddress\b/i, coveredBy: [],
        patterns: [p("address field", /name\s*=\s*["'][^"']*address|autocomplete\s*=\s*["']street-address/i)] },
    { field: "quantity", keywords: /\b(quantity|qty|guests|people|attendees)\b/i, coveredBy: [],
        patterns: [p("quantity field", /name\s*=\s*["'][^"']*(?:quantity|qty|guests|people)|type\s*=\s*["']number["']/i)] },
];
const STOPWORDS = new Set("the and for with that this from into should must will would like want need needs add make build create page website site users user able".split(" "));
function checkDefsFor(requirement) {
    const defs = [];
    const seen = new Set();
    const add = (def) => {
        if (seen.has(def.id))
            return;
        seen.add(def.id);
        defs.push(def);
    };
    for (const domain of DOMAINS) {
        if (domain.keywords.test(requirement))
            domain.checks.forEach(add);
    }
    for (const field of FIELD_DEFS) {
        if (!field.keywords.test(requirement))
            continue;
        if (field.coveredBy.some((id) => seen.has(id)))
            continue;
        add({
            id: `field-${field.field}`,
            label: `A ${field.field} field is present`,
            kind: "field",
            static: true,
            patterns: field.patterns,
        });
    }
    if (/\b(duplicate|double|twice|prevent|unique)\b/i.test(requirement) && ![...seen].some((id) => id.includes("duplicate"))) {
        add({ id: "duplicate-protection", label: "Duplicate submissions are prevented", kind: "validation",
            surface: HANDLER_SURFACE, patterns: DUPLICATE_PROTECTION });
    }
    if (/\b(email|notify|notification|confirmation)\b/i.test(requirement) && ![...seen].some((id) => id.includes("confirmation") || id.includes("handler"))) {
        add({ id: "email-notification", label: "An email notification/confirmation is sent", kind: "email",
            surface: HANDLER_SURFACE, patterns: EMAIL_SEND });
    }
    if (defs.length === 0) {
        // No recognised domain: decompose into content checks from the
        // requirement's own significant words, plus interactivity if asked.
        const words = [...new Set(requirement.toLowerCase().match(/[a-z][a-z-]{3,}/g) ?? [])]
            .filter((w) => !STOPWORDS.has(w))
            .slice(0, 8);
        add({
            id: "requirement-content",
            label: "Requirement content is present in the project",
            kind: "content",
            static: true,
            minMatches: Math.max(1, Math.ceil(words.length / 2)),
            patterns: words.map((w) => p(`mentions "${w}"`, new RegExp(`\\b${w.replace(/-/g, "[- ]")}`, "i"))),
        });
        if (/\b(button|click|link|submit|interactive|toggle|menu)\b/i.test(requirement)) {
            add({ id: "requirement-interactive", label: "Interactive element exists", kind: "ui", static: true,
                patterns: [p("button/link", /<button|<a\s|BUTTON|LINK/i), p("click handler", /onclick|addEventListener\(\s*["']click|ACTION\s+"/i)] });
        }
    }
    return defs;
}
/**
 * Decompose a requirement into verifiable checks. Domains (booking,
 * shop, auth, form, contact, search, newsletter, payment, blog,
 * admin) and explicitly named fields are detected by keyword.
 */
export function requirementChecklist(requirement) {
    return checkDefsFor(requirement).map(({ id, label, kind }) => ({ id, label, kind }));
}
function findEvidence(files, patterns, cap = 5) {
    const evidence = [];
    const matchedLabels = new Set();
    for (const [file, content] of entries(files)) {
        for (const pattern of patterns) {
            const match = pattern.re.exec(content);
            if (!match)
                continue;
            matchedLabels.add(pattern.label);
            if (evidence.length < cap)
                evidence.push(`${file}:${lineOf(content, match.index)} — ${pattern.label}`);
        }
    }
    return { evidence, matchedLabels };
}
/**
 * Verify a requirement against evidence in the file map. Honest
 * statuses: "pass" needs positive evidence; "fail" means the artefact
 * is statically absent or an implementation surface exists without
 * the expected behaviour; "unknown" when there is no evidence either
 * way (e.g. runtime/external behaviour with nothing to inspect).
 * Complete only when every check passes.
 */
export function verifyRequirement(requirement, files) {
    const defs = checkDefsFor(requirement);
    const checks = defs.map((def) => {
        const { evidence, matchedLabels } = findEvidence(files, def.patterns);
        const needed = def.minMatches ?? 1;
        let status;
        if (def.id === "payment-no-card-storage") {
            // Special case: raw card fields anywhere flip this to fail,
            // even when a hosted provider is also present.
            const cardFields = findEvidence(files, [p("raw card field", /name\s*=\s*["'][^"']*(?:card[_-]?(?:number|num)|cc[_-]?number|cvv|cvc)/i)]);
            status = cardFields.evidence.length > 0 ? "fail" : matchedLabels.size >= needed ? "pass" : "unknown";
            evidence.push(...cardFields.evidence);
        }
        else if (matchedLabels.size >= needed) {
            status = "pass";
        }
        else if (def.static) {
            status = "fail";
        }
        else if (def.surface && findEvidence(files, def.surface, 1).evidence.length > 0) {
            status = "fail";
        }
        else {
            status = "unknown";
        }
        return { id: def.id, label: def.label, kind: def.kind, status, evidence };
    });
    const passed = checks.filter((c) => c.status === "pass").length;
    return {
        requirement,
        checks,
        complete: checks.length > 0 && passed === checks.length,
        score: checks.length === 0 ? 0 : passed / checks.length,
    };
}
/* ------------------------------------------------------------------ */
/* Security audit                                                      */
/* ------------------------------------------------------------------ */
const PLACEHOLDER = /example|test|sample|placeholder|your[-_]|xxx+|change[-_ ]?me|dummy|fake|redacted|insert|todo|none|null|undefined|process\.env|getenv|\$_ENV|\$\{/i;
function isPlaceholderSecret(value) {
    return PLACEHOLDER.test(value) || /^(.)\1+$/.test(value) || value.length < 8;
}
/**
 * Static security scan. Codes:
 *  KSEC001 hardcoded secret/API key/password   KSEC002 eval-like code
 *  KSEC003 unsafe DOM injection (innerHTML…)   KSEC004 SQL concatenation
 *  KSEC005 unescaped echo of request data      KSEC006 form w/o validation
 *  KSEC007 http:// resource                    KSEC008 javascript: URL
 *  KSEC009 password handling without hashing   KSEC010 target=_blank w/o rel
 * Obvious placeholders (example/test/your-key/…) are not flagged.
 */
export function securityAudit(files) {
    const findings = [];
    const allText = entries(files).map(([, c]) => c).join("\n");
    const hasHashing = /password_hash|password_verify|bcrypt|argon2|scrypt|pbkdf2|hashPassword/i.test(allText);
    const hasValidationAnywhere = /validat|checkValidity|filter_var|REQUIRED\s+TRUE|\brequired\b/i.test(allText);
    const secretPatterns = [
        { label: "hardcoded credential assignment", re: /\b(?:api[_-]?key|apikey|secret|client[_-]?secret|access[_-]?token|auth[_-]?token|password|passwd|private[_-]?key)\b\s*[:=]\s*["'`]([^"'`\s]{8,})["'`]/gi },
        { label: "known API token format", re: /\b(?:sk-[A-Za-z0-9]{20,}|sk_live_[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[A-Za-z0-9_-]{20,})/g },
        { label: "embedded private key", re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
    ];
    for (const [file, content] of entries(files)) {
        const lang = languageOf(file);
        const push = (f) => { findings.push(f); };
        for (const { label, re } of secretPatterns) {
            for (const m of content.matchAll(re)) {
                const value = m[1] ?? m[0];
                if (isPlaceholderSecret(value))
                    continue;
                push({ severity: "error", code: "KSEC001", file, line: lineOf(content, m.index),
                    message: `Possible ${label} in ${file} — secrets must not live in source.`,
                    fix: "Move it to an environment variable / secret store and rotate the exposed value." });
            }
        }
        for (const m of content.matchAll(/\beval\s*\(|\bnew\s+Function\s*\(|set(?:Timeout|Interval)\s*\(\s*["'`]/g)) {
            push({ severity: "error", code: "KSEC002", file, line: lineOf(content, m.index),
                message: `eval-like code execution (${m[0].trim()}) in ${file}.`,
                fix: "Replace with a direct function call or a lookup table; never execute strings." });
        }
        for (const m of content.matchAll(/\.(innerHTML|outerHTML)\s*\+?=\s*([^\n;]+)|document\.write\s*\(|insertAdjacentHTML\s*\(|dangerouslySetInnerHTML/g)) {
            const rhs = (m[2] ?? "").trim();
            const staticLiteral = /^["'`][^"'`+]*["'`]$/.test(rhs);
            push({ severity: staticLiteral ? "info" : "warning", code: "KSEC003", file, line: lineOf(content, m.index),
                message: staticLiteral
                    ? `Static ${m[1] ?? "HTML injection"} assignment in ${file} (safe today, risky if it becomes dynamic).`
                    : `Unsafe DOM injection via ${m[1] ?? m[0].trim()} in ${file} — unescaped data here is XSS.`,
                fix: "Use textContent / createElement, or escape/sanitise before inserting HTML." });
        }
        for (const m of content.matchAll(/(?:\b(?:SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM)\b[^\n;]*?(?:\.\s*\$|\+\s*[A-Za-z_$]|\$\{|\{\$|\$[A-Za-z_]\w*\s*["'])|(?:query|exec|prepare)\s*\([^\n;]*?(?:\.\s*\$|\+\s*[A-Za-z_$]|\$\{))/gi)) {
            push({ severity: "error", code: "KSEC004", file, line: lineOf(content, m.index),
                message: `SQL built by string concatenation/interpolation in ${file} — injection risk.`,
                fix: "Use parameterised queries / prepared statements with bound values." });
        }
        if (lang === "php" || content.includes("<?")) {
            for (const m of content.matchAll(/(?:echo|print|<\?=)[^\n;]*\$_(?:GET|POST|REQUEST|COOKIE)\b[^\n;]*/g)) {
                if (/htmlspecialchars|htmlentities|intval|\(int\)|urlencode/.test(m[0]))
                    continue;
                push({ severity: "error", code: "KSEC005", file, line: lineOf(content, m.index),
                    message: `Unescaped echo of request data in ${file} — reflected XSS.`,
                    fix: "Wrap output in htmlspecialchars(..., ENT_QUOTES, 'UTF-8')." });
            }
        }
        // Forms without any validation hints.
        if (lang === "html" || lang === "php") {
            for (const m of content.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/gi)) {
                const body = m[1] ?? "";
                if (!/<(?:input|textarea|select)\b/i.test(body))
                    continue;
                const hints = /\brequired\b|pattern\s*=|minlength|type\s*=\s*["'](?:email|tel|number|date)["']/i.test(body);
                if (!hints && !hasValidationAnywhere) {
                    push({ severity: "warning", code: "KSEC006", file, line: lineOf(content, m.index),
                        message: `Form in ${file} has no validation hints (required/type/pattern) and no validation code was found.`,
                        fix: "Add required + typed inputs client-side and validate again on the server." });
                }
            }
        }
        if (lang === "kelik") {
            for (const m of content.matchAll(/\bFORM\s+"[^"]*"([\s\S]*?)\n\s*END\b/g)) {
                if (/\bINPUT\b/.test(m[1] ?? "") && !/REQUIRED\s+TRUE/.test(m[1] ?? "") && !hasValidationAnywhere) {
                    push({ severity: "warning", code: "KSEC006", file, line: lineOf(content, m.index),
                        message: `Kelik FORM in ${file} has no REQUIRED fields and no validation was found.`,
                        fix: "Mark fields REQUIRED TRUE and validate submissions on the server." });
                }
            }
        }
        for (const m of content.matchAll(/(?:src|href|action)\s*=\s*["'](http:\/\/[^"']+)["']|url\(\s*["']?(http:\/\/[^)"']+)|@import\s+["'](http:\/\/[^"']+)["']/gi)) {
            const url = m[1] ?? m[2] ?? m[3] ?? "";
            if (/^http:\/\/(?:localhost|127\.0\.0\.1|example\.|www\.w3\.org|schema\.org)/i.test(url))
                continue;
            push({ severity: "warning", code: "KSEC007", file, line: lineOf(content, m.index),
                message: `Insecure http:// resource ${url} in ${file} (mixed content / MITM risk).`,
                fix: "Load the resource over https://." });
        }
        for (const m of content.matchAll(/(?:href|action|src)\s*=\s*["']\s*javascript:|URL\s+"javascript:/gi)) {
            push({ severity: "error", code: "KSEC008", file, line: lineOf(content, m.index),
                message: `javascript: URL in ${file}.`,
                fix: "Use a real link or a button with an event handler instead." });
        }
        if (!hasHashing && /type\s*=\s*["']password["']|TYPE\s+"PASSWORD"|\$_(?:POST|REQUEST)\s*\[\s*["']password["']\s*\]|password\s*===?\s*["'`]/i.test(content)) {
            const m = /type\s*=\s*["']password["']|TYPE\s+"PASSWORD"|\$_(?:POST|REQUEST)\s*\[\s*["']password["']\s*\]|password\s*===?\s*["'`]/i.exec(content);
            push({ severity: "warning", code: "KSEC009", file, line: m ? lineOf(content, m.index) : 1,
                message: `${file} handles passwords but no password hashing (password_hash/bcrypt/argon2/scrypt) appears anywhere in the project.`,
                fix: "Hash passwords with password_hash()/bcrypt/argon2 and verify with the matching verify function." });
        }
        for (const m of content.matchAll(/<a\b[^>]*target\s*=\s*["']_blank["'][^>]*>/gi)) {
            if (/rel\s*=\s*["'][^"']*noopener/i.test(m[0]))
                continue;
            push({ severity: "info", code: "KSEC010", file, line: lineOf(content, m.index),
                message: `target="_blank" link without rel="noopener" in ${file}.`,
                fix: 'Add rel="noopener noreferrer".' });
        }
    }
    return sortFindings(dedupeFindings(findings));
}
/* ------------------------------------------------------------------ */
/* Performance audit                                                   */
/* ------------------------------------------------------------------ */
/**
 * Static performance scan. Codes:
 *  KPERF001 very large file        KPERF002 inline base64 image
 *  KPERF003 render-blocking script KPERF004 image without lazy loading
 *  KPERF005 huge CSS               KPERF006 duplicate include
 *  KPERF007 many external requests KPERF008 huge inline script/style
 */
export function performanceAudit(files) {
    const findings = [];
    for (const [file, content] of entries(files)) {
        const lang = languageOf(file);
        const bytes = content.length;
        if (lang === "css" && bytes > 50_000) {
            findings.push({ severity: bytes > 150_000 ? "error" : "warning", code: "KPERF005", file,
                message: `Stylesheet ${file} is ${Math.round(bytes / 1024)} KB — huge CSS delays first paint.`,
                fix: "Split per-page CSS, remove unused rules, and minify." });
        }
        else if (bytes > 100_000) {
            findings.push({ severity: bytes > 500_000 ? "error" : "warning", code: "KPERF001", file,
                message: `File ${file} is ${Math.round(bytes / 1024)} KB — very large for a web asset.`,
                fix: "Split, minify, compress, or load it lazily." });
        }
        for (const m of content.matchAll(/data:image\/[a-z0-9.+-]+;base64,([A-Za-z0-9+/=]+)/gi)) {
            const size = (m[1] ?? "").length;
            if (size < 2_000)
                continue;
            findings.push({ severity: size > 50_000 ? "error" : "warning", code: "KPERF002", file, line: lineOf(content, m.index),
                message: `Inline base64 image (~${Math.round(size / 1024)} KB of text) in ${file} — it cannot be cached or lazy-loaded.`,
                fix: "Serve the image as a file with width/height and loading=\"lazy\"." });
        }
        const head = /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(content);
        if (head) {
            const headStart = head.index;
            for (const m of (head[1] ?? "").matchAll(/<script\b[^>]*\bsrc\s*=\s*["'][^"']+["'][^>]*>/gi)) {
                if (/\bdefer\b|\basync\b|type\s*=\s*["']module["']/i.test(m[0]))
                    continue;
                findings.push({ severity: "warning", code: "KPERF003", file, line: lineOf(content, headStart + m.index),
                    message: `Render-blocking script in <head> of ${file} (no defer/async/module).`,
                    fix: "Add defer, or move the script to the end of <body>." });
            }
        }
        let imgIndex = 0;
        for (const m of content.matchAll(/<img\b[^>]*>/gi)) {
            imgIndex += 1;
            if (/loading\s*=/i.test(m[0]) || /fetchpriority\s*=\s*["']high["']/i.test(m[0]))
                continue;
            findings.push({ severity: imgIndex === 1 ? "info" : "warning", code: "KPERF004", file, line: lineOf(content, m.index),
                message: `Image #${imgIndex} in ${file} has no loading attribute${imgIndex === 1 ? " (fine if it is the hero; lazy-load the rest)" : ""}.`,
                fix: 'Add loading="lazy" (and width/height) to below-the-fold images.' });
        }
        const includes = new Map();
        for (const m of content.matchAll(/<(?:script|link)\b[^>]*(?:src|href)\s*=\s*["']([^"']+)["'][^>]*>|@import\s+(?:url\()?["']([^"']+)["']/gi)) {
            const ref = m[1] ?? m[2] ?? "";
            if (!ref)
                continue;
            const lines = includes.get(ref) ?? [];
            lines.push(lineOf(content, m.index));
            includes.set(ref, lines);
        }
        for (const [ref, lines] of [...includes.entries()].sort()) {
            if (lines.length < 2)
                continue;
            findings.push({ severity: "warning", code: "KPERF006", file, line: lines[1],
                message: `${ref} is included ${lines.length} times in ${file} (lines ${lines.join(", ")}).`,
                fix: "Include it once." });
        }
        const external = new Set();
        for (const m of content.matchAll(/(?:src|href)\s*=\s*["'](https?:\/\/[^"']+)["']/gi))
            external.add(m[1]);
        if (external.size > 15) {
            findings.push({ severity: "warning", code: "KPERF007", file,
                message: `${file} references ${external.size} distinct external resources — many requests slow the page.`,
                fix: "Bundle/self-host assets and drop unused third-party resources." });
        }
        for (const m of content.matchAll(/<(script|style)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
            const size = (m[2] ?? "").length;
            if (size < 20_000)
                continue;
            findings.push({ severity: "warning", code: "KPERF008", file, line: lineOf(content, m.index),
                message: `Inline <${m[1]}> block of ~${Math.round(size / 1024)} KB in ${file} cannot be cached separately.`,
                fix: `Move it to an external ${(m[1] ?? "").toLowerCase() === "style" ? ".css" : ".js"} file.` });
        }
    }
    return sortFindings(dedupeFindings(findings));
}
/* ------------------------------------------------------------------ */
/* Code review                                                         */
/* ------------------------------------------------------------------ */
/**
 * Deterministic code-review scan. Codes:
 *  KREV001 duplicated long line   KREV002 TODO/FIXME marker
 *  KREV003 console.log left in    KREV004 dead link to a missing file
 *  KREV005 inconsistent file naming  KREV006 lorem-ipsum placeholder
 *  KREV007 very long line
 */
export function codeReview(files) {
    const findings = [];
    const paths = new Set(Object.keys(files));
    const stems = new Set([...paths].map((path) => stem(path)));
    // Duplicated long lines across the project.
    const lineOccurrences = new Map();
    for (const [file, content] of entries(files)) {
        if (languageOf(file) === "markdown" || languageOf(file) === "json")
            continue;
        content.split("\n").forEach((raw, i) => {
            const line = raw.trim();
            if (line.length < 40)
                return;
            if (/^(?:\/\/|\*|<!--|import\b|export\b|from\b|#include)/.test(line))
                return;
            const existing = lineOccurrences.get(line);
            if (existing)
                existing.count += 1;
            else
                lineOccurrences.set(line, { file, line: i + 1, count: 1 });
        });
    }
    const duplicated = [...lineOccurrences.entries()]
        .filter(([, occ]) => occ.count >= 3)
        .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))
        .slice(0, 25);
    for (const [line, occ] of duplicated) {
        findings.push({ severity: "warning", code: "KREV001", file: occ.file, line: occ.line,
            message: `Line repeated ${occ.count} times across the project: "${line.slice(0, 80)}${line.length > 80 ? "…" : ""}"`,
            fix: "Extract it into a shared component/function/partial." });
    }
    for (const [file, content] of entries(files)) {
        const lang = languageOf(file);
        for (const m of content.matchAll(/\b(TODO|FIXME|HACK|XXX)\b[:\s]*([^\n]{0,80})/g)) {
            findings.push({ severity: m[1] === "FIXME" ? "warning" : "info", code: "KREV002", file, line: lineOf(content, m.index),
                message: `${m[1]} marker in ${file}${m[2]?.trim() ? `: ${m[2].trim()}` : ""}.`,
                fix: "Resolve it or track it as an issue; do not ship the marker." });
        }
        if (["javascript", "typescript", "html"].includes(lang)) {
            for (const m of content.matchAll(/\bconsole\.(log|debug|info)\s*\(/g)) {
                findings.push({ severity: "info", code: "KREV003", file, line: lineOf(content, m.index),
                    message: `console.${m[1]} left in ${file}.`,
                    fix: "Remove debug logging before shipping (keep console.error for real failures)." });
            }
        }
        for (const m of content.matchAll(/lorem\s+ipsum/gi)) {
            findings.push({ severity: "warning", code: "KREV006", file, line: lineOf(content, m.index),
                message: `Lorem-ipsum placeholder text in ${file}.`,
                fix: "Replace with real copy." });
            break; // once per file is enough
        }
        if (["javascript", "typescript", "php", "css", "kelik"].includes(lang)) {
            let reported = 0;
            content.split("\n").forEach((raw, i) => {
                if (raw.length > 240 && reported < 5) {
                    reported += 1;
                    findings.push({ severity: "info", code: "KREV007", file, line: i + 1,
                        message: `Very long line (${raw.length} chars) in ${file} — hard to review.`,
                        fix: "Wrap or split the line." });
                }
            });
        }
        // Dead links to missing local files.
        const refs = [];
        for (const m of content.matchAll(/(?:href|src|action)\s*=\s*["']([^"']+)["']/gi))
            refs.push({ ref: m[1], index: m.index });
        if (lang === "kelik") {
            for (const m of content.matchAll(/\bURL\s+"([^"]+)"/g))
                refs.push({ ref: m[1], index: m.index });
        }
        for (const { ref, index } of refs) {
            if (!ref || isExternalRef(ref) || ref.includes("${") || ref.includes("{{"))
                continue;
            const resolved = resolveRef(file, ref);
            if (!resolved)
                continue;
            if (paths.has(resolved))
                continue;
            // contact.html is satisfied by contact.kelik (compiled output).
            if (/\.html?$/i.test(resolved) && stems.has(stem(resolved)))
                continue;
            if (!/\.[a-z0-9]{2,5}$/i.test(resolved))
                continue; // extensionless route — cannot judge
            findings.push({ severity: "error", code: "KREV004", file, line: lineOf(content, index),
                message: `Dead link in ${file}: "${ref}" resolves to missing local file ${resolved}.`,
                fix: "Create the target file or fix the link." });
        }
    }
    // Inconsistent file naming styles.
    const styleOf = (name) => {
        if (/^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(name))
            return "kebab-case";
        if (/^[a-z0-9]+(?:_[a-z0-9]+)+$/.test(name))
            return "snake_case";
        if (/^[a-z]+(?:[A-Z][a-z0-9]*)+$/.test(name))
            return "camelCase";
        if (/^[A-Z][a-z0-9]+(?:[A-Z][a-z0-9]*)+$/.test(name))
            return "PascalCase";
        return null;
    };
    const byStyle = new Map();
    for (const path of [...paths].sort()) {
        if (["index", "main", "package", "kelik", "README", "LICENSE"].includes(stem(path)))
            continue;
        const style = styleOf(stem(path));
        if (!style)
            continue;
        const list = byStyle.get(style) ?? [];
        list.push(path);
        byStyle.set(style, list);
    }
    if (byStyle.size >= 2) {
        const detail = [...byStyle.entries()].sort().map(([style, list]) => `${style} (${list.slice(0, 3).join(", ")})`).join(" vs ");
        findings.push({ severity: "info", code: "KREV005",
            message: `Inconsistent file naming styles: ${detail}.`,
            fix: "Pick one naming style for files and rename the outliers." });
    }
    return sortFindings(dedupeFindings(findings));
}
const NAMED_COLORS = {
    white: [255, 255, 255], black: [0, 0, 0], red: [255, 0, 0], green: [0, 128, 0],
    blue: [0, 0, 255], yellow: [255, 255, 0], gray: [128, 128, 128], grey: [128, 128, 128],
    silver: [192, 192, 192], navy: [0, 0, 128], orange: [255, 165, 0], purple: [128, 0, 128],
};
function parseColor(value) {
    const v = value.trim().toLowerCase();
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(v);
    if (hex) {
        const h = hex[1];
        const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
        return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
    }
    const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(v);
    if (rgb)
        return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
    return NAMED_COLORS[v] ?? null;
}
function contrastRatio(a, b) {
    const luminance = ([r, g, bl]) => {
        const channel = (c) => {
            const s = c / 255;
            return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(bl);
    };
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}
function visualChecksForHtml(file, html) {
    const checks = [];
    if (!/<meta\b[^>]*name\s*=\s*["']viewport["']/i.test(html)) {
        checks.push({ severity: "error", code: "KVIS001", file,
            message: `${file} has no viewport meta — it will not lay out correctly at 390px.`,
            fix: 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.' });
    }
    const h1Count = [...html.matchAll(/<h1\b/gi)].length;
    if (h1Count !== 1) {
        checks.push({ severity: "warning", code: "KVIS002", file,
            message: `${file} has ${h1Count} <h1> element(s); exactly one is expected.`,
            fix: h1Count === 0 ? "Add a single descriptive <h1>." : "Demote extra <h1>s to <h2>." });
    }
    for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
        if (/\balt\s*=/i.test(m[0]))
            continue;
        checks.push({ severity: "warning", code: "KVIS003", file, line: lineOf(html, m.index),
            message: `Image without alt text in ${file}.`,
            fix: 'Add alt="…" (or alt="" for purely decorative images).' });
    }
    for (const m of html.matchAll(/<(a|button|input|select)\b[^>]*>/gi)) {
        const tag = m[0];
        const styleWidth = /(?:^|[;\s"'])width\s*:\s*(\d+(?:\.\d+)?)px/i.exec(tag);
        const styleHeight = /(?:^|[;\s"'])height\s*:\s*(\d+(?:\.\d+)?)px/i.exec(tag);
        const attrWidth = /\bwidth\s*=\s*["'](\d+)["']/i.exec(tag);
        const width = Number(styleWidth?.[1] ?? attrWidth?.[1] ?? NaN);
        const height = Number(styleHeight?.[1] ?? NaN);
        if ((Number.isFinite(width) && width > 0 && width < 44) || (Number.isFinite(height) && height > 0 && height < 44)) {
            checks.push({ severity: "warning", code: "KVIS004", file, line: lineOf(html, m.index),
                message: `Tap-target risk in ${file}: <${m[1]}> is sized ${Number.isFinite(width) ? `${width}px wide` : ""}${Number.isFinite(height) ? ` ${height}px tall` : ""} (< 44px).`,
                fix: "Give interactive elements at least a 44×44px hit area." });
        }
    }
    for (const m of html.matchAll(/(?:^|[;{\s"'])(min-)?width\s*:\s*(\d+)px/gi)) {
        const width = Number(m[2]);
        if (width <= 390)
            continue;
        checks.push({ severity: "warning", code: "KVIS005", file, line: lineOf(html, m.index),
            message: `Fixed ${m[1] ?? ""}width ${width}px in ${file} overflows a 390px viewport.`,
            fix: "Use max-width:100% / responsive units, or add a mobile media query." });
    }
    // Simple contrast-risk pairs: color + background in one block.
    const blocks = [
        ...[...html.matchAll(/style\s*=\s*["']([^"']+)["']/gi)].map((m) => ({ css: m[1], index: m.index })),
        ...[...html.matchAll(/\{([^{}]*)\}/g)].map((m) => ({ css: m[1], index: m.index })),
    ];
    for (const { css, index } of blocks) {
        const fg = /(?:^|;)\s*color\s*:\s*([^;]+)/i.exec(css);
        const bg = /background(?:-color)?\s*:\s*([^;]+)/i.exec(css);
        if (!fg || !bg)
            continue;
        const fgColor = parseColor(fg[1].split(/\s+/)[0] ?? "");
        const bgColor = parseColor(bg[1].split(/\s+/)[0] ?? "");
        if (!fgColor || !bgColor)
            continue;
        const ratio = contrastRatio(fgColor, bgColor);
        if (ratio >= 4.5)
            continue;
        checks.push({ severity: "warning", code: "KVIS006", file, line: lineOf(html, index),
            message: `Contrast risk in ${file}: text ${fg[1]?.trim()} on background ${bg[1]?.trim()} is ${ratio.toFixed(2)}:1 (< 4.5:1).`,
            fix: "Darken the text or lighten the background to reach 4.5:1." });
    }
    return checks;
}
/**
 * Per-page visual checks for HTML and Kelik pages (Kelik pages are
 * compiled first; source checks run when compilation fails).
 * Codes: KVIS001 viewport, KVIS002 h1 count, KVIS003 img alt,
 * KVIS004 tap target, KVIS005 fixed-width overflow, KVIS006 contrast.
 */
export function visualTestPlan(files) {
    const pages = [];
    for (const [file, content] of entries(files)) {
        const lang = languageOf(file);
        if (lang === "html") {
            pages.push({ file, checks: sortFindings(dedupeFindings(visualChecksForHtml(file, content))) });
        }
        else if (lang === "kelik" && /^\s*PAGE\s+"/m.test(content)) {
            const result = compile(content, { sourceName: basename(file) });
            if (result.html !== null) {
                pages.push({ file, checks: sortFindings(dedupeFindings(visualChecksForHtml(file, result.html))) });
            }
            else {
                const checks = [{
                        severity: "warning", code: "KVIS001", file,
                        message: `${file} does not compile, so viewport/visual checks could not run on rendered output.`,
                        fix: "Fix the compile errors, then re-run the visual plan.",
                    }];
                const h1Count = [...content.matchAll(/^\s*H1\s+"/gm)].length;
                if (h1Count !== 1) {
                    checks.push({ severity: "warning", code: "KVIS002", file,
                        message: `${file} has ${h1Count} H1 heading(s); exactly one is expected.`,
                        fix: "Keep a single H1 per page." });
                }
                for (const m of content.matchAll(/\bIMAGE\b([\s\S]*?)(?=\n\s*(?:IMAGE|H1|H2|P|SECTION|END)\b|$)/g)) {
                    if (/\bALT\s+"/.test(m[1] ?? ""))
                        continue;
                    checks.push({ severity: "warning", code: "KVIS003", file, line: lineOf(content, m.index),
                        message: `IMAGE without ALT in ${file}.`,
                        fix: 'Add ALT "…" describing the image.' });
                }
                pages.push({ file, checks: sortFindings(dedupeFindings(checks)) });
            }
        }
    }
    const ok = pages.every((page) => page.checks.every((c) => c.severity === "info"));
    return { pages, viewports: [390, 768, 1300], ok };
}
/* ------------------------------------------------------------------ */
/* Dependency audit                                                    */
/* ------------------------------------------------------------------ */
/**
 * Dependency scan. Codes:
 *  KDEP001 unpinned version (*, latest, x)  KDEP002 duplicate dependency
 *  KDEP003 CDN resource without integrity   KDEP004 missing local import
 *  KDEP005 invalid package.json             KDEP006 unpinned git/URL dep
 */
export function dependencyAudit(files) {
    const findings = [];
    const paths = new Set(Object.keys(files));
    const localImportExists = (fromFile, ref) => {
        const resolved = resolveRef(fromFile, ref);
        const candidates = [
            resolved,
            `${resolved}.js`, `${resolved}.ts`, `${resolved}.tsx`, `${resolved}.jsx`, `${resolved}.mjs`, `${resolved}.json`, `${resolved}.css`,
            `${resolved}/index.js`, `${resolved}/index.ts`,
            resolved.replace(/\.js$/, ".ts"), resolved.replace(/\.mjs$/, ".mts"),
        ];
        return candidates.some((c) => paths.has(c));
    };
    for (const [file, content] of entries(files)) {
        const lang = languageOf(file);
        if (basename(file) === "package.json") {
            let parsed = null;
            try {
                parsed = JSON.parse(content);
            }
            catch {
                findings.push({ severity: "error", code: "KDEP005", file,
                    message: `${file} is not valid JSON.`,
                    fix: "Fix the JSON syntax so tooling can read dependencies." });
            }
            if (parsed) {
                const sections = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];
                const seenIn = new Map();
                for (const section of sections) {
                    const deps = parsed[section];
                    if (!deps || typeof deps !== "object" || Array.isArray(deps))
                        continue;
                    for (const [name, version] of Object.entries(deps).sort()) {
                        const spec = typeof version === "string" ? version : String(version);
                        if (/^(?:\*|latest|x|X|)$/.test(spec.trim()) || /(?:^|\.)x(?:\.|$)/i.test(spec)) {
                            findings.push({ severity: "warning", code: "KDEP001", file,
                                message: `Dependency "${name}" in ${section} is unpinned ("${spec}") — builds are not reproducible.`,
                                fix: `Pin "${name}" to a tested version range (e.g. ^1.2.3).` });
                        }
                        if (/^(?:git\+|github:|https?:\/\/)/.test(spec) && !/#[0-9a-f]{7,40}\b/.test(spec)) {
                            findings.push({ severity: "warning", code: "KDEP006", file,
                                message: `Dependency "${name}" uses an unpinned git/URL spec ("${spec}") with no commit hash.`,
                                fix: "Pin it to a commit hash or a published version." });
                        }
                        const previous = seenIn.get(name);
                        if (previous && previous !== section) {
                            findings.push({ severity: "warning", code: "KDEP002", file,
                                message: `Dependency "${name}" is declared in both ${previous} and ${section}.`,
                                fix: `Keep "${name}" in one section only.` });
                        }
                        else {
                            seenIn.set(name, section);
                        }
                    }
                }
                // Raw duplicate keys inside one section (JSON.parse hides them).
                for (const section of sections) {
                    const block = new RegExp(`"${section}"\\s*:\\s*\\{([\\s\\S]*?)\\}`).exec(content);
                    if (!block)
                        continue;
                    const names = [...(block[1] ?? "").matchAll(/"([^"]+)"\s*:/g)].map((m) => m[1]);
                    for (const name of [...new Set(names)].sort()) {
                        if (names.filter((n) => n === name).length > 1) {
                            findings.push({ severity: "warning", code: "KDEP002", file,
                                message: `Dependency "${name}" appears more than once in ${section} of ${file}.`,
                                fix: `Remove the duplicate "${name}" entry.` });
                        }
                    }
                }
            }
        }
        for (const m of content.matchAll(/<(script|link)\b[^>]*>/gi)) {
            const tag = m[0];
            const ref = /(?:src|href)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1] ?? "";
            if (!/^(?:https?:)?\/\//i.test(ref))
                continue;
            if (m[1]?.toLowerCase() === "link" && !/rel\s*=\s*["']stylesheet["']/i.test(tag))
                continue;
            if (/\bintegrity\s*=/i.test(tag))
                continue;
            findings.push({ severity: "warning", code: "KDEP003", file, line: lineOf(content, m.index),
                message: `External ${m[1]} ${ref} in ${file} has no integrity hash (SRI).`,
                fix: 'Add integrity="sha384-…" and crossorigin="anonymous", or self-host it.' });
        }
        if (["javascript", "typescript"].includes(lang)) {
            for (const m of content.matchAll(/(?:\bfrom\s+|\bimport\s*\(|\brequire\s*\(\s*|\bimport\s+)["'](\.{1,2}\/[^"']+)["']/g)) {
                const ref = m[1];
                if (localImportExists(file, ref))
                    continue;
                findings.push({ severity: "error", code: "KDEP004", file, line: lineOf(content, m.index),
                    message: `Missing local import "${ref}" in ${file}.`,
                    fix: "Create the imported file or fix the path." });
            }
        }
        if (lang === "css") {
            for (const m of content.matchAll(/@import\s+(?:url\()?["']([^"']+)["']/gi)) {
                const ref = m[1];
                if (isExternalRef(ref) || localImportExists(file, ref))
                    continue;
                findings.push({ severity: "error", code: "KDEP004", file, line: lineOf(content, m.index),
                    message: `Missing local @import "${ref}" in ${file}.`,
                    fix: "Create the imported stylesheet or fix the path." });
            }
        }
        if (lang === "php") {
            for (const m of content.matchAll(/\b(?:include|include_once|require|require_once)\s*\(?\s*["']([^"']+)["']/g)) {
                const ref = m[1];
                if (isExternalRef(ref) || paths.has(resolveRef(file, ref)))
                    continue;
                findings.push({ severity: "error", code: "KDEP004", file, line: lineOf(content, m.index),
                    message: `Missing local include "${ref}" in ${file}.`,
                    fix: "Create the included file or fix the path." });
            }
        }
    }
    return sortFindings(dedupeFindings(findings));
}
//# sourceMappingURL=verify.js.map