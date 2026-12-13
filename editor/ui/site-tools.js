/* Kelik Studio (editor) — single screens reached from the
   sidebar, one nav entry each: Sections library (patterns +
   synced blocks), Customizer / Global Styles, Menus, Widgets,
   Links (permalinks + redirects) under Appearance, and Site
   settings under Settings. There is no combined screen and no
   duplicate tab bar: admin.js opens exactly one screen here
   via initialTab. All state lives server-side in kelik.json
   `siteTools` — the same shape hosted Studio uses — and every
   save goes through the build gate on the server. */
(function () {
  "use strict";

  var view = null; // last GET /site-tools payload
  var draft = null; // local copy of state being edited
  var tab = "library";
  var selectedMenuId = "";
  var selectedArea = "sidebar";
  var H = null; // helpers from admin.js

  function h(tag, attrs, children) { return H.h(tag, attrs, children); }
  function field(label, input, hint) { return H.field(label, input, hint); }
  function textInput(value, attrs) { return H.textInput(value, attrs); }
  function alertBox(kind, text) { return H.alertBox(kind, text); }
  function clear(node) { H.clear(node); }

  function input(value, onChange, attrs) {
    var el = textInput(value || "", attrs || {});
    el.addEventListener("change", function () { onChange(el.value); });
    return el;
  }
  function colourInput(value, onChange) {
    var wrap = h("span", {}, []);
    var picker = h("input", { type: "color" });
    picker.value = /^#[0-9a-fA-F]{6}$/.test(value || "") ? value : "#000000";
    var text = textInput(value || "", { size: "8" });
    picker.addEventListener("input", function () { text.value = picker.value; onChange(picker.value); });
    text.addEventListener("change", function () { onChange(text.value); });
    wrap.appendChild(picker);
    wrap.appendChild(text);
    return wrap;
  }
  function select(options, value, onChange) {
    var el = h("select", { class: "input" }, options.map(function (o) {
      var opt = h("option", { value: o.value, text: o.label });
      if (o.value === value) opt.selected = true;
      return opt;
    }));
    el.addEventListener("change", function () { onChange(el.value); });
    return el;
  }
  function btn(label, onClick, primary) {
    return h("button", { class: "btn" + (primary ? " btn-primary" : ""), type: "button", text: label, onclick: onClick });
  }
  function card(title, children) {
    /* No title = no inner heading: screens whose card heading
       would exactly repeat the H1 (Sections library, Menus,
       Site settings) pass "" so the heading appears once,
       same as hosted Studio. */
    return h("div", { class: "card" },
      (title ? [h("h2", { text: title })] : []).concat(children));
  }
  /* User-visible page address: clean URL only, never the file
     name (index.html -> /, contact.html -> /contact/). */
  function cleanPath(path) {
    var p = String(path || "").replace(/^\/+/, "").replace(/\.html?$/i, "");
    if (p === "" || p === "index") return "/";
    p = p.replace(/\/index$/i, "");
    return "/" + p + "/";
  }

  var msgBox = null;
  function showMsg(kind, text) {
    if (!msgBox) return;
    clear(msgBox);
    if (text) msgBox.appendChild(alertBox(kind, text));
  }

  function save(action, doneText) {
    showMsg("ok", "Saving…");
    return H.siteApi("/site-tools/apply", {
      method: "POST",
      body: { state: draft, action: action || { kind: "apply" } },
    }).then(function (data) {
      if (data && data.ok === false && data.code === "KE-RISK") {
        if (window.confirm(data.message + "\n\nSave anyway?")) {
          return H.siteApi("/site-tools/apply", {
            method: "POST",
            body: { state: draft, action: action || { kind: "apply" }, riskConfirmed: true },
          }).then(handleSave(doneText));
        }
        showMsg("bad", "Not saved — search visibility unchanged.");
        return null;
      }
      return handleSave(doneText)(data);
    }).catch(function () { showMsg("bad", "Could not reach the server. Nothing was saved."); });
  }
  function handleSave(doneText) {
    return function (data) {
      if (!data || data.ok !== true) {
        showMsg("bad", (data && (data.error || data.message)) || "That change was refused. Nothing was saved.");
        return data;
      }
      view = data.siteTools;
      draft = JSON.parse(JSON.stringify(view.state));
      var notes = (data.notes || []).join(" ");
      showMsg("ok", (doneText || "Saved as a draft — publish to make it live.") + (notes ? " " + notes : ""));
      renderTab();
      return data;
    };
  }

  /* ---------------- Library ---------------- */
  function renderLibrary(main) {
    var pageSelect = select(view.pages.map(function (p) { return { value: p.file, label: p.label + " (" + cleanPath(p.path) + ")" }; }),
      view.pages[0] && view.pages[0].file, function () {});
    var position = textInput("1", { type: "number", min: "0" });
    var starterCards = view.starterPatterns.map(function (p) {
      return h("div", { class: "card" }, [
        h("h3", { text: p.name }),
        h("p", { class: "sub", text: p.description }),
        btn("Insert", function () {
          save({ kind: "insert-pattern", patternId: p.id, file: pageSelect.value, atIndex: Number(position.value) || 0 },
            "Section inserted as a draft.");
        }, true),
      ]);
    });
    var savedCards = draft.patterns.map(function (p) {
      return h("div", { class: "card" }, [
        h("h3", { text: p.name }),
        h("p", { class: "sub", text: (p.description || "Your saved section") + " · " + p.category }),
        btn("Insert", function () {
          save({ kind: "insert-pattern", patternId: p.id, file: pageSelect.value, atIndex: Number(position.value) || 0 },
            "Section inserted as a draft.");
        }, true),
        btn("Delete", function () {
          if (!window.confirm("Delete saved section “" + p.name + "”? Copies already on pages stay.")) return;
          draft.patterns = draft.patterns.filter(function (x) { return x.id !== p.id; });
          save(null, "Saved section deleted.");
        }),
      ]);
    });
    var usageById = {};
    (view.syncedUsage || []).forEach(function (u) { usageById[u.blockId] = u; });
    var syncedCards = draft.synced.map(function (b) {
      var usage = usageById[b.id] || { placements: 0, pages: [] };
      var source = h("textarea", { class: "input", rows: "6", spellcheck: "false" });
      source.value = b.source;
      return h("div", { class: "card" }, [
        h("h3", { text: b.name + " (synced)" }),
        h("p", { class: "sub", text: usage.placements + " placement(s) on " + usage.pages.length + " page(s). Edit once — every placement updates." }),
        field("Block content (Kelik source)", source),
        btn("Save & update everywhere", function () {
          b.source = source.value;
          save(null, "Synced block updated everywhere.");
        }, true),
        btn("Place on page", function () {
          save({ kind: "insert-synced", blockId: b.id, file: pageSelect.value, atIndex: Number(position.value) || 0 },
            "Synced block placed as a draft.");
        }),
        btn("Delete…", function () {
          var remove = window.confirm("Delete synced block “" + b.name + "”?\n\nOK = remove every placement.\nCancel = keep content as plain copies.");
          save({ kind: "delete-synced", blockId: b.id, mode: remove ? "remove" : "detach" },
            remove ? "Synced block and placements removed." : "Synced block deleted; placements kept as copies.");
        }),
      ]);
    });
    var sectionIndex = textInput("1", { type: "number", min: "0" });
    var sectionName = textInput("", { placeholder: "Name" });
    main.appendChild(card("", [
      h("p", { class: "sub", text: "Starter packs (hero, pricing, FAQ, call to action…) and your saved sections. Inserting copies the section; synced blocks stay connected." }),
      field("Insert into page", pageSelect),
      field("At section position (0 = top)", position),
    ]));
    starterCards.concat(savedCards).forEach(function (c) { main.appendChild(c); });
    main.appendChild(card("Save a section from a page", [
      field("Section position on the page above", sectionIndex),
      field("Name", sectionName),
      btn("Save as reusable section", function () {
        save({ kind: "save-section-pattern", file: pageSelect.value, sectionIndex: Number(sectionIndex.value) || 0, name: sectionName.value },
          "Section saved to your library.");
      }),
      btn("Make it a synced block", function () {
        save({ kind: "convert-section-synced", file: pageSelect.value, sectionIndex: Number(sectionIndex.value) || 0, name: sectionName.value },
          "Section is now a synced block.");
      }, true),
    ]));
    main.appendChild(h("h2", { text: "Synced blocks" }));
    if (syncedCards.length === 0) main.appendChild(h("p", { class: "sub", text: "None yet — convert a section above." }));
    syncedCards.forEach(function (c) { main.appendChild(c); });
  }

  /* ---------------- Design ---------------- */
  function renderDesign(main) {
    var gs = draft.globalStyles;
    var googleFonts = ["Inter", "Poppins", "Montserrat", "Open Sans", "Roboto", "Lato", "Work Sans", "DM Sans", "Lora", "Playfair Display", "Merriweather", "Oswald", "Bebas Neue", "Caveat"];
    gs.customFonts = gs.customFonts || [];
    var customFamilies = [];
    gs.customFonts.forEach(function (f) { if (customFamilies.indexOf(f.family) < 0) customFamilies.push(f.family); });
    var fontOptions = ["Arial", "Georgia", "Verdana", "Trebuchet MS"].map(function (f) { return { value: f, label: f }; })
      .concat(googleFonts.map(function (f) { return { value: f, label: f + " (Google Fonts)" }; }))
      .concat(customFamilies.map(function (f) { return { value: f, label: f + " (your font)" }; }));
    function colourField(label, get, set) { return field(label, colourInput(get(), set)); }
    main.appendChild(card("Customizer — global styles", [
      h("p", { class: "sub", text: "Site-wide colours, fonts, heading sizes, buttons, spacing and identity. Saving rewrites the STYLE block (layout when the site has one, otherwise every page) behind the safety check." }),
      colourField("Brand colour", function () { return gs.colours.brand; }, function (v) { gs.colours.brand = v; }),
      colourField("Accent colour", function () { return gs.colours.accent; }, function (v) { gs.colours.accent = v; }),
      colourField("Background", function () { return gs.colours.background; }, function (v) { gs.colours.background = v; }),
      colourField("Text colour", function () { return gs.colours.ink; }, function (v) { gs.colours.ink = v; }),
      colourField("Surface", function () { return gs.colours.surface; }, function (v) { gs.colours.surface = v; }),
      colourField("Muted", function () { return gs.colours.muted; }, function (v) { gs.colours.muted = v; }),
      colourField("Text on brand", function () { return gs.colours.onBrand; }, function (v) { gs.colours.onBrand = v; }),
      field("Heading font", select(fontOptions, gs.fonts.heading, function (v) { gs.fonts.heading = v; })),
      field("Body font", select(fontOptions, gs.fonts.body, function (v) { gs.fonts.body = v; })),
      field("Base text size", input(gs.baseSize, function (v) { gs.baseSize = v; })),
      field("H1 size", input(gs.headingSizes.h1, function (v) { gs.headingSizes.h1 = v; })),
      field("H2 size", input(gs.headingSizes.h2, function (v) { gs.headingSizes.h2 = v; })),
      field("H3 size", input(gs.headingSizes.h3, function (v) { gs.headingSizes.h3 = v; })),
      field("Heading weight", select(["400", "500", "600", "700", "800", "900"].map(function (w) { return { value: w, label: w }; }),
        gs.headingWeight, function (v) { gs.headingWeight = v; })),
      colourField("Button background", function () { return gs.button.background; }, function (v) { gs.button.background = v; }),
      colourField("Button text", function () { return gs.button.colour; }, function (v) { gs.button.colour = v; }),
      field("Button radius", input(gs.button.radius, function (v) { gs.button.radius = v; })),
      field("Button padding", input(gs.button.padding, function (v) { gs.button.padding = v; })),
      field("Content width", input(gs.spacing.containerWidth, function (v) { gs.spacing.containerWidth = v; })),
      field("Section padding", input(gs.spacing.sectionPadding, function (v) { gs.spacing.sectionPadding = v; })),
      h("h3", { text: "Identity" }),
      field("Site title", input(gs.identity.title, function (v) { gs.identity.title = v; })),
      field("Tagline", input(gs.identity.tagline, function (v) { gs.identity.tagline = v; })),
      field("Logo (path or URL)", input(gs.identity.logo, function (v) { gs.identity.logo = v; })),
      field("Logo alt text", input(gs.identity.logoAlt, function (v) { gs.identity.logoAlt = v; })),
      btn("Apply design", function () { save(null, "Design applied as a draft."); }, true),
    ]));
    // Custom fonts: upload a font file, it ships in fonts/ with
    // the site and joins the heading/body lists above.
    var fontFile = h("input", { type: "file", accept: ".woff2,.woff,.ttf,.otf", "aria-label": "Custom font file" });
    var fontFamily = textInput("", { placeholder: "Family name (optional — read from file name)" });
    var fontWeight = select([{ value: "", label: "Weight from file name" }].concat(
      ["100", "200", "300", "400", "500", "600", "700", "800", "900"].map(function (w) { return { value: w, label: w }; })),
      "", function () {});
    var fontChildren = [
      h("p", { class: "sub", text: "Upload your own font (.woff2, .woff, .ttf or .otf). It ships with your site in fonts/ — nothing loads from elsewhere — and you can pick it as heading/body font above or use its family name in classes and global CSS. Google Fonts in the lists above load from Google instead." }),
    ];
    if (gs.customFonts.length === 0) {
      fontChildren.push(h("p", { class: "sub", text: "No custom fonts yet." }));
    } else {
      gs.customFonts.forEach(function (f, i) {
        fontChildren.push(h("div", { class: "field" }, [
          h("strong", { text: f.family + " " + f.weight + " " + f.style + " · " + f.path + " " }),
          btn("Remove", function () {
            gs.customFonts.splice(i, 1);
            save(null, "Font removed as a draft — publish to make it live.").then(function () {
              H.siteApi("/fonts/delete", { method: "POST", body: { path: f.path } });
            });
          }),
        ]));
      });
    }
    fontChildren.push(field("Font file", fontFile));
    fontChildren.push(field("Family name", fontFamily));
    fontChildren.push(field("Weight", fontWeight));
    fontChildren.push(btn("Upload custom font", function () {
      var file = fontFile.files && fontFile.files[0];
      if (!file) { showMsg("bad", "Pick a font file first (.woff2, .woff, .ttf or .otf)."); return; }
      showMsg("ok", "Uploading font…");
      file.arrayBuffer().then(function (buffer) {
        return H.siteApi("/fonts/upload", {
          method: "POST",
          raw: buffer,
          headers: {
            "x-kelik-filename": encodeURIComponent(file.name),
            "x-kelik-font-family": fontFamily.value.trim(),
            "x-kelik-font-weight": fontWeight.value,
          },
        });
      }).then(function (data) {
        if (!data || data.ok !== true || !data.font) {
          showMsg("bad", (data && (data.error || data.message)) || "That font file was refused. Nothing was added.");
          return;
        }
        var entry = { family: data.font.family, path: data.font.path, weight: data.font.weight, style: data.font.style };
        var at = gs.customFonts.findIndex(function (f) {
          return f.family.toLowerCase() === entry.family.toLowerCase() && f.weight === entry.weight && f.style === entry.style;
        });
        if (at >= 0) gs.customFonts[at] = entry; else gs.customFonts.push(entry);
        save(null, entry.family + " " + entry.weight + " added — pick it as heading/body font above.");
      }).catch(function () { showMsg("bad", "Could not reach the server. Nothing was added."); });
    }, true));
    main.appendChild(card("Your own fonts", fontChildren));
    // Global custom CSS: one place for the whole website.
    var cssBox = h("textarea", { class: "input", rows: "14", spellcheck: "false", style: "width:100%;box-sizing:border-box",
      placeholder: ".flex-row { display: flex; flex-direction: row; }\n.flex-col { display: flex; flex-direction: column; }",
      "aria-label": "Global custom CSS for the whole website" });
    cssBox.value = gs.customCss || "";
    cssBox.addEventListener("change", function () { gs.customCss = cssBox.value; });
    var defaultCss = h("textarea", { class: "input", rows: "10", readonly: "readonly", spellcheck: "false", style: "width:100%;box-sizing:border-box",
      "aria-label": "Default global CSS shipped with every site" });
    defaultCss.value = [
      "/* Default global CSS — shipped with every site (only the classes a page uses).",
      "   Breakpoints: mobile up to 760px, tablet 761-1024px, desktop over 1024px.",
      "   Your CSS above is emitted after this and overrides any of it. */",
      ".container { width: 100%; max-width: 1140px; margin-left: auto; margin-right: auto; padding-left: 24px; padding-right: 24px; }",
      "@media (min-width: 761px) and (max-width: 1024px) { .container { max-width: 720px; } }",
      "@media (max-width: 760px) { .container { max-width: 100%; padding-left: 16px; padding-right: 16px; } }",
      ".container-fluid { width: 100%; margin-left: auto; margin-right: auto; padding-left: 24px; padding-right: 24px; }",
      "@media (max-width: 760px) { .container-fluid { padding-left: 16px; padding-right: 16px; } }",
      ".flex-row { display: flex; flex-direction: row; flex-wrap: wrap; }",
      ".flex-col { display: flex; flex-direction: column; }",
      ".row { display: flex; flex-wrap: wrap; }",
      "/* Columns: .col-1 ... .col-12 = N/12 of the row (desktop),",
      "   .col-md-N at tablet widths, .col-sm-N at mobile widths.",
      "   Example: col-8 col-md-6 col-sm-12 */",
    ].join("\n");
    main.appendChild(card("Global custom CSS (whole website)", [
      h("p", { class: "sub", text: "Your own CSS for every page — utility classes like .flex-row / .flex-col, element rules and media queries. Saving stamps it into the layout (or every page), so compiled pages and the Builder canvas preview show the same thing. It is emitted after Kelik's CSS, so it overrides the defaults below — for example .container { max-width: 900px; }. @import, external url()s and javascript: URLs are refused." }),
      field("Custom CSS", cssBox, "Risk warning: custom CSS can hurt contrast or layout on every page. The safety check still runs before publishing, and the proof record marks this CSS unverified."),
      btn("Save global CSS", function () {
        if (!window.confirm("Risk warning: save this CSS for the whole website? It applies to every page and can hurt contrast or layout. The safety check runs before publishing.")) return;
        gs.customCss = cssBox.value;
        save(null, "Global CSS saved as a draft — it applies to every page and the Builder preview.");
      }, true),
      h("h3", { text: "Default global CSS (always shipped)" }),
      field("Default CSS", defaultCss, "Container widths: mobile full width, tablet max 720px, desktop max 1140px. Only classes a page uses are emitted."),
    ]));
  }

  /* ---------------- Menus ---------------- */
  function flatten(items, depth, out) {
    items.forEach(function (item) {
      out.push({ item: item, depth: depth });
      flatten(item.children || [], depth + 1, out);
    });
    return out;
  }
  function findList(items, parentId) {
    if (!parentId) return items;
    for (var i = 0; i < items.length; i += 1) {
      if (items[i].id === parentId) {
        if (!Array.isArray(items[i].children)) items[i].children = [];
        return items[i].children;
      }
      var found = findList(items[i].children || [], parentId);
      if (found) return found;
    }
    return null;
  }
  /* Same rules the shared menu model enforces on save (hosted
     Studio validates through it on Add; this screen must too,
     or an invalid item enters the draft and then vanishes or
     refuses the whole Apply with the menu lost on reload). */
  function menuUrlProblem(url) {
    var value = (url || "").trim();
    if (value === "") return "Give the menu item an address.";
    if (/^(javascript|vbscript|data):/i.test(value)) return "That address is not allowed in a menu.";
    if (/^(https?:\/\/|mailto:|tel:|#)/i.test(value)) return null;
    if (/^\/(?:[?#][^\s"']*)?$/.test(value)) return null; // "/" = home page
    if (/^(?:\.{0,2}\/)?[a-z0-9][a-z0-9\-._~\/]*(?:[?#][^\s"']*)?$/i.test(value) && value.indexOf("..") === -1) return null;
    return "Use a page address like about/, a full https:// address, mailto:, tel: or a #anchor.";
  }
  function menuPageKey(path) {
    return String(path || "").trim().replace(/\\/g, "/").replace(/^\.?\//, "")
      .replace(/^src\//i, "").replace(/\.kelik$/i, ".html").toLowerCase()
      .replace(/\/+$/, "").replace(/\/index\.html?$/, "").replace(/\.html?$/, "");
  }
  /* A page-address item pointing at a page that does not exist
     yet makes Apply refuse (broken-link safety check) — warn on
     Add so it never reads as "menu add nahi ho raha". */
  function missingPageNote(url) {
    var value = (url || "").trim();
    if (/^(https?:\/\/|mailto:|tel:|#)/i.test(value)) return "";
    var pathOnly = value.split(/[?#]/)[0];
    if (/\.[a-z0-9]+$/i.test(pathOnly) && !/\.(html?|kelik)$/i.test(pathOnly)) return "";
    var key = menuPageKey(pathOnly);
    if (key === "" || key === "index" || key === "home") key = "index";
    var known = (view.pages || []).some(function (p) { return menuPageKey(p.path) === key; });
    return known ? "" : " Note: “" + value + "” is not a page on this site yet — create that page first (Pages), or Apply will refuse while this menu is assigned to a location.";
  }
  function renderMenus(main) {
    var menus = draft.menus;
    if (!menus.menus.some(function (m) { return m.id === selectedMenuId; })) {
      selectedMenuId = menus.menus[0] ? menus.menus[0].id : "";
    }
    var menu = menus.menus.find(function (m) { return m.id === selectedMenuId; });
    var children = [
      h("p", { class: "sub", text: "Named menus with nested items and custom links, assigned to locations. Saving writes each assigned menu into every page (or the shared layout)." }),
      field("Menu", select(
        menus.menus.length ? menus.menus.map(function (m) { return { value: m.id, label: m.name }; })
          : [{ value: "", label: "No menus yet" }],
        selectedMenuId,
        function (v) { selectedMenuId = v; renderTab(); },
      )),
      btn("New menu", function () {
        var name = window.prompt("Menu name:");
        if (name === null) return;
        name = name.trim();
        if (name === "" || name.length > 80) {
          showMsg("bad", "Give the menu a name (up to 80 characters). Nothing was added.");
          return;
        }
        var base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "menu";
        var id = base;
        for (var n = 2; menus.menus.some(function (m) { return m.id === id; }); n += 1) id = base + "-" + n;
        menus.menus.push({ id: id, name: name, items: [] });
        selectedMenuId = id;
        renderTab();
        showMsg("ok", "Menu “" + name + "” created — add items below, assign it to a location, then click Apply menus to save it.");
      }),
    ];
    if (menu) {
      flatten(menu.items, 1, []).forEach(function (row) {
        children.push(h("div", { class: "field", style: "margin-left:" + ((row.depth - 1) * 28) + "px" }, [
          h("strong", { text: row.item.label }),
          h("span", { class: "sub", text: " " + row.item.url + " " }),
          btn("↑", function () { moveItem(menu, row.item.id, "up"); }),
          btn("↓", function () { moveItem(menu, row.item.id, "down"); }),
          btn("Indent", function () { moveItem(menu, row.item.id, "indent"); }),
          btn("Outdent", function () { moveItem(menu, row.item.id, "outdent"); }),
          btn("Remove", function () {
            menu.items = stripItem(menu.items, row.item.id);
            renderTab();
          }),
        ]));
      });
      var label = textInput("");
      var url = textInput("", { placeholder: "about/ or https://…" });
      var parent = select(
        [{ value: "", label: "Top level" }].concat(flatten(menu.items, 1, []).map(function (row) {
          return { value: row.item.id, label: new Array(row.depth).join("— ") + row.item.label };
        })),
        "", function () {},
      );
      children.push(field("New item label", label));
      children.push(field("Address", url));
      children.push(field("Under", parent));
      children.push(btn("Add item", function () {
        var labelText = label.value.trim();
        var urlText = url.value.trim();
        if (labelText === "" || labelText.length > 80) {
          showMsg("bad", "Give the menu item a label (up to 80 characters). Nothing was added — your typing is still in the boxes.");
          return;
        }
        var problem = menuUrlProblem(urlText);
        if (problem) {
          showMsg("bad", problem + " Nothing was added — your typing is still in the boxes.");
          return;
        }
        if (parent.value) {
          var parentRow = flatten(menu.items, 1, []).find(function (row) { return row.item.id === parent.value; });
          if (parentRow && parentRow.depth >= 3) {
            showMsg("bad", "Menus nest at most 3 levels deep. Nothing was added.");
            return;
          }
        }
        var list = findList(menu.items, parent.value || null);
        if (!list) {
          showMsg("bad", "That parent menu item was not found — reload and try again.");
          return;
        }
        list.push({
          id: "item-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e6),
          label: labelText, url: urlText,
          kind: /^(https?:|mailto:|tel:)/i.test(urlText) ? "custom" : "page",
          children: [],
        });
        renderTab();
        showMsg("ok", "“" + labelText + "” added to “" + menu.name + "” — click Apply menus below to save it into every page." + missingPageNote(urlText));
      }));
      children.push(btn("Delete this menu", function () {
        if (!window.confirm("Delete menu “" + menu.name + "”? Locations using it are cleared.")) return;
        draft.menus.menus = menus.menus.filter(function (m) { return m.id !== menu.id; });
        Object.keys(draft.menus.locations).forEach(function (loc) {
          if (draft.menus.locations[loc] === menu.id) draft.menus.locations[loc] = null;
        });
        renderTab();
      }));
    }
    children.push(h("h3", { text: "Locations" }));
    [["header", "Header"], ["footer", "Footer"], ["sidebar", "Sidebar"], ["mobile", "Mobile"]].forEach(function (loc) {
      children.push(field(loc[1], select(
        [{ value: "", label: "— none —" }].concat(menus.menus.map(function (m) { return { value: m.id, label: m.name }; })),
        menus.locations[loc[0]] || "",
        function (v) { menus.locations[loc[0]] = v || null; },
      )));
    });
    children.push(btn("Apply menus", function () { save(null, "Menus applied as a draft."); }, true));
    main.appendChild(card("", children));
  }
  function stripItem(items, id) {
    return items.filter(function (i) { return i.id !== id; }).map(function (i) {
      return Object.assign({}, i, { children: stripItem(i.children || [], id) });
    });
  }
  function moveItem(menu, itemId, direction) {
    var spot = null;
    (function walk(list, parent, parentList) {
      list.forEach(function (item, index) {
        if (item.id === itemId) spot = { list: list, index: index, parent: parent, parentList: parentList };
        walk(item.children || [], item, list);
      });
    })(menu.items, null, null);
    if (!spot) return;
    var list = spot.list, index = spot.index;
    if (direction === "up" && index > 0) { var a = list[index - 1]; list[index - 1] = list[index]; list[index] = a; }
    else if (direction === "down" && index < list.length - 1) { var b = list[index + 1]; list[index + 1] = list[index]; list[index] = b; }
    else if (direction === "indent" && index > 0) {
      var item = list.splice(index, 1)[0];
      list[index - 1].children.push(item);
    } else if (direction === "outdent" && spot.parent && spot.parentList) {
      var out = list.splice(index, 1)[0];
      var at = spot.parentList.findIndex(function (i) { return i.id === spot.parent.id; });
      spot.parentList.splice(at + 1, 0, out);
    }
    renderTab();
  }

  /* ---------------- Widgets ---------------- */
  var AREAS = [
    ["header-top", "Header top"], ["sidebar", "Sidebar"], ["below-content", "Below content"],
    ["footer-1", "Footer column 1"], ["footer-2", "Footer column 2"],
  ];
  function renderWidgets(main) {
    var widgets = draft.widgets[selectedArea];
    var children = [
      h("p", { class: "sub", text: "Small blocks around the page. Saving writes each area into every page (or the shared layout); an empty area is removed." }),
      field("Area", select(AREAS.map(function (a) {
        return { value: a[0], label: a[1] + " (" + draft.widgets[a[0]].length + ")" };
      }), selectedArea, function (v) { selectedArea = v; renderTab(); })),
    ];
    var typeSelect = select(
      [["text", "Text"], ["links", "Link list"], ["contact", "Contact details"], ["image", "Image"], ["menu", "Menu"]]
        .map(function (t) { return { value: t[0], label: t[1] }; }),
      "text", function () {},
    );
    children.push(field("Add widget", typeSelect));
    children.push(btn("Add", function () {
      widgets.push({
        id: "widget-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e6),
        type: typeSelect.value, title: "", body: "", links: [], phone: "", email: "",
        address: "", imageSrc: "", imageAlt: "", imageUrl: "", menuId: "",
      });
      renderTab();
    }));
    widgets.forEach(function (w, index) {
      var parts = [h("h3", { text: w.type }), field("Title", input(w.title, function (v) { w.title = v; }))];
      if (w.type === "text") {
        var body = h("textarea", { class: "input", rows: "3" });
        body.value = w.body;
        body.addEventListener("change", function () { w.body = body.value; });
        parts.push(field("Text", body));
      }
      if (w.type === "links") {
        var links = h("textarea", { class: "input", rows: "3" });
        links.value = w.links.map(function (l) { return l.label + " | " + l.url; }).join("\n");
        links.addEventListener("change", function () {
          w.links = links.value.split("\n").map(function (line) {
            var bits = line.split("|");
            return { label: (bits[0] || "").trim(), url: (bits[1] || "").trim() };
          }).filter(function (l) { return l.label || l.url; });
        });
        parts.push(field("Links (Label | address, one per line)", links));
      }
      if (w.type === "contact") {
        parts.push(field("Phone", input(w.phone, function (v) { w.phone = v; })));
        parts.push(field("Email", input(w.email, function (v) { w.email = v; })));
        parts.push(field("Address", input(w.address, function (v) { w.address = v; })));
      }
      if (w.type === "image") {
        parts.push(field("Image path/URL", input(w.imageSrc, function (v) { w.imageSrc = v; })));
        parts.push(field("Alt text", input(w.imageAlt, function (v) { w.imageAlt = v; })));
        parts.push(field("Link (optional)", input(w.imageUrl, function (v) { w.imageUrl = v; })));
      }
      if (w.type === "menu") {
        parts.push(field("Menu", select(
          [{ value: "", label: "Choose…" }].concat(draft.menus.menus.map(function (m) { return { value: m.id, label: m.name }; })),
          w.menuId, function (v) { w.menuId = v; },
        )));
      }
      parts.push(btn("↑", function () {
        if (index > 0) { var t = widgets[index - 1]; widgets[index - 1] = widgets[index]; widgets[index] = t; renderTab(); }
      }));
      parts.push(btn("↓", function () {
        if (index < widgets.length - 1) { var t = widgets[index + 1]; widgets[index + 1] = widgets[index]; widgets[index] = t; renderTab(); }
      }));
      parts.push(btn("Remove", function () {
        draft.widgets[selectedArea] = widgets.filter(function (x) { return x.id !== w.id; });
        renderTab();
      }));
      children.push(h("div", { class: "card" }, parts));
    });
    children.push(btn("Apply widgets", function () { save(null, "Widgets applied as a draft."); }, true));
    main.appendChild(card("Widget areas", children));
  }

  /* ---------------- Site settings ---------------- */
  function renderSettings(main) {
    var s = draft.settings;
    var hide = h("input", { type: "checkbox" });
    hide.checked = !!s.hideFromSearch;
    hide.addEventListener("change", function () { s.hideFromSearch = hide.checked; });
    main.appendChild(card("", [
      h("p", { class: "sub", text: "General settings for the whole website. Language and search visibility are written into every page; the homepage choice swaps the home page and redirects the old address." }),
      field("Site title", input(s.title, function (v) { s.title = v; })),
      field("Tagline", input(s.tagline, function (v) { s.tagline = v; })),
      field("Language", input(s.language, function (v) { s.language = v; })),
      field("Admin email", input(s.adminEmail, function (v) { s.adminEmail = v; })),
      field("Timezone", select(
        ["Europe/London", "Europe/Dublin", "Europe/Paris", "Europe/Berlin", "America/New_York", "America/Chicago",
         "America/Denver", "America/Los_Angeles", "Asia/Karachi", "Asia/Dubai", "Asia/Kolkata",
         "Australia/Sydney", "Pacific/Auckland", "UTC"].map(function (tz) { return { value: tz, label: tz }; }),
        s.timezone, function (v) { s.timezone = v; },
      )),
      field("Date format", select(
        [["d MMMM yyyy", "13 December 2026"], ["dd/MM/yyyy", "13/12/2026"], ["MM/dd/yyyy", "12/13/2026"], ["yyyy-MM-dd", "2026-12-13"]]
          .map(function (f) { return { value: f[0], label: f[1] }; }),
        s.dateFormat, function (v) { s.dateFormat = v; },
      )),
      field("Homepage", select(
        [{ value: "", label: "Current homepage" }].concat(view.pages.map(function (p) {
          return { value: p.file, label: p.label + " (" + cleanPath(p.path) + ")" };
        })),
        s.homepageFile, function (v) { s.homepageFile = v; },
      )),
      field("Permalink structure", select(
        [["postname", "Page name — about/"], ["date-postname", "Date + name (blog) — blog/2026/12/post/"],
         ["plain", "Plain — page-2/"]].map(function (p) { return { value: p[0], label: p[1] }; }),
        s.permalinkStructure, function (v) { s.permalinkStructure = v; },
      )),
      h("label", {}, [hide, " Hide this site from search engines"]),
      h("p", { class: "hint", text: "Risk warning: hiding asks search engines to remove every page from results. You will be asked to confirm when saving." }),
      btn("Apply settings", function () { save(null, "Settings applied as a draft."); }, true),
    ]));
  }

  /* ---------------- Links ---------------- */
  function renderLinks(main) {
    var children = [
      h("p", { class: "sub", text: "Renaming a page address rewrites internal links and records a permanent redirect. Redirects publish as static pages plus _redirects and redirects.json." }),
      h("h3", { text: "Page addresses" }),
    ];
    view.pages.forEach(function (p) {
      var slug = textInput("", { placeholder: "new-name" });
      children.push(h("div", { class: "field" }, [
        h("strong", { text: p.label }),
        h("span", { class: "sub", text: " " + cleanPath(p.path) + " " }),
        p.path === "index.html"
          ? h("span", { class: "hint", text: "Home page — always /" })
          : h("span", {}, [slug, btn("Rename + redirect", function () {
              save({ kind: "rename-page", file: p.file, slug: slug.value }, "Page renamed; old address redirects.");
            })]),
      ]));
    });
    children.push(h("h3", { text: "Redirects (" + draft.redirects.length + ")" }));
    draft.redirects.forEach(function (r) {
      children.push(h("div", { class: "field" }, [
        h("span", { text: r.from + " → " + r.to + " (" + r.status + ")" + (r.note ? " — " + r.note : "") }),
        btn("Delete", function () {
          if (!window.confirm("Delete this redirect? Old shared links will stop working.")) return;
          draft.redirects = draft.redirects.filter(function (x) { return x.id !== r.id; });
          save(null, "Redirect deleted.");
        }),
      ]));
    });
    var from = textInput("", { placeholder: "old-page/" });
    var to = textInput("", { placeholder: "new-page/" });
    var status = select(
      [["301", "301 — moved permanently"], ["302", "302 — moved temporarily"],
       ["307", "307 — temporary, keep method"], ["308", "308 — permanent, keep method"]]
        .map(function (s) { return { value: s[0], label: s[1] }; }),
      "301", function () {},
    );
    children.push(field("Old address", from));
    children.push(field("New address", to));
    children.push(field("Type", status));
    children.push(btn("Add redirect", function () {
      draft.redirects.push({
        id: "redirect-" + Date.now().toString(36),
        from: from.value, to: to.value, status: Number(status.value),
        note: "Added in Studio", createdAt: new Date().toISOString(),
      });
      save(null, "Redirect added — it publishes with the site.");
    }, true));
    main.appendChild(card("Links — permalinks & redirects", children));
  }

  /* ---------------- Shell ---------------- */
  var TABS = [
    ["library", "Sections library", renderLibrary],
    ["design", "Customizer / Global Styles", renderDesign],
    ["menus", "Menus", renderMenus],
    ["widgets", "Widgets", renderWidgets],
    ["settings", "Site settings", renderSettings],
    ["links", "Links", renderLinks],
  ];
  var tabHost = null;
  function renderTab() {
    if (!tabHost) return;
    clear(tabHost);
    var found = TABS.find(function (t) { return t[0] === tab; });
    if (found) found[2](tabHost);
  }

  function render(main, helpers) {
    H = helpers;
    // Single-screen mode: the sidebar already names this screen,
    // so no internal tab bar duplicating the nav entries.
    var single = !!helpers.initialTab;
    if (helpers.initialTab) tab = helpers.initialTab;
    clear(main);
    var found = TABS.find(function (t) { return t[0] === tab; });
    main.appendChild(h("h1", { text: helpers.heading || (found ? found[1] : "Sections library") }));
    msgBox = h("div", {}, []);
    main.appendChild(msgBox);
    if (!H.state.siteId && H.state.config.mode !== "site") {
      main.appendChild(alertBox("bad", "Choose a website first (My Sites), then come back here."));
      return;
    }
    showMsg("ok", "Loading…");
    H.siteApi("/site-tools").then(function (data) {
      if (!data || data.ok !== true) {
        showMsg("bad", (data && (data.error || data.message)) || "This screen could not be loaded.");
        return;
      }
      view = data.siteTools;
      draft = JSON.parse(JSON.stringify(view.state));
      showMsg("", "");
      if (!single) {
        // Legacy combined opening only (no nav entry does this):
        // keep the tab bar so every screen stays reachable.
        var bar = h("div", { class: "field" }, TABS.map(function (t) {
          return btn(t[1], function () { tab = t[0]; renderTab(); }, t[0] === tab);
        }));
        main.appendChild(bar);
      }
      tabHost = h("div", {}, []);
      main.appendChild(tabHost);
      renderTab();
    }).catch(function () { showMsg("bad", "Could not reach the server."); });
  }

  window.KelikSiteTools = { render: render };
})();
