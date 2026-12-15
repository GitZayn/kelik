import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { voiceInterfaceHtml } from "../src/agent/voice-interface.js";

const page = voiceInterfaceHtml("test");
const main = readFileSync(new URL("../desktop/main.cjs", import.meta.url), "utf8");
const webUrl = new URL("../../zarvik/site-v2/keep/agent.html", import.meta.url);
const web = existsSync(webUrl) ? readFileSync(webUrl, "utf8") : "";
// Sibling website repo is absent in CI: web assertions skip
// cleanly there and still assert locally when present.
const webIt = web.trim() ? it : it.skip;

describe("camera mode — desktop", () => {
  it("camera button + preview panel + privacy wording, off by default", () => {
    expect(page).toContain('id="cameraBtn"');
    expect(page).toContain('aria-pressed="false"');
    expect(page).toContain('id="cameraVideo"');
    expect(page).toContain("Camera on — Kelik can see you");
    expect(page).toContain("never records or saves video");
    expect(page).toContain('id="cameraPanel"');
    expect(page).toMatch(/#cameraPanel\{display:none/);
  });

  it("permission asked only on user action, video only, honest errors", () => {
    // Desktop webcams reject strict facingMode:"user" — ideal
    // constraint first, then any-camera fallback (video only).
    expect(page).toContain('gum({video:{facingMode:{ideal:"user"}');
    expect(page).toContain("gum({video:true,audio:false})");
    expect(page).toContain("audio:false");
    expect(page).toContain("NotAllowedError");
    expect(page).toContain("Privacy and security, Camera");
    expect(page).toContain("No camera was found");
    // Never auto-started on page load.
    expect(page).not.toMatch(/startCamera\(\);\s*(refresh|fetch)/);
  });

  it("snapshot goes to the existing vision route; stop kills tracks", () => {
    expect(page).toContain("cameraSnapshot");
    expect(page).toContain('name:"camera.jpg"');
    expect(page).toContain('fetchTimeout("/api/image"');
    expect(page).toContain("getTracks().forEach(function(t){t.stop()})");
    expect(page).toContain("The camera is off");
  });

  it("voice/typed camera commands are handled in the page", () => {
    expect(page).toContain("handleCameraCommand");
    expect(page).toContain("kya dikh raha");
    expect(page).toContain("camera band");
    expect(page).toContain("camera kholo");
  });

  it("Electron grants media only to the local Kelik page", () => {
    expect(main).toContain('t === "audio" || t === "video"');
    expect(main).toContain('permission === "media" && mediaOnly && isLocalUrl(url)');
  });
});

describe("camera mode — website agent", () => {
  webIt("same camera: button, preview, privacy, stop", () => {
    expect(web).toContain('id="cameraBtn"');
    expect(web).toContain('id="cameraVideo"');
    expect(web).toContain("never records or saves video");
    expect(web).toContain("getTracks().forEach(t=>t.stop())");
  });

  webIt("snapshot uses the login-gated vision endpoint", () => {
    expect(web).toContain('api("/vision/describe"');
    expect(web).toContain("cameraSnapshot");
    expect(web).toContain("handleCameraCommand");
    expect(web).toContain("audio:false");
  });
});

describe("live talk — continuous voice + fresh snapshot", () => {
  it("desktop: live button, periodic frame, utterance snapshot, natural prompt, stop kills both", () => {
    expect(page).toContain('id="liveTalkBtn"');
    expect(page).toContain("Live talk");
    expect(page).toContain("startLiveTalk");
    expect(page).toContain("setInterval(function(){if(liveTalk)");
    expect(page).toContain("},4000)");
    expect(page).toContain("liveUtterance");
    expect(page).toContain("Reply in English unless the user spoke Urdu");
    expect(page).toContain("if(liveTalk){stopLiveTalk(true);stopCamera(true)}");
    expect(page).toContain("video is never saved");
  });
  webIt("website: live recognition loop, spoken reply, stop", () => {
    expect(web).toContain('id="liveTalkBtn"');
    expect(web).toContain("liveRec.continuous=true");
    expect(web).toContain("speakLive");
    expect(web).toContain("stopLiveTalk");
  });
  webIt("website: voice reply actually speaks (Android TTS quirks)", () => {
    // Primed inside the tap, before any await, or Android
    // Chrome silently drops later replies.
    expect(web).toContain("primeSpeech");
    expect(web).toContain('$("liveTalkBtn").onclick=()=>{primeSpeech();');
    // No cancel()+speak() in one tick; only cancel real speech.
    expect(web).toContain("speechSynthesis.speaking||speechSynthesis.pending");
    expect(web).toContain("setTimeout(()=>queue(true),90)");
    // Sentence-chunked queue, voice picked with fallback so a
    // missing Urdu voice never means silence.
    expect(web).toContain("speakChunks");
    expect(web).toContain("pickVoice");
    expect(web).toContain('u.lang=voice?(voice.lang||lang):"en-GB"');
    // Errors in live talk are spoken too, not text-only —
    // clean message only, raw error goes to the error log.
    expect(web).toContain("if(liveTalk)speakLive(clean)");
    expect(web).toContain("● Speaking…");
  });
});

describe("video call overlay", () => {
  it("camera floats on top, chat behind is not pushed down", () => {
    expect(page).toMatch(/#cameraPanel\{display:none;position:fixed;top:14px;right:14px/);
    expect(page).toContain("z-index:60");
    if (web.trim()) expect(web).toMatch(/#cameraPanel\{display:none;position:fixed;top:14px;right:14px/);
  });
});
