# Thursday training report — 2026-12-15

Mode: DRY-RUN (fixture, simulated delete/purge, nothing published)

## Counts
- Exported pending chats: 67
- Train-eligible examples: 61 (corrections: 4)
- duplicate_or_conflict_dropped: 1
- ineligible_action_ask: 1
- ineligible_action_none: 1
- rejected_consent_false_BACKEND_BUG: 1
- rejected_sealed_flag: 1
- rejected_unmasked_suspect: 1
- Eligible by intent: keyboard_type=4, mouse_control=17, open_app=6, open_website=17, play_music=7, search_web=10

## Training sources (locked scope)
- own_templates_rows: 14787
- own_synthetic_examples: 2514
- own_roman_urdu_train: 767
- consented_masked_chats_train_split: 50
- external_datasets: NONE (locked scope; Mind2Web not used, WebLINX/Multimodal/ScreenSpot/OS-Atlas/ShowUI/WebShop/WebArena/VisualWebArena blocked)

## Candidate vs current Mini
Gate primary: `synthetic_test` · Ship: **True** · candidate beats current on synthetic_test, no regression

| set | current | candidate |
|---|---|---|
| held-out chats (this week) | 100.0% (11/11, 95% CI 74.1%–100.0%) | 100.0% (11/11, 95% CI 74.1%–100.0%) |
| synthetic test (browser-intent .test) | 66.4% (93/140, 95% CI 58.3%–73.7%) | 91.4% (128/140, 95% CI 85.6%–95.0%) |
| dev-seen (debugging only — NOT a test) | 57.1% (8/14, 95% CI 32.6%–78.6%) | 85.7% (12/14, 95% CI 60.1%–96.0%) |

Candidate internal split accuracy: 0.9961

## Publish
- dry-run: would publish, did not

## Raw chat deletion
- {"simulated": true, "deleted": 67, "exported": 67, "verified": true}

## TTL purge (14 days, every run)
- {"simulated": true, "older_than_days": 14, "purged": 0}

## Failures
- none

## Prompt/tool improvement proposals (Zain approval only — nothing auto-applied; online brain does not self-train)
- 1 chats had action `ask` with no Mini intent — prompt/tool handling proposal for Zain, not training data.
- 1 chats had action `none` with no Mini intent — prompt/tool handling proposal for Zain, not training data.
- 1 chats arrived with consent=false — backend consent gate needs fixing.
- 1 chats rejected as unmasked — check client-side masking before upload.

Sealed test: not read, not used. Dev-seen labelled dev-seen, never called a test.
