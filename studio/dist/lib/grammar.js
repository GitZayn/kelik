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
export const SPEC_VERSION = "3.20";
/** Compiler version (semantic versioning; 3.0.0 implements spec 3.0). */
export const COMPILER_VERSION = "3.20.69";
/** Output targets a page may declare with HEAD TARGET (spec 2.0). */
export const TARGETS = ["html", "canvas"];
/** Target used when neither --target nor HEAD TARGET is given (spec 2.0). */
export const DEFAULT_TARGET = "html";
/** Values allowed for BUTTON ACTION. */
export const ACTIONS = ["OPEN_CONTACT", "SUBMIT_FORM"];
/** Values allowed for INPUT TYPE. SELECT and TEXTAREA arrived in spec 3.4. */
export const INPUT_TYPES = [
    "TEXT",
    "EMAIL",
    "PASSWORD",
    "NUMBER",
    "TEL",
    "DATE",
    "TIME",
    "SELECT",
    "TEXTAREA",
    "PILLS",
];
/** Values allowed for a DATA FIELD type (spec 3.3; RELATION/OWNER spec 3.8; URL/IMAGE/ENUM spec 3.10 — SELECT/TEXTAREA are form-only). */
export const FIELD_TYPES = ["TEXT", "EMAIL", "PASSWORD", "NUMBER", "TEL", "DATE", "MONEY", "BOOL", "CHOICE", "ENUM", "URL", "IMAGE", "RELATION", "OWNER"];
/** ONDELETE behaviours for RELATION fields (spec 3.8). */
export const ONDELETE_MODES = ["RESTRICT", "CASCADE", "SETNULL"];
/** PERMIT actors that are not role names (spec 3.8). */
export const PERMIT_ACTORS = ["public", "authenticated", "owner-row"];
/** Values allowed for DATA / DATAFORM SUBMIT (spec 3.3). */
export const SUBMIT_MODES = ["direct", "pr", "queue"];
/** Values allowed for DATA REPO visibility (spec 3.3). */
export const REPO_VISIBILITIES = ["private", "public"];
/** Values allowed for ACCOUNT LOGIN (spec 3.3). */
export const LOGIN_MODES = ["github", "supabase", "api"];
/** Properties allowed inside HEAD. */
export const HEAD_PROPS = [
    { name: "TITLE", type: "string", required: false, description: "Page title (browser tab / search result title). Missing TITLE warns (KL3009)." },
    { name: "DESCRIPTION", type: "string", required: false, description: "Meta description for search engines." },
    { name: "LANGUAGE", type: "string", required: false, description: "Page language, e.g. \"English\"." },
    { name: "AUTHOR", type: "string", required: false, description: "Page author." },
    { name: "FAVICON", type: "string", required: false, description: "Site icon (browser tab) image path or URL, e.g. \"assets/logo.png\". Emits <link rel=\"icon\">; without it browsers request /favicon.ico and 404. Layout HEAD applies site-wide." },
    { name: "BUDGET", type: "string", required: false, description: "Page-weight budget contract, e.g. \"20KB\" (decimal units: 1KB = 1000 bytes, 1MB = 1000000 bytes; KiB/MiB are binary). Compilation fails with KL3022 when total page weight exceeds the budget: document + responsive-image variant bytes + measured local files the page references (images, fonts, media; 3.20 — a referenced local file the build cannot measure also fails KL3022). The diagnostic names the largest contributors. KL3021 when the format is invalid. A kelik.json \"budget\" sets the project default; a page BUDGET overrides it. Spec 3.10: append RELAXED \"reason\" (BUDGET \"20KB\" RELAXED \"hero video\") to downgrade an exceedance to warning KL3086 — the reason is recorded in the proof record; RELAXED without a reason is KL3088. BUDGET RELAXED \"reason\" alone relaxes the project default budget." },
    { name: "REQUESTS", type: "string", required: false, description: "Spec 3.10. External-request budget: the maximum number of distinct http(s) image/video URLs the page may load, e.g. REQUESTS \"3\". Compilation fails with KL3085 when the emitted page makes more external requests (the proof record's requests count); an invalid format is KL3087. Append RELAXED \"reason\" to downgrade an exceedance to warning KL3086 with the reason recorded in the proof. A kelik.json \"requestBudget\" sets the project default; a page REQUESTS overrides it." },
    { name: "BADGE", type: "boolean", required: false, description: "TRUE renders a small footer badge (\"Built with Kelik · {size} · verified\") linking to the Kelik commands page. Default FALSE; zero output cost when absent." },
    { name: "TARGET", type: "string", required: false, values: ["html", "canvas"], description: "Output target for this page: \"html\" (semantic HTML/CSS, the default since spec 2.0) or \"canvas\" (canvas-drawn page with semantic mirror and Reader view). The CLI --target flag overrides it; a kelik.json \"target\" overrides it in project builds. Any other value is error KL3024." },
    { name: "EDIT", type: "boolean", required: false, description: "TRUE enables Click-to-Edit mode (spec 2.1): the page compiles to an editable canvas page (page.edit.html) where clicking text edits it in place and Save downloads the updated .kelik source. Edit mode selects the canvas target, overriding TARGET \"html\" (the CLI prints a note). The CLI --edit flag enables it for one compile. Default FALSE; zero output cost when absent." },
    { name: "ANALYTICS", type: "string", required: false, description: "Spec 3.5. Analytics provider: a Google Analytics 4 measurement ID, e.g. \"G-ABC123XYZ\", or \"vercel\" for Vercel Web Analytics + Speed Insights (first-party deferred scripts at /_vercel/insights/script.js and /_vercel/speed-insights/script.js, cookieless; enable both in the Vercel dashboard). Emits the standard snippet in both targets and records an analytics proof claim. Anything else is KL3042. Note: gtag sets cookies; add your own consent handling if your jurisdiction requires it." },
    { name: "CANONICAL", type: "string", required: false, description: "Spec 3.9. The page's canonical absolute https URL, e.g. \"https://kelik.zee-developers.co.uk/forms.html\". Emits <link rel=\"canonical\"> plus Open Graph and Twitter tags derived from TITLE, DESCRIPTION and OGIMAGE, in both targets. Anything that is not an absolute https URL is KL3042." },
    { name: "OGIMAGE", type: "string", required: false, description: "Spec 3.9. Absolute https URL of the social-share image, emitted as og:image / twitter:image when CANONICAL is present. Anything that is not an absolute https URL is KL3042." },
    { name: "LINK", type: "string", required: false, description: "Spec 3.20.4. Repeatable custom head link: LINK \"alternate\" \"https://example.com/feed.xml\" \"application/rss+xml\" (rel, href, optional MIME type). rel must be allowlisted (canonical, alternate, author, help, license, next, prev, search, me, webmention, pingback, dns-prefetch, preconnect, icon, apple-touch-icon, manifest, amphtml, archives, bookmark, tag); stylesheet/import/script-bearing rels are refused. href must be absolute https without credentials. A second canonical (with CANONICAL or another LINK) is refused. Invalid entries are KL3176. In a layout HEAD the links apply site-wide; a page LINK with the same rel+href overrides." },
    { name: "META", type: "string", required: false, description: "Spec 3.20.4. Repeatable custom meta tag: META \"name:robots\" \"index,follow\" or META \"property:og:locale\" \"en_GB\" (a bare key is a name; og:/twitter:/article: keys are properties). For SEO and site-verification tags. charset/viewport/refresh are reserved/refused; duplicate keys are refused; content is plain text up to 500 chars. Invalid entries are KL3176. Layout HEAD = site-wide, page wins per key." },
    { name: "FOOTERLINK", type: "string", required: false, description: "Spec 3.20.4. Repeatable footer link: FOOTERLINK \"Privacy\" \"https://example.com/privacy\" — https, mailto:, tel: or site-relative hrefs only. Rendered in a footer nav at the end of the page (external links rel=noopener). Invalid entries are KL3176. Layout HEAD = site-wide." },
    { name: "FOOTERTEXT", type: "string", required: false, description: "Spec 3.20.4. Repeatable plain-text footer line (copyright, address), escaped — never raw HTML. Up to 300 chars. Invalid entries are KL3176. Layout HEAD = site-wide." },
    { name: "GLOBALCSS", type: "string", required: false, description: "Site-wide custom CSS, one CSS line per GLOBALCSS prop (repeatable). Written by Studio (Appearance → Customizer / Global Styles → Global custom CSS) into the layout HEAD when the site has a layout, otherwise every page HEAD; a page set replaces the layout set. Emitted verbatim after Kelik's generated CSS on every compiled page, so it overrides the default container/flex/col utilities. @import, external url()s, javascript:/vbscript:/data:text/html URLs, expression()/behavior/-moz-binding, markup and secret-key shapes are refused (KL3183); the proof record claims it unverified (bytes + hash)." },
    { name: "PUBLISHED", type: "string", required: false, description: "Spec 3.13. Article publication date as an ISO date or datetime (\\\"2026-12-11\\\" or \\\"2026-12-11T09:00:00Z\\\"). Emits article:published_time (with og:type article) and a schema.org BlogPosting JSON-LD block built from TITLE, DESCRIPTION, AUTHOR, CANONICAL and OGIMAGE, in both targets. A malformed date is KL3131. Kelik Studio's blog writes this on every post page." },
];
/** Values allowed for BUSINESS TYPE (spec 3.5): schema.org types. */
export const BUSINESS_TYPES = [
    "LocalBusiness",
    "DrivingSchool",
    "ProfessionalService",
    "Store",
    "Restaurant",
    "HealthAndBeautyBusiness",
    "ExerciseGym",
    "HomeAndConstructionBusiness",
    "AutomotiveBusiness",
    "EducationalOrganization",
    "MedicalBusiness",
    "LegalService",
    "RealEstateAgent",
];
/** Properties allowed inside BUSINESS (spec 3.5). */
export const BUSINESS_PROPS = [
    { name: "NAME", type: "string", required: true, description: "Business name for schema.org LocalBusiness JSON-LD (KL3042 when missing)." },
    { name: "TYPE", type: "string", required: false, values: [...BUSINESS_TYPES], description: "schema.org @type (default \"LocalBusiness\"). Other values are KL3042." },
    { name: "PHONE", type: "string", required: false, description: "Contact telephone, e.g. \"+44 7700 900123\" (KL3042 when malformed)." },
    { name: "AREA", type: "string", required: false, description: "Areas served, comma-separated, e.g. \"Luton, Dunstable\" → schema.org areaServed list." },
    { name: "HOURS", type: "string", required: false, description: "Opening hours in schema.org shorthand, e.g. \"Mo-Fr 08:00-20:00\" → openingHours." },
    { name: "PRICE", type: "string", required: false, description: "Price range, e.g. \"££\" → priceRange." },
    { name: "URL", type: "string", required: false, description: "Canonical business URL (KL3003 scheme policy applies)." },
    { name: "EMAIL", type: "string", required: false, description: "Contact email (KL3042 when malformed)." },
];
/** FORM delivery properties (spec 3.5), written as leading FORM prop lines. */
export const FORM_PROPS = [
    { name: "ACTION", type: "string", required: false, description: "Where the form delivers (spec 3.5): \"web3forms\" (preset for api.web3forms.com) or an https:// endpoint URL (http://localhost allowed for local testing). The generated page POSTs JSON with fetch, shows success only on a 2xx response, and includes a honeypot field bots fill and humans never see. A FORM without ACTION does not deliver enquiries and warns KL3041." },
    { name: "KEY", type: "string", required: false, description: "Web3Forms access key (public by design — it ships in the page like every Web3Forms form). May instead come from kelik.json \"forms.web3formsKey\". Missing or placeholder keys warn KL3041 and the form refuses to send with an honest configuration message." },
    { name: "SUBJECT", type: "string", required: false, description: "Email subject sent with Web3Forms submissions." },
    { name: "SUCCESS", type: "string", required: false, description: "Message shown after a confirmed (2xx) submission. Default: \"Thank you! Your message has been received.\"" },
    { name: "ERROR", type: "string", required: false, description: "Message shown when delivery fails. Default: \"Sorry — your message could not be sent. Please try again or contact us directly.\"" },
    { name: "DESTINATION", type: "string", required: false, description: "Spec 3.10. A named delivery destination: DESTINATION \"crm\" \"https://hooks.example.com/crm\" (or DESTINATION \"email\" \"web3forms\"). Repeatable. Declaring destinations switches the form to checked routing: every INPUT must carry SEND \"name,…\" naming declared destinations — a field sent nowhere is KL3089, a field sent to an undeclared destination is KL3090, and a malformed/duplicate DESTINATION is KL3091. The runtime POSTs each destination only its SEND fields. ACTION remains the implicit destination \"action\" for forms that declare no DESTINATION." },
    { name: "STEPS", type: "boolean", required: false, description: "Spec 3.11. \"true\" (or bare STEPS after the form title) turns the form into a multi-step wizard: STEP \"Label\" blocks group the fields, a progress indicator shows \"Step n of m\", Previous/Next buttons move between steps with per-step validation, and the submit button (inside the last STEP) sends everything. Without JavaScript the same form renders as one long form with every step visible. STEP blocks without STEPS, STEPS with fewer than two STEPs, and fields outside STEPs are KL3113. DESTINATION/SEND taint rules are unchanged." },
    { name: "NEXTLABEL", type: "string", required: false, description: "Spec 3.11. Wizard Next button text (default \"Next\")." },
    { name: "PREVLABEL", type: "string", required: false, description: "Spec 3.11. Wizard Previous button text (default \"Previous\")." },
];
/** Properties allowed inside STYLE and STYLE element rules. All optional strings. */
export const STYLE_PROPS = [
    { name: "BACKGROUND", type: "string", required: false, description: "Background color, e.g. \"#F5F8FC\"." },
    { name: "COLOR", type: "string", required: false, description: "Text color, e.g. \"#172B4D\"." },
    { name: "FONT", type: "string", required: false, description: "Font family, e.g. \"Arial\"." },
    { name: "SIZE", type: "string", required: false, description: "Font size, e.g. \"16px\". On a heading rule (H1/H2/H3) it may be a fluid CSS clamp such as \"clamp(41.6px,7vw,76.8px)\" (spec 3.4): the size then follows the viewport width between the two bounds." },
    { name: "RADIUS", type: "string", required: false, description: "Border radius, e.g. \"8px\", or per-corner \"24px 24px 0px 0px\" (top-left top-right bottom-right bottom-left; spec 3.4)." },
    { name: "PADDING", type: "string", required: false, description: "Inner spacing, e.g. \"12px\"." },
    { name: "MARGIN", type: "string", required: false, description: "Outer spacing, e.g. \"8px\"." },
    { name: "WIDTH", type: "string", required: false, description: "Width, e.g. \"100%\" or \"600px\". As a page-level STYLE property (spec 3.0) it sets the content column max-width instead: a px value between 480px and 1600px (default 860px; KL3026 outside that range). In an element rule or on a container it is that element's width; \"62ch\" (spec 3.4) measures 62 zero-glyphs of the box's font (CSS ch), and \"fit\" shrinks the box to its content, and \"full\" is the full container width; a custom px/% width centres the container/section." },
    { name: "HEIGHT", type: "string", required: false, description: "Height, e.g. \"auto\"." },
    { name: "ALIGN", type: "string", required: false, description: "Text alignment: \"left\", \"center\" or \"right\"." },
    { name: "WEIGHT", type: "string", required: false, description: "Font weight, e.g. \"bold\" or \"700\"." },
    { name: "BORDER", type: "string", required: false, description: "Border, e.g. \"1px solid #DDDDDD\" (style solid | dashed | dotted; spec 3.4)." },
    { name: "DISPLAY", type: "string", required: false, description: "Display mode, e.g. \"block\" or \"flex\"." },
    { name: "GAP", type: "string", required: false, description: "Gap between flex/grid children, e.g. \"16px\". On COLUMNS it sets the column gap (default 24px); on CAROUSEL the slide gap (default 18px)." },
    { name: "LINEHEIGHT", type: "string", required: false, description: "Line height, e.g. \"1.5\"." },
    { name: "STICKY", type: "string", required: false, description: "Spec 3.0. On HEADER (rule or instance): \"true\" pins the header band to the top of the viewport while the page scrolls (canvas: the band and its links stay fixed; HTML: position:sticky). \"false\" (default) scrolls normally. Spec 3.11: on SECTION, \"split\" (or bare SECTION STICKY) makes a sticky-split section (see SPLIT; KL3115 when malformed). Anywhere else it warns KL3025 and is ignored; other values are KL3010." },
    { name: "SHADOW", type: "string", required: false, description: "Spec 3.0. Box shadow for bands, cards, buttons and images: \"none\" (default), the presets \"card\" (strong, 0 12px 34px) or \"soft\" (0 6px 18px), or an explicit CSS shadow such as \"0 10px 28px rgba(226,35,26,0.35)\" (offset-x, offset-y, blur, optional spread, colour; spec 3.4). Anything else is KL3010." },
    { name: "LETTERSPACING", type: "string", required: false, description: "Spec 3.0. Letter spacing, e.g. \"2px\" or \"0.18em\" (KL3026 when malformed)." },
    { name: "TRANSFORM", type: "string", required: false, description: "Spec 3.0. Text transform: \"uppercase\", \"lowercase\", \"capitalize\" or \"none\" (KL3010 otherwise). Visual only — the mirror keeps the authored text." },
    { name: "BACKGROUNDIMAGE", type: "string", required: false, description: "Spec 3.0. Hero background image URL for a SECTION/HEADER/FOOTER/DIV (cover-cropped behind the band's content). Pair with OVERLAY and BGALT; a missing BGALT warns KL3027. The URL follows the §6.3 policy (KL3003)." },
    { name: "OVERLAY", type: "string", required: false, description: "Spec 3.0. Colour wash over a BACKGROUNDIMAGE: \"dark\" (rgba(0,0,0,0.45)), \"light\" (rgba(255,255,255,0.55)) or a CSS colour such as \"rgba(1,10,30,0.6)\" (KL3010 otherwise)." },
    { name: "MAPADDRESS", type: "string", required: false, description: "Address for an embedded map at the end of the section." },
    { name: "BGALT", type: "string", required: false, description: "Spec 3.0. Accessible description of a BACKGROUNDIMAGE, carried into the mirror and the HTML alt text exactly like an IMAGE ALT. Required in practice: BACKGROUNDIMAGE without BGALT warns KL3027." },
    { name: "MARGINTOP", type: "string", required: false, description: "Spec 3.0. Top margin, e.g. \"24px\"; negative values such as \"-70px\" overlap the previous element (KL3026 when malformed)." },
    { name: "MARGINBOTTOM", type: "string", required: false, description: "Spec 3.0. Bottom margin, e.g. \"24px\" (KL3026 when malformed)." },
    { name: "VISIBLE", type: "string", required: false, description: "Spec 3.0. On CAROUSEL: slides visible at once on wide screens, \"1\" to \"4\" (default \"1\"; narrow screens always show one). KL3010 outside that range." },
    { name: "GUTTER", type: "string", required: false, description: "Spec 3.4. Page-level STYLE property: the minimum side gutter of the content column, e.g. \"20px\" (default \"24px\"). With WIDTH \"1140px\" and GUTTER \"20px\" the content column matches a CSS container of max-width 1180px with 20px padding." },
    { name: "SPACING", type: "string", required: false, description: "Spec 3.4. Page-level STYLE property: trailing space the renderer adds after each box, image, button and pill, e.g. \"0px\" for exact CSS-style spacing driven only by margins and padding. Unset keeps the legacy rhythm (10–18px)." },
    { name: "RATIOS", type: "string", required: false, description: "Spec 3.4. On COLUMNS: column widths as a comma list of fr shares, fixed px widths or \"auto\" (natural content width), e.g. \"1.05fr,0.95fr\" or \"700px,412px\". Unset splits evenly." },
    { name: "VALIGN", type: "string", required: false, description: "Spec 3.4. On COLUMNS: vertical alignment of the columns against the tallest one: \"top\" (default), \"center\" or \"bottom\"." },
    { name: "JUSTIFY", type: "string", required: false, description: "Main-axis alignment of flex/grid children (CSS justify-content): \"start\" | \"center\" | \"end\" | \"space-between\" | \"space-around\" | \"space-evenly\". On COLUMNS with RATIOS \"auto,auto\", \"space-between\" pushes the first column to the left edge and the last to the right edge." },
    { name: "ANCHOR", type: "string", required: false, description: "Spec 3.4. On a DIV that follows another element: \"bottom\" overlays the box against the previous sibling's bottom edge (like a caption card over a photo), combined with ANCHOROFFSET and INSET. The overlay does not advance the flow." },
    { name: "ANCHOROFFSET", type: "string", required: false, description: "Spec 3.4. With ANCHOR \"bottom\": distance from the previous sibling's bottom edge to the overlay's bottom edge, e.g. \"16px\"." },
    { name: "INSET", type: "string", required: false, description: "Spec 3.4. With ANCHOR \"bottom\": left/right inset of the overlay inside the previous sibling, e.g. \"16px\"." },
    { name: "ASPECT", type: "string", required: false, description: "Spec 3.4. On IMAGE or CAROUSEL: width/height ratio for the cover crop, e.g. \"4/4.4\" or \"3/3.4\". The image fills its width and the height follows the ratio (CSS aspect-ratio)." },
    { name: "ASPECTMID", type: "string", required: false, description: "Spec 3.4. Like ASPECT, applied at viewport widths up to 1024px." },
    { name: "ASPECTSMALL", type: "string", required: false, description: "Spec 3.4. Like ASPECT, applied at viewport widths up to 760px." },
    { name: "POSITION", type: "string", required: false, description: "Spec 3.0/3.4. On IMAGE with a cover crop: \"top\", \"center\", \"bottom\", or exact CSS object-position percentages such as \"50% 62%\" (spec 3.4)." },
    { name: "ICON", type: "string", required: false, description: "Spec 3.4. On LINK or BUTTON: a named inline-SVG icon (facebook, instagram, tiktok, whatsapp, phone, mail, map-pin, star, google — the four-colour Google G) or the URL of a small icon image, drawn before the text. Pair with ICONSIZE." },
    { name: "ICONSIZE", type: "string", required: false, description: "Spec 3.4. Icon box size for ICON, e.g. \"17px\" (default \"17px\")." },
    { name: "MINWIDTH", type: "string", required: false, description: "Spec 3.4. On LINK or BUTTON: minimum pill/button width, e.g. \"200px\" (CSS min-width)." },
    { name: "SLIDEWIDTH", type: "string", required: false, description: "Spec 3.4. On CAROUSEL: fixed slide width, e.g. \"330px\"; slides scroll by one card and the next card peeks in. Unset divides the width by VISIBLE." },
    { name: "WRAP", type: "string", required: false, description: "Spec 3.4. On CAROUSEL: \"false\" stops at the first/last page instead of wrapping around (the end buttons disable). On a container: \"true\" lays children out as flex, wrapping to the next line; \"wrap-reverse\" wraps in reverse; \"false\" keeps one line (flex-wrap). Default \"true\" for CAROUSEL, \"false\" elsewhere." },
    { name: "DOTCOLOR", type: "string", required: false, description: "Spec 3.4. On CAROUSEL: inactive dot colour, e.g. \"rgba(255,255,255,0.25)\"." },
    { name: "DOTACTIVECOLOR", type: "string", required: false, description: "Spec 3.4. On CAROUSEL: active dot colour, e.g. \"#e8262f\"." },
    { name: "BTNBACKGROUND", type: "string", required: false, description: "Spec 3.4. On CAROUSEL: prev/next button background colour." },
    { name: "BTNBORDER", type: "string", required: false, description: "Spec 3.4. On CAROUSEL: prev/next button border, e.g. \"1px solid rgba(255,255,255,0.14)\"." },
    { name: "TRACKPAD", type: "string", required: false, description: "Spec 3.4. On CAROUSEL: space above the slides inside the track, e.g. \"6px\"." },
    { name: "RESULTCOLOR", type: "string", required: false, description: "Spec 3.4. On CAROUSEL: structured-caption RESULT line colour." },
    { name: "METACOLOR", type: "string", required: false, description: "Spec 3.4. On CAROUSEL: structured-caption DATE line colour." },
    { name: "TAGBACKGROUND", type: "string", required: false, description: "Spec 3.4. On CAROUSEL: structured-caption TAG pill background." },
    { name: "TAGBORDER", type: "string", required: false, description: "Spec 3.4. On CAROUSEL: structured-caption TAG pill border." },
    { name: "TAGCOLOR", type: "string", required: false, description: "Spec 3.4. On CAROUSEL: structured-caption TAG pill text colour." },
    { name: "NAME", type: "string", required: false, description: "Spec 3.4. On SLIDE: structured caption name line (with RESULT, DATE, TAG). On INPUT it stays the field label." },
    { name: "RESULT", type: "string", required: false, description: "Spec 3.4. On SLIDE: structured caption result line under NAME." },
    { name: "DATE", type: "string", required: false, description: "Spec 3.4. On SLIDE: structured caption date text (left of the meta row)." },
    { name: "TAG", type: "string", required: false, description: "Spec 3.4. On SLIDE: structured caption tag pill text (right of the meta row)." },
    { name: "OPTIONS", type: "string", required: false, description: "Spec 3.4. On INPUT TYPE \"SELECT\": choices separated by \"|\", e.g. \"Luton|Dunstable|Other\"." },
    { name: "LABELSIZE", type: "string", required: false, description: "Spec 3.4. On INPUT: field label font size, e.g. \"14.72px\"." },
    { name: "MARKER", type: "string", required: false, values: ["bullet", "check", "traffic"], description: "Spec 3.4. On LIST: \"check\" draws check circles instead of bullets (MARKERCOLOR recolours them, e.g. pink on one price card and blue on the next); \"traffic\" draws coloured dot markers cycling red, amber, green (the why-choose list pattern). \"bullet\" (default) keeps plain bullets." },
    { name: "MARKERCOLOR", type: "string", required: false, description: "On LIST MARKER \"check\": tick circle colour as #RRGGBB, e.g. \"#E91E63\" pink or \"#1565C0\" blue. Default green." },
    { name: "STROKE", type: "string", required: false, description: "Spec 3.4. On TEXT or a heading style: outline-only text, e.g. \"2px #0b4fc0\" (CSS -webkit-text-stroke with transparent fill)." },
    { name: "GLOW", type: "string", required: false, description: "Spec 3.4. On a card DIV: a radial glow clipped to the card's top-right corner, e.g. \"rgba(43,127,255,0.35)\"." },
    { name: "BORDERLEFT", type: "string", required: false, description: "Spec 3.4. Left border only, e.g. \"1px solid rgba(255,255,255,0.07)\" (CSS border-left)." },
    { name: "BORDERRIGHT", type: "string", required: false, description: "Spec 3.4. Right border only (CSS border-right)." },
    { name: "BORDERTOP", type: "string", required: false, description: "Spec 3.4. Top border only (CSS border-top)." },
    { name: "BORDERBOTTOM", type: "string", required: false, description: "Spec 3.4. Bottom border only (CSS border-bottom). On the HEADER rule it draws the header's bottom rule." },
    { name: "BLUR", type: "string", required: false, description: "Spec 3.4. Backdrop blur radius for a translucent band (sticky header, overlay card), e.g. \"12px\" (CSS backdrop-filter: blur). Canvas samples what is behind the band." },
    { name: "ACTIVEBACKGROUND", type: "string", required: false, description: "Spec 3.4. On the LINK rule: background of the active navigation link, e.g. \"rgba(43,127,255,0.18)\"." },
    { name: "COLUMNS", type: "string", required: false, description: "Spec 3.4. On FORM: field grid column count, \"1\" or \"2\" (default \"1\"). Pair with INPUT FULL \"true\" for full-width fields." },
    { name: "FULL", type: "string", required: false, description: "Spec 3.4. On INPUT inside a 2-column FORM: \"true\" spans both columns." },
    { name: "CLASS", type: "string", required: false, description: "Spec 3.4. Apply style classes from STYLES: CLASS \"card featured\" (later classes win over earlier ones; the element's own props win over all classes). Default utility classes row, col-1..12, col-md-1..12 (tablet) and col-sm-1..12 (mobile) are always available without a STYLES definition. Unknown class is KL3043." },
    { name: "LIFT", type: "string", required: false, description: "Spec 3.4. Vertical lift in px, e.g. \"2px\": the element (and its contents) rises by this much — normally inside a class HOVER/ACTIVE variant (CSS transform: translateY). Both targets animate it." },
    { name: "MARGINLEFT", type: "string", required: false, description: "Spec 3.4. Left margin in px (CSS margin-left)." },
    { name: "MARGINRIGHT", type: "string", required: false, description: "Spec 3.4. Right margin in px (CSS margin-right)." },
    { name: "FONTSTYLE", type: "string", required: false, description: "Spec 3.4. Font style: \"italic\" | \"normal\" (CSS font-style)." },
    { name: "NOWRAP", type: "string", required: false, description: "Spec 3.4. Keep text on one line: \"true\" | \"false\" (CSS white-space: nowrap)." },
    { name: "ELLIPSIS", type: "string", required: false, description: "Spec 3.4. Truncate overflowing NOWRAP text with an ellipsis: \"true\" | \"false\" (CSS text-overflow: ellipsis)." },
    { name: "OVERFLOW", type: "string", required: false, description: "Spec 3.4. Clip children to the box: \"hidden\" | \"visible\" (CSS overflow)." },
    { name: "MINHEIGHT", type: "string", required: false, description: "Spec 3.4. Minimum box height in px (CSS min-height)." },
    { name: "DISABLED", type: "string", required: false, description: "Spec 3.4. Disable a BUTTON/LINK/INPUT (dimmed, not clickable): \"true\" | \"false\"." },
    { name: "HIDE", type: "string", required: false, description: "Spec 3.4. Hide at a breakpoint: \"small\" (<=760px) | \"mid\" (<=1024px) (CSS display: none in a media query)." },
    { name: "PADDINGSMALL", type: "string", required: false, description: "Spec 3.4. PADDING override at <=760px." },
    { name: "SIZESMALL", type: "string", required: false, description: "Spec 3.4. Font-size override at <=760px." },
    { name: "WIDTHSMALL", type: "string", required: false, description: "Spec 3.4. WIDTH override at <=760px." },
    { name: "HEIGHTSMALL", type: "string", required: false, description: "Spec 3.4. HEIGHT override at <=760px (e.g. a logo plate that shrinks on small screens)." },
    { name: "BGSIZE", type: "string", required: false, description: "Spec 3.4. Background-image fit on a box with BACKGROUNDIMAGE: \"cover\" | \"contain\" | \"auto\" (CSS background-size)." },
    { name: "ID", type: "string", required: false, description: "Spec 3.7. Element identity for interactions: ONCLICK \"TOGGLE <id>\" shows/hides this element. Ids start with a letter and use letters, digits, - and _; duplicates are KL3047." },
    { name: "REVEAL", type: "string", required: false, values: ["fade", "slide", "zoom"], description: "Spec 3.7. Animate this element in when it scrolls into view: \"fade\", \"slide\" or \"zoom\". Content is fully visible without JavaScript and under prefers-reduced-motion. Other values are KL3048." },
    { name: "SHOWIF", type: "string", required: false, description: "Spec 3.7. Inside a FORM: show this element only while another field matches, e.g. SHOWIF \"Experience EQUALS Yes\" (operators EQUALS, NOTEQUALS, EMPTY, NOTEMPTY). Hidden fields are disabled so they never submit. Unknown fields are KL3047." },
    { name: "SHOWWHEN", type: "string", required: false, description: "Display condition: show this element only when every clause holds, e.g. SHOWWHEN \"page:post, category:news|sport, device:mobile\". Clause keys: page (home/page/post/archive/search/404/shop/product or a path slug), path, category, tag, author, user (signed-in/signed-out or a role), device (mobile/tablet/desktop), referrer (host text or direct), campaign (utm_campaign), after/before/date (ISO dates). Page/category/author clauses the compiler can decide are resolved at compile time (a non-matching element is left out of both targets and the mirror); visitor clauses (user/device/referrer/campaign/date) are checked by the fixed runtime from a data attribute, and the element starts hidden until the condition is proven. Malformed conditions are KL3179." },
    { name: "HIDEWHEN", type: "string", required: false, description: "Display exclusion: hide this element when any clause holds, e.g. HIDEWHEN \"page:404, user:signed-in\". Same clause vocabulary as SHOWWHEN; combine both for include-and-exclude targeting. Compile-decidable exclusions prune the element from both targets and the mirror; visitor-dependent exclusions start visible and hide only when the runtime proves them. Malformed conditions are KL3179." },
    { name: "OPEN", type: "string", required: false, description: "Spec 3.7. On a TOGGLE target: \"true\" starts it visible (default: TOGGLE targets start hidden). On ACCORDION: the 1-based initially open item." },
    { name: "HIDDEN", type: "string", required: false, description: "Spec 3.7. \"true\" starts this element hidden (revealed by ONCLICK \"SHOW <id>\"). The content stays in the mirror and the HTML source." },
    { name: "ARIA", type: "string", required: false, description: "Spec 3.7. Accessible label (aria-label) for this element, e.g. ARIA \"Main navigation\" on a NAV when the page has several (KL3053 warns without it)." },
    { name: "BGPOSITION", type: "string", required: false, description: "Spec 3.4. Background-image position, e.g. \"50% 30%\" (CSS background-position)." },
    { name: "FOCUSCOLOR", type: "string", required: false, description: "Spec 3.4. Focus ring colour for INPUT/BUTTON/LINK (CSS outline colour on :focus)." },
    { name: "FOCUSRING", type: "string", required: false, description: "Spec 3.7. \"always\" shows the focus ring on pointer focus too; default is keyboard-only (:focus-visible), so clicks show no border." },
    { name: "UNDERLINE", type: "string", required: false, description: "Spec 3.4. On LINK (rule or element): \"true\" (default) underlines plain links, \"false\" removes the underline (CSS text-decoration)." },
    { name: "ICONGAP", type: "string", required: false, description: "Spec 3.4. Gap in px between a LINK/BUTTON icon and its label (default 12.4px: 10px flex gap + 0.15em)." },
    { name: "POSITIONMID", type: "string", required: false, description: "Spec 3.4. IMAGE object-position override at 761-1024px, e.g. \"50% 58%\"." },
    { name: "POSITIONSMALL", type: "string", required: false, description: "Spec 3.4. IMAGE object-position override at <=760px." },
    { name: "VIDEOBG", type: "string", required: false, description: "Spec 3.11. Hero background video URL for a SECTION/HEADER/FOOTER/DIV (muted, looping, playsinline, cover-cropped behind the content). Pair with VIDEOPOSTER (shown before playback, without JavaScript, and under prefers-reduced-motion) and VIDEOBGALT. Declare VIDEOBYTES so the video budget can warn (KL3111). The URL follows the §6.3 policy (KL3003); malformed video-hero props are KL3110." },
    { name: "VIDEOPOSTER", type: "string", required: false, description: "Spec 3.11. Poster image for a VIDEOBG hero (also the reduced-motion / no-JS fallback image). KL3110 without VIDEOBG." },
    { name: "VIDEOBYTES", type: "string", required: false, description: "Spec 3.11. Declared byte size of the VIDEOBG file, e.g. \"2400000\". Over the 6 MB hero-video budget the compiler warns KL3111 — hero videos should be short, muted and compressed." },
    { name: "VIDEOBGALT", type: "string", required: false, description: "Spec 3.11. Accessible description of the VIDEOPOSTER image, carried into the mirror and alt text like BGALT." },
    { name: "PEEK", type: "string", required: false, values: ["true", "false"], description: "Spec 3.11. On CAROUSEL: \"true\" (or bare PEEK) makes a peek carousel — the next card peeks in from the edge, scrolling is finite and the end arrows disable. Combines with SLIDEWIDTH (default 82% of the track). PEEK off CAROUSEL is KL3119." },
    { name: "MEGA", type: "string", required: false, values: ["true", "false"], description: "Spec 3.11. On NAV: \"true\" (or bare MEGA) turns the nav into a full-screen mega-menu overlay: a Menu button opens columns of links plus an optional FEATURED card DIV. Accessible (Esc closes, focus is trapped and returned); without JavaScript the links render as a normal nav. MEGA off NAV, or a mega nav with no links, is KL3114." },
    { name: "FEATURED", type: "string", required: false, values: ["true", "false"], description: "Spec 3.11. On a DIV inside a MEGA nav: \"true\" marks the featured card column of the mega menu." },
    { name: "SPLIT", type: "string", required: false, values: ["true", "false"], description: "Spec 3.11. On SECTION: \"true\" (or STICKY \"split\", or bare SECTION STICKY) makes a sticky-split section — the first child column sticks while the remaining content scrolls beside it (the locations pattern). Stacks normally on narrow screens. Fewer than two children is KL3115." },
    { name: "FULLBLEED", type: "string", required: false, values: ["true", "false"], description: "On SECTION: \"true\" (or bare SECTION FULLBLEED) makes the section span the full viewport width, breaking out of the centred content column (e.g. the 1180px container) even when nested inside it. Inner content stays in the content column unless PADDING is \"0\", which lets it run edge-to-edge too. FULLBLEED off SECTION is KL3181." },
    { name: "CONTROLS", type: "string", required: false, values: ["below", "overlay"], description: "On CAROUSEL: \"overlay\" puts the prev/next arrows and dots on top of the slides (arrows at the sides, dots along the bottom edge) instead of in a row below them. \"below\" (default) keeps the controls under the slides. CONTROLS off CAROUSEL is KL3182." },
    { name: "HOVERREVEAL", type: "string", required: false, values: ["true", "false"], description: "Spec 3.11. On a DIV card: \"true\" reveals its CARDOVERLAY child on hover/focus (touch devices show the overlay content statically). A hover card without a CARDOVERLAY child is KL3118." },
    { name: "CARDOVERLAY", type: "string", required: false, values: ["true", "false"], description: "Spec 3.11. On a DIV inside a HOVERREVEAL card: \"true\" marks the overlay content revealed on hover/focus. Always present in the mirror and visible on touch." },
    { name: "OPACITY", type: "string", required: false, description: "Element opacity 0 to 1, e.g. \"0.85\" (CSS opacity)." },
    { name: "MAXWIDTH", type: "string", required: false, description: "Maximum element width, e.g. \"1100px\" (CSS max-width)." },
    { name: "ZINDEX", type: "string", required: false, description: "Stacking order, e.g. \"2\" (CSS z-index)." },
    { name: "ONCLICK", type: "string", required: false, description: "Spec 3.7/3.11. Safe interaction on BUTTON, LINK or a card DIV: \"TOGGLE <id>\" / \"SHOW <id>\" / \"HIDE <id>\" / \"OPEN <id>\" / \"CLOSE <id>\" / \"COPY <text>\" / \"SHARE\" (see BUTTON). A card DIV with ONCLICK becomes keyboard-focusable with a button role. Unknown verbs KL3048; unknown ids KL3047." },
    { name: "PADDINGTOP", type: "string", required: false, description: "Top padding, e.g. \"24px\" (CSS padding-top). Overrides the top side of PADDING; units px/%/em/rem/vw." },
    { name: "PADDINGRIGHT", type: "string", required: false, description: "Right padding, e.g. \"24px\" (CSS padding-right). Overrides the right side of PADDING." },
    { name: "PADDINGBOTTOM", type: "string", required: false, description: "Bottom padding, e.g. \"24px\" (CSS padding-bottom). Overrides the bottom side of PADDING." },
    { name: "PADDINGLEFT", type: "string", required: false, description: "Left padding, e.g. \"24px\" (CSS padding-left). Overrides the left side of PADDING." },
    { name: "DIRECTION", type: "string", required: false, values: ["row", "column", "row-reverse", "column-reverse"], description: "Flex direction of a flex container (CSS flex-direction): \"row\" | \"column\" | \"row-reverse\" | \"column-reverse\". Pair with DISPLAY \"flex\" (WRAP \"true\" also turns flex on)." },
    { name: "ALIGNITEMS", type: "string", required: false, values: ["start", "center", "end", "stretch", "baseline"], description: "Cross-axis alignment of flex/grid children (CSS align-items): \"start\" | \"center\" | \"end\" | \"stretch\" | \"baseline\"." },
    { name: "TRANSITION", type: "string", required: false, description: "CSS transition, e.g. \"all 300ms ease\" or \"opacity 200ms ease-in-out, transform 300ms cubic-bezier(0.2,0,0,1)\". Each comma part needs a duration (ms or s) and may name a property, an easing (ease, linear, ease-in, ease-out, ease-in-out, step-start, step-end, cubic-bezier(...), steps(...)) and a delay. url()/javascript: values are refused (KL3010/KL3019). Disabled under prefers-reduced-motion in the emitted page CSS." },
    { name: "SCALE", type: "string", required: false, description: "Scale factor, e.g. \"1.05\" (or \"1.05 0.95\" for x/y); each factor non-zero with magnitude at most 10 — a negative factor flips that axis, so \"-1 1\" mirrors horizontally. Compiles into the CSS transform with ROTATE/SKEWX/SKEWY/FLIP/TRANSLATEX/TRANSLATEY/LIFT (KL3010 otherwise)." },
    { name: "ROTATE", type: "string", required: false, description: "Rotation in degrees, e.g. \"-2deg\" (-360 to 360). Compiles into the CSS transform (KL3010 otherwise)." },
    { name: "TRANSLATEX", type: "string", required: false, description: "Horizontal shift in px or %, e.g. \"12px\" or \"-50%\" (bare \"0\" allowed). Compiles into the CSS transform (KL3026 otherwise)." },
    { name: "TRANSLATEY", type: "string", required: false, description: "Vertical shift in px or %, e.g. \"-8px\" or \"10%\" (bare \"0\" allowed). Compiles into the CSS transform (KL3026 otherwise)." },
    { name: "CURSOR", type: "string", required: false, values: ["pointer", "default", "text", "grab", "not-allowed"], description: "Mouse cursor over the element (CSS cursor): \"pointer\" | \"default\" | \"text\" | \"grab\" | \"not-allowed\" (KL3010 otherwise)." },
    { name: "PLACEMENT", type: "string", required: false, values: ["static", "relative", "absolute", "fixed", "sticky"], description: "Box placement (CSS position): \"static\" | \"relative\" | \"absolute\" | \"fixed\" | \"sticky\". Pair with OFFSETOP/OFFSETLEFT/OFFSETRIGHT/OFFSETBOTTOM. POSITION keeps its separate meaning (IMAGE object-position) (KL3010 otherwise)." },
    { name: "OFFSETOP", type: "string", required: false, description: "Top offset for a placed box, e.g. \"16px\", \"10%\" or \"auto\" (CSS top; KL3026 otherwise)." },
    { name: "OFFSETLEFT", type: "string", required: false, description: "Left offset for a placed box, e.g. \"16px\", \"10%\" or \"auto\" (CSS left; KL3026 otherwise)." },
    { name: "OFFSETRIGHT", type: "string", required: false, description: "Right offset for a placed box, e.g. \"16px\", \"10%\" or \"auto\" (CSS right; KL3026 otherwise)." },
    { name: "OFFSETBOTTOM", type: "string", required: false, description: "Bottom offset for a placed box, e.g. \"16px\", \"10%\" or \"auto\" (CSS bottom; KL3026 otherwise)." },
    { name: "REVEALDURATION", type: "string", required: false, description: "Scroll-reveal duration in milliseconds, e.g. \"900\" or \"900ms\" (0 to 10000). Applies to this element's REVEAL animation timing; content stays visible without JavaScript and under prefers-reduced-motion (KL3048 otherwise)." },
    { name: "REVEALDELAY", type: "string", required: false, description: "Scroll-reveal delay in milliseconds, e.g. \"150\" or \"150ms\" (0 to 10000). Applies to this element's REVEAL animation timing; disabled under prefers-reduced-motion (KL3048 otherwise)." },
    { name: "BREAKAFTER", type: "string", required: false, values: ["page", "column", "avoid", "auto"], description: "Print/fragmentation break after this element (CSS break-after): \"page\" starts a new printed page after it, \"column\" a new column, \"avoid\" keeps the next content with it, \"auto\" is the default. PAGEBREAK is the ready-made form (KL3010 otherwise)." },
    { name: "ALIGNSELF", type: "string", required: false, values: ["auto", "start", "center", "end", "stretch", "baseline"], description: "This flex/grid item's own cross-axis alignment, overriding the container's ALIGNITEMS (CSS align-self): \"auto\" | \"start\" | \"center\" | \"end\" | \"stretch\" | \"baseline\" (KL3010 otherwise)." },
    { name: "ORDER", type: "string", required: false, description: "Visual order of this flex/grid item among its siblings (CSS order), an integer from -9999 to 9999, e.g. \"-1\" moves it first. The reading/DOM order is unchanged (KL3010 otherwise)." },
    { name: "FLEXGROW", type: "string", required: false, description: "How much this flex item grows into free space relative to siblings (CSS flex-grow), a number from 0 to 100, e.g. \"1\" (KL3010 otherwise)." },
    { name: "FLEXSHRINK", type: "string", required: false, description: "How much this flex item shrinks when space is tight relative to siblings (CSS flex-shrink), a number from 0 to 100, e.g. \"0\" keeps its size (KL3010 otherwise)." },
    { name: "FLEXBASIS", type: "string", required: false, description: "This flex item's starting main size before growing/shrinking (CSS flex-basis): a length or percentage such as \"240px\" or \"33%\", or \"auto\" / \"content\" (KL3026 otherwise)." },
    { name: "MASK", type: "string", required: false, description: "Fade/clip this element with a gradient mask (CSS mask-image), e.g. \"linear-gradient(180deg, #000 60%, transparent)\" or a radial-gradient; \"none\" removes it. Gradient stops only — url() masks are refused (KL3010 otherwise)." },
    { name: "CLIPPATH", type: "string", required: false, description: "Clip this element to a shape (CSS clip-path): \"inset(0 0 20% 0 round 16px)\", \"circle(50% at 50% 50%)\", \"ellipse(60% 50% at 50% 50%)\" or \"polygon(0 0, 100% 0, 100% 85%, 0 100%)\" with length/percentage coordinates only; \"none\" removes it (KL3010 otherwise)." },
    { name: "SKEWX", type: "string", required: false, description: "Horizontal skew in degrees, e.g. \"-6deg\" (-89 to 89). Compiles into the CSS transform with SCALE/ROTATE/FLIP (KL3010 otherwise)." },
    { name: "SKEWY", type: "string", required: false, description: "Vertical skew in degrees, e.g. \"4deg\" (-89 to 89). Compiles into the CSS transform with SCALE/ROTATE/FLIP (KL3010 otherwise)." },
    { name: "FLIP", type: "string", required: false, values: ["none", "horizontal", "vertical", "both"], description: "Mirror this element (CSS transform scale with a negative factor): \"horizontal\" | \"vertical\" | \"both\" | \"none\". The same flip is available as a negative SCALE factor (KL3010 otherwise)." },
    { name: "ATTR", type: "string", required: false, description: "Repeatable custom attribute on this element: ATTR \"data-track\" \"hero-cta\" or ATTR \"aria-describedby\" \"note-id\". Only allowlisted names are accepted — data-* hooks (except the reserved data-kelik-* runtime names) and known aria-* attributes (aria-label itself stays the ARIA prop). Values are plain text up to 200 characters, escaped on output. ATTR belongs on an element, not in STYLE or a STYLES class (KL3010 otherwise)." },
];
/** Transform/placement/reveal-timing style props, also accepted directly on IMAGE/SLIDE/LINK/BUTTON/INPUT/VIDEO blocks. */
export const EFFECT_STYLE_PROPS = STYLE_PROPS.filter((p) => ["TRANSITION", "SCALE", "ROTATE", "SKEWX", "SKEWY", "FLIP", "TRANSLATEX", "TRANSLATEY", "CURSOR", "PLACEMENT", "OFFSETOP", "OFFSETLEFT", "OFFSETRIGHT", "OFFSETBOTTOM", "REVEALDURATION", "REVEALDELAY", "ALIGNSELF", "ORDER", "FLEXGROW", "FLEXSHRINK", "FLEXBASIS", "MASK", "CLIPPATH", "ATTR"].includes(p.name));
/** Values allowed for CURSOR. */
export const CURSORS = ["pointer", "default", "text", "grab", "not-allowed"];
/** Values allowed for PLACEMENT (CSS position; POSITION is IMAGE object-position). */
export const PLACEMENTS = ["static", "relative", "absolute", "fixed", "sticky"];
/** QUERY loop sort keys and orders. */
export const QUERY_SORTS = ["date", "title", "price"];
export const QUERY_ORDERS = ["asc", "desc"];
/** Placeholder fields of QUERY "posts" when no DATA "posts" table is declared. */
export const QUERY_POST_FIELDS = [
    "slug", "title", "excerpt", "body", "content", "cover", "cover_alt", "image", "date", "date_label",
    "url", "categories", "tags", "author", "author_url", "author_avatar", "featured",
    "prev_title", "prev_url", "next_title", "next_url",
];
/** Placeholder fields of QUERY "products" when no DATA "products" table is declared. */
export const QUERY_PRODUCT_FIELDS = [
    "sku", "name", "title", "price", "saleprice", "photo", "image", "alt", "stock",
    "description", "categories", "tags", "featured", "type", "externalurl", "externalbutton", "url",
];
/**
 * Built-in QUERY sources beyond posts/products: snapshot rows the
 * build supplies through compile option `liveSnapshots` keyed by
 * source name (the same channel QUERY "posts" uses). "post" is the
 * single current post (one row, same fields as "posts"); the rest
 * feed the COMMENTS / PAGELIST / ARCHIVES / CATEGORIES / TAGCLOUD /
 * LATESTCOMMENTS / RSS blocks. A declared DATA table of the same
 * name wins over the built-in field list, exactly as for posts.
 */
export const QUERY_BUILTIN_FIELDS = {
    posts: QUERY_POST_FIELDS,
    post: QUERY_POST_FIELDS,
    products: QUERY_PRODUCT_FIELDS,
    comments: [
        "id", "author", "body", "date", "date_label", "post_slug", "post_title", "url", "avatar",
    ],
    pages: ["title", "name", "slug", "url", "parent", "date", "date_label"],
    categories: ["name", "title", "slug", "url", "count"],
    tags: ["name", "title", "slug", "url", "count"],
    archives: ["label", "title", "url", "count", "date", "date_label"],
    feed: ["title", "url", "date", "date_label", "excerpt", "author"],
};
/** Built-in QUERY source names (no DATA declaration needed). */
export const QUERY_BUILTIN_SOURCES = Object.keys(QUERY_BUILTIN_FIELDS);
/** Split a CSS value on top-level commas (cubic-bezier(...) keeps its own). */
function splitTopLevel(value) {
    const parts = [];
    let depth = 0;
    let current = "";
    for (const ch of value) {
        if (ch === "(")
            depth += 1;
        else if (ch === ")")
            depth = Math.max(0, depth - 1);
        if (ch === "," && depth === 0) {
            parts.push(current);
            current = "";
        }
        else
            current += ch;
    }
    parts.push(current);
    return parts;
}
const TRANSITION_EASINGS = new Set([
    "ease", "linear", "ease-in", "ease-out", "ease-in-out", "step-start", "step-end",
]);
/**
 * TRANSITION value check shared shape with semantic validation:
 * comma parts of [property] duration [easing] [delay], durations
 * in ms/s, easings named or cubic-bezier()/steps(). Anything else
 * (url(), javascript:, unknown tokens) is dropped here and
 * reported by semantic analysis (KL3010/KL3019).
 */
export function isValidTransition(value) {
    const v = value.trim().toLowerCase();
    if (v === "" || v.length > 300)
        return false;
    if (/url\s*\(|javascript:|vbscript:|expression\s*\(/.test(v))
        return false;
    const parts = splitTopLevel(v).map((part) => part.trim()).filter(Boolean);
    if (parts.length === 0 || parts.length > 8)
        return false;
    for (const part of parts) {
        const tokens = part.match(/cubic-bezier\([^)]*\)|steps\([^)]*\)|\S+/g) ?? [];
        let times = 0;
        let properties = 0;
        let easings = 0;
        for (const token of tokens) {
            if (/^(?:\d+(?:\.\d+)?|\.\d+)(?:ms|s)$/.test(token)) {
                times += 1;
                if (times === 1 && parseFloat(token) <= 0)
                    return false;
            }
            else if (TRANSITION_EASINGS.has(token)) {
                easings += 1;
            }
            else if (/^cubic-bezier\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)$/.test(token)) {
                const nums = token.slice("cubic-bezier(".length, -1).split(",").map((n) => Number(n.trim()));
                if (nums.some((n) => !Number.isFinite(n)) || nums[0] < 0 || nums[0] > 1 ||
                    nums[2] < 0 || nums[2] > 1)
                    return false;
                easings += 1;
            }
            else if (/^steps\(\s*\d+\s*(?:,\s*(?:start|end|jump-start|jump-end|jump-none|jump-both)\s*)?\)$/.test(token)) {
                easings += 1;
            }
            else if (/^[a-z][a-z-]*$/.test(token)) {
                properties += 1;
            }
            else
                return false;
        }
        if (times === 0 || times > 2 || properties > 1 || easings > 1)
            return false;
    }
    return true;
}
/** Values allowed for ALIGNSELF (CSS align-self). */
export const ALIGN_SELF_VALUES = ["auto", "start", "center", "end", "stretch", "baseline"];
/** Values allowed for FLIP (negative-scale mirror). */
export const FLIP_VALUES = ["none", "horizontal", "vertical", "both"];
const LENGTH_OR_PCT = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|%|em|rem|vw|vh|ch)?$/;
/**
 * MASK value check: "none" or one linear/radial gradient whose
 * stops are plain colours with optional positions. url() and any
 * other function are refused, so a mask can never fetch a resource.
 */
export function isValidMask(value) {
    const v = value.trim().toLowerCase();
    if (v === "none")
        return true;
    if (v.length > 300 || /url\s*\(|javascript:|expression\s*\(/.test(v))
        return false;
    const m = /^(linear|radial)-gradient\((.*)\)$/.exec(v);
    if (m === null)
        return false;
    const parts = splitTopLevel(m[2]).map((part) => part.trim()).filter(Boolean);
    if (parts.length < 2 || parts.length > 8)
        return false;
    let stops = 0;
    for (const part of parts) {
        if (/^-?(?:\d+(?:\.\d+)?|\.\d+)deg$/.test(part))
            continue;
        if (/^to (?:left|right|top|bottom)(?: (?:left|right|top|bottom))?$/.test(part))
            continue;
        if (/^(?:circle|ellipse)(?:\s+at\s+-?[\d.]+%\s+-?[\d.]+%)?$/.test(part))
            continue;
        if (/^at\s+-?[\d.]+%\s+-?[\d.]+%$/.test(part))
            continue;
        // A colour stop: hex / rgb() / rgba() / hsl() / named, plus an
        // optional position (length or percentage, possibly two).
        const stop = /^(#[0-9a-f]{3,8}|(?:rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)|[a-z]+)((?:\s+-?(?:\d+(?:\.\d+)?|\.\d+)(?:%|px|em|rem)?){0,2})$/.exec(part);
        if (stop === null)
            return false;
        stops += 1;
    }
    return stops >= 2;
}
/**
 * CLIPPATH value check: "none" or inset/circle/ellipse/polygon
 * with length/percentage coordinates only (inset may carry a
 * `round` radius). No url(), no other functions.
 */
export function isValidClipPath(value) {
    const v = value.trim().toLowerCase();
    if (v === "none")
        return true;
    if (v.length > 400 || /url\s*\(|javascript:|expression\s*\(/.test(v))
        return false;
    const m = /^(inset|circle|ellipse|polygon)\((.*)\)$/.exec(v);
    if (m === null)
        return false;
    const kind = m[1];
    const inner = m[2].trim();
    const coord = (token) => LENGTH_OR_PCT.test(token);
    if (kind === "polygon") {
        const points = splitTopLevel(inner).map((part) => part.trim()).filter(Boolean);
        if (points.length < 3 || points.length > 32)
            return false;
        return points.every((point) => {
            const xy = point.split(/\s+/);
            return xy.length === 2 && xy.every(coord);
        });
    }
    if (kind === "inset") {
        const [box, radius] = inner.split(/\s+round\s+/);
        const sides = (box ?? "").trim().split(/\s+/).filter(Boolean);
        if (sides.length < 1 || sides.length > 4 || !sides.every(coord))
            return false;
        if (radius === undefined)
            return true;
        const radii = radius.trim().split(/\s+/).filter(Boolean);
        return radii.length >= 1 && radii.length <= 4 && radii.every(coord);
    }
    // circle / ellipse: radii, then an optional "at x y" position.
    const atParts = inner.split(/\s+at\s+/);
    if (atParts.length > 2)
        return false;
    const radii = (atParts[0] ?? "").trim().split(/\s+/).filter(Boolean);
    const want = kind === "circle" ? 1 : 2;
    if (radii.length !== want || !radii.every((r) => coord(r) || r === "closest-side" || r === "farthest-side"))
        return false;
    if (atParts.length === 1)
        return true;
    const pos = (atParts[1] ?? "").trim().split(/\s+/).filter(Boolean);
    return pos.length === 2 && pos.every((t) => coord(t) || ["left", "right", "top", "bottom", "center"].includes(t));
}
/** aria-* attributes ATTR may set (aria-label stays the ARIA prop). */
export const CUSTOM_ARIA_ATTRS = [
    "aria-describedby", "aria-details", "aria-controls", "aria-owns",
    "aria-flowto", "aria-activedescendant", "aria-labelledby",
    "aria-hidden", "aria-expanded", "aria-selected", "aria-checked",
    "aria-pressed", "aria-current", "aria-disabled", "aria-readonly",
    "aria-required", "aria-invalid", "aria-busy", "aria-live",
    "aria-atomic", "aria-relevant", "aria-haspopup", "aria-modal",
    "aria-multiline", "aria-multiselectable", "aria-orientation",
    "aria-sort", "aria-valuemin", "aria-valuemax", "aria-valuenow",
    "aria-valuetext", "aria-level", "aria-posinset", "aria-setsize",
    "aria-rowindex", "aria-colindex", "aria-keyshortcuts",
    "aria-roledescription", "aria-placeholder",
];
/** aria-* attributes whose value must be "true" or "false". */
const BOOLEAN_ARIA_ATTRS = new Set([
    "aria-hidden", "aria-expanded", "aria-selected", "aria-pressed",
    "aria-disabled", "aria-readonly", "aria-required", "aria-busy",
    "aria-atomic", "aria-modal", "aria-multiline", "aria-multiselectable",
]);
/** data-* names the generated runtime owns; ATTR may not reuse them. */
const RESERVED_DATA_ATTRS = new Set([
    "data-reveal", "data-showif", "data-required", "data-field",
    "data-countdown", "data-hours", "data-value", "data-decimals",
    "data-prefix", "data-suffix", "data-duration",
]);
/**
 * ATTR name check: an allowlisted aria-* attribute, or a data-*
 * hook (lowercase slug) outside the reserved runtime names
 * (data-kelik-* is always reserved).
 */
export function isValidCustomAttrName(name) {
    const n = name.trim().toLowerCase();
    if (CUSTOM_ARIA_ATTRS.includes(n))
        return true;
    if (!/^data-[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(n))
        return false;
    if (n.startsWith("data-kelik-") || n === "data-kelik")
        return false;
    return !RESERVED_DATA_ATTRS.has(n);
}
/**
 * ATTR value check: plain text up to 200 characters (escaped on
 * output); boolean aria attributes take "true"/"false" only and
 * aria-current takes its enumerated tokens.
 */
export function isValidCustomAttrValue(name, value) {
    const n = name.trim().toLowerCase();
    if (value.length > 200 || /[\u0000-\u001f\u007f]/.test(value))
        return false;
    if (BOOLEAN_ARIA_ATTRS.has(n))
        return value === "true" || value === "false";
    if (n === "aria-checked")
        return ["true", "false", "mixed"].includes(value);
    if (n === "aria-current") {
        return ["true", "false", "page", "step", "location", "date", "time"].includes(value);
    }
    if (n === "aria-live")
        return ["off", "polite", "assertive"].includes(value);
    if (n === "aria-invalid")
        return ["true", "false", "grammar", "spelling"].includes(value);
    return true;
}
/** Commands that may appear as body content (inside BODY, containers and FORM). */
export const BODY_COMMANDS = [
    "H1", "H2", "H3", "P", "TEXT", "ITEM", "CODE", "CELL",
    "HEADER", "NAV", "MAIN", "SECTION", "FOOTER", "DIV", "LIST", "TABLE",
    "SIDEBAR", "ROW", "COLUMNS", "CAROUSEL", "CALLBAR",
    "IMAGE", "LINK", "BUTTON", "INPUT", "VIDEO", "FORM", "SLIDE",
    "DATATABLE", "DATAFORM", "DATASTATS", "USE",
    "INCLUDE", "SLOT", "PAGES",
    "TABS", "TAB", "ACCORDION", "MODAL", "COUNTDOWN", "OPENHOURS", "LIVECONTENT",
    "PLAYGROUND", "PRESET",
    "EFFECT",
    "COUNTER", "STEP", "STEPS", "MOSAIC", "CONSENT", "BACKTOTOP", "BIND", "QUERY", "SHOP", "CUSTOM", "AGENT",
    // Builder block family: media, editorial and dynamic site blocks.
    // Each normalises onto an existing node shape at parse time (the
    // QUERY → BIND pattern), keeping an origin marker for validation.
    "AUDIO", "PULLQUOTE", "FOOTNOTES", "NOTE", "PAGEBREAK", "READMORE",
    "POSTTITLE", "POSTCONTENT", "POSTEXCERPT", "POSTIMAGE", "POSTDATE",
    "POSTAUTHOR", "POSTCATEGORIES", "POSTTAGS", "POSTNAV",
    "COMMENTS", "COMMENTFORM", "LOGINOUT", "PAGELIST", "ARCHIVES",
    "CATEGORIES", "TAGCLOUD", "LATESTCOMMENTS", "CALENDAR", "RSS",
    "AVATAR", "TEMPLATEPART", "EXTENSION",
];
/** Values allowed for BUTTON VARIANT. */
export const BUTTON_VARIANTS = ["primary", "dark", "outline", "pill"];
/** Values allowed for the SHADOW style preset (spec 3.0). */
export const SHADOW_PRESETS = ["none", "card", "soft"];
/** Values allowed for the TRANSFORM style property (spec 3.0). */
export const TEXT_TRANSFORMS = ["uppercase", "lowercase", "capitalize", "none"];
/** Values allowed for IMAGE POSITION (spec 3.0 cover-crop anchor). */
export const IMAGE_POSITIONS = ["top", "center", "bottom"];
function leaf(name, example, description) {
    return { name, kind: "leaf", props: [], example, description };
}
/** Heading style override props accepted in block form (spec 3.7). */
export const HEADING_PROPS = [
    { name: "SIZE", type: "string", required: false, description: "Spec 3.7. Visual size override for this heading only, e.g. SIZE \"20px\" or a clamp(...). Lets an H2 keep H3 size so the accessible outline need not change the design." },
    { name: "WEIGHT", type: "string", required: false, description: "Spec 3.7. Font weight override for this heading, e.g. WEIGHT \"900\"." },
    { name: "COLOR", type: "string", required: false, description: "Spec 3.7. Text colour override for this heading." },
    { name: "ALIGN", type: "string", required: false, description: "Spec 3.7. Text alignment override: left, center or right." },
    { name: "MARGINTOP", type: "string", required: false, description: "Spec 3.7. Top margin override for this heading." },
    { name: "MARGINBOTTOM", type: "string", required: false, description: "Spec 3.7. Bottom margin override for this heading." },
    { name: "FONT", type: "string", required: false, description: "Spec 3.7. Font family override for this heading." },
    { name: "CLASS", type: "string", required: false, description: "Spec 3.7. Apply style classes from STYLES to this heading (SIZE/WEIGHT/COLOR/ALIGN/FONT/margins from the class; the heading's own props win)." },
    { name: "ALIGNSELF", type: "string", required: false, values: ["auto", "start", "center", "end", "stretch", "baseline"], description: "This heading's own cross-axis alignment inside a flex/grid parent (CSS align-self)." },
    { name: "ORDER", type: "string", required: false, description: "Visual order of this heading among flex/grid siblings (CSS order), -9999 to 9999." },
    { name: "ATTR", type: "string", required: false, description: "Repeatable custom attribute: ATTR \"data-track\" \"hero\" — allowlisted data-*/aria-* names only (see STYLE ATTR)." },
];
function headingLeaf(name, example, description) {
    return { name, kind: "leaf", props: HEADING_PROPS, example, description };
}
function container(name, example, description) {
    return { name, kind: "container", props: [], children: [...BODY_COMMANDS], example, description };
}
/** Every built-in command, in document order. */
export const COMMANDS = [
    {
        name: "PAGE",
        kind: "page",
        props: [],
        children: ["HEAD", "STYLE", "BODY", "SCRIPT", "ACCOUNT", "DATA", "ACTION", "PAYMENT", "FUNCTION", "SCHEDULE", "ON", "API", "COMPONENT", "LAYOUT", "BUSINESS", "FONT", "STYLES"],
        example: 'PAGE "Home"\nBODY\n    H1 "Hello"\nEND BODY\nEND PAGE',
        description: "Root block. Exactly one per file. Takes an optional quoted page name; closed by END PAGE.",
    },
    {
        name: "HEAD",
        kind: "block",
        props: HEAD_PROPS,
        example: 'HEAD\n    TITLE "Home"\nEND HEAD',
        description: "Page metadata. Property lines only; closed by END HEAD.",
    },
    {
        name: "STYLE",
        kind: "block",
        props: STYLE_PROPS,
        example: 'STYLE\n    BACKGROUND "#F5F8FC"\n    BUTTON\n        BACKGROUND "#1677FF"\n    END\nEND STYLE',
        description: "Global style properties plus per-element rules (an element keyword line opens a rule block closed by END). Closed by END STYLE.",
    },
    {
        name: "STYLES",
        kind: "block",
        props: [],
        children: ["CLASS"],
        example: 'STYLES\n    CLASS "card"\n        PADDING "20px"\n        RADIUS "16px"\n        HOVER\n            LIFT "2px"\n        END\n        MOBILE\n            PADDING "14px"\n        END\n    END\nEND STYLES',
        description: "Class library (spec 3.4): reusable named style bundles applied with CLASS \"card\" on elements. A page-level block (direct child of PAGE or LAYOUT); kelik.json \"styles\" adds project classes shared by every page. Cascade: EXTENDS base, then classes in listed order (later wins), then the element's own props. CLASS blocks hold style props plus HOVER/ACTIVE/FOCUS state variants and MOBILE (≤760px) / TABLET (761–1024px) breakpoint variants, identical on both targets. Unknown class is KL3043; unused page class warns KL3046.",
    },
    {
        name: "CLASS",
        kind: "block",
        props: STYLE_PROPS,
        example: 'CLASS "btn-primary" EXTENDS "btn"\n    BACKGROUND "#03409e"\nEND',
        description: "One style class inside STYLES (spec 3.4). CLASS \"name\" [EXTENDS \"base\"] opens the block; style prop lines follow (the STYLE property set, TOKEN references allowed), then optional HOVER/ACTIVE/FOCUS/MOBILE/TABLET variant blocks. Closed by END. Composition: EXTENDS merges the base class under this one (cycles are KL3044).",
    },
    {
        name: "BODY",
        kind: "block",
        props: [],
        children: [...BODY_COMMANDS],
        example: 'BODY\n    H1 "Hello"\nEND BODY',
        description: "Page content. Required (KL3012 when missing); closed by END BODY.",
    },
    {
        name: "SCRIPT",
        kind: "block",
        props: [],
        example: "SCRIPT\nEND SCRIPT",
        description: "Reserved raw lines, stored in the AST and never executed or emitted in v1.0. Closed by END SCRIPT.",
    },
    headingLeaf("H1", 'H1 "Main heading"', "Top-level heading. Takes one quoted string on the same line, or block form (spec 3.1) with a TEXT line plus ACCENT lines colouring exact substrings: H1 / TEXT \"LEARN. DRIVE. SUCCEED.\" / ACCENT \"DRIVE.\" \"#1B5FD9\" / END. An ACCENT segment that does not occur in TEXT (in order, non-overlapping) or has an invalid colour is KL3028. The plain text used by the mirror, proof and screen readers is always the TEXT string. Spec 3.7: block form also accepts style override lines (SIZE/WEIGHT/COLOR/ALIGN/MARGINTOP/MARGINBOTTOM/FONT/CLASS) so the accessible heading level can keep its visual size."),
    headingLeaf("H2", 'H2 "Section heading"', "Second-level heading. One quoted string, or the spec 3.1 block form with TEXT + ACCENT lines (see H1)."),
    headingLeaf("H3", 'H3 "Sub heading"', "Third-level heading. One quoted string, or the spec 3.1 block form with TEXT + ACCENT lines (see H1)."),
    leaf("P", 'P "A paragraph of text."', "Paragraph. Takes one quoted string."),
    leaf("TEXT", 'TEXT "Inline text"', "Plain text line. Takes one quoted string."),
    leaf("ITEM", 'ITEM "First item"', "List item. Only renders inside LIST (KL3010 elsewhere). Takes one quoted string."),
    leaf("CODE", 'CODE "PAGE \\"Hello\\"\\nBODY"', "Code sample, rendered in monospace in a bordered box. Takes one quoted string; use \\n for line breaks. The text is never executed. Block form (CODE … END) takes TEXT plus TITLE/HIGHLIGHT and style overrides (CLASS, SIZE, PADDING, COLOR, BACKGROUND, RADIUS, LINEHEIGHT, FONT, MARGINTOP, MARGINBOTTOM) so a code window can shrink on small screens."),
    leaf("CELL", 'CELL "Lightweight"', "Table cell. Only renders inside ROW (KL3020 elsewhere). Takes one quoted string."),
    container("HEADER", "HEADER\n    H1 \"Site name\"\nEND", "Page header container. With a BACKGROUND (rule or instance props) it is a full-bleed band: the background spans the viewport width, the content stays in the content column. STICKY \"true\" pins it while scrolling (spec 3.0). On screens narrower than 760px a header with a NAV collapses to a hamburger menu (spec 3.1): brand (shrunk to fit, never clipped), menu button, and the NAV links plus any pill CTA inside the opened panel; the mirror and Reader view always expose the same links. Containers accept leading style prop lines (BACKGROUND, PADDING, …) that style that one instance."),
    container("NAV", "NAV\n    LINK\n        TEXT \"Home\"\n        URL \"/\"\n    END\nEND", "Navigation container, typically holding LINK blocks. Inside HEADER it becomes the hamburger panel on narrow screens (spec 3.1); elsewhere on narrow screens its links lay out as a tidy wrapped chip row instead of a ragged multi-line wrap."),
    container("MAIN", "MAIN\n    SECTION\n        P \"Content\"\n    END\nEND", "Main content container. Transparent for layout: SECTION bands inside MAIN still bleed full-width (spec 3.0)."),
    container("SECTION", "SECTION\n    H2 \"Services\"\nEND", "Content section container. With a BACKGROUND it is a full-bleed band at page level (background edge-to-edge, content in the column); nested inside COLUMNS or a DIV it renders as an inset card instead. BACKGROUNDIMAGE + OVERLAY + BGALT make a hero band (spec 3.0)."),
    container("FOOTER", "FOOTER\n    P \"Copyright 2026\"\nEND", "Page footer container. With a BACKGROUND it is a full-bleed band like SECTION (spec 3.0)."),
    container("DIV", "DIV\n    P \"Grouped content\"\nEND", "Generic grouping container. Leading style props (BACKGROUND, BORDER, RADIUS, PADDING, SHADOW, WIDTH, …) make it a card; COLOR/SIZE/ALIGN on a DIV are inherited by its text."),
    {
        name: "COLUMNS",
        kind: "container",
        props: [],
        children: ["DIV", "SECTION"],
        example: "COLUMNS\n    DIV\n        H3 \"One\"\n        P \"First column.\"\n    END\n    DIV\n        H3 \"Two\"\n        P \"Second column.\"\n    END\nEND",
        description: "Side-by-side columns (spec 3.0). Holds 2–4 column children, each a DIV or SECTION with its own content; fewer, more, or non-container children warn KL3025 and still render. Columns are equal width with a 24px gap (GAP style prop changes it), side by side at 760px viewport and wider; below that they stack, except that fixed-width children (WIDTH style prop) flow into wrapped rows and four plain (unstyled) children form a 2x2 grid (spec 3.1). Reading/focus order is column order. Equal widths only in 3.0.",
    },
    {
        name: "CAROUSEL",
        kind: "container",
        props: [],
        children: ["SLIDE"],
        example: "CAROUSEL\n    SLIDE\n        SOURCE \"/photos/one.jpg\"\n        ALT \"First pass\"\n        CAPTION \"Jobin — Passed in Leighton Buzzard\"\n    END\n    SLIDE\n        SOURCE \"/photos/two.jpg\"\n        ALT \"Second pass\"\n    END\nEND",
        description: "Image carousel (spec 3.0): SLIDE children with prev/next arrows, dots and 5-second auto-advance (paused on hover/focus; arrow keys work when a control is focused). HEIGHT (rule or instance) sets the uniform slide-image height with cover cropping; VISIBLE \"3\" shows three slides at once on wide screens (one on narrow). DIV/SECTION children are content slides and a BIND child turns each data row into a slide (reviews carousel); other children warn KL3025.",
    },
    {
        name: "CALLBAR",
        kind: "container",
        props: [],
        children: ["LINK", "BUTTON"],
        example: "CALLBAR\n    LINK\n        TEXT \"Call 07700 900123\"\n        URL \"tel:+44 7700 900123\"\n        BACKGROUND \"#D90416\"\n    END\n    LINK\n        TEXT \"WhatsApp\"\n        URL \"https://wa.me/447700900123\"\n        BACKGROUND \"#1FAA55\"\n    END\nEND",
        description: "Sticky mobile call bar (spec 3.1): a bottom-fixed row of LINK/BUTTON actions shown only on screens narrower than 760px (canvas: drawn fixed above the scrolling page; HTML: position:fixed in a max-width media query). Direct child of BODY; 2-4 actions share the bar width equally. Non-LINK/BUTTON children or a nested CALLBAR warn KL3029. The mirror and Reader view expose the same links as a \"Quick contact\" navigation landmark. Page content gains bottom padding so the bar never covers the footer.",
    },
    container("LIST", "LIST\n    ITEM \"One\"\n    ITEM \"Two\"\nEND", "List container; ITEM children render as list items."),
    {
        name: "TABLE",
        kind: "container",
        props: [],
        children: ["ROW"],
        example: "TABLE\n    ROW\n        CELL \"Feature\"\n        CELL \"Meaning\"\n    END\n    ROW\n        CELL \"Lightweight\"\n        CELL \"356 bytes\"\n    END\nEND",
        description: "Data table. Children are ROW blocks of CELL leaves; the first ROW renders as the header row. Non-ROW children are KL3020 and render as plain stacked content (v1.0 compatibility).",
    },
    {
        name: "ROW",
        kind: "container",
        props: [],
        children: ["CELL"],
        example: "ROW\n    CELL \"One\"\n    CELL \"Two\"\nEND",
        description: "Table row. Only meaningful inside TABLE (KL3020 elsewhere). CELL children are its columns.",
    },
    {
        name: "SIDEBAR",
        kind: "container",
        props: [],
        children: ["H3", "LINK"],
        example: "SIDEBAR\n    H3 \"Tutorial\"\n    LINK\n        TEXT \"Home\"\n        URL \"/\"\n        ACTIVE TRUE\n    END\nEND",
        description: "Tutorial sidebar. As a direct child of BODY it becomes the page's left column (H3 group headings + LINK chapter links; ACTIVE TRUE highlights the current chapter). On narrow screens it collapses behind a \"Chapters\" toggle, closed by default, so the article is not pushed below a link dump (spec 3.1); the mirror and Reader view keep every link. Other children are KL3020.",
    },
    {
        name: "IMAGE",
        kind: "propBlock",
        props: [
            { name: "SOURCE", type: "string", required: true, description: "Image URL or path (http:, https: or relative)." },
            { name: "ALT", type: "string", required: false, description: "Alternative text for accessibility (KL3014 when missing)." },
            { name: "WIDTH", type: "string", required: false, description: "Display width, e.g. \"600px\". The image never exceeds its column width; aspect ratio is preserved unless HEIGHT is set." },
            { name: "HEIGHT", type: "string", required: false, description: "Display height, e.g. \"340px\". With HEIGHT the image fills the box with cover cropping (uniform card/slider images); without it the natural aspect ratio is kept (spec 3.0). \"auto\" keeps the aspect ratio." },
            { name: "RADIUS", type: "string", required: false, description: "Corner radius, e.g. \"12px\" (spec 3.0; px/em/rem/% — KL3026 otherwise). A TEXT line after the IMAGE is the caption pattern." },
            { name: "POSITION", type: "string", required: false, description: "Cover-crop anchor: \"top\", \"center\" (default), \"bottom\", or exact percentages such as \"50% 62%\" (spec 3.4; KL3010 otherwise)." },
            { name: "POSITIONMID", type: "string", required: false, description: "Spec 3.4. POSITION override at viewport widths 761-1024px, e.g. \"50% 58%\"." },
            { name: "POSITIONSMALL", type: "string", required: false, description: "Spec 3.4. POSITION override at viewport widths up to 760px." },
            { name: "WIDTHSMALL", type: "string", required: false, description: "Spec 3.4. WIDTH override at viewport widths up to 760px." },
            { name: "HEIGHTSMALL", type: "string", required: false, description: "Spec 3.4. HEIGHT override at viewport widths up to 760px." },
            { name: "ASPECT", type: "string", required: false, description: "Spec 3.4. Width/height ratio for the cover crop, e.g. \"4/4.4\": the image fills its width and the height follows the ratio (CSS aspect-ratio). Overrides HEIGHT." },
            { name: "ASPECTMID", type: "string", required: false, description: "Spec 3.4. ASPECT applied at viewport widths up to 1024px." },
            { name: "ASPECTSMALL", type: "string", required: false, description: "Spec 3.4. ASPECT applied at viewport widths up to 760px." },
            { name: "BORDER", type: "string", required: false, description: "Spec 3.4. Border drawn around the image, e.g. \"1px solid rgba(255,255,255,0.18)\"." },
            { name: "SHADOW", type: "string", required: false, description: "Spec 3.4. Box shadow under the image, e.g. \"0 18px 50px rgba(0,0,0,0.45)\" or a preset (\"card\"/\"soft\")." },
            { name: "CLASS", type: "string", required: false, description: "Spec 3.4. Apply style classes from STYLES: CLASS \"card featured\" (later classes win; this element's own props win over all classes). Default utility classes row, col-1..12, col-md-1..12 (tablet) and col-sm-1..12 (mobile) are always available without a STYLES definition. Unknown class is KL3043." },
            { name: "HIDE", type: "string", required: false, description: "Spec 3.4. Hide at a breakpoint: \"small\" | \"mid\"." },
            ...EFFECT_STYLE_PROPS,
        ],
        example: 'IMAGE\n    SOURCE "/images/hero.jpg"\n    ALT "Hero image"\n    RADIUS "12px"\nEND',
        description: "Image block. SOURCE is required (KL3002). Caption pattern: follow the IMAGE with a TEXT line.",
    },
    {
        name: "SLIDE",
        kind: "propBlock",
        props: [
            { name: "SOURCE", type: "string", required: true, description: "Slide image URL or path (http:, https: or relative)." },
            { name: "ALT", type: "string", required: false, description: "Alternative text for accessibility (KL3014 when missing)." },
            { name: "CAPTION", type: "string", required: false, description: "Caption under the slide image. Text before \" — \" renders bold as the slide title. For structured captions use NAME/RESULT/DATE/TAG instead (spec 3.4)." },
            { name: "NAME", type: "string", required: false, description: "Spec 3.4. Structured caption name line (display font, uppercase)." },
            { name: "RESULT", type: "string", required: false, description: "Spec 3.4. Structured caption result line under NAME." },
            { name: "DATE", type: "string", required: false, description: "Spec 3.4. Structured caption date text (left of the meta row)." },
            { name: "TAG", type: "string", required: false, description: "Spec 3.4. Structured caption tag pill text (right of the meta row)." },
            { name: "CLASS", type: "string", required: false, description: "Spec 3.4. Apply style classes from STYLES: CLASS \"card featured\" (later classes win; this element's own props win over all classes). Default utility classes row, col-1..12, col-md-1..12 (tablet) and col-sm-1..12 (mobile) are always available without a STYLES definition. Unknown class is KL3043." },
            { name: "DISABLED", type: "string", required: false, description: "Spec 3.4. \"true\" dims the link and makes it unclickable." },
            { name: "FOCUSCOLOR", type: "string", required: false, description: "Spec 3.4. Focus ring colour." },
            { name: "FOCUSRING", type: "string", required: false, description: "Spec 3.7. \"always\" = ring on pointer focus too; default keyboard-only." },
            { name: "HIDE", type: "string", required: false, description: "Spec 3.4. Hide at a breakpoint: \"small\" | \"mid\"." },
            ...EFFECT_STYLE_PROPS,
        ],
        example: 'SLIDE\n    SOURCE "/photos/pass.jpg"\n    ALT "A learner who just passed"\n    CAPTION "Jobin — Passed in Leighton Buzzard"\nEND',
        description: "One carousel slide (spec 3.0). Only meaningful inside CAROUSEL (KL3025 elsewhere, where it renders as an image with its caption).",
    },
    {
        name: "LINK",
        kind: "propBlock",
        props: [
            { name: "TEXT", type: "string", required: false, description: "Visible link text." },
            { name: "URL", type: "string", required: true, description: "Link target: http:, https:, mailto:, tel: or a relative URL (KL3003 otherwise)." },
            { name: "ACTIVE", type: "boolean", required: false, description: "TRUE marks the current page's link; inside SIDEBAR it renders highlighted. In HTML output it adds class=\"active\" and aria-current=\"page\"." },
            { name: "BACKGROUND", type: "string", required: false, description: "Spec 3.0. With BACKGROUND the link renders as a pill button (call/WhatsApp CTAs) instead of underlined text." },
            { name: "COLOR", type: "string", required: false, description: "Spec 3.0. Text colour for a pill link (default: the LINK style colour, or white on a BACKGROUND)." },
            { name: "RADIUS", type: "string", required: false, description: "Spec 3.0. Pill corner radius, e.g. \"999px\" (default pill radius)." },
            { name: "BORDER", type: "string", required: false, description: "Spec 3.0. Pill border, e.g. \"1px solid rgba(255,255,255,0.2)\" (ghost buttons)." },
            { name: "WIDTH", type: "string", required: false, description: "Spec 3.0. \"full\" stretches a pill link to its column width; a size such as \"220px\" fixes its width." },
            { name: "INLINE", type: "boolean", required: false, description: "Spec 3.1. TRUE makes the link flow in a wrapping row with neighbouring INLINE or pill links (chip rows) instead of stacking one per line. Pill links (with BACKGROUND) flow automatically in runs of two or more." },
            { name: "SIZE", type: "string", required: false, description: "Spec 3.4. Font size for this link/pill, e.g. \"16px\" (default: the base size). Plain links take the LINK rule's SIZE when set." },
            { name: "WEIGHT", type: "string", required: false, description: "Spec 3.4. Font weight for this link, e.g. \"700\"." },
            { name: "PADDING", type: "string", required: false, description: "Spec 3.4. Pill padding, e.g. \"14px 26px\": the pill height is the text line-height plus the vertical padding and borders (CSS box model)." },
            { name: "ICON", type: "string", required: false, description: "Spec 3.4. Named inline-SVG icon (facebook, instagram, tiktok, whatsapp, phone, mail, map-pin, star, google) or icon image URL, drawn inside the pill before the text." },
            { name: "ICONSIZE", type: "string", required: false, description: "Spec 3.4. ICON box size, e.g. \"17px\" (default \"17px\")." },
            { name: "ICONONLY", type: "boolean", required: false, description: "Named social ICON only; TEXT becomes the accessible label." },
            { name: "ICONGAP", type: "string", required: false, description: "Spec 3.4. Gap in px between the icon and the label (default 12.4px)." },
            { name: "FONT", type: "string", required: false, description: "Spec 3.4. Font stack for this link, e.g. \"\\\"Arial Narrow\\\", Arial, sans-serif\"." },
            { name: "SIZESMALL", type: "string", required: false, description: "Spec 3.4. Font size at viewports up to 760px wide." },
            { name: "LETTERSPACING", type: "string", required: false, description: "Spec 3.4. Letter spacing in px or em, e.g. \"0.03em\"." },
            { name: "MARGINTOP", type: "string", required: false, description: "Spec 3.4. Space before this link's line." },
            { name: "MINWIDTH", type: "string", required: false, description: "Spec 3.4. Minimum pill width, e.g. \"200px\" (CSS min-width)." },
            { name: "SHADOW", type: "string", required: false, description: "Spec 3.4. Pill box shadow, e.g. \"0 10px 28px rgba(226,35,26,0.35)\" or a preset." },
            { name: "LINEHEIGHT", type: "string", required: false, description: "Spec 3.4. Line-height multiplier used for this link's height and row pitch, e.g. \"1.6\"." },
            { name: "MARGINBOTTOM", type: "string", required: false, description: "Spec 3.4. Space after this link's line (row gap in link lists), e.g. \"8px\"." },
            { name: "CLASS", type: "string", required: false, description: "Spec 3.4. Apply style classes from STYLES: CLASS \"card featured\" (later classes win; this element's own props win over all classes). Default utility classes row, col-1..12, col-md-1..12 (tablet) and col-sm-1..12 (mobile) are always available without a STYLES definition. Unknown class is KL3043." },
            { name: "DISABLED", type: "string", required: false, description: "Spec 3.4. \"true\" dims the button and makes it unclickable." },
            { name: "FOCUSCOLOR", type: "string", required: false, description: "Spec 3.4. Focus ring colour." },
            { name: "FOCUSRING", type: "string", required: false, description: "Spec 3.7. \"always\" = ring on pointer focus too; default keyboard-only." },
            { name: "HIDE", type: "string", required: false, description: "Spec 3.4. Hide at a breakpoint: \"small\" | \"mid\"." },
            ...EFFECT_STYLE_PROPS,
        ],
        example: 'LINK\n    TEXT "About"\n    URL "/about"\nEND',
        description: "Hyperlink block. URL is required (KL3002). ACTIVE TRUE highlights the link (sidebar current chapter). BACKGROUND turns it into a pill CTA link (spec 3.0).",
    },
    {
        name: "BUTTON",
        kind: "propBlock",
        props: [
            { name: "TEXT", type: "string", required: false, description: "Button label. The inline form BUTTON \"Label\" sets this without a block." },
            { name: "ACTION", type: "string", required: false, values: [...ACTIONS], description: "OPEN_CONTACT scrolls to the contact form; SUBMIT_FORM submits the enclosing form (KL3004 otherwise)." },
            { name: "ONCLICK", type: "string", required: false, description: "Spec 3.7 safe interaction: \"TOGGLE <id>\" / \"SHOW <id>\" / \"HIDE <id>\" (element with that ID), \"OPEN <id>\" / \"CLOSE <id>\" (a MODAL), \"COPY <text>\" (copy text to the clipboard), \"SHARE\" (Web Share API, falls back to copying the page link). Also written ON CLICK TOGGLE \"<id>\". Unknown verbs are KL3048; unknown ids are KL3047. No arbitrary JavaScript ever runs." },
            { name: "VARIANT", type: "string", required: false, values: [...BUTTON_VARIANTS], description: "primary (default, the BUTTON style colours), dark (dark #282A35 background, white text), outline (transparent with a coloured border and text) or pill (fully rounded) (KL3010 otherwise)." },
            { name: "BACKGROUND", type: "string", required: false, description: "Spec 3.0. This button's background colour, overriding the BUTTON style (e.g. a red call button beside a green WhatsApp button)." },
            { name: "COLOR", type: "string", required: false, description: "Spec 3.0. This button's text colour, overriding the BUTTON style." },
            { name: "WIDTH", type: "string", required: false, description: "Spec 3.0. \"full\" stretches the button to its column width; a size such as \"220px\" fixes its width (KL3010 otherwise)." },
            { name: "INLINE", type: "boolean", required: false, description: "Spec 3.1. TRUE makes the button flow in a wrapping row with neighbouring INLINE buttons/links instead of taking its own line." },
            { name: "SIZE", type: "string", required: false, description: "Spec 3.4. Button font size, e.g. \"16px\" (default: the base size)." },
            { name: "PADDING", type: "string", required: false, description: "Spec 3.4. Button padding, e.g. \"14px 26px\": the height is the text line-height plus the vertical padding and borders (CSS box model)." },
            { name: "ICON", type: "string", required: false, description: "Spec 3.4. Named inline-SVG icon (facebook, instagram, tiktok, whatsapp, phone, mail, map-pin, star, google) or icon image URL, drawn inside the button before the text." },
            { name: "ICONSIZE", type: "string", required: false, description: "Spec 3.4. ICON box size, e.g. \"17px\" (default \"17px\")." },
            { name: "ICONONLY", type: "boolean", required: false, description: "Named social ICON only; TEXT becomes the accessible label." },
            { name: "ICONGAP", type: "string", required: false, description: "Spec 3.4. Gap in px between the icon and the label (default 12.4px)." },
            { name: "FONT", type: "string", required: false, description: "Spec 3.4. Font stack for this button." },
            { name: "WEIGHT", type: "string", required: false, description: "Spec 3.4. Font weight for this button, e.g. \"800\"." },
            { name: "SIZESMALL", type: "string", required: false, description: "Spec 3.4. Font size at viewports up to 760px wide." },
            { name: "MARGINTOP", type: "string", required: false, description: "Spec 3.4. Space before the button." },
            { name: "LINEHEIGHT", type: "string", required: false, description: "Spec 3.4. Line-height multiplier for the button label height (default 1.6). HTML <button> elements use a normal line-height (~1.15) in browsers; set \\\"1.15\\\" with MINHEIGHT to reproduce a native submit button's height." },
            { name: "MINHEIGHT", type: "string", required: false, description: "Spec 3.4. Minimum button height, e.g. \\\"52px\\\" (CSS min-height)." },
            { name: "MARGINBOTTOM", type: "string", required: false, description: "Spec 3.4. Space after the button." },
            { name: "DISABLED", type: "string", required: false, description: "Spec 3.4. \"true\" dims the button and makes it unclickable." },
            { name: "FOCUSCOLOR", type: "string", required: false, description: "Spec 3.4. Focus ring colour." },
            { name: "FOCUSRING", type: "string", required: false, description: "Spec 3.7. \"always\" = ring on pointer focus too; default keyboard-only." },
            { name: "MINWIDTH", type: "string", required: false, description: "Spec 3.4. Minimum button width, e.g. \"200px\"." },
            { name: "SHADOW", type: "string", required: false, description: "Spec 3.4. Button box shadow, e.g. \"0 10px 28px rgba(226,35,26,0.35)\" or a preset." },
            { name: "RADIUS", type: "string", required: false, description: "Spec 3.4. Button corner radius override, e.g. \"999px\"." },
            { name: "BORDER", type: "string", required: false, description: "Spec 3.4. Button border, e.g. \"2px solid rgba(255,255,255,0.14)\" (counts into the box height like CSS)." },
            { name: "CLASS", type: "string", required: false, description: "Spec 3.4. Apply style classes from STYLES: CLASS \"card featured\" (later classes win; this element's own props win over all classes). Default utility classes row, col-1..12, col-md-1..12 (tablet) and col-sm-1..12 (mobile) are always available without a STYLES definition. Unknown class is KL3043." },
            { name: "HIDE", type: "string", required: false, description: "Spec 3.4. Hide at a breakpoint: \"small\" | \"mid\"." },
            ...EFFECT_STYLE_PROPS,
        ],
        example: 'BUTTON\n    TEXT "Get Started"\n    ACTION "OPEN_CONTACT"\nEND',
        description: "Button block, or inline: BUTTON \"Label\" on one line. VARIANT \"dark\" renders the dark secondary style; \"outline\" and \"pill\" are the spec-3.0 variants.",
    },
    {
        name: "INPUT",
        kind: "propBlock",
        props: [
            { name: "TYPE", type: "string", required: true, values: [...INPUT_TYPES], description: "Field type (KL3008 otherwise)." },
            { name: "NAME", type: "string", required: true, description: "Field name; also derives the element ID, so names must be unique per page (KL3013)." },
            { name: "PLACEHOLDER", type: "string", required: false, description: "Placeholder text shown in the empty field." },
            { name: "LABEL", type: "string", required: false, description: "Visible field label shown above the field. Defaults to NAME humanised (availability_time -> Availability time); NAME itself is the submission key." },
            { name: "REQUIRED", type: "boolean", required: false, description: "TRUE makes the field required." },
            { name: "OPTIONS", type: "string", required: false, description: "Spec 3.4. For TYPE \"SELECT\": choices separated by \"|\", e.g. \"Luton|Dunstable|Other\". The PLACEHOLDER is the empty prompt. Spec 3.11: for TYPE \"PILLS\" the same list renders as tappable pill multi-select checkboxes (at least two options; KL3113 otherwise)." },
            { name: "FULL", type: "string", required: false, description: "Spec 3.4. \"true\" spans both columns of a 2-column FORM grid." },
            { name: "HEIGHT", type: "string", required: false, description: "Spec 3.4. Field box height, e.g. \"52px\" (TEXTAREA default \"130px\")." },
            { name: "PADDING", type: "string", required: false, description: "Spec 3.4. Field inner padding, e.g. \"13px 15px\"." },
            { name: "RADIUS", type: "string", required: false, description: "Spec 3.4. Field corner radius, e.g. \"12px\"." },
            { name: "BACKGROUND", type: "string", required: false, description: "Spec 3.4. Field background colour, e.g. \"#010a1e\"." },
            { name: "BORDER", type: "string", required: false, description: "Spec 3.4. Field border, e.g. \"1px solid rgba(255,255,255,0.22)\"." },
            { name: "SIZE", type: "string", required: false, description: "Spec 3.4. Field text size, e.g. \"16px\"." },
            { name: "LABELSIZE", type: "string", required: false, description: "Spec 3.4. Field label size, e.g. \"14.72px\" (labels are weight 800)." },
            { name: "CLASS", type: "string", required: false, description: "Spec 3.4. Apply style classes from STYLES: CLASS \"card featured\" (later classes win; this element's own props win over all classes). Default utility classes row, col-1..12, col-md-1..12 (tablet) and col-sm-1..12 (mobile) are always available without a STYLES definition. Unknown class is KL3043." },
            { name: "DISABLED", type: "string", required: false, description: "Spec 3.4. \"true\" dims the field and makes it uneditable." },
            { name: "SEND", type: "string", required: false, description: "Spec 3.10. Comma-separated DESTINATION names this field is sent to, e.g. SEND \"crm,email\". Required on every INPUT once the FORM declares DESTINATIONs: a field with no SEND is KL3089 and a SEND naming an undeclared destination is KL3090. The field's value is POSTed only to its SEND destinations." },
            { name: "SHOWIF", type: "string", required: false, description: "Spec 3.7. Show this field only while another field matches: SHOWIF \"Experience EQUALS Yes\" (EQUALS, NOTEQUALS, EMPTY, NOTEMPTY). While hidden the field is disabled and never submits. The watched field must exist in the same FORM (KL3047)." },
            { name: "FOCUSCOLOR", type: "string", required: false, description: "Spec 3.4. Focus ring colour." },
            { name: "FOCUSRING", type: "string", required: false, description: "Spec 3.7. \"always\" = ring on pointer focus too; default keyboard-only." },
            { name: "HIDE", type: "string", required: false, description: "Spec 3.4. Hide at a breakpoint: \"small\" | \"mid\"." },
            ...EFFECT_STYLE_PROPS,
        ],
        example: 'INPUT\n    TYPE "EMAIL"\n    NAME "Email"\n    REQUIRED TRUE\nEND',
        description: "Form field. TYPE and NAME are required (KL3002). Only submits inside FORM (KL3011 elsewhere).",
    },
    {
        name: "VIDEO",
        kind: "propBlock",
        props: [
            { name: "SOURCE", type: "string", required: true, description: "Video URL or path (http:, https: or relative)." },
            { name: "WIDTH", type: "string", required: false, description: "Display width, e.g. \"640px\"." },
            { name: "HEIGHT", type: "string", required: false, description: "Display height, e.g. \"360px\"." },
            { name: "POSTER", type: "string", required: false, description: "Spec 3.11. Poster image shown before playback (and as the lightbox thumbnail). Recommended with LIGHTBOX and ONVIEW." },
            { name: "TITLE", type: "string", required: false, description: "Spec 3.11. Accessible name of the video, e.g. \"Studio tour\" (used in the lightbox button/dialog labels)." },
            { name: "LIGHTBOX", type: "boolean", required: false, description: "Spec 3.11. \"true\" (or bare LIGHTBOX) renders a poster button that opens the video in a dimmed overlay player (native dialog: Esc/backdrop close, focus returns). Without JavaScript the button is a link to the video file. KL3110 for other values." },
            { name: "ONVIEW", type: "boolean", required: false, description: "Spec 3.11. \"true\" (or bare ONVIEW) autoplays the video muted and looping while it is in view, pausing off-screen. Never autoplays under prefers-reduced-motion; controls stay available. KL3110 for other values." },
            { name: "BYTES", type: "string", required: false, description: "Spec 3.11. Declared byte size of the video file. ONVIEW videos over the 6 MB budget warn KL3111." },
            { name: "CLASS", type: "string", required: false, description: "Spec 3.4. Apply style classes from STYLES." },
            ...EFFECT_STYLE_PROPS,
        ],
        example: 'VIDEO\n    SOURCE "/videos/tour.mp4"\n    POSTER "/videos/tour.jpg"\n    TITLE "Studio tour"\n    LIGHTBOX "true"\nEND',
        description: "Video block (spec 3.11 options): SOURCE is required (KL3002). Plain VIDEO renders native controls; ONVIEW autoplays muted in view (never under reduced motion); LIGHTBOX opens a dimmed overlay player from a poster button (a plain link to the file without JavaScript). For a hero background video use VIDEOBG on the SECTION instead.",
    },
    {
        name: "FORM",
        kind: "form",
        props: FORM_PROPS,
        children: [...BODY_COMMANDS],
        example: 'FORM "Contact Form"\n    ACTION "web3forms"\n    SUBJECT "Website enquiry"\n    INPUT\n        TYPE "TEXT"\n        NAME "Full Name"\n    END\n    BUTTON\n        TEXT "Send"\n        ACTION "SUBMIT_FORM"\n    END\nEND',
        description: "Form container with an optional quoted title. INPUT children submit with the form; BUTTON ACTION \"SUBMIT_FORM\" submits it. Leading prop lines (spec 3.5) configure delivery: ACTION \"web3forms\" or an https endpoint makes the generated page POST the fields as JSON (honeypot included, success shown only on a confirmed 2xx response); without ACTION the form does not deliver and warns KL3041. Instance style props (COLUMNS/GAP) may also lead the block.",
    },
    {
        name: "INCLUDE",
        kind: "leaf",
        props: [],
        example: 'INCLUDE "partials/header.kelik"',
        description: "Compile-time inclusion (spec 3.5): splices the body commands of a partial file in place. Partials hold bare body commands (no PAGE wrapper) and may INCLUDE further partials; cycles and missing files are KL3038. Diagnostics inside a partial name the partial file. Paths resolve relative to the including file (project builds and CLI compiles provide the resolver).",
    },
    {
        name: "LAYOUT",
        kind: "block",
        props: [],
        children: ["HEAD", "STYLE", "BODY"],
        example: 'LAYOUT "main"',
        description: "Shared page shell (spec 3.5). In a page, the line LAYOUT \"main\" applies the named layout file: its HEAD theme and STYLE merge under the page's own (page wins), and its BODY wraps the page BODY at the SLOT. Layout files live in kelik.json \"layouts\" or layouts/<name>.kelik and contain one LAYOUT block with HEAD/STYLE/BODY. Layout nav links for the current page are marked ACTIVE automatically. Unknown layouts, missing/duplicate SLOTs and nested layouts are KL3039.",
    },
    {
        name: "SLOT",
        kind: "leaf",
        props: [],
        example: 'SLOT "content"',
        description: "Content slot inside a LAYOUT file's BODY (spec 3.5): replaced by the page's BODY children during layout merge. Exactly one per layout; a SLOT surviving into a page is KL3039.",
    },
    {
        name: "PAGES",
        kind: "leaf",
        props: [],
        example: "PAGES",
        description: "Generated navigation (spec 3.5): expands to one LINK per entry of the kelik.json \"pages\" list, with the current page's link marked ACTIVE. Typically placed inside a layout NAV. Without a project page list it warns KL3039 and renders nothing.",
    },
    {
        name: "TABS",
        kind: "container",
        props: [
            { name: "ID", type: "string", required: false, description: "Widget id (auto-assigned k-tabs-N when absent)." },
            { name: "ACTIVE", type: "string", required: false, description: "Spec 3.7. 1-based initially selected tab (default 1; KL3048 out of range)." },
            { name: "AUTO", type: "string", required: false, description: "Spec 3.11. Auto-advance interval in milliseconds, e.g. \"5000\" (2000–60000; KL3112 outside). A progress line fills under the active tab; auto-advance pauses on hover, focus, manual selection and under prefers-reduced-motion." },
            { name: "CLASS", type: "string", required: false, description: "Spec 3.4. Apply style classes from STYLES." },
        ],
        children: ["TAB"],
        example: 'TABS\n    AUTO "5000"\n    TAB "Manual"\n        P "Manual lessons in a dual-control Golf."\n    END\n    TAB "Automatic"\n        P "Automatic lessons for a calmer start."\n    END\nEND',
        description: "Tabbed panels (spec 3.7): holds TAB blocks only (KL3048 otherwise). HTML renders the WAI-ARIA tabs pattern (arrow-key navigation, aria-selected); canvas draws a tab bar with keyboard-focusable tabs. Spec 3.11 AUTO adds timed auto-advance with a progress line (paused on hover/focus/reduced-motion). Every panel's content is in the mirror.",
    },
    {
        name: "TAB",
        kind: "container",
        props: [],
        children: [...BODY_COMMANDS],
        example: 'TAB "Manual"\n    P "Manual lessons."\nEND',
        description: "One tab panel (spec 3.7): TAB \"Label\" plus panel content. Only inside TABS (KL3048 elsewhere).",
    },
    {
        name: "PLAYGROUND",
        kind: "container",
        props: [
            { name: "COMPILER", type: "string", required: false, description: "Spec 3.9. URL of the in-browser Kelik compiler bundle (relative same-origin path such as \"kelik-compiler.js\", or https). The HTML target loads it and compiles the visitor's edits live; outputs are real compiler output. KL3076 when missing or not a valid URL." },
            { name: "HEIGHT", type: "string", required: false, description: "Spec 3.9. Preview height, e.g. \"420px\" (default 420px; KL3076 when malformed)." },
            { name: "ID", type: "string", required: false, description: "Widget id (auto-assigned k-pg-N when absent)." },
            { name: "CLASS", type: "string", required: false, description: "Spec 3.4. Apply style classes from STYLES." },
        ],
        children: ["PRESET"],
        example: 'PLAYGROUND\n    COMPILER "kelik-compiler.js"\n    PRESET "Hello page"\n        CODE "PAGE \\"Hello\\"\\nBODY\\n    H1 \\"Hello\\"\\nEND BODY\\nEND PAGE"\n    END\nEND',
        description: "Live Kelik playground (spec 3.9): holds PRESET blocks only (KL3076 otherwise). HTML emits an editor with preset buttons, a live preview iframe, diagnostics and the real output size/proof summary, wired to the COMPILER bundle. Spec 3.10 adds share links: the Copy share link button encodes the editor source into the URL hash (deflate + base64url), and opening such a link loads that source into the editor; an invalid hash loads the default preset. Canvas renders the presets as code samples with a note; the mirror carries the same text. Without JavaScript the presets remain readable as code.",
    },
    {
        name: "PRESET",
        kind: "container",
        props: [],
        children: ["CODE"],
        example: 'PRESET "Hello page"\n    CODE "PAGE \\"Hello\\"\\nBODY\\n    H1 \\"Hello\\"\\nEND BODY\\nEND PAGE"\nEND',
        description: "One playground preset (spec 3.9): PRESET \"Label\" plus one CODE block holding Kelik source. Only inside PLAYGROUND (KL3076 elsewhere).",
    },
    {
        name: "ACCORDION",
        kind: "container",
        props: [
            { name: "ID", type: "string", required: false, description: "Widget id (auto-assigned k-acc-N when absent)." },
            { name: "MULTI", type: "boolean", required: false, description: "Spec 3.7. TRUE allows several items open at once (default: opening one closes the others)." },
            { name: "OPEN", type: "string", required: false, description: "Spec 3.7. 1-based initially open item (default: all closed; KL3048 out of range)." },
            { name: "CLASS", type: "string", required: false, description: "Spec 3.4. Apply style classes from STYLES." },
        ],
        children: ["ITEM"],
        example: 'ACCORDION\n    ITEM "How much are lessons?"\n        P "From £38 per hour."\n    END\n    ITEM "Which areas do you cover?"\n        P "Luton, Dunstable and Leighton Buzzard."\n    END\nEND',
        description: "Collapsible sections (spec 3.7): holds ITEM blocks only (KL3048 otherwise). Each item header is a real button with aria-expanded in HTML; canvas headers are keyboard-focusable hit regions. All item content is in the mirror.",
    },
    {
        name: "MODAL",
        kind: "container",
        props: [
            { name: "TITLE", type: "string", required: false, description: "Spec 3.7. Dialog heading and accessible name (default: the modal id)." },
            { name: "CLOSE", type: "string", required: false, description: "Spec 3.7. Close button text (default \"Close\")." },
            { name: "TRIGGER", type: "string", required: false, description: "Popup trigger: open automatically without a click. Comma-separated, any one fires: \"load:5s\" (delay after page load), \"scroll:50%\" (scroll depth), \"element:pricing\" (the element with that ID scrolls into view; unknown ids are KL3180), \"idle:30s\" (inactivity), \"exit\" (exit intent — pointer leaves towards the browser chrome). Click opening via ONCLICK keeps working. Malformed triggers are KL3180." },
            { name: "FREQUENCY", type: "string", required: false, description: "How often an automatic popup may open: \"once\" (once per browser), \"session\" (once per tab session), \"always\" (every trigger), \"cap:3\" or \"cap:3/7d\" (at most 3 opens, optionally in a rolling 7-day window). Counted only when the popup actually opens; stored in the visitor's browser storage. Malformed values are KL3180." },
            { name: "DEVICE", type: "string", required: false, description: "Popup device rule: \"mobile\", \"tablet\", \"desktop\" or alternatives like \"mobile|tablet\" (widths: mobile up to 760px, tablet to 1024px). Automatic triggers only fire on matching devices; a click opener still works everywhere unless SHOWWHEN also gates it. KL3180 otherwise." },
            { name: "REFERRER", type: "string", required: false, description: "Popup referrer rule: host text alternatives such as \"google.com|bing.com\", or \"direct\" for visitors with no referrer. Automatic triggers only fire for matching referrers. KL3180 otherwise." },
            { name: "SCHEDULE", type: "string", required: false, description: "Popup schedule window: \"2026-12-01..2026-12-31\" or datetimes; either end may be omitted. A bare end date covers that whole day in the visitor's local time. Automatic triggers only fire inside the window. KL3180 otherwise." },
            { name: "CLOSEAFTERSUBMIT", type: "boolean", required: false, description: "TRUE closes the popup shortly after a form inside it is confirmed submitted (the success message shows first). Only a confirmed 2xx submission counts — never a failed or unconnected form." },
            { name: "SHOWWHEN", type: "string", required: false, description: "Popup display condition: where this popup may appear, e.g. SHOWWHEN \"page:post, category:news\" (see the SHOWWHEN element prop). Gates automatic triggers and click opening alike." },
            { name: "HIDEWHEN", type: "string", required: false, description: "Popup display exclusion, e.g. HIDEWHEN \"page:404, user:signed-in\". Same vocabulary as SHOWWHEN." },
            { name: "CLASS", type: "string", required: false, description: "Spec 3.4. Apply style classes from STYLES." },
        ],
        children: [...BODY_COMMANDS],
        example: 'MODAL "book"\n    TITLE "Book a lesson"\n    P "Call 07700 900123 or send the form."\nEND',
        description: "Modal dialog (spec 3.7): MODAL \"id\" plus content; a BUTTON opens it with ONCLICK \"OPEN <id>\" (KL3047 for unknown ids, KL3049 when nothing opens it and no TRIGGER is set). TRIGGER/FREQUENCY/DEVICE/REFERRER/SCHEDULE/CLOSEAFTERSUBMIT make it a popup with automatic opening rules, and SHOWWHEN/HIDEWHEN target where it may appear (KL3179/KL3180 when malformed). HTML uses the native <dialog> (Esc and backdrop close, focus returns to the opener); canvas draws a dimmed overlay card with trapped focus. Content is in the mirror.",
    },
    {
        name: "COUNTDOWN",
        kind: "propBlock",
        props: [
            { name: "LABEL", type: "string", required: false, description: "Spec 3.7. Text before the timer, e.g. \"Offer ends in\"." },
            { name: "DONE", type: "string", required: false, description: "Spec 3.7. Text shown after the target passes (default \"Countdown finished\")." },
        ],
        example: 'COUNTDOWN "2027-01-01T09:00"\n    LABEL "New year offer ends in"\n    DONE "Offer ended"\nEND',
        description: "Live countdown (spec 3.7) to an ISO date or datetime (KL3048 when malformed). Updates every second; without JavaScript it shows the target date. Naive datetimes use the visitor's local time.",
    },
    {
        name: "OPENHOURS",
        kind: "propBlock",
        props: [
            { name: "HOURS", type: "string", required: true, description: "Spec 3.7. Opening hours: \"Mo-Fr 09:00-17:00; Sa 10:00-14:00; Su closed\". Days Mo/Tu/We/Th/Fr/Sa/Su, ranges and comma lists; a close before its open runs past midnight. KL3048 when malformed." },
            { name: "OPEN", type: "string", required: false, description: "Spec 3.7. Badge text while open (default \"Open now\"); {closes} expands to the closing time." },
            { name: "CLOSED", type: "string", required: false, description: "Spec 3.7. Badge text while closed (default \"Closed\"); {next} expands to the next opening, {hours} to the HOURS text." },
        ],
        example: 'OPENHOURS\n    HOURS "Mo-Fr 09:00-17:00; Sa 10:00-14:00; Su closed"\n    OPEN "Open now — call us"\n    CLOSED "Closed — opens {next}"\nEND',
        description: "Live open/closed badge (spec 3.7) computed from HOURS in the visitor's local time, refreshed every minute. Without JavaScript it shows the opening hours text.",
    },
    {
        name: "LIVECONTENT",
        kind: "propBlock",
        props: [
            { name: "TITLE", type: "string", required: true, description: "Snapshot heading shown before the live content loads, without JavaScript, and if the API is unreachable. Replaced by the database row's title on fetch." },
            { name: "EXCERPT", type: "string", required: false, description: "Snapshot excerpt (hidden until filled when omitted)." },
            { name: "BODY", type: "string", required: false, description: "Snapshot body text (hidden until filled when omitted)." },
            { name: "PHOTO", type: "string", required: false, description: "Snapshot photo: an https address or site-relative image path. KL3184 otherwise." },
            { name: "ALT", type: "string", required: false, description: "Photo alt text (default: the TITLE)." },
            { name: "CLASS", type: "string", required: false, description: "Apply style classes from STYLES." },
        ],
        example: 'LIVECONTENT "welcome"\n    TITLE "Welcome"\n    BODY "Snapshot text shown until the live content loads."\nEND',
        description: "Live content slot (3.20.24): LIVECONTENT \"slug\" renders a snapshot article that the Live API runtime fills from the owner's MySQL/Postgres database (edited in Studio → Live API → Content) with no rebuild or redeploy. Needs \"sql\": { \"apiUrl\": \"https://…\" } in kelik.json; without it the snapshot is static. Malformed slug, missing TITLE or a bad PHOTO is KL3184. Canvas draws the snapshot.",
    },
    {
        name: "EFFECT",
        kind: "leaf",
        props: [
            { name: "COUNT", type: "string", required: false, description: "Spec 3.11. PARTICLES only: particle count, a whole number such as \"90\" (default 90). The particle budget caps one effect at 160 and the page at 320; exceeding either is KL3102 unless RELAXED records a reason (KL3103). Counts auto-scale down on narrow screens at runtime." },
            { name: "COLOR", type: "string", required: false, description: "Spec 3.11. PARTICLES only: particle colour, e.g. \"#FFFFFF\" (default \"#6E9BFF\"). Particles draw at capped alpha behind the content, so the section's contrast proof is unchanged. Invalid colours are KL3101." },
            { name: "SPEED", type: "string", required: false, values: ["slow", "normal", "fast"], description: "Spec 3.11. PARTICLES only: drift speed — \"slow\", \"normal\" (default) or \"fast\". Anything else is KL3101." },
            { name: "LINKED", type: "boolean", required: false, description: "Spec 3.11. PARTICLES only: TRUE (or bare LINKED) draws faint lines between nearby particles. Default FALSE." },
            { name: "RELAXED", type: "string", required: false, description: "Spec 3.11. PARTICLES only: RELAXED \"reason\" downgrades a particle-budget exceedance (KL3102) to warning KL3103 and records the reason in the proof record. RELAXED without a reason is KL3104." },
            { name: "STAGGER", type: "string", required: false, description: "Spec 3.11. REVEAL only: per-child reveal delay in milliseconds, \"0\" to \"2000\" (default \"90\"). Children reveal in order as the container scrolls into view. With WORDS, STAGGER is the per-word delay." },
            { name: "WORDS", type: "boolean", required: false, description: "Spec 3.11. REVEAL only: TRUE (or bare WORDS) reveals text children word by word — words fade/rise in sequence while the full text stays in the DOM and mirror. Non-text children reveal as whole elements. KL3120 when the container has no text child to reveal." },
            { name: "DEPTH", type: "string", required: false, description: "Spec 3.11. PARALLAX only: lag strength from \"0\" (none) to \"1\" (strongest), e.g. \"0.3\" (default). Applies to the container's decorative layer (background image, gradient or particles)." },
            { name: "FROM", type: "string", required: false, description: "Spec 3.11. GRADIENT only: first gradient stop colour (default \"#E8F0FE\"). Both stops must keep the container's text at WCAG AA contrast (KL3108)." },
            { name: "TO", type: "string", required: false, description: "Spec 3.11. GRADIENT only: second gradient stop colour (default \"#F3E8FD\"). Both stops must keep the container's text at WCAG AA contrast (KL3108)." },
            { name: "ANGLE", type: "string", required: false, description: "Spec 3.11. GRADIENT only: gradient angle in degrees, \"-360\" to \"360\" (default \"135\", CSS linear-gradient convention)." },
        ],
        example: 'SECTION\n    EFFECT PARTICLES COUNT "90" COLOR "#FFFFFF" SPEED "slow" LINKED\n    EFFECT REVEAL STAGGER "120"\n    H1 "Welcome"\nEND',
        description: "Declarative visual effect (spec 3.11) decorating its parent SECTION, HEADER, FOOTER or DIV (KL3105 elsewhere). EFFECT PARTICLES draws drifting dots (optionally LINKED) on a decorative canvas behind the content; EFFECT REVEAL fades/rises the container's children in with a STAGGER as they scroll into view; EFFECT PARALLAX lags the decorative layer (background image, gradient or particles) by DEPTH; EFFECT GRADIENT animates a two-stop gradient behind the content. One EFFECT line per kind per container (KL3106). Effects are decorative by contract: pointer-events none, aria-hidden, transform/opacity only (zero layout shift), the effects runtime ships only when effects are used, and every effect is disabled under prefers-reduced-motion with content fully visible (no-JS visitors always see everything). Unknown kinds/options are KL3100, invalid values KL3101, particle-budget exceedances KL3102 (RELAXED \"reason\" downgrades to KL3103, recorded in the proof), effects with nothing to act on warn KL3107, and gradient stops that would drop text below AA contrast are KL3108. The proof record lists the effects and particle budget; `kelik verify` recomputes them from the document markers.",
    },
    {
        name: "BIND",
        kind: "container",
        props: [
            { name: "EMPTY", type: "string", required: false, description: "Spec 3.12. Note shown when the collection has no rows (default \"Nothing here yet — check back soon.\")." },
            { name: "REFRESH", type: "string", required: false, description: "Spec 3.12. Live re-fetch interval in seconds: \"0\" (fetch once on load, the default) or \"15\" to \"3600\". KL3127 outside." },
            { name: "LIVE", type: "boolean", required: false, description: "Spec 3.12. TRUE (or the LIVE header keyword) makes this binding live even when the table is not marked LIVE." },
            { name: "CLASS", type: "string", required: false, description: "Spec 3.4. Apply style classes from STYLES." },
            { name: "ID", type: "string", required: false, description: "Widget id." },
            { name: "QUERY", type: "string", required: false, description: "Internal normalisation marker: QUERY blocks parse to a binding carrying QUERY \"true\" plus LIMIT/SORT/ORDER. Writing it by hand on BIND gives the same compile-time loop; prefer the QUERY block." },
            { name: "LIMIT", type: "string", required: false, description: "QUERY only: maximum rows rendered, \"1\" to \"100\" (KL3177)." },
            { name: "SORT", type: "string", required: false, values: [...QUERY_SORTS], description: "QUERY only: sort by \"date\", \"title\" or \"price\" (KL3177)." },
            { name: "ORDER", type: "string", required: false, values: [...QUERY_ORDERS], description: "QUERY only: \"asc\" or \"desc\" (KL3177)." },
        ],
        children: ["TEMPLATE"],
        example: 'BIND "prices"\n    TEMPLATE\n        H3 "{name}"\n        P "From £{price} per month"\n    END TEMPLATE\nEND BIND',
        description: "Live-Data content binding (spec 3.12): renders one TEMPLATE row per record of a typed DATA collection, with {field} placeholders substituted from the row ({{ is a literal brace). The build bakes a snapshot of the rows into the page (RECORD seeds, refreshed at build time when kelik.json \"live\" is configured), so SEO, no-JS and first paint always show real content. When the table is LIVE (DATA \"prices\" LIVE) or the BIND is LIVE, a small runtime fetches the collection JSON, validates it against the typed schema, and swaps the rows in place — an admin edit goes live with no rebuild; a failed or invalid fetch keeps the last good snapshot. Placeholders may appear in leaf text and in URL/SOURCE/SRC/ALT/CAPTION/TEXT/LABEL/TITLE props; template nodes are Leaf, Container, Image, Link, Button, Use and Effect only. Unknown tables are KL3121, unknown placeholder fields KL3122, unresolvable read URLs KL3123, private/password/owner/encrypted fields KL3124, non-public backends KL3125, template problems KL3126, bad LIVE/REFRESH values KL3127, schema-less live tables KL3128, BIND inside FORM KL3129. The proof record carries each binding's snapshot hash; `kelik verify` recomputes it.",
    },
    {
        name: "QUERY",
        kind: "container",
        props: [
            { name: "LIMIT", type: "string", required: false, description: "Maximum rows rendered, \"1\" to \"100\" (unset renders every snapshot row). May sit on the QUERY header line or as a prop line. KL3177 outside that range." },
            { name: "SORT", type: "string", required: false, values: [...QUERY_SORTS], description: "Sort snapshot rows by \"date\" (date/created/date_label field), \"title\" (title or name field) or \"price\" (price or amount field, numeric). The source must carry that field (KL3177). Unset keeps source order." },
            { name: "ORDER", type: "string", required: false, values: [...QUERY_ORDERS], description: "Sort direction: \"asc\" or \"desc\". Default: \"desc\" for SORT \"date\" (newest first), \"asc\" otherwise. ORDER without SORT reverses source order when \"desc\"." },
            { name: "EMPTY", type: "string", required: false, description: "Note shown when the query has no rows (defaults name the source, e.g. \"No posts yet — check back soon.\")." },
            { name: "CLASS", type: "string", required: false, description: "Spec 3.4. Apply style classes from STYLES." },
            { name: "ID", type: "string", required: false, description: "Widget id." },
        ],
        children: ["TEMPLATE"],
        example: 'QUERY "posts" LIMIT "3" SORT "date" ORDER "desc"\n    TEMPLATE\n        H3 "{title}"\n        P "{excerpt}"\n    END TEMPLATE\nEND QUERY',
        description: "Compile-time content loop: renders one TEMPLATE row per snapshot record, sorted and limited at build time (deterministic; no runtime fetch — LIVE/REFRESH are KL3177, use BIND for live refresh). Source is \"posts\", \"post\" (the single current post), \"products\", \"comments\", \"pages\", \"categories\", \"tags\", \"archives\", \"feed\", or any DATA table name. Rows come from the table's LOCAL RECORD seeds, from build-supplied snapshot rows (compile option liveSnapshots keyed by source name), or — for \"products\" with a SHOP block and no DATA \"products\" table — from the SHOP products. With no rows the EMPTY note renders. Built-in sources need no DATA declaration: placeholders validate against their built-in fields; a declared DATA table's own FIELD schema wins when present. Unknown sources are KL3121, unknown placeholders KL3122, private fields KL3124, template problems KL3126, bad LIMIT/SORT/ORDER KL3177, QUERY inside FORM KL3129.",
    },
    {
        name: "COUNTER",
        kind: "propBlock",
        props: [
            { name: "PREFIX", type: "string", required: false, description: "Spec 3.11. Text before the number, e.g. \"£\"." },
            { name: "SUFFIX", type: "string", required: false, description: "Spec 3.11. Text after the number, e.g. \"/10\" or \"+\"." },
            { name: "LABEL", type: "string", required: false, description: "Spec 3.11. Caption under the number, e.g. \"Google rating\"." },
            { name: "DURATION", type: "string", required: false, description: "Spec 3.11. Count-up duration in milliseconds, \"0\" to \"10000\" (default \"1600\"). KL3109 outside." },
            { name: "DECIMALS", type: "string", required: false, description: "Spec 3.11. Decimal places shown while counting, \"0\" to \"3\" (default: inferred from the value, e.g. \"9.7\" → 1)." },
            { name: "CLASS", type: "string", required: false, description: "Spec 3.4. Apply style classes from STYLES." },
        ],
        example: 'COUNTER "9.7"\n    SUFFIX "/10"\n    LABEL "Google rating"\nEND',
        description: "Animated counter (spec 3.11): counts up to the quoted final value when scrolled into view. The final value (with PREFIX/SUFFIX and LABEL) is the static text — no-JS, reduced-motion and the SEO mirror always show the finished number; the animation is decoration only. Non-numeric values are KL3109.",
    },
    {
        name: "STEP",
        kind: "container",
        props: [],
        children: [...BODY_COMMANDS],
        example: 'STEP "Your goals"\n    INPUT\n        TYPE "PILLS"\n        NAME "Goals"\n        OPTIONS "Strength|Fitness|Weight loss"\n    END\nEND',
        description: "One step of a STEPS multi-step FORM wizard (spec 3.11): STEP \"Label\" groups fields; the wizard validates the step before advancing. Inside a STEPS process list, STEP \"Title\" is one numbered item. A STEP anywhere else is KL3113 (form) or KL3117 (process).",
    },
    {
        name: "STEPS",
        kind: "container",
        props: [
            { name: "ID", type: "string", required: false, description: "Widget id." },
            { name: "CLASS", type: "string", required: false, description: "Spec 3.4. Apply style classes from STYLES." },
        ],
        children: ["STEP"],
        example: 'STEPS\n    STEP "Book"\n        P "Pick a time that suits you."\n    END\n    STEP "Train"\n        P "Meet your coach and start."\n    END\nEND',
        description: "Numbered process steps (spec 3.11): STEP \"Title\" items render as an ordered 1..n list with number badges (CSS counters in HTML, drawn badges on canvas — the numbers are decoration, titles and content carry the meaning in the mirror). Holds STEP blocks only; fewer than one STEP is KL3117.",
    },
    {
        name: "MOSAIC",
        kind: "container",
        props: [
            { name: "ID", type: "string", required: false, description: "Widget id." },
            { name: "CLASS", type: "string", required: false, description: "Spec 3.4. Apply style classes from STYLES." },
        ],
        children: ["IMAGE"],
        example: 'MOSAIC\n    IMAGE\n        SOURCE "/photos/studio.jpg"\n        ALT "The studio floor"\n        CAPTION "The studio"\n    END\n    IMAGE\n        SOURCE "/photos/coach.jpg"\n        ALT "Coach spotting a lift"\n        CAPTION "Coaching"\n    END\nEND',
        description: "Mosaic image grid (spec 3.11): IMAGE tiles (SOURCE/ALT/CAPTION) in an asymmetric dense grid — the first tile spans two rows, later tiles span columns — with the CAPTION as an overlay title. Holds IMAGE blocks only; non-IMAGE children or an empty mosaic are KL3117. Tiles keep IMAGE alt/caption semantics in the mirror.",
    },
    {
        name: "CUSTOM",
        kind: "propBlock",
        props: [
            { name: "HEIGHT", type: "string", required: false, description: "Iframe height, e.g. \"320px\" (default \"320px\"; a bare number means px; %, vh, vw, em, rem and ch also accepted). KL3175 when malformed. The canvas placeholder approximates non-px heights at 320px." },
            { name: "TITLE", type: "string", required: false, description: "Accessible name for the sandboxed iframe (default \"Custom block: <name>\")." },
            { name: "INPUT", type: "string", required: false, description: "Declares one editable input name for tooling, e.g. INPUT \"title\". Repeatable; names are unique slugs (KL3175 otherwise). Inputs are declarations only — the CODE is verbatim and never templated by the compiler." },
            { name: "CODE", type: "string", required: true, description: "The verbatim custom HTML/CSS/JS, as one quoted string. Required, exactly once (KL3175 otherwise). Secret-key patterns and javascript:/vbscript:/data:text/html URLs are refused (KL3174)." },
        ],
        example: 'CUSTOM "my-widget"\n    HEIGHT "320px"\n    INPUT "title"\n    CODE "<div class=\\"box\\">Hello</div>"\nEND CUSTOM',
        description: "Custom-code escape hatch: author-supplied HTML/CSS/JS that Kelik does NOT verify. The HTML target renders it in a sandboxed iframe (sandbox=\"allow-scripts\", never allow-same-origin, so it cannot reach the parent page, its DOM, cookies or storage) with the code attribute-escaped into srcdoc and a TITLE accessible name; the canvas target draws a labelled placeholder box and never executes it. Every CUSTOM block warns KL3173: the code is sandboxed and unverified, and Kelik guarantees (links, prices, accessibility, budgets, mirror equivalence) cover the rest of the page, not the block. The proof record lists the block count and names marked unverified, and kelik verify re-derives them from the data-kelik-custom markers and checks the sandbox contract. Secret keys never belong in CUSTOM code — it ships in the page (KL3174). Prefer a declarative construct (SHOP, TABS, COUNTDOWN, COMPONENT) whenever one fits; CUSTOM is for the widget none of them can express.",
    },
    {
        name: "AGENT",
        kind: "propBlock",
        props: [
            { name: "GOAL", type: "string", required: true, description: "What the agent must achieve, in plain words, e.g. GOAL \"Book a table for two on Friday\". Required (KL3185 otherwise)." },
            { name: "ALLOW", type: "string", required: false, description: "Comma list of tools the agent may use: look, click, double_click, right_click, move, drag, scroll, type, key, open_app, close_app, open_url, search_web, play_song, read_file, write_file, run_command, delete_file, install, wait. Default: all of them. Payment/login/password tools do not exist; naming one is KL3185." },
            { name: "MAXSTEPS", type: "string", required: false, description: "Step cap, 1-40 (default 25). The agent stops honestly at the cap instead of running forever." },
            { name: "CONFIRM", type: "string", required: false, values: ["risky", "always"], description: "risky (default): only delete/command/install ask first. always: every step asks. There is no never for risky steps." },
            { name: "LABEL", type: "string", required: false, description: "Button/card label shown on the page (default \"Do it with Kelik\")." },
        ],
        example: 'AGENT "book-table"\n    GOAL "Book a table for two on Friday evening"\n    ALLOW "look,click,type,key,open_url"\n    MAXSTEPS "20"\n    CONFIRM "risky"\nEND AGENT',
        description: "Declarative agent task (3.20.41): the page declares a goal and the exact tools allowed; the Kelik desktop/CLI agent (chosen model brain + screenshot + mouse/keyboard, step by step with verification) runs it under those limits. The HTML target renders a labelled card with the goal and a machine-readable task record (data-kelik-agent); the canvas target draws the same labelled card and never acts. Nothing runs from the web page itself — the visitor's own Kelik agent runs it, with their model and their confirmation for risky steps. Passwords and payments are never typed or made.",
    },
    {
        name: "AUDIO",
        kind: "propBlock",
        props: [
            { name: "SOURCE", type: "string", required: true, description: "Audio file URL or path (http:, https: or relative). KL3002 when missing, KL3003 for an unsafe scheme." },
            { name: "TITLE", type: "string", required: false, description: "Accessible name of the recording, e.g. \"Episode 12: Getting started\" (default \"Audio\"). Shown as the player label and in the mirror as a play link." },
            { name: "LOOP", type: "boolean", required: false, description: "TRUE loops playback. There is no autoplay: audio only starts when the visitor presses play." },
            { name: "CLASS", type: "string", required: false, description: "Apply style classes from STYLES." },
            ...EFFECT_STYLE_PROPS,
        ],
        example: 'AUDIO\n    SOURCE "/audio/episode-12.mp3"\n    TITLE "Episode 12: Getting started"\nEND AUDIO',
        description: "Audio player block: native controls, preload=\"metadata\", never autoplays. The HTML target renders an <audio controls> element labelled by TITLE; the canvas target draws a labelled placeholder and the mirror carries a play link to the file, so the recording is reachable on both targets.",
    },
    {
        name: "PULLQUOTE",
        kind: "container",
        props: [],
        children: [...BODY_COMMANDS],
        example: 'PULLQUOTE\n    P "\\"The line worth pulling out of the article.\\""\n    TEXT "— Who said it"\nEND PULLQUOTE',
        description: "Pull-quote: a short quotation lifted out of the surrounding text, set large with a rule beside it. Holds ordinary body commands (usually one P plus a TEXT attribution). Normalises to a styled DIV, so instance style props and classes work as usual.",
    },
    {
        name: "FOOTNOTES",
        kind: "container",
        props: [],
        children: ["NOTE"],
        example: 'FOOTNOTES\n    NOTE "First source, with enough detail to find it again."\n    NOTE "Second source."\nEND FOOTNOTES',
        description: "Numbered footnote list at the end of an article. Each NOTE child renders as a numbered entry (1., 2., …) in order; reference the numbers from the body text, e.g. P \"…as shown in the survey [1].\". A FOOTNOTES block with no NOTE, or a NOTE outside FOOTNOTES, is KL3178.",
    },
    {
        name: "NOTE",
        kind: "leaf",
        props: [],
        example: 'NOTE "The source for the claim above."',
        description: "One footnote inside FOOTNOTES. Takes one quoted string; numbering is automatic. KL3178 anywhere else.",
    },
    {
        name: "PAGEBREAK",
        kind: "leaf",
        props: [],
        example: "PAGEBREAK",
        description: "Page break: a ruled line on screen that starts a new printed page after it (CSS break-after: page). Takes no argument. For a plain visual divider without the print break, use a separator DIV instead.",
    },
    {
        name: "READMORE",
        kind: "propBlock",
        props: [
            { name: "URL", type: "string", required: true, description: "Where the full text lives: http:, https:, mailto:, tel: or a relative URL (KL3178 when missing, KL3003 for an unsafe scheme)." },
            { name: "TEXT", type: "string", required: false, description: "Link label (default \"Read more\"). Name the destination when several read-more links share a page." },
        ],
        example: 'READMORE\n    URL "/posts/getting-started"\n    TEXT "Read the full post"\nEND READMORE',
        description: "Read-more link at the end of an excerpt: a pill link to the full article. Normalises to a styled LINK.",
    },
    {
        name: "POSTTITLE",
        kind: "propBlock",
        props: [
            { name: "FALLBACK", type: "string", required: false, description: "Title shown when the build supplies no current post (default \"Your post title\")." },
            { name: "LEVEL", type: "string", required: false, values: ["1", "2", "3"], description: "Heading level: \"1\" (default), \"2\" or \"3\" (KL3178 otherwise)." },
        ],
        example: 'POSTTITLE\n    LEVEL "1"\nEND POSTTITLE',
        description: "Current post title as a heading. Renders the title field of the build-supplied \"post\" snapshot row (compile option liveSnapshots.post, one row — the same channel QUERY \"posts\" uses); with no row the FALLBACK shows, so the block is honest in a template preview. Normalises to a one-row QUERY \"post\" loop.",
    },
    {
        name: "POSTCONTENT",
        kind: "propBlock",
        props: [
            { name: "FALLBACK", type: "string", required: false, description: "Body shown when the build supplies no current post." },
        ],
        example: "POSTCONTENT\nEND POSTCONTENT",
        description: "Current post body (the content/body field of the \"post\" snapshot row), rendered as plain paragraphs — post content is data, never markup. FALLBACK shows when no row is supplied.",
    },
    {
        name: "POSTEXCERPT",
        kind: "propBlock",
        props: [
            { name: "FALLBACK", type: "string", required: false, description: "Excerpt shown when the build supplies no current post." },
        ],
        example: "POSTEXCERPT\nEND POSTEXCERPT",
        description: "Current post excerpt (the excerpt field of the \"post\" snapshot row). FALLBACK shows when no row is supplied.",
    },
    {
        name: "POSTIMAGE",
        kind: "propBlock",
        props: [
            { name: "FALLBACK", type: "string", required: false, description: "Image path shown when the build supplies no current post (default \"images/your-photo.jpg\")." },
            { name: "ALT", type: "string", required: false, description: "Alt text for the FALLBACK image; a supplied post row carries its own cover_alt." },
        ],
        example: 'POSTIMAGE\n    FALLBACK "images/your-photo.jpg"\n    ALT "Describe the featured photo"\nEND POSTIMAGE',
        description: "Current post featured image (cover + cover_alt of the \"post\" snapshot row). With no row, the FALLBACK image renders so the layout can be designed before a post exists.",
    },
    {
        name: "POSTDATE",
        kind: "propBlock",
        props: [
            { name: "FALLBACK", type: "string", required: false, description: "Date label shown when the build supplies no current post." },
            { name: "PREFIX", type: "string", required: false, description: "Text before the date, e.g. \"Published \" (kept with the fallback too)." },
        ],
        example: 'POSTDATE\n    PREFIX "Published "\nEND POSTDATE',
        description: "Current post date label (date_label of the \"post\" snapshot row). FALLBACK shows when no row is supplied.",
    },
    {
        name: "POSTAUTHOR",
        kind: "propBlock",
        props: [
            { name: "FALLBACK", type: "string", required: false, description: "Author name shown when the build supplies no current post." },
            { name: "PREFIX", type: "string", required: false, description: "Text before the name, e.g. \"By \" (kept with the fallback too)." },
        ],
        example: 'POSTAUTHOR\n    PREFIX "By "\nEND POSTAUTHOR',
        description: "Current post author name (author of the \"post\" snapshot row). FALLBACK shows when no row is supplied.",
    },
    {
        name: "POSTCATEGORIES",
        kind: "propBlock",
        props: [
            { name: "FALLBACK", type: "string", required: false, description: "Category list shown when the build supplies no current post." },
            { name: "PREFIX", type: "string", required: false, description: "Text before the list, e.g. \"Filed under \" (kept with the fallback too)." },
        ],
        example: 'POSTCATEGORIES\n    PREFIX "Filed under "\nEND POSTCATEGORIES',
        description: "Current post categories (the categories field of the \"post\" snapshot row, a comma-separated list). FALLBACK shows when no row is supplied.",
    },
    {
        name: "POSTTAGS",
        kind: "propBlock",
        props: [
            { name: "FALLBACK", type: "string", required: false, description: "Tag list shown when the build supplies no current post." },
            { name: "PREFIX", type: "string", required: false, description: "Text before the list, e.g. \"Tagged \" (kept with the fallback too)." },
        ],
        example: 'POSTTAGS\n    PREFIX "Tagged "\nEND POSTTAGS',
        description: "Current post tags (the tags field of the \"post\" snapshot row, a comma-separated list). FALLBACK shows when no row is supplied.",
    },
    {
        name: "POSTNAV",
        kind: "propBlock",
        props: [
            { name: "EMPTY", type: "string", required: false, description: "Note shown when the build supplies no current post (default names the missing neighbours)." },
        ],
        example: "POSTNAV\nEND POSTNAV",
        description: "Previous/next post navigation: links built from prev_title/prev_url and next_title/next_url of the \"post\" snapshot row. With no row the EMPTY note shows instead of dead links.",
    },
    {
        name: "COMMENTS",
        kind: "propBlock",
        props: [
            { name: "LIMIT", type: "string", required: false, description: "Maximum comments rendered, \"1\" to \"100\" (unset renders every supplied row). KL3178 outside that range." },
            { name: "EMPTY", type: "string", required: false, description: "Note shown when no comments are supplied (default \"No comments yet — be the first to reply.\")." },
        ],
        example: 'COMMENTS\n    LIMIT "20"\nEND COMMENTS',
        description: "Comment list for the current post: one entry per build-supplied \"comments\" snapshot row (author, date_label, body — approved comments only; moderation stays in Studio). Rows render in supplied order. Normalises to a QUERY \"comments\" loop; with no rows the EMPTY note shows.",
    },
    {
        name: "COMMENTFORM",
        kind: "propBlock",
        props: [
            { name: "ACTION", type: "string", required: false, description: "Where comments are posted: an https endpoint on your own backend (or \"web3forms\" with KEY). Without ACTION the form does not deliver and warns KL3041, like any FORM." },
            { name: "KEY", type: "string", required: false, description: "Web3Forms access key when ACTION is \"web3forms\"." },
            { name: "TITLE", type: "string", required: false, description: "Form heading (default \"Leave a comment\")." },
        ],
        example: 'COMMENTFORM\n    ACTION "https://example.com/api/comments"\nEND COMMENTFORM',
        description: "Comment form: name, email and comment fields with a submit button, delivered exactly like a FORM (honeypot, confirmed-2xx success, never fake success). Moderation of what arrives is the receiving backend's / Studio's job; nothing here publishes a comment by itself.",
    },
    {
        name: "LOGINOUT",
        kind: "propBlock",
        props: [
            { name: "LOGINURL", type: "string", required: false, description: "Sign-in route (default \"/login\")." },
            { name: "LOGOUTURL", type: "string", required: false, description: "Sign-out route (default \"/logout\")." },
            { name: "MODE", type: "string", required: false, values: ["both", "login", "logout"], description: "Which links render: \"both\" (default), \"login\" only or \"logout\" only (KL3178 otherwise). A static page cannot know the visitor's session, so \"both\" shows both routes." },
        ],
        example: 'LOGINOUT\n    LOGINURL "/login"\n    LOGOUTURL "/logout"\nEND LOGINOUT',
        description: "Log in / log out links to your own sign-in routes. Kelik pages are static, so the block renders the links you name; session-aware showing/hiding belongs to the host or backend behind those routes.",
    },
    {
        name: "PAGELIST",
        kind: "propBlock",
        props: [
            { name: "EMPTY", type: "string", required: false, description: "Note shown when the project page list is not available to this compile (default names the missing list)." },
        ],
        example: "PAGELIST\nEND PAGELIST",
        description: "List of the site's pages: expands to one link per kelik.json \"pages\" entry (the PAGES mechanism, current page marked active) during a project build. Compiled without a project page list it renders the EMPTY note instead of guessing pages.",
    },
    {
        name: "ARCHIVES",
        kind: "propBlock",
        props: [
            { name: "LIMIT", type: "string", required: false, description: "Maximum archive entries rendered, \"1\" to \"100\". KL3178 outside that range." },
            { name: "EMPTY", type: "string", required: false, description: "Note shown when no archive rows are supplied." },
        ],
        example: 'ARCHIVES\n    LIMIT "12"\nEND ARCHIVES',
        description: "Post archives by month: one link per build-supplied \"archives\" snapshot row (label, url, count), newest first when rows carry dates. Normalises to a QUERY \"archives\" loop; with no rows the EMPTY note shows.",
    },
    {
        name: "CATEGORIES",
        kind: "propBlock",
        props: [
            { name: "LIMIT", type: "string", required: false, description: "Maximum categories rendered, \"1\" to \"100\". KL3178 outside that range." },
            { name: "EMPTY", type: "string", required: false, description: "Note shown when no category rows are supplied." },
        ],
        example: "CATEGORIES\nEND CATEGORIES",
        description: "Category list with post counts: one link per build-supplied \"categories\" snapshot row (name, url, count). Normalises to a QUERY \"categories\" loop; with no rows the EMPTY note shows.",
    },
    {
        name: "TAGCLOUD",
        kind: "propBlock",
        props: [
            { name: "LIMIT", type: "string", required: false, description: "Maximum tags rendered, \"1\" to \"100\". KL3178 outside that range." },
            { name: "EMPTY", type: "string", required: false, description: "Note shown when no tag rows are supplied." },
        ],
        example: 'TAGCLOUD\n    LIMIT "30"\nEND TAGCLOUD',
        description: "Tag cloud: one pill link per build-supplied \"tags\" snapshot row (name, url, count), wrapping like a chip row. Normalises to a QUERY \"tags\" loop; with no rows the EMPTY note shows.",
    },
    {
        name: "LATESTCOMMENTS",
        kind: "propBlock",
        props: [
            { name: "LIMIT", type: "string", required: false, description: "Maximum comments rendered, \"1\" to \"100\" (default \"5\"). KL3178 outside that range." },
            { name: "EMPTY", type: "string", required: false, description: "Note shown when no comments are supplied." },
        ],
        example: 'LATESTCOMMENTS\n    LIMIT "5"\nEND LATESTCOMMENTS',
        description: "Latest comments across the site: newest build-supplied \"comments\" snapshot rows first (author, post_title, date_label, body excerpt), each linking to its post when the row carries a url. Normalises to a QUERY \"comments\" loop sorted by date.",
    },
    {
        name: "CALENDAR",
        kind: "propBlock",
        props: [
            { name: "MONTH", type: "string", required: true, description: "Month to draw as YYYY-MM, e.g. \"2026-12\" (KL3178 when missing or malformed). The month is explicit so compilation stays deterministic — the same source always draws the same calendar." },
            { name: "TITLE", type: "string", required: false, description: "Heading above the grid (default: the month name and year, e.g. \"December 2026\")." },
        ],
        example: 'CALENDAR\n    MONTH "2026-12"\nEND CALENDAR',
        description: "Month calendar grid (Monday-first) for the named MONTH, drawn as a table at compile time. Days are plain cells — link a day by placing your own LINKs around the block, or use ARCHIVES for month navigation.",
    },
    {
        name: "RSS",
        kind: "propBlock",
        props: [
            { name: "URL", type: "string", required: false, description: "Feed address visitors subscribe to (default \"blog.xml\", the feed Studio generates beside the blog index)." },
            { name: "TITLE", type: "string", required: false, description: "Heading and subscribe-link label (default \"Subscribe via RSS\")." },
            { name: "LIMIT", type: "string", required: false, description: "Maximum feed entries listed, \"1\" to \"100\" (default \"5\"). KL3178 outside that range." },
            { name: "EMPTY", type: "string", required: false, description: "Note shown when no feed rows are supplied; the subscribe link still renders." },
        ],
        example: 'RSS\n    URL "blog.xml"\n    LIMIT "5"\nEND RSS',
        description: "RSS block: a subscribe link to URL plus the latest entries from build-supplied \"feed\" snapshot rows (title, url, date_label). The compiler never fetches a feed at build time — rows arrive through the same snapshot channel as QUERY \"posts\", so output stays deterministic.",
    },
    {
        name: "AVATAR",
        kind: "propBlock",
        props: [
            { name: "SOURCE", type: "string", required: false, description: "Avatar image URL or path. Without SOURCE the NAME initials render instead." },
            { name: "ALT", type: "string", required: false, description: "Alt text for the avatar image (KL3014 when SOURCE is set without ALT)." },
            { name: "NAME", type: "string", required: false, description: "Person's name: initials fallback without SOURCE, and the caption beside the avatar when set." },
            { name: "SIZE", type: "string", required: false, description: "Avatar box size, e.g. \"64px\" (default \"64px\")." },
        ],
        example: 'AVATAR\n    SOURCE "images/your-avatar.jpg"\n    ALT "Portrait of the author"\n    NAME "Your name"\n    SIZE "64px"\nEND AVATAR',
        description: "Round avatar image with an optional name caption. With no SOURCE it renders the NAME initials in a circle, so author bylines work before a photo exists. SOURCE or NAME is required (KL3178).",
    },
    {
        name: "TEMPLATEPART",
        kind: "leaf",
        props: [],
        example: 'TEMPLATEPART "header"',
        description: "Place a template part (header, footer, sidebar or any named partial) here: resolves to partials/<name>.kelik through the same resolver INCLUDE uses, so a project build splices the part's body commands in place. When the part cannot be resolved the block renders a visible placeholder naming the missing file and warns KL3178 instead of failing the page — create the partial to replace it. Names are slugs (KL3178 otherwise).",
    },
    {
        name: "EXTENSION",
        kind: "container",
        props: [],
        children: [...BODY_COMMANDS],
        example: 'EXTENSION "Testimonials"\n    title "What customers say"\nEND EXTENSION',
        description: "Place an installed extension component here — Kelik's shortcode-equivalent. EXTENSION \"Name\" instantiates the COMPONENT an installed extension (or the page itself) declares, with the same lowercase prop lines and slot children as USE; expansion, prop checking (KL3071) and cycle refusal (KL3072) are identical. When no such component is installed yet, a visible placeholder names it and warns KL3178 instead of failing the page, so a layout can be designed before the extension is installed.",
    },
    {
        name: "SHOP",
        kind: "container",
        props: [
            { name: "CURRENCY", type: "string", required: false, description: "Spec 3.17. Currency symbol shown with every price (default £)." },
            { name: "CURRENCYCODE", type: "string", required: false, description: "Spec 3.19. ISO code of the charged base currency, e.g. GBP. Display currencies convert from this." },
            { name: "STORENAME", type: "string", required: false, description: "Spec 3.19. Shop name used in order/status/abandoned-cart messages." },
            { name: "COUNTRY", type: "string", required: false, description: "Spec 3.19. Default delivery country code (ISO) for shipping zones and tax rates." },
            { name: "WHATSAPP", type: "string", required: false, description: "Spec 3.17. Merchant WhatsApp number in international digits; enables the WhatsApp order route sending the full cart. KL3163 when malformed." },
            { name: "STRIPE", type: "string", required: false, description: "Spec 3.17. The merchant own Stripe Payment Link (https://buy.stripe.com/...). Card data never touches Kelik; no secret key belongs in source. KL3163 otherwise." },
            { name: "PAYPAL", type: "string", required: false, description: "Spec 3.17. The merchant PayPal payment link. KL3163 otherwise." },
            { name: "COD", type: "boolean", required: false, description: "Spec 3.17. TRUE enables Cash on Delivery checkout." },
            { name: "ORDERS", type: "string", required: false, description: "Spec 3.17. https endpoint on the merchant backend receiving order JSON (feeds the Studio orders inbox). KL3163 when not https." },
            { name: "ACCOUNTS", type: "boolean", required: false, description: "Spec 3.17. TRUE enables optional customer accounts. Guest checkout is always available." },
            { name: "AUTH", type: "string", required: false, description: "Spec 3.18. https endpoint on the merchant own backend for customer sign-in/sign-up. Passwords go only there, never to Kelik. KL3163 when not https." },
            { name: "TAXINCLUDED", type: "boolean", required: false, description: "Spec 3.19. TRUE when entered prices already include tax (tax is extracted, never added twice)." },
            { name: "TAXDISPLAY", type: "string", required: false, description: "Spec 3.19. Show prices incl or excl tax. Display only; the charged total is identical. KL3169 otherwise." },
            { name: "REVIEWS", type: "string", required: false, description: "Spec 3.19. https merchant-backend endpoint receiving verified-buyer reviews. KL3163 when not https." },
            { name: "DOWNLOADS", type: "string", required: false, description: "Spec 3.19. https merchant-backend endpoint issuing short-lived secure download links after payment. Required when a product is DOWNLOADABLE (KL3172)." },
            { name: "REFUNDS", type: "string", required: false, description: "Spec 3.19. https merchant-backend endpoint executing gateway refunds with the merchant own secret keys. Without it refunds are recorded manual." },
            { name: "MAIL", type: "string", required: false, description: "Spec 3.19. https merchant mail endpoint (SMTP settings live in that backend) for order-status and abandoned-cart email." },
            { name: "ABANDONED", type: "string", required: false, description: "Spec 3.19. https merchant-backend endpoint receiving consented abandoned-cart snapshots for reminders." },
            { name: "ABANDONEDDELAY", type: "string", required: false, description: "Spec 3.19. Hours before an abandoned-cart reminder is due (default 24)." },
            { name: "CLASS", type: "string", required: false, description: "Spec 3.4. Apply style classes from STYLES." },
        ],
        children: ["PRODUCT", "DISCOUNT", "SHIPPING", "TAX", "CHECKOUTFIELD", "FXRATE"],
        example: 'SHOP "main"\n    CURRENCY "£"\n    WHATSAPP "447700900123"\n    COD TRUE\n    PRODUCT "mug-blue"\n        NAME "Blue mug"\n        PRICE "12.50"\n        STOCK "20"\n    END\n    DISCOUNT "WELCOME10"\n        PERCENT "10"\n    END\nEND SHOP',
        description: "E-commerce shop (language construct, spec 3.17; extended 3.19): product grid with search/filter/sort, variable products, cart, discount codes, shipping zones/methods, tax rates, checkout fields, display currencies and checkout in one block. Managing products/orders/customers/reports visually is the CMS/Studio layer built on this language. Guarantees: shown price = charged price (KL3162, per variation too), stock 0 cannot be ordered, totals incl. shipping and tax are integer-exact, downloadable products need a merchant download endpoint (KL3172), and a shop with no checkout route fails KL3164. Money goes direct to the merchant; Kelik never sees card data, secret keys, or customer data.",
    },
    {
        name: "PRODUCT",
        kind: "propBlock",
        props: [
            { name: "NAME", type: "string", required: true, description: "Spec 3.17. Product name shown in the grid, cart and order." },
            { name: "PRICE", type: "string", required: false, description: "Spec 3.17. Price in major units, e.g. 12.50. Required unless the product has VARIATION blocks or is grouped. KL3161 when malformed." },
            { name: "SALEPRICE", type: "string", required: false, description: "Spec 3.19. Sale price below PRICE, optionally windowed by SALEFROM/SALETO. Shown price = charged price in and out of the window." },
            { name: "SALEFROM", type: "string", required: false, description: "Spec 3.19. Sale start date YYYY-MM-DD." },
            { name: "SALETO", type: "string", required: false, description: "Spec 3.19. Sale end date YYYY-MM-DD (inclusive)." },
            { name: "CHECKOUTPRICE", type: "string", required: false, description: "Spec 3.17. Optional checkout price assertion; must equal PRICE exactly or the build fails KL3162." },
            { name: "PHOTO", type: "string", required: false, description: "Spec 3.17. Product photo URL or path." },
            { name: "ALT", type: "string", required: false, description: "Spec 3.17. Photo alt text (defaults to NAME)." },
            { name: "STOCK", type: "string", required: false, description: "Spec 3.17. Units in stock; 0 renders out-of-stock and blocks ordering. Omit for unlimited." },
            { name: "DESCRIPTION", type: "string", required: false, description: "Spec 3.17. Short product description." },
            { name: "TYPE", type: "string", required: false, description: "Spec 3.19. simple, variable, grouped or external. Variable is implied by VARIATION blocks." },
            { name: "CATEGORIES", type: "string", required: false, description: "Spec 3.19. Comma list of categories for filter/search and related products." },
            { name: "TAGS", type: "string", required: false, description: "Spec 3.19. Comma list of tags for filter/search." },
            { name: "WEIGHT", type: "string", required: false, description: "Spec 3.19. Weight in grams for weight-based shipping." },
            { name: "SHIPPINGCLASS", type: "string", required: false, description: "Spec 3.19. Shipping class slug matched by SHIPPING CLASS methods/fees." },
            { name: "TAXCLASS", type: "string", required: false, description: "Spec 3.19. Tax class slug matched by TAX blocks (default standard)." },
            { name: "TAXSTATUS", type: "string", required: false, description: "Spec 3.19. taxable (default), shipping or none." },
            { name: "VIRTUAL", type: "boolean", required: false, description: "Spec 3.19. TRUE = no shipping needed (service)." },
            { name: "DOWNLOADABLE", type: "boolean", required: false, description: "Spec 3.19. TRUE = digital file delivered by secure link from the merchant DOWNLOADS endpoint after payment." },
            { name: "DOWNLOAD", type: "string", required: false, description: "Spec 3.19. Merchant-backend file id for a downloadable product — never a public file URL (KL3172)." },
            { name: "RELATED", type: "string", required: false, description: "Spec 3.19. Comma list of related product SKUs (defaults to same-category)." },
            { name: "UPSELL", type: "string", required: false, description: "Spec 3.19. Comma list of upgrade product SKUs shown on the card." },
            { name: "CROSSSELL", type: "string", required: false, description: "Spec 3.19. Comma list of add-on SKUs shown with the cart." },
            { name: "FEATURED", type: "boolean", required: false, description: "Spec 3.19. TRUE badges the product and sorts it first by default." },
            { name: "BACKORDERS", type: "boolean", required: false, description: "Spec 3.19. TRUE allows ordering at stock 0 as a backorder." },
            { name: "LOWSTOCK", type: "string", required: false, description: "Spec 3.19. Low-stock threshold for the Only N left note and Studio alerts." },
            { name: "SOLDINDIVIDUALLY", type: "boolean", required: false, description: "Spec 3.19. TRUE limits the cart to one unit." },
            { name: "GROUP", type: "string", required: false, description: "Spec 3.19. Comma list of child SKUs for a grouped product." },
            { name: "EXTERNALURL", type: "string", required: false, description: "Spec 3.19. https buy URL for an external/affiliate product." },
            { name: "EXTERNALBUTTON", type: "string", required: false, description: "Spec 3.19. Button label for an external product." },
        ],
        children: ["ATTRIBUTE", "VARIATION"],
        example: 'PRODUCT "tee"\n    NAME "T-shirt"\n    CATEGORIES "Clothing"\n    ATTRIBUTE "Size"\n        VALUES "S, M, L"\n    END ATTRIBUTE\n    VARIATION "tee-m"\n        OPTIONS "Size=M"\n        PRICE "18.00"\n        STOCK "5"\n    END VARIATION\nEND PRODUCT',
        description: "One product inside SHOP, keyed by its quoted SKU. Simple, variable (ATTRIBUTE + VARIATION blocks, each variation with own price/stock/photo), grouped, external, virtual and downloadable forms. Duplicate SKUs are KL3161; malformed variations KL3167.",
    },
    {
        name: "ATTRIBUTE",
        kind: "propBlock",
        props: [
            { name: "VALUES", type: "string", required: true, description: "Spec 3.19. Comma list of values, e.g. S, M, L. Variations must choose from these (KL3167)." },
            { name: "HIDDEN", type: "boolean", required: false, description: "Spec 3.19. TRUE hides the attribute list on the card (variation pickers still show)." },
        ],
        example: 'ATTRIBUTE "Size"\n    VALUES "S, M, L"\nEND ATTRIBUTE',
        description: "A product attribute inside PRODUCT (spec 3.19), e.g. Size or Colour. With VARIATION blocks it becomes the option picker.",
    },
    {
        name: "VARIATION",
        kind: "propBlock",
        props: [
            { name: "OPTIONS", type: "string", required: true, description: "Spec 3.19. Attribute choices as Name=Value pairs separated by semicolons, e.g. Size=M; Colour=Red. Every ATTRIBUTE must be chosen exactly once (KL3167)." },
            { name: "PRICE", type: "string", required: true, description: "Spec 3.19. This variation own price in major units. Shown price = charged price." },
            { name: "SALEPRICE", type: "string", required: false, description: "Spec 3.19. This variation sale price (windowed by the product SALEFROM/SALETO)." },
            { name: "CHECKOUTPRICE", type: "string", required: false, description: "Spec 3.19. Must equal this variation PRICE or the build fails KL3162." },
            { name: "STOCK", type: "string", required: false, description: "Spec 3.19. This variation own stock; 0 blocks ordering that variation only." },
            { name: "PHOTO", type: "string", required: false, description: "Spec 3.19. This variation own photo, swapped in when chosen." },
            { name: "ALT", type: "string", required: false, description: "Spec 3.19. Variation photo alt text." },
            { name: "DESCRIPTION", type: "string", required: false, description: "Spec 3.19. Variation description." },
            { name: "WEIGHT", type: "string", required: false, description: "Spec 3.19. Variation weight in grams." },
            { name: "SHIPPINGCLASS", type: "string", required: false, description: "Spec 3.19. Variation shipping class slug." },
            { name: "TAXCLASS", type: "string", required: false, description: "Spec 3.19. Variation tax class slug." },
            { name: "VIRTUAL", type: "boolean", required: false, description: "Spec 3.19. TRUE = this variation needs no shipping." },
            { name: "DOWNLOADABLE", type: "boolean", required: false, description: "Spec 3.19. TRUE = this variation is a digital download." },
            { name: "DOWNLOAD", type: "string", required: false, description: "Spec 3.19. Merchant-backend file id for this variation." },
            { name: "BACKORDERS", type: "boolean", required: false, description: "Spec 3.19. TRUE allows backordering this variation." },
        ],
        example: 'VARIATION "tee-m-red"\n    OPTIONS "Size=M; Colour=Red"\n    PRICE "18.00"\n    STOCK "5"\nEND VARIATION',
        description: "One purchasable variation of a variable PRODUCT (spec 3.19) with its own SKU, price, stock and photo. The chosen variation price shown is the price charged; its stock alone gates ordering (KL3167/KL3162).",
    },
    {
        name: "DISCOUNT",
        kind: "propBlock",
        props: [
            { name: "PERCENT", type: "string", required: false, description: "Spec 3.17. Percentage off the eligible subtotal. Exactly one of PERCENT/AMOUNT (KL3165)." },
            { name: "AMOUNT", type: "string", required: false, description: "Spec 3.17. Fixed amount off in major units. Exactly one of PERCENT/AMOUNT (KL3165)." },
            { name: "EXPIRES", type: "string", required: false, description: "Spec 3.19. Expiry date YYYY-MM-DD (inclusive); expired codes discount nothing." },
            { name: "MINSPEND", type: "string", required: false, description: "Spec 3.19. Minimum subtotal for the code." },
            { name: "MAXSPEND", type: "string", required: false, description: "Spec 3.19. Maximum subtotal for the code." },
            { name: "USAGELIMIT", type: "string", required: false, description: "Spec 3.19. Maximum total uses, counted and enforced by the merchant backend." },
            { name: "PRODUCTS", type: "string", required: false, description: "Spec 3.19. Comma list of SKUs the code applies to." },
            { name: "CATEGORIES", type: "string", required: false, description: "Spec 3.19. Comma list of categories the code applies to." },
            { name: "FREESHIPPING", type: "boolean", required: false, description: "Spec 3.19. TRUE also waives the chosen shipping charge." },
        ],
        example: 'DISCOUNT "WELCOME10"\n    PERCENT "10"\nEND',
        description: "A discount code inside SHOP. Codes are case-insensitive; duplicate codes are KL3165. Limits (expiry, spend, product/category scope, free shipping) are honoured in exact cart arithmetic.",
    },
    {
        name: "SHIPPING",
        kind: "propBlock",
        props: [
            { name: "ZONE", type: "string", required: false, description: "Spec 3.19. Zone name this method belongs to, e.g. UK." },
            { name: "NAME", type: "string", required: true, description: "Spec 3.19. Method name shown at checkout, e.g. Standard delivery." },
            { name: "TYPE", type: "string", required: false, description: "Spec 3.19. flat (default), free, pickup or weight." },
            { name: "COUNTRIES", type: "string", required: false, description: "Spec 3.19. Comma list of ISO country codes for the zone; * or omit for everywhere." },
            { name: "POSTCODES", type: "string", required: false, description: "Spec 3.19. Comma list of postcode prefixes narrowing the zone." },
            { name: "PRICE", type: "string", required: false, description: "Spec 3.19. Flat price (or weight-method base price) in major units." },
            { name: "FREEOVER", type: "string", required: false, description: "Spec 3.19. Merchandise total (after discount) at/above which shipping is free." },
            { name: "PERKG", type: "string", required: false, description: "Spec 3.19. Weight methods: charge per started kilogram." },
            { name: "CLASS", type: "string", required: false, description: "Spec 3.19. Shipping class this method serves (carts containing that class)." },
            { name: "CLASSFEE", type: "string", required: false, description: "Spec 3.19. Extra fee per unit of the shipping class in the cart." },
            { name: "TAXABLE", type: "boolean", required: false, description: "Spec 3.19. TRUE taxes this shipping charge (TAX blocks with ONSHIPPING)." },
            { name: "TAXCLASS", type: "string", required: false, description: "Spec 3.19. Tax class for the shipping charge (default standard)." },
        ],
        example: 'SHIPPING "uk-standard"\n    ZONE "UK"\n    NAME "Standard delivery"\n    TYPE "flat"\n    COUNTRIES "GB"\n    PRICE "4.99"\n    FREEOVER "50.00"\nEND SHIPPING',
        description: "One shipping method in a zone inside SHOP (spec 3.19): flat, free-over-threshold, local pickup or weight-based, optionally scoped by shipping class. Virtual/downloadable-only carts never pay shipping; a physical cart with no eligible method cannot check out. Malformed methods are KL3168.",
    },
    {
        name: "TAX",
        kind: "propBlock",
        props: [
            { name: "NAME", type: "string", required: true, description: "Spec 3.19. Rate name shown in totals, e.g. VAT." },
            { name: "CLASS", type: "string", required: false, description: "Spec 3.19. Tax class this rate applies to (default standard); products pick a class with TAXCLASS." },
            { name: "RATE", type: "string", required: true, description: "Spec 3.19. Percent rate, e.g. 20 or 5.5. Stored as integer basis points; arithmetic is exact." },
            { name: "COUNTRIES", type: "string", required: false, description: "Spec 3.19. ISO country codes this rate applies in; * or omit for everywhere." },
            { name: "POSTCODES", type: "string", required: false, description: "Spec 3.19. Postcode prefixes narrowing the rate." },
            { name: "COMPOUND", type: "boolean", required: false, description: "Spec 3.19. TRUE stacks this rate on top of earlier rates for the class." },
            { name: "ONSHIPPING", type: "boolean", required: false, description: "Spec 3.19. TRUE also applies this rate to taxable shipping charges." },
        ],
        example: 'TAX "uk-vat"\n    NAME "VAT"\n    CLASS "standard"\n    RATE "20"\n    COUNTRIES "GB"\n    ONSHIPPING TRUE\nEND TAX',
        description: "One tax rate inside SHOP (spec 3.19). With TAXINCLUDED the tax inside entered prices is extracted, never added twice; TAXDISPLAY only changes what is shown. Malformed rates are KL3169.",
    },
    {
        name: "CHECKOUTFIELD",
        kind: "propBlock",
        props: [
            { name: "LABEL", type: "string", required: true, description: "Spec 3.19. Field label shown at checkout." },
            { name: "TYPE", type: "string", required: false, description: "Spec 3.19. text (default), email, tel, textarea, select, checkbox or date." },
            { name: "REQUIRED", type: "boolean", required: false, description: "Spec 3.19. TRUE blocks checkout until filled." },
            { name: "PLACEHOLDER", type: "string", required: false, description: "Spec 3.19. Placeholder text." },
            { name: "OPTIONS", type: "string", required: false, description: "Spec 3.19. Comma list of choices for select fields." },
        ],
        example: 'CHECKOUTFIELD "gift-note"\n    LABEL "Gift note"\n    TYPE "textarea"\nEND CHECKOUTFIELD',
        description: "A custom checkout field inside SHOP (spec 3.19), keyed by its quoted id. Values travel with the order JSON to the merchant backend. Malformed fields are KL3170.",
    },
    {
        name: "FXRATE",
        kind: "propBlock",
        props: [
            { name: "SYMBOL", type: "string", required: true, description: "Spec 3.19. Display currency symbol, e.g. $." },
            { name: "RATE", type: "string", required: true, description: "Spec 3.19. Merchant-set rate: 1 base major unit = RATE display major units. Display only — charging stays in the base currency and the page says so." },
        ],
        example: 'FXRATE "USD"\n    SYMBOL "$"\n    RATE "1.27"\nEND FXRATE',
        description: "A display currency inside SHOP (spec 3.19), keyed by ISO code, converted at the merchant own rate with exact rational arithmetic. Malformed rates are KL3171.",
    },
    {
        name: "CONSENT",
        kind: "container",
        props: [
            { name: "TEXT", type: "string", required: false, description: "Spec 3.11. Banner text (default \"We use cookies to improve this site. Analytics only runs if you accept.\")." },
            { name: "ACCEPT", type: "string", required: false, description: "Spec 3.11. Accept button text (default \"Accept\")." },
            { name: "REFUSE", type: "string", required: false, description: "Spec 3.11. Refuse button text (default \"Refuse\")." },
            { name: "PRIVACYURL", type: "string", required: false, description: "Spec 3.11. Optional privacy-policy URL; renders a \"Privacy policy\" link." },
            { name: "ID", type: "string", required: false, description: "Widget id." },
            { name: "CLASS", type: "string", required: false, description: "Spec 3.4. Apply style classes from STYLES." },
        ],
        children: [...BODY_COMMANDS],
        example: 'CONSENT\n    TEXT "We use cookies to measure visits. Analytics only runs if you accept."\n    PRIVACYURL "/privacy.html"\nEND',
        description: "Cookie-consent banner (spec 3.11): Accept/Refuse buttons store the visitor's choice (localStorage + cookie); ANALYTICS loads only after acceptance — before any choice, and after refusal, no analytics request is made. Without JavaScript the banner text and privacy link stay visible and no analytics runs. More than one CONSENT per page is KL3116.",
    },
    {
        name: "BACKTOTOP",
        kind: "leaf",
        props: [
            { name: "LABEL", type: "string", required: false, description: "Spec 3.11. Button text (default \"Back to top\")." },
            { name: "CLASS", type: "string", required: false, description: "Spec 3.4. Apply style classes from STYLES." },
        ],
        example: 'BACKTOTOP "Back to top"',
        description: "Back-to-top button (spec 3.11): a fixed button that appears after scrolling and returns to the top. It is a plain anchor without JavaScript, so it always works. More than one per page is KL3116.",
    },
    {
        name: "FONT",
        kind: "block",
        props: [
            { name: "SOURCE", type: "string", required: true, description: "Spec 3.7. Local font file (woff2/woff/ttf/otf, self-hosted with font-display: swap and preload) or \"google:Family:400,700\" for Google Fonts (opt-in; Google sees visitor IPs — see SPEC §7.9). KL3055 when invalid." },
            { name: "WEIGHT", type: "string", required: false, description: "Spec 3.7. Font weight 100-900 or \"variable\" (default 400)." },
            { name: "STYLE", type: "string", required: false, values: ["normal", "italic"], description: "Spec 3.7. Font style (default \"normal\")." },
            { name: "DISPLAY", type: "string", required: false, values: ["swap", "block", "fallback", "optional"], description: "Spec 3.7. font-display strategy (default \"swap\")." },
        ],
        example: 'FONT "Inter"\n    SOURCE "fonts/inter.woff2"\n    WEIGHT "400"\nEND',
        description: "Font declaration (spec 3.7): a page-level block (direct child of PAGE or LAYOUT). Declaring a font makes it available to STYLE FONT \"Inter\". Canvas waits for declared fonts before first paint (800ms cap) so text never flashes in a fallback face.",
    },
    {
        name: "BUSINESS",
        kind: "block",
        props: BUSINESS_PROPS,
        example: 'BUSINESS\n    NAME "WH Driving School"\n    TYPE "DrivingSchool"\n    PHONE "+44 7700 900123"\n    AREA "Luton, Dunstable"\nEND',
        description: "Business identity (spec 3.5): a page-level block emitted as schema.org LocalBusiness JSON-LD in both targets and recorded as a proof claim. NAME is required; TYPE must be a known schema.org business type (KL3042).",
    },
    {
        name: "ACCOUNT",
        kind: "block",
        props: [
            { name: "LOGIN", type: "string", required: true, values: [...LOGIN_MODES], description: "Login provider for Kelik Data pages. \"github\" (spec 3.3): the visitor signs in with a GitHub token entered at runtime — tokens are never written in source (KL3030) and never embedded in output. \"supabase\" (spec 3.7): Supabase email/password or magic-link sign-in; roles (owner/staff/kitchen) come from the profiles table and row-level security decides who may read or write. \"api\" (spec 3.8): sign-in against the generated MySQL/PostgreSQL API (email + password; the API issues a signed token and enforces roles/permits server-side). LOGIN must match a DATA backend on the page (KL3057)." },
        ],
        example: 'ACCOUNT\n    LOGIN "github"\nEND',
        description: "Kelik Data login (spec 3.3). A page-level block (direct child of PAGE) declaring how data panels on this page sign in: LOGIN \"github\" for GitHub-backend tables (token + password at runtime; the token is stored only in the browser, encrypted) or LOGIN \"supabase\" for Supabase-backend tables (email/password or magic link; roles enforced by row-level security). LOGIN is required (KL3035) and must match a DATA backend on the page (KL3057). Writes (DATATABLE EDITABLE TRUE, DATAFORM SUBMIT \"direct\") require a matching ACCOUNT (KL3034); moderated public submissions (SUBMIT \"pr\"/\"queue\") do not.",
    },
    {
        name: "DATA",
        kind: "block",
        props: [
            { name: "GITHUB", type: "string", required: false, description: "GitHub backend (default): repository holding the table, as \"owner/repo\" (KL3032 otherwise). May be written on the DATA line (DATA \"orders\" GITHUB \"owner/repo\") or as a GITHUB prop line inside the block." },
            { name: "SUPABASE", type: "string", required: false, description: "Supabase backend (spec 3.7): project URL, e.g. \"https://your-ref.supabase.co\". May be written on the DATA line (DATA \"orders\" SUPABASE \"https://...\") or as a SUPABASE prop line; a kelik.json \"supabase\" entry can supply it instead. Invalid or missing connection is KL3057." },
            { name: "MYSQL", type: "string", required: false, description: "MySQL backend (spec 3.8): base URL of the generated API, e.g. \"https://api.example.com\". May be written on the DATA line (DATA \"orders\" MYSQL \"https://...\") or as a MYSQL prop line; a kelik.json \"sql\" entry can supply it instead. The browser only talks to the API — database credentials live only in the API's environment. Invalid or missing API URL is KL3073." },
            { name: "POSTGRES", type: "string", required: false, description: "PostgreSQL backend (spec 3.8): base URL of the generated API, e.g. \"https://api.example.com\". May be written on the DATA line (DATA \"orders\" POSTGRES \"https://...\") or as a POSTGRES prop line; a kelik.json \"sql\" entry can supply it instead. Invalid or missing API URL is KL3073." },
            { name: "ANONKEY", type: "string", required: false, description: "Supabase anon (public) key. Safe to publish — row-level security is the security boundary. Required for Supabase tables (KL3057); a service_role/secret key here is a hard error (KL3030)." },
            { name: "PUBLIC", type: "boolean", required: false, description: "Supabase backend: TRUE allows anonymous reads (RLS public-select policy), e.g. a public menu. A table with PRIVATE fields may not be PUBLIC (KL3058)." },
            { name: "LOCAL", type: "boolean", required: false, description: "Spec 3.13. TRUE (or the LOCAL header keyword: DATA \"posts\" LOCAL) makes the table a local typed collection: its RECORDs are compile-time content with no runtime backend. BIND renders the records; DATATABLE/DATAFORM/DATASTATS, LIVE refresh and PRIVATE/ENCRYPTED fields need a real backend and are KL3137 on a LOCAL table. Kelik Studio's blog stores posts this way." },
            { name: "LIVE", type: "boolean", required: false, description: "Spec 3.12. TRUE (or the LIVE header keyword: DATA \"prices\" GITHUB \"owner/repo\" LIVE) marks the collection live-bound: BIND templates render its rows, the build bakes a snapshot, and the page runtime refreshes rows from the backend with no rebuild. Live tables must be publicly readable (KL3125) and carry a FIELD schema (KL3128). Not the DATATABLE LIVE prop (spec 3.7 realtime panels) — this is content freshness." },
            { name: "REPO", type: "string", required: false, values: [...REPO_VISIBILITIES], description: "Repository visibility: \"private\" (default) or \"public\". A table with PRIVATE fields in a public repository fails compilation (KL3033) — private client data never goes to a public repo, not even encrypted. A kelik.json \"data\" entry written by kelik db create records the real visibility and overrides this declaration." },
            { name: "SUBMIT", type: "string", required: false, values: [...SUBMIT_MODES], description: "Default write mode for forms bound to this table: \"direct\" (signed-in writes land immediately), \"pr\" (GitHub backend: submissions open a branch + Pull Request for the owner to merge; signed-out visitors get a prefilled GitHub issue link) or \"queue\" (Supabase backend: submissions insert as status=pending for the owner to approve). \"pr\" on Supabase / \"queue\" on GitHub is KL3036. Default \"direct\"." },
            { name: "SEALKEY", type: "string", required: false, description: "Pin the owner's seal public key (base64, 32 bytes; kelik db sealkey prints it). The runtime refuses to seal PRIVATE submissions when schema.json publishes a different key, so a swapped key cannot redirect submissions (KL3056 for a malformed pin). Optional but recommended for PR-mode tables." },
            { name: "ROLES", type: "string", required: false, description: "Spec 3.8, Supabase backend: comma-separated role names for this project, e.g. ROLES \"owner,staff,kitchen,customer\". Generated SQL constrains profiles.role to the union of declared roles (default owner/staff/kitchen). PERMIT actors must be declared roles or public/authenticated/owner-row (KL3064)." },
            { name: "PERMIT", type: "string", required: false, description: "Spec 3.8, Supabase backend: one access rule per line — PERMIT \"READ staff,owner\", PERMIT \"WRITE owner-row,staff\", PERMIT \"DELETE owner\". Actors: public (anyone), authenticated (any signed-in user), owner-row (the row's OWNER field equals the signed-in user), or a role name from ROLES. Compiled to row-level-security policies. Operations without a PERMIT keep the defaults: staff read/write, owner delete, public read only with PUBLIC TRUE, plus owner-row read/write when the table has an OWNER field. PERMIT READ public on a table with PRIVATE fields is KL3058." },
        ],
        children: ["FIELD", "RECORD"],
        example: 'DATA "orders" GITHUB "owner/repo"\n    FIELD "name" TEXT PRIVATE\n    FIELD "phone" TEL PRIVATE\n    FIELD "sofa" TEXT\nEND',
        description: "A Kelik Data table (spec 3.3 GitHub backend; spec 3.7 Supabase backend; spec 3.8 MySQL/PostgreSQL backends). Page-level block (direct child of PAGE). The DATA language is identical on every backend — the author switches one word. GitHub: the table lives in the named repository as data/<table>.json with its schema in schema.json; reads and writes go through the GitHub Contents API with SHA-checked commits and bounded conflict retry; PRIVATE fields are AES-GCM-encrypted in the browser before anything is sent. Supabase: the table is a Postgres table created by `kelik db create --backend supabase` (generated SQL: RLS policies, moderation status column, realtime, RPCs); PRIVATE fields are restricted by row-level security and ENCRYPTED fields are additionally AES-GCM-encrypted client-side. MySQL/PostgreSQL: the table lives in the owner's own database behind a generated serverless API (`kelik db create --backend mysql|postgres` writes the SQL schema plus a deployable Cloudflare Worker / Vercel function API with parameterized queries, token auth and PERMIT enforcement; credentials live only in the API's environment). Choose GitHub for free, small, tens-of-writes-a-day data; Supabase for managed realtime/transactions/roles/payments; MySQL/PostgreSQL when the data must live in a database the owner already runs.",
    },
    {
        name: "FIELD",
        kind: "leaf",
        props: [],
        example: 'FIELD "phone" TEL PRIVATE',
        description: "One column of a DATA table (spec 3.3). Form: FIELD \"name\" TYPE [\"options\"|\"target\"] [PRIVATE] [ENCRYPTED] [PERUSER] [REQUIRED] [ONDELETE CASCADE]. TYPE is one of TEXT, EMAIL, PASSWORD, NUMBER, TEL, DATE, MONEY, BOOL, CHOICE, ENUM, URL, IMAGE, RELATION, OWNER (KL3031 otherwise); CHOICE and ENUM (spec 3.10, stored as CHOICE) carry comma-separated options: FIELD \"size\" CHOICE \"S,M,L\"; URL holds an http/https/mailto/tel or relative link and IMAGE an image URL/path (both type-checked in RECORD seeds, KL3077); RELATION carries its target table: FIELD \"customer_id\" RELATION \"customers\" (spec 3.8 — a foreign key on Supabase, a stored record id resolved client-side on GitHub; ONDELETE RESTRICT (default) / CASCADE / SETNULL; forms render a picker of target records; unknown targets are KL3063). OWNER (spec 3.8, Supabase only) holds the signed-in user's id: forms never ask for it, generated RLS lets each user see/edit only their own rows unless PERMIT says otherwise. PERUSER (spec 3.8) with ENCRYPTED derives the AES-GCM key per signed-in user instead of one shared password key; it requires an OWNER field (KL3064). PRIVATE marks client data: on the GitHub backend values are AES-GCM-encrypted client-side before storage and the compiler refuses PRIVATE fields in public repositories (KL3033); on the Supabase backend PRIVATE fields are restricted by row-level security and forbid PUBLIC tables (KL3058), and ENCRYPTED adds client-side AES-GCM on top so the database holds only ciphertext. Names are lowercase slugs (KL3037 for invalid or reserved names: id, created, updated, plus created_at/updated_at/status on Supabase). FIELD only belongs inside DATA.",
    },
    {
        name: "RECORD",
        kind: "block",
        props: [],
        example: 'RECORD\n    "name" "Soup of the day"\n    "price" "4.50"\n    "available" TRUE\nEND RECORD',
        description: "One compile-time seed record inside DATA (spec 3.10). Each line is \"field\" \"value\" (or \"field\" TRUE/FALSE for BOOL fields). Every value is type-checked against the table's FIELD declarations at compile time: a type mismatch is KL3077, a missing REQUIRED field KL3078, an undeclared field KL3079, an ENUM/CHOICE value outside the declared options KL3081, and a repeated field KL3082. PRIVATE/OWNER fields cannot be seeded (KL3077). `kelik db create` writes RECORDs as the table's initial records (ids seed-1, seed-2, …); record values are never embedded in the compiled page. A DATA block with RECORDs but no FIELDs is an untyped collection: it compiles with warning KL3080 and its records are not type-checked.",
    },
    {
        name: "DATATABLE",
        kind: "propBlock",
        props: [
            { name: "TITLE", type: "string", required: false, description: "Heading shown above the table. Default: the table name, capitalised." },
            { name: "EDITABLE", type: "boolean", required: false, description: "TRUE shows Add / Edit / Delete controls to signed-in users (requires a matching ACCOUNT, KL3034). Default FALSE: read-only view (private repositories still need sign-in to read)." },
            { name: "LIVE", type: "boolean", required: false, description: "Spec 3.7, Supabase backend: TRUE subscribes to realtime changes — new/changed rows appear without refresh (kitchen-display style). On the GitHub backend LIVE is KL3060." },
            { name: "ROWCALL", type: "string", required: false, description: "Spec 3.7, Supabase backend: name of an ACTION to offer as a per-row button (e.g. ROWCALL \"sell-item\" sells one unit of that row via the transactional RPC). Unknown actions are KL3059; GitHub backend is KL3060." },
            { name: "ROWCALLLABEL", type: "string", required: false, description: "Label for the ROWCALL button. Default: the action name, capitalised." },
            { name: "FILTER", type: "string", required: false, description: "Show only rows matching field=value, e.g. FILTER \"status=pending\" for a moderation queue. The field must be declared (or status). On Supabase the filter runs server-side and the field gets an index." },
            { name: "JOIN", type: "string", required: false, description: "Spec 3.8: display related fields through RELATION fields, e.g. JOIN \"customers.name,customers.phone\". Each entry is target.field where this table has a RELATION field to that target and the field exists there (KL3063 otherwise). Supabase embeds server-side (PostgREST); GitHub resolves client-side from loaded records." },
            { name: "PAGE", type: "string", required: false, description: "Spec 3.8: page size for server-side pagination, e.g. PAGE \"50\". Supabase fetches one page at a time (Range + count) with Previous/Next controls; GitHub paginates client-side over loaded records. Must be a positive whole number (KL3066)." },
            { name: "SEARCH", type: "string", required: false, description: "Spec 3.8: comma-separated fields a search box matches (case-insensitive contains), e.g. SEARCH \"name,item\". Supabase searches server-side (ilike) and indexes the fields; GitHub searches loaded records client-side. Unknown fields are KL3066." },
            { name: "SORT", type: "string", required: false, description: "Spec 3.8: sort order \"field asc\" or \"field desc\" (\"created\" sorts by creation time). Supabase sorts server-side; GitHub sorts client-side. Unknown fields/directions are KL3066." },
        ],
        example: 'DATATABLE "orders"\n    TITLE "Orders"\n    EDITABLE TRUE\nEND',
        description: "A live table bound to a DATA table (spec 3.3): DATATABLE \"orders\" renders the records from the GitHub repository, decrypting PRIVATE fields after sign-in. Offline, it shows the last synced copy with an honest \"offline\" banner. The table name must match a DATA block (KL3034). Dynamic rows are never part of the static mirror or proof text — the mirror carries the heading, field labels and sign-in note only.",
    },
    {
        name: "DATAFORM",
        kind: "propBlock",
        props: [
            { name: "TITLE", type: "string", required: false, description: "Form heading. Default: \"Add to <table>\"." },
            { name: "SUBMIT", type: "string", required: false, values: [...SUBMIT_MODES], description: "Write mode for this form: \"direct\" writes the record (requires a matching ACCOUNT, KL3034); \"pr\" (GitHub) opens a Pull Request for the owner to merge; \"queue\" (Supabase) inserts as status=pending for the owner to approve. Default: the table's SUBMIT." },
            { name: "BUTTON", type: "string", required: false, description: "Submit button label. Default \"Send\"." },
        ],
        example: 'DATAFORM "orders"\n    TITLE "Ask about a sofa"\n    SUBMIT "pr"\n    BUTTON "Send enquiry"\nEND',
        description: "An add-record form generated from a DATA table's FIELD definitions (spec 3.3). PRIVATE fields are encrypted in the browser before submission in every mode. The table name must match a DATA block (KL3034).",
    },
    {
        name: "DATASTATS",
        kind: "propBlock",
        props: [
            { name: "TITLE", type: "string", required: false, description: "Heading shown above the statistics. Default: the table name, capitalised." },
            { name: "SUM", type: "string", required: false, description: "Comma-separated NUMBER/MONEY fields to total, e.g. SUM \"total\". Unknown or non-numeric fields are KL3075." },
            { name: "COUNT", type: "boolean", required: false, description: "TRUE shows the record count. At least one of SUM/COUNT/RECENT is required (KL3075)." },
            { name: "RECENT", type: "boolean", required: false, description: "TRUE shows the most recent record's date. At least one of SUM/COUNT/RECENT is required (KL3075)." },
        ],
        example: 'DATASTATS "orders"\n    TITLE "Orders at a glance"\n    COUNT TRUE\n    SUM "total"\n    RECENT TRUE\nEND',
        description: "Live aggregate statistics for a DATA table (spec 3.8): record count, sums of NUMBER/MONEY fields and the latest record date — the building block of generated admin dashboards (`kelik admin`). Works on every backend: Supabase and the generated MySQL/PostgreSQL API aggregate server-side; the GitHub backend aggregates loaded records (PRIVATE sums stay locked until sign-in). The table name must match a DATA block (KL3034); dynamic values are never part of the static mirror or proof text.",
    },
    {
        name: "COMPONENT",
        kind: "block",
        props: [],
        children: [...BODY_COMMANDS],
        example: 'COMPONENT "PriceCard"\n    PROP "title" TEXT REQUIRED\n    PROP "price" TEXT "Ask for a quote"\n    DIV\n        H3 "{{title}}"\n        P "{{price}}"\n        SLOT "content"\n    END DIV\nEND COMPONENT',
        description: "A reusable, parameterised body template (spec 3.8). Page-level block (direct child of PAGE). PROP lines declare parameters (PROP \"name\" TYPE [\"default\"] [REQUIRED]); the remaining body commands form the template. {{name}} placeholders in leaf text and string prop values are substituted when the component is instantiated with USE; the single SLOT \"content\" is replaced by the USE block's children. Expansion happens at compile time (like INCLUDE), so both targets render identical output and diagnostics inside a template point at the template. Duplicate components are KL3070; prop problems KL3071; cycles/multiple SLOTs KL3072.",
    },
    {
        name: "USE",
        kind: "block",
        props: [],
        children: [...BODY_COMMANDS],
        example: 'USE "PriceCard"\n    title "Manual lessons"\n    price "£38/hr"\n    P "First lesson half price."\nEND USE',
        description: "Instantiate a COMPONENT (spec 3.8): USE \"PriceCard\" followed by lowercase prop lines (title \"…\") and optional slot children, closed by END USE. A bare USE \"Name\" line works when every prop has a default. Unknown components are KL3070 (with a did-you-mean fix); unknown/missing props are KL3071; providing slot children to a component without a SLOT is KL3072. Components may USE other components (depth 16, cycles refused).",
    },
    {
        name: "ACTION",
        kind: "block",
        props: [
            { name: "TABLE", type: "string", required: true, description: "Supabase DATA table whose numeric field the action decrements atomically (KL3059 otherwise)." },
            { name: "DECREMENT", type: "string", required: true, description: "NUMBER or MONEY field reduced by the BY quantity inside one transaction; the RPC refuses when stock is insufficient, so concurrent sells cannot oversell." },
            { name: "BY", type: "string", required: false, description: "Quantity parameter name. Default \"qty\"." },
            { name: "INSERT", type: "string", required: false, description: "Optional Supabase DATA table receiving a new row in the same transaction (e.g. the order record)." },
        ],
        example: 'ACTION "sell-item"\n    TABLE "menu"\n    DECREMENT "stock"\n    BY "qty"\n    INSERT "orders"\nEND',
        description: "A transactional operation (spec 3.7, Supabase backend). Page-level block compiled to a Postgres RPC (kelik_<name>) by `kelik db create --backend supabase`: it decrements stock and inserts the order row atomically, raising an error when stock is insufficient. Invoke it with CALL or a DATATABLE ROWCALL button. ACTIONs on GitHub tables are KL3059 — transactions need Postgres.",
    },
    {
        name: "CALL",
        kind: "propBlock",
        props: [
            { name: "QTY", type: "string", required: false, description: "Quantity passed to the ACTION's BY parameter (positive whole number, KL3059 otherwise). Other props become RPC parameters by lowercased name." },
            { name: "ID", type: "string", required: false, description: "Row id of the ACTION's TABLE to act on. DATATABLE ROWCALL supplies the row id automatically; standalone CALL buttons usually need ID." },
        ],
        example: 'CALL "sell-item" "Sell one"\n    QTY 1\nEND',
        description: "A button invoking an ACTION RPC (spec 3.7): CALL \"sell-item\" \"Sell\". The label defaults to the action name. Results (including \"insufficient stock\") are reported honestly beside the button. Unknown actions are KL3059.",
    },
    {
        name: "PAYMENT",
        kind: "block",
        props: [
            { name: "SUCCESS", type: "string", required: false, description: "Page the customer returns to after paying (also set as the Payment Link's confirmation redirect in Stripe). The runtime marks the order paid when the return URL carries kelik_paid=<order-id>; a generated Supabase Edge Function snippet handles the Stripe webhook for server-verified confirmation." },
        ],
        children: ["LINK"],
        example: 'PAYMENT "stripe"\n    LINK "https://buy.stripe.com/test_..."\n    LINK "20" "https://buy.stripe.com/test_..."\n    SUCCESS "thanks.html"\nEND',
        description: "Stripe Payment Links (spec 3.7). Page-level block: PAYMENT \"stripe\" with LINK lines — LINK \"<url>\" is the default link, LINK \"<amount>\" \"<url>\" maps an amount (major units) to its link for PAYBUTTON AMOUNT. Checkout happens entirely on Stripe's hosted page: card data never touches Kelik, and no secret key is ever needed in the page. Non-Stripe links are KL3061.",
    },
    {
        name: "PAYBUTTON",
        kind: "propBlock",
        props: [
            { name: "LINK", type: "string", required: false, description: "A Stripe Payment Link for this button, overriding the PAYMENT block's links (KL3061 when not a Stripe link)." },
            { name: "AMOUNT", type: "string", required: false, description: "FIELD name whose value on the visitor's latest record selects the matching PAYMENT LINK amount (e.g. AMOUNT \"total\"). Unknown fields are KL3061. Dynamic per-amount links beyond the declared map need the Stripe API — see SPEC §13.6." },
            { name: "ORDER", type: "string", required: false, description: "DATA table whose latest record id travels as client_reference_id, so the paid return (or webhook) can mark that record paid." },
            { name: "SUCCESS", type: "string", required: false, description: "Return page after payment for this button (overrides PAYMENT SUCCESS)." },
        ],
        example: 'PAYBUTTON "Pay now"\n    AMOUNT "total"\n    ORDER "orders"\nEND',
        description: "A Stripe Payment Link button (spec 3.7): PAYBUTTON \"Pay now\". Renders an anchor to the hosted Stripe checkout; on return with kelik_paid=<id> the runtime marks the order paid (Supabase) and shows confirmation. Without a PAYMENT block or LINK it is KL3061.",
    },
    {
        name: "FUNCTION",
        kind: "block",
        props: [
            { name: "TABLE", type: "string", required: true, description: "Supabase DATA table the function works with: the generated Edge Function gets a typed row type and FIELD-derived input validation for it (KL3065 otherwise)." },
            { name: "AUTH", type: "string", required: false, values: ["required", "none"], description: "\"required\" (default): the generated function rejects callers without a valid Supabase user token. \"none\": public endpoint (still validates input). Trigger-invoked functions receive the row payload from the database webhook." },
        ],
        example: 'FUNCTION "send-confirmation"\n    TABLE "orders"\n    AUTH "required"\nEND',
        description: "Backend business logic (spec 3.8, Supabase backend). Page-level block compiled by `kelik db create --backend supabase` to a Supabase Edge Function scaffold (supabase/functions/kelik-<name>/index.ts): typed table access, auth check, and input validation generated from the table's FIELD definitions; the handler body is clearly marked for the owner to complete (Kelik generates and validates the shell — it does not invent business logic). Deploy with `supabase functions deploy kelik-<name>`. Invoke from ON triggers or SCHEDULE jobs. FUNCTIONs on GitHub-only pages are KL3065.",
    },
    {
        name: "ON",
        kind: "leaf",
        props: [],
        example: 'ON INSERT "orders" CALL "send-confirmation"',
        description: "Database trigger (spec 3.8): ON INSERT \"orders\" CALL \"send-confirmation\" — after a row event (INSERT, UPDATE or DELETE) on the named Supabase table, invoke the named FUNCTION. Generated SQL installs a Postgres trigger that posts the row to the Edge Function via pg_net (enable the pg_net extension; the function must be deployed). Unknown tables/functions are KL3065.",
    },
    {
        name: "SCHEDULE",
        kind: "block",
        props: [
            { name: "CRON", type: "string", required: true, description: "Five-field cron expression, e.g. \"0 8 * * *\" for daily 08:00 UTC. Invalid expressions are KL3065." },
            { name: "CALL", type: "string", required: false, description: "FUNCTION to invoke on the schedule. Default: the schedule's own name." },
        ],
        example: 'SCHEDULE "daily-report"\n    CRON "0 8 * * *"\n    CALL "daily-report"\nEND',
        description: "Scheduled job (spec 3.8): compiled to a pg_cron job that invokes the named FUNCTION on the cron expression (enable the pg_cron extension; generated SQL includes the enable step). Unknown functions are KL3065.",
    },
    {
        name: "API",
        kind: "leaf",
        props: [],
        example: 'API "menu" PUBLIC',
        description: "Documented REST surface (spec 3.8): API \"menu\" PUBLIC publishes a read-only PostgREST view of the table (PRIVATE and ENCRYPTED fields excluded by column) that anyone may read; API \"orders\" AUTHENTICATED documents the table endpoint under row-level security. `kelik db create --backend supabase` writes API.md with endpoints and curl examples. GitHub-backend tables and unknown tables are KL3066.",
    },
];
/** Diagnostic code table (docs/SPEC.md §8), mirrored into grammar.json. */
export const ERROR_CODES = [
    { code: "KL1001", meaning: "Unterminated string: missing closing quote before end of line." },
    { code: "KL1002", meaning: "Unexpected character (including digit-led runs such as 16px, which must be quoted strings)." },
    { code: "KL1003", meaning: "Invalid escape sequence in a string; the character is treated literally." },
    { code: "KL2001", meaning: "Expected token: a required token or end of line was not found." },
    { code: "KL2002", meaning: "Unclosed block: end of input reached inside an open block." },
    { code: "KL2003", meaning: "Unexpected END: an END with no matching open block." },
    { code: "KL2004", meaning: "Missing string: a leaf command (H1, P, ...) reached end of line without its quoted string." },
    { code: "KL2005", meaning: "END name mismatch: END <NAME> does not match the innermost open block." },
    { code: "KL2006", meaning: "Content outside PAGE: a file must contain exactly one PAGE block." },
    { code: "KL2007", meaning: "Duplicate PAGE block: a program may contain only one PAGE." },
    { code: "KL3001", meaning: "Unknown command or style selector in this position." },
    { code: "KL3002", meaning: "Missing required property (e.g. IMAGE without SOURCE)." },
    { code: "KL3003", meaning: "Invalid URL: scheme not in the allowlist (http:, https:, mailto:, tel:, relative), or empty URL." },
    { code: "KL3004", meaning: "Invalid ACTION: only OPEN_CONTACT and SUBMIT_FORM are allowed; SUBMIT_FORM must be inside a FORM (error); OPEN_CONTACT without a FORM falls back to an email link (warning)." },
    { code: "KL3005", meaning: "Duplicate block: a second HEAD, STYLE, BODY or SCRIPT in one page (the first wins)." },
    { code: "KL3006", meaning: "Unknown property for the enclosing block; the property is ignored (warning)." },
    { code: "KL3007", meaning: "Duplicate property; the first occurrence wins (warning)." },
    { code: "KL3008", meaning: "Invalid INPUT TYPE: allowed types are TEXT, EMAIL, PASSWORD, NUMBER, TEL, DATE and TIME." },
    { code: "KL3009", meaning: "Missing TITLE in HEAD (warning)." },
    { code: "KL3010", meaning: "ITEM outside LIST (warning); also invalid plugin property value kind or value outside its allowlist (error)." },
    { code: "KL3011", meaning: "INPUT outside FORM: inputs only submit inside a FORM (warning)." },
    { code: "KL3012", meaning: "Missing BODY block (error), or empty BODY rendering no content (warning)." },
    { code: "KL3013", meaning: "Duplicate generated element ID: two INPUT NAMEs produce the same ID." },
    { code: "KL3014", meaning: "Missing ALT text (spec 3.7): an IMAGE or SLIDE has no ALT property. ALT \"\" is allowed only for purely decorative images (error, with a fix)." },
    { code: "KL3015", meaning: "Unknown plugin command: no registered plugin provides this plugin:NAME command." },
    { code: "KL3016", meaning: "Spec version mismatch: the file declares a different // kelik: X.Y version than the compiler implements (warning)." },
    { code: "KL3017", meaning: "Invalid plugin: a plugin or command shape is malformed, a command is registered twice, or a plugin check() threw." },
    { code: "KL3019", meaning: "Invalid style value: contains < > { } ; url( or expression(." },
    { code: "KL3020", meaning: "Misplaced structural command: CELL outside ROW, ROW outside TABLE, a non-ROW child of TABLE, a non-H3/LINK child of SIDEBAR, or SIDEBAR not a direct child of BODY (warning; the content still renders in a fallback form)." },
    { code: "KL3021", meaning: "Invalid BUDGET format: expected a size such as \"20KB\", \"1500B\" or \"1.5MB\" (decimal units; KiB/MiB binary)." },
    { code: "KL3022", meaning: "Budget exceeded: total page weight (document + image variants + measured local referenced files, 3.20) is larger than the page BUDGET (or the kelik.json default budget), or a referenced local file could not be measured. The message reports actual bytes, budget bytes, overage and the largest contributors." },
    { code: "KL3023", meaning: "Near budget: total page weight is within 10% of the BUDGET limit; the message names the largest contributors (warning; compilation still succeeds)." },
    { code: "KL3024", meaning: "Invalid HEAD TARGET: the value must be \"html\" or \"canvas\" (spec 2.0; the CLI --target flag overrides TARGET, and with neither the target is \"html\")." },
    { code: "KL3025", meaning: "Layout structure (spec 3.0): COLUMNS with fewer than 2 or more than 4 column children or a non-DIV/SECTION child; CAROUSEL with a non-SLIDE child or no slides; SLIDE outside CAROUSEL; STICKY outside HEADER (warning; the content still renders in a fallback form)." },
    { code: "KL3026", meaning: "Invalid size value (spec 3.0; extended spec 3.10): a length-typed property (SIZE, WIDTH, HEIGHT, PADDING, MARGIN, RADIUS, GAP, LINEHEIGHT, IMAGE RADIUS/WIDTH/HEIGHT, page-level STYLE WIDTH — a px value between 480px and 1600px — LETTERSPACING, MARGINTOP/MARGINBOTTOM and the px-metric props) is malformed, uses an unsupported unit (supported: px, %, em, rem, vw, vh, ch; bare 0; clamp() where documented), or is out of range (error, with a fix suggesting the likely intended unit)." },
    { code: "KL3027", meaning: "BACKGROUNDIMAGE without BGALT (spec 3.0): a hero background image needs an accessible description (warning)." },
    { code: "KL3028", meaning: "Invalid heading ACCENT (spec 3.1): the segment does not occur in the heading TEXT (segments must occur in order and must not overlap), the segment is empty, or the colour is not a valid CSS colour (error, with a fix)." },
    { code: "KL3029", meaning: "Misplaced CALLBAR content (spec 3.1): CALLBAR holds LINK/BUTTON actions only (2-4 of them) and belongs as a direct child of BODY (warning; other children still render in a fallback form)." },
    { code: "KL3030", meaning: "Secret in source (spec 3.3): a GitHub-token-shaped string (ghp_/github_pat_/…) or a TOKEN property appears in the source. Tokens are entered at runtime and never written in source or embedded in output (error; remove the secret and rotate it if it was real)." },
    { code: "KL3031", meaning: "Invalid DATA schema (spec 3.3): table name is not a lowercase slug, a table has no FIELD lines (and no RECORD seeds), a FIELD type is not one of TEXT/EMAIL/PASSWORD/NUMBER/TEL/DATE/MONEY/BOOL/CHOICE/ENUM/URL/IMAGE/RELATION/OWNER, a CHOICE/ENUM field has no options, a field name repeats, two DATA blocks share a table name, or FIELD/RECORD appears outside DATA (error)." },
    { code: "KL3032", meaning: "Invalid DATA repository reference (spec 3.3): GITHUB is missing or is not \"owner/repo\", or REPO is not \"private\"/\"public\" (error)." },
    { code: "KL3033", meaning: "PRIVATE fields in a public repository (spec 3.3): a DATA table with PRIVATE fields targets a public GitHub repository. Private client data never goes to a public repo, not even encrypted — make the repository private (error)." },
    { code: "KL3034", meaning: "Data binding problem (spec 3.3): DATATABLE/DATAFORM names a table with no DATA block, a write view (EDITABLE TRUE or SUBMIT \"direct\") has no ACCOUNT block, or a DATA table is never displayed (error for bindings/writes, warning for an unused table)." },
    { code: "KL3035", meaning: "Invalid ACCOUNT block (spec 3.3): LOGIN is missing or is not \"github\", a second ACCOUNT block appears, or ACCOUNT declares login on a page with no DATA table (error; warning when unused)." },
    { code: "KL3036", meaning: "Invalid SUBMIT mode (spec 3.3): expected \"direct\" or \"pr\" (error, with a fix)." },
    { code: "KL3037", meaning: "Invalid FIELD name (spec 3.3): field names are lowercase slugs (a-z, 0-9, _) and must not be the reserved record keys id, created or updated (error)." },
    { code: "KL3038", meaning: "INCLUDE problem (spec 3.5): the partial path is empty, the file cannot be resolved, includes nest deeper than 16 levels, or an include cycle exists (error)." },
    { code: "KL3039", meaning: "LAYOUT/PAGES problem (spec 3.5): unknown or unresolvable layout, duplicate LAYOUT, layout without exactly one SLOT, nested layout, a SLOT outside layout merge, or PAGES without a project page list (error; warning for PAGES without pages and layout name mismatch)." },
    { code: "KL3040", meaning: "Unknown design token (spec 3.5): a TOKEN \"name\" reference has no matching entry in the project tokens (kelik.json \"tokens\") (error)." },
    { code: "KL3041", meaning: "Form delivery problem (spec 3.5): ACTION is not \"web3forms\" or an https endpoint (error); a FORM without ACTION does not deliver enquiries, a Web3Forms form has a missing/placeholder KEY, KEY is set without the web3forms preset, or an ACTION form has no INPUT fields (warning)." },
    { code: "KL3042", meaning: "Invalid integration (spec 3.5): ANALYTICS is not a GA4 measurement ID (G-…) or \"vercel\", or BUSINESS is missing NAME, has an unknown TYPE, or a malformed PHONE/EMAIL/HOURS value (error)." },
    { code: "KL3043", meaning: "Unknown class (spec 3.4): an element's CLASS names a class that no STYLES block defines (error, with a did-you-mean fix)." },
    { code: "KL3044", meaning: "Invalid class composition (spec 3.4): EXTENDS names an unknown class, or the EXTENDS chain cycles (error)." },
    { code: "KL3045", meaning: "Duplicate or malformed class (spec 3.4): two CLASS blocks in one STYLES share a name, or a class name is not a valid identifier (letters, digits, - and _, starting with a letter) (error)." },
    { code: "KL3046", meaning: "Unused class (spec 3.4): a page STYLES class is never applied on the page (warning)." },
    { code: "KL3047", meaning: "Interaction target problem (spec 3.7): an ONCLICK verb or SHOWIF names an element id / form field that does not exist, OPEN/CLOSE names something that is not a MODAL, or two elements share one ID (error, with a did-you-mean fix)." },
    { code: "KL3048", meaning: "Invalid interaction (spec 3.7): unknown ONCLICK verb, malformed element ID, REVEAL outside fade/slide/zoom, malformed COUNTDOWN target or OPENHOURS HOURS, TABS/ACCORDION holding non-TAB/non-ITEM content or no panels, ACTIVE/OPEN out of range, or SHOWIF outside a FORM (error)." },
    { code: "KL3049", meaning: "Unreachable interaction (spec 3.7): a MODAL nothing opens, or an ID element no ONCLICK references (warning)." },
    { code: "KL3050", meaning: "Heading order (spec 3.7): the first heading is not H1, a heading level is skipped (H1 then H3), or the page has more than one H1 (warning, with a fix)." },
    { code: "KL3051", meaning: "Colour contrast (spec 3.7): a text/background pair is below WCAG AA (4.5:1, or 3:1 for large text). The message gives the computed ratio and a suggested replacement colour (warning, with a fix)." },
    { code: "KL3052", meaning: "Tap target (spec 3.7): a BUTTON or LINK is smaller than 44px tall from its explicit HEIGHT/PADDING/SIZE (warning)." },
    { code: "KL3053", meaning: "Landmarks (spec 3.7): the page has no MAIN landmark, several NAV landmarks without ARIA labels, or repeated top-level HEADER/FOOTER landmarks (warning)." },
    { code: "KL3054", meaning: "Accessible name (spec 3.7): a LINK or BUTTON has no text or ARIA label, or its text is non-descriptive (\"click here\") (warning)." },
    { code: "KL3055", meaning: "Invalid FONT (spec 3.7): missing SOURCE, unknown font file type, malformed google: source, or WEIGHT outside 100-900/variable (error)." },
    { code: "KL3056", meaning: "Invalid SEALKEY pin (spec 3.3, audit hardening): a DATA SEALKEY value is not base64 encoding 32 bytes (error, with a fix). A valid pin makes the runtime refuse to seal when schema.json publishes a different seal key." },
    { code: "KL3062", meaning: "Asset problem (spec 3.7): an image referenced by the page has no entry in the asset manifest, or the manifest is malformed (warning; the original image is used). Run kelik assets to generate responsive variants." },
    { code: "KL3070", meaning: "Component problem (spec 3.8): USE names no declared COMPONENT (error, with a did-you-mean fix), a COMPONENT is declared twice or has an empty template (error), or a COMPONENT is never used (warning)." },
    { code: "KL3071", meaning: "Component prop problem (spec 3.8): USE sets an undeclared prop or omits a REQUIRED one, a PROP name is invalid/duplicated, or a {{placeholder}} names no declared PROP (error, with fixes where a correction is mechanical)." },
    { code: "KL3072", meaning: "Component expansion problem (spec 3.8): a component (indirectly) USEs itself or nests deeper than 16 levels, a template has more than one SLOT, or USE provides slot children to a component without a SLOT (error)." },
    { code: "KL3073", meaning: "MySQL/PostgreSQL configuration (spec 3.8): a MYSQL/POSTGRES table has no generated-API base URL or the URL is not https (loopback http allowed for development) (error, with fixes). Database connection strings are never valid here — credentials live only in the API's environment." },
    { code: "KL3074", meaning: "MySQL/PostgreSQL privacy/submit (spec 3.8): a PUBLIC table declares PRIVATE fields, SUBMIT \"pr\" on a SQL backend, or ENCRYPTED queue submissions without a SEALKEY (error). Mirrors KL3058 for the generated-API backends." },
    { code: "KL3075", meaning: "DATASTATS problem (spec 3.8): no statistic requested (SUM/COUNT/RECENT), SUM names an unknown or non-numeric field, or COUNT/RECENT is not TRUE/FALSE (error, with fixes)." },
    { code: "KL3076", meaning: "PLAYGROUND problem (spec 3.9): PRESET outside PLAYGROUND, non-PRESET content inside PLAYGROUND, non-CODE content inside PRESET, a missing/empty preset label or code, no presets, a missing or invalid COMPILER bundle URL, or a malformed HEIGHT (error, with fixes)." },
    { code: "KL3063", meaning: "Relation problem (spec 3.8): a RELATION field names no DATA table, relates across backends/projects, omits its target, or uses ONDELETE SETNULL while REQUIRED; or a DATATABLE JOIN names a target the table does not relate to, or a field the target does not declare (error)." },
    { code: "KL3064", meaning: "Permission problem (spec 3.8): an OWNER field on the GitHub backend, more than one OWNER field, OWNER REQUIRED on a queue table, PERUSER without ENCRYPTED or without an OWNER field, an invalid ROLES name, or a PERMIT naming an unknown operation/actor or owner-row on a table with no OWNER field (error)." },
    { code: "KL3065", meaning: "Backend logic problem (spec 3.8): a FUNCTION with no valid Supabase TABLE or bad AUTH, an ON trigger naming an unknown table/function, a SCHEDULE with an invalid cron expression or unknown CALL target, or duplicate FUNCTION/SCHEDULE names (error)." },
    { code: "KL3066", meaning: "API/query problem (spec 3.8): an API line naming an unknown or GitHub-backend table, a duplicate API declaration, or a DATATABLE PAGE/SEARCH/SORT that is invalid (non-positive page size, unknown field, bad direction) (error)." },
    { code: "KL3057", meaning: "Supabase configuration (spec 3.7): a SUPABASE table has no/invalid project URL or ANONKEY, or ACCOUNT LOGIN does not match any DATA backend on the page (error, with fixes)." },
    { code: "KL3058", meaning: "Supabase privacy (spec 3.7): a PUBLIC table declares PRIVATE fields (error — anonymous reads would expose client data); ENCRYPTED on the GitHub backend is redundant (warning)." },
    { code: "KL3059", meaning: "ACTION/CALL binding (spec 3.7): invalid or duplicate ACTION, TABLE/DECREMENT/INSERT naming no suitable Supabase table/field, CALL or ROWCALL naming no ACTION, or a bad QTY (error)." },
    { code: "KL3060", meaning: "Realtime on the wrong backend (spec 3.7): LIVE or ROWCALL on a GitHub-backend table — realtime channels and RPCs need the Supabase backend (error)." },
    { code: "KL3061", meaning: "Payments (spec 3.7): unsupported PAYMENT provider, missing/non-Stripe Payment Link, bad LINK amount, PAYBUTTON with nothing to pay with, or AMOUNT naming no FIELD (error)." },
    { code: "KL3077", meaning: "RECORD type mismatch (spec 3.10): a seed RECORD value does not fit its FIELD type (NUMBER/MONEY not numeric, DATE not a real YYYY-MM-DD date, BOOL not TRUE/FALSE, EMAIL/TEL/URL/IMAGE malformed, a quoted string where a boolean belongs or vice versa), or a RECORD sets a PRIVATE/OWNER field, which cannot be seeded from source (error, with a fix where a correction is mechanical)." },
    { code: "KL3078", meaning: "RECORD missing required field (spec 3.10): a seed RECORD omits a FIELD declared REQUIRED (error, with a fix inserting a placeholder line)." },
    { code: "KL3079", meaning: "RECORD unknown field (spec 3.10): a seed RECORD sets a field the DATA table does not declare (error, with a did-you-mean fix)." },
    { code: "KL3080", meaning: "Untyped DATA collection (spec 3.10): a DATA block declares RECORD seeds but no FIELD schema, so the records cannot be type-checked. Add FIELD declarations to get compile-time checking (warning; compilation succeeds)." },
    { code: "KL3081", meaning: "RECORD enum value (spec 3.10): a seed RECORD value for a CHOICE/ENUM field is not one of the declared options (error, with a fix naming the closest option)." },
    { code: "KL3082", meaning: "RECORD duplicate field (spec 3.10): a seed RECORD sets the same field twice (error, with a fix removing the duplicate line)." },
    { code: "KL3083", meaning: "Field-reference type mismatch (spec 3.10): a DATATABLE FILTER value does not fit the filtered field's type (e.g. FILTER \"price=abc\" on a NUMBER field, or a CHOICE value outside the declared options) (error, with a fix)." },
    { code: "KL3084", meaning: "Form field without a usable label (spec 3.10): an INPUT NAME is present but empty, blank or symbol-only, so the rendered label announces nothing useful to screen readers. A wholly missing NAME is KL3002 instead. Give the field a NAME naming what it collects (warning, with a fix)." },
    { code: "KL3085", meaning: "Request budget exceeded (spec 3.10): the emitted page makes more external requests (distinct http(s) image/video URLs) than the REQUESTS budget (or the kelik.json \"requestBudget\" default) allows; the message names the external contributors (error; output withheld, stats still measured)." },
    { code: "KL3086", meaning: "Budget exceeded but relaxed (spec 3.10): the page is over its byte or request budget, but BUDGET/REQUESTS carries RELAXED \"reason\", so compilation succeeds and the reason is recorded in the proof record (warning)." },
    { code: "KL3087", meaning: "Invalid REQUESTS format (spec 3.10): expected a whole number of external requests such as \"3\" (error, with a fix)." },
    { code: "KL3088", meaning: "RELAXED without a reason (spec 3.10): BUDGET/REQUESTS RELAXED must carry a non-empty reason string, which is recorded in the proof record (error, with a fix)." },
    { code: "KL3089", meaning: "Form field flows nowhere (spec 3.10): the FORM declares DESTINATIONs but this INPUT has no SEND naming one, so its value would be collected and sent nowhere. Add SEND \"<destination>\" (error, with a fix)." },
    { code: "KL3090", meaning: "Form field sent to an undeclared destination (spec 3.10): an INPUT SEND names a destination the FORM does not declare with DESTINATION (or ACTION) (error, with a did-you-mean fix)." },
    { code: "KL3091", meaning: "Invalid DESTINATION (spec 3.10): a DESTINATION name is not a lowercase slug, repeats another destination (\"action\" is reserved for the ACTION endpoint), or its endpoint is not \"web3forms\" or an https URL (error)." },
    { code: "KL3092", meaning: "Unused DESTINATION (spec 3.10): a declared form destination receives no fields — no INPUT SENDs to it (warning)." },
    { code: "KL3093", meaning: "Invalid colour value (spec 3.10): a colour-typed property (COLOR, BACKGROUND, BORDER colours, SHADOW/OVERLAY colours, FOCUSCOLOR and the other colour props, including values arriving via design tokens and classes) is not a valid colour: #RGB/#RGBA/#RRGGBB/#RRGGBBAA, rgb()/rgba()/hsl()/hsla() with valid components, a CSS named colour, or (for BACKGROUND) a gradient whose stops are valid colours. Invalid colours never pass silently into CSS (error, with a fix suggesting the nearest valid form)." },
    { code: "KL3094", meaning: "Broken local link (spec 3.10): a LINK or ACCENT link targets a local page (e.g. \"pricess.html\") that is not among the project's known pages (kelik.json \"pages\"). Fix the path or add the page (error, with a did-you-mean fix). External URLs and #anchors are not existence-checked." },
    { code: "KL3095", meaning: "Local link could not be verified (spec 3.10): a LINK or ACCENT link targets a local page, but this compile has no authoritative project page list (single-file compile), so the target's existence cannot be confirmed. Compile the project (kelik build) to verify local links as errors (KL3094) (warning)." },
    { code: "KL3100", meaning: "Unknown effect or effect option (spec 3.11): the EFFECT kind is not PARTICLES, REVEAL, PARALLAX or GRADIENT, an option does not belong to the kind (e.g. DEPTH on PARTICLES), or an option is set twice (error, with a did-you-mean or remove fix)." },
    { code: "KL3101", meaning: "Invalid effect option value (spec 3.11): PARTICLES COUNT is not a positive whole number, COLOR/FROM/TO is not a valid colour, SPEED is not slow/normal/fast, LINKED is not TRUE/FALSE, REVEAL STAGGER is outside 0-2000ms, PARALLAX DEPTH is outside 0-1, or GRADIENT ANGLE is outside -360..360 (error, with a fix)." },
    { code: "KL3102", meaning: "Particle budget exceeded (spec 3.11): one PARTICLES effect exceeds 160 particles, or the page total exceeds 320. Lower COUNT, or record an explicit RELAXED \"reason\" on the effect (error)." },
    { code: "KL3103", meaning: "Particle budget exceeded but relaxed (spec 3.11): the page is over its particle budget, but the effect carries RELAXED \"reason\", so compilation succeeds and the reason is recorded in the proof record (warning)." },
    { code: "KL3104", meaning: "PARTICLES RELAXED without a reason (spec 3.11): RELAXED must carry a non-empty reason string, which is recorded in the proof record (error, with a fix)." },
    { code: "KL3105", meaning: "Misplaced EFFECT (spec 3.11): EFFECT lines decorate a SECTION, HEADER, FOOTER or DIV; anywhere else (BODY level, FORM, LIST, …) the effect has no host (error, with a fix)." },
    { code: "KL3106", meaning: "Duplicate effect (spec 3.11): one container carries two EFFECT lines of the same kind. Keep one line per kind and merge the options (error, with a fix)." },
    { code: "KL3107", meaning: "Effect has nothing to act on (spec 3.11): PARALLAX on a container with no background image, gradient or particles layer; GRADIENT hidden behind a BACKGROUNDIMAGE; or REVEAL on a container with no revealable children (warning; the effect is skipped)." },
    { code: "KL3108", meaning: "Gradient contrast (spec 3.11): a GRADIENT stop would drop the container's text below WCAG AA contrast (4.5:1). Pick stops that keep the text readable — the fix suggests the nearest passing shade (error)." },
    { code: "KL3109", meaning: "Invalid counter (spec 3.11): a COUNTER value is not a number, or DURATION/DECIMALS is out of range (error, with a fix)." },
    { code: "KL3110", meaning: "Invalid video option (spec 3.11): VIDEOBG/VIDEOPOSTER/VIDEOBYTES misuse (poster or bytes without a video, malformed bytes, video on a non-band container), or a VIDEO LIGHTBOX/ONVIEW/BYTES value is malformed (error)." },
    { code: "KL3111", meaning: "Video budget (spec 3.11): a declared hero/autoplay video exceeds the 6 MB budget (VIDEOBYTES/BYTES). Compress the video — short, muted, low-bitrate hero loops (warning)." },
    { code: "KL3112", meaning: "Invalid tab auto-advance (spec 3.11): TABS AUTO is not a millisecond interval from 2000 to 60000 (error, with a fix)." },
    { code: "KL3113", meaning: "Invalid form wizard (spec 3.11): STEP blocks without FORM STEPS, STEPS with fewer than two STEPs, a STEP with an empty label or no fields, fields outside STEPs in a wizard form, a wizard without a submit button in its last STEP, or a PILLS field with fewer than two OPTIONS (error)." },
    { code: "KL3114", meaning: "Invalid mega menu (spec 3.11): MEGA on a non-NAV element, a mega NAV with no links, or FEATURED outside a mega NAV (error)." },
    { code: "KL3115", meaning: "Invalid sticky-split (spec 3.11): SPLIT/STICKY \"split\" on a non-SECTION, or a sticky-split SECTION with fewer than two element children (error)." },
    { code: "KL3116", meaning: "Invalid consent/back-to-top (spec 3.11): more than one CONSENT or BACKTOTOP on a page, or a malformed PRIVACYURL (error)." },
    { code: "KL3117", meaning: "Invalid steps/mosaic (spec 3.11): STEPS holding non-STEP content or no STEPs, a STEP with an empty title, MOSAIC holding non-IMAGE tiles or no tiles (error)." },
    { code: "KL3118", meaning: "Invalid hover-reveal card (spec 3.11): HOVERREVEAL without a CARDOVERLAY child, CARDOVERLAY outside a hover card, or more than one overlay (error)." },
    { code: "KL3119", meaning: "Invalid peek carousel (spec 3.11): PEEK on a non-CAROUSEL element, or a malformed PEEK value (error)." },
    { code: "KL3120", meaning: "Invalid word reveal (spec 3.11): EFFECT REVEAL WORDS on a container with no text child to reveal word by word (error)." },
    { code: "KL3121", meaning: "Unknown BIND table (spec 3.12): BIND names a table the page does not declare with DATA (error, with a fix)." },
    { code: "KL3122", meaning: "Unknown live placeholder field (spec 3.12): a {field} placeholder in a BIND TEMPLATE names no FIELD on the bound table (error, with a fix)." },
    { code: "KL3123", meaning: "Live read URL unresolved (spec 3.12): a live BIND's collection has no resolvable public read URL — configure kelik.json \"live\" or the table's backend (error, with a fix)." },
    { code: "KL3124", meaning: "Live binding exposes a protected field (spec 3.12): a {field} placeholder references a PRIVATE, ENCRYPTED, OWNER or PASSWORD field, which live content must never publish (error)." },
    { code: "KL3125", meaning: "Live read is not public (spec 3.12): a live GitHub table's repository is not recorded public, or a live Supabase/SQL table lacks PUBLIC TRUE — anonymous runtime reads would fail (error, with a fix)." },
    { code: "KL3126", meaning: "Invalid BIND template (spec 3.12): empty TEMPLATE, a disallowed template node, a placeholder in a prop that cannot carry one, or a TEMPLATE outside BIND (error)." },
    { code: "KL3127", meaning: "Invalid live value (spec 3.12): a LIVE prop that is not TRUE/FALSE, or a REFRESH interval outside 0 or 15–3600 seconds (error, with a fix)." },
    { code: "KL3128", meaning: "Live binding without a schema or snapshot (spec 3.12): a live table with no FIELD schema cannot be validated (error); a live table with no RECORD snapshot (warning) or never bound (warning)." },
    { code: "KL3129", meaning: "BIND inside FORM (spec 3.12): live content bindings render outside forms (error)." },
    { code: "KL3130", meaning: "Invalid blog config (spec 3.13): kelik.json \"blog\" is malformed — missing title, a bad path, or a non-https siteUrl (error)." },
    { code: "KL3131", meaning: "Invalid PUBLISHED date (spec 3.13): HEAD PUBLISHED is not an ISO date/datetime such as \"2026-12-11\" (error)." },
    { code: "KL3132", meaning: "Invalid blog post (spec 3.13): a post in blog/posts.json fails the typed post schema — missing title, an invalid or duplicate slug, a bad status or date, or an unknown field (error at build/publish; the post is excluded and named)." },
    { code: "KL3133", meaning: "Media library problem (spec 3.13): an image referenced by a page or post is missing from the library, or a library image has no alt text (warning; compile still enforces ALT with KL3014)." },
    { code: "KL3134", meaning: "Extension refused by the safety check (spec 3.13): installing, configuring or inserting a Studio extension would make a page fail compile or proof verification, so nothing was changed (error)." },
    { code: "KL3135", meaning: "Theme contrast unfixable (spec 3.13): no adjustment of a theme colour pair can reach WCAG AA against the site's other colours; the theme was not applied (error)." },
    { code: "KL3136", meaning: "Unpublished post leak guard (spec 3.13): a draft or future-scheduled post was found in a publish payload (live rows or RSS) and was withheld (error; internal guard — report it as a Kelik bug if seen)." },
    { code: "KL3137", meaning: "LOCAL table misuse (spec 3.13): a LOCAL table (compile-time content, no backend) is used with DATATABLE/DATAFORM/DATASTATS, LIVE refresh, or PRIVATE/ENCRYPTED fields — all of which need a runtime backend. Render LOCAL tables with BIND, or give the table a GITHUB/SUPABASE backend (error)." },
    { code: "KL3140", meaning: "Database secret in kelik.json (spec 3.14): the kelik.json \"database\" block carries a password/service key/token. Secrets live only in the Studio credential store or the API environment — remove the key (error)." },
    { code: "KL3141", meaning: "Invalid table prefix (spec 3.14): database.tablePrefix may only contain letters, numbers and underscores, 1–32 characters, starting with a letter or underscore (error)." },
    { code: "KL3142", meaning: "Database connection refused (spec 3.14): the chosen MySQL/Postgres server could not be reached or refused the credentials; the plain-language reason names the fix (error at install/test time)." },
    { code: "KL3143", meaning: "Destructive database change refused (spec 3.14): Kelik's installer and migrations are additive only — they create tables and add columns, never drop or retype. A plan asking for more is refused (error; internal guard)." },
    { code: "KL3144", meaning: "Backend switch verification failed (spec 3.14): after copying rows to the new database, counts or content hashes did not match the original, so the site stays on the old backend, untouched (error)." },
    { code: "KL3145", meaning: "Database not configured (spec 3.14): a live table needs the chosen backend's connection (credentials, repo or read route) and it is missing; run the Database installation in Studio (error)." },
    { code: "KL3150", meaning: "Invalid extension manifest (spec 3.15): kelik-extension.json is missing, not JSON, not an object, has the wrong manifestVersion, or contains a forbidden __proto__/constructor/prototype key (error, with a fix)." },
    { code: "KL3151", meaning: "Invalid extension identity (spec 3.15): name is not a lowercase slug, version is not MAJOR.MINOR.PATCH, author/description/category/minKelik/license is malformed (error, with a fix)." },
    { code: "KL3152", meaning: "Invalid extension components (spec 3.15): the components list is empty/duplicated, a component file is missing or unparsable, the declared COMPONENT name does not match the file, or an undeclared .kelik file ships in the package (error, with a fix)." },
    { code: "KL3153", meaning: "Invalid extension setting (spec 3.15): a setting names an unknown component/prop, has a bad type, a CHOICE without choices, an invalid default, or a component uses a {{prop}} placeholder it does not declare (error, with a fix)." },
    { code: "KL3154", meaning: "Invalid extension data schema (spec 3.15): a declared table/field name or type is invalid, CHOICE fields lack choices, or seed rows use undeclared fields (error, with a fix)." },
    { code: "KL3155", meaning: "Unsafe extension package (spec 3.15): forbidden file types (extensions ship no code), path traversal, symlinks, duplicate entries, or size/count limits exceeded (error, with a fix)." },
    { code: "KL3156", meaning: "Forbidden construct in an extension (spec 3.15): plugin: commands, INCLUDE, PLAYGROUND, CUSTOM, CALL, PAYBUTTON, budget RELAXED, USE of unshipped components, or non-https/mailto/tel URL schemes — extensions are declarative and cannot execute code, read files, take payments or relax budgets (error, with a fix)." },
    { code: "KL3157", meaning: "Extension permission audit failure (spec 3.15): a component touches data, form destinations, external hosts, live refresh or particle budgets its manifest does not declare — including a manifest that declares read-only while a component writes (error, with a fix; declared-but-unused permissions warn)." },
    { code: "KL3158", meaning: "Extensions registry problem (spec 3.15): the marketplace index is invalid, a package URL is not https, a download fails, or the downloaded bytes do not match the registry's pinned sha256 hash (error)." },
    { code: "KL3159", meaning: "Extension install refused (spec 3.15): permissions not approved, a community package not acknowledged, the gauntlet or site build gate failed, a downgrade was attempted, or the same version arrived with different bytes than the pinned hash — the site is unchanged (error)." },
    { code: "KL3160", meaning: "Invalid shop structure (spec 3.17): SHOP holds PRODUCT/DISCOUNT blocks only, or a PRODUCT/DISCOUNT is missing its quoted SKU/code (error)." },
    { code: "KL3161", meaning: "Invalid product (spec 3.17): missing NAME/PRICE, malformed PRICE/STOCK, or a duplicate SKU (error)." },
    { code: "KL3162", meaning: "Price guarantee (spec 3.17): CHECKOUTPRICE differs from PRICE — the price shown must be the price charged (error)." },
    { code: "KL3163", meaning: "Invalid checkout route (spec 3.17): STRIPE is not a Stripe Payment Link, PAYPAL is not a PayPal link, WHATSAPP is not international digits, or ORDERS is not https (error)." },
    { code: "KL3164", meaning: "Dead checkout (spec 3.17): the shop has products but no checkout route (STRIPE, PAYPAL, COD or WHATSAPP), or no products at all (error)." },
    { code: "KL3165", meaning: "Invalid discount (spec 3.17): a DISCOUNT needs exactly one of PERCENT (1-100) or AMOUNT, and codes must be unique (error)." },
    { code: "KL3166", meaning: "Secret key in site config (spec 3.17): a secret API key (sk_live/sk_test/rk_/whsec_) was placed in SHOP config. Secret keys stay in the merchant's own backend/hosting environment; only hosted payment links and publishable keys belong in a site (error)." },
    { code: "KL3167", meaning: "Invalid variable product (spec 3.19): ATTRIBUTE without values, duplicate attribute/variation SKU, VARIATION OPTIONS not choosing every attribute exactly once from its values, or a variation with missing/malformed PRICE/STOCK (error)." },
    { code: "KL3168", meaning: "Invalid shipping method (spec 3.19): missing NAME, unknown TYPE, malformed PRICE/FREEOVER/PERKG/CLASSFEE or country code, weight method without PERKG, duplicate SHIPPING id (error)." },
    { code: "KL3169", meaning: "Invalid tax setup (spec 3.19): TAX missing NAME/RATE, malformed RATE or country code, duplicate TAX id, or TAXDISPLAY not incl/excl (error)." },
    { code: "KL3170", meaning: "Invalid checkout field (spec 3.19): missing LABEL, unknown TYPE, select without OPTIONS, duplicate CHECKOUTFIELD id (error)." },
    { code: "KL3171", meaning: "Invalid display currency (spec 3.19): FXRATE code not an ISO code, missing SYMBOL, malformed or non-positive RATE, duplicate code (error)." },
    { code: "KL3172", meaning: "Invalid product extra (spec 3.19): sale price not below price or bad sale window, malformed WEIGHT/LOWSTOCK, unknown TYPE/TAXSTATUS, grouped/external product misconfigured, linked SKU unknown or self-referencing, downloadable without DOWNLOAD id or shop DOWNLOADS endpoint, or a public file URL as DOWNLOAD (error)." },
    { code: "KL3173", meaning: "Unverified custom code (warning): a CUSTOM block ships author-supplied HTML/CSS/JS that Kelik does not verify. It runs sandboxed (allow-scripts only, never allow-same-origin) on the HTML target and as a labelled placeholder on canvas; guarantees cover the rest of the page. The proof record marks the block unverified." },
    { code: "KL3174", meaning: "Forbidden CUSTOM code (error): the CODE contains a secret-key pattern (sk_live/sk_test/rk_/whsec_, private key, cloud/GitHub/Slack/Google token shapes) or a javascript:/vbscript:/data:text/html URL. Sandboxed code still ships in the page, so secrets stay in the owner's backend/hosting environment." },
    { code: "KL3175", meaning: "Malformed CUSTOM block (error): missing/invalid block name, missing or duplicate CODE, unknown or duplicate HEIGHT/TITLE prop, malformed HEIGHT, or an invalid/duplicate INPUT name." },
    { code: "KL3176", meaning: "Invalid head/footer extra (spec 3.20.4): LINK with a non-allowlisted rel (stylesheet/import/script-bearing rels refused), non-https or credentialed href, bad MIME type, duplicate link or duplicate canonical; META with a malformed/reserved key (charset, viewport, refresh), duplicate key, or markup/overlong content; FOOTERLINK with a bad label or unsafe href; FOOTERTEXT with markup or overlong text; more than 50 of any kind (error)." },
    { code: "KL3177", meaning: "Invalid QUERY loop: LIMIT outside 1-100, SORT outside date/title/price, ORDER outside asc/desc, a SORT field the source does not carry, a malformed QUERY marker, or LIVE/REFRESH on a QUERY (compile-time loop; use BIND for live refresh) (error, with a fix)." },
    { code: "KL3178", meaning: "Invalid Builder block construct (error, or warning for a missing TEMPLATEPART/EXTENSION): a NOTE outside FOOTNOTES, an empty FOOTNOTES, a malformed CALENDAR MONTH, a LIMIT outside 1-100, an invalid POSTTITLE LEVEL or LOGINOUT MODE, READMORE/AVATAR missing what they need to render, an unknown or duplicate prop on one of these blocks, or a TEMPLATEPART/EXTENSION whose part/component is not installed yet (warning, visible placeholder rendered)." },
    { code: "KL3179", meaning: "Invalid display condition: a SHOWWHEN/HIDEWHEN value is malformed (unknown clause key, empty value, device outside mobile/tablet/desktop, or a bad date/range), or a category/tag clause cannot be decided because the compile was given no category context (error for malformed values; warning for the undecidable clause, which then never matches at runtime). Clauses: page/path/category/tag/author/user/device/referrer/campaign/after/before/date, comma = all must hold for SHOWWHEN, | = alternatives." },
    { code: "KL3180", meaning: "Invalid popup rule: a MODAL TRIGGER/FREQUENCY/DEVICE/REFERRER/SCHEDULE value is malformed, a TRIGGER element:<id> names no element on the page, CLOSEAFTERSUBMIT is not true/false, or a popup-rule prop sits on something that is not a MODAL (error). Triggers: load:<delay>, scroll:<percent>, element:<id>, idle:<delay>, exit." },
    { code: "KL3181", meaning: "Invalid full-bleed section: FULLBLEED on a non-SECTION element, or a malformed FULLBLEED value (error). Write FULLBLEED \"true\" (or bare SECTION FULLBLEED) on the SECTION." },
    { code: "KL3182", meaning: "Invalid carousel controls: CONTROLS on a non-CAROUSEL element (error). Write CONTROLS \"overlay\" or CONTROLS \"below\" on the CAROUSEL." },
    { code: "KL3183", meaning: "Invalid global custom CSS: HEAD GLOBALCSS lines contain @import, an external url(), a javascript:/vbscript:/data:text/html URL, expression()/behavior/-moz-binding, HTML markup, a secret-key shape, unbalanced braces/brackets/quotes/comments, or more than 20000 characters (error). The message says in plain language what to remove; edit it in Studio under Appearance → Customizer / Global Styles." },
    { code: "KL3184", meaning: "Invalid LIVECONTENT: the slug is missing or not lowercase letters/numbers/hyphens, the snapshot TITLE is missing, or PHOTO is not an https address or site-relative image path (error). The slug must match the content slug in Studio → Live API → Content." },
    { code: "KL3185", meaning: "Invalid AGENT task (3.20.41): missing/invalid task name, missing or overlong GOAL, ALLOW naming an unknown tool or a forbidden payment/login/password tool, MAXSTEPS outside 1-40, CONFIRM outside risky/always, or an unknown/duplicate prop (error). The agent runs only the declared tools, capped steps, risky steps always confirm." },
    { code: "KL4001", meaning: "Project file problem: kelik.json cannot be read or is not valid JSON." },
    { code: "KL4002", meaning: "Invalid project field value in kelik.json." },
    { code: "KL4080", meaning: "Registry transport problem (spec 3.10): invalid registry URL, a non-https registry URL (http is allowed only for localhost), or a failed registry fetch (error)." },
    { code: "KL4081", meaning: "Invalid registry index or component source (spec 3.10): the index fails schema validation, or a component file does not parse as COMPONENT blocks / declares a different component than the index promises; nothing is installed (error)." },
    { code: "KL4082", meaning: "Unknown component name in the chosen registry (spec 3.10) (error)." },
    { code: "KL4083", meaning: "Template problem (spec 3.10): unknown template name, or kelik new target directory is not empty without --force (error)." },
];
/** Look up a plugin command by full (`plugin:NAME`) or bare (`NAME`) name. */
export function findPluginCommand(registry, name) {
    if (registry === undefined)
        return undefined;
    const bare = name.replace(/^plugin:/i, "");
    const viaGet = registry.get?.(name) ?? registry.get?.(bare) ?? registry.get?.(`plugin:${bare}`);
    if (viaGet !== undefined)
        return viaGet;
    return registry
        .list?.()
        .find((cmd) => cmd.name === name ||
        cmd.name === bare ||
        cmd.name.replace(/^plugin:/i, "") === bare);
}
/** The canonical `plugin:NAME` form of a plugin command name. */
export function pluginCommandName(name) {
    return /^plugin:/i.test(name) ? `plugin:${name.slice("plugin:".length)}` : `plugin:${name}`;
}
/**
 * Build the machine-readable language definition. When a plugin
 * registry is given, plugin commands are merged in with namespaced
 * `plugin:NAME` names and a `plugin` field naming their plugin.
 */
export function buildGrammarJson(registry) {
    const commands = COMMANDS.map((cmd) => ({
        ...cmd,
        props: cmd.props.map((p) => ({ ...p })),
        ...(cmd.children ? { children: [...cmd.children] } : {}),
    }));
    // Map bare command names to the plugin that registered them.
    const pluginByCommand = new Map();
    for (const plugin of registry?.plugins ?? []) {
        for (const cmd of plugin.commands) {
            pluginByCommand.set(cmd.name.replace(/^plugin:/i, "").toUpperCase(), plugin.name);
        }
    }
    for (const pluginCmd of registry?.list?.() ?? []) {
        const name = pluginCommandName(pluginCmd.name);
        // Plugin kinds map onto core kinds: a plugin "block" is a prop
        // block (prop lines until END); "leaf" and "container" carry over.
        const kind = pluginCmd.kind === "leaf"
            ? "leaf"
            : pluginCmd.kind === "container"
                ? "container"
                : "propBlock";
        const children = pluginCmd.children ?? (kind === "container" ? [...BODY_COMMANDS] : undefined);
        commands.push({
            name,
            kind,
            props: (pluginCmd.props ?? []).map((p) => ({ ...p })),
            ...(children ? { children: [...children] } : {}),
            example: pluginCmd.example ?? `${name}\nEND`,
            ...(pluginCmd.description ? { description: pluginCmd.description } : {}),
            plugin: pluginCmd.plugin ??
                pluginByCommand.get(name.slice("plugin:".length).toUpperCase()) ??
                "plugin",
        });
    }
    return {
        specVersion: SPEC_VERSION,
        compilerVersion: COMPILER_VERSION,
        language: "Kelik",
        commands,
        styleProps: STYLE_PROPS.map((p) => ({ ...p })),
        headProps: HEAD_PROPS.map((p) => ({ ...p })),
        actions: [...ACTIONS],
        inputTypes: [...INPUT_TYPES],
        fieldTypes: [...FIELD_TYPES],
        submitModes: [...SUBMIT_MODES],
        repoVisibilities: [...REPO_VISIBILITIES],
        loginModes: [...LOGIN_MODES],
        buttonVariants: [...BUTTON_VARIANTS],
        shadowPresets: [...SHADOW_PRESETS],
        textTransforms: [...TEXT_TRANSFORMS],
        imagePositions: [...IMAGE_POSITIONS],
        cursors: [...CURSORS],
        placements: [...PLACEMENTS],
        querySorts: [...QUERY_SORTS],
        queryOrders: [...QUERY_ORDERS],
        queryPostFields: [...QUERY_POST_FIELDS],
        queryBuiltinFields: Object.fromEntries(Object.entries(QUERY_BUILTIN_FIELDS).map(([k, v]) => [k, [...v]])),
        queryProductFields: [...QUERY_PRODUCT_FIELDS],
        businessTypes: [...BUSINESS_TYPES],
        formProps: FORM_PROPS.map((p) => ({ ...p })),
        businessProps: BUSINESS_PROPS.map((p) => ({ ...p })),
        targets: [...TARGETS],
        defaultTarget: DEFAULT_TARGET,
        errorCodes: ERROR_CODES.map((e) => ({ ...e })),
    };
}
/** The built-in grammar (no plugins), ready to serialize as grammar.json. */
export const GRAMMAR = buildGrammarJson();
/** Look up a built-in command spec by name (uppercase). */
export function commandByName(name) {
    return COMMANDS.find((cmd) => cmd.name === name.toUpperCase());
}
/** Property names allowed on a command. */
export function propNamesOf(command) {
    return command.props.map((p) => p.name);
}
/** Required property names of a command. */
export function requiredPropNamesOf(command) {
    return command.props.filter((p) => p.required).map((p) => p.name);
}
//# sourceMappingURL=grammar.js.map