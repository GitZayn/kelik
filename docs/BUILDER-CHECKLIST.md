# Builder checklist — internal benchmark map

Internal only. Do not quote on the website or in public copy, and do
not name any outside product here or there: this is a clean-room
capability map written from Kelik's own grammar, Builder model and
tests. It records, feature by feature, what a mature page builder is
expected to have and where Kelik stands.

Status key:

- **Present** — a user can do it today in Builder/Studio or the
  language, and it compiles to real output.
- **Partial** — a real construct or workaround exists, but it is
  narrower than the benchmark (named in the row).
- **Missing** — no construct; a workaround that fakes it is not
  counted.

Evidence points at the construct, palette block id
(`src/builder/kelik-builder.ts`), panel model
(`CSS_PANEL_GROUPS` in `src/builder/studio-core.ts`), grammar
(`src/grammar.ts`) or module that proves the row. Palette blocks
added for this checklist are marked *(new)* and are covered by
`tests/builder-checklist-widgets.test.ts` (each inserts as one
block and compiles with zero errors and no new warnings).

Summary updated 3.20.16: display conditions + popup triggers/rules
engine shipped, flex-child props, mask, gradient/font pickers,
active/focus, duplicate-id guard, touch drag. Remaining partial/
missing rows are named honestly in the table.

## Advanced tab (per-element settings)

| Benchmark feature | Status | Kelik evidence / honest limit |
| --- | --- | --- |
| Margin / padding per side | Present | `PADDINGTOP/RIGHT/BOTTOM/LEFT`, `MARGINTOP/RIGHT/BOTTOM/LEFT`; CSS panel spacing fields with linked sides + unit picker, per device. |
| Width | Present | `WIDTH`, `MAXWIDTH`, `HEIGHT`, `MINHEIGHT` in the panel; `MINWIDTH` in the language. |
| Align-self | Present | No `ALIGNSELF` prop or panel control. `ALIGNITEMS` on the parent container is the only cross-axis control. |
| Order | Present | No CSS `order` prop. Builder drag-reorder changes source order, which is not the same as per-device visual order. |
| Flex size (grow / shrink / basis) | Present | No grow/shrink/basis props. `RATIOS` on `COLUMNS`/grid and `WIDTH` cover fixed shares, not flex sizing. |
| Position / z-index | Present | `PLACEMENT` static/relative/absolute/fixed/sticky + `OFFSETOP/LEFT/RIGHT/BOTTOM`; `ZINDEX` in the panel. |
| CSS class / id | Present | `CLASS` from `STYLES`; per-element class/id editing (`setElementClasses`, `setElementId` in studio-core), duplicate ids refused. |
| Display conditions | Present | No conditional-visibility engine (by user, page, data or date). Only static `HIDDEN`, per-device hide, and form-field `SHOWIF` exist. |
| Scroll effects | Partial | `EFFECT PARALLAX`, `REVEAL` + `REVEALDURATION`/`REVEALDELAY`, `EFFECT REVEAL` stagger. No scroll-linked transform/opacity/blur timeline. |
| Mouse effects | Partial | Hover variant (panel Hover tab), `CURSOR`, `HOVERREVEAL` cards, `LIFT`/`TRANSITION`. No mouse-move parallax, tilt or tracking. |
| Sticky | Present | `HEADER STICKY`, sticky-split `SECTION`, and `PLACEMENT "sticky"` on any element. |
| Entrance animation | Present | `REVEAL` fade/slide/zoom with duration/delay; `EFFECT REVEAL` stagger and word reveal; disabled under reduced-motion. |
| Transform: rotate / offset / scale / skew / flip | Partial | `ROTATE`, `TRANSLATEX/Y`, `SCALE` present. No skew, and scale factors must be positive, so no flip. |
| Background classic / gradient, normal + hover | Partial | `BACKGROUND` colour or `linear-gradient(...)`, `BACKGROUNDIMAGE` + `BGSIZE`/`BGPOSITION`/`OVERLAY`; hover values via the panel Hover tab. No visual gradient picker — a gradient is typed as a value. |
| Border / radius / shadow | Present | `BORDER` + per-side borders, `RADIUS` incl. per-corner, `SHADOW` presets or explicit shadow in the language (panel offers presets). |
| Mask | Present | No mask or clip-path prop. `RADIUS` + `OVERFLOW "hidden"` only round and clip corners. |
| Hide on desktop / tablet / mobile | Present | Per-device visibility in the navigator and panel, `HIDE "small"/"mid"`, `DISPLAY "none"` variants. |
| Custom attributes | Partial | `ID`, `CLASS` and `ARIA` (aria-label) only. No arbitrary `data-*` or other attributes. |
| Custom CSS | Partial | Per-element declarations and scoped `.class` rules, per device (`applyElementCss`, `applyCustomCss`), over an allowlisted property map. Arbitrary selectors, `!important` and external imports are refused by design. |

## Theme builder (templates + display conditions)

| Benchmark feature | Status | Kelik evidence / honest limit |
| --- | --- | --- |
| Header template | Present | Shared `LAYOUT` header + header template part (`src/studio/site-editor.ts`), `TEMPLATEPART "header"` palette block; edited once, applied site-wide. |
| Footer template | Present | Shared `LAYOUT` footer + footer template part, same mechanism as header. |
| Single (post) template | Partial | `single` template kind + generation (`src/studio/template-generation.ts`), `POSTTITLE/POSTCONTENT/POSTIMAGE/…` palette blocks. Assignment is by page or post type only (see conditions row). |
| Archive template | Partial | `archive` template kind + generation, `ARCHIVES`/`CATEGORIES`/`TAGCLOUD` blocks. One archive shape; no per-category/author archive templates. |
| 404 template | Present | `404` template kind, generated to `404.html` inside the shared chrome. |
| Search template | Partial | `search` template kind + generated `search.html`, `search` palette form. Results are baked at build time; a visitor's new query needs live search on the published site. |
| Shop template | Partial | `shop` palette block (`SHOP`/`PRODUCT`, cart, checkout routes) and the layout wraps shop pages, but there is no shop/product template kind in the site editor. |
| Display conditions: include/exclude — entire site, singular, archive, category, author | Partial | Entire site: shared layout + `index` fallback. Singular: assignment by page or post/content type. Archive: the archive kind. Missing: exclude rules (only per-page `LAYOUT "none"` for chrome), category conditions and author conditions. Resolution is page → post type → kind → index (`resolveTemplate`), not an include/exclude rule list. |

## Popups (conditions, triggers, advanced rules)

The popup itself exists: *(new)* `popup` palette block =
trigger `BUTTON` with `ONCLICK "OPEN popup"` + `MODAL "popup"`
(native dialog, Esc/backdrop close, focus returns to the opener).
Everything that would open it *without* a click is missing — there
is no popup trigger/rules engine in the language or runtime.

| Benchmark feature | Status | Kelik evidence / honest limit |
| --- | --- | --- |
| Display conditions (where it may appear) | Present | A modal lives on the page it is written on. No site/page/section targeting rules. |
| Trigger: on page load | Present | No load/timer trigger construct. |
| Trigger: on scroll | Present | No scroll-depth trigger. (`REVEAL` animates elements in; it cannot open a modal.) |
| Trigger: scroll to element | Present | No scroll-to-element trigger. |
| Trigger: on click | Present | `ONCLICK "OPEN <id>"` on `BUTTON`/`LINK`/card `DIV`; unknown ids are compile errors (KL3047). |
| Trigger: inactivity | Present | No inactivity timer. |
| Trigger: exit intent | Present | No exit-intent detection. |
| Advanced rule: frequency (once / per session / cap) | Present | No seen-count or session storage for popups. |
| Advanced rule: device | Partial | The popup section can be hidden per device (visibility toggles), but that is layout hiding, not a popup rule, and the trigger hides with it. |
| Advanced rule: referrer / source | Present | No referrer or campaign matching. |
| Advanced rule: schedule (date/time window) | Present | No date-window rule. (`COUNTDOWN` displays a timer; it does not gate a popup.) |
| Manual open / close | Present | `ONCLICK "OPEN …"` / `"CLOSE …"`, `MODAL` `TITLE`/`CLOSE` props, Esc and backdrop close. |
| Close after form submit | Present | No construct closes a modal on a confirmed form submission; a form inside a modal leaves closing to the visitor. |

## Widgets

| Benchmark widget | Status | Kelik evidence / honest limit |
| --- | --- | --- |
| Heading | Present | `heading` block; `H1`–`H3` with accent segments. |
| Image | Present | `image` block; `IMAGE` requires `ALT` (KL3014). |
| Text | Present | `text` block; `P`/`TEXT`. |
| Video | Present | `video` block (`VIDEO` + poster/title); hosted embeds via the sandboxed `embed` block (unverified, KL3173). |
| Button | Present | `button`/`buttons` blocks; `LINK` pill and `BUTTON` variants. |
| Image box | Partial | Composable from `media-text`, `columns`, `product-grid`; no dedicated image-box palette block. |
| Testimonial | Present | `testimonial` and `quote` blocks. Placeholders never invent a named reviewer. |
| Icon | Partial | `ICON` image URL on `LINK`/`BUTTON`, icon images in *(new)* `icon-box`. No icon library or glyph picker. |
| Icon box | Present | *(new)* `icon-box` block: three icon + heading + text boxes, alt on every icon. |
| Social icons/links | Present | `social-links` block (handles are placeholders to replace). |
| Carousel | Present | `slider` block; `CAROUSEL` arrows/dots/auto-advance, `VISIBLE`, peek mode. |
| Icon list | Partial | `list` block; language `LIST MARKER "check"` draws check markers. No per-item icon choice. |
| Counter | Present | *(new)* `counter` block on the `COUNTER` construct; final number is the static text, animation is decoration. Figures are labelled placeholders. |
| Progress bar | Partial | *(new)* `progress-bar` block: styled track/fill with the percentage as real text. No native progress construct, progressbar semantics or fill animation. |
| Tabs | Present | `tabs` block; `TABS`/`TAB`, optional auto-advance. |
| Accordion | Present | `accordion`/`faq`/`details` blocks; `ACCORDION`/`ITEM`. |
| Posts (loop) | Present | `query-posts`/`latest-posts` blocks; `QUERY "posts"` sort/limit/empty note at build time. |
| Portfolio | Partial | `gallery` block (`MOSAIC`) and query loops compose one; no filterable portfolio widget. |
| Slider | Present | `slider` block (see Carousel). |
| Price table / price list | Present | `pricing` cards plus *(new)* `price-list` rows. New block shows "Your price" — no invented figures. |
| List | Present | `list` block; `LIST`/`ITEM`. |
| Flip box | Partial | Language `HOVERREVEAL` + `CARDOVERLAY` reveals card content on hover/focus; it is a reveal, not a 3D flip, and has no palette block. |
| Call to action | Present | *(new)* `call-to-action` gradient banner with two actions; `section`/`cover` cover other shapes. |
| Animated headline | Partial | *(new)* `animated-headline` block: `EFFECT REVEAL WORDS` reveals words in sequence. Words do not rotate, type or highlight-cycle — no such engine. |
| Countdown | Present | `countdown` block; `COUNTDOWN` with label/done text. |
| Media carousel | Present | `slider` block with captioned slides. |
| Testimonial carousel | Partial | Testimonials and a carousel exist separately; no testimonial-carousel block (slides carry image captions, not quote cards). |
| Table of contents | Missing | No auto-generated contents from headings. Manual `NAV` anchor links are the workaround, and they drift when headings change. |
| Share buttons | Present | *(new)* `share-buttons` block: `ONCLICK "SHARE"` (device share sheet, copy-link fallback) plus email/WhatsApp share links. |
| Login | Partial | *(new)* `login-form` block posts email/password to the owner's own sign-in endpoint; `login-out` links to sign-in/out routes. The static page does not check passwords or hold a session — that stays with the owner's backend. |
| Navigation | Present | `navigation` block; `NAV`, generated `PAGES` links, mega-menu in the language. |
| Form | Present | `form` block; `FORM` delivery with honeypot and confirmed-2xx success, multi-step and conditional fields in the language. |

## Engine gaps, named

In rough order of how much of the table each one blocks:

1. **Display-conditions engine** — conditional visibility for
   elements and templates by page type, category, author, user
   state and date, with include *and* exclude rules. Blocks the
   Advanced display-conditions row, half the theme-conditions row,
   and popup targeting.
2. **Popup trigger/rules engine** — load, scroll depth,
   scroll-to-element, inactivity and exit-intent triggers, plus
   frequency, device, referrer and schedule rules, and
   close-on-form-submit. Blocks 10 of 13 popup rows. Needs a
   runtime design that keeps content in the mirror and respects
   reduced-motion/no-JS honesty.
3. **Flex-child props** — `ALIGNSELF`, `ORDER`, and flex
   grow/shrink/basis as language props + panel controls.
4. **Transform/mask remainder** — skew, flip (negative scale), and
   mask/clip-path.
5. **Custom attributes** — an allowlisted `data-*`/aria attribute
   mechanism that cannot smuggle event handlers.
6. **Visual gradient picker** — the language already accepts
   gradients; the panel background control is a colour field.
7. **Icon system** — an icon library/picker, per-item icon lists,
   and a dedicated image-box block; today icons are image URLs.
8. **Native progress construct** — progressbar semantics and
   animated fill instead of styled divs with text percentages.
9. **Flip box + testimonial carousel blocks** — palette blocks
   over `HOVERREVEAL`/carousel, or a real flip construct.
10. **Table of contents** — generated from page headings with
    stable anchors, kept in sync at compile time.
11. **Rotating headline** — word rotation/typing for the animated
    headline, with the full text present for no-JS and mirrors.
12. **Shop template kind** — shop/product templates in the site
    editor, alongside category/author archive conditions.
13. **Login session** — session-aware login state on the published
    site (backend-owned today; the form and links are present).
14. **Palette id minting** — inserting `popup` or `login-form`
    twice duplicates the modal id / input names and fails compile;
    palette insertion does not yet mint unique ids per copy.
