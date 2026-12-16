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

const TYPE_RULES: [RegExp, string][] = [
  [/\b(driving school|driving lessons?|instructor)\b/i, "driving-school"],
  [/\b(restaurant|cafe|café|bakery|takeaway|pizza|burger|coffee shop|food)\b/i, "restaurant"],
  [/\b(salon|barber|hair|beauty|nails|spa|grooming)\b/i, "salon"],
  [/\b(plumber|electrician|builder|roofing|carpenter|handyman|gardener|cleaning|decorator|trades?)\b/i, "trades"],
];

export function parseChatWebsiteBrief(text: string, target = ""): Brief {
  const raw = String(text ?? "").replace(/^create a website\.?\s*brief from user:\s*/i, "").trim();
  const phone = raw.match(/(?:\+44\s?|0)(?:7\d{3}[\s-]?\d{6}|7\d{9}|\d{4}[\s-]?\d{6}|\d{3}[\s-]?\d{3}[\s-]?\d{4})/)?.[0]?.trim();
  const email = raw.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0];
  // Name: first clause before a comma/dash, unless it is just the
  // command itself ("create a website for my bakery").
  let name = "";
  const forM = raw.match(/\b(?:website|site|page)\s+for\s+(?:the\s+|a\s+)?([^,.;]+)/i);
  const firstClause = raw.split(/[,;—-]/)[0]?.trim() ?? "";
  if (forM?.[1] && !/^(me|us)$/i.test(forM[1].trim())) name = forM[1].trim();
  else if (firstClause && !/^(create|make|build|design|banao|website|please)\b/i.test(firstClause)
      && firstClause.split(/\s+/).length <= 6) name = firstClause;
  if (!name && target && !/^__/.test(target))
    name = target.replace(/^(a\s+)?(website|site)\s+(for\s+)?/i, "").trim();
  name = (name || "My Website").replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 60);
  const type = TYPE_RULES.find(([re]) => re.test(raw))?.[1] ?? "generic-business";
  const city = raw.match(/\bin\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)\b/)?.[1];
  const services: { name: string }[] = [];
  for (const [re, label] of [
    [/\bbooking\b/i, "Booking"], [/\bprices?\b|\bpricing\b/i, "Prices"],
    [/\bcontact form\b/i, "Contact form"], [/\bautomatic lessons?\b/i, "Automatic lessons"],
    [/\bmanual lessons?\b/i, "Manual lessons"], [/\bmenu\b/i, "Menu"],
    [/\bgallery\b/i, "Gallery"], [/\bonline ordering\b|\border online\b/i, "Online ordering"],
  ] as [RegExp, string][]) if (re.test(raw)) services.push({ name: label });
  // Description must never be the command itself ("create a
  // website for my bakery" as hero copy was a real bug).
  const description = raw
    .replace(/^(please\s+)?(create|make|build|design|develop|banao|bana do)\s+(a\s+|an\s+|the\s+|meri\s+|mere\s+)?(website|web site|site|page)\s*(for\s+[^,.;]+)?[.,;:]?\s*/i, "")
    .trim();
  return {
    name, type,
    ...(description && description.toLowerCase() !== name.toLowerCase()
      ? { description: description.slice(0, 400) } : {}),
    request: raw,
    ...(city ? { location: { city } } : {}),
    ...((phone || email) ? { contact: {
      ...(phone ? { phone: phone.replace(/[\s-]/g, ""), phoneDisplay: phone } : {}),
      ...(email ? { email } : {}),
    } } : {}),
    ...(services.length ? { services } : {}),
  };
}
