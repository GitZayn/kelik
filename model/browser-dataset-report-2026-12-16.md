# Browser dataset validate + train — 2026-12-16

Source: `deepseek_jsonl_20261216_9feedf.txt` — **20 tasks / 40 commands (EN + Roman Urdu), not 5,000.**

## Validation
- Parse/schema errors: 0 
- Duplicate ids: 0
- Websites: {'YouTube': 4, 'Facebook': 4, 'Gmail': 3, 'Google': 4, 'Amazon': 3, 'Wikipedia': 1, 'BBC': 1}
- Step actions: {'open': 20, 'click': 52, 'type': 24, 'scroll': 1, 'press': 11}; total steps 108
- Every row has EN command, Roman-Urdu command, https URL, steps starting with open, and a verify line.
- Approval-needed tasks with no approval step in source: 7 ['task_00002', 'task_00004', 'task_00005', 'task_00006', 'task_00008', 'task_00009', 'task_00017']. Converted rows insert an `ask-approval` step before the final outward/account-changing action.
- Quality limits: no login/secure-card, cookie, captcha, ad-skip, own-tab, visible-mouse, per-step verification, or failure/alternate-route steps. Task 9 says compose but sends, invents the email body, and uses “Ali” instead of an email address. Some verify lines are unreliable (like-button colour/count, bell icon, “Liked”). Order id in task 18 is treated as synthetic sample data, never a real order.

## Training (candidate only, not shipped)
Transparent Naive Bayes prior predicting website, task type, and approval need from the command. Kelik Mini weights were not changed: 20 tasks are far too few to retrain/ship Mini.

Grouped leave-one-task-out CV (both languages held out together, n=40 texts):

| label | majority baseline | trained LOO |
|---|---:|---:|
| website | 20.0% | 57.5% (23/40) |
| task_type | 35.0% | 32.5% (13/40) |
| needs_approval | 65.0% | 55.0% (22/40) |

Honest read: only website prediction improved (site name is usually in the command); task-type and approval prediction are worse than the majority baseline. 20 tasks do not train this usefully. This is a seed set, not proof Kelik can do these tasks live. Real gain needs thousands of varied examples plus live task tests on Zain's PC.

Files: browser-tasks-2026-12-16.train.jsonl (16 tasks), .test.jsonl (4 tasks), browser-task-priors-2026-12-16.json.
Source SHA-256: fee2ef271bc9adda64604ba42237f4888b7b2b547e6f45139dfa9a82b2c611c3
