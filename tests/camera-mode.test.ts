import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { voiceInterfaceHtml } from "../src/agent/voice-interface.js";

const page = voiceInterfaceHtml("test");
const webUrl = new URL("../../zarvik/site-v2/keep/agent.html", import.meta.url);
const web = existsSync(webUrl) ? readFileSync(webUrl, "utf8") : "";
const webIt = web.trim() ? it : it.skip;

// Zain 2026-12-15: "Video call hata do abhi k liye just call" —
// voice call only for now. No video-call entry points desktop
// or web; image attach reading stays; camera asks get a clean
// honest voice-only reply, camera never starts.
describe("video call removed — voice call only", () => {
  it("desktop: no camera button/panel/live-talk, call + attach stay", () => {
    expect(page).not.toContain('id="cameraBtn"');
    expect(page).not.toContain('id="cameraPanel"');
    expect(page).not.toContain('id="liveTalkBtn"');
    expect(page).not.toContain('id="cameraVideo"');
    expect(page).toContain('id="mic"');
    expect(page).toContain("Call Kelik");
    expect(page).toContain('id="attachBtn"');
    expect(page).toContain('fetchTimeout("/api/image"');
  });

  it("desktop: camera/live asks answered honestly, camera hard-off", () => {
    expect(page).toContain("Video call is off for now — voice call only");
    expect(page).toContain("Video call abhi band hai, sirf voice call hai");
    expect(page).toContain(
      "function startCamera(){ return Promise.resolve(false)");
    expect(page).toContain(
      "function startLiveTalk(){ return Promise.resolve(false)");
  });

  webIt("web: no camera button/panel/live-talk, voice call + attach stay", () => {
    expect(web).not.toContain('id="cameraBtn"');
    expect(web).not.toContain('id="cameraPanel"');
    expect(web).not.toContain('id="liveTalkBtn"');
    expect(web).toContain('id="callBtn"');
    expect(web).toContain('id="attachBtn"');
    expect(web).toContain("Video call is off for now — voice call only");
    expect(web).toContain(
      "async function startCamera(quiet){return false;");
  });
});
