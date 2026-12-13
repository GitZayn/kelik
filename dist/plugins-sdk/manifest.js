/**
 * Kelik Plugin SDK — extension manifest (spec 3.15).
 *
 * A third-party extension is a declarative package: a
 * `kelik-extension.json` manifest plus one or more `.kelik`
 * COMPONENT files. There is no code to run. The manifest is the
 * contract: identity, components, user-facing settings, the DATA
 * schemas the extension needs, and a permissions declaration
 * naming everything the extension touches (data tables it reads
 * or writes, form destinations, external hosts, effect budgets).
 * The compiler-side audit (audit.ts) proves the components stay
 * inside that declaration; anything outside it is refused before
 * install (KL3157).
 *
 * This is the structural difference from WordPress plugins: a
 * WordPress plugin is arbitrary PHP with full site access. A
 * Kelik extension cannot execute code, cannot inject HTML/JS,
 * cannot reach data it did not declare, and cannot ship a page
 * that fails proof verification. The worst it can do is render
 * content the owner can read, refuse, or remove.
 *
 * Diagnostics are KL3150–KL3159, each with a plain fix.
 */
import { COMPILER_VERSION } from "../grammar.js";
export const MANIFEST_FILE = "kelik-extension.json";
const SLUG = /^[a-z][a-z0-9-]*$/;
const TABLE_SLUG = /^[a-z][a-z0-9-]*$/;
const FIELD_SLUG = /^[a-z][a-z0-9_]*$/;
const SEMVER = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
const MIN_KELIK = /^\d+\.\d+(?:\.\d+)?$/;
const COMPONENT_NAME = /^[A-Z][A-Za-z0-9]*$/;
const FIELD_TYPES = new Set(["TEXT", "EMAIL", "TEL", "NUMBER", "MONEY", "DATE", "BOOL", "CHOICE", "URL", "TEXTAREA"]);
const SETTING_TYPES = new Set(["TEXT", "NUMBER", "BOOL", "CHOICE", "COLOR", "URL", "TEL"]);
const POLLUTION_KEYS = new Set(["__proto__", "constructor", "prototype"]);
export const CATEGORIES = [
    "Header & footer",
    "Sections",
    "Trust",
    "Communication",
    "Photos",
    "Forms",
    "Contact",
    "Commerce",
    "Privacy",
    "Data",
    "Other",
];
function isRecord(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
}
function diag(out, code, message, path, fix) {
    out.push({ code, severity: "error", message, path, fix });
}
/** Reject prototype-pollution keys anywhere in parsed JSON. */
export function findPollutionKey(value, path = "$") {
    if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i += 1) {
            const hit = findPollutionKey(value[i], `${path}[${i}]`);
            if (hit)
                return hit;
        }
        return null;
    }
    if (isRecord(value)) {
        for (const key of Object.keys(value)) {
            if (POLLUTION_KEYS.has(key))
                return `${path}.${key}`;
            const hit = findPollutionKey(value[key], `${path}.${key}`);
            if (hit)
                return hit;
        }
    }
    return null;
}
/** Parse JSON refusing pollution keys and duplicate-ish abuse. */
export function parseExtensionJson(text, label) {
    let value;
    try {
        value = JSON.parse(text.replace(/^\uFEFF/, ""));
    }
    catch (err) {
        return {
            value: null,
            diagnostics: [
                {
                    code: "KL3150",
                    severity: "error",
                    message: `${label} is not valid JSON: ${err instanceof Error ? err.message : String(err)}`,
                    fix: "Fix the JSON syntax (a trailing comma is the usual cause) and run kelik extension test again.",
                },
            ],
        };
    }
    const pollution = findPollutionKey(value);
    if (pollution) {
        return {
            value: null,
            diagnostics: [
                {
                    code: "KL3150",
                    severity: "error",
                    message: `${label} contains the forbidden key "${pollution}" — keys named __proto__, constructor or prototype are never allowed in extension data.`,
                    path: pollution,
                    fix: "Rename that key. Extension JSON is data, never an object-merge source.",
                },
            ],
        };
    }
    return { value, diagnostics: [] };
}
function versionAtLeast(current, needed) {
    const a = current.split(".").map((n) => Number.parseInt(n, 10) || 0);
    const b = needed.split(".").map((n) => Number.parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
        if ((a[i] ?? 0) > (b[i] ?? 0))
            return true;
        if ((a[i] ?? 0) < (b[i] ?? 0))
            return false;
    }
    return true;
}
/** Compare two semver-ish versions: -1, 0, 1. */
export function compareVersions(a, b) {
    const pa = a.split(/[-+]/)[0].split(".").map((n) => Number.parseInt(n, 10) || 0);
    const pb = b.split(/[-+]/)[0].split(".").map((n) => Number.parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i += 1) {
        if ((pa[i] ?? 0) !== (pb[i] ?? 0))
            return (pa[i] ?? 0) < (pb[i] ?? 0) ? -1 : 1;
    }
    return 0;
}
function validHostPattern(host) {
    if (host.startsWith("*."))
        return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host.slice(2));
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host);
}
/** True when `host` matches a declared pattern (exact or *.suffix). */
export function hostAllowed(host, patterns) {
    const h = host.toLowerCase();
    return patterns.some((p) => {
        const pattern = p.toLowerCase();
        if (pattern.startsWith("*."))
            return h === pattern.slice(2) || h.endsWith(pattern.slice(1));
        return h === pattern;
    });
}
/** Parse + validate a permissions object (manifest or registry index). */
export function parsePermissions(raw, out) {
    const perms = {
        data: { read: [], write: [] },
        forms: { destinations: [] },
        liveData: false,
        externalLinks: [],
        externalMedia: [],
        effects: { particles: 0 },
        budgets: { maxDeltaBytes: 25000, maxExternalRequests: 0 },
    };
    if (raw === undefined)
        return perms;
    if (!isRecord(raw)) {
        diag(out, "KL3157", `"permissions" must be an object declaring what the extension touches.`, "permissions", "Add a permissions object; start with empty data/forms lists and add only what your components use.");
        return perms;
    }
    const data = raw.data;
    if (data !== undefined) {
        if (!isRecord(data)) {
            diag(out, "KL3157", `"permissions.data" must be an object { read: [...], write: [...] }.`, "permissions.data", "List table slugs under read and/or write.");
        }
        else {
            for (const key of ["read", "write"]) {
                const list = data[key];
                if (list === undefined)
                    continue;
                if (!Array.isArray(list) || !list.every((t) => typeof t === "string" && TABLE_SLUG.test(t))) {
                    diag(out, "KL3157", `"permissions.data.${key}" must be an array of table slugs such as "reviews".`, `permissions.data.${key}`, "Use lowercase table slugs (letters, digits, hyphens).");
                }
                else {
                    perms.data[key] = [...new Set(list)];
                }
            }
        }
    }
    const forms = raw.forms;
    if (forms !== undefined) {
        if (!isRecord(forms) || (forms.destinations !== undefined && !Array.isArray(forms.destinations))) {
            diag(out, "KL3157", `"permissions.forms.destinations" must be an array of { name, kind, url? }.`, "permissions.forms", "Declare each form destination your components send to.");
        }
        else if (Array.isArray(forms.destinations)) {
            const seen = new Set();
            forms.destinations.forEach((entry, i) => {
                const at = `permissions.forms.destinations[${i}]`;
                if (!isRecord(entry)) {
                    diag(out, "KL3157", `${at} must be an object { name, kind, url? }.`, at, "Declare the destination name and kind.");
                    return;
                }
                const name = entry.name;
                const kind = entry.kind;
                if (typeof name !== "string" || !SLUG.test(name)) {
                    diag(out, "KL3157", `${at}.name must be a lowercase slug such as "email-inbox".`, at, "Rename the destination to a slug; SEND lines refer to it by this name.");
                    return;
                }
                if (seen.has(name)) {
                    diag(out, "KL3157", `Duplicate form destination "${name}".`, at, "Declare each destination once.");
                    return;
                }
                seen.add(name);
                if (kind === "web3forms") {
                    perms.forms.destinations.push({ name, kind });
                }
                else if (kind === "https") {
                    const url = entry.url;
                    let ok = false;
                    if (typeof url === "string") {
                        try {
                            const parsed = new URL(url);
                            ok = !parsed.username && !parsed.password
                                && (parsed.protocol === "https:" || (parsed.protocol === "http:" && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")));
                        }
                        catch {
                            ok = false;
                        }
                    }
                    if (!ok) {
                        diag(out, "KL3157", `${at}.url must be an https endpoint URL for kind "https".`, at, "Give the exact https URL forms POST to; owners see it on the permissions screen.");
                        return;
                    }
                    perms.forms.destinations.push({ name, kind, url: url });
                }
                else {
                    diag(out, "KL3157", `${at}.kind must be "web3forms" or "https".`, at, "Use web3forms for the owner's inbox, or https with an explicit url.");
                }
            });
        }
    }
    if (raw.liveData !== undefined) {
        if (typeof raw.liveData !== "boolean") {
            diag(out, "KL3157", `"permissions.liveData" must be true or false.`, "permissions.liveData", "Set true only when a BIND in your components refreshes at runtime (LIVE).");
        }
        else {
            perms.liveData = raw.liveData;
        }
    }
    for (const key of ["externalLinks", "externalMedia"]) {
        const list = raw[key];
        if (list === undefined)
            continue;
        if (!Array.isArray(list) || !list.every((h) => typeof h === "string" && validHostPattern(h))) {
            diag(out, "KL3157", `"permissions.${key}" must be an array of hostnames such as "wa.me" or "*.example.com".`, `permissions.${key}`, "List exact hosts only — wildcards must name a domain (*.example.com), never a bare *.");
        }
        else {
            perms[key] = [...new Set(list.map((h) => h.toLowerCase()))];
        }
    }
    const effects = raw.effects;
    if (effects !== undefined) {
        if (!isRecord(effects) || typeof effects.particles !== "number" || !Number.isInteger(effects.particles) || effects.particles < 0 || effects.particles > 320) {
            diag(out, "KL3157", `"permissions.effects.particles" must be a whole number from 0 to 320 (the page particle budget).`, "permissions.effects", "Declare the total particle count your components use; 0 when you use no EFFECT PARTICLES.");
        }
        else {
            perms.effects.particles = effects.particles;
        }
    }
    const budgets = raw.budgets;
    if (budgets !== undefined) {
        if (!isRecord(budgets)) {
            diag(out, "KL3157", `"permissions.budgets" must be an object { maxDeltaBytes, maxExternalRequests }.`, "permissions.budgets", "Declare the page-weight your extension may add.");
        }
        else {
            if (budgets.maxDeltaBytes !== undefined) {
                if (typeof budgets.maxDeltaBytes !== "number" || !Number.isInteger(budgets.maxDeltaBytes) || budgets.maxDeltaBytes < 1000 || budgets.maxDeltaBytes > 200000) {
                    diag(out, "KL3157", `"permissions.budgets.maxDeltaBytes" must be a whole number from 1000 to 200000.`, "permissions.budgets", "Measure with kelik extension test and declare a little headroom.");
                }
                else {
                    perms.budgets.maxDeltaBytes = budgets.maxDeltaBytes;
                }
            }
            if (budgets.maxExternalRequests !== undefined) {
                if (typeof budgets.maxExternalRequests !== "number" || !Number.isInteger(budgets.maxExternalRequests) || budgets.maxExternalRequests < 0 || budgets.maxExternalRequests > 20) {
                    diag(out, "KL3157", `"permissions.budgets.maxExternalRequests" must be a whole number from 0 to 20.`, "permissions.budgets", "Count distinct external image/video URLs your components reference.");
                }
                else {
                    perms.budgets.maxExternalRequests = budgets.maxExternalRequests;
                }
            }
        }
    }
    return perms;
}
/**
 * Validate a parsed manifest. Returns the typed manifest when
 * there are no errors, plus every diagnostic found (validation
 * collects all problems instead of stopping at the first).
 */
export function validateManifest(raw) {
    const out = [];
    if (!isRecord(raw)) {
        diag(out, "KL3150", `${MANIFEST_FILE} must contain a JSON object.`, "$", "Start from kelik create-extension <name> — it scaffolds a valid manifest.");
        return { manifest: null, diagnostics: out };
    }
    if (raw.manifestVersion !== 1) {
        diag(out, "KL3150", `"manifestVersion" must be 1, found ${JSON.stringify(raw.manifestVersion)}.`, "manifestVersion", "Set \"manifestVersion\": 1.");
    }
    const str = (key) => (typeof raw[key] === "string" ? raw[key].trim() : "");
    const name = str("name");
    if (!SLUG.test(name)) {
        diag(out, "KL3151", `"name" must be a lowercase slug such as "whatsapp-chat", found ${JSON.stringify(raw.name)}.`, "name", "Use lowercase letters, digits and hyphens, starting with a letter.");
    }
    const version = str("version");
    if (!SEMVER.test(version)) {
        diag(out, "KL3151", `"version" must be a version like "1.0.0", found ${JSON.stringify(raw.version)}.`, "version", "Use MAJOR.MINOR.PATCH; bump it on every published change.");
    }
    const author = str("author");
    if (author === "" || author.length > 80) {
        diag(out, "KL3151", `"author" must be your name or team (1–80 characters) — owners see who made the extension.`, "author", "Add \"author\": \"Your name\".");
    }
    const homepage = str("homepage");
    if (homepage !== "" && !/^https:\/\/[^\s"<>@]+(\/[^\s"<>]*)?$/i.test(homepage)) {
        diag(out, "KL3151", `"homepage" must be an https URL without credentials when present.`, "homepage", "Link your project page or repository over https, or remove the field.");
    }
    const description = str("description");
    if (description.length < 10 || description.length > 280) {
        diag(out, "KL3151", `"description" must say what the extension does in 10–280 characters (owners read it before installing).`, "description", "Write one plain sentence: what it adds to a site and who it is for.");
    }
    const category = str("category") || "Other";
    if (!CATEGORIES.includes(category)) {
        diag(out, "KL3151", `"category" must be one of: ${CATEGORIES.join(", ")}.`, "category", "Pick the closest category; it groups your extension in the Studio gallery.");
    }
    const minKelik = str("minKelik") || "3.15";
    if (!MIN_KELIK.test(minKelik)) {
        diag(out, "KL3151", `"minKelik" must be a version like "3.15".`, "minKelik", "Set the oldest Kelik your components compile on.");
    }
    else if (!versionAtLeast(COMPILER_VERSION, minKelik)) {
        out.push({
            code: "KL3151",
            severity: "warning",
            message: `This extension needs Kelik ${minKelik} or newer; this Kelik is ${COMPILER_VERSION}. Owners on older versions will be told to update first.`,
            path: "minKelik",
        });
    }
    const license = str("license") || "MIT";
    if (license.length > 40) {
        diag(out, "KL3151", `"license" must be a short license name such as "MIT".`, "license", "Name the license your components ship under.");
    }
    const components = [];
    if (!Array.isArray(raw.components) || raw.components.length === 0) {
        diag(out, "KL3152", `"components" must list at least one component { name, file }.`, "components", "Add one entry per COMPONENT your package ships.");
    }
    else {
        const seenNames = new Set();
        const seenFiles = new Set();
        const seenSlugs = new Map();
        raw.components.forEach((entry, i) => {
            const at = `components[${i}]`;
            if (!isRecord(entry)) {
                diag(out, "KL3152", `${at} must be an object { name, file }.`, at, "Declare the COMPONENT name and its .kelik file.");
                return;
            }
            const cname = typeof entry.name === "string" ? entry.name.trim() : "";
            const file = typeof entry.file === "string" ? entry.file.trim() : "";
            if (!COMPONENT_NAME.test(cname)) {
                diag(out, "KL3152", `${at}.name must be a COMPONENT name such as "WhatsappChat" (starts uppercase, letters/digits).`, at, "Match the COMPONENT \"Name\" in the .kelik file exactly.");
                return;
            }
            if (seenNames.has(cname)) {
                diag(out, "KL3152", `Duplicate component "${cname}".`, at, "Declare each component once.");
                return;
            }
            seenNames.add(cname);
            // Studio installs each component to components/<slug>.kelik
            // (slug mirrors studio/plugins.ts componentSlug): "FooBar"
            // and "FooBAR" both become "foo-bar" and would overwrite
            // each other on install.
            const slug = cname.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
            const slugOwner = seenSlugs.get(slug);
            if (slugOwner !== undefined) {
                diag(out, "KL3152", `Components "${slugOwner}" and "${cname}" both install as "components/${slug}.kelik" — one would overwrite the other.`, at, "Rename one component so their installed file names differ.");
                return;
            }
            seenSlugs.set(slug, cname);
            if (!/^[a-z0-9][a-z0-9\-/]*\.kelik$/i.test(file) || file.includes("..") || file.includes("\\")) {
                diag(out, "KL3152", `${at}.file must be a package-relative .kelik path such as "components/whatsapp-chat.kelik".`, at, "Use forward slashes, no leading slash, no .. segments.");
                return;
            }
            if (seenFiles.has(file)) {
                diag(out, "KL3152", `File "${file}" is listed twice.`, at, "One file may declare several components — list the file once per component name is not needed; keep one entry per component with distinct files, or split the file.");
                return;
            }
            seenFiles.add(file);
            components.push({
                name: cname,
                file,
                ...(typeof entry.description === "string" && entry.description.trim() !== ""
                    ? { description: entry.description.trim() }
                    : {}),
            });
        });
    }
    const settings = [];
    if (raw.settings !== undefined) {
        if (!Array.isArray(raw.settings)) {
            diag(out, "KL3153", `"settings" must be an array of setting declarations.`, "settings", "Declare one entry per Studio-editable setting.");
        }
        else {
            const seen = new Set();
            raw.settings.forEach((entry, i) => {
                const at = `settings[${i}]`;
                if (!isRecord(entry)) {
                    diag(out, "KL3153", `${at} must be an object { name, component, prop, label, type }.`, at, "Declare which component PROP the setting writes.");
                    return;
                }
                const sname = typeof entry.name === "string" ? entry.name.trim() : "";
                const component = typeof entry.component === "string" ? entry.component.trim() : "";
                const prop = typeof entry.prop === "string" ? entry.prop.trim() : "";
                const label = typeof entry.label === "string" ? entry.label.trim() : "";
                const type = typeof entry.type === "string" ? entry.type.trim().toUpperCase() : "TEXT";
                if (!SLUG.test(sname)) {
                    diag(out, "KL3153", `${at}.name must be a lowercase slug such as "phone-number".`, at, "Setting names are stable ids — lowercase letters, digits, hyphens.");
                    return;
                }
                if (seen.has(sname)) {
                    diag(out, "KL3153", `Duplicate setting "${sname}".`, at, "Declare each setting once.");
                    return;
                }
                seen.add(sname);
                if (!components.some((c) => c.name === component)) {
                    diag(out, "KL3153", `${at}.component "${component}" is not one of the declared components (${components.map((c) => c.name).join(", ") || "none"}).`, at, "Point the setting at a component this package ships.");
                    return;
                }
                if (!/^[a-z][A-Za-z0-9_]*$/.test(prop)) {
                    diag(out, "KL3153", `${at}.prop must be a PROP name such as "phone" (starts lowercase).`, at, "Match a PROP \"name\" declared in the component.");
                    return;
                }
                if (label === "" || label.length > 60) {
                    diag(out, "KL3153", `${at}.label must be a plain label owners understand (1–60 characters).`, at, "Write what the owner is changing, e.g. \"WhatsApp number\".");
                    return;
                }
                if (!SETTING_TYPES.has(type)) {
                    diag(out, "KL3153", `${at}.type must be TEXT, NUMBER, BOOL, CHOICE, COLOR, URL or TEL.`, at, "Pick the input type Studio should show.");
                    return;
                }
                let choices;
                if (type === "CHOICE") {
                    if (!Array.isArray(entry.choices) || entry.choices.length < 2 || !entry.choices.every((c) => typeof c === "string" && c.trim() !== "")) {
                        diag(out, "KL3153", `${at} is CHOICE but has no choices list (at least two).`, at, "List the allowed values under \"choices\".");
                        return;
                    }
                    choices = entry.choices.map((c) => c.trim());
                }
                const def = entry.default;
                if (def !== undefined && typeof def !== "string") {
                    diag(out, "KL3153", `${at}.default must be a string.`, at, "Setting values are strings in Kelik source; quote the default.");
                    return;
                }
                const setting = {
                    name: sname,
                    component,
                    prop,
                    label,
                    type: type,
                    ...(typeof def === "string" ? { default: def } : {}),
                    ...(entry.required === true ? { required: true } : {}),
                    ...(choices ? { choices } : {}),
                    ...(typeof entry.help === "string" && entry.help.trim() !== "" ? { help: entry.help.trim() } : {}),
                };
                const valueCheck = validateSettingValue(setting, setting.default ?? "");
                if (setting.default !== undefined && valueCheck !== null) {
                    diag(out, "KL3153", `${at}.default ${valueCheck}`, at, "Make the default a valid value for the setting type.");
                    return;
                }
                settings.push(setting);
            });
        }
    }
    const data = [];
    if (raw.data !== undefined) {
        if (!Array.isArray(raw.data)) {
            diag(out, "KL3154", `"data" must be an array of table schemas { table, fields }.`, "data", "Declare each DATA table your components bind to.");
        }
        else {
            const seenTables = new Set();
            raw.data.forEach((entry, i) => {
                const at = `data[${i}]`;
                if (!isRecord(entry)) {
                    diag(out, "KL3154", `${at} must be an object { table, fields }.`, at, "Declare the table slug and its fields.");
                    return;
                }
                const table = typeof entry.table === "string" ? entry.table.trim() : "";
                if (!TABLE_SLUG.test(table)) {
                    diag(out, "KL3154", `${at}.table must be a table slug such as "reviews".`, at, "Lowercase letters, digits, hyphens.");
                    return;
                }
                if (seenTables.has(table)) {
                    diag(out, "KL3154", `Duplicate table "${table}".`, at, "Declare each table once.");
                    return;
                }
                seenTables.add(table);
                if (!Array.isArray(entry.fields) || entry.fields.length === 0) {
                    diag(out, "KL3154", `${at}.fields must list at least one field { name, type }.`, at, "Typed fields are what make data safe — declare every field your templates use.");
                    return;
                }
                const fields = [];
                const seenFields = new Set();
                let bad = false;
                entry.fields.forEach((f, j) => {
                    const fat = `${at}.fields[${j}]`;
                    if (!isRecord(f)) {
                        diag(out, "KL3154", `${fat} must be an object { name, type }.`, fat, "Declare the field name and Kelik type.");
                        bad = true;
                        return;
                    }
                    const fname = typeof f.name === "string" ? f.name.trim() : "";
                    const ftype = typeof f.type === "string" ? f.type.trim().toUpperCase() : "";
                    if (!FIELD_SLUG.test(fname) || fname === "id") {
                        diag(out, "KL3154", `${fat}.name must be a field slug such as "author" ("id" is reserved).`, fat, "Rename the field; templates refer to it as {field}.");
                        bad = true;
                        return;
                    }
                    if (seenFields.has(fname)) {
                        diag(out, "KL3154", `Duplicate field "${fname}" on table "${table}".`, fat, "Declare each field once.");
                        bad = true;
                        return;
                    }
                    seenFields.add(fname);
                    if (!FIELD_TYPES.has(ftype)) {
                        diag(out, "KL3154", `${fat}.type "${ftype}" is not a Kelik field type (${[...FIELD_TYPES].join(", ")}).`, fat, "Pick the closest typed field — types are validated on every write.");
                        bad = true;
                        return;
                    }
                    let choices;
                    if (ftype === "CHOICE") {
                        if (!Array.isArray(f.choices) || f.choices.length < 2 || !f.choices.every((c) => typeof c === "string" && c.trim() !== "")) {
                            diag(out, "KL3154", `${fat} is CHOICE but has no choices list (at least two).`, fat, "List allowed values under \"choices\".");
                            bad = true;
                            return;
                        }
                        choices = f.choices.map((c) => c.trim());
                    }
                    fields.push({
                        name: fname,
                        type: ftype,
                        ...(f.required === true ? { required: true } : {}),
                        ...(choices ? { choices } : {}),
                    });
                });
                if (bad)
                    return;
                let seed;
                if (entry.seed !== undefined) {
                    if (!Array.isArray(entry.seed) || !entry.seed.every((r) => isRecord(r) && Object.values(r).every((v) => typeof v === "string"))) {
                        diag(out, "KL3154", `${at}.seed must be an array of row objects with string values.`, at, "Seed rows let the test harness and first install show real content.");
                        return;
                    }
                    seed = entry.seed;
                    for (const row of seed) {
                        for (const key of Object.keys(row)) {
                            if (!seenFields.has(key)) {
                                diag(out, "KL3154", `${at}.seed uses field "${key}" which table "${table}" does not declare.`, at, "Seed rows may only set declared fields.");
                                return;
                            }
                        }
                    }
                }
                data.push({ table, fields, ...(seed ? { seed } : {}) });
            });
        }
    }
    const permissions = parsePermissions(raw.permissions, out);
    // Cross-checks: declared data tables must be covered by permissions.
    for (const decl of data) {
        if (!permissions.data.read.includes(decl.table) && !permissions.data.write.includes(decl.table)) {
            diag(out, "KL3157", `Table "${decl.table}" is declared under "data" but permissions.data does not mention it — owners cannot see that your extension touches it.`, "permissions.data", `Add "${decl.table}" to permissions.data.read (and write only if a form or editable table writes it).`);
        }
    }
    for (const table of [...permissions.data.read, ...permissions.data.write]) {
        if (!data.some((d) => d.table === table)) {
            diag(out, "KL3157", `permissions.data names table "${table}" but no schema for it is declared under "data" — untyped data access is not allowed.`, "permissions.data", `Add a data schema for "${table}" with typed fields, or remove it from permissions.`);
        }
    }
    for (const table of permissions.data.write) {
        if (!permissions.data.read.includes(table))
            permissions.data.read.push(table);
    }
    if (out.some((d) => d.severity === "error"))
        return { manifest: null, diagnostics: out };
    return {
        manifest: {
            manifestVersion: 1,
            name,
            version,
            author,
            ...(homepage ? { homepage } : {}),
            description,
            category,
            minKelik,
            license,
            components,
            settings,
            data,
            permissions,
        },
        diagnostics: out,
    };
}
/**
 * Validate one setting value against its declared type.
 * Returns a plain problem suffix, or null when valid. Empty is
 * valid unless the setting is required.
 */
export function validateSettingValue(setting, value) {
    const trimmed = value.trim();
    if (trimmed.length > 1000)
        return "is over 1,000 characters.";
    if (trimmed === "")
        return setting.required ? "is required and cannot be empty." : null;
    switch (setting.type) {
        case "NUMBER":
            return Number.isFinite(Number(trimmed)) ? null : "must be a number.";
        case "BOOL":
            return trimmed === "TRUE" || trimmed === "FALSE" ? null : "must be TRUE or FALSE.";
        case "CHOICE":
            return (setting.choices ?? []).includes(trimmed)
                ? null
                : `must be one of: ${(setting.choices ?? []).join(", ")}.`;
        case "COLOR":
            return /^#[0-9a-fA-F]{3,8}$/.test(trimmed) || /^[a-z]+$/i.test(trimmed)
                ? null
                : "must be a colour such as #0B6E4F.";
        case "URL": {
            // No protocol-relative hosts (//evil, /\evil), no
            // credentials, no whitespace/control/backslash tricks —
            // the value lands in href/src exactly as typed.
            if (/[\s\\\u0000-\u001f\u007f]/.test(trimmed) || /^[/\\]{2}/.test(trimmed)) {
                return "must be an https://, mailto:, tel: or site-relative URL (no protocol-relative host, spaces or backslashes).";
            }
            if (/^https?:\/\//i.test(trimmed)) {
                try {
                    const parsed = new URL(trimmed);
                    if (!parsed.hostname || parsed.username || parsed.password) {
                        return "must be an https:// URL with a plain host and no credentials.";
                    }
                    return null;
                }
                catch {
                    return "must be a valid https:// URL.";
                }
            }
            if (/^(mailto:|tel:|#|\/)/i.test(trimmed))
                return null;
            if (!/^[a-z][a-z0-9+.-]*:/i.test(trimmed))
                return null; // relative path
            return "must be an https://, mailto:, tel: or site-relative URL.";
        }
        case "TEL":
            return /^[+0-9][0-9\s()-]{4,}$/.test(trimmed) ? null : "must be a phone number such as +44 7482 795329.";
        default:
            return null;
    }
}
/**
 * The plain-language permissions screen: exactly what owners see
 * before approving an install. Derived only from the manifest
 * declaration — the audit proves the components match it.
 */
export function permissionLines(manifest) {
    const lines = [];
    const p = manifest.permissions;
    for (const table of p.data.read) {
        const writes = p.data.write.includes(table);
        lines.push(writes
            ? `Read and add entries to your "${table}" table (visitors can submit through its forms).`
            : `Read your "${table}" table to display its entries.`);
    }
    for (const dest of p.forms.destinations) {
        lines.push(dest.kind === "web3forms"
            ? `Add a form that sends enquiries to your email inbox (via your Web3Forms key).`
            : `Add a form that sends enquiries to ${dest.url}.`);
    }
    if (p.liveData)
        lines.push("Refresh its content live from your database without a rebuild.");
    for (const host of p.externalLinks)
        lines.push(`Link out to ${host}.`);
    for (const host of p.externalMedia)
        lines.push(`Load images or video from ${host}.`);
    if (p.effects.particles > 0)
        lines.push(`Use decorative particle effects (up to ${p.effects.particles} particles, always off for reduced-motion visitors).`);
    lines.push(`Add at most about ${Math.round(p.budgets.maxDeltaBytes / 1000)} KB to a page that uses it${p.budgets.maxExternalRequests > 0 ? ` and load up to ${p.budgets.maxExternalRequests} external file(s)` : " and load no external files"}.`);
    lines.push("It cannot run code, change your other pages, or send data anywhere not listed above — Kelik checks this before install.");
    return lines;
}
/** Canonical JSON (sorted keys) for hashing — deterministic. */
export function canonicalJson(value) {
    if (value === null || typeof value !== "object")
        return JSON.stringify(value) ?? "null";
    if (Array.isArray(value))
        return `[${value.map(canonicalJson).join(",")}]`;
    const record = value;
    const keys = Object.keys(record).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(record[k])}`).join(",")}}`;
}
//# sourceMappingURL=manifest.js.map