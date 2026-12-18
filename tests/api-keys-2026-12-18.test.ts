import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
describe("Kelik API keys", () => {
  let keys:any;
  beforeEach(()=>{ process.env.KELIK_HOME=fs.mkdtempSync(path.join(os.tmpdir(),"kelik-keys-"));
    delete req.cache[req.resolve("../desktop/api-keys.cjs")]; keys=req("../desktop/api-keys.cjs"); });
  it("generate shown once, hashed at rest, verify scope, revoke", () => {
    const k=keys.create({name:"app",scopes:["chat","tasks"]});
    expect(k.key).toMatch(/^kelik_live_/);
    const raw=fs.readFileSync(path.join(process.env.KELIK_HOME!,"api-keys.json"),"utf8");
    expect(raw).not.toContain(k.key);
    expect(keys.list()[0].key).toBeUndefined();
    expect(keys.verify(k.key,"chat")?.name).toBe("app");
    expect(keys.verify(k.key,"tasks")).toBeTruthy();
    expect(keys.verify("wrong","chat")).toBeNull();
    keys.revoke(k.id); expect(keys.verify(k.key,"chat")).toBeNull();
  });
  it("chat-only key cannot do tasks; server + settings wiring", () => {
    const k=keys.create({scopes:["chat"]});
    expect(keys.verify(k.key,"tasks")).toBeNull();
    const server=fs.readFileSync("desktop/server.cjs","utf8");
    expect(server).toContain("/v1/chat"); expect(server).toContain("/v1/tasks");
    expect(server).toContain("can\n    // never approve"); // permission rule comment
    const page=fs.readFileSync("src/agent/settings-page.ts","utf8");
    expect(page).toContain("Kelik API keys"); expect(page).toContain("Generate API key");
    expect(fs.readFileSync("docs/kelik-api.md","utf8")).toContain("Bearer");
    expect(fs.readFileSync("desktop/package.json","utf8")).toContain("api-keys.cjs");
  });
});
