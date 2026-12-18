import { describe, it, expect } from "vitest";
import { compile } from "../src/compiler.js";
import { AVAILABLE_LANGS, isSupportedLang, translate, translatedKeys } from "../src/i18n/index.js";
import { ERROR_CODES } from "../src/grammar.js";

const MISSING_SOURCE = `PAGE "Broken"\nHEAD\n    TITLE "Broken"\nEND HEAD\nBODY\n    IMAGE\n        ALT "Missing its source"\n    END\nEND BODY\nEND PAGE\n`;

describe("i18n: English only", () => {
  it("ships English only", () => {
    expect(AVAILABLE_LANGS).toEqual(["en"]);
    expect(isSupportedLang("en")).toBe(true);
    expect(isSupportedLang("ur")).toBe(false);
  });
  it("English covers every diagnostic code", () => {
    for (const { code } of ERROR_CODES) {
      expect(translate("en", code).fallback).toBe(false);
      expect(translate("en", code).text.length).toBeGreaterThan(0);
    }
    expect(translatedKeys("ur")).toEqual([]);
    expect(translate("ur", "explain.pageSummary").text).toBe("Page summary");
  });
  it("diagnostics stay English even if ur is requested", () => {
    const diagnostic = compile(MISSING_SOURCE, { lang: "ur" }).diagnostics.find((d) => d.code === "KL3002");
    expect(diagnostic?.message).toBe("Missing required property SOURCE in IMAGE");
    expect(diagnostic?.lang).toBeUndefined();
  });
});
