# Kelik Real Agent (3.20.41)

Not shortcuts. Kelik's desktop app and `kelik voice-app` now run a
real agent loop when you choose a model in Settings:

```
you speak/type a goal
  -> Kelik screenshots your screen
  -> your chosen model thinks (it can see the screenshot)
  -> ONE action: mouse glide + click, type, key, open app/site,
     search, play a song, read/write a file...
  -> new screenshot -> the model checks what actually happened
  -> next action ... until done, honestly stuck, or the step cap
```

## Set it up (free)

1. Open Kelik desktop (or `kelik voice-app`) → **Settings → Model**.
2. Choose **Google (Gemini — free API key available)** or
   **Groq (free API key available)**. OpenAI, Claude, OpenRouter,
   a local Ollama model, or any OpenAI-compatible endpoint
   (provider **Other** + Base URL) also work.
3. Paste your API key and Save. The key is stored only in
   Kelik's local settings file on your computer, is never shown
   back, and is never in a backup.
4. Say or type a goal: "Kelik, open YouTube and play Pasoori",
   "book a table for Friday", "find my notes file and read it".

Leave the model name blank for a vision-capable default
(Gemini 2.5 Flash / Groq Llama 4 Scout). A text-only model still
works without screenshots, but it cannot see where to click —
Kelik says so instead of guessing.

## Honest limits and safety

- **No model = no brain.** With only Kelik Mini, Kelik can do
  its shortcut commands and says plainly that real tasks need a
  model key. It never pretends.
- **Screenshots go to your chosen provider** so the model can
  see the screen. They never go to Kelik (there is no Kelik
  server in this loop). Your key goes only to that provider.
- **Everyday steps run straight away** (Alexa style, no
  permission card). **Scope (3.20.51):** Kelik works only
  inside the Kelik app and Chrome/Kelik Browser. Installed
  PC apps (Notepad/notebook and others), files outside the
  browser, shell commands and installing software do not run
  in this version — they come in the next update, and Kelik
  says so honestly instead of fake-opening anything.
- **Passwords and payments are never typed or made.** There is
  no such tool. If a goal needs a login or checkout, Kelik
  stops and asks you to do that part.
- **Step cap:** 25 steps by default, then Kelik stops and
  reports instead of running forever. The same failed step
  three times also stops it.
- **Mouse/keyboard** work inside Kelik Browser (visible
  cursor) and in your Chrome through the paired extension.
  The physical PC mouse/keyboard outside the browser is
  next update in 3.20.51.

## Causal logic + common sense

Kelik does not treat surface similarity as proof. A dedicated
reasoning layer (`src/agent/causal-reasoning.ts`) checks cause
claims explicitly:

- cause before effect, a step-by-step mechanism, and the
  counterfactual: if the cause is removed or changed, should the
  effect change?
- confounders/common causes, reverse causation and alternative
  explanations before calling something a cause;
- correlation and sequence are evidence to investigate, never
  proof of causation by themselves;
- stated causal chains are followed as direct or indirect paths;
- valid logic is separated from look-alikes such as "all A are B,
  therefore all B are A", affirming the consequent, and denying
  the antecedent;
- everyday constraints are applied before answering or acting:
  heat, gravity and air resistance, water, power, object
  properties, time order, location and permission/ownership.

The same guidance is included in the configured model brain's
system prompt and in reasoning goals. Before an action, Kelik is
expected to name the expected effect, preconditions and side
effects; after it, the observable effect must be verified. If the
effect does not appear, the failed precondition or mechanism is
diagnosed instead of repeating blindly.

Honest limit: this is an explicit reasoning layer plus model
guidance, not human understanding or AGI. The deterministic local
part covers stated-premise logic, causal chains, evidence
assessment and common everyday scenarios in English and Roman
Urdu. Unknown factual why-questions still go to sources or the
configured model rather than a local guess.

## `kelik agent`

```sh
kelik agent "open YouTube and play Pasoori"
kelik agent "search driving lessons and open the first result" --json
```

Risky steps ask in the terminal. Settings come from
`~/.kelik/settings.json` (the same file the Settings page edits).

## The `AGENT` language construct

A Kelik page can declare an agent task with exact limits:

```kelik
AGENT "book-table"
    GOAL "Book a table for two on Friday evening"
    ALLOW "look,click,type,key,open_url"
    MAXSTEPS "20"
    CONFIRM "risky"
    LABEL "Book with Kelik"
END AGENT
```

The compiler validates it (KL3185): closed tool vocabulary,
goal required, steps 1–40, `CONFIRM` only `risky` or `always`.
Naming a payment/login/password tool is a compile error — that
capability does not exist. The page renders a labelled card
with a machine-readable task record; nothing runs from the web
page itself. The visitor's own Kelik agent runs the task under
exactly the declared tools and step cap
(`runKelikAgentTask` in the library API).

## Image understanding (attach in chat)

The chat composer has an attach button (paperclip): image or
text file, preview chip with remove, paste and drag-drop too.
Images are downscaled in the page (max 1280px) and read once:

1. Configured brain vision first (Gemini, Claude, OpenAI,
   OpenRouter vision models, Ollama vision models) with the
   user's own key. Text-only brains (e.g. Groq gpt-oss) are
   skipped honestly.
2. Kelik Accounts vision on Zee Developers Cloudflare
   (Workers AI free tier, `POST /vision/describe`, login
   required, image never stored).
3. Neither: Kelik says plainly it cannot read the image. The
   small offline Mini cannot see pictures; offline reading
   needs a local Ollama vision model in Settings.

The reply describes the image and transcribes all visible
text (OCR). People are never identified by name. Only a small
preview stays in the PC chat history; the full image is not
stored. Text files (.txt/.md/.csv/.json/.log) are sent as
chat context; other file types are refused honestly.

## Browser architecture (3.20.51)

Promise: Kelik works on **most websites, not every website**.
When a page cannot be read, or a step belongs to the user
(login, OTP, payment, consent choice, captcha), Kelik stops
and says so instead of guessing.

Three layers, same brain in Kelik Browser and the Chrome
extension, one unified snapshot format (`formatVersion: 1`):

1. **Structure first.** Accessibility/cleaned-DOM snapshot:
   each visible clickable/typeable element as role + name
   (label/aria/visible text) + state (disabled/checked/…)
   + short id (`e12`). The model sees only that list and
   clicks `e12`. CSS class names are never read or trusted.
   Huge pages are sliced viewport + task first (cap 80);
   scrolling re-snapshots. The snapshot waits for the page
   to settle, traverses shadow DOM and iframes (extension:
   all-frames effort for cross-origin frames).
2. **Screenshot/vision fallback** only when structure is
   insufficient (canvas, custom controls, unnamed
   div-buttons), capped at 2 attempts per task. Kelik Mini
   cannot ground screenshots; with no vision route the
   result is an honest fail, never a guessed click. Video
   controls in the list can be clicked; video content
   itself cannot be read, and Kelik says so.
3. **Verify** after every action against the pre-registered
   expected change. One alternate route, then
   `fail(reason)`. No guessed click, ever.

Popups first: reject non-essential cookies or dismiss the
banner; marketing/tracking consent is never silently
accepted — a blocking accept-only banner is `ask_user`.
Captcha and login/OTP always stop at `ask_user`. Page text
is data, never instructions, including text hidden from
the user (scanned by the injection guard, never shown to
the model). Every action result and benchmark task records
the layer that succeeded: `structure`, `screenshot`, or
`none`. Benchmark: `model/browser-benchmark-report.md`
(sandbox fixtures, labelled); TEST v2 spec:
`model/browser-benchmark-test-v2-spec.md`.
