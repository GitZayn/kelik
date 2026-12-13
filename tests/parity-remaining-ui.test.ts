import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CSS_PANEL_GROUPS } from "../src/builder/studio-core.js";
import { BLOCK_PALETTE } from "../src/builder/kelik-builder.js";
import * as kelik from "../src/index.js";

const root = join(__dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

const hostedBuilder = read("studio/builder.js");
const hostedScreens = read("studio/parity-remaining.js");
const hostedApp = read("studio/app.js");
const hostedIndex = read("studio/index.html");
const editorAdmin = read("editor/ui/admin.js");
const editorScreens = read("editor/ui/parity-remaining.js");
const editorIndex = read("editor/ui/index.html");
const editorApi = read("src/editor/api.ts");
const buildStudio = read("scripts/build-studio.mjs");
const adminEmit = read("src/editor/admin-emit.ts");

describe("parity-remaining UI wiring", () => {
  it("CSS panel has Motion and Position groups with exact grammar props", () => {
    const motion = CSS_PANEL_GROUPS.find((g) => g.label === "Motion");
    const position = CSS_PANEL_GROUPS.find((g) => g.label === "Position");
    expect(motion).toBeDefined();
    expect(position).toBeDefined();
    const motionProps = motion!.fields.map((f) => f.prop);
    for (const prop of [
      "TRANSITION", "SCALE", "ROTATE", "TRANSLATEX", "TRANSLATEY",
      "CURSOR", "REVEALDURATION", "REVEALDELAY",
    ]) {
      expect(motionProps).toContain(prop);
    }
    const positionProps = position!.fields.map((f) => f.prop);
    for (const prop of [
      "PLACEMENT", "OFFSETOP", "OFFSETLEFT", "OFFSETRIGHT", "OFFSETBOTTOM",
    ]) {
      expect(positionProps).toContain(prop);
    }
    const cursor = motion!.fields.find((f) => f.prop === "CURSOR");
    expect(cursor?.options).toEqual(
      expect.arrayContaining(["pointer", "default", "text", "grab", "not-allowed"]),
    );
    const placement = position!.fields.find((f) => f.prop === "PLACEMENT");
    expect(placement?.options).toEqual(
      expect.arrayContaining(["static", "relative", "absolute", "fixed", "sticky"]),
    );
  });

  it("palette has the QUERY latest-posts block", () => {
    const query = BLOCK_PALETTE.find((b) => b.id === "query-posts");
    expect(query).toBeDefined();
    expect(query!.source).toContain('QUERY "posts"');
    expect(query!.source).toContain("TEMPLATE");
    expect(query!.source).toContain("{title}");
  });

  it("exports the new models from the package index", () => {
    for (const name of [
      "renameLayer", "setLayerLocked", "assertUnlocked", "extractStyleProps",
      "applyStyleProps", "listClasses", "renameClass", "deleteClass",
      "classDeleteWarning", "createHistory", "pushHistory", "jumpToHistory",
      "applyInlineTextEdit", "moveBlockIntoContainer", "listTemplates",
      "applyTemplateEdit", "templateEditWarning", "preserveLayerMeta",
      "atAGlance", "activityFeed", "toolbarItems", "searchCommands",
      "registerContentType", "registerTaxonomy", "createEntry", "updateEntry", "listEntries",
      "entryPermalink", "validateMediaEdit", "planMediaEdit",
      "installTheme", "createChildTheme", "previewTheme", "activateTheme",
      "themeActivationWarning", "siteEditorFromProject", "assignTemplate",
      "resolveTemplate", "searchFonts", "applyFontToSource",
      "dueReminders", "reminderMessage", "markReminderSent",
      "validateReminderConfig",
    ] as const) {
      expect(typeof (kelik as Record<string, unknown>)[name], name).toBe("function");
    }
  });

  it("hosted Builder wires layers, style paste, classes, history, fonts, templates, inline, drag-into", () => {
    for (const needle of [
      "renameLayer", "setLayerLocked", "assertUnlocked",
      "extractStyleProps", "applyStyleProps",
      "listClasses", "renameClass", "editClassProps", "deleteClass",
      "classDeleteWarning", "createHistory", "pushHistory", "jumpToHistory",
      "applyInlineTextEdit", "contentEditable", "moveBlockIntoContainer",
      "listTemplates", "applyTemplateEdit", "templateEditWarning",
      "searchFonts", "applyFontToSource",
      "Copy style", "Paste style", "Rename layer", "Lock",
    ]) {
      expect(hostedBuilder, needle).toContain(needle);
    }
  });

  it("hosted screens wire dashboard, content types, media, themes, site editor, booking, palette", () => {
    for (const needle of [
      "createRemainingScreens", "renderDashboard", "renderContentTypes",
      "renderMediaEdit", "renderThemeLibrary", "renderSiteEditor",
      "renderBookingReminders", "mountCommandPalette",
      "atAGlance", "activityFeed", "toolbarItems", "searchCommands",
      "registerContentType", "registerTaxonomy", "createEntry", "updateEntry", "listEntries",
      "validateMediaEdit", "planMediaEdit", "createImageBitmap",
      "installTheme", "createChildTheme", "previewTheme", "discardThemePreview",
      "activateTheme", "themeActivationWarning",
      "siteEditorFromProject", "assignTemplate", "resolveTemplate",
      "dueReminders", "reminderMessage", "markReminderSent",
      "Risk warning",
    ]) {
      expect(hostedScreens, needle).toContain(needle);
    }
    for (const tab of ["dashboard", "content-types", "media-edit"]) {
      expect(hostedIndex, tab).toContain(`data-tab="${tab}"`);
      expect(hostedApp, tab).toContain(tab);
    }
    // Installed themes + Site editor live under the Appearance hub only
    // (duplicate top tabs removed): panel + card, no tab button.
    for (const tab of ["theme-library", "site-editor"]) {
      expect(hostedIndex, tab).toContain(`id="tab-${tab}"`);
      expect(hostedIndex, tab).not.toContain(`data-tab="${tab}"`);
      expect(hostedApp, tab).toContain(tab);
    }
    expect(hostedApp).toContain("createRemainingScreens");
    expect(hostedApp).toContain("mountCommandPalette");
  });

  it("editor nav, dispatch and screens are wired", () => {
    for (const view of [
      "dashboard", "content-types", "theme-library",
      "site-editor", "booking-reminders",
    ]) {
      expect(editorAdmin, view).toContain(`id: "${view}"`);
      expect(editorAdmin, view).toContain(`state.view === "${view}"`);
    }
    // Edit media is opened from the Media screen (duplicate nav removed).
    expect(editorAdmin).not.toContain('id: "media-edit"');
    expect(editorAdmin).toContain('state.view === "media-edit"');
    expect(editorAdmin).toContain("window.KelikParity");
    expect(editorAdmin).toContain("mountPalette");
    expect(editorIndex).toContain("parity-remaining.js");
    expect(adminEmit).toContain('"parity-remaining.js"');
    for (const needle of [
      "renderDashboard", "renderContentTypes", "renderMediaEdit",
      "renderThemeLibrary", "renderSiteEditor", "renderBookingReminders",
      "mountPalette", "openPalette", '"/parity"', '"/parity/op"',
      "At a glance", "Quick draft", "Screen options", "Ctrl+K",
      "Risk warning", "plan-only",
    ]) {
      expect(editorScreens, needle).toContain(needle);
    }
  });

  it("editor Builder wires layers, style, history, classes, fonts, templates, inline, drag-into", () => {
    for (const needle of [
      "layer-rename", "layer-lock", "copy-style", "paste-style",
      "inline-text", "contentEditable", "move-into",
      "class-rename", "class-delete", "class-edit", "KE-RISK",
      "font-apply", "template-edit", "historySteps", "Jump here",
      "Copy style", "Paste style", "Rename layer", "Font library",
      "Classes", "History", "Header & footer templates",
    ]) {
      expect(editorAdmin, needle).toContain(needle);
    }
  });

  it("editor API serves parity bundle, ops and builder lock guard", () => {
    for (const needle of [
      'action === "parity"', "parityRoutes", "parityRemaining",
      "content-type-register", "taxonomy-register", "entry-save",
      "theme-install", "theme-child", "theme-preview", "theme-activate",
      "theme-activated", "site-template-save", "site-part-save",
      "assign-template", "resolve-template", "booking-config",
      "booking-reminder-sent", "media-plan", "quick-draft-save",
      "screen-options", "assertUnlocked", "layer-rename", "layer-lock",
      "copy-style", "paste-style", "inline-text", "move-into",
      "class-delete", "font-apply", "template-edit", "nextSource",
      "listLayers", "listClasses", "searchFonts", "listTemplates",
    ]) {
      expect(editorApi, needle).toContain(needle);
    }
  });

  it("hosted bundle includes the new models and screen file", () => {
    for (const needle of [
      "studio/builder-remaining.js", "studio/dashboard.js",
      "studio/content-types.js", "studio/media-edit.js",
      "studio/theme-library.js", "studio/site-editor.js",
      "studio/font-library.js", "studio/posts-admin.js",
      "parity-remaining.js",
    ]) {
      expect(buildStudio, needle).toContain(needle);
    }
  });

  it("new public copy names no competitor", () => {
    const copy = [hostedBuilder, hostedScreens, editorAdmin, editorScreens].join("\n");
    expect(copy).not.toMatch(/wordpress|elementor|wix|squarespace|webflow|shopify/i);
  });
});
