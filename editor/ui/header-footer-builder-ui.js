/* Kelik Studio — Header Builder + Footer Builder UI.
   The owner designs their own header/footer: drag logo, menu,
   search, cart, social, button, text and image into columns,
   set sticky/transparent, colours, spacing and the mobile
   hamburger. Shared by hosted Studio and editor Studio. */
(function () {
  "use strict";
  var ITEMS = [
    ["logo", "Logo"], ["menu", "Menu"], ["search", "Search"], ["cart", "Cart"],
    ["social", "Social links"], ["button", "Button"], ["text", "Text"], ["image", "Image"],
    ["heading", "Heading"], ["link", "Link"], ["phone", "Phone"], ["email", "Email"],
    ["divider", "Divider"], ["spacer", "Spacer"], ["copyright", "Copyright"],
  ];
  var counter = 0;
  function uid(p) { counter += 1; return p + "-" + counter + "-" + Math.floor(Math.random() * 1e6); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function newItem(kind, siteName) {
    var base = { id: uid(kind), kind: kind, text: "", url: "", src: "", alt: "", className: "", htmlId: "", customCss: "" };
    if (kind === "logo") { base.text = siteName; base.url = "index.html"; base.alt = siteName; }
    if (kind === "menu") base.text = "Menu";
    if (kind === "search") { base.text = "Search"; base.url = "search.html"; }
    if (kind === "cart") { base.text = "Basket"; base.url = "shop.html"; }
    if (kind === "social") { base.text = "Facebook"; base.url = "https://facebook.com/"; }
    if (kind === "button") { base.text = "Get in touch"; base.url = "contact.html"; }
    if (kind === "text") base.text = "Your text here";
    if (kind === "image") base.alt = "Image";
    if (kind === "heading") base.text = "Quick links";
    if (kind === "link") { base.text = "About us"; base.url = "about.html"; }
    if (kind === "phone") { base.text = "Call 07000 000000"; base.url = "tel:+447000000000"; }
    if (kind === "email") { base.text = "hello@example.com"; base.url = "mailto:hello@example.com"; }
    if (kind === "divider") base.text = "Divider";
    if (kind === "spacer") base.text = "Spacer";
    if (kind === "copyright") base.text = "\u00a9 " + siteName + ". All rights reserved.";
    return base;
  }
  function defaultDesign(siteName) {
    return {
      version: 1,
      header: {
        columns: [
          { id: uid("col"), items: [newItem("logo", siteName)] },
          { id: uid("col"), items: [newItem("menu", siteName)] },
          { id: uid("col"), items: [newItem("button", siteName)] },
        ],
        sticky: true, transparent: false, background: "#14213D", color: "#FFFFFF",
        padding: "16px 24px", hamburgerBreakpoint: 760, hamburgerSide: "right",
        hamburgerLabel: "Menu",
      },
      footer: {
        columns: [
          { id: uid("col"), items: [newItem("logo", siteName),
            Object.assign(newItem("text", siteName), { text: "A short line about your business." })] },
          { id: uid("col"), items: [newItem("menu", siteName)] },
          { id: uid("col"), items: [
            Object.assign(newItem("text", siteName), { text: "Contact details here" }),
            newItem("social", siteName)] },
        ],
        background: "#14213D", color: "#FFFFFF", padding: "40px 24px",
        bottomText: "© " + siteName + ". All rights reserved.",
      },
    };
  }

  function mount(container, options) {
    var siteName = options.siteName || "Your site";
    var design = options.design || defaultDesign(siteName);
    var part = "header";
    var designName = options.currentDesign || "main";
    var selected = null; // {col, item}; item === -1 selects the column itself

    function partData() { return design[part]; }

    function itemLabel(item) {
      var found = ITEMS.filter(function (i) { return i[0] === item.kind; })[0];
      return (found ? found[1] : item.kind) + (item.text ? ": " + item.text : "");
    }

    function previewHtml() {
      var d = partData();
      var bg = part === "header" && d.transparent ? "transparent" : d.background;
      var cols = d.columns.map(function (col) {
        var ci0 = d.columns.indexOf(col);
        var colSel = selected && selected.col === ci0 && selected.item === -1;
        var colCss = String(col.customCss || "").replace(/[<>"']/g, "");
        return '<div data-hfb-preview-col="' + ci0 + '" role="button" tabindex="0" ' +
          'title="Click to select this column and edit its class, id and custom CSS" ' +
          (col.className ? 'class="' + esc(col.className) + '" ' : "") +
          (col.htmlId ? 'id="' + esc(col.htmlId) + '" ' : "") +
          'style="flex:1;min-width:0;cursor:pointer;' + colCss + ";" +
          (colSel ? "outline:3px solid #F59E0B;outline-offset:2px;" : "") + '">' +
          col.items.map(function (item, ii) {
          var ci = ci0;
          var isSel = selected && selected.col === ci && selected.item === ii;
          var open = '<span data-hfb-preview-item="' + ci + ":" + ii + '" role="button" tabindex="0" ' +
            'title="Click to select and edit this item" style="cursor:pointer;' +
            (isSel ? "outline:3px solid #F59E0B;outline-offset:2px;" : "") + '">';
          var close = "</span>";
          if (item.kind === "logo" && item.src) return open + '<img src="' + esc(item.src) + '" alt="' + esc(item.alt) + '" style="height:40px">' + close;
          if (item.kind === "image" && item.src) return open + '<img src="' + esc(item.src) + '" alt="' + esc(item.alt) + '" style="max-height:60px">' + close;
          if (item.kind === "menu") return open + "<span>Home&nbsp;&nbsp;About&nbsp;&nbsp;Services&nbsp;&nbsp;Contact</span>" + close;
          if (item.kind === "button") return open + '<span style="background:#0B6E4F;color:#fff;padding:8px 16px;border-radius:8px">' + esc(item.text) + "</span>" + close;
          if (item.kind === "heading") return open + "<strong>" + esc(item.text) + "</strong>" + close;
          if (item.kind === "divider") return open + '<span style="display:block;border-top:1px solid currentColor;opacity:.4;margin:8px 0"></span>' + close;
          if (item.kind === "spacer") return open + '<span style="display:block;height:24px"></span>' + close;
          if (item.kind === "link" || item.kind === "phone" || item.kind === "email") return open + "<u>" + esc(item.text) + "</u>" + close;
          return open + "<span>" + esc(item.text || item.kind) + "</span>" + close;
        }).join("<br>") + "</div>";
      }).join("");
      return '<div class="hfb-preview" style="background:' + esc(bg) + ";color:" + esc(d.color) +
        ";padding:" + esc(d.padding) + ';display:flex;gap:24px;align-items:center;border:1px solid #dcdcde;border-radius:8px">' +
        cols + "</div>" +
        (part === "header"
          ? '<p class="hint">On phones (under ' + esc(d.hamburgerBreakpoint) + 'px) the menu becomes a hamburger button (' +
            esc(d.hamburgerLabel) + ", " + esc(d.hamburgerSide) + " side). " +
            (d.sticky ? "Header sticks to the top while scrolling. " : "") +
            (d.transparent ? "Header background is transparent." : "") + "</p>"
          : (d.bottomText ? '<p class="hint">' + esc(d.bottomText) + "</p>" : ""));
    }

    function render() {
      var d = partData();
      var palette = ITEMS.map(function (i) {
        return '<button type="button" class="btn btn-small hfb-palette-item" draggable="true" data-hfb-add="' +
          i[0] + '">' + i[1] + "</button>";
      }).join(" ");
      var columns = d.columns.map(function (col, ci) {
        var items = col.items.map(function (item, ii) {
          var isSel = selected && selected.col === ci && selected.item === ii;
          return '<div class="hfb-item' + (isSel ? " hfb-selected" : "") + '" draggable="true" role="button" tabindex="0" ' +
            'aria-pressed="' + (isSel ? "true" : "false") + '" title="Click to select and edit this item" ' +
            'data-hfb-item="' + ci + ":" + ii + '" style="border:1px solid ' +
            (isSel ? "#2271b1" : "#dcdcde") + ';border-radius:6px;padding:8px;margin:6px 0;background:#fff;cursor:grab">' +
            esc(itemLabel(item)) + "</div>";
        }).join("");
        var colSel = selected && selected.col === ci && selected.item === -1;
        return '<div class="hfb-column' + (colSel ? " hfb-column-selected" : "") + '" data-hfb-col="' + ci +
          '" aria-pressed="' + (colSel ? "true" : "false") +
          '" style="flex:1;min-width:160px;border:' + (colSel ? "2px solid #2271b1" : "1px dashed #c3c4c7") +
          ';border-radius:8px;padding:10px;cursor:pointer">' +
          '<strong data-hfb-colhead="' + ci + '" role="button" tabindex="0" ' +
          'title="Click to select this column and edit its class, id and custom CSS">Column ' + (ci + 1) +
          (col.className ? " ." + esc(col.className) : "") + "</strong>" + items +
          '<p class="hint">Drag items here, or click a palette item to add it.</p>' +
          (d.columns.length > 1
            ? '<button type="button" class="btn btn-small" data-hfb-delcol="' + ci + '">Remove column</button>' : "") +
          "</div>";
      }).join("");

      var editor = "";
      if (selected && selected.item === -1 && d.columns[selected.col]) {
        var col = d.columns[selected.col];
        editor = '<div class="hfb-editor hfb-column-editor" style="border:1px solid #2271b1;border-radius:8px;padding:12px;margin-top:12px">' +
          "<strong>Edit " + part + " column " + (selected.col + 1) + "</strong>" +
          '<details class="hfb-advanced" open style="margin-top:10px"><summary><strong>Advanced</strong></summary>' +
          '<label>CSS class <input type="text" data-hfb-colfield="className" value="' + esc(col.className || "") + '" placeholder="header-col-1"></label> ' +
          '<label>ID <input type="text" data-hfb-colfield="htmlId" value="' + esc(col.htmlId || "") + '" placeholder="header-main-col"></label><br>' +
          '<label>Custom CSS for that class <textarea data-hfb-colfield="customCss" rows="3" cols="50" ' +
          'placeholder="background: #123456; padding: 8px">' + esc(col.customCss || "") + "</textarea></label>" +
          '<p class="hint">Give the column a class first — your CSS applies to that column on every page.</p></details></div>';
      } else if (selected) {
        var item = d.columns[selected.col] && d.columns[selected.col].items[selected.item];
        if (item) {
          editor = '<div class="hfb-editor" style="border:1px solid #dcdcde;border-radius:8px;padding:12px;margin-top:12px">' +
            "<strong>Edit " + esc(itemLabel(item)) + "</strong>" +
            '<label>Text <input type="text" data-hfb-field="text" value="' + esc(item.text) + '"></label> ' +
            '<label>Link address <input type="text" data-hfb-field="url" value="' + esc(item.url) + '"></label> ' +
            '<label>Image address <input type="text" data-hfb-field="src" value="' + esc(item.src) + '" placeholder="assets/logo.svg"></label> ' +
            '<label>Image description <input type="text" data-hfb-field="alt" value="' + esc(item.alt) + '"></label> ' +
            '<details class="hfb-advanced" open style="margin-top:10px"><summary><strong>Advanced</strong></summary>' +
            '<label>CSS class <input type="text" data-hfb-field="className" value="' + esc(item.className || "") + '" placeholder="my-logo"></label> ' +
            '<label>ID <input type="text" data-hfb-field="htmlId" value="' + esc(item.htmlId || "") + '" placeholder="site-logo"></label><br>' +
            '<label>Custom CSS for that class <textarea data-hfb-field="customCss" rows="3" cols="50" ' +
            'placeholder="color: #123456; padding: 8px">' + esc(item.customCss || "") + "</textarea></label>" +
            '<p class="hint">Give the item a class first — your CSS applies to that class on every page.</p></details>' +
            '<button type="button" class="btn btn-small" data-hfb-delitem>Remove item</button></div>';
        }
      }

      var settings = "";
      if (part === "header") {
        settings =
          '<label><input type="checkbox" data-hfb-set="sticky"' + (d.sticky ? " checked" : "") + "> Sticky header (stays at top)</label> " +
          '<label><input type="checkbox" data-hfb-set="transparent"' + (d.transparent ? " checked" : "") + "> Transparent background</label><br>" +
          '<label>Background <input type="color" data-hfb-set="background" value="' + esc(d.background) + '"></label> ' +
          '<label>Text colour <input type="color" data-hfb-set="color" value="' + esc(d.color) + '"></label> ' +
          '<label>Spacing <input type="text" data-hfb-set="padding" value="' + esc(d.padding) + '"></label><br>' +
          '<label>Mobile menu under <input type="number" min="320" max="1600" data-hfb-set="hamburgerBreakpoint" value="' + esc(d.hamburgerBreakpoint) + '"> px</label> ' +
          '<label>Hamburger side <select data-hfb-set="hamburgerSide">' +
          '<option value="right"' + (d.hamburgerSide === "right" ? " selected" : "") + ">Right</option>" +
          '<option value="left"' + (d.hamburgerSide === "left" ? " selected" : "") + ">Left</option></select></label> " +
          '<label>Hamburger label <input type="text" data-hfb-set="hamburgerLabel" value="' + esc(d.hamburgerLabel) + '"></label>';
      } else {
        settings =
          '<label>Background <input type="color" data-hfb-set="background" value="' + esc(d.background) + '"></label> ' +
          '<label>Text colour <input type="color" data-hfb-set="color" value="' + esc(d.color) + '"></label> ' +
          '<label>Spacing <input type="text" data-hfb-set="padding" value="' + esc(d.padding) + '"></label><br>' +
          '<label>Bottom line <input type="text" data-hfb-set="bottomText" value="' + esc(d.bottomText) + '" size="50"></label>';
      }

      var library = options.library || [{ name: "main", isDefault: true }];
      var libraryBar =
        '<div class="hfb-library" style="border:1px solid #dcdcde;border-radius:8px;padding:12px;margin:12px 0">' +
        "<strong>Header/footer library</strong> " +
        '<label>Design <select data-hfb-design>' +
        library.map(function (d) {
          return '<option value="' + esc(d.name) + '"' + (d.name === designName ? " selected" : "") + ">" +
            esc(d.name) + (d.isDefault || d.name === "main" ? " (default)" : "") + "</option>";
        }).join("") + "</select></label> " +
        '<button type="button" class="btn btn-small" data-hfb-newdesign>New design</button>' +
        '<p class="hint">Make as many header/footer designs as you like. The default design is used on every page unless a page is assigned another design below.</p>' +
        ((options.pages && options.pages.length)
          ? "<strong>Use on each page</strong>" + options.pages.map(function (pg) {
              return '<div><label>' + esc(pg.label || pg.file) + ' <select data-hfb-assign="' + esc(pg.file) + '">' +
                '<option value=""' + (!pg.layout ? " selected" : "") + ">Default design</option>" +
                library.filter(function (d) { return d.name !== "main"; }).map(function (d) {
                  return '<option value="' + esc(d.name) + '"' + (pg.layout === d.name ? " selected" : "") + ">" + esc(d.name) + "</option>";
                }).join("") + "</select></label></div>";
            }).join("")
          : "") +
        "</div>";
      container.innerHTML =
        "<h3>Header &amp; Footer Builder</h3>" + libraryBar +
        "<p>Design your own header and footer — whatever design you want. Drag items into columns, " +
        "click an item or a column — in the columns or in the preview — to select and edit it, including its class, id and custom CSS under Advanced. Your design appears on every page automatically. " +
        "Your theme's header/footer is only the starting point.</p>" +
        '<div role="tablist">' +
        '<button type="button" class="btn' + (part === "header" ? " btn-primary" : "") + '" data-hfb-part="header">Header Builder</button> ' +
        '<button type="button" class="btn' + (part === "footer" ? " btn-primary" : "") + '" data-hfb-part="footer">Footer Builder</button></div>' +
        "<h4>Add to " + part + "</h4><div>" + palette + "</div>" +
        '<div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:12px">' + columns + "</div>" +
        (d.columns.length < 4
          ? '<button type="button" class="btn btn-small" data-hfb-addcol>Add column</button>' : "") +
        editor +
        "<h4>" + (part === "header" ? "Header" : "Footer") + " settings</h4><div>" + settings + "</div>" +
        "<h4>Preview</h4>" + previewHtml() +
        '<div style="margin-top:12px"><button type="button" class="btn btn-primary" data-hfb-save>Save header &amp; footer design</button> ' +
        '<span data-hfb-status role="status"></span></div>';

      wire();
    }

    function wire() {
      var designSel = container.querySelector("[data-hfb-design]");
      if (designSel) designSel.onchange = function () {
        designName = designSel.value;
        if (options.onSelectDesign) options.onSelectDesign(designName);
        render();
      };
      var newDesign = container.querySelector("[data-hfb-newdesign]");
      if (newDesign) newDesign.onclick = function () {
        var name = prompt("Name for the new header/footer design (for example: landing):", "");
        if (!name) return;
        designName = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "main";
        if (options.onNewDesign) options.onNewDesign(designName);
        render();
      };
      container.querySelectorAll("[data-hfb-assign]").forEach(function (sel) {
        sel.onchange = function () {
          var file = sel.getAttribute("data-hfb-assign");
          var layout = sel.value || null;
          (options.pages || []).forEach(function (pg) { if (pg.file === file) pg.layout = layout; });
          if (options.onAssign) {
            Promise.resolve(options.onAssign(file, layout)).catch(function (err) {
              alert("Not assigned: " + (err && err.message ? err.message : err));
            });
          }
        };
      });
      container.querySelectorAll("[data-hfb-part]").forEach(function (btn) {
        btn.onclick = function () { part = btn.getAttribute("data-hfb-part"); selected = null; render(); };
      });
      container.querySelectorAll("[data-hfb-add]").forEach(function (btn) {
        var kind = btn.getAttribute("data-hfb-add");
        btn.onclick = function () {
          var d = partData();
          var col = selected ? selected.col : d.columns.length - 1;
          d.columns[col].items.push(newItem(kind, siteName));
          selected = { col: col, item: d.columns[col].items.length - 1 };
          render();
        };
        btn.ondragstart = function (e) {
          e.dataTransfer.setData("text/hfb-new", kind);
        };
      });
      function selectItem(ci, ii) {
        if (selected && selected.col === ci && selected.item === ii) return;
        selected = { col: ci, item: ii };
        render();
        var ed = container.querySelector(".hfb-editor");
        if (ed) ed.scrollIntoView({ block: "nearest" });
      }
      container.querySelectorAll("[data-hfb-item]").forEach(function (el) {
        var parts = el.getAttribute("data-hfb-item").split(":");
        // pointerup, not click alone: draggable elements swallow
        // click in some browsers, which made items feel
        // unclickable. Selecting on pointerup keeps drag working
        // (a real drag never fires pointerup on the item).
        el.onpointerup = function () { selectItem(Number(parts[0]), Number(parts[1])); };
        el.onclick = function () { selectItem(Number(parts[0]), Number(parts[1])); };
        el.onkeydown = function (e) {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectItem(Number(parts[0]), Number(parts[1])); }
        };
        el.ondragstart = function (e) {
          e.dataTransfer.setData("text/hfb-move", el.getAttribute("data-hfb-item"));
        };
      });
      function selectColumn(ci) {
        if (selected && selected.col === ci && selected.item === -1) return;
        selected = { col: ci, item: -1 };
        render();
        var ed = container.querySelector(".hfb-column-editor");
        if (ed) ed.scrollIntoView({ block: "nearest" });
      }
      function wirePreview() {
        container.querySelectorAll("[data-hfb-preview-col]").forEach(function (el) {
          var ci = Number(el.getAttribute("data-hfb-preview-col"));
          el.onclick = function () { selectColumn(ci); };
          el.onkeydown = function (e) {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectColumn(ci); }
          };
        });
        container.querySelectorAll("[data-hfb-preview-item]").forEach(function (el) {
          var parts = el.getAttribute("data-hfb-preview-item").split(":");
          el.onclick = function (e) { e.stopPropagation(); selectItem(Number(parts[0]), Number(parts[1])); };
          el.onkeydown = function (e) {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectItem(Number(parts[0]), Number(parts[1])); }
          };
        });
      }
      wirePreview();
      container.querySelectorAll("[data-hfb-colhead]").forEach(function (el) {
        var ci = Number(el.getAttribute("data-hfb-colhead"));
        el.onpointerup = function (e) { e.stopPropagation(); selectColumn(ci); };
        el.onclick = function (e) { e.stopPropagation(); selectColumn(ci); };
        el.onkeydown = function (e) {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectColumn(ci); }
        };
      });
      container.querySelectorAll("[data-hfb-col]").forEach(function (el) {
        var ci = Number(el.getAttribute("data-hfb-col"));
        el.onclick = function (e) {
          // Clicking the column box itself (not an item/button in
          // it) selects the column for class/id/custom CSS.
          if (e.target === el || e.target.classList.contains("hint")) selectColumn(ci);
        };
        el.ondragover = function (e) { e.preventDefault(); };
        el.ondrop = function (e) {
          e.preventDefault();
          var d = partData();
          var fresh = e.dataTransfer.getData("text/hfb-new");
          var move = e.dataTransfer.getData("text/hfb-move");
          if (fresh) {
            d.columns[ci].items.push(newItem(fresh, siteName));
            selected = { col: ci, item: d.columns[ci].items.length - 1 };
          } else if (move) {
            var p = move.split(":");
            var item = d.columns[Number(p[0])].items.splice(Number(p[1]), 1)[0];
            if (item) {
              d.columns[ci].items.push(item);
              selected = { col: ci, item: d.columns[ci].items.length - 1 };
            }
          }
          render();
        };
      });
      var addCol = container.querySelector("[data-hfb-addcol]");
      if (addCol) addCol.onclick = function () {
        partData().columns.push({ id: uid("col"), items: [], className: "", htmlId: "", customCss: "" });
        selected = { col: partData().columns.length - 1, item: -1 };
        render();
      };
      container.querySelectorAll("[data-hfb-delcol]").forEach(function (btn) {
        btn.onclick = function () {
          if (!confirm("Risk warning: remove this column and everything in it from your " + part + "?")) return;
          partData().columns.splice(Number(btn.getAttribute("data-hfb-delcol")), 1);
          selected = null;
          render();
        };
      });
      container.querySelectorAll("[data-hfb-field]").forEach(function (input) {
        input.oninput = function () {
          var item = partData().columns[selected.col].items[selected.item];
          item[input.getAttribute("data-hfb-field")] = input.value;
          var preview = container.querySelector(".hfb-preview");
          if (preview) {
            var holder = document.createElement("div");
            holder.innerHTML = previewHtml();
            preview.replaceWith(holder.firstChild);
            wirePreview();
          }
        };
      });
      container.querySelectorAll("[data-hfb-colfield]").forEach(function (input) {
        input.oninput = function () {
          var col = partData().columns[selected.col];
          col[input.getAttribute("data-hfb-colfield")] = input.value;
          var preview = container.querySelector(".hfb-preview");
          if (preview) {
            var holder = document.createElement("div");
            holder.innerHTML = previewHtml();
            preview.replaceWith(holder.firstChild);
            wirePreview();
          }
        };
      });
      var del = container.querySelector("[data-hfb-delitem]");
      if (del) del.onclick = function () {
        if (!confirm("Risk warning: remove this item from your " + part + "?")) return;
        partData().columns[selected.col].items.splice(selected.item, 1);
        selected = null;
        render();
      };
      container.querySelectorAll("[data-hfb-set]").forEach(function (input) {
        input.onchange = function () {
          var key = input.getAttribute("data-hfb-set");
          var d = partData();
          if (input.type === "checkbox") d[key] = input.checked;
          else if (key === "hamburgerBreakpoint") d[key] = Number(input.value) || 760;
          else d[key] = input.value;
          render();
        };
      });
      var save = container.querySelector("[data-hfb-save]");
      save.onclick = function () {
        var status = container.querySelector("[data-hfb-status]");
        status.textContent = "Saving…";
        Promise.resolve(options.onSave(JSON.parse(JSON.stringify(design)), designName))
          .then(function () { status.textContent = "Saved — your header and footer design now applies to every page. Publish to make it live."; })
          .catch(function (err) { status.textContent = "Not saved: " + (err && err.message ? err.message : err); });
      };
    }

    render();
    return {
      getDesign: function () { return design; },
      getDesignName: function () { return designName; },
    };
  }

  window.KelikHeaderFooterBuilder = { mount: mount, defaultDesign: defaultDesign };
})();
