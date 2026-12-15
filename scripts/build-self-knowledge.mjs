#!/usr/bin/env node
/** Sync Kelik self-knowledge from repo: package version + engine tool registry. */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
let tools = [];
try {
  const reg = JSON.parse(readFileSync(join(root, "docs/engine-tools.json"), "utf8"));
  tools = (reg.tools ?? reg.loop ?? []).map((t) => typeof t === "string" ? t : (t.name ?? "")).filter(Boolean);
} catch { /* registry optional */ }
const data = {
  version: pkg.version,
  syncedFrom: `package.json + docs/engine-tools.json @ ${pkg.version}`,
  can: [
    "Generate complete multi-page websites from a brief, with unique design, QA and repair",
    "Talk by voice and text, English and Roman Urdu, with context",
    "Use its own browser and a Chrome extension with a visible mouse, after permission",
    "Read images, point at a colour/object in an image, generate images",
    "Answer knowledge questions from its docs with sources, and search the internet",
    "Remember preferences/projects only with consent, on the user's PC",
    "Optional Thursday learning (off by default): masked chat text trains Kelik Mini every Thursday, then raw chats are deleted within 14 days; user can turn off and delete pending chats any time",
    "Connect Gmail/Calendar/Drive/YouTube/Facebook in the browser (user logs in)",
  ],
  cannot: [
    "Type passwords, OTPs or card details — always the user's step",
    "Send messages to real people without draft approval",
    "Copy another website exactly — similar design with its own look only",
    "Identify people by name from camera/images",
  ],
  limits: [
    "Kelik Mini is a small intent model, not a large language model; writing uses the configured/free model",
    "Live talk is snapshot-per-utterance, not continuous video understanding",
    "One-tap OAuth connectors are not switched on yet; browser-connect is the current route",
    "Generated website imagery is artwork until real photos are provided",
  ],
  tools,
};
writeFileSync(join(root, "src/agent/self-knowledge.json"), JSON.stringify(data, null, 2) + "\n");
console.log(`self-knowledge synced: Kelik ${data.version}, ${tools.length} tools`);
