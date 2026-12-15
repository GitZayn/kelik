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
  permission card). **Risky steps** — delete a file, run a
  command, install software — ask once, every time.
- **Passwords and payments are never typed or made.** There is
  no such tool. If a goal needs a login or checkout, Kelik
  stops and asks you to do that part.
- **Step cap:** 25 steps by default, then Kelik stops and
  reports instead of running forever. The same failed step
  three times also stops it.
- **Windows first** for mouse/keyboard. On Linux, `xdotool`
  enables clicking/typing; macOS can open apps/sites and
  screenshot, clicking is not wired yet — Kelik says so.

## `kelik agent`

```sh
kelik agent "open YouTube and play Pasoori"
kelik agent "find invoice.pdf in Downloads and read it" --json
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
