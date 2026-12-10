/**
 * Working contact forms (spec 3.5): real POST delivery to Web3Forms
 * or a generic https endpoint, honeypot spam trap, honest
 * success/error states (success only on a confirmed 2xx), no fake
 * success for unconfigured forms, proof + verify claims.
 */

import vm from "node:vm";
import { describe, expect, it } from "vitest";

import { compile } from "../src/compiler.js";
import {
  FORM_NOT_CONNECTED,
  FORM_RUNTIME_JS,
  HONEYPOT_FIELD,
  formConfig,
} from "../src/forms.js";
import { parse } from "../src/parser.js";
import { extractProof } from "../src/proof.js";
import { verifyDocument } from "../src/verify.js";

function formPage(formProps: string, extraForms = ""): string {
  return [
    'PAGE "T"',
    "HEAD",
    '    TITLE "T"',
    "END HEAD",
    "BODY",
    "    MAIN",
    `        FORM "Enquiry"`,
    formProps,
    "        INPUT",
    '            TYPE "TEXT"',
    '            NAME "name"',
    "            REQUIRED TRUE",
    "        END",
    "        INPUT",
    '            TYPE "TEL"',
    '            NAME "phone"',
    "        END",
    "        BUTTON",
    '            TEXT "Send"',
    '            ACTION "SUBMIT_FORM"',
    "        END",
    "        END",
    extraForms,
    "    END",
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");
}

const WEB3FORMS = '        ACTION "web3forms"\n        KEY "12345678-1234-1234-1234-1234567890ab"';

describe("form codegen (html)", () => {
  it("renders a real POST form with endpoint, key and honeypot", () => {
    const result = compile(formPage(WEB3FORMS));
    expect(result.diagnostics.filter((d) => d.code !== "KL3053")).toEqual([]);
    expect(result.html).toContain('method="post"');
    expect(result.html).toContain('action="https://api.web3forms.com/submit"');
    expect(result.html).toContain('data-configured="1"');
    expect(result.html).toContain('name="access_key" value="12345678-1234-1234-1234-1234567890ab"');
    expect(result.html).toContain(`name="${HONEYPOT_FIELD}"`);
    expect(result.html).toContain('class="kelik-form-status"');
    expect(result.html).toContain("fetch(");
  });

  it("gives multiple forms unique ids", () => {
    const second = [
      '    FORM "Second"',
      '        ACTION "https://forms.example.com/hook"',
      "        INPUT",
      '            TYPE "EMAIL"',
      '            NAME "email"',
      "        END",
      "        BUTTON",
      '            TEXT "Join"',
      '            ACTION "SUBMIT_FORM"',
      "        END",
      "    END",
    ].join("\n");
    const result = compile(formPage(WEB3FORMS, second));
    expect(result.diagnostics.filter((d) => d.code !== "KL3053")).toEqual([]);
    expect(result.html).toContain('id="contact"');
    expect(result.html).toContain('id="contact-2"');
    expect(result.html).toContain('action="https://forms.example.com/hook"');
  });

  it("unconfigured forms are honest: no fake success, not-connected message", () => {
    const result = compile(formPage(""));
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3041");
    expect(result.html).toContain('data-configured="0"');
    expect(result.html).toContain(FORM_NOT_CONNECTED);
    // The runtime must not contain the old fake-success handler.
    expect(result.html).not.toContain("textContent='Thank you! Your message has been received.'");
  });

  it("placeholder Web3Forms keys stay unconfigured with a KL3041 warning", () => {
    const result = compile(
      formPage('        ACTION "web3forms"\n        KEY "REPLACE_WITH_WEB3FORMS_ACCESS_KEY"'),
    );
    const diag = result.diagnostics.find((d) => d.code === "KL3041");
    expect(diag?.severity).toBe("warning");
    expect(result.html).toContain('data-configured="0"');
  });

  it("rejects plain-http endpoints (KL3041 error) but allows localhost", () => {
    const bad = compile(formPage('        ACTION "http://example.com/hook"'));
    expect(bad.diagnostics.map((d) => d.code)).toContain("KL3041");
    expect(bad.html).toBeNull();
    const local = compile(formPage('        ACTION "http://localhost:8787/hook"'));
    expect(local.diagnostics.filter((d) => d.code !== "KL3053")).toEqual([]);
    expect(local.html).toContain('data-configured="1"');
  });

  it("takes the Web3Forms key from project config when KEY is omitted", () => {
    const result = compile(formPage('        ACTION "web3forms"'), {
      expand: { web3formsKey: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" },
    });
    expect(result.diagnostics.filter((d) => d.code !== "KL3053")).toEqual([]);
    expect(result.html).toContain('value="aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"');
  });

  it("formConfig resolves the web3forms preset endpoint", () => {
    const { ast } = parse(formPage(WEB3FORMS));
    // The form sits inside MAIN; find it recursively.
    const findForm = (nodes: readonly { kind: string; children?: unknown }[]): unknown => {
      for (const n of nodes) {
        if (n.kind === "Form") return n;
        const kids = (n as { children?: readonly { kind: string }[] }).children;
        if (kids) {
          const hit = findForm(kids as readonly { kind: string; children?: unknown }[]);
          if (hit) return hit;
        }
      }
      return undefined;
    };
    const form = findForm(ast?.page?.body?.children ?? []) as
      | { kind: "Form" }
      | undefined;
    if (form === undefined || form.kind !== "Form") throw new Error("form not parsed");
    const config = formConfig(form);
    expect(config.endpoint).toBe("https://api.web3forms.com/submit");
    expect(config.web3forms).toBe(true);
    expect(config.configured).toBe(true);
  });
});

describe("form codegen (canvas)", () => {
  it("carries the endpoint in the scene and a real form in the mirror", () => {
    const result = compile(formPage(WEB3FORMS), { target: "canvas" });
    expect(result.diagnostics.filter((d) => d.code !== "KL3053")).toEqual([]);
    expect(result.html).toContain("https://api.web3forms.com/submit");
    expect(result.html).toContain('data-endpoint="https://api.web3forms.com/submit"');
    expect(result.html).toContain(`name="${HONEYPOT_FIELD}"`);
    expect(result.html).toContain("fetch(");
  });

  it("canvas unconfigured form shows the not-connected message, never success", () => {
    const result = compile(formPage(""), { target: "canvas" });
    expect(result.html).toContain(FORM_NOT_CONNECTED);
    expect(result.html).toContain('data-configured="0"');
    // The runtime must actually lay the status message out on the canvas
    // (submitForm sets f.msg/f.st; lay() renders n.msg), not just carry the
    // string — the browser smoke suite caught a build where it never drew.
    expect(result.html).toContain("if(n.msg)fy=addText(n.msg");
    expect(result.html).toContain("n.st===3?'#d93025'");
    // The mirror's aria-live status line is paired with the canvas form
    // (data-kelik-form-status) and updated by the runtime on submit.
    expect(result.html).toContain('data-kelik-form-status="0"');
    expect(result.html).toContain("syncFormStatus(f)");
  });
});

describe("proof + verify", () => {
  it("records the form-endpoint claim and verifies fresh output", () => {
    const result = compile(formPage(WEB3FORMS));
    const proof = extractProof(result.html as string).fromComment;
    expect(proof?.forms?.count).toBe(1);
    expect(proof?.forms?.hosts).toEqual(["api.web3forms.com"]);
    expect(proof?.forms?.configured).toBe(1);
    expect(proof?.forms?.honeypot).toBe("botcheck");
    expect(verifyDocument(result.html as string).ok).toBe(true);
  });

  it("verify fails when the endpoint is swapped after build", () => {
    const result = compile(formPage(WEB3FORMS));
    const tampered = (result.html as string)
      .replaceAll('data-endpoint="https://api.web3forms.com/submit"', 'data-endpoint="https://evil.example.com/submit"')
      .replaceAll('action="https://api.web3forms.com/submit"', 'action="https://evil.example.com/submit"');
    const report = verifyDocument(tampered);
    expect(report.ok).toBe(false);
    expect(report.claims.find((c) => c.name === "form-endpoint")?.ok).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* Runtime behaviour against a fake DOM + mock fetch                   */
/* ------------------------------------------------------------------ */

interface FakeField {
  name: string;
  type: string;
  value: string;
  checked?: boolean;
  required?: boolean;
}

function runRuntime(options: {
  fields: FakeField[];
  dataset: Record<string, string>;
  fetchImpl: (url: string, init: { body: string }) => Promise<unknown>;
}): Promise<{ statusText: string; state: string; fetchCalls: { url: string; body: string }[] }> {
  const fetchCalls: { url: string; body: string }[] = [];
  const statusAttrs: Record<string, string> = {};
  const statusEl = {
    textContent: "",
    setAttribute: (k: string, v: string) => {
      statusAttrs[k] = v;
    },
  };
  const button = { disabled: false, textContent: "Send" };
  let submitHandler: ((e: { preventDefault: () => void }) => void) | null = null;
  const attrs: Record<string, string> = {
    "data-endpoint": options.dataset.endpoint ?? "",
    "data-configured": options.dataset.configured ?? "0",
    "data-key": options.dataset.key ?? "",
    "data-subject": options.dataset.subject ?? "",
    "data-success": options.dataset.success ?? "",
    "data-error": options.dataset.error ?? "",
  };

  const form = {
    getAttribute: (k: string) => attrs[k] ?? null,
    addEventListener: (_type: string, fn: (e: { preventDefault: () => void }) => void) => {
      submitHandler = fn;
    },
    querySelector: (sel: string) => {
      if (sel.includes("status")) return statusEl;
      if (sel.includes("botcheck")) return options.fields.find((f) => f.name === HONEYPOT_FIELD) ?? null;
      if (sel.includes("button")) return button;
      return null;
    },
    querySelectorAll: (sel: string) => {
      if (sel.includes("button")) return [button];
      return options.fields;
    },
    reset: () => {
      for (const f of options.fields) f.value = "";
    },
  };

  class FakeFormData {
    private entries: [string, string][];
    constructor(f: typeof form) {
      this.entries = f
        .querySelectorAll("input")
        .filter((field: FakeField) => field.type !== "checkbox" || field.checked)
        .map((field: FakeField) => [field.name, field.value] as [string, string]);
    }
    forEach(fn: (value: string, key: string) => void): void {
      for (const [k, v] of this.entries) fn(v, k);
    }
  }

  const sandbox: Record<string, unknown> = {
    document: { querySelectorAll: () => [form] },
    FormData: FakeFormData,
    fetch: (url: string, init: { body: string }) => {
      fetchCalls.push({ url, body: init.body });
      return options.fetchImpl(url, init);
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(FORM_RUNTIME_JS, sandbox);
  if (submitHandler === null) throw new Error("runtime did not register a submit handler");
  (submitHandler as (e: { preventDefault: () => void }) => void)({ preventDefault: () => {} });
  // Let the promise chain settle.
  return new Promise((resolve) =>
    setTimeout(
      () =>
        resolve({
          statusText: statusEl.textContent,
          state: statusAttrs["data-kelik-state"] ?? "",
          fetchCalls,
        }),
      20,
    ),
  );
}

const baseFields: FakeField[] = [
  { name: "access_key", type: "hidden", value: "test-key" },
  { name: "name", type: "text", value: "Sam" },
  { name: "phone", type: "tel", value: "07123 456789" },
  { name: HONEYPOT_FIELD, type: "checkbox", value: "", checked: false },
];

const configuredDataset = {
  endpoint: "https://api.web3forms.com/submit",
  configured: "1",
  key: "test-key",
  subject: "Enquiry",
  success: "Thank you! Your message has been received.",
  error: "Sorry — your message could not be sent. Please try again, or contact us another way.",
};

describe("form runtime behaviour", () => {
  it("shows success only after a confirmed 2xx response", async () => {
    const out = await runRuntime({
      fields: [...baseFields],
      dataset: configuredDataset,
      fetchImpl: async () => ({ ok: true, text: async () => JSON.stringify({ success: true }) }),
    });
    expect(out.fetchCalls).toHaveLength(1);
    expect(out.fetchCalls[0]?.url).toBe("https://api.web3forms.com/submit");
    const payload = JSON.parse(out.fetchCalls[0]?.body as string) as Record<string, string>;
    expect(payload.name).toBe("Sam");
    expect(payload.access_key).toBe("test-key");
    expect(out.state).toBe("ok");
    expect(out.statusText).toContain("received");
  });

  it("shows the error state (never success) when the endpoint fails", async () => {
    const out = await runRuntime({
      fields: [...baseFields],
      dataset: configuredDataset,
      fetchImpl: async () => ({ ok: false, text: async () => JSON.stringify({ success: false }) }),
    });
    expect(out.state).toBe("error");
    expect(out.statusText).toContain("could not be sent");
    expect(out.statusText).not.toContain("received");
  });

  it("shows the error state when the network throws", async () => {
    const out = await runRuntime({
      fields: [...baseFields],
      dataset: configuredDataset,
      fetchImpl: async () => {
        throw new Error("network down");
      },
    });
    expect(out.state).toBe("error");
  });

  it("silently drops honeypot-filled submissions without fetching", async () => {
    const fields = baseFields.map((f) =>
      f.name === HONEYPOT_FIELD ? { ...f, checked: true } : f,
    );
    const out = await runRuntime({
      fields,
      dataset: configuredDataset,
      fetchImpl: async () => ({ ok: true, text: async () => JSON.stringify({ success: true }) }),
    });
    expect(out.fetchCalls).toHaveLength(0);
    // Bots see the success facade; nothing was delivered.
    expect(out.state).toBe("ok");
  });

  it("unconfigured forms never fetch and say they are not connected", async () => {
    const out = await runRuntime({
      fields: [...baseFields],
      dataset: { ...configuredDataset, configured: "0" },
      fetchImpl: async () => ({ ok: true, text: async () => JSON.stringify({ success: true }) }),
    });
    expect(out.fetchCalls).toHaveLength(0);
    expect(out.state).toBe("error");
    expect(out.statusText).toContain("not connected");
  });
});
