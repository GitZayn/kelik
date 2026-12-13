/**
 * Canvas code generation (the opt-in "canvas" target; "html" is the
 * default since spec 2.0).
 *
 * Output is a minimal HTML shell whose visible body elements are a
 * <canvas> and a small "Reader view" button; the entire page is
 * drawn by generated JavaScript. There are no HTML/CSS content
 * elements and no content styling in canvas mode: the only CSS in
 * the shell is (a) a body/canvas sizing reset, (b) the
 * visually-hidden utility for the text mirror below, and (c) the
 * Reader-view styles that render that same mirror visibly when the
 * visitor asks for it. All three are shell mechanics, not content
 * presentation.
 *
 * SEO / accessibility hybrid: alongside the canvas, the shell
 * carries a semantic text mirror (<div class="kelik-mirror">) that
 * contains EXACTLY the same strings, in the same order, as the
 * canvas draws — headings, paragraphs, links, image alt text,
 * form labels, button text — structured with native landmarks
 * (header/nav/main/footer/aside). It exists so crawlers and
 * assistive technology can read the page, which makes canvas pages
 * indexable; ranking equivalence with the HTML target is NOT
 * claimed (see SPEC §7.1.3). It adds no keywords and no bot-only
 * text (anti-cloaking): visible canvas content and mirror content
 * are identical by construction, because both are generated from
 * the same scene tree. The Reader view renders this one mirror
 * visibly (single source — no divergent copy); a <noscript> style
 * un-hides it so the page still reads correctly with JS off.
 *
 * Keyboard model: interactive scene nodes carry a focus-order
 * index (`fo`) assigned in document (reading) order; the runtime
 * sorts hit regions by it, so Tab/Shift-Tab traverse links,
 * buttons, inputs and videos in reading order with a drawn focus
 * outline, Enter/Space activate, and Tab past either end moves to
 * the Reader view button.
 *
 * All strings embedded in the generated JS go through
 * JSON.stringify (with <, >, & and line-separator escaping), so
 * user text can never break out of a string literal or the
 * <script> element. No eval/Function is emitted. SCRIPT blocks
 * are ignored in v1.0.
 */
import type { ProgramNode } from "../ast.js";
import { type LiveProjectConfig, type LiveRow } from "../live/model.js";
import type { PluginRegistry } from "../plugins.js";
import type { AssetManifest } from "../assets/manifest.js";
import { type AssembledDocument, type ContrastFlags } from "../proof.js";
import { type EditSpan } from "../edit.js";
/**
 * Resolved per-box style (spec 3.0): the element's STYLE rule merged
 * with the container's instance props. Only set fields are emitted.
 * Keys are short because the scene ships as JSON data.
 */
export interface BoxStyle {
    /** Background colour or linear-gradient string. */
    bg?: string;
    /** Text colour inherited by descendants. */
    fg?: string;
    /** Padding: top, right, bottom, left (px). */
    pt?: number;
    pr?: number;
    pb?: number;
    pl?: number;
    /** Corner radius (px). */
    rad?: number;
    /** Border CSS ("1px solid #…"). */
    bd?: string;
    /** Shadow preset: 1 = card, 2 = soft. */
    sh?: number;
    /** Margins (px, may be negative). */
    mt?: number;
    mb?: number;
    /** Hero background image URL + overlay colour + accessible description. */
    img?: string;
    ov?: string;
    bgalt?: string;
    /** Sticky header band. */
    stk?: number;
    /** Columns/carousel gap (px). */
    gap?: number;
    /** Text alignment inherited by descendants. */
    al?: string;
    /** Font size (px) inherited by descendant text. */
    sz?: number;
    /** Letter spacing (px) inherited by descendant text. */
    ls?: number;
    /** Text transform code inherited by descendant text. */
    tr?: number;
    /** Fixed box width / height (px). */
    wpx?: number;
    /** Width as a percentage of the parent (WIDTH "50%" / col-N). */
    wpc?: number;
    hpx?: number;
    /** Spec 3.4: width in ch units (zero-glyph widths of the box font). */
    wch?: number;
    /** Spec 3.4: shrink-to-fit width. */
    wfit?: number;
    /** Spec 3.4: line-height multiplier override for descendant text. */
    lh?: number;
    /** Spec 3.4: letter-spacing em factor for descendant text. */
    lse?: number;
    /** Spec 3.4: font family override for descendant text. */
    f?: string;
    /** Spec 3.4: font weight override for descendant text. */
    wt?: number;
    /** Spec 3.4: outline-only text stroke ("2px #0b4fc0") for descendants. */
    tstk?: string;
    /** Spec 3.4: explicit box shadow string (overrides the sh preset). */
    shx?: string;
    /** Spec 3.4 COLUMNS: "1.05fr,0.95fr" / "700px,412px" / "auto,auto". */
    ratios?: string;
    /** Spec 3.4 COLUMNS vertical alignment: "center" | "bottom". */
    va?: string;
    /** Spec 3.4 COLUMNS justify: "space-between". */
    jus?: string;
    /** Spec 3.4: overlay anchored to the previous sibling's bottom edge. */
    anch?: string;
    anchOff?: number;
    anchIn?: number;
    /** Spec 3.4: radial glow colour clipped to the card's top-right. */
    glow?: string;
    /** Spec 3.4: single-side borders (CSS strings). */
    bdl?: string;
    bdr?: string;
    bdt?: string;
    bdb?: string;
    /** Spec 3.4: backdrop blur radius (px) for translucent bands. */
    blur?: number;
    /** Spec 3.4: inline wrapping flow for children. */
    wrap?: number;
    /** Spec 3.4 LIST marker: "check" | "traffic". */
    marker?: string;
    /** Spec 3.4 CAROUSEL props carried on the box style. */
    sw?: number;
    asp?: string;
    aspM?: string;
    aspS?: string;
    posx?: number;
    posy?: number;
    nowrap?: number;
    dotC?: string;
    dotA?: string;
    btnBg?: string;
    btnBd?: string;
    padT?: number;
    /** Spec 3.4 class variants: state + breakpoint partial styles. */
    hov?: BoxStyle;
    act?: BoxStyle;
    foc?: BoxStyle;
    mob?: BoxStyle;
    tab?: BoxStyle;
    /** Spec 3.4: vertical lift (px) while this style applies. */
    lift?: number;
    /** Spec 3.4 coverage props. */
    ml?: number;
    mr?: number;
    it?: number;
    nwr?: number;
    ell?: number;
    ovf?: number;
    minh?: number;
    dis?: number;
    hide?: string;
    padS?: [number, number, number, number];
    szS?: number;
    wS?: number;
    bgsz?: string;
    bgpx?: number;
    bgpy?: number;
    focC?: string;
    focA?: number;
    r4?: [number, number, number, number];
    /** Spec 3.4 structured-caption colours. */
    resC?: string;
    metaC?: string;
    tagBg?: string;
    tagBd?: string;
    tagC?: string;
    /** Spec 3.6 responsive background variants: [src, width] pairs. */
    vars?: [string, number][];
    nw?: number;
    nh?: number;
    /** Spec 3.11 FitLab pack. */
    vidbg?: string;
    vidposter?: string;
    mega?: 1;
    split?: 1;
    hovR?: 1;
    ovl?: 1;
    feat?: 1;
    peek?: 1;
    /** FULLBLEED "true" section: spans the viewport width. */
    fb?: 1;
    /** CAROUSEL CONTROLS: "overlay" (arrows/dots over the slides). */
    ctl?: string;
}
export interface SlideScene {
    src: string;
    alt: string;
    cap: string;
    e?: number;
    /** Spec 3.4 structured caption lines. */
    nm?: string;
    rs?: string;
    dt?: string;
    tg?: string;
    /** Spec 3.6 responsive variants: [src, width] pairs + intrinsic size. */
    vars?: [string, number][];
    nw?: number;
    nh?: number;
}
/** Class state variant for interactive elements (spec 3.4). */
export interface StateStyle {
    bg?: string;
    fg?: string;
    bd?: string;
    shx?: string;
    lift?: number;
    /** WIDTH "full" in a breakpoint variant (spec 3.4): stretch to column width. */
    full?: number;
}
/** Accent segment: colour, optional weight code and link target (spec 3.4). */
export interface AcSeg {
    s: string;
    c: string;
    w?: number;
    href?: string;
}
/** Spec 3.6 interaction fields carried by scene nodes. */
export interface IxFields {
    /** Author element id (ONCLICK target / anchor target). */
    id?: string;
    /** Focus-order index (spec 3.11: boxes/forms can be controllers). */
    fo?: number;
    /** Starts hidden until a SHOW/TOGGLE controller opens it. */
    hid?: 1;
    /** Scroll-reveal animation name (fade|slide|zoom). */
    rev?: string;
    /** Spec 3.11 EFFECT REVEAL stagger offset in px (scroll-based stagger). */
    rvd?: number;
    /** Spec 3.11: reveal came from EFFECT REVEAL (verify marker). */
    fxr?: 1;
    /** SHOWIF condition: [field slug, operator, value]. */
    sif?: [string, string, string];
    /** Accessible name override (ARIA prop). */
    aria?: string;
    /** Display-condition payload (SHOWWHEN/HIDEWHEN runtime remainder), JSON. */
    dsp?: string;
    /** Popup trigger/rules payload (MODAL only), JSON. */
    pop?: string;
}
/** Spec 3.11 effects carried by a box scene node. */
export interface FxScene {
    /** Particles: count, colour, speed factor, linked flag. */
    p?: {
        n: number;
        c: string;
        s: number;
        l?: 1;
    };
    /** Gradient: from/to colours + angle degrees. */
    g?: {
        a: string;
        b: string;
        ang: number;
    };
    /** Parallax depth 0..1. */
    px?: number;
    /** Reveal stagger ms (children carry rev/rvd/fxr). */
    rv?: number;
}
export type SceneNode = {
    t: "h";
    l: number;
    x: string;
    e?: number;
    ac?: AcSeg[];
    sz?: number;
    szS?: number;
    wt?: number;
    fg?: string;
    al?: string;
    mt?: number;
    mb?: number;
    fnt?: string;
    rev?: string;
    rvd?: number;
    fxr?: 1;
    wr?: 1;
    wrd?: number;
} | {
    t: "p";
    x: string;
    e?: number;
    tx?: number;
    ac?: AcSeg[];
    rev?: string;
    rvd?: number;
    fxr?: 1;
    wr?: 1;
    wrd?: number;
} | {
    t: "li";
    x: string;
    e?: number;
    ac?: AcSeg[];
    rev?: string;
    rvd?: number;
    fxr?: 1;
    wr?: 1;
    wrd?: number;
} | {
    t: "code";
    x: string;
    e?: number;
    title?: string;
    hl?: number;
    sz?: number;
    szS?: number;
    rev?: string;
    rvd?: number;
    fxr?: 1;
} | ({
    t: "table";
    rows: string[][];
    er?: number[][];
} & IxFields) | ({
    t: "box";
    k: "stack" | "nav" | "list" | "header" | "section" | "footer" | "main" | "sidebar" | "columns" | "callbar";
    c: SceneNode[];
    st?: BoxStyle;
    /** Spec 3.11 decorative effects for this box. */
    fx?: FxScene;
    /** Spec 3.11 card click action, serialized like btn ix. */
    ix?: string;
    /** CUSTOM placeholder: the block name (mirror data-kelik-custom). */
    custom?: string;
} & IxFields) | ({
    t: "car";
    slides: SlideScene[];
    focA?: number;
    /** Uniform slide-image height (px); 0 = default. */
    h: number;
    /** Slides visible at once on wide screens. */
    pv: number;
    st?: BoxStyle;
    fo?: number;
    /** Spec 3.11 peek carousel (finite). */
    peek?: 1;
} & IxFields) | ({
    t: "a";
    href: string;
    x: string;
    act?: number;
    fo?: number;
    e?: number;
    /** Pill-link styling (spec 3.0). */
    bg?: string;
    fg?: string;
    rad?: number;
    bd?: string;
    full?: number;
    wpx?: number;
    inl?: number;
    /** Spec 3.4 class state variants. */
    hov?: StateStyle;
    act2?: StateStyle;
    foc?: StateStyle;
    mob?: StateStyle;
    tab?: StateStyle;
    /** Spec 3.4 exact pill/link metrics. */
    sz?: number;
    wt?: number;
    f?: string;
    szS?: number;
    icg?: number;
    pad?: [number, number, number, number];
    ic?: string;
    ics?: number;
    minw?: number;
    shx?: string;
    lh?: number;
    mb?: number;
    mt?: number;
    lse?: number;
    ls?: number;
    ul?: number;
    dis?: number;
    focC?: string;
    focA?: number;
    hide?: string;
} & IxFields) | ({
    t: "btn";
    x: string;
    act: string;
    sub?: number;
    dark?: number;
    fo?: number;
    e?: number;
    bg?: string;
    fg?: string;
    out?: number;
    pill?: number;
    full?: number;
    wpx?: number;
    inl?: number;
    /** Spec 3.4 class state variants. */
    hov?: StateStyle;
    act2?: StateStyle;
    foc?: StateStyle;
    mob?: StateStyle;
    tab?: StateStyle;
    /** Spec 3.4 exact button metrics. */
    sz?: number;
    wt?: number;
    f?: string;
    szS?: number;
    icg?: number;
    pad?: [number, number, number, number];
    ic?: string;
    ics?: number;
    minw?: number;
    shx?: string;
    lh?: number;
    minh?: number;
    rad?: number;
    bd?: string;
    mt?: number;
    mb?: number;
    dis?: number;
    focC?: string;
    focA?: number;
    hide?: string;
    /** Spec 3.6 ONCLICK action, serialized "TOGGLE:details" / "COPY:text" / "SHARE". */
    ix?: string;
} & IxFields) | ({
    t: "img";
    src: string;
    alt: string;
    w: number;
    h: number;
    r?: number;
    fit?: number;
    pos?: number;
    /** Spec 3.4: aspect ratios, object-position fractions, border, shadow. */
    asp?: string;
    aspM?: string;
    aspS?: string;
    posx?: number;
    posy?: number;
    posMx?: number;
    posMy?: number;
    posSx?: number;
    posSy?: number;
    wS?: number;
    hS?: number;
    bd?: string;
    shx?: string;
    r4?: [number, number, number, number];
    hide?: string;
    hov?: StateStyle;
    act2?: StateStyle;
    foc?: StateStyle;
    mob?: StateStyle;
    tab?: StateStyle;
    /** Spec 3.6 responsive variants: [src, width] pairs + intrinsic size. */
    vars?: [string, number][];
    nw?: number;
    nh?: number;
} & IxFields) | ({
    t: "in";
    name: string;
    /** Visible label (LABEL prop / humanised NAME); name is the key. */
    lab?: string;
    type: string;
    ph: string;
    req: number;
    fo?: number;
    /** Spec 3.4 field metrics + SELECT options. */
    hgt?: number;
    pad?: [number, number, number, number];
    rad?: number;
    bg?: string;
    bd?: string;
    sz?: number;
    ls?: number;
    full?: number;
    opts?: string[];
    dis?: number;
    focC?: string;
    focA?: number;
    hide?: string;
    hov?: StateStyle;
    foc?: StateStyle;
    mob?: StateStyle;
    tab?: StateStyle;
} & IxFields) | ({
    t: "form";
    title: string;
    c: SceneNode[];
    cols?: number;
    gap?: number;
    /** Spec 3.5 delivery: endpoint, key, subject, messages, configured flag. */
    act?: string;
    key?: string;
    subj?: string;
    ok?: string;
    err?: string;
    cfg?: 1;
    /** Spec 3.10 routed destinations: name, endpoint, field names, web3forms flag. */
    dst?: {
        n: string;
        u: string;
        f: string[];
        w?: 1;
    }[];
    /** Stable per-page form index; pairs the canvas form with its mirror status line. */
    fid?: number;
    /** Runtime submit state: 1 sending, 2 sent, 3 error (set by the runtime). */
    st?: number;
    msg?: string;
    /** Spec 3.11 wizard: step groups + labels (c holds non-step children). */
    wiz?: 1;
    steps?: {
        label: string;
        c: SceneNode[];
    }[];
    prevL?: string;
    nextL?: string;
} & IxFields) | ({
    t: "vid";
    src: string;
    fo?: number;
    poster?: string;
    lb?: 1;
    onview?: 1;
    title?: string;
    aud?: 1;
} & IxFields) | ({
    /**
     * Live-Data content binding (spec 3.12): c carries the
     * snapshot rows as stack boxes (what the mirror and the
     * proof tokens read); tpl carries one template row with
     * {field} placeholders intact, and lv the refresh wiring
     * the runtime uses to rebuild c from fresh rows.
     */
    t: "bind";
    table: string;
    bid: string;
    c: SceneNode[];
    tpl?: SceneNode[];
    rows?: LiveRow[];
    f?: {
        n: string;
        ty: string;
        rq: boolean;
        ch?: string[];
    }[];
    lv?: {
        u: string;
        k?: string;
        f: {
            n: string;
            ty: string;
            rq: boolean;
            ch?: string[];
        }[];
        rf: number;
        em: string;
    };
} & IxFields) | {
    t: "quote";
    x: string;
    attr: string;
} | {
    t: "spacer";
    h: number;
} | {
    t: "plugin";
    html: string;
    ops: SceneNode[];
    c: SceneNode[];
} | ({
    /** TABS (spec 3.6): tab bar + panels; act = initially selected tab (0-based). */
    t: "tabs";
    id: string;
    tabs: {
        label: string;
        c: SceneNode[];
    }[];
    act: number;
    fo?: number;
    /** Spec 3.11 auto-advance interval ms. */
    auto?: number;
} & IxFields) | ({
    /** ACCORDION (spec 3.6): open = initially open item (0-based, -1 = none). */
    t: "acc";
    id: string;
    items: {
        title: string;
        c: SceneNode[];
    }[];
    multi?: 1;
    open: number;
    fo?: number;
} & IxFields) | ({
    /** MODAL (spec 3.6): zero flow height; drawn as an overlay while open. */
    t: "modal";
    id: string;
    title: string;
    close: string;
    c: SceneNode[];
    fo?: number;
    /** Focus-order index of the close button (after content controls). */
    cfo?: number;
} & IxFields) | ({
    /** COUNTDOWN (spec 3.6): fb = static fallback token text. */
    t: "dyn";
    k: "count";
    target: string;
    label: string;
    done: string;
    fb: string;
} & IxFields) | ({
    /** OPENHOURS (spec 3.6): fb = static fallback token text. */
    t: "dyn";
    k: "hours";
    hours: string;
    open: string;
    closed: string;
    fb: string;
} & IxFields) | ({
    /** COUNTER (spec 3.11): fb = final formatted text (mirror token). */
    t: "dyn";
    k: "counter";
    v: number;
    dec: number;
    pre: string;
    suf: string;
    dur: number;
    label: string;
    fb: string;
} & IxFields) | ({
    /** STEPS (spec 3.11): numbered process steps. */
    t: "steps";
    items: {
        title: string;
        c: SceneNode[];
    }[];
    fo?: number;
} & IxFields) | ({
    /** MOSAIC (spec 3.11): asymmetric image grid. */
    t: "mosaic";
    tiles: {
        src: string;
        alt: string;
        cap: string;
        vars?: [string, number][];
        nw?: number;
        nh?: number;
    }[];
} & IxFields) | ({
    /** CONSENT (spec 3.11): fixed banner overlay. */
    t: "consent";
    text: string;
    accept: string;
    refuse: string;
    privacy?: string;
    c: SceneNode[];
    fo?: number;
} & IxFields) | ({
    /** BACKTOTOP (spec 3.11): fixed button overlay. */
    t: "top";
    label: string;
    fo?: number;
} & IxFields) | {
    /** Kelik Data panel (spec 3.3): reserves layout space; a DOM
     * panel overlays the region and the data runtime mounts in it. */
    t: "data";
    table: string;
    view: "table" | "form" | "stats" | "call" | "pay" | "shop";
    title: string;
    note: string;
    /** Field labels in schema order (static text). */
    labels: string[];
    /** Form fields for the panel skeleton (form view only). */
    fields: {
        n: string;
        ty: string;
        rq: number;
        rl?: string;
    }[];
    /** Submit button text (form) or loading line (table). */
    tail: string;
    ed?: 1;
    sub?: string;
    /** Supabase realtime (spec 3.7). */
    lv?: 1;
    /** ROWCALL action name + label (spec 3.7). */
    rc?: string;
    rcl?: string;
    /** FILTER "field=value" (spec 3.7). */
    fl?: string;
    /** View query (spec 3.8): JOIN pairs, PAGE size, SEARCH fields, SORT. */
    jn?: string;
    pg?: string;
    sr?: string;
    so?: string;
    /** DATASTATS (spec 3.8): SUM fields, stat keys, backend marker. */
    sm?: string;
    sk?: string[];
    be?: string;
    /** CALL action name + params (spec 3.7, view "call"). */
    act?: string;
    prm?: Record<string, string>;
    /** PAYBUTTON static href + runtime attrs (spec 3.7, view "pay"). */
    href?: string;
    /** SHOP panel HTML (spec 3.17, view "shop"): compiler-rendered. */
    shopHtml?: string;
    pl?: string;
    pa?: string;
    po?: string;
    /** Reserved height (px). */
    h: number;
};
/** One text style: size, colour, align, line-height ×, letter-spacing px, transform code, weight code, margins. */
export interface TextStyle {
    s: number;
    c: string;
    a: string;
    lh: number;
    ls: number;
    tr: number;
    w: number;
    mt: number;
    mb: number;
    /** Spec 3.4: font family override (e.g. a display face for headings). */
    f?: string;
    /** Spec 3.4: fluid size clamp [minPx, vw, maxPx]. */
    cl?: [number, number, number];
    /** Spec 3.4: letter-spacing em factor (scales with size). */
    lse?: number;
    /** Spec 3.4: outline-only text stroke ("2px #0b4fc0"). */
    stk?: string;
    /** Spec 3.4 coverage: italic, small-size override, nowrap, ellipsis. */
    it?: number;
    szS?: number;
    nwr?: number;
    ell?: number;
    hide?: string;
}
export interface Theme {
    bg: string;
    fg: string;
    font: string;
    base: number;
    align: string;
    /** Content column max-width (STYLE WIDTH, spec 3.0; default 860). */
    cw: number;
    btnBg: string;
    btnFg: string;
    btnR: number;
    btnDark: string;
    link: string;
    h1: TextStyle;
    h2: TextStyle;
    h3: TextStyle;
    p: TextStyle;
    /** TEXT leaf style (falls back to the paragraph style). */
    tx: TextStyle;
    /** CODE box: monospace family, size, background, text colour. */
    mono: string;
    codeS: number;
    codeBg: string;
    codeFg: string;
    /** SECTION band (empty string = no band). */
    secBg: string;
    secFg: string;
    secR: number;
    /** HEADER band (empty string = no band). */
    hdrBg: string;
    hdrFg: string;
    /** FOOTER band (spec 3.10.1); absent when no FOOTER rule paints one. */
    ftrBg?: string;
    ftrFg?: string;
    /** SIDEBAR column. */
    sbBg: string;
    sbFg: string;
    sbW: number;
    /** Spec 3.4: content-column side gutter (px; default 24). */
    gut: number;
    /** Spec 3.4: trailing box spacing (px); -1 = legacy rhythm. */
    spc: number;
    /** Spec 3.4 LINK rule metrics (nav links + plain link rows). */
    linkS: number;
    linkW: number;
    linkLh: number;
    linkMb: number;
    /** Spec 3.4 LINK UNDERLINE: 1 = underline plain links (legacy), 0 = none. */
    linkU: number;
    navAct: string;
    /** Spec 3.4 HEADER rule: fixed band height (0 = auto), bottom border, backdrop blur. */
    hdrH: number;
    hdrBd: string;
    hdrBlur: number;
    /** Spec 3.4 brand wordmark style from the HEADER rule. */
    brand: {
        s: number;
        lh: number;
        ls: number;
        lse: number;
        w: number;
        f: string;
    };
    /** Spec 3.4 CALLBAR metrics. */
    cbR: number;
    cbS: number;
}
/** One keyboard-focusable region, in reading order. */
export interface FocusEntry {
    kind: "link" | "button" | "input" | "video";
    label: string;
}
/**
 * The page's keyboard focus order: every interactive scene node
 * (link, button, input, video) in document (reading) order. The
 * runtime sorts its hit regions by the `fo` index assigned here, so
 * Tab traversal follows this sequence regardless of layout quirks
 * (sidebar columns, header bands).
 */
export declare function focusOrder(scene: readonly SceneNode[]): FocusEntry[];
/** Build the scene tree, appending the proof badge as a footer link. */
export declare function buildScene(ast: ProgramNode, registry?: PluginRegistry, badgeText?: string | null, assets?: AssetManifest): SceneNode[];
/**
 * Build the scene tree for an edit-mode page (spec 2.1): text nodes
 * carry `e` box ids and the returned span map points each id at
 * its string literal in `source`. Without `source`, behaves
 * exactly like buildScene (no `e` fields, empty span map).
 */
export declare function buildSceneWithEdit(ast: ProgramNode, registry?: PluginRegistry, badgeText?: string | null, source?: string, assets?: AssetManifest, live?: {
    config?: LiveProjectConfig | null;
    snapshots?: Record<string, LiveRow[]>;
}): {
    scene: SceneNode[];
    spans: EditSpan[];
};
/** Visible-text tokens of a scene, in drawing order (proof hashing). */
export declare function sceneVisibleTokens(scene: readonly SceneNode[]): string[];
/** Which contrast pairs a scene needs (proof a11y checks). */
export declare function sceneContrastFlags(scene: readonly SceneNode[], theme: Theme): ContrastFlags;
/** Resource URLs referenced by a scene (image/video sources). */
export declare function sceneResourceUrls(scene: readonly SceneNode[]): string[];
export interface CanvasBuildOptions {
    badgeText?: string | null;
    proofJson?: string;
    /** Click-to-Edit (spec 2.1): embed source + span map + edit runtime. */
    edit?: {
        source: string;
        file?: string;
    } | null;
    /** Asset manifest (spec 3.6): responsive variants for scene images. */
    assets?: AssetManifest;
    /** Live-Data (spec 3.12): project config + build-fetched snapshots. */
    live?: {
        config?: LiveProjectConfig | null;
        snapshots?: Record<string, LiveRow[]>;
    };
    pagePath?: string;
    liveApiUrl?: string;
}
/** Assemble the canvas-target document (proof payloads inserted verbatim). */
export declare function assembleCanvas(ast: ProgramNode, registry?: PluginRegistry, options?: CanvasBuildOptions): {
    doc: string;
    scene: SceneNode[];
    theme: Theme;
    mirror: string;
    parts: Record<string, number>;
    spans: EditSpan[];
};
/** Full canvas-target generation: document + proof record + byte parts. */
export declare function generateCanvasFull(ast: ProgramNode, registry?: PluginRegistry, budgetBytes?: number | null, edit?: {
    source: string;
    file?: string;
} | null, assets?: AssetManifest, requestBudgetLimit?: number | null, live?: {
    config?: LiveProjectConfig | null;
    snapshots?: Record<string, LiveRow[]>;
}, localAssetBytes?: number, pagePath?: string, liveApiUrl?: string): AssembledDocument & {
    spans: EditSpan[];
};
export declare function generateCanvas(ast: ProgramNode, registry?: PluginRegistry): string;
