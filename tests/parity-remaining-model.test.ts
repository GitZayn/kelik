import { describe, expect, it } from "vitest";
import {
  applyInlineTextEdit,
  applyLayerMeta,
  applyStyleProps,
  applyTemplateEdit,
  assertUnlocked,
  canRedoHistory,
  canUndoHistory,
  classDeleteWarning,
  createHistory,
  currentHistoryEntry,
  deleteClass,
  editClassProps,
  extractStyleProps,
  formatLayerComment,
  isLayerLocked,
  jumpToHistory,
  listClasses,
  listLayers,
  listTemplates,
  lockedLayerMessage,
  moveBlock,
  parseLayerMeta,
  pasteStyleOnly,
  pushHistory,
  redoHistory,
  removeLayerMeta,
  renameClass,
  renameLayer,
  setLayerLocked,
  templateEditWarning,
  undoHistory,
} from "../src/studio/builder-remaining.js";
import {
  BOOKING_REMINDER_NOTE,
  DEFAULT_REMINDER_CONFIG,
  dueReminders,
  markReminderSent,
  markRemindersSent,
  parseReminderConfig,
  reminderKey,
  reminderMessage,
  validateReminderConfig,
  type Booking,
} from "../src/studio/booking.js";
import { parse } from "../src/parser.js";

const PAGE = [
  'PAGE "Home"',
  "  STYLES",
  '    CLASS "card"',
  '      BACKGROUND "#FFFFFF"',
  '      PADDING "20px"',
  "      HOVER",
  '        SHADOW "card"',
  "      END",
  "    END",
  '    CLASS "featured"',
  '      EXTENDS "card"',
  '      BORDER "2px solid #0B3D66"',
  "    END",
  '    CLASS "unused"',
  '      COLOR "#999999"',
  "    END",
  "  END STYLES",
  "  BODY",
  "    HEADER",
  '      H2 "Site name"',
  "    END HEADER",
  "    MAIN",
  "      SECTION",
  '        BACKGROUND "#0B3D66"',
  '        COLOR "#FFFFFF"',
  '        CLASS "featured"',
  '        H1 "Welcome"',
  '        P "First section body."',
  "        COLUMNS",
  "          DIV",
  '            CLASS "card"',
  '            H3 "Left"',
  '            P "Left body."',
  "          END",
  "          DIV",
  '            H3 "Right"',
  '            P "Right body."',
  "          END",
  "        END",
  "      END SECTION",
  "      SECTION",
  '        PADDING "40px"',
  '        H2 "Second"',
  '        LINK',
  '          TEXT "Book now"',
  '          URL "contact.html"',
  "        END",
  "      END SECTION",
  "    END MAIN",
  "    FOOTER",
  '      P "Footer note"',
  "    END FOOTER",
  "  END BODY",
  "END PAGE",
  "",
].join("\n");
// Sections: 0 HEADER, 1 hero SECTION (in MAIN), 2 second SECTION, 3 FOOTER.

function expectParses(source: string): void {
  const { ast, diagnostics } = parse(source);
  expect(ast?.page).not.toBeNull();
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
}

describe("navigator rename / lock", () => {
  it("stores metadata in a comment immediately before the block", () => {
    const named = renameLayer(PAGE, 1, "Hero");
    expect(named).toContain('      // kelik:layer name="Hero"\n      SECTION');
    expect(parseLayerMeta(named, 1)).toEqual({ name: "Hero", locked: false });
    expectParses(named);
  });

  it("merges rename and lock, and removes the comment when cleared", () => {
    let source = renameLayer(PAGE, { section: 1, path: "0" }, "Headline");
    source = setLayerLocked(source, { section: 1, path: "0" }, true);
    expect(parseLayerMeta(source, { section: 1, path: "0" })).toEqual({
      name: "Headline",
      locked: true,
    });
    expect(isLayerLocked(source, { section: 1, path: "0" })).toBe(true);
    source = setLayerLocked(source, { section: 1, path: "0" }, false);
    expect(parseLayerMeta(source, { section: 1, path: "0" })).toEqual({
      name: "Headline",
      locked: false,
    });
    source = removeLayerMeta(source, { section: 1, path: "0" });
    expect(source).not.toContain("kelik:layer");
    expect(source).toBe(PAGE);
  });

  it("escapes quotes in layer names and lists every layer", () => {
    const source = applyLayerMeta(PAGE, 2, { name: 'Say "hi"', locked: true });
    expect(source).toContain('name="Say \\"hi\\"" locked=true');
    expect(parseLayerMeta(source, 2).name).toBe('Say "hi"');
    const layers = listLayers(source);
    expect(layers.find((l) => l.section === 2 && l.path === "self")).toMatchObject({
      kind: "SECTION",
      name: 'Say "hi"',
      locked: true,
    });
    expect(layers.find((l) => l.section === 1 && l.path === "2.0")).toMatchObject({ kind: "DIV" });
    expect(formatLayerComment({ name: null, locked: true }, "  ")).toBe(
      "  // kelik:layer locked=true",
    );
  });

  it("locked blocks refuse edit/delete/move with an English risk message", () => {
    const locked = setLayerLocked(renameLayer(PAGE, 1, "Hero"), 1, true);
    expect(() => assertUnlocked(locked, 1, "edit")).toThrow(/"Hero" is locked/);
    expect(() => assertUnlocked(locked, 1, "delete")).toThrow(/cannot be deleted/);
    expect(() => assertUnlocked(locked, { section: 1, path: "0" }, "edit")).toThrow(/locked/);
    expect(() => applyInlineTextEdit(locked, { section: 1, path: "0" }, "Nope")).toThrow(/locked/);
    expect(() => applyStyleProps(locked, { COLOR: "#000000" }, 1)).toThrow(/locked/);
    expect(() => moveBlock(locked, 1, null, 0)).toThrow(/locked/);
    expect(lockedLayerMessage(null, "move")).toContain("cannot be moved");
    // Unlocking itself always works.
    expect(isLayerLocked(setLayerLocked(locked, 1, false), 1)).toBe(false);
  });

  it("a locked descendant blocks deleting or moving its parent", () => {
    const lockedChild = setLayerLocked(PAGE, { section: 1, path: "2.0" }, true);
    expect(() => assertUnlocked(lockedChild, 1, "edit")).not.toThrow();
    expect(() => assertUnlocked(lockedChild, 1, "delete")).toThrow(/locked/);
    expect(() => moveBlock(lockedChild, 1, null, 0)).toThrow(/locked/);
  });
});

describe("style-only paste", () => {
  it("extracts only style props, never content or identity", () => {
    const block = [
      "SECTION",
      '  BACKGROUND "#111111"',
      '  PADDING "10px"',
      '  CLASS "card"',
      '  ID "hero"',
      '  H1 "Secret headline"',
      "END",
    ].join("\n");
    expect(extractStyleProps(block)).toEqual({ BACKGROUND: "#111111", PADDING: "10px" });
    expect(extractStyleProps(PAGE, 1)).toEqual({ BACKGROUND: "#0B3D66", COLOR: "#FFFFFF" });
    expect(extractStyleProps('CLASS "x"\n  COLOR "#123456"\nEND\n')).toEqual({ COLOR: "#123456" });
  });

  it("replaces style lines only; content, class and children stay", () => {
    const next = applyStyleProps(PAGE, { BACKGROUND: "#FF0000", RADIUS: "12px" }, 1);
    expect(next).toContain('BACKGROUND "#FF0000"');
    expect(next).toContain('RADIUS "12px"');
    expect(next).not.toContain('COLOR "#FFFFFF"');
    expect(next).toContain('CLASS "featured"');
    expect(next).toContain('H1 "Welcome"');
    expect(next).toContain('P "Left body."');
    expectParses(next);
  });

  it("pastes from a copied block and converts one-line leaves to block form", () => {
    const copied = 'DIV\n  BACKGROUND "#ABCDEF"\n  P "Copied words"\nEND\n';
    const next = pasteStyleOnly(PAGE, copied, { section: 1, path: "0" });
    expect(next).toContain('BACKGROUND "#ABCDEF"');
    expect(next).toContain('TEXT "Welcome"');
    expect(next).not.toContain("Copied words");
    expectParses(next);
  });

  it("refuses non-style props and unsafe values", () => {
    expect(() => applyStyleProps(PAGE, { TEXT: "Hijack" }, 1)).toThrow(/not a style prop/);
    expect(() => applyStyleProps(PAGE, { COLOR: "red; } body { display:none" }, 1)).toThrow(/Unsafe/);
  });
});

describe("classes manager", () => {
  it("lists definitions with props, variants, usage and pages", () => {
    const classes = listClasses(PAGE);
    const card = classes.find((c) => c.name === "card");
    expect(card).toMatchObject({
      props: { BACKGROUND: "#FFFFFF", PADDING: "20px" },
      variants: { hover: { SHADOW: "card" } },
      usageCount: 2, // one CLASS ref + one EXTENDS
      pages: ["this page"],
      definedIn: ["this page"],
    });
    expect(classes.find((c) => c.name === "featured")?.extends).toBe("card");
    expect(classes.find((c) => c.name === "unused")?.usageCount).toBe(0);
  });

  it("counts usage across a project files map", () => {
    const other = PAGE.replace('H1 "Welcome"', 'H1 "Other"');
    const classes = listClasses({ "index.kelik": PAGE, "about.kelik": other });
    const card = classes.find((c) => c.name === "card");
    expect(card?.usageCount).toBe(4);
    expect(card?.pages).toEqual(["index.kelik", "about.kelik"]);
    expect(card?.definedIn).toEqual(["index.kelik", "about.kelik"]);
  });

  it("renames the definition, CLASS refs and EXTENDS together", () => {
    const next = renameClass(PAGE, "card", "panel");
    expect(next).toContain('CLASS "panel"');
    expect(next).toContain('EXTENDS "panel"');
    expect(next).toContain('CLASS "panel"');
    expect(next).not.toContain('CLASS "card"');
    expect(next).not.toContain('EXTENDS "card"');
    expectParses(next);
    expect(() => renameClass(PAGE, "card", "featured")).toThrow(/already exists/);
    expect(() => renameClass(PAGE, "card", "9bad")).toThrow(/not a valid class name/);
    expect(() => renameClass(PAGE, "missing", "x")).toThrow(/not defined/);
  });

  it("refuses deleting a used class unless forced, then strips refs", () => {
    expect(() => deleteClass(PAGE, "card")).toThrow(/still used 2 time\(s\)/);
    const forced = deleteClass(PAGE, "card", { force: true });
    expect(forced).not.toContain('CLASS "card"');
    expect(forced).not.toContain("EXTENDS");
    expectParses(forced);
    const clean = deleteClass(PAGE, "unused");
    expect(clean).not.toContain('CLASS "unused"');
    expectParses(clean);
    const info = listClasses(PAGE).find((c) => c.name === "card");
    expect(classDeleteWarning(info as never)).toContain("cannot be undone");
  });

  it("edits base and variant props, creating and removing variants", () => {
    let next = editClassProps(PAGE, "card", { PADDING: "32px", COLOR: "#111111", BACKGROUND: "" });
    expect(next).toContain('PADDING "32px"');
    expect(next).toContain('COLOR "#111111"');
    expect(next).not.toContain('BACKGROUND "#FFFFFF"');
    expectParses(next);

    next = editClassProps(next, "card", { PADDING: "12px" }, "mobile");
    expect(next).toContain("MOBILE");
    expect(next).toContain('PADDING "12px"');
    expectParses(next);

    next = editClassProps(next, "card", { PADDING: "" }, "mobile");
    expect(next).not.toContain("MOBILE");
    expectParses(next);

    expect(() => editClassProps(PAGE, "card", { TEXT: "x" })).toThrow(/style props only/);
    const featured = editClassProps(PAGE, "featured", { COLOR: "#222222" });
    expect(featured).toContain('EXTENDS "card"');
    expectParses(featured);
  });
});

describe("history panel model", () => {
  it("pushes, coalesces same-label bursts, undoes, redoes and jumps", () => {
    let history = createHistory("v0", { at: "2026-12-13T10:00:00.000Z" });
    history = pushHistory(history, "Type headline", "v1", { at: "2026-12-13T10:00:01.000Z" });
    history = pushHistory(history, "Type headline", "v2", { at: "2026-12-13T10:00:02.000Z" });
    expect(history.entries).toHaveLength(2);
    expect(currentHistoryEntry(history)).toMatchObject({ label: "Type headline", source: "v2" });

    history = pushHistory(history, "Move block", "v3");
    expect(history.entries).toHaveLength(3);
    expect(canUndoHistory(history)).toBe(true);

    history = undoHistory(history);
    expect(currentHistoryEntry(history)?.source).toBe("v2");
    expect(canRedoHistory(history)).toBe(true);
    history = redoHistory(history);
    expect(currentHistoryEntry(history)?.source).toBe("v3");

    history = jumpToHistory(history, 0);
    expect(currentHistoryEntry(history)?.source).toBe("v0");
    expect(() => jumpToHistory(history, 9)).toThrow(RangeError);

    // A fresh edit after undo drops the redo branch.
    history = pushHistory(history, "New direction", "v9");
    expect(history.entries.map((e) => e.source)).toEqual(["v0", "v9"]);
    expect(canRedoHistory(history)).toBe(false);
  });

  it("caps entries, ignores no-op pushes, and honours a coalesce window", () => {
    let history = createHistory("v0", { cap: 3 });
    for (const label of ["A", "B", "C", "D"]) history = pushHistory(history, label, `src-${label}`);
    expect(history.entries.map((e) => e.label)).toEqual(["B", "C", "D"]);
    expect(pushHistory(history, "D", "src-D")).toBe(history);

    let timed = createHistory("v0", { at: "2026-12-13T10:00:00.000Z" });
    timed = pushHistory(timed, "Type", "v1", { at: "2026-12-13T10:00:01.000Z", coalesceWithinMs: 2000 });
    timed = pushHistory(timed, "Type", "v2", { at: "2026-12-13T10:01:00.000Z", coalesceWithinMs: 2000 });
    expect(timed.entries).toHaveLength(3);
  });
});

describe("inline canvas text editing", () => {
  it("replaces leaf text and escapes quotes, backslashes and newlines", () => {
    const next = applyInlineTextEdit(PAGE, { section: 1, path: "0" }, 'Say "hi" \\ now\nplease');
    expect(next).toContain('H1 "Say \\"hi\\" \\\\ now\\nplease"');
    expectParses(next);
    const reparsed = parse(next).ast?.page?.body?.children[1];
    expect(JSON.stringify(reparsed)).toContain('Say \\"hi\\"');
  });

  it("edits block-form button text without touching its URL", () => {
    const next = applyInlineTextEdit(PAGE, { section: 2, path: "1" }, "Call us");
    expect(next).toContain('TEXT "Call us"');
    expect(next).toContain('URL "contact.html"');
    expectParses(next);
  });

  it("refuses containers with a plain-English reason", () => {
    expect(() => applyInlineTextEdit(PAGE, 1, "Nope")).toThrow(/no single text/);
  });
});

describe("drag between containers", () => {
  it("moves a nested block into another container, re-indented, comment travelling", () => {
    const named = renameLayer(PAGE, { section: 1, path: "2.0" }, "Left card");
    // Move the left DIV into the second section, before its heading.
    const next = moveBlock(named, { section: 1, path: "2.0" }, 2, 0);
    expect(next).toContain('// kelik:layer name="Left card"');
    const secondAt = next.indexOf('H2 "Second"');
    const cardAt = next.indexOf('H3 "Left"');
    expect(cardAt).toBeGreaterThan(-1);
    expect(cardAt).toBeLessThan(secondAt);
    expect(next).toContain('        H3 "Left"');
    expectParses(next);
  });

  it("reorders within one container using resulting-list positions", () => {
    const next = moveBlock(PAGE, { section: 1, path: "2.0" }, { section: 1, path: "2" }, 1);
    expect(next.indexOf('H3 "Right"')).toBeLessThan(next.indexOf('H3 "Left"'));
    expectParses(next);
  });

  it("moves a nested block out to the page top level", () => {
    const next = moveBlock(PAGE, { section: 1, path: "2.1" }, null, 2);
    expect(next.indexOf('H3 "Right"')).toBeLessThan(next.indexOf('H2 "Second"'));
    expect(next.indexOf('H3 "Right"')).toBeGreaterThan(next.indexOf("END SECTION"));
    expectParses(next);
  });

  it("reorders top-level sections by resulting position", () => {
    const next = moveBlock(PAGE, 1, null, 2);
    expect(next.indexOf('H2 "Second"')).toBeLessThan(next.indexOf('H1 "Welcome"'));
    expect(next.indexOf('H1 "Welcome"')).toBeLessThan(next.indexOf("END MAIN"));
    expectParses(next);
    const back = moveBlock(next, 2, null, 1);
    expect(back.indexOf('H1 "Welcome"')).toBeLessThan(back.indexOf('H2 "Second"'));
    expectParses(back);
  });

  it("refuses dropping into itself, landmarks into blocks, and bad positions", () => {
    expect(() => moveBlock(PAGE, 1, { section: 1, path: "2" }, 0)).toThrow(/inside itself/);
    expect(() => moveBlock(PAGE, 0, 1, 0)).toThrow(/top level/);
    expect(() => moveBlock(PAGE, { section: 1, path: "0" }, 2, 99)).toThrow(RangeError);
    expect(() => moveBlock(PAGE, { section: 1, path: "0" }, { section: 1, path: "1" }, 0)).toThrow(
      /cannot hold other blocks/,
    );
  });
});

describe("template editing", () => {
  const files = {
    "index.kelik": 'PAGE "Home"\n  LAYOUT "main"\n  BODY\n    INCLUDE "partials/promo.kelik"\n    H1 "Home"\n  END BODY\nEND PAGE\n',
    "about.kelik": 'PAGE "About"\n  LAYOUT "main"\n  BODY\n    H1 "About"\n  END BODY\nEND PAGE\n',
    "layouts/main.kelik": [
      'LAYOUT "main"',
      "  BODY",
      "    HEADER",
      '      H2 "Site"',
      "    END HEADER",
      "    SLOT",
      "    FOOTER",
      '      P "Foot"',
      "    END FOOTER",
      "  END BODY",
      "END LAYOUT",
      "",
    ].join("\n"),
    "partials/header.kelik": 'HEADER\n  H2 "Site header"\nEND HEADER\n',
    "partials/promo.kelik": 'SECTION\n  H2 "Promo"\nEND SECTION\n',
  };

  it("lists layouts and partials with their users, never plain pages", () => {
    const templates = listTemplates(files);
    expect(templates.map((t) => `${t.kind}:${t.name}`)).toEqual([
      "layout:main",
      "header:header",
      "partial:promo",
    ]);
    expect(templates[0]?.usedBy).toEqual(["index.kelik", "about.kelik"]);
    expect(templates[2]?.usedBy).toEqual(["index.kelik"]);
  });

  it("applies an edit purely and returns the English risk warning", () => {
    const edited = files["layouts/main.kelik"].replace('"Site"', '"New site"');
    const result = applyTemplateEdit(files, "main", edited);
    expect(result.files["layouts/main.kelik"]).toContain('"New site"');
    expect(files["layouts/main.kelik"]).toContain('"Site"');
    expect(result.warning).toContain("changes it on 2 pages at once");
    expect(templateEditWarning(result.template)).toContain("site-wide");
  });

  it("refuses a layout without exactly one SLOT and honours the validation hook", () => {
    const noSlot = files["layouts/main.kelik"].replace("    SLOT\n", "");
    expect(() => applyTemplateEdit(files, "layouts/main.kelik", noSlot)).toThrow(/no SLOT/);
    expect(() =>
      applyTemplateEdit(files, "header", 'HEADER\n  H2 "X"\nEND HEADER\n', {
        validate: () => ["Header must keep the phone number."],
      }),
    ).toThrow(/phone number/);
    expect(() => applyTemplateEdit(files, "missing", "SECTION\nEND\n")).toThrow(/not found/);
  });
});

describe("booking reminders", () => {
  const booking = (overrides: Partial<Booking> = {}): Booking => ({
    id: "bk-1",
    serviceId: "lesson",
    serviceName: "Driving lesson",
    date: "2026-12-20",
    start: "10:00",
    end: "11:00",
    customerName: "Sam",
    email: "sam@example.co.uk",
    phone: "+44 7700 900123",
    notes: "",
    status: "confirmed",
    createdAt: "2026-12-13T10:00:00.000Z",
    reference: "BK-TEST1",
    ...overrides,
  });

  it("queues due reminders only: confirmed, in window, reachable, unsent", () => {
    const now = new Date("2026-12-19T11:00:00"); // 23h before: 24h email due, 2h WhatsApp not
    const due = dueReminders([booking()], now, DEFAULT_REMINDER_CONFIG);
    expect(due).toHaveLength(1);
    expect(due[0]).toMatchObject({ channel: "email", to: "sam@example.co.uk", key: "24h-email" });

    const later = new Date("2026-12-20T08:30:00"); // both due
    expect(dueReminders([booking()], later).map((d) => d.channel)).toEqual(["email", "whatsapp"]);
    expect(dueReminders([booking({ status: "pending" })], later)).toEqual([]);
    expect(dueReminders([booking({ status: "cancelled" })], later)).toEqual([]);
    expect(dueReminders([booking()], new Date("2026-12-20T10:30:00"))).toEqual([]); // started
    expect(dueReminders([booking({ phone: "" })], later).map((d) => d.channel)).toEqual(["email"]);
    expect(dueReminders([booking()], later, { enabled: false, rules: DEFAULT_REMINDER_CONFIG.rules })).toEqual([]);
  });

  it("markSent removes reminders from the queue permanently", () => {
    const later = new Date("2026-12-20T08:30:00");
    const due = dueReminders([booking()], later);
    const sent = markRemindersSent([booking()], due);
    expect(sent[0]?.remindersSent).toEqual(["24h-email", "2h-whatsapp"]);
    expect(dueReminders(sent, later)).toEqual([]);
    const one = markReminderSent([booking()], "bk-1", reminderKey(DEFAULT_REMINDER_CONFIG.rules[0] as never));
    expect(dueReminders(one, later).map((d) => d.channel)).toEqual(["whatsapp"]);
    expect(() => markReminderSent([booking()], "nope", "x")).toThrow(/not found/);
  });

  it("writes email and WhatsApp messages with a wa.me link", () => {
    const message = reminderMessage(booking(), {
      businessName: "City Driving",
      timezone: "Europe/London",
    });
    expect(message.email?.subject).toContain("Reminder: Driving lesson on 2026-12-20 at 10:00");
    expect(message.email?.text).toContain("BK-TEST1");
    expect(message.whatsapp?.url).toMatch(/^https:\/\/wa\.me\/447700900123\?text=/);
    expect(decodeURIComponent(message.whatsapp?.url ?? "")).toContain("City Driving");
    expect(reminderMessage(booking({ phone: "", email: "" })).whatsapp).toBeNull();
    expect(BOOKING_REMINDER_NOTE).toContain("queued here only");
  });

  it("validates and parses reminder config from saved settings", () => {
    expect(validateReminderConfig(DEFAULT_REMINDER_CONFIG)).toEqual([]);
    expect(
      validateReminderConfig({
        enabled: true,
        rules: [
          { id: "x", hoursBefore: 0, channel: "email", enabled: true },
          { id: "x", hoursBefore: 1, channel: "email", enabled: true },
        ],
      }).join(" "),
    ).toMatch(/between 1 hour|share the id/);
    expect(parseReminderConfig(null).rules).toHaveLength(2);
    expect(
      parseReminderConfig({ enabled: false, rules: [{ hoursBefore: 3, channel: "whatsapp" }, { bad: true }] }),
    ).toEqual({
      enabled: false,
      rules: [{ id: "3h-whatsapp", hoursBefore: 3, channel: "whatsapp", enabled: true }],
    });
  });
});
