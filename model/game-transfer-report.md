# Game training → transferable skills (2026-12-17)

Zain's order: training should keep going; skills should transfer
to other work. This file records what Words of Wonders training
actually taught Kelik, what was tested outside the game, and the
honest limits. Datasets: `game-words-rows.jsonl` (own simulated
levels, licence-clean), `game-words-report.json`.

## Skills extracted

1. **OCR / letter reading** — `DETECT_SCRIPT` in
   `desktop/game-words.cjs` finds single-letter elements, groups
   them by shared size and ring shape (similar distance from
   centroid), and returns letter positions with a confidence.
   Lesson learned in fixture proof: filled crossword cells are
   also single letters; size + ring scoring is what separates the
   wheel from the grid. Transfers to: reading letter/number tiles,
   keypads, OTP boxes, calendar grids, seat maps — anywhere small
   labelled cells must be located before acting.
2. **Vocabulary** — licence-clean common-English list
   (`desktop/assets/words-wow.txt`, dwyl Unlicense ∩
   FrequencyWords MIT ordering, 26,097 words + Kelik's own modern
   additions like "website"). Transfers to: spelling correction,
   search suggestions, form-field completion.
3. **Constraint solving** — generate every word the letter counts
   allow, rank by crossword slot fit (needed length + revealed
   pattern), common words first. Transfers to: any
   generate-candidates-then-filter-by-known-constraints task
   (form filling with known letters, code/pattern completion,
   scheduling with fixed slots).
4. **Drag-path control** — straight-line drags between wheel
   letters cross and select letters in between; the path now
   travels via the wheel centre (`expandDragPath`). Transfers to:
   sliders, drawing, drag-and-drop sorting, map panning — plan
   the path, don't just connect endpoints.
5. **Accepted/rejected feedback learning** — session records every
   attempt; rejected words are never retried (0 retries in 100
   simulated levels and in fixture proof), accepted words update
   revealed-letter constraints for the next guess. Transfers to:
   form validation errors, search refinements, any retry loop —
   remember what the page already refused.
6. **Verification** — every drag is verified by state change
   (filled cells / accepted list / level complete), never assumed.
   Unreadable board = honest stop, no blind drags. Transfers to:
   all browser work (Kelik's verify-before-done rule).

## Transfer test (non-game)

Pattern completion for search/form fields, same constraint core
(`rankWordsForPattern`): `dri_ing → driving`, `sch__l → school`,
`w_bsite → website`, `cust_mer → customer`,
`passw_rd → password`, `deliv_ry → delivery`,
`book_ng → booking`, and an honest miss on an 11-letter pattern
beyond the list. **8/8** in `game-words-report.json`.

## Honest limits

- This is a constraint solver + ranking, **not neural training**
  and not general intelligence. Game scores do not prove Kelik
  got generally smarter.
- Simulated levels: 16 hand-built + 84 synthetic (hidden words
  drawn from the solver's own candidate pool, so solve rate is
  optimistic). 100/100 solved, mean 6.4 attempts, 37 rejected,
  0 rejected retries.
- Live CrazyGames could not be opened from the sandbox browser
  (proxy tunnel failure on every external site, verified with
  example.com too). The real game is canvas-based; DOM letter
  detection may return low confidence there and Kelik will stop
  honestly until canvas OCR/vision reading is wired and proven
  on Zain's PC.
- Desktop executor case exists (`play-game-words`) but the
  browser adapter (`readWordGameState`/`dragWordPath`) is not yet
  wired in the desktop shell; until then Kelik opens the game and
  says so plainly instead of dragging blind.
- Obscure level words outside the common list will be missed;
  Kelik then asks about hints instead of buying them.
