/**
 * Component registry (spec 3.10): built-in registry, install
 * into a project, USE expansion of installed components,
 * search/list, index validation and the https transport rule.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { compile } from "../src/compiler.js";
import { loadProject } from "../src/project.js";
import {
  assertRegistryUrlAllowed,
  installComponent,
  loadBuiltinRegistry,
  loadInstalledComponents,
  RegistryError,
  searchRegistry,
  validateRegistryIndex,
  type RegistryFetch,
} from "../src/registry.js";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "kelik-registry-test-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function page(body: string): string {
  return `PAGE "T"\nHEAD\n    TITLE "T"\n    DESCRIPTION "D"\nEND HEAD\nBODY\n    MAIN\n${body}\n    END\nEND BODY\nEND PAGE\n`;
}

/** Compile a page in the temp project with its installed components loaded. */
function compileInProject(source: string) {
  const { project } = loadProject(dir);
  const installed = loadInstalledComponents(dir, project);
  return compile(source, {
    expand: {
      externalComponents: installed.components,
      externalComponentDiagnostics: installed.diagnostics,
    },
  });
}

function errorsOf(source: string): string[] {
  return compileInProject(source)
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => `${d.code} ${d.message}`);
}

describe("built-in registry", () => {
  it("ships the twelve documented components with valid metadata", () => {
    const index = loadBuiltinRegistry();
    expect(index.components.map((c) => c.name).sort()).toEqual([
      "consent-banner",
      "contact-form",
      "faq",
      "footer",
      "gallery",
      "hero",
      "mosaic-gallery",
      "navbar",
      "pricing",
      "process-steps",
      "reviews",
      "stat-counters",
    ]);
    for (const component of index.components) {
      expect(component.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(component.description.length).toBeGreaterThan(10);
      expect(component.props.length).toBeGreaterThan(0);
    }
  });

  it("search matches name, description and tags", () => {
    const index = loadBuiltinRegistry();
    expect(searchRegistry(index, "price").map((c) => c.name)).toEqual(["pricing"]);
    expect(searchRegistry(index, "photos").map((c) => c.name).sort()).toEqual(["gallery", "mosaic-gallery"]);
    expect(searchRegistry(index, "form").map((c) => c.name)).toContain("contact-form");
    expect(searchRegistry(index, "no-such-thing")).toEqual([]);
  });
});

describe("install + USE", () => {
  it("installs into components/ and records name+version in kelik.json", async () => {
    const result = await installComponent(dir, "pricing");
    expect(result).toMatchObject({
      name: "pricing",
      component: "Pricing",
      version: "1.0.0",
      previousVersion: null,
      changed: true,
      file: "components/pricing.kelik",
    });
    expect(existsSync(join(dir, "components", "pricing.kelik"))).toBe(true);
    const record = JSON.parse(readFileSync(join(dir, "kelik.json"), "utf8")) as Record<string, unknown>;
    expect(record.components).toEqual({
      pricing: {
        version: "1.0.0",
        component: "Pricing",
        file: "components/pricing.kelik",
        registry: "builtin",
      },
    });
    // And the recorded project loads back cleanly.
    const { project, diagnostics } = loadProject(dir);
    expect(diagnostics).toEqual([]);
    expect(project.components.pricing?.component).toBe("Pricing");
  });

  it("compiles a page that USEs the installed component", async () => {
    await installComponent(dir, "pricing");
    const source = page(`        H1 "Prices"\n        USE "Pricing"\n            plan1Price "£45"\n        END USE`);
    expect(errorsOf(source)).toEqual([]);
    const html = compileInProject(source).html ?? "";
    expect(html).toContain("£45");
    expect(html).toContain("Your price"); // unset plans keep the honest placeholder
  });

  it("every built-in component compiles standalone via USE", async () => {
    const uses: Record<string, string> = {
      navbar: `        USE "Navbar"\n            brand "Acme"\n            LINK\n                TEXT "Home"\n                URL "index.html"\n            END\n        END USE\n        H1 "Page"`,
      hero: `        USE "Hero"\n            heading "Welcome to Acme"\n        END USE`,
      pricing: `        H1 "Page"\n        USE "Pricing"\n            heading "Our prices"\n        END USE`,
      reviews: `        H1 "Page"\n        USE "Reviews"\n            heading "Reviews"\n        END USE`,
      gallery: `        H1 "Page"\n        USE "Gallery"\n            heading "Photos"\n        END USE`,
      faq: `        H1 "Page"\n        USE "Faq"\n            heading "Questions"\n        END USE`,
      "contact-form": `        H1 "Page"\n        USE "ContactForm"\n            heading "Enquire"\n        END USE`,
      footer: `        H1 "Page"\n        USE "Footer"\n            brand "Acme"\n            LINK\n                TEXT "Home"\n                URL "index.html"\n            END\n        END USE`,
    };
    for (const [name, body] of Object.entries(uses)) {
      await installComponent(dir, name);
      expect(errorsOf(page(body)), `${name} should compile`).toEqual([]);
      expect(compileInProject(page(body)).html, `${name} should emit HTML`).toBeTruthy();
    }
  });

  it("pricing defaults never invent a price", async () => {
    await installComponent(dir, "pricing");
    const html = compileInProject(page(`        H1 "P"\n        USE "Pricing"\n            heading "Prices"\n        END USE`)).html ?? "";
    expect(html).toContain("Your price");
    expect(html).not.toMatch(/[£$€]\s?\d/);
  });

  it("reports the version change when re-adding", async () => {
    await installComponent(dir, "faq");
    const again = await installComponent(dir, "faq");
    expect(again.previousVersion).toBe("1.0.0");
    expect(again.changed).toBe(false);

    // Simulate an older install record, then re-add.
    const file = join(dir, "kelik.json");
    const record = JSON.parse(readFileSync(file, "utf8")) as { components: Record<string, { version: string }> };
    record.components.faq!.version = "0.9.0";
    writeFileSync(file, JSON.stringify(record), "utf8");
    const updated = await installComponent(dir, "faq");
    expect(updated.previousVersion).toBe("0.9.0");
    expect(updated.version).toBe("1.0.0");
    expect(updated.changed).toBe(true);
  });

  it("unknown component names the available ones", async () => {
    await expect(installComponent(dir, "nope")).rejects.toThrow(/Unknown component "nope"/);
  });

  it("a page COMPONENT overrides the installed one with a warning", async () => {
    await installComponent(dir, "pricing");
    const source = `PAGE "T"\nHEAD\n    TITLE "T"\n    DESCRIPTION "D"\nEND HEAD\nCOMPONENT "Pricing"\n    H2 "Local pricing"\nEND COMPONENT\nBODY\n    MAIN\n        H1 "P"\n        USE "Pricing"\n    END\nEND BODY\nEND PAGE\n`;
    const result = compileInProject(source);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.diagnostics.some((d) => d.code === "KL3070" && d.message.includes("overrides"))).toBe(true);
    expect(result.html).toContain("Local pricing");
  });

  it("a missing installed file is a KL3070 error naming the reinstall", async () => {
    await installComponent(dir, "hero");
    rmSync(join(dir, "components", "hero.kelik"));
    const source = page(`        USE "Hero"\n            heading "Hi"\n        END USE`);
    expect(errorsOf(source).join(" ")).toContain("kelik add hero");
  });
});

describe("index validation + transport rules", () => {
  it("rejects malformed indexes", () => {
    expect(() => validateRegistryIndex(null)).toThrow(RegistryError);
    expect(() => validateRegistryIndex({ registryVersion: 2, components: [] })).toThrow(/registryVersion/);
    expect(() =>
      validateRegistryIndex({
        registryVersion: 1,
        components: [
          { name: "x", component: "X", version: "1.0.0", description: "d", file: "x.kelik" },
          { name: "x", component: "X", version: "1.0.0", description: "d", file: "x.kelik" },
        ],
      }),
    ).toThrow(/duplicate/);
    expect(() =>
      validateRegistryIndex({
        registryVersion: 1,
        components: [{ name: "Bad Name", component: "X", version: "1.0.0", description: "d", file: "x.kelik" }],
      }),
    ).toThrow(/slug/);
    expect(() =>
      validateRegistryIndex({
        registryVersion: 1,
        components: [{ name: "x", component: "X", version: "latest", description: "d", file: "x.kelik" }],
      }),
    ).toThrow(/version/);
  });

  it("refuses plain http registries except localhost", () => {
    expect(() => assertRegistryUrlAllowed("http://example.com/index.json")).toThrow(/https/);
    expect(() => assertRegistryUrlAllowed("ftp://example.com/index.json")).toThrow(RegistryError);
    expect(assertRegistryUrlAllowed("https://example.com/index.json").protocol).toBe("https:");
    expect(assertRegistryUrlAllowed("http://localhost:8080/index.json").hostname).toBe("localhost");
    expect(assertRegistryUrlAllowed("http://127.0.0.1:8080/index.json").hostname).toBe("127.0.0.1");
  });

  it("install refuses an http registry URL before any fetch", async () => {
    let fetched = false;
    const fetchFn: RegistryFetch = async () => {
      fetched = true;
      return { ok: true, status: 200, text: async () => "{}" };
    };
    await expect(
      installComponent(dir, "pricing", { registryUrl: "http://example.com/index.json", fetchFn }),
    ).rejects.toThrow(/https/);
    expect(fetched).toBe(false);
  });
});

describe("remote registries", () => {
  const remoteIndex = {
    registryVersion: 1,
    name: "Test registry",
    components: [
      {
        name: "banner",
        component: "Banner",
        version: "2.1.0",
        description: "A banner.",
        file: "components/banner.kelik",
        props: [{ name: "message", type: "TEXT", default: "Hello" }],
      },
    ],
  };
  const bannerSource = `COMPONENT "Banner"\n    PROP "message" TEXT "Hello"\n    SECTION\n        H2 "{{message}}"\n    END\nEND COMPONENT\n`;

  function stubFetch(files: Record<string, string>): RegistryFetch {
    return async (url) => {
      const body = files[url];
      if (body === undefined) return { ok: false, status: 404, text: async () => "not found" };
      return { ok: true, status: 200, text: async () => body };
    };
  }

  it("installs from an https registry and records the source", async () => {
    const fetchFn = stubFetch({
      "https://example.com/reg/index.json": JSON.stringify(remoteIndex),
      "https://example.com/reg/components/banner.kelik": bannerSource,
    });
    const result = await installComponent(dir, "banner", {
      registryUrl: "https://example.com/reg/index.json",
      fetchFn,
    });
    expect(result).toMatchObject({ version: "2.1.0", source: "https://example.com/reg/index.json" });
    expect(readFileSync(join(dir, "components", "banner.kelik"), "utf8")).toContain('COMPONENT "Banner"');
    expect(errorsOf(page(`        H1 "P"\n        USE "Banner"\n            message "Big news"\n        END USE`))).toEqual([]);
  });

  it("rejects an invalid remote index", async () => {
    const fetchFn = stubFetch({
      "https://example.com/reg/index.json": JSON.stringify({ registryVersion: 99, components: [] }),
    });
    await expect(
      installComponent(dir, "banner", { registryUrl: "https://example.com/reg/index.json", fetchFn }),
    ).rejects.toThrow(/Invalid registry index/);
    expect(existsSync(join(dir, "components", "banner.kelik"))).toBe(false);
  });

  it("rejects a component whose declared name mismatches the index", async () => {
    const fetchFn = stubFetch({
      "https://example.com/reg/index.json": JSON.stringify(remoteIndex),
      "https://example.com/reg/components/banner.kelik": bannerSource.replace('"Banner"', '"Other"'),
    });
    await expect(
      installComponent(dir, "banner", { registryUrl: "https://example.com/reg/index.json", fetchFn }),
    ).rejects.toThrow(/mismatched/);
  });

  it("rejects unparsable component source", async () => {
    const fetchFn = stubFetch({
      "https://example.com/reg/index.json": JSON.stringify(remoteIndex),
      "https://example.com/reg/components/banner.kelik": "this is not kelik at all",
    });
    await expect(
      installComponent(dir, "banner", { registryUrl: "https://example.com/reg/index.json", fetchFn }),
    ).rejects.toThrow(/not valid Kelik component source/);
  });
});
