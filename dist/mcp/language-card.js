/**
 * Kelik MCP language card (spec 3.10): the compact, complete brief an
 * AI agent needs to author valid Kelik. Generated from the same
 * grammar tables the semantic analyzer uses (src/grammar.ts), so the
 * card can never drift from the compiler. Served by the
 * `kelik_grammar` MCP tool and as the `kelik://grammar` resource.
 */
import { buildGrammarJson, COMPILER_VERSION, SPEC_VERSION } from "../grammar.js";
function propLine(p) {
    const bits = [p.name];
    if (p.required)
        bits.push("(required)");
    if (p.values && p.values.length > 0)
        bits.push(`one of: ${p.values.join(" | ")}`);
    if (p.description)
        bits.push(`— ${p.description}`);
    return bits.join(" ");
}
function commandLine(c) {
    const lines = [`${c.name} [${c.kind}]${c.description ? ` — ${c.description}` : ""}`];
    for (const p of c.props)
        lines.push(`  prop ${propLine(p)}`);
    if (c.children && c.children.length > 0)
        lines.push(`  children: ${c.children.join(", ")}`);
    lines.push(`  example: ${c.example.replace(/\n/g, "\\n")}`);
    return lines.join("\n");
}
/** Rules an agent must follow that are not visible from the tables alone. */
export const LANGUAGE_RULES = [
    "Line-oriented: one command per line. Blocks close with END (named END BODY also works). Strings are double-quoted; escapes \\\" \\\\ \\n. // starts a comment. Keywords are case-insensitive — write UPPERCASE. Numbers and sizes must be quoted strings (\"16px\", \"44px\").",
    "Start every file with `// kelik: 3.10`. Exactly one PAGE per file. Inside PAGE, each of HEAD / STYLE / BODY / SCRIPT / BUSINESS / STYLES appears at most once, in any order; BODY is required.",
    "Targets: html (default, semantic HTML/CSS, zero JS unless an action needs it) or canvas (canvas-drawn with a semantic mirror). Set per page with HEAD TARGET \"html\"|\"canvas\", or per compile call.",
    "HEAD props: TITLE, DESCRIPTION, LANGUAGE, AUTHOR, BUDGET (byte cap, e.g. \"30kb\"), BADGE, TARGET, EDIT (boolean), ANALYTICS (GA4 id \"G-…\"), CANONICAL, OGIMAGE.",
    "STYLE: page-global style props apply to the whole page; an element keyword line (H1, BUTTON, …) opens a rule closed by END. Page-level WIDTH sets the content column (480–1600px, default 860). Containers accept leading instance props before their first child, overriding the element rule for that instance only.",
    "Full-bleed bands: a page-flow HEADER/SECTION/FOOTER with BACKGROUND or BACKGROUNDIMAGE bleeds edge-to-edge; content stays in the WIDTH column. Nest in a DIV for an inset box.",
    "Never invent prices, reviews, ratings or facts. Missing business data must be left out or marked as a TODO for the owner — the compiler and engine enforce honesty by design.",
    "Diagnostics are structured: every problem has a stable KL code, a 1-based span, and usually a machine-applicable fix (text edits). Apply fixes, recompile, repeat — that is the repair loop. Never ship output when any error-severity diagnostic exists: compile returns output null in that case.",
    "Budgets (3.20 speed budget): HEAD BUDGET caps TOTAL page weight — document bytes plus measured local subresources (images, fonts, CSS url()s, video) and asset-manifest variant bytes; external files count toward HEAD REQUESTS (distinct subresource URLs), not bytes. Over-budget is a compile error naming the largest contributors (KL3022 bytes, KL3023 near-limit warning, KL3085 requests naming the URLs; no output, stats still measured). A local file the build cannot measure fails KL3022 when a BUDGET is set — never silently counted as zero. The proof record carries the weight claim and kelik_verify recomputes it; kelik_proof_report renders a shareable report page of every recomputed claim. The only opt-out is explicit: BUDGET \"100KB\" RELAXED \"reason\" (or standalone BUDGET RELAXED \"reason\" against the project default) — the reason is recorded in the proof and verify honours it. Aim for small pages: a plain page compiles to ~2.5 KB.",
    "Forms: FORM blocks with FIELD lines; ACTION \"SUBMIT_FORM\" on the submit BUTTON. Forms can post to Web3Forms (kelik.json forms.web3formsKey) or any https endpoint. A form without a configured endpoint reports honestly that it is not connected — never fake success.",
    "Form destinations (checked routing): declare DESTINATION \"crm\" \"https://hooks.example.com/crm\" (or \"web3forms\") on the FORM and route each INPUT with SEND \"crm\" (comma-separated for several; \"action\" names the ACTION endpoint). Once any DESTINATION or SEND exists, every collected field must SEND to a declared destination — unrouted fields (KL3089) and undeclared endpoints (KL3090) are compile errors. The runtime posts each destination only its routed fields; the proof records destinations and verify recomputes them. Legacy ACTION-only forms keep working unchanged.",
    "Typed DATA: declare FIELD \"price\" NUMBER REQUIRED (types TEXT, NUMBER, BOOL, DATE, MONEY, EMAIL, TEL, URL, IMAGE, CHOICE/ENUM \"a,b,c\", RELATION, PASSWORD, OWNER) and seed rows with RECORD blocks (\"field\" \"value\" lines, TRUE/FALSE for BOOL). Every RECORD value and every field use (SEARCH, SORT, FILTER, JOIN, DATASTATS SUM) is type-checked at compile time (KL3077–KL3083). RECORDs seed the table on kelik db create. DATA without FIELDs still compiles but warns (KL3080).",
    "Strict values: colours must be valid (#RGB/#RGBA/#RRGGBB/#RRGGBBAA, rgb()/rgba()/hsl()/hsla() with valid components, CSS named colours) — KL3093 otherwise, with a nearest-valid fix. Sizes must use px, %, em, rem, vw, vh, ch (or clamp/auto/fit where the prop allows) — invalid units like \"17pixels\" are KL3026 with a fix. Local .html links are checked against the project's pages (KL3094 error in project builds; KL3095 warning when a single file cannot verify the target).",
    "Multi-page projects: kelik.json declares pages, layouts, tokens and styles. The shared layout (main) is the one header/footer for the whole website and wraps every page automatically in a project build; LAYOUT \"none\" hides it on one page explicitly; INCLUDE pulls partials; TOKEN references design tokens from kelik.json. Pass the whole file map to kelik_compile to build a project.",
    "Accessibility is checked, not optional: contrast, alt text (BGALT for background images), 44px tap targets, heading order and form labels are diagnosed. The proof record carries an a11y section (alt, headings, contrast, tap-targets, form-labels per-check results) that kelik_verify recomputes from the emitted document — a tampered or missing a11y section fails verify. Fix warnings too — QA treats them as findings.",
    "Determinism: same source + same options → byte-identical output, proof record included. Every compiled page embeds a proof record; kelik_verify recomputes it claim by claim.",
    "Effects (spec 3.11): EFFECT PARTICLES|REVEAL|PARALLAX|GRADIENT inside SECTION/HEADER/FOOTER/DIV decorate the host behind its content (aria-hidden, pointer-events none). PARTICLES COUNT is budgeted (default 90, max 160 per effect, 320 per page; over-budget is KL3102 unless RELAXED \"reason\"), SPEED slow|normal|fast, LINKED draws connecting lines. REVEAL [WORDS] [STAGGER ms] fades children in on scroll (WORDS = word-by-word on headings/paragraphs). PARALLAX DEPTH 0..1 moves the decorative layer. GRADIENT FROM/TO/ANGLE animates a background gradient and is contrast-checked (KL3108). All effects are disabled under prefers-reduced-motion and content is fully visible with no JS — effects can never hide content or shift layout.",
    "Shop (language constructs, spec 3.19): SHOP \"id\" with CURRENCY/CURRENCYCODE/COUNTRY/WHATSAPP/STRIPE (buy.stripe.com link)/PAYPAL/COD TRUE/ORDERS+AUTH+REVIEWS+DOWNLOADS+REFUNDS+MAIL+ABANDONED https merchant-backend endpoints/ACCOUNTS TRUE/TAXINCLUDED/TAXDISPLAY, holding PRODUCT \"sku\" blocks (simple/variable/grouped/external, SALEPRICE window, CATEGORIES/TAGS, WEIGHT grams, SHIPPINGCLASS/TAXCLASS/TAXSTATUS, VIRTUAL/DOWNLOADABLE+DOWNLOAD file id, RELATED/UPSELL/CROSSSELL, ATTRIBUTE \"Size\" VALUES + VARIATION \"sku\" OPTIONS \"Size=M\" with own PRICE/STOCK/PHOTO), DISCOUNT \"CODE\" (PERCENT or AMOUNT + EXPIRES/MINSPEND/USAGELIMIT/PRODUCTS/CATEGORIES/FREESHIPPING), SHIPPING \"id\" (zone, TYPE flat/free/pickup/weight, COUNTRIES/POSTCODES, PRICE/FREEOVER/PERKG/CLASS+CLASSFEE), TAX \"id\" (CLASS, RATE percent, COUNTRIES, COMPOUND, ONSHIPPING), CHECKOUTFIELD \"id\" and FXRATE \"USD\" (merchant display rate; charging stays base currency). Guarantees KL3160-KL3172: shown price = charged price per variation, per-variation stock 0 unorderable, integer-exact totals incl. shipping+tax, downloadable needs DOWNLOADS endpoint, no checkout route fails, secret keys rejected. Card data and customer data never touch Kelik; money goes direct to the merchant. Visual shop management (products/orders/refunds/customers/reports/reviews, team owner/editor/viewer) is the CMS/Studio layer built on this language; customer accounts optional, guest checkout always.",
    "FitLab interaction pack (spec 3.11): COUNTER \"9.7\" SUFFIX \"/10\" LABEL \"…\" counts up on view (final value in HTML). FORM STEPS with STEP \"Label\" blocks = multi-step wizard (INPUT TYPE \"PILLS\" OPTIONS \"A|B|C\" for pill multi-select; submit BUTTON ACTION \"SUBMIT_FORM\" in the last STEP; no-JS = one long form). TABS AUTO 5000 auto-advances with a progress line (pauses on hover/focus/reduced-motion). CAROUSEL PEEK shows the next slide peeking (finite, arrows disable at the ends); CAROUSEL CONTROLS \"overlay\" puts arrows/dots over the slides (default \"below\"). SECTION FULLBLEED \"true\" spans the viewport width out of the content column (inner stays in the column unless PADDING \"0\"). DIV CLASS \"row\" with DIV CLASS \"col-8 col-md-6 col-sm-12\" children is the default flex grid (row/col-1..12/col-md-*/col-sm-* need no STYLES definition). LIST MARKER \"traffic\" = red/amber/green cycling dots. NAV MEGA = full-screen overlay menu (DIV children are columns, FEATURED TRUE marks the featured card). VIDEO LIGHTBOX opens a dialog player; VIDEO ONVIEW autoplays muted in view. SECTION STICKY (or SPLIT TRUE) = sticky-split: first column sticks while the rest scrolls. DIV HOVERREVEAL TRUE with a CARDOVERLAY TRUE child reveals overlay content on hover/focus (touch shows it). STEPS/STEP = numbered process steps; MOSAIC with IMAGE children = asymmetric photo grid. CONSENT = cookie banner (analytics loads only after Accept); BACKTOTOP \"label\" = back-to-top button. Container VIDEOBG \"file.mp4\" VIDEOPOSTER \"poster.jpg\" = muted looping video hero (poster under reduced-motion; declare VIDEOBYTES for the 6 MB budget warning). DIV ONCLICK \"OPEN modal-id\" makes a whole card open a MODAL. Every widget has a no-JS fallback and proof/verify coverage.",
];
/** Build the full language card text (deterministic). */
export function buildLanguageCard() {
    const g = buildGrammarJson();
    const out = [];
    out.push(`# Kelik language card (compiler ${COMPILER_VERSION}, spec ${SPEC_VERSION})`);
    out.push("");
    out.push("## Rules");
    for (const r of LANGUAGE_RULES)
        out.push(`- ${r}`);
    out.push("");
    out.push("## Commands");
    for (const c of g.commands)
        out.push(commandLine(c));
    out.push("");
    out.push("## Style properties (STYLE globals, element rules, instance props)");
    for (const p of g.styleProps)
        out.push(`- ${propLine(p)}`);
    out.push("");
    out.push("## Head properties");
    for (const p of g.headProps)
        out.push(`- ${propLine(p)}`);
    out.push("");
    out.push("## Form properties");
    for (const p of g.formProps)
        out.push(`- ${propLine(p)}`);
    out.push("");
    out.push("## Business (schema.org) properties");
    for (const p of g.businessProps)
        out.push(`- ${propLine(p)}`);
    out.push("");
    out.push(`Actions: ${g.actions.join(", ")}`);
    out.push(`Input types: ${g.inputTypes.join(", ")}`);
    out.push(`Field types: ${g.fieldTypes.join(", ")}`);
    out.push(`Submit modes: ${g.submitModes.join(", ")}`);
    out.push(`Button variants: ${g.buttonVariants.join(", ")}`);
    out.push(`Shadow presets: ${g.shadowPresets.join(", ")}`);
    out.push(`Text transforms: ${g.textTransforms.join(", ")}`);
    out.push(`Image positions: ${g.imagePositions.join(", ")}`);
    out.push(`Business types: ${g.businessTypes.join(", ")}`);
    out.push(`Targets: ${g.targets.join(", ")} (default ${g.defaultTarget})`);
    out.push("");
    out.push("## Error codes");
    for (const e of g.errorCodes)
        out.push(`- ${e.code}: ${e.meaning}`);
    out.push("");
    out.push("## Minimal page");
    out.push("```");
    out.push(`// kelik: ${SPEC_VERSION}\nPAGE "Hello"\nHEAD\n    TITLE "Hello"\n    DESCRIPTION "A first Kelik page."\nEND HEAD\nBODY\n    MAIN\n        H1 "Hello"\n        P "Built with Kelik."\n    END\nEND BODY\nEND PAGE`);
    out.push("```");
    return out.join("\n");
}
//# sourceMappingURL=language-card.js.map