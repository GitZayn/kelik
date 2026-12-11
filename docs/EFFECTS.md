# Kelik Effects (spec 3.11)

Decorative motion with guarantees. `EFFECT` lines decorate a
host container (`SECTION`, `HEADER`, `FOOTER`, `DIV`) behind
its content — particles, scroll reveal, parallax and animated
gradients that can never hide content, shift layout, or break
contrast.

```kelik
SECTION
    EFFECT PARTICLES COUNT "80" COLOR "#6E9BFF" SPEED slow LINKED
    EFFECT GRADIENT FROM "#E8F0FE" TO "#F3E8FD" ANGLE "135"
    EFFECT PARALLAX DEPTH "0.3"
    EFFECT REVEAL WORDS STAGGER "80"
    H1 "Welcome"
    P "Gentle motion, honest guarantees."
END
```

## The four effects

| Effect | Options | Behaviour |
|---|---|---|
| `PARTICLES` | `COUNT "n"`, `COLOR "#hex"`, `SPEED slow\|normal\|fast`, `LINKED`, `RELAXED "reason"` | Seeded particle field on a decorative canvas (HTML) or in the render loop (canvas target). DPR-aware, resize-safe, pauses off-screen, scales down on small screens. |
| `REVEAL` | `STAGGER "ms"`, `WORDS` | Children fade/translate in on viewport entry. `WORDS` reveals headings/paragraphs word by word; the full text stays in the DOM and mirror. |
| `PARALLAX` | `DEPTH "0..1"` | The decorative layer (background image → gradient → particles) moves at DEPTH × scroll delta, clamped to ±12% of host height with overscan. |
| `GRADIENT` | `FROM "#hex"`, `TO "#hex"`, `ANGLE "deg"` | Animated background gradient. Both stops are contrast-checked against the host text colour. |

## Guarantees

- **Particle budget.** Default 90, hard max 160 per effect and
  320 per page. Over-budget is a compile error (KL3102) unless
  `RELAXED "reason"` states why (KL3103 warning, reason in the
  proof; bare `RELAXED` is KL3104).
- **Frame guard.** If measured frame time stays high, the
  runtime reduces the active particle count automatically —
  documented behaviour on both targets.
- **Reduced motion.** Under `prefers-reduced-motion` every
  effect is disabled and content is fully visible immediately.
  Reveal hiding is gated on the JS-enabled class, so no-JS
  renders everything — there are no hidden-until-reveal traps.
- **No layout shift.** Layers are absolutely positioned,
  `aria-hidden`, `pointer-events: none`, and animate
  `transform`/`opacity` only. Contrast proofs are unaffected:
  text sits above, effects behind (gradient stops are
  contrast-checked, KL3108).
- **Lightweight.** The effects runtime is emitted only when a
  page uses an effect, and gzips to under 2.5 KB.
- **Proof.** The proof record lists effect kinds, particle
  totals and RELAXED reasons; `kelik verify` recomputes them.

Diagnostics: KL3100 unknown kind/option (with fix), KL3101
invalid value, KL3105 misplaced, KL3106 duplicate kind,
KL3107 dead effect (warning).

## Engine briefs

```json
"effects": {
  "particles": { "count": 70, "linked": true },
  "reveal": { "words": true },
  "parallax": true,
  "gradient": true
}
```

The engine applies particles (brand colour) + gradient (light
tints, contrast-checked) + parallax to the hero and reveal to
sections. Brief validation is KB1019.
