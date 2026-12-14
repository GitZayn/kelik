# Datasets used by Kelik Mini

Kelik Mini v4 training uses Kelik's own command dataset plus the
licence-checked external data below. Attribution is kept here as the
licences require. External files live in `model/external-data/` locally
and are not committed; training works without them (Kelik data only).

## Used

- **MASSIVE 1.1 (en-US)** — Amazon Science. Licence: CC-BY-4.0.
  https://huggingface.co/datasets/AmazonScience/massive
  Voice-assistant utterances mapped to Kelik intents (music, search,
  greeting, settings, lists), train partition only, capped per intent.
- **roman-urdu-cs-asr** — Azizkhan22, derived from UrduSpeech.
  Licence: CC-BY-4.0.
  https://huggingface.co/datasets/Azizkhan22/roman-urdu-cs-asr
  Roman Urdu transcript snippets used as background-speech
  (`unknown_noise`) examples so Kelik does not reply to other people
  talking. No audio is shipped in Kelik.
- **CLSG-Benchmark (starter set)** — Abeera Najam / VeriAudit.
  Licence: MIT.
  https://huggingface.co/datasets/abeeranajam31/CLSG-Benchmark
  Only the benign rows, as English/Roman Urdu question examples.
  Refusal-test rows are not used for training.

## Reviewed and not used

- **mahnoor26/roman-urdu-frontier-model-blindspot** — no licence stated,
  so it is not used. Ideas (negation, abbreviation) are covered by
  Kelik's own examples instead.
- **ScreenSpot / ScreenSpot-Pro** — GUI-grounding benchmarks
  (Apache-2.0 / MIT data), made for evaluation, not training, and
  image-based; Kelik Mini is text-only. Candidate for future
  screen-element evaluation, not Mini training.
- **NVIDIA SimReady Assets** — CC-BY-4.0 per dataset card, 3,285 USD
  3D assets, 506 GB. Not downloaded. A small subset (crates, tools,
  household objects) could help future Kelik robot pick-and-place
  simulation in Isaac Sim; check each asset's own LICENSE.txt before
  use and keep attribution.
- Website/code datasets were not used for Mini v4: Mini predicts
  intent, it does not generate code or designs.

Kelik by Zee Developers. Kelik's own licence is in `LICENSE`;
third-party data above keeps its own licence.
- **CLINC150** — Larson et al. Licence: CC-BY-3.0.
  https://huggingface.co/datasets/clinc/clinc_oos
  Out-of-scope rows as `unknown_noise`, mapped intents for music,
  search, greeting, settings, booking, lists.
- **pak_roman_urdu_sentiment** — junaid008, from UCI Roman Urdu corpora.
  Licence: CC-BY-4.0.
  https://huggingface.co/datasets/junaid008/pak_roman_urdu_sentiment
  Short Roman Urdu comments as background-speech examples.

## Website design data (design-thinking engine)

- **WebSight v0.2** — Hugging Face M4. Licence: CC-BY-4.0.
  https://huggingface.co/datasets/HuggingFaceM4/WebSight
  Synthetic HTML/CSS + screenshots (1.92M rows). A 1,000-row
  stratified sample was analysed locally
  (`model/train_design_priors.py`, sample in gitignored
  `model/external-data/design/`); per-industry pattern rates
  (centred/dark/pill/gallery/testimonials, common colours) are
  distilled as `DESIGN_PRIORS` in `src/engine/design.ts` and
  `model/design-priors.json`. Synthetic data: priors only nudge
  emphasis and button shape, never override the company plan.
  Industry classifier on held-out ideas: 51% (200 rows) — weak,
  so it is NOT shipped; only aggregate priors are used.
- **datapointai/vibe-landing-page-arena** — CC-BY-4.0 but gated
  (login + accept conditions); not used until access is granted.
- **obaydata/design-repo-web-design-benchmark** — CC-BY-NC-4.0
  (non-commercial); not used in Kelik.
