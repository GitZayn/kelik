/**
 * Kelik Studio — Head & Footer store layer (spec 3.20.4):
 * site-wide (layout HEAD) and per-page saves behind the build
 * gate. Pure source transforms live in head-footer-pure.ts so
 * the hosted Studio shares them.
 */
import { EditorError } from "../editor/edits.js";
import { buildSite } from "../editor/publish.js";
import { dedupePlainReasons } from "../editor/plain.js";
import { getMenus } from "./menus.js";
import { HEAD_FOOTER_EMPTY, applyHeadFooterToSource, headFooterFromSource, validateHeadFooterData, } from "./head-footer-pure.js";
import { applyHeaderFooterDesign, assignLayoutToPage, headerFooterSlug, layoutFromDesign, layoutNameFromSource, pageLayoutAssignment, validateHeaderFooterDesign, } from "./header-footer-builder.js";
export { HEAD_FOOTER_EMPTY, applyHeadFooterToSource, headFooterFromSource, headFooterLines, validateHeadFooterData, } from "./head-footer-pure.js";
function layoutFile(store) {
    const layouts = Object.values(store.project().layouts);
    if (layouts.length > 0)
        return layouts[0];
    const fallback = (store.files().list?.("layouts") ?? []).find((f) => f.endsWith(".kelik"));
    return fallback ?? null;
}
export function getHeadFooter(store) {
    const siteFile = layoutFile(store);
    const siteSource = siteFile ? store.files().read(siteFile) : null;
    return {
        site: siteSource ? headFooterFromSource(siteSource) : { ...HEAD_FOOTER_EMPTY },
        siteFile,
        pages: getMenus(store).map((m) => {
            const source = store.files().read(m.file);
            return { file: m.file, label: m.label, data: source ? headFooterFromSource(source) : { ...HEAD_FOOTER_EMPTY } };
        }),
    };
}
/**
 * Save head/footer entries for a scope behind the build gate.
 * Site scope writes the layout (or every page when there is no
 * layout); page scope writes that page only. A refused build
 * restores every touched file.
 */
export async function applyHeadFooter(store, scope, data) {
    const problems = validateHeadFooterData(data);
    if (problems.length > 0) {
        throw new EditorError("KE-HEADFOOTER", `Those entries were refused: ${problems.join(" ")} Nothing was saved.`);
    }
    let targets;
    if (scope.scope === "page") {
        if (!scope.file)
            throw new EditorError("KE-HEADFOOTER", "Choose a page first.");
        targets = [scope.file];
    }
    else {
        const site = layoutFile(store);
        targets = site ? [site] : getMenus(store).map((m) => m.file);
    }
    const originals = new Map();
    for (const file of targets) {
        const source = store.files().read(file);
        if (source === null)
            throw new EditorError("KE-HEADFOOTER", `Could not read ${file}.`);
        originals.set(file, source);
    }
    for (const file of targets) {
        await store.writeSource(file, applyHeadFooterToSource(originals.get(file), data));
    }
    const result = buildSite(store.project(), store.files());
    if (!result.ok) {
        for (const [file, source] of originals)
            await store.writeSource(file, source);
        const reasons = dedupePlainReasons(result.problems);
        throw new EditorError("KE-HEADFOOTER", `That change was refused by the safety check: ${reasons.join(" ") || "the site did not pass its proof check."} Your head and footer are unchanged.`);
    }
    return getHeadFooter(store);
}
/**
 * Save the owner's custom header/footer design (Header Builder +
 * Footer Builder) into the shared layout behind the build gate.
 * Creates layouts/main.kelik when the site has no layout yet, so
 * the design appears on every page. A refused build restores the
 * previous layout.
 */
export async function applyHeaderFooterDesignToStore(store, design) {
    const problems = validateHeaderFooterDesign(design);
    if (problems.length > 0) {
        throw new EditorError("KE-HEADFOOTER", `That design was refused: ${problems.join(" ")} Nothing was saved.`);
    }
    const file = layoutFile(store) ?? "layouts/main.kelik";
    const original = store.files().read(file);
    const siteName = store.project().name || "Your site";
    const next = original
        ? applyHeaderFooterDesign(original, design)
        : layoutFromDesign(design, siteName);
    await store.writeSource(file, next);
    const result = buildSite(store.project(), store.files());
    if (!result.ok) {
        if (original !== null)
            await store.writeSource(file, original);
        const reasons = dedupePlainReasons(result.problems);
        throw new EditorError("KE-HEADFOOTER", `That design was refused by the safety check: ${reasons.join(" ") || "the site did not pass its proof check."} Your header and footer are unchanged.`);
    }
    return { file };
}
/** Every named header/footer design (layout) + per-page assignment. */
export function getHeaderFooterLibrary(store) {
    const files = (store.files().list?.("layouts") ?? []).filter((f) => f.endsWith(".kelik"));
    const names = new Map();
    for (const [name, file] of Object.entries(store.project().layouts))
        names.set(name, file);
    for (const file of files) {
        const source = store.files().read(file);
        const name = (source && layoutNameFromSource(source)) ||
            file.replace(/^layouts\//, "").replace(/\.kelik$/, "");
        if (!names.has(name))
            names.set(name, file);
    }
    if (!names.has("main"))
        names.set("main", "layouts/main.kelik");
    return {
        designs: [...names.entries()]
            .map(([name, file]) => ({ name, file, isDefault: name === "main" }))
            .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name)),
        pages: getMenus(store).map((m) => {
            const source = store.files().read(m.file);
            return { file: m.file, label: m.label, layout: source ? pageLayoutAssignment(source) : null };
        }),
    };
}
/** Save a design under a library name (default "main"). */
export async function applyNamedHeaderFooterDesignToStore(store, design, name) {
    const slug = headerFooterSlug(name);
    if (slug === "main") {
        const saved = await applyHeaderFooterDesignToStore(store, design);
        return { ...saved, name: slug };
    }
    const problems = validateHeaderFooterDesign(design);
    if (problems.length > 0) {
        throw new EditorError("KE-HEADFOOTER", `That design was refused: ${problems.join(" ")} Nothing was saved.`);
    }
    const file = `layouts/${slug}.kelik`;
    const original = store.files().read(file);
    const siteName = store.project().name || "Your site";
    const next = original
        ? applyHeaderFooterDesign(original, design)
        : layoutFromDesign(design, siteName, slug);
    await store.writeSource(file, next);
    const result = buildSite(store.project(), store.files());
    if (!result.ok) {
        if (original !== null)
            await store.writeSource(file, original);
        const reasons = dedupePlainReasons(result.problems);
        throw new EditorError("KE-HEADFOOTER", `That design was refused by the safety check: ${reasons.join(" ") || "the site did not pass its proof check."} Nothing was saved.`);
    }
    return { file, name: slug };
}
/** Assign one page to a named design (null/main = default). */
export async function assignHeaderFooterToPage(store, file, layoutName) {
    const source = store.files().read(file);
    if (source === null)
        throw new EditorError("KE-HEADFOOTER", `Could not read ${file}.`);
    const next = assignLayoutToPage(source, layoutName);
    await store.writeSource(file, next);
    const result = buildSite(store.project(), store.files());
    if (!result.ok) {
        await store.writeSource(file, source);
        const reasons = dedupePlainReasons(result.problems);
        throw new EditorError("KE-HEADFOOTER", `That assignment was refused by the safety check: ${reasons.join(" ") || "the site did not pass its proof check."} The page is unchanged.`);
    }
    return getHeaderFooterLibrary(store);
}
//# sourceMappingURL=head-footer.js.map