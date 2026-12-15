import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LocalLoginStore, loginHtml, LOGIN_PRIVACY } from "../src/agent/local-login.js";

describe("Kelik local login — no central database", () => {
  it("creates a PC-only profile, scrypt hashed, recovery once", () => {
    const file = join(mkdtempSync(join(tmpdir(), "kelik-login-")), "login.json");
    const store = new LocalLoginStore(file);
    expect(store.needsLogin(null)).toBe(false); // no profile, no gate
    const { token, recoveryCode } = store.create({ username: "zain", displayName: "Zain", password: "correct horse battery" });
    expect(recoveryCode).toMatch(/^[0-9A-F-]{24}$/);
    const raw = readFileSync(file, "utf8");
    expect(raw).not.toContain("correct horse");
    expect(raw).not.toContain(recoveryCode.replace(/-/g, ""));
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(store.needsLogin(null)).toBe(true);
    expect(store.needsLogin(token)).toBe(false);
    expect(() => store.login("zain", "wrong password here")).toThrow(/not right/);
    expect(store.login("zain", "correct horse battery").token).toBeTruthy();
    const rec = store.recover("zain", recoveryCode, "new password 12345");
    expect(rec.recoveryCode).not.toBe(recoveryCode);
    expect(() => store.recover("zain", recoveryCode, "another password 1")).toThrow(/no central account/);
    expect(store.login("zain", "new password 12345").token).toBeTruthy();
  });
  it("login page: register/login tabs, name only when creating, no location wording", () => {
    const html = loginHtml("test");
    expect(html).toContain("Kelik login");
    expect(html).toContain("Create account");
    expect(html).toContain("[hidden]{display:none!important}");
    expect(html).toContain('id="nameWrap" hidden');
    expect(html).toContain("/api/account/signup");
    expect(html).toContain("/api/account/login");
    expect(html).not.toMatch(/Cloudflare|Zee Developers|lives on/);
    expect(LOGIN_PRIVACY).toMatch(/hashed/);
  });
});
