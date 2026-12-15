import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { voiceInterfaceHtml } from "../src/agent/voice-interface.js";

// Zain 2026-12-15: camera on, "how many fingers are these"
// was answered by internet search. Visual questions must go
// to a camera snapshot, never web search — desktop + web.
const page = voiceInterfaceHtml("test");
const webUrl = new URL("../../zarvik/site-v2/keep/agent.html", import.meta.url);
const web = existsSync(webUrl) ? readFileSync(webUrl, "utf8") : "";
const webIt = web.trim() ? it : it.skip;

function extractVisual(html: string): (text: string, cameraOn: boolean) => boolean {
  const start = html.indexOf("function isVisualQuestion(text){");
  expect(start).toBeGreaterThan(-1);
  // Function body ends at the first "\n}\n" after the start.
  const end = html.indexOf("\n}\n", start);
  const src = html.slice(start, end + 2);
  const factory = new Function(
    "cameraStream",
    `${src}\nreturn isVisualQuestion;`,
  ) as (cs: unknown) => (t: string) => boolean;
  return (text, cameraOn) => factory(cameraOn ? {} : null)(text);
}

const VISUAL = [
  "how many fingers are these",
  "how many fingers fingers are these",
  "count my fingers",
  "what do you see",
  "what am I holding",
  "what am I wearing",
  "what colour is my shirt",
  "what color is this",
  "kitni ungliyan hain",
  "mere haath mein kya hai",
  "kya pehna hai maine",
  "mere peeche kya hai",
  "can you see me",
  "read this",
];
const NOT_VISUAL = [
  "what is psl",
  "who is imran khan",
  "how many fingers does a human hand have",
  "what is 2 + 2",
  "open youtube",
  "make a website for a salon",
];

describe("visual question routing — desktop", () => {
  const isVisual = extractVisual(page);
  it("camera questions are visual (snapshot, not search)", () => {
    for (const q of VISUAL) expect(isVisual(q, true), q).toBe(true);
  });
  it("deictic visual questions count even before camera starts", () => {
    expect(isVisual("how many fingers are these", false)).toBe(true);
    expect(isVisual("what am I holding", false)).toBe(true);
  });
  it("general knowledge is not hijacked", () => {
    for (const q of NOT_VISUAL) expect(isVisual(q, false), q).toBe(false);
  });
  it("typed/spoken handler routes camera asks to the voice-only reply", () => {
    // 3.20.52: video call removed — ask() checks the camera
    // command first and answers honestly instead of snapshot.
    expect(page).toContain("if(handleCameraCommand(text,!typed))return Promise.resolve();");
    expect(page).toContain("Video call is off for now — voice call only");
    expect(page).toContain("function startCamera(){ return Promise.resolve(false);");
  });
});

describe("visual question routing — web agent", () => {
  webIt("camera questions are visual (snapshot, not search)", () => {
    const isVisual = extractVisual(web);
    for (const q of VISUAL) expect(isVisual(q, true), q).toBe(true);
    for (const q of NOT_VISUAL) expect(isVisual(q, false), q).toBe(false);
  });
  webIt("typed and voice-call route camera/browser before chat", () => {
    // 3.20.52: live talk/video removed; typed and voice-call
    // turns check camera asks (voice-only reply) and browser
    // targets before falling through to chat.
    expect(web).toContain("if(text&&!attached&&handleCameraCommand(text))");
    expect(web).toContain("if(handleCameraCommand(text,true))return;");
    expect(web).toContain("const bt=browserTarget(text);");
    expect(web).toContain("openInBrowser(bt,text)");
    expect(web).toContain("async function startLiveTalk(){return false;/* video call removed */");
  });
});
