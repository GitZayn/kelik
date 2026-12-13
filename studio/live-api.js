/* Kelik Live API — shared byte-identical screen for localhost
   Studio and hosted Studio (parity lock). It talks directly to
   the website owner's generated database API: content, products
   and orders live in the owner's MySQL/Postgres database, so
   edits here reach the published static site on its next fetch
   with no rebuild and no redeploy. The password is never stored;
   only the API address/email (localStorage) and the short-lived
   sign-in token (sessionStorage) are kept. */
(function () {
  "use strict";
  var LS_API = "kelik-live-api-url";
  var LS_EMAIL = "kelik-live-api-email";
  var SS_TOKEN = "kelik-live-api-token";
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (key) {
      if (key === "text") node.textContent = attrs[key];
      else if (key === "class") node.className = attrs[key];
      else if (key.indexOf("on") === 0) node.addEventListener(key.slice(2), attrs[key]);
      else node.setAttribute(key, attrs[key]);
    });
    (children || []).forEach(function (child) {
      if (child) node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
    });
    return node;
  }
  function field(label, input, hint) {
    return el("label", { class: "field" }, [
      el("span", { text: label }), input,
      hint ? el("small", { class: "sub", text: hint }) : null,
    ]);
  }
  function input(value, type, placeholder) {
    var node = el("input", { type: type || "text", placeholder: placeholder || "" });
    node.value = value || "";
    return node;
  }
  function textarea(value, rows) {
    var node = el("textarea", { rows: String(rows || 4) });
    node.value = value || "";
    return node;
  }
  function select(value, options) {
    var node = el("select", {});
    options.forEach(function (option) {
      var opt = el("option", { value: option, text: option });
      if (option === value) opt.selected = true;
      node.appendChild(opt);
    });
    return node;
  }
  function slugify(text) {
    return String(text || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }
  function money(minor) { return "£" + (Number(minor || 0) / 100).toFixed(2); }

  function render(container) {
    container.innerHTML = "";
    container.classList.add("kelik-live-api");
    if (!document.getElementById("kelik-live-api-css")) {
      var style = document.createElement("style");
      style.id = "kelik-live-api-css";
      style.textContent =
        ".kelik-live-api .card{margin:16px 0;padding:20px}" +
        ".kelik-live-api .field{display:grid;gap:6px;margin:12px 0;min-width:0}" +
        ".kelik-live-api .field>span{font-weight:600}" +
        ".kelik-live-api input,.kelik-live-api textarea,.kelik-live-api select{width:100%;max-width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #cbd5e1;border-radius:10px;font:inherit;background:#fff;color:#0f172a}" +
        ".kelik-live-api textarea{resize:vertical}" +
        ".kelik-live-api .btn{margin:6px 8px 6px 0}" +
        ".kelik-live-api .tabs{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0}" +
        ".kelik-live-api .snippet{overflow:auto;max-width:100%;box-sizing:border-box;white-space:pre-wrap;overflow-wrap:anywhere}" +
        ".kelik-live-api a{overflow-wrap:anywhere}";
      document.head.appendChild(style);
    }
    var apiUrl = "";
    var email = "";
    var token = "";
    try {
      apiUrl = localStorage.getItem(LS_API) || "";
      email = localStorage.getItem(LS_EMAIL) || "";
      token = sessionStorage.getItem(SS_TOKEN) || "";
    } catch (e) { /* private mode */ }
    var state = { content: [], products: [], orders: [], tab: "content" };
    var status = el("p", { class: "sub", role: "status", text: "" });
    var body = el("div", {});

    function base() { return apiUrl.replace(/\/+$/, ""); }
    function say(text) { status.textContent = text; }
    function request(path, options) {
      options = options || {};
      return fetch(base() + path, {
        method: options.method || "GET",
        headers: Object.assign(
          { "Content-Type": "application/json", Accept: "application/json" },
          token ? { Authorization: "Bearer " + token } : {},
        ),
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) throw new Error((data.error && data.error.message) || ("Request failed (" + res.status + ")"));
          return data;
        });
      });
    }
    function loadAll() {
      if (!token) { draw(); return Promise.resolve(); }
      say("Loading live content, products and orders…");
      return Promise.all([
        request("/admin/live/content"),
        request("/admin/live/products"),
        request("/admin/live/orders"),
      ]).then(function (all) {
        state.content = all[0].content || [];
        state.products = all[1].products || [];
        state.orders = all[2].orders || [];
        say("Connected. Changes save to your database and show on the live site without redeploying.");
        draw();
      }).catch(function (err) { say(err.message); draw(); });
    }

    function contentCard(item) {
      var slug = input(item ? item.slug : "", "text", "welcome");
      var title = input(item ? item.title : "");
      var excerpt = textarea(item ? item.excerpt : "", 2);
      var text = textarea(item ? item.body : "", 5);
      var photo = input(item ? item.photo : "", "url", "https://… or /images/…");
      var statusSelect = select(item ? item.status : "published", ["published", "draft"]);
      var save = el("button", { class: "btn", type: "button", text: item ? "Save content" : "Add content" });
      save.addEventListener("click", function () {
        var id = slugify(slug.value || title.value);
        if (!id || !title.value.trim()) { say("Content needs a slug and a title."); return; }
        request("/admin/live/content/" + encodeURIComponent(id), {
          method: "PUT",
          body: { slug: id, title: title.value.trim(), excerpt: excerpt.value, body: text.value, photo: photo.value.trim(), status: statusSelect.value },
        }).then(function () { say("Saved. The live site updates on its next visit — no redeploy."); return loadAll(); })
          .catch(function (err) { say(err.message); });
      });
      var children = [
        el("h3", { text: item ? item.title : "New content" }),
        field("Slug (used by data-kelik-live-content)", slug),
        field("Title", title), field("Excerpt", excerpt), field("Body", text),
        field("Photo address", photo), field("Status", statusSelect), save,
      ];
      if (item) {
        var del = el("button", { class: "btn btn-ghost", type: "button", text: "Delete" });
        del.addEventListener("click", function () {
          if (!window.confirm("Delete this live content item? The live site will stop showing it. This cannot be undone.")) return;
          request("/admin/live/content/" + encodeURIComponent(item.id), { method: "DELETE" })
            .then(loadAll).catch(function (err) { say(err.message); });
        });
        children.push(del);
      }
      return el("section", { class: "card" }, children);
    }

    function productCard(item) {
      var sku = input(item ? item.sku : "", "text", "lesson-1hr");
      var name = input(item ? item.name : "");
      var description = textarea(item ? item.description : "", 3);
      var price = input(item ? (item.priceMinor / 100).toFixed(2) : "", "number", "45.00");
      price.setAttribute("step", "0.01"); price.setAttribute("min", "0");
      var stock = input(item && item.stock !== null && item.stock !== undefined ? String(item.stock) : "", "number", "Blank = unlimited");
      var photo = input(item ? item.photo : "", "url", "https://… or /images/…");
      var statusSelect = select(item ? item.status : "published", ["published", "draft"]);
      var save = el("button", { class: "btn", type: "button", text: item ? "Save product" : "Add product" });
      save.addEventListener("click", function () {
        var id = sku.value.trim();
        var priceMinor = Math.round(Number(price.value) * 100);
        if (!id || !name.value.trim() || !isFinite(priceMinor) || priceMinor < 0) { say("Product needs SKU, name and a valid price."); return; }
        request("/admin/live/products/" + encodeURIComponent(id), {
          method: "PUT",
          body: {
            sku: id, name: name.value.trim(), description: description.value,
            priceMinor: priceMinor, stock: stock.value === "" ? null : Number(stock.value),
            photo: photo.value.trim(), status: statusSelect.value,
          },
        }).then(function () { say("Saved. Price/stock now live on the site — no redeploy."); return loadAll(); })
          .catch(function (err) { say(err.message); });
      });
      var children = [
        el("h3", { text: item ? item.name + " — " + money(item.priceMinor) : "New product" }),
        field("SKU", sku), field("Name", name), field("Description", description),
        field("Price (£)", price), field("Stock", stock), field("Photo address", photo),
        field("Status", statusSelect), save,
      ];
      if (item) {
        var del = el("button", { class: "btn btn-ghost", type: "button", text: "Delete" });
        del.addEventListener("click", function () {
          if (!window.confirm("Delete this live product? Customers will no longer be able to order it. This cannot be undone.")) return;
          request("/admin/live/products/" + encodeURIComponent(item.id), { method: "DELETE" })
            .then(loadAll).catch(function (err) { say(err.message); });
        });
        children.push(del);
      }
      return el("section", { class: "card" }, children);
    }

    function orderCard(order) {
      var statusSelect = select(order.status, ["pending", "confirmed", "shipped", "delivered", "cancelled"]);
      var save = el("button", { class: "btn", type: "button", text: "Update status" });
      save.addEventListener("click", function () {
        request("/admin/live/orders/" + encodeURIComponent(order.id), {
          method: "PATCH", body: { status: statusSelect.value },
        }).then(function () { say("Order status updated in your database."); return loadAll(); })
          .catch(function (err) { say(err.message); });
      });
      var lines = (order.items || []).map(function (item) {
        return item.qty + " × " + item.name + " — " + money(item.lineMinor);
      }).join("\n");
      return el("section", { class: "card" }, [
        el("h3", { text: order.customerName + " — " + money(order.totalMinor) + " (" + order.status + ")" }),
        el("p", { class: "sub", text: [order.customerEmail, order.customerPhone, order.address].filter(Boolean).join(" · ") }),
        el("pre", { class: "snippet", text: lines || "No items" }),
        field("Status", statusSelect), save,
      ]);
    }

    function draw() {
      body.innerHTML = "";
      if (!token) {
        body.appendChild(el("section", { class: "card" }, [
          el("h3", { text: "Sign in to your website database" }),
          el("p", { class: "sub", text: "Use the owner/editor login stored in your own MySQL/Postgres database. Your password is sent only to your API and is never stored here." }),
        ]));
        return;
      }
      var tabs = el("div", { class: "tabs", role: "tablist" });
      [["content", "Content"], ["products", "Products"], ["orders", "Orders"]].forEach(function (pair) {
        var btn = el("button", {
          class: "btn" + (state.tab === pair[0] ? "" : " btn-ghost"), type: "button", text: pair[1],
        });
        btn.addEventListener("click", function () { state.tab = pair[0]; draw(); });
        tabs.appendChild(btn);
      });
      body.appendChild(tabs);
      if (state.tab === "content") {
        state.content.forEach(function (item) { body.appendChild(contentCard(item)); });
        body.appendChild(contentCard(null));
      } else if (state.tab === "products") {
        state.products.forEach(function (item) { body.appendChild(productCard(item)); });
        body.appendChild(productCard(null));
      } else {
        if (!state.orders.length) body.appendChild(el("p", { class: "sub", text: "No live orders yet. Website checkout orders will appear here." }));
        state.orders.forEach(function (order) { body.appendChild(orderCard(order)); });
      }
    }

    var apiInput = input(apiUrl, "url", "https://api.example.co.uk");
    var emailInput = input(email, "email", "owner@example.co.uk");
    var passwordInput = input("", "password", "Database owner password");
    passwordInput.setAttribute("autocomplete", "current-password");
    var testBtn = el("button", { class: "btn btn-ghost", type: "button", text: "Test connection" });
    testBtn.addEventListener("click", function () {
      apiUrl = apiInput.value.trim();
      say("Testing…");
      request("/health").then(function (data) {
        say("Connected to your " + (data.backend || "database") + " API.");
      }).catch(function (err) { say("Could not reach that API: " + err.message); });
    });
    var signInBtn = el("button", { class: "btn", type: "button", text: "Sign in" });
    signInBtn.addEventListener("click", function () {
      apiUrl = apiInput.value.trim();
      email = emailInput.value.trim();
      if (!/^https:\/\//i.test(apiUrl) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(apiUrl)) {
        say("API address must be https (http only for localhost).");
        return;
      }
      say("Signing in…");
      request("/auth/login", { method: "POST", body: { email: email, password: passwordInput.value } })
        .then(function (data) {
          passwordInput.value = "";
          token = data.token || "";
          try {
            localStorage.setItem(LS_API, apiUrl);
            localStorage.setItem(LS_EMAIL, email);
            sessionStorage.setItem(SS_TOKEN, token);
          } catch (e) { /* private mode */ }
          return loadAll();
        })
        .catch(function (err) { passwordInput.value = ""; say(err.message); });
    });
    var signOutBtn = el("button", { class: "btn btn-ghost", type: "button", text: "Sign out" });
    signOutBtn.addEventListener("click", function () {
      token = "";
      try { sessionStorage.removeItem(SS_TOKEN); } catch (e) { /* ignore */ }
      say("Signed out.");
      draw();
    });

    container.appendChild(el("h2", { text: "Live API" }));
    container.appendChild(el("p", {
      class: "sub",
      text: "Content, products and orders in your own database. Edit here and the published site updates without rebuilding or redeploying. The static site reads /live/content and /live/products; checkout posts to /live/orders; orders are private to owner/editor sign-ins.",
    }));
    container.appendChild(el("section", { class: "card" }, [
      el("h3", { text: "Your database API" }),
      field("API address", apiInput, "The public address of the generated Kelik API. Put the same address in kelik.json as sql.apiUrl, then build/publish once; after that, edits here need no redeploy."),
      field("Owner/editor email", emailInput),
      field("Password", passwordInput, "Never stored in Studio."),
      testBtn, signInBtn, signOutBtn,
      el("pre", {
        class: "snippet",
        text: '"sql": { "apiUrl": "https://api.example.co.uk" }\n\nAPI environment (server only, never in the page):\nDATABASE_URL=…\nKELIK_API_SECRET=… (32+ characters)',
      }),
    ]));
    container.appendChild(status);
    container.appendChild(body);
    if (token && apiUrl) loadAll(); else draw();
  }

  window.KelikLiveApi = { render: render };
})();
