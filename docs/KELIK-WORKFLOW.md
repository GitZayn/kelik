# The Kelik workflow — one method for every request

Kelik by Zee Developers. Every request, spoken or typed, follows the
same seven steps. The voice screen shows them live in the step log
(heard → transcript → doing → reply), so you can see exactly where
Kelik is.

1. **Hear / type** — Whisper hears you offline on your PC (or you
   type). Background speech with no wake word and no clear command is
   ignored; clear commands work without the wake word.
2. **Understand** — Kelik Mini (free, offline) predicts the intent and
   slots (app, song, query, text to type). Mis-hearings are corrected
   first ("clothes chrome" → close Chrome).
3. **Decide the route** — one route only:
   - known everyday command → execute directly, no API key;
   - maths ("what is 2+2") → answered locally, instantly;
   - learning question ("what have you learned") → answered locally
     from your learned list, never sent to a brain;
   - knowledge question → web answer with source, or your chosen
     model (Brain line on screen shows which);
   - open-ended multi-step goal → your chosen model thinks, Kelik acts;
   - PC/installed app → only when you say PC/computer/installed app.
     Otherwise web services (TikTok, YouTube, Gmail, Geo News…) open
     in Kelik Browser first.
4. **Act** — Kelik Browser side panel (voice left, browser right,
   Kelik's own gliding cursor), visible mouse glide + click on a
   named target (video/link/button — never a blind pointer click),
   keyboard, or app launch. Risky steps ask once; passwords and
   payments are never typed by Kelik.
5. **Verify** — the result is checked before Kelik claims done:
   executor result, page title/text, or screenshot check in agent
   mode. Failures say the real reason.
6. **Reply** — spoken input gets a spoken reply (immediate
   acknowledgement first, then sentence by sentence; speak to
   interrupt — barge-in). Typed input gets a text reply only.
   Listening / Thinking / Speaking state is always on screen.
7. **Learn locally** — heard → understood → done/failed and your
   corrections are noted on this PC only, shown in Settings with
   delete. Nothing personal goes to a repo or server.

Latency, honestly: Whisper waits for about 0.8 seconds of silence
after you finish speaking, then transcribes on your PC. The spoken
acknowledgement starts as soon as the command is dispatched.
