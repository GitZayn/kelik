# Dataset permission requests — SENT 2026-12-15

**Status: all 7 emails SENT 2026-12-15 (Zain approved final drafts and each
approval card; verified in Gmail Sent, 7 messages). Two bounced same evening:
shuyanzh@cs.cmu.edu (WebArena) and cc shunyuy@princeton.edu (WebShop).
Resent 2026-12-15 23:25 PKT with Zain approval to shuyan.zhou@duke.edu
(WebArena, no cc) and shunyuyao.cs@gmail.com (WebShop, greeting adjusted),
verified in Sent, no new bounce at check ~23:26 PKT. Nothing downloaded,
nothing used.** Until written permission arrives, every dataset below stays
BLOCKED for Kelik (see `browser-agent-dataset-audit-2026-12-15.md`).

Common facts used in every draft: Kelik is a website-generation and browser-agent
product by Zee Developers, free for users, source-available, free, no paid plan, no revenue yet. Requested use is narrow: derived labels only
(instruction + action/target patterns) to train a small intent model, plus
internal evaluation and a small number of few-shot prompt examples. No raw
HTML/screenshots/product data in the product, no redistribution, attribution
given, personal values masked. Each draft asks for permission terms.

Sender to fill in before sending: Zain, Zee Developers — info@zee-developers.co.uk

---

## 1. WebLINX — McGill NLP / Mila

**Contact route (primary source):** paper correspondence —
"Correspondence to: xing.han.lu@mail.mcgill.ca … Correspondence to: siva.reddy@mila.quebec"
(https://arxiv.org/html/2402.05930). Repo route: "please feel free to open an issue
or a pull request" (https://github.com/mcgill-nlp/weblinx/blob/HEAD/README.md).
**Send to:** xing.han.lu@mail.mcgill.ca, cc siva.reddy@mila.quebec
**Licence problem:** dataset is CC BY-NC-SA 4.0 — NonCommercial blocks a business
product for training, few-shot and commercial evaluation.

**Subject:** Permission request: use of WebLINX (derived labels only) — Kelik by Zee Developers

Dear Xing Han Lu and Prof. Reddy,

I am Zain, an independent developer from Pakistan. I build Kelik, a
free website-generation and browser-agent tool — it has no paid plan and
earns no revenue yet. I am still writing to ask permission first, because
WebLINX's CC BY-NC-SA licence does not cover this use on its own.

How Kelik works, so the use is clear: a user speaks or types a command
like "click subscribe" or "fill this form". Kelik reads the page structure
(buttons, links, text boxes with their names), its small intent model works
out the action, the target and the place, a visible cursor moves and clicks
or types, and Kelik then checks the page actually changed. Passwords, OTPs
and card details are always typed by the user, never by Kelik. Your data
would only teach that small model better action patterns — which element a
person meant, and in what order steps usually happen. It would not be shown
to users, sold, or redistributed.

What we would like to use, if you agree: derived labels only (the instruction
and action/target patterns) from the train portion, to train a small intent
model; internal evaluation; and a small number of few-shot examples in our
agent prompt. We would not redistribute the dataset, would not ship raw DOM or
screenshots in the product, would mask personal-looking values, and would give
full attribution with a link to the dataset and paper.

Could you permit this scope, ideally without a fee given the project is
free and earns nothing yet — and if a fee is required, please keep it
modest and tell me the terms? If a narrower scope is possible (for example evaluation only), we
would gladly accept that instead. If permission is not possible, we fully
understand and will not use WebLINX.

Thank you for your time,
Zain — Zee Developers (info@zee-developers.co.uk)

---

## 2. Multimodal-Mind2Web / SeeAct — OSU NLP Group

**Contact route (primary source):** dataset card — "Point of Contact:
[Boyuan Zheng](mailto:zheng.2372@osu.edu)"
(https://huggingface.co/datasets/osunlp/Multimodal-Mind2Web/raw/main/README.md);
repo — "Questions or issues? File an issue or contact Boyuan Zheng
(zheng.2372@osu.edu), Boyu Gou (gou.43@osu.edu), Huan Sun (sun.397@osu.edu),
Yu Su (su.809@osu.edu), The Ohio State University"
(https://github.com/osu-nlp-group/seeact/blob/HEAD/README.md).
**Send to:** zheng.2372@osu.edu, cc sun.397@osu.edu, su.809@osu.edu
**Licence problem:** OpenRAIL-D downstream obligations unclear for a
source-available business product; screenshots are third-party website content.

**Subject:** Permission request: use of Multimodal-Mind2Web derived labels — Kelik by Zee Developers

Dear Boyuan Zheng and OSU NLP Group,

I am Zain, an independent developer from Pakistan. I build Kelik, a free
website-generation and browser-agent tool with no paid plan and no revenue
yet. I am asking first so the use is properly permitted.

We already use Mind2Web's train split under its CC BY licence, derived labels
only, with attribution. For Multimodal-Mind2Web we are unsure how the
OpenRAIL-D obligations apply to a source-available commercial product, and the
screenshots contain third-party website content, so we have not used it and
are asking first.

How Kelik works, so the use is clear: a user speaks or types a command
like "click subscribe" or "fill this form". Kelik reads the page structure
(buttons, links, text boxes with their names), its small intent model works
out the action, the target and the place, a visible cursor moves and clicks
or types, and Kelik then checks the page actually changed. Passwords, OTPs
and card details are always typed by the user, never by Kelik. Your data
would only teach that small model better action patterns — which element a
person meant, and in what order steps usually happen. It would not be shown
to users, sold, or redistributed.

Requested scope, if you agree: derived labels only (instruction + action/target
patterns), to train a small intent model and for internal evaluation. No raw
HTML or screenshots in the product or prompt, no redistribution, personal
values masked, full attribution. Could you confirm whether this is permitted,
and on what terms? Ideally without a fee, as the project is free and
earns nothing yet; if a fee is required, please keep it modest. A narrower scope (evaluation only) is also welcome.
If not permitted, we will continue without it.

Thank you,
Zain — Zee Developers (info@zee-developers.co.uk)

---

## 3. ScreenSpot / SeeClick — Nanjing University + Shanghai AI Laboratory

**Contact route (primary source):** paper — "Correspondence to: Zhiyong Wu,
Jianbing Zhang" with emails "{chengkz,chuyg,li_yantao}@smail.nju.edu.cn …
zjb@nju.edu.cn wuzhiyong@pjlab.org.cn" (https://ar5iv.labs.arxiv.org/html/2401.10935).
Repo: https://github.com/njucckevin/SeeClick (named in the paper: "The model,
data and code are available at https://github.com/njucckevin/SeeClick").
**Send to:** wuzhiyong@pjlab.org.cn, cc zjb@nju.edu.cn
**Licence problem:** code is Apache-2.0 but no data licence grant found for
ScreenSpot itself; repo punts datasets to "their original licenses".

**Subject:** Permission request: ScreenSpot data licence for evaluation — Kelik by Zee Developers

Dear Dr Wu and Prof. Zhang,

I am Zain, an independent developer from Pakistan. I build Kelik, a free
website-generation and browser-agent tool with no paid plan and no revenue
yet. I am asking first so the use is properly permitted.

How Kelik works, so the use is clear: a user speaks or types a command
like "click subscribe" or "fill this form". Kelik reads the page structure
(buttons, links, text boxes with their names), its small intent model works
out the action, the target and the place, a visible cursor moves and clicks
or types, and Kelik then checks the page actually changed. Passwords, OTPs
and card details are always typed by the user, never by Kelik. Your data
would only teach that small model better action patterns — which element a
person meant, and in what order steps usually happen. It would not be shown
to users, sold, or redistributed.

We could not find a licence grant for the ScreenSpot data itself (the SeeClick
code licence does not appear to cover the dataset), so we have not used it.
We would like permission to use ScreenSpot for internal evaluation of our
browser agent's click grounding, and — only if you allow — derived labels
(instruction + target element type) to train a small intent model. No
redistribution, no screenshots shipped in the product, full attribution.

Could you tell us the data licence, or permit this scope — ideally
without a fee, as the project is free and earns nothing yet? If evaluation-only is the limit, we accept that. If no permission is
possible, we will not use ScreenSpot.

Thank you,
Zain — Zee Developers (info@zee-developers.co.uk)

---

## 4. OS-Atlas data — OS-Copilot (Shanghai AI Lab et al.)

**Contact route (primary source):** paper author email — "Zhiyong Wu …
Email: wuzhiyong@pjlab.org.cn" (https://arxiv.org/html/2410.23218); repo
https://github.com/OS-Copilot/OS-Atlas and data card
https://huggingface.co/datasets/OS-Copilot/OS-Atlas-data (linked from the repo
README). No dedicated contact email in the repo README was found — GitHub
issues on the repo are the fallback route.
**Send to:** wuzhiyong@pjlab.org.cn (and/or open a repo issue asking for the
licensing contact)
**Licence problem:** card metadata declares apache-2.0, but the corpus is a
composite of upstream sources (AMEX, RICO, SeeClick-web, FineWeb crawls, etc.)
whose owners made no such grant — scope unclear.

**Subject:** Permission/clarification request: OS-Atlas data use — Kelik by Zee Developers

Dear Dr Wu and OS-Atlas team,

I am Zain, an independent developer from Pakistan. I build Kelik, a free
website-generation and browser-agent tool with no paid plan and no revenue
yet. I am asking first so the use is properly permitted.

How Kelik works, so the use is clear: a user speaks or types a command
like "click subscribe" or "fill this form". Kelik reads the page structure
(buttons, links, text boxes with their names), its small intent model works
out the action, the target and the place, a visible cursor moves and clicks
or types, and Kelik then checks the page actually changed. Passwords, OTPs
and card details are always typed by the user, never by Kelik. Your data
would only teach that small model better action patterns — which element a
person meant, and in what order steps usually happen. It would not be shown
to users, sold, or redistributed.

The OS-Atlas-data card declares Apache-2.0, but the corpus combines upstream
sources whose own terms we could not verify, so we have not used it. We would
like written clarification or permission for a narrow scope: derived labels
only (instruction + target patterns) to train a small intent model, plus
internal evaluation. No redistribution, no screenshots shipped in the
product, full attribution.

Can you confirm which subsets, if any, are cleared for commercial use, and on
what terms or fee? If only some subsets are cleared, we will use only those.
If none are, we will not use OS-Atlas data.

Thank you,
Zain — Zee Developers (info@zee-developers.co.uk)

---

## 5. ShowUI data (ShowUI-web / ShowUI-desktop) — Show Lab, NUS + Microsoft

**Contact route (primary source):** first author's homepage — "Email:
kevin.qh.lin AT gmail.com" and ShowUI listed among his papers
(https://raw.githubusercontent.com/QinghongLin/QinghongLin.github.io/main/index.html);
repo https://github.com/showlab/ShowUI ("The model, code and data will be
open-sourced at https://github.com/showlab/ShowUI" — NeurIPS page). No licence
field exists in the official dataset cards' metadata (checked 2026-12-15), and
no dedicated licensing contact was found — repo issues are the fallback.
Note: an email for Henry Hengyuan Zhao appears in a different showlab repo
(WorldGUI), not in ShowUI itself, so it is not used as the primary route here.
**Send to:** kevin.qh.lin@gmail.com (and/or open a repo issue)
**Licence problem:** no data licence specified at all; code Apache-2.0 does
not cover data. Microsoft co-authorship may also affect who can grant rights —
the draft asks who the right contact is.

**Subject:** Permission request: ShowUI dataset licence — Kelik by Zee Developers

Dear Kevin,

I am Zain, an independent developer from Pakistan. I build Kelik, a free
website-generation and browser-agent tool with no paid plan and no revenue
yet. I am asking first so the use is properly permitted.

How Kelik works, so the use is clear: a user speaks or types a command
like "click subscribe" or "fill this form". Kelik reads the page structure
(buttons, links, text boxes with their names), its small intent model works
out the action, the target and the place, a visible cursor moves and clicks
or types, and Kelik then checks the page actually changed. Passwords, OTPs
and card details are always typed by the user, never by Kelik. Your data
would only teach that small model better action patterns — which element a
person meant, and in what order steps usually happen. It would not be shown
to users, sold, or redistributed.

We could not find a licence for the ShowUI-web / ShowUI-desktop datasets (the
cards specify none, and the code licence does not appear to cover the data),
so we have not used them. We would like permission for a narrow scope:
derived labels only (instruction + target patterns) to train a small intent
model, plus internal evaluation. No redistribution, no screenshots shipped
in the product, full attribution.

Could you tell us the data licence or permit this scope, ideally without
a fee as the project earns nothing yet — and if
Microsoft or NUS licensing is the right route, please point us to the correct
contact. If permission is not possible, we will not use ShowUI data.

Thank you,
Zain — Zee Developers (info@zee-developers.co.uk)

---

## 6. WebShop — Princeton NLP

**Contact route (primary source):** paper — "Department of Computer Science,
Princeton University {shunyuy, howardchen, jy1682, karthikn}@princeton.edu"
(https://papers.neurips.cc/paper_files/paper/2022/file/82ad13ec01f9fe44c01cb91814fd7b8c-Paper-Conference.pdf);
repo https://github.com/princeton-nlp/WebShop, whose README licence badge
points to Princeton's copyright policy (https://copyright.princeton.edu/policy).
**Send to:** karthikn@princeton.edu, cc shunyuy@princeton.edu
**Licence problem:** code licence does not clear the 1.18M real-product
catalogue (third-party content, no separate data grant).

**Subject:** Permission request: WebShop environment/catalogue evaluation — Kelik by Zee Developers

Dear Prof. Narasimhan and WebShop team,

I am Zain, an independent developer from Pakistan. I build Kelik, a free
website-generation and browser-agent tool with no paid plan and no revenue
yet. I am asking first so the use is properly permitted.

How Kelik works, so the use is clear: a user speaks or types a command
like "click subscribe" or "fill this form". Kelik reads the page structure
(buttons, links, text boxes with their names), its small intent model works
out the action, the target and the place, a visible cursor moves and clicks
or types, and Kelik then checks the page actually changed. Passwords, OTPs
and card details are always typed by the user, never by Kelik. Your data
would only teach that small model better action patterns — which element a
person meant, and in what order steps usually happen. It would not be shown
to users, sold, or redistributed.

We would like to use WebShop as an internal evaluation environment for our
browser agent (reaching the correct product; purchases always require user
confirmation in Kelik). The code licence does not seem to cover the product
catalogue data, so we have not used it and are asking first. Scope: internal
evaluation only, no redistribution of catalogue data, no training on product
content, full attribution. If derived instruction labels could also be used
to train a small intent model, we would welcome that, but evaluation alone
is enough.

Could you confirm permission and any terms, ideally without a fee as the
project earns nothing yet, or direct us to Princeton's
licensing office if that is the right route? If not permitted, we will not
use WebShop.

Thank you,
Zain — Zee Developers (info@zee-developers.co.uk)

---

## 7. WebArena — Carnegie Mellon University (web-arena-x)

**Contact route (primary source):** paper — "Carnegie Mellon University
{shuyanzh, fangzhex, gneubig}@cs.cmu.edu"
(https://arxiv.org/html/2307.13854); repo https://github.com/web-arena-x/webarena.
**Send to:** shuyanzh@cs.cmu.edu, cc gneubig@cs.cmu.edu
**Licence problem:** code is Apache-2.0 but self-hosted site content has no
separate data grant found.

**Subject:** Permission request: WebArena site content for evaluation — Kelik by Zee Developers

Dear Shuyan Zhou and Prof. Neubig,

I am Zain, an independent developer from Pakistan. I build Kelik, a free
website-generation and browser-agent tool with no paid plan and no revenue
yet. I am asking first so the use is properly permitted.

How Kelik works, so the use is clear: a user speaks or types a command
like "click subscribe" or "fill this form". Kelik reads the page structure
(buttons, links, text boxes with their names), its small intent model works
out the action, the target and the place, a visible cursor moves and clicks
or types, and Kelik then checks the page actually changed. Passwords, OTPs
and card details are always typed by the user, never by Kelik. Your data
would only teach that small model better action patterns — which element a
person meant, and in what order steps usually happen. It would not be shown
to users, sold, or redistributed.

We would like to run WebArena as an internal evaluation environment for our
browser agent. The code is Apache-2.0, but we could not find a grant covering
the self-hosted site content and task data, so we have not used it and are
asking first. Scope: internal evaluation only, self-hosted by us, no
redistribution of site content or tasks, no training on benchmark tasks
(we keep our own held-out tasks for that), full attribution.

Could you confirm permission and any terms, ideally without a fee as the
project earns nothing yet, or point us to CMU's
licensing route? If not permitted, we will not use WebArena.

Thank you,
Zain — Zee Developers (info@zee-developers.co.uk)

---

## Contact summary (checked 2026-12-15)

| Dataset | Email found (primary source) | Fallback |
|---|---|---|
| WebLINX | xing.han.lu@mail.mcgill.ca, siva.reddy@mila.quebec | GitHub issue |
| Multimodal-Mind2Web | zheng.2372@osu.edu (+ gou.43, sun.397, su.809 @osu.edu) | GitHub issue |
| ScreenSpot | wuzhiyong@pjlab.org.cn, zjb@nju.edu.cn | GitHub issue (njucckevin/SeeClick) |
| OS-Atlas | wuzhiyong@pjlab.org.cn (paper author) | GitHub issue; no repo contact email found |
| ShowUI | kevin.qh.lin@gmail.com (first author homepage) | GitHub issue; no licensing contact found |
| WebShop | karthikn@princeton.edu, shunyuy@princeton.edu | GitHub issue; Princeton copyright policy |
| WebArena | shuyanzh@cs.cmu.edu, gneubig@cs.cmu.edu | GitHub issue |

Missing/uncertain, honestly: no dedicated licensing contact for OS-Atlas or
ShowUI; ShowUI rights may sit with NUS/Microsoft, WebShop/WebArena rights may
sit with Princeton/CMU licensing offices — drafts ask for the right route.
No email was verified as currently monitored; paper emails can go stale.
