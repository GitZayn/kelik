/**
 * Simple-start page fill: import-from-URL + describe.
 * Fixture HTML and injected transports only — no network.
 */
import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { compile } from "../src/compiler.js";
import { EditorApi, type ApiRequest } from "../src/editor/api.js";
import { LocalStore } from "../src/editor/store.js";
import { totpCode } from "../src/editor/totp.js";
import { gzipSync } from "node:zlib";
import {
  describeFacts,
  describePage,
  extractPage,
  fetchPublicPage,
  fillPageSource,
  importFromUrl,
  importedPageFill,
  isPrivateOrReservedIp,
  pageHasRealContent,
  validateImportUrl,
} from "../src/studio/url-import.js";

function compileErrors(source: string): string[] {
  return compile(source)
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => `${d.code} ${d.message}`);
}

const FIXTURE = `<!doctype html>
<html lang="en">
<head>
  <title>Bright Wheels Driving School — Luton</title>
  <meta name="description" content="Automatic driving lessons in Luton.">
  <script>alert("nope")</script>
  <style>.x{color:red}</style>
</head>
<body>
  <header>
    <div>Bright Wheels</div>
    <nav>
      <a href="/">Home</a>
      <a href="/lessons">Lessons</a>
      <a href="https://example.org/partner">Partner</a>
    </nav>
  </header>
  <main>
    <h1>Learn to drive in Luton</h1>
    <p>Calm, patient automatic lessons &amp; test preparation.</p>
    <img src="/images/car.jpg" alt="Instructor car outside the test centre">
    <a class="btn primary" href="/book">Book a lesson</a>
    <h2>What we offer</h2>
    <p>Beginner lessons, refresher lessons and mock tests.</p>
    <ul>
      <li>Automatic lessons</li>
      <li>Intensive courses</li>
    </ul>
    <img src="images/pass.png">
    <p>Call <a href="tel:+441582000000">01582 000000</a> to ask a question.</p>
    <a href="javascript:alert(1)">Do not keep</a>
    <form action="/enquire"><input name="name"></form>
  </main>
  <footer>
    <p>© Bright Wheels Driving School</p>
    <a href="/privacy">Privacy</a>
  </footer>
</body>
</html>`;

const PAGE_URL = "https://brightwheels.example.co.uk/";

describe("SSRF guard: validateImportUrl", () => {
  it("accepts public pages and adds https to a bare domain", () => {
    expect(validateImportUrl("brightwheels.example.co.uk/lessons").toString()).toBe(
      "https://brightwheels.example.co.uk/lessons",
    );
    expect(validateImportUrl("http://example.co.uk:80/a").port).toBe("");
    expect(validateImportUrl("https://8.8.8.8/page").hostname).toBe("8.8.8.8");
  });

  it("refuses local, private, metadata and encoded targets", () => {
    for (const bad of [
      "http://localhost/admin",
      "http://app.localhost/",
      "http://127.0.0.1/",
      "http://0x7f000001/",
      "http://2130706433/",
      "http://10.0.0.5/",
      "http://172.16.4.2/",
      "http://192.168.1.1/",
      "http://169.254.169.254/latest/meta-data/",
      "http://[::1]/",
      "http://[::ffff:127.0.0.1]/",
      "http://[fd00::1]/",
      "http://metadata.google.internal/",
      "http://printer.local/",
      "http://intranet/",
      "https://user:pass@example.co.uk/",
      "https://example.co.uk:8443/",
      "ftp://example.co.uk/file",
      "file:///etc/passwd",
    ]) {
      expect(() => validateImportUrl(bad), bad).toThrow(/cannot be imported|Only public|username|non-standard/);
    }
  });

  it("classifies reserved IPs, including embedded IPv4 forms", () => {
    for (const ip of ["100.64.1.1", "198.18.0.1", "224.0.0.1", "fe80::1", "64:ff9b::a00:1", "2002:7f00:1::"])
      expect(isPrivateOrReservedIp(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "93.184.216.34", "2606:4700:4700::1111"])
      expect(isPrivateOrReservedIp(ip), ip).toBe(false);
  });
});

describe("SSRF guard: fetchPublicPage with fixture transport", () => {
  const htmlResponse = (html = FIXTURE, init: ResponseInit = {}) =>
    new Response(html, { status: 200, headers: { "content-type": "text/html; charset=utf-8" }, ...init });

  it("fetches and follows a relative redirect", async () => {
    let calls = 0;
    const fetchFn = (async (input: string) => {
      calls += 1;
      if (calls === 1)
        return new Response(null, { status: 301, headers: { location: "/home" } });
      expect(input).toBe("https://brightwheels.example.co.uk/home");
      return htmlResponse();
    }) as typeof fetch;
    const page = await fetchPublicPage(PAGE_URL, { fetchFn });
    expect(page.url).toBe("https://brightwheels.example.co.uk/home");
    expect(page.html).toContain("Bright Wheels");
    expect(page.redirects).toBe(1);
  });

  it("refuses a redirect into a private network", async () => {
    const fetchFn = (async () =>
      new Response(null, {
        status: 302,
        headers: { location: "http://169.254.169.254/latest/meta-data/" },
      })) as typeof fetch;
    await expect(fetchPublicPage(PAGE_URL, { fetchFn })).rejects.toThrow(/private network/);
  });

  it("refuses when DNS resolves to a private address, without fetching", async () => {
    let fetched = false;
    const fetchFn = (async () => {
      fetched = true;
      return htmlResponse();
    }) as typeof fetch;
    await expect(
      fetchPublicPage(PAGE_URL, { fetchFn, resolveHost: async () => ["93.184.216.34", "10.0.0.9"] }),
    ).rejects.toThrow(/private network/);
    expect(fetched).toBe(false);
  });

  it("caps redirects, size, time and non-HTML responses", async () => {
    const loop = (async () =>
      new Response(null, { status: 302, headers: { location: "/again" } })) as typeof fetch;
    await expect(fetchPublicPage(PAGE_URL, { fetchFn: loop, maxRedirects: 3 })).rejects.toThrow(
      /redirected too many times/,
    );

    const big = (async () => htmlResponse("x".repeat(5000))) as typeof fetch;
    await expect(fetchPublicPage(PAGE_URL, { fetchFn: big, maxBytes: 1000 })).rejects.toThrow(/too large/);

    const slow = ((_input: string, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      })) as typeof fetch;
    await expect(fetchPublicPage(PAGE_URL, { fetchFn: slow, timeoutMs: 30 })).rejects.toThrow(/too long/);

    const pdf = (async () =>
      new Response("%PDF-1.4", { status: 200, headers: { "content-type": "application/pdf" } })) as typeof fetch;
    await expect(fetchPublicPage(PAGE_URL, { fetchFn: pdf })).rejects.toThrow(/not a web page/);

    const gzipped = (async () =>
      new Response(gzipSync(FIXTURE), {
        status: 200,
        headers: { "content-type": "text/html", "content-encoding": "gzip" },
      })) as typeof fetch;
    expect((await fetchPublicPage(PAGE_URL, { fetchFn: gzipped })).html).toContain("Bright Wheels");

    const missing = (async () => new Response("no", { status: 404 })) as typeof fetch;
    await expect(fetchPublicPage(PAGE_URL, { fetchFn: missing })).rejects.toThrow(/error \(404\)/);
  });
});

describe("extraction from fixture HTML", () => {
  const extracted = extractPage(FIXTURE, PAGE_URL);

  it("extracts title, description, nav, footer, headings, paragraphs, links, images", () => {
    expect(extracted.title).toBe("Bright Wheels Driving School — Luton");
    expect(extracted.description).toBe("Automatic driving lessons in Luton.");
    expect(extracted.headerText).toContain("Bright Wheels");
    expect(extracted.navLinks).toEqual([
      { text: "Home", url: "https://brightwheels.example.co.uk/" },
      { text: "Lessons", url: "https://brightwheels.example.co.uk/lessons" },
      { text: "Partner", url: "https://example.org/partner" },
    ]);
    expect(extracted.footerText).toContain("© Bright Wheels Driving School");
    expect(extracted.footerLinks).toEqual([
      { text: "Privacy", url: "https://brightwheels.example.co.uk/privacy" },
    ]);
    expect(extracted.headings).toEqual([
      { level: 1, text: "Learn to drive in Luton" },
      { level: 2, text: "What we offer" },
    ]);
    expect(extracted.paragraphs).toContain("Calm, patient automatic lessons & test preparation.");
    expect(extracted.images).toEqual([
      {
        src: "https://brightwheels.example.co.uk/images/car.jpg",
        alt: "Instructor car outside the test centre",
      },
      { src: "https://brightwheels.example.co.uk/images/pass.png", alt: "" },
    ]);
    expect(extracted.links).toContainEqual({
      text: "Book a lesson",
      url: "https://brightwheels.example.co.uk/book",
    });
    // Scripts, forms and javascript: links never ride in.
    expect(JSON.stringify(extracted.blocks)).not.toContain("alert");
    expect(JSON.stringify(extracted.blocks)).not.toContain("Do not keep");
    expect(extracted.warnings.join(" ")).toMatch(/form/);
    expect(extracted.warnings.join(" ")).toMatch(/alt text/);
  });
});

describe("imported page source", () => {
  const extracted = extractPage(FIXTURE, PAGE_URL);
  const fill = importedPageFill(extracted);
  const filled = fillPageSource(null, fill);

  it("generates header/hero/text/image/button/footer sections that compile", () => {
    expect(fill.sections.map((s) => s.kind)).toEqual(["hero", "text"]);
    expect(filled.chrome).toBe("imported");
    expect(filled.source).toContain("HEADER");
    expect(filled.source).toContain('TEXT "Bright Wheels"');
    expect(filled.source).toContain('H1 "Learn to drive in Luton"');
    expect(filled.source).toContain('SOURCE "https://brightwheels.example.co.uk/images/car.jpg"');
    expect(filled.source).toContain('ALT "Instructor car outside the test centre"');
    expect(filled.source).toContain('TEXT "Book a lesson"');
    expect(filled.source).toContain('H2 "What we offer"');
    expect(filled.source).toContain('ITEM "Automatic lessons"');
    expect(filled.source).toContain("FOOTER");
    expect(filled.source).toContain('P "© Bright Wheels Driving School"');
    expect(compileErrors(filled.source)).toEqual([]);
  });

  it("invents nothing: no prices, reviews or claims beyond the fixture", () => {
    expect(filled.source).not.toMatch(/£|\$\d|review|rated|stars|guarantee/i);
    expect(fill.warnings.join(" ")).toMatch(/still load from the old site/);
    expect(fill.warnings.join(" ")).toMatch(/still point at the old site/);
  });

  it("keeps the page's own header/footer and shop, filling only content", () => {
    const existing = `PAGE "Home"
HEAD
    TITLE "Home"
END HEAD
BODY
    HEADER
        TEXT "My Own Brand"
    END HEADER
    MAIN
        SECTION
            H1 "Old heading"
            P "Old text that will be replaced."
        END SECTION
    END MAIN
    SHOP "main"
        STORENAME "My Shop"
        COD TRUE
        PRODUCT "mug"
            NAME "Mug"
            PRICE "12.50"
        END PRODUCT
    END SHOP
    FOOTER
        P "My own footer"
    END FOOTER
END BODY
END PAGE
`;
    expect(pageHasRealContent(existing)).toBe(true);
    const next = fillPageSource(existing, fill);
    expect(next.chrome).toBe("kept-existing");
    expect(next.source).toContain('TEXT "My Own Brand"');
    expect(next.source).toContain('P "My own footer"');
    expect(next.source).toContain('STORENAME "My Shop"');
    expect(next.source).toContain('H1 "Learn to drive in Luton"');
    expect(next.source).not.toContain("Old text that will be replaced.");
    expect(next.source.match(/^\s*HEADER$/gm)).toHaveLength(1);
    expect(next.source.match(/^\s*FOOTER$/gm)).toHaveLength(1);
    expect(next.warnings.join(" ")).toMatch(/already had its own header\/footer/);
    expect(compileErrors(next.source)).toEqual([]);
  });

  it("shared-layout chrome is never duplicated", () => {
    const next = fillPageSource(null, fill, { sharedHeader: true, sharedFooter: true });
    expect(next.chrome).toBe("shared-layout");
    expect(next.source).not.toMatch(/^\s*HEADER$/m);
    expect(next.source).not.toMatch(/^\s*FOOTER$/m);
    expect(next.source).toContain('H1 "Learn to drive in Luton"');
    expect(compileErrors(next.source)).toEqual([]);
  });

  it("blank starter pages are not real content (no risk gate)", () => {
    const blank = `PAGE "Home"
  HEAD
    TITLE "Home"
  END HEAD
  BODY
    SECTION
      H1 "Home"
      P "Start writing here, or add a section from the palette."
    END SECTION
  END BODY
END PAGE
`;
    expect(pageHasRealContent(blank)).toBe(false);
  });

  it("importFromUrl end to end with fixture transport", async () => {
    const fetchFn = (async () =>
      new Response(FIXTURE, {
        status: 200,
        headers: { "content-type": "text/html" },
      })) as typeof fetch;
    const result = await importFromUrl("brightwheels.example.co.uk", { fetchFn });
    expect(result.extracted?.title).toContain("Bright Wheels");
    expect(result.sectionKinds).toContain("hero");
    expect(compileErrors(result.source)).toEqual([]);
  });
});

describe("describe: one sentence → sections from the owner's words", () => {
  const sentence =
    "Bright Wheels is a driving school in Luton offering automatic lessons, intensive courses and mock tests. Call 01582 000000 to book.";

  it("extracts stated facts only", () => {
    const facts = describeFacts(sentence);
    expect(facts.name).toBe("Bright Wheels");
    expect(facts.trade).toBe("driving school");
    expect(facts.location).toBe("Luton");
    expect(facts.services).toEqual(["automatic lessons", "intensive courses", "mock tests"]);
    expect(facts.phone).toBe("01582 000000");
    expect(facts.email).toBe("");
  });

  it("builds hero/services/about/contact that compile, inventing nothing", () => {
    const result = describePage(sentence);
    expect(result.sectionKinds).toEqual(["hero", "services", "about", "contact"]);
    expect(result.source).toContain('H1 "Bright Wheels"');
    expect(result.source).toContain('ITEM "Automatic lessons"');
    expect(result.source).toContain('URL "tel:01582000000"');
    expect(result.source).not.toMatch(/£|\$\d|review|rated|stars|guarantee|opening hours/i);
    expect(compileErrors(result.source)).toEqual([]);
  });

  it("omits unstated pieces with warnings instead of inventing them", () => {
    const result = describePage("We clean houses and offices.");
    expect(result.sectionKinds).toContain("hero");
    expect(result.sectionKinds).not.toContain("contact");
    expect(result.warnings.join(" ")).toMatch(/No phone, email or place/);
    expect(result.source).not.toMatch(/£|review/i);
    expect(compileErrors(result.source)).toEqual([]);
    expect(() => describePage("Hi")).toThrow(/one sentence/);
    // A year is not a phone number.
    expect(describeFacts("Established in 2015, we repair boilers in Leeds.").phone).toBe("");
  });
});

/* ------------------------------------------------------------------ */
/* Editor API builder ops                                              */
/* ------------------------------------------------------------------ */

function makeProject(pageSource: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), "kelik-url-import-"));
  mkdirSync(path.join(dir, "src"), { recursive: true });
  writeFileSync(
    path.join(dir, "kelik.json"),
    JSON.stringify(
      {
        name: "import-test",
        entry: "src/index.kelik",
        outDir: "dist",
        target: "html",
        admin: true,
        pages: [{ file: "src/index.kelik", path: "index.html", label: "Home" }],
      },
      null,
      2,
    ),
  );
  writeFileSync(path.join(dir, "src", "index.kelik"), pageSource);
  return dir;
}

function req(method: string, pathName: string, body?: unknown, extra?: Partial<ApiRequest>): ApiRequest {
  return { method, path: pathName, headers: {}, body, secure: false, host: "localhost:4317", ...extra };
}

async function authedApi(dir: string, fetchFn?: typeof fetch) {
  const store = new LocalStore(dir);
  const api = new EditorApi({
    mode: "site",
    siteId: "import-test",
    storeFor: (id) => (id === "import-test" ? store : null),
    listSites: () => [{ id: "import-test", name: "Import Test" }],
    authStore: store,
    ...(fetchFn ? { fetchFn } : {}),
  });
  const setup = await api.handle(
    req("POST", "/api/auth/setup", {
      username: "owner",
      password: "velvet compass harvest 42",
      database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true },
    }),
  );
  const secret = (setup.json as { totpSecret: string }).totpSecret;
  const confirm = await api.handle(req("POST", "/api/auth/setup/confirm", { code: totpCode(secret) }));
  const cookie = (confirm.headers?.["set-cookie"] as string).split(";")[0] as string;
  const csrf = (confirm.json as { csrf: string }).csrf;
  return (body: unknown) =>
    api.handle(
      req("POST", "/api/site/import-test/builder/op", body, {
        headers: { cookie, "x-kelik-csrf": csrf, origin: "http://localhost:4317" },
      }),
    );
}

const BLANK = `PAGE "Home"
  HEAD
    TITLE "Home"
  END HEAD
  BODY
    SECTION
      H1 "Home"
      P "Start writing here, or add a section from the palette."
    END SECTION
  END BODY
END PAGE
`;

describe("editor API builder ops import-url / describe-page", () => {
  it("describe-page fills a blank page and returns blocks/source/fill", async () => {
    const dir = makeProject(BLANK);
    const op = await authedApi(dir);
    const res = await op({
      file: "src/index.kelik",
      op: "describe-page",
      description:
        "Bright Wheels is a driving school in Luton offering automatic lessons and mock tests. Call 01582 000000.",
    });
    expect(res.status).toBe(200);
    const json = res.json as {
      ok: boolean;
      blocks: { label: string }[];
      nextSource: string;
      fill: { kind: string; sections: string[]; warnings: string[] };
    };
    expect(json.ok).toBe(true);
    expect(json.fill.kind).toBe("describe-page");
    expect(json.fill.sections).toEqual(["hero", "services", "about", "contact"]);
    expect(json.blocks.map((b) => b.label)).toContain("Bright Wheels");
    expect(json.nextSource).toContain('ITEM "Automatic lessons"');
    expect(readFileSync(path.join(dir, "src", "index.kelik"), "utf8")).toContain("Bright Wheels");
  });

  it("import-url risk-gates a page with content, then applies on confirm", async () => {
    const content = BLANK.replace(
      'H1 "Home"\n      P "Start writing here, or add a section from the palette."',
      'H1 "Existing heading"\n      P "Existing words the owner wrote."',
    );
    const dir = makeProject(content);
    const fetchFn = (async () =>
      new Response(FIXTURE, { status: 200, headers: { "content-type": "text/html" } })) as typeof fetch;
    const op = await authedApi(dir, fetchFn);

    const preview = await op({ file: "src/index.kelik", op: "import-url", url: PAGE_URL });
    expect(preview.status).toBe(200);
    const previewJson = preview.json as {
      ok: boolean;
      code: string;
      message: string;
      fill: { previewSource: string; extracted: { title: string } };
    };
    expect(previewJson.ok).toBe(false);
    expect(previewJson.code).toBe("KE-RISK");
    expect(previewJson.message).toMatch(/Risk warning/);
    expect(previewJson.fill.previewSource).toContain("Learn to drive in Luton");
    expect(previewJson.fill.extracted.title).toContain("Bright Wheels");
    // Nothing written yet.
    expect(readFileSync(path.join(dir, "src", "index.kelik"), "utf8")).toContain("Existing words");

    const applied = await op({
      file: "src/index.kelik",
      op: "import-url",
      url: PAGE_URL,
      riskConfirmed: true,
    });
    expect(applied.status).toBe(200);
    const appliedJson = applied.json as {
      ok: boolean;
      blocks: { label: string }[];
      nextSource: string;
      fill: { kind: string; chrome: string; summary: { images: number } };
    };
    expect(appliedJson.ok).toBe(true);
    expect(appliedJson.fill.kind).toBe("import-url");
    expect(appliedJson.fill.summary.images).toBe(2);
    expect(appliedJson.blocks.map((b) => b.label)).toContain("Learn to drive in Luton");
    expect(appliedJson.nextSource).not.toContain("Existing words");
    expect(readFileSync(path.join(dir, "src", "index.kelik"), "utf8")).toContain(
      "Learn to drive in Luton",
    );
  });

  it("import-url refuses private addresses with KE-IMPORT", async () => {
    const dir = makeProject(BLANK);
    const op = await authedApi(dir);
    const res = await op({ file: "src/index.kelik", op: "import-url", url: "http://127.0.0.1/admin" });
    expect(res.status).toBe(400);
    expect((res.json as { code: string }).code).toBe("KE-IMPORT");
  });
});
