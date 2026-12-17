/**
 * Transfer learning for Kelik (Zain, 2026-12-16):
 * "Applying knowledge learned in one area (like physics or
 * software engineering) to solve brand-new problems in a
 * completely different field" — not only websites: physics,
 * software, business, design, cooking, sport, biology, everyday
 * life.
 *
 * How it works here (explicit, inspectable — not magic):
 *   learned thing in domain A
 *     -> strip the domain nouns, keep the STRUCTURE (the pattern:
 *        bottleneck, feedback loop, compounding, caching, ...)
 *     -> a new problem in domain B shows the same structure
 *        (same constraints: a queue, a limited resource, growth
 *        that feeds itself, resistance to change, ...)
 *     -> map the parts across (this in A plays the role of that
 *        in B), adapt the solution, and state where the analogy
 *        BREAKS before trusting it.
 *
 * Honest limits (never claim more than this):
 * - This is structural analogy over a curated principle library
 *   plus principles the user teaches (consent-gated, stored on
 *   this PC). It is NOT neural-network transfer learning, no
 *   weights are retrained, and it does not give Kelik human
 *   understanding of physics or any other field.
 * - An analogy is a hypothesis, not proof. Every suggestion
 *   carries where it breaks and an observable check; a same-
 *   domain match is ordinary recall and is labelled as such,
 *   never dressed up as transfer.
 * - Negative transfer is real: a pattern that helps in one field
 *   can mislead in another. Word-only similarity with no shared
 *   structure scores low, and for health / money / legal /
 *   safety problems transfer may suggest questions only — never
 *   a direct action to rely on.
 */
import { textSimilarity } from "./adaptive-capabilities.js";

export const TRANSFER_LIMITS: string[] = [
  "Transfer here means structural analogy: a pattern learned in one field (physics, software, business, design, cooking, sport…) mapped onto a new problem in a different field, with the mapping shown.",
  "It is not neural-network training and not human understanding; an analogy is a hypothesis to test, never proof.",
  "Every suggestion says where the analogy breaks and how to check it; same-field matches are labelled ordinary recall, not transfer.",
  "For health, money, legal or safety problems, transfer only suggests questions — Kelik will not present an analogy as advice to act on.",
  "Principles you teach are stored on this PC only with consent + approval, like skills and long-term memory.",
];

export type TransferDomain =
  | "physics" | "software" | "business" | "design" | "website"
  | "marketing" | "finance" | "health" | "education" | "cooking"
  | "sport" | "biology" | "engineering" | "everyday" | "unknown";

export const TRANSFER_DOMAINS: TransferDomain[] = [
  "physics", "software", "business", "design", "website", "marketing",
  "finance", "health", "education", "cooking", "sport", "biology",
  "engineering", "everyday", "unknown",
];

/** Domains where an analogy must never become direct advice. */
export const HIGH_STAKES_DOMAINS: TransferDomain[] = ["health", "finance"];

export type TransferPattern =
  | "bottleneck" | "feedback-loop" | "compounding" | "caching-reuse"
  | "modularity" | "queue-backpressure" | "load-balancing"
  | "experimentation" | "inertia" | "entropy" | "leverage"
  | "redundancy" | "hierarchy" | "funnel" | "selection"
  | "progressive-overload" | "preparation" | "damping"
  | "resonance-timing" | "supply-demand" | "reversibility"
  | "isolation" | "pruning";

export interface TransferMappingHint { source: string; targetRole: string }

export interface TransferPrinciple {
  id: string;
  name: string;
  sourceDomain: TransferDomain;
  pattern: TransferPattern;
  /** The abstract structure, domain nouns stripped. */
  principle: string;
  /** How it looked where it was learned. */
  sourceExample: string;
  /** Problem-side words that signal this structure (EN + Roman Urdu). */
  cues: string[];
  mappingHints: TransferMappingHint[];
  /** Where this analogy stops being true. Always non-empty. */
  breaksWhen: string[];
  builtIn: boolean;
  at: number;
}

const P = (
  id: string, name: string, sourceDomain: TransferDomain, pattern: TransferPattern,
  principle: string, sourceExample: string, cues: string[],
  mappingHints: [string, string][], breaksWhen: string[],
): TransferPrinciple => ({
  id, name, sourceDomain, pattern, principle, sourceExample, cues,
  mappingHints: mappingHints.map(([source, targetRole]) => ({ source, targetRole })),
  breaksWhen, builtIn: true, at: 0,
});

/**
 * Curated seed library. Labelled built-in knowledge — Kelik did
 * not "learn" these from experience and must not claim it did.
 * User-taught principles join the same store shape.
 */
export const BUILT_IN_TRANSFER_PRINCIPLES: TransferPrinciple[] = [
  P("physics-bottleneck", "The narrow pipe sets the flow", "physics", "bottleneck",
    "A chain moves only as fast as its narrowest point; widening any other point changes nothing until the narrowest is widened.",
    "Water through joined pipes: flow is set by the thinnest pipe, not the widest.",
    ["slow", "stuck", "waiting", "queue", "delay", "one person", "approval", "rukawat", "der lagti", "atka", "slow hai"],
    [["the narrow pipe", "the one step/person/resource everything waits on"], ["water flow", "work moving through the whole chain"], ["widening other pipes", "speeding up steps that were never the limit"]],
    ["If the narrow point is narrow for a safety or quality reason, widening it trades speed for risk.", "People are not water: a person who is the bottleneck may need help or training, not just more pressure."]),
  P("physics-feedback", "Thermostat feedback", "physics", "feedback-loop",
    "Measure the result, compare it with the target, adjust a little, measure again. Small frequent corrections beat one big guess.",
    "A thermostat: sense temperature, compare with the set point, switch heating on/off, repeat.",
    ["adjust", "keep checking", "on track", "drift", "control", "measure", "sudhar", "check karte", "target se"],
    [["temperature sensor", "the number you actually measure"], ["set point", "the target you compare against"], ["heater switch", "the small adjustment you can make each round"]],
    ["If measuring is slow or the effect arrives late, fast corrections overshoot and oscillate.", "A wrong target measured perfectly still goes to the wrong place."]),
  P("physics-inertia", "Inertia: moving things keep moving", "physics", "inertia",
    "A system at rest resists starting and a system in motion resists stopping; the first push costs the most, so make starting tiny and keep momentum once moving.",
    "A heavy trolley: hard to start, hard to stop, easy to keep rolling.",
    ["resist", "change", "habit", "start nahi", "shuru karna mushkil", "log nahi mante", "adoption", "stuck in old way"],
    [["the heavy trolley", "the habit / team / routine that will not move"], ["the first push", "the smallest first step that gets any motion"], ["momentum", "the streak that makes continuing easier than stopping"]],
    ["People resist for reasons (fear, cost, distrust), not just mass — the reason may need answering, not pushing.", "Momentum in a wrong direction is worse than rest; check direction before pushing harder."]),
  P("physics-entropy", "Entropy: order needs upkeep", "physics", "entropy",
    "Without regular small upkeep, any ordered system drifts toward disorder; maintenance is not failure, it is the price of order.",
    "A tidy room / hot tea: left alone, disorder grows and heat spreads out.",
    ["messy", "disorder", "ganda", "bikhra", "maintain", "cleanup", "technical debt", "files everywhere", "sambhalna"],
    [["the tidy room", "the codebase / desk / process that keeps getting messy"], ["daily tidying", "small regular maintenance"], ["disorder", "the mess that returns by itself"]],
    ["Some disorder is creative or harmless; tidying everything can cost more than the mess.", "Entropy never explains WHO made the mess — a broken process needs fixing, not just cleaning."]),
  P("physics-leverage", "The lever", "physics", "leverage",
    "A small force at the right point, applied through a tool, moves a load far bigger than the force; find the fulcrum before pushing harder.",
    "A lever and fulcrum lifting a rock one person could never lift directly.",
    ["small effort big result", "automation", "tool", "template", "one person do more", "kam mehnat", "zyada kaam", "scale"],
    [["the lever", "the tool / template / automation"], ["the fulcrum", "the one point where effort multiplies"], ["the rock", "the big load of repeated work"]],
    ["A lever amplifies mistakes too — automate a wrong process and you make wrong things faster.", "The fulcrum must be solid: a tool nobody trusts or maintains collapses under load."]),
  P("physics-damping", "Damping: don't overcorrect", "physics", "damping",
    "When a system swings past the target each time, add damping: smaller corrections, wait for the swing to settle before correcting again.",
    "A swinging pendulum / car suspension: without damping every bump becomes bouncing.",
    ["overreact", "swing", "up down", "panic", "price war", "har bar ulta", "zyada react", "oscillat"],
    [["the swing", "the overreaction cycle"], ["the damper", "a waiting rule / smaller step / cooling-off period"], ["the bump", "the event that started the swinging"]],
    ["Damping a real emergency (fire, fraud, safety) is wrong — some signals need full force at once.", "Too much damping makes the system unresponsive to genuine change."]),
  P("physics-resonance", "Resonance and timing", "physics", "resonance-timing",
    "Small pushes at the natural rhythm build a huge swing; the same effort at the wrong rhythm cancels out. Timing can matter more than force.",
    "Pushing a swing: push in rhythm and it flies; push against the rhythm and it stops.",
    ["timing", "right time", "audience ready", "trend", "moment", "waqt", "sahi time", "momentum build"],
    [["the swing's rhythm", "when the audience / market is naturally receptive"], ["the small push", "each post / message / release"], ["pushing against rhythm", "effort spent when nobody is listening"]],
    ["People and markets have no fixed natural frequency — the rhythm changes and must be re-measured.", "Chasing timing can become an excuse to never start."]),
  P("software-caching", "Cache what you recompute", "software", "caching-reuse",
    "If the same answer is worked out again and again, store it once and reuse it; only recompute when it actually changes.",
    "A web cache: serve the stored page instead of rebuilding it for every visitor.",
    ["again and again", "repeat", "same question", "bar bar", "roz wahi", "faq", "template", "dobara likhna"],
    [["the cache", "the template / FAQ / saved answer"], ["recomputing", "writing the same thing from scratch each time"], ["cache expiry", "the point where the saved answer goes stale and must be refreshed"]],
    ["A stale cached answer confidently repeated is worse than a fresh slow one — set a refresh rule.", "Personal situations (a client's real problem) are not cacheable; reuse the shape, not the person."]),
  P("software-modularity", "Modules with clean edges", "software", "modularity",
    "Split a big thing into parts with clear boundaries so one part can change, break or be replaced without breaking the rest.",
    "Software modules behind an interface: swap the payment module, the rest never notices.",
    ["split", "parts", "team structure", "big project", "alag alag", "hissay", "one change breaks everything", "organise"],
    [["a module", "one team / section / responsibility with a clear edge"], ["the interface", "the agreed hand-off between parts"], ["swapping a module", "changing one part without redoing everything"]],
    ["Boundaries cost coordination; splitting a tiny thing adds overhead with no benefit.", "Some problems are genuinely tangled — pretending the parts are independent hides the real coupling."]),
  P("software-queue", "Queue with backpressure", "software", "queue-backpressure",
    "When work arrives faster than it can be done, queue it visibly, cap the queue, and slow the intake instead of silently drowning.",
    "A server queue: requests wait in line; when full, new ones are told to retry later.",
    ["too much work", "overload", "backlog", "requests", "kaam zyada", "sar par", "waiting list", "inbox full"],
    [["the queue", "the visible waiting list of work"], ["backpressure", "saying 'not yet' / pausing intake honestly"], ["workers", "the people or capacity doing the work"]],
    ["People in a queue feel waiting differently from requests — silence reads as rejection; communicate.", "A capped queue that drops urgent work is worse than a long honest one."]),
  P("software-load-balancing", "Load balancing", "software", "load-balancing",
    "Spread load across all available capacity instead of piling it on the first or favourite unit while others idle.",
    "A load balancer sending visitors across servers so none melts while others sit empty.",
    ["one person overloaded", "uneven", "sab kaam ek par", "burnout", "distribution", "share the load", "bhoj"],
    [["servers", "the people / resources who can carry work"], ["the balancer", "the rule that assigns work by current load, not habit"], ["the melting server", "the overloaded person heading for burnout"]],
    ["Work is not identical packets: skill, trust and context mean some load cannot move.", "Perfectly even load can be unfair if capacities differ — balance by capacity, not count."]),
  P("software-experiment", "A/B test, don't argue", "software", "experimentation",
    "When two options are argued from opinion, run both on a small scale, measure the same outcome, and let evidence decide.",
    "An A/B test: half the visitors see version A, half B; the measured winner ships.",
    ["which is better", "opinion", "test", "try both", "konsa behtar", "pata nahi chal raha", "experiment", "compare"],
    [["version A / B", "the two options being argued about"], ["the measured outcome", "the one number both sides agree counts"], ["the small test group", "the low-risk slice you try first"]],
    ["Small samples lie: a handful of results can crown the worse option by luck.", "Some choices are values, not measurements — no test decides what you should care about."]),
  P("software-reversibility", "Undo button / version control", "software", "reversibility",
    "Make decisions reversible where you can: keep the previous version, so trying something new costs little if it fails.",
    "Version control: every change can be rolled back, so experimenting is safe.",
    ["risky decision", "what if wrong", "undo", "backup", "wapas", "galti ho gayi to", "safe to try", "rollback"],
    [["the previous version", "the saved state you can return to"], ["the commit", "the small, named, reversible step"], ["rollback", "the agreed way back if it fails"]],
    ["Some doors are one-way (sent messages, spent money, hurt trust) — reversibility must be designed before, not wished after.", "Keeping every old version forever becomes its own mess; prune deliberately."]),
  P("software-isolation", "Debug by isolating", "software", "isolation",
    "To find a fault, change or remove one part at a time until the fault moves or vanishes; the part that changes the symptom owns the cause.",
    "Debugging: disable half the system, then half again, until the bug is cornered.",
    ["find the fault", "what is causing", "masla kahan hai", "root cause", "kabhi hota hai kabhi nahi", "intermittent", "diagnose"],
    [["disabling a module", "removing one suspect factor at a time"], ["the symptom moving", "the problem changing when that factor changes"], ["the cornered bug", "the one factor left standing"]],
    ["Interacting causes hide from one-at-a-time tests — two faults together can look like none.", "In people problems, 'removing a part' can damage trust; isolate factors, not persons."]),
  P("business-compounding", "Compounding", "business", "compounding",
    "Small gains that build on previous gains grow slowly, then suddenly; the early flat part is where most people quit.",
    "Compound interest: returns earn returns, so growth bends upward over time.",
    ["grow slowly", "long term", "roz thoda", "seo", "learning", "audience", "savings", "waqt ke sath", "consistent"],
    [["the principal", "the base you keep adding to (skill, audience, savings)"], ["the interest", "the gain that itself starts gaining"], ["the flat early years", "the period where effort looks wasted"]],
    ["Compounding works on losses and bad habits too — direction matters more than speed.", "Nothing compounds forever; markets saturate and bodies age."]),
  P("business-funnel", "The funnel", "business", "funnel",
    "Many enter at the top, few finish at the bottom; measure each step's drop-off and fix the leakiest step first, not the top.",
    "A sales funnel: visitors → enquiries → quotes → paying clients, leaking at every step.",
    ["drop off", "convert", "enquiries but no clients", "log aate hain rukte nahi", "signup", "students leave", "leak"],
    [["the funnel steps", "each stage a person must pass"], ["the leak", "the step where most people quietly leave"], ["pouring more in the top", "more traffic / ads into a leaking funnel"]],
    ["People are not liquid: a 'leak' may be people correctly deciding it is not for them.", "Fixing the leakiest step can shift the leak downstream — re-measure after each fix."]),
  P("business-supply-demand", "Supply and demand", "business", "supply-demand",
    "Price and availability balance where supply meets demand; shortage raises value, surplus lowers it, and the balance moves.",
    "Market pricing: scarce skilled time costs more; flooded markets race to the bottom.",
    ["price", "charge more", "competition", "sasta", "mehenga", "demand zyada", "capacity full", "waiting list price"],
    [["supply", "how much of the thing exists (your time, seats, stock)"], ["demand", "how many want it at this price"], ["the clearing price", "the price where the queue just disappears"]],
    ["Trust, quality and relationships bend pure supply-demand — cheapest rarely wins for long.", "Raising price into a shortage you created by poor service punishes the wrong people."]),
  P("design-hierarchy", "Visual hierarchy", "design", "hierarchy",
    "The eye goes to the biggest, boldest, most contrasted thing first; arrange size and contrast so the most important thing is seen first.",
    "A poster: headline huge, details small — nobody reads it bottom-up.",
    ["presentation", "writing", "report", "samajh nahi aata", "important point", "slides", "cv", "first impression"],
    [["the headline", "the one point that must land first"], ["body text", "supporting detail for those who continue"], ["contrast", "whatever makes the key point stand out from the rest"]],
    ["Hierarchy can manipulate: making a weak point look huge does not make it true.", "Different audiences rank importance differently — hierarchy for whom?"]),
  P("design-pruning", "Whitespace / remove to improve", "design", "pruning",
    "Removing elements often improves the whole more than adding: every extra thing taxes attention and maintenance.",
    "A clean design: delete half the elements and what remains finally breathes.",
    ["too much", "clutter", "features", "kam karo", "simple", "overwhelming", "menu lamba", "options zyada"],
    [["whitespace", "the breathing room that makes the rest readable"], ["the deleted element", "the feature / option / commitment removed"], ["attention", "the limited budget every element spends"]],
    ["Removing the wrong thing removes the reason people came — prune by evidence, not taste alone.", "Some redundancy is safety (backups, spare capacity); not all extra is clutter."]),
  P("cooking-preparation", "Mise en place", "cooking", "preparation",
    "Prepare and lay out everything before the fast, irreversible part starts; mid-process searching is where mistakes happen.",
    "A chef's mise en place: every ingredient chopped and measured before the pan is hot.",
    ["prepare", "before starting", "tayyari", "presentation day", "exam", "launch", "last minute panic", "checklist"],
    [["the chopped ingredients", "everything gathered and checked beforehand"], ["the hot pan", "the live moment that will not wait"], ["the recipe", "the order of steps decided while calm"]],
    ["Over-preparation delays starting; some things can only be learned live.", "Fresh information mid-process may rightly change the plan — preparation is a base, not a cage."]),
  P("sport-progressive-overload", "Progressive overload", "sport", "progressive-overload",
    "Capacity grows by slightly exceeding it, recovering, and repeating; jumps that are too big cause injury, loads that never grow cause plateau.",
    "Weight training: add a little weight each week, rest, grow stronger.",
    ["improve gradually", "plateau", "stuck at same level", "practice", "roz practice", "skill grow", "too much too soon", "burnout training"],
    [["the weight", "the difficulty of the current challenge"], ["recovery", "rest and consolidation between efforts"], ["injury", "the breakdown from jumping too far, too fast"]],
    ["Bodies and minds have ceilings and bad weeks; overload without recovery is just damage.", "Progress is not always linear — plateaus can be consolidation, not failure."]),
  P("biology-selection", "Selection: keep what works", "biology", "selection",
    "Generate variety, let the environment select, keep and breed what survives; design by iteration instead of by blueprint.",
    "Evolution: variation plus selection produces fit without a designer.",
    ["try many", "ideas", "which content works", "variety", "jo chale wo rakho", "iterate", "versions"],
    [["variation", "the many versions you deliberately create"], ["selection pressure", "the real-world test that kills weak versions"], ["inheritance", "keeping the winning traits in the next round"]],
    ["Selection optimises for the test you set — a bad metric breeds clickbait, not quality.", "People and teams are not disposable variants; select ideas, not humans."]),
  P("engineering-redundancy", "Redundancy for critical parts", "engineering", "redundancy",
    "For the part whose failure is catastrophic, keep a working spare; for everything else, a spare is just cost.",
    "Aircraft systems: duplicate hydraulics so one failure is an incident, not a crash.",
    ["backup", "single point of failure", "agar ye band ho gaya", "spare", "plan b", "critical", "data loss"],
    [["the duplicated system", "the spare that actually works, tested"], ["the catastrophic failure", "the one loss you cannot afford"], ["the spare's cost", "what idle backup quietly charges you"]],
    ["An untested backup is a hope, not redundancy — test the spare.", "Duplicating everything bankrupts the project; redundancy is for critical parts only."]),
  P("education-feedback", "Spacing and retrieval", "education", "compounding",
    "Memory strengthens when recall is effortful and spaced; re-reading feels like learning but testing yourself is what sticks.",
    "Spaced repetition: review just before forgetting, each time remembering longer.",
    ["remember", "forget", "bhool jata", "memorise", "training staff", "onboarding", "seekha hua yaad"],
    [["the review interval", "the gap before the next recall attempt"], ["retrieval effort", "answering from memory instead of re-reading"], ["forgetting curve", "how fast unused knowledge fades"]],
    ["Understanding is not memorisation — spacing facts does not teach judgement.", "Cramming still wins for tomorrow's test; spacing is for keeping, not for tonight."]),
];

/* ------------------------------------------------------------------ */
/* Domain + structure detection                                        */
/* ------------------------------------------------------------------ */

const DOMAIN_CUES: Record<Exclude<TransferDomain, "unknown">, string[]> = {
  physics: ["physics", "force", "energy", "gravity", "velocity", "momentum", "heat", "pressure", "circuit", "wave", "friction"],
  software: ["software", "code", "app", "bug", "server", "database", "api", "program", "deploy", "programming"],
  business: ["business", "client", "clients", "sales", "revenue", "agency", "company", "customers", "profit", "karobar", "gahak", "order", "orders", "delivery", "shop", "dukaan", "team", "staff"],
  design: ["design", "layout", "colour", "color", "poster", "logo", "ui", "ux", "typography", "branding"],
  website: ["website", "web page", "webpage", "landing page", "seo", "wordpress", "site par", "website par"],
  marketing: ["marketing", "ads", "advertising", "audience", "followers", "campaign", "social media", "promotion"],
  finance: ["money", "invest", "investment", "loan", "debt", "savings", "stock", "budget", "paisa", "qarz", "bank"],
  health: ["health", "doctor", "pain", "disease", "medicine", "patient", "symptom", "dard", "bimari", "ilaj"],
  education: ["student", "students", "teach", "learning", "exam", "school", "study", "parhai", "seekhna", "teacher"],
  cooking: ["cook", "cooking", "recipe", "kitchen", "food", "khana", "pakana", "chef"],
  sport: ["gym", "training", "muscle", "run", "running", "cricket", "football", "exercise", "workout", "khel"],
  biology: ["biology", "plant", "animal", "evolution", "cells", "immune", "species", "nature"],
  engineering: ["engineering", "machine", "bridge", "structure", "motor", "factory", "construction", "building"],
  everyday: ["home", "ghar", "family", "routine", "habit", "time management", "daily", "roz ka"],
};

export interface TransferDomainGuess {
  domain: TransferDomain;
  confidence: number; // 0..1
  matched: string[];
}

/** Word-boundary cue match: "karun" must not match sport cue "run". */
export function cueMatches(lowText: string, cue: string): boolean {
  const c = cue.toLowerCase().trim();
  if (!c) return false;
  const esc = c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![a-z0-9])${esc}(?![a-z0-9])`).test(lowText);
}

export function detectTransferDomain(text: string): TransferDomainGuess {
  const low = String(text ?? "").toLowerCase();
  let best: TransferDomain = "unknown";
  let bestHits: string[] = [];
  let total = 0;
  for (const [domain, cues] of Object.entries(DOMAIN_CUES) as [TransferDomain, string[]][]) {
    const hits = cues.filter((c) => cueMatches(low, c));
    total += hits.length;
    if (hits.length > bestHits.length) { best = domain; bestHits = hits; }
  }
  if (!bestHits.length) return { domain: "unknown", confidence: 0, matched: [] };
  return {
    domain: best,
    confidence: Math.round(Math.min(1, bestHits.length / Math.max(1, total)) * 1000) / 1000,
    matched: bestHits,
  };
}

export interface TransferPatternHit { pattern: TransferPattern; cues: string[] }

/** Which abstract structures does this problem show? Cue-based, inspectable. */
export function detectTransferPatterns(
  text: string,
  principles: TransferPrinciple[] = BUILT_IN_TRANSFER_PRINCIPLES,
): TransferPatternHit[] {
  const low = String(text ?? "").toLowerCase();
  const byPattern = new Map<TransferPattern, Set<string>>();
  for (const p of principles) {
    for (const cue of p.cues) {
      if (cueMatches(low, cue)) {
        if (!byPattern.has(p.pattern)) byPattern.set(p.pattern, new Set());
        byPattern.get(p.pattern)!.add(cue);
      }
    }
  }
  return [...byPattern.entries()]
    .map(([pattern, cues]) => ({ pattern, cues: [...cues] }))
    .sort((a, b) => b.cues.length - a.cues.length);
}

/* ------------------------------------------------------------------ */
/* Abstraction: learned thing -> portable principle                    */
/* ------------------------------------------------------------------ */

export interface TransferAbstraction {
  pattern: TransferPattern | null;
  abstractPrinciple: string;
  /** Domain nouns stripped — what remains is structure. */
  stripped: string[];
  honestNote: string;
}

/**
 * Abstract an observation from one field into a portable
 * structure. Deterministic: classify the pattern by cues, name
 * the domain words that were stripped, never invent a pattern
 * when no structure is recognised.
 */
export function abstractTransferPrinciple(
  observation: string,
  sourceDomain: TransferDomain,
): TransferAbstraction {
  const hits = detectTransferPatterns(observation);
  const domainWords = (DOMAIN_CUES[sourceDomain as Exclude<TransferDomain, "unknown">] ?? [])
    .filter((w) => cueMatches(observation.toLowerCase(), w));
  if (!hits.length) {
    return {
      pattern: null,
      abstractPrinciple: "",
      stripped: domainWords,
      honestNote: "No known structure recognised in that observation — Kelik will not invent a principle. Describe the mechanism (what limits, feeds back, grows, queues…) and it can abstract that.",
    };
  }
  const known = BUILT_IN_TRANSFER_PRINCIPLES.find((p) => p.pattern === hits[0].pattern);
  return {
    pattern: hits[0].pattern,
    abstractPrinciple: known?.principle ?? "",
    stripped: domainWords,
    honestNote: `Structure recognised: ${hits[0].pattern} (cues: ${hits[0].cues.join(", ")}). The ${sourceDomain} nouns (${domainWords.join(", ") || "none named"}) are stripped; what transfers is the structure, not the surface.`,
  };
}

/* ------------------------------------------------------------------ */
/* User-taught principles (consent-gated, like skills/memory)          */
/* ------------------------------------------------------------------ */

export interface TransferStore { consent: boolean; principles: TransferPrinciple[] }
export const MAX_TRANSFER_PRINCIPLES = 200;
export const defaultTransferStore = (): TransferStore => ({ consent: false, principles: [] });

export function normalizeTransferStore(input: unknown): TransferStore {
  const s = (input ?? {}) as Record<string, any>;
  return {
    consent: s.consent === true,
    principles: Array.isArray(s.principles)
      ? s.principles
          .filter((p: any) => p && typeof p.name === "string" && p.name.trim() && typeof p.principle === "string" && p.principle.trim())
          .slice(0, MAX_TRANSFER_PRINCIPLES)
          .map((p: any, i: number) => ({
            id: String(p.id || `taught-${i}`).slice(0, 80),
            name: String(p.name).slice(0, 120),
            sourceDomain: (TRANSFER_DOMAINS.includes(p.sourceDomain) ? p.sourceDomain : "unknown") as TransferDomain,
            pattern: String(p.pattern || "feedback-loop") as TransferPattern,
            principle: String(p.principle).slice(0, 600),
            sourceExample: String(p.sourceExample || "").slice(0, 600),
            cues: Array.isArray(p.cues) ? p.cues.filter((c: any) => typeof c === "string").slice(0, 24).map((c: string) => c.slice(0, 60)) : [],
            mappingHints: Array.isArray(p.mappingHints)
              ? p.mappingHints.filter((m: any) => m && typeof m.source === "string" && typeof m.targetRole === "string")
                  .slice(0, 8).map((m: any) => ({ source: String(m.source).slice(0, 160), targetRole: String(m.targetRole).slice(0, 200) }))
              : [],
            breaksWhen: Array.isArray(p.breaksWhen) && p.breaksWhen.length
              ? p.breaksWhen.filter((b: any) => typeof b === "string").slice(0, 6).map((b: string) => b.slice(0, 300))
              : ["Taught principle with no stated limits — treat the analogy as untested until checked."],
            builtIn: false,
            at: Number(p.at) || 0,
          }))
      : [],
  };
}

/** Teach Kelik a principle from any field. Consent + approval, exactly like skills. */
export function learnTransferPrinciple(
  store: TransferStore,
  input: { name: string; sourceDomain: TransferDomain; observation: string; cues?: string[] },
  opts: { approved: boolean; at?: number },
): { store: TransferStore; learned: boolean; reason?: string; principle?: TransferPrinciple } {
  if (!store.consent) return { store, learned: false, reason: "Transfer learning store is off. Turn it on in Settings first." };
  if (!opts.approved) return { store, learned: false, reason: "Not learned — you didn't approve teaching this." };
  const name = String(input?.name ?? "").trim().slice(0, 120);
  const observation = String(input?.observation ?? "").trim().slice(0, 600);
  if (!name || !observation) return { store, learned: false, reason: "Give it a name and describe what you observed." };
  if (store.principles.length >= MAX_TRANSFER_PRINCIPLES) {
    return { store, learned: false, reason: `Principle store is full (${MAX_TRANSFER_PRINCIPLES}). Delete an old one first.` };
  }
  const abs = abstractTransferPrinciple(observation, input.sourceDomain);
  if (!abs.pattern) return { store, learned: false, reason: abs.honestNote };
  const principle: TransferPrinciple = {
    id: `taught-${(opts.at ?? 0).toString(36)}-${store.principles.length}`,
    name,
    sourceDomain: input.sourceDomain,
    pattern: abs.pattern,
    principle: abs.abstractPrinciple,
    sourceExample: observation,
    cues: (input.cues?.length ? input.cues : detectTransferPatterns(observation)[0]?.cues ?? [])
      .slice(0, 24).map((c) => String(c).slice(0, 60)),
    mappingHints: BUILT_IN_TRANSFER_PRINCIPLES.find((p) => p.pattern === abs.pattern)?.mappingHints ?? [],
    breaksWhen: BUILT_IN_TRANSFER_PRINCIPLES.find((p) => p.pattern === abs.pattern)?.breaksWhen
      ?? ["Taught principle — analogy untested until checked in the new field."],
    builtIn: false,
    at: opts.at ?? 0,
  };
  return {
    store: { consent: store.consent, principles: [...store.principles, principle] },
    learned: true,
    principle,
  };
}

/* ------------------------------------------------------------------ */
/* Finding + applying transfer                                         */
/* ------------------------------------------------------------------ */

export interface TransferSuggestion {
  principle: TransferPrinciple;
  targetDomain: TransferDomain;
  /** True only when source and target fields actually differ. */
  isTransfer: boolean;
  /** 0..1 structural match strength. Word-only matches stay low. */
  score: number;
  matchedCues: string[];
  why: string;
}

export function findTransferPrinciples(
  problem: string,
  opts: { store?: TransferStore; targetDomain?: TransferDomain; limit?: number } = {},
): TransferSuggestion[] {
  const text = String(problem ?? "");
  if (!text.trim()) return [];
  const target = opts.targetDomain ?? detectTransferDomain(text).domain;
  const library = [...BUILT_IN_TRANSFER_PRINCIPLES, ...(opts.store?.principles ?? [])];
  const low = text.toLowerCase();

  const scored = library.map((principle) => {
    const rawCues = principle.cues.filter((c) => cueMatches(low, c));
    // Overlapping cues ("slow" inside "slow hai") are one signal,
    // not two — keep only the longest of each overlap.
    const matchedCues = rawCues.filter(
      (c) => !rawCues.some((o) => o !== c && o.toLowerCase().includes(c.toLowerCase())),
    );
    // More independent structural cues = stronger, with diminishing
    // returns: 1 cue 0.5, 2 cues 0.67, 3 cues 0.75, 5 cues 0.83.
    const cueScore = matchedCues.length / (matchedCues.length + 1);
    const wordScore = textSimilarity(`${principle.name} ${principle.principle}`, text);
    // Structure dominates; surface word overlap alone can never
    // produce a confident suggestion (negative-transfer guard).
    let score = 0.75 * cueScore + 0.25 * wordScore;
    const isTransfer = target !== "unknown" && principle.sourceDomain !== target;
    if (isTransfer && matchedCues.length) score = Math.min(1, score + 0.08);
    if (!principle.builtIn && matchedCues.length) score = Math.min(1, score + 0.04);
    return {
      principle,
      targetDomain: target,
      isTransfer,
      score: Math.round(score * 1000) / 1000,
      matchedCues,
      why: matchedCues.length
        ? `Same structure (${principle.pattern}): problem shows ${matchedCues.join(", ")}.`
        : "Only word similarity — no shared structure detected, treat as weak.",
    } satisfies TransferSuggestion;
  });

  return scored
    .filter((s) => s.score >= 0.3 && s.matchedCues.length > 0)
    .sort((a, b) => b.score - a.score || Number(a.principle.builtIn) - Number(b.principle.builtIn))
    .slice(0, Math.max(1, opts.limit ?? 3));
}

export type TransferVerdict = "try" | "try-with-care" | "questions-only";

export interface TransferPlan {
  problem: string;
  suggestion: TransferSuggestion;
  mapping: { source: string; playsRoleOf: string }[];
  adaptedSteps: string[];
  breaksWhere: string[];
  confidence: number; // 0..1, capped for high-stakes / weak structure
  verdict: TransferVerdict;
  verify: string;
}

export function buildTransferPlan(problem: string, suggestion: TransferSuggestion): TransferPlan {
  const { principle, targetDomain } = suggestion;
  const highStakes = HIGH_STAKES_DOMAINS.includes(targetDomain);
  let confidence = suggestion.score;
  if (!suggestion.isTransfer) confidence = Math.min(confidence, 0.6);
  if (highStakes) confidence = Math.min(confidence, 0.35);
  const verdict: TransferVerdict = highStakes
    ? "questions-only"
    : confidence >= 0.65 ? "try" : "try-with-care";

  const mapping = principle.mappingHints.map((m) => ({ source: m.source, playsRoleOf: m.targetRole }));
  const adaptedSteps = highStakes
    ? [
        `Use the ${principle.sourceDomain} pattern (${principle.name}) only to form questions about this ${targetDomain} problem — not as advice.`,
        "Take those questions to a qualified professional / trusted source in this field.",
        "Do not act on the analogy itself.",
      ]
    : [
        `Name the parts in your ${targetDomain === "unknown" ? "new" : targetDomain} problem that play the roles above — if a role has no match, the analogy is weaker than it looks.`,
        `Apply the structure: ${principle.principle}`,
        "Try it at the smallest scale that can show a result, before committing the whole problem to it.",
        "Measure the outcome you predicted; if it does not move, the analogy broke — record where, and stop pushing it.",
      ];

  return {
    problem: String(problem ?? ""),
    suggestion,
    mapping,
    adaptedSteps,
    breaksWhere: [...principle.breaksWhen],
    confidence: Math.round(confidence * 1000) / 1000,
    verdict,
    verify: highStakes
      ? "Verified only by a qualified source in the target field — never by the analogy."
      : `Before/after on the one outcome this pattern predicts (structure: ${principle.pattern}); small test first, observed result decides.`,
  };
}

/** One-call: problem in, best cross-domain plan out (or honest none). */
export function transferForProblem(
  problem: string,
  opts: { store?: TransferStore; targetDomain?: TransferDomain } = {},
): { plan: TransferPlan | null; alternatives: TransferSuggestion[]; honestNote: string } {
  const suggestions = findTransferPrinciples(problem, { ...opts, limit: 3 });
  const crossDomain = suggestions.filter((s) => s.isTransfer);
  const best = crossDomain[0] ?? suggestions[0];
  if (!best) {
    return {
      plan: null,
      alternatives: [],
      honestNote: "No known structure matches this problem yet — Kelik will not force an analogy. Describe the mechanism (what is slow, growing, queuing, resisting, repeating…) or teach it a principle from a field you know.",
    };
  }
  return {
    plan: buildTransferPlan(problem, best),
    alternatives: suggestions.slice(1),
    honestNote: best.isTransfer
      ? `Cross-domain transfer: ${best.principle.sourceDomain} → ${best.targetDomain}, structure "${best.principle.pattern}". Analogy is a hypothesis — check where it breaks.`
      : `Same-field match (${best.targetDomain}) — this is ordinary recall, not transfer, and is labelled that way.`,
  };
}

export function describeTransferPlan(plan: TransferPlan, lang: "en" | "roman-urdu" = "en"): string {
  const p = plan.suggestion.principle;
  if (lang === "roman-urdu") {
    return [
      `${p.sourceDomain} se seekha hua usool "${p.name}" yahan lag sakta hai (${plan.suggestion.targetDomain} masla, structure: ${p.pattern}).`,
      `Usool: ${p.principle}`,
      `Lekin ye analogy hai, saboot nahi. Yahan toot sakti hai: ${plan.breaksWhere[0]}`,
      plan.verdict === "questions-only"
        ? "Ye hassas masla hai — analogy se sirf sawal banao, amal mahir se pooch kar karo."
        : "Chhote paimane par try karo, nateeja dekho, phir barhao.",
    ].join("\n");
  }
  return [
    `From ${p.sourceDomain}: "${p.name}" may transfer to this ${plan.suggestion.targetDomain} problem (shared structure: ${p.pattern}).`,
    `Principle: ${p.principle}`,
    `Where it can break: ${plan.breaksWhere[0]}`,
    plan.verdict === "questions-only"
      ? "High-stakes field — use this only to form questions for a qualified source, not as advice."
      : "Try it small first and measure the predicted outcome before scaling.",
  ].join("\n");
}

/* ------------------------------------------------------------------ */
/* Brain guidance (only when it applies; ordinary commands unchanged)  */
/* ------------------------------------------------------------------ */

const TRANSFER_ASK = /\b(transfer learning|cross[- ]domain|another field|different field|dusri field|doosri field|physics se|software se seekh|like in physics|like in software|analogy|naya masla|brand[- ]new problem|stuck|phans gaya|phans rahe|phans raha|phasa hua|atka hua|samajh nahi aa raha kya karun)\b/i;
// A real problem described in plain words + "what should I do":
// "orders queue mein phans rahe hain, ek banda slow hai, kya
// karun?" (Zain PC 2026-12-16) is a transfer/problem-solving
// ask, not generic chat for the model brain to guess at.
const PROBLEM_STRUCTURE = /\b(queue|phans|phasa|atka|rukawat|bottleneck|slow|waiting|delay|der lag|backlog|overload|funnel|leak|growth ruk|sales ruk|orders ruk)\b/i;
const PROBLEM_ASK = /\b(kya karun|kya karoon|kya karna chahiye|what should i do|how (do|can) i (fix|solve)|masla hal|problem solve|solve kar)\b/i;
const BROWSER_COMMAND = /\b(click|open|kholo|khol do|play|chalao|search|dhundo|find|subscribe|skip ad|type|likho|scroll|turn on|turn off)\b[^.]*\b(vercel|github|youtube|chrome|browser|project|repo|page|site|deployments?|video|song)\b|\b(vercel|github|youtube|chrome|browser|project|repo)\b[^.]*\b(kholo|khol do|open karo|click)\b/i;

export function isTransferLearningAsk(text: string): boolean {
  const t = String(text ?? "");
  if (BROWSER_COMMAND.test(t)) return false; // action executes, never analogy (Zain PC 3.20.71)
  if (TRANSFER_ASK.test(t)) return true;
  return PROBLEM_STRUCTURE.test(t) && PROBLEM_ASK.test(t) && !BROWSER_COMMAND.test(t);
}

/**
 * Local transfer reply for the chat route: principle, mapping,
 * adapted steps and where the analogy breaks — answered here,
 * never sent to the model brain to improvise (Zain PC: the
 * brain answered "I could not work out a safe next step").
 * Null when this is not a transfer/problem ask.
 */
export function transferReply(text: string, store?: TransferStore): string | null {
  const t = String(text ?? "").trim();
  if (!t || !isTransferLearningAsk(t)) return null;
  const roman = /\b(mein|hai|hain|kya|karun|rahe|banda|masla|nahi|karo)\b/i.test(t);
  const { plan, honestNote } = transferForProblem(t, { store });
  if (!plan) return roman
    ? "Is masle ki structure abhi pehchan nahi paya, is liye zabardasti analogy nahi banaunga. Ye batao: kahan ruk raha hai, kya slow hai, kya queue mein khara hai — phir dusri field ka usool laga kar deta hun."
    : honestNote;
  const steps = plan.adaptedSteps.map((s, i) => `${i + 1}. ${s}`).join("\n");
  const mapping = plan.mapping.map((m) => `- ${m.source} = ${m.playsRoleOf}`).join("\n");
  return `${describeTransferPlan(plan, roman ? "roman-urdu" : "en")}\n${roman ? "Mapping:" : "Mapping:"}\n${mapping}\n${roman ? "Steps:" : "Steps:"}\n${steps}\n${roman ? "Check:" : "Verify:"} ${plan.verify}`;
}

export const TRANSFER_LEARNING_GUIDANCE = [
  "Transfer learning: when a problem is new, look for its STRUCTURE (bottleneck, feedback loop, compounding, queue, inertia, entropy, leverage, funnel, selection…) and recall how that structure behaves in a field you know — physics, software, business, design, cooking, sport — not only websites.",
  "Show the mapping (this part plays the role of that part), adapt the solution, and always state where the analogy breaks. An analogy is a hypothesis to test small, never proof.",
  "Same-field recall is not transfer; label it honestly. For health, money, legal or safety problems, analogies may only suggest questions for a qualified source.",
].join("\n");

/** Guidance block for the brain goal; "" when transfer does not apply. */
export function transferGuidance(text: string, store?: TransferStore): string {
  const t = String(text ?? "");
  if (!isTransferLearningAsk(t)) return "";
  const { plan, honestNote } = transferForProblem(t, { store });
  const lines = [TRANSFER_LEARNING_GUIDANCE, honestNote];
  if (plan) lines.push(describeTransferPlan(plan));
  return lines.join("\n");
}
