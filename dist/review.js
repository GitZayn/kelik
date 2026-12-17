/**
 * Kelik Review (other stacks): Kelik perfects websites other agents
 * built in React/Next, Vue, Angular, Svelte, plain HTML/CSS/JS,
 * PHP/WordPress, Python templates (Django/Flask), Rails ERB and
 * static sites. Deterministic static analysis over a file map:
 * findings carry file/line/severity/exact fix; kelik_fix applies
 * only safe mechanical fixes and never invents content, prices or
 * reviews (those are flagged for a human to verify, never edited).
 */
import { contrastRatio } from "./proof.js";
const TEXT_EXT = /\.(html?|jsx?|tsx?|vue|svelte|css|scss|php|erb|py|json|md)$/i;
const MARKUP_EXT = /\.(html?|jsx?|tsx?|vue|svelte|php|erb)$/i;
export function detectStacks(files) {
    const stacks = new Set();
    const paths = Object.keys(files);
    const pkgRaw = files["package.json"];
    if (pkgRaw) {
        try {
            const pkg = JSON.parse(pkgRaw);
            const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
            if (deps.next)
                stacks.add("next");
            if (deps.react)
                stacks.add("react");
            if (deps.vue || deps.nuxt)
                stacks.add("vue");
            if (deps["@angular/core"])
                stacks.add("angular");
            if (deps.svelte || deps["@sveltejs/kit"])
                stacks.add("svelte");
        }
        catch { /* unparsable package.json is itself reported elsewhere */ }
    }
    for (const p of paths) {
        if (/\.tsx?$/.test(p) && /from\s+["']react["']|require\(["']react["']\)/.test(files[p] ?? ""))
            stacks.add("react");
        if (/\.vue$/.test(p))
            stacks.add("vue");
        if (/\.svelte$/.test(p))
            stacks.add("svelte");
        if (/\.component\.(ts|html)$/.test(p))
            stacks.add("angular");
        if (/\.php$/.test(p))
            stacks.add(/wp-|wordpress|get_header|the_loop|add_action/.test(files[p] ?? "") || p.endsWith("functions.php") ? "wordpress" : "php");
        if (/\.erb$/.test(p))
            stacks.add("rails");
        if (/\.py$/.test(p) && /django|flask|render_template|urlpatterns/.test(files[p] ?? ""))
            stacks.add(/django|urlpatterns/.test(files[p] ?? "") ? "django" : "flask");
        if (/templates\/.*\.html$/.test(p))
            stacks.add("python-templates");
        if (/\.html?$/.test(p))
            stacks.add("html");
        if (/\.css$/.test(p))
            stacks.add("css");
    }
    if (files["style.css"] && /Theme Name:/.test(files["style.css"]))
        stacks.add("wordpress");
    if (stacks.size === 0)
        stacks.add("static");
    return [...stacks];
}
function lineOf(content, index) {
    return content.slice(0, index).split("\n").length;
}
const GENERIC_TITLES = /^(document|untitled|vite app|react app|next\.js|vue app|angular|home|index|website|my website)$/i;
const TAILWIND_TEXT = {
    "text-white": "#ffffff", "text-black": "#000000", "text-gray-100": "#f3f4f6", "text-gray-200": "#e5e7eb",
    "text-gray-300": "#d1d5db", "text-gray-400": "#9ca3af", "text-gray-500": "#6b7280", "text-gray-900": "#111827",
    "text-slate-300": "#cbd5e1", "text-slate-400": "#94a3b8", "text-yellow-300": "#fde047",
};
const TAILWIND_BG = {
    "bg-white": "#ffffff", "bg-black": "#000000", "bg-gray-100": "#f3f4f6", "bg-gray-900": "#111827",
    "bg-slate-900": "#0f172a", "bg-yellow-300": "#fde047", "bg-blue-600": "#2563eb",
};
export function reviewFiles(files) {
    const findings = [];
    const edits = [];
    const stacks = detectStacks(files);
    const paths = Object.keys(files).filter((p) => TEXT_EXT.test(p));
    let bytes = 0;
    const add = (code, severity, category, file, content, index, message, fix, edit) => {
        findings.push({ code, severity, category, file, line: lineOf(content, index), message, fix, fixable: Boolean(edit) });
        if (edit)
            edits.push({ file, code, ...edit });
    };
    const htmlPaths = new Set(paths.filter((p) => /\.html?$/.test(p)).map((p) => p.replace(/^\.?\//, "")));
    // Next.js metadata API supplies title/description without <title>/<meta> tags.
    const allText = paths.map((p) => files[p] ?? "").join("\n");
    const hasMetadataExport = /export\s+(const|async function|function)\s+(metadata|generateMetadata)/.test(allText);
    const hasNextTitle = hasMetadataExport && /\btitle\s*:/.test(allText);
    const hasNextDescription = hasMetadataExport && /\bdescription\s*:/.test(allText);
    const hasJsonLd = /application\/ld\+json/.test(allText);
    for (const file of paths) {
        const c = files[file] ?? "";
        bytes += Buffer.byteLength(c);
        const isMarkup = MARKUP_EXT.test(file) || /templates\/.*\.html$/.test(file);
        const isCss = /\.css$/.test(file);
        const isJsx = /\.(jsx|tsx)$/.test(file);
        if (isMarkup) {
            const hasHtmlTag = /<html[\s>]/i.test(c);
            if (hasHtmlTag && !/<html[^>]*\blang\s*=/i.test(c)) {
                const i = c.search(/<html/i);
                add("KR001", "warn", "accessibility", file, c, i, "<html> has no lang attribute — screen readers guess the language.", 'Add lang="en" (or the page language).', { start: i + 5, end: i + 5, text: ' lang="en"', description: 'added lang="en"' });
            }
            if (hasHtmlTag && !/name\s*=\s*["']viewport["']/i.test(c)) {
                const headEnd = c.search(/<\/head>/i);
                if (headEnd >= 0)
                    add("KR002", "error", "mobile", file, c, headEnd, "No viewport meta — the page will render zoomed-out and broken on phones.", 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.', { start: headEnd, end: headEnd, text: '<meta name="viewport" content="width=device-width, initial-scale=1">\n', description: "added viewport meta" });
            }
            const title = /<title>([^<]*)<\/title>/i.exec(c);
            if (hasHtmlTag && !hasNextTitle && (!title || !title[1]?.trim() || GENERIC_TITLES.test(title[1].trim()))) {
                const h1 = /<h1[^>]*>([^<]{3,80})<\/h1>/i.exec(c)?.[1]?.trim();
                const headEnd = c.search(/<\/head>/i);
                if (title && h1) {
                    const start = title.index + 7;
                    add("KR003", "warn", "seo", file, c, title.index, `Title "${title[1]}" is generic — Google shows this in results.`, `Use the page heading: "${h1}".`, { start, end: start + (title[1]?.length ?? 0), text: h1, description: `title set to "${h1}"` });
                }
                else if (!title && h1 && headEnd >= 0) {
                    add("KR003", "error", "seo", file, c, headEnd, "No <title> — Google and browser tabs show the URL instead.", `Add <title>${h1}</title>.`, { start: headEnd, end: headEnd, text: `<title>${h1}</title>\n`, description: "added title from heading" });
                }
                else {
                    add("KR003", "warn", "seo", file, c, title?.index ?? 0, "Title is missing or generic.", "Write a specific title with the business/service and area. Kelik will not invent it.");
                }
            }
            if (hasHtmlTag && !hasNextDescription && !/name\s*=\s*["']description["']/i.test(c)) {
                const p = /<p[^>]*>([^<]{40,200})<\/p>/i.exec(c)?.[1]?.trim().replace(/"/g, "'");
                const headEnd = c.search(/<\/head>/i);
                if (p && headEnd >= 0) {
                    add("KR004", "warn", "seo", file, c, headEnd, "No meta description — Google invents the snippet.", "Add one from the page's own first paragraph.", { start: headEnd, end: headEnd, text: `<meta name="description" content="${p.slice(0, 155)}">\n`, description: "added meta description from page text" });
                }
                else {
                    add("KR004", "warn", "seo", file, c, 0, "No meta description.", "Add a 1–2 sentence description. Kelik will not invent it.");
                }
            }
            if (hasHtmlTag && !hasJsonLd && !/application\/ld\+json/i.test(c)) {
                add("KR005", "info", "seo", file, c, 0, "No JSON-LD structured data — no rich results eligibility.", "Add LocalBusiness/Organization JSON-LD with real business details only.");
            }
            const h1s = [...c.matchAll(/<h1[\s>]/gi)];
            if (isMarkup && /<body|<main|<div/i.test(c) && h1s.length === 0 && /\.(html?|php|erb)$/.test(file)) {
                add("KR006", "warn", "seo", file, c, 0, "No <h1> on the page.", "Add one clear <h1> saying what this page offers.");
            }
            if (h1s.length > 1)
                add("KR007", "warn", "seo", file, c, h1s[1]?.index ?? 0, `${h1s.length} <h1> elements — one main heading per page.`, "Demote the others to <h2>.");
            // images
            for (const m of c.matchAll(/<img\b[^>]*>/gi)) {
                const tag = m[0];
                if (!/\balt\s*=/i.test(tag)) {
                    const src = /src\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1] ?? "";
                    const words = src.split("/").pop()?.replace(/\.[a-z]+$/i, "").replace(/[-_]+/g, " ").trim() ?? "";
                    const alt = words && !/^(img|image|photo|pic|\d+)$/i.test(words) ? words : "";
                    add("KR010", "error", "accessibility", file, c, m.index, "Image has no alt text.", alt ? `Add alt="${alt}" (from the file name — check it describes the photo).` : 'Add alt text, or alt="" if purely decorative.', { start: m.index + 4, end: m.index + 4, text: ` alt="${alt}"`, description: `added alt="${alt}"` });
                }
                if (!/\bloading\s*=/i.test(tag) && m.index > 2000) {
                    add("KR011", "info", "performance", file, c, m.index, "Below-the-fold image loads eagerly.", 'Add loading="lazy".', { start: m.index + 4, end: m.index + 4, text: ' loading="lazy"', description: 'added loading="lazy"' });
                }
                if (!/\bwidth\s*=/i.test(tag) || !/\bheight\s*=/i.test(tag)) {
                    add("KR012", "warn", "performance", file, c, m.index, "Image has no width/height — the page jumps while it loads (CLS).", "Add the image's real width and height attributes.");
                }
            }
            // links
            for (const m of c.matchAll(/<a\b[^>]*>/gi)) {
                const tag = m[0];
                const href = /href\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1];
                if (href === "#" || href === "") {
                    add("KR020", "warn", "links", file, c, m.index, `Dead link href="${href}" — clicking does nothing.`, "Point it at the real page/section, or remove it.");
                }
                else if (href && /\.html?(#.*)?$/.test(href) && !/^https?:/i.test(href)) {
                    const target = href.split("#")[0]?.replace(/^\.?\//, "") ?? "";
                    const dir = file.includes("/") ? file.slice(0, file.lastIndexOf("/") + 1) : "";
                    if (target && !htmlPaths.has(target) && !htmlPaths.has(dir + target)) {
                        add("KR021", "error", "links", file, c, m.index, `Broken internal link: ${href} does not exist in the project.`, "Fix the path or create the page.");
                    }
                }
                if (/target\s*=\s*["']_blank["']/i.test(tag) && !/rel\s*=\s*["'][^"']*noopener/i.test(tag)) {
                    add("KR022", "warn", "security", file, c, m.index, 'target="_blank" without rel="noopener" — the opened page can hijack this tab.', 'Add rel="noopener noreferrer".', { start: m.index + 2, end: m.index + 2, text: ' rel="noopener noreferrer"', description: 'added rel="noopener noreferrer"' });
                }
            }
            // forms
            for (const m of c.matchAll(/<form\b[^>]*>/gi)) {
                const tag = m[0];
                const end = c.indexOf("</form>", m.index);
                const inner = end > m.index ? c.slice(m.index, end) : "";
                const hasNamedField = /<(input|textarea|select)\b[^>]*(?<![\w-])name\s*=/i.test(inner);
                if (hasNamedField && !/(?<![\w-])action\s*=/i.test(tag) && !/onSubmit|@submit|\(ngSubmit\)|on:submit|formAction\s*=/i.test(tag + inner)) {
                    add("KR030", "error", "forms", file, c, m.index, "Form has no action or submit handler — enquiries go nowhere.", "Wire it to a real endpoint/inbox (e.g. Web3Forms/Formspree/your backend) and test delivery.");
                }
                if (/method\s*=\s*["']post["']/i.test(tag) && stacks.includes("django") && !/csrf_token/.test(inner)) {
                    add("KR031", "error", "forms", file, c, m.index, "Django POST form without {% csrf_token %} — Django will reject every submission (403).", "Add {% csrf_token %} inside the form.", { start: m.index + tag.length, end: m.index + tag.length, text: "\n{% csrf_token %}", description: "added {% csrf_token %}" });
                }
            }
            for (const m of c.matchAll(/<input\b[^>]*>/gi)) {
                const tag = m[0];
                const type = /(?<![\w-])type\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase() ?? "text";
                if (["hidden", "submit", "button", "checkbox", "radio"].includes(type))
                    continue;
                const name = /(?<![\w-])name\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1] ?? "";
                const id = /(?<![\w-])id\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1] ?? "";
                const labelled = /\baria-label\s*=/.test(tag) || (id && new RegExp(`<label[^>]*for\\s*=\\s*["']${id}["']`, "i").test(c));
                if (!labelled) {
                    const label = ((/placeholder\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.replace(/[.]+$/, "")) || name || "field").replace(/[-_]+/g, " ");
                    add("KR032", "warn", "accessibility", file, c, m.index, `Input "${name || type}" has no label — placeholder-only fields fail accessibility and usability.`, `Add a <label> or aria-label="${label}".`, { start: m.index + 6, end: m.index + 6, text: ` aria-label="${label}"`, description: `added aria-label="${label}"` });
                }
                if (/e-?mail/i.test(name) && type === "text") {
                    const ti = tag.search(/type\s*=\s*["']text["']/i);
                    add("KR033", "warn", "forms", file, c, m.index, "Email field uses type=\"text\" — no validation, wrong phone keyboard.", 'Use type="email".', ti >= 0 ? { start: m.index + ti, end: m.index + ti + tag.slice(ti).match(/type\s*=\s*["']text["']/i)[0].length, text: 'type="email"', description: 'email input type="email"' } : undefined);
                }
            }
            // tailwind tap targets + contrast
            for (const m of c.matchAll(/<(button|a)\b[^>]*class(?:Name)?\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
                const cls = m[2] ?? "";
                const h = /\bh-(\d+(?:\.\d+)?)\b/.exec(cls);
                if (h && Number(h[1]) * 4 < 44 && !/min-h-/.test(cls)) {
                    const hi = m[0].indexOf(h[0]);
                    add("KR040", "warn", "mobile", file, c, m.index, `Tap target height h-${h[1]} is ${Number(h[1]) * 4}px — under the 44px minimum, hard to tap.`, "Use min-h-[44px].", { start: m.index + hi, end: m.index + hi + h[0].length, text: "min-h-[44px]", description: "tap target raised to 44px" });
                }
                const textCls = Object.keys(TAILWIND_TEXT).find((k) => new RegExp(`(^|\\s)${k}(\\s|$)`).test(cls));
                const bgCls = Object.keys(TAILWIND_BG).find((k) => new RegExp(`(^|\\s)${k}(\\s|$)`).test(cls));
                if (textCls && bgCls) {
                    const ratio = contrastRatio(TAILWIND_TEXT[textCls], TAILWIND_BG[bgCls]);
                    if (ratio !== null && ratio < 4.5) {
                        add("KR041", "error", "accessibility", file, c, m.index, `Contrast ${ratio.toFixed(2)}:1 (${textCls} on ${bgCls}) fails WCAG AA 4.5:1.`, "Darken the text or background until ≥4.5:1.");
                    }
                }
            }
            // honesty flags — never edited
            for (const m of c.matchAll(/(£|\$|€)\s?\d[\d,]*(\.\d{2})?/g)) {
                add("KR050", "info", "honesty", file, c, m.index, `Price "${m[0]}" found — verify it is the client's real price, not invented by an agent.`, "Confirm with the owner. Kelik never edits prices.");
                break;
            }
            if (/★|⭐|\b5\.0\b.*review|testimonial/i.test(c)) {
                const i = c.search(/★|⭐|testimonial/i);
                add("KR051", "info", "honesty", file, c, Math.max(i, 0), "Reviews/stars found — verify they are real customer reviews.", "Keep only real reviews. Kelik never writes or edits reviews.");
            }
            // framework raw-HTML sinks
            const sinks = [
                [/dangerouslySetInnerHTML/, "dangerouslySetInnerHTML"],
                [/v-html/, "v-html"],
                [/\[innerHTML\]/, "[innerHTML]"],
                [/\{@html/, "{@html}"],
                [/\|\s*safe\b/, "|safe filter"],
                [/\.html_safe|\braw\b/, "raw/html_safe"],
            ];
            for (const [re, name] of sinks) {
                const m = re.exec(c);
                if (m)
                    add("KR060", "warn", "security", file, c, m.index, `${name} injects raw HTML — XSS if any of it comes from users.`, "Sanitize with a vetted sanitizer or render as text.");
            }
            if (isJsx) {
                for (const m of c.matchAll(/\sclass\s*=\s*["']/g)) {
                    add("KR061", "error", "react", file, c, m.index, "class= in JSX — React ignores/warns; styles silently missing.", "Use className=.", { start: m.index + 1, end: m.index + 6, text: "className", description: "class → className" });
                }
                for (const m of c.matchAll(/<label[^>]*\sfor\s*=\s*["']/gi)) {
                    const fi = m[0].search(/\sfor\s*=/i);
                    add("KR062", "error", "react", file, c, m.index, "for= on a JSX label — use htmlFor= or the label does not focus the field.", "Use htmlFor=.", { start: m.index + fi + 1, end: m.index + fi + 4, text: "htmlFor", description: "for → htmlFor" });
                }
            }
        }
        if (/\.php$/.test(file)) {
            for (const m of c.matchAll(/echo\s+\$_(GET|POST|REQUEST|COOKIE)\b/g)) {
                add("KR070", "error", "security", file, c, m.index, `echo $_${m[1]} without escaping — reflected XSS.`, "Wrap in htmlspecialchars(..., ENT_QUOTES, 'UTF-8') (WordPress: esc_html()).");
            }
            if (/get_header\s*\(/.test(c) && !/wp_head\s*\(/.test(c) && file.endsWith("header.php")) {
                add("KR071", "warn", "wordpress", file, c, 0, "header.php never calls wp_head() — plugins/SEO tags cannot inject.", "Add <?php wp_head(); ?> before </head>.");
            }
        }
        if (isCss || /<style[\s>]/i.test(c)) {
            const css = isCss ? c : [...c.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join("\n");
            const base = isCss ? 0 : c.indexOf(css.slice(0, 40));
            for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
                const selector = (m[1] ?? "").trim();
                const body = m[2] ?? "";
                const idx = Math.max(base, 0) + m.index;
                const color = /(?:^|;)\s*color\s*:\s*([^;]+)/i.exec(body)?.[1]?.trim();
                const bg = /background(?:-color)?\s*:\s*(#[0-9a-f]{3,8}|rgba?\([^)]+\)|[a-z]+)/i.exec(body)?.[1]?.trim();
                if (color && bg) {
                    const ratio = contrastRatio(color, bg);
                    if (ratio !== null && ratio < 4.5) {
                        const better = (contrastRatio("#000000", bg) ?? 0) >= (contrastRatio("#ffffff", bg) ?? 0) ? "#111827" : "#ffffff";
                        const ci = body.search(/color\s*:\s*[^;]+/i);
                        add("KR041", "error", "accessibility", file, c, idx, `Contrast ${ratio.toFixed(2)}:1 for "${selector.slice(0, 40)}" (${color} on ${bg}) fails WCAG AA 4.5:1.`, `Change text colour to ${better} or darken the background.`, isCss && ci >= 0 ? { start: idx + (m[0].indexOf(body)) + ci, end: idx + m[0].indexOf(body) + ci + body.slice(ci).match(/color\s*:\s*[^;]+/i)[0].length, text: `color: ${better}`, description: `contrast fix ${color} → ${better}` } : undefined);
                    }
                }
                const w = /(?:^|;)\s*width\s*:\s*(\d{3,})px/i.exec(body);
                if (w && Number(w[1]) > 480 && !/max-width/.test(body)) {
                    const wi = body.search(/width\s*:\s*\d+px/i);
                    add("KR042", "error", "mobile", file, c, idx, `"${selector.slice(0, 40)}" is fixed width:${w[1]}px — it will overflow phone screens.`, "Use width:100% with max-width instead.", isCss && wi >= 0 ? { start: idx + m[0].indexOf(body) + wi, end: idx + m[0].indexOf(body) + wi + body.slice(wi).match(/width\s*:\s*\d+px/i)[0].length, text: `width: 100%; max-width: ${w[1]}px`, description: `fixed width ${w[1]}px → fluid max-width` } : undefined);
                }
                if (/(^|,)\s*(button|a|\.btn)/i.test(selector)) {
                    const hgt = /height\s*:\s*(\d+)px/i.exec(body);
                    if (hgt && Number(hgt[1]) < 44) {
                        const hi = body.search(/height\s*:\s*\d+px/i);
                        add("KR040", "warn", "mobile", file, c, idx, `Tap target "${selector.slice(0, 40)}" height ${hgt[1]}px is under 44px.`, "Use min-height:44px.", isCss && hi >= 0 ? { start: idx + m[0].indexOf(body) + hi, end: idx + m[0].indexOf(body) + hi + body.slice(hi).match(/height\s*:\s*\d+px/i)[0].length, text: "min-height: 44px", description: "tap target min-height 44px" } : undefined);
                    }
                }
            }
            if (isCss && /width\s*:\s*\d{3,}px/.test(css) && !/@media/.test(css)) {
                add("KR043", "warn", "mobile", file, c, 0, "Fixed pixel widths but no @media queries — mobile layout is untested by design.", "Add a mobile breakpoint (e.g. max-width:640px) and check at 390px.");
            }
        }
        // performance smells
        if (/data:image\/[^;]+;base64,[A-Za-z0-9+/=]{50000,}/.test(c)) {
            add("KR080", "warn", "performance", file, c, c.search(/data:image/), "Huge base64 image inlined in code — bloats every page load and blocks caching.", "Ship it as a compressed image file instead.");
        }
        const scripts = [...c.matchAll(/<script\b[^>]*src\s*=\s*["']https?:[^"']+["'][^>]*>/gi)];
        if (scripts.length > 6) {
            add("KR081", "warn", "performance", file, c, scripts[0]?.index ?? 0, `${scripts.length} external scripts — each is a request and a failure point.`, "Bundle/remove unused scripts; defer the rest.");
        }
    }
    if (bytes > 1_500_000) {
        findings.push({ code: "KR082", severity: "warn", category: "performance", file: "(project)", line: 1, message: `Text sources total ${(bytes / 1024).toFixed(0)}KB — check the shipped bundle budget.`, fix: "Code-split and lazy-load below-the-fold sections.", fixable: false });
    }
    findings.sort((a, b) => ({ error: 0, warn: 1, info: 2 }[a.severity] - { error: 0, warn: 1, info: 2 }[b.severity]) || a.file.localeCompare(b.file) || a.line - b.line);
    const summary = {
        error: findings.filter((f) => f.severity === "error").length,
        warn: findings.filter((f) => f.severity === "warn").length,
        info: findings.filter((f) => f.severity === "info").length,
        fixable: findings.filter((f) => f.fixable).length,
        score: Math.max(0, 100 - findings.reduce((n, f) => n + (f.severity === "error" ? 12 : f.severity === "warn" ? 5 : 1), 0)),
    };
    return {
        report: { stack: stacks[0] ?? "static", stacks, files: paths.length, bytes, findings, summary },
        edits,
    };
}
export function reviewProject(files) {
    return reviewFiles(files).report;
}
export function fixProject(files) {
    const before = reviewFiles(files);
    const out = { ...files };
    const applied = [];
    const diffLines = [];
    const byFile = new Map();
    for (const e of before.edits) {
        const list = byFile.get(e.file) ?? [];
        // drop overlapping edits, keep first
        if (list.some((x) => e.start < x.end && x.start < e.end))
            continue;
        list.push(e);
        byFile.set(e.file, list);
    }
    for (const [file, list] of byFile) {
        let content = out[file] ?? "";
        const original = content;
        for (const e of [...list].sort((a, b) => b.start - a.start)) {
            content = content.slice(0, e.start) + e.text + content.slice(e.end);
            applied.push({ code: e.code, file, line: lineOf(original, e.start), description: e.description });
        }
        out[file] = content;
        diffLines.push(`--- ${file}`, `+++ ${file} (kelik fix)`);
        const oldLines = original.split("\n");
        const newLines = content.split("\n");
        const max = Math.max(oldLines.length, newLines.length);
        let shown = 0;
        for (let i = 0; i < max && shown < 60; i++) {
            if (oldLines[i] !== newLines[i]) {
                if (oldLines[i] !== undefined)
                    diffLines.push(`-${oldLines[i]}`);
                if (newLines[i] !== undefined)
                    diffLines.push(`+${newLines[i]}`);
                shown++;
            }
        }
    }
    applied.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
    return { files: out, applied, diff: diffLines.join("\n"), before: before.report, after: reviewProject(out) };
}
export function proofProject(files) {
    const fix = fixProject(files);
    const cats = ["mobile", "accessibility", "seo", "forms", "links", "performance", "security", "honesty"];
    const categories = cats.map((category) => {
        const left = fix.after.findings.filter((f) => f.category === category && f.severity !== "info");
        const errors = left.filter((f) => f.severity === "error").length;
        return {
            category,
            status: (errors > 0 ? "fail" : left.length > 0 ? "warn" : "pass"),
            detail: left.length === 0 ? "no issues after safe fixes" : `${left.length} issue(s) need a human/agent decision`,
        };
    });
    const remaining = fix.after.findings;
    return {
        stack: fix.after.stack,
        stacks: fix.after.stacks,
        scoreBefore: fix.before.summary.score,
        scoreAfter: fix.after.summary.score,
        fixed: fix.applied.length,
        remaining,
        categories,
        verdict: remaining.some((f) => f.severity === "error")
            ? "NOT READY — errors remain that Kelik will not guess-fix (see remaining)."
            : remaining.some((f) => f.severity === "warn")
                ? "READY WITH WARNINGS — safe fixes applied; warnings need owner decisions."
                : "PASS — no errors or warnings after safe fixes.",
    };
}
//# sourceMappingURL=review.js.map