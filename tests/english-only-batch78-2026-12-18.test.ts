import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parseDesignEditCommand, designEditSummary } from "../src/agent/design-edit.js";
import { selfKnowledgeAnswer } from "../src/agent/self-knowledge.js";
import { transferReply } from "../src/agent/transfer-learning.js";
import { summarizeFileText, summarizePdf } from "../src/agent/work-memory.js";
import { commonSenseScenario } from "../src/agent/causal-reasoning.js";

const require = createRequire(import.meta.url);
const { createKelikDesktopServer, listenLocal } = require("../desktop/server.cjs");
const voice = require("../dist/agent/voice-interface.js");

const URDU_MARKERS = /\b(raha tha|nahi|kar raha|kar do|batao|chahiye|tumhara|mera naam|ho gaya|theek hai yar|koshish|ijazat)\b/i;

describe("English only, all paths (batch 78, Zain PC 3.20.77 new chat)", () => {
  it("Stop in a fresh chat with nothing running replies in English", async () => {
    const server = createKelikDesktopServer(
      { voiceInterfaceHtml: voice.voiceInterfaceHtml, createVoiceSession: voice.createVoiceSession,
        handleVoiceUtterance: voice.handleVoiceUtterance, answerVoicePermission: voice.answerVoicePermission,
        pendingPermissionCard: voice.pendingPermissionCard },
      "3.20.78",
      async () => ({ ok: true, message: "done" }),
      {},
    );
    const url = await listenLocal(server);
    try {
      const res = await fetch(url.replace(/\/$/, "") + "/api/task/stop", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: "rok do" }),
      }).then((r) => r.json());
      expect(res.reply).toBe("Nothing was running.");
      expect(res.reply).not.toMatch(URDU_MARKERS);
    } finally {
      server.close();
    }
  });

  it("Roman Urdu input still gets English replies on deterministic paths", () => {
    const undo = parseDesignEditCommand("wapas kar do");
    expect(undo?.urdu).toBe(false);
    expect(designEditSummary(undo!)).not.toMatch(URDU_MARKERS);
    expect(selfKnowledgeAnswer(
      { version: "3.20.78", syncedFrom: "test", can: [], cannot: [], limits: [], tools: [] },
      "tumhe kis ne banaya",
    )).toMatch(/Kelik AI/);
    expect(selfKnowledgeAnswer(
      { version: "3.20.78", syncedFrom: "test", can: [], cannot: [], limits: [], tools: [] },
      "tumhe kis ne banaya",
    )).not.toMatch(URDU_MARKERS);
    const transfer = transferReply("orders queue mein phans rahe hain, ek banda slow hai, kya karun?");
    if (transfer) expect(transfer).not.toMatch(/masle ki structure|zabardasti analogy/);
    expect(summarizeFileText("notes.txt", "   ")).toMatch(/is empty/);
    expect(summarizePdf("scan.pdf", new Uint8Array([37, 80, 68, 70]))).toMatch(/no text came out/);
    const causal = commonSenseScenario("chhatri aur barish ka kya taluq hai, kya chhatri barish ki wajah hai?");
    if (causal) expect(causal).not.toMatch(/Chhatri barish ki wajah nahi/);
  });

  it("no reachable desktop/src reply keeps the known Urdu leak strings", () => {
    const leaks = [
      "Koi kaam chal hi nahi raha tha",
      "Kaam rok diya hai",
      "Bolna rok diya hai",
      "Naya kaam alag tab mein parallel shuru",
      "Video call abhi band hai",
      "Painting bana raha hun",
    ];
    const roots = ["desktop", join("src", "agent")];
    for (const root of roots) {
      for (const name of readdirSync(join(process.cwd(), root))) {
        if (!/\.(cjs|ts)$/.test(name)) continue;
        const body = readFileSync(join(process.cwd(), root, name), "utf8");
        for (const leak of leaks) expect(body, `${root}/${name}`).not.toContain(leak);
      }
    }
  });
});
