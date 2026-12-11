# Kelik FitLab interaction pack (spec 3.11)

Thirteen interaction features modelled on production
marketing sites, each declarative, each with a no-JS fallback,
reduced-motion behaviour, proof claim and verify
recomputation. Diagnostics: KL3109–KL3120.

## Video hero

```kelik
SECTION
    VIDEOBG "hero.mp4"
    VIDEOPOSTER "hero.jpg"
    VIDEOBYTES "2400000"
    VIDEOBGALT "Members training at dawn"
    H1 "Train with intent"
END
```

Muted, looping, `playsinline` autoplay behind the hero
content. The poster shows under reduced-motion and without
JS. A declared size over 6 MB warns (KL3111). The canvas
target draws the poster — canvas cannot play video (a
documented limit).

## Counters

```kelik
COUNTER "9.7"
    SUFFIX "/10"
    LABEL "Member rating"
END
```

Counts up on view (ease-out cubic, en-GB grouping, `DECIMALS`
0–3, `DURATION` ms). The final value is in the HTML and the
SEO mirror — search engines see the real number.

## Multi-step wizard + pills

```kelik
FORM "Start now"
    ACTION "https://example.com/hook"
    STEPS TRUE
    STEP "Your goals"
        INPUT
            TYPE "PILLS"
            NAME "Goals"
            OPTIONS "Strength|Fitness|Weight loss"
            REQUIRED TRUE
        END
    END
    STEP "Your details"
        INPUT
            TYPE "TEXT"
            NAME "Full Name"
            REQUIRED TRUE
        END
        BUTTON
            TEXT "Send"
            ACTION "SUBMIT_FORM"
        END
    END
END
```

"Step n of m" progress, per-step validation, Previous/Next
(`NEXTLABEL`/`PREVLABEL`). Submit jumps to the first invalid
step. DESTINATION/SEND taint rules are unchanged. Without
JavaScript the same form renders as one long form. Structural
errors are KL3113.

## Tabs, carousels, menus

- `TABS AUTO "5000"` — auto-advancing tabs with a progress
  line; pauses on hover, focus and reduced-motion (KL3112).
- `CAROUSEL PEEK` — next slide peeks from the edge (82% width
  default), finite, arrows disable at the ends (KL3119).
- `NAV MEGA` — full-screen overlay menu: DIV children are
  columns, `FEATURED` marks the featured card. Esc closes,
  focus is trapped and returned; no-JS is a normal nav
  (KL3114).

## Video lightbox + on-view

`VIDEO "tour.mp4" LIGHTBOX` (with `POSTER`, `TITLE`) renders
a poster button opening a dialog player; `ONVIEW` autoplays
muted in view and pauses off-screen, never under
reduced-motion (KL3110). On canvas, the lightbox overlay
links to the video file.

## Sticky split, hover cards, steps, mosaic

- `SECTION STICKY` — first column sticks while the rest
  scrolls (locations pattern); stacks under 820px (KL3115).
- `DIV HOVERREVEAL` + `DIV CARDOVERLAY` — overlay content on
  hover/focus; touch shows it statically (KL3118).
- `STEPS`/`STEP` — numbered process steps (KL3117).
- `MOSAIC` — asymmetric image grid: first tile 2×2, every
  fourth spans two columns, captions overlaid (KL3117).

## Consent + back-to-top

`CONSENT` (optional `TEXT`, `ACCEPT`, `REFUSE`,
`PRIVACYURL`) stores the visitor's choice; `ANALYTICS` loads
only after Accept (`window.kelikLoadAnalytics()`).
`BACKTOTOP "Back to top"` appears after 600px of scroll and
smooth-scrolls unless reduced-motion (KL3116).

## Modals from cards

`DIV ONCLICK "OPEN id"` makes a whole card open a `MODAL`
(role=button, keyboard operable, aria-haspopup). Without JS
the modal content is visible inline.

## Engine briefs

```json
"features": {
  "videoHero": { "src": "assets/hero.mp4", "poster": "assets/hero.jpg", "bytes": 2400000 },
  "counters": [{ "value": "9.7", "suffix": "/10", "label": "Member rating" }],
  "peekCarousel": true, "modals": true, "autoTabs": true,
  "wizard": true, "stickyLocations": true, "consent": true,
  "backToTop": true, "steps": true, "mosaic": true,
  "hoverCards": true, "megaMenu": true, "videoLightbox": true
}
```

Counter values and video files come only from the brief —
the engine never invents statistics (KB1020). QA checks cover
counter final values, wizard rendering, consent-gated
analytics and video posters.
