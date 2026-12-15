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

## Mini v6 additions (next version after 3.20.45)

- **HWU64 / NLU-Evaluation-Data** — Liu et al. Licence: CC-BY-4.0.
  https://huggingface.co/datasets/DeepPavlov/hwu64 (mirror; upstream
  https://github.com/xliuhw/NLU-Evaluation-Data). Assistant utterances
  mapped to Kelik intents; train split trains, test split is held out
  for external evaluation only.
- **SNIPS built-in intents** — Sonos/Snips. Licence: CC0-1.0.
  https://huggingface.co/datasets/sonos-nlu-benchmark/snips_built_in_intents
  Weather/places/directions/booking utterances mapped to Kelik intents.
- **OpenAssistant Conversations (OASST1)** — LAION/OpenAssistant.
  Licence: Apache-2.0. https://huggingface.co/datasets/OpenAssistant/oasst1
  Short reviewed English prompter messages as `conversation_chat`
  examples; every 5th sampled row held out for evaluation. No assistant
  replies are shipped or memorised.
- **RUEmoCorp** — Khubaib01. Licence: CC-BY-4.0 (dataset card; paper
  also states CC-BY-4.0). https://huggingface.co/datasets/Khubaib01/RUEmoCorp
  Roman Urdu conversational/social messages with Roman Urdu markers as
  `conversation_chat`; every 5th sampled row held out. Emotion labels
  are not used as Kelik intents.
- **Mind2Web** — OSU NLP Group. Licence: CC-BY-4.0 for annotations.
  https://huggingface.co/datasets/osunlp/Mind2Web
  "This work is licensed under a Creative Commons Attribution 4.0 International License."
  Historical note: Mini v6 sampled action labels through the compact
  `tasksource/mind2web-dom` repack (only action labels/element names
  distilled into click/type/select examples; no raw HTML or
  screenshots). That sample's split provenance was not recorded, so
  it is superseded by the train-only derived build below
  (2026-12-15) and should not be relied on for new training. Note:
  the upstream card also says "released solely for research
  purposes"; see the lawyer-review note in the section below.
- **Synthetic gap data** — Kelik's own generated examples, labelled
  `source: "synthetic"` in `model/synthetic-examples.jsonl` and
  `model/synthetic-design-briefs.jsonl`: Roman Urdu directed
  conversation, named browser button/link clicks, browser typing,
  Windows-search phrasing, web-service opening, design language and
  speech mis-hearings. Synthetic data fills gaps where no licence-clear
  corpus was found; it is never presented as real user data, and model
  quality is reported on held-out real external rows (HWU64 test +
  held-out OASST1/RUEmoCorp/Mind2Web samples).

## Reviewed for v6 and not used

- **DailyDialog** — CC-BY-NC-SA-4.0 (non-commercial): not used.
- **EmpatheticDialogues** — CC-BY-NC-4.0 (non-commercial): not used.
- **WebLINX** — CC-BY-NC-SA-4.0 (non-commercial): not used.
- **SODA** — CC-BY-4.0 dialogue, but the full train parquet is ~689 MB
  and the rows API rejects it; not downloaded for this cycle. Candidate
  for a future conversation sample.
- **Taskmaster-1/3** — CC-BY-4.0 task dialogue; not needed once OASST1
  + RUEmoCorp + synthetic Roman Urdu covered conversation routing.
- **FigmaTrace** — CC-BY-4.0 expert Figma trajectories (PatronusAI).
  Image/trajectory data; Kelik Mini is text-only and the design engine
  already uses WebSight priors, so it is a future design-agent
  candidate, not Mini training data.
- **FLEURS Urdu / Common Voice Urdu** — CC-BY-4.0 / CC0 speech, but
  transcripts are Urdu script while Mini tokenises Latin/Roman Urdu;
  useful for future ASR evaluation, not Mini intent training.
- **GUIOdyssey / ScreenSpot** — GUI grounding, image-based and
  research/evaluation oriented; not Mini training data.

## Conversation data (Mini v6.1)

- **RomanUrdu-NLP-Sentiment-Corpus** — Inferencelab. Licence: Apache-2.0.
  https://huggingface.co/datasets/Inferencelab/RomanUrdu-NLP-Sentiment-Corpus
  134k Roman Urdu chat/social messages; a 1,200-row spread sample was
  taken, directed conversational rows train `conversation_chat`,
  every 5th row held out.
- **UltraChat 200k** — Hugging Face H4. Licence: MIT.
  https://huggingface.co/datasets/HuggingFaceH4/ultrachat_200k
  Short first user turns as conversation/question examples.
- **OASST2** — OpenAssistant. Licence: Apache-2.0.
  https://huggingface.co/datasets/OpenAssistant/oasst2
  English/Urdu prompter turns, short rows only.
- **Multi-Persona Urdu Jokes** — nassimjp. Licence: CC-BY-4.0.
  https://huggingface.co/datasets/nassimjp/Multi-Persona-Urdu-Jokes
  Urdu-script user turns as conversation examples; Mini tokenizer now
  reads Urdu script as well as Roman Urdu/English.

## Mini v6.3 additions (conversation + search focus)

- **MASSIVE 1.1 ur-PK (Urdu)** — Amazon Science. Licence: CC-BY-4.0.
  Same dataset as en-US above; the Urdu locale was not used before
  v6.3. Train partition trains (mapped intents, capped); the test
  partition is a separate held-out reported as `urduHeldout` in
  `model/kelik-mini-metrics.json`, never trained on. File:
  `model/external-data/massive-ur-PK.jsonl` (not committed).
- **MASSIVE en-US, wider mapping** — alarm/calendar/IoT/email/
  transport/takeaway/recommendation intents now map to Kelik
  settings/booking/write/search; joke/quirky/music-likeness map to
  `conversation_chat` (previously greeting). Caps raised for the
  weak intents (search, conversation, booking, write).
- **Synthetic v63 gap data** — labelled `category: *-v63` in
  `model/synthetic-examples.jsonl`: feelings/thanks/bye/joke/
  opinion conversation vs knowledge-question search (Roman Urdu,
  English, Urdu script). Synthetic, never presented as real data.
- Reviewed and not used this cycle: BANKING77 (CC-BY-4.0, banking
  domain — would pollute general search routing), ATIS (GPL),
  Roman Urdu sentiment embeddings (CC-BY-NC, no raw text).

## Mini v6.4 additions (understanding curriculum, small to large)

- **Curriculum synthetic data** — labelled `category:
  curriculum-l1..l6-*-v64` in `model/synthetic-examples.jsonl`
  (325 examples, Kelik's own, created where no licence-clear
  corpus covers the gap): L1 greetings/thanks/feelings, L2
  maths in digits and English/Roman Urdu words ("do jama do"),
  L3 abbreviations and known entities ("what is psl",
  "Pakistan super league"), L4 context follow-ups and
  corrections ("that's why i am asking", "nahi psl ka matlab
  Pakistan super league hai"), L5 knowledge/current questions,
  L6 command-vs-question contrast ("open browser" vs "what is
  a browser"). The same curriculum order runs deterministically
  in the web worker and desktop (maths → abbreviation/entity
  with context → correction → ambiguous name → follow-up →
  internet search → model → free fallback), so a small clear
  thing is never swallowed by the previous topic. External
  licence-checked datasets above (MASSIVE en-US/ur-PK, CLINC150,
  HWU64, SNIPS, OASST, RUEmoCorp, Roman Urdu corpora) continue
  to train/held-out exactly as in v6.3; quality is reported on
  the same held-out sets, and a candidate that is not better
  does not ship.
  A second candidate trained with 60 extra add_page examples
  scored worse on the same held-out sets (external 80.24%,
  Urdu 77.29%) and was rejected — the shipped v6.4 weights are
  the better candidate (external 82.11%, Urdu 81.44%); the
  add_page examples stay in the synthetic file for the next
  retrain, and a deterministic page+add guard covers routing
  meanwhile.

## Zain dataset list audit (2026-12-15)

Full table: `model/candidate-datasets-2026-12-15/AUDIT.md`.
Kelik Mini is an intent model, not an LLM, so pretraining corpora
(FineWeb, FineWeb-Edu, RedPajama-1T, Dolma, SlimPajama, The Stack
v2, CodeSearchNet) and code/math SFT sets are future-LLM material
only; none downloaded. Non-commercial sets are not used in Kelik:
Alpaca (CC-BY-NC-4.0), No Robots (CC-BY-NC-4.0), UltraChat
original (CC-BY-NC-4.0; the stingning copy's MIT tag conflicts
with the original licence, so it is not relied on — the MIT
HuggingFaceH4/ultrachat_200k sample above stays). OpenHermes-2.5
carries no clear licence on its card and mixes GPT-4/ShareGPT
sources; not used. LMSYS-Chat-1M is gated under a custom
agreement (commercial training allowed, no redistribution,
deletion on demand); not used. WildChat is ODC-BY-1.0 but real
user chats with PII/toxicity risk; candidate only with heavy
filtering. Eval sets are never trained on: HumanEval (164, MIT),
MBPP test (500, CC-BY-4.0), GSM8K test (1,319, MIT), MATH test,
APPS test — contamination warning applies to any future Kelik
LLM benchmark claim.

- **databricks-dolly-15k** — Databricks. Licence: CC-BY-SA-3.0
  (commercial use allowed, attribution + share-alike on the
  derived data portion).
  https://huggingface.co/datasets/databricks/databricks-dolly-15k
  600 short human-written instruction prompts (no context, no
  responses) sampled across the train split into
  `model/candidate-datasets-2026-12-15/dolly-prompts-candidate.jsonl`
  as `conversation_chat` candidates for the next training round;
  every 5th row to be held out when wired in, same as OASST.
  Candidate only — shipped weights untouched.

## Resource links shared by Zain (2026-12-15)
Local LLM/Ollama dropped for now by Zain decision. Keep for future: Qwen3, Qwen2.5-Coder, Llama 3.2 via Ollama; PyTorch, HF Transformers/Datasets, FastAPI, Pydantic, LiteLLM; CodeSearchNet, The Stack, StarCoderData (licence check); SWE-bench/SWE-smith, Playwright, Tree-sitter, MCP, Docker; SQLite FTS5, Sentence Transformers, FAISS, ChromaDB; Whisper (already used), Piper; HumanEval/IFEval eval only; Colab/Kaggle/HF Jobs free compute.
Next adopted: knowledge/RAG (SQLite FTS first), long-term memory with consent, Kelik own dataset, benchmark gate.

## Mind2Web derived use (2026-12-15, Zain decision)

Zain reversed the earlier do-not-use decision ("karo istamal
mind2web") within the audit guardrails in
`model/browser-agent-dataset-audit-2026-12-15.md`:

- **Attribution:** Mind2Web — OSU NLP Group.
  Dataset card: https://huggingface.co/datasets/osunlp/Mind2Web
  Licence: CC-BY-4.0. "This work is licensed under a Creative Commons Attribution 4.0 International License."
- **Train split only** (1,009 tasks, streamed via the Hugging Face
  datasets-server rows API by `scripts/build-mind2web-derived.py`).
  Test splits are eval-only forever: never trained on and not
  downloaded.
- **Derived labels only:** task instruction + action type
  (CLICK/TYPE/SELECT) + target element name/role patterns, distilled
  into Mini action-choice/intent examples and licence-clean
  few-shot patterns in `model/mind2web-derived-2026-12-15.jsonl`.
  No raw or cleaned HTML and no screenshots in any commercial
  prompt, test set, repo file or redistribution; HTML in the rows
  payload is processed in memory and discarded, never saved.
- **Masking:** personal-looking typed/selected values (names,
  emails, phones, cards, values in personal fields) and personal
  details inside instructions are masked before any use; counts are
  in `model/mind2web-use-report-2026-12-15.md`.
- **Main English signal:** Kelik is an English-primary world
  product; Roman Urdu is a bonus, never a blocker or gate.
  Mind2Web's English derived action-choice patterns are the main
  external signal for English browser commands. Evaluation is
  reported English-first, with Roman Urdu/Urdu numbers labelled
  bonus.
  A Mini candidate trained with this data ships only if it beats
  the without-Mind2Web candidate on the measured gate; otherwise
  the shipped Mini is unchanged (see the use report).
- **Lawyer review still open** before any commercial or Play Store
  release, especially because the upstream card also carries a
  "released solely for research purposes" disclaimer. Nothing here
  is a legal clearance.

## Licence-clean alternatives derived use (2026-12-15)

Audit: `model/browser-agent-dataset-alternatives-2026-12-15.md`.
Derived rows: `model/alternatives-derived-2026-12-15.jsonl`
(`scripts/build-alternatives-derived.py`); eval
`scripts/eval-alternatives-derived.py`. Candidate ships only if
better on held-out; shipped weights untouched until that gate.

- **AgentNet / OpenCUA** — XLANG Lab. Licence: MIT, dataset
  explicitly included ("OpenCUA (including the model, dataset,
  tools, and code) may be used for research, educational, and
  commercial purposes under the MIT License").
  https://github.com/xlang-ai/OpenCUA
  Pinned HF revision d76ee50a63fad81cfdbe576416757d7c2091ed50.
  Browser-website tasks only (11,806 derived instruction/action
  label rows from meta_data; no screenshots or observations saved,
  PII masked in instructions).
- **WebVoyager** — MinorJerry. Licence: Apache-2.0.
  https://github.com/MinorJerry/WebVoyager
  643 own tasks only; bundled GAIA file excluded (no grant).
- **AssistantBench** — Licence: Apache-2.0.
  https://huggingface.co/datasets/AssistantBench/AssistantBench
  Dev-33 few-shot seed only; test set never downloaded or trained.
- Eval-only, never trained: Online-Mind2Web, AssistantBench test,
  OSWorld, WebClick, UI-Vision.
