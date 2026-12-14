/**
 * Kelik Abstract Syntax Tree.
 *
 * Every node carries a SourceSpan so later phases (semantic analysis,
 * code generation, editor tooling) can point back at the original source.
 */
import type { SourceSpan } from "./diagnostics.js";
export type { SourceSpan };
/** A `KEY "value"` or `KEY TRUE` property line. */
export interface Prop {
    name: string;
    value: string | boolean;
    /**
     * First string argument of a two-string prop line (spec 3.10):
     * `DESTINATION "crm" "https://…"` stores the destination name
     * here and the endpoint URL in `value`. Absent on ordinary props.
     */
    arg?: string;
    /**
     * Second string argument of a three-string prop line
     * (spec 3.20.4): `LINK "alternate" "https://…" "application/rss+xml"`
     * stores rel in `arg`, href in `value`, MIME type here.
     */
    arg2?: string;
    /**
     * Budget relaxation reason (spec 3.10): set when a BUDGET or
     * REQUESTS line carries `RELAXED "reason"`. The empty string
     * means RELAXED was written without a reason (KL3088); absent
     * means the budget is enforced normally.
     */
    relaxed?: string;
    /**
     * Design-token reference (spec 3.5): set when the value was
     * written `TOKEN "brand"`. The compiler resolves `value` from
     * the project tokens before semantic analysis; the token name
     * stays here so the printer round-trips the reference.
     */
    token?: string;
    span: SourceSpan;
    /**
     * Span of the value token alone (for a string value, the string
     * literal including its quotes). Click-to-Edit (spec 2.1) uses
     * this to map a LINK/BUTTON `TEXT` prop back to its literal.
     */
    valueSpan?: SourceSpan;
}
export interface HeadNode {
    kind: "Head";
    props: Prop[];
    span: SourceSpan;
}
export interface StyleRuleNode {
    kind: "StyleRule";
    /** Element selector, e.g. "BUTTON". */
    selector: string;
    props: Prop[];
    span: SourceSpan;
}
export interface StyleNode {
    kind: "Style";
    /** Global (body) properties. */
    props: Prop[];
    rules: StyleRuleNode[];
    span: SourceSpan;
}
/** One variant block inside a CLASS (spec 3.4): state or breakpoint overrides. */
export interface ClassVariantNode {
    props: Prop[];
    span: SourceSpan;
}
/**
 * A reusable style class (spec 3.4):
 *   CLASS "card"
 *       PADDING "20px"
 *       HOVER
 *           SHADOW "0 12px 32px rgba(0,0,0,0.18)"
 *           LIFT "2px"
 *       END
 *       MOBILE
 *           PADDING "14px"
 *       END
 *   END
 * Applied with CLASS "card featured" on an element. Cascade:
 * EXTENDS base, then classes in listed order, then the element's
 * own props (element props win). Variants override on hover /
 * active / focus and at mobile (≤760px) / tablet (761–1024px)
 * widths, identically on both targets.
 */
export interface ClassDefNode {
    kind: "Class";
    name: string;
    /** EXTENDS "base" composition target, when declared. */
    extends?: string;
    props: Prop[];
    variants: Partial<Record<"hover" | "active" | "focus" | "mobile" | "tablet", ClassVariantNode>>;
    span: SourceSpan;
    nameSpan: SourceSpan;
}
/** Page/project class library (spec 3.4): the STYLES block. */
export interface StylesNode {
    kind: "Styles";
    classes: ClassDefNode[];
    span: SourceSpan;
}
export type LeafTag = "H1" | "H2" | "H3" | "P" | "TEXT" | "ITEM" | "CODE" | "CELL";
/** One coloured segment of a heading (spec 3.1 ACCENT). */
export interface AccentSegment {
    /** Exact substring of the leaf text to colour. */
    text: string;
    /** Colour for that substring, e.g. "#1B5FD9". */
    color: string;
    /** Optional font weight for the substring (spec 3.4), e.g. "700". */
    weight?: string;
    /** Optional link target for the substring (spec 3.4): renders as an inline link. */
    link?: string;
    span: SourceSpan;
}
export interface LeafNode {
    kind: "Leaf";
    tag: LeafTag;
    text: string;
    /**
     * Heading accent segments (spec 3.1): substrings of `text` drawn
     * in another colour. Present only on H1/H2/H3 written in block
     * form with ACCENT lines. The plain `text` (mirror, proof,
     * accessibility) never includes the accent markup.
     */
    accents?: AccentSegment[];
    /**
     * Heading style overrides (spec 3.7): SIZE / WEIGHT / COLOR /
     * ALIGN / MARGINTOP / MARGINBOTTOM / CLASS lines inside a
     * block-form H1/H2/H3. Lets an author keep the accessible
     * heading level while pinning the visual size (e.g. an H2 that
     * must render at H3 size for pixel parity).
     */
    props?: Prop[];
    /** CODE block-form window title (spec 3.1), e.g. "page.kelik". */
    codeTitle?: string;
    /** CODE block-form syntax highlighting opt-in (spec 3.1). */
    highlight?: boolean;
    span: SourceSpan;
    /**
     * Span of the leaf's string literal (including quotes), for
     * Click-to-Edit source mapping (spec 2.1). Absent when the
     * string was missing (KL2004 recovery).
     */
    textSpan?: SourceSpan;
    /** Builder block construct this leaf normalised from, if any. */
    origin?: BlockOrigin;
}
export type ContainerTag = "HEADER" | "NAV" | "MAIN" | "SECTION" | "FOOTER" | "DIV" | "LIST" | "TABLE" | "SIDEBAR" | "ROW" | "COLUMNS" | "CAROUSEL" | "CALLBAR";
export interface ContainerNode {
    kind: "Container";
    tag: ContainerTag;
    /**
     * Instance style props (spec 3.0): leading STYLE prop lines inside
     * the container (`BACKGROUND "#fff"` before the first child) that
     * style this one instance, overriding the element's STYLE rule.
     */
    props: Prop[];
    children: BodyNode[];
    span: SourceSpan;
    /** Builder block construct this container normalised from, if any. */
    origin?: BlockOrigin;
}
export type PropBlockKind = "Image" | "Link" | "Button" | "Input" | "Video" | "Slide" | "Audio";
/**
 * Origin marker for Builder block constructs that normalise onto an
 * existing node shape at parse time (the QUERY → BIND pattern):
 * POSTTITLE becomes a one-row Bind, CALENDAR a TABLE container,
 * TEMPLATEPART an Include, EXTENSION a Use, and so on. The marker
 * keeps the authored command, its quoted argument and its prop
 * lines so semantic analysis can validate them (KL3178), the
 * formatter can keep the authored END label, and expansion can
 * render an honest placeholder when a part/component is missing.
 * Code generation renders the normalised node and ignores origin.
 */
export interface BlockOrigin {
    command: string;
    arg?: string | null;
    props: Prop[];
}
export interface PropBlockNode {
    kind: PropBlockKind;
    props: Prop[];
    /** Inline text form, e.g. BUTTON "Learn More". Null when the block form is used. */
    text: string | null;
    span: SourceSpan;
    /**
     * Span of the inline text's string literal (including quotes),
     * for Click-to-Edit source mapping (spec 2.1). Block-form text
     * lives on the `TEXT` prop's `valueSpan` instead.
     */
    textSpan?: SourceSpan;
    /** Builder block construct this block normalised from, if any. */
    origin?: BlockOrigin;
}
export interface FormNode {
    kind: "Form";
    title: string | null;
    /** Instance style props (spec 3.4: COLUMNS/GAP for the field grid). */
    props?: Prop[];
    children: BodyNode[];
    span: SourceSpan;
    /** Builder block construct this form normalised from, if any. */
    origin?: BlockOrigin;
}
/** ACCOUNT block (spec 3.3): page-level login declaration for Kelik Data. */
export interface AccountNode {
    kind: "Account";
    props: Prop[];
    span: SourceSpan;
}
/** One FIELD line of a DATA table (spec 3.3). */
export interface DataFieldNode {
    /** Field name as written (semantic analysis validates the slug). */
    name: string;
    /** Field type as written, uppercase (TEXT/EMAIL/PASSWORD/NUMBER/TEL/DATE/MONEY/BOOL/CHOICE/RELATION/OWNER). */
    type: string;
    /** PRIVATE: values are AES-GCM-encrypted client-side before storage. */
    private: boolean;
    /** REQUIRED: the generated form requires a value. */
    required: boolean;
    /**
     * ENCRYPTED (spec 3.7, Supabase backend): PRIVATE plus client-side
     * AES-GCM on top of row-level security, so the database itself
     * only ever holds ciphertext. Implies `private`.
     */
    encrypted?: boolean;
    /** CHOICE options from `FIELD "size" CHOICE "S,M,L"` (spec 3.7). */
    choices?: string[];
    /**
     * RELATION target table (spec 3.8): `FIELD "customer_id" RELATION
     * "customers"` — a foreign key to that DATA table's id. On
     * Supabase this is a real FK constraint; on GitHub it is a stored
     * record id resolved client-side (no FK enforcement — see SPEC).
     */
    relation?: string;
    /** ONDELETE behaviour for a RELATION field (spec 3.8). Default RESTRICT. */
    onDelete?: string;
    /**
     * OWNER (spec 3.8): the field holds the signed-in user's id
     * (auth.uid()). Generated RLS lets each user see/edit only their
     * own rows unless PERMIT says otherwise. Supabase backend only.
     */
    owner?: boolean;
    /**
     * PERUSER (spec 3.8): with ENCRYPTED, derive the AES-GCM key per
     * signed-in user (salt includes the user id) instead of one
     * shared password key. Requires an OWNER field on the table.
     */
    perUser?: boolean;
    span: SourceSpan;
    /** Span of the name string literal (for diagnostics/fixes). */
    nameSpan?: SourceSpan;
}
/** DATA block (spec 3.3): a GitHub-backed table declaration. */
export interface DataNode {
    kind: "Data";
    /** Table name from `DATA "orders"`. */
    name: string;
    /**
     * Storage backend (spec 3.7): "github" (default, spec 3.3) or
     * "supabase". The DATA language is identical; the author switches
     * one word: `DATA "orders" GITHUB "owner/repo"` vs
     * `DATA "orders" SUPABASE "https://ref.supabase.co"`.
     * Spec 3.8 adds "mysql" / "postgres": the table lives in the
     * owner's own MySQL/PostgreSQL database behind a generated
     * serverless API (`kelik db create --backend mysql|postgres`);
     * browsers never speak wire protocols and DB credentials live
     * only in the API's environment.
     */
    backend: "github" | "supabase" | "mysql" | "postgres" | "local";
    /** Generated-API base URL for mysql/postgres backends (spec 3.8), null when absent. */
    apiUrl: string | null;
    /** Span of the API URL string literal, when present. */
    apiSpan?: SourceSpan;
    /** Repository from the inline GITHUB or a GITHUB prop line (null when absent). */
    repo: string | null;
    /** Span of the repo string literal, when present. */
    repoSpan?: SourceSpan;
    /** Supabase project URL from the inline SUPABASE or a SUPABASE prop line. */
    supabaseUrl: string | null;
    /** Span of the Supabase URL string literal, when present. */
    supabaseSpan?: SourceSpan;
    /** REPO / SUBMIT prop lines (GITHUB prop lines are folded into `repo`). */
    props: Prop[];
    fields: DataFieldNode[];
    /**
     * Compile-time seed records (spec 3.10): `RECORD` blocks whose
     * values are type-checked against `fields` at compile time and
     * written as the table's initial records by `kelik db create`.
     * Record values are never embedded in the compiled page —
     * except as the build-time snapshot of a live binding
     * (spec 3.12), where the snapshot is public content by design.
     */
    records: DataRecordNode[];
    /**
     * Content-live collection (spec 3.12): `DATA "prices" LIVE`
     * marks the table as live-bound content — BIND views refresh
     * from the backend at runtime while the page shell stays
     * static. Distinct from DATATABLE LIVE TRUE (spec 3.7
     * realtime table updates).
     */
    live?: boolean;
    span: SourceSpan;
}
/** One `"field" "value"` line inside a RECORD block (spec 3.10). */
export interface DataRecordValueNode {
    /** Field name as written (semantic analysis checks it is declared). */
    name: string;
    /** The literal value: a quoted string or a TRUE/FALSE boolean. */
    value: string | boolean;
    span: SourceSpan;
    /** Span of the field-name string literal (for diagnostics/fixes). */
    nameSpan: SourceSpan;
    /** Span of the value token (for diagnostics/fixes). */
    valueSpan: SourceSpan;
}
/** A RECORD block inside DATA (spec 3.10): one seed record. */
export interface DataRecordNode {
    values: DataRecordValueNode[];
    span: SourceSpan;
}
/**
 * ACTION block (spec 3.7, Supabase backend): a transactional
 * operation compiled to a Postgres RPC. TABLE names the stock
 * table, DECREMENT the numeric field to reduce atomically, BY the
 * quantity parameter name (default "qty"), INSERT an optional
 * table that receives a new row in the same transaction.
 */
export interface ActionNode {
    kind: "Action";
    name: string;
    props: Prop[];
    span: SourceSpan;
}
/**
 * PAYMENT block (spec 3.7): a Stripe Payment Link configuration.
 * LINK lines map amounts to hosted checkout links; card data only
 * ever touches Stripe, never Kelik.
 */
export interface PaymentNode {
    kind: "Payment";
    /** Provider name as written, e.g. "stripe". */
    provider: string;
    /** Amount → Payment Link URL pairs from LINK lines ("" key = default link). */
    links: {
        amount: string;
        url: string;
        span: SourceSpan;
    }[];
    props: Prop[];
    span: SourceSpan;
}
/** CALL body node (spec 3.7): a button invoking an ACTION RPC. */
export interface CallNode {
    kind: "Call";
    action: string;
    /** Button label from `CALL "sell-item" "Sell"`. */
    label: string | null;
    props: Prop[];
    span: SourceSpan;
}
/** PAYBUTTON body node (spec 3.7): a Stripe Payment Link button. */
export interface PayButtonNode {
    kind: "PayButton";
    label: string | null;
    props: Prop[];
    span: SourceSpan;
}
/** DATATABLE / DATAFORM / DATASTATS body nodes (spec 3.3): views bound to a DATA table. */
export interface DataViewNode {
    kind: "DataTable" | "DataForm" | "DataStats";
    /** Table name from `DATATABLE "orders"`. */
    table: string;
    props: Prop[];
    span: SourceSpan;
}
/**
 * BIND body node (spec 3.12): a content binding rendering one
 * template row per DATA record. The template is ordinary body
 * nodes whose text (and URL/SOURCE/ALT/CAPTION props) carry
 * `{field}` placeholders. At build time the snapshot rows
 * (RECORD seeds, or build-fetched rows) are baked in; when the
 * binding is live, the runtime re-renders the same template
 * from backend rows with no rebuild.
 *
 *   BIND "prices" LIVE
 *       TEMPLATE
 *           H3 "{service}"
 *           P "£{price}"
 *       END TEMPLATE
 *       EMPTY "Prices coming soon."
 *       REFRESH "60"
 *   END BIND
 */
export interface BindNode {
    kind: "Bind";
    /** Table name from `BIND "prices"`. */
    table: string;
    /** Span of the table-name string literal (for diagnostics/fixes). */
    tableSpan?: SourceSpan;
    /** Header LIVE flag (`BIND "prices" LIVE`); a LIVE prop line also counts. */
    live: boolean;
    /** EMPTY / REFRESH / CLASS / ID / LIVE prop lines. */
    props: Prop[];
    /** Template body nodes (one row's worth of content). */
    template: BodyNode[];
    /**
     * Fallback body nodes rendered instead of the EMPTY note when the
     * snapshot has no rows (POSTIMAGE's placeholder image). Set only
     * by block-construct normalisation; BIND/QUERY source has no
     * fallback syntax.
     */
    fallback?: BodyNode[];
    span: SourceSpan;
    /** Builder block construct this binding normalised from, if any. */
    origin?: BlockOrigin;
}
/**
 * FUNCTION block (spec 3.8, Supabase backend): a backend business
 * logic unit compiled by `kelik db create --backend supabase` to a
 * Supabase Edge Function scaffold (typed table access, auth check,
 * FIELD-derived input validation; the handler body is the owner's
 * to complete). Props: TABLE (the table it works with), AUTH
 * ("required" default | "none").
 */
export interface FunctionNode {
    kind: "Function";
    name: string;
    props: Prop[];
    span: SourceSpan;
}
/**
 * Trigger line (spec 3.8): `ON INSERT "orders" CALL
 * "send-confirmation"` — after a row event on the table, invoke
 * the named FUNCTION (generated pg trigger → pg_net webhook →
 * Edge Function).
 */
export interface TriggerNode {
    kind: "Trigger";
    event: "INSERT" | "UPDATE" | "DELETE";
    table: string;
    call: string;
    span: SourceSpan;
}
/**
 * SCHEDULE block (spec 3.8): `SCHEDULE "daily-report"` with CRON
 * and CALL props — compiled to a pg_cron job invoking the named
 * FUNCTION on the cron expression.
 */
export interface ScheduleNode {
    kind: "Schedule";
    name: string;
    props: Prop[];
    span: SourceSpan;
}
/**
 * API line (spec 3.8): `API "menu" PUBLIC` — publish a documented
 * REST surface for the table. PUBLIC generates a column-restricted
 * view (PRIVATE fields excluded) readable by anyone;
 * AUTHENTICATED documents the table endpoint under RLS. The CLI
 * writes API.md with endpoints + curl examples.
 */
export interface ApiNode {
    kind: "Api";
    table: string;
    access: "public" | "authenticated";
    span: SourceSpan;
}
/**
 * COMPONENT (spec 3.8): a reusable, parameterised body template.
 *
 *   COMPONENT "PriceCard"
 *       PROP "title" TEXT REQUIRED
 *       PROP "price" TEXT "Ask for a quote"
 *       DIV
 *           H3 "{{title}}"
 *           P "{{price}}"
 *           SLOT "content"
 *       END DIV
 *   END COMPONENT
 *
 *   USE "PriceCard"
 *       title "Manual lessons"
 *       P "Extra content lands in the SLOT."
 *   END USE
 *
 * `{{name}}` placeholders in leaf text and string prop values are
 * substituted at expansion time; the single SLOT is replaced by
 * the USE block's children. Expansion runs before semantic
 * analysis (like INCLUDE), so codegen never sees COMPONENT/USE.
 */
export interface ComponentPropNode {
    /** Prop name as written (lowercase slug, validated semantically). */
    name: string;
    /** Declared type word (TEXT/NUMBER/MONEY/BOOL/…), informational + validated. */
    type: string;
    /** Default value when the USE block omits the prop; null = no default. */
    defaultValue: string | null;
    /** REQUIRED: a USE without this prop is KL3064. */
    required: boolean;
    span: SourceSpan;
    nameSpan?: SourceSpan;
}
export interface ComponentNode {
    kind: "Component";
    name: string;
    props: ComponentPropNode[];
    /** Template body nodes (may contain one SLOT). */
    body: BodyNode[];
    span: SourceSpan;
    nameSpan?: SourceSpan;
}
/** USE (spec 3.8): instantiate a COMPONENT with prop values + slot children. */
export interface UseNode {
    kind: "Use";
    /** Component name from `USE "PriceCard"`. */
    component: string;
    /** Prop value lines (name → value); first occurrence wins. */
    values: Prop[];
    /** Slot children (body nodes after the prop lines). */
    children: BodyNode[];
    span: SourceSpan;
    nameSpan?: SourceSpan;
    /** EXTENSION when placed as an extension component, if any. */
    origin?: BlockOrigin;
}
/**
 * INCLUDE (spec 3.5): compile-time inclusion of a partial file's
 * body nodes. Expanded by the compiler before semantic analysis;
 * a surviving IncludeNode means expansion failed (KL3038).
 */
export interface IncludeNode {
    kind: "Include";
    /** Partial path as written, e.g. "partials/header.kelik". */
    path: string;
    span: SourceSpan;
    /** Span of the path string literal (for diagnostics/fixes). */
    pathSpan?: SourceSpan;
    /** TEMPLATEPART when placed as a template part, if any. */
    origin?: BlockOrigin;
}
/**
 * SLOT (spec 3.5): the content slot inside a LAYOUT file's BODY.
 * Replaced by the page's BODY children during layout merge; a
 * surviving SlotNode is KL3039.
 */
export interface SlotNode {
    kind: "Slot";
    /** Slot name, e.g. "content". */
    name: string;
    span: SourceSpan;
}
/**
 * PAGES (spec 3.5): navigation generated from the project page
 * list (kelik.json "pages"). Expanded to LINK nodes with the
 * current page marked ACTIVE during compilation.
 */
export interface PagesNode {
    kind: "Pages";
    span: SourceSpan;
    /** PAGELIST when placed as a page-list block, if any. */
    origin?: BlockOrigin;
}
/** One TAB of a TABS widget (spec 3.6): a label plus its panel content. */
export interface TabNode {
    kind: "Tab";
    label: string;
    children: BodyNode[];
    span: SourceSpan;
    /** Span of the label string literal (for diagnostics). */
    labelSpan?: SourceSpan;
}
/**
 * TABS (spec 3.6): a tabbed panel group. Props: ID, ACTIVE
 * (1-based initially selected tab, default 1). Rendered with the
 * WAI-ARIA tabs pattern in HTML; canvas draws a tab bar with hit
 * regions. Every panel's content is in the mirror.
 */
export interface TabsNode {
    kind: "Tabs";
    props: Prop[];
    tabs: TabNode[];
    span: SourceSpan;
}
/** One PRESET of a PLAYGROUND (spec 3.9): a label plus Kelik source. */
export interface PresetNode {
    kind: "Preset";
    label: string;
    /** The preset's Kelik source (from its CODE line). */
    code: string;
    span: SourceSpan;
    /** Span of the label string literal (for diagnostics). */
    labelSpan?: SourceSpan;
}
/**
 * PLAYGROUND (spec 3.9): a live Kelik editor. Props: COMPILER (URL
 * of the in-browser compiler bundle, relative or https), HEIGHT
 * (preview height, px). Holds PRESET blocks; the HTML target emits
 * an editor + live preview wired to the real compiler bundle —
 * outputs are genuine compiler output, never canned. The canvas
 * target renders the presets as code samples with a note (the
 * mirror carries the same text).
 */
export interface PlaygroundNode {
    kind: "Playground";
    props: Prop[];
    presets: PresetNode[];
    span: SourceSpan;
}
/** One ITEM of an ACCORDION (spec 3.6): a title plus its panel content. */
export interface AccordionItemNode {
    kind: "AccordionItem";
    title: string;
    children: BodyNode[];
    span: SourceSpan;
    /** Span of the title string literal (for diagnostics). */
    titleSpan?: SourceSpan;
}
/**
 * ACCORDION (spec 3.6): collapsible sections. Props: ID, MULTI
 * (TRUE allows several open items), OPEN (1-based initially open
 * item; absent = all closed).
 */
export interface AccordionNode {
    kind: "Accordion";
    props: Prop[];
    items: AccordionItemNode[];
    span: SourceSpan;
}
/**
 * MODAL (spec 3.6): a dialog opened by ONCLICK "OPEN <id>".
 * Props: TITLE (dialog heading / accessible name), CLOSE (close
 * button text, default "Close"). Content is in the mirror; the
 * dialog itself starts closed.
 */
export interface ModalNode {
    kind: "Modal";
    id: string;
    props: Prop[];
    children: BodyNode[];
    span: SourceSpan;
    /** Span of the id string literal (for diagnostics). */
    idSpan?: SourceSpan;
}
/**
 * COUNTDOWN (spec 3.6): live countdown to an ISO date/datetime.
 * Props: LABEL (text before the timer), DONE (text after the
 * target passes, default "Countdown finished").
 */
export interface CountdownNode {
    kind: "Countdown";
    /** Target as written, e.g. "2027-01-01T09:00". */
    target: string;
    props: Prop[];
    span: SourceSpan;
    /** Span of the target string literal (for diagnostics). */
    targetSpan?: SourceSpan;
}
/**
 * OPENHOURS (spec 3.6): live open/closed badge from opening
 * hours. Props: HOURS (required, e.g. "Mo-Fr 09:00-17:00; Su
 * closed"), OPEN / CLOSED badge templates ({next}, {closes},
 * {hours} placeholders).
 */
/**
 * LIVECONTENT (3.20.24): a content slot filled from the owner's
 * Live API database (Studio → Live API → Content) with no
 * rebuild/redeploy. The slug names the database row; TITLE /
 * EXCERPT / BODY / PHOTO / ALT props are the static snapshot
 * shown before the fetch, without JavaScript, and whenever the
 * API is unreachable. Needs "sql": { apiUrl } in kelik.json for
 * the live fetch; without it the snapshot is simply static.
 */
export interface LiveContentNode {
    kind: "LiveContent";
    /** Database content slug, e.g. "welcome". */
    slug: string;
    props: Prop[];
    span: SourceSpan;
    slugSpan?: SourceSpan;
}
export interface OpenHoursNode {
    kind: "OpenHours";
    props: Prop[];
    span: SourceSpan;
}
/**
 * FONT (spec 3.6): a self-hosted or Google font declaration.
 * Props: SOURCE (required: local woff2/woff/ttf path or
 * "google:Family:weights"), WEIGHT, STYLE, DISPLAY.
 */
export interface FontNode {
    kind: "Font";
    family: string;
    props: Prop[];
    span: SourceSpan;
    /** Span of the family string literal (for diagnostics). */
    familySpan?: SourceSpan;
}
/** BUSINESS block (spec 3.5): schema.org LocalBusiness data. */
export interface BusinessNode {
    kind: "Business";
    props: Prop[];
    span: SourceSpan;
}
/** A parsed LAYOUT file (spec 3.5): shared HEAD theme + BODY shell. */
export interface LayoutNode {
    kind: "Layout";
    name: string | null;
    head: HeadNode | null;
    style: StyleNode | null;
    body: BodyNode_ | null;
    /** STYLES class library (spec 3.4), merged under page classes. */
    styles: StylesNode | null;
    /** FONT declarations (spec 3.6), merged under page fonts. */
    fonts: FontNode[];
    span: SourceSpan;
}
/**
 * EFFECT (spec 3.11): a declarative visual effect decorating its
 * parent container (SECTION/HEADER/FOOTER/DIV). One line:
 * `EFFECT PARTICLES COUNT "90" COLOR "#FFFFFF" SPEED "slow" LINKED`.
 * `effect` is the kind word as written (uppercased by the parser;
 * semantic analysis validates it against PARTICLES/REVEAL/
 * PARALLAX/GRADIENT, KL3100). Options ride `props` (COUNT/COLOR/
 * SPEED/LINKED/RELAXED, STAGGER, DEPTH, FROM/TO/ANGLE). Effects
 * are decorative: they carry no visible text, so the mirror,
 * proof tokens and reading order never see them.
 */
export interface EffectNode {
    kind: "Effect";
    /** Effect kind word as written, uppercase ("" when missing). */
    effect: string;
    props: Prop[];
    span: SourceSpan;
    /** Span of the kind word token (for diagnostics/fixes). */
    effectSpan?: SourceSpan;
}
/**
 * COUNTER (spec 3.11): an animated number that counts up to its
 * final value when scrolled into view. The final value is the
 * static text (no-JS, reduced-motion and the mirror always show
 * it). Props: PREFIX, SUFFIX, LABEL, DURATION (ms), DECIMALS.
 */
export interface CounterNode {
    kind: "Counter";
    /** Final value as written, e.g. "9.7" or "12500". */
    value: string;
    props: Prop[];
    span: SourceSpan;
    valueSpan?: SourceSpan;
}
/** One STEP of a multi-step FORM wizard (spec 3.11). */
export interface FormStepNode {
    kind: "FormStep";
    label: string;
    children: BodyNode[];
    span: SourceSpan;
    labelSpan?: SourceSpan;
}
/** One numbered item of a STEPS process list (spec 3.11). */
export interface StepItemNode {
    title: string;
    children: BodyNode[];
    span: SourceSpan;
    titleSpan?: SourceSpan;
}
/** STEPS (spec 3.11): numbered process steps (1..n with titles). */
export interface StepsNode {
    kind: "Steps";
    props: Prop[];
    items: StepItemNode[];
    span: SourceSpan;
}
/** MOSAIC (spec 3.11): asymmetric image-card grid with overlay titles. */
export interface MosaicNode {
    kind: "Mosaic";
    props: Prop[];
    /** IMAGE tiles (SOURCE/ALT/CAPTION props). */
    tiles: PropBlockNode[];
    span: SourceSpan;
}
/**
 * CONSENT (spec 3.11): cookie-consent banner. Props: TEXT,
 * ACCEPT, REFUSE, PRIVACYURL. The choice is stored client-side;
 * analytics loads only after acceptance.
 */
export interface ConsentNode {
    kind: "Consent";
    props: Prop[];
    children: BodyNode[];
    span: SourceSpan;
}
/** BACKTOTOP (spec 3.11): back-to-top button. Props: LABEL. */
export interface BackToTopNode {
    kind: "BackToTop";
    props: Prop[];
    span: SourceSpan;
}
/** One ATTRIBUTE inside PRODUCT (spec 3.19): props VALUES (comma list), VISIBLE. */
export interface ShopAttributeNode {
    name: string;
    props: Prop[];
    span: SourceSpan;
    nameSpan?: SourceSpan;
}
/** One VARIATION inside PRODUCT (spec 3.19): OPTIONS plus own PRICE/STOCK/PHOTO/etc. */
export interface ShopVariationNode {
    sku: string;
    props: Prop[];
    span: SourceSpan;
    skuSpan?: SourceSpan;
}
/**
 * One PRODUCT inside SHOP (spec 3.17, extended 3.19): props
 * NAME/PRICE/SALEPRICE/PHOTO/ALT/STOCK/DESCRIPTION/CHECKOUTPRICE/
 * CATEGORIES/TAGS/WEIGHT/SHIPPINGCLASS/TAXCLASS/TAXSTATUS/VIRTUAL/
 * DOWNLOADABLE/DOWNLOAD/RELATED/UPSELL/CROSSSELL/FEATURED/
 * BACKORDERS/LOWSTOCK/SOLDINDIVIDUALLY/TYPE/GROUP/EXTERNALURL/
 * EXTERNALBUTTON, plus ATTRIBUTE and VARIATION child blocks.
 */
export interface ShopProductNode {
    sku: string;
    props: Prop[];
    attributes?: ShopAttributeNode[];
    variations?: ShopVariationNode[];
    span: SourceSpan;
    skuSpan?: SourceSpan;
}
/** One DISCOUNT inside SHOP (spec 3.17): PERCENT or AMOUNT plus 3.19 limits. */
export interface ShopDiscountNode {
    code: string;
    props: Prop[];
    span: SourceSpan;
    codeSpan?: SourceSpan;
}
/** Generic named SHOP child block (3.19): SHIPPING/TAX/CHECKOUTFIELD/FXRATE. */
export interface ShopBlockNode {
    id: string;
    props: Prop[];
    span: SourceSpan;
    idSpan?: SourceSpan;
}
/**
 * SHOP (spec 3.17): e-commerce block. Props CURRENCY, WHATSAPP,
 * STRIPE (hosted payment link), PAYPAL (link), COD, ORDERS
 * (order endpoint), ACCOUNTS (customer accounts). Holds PRODUCT
 * and DISCOUNT blocks. Card data never touches Kelik.
 */
export interface ShopNode {
    kind: "Shop";
    id: string;
    props: Prop[];
    products: ShopProductNode[];
    discounts: ShopDiscountNode[];
    /** SHIPPING method blocks (spec 3.19). */
    shipping?: ShopBlockNode[];
    /** TAX rate blocks (spec 3.19). */
    taxes?: ShopBlockNode[];
    /** CHECKOUTFIELD blocks (spec 3.19). */
    checkoutFields?: ShopBlockNode[];
    /** FXRATE display-currency blocks (spec 3.19). */
    fxRates?: ShopBlockNode[];
    span: SourceSpan;
    idSpan?: SourceSpan;
}
/**
 * CUSTOM (custom-code escape hatch): author-supplied HTML/CSS/JS
 * that Kelik does NOT verify. HTML target renders it in a
 * sandboxed iframe (`sandbox="allow-scripts"`, never
 * allow-same-origin) via an attribute-escaped srcdoc; canvas
 * renders a labelled placeholder and never executes it. Semantic
 * analysis always warns KL3173 (unverified) and refuses secret-key
 * patterns / javascript: URLs (KL3174). Props: HEIGHT (default
 * "320px"), TITLE (iframe accessible name). INPUT lines declare
 * editable input names for tooling; CODE holds the verbatim code.
 *
 *   CUSTOM "my-widget"
 *       HEIGHT "320px"
 *       INPUT "title"
 *       CODE "<div class=\"box\">Hello</div>"
 *   END CUSTOM
 */
export interface CustomNode {
    kind: "Custom";
    name: string;
    props: Prop[];
    inputs: string[];
    code: string;
    span: SourceSpan;
}
/**
 * AGENT (3.20.41): a declarative agent task. The page declares
 * the goal and the exact tools allowed; the Kelik desktop/CLI
 * agent (model brain + screen + mouse/keyboard) runs it under
 * those limits. Payment/login/password tools do not exist in
 * the vocabulary (KL3185). Props: GOAL (required), ALLOW
 * (comma tool list), MAXSTEPS (1-40), CONFIRM (risky|always),
 * LABEL (button text).
 */
export interface AgentNode {
    kind: "Agent";
    name: string;
    props: Prop[];
    span: SourceSpan;
}
export type BodyNode = LeafNode | ContainerNode | EffectNode | PropBlockNode | FormNode | PluginNode | DataViewNode | BindNode | IncludeNode | SlotNode | PagesNode | TabsNode | PlaygroundNode | AccordionNode | ModalNode | CountdownNode | OpenHoursNode | LiveContentNode | CounterNode | FormStepNode | StepsNode | MosaicNode | ConsentNode | BackToTopNode | ShopNode | CustomNode | AgentNode | CallNode | PayButtonNode | UseNode;
/**
 * A plugin-provided command, written `plugin:NAME` in source.
 * Parsed generically; validated and rendered through the plugin registry.
 */
export interface PluginNode {
    kind: "Plugin";
    /** Namespaced command name, e.g. "plugin:TESTIMONIAL". */
    name: string;
    /** Inline text form, e.g. plugin:BADGE "New". Null when the block form is used. */
    text: string | null;
    props: Prop[];
    children: BodyNode[];
    span: SourceSpan;
}
export interface BodyNode_ {
    kind: "Body";
    children: BodyNode[];
    span: SourceSpan;
}
export interface ScriptNode {
    kind: "Script";
    /** Raw script lines, reserved for future use; v1.0 does not execute them. */
    lines: string[];
    span: SourceSpan;
}
export interface PageNode {
    kind: "Page";
    name: string | null;
    head: HeadNode | null;
    style: StyleNode | null;
    body: BodyNode_ | null;
    script: ScriptNode | null;
    /** ACCOUNT block (spec 3.3), null when the page has no data login. */
    account: AccountNode | null;
    /** DATA table declarations (spec 3.3), in source order. */
    data: DataNode[];
    /** LAYOUT declaration (spec 3.5): `LAYOUT "main"`, null when absent. */
    layout: {
        name: string;
        span: SourceSpan;
    } | null;
    /** BUSINESS block (spec 3.5), null when absent. */
    business: BusinessNode | null;
    /** STYLES class library (spec 3.4), null when absent. Project/layout styles merge into this during expansion. */
    styles: StylesNode | null;
    /** FONT declarations (spec 3.6), in source order. */
    fonts: FontNode[];
    /** ACTION declarations (spec 3.7, Supabase RPCs), in source order. */
    actions: ActionNode[];
    /** PAYMENT declarations (spec 3.7, Stripe Payment Links), in source order. */
    payments: PaymentNode[];
    /** FUNCTION declarations (spec 3.8, Supabase Edge Functions), in source order. */
    functions: FunctionNode[];
    /** Trigger lines (spec 3.8): ON INSERT/UPDATE/DELETE … CALL …, in source order. */
    triggers: TriggerNode[];
    /** SCHEDULE declarations (spec 3.8, pg_cron jobs), in source order. */
    schedules: ScheduleNode[];
    /** API declarations (spec 3.8, documented REST surfaces), in source order. */
    apis: ApiNode[];
    /** COMPONENT declarations (spec 3.8, reusable templates), in source order. */
    components: ComponentNode[];
    span: SourceSpan;
}
export interface ProgramNode {
    kind: "Program";
    /** Language spec version this AST conforms to, e.g. "1.2". */
    specVersion: string;
    /** Version declared by a `// kelik: X.Y` header comment, if present. */
    declaredVersion: string | null;
    page: PageNode | null;
    span: SourceSpan;
}
/** Look up a property by name (first occurrence wins). */
export declare function getProp(props: Prop[], name: string): Prop | undefined;
/** Walk every body node depth-first. */
export declare function walkBody(nodes: BodyNode[], visit: (node: BodyNode) => void): void;
