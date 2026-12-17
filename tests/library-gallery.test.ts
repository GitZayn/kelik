import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.join(__dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(root, p), "utf8");

describe("Library tab image gallery (Zain: sent + received images)", () => {
  const surfaces: Array<[string, string]> = [
    ["desktop source", read("src/agent/voice-interface.ts")],
    ["desktop bundle", read("desktop/voice-interface.js")],
  ];
  for (const [name, html] of surfaces) {
    it(name + " has gallery panel, search, date, filters, viewer", () => {
      expect(html).toContain("kelik-library-v1");
      expect(html).toContain('id="kelikLibrary"');
      expect(html).toContain('id="libSearch"');
      expect(html).toContain('id="libDate"');
      expect(html).toContain('data-libfilter="sent"');
      expect(html).toContain('data-libfilter="received"');
      expect(html).toContain('id="libDownload"');
      expect(html).toContain("kelikOpenLibrary");
      // persisted locally in IndexedDB, harvested from chat bubbles + desktop chats
      expect(html).toContain('indexedDB.open("kelik-library"');
      expect(html).toContain("harvestDom");
      expect(html).toContain("/api/chats");
      // Library tab opens the gallery, not just sidebar search
      expect(html).toContain('["tabLibrary","navLibrary"]');
    });
  }
});
