/**
 * Chat website brief (Zain 2026-12-16: no Studio open, details
 * in chat). Turns the user's chat words into an engine Brief so
 * create-website builds with the real design engine (200k
 * design-ideas direction + UK design priors), never a generic
 * placeholder page. Only facts the user stated are used:
 * name, phone, email, city and requested features are parsed
 * from their words; nothing is invented.
 */
import type { Brief } from "../engine/brief.js";
export declare function parseChatWebsiteBrief(text: string, target?: string): Brief;
