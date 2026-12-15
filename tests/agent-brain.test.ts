/**
 * Real agent (3.20.41): model brain + screen + mouse/keyboard,
 * not shortcuts. Plus the AGENT language construct.
 */
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { compile } from "../src/compiler.js";
import {
  agentSafetyBlock, buildModelRequest, extractModelText, modelConfig,
  parseAgentAction, runKelikAgent, runKelikAgentTask, shouldUseBrain,
  type AgentAction, type AgentHost,
} from "../src/agent/brain.js";
import { normalizeSettings } from "../src/agent/settings.js";

const require = createRequire(import.meta.url);
const { executeAgentAction, sendKeysFor } = require("../desktop/agent-host.cjs") as {
  executeAgentAction: (a: AgentAction, deps: Record<string, unknown>) => Promise<{ ok: boolean; message: string }>;
  sendKeysFor: (combo: string) => string | null;
};

const settings = (provider: string, apiKey = "test-key-123456") =>
  normalizeSettings({ model: { provider, name: "", apiKey } });

function fakeModel(replies: string[]) {
  const calls: { url: string; body: string }[] = [];
  let i = 0;
  const fetchImpl = async (url: string, init: { body: string }) => {
    calls.push({ url, body: init.body });
    const text = replies[Math.min(i++, replies.length - 1)] as string;
    return {
      ok: true, status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }),
      text: async () => text,
    };
  };
  return { calls, fetchImpl: fetchImpl as never };
}

function fakeHost() {
  const acted: AgentAction[] = [];
  let shots = 0;
  const host: AgentHost = {
    screenshot: async () => { shots++; return { base64: "aGVsbG8=", mimeType: "image/png", width: 1280, height: 720 }; },
    act: async (a) => { acted.push(a); return { ok: true, message: `did ${a.tool}` }; },
  };
  return { host, acted, shots: () => shots };
}

describe("model brain config", () => {
  it("free providers resolve with vision defaults; no key = no brain", () => {
    expect(modelConfig(settings("google"))?.provider).toBe("gemini");
    expect(modelConfig(settings("google"))?.name).toContain("gemini");
    expect(modelConfig(settings("groq"))?.baseUrl).toContain("groq.com");
    expect(modelConfig(settings("ollama", ""))?.provider).toBe("ollama");
    expect(modelConfig(normalizeSettings(null))).toBeNull();
    expect(modelConfig(settings("gemini", ""))).toBeNull();
  });

  it("greetings stay instant, tasks go to the brain", () => {
    expect(shouldUseBrain("hello")).toBe(false);
    expect(shouldUseBrain("Kelik, open YouTube and play Pasoori")).toBe(true);
    expect(shouldUseBrain("book a table for Friday")).toBe(true);
  });

  it("builds provider requests with the screenshot attached", () => {
    const shot = { base64: "aGVsbG8=", mimeType: "image/png", width: 1280, height: 720 };
    const gem = buildModelRequest(modelConfig(settings("gemini"))!, { goal: "x", history: [], screenshot: shot });
    expect(gem.url).toContain("generativelanguage.googleapis.com");
    expect(JSON.stringify(gem.body)).toContain("inlineData");
    const groq = buildModelRequest(modelConfig(settings("groq"))!, { goal: "x", history: [], screenshot: shot });
    expect(groq.url).toContain("api.groq.com");
    expect(JSON.stringify(groq.body)).toContain("image_url");
    expect(extractModelText("gemini", { candidates: [{ content: { parts: [{ text: "{}" }] } }] })).toBe("{}");
    expect(extractModelText("groq", { choices: [{ message: { content: "{}" } }] })).toBe("{}");
  });
});

describe("agent loop", () => {
  it("looks, acts, checks, finishes — not a shortcut", async () => {
    const model = fakeModel([
      '{"tool":"open_url","target":"youtube.com","say":"Opening YouTube"}',
      '{"tool":"click","x":500,"y":400}',
      '{"tool":"type","text":"Pasoori"}',
      '{"tool":"key","text":"enter"}',
      '{"tool":"done","text":"Pasoori is playing."}',
    ]);
    const { host, acted, shots } = fakeHost();
    const result = await runKelikAgent("play Pasoori on YouTube", settings("gemini"), host, { fetchImpl: model.fetchImpl });
    expect(result.handled).toBe(true);
    expect(result.ok).toBe(true);
    expect(result.message).toContain("Pasoori is playing");
    expect(acted.map((a) => a.tool)).toEqual(["open_url", "click", "type", "key"]);
    expect(shots()).toBeGreaterThanOrEqual(5);
    expect(model.calls[0]?.body).toContain("inlineData");
    expect(model.calls[1]?.body).toContain("Step 1");
  });

  it("no model = honest no-model, never shortcut pretending", async () => {
    const { host } = fakeHost();
    const result = await runKelikAgent("book a table", normalizeSettings(null), host);
    expect(result.handled).toBe(false);
    expect(result.reason).toBe("no-model");
    expect(result.message).toContain("add a free model key");
    expect(result.message).not.toMatch(/Gemini|Groq|Brain:/);
  });

  it("risky steps need one yes; passwords are never typed", async () => {
    const model = fakeModel(['{"tool":"delete_file","target":"notes.txt"}']);
    const { host, acted } = fakeHost();
    const refused = await runKelikAgent("delete notes", settings("gemini"), host, { fetchImpl: model.fetchImpl });
    expect(refused.ok).toBe(false);
    expect(acted).toEqual([]);
    expect(agentSafetyBlock({ tool: "type", text: "my password is hunter2" })).toContain("never types passwords");
    expect(agentSafetyBlock({ tool: "run_command", text: "format c:" })).toContain("will not run");
    expect(parseAgentAction('```json {"tool":"click","x":1500,"y":-5} ```')).toMatchObject({ tool: "click", x: 1000, y: 0 });
    expect(parseAgentAction('{"tool":"pay","x":1}')).toBeNull();
  });

  it("declared AGENT task limits tools and steps", async () => {
    const model = fakeModel([
      '{"tool":"run_command","text":"echo hi"}',
      '{"tool":"done","text":"Finished within limits."}',
    ]);
    const { host, acted } = fakeHost();
    const result = await runKelikAgentTask(
      { name: "t", goal: "do the thing", allow: ["click", "type"], maxSteps: 5, confirm: "risky" },
      settings("gemini"), host, { fetchImpl: model.fetchImpl },
    );
    expect(result.ok).toBe(true);
    expect(acted).toEqual([]);
    expect(result.steps[0]?.message).toContain("not allowed for this task");
  });
});

describe("agent hands (desktop host)", () => {
  function winDeps() {
    const ran: string[] = [];
    return {
      ran, platform: "win32",
      execFile: (file: string, args: string[], _o: unknown, cb: (e: Error | null, out: string, err: string) => void) => {
        ran.push(`${file} ${args.join(" ")}`);
        cb(null, "", "");
      },
      openExternal: async () => {},
      showMessage: () => {},
    };
  }

  it("glides the mouse to relative coordinates and clicks", async () => {
    const d = winDeps();
    const r = await executeAgentAction({ tool: "click", x: 500, y: 250 }, d);
    expect(r.ok).toBe(true);
    const script = Buffer.from(d.ran[0]?.split(" ").pop() as string, "base64").toString("utf16le");
    expect(script).toContain("Move-KelikMouse");
    expect(script).toContain("KelikX 500");
    expect(script).toContain("mouse_event");
  });

  it("types and presses key combos", async () => {
    const d = winDeps();
    expect((await executeAgentAction({ tool: "type", text: "hello (world)" }, d)).ok).toBe(true);
    expect(sendKeysFor("ctrl+l")).toBe("^l");
    expect(sendKeysFor("alt+tab")).toBe("%{TAB}");
    expect(sendKeysFor("enter")).toBe("{ENTER}");
    expect(sendKeysFor("win+d")).toBeNull();
  });
});

describe("AGENT language construct", () => {
  const page = (body: string) => [
    'PAGE "T"', "HEAD", '    TITLE "T"', "END HEAD", "BODY",
    "    MAIN", body, "    END", "END BODY", "END PAGE", "",
  ].join("\n");
  const agent = (lines: string) => page(`        AGENT "book-table"\n${lines}\n        END AGENT`);

  it("compiles to a labelled card with a machine-readable task", () => {
    const result = compile(agent([
      '            GOAL "Book a table for two on Friday"',
      '            ALLOW "look,click,type,key,open_url"',
      '            MAXSTEPS "20"',
      '            LABEL "Book with Kelik"',
    ].join("\n")));
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain('data-kelik-agent="book-table"');
    expect(result.html).toContain("Book with Kelik: Book a table for two on Friday");
    expect(result.html).toContain('"maxSteps":20');
  });

  it("refuses payment/login tools, bad steps and missing goal (KL3185)", () => {
    const bad = compile(agent('            GOAL "Pay the bill"\n            ALLOW "click,payment"'));
    expect(bad.diagnostics.some((d) => d.code === "KL3185" && d.message.includes("never pays"))).toBe(true);
    const steps = compile(agent('            GOAL "x"\n            MAXSTEPS "99"'));
    expect(steps.diagnostics.some((d) => d.code === "KL3185")).toBe(true);
    const noGoal = compile(agent('            ALLOW "click"'));
    expect(noGoal.diagnostics.some((d) => d.code === "KL3185" && d.message.includes("no GOAL"))).toBe(true);
    const never = compile(agent('            GOAL "x"\n            CONFIRM "never"'));
    expect(never.diagnostics.some((d) => d.code === "KL3185")).toBe(true);
  });
});
