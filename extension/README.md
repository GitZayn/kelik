# Kelik for Chrome

Lets the Kelik app on your computer work inside your own Chrome —
the browser where you are already logged in — with a visible cursor
you can watch, and a Stop button you control. Local only: the
extension talks only to the Kelik app on this computer
(`http://127.0.0.1:47653`). Kelik never types passwords, one-time
codes or card numbers; those are always your own step.

## Install (test build, load unpacked)

1. Open the Kelik app and keep it running.
2. In Chrome, open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Press **Load unpacked** and choose the folder that contains
   `manifest.json`. In the installed Kelik app that is the
   `kelik-extension` folder inside `resources`
   (`…\Programs\kelik-desktop\resources\kelik-extension` on
   Windows), or the folder shown in Kelik Settings → Chrome
   extension. Do **not** choose the parent `resources` folder —
   Chrome then says "Manifest file is missing or unreadable".
5. Pin **Kelik for Chrome** to the toolbar (puzzle-piece icon → pin).
6. In the Kelik app: **Settings → Chrome extension → Make pairing code**.
7. Click the Kelik extension icon in Chrome, type the 6-digit code,
   press **Pair with Kelik**. It should say
   "Connected to Kelik on this computer".
8. Ask Kelik, for example: "open youtube.com", "click sign in",
   "scroll down". Watch the green Kelik cursor glide and click.
9. To pause Kelik in Chrome at any time: extension icon →
   **Stop Kelik in Chrome**. **Resume Kelik** gives control back.
   **Disconnect** unpairs this Chrome.

The pairing code lasts 5 minutes and works once. The pairing token
stays in Chrome's extension storage on this computer; Kelik keeps
only its hash. No page data leaves this computer.

## Permissions — why each one

- `storage` — keep the pairing token and paused state on this PC.
- `tabs` — find your active tab and open URLs you ask Kelik for.
- `scripting` — put the cursor/page reader into a tab that was
  opened before the extension was installed.
- Host `http://127.0.0.1:47653` — talk to the Kelik app on this
  computer. This is the only server the extension contacts.
- Content script on `http(s)://*/*` — the visible cursor, click by
  label, typing (never secret fields), scroll and page-structure
  reading must work on the sites you ask Kelik to use. It acts only
  on commands from your paired Kelik app, and Stop pauses it.

## Honest limits

- Chrome internal pages (`chrome://…`), the Web Store and other
  extensions' pages cannot be controlled — Chrome forbids it.
- If Chrome is closed or the extension is disabled, Kelik falls
  back to Kelik Browser and says so.
- This test build is not on the Chrome Web Store yet; store review
  is a separate step.
