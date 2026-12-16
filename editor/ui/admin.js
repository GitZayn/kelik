/* Kelik Studio — unified shell UI (spec 3.11).
   Sections: My Sites, Create Website (brief wizard), Edit
   (click-to-edit), Shop (setup/products/orders), Admin
   (lists/colours/settings), Publish & History, Settings.
   First-run onboarding wizard included.
   All user content is rendered with textContent — never innerHTML. */
(function () {
  "use strict";

  var state = {
    config: { mode: "studio", apiBase: "", siteId: null, siteName: null },
    csrf: null,
    username: null,
    sites: [],
    siteId: null,
    model: null,
    diagnostics: [],
    draft: false,
    history: [],
    pagePath: null,
    selected: null, // {editable, file}
    view: "sites",
    adminTab: "lists",
    device: "desktop",
    checklist: [],
    packs: [],
    onboarding: null,
    // Database chosen in step 1 of first setup, before the
    // owner login. Preselected on the Database screen, where
    // the one-time permanent installation actually runs.
    setupDatabaseChoice: null,
    // One-line success/error banner shown at the top of the
    // next screen (e.g. "Website created — it is open below").
    notice: null,
    // Create screen: null = three entry cards only,
    // "wizard" = cards + the answer-questions wizard.
    createMode: null,
    // Builder layout: "inside" (Studio sidebar visible) or
    // "full" (Builder on its own full page). Both options,
    // same toggle as the hosted Studio; choice is remembered.
    builderMode: (function () {
      try { return localStorage.getItem("kelik-builder-mode") === "full" ? "full" : "inside"; }
      catch (e) { return "inside"; }
    })(),
  };

  /* ---------- DOM helpers ---------- */
  function h(tag, attrs, children) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === "class") el.className = attrs[k];
        else if (k === "text") el.textContent = attrs[k];
        else if (k.indexOf("on") === 0) el.addEventListener(k.slice(2), attrs[k]);
        else el.setAttribute(k, attrs[k]);
      });
    }
    // Children may be an array, a single node/string, or nothing.
    // A lone element must never crash a screen (the Publish History
    // cell passed one element and broke the whole screen once a
    // site had been published).
    var kids = Array.isArray(children) ? children : children === null || children === undefined ? [] : [children];
    kids.forEach(function (c) {
      if (c === null || c === undefined) return;
      el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return el;
  }
  var fieldSeq = 0;
  function field(label, input, hint) {
    /* Associate the label with its control (click-to-focus +
     * screen readers); inputs wrapped in a span (colour picker)
     * get the label on their first real control. */
    var control = input && input.querySelector && !/^(INPUT|SELECT|TEXTAREA)$/.test(input.tagName || "")
      ? input.querySelector("input, select, textarea")
      : input;
    var labelEl = h("label", { text: label });
    if (control && control.tagName) {
      if (!control.id) { fieldSeq += 1; control.id = "kelik-field-" + fieldSeq; }
      labelEl.htmlFor = control.id;
    }
    return h("div", { class: "field" }, [
      labelEl,
      input,
      hint ? h("div", { class: "hint", text: hint }) : null,
    ]);
  }
  function textInput(value, attrs) {
    var input = h("input", Object.assign({ class: "input", type: "text" }, attrs || {}));
    input.value = value || "";
    return input;
  }
  function alertBox(kind, text) {
    return h("div", { class: "alert alert-" + kind, text: text });
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  /* User-visible page address: clean URL only, never the file
     name (index.html -> /, contact.html -> /contact/). Internal
     paths/values are unchanged; this is display text only.
     Same rule as hosted Studio. */
  function cleanPath(path) {
    var p = String(path || "").replace(/^\/+/, "").replace(/\.html?$/i, "");
    if (p === "" || p === "index") return "/";
    p = p.replace(/\/index$/i, "");
    return "/" + p + "/";
  }
  /* Studio shell has no icon link, so browsers request
     /favicon.ico and log a 404 on every screen. An inline
     empty icon stops that request. */
  if (!document.querySelector('link[rel="icon"]')) {
    var iconLink = document.createElement("link");
    iconLink.rel = "icon";
    iconLink.href = "data:,";
    document.head.appendChild(iconLink);
  }

  /* ---------- API ---------- */
  function apiBase() { return state.config.apiBase || ""; }
  function api(path, opts) {
    opts = opts || {};
    var headers = {};
    var init = { method: opts.method || "GET", credentials: "same-origin", headers: headers };
    if (opts.raw) {
      init.body = opts.raw;
      headers["content-type"] = "application/octet-stream";
    } else if (opts.body !== undefined) {
      init.body = JSON.stringify(opts.body);
      headers["content-type"] = "application/json";
    }
    if (opts.headers) Object.assign(headers, opts.headers);
    if (state.csrf && init.method !== "GET") headers["x-kelik-csrf"] = state.csrf;
    return fetch(apiBase() + path, init).then(function (res) {
      return res.json().catch(function () { return { ok: false, error: "Unexpected response." }; }).then(function (data) {
        data._status = res.status;
        return data;
      });
    });
  }
  function siteApi(suffix, opts) {
    return api("/api/site/" + encodeURIComponent(state.siteId) + suffix, opts);
  }

  /* ---------- boot ---------- */
  function boot() {
    fetch("./config.json").then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (cfg) {
      if (cfg && cfg.mode === "site") state.config = cfg;
      return api("/api/auth/state");
    }).then(function (data) {
      if (data.setupRequired) return renderSetup();
      if (!data.authenticated) return renderLogin();
      state.username = data.username;
      state.csrf = data.csrf;
      return enterApp();
    }).catch(function () {
      renderFatal("Kelik Studio could not reach its server. If you opened this from your live site, the admin backend may not be deployed yet — see the live setup steps in docs/EDITOR.md.");
    });
  }

  function renderFatal(message) {
    var app = document.getElementById("app");
    clear(app);
    app.appendChild(h("div", { class: "auth-wrap" }, [
      h("div", { class: "card" }, [h("h1", { text: "Kelik Studio" }), alertBox("bad", message)]),
    ]));
  }

  /* ---------- auth views ---------- */
  function authShell(title, sub, bodyChildren) {
    var app = document.getElementById("app");
    clear(app);
    app.appendChild(h("div", { class: "auth-wrap" }, [
      h("div", { class: "brand" }, [
        h("div", {}, [h("strong", { text: "Kelik Studio" }), h("span", { text: "your websites, one home" })]),
      ]),
      h("div", { class: "card" }, [h("h1", { text: title }), h("p", { class: "sub", text: sub })].concat(bodyChildren)),
    ]));
  }

  /* First setup order (Zain rule): Step 1 database setup for
     the website — one time, permanent, with the risk warning —
     then Step 2 the owner login, stored in that database
     (local-only, clearly labelled, if Local/GitHub is chosen).
     The login form is not shown before the database is chosen. */
  function renderSetup() {
    var backends = [
      { kind: "mysql", label: "MySQL", bestFor: "Your existing hosting — the database your host already gives you. Owner login stored in this database." },
      { kind: "postgres", label: "Postgres", bestFor: "Advanced — your own Postgres server or a hosted one. Owner login stored in this database." },
      { kind: "supabase", label: "Supabase", bestFor: "Free tier with logins and realtime — a hosted Postgres with an API. Owner login stored in this database." },
      { kind: "github", label: "GitHub (local-only logins)", bestFor: "Free and simple — data lives as files in a public GitHub repository, so Studio logins stay local-only on this computer." },
      { kind: "local", label: "Local (local-only)", bestFor: "Local-only on this computer — permanent for this website, no hosting account needed. Logins and data do not travel with the website." },
    ];
    var chosen = null;
    var err = h("div", {});
    var permanent = h("input", { type: "checkbox" });
    var localOnly = h("input", { type: "checkbox" });
    var localRow = h("label", { class: "check-row" }, [
      localOnly,
      h("span", { text: " I understand this is local-only: logins stay on this computer, do not travel with the website, and cannot be moved to another database later — changing database means starting over." }),
    ]);
    localRow.style.display = "none";
    var cards = h("div", { class: "grid-2" });
    var connHolder = h("div", {});
    var connInputs = {};
    function connField(key, label, help, opts) {
      connInputs[key] = textInput("", opts || {});
      return field(label, connInputs[key], help);
    }
    function drawConnection() {
      clear(connHolder); connInputs = {};
      if (!chosen) return;
      if (chosen === "mysql" || chosen === "postgres") {
        connHolder.appendChild(h("h3", { text: "Database connection" }));
        connHolder.appendChild(h("p", { class: "sub", text: "Create an empty database in your hosting panel first — Kelik auto-creates every table at install." }));
        connHolder.appendChild(connField("database", "Database name", "For example mysite_db."));
        connHolder.appendChild(connField("username", "Database username", "The database user — not your hosting login."));
        connHolder.appendChild(connField("password", "Database password (optional)", "Leave blank if your database has no password (local MySQL/Postgres).", { type: "password" }));
        connHolder.appendChild(connField("host", "Database host", "Usually localhost."));
        connInputs.host.value = "localhost";
        connHolder.appendChild(connField("port", "Port", chosen === "mysql" ? "MySQL default 3306." : "Postgres default 5432.", { type: "number" }));
        connInputs.port.value = chosen === "mysql" ? "3306" : "5432";
        connHolder.appendChild(connField("tablePrefix", "Table prefix", "Letters, numbers and underscores."));
        connInputs.tablePrefix.value = "kelik_";
      } else if (chosen === "supabase") {
        connHolder.appendChild(connField("url", "Supabase project URL", "https://your-project.supabase.co"));
        connHolder.appendChild(connField("anonKey", "Anon (public) key", "Project Settings → API."));
        connHolder.appendChild(connField("serviceKey", "Service key (optional)", "Stored only on this server, never in website files.", { type: "password" }));
      } else if (chosen === "github") {
        connHolder.appendChild(connField("repo", "Repository", "owner/repo — a public repository for live data."));
        connHolder.appendChild(connField("token", "GitHub token (optional)", "Stored only on this computer.", { type: "password" }));
      } else {
        connHolder.appendChild(alertBox("info", "Local database: nothing to enter — Kelik installs it on this computer during setup."));
      }
    }
    function collectConnection() {
      var out = {};
      Object.keys(connInputs).forEach(function (k) {
        var v = connInputs[k].value.trim();
        if (v !== "") out[k] = k === "port" ? Number(v) : v;
      });
      return out;
    }
    function drawCards() {
      clear(cards);
      backends.forEach(function (b) {
        cards.appendChild(h("button", {
          class: "card pick-card" + (chosen === b.kind ? " pick-on" : ""), type: "button",
          onclick: function () {
            chosen = b.kind;
            localRow.style.display = chosen === "local" || chosen === "github" ? "" : "none";
            drawCards(); drawConnection();
          },
        }, [h("h3", { text: b.label }), h("p", { class: "sub", text: b.bestFor })]));
      });
    }
    drawCards();
    var btn = h("button", { class: "btn", type: "button", text: "Continue to site details" });
    btn.addEventListener("click", function () {
      clear(err);
      if (!chosen) { err.appendChild(alertBox("bad", "Choose this website's database first. Database setup comes before the owner login.")); return; }
      if (!permanent.checked) { err.appendChild(alertBox("bad", "Risk warning: the database you select is permanent for this website. Confirm you understand before continuing.")); return; }
      if ((chosen === "local" || chosen === "github") && !localOnly.checked) {
        err.appendChild(alertBox("bad", "Local-only mode: confirm you understand the logins stay on this computer only and cannot be moved later."));
        return;
      }
      state.setupDatabaseChoice = chosen;
      renderSetupLogin(chosen, !!localOnly.checked, collectConnection());
    });
    authShell("Welcome to Kelik Studio", "Install Kelik Studio — Step 1 of 3: database. This one-time install sets up the database, your website and the owner login. Studio will not ask again.", [
      err,
      alertBox("bad", "Risk warning — choose carefully: the database you select is permanent for this website. It cannot be changed or disconnected later in Studio — you can export and import your data at any time, but changing database (for example SQL to Supabase, or Local to a hosted database) means starting over with a new website setup from scratch."),
      cards,
      connHolder,
      h("label", { class: "check-row" }, [
        permanent,
        h("span", { text: " I understand this database choice is permanent for this website (export/import only — changing it means starting over)." }),
      ]),
      localRow,
      btn,
      h("p", { class: "help-line", text: "Step 2 is your website name and admin login. The database is installed during this setup, once." }),
    ]);
  }

  function renderSetupLogin(backend, localOnlyConfirmed, connection) {
    var siteName = textInput("", { autocomplete: "organization" });
    var adminEmail = textInput("", { type: "email", autocomplete: "email" });
    var username = textInput("", { autocomplete: "username" });
    var password = textInput("", { type: "password", autocomplete: "new-password" });
    var err = h("div", {});
    var isLocalOnly = backend === "local" || backend === "github";
    var btn = h("button", { class: "btn", type: "button", text: "Create owner login" });
    btn.addEventListener("click", function () {
      clear(err);
      btn.disabled = true;
      api("/api/auth/setup", {
        method: "POST",
        body: {
          siteName: siteName.value,
          adminEmail: adminEmail.value,
          username: username.value,
          password: password.value,
          database: { backend: backend, permanentConfirmed: true, localOnlyConfirmed: localOnlyConfirmed, connection: connection || {} },
        },
      }).then(function (data) {
        btn.disabled = false;
        if (!data.ok) { err.appendChild(alertBox("bad", data.error)); return; }
        renderSetupMfa(data);
      });
    });
    authShell(
      "Create the owner login",
      "Step 2 of 3 — your website and admin login. Database: " + backend + (isLocalOnly ? " (local-only logins on this computer)" : " (owner login stored in that database)") + ". Entered once, at install.",
      [
        err,
        isLocalOnly
          ? alertBox("info", "Local-only mode: this login is stored on this computer only. It does not travel with the website and other computers cannot use it.")
          : alertBox("info", "After the last step (MFA), Kelik installs the database, creates your website and stores this owner login in that database — then Studio opens. Nothing is asked again."),
        field("Website name", siteName, "Shown in Studio and on your website."),
        field("Admin email", adminEmail, "Your email for this website's admin account."),
        field("Username", username, "At least 3 characters."),
        field("Password", password, "At least 10 characters. A short sentence you can remember works well. Passwords found in data breaches are refused."),
        btn,
        h("button", { class: "btn btn-ghost", type: "button", text: "Back to database choice", onclick: function () { renderSetup(); } }),
        h("p", { class: "help-line", text: "Next step: two-factor authentication (MFA) — a code from an authenticator app, so a stolen password alone is never enough." }),
      ]
    );
  }

  function renderSetupMfa(setup) {
    var code = textInput("", { inputmode: "numeric", autocomplete: "one-time-code", placeholder: "6-digit code" });
    var err = h("div", {});
    var grouped = setup.totpSecret.replace(/(.{4})/g, "$1 ").trim();
    var btn = h("button", { class: "btn", type: "button", text: "Turn on MFA and continue" });
    btn.addEventListener("click", function () {
      clear(err);
      btn.disabled = true;
      api("/api/auth/setup/confirm", { method: "POST", body: { code: code.value } }).then(function (data) {
        btn.disabled = false;
        if (!data.ok) { err.appendChild(alertBox("bad", data.error)); return; }
        state.csrf = data.csrf;
        state.username = data.username;
        if (data.database) state.setupDatabaseChoice = data.database;
        enterApp(true);
      });
    });
    authShell("Step 3 of 3 — two-factor authentication", "Scan or type this key into an authenticator app (Google Authenticator, Microsoft Authenticator, Authy…), then enter the 6-digit code it shows.", [
      err,
      h("div", { class: "secret-box", text: grouped }),
      h("p", { class: "help-line" }, [
        "On your phone? ",
        h("a", { href: setup.otpauth, text: "Open in your authenticator app" }),
      ]),
      field("6-digit code", code),
      btn,
      h("p", { class: "help-line", text: "Keep the key safe: without your authenticator you cannot log in. There is no email reset — recovery needs access to the computer or backend that runs Kelik." }),
    ]);
  }

  function renderLogin() {
    var username = textInput("", { autocomplete: "username" });
    var password = textInput("", { type: "password", autocomplete: "current-password" });
    var code = textInput("", { inputmode: "numeric", autocomplete: "one-time-code", placeholder: "6-digit code" });
    var err = h("div", {});
    var btn = h("button", { class: "btn", type: "button", text: "Log in" });
    function submit() {
      clear(err);
      btn.disabled = true;
      api("/api/auth/login", { method: "POST", body: { username: username.value, password: password.value, code: code.value } }).then(function (data) {
        btn.disabled = false;
        if (!data.ok) { err.appendChild(alertBox("bad", data.error)); return; }
        state.csrf = data.csrf;
        state.username = data.username;
        enterApp();
      });
    }
    btn.addEventListener("click", submit);
    [username, password, code].forEach(function (i) {
      i.addEventListener("keydown", function (e) { if (e.key === "Enter") submit(); });
    });
    authShell("Log in", state.config.mode === "site" ? "Log in to edit " + (state.config.siteName || "your website") + "." : "Log in to Kelik Studio.", [
      err,
      field("Username", username),
      field("Password", password),
      field("Authenticator code", code, "The 6-digit code from your authenticator app."),
      btn,
    ]);
  }

  /* ---------- app shell ---------- */
  /* Grouped like a mature CMS admin menu: every screen exactly
     once, grouped Content / Appearance / Commerce / System
     (Dashboard / My Sites / Create stay ungrouped at the top). */
  var NAV = [
    { id: "dashboard", label: "Dashboard", icon: "dashboard" },
    { id: "sites", label: "My Sites", icon: "globe" },
    { id: "create", label: "Create Website", icon: "plus" },
    { id: "design-ideas", label: "Design ideas", icon: "palette" },
    { id: "edit", label: "Edit", icon: "edit", group: "Content" },
    { id: "builder", label: "Builder", icon: "builder", group: "Content" },
    { id: "posts", label: "Posts", icon: "posts", group: "Content" },
    { id: "content-types", label: "Content types", icon: "layers", group: "Content" },
    { id: "menus", label: "Pages", icon: "pages", group: "Content" },
    { id: "media", label: "Media", icon: "media", group: "Content" },
    { id: "comments", label: "Comments", icon: "comments", group: "Content" },
    { id: "inbox", label: "Form Inbox", icon: "inbox", group: "Content" },
    { id: "themes", label: "Theme presets", icon: "droplet", group: "Appearance" },
    { id: "theme-library", label: "Installed themes", icon: "grid", group: "Appearance" },
    { id: "site-editor", label: "Site editor", icon: "code", group: "Appearance" },
    { id: "customizer", label: "Customizer / Global Styles", icon: "sliders", group: "Appearance" },
    { id: "appearance-menus", label: "Menus", icon: "list", group: "Appearance" },
    { id: "appearance-widgets", label: "Widgets", icon: "widgets", group: "Appearance" },
    { id: "appearance-library", label: "Sections library", icon: "sections", group: "Appearance" },
    { id: "appearance-links", label: "Links", icon: "link", group: "Appearance" },
    { id: "headfooter", label: "Head & Footer", icon: "headfooter", group: "Appearance" },
    { id: "shop", label: "Shop", icon: "cart", group: "Commerce" },
    { id: "booking-reminders", label: "Booking", icon: "calendar", group: "Commerce" },
    { id: "publish", label: "Publish", icon: "publish", group: "System" },
    { id: "extensions", label: "Extensions", icon: "extensions", group: "System" },
    { id: "database", label: "Database", icon: "database", group: "System" },
    { id: "api", label: "Live API", icon: "link", group: "System" },
    { id: "users", label: "Users", icon: "users", group: "System" },
    { id: "transfer", label: "Export / Import", icon: "transfer", group: "System" },
    { id: "admin", label: "Admin", icon: "shield", group: "System" },
    { id: "site-settings", label: "Site settings", icon: "gear", group: "System" },
    { id: "settings", label: "Account & badge", icon: "account", group: "System" },
    { id: "forms", label: "Forms", icon: "forms", group: "System" },
    { id: "seo", label: "SEO", icon: "seo", group: "System" },
    { id: "data", label: "Data tables", icon: "database", group: "System" },
    { id: "health", label: "Site health", icon: "health", group: "System" },
    { id: "diagnostics", label: "Diagnostics", icon: "diagnostics", group: "System" },
    { id: "qa", label: "QA", icon: "qa", group: "System" },
    { id: "deploy", label: "Deploy plan", icon: "publish", group: "System" },
    { id: "source", label: "Source", icon: "code", group: "System" },
  ];

  /* Inline SVG nav icons (stroke, currentColor) — no unicode
     glyphs, no emoji, no icon font to load. */
  var NAV_ICON_PATHS = {
    dashboard: "M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z",
    globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.6 3.8 5.7 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3z",
    plus: "M12 5v14M5 12h14",
    palette: "M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.9 1.8-1.8 0-.8-.6-1.2-.6-2 0-.9.7-1.5 1.6-1.5H17a4 4 0 0 0 4-4c0-4.8-4-8.7-9-8.7zM7.5 10.5h.01M12 7.5h.01M16.5 10.5h.01",
    edit: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
    builder: "M4 4h16v16H4zM4 9h16M9 9v11",
    posts: "M6 2h8l4 4v16H6zM14 2v4h4M9 12h6M9 16h6",
    layers: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5",
    pages: "M6 3h9l3 3v15H6zM15 3v3h3",
    media: "M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4M9 8.5h.01",
    comments: "M4 5h16v11H9l-5 4z",
    inbox: "M5 5h14l2 8v6H3v-6zM3 13h6l2 3h2l2-3h6",
    droplet: "M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z",
    grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
    code: "M8 6l-6 6 6 6M16 6l6 6-6 6",
    sliders: "M5 7h8M19 7h0M5 12h2M13 12h6M5 17h10M21 17h0M16 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM10 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
    list: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
    widgets: "M4 4h16v16H4zM15 4v16M15 12h5",
    sections: "M5 4h14v16H5zM5 9.5h14M5 15h14",
    link: "M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1.5 1.5M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1.5-1.5",
    headfooter: "M4 5h16M4 19h16M9 9.5L6.5 12 9 14.5M15 9.5l2.5 2.5-2.5 2.5",
    cart: "M3 4h2l2.5 12h10L20 8H6M9.5 20h.01M17 20h.01",
    calendar: "M5 5h14v15H5zM5 10h14M8 3v4M16 3v4",
    publish: "M12 16V4M6 10l6-6 6 6M4 20h16",
    extensions: "M9 4h6v5h5v6h-5v5H9v-5H4V9h5z",
    database: "M5 5c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3zM5 5v14c0 1.7 3.1 3 7 3s7-1.3 7-3V5M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3",
    users: "M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 20v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
    transfer: "M7 4L3 8l4 4M3 8h13M17 20l4-4-4-4M21 16H8",
    shield: "M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z",
    gear: "M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5 5l2.1 2.1M16.9 16.9L19 19M19 5l-2.1 2.1M7.1 16.9L5 19",
    account: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.6-6 8-6s8 2 8 6",
    logout: "M9 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3M16 17l5-5-5-5M21 12H9",
    eye: "M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
    forms: "M6 2h12v20H6zM9 7h6M9 12h6M9 17h4",
    seo: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3M8 11h6M11 8v6",
    health: "M12 21s-7-4.6-9.3-9A5.4 5.4 0 0 1 12 6a5.4 5.4 0 0 1 9.3 6C19 16.4 12 21 12 21zM4 12h4l2-3 3 6 2-3h5",
    diagnostics: "M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
    qa: "M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11",
  };
  function navIcon(name) {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "nav-ico");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.8");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", NAV_ICON_PATHS[name] || NAV_ICON_PATHS.grid);
    svg.appendChild(path);
    return svg;
  }

  /* The current website is remembered across reloads, so a
     reload reopens the website you were working on instead of
     silently falling back to the first site in the list. */
  var SITE_ID_KEY = "kelik-current-site-id";
  function selectSite(id) {
    state.siteId = id;
    try { if (id) localStorage.setItem(SITE_ID_KEY, id); } catch (e) { /* private mode */ }
  }
  function storedSiteId() {
    try { return localStorage.getItem(SITE_ID_KEY); } catch (e) { return null; }
  }

  /* Database setup is OPTIONAL and never blocks the editor
     (Zain, 2026-12-13): Edit, Builder, Themes and every other
     screen work with no database at all. Until one is set up
     (one time, permanent, owner login stored in it) Studio
     shows a setup banner pointing at the Database screen. */
  function noticeBanner() {
    if (!state.notice) return null;
    var notice = state.notice;
    return h("div", { class: "alert alert-" + (notice.kind || "ok") }, [
      h("span", { text: notice.text }),
      h("button", {
        class: "btn btn-small btn-ghost", type: "button", text: "Dismiss",
        onclick: function () { state.notice = null; renderShell(); },
      }),
    ]);
  }

  function enterApp(freshSetup) {
    return api("/api/sites").then(function (data) {
      state.sites = data.sites || [];
      if (state.config.mode === "site") {
        selectSite(state.config.siteId);
        state.view = "edit";
      } else if (state.sites.length > 0) {
        var remembered = storedSiteId();
        var restored = state.sites.find(function (site) { return site.id === remembered; });
        selectSite(restored ? restored.id : state.sites[0].id);
        // Reopen the website you were last working on; a first
        // visit (nothing remembered) lands on My Sites.
        state.view = restored ? "edit" : "sites";
      }
      return api("/api/checklist").then(function (c) {
        state.checklist = c.checklist || [];
        var onboardingDone = false;
        try { onboardingDone = localStorage.getItem("kelik-onboarding-done") === "1"; } catch (e) { /* private mode */ }
        // Database was installed once at setup — Studio never
        // asks about it again after opening.
        if (state.config.mode === "studio" && state.sites.length === 0 && (freshSetup || !onboardingDone)) {
          startOnboarding();
          return;
        }
        renderShell();
      });
    });
  }

  function renderShell() {
    var app = document.getElementById("app");
    clear(app);
    var navItems = NAV.filter(function (n) {
      if (state.config.mode === "site" && (n.id === "sites" || n.id === "create")) return false;
      return true;
    });
    var currentSite = state.sites.find(function (site) { return site.id === state.siteId; });
    var siteName = (currentSite && currentSite.name) || state.config.siteName || "Kelik Studio";
    function isActive(n) {
      return state.view === n.id || (n.id === "media" && state.view === "media-edit");
    }
    /* Tab title follows the screen, same as hosted Studio. */
    var activeNav = NAV.find(isActive);
    document.title = (activeNav
      ? (state.view === "create" ? "Create a website" : activeNav.label) + " — "
      : "") + "Kelik Studio";
    var sidebar = h("aside", { class: "sidebar" }, [
      h("div", { class: "brand" }, [
        h("div", {}, [h("strong", { text: "Kelik Studio" }), h("span", { text: state.config.mode === "site" ? (state.config.siteName || "site admin") : "your websites, one home" })]),
      ]),
    ].concat(navItems.flatMap(function (n, i) {
      var items = [];
      if (n.group && (!navItems[i - 1] || navItems[i - 1].group !== n.group)) {
        items.push(h("div", { class: "nav-group-heading", text: n.group }));
      }
      items.push(h("button", {
        class: "nav-btn" + (isActive(n) ? " active" : ""),
        type: "button",
        "aria-current": isActive(n) ? "page" : "false",
        onclick: function () { state.view = n.id; renderShell(); },
      }, [navIcon(n.icon), h("span", { class: "nav-label", text: n.label })]));
      return items;
    })).concat([
      h("div", { class: "spacer" }),
      h("div", { class: "user-line", text: "Logged in as " + (state.username || "") }),
      h("button", {
        class: "nav-btn", type: "button",
        onclick: function () {
          api("/api/auth/logout", { method: "POST", body: {} }).then(function () { location.reload(); });
        },
      }, [navIcon("logout"), h("span", { class: "nav-label", text: "Log out" })]),
    ]));

    /* Slim top admin bar: site name, preview + publish
       shortcuts (existing routes/views only), current user. */
    var topActions = [];
    if (state.siteId && currentSite && currentSite.pages && currentSite.pages[0]) {
      topActions.push(h("a", {
        class: "topbar-btn", target: "_blank", rel: "noopener",
        href: apiBase() + "/api/site/" + encodeURIComponent(state.siteId) + "/preview/" + encodeURIComponent(currentSite.pages[0].path),
      }, [navIcon("eye"), h("span", { text: "View site" })]));
    }
    if (state.siteId) {
      topActions.push(h("button", {
        class: "topbar-btn topbar-publish", type: "button",
        onclick: function () { state.view = "publish"; renderShell(); },
      }, [navIcon("publish"), h("span", { text: "Publish" })]));
    }
    var topbar = h("header", { class: "topbar" }, [
      h("div", { class: "topbar-site" }, [
        h("strong", { text: siteName }),
        currentSite && currentSite.draft
          ? h("span", { class: "topbar-draft", text: "Draft changes" })
          : null,
      ]),
      h("div", { class: "topbar-actions" }, topActions),
      h("div", { class: "topbar-user", text: state.username || "" }),
    ]);

    var main = h("main", { class: "main view-" + state.view, id: "main" });
    var tabs = h("nav", { class: "bottom-tabs" }, navItems.map(function (n) {
      return h("button", {
        class: isActive(n) ? "active" : "",
        type: "button",
        "aria-current": isActive(n) ? "page" : "false",
        onclick: function () { state.view = n.id; renderShell(); },
      }, [navIcon(n.icon), h("span", { class: "tab-label", text: n.label.replace(" Website", "") })]);
    }));
    app.appendChild(h("div", { class: "shell" + (state.view === "builder" && state.builderMode === "full" ? " builder-full" : "") }, [
      sidebar,
      h("div", { class: "content-wrap" }, [topbar, main]),
    ]));
    app.appendChild(tabs);
    renderView(main);
  }

  function parityCtx() {
    return {
      h: h, field: field, textInput: textInput, alertBox: alertBox, clear: clear,
      siteApi: siteApi, state: state, renderShell: renderShell, needSite: needSite,
    };
  }
  function renderView(main) {
    clear(main);
    var banners = [noticeBanner()].filter(Boolean);
    if (banners.length) main.appendChild(h("div", { class: "banner-stack" }, banners));
    if (window.KelikParity) window.KelikParity.mountPalette(parityCtx());
    if (state.view === "dashboard") return window.KelikParity.renderDashboard(main, parityCtx());
    if (state.view === "content-types") return window.KelikParity.renderContentTypes(main, parityCtx());
    if (state.view === "media-edit") return window.KelikParity.renderMediaEdit(main, parityCtx());
    if (state.view === "theme-library") return window.KelikParity.renderThemeLibrary(main, parityCtx());
    if (state.view === "site-editor") return window.KelikParity.renderSiteEditor(main, parityCtx());
    if (state.view === "booking-reminders") return window.KelikParity.renderBookingReminders(main, parityCtx());
    if (state.view === "forms") return window.KelikParity.renderForms(main, parityCtx());
    if (state.view === "seo") return window.KelikParity.renderSeo(main, parityCtx());
    if (state.view === "data") return window.KelikParity.renderDataTables(main, parityCtx());
    if (state.view === "health") return window.KelikParity.renderSiteHealth(main, parityCtx());
    if (state.view === "diagnostics") return window.KelikParity.renderDiagnostics(main, parityCtx());
    if (state.view === "qa") return window.KelikParity.renderQa(main, parityCtx());
    if (state.view === "deploy") return window.KelikParity.renderDeployPlan(main, parityCtx());
    if (state.view === "source") return window.KelikParity.renderSource(main, parityCtx());
    if (state.view === "sites") return renderSites(main);
    if (state.view === "create") return renderCreate(main);
    if (state.view === "design-ideas") return renderDesignIdeas(main);
    if (state.view === "edit") return renderEdit(main);
    if (state.view === "builder") return renderBuilder(main);
    if (state.view === "themes") return renderThemes(main);
    if (state.view === "posts") return renderPosts(main);
    if (state.view === "comments") return renderComments(main);
    if (state.view === "users") return renderUsers(main);
    if (state.view === "transfer") return renderTransfer(main);
    if (state.view === "media") return renderMedia(main);
    if (state.view === "shop") return renderShop(main);
    if (state.view === "extensions") return renderExtensions(main);
    if (state.view === "menus") return renderMenus(main);
    if (state.view === "headfooter") return renderHeadFooter(main);
    if (state.view === "database") return renderDatabase(main);
    if (state.view === "api") {
      if (!state.siteId) return needSite(main);
      // Automatic same-origin Live API: this Studio server runs the
      // API core against the site's connected database and the
      // signed-in Studio session is the sign-in — no API address
      // to type, no second password.
      return window.KelikLiveApi.render(main, {
        localBase: apiBase() + "/api/site/" + encodeURIComponent(state.siteId) + "/live-api",
        csrf: state.csrf,
        username: state.username,
      });
    }
    if (state.view === "inbox") return renderInbox(main);
    if (state.view === "admin") return renderAdmin(main);
    if (state.view === "publish") return renderPublish(main);
    if (state.view === "customizer") return window.KelikSiteTools.render(main, { h: h, field: field, textInput: textInput, alertBox: alertBox, clear: clear, siteApi: siteApi, state: state, initialTab: "design", heading: "Customizer / Global Styles" });
    if (state.view === "appearance-menus") return window.KelikSiteTools.render(main, { h: h, field: field, textInput: textInput, alertBox: alertBox, clear: clear, siteApi: siteApi, state: state, initialTab: "menus", heading: "Menus" });
    if (state.view === "appearance-widgets") return window.KelikSiteTools.render(main, { h: h, field: field, textInput: textInput, alertBox: alertBox, clear: clear, siteApi: siteApi, state: state, initialTab: "widgets", heading: "Widgets" });
    if (state.view === "appearance-library") return window.KelikSiteTools.render(main, { h: h, field: field, textInput: textInput, alertBox: alertBox, clear: clear, siteApi: siteApi, state: state, initialTab: "library", heading: "Sections library" });
    if (state.view === "appearance-links") return window.KelikSiteTools.render(main, { h: h, field: field, textInput: textInput, alertBox: alertBox, clear: clear, siteApi: siteApi, state: state, initialTab: "links", heading: "Links" });
    if (state.view === "site-settings") return window.KelikSiteTools.render(main, { h: h, field: field, textInput: textInput, alertBox: alertBox, clear: clear, siteApi: siteApi, state: state, initialTab: "settings", heading: "Site settings" });
    if (state.view === "settings") return renderSettings(main);
    // Legacy combined view id: old hash aliases / dashboard links
    // outside this file still land here. Send them to the single
    // Sections library screen instead of a blank page; remove
    // once those links point at the single-screen ids above.
    if (state.view === "sitetools") { state.view = "appearance-library"; renderShell(); return; }
    /* Unknown view id (stale link/palette entry): land on the
     * Dashboard instead of a blank main panel. */
    state.view = "dashboard";
    renderShell();
  }

  function needSite(main) {
    main.appendChild(h("div", { class: "card" }, [
      h("h2", { text: "No website selected yet" }),
      h("p", { class: "sub", text: "Create your first website, then come back here to edit it." }),
      h("button", { class: "btn", type: "button", text: "Create a website", onclick: function () { state.view = "create"; renderShell(); } }),
    ]));
  }

  /* ---------- My Sites ---------- */
  function checklistCard() {
    var done = state.checklist.every(function (c) { return c.done; });
    if (done || state.checklist.length === 0) return null;
    return h("div", { class: "card" }, [
      h("h3", { text: "Setup checklist" }),
      h("ul", { class: "checklist" }, state.checklist.map(function (c) {
        return h("li", {}, [
          h("span", { class: "tick " + (c.done ? "tick-done" : "tick-todo"), text: c.done ? "✓" : "·" }),
          h("span", { text: c.label }),
        ]);
      })),
    ]);
  }

  function renderSites(main) {
    main.appendChild(h("h1", { text: "My Sites" }));
    main.appendChild(h("p", { class: "sub", text: "Every website you manage with Kelik. Pick one to edit, or create a new one." }));
    var card = checklistCard();
    if (card) main.appendChild(card);
    if (state.sites.length === 0) {
      main.appendChild(h("h2", { text: "No websites yet" }));
      main.appendChild(h("p", { class: "sub", text: "Create your first website — nothing is required. Answer a few questions, start blank, or build your own theme." }));
      var emptyHolder = h("div", {});
      main.appendChild(emptyHolder);
      renderCreateOptions(emptyHolder, {
        onWizard: function () { state.createMode = "wizard"; state.view = "create"; renderShell(); },
        onCreated: openCreatedSite,
      });
      return;
    }
    main.appendChild(h("div", { class: "grid" }, state.sites.map(function (site) {
      return h("div", { class: "card" }, [
        h("div", { class: "spread" }, [
          h("h3", { text: site.name }),
          h("span", { class: "badge " + (site.draft ? "badge-draft" : "badge-live"), text: site.draft ? "Draft changes" : "Published" }),
        ]),
        h("p", { class: "sub", text: site.pages.length + " page(s)" + (site.lastPublish ? " · last published " + new Date(site.lastPublish).toLocaleString() : " · never published") }),
        h("div", { class: "row" }, [
          h("button", { class: "btn btn-small", type: "button", text: "Edit", onclick: function () { selectSite(site.id); state.view = "edit"; renderShell(); } }),
          h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Publish", onclick: function () { selectSite(site.id); state.view = "publish"; renderShell(); } }),
        ]),
      ]);
    })));
  }

  /* ---------- Create Website (brief wizard) ---------- */
  function emptyBrief() {
    return {
      type: "generic-business",
      name: "",
      tagline: "",
      description: "",
      services: [{ name: "", price: "", description: "" }],
      contact: { phone: "", email: "", whatsapp: "" },
      location: { city: "", areas: [] },
      hoursText: "",
      photos: [],
      brand: { primary: "#0B57D0", accent: "#B45309", background: "#FFFFFF", ink: "#14213D" },
      tone: "friendly",
    };
  }

  /* A created website opens immediately — Edit, or Themes for
     "Build my theme" — never diverted to Database setup. The
     selection is remembered, so a reload reopens this website. */
  function openCreatedSite(result, targetView) {
    selectSite(result.id);
    state.pagePath = null;
    state.selected = null;
    return refreshSites().then(function () {
      var site = state.sites.find(function (s) { return s.id === result.id; });
      var name = result.name || (site && site.name) || "My Website";
      state.notice = {
        kind: "ok",
        text: "Website created — \u201c" + name + "\u201d is open " +
          (targetView === "themes" ? "in Themes, ready for your own theme." : "below, ready to edit.") +
          " Database setup is optional; do it any time from the Database screen.",
      };
      state.view = targetView === "themes" ? "themes" : "edit";
      renderShell();
    });
  }

  /* The three ways in — nothing required, ever. Used on the
     Create screen, the empty My Sites screen and onboarding.
     opts.onWizard() shows the questions; opts.onCreated(result,
     targetView) receives blank/theme creations. */
  function renderCreateOptions(holder, opts) {
    clear(holder);
    var err = h("div", {});
    var buttons = [];
    function createBlank(targetView) {
      buttons.forEach(function (b) { b.disabled = true; });
      clear(err);
      err.appendChild(alertBox("info", "Creating your website\u2026"));
      api("/api/sites/create", { method: "POST", body: { blank: true } }).then(function (data) {
        if (!data.ok) {
          buttons.forEach(function (b) { b.disabled = false; });
          clear(err);
          err.appendChild(alertBox("bad", data.error || "The website could not be created."));
          return;
        }
        opts.onCreated(data, targetView);
      }).catch(function () {
        buttons.forEach(function (b) { b.disabled = false; });
        clear(err);
        err.appendChild(alertBox("bad", "The website could not be created — Kelik Studio could not reach its server."));
      });
    }
    function optionCard(title, text, actionLabel, onclick) {
      var btn = h("button", { class: "card pick-card", type: "button", onclick: onclick }, [
        h("h3", { text: title }),
        h("p", { class: "sub", text: text }),
        h("span", { class: "btn btn-small", text: actionLabel }),
      ]);
      buttons.push(btn);
      return btn;
    }
    holder.appendChild(h("div", { class: "grid" }, [
      optionCard(
        "Answer questions",
        "Tell Kelik about the business and it builds the website for you. Every answer is optional — skip anything and change it later.",
        "Start the questions",
        function () { opts.onWizard(); }
      ),
      optionCard(
        "Start blank",
        "A minimal website with one home page. No questions — add pages and blocks yourself in Edit and Builder.",
        "Create blank website",
        function () { createBlank("edit"); }
      ),
      optionCard(
        "Build my theme",
        "Start blank and go straight to Themes, where you can make your own theme — colours, layout, header and footer — your way.",
        "Create and open Themes",
        function () { createBlank("themes"); }
      ),
    ]));
    holder.appendChild(err);
  }

  /* Design ideas picker (Zain 2026-12-16): same words/screen as
   * hosted Studio. Apply creates a real website through the same
   * brief API as Create Website, with the trained style/palette/
   * page focus in the brief; previews are the compiled site's own
   * preview route. Undo returns to the previous website. */
  var designIdeasPreviousSiteId = null;
  function renderDesignIdeas(main) {
    var styles = ["Swiss grid", "Editorial magazine", "Minimal monochrome", "Warm handmade", "Bold brutalist", "Soft rounded", "Retro 1970s", "High-contrast dark", "Photo-led", "Illustration-led"];
    var palettes = ["navy and amber", "forest and cream", "charcoal and lime", "terracotta and sand", "black and white with red", "teal and coral", "plum and blush", "cobalt and white", "olive and mustard", "slate and sky"];
    var focuses = ["home page", "booking or enquiry flow", "pricing page", "services page", "admin dashboard", "customer portal", "mobile app home screen", "checkout and payment screen", "onboarding flow", "contact page", "about page", "booking page"];
    function picker(values) {
      return h("select", { class: "input" }, values.map(function (v) {
        return h("option", { value: v, text: v });
      }));
    }
    var current = state.sites.find(function (s) { return s.id === state.siteId; });
    var name = textInput((current && current.name) || "My Website", {});
    var type = h("select", { class: "input" }, []);
    api("/api/packs").then(function (data) {
      (data.packs || []).forEach(function (pack) {
        type.appendChild(h("option", { value: pack.id, text: pack.label }));
      });
    }).catch(function () {});
    var style = picker(styles);
    var palette = picker(palettes);
    var focus = picker(focuses);
    var result = h("div", {});
    var previewHolder = h("div", {});
    function showPreviews(siteId) {
      clear(previewHolder);
      var src = apiBase() + "/api/site/" + encodeURIComponent(siteId) + "/preview/";
      var desktop = h("iframe", { title: "Design idea desktop preview", style: "width:100%;height:420px;border:1px solid #ccc;border-radius:8px" });
      desktop.src = src;
      var phone = h("iframe", { title: "Design idea phone preview", style: "width:390px;max-width:100%;height:520px;border:1px solid #ccc;border-radius:8px" });
      phone.src = src;
      previewHolder.appendChild(h("h3", { text: "Desktop preview" }));
      previewHolder.appendChild(desktop);
      previewHolder.appendChild(h("h3", { text: "Phone preview (390px)" }));
      previewHolder.appendChild(phone);
    }
    var undo = h("button", { class: "btn", type: "button", text: "Undo \u2014 back to previous site", onclick: function () {
      if (!designIdeasPreviousSiteId) return;
      selectSite(designIdeasPreviousSiteId);
      designIdeasPreviousSiteId = null;
      state.notice = { kind: "ok", text: "Undone \u2014 previous site restored." };
      renderShell();
    } });
    undo.disabled = !designIdeasPreviousSiteId;
    var apply = h("button", { class: "btn btn-primary", type: "button", text: "Apply design idea", onclick: function () {
      apply.disabled = true;
      clear(result);
      result.appendChild(alertBox("info", "Generating real Kelik source and compiling\u2026"));
      var brief = {
        name: name.value.trim() || "My Website",
        type: type.value || undefined,
        design: { style: style.value + " style", palette: palette.value + " palette", pageFocus: focus.value },
        request: focus.value + ", " + style.value + " style, " + palette.value + " palette",
      };
      api("/api/sites/create", { method: "POST", body: { brief: brief } }).then(function (data) {
        apply.disabled = false;
        clear(result);
        if (!data.ok) {
          result.appendChild(alertBox("bad", data.error || "Could not generate the design idea."));
          return;
        }
        designIdeasPreviousSiteId = state.siteId;
        selectSite(data.id);
        result.appendChild(h("p", {}, [
          h("strong", { text: "Applied: " }),
          document.createTextNode(style.value + " \u00b7 " + palette.value + " \u00b7 " + focus.value),
        ]));
        result.appendChild(h("p", { text: "Real Kelik source generated and compiled by the Studio server \u2014 the previews are the compiled page. Undo brings the previous site back." }));
        undo.disabled = false;
        showPreviews(data.id);
        refreshSites();
      }).catch(function () {
        apply.disabled = false;
        clear(result);
        result.appendChild(alertBox("bad", "Could not generate \u2014 Kelik Studio could not reach its server."));
      });
    } });
    main.appendChild(h("h1", { text: "Design ideas" }));
    main.appendChild(h("p", { class: "sub", text: "Pick a trained style, palette and page focus. Kelik regenerates real Kelik source, compiles it, and shows the result with proof, budget and contrast checks. Nothing is faked \u2014 the preview is the compiled page." }));
    main.appendChild(h("div", { class: "card" }, [
      field("Business name", name),
      field("Business type", type),
      field("Style (10 trained)", style),
      field("Palette (10 trained)", palette),
      field("Page focus", focus),
      h("div", { class: "shop-actions" }, [apply, undo]),
      result,
    ]));
    main.appendChild(previewHolder);
    if (state.siteId) showPreviews(state.siteId);
  }

  function renderCreate(main) {
    main.appendChild(h("h1", { text: "Create a website" }));
    main.appendChild(h("p", { class: "sub", text: "Nothing is required. Answer a few questions, start blank, or build your own theme — you can change everything afterwards." }));
    var optionsHolder = h("div", {});
    main.appendChild(optionsHolder);
    var wizardHolder = h("div", {});
    main.appendChild(wizardHolder);
    function showWizard() {
      state.createMode = "wizard";
      renderBriefWizard(wizardHolder, function (result) { openCreatedSite(result, "edit"); });
    }
    renderCreateOptions(optionsHolder, {
      onWizard: showWizard,
      onCreated: openCreatedSite,
    });
    if (state.createMode === "wizard") showWizard();
  }

  function refreshSites() {
    return api("/api/sites").then(function (data) {
      state.sites = data.sites || [];
      return api("/api/checklist").then(function (c) { state.checklist = c.checklist || []; });
    });
  }

  function renderBriefWizard(holder, onCreated) {
    var brief = emptyBrief();
    var step = 0;
    var steps = ["Business type", "Name & story", "Services & prices", "Contact & photos", "Colours & style", "Review"];
    function draw() {
      clear(holder);
      var dots = h("div", { class: "steps-progress" }, steps.map(function (s, i) {
        return h("span", { class: "dot" + (i === step ? " on" : i < step ? " done" : ""), title: s });
      }).concat([h("span", { class: "sub", text: "Step " + (step + 1) + " of " + steps.length + " — " + steps[step] })]));
      var card = h("div", { class: "card" }, [dots]);
      var err = h("div", {});
      card.appendChild(err);
      var body = h("div", {});
      card.appendChild(body);

      if (step === 0) {
        body.appendChild(h("h2", { text: "What kind of business is it?" }));
        var grid = h("div", { class: "pack-grid" });
        body.appendChild(grid);
        api("/api/packs").then(function (data) {
          (data.packs || []).forEach(function (pack) {
            grid.appendChild(h("button", {
              class: "pack-card" + (brief.type === pack.id ? " active" : ""), type: "button",
              onclick: function () { brief.type = pack.id; draw(); },
            }, [h("strong", { text: pack.label })]));
          });
        });
      } else if (step === 1) {
        body.appendChild(h("h2", { text: "Name & story" }));
        var name = textInput(brief.name, { placeholder: "e.g. PassFirst Driving School" });
        name.addEventListener("input", function () { brief.name = name.value; });
        var tagline = textInput(brief.tagline, { placeholder: "One short line, e.g. Patient manual lessons in Luton" });
        tagline.addEventListener("input", function () { brief.tagline = tagline.value; });
        var desc = h("textarea", { class: "input", placeholder: "Two or three sentences about the business, in the words a customer would use." });
        desc.value = brief.description;
        desc.addEventListener("input", function () { brief.description = desc.value; });
        body.appendChild(h("p", { class: "sub", text: "Everything here is optional — leave the name blank and Kelik calls it \u201cMy Website\u201d until you rename it." }));
        body.appendChild(field("Business name (optional)", name));
        body.appendChild(field("Tagline (optional)", tagline));
        body.appendChild(field("About the business (optional)", desc));
      } else if (step === 2) {
        body.appendChild(h("h2", { text: "Services & prices" }));
        body.appendChild(h("p", { class: "sub", text: "Add the real services and prices. Kelik never invents prices — anything you leave blank becomes a to-do on the site." }));
        var list = h("div", {});
        body.appendChild(list);
        function drawServices() {
          clear(list);
          brief.services.forEach(function (svc, i) {
            var n = textInput(svc.name, { placeholder: "Service name" });
            n.addEventListener("input", function () { svc.name = n.value; });
            var p = textInput(svc.price, { placeholder: "Price, e.g. £38 per hour" });
            p.addEventListener("input", function () { svc.price = p.value; });
            var d = textInput(svc.description, { placeholder: "Short description (optional)" });
            d.addEventListener("input", function () { svc.description = d.value; });
            list.appendChild(h("div", { class: "card" }, [
              field("Service " + (i + 1), n),
              field("Price", p),
              field("Description", d),
              brief.services.length > 1 ? h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Remove", onclick: function () { brief.services.splice(i, 1); drawServices(); } }) : null,
            ]));
          });
        }
        drawServices();
        body.appendChild(h("button", { class: "btn btn-ghost", type: "button", text: "+ Add a service", onclick: function () { brief.services.push({ name: "", price: "", description: "" }); drawServices(); } }));
      } else if (step === 3) {
        body.appendChild(h("h2", { text: "Contact & photos" }));
        var phone = textInput(brief.contact.phone, { placeholder: "07700 900123" });
        phone.addEventListener("input", function () { brief.contact.phone = phone.value; });
        var email = textInput(brief.contact.email, { placeholder: "hello@example.co.uk" });
        email.addEventListener("input", function () { brief.contact.email = email.value; });
        var whatsapp = textInput(brief.contact.whatsapp, { placeholder: "+44 7123 456789 (optional)" });
        whatsapp.addEventListener("input", function () { brief.contact.whatsapp = whatsapp.value; });
        var city = textInput(brief.location.city, { placeholder: "Town or city" });
        city.addEventListener("input", function () { brief.location.city = city.value; });
        var areas = textInput(brief.location.areas.join(", "), { placeholder: "Areas covered, separated by commas" });
        areas.addEventListener("input", function () { brief.location.areas = areas.value.split(",").map(function (s) { return s.trim(); }).filter(Boolean); });
        var hours = textInput(brief.hoursText, { placeholder: "e.g. Monday to Saturday, 8am to 8pm" });
        hours.addEventListener("input", function () { brief.hoursText = hours.value; });
        body.appendChild(field("Phone", phone));
        body.appendChild(field("WhatsApp (optional)", whatsapp, "Leave blank if you do not use WhatsApp for the business."));
        body.appendChild(field("Email", email));
        body.appendChild(field("Town / city", city));
        body.appendChild(field("Areas covered", areas));
        body.appendChild(field("Opening hours", hours));
        body.appendChild(h("h3", { text: "Photos" }));
        body.appendChild(h("p", { class: "sub", text: "Real photos work best. They are checked, resized and cleaned automatically." }));
        var photoGrid = h("div", { class: "photo-grid" });
        body.appendChild(photoGrid);
        var fileInput = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/gif" });
        fileInput.addEventListener("change", function () {
          var file = fileInput.files[0];
          if (!file) return;
          file.arrayBuffer().then(function (buf) {
            return api("/api/staging/upload", { method: "POST", raw: buf });
          }).then(function (data) {
            if (!data.ok) { err.appendChild(alertBox("bad", data.error)); return; }
            var alt = window.prompt("Describe this photo in a few words (for people who cannot see it):", "");
            brief.photos.push({ src: "staging:" + data.id, alt: alt || "Photo of " + (brief.name || "the business") });
            var img = h("img", { alt: alt || "" });
            img.src = URL.createObjectURL(file);
            photoGrid.appendChild(img);
          });
        });
        body.appendChild(fileInput);
      } else if (step === 4) {
        body.appendChild(h("h2", { text: "Colours & style" }));
        [["primary", "Main colour"], ["accent", "Accent colour"], ["background", "Background"], ["ink", "Text colour"]].forEach(function (pair) {
          var picker = h("input", { type: "color" });
          picker.value = brief.brand[pair[0]];
          picker.addEventListener("input", function () { brief.brand[pair[0]] = picker.value.toUpperCase(); });
          body.appendChild(h("div", { class: "colour-row" }, [picker, h("span", { text: pair[1] })]));
        });
        var tone = h("select", { class: "input" }, ["friendly", "professional", "premium", "playful"].map(function (t) {
          var opt = h("option", { value: t, text: t });
          if (brief.tone === t) opt.selected = true;
          return opt;
        }));
        tone.addEventListener("change", function () { brief.tone = tone.value; });
        body.appendChild(field("Tone of voice", tone, "Kelik checks contrast for you — if a colour is hard to read, it adjusts it and tells you."));
      } else if (step === 5) {
        body.appendChild(h("h2", { text: "Review" }));
        body.appendChild(h("p", { class: "sub", text: "Check your answers, then build your website. Everything can be changed afterwards in Edit and Builder." }));
        var summary = [
          ["Business type", brief.type || "—"],
          ["Name", brief.name || "My Website"],
          ["Tagline", brief.tagline || "—"],
          ["Services", brief.services.filter(function (x) { return x.name.trim(); }).length + " added"],
          ["Phone", brief.contact.phone || "—"],
          ["Email", brief.contact.email || "—"],
          ["Town / city", brief.location.city || "—"],
        ];
        summary.forEach(function (row) {
          body.appendChild(h("p", { class: "sub" }, [h("strong", { text: row[0] + ": " }), row[1]]));
        });
      }
      var nav = h("div", { class: "spread" }, [
        step > 0 ? h("button", { class: "btn btn-ghost", type: "button", text: "Back", onclick: function () { step -= 1; draw(); } }) : h("span", {}),
        step < steps.length - 1
          ? h("button", { class: "btn", type: "button", text: "Next", onclick: function () {
              // Nothing is required — every step can be skipped
              // through with Next, blank answers and all.
              step += 1; draw();
            } })
          : h("button", { class: "btn", type: "button", text: "Build my website", onclick: function () {
              err.appendChild(alertBox("info", "Building your website…"));
              var clean = JSON.parse(JSON.stringify(brief));
              if (!String(clean.name || "").trim()) delete clean.name; // defaults to "My Website"
              clean.services = clean.services.filter(function (s) { return s.name.trim(); });
              ["tagline", "description", "hoursText"].forEach(function (k) { if (!String(clean[k] || "").trim()) delete clean[k]; });
              ["phone", "email", "whatsapp"].forEach(function (k) { if (!String(clean.contact[k] || "").trim()) delete clean.contact[k]; });
              if (!String(clean.location.city || "").trim()) delete clean.location.city;
              api("/api/sites/create", { method: "POST", body: { brief: clean } }).then(function (data) {
                if (!data.ok) { clear(err); err.appendChild(alertBox("bad", data.error)); return; }
                onCreated(data);
              });
            } }),
      ]);
      card.appendChild(nav);
      card.appendChild(h("p", { class: "help-line", text: "Nothing is required — press Next to skip a step. Every answer can be changed later in Edit and Admin." }));
      holder.appendChild(card);
    }
    draw();
  }

  /* ---------- onboarding wizard ---------- */
  function startOnboarding() {
    var step = 0;
    try { step = Number(localStorage.getItem("kelik-onboarding-step") || 0) || 0; } catch (e) { /* ignore */ }
    var app = document.getElementById("app");
    var total = 5;
    function saveStep() { try { localStorage.setItem("kelik-onboarding-step", String(step)); } catch (e) { /* ignore */ } }
    function finish() {
      try { localStorage.setItem("kelik-onboarding-done", "1"); localStorage.removeItem("kelik-onboarding-step"); } catch (e) { /* ignore */ }
      renderShell();
    }
    function draw() {
      clear(app);
      var wrap = h("div", { class: "wizard" });
      var dots = h("div", { class: "steps-progress" }, [0, 1, 2, 3, 4].map(function (i) {
        return h("span", { class: "dot" + (i === step ? " on" : i < step ? " done" : "") });
      }).concat([h("span", { class: "sub", text: "Getting started — step " + (step + 1) + " of " + total })]));
      var card = h("div", { class: "card" }, [dots]);
      var body = h("div", {});
      card.appendChild(body);
      if (step === 0) {
        body.appendChild(h("h1", { text: "Welcome to Kelik Studio" }));
        body.appendChild(h("p", { class: "sub", text: "Kelik builds fast, secure websites from a few answers — then proves every page is correct before it goes live. This short guide sets up your first website." }));
        body.appendChild(h("ul", { class: "checklist" }, [
          h("li", {}, [h("span", { class: "tick tick-done", text: "1" }), h("span", { text: "Answer questions, start blank, or build your own theme — nothing is required" })]),
          h("li", {}, [h("span", { class: "tick tick-done", text: "2" }), h("span", { text: "Kelik builds and checks the site, then opens it for editing" })]),
          h("li", {}, [h("span", { class: "tick tick-done", text: "3" }), h("span", { text: "Click anything to edit it, then publish" })]),
        ]));
              } else if (step === 1) {
        body.appendChild(h("h1", { text: "Create your first website" }));
        body.appendChild(h("p", { class: "sub", text: "Nothing is required — pick whichever way suits you. Your website opens as soon as it is created." }));
        var holder = h("div", {});
        body.appendChild(holder);
        var wizardHolder = h("div", {});
        body.appendChild(wizardHolder);
        function onboardingCreated(result, targetView) {
          // Created = open: leave the guide and land in Edit
          // (or Themes for "Build my theme").
          try { localStorage.setItem("kelik-onboarding-done", "1"); localStorage.removeItem("kelik-onboarding-step"); } catch (e) { /* ignore */ }
          openCreatedSite(result, targetView);
        }
        renderCreateOptions(holder, {
          onWizard: function () {
            renderBriefWizard(wizardHolder, function (result) { onboardingCreated(result, "edit"); });
          },
          onCreated: onboardingCreated,
        });
      } else if (step === 2) {
        body.appendChild(h("h1", { text: "Your website is built" }));
        body.appendChild(h("p", { class: "sub", text: "Open the editor to see it. Click any text or photo to change it. Anything Kelik still needs (like a price) is listed as a to-do — the site never invents facts." }));
        body.appendChild(h("button", { class: "btn", type: "button", text: "Open the editor", onclick: function () { state.view = "edit"; finish(); } }));
      } else if (step === 3) {
        body.appendChild(h("h1", { text: "Publish when ready" }));
        body.appendChild(h("p", { class: "sub", text: "Publishing rebuilds the site and runs Kelik's proof check. If anything fails, your live site stays untouched and Kelik explains why in plain words. Every publish is saved in History, so you can always go back." }));
        body.appendChild(h("button", { class: "btn", type: "button", text: "Go to Publish", onclick: function () { state.view = "publish"; finish(); } }));
      } else if (step === 4) {
        body.appendChild(h("h1", { text: "You are set up" }));
        body.appendChild(h("p", { class: "sub", text: "Your site is ready. Its own admin panel lives at /admin/ on the published site — hand that link and its login to the site owner. Going live on the internet takes one extra step (connecting the GitHub backend) — the Publish page explains it." }));
        body.appendChild(h("button", { class: "btn", type: "button", text: "Open Kelik Studio", onclick: finish }));
      }
      var nav = h("div", { class: "spread" }, [
        step > 0 ? h("button", { class: "btn btn-ghost", type: "button", text: "Back", onclick: function () { step -= 1; saveStep(); draw(); } }) : h("button", { class: "btn btn-ghost", type: "button", text: "Skip guide", onclick: finish }),
        step === 0 ? h("button", { class: "btn", type: "button", text: "Start", onclick: function () { step = 1; saveStep(); draw(); } })
          : step === 4 ? h("button", { class: "btn", type: "button", text: "Open Kelik Studio", onclick: finish })
          : step === 2 || step === 3 ? h("button", { class: "btn btn-ghost", type: "button", text: "Continue guide", onclick: function () { step += 1; saveStep(); draw(); } })
          : h("span", {}),
      ]);
      if (step !== 1) card.appendChild(nav);
      else card.appendChild(h("div", { class: "spread" }, [h("button", { class: "btn btn-ghost", type: "button", text: "Skip guide", onclick: finish })]));
      wrap.appendChild(card);
      app.appendChild(wrap);
    }
    draw();
  }

  /* ---------- Edit ---------- */
  function loadModel() {
    return siteApi("/model").then(function (data) {
      if (!data.ok) throw new Error(data.error || "Could not load the site.");
      state.model = data.model;
      state.diagnostics = data.diagnostics || [];
      state.draft = data.draft;
      state.history = Array.isArray(data.history) ? data.history : [];
      if (!state.pagePath || !state.model.pages.some(function (p) { return p.path === state.pagePath; })) {
        state.pagePath = state.model.pages[0] ? state.model.pages[0].path : null;
      }
      return data;
    });
  }

  function problemsPanel() {
    var problems = state.diagnostics.filter(function (d) { return d.severity === "error"; });
    var warnings = state.diagnostics.filter(function (d) { return d.severity === "warning"; });
    if (problems.length === 0 && warnings.length === 0) return null;
    var card = h("div", { class: "card" }, [h("h3", { text: problems.length ? "Needs fixing before publishing" : "Suggestions" })]);
    function problemBox(d) {
      var box = h("div", { class: "problem" }, [
        h("div", { text: d.plain }),
        h("div", { class: "tech", text: d.code + " — " + d.technical }),
      ]);
      if (d.fixEdits && d.file) {
        box.appendChild(h("button", {
          class: "btn btn-small", type: "button", text: "Fix it for me",
          onclick: function () {
            siteApi("/fix", { method: "POST", body: { file: d.file, fixEdits: d.fixEdits } }).then(function (r) {
              if (r.ok) { loadModel().then(function () { renderShell(); }); }
            });
          },
        }));
      }
      return box;
    }
    problems.forEach(function (d) { card.appendChild(problemBox(d)); });
    if (warnings.length) {
      var details = h("details", {}, [
        h("summary", { text: warnings.length + " suggestion" + (warnings.length === 1 ? "" : "s") + " (optional)" }),
      ]);
      warnings.forEach(function (d) { details.appendChild(problemBox(d)); });
      card.appendChild(details);
    }
    return card;
  }

  function renderEdit(main) {
    if (!state.siteId) return needSite(main);
    main.appendChild(h("h1", { text: "Edit" }));
    main.appendChild(h("p", { class: "sub", text: "Click any text or photo in the preview to change it. Changes are drafts until you publish." }));
    var holder = h("div", {}, [alertBox("info", "Loading your site…")]);
    main.appendChild(holder);
    loadModel().then(function () {
      clear(holder);
      var problems = problemsPanel();
      if (problems) holder.appendChild(problems);
      var page = state.model.pages.find(function (p) { return p.path === state.pagePath; }) || state.model.pages[0];
      if (!page) { holder.appendChild(alertBox("bad", "This site has no pages yet.")); return; }

      var pageSelect = h("select", { class: "input" }, state.model.pages.map(function (p) {
        var opt = h("option", { value: p.path, text: p.label + " (" + cleanPath(p.path) + ")" });
        if (p.path === page.path) opt.selected = true;
        return opt;
      }));
      pageSelect.addEventListener("change", function () { state.pagePath = pageSelect.value; state.selected = null; renderShell(); });

      var seg = h("div", { class: "seg" }, ["desktop", "mobile"].map(function (d) {
        return h("button", {
          class: state.device === d ? "active" : "", type: "button", text: d === "desktop" ? "Desktop" : "Phone",
          onclick: function () { state.device = d; renderShell(); },
        });
      }));

      var iframe = h("iframe", {
        class: "preview-frame" + (state.device === "mobile" ? " mobile" : ""),
        sandbox: "allow-scripts",
        title: "Website preview — click text or photos to edit",
      });
      iframe.src = apiBase() + "/api/site/" + encodeURIComponent(state.siteId) + "/preview/" + encodeURIComponent(page.path);

      var inspector = h("div", {});
      function drawInspector() {
        clear(inspector);
        if (!state.selected) {
          inspector.appendChild(h("div", { class: "card" }, [
            h("h3", { text: "Click something to edit" }),
            h("p", { class: "sub", text: "Click text or a photo in the preview, or pick from the list below." }),
          ]));
        } else {
          inspector.appendChild(inspectorCard(page));
        }
        var listCard = h("div", { class: "card" }, [h("h3", { text: "All text on this page" })]);
        var list = h("div", { class: "text-list" });
        page.editables.forEach(function (e) {
          list.appendChild(h("button", {
            class: "text-item", type: "button",
            onclick: function () { state.selected = { editable: e, file: page.file }; drawInspector(); },
          }, [
            h("span", { class: "kind", text: e.isImage ? "Photo" : e.kind }),
            h("div", { class: "val", text: e.isImage ? (e.alt || e.text) : e.text }),
          ]));
        });
        listCard.appendChild(list);
        inspector.appendChild(listCard);
      }

      function inspectorCard(pg) {
        var e = state.selected.editable;
        var err = h("div", {});
        var card = h("div", { class: "card" }, [h("h3", { text: e.isImage ? "Change this photo" : "Edit text" }), err]);
        if (e.isImage) {
          var fileInput = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/gif" });
          var altInput = textInput(e.alt || "", { placeholder: "Describe the photo" });
          var uploadedPath = null;
          fileInput.addEventListener("change", function () {
            var file = fileInput.files[0];
            if (!file) return;
            file.arrayBuffer().then(function (buf) {
              return siteApi("/upload", { method: "POST", raw: buf });
            }).then(function (data) {
              if (!data.ok) { err.appendChild(alertBox("bad", data.error)); return; }
              uploadedPath = data.path;
              err.appendChild(alertBox("ok", "Photo ready — press Save to use it."));
            });
          });
          card.appendChild(field("New photo", fileInput, "Checked and resized automatically. SVG files are not accepted."));
          card.appendChild(h("button", {
            class: "btn btn-small btn-ghost", type: "button", text: "Choose from Media library",
            onclick: function () {
              mediaPicker(function (m) {
                uploadedPath = m.path;
                if (m.alt) altInput.value = m.alt;
                err.appendChild(alertBox("ok", "Library photo chosen — press Save to use it."));
              });
            },
          }));
          card.appendChild(field("Photo description (alt text)", altInput, "Helps visitors who cannot see the photo, and helps Google."));
          card.appendChild(h("button", {
            class: "btn", type: "button", text: "Save photo",
            onclick: function () {
              var chain = Promise.resolve();
              if (uploadedPath) {
                chain = chain.then(function () {
                  return siteApi("/edit", { method: "POST", body: { file: pg.file, section: e.section, path: e.path, value: uploadedPath } });
                });
              }
              chain.then(function () {
                return siteApi("/edit", { method: "POST", body: { file: pg.file, section: e.section, path: e.path.replace("#prop:SOURCE", "#prop:ALT"), value: altInput.value } });
              }).then(function (r) {
                if (!r.ok) { err.appendChild(alertBox("bad", r.error)); return; }
                state.selected = null;
                loadModel().then(function () { renderShell(); });
              });
            },
          }));
        } else {
          var area = h("textarea", { class: "input" });
          area.value = e.text;
          card.appendChild(field("Text", area));
          card.appendChild(h("div", { class: "row" }, [
            h("button", {
              class: "btn", type: "button", text: "Save",
              onclick: function () {
                siteApi("/edit", { method: "POST", body: { file: pg.file, section: e.section, path: e.path, value: area.value } }).then(function (r) {
                  if (!r.ok) { err.appendChild(alertBox("bad", r.error)); return; }
                  state.selected = null;
                  loadModel().then(function () { renderShell(); });
                });
              },
            }),
            h("button", { class: "btn btn-ghost", type: "button", text: "Cancel", onclick: function () { state.selected = null; drawInspector(); } }),
          ]));
        }
        return card;
      }

      window.onmessage = function (ev) {
        if (ev.source !== iframe.contentWindow) return;
        var data = ev.data;
        if (!data || data.kelikEdit !== 1 || !data.editable) return;
        state.selected = { editable: data.editable, file: page.file };
        drawInspector();
        inspector.scrollIntoView({ behavior: "smooth", block: "nearest" });
      };

      holder.appendChild(h("div", { class: "card" }, [
        h("div", { class: "spread" }, [
          h("div", { style: "min-width:220px;flex:1" }, [field("Page", pageSelect)]),
          seg,
          h("span", { class: "badge " + (state.draft ? "badge-draft" : "badge-live"), text: state.draft ? "Draft changes — not published" : "Published" }),
        ]),
        iframe,
        h("p", { class: "help-line", text: "Preview shows the HTML rendering; publishing uses the site's chosen format and runs the full proof check." }),
      ]));
      holder.appendChild(inspector);
      drawInspector();
    }).catch(function (e) {
      clear(holder);
      holder.appendChild(alertBox("bad", e.message || "Could not load the site."));
    });
  }

  /* ---------- Admin ---------- */
  function renderAdmin(main) {
    if (!state.siteId) return needSite(main);
    main.appendChild(h("h1", { text: "Admin" }));
    main.appendChild(h("p", { class: "sub", text: "Lists, colours and business details for this site. Layout changes live in the visual editor." }));
    var holder = h("div", {}, [alertBox("info", "Loading…")]);
    main.appendChild(holder);
    loadModel().then(function () {
      clear(holder);
      var tabs = h("div", { class: "tabs-row" }, [
        ["lists", "Lists & prices"], ["colours", "Colours"], ["settings", "Business details"],
      ].map(function (t) {
        return h("button", {
          class: "tab-btn" + (state.adminTab === t[0] ? " active" : ""), type: "button", text: t[1],
          onclick: function () { state.adminTab = t[0]; renderShell(); },
        });
      }));
      holder.appendChild(tabs);
      if (state.adminTab === "lists") holder.appendChild(listsPanel());
      else if (state.adminTab === "colours") holder.appendChild(coloursPanel());
      else holder.appendChild(settingsPanel());
    });
  }

  function listsPanel() {
    var wrap = h("div", {});
    if (state.model.tables.length === 0) {
      wrap.appendChild(h("div", { class: "card" }, [
        h("h3", { text: "No lists on this site yet" }),
        h("p", { class: "sub", text: "Lists (prices, reviews, passes) appear here when the site uses DATA tables. Text prices can be edited in Edit." }),
      ]));
      return wrap;
    }
    state.model.tables.forEach(function (table) {
      var card = h("div", { class: "card" }, [h("h3", { text: table.name })]);
      var err = h("div", {});
      card.appendChild(err);
      var tbl = h("table", { class: "plain" });
      var head = h("tr", {}, table.fields.map(function (f) { return h("th", { text: f.name }); }).concat([h("th", { text: "" })]));
      tbl.appendChild(head);
      table.records.forEach(function (record, idx) {
        var row = h("tr", {}, table.fields.map(function (f) { return h("td", { text: record[f.name] || "" }); }));
        row.appendChild(h("td", {}, [
          h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Edit", onclick: function () { recordForm(card, table, record, idx, err); } }),
          " ",
          h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Remove", onclick: function () {
            if (!window.confirm("Risk warning: remove this row? It disappears from the draft data and, once published, from the live site. This cannot be undone from Studio.")) return;
            siteApi("/record", { method: "POST", body: { file: table.file, table: table.name, op: { op: "remove", index: idx } } }).then(function (r) {
              if (!r.ok) { err.appendChild(alertBox("bad", r.error)); return; }
              loadModel().then(function () { renderShell(); });
            });
          } }),
        ]));
        tbl.appendChild(row);
      });
      card.appendChild(tbl);
      card.appendChild(h("button", { class: "btn btn-ghost", type: "button", text: "+ Add a row", onclick: function () { recordForm(card, table, {}, -1, err); } }));
      wrap.appendChild(card);
    });
    return wrap;
  }

  function recordForm(card, table, record, index, err) {
    var form = h("div", { class: "card" }, [h("h3", { text: index === -1 ? "Add a row" : "Edit row" })]);
    var inputs = {};
    table.fields.forEach(function (f) {
      var input;
      if (f.type === "CHOICE" && f.choices) {
        input = h("select", { class: "input" }, f.choices.map(function (c) {
          var opt = h("option", { value: c, text: c });
          if (record[f.name] === c) opt.selected = true;
          return opt;
        }));
      } else if (f.type === "BOOL") {
        input = h("select", { class: "input" }, ["TRUE", "FALSE"].map(function (c) {
          var opt = h("option", { value: c, text: c === "TRUE" ? "Yes" : "No" });
          if (record[f.name] === c) opt.selected = true;
          return opt;
        }));
      } else {
        input = textInput(record[f.name] || "", {
          inputmode: f.type === "NUMBER" || f.type === "MONEY" ? "decimal" : "text",
          placeholder: f.type === "MONEY" ? "e.g. 38" : f.type === "DATE" ? "2026-12-25" : "",
        });
      }
      inputs[f.name] = input;
      form.appendChild(field(f.name + (f.required ? " *" : ""), input, f.type === "MONEY" ? "Numbers only, like 38 or 38.50." : null));
    });
    form.appendChild(h("div", { class: "row" }, [
      h("button", {
        class: "btn", type: "button", text: "Save row",
        onclick: function () {
          var values = {};
          Object.keys(inputs).forEach(function (k) { values[k] = inputs[k].value; });
          var op = index === -1 ? { op: "add", values: values } : { op: "update", index: index, values: values };
          siteApi("/record", { method: "POST", body: { file: table.file, table: table.name, op: op } }).then(function (r) {
            if (!r.ok) { err.appendChild(alertBox("bad", r.error)); return; }
            loadModel().then(function () { renderShell(); });
          });
        },
      }),
      h("button", { class: "btn btn-ghost", type: "button", text: "Cancel", onclick: function () { form.remove(); } }),
    ]));
    card.appendChild(form);
    form.scrollIntoView({ behavior: "smooth" });
  }

  function coloursPanel() {
    var card = h("div", { class: "card" }, [h("h3", { text: "Brand colours" })]);
    var err = h("div", {});
    card.appendChild(err);
    Object.keys(state.model.tokens).forEach(function (name) {
      var value = state.model.tokens[name];
      var isHex = /^#[0-9a-fA-F]{6}$/.test(value);
      var picker = h("input", { type: "color" });
      if (isHex) picker.value = value;
      var text = textInput(value, {});
      var swatch = h("span", { class: "swatch", style: "background:" + (isHex ? value : "#fff") });
      picker.addEventListener("input", function () { text.value = picker.value.toUpperCase(); swatch.style.background = picker.value; });
      card.appendChild(h("div", { class: "colour-row" }, [
        swatch,
        h("div", { style: "flex:1" }, [h("strong", { text: name }), text]),
        isHex ? picker : h("span", {}),
        h("button", {
          class: "btn btn-small", type: "button", text: "Save",
          onclick: function () {
            siteApi("/token", { method: "POST", body: { name: name, value: text.value } }).then(function (r) {
              if (!r.ok) { err.appendChild(alertBox("bad", r.error)); return; }
              loadModel().then(function () { renderShell(); });
            });
          },
        }),
      ]));
    });
    card.appendChild(h("p", { class: "help-line", text: "Kelik checks that text stays readable on these colours when you publish." }));
    return card;
  }

  function settingsPanel() {
    var card = h("div", { class: "card" }, [h("h3", { text: "Business details" })]);
    var err = h("div", {});
    card.appendChild(err);
    var fields = [
      ["NAME", "Business name"], ["PHONE", "Phone"], ["EMAIL", "Email"],
      ["HOURS", "Opening hours"], ["AREA", "Areas covered"], ["ADDRESS", "Address"], ["URL", "Website address"],
    ];
    fields.forEach(function (pair) {
      var input = textInput(state.model.business.props[pair[0]] || "", {});
      card.appendChild(h("div", { class: "colour-row" }, [
        h("div", { style: "flex:1" }, [field(pair[1], input)]),
        h("button", {
          class: "btn btn-small", type: "button", text: "Save",
          onclick: function () {
            siteApi("/business", { method: "POST", body: { name: pair[0], value: input.value } }).then(function (r) {
              if (!r.ok) { err.appendChild(alertBox("bad", r.error)); return; }
              err.appendChild(alertBox("ok", pair[1] + " saved as a draft. Publish to make it live."));
            });
          },
        }),
      ]));
    });
    card.appendChild(h("p", { class: "help-line", text: "These details feed Google's business information. Text on the pages themselves is edited in Edit." }));
    return card;
  }

  /* ---------- Publish ---------- */
  function stepUpModal(onDone) {
    var back = h("div", { class: "modal-back" });
    var password = textInput("", { type: "password", autocomplete: "current-password" });
    var code = textInput("", { inputmode: "numeric", autocomplete: "one-time-code", placeholder: "6-digit code" });
    var err = h("div", {});
    var modal = h("div", { class: "modal" }, [
      h("h2", { text: "Confirm it's you" }),
      h("p", { class: "sub", text: "Publishing changes the live site, so Kelik asks for your password and code again." }),
      err,
      field("Password", password),
      field("Authenticator code", code),
      h("div", { class: "row" }, [
        h("button", {
          class: "btn", type: "button", text: "Confirm",
          onclick: function () {
            api("/api/auth/stepup", { method: "POST", body: { password: password.value, code: code.value } }).then(function (r) {
              if (!r.ok) { err.appendChild(alertBox("bad", r.error)); return; }
              back.remove();
              onDone();
            });
          },
        }),
        h("button", { class: "btn btn-ghost", type: "button", text: "Cancel", onclick: function () { back.remove(); } }),
      ]),
    ]);
    back.appendChild(modal);
    document.body.appendChild(back);
  }

  function renderPublish(main) {
    if (!state.siteId) return needSite(main);
    main.appendChild(h("h1", { text: "Publish" }));
    main.appendChild(h("p", { class: "sub", text: "Publishing rebuilds the site and runs Kelik's proof check. If anything fails, the live site stays untouched." }));
    var holder = h("div", {}, [alertBox("info", "Loading…")]);
    main.appendChild(holder);
    loadModel().then(function () {
      clear(holder);
      var problems = problemsPanel();
      if (problems) holder.appendChild(problems);
      var status = h("div", { class: "card" }, [
        h("div", { class: "spread" }, [
          h("h3", { text: "Site status" }),
          h("span", { class: "badge " + (state.draft ? "badge-draft" : "badge-live"), text: state.draft ? "Draft changes waiting" : "Everything published" }),
        ]),
      ]);
      var progress = h("div", {});
      var publishBtn = h("button", { class: "btn", type: "button", text: "Publish now" });
      function doPublish() {
        clear(progress);
        var steps = ["Building pages…", "Running the proof check…", "Going live…"];
        var stepEls = steps.map(function (s) {
          return h("div", { class: "publish-step" }, [h("span", { class: "spinner" }), h("span", { text: s })]);
        });
        stepEls.forEach(function (el) { progress.appendChild(el); });
        publishBtn.disabled = true;
        siteApi("/publish", { method: "POST", body: { summary: "Published from Kelik Studio" } }).then(function (r) {
          publishBtn.disabled = false;
          clear(progress);
          if (r.code === "KE-STEPUP") { stepUpModal(doPublish); return; }
          if (!r.ok) {
            progress.appendChild(alertBox("bad", "Publish stopped — your live site is unchanged."));
            (r.problems || []).forEach(function (p) {
              progress.appendChild(h("div", { class: "problem" }, [
                h("div", { text: p.plain }),
                h("div", { class: "tech", text: p.code + " — " + p.technical }),
              ]));
            });
            return;
          }
          state.flash = "Live ✓ — " + r.pages.length + " page(s), " + Math.round(r.totalBytes / 1024) + " KB total, proof check " + r.claimsPassed + "/" + r.claimsTotal + " passed.";
          loadModel().then(function () { renderShell(); });
        });
      }
      publishBtn.addEventListener("click", function () {
        if (Array.isArray(state.history) && state.history.length > 0 &&
            !window.confirm("Risk warning: publish now? The live site is overwritten with this draft. The current live version stays in History, so you can go back. If the proof check fails, nothing goes live.")) return;
        doPublish();
      });
      status.appendChild(publishBtn);
      status.appendChild(progress);
      if (state.flash) {
        progress.appendChild(alertBox("ok", state.flash));
        state.flash = null;
      }
      holder.appendChild(status);

      var historyCard = h("div", { class: "card" }, [h("h3", { text: "History" })]);
      if (!Array.isArray(state.history) || state.history.length === 0) {
        historyCard.appendChild(h("p", { class: "sub", text: "Nothing published yet. Your first publish will appear here." }));
      } else {
        var tbl = h("table", { class: "plain" }, [h("tr", {}, [h("th", { text: "When" }), h("th", { text: "What" }), h("th", { text: "Size" }), h("th", { text: "Checks" }), h("th", { text: "" })])]);
        (state.history || []).forEach(function (entry, idx) {
          tbl.appendChild(h("tr", {}, [
            h("td", { text: new Date(entry.at).toLocaleString() }),
            h("td", { text: (entry.summary || "Published") + (entry.rollbackOf ? " (went back)" : "") + " — " + (entry.by || "") }),
            h("td", { text: Math.round((entry.totalBytes || 0) / 1024) + " KB" }),
            h("td", { text: (entry.claimsPassed || 0) + "/" + (entry.claimsTotal || 0) }),
            h("td", {}, [idx === 0 ? h("span", { class: "badge badge-live", text: "Live" }) : h("button", {
              class: "btn btn-small btn-ghost", type: "button", text: "Go back to this",
              onclick: function () {
                if (!window.confirm("Risk warning: go back to the version from " + new Date(entry.at).toLocaleString() + "? The live site will be overwritten with that older version. Anything published since then stops being live (it stays in History, so you can come back).")) return;
                function rollback() {
                  siteApi("/rollback", { method: "POST", body: { id: entry.id } }).then(function (r) {
                    if (r.code === "KE-STEPUP") { stepUpModal(rollback); return; }
                    if (!r.ok) { window.alert(r.error || "Rollback failed."); return; }
                    loadModel().then(function () { renderShell(); });
                  });
                }
                rollback();
              },
            })]),
          ]));
        });
        historyCard.appendChild(tbl);
      }
      holder.appendChild(historyCard);

      var auditCard = h("div", { class: "card" }, [h("h3", { text: "Activity log" })]);
      holder.appendChild(auditCard);
      siteApi("/audit").then(function (r) {
        var rows = (r && Array.isArray(r.audit)) ? r.audit : [];
        if (rows.length === 0) {
          auditCard.appendChild(h("p", { class: "sub", text: "No activity recorded yet." }));
          return;
        }
        var tbl = h("table", { class: "plain" }, [h("tr", {}, [h("th", { text: "When" }), h("th", { text: "Who" }), h("th", { text: "What" })])]);
        rows.slice(0, 30).forEach(function (e) {
          var action = String((e && e.action) || "");
          tbl.appendChild(h("tr", { class: action.indexOf("[ALERT]") !== -1 ? "audit-alert" : "" }, [
            h("td", { text: e && e.at ? new Date(e.at).toLocaleString() : "" }),
            h("td", { text: (e && e.who) || "" }),
            h("td", { text: action.replace(" [ALERT]", "") + " — " + ((e && e.detail) || "") }),
          ]));
        });
        auditCard.appendChild(tbl);
      }).catch(function () {
        auditCard.appendChild(h("p", { class: "sub", text: "Activity log could not be loaded — publishing still works." }));
      });

      holder.appendChild(h("div", { class: "card" }, [
        h("h3", { text: "Putting this site on the internet" }),
        h("p", { class: "sub", text: "On your computer, Publish writes the finished site into the project's dist folder. For a live site with its own admin panel, connect the GitHub backend once (about 10 minutes): create a GitHub repo for the site, deploy the small API from editor/api/ with your GitHub token and admin credentials in its environment, and set adminBackend in kelik.json. Then the owner edits at yoursite.com/admin/ and Publish commits through the same proof check. Full steps: docs/EDITOR.md." }),
      ]));
    }).catch(function (e) {
      clear(holder);
      holder.appendChild(alertBox("bad", "Publish could not load your site: " + ((e && e.message) || "unknown error") + ". Your live site is unchanged — reload Studio and try again."));
    });
  }

  /* ---------- Head & Footer (spec 3.20.4) ----------
     Custom head links/meta (SEO, verification, feeds) and
     footer links/text. Site-wide entries live in the layout
     HEAD; per-page entries override. Risky tags (verification,
     canonical, robots) need the English risk confirmation. */
  function renderHeadFooter(main) {
    main.appendChild(h("h1", { text: "Head & Footer" }));
    main.appendChild(h("p", { class: "sub", text: "Your website has one header and one footer, defined once in the shared layout (Appearance → Site editor) and shown on every page, post, archive, 404, search and shop page automatically. Edit it once and every page updates. A page hides it only when you explicitly set LAYOUT \"none\" on that page. Below are the extra head links/meta and footer links/text: site-wide entries apply to every page; page entries apply to one page and win over site-wide ones." }));
    if (!state.siteId) { needSite(main); return; }
    var builderHolder = h("div", { class: "card" });
    main.appendChild(builderHolder);
    if (window.KelikHeaderFooterBuilder) {
      siteApi("/header-footer-library").then(function (data) {
        var library = (data && data.library) || { designs: [{ name: "main", isDefault: true }], pages: [] };
        window.KelikHeaderFooterBuilder.mount(builderHolder, {
          siteName: state.siteName || "Your site",
          library: library.designs,
          pages: library.pages,
          onAssign: function (file, layout) {
            return siteApi("/header-footer-library/assign", {
              method: "POST", body: { file: file, layout: layout },
            }).then(function (r) {
              if (!r.ok) throw new Error(r.error || r.message || "Could not assign the design.");
              state.draft = true;
            });
          },
          onSave: function (design, name) {
            return siteApi("/header-footer-design/apply", {
              method: "POST", body: { design: design, name: name || "main" },
            }).then(function (r) {
              if (!r.ok) throw new Error(r.error || r.message || "Could not save the design.");
              state.draft = true;
            });
          },
        });
      }).catch(function () {
        window.KelikHeaderFooterBuilder.mount(builderHolder, {
          siteName: state.siteName || "Your site",
          onSave: function (design, name) {
            return siteApi("/header-footer-design/apply", {
              method: "POST", body: { design: design, name: name || "main" },
            }).then(function (r) {
              if (!r.ok) throw new Error(r.error || r.message || "Could not save the design.");
              state.draft = true;
            });
          },
        });
      });
    }
    var holder = h("div", {}, [alertBox("info", "Loading head & footer…")]);
    main.appendChild(holder);
    siteApi("/head-footer").then(function (data) {
      clear(holder);
      if (!data.ok) { holder.appendChild(alertBox("bad", data.error || "Could not load.")); return; }
      drawHeadFooter(holder, data.headFooter);
    }).catch(function (e) {
      clear(holder);
      holder.appendChild(alertBox("bad", e.message || "Could not load head & footer."));
    });
  }

  function drawHeadFooter(holder, view) {
    clear(holder);
    var msg = h("div", {});
    holder.appendChild(msg);
    var scopeSel = h("select", { class: "input" }, [
      h("option", { value: "site", text: "Whole website (every page)" }),
    ].concat(view.pages.map(function (p) {
      return h("option", { value: "page:" + p.file, text: "Only this page: " + p.label });
    })));
    holder.appendChild(h("div", { class: "card" }, [
      h("h3", { text: "Where do these apply?" }),
      field("Scope", scopeSel, view.siteFile
        ? "Site-wide entries are stored in your layout (" + view.siteFile + ") and inherited by every page."
        : "This site has no layout, so site-wide entries are written to every page."),
    ]));
    var body = h("div", {});
    holder.appendChild(body);

    function currentData() {
      if (scopeSel.value === "site") return JSON.parse(JSON.stringify(view.site));
      var file = scopeSel.value.slice(5);
      var page = view.pages.filter(function (p) { return p.file === file; })[0];
      return JSON.parse(JSON.stringify(page ? page.data : { links: [], meta: [], footerLinks: [], footerText: [] }));
    }

    function rowEditor(title, hint, rows, fields, addLabel, blank) {
      var card = h("div", { class: "card" }, [h("h3", { text: title }), h("p", { class: "sub", text: hint })]);
      var list = h("div", {});
      card.appendChild(list);
      function draw() {
        clear(list);
        if (rows.length === 0) list.appendChild(h("p", { class: "sub", text: "None yet — add one below." }));
        rows.forEach(function (row, i) {
          var inputs = fields.map(function (f) {
            var input;
            if (f.options) {
              input = h("select", { class: "input" }, f.options.map(function (o) {
                return h("option", { value: o, text: o });
              }));
              input.value = row[f.key] || f.options[0];
            } else {
              input = textInput(row[f.key] || "", { placeholder: f.placeholder || "" });
            }
            input.addEventListener("input", function () { row[f.key] = input.value; });
            input.addEventListener("change", function () { row[f.key] = input.value; });
            return field(f.label, input);
          });
          list.appendChild(h("div", { class: "row" }, inputs.concat([
            h("button", {
              class: "btn btn-small btn-ghost", type: "button", text: "Remove",
              onclick: function () {
                if (!window.confirm("Risk warning: remove this entry? Once published, search engines and visitors will no longer see it. You can re-add it later.")) return;
                rows.splice(i, 1); draw();
              },
            }),
          ])));
        });
      }
      draw();
      card.appendChild(h("button", {
        class: "btn btn-ghost", type: "button", text: addLabel,
        onclick: function () { rows.push(JSON.parse(JSON.stringify(blank))); draw(); },
      }));
      return card;
    }

    function drawBody() {
      clear(body);
      var data = currentData();
      body.appendChild(rowEditor(
        "Head links",
        "rel + https address (+ optional type). Examples: alternate feed, icon, canonical, webmention. Stylesheets and scripts are refused here — they belong in Theme presets or a Custom code block.",
        data.links,
        [
          { key: "rel", label: "rel", placeholder: "alternate" },
          { key: "href", label: "Address (https)", placeholder: "https://example.com/feed.xml" },
          { key: "type", label: "Type (optional)", placeholder: "application/rss+xml" },
        ],
        "Add head link",
        { rel: "", href: "", type: "" }
      ));
      body.appendChild(rowEditor(
        "Meta tags",
        "For SEO and site verification. Kind name (robots, google-site-verification) or property (og:locale). Charset, viewport and refresh are refused.",
        data.meta,
        [
          { key: "kind", label: "Kind", options: ["name", "property"] },
          { key: "key", label: "Key", placeholder: "robots" },
          { key: "content", label: "Content", placeholder: "index,follow" },
        ],
        "Add meta tag",
        { kind: "name", key: "", content: "" }
      ));
      body.appendChild(rowEditor(
        "Footer links",
        "Shown in a footer nav at the end of the page. https, mailto:, tel: or site-relative addresses.",
        data.footerLinks,
        [
          { key: "label", label: "Label", placeholder: "Privacy" },
          { key: "href", label: "Address", placeholder: "https://example.com/privacy" },
        ],
        "Add footer link",
        { label: "", href: "" }
      ));
      var textRows = data.footerText.map(function (t) { return { text: t }; });
      body.appendChild(rowEditor(
        "Footer text",
        "Plain-text lines such as copyright or your address. No HTML — it is shown exactly as written.",
        textRows,
        [{ key: "text", label: "Text", placeholder: "Copyright 2026 Your Business" }],
        "Add footer text",
        { text: "" }
      ));
      body.appendChild(h("div", { class: "card" }, [
        h("button", {
          class: "btn", type: "button", text: "Save head & footer (draft)",
          onclick: function () {
            var payload = {
              links: data.links.filter(function (r) { return r.rel.trim() !== "" || r.href.trim() !== ""; }),
              meta: data.meta.filter(function (r) { return r.key.trim() !== "" || r.content.trim() !== ""; }),
              footerLinks: data.footerLinks.filter(function (r) { return r.label.trim() !== "" || r.href.trim() !== ""; }),
              footerText: textRows.map(function (r) { return r.text.trim(); }).filter(function (t) { return t !== ""; }),
            };
            var risky = payload.links.some(function (l) { return l.rel.trim().toLowerCase() === "canonical"; }) ||
              payload.meta.some(function (m) { return /verification|robots/i.test(m.key); });
            function save(riskConfirmed) {
              var isSite = scopeSel.value === "site";
              siteApi("/head-footer/apply", {
                method: "POST",
                body: {
                  scope: isSite ? "site" : "page",
                  file: isSite ? "" : scopeSel.value.slice(5),
                  data: payload,
                  riskConfirmed: riskConfirmed === true,
                },
              }).then(function (r) {
                clear(msg);
                if (r.code === "KE-RISK") { msg.appendChild(alertBox("bad", r.message)); return; }
                if (!r.ok) { msg.appendChild(alertBox("bad", r.error || "Could not save.")); return; }
                view = r.headFooter;
                msg.appendChild(alertBox("ok", "Saved as a draft. Publish to make it live."));
                drawBody();
              }).catch(function (e) {
                clear(msg);
                msg.appendChild(alertBox("bad", e.message || "Could not save."));
              });
            }
            if (risky) {
              riskConfirm({
                title: "Verification / SEO tag warning",
                risks: [
                  "Verification, canonical and robots tags control how search engines see this site.",
                  "A wrong value can remove pages from search results or break site ownership verification.",
                  "The change is a draft until you publish, and History on the Publish screen can roll back.",
                ],
                confirmLabel: "I understand — save",
                onConfirm: function () { save(true); },
              });
            } else {
              save(false);
            }
          },
        }),
      ]));
    }
    scopeSel.addEventListener("change", drawBody);
    drawBody();
  }

  /* ---------- Settings ---------- */
  function renderSettings(main) {
    main.appendChild(h("h1", { text: "Account & badge" }));
    var err = h("div", {});
    var newPassword = textInput("", { type: "password", autocomplete: "new-password" });
    main.appendChild(h("div", { class: "card" }, [
      h("h3", { text: "Account" }),
      h("p", { class: "sub", text: "Logged in as " + (state.username || "") + ". Two-factor authentication is on." }),
      err,
      field("New password", newPassword, "At least 10 characters; breached passwords are refused. Changing it signs out every session."),
      h("button", {
        class: "btn", type: "button", text: "Change password",
        onclick: function () {
          function attempt() {
            api("/api/auth/password", { method: "POST", body: { newPassword: newPassword.value } }).then(function (r) {
              if (r.code === "KE-STEPUP") { stepUpModal(attempt); return; }
              if (!r.ok) { err.appendChild(alertBox("bad", r.error)); return; }
              window.alert("Password changed. Please log in again.");
              location.reload();
            });
          }
          attempt();
        },
      }),
    ]));
    var badgeHolder = h("div", {}, [alertBox("info", "Loading badge setting…")]);
    main.appendChild(h("div", { class: "card" }, [
      h("h3", { text: "Verified badge" }),
      h("p", { class: "sub", text: "Show the small \u201cBuilt with Kelik \u00b7 verified\u201d badge in this website\u2019s footer. It is off for new websites; turning it on or off applies to every page of this website only." }),
      badgeHolder,
    ]));
    if (state.siteId) {
      siteApi("/badge").then(function (r) {
        clear(badgeHolder);
        if (!r.ok) { badgeHolder.appendChild(alertBox("bad", r.error)); return; }
        var toggle = h("input", { type: "checkbox" });
        toggle.checked = !!r.badge.on;
        var msg = h("div", {});
        toggle.addEventListener("change", function () {
          toggle.disabled = true;
          siteApi("/badge/apply", { method: "POST", body: { on: toggle.checked } }).then(function (res) {
            toggle.disabled = false;
            clear(msg);
            if (!res.ok) { toggle.checked = !toggle.checked; msg.appendChild(alertBox("bad", res.error)); return; }
            msg.appendChild(alertBox("ok", res.badge.on ? "Verified badge is now shown on every page. Publish to make it live." : "Verified badge is now hidden on every page. Publish to make it live."));
          });
        });
        badgeHolder.appendChild(h("label", { class: "check-line" }, [toggle, h("span", { text: "Show verified badge" })]));
        badgeHolder.appendChild(msg);
      });
    } else {
      clear(badgeHolder);
      badgeHolder.appendChild(alertBox("info", "Open a website first — the badge setting belongs to one website."));
    }
    main.appendChild(h("div", { class: "card" }, [
      h("h3", { text: "How Kelik keeps your site safe" }),
      h("ul", { class: "checklist" }, [
        "Every edit is checked by the compiler — broken pages cannot publish.",
        "Publishing runs a proof check and keeps the old site if anything fails.",
        "Login needs a password plus an authenticator code, with lockout after failed tries.",
        "Photos are checked and re-encoded; dangerous files are refused.",
        "Every login, edit and publish is written to the activity log.",
      ].map(function (t) {
        return h("li", {}, [h("span", { class: "tick tick-done", text: "✓" }), h("span", { text: t })]);
      })),
    ]));
  }

  /* ---------- Database (spec 3.14) ---------- */

  /* ---------- Risk alerts (spec 3.20.1) ----------
     Every risky action gets a plain-language English alert
     before it runs: what can be lost, what breaks, and how to
     stay safe. Destructive actions are never one silent click.
     Cancel is always the safe choice. */
  function riskConfirm(options) {
    // options: { title, risks[], exportLabel, onExport, typed,
    //            confirmLabel, onConfirm(exported) }
    var exported = false;
    var overlay = h("div", { class: "modal-overlay" });
    var understand = h("input", { type: "checkbox" });
    var typedInput = options.typed ? textInput("", { placeholder: options.typed }) : null;
    var confirmBtn = h("button", {
      class: "btn btn-danger", type: "button",
      text: options.confirmLabel || "I understand — continue",
    });
    confirmBtn.disabled = true;
    function refresh() {
      confirmBtn.disabled = !understand.checked ||
        (typedInput !== null && typedInput.value.trim() !== options.typed);
    }
    understand.addEventListener("change", refresh);
    if (typedInput) typedInput.addEventListener("input", refresh);
    var children = [
      h("h3", { text: options.title }),
      alertBox("bad", "Risk warning — please read before you continue."),
      h("ul", { class: "checklist" }, (options.risks || []).map(function (r) {
        return h("li", {}, [h("span", { class: "tick tick-todo", text: "!" }), h("span", { text: r })]);
      })),
    ];
    if (options.onExport) {
      var exportMsg = h("div", {});
      children.push(h("p", { class: "sub", text: "Safest first step: export a copy of your database now. The choice is yours — Kelik will not switch or disconnect anything until you confirm below." }));
      children.push(h("button", {
        class: "btn", type: "button", text: options.exportLabel || "Export database first",
        onclick: function () {
          options.onExport(function (ok) {
            exported = ok;
            clear(exportMsg);
            exportMsg.appendChild(alertBox(ok ? "ok" : "bad",
              ok ? "Export downloaded. Keep that file safe — it is your copy of the data."
                 : "Export failed. Do not continue unless you accept the risk of losing this data."));
          });
        },
      }));
      children.push(exportMsg);
    }
    children.push(h("label", { class: "check-line" }, [
      understand,
      h("span", { text: "I understand the risk" + (options.onExport ? ", including continuing without an export" : "") + "." }),
    ]));
    if (typedInput) {
      children.push(field("Type " + options.typed + " to confirm", typedInput));
    }
    confirmBtn.addEventListener("click", function () {
      overlay.remove();
      options.onConfirm(exported);
    });
    children.push(h("div", { class: "row" }, [
      h("button", {
        class: "btn btn-ghost", type: "button", text: "Cancel — keep everything as it is",
        onclick: function () { overlay.remove(); },
      }),
      confirmBtn,
    ]));
    overlay.appendChild(h("div", { class: "modal-box" }, children));
    document.body.appendChild(overlay);
    return overlay;
  }

  function downloadDatabaseExport(done) {
    siteApi("/database/export", { method: "POST", body: {} }).then(function (r) {
      if (!r.ok) { done(false); return; }
      var blob = new Blob([JSON.stringify(r.export, null, 2)], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = r.filename || "kelik-database-export.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      done(true);
    }).catch(function () { done(false); });
  }

  function renderDatabase(main) {
    main.appendChild(h("h1", { text: "Database" }));
    main.appendChild(h("p", { class: "sub", text: "One Studio, one website: this Studio belongs to this website only — its own database, its own logins, its own one-time setup. My Sites is only a launcher for separate Studios; accounts and data never mix. Database setup is optional — Edit, Builder and Themes work without one. When you do set it up, the owner login is stored in that database." }));
    if (!state.siteId) { needSite(main); return; }
    var holder = h("div", {}, [alertBox("info", "Loading database settings…")]);
    main.appendChild(holder);
    siteApi("/database").then(function (data) {
      clear(holder);
      if (!data.ok) { holder.appendChild(alertBox("bad", data.error)); return; }
      drawDatabase(holder, data);
    });
  }

  function drawDatabase(holder, data, chosenKind, notice) {
    clear(holder);
    var chosen = data.current || chosenKind || state.setupDatabaseChoice || "github";
    holder.appendChild(alertBox("info", data.lockedWarning || "Choose carefully: the database you select is permanent for this website. It cannot be changed or disconnected later in Studio — you can export and import your data at any time, but changing database means starting over with a new website setup from scratch."));
    var msg = h("div", {});
    if (notice) {
      msg.appendChild(alertBox("ok", notice.message));
      if (notice.tables && notice.tables.length) {
        msg.appendChild(h("ul", { class: "checklist" }, notice.tables.map(function (t) {
          return h("li", {}, [h("span", { class: "tick tick-done", text: "✓" }), h("span", { text: t.sqlName + " (" + t.columns.length + " columns)" })]);
        })));
      }
      if (notice.progress && notice.progress.length) {
        msg.appendChild(h("ul", { class: "checklist" }, notice.progress.map(function (p) {
          return h("li", {}, [h("span", { class: "tick tick-done", text: "✓" }), h("span", { text: p.label + " (" + p.step + ") — " + p.status })]);
        })));
      }
      if (notice.nextStep) msg.appendChild(h("p", { class: "sub", text: notice.nextStep }));
    }

    function healthCard() {
      var card = h("div", { class: "card" }, [h("h3", { text: "Health" })]);
      var body = h("div", {}, [h("p", { class: "sub", text: "Checking…" })]);
      card.appendChild(body);
      siteApi("/database/health", { method: "POST", body: {} }).then(function (r) {
        clear(body);
        if (!r.ok || !r.health) { body.appendChild(alertBox("bad", r.error || "Health check failed.")); return; }
        var health = r.health;
        body.appendChild(h("p", { text: health.message }));
        if (health.tables && health.tables.length) {
          body.appendChild(h("ul", { class: "checklist" }, health.tables.map(function (t) {
            return h("li", {}, [
              h("span", { class: "tick " + (t.rows === null ? "tick-todo" : "tick-done"), text: t.rows === null ? "!" : "✓" }),
              h("span", { text: t.name + " — " + (t.rows === null ? "could not be read" : t.rows + " row(s)") }),
            ]);
          })));
        }
        var meta = [];
        if (health.sizeBytes !== null && health.sizeBytes !== undefined) meta.push("Storage: " + Math.max(1, Math.round(health.sizeBytes / 1024)) + " KB");
        if (health.lastSync) meta.push("Last sync: " + String(health.lastSync).slice(0, 16).replace("T", " "));
        if (meta.length) body.appendChild(h("p", { class: "sub", text: meta.join(" · ") }));
      });
      return card;
    }

    if (data.current) holder.appendChild(healthCard());
    holder.appendChild(msg);

    var cards = h("div", { class: "grid-2" });
    data.backends.forEach(function (b) {
      var lockedOut = !!data.current && data.current !== b.kind;
      var card = h("button", {
        class: "card pick-card" + (chosen === b.kind ? " pick-on" : ""), type: "button",
        onclick: function () { if (!lockedOut) drawDatabase(holder, data, b.kind); },
      }, [
        h("h3", { text: b.label + (data.current === b.kind ? "  (current — locked)" : lockedOut ? "  (locked)" : "") }),
        h("p", { class: "sub", text: lockedOut ? "Locked: this website's database is permanent and cannot be changed in Studio. Export/import into the current database only — a different database means starting over." : b.bestFor }),
      ]);
      if (lockedOut) card.disabled = true;
      cards.appendChild(card);
    });
    holder.appendChild(cards);
    if (!data.current && state.setupDatabaseChoice) {
      holder.appendChild(alertBox("info", "You chose " + state.setupDatabaseChoice + " in first setup. Connect/install it below — one time, permanent — then create the owner login stored in that database."));
    }

    var formHolder = h("div", {});
    holder.appendChild(formHolder);

    function withStepUp(fn) {
      fn().then(function (r) {
        if (r && r.code === "KE-STEPUP") stepUpModal(function () { withStepUp(fn); });
      });
    }

    // Database is locked after one-time setup: no switch, no
    // disconnect — export/import into the same database only.
    function requireDatabaseRisk(proceed) { proceed(false); }

    function showResult(r, successExtra) {
      clear(msg);
      if (!r.ok && !r.message) { msg.appendChild(alertBox("bad", r.error || "Something went wrong.")); return; }
      msg.appendChild(alertBox(r.ok ? "ok" : "bad", r.message || (r.ok ? "Done." : "That did not work.")));
      if (r.ok && successExtra) successExtra(r);
      if (r.ok) {
        var notice = { message: r.message || "Done.", tables: r.tables || null, progress: r.progress || null, nextStep: r.nextStep || null };
        if (!data.current) {
          // A fresh installation just succeeded: open the
          // website in Edit with the success message on top.
          // (Owner-login creation stays available on the
          // Database screen.)
          refreshSites().then(function () {
            state.notice = {
              kind: "ok",
              text: "Database installed — your website is open below. " + notice.message +
                " Create this website's owner login any time on the Database screen.",
            };
            state.view = "edit";
            renderShell();
          });
          return;
        }
        // Refresh the view (current backend, health) but keep the
        // success message on screen.
        refreshSites().then(function () {
          return siteApi("/database");
        }).then(function (fresh) { if (fresh.ok) drawDatabase(holder, fresh, null, notice); });
      }
    }

    if (data.current) {
      // Locked after the one-time setup: no re-install, no
      // switch, no disconnect. Export/import (below) only.
      formHolder.appendChild(h("div", { class: "card" }, [
        h("h3", { text: "Database locked (" + data.current + (data.current === "local" || data.current === "github" ? ", local-only logins" : "") + ")" }),
        h("p", { class: "sub", text: "This website's database is permanent. It cannot be changed or disconnected in Studio. You can export your data, or import a Kelik export into this same database. To use a different database, start over with a new website setup from scratch." }),
      ]));
    } else if (chosen === "mysql" || chosen === "postgres") {
      var isMysql = chosen === "mysql";
      var dbName = textInput((data.database && data.database.database) || "");
      var dbUser = textInput((data.database && data.database.username) || "");
      var dbPass = textInput("", { type: "password", autocomplete: "new-password" });
      var dbHost = textInput((data.database && data.database.host) || "localhost");
      var dbPrefix = textInput((data.database && data.database.tablePrefix) || "kelik_");
      var dbPort = textInput(String((data.database && data.database.port) || (isMysql ? 3306 : 5432)), { type: "number" });
      var dbSsl = h("input", { type: "checkbox" });
      if (data.database && data.database.ssl) dbSsl.checked = true;
      var apiUrl = textInput("");
      function sqlBody() {
        return {
          backend: chosen,
          database: dbName.value.trim(),
          username: dbUser.value.trim(),
          password: dbPass.value,
          host: dbHost.value.trim() || "localhost",
          port: Number(dbPort.value) || (isMysql ? 3306 : 5432),
          tablePrefix: dbPrefix.value.trim() || "kelik_",
          ssl: !!dbSsl.checked,
          apiUrl: apiUrl.value.trim(),
        };
      }
      formHolder.appendChild(h("div", { class: "card" }, [
        h("h3", { text: (isMysql ? "MySQL" : "Postgres") + " — database connection" }),
        h("p", { class: "sub", text: "Just create an empty database and a user for it in your hosting control panel — Kelik auto-creates every table (logins, pages, posts, media, shop, form inbox, settings, versions). Five familiar fields, then one button. Tip: give that user access to this database only — Kelik needs CREATE, ALTER, SELECT, INSERT, UPDATE and DELETE on it, nothing more." }),
        field("Database name", dbName, "The name of the database you created, for example mysite_db."),
        field("Username", dbUser, "The database user — not your hosting login."),
        field("Password (optional)", dbPass, "Leave blank if your database has no password (common for local MySQL/Postgres, e.g. XAMPP/WAMP root). Stored only on this computer (or your API server), never in your website files."),
        field("Database host", dbHost, "localhost if the database is on the same computer/server as your hosting."),
        field("Table prefix", dbPrefix, "Letters, numbers and underscores. Kelik's tables will be named like " + (dbPrefix.value || "kelik_") + "prices — handy when one database holds several sites."),
        field("Port", dbPort, isMysql ? "3306 is the MySQL default." : "5432 is the Postgres default."),
        h("label", { class: "check-line" }, [dbSsl, h("span", { text: "Use a secure (SSL) connection" })]),
        field("API address (optional)", apiUrl, "Where your deployed Kelik API lives, so visitors' browsers can read live data. You can add this later."),
        h("div", { class: "spread" }, [
          h("button", {
            class: "btn btn-ghost", type: "button", text: "Test connection",
            onclick: function () {
              clear(msg); msg.appendChild(alertBox("info", "Testing…"));
              siteApi("/database/test", { method: "POST", body: sqlBody() }).then(function (r) {
                clear(msg); msg.appendChild(alertBox(r.ok ? "ok" : "bad", r.message || r.error));
              });
            },
          }),
          h("button", {
            class: "btn btn-ghost", type: "button", text: "Preview tables",
            onclick: function () {
              clear(msg); msg.appendChild(alertBox("info", "Reading your database…"));
              siteApi("/database/plan", { method: "POST", body: sqlBody() }).then(function (r) {
                clear(msg);
                if (!r.ok) { msg.appendChild(alertBox("bad", r.message || r.error)); return; }
                msg.appendChild(alertBox("info", (r.steps.length ? r.steps.join(" · ") : "All tables already exist.") + " " + r.note));
              });
            },
          }),
          h("button", {
            class: "btn", type: "button", text: "Run the installation",
            onclick: function () {
              requireDatabaseRisk(function (risk) {
              withStepUp(function () {
                clear(msg); msg.appendChild(alertBox("info", "Running the installation…"));
                var body = sqlBody(); body.riskConfirmed = risk;
                return siteApi("/database/install", { method: "POST", body: body }).then(function (r) {
                  showResult(r, function (res) {
                    if (res.tables && res.tables.length) {
                      msg.appendChild(h("ul", { class: "checklist" }, res.tables.map(function (t) {
                        return h("li", {}, [h("span", { class: "tick tick-done", text: "✓" }), h("span", { text: t.sqlName + " (" + t.columns.length + " columns)" })]);
                      })));
                    }
                    if (res.nextStep) msg.appendChild(h("p", { class: "sub", text: res.nextStep }));
                  });
                  return r;
                });
              });
              });
            },
          }),
        ]),
      ]));
    } else if (chosen === "github") {
      var repo = textInput((data.database && data.database.repo) || "");
      var token = textInput("", { type: "password", autocomplete: "new-password" });
      formHolder.appendChild(h("div", { class: "card" }, [
        h("h3", { text: "GitHub database (local-only logins)" }),
        h("p", { class: "sub", text: "Your data lives as files in a public GitHub repository (only published content — prices and reviews). Free, with full history. The repository is public, so Studio logins are local-only on this computer. This choice is permanent — changing database means starting over." }),
        field("Repository", repo, "As owner/repo, for example yourname/website-data. Create it on GitHub first, set to Public."),
        field("GitHub token (optional)", token, "Lets Studio write updates. Stored only on this computer. You can also set KELIK_GITHUB_TOKEN instead."),
        h("div", { class: "spread" }, [
          h("button", {
            class: "btn btn-ghost", type: "button", text: "Test connection",
            onclick: function () {
              siteApi("/database/test", { method: "POST", body: { backend: "github", repo: repo.value.trim() } }).then(function (r) {
                clear(msg); msg.appendChild(alertBox(r.ok ? "ok" : "bad", r.message || r.error));
              });
            },
          }),
          h("button", {
            class: "btn", type: "button", text: "Use GitHub",
            onclick: function () {
              requireDatabaseRisk(function (risk) {
                withStepUp(function () {
                  return siteApi("/database/install", { method: "POST", body: { backend: "github", repo: repo.value.trim(), token: token.value.trim(), riskConfirmed: risk } }).then(function (r) { showResult(r); return r; });
                });
              });
            },
          }),
        ]),
      ]));
    } else if (chosen === "supabase") {
      var sbUrl = textInput((data.database && data.database.url) || "");
      var sbAnon = textInput("");
      var sbService = textInput("", { type: "password", autocomplete: "new-password" });
      formHolder.appendChild(h("div", { class: "card" }, [
        h("h3", { text: "Supabase database" }),
        field("Project URL", sbUrl, "From Supabase → Project Settings → API, like https://yourref.supabase.co."),
        field("Anon (public) key", sbAnon, "Safe to publish — Row Level Security is the lock."),
        field("Service key (optional)", sbService, "Lets Studio write updates. Stored only on this computer, never in website files."),
        h("h4", { text: "Security checklist" }),
        h("ul", { class: "checklist" }, (data.supabaseChecklist || []).map(function (item) {
          return h("li", {}, [h("span", { class: "tick tick-todo", text: "·" }), h("span", { text: item })]);
        })),
        h("div", { class: "spread" }, [
          h("button", {
            class: "btn btn-ghost", type: "button", text: "Test connection",
            onclick: function () {
              siteApi("/database/test", { method: "POST", body: { backend: "supabase", url: sbUrl.value.trim(), anonKey: sbAnon.value.trim() } }).then(function (r) {
                clear(msg); msg.appendChild(alertBox(r.ok ? "ok" : "bad", r.message || r.error));
              });
            },
          }),
          h("button", {
            class: "btn", type: "button", text: "Use Supabase",
            onclick: function () {
              requireDatabaseRisk(function (risk) {
                withStepUp(function () {
                  return siteApi("/database/install", { method: "POST", body: { backend: "supabase", url: sbUrl.value.trim(), anonKey: sbAnon.value.trim(), serviceKey: sbService.value.trim(), riskConfirmed: risk } }).then(function (r) { showResult(r); return r; });
                });
              });
            },
          }),
        ]),
      ]));
    } else {
      formHolder.appendChild(h("div", { class: "card" }, [
        h("h3", { text: "Local database (local-only)" }),
        alertBox("bad", "Risk warning — Local is permanent for this website. It cannot be changed or disconnected later in Studio, and there is no switching to a hosted database afterwards. You can export and import your data at any time, but using a different database means starting over with a new website setup from scratch."),
        h("p", { class: "sub", text: "Local-only mode: a full database running on this computer — no hosting account, no setup. Your content and Studio logins stay on this computer only; they do not travel with the website and other computers cannot use them." }),
        h("button", {
          class: "btn", type: "button", text: "Use local-only storage (permanent)",
          onclick: function () {
            requireDatabaseRisk(function (risk) {
              withStepUp(function () {
                return siteApi("/database/install", { method: "POST", body: { backend: "local", riskConfirmed: risk } }).then(function (r) { showResult(r); return r; });
              });
            });
          },
        }),
      ]));
    }

    // Studio logins (3.20.5): database first, then owner login
    // stored in that database. One Studio, one website.
    (function studioLoginsCard() {
      var card = h("div", { class: "card" }, [h("h3", { text: "Studio logins for this website" })]);
      var body = h("div", {}, [h("p", { class: "sub", text: "Loading logins…" })]);
      card.appendChild(body);
      holder.appendChild(card);
      siteApi("/database/logins").then(function (data) {
        clear(body);
        if (!data.ok) { body.appendChild(alertBox("bad", data.error || "Logins could not be loaded.")); return; }
        body.appendChild(h("p", { class: "sub", text: data.isolation }));
        body.appendChild(h("ul", { class: "checklist" }, (data.steps || []).map(function (step) {
          return h("li", {}, [
            h("span", { class: "tick " + (step.done ? "tick-done" : "tick-todo"), text: step.done ? "✓" : step.current ? "→" : "·" }),
            h("span", { text: step.label + (step.current ? "  (do this now)" : "") }),
          ]);
        })));
        body.appendChild(h("p", { text: data.storage.label + "." }));
        if (data.storage.warning) body.appendChild(alertBox("info", data.storage.warning));
        if (data.readError) body.appendChild(alertBox("bad", data.readError));
        if (data.accounts && data.accounts.length) {
          body.appendChild(h("ul", { class: "checklist" }, data.accounts.map(function (a) {
            return h("li", {}, [h("span", { class: "tick tick-done", text: "✓" }), h("span", { text: a.username + " — " + a.role })]);
          })));
        } else if (data.storage.kind === "needs-database") {
          body.appendChild(alertBox("bad", "Database first: set up this website's database above (one time, permanent), then create the owner login here — it will be stored in that database. There is no login before the database."));
          return;
        } else {
          body.appendChild(h("p", { class: "sub", text: "No Studio login yet for this website. Create the owner login below — passwords are stored hashed only, never in plain text, and never in a Kelik central database." }));
        }
        var user = textInput("");
        var pass = textInput("", { type: "password", autocomplete: "new-password" });
        var localOnly = h("input", { type: "checkbox" });
        var out = h("div", {});
        body.appendChild(field("Username", user, "For this website's Studio only."));
        body.appendChild(field("Password", pass, "At least 10 characters. Stored hashed only."));
        if (data.storage.kind === "local-only") {
          body.appendChild(h("label", { class: "check-row" }, [localOnly, h("span", { text: " I understand these logins are local-only (this computer), permanent for this website, and cannot be moved to another database later — changing database means starting over." })]));
        }
        body.appendChild(h("button", {
          class: "btn", type: "button", text: "Create owner login",
          onclick: function () {
            withStepUp(function () {
              return siteApi("/database/logins/create", { method: "POST", body: { username: user.value.trim(), password: pass.value, role: "owner", localOnlyConfirmed: !!localOnly.checked } }).then(function (r) {
                clear(out);
                if (!r.ok) { out.appendChild(alertBox("bad", r.message || r.error || "Login could not be created.")); return r; }
                out.appendChild(alertBox("ok", r.message || "Login created."));
                if (r.recoveryCode) out.appendChild(alertBox("info", "Recovery code (shown once — save it now): " + r.recoveryCode + ". Kelik cannot reset this login for you; there is no central Kelik account."));
                if (r.totpSecret) out.appendChild(h("p", { class: "sub", text: "Authenticator secret: " + r.totpSecret }));
                return r;
              });
            });
          },
        }));
        body.appendChild(out);
        body.appendChild(h("p", { class: "sub", text: "Forgot the owner password? Use the one-time recovery code from setup. Without it, only direct access to your own database can restore access — Kelik has no central reset." }));
      });
    })();

    if (data.current) {
      holder.appendChild(h("div", { class: "card" }, [
        h("h3", { text: "Export or import" }),
        h("p", { class: "sub", text: "This website's database (" + data.current + ") is locked: it cannot be changed or disconnected in Studio. Export a copy any time, or import a Kelik export into this same database. To use a different database, start over with a new website setup from scratch." }),
        h("div", { class: "row" }, [
          h("button", {
            class: "btn btn-ghost", type: "button", text: "Export database",
            onclick: function () {
              downloadDatabaseExport(function (ok) {
                clear(msg);
                msg.appendChild(alertBox(ok ? "ok" : "bad", ok ? "Export downloaded. Keep that file safe." : "Export failed — nothing was changed."));
              });
            },
          }),
          h("label", { class: "btn btn-ghost" }, [
            h("span", { text: "Import into this database" }),
            h("input", { type: "file", accept: "application/json", style: "display:none", onchange: function (ev) {
              var file = ev.target.files && ev.target.files[0];
              if (!file) return;
              riskConfirm({
                title: "Import into this website's " + data.current + " database?",
                risks: [
                  "Import writes into this website's existing database — the database itself does not change.",
                  "Imported rows can replace current rows with the same ID. Export your database first so you can go back.",
                  "Studio logins are not imported or changed by a data import.",
                ],
                exportLabel: "Export database first (recommended)",
                onExport: downloadDatabaseExport,
                confirmLabel: "Import data",
                onConfirm: function () {
                  file.text().then(function (text) {
                    var parsed; try { parsed = JSON.parse(text); } catch (e) { clear(msg); msg.appendChild(alertBox("bad", "That file is not a Kelik database export.")); return; }
                    withStepUp(function () {
                      return siteApi("/database/import", { method: "POST", body: { export: parsed, riskConfirmed: true } }).then(function (r) { showResult(r); return r; });
                    });
                  });
                },
              });
            } }),
          ]),
        ]),
      ]));
    }
  }

  /* ---------- Form Inbox ---------- */
  function renderInbox(main) {
    main.appendChild(h("h1", { text: "Form Inbox" }));
    main.appendChild(h("p", { class: "sub", text: "Form submissions for this website, read from its own selected database. Kelik stores nothing centrally." }));
    if (!state.siteId) { needSite(main); return; }
    var holder = h("div", {}, [alertBox("info", "Loading form submissions…")]);
    main.appendChild(holder);

    function withStepUpInbox(fn) {
      fn().then(function (r) {
        if (r && r.code === "KE-STEPUP") stepUpModal(function () { withStepUpInbox(fn); });
      });
    }

    function draw(data, query, statusFilter) {
      clear(holder);
      if (!data.ok) { holder.appendChild(alertBox("bad", data.error || "Form inbox could not be loaded.")); return; }
      holder.appendChild(alertBox(data.source === "none" ? "bad" : "info", data.note || ""));

      (data.forms || []).forEach(function (form) {
        holder.appendChild(h("p", { class: "sub", text: form.page + " — " + form.note }));
      });
      var enquiries = data.enquiries || [];
      var search = textInput(query || "", { type: "search", placeholder: "Search name, email, phone or message" });
      var filter = h("select", { class: "input" }, ["", "new", "replied", "done"].map(function (s) {
        var opt = h("option", { value: s, text: s === "" ? "All statuses" : s });
        if ((statusFilter || "") === s) opt.selected = true;
        return opt;
      }));
      var controls = h("div", { class: "spread" }, [
        field("Search submissions", search),
        field("Status", filter),
        h("button", {
          class: "btn btn-ghost", type: "button", text: "Search",
          onclick: function () { draw(data, search.value, filter.value); },
        }),
      ]);
      holder.appendChild(controls);
      var q = (query || "").trim().toLowerCase();
      var shown = enquiries.filter(function (e) {
        if (statusFilter && e.status !== statusFilter) return false;
        if (!q) return true;
        return [e.name, e.email, e.phone, e.message, e.form].concat(Object.values(e.fields || {}))
          .join(" ").toLowerCase().indexOf(q) !== -1;
      });
      holder.appendChild(h("p", { class: "sub", text: shown.length + " of " + enquiries.length + " submission(s)" }));
      if (enquiries.length === 0) {
        holder.appendChild(h("div", { class: "card" }, [
          h("h3", { text: "No form submissions yet" }),
          h("p", { class: "sub", text: data.backend
            ? "When a visitor submits a form that writes to this website's database, it will appear here. Forms that deliver to your email (for example Web3Forms) cannot be read back into Studio — those live in your email inbox."
            : "Set up this website's database first (one time, permanent), then submissions stored in it will appear here." }),
          data.backend ? null : h("button", {
            class: "btn", type: "button", text: "Set up the database",
            onclick: function () { state.view = "database"; renderShell(); },
          }),
        ]));
        return;
      }
      if (shown.length === 0) {
        holder.appendChild(alertBox("info", "No submissions match that search or status."));
        return;
      }
      shown.forEach(function (enquiry) {
        var detail = h("div", {});
        detail.style.display = "none";
        var fields = enquiry.fields || {};
        Object.keys(fields).forEach(function (key) {
          detail.appendChild(h("p", {}, [h("strong", { text: key + ": " }), String(fields[key])]));
        });
        if (Object.keys(fields).length === 0) {
          detail.appendChild(h("p", { class: "sub", text: enquiry.message || "No message." }));
        }
        var statusSelect = h("select", { class: "input", style: "max-width:180px" }, ["new", "replied", "done"].map(function (s) {
          var opt = h("option", { value: s, text: s });
          if (enquiry.status === s) opt.selected = true;
          return opt;
        }));
        var msg = h("div", {});
        holder.appendChild(h("div", { class: "card" }, [
          h("div", { class: "spread" }, [
            h("h3", { text: enquiry.name || enquiry.email || "Form submission" }),
            h("span", { class: "badge " + (enquiry.status === "new" ? "badge-draft" : "badge-live"), text: enquiry.status }),
          ]),
          h("p", { class: "sub", text: [enquiry.email, enquiry.phone, enquiry.form, enquiry.createdAt ? new Date(enquiry.createdAt).toLocaleString() : ""].filter(Boolean).join(" · ") }),
          h("p", { text: enquiry.message || "" }),
          detail,
          h("div", { class: "row" }, [
            h("button", {
              class: "btn btn-small btn-ghost", type: "button", text: "Details",
              onclick: function () { detail.style.display = detail.style.display === "none" ? "" : "none"; },
            }),
            statusSelect,
            h("button", {
              class: "btn btn-small", type: "button", text: "Save status",
              onclick: function () {
                siteApi("/inbox/status", { method: "POST", body: { id: enquiry.id, status: statusSelect.value } }).then(function (r) {
                  clear(msg);
                  msg.appendChild(alertBox(r.ok ? "ok" : "bad", r.message || r.error || "Status could not be saved."));
                  if (r.ok) load();
                });
              },
            }),
            h("button", {
              class: "btn btn-small btn-danger", type: "button", text: "Delete",
              onclick: function () {
                riskConfirm({
                  title: "Delete this form submission?",
                  risks: [
                    "Risk warning: this submission will be permanently deleted from this website's database.",
                    "It cannot be undone or recovered by Kelik.",
                    "Export your database first if you may need this submission later.",
                  ],
                  confirmLabel: "Delete permanently",
                  onConfirm: function () {
                    withStepUpInbox(function () {
                      return siteApi("/inbox/delete", { method: "POST", body: { id: enquiry.id, riskConfirmed: true } }).then(function (r) {
                        clear(msg);
                        msg.appendChild(alertBox(r.ok ? "ok" : "bad", r.message || r.error || "Delete failed — nothing was deleted."));
                        if (r.ok) load();
                        return r;
                      });
                    });
                  },
                });
              },
            }),
          ]),
          msg,
        ]));
      });
    }

    function load() {
      siteApi("/inbox").then(function (data) { draw(data, "", ""); }).catch(function () {
        clear(holder);
        holder.appendChild(alertBox("bad", "Form inbox could not be loaded. Nothing was changed."));
      });
    }
    load();
  }

  /* ---------- Studio Power Pack (spec 3.13) ---------- */

  function mediaThumbUrl(entry) {
    var variant = (entry.variants || []).filter(function (v) { return v.width === 480; })[0];
    var rel = variant ? variant.src : entry.path;
    if (state.config.mode === "site") return "../" + rel;
    return apiBase() + "/preview-assets/" + encodeURIComponent(state.siteId) + "/" + rel;
  }

  function openModal(title, bodyNodes) {
    var overlay = h("div", { class: "modal-overlay" });
    var box = h("div", { class: "modal-box" }, [
      h("div", { class: "spread" }, [
        h("h3", { text: title }),
        h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Close", onclick: function () { overlay.remove(); } }),
      ]),
    ].concat(bodyNodes));
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    return overlay;
  }

  function mediaPicker(onPick) {
    var holder = h("div", {}, [alertBox("info", "Loading your photos…")]);
    var overlay = openModal("Choose a photo", [holder]);
    siteApi("/media").then(function (data) {
      clear(holder);
      if (!data.ok) { holder.appendChild(alertBox("bad", data.error)); return; }
      if (!data.media.length) {
        holder.appendChild(h("p", { class: "sub", text: "No photos yet — upload some in the Media section first." }));
        return;
      }
      var grid = h("div", { class: "media-grid" });
      data.media.forEach(function (m) {
        grid.appendChild(h("button", {
          class: "media-pick", type: "button",
          onclick: function () { overlay.remove(); onPick(m); },
        }, [
          h("img", { src: mediaThumbUrl(m), alt: m.alt || "" }),
          h("span", { text: m.path.split("/").pop() }),
        ]));
      });
      holder.appendChild(grid);
    });
  }

  /* ---------- Theme presets ---------- */
  function renderThemes(main) {
    if (!state.siteId) return needSite(main);
    main.appendChild(h("h1", { text: "Theme presets" }));
    main.appendChild(h("p", { class: "sub", text: "One click restyles your whole website with a ready-made preset. Every preset is checked for readable colours on your content — anything too faint is adjusted automatically and explained. Applying a theme is a draft until you publish, and you can go back any time from Publish & History." }));
    var holder = h("div", {}, [alertBox("info", "Loading theme presets…")]);
    main.appendChild(holder);
    siteApi("/themes").then(function (data) {
      clear(holder);
      if (!data.ok) { holder.appendChild(alertBox("bad", data.error)); return; }
      var msg = h("div", {});
      holder.appendChild(msg);
      if (state.flash) {
        msg.appendChild(alertBox("ok", state.flash));
        (state.flashNotes || []).forEach(function (n) { msg.appendChild(alertBox("info", n)); });
        state.flash = null;
        state.flashNotes = null;
      }

      if (data.migration) msg.appendChild(alertBox("info", data.migration.note));
      function applyTheme(body, label) {
        riskConfirm({
          title: "Apply the " + label + " theme?",
          risks: [
            "The layout, fonts, spacing and colours of every page change.",
            "Your content (text, photos, products, posts) stays exactly as it is.",
            "The change is a draft until you publish — visitors see nothing yet.",
            "You can roll back any time from Publish & History.",
          ],
          confirmLabel: "Apply theme",
          onConfirm: function () {
            clear(msg);
            msg.appendChild(alertBox("info", "Applying " + label + " and running the safety check…"));
            body.riskConfirmed = true;
            siteApi("/themes/apply", { method: "POST", body: body }).then(function (r) {
              clear(msg);
              if (!r.ok) { msg.appendChild(alertBox("bad", r.error)); return; }
              state.flash = "Theme applied as a draft. Preview it in Edit or Builder, then publish when you are happy.";
              state.flashNotes = r.notes || [];
              renderShell();
            });
          },
        });
      }
      // Structure summary: shown only from data the API provides
      // (preset.structure / structureSummary, or the layout block
      // older responses carry) — never invented in the UI.
      function slugWords(value) {
        return String(value || "").replace(/[-_]+/g, " ").trim();
      }
      function structureLines(source) {
        if (!source) return [];
        var summary = source.structureSummary;
        if (typeof summary === "string" && summary.trim()) return [["Structure", summary.trim()]];
        if (Array.isArray(summary)) {
          return summary.filter(function (line) { return String(line || "").trim(); })
            .map(function (line) { return ["Structure", String(line).trim()]; });
        }
        var st = source.structure;
        if (typeof st === "string" && st.trim()) return [["Structure", st.trim()]];
        if (!st || typeof st !== "object") {
          var layout = source.layout;
          if (!layout || typeof layout !== "object") return [];
          var layoutLines = [];
          if (layout.containerWidth) layoutLines.push(["Page width", layout.containerWidth]);
          if (layout.headingAlign) layoutLines.push(["Headings", layout.headingAlign + "-aligned"]);
          if (layout.header) layoutLines.push(["Header", slugWords(layout.header)]);
          return layoutLines;
        }
        var lines = [];
        if (st.hero && st.hero.type) {
          lines.push(["Hero", slugWords(st.hero.type) +
            (st.hero.align ? ", " + st.hero.align + "-aligned" : "")]);
        }
        if (st.header && st.header.style) lines.push(["Header", slugWords(st.header.style)]);
        if (st.footer && st.footer.style) lines.push(["Footer", slugWords(st.footer.style)]);
        if (Array.isArray(st.homepageSections) && st.homepageSections.length) {
          lines.push(["Homepage sections", st.homepageSections.map(slugWords).join(" \u2192 ")]);
        }
        if (st.image && st.image.treatment) {
          lines.push(["Images", slugWords(st.image.treatment) +
            (st.image.aspect ? ", " + st.image.aspect : "") +
            (st.image.pattern && st.image.pattern !== "none" ? ", " + slugWords(st.image.pattern) + " pattern" : "")]);
        }
        if (st.typography) {
          var typeBits = [];
          if (st.typography.headingTransform === "uppercase") typeBits.push("uppercase headings");
          if (st.typography.headingStyle === "italic") typeBits.push("italic headings");
          if (st.typography.bodyLineHeight) typeBits.push("line height " + st.typography.bodyLineHeight);
          if (typeBits.length) lines.push(["Type", typeBits.join(", ")]);
        }
        if (st.shop && st.shop.layout) {
          lines.push(["Shop", slugWords(st.shop.layout) +
            (st.shop.columns ? ", " + st.shop.columns + " columns" : "")]);
        }
        if (st.blog && st.blog.layout) {
          lines.push(["Blog", slugWords(st.blog.layout) +
            (st.blog.columns ? ", " + st.blog.columns + (st.blog.columns === 1 ? " column" : " columns") : "")]);
        }
        return lines;
      }
      function structureNode(source) {
        var lines = structureLines(source);
        if (!lines.length) return null;
        return h("div", { class: "theme-structure", "aria-label": "Theme structure" },
          lines.map(function (line) {
            return h("div", { class: "theme-structure-row" }, [
              h("strong", { text: line[0] }),
              h("span", { text: line[1] }),
            ]);
          }));
      }
      // Full-size preview before applying: the same preview the
      // card thumbnail shows, readable. Applying from here still
      // goes through the existing English risk confirmation.
      function previewTheme(preset, isCurrent) {
        var frame = h("iframe", {
          class: "theme-frame-large", sandbox: "allow-scripts",
          title: preset.name + " preview",
        });
        frame.src = apiBase() + "/api/site/" + encodeURIComponent(state.siteId) +
          "/themes/preview/" + encodeURIComponent(preset.id);
        var overlay = openModal(preset.name + " \u2014 preview", [
          h("p", { class: "sub", text: "This is your website with the " + preset.name +
            " theme. Nothing is applied yet \u2014 applying asks you to confirm the risk first, " +
            "and the change stays a draft until you publish." }),
          h("div", { class: "theme-preview-large" }, [frame]),
          structureNode(preset),
          h("div", { class: "row theme-card-actions" }, [
            h("button", {
              class: "btn btn-ghost", type: "button", text: "Close preview",
              onclick: function () { overlay.remove(); },
            }),
            h("button", {
              class: "btn", type: "button",
              text: isCurrent ? "Re-apply theme" : "Apply theme",
              onclick: function () {
                overlay.remove();
                applyTheme({ presetId: preset.id }, preset.name);
              },
            }),
          ]),
        ]);
      }
      var grid = h("div", { class: "theme-grid" });
      data.presets.forEach(function (preset) {
        var isCurrent = data.current && data.current.id === preset.id;
        var frame = h("iframe", {
          class: "theme-frame",
          sandbox: "allow-scripts",
          title: preset.name + " preview",
          loading: "lazy",
        });
        frame.src = apiBase() + "/api/site/" + encodeURIComponent(state.siteId) + "/themes/preview/" + encodeURIComponent(preset.id);
        var card = h("div", { class: "card theme-card" }, [
          h("div", { class: "theme-preview" }, [frame]),
          h("div", { class: "spread" }, [
            h("h3", { text: preset.name }),
            isCurrent ? h("span", { class: "badge badge-live", text: "Current theme" }) : null,
          ]),
          h("p", { class: "sub", text: preset.description }),
          h("div", { class: "swatches" }, ["brand", "accent", "paper", "ink"].map(function (key) {
            var sw = h("span", { class: "swatch", title: key + " " + preset.palette[key] });
            sw.style.background = preset.palette[key];
            return sw;
          })),
          structureNode(preset),
          h("div", { class: "row theme-card-actions" }, [
            h("button", {
              class: "btn btn-ghost", type: "button", text: "Preview",
              title: "See your website with the " + preset.name + " theme before applying it",
              onclick: function () { previewTheme(preset, isCurrent); },
            }),
            h("button", {
              class: "btn", type: "button", text: isCurrent ? "Re-apply theme" : "Apply theme",
              onclick: function () { applyTheme({ presetId: preset.id }, preset.name); },
            }),
          ]),
        ]);
        grid.appendChild(card);
      });
      holder.appendChild(grid);

      /* Import / export / duplicate */
      var importResult = h("div", {});
      var fileInput = h("input", { type: "file", accept: ".zip,.json", class: "input" });
      holder.appendChild(h("div", { class: "card" }, [
        h("h3", { text: "Import, export or duplicate a theme" }),
        h("p", { class: "sub", text: "Import a theme file (kelik-theme.json or a .zip containing one). Kelik validates it, refuses anything unsafe, and shows a preview before you apply. Export downloads your current theme so you can reuse or share it; duplicate it, rename it in the file, and import it back as your own variant." }),
        field("Theme file", fileInput),
        h("div", { class: "row" }, [
          h("button", {
            class: "btn", type: "button", text: "Import and preview",
            onclick: function () {
              var file = fileInput.files && fileInput.files[0];
              if (!file) { clear(importResult); importResult.appendChild(alertBox("bad", "Choose a theme file first.")); return; }
              var reader = new FileReader();
              reader.onload = function () {
                var base64 = String(reader.result).split(",")[1] || "";
                siteApi("/themes/import", { method: "POST", body: { filename: file.name, base64: base64 } }).then(function (r) {
                  clear(importResult);
                  if (!r.ok) { importResult.appendChild(alertBox("bad", r.error)); return; }
                  var frame = h("iframe", { class: "theme-frame", sandbox: "allow-scripts", title: r.theme.name + " preview" });
                  frame.srcdoc = r.previewHtml || "";
                  importResult.appendChild(alertBox("ok", "Imported theme \u201c" + r.theme.name + "\u201d is valid. Preview below — nothing is applied yet."));
                  importResult.appendChild(h("div", { class: "theme-preview" }, [frame]));
                  var importedStructure = structureNode(r.theme) ||
                    structureNode(r.manifest ? { structure: r.manifest.structure } : null);
                  if (importedStructure) importResult.appendChild(importedStructure);
                  importResult.appendChild(h("button", {
                    class: "btn", type: "button", text: "Apply imported theme",
                    onclick: function () { applyTheme({ imported: r.manifest }, r.theme.name); },
                  }));
                });
              };
              reader.readAsDataURL(file);
            },
          }),
          h("button", {
            class: "btn btn-ghost", type: "button", text: "Export current theme",
            onclick: function () {
              siteApi("/themes/export").then(function (r) {
                if (!r.ok) { clear(msg); msg.appendChild(alertBox("bad", r.error)); return; }
                var blob = new Blob([JSON.stringify(r.manifest, null, 2)], { type: "application/json" });
                var a = document.createElement("a");
                a.href = URL.createObjectURL(blob);
                a.download = r.filename || "kelik-theme.json";
                document.body.appendChild(a); a.click(); a.remove();
              });
            },
          }),
        ]),
        importResult,
      ]));

      /* Customise panel */
      var customCard = h("div", { class: "card" }, [
        h("h3", { text: "Customise colours" }),
        h("p", { class: "sub", text: "Pick your own colours. The readout shows whether text stays readable (4.5:1 or better); colours that fail are adjusted for you when you apply." }),
      ]);
      var base = data.presets[0];
      var inputs = {};
      var readout = h("div", { class: "contrast-readout" });
      var timer = null;
      function checkContrast() {
        var payload = {
          brand: inputs.brand.value,
          accent: inputs.accent.value,
          paper: inputs.paper.value,
          ink: inputs.ink.value,
        };
        siteApi("/themes/contrast", { method: "POST", body: payload }).then(function (r) {
          clear(readout);
          if (!r.ok) { readout.appendChild(alertBox("bad", r.error)); return; }
          r.pairs.forEach(function (p) {
            readout.appendChild(h("div", { class: "contrast-row" }, [
              h("span", { text: p.label }),
              h("span", { class: "badge " + (p.ratio >= 4.5 ? "badge-live" : "badge-draft"), text: p.ratio.toFixed(2) + ":1" }),
            ]));
          });
          (r.notes || []).forEach(function (n) { readout.appendChild(alertBox("info", n)); });
        });
      }
      ["brand", "accent", "paper", "ink"].forEach(function (key) {
        var labels = { brand: "Main colour", accent: "Accent colour", paper: "Background", ink: "Text colour" };
        var input = h("input", { class: "input color-input", type: "color" });
        input.value = base.palette[key];
        inputs[key] = input;
        input.addEventListener("input", function () {
          clearTimeout(timer);
          timer = setTimeout(checkContrast, 250);
        });
        customCard.appendChild(field(labels[key], input));
      });
      customCard.appendChild(readout);
      customCard.appendChild(h("button", {
        class: "btn", type: "button", text: "Apply custom colours",
        onclick: function () {
          applyTheme({
            presetId: base.id,
            custom: { brand: inputs.brand.value, accent: inputs.accent.value, paper: inputs.paper.value, ink: inputs.ink.value },
          }, "custom colours");
        },
      }));
      holder.appendChild(customCard);
      checkContrast();
    }).catch(function (e) {
      clear(holder);
      holder.appendChild(alertBox("bad", e.message || "Could not load themes."));
    });
  }

  /* ---------- Posts (Blog) ---------- */
  /* Mature list table (search, status/category filters, bulk
     actions, quick edit) + full editor (featured image, excerpt,
     schedule, revisions, permalink preview), mirroring the pure
     model in src/studio/posts-admin.ts. Trash is a real server
     status: trashed posts are private, restorable to Drafts, and
     permanent delete only works from Trash. Bulk actions call the
     existing per-post endpoints (save/delete); there is no bulk
     endpoint yet. */
  /* ---------- Classic editor (Posts & Pages) ----------
     Familiar classic-admin layout, Kelik's own branding:
     big title, Add Media, Visual/Text tabs, formatting
     toolbar, large editor, side boxes on the right,
     Screen Options + Help up top. Body text uses the same
     simple format the blog renderer supports (paragraphs,
     ## headings, - lists, > quotes, links, images) — the
     toolbar only offers formatting that really renders. */
  function mdToHtml(md) {
    var esc = function (t) {
      return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    };
    var safeUrl = function (url) {
      return /^(https?:|mailto:|tel:|#|\/|\.|[a-z0-9])/i.test(url) && !/^javascript:/i.test(url)
        ? url.replace(/"/g, "%22") : "#";
    };
    var inline = function (t) {
      return esc(t).replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (m, label, url) {
        return '<a href="' + safeUrl(url) + '">' + label + "</a>";
      });
    };
    return String(md || "").split(/\n\s*\n/).map(function (block) {
      var b = block.trim();
      if (!b) return "";
      var img = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(b);
      if (img) return '<p><img alt="' + esc(img[1]).replace(/"/g, "&quot;") +
        '" src="' + safeUrl(img[2]) + '" style="max-width:100%"></p>';
      if (b.indexOf("### ") === 0) return "<h3>" + inline(b.slice(4)) + "</h3>";
      if (b.indexOf("## ") === 0 || b.indexOf("# ") === 0) return "<h2>" + inline(b.replace(/^#+ /, "")) + "</h2>";
      var lines = b.split("\n").map(function (l) { return l.trim(); }).filter(Boolean);
      if (lines.every(function (l) { return l.indexOf("- ") === 0 || l.indexOf("* ") === 0; })) {
        return "<ul>" + lines.map(function (l) { return "<li>" + inline(l.slice(2)) + "</li>"; }).join("") + "</ul>";
      }
      if (lines.every(function (l) { return l.indexOf("> ") === 0; })) {
        return "<blockquote>" + inline(lines.map(function (l) { return l.slice(2); }).join(" ")) + "</blockquote>";
      }
      return "<p>" + inline(lines.join(" ")) + "</p>";
    }).filter(Boolean).join("\n") || "<p></p>";
  }
  function htmlToMd(root) {
    var inline = function (node) {
      var out = "";
      Array.prototype.forEach.call(node.childNodes, function (n) {
        if (n.nodeType === 3) out += n.textContent;
        else if (n.tagName === "A") out += "[" + n.textContent.trim() + "](" + (n.getAttribute("href") || "") + ")";
        else if (n.tagName === "IMG") out += "![" + (n.getAttribute("alt") || "") + "](" + (n.getAttribute("src") || "") + ")";
        else if (n.tagName === "BR") out += " ";
        else out += inline(n);
      });
      return out.replace(/\s+/g, " ").trim();
    };
    var blocks = [];
    Array.prototype.forEach.call(root.childNodes, function (n) {
      if (n.nodeType === 3) { if (n.textContent.trim()) blocks.push(n.textContent.trim()); return; }
      var tag = n.tagName;
      if (tag === "H1" || tag === "H2") blocks.push("## " + inline(n));
      else if (tag === "H3" || tag === "H4") blocks.push("### " + inline(n));
      else if (tag === "UL" || tag === "OL") {
        blocks.push(Array.prototype.map.call(n.querySelectorAll("li"), function (li) {
          return "- " + inline(li);
        }).join("\n"));
      } else if (tag === "BLOCKQUOTE") blocks.push("> " + inline(n));
      else if (tag === "IMG") blocks.push("![" + (n.getAttribute("alt") || "") + "](" + (n.getAttribute("src") || "") + ")");
      else { var t = inline(n); if (t) blocks.push(t); }
    });
    return blocks.filter(Boolean).join("\n\n");
  }
  function classicSideBox(title, bodyChildren, openByDefault) {
    var body = h("div", { class: "classic-box-body" }, bodyChildren);
    var box = h("section", { class: "card classic-box" }, [
      h("button", {
        class: "classic-box-head", type: "button",
        "aria-expanded": openByDefault === false ? "false" : "true",
        onclick: function () {
          var open = body.style.display === "none";
          body.style.display = open ? "" : "none";
          this.setAttribute("aria-expanded", open ? "true" : "false");
          this.classList.toggle("closed", !open);
        },
      }, [h("span", { text: title }), h("span", { class: "classic-box-caret", "aria-hidden": "true", text: "▾" })]),
      body,
    ]);
    if (openByDefault === false) {
      body.style.display = "none";
      box.querySelector(".classic-box-head").classList.add("closed");
    }
    box.dataset.boxTitle = title;
    return box;
  }
  /* opts: { heading, titleInput, permalinkEl, bodyArea, visualNote,
     onAddMedia(insertText), belowEditor:[], sideBoxes:[],
     helpText, visualBuilder: optional {label, onOpen, previewEl} }
     Returns { el, syncFromVisual, isVisual } */
  function classicEditor(opts) {
    var mode = "visual";
    var visual = h("div", {
      class: "classic-visual", contenteditable: "true", role: "textbox",
      "aria-multiline": "true", "aria-label": "Editor (visual)",
    });
    var wordCount = h("span", { class: "classic-wordcount" });
    function countWords() {
      var text = mode === "visual" ? visual.textContent : opts.bodyArea.value;
      var n = (text.trim().match(/\S+/g) || []).length;
      wordCount.textContent = "Word count: " + n;
    }
    function syncFromVisual() {
      if (mode === "visual" && !opts.visualBuilder) opts.bodyArea.value = htmlToMd(visual);
    }
    function insertAtCursor(text) {
      if (mode === "visual" && !opts.visualBuilder) {
        visual.focus();
        document.execCommand("insertText", false, text);
      } else {
        var ta = opts.bodyArea;
        var start = ta.selectionStart || ta.value.length;
        ta.value = ta.value.slice(0, start) + text + ta.value.slice(ta.selectionEnd || start);
        ta.focus();
        ta.selectionStart = ta.selectionEnd = start + text.length;
      }
      countWords();
    }
    function wrapSelection(before, after, placeholder) {
      if (mode === "visual" && !opts.visualBuilder) {
        visual.focus();
        var sel = String(window.getSelection() || "");
        document.execCommand("insertText", false, before + (sel || placeholder) + after);
        return;
      }
      var ta = opts.bodyArea;
      var start = ta.selectionStart || 0, end = ta.selectionEnd || 0;
      var chosen = ta.value.slice(start, end) || placeholder;
      ta.value = ta.value.slice(0, start) + before + chosen + after + ta.value.slice(end);
      ta.focus();
      ta.selectionStart = start + before.length;
      ta.selectionEnd = start + before.length + chosen.length;
      countWords();
    }
    function linePrefix(prefix) {
      if (mode === "visual" && !opts.visualBuilder) {
        visual.focus();
        if (prefix === "## ") document.execCommand("formatBlock", false, "h2");
        else if (prefix === "### ") document.execCommand("formatBlock", false, "h3");
        else if (prefix === "- ") document.execCommand("insertUnorderedList");
        else if (prefix === "> ") document.execCommand("formatBlock", false, "blockquote");
        countWords();
        return;
      }
      var ta = opts.bodyArea;
      var start = ta.selectionStart || 0;
      var lineStart = ta.value.lastIndexOf("\n", start - 1) + 1;
      ta.value = ta.value.slice(0, lineStart) + prefix + ta.value.slice(lineStart);
      ta.focus();
      ta.selectionStart = ta.selectionEnd = start + prefix.length;
      countWords();
    }
    var formatSelect = h("select", { class: "input classic-format", "aria-label": "Paragraph format" }, [
      h("option", { value: "", text: "Paragraph" }),
      h("option", { value: "## ", text: "Heading" }),
      h("option", { value: "### ", text: "Small heading" }),
    ]);
    formatSelect.addEventListener("change", function () {
      if (formatSelect.value) linePrefix(formatSelect.value);
      else if (mode === "visual" && !opts.visualBuilder) { visual.focus(); document.execCommand("formatBlock", false, "p"); }
      formatSelect.value = "";
    });
    function toolBtn(label, title, fn) {
      return h("button", { class: "classic-tool", type: "button", text: label, title: title, onclick: fn });
    }
    var toolbar = h("div", { class: "classic-toolbar", role: "toolbar", "aria-label": "Formatting" }, [
      formatSelect,
      toolBtn("• List", "Bulleted list", function () { linePrefix("- "); }),
      toolBtn("❝ Quote", "Quote", function () { linePrefix("> "); }),
      toolBtn("Link", "Add a link", function () {
        var url = window.prompt("Link address (e.g. prices/ or https://example.co.uk):", "");
        if (url) wrapSelection("[", "](" + url.trim() + ")", "link words");
      }),
      toolBtn("Add Media", "Insert a photo from your Media library", function () {
        opts.onAddMedia(function (m) {
          if (mode === "visual" && !opts.visualBuilder) {
            visual.focus();
            document.execCommand("insertHTML", false,
              '<p><img alt="' + String(m.alt || "").replace(/"/g, "&quot;") +
              '" src="' + String(m.path).replace(/"/g, "%22") + '" style="max-width:100%"></p><p></p>');
            countWords();
          } else {
            insertAtCursor("\n\n![" + (m.alt || "Describe this photo") + "](" + m.path + ")\n\n");
          }
        });
      }),
    ]);
    var visualPane = h("div", { class: "classic-pane" });
    var textPane = h("div", { class: "classic-pane" }, [opts.bodyArea]);
    if (opts.visualBuilder) {
      visualPane.appendChild(h("div", { class: "classic-builder-note" }, [
        h("p", { class: "sub", text: opts.visualBuilder.note }),
        h("button", { class: "btn", type: "button", text: opts.visualBuilder.label, onclick: opts.visualBuilder.onOpen }),
      ]));
      if (opts.visualBuilder.previewEl) visualPane.appendChild(opts.visualBuilder.previewEl);
    } else {
      visual.innerHTML = mdToHtml(opts.bodyArea.value);
      visualPane.appendChild(visual);
    }
    var tabVisual = h("button", { class: "classic-tab active", type: "button", text: "Visual", role: "tab", "aria-selected": "true" });
    var tabText = h("button", { class: "classic-tab", type: "button", text: "Text", role: "tab", "aria-selected": "false" });
    function setMode(next) {
      if (next === mode) return;
      if (next === "text") syncFromVisual();
      if (next === "visual" && !opts.visualBuilder) visual.innerHTML = mdToHtml(opts.bodyArea.value);
      mode = next;
      visualPane.style.display = mode === "visual" ? "" : "none";
      textPane.style.display = mode === "text" ? "" : "none";
      tabVisual.classList.toggle("active", mode === "visual");
      tabText.classList.toggle("active", mode === "text");
      tabVisual.setAttribute("aria-selected", mode === "visual" ? "true" : "false");
      tabText.setAttribute("aria-selected", mode === "text" ? "true" : "false");
      countWords();
    }
    tabVisual.addEventListener("click", function () { setMode("visual"); });
    tabText.addEventListener("click", function () { setMode("text"); });
    textPane.style.display = "none";
    visual.addEventListener("input", countWords);
    opts.bodyArea.addEventListener("input", countWords);

    var screenPanel = h("div", { class: "card classic-screen-panel" });
    screenPanel.style.display = "none";
    var helpPanel = h("div", { class: "card classic-screen-panel" }, [
      h("h3", { text: "Help" }),
      h("p", { class: "sub", text: opts.helpText }),
    ]);
    helpPanel.style.display = "none";
    var sideCol = h("div", { class: "classic-side" }, opts.sideBoxes);
    screenPanel.appendChild(h("h3", { text: "Screen Options" }));
    screenPanel.appendChild(h("p", { class: "sub", text: "Tick the boxes you want to see on this screen." }));
    opts.sideBoxes.forEach(function (box) {
      var check = h("input", { type: "checkbox" });
      check.checked = true;
      check.addEventListener("change", function () { box.style.display = check.checked ? "" : "none"; });
      screenPanel.appendChild(h("label", { class: "check-line" }, [check, " " + box.dataset.boxTitle]));
    });

    opts.titleInput.classList.add("classic-title");
    var mainCol = h("div", { class: "classic-main" }, [
      opts.titleInput,
      opts.permalinkEl || null,
      h("div", { class: "classic-media-row" }, [
        h("button", {
          class: "btn btn-small btn-ghost", type: "button", text: "Add Media",
          onclick: function () {
            opts.onAddMedia(function (m) {
              if (mode === "visual" && !opts.visualBuilder) {
                visual.focus();
                document.execCommand("insertHTML", false,
                  '<p><img alt="' + String(m.alt || "").replace(/"/g, "&quot;") +
                  '" src="' + String(m.path).replace(/"/g, "%22") + '" style="max-width:100%"></p><p></p>');
                countWords();
              } else {
                insertAtCursor("\n\n![" + (m.alt || "Describe this photo") + "](" + m.path + ")\n\n");
              }
            });
          },
        }),
        h("span", { class: "sub", text: opts.visualNote || "" }),
      ]),
      h("div", { class: "classic-editor-box" }, [
        h("div", { class: "classic-tabs", role: "tablist", "aria-label": "Editor mode" }, [tabVisual, tabText]),
        toolbar,
        visualPane,
        textPane,
        h("div", { class: "classic-editor-foot" }, [wordCount,
          h("span", { class: "sub", text: "Blank line = new paragraph" })]),
      ]),
    ].concat(opts.belowEditor || []));
    var el = h("div", { class: "classic-editor" }, [
      h("div", { class: "classic-top" }, [
        h("h2", { class: "classic-heading", text: opts.heading }),
        h("div", { class: "classic-top-btns" }, [
          h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Screen Options",
            onclick: function () {
              screenPanel.style.display = screenPanel.style.display === "none" ? "" : "none";
              helpPanel.style.display = "none";
            } }),
          h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Help",
            onclick: function () {
              helpPanel.style.display = helpPanel.style.display === "none" ? "" : "none";
              screenPanel.style.display = "none";
            } }),
        ]),
      ]),
      screenPanel,
      helpPanel,
      h("div", { class: "classic-layout" }, [mainCol, sideCol]),
    ]);
    countWords();
    return { el: el, syncFromVisual: syncFromVisual, insertAtCursor: insertAtCursor };
  }

  function renderPosts(main) {
    if (!state.siteId) return needSite(main);
    main.appendChild(h("h1", { text: "Posts" }));
    main.appendChild(h("p", { class: "sub", text: "Write news and articles for your website. Drafts stay private, scheduled posts appear on their date, and every published post gets its own page plus a spot in your RSS feed." }));
    var holder = h("div", {}, [alertBox("info", "Loading posts…")]);
    main.appendChild(holder);
    siteApi("/posts").then(function (data) {
      clear(holder);
      if (!data.ok) { holder.appendChild(alertBox("bad", data.error)); return; }
      var msg = h("div", {});
      holder.appendChild(msg);
      (data.problems || []).forEach(function (p) {
        msg.appendChild(alertBox(p.severity === "error" ? "bad" : "info", p.plain));
      });

      if (!data.blog) {
        var title = textInput("News & tips");
        var description = textInput("");
        var author = textInput("");
        var siteUrl = textInput("", { placeholder: "https://example.co.uk" });
        holder.appendChild(h("div", { class: "card" }, [
          h("h3", { text: "Start your blog" }),
          h("p", { class: "sub", text: "Your blog gets its own page (/blog/), a page per post, and an RSS feed readers can subscribe to." }),
          field("Blog title", title),
          field("Short description", description),
          field("Your name (shown as the author)", author),
          field("Website address", siteUrl, "Used for share links and the RSS feed. Leave empty if you do not have a domain yet."),
          h("button", {
            class: "btn", type: "button", text: "Turn on the blog",
            onclick: function () {
              siteApi("/blog/enable", {
                method: "POST",
                body: { title: title.value, description: description.value, author: author.value, siteUrl: siteUrl.value },
              }).then(function (r) {
                if (!r.ok) { clear(msg); msg.appendChild(alertBox("bad", r.error)); return; }
                renderShell();
              });
            },
          }),
        ]));
        return;
      }

      var ui = { status: "all", category: "", selected: {}, quickSlug: null };
      var editorHolder = h("div", {});
      var listHolder = h("div", {});
      var search = textInput("", { placeholder: "Search title, author, category, tag…" });
      var categoryFilter = h("select", { class: "input" }, [
        h("option", { value: "", text: "All categories" }),
      ].concat((data.categories || []).map(function (c) {
        return h("option", { value: c.name, text: c.name + " (" + c.count + ")" });
      })));
      var bulkAction = h("select", { class: "input" }, [
        h("option", { value: "", text: "Bulk action…" }),
        h("option", { value: "publish", text: "Publish now" }),
        h("option", { value: "draft", text: "Move to Draft" }),
        h("option", { value: "trash", text: "Move to Trash" }),
        h("option", { value: "delete", text: "Delete for good" }),
      ]);

      function statusLabel(post) {
        return { live: "Live", scheduled: "Scheduled", draft: "Draft" }[post.displayStatus] || post.displayStatus;
      }
      function permalink(post) {
        var base = (data.blog && data.blog.siteUrl ? String(data.blog.siteUrl).replace(/\/+$/, "") + "/" : "");
        return (base || "/") + "blog/" + (post.slug || "post") + "/";
      }
      function counts() {
        var c = { all: data.posts.length, live: 0, scheduled: 0, draft: 0 };
        data.posts.forEach(function (p) { if (c[p.displayStatus] !== undefined) c[p.displayStatus] += 1; });
        return c;
      }
      function shownPosts() {
        var terms = search.value.toLowerCase().split(/\s+/).filter(Boolean);
        return data.posts.filter(function (p) {
          if (ui.status !== "all" && p.displayStatus !== ui.status) return false;
          if (ui.category && !(p.categories || []).some(function (c) {
            return c.toLowerCase() === ui.category.toLowerCase();
          })) return false;
          if (terms.length) {
            var hay = [p.title, p.slug, p.author, p.excerpt, p.body,
              (p.categories || []).join(" "), (p.tags || []).join(" ")].join("\n").toLowerCase();
            if (!terms.every(function (t) { return hay.indexOf(t) !== -1; })) return false;
          }
          return true;
        });
      }
      function savePostBody(post, patch) {
        return Object.assign({
          originalSlug: post.slug, slug: post.slug, title: post.title, body: post.body || "",
          excerpt: post.excerpt || "", cover: post.cover || "", coverAlt: post.coverAlt || "",
          categories: post.categories || [], tags: post.tags || [], author: post.author || "",
          status: post.status, publishAt: post.publishAt || null,
          seoTitle: post.seoTitle || "", seoDescription: post.seoDescription || "",
          featured: !!post.featured,
        }, patch || {});
      }
      function runSequential(jobs, doneText) {
        var chain = Promise.resolve();
        var failures = [];
        jobs.forEach(function (job) {
          chain = chain.then(function () {
            return job().then(function (r) {
              if (!r.ok) failures.push(r.error || "One post could not be updated.");
            });
          });
        });
        return chain.then(function () {
          if (failures.length) {
            clear(msg);
            msg.appendChild(alertBox("bad", failures[0] + (failures.length > 1 ? " (" + failures.length + " posts failed)" : "")));
            return;
          }
          renderShell();
        });
      }
      function bulk(action, slugs) {
        if (!slugs.length) { clear(msg); msg.appendChild(alertBox("bad", "Tick at least one post first.")); return; }
        var noun = slugs.length === 1 ? "post" : "posts";
        var risk = {
          publish: slugs.length + " " + noun + " will go live straight away (any future schedule is cleared). Visitors and search engines can see them once you publish the site.",
          draft: slugs.length + " " + noun + " will become private drafts. Once you publish the site, visitors following old links will get a not-found page.",
          trash: slugs.length + " " + noun + " will move to Trash — private and recoverable any time from Trash, never deleted.",
          "delete": slugs.length + " " + noun + " will be deleted for good. This cannot be undone. Visitors following old links will get a not-found page.",
        }[action];
        if (!window.confirm("Risk warning: " + risk + "\n\nContinue?")) return;
        var jobs = slugs.map(function (slug) {
          var post = data.posts.find(function (p) { return p.slug === slug; });
          return function () {
            if (action === "delete") return siteApi("/posts/delete", { method: "POST", body: { slug: slug } });
            if (action === "trash") return siteApi("/posts/trash", { method: "POST", body: { slug: slug } });
            if (action === "restore") return siteApi("/posts/restore", { method: "POST", body: { slug: slug } });
            var patch = action === "publish"
              ? { status: "published", publishAt: null }
              : { status: "draft" };
            return siteApi("/posts/save", { method: "POST", body: savePostBody(post, patch) });
          };
        });
        runSequential(jobs);
      }

      function drawList() {
        clear(listHolder);
        var c = counts();
        var links = h("div", { class: "row" }, [
          ["all", "All"], ["live", "Live"], ["scheduled", "Scheduled"], ["draft", "Drafts"],
        ].map(function (pair) {
          return h("button", {
            class: "btn btn-small" + (ui.status === pair[0] ? "" : " btn-ghost"), type: "button",
            text: pair[1] + " (" + c[pair[0]] + ")",
            onclick: function () { ui.status = pair[0]; ui.selected = {}; drawList(); },
          });
        }));
        listHolder.appendChild(links);
        var shown = shownPosts();
        if (!shown.length) {
          listHolder.appendChild(h("p", { class: "sub", text: data.posts.length ? "No posts match." : "No posts yet — write your first one." }));
          return;
        }
        var checkAll = h("input", { type: "checkbox", "aria-label": "Select all shown posts" });
        checkAll.addEventListener("change", function () {
          ui.selected = {};
          if (checkAll.checked) shown.forEach(function (p) { ui.selected[p.slug] = true; });
          drawList();
        });
        var head = h("tr", {}, [h("th", {}, [checkAll]),
          h("th", { text: "Title" }), h("th", { text: "Author" }), h("th", { text: "Categories" }),
          h("th", { text: "Tags" }), h("th", { text: "Status" }), h("th", { text: "Date" })]);
        var bodyRows = [];
        shown.forEach(function (post) {
          var check = h("input", { type: "checkbox", "aria-label": "Select " + post.title });
          check.checked = !!ui.selected[post.slug];
          check.addEventListener("change", function () { ui.selected[post.slug] = check.checked; });
          var iso = post.publishAt || post.updatedAt;
          var dateText = iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—";
          bodyRows.push(h("tr", {}, [
            h("td", {}, [check]),
            h("td", {}, [
              h("strong", { text: post.title + (post.featured ? " · Featured" : "") }),
              h("div", { class: "sub", text: permalink(post) }),
              h("div", { class: "row" }, [
                h("button", { class: "btn btn-small", type: "button", text: "Edit", onclick: function () { drawEditor(post); } }),
                h("button", {
                  class: "btn btn-small btn-ghost", type: "button", text: "Quick Edit",
                  onclick: function () { ui.quickSlug = ui.quickSlug === post.slug ? null : post.slug; drawList(); },
                }),
                h("button", {
                  class: "btn btn-small btn-ghost", type: "button", text: "Trash",
                  onclick: function () { bulk("trash", [post.slug]); },
                }),
                h("button", {
                  class: "btn btn-small btn-ghost", type: "button", text: "Delete",
                  onclick: function () { bulk("delete", [post.slug]); },
                }),
              ]),
            ]),
            h("td", { text: post.author || "—" }),
            h("td", { text: (post.categories || []).join(", ") || "—" }),
            h("td", { text: (post.tags || []).join(", ") || "—" }),
            h("td", {}, [h("span", {
              class: "badge " + (post.displayStatus === "live" ? "badge-live" : "badge-draft"),
              text: statusLabel(post),
            })]),
            h("td", { text: dateText }),
          ]));
          if (ui.quickSlug === post.slug) bodyRows.push(quickEditRow(post));
        });
        var table = h("table", {
          style: "width:100%;min-width:640px;border-collapse:collapse;text-align:left",
        }, [h("thead", {}, [head]), h("tbody", {}, bodyRows)]);
        listHolder.appendChild(h("div", { style: "overflow-x:auto" }, [table]));
      }

      function quickEditRow(post) {
        var title = textInput(post.title, { placeholder: "Add title", "aria-label": "Post title" });
        var slug = textInput(post.slug);
        var status = h("select", { class: "input" }, [
          h("option", { value: "draft", text: "Draft" }),
          h("option", { value: "published", text: "Published" }),
          h("option", { value: "trash", text: "Trash" }),
        ]);
        status.value = post.status || "draft";
        var categories = textInput((post.categories || []).join(", "));
        var tags = textInput((post.tags || []).join(", "));
        var err = h("div", {});
        var splitList = function (v) { return v.split(",").map(function (s) { return s.trim(); }).filter(Boolean); };
        var cell = h("td", { colspan: "7" }, [
          h("strong", { text: "Quick Edit" }), err,
          field("Title", title),
          field("Slug", slug),
          field("Status", status),
          field("Categories (comma separated)", categories),
          field("Tags (comma separated)", tags),
          h("div", { class: "row" }, [
            h("button", {
              class: "btn btn-small", type: "button", text: "Save quick edit",
              onclick: function () {
                var problems = validateEditorInput({
                  title: title.value, slug: slug.value.trim(), status: status.value,
                  categories: splitList(categories.value), tags: splitList(tags.value),
                  excerpt: post.excerpt || "", cover: post.cover || "", coverAlt: post.coverAlt || "",
                  publishAt: post.publishAt || null,
                }, post.slug);
                if (problems.length) { clear(err); err.appendChild(alertBox("bad", problems.join(" "))); return; }
                siteApi("/posts/save", {
                  method: "POST",
                  body: savePostBody(post, {
                    title: title.value.trim(), slug: slug.value.trim().toLowerCase(),
                    status: status.value,
                    categories: splitList(categories.value), tags: splitList(tags.value),
                  }),
                }).then(function (r) {
                  if (!r.ok) { clear(err); err.appendChild(alertBox("bad", r.error)); return; }
                  renderShell();
                });
              },
            }),
            h("button", {
              class: "btn btn-small btn-ghost", type: "button", text: "Cancel",
              onclick: function () { ui.quickSlug = null; drawList(); },
            }),
          ]),
        ]);
        return h("tr", {}, [cell]);
      }

      function validateEditorInput(input, originalSlug) {
        var problems = [];
        if (!input.title.trim()) problems.push("Give the post a title first.");
        if (input.title.trim().length > 200) problems.push("The title is over 200 characters — shorten it.");
        if (input.slug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug)) {
          problems.push("The web address \"" + input.slug + "\" can only use lowercase letters, numbers and hyphens.");
        }
        var clash = data.posts.find(function (p) { return p.slug === input.slug && p.slug !== originalSlug; });
        if (input.slug && clash) problems.push("Another post (\"" + clash.title + "\") already uses the web address \"" + input.slug + "\".");
        if ((input.excerpt || "").trim().length > 500) problems.push("The summary is over 500 characters — shorten it.");
        if (input.categories.length > 10) problems.push("Use at most 10 categories per post.");
        if (input.tags.length > 10) problems.push("Use at most 10 tags per post.");
        if (input.publishAt && isNaN(Date.parse(input.publishAt))) problems.push("The publish date is not a valid date.");
        if (input.status === "published" && input.cover && !input.coverAlt.trim()) {
          problems.push("Describe the featured image (alt text) before publishing — screen readers and search engines need it.");
        }
        return problems;
      }

      function drawEditor(post) {
        clear(editorHolder);
        var isNew = !post;
        post = post || { slug: "", title: "", body: "", excerpt: "", cover: "", coverAlt: "", categories: [], tags: [], author: "", status: "draft", publishAt: null, seoTitle: "", seoDescription: "" };
        var title = textInput(post.title);
        var slug = textInput(post.slug, { placeholder: "auto from the title" });
        var permalinkPreview = h("div", { class: "classic-permalink", text: "Permalink: " + permalink(post) });
        slug.addEventListener("input", function () {
          permalinkPreview.textContent = "Permalink: " + permalink({ slug: slug.value.trim() });
        });
        var bodyArea = h("textarea", { class: "input post-body-input classic-textarea", rows: "18", "aria-label": "Post text" });
        bodyArea.value = post.body || "";
        var excerpt = h("textarea", { class: "input", rows: "3" });
        excerpt.value = post.excerpt || "";
        var coverAlt = textInput(post.coverAlt || "");
        var coverState = { path: post.cover || "" };
        var coverLabel = h("div", { class: "sub", text: coverState.path ? "Featured image: " + coverState.path : "No featured image (a branded placeholder is used)." });
        var categories = textInput((post.categories || []).join(", "));
        var tags = textInput((post.tags || []).join(", "));
        var author = textInput(post.author || "");
        var status = h("select", { class: "input" }, [
          h("option", { value: "draft", text: "Draft (private)" }),
          h("option", { value: "published", text: "Published" }),
          h("option", { value: "trash", text: "Trash" }),
        ]);
        status.value = post.status || "draft";
        var publishAt = h("input", { class: "input", type: "datetime-local" });
        if (post.publishAt) publishAt.value = post.publishAt.slice(0, 16);
        var seoTitle = textInput(post.seoTitle || "");
        var seoDescription = h("textarea", { class: "input", rows: "2" });
        seoDescription.value = post.seoDescription || "";
        var featured = h("input", { type: "checkbox" });
        featured.checked = !!post.featured;
        var err = h("div", {});
        var revisionsHolder = h("div", {}, isNew ? [] : [h("p", { class: "sub", text: "Loading revisions…" })]);
        if (!isNew) {
          siteApi("/posts/revisions", { method: "POST", body: { slug: post.slug } }).then(function (r) {
            clear(revisionsHolder);
            revisionsHolder.appendChild(h("h3", { text: "Revisions" }));
            if (!r.ok) { revisionsHolder.appendChild(alertBox("bad", r.error)); return; }
            if (!r.revisions || !r.revisions.length) {
              revisionsHolder.appendChild(h("p", { class: "sub", text: "No revisions yet — one is recorded every time you save this post." }));
              return;
            }
            r.revisions.forEach(function (rev) {
              revisionsHolder.appendChild(h("div", { class: "row" }, [
                h("span", {
                  text: new Date(rev.savedAt).toLocaleString() + " · " + (rev.savedBy || "") +
                    " · “" + rev.title + "”" +
                    (rev.changes && rev.changes.length ? " — differs now: " + rev.changes.join(", ") : ""),
                }),
                h("button", {
                  class: "btn btn-small btn-ghost", type: "button", text: "Restore",
                  onclick: function () {
                    if (!window.confirm("Risk warning: restore this revision? It replaces the current post. The restore itself is recorded as a new revision, so nothing is lost.\n\nContinue?")) return;
                    siteApi("/posts/revisions/restore", { method: "POST", body: { id: rev.id } }).then(function (rr) {
                      if (!rr.ok) { clear(err); err.appendChild(alertBox("bad", rr.error)); return; }
                      renderShell();
                    });
                  },
                }),
              ]));
            });
          }).catch(function () {
            clear(revisionsHolder);
            revisionsHolder.appendChild(alertBox("bad", "Revisions could not be loaded."));
          });
        }

        var classic = null;
        function doSave(statusOverride) {
          if (classic) classic.syncFromVisual();
          if (statusOverride) status.value = statusOverride;
          var splitList = function (v) { return v.split(",").map(function (x) { return x.trim(); }).filter(Boolean); };
          var input = {
            title: title.value, slug: slug.value.trim(), status: status.value,
            categories: splitList(categories.value), tags: splitList(tags.value),
            excerpt: excerpt.value, cover: coverState.path, coverAlt: coverAlt.value,
            publishAt: publishAt.value ? new Date(publishAt.value).toISOString() : null,
          };
          var problems = validateEditorInput(input, isNew ? "" : post.slug);
          if (problems.length) { clear(err); err.appendChild(alertBox("bad", problems.join(" "))); return; }
          siteApi("/posts/save", {
            method: "POST",
            body: {
              originalSlug: isNew ? "" : post.slug,
              slug: input.slug,
              title: title.value,
              body: bodyArea.value,
              excerpt: excerpt.value,
              cover: coverState.path,
              coverAlt: coverAlt.value,
              categories: input.categories,
              tags: input.tags,
              author: author.value,
              status: status.value,
              publishAt: input.publishAt,
              seoTitle: seoTitle.value,
              seoDescription: seoDescription.value,
              featured: featured.checked,
            },
          }).then(function (r) {
            if (!r.ok) { clear(err); err.appendChild(alertBox("bad", r.error)); return; }
            renderShell();
          });
        }
        var visibility = h("select", { class: "input", "aria-label": "Visibility" }, [
          h("option", { value: "public", text: "Public" }),
          h("option", { value: "private", text: "Private (draft)" }),
        ]);
        visibility.value = post.status === "published" ? "public" : "private";
        visibility.addEventListener("change", function () {
          status.value = visibility.value === "public" ? "published" : "draft";
        });
        status.addEventListener("change", function () {
          visibility.value = status.value === "published" ? "public" : "private";
        });
        var coverPreview = h("div", { class: "classic-cover-preview" });
        function drawCover() {
          clear(coverPreview);
          coverLabel.textContent = coverState.path
            ? "Featured image: " + coverState.path
            : "No featured image (a branded placeholder is used).";
          if (coverState.path) {
            coverPreview.appendChild(h("img", {
              src: apiBase() + "/api/site/" + encodeURIComponent(state.siteId) +
                "/preview/" + coverState.path.split("/").map(encodeURIComponent).join("/"),
              alt: coverAlt.value || "",
            }));
          }
        }
        drawCover();
        var catChecks = h("div", { class: "classic-check-list" });
        (data.categories || []).forEach(function (c) {
          var check = h("input", { type: "checkbox" });
          check.checked = (post.categories || []).some(function (x) {
            return x.toLowerCase() === c.name.toLowerCase();
          });
          check.addEventListener("change", function () {
            var list = categories.value.split(",").map(function (x) { return x.trim(); }).filter(Boolean);
            list = list.filter(function (x) { return x.toLowerCase() !== c.name.toLowerCase(); });
            if (check.checked) list.push(c.name);
            categories.value = list.join(", ");
          });
          catChecks.appendChild(h("label", { class: "check-line" }, [check, " " + c.name]));
        });
        var tagCloud = h("div", { class: "row" }, (data.tags || []).slice(0, 12).map(function (t) {
          return h("button", {
            class: "btn btn-small btn-ghost", type: "button", text: t.name,
            onclick: function () {
              var list = tags.value.split(",").map(function (x) { return x.trim(); }).filter(Boolean);
              if (!list.some(function (x) { return x.toLowerCase() === t.name.toLowerCase(); })) list.push(t.name);
              tags.value = list.join(", ");
            },
          });
        }));
        classic = classicEditor({
          heading: isNew ? "Add New Post" : "Edit Post",
          titleInput: title,
          permalinkEl: h("div", {}, [
            permalinkPreview,
            field("Slug (web address)", slug, "Lowercase letters, numbers and hyphens. Leave empty to use the title."),
          ]),
          bodyArea: bodyArea,
          visualNote: "Visual shows how it will read; Text shows the simple formatting marks.",
          onAddMedia: function (insert) { mediaPicker(insert); },
          helpText: "Write in Visual like a document, or switch to Text to see the simple marks (## heading, - list, > quote). Add Media drops a photo in at the cursor. Save Draft keeps the post private; Publish makes it live on the site (a future date schedules it). Categories group posts together; tags are loose labels. The featured image is the big photo shown with the post.",
          belowEditor: [
            classicSideBox("Excerpt", [
              field("Excerpt (summary shown in the blog list)", excerpt, "Leave empty to use the first paragraph."),
            ]),
            classicSideBox("Search listing (optional)", [
              field("Search title", seoTitle),
              field("Search description", seoDescription),
            ], false),
            revisionsHolder,
          ],
          sideBoxes: [
            classicSideBox("Publish", [
              h("div", { class: "row" }, [
                h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Save Draft",
                  onclick: function () { doSave("draft"); } }),
                h("a", { class: "btn btn-small btn-ghost", target: "_blank", rel: "noopener",
                  href: apiBase() + "/api/site/" + encodeURIComponent(state.siteId) +
                    "/preview/" + encodeURIComponent("blog/" + (post.slug || "post") + ".html"),
                  text: "Preview" }),
              ]),
              field("Status", status),
              field("Visibility", visibility, "Public = published. Private keeps it a draft only you can see."),
              field("Publish date", publishAt, "Leave empty to go live straight away. A future date schedules the post — hidden everywhere until then."),
              h("label", { class: "check-line" }, [featured, " Featured post (shown first)"]),
              h("div", { class: "classic-publish-foot" }, [
                isNew
                  ? h("button", { class: "classic-trash", type: "button", text: "Cancel",
                      onclick: function () { clear(editorHolder); } })
                  : h("button", { class: "classic-trash", type: "button", text: "Move to Trash",
                      onclick: function () { bulk("trash", [post.slug]); } }),
                h("button", { class: "btn classic-publish-btn", type: "button",
                  text: isNew ? "Publish" : "Update",
                  onclick: function () { doSave("published"); } }),
              ]),
              h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Save post",
                onclick: function () { doSave(); } }),
            ]),
            classicSideBox("Categories", [
              catChecks,
              field("Categories (comma separated)", categories, "Tick above or type new ones here."),
            ]),
            classicSideBox("Tags", [
              field("Tags (comma separated)", tags),
              (data.tags || []).length ? h("p", { class: "sub", text: "Tap to add:" }) : null,
              tagCloud,
            ]),
            classicSideBox("Featured Image", [
              coverPreview,
              coverLabel,
              h("div", { class: "row" }, [
                h("button", {
                  class: "btn btn-small", type: "button", text: "Set featured image",
                  onclick: function () {
                    mediaPicker(function (m) {
                      coverState.path = m.path;
                      if (!coverAlt.value && m.alt) coverAlt.value = m.alt;
                      drawCover();
                    });
                  },
                }),
                h("button", {
                  class: "btn btn-small btn-ghost", type: "button", text: "Remove",
                  onclick: function () { coverState.path = ""; drawCover(); },
                }),
              ]),
              field("Featured image description (alt text)", coverAlt),
            ]),
            classicSideBox("Author", [
              field("Author", author, "Shown with the post. Leave empty to use the blog author."),
            ], false),
          ],
        });
        var card = h("div", { class: "card classic-card" }, [err, classic.el]);
        editorHolder.appendChild(card);
        card.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }

      holder.appendChild(h("div", { class: "card" }, [
        h("div", { class: "spread" }, [
          h("div", { style: "min-width:220px;flex:1" }, [field("Search", search)]),
          h("div", { style: "min-width:180px" }, [field("Category", categoryFilter)]),
          h("button", { class: "btn", type: "button", text: "Add New Post", onclick: function () { drawEditor(null); } }),
        ]),
        h("div", { class: "row" }, [
          h("div", { style: "min-width:220px" }, [field("Bulk actions", bulkAction)]),
          h("button", {
            class: "btn btn-ghost", type: "button", text: "Apply to ticked",
            onclick: function () {
              if (!bulkAction.value) { clear(msg); msg.appendChild(alertBox("bad", "Choose a bulk action first.")); return; }
              bulk(bulkAction.value, Object.keys(ui.selected).filter(function (s) { return ui.selected[s]; }));
            },
          }),
        ]),
        h("p", { class: "sub", text: "Trash is private and recoverable — Restore brings a post back to Drafts. Permanent delete only works from Trash, and it always asks first." }),
      ]));
      if ((data.categories || []).length || (data.tags || []).length) {
        holder.appendChild(h("div", { class: "card" }, [
          h("h3", { text: "Categories & tags" }),
          h("p", { class: "sub", text: "Categories: " + (data.categories || []).map(function (c) { return c.name + " (" + c.count + ")"; }).join(", ") }),
          h("p", { class: "sub", text: "Tags: " + (data.tags || []).map(function (t) { return t.name + " (" + t.count + ")"; }).join(", ") }),
          h("p", { class: "sub", text: data.schedule && data.schedule.nextPublishAt ? "Next scheduled post: " + new Date(data.schedule.nextPublishAt).toLocaleString() : "No posts scheduled." }),
        ]));
      }
      holder.appendChild(editorHolder);
      holder.appendChild(listHolder);
      search.addEventListener("input", drawList);
      categoryFilter.addEventListener("change", function () {
        ui.category = categoryFilter.value; ui.selected = {}; drawList();
      });
      drawList();
    }).catch(function (e) {
      clear(holder);
      holder.appendChild(alertBox("bad", e.message || "Could not load posts."));
    });
  }

  /* ---------- Media ---------- */
  function renderMedia(main) {
    if (!state.siteId) return needSite(main);
    main.appendChild(h("h1", { text: "Media" }));
    main.appendChild(h("p", { class: "sub", text: "All your website photos in one place. Uploads are checked, resized for phones automatically, and ready to use anywhere. Photos without a description are flagged — descriptions help screen-reader visitors and Google." }));
    main.appendChild(h("div", { class: "row" }, [
      h("button", {
        class: "btn", type: "button", text: "Edit media — crop, rotate, resize",
        onclick: function () { state.view = "media-edit"; renderShell(); },
      }),
    ]));
    var holder = h("div", {}, [alertBox("info", "Loading your photos…")]);
    main.appendChild(holder);
    siteApi("/media").then(function (data) {
      clear(holder);
      if (!data.ok) { holder.appendChild(alertBox("bad", data.error)); return; }
      var msg = h("div", {});
      holder.appendChild(msg);

      var fileInput = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/gif", multiple: "multiple" });
      var altInput = textInput("", { placeholder: "Describe the photo(s)" });
      holder.appendChild(h("div", { class: "card" }, [
        h("h3", { text: "Upload photos" }),
        field("Photos", fileInput, "PNG, JPG, WebP or GIF, under 8 MB each. SVG files are refused because they can contain code."),
        field("Description (alt text)", altInput),
        h("button", {
          class: "btn", type: "button", text: "Upload",
          onclick: function () {
            var files = Array.prototype.slice.call(fileInput.files || []);
            if (!files.length) { clear(msg); msg.appendChild(alertBox("bad", "Choose at least one photo first.")); return; }
            clear(msg);
            msg.appendChild(alertBox("info", "Uploading " + files.length + " photo(s)…"));
            var chain = Promise.resolve();
            files.forEach(function (file) {
              chain = chain.then(function () {
                return file.arrayBuffer().then(function (buf) {
                  return siteApi("/media/upload", { method: "POST", raw: buf, headers: { "x-kelik-alt": altInput.value } });
                }).then(function (r) {
                  if (!r.ok) throw new Error(r.error);
                });
              });
            });
            chain.then(function () { renderShell(); }).catch(function (e) {
              clear(msg);
              msg.appendChild(alertBox("bad", e.message));
            });
          },
        }),
      ]));

      var search = textInput("", { placeholder: "Search photos, descriptions, folders…" });
      var folderFilter = h("select", { class: "input" }, [
        h("option", { value: "__all", text: "All folders" }),
        h("option", { value: "", text: "Unfiled" }),
      ].concat((data.folders || []).map(function (f) {
        return h("option", { value: f.name, text: f.name + " (" + f.count + ")" });
      })));
      var selected = {};
      var bulkFolder = textInput("", { placeholder: "Folder name (empty = unfiled)" });
      var bulkAlt = textInput("", { placeholder: "Alt text for selected photos" });
      var gridHolder = h("div", {});
      holder.appendChild(h("div", { class: "card" }, [
        h("p", { class: "sub", text: data.summary ? data.summary.total + " photo(s) · " + data.summary.missingAlt + " need a description · " + data.summary.unused + " unused · " + data.summary.folders + " folder(s). Folders organise the library only — files never move, so pages cannot break." : "" }),
        field("Search", search),
        field("Folder", folderFilter),
        h("h3", { text: "Bulk actions (tick photos below)" }),
        field("Move selected to folder", bulkFolder),
        h("button", {
          class: "btn btn-small", type: "button", text: "Move selected",
          onclick: function () {
            var paths = Object.keys(selected).filter(function (k) { return selected[k]; });
            if (!paths.length) { clear(msg); msg.appendChild(alertBox("bad", "Tick at least one photo first.")); return; }
            siteApi("/media/folder", { method: "POST", body: { paths: paths, folder: bulkFolder.value } }).then(function (r) {
              if (r.ok) renderShell();
              else { clear(msg); msg.appendChild(alertBox("bad", r.error)); }
            });
          },
        }),
        field("Set alt text on selected", bulkAlt),
        h("button", {
          class: "btn btn-small", type: "button", text: "Apply alt text to selected",
          onclick: function () {
            var paths = Object.keys(selected).filter(function (k) { return selected[k]; });
            if (!paths.length) { clear(msg); msg.appendChild(alertBox("bad", "Tick at least one photo first.")); return; }
            siteApi("/media/bulk-alt", { method: "POST", body: { paths: paths, alt: bulkAlt.value } }).then(function (r) {
              if (r.ok) renderShell();
              else { clear(msg); msg.appendChild(alertBox("bad", r.error)); }
            });
          },
        }),
      ]));
      holder.appendChild(gridHolder);

      function drawGrid() {
        clear(gridHolder);
        var needle = search.value.toLowerCase();
        var shown = data.media.filter(function (m) {
          if (folderFilter.value !== "__all" && (m.folder || "") !== folderFilter.value) return false;
          return !needle || (m.path + " " + m.alt + " " + (m.folder || "")).toLowerCase().indexOf(needle) !== -1;
        });
        if (!shown.length) {
          gridHolder.appendChild(h("p", { class: "sub", text: data.media.length ? "No photos match." : "No photos yet — upload your first one above." }));
          return;
        }
        var grid = h("div", { class: "media-grid" });
        shown.forEach(function (m) {
          var altEdit = textInput(m.alt, { placeholder: "Describe this photo" });
          var cardMsg = h("div", {});
          var pick = h("input", { type: "checkbox" });
          pick.checked = !!selected[m.path];
          pick.addEventListener("change", function () { selected[m.path] = pick.checked; });
          var card = h("div", { class: "card media-card" }, [
            h("label", { class: "row" }, [pick, " Select for bulk actions" + (m.folder ? " · Folder: " + m.folder : " · Unfiled")]),
            h("img", { class: "media-thumb", src: mediaThumbUrl(m), alt: m.alt || "" }),
            h("div", { class: "sub", text: m.path + (m.variants && m.variants.length ? " · " + m.variants.length + " responsive size(s) grouped under this photo" : "") }),
            h("div", { class: "sub", text: (m.width && m.height ? m.width + "×" + m.height + " · " : "") + Math.max(1, Math.round(m.bytes / 1024)) + " KB" + (m.variants.length ? " · phone sizes ready" : "") }),
            m.missingAlt ? h("span", { class: "badge badge-draft", text: "Needs a description" }) : null,
            m.usedIn.length ? h("div", { class: "sub", text: "Used in: " + m.usedIn.join(", ") }) : h("div", { class: "sub", text: "Not used yet" }),
            cardMsg,
            field("Description", altEdit),
            h("div", { class: "row" }, [
              h("button", {
                class: "btn btn-small", type: "button", text: "Save description",
                onclick: function () {
                  siteApi("/media/alt", { method: "POST", body: { path: m.path, alt: altEdit.value } }).then(function (r) {
                    clear(cardMsg);
                    cardMsg.appendChild(alertBox(r.ok ? "ok" : "bad", r.ok ? "Description saved." : r.error));
                  });
                },
              }),
              h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Crop / resize", onclick: function () { openCropper(m); } }),
              h("button", {
                class: "btn btn-small btn-ghost", type: "button", text: "Delete",
                onclick: function () {
                  function attempt(force) {
                    siteApi("/media/delete", { method: "POST", body: { path: m.path, force: force } }).then(function (r) {
                      if (r.ok) { renderShell(); return; }
                      clear(cardMsg);
                      cardMsg.appendChild(alertBox("bad", r.error));
                      if (!force && m.usedIn.length) {
                        cardMsg.appendChild(h("button", {
                          class: "btn btn-small", type: "button", text: "Delete anyway",
                          onclick: function () { attempt(true); },
                        }));
                      }
                    });
                  }
                  if (window.confirm("Delete this photo? The file moves to your history trash, so it can be recovered.")) attempt(false);
                },
              }),
            ]),
          ]);
          grid.appendChild(card);
        });
        gridHolder.appendChild(grid);
      }
      search.addEventListener("input", drawGrid);
      folderFilter.addEventListener("change", drawGrid);
      drawGrid();
    }).catch(function (e) {
      clear(holder);
      holder.appendChild(alertBox("bad", e.message || "Could not load media."));
    });
  }

  function openCropper(m) {
    var img = new Image();
    var canvas = h("canvas", { class: "crop-canvas" });
    var widthInput = h("input", { class: "input", type: "number", min: "100", max: "1600" });
    widthInput.value = String(m.width || 1200);
    var err = h("div", {});
    var sel = null;
    var dragStart = null;
    var overlay = openModal("Crop / resize — " + m.path.split("/").pop(), [
      h("p", { class: "sub", text: "Drag on the photo to choose the part to keep, then set the final width. The photo keeps the same file name, so every page using it updates." }),
      canvas,
      field("Final width (pixels)", widthInput),
      err,
      h("div", { class: "row" }, [
        h("button", {
          class: "btn", type: "button", text: "Apply crop",
          onclick: function () {
            var targetW = Math.max(100, Math.min(1600, Number(widthInput.value) || img.naturalWidth));
            var sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
            if (sel && sel.w > 8 && sel.h > 8) {
              var scale = img.naturalWidth / canvas.width;
              sx = Math.round(sel.x * scale);
              sy = Math.round(sel.y * scale);
              sw = Math.round(sel.w * scale);
              sh = Math.round(sel.h * scale);
            }
            var out = document.createElement("canvas");
            out.width = Math.min(targetW, sw);
            out.height = Math.max(1, Math.round((sh * out.width) / sw));
            out.getContext("2d").drawImage(img, sx, sy, sw, sh, 0, 0, out.width, out.height);
            out.toBlob(function (blob) {
              if (!blob) { err.appendChild(alertBox("bad", "The crop could not be created.")); return; }
              blob.arrayBuffer().then(function (buf) {
                return siteApi("/media/replace", { method: "POST", raw: buf, headers: { "x-kelik-path": m.path } });
              }).then(function (r) {
                if (!r.ok) { clear(err); err.appendChild(alertBox("bad", r.error)); return; }
                overlay.remove();
                renderShell();
              });
            }, "image/jpeg", 0.88);
          },
        }),
        h("button", { class: "btn btn-ghost", type: "button", text: "Cancel", onclick: function () { overlay.remove(); } }),
      ]),
    ]);
    img.onload = function () {
      var maxW = 640;
      var scale = Math.min(1, maxW / img.naturalWidth);
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    };
    img.src = mediaThumbUrl(m);
    function pos(ev) {
      var rect = canvas.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(canvas.width, ((ev.clientX - rect.left) / rect.width) * canvas.width)),
        y: Math.max(0, Math.min(canvas.height, ((ev.clientY - rect.top) / rect.height) * canvas.height)),
      };
    }
    canvas.addEventListener("pointerdown", function (ev) { dragStart = pos(ev); sel = null; });
    canvas.addEventListener("pointermove", function (ev) {
      if (!dragStart) return;
      var p = pos(ev);
      sel = {
        x: Math.min(dragStart.x, p.x), y: Math.min(dragStart.y, p.y),
        w: Math.abs(p.x - dragStart.x), h: Math.abs(p.y - dragStart.y),
      };
      var ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = "#0b57d0";
      ctx.lineWidth = 2;
      ctx.strokeRect(sel.x, sel.y, sel.w, sel.h);
    });
    canvas.addEventListener("pointerup", function () { dragStart = null; });
  }

  /* ---------- Extensions ---------- */
  /* ---------- Comments (moderation) ---------- */
  function renderComments(main) {
    if (!state.siteId) return needSite(main);
    main.appendChild(h("h1", { text: "Comments" }));
    main.appendChild(h("p", { class: "sub", text: "Visitor comments wait here for approval. Only approved comments appear on your posts when you publish. Spam is held automatically with the reason shown." }));
    var holder = h("div", {}, [alertBox("info", "Loading comments…")]);
    main.appendChild(holder);
    siteApi("/comments").then(function (data) {
      clear(holder);
      if (!data.ok) { holder.appendChild(alertBox("bad", data.error)); return; }
      var msg = h("div", {});
      holder.appendChild(msg);
      (data.problems || []).forEach(function (p) { msg.appendChild(alertBox("bad", p)); });
      var counts = data.counts || {};
      holder.appendChild(h("div", { class: "card" }, [
        h("h3", { text: "Waiting: " + (counts.pending || 0) + " · Approved: " + (counts.approved || 0) + " · Spam: " + (counts.spam || 0) + " · Trash: " + (counts.trash || 0) }),
        h("p", { class: "sub", text: data.settings.holdAll ? "Every new comment is held for approval." : "Clean comments go live straight away; spam is still held." }),
      ]));
      var filter = h("select", { class: "input" }, [
        h("option", { value: "pending", text: "Waiting for approval" }),
        h("option", { value: "approved", text: "Approved" }),
        h("option", { value: "spam", text: "Spam" }),
        h("option", { value: "trash", text: "Trash" }),
        h("option", { value: "all", text: "All comments" }),
      ]);
      var listHolder = h("div", {});
      holder.appendChild(h("div", { class: "card" }, [field("Show", filter)]));
      holder.appendChild(listHolder);

      function moderate(ids, action) {
        siteApi("/comments/moderate", { method: "POST", body: { ids: ids, action: action } }).then(function (r) {
          if (!r.ok) { clear(msg); msg.appendChild(alertBox("bad", r.error)); return; }
          renderShell();
        });
      }
      function drawList() {
        clear(listHolder);
        var shown = data.comments.filter(function (c) {
          return filter.value === "all" || c.status === filter.value;
        });
        if (!shown.length) {
          listHolder.appendChild(h("p", { class: "sub", text: "No comments here." }));
          return;
        }
        var bulkIds = shown.map(function (c) { return c.id; });
        listHolder.appendChild(h("div", { class: "card" }, [
          h("div", { class: "row" }, [
            h("button", { class: "btn btn-small", type: "button", text: "Approve all shown", onclick: function () { moderate(bulkIds, "approve"); } }),
            h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Spam all shown", onclick: function () { moderate(bulkIds, "spam"); } }),
            h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Trash all shown", onclick: function () { moderate(bulkIds, "trash"); } }),
          ]),
        ]));
        shown.forEach(function (c) {
          listHolder.appendChild(h("div", { class: "card" }, [
            h("div", { class: "spread" }, [
              h("strong", { text: c.author + " · " + c.postSlug }),
              h("span", { class: "badge " + (c.status === "approved" ? "badge-live" : "badge-draft"), text: c.status }),
            ]),
            h("p", { text: c.body }),
            h("div", { class: "sub", text: c.email + " · " + new Date(c.createdAt).toLocaleString() + (c.spamReason ? " · Held: " + c.spamReason : "") }),
            h("div", { class: "row" }, [
              c.status !== "approved" ? h("button", { class: "btn btn-small", type: "button", text: "Approve", onclick: function () { moderate([c.id], "approve"); } }) : null,
              c.status === "approved" ? h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Hold", onclick: function () { moderate([c.id], "hold"); } }) : null,
              c.status !== "spam" ? h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Spam", onclick: function () { moderate([c.id], "spam"); } }) : null,
              c.status !== "trash" ? h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Trash", onclick: function () { moderate([c.id], "trash"); } }) : null,
              c.status === "trash" ? h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Restore", onclick: function () { moderate([c.id], "restore"); } }) : null,
              c.status === "trash" ? h("button", {
                class: "btn btn-small btn-ghost", type: "button", text: "Delete for good",
                onclick: function () {
                  if (window.confirm("Risk warning: delete this comment for good? This cannot be undone.")) moderate([c.id], "delete");
                },
              }) : null,
            ]),
          ]));
        });
      }
      filter.addEventListener("change", drawList);
      drawList();

      var holdAll = h("input", { type: "checkbox" });
      holdAll.checked = !!data.settings.holdAll;
      var maxLinks = h("input", { class: "input", type: "number", min: "0", max: "20" });
      maxLinks.value = String(data.settings.maxLinks);
      var blocked = textInput((data.settings.blockedWords || []).join(", "), { placeholder: "casino, free money" });
      var closeAfter = h("input", { class: "input", type: "number", min: "0", max: "3650" });
      closeAfter.value = String(data.settings.closeAfterDays || 0);
      holder.appendChild(h("div", { class: "card" }, [
        h("h3", { text: "Moderation settings" }),
        h("label", { class: "row" }, [holdAll, " Hold every new comment for approval"]),
        field("Hold comments with more than this many links", maxLinks),
        field("Blocked words (comma separated, sent to spam)", blocked),
        field("Close comments after this many days (0 = never)", closeAfter),
        h("button", {
          class: "btn", type: "button", text: "Save settings",
          onclick: function () {
            siteApi("/comments/settings", {
              method: "POST",
              body: {
                holdAll: holdAll.checked,
                maxLinks: Number(maxLinks.value),
                blockedWords: blocked.value.split(",").map(function (w) { return w.trim(); }).filter(Boolean),
                closeAfterDays: Number(closeAfter.value),
              },
            }).then(function (r) {
              clear(msg);
              msg.appendChild(alertBox(r.ok ? "ok" : "bad", r.ok ? "Settings saved." : r.error));
            });
          },
        }),
      ]));
    }).catch(function (e) {
      clear(holder);
      holder.appendChild(alertBox("bad", e.message || "Could not load comments."));
    });
  }

  /* ---------- Users & roles ---------- */
  function renderUsers(main) {
    if (!state.siteId) return needSite(main);
    main.appendChild(h("h1", { text: "Users" }));
    main.appendChild(h("p", { class: "sub", text: "People who can sign in to this website's Studio. Logins live in this website's own database — one Studio, one website. Invite and reset codes are shown once for you to share; Kelik does not email them." }));
    var holder = h("div", {}, [alertBox("info", "Loading users…")]);
    main.appendChild(holder);
    siteApi("/users").then(function (data) {
      clear(holder);
      if (!data.ok) { holder.appendChild(alertBox("bad", data.error)); return; }
      var msg = h("div", {});
      holder.appendChild(msg);
      if (data.readError) holder.appendChild(alertBox("bad", data.readError));
      if (data.storage && data.storage.warning) holder.appendChild(alertBox("info", data.storage.warning));
      holder.appendChild(h("div", { class: "card" }, [
        h("h3", { text: "Roles" }),
        h("ul", {}, (data.roles || []).map(function (r) { return h("li", { text: r.label }); })),
      ]));

      (data.users || []).forEach(function (u) {
        var roleSelect = h("select", { class: "input" }, (data.roles || []).map(function (r) {
          return h("option", { value: r.role, text: r.role });
        }));
        roleSelect.value = u.role;
        holder.appendChild(h("div", { class: "card" }, [
          h("div", { class: "spread" }, [
            h("strong", { text: u.username + (u.email ? " · " + u.email : "") }),
            h("span", { class: "badge " + (u.status === "active" ? "badge-live" : "badge-draft"), text: u.role + " · " + u.status }),
          ]),
          h("div", { class: "sub", text: "Can: " + (u.capabilities || []).join(", ") }),
          h("div", { class: "row" }, [
            roleSelect,
            h("button", {
              class: "btn btn-small", type: "button", text: "Change role",
              onclick: function () {
                siteApi("/users/role", { method: "POST", body: { username: u.username, role: roleSelect.value } }).then(function (r) {
                  if (!r.ok) { clear(msg); msg.appendChild(alertBox("bad", r.message || r.error)); return; }
                  renderShell();
                });
              },
            }),
            u.status === "active" ? h("button", {
              class: "btn btn-small btn-ghost", type: "button", text: "Disable",
              onclick: function () {
                if (!window.confirm("Risk warning: disable " + u.username + "? They will not be able to sign in until re-enabled.")) return;
                siteApi("/users/status", { method: "POST", body: { username: u.username, status: "disabled" } }).then(function (r) {
                  if (!r.ok) { clear(msg); msg.appendChild(alertBox("bad", r.message || r.error)); return; }
                  renderShell();
                });
              },
            }) : null,
            u.status === "disabled" ? h("button", {
              class: "btn btn-small", type: "button", text: "Re-enable",
              onclick: function () {
                siteApi("/users/status", { method: "POST", body: { username: u.username, status: "active" } }).then(function () { renderShell(); });
              },
            }) : null,
            u.status === "invited" ? h("button", {
              class: "btn btn-small btn-ghost", type: "button", text: "New invite code",
              onclick: function () {
                siteApi("/users/resend-invite", { method: "POST", body: { username: u.username } }).then(function (r) {
                  clear(msg);
                  msg.appendChild(alertBox(r.ok ? "ok" : "bad", r.ok ? r.message + " Code: " + r.inviteToken : (r.message || r.error)));
                });
              },
            }) : null,
            u.status === "active" ? h("button", {
              class: "btn btn-small btn-ghost", type: "button", text: "Password reset code",
              onclick: function () {
                siteApi("/users/reset-start", { method: "POST", body: { username: u.username } }).then(function (r) {
                  clear(msg);
                  msg.appendChild(alertBox(r.ok ? "ok" : "bad", r.ok ? r.message + " Code: " + r.resetToken : (r.message || r.error)));
                });
              },
            }) : null,
          ]),
        ]));
      });

      var username = textInput("", { placeholder: "username" });
      var email = textInput("", { placeholder: "name@example.co.uk" });
      var displayName = textInput("");
      var role = h("select", { class: "input" }, (data.roles || []).map(function (r) {
        return h("option", { value: r.role, text: r.label });
      }));
      role.value = "editor";
      var localConfirm = h("input", { type: "checkbox" });
      holder.appendChild(h("div", { class: "card" }, [
        h("h3", { text: "Invite a user" }),
        field("Username", username),
        field("Email", email),
        field("Display name", displayName),
        field("Role", role),
        data.storage && data.storage.kind === "local-only"
          ? h("label", { class: "row" }, [localConfirm, " I understand these logins are local-only on this computer."])
          : null,
        h("button", {
          class: "btn", type: "button", text: "Create invite",
          onclick: function () {
            siteApi("/users/invite", {
              method: "POST",
              body: {
                username: username.value, email: email.value, displayName: displayName.value,
                role: role.value, localOnlyConfirmed: localConfirm.checked,
              },
            }).then(function (r) {
              clear(msg);
              if (!r.ok) { msg.appendChild(alertBox("bad", r.message || r.error)); return; }
              msg.appendChild(alertBox("ok", r.message + " Code for " + r.user.username + ": " + r.inviteToken));
            });
          },
        }),
      ]));

      var acceptUser = textInput("");
      var acceptToken = textInput("");
      var acceptPassword = h("input", { class: "input", type: "password" });
      var acceptKind = h("select", { class: "input" }, [
        h("option", { value: "accept-invite", text: "Accept an invite" }),
        h("option", { value: "reset-finish", text: "Finish a password reset" }),
      ]);
      holder.appendChild(h("div", { class: "card" }, [
        h("h3", { text: "Use an invite or reset code" }),
        field("What for", acceptKind),
        field("Username", acceptUser),
        field("Code", acceptToken),
        field("New password", acceptPassword, "At least 10 characters."),
        h("button", {
          class: "btn", type: "button", text: "Set password",
          onclick: function () {
            siteApi("/public/users/" + acceptKind.value, {
              method: "POST",
              body: { username: acceptUser.value, token: acceptToken.value, password: acceptPassword.value },
            }).then(function (r) {
              clear(msg);
              msg.appendChild(alertBox(r.ok ? "ok" : "bad",
                r.ok ? r.message + (r.totpSecret ? " Authenticator secret: " + r.totpSecret : "") : (r.message || r.error)));
              if (r.ok) renderShell();
            });
          },
        }),
      ]));
    }).catch(function (e) {
      clear(holder);
      holder.appendChild(alertBox("bad", e.message || "Could not load users."));
    });
  }

  /* ---------- Export / Import whole site ---------- */
  function renderTransfer(main) {
    if (!state.siteId) return needSite(main);
    main.appendChild(h("h1", { text: "Export / Import" }));
    main.appendChild(h("p", { class: "sub", text: "Export this whole website — content and settings — as a zip or JSON file, or import one back. Logins, passwords and database credentials are never included, and importing never changes this website's selected database." }));
    var msg = h("div", {});
    main.appendChild(msg);

    function download(filename, text, type) {
      var blob = new Blob([text], { type: type });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
    }

    main.appendChild(h("div", { class: "card" }, [
      h("h3", { text: "Export this website" }),
      h("div", { class: "row" }, [
        h("button", {
          class: "btn", type: "button", text: "Download .zip",
          onclick: function () {
            siteApi("/transfer/export", { method: "POST", body: { format: "zip" } }).then(function (r) {
              clear(msg);
              if (!r.ok) { msg.appendChild(alertBox("bad", r.error)); return; }
              var bytes = Uint8Array.from(atob(r.zipBase64), function (c) { return c.charCodeAt(0); });
              var blob = new Blob([bytes], { type: "application/zip" });
              var url = URL.createObjectURL(blob);
              var a = document.createElement("a");
              a.href = url;
              a.download = r.filename;
              a.click();
              setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
              msg.appendChild(alertBox("ok", r.message + " (" + r.files + " files)"));
            });
          },
        }),
        h("button", {
          class: "btn btn-ghost", type: "button", text: "Download .json",
          onclick: function () {
            siteApi("/transfer/export", { method: "POST", body: { format: "json" } }).then(function (r) {
              clear(msg);
              if (!r.ok) { msg.appendChild(alertBox("bad", r.error)); return; }
              download(r.filename, JSON.stringify(r.bundle, null, 2), "application/json");
              msg.appendChild(alertBox("ok", r.message));
            });
          },
        }),
      ]),
    ]));

    var fileInput = h("input", { type: "file", accept: ".zip,.json,application/zip,application/json" });
    var planHolder = h("div", {});
    var pending = null;
    main.appendChild(h("div", { class: "card" }, [
      h("h3", { text: "Import a website" }),
      h("p", { class: "sub", text: "Step 1: choose a Kelik export file. Step 2: check the plan. Step 3: confirm the risk warning to import into the draft — nothing publishes until you publish." }),
      field("Export file (.zip or .json)", fileInput),
      h("button", {
        class: "btn", type: "button", text: "Check import plan",
        onclick: function () {
          var file = fileInput.files && fileInput.files[0];
          if (!file) { clear(msg); msg.appendChild(alertBox("bad", "Choose an export file first.")); return; }
          file.arrayBuffer().then(function (buf) {
            var bytes = new Uint8Array(buf);
            var isZip = bytes.length > 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
            if (isZip) {
              var binary = "";
              for (var i = 0; i < bytes.length; i += 0x8000) {
                binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
              }
              pending = { zipBase64: btoa(binary) };
            } else {
              try {
                pending = { bundle: JSON.parse(new TextDecoder().decode(bytes)) };
              } catch (e) {
                clear(msg);
                msg.appendChild(alertBox("bad", "That file is not a Kelik site export."));
                return;
              }
            }
            siteApi("/transfer/import/inspect", { method: "POST", body: pending }).then(function (r) {
              clear(planHolder);
              clear(msg);
              if (!r.ok) { msg.appendChild(alertBox("bad", r.message || r.error)); return; }
              var plan = r.plan;
              planHolder.appendChild(h("div", { class: "card" }, [
                h("h3", { text: "Import plan — " + plan.siteName }),
                h("p", { text: plan.totalFiles + " file(s): " + plan.overwrite.length + " replace existing, " + plan.create.length + " new, " + plan.untouched + " existing file(s) untouched." }),
                h("ul", {}, plan.riskLines.map(function (line) { return h("li", { text: line }); })),
                h("button", {
                  class: "btn", type: "button", text: "I understand the risk — import into draft",
                  onclick: function () {
                    if (!window.confirm("Risk warning: " + plan.riskLines.join(" "))) return;
                    var body = Object.assign({}, pending, { riskConfirmed: true });
                    siteApi("/transfer/import/apply", { method: "POST", body: body }).then(function (r2) {
                      clear(msg);
                      msg.appendChild(alertBox(r2.ok ? "ok" : "bad", r2.message || r2.error));
                      if (r2.ok) clear(planHolder);
                    });
                  },
                }),
              ]));
            });
          });
        },
      }),
      planHolder,
    ]));
  }

  function renderExtensions(main) {
    if (!state.siteId) return needSite(main);
    main.appendChild(h("h1", { text: "Extensions" }));
    main.appendChild(h("p", { class: "sub", text: "Add ready-made sections — headers, pricing, reviews, forms and more. Every install runs the full safety check: an extension that would break your site cannot be installed, and you are told why in plain words." }));
    var holder = h("div", {}, [alertBox("info", "Loading extensions…")]);
    main.appendChild(holder);
    loadModel().then(function () {
      return siteApi("/extensions");
    }).then(function (data) {
      clear(holder);
      if (!data.ok) { holder.appendChild(alertBox("bad", data.error)); return; }
      var msg = h("div", {});
      holder.appendChild(msg);
      var categories = {};
      data.extensions.forEach(function (ext) {
        (categories[ext.category] = categories[ext.category] || []).push(ext);
      });
      Object.keys(categories).sort().forEach(function (category) {
        holder.appendChild(h("h2", { text: category }));
        var grid = h("div", { class: "ext-grid" });
        categories[category].forEach(function (ext) {
          var cardMsg = h("div", {});
          var children = [
            h("div", { class: "spread" }, [
              h("h3", { text: ext.name }),
              ext.installed
                ? h("span", { class: "badge badge-live", text: "Installed v" + ext.installedVersion })
                : h("span", { class: "badge badge-draft", text: "v" + ext.version }),
            ]),
            h("p", { class: "sub", text: ext.description }),
            cardMsg,
          ];
          if (ext.needsNewerKelik) {
            children.push(alertBox("info", "Needs Kelik " + ext.minKelik + " or newer — update Kelik to install this."));
          }
          if (!ext.installed) {
            children.push(h("button", {
              class: "btn", type: "button", text: "Install",
              onclick: function () {
                clear(cardMsg);
                cardMsg.appendChild(alertBox("info", "Installing and running the safety check…"));
                siteApi("/extensions/install", { method: "POST", body: { name: ext.name } }).then(function (r) {
                  if (!r.ok) { clear(cardMsg); cardMsg.appendChild(alertBox("bad", r.error)); return; }
                  renderShell();
                });
              },
            }));
          } else {
            if (ext.usedIn.length) {
              children.push(h("div", { class: "sub", text: "On your pages: " + ext.usedIn.join(", ") }));
            }
            var settingInputs = {};
            ext.settings.forEach(function (setting) {
              var input;
              if (setting.type === "CHOICE") {
                input = h("select", { class: "input" }, (setting.choices || []).map(function (c) {
                  return h("option", { value: c, text: c });
                }));
                input.value = ext.settingValues[setting.name] || "";
              } else if (setting.type === "BOOL") {
                input = h("select", { class: "input" }, [
                  h("option", { value: "TRUE", text: "Yes" }),
                  h("option", { value: "FALSE", text: "No" }),
                ]);
                input.value = ext.settingValues[setting.name] || "FALSE";
              } else {
                input = textInput(ext.settingValues[setting.name] || "");
              }
              settingInputs[setting.name] = input;
              children.push(field(setting.label, input));
            });
            children.push(h("div", { class: "row" }, [
              h("button", {
                class: "btn btn-small", type: "button", text: "Save settings",
                onclick: function () {
                  var values = {};
                  Object.keys(settingInputs).forEach(function (k) { values[k] = settingInputs[k].value; });
                  siteApi("/extensions/settings", { method: "POST", body: { name: ext.name, values: values } }).then(function (r) {
                    clear(cardMsg);
                    cardMsg.appendChild(alertBox(r.ok ? "ok" : "bad", r.ok ? "Settings saved as a draft." : r.error));
                  });
                },
              }),
            ]));
            var pageSelect = h("select", { class: "input" }, (state.model ? state.model.pages : []).map(function (p) {
              return h("option", { value: p.file, text: p.label + " (" + cleanPath(p.path) + ")" });
            }));
            children.push(field("Add to page", pageSelect));
            children.push(h("div", { class: "row" }, [
              h("button", {
                class: "btn btn-small", type: "button", text: "Add to page",
                onclick: function () {
                  siteApi("/extensions/insert", { method: "POST", body: { name: ext.name, file: pageSelect.value } }).then(function (r) {
                    clear(cardMsg);
                    cardMsg.appendChild(alertBox(r.ok ? "ok" : "bad", r.ok ? "Added as a draft — preview it in Edit." : r.error));
                  });
                },
              }),
              h("button", {
                class: "btn btn-small btn-ghost", type: "button", text: "Uninstall",
                onclick: function () {
                  function attempt(force) {
                    siteApi("/extensions/uninstall", { method: "POST", body: { name: ext.name, force: force } }).then(function (r) {
                      if (r.ok) { renderShell(); return; }
                      clear(cardMsg);
                      cardMsg.appendChild(alertBox("bad", r.error));
                      if (!force && ext.usedIn.length) {
                        cardMsg.appendChild(h("button", {
                          class: "btn btn-small", type: "button", text: "Uninstall and remove from pages",
                          onclick: function () { attempt(true); },
                        }));
                      }
                    });
                  }
                  attempt(false);
                },
              }),
            ]));
          }
          grid.appendChild(h("div", { class: "card" }, children));
        });
        holder.appendChild(grid);
      });
      renderCommunityPlugins(holder);
    }).catch(function (e) {
      clear(holder);
      holder.appendChild(alertBox("bad", e.message || "Could not load extensions."));
    });
  }

  /* ---------- Community plugins (spec 3.15) ---------- */
  function renderCommunityPlugins(holder) {
    holder.appendChild(h("h2", { text: "Community plugins" }));
    holder.appendChild(h("p", { class: "sub", text: "Extensions built by other people. Every plugin is checked before it can be installed: Kelik reads what it touches, shows you the list in plain words, and refuses anything that would break your site or reach data it did not declare. Plugins cannot run code." }));
    var area = h("div", {}, [alertBox("info", "Loading community plugins…")]);
    holder.appendChild(area);
    siteApi("/plugins").then(function (data) {
      clear(area);
      if (!data.ok) { area.appendChild(alertBox("bad", data.error)); return; }
      (data.problems || []).forEach(function (p) { area.appendChild(alertBox("info", p)); });
      if (data.cached) area.appendChild(alertBox("info", "Showing the last downloaded registry list (you appear to be offline)."));

      /* Installed plugins */
      if (data.installed && data.installed.length) {
        area.appendChild(h("h3", { text: "Installed on this site" }));
        var grid = h("div", { class: "ext-grid" });
        data.installed.forEach(function (plugin) {
          var cardMsg = h("div", {});
          var children = [
            h("div", { class: "spread" }, [
              h("h3", { text: plugin.name }),
              h("span", { class: "badge badge-live", text: "v" + plugin.version + " · " + plugin.badge }),
            ]),
            h("p", { class: "sub", text: plugin.description + " — by " + plugin.author }),
            cardMsg,
          ];
          var permList = h("ul", { class: "perm-list" }, plugin.permissionLines.map(function (line) {
            return h("li", { text: line });
          }));
          children.push(h("details", {}, [h("summary", { text: "What this plugin can do" }), permList]));
          if (plugin.usedIn.length) children.push(h("div", { class: "sub", text: "On your pages: " + plugin.usedIn.join(", ") }));
          var inputs = {};
          plugin.settings.forEach(function (setting) {
            var input;
            if (setting.type === "CHOICE") {
              input = h("select", { class: "input" }, (setting.choices || []).map(function (c) { return h("option", { value: c, text: c }); }));
              input.value = plugin.settingValues[setting.name] || "";
            } else if (setting.type === "BOOL") {
              input = h("select", { class: "input" }, [h("option", { value: "TRUE", text: "Yes" }), h("option", { value: "FALSE", text: "No" })]);
              input.value = plugin.settingValues[setting.name] || "FALSE";
            } else {
              input = textInput(plugin.settingValues[setting.name] || "");
            }
            inputs[setting.name] = input;
            children.push(field(setting.label, input, setting.help || ""));
          });
          children.push(h("div", { class: "row" }, [
            h("button", {
              class: "btn btn-small", type: "button", text: "Save settings",
              onclick: function () {
                var values = {};
                Object.keys(inputs).forEach(function (k) { values[k] = inputs[k].value; });
                siteApi("/plugins/settings", { method: "POST", body: { name: plugin.name, values: values } }).then(function (r) {
                  clear(cardMsg);
                  cardMsg.appendChild(alertBox(r.ok ? "ok" : "bad", r.ok ? "Settings saved as a draft." : r.error));
                });
              },
            }),
          ]));
          var pageSelect = h("select", { class: "input" }, (state.model ? state.model.pages : []).map(function (p) {
            return h("option", { value: p.file, text: p.label + " (" + cleanPath(p.path) + ")" });
          }));
          var compSelect = h("select", { class: "input" }, plugin.components.map(function (c) {
            return h("option", { value: c.name, text: c.name });
          }));
          children.push(field("Block", compSelect));
          children.push(field("Add to page", pageSelect));
          children.push(h("div", { class: "row" }, [
            h("button", {
              class: "btn btn-small", type: "button", text: "Add to page",
              onclick: function () {
                siteApi("/plugins/insert", { method: "POST", body: { name: plugin.name, component: compSelect.value, file: pageSelect.value } }).then(function (r) {
                  clear(cardMsg);
                  cardMsg.appendChild(alertBox(r.ok ? "ok" : "bad", r.ok ? "Added as a draft — preview it in Edit." : r.error));
                });
              },
            }),
            h("button", {
              class: "btn btn-small btn-ghost", type: "button", text: "Uninstall",
              onclick: function () {
                function attempt(force, deleteData) {
                  siteApi("/plugins/uninstall", { method: "POST", body: { name: plugin.name, force: force, deleteData: deleteData } }).then(function (r) {
                    if (r.ok) { renderShell(); return; }
                    clear(cardMsg);
                    cardMsg.appendChild(alertBox("bad", r.error));
                    if (!force && plugin.usedIn.length) {
                      cardMsg.appendChild(h("button", {
                        class: "btn btn-small", type: "button", text: "Uninstall and remove from pages",
                        onclick: function () { attempt(true, deleteData); },
                      }));
                    }
                  });
                }
                clear(cardMsg);
                cardMsg.appendChild(alertBox("info", "Uninstalling keeps the plugin's data tables on your site. Choose below only if you also want its data deleted."));
                cardMsg.appendChild(h("div", { class: "row" }, [
                  h("button", { class: "btn btn-small", type: "button", text: "Uninstall, keep data", onclick: function () { attempt(false, false); } }),
                  h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Uninstall and delete data", onclick: function () { attempt(false, true); } }),
                ]));
              },
            }),
          ]));
          grid.appendChild(h("div", { class: "card" }, children));
        });
        area.appendChild(grid);
      }

      /* Permissions approval panel (shared by upload + registry) */
      function showInspection(inspection, doInstall) {
        var panel = h("div", { class: "card perm-panel" });
        panel.appendChild(h("h3", { text: inspection.name + " " + inspection.version + " — by " + inspection.author }));
        panel.appendChild(h("p", { class: "sub", text: inspection.description }));
        panel.appendChild(h("p", {}, [h("strong", { text: "Before you install — this plugin can:" })]));
        panel.appendChild(h("ul", { class: "perm-list" }, inspection.permissionLines.map(function (line) {
          return h("li", { text: line });
        })));
        if (inspection.permissionAdditions && inspection.permissionAdditions.length) {
          panel.appendChild(alertBox("info", "This update asks for new permissions: " + inspection.permissionAdditions.join(", ") + ". Approving below covers them."));
        }
        var checksList = h("ul", { class: "perm-list" }, inspection.gauntlet.checks.map(function (c) {
          return h("li", { text: (c.ok ? "✓ " : "✗ ") + c.name + " — " + c.detail });
        }));
        panel.appendChild(h("details", {}, [h("summary", { text: "Safety checks" }), checksList]));
        (inspection.problems || []).forEach(function (p) { panel.appendChild(alertBox("bad", p)); });
        var msg = h("div", {});
        panel.appendChild(msg);
        if (!inspection.ok) {
          panel.appendChild(alertBox("bad", "This plugin did not pass Kelik's checks, so it cannot be installed. Your site is unchanged."));
          return panel;
        }
        var approve = h("input", { type: "checkbox" });
        panel.appendChild(h("label", { class: "check-row" }, [approve, " I have read what this plugin can do and I approve it."]));
        var ack = null;
        if (inspection.badge === "community") {
          ack = h("input", { type: "checkbox" });
          panel.appendChild(alertBox("info", "Community plugin: it has not passed the registry's automated checks. Kelik still verified it here just now, but only install it if you trust the author."));
          panel.appendChild(h("label", { class: "check-row" }, [ack, " I understand this is a community plugin and I trust the author."]));
        }
        panel.appendChild(h("div", { class: "row" }, [
          h("button", {
            class: "btn", type: "button", text: inspection.installedVersion ? "Update plugin" : "Install plugin",
            onclick: function () {
              if (!approve.checked) { clear(msg); msg.appendChild(alertBox("bad", "Tick the approval box first — it is your confirmation that the list above is acceptable.")); return; }
              if (ack && !ack.checked) { clear(msg); msg.appendChild(alertBox("bad", "Tick the community-plugin confirmation first.")); return; }
              clear(msg);
              msg.appendChild(alertBox("info", "Installing and running the site safety check…"));
              doInstall(ack ? ack.checked : false).then(function (r) {
                if (!r.ok) { clear(msg); msg.appendChild(alertBox("bad", r.error)); return; }
                renderShell();
              });
            },
          }),
        ]));
        return panel;
      }

      /* Upload a package */
      area.appendChild(h("h3", { text: "Install from a file" }));
      var dropMsg = h("div", {});
      var fileInput = h("input", { type: "file", accept: ".zip" });
      var dropZone = h("div", { class: "drop-zone" }, [
        h("p", { text: "Drop an extension .zip here, or choose a file. Kelik checks it and shows you exactly what it can do before anything is installed." }),
        fileInput,
        dropMsg,
      ]);
      function handleFile(file) {
        if (!file) return;
        clear(dropMsg);
        dropMsg.appendChild(alertBox("info", "Checking " + file.name + "…"));
        file.arrayBuffer().then(function (buf) {
          return siteApi("/plugins/inspect", { method: "POST", raw: buf });
        }).then(function (r) {
          clear(dropMsg);
          if (!r.ok) {
            (r.problems || [r.error]).forEach(function (p) { dropMsg.appendChild(alertBox("bad", p)); });
            return;
          }
          var inspection = r.inspection;
          dropMsg.appendChild(showInspection(inspection, function (communityAck) {
            return file.arrayBuffer().then(function (buf) {
              return siteApi("/plugins/install", {
                method: "POST", raw: buf,
                headers: { "x-kelik-approved": "true", "x-kelik-community-ack": communityAck ? "true" : "false" },
              });
            });
          }));
        }).catch(function (e) {
          clear(dropMsg);
          dropMsg.appendChild(alertBox("bad", e.message || "That file could not be checked."));
        });
      }
      fileInput.addEventListener("change", function () { handleFile(fileInput.files && fileInput.files[0]); });
      dropZone.addEventListener("dragover", function (ev) { ev.preventDefault(); dropZone.classList.add("drag"); });
      dropZone.addEventListener("dragleave", function () { dropZone.classList.remove("drag"); });
      dropZone.addEventListener("drop", function (ev) {
        ev.preventDefault();
        dropZone.classList.remove("drag");
        handleFile(ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0]);
      });
      area.appendChild(dropZone);

      /* Registry gallery */
      area.appendChild(h("h3", { text: "From the Kelik registry" }));
      if (!data.gallery || !data.gallery.length) {
        area.appendChild(h("p", { class: "sub", text: "No registry plugins are listed yet. Build one with kelik create-extension and submit it — see the Build a plugin chapter on the Kelik website." }));
      } else {
        var galleryGrid = h("div", { class: "ext-grid" });
        data.gallery.forEach(function (entry) {
          var cardMsg = h("div", {});
          var children = [
            h("div", { class: "spread" }, [
              h("h3", { text: entry.name }),
              h("span", { class: "badge " + (entry.badge === "verified" ? "badge-live" : "badge-draft"), text: (entry.badge === "verified" ? "Verified" : "Community") + " · v" + entry.version }),
            ]),
            h("p", { class: "sub", text: entry.description + " — by " + entry.author }),
            cardMsg,
          ];
          if (entry.installedVersion && !entry.updateAvailable) {
            children.push(h("div", { class: "sub", text: "Installed v" + entry.installedVersion }));
          } else {
            children.push(h("button", {
              class: "btn btn-small", type: "button", text: entry.updateAvailable ? "Review update" : "Review and install",
              onclick: function () {
                clear(cardMsg);
                cardMsg.appendChild(alertBox("info", "Downloading and checking…"));
                siteApi("/plugins/inspect-registry", { method: "POST", body: { name: entry.name } }).then(function (r) {
                  clear(cardMsg);
                  if (!r.ok) { cardMsg.appendChild(alertBox("bad", r.error)); return; }
                  cardMsg.appendChild(showInspection(r.inspection, function (communityAck) {
                    return siteApi("/plugins/install-registry", { method: "POST", body: { name: entry.name, approved: true, communityAck: communityAck } });
                  }));
                });
              },
            }));
          }
          galleryGrid.appendChild(h("div", { class: "card" }, children));
        });
        area.appendChild(galleryGrid);
      }
    }).catch(function (e) {
      clear(area);
      area.appendChild(alertBox("bad", e.message || "Could not load community plugins."));
    });
  }

  /* ---------- Menus ---------- */
  function renderMenus(main) {
    if (!state.siteId) return needSite(main);
    main.appendChild(h("h1", { text: "Pages" }));
    main.appendChild(h("p", { class: "sub", text: "Add a page, edit pages in the classic editor or visually in the Builder, and choose which appear in your website menus and in what order. The safety check makes sure no link breaks." }));
    var holder = h("div", {}, [alertBox("info", "Loading your menu…")]);
    main.appendChild(holder);
    siteApi("/menus").then(function (data) {
      clear(holder);
      if (!data.ok) { holder.appendChild(alertBox("bad", data.error)); return; }
      var msg = h("div", {});
      holder.appendChild(msg);
      var items = data.menus.map(function (m) { return { file: m.file, path: m.path, label: m.label, inMenu: m.inMenu, isHome: m.isHome }; });
      var editorHolder = h("div", {});
      var listHolder = h("div", {});
      holder.appendChild(h("div", { class: "row" }, [
        h("button", { class: "btn", type: "button", text: "Add New Page",
          onclick: function () { drawPageEditor(null); } }),
        h("span", { class: "sub", text: "or pick Edit on a page below" }),
      ]));
      holder.appendChild(editorHolder);
      function draw() {
        clear(listHolder);
        items.forEach(function (item, index) {
          var label = textInput(item.label);
          label.addEventListener("input", function () { item.label = label.value; });
          var checkbox = h("input", { type: "checkbox" });
          checkbox.checked = item.inMenu;
          checkbox.addEventListener("change", function () { item.inMenu = checkbox.checked; });
          listHolder.appendChild(h("div", { class: "card menu-row" }, [
            h("div", { class: "spread" }, [
              h("div", {}, [
                h("strong", { text: cleanPath(item.path) }),
                item.isHome ? h("span", { class: "badge badge-live", text: "Home page" }) : null,
              ]),
              h("div", { class: "row" }, [
                h("button", {
                  class: "btn btn-small btn-ghost", type: "button", text: "↑",
                  onclick: function () {
                    if (index === 0) return;
                    var tmp = items[index - 1]; items[index - 1] = items[index]; items[index] = tmp;
                    draw();
                  },
                }),
                h("button", {
                  class: "btn btn-small btn-ghost", type: "button", text: "↓",
                  onclick: function () {
                    if (index === items.length - 1) return;
                    var tmp = items[index + 1]; items[index + 1] = items[index]; items[index] = tmp;
                    draw();
                  },
                }),
                h("button", {
                  class: "btn btn-small", type: "button", text: "Edit",
                  onclick: function () { drawPageEditor(item); },
                }),
                h("button", {
                  class: "btn btn-small btn-ghost", type: "button", text: "Open in Builder",
                  onclick: function () { state.builderFile = item.file; state.view = "builder"; renderShell(); },
                }),
                h("button", {
                  class: "btn btn-small btn-ghost", type: "button", text: "Duplicate",
                  onclick: function () {
                    var title = window.prompt("Title for the copy of " + cleanPath(item.path), item.label + " copy");
                    if (!title) return;
                    siteApi("/menus/add", { method: "POST", body: { title: title, slug: "", duplicateOf: item.file, inMenu: true } })
                      .then(function (r) {
                        if (!r.ok) { clear(msg); msg.appendChild(alertBox("bad", r.error)); return; }
                        renderShell();
                      });
                  },
                }),
                item.isHome ? null : h("button", {
                  class: "btn btn-small btn-ghost", type: "button", text: "Delete page",
                  onclick: function () {
                    if (!window.confirm("Risk warning: delete " + cleanPath(item.path) + "? The page leaves your menus and, once published, visitors get a not-found page. Pages linking to it must be fixed first — Kelik refuses while links remain.")) return;
                    siteApi("/menus/delete", { method: "POST", body: { file: item.file } })
                      .then(function (r) {
                        if (!r.ok) { clear(msg); msg.appendChild(alertBox("bad", r.error)); return; }
                        renderShell();
                      });
                  },
                }),
              ]),
            ]),
            field("Menu label", label),
            h("label", { class: "check-line" }, [checkbox, " Show in menus"]),
          ]));
        });
      }

      function builderOp(file, body) {
        body.file = file;
        return siteApi("/builder/op", { method: "POST", body: body }).then(function (r) {
          if (!r.ok) throw new Error(r.error || "Builder change failed.");
          return r;
        });
      }
      function setBlockTexts(file, index, pairs) {
        var chain = Promise.resolve();
        pairs.forEach(function (pair) {
          chain = chain.then(function () {
            return builderOp(file, { op: "text", index: index, path: pair[0], value: pair[1] });
          });
        });
        return chain;
      }
      function addImageBlock(file, media, to) {
        return builderOp(file, { op: "add", blockId: "image", to: to }).then(function (r) {
          var idx = to === undefined ? r.blocks.length - 1 : to;
          var texts = (r.blocks[idx] && r.blocks[idx].texts) || [];
          var pairs = [];
          texts.forEach(function (t) {
            if (/#prop:SOURCE$/.test(t.path)) pairs.push([t.path, media.path]);
            if (/#prop:ALT$/.test(t.path)) pairs.push([t.path, media.alt || ""]);
          });
          return setBlockTexts(file, idx, pairs);
        });
      }
      function drawPageEditor(item) {
        clear(editorHolder);
        var isNew = !item;
        var err = h("div", {});
        var title = textInput(isNew ? "" : item.label, { placeholder: "Add title", "aria-label": "Page title" });
        var slug = textInput("", { placeholder: "about (optional)", "aria-label": "Page address" });
        var bodyArea = h("textarea", { class: "input classic-textarea", rows: "18", "aria-label": "Page text" });
        var originalTexts = [];
        if (isNew) {
          bodyArea.value = "";
        } else {
          bodyArea.value = "Loading page text…";
          loadModel().then(function () {
            var page = (state.model.pages || []).find(function (pg) { return pg.path === item.path; });
            originalTexts = page ? page.editables.filter(function (e) { return !e.isImage; }) : [];
            bodyArea.value = originalTexts.map(function (e) { return e.text; }).join("\n\n");
          }).catch(function () { bodyArea.value = ""; });
        }
        var status = h("select", { class: "input", "aria-label": "Status" }, [
          h("option", { value: "draft", text: "Draft" }),
          h("option", { value: "published", text: "Published (via Publish screen)" }),
        ]);
        var visibility = h("select", { class: "input", "aria-label": "Visibility" }, [
          h("option", { value: "public", text: "Public — shown in menus" }),
          h("option", { value: "hidden", text: "Hidden from menus" }),
        ]);
        visibility.value = isNew || item.inMenu ? "public" : "hidden";
        var order = h("input", { class: "input", type: "number", min: "1", "aria-label": "Menu order" });
        order.value = isNew ? String(items.length + 1) : String(items.indexOf(item) + 1);
        var featuredState = { path: "", alt: "" };
        var featuredLabel = h("div", { class: "sub", text: "No featured image set in this editor yet." });
        var classic = null;

        function applyMenuOrder(list, file, wantedOrder) {
          var idx = list.findIndex(function (i) { return i.file === file; });
          if (idx === -1) return Promise.resolve();
          var entry = list.splice(idx, 1)[0];
          var at = Math.max(0, Math.min(list.length, (parseInt(wantedOrder, 10) || list.length + 1) - 1));
          list.splice(at, 0, entry);
          return siteApi("/menus/apply", {
            method: "POST",
            body: { items: list.map(function (i) { return { file: i.file, label: i.label, inMenu: i.inMenu }; }) },
          }).then(function (r) { if (!r.ok) throw new Error(r.error); });
        }
        function saveExisting(goPublish) {
          var paragraphs = bodyArea.value.split(/\n\s*\n/).map(function (t) { return t.trim(); });
          if (classic) classic.syncFromVisual();
          paragraphs = bodyArea.value.split(/\n\s*\n/).map(function (t) { return t.trim(); });
          var chain = Promise.resolve();
          if (paragraphs.length !== originalTexts.length) {
            clear(err);
            err.appendChild(alertBox("bad", "The number of text blocks changed (" + originalTexts.length +
              " on the page, " + paragraphs.length + " here), so the words were not saved from Text mode — " +
              "adding or removing blocks is a Builder job (Visual tab). Title, visibility and order below still save."));
          } else {
            originalTexts.forEach(function (e, i) {
              if (paragraphs[i] === e.text) return;
              chain = chain.then(function () {
                return siteApi("/edit", { method: "POST",
                  body: { file: item.file, section: e.section, path: e.path, value: paragraphs[i] } })
                  .then(function (r) { if (!r.ok) throw new Error(r.error); });
              });
            });
          }
          item.label = title.value.trim() || item.label;
          item.inMenu = visibility.value === "public";
          chain.then(function () { return applyMenuOrder(items.slice(), item.file, order.value); })
            .then(function () {
              if (goPublish || status.value === "published") { state.view = "publish"; renderShell(); return; }
              clear(err);
              err.appendChild(alertBox("ok", "Page saved as a draft. Publish to make it live."));
            })
            .catch(function (e) { clear(err); err.appendChild(alertBox("bad", e.message)); });
        }
        function saveNew(goPublish) {
          if (!title.value.trim()) {
            clear(err); err.appendChild(alertBox("bad", "Give the page a title first.")); return;
          }
          if (classic) classic.syncFromVisual();
          var oldFiles = items.map(function (i) { return i.file; });
          siteApi("/menus/add", {
            method: "POST",
            body: { title: title.value.trim(), slug: slug.value.trim(), duplicateOf: "",
              inMenu: visibility.value === "public" },
          }).then(function (r) {
            if (!r.ok) throw new Error(r.error);
            var menus = r.menus || [];
            var created = menus.find(function (m) { return oldFiles.indexOf(m.file) === -1; }) || menus[menus.length - 1];
            if (!created) throw new Error("Page created, but Kelik could not find it to add your text.");
            var chain = Promise.resolve();
            bodyArea.value.split(/\n\s*\n/).map(function (t) { return t.trim(); }).filter(Boolean)
              .forEach(function (para) {
                chain = chain.then(function () {
                  var img = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(para);
                  if (img) return addImageBlock(created.file, { path: img[2], alt: img[1] }, undefined);
                  var isHeading = para.indexOf("## ") === 0 || para.indexOf("# ") === 0;
                  return builderOp(created.file, { op: "add", blockId: isHeading ? "heading" : "text" })
                    .then(function (rr) {
                      var idx = rr.blocks.length - 1;
                      var t = ((rr.blocks[idx] && rr.blocks[idx].texts) || [])[0];
                      return t ? setBlockTexts(created.file, idx,
                        [[t.path, para.replace(/^#+ /, "")]]) : null;
                    });
                });
              });
            if (featuredState.path) {
              chain = chain.then(function () {
                return addImageBlock(created.file, featuredState, 0);
              });
            }
            return chain.then(function () {
              var list = menus.map(function (m) {
                return { file: m.file, label: m.label, inMenu: m.inMenu };
              });
              return applyMenuOrder(list, created.file, order.value);
            });
          }).then(function () {
            if (goPublish || status.value === "published") { state.view = "publish"; renderShell(); return; }
            renderShell();
          }).catch(function (e) { clear(err); err.appendChild(alertBox("bad", e.message)); });
        }
        function save(goPublish) { if (isNew) saveNew(goPublish); else saveExisting(goPublish); }

        var previewFrame = null;
        if (!isNew) {
          previewFrame = h("iframe", { class: "builder-preview classic-page-preview",
            title: "Page preview — open the Builder to edit visually" });
          previewFrame.src = apiBase() + "/api/site/" + encodeURIComponent(state.siteId) +
            "/preview/" + encodeURIComponent(item.path);
        }
        classic = classicEditor({
          heading: isNew ? "Add New Page" : "Edit Page",
          titleInput: title,
          permalinkEl: isNew
            ? h("div", {}, [
                h("div", { class: "classic-permalink", text: "Permalink: your-site/" + (slug.value || "page-address") + "/" }),
                field("Page address (slug)", slug, "Lowercase letters and hyphens. Leave empty to use the title."),
              ])
            : h("div", { class: "classic-permalink", text: "Permalink: " + cleanPath(item.path) }),
          bodyArea: bodyArea,
          visualNote: "Visual is the Builder — drag blocks, click to edit. Text edits the words.",
          visualBuilder: {
            note: isNew
              ? "Save the page first, then shape it visually in the Builder — drag blocks, click anything to edit it."
              : "This is your page. Open the Builder to edit it visually — drag blocks, click anything, double-click words to type.",
            label: isNew ? "Save first, then open Builder" : "Open in Builder (Visual)",
            onOpen: function () {
              if (isNew) { saveNew(false); return; }
              state.builderFile = item.file; state.view = "builder"; renderShell();
            },
            previewEl: previewFrame,
          },
          onAddMedia: function (insert) {
            mediaPicker(function (m) {
              if (isNew) { insert(m); return; }
              addImageBlock(item.file, m, undefined).then(function () {
                clear(err);
                err.appendChild(alertBox("ok", "Photo added to the page as a draft — see it in the Builder (Visual tab)."));
              }).catch(function (e) { clear(err); err.appendChild(alertBox("bad", e.message)); });
            });
          },
          helpText: "Visual mode is the Kelik Builder: drag blocks to reorder, click anything to select it, double-click words to type right there. Text mode lists the page's words in order — edit them in place (adding or removing whole blocks is a Builder job). Save Draft keeps changes private; Publish runs the proof check and makes the site live. Visibility controls whether the page appears in menus; Order sets its menu position.",
          belowEditor: [],
          sideBoxes: [
            classicSideBox("Publish", [
              h("div", { class: "row" }, [
                h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Save Draft",
                  onclick: function () { status.value = "draft"; save(false); } }),
                isNew
                  ? h("span", { class: "sub", text: "Preview after saving" })
                  : h("a", { class: "btn btn-small btn-ghost", target: "_blank", rel: "noopener",
                      href: apiBase() + "/api/site/" + encodeURIComponent(state.siteId) +
                        "/preview/" + encodeURIComponent(item.path),
                      text: "Preview" }),
              ]),
              field("Status", status),
              field("Visibility", visibility),
              h("p", { class: "sub", text: "Publish date: immediately, when you publish the site. (Pages cannot be scheduled — posts can.)" }),
              h("div", { class: "classic-publish-foot" }, [
                isNew || item.isHome
                  ? h("button", { class: "classic-trash", type: "button", text: "Cancel",
                      onclick: function () { clear(editorHolder); } })
                  : h("button", { class: "classic-trash", type: "button", text: "Move to Trash",
                      onclick: function () {
                        if (!window.confirm("Risk warning: delete " + cleanPath(item.path) + "? The page leaves your menus and, once published, visitors get a not-found page. Pages linking to it must be fixed first — Kelik refuses while links remain.")) return;
                        siteApi("/menus/delete", { method: "POST", body: { file: item.file } })
                          .then(function (r) {
                            if (!r.ok) { clear(err); err.appendChild(alertBox("bad", r.error)); return; }
                            renderShell();
                          });
                      } }),
                h("button", { class: "btn classic-publish-btn", type: "button", text: "Publish",
                  onclick: function () { save(true); } }),
              ]),
            ]),
            classicSideBox("Page Attributes", [
              field("Parent", h("select", { class: "input", disabled: "disabled" }, [
                h("option", { text: "(no parent — pages are top level)" }),
              ]), "Kelik pages are flat; use menus to group them."),
              field("Template", h("select", { class: "input" }, [
                h("option", { text: "Default template" }),
              ]), "Header/footer templates live in Builder → More tools."),
              field("Order", order, "Menu position, 1 = first."),
            ]),
            classicSideBox("Featured Image", [
              featuredLabel,
              h("button", {
                class: "btn btn-small", type: "button", text: "Set featured image",
                onclick: function () {
                  mediaPicker(function (m) {
                    featuredState = { path: m.path, alt: m.alt || "" };
                    if (isNew) {
                      featuredLabel.textContent = "Featured image: " + m.path + " (added at the top when you save)";
                      return;
                    }
                    addImageBlock(item.file, featuredState, 0).then(function () {
                      featuredLabel.textContent = "Featured image added at the top of the page (draft): " + m.path;
                    }).catch(function (e) { clear(err); err.appendChild(alertBox("bad", e.message)); });
                  });
                },
              }),
              h("p", { class: "sub", text: "Kelik pages carry their photo on the page itself, so this adds it as the first block." }),
            ]),
            classicSideBox("Custom Fields", [
              h("p", { class: "sub", text: "No custom fields on Kelik pages yet. Extra data lives in Admin lists; extra styling lives in Builder → Advanced." }),
            ], false),
            classicSideBox("Discussion", [
              h("p", { class: "sub", text: "Comments are a site-wide setting in Kelik." }),
              h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Open Comments settings",
                onclick: function () { state.view = "comments"; renderShell(); } }),
            ], false),
            classicSideBox("Author", [
              h("p", { class: "sub", text: "Edited by " + (state.username || "you") + ". Pages do not carry a byline." }),
            ], false),
          ],
        });
        var card = h("div", { class: "card classic-card" }, [err, classic.el]);
        editorHolder.appendChild(card);
        card.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }

      holder.appendChild(listHolder);
      draw();
      holder.appendChild(h("button", {
        class: "btn", type: "button", text: "Save menu",
        onclick: function () {
          siteApi("/menus/apply", {
            method: "POST",
            body: { items: items.map(function (i) { return { file: i.file, label: i.label, inMenu: i.inMenu }; }) },
          }).then(function (r) {
            clear(msg);
            msg.appendChild(alertBox(r.ok ? "ok" : "bad", r.ok ? "Menu saved as a draft. Publish to make it live." : r.error));
          });
        },
      }));
    }).catch(function (e) {
      clear(holder);
      holder.appendChild(alertBox("bad", e.message || "Could not load the menu."));
    });
  }

  /* ---------- Shop (spec 3.20.1) ----------
     Shop is always in the sidebar. No SHOP block yet -> setup
     flow (turn on, payments, first product). Shop on -> products,
     discounts, shipping/tax, settings, and the orders/customers/
     reports screens with honest empty states (orders live on the
     merchant backend, never in Kelik). */
  function renderShop(main) {
    if (!state.siteId) return needSite(main);
    main.appendChild(h("h1", { text: "Shop" }));
    main.appendChild(h("p", { class: "sub", text: "Sell from this website: products, checkout, shipping, tax and orders. Money goes directly to you — Kelik never sees card details or secret keys." }));
    var holder = h("div", {}, [alertBox("info", "Loading shop…")]);
    main.appendChild(holder);
    siteApi("/shop").then(function (data) {
      clear(holder);
      if (!data.ok) { holder.appendChild(alertBox("bad", data.error)); return; }
      var msg = h("div", {});
      holder.appendChild(msg);
      function say(ok, text) { clear(msg); msg.appendChild(alertBox(ok ? "ok" : "bad", text)); }
      function post(path, body, doneText) {
        return siteApi(path, { method: "POST", body: body }).then(function (r) {
          if (!r.ok) { say(false, r.error); return false; }
          if (doneText) say(true, doneText);
          return true;
        });
      }
      var s = data.settings || {};

      /* --- setup / settings card (always shown) --- */
      var storeName = textInput(s.storeName || "");
      var currency = textInput(s.currency || "£");
      var currencyCode = textInput(s.currencyCode || "GBP");
      var country = textInput(s.country || "GB");
      var whatsapp = textInput(s.whatsapp || "", { placeholder: "447700900123" });
      var stripe = textInput(s.stripe || "", { placeholder: "https://buy.stripe.com/…" });
      var paypal = textInput(s.paypal || "", { placeholder: "https://www.paypal.com/…" });
      var orders = textInput(s.orders || "", { placeholder: "https://your-backend.example/orders" });
      var cod = h("input", { type: "checkbox" }); cod.checked = s.cod !== false;
      var accounts = h("input", { type: "checkbox" }); accounts.checked = s.accounts !== false;
      var taxIncluded = h("input", { type: "checkbox" }); taxIncluded.checked = s.taxIncluded !== false;
      var taxDisplay = h("select", { class: "input" }, [
        h("option", { value: "incl", text: "Prices include tax" }),
        h("option", { value: "excl", text: "Prices exclude tax" }),
      ]);
      taxDisplay.value = s.taxDisplay || "incl";
      function settingsBody() {
        return {
          storeName: storeName.value, currency: currency.value,
          currencyCode: currencyCode.value, country: country.value,
          whatsapp: whatsapp.value, stripe: stripe.value, paypal: paypal.value,
          cod: cod.checked, accounts: accounts.checked, orders: orders.value,
          auth: s.auth || "", taxIncluded: taxIncluded.checked,
          taxDisplay: taxDisplay.value,
        };
      }
      holder.appendChild(h("div", { class: "card" }, [
        h("h3", { text: data.hasShop ? "Shop settings & payments" : "Turn on the shop for this site" }),
        h("p", { class: "sub", text: data.hasShop
          ? "Checkout routes and tax basics. Payment links are your own public links — secret keys stay in your own hosting, never here."
          : "No shop on this site yet. Pick at least one checkout route and fill in your first product below, then turn it on. It is saved as a draft — publish when you are ready." }),
        field("Shop name", storeName),
        h("div", { class: "grid-2" }, [
          field("Currency symbol", currency),
          field("Currency code", currencyCode, "Such as GBP, USD, PKR."),
          field("Country code", country, "Such as GB, US, PK."),
        ]),
        h("label", { class: "check-line" }, [cod, " Cash on Delivery"]),
        h("label", { class: "check-line" }, [accounts, " Customer accounts (guest checkout always works)"]),
        field("WhatsApp order number", whatsapp, "International digits. Orders arrive as a WhatsApp message with the full cart."),
        field("Stripe payment link", stripe, "Your own public payment link. Card details never touch Kelik."),
        field("PayPal payment link", paypal),
        field("Orders endpoint (optional)", orders, "Your own backend address that receives order details. Kelik does not store orders."),
        h("label", { class: "check-line" }, [taxIncluded, " Entered prices already include tax"]),
        field("Tax display", taxDisplay),
        h("button", {
          class: "btn", type: "button",
          text: data.hasShop ? "Save shop settings" : "Turn on the shop",
          onclick: function () {
            var body = settingsBody();
            if (!data.hasShop) {
              if (!pName.value.trim() || !pPrice.value.trim()) {
                say(false, "Fill in your first product below (name and price), then turn the shop on — an empty shop cannot publish.");
                return;
              }
              body.product = {
                sku: "", name: pName.value, price: pPrice.value,
                salePrice: pSale.value, stock: pStock.value, photo: pPhoto.value,
                alt: pAlt.value, description: pDesc.value, categories: pCats.value,
                tags: "", weight: "",
              };
            }
            post(data.hasShop ? "/shop/settings" : "/shop/enable", body,
              data.hasShop ? "Shop settings saved as a draft. Publish to make them live." : "Shop turned on as a draft with your first product. Publish when you are ready.")
              .then(function (ok) { if (ok && !data.hasShop) renderShell(); });
          },
        }),
      ]));

      /* --- products --- */
      var pName = textInput("");
      var pPrice = textInput("", { placeholder: "12.50" });
      var pSale = textInput("", { placeholder: "optional" });
      var pStock = textInput("", { placeholder: "optional" });
      var pPhoto = textInput("", { placeholder: "images/mug.jpg" });
      var pAlt = textInput("");
      var pDesc = textInput("");
      var pCats = textInput("", { placeholder: "Kitchen, Gifts" });
      var productCard = h("div", { class: "card" }, [
        h("h3", { text: "Products" }),
      ]);
      if (!data.products.length) {
        productCard.appendChild(h("p", { class: "sub", text: data.hasShop ? "No products yet — add your first one." : "Turn the shop on above, then add products here." }));
      }
      data.products.forEach(function (p) {
        productCard.appendChild(h("div", { class: "spread" }, [
          h("div", {}, [
            h("strong", { text: p.name || p.sku }),
            h("div", { class: "sub", text: (s.currency || "£") + p.price + (p.salePrice ? " (sale " + (s.currency || "£") + p.salePrice + ")" : "") + (p.stock !== "" && p.stock !== undefined ? " · stock " + p.stock : "") + (p.stock === "0" ? " · out of stock" : "") }),
          ]),
          h("div", { class: "row" }, [
            h("button", {
              class: "btn btn-small btn-ghost", type: "button", text: "Edit",
              onclick: function () {
                pName.value = p.name || ""; pPrice.value = p.price || "";
                pSale.value = p.salePrice || ""; pStock.value = p.stock || "";
                pPhoto.value = p.photo || ""; pAlt.value = p.alt || "";
                pDesc.value = p.description || ""; pCats.value = p.categories || "";
                pName.dataset.sku = p.sku;
                say(true, "Editing " + (p.name || p.sku) + " — change the fields and save.");
              },
            }),
            h("button", {
              class: "btn btn-small btn-ghost", type: "button", text: "Delete",
              onclick: function () {
                if (!window.confirm("Risk warning: delete \"" + (p.name || p.sku) + "\" from the shop? Once published, customers can no longer buy it and links to it break.")) return;
                post("/shop/product/delete", { sku: p.sku }).then(function (ok) { if (ok) renderShell(); });
              },
            }),
          ]),
        ]));
      });
      productCard.appendChild(h("h3", { text: "Add / edit a product" }));
      productCard.appendChild(field("Product name", pName));
      productCard.appendChild(h("div", { class: "grid-2" }, [
        field("Price", pPrice, "Such as 12.50 — the price shown is the price charged."),
        field("Sale price", pSale),
        field("Stock", pStock, "0 means out of stock and cannot be ordered."),
        field("Categories", pCats),
      ]));
      productCard.appendChild(field("Photo path", pPhoto, "From your Media library, such as images/mug.jpg."));
      productCard.appendChild(field("Photo description", pAlt));
      productCard.appendChild(field("Description", pDesc));
      productCard.appendChild(h("button", {
        class: "btn", type: "button", text: "Save product",
        onclick: function () {
          post("/shop/product", {
            sku: pName.dataset.sku || "", name: pName.value, price: pPrice.value,
            salePrice: pSale.value, stock: pStock.value, photo: pPhoto.value,
            alt: pAlt.value, description: pDesc.value, categories: pCats.value,
            tags: "", weight: "",
          }).then(function (ok) { if (ok) renderShell(); });
        },
      }));
      holder.appendChild(productCard);

      /* --- discounts --- */
      var dCode = textInput("", { placeholder: "WELCOME10" });
      var dPercent = textInput("", { placeholder: "10" });
      var discountCard = h("div", { class: "card" }, [h("h3", { text: "Discount codes" })]);
      if (!data.discounts.length) discountCard.appendChild(h("p", { class: "sub", text: "No discount codes yet." }));
      data.discounts.forEach(function (d) {
        discountCard.appendChild(h("div", { class: "spread" }, [
          h("div", { text: d.code + " — " + (d.percent ? d.percent + "% off" : (s.currency || "£") + d.amount + " off") }),
          h("button", {
            class: "btn btn-small btn-ghost", type: "button", text: "Delete",
            onclick: function () {
              if (!window.confirm("Risk warning: delete discount code " + d.code + "? Customers using it will no longer get the discount once published.")) return;
              post("/shop/discount/delete", { code: d.code }).then(function (ok) { if (ok) renderShell(); });
            },
          }),
        ]));
      });
      discountCard.appendChild(h("div", { class: "grid-2" }, [
        field("Code", dCode),
        field("Percent off", dPercent),
      ]));
      discountCard.appendChild(h("button", {
        class: "btn", type: "button", text: "Save discount code",
        onclick: function () {
          post("/shop/discount", { code: dCode.value, percent: dPercent.value, amount: "", expires: "", minSpend: "" })
            .then(function (ok) { if (ok) renderShell(); });
        },
      }));
      holder.appendChild(discountCard);

      /* --- shipping & tax basics --- */
      function blockCard(title, kind, blocks, fields) {
        var card = h("div", { class: "card" }, [h("h3", { text: title })]);
        if (!blocks.length) card.appendChild(h("p", { class: "sub", text: "Nothing set yet." }));
        blocks.forEach(function (b) {
          var summary = Object.keys(b.props).map(function (k) { return k.toLowerCase() + " " + b.props[k]; }).join(" · ");
          card.appendChild(h("div", { class: "spread" }, [
            h("div", {}, [h("strong", { text: b.id }), h("div", { class: "sub", text: summary })]),
            h("button", {
              class: "btn btn-small btn-ghost", type: "button", text: "Delete",
              onclick: function () {
                if (!window.confirm("Risk warning: delete this " + kind.toLowerCase() + " rule (" + b.id + ")? Checkout prices can change for customers once published.")) return;
                post("/shop/block", { kind: kind, id: b.id, props: {}, delete: true })
                  .then(function (ok) { if (ok) renderShell(); });
              },
            }),
          ]));
        });
        var idInput = textInput("", { placeholder: kind === "SHIPPING" ? "uk-standard" : "vat-standard" });
        card.appendChild(field("Name", idInput));
        var inputs = {};
        fields.forEach(function (f) {
          inputs[f[0]] = textInput("", { placeholder: f[2] || "" });
          card.appendChild(field(f[1], inputs[f[0]]));
        });
        card.appendChild(h("button", {
          class: "btn", type: "button", text: "Save",
          onclick: function () {
            var props = {};
            fields.forEach(function (f) { if (inputs[f[0]].value.trim()) props[f[0]] = inputs[f[0]].value.trim(); });
            post("/shop/block", { kind: kind, id: idInput.value, props: props, delete: false })
              .then(function (ok) { if (ok) renderShell(); });
          },
        }));
        return card;
      }
      holder.appendChild(blockCard("Shipping", "SHIPPING", data.shipping || [], [
        ["NAME", "Shown to customers", "Standard delivery"],
        ["PRICE", "Price", "3.99"],
        ["FREEOVER", "Free over (optional)", "50.00"],
        ["COUNTRIES", "Countries (optional)", "GB"],
      ]));
      holder.appendChild(blockCard("Tax rates", "TAX", data.tax || [], [
        ["NAME", "Shown to customers", "VAT"],
        ["RATE", "Rate percent", "20"],
        ["COUNTRIES", "Countries (optional)", "GB"],
      ]));

      /* --- orders / customers / reports / reviews / abandoned --- */
      holder.appendChild(h("div", { class: "card" }, [
        h("h3", { text: "Orders" }),
        h("p", { class: "sub", text: data.ordersNote || "No orders yet." }),
        h("h3", { text: "Customers & reports" }),
        h("p", { class: "sub", text: "Customers, sales reports, refunds, verified-buyer reviews and abandoned carts are worked out from your orders on your own backend. Kelik stores none of that data, so these screens fill in once your orders endpoint is connected and orders arrive." }),
      ]));
    }).catch(function (e) {
      clear(holder);
      holder.appendChild(alertBox("bad", e.message || "Could not load the shop."));
    });
  }

  /* ---------- Builder (spec 3.20.1) ----------
     Kelik Builder: always in the sidebar. Drag blocks to
     reorder, click a block to edit its text and style in the
     side panel, add blocks from the palette. Every change saves
     as a draft through the build gate; Publish stays
     verify-gated on the Publish screen. */
  function renderBuilder(main) {
    if (!state.siteId) return needSite(main);
    var modeBtns = ["inside", "full"].map(function (mode) {
      return h("button", {
        class: "btn btn-small builder-mode-btn", type: "button",
        "data-builder-mode": mode,
        "aria-pressed": state.builderMode === mode ? "true" : "false",
        title: mode === "full"
          ? "Builder on its own full page, no Studio sidebar — more room for the canvas"
          : "Builder inside Studio, with the Studio sidebar",
        text: mode === "full" ? "Full page" : "Inside Studio",
        onclick: function () {
          state.builderMode = mode;
          try { localStorage.setItem("kelik-builder-mode", mode); } catch (e) { /* private mode */ }
          var shell = document.querySelector(".shell");
          if (shell) shell.classList.toggle("builder-full", mode === "full");
          modeBtns.forEach(function (b) {
            b.setAttribute("aria-pressed", b.getAttribute("data-builder-mode") === mode ? "true" : "false");
          });
          window.dispatchEvent(new Event("resize"));
        },
      });
    });
    main.appendChild(h("div", { class: "builder-head" }, [
      h("h1", { text: "Builder" }),
      h("div", { class: "builder-mode-toggle", role: "group", "aria-label": "Builder layout" }, modeBtns),
    ]));
    main.appendChild(h("p", { class: "sub builder-steps", text: "Easy as 1-2-3:  1  Click anything on the page to select it (double-click text to type right there).   2  Change its words or look on the right, or drag a new block from the left onto the page (tapping it works too).   3  Everything saves as a draft by itself — press Publish when you are happy." }));
    var holder = h("div", {}, [alertBox("info", "Loading Builder…")]);
    main.appendChild(holder);
    var undoStack = [];
    var redoStack = [];

    function load(file) {
      siteApi("/builder" + (file ? "/" + encodeURIComponent(file) : "")).then(function (data) {
        clear(holder);
        if (!data.ok) { holder.appendChild(alertBox("bad", data.error)); return; }
        draw(data);
      }).catch(function (e) {
        clear(holder);
        holder.appendChild(alertBox("bad", e.message || "Could not load the Builder."));
      });
    }

    function draw(data) {
      clear(holder);
      var msg = h("div", {});
      holder.appendChild(msg);
      function say(ok, text) {
        clear(msg); msg.appendChild(alertBox(ok ? "ok" : "bad", text));
        if (toolbarRefs.status) toolbarRefs.status.textContent = ok ? "Draft saved" : "Not saved — see the message above";
      }
      function refreshToolbar() {
        if (toolbarRefs.undo) toolbarRefs.undo.disabled = !undoStack.length;
        if (toolbarRefs.redo) toolbarRefs.redo.disabled = !redoStack.length;
        ["desktop", "tablet", "phone"].forEach(function (d) {
          var b = toolbarRefs[d];
          if (!b) return;
          b.className = "btn btn-small" + (device === d ? "" : " btn-ghost");
          b.setAttribute("aria-pressed", device === d ? "true" : "false");
        });
      }
      var selected = data.blocks.length ? 0 : -1;
      var selectedPath = "self";
      var panelTab = "content";
      var openGroups = { colours: true, typography: true, spacing: true };
      var openTools = {};
      var openMore = {};
      var toolbarRefs = {};
      var device = "desktop";
      var canvasZoom = "fit"; // "fit" (full page width visible) or a scale like 1 = 100%
      var canvasScale = 1;
      var cssDevice = "desktop";
      var draggingPalette = null; // palette block being dragged to the canvas
      var dropAt = null;          // block index the drop line points at
      var dropIntoSection = null; // section index when dropping INTO it
      var canvasBlocks = [];      // preview DOM nodes, one per block
      var addMenuAt = null;       // insert index for the section-bar add menu
      var addInside = null;       // plus-button target { section, path, after, leaf }
      var startDesc = "";
      var startUrl = "";
      var clipboard = "";
      var styleClipboard = null;
      var fontQuery = "";
      var editingTemplate = "";
      var historySteps = [{ label: "Open page", source: null, at: new Date().toLocaleTimeString() }];
      var historyIndex = 0;
      var lockSvg = function (locked) {
        return locked
          ? '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'
          : '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.7-1.5"/></svg>';
      };
      function layerFor(section, path) {
        return (data.layers || []).find(function (l) {
          return l.section === section && l.path === path;
        }) || null;
      }
      function layerName(section, path, fallback) {
        var layer = layerFor(section, path);
        return layer && layer.name ? layer.name : fallback;
      }
      function layerLocked(section, path) {
        var layer = layerFor(section, path);
        return !!(layer && layer.locked);
      }
      function renameLayer(section, path, current) {
        var name = window.prompt("Name this layer (blank clears the name):", current || "");
        if (name === null) return;
        op({ op: "layer-rename", index: section, path: path, name: name },
          name.trim() ? "Layer named \"" + name.trim() + "\" (draft)." : "Layer name cleared (draft).");
      }
      function toggleLock(section, path) {
        var locked = layerLocked(section, path);
        op({ op: "layer-lock", index: section, path: path, locked: !locked },
          locked ? "Layer unlocked — it can be edited again." : "Layer locked — editing, deleting and moving it are refused until you unlock it.");
      }
      function navNode(section, path) {
        var found = null;
        (function walk(nodes) {
          (nodes || []).forEach(function (n) {
            if (n.path === path) found = n;
            walk(n.children);
          });
        })(data.blocks[section] ? data.blocks[section].navigator : []);
        return found;
      }
      function childCount(section, path) {
        if (path === "self") return (data.blocks[section].navigator || []).length;
        var node = navNode(section, path);
        return node ? (node.children || []).length : 0;
      }
      function dropInto(payload, toSection, toPath) {
        var from;
        try { from = JSON.parse(payload); } catch (e) { return false; }
        if (!from || from.section === undefined || !from.path) return false;
        var index = childCount(toSection, toPath);
        // Same-parent append: the server removes first, so the last
        // valid slot is one less than the current child count.
        var fromParent = from.path.indexOf(".") >= 0
          ? from.path.slice(0, from.path.lastIndexOf(".")) : "self";
        if (from.section === toSection && fromParent === toPath && index > 0) index -= 1;
        op({
          op: "move-into", index: from.section, path: from.path,
          fromSection: from.section, fromPath: from.path,
          toSection: toSection, toPath: toPath, to: index,
        }, "Block moved into the container (draft).");
        return true;
      }
      var eyeSvg = function (open) {
        return open
          ? '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="3"/></svg>'
          : '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 3l18 18"/><path d="M10.6 6.2A9.8 9.8 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.2 3.6M6.6 6.9A16.6 16.6 0 0 0 2 12s3.5 6 10 6c1.5 0 2.9-.3 4.1-.9"/></svg>';
      };
      function findElement(block, path) {
        if (!block || path === "self") {
          return block ? { kind: block.kind, label: block.label, path: "self", styleable: true,
            styles: block.styles, elementCss: block.elementCss, attrs: block.attrs, visibility: block.visibility } : null;
        }
        var found = null;
        (function walk(nodes) {
          (nodes || []).forEach(function (n) {
            if (n.path === path) found = n;
            walk(n.children);
          });
        })(block.navigator);
        return found;
      }

      var pageSelect = h("select", { class: "input" }, data.pages.map(function (p) {
        return h("option", { value: p.file, text: p.label });
      }));
      pageSelect.value = data.page.file;
      pageSelect.addEventListener("change", function () { undoStack = []; redoStack = []; load(pageSelect.value); });

      var preview = h("iframe", { class: "builder-preview", title: "Page preview" });
      // Canvas click-to-select, including nested elements: match
      // navigator rows to preview DOM nodes (tag + label, document
      // order). Same-origin preview only; any mismatch leaves the
      // preview alone rather than selecting the wrong element.
      preview.addEventListener("load", function () {
        try {
          var doc = preview.contentDocument;
          if (!doc || !doc.body || !data.blocks.length) return;
          var candidates = Array.prototype.slice.call(doc.body.children).filter(function (el) {
            return ["SCRIPT", "STYLE", "LINK"].indexOf(el.tagName) === -1 &&
              !el.classList.contains("k-skip") && !el.classList.contains("kelik-badge");
          });
          var flat = [];
          candidates.forEach(function (el) {
            if (el.tagName !== "MAIN") { flat.push(el); return; }
            var kids = Array.prototype.slice.call(el.children).filter(function (c) {
              return ["SCRIPT", "STYLE"].indexOf(c.tagName) === -1;
            });
            if (kids.length) kids.forEach(function (k) { flat.push(k); }); else flat.push(el);
          });
          canvasBlocks = flat.length === data.blocks.length ? flat : [];
          if (flat.length !== data.blocks.length) return;
          var style = doc.createElement("style");
          style.textContent = ".kelik-builder-selected{outline:3px solid #2271b1;outline-offset:-3px}" +
            ".kelik-builder-element{outline:3px solid #0B6E4F;outline-offset:-3px}[data-kelik-block]{cursor:pointer}" +
            "[data-kelik-block]:hover{outline:2px dashed #72aee6;outline-offset:-2px}" +
            "[data-kelik-path]:hover{outline:2px dashed #0B6E4F;outline-offset:-2px}";
          doc.head.appendChild(style);
          var TAG_FOR = { H1: "H1", H2: "H2", H3: "H3", P: "P", LINK: "A", BUTTON: "BUTTON",
            IMAGE: "IMG", LIST: "UL", ITEM: "LI", NAV: "NAV", HEADER: "HEADER", FOOTER: "FOOTER",
            SECTION: "SECTION", FORM: "FORM", TABLE: "TABLE", ROW: "TR", CELL: "TD", VIDEO: "VIDEO" };
          flat.forEach(function (el, i) {
            el.setAttribute("data-kelik-block", String(i));
            if (i === selected && selectedPath === "self") el.classList.add("kelik-builder-selected");
            var used = [el];
            (function annotate(nodes) {
              (nodes || []).forEach(function (node) {
                var tag = (TAG_FOR[node.kind] || "DIV").toLowerCase();
                var label = (node.label || "").trim().slice(0, 40);
                var match = Array.prototype.slice.call(el.querySelectorAll(tag)).filter(function (cand) {
                  return used.indexOf(cand) === -1 &&
                    (label === "" || (cand.textContent || "").indexOf(label) !== -1 ||
                     cand.getAttribute("alt") === label);
                })[0];
                if (match) {
                  used.push(match);
                  match.setAttribute("data-kelik-path", node.path);
                  if (i === selected && selectedPath === node.path) match.classList.add("kelik-builder-element");
                }
                annotate(node.children);
              });
            })(data.blocks[i].navigator);
            el.addEventListener("click", function (event) {
              if (event.target.isContentEditable) return;
              event.preventDefault();
              var hit = event.target.closest ? event.target.closest("[data-kelik-path]") : null;
              selected = i;
              selectedPath = hit && el.contains(hit) ? hit.getAttribute("data-kelik-path") : "self";
              panelTab = "content";
              drawBlocks();
            }, true);
            el.addEventListener("dblclick", function (event) {
              var hit = event.target.closest ? event.target.closest("[data-kelik-path]") : null;
              if (!hit || !el.contains(hit)) return;
              event.preventDefault();
              selected = i;
              selectedPath = hit.getAttribute("data-kelik-path");
              var original = hit.textContent;
              hit.contentEditable = "true";
              hit.focus();
              var range = doc.createRange();
              range.selectNodeContents(hit);
              var sel = doc.defaultView.getSelection();
              sel.removeAllRanges();
              sel.addRange(range);
              var done = false;
              function finish(commit) {
                if (done) return;
                done = true;
                hit.contentEditable = "false";
                hit.removeEventListener("blur", onBlur);
                hit.removeEventListener("keydown", onKey);
                var text = hit.textContent.trim();
                if (!commit || text === original.trim()) {
                  hit.textContent = original;
                  drawBlocks();
                  return;
                }
                op({ op: "inline-text", index: i, path: selectedPath, value: text },
                  "Text edited inline (draft).");
              }
              function onBlur() { finish(true); }
              function onKey(e) {
                if (e.key === "Enter") { e.preventDefault(); finish(true); }
                else if (e.key === "Escape") { e.preventDefault(); finish(false); }
              }
              hit.addEventListener("blur", onBlur);
              hit.addEventListener("keydown", onKey);
            }, true);
          });
        } catch (e) { /* cross-origin preview: navigator selection still works */ }
      });
      function refreshPreview() {
        canvasBlocks = [];
        preview.src = apiBase() + "/api/site/" + encodeURIComponent(state.siteId) +
          "/preview/" + encodeURIComponent(data.page.path) + "?t=" + Date.now();
        layoutCanvas();
      }

      function op(body, doneText, opts) {
        body.file = data.page.file;
        return siteApi("/builder/op", { method: "POST", body: body }).then(function (r) {
          // KE-RISK is a preview the caller confirms; quietError
          // callers show r.error themselves, verbatim, in place.
          if (!r.ok) {
            if (r.code !== "KE-RISK" && !(opts && opts.quietError)) say(false, r.error);
            return r;
          }
          if (r.source !== undefined) { undoStack.push(r.source); redoStack = []; }
          if (r.blocks) data.blocks = r.blocks;
          if (r.customCss !== undefined) data.customCss = r.customCss;
          if (r.layers) data.layers = r.layers;
          if (r.classes) data.classes = r.classes;
          if (r.templates) data.templates = r.templates;
          addMenuAt = null;
          if (r.nextSource !== undefined && body.op !== "restore") {
            historySteps = historySteps.slice(0, historyIndex + 1);
            historySteps.push({
              label: (doneText || body.op).replace(/ \(draft\)\.?$/, ""),
              source: r.nextSource, at: new Date().toLocaleTimeString(),
            });
            historyIndex = historySteps.length - 1;
          }
          say(true, doneText || "Saved as a draft.");
          drawBlocks();
          refreshPreview();
          return r;
        });
      }

      var blocksHolder = h("div", {});
      var panelHolder = h("div", {});
      var toolsHolder = h("div", {});

      var sectionBar = h("div", { class: "builder-section-bar", "aria-label": "Selected section actions" });
      var startHolder = h("div", {});
      var dropLine = h("div", { class: "builder-drop-line", "aria-hidden": "true" });
      dropLine.style.display = "none";
      var dropShield = h("div", { class: "builder-drop-shield", "aria-hidden": "true" });
      dropShield.style.display = "none";
      var dropHighlight = h("div", { class: "builder-drop-highlight", "aria-hidden": "true" });
      dropHighlight.style.display = "none";
      // Canvas stage: the preview iframe keeps its true device
      // width (1280/768/390) and is scaled to fit the canvas, so
      // the whole page width is visible — never squashed into the
      // centre column or clipped at the edges. The wrap scrolls
      // when zoomed past fit; the page itself scrolls inside the
      // iframe, so the full height is reachable too.
      var canvasStage = h("div", { class: "builder-canvas-stage" }, [preview, dropHighlight, dropLine, dropShield]);
      var canvasWrap = h("div", { class: "builder-canvas-wrap" }, [canvasStage]);
      function deviceWidthPx() {
        return parseInt(device === "phone" ? "390px" : device === "tablet" ? "768px" : "1280px", 10);
      }
      function layoutCanvas() {
        if (!canvasWrap.clientWidth) return;
        var padX = 24, padY = 24;
        var availW = Math.max(200, canvasWrap.clientWidth - padX);
        var availH = Math.max(240, canvasWrap.clientHeight - padY);
        var w = deviceWidthPx();
        canvasScale = canvasZoom === "fit" ? Math.min(1, availW / w) : canvasZoom;
        var logicalH = Math.round(Math.max(480, Math.min(1400, availH / canvasScale)));
        preview.style.width = w + "px";
        preview.style.height = logicalH + "px";
        preview.style.maxWidth = "none";
        preview.style.transform = "scale(" + canvasScale + ")";
        var stageW = Math.round(w * canvasScale);
        canvasStage.style.width = stageW + "px";
        canvasStage.style.height = Math.round(logicalH * canvasScale) + "px";
        canvasStage.style.marginLeft = Math.max(0, Math.floor((availW - stageW) / 2)) + "px";
        if (toolbarRefs.zoomLabel) {
          toolbarRefs.zoomLabel.textContent =
            (canvasZoom === "fit" ? "Fit " : "") + Math.round(canvasScale * 100) + "%";
          toolbarRefs.zoomLabel.title = w + "px wide page" + (canvasZoom === "fit"
            ? " scaled to fit the canvas — click for 100%"
            : " — click to fit the whole width in the canvas");
        }
      }
      var ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 2];
      function stepCanvasZoom(dir) {
        var next = dir > 0 ? ZOOM_STEPS[ZOOM_STEPS.length - 1] : ZOOM_STEPS[0];
        for (var i = 0; i < ZOOM_STEPS.length; i++) {
          if (dir > 0 && ZOOM_STEPS[i] > canvasScale + 0.001) { next = ZOOM_STEPS[i]; break; }
          if (dir < 0 && ZOOM_STEPS[i] < canvasScale - 0.001) next = ZOOM_STEPS[i];
        }
        canvasZoom = next;
        layoutCanvas();
      }
      if (window.ResizeObserver) new ResizeObserver(layoutCanvas).observe(canvasWrap);
      window.addEventListener("resize", layoutCanvas);

      function plainBlockName(b) {
        return (typeof PLAIN_NAME !== "undefined" && PLAIN_NAME[b.id]) || b.name;
      }
      // One add path for tap, drag-drop and the section bar.
      // The add op takes an insert index, so a dropped block
      // lands exactly where the drop line pointed.
      function addPaletteBlockInto(b, section, path, after) {
        path = path || "self";
        var childIndex = after === null || after === undefined ? childCount(section, path) : after;
        if (b.id === "custom-code" && !window.confirm("Risk warning: add a Custom code block? Custom code can break layout or slow this page. It runs sandboxed, Kelik guarantees cover the rest of the page, and the block is marked unverified in the proof report. Verify still checks the page before publishing.")) return;
        addInside = null;
        var body = { op: "add-into", blockId: b.id, index: section, toSection: section, toPath: path };
        if (after !== null && after !== undefined) body.to = after;
        op(body, plainBlockName(b) + " added inside as a draft \u2014 click it on the page to edit it.")
          .then(function (r) {
            if (r && r.ok) {
              selected = section;
              selectedPath = path === "self" ? String(childIndex) : path + "." + childIndex;
              drawBlocks();
            }
          });
      }
      // Plus-button menu: the no-drag way to add inside. Every
      // section gets a plus bar under it and every element row
      // gets a plus; the menu lists every block that can go
      // inside (Container first), with search. Wording is
      // identical in hosted Studio (studio/builder.js).
      var ADD_INSIDE_SKIP = ["section", "map", "call-bar", "back-to-top"];
      function addInsideBlocks() {
        var first = ["container", "heading", "text", "image", "button", "columns"];
        var all = (data.palette || []).filter(function (b) { return ADD_INSIDE_SKIP.indexOf(b.id) === -1; });
        return first.map(function (id) {
          return all.find(function (b) { return b.id === id; });
        }).filter(Boolean).concat(all.filter(function (b) { return first.indexOf(b.id) === -1; }));
      }
      function toggleAddInside(section, path, after, leaf) {
        var key = leaf || path;
        addInside = addInside && addInside.section === section && (addInside.leaf || addInside.path) === key
          ? null : { section: section, path: path, after: after === undefined ? null : after, leaf: leaf || null };
        drawBlocks();
        var search = blocksHolder.querySelector("[data-add-inside-search]");
        if (search && addInside) search.focus();
      }
      function addInsideMenu(section, path, after) {
        if (!addInside || addInside.section !== section || addInside.path !== path) return null;
        var heading = path === "self" ? "Add inside this section"
          : after !== null && after !== undefined ? "Add after this element" : "Add inside this element";
        var hint = after !== null && after !== undefined
          ? "This element cannot hold blocks, so the new block goes right after it, inside the same parent."
          : "Choose a block \u2014 it goes inside, not after.";
        var grid = h("div", { class: "add-inside-grid" });
        var none = h("p", { class: "add-inside-none", text: "No block matches that search." });
        none.hidden = true;
        addInsideBlocks().forEach(function (b) {
          var btn = h("button", { class: "add-inside-item", type: "button",
            text: plainBlockName(b), title: "Add " + plainBlockName(b) + " inside",
            onclick: function (e) {
              e.stopPropagation();
              addPaletteBlockInto(b, section, path, after);
            } });
          btn.setAttribute("data-search",
            (plainBlockName(b) + " " + (b.description || "") + " " + b.category).toLowerCase());
          grid.appendChild(btn);
        });
        var search = h("input", { type: "search", class: "add-inside-search",
          placeholder: "Search blocks to add inside",
          "aria-label": "Search blocks to add inside", autocomplete: "off" });
        search.setAttribute("data-add-inside-search", "");
        search.addEventListener("input", function () {
          var q = search.value.trim().toLowerCase();
          var any = false;
          Array.prototype.forEach.call(grid.children, function (btn) {
            btn.hidden = !!q && btn.getAttribute("data-search").indexOf(q) === -1;
            if (!btn.hidden) any = true;
          });
          none.hidden = any;
        });
        search.addEventListener("click", function (e) { e.stopPropagation(); });
        var menu = h("div", { class: "add-inside-menu", role: "group", "aria-label": heading }, [
          h("div", { class: "add-inside-head" }, [
            h("strong", { text: heading }),
            h("button", { class: "add-inside-close", type: "button", text: "Close",
              onclick: function (e) { e.stopPropagation(); addInside = null; drawBlocks(); } }),
          ]),
          h("p", { class: "add-inside-hint", text: hint }),
          search, grid, none,
        ]);
        menu.addEventListener("click", function (e) { e.stopPropagation(); });
        return menu;
      }
      function plusSvg() {
        return '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 2v12M2 8h12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
      }
      function addPaletteBlock(b, at) {
        if (b.id === "custom-code" && !window.confirm("Risk warning: add a Custom code block? Custom code can break layout or slow this page. It runs sandboxed, Kelik guarantees cover the rest of the page, and the block is marked unverified in the proof report. Verify still checks the page before publishing.")) return;
        var index = Math.max(0, Math.min(at, data.blocks.length));
        op({ op: "add", blockId: b.id, to: index },
          plainBlockName(b) + " block added as a draft \u2014 click it on the page to edit it.")
          .then(function (r) {
            if (r && r.ok) { selected = index; selectedPath = "self"; drawBlocks(); }
          });
      }
      function endPaletteDrag() {
        draggingPalette = null;
        dropAt = null;
        dropIntoSection = null;
        dropLine.style.display = "none";
        dropShield.style.display = "none";
        dropHighlight.style.display = "none";
        canvasWrap.classList.remove("builder-drop-active");
      }
      // Pointer height over the preview -> nearest block boundary.
      // Preview nodes are same-origin, so their on-screen tops and
      // bottoms line up with the pointer; if they cannot be matched
      // to blocks, fall back to an even split of the preview height.
      function dropIndexFor(clientY) {
        var rect = preview.getBoundingClientRect();
        // Pointer is in scaled canvas pixels; block rects inside
        // the preview are unscaled iframe pixels. lineY is
        // returned unscaled and scaled again by the caller.
        var y = (clientY - rect.top) / canvasScale;
        var logicalH = rect.height / canvasScale;
        if (canvasBlocks.length === data.blocks.length && canvasBlocks.length) {
          for (var i = 0; i < canvasBlocks.length; i++) {
            var r = canvasBlocks[i].getBoundingClientRect();
            var frac = r.height ? (y - r.top) / r.height : 0;
            var kind = data.blocks[i] && data.blocks[i].kind;
            if (frac > 0.2 && frac < 0.8 && (kind === "SECTION" || kind === "DIV" || kind === "MAIN") &&
                draggingPalette && draggingPalette.id !== "section") {
              return { index: i, intoSection: i, lineY: Math.min(logicalH, r.bottom), intoRect: r };
            }
            if (y < r.top + r.height / 2) return { index: i, lineY: Math.max(0, r.top) };
          }
          var last = canvasBlocks[canvasBlocks.length - 1].getBoundingClientRect();
          return { index: data.blocks.length, lineY: Math.min(logicalH, last.bottom) };
        }
        var frac = logicalH ? Math.max(0, Math.min(1, y / logicalH)) : 1;
        var index = Math.round(frac * data.blocks.length);
        return { index: index, lineY: data.blocks.length ? (index / data.blocks.length) * logicalH : logicalH / 2 };
      }
      // The shield sits over the iframe only while a palette block
      // is being dragged, so dragover/drop reach this page instead
      // of being swallowed by the preview document.
      canvasWrap.addEventListener("dragover", function (e) {
        if (!draggingPalette) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
        var spot = dropIndexFor(e.clientY);
        dropAt = spot.index;
        dropIntoSection = spot.intoSection === undefined ? null : spot.intoSection;
        dropLine.style.display = "";
        dropLine.style.top = Math.round(spot.lineY * canvasScale) + "px";
        dropLine.style.left = "0px";
        dropLine.style.width = canvasStage.style.width;
        if (spot.intoRect) {
          dropHighlight.style.display = "";
          dropHighlight.style.top = Math.round(spot.intoRect.top * canvasScale) + "px";
          dropHighlight.style.left = Math.round(spot.intoRect.left * canvasScale) + "px";
          dropHighlight.style.width = Math.round(spot.intoRect.width * canvasScale) + "px";
          dropHighlight.style.height = Math.round(spot.intoRect.height * canvasScale) + "px";
          dropHighlight.setAttribute("data-label", "Add " + plainBlockName(draggingPalette) + " inside this section");
        } else {
          dropHighlight.style.display = "none";
        }
      });
      canvasWrap.addEventListener("dragleave", function (e) {
        if (!draggingPalette) return;
        if (e.relatedTarget && canvasWrap.contains(e.relatedTarget)) return;
        dropAt = null;
        dropIntoSection = null;
        dropLine.style.display = "none";
        dropHighlight.style.display = "none";
      });
      canvasWrap.addEventListener("drop", function (e) {
        if (!draggingPalette) return;
        e.preventDefault();
        var block = draggingPalette;
        var at = dropAt === null ? data.blocks.length : dropAt;
        var into = dropIntoSection;
        endPaletteDrag();
        if (into !== null && into !== undefined) addPaletteBlockInto(block, into);
        else addPaletteBlock(block, at);
      });

      var sectionSvg = function (path) {
        return '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' + path + '"/></svg>';
      };
      function sectionButton(label, iconPath, title, onclick, disabled) {
        var btn = h("button", {
          class: "btn btn-small btn-ghost builder-section-btn", type: "button",
          title: title, "aria-label": title, onclick: onclick,
        });
        btn.innerHTML = sectionSvg(iconPath) + "<span>" + label + "</span>";
        if (disabled) btn.disabled = true;
        return btn;
      }
      // Toolbar for the selected section, right above the canvas:
      // the everyday actions without hunting through lists.
      function drawSectionBar() {
        clear(sectionBar);
        if (selected < 0 || !data.blocks[selected]) {
          sectionBar.appendChild(h("span", { class: "sub", text: "Click a section on the page and its actions appear here." }));
          return;
        }
        var block = data.blocks[selected];
        var label = layerName(selected, "self", block.label);
        sectionBar.appendChild(h("strong", { class: "builder-section-label", text: label, title: label }));
        sectionBar.appendChild(sectionButton("Add above", "M12 5v14M5 12h14",
          "Add a new block above this section",
          function () { addMenuAt = addMenuAt === selected ? null : selected; drawSectionBar(); }));
        sectionBar.appendChild(sectionButton("Add below", "M12 5v14M5 12h14",
          "Add a new block below this section",
          function () { addMenuAt = addMenuAt === selected + 1 ? null : selected + 1; drawSectionBar(); }));
        sectionBar.appendChild(sectionButton("Duplicate", "M9 9h11v11H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1",
          "Make a copy of this section below it",
          function () { addMenuAt = null; op({ op: "duplicate", index: selected }, "Section duplicated (draft)."); }));
        sectionBar.appendChild(sectionButton("Move up", "M6 15l6-6 6 6",
          "Move this section up one place",
          function () {
            if (selected <= 0) return;
            var from = selected;
            op({ op: "move", index: from, to: from - 1 }, "Section moved up (draft).")
              .then(function (r) { if (r && r.ok) { selected = from - 1; drawBlocks(); } });
          }, selected <= 0));
        sectionBar.appendChild(sectionButton("Move down", "M6 9l6 6 6-6",
          "Move this section down one place",
          function () {
            if (selected >= data.blocks.length - 1) return;
            var from = selected;
            op({ op: "move", index: from, to: from + 1 }, "Section moved down (draft).")
              .then(function (r) { if (r && r.ok) { selected = from + 1; drawBlocks(); } });
          }, selected >= data.blocks.length - 1));
        sectionBar.appendChild(sectionButton("Delete", "M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m3 0l-1 13a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1L6 7",
          "Delete this section from the draft page",
          function () {
            addMenuAt = null;
            if (window.confirm("Risk warning: delete this block from the draft page? Its text and styling are removed; Undo can bring it back before you leave the Builder.")) {
              op({ op: "remove", index: selected }, "Section deleted (draft).");
            }
          }));
        if (addMenuAt !== null) {
          var quick = (data.palette || []).filter(function (b) {
            return ["heading", "text", "image", "button", "section", "columns"].indexOf(b.id) !== -1;
          });
          var menu = h("div", { class: "builder-add-menu", role: "group",
            "aria-label": "Choose a block to add" }, [
            h("span", { class: "sub", text: addMenuAt <= selected ? "Add above:" : "Add below:" }),
          ].concat(quick.map(function (b) {
            return h("button", { class: "btn btn-small", type: "button", text: plainBlockName(b),
              onclick: function () { var at = addMenuAt; addMenuAt = null; addPaletteBlock(b, at); } });
          })).concat([
            h("span", { class: "sub", text: "or drag any block from the left onto the page." }),
          ]));
          sectionBar.appendChild(menu);
        }
      }

      // Empty page: two plain ways to start, no blank-page stare.
      // Both are real Builder ops now: describe-page builds this
      // page from one sentence, import-url brings a public page's
      // words, links and photos onto it. Nothing goes live until
      // Publish; a page with real content answers KE-RISK with a
      // preview first, and only the confirmed resend
      // (riskConfirmed: true) replaces anything.
      function drawStartCard() {
        clear(startHolder);
        if (data.blocks.length) return;
        var desc = h("textarea", { class: "input", rows: "3",
          "aria-label": "Describe your business",
          placeholder: "e.g. A friendly driving school in Luton \u2014 manual lessons, patient instructor, first lesson half price." });
        desc.value = startDesc;
        desc.addEventListener("input", function () { startDesc = desc.value; });
        var url = textInput(startUrl, { type: "url",
          "aria-label": "Website address to import",
          placeholder: "https://your-old-website.co.uk" });
        url.addEventListener("input", function () { startUrl = url.value; });
        var note = h("div", { class: "builder-start-note", "aria-live": "polite" });
        var DESC_LABEL = "Build this page from my description";
        var IMPORT_LABEL = "Import this website";
        var descBtn = h("button", { class: "btn btn-small", type: "button", text: DESC_LABEL,
          onclick: function () {
            if (!desc.value.trim()) {
              clear(note);
              note.appendChild(alertBox("bad", "Write a sentence about the business first \u2014 name, trade, town and what you offer is plenty."));
              desc.focus();
              return;
            }
            runSimpleStart(
              { op: "describe-page", description: desc.value.trim() },
              "Page built from your description (draft) \u2014 click any section to edit it, and Publish when you are ready.",
              descBtn, "Building your page\u2026");
          } });
        var importBtn = h("button", { class: "btn btn-small btn-ghost", type: "button", text: IMPORT_LABEL,
          onclick: function () {
            var value = url.value.trim();
            if (!value) {
              clear(note);
              note.appendChild(alertBox("bad", "Paste the website address first."));
              url.focus();
              return;
            }
            // A bare domain is fine; anything with a scheme goes
            // to the server as typed, so its refusal (KE-IMPORT)
            // can be shown exactly as written.
            if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = "https://" + value;
            runSimpleStart(
              { op: "import-url", url: value },
              "Website imported onto this page (draft) \u2014 click any section to edit it, and Publish when you are ready.",
              importBtn, "Importing that page\u2026");
          } });

        function setBusy(busy, activeBtn, busyText) {
          descBtn.disabled = busy;
          importBtn.disabled = busy;
          desc.disabled = busy;
          url.disabled = busy;
          descBtn.textContent = busy && activeBtn === descBtn ? busyText : DESC_LABEL;
          importBtn.textContent = busy && activeBtn === importBtn ? busyText : IMPORT_LABEL;
        }
        function fillWarnings(fill) {
          return fill && Array.isArray(fill.warnings)
            ? fill.warnings.filter(function (w) { return String(w || "").trim(); })
            : [];
        }
        function showFillWarnings(fill, target) {
          fillWarnings(fill).forEach(function (warning) {
            target.appendChild(alertBox("warn", warning));
          });
        }
        // What the preview will put on the page, in plain words.
        function previewLines(fill) {
          var lines = [];
          if (!fill) return lines;
          if (fill.title) lines.push("Preview: " + fill.title);
          if (Array.isArray(fill.sections) && fill.sections.length) {
            lines.push("Sections: " + fill.sections.join(", ") + ".");
          }
          var summary = fill.summary || {};
          var bits = [];
          ["headings", "paragraphs", "images", "links"].forEach(function (key) {
            if (typeof summary[key] === "number" && summary[key] > 0) {
              bits.push(summary[key] + " " + key);
            }
          });
          if (bits.length) lines.push("Brought across: " + bits.join(", ") + ".");
          return lines;
        }
        function runSimpleStart(body, doneText, btn, busyText) {
          clear(note);
          setBusy(true, btn, busyText);
          note.appendChild(alertBox("info", body.op === "import-url"
            ? "Fetching that page and building your draft\u2026"
            : "Building your page from your description\u2026"));
          return op(body, doneText, { quietError: true }).then(function (r) {
            if (r && r.ok) {
              // The start card redraws away now the page has
              // blocks, so fill warnings go under the success
              // message where they stay readable.
              showFillWarnings(r.fill, msg);
              selected = data.blocks.length ? 0 : -1;
              selectedPath = "self";
              drawBlocks();
              return r;
            }
            setBusy(false);
            clear(note);
            if (r && r.code === "KE-RISK") {
              // Preview only \u2014 the server wrote nothing. Show
              // what would land, then the English risk confirm;
              // confirming resends the same op with
              // riskConfirmed: true, cancelling changes nothing.
              note.appendChild(alertBox("info",
                "Preview ready \u2014 nothing on this page has changed yet. " +
                "Confirm the risk warning to replace this page's content, " +
                "or cancel to keep everything as it is."));
              previewLines(r.fill).forEach(function (line) {
                note.appendChild(h("p", { class: "sub builder-start-preview", text: line }));
              });
              showFillWarnings(r.fill, note);
              riskConfirm({
                title: body.op === "import-url"
                  ? "Replace this page with the imported website?"
                  : "Replace this page from your description?",
                risks: [r.message ||
                  "Risk warning: this replaces the page's current content. Confirm you understand before replacing."]
                  .concat(previewLines(r.fill))
                  .concat(fillWarnings(r.fill)),
                confirmLabel: body.op === "import-url" ? "Replace page with import" : "Replace page",
                onConfirm: function () {
                  runSimpleStart(
                    Object.assign({}, body, { riskConfirmed: true }),
                    doneText, btn, busyText);
                },
              });
              return r;
            }
            // KE-IMPORT and friends: the server's words, verbatim,
            // next to the form that caused them. Nothing was
            // changed, and the typed address/description stays.
            note.appendChild(alertBox("bad",
              (r && (r.error || r.message)) || "That did not work. Nothing was changed."));
            if (toolbarRefs.status) {
              toolbarRefs.status.textContent = "Not saved \u2014 see the message in the start card";
            }
            return r;
          }).catch(function (e) {
            setBusy(false);
            clear(note);
            note.appendChild(alertBox("bad",
              e && e.message ? e.message : "That did not work. Nothing was changed."));
          });
        }

        startHolder.appendChild(h("div", { class: "builder-start-card" }, [
          h("h3", { text: "This page is empty \u2014 let us fill it" }),
          h("p", { class: "sub", text: "Pick whichever is easier. You can change everything afterwards, and nothing goes live until you press Publish." }),
          h("div", { class: "builder-start-grid" }, [
            h("div", { class: "builder-start-option" }, [
              h("h4", { text: "Describe your business" }),
              h("p", { class: "sub", text: "A sentence or two is plenty \u2014 name, trade, town, services, phone. This page is built from it as a draft you can edit straight away." }),
              desc,
              descBtn,
            ]),
            h("div", { class: "builder-start-option" }, [
              h("h4", { text: "Import a website" }),
              h("p", { class: "sub", text: "Already have a website somewhere else? Paste its address and its words, links and photos are brought onto this page as a draft." }),
              url,
              importBtn,
              h("p", { class: "sub", text: "Only public pages can be imported. Check you have the right to reuse its words and photos." }),
            ]),
          ]),
          note,
          h("p", { class: "sub", text: "Or simply drag a block from the left onto the page below \u2014 a heading is a good first one." }),
        ]));
      }

      function drawTools() {
        clear(toolsHolder);
        var host = toolsHolder;
        function toolSection(key, titleEl, hint) {
          var det = h("details", { class: "builder-fold" });
          if (openTools[key]) det.open = true;
          det.addEventListener("toggle", function () { openTools[key] = det.open; });
          var sum = h("summary", { class: "builder-fold-sum" }, [titleEl]);
          var body = h("div", { class: "builder-fold-body" });
          if (hint) body.appendChild(h("p", { class: "sub", text: hint }));
          det.appendChild(sum); det.appendChild(body);
          toolsHolder.appendChild(det);
          host = body;
        }
        // Session steps panel: named steps, click to jump.
        toolSection("steps", h("h3", { text: "Session steps" }),
          "Steps from this Builder session — click one to jump back to it. Saved drafts and publish history live on the Publish screen.");
        historySteps.forEach(function (step, idx) {
          var jump = h("button", {
            class: "btn btn-small btn-ghost", type: "button", text: "Jump here",
            onclick: function () {
              if (!step.source) return;
              siteApi("/builder/op", { method: "POST", body: {
                file: data.page.file, op: "restore", source: step.source,
              } }).then(function (r) {
                if (!r.ok) { say(false, r.error); return; }
                undoStack.push(r.source);
                data.blocks = r.blocks;
                if (r.layers) data.layers = r.layers;
                if (r.classes) data.classes = r.classes;
                historyIndex = idx;
                say(true, "Jumped to \"" + step.label + "\" (draft).");
                drawBlocks(); refreshPreview();
              });
            },
          });
          if (idx === historyIndex || !step.source) jump.disabled = true;
          host.appendChild(h("div", { class: "spread" }, [
            h("span", {}, [
              h("strong", { text: step.label }),
              h("span", { class: "sub", text: " · " + step.at + (idx === historyIndex ? " · current" : "") }),
            ]),
            jump,
          ]));
        });
        // Classes manager.
        toolSection("classes", h("h3", { text: "Classes (advanced)" }),
          "Reusable style names for this page. Most people never need this.");
        var classes = (data.classes || []).filter(function (c) { return c.name.indexOf("studio-") !== 0; });
        if (!classes.length) {
          host.appendChild(h("p", { class: "sub", text: "No classes on this page yet — add one in Class & ID on a selected element, then manage it here." }));
        }
        classes.forEach(function (cls) {
          var propsText = Object.keys(cls.base || {}).map(function (k) {
            return k + "=" + cls.base[k];
          }).join(", ");
          host.appendChild(h("div", { class: "spread" }, [
            h("span", {}, [
              h("strong", { text: "." + cls.name }),
              " — used " + cls.uses + " time(s)" +
              (cls.extends ? ", extends ." + cls.extends : "") +
              (propsText ? " · " + propsText : ""),
            ]),
            h("span", { class: "row" }, [
              h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Rename",
                onclick: function () {
                  var name = window.prompt("Rename class ." + cls.name + " to:", cls.name);
                  if (!name || name === cls.name) return;
                  op({ op: "class-rename", index: Math.max(0, selected), className: cls.name, newName: name },
                    "Class renamed to ." + name + " (draft).");
                } }),
              h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Edit props",
                onclick: function () {
                  var raw = window.prompt(
                    "Props for ." + cls.name + " as PROP=value pairs, comma-separated (e.g. COLOR=#123456, PADDING=24px):",
                    propsText);
                  if (raw === null) return;
                  var props = {};
                  raw.split(",").forEach(function (pair) {
                    var at = pair.indexOf("=");
                    if (at > 0) props[pair.slice(0, at).trim()] = pair.slice(at + 1).trim();
                  });
                  op({ op: "class-edit", index: Math.max(0, selected), className: cls.name, props: props },
                    "Class ." + cls.name + " updated (draft).");
                } }),
              h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Delete",
                onclick: function () {
                  op({ op: "class-delete", index: Math.max(0, selected), className: cls.name })
                    .then(function (r) {
                      if (r && !r.ok && r.code === "KE-RISK") {
                        if (window.confirm("Risk warning: " + r.message + "\n\nDelete the class anyway?")) {
                          op({ op: "class-delete", index: Math.max(0, selected),
                            className: cls.name, riskConfirmed: true },
                            "Class ." + cls.name + " deleted (draft).");
                        }
                      }
                    });
                } }),
            ]),
          ]));
        });
        // Font library picker.
        toolSection("fonts", h("h3", { text: "Fonts for the whole site" }),
          "Pick one font for body text and one for headings, everywhere on the site.");
        var search = textInput(fontQuery, { type: "search", placeholder: "Search fonts — e.g. serif, inter, mono" });
        host.appendChild(field("Search fonts", search));
        host.appendChild(h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Search",
          onclick: function () { fontQuery = search.value; drawTools(); } }));
        var q = fontQuery.trim().toLowerCase();
        (data.fonts || []).filter(function (font) {
          return !q || (font.family + " " + font.category + " " + font.source).toLowerCase().indexOf(q) !== -1;
        }).slice(0, 12).forEach(function (font) {
          host.appendChild(h("div", { class: "spread" }, [
            h("span", {}, [
              h("strong", { text: font.family }),
              h("span", { class: "sub", text: " · " + font.category + " · " + font.source +
                (font.weights && font.weights.length ? " · weights " + font.weights.join("/") : "") }),
            ]),
            h("span", { class: "row" }, [
              h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Use for body",
                onclick: function () {
                  op({ op: "font-apply", index: Math.max(0, selected), family: font.family, target: "body" },
                    font.family + " applied to body text (draft).");
                } }),
              h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Headings",
                onclick: function () {
                  op({ op: "font-apply", index: Math.max(0, selected), family: font.family, target: "heading" },
                    font.family + " applied to headings (draft).");
                } }),
            ]),
          ]));
        });
        // Template editing (partials).
        toolSection("templates", h("h3", { text: "Header & footer templates (advanced)" }));
        var templates = data.templates || [];
        if (!templates.length) {
          host.appendChild(h("p", { class: "sub", text: "No header/footer templates in this project — the site editor screen manages template kinds and assignments." }));
        }
        templates.forEach(function (tpl) {
          host.appendChild(h("div", { class: "spread" }, [
            h("span", {}, [
              h("strong", { text: tpl.name }),
              h("span", { class: "sub", text: " · " + tpl.file + " · " + tpl.kind }),
            ]),
            h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Edit template",
              onclick: function () {
                editingTemplate = editingTemplate === tpl.file ? "" : tpl.file;
                drawTools();
              } }),
          ]));
          if (editingTemplate === tpl.file) {
            var area = h("textarea", { class: "input", rows: "10", spellcheck: "false" });
            area.value = tpl.source;
            host.appendChild(field(tpl.name + " source (Kelik)", area));
            host.appendChild(h("button", { class: "btn btn-small", type: "button", text: "Save template",
              onclick: function () {
                op({ op: "template-edit", index: Math.max(0, selected),
                  templateFile: tpl.file, value: area.value })
                  .then(function (r) {
                    if (r && !r.ok && r.code === "KE-RISK") {
                      if (window.confirm("Risk warning: " + r.message + "\n\nSave the template anyway?")) {
                        editingTemplate = "";
                        op({ op: "template-edit", index: Math.max(0, selected),
                          templateFile: tpl.file, value: area.value, riskConfirmed: true },
                          "Template saved as a draft — it appears on every page using it.");
                      }
                    } else if (r && r.ok) editingTemplate = "";
                  });
              } }));
          }
        });
      }
      function drawPanel() {
        clear(panelHolder);
        if (selected < 0 || !data.blocks[selected]) {
          panelHolder.appendChild(h("h3", { text: "Nothing selected yet" }));
          panelHolder.appendChild(h("p", { class: "sub", text: "Click anything on the page in the middle — a heading, a photo, a button — and its settings appear here. Double-click words to type right on the page." }));
          panelHolder.appendChild(h("p", { class: "sub", text: "Want something new? Pick a block on the left and it is added for you." }));
          return;
        }
        var block = data.blocks[selected];
        var element = findElement(block, selectedPath) || findElement(block, "self");
        selectedPath = element.path;
        var plainKind = { SECTION: "Section", HEADER: "Header", FOOTER: "Footer", NAV: "Menu",
          H1: "Main heading", H2: "Heading", H3: "Small heading", P: "Text", LINK: "Link / button",
          BUTTON: "Button", IMAGE: "Photo", LIST: "List", ITEM: "List item", FORM: "Form",
          TABLE: "Table", VIDEO: "Video", DIV: "Box", MAIN: "Page" }[element.kind] || element.kind;
        panelHolder.appendChild(h("div", { class: "builder-sel-head" }, [
          h("span", { class: "badge badge-live", text: "Selected" }),
          h("h3", { text: plainKind + (element.label ? " — " + element.label : "") }),
        ]));
        if (selectedPath !== "self") {
          panelHolder.appendChild(h("button", {
            class: "btn btn-small btn-ghost", type: "button", text: "Select the whole block instead",
            onclick: function () { selectedPath = "self"; drawBlocks(); },
          }));
        }
        var contentPane = h("div", { class: "builder-pane" });
        var stylePane = h("div", { class: "builder-pane" });
        var advancedPane = h("div", { class: "builder-pane" });
        var panes = { content: contentPane, style: stylePane, advanced: advancedPane };
        var tabBar = h("div", { class: "builder-tabs", role: "tablist", "aria-label": "Settings" },
          [["content", "Content", "Words & photos"], ["style", "Style", "Colours & spacing"],
           ["advanced", "Advanced", "Only if you need it"]].map(function (t) {
            return h("button", {
              class: "builder-tab" + (panelTab === t[0] ? " active" : ""), type: "button",
              role: "tab", "aria-selected": panelTab === t[0] ? "true" : "false",
              title: t[2], text: t[1],
              onclick: function () { panelTab = t[0]; drawPanel(); },
            });
          }));
        panelHolder.appendChild(tabBar);
        Object.keys(panes).forEach(function (k) {
          panes[k].style.display = panelTab === k ? "" : "none";
          panelHolder.appendChild(panes[k]);
        });
        var pane = contentPane;
        // Photo selected: replacing it is the one job people came
        // for, so it leads the panel instead of hiding in a field.
        var photoTexts = (block.texts || []).filter(function (t) {
          var np = t.path.split("#")[0];
          return selectedPath === "self" || np === selectedPath || np.indexOf(selectedPath + ".") === 0;
        });
        var sourceEntry = photoTexts.filter(function (t) { return /#prop:SOURCE$/.test(t.path); })[0] || null;
        var altEntry = photoTexts.filter(function (t) { return /#prop:ALT$/.test(t.path); })[0] || null;
        if (element.kind === "IMAGE" || sourceEntry) {
          var photoCard = h("div", { class: "builder-replace-photo" }, [
            h("h4", { text: "This photo" }),
          ]);
          if (sourceEntry) {
            var replaceWith = function (path) {
              op({ op: "text", index: selected, path: sourceEntry.path, value: path },
                "Photo replaced (draft).");
            };
            var uploadInput = h("input", { type: "file", class: "builder-file-hidden",
              accept: "image/png,image/jpeg,image/webp,image/gif",
              "aria-label": "Upload a new photo from this device" });
            uploadInput.addEventListener("change", function () {
              var file = uploadInput.files && uploadInput.files[0];
              if (!file) return;
              say(true, "Uploading your photo\u2026");
              file.arrayBuffer().then(function (buf) {
                return siteApi("/media/upload", { method: "POST", raw: buf,
                  headers: { "x-kelik-alt": altEntry ? altEntry.text : "" } });
              }).then(function (r) {
                if (!r.ok || !r.media || !r.media.path) { say(false, r.error || "That photo could not be uploaded."); return; }
                replaceWith(r.media.path);
              }).catch(function (e) { say(false, e.message || "That photo could not be uploaded."); });
            });
            var urlInput = textInput("", { type: "url", placeholder: "https://\u2026/photo.jpg",
              "aria-label": "Photo web address" });
            photoCard.appendChild(h("button", {
              class: "btn builder-replace-btn", type: "button", text: "Replace photo",
              title: "Choose a different photo from your media library",
              onclick: function () { mediaPicker(function (m) { replaceWith(m.path); }); },
            }));
            photoCard.appendChild(h("label", { class: "btn btn-ghost builder-upload-btn" }, [
              "Upload a new photo", uploadInput,
            ]));
            photoCard.appendChild(field("Or use a photo from the web", urlInput,
              "Paste the address of a photo you have the right to use."));
            photoCard.appendChild(h("button", {
              class: "btn btn-small btn-ghost", type: "button", text: "Use this photo",
              onclick: function () {
                var value = urlInput.value.trim();
                if (!/^https?:\/\//i.test(value)) {
                  say(false, "Paste a full photo address starting with https:// first.");
                  urlInput.focus();
                  return;
                }
                replaceWith(value);
              },
            }));
            photoCard.appendChild(h("p", { class: "sub", text: "The new photo saves as a draft straight away \u2014 Publish makes it live. Its description is below, under Photo description." }));
          } else {
            photoCard.appendChild(h("p", { class: "sub", text: "This photo has no replaceable file in the draft source, so it cannot be swapped here. Delete the block and add a Photo block instead." }));
          }
          pane.appendChild(photoCard);
        }
        pane.appendChild(h("p", { class: "sub", text: "Change the words below and press Save, or double-click the words on the page and type there." }));
        var shownTexts = (block.texts || []).filter(function (t) {
          var np = t.path.split("#")[0];
          return selectedPath === "self" || np === selectedPath || np.indexOf(selectedPath + ".") === 0;
        });
        if (!shownTexts.length) {
          pane.appendChild(h("p", { class: "sub", text: "No words to change in this part. Try the Style tab for colours and spacing." }));
        }
        shownTexts.forEach(function (t) {
          var input = textInput(t.text);
          var rawLabel = (t.path.split("#")[1] || "Text").replace("prop:", "");
          var plainLabel = { TEXT: "Words", H1: "Main heading", H2: "Heading", H3: "Small heading",
            P: "Paragraph", ALT: "Photo description (for screen readers)", CAPTION: "Photo caption",
            URL: "Link address", SOURCE: "Photo file", TITLE: "Title", LABEL: "Label" }[rawLabel.toUpperCase()] || rawLabel;
          pane.appendChild(field(plainLabel, input));
          pane.appendChild(h("button", {
            class: "btn btn-small", type: "button", text: "Save",
            onclick: function () { op({ op: "text", index: selected, path: t.path, value: input.value }, "Saved as a draft."); },
          }));
        });
        pane.appendChild(h("h4", { text: "Whole block" }));
        pane.appendChild(h("div", { class: "row" }, [
          h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Duplicate block",
            onclick: function () { op({ op: "duplicate", index: selected }, "Block duplicated (draft)."); } }),
          h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Delete block",
            onclick: function () {
              if (window.confirm("Risk warning: delete this block from the draft page? Its text and styling are removed; Undo can bring it back before you leave the Builder.")) op({ op: "remove", index: selected });
            } }),
        ]));
        pane = stylePane;
        pane.appendChild(h("p", { class: "sub", text: "Make it look right. Start with Colours and Space — the rest is there when you want it. Press Save style at the bottom when done." }));
        pane.appendChild(h("h4", { text: "Style for which screen?" }));
        var deviceRow = h("div", { class: "row" }, ["desktop", "tablet", "mobile", "hover", "active", "focus"].map(function (d) {
          return h("button", {
            class: "btn btn-small" + (cssDevice === d ? "" : " btn-ghost"), type: "button",
            text: { desktop: "Computer", tablet: "Tablet", mobile: "Phone", hover: "Mouse over", active: "Pressed", focus: "Keyboard focus" }[d],
            "aria-pressed": cssDevice === d ? "true" : "false",
            onclick: function () { cssDevice = d; drawPanel(); },
          });
        }));
        pane.appendChild(deviceRow);
        pane.appendChild(h("p", { class: "sub", text: "Changes below apply only to the screen you picked. Computer is the normal one — most people only change that. Empty a box to remove that setting." }));
        var cssValues = (element.styles && element.styles[cssDevice]) || {};
        var cssInputs = {};
        var spacingInputs = {};
        // Visibility toggles (eye per device)
        pane.appendChild(h("h4", { text: "Show or hide" }));
        var vis = element.visibility || { desktop: true, tablet: true, mobile: true };
        pane.appendChild(h("div", { class: "row" }, ["desktop", "tablet", "mobile"].map(function (d) {
          var btn = h("button", {
            class: "btn btn-small" + (vis[d] ? " btn-ghost" : ""), type: "button",
            "aria-pressed": vis[d] ? "false" : "true",
            title: (vis[d] ? "Hide" : "Show") + " on " + d,
            onclick: function () {
              op({ op: "visibility", index: selected, path: selectedPath, device: d, value: vis[d] ? "hide" : "show" },
                (vis[d] ? "Hidden" : "Shown") + " on " + d + " (draft).");
            },
          });
          btn.innerHTML = eyeSvg(vis[d]) + " " + ({ desktop: "Computer", tablet: "Tablet", mobile: "Phone" }[d]);
          return btn;
        })));
        pane.appendChild(h("p", { class: "sub", text: "Tap an eye to hide this part on that screen. Tap again to bring it back — nothing is deleted." }));
        // Display conditions + popup rules (SHOWWHEN/HIDEWHEN and,
        // for a popup, its triggers/frequency/device/referrer/
        // schedule). Plain rule text; the server validates it.
        var displayFold = h("details", { class: "builder-fold" });
        if (openGroups.display) displayFold.open = true;
        displayFold.addEventListener("toggle", function () { openGroups.display = displayFold.open; });
        displayFold.appendChild(h("summary", { class: "builder-fold-sum" }, [h("h4", { text: element.kind === "MODAL" ? "Popup rules & display conditions" : "Display conditions" })]));
        var displayBody = h("div", { class: "builder-fold-body" });
        displayFold.appendChild(displayBody);
        pane.appendChild(displayFold);
        displayBody.appendChild(h("p", { class: "sub", text: "Show or hide this part by page, category, author, signed-in state, date, device or referrer. Leave empty for always shown." }));
        var displayValues = (element.styles && element.styles.desktop) || {};
        var displayInputs = {};
        (data.displayFields || []).forEach(function (f) {
          if (f.popupOnly && element.kind !== "MODAL") return;
          var input = textInput(displayValues[f.prop] || "", { placeholder: f.placeholder || "" });
          displayInputs[f.prop] = input;
          displayBody.appendChild(field(f.label, input));
        });
        displayBody.appendChild(h("button", {
          class: "btn btn-small", type: "button", text: "Save display rules",
          onclick: function () {
            var props = {};
            Object.keys(displayInputs).forEach(function (k) { props[k] = displayInputs[k].value; });
            op({ op: "display-panel", index: selected, path: selectedPath, props: props }, "Display rules saved (draft).");
          },
        }));
        var groupHost = pane;
        (data.cssGroups || []).forEach(function (group) {
          var plainGroup = { spacing: "Space around it", typography: "Text look",
            colours: "Colours", background: "Background photo", size: "Size",
            flex: "Layout inside (advanced)", border: "Border & shadow",
            effects: "Effects (advanced)", motion: "Movement (advanced)",
            position: "Position (advanced)" }[group.id] || group.label;
          var fold = h("details", { class: "builder-fold" });
          if (openGroups[group.id]) fold.open = true;
          fold.addEventListener("toggle", function () { openGroups[group.id] = fold.open; });
          fold.appendChild(h("summary", { class: "builder-fold-sum" }, [h("h4", { text: plainGroup })]));
          groupHost = h("div", { class: "builder-fold-body" });
          fold.appendChild(groupHost);
          pane.appendChild(fold);
          group.fields.forEach(function (f) {
            if (f.kind === "spacing") {
              var parts = (cssValues[f.prop] || "").trim().split(/\s+/).filter(Boolean);
              var shorthand = parts.length === 0 ? ["", "", "", ""]
                : parts.length === 1 ? [parts[0], parts[0], parts[0], parts[0]]
                : parts.length === 2 ? [parts[0], parts[1], parts[0], parts[1]]
                : parts.length === 3 ? [parts[0], parts[1], parts[2], parts[1]] : parts;
              var sideNames = ["Top", "Right", "Bottom", "Left"];
              var unit = "px";
              var inputs = (f.sides || []).map(function (sideProp, si) {
                var raw = cssValues[sideProp] || shorthand[si] || "";
                var m = /^(.*?)(px|%|em|rem|vw)$/.exec(raw);
                if (m) unit = m[2];
                var inp = textInput(raw === "auto" ? "auto" : (m ? m[1] : raw), { placeholder: "0" });
                inp.setAttribute("aria-label", f.label + " " + sideNames[si]);
                return inp;
              });
              var unitSelect = h("select", { class: "input", "aria-label": f.label + " unit" },
                ["px", "%", "em", "rem", "vw"].map(function (u) { return h("option", { value: u, text: u }); }));
              unitSelect.value = unit;
              var linkBox = h("input", { type: "checkbox", "aria-label": "Link " + f.label + " sides" });
              inputs.forEach(function (inp) {
                inp.addEventListener("input", function () {
                  if (linkBox.checked) inputs.forEach(function (o) { if (o !== inp) o.value = inp.value; });
                });
              });
              spacingInputs[f.prop] = { field: f, inputs: inputs, unitSelect: unitSelect };
              groupHost.appendChild(field(f.label, h("div", {}, [
                h("div", { class: "spacing-grid" }, inputs.map(function (inp, si) {
                  return h("label", { class: "spacing-side" }, [sideNames[si], inp]);
                }).concat([h("label", { class: "spacing-side" }, ["Unit", unitSelect])])),
                h("label", { class: "spacing-link" }, [linkBox, " Link sides"]),
              ])));
              return;
            }
            var input;
            if (f.kind === "select") {
              input = h("select", { class: "input" }, (f.options || [""]).map(function (o) {
                return h("option", { value: o, text: o === "" ? "Default" : ((f.optionLabels || {})[o] || o) });
              }));
              input.value = cssValues[f.prop] || "";
            } else {
              input = textInput(cssValues[f.prop] || "", { placeholder: f.placeholder || "" });
              if (f.kind === "color") {
                var picker = h("input", { type: "color", "aria-label": f.label + " picker" });
                picker.value = /^#[0-9a-f]{6}$/i.test(cssValues[f.prop] || "") ? cssValues[f.prop] : "#000000";
                picker.addEventListener("input", function () { input.value = picker.value; });
                groupHost.appendChild(field(f.label, h("div", { class: "row" }, [picker, input])));
                cssInputs[f.prop] = input;
                return;
              }
              if (f.kind === "image") {
                var pickBtn = h("button", {
                  class: "btn btn-small btn-ghost", type: "button", text: "Choose from media…",
                  onclick: function () {
                    mediaPicker(function (m) { input.value = m.path; });
                  },
                });
                cssInputs[f.prop] = input;
                groupHost.appendChild(field(f.label, h("div", {}, [input, pickBtn])));
                return;
              }
              if (f.kind === "gradient") {
                var gradMatch = /^linear-gradient\(\s*(-?\d+)deg\s*,\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)$/i.exec(cssValues[f.prop] || "")
                  || /^radial-gradient\(\s*(?:circle\s*,\s*)?(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)$/i.exec(cssValues[f.prop] || "");
                var isRadial = /^radial-gradient/i.test(cssValues[f.prop] || "");
                var gradType = h("select", { class: "input", "aria-label": "Gradient type" }, [
                  h("option", { value: "linear", text: "Linear gradient" }),
                  h("option", { value: "radial", text: "Radial gradient" }),
                ]);
                gradType.value = isRadial ? "radial" : "linear";
                var gradAngle = textInput(gradMatch && !isRadial ? gradMatch[1] : "135", { type: "number", "aria-label": "Gradient angle in degrees" });
                var gradFrom = h("input", { type: "color", "aria-label": "Gradient start colour" });
                gradFrom.value = gradMatch ? (isRadial ? gradMatch[1] : gradMatch[2]) : "#0b3d66";
                var gradTo = h("input", { type: "color", "aria-label": "Gradient end colour" });
                gradTo.value = gradMatch ? (isRadial ? gradMatch[2] : gradMatch[3]) : "#7c3aed";
                var gradPreview = h("div", { "aria-hidden": "true" });
                gradPreview.style.cssText = "height:36px;border-radius:8px;border:1px solid rgba(0,0,0,.15);background:" + (cssValues[f.prop] || "#ffffff");
                var composeGrad = function () {
                  input.value = gradType.value === "radial"
                    ? "radial-gradient(circle, " + gradFrom.value.toUpperCase() + ", " + gradTo.value.toUpperCase() + ")"
                    : "linear-gradient(" + (parseInt(gradAngle.value, 10) || 0) + "deg, " + gradFrom.value.toUpperCase() + ", " + gradTo.value.toUpperCase() + ")";
                  gradPreview.style.background = input.value;
                };
                [gradType, gradAngle, gradFrom, gradTo].forEach(function (c) {
                  c.addEventListener("input", composeGrad);
                });
                var flatPicker = h("input", { type: "color", "aria-label": f.label + " colour picker" });
                flatPicker.value = /^#[0-9a-f]{6}$/i.test(cssValues[f.prop] || "") ? cssValues[f.prop] : "#000000";
                flatPicker.addEventListener("input", function () {
                  input.value = flatPicker.value;
                  gradPreview.style.background = flatPicker.value;
                });
                cssInputs[f.prop] = input;
                groupHost.appendChild(field(f.label, h("div", {}, [
                  gradPreview,
                  h("div", { class: "row" }, [flatPicker, input]),
                  h("div", { class: "row" }, [gradType, gradAngle, gradFrom, gradTo]),
                ]), "Pick a flat colour, or build a two-colour gradient. Save style applies it."));
                return;
              }
              if (f.kind === "font") {
                var fontPick = h("select", { class: "input", "aria-label": "Pick a font" },
                  [h("option", { value: "", text: "Pick a font\u2026" })].concat(
                    (data.fontOptions || []).map(function (o) {
                      var opt = h("option", { value: o.value, text: o.label });
                      opt.style.fontFamily = o.value;
                      return opt;
                    })));
                fontPick.value = cssValues[f.prop] || "";
                fontPick.addEventListener("change", function () {
                  if (fontPick.value) { input.value = fontPick.value; input.style.fontFamily = fontPick.value; }
                });
                input.style.fontFamily = cssValues[f.prop] || "";
                cssInputs[f.prop] = input;
                groupHost.appendChild(field(f.label, h("div", {}, [fontPick, input]),
                  "System fonts \u2014 no download. Or type a font stack."));
                return;
              }
              if (f.kind === "ratios") {
                var presets = ["1fr,1fr", "2fr,1fr", "1fr,2fr", "1fr,1fr,1fr", "2fr,1fr,1fr", "auto,auto"];
                var presetRow = h("div", { class: "row" }, presets.map(function (r) {
                  var btn = h("button", {
                    class: "btn btn-small" + ((cssValues[f.prop] || "") === r ? "" : " btn-ghost"),
                    type: "button", text: r, title: "Column ratios " + r,
                    onclick: function () { input.value = r; },
                  });
                  return btn;
                }));
                cssInputs[f.prop] = input;
                groupHost.appendChild(field(f.label, h("div", {}, [presetRow, input])));
                return;
              }
            }
            cssInputs[f.prop] = input;
            groupHost.appendChild(field(f.label, input));
          });
        });
        pane.appendChild(h("button", {
          class: "btn btn-small builder-save-style", type: "button",
          text: "Save style (" + ({ desktop: "computer", tablet: "tablet", mobile: "phone", hover: "mouse over", active: "pressed", focus: "keyboard focus" }[cssDevice]) + ")",
          onclick: function () {
            var props = {};
            Object.keys(cssInputs).forEach(function (k) { props[k] = cssInputs[k].value; });
            Object.keys(spacingInputs).forEach(function (k) {
              var s = spacingInputs[k];
              props[k] = "";
              (s.field.sides || []).forEach(function (sideProp, si) {
                var raw = s.inputs[si].value.trim();
                props[sideProp] = raw === "" || raw === "auto" || /(px|%|em|rem|vw)$/.test(raw)
                  ? raw : raw + s.unitSelect.value;
              });
            });
            op({ op: "css-panel", index: selected, path: selectedPath, device: cssDevice, props: props }, "Style saved as a draft.");
          },
        }));
        pane = advancedPane;
        pane.appendChild(h("p", { class: "sub", text: "For developers and fine-tuning. Everything here is optional — your page works without touching any of it." }));
        var elementCss = h("textarea", { class: "input", rows: "4", placeholder: "color: #123456; padding: 24px;" });
        elementCss.value = (element.elementCss && element.elementCss[cssDevice]) || "";
        pane.appendChild(field("Custom CSS (this element, " + cssDevice + ")", elementCss, "Declarations only — no selector needed. Stored with this element; verify still checks the page."));
        pane.appendChild(h("button", {
          class: "btn btn-small", type: "button", text: "Apply element CSS",
          onclick: function () {
            if (window.confirm("Risk warning: apply custom CSS to this element? Custom CSS can still hurt contrast or layout. Verify checks the page before publishing.")) {
              op({ op: "element-css", index: selected, path: selectedPath, device: cssDevice, value: elementCss.value }, "Element CSS saved as a draft.");
            }
          },
        }));
        var attrsBox = h("textarea", { class: "input", rows: "3", placeholder: "data-track=hero-cta" });
        attrsBox.value = Object.keys(element.attrs || {}).map(function (k) {
          return k + "=" + element.attrs[k];
        }).join("\n");
        pane.appendChild(field("Custom attributes", attrsBox,
          "One per line, name=value. Allowlisted data- hooks and aria- attributes only."));
        pane.appendChild(h("button", {
          class: "btn btn-small", type: "button", text: "Save attributes",
          onclick: function () {
            op({ op: "attrs", index: selected, path: selectedPath, value: attrsBox.value },
              "Custom attributes saved as a draft.");
          },
        }));
        var baseValues = (element.styles && element.styles.desktop) || {};
        var cls = textInput((baseValues.CLASS || "").split(/\s+/).filter(function (n) { return n && n.indexOf("studio-") !== 0; }).join(" "), { placeholder: "my-box featured" });
        var idf = textInput(baseValues.ID || "", { placeholder: "about-us" });
        pane.appendChild(field("Classes", cls, "Your own classes. Reuse: " + ((data.siteClasses || []).filter(function (n) { return n.indexOf("studio-") !== 0; }).join(", ") || "none yet")));
        pane.appendChild(field("ID", idf, "Unique on this page — link to it with #your-id."));
        pane.appendChild(h("button", {
          class: "btn btn-small", type: "button", text: "Save class & ID",
          onclick: function () {
            op({ op: "classes", index: selected, path: selectedPath, value: cls.value }, "Classes saved as a draft.").then(function () {
              op({ op: "id", index: selected, path: selectedPath, value: idf.value }, "ID saved as a draft.");
            });
          },
        }));
        var css = h("textarea", { class: "input", rows: "5", placeholder: ".my-box { color: #123456; padding: 24px; }" });
        css.value = data.customCss || "";
        pane.appendChild(field("Custom CSS (this page)", css, "Scoped to your classes, stored in the page source. !important and external imports are refused."));
        pane.appendChild(h("button", {
          class: "btn btn-small", type: "button", text: "Apply custom CSS",
          onclick: function () {
            if (window.confirm("Risk warning: apply custom CSS to this page? It is scoped to your classes, but can still hurt contrast or layout. Verify checks the page before publishing.")) {
              op({ op: "custom-css", index: selected, value: css.value }, "Custom CSS saved as a draft.");
            }
          },
        }));
        var layer = layerFor(selected, selectedPath);
        pane.appendChild(h("h4", { text: "Name, lock & copy style" }));
        pane.appendChild(h("p", { class: "sub", text:
          (layer && layer.name ? "Layer \"" + layer.name + "\"" : "Unnamed layer") +
          (layer && layer.locked ? " — locked: editing, deleting and moving it are refused until you unlock it." : "") +
          " Double-click text in the preview to edit it inline. Drag a navigator row onto a container to move it inside." }));
        var layerRow = h("div", { class: "row" }, [
          h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Rename layer",
            onclick: function () { renameLayer(selected, selectedPath, layer && layer.name); } }),
          h("button", { class: "btn btn-small btn-ghost", type: "button",
            text: layer && layer.locked ? "Unlock layer" : "Lock layer",
            onclick: function () { toggleLock(selected, selectedPath); } }),
          h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Copy style",
            onclick: function () {
              siteApi("/builder/op", { method: "POST", body: {
                file: data.page.file, op: "copy-style", index: selected, path: selectedPath,
              } }).then(function (r) {
                if (!r.ok) { say(false, r.error); return; }
                styleClipboard = r.style;
                say(true, "Style copied (" + Object.keys(r.style.props || {}).length +
                  " propert" + (Object.keys(r.style.props || {}).length === 1 ? "y" : "ies") +
                  ") — select another element and Paste style.");
              });
            } }),
          h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Paste style",
            onclick: function () {
              if (!styleClipboard) { say(false, "Nothing copied yet — Copy style first."); return; }
              op({ op: "paste-style", index: selected, path: selectedPath, style: styleClipboard },
                "Style pasted (draft).");
            } }),
        ]);
        pane.appendChild(layerRow);
      }

      function drawBlocks() {
        clear(blocksHolder);
        if (!data.blocks.length) {
          blocksHolder.appendChild(h("p", { class: "sub", text: "No blocks on this page yet — drag one from the left onto the page, or tap one to add it." }));
        }
        data.blocks.forEach(function (block, i) {
          var row = h("div", {
            class: "card builder-block" + (i === selected ? " builder-selected" : ""),
            draggable: "true",
          }, [
            h("div", { class: "spread" }, [
              h("div", {}, [
                h("strong", { text: layerName(i, "self", block.label) +
                  (layerLocked(i, "self") ? " (locked)" : "") }),
                h("div", { class: "sub", text: ({ SECTION: "Section", HEADER: "Header", FOOTER: "Footer", NAV: "Menu", MAIN: "Page" }[block.kind] || block.kind) + (block.inMain ? "" : " · outside main") }),
              h("div", { class: "navigator", "aria-label": "Layers inside this block" }, (block.navigator || []).map(function (n) {
                var rows = [];
                (function walk(node) {
                  var eyeDevice = cssDevice === "tablet" || cssDevice === "mobile" ? cssDevice : "desktop";
                  var visible = !node.visibility || node.visibility[eyeDevice] !== false;
                  var isSel = i === selected && selectedPath === node.path;
                  var nodeLayer = layerFor(i, node.path);
                  var pick = h("button", {
                    class: "nav-pick" + (isSel ? " nav-selected" : ""), type: "button",
                    "aria-pressed": isSel ? "true" : "false",
                    title: "Select this " + node.kind + " element to style it. Drag onto a container to move it inside.",
                    onclick: function (e) { e.stopPropagation(); selected = i; selectedPath = node.path; drawBlocks(); },
                  }, [h("span", { text: "\u00a0\u00a0".repeat(node.depth - 1) +
                    (nodeLayer && nodeLayer.name ? nodeLayer.name + " (" + node.kind + ")" : node.kind) +
                    (node.label ? " — " + node.label : "") +
                    (nodeLayer && nodeLayer.locked ? " (locked)" : "") })]);
                  var renameBtn = h("button", {
                    class: "nav-eye", type: "button", text: "Rename",
                    title: "Rename this layer",
                    onclick: function (e) {
                      e.stopPropagation();
                      renameLayer(i, node.path, nodeLayer && nodeLayer.name);
                    },
                  });
                  var lockBtn = h("button", {
                    class: "nav-eye", type: "button",
                    "aria-pressed": nodeLayer && nodeLayer.locked ? "true" : "false",
                    title: nodeLayer && nodeLayer.locked
                      ? "Unlock this layer"
                      : "Lock this layer — editing, deleting and moving it are refused",
                    onclick: function (e) { e.stopPropagation(); toggleLock(i, node.path); },
                  });
                  lockBtn.innerHTML = lockSvg(!!(nodeLayer && nodeLayer.locked));
                  var eye = h("button", {
                    class: "nav-eye" + (visible ? "" : " nav-hidden"), type: "button",
                    "aria-pressed": visible ? "false" : "true",
                    title: (visible ? "Hide" : "Show") + " this element on " + eyeDevice,
                    onclick: function (e) {
                      e.stopPropagation();
                      selected = i; selectedPath = node.path;
                      op({ op: "visibility", index: i, path: node.path, device: eyeDevice, value: visible ? "hide" : "show" },
                        (visible ? "Hidden" : "Shown") + " on " + eyeDevice + " (draft).");
                    },
                  });
                  eye.innerHTML = eyeSvg(visible);
                  var delBtn = h("button", {
                    class: "nav-eye", type: "button", text: "Delete",
                    title: "Delete just this " + node.kind + " element — the rest of the block stays",
                    onclick: function (e) {
                      e.stopPropagation();
                      selected = i; selectedPath = "self";
                      op({ op: "remove-element", index: i, path: node.path },
                        "Element deleted (draft) — the rest of the block stays. Undo brings it back.");
                    },
                  });
                  var plusBtn = h("button", {
                    class: "nav-eye nav-plus", type: "button",
                    "aria-expanded": addInside && addInside.section === i && (addInside.leaf || addInside.path) === node.path ? "true" : "false",
                    "aria-label": node.canHold ? "Add inside this element" : "Add after this element",
                    title: node.canHold ? "Add a block inside this element" : "Add a block after this element",
                    onclick: function (e) {
                      e.stopPropagation();
                      if (node.canHold) { toggleAddInside(i, node.path, null); return; }
                      var parts = node.path.split(".");
                      var after = Number(parts.pop()) + 1;
                      toggleAddInside(i, parts.length ? parts.join(".") : "self", after, node.path);
                    },
                  });
                  plusBtn.innerHTML = plusSvg();
                  var navRow = h("div", { class: "nav-row", draggable: "true" }, [pick, renameBtn, lockBtn, plusBtn, delBtn, eye]);
                  navRow.addEventListener("dragstart", function (e) {
                    e.stopPropagation();
                    e.dataTransfer.setData("text/plain",
                      JSON.stringify({ section: i, path: node.path }));
                  });
                  navRow.addEventListener("dragover", function (e) { e.preventDefault(); });
                  navRow.addEventListener("drop", function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    var payload = e.dataTransfer.getData("text/plain");
                    if (payload.indexOf("kelik-block:") === 0) {
                      op({ op: "add-into", blockId: payload.slice(12), index: i, toSection: i, toPath: node.path },
                        "Block added inside the container (draft).");
                      return;
                    }
                    dropInto(payload, i, node.path);
                  });
                  rows.push(navRow);
                  if (addInside && addInside.section === i && addInside.path === node.path) {
                    var menu = addInsideMenu(i, node.path, addInside.after);
                    if (menu) rows.push(menu);
                  }
                  (node.children || []).forEach(walk);
                })(n);
                return h("div", {}, rows);
              })),
              ]),
              h("div", { class: "row" }, [
                h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Move up", "aria-label": "Move block up",
                  onclick: function (e) { e.stopPropagation(); if (i > 0) op({ op: "move", index: i, to: i - 1 }); } }),
                h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Move down", "aria-label": "Move block down",
                  onclick: function (e) { e.stopPropagation(); if (i < data.blocks.length - 1) op({ op: "move", index: i, to: i + 1 }); } }),
                h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Duplicate",
                  onclick: function (e) { e.stopPropagation(); op({ op: "duplicate", index: i }); } }),
                h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Copy",
                  onclick: function (e) { e.stopPropagation(); siteApi("/builder/op", { method: "POST", body: { file: data.page.file, op: "copy", index: i } }).then(function (r) { clipboard = r.fragment || ""; say(true, "Block copied — Paste puts it after any block, on any page."); }); } }),
                h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Paste",
                  onclick: function (e) { e.stopPropagation(); if (!clipboard) { say(false, "Nothing copied yet — Copy a block first."); return; } op({ op: "paste", index: i, value: clipboard }, "Block pasted as a draft."); } }),
                h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Rename layer",
                  onclick: function (e) {
                    e.stopPropagation();
                    var layer = layerFor(i, "self");
                    renameLayer(i, "self", layer && layer.name);
                  } }),
                h("button", { class: "btn btn-small btn-ghost", type: "button",
                  text: layerLocked(i, "self") ? "Unlock" : "Lock",
                  onclick: function (e) { e.stopPropagation(); toggleLock(i, "self"); } }),
                h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Delete",
                  onclick: function (e) {
                    e.stopPropagation();
                    if (window.confirm("Risk warning: delete this block from the draft page? Its text and styling are removed; Undo can bring it back before you leave the Builder.")) op({ op: "remove", index: i });
                  } }),
              ]),
            ]),
          ]);
          row.addEventListener("click", function () { selected = i; selectedPath = "self"; drawBlocks(); });
          row.addEventListener("dragstart", function (e) {
            e.dataTransfer.setData("text/plain", String(i));
          });
          row.addEventListener("dragover", function (e) { e.preventDefault(); });
          row.addEventListener("drop", function (e) {
            e.preventDefault();
            var payload = e.dataTransfer.getData("text/plain");
            if (payload.indexOf("kelik-block:") === 0) {
              op({ op: "add-into", blockId: payload.slice(12), index: i, toSection: i, toPath: "self" },
                "Block added inside this section (draft).");
              return;
            }
            if (payload.charAt(0) === "{") { dropInto(payload, i, "self"); return; }
            var from = Number(payload);
            if (!isNaN(from) && from !== i) op({ op: "move", index: from, to: i });
          });
          // Obvious drag handle + collapsed extras: beginners see
          // label, Move up/down and More — nothing else shouts.
          var spread = row.querySelector(".spread");
          var handle = h("span", { class: "builder-drag", title: "Drag to move this block", "aria-hidden": "true" });
          handle.innerHTML = '<svg viewBox="0 0 10 18" width="10" height="18" fill="currentColor"><circle cx="2.5" cy="2.5" r="1.6"/><circle cx="7.5" cy="2.5" r="1.6"/><circle cx="2.5" cy="9" r="1.6"/><circle cx="7.5" cy="9" r="1.6"/><circle cx="2.5" cy="15.5" r="1.6"/><circle cx="7.5" cy="15.5" r="1.6"/></svg>';
          if (spread) spread.insertBefore(handle, spread.firstChild);
          var navEl = row.querySelector(".navigator");
          if (navEl && navEl.children.length) {
            var parts = h("details", { class: "builder-parts" });
            if (i === selected) parts.open = true;
            parts.appendChild(h("summary", { text: "Parts inside this block" }));
            navEl.parentNode.insertBefore(parts, navEl);
            parts.appendChild(navEl);
            parts.addEventListener("click", function (e) { e.stopPropagation(); });
          }
          var actions = spread ? spread.querySelector(":scope > .row") : null;
          if (actions && actions.children.length > 2) {
            var more = h("details", { class: "builder-more" });
            if (openMore[i]) more.open = true;
            more.addEventListener("toggle", function () { openMore[i] = more.open; });
            more.appendChild(h("summary", { text: "More" }));
            var moreBody = h("div", { class: "row builder-more-body" });
            while (actions.children.length > 2) moreBody.appendChild(actions.children[2]);
            more.appendChild(moreBody);
            actions.appendChild(more);
            more.addEventListener("click", function (e) { e.stopPropagation(); });
          }
          row.addEventListener("dragstart", function () { row.classList.add("builder-dragging"); });
          row.addEventListener("dragend", function () { row.classList.remove("builder-dragging"); });
          var plusBar = h("button", {
            class: "add-inside-bar", type: "button",
            "aria-expanded": addInside && addInside.section === i && addInside.path === "self" ? "true" : "false",
            title: "Add a block inside this section \u2014 Container, heading, text, anything",
            onclick: function (e) { e.stopPropagation(); toggleAddInside(i, "self", null); },
          });
          plusBar.innerHTML = plusSvg() + "<span>Add inside this section</span>";
          row.appendChild(plusBar);
          var sectionMenu = addInsideMenu(i, "self", null);
          if (sectionMenu) row.appendChild(sectionMenu);
          blocksHolder.appendChild(row);
        });
        drawSectionBar();
        drawStartCard();
        drawPanel();
        drawTools();
        refreshToolbar();
      }

      var paletteSearch = textInput("", { type: "search", placeholder: "Search blocks — e.g. photo, price, form", "aria-label": "Search blocks" });
      var paletteList = h("div", { class: "builder-palette-list" });
      var MOST_USED = ["section", "container", "heading", "text", "image", "button", "columns"];
      var PLAIN_NAME = { "query-posts": "Latest posts (auto)", "custom-code": "Custom code (advanced)",
        "template-part": "Shared part (advanced)", "extension-component": "Extension part (advanced)" };
      var PLAIN_DESC = { "custom-code": "For developers: your own code, sandboxed.",
        "query-posts": "Shows your newest posts automatically.",
        "container": "An empty container — drag blocks inside it.",
        "section": "An empty section — drag blocks inside it.",
        "form": "Enquiry form visitors can send you.",
        "spacer": "Empty breathing room between blocks." };
      function paletteTile(b) {
        var tile = h("button", {
          class: "builder-tile", type: "button", draggable: "true",
          title: "Drag onto the page where you want it, or tap to add a " + (PLAIN_NAME[b.id] || b.name) + " block" + (selected >= 0 ? " after the selected block" : " at the end of the page"),
          onclick: function () {
            addPaletteBlock(b, selected >= 0 ? selected + 1 : data.blocks.length);
          },
        }, [
          h("span", { class: "builder-tile-plus", text: "+", "aria-hidden": "true" }),
          h("span", { class: "builder-tile-text" }, [
            h("strong", { text: PLAIN_NAME[b.id] || b.name }),
            h("span", { class: "sub", text: PLAIN_DESC[b.id] || b.description }),
          ]),
        ]);
        tile.addEventListener("dragstart", function (e) {
          draggingPalette = b;
          dropAt = null;
          tile.classList.add("builder-dragging");
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = "copy";
            e.dataTransfer.setData("text/plain", "kelik-block:" + b.id);
          }
          dropShield.style.display = "";
          canvasWrap.classList.add("builder-drop-active");
        });
        tile.addEventListener("dragend", function () {
          tile.classList.remove("builder-dragging");
          endPaletteDrag();
        });
        return tile;
      }
      function drawPalette() {
        clear(paletteList);
        var q = paletteSearch.value.trim().toLowerCase();
        var match = function (b) {
          return !q || ((PLAIN_NAME[b.id] || b.name) + " " + (PLAIN_DESC[b.id] || b.description) + " " + b.category)
            .toLowerCase().indexOf(q) !== -1;
        };
        var groups = [];
        if (!q) {
          groups.push(["Most used", data.palette.filter(function (b) { return MOST_USED.indexOf(b.id) !== -1; })]);
        }
        [["Layout", "Layout — sections & containers"], ["Content", "Words & content"], ["Media", "Photos & media"],
         ["Commerce", "Selling"], ["Engagement", "Contact & extras"]].forEach(function (pair) {
          groups.push([pair[1], data.palette.filter(function (b) {
            return b.category === pair[0] && (q || MOST_USED.indexOf(b.id) === -1);
          })]);
        });
        var shown = 0;
        groups.forEach(function (g) {
          var items = g[1].filter(match);
          if (!items.length) return;
          shown += items.length;
          paletteList.appendChild(h("h4", { class: "builder-palette-head", text: g[0] }));
          items.forEach(function (b) { paletteList.appendChild(paletteTile(b)); });
        });
        if (!shown) paletteList.appendChild(h("p", { class: "sub", text: "No block matches \"" + paletteSearch.value + "\". Try \"photo\", \"price\" or \"form\"." }));
      }
      paletteSearch.addEventListener("input", drawPalette);
      drawPalette();

      var undoBtn = h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Undo",
        title: "Undo the last change",
        onclick: function () {
          var prev = undoStack.pop();
          if (prev === undefined) { say(false, "Nothing to undo."); return; }
          siteApi("/builder/op", { method: "POST", body: { file: data.page.file, op: "restore", source: prev } })
            .then(function (r) {
              if (!r.ok) { say(false, r.error); return; }
              redoStack.push(r.source);
              data.blocks = r.blocks; selected = -1; selectedPath = "self";
              say(true, "Undone. Saved as a draft.");
              drawBlocks(); refreshPreview();
            });
        } });
      var redoBtn = h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Redo",
        title: "Redo the change you just undid",
        onclick: function () {
          var next = redoStack.pop();
          if (next === undefined) { say(false, "Nothing to redo."); return; }
          siteApi("/builder/op", { method: "POST", body: { file: data.page.file, op: "restore", source: next } })
            .then(function (r) {
              if (!r.ok) { say(false, r.error); return; }
              undoStack.push(r.source);
              data.blocks = r.blocks; selected = -1; selectedPath = "self";
              say(true, "Redone. Saved as a draft.");
              drawBlocks(); refreshPreview();
            });
        } });
      var desktopBtn = h("button", { class: "btn btn-small", type: "button", text: "Computer",
        "aria-pressed": "true", title: "1280px wide page, scaled to fit the canvas",
        onclick: function () { device = "desktop"; canvasZoom = "fit"; refreshPreview(); refreshToolbar(); } });
      var tabletBtn = h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Tablet",
        "aria-pressed": "false", title: "768px wide page, scaled to fit the canvas",
        onclick: function () { device = "tablet"; canvasZoom = "fit"; refreshPreview(); refreshToolbar(); } });
      var phoneBtn = h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Phone",
        "aria-pressed": "false", title: "390px wide page, scaled to fit the canvas",
        onclick: function () { device = "phone"; canvasZoom = "fit"; refreshPreview(); refreshToolbar(); } });
      var zoomOutBtn = h("button", { class: "btn btn-small btn-ghost", type: "button", text: "\u2212",
        "aria-label": "Zoom out", title: "Zoom out",
        onclick: function () { stepCanvasZoom(-1); } });
      var zoomLabelBtn = h("button", { class: "btn btn-small btn-ghost builder-zoom-label", type: "button",
        text: "Fit", "aria-label": "Canvas zoom — click to fit the whole page width, or 100%",
        onclick: function () { canvasZoom = canvasZoom === "fit" ? 1 : "fit"; layoutCanvas(); } });
      var zoomInBtn = h("button", { class: "btn btn-small btn-ghost", type: "button", text: "+",
        "aria-label": "Zoom in", title: "Zoom in",
        onclick: function () { stepCanvasZoom(1); } });
      var zoom100Btn = h("button", { class: "btn btn-small btn-ghost", type: "button", text: "100%",
        "aria-label": "Zoom to 100% (true size, canvas scrolls)", title: "True size — the canvas scrolls sideways",
        onclick: function () { canvasZoom = 1; layoutCanvas(); } });
      var statusEl = h("span", { class: "builder-status", text: "Changes save as a draft automatically" });
      toolbarRefs = { undo: undoBtn, redo: redoBtn, desktop: desktopBtn, tablet: tabletBtn, phone: phoneBtn, status: statusEl, zoomLabel: zoomLabelBtn };

      holder.appendChild(h("div", { class: "card builder-toolbar" }, [
        h("button", { class: "btn btn-small btn-ghost", type: "button", text: "← Dashboard", onclick: function () { state.view = "dashboard"; renderShell(); } }),
        h("label", { class: "builder-page-pick" }, [h("span", { text: "Page:" }), pageSelect]),
        h("div", { class: "builder-toolbar-group", role: "group", "aria-label": "Preview size" }, [desktopBtn, tabletBtn, phoneBtn]),
        h("div", { class: "builder-toolbar-group", role: "group", "aria-label": "Canvas zoom" }, [zoomOutBtn, zoomLabelBtn, zoomInBtn, zoom100Btn]),
        h("div", { class: "builder-toolbar-group", role: "group", "aria-label": "Undo and redo" }, [undoBtn, redoBtn]),
        statusEl,
        h("button", { class: "btn builder-publish", type: "button", text: "Publish",
          title: "Check everything and make your drafts live",
          onclick: function () { state.view = "publish"; renderShell(); } }),
      ]));
      holder.appendChild(h("div", { class: "builder-layout" }, [
        h("aside", { class: "card builder-add", "aria-label": "Add a block" }, [
          h("h2", { text: "Add a block" }),
          h("p", { class: "sub", text: "Drag one onto the page where you want it, tap it to add it after the block you selected, or use the plus button under a section (or on any element) to add a block inside it \u2014 Container included." }),
          paletteSearch,
          paletteList,
        ]),
        h("section", { class: "card builder-canvas", "aria-label": "Your page" }, [
          h("div", { class: "builder-canvas-hint" }, [
            h("strong", { text: "Your page" }),
            h("span", { text: "Click anything to select it \u00b7 Double-click words to type right there \u00b7 Drag blocks in from the left" }),
          ]),
          sectionBar,
          startHolder,
          canvasWrap,
        ]),
        h("aside", { class: "card builder-settings", "aria-label": "Settings for the selected block" }, [
          h("h2", { text: "Settings" }),
          panelHolder,
        ]),
        h("section", { class: "builder-blocks", "aria-label": "Blocks on this page, in order" }, [
          h("h2", { text: "Page order" }),
          h("p", { class: "sub", text: "Top to bottom, as visitors see it. Drag a block by its dotted handle to move it, or use Move up / Move down." }),
          blocksHolder,
        ]),
      ]));
      holder.appendChild(h("div", { class: "card builder-tools-card" }, [
        h("h3", { text: "More tools" }),
        h("p", { class: "sub", text: "History, fonts and advanced bits — tucked away until you need them." }),
        toolsHolder,
      ]));
      drawBlocks();
      refreshPreview();
    }

    load(state.builderFile || "");
  }

  boot();
})();
