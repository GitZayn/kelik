/**
 * Causal logic + common-sense reasoning for Kelik.
 *
 * This is deliberately not "pattern matching with a confident
 * voice". It is a small explicit reasoning layer used before an
 * answer or action is trusted:
 *
 *   observed facts -> possible causes -> mechanism -> counterfactual
 *   -> confounders/alternatives -> observable check -> conclusion
 *
 * Correlation and sequence are evidence to investigate, never proof
 * of causation by themselves. The deterministic parts below handle
 * causal chains, basic valid/invalid logic, evidence assessment and
 * everyday physical/social constraints locally; the guidance text is
 * also given to a configured model brain so open-ended work uses the
 * same checks instead of guessing from surface similarity.
 */

export type CausalVerdict =
  | "supported"
  | "plausible"
  | "insufficient"
  | "unsupported"
  | "contradicted";

export interface CausalEvidence {
  /** Cause happened before the effect. False is decisive against it. */
  temporalOrder?: boolean;
  /** How the cause could produce the effect, in plain words. */
  mechanism?: string;
  /** What would be expected if the cause were removed/changed. */
  counterfactual?: string;
  /** The cause was deliberately changed and the effect followed. */
  intervention?: boolean;
  /** The relationship was seen repeatedly, not once. */
  repeated?: boolean;
  /** Third factors that could produce both cause and effect. */
  confounders?: string[];
  /** Other explanations that also fit the observations. */
  alternatives?: string[];
  /** Observations that point against the claim. */
  contradictory?: string[];
  /** The only evidence is that the two things move together. */
  correlationOnly?: boolean;
}

export interface CausalAssessment {
  cause: string;
  effect: string;
  verdict: CausalVerdict;
  /** Transparent evidence strength, 0..1. Not a calibrated probability. */
  strength: number;
  reasons: string[];
  missing: string[];
  nextCheck: string;
}

const clean = (value: unknown): string =>
  String(value ?? "").trim().replace(/\s+/g, " ").replace(/[.!?]+$/, "");

const key = (value: string): string =>
  clean(value).toLowerCase().replace(/^(the|a|an)\s+/, "").replace(/[^a-z0-9 ]/g, "");

const list = (values: string[] | undefined): string[] =>
  [...new Set((values ?? []).map(clean).filter(Boolean))];

/**
 * Assess one "X causes Y" claim from explicit evidence.
 *
 * The score is intentionally inspectable: temporal order, mechanism,
 * counterfactual/intervention and repetition add strength; named
 * confounders, alternatives and contradictory observations subtract
 * it. A claim supported only by correlation can never rise above
 * "insufficient" here.
 */
export function assessCausalClaim(
  causeIn: string,
  effectIn: string,
  evidence: CausalEvidence = {},
): CausalAssessment {
  const cause = clean(causeIn);
  const effect = clean(effectIn);
  const reasons: string[] = [];
  const missing: string[] = [];
  let score = 0;

  if (!cause || !effect) {
    return {
      cause, effect, verdict: "insufficient", strength: 0,
      reasons: ["Both a cause and an effect must be named."],
      missing: ["cause", "effect"],
      nextCheck: "Name exactly what changed and exactly what outcome followed.",
    };
  }
  if (key(cause) === key(effect)) {
    return {
      cause, effect, verdict: "unsupported", strength: 0.05,
      reasons: ["A thing naming itself does not explain why it happened."],
      missing: ["an earlier change", "a mechanism"],
      nextCheck: "Look for what changed before the outcome, not another name for the outcome.",
    };
  }

  if (evidence.temporalOrder === true) {
    score += 1;
    reasons.push("The proposed cause came before the effect.");
  } else if (evidence.temporalOrder === false) {
    score -= 6;
    reasons.push("The effect came first, so this cannot be its cause in that instance.");
  } else {
    missing.push("whether the cause came before the effect");
  }

  if (clean(evidence.mechanism)) {
    score += 2;
    reasons.push(`Mechanism: ${clean(evidence.mechanism)}.`);
  } else {
    missing.push("a mechanism connecting cause to effect");
  }

  if (clean(evidence.counterfactual)) {
    score += 2;
    reasons.push(`Counterfactual: ${clean(evidence.counterfactual)}.`);
  } else {
    missing.push("what should happen if the cause is removed or changed");
  }

  if (evidence.intervention) {
    score += 3;
    reasons.push("Changing the cause changed the effect.");
  }
  if (evidence.repeated) {
    score += 1;
    reasons.push("The relationship has been observed repeatedly.");
  }
  if (evidence.correlationOnly) {
    reasons.push("So far this is correlation: the two things move together, which alone does not prove causation.");
  }

  const confounders = list(evidence.confounders);
  if (confounders.length) {
    score -= Math.min(4, confounders.length * 2);
    reasons.push(`Possible common cause/confounder: ${confounders.join("; ")}.`);
  }
  const alternatives = list(evidence.alternatives);
  if (alternatives.length) {
    score -= Math.min(3, alternatives.length);
    reasons.push(`Other explanations still fit: ${alternatives.join("; ")}.`);
  }
  const contradictory = list(evidence.contradictory);
  if (contradictory.length) {
    score -= Math.min(8, contradictory.length * 4);
    reasons.push(`Evidence against it: ${contradictory.join("; ")}.`);
  }

  let verdict: CausalVerdict;
  if (evidence.temporalOrder === false || score <= -4) verdict = "contradicted";
  else if (evidence.correlationOnly && !evidence.intervention && !clean(evidence.mechanism)) verdict = "insufficient";
  else if (score >= 6 && !confounders.length && !contradictory.length) verdict = "supported";
  else if (score >= 3) verdict = "plausible";
  else if (score <= 0 && (contradictory.length || alternatives.length)) verdict = "unsupported";
  else verdict = "insufficient";

  const strength = Math.max(0.05, Math.min(0.95, 0.35 + score * 0.07));
  const nextCheck = evidence.temporalOrder === false
    ? "Find an earlier change that could have produced the effect."
    : confounders.length
      ? `Keep the possible common cause (${confounders[0]}) unchanged, change only ${cause}, and see whether ${effect} still changes.`
      : !clean(evidence.mechanism)
        ? `Explain the step-by-step mechanism from ${cause} to ${effect}; if no mechanism fits, treat the link as unproven.`
        : !clean(evidence.counterfactual) && !evidence.intervention
          ? `Remove or reduce ${cause} while keeping other conditions steady; ${effect} should weaken if the claim is right.`
          : alternatives.length
            ? `Test an observation where ${cause} and ${alternatives[0]} predict different outcomes.`
            : `Repeat the check and watch for ${effect} as the observable result.`;

  return { cause, effect, verdict, strength, reasons, missing, nextCheck };
}

export function formatCausalAssessment(a: CausalAssessment): string {
  const head = {
    supported: "This causal claim is supported",
    plausible: "This is plausible, but not proven yet",
    insufficient: "There is not enough evidence to call this a cause",
    unsupported: "This causal claim is not supported",
    contradicted: "The evidence goes against this causal claim",
  }[a.verdict];
  return [
    `${head}: ${a.cause} -> ${a.effect}.`,
    ...a.reasons,
    a.missing.length ? `Still missing: ${a.missing.join("; ")}.` : "",
    `Next check: ${a.nextCheck}`,
  ].filter(Boolean).join(" ");
}

export interface CausalEdge {
  from: string;
  to: string;
  mechanism?: string;
}

/** Shortest directed causal path, cycle-safe. Null means no path. */
export function causalPath(edges: CausalEdge[], fromIn: string, toIn: string): string[] | null {
  const from = clean(fromIn);
  const to = clean(toIn);
  if (!from || !to) return null;
  if (key(from) === key(to)) return [from];
  const graph = new Map<string, { label: string; next: { label: string; key: string }[] }>();
  const node = (label: string) => {
    const k = key(label);
    if (!graph.has(k)) graph.set(k, { label: clean(label), next: [] });
    return graph.get(k)!;
  };
  for (const edge of edges) {
    const a = node(edge.from);
    const b = node(edge.to);
    if (key(edge.from) !== key(edge.to)) a.next.push({ label: b.label, key: key(edge.to) });
  }
  const start = key(from);
  const goal = key(to);
  if (!graph.has(start) || !graph.has(goal)) return null;
  const queue: string[][] = [[start]];
  const seen = new Set([start]);
  while (queue.length) {
    const path = queue.shift()!;
    const last = path[path.length - 1]!;
    for (const next of graph.get(last)?.next ?? []) {
      if (seen.has(next.key)) continue;
      const candidate = [...path, next.key];
      if (next.key === goal) return candidate.map((k) => graph.get(k)!.label);
      seen.add(next.key);
      queue.push(candidate);
    }
  }
  return null;
}

const splitSentences = (text: string): string[] =>
  String(text ?? "").split(/(?<=[.!?])\s+|\n+/).map(clean).filter(Boolean);

/**
 * Parse a small stated causal chain:
 * "Rain causes wet roads. Wet roads cause slippery driving.
 *  Does rain cause slippery driving?"
 * The answer is indirect causation, with the path shown.
 */
export function inferCausalChain(textIn: string): string | null {
  const text = String(textIn ?? "").trim();
  const question = /\b(?:does|do)\s+(.+?)\s+cause\s+(.+?)\??$/i.exec(text)
    || /\b(?:therefore|so|thus)\s+(.+?)\s+causes\s+(.+?)\.?$/i.exec(text)
    || /\bkya\s+(.+?)\s+se\s+(.+?)\s+hota hai\??$/i.exec(text);
  if (!question) return null;
  const edges: CausalEdge[] = [];
  for (const sentence of splitSentences(text)) {
    const m = /^(.+?)\s+(?:causes?|leads to|results in|makes)\s+(.+)$/i.exec(sentence);
    if (m && !/^(does|do|is|are|what|why|kya|therefore|so|thus)\b/i.test(sentence)) edges.push({ from: clean(m[1]), to: clean(m[2]) });
  }
  if (edges.length < 1) return null;
  const from = clean(question[1]);
  const to = clean(question[2]);
  const path = causalPath(edges, from, to);
  if (!path) {
    return `From the stated chain, no causal path from ${from} to ${to} is shown. That does not prove it can never happen; it means these premises do not establish it.`;
  }
  if (path.length === 2) return `Yes, directly in the stated chain: ${path.join(" -> ")}.`;
  return `Yes, indirectly in the stated chain: ${path.join(" -> ")}. ${from} is not the immediate cause; it works through ${path.slice(1, -1).join(", ")}.`;
}

export interface LogicAssessment {
  valid: boolean;
  conclusion: string;
  explanation: string;
}

const term = (value: string): string =>
  key(value).replace(/\b(men|women|people|children)\b/g, (w) =>
    ({ men: "man", women: "woman", people: "person", children: "child" }[w] ?? w))
    .replace(/ies$/, "y").replace(/ses$/, "s").replace(/s$/, "");

/**
 * Basic deductive logic: valid forms are separated from the two
 * classic look-alikes (affirming the consequent and denying the
 * antecedent), plus simple class/syllogism reasoning.
 */
export function evaluateLogicArgument(textIn: string): LogicAssessment | null {
  const text = String(textIn ?? "").trim().replace(/\s+/g, " ");
  const low = text.toLowerCase();

  const conditional = /\bif\s+(.+?)(?:,|\s+then\s+)\s*(?:then\s+)?(.+?)(?:\.|;)\s*(.+?)(?:\.|;)\s*(?:therefore|so|thus)?\s*(.+?)\??$/i.exec(text);
  if (conditional) {
    const p = key(conditional[1]);
    const q = key(conditional[2]);
    const premise = key(conditional[3]);
    const conclusion = key(conditional[4]);
    const negations = (prop: string): Set<string> => {
      const out = new Set([`not ${prop}`, `no ${prop}`]);
      const be = /^(.+?) (is|are|was|were) (.+)$/.exec(prop);
      if (be) out.add(`${be[1]} ${be[2]} not ${be[3]}`);
      const verb = /^(.+?) ([a-z]+?)(es|s)$/.exec(prop);
      if (verb && !be) out.add(`${verb[1]} does not ${verb[2]}${verb[3] === "es" ? "" : ""}`);
      if (/^it rains$/.test(prop)) out.add("it does not rain");
      return out;
    };
    const notP = negations(p).has(premise);
    const notQ = negations(q).has(premise);
    const conclNotP = negations(p).has(conclusion);
    const conclNotQ = negations(q).has(conclusion);
    if (premise === p && conclusion === q) {
      return { valid: true, conclusion: clean(conditional[4]), explanation: "Valid: if the condition is true, the stated result must follow (modus ponens)." };
    }
    if (notQ && conclNotP) {
      return { valid: true, conclusion: clean(conditional[4]), explanation: "Valid: the result did not happen, so the condition cannot have been true (modus tollens)." };
    }
    if (premise === q && conclusion === p) {
      return { valid: false, conclusion: clean(conditional[4]), explanation: "Not valid: the result can have other causes. Seeing the result does not prove this condition caused it (affirming the consequent)." };
    }
    if (notP && conclNotQ) {
      return { valid: false, conclusion: clean(conditional[4]), explanation: "Not valid: removing one possible cause does not remove every cause of the result (denying the antecedent)." };
    }
  }

  const all = /\ball\s+(.+?)\s+are\s+(.+?)(?:\.|;)\s*(.+?)\s+is\s+(?:an?\s+)?(.+?)(?:\.|;)\s*(?:is|does)\s+(.+?)\s+(?:an?\s+)?(.+?)\??$/i.exec(text);
  if (all) {
    const group = term(all[1]);
    const property = term(all[2]);
    const subject = clean(all[3]);
    const memberOf = term(all[4]);
    const askedSubject = clean(all[5]);
    const asked = term(all[6]);
    if (key(subject) !== key(askedSubject)) return null;
    if (memberOf === group && asked === property) {
      return { valid: true, conclusion: `${subject} is ${clean(all[2])}`, explanation: `Valid: all ${clean(all[1])} are ${clean(all[2])}, and ${subject} is one of them, so the property follows.` };
    }
    if (memberOf === property && asked === group) {
      return { valid: false, conclusion: `${subject} is ${clean(all[1])}`, explanation: `Not valid: all ${clean(all[1])} being ${clean(all[2])} does not mean everything ${clean(all[2])} belongs to that group. The arrow only runs one way.` };
    }
  }

  const none = /\bno\s+(.+?)\s+are\s+(.+?)(?:\.|;)\s*(.+?)\s+is\s+(?:an?\s+)?(.+?)(?:\.|;)\s*(?:is|does)\s+(.+?)\s+(?:an?\s+)?(.+?)\??$/i.exec(text);
  if (none && term(none[4]) === term(none[1]) && term(none[6]) === term(none[2])
      && key(none[3]) === key(none[5])) {
    return {
      valid: true,
      conclusion: `${clean(none[3])} is not ${clean(none[2])}`,
      explanation: `Valid: no ${clean(none[1])} are ${clean(none[2])}, and ${clean(none[3])} is ${clean(none[1])}, so it cannot be ${clean(none[2])}.`,
    };
  }

  const allTherefore = /\ball\s+(.+?)\s+are\s+(.+?)(?:\.|;)\s*(.+?)\s+is\s+(?:an?\s+)?(.+?)(?:\.|;)\s*(?:therefore|so|thus)\s+(.+?)\s+is\s+(?:an?\s+)?(.+?)\.?$/i.exec(text);
  if (allTherefore && term(allTherefore[4]) === term(allTherefore[1])
      && term(allTherefore[6]) === term(allTherefore[2])
      && key(allTherefore[3]) === key(allTherefore[5])) {
    return {
      valid: true,
      conclusion: `${clean(allTherefore[3])} is ${clean(allTherefore[2])}`,
      explanation: `Valid: all ${clean(allTherefore[1])} are ${clean(allTherefore[2])}, and ${clean(allTherefore[3])} is one of them, so the conclusion follows.`,
    };
  }

  if (/\b(all|every|no|some)\b/.test(low) && /\b(therefore|so|thus|is .+\?)\b/.test(low)) {
    return {
      valid: false,
      conclusion: "not established",
      explanation: "The premises do not force that conclusion. Check whether the group arrow runs the way the conclusion assumes, and whether 'some' is being treated as 'all'.",
    };
  }
  return null;
}

/**
 * Everyday common-sense constraints. Each answer names the mechanism
 * and the condition that could change it, instead of a flat yes/no.
 */
export function commonSenseScenario(textIn: string): string | null {
  const text = String(textIn ?? "").trim();
  const low = text.toLowerCase();
  const urdu = /\b(kya|hoga|hogi|kyun|kaise|nahi|barf|sheesha|poda|chhatri|barish|garmi)\b/i.test(low)
    || /[\u0600-\u06FF]/.test(text);

  if (/\b(umbrellas?|chhatri|chatri)\b/.test(low) && /\b(rain|barish|baarish)\b/.test(low)
      && /\b(cause|causes|because|kyun|wajah|sales|bik|log lete|people buy)\b/.test(low)) {
    return urdu
      ? "Chhatri barish ki wajah nahi hai. Barish ek common cause hai: barish hoti hai to log chhatri kharidte/lete hain, is liye dono sath dikhte hain. Chhatri hata dene se barish nahi rukegi — ye correlation hai, causation nahi."
      : "Umbrellas do not cause rain. Rain is the common cause: when it rains, people buy and carry umbrellas, so the two appear together. Removing umbrellas would not stop the rain — that is correlation, not causation.";
  }
  if (/\b(wet|geeli|geela)\b/.test(low) && /\b(ground|road|zameen|sarak)\b/.test(low)
      && /\b(rain|barish|baarish|prove|proof|matlab|means)\b/.test(low)) {
    return urdu
      ? "Geeli zameen barish ki taraf ishara karti hai, lekin akeli proof nahi hai: sprinkler, pipe leak ya pani girna bhi zameen geeli kar sakta hai. Badal, boonden ya aas paas ki khushk/geeli jagah dekh kar wajah pakki hogi."
      : "Wet ground suggests rain, but by itself it does not prove rain: a sprinkler, a leaking pipe or spilled water can do the same. Clouds, falling drops, or dry ground nearby would separate those causes.";
  }
  if (/\b(ice|barf)\b/.test(low) && /\b(heat|hot|sun|warm|garmi|dhoop|garam)\b/.test(low)) {
    return urdu
      ? "Barf pighlegi, kyun ke garmi usay melting point se upar le jati hai aur solid pani liquid ban jata hai. Freezer ya achi insulation ho to ye asar ruk ya slow ho sakta hai."
      : "The ice will melt: heat raises it above its melting point, so solid water becomes liquid. A freezer or good insulation can prevent or slow that effect.";
  }
  if (/\b(glass|sheesha|shisha)\b/.test(low) && /\b(drop|dropped|fall|falls|gira|gir|girne)\b/.test(low)) {
    const soft = /\b(carpet|grass|bed|cushion|qaleen|ghaas)\b/.test(low);
    return urdu
      ? soft
        ? "Sheesha toot bhi sakta hai, lekin naram satah girne ki taqat ko phaila kar jhatka kam kar deti hai, is liye concrete ke muqable mein tootne ka chance kam hai. Unchai aur sheeshe ki motai bhi matter karti hai."
        : "Sheesha aam tor par tootega: sakht satah girne ki taqat ko achanak rokti hai aur wo stress sheeshe ki bardasht se barh jata hai. Naram satah, kam unchai ya mota sheesha result badal sakta hai."
      : soft
        ? "It may still break, but a soft surface spreads the impact and lowers the shock, so breaking is less likely than on concrete. Height and glass thickness also matter."
        : "It will usually break: a hard surface stops the fall suddenly, and that stress exceeds what the glass can bear. A soft surface, a lower drop, or thicker glass can change the result.";
  }
  if (/\b(plant|poda|pauda)\b/.test(low) && /\b(no water|without water|pani nahi|paani nahi|water nahi)\b/.test(low)) {
    return urdu
      ? "Poda murjha jayega aur zyada dair pani na mila to mar sakta hai, kyun ke patte pani kho dete hain aur jarain us kami ko pura nahi kar patin. Kuch poday zyada dair bardasht kar lete hain, is liye waqt poday par depend karta hai."
      : "The plant will wilt and can die if it stays without water: leaves keep losing water while the roots cannot replace it. Some plants tolerate drought much longer, so the timing depends on the plant.";
  }
  if (/\b(fire|aag)\b/.test(low) && /\b(oxygen|fuel|heat|hawa|remove|hata|band|stop|bujh)\b/.test(low)) {
    return urdu
      ? "Aag ko teen cheezen chahiye: fuel, oxygen aur heat. In mein se koi ek hata do to aag bujh jati hai, kyun ke jalne ka amal aage nahi barh sakta."
      : "Fire needs fuel, oxygen and heat. Remove any one of the three and the fire goes out, because burning cannot continue without all of them.";
  }
  if (/\b(phone|mobile)\b/.test(low) && /\b(battery (is )?dead|battery khatam|charge nahi|no charge)\b/.test(low)) {
    return urdu
      ? "Phone on nahi hoga jab tak charge na mile, kyun ke screen aur processor ko power chahiye. Charger laga ho to battery dead honay ke bawajood chal sakta hai."
      : "The phone will not turn on until it gets power, because the screen and processor need energy. Plugged into a charger, it may run even with an empty battery.";
  }
  if (/\b(seed|beej)\b/.test(low) && /\b(sunlight|sun|dhoop|water|pani|paani|grow|ug)\b/.test(low)) {
    return urdu
      ? "Beej ko ugne ke liye nami aur munasib garmi chahiye; ugne ke baad patton ko roshni chahiye taake poda khana bana sake. Sirf roshni ho aur pani na ho to ugna ruk sakta hai."
      : "A seed needs moisture and suitable warmth to sprout; after sprouting, its leaves need light to make food. Light without water can still leave it unable to grow.";
  }
  if (/\b(feather|pankh)\b/.test(low) && /\b(brick|eent|stone|pathar)\b/.test(low)
      && /\b(fall|drop|gir|same time|ek sath|vacuum|hawa)\b/.test(low)) {
    return urdu
      ? "Aam hawa mein eent pehle giregi, kyun ke hawa halke pankh ko zyada rokti hai. Vacuum mein hawa ki rukawat nahi hoti, is liye dono ek sath girte hain — farq gravity ka nahi, air resistance ka hai."
      : "In ordinary air the brick lands first because air resistance slows the light feather much more. In a vacuum there is no air resistance, so they fall together — the difference is air, not gravity.";
  }
  return null;
}

/** True when the user is asking for causal/logic reasoning itself. */
export function isCausalReasoningQuestion(textIn: string): boolean {
  const text = String(textIn ?? "").trim();
  if (!text) return false;
  return Boolean(evaluateLogicArgument(text) || inferCausalChain(text))
    || (/[?]/.test(text) && Boolean(commonSenseScenario(text)))
    || /\b(cause|causes|caused|causation|correlation|confounder|counterfactual|cause and effect|common sense|logic|valid argument|fallacy)\b/i.test(text)
    || /\b(wajah|asar|natija|mantiq|common sense)\b/i.test(text)
    || /^why\b.+\b(happen|happened|fail|failed|work|worked|change|changed)\b/i.test(text)
    || /\bwhat happens if\b/i.test(text)
    || /\b(agar|if)\b.+\b(to kya hoga|then what|what will happen)\b/i.test(text);
}

/**
 * Deterministic local answer for reasoning questions Kelik can settle
 * from stated premises or everyday constraints. Returns null for
 * open factual questions, which still go to sources/model reasoning
 * under CAUSAL_REASONING_GUIDANCE instead of a guessed local answer.
 */
export function causalReasoningReply(textIn: string): string | null {
  const text = String(textIn ?? "").trim();
  if (!text) return null;

  const logic = evaluateLogicArgument(text);
  if (logic) return logic.explanation;

  const chain = inferCausalChain(text);
  if (chain) return chain;

  const scenario = commonSenseScenario(text);
  if (scenario) return scenario;

  // Sequence alone: "Y happened after X, did X cause Y?"
  const sequence = /\b(.+?)\s+happened after\s+(.+?)(?:\.|;|,)?\s*(?:did|does)\s+(.+?)\s+cause\s+(.+?)\??$/i.exec(text)
    || /\b(.+?)\s+ke baad\s+(.+?)\s+hua(?:\.|;|,)?\s*kya\s+(.+?)\s+ne\s+(.+?)\s+kiya\??$/i.exec(text);
  if (sequence) {
    const urdu = /\bke baad\b/i.test(text);
    return urdu
      ? "Sirf pehle/baad honay se wajah sabit nahi hoti. Teen cheezen check karo: pehle wala waqai pehle hua tha, us se dusre tak ka mechanism kya hai, aur agar pehle wala na hota to kya dusra phir bhi hota? Koi teesri cheez dono ki wajah bhi ho sakti hai."
      : "Happening after something does not prove it was caused by it. Check three things: the proposed cause really came first, the mechanism connecting them, and whether the effect would still happen without it. A third factor may have caused both.";
  }

  // Correlation wording without a known scenario.
  if (/\b(correlat\w*|move together|sath sath|sath hote|aksar sath)\b/i.test(text)
      && /\b(cause|causes|causation|wajah|matlab|means|prove)\b/i.test(text)) {
    return /\b(sath|wajah|matlab)\b/i.test(text)
      ? "Nahi, sath sath hona wajah honay ka proof nahi hai. Ek teesri cheez dono ko paida kar sakti hai, ya asar ulta bhi ho sakta hai. Wajah tab mani jayegi jab mechanism ho aur ek cheez badalne se dusri bhi badle, baqi halat same rakh kar."
      : "No — moving together is not proof of causation. A third factor may produce both, or the arrow may run the other way. Causation needs a mechanism and a change test: change one thing while holding the rest steady and see whether the other changes.";
  }

  // Explicit generic causal claim with evidence words in the prompt.
  const claim = /\bdoes\s+(.+?)\s+cause\s+(.+?)\??$/i.exec(text);
  if (claim && /\b(because|after|whenever|every time|removed|stopped|changed|mechanism)\b/i.test(text)) {
    const assessment = assessCausalClaim(claim[1], claim[2], {
      temporalOrder: /\bafter|before|first\b/i.test(text) ? true : undefined,
      repeated: /\bwhenever|every time|always\b/i.test(text),
      intervention: /\bremoved|stopped|changed\b/i.test(text),
      correlationOnly: /\bwhenever|every time|always\b/i.test(text)
        && !/\bremoved|stopped|changed|mechanism\b/i.test(text),
    });
    return formatCausalAssessment(assessment);
  }
  return null;
}

export interface CausalActionCheck {
  ready: boolean;
  action: string;
  expectedEffect: string;
  checks: string[];
  blockers: string[];
  verify: string;
}

/**
 * Before Kelik acts, the action must have a causal story: what will
 * change, what must already be true, what could go wrong, and what
 * observable result will prove the effect happened. Missing expected
 * effect or verification means "not ready", never claim done.
 */
export function assessCausalAction(input: {
  action: string;
  expectedEffect?: string;
  preconditions?: string[];
  risks?: string[];
  verification?: string;
}): CausalActionCheck {
  const action = clean(input.action);
  const expectedEffect = clean(input.expectedEffect);
  const verification = clean(input.verification);
  const blockers: string[] = [];
  const checks: string[] = [];
  if (!action) blockers.push("No action is named.");
  if (!expectedEffect) blockers.push("No expected effect is named, so success cannot be recognised.");
  else checks.push(`Expected effect: ${expectedEffect}.`);
  const preconditions = list(input.preconditions);
  checks.push(preconditions.length
    ? `Preconditions to confirm first: ${preconditions.join("; ")}.`
    : "Confirm the page/screen state the action depends on before acting.");
  const risks = list(input.risks);
  if (risks.length) checks.push(`Side effects to watch: ${risks.join("; ")}.`);
  if (!verification) blockers.push("No observable verification is named.");
  else checks.push(`Verify by observing: ${verification}.`);
  checks.push("If the effect does not appear, diagnose which precondition or mechanism failed; do not repeat the same action blindly.");
  return {
    ready: blockers.length === 0,
    action,
    expectedEffect,
    checks,
    blockers,
    verify: verification || "Name the visible result that would prove the effect happened.",
  };
}

/**
 * Guidance given to a configured model brain (and reasoning goals),
 * so open-ended answers/actions use cause-and-effect checks rather
 * than statistical surface matching alone.
 */
export const CAUSAL_REASONING_GUIDANCE = [
  "CAUSAL LOGIC + COMMON SENSE: reason from causes, mechanisms and constraints, not surface pattern matching alone.",
  "Separate observed facts from assumptions. For any cause claim, check: cause before effect, a step-by-step mechanism, the counterfactual (remove/change the cause — should the effect change?), confounders/common causes, reverse causation, and at least one alternative explanation.",
  "Correlation and sequence are not proof of causation. Say 'plausible' or 'not proven' when the evidence is only that two things happen together.",
  "Logic arrows run one way: 'all A are B' does not mean all B are A; seeing a result does not prove one chosen cause; removing one cause does not remove every cause.",
  "Apply everyday constraints before answering or acting: physical limits (heat, gravity, air resistance, power, water), object properties, time order, location, permission/ownership, and what a person would normally intend.",
  "Before an action, name its expected effect, preconditions and side effects; after it, verify the observable effect. If it fails, diagnose which precondition/mechanism failed and change that variable — never repeat blindly or claim done from the attempt alone.",
  "When evidence is missing, ask for or check the one observation that would separate the explanations, and state uncertainty plainly.",
].join("\n");
