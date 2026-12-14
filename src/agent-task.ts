/**
 * AGENT construct (3.20.41): a declarative agent task in Kelik
 * source. The page declares WHAT the agent may do; the Kelik
 * desktop/CLI agent (model brain + screen + mouse/keyboard)
 * runs it under exactly these limits. Closed vocabulary: tools
 * are enumerated, payment/login/password tools do not exist and
 * naming them is a compile error (KL3185), steps are capped,
 * risky steps always confirm.
 *
 *   AGENT "book-table"
 *       GOAL "Book a table for two on Friday evening"
 *       ALLOW "look,click,type,key,open_url"
 *       MAXSTEPS "20"
 *       CONFIRM "risky"
 *       LABEL "Book with Kelik"
 *   END AGENT
 */
import type { Prop } from "./ast.js";

export const AGENT_NAME_RE = /^[a-z][a-z0-9-]{0,60}$/;

export const AGENT_TOOLS: readonly string[] = [
  "look", "click", "double_click", "right_click", "move", "drag",
  "scroll", "type", "key", "open_app", "close_app", "open_url",
  "search_web", "play_song", "read_file", "write_file",
  "run_command", "delete_file", "install", "wait",
];

export const AGENT_FORBIDDEN_TOOLS: readonly string[] = [
  "payment", "pay", "checkout", "login", "password", "credentials", "otp",
];

export interface AgentTask {
  name: string;
  goal: string;
  allow: string[];
  maxSteps: number;
  confirm: "risky" | "always";
  label: string;
}

export function propValue(props: Prop[], name: string): string | undefined {
  const p = props.find((x) => x.name === name);
  return p && typeof p.value === "string" ? p.value : undefined;
}

/** Normalise an AGENT node's props into a task (defaults applied). */
export function agentTaskFromProps(name: string, props: Prop[]): AgentTask {
  const allowRaw = propValue(props, "ALLOW");
  const allow = allowRaw
    ? allowRaw.split(",").map((t) => t.trim().toLowerCase()).filter((t) => AGENT_TOOLS.includes(t))
    : [...AGENT_TOOLS];
  const stepsRaw = Number(propValue(props, "MAXSTEPS"));
  return {
    name,
    goal: (propValue(props, "GOAL") || "").trim(),
    allow: [...new Set(allow)],
    maxSteps: Number.isInteger(stepsRaw) && stepsRaw >= 1 && stepsRaw <= 40 ? stepsRaw : 25,
    confirm: propValue(props, "CONFIRM")?.trim().toLowerCase() === "always" ? "always" : "risky",
    label: (propValue(props, "LABEL") || "Do it with Kelik").trim().slice(0, 80) || "Do it with Kelik",
  };
}

/** Visible card text (HTML + canvas mirror token, one source). */
export function agentVisibleLabel(task: AgentTask): string {
  return `${task.label}: ${task.goal}`;
}
