/**
 * Stack export (Zain, 2026-12-14): the user asks for a website in a
 * programming language/framework — HTML/CSS/JS, PHP, Python, React,
 * Next.js, Vue, WordPress — and Kelik exports the generated site in
 * that stack. The Kelik project stays the editable source; the
 * export is a runnable project in the requested stack, built from
 * the compiled pages (same design, same content, same QA'd output).
 */
export const STACKS = ["html", "php", "python", "react", "next", "vue", "wordpress"];
const ALIASES = {
    html: "html", "html/css/js": "html", "html css js": "html", javascript: "html", js: "html",
    vanilla: "html", static: "html",
    php: "php",
    python: "python", flask: "python", django: "python",
    react: "react", reactjs: "react", "react.js": "react",
    next: "next", nextjs: "next", "next.js": "next",
    vue: "vue", vuejs: "vue", "vue.js": "vue", nuxt: "vue",
    wordpress: "wordpress", wp: "wordpress", "word press": "wordpress",
};
export function normalizeStack(value) {
    if (!value)
        return null;
    return ALIASES[value.trim().toLowerCase()] ?? null;
}
/** Detect the requested stack from the user's own words. */
export function detectStack(request) {
    if (!request)
        return null;
    const text = ` ${request.toLowerCase()} `;
    const patterns = [
        [/\bnext\.?js\b/, "next"],
        [/\bwordpress\b|\bword press\b/, "wordpress"],
        [/\breact(\.js|js)?\b/, "react"],
        [/\bvue(\.js|js)?\b|\bnuxt\b/, "vue"],
        [/\bphp\b/, "php"],
        [/\bpython\b|\bflask\b|\bdjango\b/, "python"],
        [/\bhtml\b|\bjavascript\b|\bvanilla\b/, "html"],
    ];
    for (const [re, stack] of patterns)
        if (re.test(text))
            return stack;
    return null;
}
/** Decode the basic entities a compiled page may carry, so the
 * escapers below normalise instead of double-escaping. */
function decodeEntities(value) {
    return value
        .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
        .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(parseInt(dec, 10)))
        .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'")
        .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&");
}
function escText(value) {
    return decodeEntities(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function escAttr(value) {
    return escText(value).replace(/"/g, "&quot;");
}
/** A name/label that lands inside a code comment (PHP/JS/CSS/
 * HTML), a Markdown heading or a Python docstring: one line, and
 * no sequence that can close the comment/string and inject code
 * (newline, * /, -->, ?>, """). */
function safeComment(value) {
    const cleaned = decodeEntities(String(value ?? ""))
        .replace(/[\r\n\u2028\u2029]+/g, " ")
        .replace(/\*\//g, "* /")
        .replace(/-->/g, "-- >")
        .replace(/<!--/g, "< !--")
        .replace(/\?>/g, "? >")
        .replace(/"""/g, '"')
        .replace(/\s+/g, " ")
        .trim();
    return cleaned || "Website";
}
function safeLang(value) {
    return /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(value) ? value : "en";
}
/** Export-relative path containment: no absolute paths, drive
 * letters, backslashes or `..` escapes may reach the file map
 * (whoever later writes the export must stay inside its folder). */
function safeExportPath(raw) {
    const normalized = String(raw ?? "").replace(/\\/g, "/").replace(/^\.\//, "");
    if (!normalized || normalized.startsWith("/") || /^[a-zA-Z]:/.test(normalized))
        return null;
    const parts = [];
    for (const part of normalized.split("/")) {
        if (part === "" || part === ".")
            continue;
        if (part === "..")
            return null;
        parts.push(part);
    }
    return parts.length ? parts.join("/") : null;
}
function parts(html) {
    const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1] ?? "Website";
    const description = /<meta name="description" content="([^"]*)"/i.exec(html)?.[1] ?? "";
    const lang = safeLang(/<html[^>]+lang="([^"]+)"/i.exec(html)?.[1] ?? "en");
    const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join("\n");
    const js = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/gi)]
        .map((m) => m[1]).filter((s) => !s.trim().startsWith("{")).join("\n");
    let body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? html;
    body = body.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "");
    return { title, description, css, js, body: body.trim(), lang };
}
function slug(path) {
    return path.replace(/\.html?$/i, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "") || "index";
}
function componentName(path) {
    const s = slug(path);
    if (s === "index")
        return "Home";
    const name = s.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("");
    // A page slug like "404" must not become `function 404()`.
    return /^[A-Za-z_$]/.test(name) ? name : `Page${name}`;
}
function rewriteLinks(html, map) {
    return html.replace(/href="([^"#]+?\.html?)(#[^"]*)?"/gi, (_m, p, hash = "") => `href="${map(p.replace(/^\.\//, ""))}${hash}"`);
}
/**
 * Body hardening shared by every stack. The compiled body is
 * markup, not code for the target stack: inline event handlers,
 * javascript:/vbscript:/data:text/html URLs, srcdoc and
 * document-hijacking tags (script/style/base/meta/link/object/
 * embed) never carry into an export. Generated Kelik pages use
 * none of these (behaviour ships in script.js).
 */
function sanitizeBody(html) {
    let out = html;
    out = out.replace(/<(script|style|object|applet|frameset|title)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "");
    out = out.replace(/<\/?(script|style|base|meta|link|object|embed|applet|frame|frameset|title)\b[^>]*\/?>/gi, "");
    out = out.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    out = out.replace(/\ssrcdoc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    out = out.replace(/\b(href|src|action|formaction|xlink:href)\s*=\s*(?:"\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^"]*"|'\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^']*'|(?:javascript|vbscript):[^\s>]*)/gi, '$1="#"');
    return out;
}
/** PHP / WordPress templates: a literal <?php / <?= / <? in page
 * content must render as text, never execute on the PHP host. */
function neutralizePhp(html) {
    return html.replace(/<(\?(?:php|=)?)/gi, "&lt;$1");
}
/** Flask templates are Jinja: {{ }} / {% %} / {# #} in content
 * must render as text, never evaluate (SSTI). */
function neutralizeJinja(html) {
    return html
        .replace(/\{\{/g, "&#123;&#123;").replace(/\}\}/g, "&#125;&#125;")
        .replace(/\{%/g, "&#123;%").replace(/%\}/g, "%&#125;")
        .replace(/\{#/g, "&#123;#").replace(/#\}/g, "#&#125;");
}
/** Vue SFC templates compile {{ }}, v-* directives, @event and
 * :bindings in markup — strip/escape them so page content stays
 * inert text and attributes. */
function neutralizeVue(html) {
    let out = html.replace(/\{\{/g, "&#123;&#123;").replace(/\}\}/g, "&#125;&#125;");
    out = out.replace(/\s(?:v-[a-z-]+(?::[^\s=/>]+)?(?:\.[a-z]+)*|@[a-z]+(?:\.[a-z]+)*|:[a-z][a-z0-9-]*|#[a-z][a-z0-9-]*|is)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    out = out.replace(/\s(?:v-[a-z-]+|@[a-z]+|:[a-z][a-z0-9-]*)(?=[\s/>])/gi, "");
    return out;
}
const VOID = ["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"];
function toJsx(html) {
    let out = sanitizeBody(html).replace(/<!--[\s\S]*?-->/g, "");
    // Unquoted attribute values carrying braces are JSX expression
    // containers (title={evil()}) — drop the attribute entirely.
    out = out.replace(/\s[a-zA-Z-]+=(?:\{[^}]*\}|\{[^\s>]*|[^\s>"'][{}][^\s>]*)/g, "");
    // Capitalised tags would resolve as components, not elements.
    out = out.replace(/<(\/?)([A-Z][a-zA-Z0-9]*)/g, (_m, slash, tag) => `<${slash}${tag.toLowerCase()}`);
    // Compiled pages can carry a duplicated attribute; JSX forbids it.
    out = out.replace(/<([a-zA-Z][^>\s]*)(\s[^>]*)>/g, (m, tag, attrs) => {
        const seen = new Set();
        const cleaned = attrs.replace(/\s([a-zA-Z-]+)(="[^"]*")?/g, (a, name) => {
            if (seen.has(name))
                return "";
            seen.add(name);
            return a;
        });
        return `<${tag}${cleaned}>`;
    });
    out = out.replace(/\bclass=/g, "className=").replace(/\bfor=/g, "htmlFor=")
        .replace(/\btabindex=/g, "tabIndex=").replace(/\breadonly=/g, "readOnly=")
        .replace(/\bmaxlength=/g, "maxLength=").replace(/\bcolspan=/g, "colSpan=")
        .replace(/\browspan=/g, "rowSpan=").replace(/\bsrcset=/g, "srcSet=")
        .replace(/\bautocomplete=/g, "autoComplete=").replace(/\bframeborder=/g, "frameBorder=")
        .replace(/\ballowfullscreen\b/g, "allowFullScreen");
    // style="a:b;c:d" -> style={{ a: "b", c: "d" }}
    out = out.replace(/style="([^"]*)"/g, (_m, css) => {
        const decls = css.split(";").map((d) => d.trim()).filter(Boolean).map((d) => {
            const i = d.indexOf(":");
            if (i < 0)
                return "";
            const rawProp = d.slice(0, i).trim();
            // The property name is emitted as a JS object key: only a
            // plain CSS identifier (or --custom-property, quoted) may
            // pass — anything else (braces, spreads, calls) is dropped
            // instead of becoming code in the exported component.
            if (/^--[a-zA-Z0-9-]+$/.test(rawProp)) {
                return `${JSON.stringify(rawProp)}: ${JSON.stringify(d.slice(i + 1).trim())}`;
            }
            if (!/^-?[a-zA-Z][a-zA-Z0-9-]*$/.test(rawProp))
                return "";
            const prop = rawProp.replace(/-([a-z])/g, (_x, c) => c.toUpperCase()).replace(/^-/, "");
            if (!/^[a-zA-Z][a-zA-Z0-9]*$/.test(prop))
                return "";
            return `${prop}: ${JSON.stringify(d.slice(i + 1).trim())}`;
        }).filter(Boolean);
        return `style={{ ${decls.join(", ")} }}`;
    });
    for (const tag of VOID) {
        out = out.replace(new RegExp(`<${tag}(\\s[^>]*?)?(?<!/)>`, "gi"), `<${tag}$1 />`);
    }
    // Escape braces in text nodes.
    out = out.replace(/>([^<]+)</g, (_m, text) => `>${text.replace(/\{/g, "&#123;").replace(/\}/g, "&#125;")}<`);
    return out;
}
function doc(p, body, cssHref, jsSrc) {
    return `<!DOCTYPE html>\n<html lang="${escAttr(safeLang(p.lang))}">\n<head>\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${escText(p.title)}</title>\n${p.description ? `<meta name="description" content="${escAttr(p.description)}">\n` : ""}${cssHref ? `<link rel="stylesheet" href="${escAttr(cssHref)}">\n` : ""}</head>\n<body>\n${body}\n${jsSrc ? `<script src="${escAttr(jsSrc)}"></script>\n` : ""}</body>\n</html>\n`;
}
export function exportStack(stack, pages, siteName, assets = {}) {
    const files = {};
    const safeName = safeComment(siteName);
    // Unique page slugs/components: two pages must never overwrite
    // each other's exported file or redefine a route/component.
    const usedSlugs = new Set();
    const usedComponents = new Set();
    const parsed = pages.map((page) => {
        const base = slug(page.path);
        let s = base;
        for (let n = 2; usedSlugs.has(s); n += 1)
            s = `${base}-${n}`;
        usedSlugs.add(s);
        let component = componentName(s);
        for (let n = 2; usedComponents.has(component); n += 1)
            component = `${componentName(s)}${n}`;
        usedComponents.add(component);
        return { ...page, slug: s, component, parts: parts(page.html) };
    });
    const linkSlug = (path) => parsed.find((p) => slug(p.path) === slug(path))?.slug ?? slug(path);
    const css = [...new Set(parsed.map((p) => p.parts.css))].join("\n");
    const js = [...new Set(parsed.map((p) => p.parts.js).filter(Boolean))].join("\n");
    const notes = [
        "Exported by Kelik from the generated design — same pages, same content.",
        "The editable Kelik project remains the source; regenerate the export after design changes.",
    ];
    const addAssets = (prefix) => {
        // Assets are static files only, contained in the export
        // folder, and may never overwrite a generated code file
        // (an asset named ../../app.py or functions.php is refused).
        const safeExt = /\.(css|js|json|txt|md|xml|csv|map|svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|pdf|mp4|webm|mp3|wav)$/i;
        for (const [path, content] of Object.entries(assets)) {
            const rel = safeExportPath(path);
            if (!rel || /\.html?$/i.test(rel) || !safeExt.test(rel))
                continue;
            const key = `${prefix}${rel}`;
            if (key in files)
                continue;
            files[key] = content;
        }
    };
    if (stack === "html") {
        for (const p of parsed) {
            const rel = safeExportPath(p.path);
            const file = rel && /\.html?$/i.test(rel) ? rel : `${p.slug}.html`;
            files[file] = doc(p.parts, sanitizeBody(p.parts.body), "styles.css", js ? "script.js" : null);
        }
        files["styles.css"] = css;
        if (js)
            files["script.js"] = js;
        addAssets("");
        files["README.md"] = `# ${safeName} (HTML/CSS/JS)\n\nOpen \`index.html\` in a browser, or serve the folder with any static host.\n`;
        return { stack, files, run: "Open index.html", notes };
    }
    if (stack === "php") {
        for (const p of parsed) {
            const body = neutralizePhp(sanitizeBody(rewriteLinks(p.parts.body, (path) => `${linkSlug(path)}.php`)));
            files[`${p.slug}.php`] =
                `<?php\n// ${safeName} — exported by Kelik. Plain PHP pages: edit the HTML below,\n// or add PHP logic above the doctype.\n?>\n` +
                    doc(p.parts, body, "styles.css", js ? "script.js" : null);
        }
        files["styles.css"] = css;
        if (js)
            files["script.js"] = js;
        addAssets("");
        files["README.md"] = `# ${safeName} (PHP)\n\nRun locally: \`php -S localhost:8000\` then open http://localhost:8000\nUpload the folder to any PHP host to go live.\n`;
        return { stack, files, run: "php -S localhost:8000", notes };
    }
    if (stack === "python") {
        const routes = [];
        const pyKeywords = new Set(["False", "None", "True", "and", "as", "assert", "async", "await", "break", "class", "continue", "def", "del", "elif", "else", "except", "finally", "for", "from", "global", "if", "import", "in", "is", "lambda", "nonlocal", "not", "or", "pass", "raise", "return", "try", "while", "with", "yield"]);
        for (const p of parsed) {
            const s = p.slug;
            const body = sanitizeBody(rewriteLinks(p.parts.body, (path) => (linkSlug(path) === "index" ? "/" : `/${linkSlug(path)}`)));
            files[`templates/${s}.html`] = neutralizeJinja(doc(p.parts, body, "/static/styles.css", js ? "/static/script.js" : null));
            const ident = s.replace(/-/g, "_");
            const fn = s === "index" ? "home" : /^[0-9]/.test(ident) || pyKeywords.has(ident) ? `page_${ident}` : ident;
            routes.push(s === "index"
                ? `@app.route("/")\ndef home():\n    return render_template("index.html")`
                : `@app.route("/${s}")\ndef ${fn}():\n    return render_template("${s}.html")`);
        }
        files["static/styles.css"] = css;
        if (js)
            files["static/script.js"] = js;
        addAssets("static/");
        // debug=False: the Werkzeug debugger is a remote-code console
        // and must never ship in an exported app.
        files["app.py"] = `"""${safeName} — exported by Kelik (Flask)."""\nfrom flask import Flask, render_template\n\napp = Flask(__name__)\n\n\n${routes.join("\n\n\n")}\n\n\nif __name__ == "__main__":\n    app.run(debug=False, port=5000)\n`;
        files["requirements.txt"] = "flask>=3.0\n";
        files["README.md"] = `# ${safeName} (Python / Flask)\n\n\`\`\`\npip install -r requirements.txt\npython app.py\n\`\`\`\nThen open http://localhost:5000\n`;
        return { stack, files, run: "pip install -r requirements.txt && python app.py", notes };
    }
    if (stack === "react" || stack === "vue") {
        const isReact = stack === "react";
        files["package.json"] = JSON.stringify({
            name: slug(siteName), private: true, version: "1.0.0", type: "module",
            scripts: { dev: "vite", build: "vite build", preview: "vite preview" },
            dependencies: isReact ? { react: "^18.3.1", "react-dom": "^18.3.1" } : { vue: "^3.5.0" },
            devDependencies: isReact
                ? { "@vitejs/plugin-react": "^4.3.1", vite: "^5.4.0" }
                : { "@vitejs/plugin-vue": "^5.1.0", vite: "^5.4.0" },
        }, null, 2) + "\n";
        files["vite.config.js"] = isReact
            ? `import { defineConfig } from "vite";\nimport react from "@vitejs/plugin-react";\nexport default defineConfig({ plugins: [react()] });\n`
            : `import { defineConfig } from "vite";\nimport vue from "@vitejs/plugin-vue";\nexport default defineConfig({ plugins: [vue()] });\n`;
        const home = parsed[0]?.parts;
        files["index.html"] = `<!DOCTYPE html>\n<html lang="${escAttr(safeLang(home?.lang ?? "en"))}">\n<head>\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${escText(home?.title ?? siteName)}</title>\n${home?.description ? `<meta name="description" content="${escAttr(home.description)}">\n` : ""}</head>\n<body>\n<div id="root"></div>\n<script type="module" src="/src/main.${isReact ? "jsx" : "js"}"></script>\n</body>\n</html>\n`;
        files["src/index.css"] = css;
        if (js)
            files["public/script.js"] = js;
        addAssets("public/");
        const names = [];
        for (const p of parsed) {
            const name = p.component;
            names.push(name);
            const body = rewriteLinks(p.parts.body, (path) => `#/${linkSlug(path)}`);
            if (isReact) {
                files[`src/pages/${name}.jsx`] =
                    `// ${safeComment(p.label)} — exported by Kelik. Edit freely.\nexport default function ${name}() {\n  return (\n    <>\n${toJsx(body)}\n    </>\n  );\n}\n`;
            }
            else {
                files[`src/pages/${name}.vue`] =
                    `<!-- ${safeComment(p.label)} — exported by Kelik. Edit freely. -->\n<template>\n  <div>\n${neutralizeVue(sanitizeBody(body))}\n  </div>\n</template>\n`;
            }
        }
        if (isReact) {
            files["src/App.jsx"] =
                `import { useEffect, useState } from "react";\n` +
                    names.map((n) => `import ${n} from "./pages/${n}.jsx";`).join("\n") +
                    `\n\nconst PAGES = { ${parsed.map((p) => `${JSON.stringify(p.slug)}: ${p.component}`).join(", ")} };\n\nexport default function App() {\n  const [route, setRoute] = useState(location.hash.replace("#/", "") || "index");\n  useEffect(() => {\n    const onHash = () => { setRoute(location.hash.replace("#/", "") || "index"); window.scrollTo(0, 0); };\n    addEventListener("hashchange", onHash);\n    return () => removeEventListener("hashchange", onHash);\n  }, []);\n  const Page = PAGES[route] ?? ${names[0]};\n  return <Page />;\n}\n`;
            files["src/main.jsx"] =
                `import React from "react";\nimport { createRoot } from "react-dom/client";\nimport App from "./App.jsx";\nimport "./index.css";\n\ncreateRoot(document.getElementById("root")).render(<React.StrictMode><App /></React.StrictMode>);\n`;
        }
        else {
            files["src/App.vue"] =
                `<script setup>\nimport { ref, onMounted } from "vue";\n` +
                    names.map((n) => `import ${n} from "./pages/${n}.vue";`).join("\n") +
                    `\nconst PAGES = { ${parsed.map((p) => `${JSON.stringify(p.slug)}: ${p.component}`).join(", ")} };\nconst route = ref(location.hash.replace("#/", "") || "index");\nonMounted(() => addEventListener("hashchange", () => { route.value = location.hash.replace("#/", "") || "index"; window.scrollTo(0, 0); }));\n</script>\n<template>\n  <component :is="PAGES[route] || ${names[0]}" />\n</template>\n`;
            files["src/main.js"] =
                `import { createApp } from "vue";\nimport App from "./App.vue";\nimport "./index.css";\n\ncreateApp(App).mount("#root");\n`;
        }
        files["README.md"] = `# ${safeName} (${isReact ? "React" : "Vue"} + Vite)\n\n\`\`\`\nnpm install\nnpm run dev\n\`\`\`\nPages live in \`src/pages/\`. Build for production with \`npm run build\`.\n`;
        return { stack, files, run: "npm install && npm run dev", notes };
    }
    if (stack === "next") {
        files["package.json"] = JSON.stringify({
            name: slug(siteName), private: true, version: "1.0.0",
            scripts: { dev: "next dev", build: "next build", start: "next start" },
            dependencies: { next: "^14.2.0", react: "^18.3.1", "react-dom": "^18.3.1" },
        }, null, 2) + "\n";
        files["app/globals.css"] = css;
        if (js)
            files["public/script.js"] = js;
        addAssets("public/");
        const home = parsed[0]?.parts;
        files["app/layout.js"] =
            `import "./globals.css";\n\nexport const metadata = {\n  title: ${JSON.stringify(home?.title ?? siteName)},\n  description: ${JSON.stringify(home?.description ?? "")},\n};\n\nexport default function RootLayout({ children }) {\n  return (\n    <html lang="${safeLang(home?.lang ?? "en")}">\n      <body>{children}</body>\n    </html>\n  );\n}\n`;
        for (const p of parsed) {
            const s = p.slug;
            const body = rewriteLinks(p.parts.body, (path) => (linkSlug(path) === "index" ? "/" : `/${linkSlug(path)}`));
            const dir = s === "index" ? "app" : `app/${s}`;
            files[`${dir}/page.js`] =
                `// ${safeComment(p.label)} — exported by Kelik. Edit freely.\nexport const metadata = { title: ${JSON.stringify(p.parts.title)}, description: ${JSON.stringify(p.parts.description)} };\n\nexport default function Page() {\n  return (\n    <>\n${toJsx(body)}\n    </>\n  );\n}\n`;
        }
        files["README.md"] = `# ${safeName} (Next.js)\n\n\`\`\`\nnpm install\nnpm run dev\n\`\`\`\nPages live in \`app/\`. Build with \`npm run build\`.\n`;
        return { stack, files, run: "npm install && npm run dev", notes };
    }
    // wordpress theme
    const themeSlug = slug(siteName);
    files["style.css"] =
        `/*\nTheme Name: ${safeName}\nTheme URI: https://kelik.zee-developers.co.uk\nAuthor: Kelik by Zee Developers\nDescription: ${safeName} theme exported by Kelik.\nVersion: 1.0.0\nText Domain: ${themeSlug}\n*/\n\n${css}\n`;
    files["functions.php"] =
        `<?php\n// ${safeName} — exported by Kelik.\nadd_action('wp_enqueue_scripts', function () {\n    wp_enqueue_style('${themeSlug}', get_stylesheet_uri(), [], '1.0.0');\n${js ? `    wp_enqueue_script('${themeSlug}', get_template_directory_uri() . '/script.js', [], '1.0.0', true);\n` : ""}});\nadd_theme_support('title-tag');\nadd_theme_support('post-thumbnails');\n`;
    if (js)
        files["script.js"] = js;
    const home = parsed[0]?.parts;
    files["header.php"] =
        `<!DOCTYPE html>\n<html <?php language_attributes(); ?>>\n<head>\n<meta charset="<?php bloginfo('charset'); ?>">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<?php wp_head(); ?>\n</head>\n<body <?php body_class(); ?>>\n<?php wp_body_open(); ?>\n`;
    files["footer.php"] = `<?php wp_footer(); ?>\n</body>\n</html>\n`;
    for (const p of parsed) {
        const s = p.slug;
        const body = neutralizePhp(sanitizeBody(rewriteLinks(p.parts.body, (path) => (linkSlug(path) === "index" ? "/" : `/${linkSlug(path)}/`))));
        const template = s === "index" ? "index.php" : `page-${s}.php`;
        files[template] =
            `<?php\n/**\n * ${safeComment(p.label)} — exported by Kelik.${s !== "index" ? `\n * Template Name: ${safeComment(p.label)}` : ""}\n */\nget_header(); ?>\n${body}\n<?php get_footer();\n`;
    }
    addAssets("assets/");
    files["README.md"] =
        `# ${safeName} (WordPress theme)\n\nZip this folder, then in WordPress: Appearance → Themes → Add New → Upload Theme.\nCreate pages named ${parsed.slice(1).map((p) => safeComment(p.label)).join(", ") || "Home"} and assign the matching template to each.\n`;
    void home;
    return { stack, files, run: "Upload as a WordPress theme zip", notes };
}
//# sourceMappingURL=export.js.map