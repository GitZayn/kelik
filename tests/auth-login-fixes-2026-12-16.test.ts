import { describe, it, expect, afterEach } from "vitest";
import { parseVoiceIntent, applyChromeDestination } from "../src/agent/voice-interface.js";
// @ts-expect-error plain CJS desktop modules
import googleRouting from "../desktop/google-routing.cjs";
// @ts-expect-error plain CJS desktop modules
import stepBrowser from "../desktop/step-browser.cjs";
// @ts-expect-error plain CJS desktop modules
import executePkg from "../desktop/execute.cjs";
// @ts-expect-error plain CJS desktop modules
import bridgePkg from "../desktop/extension-bridge.cjs";
// @ts-expect-error plain CJS desktop modules
import secureMod from "../desktop/secure-password.cjs";

let bridges: any[] = [];
afterEach(() => { for (const b of bridges) b.server.close(); bridges = []; });

const el = (name: string, extra: any = {}) => ({
  id: extra.id || `e-${name}`, role: extra.role || "button",
  tag: extra.tag || "button", name, ...extra,
});
const textbox = (name: string, extra: any = {}) =>
  el(name, { role: "textbox", tag: "input", type: "text", ...extra });

/** Adapter over a scripted page sequence; click advances by label map. */
function flowAdapter(pages: any[], opts: any = {}) {
  let i = opts.startAt || 0;
  const clicks: string[] = [];
  const typed: string[] = [];
  let opens = 0;
  const adapter: any = {
    settleMs: 1,
    open: async () => { opens += 1; return { ok: true }; },
    snapshot: async () => pages[Math.min(i, pages.length - 1)],
    clickElement: async (_id: string, label: string) => {
      clicks.push(label);
      const next = (opts.advance || {})[label];
      i = typeof next === "number" ? next : Math.min(i + 1, pages.length - 1);
      return { clicked: true, verified: true, cursorMoved: true };
    },
    clickLabel: async (label: string) => adapter.clickElement("", label),
    typeElement: async (_id: string, text: string) => {
      typed.push(text);
      return { typed: true, verified: true, cursorMoved: true, charByChar: true };
    },
    typeLabel: async (_l: string, text: string) => adapter.typeElement("", text),
    tryCaptchaCheckbox: async () => opts.captcha || { attempted: true, solved: false, puzzle: true },
    fillForm: opts.fillForm,
    askApproval: async () => false,
  };
  return { adapter, clicks, typed, opens: () => opens, at: () => i };
}

describe("login routing contradictions", () => {
  it("detect: signup != sign-in, open != sign-in, questions/searches/bare calendar do not route", () => {
    const d = googleRouting.detectGoogleSignInNeed;
    expect(d({ kind: "open-website", request: "open gmail and sign up", target: "https://mail.google.com" }).reason).toBe("sign-up");
    expect(d({ kind: "open-website", request: "open gmail, dont sign in", target: "https://mail.google.com" }))
      .toMatchObject({ reason: "google-service", submit: false });
    expect(d({ kind: "search-web", request: "how do i sign in to google", target: "x" })).toBeNull();
    expect(d({ kind: "question", request: "google login kaise karte hain?", target: "" })).toBeNull();
    expect(d({ kind: "open-website", request: "open calendar", target: "calendar" })).toBeNull();
    expect(d({ kind: "open-website", request: "drive to the shop", target: "" })).toBeNull();
    expect(d({ kind: "fill-form", request: "sign in to gmail, just fill the email a@b.com", target: "{}" }))
      .toMatchObject({ reason: "sign-in", submit: false });
    expect(d({ kind: "fill-form", request: "sign in to gmail a@b.com", target: "{}" }))
      .toMatchObject({ reason: "sign-in", submit: true });
    expect(d({ kind: "register-account", request: "create account", target: JSON.stringify({ siteUrl: "https://www.google.com/" }) }).reason).toBe("sign-up");
    // Plan-target submit is explicit only, never defaulted on.
    expect(d({ kind: "fill-form", request: "x", target: JSON.stringify({ googleSignIn: true, service: "gmail" }) }).submit).toBe(false);
  });

  it("voice plans: google signup registers, open gmail just opens in Chrome, site login flows", () => {
    const signup = parseVoiceIntent("open gmail and sign up");
    expect(signup.kind).toBe("register-account");
    expect(signup.destination).toBe("chrome");
    const open = parseVoiceIntent("open gmail");
    expect(open.kind).toBe("open-website");
    expect(open.destination).toBe("chrome");
    const noSignIn = parseVoiceIntent("open gmail, dont sign in");
    expect(noSignIn.kind).not.toBe("fill-form");
    const fillOnly = parseVoiceIntent("sign in to gmail, just fill the email a@b.com");
    expect(JSON.parse(fillOnly.target || "{}").submit).toBe(false);
    const fb = parseVoiceIntent("open facebook and log in");
    expect(fb.kind).toBe("fill-form");
    expect(JSON.parse(fb.target || "{}")).toMatchObject({ loginSite: "facebook", submit: true });
    const fbSignup = parseVoiceIntent("sign up for facebook");
    expect(fbSignup.kind).toBe("register-account");
    const how = parseVoiceIntent("how do i sign in to google");
    expect(how.kind).not.toBe("fill-form");
  });

  it("destination: google auth overrides Kelik Browser, search about login does not stamp Chrome", () => {
    const g = applyChromeDestination({ kind: "fill-form", request: "sign in to gmail in kelik browser", summary: "" } as any);
    expect(g.destination).toBe("chrome");
    const fb = applyChromeDestination({ kind: "fill-form", request: "fill the facebook form in kelik browser", summary: "" } as any);
    expect(fb.destination).toBe("kelik-browser");
    const search = applyChromeDestination({ kind: "search-web", request: "search google for login help", summary: "" } as any);
    expect(search.destination).toBeUndefined();
  });

  it("executor gate: google sign-in named for Kelik Browser is pairing card even when Chrome connected", async () => {
    let opened = "";
    const r = await executePkg.executePlan(
      { kind: "fill-form", request: "sign in to gmail in kelik browser",
        target: JSON.stringify({ googleSignIn: true, service: "gmail", email: "a@b.com", submit: true }),
        destination: "kelik-browser" },
      { extensionConnected: true, extensionPaired: true,
        openExternal: async (u: string) => { opened = u; },
        browserPage: { fillForm: async () => ({ fieldsFound: 1, filled: ["email"] }) } },
    );
    expect(r.pairingCard).toBe(true);
    expect(opened).toBe("");
  });

  it("executor: open facebook and log in reaches secure card bound to facebook origin", async () => {
    const page = { url: "https://www.facebook.com/", title: "Facebook",
      text: "Log in Email Password",
      elements: [textbox("Email", { type: "email" }),
        textbox("Password", { type: "password", autocomplete: "current-password" }),
        el("Log in")] };
    const r = await executePkg.executePlan(
      { kind: "open-website", request: "open facebook and log in", target: "https://www.facebook.com/" },
      { openExternal: async () => {},
        browserPage: {
          ensureOpen: async () => ({ open: true }),
          snapshot: async () => page,
          fillForm: async () => ({ fieldsFound: 2, filled: ["email"],
            sensitive: ["password"], authForm: "login", secureCard: true,
            origin: "https://www.facebook.com", cursorVisible: true }),
          clickText: async () => ({ clicked: false }),
        } },
    );
    expect(r.secureCard).toBe(true);
    expect(r.secureOrigin).toBe("https://www.facebook.com");
    expect(r.secureDestination).toBe("kelik-browser");
    expect(r.secureSubmit).toBe(true);
  });
});

describe("auth screen classification: chooser / passkey / 2FA / signup vs login", () => {
  it("classifies each screen and the facebook homepage login form", () => {
    const c = stepBrowser.classifyAuthScreen;
    expect(c({ url: "https://accounts.google.com/", title: "Choose an account",
      text: "Choose an account a@b.com c@d.com Use another account",
      elements: [el("a@b.com"), el("Use another account")] }))
      .toMatchObject({ kind: "chooser", accounts: ["a@b.com", "c@d.com"] });
    expect(c({ url: "https://accounts.google.com/", title: "Verify it's you",
      text: "Use your passkey to verify it's you. Try another way", elements: [el("Try another way")] }).kind).toBe("passkey");
    expect(c({ url: "https://accounts.google.com/", title: "2-Step Verification",
      text: "Enter the code from your authenticator app",
      elements: [textbox("Enter code")] }).kind).toBe("two-factor");
    // Passkey offered beside a real password field: password wins.
    expect(c({ url: "https://accounts.google.com/", title: "Welcome",
      text: "Enter your password or use a passkey",
      elements: [textbox("Enter your password", { type: "password" })] }).kind).toBe("password");
    const fbHome = { url: "https://www.facebook.com/", title: "Facebook",
      text: "Log in Create new account",
      elements: [textbox("Email", { type: "email" }),
        textbox("Password", { type: "password", autocomplete: "current-password" }),
        el("Log in"), el("Create new account")] };
    expect(stepBrowser.classifyAuthForm(fbHome).kind).toBe("login");
    const signup = { url: "https://www.facebook.com/r.php", title: "Sign up",
      text: "Create a new account",
      elements: [textbox("First name"), textbox("Email", { type: "email" }),
        textbox("New password", { type: "password", autocomplete: "new-password" }),
        textbox("Confirm password", { type: "password" }), el("Sign up")] };
    expect(stepBrowser.classifyAuthForm(signup).kind).toBe("signup");
    expect(c(signup).kind).toBe("signup");
  });

  it("google chooser: named account clicked, unnamed asks and guesses nothing", async () => {
    const chooser = { url: "https://accounts.google.com/signin", title: "Choose an account",
      text: "Choose an account a@b.com c@d.com Use another account",
      elements: [el("a@b.com"), el("c@d.com"), el("Use another account")] };
    const pw = { url: "https://accounts.google.com/signin", title: "Welcome",
      text: "Enter your password",
      elements: [textbox("Enter your password", { type: "password" })] };
    const named = flowAdapter([chooser, pw]);
    const r = await stepBrowser.googleSignInStepByStep(named.adapter,
      { serviceName: "Gmail", service: "gmail", homeUrl: "https://mail.google.com/", email: "a@b.com", submit: true });
    expect(named.clicks).toEqual(["a@b.com"]);
    expect(r.secureCard).toBe(true);
    expect(r.secureOrigin).toBe("https://accounts.google.com");
    expect(r.secureSubmit).toBe(true);

    const unnamed = flowAdapter([chooser, pw]);
    const r2 = await stepBrowser.googleSignInStepByStep(unnamed.adapter,
      { serviceName: "Gmail", homeUrl: "https://mail.google.com/", email: "" });
    expect(unnamed.clicks).toEqual([]);
    expect(r2.askUser).toBe(true);
    expect(r2.message).toContain("a@b.com");
    expect(r2.resumeState.stage).toBe("chooser");
  });

  it("google passkey and 2FA stop as user steps, never secure card", async () => {
    const passkey = { url: "https://accounts.google.com/", title: "Verify it's you",
      text: "Use your passkey. Try another way", elements: [el("Try another way")] };
    const a = flowAdapter([passkey]);
    const r = await stepBrowser.googleSignInStepByStep(a.adapter,
      { serviceName: "Gmail", homeUrl: "https://mail.google.com/", email: "a@b.com" });
    expect(r.secureCard).toBeUndefined();
    expect(r.resumeState.type).toBe("passkey");
    expect(r.message).toContain("passkey");

    const emailPage = { url: "https://accounts.google.com/", title: "Sign in",
      text: "Email or phone",
      elements: [textbox("Email or phone", { type: "email" }), el("Next")] };
    const twoFa = { url: "https://accounts.google.com/", title: "2-Step Verification",
      text: "Tap Yes on your phone or enter the code",
      elements: [textbox("Enter code")] };
    const b = flowAdapter([emailPage, twoFa]);
    const r2 = await stepBrowser.googleSignInStepByStep(b.adapter,
      { serviceName: "Gmail", homeUrl: "https://mail.google.com/", email: "a@b.com" });
    expect(r2.secureCard).toBeUndefined();
    expect(r2.resumeState.type).toBe("two-factor");
    expect(b.typed).toEqual(["a@b.com"]);
  });

  it("registration clicks Create account past the login form; new password is not secure-card", async () => {
    const home = { url: "https://www.facebook.com/", title: "Facebook",
      text: "Log in Create new account",
      elements: [textbox("Email", { type: "email" }),
        textbox("Password", { type: "password", autocomplete: "current-password" }),
        el("Log in"), el("Create new account")] };
    const form = { url: "https://www.facebook.com/r.php", title: "Sign up",
      text: "Create a new account First name Email New password",
      elements: [textbox("First name"), textbox("Email", { type: "email" }),
        textbox("New password", { type: "password", autocomplete: "new-password" }),
        el("Sign up")] };
    const f = flowAdapter([home, form, form]);
    const r = await stepBrowser.registrationStepByStep(f.adapter,
      { siteName: "Facebook", siteUrl: "https://www.facebook.com/",
        details: { email: "a@b.com", name: "A B" } });
    expect(f.clicks[0]).toBe("Sign up");
    expect(r.secureCard).toBeUndefined();
    expect(r.message).toContain("new password yourself");
    expect(f.typed).toContain("a@b.com");
  });

  it("generic login refuses a signup form", async () => {
    const form = { url: "https://example.com/signup", title: "Sign up",
      text: "Create account",
      elements: [textbox("Email", { type: "email" }),
        textbox("New password", { type: "password", autocomplete: "new-password" }),
        textbox("Confirm password", { type: "password" }), el("Sign up")] };
    const f = flowAdapter([form]);
    const r = await stepBrowser.loginStepByStep(f.adapter,
      { siteName: "Example", siteUrl: "https://example.com/", email: "a@b.com" });
    expect(r.secureCard).toBeUndefined();
    expect(r.authForm).toBe("signup");
    expect(f.typed).toEqual([]);
  });
});

describe("captcha resume state", () => {
  it("google captcha stop carries resume; resume reuses page, no reopen/retype", async () => {
    const captchaPage = { url: "https://accounts.google.com/", title: "Sign in",
      text: "Verify you are human", elements: [], blockers: { captcha: true } };
    const a = flowAdapter([captchaPage]);
    const r = await stepBrowser.googleSignInStepByStep(a.adapter,
      { serviceName: "Gmail", service: "gmail", homeUrl: "https://mail.google.com/", email: "a@b.com", submit: true });
    expect(r.askUser).toBe(true);
    expect(r.resumeState).toMatchObject({ flow: "google-sign-in", type: "captcha", email: "a@b.com" });

    const pw = { url: "https://accounts.google.com/", title: "Welcome",
      text: "Enter your password",
      elements: [textbox("Enter your password", { type: "password" })] };
    const b = flowAdapter([pw]);
    const r2 = await stepBrowser.googleSignInStepByStep(b.adapter,
      { serviceName: "Gmail", service: "gmail", homeUrl: "https://mail.google.com/",
        email: "a@b.com", submit: true, resume: r.resumeState });
    expect(b.opens()).toBe(0);
    expect(b.typed).toEqual([]);
    expect(r2.secureCard).toBe(true);
  });

  it("bridge resume stays on the current tab (no fresh tab)", async () => {
    const sent: any[] = [];
    const page = { url: "https://accounts.google.com/", title: "Welcome",
      text: "Enter your password", fingerprint: "1",
      elements: [textbox("Enter your password", { type: "password" })] };
    const bridge = bridgePkg.createExtensionBridge({
      sendCommand: async (cmd: any) => {
        sent.push(cmd);
        if (cmd.type === "read-page") return { ok: true, page };
        return { ok: true };
      },
    });
    bridges.push(bridge);
    const r = await bridge.routePlan(
      { kind: "fill-form", request: "continue",
        target: JSON.stringify({ googleSignIn: true, service: "gmail", email: "a@b.com", submit: true }),
        resumeState: { flow: "google-sign-in", type: "captcha", destination: "chrome" } },
      {},
    );
    expect(r.secureCard).toBe(true);
    expect(r.secureOrigin).toBe("https://accounts.google.com");
    expect(sent.some((c) => c.type === "open-url")).toBe(false);
    expect(sent.every((c) => c.useCurrentTab === true || c.type === "read-page")).toBe(true);
  });
});

describe("secure card nonce / origin binding", () => {
  it("registry: one-time, expiry, replacement, signup and bad origin refused", () => {
    let now = 1000;
    const reg = secureMod.createSecureCardRegistry({ now: () => now, ttlMs: 5000 });
    const card = reg.issue({ origin: "https://accounts.google.com", destination: "chrome", submit: true, authForm: "login" });
    expect(card.nonce).toBeTruthy();
    expect(reg.consume(card.nonce)).toMatchObject({ origin: "https://accounts.google.com", submit: true });
    expect(reg.consume(card.nonce)).toBeNull(); // replay
    const stale = reg.issue({ origin: "https://www.facebook.com", destination: "chrome", submit: false });
    const fresh = reg.issue({ origin: "https://www.facebook.com", destination: "chrome", submit: false });
    expect(reg.consume(stale.nonce)).toBeNull(); // replaced
    now += 6000;
    expect(reg.consume(fresh.nonce)).toBeNull(); // expired
    expect(reg.issue({ origin: "https://x.com", destination: "chrome", authForm: "signup" })).toBeNull();
    expect(reg.issue({ origin: "http://evil.example", destination: "chrome" })).toBeNull();
    expect(reg.issue({ origin: "https://x.com/path", destination: "chrome" })).toBeNull();
    expect(reg.issue({ origin: "https://x.com", destination: "elsewhere" })).toBeNull();
  });

  it("page script: origin mismatch, signup and ambiguous fields fill nothing; no generic submit", () => {
    const s = secureMod.buildSecurePasswordScript("pw", true, "https://accounts.google.com");
    expect(s).toContain("originMismatch");
    expect(s).toContain("signupForm");
    expect(s).toContain("ambiguous");
    expect(s).toContain("https://accounts.google.com");
    expect(s).not.toContain('b.type === "submit"');
    expect(s).not.toContain("console.log");
  });

  it("bridge secure fill passes expectedOrigin and reports mismatch honestly", async () => {
    const sent: any[] = [];
    const bridge = bridgePkg.createExtensionBridge({
      sendCommand: async (cmd: any) => {
        sent.push(cmd);
        if (cmd.type === "secure-password")
          return { ok: false, filled: false, found: false, originMismatch: true };
        return { ok: true };
      },
    });
    bridges.push(bridge);
    const r = await bridge.fillSecurePassword("dummy-pass",
      { origin: "https://accounts.google.com", destination: "chrome", submit: true });
    expect(sent[0].expectedOrigin).toBe("https://accounts.google.com");
    expect(r.filled).toBe(false);
    expect(r.originMismatch).toBe(true);
    expect(JSON.stringify(r)).not.toContain("dummy-pass");
  });
});
