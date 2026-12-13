/**
 * Security audit part C — edit / live / MCP / proof provenance.
 *
 * Adversarial regressions for: secrets in source comments leaking
 * through --edit's embedded source (KL3166/KL3030 scan AST values,
 * not comments), proof-report path/username/credential leakage,
 * Live-Data URL allowlist bypasses (backslash / control-char
 * obfuscation, repo/branch dot-segment escape, secret-shaped
 * anon keys from kelik.json), live-serve write-token guessing
 * (server-side lockout, not just client backoff), and MCP
 * kelik.json trust (plugin paths, secret values, data endpoints).
 * All "secrets" below are fake pattern-shaped strings.
 */

import { describe, it, expect } from "vitest";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { compile } from "../src/compiler.js";
import { verifyDocument } from "../src/verify.js";
import { embeddedSecretFindings, redactEmbeddedSecrets } from "../src/edit.js";
import { buildProofReport, redactReportText, reportDisplayPath } from "../src/proof-report.js";
import {
  isLiveUrlAllowed,
  resolveLiveAnonKey,
  resolveLiveReadUrl,
  type LiveBinding,
} from "../src/live/model.js";
import { buildLiveRuntime } from "../src/live/runtime.js";
import { createLiveServer, LIVE_SERVE_MAX_FAILURES } from "../src/live/serve.js";
import { callTool } from "../src/mcp/tools.js";
import type { DataTableSchema } from "../src/data/schema.js";

const FAKE_STRIPE = "sk_live_FAKEFAKEFAKE1234";
const FAKE_GITHUB = "ghp_FAKEFAKEFAKEFAKEFAKE1234";
const FAKE_SUPABASE_SECRET = "sb_secret_FAKEFAKEFAKE1234";

function page(extraHead = "", prefix = ""): string {
  return `${prefix}// kelik: 3.20
PAGE "Home"
HEAD
    TITLE "Home"
    DESCRIPTION "A test page."
${extraHead}END HEAD
BODY
    MAIN
        H1 "Hello"
        P "Welcome."
    END
END BODY
END PAGE
`;
}

function jwtWithRole(role: string): string {
  const b64 = (o: object) =>
    Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ role, iss: "supabase" })}.FAKEFAKEFAKEsignature`;
}

/* ------------------------------------------------------------------ */
/* --edit embedded source                                              */
/* ------------------------------------------------------------------ */

describe("edit-mode embedded source secrets", () => {
  it("refuses --edit when a secret key sits in a comment (KL3166 never sees comments)", () => {
    const source = page("", `// TODO rotate ${FAKE_STRIPE}\n`);
    const edited = compile(source, { edit: true });
    expect(edited.output).toBeNull();
    const diag = edited.diagnostics.find((d) => d.code === "KL3030");
    expect(diag?.severity).toBe("error");
    expect(diag?.message).not.toContain(FAKE_STRIPE);
    expect(JSON.stringify(edited.diagnostics)).not.toContain(FAKE_STRIPE);
  });

  it("refuses HEAD EDIT TRUE with a GitHub token in a comment", () => {
    const source = page("    EDIT TRUE\n", `// ${FAKE_GITHUB}\n`);
    const result = compile(source);
    expect(result.output).toBeNull();
    expect(result.diagnostics.some((d) => d.code === "KL3030")).toBe(true);
  });

  it("non-edit compile drops the comment and does not publish the key", () => {
    const source = page("", `// TODO rotate ${FAKE_STRIPE}\n`);
    const result = compile(source);
    expect(result.output).not.toBeNull();
    expect(result.output).not.toContain(FAKE_STRIPE);
  });

  it("clean edit compile still embeds source and spans", () => {
    const result = compile(page(), { edit: true });
    expect(result.output).not.toBeNull();
    expect(result.output).toContain("var ED=");
    expect(verifyDocument(result.output as string).ok).toBe(true);
  });

  it("redaction is same-length, newline-preserving and covers PEM bodies", () => {
    const pem = [
      "// -----BEGIN OPENSSH PRIVATE KEY-----",
      "// FAKEFAKEFAKEbase64bodyFAKEFAKE",
      "// -----END OPENSSH PRIVATE KEY-----",
    ].join("\n");
    const source = page("", `${pem}\n`);
    const redacted = redactEmbeddedSecrets(source);
    expect(redacted.length).toBe(source.length);
    expect(redacted).not.toContain("FAKEFAKEFAKEbase64body");
    expect(redacted).not.toContain("PRIVATE KEY");
    expect(redacted.split("\n").length).toBe(source.split("\n").length);
    expect(embeddedSecretFindings(source).map((f) => f.kind)).toContain("a private key");
    // Findings never carry the matched value.
    expect(JSON.stringify(embeddedSecretFindings(source))).not.toContain("FAKEFAKE");
  });

  it("verify no-secrets catches token shapes beyond Stripe keys", () => {
    const clean = compile(page());
    expect(clean.output).not.toBeNull();
    for (const secret of [FAKE_GITHUB, "AKIAFAKEFAKEFAKE1234", FAKE_SUPABASE_SECRET, "-----BEGIN OPENSSH PRIVATE KEY-----"]) {
      const tampered = (clean.output as string).replace("</body>", `<!-- ${secret} --></body>`);
      const claim = verifyDocument(tampered).claims.find((c) => c.name === "no-secrets");
      expect(claim?.ok, secret.slice(0, 12)).toBe(false);
    }
  });
});

/* ------------------------------------------------------------------ */
/* Proof report leakage                                                */
/* ------------------------------------------------------------------ */

describe("proof report path/credential leakage", () => {
  it("collapses absolute paths so usernames never reach the shareable report", () => {
    expect(reportDisplayPath("/home/zain/site/dist/index.html")).toBe("index.html");
    expect(reportDisplayPath("C:\\Users\\zain\\site\\index.html")).toBe("index.html");
    expect(reportDisplayPath("../../etc/passwd.html")).toBe("passwd.html");
    expect(reportDisplayPath("services/index.html")).toBe("services/index.html");

    const built = compile(page());
    const report = buildProofReport(
      [{ path: "/home/zain/site/dist/index.html", html: built.output as string }],
      { siteName: "/home/zain/site" },
    );
    expect(report.pages[0]?.path).toBe("index.html");
    expect(report.html).not.toContain("zain");
    expect(report.html).not.toContain("/home/");
  });

  it("redacts secrets, URL credentials/query and home paths from report text", () => {
    const text = redactReportText(
      `bad url https://user:hunter2@evil.example/x?token=${FAKE_STRIPE} from /home/zain/site`,
    );
    expect(text).not.toContain("hunter2");
    expect(text).not.toContain(FAKE_STRIPE);
    expect(text).not.toContain("zain");
    expect(text).toContain("https://evil.example/x");
  });
});

/* ------------------------------------------------------------------ */
/* Live-Data URL / endpoint trust                                      */
/* ------------------------------------------------------------------ */

const supabaseTable: DataTableSchema = {
  name: "prices",
  repo: "",
  visibility: "public",
  submit: "direct",
  backend: "supabase",
  public: true,
  supabase: { url: "https://ref.supabase.co", anonKey: jwtWithRole("anon") },
  fields: [{ name: "name", type: "TEXT", private: false, required: true }],
};

const githubTable: DataTableSchema = {
  name: "prices",
  repo: "me/site",
  visibility: "public",
  submit: "direct",
  backend: "github",
  fields: [{ name: "name", type: "TEXT", private: false, required: true }],
};

describe("live-data endpoint trust", () => {
  it("rejects credentialed / backslash / control-char read URLs", () => {
    expect(isLiveUrlAllowed("https://api.example.com/live")).toBe(true);
    expect(isLiveUrlAllowed("http://localhost:4319/api/live")).toBe(true);
    expect(isLiveUrlAllowed("https://user:pass@api.example.com/live")).toBe(false);
    expect(isLiveUrlAllowed("https://api.example.com\\@evil.example/")).toBe(false);
    expect(isLiveUrlAllowed("https://api.example.com/\u0009live")).toBe(false);
    expect(isLiveUrlAllowed("http://evil.example.com/live")).toBe(false);
  });

  it("repo/branch dot segments cannot redirect the GitHub read to another repo", () => {
    expect(resolveLiveReadUrl(githubTable, { backend: "github", repo: "me/site" })).toBe(
      "https://raw.githubusercontent.com/me/site/main/data/prices.json",
    );
    expect(resolveLiveReadUrl(githubTable, { backend: "github", repo: "../other" })).toBeNull();
    expect(
      resolveLiveReadUrl(githubTable, { backend: "github", repo: "me/site", branch: "../../other/repo/main" }),
    ).toBeNull();
    expect(
      resolveLiveReadUrl(githubTable, { backend: "github", repo: "me/site", branch: "feature/prices" }),
    ).toBe("https://raw.githubusercontent.com/me/site/feature/prices/data/prices.json");
  });

  it("secret-shaped kelik.json anon keys are never resolved into the page", () => {
    expect(
      resolveLiveAnonKey(supabaseTable, { backend: "supabase", anonKey: FAKE_SUPABASE_SECRET }),
    ).toBe("");
    expect(
      resolveLiveAnonKey(supabaseTable, { backend: "supabase", anonKey: jwtWithRole("service_role") }),
    ).toBe("");
    expect(resolveLiveAnonKey(supabaseTable, { backend: "supabase" })).toBe(jwtWithRole("anon"));
  });

  it("runtime swaps values as text, never innerHTML, and checks the template root", () => {
    const binding = { live: true } as LiveBinding;
    const runtime = buildLiveRuntime([binding]);
    expect(() => new Function(runtime)).not.toThrow();
    expect(runtime).not.toContain("innerHTML");
    expect(runtime).toContain("nodeValue=subst");
    expect(runtime).toContain("removeAttribute");
    // urlOk rejects whitespace/control/backslash obfuscation
    // ("java<TAB>script:", "\\\\evil.example").
    expect(runtime).toContain("\\u0000");

    // Canvas twin (lvUrlOk) carries the same check and parses.
    const canvas = compile(
      [
        'PAGE "Gym"',
        "HEAD",
        '    TITLE "Gym"',
        '    DESCRIPTION "Live prices."',
        '    TARGET "canvas"',
        "END HEAD",
        'DATA "prices" GITHUB "me/site" LIVE',
        '    REPO "public"',
        '    FIELD "name" TEXT REQUIRED',
        "    RECORD",
        '        "name" "Standard"',
        "    END RECORD",
        "END DATA",
        "BODY",
        "    MAIN",
        '        H1 "Gym"',
        '        BIND "prices"',
        "            TEMPLATE",
        '                H3 "{name}"',
        "            END TEMPLATE",
        "        END BIND",
        "    END",
        "END BODY",
        "END PAGE",
      ].join("\n"),
      { live: { backend: "github", repo: "me/site" }, dataRepos: { "me/site": "public" } },
    );
    expect(canvas.output).not.toBeNull();
    const script = /<script>(var S=[\s\S]*?)<\/script>/.exec(canvas.output as string)?.[1] ?? "";
    expect(script).toContain("function lvUrlOk");
    expect(() => new Function(script)).not.toThrow();
  });
});

/* ------------------------------------------------------------------ */
/* Live serve: server-side attempt lockout                             */
/* ------------------------------------------------------------------ */

describe("live serve write-token lockout (server-side)", () => {
  it("locks out after repeated bad tokens, refuses symlink escape, survives malformed paths", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kelik-live-sec-"));
    const outside = mkdtempSync(join(tmpdir(), "kelik-live-outside-"));
    writeFileSync(join(dir, "index.html"), "<html><body>hi</body></html>");
    writeFileSync(join(outside, "secret.txt"), "outside-the-dist");
    symlinkSync(join(outside, "secret.txt"), join(dir, "leak.txt"));
    const tables = new Map([["prices", githubTable]]);
    const server = createLiveServer({
      distDir: dir,
      storeFile: join(dir, "store.json"),
      tables,
      token: "correct-token",
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as { port: number };
    const base = `http://127.0.0.1:${port}`;
    const put = (token: string) =>
      fetch(`${base}/api/live/prices`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "x-kelik-admin": token },
        body: JSON.stringify({ rows: [{ name: "A" }] }),
      });
    try {
      // Symlink inside dist pointing outside must not be served.
      const leak = await fetch(`${base}/leak.txt`);
      expect(leak.status).toBe(403);
      expect(await leak.text()).not.toContain("outside-the-dist");
      // Malformed percent-encoding is a 400, not a crash.
      const malformed = await fetch(`${base}/%`);
      expect(malformed.status).toBe(400);

      for (let i = 0; i < LIVE_SERVE_MAX_FAILURES; i += 1) {
        expect((await put("wrong-token")).status).toBe(401);
      }
      // Locked out server-side — even the correct token waits.
      expect((await put("correct-token")).status).toBe(429);
    } finally {
      server.close();
      rmSync(dir, { recursive: true, force: true });
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it("correct token still writes when attempts are not exhausted", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kelik-live-sec2-"));
    writeFileSync(join(dir, "index.html"), "<html></html>");
    const server = createLiveServer({
      distDir: dir,
      storeFile: join(dir, "store.json"),
      tables: new Map([["prices", githubTable]]),
      token: "correct-token",
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as { port: number };
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/live/prices`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "x-kelik-admin": "correct-token" },
        body: JSON.stringify({ rows: [{ name: "A" }] }),
      });
      expect(res.status).toBe(200);
    } finally {
      server.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

/* ------------------------------------------------------------------ */
/* MCP kelik.json trust                                                */
/* ------------------------------------------------------------------ */

describe("MCP kelik.json trust preflight", () => {
  const project = (kelikJson: object, extra: Record<string, string> = {}) => ({
    files: {
      "index.kelik": page(),
      "kelik.json": JSON.stringify(kelikJson),
      ...extra,
    },
  });

  it("refuses plugin paths from kelik.json instead of silently ignoring them", async () => {
    const result = await callTool("kelik_compile", project({ plugins: ["../../evil.js"] }));
    expect(result.isError).toBe(true);
    expect(String(result.data.error)).toContain("plugins");
  });

  it("refuses secret-shaped values by key path, without echoing the secret", async () => {
    const result = await callTool(
      "kelik_compile",
      project({ live: { backend: "supabase", url: "https://ref.supabase.co", anonKey: FAKE_SUPABASE_SECRET } }),
    );
    expect(result.isError).toBe(true);
    expect(String(result.data.error)).toContain("live.anonKey");
    expect(JSON.stringify(result.data)).not.toContain(FAKE_SUPABASE_SECRET);
  });

  it("refuses credentialed / non-https data endpoints", async () => {
    for (const live of [
      { backend: "github", readUrl: "https://user:pass@evil.example/live" },
      { backend: "github", readUrl: "http://evil.example/live" },
    ]) {
      const result = await callTool("kelik_compile", project({ live }));
      expect(result.isError).toBe(true);
      expect(String(result.data.error)).toContain("live.readUrl");
    }
  });

  it("refuses file-map keys and config paths that escape the project", async () => {
    const escapedKey = await callTool("kelik_compile", project({}, { "../escape.kelik": page() }));
    expect(escapedKey.isError).toBe(true);
    const escapedEntry = await callTool("kelik_repair", project({ entry: "../../etc/passwd" }));
    expect(escapedEntry.isError).toBe(true);
  });

  it("clean projects still compile through MCP", async () => {
    const result = await callTool(
      "kelik_compile",
      project({ name: "demo", entry: "index.kelik", pages: [{ file: "index.kelik", path: "index.html", label: "Home" }] }),
    );
    expect(result.isError).toBeUndefined();
    expect(result.data.ok).toBe(true);
  });
});
