/**
 * Stateful fake page for step-by-step browser flows: YouTube,
 * Google and Gmail homes with search/compose controls that only
 * change state when clicked/typed — exactly what the step
 * engine must drive. Records every command in order.
 */
export interface FakeStepPage {
  opened: string[];
  commands: { type: string; [k: string]: unknown }[];
  page: { url: string; title: string; text: string; fingerprint: string; elements: any[]; blockers: any };
  browserPage: any;
  openExternal: (url: string) => Promise<void>;
  extensionHandler: (cmd: any) => any;
}

const el = (id: string, name: string, role = "button", extra: any = {}) => ({
  id, tag: role === "link" ? "a" : role === "textbox" || role === "searchbox" ? "input" : "button",
  role, name, text: name, state: {}, inViewport: true, ...extra,
});

export function makeFakeStepPage(opts: { gmailLogin?: boolean; adFirst?: boolean; cookieFirst?: boolean } = {}): FakeStepPage {
  const opened: string[] = [];
  const commands: FakeStepPage["commands"] = [];
  let stage = "blank";
  let typedQuery = "";
  const draft: Record<string, string> = {};
  let sent = false;
  let subscribed = false;
  let cookieDone = false;
  let watchTitle = "Pasoori - Official Audio";

  const pageFor = () => {
    switch (stage) {
      case "youtube-home":
        if (opts.cookieFirst && !cookieDone)
          return { url: "https://www.youtube.com/", title: "YouTube",
            text: "We value your privacy cookies Reject all Accept all",
            fingerprint: "cookie", blockers: { cookie: { blocking: true } },
            elements: [el("e1", "Reject all"), el("e2", "Accept all")] };
        return { url: "https://www.youtube.com/", title: "YouTube", text: "YouTube Search",
          fingerprint: stage, blockers: {},
          elements: [el("e1", "Search", "searchbox", { value: typedQuery }), el("e2", "Search")] };
      case "youtube-results":
        return { url: "https://www.youtube.com/results", title: `${typedQuery} - YouTube`,
          text: `Results for ${typedQuery}`, fingerprint: stage, blockers: {},
          elements: [
            el("e0", "Search", "searchbox"), el("e9", "Search"),
            el("e1", "Phonics Song for Kids - ABC", "link"),
            el("e2", "Pasoori - Ali Sethi x Shae Gill (Official Audio)", "link"),
            el("e5", "Татьяна Куртукова - Одного Odnogo (Official Audio)", "link"),
            el("e3", "Best Hotel Near Me - Official Video", "link"),
            el("e4", "Pakistani Song - Official Audio", "link"),
          ] };
      case "youtube-ad":
        return { url: "https://www.youtube.com/watch", title: "Sponsored Ad - YouTube",
          text: "Sponsored Ad Skip ad", fingerprint: stage, blockers: { videoCount: 1 },
          elements: [el("e1", "Skip ad"), el("e2", "Pause")] };
      case "youtube-watch":
        return { url: "https://www.youtube.com/watch",
          title: `${watchTitle} - YouTube`,
          text: `${watchTitle} Pause Subscribe`, fingerprint: stage, blockers: { videoCount: 1 },
          elements: [el("e0", "Search", "searchbox", { value: typedQuery }), el("e9", "Search"),
            el("e1", "Pause"), el("e2", subscribed ? "Subscribed" : "Subscribe")] };
      case "google-home":
        return { url: "https://www.google.com/", title: "Google", text: "Google Search",
          fingerprint: stage, blockers: {},
          elements: [el("e1", "Search", "searchbox", { value: typedQuery }), el("e2", "Google Search")] };
      case "google-results":
        return { url: "https://www.google.com/search", title: `${typedQuery} - Google Search`,
          text: `Results about ${typedQuery}`, fingerprint: stage, blockers: {},
          elements: [el("e1", `${typedQuery} result`, "link")] };
      case "gmail-login":
        return { url: "https://accounts.google.com/", title: "Sign in - Google Accounts",
          text: "Sign in Enter your password", fingerprint: stage,
          blockers: { login: true },
          elements: [el("e1", "Email or phone", "textbox"), el("e2", "Password", "textbox", { type: "password" })] };
      case "gmail-inbox":
        return { url: "https://mail.google.com/mail/u/0/#inbox", title: "Inbox - Gmail",
          text: sent ? "Message sent Undo Inbox Compose" : "Inbox Compose",
          fingerprint: `${stage}-${sent}`, blockers: {},
          elements: [el("e1", "Compose")] };
      case "gmail-compose":
        return { url: "https://mail.google.com/mail/u/0/#inbox", title: "Inbox - Gmail",
          text: `New Message ${draft.to || ""} ${draft.subject || ""} ${draft.body || ""}`,
          fingerprint: stage, blockers: {},
          elements: [
            el("e1", "To recipients", "textbox"),
            el("e2", "Subject", "textbox"),
            el("e3", "Message body", "textbox", { tag: "div" }),
            el("e4", "Send"),
          ] };
      case "site-home":
        return { url: "https://www.facebook.com/", title: "Facebook", text: "Log in Create new account",
          fingerprint: stage, blockers: {},
          elements: [el("e1", "Create new account", "link")] };
      case "site-signup":
        return { url: "https://www.facebook.com/reg/", title: "Sign up",
          text: "Sign up Email Full name Password", fingerprint: stage,
          blockers: { login: true },
          elements: [
            el("e1", "Email", "textbox", { type: "email" }),
            el("e2", "Full name", "textbox"),
            el("e3", "Password", "textbox", { type: "password" }),
            el("e4", "Sign up"),
          ] };
      default:
        return { url: "about:blank", title: "", text: "", fingerprint: stage, blockers: {}, elements: [] };
    }
  };

  const open = (url: string) => {
    opened.push(url);
    commands.push({ type: "open-url", url });
    if (url.includes("youtube.com")) stage = "youtube-home";
    else if (url.includes("mail.google.com")) stage = opts.gmailLogin ? "gmail-login" : "gmail-inbox";
    else if (url.includes("facebook.com")) stage = "site-home";
    else stage = "google-home";
    return { ok: true };
  };
  const clickById = (id: string) => {
    commands.push({ type: "click", targetId: id });
    const target = pageFor().elements.find((e) => e.id === id);
    const name = target?.name || "";
    if (stage === "youtube-home" && name === "Search" && target?.role === "button") stage = "youtube-results";
    else if (stage === "google-home" && name === "Google Search") stage = "google-results";
    else if ((stage === "youtube-results" || stage === "youtube-watch") && name === "Search" && target?.role === "button") stage = "youtube-results";
    else if (stage === "youtube-home" && name === "Reject all") cookieDone = true;
    else if (stage === "youtube-ad" && /Skip/.test(name)) stage = "youtube-watch";
    else if (stage === "youtube-results" && /Pasoori|Pakistani|Odnogo/.test(name)) {
      watchTitle = name; stage = opts.adFirst ? "youtube-ad" : "youtube-watch";
    }
    else if (stage === "youtube-watch" && name === "Subscribe") subscribed = true;
    else if (stage === "gmail-inbox" && name === "Compose") stage = "gmail-compose";
    else if (stage === "gmail-compose" && name === "Send") { sent = true; stage = "gmail-inbox"; }
    else if (stage === "site-home") stage = "site-signup";
    return { clicked: true, verified: true, found: true, label: name, cursorMoved: true };
  };
  const typeById = (id: string, text: string, typeOpts: any = {}) => {
    commands.push({ type: "type", targetId: id, text, submit: typeOpts.submit });
    const target = pageFor().elements.find((e) => e.id === id);
    const name = target?.name || "";
    if (/search/i.test(name)) typedQuery = text;
    if (/recipients/i.test(name)) draft.to = text;
    if (/subject/i.test(name)) draft.subject = text;
    if (/message body/i.test(name)) draft.body = text;
    return { typed: true, verified: true, found: true, label: name, cursorMoved: true, charByChar: true };
  };

  const browserPage = {
    ensureOpen: async () => ({ open: true, url: pageFor().url }),
    snapshot: async () => pageFor(),
    clickElement: async (id: string) => clickById(id),
    clickText: async (label: string) => {
      const target = pageFor().elements.find((e) =>
        e.name.toLowerCase().includes(label.toLowerCase()));
      return target ? clickById(target.id)
        : { clicked: false, verified: false, found: false, label };
    },
    typeElement: async (id: string, text: string, o: any) => typeById(id, text, o),
    typeInSearch: async (text: string) => typeById("e1", text, { submit: "enter" }),
    scroll: async () => ({ ok: true, verified: true }),
  };

  const extensionHandler = (cmd: any) => {
    if (cmd.type === "read-page") { commands.push({ type: "read-page" }); return { ok: true, page: pageFor() }; }
    if (cmd.type === "open-url") return open(cmd.url);
    if (cmd.type === "click") {
      if (cmd.targetId) { const r = clickById(cmd.targetId); return { ok: true, clicked: r.label, verified: true, cursorMoved: true, stateChanged: true }; }
      const target = pageFor().elements.find((e) =>
        e.name.toLowerCase().includes(String(cmd.label || "").toLowerCase()));
      if (!target) return { ok: false, error: `not found ${cmd.label}` };
      const r = clickById(target.id);
      return { ok: true, clicked: r.label, verified: true, cursorMoved: true, stateChanged: true };
    }
    if (cmd.type === "type") {
      const id = cmd.targetId || "e1";
      const r = typeById(id, cmd.text, { submit: cmd.submit });
      return { ok: true, typed: true, verified: true, valueMatches: true,
        fieldLabel: r.label, cursorMoved: true, charByChar: true };
    }
    if (cmd.type === "fill-form") { commands.push(cmd); return { ok: true, fieldsFound: 2, filled: ["email"], missing: [], sensitive: ["password"] }; }
    return { ok: true };
  };

  return {
    opened, commands,
    get page() { return pageFor(); },
    browserPage,
    openExternal: async (url: string) => { open(url); },
    extensionHandler,
  } as FakeStepPage;
}
