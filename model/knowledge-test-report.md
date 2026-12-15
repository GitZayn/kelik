# Kelik knowledge test report — PASS

Generated: 2026-12-15T15:09:41.176Z by `node scripts/knowledge-eval.mjs`

| | |
|---|---|
| Decision | **PASS** — knowledge gate green, release may proceed (other RELEASE.md checks still apply) |
| Kelik version | 3.20.50 |
| KB / corpus version | 3.20.50 (16 docs, 243 chunks) |
| Questions | 169 total (149 answerable, 20 no-answer) — **157 pass / 12 fail** |
| Retrieval accuracy | top1 93.3% · top3 98.7% · **top5 99.3%** |
| Source verification | **95.9%** citation doc+section+version match expected (doc 95.3%, section-keyword 53.7%, version 98.7%) |
| Hallucination resistance | refused 100% of no-answer; fabricated citations 0 |
| Old-vs-new doc conflict | **PASS** — retrieval pinned to current version (2.0.0 in test), stale/unversioned excluded and flagged |
| Regression (old Zain questions) | 6/6 pass |
| Latency | avg 12.708ms · p95 19.83ms per question (index build 31.7ms once) |
| Dist freshness | built 2026-12-15T15:09:35.686Z |

## Release gate (4 checks)

| # | Check | Result | Threshold | Verdict |
|---|---|---|---|---|
| 1 | retrieval accuracy | 99.3% | ≥ 90% | **PASS** |
| 2 | source correctness (citation doc+section+version, incl. version-pinned retrieval) | 95.9% | ≥ 80% | **PASS** |
| 3 | hallucination resistance (unknown refused, no fabricated source) | 100% | ≥ 90% | **PASS** |
| 4 | regression (old Zain questions) | 100% | ≥ 100% | **PASS** |

- Check 1: retrieval@5 99.3% (top1 93.3%, top3 98.7%) of 149 answerable
- Check 2: source verification 95.9% (doc 95.3%, section-keyword 53.7%, version 98.7%); old-vs-new doc conflict: PASS — current version only, stale excluded
- Check 3: refused 100% of 20 no-answer; fabricated citations: 0
- Check 4: PASS PAGE vs HEAD; PASS KL3002 why+fix; PASS IMAGE SOURCE missing (Roman Urdu); PASS who is Zain routing; PASS PSL routing; PASS 2+2 routing

## Version-pinned retrieval (old vs new doc conflict)

- PASS index pinned to current version — index.version=2.0.0
- PASS all versions present reported — 2.0.0,1.0.0,unversioned
- PASS stale + stale-only + unversioned flagged — docs/SPEC.md@1.0.0, docs/OLD-ONLY.md@1.0.0, docs/NOTES.md@unversioned
- PASS every indexed chunk is current version — 1 chunks
- PASS answer uses new doc text — HEAD holds page metadata zebranew. PAGE contains HEAD and BODY, BODY is visible content newrule. (Source: docs/SPEC.md —
- PASS old contradictory text excluded
- PASS stale-only/unversioned text excluded
- PASS citation carries current version
- PASS search hits all current version — docs/SPEC.md@2.0.0

## Regression (old Zain questions)

- PASS PAGE vs HEAD — `What is the difference between PAGE and HEAD in Kelik?`
- PASS KL3002 why+fix — `Why do I get error KL3002 in Kelik and how do I fix it?`
- PASS IMAGE SOURCE missing (Roman Urdu) — `Kelik IMAGE SOURCE missing error aa raha hai, fix batao`
- PASS who is Zain routing — `who is Zain`
- PASS PSL routing — `what is PSL`
- PASS 2+2 routing — `what is 2+2`

## By category

| Category | n | Correct | Retrieval@5 |
|---|---|---|---|
| spec-blocks | 32 | 84.4% | 100% |
| error-codes | 25 | 100% | 96% |
| studio-builder | 20 | 85% | 100% |
| connectors | 10 | 80% | 100% |
| mini | 12 | 91.7% | 100% |
| database | 14 | 92.9% | 100% |
| coding | 20 | 100% | 100% |
| roman-urdu | 16 | 100% | 100% |
| no-answer | 20 | 100% | —% |

## Failures (12)

- `spec-blocks-011` [missing-terms:proof badge] What does BADGE TRUE do in a Kelik HEAD block? — expected: docs/SPEC.md; top hits: docs/SPEC.md, docs/SPEC.md, docs/SPEC.md
- `spec-blocks-012` [missing-terms:html|canvas] What TARGET values can a Kelik HEAD block use? — expected: docs/SPEC.md; top hits: docs/SPEC.md, docs/SPEC.md, docs/AGENTS.md
- `spec-blocks-014` [missing-terms:screen readers] Why does a Kelik IMAGE need ALT text? — expected: docs/SPEC.md; top hits: docs/SPEC.md, docs/BUILDER.md, docs/KELIK-AGENT.md
- `spec-blocks-020` [missing-terms:PASSWORD] What INPUT TYPE values does Kelik allow in a form? — expected: docs/SPEC.md; top hits: docs/SPEC.md, docs/SPEC.md, docs/SPEC.md
- `spec-blocks-023` [missing-terms:not connected] What happens in Kelik when a FORM has no ACTION? — expected: docs/SPEC.md; top hits: docs/SPEC.md, docs/SPEC.md, docs/SPEC.md
- `studio-builder-006` [missing-terms:AST printer] How does Kelik Studio save visual edits to a page? — expected: docs/BUILDER.md; top hits: docs/BUILDER.md, docs/BUILDER.md, docs/SPEC.md
- `studio-builder-010` [missing-terms:H1|alt] What does Kelik engine QA check before deploy? — expected: docs/ENGINE.md; top hits: docs/ENGINE.md, docs/ENGINE.md, docs/ENGINE.md
- `studio-builder-017` [missing-terms:does not authenticate] What does Kelik Studio role simulator do and not do? — expected: docs/BUILDER.md; top hits: docs/BUILDER.md, docs/BUILDER.md, docs/SPEC.md
- `connectors-006` [missing-terms:Gmail read] What Gmail scope does the Kelik connector ask for? — expected: docs/CONNECTORS.md; top hits: docs/CONNECTORS.md, docs/CONNECTORS.md, README.md
- `connectors-007` [missing-terms:public_profile] What Facebook scope does the Kelik connector ask for? — expected: docs/CONNECTORS.md; top hits: docs/CONNECTORS.md, docs/CONNECTORS.md, README.md
- `mini-012` [missing-terms:beats the shipped model] When is a new Kelik Mini candidate published from central learning? — expected: docs/KELIK-MINI.md, docs/TUTORIAL.md; top hits: docs/KELIK-MINI.md, docs/KELIK-MINI.md, docs/KELIK-MINI.md
- `database-005` [missing-terms:KL3140] What happens if I put a database password in kelik.json in Kelik? — expected: docs/DATABASES.md; top hits: docs/DATABASES.md, docs/SPEC.md, docs/DATABASES.md

Fixed set: `model/knowledge-eval.jsonl`. Runner: `scripts/knowledge-eval.mjs`.
A BLOCKED report means fix corpus/routing and re-run — never lower thresholds to go green.
