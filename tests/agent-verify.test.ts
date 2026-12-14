/**
 * Agent verification layer tests: self-debug loop, regression guard,
 * requirement checklists/evidence, and the security / performance /
 * code-review / visual / dependency audits.
 */

import { describe, expect, it } from "vitest";

import {
  codeReview,
  dependencyAudit,
  performanceAudit,
  regressionBaseline,
  regressionGuard,
  requirementChecklist,
  securityAudit,
  selfDebug,
  verifyRequirement,
  visualTestPlan,
  type AgentFiles,
  type Finding,
} from "../src/agent/verify.js";

const GOOD_KELIK = [
  'PAGE "Home"',
  "HEAD",
  '    TITLE "Home"',
  "END HEAD",
  "BODY",
  '    H1 "Hello"',
  '    P "Welcome to the site."',
  "END BODY",
  "END PAGE",
  "",
].join("\n");

const BROKEN_KELIK = GOOD_KELIK.replace('TITLE "Home"', 'TITLE "Home"\n    TARGET "htmll"');

const CONTACT_KELIK = [
  'PAGE "Contact"',
  "HEAD",
  '    TITLE "Contact Us"',
  "END HEAD",
  "BODY",
  '    H1 "Contact Us"',
  '    P "Email hello@acme.example or call 07123 456789."',
  '    FORM "Contact Form"',
  "        INPUT",
  '            TYPE "EMAIL"',
  '            NAME "Email"',
  "            REQUIRED TRUE",
  "        END",
  "        BUTTON",
  '            TEXT "Submit"',
  '            ACTION "SUBMIT_FORM"',
  "        END",
  "    END",
  "END BODY",
  "END PAGE",
  "",
].join("\n");

const codes = (findings: Finding[]): string[] => findings.map((f) => f.code);

describe("selfDebug", () => {
  it("reproduces, groups root causes, repairs and verifies a fixable project", () => {
    const files: AgentFiles = { "index.kelik": BROKEN_KELIK, "index.css": "body { margin: 0; }\n" };
    const result = selfDebug(files);

    expect(result.reproduced).toBe(true);
    const cause = result.rootCauses.find((r) => r.code === "KL3024");
    expect(cause).toBeDefined();
    expect(cause?.fixable).toBe(true);
    expect(cause?.count).toBeGreaterThanOrEqual(1);
    // Same-stem related file is pulled into the root cause.
    expect(cause?.files).toContain("index.kelik");
    expect(cause?.files).toContain("index.css");

    expect(result.fixesApplied).toBeGreaterThanOrEqual(1);
    expect(result.changedFiles).toContain("index.kelik");
    expect(result.files["index.kelik"]).toContain('TARGET "html"');
    expect(result.remaining.some((f) => f.severity === "error")).toBe(false);
    expect(result.verified).toBe(true);

    expect(result.steps).toHaveLength(5);
    expect(result.steps[0]).toMatch(/Reproduce/);
    expect(result.steps[1]).toMatch(/Root cause/);
    expect(result.steps[2]).toMatch(/Fix/);
    expect(result.steps[3]).toMatch(/Test/);
    expect(result.steps[4]).toMatch(/Regression/);

    // Input is never mutated.
    expect(files["index.kelik"]).toContain('TARGET "htmll"');
  });

  it("reports unfixable errors honestly instead of guessing", () => {
    const files: AgentFiles = {
      "index.kelik": GOOD_KELIK.replace('H1 "Hello"', 'H1 "Hello"\n    INCLUDE "partials/missing.kelik"'),
    };
    const result = selfDebug(files);
    expect(result.reproduced).toBe(true);
    expect(result.verified).toBe(false);
    expect(result.remaining.some((f) => f.severity === "error" && f.code === "KL3038")).toBe(true);
    expect(result.rootCauses.some((r) => r.code === "KL3038" && !r.fixable)).toBe(true);
  });

  it("does not claim reproduction on a clean project", () => {
    const result = selfDebug({ "index.kelik": GOOD_KELIK });
    expect(result.reproduced).toBe(false);
    expect(result.fixesApplied).toBe(0);
    expect(result.verified).toBe(true);
    expect(result.remaining.some((f) => f.severity === "error")).toBe(false);
  });
});

describe("regression baseline + guard", () => {
  it("snapshots hashes and page health", () => {
    const baseline = regressionBaseline({ "index.kelik": GOOD_KELIK, "notes.txt": "hi" });
    expect(baseline.ok).toBe(true);
    expect(baseline.errors).toBe(0);
    expect(baseline.pages).toEqual([{ file: "index.kelik", ok: true, errorCodes: [] }]);
    expect(baseline.hashes["index.kelik"]).toMatch(/^[0-9a-f]{16}$/);
    expect(baseline.hashes["notes.txt"]).toBeDefined();
  });

  it("accepts an identical candidate with an empty rollback", () => {
    const files = { "index.kelik": GOOD_KELIK };
    const guard = regressionGuard(regressionBaseline(files), { ...files });
    expect(guard.verdict).toBe("accept");
    expect(guard.ok).toBe(true);
    expect(guard.regressions).toEqual([]);
    expect(guard.rollback).toEqual([]);
  });

  it("rejects breaking a previously-ok page and names the rollback files", () => {
    const baseline = regressionBaseline({ "index.kelik": GOOD_KELIK });
    const guard = regressionGuard(baseline, { "index.kelik": BROKEN_KELIK });
    expect(guard.verdict).toBe("reject");
    expect(guard.ok).toBe(false);
    expect(codes(guard.regressions)).toContain("KREG001");
    expect(guard.regressions[0]?.message).toContain("KL3024");
    expect(guard.rollback).toEqual(["index.kelik"]);
  });

  it("accepts a fix and reports the improvement", () => {
    const baseline = regressionBaseline({ "index.kelik": BROKEN_KELIK });
    expect(baseline.ok).toBe(false);
    const guard = regressionGuard(baseline, { "index.kelik": GOOD_KELIK });
    expect(guard.verdict).toBe("accept");
    expect(guard.improvements.join(" ")).toMatch(/Errors reduced|now builds clean/);
  });

  it("rejects removing a previously-ok page in a multi-page project", () => {
    const config = JSON.stringify({
      pages: [
        { file: "index.kelik", path: "index.html", label: "Home" },
        { file: "contact.kelik", path: "contact.html", label: "Contact" },
      ],
    });
    const baseline = regressionBaseline({ "kelik.json": config, "index.kelik": GOOD_KELIK, "contact.kelik": CONTACT_KELIK });
    expect(baseline.pages.map((p) => p.file).sort()).toEqual(["contact.kelik", "index.kelik"]);
    const guard = regressionGuard(baseline, { "kelik.json": config, "index.kelik": GOOD_KELIK });
    expect(guard.verdict).toBe("reject");
    expect(codes(guard.regressions)).toContain("KREG002");
    expect(guard.rollback).toContain("contact.kelik");
  });
});

describe("requirementChecklist", () => {
  it("detects domains by keyword", () => {
    const cases: [string, string][] = [
      ["Add a booking system with appointments", "booking-form"],
      ["Build an online shop with a cart", "shop-cart"],
      ["Users must login with a password", "auth-hashing"],
      ["Add a contact form", "contact-form"],
      ["Add site search with filters", "search-input"],
      ["Newsletter subscribe box", "newsletter-email"],
      ["Take card payment via Stripe", "payment-provider"],
      ["Add a blog with articles", "blog-listing"],
      ["Admin dashboard to manage everything", "admin-area"],
    ];
    for (const [requirement, expectedId] of cases) {
      const ids = requirementChecklist(requirement).map((c) => c.id);
      expect(ids, requirement).toContain(expectedId);
    }
  });

  it("adds checks for explicitly named fields", () => {
    const ids = requirementChecklist("A form collecting name, phone and message").map((c) => c.id);
    expect(ids).toContain("field-name");
    expect(ids).toContain("field-phone");
    expect(ids).toContain("field-message");
  });

  it("every check has id, label and kind, with unique ids", () => {
    const checks = requirementChecklist("Booking form with admin dashboard and email confirmation");
    expect(new Set(checks.map((c) => c.id)).size).toBe(checks.length);
    for (const check of checks) {
      expect(check.id).not.toBe("");
      expect(check.label).not.toBe("");
      expect(check.kind).not.toBe("");
    }
  });

  it("falls back to content checks for unrecognised requirements", () => {
    const checks = requirementChecklist("A hero section with a bold headline and testimonial carousel");
    expect(checks.map((c) => c.id)).toContain("requirement-content");
  });
});

describe("verifyRequirement", () => {
  const bookingProject: AgentFiles = {
    "book.html": [
      "<!doctype html><html><head><title>Book</title></head><body>",
      '<form action="book.php" method="post">',
      '<input type="text" name="name" required>',
      '<input type="email" name="email" required>',
      '<input type="date" name="date" required>',
      '<input type="time" name="time" required>',
      '<button type="submit">Book</button></form>',
      "</body></html>",
    ].join("\n"),
    "book.php": [
      "<?php",
      "if (!filter_var($_POST['email'], FILTER_VALIDATE_EMAIL)) { exit; }",
      "$stmt = $pdo->prepare('INSERT INTO bookings (name, date) VALUES (?, ?)'); // UNIQUE slot",
      "if ($alreadyBooked) { echo 'already booked'; exit; }",
      "mail($email, 'Booking confirmed', 'Thanks');",
    ].join("\n"),
    "admin.php": "<?php session_start(); if (!$_SESSION['admin']) { header('Location: login.php'); } // Admin bookings list, edit/delete\n$rows = $pdo->query('SELECT * FROM bookings');",
  };

  it("passes a fully-evidenced booking requirement", () => {
    const result = verifyRequirement("Booking system with date and time, email confirmation and admin view", bookingProject);
    const byId = new Map(result.checks.map((c) => [c.id, c]));
    expect(byId.get("booking-form")?.status).toBe("pass");
    expect(byId.get("booking-handler")?.status).toBe("pass");
    expect(byId.get("booking-confirmation")?.status).toBe("pass");
    expect(byId.get("booking-duplicate")?.status).toBe("pass");
    expect(byId.get("booking-admin")?.status).toBe("pass");
    for (const check of result.checks) {
      if (check.status === "pass") expect(check.evidence.length, check.id).toBeGreaterThan(0);
    }
    expect(result.checks.filter((c) => c.status !== "pass")).toEqual([]);
    expect(result.complete).toBe(true);
    expect(result.score).toBe(1);
  });

  it("is honest: static absence fails, runtime behaviour without surface is unknown", () => {
    const result = verifyRequirement("Booking system with email confirmation", { "index.kelik": GOOD_KELIK });
    const byId = new Map(result.checks.map((c) => [c.id, c]));
    expect(byId.get("booking-form")?.status).toBe("fail");
    expect(byId.get("booking-date")?.status).toBe("fail");
    expect(byId.get("booking-handler")?.status).toBe("unknown");
    expect(result.complete).toBe(false);
    expect(result.score).toBeLessThan(1);
  });

  it("fails handler checks when a form exists but delivers nowhere", () => {
    const result = verifyRequirement("Contact form with email and phone details", { "index.kelik": CONTACT_KELIK });
    const byId = new Map(result.checks.map((c) => [c.id, c]));
    expect(byId.get("contact-form")?.status).toBe("pass");
    expect(byId.get("contact-validation")?.status).toBe("pass");
    expect(byId.get("contact-handler")?.status).toBe("fail");
    expect(result.complete).toBe(false);
  });

  it("fails the no-card-storage check when raw card fields exist, even with Stripe", () => {
    const files: AgentFiles = {
      "pay.html": '<form><input name="card_number"><input name="cvv"></form><script src="https://js.stripe.com/v3"></script>',
    };
    const result = verifyRequirement("Take card payment", files);
    const check = result.checks.find((c) => c.id === "payment-no-card-storage");
    expect(check?.status).toBe("fail");
    expect(result.complete).toBe(false);
  });

  it("complete is true only when every check passes", () => {
    const files: AgentFiles = {
      "index.html": '<form action="send.php"><input type="email" name="email" required><button>Subscribe</button></form>',
      "send.php": "<?php // UNIQUE email, already subscribed check\nmail($e, 'Welcome', 'unsubscribe link'); $db->query('INSERT INTO subscribers (email) VALUES (?)');",
    };
    const result = verifyRequirement("Newsletter subscribe with duplicate protection", files);
    expect(result.checks.every((c) => c.status === "pass")).toBe(true);
    expect(result.complete).toBe(true);
    expect(result.score).toBe(1);
  });
});

describe("securityAudit", () => {
  it("flags hardcoded secrets but not placeholders or env lookups", () => {
    const findings = securityAudit({
      "app.js": [
        'const apiKey = "a1b2c3d4e5f6g7h8i9j0";',
        'const exampleKey = "your-api-key-here";',
        'const testSecret = "test-secret-value";',
        "const fromEnv = process.env.API_KEY;",
      ].join("\n"),
    });
    const secrets = findings.filter((f) => f.code === "KSEC001");
    expect(secrets).toHaveLength(1);
    expect(secrets[0]?.severity).toBe("error");
    expect(secrets[0]?.line).toBe(1);
  });

  it("flags eval, dynamic innerHTML and document.write", () => {
    const findings = securityAudit({
      "app.js": "eval(userInput);\nel.innerHTML = '<b>' + name + '</b>';\ndocument.write(html);\nother.innerHTML = '<b>static</b>';",
    });
    expect(codes(findings)).toContain("KSEC002");
    const injections = findings.filter((f) => f.code === "KSEC003");
    expect(injections.some((f) => f.severity === "warning")).toBe(true);
    expect(injections.some((f) => f.severity === "info")).toBe(true);
  });

  it("flags SQL concatenation and unescaped echo in PHP, not escaped output", () => {
    const findings = securityAudit({
      "search.php": [
        "<?php",
        "$q = \"SELECT * FROM users WHERE id = \" . $_GET['id'];",
        "echo $_GET['q'];",
        "echo htmlspecialchars($_GET['safe'], ENT_QUOTES, 'UTF-8');",
        "$stmt = $pdo->prepare('SELECT * FROM users WHERE id = ?');",
      ].join("\n"),
    });
    expect(codes(findings)).toContain("KSEC004");
    const echoes = findings.filter((f) => f.code === "KSEC005");
    expect(echoes).toHaveLength(1);
    expect(echoes[0]?.line).toBe(3);
  });

  it("flags forms without validation, http resources and javascript: URLs", () => {
    const findings = securityAudit({
      "index.html": [
        '<form action="/send"><input type="text" name="msg"><button>Send</button></form>',
        '<img src="http://cdn.example.org/pic.png">',
        '<img src="http://localhost:3000/dev.png">',
        '<a href="javascript:alert(1)">click</a>',
        '<a href="https://example.org" target="_blank">ext</a>',
      ].join("\n"),
    });
    expect(codes(findings)).toContain("KSEC006");
    expect(findings.filter((f) => f.code === "KSEC007")).toHaveLength(1);
    expect(codes(findings)).toContain("KSEC008");
    expect(codes(findings)).toContain("KSEC010");
  });

  it("flags password handling without hashing, and clears it when hashing exists", () => {
    const login = { "login.html": '<form><input type="email" required><input type="password" required></form>' };
    expect(codes(securityAudit(login))).toContain("KSEC009");
    const withHashing = { ...login, "auth.php": "<?php $hash = password_hash($pw, PASSWORD_DEFAULT);" };
    expect(codes(securityAudit(withHashing))).not.toContain("KSEC009");
  });

  it("is quiet on a clean kelik contact page with required fields", () => {
    const findings = securityAudit({ "index.kelik": CONTACT_KELIK });
    expect(codes(findings)).not.toContain("KSEC006");
    expect(findings.filter((f) => f.severity === "error")).toEqual([]);
  });
});

describe("performanceAudit", () => {
  it("flags large files, huge CSS and inline base64 images", () => {
    const findings = performanceAudit({
      "big.js": "x".repeat(120_000),
      "style.css": ".a{color:red}".repeat(5_000),
      "index.html": `<img src="data:image/png;base64,${"A".repeat(6_000)}" alt="x" loading="lazy">`,
    });
    expect(codes(findings)).toContain("KPERF001");
    expect(codes(findings)).toContain("KPERF005");
    expect(codes(findings)).toContain("KPERF002");
  });

  it("flags render-blocking scripts, non-lazy images and duplicate includes", () => {
    const findings = performanceAudit({
      "index.html": [
        "<head>",
        '<script src="app.js"></script>',
        '<script src="deferred.js" defer></script>',
        '<link rel="stylesheet" href="style.css">',
        '<link rel="stylesheet" href="style.css">',
        "</head><body>",
        '<img src="hero.jpg" alt="hero" fetchpriority="high">',
        '<img src="a.jpg" alt="a">',
        '<img src="b.jpg" alt="b" loading="lazy">',
        "</body>",
      ].join("\n"),
    });
    expect(findings.filter((f) => f.code === "KPERF003")).toHaveLength(1);
    expect(findings.filter((f) => f.code === "KPERF004")).toHaveLength(1);
    expect(codes(findings)).toContain("KPERF006");
  });

  it("is quiet on a small, well-built page", () => {
    const findings = performanceAudit({
      "index.html": '<head><script src="app.js" defer></script></head><body><img src="a.jpg" alt="a" loading="lazy"></body>',
    });
    expect(findings).toEqual([]);
  });
});

describe("codeReview", () => {
  it("flags duplication, markers, console.log, dead links, naming and lorem ipsum", () => {
    const repeated = 'const greeting = "Hello and welcome to our wonderful website today";';
    const findings = codeReview({
      "index.html": [
        '<a href="missing-page.html">Missing</a>',
        '<a href="contact.html">Contact</a>',
        "<p>Lorem ipsum dolor sit amet</p>",
      ].join("\n"),
      "contact.kelik": CONTACT_KELIK,
      "my-page.js": [repeated, "// TODO: refactor this", "console.log(greeting);"].join("\n"),
      "other_page.js": [repeated, "// FIXME: broken edge case"].join("\n"),
      "third.js": repeated,
    });
    expect(codes(findings)).toContain("KREV001");
    expect(findings.filter((f) => f.code === "KREV002")).toHaveLength(2);
    expect(codes(findings)).toContain("KREV003");
    const dead = findings.filter((f) => f.code === "KREV004");
    expect(dead).toHaveLength(1);
    expect(dead[0]?.message).toContain("missing-page.html");
    expect(codes(findings)).toContain("KREV005");
    expect(codes(findings)).toContain("KREV006");
  });

  it("does not flag external, anchor or mailto links as dead", () => {
    const findings = codeReview({
      "index.html": '<a href="https://example.org/x.html">x</a><a href="#top">top</a><a href="mailto:a@b.example">mail</a>',
    });
    expect(codes(findings)).not.toContain("KREV004");
  });
});

describe("visualTestPlan", () => {
  it("flags viewport, h1, alt, tap-target, overflow and contrast problems", () => {
    const plan = visualTestPlan({
      "index.html": [
        "<html><head><title>x</title></head><body>",
        "<h1>One</h1><h1>Two</h1>",
        '<img src="a.jpg">',
        '<button style="width:30px;height:30px">Go</button>',
        '<div style="width:900px">wide</div>',
        '<p style="color:#aaaaaa;background-color:#ffffff">faint</p>',
        "</body></html>",
      ].join("\n"),
    });
    expect(plan.viewports).toEqual([390, 768, 1300]);
    expect(plan.ok).toBe(false);
    const found = codes(plan.pages[0]?.checks ?? []);
    for (const code of ["KVIS001", "KVIS002", "KVIS003", "KVIS004", "KVIS005", "KVIS006"]) {
      expect(found, code).toContain(code);
    }
  });

  it("passes a clean responsive page", () => {
    const plan = visualTestPlan({
      "index.html":
        '<html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head>' +
        '<body><h1>Hello</h1><img src="a.jpg" alt="A"><p style="color:#111111;background-color:#ffffff">ok</p></body></html>',
    });
    expect(plan.ok).toBe(true);
    expect(plan.pages[0]?.checks).toEqual([]);
  });

  it("checks compiled kelik pages", () => {
    const plan = visualTestPlan({ "index.kelik": GOOD_KELIK });
    expect(plan.pages.map((p) => p.file)).toEqual(["index.kelik"]);
    const found = codes(plan.pages[0]?.checks ?? []);
    expect(found).not.toContain("KVIS001");
    expect(found).not.toContain("KVIS002");
  });

  it("reports uncompilable kelik pages instead of pretending to check them", () => {
    const plan = visualTestPlan({ "index.kelik": BROKEN_KELIK });
    expect(plan.ok).toBe(false);
    expect(codes(plan.pages[0]?.checks ?? [])).toContain("KVIS001");
  });
});

describe("dependencyAudit", () => {
  it("flags unpinned, duplicate and git dependencies in package.json", () => {
    const findings = dependencyAudit({
      "package.json": JSON.stringify({
        dependencies: { lodash: "*", react: "latest", left: "github:user/left" },
        devDependencies: { react: "^18.0.0", vitest: "^2.0.0" },
      }),
    });
    expect(findings.filter((f) => f.code === "KDEP001")).toHaveLength(2);
    expect(codes(findings)).toContain("KDEP002");
    expect(codes(findings)).toContain("KDEP006");
  });

  it("flags invalid package.json", () => {
    expect(codes(dependencyAudit({ "package.json": "{ not json" }))).toContain("KDEP005");
  });

  it("flags CDN resources without integrity, not those with SRI", () => {
    const findings = dependencyAudit({
      "index.html": [
        '<script src="https://cdn.example.org/lib.js"></script>',
        '<script src="https://cdn.example.org/safe.js" integrity="sha384-abc" crossorigin="anonymous"></script>',
        '<link rel="stylesheet" href="https://cdn.example.org/style.css">',
        '<script src="local.js"></script>',
      ].join("\n"),
    });
    expect(findings.filter((f) => f.code === "KDEP003")).toHaveLength(2);
  });

  it("flags missing local imports across JS, CSS and PHP", () => {
    const findings = dependencyAudit({
      "src/app.ts": 'import { x } from "./missing.js";\nimport { y } from "./util.js";',
      "src/util.ts": "export const y = 1;",
      "style.css": '@import "theme.css";',
      "index.php": "<?php include 'partials/header.php';",
    });
    const missing = findings.filter((f) => f.code === "KDEP004");
    expect(missing).toHaveLength(3);
    expect(missing.map((f) => f.file).sort()).toEqual(["index.php", "src/app.ts", "style.css"]);
  });

  it("is quiet on pinned deps and resolvable imports", () => {
    const findings = dependencyAudit({
      "package.json": JSON.stringify({ dependencies: { react: "^18.2.0" } }),
      "app.js": 'import { y } from "./util.js";',
      "util.js": "export const y = 1;",
    });
    expect(findings).toEqual([]);
  });
});
