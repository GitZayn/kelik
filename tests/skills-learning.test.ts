import { describe, it, expect } from "vitest";
// @ts-ignore - CommonJS desktop module
import skillsModule from "../desktop/skills.cjs";
// @ts-ignore
import learned from "../desktop/learned-solutions.cjs";
import * as fs from "node:fs";
import * as path from "node:path";

const { createSkills, memoryStore, parseSkillCommand, handleSkillCommand } = skillsModule as any;

function fresh() {
  const library = learned.createLibrary({ store: learned.memoryStore() });
  return { skills: createSkills({ store: memoryStore(), library }), library };
}
const task = {
  request: "Vercel kholo aur kelik project kholo",
  plan: { kind: "mouse", target: "kelik", request: "Vercel kholo aur kelik project kholo" },
  execution: { ok: true, verified: true, message: "Kelik project page open, URL verified" },
  steps: ["Open vercel.com", "Click kelik project card", "Verify project page URL"],
  elements: ["kelik project card"],
};

describe("skill learning", () => {
  it("saves a named skill only from a verified completed task", () => {
    const { skills, library } = fresh();
    expect(skills.saveFromVerifiedTask({ ...task, execution: { ok: false } }).saved).toBe(false);
    const r = skills.saveFromVerifiedTask(task);
    expect(r.saved).toBe(true);
    expect(r.skill.name.length).toBeGreaterThan(3);
    expect(r.skill.status).toBe("verified");
    expect(r.skill.proof).toContain("verified");
    expect(r.learnedSaved).toBe(true);
    expect(library.list().length).toBe(1);
  });

  it("never stores personal data or secrets", () => {
    const { skills } = fresh();
    const r = skills.saveFromVerifiedTask({
      ...task,
      steps: ["Type password hunter2 into the form"],
    });
    expect(r.saved).toBe(false);
    expect(skills.list().length).toBe(0);
  });

  it("chat commands list and run, Urdu and English", () => {
    const { skills } = fresh();
    skills.saveFromVerifiedTask({ ...task, name: "Vercel kelik kholo" });
    expect(parseSkillCommand("meri skills dikhao")).toEqual({ action: "list" });
    const list = handleSkillCommand(skills, "meri skills dikhao");
    expect(list.reply).toContain("Vercel kelik kholo");
    const run = handleSkillCommand(skills, "skill chalao Vercel kelik kholo");
    expect(run.action).toBe("run");
    expect(run.plan.kind).toBe("mouse");
    expect(run.plan.__skillProof).toContain("verified");
    expect(handleSkillCommand(skills, "skill chalao nope").action).toBe("run-missing");
  });

  it("rename and delete need approval first", () => {
    const { skills } = fresh();
    skills.saveFromVerifiedTask({ ...task, name: "Vercel kelik kholo" });
    const ask = handleSkillCommand(skills, "skill ka naam badlo Vercel kelik kholo se Mera project");
    expect(ask.needsApproval).toBe(true);
    expect(skills.find("Vercel kelik kholo")).toBeTruthy();
    const done = handleSkillCommand(skills, "skill ka naam badlo Vercel kelik kholo se Mera project", { approved: true });
    expect(done.reply).toContain("Mera project");
    const delAsk = handleSkillCommand(skills, "skill delete Mera project");
    expect(delAsk.needsApproval).toBe(true);
    expect(skills.list().length).toBe(1);
    handleSkillCommand(skills, "skill delete Mera project", { approved: true });
    expect(skills.list().length).toBe(0);
  });

  it("failed skill is marked and relearned from next verified run", () => {
    const { skills } = fresh();
    skills.saveFromVerifiedTask({ ...task, name: "Vercel kelik kholo" });
    const fail = skills.recordRun("Vercel kelik kholo", { ok: false });
    expect(fail.skill.status).toBe("failed");
    const again = skills.saveFromVerifiedTask({ ...task, name: "Vercel kelik kholo" });
    expect(again.relearned).toBe(true);
    expect(again.skill.status).toBe("verified");
    expect(again.skill.failureCount).toBe(1);
  });

  it("guarded skill run needs permission", () => {
    const { skills } = fresh();
    skills.saveFromVerifiedTask({
      request: "Purani file delete karo",
      plan: { kind: "mouse", target: "Delete" },
      execution: { ok: true, verified: true, message: "File deleted, folder verified empty" },
      name: "Purani file delete",
    });
    const r = skills.runPlan("Purani file delete");
    expect(r.needsPermission).toBe(true);
  });

  it("central sharing only with consent + login, masked; candidate until verified", () => {
    const { skills } = fresh();
    skills.saveFromVerifiedTask({ ...task, name: "Vercel kelik kholo" });
    expect(skills.contribution("Vercel kelik kholo", { consent: false, loggedIn: true })).toBeNull();
    expect(skills.contribution("Vercel kelik kholo", { consent: true, loggedIn: false })).toBeNull();
    const payload = skills.contribution("Vercel kelik kholo", { consent: true, loggedIn: true });
    expect(payload.type).toBe("kelik-skill");
    expect(JSON.stringify(payload)).not.toMatch(/@|password/i);
    const cand = skills.addCandidateSkill({
      name: "Doosre user ki skill", steps: ["Open example.com", "Click Start"],
      proof: "Start page visible",
    });
    expect(cand.skill.status).toBe("candidate");
    const promoted = skills.recordRun("Doosre user ki skill", { ok: true, verified: true });
    expect(promoted.skill.status).toBe("verified");
  });

  it("Skills tab + server wiring present, packaged file listed", () => {
    const root = path.join(__dirname, "..");
    const ui = fs.readFileSync(path.join(root, "src/agent/voice-interface.ts"), "utf8");
    expect(ui).toContain('id="tabSkills"');
    expect(ui).toContain("kelikOpenSkills");
    expect(ui).toContain("/api/skills/run");
    const server = fs.readFileSync(path.join(root, "desktop/server.cjs"), "utf8");
    expect(server).toContain("/api/skills");
    expect(server).toContain("saveFromVerifiedTask");
    expect(server).toContain("handleSkillCommand");
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "desktop/package.json"), "utf8"));
    expect(JSON.stringify(pkg)).toContain("skills.cjs");
  });
});
