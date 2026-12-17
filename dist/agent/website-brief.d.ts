/**
 * Chat website brief (Zain 2026-12-16: no Studio open, details
 * in chat). Turns the user's chat words into an engine Brief so
 * create-website builds with the real design engine (200k
 * design-ideas direction + UK design priors), never a generic
 * placeholder page.
 *
 * Zain PC 2026-12-17: a detailed Roman Urdu gym prompt
 * ("London mein ek premium gym ki website banao. Bold
 * brutalist style, black white aur red colours. Home, Classes,
 * Trainers, Pricing aur Contact pages hon...") failed: the
 * whole first clause became the business name, type stayed
 * generic, pages/style/palette were dropped, and Kelik asked
 * "Naam bata do". A detailed prompt must build: derive a
 * sensible name when none is given, parse type/city/pages/
 * style/palette/sections from English + Roman Urdu words.
 * Only stated facts are used for contact/prices/reviews —
 * those are never invented.
 */
import type { Brief } from "../engine/brief.js";
export declare function parseChatWebsiteBrief(text: string, target?: string): Brief;
