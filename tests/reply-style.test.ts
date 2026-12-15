import { describe, expect, it } from "vitest";
import { naturalReply, stripCommandLog } from "../src/agent/reply-style.js";
import { conversationalReply } from "../src/agent/voice-interface.js";
import { cleanUserMessage, verifyAction } from "../src/agent/action-verify.js";

describe("natural reply style — commands ki tarah bat na kary", () => {
  it("English command gets a human reply, not a command log", () => {
    const r = conversationalReply("open Chrome", true, "Opening Chrome.", "open-app");
    expect(r).not.toMatch(/^Opening/);
    expect(r.toLowerCase()).toContain("chrome");
    expect(r).not.toContain("Done.");
  });

  it("Roman Urdu command gets Roman Urdu back", () => {
    const r = conversationalReply("chrome kholo yar", true, "Opening Chrome.", "open-app");
    expect(r).toMatch(/khol|khul|samne/);
    expect(r).not.toMatch(/^Opening/);
  });

  it("search, click, scroll, song are natural in both languages", () => {
    expect(naturalReply("search hotels", true, "Searching for hotels in Kelik Browser.", "search-web")).not.toMatch(/^Searching/);
    expect(naturalReply("hotel dhundo", true, "Searching for hotels in Kelik Browser.", "search-web")).toMatch(/results|dhund/);
    expect(naturalReply("click sign in", true, "Kelik's cursor glided to the sign in in Kelik Browser and clicked it.", "mouse")).toContain("clicked");
    expect(naturalReply("neeche karo", true, "Scrolled down.", "mouse")).toContain("Neeche");
    expect(naturalReply("pasoori chalao", true, "Playing Pasoori on YouTube now.", "play-song")).toMatch(/chala|baj/);
  });

  it("command-log tails are stripped", () => {
    expect(stripCommandLog("Done. Opening Chrome. Last step: open_url.")).not.toContain("Last step");
    expect(cleanUserMessage("Doing: who is zain. Understood: agent. Brain: groq x.")).not.toMatch(/Doing|Understood|Brain/);
    expect(naturalReply("open Chrome", true, "Done. Nothing was faked as done.", "open-app")).not.toContain("faked");
  });

  it("verify honesty stays, said naturally", () => {
    const r = verifyAction({ url: "a" }, { url: "a" }, { kind: "click", target: "Sign in" });
    expect(r.verified).toBe(false);
    expect(r.userMessage).toContain("couldn't confirm");
    expect(r.userMessage).not.toContain("Nothing is being claimed");
    const ur = naturalReply("sign in click karo", false, r.userMessage, "mouse");
    expect(ur).toMatch(/confirm nahi|jhoot nahi/);
  });

  it("failures keep the reason, lose the robot opener", () => {
    const r = naturalReply("open Paint", false, "I could not open Paint. It may not be installed on this PC. Nothing was opened.", "open-app");
    expect(r).toContain("couldn't open Paint");
    expect(r).not.toContain("Nothing was");
    const ur = naturalReply("paint kholo", false, "Paint nahi mila.", "open-app");
    expect(ur).toContain("Naam bata do");
  });

  it("wording varies between turns instead of one template", () => {
    const replies = new Set(
      ["open Chrome", "open YouTube please", "open Gmail now", "open Notepad"].map((u) =>
        naturalReply(u, true, `Opening ${u.split(" ")[1]}.`, "open-app").replace(/\w+ is open|open for you|is open/g, "X")),
    );
    expect(replies.size).toBeGreaterThan(1);
  });
});
