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
export type HookKind = "action" | "filter";
export interface HookPoint {
    name: string;
    kind: HookKind;
    description: string;
    /** What handlers receive / must return, in plain English. */
    contract: string;
}
export declare const HOOK_POINTS: HookPoint[];
export type ActionHandler = (payload: Record<string, unknown>) => void | Promise<void>;
export type FilterHandler<T = unknown> = (value: T, context: Record<string, unknown>) => T | void | Promise<T | void>;
export interface HookRegistration {
    hook: string;
    kind: HookKind;
    extensionId: string;
    handlerId: string;
    priority: number;
    once: boolean;
}
export interface HookRunError {
    hook: string;
    extensionId: string;
    handlerId: string;
    message: string;
}
export interface ActionResult {
    hook: string;
    handlersRun: number;
    errors: HookRunError[];
}
export interface FilterResult<T> {
    value: T;
    handlersRun: number;
    errors: HookRunError[];
}
export declare class HookRegistry {
    private handlers;
    private seq;
    private counts;
    private stack;
    private register;
    addAction(hook: string, extensionId: string, handlerId: string, handler: ActionHandler, options?: {
        priority?: number;
        once?: boolean;
    }): HookRegistration;
    addFilter<T>(hook: string, extensionId: string, handlerId: string, handler: FilterHandler<T>, options?: {
        priority?: number;
        once?: boolean;
    }): HookRegistration;
    removeHandler(hook: string, extensionId: string, handlerId: string): boolean;
    /** Uninstall/deactivate: drop every handler an extension owns. */
    removeExtensionHooks(extensionId: string): number;
    hasHandlers(hook: string, extensionId?: string): boolean;
    listRegistrations(extensionId?: string): HookRegistration[];
    /** How many times an action hook has fired in this registry. */
    didAction(hook: string): number;
    /** Innermost hook currently running (for re-entrancy checks). */
    currentHook(): string | null;
    private sorted;
    private takeDue;
    /**
     * Fire an action hook. Handlers run in priority order
     * (registration order within a priority). A throwing handler
     * is recorded and the rest still run, unless failFast.
     */
    doAction(hook: string, payload?: Record<string, unknown>, options?: {
        failFast?: boolean;
    }): Promise<ActionResult>;
    /**
     * Run a value through a filter chain. A handler returning
     * undefined keeps the previous value; a throwing handler is
     * recorded and the previous value flows on unchanged — a
     * broken extension can never blank a post, page or response.
     */
    applyFilters<T>(hook: string, value: T, context?: Record<string, unknown>): Promise<FilterResult<T>>;
}
