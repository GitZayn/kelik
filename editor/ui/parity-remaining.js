/* Kelik Studio (editor) — parity-remaining screens: Dashboard
   home, Content types, Media edit, Installed themes, Site
   editor, Booking, top toolbar + Ctrl+K palette.
   The shared pure models run server-side (src/studio/* via
   /parity); this file only renders their output and sends ops
   back. State lives in this website's kelik.json — never
   centrally. All user content via textContent (h helper). */
(function () {
  "use strict";

  var bundle = null;
  var ui = {
    contentType: "", entryQuery: "", entryStatus: "all", entryTerm: "",
    editingEntry: "", editingTemplate: "", editingPart: "",
    themePreview: null, fontQuery: "",
  };

  function load(ctx) {
    return ctx.siteApi("/parity").then(function (data) {
      if (data.ok) bundle = data;
      return data;
    });
  }
  function op(ctx, body) {
    return ctx.siteApi("/parity/op", { method: "POST", body: body }).then(function (data) {
      if (data && data.dashboard) bundle = data;
      return data;
    });
  }

  function shell(ctx, main, title, sub) {
    var h = ctx.h;
    main.appendChild(h("h1", { text: title }));
    main.appendChild(h("p", { class: "sub", text: sub }));
    var holder = h("div", {}, [ctx.alertBox("info", "Loading…")]);
    main.appendChild(holder);
    return holder;
  }
  /* User-visible page address: clean URL only, never the file
     name (index.html -> /, contact.html -> /contact/). */
  function cleanPath(path) {
    var p = String(path || "").replace(/^\/+/, "").replace(/\.html?$/i, "");
    if (p === "" || p === "index") return "/";
    p = p.replace(/\/index$/i, "");
    return "/" + p + "/";
  }
  function fail(ctx, holder, message) {
    ctx.clear(holder);
    holder.appendChild(ctx.alertBox("bad", message || "That screen could not load."));
  }
  function card(ctx, title, children) {
    return ctx.h("div", { class: "card" }, [ctx.h("h3", { text: title })].concat(children || []));
  }
  function btn(ctx, text, onclick, primary) {
    return ctx.h("button", {
      class: "btn btn-small" + (primary ? " btn-primary" : ""), type: "button",
      text: text, onclick: onclick,
    });
  }
  function row(ctx, left, right) {
    return ctx.h("div", { class: "spread" }, [
      ctx.h("div", {}, Array.isArray(left) ? left : [left]),
      ctx.h("div", { class: "row" }, Array.isArray(right) ? right : [right]),
    ]);
  }
  function go(ctx, view) {
    ctx.state.view = view;
    ctx.renderShell();
  }
  var TAB_FOR_HREF = {
    "#/dashboard": "dashboard", "#/pages": "menus", "#/posts": "posts",
    "#/posts/new": "posts", "#/pages/new": "menus", "#/media": "media",
    "#/media/upload": "media-edit", "#/comments": "comments",
    "#/menus": "appearance-menus", "#/widgets": "appearance-widgets",
    "#/themes": "themes", "#/patterns": "appearance-library",
    "#/users": "users", "#/shop": "shop", "#/shop/products": "shop",
    "#/shop/orders": "shop", "#/booking": "booking-reminders",
    "#/inbox": "inbox", "#/site-health": "health", "#/publish": "publish",
    "#/forms": "forms", "#/seo": "seo", "#/data": "data",
    "#/diagnostics": "diagnostics", "#/qa": "qa", "#/deploy": "deploy", "#/source": "source",
    "#/search": "dashboard", "#/profile": "settings",
    "#/customizer": "customizer",
    "#/headfooter": "headfooter", "#/links": "appearance-links",
    "#/site-settings": "site-settings", "#/settings": "settings",
    "#/settings/general": "site-settings", "#/settings/permalinks": "appearance-links",
    "#/settings/database": "database", "#/content-types": "content-types",
    "#/media-edit": "media-edit", "#/theme-library": "theme-library",
    "#/site-editor": "site-editor", "#/database": "database",
    "#/extensions": "extensions",
  };
  /* At-a-glance hrefs carry filters ("#/posts?status=draft") —
   * match on the path part or those Open buttons silently land
   * back on the Dashboard. Same rule as hosted Studio. */
  function tabForHref(href) {
    return TAB_FOR_HREF[String(href || "").split("?")[0]];
  }

  /* ---------------- Dashboard home ---------------- */
  function renderDashboard(main, ctx) {
    var h = ctx.h;
    if (!ctx.state.siteId) return ctx.needSite(main);
    var holder = shell(ctx, main, "Dashboard",
      "Your site at a glance. Press Ctrl+K (Cmd+K on a Mac) anywhere in Studio to search screens and actions.");
    load(ctx).then(function (data) {
      if (!data.ok) return fail(ctx, holder, data.error);
      draw();
    }).catch(function (e) { fail(ctx, holder, e.message); });

    function draw() {
      ctx.clear(holder);
      var dash = bundle.dashboard;
      var msg = h("div", {});
      holder.appendChild(msg);
      function say(ok, text) { ctx.clear(msg); msg.appendChild(ctx.alertBox(ok ? "ok" : "bad", text)); }

      // Toolbar
      holder.appendChild(h("div", { class: "card", role: "toolbar", "aria-label": "Studio toolbar" },
        dash.toolbar.map(function (item) {
          return btn(ctx, item.label, function () {
            if (item.id === "command-palette") return openPalette(ctx);
            if (item.id === "view-site") return say(true, "Publish, then open your live site address to view it.");
            go(ctx, tabForHref(item.href) || "dashboard");
          });
        })));

      // Screen options + help
      var optionsCard = card(ctx, "Screen options", [
        h("p", { class: "sub", text: "Choose which dashboard widgets show. Your choice is saved with your own account on this website." }),
      ].concat(dash.widgets.map(function (w) {
        var box = h("input", { type: "checkbox" });
        box.checked = dash.screenOptions.hidden.indexOf(w.id) === -1;
        box.addEventListener("change", function () {
          op(ctx, { op: "screen-options", widgetId: w.id, visible: box.checked })
            .then(function (r) { if (!r.ok) say(false, r.error); else draw(); });
        });
        return h("label", { class: "check-row" }, [box, h("span", { text: " " + w.label + " — " + w.description })]);
      })));
      holder.appendChild(optionsCard);

      var helpBody = h("div", {});
      var helpCard = card(ctx, "Help", [
        h("div", { class: "row", role: "tablist", "aria-label": "Dashboard help" },
          dash.help.map(function (tab) {
            return btn(ctx, tab.label, function () {
              ctx.clear(helpBody);
              tab.body.forEach(function (line) { helpBody.appendChild(h("p", { text: line })); });
            });
          })),
        helpBody,
      ]);
      if (dash.help[0]) dash.help[0].body.forEach(function (line) {
        helpBody.appendChild(h("p", { text: line }));
      });
      holder.appendChild(helpCard);

      var visible = {};
      dash.visibleWidgets.forEach(function (w) { visible[w.id] = true; });

      if (visible["at-a-glance"]) {
        holder.appendChild(card(ctx, "At a glance",
          (dash.attention > 0
            ? [ctx.alertBox("bad", dash.attention + " item(s) need your attention — comments to review or orders to handle.")]
            : []).concat(dash.glance.map(function (item) {
            return row(ctx,
              h("span", {}, [
                h("strong", { text: String(item.count) + " " + item.label }),
                " — " + item.hint + (item.needsAttention ? " (needs attention)" : ""),
              ]),
              btn(ctx, "Open", function () { go(ctx, tabForHref(item.href) || "dashboard"); }));
          }))));
      }
      if (visible.activity) {
        holder.appendChild(card(ctx, "Activity",
          dash.activity.length === 0
            ? [h("p", { class: "sub", text: "Nothing yet — edits, posts and submissions will appear here." })]
            : dash.activity.map(function (a) {
              return row(ctx,
                h("span", {}, [h("strong", { text: a.label + ": " }), a.title + (a.actor ? " by " + a.actor : "")]),
                h("span", { class: "sub", text: a.when }));
            })));
      }
      if (visible["quick-draft"]) {
        var title = ctx.textInput("");
        var body = h("textarea", { class: "input", rows: "3", placeholder: "Jot it down — private until you publish" });
        var draftCard = card(ctx, "Quick draft", [
          ctx.field("Title", title),
          ctx.field("Notes", body),
          btn(ctx, "Save quick draft", function () {
            op(ctx, { op: "quick-draft-save", title: title.value, body: body.value })
              .then(function (r) {
                if (!r.ok) return say(false, r.error);
                say(true, "Quick draft saved — private until you publish it.");
                draw();
              });
          }, true),
        ].concat(dash.quickDrafts.map(function (draft) {
          return row(ctx,
            h("span", {}, [h("strong", { text: draft.title || "(untitled)" }), " — " + draft.body.slice(0, 80)]),
            [
              btn(ctx, "Publish as post", function () {
                var slug = (draft.title || "quick-draft").toLowerCase()
                  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "quick-draft";
                ctx.siteApi("/posts/save", {
                  method: "POST",
                  body: {
                    slug: slug, title: draft.title || "Untitled", body: draft.body,
                    excerpt: "", cover: "", coverAlt: "", categories: [], tags: [],
                    author: ctx.state.username || "", status: "published",
                    publishAt: null, seoTitle: "", seoDescription: "", featured: false,
                  },
                }).then(function (r) {
                  if (!r.ok) return say(false, r.error || "Turn the blog on first (Posts screen), then publish the draft.");
                  return op(ctx, { op: "quick-draft-delete", id: draft.id }).then(function () {
                    say(true, "Quick draft published as a post — see the Posts screen.");
                    draw();
                  });
                });
              }),
              btn(ctx, "Delete", function () {
                op(ctx, { op: "quick-draft-delete", id: draft.id }).then(draw);
              }),
            ]);
        })));
        holder.appendChild(draftCard);
      }
      if (visible["site-health"]) {
        holder.appendChild(card(ctx, "Site health", [
          h("p", { class: "sub", text: "Checks for this site, honestly reported — including anything Kelik cannot check from here." }),
          btn(ctx, "Open Site health", function () { go(ctx, "health"); }),
        ]));
      }
      if (visible.shop) {
        holder.appendChild(card(ctx, "Shop", [
          h("p", { class: "sub", text: "Products, orders and sales for this site." }),
          btn(ctx, "Open shop", function () { go(ctx, "shop"); }),
        ]));
      }
      if (visible.welcome) {
        holder.appendChild(card(ctx, "Welcome", [
          h("p", { class: "sub", text: "New here? Add a page, write a post, or pick a theme — publish only goes live when the verify check passes." }),
          btn(ctx, "Pages", function () { go(ctx, "menus"); }),
          btn(ctx, "Posts", function () { go(ctx, "posts"); }),
          btn(ctx, "Installed themes", function () { go(ctx, "theme-library"); }),
        ]));
      }
    }
  }

  /* ---------------- Command palette (Ctrl+K) ---------------- */
  var paletteEl = null;
  function closePalette() {
    if (paletteEl) paletteEl.remove();
    paletteEl = null;
  }
  function fuzzy(query, text) {
    var q = query.trim().toLowerCase();
    var t = text.toLowerCase();
    if (!q) return 0;
    if (t === q) return 100;
    if (t.indexOf(q) === 0) return 80;
    var at = t.indexOf(q);
    if (at >= 0) return 60 - Math.min(20, at);
    var pos = 0, gaps = 0;
    for (var i = 0; i < q.length; i++) {
      var found = t.indexOf(q[i], pos);
      if (found < 0) return -1;
      gaps += found - pos;
      pos = found + 1;
    }
    return Math.max(1, 30 - gaps);
  }
  /* Static list — keep in sync with the Studio nav (admin.js
     Appearance group). One entry per screen under its current
     name: Theme presets (built-in designs), Installed themes
     (install/child/preview), Sections library. Base commands
     from the server bundle are renamed + deduped by href in
     paletteCommands(), so no screen ever appears twice.
     Sections library / Links / Site settings open Site tools,
     where those screens live. */
  var EXTRA_COMMANDS = [
    { id: "dashboard", label: "Dashboard", group: "Screens", href: "#/dashboard", keywords: ["home", "overview", "at a glance"] },
    { id: "pages", label: "Pages", group: "Screens", href: "#/pages", keywords: ["page", "edit page"] },
    { id: "posts", label: "Posts", group: "Screens", href: "#/posts", keywords: ["blog", "article", "news"] },
    { id: "media", label: "Media", group: "Screens", href: "#/media", keywords: ["images", "photos", "files", "upload"] },
    { id: "theme-presets", label: "Theme presets", group: "Screens", href: "#/themes", keywords: ["themes", "preset", "design", "colours", "fonts", "appearance"] },
    { id: "installed-themes", label: "Installed themes", group: "Screens", href: "#/theme-library", keywords: ["theme library", "install theme", "child theme", "preview"] },
    { id: "customizer", label: "Customizer / Global Styles", group: "Screens", href: "#/customizer", keywords: ["global styles", "brand colours", "site fonts", "identity", "whole site", "appearance"] },
    { id: "sections-library", label: "Sections library", group: "Screens", href: "#/patterns", keywords: ["patterns", "sections", "reusable", "synced blocks"] },
    { id: "site-editor", label: "Site editor", group: "Screens", href: "#/site-editor", keywords: ["templates", "header", "footer", "parts"] },
    { id: "head-footer", label: "Head & Footer", group: "Screens", href: "#/headfooter", keywords: ["head", "footer", "meta", "scripts", "appearance"] },
    { id: "links", label: "Links", group: "Screens", href: "#/links", keywords: ["permalinks", "redirects", "urls"] },
    { id: "site-settings", label: "Site settings", group: "Screens", href: "#/site-settings", keywords: ["general", "language", "homepage", "search visibility"] },
    { id: "settings", label: "Account & badge", group: "Settings", href: "#/settings", keywords: ["account", "password"] },
    { id: "content-types", label: "Content types", group: "Screens", href: "#/content-types", keywords: ["custom post type", "taxonomy", "fields", "entries"] },
    { id: "media-edit", label: "Edit media", group: "Screens", href: "#/media-edit", keywords: ["crop", "rotate", "resize", "flip", "image"] },
    { id: "booking-reminders", label: "Booking", group: "Screens", href: "#/booking", keywords: ["booking", "reminder", "due", "whatsapp"] },
  ];
  /* Base commands whose screen was renamed in this Studio. */
  var COMMAND_LABELS = {
    themes: "Theme presets", patterns: "Sections library",
    booking: "Booking",
  };
  function paletteCommands() {
    var seen = {};
    return ((bundle && bundle.dashboard.commands) || []).concat(EXTRA_COMMANDS)
      .map(function (item) {
        return {
          id: item.id, group: item.group, href: item.href,
          label: COMMAND_LABELS[item.id] || item.label,
          keywords: item.keywords || [],
        };
      })
      .filter(function (item) {
        if (seen[item.href]) return false;
        seen[item.href] = true;
        return true;
      });
  }
  function openPalette(ctx) {
    closePalette();
    var h = ctx.h;
    var commands = paletteCommands();
    if (!bundle && ctx.state.siteId) {
      load(ctx).then(function () { if (paletteEl) openPalette(ctx); });
    }
    var selected = 0;
    var results = commands.slice();
    var input = h("input", {
      class: "input", type: "search", autocomplete: "off",
      placeholder: "Type to search — arrow keys + Enter, Esc closes",
      "aria-label": "Search screens and actions",
    });
    var list = h("div", { role: "listbox", "aria-label": "Results" });
    paletteEl = h("div", { class: "modal-backdrop" }, [
      h("div", { class: "card modal-card", role: "dialog", "aria-modal": "true", "aria-label": "Search Studio" }, [
        h("h3", { text: "Search Studio" }), input, list,
      ]),
    ]);
    paletteEl.style.cssText = "position:fixed;inset:0;background:rgba(10,20,40,.45);display:flex;align-items:flex-start;justify-content:center;padding:8vh 16px;z-index:60";
    document.body.appendChild(paletteEl);
    function pick(index) {
      var item = results[index];
      if (!item) return;
      closePalette();
      var view = tabForHref(item.href) || "dashboard";
      go(ctx, view);
    }
    function draw() {
      ctx.clear(list);
      if (results.length === 0) {
        list.appendChild(h("p", { class: "sub", text: "No screens or actions match." }));
        return;
      }
      results.slice(0, 12).forEach(function (item, i) {
        list.appendChild(row(ctx,
          btn(ctx, item.label, function () { pick(i); }, i === selected),
          h("span", { class: "sub", text: item.group })));
      });
    }
    input.addEventListener("input", function () {
      var q = input.value;
      results = commands.map(function (item) {
        var score = Math.max.apply(null, [fuzzy(q, item.label)].concat(
          (item.keywords || []).map(function (k) { return fuzzy(q, k) - 5; })));
        return { item: item, score: score };
      }).filter(function (r) { return !q.trim() || r.score > 0; })
        .sort(function (a, b) { return b.score - a.score; })
        .map(function (r) { return r.item; });
      selected = 0;
      draw();
    });
    input.addEventListener("keydown", function (event) {
      if (event.key === "ArrowDown") { event.preventDefault(); selected = results.length ? (selected + 1) % Math.min(12, results.length) : 0; draw(); }
      else if (event.key === "ArrowUp") { event.preventDefault(); selected = results.length ? (selected - 1 + Math.min(12, results.length)) % Math.min(12, results.length) : 0; draw(); }
      else if (event.key === "Enter") { event.preventDefault(); pick(selected); }
      else if (event.key === "Escape") closePalette();
    });
    paletteEl.addEventListener("click", function (event) {
      if (event.target === paletteEl) closePalette();
    });
    draw();
    input.focus();
  }
  function mountPalette(ctx) {
    if (mountPalette.done) return;
    mountPalette.done = true;
    document.addEventListener("keydown", function (event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (paletteEl) closePalette();
        else openPalette(ctx);
      }
    });
  }

  /* ---------------- Content types ---------------- */
  function renderContentTypes(main, ctx) {
    var h = ctx.h;
    if (!ctx.state.siteId) return ctx.needSite(main);
    var holder = shell(ctx, main, "Content types",
      "Your own kinds of content — team members, properties, recipes — with custom fields, taxonomies (categories/tags) and their own web addresses. Saved in this website's own config.");
    load(ctx).then(function (data) {
      if (!data.ok) return fail(ctx, holder, data.error);
      draw();
    }).catch(function (e) { fail(ctx, holder, e.message); });

    function draw(statusText) {
      ctx.clear(holder);
      var content = bundle.contentTypes;
      var msg = h("div", {});
      if (statusText) msg.appendChild(ctx.alertBox("ok", statusText));
      holder.appendChild(msg);
      function say(ok, text) { ctx.clear(msg); msg.appendChild(ctx.alertBox(ok ? "ok" : "bad", text)); }
      function run(body, doneText) {
        return op(ctx, body).then(function (r) {
          if (!r.ok) { say(false, r.error); return r; }
          draw(doneText);
          return r;
        });
      }
      if (!ui.contentType && content.types.length) ui.contentType = content.types[0].slug;
      var type = content.types.find(function (t) { return t.slug === ui.contentType; }) || null;

      var label = ctx.textInput("");
      var slug = ctx.textInput("");
      var singular = ctx.textInput("");
      var base = ctx.textInput("");
      var archive = h("input", { type: "checkbox" }); archive.checked = true;
      var fields = h("textarea", { class: "input", rows: "3", placeholder: "role|Role|text|required" });
      var taxonomy = ctx.textInput("", { placeholder: "departments|Departments|hierarchical" });
      holder.appendChild(card(ctx, "Register a content type", [
        ctx.field("Label", label), ctx.field("Slug", slug),
        ctx.field("Singular", singular),
        ctx.field("Permalink base", base, "Defaults to the slug."),
        h("label", { class: "check-row" }, [archive, h("span", { text: " Has an archive (listing) page" })]),
        ctx.field("Custom fields", fields,
          "One per line as name|Label|type (text, number, date, select, bool, url, media), add |required; select options after a colon."),
        ctx.field("Taxonomy (optional)", taxonomy, "slug|Label|hierarchical or flat"),
        btn(ctx, "Register content type", function () {
          var parsedFields = fields.value.split("\n").map(function (line) { return line.trim(); })
            .filter(Boolean).map(function (line) {
              var parts = line.split("|").map(function (x) { return x.trim(); });
              var typeParts = (parts[2] || "text").split(":").map(function (x) { return x.trim(); });
              var field = { name: parts[0], label: parts[1] || parts[0], type: typeParts[0] || "text" };
              if (parts[3] === "required") field.required = true;
              if (typeParts[1]) field.options = typeParts[1].split(",").map(function (x) { return x.trim(); }).filter(Boolean);
              return field;
            });
          var taxonomies = [];
          if (taxonomy.value.trim()) {
            var tp = taxonomy.value.split("|").map(function (x) { return x.trim(); });
            taxonomies.push({ slug: tp[0], label: tp[1] || tp[0], hierarchical: tp[2] === "hierarchical", terms: [] });
          }
          ui.contentType = slug.value.trim();
          run({
            op: "content-type-register",
            input: {
              slug: slug.value.trim(), label: label.value.trim(),
              singular: singular.value.trim() || undefined,
              permalinkBase: base.value.trim() || undefined,
              hasArchive: archive.checked, fields: parsedFields, taxonomies: taxonomies,
            },
          }, "Content type registered.");
        }, true),
      ]));

      var taxSlug = ctx.textInput("");
      var taxLabel = ctx.textInput("");
      var taxHier = h("input", { type: "checkbox" });
      var termTax = h("select", { class: "input" }, content.taxonomies.map(function (t) {
        return h("option", { value: t.slug, text: t.label });
      }));
      var termSlug = ctx.textInput("");
      var termLabel = ctx.textInput("");
      var termParent = ctx.textInput("");
      holder.appendChild(card(ctx, "Taxonomies",
        (content.taxonomies.length === 0
          ? [h("p", { class: "sub", text: "No taxonomies yet — add one with a content type above, or below." })]
          : content.taxonomies.map(function (tax) {
            return h("p", {}, [
              h("strong", { text: tax.label }),
              " (" + tax.slug + ", " + (tax.hierarchical ? "hierarchical" : "flat") + ") — terms: " +
              (tax.terms.map(function (t) { return t.label + " " + t.permalink; }).join(", ") || "none yet"),
            ]);
          })).concat([
          ctx.field("Taxonomy slug", taxSlug), ctx.field("Label", taxLabel),
          h("label", { class: "check-row" }, [taxHier, h("span", { text: " Hierarchical (terms can have parents)" })]),
          btn(ctx, "Register taxonomy", function () {
            run({ op: "taxonomy-register", def: {
              slug: taxSlug.value.trim(), label: taxLabel.value.trim(),
              hierarchical: taxHier.checked, terms: [],
            } }, "Taxonomy registered.");
          }),
          ctx.field("Add term to", termTax),
          ctx.field("Term slug", termSlug), ctx.field("Term label", termLabel),
          ctx.field("Parent term slug (hierarchical only)", termParent),
          btn(ctx, "Add term", function () {
            run({ op: "term-add", taxonomy: termTax.value, term: {
              slug: termSlug.value.trim(), label: termLabel.value.trim(),
              parent: termParent.value.trim() || undefined,
            } }, "Term added.");
          }),
        ])));

      if (content.types.length === 0) {
        holder.appendChild(card(ctx, "Entries", [
          h("p", { class: "sub", text: "Register a content type first, then add entries here." }),
        ]));
        return;
      }
      var typeSelect = h("select", { class: "input" }, content.types.map(function (t) {
        return h("option", { value: t.slug, text: t.label });
      }));
      typeSelect.value = ui.contentType;
      var query = ctx.textInput(ui.entryQuery, { type: "search" });
      var statusSelect = h("select", { class: "input" }, [
        h("option", { value: "all", text: "All" }),
        h("option", { value: "published", text: "Published" }),
        h("option", { value: "draft", text: "Draft" }),
      ]);
      statusSelect.value = ui.entryStatus;
      var termSelect = h("select", { class: "input" },
        [h("option", { value: "", text: "Any term" })].concat(
          content.taxonomies.flatMap(function (tax) {
            return tax.terms.map(function (term) {
              return h("option", { value: tax.slug + ":" + term.slug, text: tax.label + ": " + term.label });
            });
          })));
      termSelect.value = ui.entryTerm;
      var entries = (type ? type.entries : []).filter(function (entry) {
        if (ui.entryStatus !== "all" && entry.status !== ui.entryStatus) return false;
        if (ui.entryQuery && (entry.title + " " + JSON.stringify(entry.values)).toLowerCase()
          .indexOf(ui.entryQuery.toLowerCase()) === -1) return false;
        if (ui.entryTerm) {
          var parts = ui.entryTerm.split(":");
          if ((entry.terms[parts[0]] || []).indexOf(parts[1]) === -1) return false;
        }
        return true;
      });
      var editing = entries.find(function (e) { return e.id === ui.editingEntry; }) || null;
      var entryTitle = ctx.textInput(editing ? editing.title : "");
      var entrySlug = ctx.textInput(editing ? editing.slug : "");
      var entryStatus = h("select", { class: "input" }, [
        h("option", { value: "draft", text: "Draft" }),
        h("option", { value: "published", text: "Published" }),
      ]);
      entryStatus.value = editing ? editing.status : "draft";
      var fieldInputs = {};
      var entryChildren = [
        ctx.field("Content type", typeSelect),
        ctx.field("Search entries", query),
        ctx.field("Status", statusSelect),
        ctx.field("Term", termSelect),
        btn(ctx, "Filter entries", function () {
          ui.contentType = typeSelect.value;
          ui.entryQuery = query.value;
          ui.entryStatus = statusSelect.value;
          ui.entryTerm = termSelect.value;
          ui.editingEntry = "";
          draw();
        }),
      ];
      if (type) {
        entryChildren.push(h("p", {}, [
          "Archive address: ",
          h("strong", { text: type.archivePermalink || "(no archive page)" }),
          " · " + entries.length + " shown",
        ]));
      }
      entries.forEach(function (entry) {
        entryChildren.push(row(ctx,
          h("span", {}, [
            h("strong", { text: entry.title }),
            " (" + entry.status + ") — " + entry.permalink +
            Object.keys(entry.values).map(function (k) {
              return " · " + k + ": " + entry.values[k];
            }).join(""),
          ]),
          [
            btn(ctx, "Edit", function () { ui.editingEntry = entry.id; draw(); }),
            btn(ctx, "Delete", function () {
              if (!window.confirm("Risk warning: delete this entry? It is removed from this content type and its address stops working. This cannot be undone from here.\n\nContinue?")) return;
              run({ op: "entry-delete", typeSlug: ui.contentType, entryId: entry.id }, "Entry deleted.");
            }),
          ]));
      });
      entryChildren.push(h("h4", { text: editing ? "Edit entry: " + editing.title : "New " + ((type && type.singular) || "entry") }));
      entryChildren.push(ctx.field("Title", entryTitle));
      entryChildren.push(ctx.field("Slug", entrySlug, "Auto from title when blank."));
      entryChildren.push(ctx.field("Status", entryStatus));
      (type ? type.fields : []).forEach(function (field) {
        var input;
        if (field.type === "select") {
          input = h("select", { class: "input" },
            [h("option", { value: "", text: "" })].concat((field.options || []).map(function (o) {
              return h("option", { value: o, text: o });
            })));
          input.value = editing ? String(editing.values[field.name] || "") : "";
        } else if (field.type === "bool") {
          input = h("input", { type: "checkbox" });
          input.checked = !!(editing && editing.values[field.name]);
        } else {
          input = ctx.textInput(editing ? String(editing.values[field.name] || "") : "", {
            type: field.type === "number" ? "number" : field.type === "date" ? "date" : "text",
          });
        }
        fieldInputs[field.name] = { field: field, input: input };
        entryChildren.push(ctx.field(field.label + (field.required ? " (required)" : ""), input));
      });
      var termInputs = {};
      (type ? type.taxonomies : []).forEach(function (taxSlug2) {
        var tax = content.taxonomies.find(function (t) { return t.slug === taxSlug2; });
        if (!tax) return;
        var input = ctx.textInput(editing ? (editing.terms[taxSlug2] || []).join(", ") : "");
        termInputs[taxSlug2] = input;
        entryChildren.push(ctx.field(tax.label + " (comma-separated term slugs)", input,
          "Terms: " + tax.terms.map(function (t) { return t.slug; }).join(", ")));
      });
      entryChildren.push(btn(ctx, editing ? "Save entry" : "Add entry", function () {
        var values = {};
        Object.keys(fieldInputs).forEach(function (name) {
          var item = fieldInputs[name];
          if (item.field.type === "bool") values[name] = item.input.checked;
          else if (item.field.type === "number") values[name] = item.input.value === "" ? "" : Number(item.input.value);
          else values[name] = item.input.value;
        });
        var terms = {};
        Object.keys(termInputs).forEach(function (taxSlug2) {
          terms[taxSlug2] = termInputs[taxSlug2].value.split(",")
            .map(function (x) { return x.trim(); }).filter(Boolean);
        });
        ui.editingEntry = "";
        run({
          op: "entry-save", typeSlug: ui.contentType,
          entryId: editing ? editing.id : undefined,
          input: {
            title: entryTitle.value, slug: entrySlug.value.trim() || undefined,
            status: entryStatus.value, values: values, terms: terms,
            author: ctx.state.username || "",
          },
        }, "Entry saved.");
      }, true));
      if (editing) {
        entryChildren.push(btn(ctx, "Cancel edit", function () { ui.editingEntry = ""; draw(); }));
      }
      holder.appendChild(card(ctx, "Entries", entryChildren));
    }
  }

  /* ---------------- Media edit ---------------- */
  function renderMediaEdit(main, ctx) {
    var h = ctx.h;
    if (!ctx.state.siteId) return ctx.needSite(main);
    var holder = shell(ctx, main, "Edit media",
      "Crop, rotate, scale and flip an image. The edit plan is computed by Kelik; pixels are edited in your browser on a canvas, then the edited file replaces the original through the media library. Regenerated sizes are listed in the plan — in this Studio only the full edited file is saved back, sizes are plan-only.");
    var image = null; // { name, width, height, bitmap, path }
    load(ctx).then(function (data) {
      if (!data.ok) return fail(ctx, holder, data.error);
      draw();
    }).catch(function (e) { fail(ctx, holder, e.message); });

    function draw(statusText) {
      ctx.clear(holder);
      var msg = h("div", {});
      if (statusText) msg.appendChild(ctx.alertBox("ok", statusText));
      holder.appendChild(msg);
      function say(ok, text) { ctx.clear(msg); msg.appendChild(ctx.alertBox(ok ? "ok" : "bad", text)); }

      var fileInput = h("input", { type: "file", accept: "image/*" });
      var mediaSelect = h("select", { class: "input" },
        [h("option", { value: "", text: "Choose from the media library…" })].concat(
          (bundle.media || []).filter(function (m) { return m.width > 0; }).map(function (m) {
            return h("option", { value: m.path, text: m.path + " (" + m.width + "×" + m.height + ")" });
          })));
      var canvas = h("canvas", { "aria-label": "Image being edited" });
      canvas.style.cssText = "max-width:100%;height:auto;border:1px solid #ccc";
      var chooseChildren = [
        ctx.field("Upload an image to edit", fileInput),
        ctx.field("…or pick a library image to replace", mediaSelect,
          "Picking sets the file the edited image will replace; upload the same file above so the browser can edit its pixels."),
      ];
      if (image) {
        chooseChildren.push(h("p", {}, [
          h("strong", { text: image.name }),
          " — " + image.width + "×" + image.height + "px" +
          (image.path ? " · will replace " + image.path : " · downloads when applied"),
        ]));
        chooseChildren.push(canvas);
      }
      holder.appendChild(card(ctx, "Choose an image", chooseChildren));
      if (image) {
        canvas.width = image.width;
        canvas.height = image.height;
        canvas.getContext("2d").drawImage(image.bitmap, 0, 0);
      }
      fileInput.addEventListener("change", function () {
        var file = fileInput.files[0];
        if (!file) return;
        createImageBitmap(file).then(function (bitmap) {
          image = {
            name: file.name, width: bitmap.width, height: bitmap.height,
            bitmap: bitmap, path: mediaSelect.value || "",
          };
          draw("Loaded " + file.name + ". The original is kept until you confirm the edit.");
        }).catch(function () { say(false, "That file could not be read as an image."); });
      });
      mediaSelect.addEventListener("change", function () {
        if (image) image.path = mediaSelect.value;
      });
      if (!image) return;

      var useCrop = h("input", { type: "checkbox" });
      var cropX = ctx.textInput("0", { type: "number" });
      var cropY = ctx.textInput("0", { type: "number" });
      var cropW = ctx.textInput(String(image.width), { type: "number" });
      var cropH = ctx.textInput(String(image.height), { type: "number" });
      var rotate = ctx.textInput("0", { type: "number" });
      var scaleW = ctx.textInput("", { type: "number" });
      var scaleH = ctx.textInput("", { type: "number" });
      var flip = h("select", { class: "input" }, [
        h("option", { value: "", text: "No flip" }),
        h("option", { value: "horizontal", text: "Left-to-right" }),
        h("option", { value: "vertical", text: "Top-to-bottom" }),
      ]);
      var planHolder = h("div", {});
      function readOps() {
        var ops = [];
        if (useCrop.checked) ops.push({ op: "crop", x: Number(cropX.value), y: Number(cropY.value), width: Number(cropW.value), height: Number(cropH.value) });
        if (Number(rotate.value) !== 0) ops.push({ op: "rotate", degrees: Number(rotate.value) });
        if (scaleW.value || scaleH.value) {
          var scale = { op: "scale" };
          if (scaleW.value) scale.width = Number(scaleW.value);
          if (scaleH.value) scale.height = Number(scaleH.value);
          ops.push(scale);
        }
        if (flip.value) ops.push({ op: "flip", axis: flip.value });
        return ops;
      }
      function showPlan() {
        return op(ctx, {
          op: "media-plan",
          image: { path: image.path || image.name, width: image.width, height: image.height },
          ops: readOps(),
        }).then(function (r) {
          ctx.clear(planHolder);
          if (!r.ok) {
            planHolder.appendChild(ctx.alertBox("bad", (r.problems || [r.error]).join(" ")));
            return null;
          }
          var plan = r.plan;
          planHolder.appendChild(h("h4", { text: "Edit plan" }));
          plan.steps.forEach(function (step) {
            planHolder.appendChild(row(ctx, step.instruction,
              step.input.width + "×" + step.input.height + " → " + step.output.width + "×" + step.output.height));
          });
          planHolder.appendChild(h("p", {}, [
            "Final size ", h("strong", { text: plan.final.width + "×" + plan.final.height + "px" }),
            ". Sizes regenerated (plan-only in this Studio):",
          ]));
          plan.sizes.forEach(function (size) {
            planHolder.appendChild(row(ctx,
              size.name + (size.cropped ? " (square crop)" : ""),
              size.path + " · " + size.width + "×" + size.height));
          });
          planHolder.appendChild(h("p", { class: "sub", text: plan.runtimeNote }));
          return plan;
        });
      }
      holder.appendChild(card(ctx, "Edit", [
        h("label", { class: "check-row" }, [useCrop, h("span", { text: " Crop" })]),
        ctx.field("Crop X", cropX), ctx.field("Crop Y", cropY),
        ctx.field("Crop width", cropW), ctx.field("Crop height", cropH),
        ctx.field("Rotate (degrees, 0 = none)", rotate),
        ctx.field("Scale to width (blank = keep)", scaleW),
        ctx.field("Scale to height (blank = keep shape)", scaleH),
        ctx.field("Flip", flip),
        btn(ctx, "Check edit plan", function () { showPlan(); }),
        btn(ctx, image.path ? "Apply edit + replace original" : "Apply edit + download", function () {
          showPlan().then(function (plan) {
            if (!plan) return;
            if (!window.confirm("Risk warning: apply this edit" +
              (image.path ? " and replace " + image.path + " in the media library? The original pixels are overwritten (saved versions can roll the site back)." : " and download the edited image?") +
              "\n\nContinue?")) return;
            var current = document.createElement("canvas");
            current.width = image.width;
            current.height = image.height;
            current.getContext("2d").drawImage(image.bitmap, 0, 0);
            plan.steps.forEach(function (step) {
              var next = document.createElement("canvas");
              next.width = step.output.width;
              next.height = step.output.height;
              var g = next.getContext("2d");
              var o = step.op;
              if (o.op === "crop") g.drawImage(current, o.x, o.y, o.width, o.height, 0, 0, o.width, o.height);
              else if (o.op === "scale") g.drawImage(current, 0, 0, step.output.width, step.output.height);
              else if (o.op === "flip") {
                g.translate(o.axis === "horizontal" ? next.width : 0, o.axis === "vertical" ? next.height : 0);
                g.scale(o.axis === "horizontal" ? -1 : 1, o.axis === "vertical" ? -1 : 1);
                g.drawImage(current, 0, 0);
              } else if (o.op === "rotate") {
                g.translate(next.width / 2, next.height / 2);
                g.rotate(o.degrees * Math.PI / 180);
                g.drawImage(current, -current.width / 2, -current.height / 2);
              }
              current = next;
            });
            canvas.width = current.width;
            canvas.height = current.height;
            canvas.getContext("2d").drawImage(current, 0, 0);
            current.toBlob(function (blob) {
              if (!blob) return say(false, "The edited image could not be produced.");
              if (!image.path) {
                var url = URL.createObjectURL(blob);
                var link = document.createElement("a");
                link.href = url;
                link.download = image.name.replace(/\.[^.]+$/, "") + "-edited.png";
                document.body.appendChild(link);
                link.click();
                link.remove();
                setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
                say(true, "Edit applied and downloaded (" + plan.final.width + "×" + plan.final.height + "px).");
                return;
              }
              blob.arrayBuffer().then(function (buf) {
                return ctx.siteApi("/media/replace", {
                  method: "POST", raw: buf,
                  headers: { "x-kelik-path": image.path },
                });
              }).then(function (r) {
                if (!r.ok) return say(false, r.error);
                say(true, "Edit applied — " + image.path + " replaced (" +
                  r.media.width + "×" + r.media.height + "px). Draft until you publish.");
              }).catch(function (e) { say(false, e.message); });
            }, "image/png");
          });
        }, true),
        planHolder,
      ]));
    }
  }

  /* ---------------- Installed themes ---------------- */
  function renderThemeLibrary(main, ctx) {
    var h = ctx.h;
    if (!ctx.state.siteId) return ctx.needSite(main);
    var holder = shell(ctx, main, "Installed themes",
      "Themes installed on this site: install a theme, make a child theme with your own adjustments, preview before anything changes, and activate with a risk check. A theme changes layout, type scale, header and rhythm — not only colours. Built-in starting designs live under Appearance → Theme presets.");
    load(ctx).then(function (data) {
      if (!data.ok) return fail(ctx, holder, data.error);
      draw();
    }).catch(function (e) { fail(ctx, holder, e.message); });

    function draw(statusText) {
      ctx.clear(holder);
      var msg = h("div", {});
      if (statusText) msg.appendChild(ctx.alertBox("ok", statusText));
      holder.appendChild(msg);
      function say(ok, text) { ctx.clear(msg); msg.appendChild(ctx.alertBox(ok ? "ok" : "bad", text)); }
      function run(body, doneText) {
        return op(ctx, body).then(function (r) {
          if (!r.ok) { say(false, r.error); return r; }
          draw(doneText);
          return r;
        });
      }
      function activate(id) {
        op(ctx, { op: "theme-activate", id: id }).then(function (r) {
          if (!r.ok) return say(false, r.error);
          if (!window.confirm("Risk warning: " + r.warning + "\n\nActivate this theme on every page?")) return;
          ctx.siteApi("/themes/apply", {
            method: "POST",
            body: { imported: r.manifest, riskConfirmed: true },
          }).then(function (applied) {
            if (!applied.ok) return say(false, applied.message || applied.error);
            return op(ctx, { op: "theme-activated", id: id }).then(function () {
              ui.themePreview = null;
              draw("Theme activated as a draft — publish is verify-gated, and saved versions can roll back.");
            });
          });
        });
      }
      if (ui.themePreview) {
        var preview = ui.themePreview;
        holder.appendChild(card(ctx, "Previewing: " + preview.theme.name,
          preview.summary.map(function (line) { return h("p", { text: line }); }).concat([
            btn(ctx, "Activate this theme", function () { activate(preview.theme.id); }, true),
            btn(ctx, "Discard preview", function () {
              ui.themePreview = null;
              draw("Preview discarded — nothing changed.");
            }),
          ])));
      }
      var themes = bundle.themeLibrary.themes;
      holder.appendChild(h("div", { class: "grid-2" }, themes.map(function (theme) {
        return card(ctx, theme.name + (theme.active ? " (active)" : ""), [
          h("p", { class: "sub", text: theme.description }),
          h("p", { class: "sub", text: theme.source + (theme.parentId ? " · child of " + theme.parentId : "") }),
          btn(ctx, "Preview", function () {
            op(ctx, { op: "theme-preview", id: theme.id }).then(function (r) {
              if (!r.ok) return say(false, r.error);
              ui.themePreview = r.preview;
              draw();
            });
          }),
          btn(ctx, "Activate", function () { activate(theme.id); }, true),
          theme.source !== "built-in" ? btn(ctx, "Delete", function () {
            if (!window.confirm("Risk warning: delete this installed theme? Pages keep their current design until you activate another theme.\n\nContinue?")) return;
            run({ op: "theme-delete", id: theme.id }, "Theme deleted.");
          }) : null,
        ]);
      })));
      var manifest = h("textarea", { class: "input", rows: "5", placeholder: '{"kelikTheme":1,"name":"My theme",...}' });
      var fileInput = h("input", { type: "file", accept: "application/json,.json" });
      holder.appendChild(card(ctx, "Install a theme", [
        h("p", { class: "sub", text: "Paste a kelik-theme.json manifest, or choose the file. Kelik validates it and refuses anything unsafe — a theme is design values only, never code." }),
        ctx.field("Manifest (JSON)", manifest),
        ctx.field("…or choose a kelik-theme.json file", fileInput),
        btn(ctx, "Install theme", function () {
          var read = manifest.value.trim()
            ? Promise.resolve(manifest.value.trim())
            : fileInput.files[0]
              ? fileInput.files[0].text()
              : Promise.reject(new Error("Paste a manifest or choose a kelik-theme.json file first."));
          read.then(function (text) {
            var parsed;
            try { parsed = JSON.parse(text); }
            catch (e) { say(false, "That manifest is not valid JSON — nothing was installed."); return; }
            run({ op: "theme-install", manifest: parsed }, "Theme installed — preview it before activating.");
          }).catch(function (e) { say(false, e.message); });
        }, true),
      ]));
      var childName = ctx.textInput("");
      var parent = h("select", { class: "input" }, themes.map(function (t) {
        return h("option", { value: t.id, text: t.name });
      }));
      var brand = h("input", { type: "color", value: "#0B3D66" });
      var accent = h("input", { type: "color", value: "#F59E0B" });
      var radius = ctx.textInput("", { type: "number", min: "0", max: "64" });
      holder.appendChild(card(ctx, "Create a child theme", [
        h("p", { class: "sub", text: "A child theme inherits its parent and keeps only your adjustments, so parent updates still flow through." }),
        ctx.field("Name", childName),
        ctx.field("Parent theme", parent),
        ctx.field("Brand colour", brand),
        ctx.field("Accent colour", accent),
        ctx.field("Corner radius (px)", radius, "Leave blank to inherit."),
        btn(ctx, "Create child theme", function () {
          var overrides = { palette: { brand: brand.value, accent: accent.value } };
          if (radius.value !== "") overrides.radius = Number(radius.value) + "px";
          run({
            op: "theme-child", name: childName.value,
            parentId: parent.value, overrides: overrides,
          }, "Child theme created — preview it before activating.");
        }, true),
      ]));
    }
  }

  /* ---------------- Site editor ---------------- */
  function renderSiteEditor(main, ctx) {
    var h = ctx.h;
    if (!ctx.state.siteId) return ctx.needSite(main);
    var holder = shell(ctx, main, "Site editor",
      "Templates decide how kinds of pages look (home, single post, archive, 404…); template parts are the shared header, footer and sidebar. Edits save as a draft and only go live when you publish.");
    load(ctx).then(function (data) {
      if (!data.ok) return fail(ctx, holder, data.error);
      draw();
    }).catch(function (e) { fail(ctx, holder, e.message); });

    function draw(statusText) {
      ctx.clear(holder);
      var msg = h("div", {});
      if (statusText) msg.appendChild(ctx.alertBox("ok", statusText));
      holder.appendChild(msg);
      function say(ok, text) { ctx.clear(msg); msg.appendChild(ctx.alertBox(ok ? "ok" : "bad", text)); }
      function run(body, doneText) {
        return op(ctx, body).then(function (r) {
          if (!r.ok) { say(false, r.error); return r; }
          draw(doneText);
          return r;
        });
      }
      var editor = bundle.siteEditor;
      var editingTemplate = editor.templates.find(function (t) { return t.id === ui.editingTemplate; });
      var editingPart = editor.parts.find(function (p) { return p.id === ui.editingPart; });

      var templateChildren = editor.templates.map(function (t) {
        return row(ctx,
          h("span", {}, [h("strong", { text: t.name }),
            " (" + t.kind + (t.seeded ? " · starter template" : " · edited") + ")"]),
          [
            btn(ctx, "Edit", function () { ui.editingTemplate = t.id; draw(); }),
            btn(ctx, "Revert to default", function () {
              if (!window.confirm("Risk warning: revert this template to the starter default? Your edits to it are removed.\n\nContinue?")) return;
              run({ op: "site-template-revert", id: t.id }, "Template reverted to the default.");
            }),
          ]);
      });
      if (editingTemplate) {
        var templateSource = h("textarea", { class: "input", rows: "10", spellcheck: "false" });
        templateSource.value = editingTemplate.source;
        templateChildren.push(ctx.field(editingTemplate.name + " template source (Kelik)", templateSource));
        templateChildren.push(btn(ctx, "Save template", function () {
          if (!window.confirm("Risk warning: editing the " + editingTemplate.name +
            " template changes every page that uses it. It saves as a draft and only goes live when you publish.\n\nSave this template?")) return;
          ui.editingTemplate = "";
          run({ op: "site-template-save", id: editingTemplate.id, source: templateSource.value },
            "Template saved as a draft.");
        }, true));
        templateChildren.push(btn(ctx, "Cancel", function () { ui.editingTemplate = ""; draw(); }));
      }
      var newName = ctx.textInput("");
      var newKind = h("select", { class: "input" }, editor.kinds.map(function (k) {
        return h("option", { value: k.kind, text: k.label + " — " + k.hint });
      }));
      templateChildren.push(ctx.field("New template name", newName));
      templateChildren.push(ctx.field("Kind", newKind));
      templateChildren.push(btn(ctx, "Create template", function () {
        run({ op: "site-template-create", kind: newKind.value, name: newName.value },
          "Template created — edit it above, then assign it.");
      }));
      holder.appendChild(card(ctx, "Templates", templateChildren));

      var partChildren = editor.parts.map(function (part) {
        return row(ctx,
          h("span", {}, [h("strong", { text: part.name }),
            " (" + part.kind + (part.file ? " · " + part.file : "") +
            (part.seeded ? " · starter part" : " · edited") + ")"]),
          [
            btn(ctx, "Edit", function () { ui.editingPart = part.id; draw(); }),
            btn(ctx, "Revert to default", function () {
              if (!window.confirm("Risk warning: revert this part to the starter default? It changes everywhere the part appears.\n\nContinue?")) return;
              run({ op: "site-part-revert", id: part.id }, "Part reverted to the default.");
            }),
          ]);
      });
      if (editingPart) {
        var partSource = h("textarea", { class: "input", rows: "8", spellcheck: "false" });
        partSource.value = editingPart.source;
        partChildren.push(ctx.alertBox("bad",
          editingPart.kind === "header" || editingPart.kind === "footer"
            ? "Risk warning: editing the " + editingPart.kind + " changes it on every page of the site at once. Check a few pages after saving — a mistake here appears site-wide."
            : "Risk warning: editing \"" + editingPart.name + "\" changes it everywhere this part is used."));
        partChildren.push(ctx.field(editingPart.name + " part source (Kelik)", partSource));
        partChildren.push(btn(ctx, "Save part", function () {
          if (!window.confirm("Save this part? It applies everywhere the part is used once you publish.")) return;
          ui.editingPart = "";
          run({ op: "site-part-save", id: editingPart.id, source: partSource.value },
            "Part saved as a draft — check a few pages after publishing.");
        }, true));
        partChildren.push(btn(ctx, "Cancel", function () { ui.editingPart = ""; draw(); }));
      }
      holder.appendChild(card(ctx, "Template parts", partChildren));

      var targetKind = h("select", { class: "input" }, [
        h("option", { value: "page", text: "A page" }),
        h("option", { value: "postType", text: "A content type" }),
        h("option", { value: "templateKind", text: "A template kind" }),
      ]);
      var target = ctx.textInput(editor.pages[0] || "");
      var assignSelect = h("select", { class: "input" }, editor.templates.map(function (t) {
        return h("option", { value: t.id, text: t.name + " (" + t.kind + ")" });
      }));
      var assignChildren = [
        ctx.field("Applies to", targetKind),
        ctx.field("Page / content type slug / kind", target,
          "Pages: " + editor.pages.join(", ") + ". Kinds: " +
          editor.kinds.map(function (k) { return k.kind; }).join(", ") + "."),
        ctx.field("Template", assignSelect),
        btn(ctx, "Assign template", function () {
          var value = target.value;
          var targetObj = targetKind.value === "page"
            ? { kind: "page", page: value }
            : targetKind.value === "postType"
              ? { kind: "postType", postType: value }
              : { kind: "templateKind", templateKind: value };
          run({ op: "assign-template", target: targetObj, templateId: assignSelect.value },
            "Template assigned.");
        }, true),
      ];
      var assignmentKeys = Object.keys(editor.assignments);
      if (assignmentKeys.length === 0) {
        assignChildren.push(h("p", { class: "sub", text: "No assignments yet — each kind uses its own template, falling back to the default (index) template." }));
      }
      assignmentKeys.forEach(function (key) {
        var template = editor.templates.find(function (t) { return t.id === editor.assignments[key]; });
        assignChildren.push(row(ctx,
          key + " → " + (template ? template.name : editor.assignments[key]),
          btn(ctx, "Clear", function () {
            var parts = key.split(":");
            var value = parts.slice(1).join(":");
            var targetObj = parts[0] === "page"
              ? { kind: "page", page: value }
              : parts[0] === "postType"
                ? { kind: "postType", postType: value }
                : { kind: "templateKind", templateKind: value };
            run({ op: "assign-clear", target: targetObj },
              "Assignment cleared — the default template applies again.");
          })));
      });
      var checkPage = ctx.textInput(editor.pages[0] || "");
      var checkResult = h("p", { role: "status" });
      assignChildren.push(ctx.field("Check which template a page uses", checkPage));
      assignChildren.push(btn(ctx, "Check", function () {
        op(ctx, { op: "resolve-template", page: checkPage.value }).then(function (r) {
          checkResult.textContent = r.ok
            ? "\"" + checkPage.value + "\" uses the \"" + r.resolution.template.name +
              "\" template (decided by: " + r.resolution.via + ")."
            : r.error;
        });
      }));
      assignChildren.push(checkResult);
      holder.appendChild(card(ctx, "Assign a template", assignChildren));
    }
  }

  /* ---------------- Booking ---------------- */
  function renderBookingReminders(main, ctx) {
    var h = ctx.h;
    if (!ctx.state.siteId) return ctx.needSite(main);
    var holder = shell(ctx, main, "Booking",
      "Reminder rules and the due queue for confirmed bookings recorded here. Sending needs your own email or WhatsApp endpoint (or tapping the WhatsApp link) — nothing is sent automatically from this screen, and bookings never ask for card details.");
    load(ctx).then(function (data) {
      if (!data.ok) return fail(ctx, holder, data.error);
      draw();
    }).catch(function (e) { fail(ctx, holder, e.message); });

    function draw(statusText) {
      ctx.clear(holder);
      var msg = h("div", {});
      if (statusText) msg.appendChild(ctx.alertBox("ok", statusText));
      holder.appendChild(msg);
      function say(ok, text) { ctx.clear(msg); msg.appendChild(ctx.alertBox(ok ? "ok" : "bad", text)); }
      function run(body, doneText) {
        return op(ctx, body).then(function (r) {
          if (!r.ok) { say(false, r.error); return r; }
          draw(doneText);
          return r;
        });
      }
      var booking = bundle.booking;
      var config = booking.config;
      var enabled = h("input", { type: "checkbox" });
      enabled.checked = config.enabled;
      enabled.addEventListener("change", function () {
        run({ op: "booking-config", config: { enabled: enabled.checked, rules: config.rules } },
          enabled.checked ? "Reminders on." : "Reminders off — nothing will queue.");
      });
      var hours = ctx.textInput("24", { type: "number", min: "1", max: "720" });
      var channel = h("select", { class: "input" }, [
        h("option", { value: "email", text: "Email" }),
        h("option", { value: "whatsapp", text: "WhatsApp" }),
      ]);
      holder.appendChild(card(ctx, "Reminder rules", [
        h("p", { class: "sub", text: booking.note }),
        h("label", { class: "check-row" }, [enabled, h("span", { text: " Reminders on" })]),
      ].concat(config.rules.map(function (rule, i) {
        return row(ctx,
          rule.hoursBefore + " hour(s) before, by " + rule.channel,
          btn(ctx, "Remove rule", function () {
            run({ op: "booking-config", config: {
              enabled: config.enabled,
              rules: config.rules.filter(function (_, j) { return j !== i; }),
            } }, "Reminder rule removed.");
          }));
      })).concat([
        ctx.field("Hours before the appointment", hours),
        ctx.field("Channel", channel),
        btn(ctx, "Add reminder rule", function () {
          var rule = {
            id: channel.value + "-" + Number(hours.value) + "h",
            hoursBefore: Number(hours.value), channel: channel.value, enabled: true,
          };
          run({ op: "booking-config", config: {
            enabled: config.enabled, rules: config.rules.concat([rule]),
          } }, "Reminder rule added.");
        }, true),
      ])));

      var dueChildren = booking.due.length === 0
        ? [h("p", { class: "sub", text: "No reminders are due. Confirmed bookings queue here when their reminder time arrives." })]
        : booking.due.map(function (item) {
          var actions = [];
          if (item.channel === "whatsapp" && item.message.whatsapp) {
            actions.push(h("a", {
              class: "btn btn-small", href: item.message.whatsapp.url,
              target: "_blank", rel: "noopener", text: "Send on WhatsApp",
            }));
          }
          if (item.channel === "email" && item.message.email) {
            actions.push(h("a", {
              class: "btn btn-small",
              href: "mailto:" + item.message.email.to +
                "?subject=" + encodeURIComponent(item.message.email.subject) +
                "&body=" + encodeURIComponent(item.message.email.text),
              text: "Send by email",
            }));
          }
          actions.push(btn(ctx, "Mark sent", function () {
            run({ op: "booking-reminder-sent", bookingId: item.booking.id, key: item.key },
              "Reminder marked sent — it will not queue again.");
          }));
          return card(ctx,
            item.booking.customerName + " — " + item.booking.serviceName,
            [
              h("p", { text: item.booking.date + " at " + item.booking.start +
                " (" + item.channel + ", due " + item.dueAt.slice(0, 16).replace("T", " ") + ")" }),
              h("p", { text: item.message.text }),
              h("div", { class: "row" }, actions),
            ]);
        });
      holder.appendChild(card(ctx, "Due now (" + booking.due.length + ")", dueChildren));

      var name = ctx.textInput("");
      var service = ctx.textInput("Appointment");
      var date = ctx.textInput("", { type: "date" });
      var start = ctx.textInput("10:00", { type: "time" });
      var email = ctx.textInput("", { type: "email" });
      var phone = ctx.textInput("", { type: "tel" });
      holder.appendChild(card(ctx, "Record a booking",
        [
          h("p", { class: "sub", text: "Bookings taken on your live site arrive through your own backend; record one here to queue its reminders in this Studio." }),
          ctx.field("Customer name", name),
          ctx.field("Service", service),
          ctx.field("Date", date),
          ctx.field("Start time", start),
          ctx.field("Email", email),
          ctx.field("Phone (for WhatsApp reminders)", phone),
          btn(ctx, "Record confirmed booking", function () {
            run({ op: "booking-add", booking: {
              customerName: name.value, serviceName: service.value,
              date: date.value, start: start.value, end: start.value,
              email: email.value, phone: phone.value, status: "confirmed",
            } }, "Booking recorded — its reminders will queue when due.");
          }, true),
        ].concat(booking.bookings.map(function (b) {
          return row(ctx,
            b.date + " " + b.start + " · " + b.serviceName + " · " + b.customerName + " (" + b.status + ")",
            btn(ctx, "Delete", function () {
              if (!window.confirm("Risk warning: delete this booking record? Its reminders stop queueing.\n\nContinue?")) return;
              run({ op: "booking-delete", bookingId: b.id }, "Booking deleted.");
            }));
        }))));
    }
  }


  /* ---------------- Hosted-born screens (parity lock) ----------------
   * Forms, SEO, Data tables, Site health, Diagnostics, QA, Deploy
   * plan and Source — same labels, headings and actions as hosted
   * Studio; the shared models run server-side (/parity/tools). */
  var toolsUi = { page: 0, deployTarget: "vercel", status: "", formKey: "" };
  function loadTools(ctx) {
    return ctx.siteApi("/parity/tools").then(function (data) {
      if (!data.ok) throw new Error(data.error || "That screen could not load.");
      return data.tools;
    });
  }
  function toolsShell(ctx, main, title, sub, draw) {
    var h = ctx.h;
    if (!ctx.state.siteId) return ctx.needSite(main);
    var holder = shell(ctx, main, title, sub);
    function refresh(tools, status) {
      ctx.clear(holder);
      var msg = h("div", {});
      holder.appendChild(msg);
      function say(ok, text) {
        ctx.clear(msg);
        msg.appendChild(ctx.alertBox(ok ? "ok" : "bad", text));
      }
      if (status) say(status.ok, status.text);
      draw(tools, holder, say, refresh);
    }
    loadTools(ctx).then(function (tools) { refresh(tools); })
      .catch(function (e) { fail(ctx, holder, e.message); });
    return holder;
  }
  function toolOp(ctx, refresh, say, body, okText) {
    return op(ctx, body).then(function (r) {
      if (!r.ok) { say(false, r.message || r.error || "That change was refused."); return r; }
      if (r.tools) refresh(r.tools, { ok: true, text: okText });
      else say(true, okText);
      return r;
    }).catch(function (e) { say(false, e.message); });
  }
  function pageSelect(ctx, tools, refresh, say, drawAgain) {
    var h = ctx.h;
    var select = h("select", { class: "input", "aria-label": "Page" },
      tools.pages.map(function (page, i) {
        var opt = h("option", { value: String(i), text: page.name + " (" + cleanPath(page.path) + ")" });
        if (i === toolsUi.page) opt.selected = true;
        return opt;
      }));
    select.addEventListener("change", function () {
      toolsUi.page = Number(select.value) || 0;
      refresh(tools);
    });
    return ctx.field("Page", select);
  }
  function currentToolsPage(tools) {
    if (toolsUi.page >= tools.pages.length) toolsUi.page = 0;
    return tools.pages[toolsUi.page];
  }
  function downloadText(name, text, type) {
    var blob = new Blob([text], { type: type || "text/plain" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function badge(ctx, level) {
    return ctx.h("span", { class: "badge", text: String(level || "").toUpperCase() });
  }

  function renderForms(main, ctx) {
    var h = ctx.h;
    toolsShell(ctx, main, "Forms",
      "Build a form, insert it on a page, and test a submission — submissions land in the Form Inbox.",
      function (tools, holder, say, refresh) {
        var def = tools.forms.def;
        var title = ctx.textInput(def.title || "");
        var action = ctx.textInput(def.action || "", { placeholder: "https://example.co.uk/api/enquiries or web3forms" });
        var key = ctx.textInput(toolsUi.formKey || "");
        var submitLabel = ctx.textInput(def.submitLabel || "Send");
        function saveDef(next, okText) {
          return toolOp(ctx, refresh, say, { op: "form-def", def: next }, okText || "Form settings saved.");
        }
        holder.appendChild(card(ctx, "Form builder", [
          h("p", { class: "sub", text: "Build a form with the field types, conditional fields and multi-step layout you need. It compiles to a real Kelik form (honeypot spam trap included) and submissions land in the Inbox. The definition is saved with this website until inserted into a page." }),
          ctx.field("Form title", title),
          ctx.field("Delivers to", action),
          ctx.field("Web3Forms key (only for web3forms)", key),
          h("p", { class: "sub", text: "The key stays in this browser session only — it is never saved into project files. Inserting writes it as the form's public KEY line." }),
          ctx.field("Button label", submitLabel),
          btn(ctx, "Save form settings", function () {
            toolsUi.formKey = key.value.trim();
            saveDef(Object.assign({}, def, {
              title: title.value.trim(), action: action.value.trim(),
              submitLabel: submitLabel.value.trim(),
            }));
          }, true),
        ]));
        var fieldName = ctx.textInput("", { placeholder: "e.g. Phone" });
        var fieldType = h("select", { class: "input" }, tools.forms.fieldTypes.map(function (t) {
          return h("option", { value: t.id, text: t.label });
        }));
        var fieldOptions = ctx.textInput("", { placeholder: "Yes, No, Maybe" });
        var fieldStep = ctx.textInput("", { placeholder: "e.g. About you" });
        var showField = ctx.textInput("", { placeholder: "e.g. Event type" });
        var showValue = ctx.textInput("", { placeholder: "e.g. Wedding" });
        var required = h("input", { type: "checkbox" });
        holder.appendChild(card(ctx, "Fields (" + def.fields.length + ")",
          (def.fields.length === 0
            ? [h("p", { class: "sub", text: "No fields yet." })]
            : def.fields.map(function (f, i) {
              var type = tools.forms.fieldTypes.find(function (t) { return t.id === f.type; });
              return row(ctx,
                h("span", {}, [h("strong", { text: f.name }),
                  " · " + (type ? type.label : f.type) +
                  (f.required ? " · required" : "") +
                  (f.step ? " · step “" + f.step + "”" : "") +
                  (f.showIf ? " · shows when " + f.showIf.field + " " + f.showIf.operator + " " + (f.showIf.value || "") : "") +
                  (f.options && f.options.length ? " · choices: " + f.options.join(", ") : "")]),
                btn(ctx, "Remove", function () {
                  saveDef(Object.assign({}, def, {
                    fields: def.fields.filter(function (_, j) { return j !== i; }),
                  }), "Field removed.");
                }));
            })).concat([
            ctx.field("Field name / label", fieldName),
            ctx.field("Type", fieldType),
            ctx.field("Choices for dropdown/tap choices (comma separated)", fieldOptions),
            ctx.field("Step label (multi-step: give every field one, 2+ steps)", fieldStep),
            ctx.field("Show only when field", showField),
            ctx.field("…equals", showValue),
            h("label", { class: "check-row" }, [required, h("span", { text: " Required" })]),
            btn(ctx, "Add field", function () {
              var field = {
                name: fieldName.value.trim(), type: fieldType.value, required: required.checked,
                options: fieldOptions.value.split(",").map(function (o) { return o.trim(); }).filter(Boolean),
                step: fieldStep.value.trim() || undefined,
                showIf: showField.value.trim()
                  ? { field: showField.value.trim(), operator: "EQUALS", value: showValue.value.trim() }
                  : undefined,
              };
              saveDef(Object.assign({}, def, { fields: def.fields.concat([field]) }), "Field added.");
            }, true),
          ])));
        var insertPage = h("select", { class: "input", "aria-label": "Insert on page" },
          tools.pages.map(function (page) {
            return h("option", { value: page.file, text: page.name + " (" + cleanPath(page.path) + ")" });
          }));
        holder.appendChild(card(ctx, "Insert form", [
          tools.forms.errors.length
            ? h("p", { class: "sub", text: "Fix before inserting: " + tools.forms.errors.join(" ") })
            : h("p", { text: "Ready: " + (def.fields.some(function (f) { return f.step; }) ? "multi-step" : "single-step") + " form, spam-screened, inbox-ready." }),
          ctx.field("Insert on page", insertPage),
          btn(ctx, "Insert on current page", function () {
            toolsUi.formKey = key.value.trim() || toolsUi.formKey;
            toolOp(ctx, refresh, say,
              { op: "form-insert", file: insertPage.value, key: toolsUi.formKey },
              "Form inserted on the page. Publish to make it live.");
          }, true),
          tools.forms.source
            ? h("div", {}, [h("h4", { text: "Generated Kelik source" }),
              h("pre", { class: "snippet", text: tools.forms.source })])
            : h("span", {}),
        ]));
        var testInputs = {};
        holder.appendChild(card(ctx, "Test a submission (spam check + inbox)",
          def.fields.map(function (f) {
            testInputs[f.name] = ctx.textInput("");
            return ctx.field(f.name, testInputs[f.name]);
          }).concat([
            btn(ctx, "Run test submission", function () {
              var values = {};
              def.fields.forEach(function (f) { values[f.name] = testInputs[f.name].value; });
              op(ctx, { op: "form-test", values: values }).then(function (r) {
                if (!r.ok) return say(false, r.message || r.error || "Test failed.");
                if (r.verdict === "spam") return say(false, "Dropped as spam: " + r.reasons.join(" "));
                var errors = Object.values(r.errors || {});
                if (errors.length) return say(false, errors.join(" "));
                say(true, r.stored
                  ? "Accepted — see it in the Form Inbox."
                  : "Accepted. Live submissions land in this website's database inbox" +
                    (r.verdict === "review" ? " (flagged for review: " + r.reasons.join(" ") + ")" : "") + ".");
              }).catch(function (e) { say(false, e.message); });
            }, true),
            h("p", { class: "sub", text: "Accepted test submissions appear in the Form Inbox. Spam verdicts are dropped with the reason shown." }),
          ])));
      });
  }

  function renderSeo(main, ctx) {
    var h = ctx.h;
    toolsShell(ctx, main, "SEO",
      "Titles, descriptions, canonical/social tags, robots and business schema live in each page's Kelik source, so publishing ships them.",
      function (tools, holder, say, refresh) {
        var report = tools.seo.report;
        var problems = report.checks.filter(function (c) { return c.level !== "pass"; });
        var origin = ctx.textInput(tools.seo.origin || "", { type: "url", placeholder: "https://example.co.uk" });
        holder.appendChild(card(ctx, "SEO — score " + report.score + "/100", [
          h("p", { text: report.counts.pass + " checks pass · " + report.counts.warn +
            " warnings · " + report.counts.fail + " problems." }),
          ctx.field("Site address (https)", origin),
          h("div", { class: "row" }, [
            btn(ctx, "Save address", function () {
              toolOp(ctx, refresh, say, { op: "seo-origin", origin: origin.value.trim() }, "Site address saved.");
            }, true),
            btn(ctx, "Fill missing canonical URLs", function () {
              toolOp(ctx, refresh, say, { op: "seo-fill-canonicals" },
                "Canonical URLs filled from your site address. Publish to make them live.");
            }),
            btn(ctx, "Download sitemap.xml", function () {
              if (!tools.seo.sitemap) return say(false, "Save your site address first.");
              downloadText("sitemap.xml", tools.seo.sitemap, "application/xml");
            }),
            btn(ctx, "Download robots.txt", function () {
              if (!tools.seo.robots) return say(false, "Save your site address first.");
              downloadText("robots.txt", tools.seo.robots);
            }),
          ]),
        ].concat(problems.length === 0
          ? [h("p", { class: "sub", text: "Every SEO check passes on every page." })]
          : problems.map(function (c) {
            return h("p", {}, [badge(ctx, c.level), h("strong", { text: " " + c.page + " " }),
              c.message, h("br", {}), h("em", { text: "Fix: " }), c.fix]);
          }))));
        report.pages.forEach(function (info, i) {
          var page = tools.pages[i];
          var title = ctx.textInput(info.title || "");
          var description = h("textarea", { class: "input", rows: "2" });
          description.value = info.description || "";
          var canonical = ctx.textInput(info.canonical || "", {
            type: "url", placeholder: "https://example.co.uk" + cleanPath(info.path),
          });
          var ogImage = ctx.textInput(info.ogImage || "", { type: "url" });
          var robots = h("select", { class: "input" }, [
            ["", "Index this page (default)"], ["index,follow", "index, follow"],
            ["noindex,follow", "noindex, follow (hide from search)"],
            ["noindex,nofollow", "noindex, nofollow"],
          ].map(function (pair) {
            var opt = h("option", { value: pair[0], text: pair[1] });
            if (pair[0] === (info.robots || "")) opt.selected = true;
            return opt;
          }));
          holder.appendChild(card(ctx, info.page + " (" + cleanPath(info.path) + ")", [
            info.schema
              ? h("p", { text: "Structured data: " + info.schema.type + " — " + info.schema.name })
              : h("span", {}),
            ctx.field("Title (" + info.title.length + " chars)", title),
            ctx.field("Meta description (" + info.description.length + " chars)", description),
            ctx.field("Canonical URL", canonical),
            ctx.field("Social-share image (https)", ogImage),
            ctx.field("Search indexing", robots),
            btn(ctx, "Save " + info.page + " SEO", function () {
              toolOp(ctx, refresh, say, {
                op: "seo-save", file: page.file,
                edit: {
                  title: title.value, description: description.value,
                  canonical: canonical.value, ogImage: ogImage.value, robots: robots.value,
                },
              }, "SEO saved — publish to make it live.");
            }, true),
          ]));
        });
      });
  }

  function renderDataTables(main, ctx) {
    var h = ctx.h;
    toolsShell(ctx, main, "Data tables",
      "DATA tables declared on each page, with their fields and API notes.",
      function (tools, holder, say, refresh) {
        holder.appendChild(card(ctx, "Page", [pageSelect(ctx, tools, refresh, say)]));
        var entry = tools.dataTables[toolsUi.page] || { page: "", tables: [] };
        if (entry.tables.length === 0) {
          holder.appendChild(card(ctx, "Data tables", [
            h("p", { class: "sub", text: "No DATA tables on " + entry.page +
              ". Add a DATA \"orders\" GITHUB \"owner/repo\" block with FIELD lines in the Source screen, then bind it with DATATABLE / DATAFORM." }),
          ]));
          return;
        }
        holder.appendChild(h("p", { text: "DATA tables declared on " + entry.page +
          ". Backends enforce access on the server." }));
        entry.tables.forEach(function (table) {
          var fields = table.fields.map(function (f) { return f.name; }).join(", ");
          var docs = table.backend === "github"
            ? { title: "GitHub Contents API",
                body: "Records for " + table.name + " live as JSON in " + (table.repo || "owner/repo") +
                  ". PRIVATE fields are encrypted in the browser before storage.",
                snippet: "# Read the table\ncurl https://api.github.com/repos/" + (table.repo || "owner/repo") +
                  "/contents/data/" + table.name + ".json \\\n  -H \"Accept: application/vnd.github+json\"\n\n# Fields: " + fields }
            : table.backend === "supabase"
              ? { title: "Supabase PostgREST",
                  body: table.name + " is a Postgres table behind PostgREST. Row-level security is enforced by Supabase on every request.",
                  snippet: "# Read rows (public columns only, per RLS)\ncurl \"" + (table.supabaseUrl || "https://your-project.supabase.co") +
                    "/rest/v1/" + table.name + "?select=" + fields + "\" \\\n  -H \"apikey: <anon-key>\" \\\n  -H \"Authorization: Bearer <anon-key>\"" }
              : { title: "SQL API",
                  body: table.name + " is stored in a SQL table (" + table.backend +
                    " backend). Reads and writes go through your API layer, which enforces authentication, validation and per-row ownership server-side.",
                  snippet: "-- Table: " + table.name + "\n-- Fields: " + fields +
                    "\nSELECT " + fields + " FROM " + table.name + " ORDER BY id DESC LIMIT 50;" };
          holder.appendChild(card(ctx, table.name + " · " + table.backend, [
            h("p", { text: table.fields.map(function (f) {
              return f.name + " · " + f.type + (f.required ? " · required" : "") +
                (f.private ? " · private" : "") + (f.encrypted ? " · encrypted" : "");
            }).join("   ") }),
            h("p", {}, [h("strong", { text: "API — " + docs.title + ". " }), docs.body]),
            h("pre", { class: "snippet", text: docs.snippet }),
          ]));
        });
      });
  }

  function renderSiteHealth(main, ctx) {
    var h = ctx.h;
    toolsShell(ctx, main, "Site health",
      "SSL, domain, database, backups, version and security checks — unknown checks are never counted as passes.",
      function (tools, holder, say, refresh) {
        var report = tools.health.report;
        var saved = tools.health.saved || {};
        var facts = tools.health.facts;
        function checkRow(c) {
          return h("p", {}, [badge(ctx, c.level),
            h("strong", { text: " " + c.title + " " }), "— " + c.detail,
            c.fix ? h("span", {}, [h("br", {}), h("em", { text: "Fix: " }), c.fix]) : h("span", {})]);
        }
        holder.appendChild(card(ctx,
          "Site health" + (report.score === null ? "" : " — score " + report.score + "/100"),
          [h("p", { text: report.summary +
            " Unknown checks are never counted as passes — connect or confirm them to be sure." })]));
        holder.appendChild(card(ctx, "Alerts",
          report.alerts.length ? report.alerts.map(checkRow)
            : [h("p", { class: "sub", text: "No alerts. Nice work." })]));
        holder.appendChild(card(ctx, "All checks", report.checks.map(function (c) {
          return h("p", {}, [badge(ctx, c.level),
            h("strong", { text: " " + c.group + " · " + c.title + " " }), "— " + c.detail,
            c.fix ? h("span", {}, [h("br", {}), h("em", { text: "Fix: " }), c.fix]) : h("span", {})]);
        })));
        function triSelect(value) {
          var select = h("select", { class: "input" }, [
            ["", "Not checked"], ["yes", "Yes"], ["no", "No"],
          ].map(function (pair) {
            var opt = h("option", { value: pair[0], text: pair[1] });
            if ((value === true && pair[0] === "yes") || (value === false && pair[0] === "no") ||
                (value === null && pair[0] === "")) opt.selected = true;
            return opt;
          }));
          return select;
        }
        var domain = ctx.textInput(facts.domain || "", { placeholder: "example.co.uk" });
        var httpsOk = triSelect(facts.httpsOk);
        var ssl = ctx.textInput(saved.sslExpiresAt || "", { type: "date" });
        var www = triSelect(facts.wwwRedirectOk);
        var dbOk = ctx.textInput((saved.databaseLastOkAt || "").slice(0, 10), { type: "date" });
        var backup = ctx.textInput((saved.lastBackupAt || "").slice(0, 10), { type: "date" });
        var sitemap = triSelect(facts.sitemapReady);
        var mfa = ctx.textInput(saved.accountsWithoutMfa === null || saved.accountsWithoutMfa === undefined
          ? "" : String(saved.accountsWithoutMfa),
          { type: "number", min: "0", placeholder: "leave blank if unknown" });
        function triValue(select) {
          return select.value === "yes" ? true : select.value === "no" ? false : null;
        }
        holder.appendChild(card(ctx, "Confirm live facts", [
          h("p", { class: "sub", text: "Studio measures pages, forms, secrets and version itself. The live-site facts below come from your hosting/backend — confirm them here so health can judge them honestly." }),
          ctx.field("Domain", domain),
          ctx.field("Live site answers over HTTPS", httpsOk),
          ctx.field("SSL certificate expiry date", ssl),
          ctx.field("www redirects to main domain", www),
          ctx.field("Database last connected OK", dbOk),
          ctx.field("Last backup / export", backup),
          ctx.field("Sitemap + robots in publish set", sitemap),
          ctx.field("Accounts without two-factor sign-in", mfa),
          h("div", { class: "row" }, [
            btn(ctx, "Save + re-check", function () {
              toolOp(ctx, refresh, say, {
                op: "health-facts",
                facts: {
                  domain: domain.value.trim(), httpsOk: triValue(httpsOk),
                  sslExpiresAt: ssl.value || null, wwwRedirectOk: triValue(www),
                  databaseLastOkAt: dbOk.value ? dbOk.value + "T12:00:00Z" : null,
                  lastBackupAt: backup.value ? backup.value + "T12:00:00Z" : null,
                  sitemapReady: triValue(sitemap),
                  accountsWithoutMfa: mfa.value === "" ? null : Number(mfa.value),
                },
              }, "Site health re-checked.");
            }, true),
            btn(ctx, "I exported a backup just now", function () {
              toolOp(ctx, refresh, say, { op: "health-backup-now" }, "Backup time saved.");
            }),
          ]),
        ]));
      });
  }

  function renderDiagnostics(main, ctx) {
    var h = ctx.h;
    toolsShell(ctx, main, "Diagnostics",
      "Compile errors and warnings for each page, with the exact line and fix.",
      function (tools, holder, say, refresh) {
        holder.appendChild(card(ctx, "Page", [pageSelect(ctx, tools, refresh, say)]));
        var entry = tools.diagnostics[toolsUi.page] || { page: "", items: [] };
        var errors = entry.items.filter(function (d) { return d.severity === "error"; });
        var warnings = entry.items.filter(function (d) { return d.severity === "warning"; });
        holder.appendChild(card(ctx, "Diagnostics", entry.items.length === 0
          ? [h("p", { text: "No diagnostics — this page compiles clean." })]
          : [h("p", { text: errors.length + " error" + (errors.length === 1 ? "" : "s") +
              " · " + warnings.length + " warning" + (warnings.length === 1 ? "" : "s") +
              " on " + entry.page })].concat(entry.items.map(function (d) {
              return h("div", { class: "problem" }, [
                h("div", {}, [badge(ctx, d.severity), h("strong", { text: " " + d.code + " " }), d.plain || d.message || ""]),
                h("div", { class: "tech", text: (d.technical || "") +
                  (d.file ? " · " + d.file : "") }),
                d.fixEdits && d.file
                  ? btn(ctx, "Fix it for me", function () {
                    ctx.siteApi("/fix", { method: "POST", body: { file: d.file, fixEdits: d.fixEdits } })
                      .then(function (r) {
                        if (!r.ok) return say(false, r.error || "That fix could not be applied.");
                        loadTools(ctx).then(function (next) {
                          refresh(next, { ok: true, text: "Fixed. Publish when you are happy." });
                        });
                      }).catch(function (e) { say(false, e.message); });
                  })
                  : h("span", {}),
              ]);
            }))));
      });
  }

  function renderQa(main, ctx) {
    var h = ctx.h;
    toolsShell(ctx, main, "QA",
      "Static QA: compile diagnostics, the embedded proof record, and document checks on the compiled HTML.",
      function (tools, holder, say, refresh) {
        holder.appendChild(card(ctx, "Page", [pageSelect(ctx, tools, refresh, say)]));
        var entry = tools.qa[toolsUi.page] || { page: "", checks: [] };
        var counts = { pass: 0, warn: 0, fail: 0, skip: 0 };
        entry.checks.forEach(function (c) { counts[c.status] += 1; });
        holder.appendChild(card(ctx, "QA", [
          h("p", { text: "Static QA for " + entry.page + ": compile diagnostics, the embedded proof record, and DOM checks on the compiled HTML. " +
            counts.pass + " pass · " + counts.warn + " warn · " + counts.fail + " fail · " + counts.skip + " skip." }),
        ].concat(entry.checks.map(function (c) {
          return h("p", {}, [badge(ctx, c.status), h("span", { text: " " + c.label + " " }),
            h("span", { class: "sub", text: c.detail })]);
        }))));
      });
  }

  function renderDeployPlan(main, ctx) {
    var h = ctx.h;
    toolsShell(ctx, main, "Deploy plan",
      "The exact steps and files to put this website live — Publish builds and proof-checks it first.",
      function (tools, holder, say, refresh) {
        var plan = tools.deploy[toolsUi.deployTarget];
        holder.appendChild(card(ctx, "Deploy plan", [
          h("p", { text: "Deploy plan for " + tools.projectName +
            ". Publish writes the finished site into the project's dist folder; these steps put that folder live." }),
          h("div", { class: "row", role: "group", "aria-label": "Deploy target" }, [
            btn(ctx, "Vercel", function () { toolsUi.deployTarget = "vercel"; refresh(tools); },
              toolsUi.deployTarget === "vercel"),
            btn(ctx, "GitHub Pages", function () { toolsUi.deployTarget = "github-pages"; refresh(tools); },
              toolsUi.deployTarget === "github-pages"),
          ]),
          h("ol", {}, plan.steps.map(function (step) { return h("li", { text: step }); })),
          plan.command ? h("pre", { class: "snippet", text: plan.command.join(" ") }) : h("span", {}),
          h("p", { text: "Files this plan adds: " +
            (Object.keys(plan.files).join(", ") || "none") +
            " · Deploy tool available here: " + (plan.toolAvailable ? "yes" : "no (run the command locally)") }),
          btn(ctx, "Add deploy files to project", function () {
            if (!window.confirm("Risk warning: add " + Object.keys(plan.files).join(", ") +
              " to this project? Existing files with those names are replaced.\n\nContinue?")) return;
            toolOp(ctx, refresh, say,
              { op: "deploy-add-files", target: toolsUi.deployTarget },
              "Added " + Object.keys(plan.files).join(", ") + " to the project.");
          }, true),
          btn(ctx, "Open Publish", function () { go(ctx, "publish"); }),
        ]));
      });
  }

  function renderSource(main, ctx) {
    var h = ctx.h;
    toolsShell(ctx, main, "Source",
      "The page's Kelik source. Saving runs the compile check first — broken source is never saved.",
      function (tools, holder, say, refresh) {
        holder.appendChild(card(ctx, "Page", [pageSelect(ctx, tools, refresh, say)]));
        var page = currentToolsPage(tools);
        var area = h("textarea", {
          class: "input source-editor", rows: "28", spellcheck: "false",
          "aria-label": "Page source",
        });
        area.value = page.source;
        holder.appendChild(card(ctx, "Source — " + page.name + " (" + cleanPath(page.path) + ")", [
          area,
          h("div", { class: "row" }, [
            btn(ctx, "Save source", function () {
              if (!window.confirm("Risk warning: replace this page's source? The Builder and Edit screens will show the new source, and publishing ships it.\n\nContinue?")) return;
              toolOp(ctx, refresh, say,
                { op: "source-save", file: page.file, source: area.value },
                "Source saved — publish to make it live.");
            }, true),
            btn(ctx, "Open Diagnostics", function () { go(ctx, "diagnostics"); }),
            btn(ctx, "Open Builder", function () { go(ctx, "builder"); }),
          ]),
        ]));
      });
  }

  window.KelikParity = {
    renderDashboard: renderDashboard,
    renderContentTypes: renderContentTypes,
    renderMediaEdit: renderMediaEdit,
    renderThemeLibrary: renderThemeLibrary,
    renderSiteEditor: renderSiteEditor,
    renderBookingReminders: renderBookingReminders,
    renderForms: renderForms,
    renderSeo: renderSeo,
    renderDataTables: renderDataTables,
    renderSiteHealth: renderSiteHealth,
    renderDiagnostics: renderDiagnostics,
    renderQa: renderQa,
    renderDeployPlan: renderDeployPlan,
    renderSource: renderSource,
    mountPalette: mountPalette,
    openPalette: openPalette,
  };
})();
