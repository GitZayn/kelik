/**
 * Kelik Studio — extension hooks depth (parity). Pure and
 * browser-safe; no eval, no dynamic code loading.
 *
 * extensions.ts/plugins.ts install extension packages behind
 * the safety gate. This is the runtime contract those
 * extensions program against: named action hooks (do something
 * at a point in the lifecycle) and filter hooks (transform a
 * value), with priorities, extension-scoped registration (so
 * uninstall removes exactly that extension's handlers), and
 * error isolation — a throwing handler is reported and skipped,
 * it never breaks publishing or corrupts the filtered value.
 *
 * The catalogue below is the supported hook surface. Unknown
 * hook names are refused at registration so a typo fails loud
 * in development instead of silently never firing.
 */
export const HOOK_POINTS = [
    { name: "site.beforePublish", kind: "action", description: "Just before a publish starts.", contract: "Receives { siteTitle, pageCount }. Throwing reports an error but does not stop the publish." },
    { name: "site.afterPublish", kind: "action", description: "After a publish succeeds.", contract: "Receives { siteTitle, pageCount, publishedAt }." },
    { name: "post.beforeSave", kind: "filter", description: "Transform a post before it is saved.", contract: "Receives the post object, returns the post to save. Returning nothing keeps the previous value." },
    { name: "post.afterSave", kind: "action", description: "After a post is saved.", contract: "Receives { slug, status }." },
    { name: "media.afterUpload", kind: "action", description: "After a media upload is registered.", contract: "Receives { path, kind, bytes }." },
    { name: "media.altText", kind: "filter", description: "Suggest or adjust alt text for an attachment.", contract: "Receives the alt string plus { path }, returns the alt text." },
    { name: "form.submission", kind: "action", description: "A form submission was accepted.", contract: "Receives { formTitle, fields } with card-like fields already refused upstream." },
    { name: "form.spamScore", kind: "filter", description: "Adjust a submission's spam score.", contract: "Receives the numeric score plus { formTitle }, returns the new score." },
    { name: "booking.created", kind: "action", description: "A booking was created.", contract: "Receives { reference, serviceName, date, start }." },
    { name: "booking.beforeConfirm", kind: "filter", description: "Transform a booking before confirmation.", contract: "Receives the booking object, returns the booking to confirm." },
    { name: "template.beforeRender", kind: "filter", description: "Adjust generated page source before the build.", contract: "Receives the Kelik source plus { path, kind }, returns the source." },
    { name: "seo.meta", kind: "filter", description: "Adjust a page's SEO title/description.", contract: "Receives { title, description, path }, returns the same shape." },
    { name: "contentApi.response", kind: "filter", description: "Adjust a content-API response body before serving.", contract: "Receives the body plus { method, path, status }, returns the body. Drafts are already excluded for read keys." },
    { name: "comments.beforeModerate", kind: "filter", description: "Suggest a moderation decision for a comment.", contract: "Receives { decision, body, author }, returns the same shape." },
    { name: "extension.activated", kind: "action", description: "An extension was activated.", contract: "Receives { extensionId }." },
    { name: "extension.deactivated", kind: "action", description: "An extension was deactivated; its hooks are removed after this fires.", contract: "Receives { extensionId }." },
];
const HOOK_BY_NAME = new Map(HOOK_POINTS.map((h) => [h.name, h]));
const ID_RE = /^[a-z0-9][a-z0-9._-]{0,80}$/i;
export class HookRegistry {
    handlers = [];
    seq = 0;
    counts = new Map();
    stack = [];
    register(kind, hook, extensionId, handlerId, priority, once, fn) {
        const point = HOOK_BY_NAME.get(hook);
        if (!point)
            throw new Error(`"${hook}" is not a Kelik hook point. Known hooks: ${HOOK_POINTS.map((h) => h.name).join(", ")}.`);
        if (point.kind !== kind)
            throw new Error(`"${hook}" is a ${point.kind} hook, not an ${kind} hook. ${point.contract}`);
        if (!ID_RE.test(extensionId))
            throw new Error("Give the extension id that owns this handler.");
        if (!ID_RE.test(handlerId))
            throw new Error("Give this handler an id so it can be removed later.");
        if (!Number.isFinite(priority))
            throw new Error("Hook priority must be a number (lower runs first).");
        if (this.handlers.some((h) => h.hook === hook && h.extensionId === extensionId && h.handlerId === handlerId))
            throw new Error(`"${extensionId}" already has a handler "${handlerId}" on ${hook}. Remove it first or use a different id.`);
        const stored = {
            hook, kind, extensionId, handlerId, priority, once,
            seq: (this.seq += 1),
            ...(kind === "action" ? { action: fn } : { filter: fn }),
        };
        this.handlers.push(stored);
        const { seq: _seq, action: _a, filter: _f, ...registration } = stored;
        return registration;
    }
    addAction(hook, extensionId, handlerId, handler, options = {}) {
        return this.register("action", hook, extensionId, handlerId, options.priority ?? 10, options.once ?? false, handler);
    }
    addFilter(hook, extensionId, handlerId, handler, options = {}) {
        return this.register("filter", hook, extensionId, handlerId, options.priority ?? 10, options.once ?? false, handler);
    }
    removeHandler(hook, extensionId, handlerId) {
        const before = this.handlers.length;
        this.handlers = this.handlers.filter((h) => !(h.hook === hook && h.extensionId === extensionId && h.handlerId === handlerId));
        return this.handlers.length !== before;
    }
    /** Uninstall/deactivate: drop every handler an extension owns. */
    removeExtensionHooks(extensionId) {
        const before = this.handlers.length;
        this.handlers = this.handlers.filter((h) => h.extensionId !== extensionId);
        return before - this.handlers.length;
    }
    hasHandlers(hook, extensionId) {
        return this.handlers.some((h) => h.hook === hook && (extensionId === undefined || h.extensionId === extensionId));
    }
    listRegistrations(extensionId) {
        return this.sorted(this.handlers)
            .filter((h) => extensionId === undefined || h.extensionId === extensionId)
            .map(({ seq: _s, action: _a, filter: _f, ...rest }) => rest);
    }
    /** How many times an action hook has fired in this registry. */
    didAction(hook) {
        return this.counts.get(hook) ?? 0;
    }
    /** Innermost hook currently running (for re-entrancy checks). */
    currentHook() {
        return this.stack[this.stack.length - 1] ?? null;
    }
    sorted(handlers) {
        return [...handlers].sort((a, b) => a.priority - b.priority || a.seq - b.seq);
    }
    takeDue(hook, kind) {
        const due = this.sorted(this.handlers.filter((h) => h.hook === hook && h.kind === kind));
        const onceIds = new Set(due.filter((h) => h.once));
        if (onceIds.size > 0)
            this.handlers = this.handlers.filter((h) => !onceIds.has(h));
        return due;
    }
    /**
     * Fire an action hook. Handlers run in priority order
     * (registration order within a priority). A throwing handler
     * is recorded and the rest still run, unless failFast.
     */
    async doAction(hook, payload = {}, options = {}) {
        const point = HOOK_BY_NAME.get(hook);
        if (!point)
            throw new Error(`"${hook}" is not a Kelik hook point.`);
        if (point.kind !== "action")
            throw new Error(`"${hook}" is a filter hook — use applyFilters.`);
        this.counts.set(hook, this.didAction(hook) + 1);
        const errors = [];
        let run = 0;
        this.stack.push(hook);
        try {
            for (const handler of this.takeDue(hook, "action")) {
                run += 1;
                try {
                    await handler.action?.(payload);
                }
                catch (err) {
                    errors.push({
                        hook, extensionId: handler.extensionId, handlerId: handler.handlerId,
                        message: err instanceof Error ? err.message : String(err),
                    });
                    if (options.failFast)
                        break;
                }
            }
        }
        finally {
            this.stack.pop();
        }
        return { hook, handlersRun: run, errors };
    }
    /**
     * Run a value through a filter chain. A handler returning
     * undefined keeps the previous value; a throwing handler is
     * recorded and the previous value flows on unchanged — a
     * broken extension can never blank a post, page or response.
     */
    async applyFilters(hook, value, context = {}) {
        const point = HOOK_BY_NAME.get(hook);
        if (!point)
            throw new Error(`"${hook}" is not a Kelik hook point.`);
        if (point.kind !== "filter")
            throw new Error(`"${hook}" is an action hook — use doAction.`);
        const errors = [];
        let run = 0;
        let current = value;
        this.stack.push(hook);
        try {
            for (const handler of this.takeDue(hook, "filter")) {
                run += 1;
                try {
                    const next = await handler.filter?.(current, context);
                    if (next !== undefined)
                        current = next;
                }
                catch (err) {
                    errors.push({
                        hook, extensionId: handler.extensionId, handlerId: handler.handlerId,
                        message: err instanceof Error ? err.message : String(err),
                    });
                }
            }
        }
        finally {
            this.stack.pop();
        }
        return { value: current, handlersRun: run, errors };
    }
}
//# sourceMappingURL=extension-hooks.js.map