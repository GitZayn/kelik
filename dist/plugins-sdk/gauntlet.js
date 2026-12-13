/**
 * Kelik Plugin SDK — the extension gauntlet (spec 3.15).
 *
 * `kelik extension test` runs the full verification pipeline an
 * extension must pass before anyone installs it:
 *
 * 1. manifest + package validation (KL3150–KL3155)
 * 2. permission audit (KL3156/KL3157)
 * 3. a test page is synthesized — DATA declarations from the
 *    manifest schemas (LOCAL tables with seed rows), every
 *    component USEd with sample settings — and compiled
 * 4. the compiled page must pass `kelik verify` (proof recomputed)
 * 5. accessibility errors fail
 * 6. budgets: the extension's byte delta over an empty page and
 *    its external-request count must fit the declared budgets
 * 7. XSS fuzz: every setting is fed hostile payloads; each must
 *    come out inert (escaped in output, proof still valid) or be
 *    refused by the compiler — never executable
 *
 * The same gauntlet runs in Studio before install and in the
 * registry CI for the "Verified" badge. Passing locally is
 * necessary but never sufficient for install: Studio re-runs the
 * build gate on the owner's real site.
 */
import { a11yReport } from "../a11y.js";
import { compile } from "../compiler.js";
import { hasErrors } from "../diagnostics.js";
import { SPEC_VERSION } from "../grammar.js";
import { verifyDocument } from "../verify.js";
import { auditPackage } from "./audit.js";
import { validateSettingValue, } from "./manifest.js";
import { loadPackage } from "./package.js";
function q(value) {
    return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, "\\n")}"`;
}
function sampleForSetting(setting, testSettings) {
    const fromTest = testSettings?.[setting.name];
    if (fromTest !== undefined)
        return fromTest;
    if (setting.default !== undefined && setting.default !== "")
        return setting.default;
    switch (setting.type) {
        case "NUMBER":
            return "42";
        case "BOOL":
            return "TRUE";
        case "CHOICE":
            return setting.choices?.[0] ?? "";
        case "COLOR":
            return "#0B6E4F";
        case "URL":
            return "https://example.com";
        case "TEL":
            return "+447482795329";
        default:
            return setting.required ? `Sample ${setting.label.toLowerCase()}` : "";
    }
}
function sampleForProp(type, name) {
    const t = type.toUpperCase();
    if (t === "NUMBER" || t === "MONEY")
        return "42";
    if (t === "BOOL" || t === "BOOLEAN")
        return "TRUE";
    if (t === "URL")
        return "https://example.com";
    if (t === "EMAIL")
        return "owner@example.co.uk";
    if (t === "TEL")
        return "+447482795329";
    if (/url$/i.test(name))
        return "https://example.com";
    if (/alt$/i.test(name))
        return "Sample photo description";
    if (/^(img|photo|image|src|source)/i.test(name))
        return "images/sample.jpg";
    return "Sample text";
}
function seedValue(field) {
    switch (field.type) {
        case "NUMBER":
        case "MONEY":
            return "42";
        case "BOOL":
            return "TRUE";
        case "EMAIL":
            return "owner@example.co.uk";
        case "TEL":
            return "+447482795329";
        case "DATE":
            return "2026-12-11";
        case "URL":
            return "https://example.com";
        case "CHOICE":
            return field.choices?.[0] ?? "Sample";
        default:
            return `Sample ${field.name.replace(/_/g, " ")}`;
    }
}
/** Synthesize the test page the gauntlet compiles. */
export function buildTestPageSource(manifest, audit, settingOverrides = {}) {
    const lines = [
        `// kelik: ${SPEC_VERSION}`,
        `PAGE "Extension test"`,
        "",
        "HEAD",
        `    TITLE "Extension test"`,
        `    DESCRIPTION "Gauntlet test page for the ${manifest.name} extension."`,
        "END HEAD",
        "",
    ];
    for (const decl of manifest.data) {
        lines.push(`DATA ${q(decl.table)} LOCAL`);
        for (const field of decl.fields) {
            const choices = field.type === "CHOICE" && field.choices ? ` ${q(field.choices.join(","))}` : "";
            lines.push(`    FIELD ${q(field.name)} ${field.type}${choices}${field.required ? " REQUIRED" : ""}`);
        }
        const seeds = decl.seed && decl.seed.length > 0 ? decl.seed : [Object.fromEntries(decl.fields.map((f) => [f.name, seedValue(f)]))];
        for (const row of seeds) {
            lines.push("    RECORD");
            for (const field of decl.fields) {
                const value = row[field.name] ?? seedValue(field);
                lines.push(`        ${q(field.name)} ${q(value)}`);
            }
            lines.push("    END RECORD");
        }
        lines.push("END DATA", "");
    }
    lines.push("BODY", `    H1 "Extension test"`);
    for (const component of audit.components) {
        lines.push(`    USE ${q(component.name)}`);
        for (const prop of component.props) {
            const setting = manifest.settings.find((s) => s.component === component.name && s.prop === prop.name);
            let value;
            if (setting) {
                value = settingOverrides[setting.name] ?? sampleForSetting(setting, null);
            }
            else if (prop.defaultValue !== null) {
                continue; // the component default applies
            }
            else if (prop.required) {
                value = sampleForProp(prop.type, prop.name);
            }
            else {
                continue;
            }
            lines.push(`        ${prop.name} ${q(value)}`);
        }
        lines.push("    END USE");
    }
    lines.push("END BODY", "END PAGE", "");
    return lines.join("\n");
}
const XSS_PAYLOADS = [
    `<script>alert(1)</script>`,
    `"><img src=x onerror=alert(1)>`,
    `javascript:alert(1)`,
    `</script><script>alert(2)</script>`,
    `" onmouseover="alert(1)`,
    `{{7*7}}`,
    `'; DROP TABLE users; --`,
    `<svg onload=alert(1)>`,
    `https://example.com" onclick="alert(1)`,
    `\u0000\u0007control`,
    `//evil.example/track.gif`,
    `\\\\evil.example\\track.gif`,
    `java\tscript:alert(1)`,
    `@evil.example`,
    `</style><script>alert(3)</script>`,
    `Arial /*`,
    `image-set("https://evil.example/track.gif" 1x)`,
    `\\75rl(https://evil.example/track.gif)`,
];
/** Markers that must never appear unescaped in compiled output. */
/**
 * Find executable payload residue in compiled output. Text nodes
 * are stripped first (payload text between > and < is inert),
 * legitimate <script> blocks are scanned with a string-state
 * machine (a payload inside a properly escaped JS string is
 * inert; alert( outside a string is not), and the remaining tag
 * soup is checked for injected tags/attributes.
 */
function findExecutable(html) {
    const tagPatterns = [
        [/<script[\s>]/i, "an injected <script> tag"],
        [/<img[^>]*\bonerror\s*=/i, "an <img> with an onerror handler"],
        [/<svg[^>]*\bonload\s*=/i, "an <svg> with an onload handler"],
        [/\bon\w+\s*=\s*"/i, "an inline event-handler attribute"],
        [/\b(?:href|src|action)\s*=\s*"[\s\u0000-\u001f]*j[\s\u0000-\u001f]*a[\s\u0000-\u001f]*v[\s\u0000-\u001f]*a[\s\u0000-\u001f]*s[\s\u0000-\u001f]*c[\s\u0000-\u001f]*r[\s\u0000-\u001f]*i[\s\u0000-\u001f]*p[\s\u0000-\u001f]*t\s*:/i, "a javascript: URL (possibly control-obfuscated)"],
        [/\b(?:href|src|action|poster)\s*=\s*"[/\\]{2}/i, "a protocol-relative URL to another origin"],
        [/\b(?:href|src|action)\s*=\s*"https?:\/\/[^"\/@]*@/i, "a URL with userinfo hiding the real host"],
        [/<\/style>\s*<script/i, "a </style> breakout into script"],
        [/image-set\s*\(\s*["']?https?:/i, "a CSS image-set() remote fetch"],
        [/<iframe[\s>]/i, "an injected <iframe>"],
        [/<object[\s>]/i, "an injected <object>"],
        [/<embed[\s>]/i, "an injected <embed>"],
        [/\bsrcdoc\s*=/i, "a srcdoc attribute"],
    ];
    const scriptRegions = [];
    const withoutScripts = html.replace(/<script\b[^>]*>([\s\S]*?)<\/script>/gi, (_m, body) => {
        scriptRegions.push(body);
        return "";
    });
    const tagSoup = withoutScripts.replace(/>[^<]*</g, "><");
    for (const [pattern, label] of tagPatterns) {
        if (pattern.test(tagSoup))
            return label;
    }
    for (const body of scriptRegions) {
        const hit = scanScript(body);
        if (hit)
            return hit;
    }
    return null;
}
/** Scan JS for payload code outside string literals. */
function scanScript(js) {
    let inString = null;
    for (let i = 0; i < js.length; i += 1) {
        const ch = js[i];
        if (inString) {
            if (ch === "\\")
                i += 1;
            else if (ch === inString)
                inString = null;
            continue;
        }
        if (ch === '"' || ch === "'" || ch === "`") {
            inString = ch;
            continue;
        }
        const rest = js.slice(i, i + 24);
        if (/^alert\s*\(/.test(rest))
            return "payload code (alert() outside a string) in a script";
        if (/^eval\s*\(/.test(rest))
            return "payload code (eval() outside a string) in a script";
        if (/^document\.write\s*\(/.test(rest))
            return "payload code (document.write outside a string) in a script";
    }
    return null;
}
function fuzzSettings(manifest, audit, testSettings) {
    const failures = [];
    let cases = 0;
    const baseOverrides = {};
    for (const setting of manifest.settings) {
        baseOverrides[setting.name] = sampleForSetting(setting, testSettings);
    }
    for (const setting of manifest.settings) {
        for (const payload of XSS_PAYLOADS) {
            cases += 1;
            // A value the setting's own type validation rejects is a
            // pass: Studio would refuse it before it reaches a page.
            if (validateSettingValue(setting, payload) !== null)
                continue;
            const source = buildTestPageSource(manifest, audit, { ...baseOverrides, [setting.name]: payload });
            const result = compile(source, { expand: { externalComponents: audit.components } });
            if (result.output === null)
                continue; // refused by the compiler: inert
            const hit = findExecutable(result.output);
            if (hit) {
                failures.push({
                    code: "KL3157",
                    severity: "error",
                    message: `Setting "${setting.name}" let a hostile value reach the page executable: payload ${JSON.stringify(payload)} produced ${hit} in the compiled output.`,
                    fix: "Settings flow through Kelik's escaping by construction — check the component does not place this prop somewhere raw (there is no raw sink in Kelik; report this as a Kelik bug if it reproduces).",
                    path: `settings.${setting.name}`,
                });
                continue;
            }
            const verification = verifyDocument(result.output);
            if (!verification.ok) {
                failures.push({
                    code: "KL3157",
                    severity: "error",
                    message: `Setting "${setting.name}" with payload ${JSON.stringify(payload)} produced a page whose proof does not verify.`,
                    fix: "The value must stay inert data. Check how the prop is used in the component.",
                    path: `settings.${setting.name}`,
                });
            }
        }
    }
    return { cases, failures };
}
/** Run the full gauntlet on an already-loaded package. */
export function testPackage(pkg) {
    const manifest = pkg.manifest;
    const checks = [];
    const diagnostics = [];
    const metrics = { deltaBytes: 0, externalRequests: 0, particles: 0, fuzzCases: 0 };
    checks.push({
        name: "manifest",
        ok: true,
        detail: `${manifest.name} ${manifest.version} by ${manifest.author} — ${manifest.components.length} component(s), ${manifest.settings.length} setting(s), ${manifest.data.length} data table(s).`,
    });
    const audit = auditPackage(pkg);
    diagnostics.push(...audit.diagnostics);
    metrics.particles = audit.particles;
    const auditErrors = audit.diagnostics.filter((d) => d.severity === "error");
    checks.push({
        name: "permission-audit",
        ok: auditErrors.length === 0,
        detail: auditErrors.length === 0
            ? `Components touch only what the manifest declares (reads: ${audit.usedData.read.join(", ") || "none"}; writes: ${audit.usedData.write.join(", ") || "none"}; link hosts: ${audit.usedHosts.links.join(", ") || "none"}; media hosts: ${audit.usedHosts.media.join(", ") || "none"}; particles: ${audit.particles}).`
            : `${auditErrors.length} permission problem(s) — see diagnostics.`,
    });
    const testPageSource = buildTestPageSource(manifest, audit, Object.fromEntries(manifest.settings.map((s) => [s.name, sampleForSetting(s, pkg.testSettings)])));
    let testPageOutput = null;
    if (auditErrors.length === 0) {
        const compiled = compile(testPageSource, { expand: { externalComponents: audit.components } });
        for (const d of compiled.diagnostics) {
            if (d.severity === "error") {
                diagnostics.push({
                    code: "KL3152",
                    severity: "error",
                    message: `Test page compile: ${d.code} ${d.message}`,
                    fix: "Fix the component source or the sample values in test/settings.json; kelik check on the test page shows the same diagnostics.",
                });
            }
        }
        testPageOutput = compiled.output;
        checks.push({
            name: "compile",
            ok: compiled.output !== null && !hasErrors(compiled.diagnostics),
            detail: compiled.output !== null
                ? `Test page compiles (${compiled.stats.bytes} bytes, ${compiled.stats.externalRequests} external request(s)).`
                : "Test page failed to compile — see diagnostics.",
        });
        if (compiled.output !== null) {
            const verification = verifyDocument(compiled.output);
            checks.push({
                name: "proof-verify",
                ok: verification.ok,
                detail: verification.ok
                    ? `Proof verifies (${verification.claims.filter((c) => c.ok).length}/${verification.claims.length} claims hold).`
                    : `Proof FAILED: ${verification.claims.filter((c) => !c.ok).map((c) => c.name).join(", ")}.`,
            });
            if (!verification.ok) {
                diagnostics.push({
                    code: "KL3152",
                    severity: "error",
                    message: "The compiled test page does not pass kelik verify — an extension whose pages fail proof can never be installed.",
                    fix: "Run kelik verify on the test page output and fix the failing claims.",
                });
            }
            const a11y = compiled.ast ? a11yReport(compiled.ast) : null;
            const a11yErrors = a11y ? a11y.issues.filter((i) => i.severity === "error") : [];
            checks.push({
                name: "accessibility",
                ok: a11yErrors.length === 0,
                detail: a11yErrors.length === 0 ? "No accessibility errors (alt text, contrast, headings, tap targets)." : `${a11yErrors.length} accessibility error(s): ${a11yErrors.map((i) => `${i.code} ${i.message}`).join("; ")}`,
            });
            for (const issue of a11yErrors) {
                diagnostics.push({
                    code: "KL3152",
                    severity: "error",
                    message: `Accessibility: ${issue.code} ${issue.message}`,
                    fix: "Fix the component — every owner page using it inherits the problem.",
                });
            }
            // Budget: delta over an empty page with the same shell.
            const emptySource = buildTestPageSource({ ...manifest, components: [], settings: [] }, { ...audit, components: [] });
            const empty = compile(emptySource, { expand: { externalComponents: [] } });
            metrics.deltaBytes = compiled.stats.bytes - (empty.stats.bytes || 0);
            metrics.externalRequests = compiled.stats.externalRequests;
            const budgetOk = metrics.deltaBytes <= manifest.permissions.budgets.maxDeltaBytes &&
                metrics.externalRequests <= manifest.permissions.budgets.maxExternalRequests;
            checks.push({
                name: "budgets",
                ok: budgetOk,
                detail: `Adds ${metrics.deltaBytes} bytes (declared max ${manifest.permissions.budgets.maxDeltaBytes}) and ${metrics.externalRequests} external request(s) (declared max ${manifest.permissions.budgets.maxExternalRequests}).`,
            });
            if (!budgetOk) {
                diagnostics.push({
                    code: "KL3157",
                    severity: "error",
                    message: `The extension exceeds its declared budgets (delta ${metrics.deltaBytes} bytes, ${metrics.externalRequests} external requests).`,
                    fix: "Slim the components, or raise permissions.budgets honestly — owners approve the declared numbers.",
                    path: "permissions.budgets",
                });
            }
        }
        const fuzz = fuzzSettings(manifest, audit, pkg.testSettings);
        metrics.fuzzCases = fuzz.cases;
        diagnostics.push(...fuzz.failures);
        checks.push({
            name: "xss-fuzz",
            ok: fuzz.failures.length === 0,
            detail: fuzz.failures.length === 0
                ? `${fuzz.cases} hostile setting values stayed inert or were refused.`
                : `${fuzz.failures.length} fuzz failure(s) — see diagnostics.`,
        });
    }
    else {
        checks.push({ name: "compile", ok: false, detail: "Skipped: the permission audit failed first." });
        checks.push({ name: "proof-verify", ok: false, detail: "Skipped: the permission audit failed first." });
        checks.push({ name: "accessibility", ok: false, detail: "Skipped: the permission audit failed first." });
        checks.push({ name: "budgets", ok: false, detail: "Skipped: the permission audit failed first." });
        checks.push({ name: "xss-fuzz", ok: false, detail: "Skipped: the permission audit failed first." });
    }
    return {
        ok: checks.every((c) => c.ok) && !diagnostics.some((d) => d.severity === "error"),
        name: manifest.name,
        version: manifest.version,
        hash: pkg.hash,
        checks,
        diagnostics,
        metrics,
        testPageSource,
        testPageOutput,
    };
}
/** Load a package from disk and run the gauntlet. */
export function testExtension(source) {
    const loaded = loadPackage(source);
    if (loaded.pkg === null) {
        return {
            ok: false,
            name: source,
            version: "",
            hash: "",
            checks: [{ name: "manifest", ok: false, detail: "The package could not be loaded — see diagnostics." }],
            diagnostics: loaded.diagnostics,
            metrics: { deltaBytes: 0, externalRequests: 0, particles: 0, fuzzCases: 0 },
            testPageSource: "",
            testPageOutput: null,
        };
    }
    const report = testPackage(loaded.pkg);
    return { ...report, diagnostics: [...loaded.diagnostics, ...report.diagnostics] };
}
//# sourceMappingURL=gauntlet.js.map