/**
 * Track A guarantees (spec 3.10): typed DATA, the accessibility
 * proof section, budget enforcement with explicit relaxation,
 * form destination taint basics, strict colour/size validation
 * and local-link checking.
 */

import { describe, it, expect } from "vitest";
import { compile } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import { print } from "../src/printer.js";
import { verifyDocument } from "../src/verify.js";
import { applyFix } from "../src/fixes.js";
import { extractProof } from "../src/proof.js";
import { seedRecords, validateRecordValues, extractDataSchema } from "../src/data/schema.js";
import { buildDataRuntime } from "../src/data/runtime.js";
import { loadProject } from "../src/project.js";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function page(body: string, headExtra = "", extra = ""): string {
  return [
    'PAGE "Demo"',
    "HEAD",
    '    TITLE "Demo"',
    ...(headExtra ? [headExtra] : []),
    "END HEAD",
    ...(extra ? [extra] : []),
    "BODY",
    "    MAIN",
    body,
    "    END",
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");
}

function codes(source: string, options?: Parameters<typeof compile>[1]): string[] {
  return compile(source, options).diagnostics.map((d) => d.code);
}

function diag(source: string, code: string, options?: Parameters<typeof compile>[1]) {
  return compile(source, options).diagnostics.find((d) => d.code === code);
}

/* ------------------------------------------------------------------ */
/* Typed DATA                                                          */
/* ------------------------------------------------------------------ */

const MENU = page(
  '        H1 "Menu"\n        DATATABLE "menu"\n            TITLE "Menu"\n        END DATATABLE',
  "",
  [
    'DATA "menu" GITHUB "owner/repo"',
    '    FIELD "name" TEXT REQUIRED',
    '    FIELD "price" MONEY REQUIRED',
    '    FIELD "available" BOOL',
    '    FIELD "photo" IMAGE',
    '    FIELD "link" URL',
    '    FIELD "kind" ENUM "starter,main,dessert" REQUIRED',
    "",
    "    RECORD",
    '        "name" "Soup of the day"',
    '        "price" "4.50"',
    '        "available" TRUE',
    '        "photo" "images/soup.jpg"',
    '        "link" "https://example.com/soup"',
    '        "kind" "starter"',
    "    END RECORD",
    "END DATA",
  ].join("\n"),
);

describe("typed DATA: RECORD validation", () => {
  it("compiles a fully typed table with valid seed records", () => {
    const result = compile(MENU);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).not.toBeNull();
  });

  it("KL3077: value type mismatches (money, date, url, image, bool)", () => {
    expect(codes(MENU.replace('"price" "4.50"', '"price" "free"'))).toContain("KL3077");
    expect(codes(MENU.replace('"photo" "images/soup.jpg"', '"photo" "images/soup.txt"'))).toContain("KL3077");
    expect(codes(MENU.replace('"link" "https://example.com/soup"', '"link" "not a url"'))).toContain("KL3077");
    expect(codes(MENU.replace('"available" TRUE', '"available" "yes"'))).toContain("KL3077");
    const dated = MENU.replace('FIELD "available" BOOL', 'FIELD "available" DATE').replace(
      '"available" TRUE',
      '"available" "2026-02-30"',
    );
    expect(codes(dated)).toContain("KL3077");
  });

  it("KL3077 fix repairs a money value to two decimals", () => {
    const bad = MENU.replace('"price" "4.50"', '"price" "4.5 pounds"');
    const d = diag(bad, "KL3077");
    expect(d?.fix).toBeDefined();
    const fixed = applyFix(bad, d!);
    expect(fixed).toContain('"price" "4.50"');
  });

  it("KL3078: missing required field, and required field present but empty", () => {
    const missing = MENU.replace('        "price" "4.50"\n', "");
    const d = diag(missing, "KL3078");
    expect(d).toBeDefined();
    expect(d?.fix?.edits[0]?.newText).toContain('"price"');
    expect(codes(MENU.replace('"name" "Soup of the day"', '"name" ""'))).toContain("KL3078");
  });

  it("KL3079: unknown field with a rename fix", () => {
    const d = diag(MENU.replace('"price" "4.50"', '"prce" "4.50"'), "KL3079");
    expect(d).toBeDefined();
    expect(d?.fix?.description).toContain("price");
  });

  it("KL3081: ENUM value outside the declared set, with closest fix", () => {
    const d = diag(MENU.replace('"kind" "starter"', '"kind" "strter"'), "KL3081");
    expect(d).toBeDefined();
    expect(d?.fix?.edits[0]?.newText).toContain("starter");
  });

  it("KL3082: duplicate field entry in one RECORD", () => {
    const dup = MENU.replace(
      '        "price" "4.50"\n',
      '        "price" "4.50"\n        "price" "5.00"\n',
    );
    expect(codes(dup)).toContain("KL3082");
  });

  it("KL3077: PRIVATE and OWNER fields cannot be seeded", () => {
    const priv = MENU.replace('FIELD "photo" IMAGE', 'FIELD "photo" IMAGE PRIVATE');
    expect(codes(priv)).toContain("KL3077");
    const owned = MENU.replace(
      'FIELD "kind" ENUM "starter,main,dessert" REQUIRED',
      'FIELD "kind" ENUM "starter,main,dessert" REQUIRED\n    FIELD "owner_id" OWNER',
    ).replace('        "kind" "starter"\n', '        "kind" "starter"\n        "owner_id" "user-1"\n');
    // OWNER seeding is rejected (KL3077) on any backend.
    expect(codes(owned)).toContain("KL3077");
  });

  it("KL3080: untyped DATA with RECORDs compiles with a warning", () => {
    const untyped = page(
      '        H1 "Notes"\n        DATATABLE "notes"\n            TITLE "Notes"\n        END DATATABLE',
      "",
      ['DATA "notes" GITHUB "owner/repo"', "    RECORD", '        "text" "hello"', "    END RECORD", "END DATA"].join("\n"),
    );
    const result = compile(untyped);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3080");
    expect(result.html).not.toBeNull();
  });

  it("RECORD blocks round-trip through the printer", () => {
    const { ast } = parse(MENU);
    expect(ast).not.toBeNull();
    const printed = print(ast!);
    expect(printed).toContain("RECORD");
    expect(printed).toContain('"kind" "starter"');
    const reparsed = parse(printed);
    expect(reparsed.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("seedRecords builds deterministic seed rows; validateRecordValues agrees", () => {
    const { ast } = parse(MENU);
    const table = ast!.page!.data[0]!;
    const seeds = seedRecords(table, "2026-01-01T00:00:00.000Z");
    expect(seeds).toHaveLength(1);
    expect(seeds[0]?.id).toBe("seed-1");
    expect(seeds[0]?.fields.available).toBe("true");
    const schema = extractDataSchema(ast!.page!)[0]!;
    expect(schema.fields.find((f) => f.name === "kind")?.type).toBe("CHOICE");
    expect(validateRecordValues(schema, seeds[0]!.fields)).toEqual([]);
    expect(validateRecordValues(schema, { ...seeds[0]!.fields, kind: "brunch" })).not.toEqual([]);
  });
});

describe("typed DATA: field uses", () => {
  const view = (props: string) =>
    MENU.replace(
      'DATATABLE "menu"\n            TITLE "Menu"',
      `DATATABLE "menu"\n            TITLE "Menu"\n${props}`,
    );

  it("KL3083: FILTER value must match the field type", () => {
    expect(codes(view('            FILTER "price=cheap"'))).toContain("KL3083");
    expect(codes(view('            FILTER "price=4.50"'))).not.toContain("KL3083");
    expect(codes(view('            FILTER "kind=brunch"'))).toContain("KL3083");
  });

  it("KL3083: FILTER status must be a queue status", () => {
    expect(codes(view('            FILTER "status=banana"'))).toContain("KL3083");
    expect(codes(view('            FILTER "status=approved"'))).not.toContain("KL3083");
  });

  it("unknown FILTER/SEARCH/SORT fields carry closest-field fixes", () => {
    const filter = diag(view('            FILTER "prce=4.50"'), "KL3034");
    expect(filter?.fix?.description).toContain("price");
    const sort = diag(view('            SORT "prce asc"'), "KL3066");
    expect(sort?.fix?.description).toContain("price");
    const search = diag(view('            SEARCH "nme"'), "KL3066");
    expect(search?.fix?.description).toContain("name");
  });

  it("DATASTATS SUM over a non-numeric field is diagnosed with a fix", () => {
    const stats = MENU.replace(
      'DATATABLE "menu"\n            TITLE "Menu"\n        END DATATABLE',
      'DATASTATS "menu"\n            TITLE "Stats"\n            SUM "name"\n        END DATASTATS',
    );
    const d = compile(stats).diagnostics.find((x) => x.fix?.description.includes("price"));
    expect(d).toBeDefined();
  });
});

/* ------------------------------------------------------------------ */
/* Accessibility proof                                                 */
/* ------------------------------------------------------------------ */

const A11Y_PAGE = page(
  [
    '        H1 "Book a lesson"',
    '        P "Friendly local instructors."',
    "        IMAGE",
    '            SOURCE "images/car.jpg"',
    '            ALT "Instructor car"',
    "        END",
    "        BUTTON",
    '            TEXT "Book now"',
    '            URL "book.html"',
    "        END",
    '        FORM "Enquiry"',
    '            ACTION "https://example.com/hook"',
    "            INPUT",
    '                TYPE "EMAIL"',
    '                NAME "Email"',
    "            END",
    "            BUTTON",
    '                TEXT "Send"',
    '                ACTION "SUBMIT_FORM"',
    "            END",
    "        END FORM",
  ].join("\n"),
);

describe("accessibility proof section", () => {
  it("proof carries tap-target and form-label claims; verify recomputes them", () => {
    for (const target of ["html", "canvas"] as const) {
      const result = compile(A11Y_PAGE, { target });
      expect(result.html, target).not.toBeNull();
      expect(result.proof?.a11y.tapTargets?.[0]).toBeGreaterThan(0);
      expect(result.proof?.a11y.formLabels).toEqual([1, 1, true]);
      const report = verifyDocument(result.html!);
      expect(report.ok, target).toBe(true);
      const names = report.claims.map((c) => c.name);
      expect(names).toContain("a11y-section");
      expect(names).toContain("a11y-tap-targets");
      expect(names).toContain("a11y-form-labels");
      expect(names).toContain("a11y-checks");
    }
  });

  it("all-pass pages omit checks (canonical) but verify still reports per-check results", () => {
    const result = compile(A11Y_PAGE, { target: "html" });
    expect(result.proof?.a11y.checks).toBeUndefined();
    const checks = verifyDocument(result.html!).claims.find((c) => c.name === "a11y-checks");
    expect(checks?.ok).toBe(true);
    expect(checks?.detail).toContain("tap-targets pass");
  });

  it("a failing check is recorded in the proof checks map", () => {
    const lowContrast = A11Y_PAGE.replace(
      'P "Friendly local instructors."',
      'P "Friendly local instructors."\n        STYLE\n            COLOR "#AAAAAA"\n        END',
    );
    // Page-level low contrast via STYLE colour on P text:
    const source = page('        H1 "Hi"\n        P "Pale text."', "", "").replace(
      'TITLE "Demo"',
      'TITLE "Demo"',
    );
    const pale = source.replace(
      "END HEAD",
      'END HEAD\nSTYLE\n    COLOR "#AAAAAA"\nEND STYLE',
    );
    const result = compile(pale, { target: "html" });
    expect(result.proof?.a11y.checks?.contrast).toBe(false);
    expect(verifyDocument(result.html!).ok).toBe(true);
    expect(lowContrast).toContain("COLOR");
  });

  it("verify fails when the a11y section is removed or tampered with", () => {
    const result = compile(A11Y_PAGE, { target: "html" });
    const doc = result.html!;
    const proof = extractProof(doc).fromComment!;
    const tampered = JSON.parse(JSON.stringify(proof)) as typeof proof;
    tampered.a11y.tapTargets = [99, 99, true];
    const tamperedDoc = doc
      .replace(/<!--kelik-proof:[\s\S]*?-->/, `<!--kelik-proof:${JSON.stringify(tampered)}-->`)
      .replace(/<meta name="kelik-proof" content='[^']*'>/, `<meta name="kelik-proof" content='${JSON.stringify(tampered)}'>`);
    const report = verifyDocument(tamperedDoc);
    expect(report.ok).toBe(false);
    expect(report.claims.find((c) => c.name === "a11y-tap-targets")?.ok).toBe(false);

    const stripped = JSON.parse(JSON.stringify(proof)) as Record<string, unknown>;
    delete stripped.a11y;
    const strippedDoc = doc
      .replace(/<!--kelik-proof:[\s\S]*?-->/, `<!--kelik-proof:${JSON.stringify(stripped)}-->`)
      .replace(/<meta name="kelik-proof" content='[^']*'>/, `<meta name="kelik-proof" content='${JSON.stringify(stripped)}'>`);
    const strippedReport = verifyDocument(strippedDoc);
    expect(strippedReport.ok).toBe(false);
    expect(strippedReport.claims.find((c) => c.name === "a11y-section")?.ok).toBe(false);
  });

  it("KL3084: INPUT with an unusable NAME warns with a label fix", () => {
    const bad = A11Y_PAGE.replace('NAME "Email"', 'NAME "!!!"');
    const d = diag(bad, "KL3084");
    expect(d?.severity).toBe("warning");
    expect(d?.fix?.edits[0]?.newText).toContain("Email");
    const empty = A11Y_PAGE.replace('NAME "Email"', 'NAME ""');
    expect(codes(empty)).toContain("KL3084");
  });
});

/* ------------------------------------------------------------------ */
/* Budget enforcement                                                  */
/* ------------------------------------------------------------------ */

const IMAGES = [
  '        H1 "Gallery"',
  "        IMAGE",
  '            SOURCE "https://cdn.example.com/a.jpg"',
  '            ALT "A"',
  "        END",
  "        IMAGE",
  '            SOURCE "https://cdn.example.com/b.jpg"',
  '            ALT "B"',
  "        END",
  "        IMAGE",
  '            SOURCE "https://cdn.example.com/c.jpg"',
  '            ALT "C"',
  "        END",
].join("\n");

describe("budget enforcement", () => {
  it("KL3085: request budget exceeded is a compile error", () => {
    const result = compile(page(IMAGES, '    REQUESTS "2"'));
    expect(result.html).toBeNull();
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3085");
    expect(result.stats.externalRequests).toBe(3);
    expect(result.stats.requestBudgetOk).toBe(false);
    expect(result.proof?.requestBudget).toEqual([2, false]);
  });

  it("request budget within limit compiles and verifies", () => {
    const result = compile(page(IMAGES, '    REQUESTS "3"'));
    expect(result.html).not.toBeNull();
    expect(result.proof?.requestBudget).toEqual([3, true]);
    expect(verifyDocument(result.html!).ok).toBe(true);
  });

  it("KL3086: RELAXED request budget compiles, records the reason, verifies", () => {
    const result = compile(page(IMAGES, '    REQUESTS "2" RELAXED "Hero gallery needs three photos"'));
    expect(result.html).not.toBeNull();
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3086");
    expect(result.proof?.requestBudget).toEqual([2, false]);
    expect(result.proof?.requestBudgetRelaxed).toBe("Hero gallery needs three photos");
    const report = verifyDocument(result.html!);
    expect(report.ok).toBe(true);
    expect(report.claims.find((c) => c.name === "request-budget")?.detail).toContain("relaxed");
  });

  it("KL3086: RELAXED byte budget compiles and verifies", () => {
    const result = compile(page('        H1 "Hi"', '    BUDGET "1KB" RELAXED "Launch page, trim later"'));
    expect(result.html).not.toBeNull();
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3086");
    expect(result.proof?.budgetRelaxed).toBe("Launch page, trim later");
    expect(verifyDocument(result.html!).ok).toBe(true);
  });

  it("standalone BUDGET RELAXED relaxes the project default budget", () => {
    const result = compile(page('        H1 "Hi"', '    BUDGET RELAXED "Project default too tight for launch"'), {
      defaultBudget: 1000,
    });
    expect(result.html).not.toBeNull();
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3086");
  });

  it("KL3087/KL3088: malformed REQUESTS and reasonless RELAXED", () => {
    expect(codes(page('        H1 "Hi"', '    REQUESTS "three"'))).toContain("KL3087");
    expect(codes(page('        H1 "Hi"', '    BUDGET "10KB" RELAXED'))).toContain("KL3088");
    expect(codes(page('        H1 "Hi"', '    REQUESTS "3" RELAXED ""'))).toContain("KL3088");
  });

  it("project requestBudget applies via compile option and kelik.json", () => {
    const viaOption = compile(page(IMAGES), { defaultRequestBudget: 1 });
    expect(viaOption.diagnostics.map((d) => d.code)).toContain("KL3085");

    const dir = mkdtempSync(join(tmpdir(), "kelik-guarantees-"));
    try {
      writeFileSync(join(dir, "kelik.json"), JSON.stringify({ requestBudget: 5 }));
      expect(loadProject(dir).project.requestBudget).toBe(5);
      writeFileSync(join(dir, "kelik.json"), JSON.stringify({ requestBudget: "lots" }));
      const bad = loadProject(dir);
      expect(bad.diagnostics.map((d) => d.code)).toContain("KL4002");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("verify fails an over-budget proof without a recorded relaxation", () => {
    const result = compile(page(IMAGES, '    REQUESTS "2" RELAXED "ok"'));
    const proof = extractProof(result.html!).fromComment!;
    const tampered = JSON.parse(JSON.stringify(proof)) as typeof proof;
    delete tampered.requestBudgetRelaxed;
    const doc = result.html!
      .replace(/<!--kelik-proof:[\s\S]*?-->/, `<!--kelik-proof:${JSON.stringify(tampered)}-->`)
      .replace(/<meta name="kelik-proof" content='[^']*'>/, `<meta name="kelik-proof" content='${JSON.stringify(tampered)}'>`);
    const report = verifyDocument(doc);
    expect(report.claims.find((c) => c.name === "request-budget")?.ok).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* Form destinations (taint basics)                                    */
/* ------------------------------------------------------------------ */

const ROUTED = page(
  [
    '        H1 "Contact"',
    '        FORM "Contact"',
    '            DESTINATION "crm" "https://hooks.example.com/crm"',
    '            DESTINATION "email" "web3forms"',
    '            KEY "test-access-key-123"',
    "            INPUT",
    '                TYPE "EMAIL"',
    '                NAME "Email"',
    '                SEND "crm,email"',
    "            END",
    "            INPUT",
    '                TYPE "TEL"',
    '                NAME "Phone"',
    '                SEND "crm"',
    "            END",
    "            BUTTON",
    '                TEXT "Send"',
    '                ACTION "SUBMIT_FORM"',
    "            END",
    "        END FORM",
  ].join("\n"),
);

describe("form destinations", () => {
  it("routed form compiles on both targets; proof and verify agree on destinations", () => {
    for (const target of ["html", "canvas"] as const) {
      const result = compile(ROUTED, { target });
      expect(result.html, target).not.toBeNull();
      expect(result.html).toContain("data-destinations");
      expect(result.proof?.forms?.destinations).toEqual([
        { name: "crm", host: "hooks.example.com", fields: ["Email", "Phone"] },
        { name: "email", host: "api.web3forms.com", fields: ["Email"] },
      ]);
      expect(result.proof?.forms?.hosts).toEqual(["api.web3forms.com", "hooks.example.com"]);
      const report = verifyDocument(result.html!);
      expect(report.ok, target).toBe(true);
      expect(report.claims.find((c) => c.name === "form-destinations")?.ok).toBe(true);
    }
  });

  it("routed runtime posts per-destination field subsets", () => {
    const html = compile(ROUTED, { target: "html" }).html!;
    expect(html).toContain("data-destinations");
    expect(html).toContain("Promise.all");
    const canvas = compile(ROUTED, { target: "canvas" }).html!;
    expect(canvas).toContain('"dst"');
  });

  it("KL3089: collected field with no SEND is rejected with an insert fix", () => {
    const d = diag(ROUTED.replace('                SEND "crm"\n', ""), "KL3089");
    expect(d).toBeDefined();
    expect(d?.fix?.edits[0]?.newText).toContain('SEND "crm"');
  });

  it("KL3090: SEND to an undeclared destination is rejected", () => {
    const d = diag(ROUTED.replace('SEND "crm"', 'SEND "salesforce"'), "KL3090");
    expect(d).toBeDefined();
    expect(d?.fix?.description).toContain("crm");
  });

  it("KL3091: invalid DESTINATION name, reserved name, duplicate, bad endpoint", () => {
    expect(codes(ROUTED.replace('DESTINATION "crm"', 'DESTINATION "CRM!"'))).toContain("KL3091");
    expect(codes(ROUTED.replace('DESTINATION "crm"', 'DESTINATION "action"'))).toContain("KL3091");
    expect(
      codes(ROUTED.replace('DESTINATION "email" "web3forms"', 'DESTINATION "crm" "web3forms"')),
    ).toContain("KL3091");
    expect(
      codes(ROUTED.replace('"https://hooks.example.com/crm"', '"http://hooks.example.com/crm"')),
    ).toContain("KL3091");
  });

  it("KL3092: declared destination receiving no fields warns", () => {
    const withUnused = ROUTED.replace(
      '            KEY "test-access-key-123"',
      '            DESTINATION "archive" "https://hooks.example.com/archive"\n            KEY "test-access-key-123"',
    );
    expect(codes(withUnused)).toContain("KL3092");
  });

  it("SEND \"action\" routes to the ACTION endpoint", () => {
    const withAction = ROUTED.replace(
      '            DESTINATION "crm" "https://hooks.example.com/crm"',
      '            ACTION "https://example.com/main"\n            DESTINATION "crm" "https://hooks.example.com/crm"',
    ).replace('SEND "crm,email"', 'SEND "crm,email,action"');
    const result = compile(withAction);
    expect(result.html).not.toBeNull();
    expect(result.proof?.forms?.destinations).toContainEqual({
      name: "action",
      host: "example.com",
      fields: ["Email"],
    });
  });

  it("legacy ACTION form and no-ACTION form keep their old behaviour", () => {
    const legacy = compile(A11Y_PAGE);
    expect(legacy.html).not.toBeNull();
    expect(legacy.diagnostics.map((d) => d.code)).not.toContain("KL3089");
    expect(legacy.proof?.forms?.destinations).toBeUndefined();

    const noAction = A11Y_PAGE.replace('            ACTION "https://example.com/hook"\n', "");
    const result = compile(noAction);
    expect(result.html).not.toBeNull();
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3041");
  });

  it("DESTINATION and SEND round-trip through the printer", () => {
    const { ast } = parse(ROUTED);
    const printed = print(ast!);
    expect(printed).toContain('DESTINATION "crm" "https://hooks.example.com/crm"');
    expect(printed).toContain('SEND "crm,email"');
  });
});

/* ------------------------------------------------------------------ */
/* Strict colour and size validation                                   */
/* ------------------------------------------------------------------ */

describe("strict colour validation (KL3093)", () => {
  const withStyle = (prop: string) =>
    page('        H1 "Hi"\n        P "Text."').replace("END HEAD", `END HEAD\nSTYLE\n    ${prop}\nEND STYLE`);

  it("accepts valid colour forms", () => {
    for (const value of ["#0B6", "#0B6E", "#0B6E4F", "#0B6E4F80", "rgb(11, 110, 79)", "rgba(11,110,79,0.5)", "rgb(11 110 79 / 50%)", "hsl(160, 82%, 24%)", "hsla(160 82% 24% / 0.5)", "rebeccapurple", "transparent"]) {
      expect(codes(withStyle(`COLOR "${value}"`)), value).not.toContain("KL3093");
    }
  });

  it("rejects malformed colours with fixes", () => {
    const five = diag(withStyle('COLOR "#0B6E4"'), "KL3093");
    expect(five?.fix?.edits[0]?.newText).toContain("#0B6E44");
    expect(codes(withStyle('COLOR "#GGGGGG"'))).toContain("KL3093");
    expect(codes(withStyle('COLOR "rgb(1,2)"'))).toContain("KL3093");
    expect(codes(withStyle('COLOR "hsl(160, 82, 24)"'))).toContain("KL3093");
    expect(codes(withStyle('COLOR "gren"'))).toContain("KL3093");
    expect(codes(withStyle('COLOR "currentColor"'))).toContain("KL3093");
  });

  it("validates colours in BORDER, SHADOW, STROKE, OVERLAY and gradients", () => {
    const button = (prop: string) =>
      page(`        H1 "Hi"\n        BUTTON\n            TEXT "Go"\n            URL "go.html"\n            ${prop}\n        END`);
    expect(codes(button('BORDER "2px solid #0B6E4"'))).toContain("KL3093");
    expect(codes(button('SHADOW "0 2px 10px #0B6E4"'))).toContain("KL3093");
    expect(codes(button('BACKGROUND "linear-gradient(#0B6E4, #FFFFFF)"'))).toContain("KL3093");
    expect(codes(button('BACKGROUND "linear-gradient(90deg, #0B6E4F, #FFFFFF)"'))).not.toContain("KL3093");
    const overlay = page(
      '        H1 "Hi"\n        SECTION\n            BACKGROUNDIMAGE "images/hero.jpg"\n            BGALT "Hero"\n            OVERLAY "#0B6E4"\n            P "Text"\n        END',
    );
    expect(codes(overlay)).toContain("KL3093");
  });

  it("validates token colours at the use site", () => {
    const source = page('        H1 "Hi"\n        P "Text."').replace(
      "END HEAD",
      'END HEAD\nSTYLE\n    COLOR TOKEN "brand"\nEND STYLE',
    );
    const result = compile(source, {
      expand: {
        resolveInclude: () => null,
        resolveLayout: () => null,
        tokens: { brand: "#0B6E4" },
        projectStyles: null,
        pages: [],
      },
    });
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3093");
  });
});

describe("strict size validation (KL3026)", () => {
  const withStyle = (prop: string) =>
    page('        H1 "Hi"\n        P "Text."').replace("END HEAD", `END HEAD\nSTYLE\n    ${prop}\nEND STYLE`);

  it("accepts valid sizes across units and forms", () => {
    for (const value of ["17px", "1.5rem", "2em", "90%", "5vw", "10vh", "20ch", "0", "clamp(30px,5vw,44px)"]) {
      expect(codes(withStyle(`SIZE "${value}"`)), value).not.toContain("KL3026");
    }
    expect(codes(withStyle('LINEHEIGHT "1.15"'))).not.toContain("KL3026");
    expect(codes(withStyle('WIDTH "1100px"'))).not.toContain("KL3026");
    expect(codes(withStyle('PADDING "10px 20px"'))).not.toContain("KL3026");
    expect(codes(withStyle('MARGIN "0 auto"'))).not.toContain("KL3026");
  });

  it("rejects invalid units with unit-suggestion fixes", () => {
    const pixels = diag(withStyle('SIZE "17pixels"'), "KL3026");
    expect(pixels?.fix?.edits[0]?.newText).toContain("17px");
    const percent = diag(withStyle('SIZE "50percent"'), "KL3026");
    expect(percent?.fix?.edits[0]?.newText).toContain("50%");
    expect(codes(withStyle('GUTTER "20em"'))).toContain("KL3026");
    expect(codes(withStyle('PADDING "10px 20pixels"'))).toContain("KL3026");
    expect(codes(withStyle('SIZE "clamp(30px,5vw,44pixels)"'))).toContain("KL3026");
  });
});

/* ------------------------------------------------------------------ */
/* Local-link checking                                                 */
/* ------------------------------------------------------------------ */

describe("local-link checking", () => {
  const links = page(
    [
      '        H1 "Home"',
      "        LINK",
      '            TEXT "Prices"',
      '            URL "prices.html"',
      "        END",
      "        LINK",
      '            TEXT "External"',
      '            URL "https://example.com/prices"',
      "        END",
      "        LINK",
      '            TEXT "Email"',
      '            URL "mailto:hi@example.com"',
      "        END",
      "        LINK",
      '            TEXT "Top"',
      '            URL "#top"',
      "        END",
    ].join("\n"),
  );

  it("authoritative project mode: missing page is KL3094 with a fix", () => {
    const result = compile(links, {
      knownPages: { paths: ["index.html", "prices.html"], authoritative: true, currentPage: "index.html" },
    });
    expect(result.diagnostics.filter((d) => d.code === "KL3094")).toEqual([]);
    const broken = compile(links.replace("prices.html", "pricess.html"), {
      knownPages: { paths: ["index.html", "prices.html"], authoritative: true, currentPage: "index.html" },
    });
    const d = broken.diagnostics.find((x) => x.code === "KL3094");
    expect(d?.severity).toBe("error");
    expect(d?.fix?.edits[0]?.newText).toContain("prices.html");
  });

  it("partial mode: unverifiable target is a KL3095 warning; external/mailto/anchors unchecked", () => {
    const result = compile(links, { sourceName: "index.kelik" });
    const warnings = result.diagnostics.filter((d) => d.code === "KL3095");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.message).toContain("prices.html");
    expect(result.html).not.toBeNull();
  });

  it("no page context: links are not checked (pure API snippets)", () => {
    const result = compile(links.replace("prices.html", "pricess.html"));
    expect(result.diagnostics.map((d) => d.code)).not.toContain("KL3094");
    expect(result.diagnostics.map((d) => d.code)).not.toContain("KL3095");
  });

  it("resolves relative paths and extensionless targets in project mode", () => {
    const nested = page(
      '        H1 "Guide"\n        LINK\n            TEXT "Prices"\n            URL "../prices"\n        END',
    );
    const result = compile(nested, {
      knownPages: {
        paths: ["index.html", "prices.html", "guides/start.html"],
        authoritative: true,
        currentPage: "guides/start.html",
      },
    });
    expect(result.diagnostics.filter((d) => d.code === "KL3094")).toEqual([]);
  });
});

describe("data runtime typed validation (3.10)", () => {
  it("the emitted runtime parses and carries the typed checks + IMAGE/URL rendering", () => {
    const js = buildDataRuntime();
    // Regression: regexes inside the runtime template literal must
    // be double-escaped or the emitted string fails to parse.
    expect(() => new Function(js)).not.toThrow();
    expect(js).toContain("must be a phone number");
    expect(js).toContain("must be an amount like 4.50");
    expect(js).toContain("kd-img");
    expect(js).toContain("must be an image URL or path");
  });
});
