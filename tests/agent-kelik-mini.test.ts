/**
 * Kelik Mini (3.20.32): Kelik's own small model, trained from scratch
 * (model/train_kelik_mini.py). These sentences are paraphrases that are
 * NOT in the training templates — the model must generalise, not memorise.
 */
import { describe, expect, it } from "vitest";

import { KELIK_MINI_INTENTS, KELIK_MINI_META, predictKelikIntent } from "../src/agent/kelik-mini.js";

const CASES: [string, string][] = [
  ["I run a small bakery and want a site for it", "create_website"],
  ["mere salon ke liye ek website bana dein", "create_website"],
  ["customers ko online cheezen khareedni chahiye website se", "add_shop"],
  ["let people reserve appointments through the site", "add_booking"],
  ["sab ke liye website online kar do", "publish_site"],
  ["homepage mobile par theek nahi dikh raha", "fix_problem"],
  ["zara chrome khol do", "open_app"],
  ["koi pakistani gaana sunna hai", "play_music"],
  ["site ke colours purane lag rahe hain badal do", "change_design"],
  ["prices ka ek page aur add kar do", "add_page"],
  ["visitors message bhej saken aisa form lagao", "add_form"],
  ["google search mein meri site kyun nahi aati", "seo_help"],
  ["model kahan se select hota hai settings mein", "settings"],
  ["pc use karne ki saari permissions band kar do", "permissions"],
  ["website ka backup le lo pehle", "backup_restore"],
  ["site live hai ya band hai batao", "check_status"],
  ["salam kelik tum kya kya kar sakte ho", "greeting_help"],
  ["yar aj boht thak gaya hun bas baat karni thi", "conversation_chat"],
  ["click the sign in button", "mouse_control"],
  ["sign in button par click karo", "mouse_control"],
];

describe("kelik mini model", () => {
  it("is a small model trained from scratch, shipped offline", () => {
    expect(KELIK_MINI_META.trainedFromScratch).toBe(true);
    expect(KELIK_MINI_META.offline).toBe(true);
    expect(KELIK_MINI_META.parameters).toBe(1_208_814); // Mini v6.8 robot
    expect(KELIK_MINI_META.testAccuracy).toBeGreaterThan(0.9);
    expect(KELIK_MINI_INTENTS.length).toBe(46);
  });

  it.each(CASES)("understands unseen paraphrase: %s", (text, intent) => {
    const result = predictKelikIntent(text);
    expect(result.intent).toBe(intent);
    expect(result.confidence).toBeGreaterThan(0.3);
    expect(result.unknown).toBe(false);
    expect(result.nextStep.length).toBeGreaterThan(10);
  });

  it("is deterministic and reports top three", () => {
    const a = predictKelikIntent("play a pakistani song please");
    const b = predictKelikIntent("play a pakistani song please");
    expect(a).toEqual(b);
    expect(a.top).toHaveLength(3);
    expect(a.top[0]?.intent).toBe("play_music");
  });

  it("admits unknown input instead of guessing silently", () => {
    const result = predictKelikIntent("zxqw vbnm kjhg");
    expect(result.unknown).toBe(true);
    expect(result.needsClarification).toBe(true);
  });
});
