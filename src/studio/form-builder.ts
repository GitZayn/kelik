/**
 * Kelik Studio — Form builder depth: field types, conditional
 * fields, multi-step wizards, spam screening and inbox-ready
 * submissions. Pure and browser-safe.
 *
 * The builder compiles down to the language's real FORM/INPUT/
 * STEP/SHOWIF constructs, so the generated page gets the
 * compiler's honeypot, honest delivery states and proof claims
 * for free. Submissions normalise into the same enquiry shape
 * the Studio inbox reads (src/studio/inbox.ts).
 */

import { normaliseEnquiry, type FormEnquiry } from "./inbox.js";

export type FormFieldType =
  | "text" | "email" | "tel" | "number" | "date"
  | "textarea" | "select" | "pills" | "password";

export const FORM_FIELD_TYPES: { id: FormFieldType; label: string; kelikType: string; needsOptions: boolean }[] = [
  { id: "text", label: "Short text", kelikType: "TEXT", needsOptions: false },
  { id: "email", label: "Email", kelikType: "EMAIL", needsOptions: false },
  { id: "tel", label: "Phone", kelikType: "TEL", needsOptions: false },
  { id: "number", label: "Number", kelikType: "NUMBER", needsOptions: false },
  { id: "date", label: "Date", kelikType: "DATE", needsOptions: false },
  { id: "textarea", label: "Long text", kelikType: "TEXTAREA", needsOptions: false },
  { id: "select", label: "Dropdown", kelikType: "SELECT", needsOptions: true },
  { id: "pills", label: "Tap choices (multi-select)", kelikType: "PILLS", needsOptions: true },
  { id: "password", label: "Password", kelikType: "PASSWORD", needsOptions: false },
];

export interface FormCondition {
  /** Name of the field being watched. */
  field: string;
  operator: "EQUALS" | "NOTEQUALS" | "EMPTY" | "NOTEMPTY";
  value?: string;
}

export interface FormFieldDef {
  /** Submitted field name, also the visible label. Unique per form. */
  name: string;
  type: FormFieldType;
  required: boolean;
  placeholder?: string;
  options?: string[];
  /** Step label for multi-step forms ("" = single-step form). */
  step?: string;
  showIf?: FormCondition;
  /** Small help text shown above the field. */
  help?: string;
}

export interface FormDef {
  title: string;
  /** https endpoint, "web3forms", or "" (honestly unconnected). */
  action: string;
  /** Web3Forms access key when action is "web3forms". */
  key?: string;
  subject?: string;
  success?: string;
  fields: FormFieldDef[];
  submitLabel?: string;
}

export function validateFormDef(def: FormDef): string[] {
  const errors: string[] = [];
  if (!def.title.trim()) errors.push("Form title is required.");
  if (def.fields.length === 0) errors.push("Add at least one field.");
  const names = new Set<string>();
  const steps = new Set<string>();
  for (const field of def.fields) {
    const name = field.name.trim();
    if (!name) errors.push("Every field needs a name.");
    if (names.has(name.toLowerCase())) errors.push(`Two fields are both called "${name}" — field names must be unique.`);
    names.add(name.toLowerCase());
    const type = FORM_FIELD_TYPES.find((t) => t.id === field.type);
    if (!type) errors.push(`"${name}" has an unknown field type "${field.type}".`);
    if (type?.needsOptions && (field.options ?? []).filter((o) => o.trim() !== "").length < 2)
      errors.push(`"${name}" needs at least two choices.`);
    if (field.step?.trim()) steps.add(field.step.trim());
    if (field.showIf) {
      if (!def.fields.some((f) => f.name === field.showIf?.field && f.name !== field.name))
        errors.push(`"${name}" shows conditionally on "${field.showIf.field}", which is not another field in this form.`);
      if ((field.showIf.operator === "EQUALS" || field.showIf.operator === "NOTEQUALS") && !(field.showIf.value ?? "").trim())
        errors.push(`"${name}" condition needs a value to compare against.`);
    }
  }
  const stepped = def.fields.filter((f) => f.step?.trim()).length;
  if (stepped > 0 && stepped < def.fields.length)
    errors.push("Multi-step forms need every field inside a step — give the remaining fields a step label too.");
  if (steps.size === 1) errors.push("A multi-step form needs at least two steps (or remove the step label).");
  if (def.action.trim() !== "" && def.action.trim().toLowerCase() !== "web3forms") {
    let ok = false;
    try {
      const url = new URL(def.action.trim());
      ok = url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
    } catch { ok = false; }
    if (!ok) errors.push("Form endpoint must be an https address (or \"web3forms\").");
  }
  return errors;
}

function q(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, " ")}"`;
}

function fieldSource(field: FormFieldDef, indent: string): string[] {
  const type = FORM_FIELD_TYPES.find((t) => t.id === field.type);
  const lines: string[] = [];
  if (field.help?.trim()) lines.push(`${indent}P ${q(field.help.trim())}`);
  lines.push(`${indent}INPUT`);
  lines.push(`${indent}  TYPE ${q(type?.kelikType ?? "TEXT")}`);
  lines.push(`${indent}  NAME ${q(field.name.trim())}`);
  if (field.placeholder?.trim()) lines.push(`${indent}  PLACEHOLDER ${q(field.placeholder.trim())}`);
  if (type?.needsOptions)
    lines.push(`${indent}  OPTIONS ${q((field.options ?? []).map((o) => o.trim()).filter(Boolean).join("|"))}`);
  if (field.required) lines.push(`${indent}  REQUIRED TRUE`);
  if (field.showIf) {
    const cond = field.showIf;
    const spec = cond.operator === "EMPTY" || cond.operator === "NOTEMPTY"
      ? `${cond.field} ${cond.operator}`
      : `${cond.field} ${cond.operator} ${cond.value ?? ""}`;
    lines.push(`${indent}  SHOWIF ${q(spec)}`);
  }
  lines.push(`${indent}END`);
  return lines;
}

/**
 * Compile a form definition to Kelik FORM source (multi-step
 * when fields carry 2+ step labels; conditional fields become
 * SHOWIF, so hidden fields never submit).
 */
export function formDefToSource(def: FormDef): string {
  const errors = validateFormDef(def);
  if (errors.length > 0) throw new Error(errors.join(" "));
  const steps: string[] = [];
  for (const field of def.fields) {
    const step = field.step?.trim() ?? "";
    if (step && !steps.includes(step)) steps.push(step);
  }
  const wizard = steps.length >= 2;
  const lines: string[] = [`FORM ${q(def.title.trim())}${wizard ? " STEPS" : ""}`];
  if (def.action.trim()) lines.push(`  ACTION ${q(def.action.trim())}`);
  if (def.key?.trim()) lines.push(`  KEY ${q(def.key.trim())}`);
  if (def.subject?.trim()) lines.push(`  SUBJECT ${q(def.subject.trim())}`);
  if (def.success?.trim()) lines.push(`  SUCCESS ${q(def.success.trim())}`);
  const submit = [
    `    BUTTON`,
    `      TEXT ${q(def.submitLabel?.trim() || "Send")}`,
    `      ACTION "SUBMIT_FORM"`,
    `    END`,
  ];
  if (!wizard) {
    for (const field of def.fields) lines.push(...fieldSource(field, "  "));
    lines.push(...submit.map((l) => l.replace(/^    /, "  ").replace(/^      /, "    ")));
  } else {
    steps.forEach((step, index) => {
      lines.push(`  STEP ${q(step)}`);
      for (const field of def.fields.filter((f) => f.step?.trim() === step))
        lines.push(...fieldSource(field, "    "));
      if (index === steps.length - 1) lines.push(...submit);
      lines.push(`  END STEP`);
    });
  }
  lines.push(`END FORM`);
  return lines.join("\n");
}

/** Insert a built form as a section at the end of a page BODY. */
export function insertFormIntoPage(source: string, def: FormDef): string {
  const form = formDefToSource(def).split("\n").map((l) => `  ${l}`).join("\n");
  const section = [`  SECTION`, `    PADDING "56px 24px"`, form, `  END SECTION`].join("\n");
  const lines = source.split("\n");
  const bodyEnd = lines.findIndex((l) => /^\s*END BODY\s*$/.test(l));
  if (bodyEnd === -1) throw new Error("This page has no BODY to insert the form into.");
  lines.splice(bodyEnd, 0, section);
  return lines.join("\n");
}

/* ---------------- Submission validation + spam ---------------- */

export interface SubmissionResult {
  ok: boolean;
  /** Field name → plain-English problem. */
  errors: Record<string, string>;
  /** Values that passed, hidden conditional fields removed. */
  values: Record<string, string>;
  spam: SpamVerdict;
}

export interface SpamVerdict {
  score: number; // 0 clean … 100 certain spam
  verdict: "clean" | "review" | "spam";
  reasons: string[];
}

const SPAM_WORDS = [
  "crypto investment", "guaranteed income", "seo services", "buy followers",
  "casino bonus", "viagra", "lottery winner", "wire transfer", "seo ranking",
  "backlinks", "passive income", "work from home opportunity",
];

/**
 * Spam screening beyond the compiler's honeypot: filled honeypot
 * is certain spam; link stuffing, known pitch phrases, shouting
 * and impossibly fast fills raise the score. Honest thresholds:
 * >=70 spam (drop), 35-69 review (keep, flagged), else clean.
 */
export function spamCheck(
  values: Record<string, string>,
  signals: { honeypotFilled?: boolean; fillSeconds?: number } = {},
): SpamVerdict {
  const reasons: string[] = [];
  let score = 0;
  if (signals.honeypotFilled) {
    return { score: 100, verdict: "spam", reasons: ["Honeypot field was filled — only bots see that field."] };
  }
  const text = Object.values(values).join(" ");
  const links = (text.match(/https?:\/\/|www\./gi) ?? []).length;
  if (links >= 3) { score += 45; reasons.push(`Contains ${links} links.`); }
  else if (links === 2) { score += 20; reasons.push("Contains 2 links."); }
  const lower = text.toLowerCase();
  let phraseScore = 0;
  for (const phrase of SPAM_WORDS) {
    if (lower.includes(phrase) && phraseScore < 70) {
      phraseScore += 35;
      reasons.push(`Contains a known spam pitch: “${phrase}”.`);
    }
  }
  score += phraseScore;
  const letters = text.replace(/[^a-zA-Z]/g, "");
  if (letters.length > 40 && letters.replace(/[^A-Z]/g, "").length / letters.length > 0.8) {
    score += 15; reasons.push("Almost all capital letters.");
  }
  if (signals.fillSeconds !== undefined && signals.fillSeconds < 2) {
    score += 30; reasons.push(`Form filled in ${signals.fillSeconds}s — faster than a person types.`);
  }
  if (/(.)\1{9,}/.test(text)) { score += 15; reasons.push("Long repeated-character run."); }
  score = Math.min(100, score);
  return { score, verdict: score >= 70 ? "spam" : score >= 35 ? "review" : "clean", reasons };
}

function conditionMet(cond: FormCondition, values: Record<string, string>): boolean {
  const actual = (values[cond.field] ?? "").trim();
  switch (cond.operator) {
    case "EMPTY": return actual === "";
    case "NOTEMPTY": return actual !== "";
    case "EQUALS": return actual.toLowerCase() === (cond.value ?? "").trim().toLowerCase();
    case "NOTEQUALS": return actual.toLowerCase() !== (cond.value ?? "").trim().toLowerCase();
  }
}

/**
 * Validate one submission against the definition. Conditional
 * fields whose condition is not met are dropped (never stored,
 * never required), matching the page runtime's SHOWIF rule.
 */
export function validateSubmission(
  def: FormDef,
  raw: Record<string, string>,
  signals: { honeypotFilled?: boolean; fillSeconds?: number } = {},
): SubmissionResult {
  const errors: Record<string, string> = {};
  const values: Record<string, string> = {};
  for (const field of def.fields) {
    if (field.showIf && !conditionMet(field.showIf, raw)) continue;
    const value = (raw[field.name] ?? "").trim();
    if (value === "") {
      if (field.required) errors[field.name] = `${field.name} is required.`;
      continue;
    }
    if (field.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
      errors[field.name] = `${field.name} must be a valid email address.`;
    else if (field.type === "number" && Number.isNaN(Number(value)))
      errors[field.name] = `${field.name} must be a number.`;
    else if (field.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(value))
      errors[field.name] = `${field.name} must be a date.`;
    else if (field.type === "select" && !(field.options ?? []).includes(value))
      errors[field.name] = `${field.name} must be one of: ${(field.options ?? []).join(", ")}.`;
    else if (field.type === "pills") {
      const picked = value.split(",").map((v) => v.trim()).filter(Boolean);
      if (picked.some((v) => !(field.options ?? []).includes(v)))
        errors[field.name] = `${field.name} contains a choice that is not on the list.`;
    }
    if (!errors[field.name]) values[field.name] = value;
  }
  const spam = spamCheck(values, signals);
  return { ok: Object.keys(errors).length === 0 && spam.verdict !== "spam", errors, values, spam };
}

/**
 * Turn an accepted submission into a Studio inbox enquiry.
 * Spam-verdict submissions throw instead of landing in the inbox.
 */
export function submissionToEnquiry(
  def: FormDef,
  result: SubmissionResult,
  now: string = new Date().toISOString(),
): FormEnquiry {
  if (result.spam.verdict === "spam")
    throw new Error(`Submission dropped as spam (${result.spam.reasons.join(" ")})`);
  if (Object.keys(result.errors).length > 0)
    throw new Error(Object.values(result.errors).join(" "));
  return normaliseEnquiry(
    {
      id: `form-${now}-${Math.abs([...now].reduce((a, c) => a * 31 + c.charCodeAt(0), 7))}`,
      createdAt: now,
      form: def.title,
      status: "new",
      ...result.values,
      ...(result.spam.verdict === "review" ? { "Spam check": `Flagged for review: ${result.spam.reasons.join(" ")}` } : {}),
    },
    "local",
  );
}
