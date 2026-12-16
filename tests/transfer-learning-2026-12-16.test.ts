import { describe, expect, it } from "vitest";
import {
  abstractTransferPrinciple, BUILT_IN_TRANSFER_PRINCIPLES, buildTransferPlan,
  defaultTransferStore, describeTransferPlan, detectTransferDomain,
  detectTransferPatterns, findTransferPrinciples, isTransferLearningAsk,
  learnTransferPrinciple, normalizeTransferStore, transferForProblem,
  transferGuidance, TRANSFER_LIMITS,
} from "../src/agent/transfer-learning.js";
import { goalWithContext } from "../src/agent/conversation.js";

describe("transfer learning: one field's knowledge, brand-new field's problem (Zain 2026-12-16)", () => {
  it("library spans many fields, not only websites, and every principle states where it breaks", () => {
    const domains = new Set(BUILT_IN_TRANSFER_PRINCIPLES.map((p) => p.sourceDomain));
    for (const d of ["physics", "software", "business", "design", "cooking", "sport", "biology", "engineering", "education"]) {
      expect(domains.has(d as never)).toBe(true);
    }
    expect(new Set(BUILT_IN_TRANSFER_PRINCIPLES.map((p) => p.id)).size)
      .toBe(BUILT_IN_TRANSFER_PRINCIPLES.length);
    for (const p of BUILT_IN_TRANSFER_PRINCIPLES) {
      expect(p.breaksWhen.length).toBeGreaterThan(0);
      expect(p.cues.length).toBeGreaterThan(0);
      expect(p.mappingHints.length).toBeGreaterThan(0);
      expect(p.builtIn).toBe(true); // labelled built-in, never claimed as lived experience
    }
    expect(TRANSFER_LIMITS.join(" ")).toMatch(/not neural-network training/i);
    expect(TRANSFER_LIMITS.join(" ")).toMatch(/hypothesis to test, never proof/i);
  });

  it("physics bottleneck transfers to a business approval queue, with mapping + breaks + verify", () => {
    const problem = "My agency clients are waiting, everything is slow because one person must approve every design, delay har jagah hai";
    const { plan, honestNote } = transferForProblem(problem);
    expect(plan).not.toBeNull();
    expect(plan!.suggestion.isTransfer).toBe(true);
    expect(plan!.suggestion.principle.sourceDomain).toBe("physics");
    expect(plan!.suggestion.targetDomain).toBe("business");
    expect(plan!.suggestion.principle.pattern).toBe("bottleneck");
    expect(honestNote).toMatch(/Cross-domain transfer: physics → business/);
    expect(plan!.mapping.length).toBeGreaterThan(0);
    expect(plan!.mapping[0].playsRoleOf).toMatch(/waits on/);
    expect(plan!.breaksWhere.join(" ")).toMatch(/People are not water/);
    expect(plan!.verdict).toBe("try");
    expect(plan!.verify).toMatch(/small test first/i);
    expect(describeTransferPlan(plan!, "roman-urdu")).toMatch(/analogy hai, saboot nahi/);
  });

  it("software caching transfers to teaching; business compounding to learning a skill", () => {
    const teach = transferForProblem("Students ask the same question again and again, bar bar wahi jawab likhna parta hai");
    expect(teach.plan!.suggestion.principle.pattern).toBe("caching-reuse");
    expect(teach.plan!.suggestion.principle.sourceDomain).toBe("software");
    expect(teach.plan!.suggestion.targetDomain).toBe("education");
    expect(teach.plan!.suggestion.isTransfer).toBe(true);

    const grow = transferForProblem("Design seekh raha hun, roz thoda practice karta hun lekin growth slow hai, long term consistent rehna hai");
    expect(grow.plan!.suggestion.principle.pattern).toBe("compounding");
    expect(grow.plan!.suggestion.isTransfer).toBe(true);
  });

  it("design hierarchy transfers to a business presentation; cooking preparation to a software launch", () => {
    const pres = transferForProblem("My business presentation slides mein important point samajh nahi aata clients ko");
    expect(pres.plan!.suggestion.principle.pattern).toBe("hierarchy");
    expect(pres.plan!.suggestion.principle.sourceDomain).toBe("design");
    expect(pres.plan!.suggestion.targetDomain).toBe("business");

    const launch = transferForProblem("Software launch day par last minute panic hota hai, prepare checklist chahiye");
    expect(launch.plan!.suggestion.principle.pattern).toBe("preparation");
    expect(launch.plan!.suggestion.principle.sourceDomain).toBe("cooking");
    expect(launch.plan!.suggestion.targetDomain).toBe("software");
  });

  it("same-field match is labelled ordinary recall, never dressed up as transfer", () => {
    const { plan, honestNote } = transferForProblem("Our app recomputes the same question again and again, bar bar");
    expect(plan).not.toBeNull();
    expect(plan!.suggestion.isTransfer).toBe(false);
    expect(honestNote).toMatch(/ordinary recall, not transfer/);
    expect(plan!.confidence).toBeLessThanOrEqual(0.6);
  });

  it("negative transfer guard: word similarity without shared structure forces no analogy", () => {
    const { plan, honestNote } = transferForProblem("Tell me about water pipes and temperature sensors in my house");
    expect(plan).toBeNull();
    expect(honestNote).toMatch(/will not force an analogy/);
    expect(findTransferPrinciples("the and of to in")).toEqual([]);
    expect(transferForProblem("").plan).toBeNull();
  });

  it("high-stakes fields: analogy may only form questions, never advice to act on", () => {
    const { plan } = transferForProblem("Patient health problem: doctor approval slow hai, waiting delay for medicine");
    expect(plan).not.toBeNull();
    expect(plan!.suggestion.targetDomain).toBe("health");
    expect(plan!.verdict).toBe("questions-only");
    expect(plan!.confidence).toBeLessThanOrEqual(0.35);
    expect(plan!.adaptedSteps.join(" ")).toMatch(/qualified professional/);
    expect(plan!.adaptedSteps.join(" ")).toMatch(/Do not act on the analogy/);
    expect(plan!.verify).toMatch(/qualified source/);
    expect(describeTransferPlan(plan!)).toMatch(/not as advice/);
  });

  it("abstraction strips domain nouns and keeps structure; unknown structure is not invented", () => {
    const abs = abstractTransferPrinciple(
      "In physics, water pressure flow is slow where the pipe is narrow, everything waiting behind it",
      "physics",
    );
    expect(abs.pattern).toBe("bottleneck");
    expect(abs.abstractPrinciple).toMatch(/narrowest point/);
    expect(abs.stripped).toContain("physics");
    expect(abs.stripped).toContain("pressure");

    const none = abstractTransferPrinciple("The moon is beautiful tonight", "physics");
    expect(none.pattern).toBeNull();
    expect(none.honestNote).toMatch(/will not invent a principle/);
  });

  it("taught principles need consent + approval, then transfer into a new field", () => {
    const teach = {
      name: "Chef tasting",
      sourceDomain: "cooking" as const,
      observation: "In cooking we test both versions and compare which is better before serving",
    };
    expect(learnTransferPrinciple(defaultTransferStore(), teach, { approved: true }).learned).toBe(false);
    const consented = { consent: true, principles: [] };
    expect(learnTransferPrinciple(consented, teach, { approved: false }).learned).toBe(false);

    const { store, learned, principle } = learnTransferPrinciple(consented, teach, { approved: true, at: 7 });
    expect(learned).toBe(true);
    expect(principle!.builtIn).toBe(false);
    expect(principle!.pattern).toBe("experimentation");

    const found = findTransferPrinciples(
      "Clients ke liye which is better, test karke compare karna hai konsa behtar hai",
      { store, limit: 3 },
    );
    const taught = found.find((s) => s.principle.id === principle!.id);
    expect(taught).toBeDefined();
    expect(taught!.isTransfer).toBe(true);
    expect(taught!.targetDomain).toBe("business");

    // Garbage in the store is normalised away, limits always present.
    const norm = normalizeTransferStore({ consent: true, principles: [{ name: "x" }, null, { name: "ok", principle: "p" }] });
    expect(norm.principles).toHaveLength(1);
    expect(norm.principles[0].breaksWhen.length).toBeGreaterThan(0);
    expect(normalizeTransferStore(null).consent).toBe(false);
  });

  it("domain + pattern detection is inspectable", () => {
    expect(detectTransferDomain("physics force and gravity").domain).toBe("physics");
    expect(detectTransferDomain("mera karobar, gahak nahi aa rahe").domain).toBe("business");
    expect(detectTransferDomain("hello there").domain).toBe("unknown");
    const hits = detectTransferPatterns("sab kaam ek par hai, one person overloaded, burnout ho raha hai");
    expect(hits[0].pattern).toBe("load-balancing");
    expect(hits[0].cues.length).toBeGreaterThan(1);
  });

  it("guidance fires only on transfer asks; ordinary commands unchanged", () => {
    expect(isTransferLearningAsk("physics se seekh kar business ka masla hal karo, stuck hun")).toBe(true);
    expect(isTransferLearningAsk("open youtube and play jhol song")).toBe(false);
    expect(transferGuidance("open youtube and play jhol song")).toBe("");
    const guidance = transferGuidance("transfer learning: physics se seekh kar agency clients ki waiting delay khatam karo, one person approval slow hai");
    expect(guidance).toMatch(/Transfer learning:/);
    expect(guidance).toMatch(/where the analogy breaks/);

    const goal = goalWithContext("transfer learning use karo, stuck hun naye masle par", undefined);
    expect(goal).toMatch(/Transfer learning:/);
    const ordinary = goalWithContext("open youtube and play jhol song", undefined);
    expect(ordinary).not.toMatch(/Transfer learning:/);
  });

  it("plan builder caps confidence and always carries breaks + a verify check", () => {
    const [s] = findTransferPrinciples("agency clients waiting slow one person approval delay");
    const plan = buildTransferPlan("agency clients waiting slow one person approval delay", s);
    expect(plan.confidence).toBeGreaterThan(0);
    expect(plan.confidence).toBeLessThanOrEqual(1);
    expect(plan.breaksWhere.length).toBeGreaterThan(0);
    expect(plan.verify.length).toBeGreaterThan(0);
    expect(plan.adaptedSteps.join(" ")).toMatch(/smallest scale/);
  });
});
