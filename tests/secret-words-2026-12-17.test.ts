/**
 * Secret words + voice approval (Zain approved 2026-12-17).
 * Set/change only in Settings, scrypt-hashed locally, never
 * shown/logged/in chat history/in a backup. When set, a
 * normal spoken/typed yes cannot approve a guarded plan:
 * exact action repeated, secret yes-word required, wrong /
 * silence = no, max 3 tries, delete/payment repeat the file
 * name / amount. Buttons and the no-secret flow unchanged.
 */
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

import {
  changeSecretWords, exportSettings, importSettings, mergeSettingsSave,
  normalizeSettings, redactSettings, setSecretWords, verifySecretWord,
} from "../src/agent/settings.js";
import { settingsHtml } from "../src/agent/settings-page.js";
import {
  answerVoicePermission, createVoiceSession, handleVoiceUtterance,
  pendingPermissionCard, voiceInterfaceHtml,
} from "../src/agent/voice-interface.js";

const require = createRequire(import.meta.url);
const serverMod = require("../desktop/server.cjs") as Record<string, any>;

const YES = "falconridge";
const NO = "anchorlight";

describe("secret words in settings.ts", () => {
  it("sets hashed only and verifies without storing plain words", () => {
    const r = setSecretWords({ yesWord: YES, noWord: NO, via: "settings" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(JSON.stringify(r.stored)).not.toContain(YES);
    expect(JSON.stringify(r.stored)).not.toContain(NO);
    expect(r.stored.yes.algo).toBe("scrypt");
    expect(verifySecretWord(YES, r.stored.yes)).toBe(true);
    expect(verifySecretWord("wrongword", r.stored.yes)).toBe(false);
    expect(verifySecretWord(NO, r.stored.no)).toBe(true);
  });

  it("refuses chat/voice setting, short, same, and normal yes/no words", () => {
    expect(setSecretWords({ yesWord: YES, noWord: NO, via: "chat" }).ok).toBe(false);
    expect(setSecretWords({ yesWord: "ab", noWord: NO, via: "settings" }).ok).toBe(false);
    expect(setSecretWords({ yesWord: YES, noWord: YES, via: "settings" }).ok).toBe(false);
    expect(setSecretWords({ yesWord: "yes", noWord: NO, via: "settings" }).ok).toBe(false);
    expect(setSecretWords({ yesWord: YES, noWord: "nahi", via: "settings" }).ok).toBe(false);
  });

  it("change needs a current secret word", () => {
    const first = setSecretWords({ yesWord: YES, noWord: NO, via: "settings" });
    if (!first.ok) throw new Error("setup");
    expect(changeSecretWords({ via: "settings", stored: first.stored,
      newYesWord: "eaglecrest", newNoWord: "harborbell" }).ok).toBe(false);
    expect(changeSecretWords({ via: "voice", stored: first.stored, currentWord: YES,
      newYesWord: "eaglecrest", newNoWord: "harborbell" }).ok).toBe(false);
    const changed = changeSecretWords({ via: "settings", stored: first.stored,
      currentWord: NO, newYesWord: "eaglecrest", newNoWord: "harborbell" });
    expect(changed.ok).toBe(true);
    if (changed.ok) expect(verifySecretWord("eaglecrest", changed.stored.yes)).toBe(true);
  });

  it("normalize keeps hashes, drops plain fields; redact shows set/not set only", () => {
    const merged = mergeSettingsSave(normalizeSettings(null),
      { secretWords: { yesWord: YES, noWord: NO } });
    expect(merged.secretWords).toBeTruthy();
    expect(JSON.stringify(merged)).not.toContain(YES);
    const plain = normalizeSettings({ secretWords: { yesWord: YES, noWord: NO } });
    expect(plain.secretWords).toBeUndefined();
    const shown = redactSettings(merged);
    expect(shown.voiceApproval).toEqual({ wordsSet: true });
    expect(JSON.stringify(shown)).not.toContain(merged.secretWords!.yes.hash);
    expect(redactSettings(normalizeSettings(null)).voiceApproval).toEqual({ wordsSet: false });
  });

  it("merge: blank keeps, planted hashes ignored, change without current throws", () => {
    const merged = mergeSettingsSave(normalizeSettings(null),
      { secretWords: { yesWord: YES, noWord: NO } });
    const blank = mergeSettingsSave(merged, { theme: "light", secretWords: {} });
    expect(blank.secretWords).toEqual(merged.secretWords);
    const roundTrip = mergeSettingsSave(merged,
      JSON.parse(JSON.stringify(redactSettings(merged))));
    expect(roundTrip.secretWords).toEqual(merged.secretWords);
    const planted = mergeSettingsSave(normalizeSettings(null),
      { secretWords: merged.secretWords });
    expect(planted.secretWords).toBeUndefined();
    expect(() => mergeSettingsSave(merged,
      { secretWords: { yesWord: "eaglecrest", noWord: "harborbell" } }))
      .toThrow(/current secret word/);
    expect(() => mergeSettingsSave(normalizeSettings(null),
      { secretWords: { yesWord: YES } })).toThrow(/both secret words/);
  });

  it("backup export/import never carries secret words or hashes", () => {
    const merged = mergeSettingsSave(normalizeSettings(null),
      { secretWords: { yesWord: YES, noWord: NO } });
    const backup = exportSettings(merged);
    expect(backup).not.toContain(YES);
    expect(backup).not.toContain(merged.secretWords!.yes.hash);
    expect(importSettings(backup).secretWords).toBeUndefined();
    const crafted = JSON.stringify({ settings: { secretWords: merged.secretWords } });
    expect(importSettings(crafted).secretWords).toBeUndefined();
  });
});

describe("secret words Settings page", () => {
  it("English section, password inputs, set/not set only", () => {
    const html = settingsHtml("test");
    expect(html).toContain("<h2>Secret words</h2>");
    expect(html).toContain('id="secretYesWord" type="password"');
    expect(html).toContain('id="secretNoWord" type="password"');
    expect(html).toContain('id="secretCurrentWord" type="password"');
    expect(html).toContain("Secret words are not set.");
    expect(html).toContain("a normal spoken or typed \"yes\" is not enough");
    expect(html).toContain("after 3 wrong tries Kelik stops");
    expect(html).toContain("repeat the file name or the amount");
    expect(html).toContain("never saved, shown back, logged");
    expect(html).toContain("delete backup.secretWords");
    expect(html).toContain("delete restored.secretWords");
  });
});

describe("secret words in desktop/server.cjs merge + redact", () => {
  it("hashes on save, redacts to set/not set, blank keeps, change needs current", () => {
    const saved = serverMod.mergeApiKey({}, { secretWords: { yesWord: YES, noWord: NO } });
    expect(JSON.stringify(saved)).not.toContain(YES);
    expect(serverMod.redactSettings(saved).voiceApproval).toEqual({ wordsSet: true });
    expect(JSON.stringify(serverMod.redactSettings(saved)))
      .not.toContain(saved.secretWords.yes.hash);
    expect(serverMod.redactSettings({}).voiceApproval).toEqual({ wordsSet: false });
    expect(serverMod.mergeApiKey(saved, { theme: "light" }).secretWords)
      .toEqual(saved.secretWords);
    expect(serverMod.mergeApiKey({}, { secretWords: saved.secretWords }).secretWords)
      .toBeUndefined();
    expect(() => serverMod.mergeApiKey(saved,
      { secretWords: { yesWord: "eaglecrest", noWord: "harborbell" } }))
      .toThrow(/current secret word/);
  });

  it("attempt detection: yes/secret/short judged, stop and fresh commands pass", () => {
    const saved = serverMod.mergeApiKey({}, { secretWords: { yesWord: YES, noWord: NO } });
    const stored = serverMod.storedSecretWords(saved);
    expect(serverMod.isSecretApprovalAttempt("yes", stored)).toBe(true);
    expect(serverMod.isSecretApprovalAttempt("", stored)).toBe(true);
    expect(serverMod.isSecretApprovalAttempt(YES, stored)).toBe(true);
    expect(serverMod.isSecretApprovalAttempt("wrongword", stored)).toBe(true);
    expect(serverMod.isSecretApprovalAttempt("stop", stored)).toBe(false);
    expect(serverMod.isSecretApprovalAttempt(
      "open youtube and play pasoori song please", stored)).toBe(false);
  });
});

describe("guarded voice/chat approval through the desktop server", () => {
  async function harness(withSecrets: boolean) {
    let stored = normalizeSettings(null);
    if (withSecrets) {
      stored = mergeSettingsSave(stored, { secretWords: { yesWord: YES, noWord: NO } });
    }
    const executed: string[] = [];
    let n = 0;
    const chats = {
      store: new Map<string, { id: string; turns: { role: string; text: string }[] }>(),
      get(id: string) { return this.store.get(id) || null; },
      create() { const id = `chat${++n}`; this.store.set(id, { id, turns: [] }); return { id }; },
      append(id: string | null, user: string, reply: string) {
        if (!id || !this.store.has(id)) id = this.create().id;
        this.store.get(id)!.turns.push(
          { role: "user", text: user }, { role: "assistant", text: reply });
        return { id };
      },
    };
    const server = serverMod.createKelikDesktopServer(
      { voiceInterfaceHtml, createVoiceSession, handleVoiceUtterance,
        answerVoicePermission, pendingPermissionCard },
      "test",
      (plan: { kind: string }) => { executed.push(plan.kind);
        return { ok: true, message: `done ${plan.kind}` }; },
      { chats, settings: {
        load: () => stored,
        save: (next: unknown) => { stored = normalizeSettings(next); return stored; },
      } },
    );
    const base = await serverMod.listenLocal(server);
    const post = async (path: string, body: unknown) => {
      const r = await fetch(`${base}${path}`, { method: "POST",
        headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      return { status: r.status, body: await r.json() as Record<string, any> };
    };
    const voice = async (body: unknown) => (await post("api/voice", body)).body;
    return { server, base, post, voice, executed, chats, stored: () => stored };
  }

  it("delete: exact prompt, yes insufficient, secret+file repeat approves, no leak", async () => {
    const h = await harness(true);
    try {
      const pending = await h.voice({ text: "delete the file report.pdf" });
      expect(pending.needsPermission).toBe(true);
      expect(pending.reply).toContain("delete the file report.pdf");
      expect(pending.reply).toContain("secret yes-word");
      expect(pending.reply).toContain('repeat the file name "report.pdf"');
      expect(pending.reply).not.toContain("Say yes to allow");
      const chatId = pending.chatId;

      const yes = await h.voice({ text: "yes", chatId });
      expect(yes.needsPermission).toBe(true);
      expect(yes.readyToRun).toBe(false);
      expect(yes.secretApproval.attemptsLeft).toBe(2);
      expect(h.executed).toEqual([]);

      const secretOnly = await h.voice({ text: YES, chatId });
      expect(secretOnly.needsPermission).toBe(true);
      expect(secretOnly.secretApproval.needsRepeat).toBe(true);
      expect(JSON.stringify(secretOnly)).not.toContain(YES);

      const approved = await h.voice({ text: `${YES} report`, chatId });
      expect(approved.readyToRun).toBe(true);
      expect(h.executed).toEqual(["delete-file"]);
      expect(JSON.stringify(approved)).not.toContain(YES);
      const turns = h.chats.store.get(chatId)!.turns.map((t) => t.text).join("\n");
      expect(turns).not.toContain(YES);
      expect(turns).toContain("[secret]");
    } finally { h.server.close(); }
  });

  it("wrong word x3 stops; secret word after that does nothing", async () => {
    const h = await harness(true);
    try {
      const pending = await h.voice({ text: "publish my website" });
      const chatId = pending.chatId;
      let last: Record<string, any> = {};
      for (const w of ["wrongone", "wrongtwo", "wrongthree"]) {
        last = await h.voice({ text: w, chatId });
      }
      expect(last.needsPermission).toBe(false);
      expect(last.secretApproval.stopped).toBe(true);
      expect(last.reply).toContain("Nothing was done");
      const after = await h.voice({ text: YES, chatId });
      expect(after.readyToRun).toBe(false);
      expect(h.executed).toEqual([]);
      const turns = h.chats.store.get(chatId)!.turns.map((t) => t.text).join("\n");
      expect(turns).not.toContain(YES);
      expect(turns).toContain("[secret]");
    } finally { h.server.close(); }
  });

  it("secret no-word denies; payment needs secret + amount repeat", async () => {
    const h = await harness(true);
    try {
      const p1 = await h.voice({ text: "publish my website" });
      const denied = await h.voice({ text: NO, chatId: p1.chatId });
      expect(denied.needsPermission).toBe(false);
      expect(denied.reply).toContain("will not do that");
      expect(JSON.stringify(denied)).not.toContain(NO);

      const p2 = await h.voice({ text: "pay the bill of 500 rupees" });
      expect(p2.needsPermission).toBe(true);
      expect(p2.reply).toContain('repeat the amount "500"');
      const secretOnly = await h.voice({ text: YES, chatId: p2.chatId });
      expect(secretOnly.secretApproval.needsRepeat).toBe(true);
      const approved = await h.voice({ text: `${YES} 500`, chatId: p2.chatId });
      expect(approved.readyToRun).toBe(true);
      expect(h.executed).toEqual(["make-payment"]);
    } finally { h.server.close(); }
  });

  it("Allow button unchanged; fresh command supersedes pending", async () => {
    const h = await harness(true);
    try {
      const p1 = await h.voice({ text: "publish my website" });
      const button = await h.voice({ answer: "once", chatId: p1.chatId });
      expect(button.readyToRun).toBe(true);
      const p2 = await h.voice({ text: "publish my website" });
      const fresh = await h.voice(
        { text: "open youtube and play pasoori song please", chatId: p2.chatId });
      expect(fresh.plan.kind).toBe("play-song");
      expect(fresh.needsPermission).toBe(false);
    } finally { h.server.close(); }
  });

  it("settings API: set, GET redacted, change without current refused", async () => {
    const h = await harness(false);
    try {
      const set = await h.post("api/settings",
        { secretWords: { yesWord: YES, noWord: NO } });
      expect(set.status).toBe(200);
      expect(set.body.voiceApproval).toEqual({ wordsSet: true });
      expect(JSON.stringify(set.body)).not.toContain(YES);
      expect(JSON.stringify(h.stored())).not.toContain(YES);
      const got = await (await fetch(`${h.base}api/settings`)).json() as Record<string, any>;
      expect(got.voiceApproval).toEqual({ wordsSet: true });
      expect(JSON.stringify(got)).not.toContain(h.stored().secretWords!.yes.hash);
      const refused = await h.post("api/settings",
        { secretWords: { yesWord: "eaglecrest", noWord: "harborbell" } });
      expect(refused.status).toBe(400);
      expect(refused.body.error).toContain("current secret word");
      const changed = await h.post("api/settings",
        { secretWords: { yesWord: "eaglecrest", noWord: "harborbell", currentWord: YES } });
      expect(changed.status).toBe(200);
      expect(changed.body.voiceApproval).toEqual({ wordsSet: true });
    } finally { h.server.close(); }
  });

  it("no secret words set: existing yes approval flow unchanged", async () => {
    const h = await harness(false);
    try {
      const pending = await h.voice({ text: "publish my website" });
      expect(pending.needsPermission).toBe(true);
      expect(pending.reply).toContain("Say yes to allow");
      expect(pending.reply).not.toContain("secret yes-word");
      const yes = await h.voice({ text: "yes", chatId: pending.chatId });
      expect(yes.readyToRun).toBe(true);
      expect(h.executed).toEqual(["publish"]);
    } finally { h.server.close(); }
  });
});
