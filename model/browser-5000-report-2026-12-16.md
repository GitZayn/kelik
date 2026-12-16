# Browser generator 5,000 — validate + train — 2026-12-16

Generator: `deepseek_python_20261216_66d4a2.py` run with `--count 5000 --seed 42`.
Raw candidate pool 7,803 tasks, 7,794 unique after generator dedupe, 5,000 selected.
Output: **5,000 tasks / 10,000 commands (EN + Roman Urdu)**.

## Validation
- Parse/schema errors: 1 ['task_00904: open target != url']
- Duplicate ids: 0; duplicate exact EN+UR command pairs: 0
- Websites (18): {'YouTube': 1026, 'Gmail': 703, 'Amazon': 677, 'Wikipedia': 554, 'Facebook': 464, 'Google': 381, 'The Guardian': 107, 'Washington Post': 104, 'ARY News': 103, 'The Independent': 101, 'Al Jazeera': 100, 'Geo News': 99, 'Reuters': 99, 'Dawn': 98, 'BBC': 98, 'CNN': 98, 'The Times': 97, 'NYT': 91}
- Task types (33): {'search': 1559, 'comment': 697, 'email-send': 397, 'share': 326, 'view': 249, 'message': 203, 'weather': 193, 'read': 148, 'article-from-date': 129, 'open-section': 108, 'images': 93, 'like': 88, 'watch-later': 76, 'add-to-cart': 73, 'add-to-wishlist': 73, 'email-schedule': 62, 'download': 54, 'find-in-page': 48, 'create': 43, 'citation': 42, 'track-order': 42, 'post': 40, 'star-email': 40, 'subscribe': 37, 'directions': 35, 'email-reply': 35, 'delete-email': 33, 'translate': 28, 'news-search': 27, 'join': 11, 'calculate': 9, 'change-profile': 1, 'open-random': 1}
- Step actions: {'open': 5000, 'click': 13252, 'type': 6828, 'press': 3566, 'scroll': 695}; total steps 29341; steps/task min 1, max 10, mean 5.87
- Every row has EN + Roman-Urdu command, https URL, first step `open`, typed values where required, and a verify line. The 1 inconsistency: `task_00904` (random Wikipedia) has url `https://en.wikipedia.org/wiki/Special:Random` but its steps open `https://www.wikipedia.org` and click the Random article link — the step flow is fine, the url field disagrees with it.
- Approval-needed tasks (outward/destructive/account-changing): 1963 (39.3%). **None has an approval step in the source**; converted train/test rows insert `ask-approval` before the final action.
- Quality flags: {'approval-step-missing-in-source': 1963, 'recipient-name-not-email-address': 459, 'email-body-invented-by-generator': 361, 'compose-command-but-sends': 299, 'non-root-open-url': 134, 'attachment-filename-invented': 98, 'synthetic-order-id': 42, 'placeholder-newsletter-email': 9, 'special-page-url-field': 1}
- Combinatorial templates: 1008 normalized EN command templates (quoted text/numbers masked) and 365 step-pattern signatures for 5,000 rows. Largest template: 322 rows (`Comment 'X' on the YouTube video 'X'`).

## Honest quality limits
- This is template-generated synthetic data, not recorded real browsing. Entities (topics, names, cities, products) are swapped into fixed flows.
- No login/secure-card, cookie-consent, captcha, ad-skip, own-tab, visible-mouse, screen-read, per-step verification, or failure/alternate-route steps anywhere.
- Gmail flows invent the email body, use a person's name instead of an email address in the To field, invent attachment filenames, and "compose" commands still click Send. Newsletter rows type `user@example.com`. Amazon order ids are synthetic sample data, never real orders.
- Some flows assume elements/pages that may not exist as labelled (news-site weather menus, news comments, Facebook Messenger search, date-only article search, paywalled sections). Verify lines assert an outcome; they are not evidence the flow works live.
- Roman-Urdu commands are template translations; quoted content stays English.

## Training (candidate only, not shipped)
Transparent Naive Bayes prior predicting website, task type and approval need
from the command. Kelik Mini weights were not changed and nothing was wired
into the product or pushed.

### Before: 20-task seed set (grouped leave-one-task-out, n=40 texts)
| label | majority baseline | trained |
|---|---:|---:|
| website | 20.0% | 57.5% |
| task_type | 35.0% | 32.5% |
| needs_approval | 65.0% | 55.0% |

### After: stratified random split (train 4502 tasks, test 498 tasks / 996 texts)
Templates leak across this split, so these numbers are inflated.

| label | majority baseline | trained (both) | EN | Roman Urdu |
|---|---:|---:|---:|---:|
| website | 20.9% | 99.8% (994/996) | 99.8% | 99.8% |
| task_type | 31.1% | 99.4% (990/996) | 99.8% | 99.0% |
| needs_approval | 60.6% | 99.7% (993/996) | 100.0% | 99.4% |

### After, honest check: template-grouped split (train 4237 tasks, test 763 tasks / 1526 texts, 39 of 365 step-pattern signatures held out whole)

| label | majority baseline | trained (both) | EN | Roman Urdu |
|---|---:|---:|---:|---:|
| website | 19.1% | 74.8% (1142/1526) | 74.2% | 75.5% |
| task_type | 18.9% | 80.9% (1235/1526) | 78.6% | 83.2% |
| needs_approval | 41.8% | 85.8% (1310/1526) | 86.2% | 85.5% |

## Faraq (difference)
- Data: 20 tasks / 40 commands -> 5,000 tasks / 10,000 commands, 18 websites, 33 task types.
- On held-out templates the candidate beats the majority baseline on all three labels (see grouped table); on the 20-task seed, task-type and approval prediction were worse than baseline.
- Random-split scores near 100% are template memorisation, not proof of live browser skill. Grouped scores are the honest read, and even they only measure command classification inside this synthetic distribution — not whether Kelik can perform the tasks on real websites. Zain-PC live task proof is still required.
- Candidate model is saved but **not shipped/wired**; shipping needs a product decision plus live tests.

Files: browser-tasks-5000-2026-12-16.raw.jsonl, .train.jsonl (4502), .test.jsonl (498), browser-task-priors-5000-2026-12-16.json, validate-train-browser-5000-2026-12-16.py.
Generator SHA-256: 59f6eac8643ee5c117c30ec593f19a39231f6fa6711fcdfcd6fbae022614dcdd
Raw SHA-256: c324dee399aa81570cbc2f72b16f5b37eeec8b693e736e6d356ca58614a591fc
