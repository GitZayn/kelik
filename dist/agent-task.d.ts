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
export declare const AGENT_NAME_RE: RegExp;
export declare const AGENT_TOOLS: readonly string[];
export declare const AGENT_FORBIDDEN_TOOLS: readonly string[];
export interface AgentTask {
    name: string;
    goal: string;
    allow: string[];
    maxSteps: number;
    confirm: "risky" | "always";
    label: string;
}
export declare function propValue(props: Prop[], name: string): string | undefined;
/** Normalise an AGENT node's props into a task (defaults applied). */
export declare function agentTaskFromProps(name: string, props: Prop[]): AgentTask;
/** Visible card text (HTML + canvas mirror token, one source). */
export declare function agentVisibleLabel(task: AgentTask): string;
