/**
 * Kelik Plugin SDK — permission audit (spec 3.15).
 *
 * The audit is the structural guarantee behind the permissions
 * screen: it walks every component's AST and proves the extension
 * touches only what its manifest declares.
 *
 * - DATA access: BIND / DATATABLE / DATASTATS need the table in
 *   permissions.data.read; DATAFORM and editable tables need
 *   write. A manifest that declares "read" while a component
 *   writes is a lie and fails (KL3157). BIND placeholders must
 *   name declared schema fields; LIVE bindings need
 *   permissions.liveData.
 * - Forms: every ACTION / DESTINATION endpoint must match a
 *   declared form destination. An undeclared endpoint — the
 *   classic "send the enquiry to my server too" — fails.
 * - External hosts: LINK URLs and media sources with a static
 *   host must be declared under externalLinks / externalMedia.
 *   A URL built from a prop must still write its host literally
 *   (https://wa.me/{{phone}}) so owners can see the destination.
 * - Effects: particle counts sum against the declared budget;
 *   RELAXED (the budget-relaxation escape hatch) is forbidden in
 *   extensions — owners never inherit a relaxation they did not
 *   write (KL3156).
 * - Forbidden constructs (KL3156): plugin: commands (arbitrary
 *   compiler plugins), INCLUDE (file access), PLAYGROUND (loads
 *   a compiler bundle), CALL / PAYBUTTON (payments and backend
 *   actions are the site owner's declarations, never an
 *   extension's), and USE of components the package does not ship.
 *
 * The audit is static and total: it runs identically in
 * `kelik extension test`, in Studio before install, and in the
 * registry CI. Compilation and proof verification then re-check
 * the result on a real page (gauntlet.ts).
 */
import { getProp, walkBody } from "../ast.js";
import { hasErrors } from "../diagnostics.js";
import { parseComponentFile } from "../parser.js";
import { hostAllowed, } from "./manifest.js";
function err(code, message, fix, path) {
    return { code, severity: "error", message, fix, ...(path ? { path } : {}) };
}
function propText(props, name) {
    if (!props)
        return null;
    const prop = getProp(props, name);
    return prop && typeof prop.value === "string" ? prop.value : null;
}
function propBool(props, name) {
    if (!props)
        return false;
    const prop = getProp(props, name);
    if (!prop)
        return false;
    return prop.value === true || (typeof prop.value === "string" && prop.value.trim().toUpperCase() === "TRUE");
}
/** Static host of a URL template, or null for relative/prop-only. */
function staticHost(url) {
    const trimmed = url.trim();
    const schemeMatch = /^([a-z][a-z0-9+.-]*):/i.exec(trimmed);
    const scheme = schemeMatch ? schemeMatch[1].toLowerCase() : null;
    const hostMatch = /^https?:\/\/([^/?#{\s]+)/i.exec(trimmed);
    if (hostMatch)
        return { host: hostMatch[1].toLowerCase(), propOnly: false, scheme };
    if (trimmed.startsWith("{{"))
        return { host: null, propOnly: true, scheme: null };
    return { host: null, propOnly: false, scheme };
}
const FORBIDDEN = {
    Plugin: "plugin: commands run compiler plugins — arbitrary code. Extensions are declarative Kelik only.",
    Include: "INCLUDE reads other files from the site. An extension ships exactly the components in its package.",
    Playground: "PLAYGROUND loads a compiler bundle from a URL. Extensions never load external code.",
    Custom: "CUSTOM runs author-supplied HTML/CSS/JS. Extensions are declarative Kelik only and never ship custom code.",
    Call: "CALL invokes backend actions. Backend behaviour is declared by the site owner, never by an extension.",
    PayButton: "PAYBUTTON takes payments. Payment links are the site owner's declaration, never an extension's.",
};
/** Audit one extension package against its manifest. */
export function auditPackage(pkg) {
    const manifest = pkg.manifest;
    const diagnostics = [];
    const components = [];
    const usedRead = new Set();
    const usedWrite = new Set();
    const usedLinkHosts = new Set();
    const usedMediaHosts = new Set();
    let particles = 0;
    const declaredComponents = new Map(manifest.components.map((c) => [c.name, c]));
    const schemas = new Map(manifest.data.map((d) => [d.table, d]));
    const ownNames = new Set(manifest.components.map((c) => c.name));
    for (const decl of manifest.components) {
        const source = pkg.componentSources.get(decl.file);
        if (source === undefined)
            continue; // package loading already reported it
        const parsed = parseComponentFile(source);
        if (hasErrors(parsed.diagnostics) || parsed.components.length === 0) {
            const detail = parsed.diagnostics.map((d) => `${d.code} ${d.message}`).join("; ") || "no COMPONENT block found";
            diagnostics.push(err("KL3152", `"${decl.file}" is not valid component source: ${detail}`, "Fix the Kelik source — kelik check on the file shows the same diagnostics with fixes.", decl.file));
            continue;
        }
        const names = parsed.components.map((c) => c.name);
        if (!names.includes(decl.name)) {
            diagnostics.push(err("KL3152", `The manifest promises COMPONENT "${decl.name}" in ${decl.file}, but the file declares ${names.map((n) => `"${n}"`).join(", ")}.`, "Make the manifest name match the COMPONENT name exactly.", decl.file));
            continue;
        }
        for (const component of parsed.components) {
            if (!declaredComponents.has(component.name)) {
                diagnostics.push(err("KL3152", `"${decl.file}" also declares COMPONENT "${component.name}", which the manifest does not list.`, "Declare every shipped component in the manifest, or remove it.", decl.file));
                continue;
            }
            components.push(component);
        }
    }
    // Settings must name real props (manifest validation cannot see props).
    for (const setting of manifest.settings) {
        const component = components.find((c) => c.name === setting.component);
        if (!component)
            continue;
        if (!component.props.some((p) => p.name === setting.prop)) {
            diagnostics.push(err("KL3153", `Setting "${setting.name}" writes prop "${setting.prop}" on ${setting.component}, but that component declares no such PROP (it has: ${component.props.map((p) => p.name).join(", ") || "none"}).`, "Add PROP \"" + setting.prop + "\" to the component, or point the setting at an existing prop.", `settings.${setting.name}`));
        }
    }
    const checkHost = (url, kind, where, file) => {
        const { host, propOnly, scheme } = staticHost(url);
        if (scheme !== null && scheme !== "http" && scheme !== "https" && scheme !== "mailto" && scheme !== "tel") {
            diagnostics.push(err("KL3156", `${where} uses the "${scheme}:" scheme in "${url}" — only https, http, mailto, tel and site-relative URLs are allowed.`, "Use an https URL, a mailto:/tel: link, or a page on the site.", file));
            return;
        }
        if (host === null) {
            if (propOnly && kind === "links") {
                diagnostics.push(err("KL3157", `${where} builds its link entirely from a prop ("${url}") — owners cannot see where it goes.`, "Write the host literally, e.g. URL \"https://wa.me/{{phone}}\", and declare the host under permissions.externalLinks.", file));
            }
            return;
        }
        const declared = kind === "links" ? manifest.permissions.externalLinks : manifest.permissions.externalMedia;
        (kind === "links" ? usedLinkHosts : usedMediaHosts).add(host);
        if (!hostAllowed(host, declared)) {
            diagnostics.push(err("KL3157", `${where} points at ${host}, which permissions.${kind === "links" ? "externalLinks" : "externalMedia"} does not declare.`, `Add "${host}" to permissions.${kind === "links" ? "externalLinks" : "externalMedia"} so owners see it before installing — or remove the reference.`, file));
        }
    };
    const checkForm = (node, file) => {
        const props = node.props ?? [];
        const declared = manifest.permissions.forms.destinations;
        const action = propText(props, "ACTION");
        const destinations = props.filter((p) => p.name === "DESTINATION");
        if (action === null && destinations.length === 0) {
            diagnostics.push(err("KL3157", "A FORM in this extension declares no ACTION and no DESTINATION — it would collect enquiries it cannot deliver.", "Declare ACTION \"web3forms\" (and a web3forms destination in permissions) or an https DESTINATION the manifest declares.", file));
        }
        if (action !== null) {
            const trimmed = action.trim();
            if (trimmed.toLowerCase() === "web3forms") {
                if (!declared.some((d) => d.kind === "web3forms")) {
                    diagnostics.push(err("KL3157", "A FORM sends via Web3Forms, but permissions.forms declares no web3forms destination.", "Add { \"name\": \"email-inbox\", \"kind\": \"web3forms\" } to permissions.forms.destinations.", file));
                }
            }
            else {
                const { host } = staticHost(trimmed);
                const match = declared.some((d) => d.kind === "https" && d.url === trimmed);
                if (!match) {
                    diagnostics.push(err("KL3157", `A FORM posts to "${trimmed}"${host ? ` (${host})` : ""}, which permissions.forms does not declare. Form data must never flow to an undeclared endpoint.`, "Declare the exact endpoint under permissions.forms.destinations with kind \"https\", or send via the owner's Web3Forms inbox.", file));
                }
            }
        }
        for (const dest of destinations) {
            const name = dest.arg ?? "";
            const endpoint = typeof dest.value === "string" ? dest.value : "";
            const match = declared.find((d) => d.name === name);
            if (!match) {
                diagnostics.push(err("KL3157", `DESTINATION "${name}" (${endpoint}) is not declared in permissions.forms.destinations.`, `Add { "name": "${name}", "kind": ${endpoint.toLowerCase() === "web3forms" ? "\"web3forms\"" : "\"https\", \"url\": \"" + endpoint + "\""} } to the manifest.`, file));
                continue;
            }
            if (endpoint.toLowerCase() === "web3forms" && match.kind !== "web3forms") {
                diagnostics.push(err("KL3157", `DESTINATION "${name}" sends via Web3Forms but the manifest declares it as https.`, "Make the manifest kind match the component.", file));
            }
            if (endpoint.toLowerCase() !== "web3forms" && (match.kind !== "https" || match.url !== endpoint)) {
                diagnostics.push(err("KL3157", `DESTINATION "${name}" posts to "${endpoint}" but the manifest declares ${match.kind === "https" ? `"${match.url}"` : "web3forms"} — the declaration must match exactly.`, "Align the manifest destination with the component endpoint.", file));
            }
        }
        // SEND lines route fields; every routed name must be declared.
        walkBody(node.children, (child) => {
            if (child.kind === "Input") {
                const send = propText(child.props, "SEND");
                if (send) {
                    for (const name of send.split(",").map((s) => s.trim()).filter(Boolean)) {
                        if (name !== "action" && !declared.some((d) => d.name === name)) {
                            diagnostics.push(err("KL3157", `An INPUT SENDs to "${name}", which permissions.forms does not declare.`, `Declare destination "${name}" in the manifest, or fix the SEND name.`, file));
                        }
                    }
                }
            }
        });
    };
    const checkDataAccess = (table, access, where, file) => {
        (access === "read" ? usedRead : usedWrite).add(table);
        if (!schemas.has(table)) {
            diagnostics.push(err("KL3157", `${where} uses table "${table}", which the manifest does not declare under "data" — untyped data access is not allowed.`, `Add a data schema for "${table}" with typed fields, and list it in permissions.data.${access}.`, file));
            return;
        }
        const allowed = access === "read" ? manifest.permissions.data.read : manifest.permissions.data.write;
        if (!allowed.includes(table)) {
            diagnostics.push(err("KL3157", `${where} ${access === "write" ? "writes to" : "reads"} table "${table}", but permissions.data.${access} does not declare it${access === "write" && manifest.permissions.data.read.includes(table) ? " (the manifest declares read-only — a component that writes anyway is exactly what this check exists to catch)" : ""}.`, `Add "${table}" to permissions.data.${access} so owners approve it, or remove the ${access} access.`, file));
        }
    };
    for (const component of components) {
        const file = declaredComponents.get(component.name)?.file ?? component.name;
        const propNames = new Set(component.props.map((p) => p.name));
        walkBody(component.body, (node) => {
            const forbidden = FORBIDDEN[node.kind];
            if (forbidden) {
                diagnostics.push(err("KL3156", `${component.name} uses ${node.kind === "Plugin" ? `plugin command ${node.name}` : node.kind}. ${forbidden}`, "Express the behaviour with declarative Kelik components, settings and declared data instead.", file));
                return;
            }
            switch (node.kind) {
                case "Use": {
                    if (!ownNames.has(node.component)) {
                        diagnostics.push(err("KL3156", `${component.name} USEs "${node.component}", which this package does not ship — extensions may only compose their own components.`, "Include the component in this package and declare it, or inline its content.", file));
                    }
                    break;
                }
                case "Form":
                    checkForm(node, file);
                    break;
                case "Bind": {
                    checkDataAccess(node.table, "read", `${component.name} BIND "${node.table}"`, file);
                    const live = node.live || propBool(node.props, "LIVE");
                    if (live && !manifest.permissions.liveData) {
                        diagnostics.push(err("KL3157", `${component.name} binds "${node.table}" LIVE (runtime refresh), but permissions.liveData is false.`, "Set \"liveData\": true in permissions so owners know content refreshes from their database, or remove LIVE.", file));
                    }
                    const schema = schemas.get(node.table);
                    if (schema) {
                        const fields = new Set(schema.fields.map((f) => f.name));
                        const texts = [];
                        walkBody(node.template, (t) => {
                            if (t.kind === "Leaf")
                                texts.push(t.text);
                            const props = t.props;
                            if (props) {
                                for (const p of props) {
                                    if (typeof p.value === "string" && ["URL", "SOURCE", "SRC", "ALT", "CAPTION", "TEXT", "LABEL", "TITLE"].includes(p.name)) {
                                        texts.push(p.value);
                                    }
                                }
                            }
                        });
                        for (const text of texts) {
                            for (const m of text.replace(/\{\{/g, "").matchAll(/\{([a-z][a-z0-9_]*)\}/g)) {
                                if (!fields.has(m[1])) {
                                    diagnostics.push(err("KL3157", `${component.name} renders {${m[1]}} from "${node.table}", but the declared schema has no such field (it has: ${[...fields].join(", ")}).`, "Add the field to the data schema, or fix the placeholder.", file));
                                }
                            }
                        }
                    }
                    break;
                }
                case "DataTable":
                    checkDataAccess(node.table, propBool(node.props, "EDITABLE") ? "write" : "read", `${component.name} DATATABLE "${node.table}"`, file);
                    break;
                case "DataForm":
                    checkDataAccess(node.table, "write", `${component.name} DATAFORM "${node.table}"`, file);
                    break;
                case "DataStats":
                    checkDataAccess(node.table, "read", `${component.name} DATASTATS "${node.table}"`, file);
                    break;
                case "Effect": {
                    if (propText(node.props, "RELAXED") !== null || node.props.some((p) => p.name === "RELAXED")) {
                        diagnostics.push(err("KL3156", `${component.name} relaxes the particle budget (RELAXED). Extensions cannot relax page budgets — only the site owner can, in their own source.`, "Remove RELAXED and keep the particle count inside permissions.effects.particles.", file));
                    }
                    if (node.effect === "PARTICLES") {
                        const count = Number.parseInt(propText(node.props, "COUNT") ?? "90", 10);
                        particles += Number.isFinite(count) ? count : 90;
                    }
                    break;
                }
                case "Link": {
                    const url = propText(node.props, "URL");
                    if (url)
                        checkHost(url, "links", `${component.name} LINK`, file);
                    break;
                }
                case "Image":
                case "Slide": {
                    const src = propText(node.props, "SOURCE") ?? propText(node.props, "SRC");
                    if (src)
                        checkHost(src, "media", `${component.name} ${node.kind.toUpperCase()}`, file);
                    break;
                }
                case "Video": {
                    const src = propText(node.props, "SOURCE");
                    if (src)
                        checkHost(src, "media", `${component.name} VIDEO`, file);
                    break;
                }
                case "Container": {
                    const bg = propText(node.props, "BACKGROUNDIMAGE");
                    if (bg)
                        checkHost(bg, "media", `${component.name} background image`, file);
                    const videoBg = propText(node.props, "VIDEOBG");
                    if (videoBg)
                        checkHost(videoBg, "media", `${component.name} video hero`, file);
                    break;
                }
                case "Consent": {
                    const privacy = propText(node.props, "PRIVACYURL");
                    if (privacy)
                        checkHost(privacy, "links", `${component.name} consent privacy link`, file);
                    break;
                }
                case "Leaf": {
                    for (const accent of node.accents ?? []) {
                        if (accent.link)
                            checkHost(accent.link, "links", `${component.name} heading link`, file);
                    }
                    break;
                }
                default:
                    break;
            }
            // {{prop}} placeholders must name declared props.
            const texts = [];
            if (node.kind === "Leaf")
                texts.push(node.text);
            const props = node.props;
            if (props) {
                for (const p of props)
                    if (typeof p.value === "string")
                        texts.push(p.value);
            }
            if (node.kind === "Use") {
                for (const p of node.values)
                    if (typeof p.value === "string")
                        texts.push(p.value);
            }
            for (const text of texts) {
                for (const m of text.matchAll(/\{\{([a-z][A-Za-z0-9_]*)\}\}/g)) {
                    if (!propNames.has(m[1])) {
                        diagnostics.push(err("KL3153", `${component.name} uses {{${m[1]}}} but declares no PROP "${m[1]}".`, `Add PROP "${m[1]}" to the component, or fix the placeholder.`, file));
                    }
                }
            }
        });
    }
    if (particles > manifest.permissions.effects.particles) {
        diagnostics.push(err("KL3157", `The components use ${particles} particles in total, but permissions.effects.particles declares ${manifest.permissions.effects.particles}.`, "Declare the real total (owners see it), or lower the COUNT values.", "permissions.effects"));
    }
    // Declared-but-unused permissions are warnings: they widen the
    // approval screen for nothing and usually mean a stale manifest.
    for (const table of manifest.permissions.data.read) {
        if (!usedRead.has(table) && !usedWrite.has(table)) {
            diagnostics.push({
                code: "KL3157",
                severity: "warning",
                message: `permissions.data.read declares "${table}" but no component reads it.`,
                fix: "Remove it — owners should only approve what the extension actually touches.",
                path: "permissions.data",
            });
        }
    }
    for (const host of manifest.permissions.externalLinks) {
        if (![...usedLinkHosts].some((h) => hostAllowed(h, [host]))) {
            diagnostics.push({
                code: "KL3157",
                severity: "warning",
                message: `permissions.externalLinks declares "${host}" but no component links there.`,
                fix: "Remove it — owners should only approve what the extension actually touches.",
                path: "permissions.externalLinks",
            });
        }
    }
    return {
        diagnostics,
        components,
        usedData: { read: [...usedRead].sort(), write: [...usedWrite].sort() },
        particles,
        usedHosts: { links: [...usedLinkHosts].sort(), media: [...usedMediaHosts].sort() },
    };
}
//# sourceMappingURL=audit.js.map