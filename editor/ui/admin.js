/* Kelik Studio — unified shell UI (spec 3.11).
   Sections: My Sites, Create Website (brief wizard), Edit
   (click-to-edit), Admin (lists/colours/settings), Publish &
   History, Settings. First-run onboarding wizard included.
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
    (children || []).forEach(function (c) {
      if (c === null || c === undefined) return;
      el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return el;
  }
  function field(label, input, hint) {
    return h("div", { class: "field" }, [
      h("label", { text: label }),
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

  function renderSetup() {
    var username = textInput("", { autocomplete: "username" });
    var password = textInput("", { type: "password", autocomplete: "new-password" });
    var err = h("div", {});
    var btn = h("button", { class: "btn", type: "button", text: "Continue" });
    btn.addEventListener("click", function () {
      clear(err);
      btn.disabled = true;
      api("/api/auth/setup", { method: "POST", body: { username: username.value, password: password.value } }).then(function (data) {
        btn.disabled = false;
        if (!data.ok) { err.appendChild(alertBox("bad", data.error)); return; }
        renderSetupMfa(data);
      });
    });
    authShell("Welcome to Kelik Studio", "First, create your admin login. This protects every website you manage here.", [
      err,
      field("Username", username, "At least 3 characters."),
      field("Password", password, "At least 10 characters. A short sentence you can remember works well. Passwords found in data breaches are refused."),
      btn,
      h("p", { class: "help-line", text: "Next step: two-factor authentication (MFA) — a code from an authenticator app, so a stolen password alone is never enough." }),
    ]);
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
        enterApp(true);
      });
    });
    authShell("Set up two-factor authentication", "Scan or type this key into an authenticator app (Google Authenticator, Microsoft Authenticator, Authy…), then enter the 6-digit code it shows.", [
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
  var NAV = [
    { id: "sites", label: "My Sites", icon: "▦" },
    { id: "create", label: "Create Website", icon: "+" },
    { id: "edit", label: "Edit", icon: "✎" },
    { id: "themes", label: "Themes", icon: "◑" },
    { id: "posts", label: "Posts", icon: "✒" },
    { id: "media", label: "Media", icon: "▣" },
    { id: "extensions", label: "Extensions", icon: "⬡" },
    { id: "menus", label: "Menus", icon: "≣" },
    { id: "admin", label: "Admin", icon: "⚙" },
    { id: "publish", label: "Publish", icon: "▲" },
    { id: "settings", label: "Settings", icon: "☰" },
  ];

  function enterApp(freshSetup) {
    return api("/api/sites").then(function (data) {
      state.sites = data.sites || [];
      if (state.config.mode === "site") {
        state.siteId = state.config.siteId;
        state.view = "edit";
      } else if (state.sites.length > 0) {
        state.siteId = state.sites[0].id;
        state.view = "sites";
      }
      return api("/api/checklist").then(function (c) {
        state.checklist = c.checklist || [];
        var onboardingDone = false;
        try { onboardingDone = localStorage.getItem("kelik-onboarding-done") === "1"; } catch (e) { /* private mode */ }
        if (state.config.mode === "studio" && (freshSetup || (state.sites.length === 0 && !onboardingDone))) {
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
    var sidebar = h("aside", { class: "sidebar" }, [
      h("div", { class: "brand" }, [
        h("div", {}, [h("strong", { text: "Kelik Studio" }), h("span", { text: state.config.mode === "site" ? (state.config.siteName || "site admin") : "your websites, one home" })]),
      ]),
    ].concat(navItems.map(function (n) {
      return h("button", {
        class: "nav-btn" + (state.view === n.id ? " active" : ""),
        type: "button",
        onclick: function () { state.view = n.id; renderShell(); },
      }, [n.icon + "  " + n.label]);
    })).concat([
      h("div", { class: "spacer" }),
      h("div", { class: "user-line", text: "Logged in as " + (state.username || "") }),
      h("button", {
        class: "nav-btn", type: "button", text: "Log out",
        onclick: function () {
          api("/api/auth/logout", { method: "POST", body: {} }).then(function () { location.reload(); });
        },
      }),
    ]));

    var main = h("main", { class: "main", id: "main" });
    var tabs = h("nav", { class: "bottom-tabs" }, navItems.map(function (n) {
      return h("button", {
        class: state.view === n.id ? "active" : "",
        type: "button",
        onclick: function () { state.view = n.id; renderShell(); },
      }, [h("span", { class: "tab-ico", text: n.icon }), n.label.replace(" Website", "")]);
    }));
    app.appendChild(h("div", { class: "shell" }, [sidebar, main]));
    app.appendChild(tabs);
    renderView(main);
  }

  function renderView(main) {
    clear(main);
    if (state.view === "sites") return renderSites(main);
    if (state.view === "create") return renderCreate(main);
    if (state.view === "edit") return renderEdit(main);
    if (state.view === "themes") return renderThemes(main);
    if (state.view === "posts") return renderPosts(main);
    if (state.view === "media") return renderMedia(main);
    if (state.view === "extensions") return renderExtensions(main);
    if (state.view === "menus") return renderMenus(main);
    if (state.view === "admin") return renderAdmin(main);
    if (state.view === "publish") return renderPublish(main);
    if (state.view === "settings") return renderSettings(main);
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
      main.appendChild(h("div", { class: "card" }, [
        h("h2", { text: "No websites yet" }),
        h("p", { class: "sub", text: "Create your first website — Kelik asks a few questions and builds it for you." }),
        h("button", { class: "btn", type: "button", text: "Create my first website", onclick: function () { state.view = "create"; renderShell(); } }),
      ]));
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
          h("button", { class: "btn btn-small", type: "button", text: "Edit", onclick: function () { state.siteId = site.id; state.view = "edit"; renderShell(); } }),
          h("button", { class: "btn btn-small btn-ghost", type: "button", text: "Publish", onclick: function () { state.siteId = site.id; state.view = "publish"; renderShell(); } }),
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

  function renderCreate(main) {
    main.appendChild(h("h1", { text: "Create a website" }));
    main.appendChild(h("p", { class: "sub", text: "Answer a few questions about the business. Kelik builds the website — you can change everything afterwards." }));
    var holder = h("div", {});
    main.appendChild(holder);
    renderBriefWizard(holder, function (result) {
      state.siteId = result.id;
      refreshSites().then(function () {
        state.view = "edit";
        renderShell();
      });
    });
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
        body.appendChild(field("Business name", name));
        body.appendChild(field("Tagline", tagline));
        body.appendChild(field("About the business", desc));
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
        var phone = textInput(brief.contact.phone, { placeholder: "07729 820644" });
        phone.addEventListener("input", function () { brief.contact.phone = phone.value; });
        var email = textInput(brief.contact.email, { placeholder: "hello@example.co.uk" });
        email.addEventListener("input", function () { brief.contact.email = email.value; });
        var city = textInput(brief.location.city, { placeholder: "Town or city" });
        city.addEventListener("input", function () { brief.location.city = city.value; });
        var areas = textInput(brief.location.areas.join(", "), { placeholder: "Areas covered, separated by commas" });
        areas.addEventListener("input", function () { brief.location.areas = areas.value.split(",").map(function (s) { return s.trim(); }).filter(Boolean); });
        var hours = textInput(brief.hoursText, { placeholder: "e.g. Monday to Saturday, 8am to 8pm" });
        hours.addEventListener("input", function () { brief.hoursText = hours.value; });
        body.appendChild(field("Phone", phone));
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
        body.appendChild(h("h2", { text: "Ready to build" }));
        body.appendChild(h("p", { class: "sub", text: (brief.name || "Your business") + " · " + brief.services.filter(function (s) { return s.name; }).length + " service(s) · " + brief.photos.length + " photo(s)" }));
        body.appendChild(h("p", { class: "sub", text: "Kelik will build the pages, check them, and list anything still missing (like prices) as to-dos you can fix in the editor." }));
      }

      var nav = h("div", { class: "spread" }, [
        step > 0 ? h("button", { class: "btn btn-ghost", type: "button", text: "Back", onclick: function () { step -= 1; draw(); } }) : h("span", {}),
        step < steps.length - 1
          ? h("button", { class: "btn", type: "button", text: "Next", onclick: function () {
              if (step === 1 && !brief.name.trim()) { err.appendChild(alertBox("bad", "Please give the business a name.")); return; }
              step += 1; draw();
            } })
          : h("button", { class: "btn", type: "button", text: "Build my website", onclick: function () {
              err.appendChild(alertBox("info", "Building your website…"));
              var clean = JSON.parse(JSON.stringify(brief));
              clean.services = clean.services.filter(function (s) { return s.name.trim(); });
              api("/api/sites/create", { method: "POST", body: { brief: clean } }).then(function (data) {
                if (!data.ok) { clear(err); err.appendChild(alertBox("bad", data.error)); return; }
                onCreated(data);
              });
            } }),
      ]);
      card.appendChild(nav);
      card.appendChild(h("p", { class: "help-line", text: "Stuck? Every answer can be changed later in Edit and Admin — nothing here is final." }));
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
          h("li", {}, [h("span", { class: "tick tick-done", text: "1" }), h("span", { text: "Answer questions about the business" })]),
          h("li", {}, [h("span", { class: "tick tick-done", text: "2" }), h("span", { text: "Kelik builds and checks the site" })]),
          h("li", {}, [h("span", { class: "tick tick-done", text: "3" }), h("span", { text: "Click anything to edit it, then publish" })]),
        ]));
        body.appendChild(h("p", { class: "help-line", text: "Your admin login is already protected with MFA. Each website also gets its own admin panel for its owner." }));
      } else if (step === 1) {
        body.appendChild(h("h1", { text: "Create your first website" }));
        var holder = h("div", {});
        body.appendChild(holder);
        renderBriefWizard(holder, function (result) {
          state.siteId = result.id;
          refreshSites().then(function () { step = 2; saveStep(); draw(); });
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
      state.history = data.history || [];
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
        var opt = h("option", { value: p.path, text: p.label + " (" + p.path + ")" });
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
            if (!window.confirm("Remove this row?")) return;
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
      publishBtn.addEventListener("click", doPublish);
      status.appendChild(publishBtn);
      status.appendChild(progress);
      if (state.flash) {
        progress.appendChild(alertBox("ok", state.flash));
        state.flash = null;
      }
      holder.appendChild(status);

      var historyCard = h("div", { class: "card" }, [h("h3", { text: "History" })]);
      if (state.history.length === 0) {
        historyCard.appendChild(h("p", { class: "sub", text: "Nothing published yet. Your first publish will appear here." }));
      } else {
        var tbl = h("table", { class: "plain" }, [h("tr", {}, [h("th", { text: "When" }), h("th", { text: "What" }), h("th", { text: "Size" }), h("th", { text: "Checks" }), h("th", { text: "" })])]);
        state.history.forEach(function (entry, idx) {
          tbl.appendChild(h("tr", {}, [
            h("td", { text: new Date(entry.at).toLocaleString() }),
            h("td", { text: entry.summary + (entry.rollbackOf ? " (went back)" : "") + " — " + entry.by }),
            h("td", { text: Math.round(entry.totalBytes / 1024) + " KB" }),
            h("td", { text: entry.claimsPassed + "/" + entry.claimsTotal }),
            h("td", {}, idx === 0 ? h("span", { class: "badge badge-live", text: "Live" }) : h("button", {
              class: "btn btn-small btn-ghost", type: "button", text: "Go back to this",
              onclick: function () {
                if (!window.confirm("Go back to the version from " + new Date(entry.at).toLocaleString() + "?")) return;
                function rollback() {
                  siteApi("/rollback", { method: "POST", body: { id: entry.id } }).then(function (r) {
                    if (r.code === "KE-STEPUP") { stepUpModal(rollback); return; }
                    if (!r.ok) { window.alert(r.error || "Rollback failed."); return; }
                    loadModel().then(function () { renderShell(); });
                  });
                }
                rollback();
              },
            })),
          ]));
        });
        historyCard.appendChild(tbl);
      }
      holder.appendChild(historyCard);

      var auditCard = h("div", { class: "card" }, [h("h3", { text: "Activity log" })]);
      holder.appendChild(auditCard);
      siteApi("/audit").then(function (r) {
        var tbl = h("table", { class: "plain" }, [h("tr", {}, [h("th", { text: "When" }), h("th", { text: "Who" }), h("th", { text: "What" })])]);
        (r.audit || []).slice(0, 30).forEach(function (e) {
          tbl.appendChild(h("tr", { class: e.action.indexOf("[ALERT]") !== -1 ? "audit-alert" : "" }, [
            h("td", { text: new Date(e.at).toLocaleString() }),
            h("td", { text: e.who }),
            h("td", { text: e.action.replace(" [ALERT]", "") + " — " + e.detail }),
          ]));
        });
        auditCard.appendChild(tbl);
      });

      holder.appendChild(h("div", { class: "card" }, [
        h("h3", { text: "Putting this site on the internet" }),
        h("p", { class: "sub", text: "On your computer, Publish writes the finished site into the project's dist folder. For a live site with its own admin panel, connect the GitHub backend once (about 10 minutes): create a GitHub repo for the site, deploy the small API from editor/api/ with your GitHub token and admin credentials in its environment, and set adminBackend in kelik.json. Then the owner edits at yoursite.com/admin/ and Publish commits through the same proof check. Full steps: docs/EDITOR.md." }),
      ]));
    });
  }

  /* ---------- Settings ---------- */
  function renderSettings(main) {
    main.appendChild(h("h1", { text: "Settings" }));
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

  /* ---------- Themes ---------- */
  function renderThemes(main) {
    if (!state.siteId) return needSite(main);
    main.appendChild(h("h1", { text: "Themes" }));
    main.appendChild(h("p", { class: "sub", text: "One click restyles your whole website. Every theme is checked for readable colours on your content — anything too faint is adjusted automatically and explained. Applying a theme is a draft until you publish, and you can go back any time from Publish & History." }));
    var holder = h("div", {}, [alertBox("info", "Loading themes…")]);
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
          h("button", {
            class: "btn", type: "button", text: isCurrent ? "Re-apply theme" : "Apply theme",
            onclick: function () {
              clear(msg);
              msg.appendChild(alertBox("info", "Applying " + preset.name + " and running the safety check…"));
              siteApi("/themes/apply", { method: "POST", body: { presetId: preset.id } }).then(function (r) {
                clear(msg);
                if (!r.ok) { msg.appendChild(alertBox("bad", r.error)); return; }
                state.flash = "Theme applied as a draft. Preview it in Edit, then publish when you are happy.";
                state.flashNotes = r.notes || [];
                renderShell();
              });
            },
          }),
        ]);
        grid.appendChild(card);
      });
      holder.appendChild(grid);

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
          clear(msg);
          msg.appendChild(alertBox("info", "Applying your colours and running the safety check…"));
          siteApi("/themes/apply", {
            method: "POST",
            body: {
              presetId: base.id,
              custom: { brand: inputs.brand.value, accent: inputs.accent.value, paper: inputs.paper.value, ink: inputs.ink.value },
            },
          }).then(function (r) {
            clear(msg);
            if (!r.ok) { msg.appendChild(alertBox("bad", r.error)); return; }
            state.flash = "Custom colours applied as a draft. Preview in Edit, then publish.";
            state.flashNotes = r.notes || [];
            renderShell();
          });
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
          h("p", { class: "sub", text: "Your blog gets its own page (blog.html), a page per post, and an RSS feed readers can subscribe to." }),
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

      var editorHolder = h("div", {});
      var listHolder = h("div", {});
      var search = textInput("", { placeholder: "Search posts…" });
      var filter = h("select", { class: "input" }, [
        h("option", { value: "all", text: "All posts" }),
        h("option", { value: "live", text: "Live" }),
        h("option", { value: "scheduled", text: "Scheduled" }),
        h("option", { value: "draft", text: "Drafts" }),
      ]);

      function statusBadge(post) {
        var labels = { live: "Live", scheduled: "Scheduled", draft: "Draft" };
        return h("span", { class: "badge " + (post.displayStatus === "live" ? "badge-live" : "badge-draft"), text: labels[post.displayStatus] || post.displayStatus });
      }

      function drawList() {
        clear(listHolder);
        var needle = search.value.toLowerCase();
        var wanted = filter.value;
        var shown = data.posts.filter(function (p) {
          if (wanted !== "all" && p.displayStatus !== wanted) return false;
          if (needle && (p.title + " " + p.slug + " " + (p.categories || []).join(" ")).toLowerCase().indexOf(needle) === -1) return false;
          return true;
        });
        if (!shown.length) {
          listHolder.appendChild(h("p", { class: "sub", text: data.posts.length ? "No posts match." : "No posts yet — write your first one." }));
          return;
        }
        shown.forEach(function (post) {
          listHolder.appendChild(h("div", { class: "card post-row" }, [
            h("div", { class: "spread" }, [
              h("div", {}, [
                h("h3", { text: post.title }),
                h("div", { class: "sub", text: post.path + (post.publishAt ? " · " + new Date(post.publishAt).toLocaleString() : "") }),
              ]),
              statusBadge(post),
            ]),
            h("div", { class: "row" }, [
              h("button", { class: "btn btn-small", type: "button", text: "Edit", onclick: function () { drawEditor(post); } }),
              h("button", {
                class: "btn btn-small btn-ghost", type: "button", text: "Delete",
                onclick: function () {
                  if (!window.confirm("Delete \"" + post.title + "\"? This removes the post from your draft; publishing makes it official.")) return;
                  siteApi("/posts/delete", { method: "POST", body: { slug: post.slug } }).then(function (r) {
                    if (!r.ok) { clear(msg); msg.appendChild(alertBox("bad", r.error)); return; }
                    renderShell();
                  });
                },
              }),
            ]),
          ]));
        });
      }

      function drawEditor(post) {
        clear(editorHolder);
        var isNew = !post;
        post = post || { slug: "", title: "", body: "", excerpt: "", cover: "", coverAlt: "", categories: [], tags: [], author: "", status: "draft", publishAt: null, seoTitle: "", seoDescription: "" };
        var title = textInput(post.title);
        var slug = textInput(post.slug, { placeholder: "auto from the title" });
        var bodyArea = h("textarea", { class: "input post-body-input", rows: "14" });
        bodyArea.value = post.body || "";
        var excerpt = h("textarea", { class: "input", rows: "3" });
        excerpt.value = post.excerpt || "";
        var coverAlt = textInput(post.coverAlt || "");
        var coverState = { path: post.cover || "" };
        var coverLabel = h("div", { class: "sub", text: coverState.path ? "Cover: " + coverState.path : "No cover photo (a branded placeholder is used)." });
        var categories = textInput((post.categories || []).join(", "));
        var tags = textInput((post.tags || []).join(", "));
        var author = textInput(post.author || "");
        var status = h("select", { class: "input" }, [
          h("option", { value: "draft", text: "Draft (private)" }),
          h("option", { value: "published", text: "Published" }),
        ]);
        status.value = post.status || "draft";
        var publishAt = h("input", { class: "input", type: "datetime-local" });
        if (post.publishAt) publishAt.value = post.publishAt.slice(0, 16);
        var seoTitle = textInput(post.seoTitle || "");
        var seoDescription = h("textarea", { class: "input", rows: "2" });
        seoDescription.value = post.seoDescription || "";
        var err = h("div", {});

        var card = h("div", { class: "card" }, [
          h("h3", { text: isNew ? "Write a post" : "Edit post" }),
          err,
          field("Title", title),
          field("Web address (slug)", slug, "Lowercase letters, numbers and hyphens. Leave empty to use the title."),
          field("Post text", bodyArea, "Blank line = new paragraph. ## Heading · - list item · > quote · [link text](page.html) · ![photo description](assets/photo.jpg)"),
          field("Summary (shown in the blog list)", excerpt, "Leave empty to use the first paragraph."),
          coverLabel,
          h("div", { class: "row" }, [
            h("button", {
              class: "btn btn-small", type: "button", text: "Choose cover from Media",
              onclick: function () {
                mediaPicker(function (m) {
                  coverState.path = m.path;
                  coverLabel.textContent = "Cover: " + m.path;
                  if (!coverAlt.value && m.alt) coverAlt.value = m.alt;
                });
              },
            }),
            h("button", {
              class: "btn btn-small btn-ghost", type: "button", text: "No cover",
              onclick: function () { coverState.path = ""; coverLabel.textContent = "No cover photo (a branded placeholder is used)."; },
            }),
          ]),
          field("Cover photo description", coverAlt),
          field("Categories (comma separated)", categories),
          field("Tags (comma separated)", tags),
          field("Author", author),
          field("Status", status),
          field("Publish on (leave empty to go live straight away)", publishAt, "A future date keeps the post hidden everywhere until then — pages, RSS and live data included."),
          field("Search title (optional)", seoTitle),
          field("Search description (optional)", seoDescription),
          h("div", { class: "row" }, [
            h("button", {
              class: "btn", type: "button", text: "Save post",
              onclick: function () {
                var splitList = function (v) { return v.split(",").map(function (s) { return s.trim(); }).filter(Boolean); };
                siteApi("/posts/save", {
                  method: "POST",
                  body: {
                    originalSlug: isNew ? "" : post.slug,
                    slug: slug.value.trim(),
                    title: title.value,
                    body: bodyArea.value,
                    excerpt: excerpt.value,
                    cover: coverState.path,
                    coverAlt: coverAlt.value,
                    categories: splitList(categories.value),
                    tags: splitList(tags.value),
                    author: author.value,
                    status: status.value,
                    publishAt: publishAt.value ? new Date(publishAt.value).toISOString() : null,
                    seoTitle: seoTitle.value,
                    seoDescription: seoDescription.value,
                  },
                }).then(function (r) {
                  if (!r.ok) { clear(err); err.appendChild(alertBox("bad", r.error)); return; }
                  renderShell();
                });
              },
            }),
            h("button", { class: "btn btn-ghost", type: "button", text: "Cancel", onclick: function () { clear(editorHolder); } }),
          ]),
        ]);
        editorHolder.appendChild(card);
        card.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }

      holder.appendChild(h("div", { class: "card" }, [
        h("div", { class: "spread" }, [
          h("div", { style: "min-width:220px;flex:1" }, [field("Search", search)]),
          h("div", { style: "min-width:180px" }, [field("Show", filter)]),
          h("button", { class: "btn", type: "button", text: "Write a post", onclick: function () { drawEditor(null); } }),
        ]),
      ]));
      holder.appendChild(editorHolder);
      holder.appendChild(listHolder);
      search.addEventListener("input", drawList);
      filter.addEventListener("change", drawList);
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

      var search = textInput("", { placeholder: "Search photos…" });
      var gridHolder = h("div", {});
      holder.appendChild(h("div", { class: "card" }, [field("Search", search)]));
      holder.appendChild(gridHolder);

      function drawGrid() {
        clear(gridHolder);
        var needle = search.value.toLowerCase();
        var shown = data.media.filter(function (m) {
          return !needle || (m.path + " " + m.alt).toLowerCase().indexOf(needle) !== -1;
        });
        if (!shown.length) {
          gridHolder.appendChild(h("p", { class: "sub", text: data.media.length ? "No photos match." : "No photos yet — upload your first one above." }));
          return;
        }
        var grid = h("div", { class: "media-grid" });
        shown.forEach(function (m) {
          var altEdit = textInput(m.alt, { placeholder: "Describe this photo" });
          var cardMsg = h("div", {});
          var card = h("div", { class: "card media-card" }, [
            h("img", { class: "media-thumb", src: mediaThumbUrl(m), alt: m.alt || "" }),
            h("div", { class: "sub", text: m.path }),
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
              return h("option", { value: p.file, text: p.label + " (" + p.path + ")" });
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
    }).catch(function (e) {
      clear(holder);
      holder.appendChild(alertBox("bad", e.message || "Could not load extensions."));
    });
  }

  /* ---------- Menus ---------- */
  function renderMenus(main) {
    if (!state.siteId) return needSite(main);
    main.appendChild(h("h1", { text: "Menus" }));
    main.appendChild(h("p", { class: "sub", text: "Choose which pages appear in your website menus and in what order. The change applies everywhere your menus appear, and the safety check makes sure no link breaks." }));
    var holder = h("div", {}, [alertBox("info", "Loading your menu…")]);
    main.appendChild(holder);
    siteApi("/menus").then(function (data) {
      clear(holder);
      if (!data.ok) { holder.appendChild(alertBox("bad", data.error)); return; }
      var msg = h("div", {});
      holder.appendChild(msg);
      var items = data.menus.map(function (m) { return { file: m.file, path: m.path, label: m.label, inMenu: m.inMenu, isHome: m.isHome }; });
      var listHolder = h("div", {});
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
                h("strong", { text: item.path }),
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
              ]),
            ]),
            field("Menu label", label),
            h("label", { class: "check-line" }, [checkbox, " Show in menus"]),
          ]));
        });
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

  boot();
})();
