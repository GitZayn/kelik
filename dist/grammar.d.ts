/**
 * Kelik language tables — the SINGLE SOURCE OF TRUTH for the language.
 *
 * The semantic analyzer imports its property tables from here, and
 * `buildGrammarJson()` serializes the same tables into `grammar.json`,
 * the machine-readable language definition AI agents read before
 * generating Kelik source (docs/SPEC.md §13). Because both consumers
 * share these constants, the human spec, the analyzer, and the
 * agent-facing grammar cannot drift apart.
 *
 * This module imports nothing at runtime, so it can be loaded on its
 * own (e.g. to regenerate grammar.json) without the rest of the
 * compiler. Plugin registries are accepted through a structural type
 * (see PluginRegistryLike) rather than an import of plugins.ts, which
 * keeps this module dependency-free; the real PluginRegistry from
 * plugins.ts satisfies the structural type.
 */
/** Language spec version implemented by this compiler. */
export declare const SPEC_VERSION = "3.20";
/** Compiler version (semantic versioning; 3.0.0 implements spec 3.0). */
export declare const COMPILER_VERSION = "3.20.80";
/** Output targets a page may declare with HEAD TARGET (spec 2.0). */
export declare const TARGETS: string[];
/** Target used when neither --target nor HEAD TARGET is given (spec 2.0). */
export declare const DEFAULT_TARGET = "html";
export interface PropSpec {
    name: string;
    type: "string" | "boolean";
    required: boolean;
    /** Allowed values, when the property is an enumeration. */
    values?: string[];
    description?: string;
}
export interface CommandSpec {
    name: string;
    kind: "page" | "block" | "leaf" | "container" | "propBlock" | "form";
    props: PropSpec[];
    /** Commands allowed as children (for container-like commands). */
    children?: string[];
    /** Minimal valid usage example. */
    example: string;
    description?: string;
    /** Present on plugin-provided commands: the plugin that registered it. */
    plugin?: string;
}
/** Values allowed for BUTTON ACTION. */
export declare const ACTIONS: string[];
/** Values allowed for INPUT TYPE. SELECT and TEXTAREA arrived in spec 3.4. */
export declare const INPUT_TYPES: string[];
/** Values allowed for a DATA FIELD type (spec 3.3; RELATION/OWNER spec 3.8; URL/IMAGE/ENUM spec 3.10 — SELECT/TEXTAREA are form-only). */
export declare const FIELD_TYPES: string[];
/** ONDELETE behaviours for RELATION fields (spec 3.8). */
export declare const ONDELETE_MODES: string[];
/** PERMIT actors that are not role names (spec 3.8). */
export declare const PERMIT_ACTORS: string[];
/** Values allowed for DATA / DATAFORM SUBMIT (spec 3.3). */
export declare const SUBMIT_MODES: string[];
/** Values allowed for DATA REPO visibility (spec 3.3). */
export declare const REPO_VISIBILITIES: string[];
/** Values allowed for ACCOUNT LOGIN (spec 3.3). */
export declare const LOGIN_MODES: string[];
/** Properties allowed inside HEAD. */
export declare const HEAD_PROPS: PropSpec[];
/** Values allowed for BUSINESS TYPE (spec 3.5): schema.org types. */
export declare const BUSINESS_TYPES: string[];
/** Properties allowed inside BUSINESS (spec 3.5). */
export declare const BUSINESS_PROPS: PropSpec[];
/** FORM delivery properties (spec 3.5), written as leading FORM prop lines. */
export declare const FORM_PROPS: PropSpec[];
/** Properties allowed inside STYLE and STYLE element rules. All optional strings. */
export declare const STYLE_PROPS: PropSpec[];
/** Transform/placement/reveal-timing style props, also accepted directly on IMAGE/SLIDE/LINK/BUTTON/INPUT/VIDEO blocks. */
export declare const EFFECT_STYLE_PROPS: PropSpec[];
/** Values allowed for CURSOR. */
export declare const CURSORS: string[];
/** Values allowed for PLACEMENT (CSS position; POSITION is IMAGE object-position). */
export declare const PLACEMENTS: string[];
/** QUERY loop sort keys and orders. */
export declare const QUERY_SORTS: string[];
export declare const QUERY_ORDERS: string[];
/** Placeholder fields of QUERY "posts" when no DATA "posts" table is declared. */
export declare const QUERY_POST_FIELDS: string[];
/** Placeholder fields of QUERY "products" when no DATA "products" table is declared. */
export declare const QUERY_PRODUCT_FIELDS: string[];
/**
 * Built-in QUERY sources beyond posts/products: snapshot rows the
 * build supplies through compile option `liveSnapshots` keyed by
 * source name (the same channel QUERY "posts" uses). "post" is the
 * single current post (one row, same fields as "posts"); the rest
 * feed the COMMENTS / PAGELIST / ARCHIVES / CATEGORIES / TAGCLOUD /
 * LATESTCOMMENTS / RSS blocks. A declared DATA table of the same
 * name wins over the built-in field list, exactly as for posts.
 */
export declare const QUERY_BUILTIN_FIELDS: Readonly<Record<string, string[]>>;
/** Built-in QUERY source names (no DATA declaration needed). */
export declare const QUERY_BUILTIN_SOURCES: string[];
/**
 * TRANSITION value check shared shape with semantic validation:
 * comma parts of [property] duration [easing] [delay], durations
 * in ms/s, easings named or cubic-bezier()/steps(). Anything else
 * (url(), javascript:, unknown tokens) is dropped here and
 * reported by semantic analysis (KL3010/KL3019).
 */
export declare function isValidTransition(value: string): boolean;
/** Values allowed for ALIGNSELF (CSS align-self). */
export declare const ALIGN_SELF_VALUES: string[];
/** Values allowed for FLIP (negative-scale mirror). */
export declare const FLIP_VALUES: string[];
/**
 * MASK value check: "none" or one linear/radial gradient whose
 * stops are plain colours with optional positions. url() and any
 * other function are refused, so a mask can never fetch a resource.
 */
export declare function isValidMask(value: string): boolean;
/**
 * CLIPPATH value check: "none" or inset/circle/ellipse/polygon
 * with length/percentage coordinates only (inset may carry a
 * `round` radius). No url(), no other functions.
 */
export declare function isValidClipPath(value: string): boolean;
/** aria-* attributes ATTR may set (aria-label stays the ARIA prop). */
export declare const CUSTOM_ARIA_ATTRS: readonly string[];
/**
 * ATTR name check: an allowlisted aria-* attribute, or a data-*
 * hook (lowercase slug) outside the reserved runtime names
 * (data-kelik-* is always reserved).
 */
export declare function isValidCustomAttrName(name: string): boolean;
/**
 * ATTR value check: plain text up to 200 characters (escaped on
 * output); boolean aria attributes take "true"/"false" only and
 * aria-current takes its enumerated tokens.
 */
export declare function isValidCustomAttrValue(name: string, value: string): boolean;
/** Commands that may appear as body content (inside BODY, containers and FORM). */
export declare const BODY_COMMANDS: string[];
/** Values allowed for BUTTON VARIANT. */
export declare const BUTTON_VARIANTS: string[];
/** Values allowed for the SHADOW style preset (spec 3.0). */
export declare const SHADOW_PRESETS: string[];
/** Values allowed for the TRANSFORM style property (spec 3.0). */
export declare const TEXT_TRANSFORMS: string[];
/** Values allowed for IMAGE POSITION (spec 3.0 cover-crop anchor). */
export declare const IMAGE_POSITIONS: string[];
/** Heading style override props accepted in block form (spec 3.7). */
export declare const HEADING_PROPS: PropSpec[];
/** Every built-in command, in document order. */
export declare const COMMANDS: CommandSpec[];
/** Diagnostic code table (docs/SPEC.md §8), mirrored into grammar.json. */
export declare const ERROR_CODES: {
    code: string;
    meaning: string;
}[];
/** Structural view of a plugin command (see plugins.ts PluginCommand). */
export interface PluginCommandLike {
    name: string;
    kind?: string;
    props?: PropSpec[];
    children?: string[];
    example?: string;
    description?: string;
    /** Name of the plugin that registered the command, when known. */
    plugin?: string;
}
/**
 * Structural view of the plugin registry. The real PluginRegistry
 * (plugins.ts) satisfies this shape; grammar.ts stays import-free.
 */
export interface PluginRegistryLike {
    list?: () => readonly PluginCommandLike[];
    get?: (name: string) => PluginCommandLike | undefined;
    /** Plugins passed to createRegistry; used to name each command's plugin. */
    plugins?: readonly {
        name: string;
        commands: readonly {
            name: string;
        }[];
    }[];
}
/** Look up a plugin command by full (`plugin:NAME`) or bare (`NAME`) name. */
export declare function findPluginCommand(registry: PluginRegistryLike | undefined, name: string): PluginCommandLike | undefined;
/** The canonical `plugin:NAME` form of a plugin command name. */
export declare function pluginCommandName(name: string): string;
export interface GrammarJson {
    specVersion: string;
    /** Compiler release that emits this grammar (semver). */
    compilerVersion: string;
    language: string;
    commands: CommandSpec[];
    styleProps: PropSpec[];
    headProps: PropSpec[];
    actions: string[];
    inputTypes: string[];
    fieldTypes: string[];
    submitModes: string[];
    repoVisibilities: string[];
    loginModes: string[];
    buttonVariants: string[];
    shadowPresets: string[];
    textTransforms: string[];
    imagePositions: string[];
    cursors: string[];
    placements: string[];
    querySorts: string[];
    queryOrders: string[];
    queryPostFields: string[];
    queryBuiltinFields: Record<string, string[]>;
    queryProductFields: string[];
    businessTypes: string[];
    formProps: PropSpec[];
    businessProps: PropSpec[];
    targets: string[];
    /** Target used when neither --target nor HEAD TARGET is given. */
    defaultTarget: string;
    errorCodes: {
        code: string;
        meaning: string;
    }[];
}
/**
 * Build the machine-readable language definition. When a plugin
 * registry is given, plugin commands are merged in with namespaced
 * `plugin:NAME` names and a `plugin` field naming their plugin.
 */
export declare function buildGrammarJson(registry?: PluginRegistryLike): GrammarJson;
/** The built-in grammar (no plugins), ready to serialize as grammar.json. */
export declare const GRAMMAR: GrammarJson;
/** Look up a built-in command spec by name (uppercase). */
export declare function commandByName(name: string): CommandSpec | undefined;
/** Property names allowed on a command. */
export declare function propNamesOf(command: CommandSpec): string[];
/** Required property names of a command. */
export declare function requiredPropNamesOf(command: CommandSpec): string[];
