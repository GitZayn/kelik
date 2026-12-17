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
