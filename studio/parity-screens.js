/**
 * Kelik Studio — growth screens: SEO, Booking, Forms, API and
 * Site health. Each screen renders a pure model from
 * lib/studio/*.js (the same code the tests cover).
 *
 * Honest scope, labelled in the UI: booking records, form
 * definitions, API keys/store and health facts persist in this
 * browser (local mode) until the owner's backend runs the same
 * models server-side. Kelik never holds keys or customer data
 * centrally, and bookings never ask for card details.
 */

import {
  applySeoToSource, buildRobotsTxt, buildSitemap, fillCanonicals, seoReport,
} from "./lib/studio/seo.js";
import {
  BOOKING_DEFAULTS, availableSlots, bookingCalendar, bookingConfirmation,
  bookingFormSource, bookingIcs, createBooking, setBookingStatus,
  upcomingBookings, validateBookingSettings,
} from "./lib/studio/booking.js";
import {
  FORM_FIELD_TYPES, formDefToSource, insertFormIntoPage, submissionToEnquiry,
  validateFormDef, validateSubmission,
} from "./lib/studio/form-builder.js";
import {
  contentApiDocs, contentStoreFromPages, createApiKey,
  handleContentApiRequest, revokeApiKey,
} from "./lib/studio/content-api.js";
import { countSecretsInSource, siteHealth } from "./lib/studio/site-health.js";
import { siteForms } from "./lib/studio/inbox.js";

function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}
function store(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* in-memory only */ }
}
const todayIso = () => new Date().toISOString().slice(0, 10);
/** Clean URL path for a page file path: index.html -> /, contact.html -> /contact/. */
const cleanPath = (path) => {
  const clean = String(path || "").replace(/^\.?\//, "").replace(/\/index\.html?$/i, "/").replace(/\.html?$/i, "/");
  if (clean === "" || clean === "index.html" || clean === "index/") return "/";
  return clean.startsWith("/") ? clean : `/${clean}`;
};

export function createParityScreens(ctx) {
  const { esc, toast, refresh, download } = ctx;
  const state = () => ctx.getState();
  const pages = () => state().pages.map((p) => ({ name: p.name, path: p.path, source: p.source }));
  const badge = (level) =>
    `<span class="inbox-status" data-status="${level === "pass" ? "done" : level === "fail" ? "new" : "replied"}">${esc(level)}</span>`;

  /* ---------------- SEO ---------------- */
  function renderSeo() {
    const panel = document.querySelector("#tab-seo");
    const origin = load("kelik-seo-origin", "");
    const report = seoReport(pages(), origin);
    const problems = report.checks.filter((c) => c.level !== "pass");
    panel.innerHTML =
      `<h3>SEO — score ${report.score}/100</h3>` +
      `<p>${report.counts.pass} checks pass · ${report.counts.warn} warnings · ${report.counts.fail} problems. ` +
      `Titles, descriptions, canonical/social tags, robots and business schema live in each page's Kelik source, so publishing ships them.</p>` +
      `<form id="seoOriginForm" class="shop-form">` +
      `<label>Site address (https) <input name="origin" type="url" value="${esc(origin)}" placeholder="https://example.co.uk"></label>` +
      `<div class="shop-actions"><button class="btn" type="submit">Save address</button>` +
      `<button class="btn" type="button" id="seoFillCanonicals">Fill missing canonical URLs</button>` +
      `<button class="btn" type="button" id="seoDownloadSitemap">Download sitemap.xml</button>` +
      `<button class="btn" type="button" id="seoDownloadRobots">Download robots.txt</button></div></form>` +
      `<p id="seoStatus" role="status"></p>` +
      (problems.length === 0
        ? `<p class="prop-empty">Every SEO check passes on every page.</p>`
        : problems.map((c) =>
            `<p class="shop-row">${badge(c.level)} <span><strong>${esc(c.page)}</strong> — ${esc(c.message)}<br><em>Fix:</em> ${esc(c.fix)}</span></p>`,
          ).join("")) +
      report.pages.map((info, i) =>
        `<div class="shop-card"><h4>${esc(info.page)} <span class="prop-empty">(${esc(cleanPath(info.path))})</span></h4>` +
        (info.schema ? `<p>Structured data: ${esc(info.schema.type)} — ${esc(info.schema.name)}</p>` : "") +
        `<form class="shop-form seo-page-form" data-page="${i}">` +
        `<label>Title (${info.title.length} chars) <input name="title" value="${esc(info.title)}"></label>` +
        `<label>Meta description (${info.description.length} chars) <textarea name="description" rows="2">${esc(info.description)}</textarea></label>` +
        `<label>Canonical URL <input name="canonical" type="url" value="${esc(info.canonical)}" placeholder="https://example.co.uk${esc(cleanPath(info.path))}"></label>` +
        `<label>Social-share image (https) <input name="ogImage" type="url" value="${esc(info.ogImage)}"></label>` +
        `<label>Search indexing <select name="robots">` +
        `<option value=""${info.robots === "" ? " selected" : ""}>Index this page (default)</option>` +
        `<option value="index,follow"${info.robots === "index,follow" ? " selected" : ""}>index, follow</option>` +
        `<option value="noindex,follow"${info.robots === "noindex,follow" ? " selected" : ""}>noindex, follow (hide from search)</option>` +
        `<option value="noindex,nofollow"${info.robots === "noindex,nofollow" ? " selected" : ""}>noindex, nofollow</option>` +
        `</select></label>` +
        `<div class="shop-actions"><button class="btn btn-primary" type="submit">Save ${esc(info.page)} SEO</button></div></form></div>`,
      ).join("");

    const status = (msg) => { panel.querySelector("#seoStatus").textContent = msg; };
    panel.querySelector("#seoOriginForm").addEventListener("submit", (event) => {
      event.preventDefault();
      store("kelik-seo-origin", event.target.origin.value.trim());
      renderSeo();
      toast("Site address saved");
    });
    panel.querySelector("#seoFillCanonicals").addEventListener("click", () => {
      try {
        const filled = fillCanonicals(pages(), load("kelik-seo-origin", ""));
        filled.forEach((page, i) => { state().pages[i].source = page.source; });
        refresh();
        renderSeo();
        status("Canonical URLs filled from your site address. Publish to make them live.");
      } catch (err) { status(err.message); }
    });
    panel.querySelector("#seoDownloadSitemap").addEventListener("click", () => {
      try { download("sitemap.xml", buildSitemap(pages(), load("kelik-seo-origin", "")), "application/xml"); }
      catch (err) { status(err.message); }
    });
    panel.querySelector("#seoDownloadRobots").addEventListener("click", () => {
      try { download("robots.txt", buildRobotsTxt(load("kelik-seo-origin", ""))); }
      catch (err) { status(err.message); }
    });
    panel.querySelectorAll(".seo-page-form").forEach((form) => {
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const index = Number(form.dataset.page);
        try {
          state().pages[index].source = applySeoToSource(state().pages[index].source, {
            title: form.title.value, description: form.description.value,
            canonical: form.canonical.value, ogImage: form.ogImage.value,
            robots: form.robots.value,
          });
          refresh();
          renderSeo();
          toast("SEO saved — publish to make it live");
        } catch (err) { status(err.message); }
      });
    });
  }

  /* ---------------- Booking ---------------- */
  function bookingSettings() {
    const saved = load("kelik-booking-settings", null);
    return saved && Array.isArray(saved.services)
      ? { ...BOOKING_DEFAULTS, ...saved }
      : { ...BOOKING_DEFAULTS, businessName: state().projectName || "" };
  }

  function renderBooking() {
    const panel = document.querySelector("#tab-booking");
    const settings = bookingSettings();
    const bookings = load("kelik-bookings", []);
    const upcoming = upcomingBookings(bookings, todayIso());
    const serviceId = renderBooking.serviceId || settings.services.find((s) => s.active)?.id || "";
    const date = renderBooking.date || todayIso();
    const slots = serviceId ? availableSlots(settings, bookings, serviceId, date) : [];
    const now = new Date();
    const cells = serviceId
      ? bookingCalendar(settings, bookings, serviceId, now.getFullYear(), now.getMonth() + 1)
      : [];
    const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

    panel.innerHTML =
      `<h3>Bookings</h3>` +
      `<p>Services, availability and appointments. Booking never asks for card details — ` +
      `take payment through your own payment link or in person. Records here are in ` +
      `<strong>local mode</strong> (this browser) until your backend runs bookings for every visitor.</p>` +
      `<p id="bookingStatus" role="status">${esc(renderBooking.status || "")}</p>` +

      `<div class="shop-card"><h4>Services</h4>` +
      (settings.services.length === 0
        ? `<p class="prop-empty">No services yet — add your first below.</p>`
        : settings.services.map((s) =>
            `<p class="shop-row"><span><strong>${esc(s.name)}</strong> · ${s.durationMinutes} min` +
            `${s.bufferMinutes ? ` + ${s.bufferMinutes} min buffer` : ""}` +
            `${s.priceLabel ? ` · ${esc(s.priceLabel)}` : ""} · ${s.capacity} place(s) per slot` +
            `${s.active ? "" : " · paused"}</span>` +
            `<button class="btn btn-small" type="button" data-toggle-service="${esc(s.id)}">${s.active ? "Pause" : "Resume"}</button></p>`,
          ).join("")) +
      `<form id="serviceForm" class="shop-form">` +
      `<label>Service name <input name="name" required placeholder="e.g. Consultation"></label>` +
      `<label>Duration (minutes) <input name="duration" type="number" min="5" value="60" required></label>` +
      `<label>Buffer after (minutes) <input name="buffer" type="number" min="0" value="0"></label>` +
      `<label>Price shown to customers (display only) <input name="price" placeholder="e.g. £45"></label>` +
      `<label>Places per slot <input name="capacity" type="number" min="1" value="1"></label>` +
      `<div class="shop-actions"><button class="btn btn-primary" type="submit">Add service</button></div></form></div>` +

      `<div class="shop-card"><h4>Availability</h4>` +
      `<p>${settings.windows.map((w) => `${dayNames[w.weekday]} ${w.start}–${w.end}`).join(" · ") || "No opening windows set."}</p>` +
      `<form id="availabilityForm" class="shop-form">` +
      `<label>Weekday <select name="weekday">${dayNames.map((d, i) => `<option value="${i}">${d}</option>`).join("")}</select></label>` +
      `<label>Opens <input name="start" type="time" value="09:00" required></label>` +
      `<label>Closes <input name="end" type="time" value="17:00" required></label>` +
      `<label>Closed dates (comma separated, e.g. 2026-12-25) <input name="blackouts" value="${esc(settings.blackoutDates.join(", "))}"></label>` +
      `<label>Minimum notice (hours) <input name="notice" type="number" min="0" value="${settings.minNoticeHours}"></label>` +
      `<label>Book ahead up to (days) <input name="advance" type="number" min="1" value="${settings.maxAdvanceDays}"></label>` +
      `<div class="shop-actions"><button class="btn" type="submit">Add window + save rules</button>` +
      `<button class="btn" type="button" id="clearWindows">Clear windows</button></div></form></div>` +

      `<div class="shop-card"><h4>Book an appointment</h4>` +
      (settings.services.some((s) => s.active)
        ? `<form id="slotForm" class="shop-form">` +
          `<label>Service <select name="service">${settings.services.filter((s) => s.active)
            .map((s) => `<option value="${esc(s.id)}"${s.id === serviceId ? " selected" : ""}>${esc(s.name)}</option>`).join("")}</select></label>` +
          `<label>Date <input name="date" type="date" value="${esc(date)}" required></label>` +
          `<div class="shop-actions"><button class="btn" type="submit">Show free times</button></div></form>` +
          (cells.length
            ? `<p class="prop-empty">This month: ${cells.filter((c) => c.inMonth && c.slots > 0)
                .map((c) => `${c.date.slice(8)} (${c.slots})`).join(" · ") || "no free days left"}</p>`
            : "") +
          (slots.length === 0
            ? `<p class="prop-empty">No free times on ${esc(date)} — try another day or widen availability.</p>`
            : `<form id="bookForm" class="shop-form">` +
              `<label>Time <select name="start">${slots.map((s) =>
                `<option value="${s.start}">${s.start}–${s.end} (${s.placesLeft} place${s.placesLeft === 1 ? "" : "s"} left)</option>`).join("")}</select></label>` +
              `<label>Customer name <input name="customerName" required></label>` +
              `<label>Email <input name="email" type="email" required></label>` +
              `<label>Phone <input name="phone" type="tel"></label>` +
              `<label>Notes <input name="notes"></label>` +
              `<label class="check-line"><input type="checkbox" name="autoConfirm" checked> Confirm immediately</label>` +
              `<div class="shop-actions"><button class="btn btn-primary" type="submit">Book it</button></div></form>`)
        : `<p class="prop-empty">Add an active service first.</p>`) +
      `</div>` +

      `<div class="shop-card"><h4>Upcoming bookings (${upcoming.length})</h4>` +
      (upcoming.length === 0
        ? `<p class="prop-empty">Nothing booked yet.</p>`
        : upcoming.map((b) =>
            `<p class="shop-row"><span><strong>${esc(b.date)} ${esc(b.start)}</strong> · ${esc(b.serviceName)} · ` +
            `${esc(b.customerName)} (${esc(b.email)}) · ${esc(b.status)} · ref ${esc(b.reference)}</span>` +
            (b.status === "pending" ? `<button class="btn btn-small" type="button" data-confirm-booking="${esc(b.id)}">Confirm</button>` : "") +
            `<button class="btn btn-small" type="button" data-ics-booking="${esc(b.id)}">Calendar file</button>` +
            `<button class="btn btn-small" type="button" data-cancel-booking="${esc(b.id)}">Cancel</button></p>`,
          ).join("")) +
      `<form id="bookingInsertForm" class="shop-form">` +
      `<label>Booking endpoint on your backend (https, optional) <input name="endpoint" type="url" placeholder="https://example.co.uk/api/bookings"></label>` +
      `<div class="shop-actions"><button class="btn" type="submit">Insert booking form on current page</button></div></form>` +
      `<p class="prop-empty">The inserted form collects booking requests on the live site. Live slot-locking for every visitor runs on your backend with this same booking model.</p></div>`;

    const saveSettings = (next) => {
      const errors = validateBookingSettings(next);
      if (errors.length) { renderBooking.status = errors.join(" "); renderBooking(); return false; }
      store("kelik-booking-settings", next);
      return true;
    };
    panel.querySelector("#serviceForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const f = event.target;
      const name = f.name.value.trim();
      const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "service";
      const next = { ...settings, services: [...settings.services, {
        id: settings.services.some((s) => s.id === id) ? `${id}-${settings.services.length + 1}` : id,
        name, durationMinutes: Number(f.duration.value), bufferMinutes: Number(f.buffer.value) || 0,
        priceLabel: f.price.value.trim(), capacity: Number(f.capacity.value) || 1,
        description: "", active: true,
      }] };
      if (saveSettings(next)) { renderBooking.status = `Service “${name}” added.`; renderBooking(); }
    });
    panel.querySelectorAll("[data-toggle-service]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const next = { ...settings, services: settings.services.map((s) =>
          s.id === btn.dataset.toggleService ? { ...s, active: !s.active } : s) };
        if (saveSettings(next)) renderBooking();
      }));
    panel.querySelector("#availabilityForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const f = event.target;
      const next = { ...settings,
        windows: [...settings.windows, { weekday: Number(f.weekday.value), start: f.start.value, end: f.end.value }],
        blackoutDates: f.blackouts.value.split(",").map((d) => d.trim()).filter(Boolean),
        minNoticeHours: Number(f.notice.value) || 0,
        maxAdvanceDays: Number(f.advance.value) || 60,
      };
      if (saveSettings(next)) { renderBooking.status = "Availability saved."; renderBooking(); }
    });
    panel.querySelector("#clearWindows").addEventListener("click", () => {
      if (saveSettings({ ...settings, windows: [] })) renderBooking();
    });
    const slotForm = panel.querySelector("#slotForm");
    if (slotForm) slotForm.addEventListener("submit", (event) => {
      event.preventDefault();
      renderBooking.serviceId = event.target.service.value;
      renderBooking.date = event.target.date.value;
      renderBooking();
    });
    const bookForm = panel.querySelector("#bookForm");
    if (bookForm) bookForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const f = event.target;
      try {
        const booking = createBooking(settings, bookings, {
          serviceId, date, start: f.start.value,
          customerName: f.customerName.value, email: f.email.value,
          phone: f.phone.value, notes: f.notes.value,
        }, { autoConfirm: f.autoConfirm.checked });
        store("kelik-bookings", [...bookings, booking]);
        const mail = bookingConfirmation(settings, booking);
        renderBooking.status = `${mail.subject}. Confirmation text ready to send to ${booking.email} (local mode — connect your mail backend to send automatically).`;
        renderBooking();
        toast("Booking saved");
      } catch (err) { renderBooking.status = err.message; renderBooking(); }
    });
    panel.querySelectorAll("[data-confirm-booking]").forEach((btn) =>
      btn.addEventListener("click", () => {
        store("kelik-bookings", setBookingStatus(bookings, btn.dataset.confirmBooking, "confirmed"));
        renderBooking();
      }));
    panel.querySelectorAll("[data-cancel-booking]").forEach((btn) =>
      btn.addEventListener("click", () => {
        if (!confirm("Cancel this booking? The customer should be told — the slot frees up immediately.")) return;
        store("kelik-bookings", setBookingStatus(bookings, btn.dataset.cancelBooking, "cancelled"));
        renderBooking();
      }));
    panel.querySelectorAll("[data-ics-booking]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const booking = bookings.find((b) => b.id === btn.dataset.icsBooking);
        if (booking) download(`${booking.reference}.ics`, bookingIcs(settings, booking), "text/calendar");
      }));
    panel.querySelector("#bookingInsertForm").addEventListener("submit", (event) => {
      event.preventDefault();
      try {
        const section = bookingFormSource(settings, event.target.endpoint.value);
        const page = state().pages[state().current];
        const lines = page.source.split("\n");
        const bodyEnd = lines.findIndex((l) => /^\s*END BODY\s*$/.test(l));
        if (bodyEnd === -1) throw new Error("This page has no BODY to insert into.");
        lines.splice(bodyEnd, 0, ...section.split("\n").map((l) => `  ${l}`));
        page.source = lines.join("\n");
        refresh();
        renderBooking.status = "Booking form inserted on the current page. Publish to make it live.";
        renderBooking();
      } catch (err) { renderBooking.status = err.message; renderBooking(); }
    });
  }
  renderBooking.status = "";

  /* ---------------- Forms ---------------- */
  function formDef() {
    return load("kelik-form-def", {
      title: "Contact us", action: "", fields: [
        { name: "Name", type: "text", required: true },
        { name: "Email", type: "email", required: true },
        { name: "Message", type: "textarea", required: true },
      ],
    });
  }

  function renderForms() {
    const panel = document.querySelector("#tab-forms");
    const def = formDef();
    const errors = validateFormDef(def);
    let source = "";
    try { source = formDefToSource(def); } catch { source = ""; }
    panel.innerHTML =
      `<h3>Form builder</h3>` +
      `<p>Build a form with the field types, conditional fields and multi-step layout you need. ` +
      `It compiles to a real Kelik form (honeypot spam trap included) and submissions land in the Inbox. ` +
      `Definitions are kept in <strong>local mode</strong> (this browser) until inserted into a page.</p>` +
      `<p id="formStatus" role="status">${esc(renderForms.status || "")}</p>` +
      `<form id="formMetaForm" class="shop-form">` +
      `<label>Form title <input name="title" value="${esc(def.title)}" required></label>` +
      `<label>Delivers to <input name="action" value="${esc(def.action)}" placeholder="https://example.co.uk/api/enquiries or web3forms"></label>` +
      `<label>Web3Forms key (only for web3forms) <input name="key" value="${esc(def.key || "")}"></label>` +
      `<label>Button label <input name="submitLabel" value="${esc(def.submitLabel || "Send")}"></label>` +
      `<div class="shop-actions"><button class="btn" type="submit">Save form settings</button></div></form>` +
      `<div class="shop-card"><h4>Fields (${def.fields.length})</h4>` +
      (def.fields.length === 0
        ? `<p class="prop-empty">No fields yet.</p>`
        : def.fields.map((f, i) =>
            `<p class="shop-row"><span><strong>${esc(f.name)}</strong> · ${esc(FORM_FIELD_TYPES.find((t) => t.id === f.type)?.label || f.type)}` +
            `${f.required ? " · required" : ""}${f.step ? ` · step “${esc(f.step)}”` : ""}` +
            `${f.showIf ? ` · shows when ${esc(f.showIf.field)} ${esc(f.showIf.operator)} ${esc(f.showIf.value || "")}` : ""}` +
            `${f.options?.length ? ` · choices: ${esc(f.options.join(", "))}` : ""}</span>` +
            `<button class="btn btn-small" type="button" data-remove-field="${i}">Remove</button></p>`,
          ).join("")) +
      `<form id="fieldForm" class="shop-form">` +
      `<label>Field name / label <input name="name" required placeholder="e.g. Phone"></label>` +
      `<label>Type <select name="type">${FORM_FIELD_TYPES.map((t) =>
        `<option value="${t.id}">${esc(t.label)}</option>`).join("")}</select></label>` +
      `<label>Choices for dropdown/tap choices (comma separated) <input name="options" placeholder="Yes, No, Maybe"></label>` +
      `<label>Step label (multi-step: give every field one, 2+ steps) <input name="step" placeholder="e.g. About you"></label>` +
      `<label>Show only when field <input name="showField" placeholder="e.g. Event type"></label>` +
      `<label>…equals <input name="showValue" placeholder="e.g. Wedding"></label>` +
      `<label class="check-line"><input type="checkbox" name="required"> Required</label>` +
      `<div class="shop-actions"><button class="btn btn-primary" type="submit">Add field</button></div></form></div>` +
      (errors.length
        ? `<p class="prop-empty">Fix before inserting: ${esc(errors.join(" "))}</p>`
        : `<p>Ready: ${def.fields.some((f) => f.step) ? "multi-step" : "single-step"} form, spam-screened, inbox-ready.</p>`) +
      `<div class="shop-actions"><button class="btn btn-primary" type="button" id="insertForm" ${errors.length ? "disabled" : ""}>Insert on current page</button></div>` +
      (source ? `<h4>Generated Kelik source</h4><pre class="snippet">${esc(source)}</pre>` : "") +
      `<div class="shop-card"><h4>Test a submission (spam check + inbox)</h4>` +
      `<form id="testSubmissionForm" class="shop-form">` +
      def.fields.map((f) =>
        `<label>${esc(f.name)} <input name="field:${esc(f.name)}"></label>`).join("") +
      `<div class="shop-actions"><button class="btn" type="submit">Run test submission</button></div></form>` +
      `<p class="prop-empty">Accepted test submissions appear in Form Inbox. Spam verdicts are dropped with the reason shown.</p></div>`;

    const saveDef = (next) => { store("kelik-form-def", next); renderForms(); };
    panel.querySelector("#formMetaForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const f = event.target;
      saveDef({ ...def, title: f.title.value.trim(), action: f.action.value.trim(),
        key: f.key.value.trim(), submitLabel: f.submitLabel.value.trim() });
    });
    panel.querySelector("#fieldForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const f = event.target;
      const field = {
        name: f.name.value.trim(), type: f.type.value, required: f.required.checked,
        options: f.options.value.split(",").map((o) => o.trim()).filter(Boolean),
        step: f.step.value.trim() || undefined,
        showIf: f.showField.value.trim()
          ? { field: f.showField.value.trim(), operator: "EQUALS", value: f.showValue.value.trim() }
          : undefined,
      };
      saveDef({ ...def, fields: [...def.fields, field] });
    });
    panel.querySelectorAll("[data-remove-field]").forEach((btn) =>
      btn.addEventListener("click", () =>
        saveDef({ ...def, fields: def.fields.filter((_, i) => i !== Number(btn.dataset.removeField)) })));
    const insertBtn = panel.querySelector("#insertForm");
    if (insertBtn) insertBtn.addEventListener("click", () => {
      try {
        const page = state().pages[state().current];
        page.source = insertFormIntoPage(page.source, def);
        refresh();
        renderForms.status = "Form inserted on the current page. Publish to make it live.";
        renderForms();
      } catch (err) { renderForms.status = err.message; renderForms(); }
    });
    panel.querySelector("#testSubmissionForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const raw = {};
      for (const field of def.fields) raw[field.name] = event.target[`field:${field.name}`]?.value ?? "";
      const result = validateSubmission(def, raw, { fillSeconds: 30 });
      if (result.spam.verdict === "spam") {
        renderForms.status = `Dropped as spam: ${result.spam.reasons.join(" ")}`;
      } else if (Object.keys(result.errors).length) {
        renderForms.status = Object.values(result.errors).join(" ");
      } else {
        const enquiry = submissionToEnquiry(def, result);
        const existing = load("kelik-enquiries-formbuilder", []);
        store("kelik-enquiries-formbuilder", [...existing, enquiry]);
        renderForms.status = result.spam.verdict === "review"
          ? `Accepted but flagged for review (${result.spam.reasons.join(" ")}) — see the Inbox.`
          : "Accepted — see it in Form Inbox.";
      }
      renderForms();
    });
  }
  renderForms.status = "";

  /* ---------------- API ---------------- */
  function renderApi() {
    const panel = document.querySelector("#tab-api");
    const keys = load("kelik-api-keys", []);
    let contentStore = load("kelik-api-store", null);
    if (!contentStore) {
      contentStore = contentStoreFromPages(state().pages);
      store("kelik-api-store", contentStore);
    }
    const origin = load("kelik-seo-origin", "");
    const base = origin ? `${origin.replace(/\/$/, "")}/api/content` : "https://example.co.uk/api/content";
    panel.innerHTML = `<div id="liveApiMount"></div><hr>` +
      `<h3>Content API</h3>` +
      `<p>Read and write site content (pages, posts, your own collections) from apps and tools. ` +
      `Keys are shown once and stored only as hashes. This screen runs the real API handler in ` +
      `<strong>local mode</strong> (this browser) so you can try every endpoint; your backend mounts ` +
      `the same handler at <code>/api/content</code> for the live site. Kelik never holds your keys or content.</p>` +
      `<p id="apiStatus" role="status">${esc(renderApi.status || "")}</p>` +
      (renderApi.newKey
        ? `<div class="shop-card"><h4>Copy this key now — it is shown once</h4>` +
          `<pre class="snippet">${esc(renderApi.newKey)}</pre>` +
          `<button class="btn btn-small" type="button" id="apiKeyDone">I have saved it</button></div>`
        : "") +
      `<div class="shop-card"><h4>API keys (${keys.filter((k) => !k.revoked).length} active)</h4>` +
      (keys.length === 0
        ? `<p class="prop-empty">No keys yet.</p>`
        : keys.map((k) =>
            `<p class="shop-row"><span><strong>${esc(k.name)}</strong> · ${esc(k.prefix)}… · ${esc(k.scopes.join(", "))}` +
            `${k.revoked ? " · revoked" : ""}${k.lastUsedAt ? ` · last used ${esc(k.lastUsedAt.slice(0, 10))}` : " · never used"}</span>` +
            (k.revoked ? "" : `<button class="btn btn-small" type="button" data-revoke-key="${esc(k.id)}">Revoke</button>`) +
            `</p>`).join("")) +
      `<form id="apiKeyForm" class="shop-form">` +
      `<label>Key name <input name="name" required placeholder="e.g. Mobile app"></label>` +
      `<label>Scope <select name="scope">` +
      `<option value="read">Read only (published content)</option>` +
      `<option value="write">Read + write</option></select></label>` +
      `<div class="shop-actions"><button class="btn btn-primary" type="submit">Create key</button></div></form></div>` +
      `<div class="shop-card"><h4>Try a request</h4>` +
      `<form id="apiTryForm" class="shop-form">` +
      `<label>Method <select name="method"><option>GET</option><option>POST</option><option>PUT</option><option>DELETE</option></select></label>` +
      `<label>Path <input name="path" value="/pages" required></label>` +
      `<label>API key <input name="key" placeholder="kelik_…" autocomplete="off"></label>` +
      `<label>JSON body (writes) <textarea name="body" rows="3" placeholder='{"title":"Spring hours","status":"published","fields":{"body":"Open 9am"}}'></textarea></label>` +
      `<div class="shop-actions"><button class="btn" type="submit">Send request</button>` +
      `<button class="btn" type="button" id="apiResetStore">Reset demo content from pages</button></div></form>` +
      (renderApi.lastResponse
        ? `<pre class="snippet">${esc(renderApi.lastResponse)}</pre>` : "") +
      `</div>` +
      `<div class="shop-actions"><button class="btn" type="button" id="apiDownloadDocs">Download API documentation</button></div>` +
      `<pre class="snippet">${esc(contentApiDocs(base))}</pre>`;

    if (window.KelikLiveApi) {
      // Automatic address from the website's own settings — the
      // owner never types an API URL here.
      let configuredApiUrl = "";
      try {
        const cfg = JSON.parse(state().files?.["kelik.json"] ?? "{}");
        if (typeof cfg?.sql?.apiUrl === "string") configuredApiUrl = cfg.sql.apiUrl;
      } catch { /* no config yet */ }
      window.KelikLiveApi.render(panel.querySelector("#liveApiMount"), { apiUrl: configuredApiUrl });
    }
    panel.querySelector("#apiKeyForm").addEventListener("submit", (event) => {
      event.preventDefault();
      try {
        const scopes = event.target.scope.value === "write"
          ? ["content:read", "content:write"] : ["content:read"];
        const { key, record } = createApiKey(event.target.name.value, scopes);
        store("kelik-api-keys", [...keys, record]);
        renderApi.newKey = key;
        renderApi.status = "Key created. Only its hash was saved.";
        renderApi();
      } catch (err) { renderApi.status = err.message; renderApi(); }
    });
    const doneBtn = panel.querySelector("#apiKeyDone");
    if (doneBtn) doneBtn.addEventListener("click", () => { renderApi.newKey = ""; renderApi(); });
    panel.querySelectorAll("[data-revoke-key]").forEach((btn) =>
      btn.addEventListener("click", () => {
        if (!confirm("Revoke this key? Anything using it stops working immediately.")) return;
        store("kelik-api-keys", revokeApiKey(keys, btn.dataset.revokeKey));
        renderApi();
      }));
    panel.querySelector("#apiTryForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const f = event.target;
      let body;
      try { body = f.body.value.trim() ? JSON.parse(f.body.value) : undefined; }
      catch { renderApi.status = "JSON body is not valid JSON."; renderApi(); return; }
      const [path, queryString] = f.path.value.split("?");
      const query = Object.fromEntries(new URLSearchParams(queryString || ""));
      const res = handleContentApiRequest(contentStore, keys, {
        method: f.method.value, path, query, body,
        headers: f.key.value.trim() ? { authorization: `Bearer ${f.key.value.trim()}` } : {},
      });
      store("kelik-api-store", res.store);
      store("kelik-api-keys", res.keys);
      renderApi.lastResponse = `${f.method.value} ${f.path.value} → ${res.status}\n${JSON.stringify(res.body, null, 2)}`;
      renderApi.status = "";
      renderApi();
    });
    panel.querySelector("#apiResetStore").addEventListener("click", () => {
      store("kelik-api-store", contentStoreFromPages(state().pages));
      renderApi.status = "Content reset from the current pages.";
      renderApi();
    });
    panel.querySelector("#apiDownloadDocs").addEventListener("click", () =>
      download("kelik-content-api.md", contentApiDocs(base), "text/markdown"));
  }
  renderApi.status = "";
  renderApi.newKey = "";
  renderApi.lastResponse = "";

  /* ---------------- Site health ---------------- */
  function renderHealth() {
    const panel = document.querySelector("#tab-health");
    const saved = load("kelik-health-facts", {});
    const origin = load("kelik-seo-origin", "");
    const domain = saved.domain || origin.replace(/^https?:\/\//, "").replace(/\/$/, "");
    const report0 = seoReport(pages(), origin);
    const forms = siteForms(state().pages);
    const facts = {
      domain,
      httpsOk: saved.httpsOk ?? null,
      sslExpiresAt: saved.sslExpiresAt || null,
      wwwRedirectOk: saved.wwwRedirectOk ?? null,
      databaseKind: load("kelik-hosted-db", "") || saved.databaseKind || "",
      databaseLastOkAt: saved.databaseLastOkAt || null,
      lastBackupAt: saved.lastBackupAt || null,
      currentVersion: ctx.compilerVersion,
      latestVersion: ctx.getLatestVersion(),
      compileErrors: ctx.compileErrors(),
      unconnectedForms: forms.filter((f) => !f.configured).length,
      seoGaps: report0.pages.filter((p) => !p.title.trim() || !p.description.trim()).length,
      sitemapReady: saved.sitemapReady ?? null,
      secretsInSource: countSecretsInSource(state().pages.map((p) => p.source)),
      accountsWithoutMfa: saved.accountsWithoutMfa ?? null,
    };
    const report = siteHealth(facts);
    const tri = (name, value) =>
      `<select name="${name}">` +
      `<option value=""${value === null ? " selected" : ""}>Not checked</option>` +
      `<option value="yes"${value === true ? " selected" : ""}>Yes</option>` +
      `<option value="no"${value === false ? " selected" : ""}>No</option></select>`;

    panel.innerHTML =
      `<h3>Site health${report.score === null ? "" : ` — score ${report.score}/100`}</h3>` +
      `<p>${esc(report.summary)} Unknown checks are never counted as passes — connect or confirm them to be sure.</p>` +
      (report.alerts.length
        ? `<div class="shop-card"><h4>Alerts</h4>` + report.alerts.map((c) =>
            `<p class="shop-row">${badge(c.level)} <span><strong>${esc(c.title)}</strong> — ${esc(c.detail)}<br><em>Fix:</em> ${esc(c.fix)}</span></p>`,
          ).join("") + `</div>`
        : `<p class="prop-empty">No alerts. Nice work.</p>`) +
      `<div class="shop-card"><h4>All checks</h4>` +
      report.checks.map((c) =>
        `<p class="shop-row">${badge(c.level)} <span><strong>${esc(c.group)} · ${esc(c.title)}</strong> — ${esc(c.detail)}${c.fix ? `<br><em>Fix:</em> ${esc(c.fix)}` : ""}</span></p>`,
      ).join("") + `</div>` +
      `<div class="shop-card"><h4>Confirm live facts</h4>` +
      `<p class="prop-empty">Studio measures pages, forms, secrets and version itself. The live-site facts below come from your hosting/backend — confirm them here so health can judge them honestly.</p>` +
      `<form id="healthForm" class="shop-form">` +
      `<label>Domain <input name="domain" value="${esc(domain)}" placeholder="example.co.uk"></label>` +
      `<label>Live site answers over HTTPS ${tri("httpsOk", facts.httpsOk)}</label>` +
      `<label>SSL certificate expiry date <input name="sslExpiresAt" type="date" value="${esc(saved.sslExpiresAt || "")}"></label>` +
      `<label>www redirects to main domain ${tri("wwwRedirectOk", facts.wwwRedirectOk)}</label>` +
      `<label>Database last connected OK <input name="databaseLastOkAt" type="date" value="${esc((saved.databaseLastOkAt || "").slice(0, 10))}"></label>` +
      `<label>Last backup / export <input name="lastBackupAt" type="date" value="${esc((saved.lastBackupAt || "").slice(0, 10))}"></label>` +
      `<label>Sitemap + robots in publish set ${tri("sitemapReady", facts.sitemapReady)}</label>` +
      `<label>Accounts without two-factor sign-in <input name="accountsWithoutMfa" type="number" min="0" value="${saved.accountsWithoutMfa ?? ""}" placeholder="leave blank if unknown"></label>` +
      `<div class="shop-actions"><button class="btn btn-primary" type="submit">Save + re-check</button>` +
      `<button class="btn" type="button" id="healthBackupNow">I exported a backup just now</button></div></form></div>`;

    const triValue = (value) => value === "yes" ? true : value === "no" ? false : null;
    panel.querySelector("#healthForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const f = event.target;
      store("kelik-health-facts", {
        domain: f.domain.value.trim(),
        httpsOk: triValue(f.httpsOk.value),
        sslExpiresAt: f.sslExpiresAt.value || null,
        wwwRedirectOk: triValue(f.wwwRedirectOk.value),
        databaseLastOkAt: f.databaseLastOkAt.value ? `${f.databaseLastOkAt.value}T12:00:00Z` : null,
        lastBackupAt: f.lastBackupAt.value ? `${f.lastBackupAt.value}T12:00:00Z` : null,
        sitemapReady: triValue(f.sitemapReady.value),
        accountsWithoutMfa: f.accountsWithoutMfa.value === "" ? null : Number(f.accountsWithoutMfa.value),
      });
      renderHealth();
      toast("Site health re-checked");
    });
    panel.querySelector("#healthBackupNow").addEventListener("click", () => {
      store("kelik-health-facts", { ...saved, lastBackupAt: new Date().toISOString() });
      renderHealth();
    });
  }

  return { renderSeo, renderBooking, renderForms, renderApi, renderHealth };
}
