# Kelik compared search (Exa / Tavily / Brave / Serper)

All four run **server-side** in the Kelik site search function
(`zarvik/site-v2/keep/api/search.js`, deployed copy in `dist/api/search.js`).
Users connect nothing — no MCP, no key in the app.

## Server env keys (Vercel project env only)

- `EXA_API_KEY`
- `TAVILY_API_KEY`
- `BRAVE_API_KEY` (Brave Search API subscription token)
- `SERPER_API_KEY`

Any subset works: a provider with no key is skipped
(`not-configured` in the response). No keys at all = the free
sources (Google News/Brave web/Bing News/GDELT) answer as before.

## Decision rule

Configured providers run in parallel. Answers are clustered
(same URL, or title/snippet saying the same thing). The decision
is the cluster with the **highest agreement percentage**
(providers agreeing ÷ providers that answered × 100); ties break
on source quality (.gov/.edu > Wikipedia/Reuters/BBC > general >
social), then snippet depth.

`GET /api/search?q=...` returns `providers` (status per provider,
never key material), `decision` (`agreement`, `providersAgreed`,
`title`, `snippet`, `url`, `source`, `supporting`, `alternatives`)
or `decision: null` on free fallback, plus merged `items`
(decision first).

The Kelik client (`src/agent/web-answer.ts`, `compareSearch`)
uses the decision and shows e.g. "75% agreement: exa, tavily, brave".
