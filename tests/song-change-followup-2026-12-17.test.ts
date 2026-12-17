// Zain PC 2026-12-17 screenshot: Pasoori playing, then
// "song change kardo" -> "Which song would you like to play
// instead?", "dilan teer bijan" -> "Please tell me the song
// name you want to play.", "dilan teer bijan song" -> fail.
// A bare song name in song context IS the answer: play it.
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import {
  createVoiceSession, handleVoiceUtterance, isEverydayCommand,
  parseVoiceIntent, songNameFollowUp,
} from "../src/agent/voice-interface.js";

const requireHere = createRequire(import.meta.url);
const { createKelikDesktopServer } = requireHere("../desktop/server.cjs") as {
  createKelikDesktopServer: (...args: unknown[]) => import("node:http").Server;
};

describe("song change kardo + bare-name follow-up", () => {
  it.each(["song change kardo", "change song kardo", "song change karo", "gaana badal kardo"])(
    "%s is next-song on the current page, everyday (never brain)", (t) => {
      const plan = parseVoiceIntent(t);
      expect(plan.kind).toBe("mouse");
      expect(plan.target).toBe("next song");
      expect(isEverydayCommand(t)).toBe(true);
    });

  it("exact screenshot sequence: name only plays that song", () => {
    let session = createVoiceSession();
    let turn = handleVoiceUtterance(session, "YouTube kholo aur Pasoori gana chalao");
    session = turn.session;
    expect(turn.plan.kind).toBe("play-song");

    turn = handleVoiceUtterance(session, "song change kardo");
    session = turn.session;
    expect(turn.plan).toMatchObject({ kind: "mouse", target: "next song" });
    expect(turn.readyToRun).toBe(true);

    turn = handleVoiceUtterance(session, "dilan teer bijan");
    session = turn.session;
    expect(turn.plan).toMatchObject({ kind: "play-song", target: "dilan teer bijan" });
    expect(turn.readyToRun).toBe(true);
    expect(turn.reply).toContain("dilan teer bijan");

    // Name + "song" suffix strips to the name, still plays.
    turn = handleVoiceUtterance(session, "dilan teer bijan song");
    expect(turn.plan).toMatchObject({ kind: "play-song", target: "dilan teer bijan" });
    expect(turn.readyToRun).toBe(true);
  });

  it("brain asked 'which song?' (chat history only): name only plays", () => {
    const session = createVoiceSession();
    const turns = [
      { role: "user", text: "song change kardo" },
      { role: "agent", text: "Which song would you like to play instead?" },
    ];
    expect(songNameFollowUp(session, "dilan teer bijan", turns)).toBe("dilan teer bijan");
    const turn = handleVoiceUtterance(session, "dilan teer bijan", Date.now(), turns);
    expect(turn.plan).toMatchObject({ kind: "play-song", target: "dilan teer bijan" });
    expect(turn.readyToRun).toBe(true);
  });

  it("no song context: a bare name is not hijacked into a song", () => {
    const session = createVoiceSession();
    expect(songNameFollowUp(session, "dilan teer bijan")).toBeNull();
    const turn = handleVoiceUtterance(session, "dilan teer bijan");
    expect(turn.plan.kind).not.toBe("play-song");
  });

  it("real commands/questions in song context are not swallowed", () => {
    let session = createVoiceSession();
    session = handleVoiceUtterance(session, "YouTube kholo aur Pasoori gana chalao").session;
    expect(songNameFollowUp(session, "open chrome")).toBeNull();
    expect(songNameFollowUp(session, "kya haal hai")).toBeNull();
    expect(songNameFollowUp(session, "stop")).toBeNull();
    expect(handleVoiceUtterance(session, "open chrome").plan.kind).not.toBe("play-song");
  });

  it("server: bare name after 'which song?' bypasses the model brain and executes play-song", async () => {
    const voice = await import("../src/agent/voice-interface.js");
    const executed: { kind: string; target?: string }[] = [];
    let brainCalls = 0;
    // Chat history where the brain already asked which song.
    const turns = [
      { role: "user", text: "YouTube kholo aur Pasoori gana chalao" },
      { role: "agent", text: "Playing Mix - Pasoori on YouTube now. (in your Chrome)" },
      { role: "user", text: "song change kardo" },
      { role: "agent", text: "Which song would you like to play instead?" },
    ];
    const chats = {
      get: (id: string) => (id === "chat-1" ? { id, turns } : null),
      create: () => ({ id: "chat-1", turns }),
      append: (_id: string, user: string, agent: string) => {
        turns.push({ role: "user", text: user }, { role: "agent", text: agent });
        return { id: "chat-1", turns };
      },
    };
    const server = createKelikDesktopServer(voice, "test",
      async (plan: { kind: string; target?: string }) => {
        executed.push(plan);
        return { ok: true, message: `Playing ${plan.target} on YouTube now.` };
      },
      {
        chats,
        runAgent: async () => { brainCalls += 1; return { handled: true, ok: true, message: "Please tell me the song name you want to play.", steps: [] }; },
      });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.address() as { port: number }).port;
    try {
      const res = await (await fetch(`http://127.0.0.1:${port}/api/voice`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: "dilan teer bijan", chatId: "chat-1" }),
      })).json() as Record<string, any>;
      expect(brainCalls).toBe(0);
      expect(executed).toHaveLength(1);
      expect(executed[0]).toMatchObject({ kind: "play-song", target: "dilan teer bijan" });
      expect(res.plan).toMatchObject({ kind: "play-song", target: "dilan teer bijan" });
      expect(res.reply).toContain("dilan teer bijan");
      expect(res.reply).not.toContain("Please tell me the song name");
    } finally { server.close(); }
  });
});
