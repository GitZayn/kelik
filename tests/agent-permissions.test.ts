import { describe, expect, it } from "vitest";
import {
  activeGrants, classifyAction, consumeGrant, createPolicy, denyPermission,
  grantPermission, guardAction, parsePolicy, permissionPrompt,
  requestPermission, revokePermission, serializePolicy,
} from "../src/agent/permissions.js";

const T = 1_700_000_000_000;

describe("PC-use permissions", () => {
  it("nothing is allowed by default — approval is required with a plain prompt", () => {
    const { decision } = requestPermission(createPolicy(), { scope: "pc.mouse", reason: "Click Publish in Studio" }, T);
    expect(decision.decision).toBe("needs-approval");
    expect(decision.risk).toBe("high");
    expect(decision.prompt).toContain("Move and click your mouse");
    expect(decision.prompt).toContain("Click Publish in Studio");
  });

  it("a reason is mandatory — no silent PC use", () => {
    expect(() => requestPermission(createPolicy(), { scope: "files.read", reason: " " }, T)).toThrow(TypeError);
  });

  it("grant once allows once, then needs approval again", () => {
    const { policy, grant } = grantPermission(createPolicy(), "terminal.run", { duration: "once", now: T });
    const first = requestPermission(policy, { scope: "terminal.run", reason: "Run the build" }, T + 1);
    expect(first.decision.decision).toBe("allowed");
    const spent = consumeGrant(first.policy, grant.id, T + 2);
    const second = requestPermission(spent, { scope: "terminal.run", reason: "Run it again" }, T + 3);
    expect(second.decision.decision).toBe("needs-approval");
  });

  it("timed grants expire; session grants stay", () => {
    const timed = grantPermission(createPolicy(), "files.read", { duration: "timed", minutes: 30, now: T }).policy;
    expect(requestPermission(timed, { scope: "files.read", reason: "Read the brief" }, T + 29 * 60_000).decision.decision).toBe("allowed");
    expect(requestPermission(timed, { scope: "files.read", reason: "Read the brief" }, T + 31 * 60_000).decision.decision).toBe("needs-approval");
    const session = grantPermission(createPolicy(), "files.read", { duration: "session", now: T }).policy;
    expect(activeGrants(session, T + 999 * 60_000)).toHaveLength(1);
  });

  it("grants can be limited to one target and one task", () => {
    const { policy } = grantPermission(createPolicy(), "files.write", { duration: "always", target: "D:/sites/my", taskId: "t1", now: T });
    expect(requestPermission(policy, { scope: "files.write", reason: "Save page", target: "D:/sites/my", taskId: "t1" }, T).decision.decision).toBe("allowed");
    expect(requestPermission(policy, { scope: "files.write", reason: "Save page", target: "D:/other", taskId: "t1" }, T).decision.decision).toBe("needs-approval");
    expect(requestPermission(policy, { scope: "files.write", reason: "Save page", target: "D:/sites/my", taskId: "t2" }, T).decision.decision).toBe("needs-approval");
  });

  it("denial beats grants until the user grants again", () => {
    let policy = grantPermission(createPolicy(), "pc.screen.view", { duration: "always", now: T }).policy;
    policy = denyPermission(policy, "pc.screen.view", T + 1);
    expect(requestPermission(policy, { scope: "pc.screen.view", reason: "Check the layout" }, T + 2).decision.decision).toBe("denied");
    policy = grantPermission(policy, "pc.screen.view", { duration: "session", now: T + 3 }).policy;
    expect(requestPermission(policy, { scope: "pc.screen.view", reason: "Check the layout" }, T + 4).decision.decision).toBe("allowed");
  });

  it("revoke removes grants and everything is audited", () => {
    const { policy, grant } = grantPermission(createPolicy(), "browser.use", { duration: "always", now: T });
    const revoked = revokePermission(policy, grant.id, T + 1);
    expect(activeGrants(revoked, T + 2)).toHaveLength(0);
    const events = revoked.audit.map((a) => a.event);
    expect(events).toContain("granted");
    expect(events).toContain("revoked");
  });

  it("classifyAction maps actions to scopes and risks", () => {
    expect(classifyAction("delete the old folder").scope).toBe("files.delete");
    expect(classifyAction("npm publish the package").scope).toBe("publish.deploy");
    expect(classifyAction("take a screenshot").scope).toBe("pc.screen.view");
    expect(classifyAction("click the Save button").scope).toBe("pc.mouse");
    expect(classifyAction("do something vague").risk).toBe("critical");
  });

  it("guardAction blocks until granted", () => {
    const blocked = guardAction(createPolicy(), "run terminal command npm test", { now: T });
    expect(blocked.decision.decision).toBe("needs-approval");
    const granted = grantPermission(blocked.policy, "terminal.run", { duration: "session", now: T }).policy;
    const allowed = guardAction(granted, "run terminal command npm test", { now: T + 1 });
    expect(allowed.decision.decision).toBe("allowed");
  });

  it("policy serializes and parses back, dropping junk", () => {
    const { policy } = grantPermission(createPolicy(), "files.read", { duration: "always", now: T });
    const back = parsePolicy(serializePolicy(policy));
    expect(back.grants).toHaveLength(1);
    expect(back.grants[0]?.scope).toBe("files.read");
    const junk = parsePolicy(JSON.stringify({ grants: [{ id: "x", scope: "root.shell" }], denied: ["nope"] }));
    expect(junk.grants).toHaveLength(0);
    expect(junk.denied).toHaveLength(0);
  });

  it("critical prompts carry the extra warning", () => {
    expect(permissionPrompt({ scope: "files.delete", reason: "Clean old exports" })).toContain("change or remove");
  });
});

import { callTool } from "../src/mcp/tools.js";

describe("MCP kelik_agent + kelik_permission", () => {
  it("permission guard denies by default, allows after grant, policy round-trips", async () => {
    const blocked = await callTool("kelik_permission", { action: "guard", text: "click the Publish button" });
    expect((blocked.data.decision as { decision: string }).decision).toBe("needs-approval");
    const granted = await callTool("kelik_permission", { action: "grant", policy: blocked.data.policy, scope: "pc.mouse", duration: "session" });
    const allowed = await callTool("kelik_permission", { action: "guard", policy: granted.data.policy, text: "click the Publish button" });
    expect((allowed.data.decision as { decision: string }).decision).toBe("allowed");
  });

  it("agent index + plan work over a file map", async () => {
    const files = { "index.html": "<h1>Hi</h1>", "app.js": "function book() {}" };
    const idx = await callTool("kelik_agent", { action: "index", files });
    expect(idx.data.ok).toBe(true);
    const plan = await callTool("kelik_agent", { action: "plan", files, task: "Add booking system" });
    expect(Array.isArray(plan.data.tasks)).toBe(true);
    expect((plan.data.tasks as unknown[]).length).toBeGreaterThan(2);
  });
});
