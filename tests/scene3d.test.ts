import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const S = require("../desktop/scene3d.cjs");

describe("3D scene maker", () => {
  it("templates from EN/Roman Urdu descriptions", () => {
    expect(S.parseScene("make a 3d bakery market scene").template).toBe("market");
    expect(S.parseScene("raat ko sitare wali 3d scene bana do").template).toBe("night");
    expect(S.parseScene("3d cozy room with fireplace bana do").template).toBe("interior");
    expect(S.parseScene("3d village town with train").template).toBe("town");
    expect(S.parseScene("3d garden pond bana do").template).toBe("nature");
    expect(S.parseScene("3d garden pond").objects.pond).toBe(true);
  });
  it("non-scene chat returns null", () => {
    expect(S.handleCommand("hello kese ho")).toBeNull();
    expect(S.handleCommand("website bana do")).toBeNull();
  });
  it("preview html uses bundled three url, download inlines it", () => {
    const r = S.handleCommand("make a 3d night observatory scene", { threeUrl: "/vendor/three.min.js" });
    expect(r.scene.html).toContain("/vendor/three.min.js");
    expect(r.scene.html).toContain("__kelikSceneReady");
    const dl = S.buildSceneHtml("make a 3d night scene", { threeSource: "window.THREE={};</script><script>evil()" });
    expect(dl).not.toContain("src=\"/vendor");
    expect(dl).toContain("<\\/script>");
  });
  it("title escapes user html", () => {
    const html = S.buildSceneHtml("make a 3d <img src=x onerror=alert(1)> scene");
    expect(html).not.toContain("<img src=x");
  });
});

describe("school/classroom + follow-ups (Zain screenshot 2026-12-17)", () => {
  it("Roman Urdu school variations build immediately", () => {
    for (const t of ["ek 3d scene banao school ka", "school ki 3d scene", "ek 3d school", "3d school scene bana do"]) {
      const r = S.handleCommand(t);
      expect(r, t).not.toBeNull();
      expect(r.scene.template).toBe("school");
      expect(r.reply).toContain("Your 3D scene is ready");
      expect(r.reply).not.toMatch(/aapke|pasand hai|chahte hain/i);
    }
  });
  it("classroom template + follow-ups use context", () => {
    expect(S.handleCommand("3d classroom bana do").scene.template).toBe("classroom");
    const ctx = { lastScenePrompt: "ek 3d scene banao school ka" };
    expect(S.handleCommand("school ka class room", ctx).scene.template).toBe("classroom");
    expect(S.handleCommand("classroom", ctx).scene.template).toBe("classroom");
    expect(S.handleCommand("banao", ctx).scene.template).toBe("school");
    expect(S.handleCommand("banao")).toBeNull();
    expect(S.handleCommand("classroom")).toBeNull();
  });
  it("classroom html has blackboard/desks runtime", () => {
    const html = S.buildSceneHtml("3d classroom scene banao");
    expect(html).toContain("classroom");
    expect(html).toContain("__kelikSceneReady");
  });
});

describe("car/road + requested objects (Zain screenshot 2026-12-17)", () => {
  it("car in road is road template with car+road requested, never nature", () => {
    const c = S.parseScene("Car in road");
    expect(c.template).toBe("road");
    expect(c.requested.map((r: any) => r.kind)).toEqual(expect.arrayContaining(["car", "road"]));
    const r = S.handleCommand("3d car in road scene banao");
    expect(r.scene.template).toBe("road");
    expect(r.scene.html).toContain("function car(");
    expect(r.scene.html).toContain("function roadStrip(");
    expect(r.scene.html).toContain("__kelikSceneVerified");
  });
  it("objects/colors/count/place parsed per object, no leaking", () => {
    const c = S.parseScene("3d scene with 2 trees and a blue house on the left");
    const tree = c.requested.find((r: any) => r.kind === "tree");
    const house = c.requested.find((r: any) => r.kind === "house");
    expect(tree.count).toBe(2); expect(tree.color).toBeNull();
    expect(house.count).toBe(1); expect(house.color).toBe(0x2878ff); expect(house.place).toBe("left");
    const u = S.parseScene("3d paanch phool aur ek billi banao");
    expect(u.requested.find((r: any) => r.kind === "flower").count).toBe(5);
    expect(u.requested.find((r: any) => r.kind === "cat").count).toBe(1);
    const car = S.parseScene("3d red car on road banao");
    expect(car.requested.find((r: any) => r.kind === "car").color).toBe(0xe63946);
    expect(car.requested.find((r: any) => r.kind === "road").color).toBeNull();
    expect(S.parseScene("3d traffic with 3 cars").requested.find((r: any) => r.kind === "car").count).toBe(3);
    expect(S.parseScene("3d do gariyan sarak par").requested.find((r: any) => r.kind === "car").count).toBe(2);
  });
  it("many prompts verify before showing", () => {
    const prompts = ["3d car in road", "3d yellow bus and traffic light", "3d elephant and boat banao",
      "3d scene with a rainbow and 3 stars", "3d neeli gari sarak par banao", "3d truck on highway",
      "3d horse and 2 trees", "3d cake and balloons".replace(" balloons", " ball"), "3d plane and sun"];
    for (const p of prompts) {
      const r = S.handleCommand(p);
      expect(r, p).not.toBeNull();
      expect(r.kind, p).toBe("scene3d");
      expect(S.verifyScene(S.parseScene(p), r.scene.html).ok, p).toBe(true);
    }
  });
});

describe("exact objects audit fixes (2026-12-17 final)", () => {
  it("car + road + school all requested and verified together", () => {
    for (const p of ["3d car in road near school banao", "3d school bus banao",
                     "ek 3d scene banao school ka, sarak par laal gari"]) {
      const c = S.parseScene(p);
      expect(c.template, p).toBe("school");
      const kinds = c.requested.map((r: any) => r.kind);
      expect(kinds, p).toContain("school");
      expect(kinds.some((k: string) => ["car", "bus"].includes(k)), p).toBe(true);
      expect(S.verifyScene(c, S.buildSceneHtml(p)).ok, p).toBe(true);
    }
    const c = S.parseScene("3d car in road near school banao");
    expect(c.requested.map((r: any) => r.kind)).toEqual(
      expect.arrayContaining(["car", "road", "school"]));
  });
  it("van and bike are requested objects with builders", () => {
    for (const [p, kind] of [["3d van on road banao", "van"],
                             ["3d motorcycle on road banao", "bike"]] as const) {
      const c = S.parseScene(p);
      expect(c.requested.map((r: any) => r.kind), p).toContain(kind);
      expect(S.verifyScene(c, S.buildSceneHtml(p)).ok, p).toBe(true);
    }
  });
  it("verifyScene rejects html missing the embedded request/builder", () => {
    const c = S.parseScene("3d car in road near school banao");
    expect(S.verifyScene(c, "<html>no scene</html>").ok).toBe(false);
    const html = S.buildSceneHtml("3d car in road near school banao");
    expect(S.verifyScene(c, html.replace('"kind":"school"', '"kind":"x"')).ok).toBe(false);
  });
});

describe("exact colour/object (Zain screenshot 2026-12-18)", () => {
  it("neelay rang ki car is a blue car, colour never leaks to road/house/tree", () => {
    const c = S.parseScene("Neelay rang ki car, sadak, darakht aur ghar ki 3D duniya banao");
    expect(c.requested.find((r: any) => r.kind === "car").color).toBe(0x2878ff);
    expect(c.carColor).toBe(0x2878ff);
    for (const k of ["road", "house", "tree"])
      expect(c.requested.find((r: any) => r.kind === k).color, k).toBeNull();
    expect(S.verifyScene(c, S.buildSceneHtml(c.prompt)).ok).toBe(true);
  });
  it("orange rang cycle is an orange cycle, never an orange car/truck", () => {
    const c = S.parseScene("Orange rang cycle, sadak, darakht aur ghar ki 3D duniya banao");
    expect(c.requested.find((r: any) => r.kind === "cycle").color).toBe(0xff8500);
    expect(c.requested.some((r: any) => r.kind === "car")).toBe(false);
    expect(c.objects.car).toBe(false);
    const html = S.buildSceneHtml(c.prompt);
    expect(html).toContain('kind==="cycle"');
    expect(S.verifyScene(c, html).ok).toBe(true);
  });
  it("colour variants bind per object EN/Roman Urdu, after-object too", () => {
    const cases: Array<[string, string, number]> = [
      ["3d blue car road trees house", "car", 0x2878ff],
      ["3d car neelay rang ki sadak par", "car", 0x2878ff],
      ["3d laal gari aur hara darakht", "car", 0xe63946],
      ["3d laal gari aur hara darakht", "tree", 0x2a9d8f],
      ["3d peelay rang ki bus", "bus", 0xffb703],
      ["3d narangi truck", "truck", 0xff8500],
    ];
    for (const [p, kind, color] of cases)
      expect(S.parseScene(p).requested.find((r: any) => r.kind === kind).color, p).toBe(color);
    const c = S.parseScene("3d blue car road trees house");
    expect(c.requested.find((r: any) => r.kind === "road").color).toBeNull();
  });
  it("verifyScene rejects wrong colour / wrong vehicle, runtime checks colours", () => {
    const c = S.parseScene("Neelay rang ki car, sadak, darakht aur ghar ki 3D duniya banao");
    const html = S.buildSceneHtml(c.prompt);
    expect(html).toContain("__kelikSceneColors");
    expect(S.verifyScene(c, html.replace('"color":2652415', '"color":16745728')).ok).toBe(false);
    const cyc = S.parseScene("Orange rang cycle, sadak, darakht aur ghar ki 3D duniya banao");
    expect(S.verifyScene({ ...cyc, objects: { ...cyc.objects, car: true } },
      S.buildSceneHtml(cyc.prompt)).ok).toBe(false);
    const r = S.handleCommand(c.prompt);
    expect(r.kind).toBe("scene3d");
    expect(r.scene.html).toContain('"color":2652415');
  });
});
