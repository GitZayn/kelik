import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { voiceInterfaceHtml } from "../src/agent/voice-interface.js";

// Zain (15 Dec): "har choti problem update karo" — small-problem
// sweep for 3.20.51. Each assertion pins one real fix found by
// rendering Studio + web agent + desktop voice UI headless
// (desktop + 390px) and auditing the code paths.
const page = voiceInterfaceHtml("test");
const webUrl = new URL("../../zarvik/site-v2/keep/agent.html", import.meta.url);
const web = existsSync(webUrl) ? readFileSync(webUrl, "utf8") : "";
const webIt = web.trim() ? it : it.skip;

describe("small-problem sweep 3.20.51 — desktop voice UI", () => {
  it("permission + secure cards fit inside the screen and centre", () => {
    // Was: width:100% with left/right 16px and a duplicate
    // margin — at 390px the card ran 16px off the right edge
    // and sat left-aligned on desktop instead of centred.
    expect(page).not.toContain("max-width:560px;width:100%;margin:18px 0");
    expect(page).toContain("#card{display:none;position:fixed;left:16px;right:16px;bottom:86px;z-index:30;margin:0 auto;");
    expect(page).toContain('id="secureCard" style="display:none;position:fixed;left:16px;right:16px;bottom:86px;z-index:31;margin:0 auto;');
  });
});

describe("small-problem sweep 3.20.51 — website agent", () => {
  webIt("front/back camera commands pick the named side, no restart if already there", () => {
    expect(web).toContain('const want=/\\b(front|aage)\\b/.test(t)?"user"');
    expect(web).toContain("Front camera is already on.");
    expect(web).not.toContain('if(/front|aage/.test(t))cameraFacing="environment";');
  });

  webIt("message box grows with text and resets after send", () => {
    expect(web).toContain("function growMsg()");
    expect(web).toContain('$("msg").addEventListener("input",growMsg)');
    expect(web).toContain('$("msg").value="";$("msg").style.height="auto";');
  });

  webIt("long attachment filename cannot push the remove button off the bar", () => {
    expect(web).toContain("#previewName{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}");
  });

  webIt("signup uses new-password autocomplete, Enter submits, no double submit", () => {
    expect(web).toContain('$("password").autocomplete=m==="login"?"current-password":"new-password";');
    expect(web).toContain('["name","email","password"].forEach');
    expect(web).toContain('if($("authBtn").disabled)return;');
    expect(web).toContain('finally{$("authBtn").disabled=false}');
  });

  webIt("new bubbles do not yank the page down while reading history", () => {
    expect(web).toContain("const nearBottom=window.innerHeight+window.scrollY>=document.body.scrollHeight-320;");
    expect(web).toContain('if(nearBottom||role==="user")window.scrollTo');
  });

  webIt("Look button shows a short user line, not the vision prompt", () => {
    expect(web).toContain('cameraSnapshot(q,q||"Look — what do you see?")');
  });

  webIt("attached image with no text asks vision to describe it", () => {
    expect(web).toContain('question:text||"Describe this image. Read any text you can see."');
  });

  webIt("spoken replies do not split decimals/versions into sentences", () => {
    expect(web).toContain('replace(/(\\d)\\.(\\d)/g,"$1\\u0001$2")');
  });

  webIt("place search actually searches Maps instead of chatting the prompt back", () => {
    expect(web).toContain("https://www.google.com/maps/search/");
    expect(web).toContain("Search places: ");
    // Website-build asks are never hijacked into Maps.
    expect(web).toContain("&&!/\\b(website|site|banao|make|create|build)\\b/.test(m[1])");
  });
});
