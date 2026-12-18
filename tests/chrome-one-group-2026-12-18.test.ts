import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// Zain 2026-12-18: "kelik chrome main ek he group banaiga usi
// main har bar kam karega new group nhi banaiga har bar".
// Root cause: groupKelikTab called chrome.tabs.group({tabIds})
// with no groupId, which creates a NEW group every task/tab.
function loadGroupFns(chrome: any) {
  const bg = read("../extension/background.js");
  const start = bg.indexOf("let kelikGroupId = null;");
  const end = bg.indexOf("async function kelikTab(");
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  const ctx: any = { chrome, console };
  vm.createContext(ctx);
  vm.runInContext(bg.slice(start, end) + "\nthis.__fns = { groupKelikTab, findKelikGroup, kelikGroupWindowId };", ctx);
  return ctx.__fns;
}

function fakeChrome() {
  let nextGroup = 100;
  const groups: any[] = []; // {id,title,color,windowId}
  const tabs = new Map<number, any>();
  const store: any = {};
  const chrome: any = {
    storage: { local: {
      get: async (keys: string[]) => Object.fromEntries(keys.map((k) => [k, store[k]])),
      set: async (obj: any) => { Object.assign(store, obj); },
    } },
    tabGroups: {
      query: async ({ title }: any) => groups.filter((g) => g.title === title),
      update: async (id: number, props: any) => { Object.assign(groups.find((g) => g.id === id), props); },
    },
    tabs: {
      group: async ({ groupId, tabIds }: any) => {
        let gid = groupId;
        if (gid == null) {
          gid = nextGroup++;
          groups.push({ id: gid, title: "", windowId: tabs.get(tabIds[0]).windowId });
        }
        for (const id of tabIds) tabs.get(id).groupId = gid;
        // Chrome removes a group once its last tab leaves.
        for (let i = groups.length - 1; i >= 0; i--)
          if (![...tabs.values()].some((t) => t.groupId === groups[i].id)) groups.splice(i, 1);
        return gid;
      },
      query: async ({ groupId }: any) => [...tabs.values()].filter((t) => t.groupId === groupId),
    },
  };
  return { chrome, groups, tabs, store };
}

describe("Chrome: one Kelik tab group, reused every task", () => {
  it("second and third task tabs join the same group, no new group", async () => {
    const { chrome, groups, tabs } = fakeChrome();
    const { groupKelikTab } = loadGroupFns(chrome);
    for (const id of [1, 2, 3]) {
      const tab = { id, windowId: 1, groupId: -1 };
      tabs.set(id, tab);
      await groupKelikTab(tab);
    }
    expect(groups).toHaveLength(1);
    expect(groups[0].title).toBe("Kelik");
    expect([...tabs.values()].every((t) => t.groupId === groups[0].id)).toBe(true);
  });

  it("duplicate Kelik groups from the old behaviour merge into one", async () => {
    const { chrome, groups, tabs } = fakeChrome();
    groups.push({ id: 10, title: "Kelik", windowId: 1 }, { id: 11, title: "Kelik", windowId: 1 });
    tabs.set(1, { id: 1, windowId: 1, groupId: 10 });
    tabs.set(2, { id: 2, windowId: 1, groupId: 11 });
    const { groupKelikTab } = loadGroupFns(chrome);
    const tab = { id: 3, windowId: 1, groupId: -1 };
    tabs.set(3, tab);
    await groupKelikTab(tab);
    expect(groups).toHaveLength(1);
    expect([...tabs.values()].every((t) => t.groupId === groups[0].id)).toBe(true);
  });

  it("new tabs open in the group window; group id persists", async () => {
    const { chrome, tabs, store } = fakeChrome();
    const fns = loadGroupFns(chrome);
    const tab = { id: 1, windowId: 7, groupId: -1 };
    tabs.set(1, tab);
    await fns.groupKelikTab(tab);
    expect(await fns.kelikGroupWindowId()).toBe(7);
    expect(store.kelikGroupId).toBe(tab.groupId);
    const bg = read("../extension/background.js");
    // Both tab-creation paths target the group window.
    expect(bg.match(/kelikGroupWindowId\(\)/g)?.length).toBeGreaterThanOrEqual(3);
    expect(bg).toContain("windowId: groupWindowId");
  });

  it("extension version bumped for reload", () => {
    const manifest = JSON.parse(read("../extension/manifest.json"));
    expect(manifest.version).toBe("1.6.13");
    expect(read("../desktop/extension-bridge.cjs")).toContain('"1.6.13"');
  });
});
