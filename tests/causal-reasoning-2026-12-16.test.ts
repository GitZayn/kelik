import { describe, expect, it } from "vitest";
import {
  assessCausalAction,
  assessCausalClaim,
  causalPath,
  causalReasoningReply,
  evaluateLogicArgument,
  isCausalReasoningQuestion,
} from "../src/agent/causal-reasoning.js";
import { AGENT_SYSTEM_PROMPT } from "../src/agent/brain.js";
import { goalWithContext } from "../src/agent/conversation.js";
import { isEverydayCommand, parseVoiceIntent } from "../src/agent/voice-interface.js";

describe("causal logic + common sense (Zain 2026-12-16)", () => {
  it("correlation alone is insufficient, even when repeated", () => {
    const a = assessCausalClaim("umbrella sales", "rain", {
      temporalOrder: true,
      repeated: true,
      correlationOnly: true,
      confounders: ["rainy weather makes people buy umbrellas"],
    });
    expect(a.verdict).toBe("insufficient");
    expect(a.reasons.join(" ")).toMatch(/correlation/i);
    expect(a.nextCheck).toMatch(/possible common cause/);
  });

  it("mechanism + counterfactual + intervention can support a claim", () => {
    const a = assessCausalClaim("removing oxygen", "the fire going out", {
      temporalOrder: true,
      mechanism: "burning needs oxygen to continue",
      counterfactual: "with oxygen restored and fuel/heat present, burning can resume",
      intervention: true,
      repeated: true,
    });
    expect(a.verdict).toBe("supported");
    expect(a.strength).toBeGreaterThan(0.7);
  });

  it("effect before cause contradicts the claim", () => {
    const a = assessCausalClaim("the reply", "the message being sent", {
      temporalOrder: false,
      mechanism: "a reply is written after reading the message",
    });
    expect(a.verdict).toBe("contradicted");
    expect(a.nextCheck).toMatch(/earlier change/);
  });

  it("causal chains are transitive but indirect, and cycles do not loop", () => {
    const reply = causalReasoningReply(
      "Rain causes wet roads. Wet roads cause slippery driving. Does rain cause slippery driving?",
    );
    expect(reply).toMatch(/indirectly/);
    expect(reply).toMatch(/Rain -> wet roads -> slippery driving/);
    expect(causalPath(
      [{ from: "A", to: "B" }, { from: "B", to: "A" }, { from: "B", to: "C" }],
      "A", "C",
    )).toEqual(["A", "B", "C"]);
    expect(causalPath([{ from: "A", to: "B" }], "B", "A")).toBeNull();
  });

  it("valid logic is separated from look-alike fallacies", () => {
    expect(evaluateLogicArgument(
      "All dogs are mammals. Rex is a dog. Is Rex a mammal?",
    )?.valid).toBe(true);
    const converse = evaluateLogicArgument(
      "All dogs are mammals. Whiskers is a mammal. Is Whiskers a dog?",
    );
    expect(converse?.valid).toBe(false);
    expect(converse?.explanation).toMatch(/arrow only runs one way/);
    expect(evaluateLogicArgument(
      "If it rains, then the ground is wet. The ground is wet. Therefore it rains.",
    )?.explanation).toMatch(/other causes/);
    expect(evaluateLogicArgument(
      "If it rains, then the ground is wet. The ground is not wet. Therefore it does not rain.",
    )?.valid).toBe(true);
    expect(evaluateLogicArgument(
      "If it rains, then the ground is wet. It does not rain. Therefore the ground is not wet.",
    )?.valid).toBe(false);
  });

  it("common-sense scenarios name mechanism and changing conditions", () => {
    expect(causalReasoningReply("What happens if ice is left in the heat?"))
      .toMatch(/melting point/);
    expect(causalReasoningReply("What happens if a glass is dropped on concrete?"))
      .toMatch(/stress exceeds/);
    expect(causalReasoningReply("What happens if a glass is dropped on a carpet?"))
      .toMatch(/less likely/);
    expect(causalReasoningReply("Do umbrellas cause rain because people buy them when it rains?"))
      .toMatch(/common cause/);
    expect(causalReasoningReply("Does wet ground prove rain?"))
      .toMatch(/does not prove rain/);
    expect(causalReasoningReply("Agar barf garmi mein rakhi jaye to kya hoga?"))
      .toMatch(/will melt/);
    expect(causalReasoningReply("Kya chhatri barish ki wajah hai?"))
      .toMatch(/not the cause|common cause/);
  });

  it("sequence alone never becomes causation", () => {
    const reply = causalReasoningReply(
      "The headache happened after the coffee. Did the coffee cause the headache?",
    );
    expect(reply).toMatch(/does not prove/);
    expect(reply).toMatch(/third factor/);
  });

  it("action checks require expected effect and observable verification", () => {
    const weak = assessCausalAction({ action: "click Search" });
    expect(weak.ready).toBe(false);
    expect(weak.blockers.join(" ")).toMatch(/expected effect/);
    expect(weak.blockers.join(" ")).toMatch(/verification/);
    const ready = assessCausalAction({
      action: "click Search",
      expectedEffect: "results for the typed query load",
      preconditions: ["query is visible in the search box"],
      risks: ["a suggestion may replace the query"],
      verification: "results URL/title shows the query",
    });
    expect(ready.ready).toBe(true);
    expect(ready.checks.join(" ")).toMatch(/diagnose which precondition/);
  });

  it("voice route answers reasoning locally and never runs premise actions", () => {
    const logic = "All dogs are mammals. Rex is a dog. Is Rex a mammal?";
    expect(parseVoiceIntent(logic).kind).toBe("greeting");
    expect(parseVoiceIntent(logic).summary).toMatch(/Valid/);
    expect(isEverydayCommand(logic)).toBe(true);
    const payLogic = "If I pay the bill, then the payment is recorded. The payment is recorded. Therefore I pay the bill.";
    const plan = parseVoiceIntent(payLogic);
    expect(plan.kind).not.toBe("make-payment");
    expect(plan.summary).toMatch(/Not valid/);
    expect(parseVoiceIntent("What happens if ice is left in the heat?").summary)
      .toMatch(/melt/);
    expect(causalReasoningReply(
      "Rain causes wet roads. Wet roads cause slippery driving. Therefore rain causes slippery driving.",
    )).toMatch(/indirectly/);
    expect(evaluateLogicArgument(
      "All dogs are mammals. Rex is a dog. Therefore Rex is a mammal.",
    )?.valid).toBe(true);
    expect(isEverydayCommand("drop the glass on concrete")).toBe(false);
  });

  it("model brain and reasoning goals carry the causal checks", () => {
    expect(AGENT_SYSTEM_PROMPT).toMatch(/CAUSAL LOGIC \+ COMMON SENSE/);
    expect(AGENT_SYSTEM_PROMPT).toMatch(/Correlation and sequence are not proof/);
    expect(AGENT_SYSTEM_PROMPT).toMatch(/counterfactual/);
    expect(isCausalReasoningQuestion("Why did the task fail?")).toBe(true);
    expect(goalWithContext("Why did the task fail?", undefined))
      .toMatch(/confounders\/common causes/);
    expect(goalWithContext("open youtube", undefined))
      .not.toMatch(/CAUSAL LOGIC/);
  });

  it("unknown factual why-questions are not guessed locally", () => {
    expect(causalReasoningReply("Why is the sky blue?")).toBeNull();
    expect(parseVoiceIntent("Why is the sky blue?").kind).toBe("question");
  });
});
