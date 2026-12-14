/**
 * Kelik Studio / Client Editor — P0 security suite (spec 3.11).
 *
 * Maps to the attack-landscape P0 checklist
 * (~/workspace/research_notes/kelik-attack-landscape-2026-20261211-0854/report.md):
 *  1 credential stuffing → throttling, generic errors, MFA, breach screening
 *  2 stored XSS → payloads inert in admin preview + published site
 *  3 IDOR → per-site session scoping
 *  5 uploads → magic bytes, re-encode, SVG/polyglot rejection
 *  8 CSRF/clickjacking → CSRF token + Origin + step-up publish
 * Plus source-injection fuzzing, path traversal, prototype
 * pollution, session cookie flags and secret-leak checks.
 * Every test states the payload it tried and that it was blocked.
 */
import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { EditorApi, type ApiRequest } from "../src/editor/api.js";
import { LocalStore } from "../src/editor/store.js";
import { applyTextEdit, validateUrl, EditorError } from "../src/editor/edits.js";
import { buildSite, compilePage } from "../src/editor/publish.js";
import { buildSiteModel } from "../src/editor/model.js";
import { processUpload, sniffImage, looksLikeSvg } from "../src/editor/uploads.js";
import { totpCode } from "../src/editor/totp.js";
import { parse } from "../src/parser.js";

const INDEX = `PAGE "Home"
HEAD
    TITLE "Demo — Home"
    DESCRIPTION "Demo site."
END HEAD
BUSINESS
    TYPE "LocalBusiness"
    NAME "Demo Co"
    PHONE "07700 900123"
    EMAIL "hello@demo.example"
END BUSINESS
DATA "notes" GITHUB "demo/notes"
    FIELD "title" TEXT REQUIRED
    FIELD "link" URL
    RECORD
        "title" "Welcome"
        "link" "https://example.com"
    END RECORD
END DATA
BODY
    MAIN
        SECTION
            H1 "Welcome to Demo Co"
            P "We do good work."
            LINK
                TEXT "Visit us"
                URL "https://example.com"
            END LINK
            IMAGE
                SOURCE "assets/car.jpg"
                ALT "Our car"
            END IMAGE
        END SECTION
    END MAIN
END BODY
END PAGE
`;

function makeProject(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "kelik-editor-sec-"));
  mkdirSync(path.join(dir, "src"), { recursive: true });
  writeFileSync(
    path.join(dir, "kelik.json"),
    JSON.stringify({
      name: "demo-co",
      entry: "src/index.kelik",
      outDir: "dist",
      target: "html",
      tokens: { brand: "#0B57D0" },
      admin: true,
      pages: [{ file: "src/index.kelik", path: "index.html", label: "Home" }],
    }),
  );
  writeFileSync(path.join(dir, "src", "index.kelik"), INDEX);
  return dir;
}

function makeApi(dir: string, nowRef?: { now: number }): { api: EditorApi; store: LocalStore } {
  const store = new LocalStore(dir);
  const api = new EditorApi({
    mode: "site",
    siteId: "demo-co",
    storeFor: (id) => (id === "demo-co" ? store : null),
    listSites: () => [{ id: "demo-co", name: "Demo Co" }],
    authStore: store,
    ...(nowRef ? { now: () => nowRef.now } : {}),
  });
  return { api, store };
}

function req(method: string, pathName: string, body?: unknown, extra?: Partial<ApiRequest>): ApiRequest {
  return { method, path: pathName, headers: {}, body, secure: true, host: "demo.example", ...extra };
}

async function setup(api: EditorApi): Promise<{ cookie: string; csrf: string; secret: string }> {
  const s = await api.handle(req("POST", "/api/auth/setup", { username: "owner", password: "velvet compass harvest 42", database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true } }));
  const secret = (s.json as { totpSecret: string }).totpSecret;
  const c = await api.handle(req("POST", "/api/auth/setup/confirm", { code: totpCode(secret) }));
  return {
    cookie: (c.headers?.["set-cookie"] as string).split(";")[0] as string,
    csrf: (c.json as { csrf: string }).csrf,
    secret,
  };
}

function authed(method: string, pathName: string, auth: { cookie: string; csrf: string }, body?: unknown): ApiRequest {
  return req(method, pathName, body, {
    headers: { cookie: auth.cookie, "x-kelik-csrf": auth.csrf, origin: "https://demo.example" },
  });
}

/* ---------------- P0 #1: credential stuffing ---------------- */

describe("P0-1 credential stuffing defences", () => {
  it("throttles after 5 failures and locks the account", async () => {
    const { api } = makeApi(makeProject());
    await setup(api);
    for (let i = 0; i < 5; i += 1) {
      const r = await api.handle(req("POST", "/api/auth/login", { username: "owner", password: "wrong-password-1", code: "000000" }));
      expect(r.status).toBe(400);
    }
    const locked = await api.handle(req("POST", "/api/auth/login", { username: "owner", password: "velvet compass harvest 42", code: "123456" }));
    expect(locked.status).toBe(429);
  });

  it("login errors are generic and identical", async () => {
    const { api } = makeApi(makeProject());
    const { secret } = await setup(api);
    const wrongUser = await api.handle(req("POST", "/api/auth/login", { username: "nobody", password: "velvet compass harvest 42", code: totpCode(secret) }));
    const wrongPass = await api.handle(req("POST", "/api/auth/login", { username: "owner", password: "wrong-password-1", code: totpCode(secret) }));
    const wrongCode = await api.handle(req("POST", "/api/auth/login", { username: "owner", password: "velvet compass harvest 42", code: "000000" }));
    const msgs = [wrongUser, wrongPass, wrongCode].map((r) => (r.json as { error: string }).error);
    expect(new Set(msgs).size).toBe(1);
    expect(msgs[0]).toBe("Username, password or code is incorrect.");
  });

  it("MFA is mandatory: correct password without a valid code cannot log in; codes cannot replay", async () => {
    const { api } = makeApi(makeProject());
    const { secret } = await setup(api);
    // The setup confirm consumed the current step; replaying it must fail.
    const replay = await api.handle(req("POST", "/api/auth/login", { username: "owner", password: "velvet compass harvest 42", code: totpCode(secret) }));
    expect(replay.status).toBe(400);
    const noCode = await api.handle(req("POST", "/api/auth/login", { username: "owner", password: "velvet compass harvest 42", code: "" }));
    expect(noCode.status).toBe(400);
  });

  it("breached passwords are refused at setup", async () => {
    const { api } = makeApi(makeProject());
    const r = await api.handle(req("POST", "/api/auth/setup", { username: "owner", password: "password123", database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true } }));
    expect(r.status).toBe(400);
    expect((r.json as { error: string }).error).toMatch(/breaches/);
  });

  it("no default credentials: setup is required before login works", async () => {
    const { api } = makeApi(makeProject());
    const r = await api.handle(req("POST", "/api/auth/login", { username: "admin", password: "admin", code: "123456" }));
    expect(r.status).toBe(400);
  });
});

/* ---------------- P0 #2: stored XSS ---------------- */

const XSS_PAYLOADS = [
  `<script>alert(1)</script>`,
  `<img src=x onerror=alert(1)>`,
  `"><svg onload=alert(1)>`,
  `</title><script>alert(1)</script>`,
  `[click](javascript:alert(1))`,
  `{{7*7}}`,
  `<a href="javascript:alert(1)">x</a>`,
  `test" onmouseover="alert(1)`,
];

describe("P0-2 stored XSS defences", () => {
  it("payloads in editable text render inert in the published site", async () => {
    const dir = makeProject();
    const { api, store } = makeApi(dir);
    const auth = await setup(api);
    const model = buildSiteModel(store.project(), store.files());
    const page = model.pages[0] as NonNullable<(typeof model.pages)[0]>;
    const h1 = page.editables.find((e) => e.text === "Welcome to Demo Co") as NonNullable<(typeof page.editables)[0]>;
    for (const payload of XSS_PAYLOADS) {
      const r = await api.handle(authed("POST", "/api/site/demo-co/edit", auth, {
        file: page.file, section: h1.section, path: h1.path, value: payload,
      }));
      expect(r.status).toBe(200);
      const built = buildSite(store.project(), store.files());
      expect(built.ok).toBe(true);
      const html = built.files["index.html"] as string;
      expect(html).not.toContain("<script>alert(1)</script>");
      expect(html).not.toContain("onerror=alert(1)>");
      expect(html).not.toContain("<svg onload");
      expect(html).not.toContain('<a href="javascript:');
      expect(html).not.toContain('onmouseover="alert(1)"');
      // The payload survives only as escaped text.
      if (payload.includes("<")) expect(html).toContain("&lt;");
    }
  });

  it("payloads in DATA fields and alt text render inert", async () => {
    const dir = makeProject();
    const { api, store } = makeApi(dir);
    const auth = await setup(api);
    for (const payload of XSS_PAYLOADS) {
      const r = await api.handle(authed("POST", "/api/site/demo-co/record", auth, {
        file: "src/index.kelik", table: "notes", op: { op: "update", index: 0, values: { title: payload, link: "https://example.com" } },
      }));
      expect(r.status).toBe(200);
      const built = buildSite(store.project(), store.files());
      expect(built.ok).toBe(true);
      const html = built.files["index.html"] as string;
      expect(html).not.toContain("<script>alert(1)</script>");
      expect(html).not.toContain("<svg onload");
    }
    // Alt text payload.
    const model = buildSiteModel(store.project(), store.files());
    const page = model.pages[0] as NonNullable<(typeof model.pages)[0]>;
    const img = page.editables.find((e) => e.isImage) as NonNullable<(typeof page.editables)[0]>;
    const r = await api.handle(authed("POST", "/api/site/demo-co/edit", auth, {
      file: page.file, section: img.section, path: `${img.path.split("#")[0]}#prop:ALT`, value: `x" onerror="alert(1)`,
    }));
    expect(r.status).toBe(200);
    const built = buildSite(store.project(), store.files());
    expect(built.files["index.html"]).not.toContain('onerror="alert(1)"');
  });

  it("javascript: and data: URLs are rejected in link fields and DATA URL fields", async () => {
    expect(() => validateUrl("javascript:alert(1)")).toThrow(EditorError);
    expect(() => validateUrl("JaVaScRiPt:alert(1)")).toThrow(EditorError);
    expect(() => validateUrl("data:text/html,<script>alert(1)</script>")).toThrow(EditorError);
    expect(() => validateUrl("//evil.example/x")).toThrow(EditorError);
    expect(() => validateUrl("java\tscript:alert(1)")).toThrow(EditorError);
    expect(validateUrl("https://example.com")).toBe("https://example.com");
    expect(validateUrl("prices.html")).toBe("prices.html");
    expect(validateUrl("tel:+44 7700 900123")).toBe("tel:+447700900123");

    const dir = makeProject();
    const { api } = makeApi(dir);
    const auth = await setup(api);
    const r = await api.handle(authed("POST", "/api/site/demo-co/record", auth, {
      file: "src/index.kelik", table: "notes", op: { op: "add", values: { title: "x", link: "javascript:alert(1)" } },
    }));
    expect(r.status).toBe(400);
  });

  it("admin preview cannot be broken out of by </script> in text", async () => {
    const dir = makeProject();
    const { api, store } = makeApi(dir);
    const auth = await setup(api);
    const model = buildSiteModel(store.project(), store.files());
    const page = model.pages[0] as NonNullable<(typeof model.pages)[0]>;
    const h1 = page.editables.find((e) => e.text === "Welcome to Demo Co") as NonNullable<(typeof page.editables)[0]>;
    await api.handle(authed("POST", "/api/site/demo-co/edit", auth, {
      file: page.file, section: h1.section, path: h1.path, value: `</script><script>alert(1)</script>`,
    }));
    const preview = await api.handle(authed("GET", "/api/site/demo-co/preview/index.html", auth));
    expect(preview.status).toBe(200);
    expect(preview.html).not.toContain("<script>alert(1)</script>");
    expect(preview.html).toContain("\\u003c/script>");
  });
});

/* ---------------- source injection fuzz ---------------- */

describe("source injection fuzzing", () => {
  const HOSTILE = [
    `END PAGE\nSCRIPT\n  alert(1)\nEND SCRIPT`,
    `"; DROP TABLE users; --`,
    `\\n\\r\\t"quotes" and \\backslashes\\`,
    `PAGE "Pwned"\nBODY\n H1 "x"`,
    `\u0000\u0007 control chars`,
    `emoji 😀 and £38 & <tags>`,
    `line1\nline2\r\nline3`,
    `TOKEN "brand"`,
    `${"A".repeat(2000)}`,
  ];

  it("hostile strings round-trip as data only", () => {
    const dir = makeProject();
    const store = new LocalStore(dir);
    const model = buildSiteModel(store.project(), store.files());
    const page = model.pages[0] as NonNullable<(typeof model.pages)[0]>;
    const h1 = page.editables.find((e) => e.text === "Welcome to Demo Co") as NonNullable<(typeof page.editables)[0]>;
    const source = store.files().read("src/index.kelik") as string;
    for (const hostile of HOSTILE) {
      const next = applyTextEdit(source, { section: h1.section, path: h1.path, value: hostile });
      const { ast, diagnostics } = parse(next);
      expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(ast?.page?.script ?? null).toBeNull();
      const remodeled = buildSiteModel(store.project(), {
        read: (rel) => (rel === "src/index.kelik" ? next : store.files().read(rel)),
      });
      const roundTripped = remodeled.pages[0]?.editables.find((e) => e.path === h1.path && e.section === h1.section);
      const expected = hostile
        .replace(/\r\n?/g, "\n")
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
      expect(roundTripped?.text).toBe(expected);
    }
  });

  it("random fuzz strings never break the grammar", () => {
    const dir = makeProject();
    const store = new LocalStore(dir);
    const model = buildSiteModel(store.project(), store.files());
    const page = model.pages[0] as NonNullable<(typeof model.pages)[0]>;
    const h1 = page.editables.find((e) => e.text === "Welcome to Demo Co") as NonNullable<(typeof page.editables)[0]>;
    const source = store.files().read("src/index.kelik") as string;
    const alphabet = `abcXYZ 09"\\<>#{}[]ENDPAGSCRIT\n\t£`;
    let seed = 42;
    const rand = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let i = 0; i < 200; i += 1) {
      const len = 1 + Math.floor(rand() * 60);
      let value = "";
      for (let j = 0; j < len; j += 1) value += alphabet[Math.floor(rand() * alphabet.length)];
      const next = applyTextEdit(source, { section: h1.section, path: h1.path, value });
      const { diagnostics } = parse(next);
      expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    }
  });
});

/* ---------------- P0 #3 IDOR ---------------- */

describe("P0-3 cross-tenant IDOR", () => {
  it("a per-site session cannot touch another site", async () => {
    const { api } = makeApi(makeProject());
    const auth = await setup(api);
    const r = await api.handle(authed("GET", "/api/site/other-site/model", auth));
    expect(r.status).toBe(403);
    const edit = await api.handle(authed("POST", "/api/site/other-site/edit", auth, {
      file: "src/index.kelik", section: 0, path: "self#text", value: "pwned",
    }));
    expect(edit.status).toBe(403);
    const publish = await api.handle(authed("POST", "/api/site/other-site/publish", auth, { summary: "x" }));
    expect(publish.status).toBe(403);
  });

  it("unauthenticated requests are rejected everywhere", async () => {
    const { api } = makeApi(makeProject());
    await setup(api);
    for (const [method, p] of [
      ["GET", "/api/sites"],
      ["GET", "/api/site/demo-co/model"],
      ["GET", "/api/site/demo-co/preview/index.html"],
      ["POST", "/api/site/demo-co/publish"],
      ["POST", "/api/site/demo-co/edit"],
    ] as const) {
      const r = await api.handle(req(method, p, method === "POST" ? {} : undefined));
      expect(r.status).toBe(401);
    }
  });
});

/* ---------------- P0 #5 uploads ---------------- */

describe("P0-5 upload defences", () => {
  const PNG_1PX = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=",
    "base64",
  );

  it("sniffs by magic bytes, not extension", () => {
    expect(sniffImage(PNG_1PX)).toBe("png");
    expect(sniffImage(Buffer.from("<?php system($_GET['c']); ?>"))).toBeNull();
    expect(looksLikeSvg(Buffer.from(`<svg onload=alert(1)>`))).toBe(true);
  });

  it("SVG with script is rejected with guidance", async () => {
    await expect(processUpload(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`)))
      .rejects.toThrow(/SVG files cannot be uploaded/);
  });

  it("PHP and other non-images are rejected", async () => {
    await expect(processUpload(Buffer.from("<?php phpinfo(); ?>"))).rejects.toThrow(/not a PNG/);
    await expect(processUpload(Buffer.from("MZ\x90\x00 executable"))).rejects.toThrow(/not a PNG/);
  });

  it("PNG polyglot payloads do not survive re-encoding", async () => {
    const sharp = (await import("sharp")).default;
    const cleanPng = await sharp({
      create: { width: 8, height: 8, channels: 3, background: { r: 200, g: 30, b: 30 } },
    }).png().toBuffer();
    const polyglot = Buffer.concat([cleanPng, Buffer.from("<script>alert(1)</script><?php evil(); ?>")]);
    // Either the decoder rejects the polyglot outright, or the
    // re-encoded output is clean — the payload must never survive.
    const out = await processUpload(polyglot).catch((e: Error) => e);
    if (out instanceof Error) {
      expect(out.message).toMatch(/could not be read/);
    } else {
      expect(out.bytes.includes(Buffer.from("<script>"))).toBe(false);
      expect(out.bytes.includes(Buffer.from("<?php"))).toBe(false);
      expect(out.filename).toMatch(/^img-[0-9a-f]+\.png$/);
    }
    // A clean PNG still uploads fine.
    const clean = await processUpload(cleanPng);
    expect(clean.filename).toMatch(/^img-[0-9a-f]+\.png$/);
  });

  it("oversize uploads are rejected", async () => {
    const big = Buffer.concat([PNG_1PX, Buffer.alloc(9 * 1024 * 1024)]);
    await expect(processUpload(big)).rejects.toThrow(/too large/);
  });
});

/* ---------------- P0 #8 CSRF + step-up ---------------- */

describe("P0-8 CSRF and step-up publish", () => {
  it("mutations without the CSRF token fail", async () => {
    const { api } = makeApi(makeProject());
    const auth = await setup(api);
    const r = await api.handle(req("POST", "/api/site/demo-co/publish", { summary: "x" }, {
      headers: { cookie: auth.cookie, origin: "https://demo.example" },
    }));
    expect(r.status).toBe(403);
  });

  it("cross-site POST (foreign Origin) fails even with a token", async () => {
    const { api } = makeApi(makeProject());
    const auth = await setup(api);
    const r = await api.handle(req("POST", "/api/site/demo-co/publish", { summary: "x" }, {
      headers: { cookie: auth.cookie, "x-kelik-csrf": auth.csrf, origin: "https://evil.example" },
    }));
    expect(r.status).toBe(403);
  });

  it("publish requires step-up re-auth after 5 minutes", async () => {
    const nowRef = { now: Date.now() };
    const { api } = makeApi(makeProject(), nowRef);
    const auth = await setup(api);
    nowRef.now += 6 * 60 * 1000;
    const stale = await api.handle(authed("POST", "/api/site/demo-co/publish", auth, { summary: "x" }));
    expect(stale.status).toBe(401);
    expect((stale.json as { code: string }).code).toBe("KE-STEPUP");
    const step = await api.handle(authed("POST", "/api/auth/stepup", auth, {
      password: "velvet compass harvest 42",
      code: totpCode(auth.secret, nowRef.now),
    }));
    expect(step.status).toBe(200);
    const fresh = await api.handle(authed("POST", "/api/site/demo-co/publish", auth, { summary: "x" }));
    expect(fresh.status).toBe(200);
  });
});

/* ---------------- sessions, paths, pollution, secrets ---------------- */

describe("session + request hardening", () => {
  it("session cookie is HttpOnly + SameSite + Secure on https", async () => {
    const { api } = makeApi(makeProject());
    const s = await api.handle(req("POST", "/api/auth/setup", { username: "owner", password: "velvet compass harvest 42", database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true } }));
    const secret = (s.json as { totpSecret: string }).totpSecret;
    const c = await api.handle(req("POST", "/api/auth/setup/confirm", { code: totpCode(secret) }));
    const cookie = c.headers?.["set-cookie"] as string;
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Secure");
  });

  it("password change invalidates all sessions", async () => {
    const { api } = makeApi(makeProject());
    const auth = await setup(api);
    const change = await api.handle(authed("POST", "/api/auth/password", auth, { newPassword: "another strong passphrase 99" }));
    expect(change.status).toBe(200);
    const after = await api.handle(authed("GET", "/api/site/demo-co/model", auth));
    expect(after.status).toBe(401);
  });

  it("prototype pollution keys are rejected", async () => {
    const { api } = makeApi(makeProject());
    const auth = await setup(api);
    const r = await api.handle(authed("POST", "/api/site/demo-co/edit", auth, JSON.parse(
      `{"file":"src/index.kelik","section":0,"path":"self#text","value":"x","__proto__":{"polluted":true}}`,
    )));
    expect(r.status).toBe(400);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("path traversal is rejected on writes and assets", async () => {
    const { api, store } = makeApi(makeProject());
    const auth = await setup(api);
    await expect(store.writeSource("../evil.kelik", "PAGE \"x\"")).rejects.toThrow(/not allowed/);
    await expect(store.writeSource("/etc/passwd", "x")).rejects.toThrow(/not allowed/);
    expect(store.readAsset("../../etc/passwd")).toBeNull();
    const r = await api.handle(authed("POST", "/api/site/demo-co/edit", auth, {
      file: "../secret.kelik", section: 0, path: "self#text", value: "x",
    }));
    expect(r.status).toBe(400);
  });

  it("admin config and published files contain no secrets", async () => {
    const dir = makeProject();
    const { api } = makeApi(dir);
    const auth = await setup(api);
    await api.handle(authed("POST", "/api/site/demo-co/publish", auth, { summary: "x" }));
    const config = readFileSync(path.join(dir, "dist", "admin", "config.json"), "utf8");
    expect(config).not.toMatch(/password|hash|secret|token/i);
    const authFile = readFileSync(path.join(dir, ".kelik-editor", "auth.json"), "utf8");
    const { hash } = JSON.parse(authFile) as { hash: string };
    const published = readFileSync(path.join(dir, "dist", "index.html"), "utf8");
    expect(published).not.toContain(hash);
    expect(existsSync(path.join(dir, "dist", "admin", "auth.json"))).toBe(false);
  });

  it("hostile edit is blocked at save with a plain-language reason (bad colour token)", async () => {
    const { api } = makeApi(makeProject());
    const auth = await setup(api);
    const r = await api.handle(authed("POST", "/api/site/demo-co/token", auth, {
      name: "brand", value: "red; } body { display:none",
    }));
    expect(r.status).toBe(400);
    const url = await api.handle(authed("POST", "/api/site/demo-co/token", auth, {
      name: "brand", value: "linear-gradient(url(javascript:alert(1)))",
    }));
    expect(url.status).toBe(400);
  });
});
