# Kelik desktop app

Kelik as a desktop app: one window named **Kelik** with the Kelik
Voice interface inside. Tap the microphone, speak English, Kelik
answers out loud. Before Kelik uses your PC it always asks —
Allow once / Deny by button or by voice — permission is once only, Kelik asks again next time.
Nothing touches your computer without your grant, and an approved
action is handed to the host as a plan; the app never pretends an
action ran. Your voice session, permissions and data stay on your
computer — nothing is sent to any Kelik server.

## Install (installer)

Download the installer for your system from the Kelik releases and
run it:

- Windows: `Kelik-Setup-<version>.exe` (installs per user, adds a
  desktop and Start menu shortcut named Kelik)
- macOS: `Kelik-<version>-<arch>.dmg` (drag Kelik to Applications;
  macOS asks once for microphone access — Kelik listens only when
  you tap the microphone button)
- Linux: `Kelik-<version>-<arch>.AppImage` (make it executable,
  then run it)

Installers are built by the `desktop` GitHub Actions workflow
(Windows, macOS and Linux runners) on a version tag or a manual
run, and attached to the workflow run / release.

## Run from source

```sh
# in the Kelik repo root first: build the voice interface
npm install
npm run build

cd desktop
npm install
npm start
```

Or, with Kelik installed and the desktop dependencies present:

```sh
kelik desktop
```

`kelik desktop --help` explains the options. If the desktop app is
not installed, `kelik desktop` says so in plain English and points
you to the installer and to `kelik voice-app` (the same interface
in your browser).

## Build installers yourself

```sh
cd desktop
npm install
npm run dist:win    # Windows NSIS installer (Kelik-Setup)
npm run dist:mac    # macOS dmg
npm run dist:linux  # Linux AppImage
npm run pack        # unpackaged app folder, for a quick check
```

Build each installer on its own operating system (the GitHub
Actions workflow does exactly that). A Windows installer cannot be
built on Linux without extra tooling, and a macOS dmg needs a Mac.

## Honest notes

- Speech listening uses the browser speech engine inside the app.
  On some systems that engine is unavailable; the typed box on the
  same page always works, and `kelik voice-app` in Chrome or Edge
  is the fallback for microphone input.
- The app serves its page on `127.0.0.1` only, grants the
  microphone only to that local page, and denies every other
  permission request.
- One Kelik window at a time: launching Kelik again focuses the
  open window.
