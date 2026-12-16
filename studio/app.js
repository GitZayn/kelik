/**
 * Kelik Studio — the visual editor UI.
 *
 * Studio edits Kelik source through the pure studio-core model
 * (parse → mutate → print), previews the compiled HTML in an iframe,
 * and drives the engine loop (brief → generate → repair → QA →
 * deploy plan) entirely in the browser. State persists in
 * localStorage; the built-in demo project loads on first open so
 * Studio works offline with no setup.
 */

import {
  DESIGN_PALETTES,
  DESIGN_PAGE_FOCUS,
  DESIGN_STYLES,
  PACKS,
  blankPageSource,
  buildProject,
  deployPlan,
  deserializeProject,
  generateSite,
  listDataTables,
  repairProjectFiles,
  verifyDocument,
  COMPILER_VERSION,
  shopItemsFromSource,
  skuFromName,
  teamCan,
  formatMoney,
  inviteTeamMember,
  searchOrders,
  setOrderStatusWithEmail,
  addOrderNoteInStudio,
  refundOrderInStudio,
  setRefundStatusInStudio,
  studioCustomers,
  updateCustomerNote,
  studioSalesReport,
  salesReportCsv,
  moderateReview,
  reviewAggregate,
  dueAbandonedCarts,
  abandonedReminderMessage,
  upsertProductInSource,
  deleteProductFromSource,
  upsertDiscountInSource,
  deleteDiscountFromSource,
  validateSmtpSettings,
  smtpEnvBlock,
  testEmailMessage,
  sendMailViaBackend,
  fetchLatestVersion,
  updateStatus,
  domainDnsRecords,
  normaliseDomain,
  isValidDomain,
  checkPropagation,
  applyHeadFooterToSource,
  applyHeaderFooterDesign,
  assignLayoutToPage,
  pageLayoutAssignment,
  headFooterFromSource,
  layoutFromDesign,
  validateHeadFooterData,
  validateHeaderFooterDesign,
  applyBadgeToSource,
  applyThemeStructureToSource,
  themeGlobalStyles,
  badgeFromSource,
  STUDIO_ROLES,
  ROLE_LABELS,
  capabilitiesFor,
  commentCounts,
  emptyCommentStore,
  listComments,
  moderateComments,
  updateCommentSettings,
  listSections,
  setSectionText,
  cleanPagePath,
  pageOutputPath,
  parseCommentsFile,
  serialiseComments,
  submitComment,
  listCategories,
  searchMedia,
  buildSiteBundle,
  planSiteImport,
  siteBundleFromZip,
  siteBundleToZip,
} from "./lib/index.js";
import {
  ENQUIRY_STATUSES,
  enquiryCounts,
  enquirySourceLabel,
  fetchEnquiries,
  formInbox,
  normaliseEnquiry,
  setEnquiryStatus,
  siteForms,
} from "./lib/studio/inbox.js";
import {
  addVersion,
  createVersionSnapshot,
  listVersions,
  planRollback,
  versionLabel,
} from "./lib/studio/versions.js";
import { createBuilder } from "./builder.js";
import { createParityScreens } from "./parity-screens.js";
import { createRemainingScreens } from "./parity-remaining.js";

/* ------------------------------------------------------------------ */
/* Built-in demo project                                               */
/* ------------------------------------------------------------------ */

const DEMO_HOME = `PAGE "Bloom & Co. Florist — Home"
  HEAD
    TITLE "Bloom & Co. Florist | Flowers in Leeds"
    DESCRIPTION "Fresh bouquets, wedding flowers and weekly subscriptions from Bloom & Co. Florist in Leeds. Same-day local delivery."
    LANGUAGE "English"
  END HEAD
  STYLE
    BACKGROUND "#FFFFFF"
    COLOR "#1F2937"
    SIZE "17px"
    WIDTH "1100px"
    BUTTON
      BACKGROUND "#0B6E4F"
      COLOR "#FFFFFF"
      RADIUS "999px"
    END BUTTON
    LINK
      COLOR "#0B6E4F"
    END LINK
  END STYLE
  BODY
    HEADER
      TEXT "Bloom & Co. Florist"
      NAV
        LINK
          TEXT "Home"
          URL "/"
          ACTIVE TRUE
        END LINK
        LINK
          TEXT "Contact"
          URL "/contact/"
        END LINK
      END NAV
    END HEADER
    SECTION
      BACKGROUND "#14532D"
      COLOR "#FFFFFF"
      PADDING "72px 24px"
      ALIGN "center"
      TEXT "Fresh flowers, made to order"
      H1 "Flowers that say it properly"
      P "Hand-tied bouquets, wedding flowers and weekly subscriptions from our Leeds studio — made fresh the morning they leave."
      LINK
        TEXT "Order flowers"
        URL "/contact/"
        BACKGROUND "#F59E0B"
        COLOR "#1A1A1A"
        PADDING "14px 28px"
      END LINK
    END SECTION
    SECTION
      PADDING "56px 24px"
      H2 "Why order from us"
      P "Small studio, big care — every order is made by the florist who takes it."
      COLUMNS
        DIV
          BACKGROUND "#F5F8FC"
          BORDER "1px solid #D9E2EC"
          RADIUS "16px"
          PADDING "24px"
          H3 "Same-day local delivery"
          P "Order by 1pm and your flowers arrive the same day across Leeds."
        END DIV
        DIV
          BACKGROUND "#F5F8FC"
          BORDER "1px solid #D9E2EC"
          RADIUS "16px"
          PADDING "24px"
          H3 "Wedding specialists"
          P "Bouquets, buttonholes and venue flowers planned with you, stem by stem."
        END DIV
        DIV
          BACKGROUND "#F5F8FC"
          BORDER "1px solid #D9E2EC"
          RADIUS "16px"
          PADDING "24px"
          H3 "Weekly subscriptions"
          P "Fresh stems for homes and businesses, from £25 a week. Pause any time."
        END DIV
      END COLUMNS
    END SECTION
    SECTION
      BACKGROUND "#F5F8FC"
      PADDING "56px 24px"
      H2 "What customers say"
      COLUMNS
        DIV
          BACKGROUND "#FFFFFF"
          RADIUS "16px"
          PADDING "24px"
          P "\\"The bouquet was stunning — my mum cried happy tears. Delivered within three hours.\\""
          TEXT "— Priya S."
        END DIV
        DIV
          BACKGROUND "#FFFFFF"
          RADIUS "16px"
          PADDING "24px"
          P "\\"They did our whole wedding. Calm, clear and the flowers were perfect all day.\\""
          TEXT "— Tom and Ellie"
        END DIV
        DIV
          BACKGROUND "#FFFFFF"
          RADIUS "16px"
          PADDING "24px"
          P "\\"Our office subscription gets compliments every single week.\\""
          TEXT "— Northgate Dental"
        END DIV
      END COLUMNS
    END SECTION
    SECTION
      PADDING "56px 24px"
      H2 "Common questions"
      ACCORDION
        ITEM "Do you deliver today?"
          P "Yes — order by 1pm for same-day delivery across Leeds. Later orders arrive the next morning."
        END ITEM
        ITEM "Can I choose the colours?"
          P "Of course. Tell us the palette and the occasion and we will build the bouquet around both."
        END ITEM
        ITEM "How do subscriptions work?"
          P "Pick a size and a day. We deliver fresh stems weekly and you can pause or cancel any time."
        END ITEM
      END ACCORDION
    END SECTION
    SECTION
      BACKGROUND "#0B6E4F"
      COLOR "#FFFFFF"
      PADDING "48px 24px"
      ALIGN "center"
      H2 "Need flowers today?"
      P "Send an enquiry and we will reply within one working hour."
      LINK
        TEXT "Contact us"
        URL "/contact/"
        BACKGROUND "#FFFFFF"
        COLOR "#0B6E4F"
        PADDING "14px 28px"
      END LINK
    END SECTION
    FOOTER
      BACKGROUND "#14213D"
      COLOR "#FFFFFF"
      PADDING "40px 24px"
      COLUMNS
        DIV
          H3 "Bloom & Co. Florist"
          P "Fresh flowers made to order in Leeds."
        END DIV
        DIV
          H3 "Pages"
          LINK
            TEXT "Home"
            URL "/"
            COLOR "#DCEAFF"
          END LINK
          LINK
            TEXT "Contact"
            URL "/contact/"
            COLOR "#DCEAFF"
          END LINK
        END DIV
        DIV
          H3 "Contact"
          P "Call us to order or ask a question."
          P "hello@bloomandco.example"
        END DIV
      END COLUMNS
      P "© 2026 Bloom & Co. Florist. All rights reserved."
    END FOOTER
  END BODY
END PAGE
`;

const DEMO_CONTACT = `PAGE "Bloom & Co. Florist — Contact"
  HEAD
    TITLE "Contact | Bloom & Co. Florist"
    DESCRIPTION "Send Bloom & Co. Florist an enquiry about bouquets, weddings and subscriptions. Opening hours and studio address."
    LANGUAGE "English"
  END HEAD
  DATA "enquiries" GITHUB "bloomco/demo-site"
    FIELD "name" TEXT REQUIRED
    FIELD "email" EMAIL PRIVATE REQUIRED
    FIELD "phone" TEL
    FIELD "message" TEXT
    REPO "private"
    SUBMIT "pr"
  END DATA
  BODY
    SECTION
      PADDING "56px 24px"
      H1 "Contact us"
      P "Tell us what you are planning — a bouquet, a wedding, a subscription — and we will reply within one working hour."
      TEXT "Prefer to talk? Call +44 7123 456789."
    END SECTION
    DATAFORM "enquiries"
      TITLE "Send an enquiry"
      BUTTON "Send enquiry"
    END DATAFORM
    SECTION
      PADDING "40px 24px"
      H2 "Opening hours"
      P "Monday to Saturday, 9am to 5:30pm. Closed Sundays — collections resume Monday morning."
    END SECTION
    SECTION
      PADDING "40px 24px"
      H2 "Visit the studio"
      P "Bloom & Co. Florist, 14 Kirkgate, Leeds. Collections are ready from 10am on your chosen day."
    END SECTION
  END BODY
END PAGE
`;

function demoState() {
  return {
    projectName: "Bloom & Co. Florist",
    siteTools: {
      settings: {
        title: "Bloom & Co. Florist",
        tagline: "Fresh flowers made to order in Leeds.",
        adminEmail: "hello@bloomandco.example",
      },
      globalStyles: {
        identity: {
          title: "Bloom & Co. Florist",
          tagline: "Fresh flowers made to order in Leeds.",
          logo: "", logoAlt: "",
        },
      },
    },
    pages: [
      { name: "Home", file: "index.kelik", path: "index.html", source: DEMO_HOME },
      { name: "Contact", file: "contact.kelik", path: "contact.html", source: DEMO_CONTACT },
    ],
    files: {},
    current: 0,
    breakpoint: "desktop",
    role: "public",
    selected: 1,
    propTarget: "base",
  };
}

/* ------------------------------------------------------------------ */
/* State + persistence                                                 */
/* ------------------------------------------------------------------ */

const STORAGE_KEY = "kelik-studio-v1";

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return demoState();
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.pages) || parsed.pages.length === 0) return demoState();
    const merged = { ...demoState(), ...parsed };
    /* Site settings / Customizer identity must never sit blank
     * while the project has a name: fill only the blanks from
     * the project name and the contact details already on the
     * pages. Anything the owner typed is kept exactly. */
    const tools = merged.siteTools && typeof merged.siteTools === "object" ? merged.siteTools : {};
    const settings = tools.settings && typeof tools.settings === "object" ? tools.settings : {};
    const globalStyles = tools.globalStyles && typeof tools.globalStyles === "object" ? tools.globalStyles : {};
    const identity = globalStyles.identity && typeof globalStyles.identity === "object" ? globalStyles.identity : {};
    const pageText = merged.pages.map((page) => page.source || "").join("\n");
    const foundEmail = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.exec(pageText)?.[0] || "";
    merged.siteTools = {
      ...tools,
      settings: {
        ...settings,
        title: String(settings.title || "").trim() || merged.projectName || "",
        tagline: String(settings.tagline || "").trim() || String(identity.tagline || "").trim(),
        adminEmail: String(settings.adminEmail || "").trim() || foundEmail,
      },
      globalStyles: {
        ...globalStyles,
        identity: {
          ...identity,
          title: String(identity.title || "").trim() || merged.projectName || "",
          tagline: String(identity.tagline || "").trim() || String(settings.tagline || "").trim(),
        },
      },
    };
    return merged;
  } catch {
    return demoState();
  }
}

let state = loadState();
let lastBuild = null;
let lastDiagnostics = [];
let lastHtml = null;
let repairSummary = null;
let generatedTodos = [];

const $ = (selector) => document.querySelector(selector);
const els = {
  projectName: $("#projectName"),
  pageSelect: $("#pageSelect"),
  pageRename: $("#pageRename"),
  pageRenameSave: $("#pageRenameSave"),
  roleSelect: $("#roleSelect"),
  roleBanner: $("#roleBanner"),
  palette: $("#palette"),
  sectionList: $("#sectionList"),
  preview: $("#preview"),
  previewWrap: $("#previewWrap"),
  previewTitle: $("#previewTitle"),
  compileStatus: $("#compileStatus"),
  propPanel: $("#propPanel"),
  builderBar: $("#builderBar"),
  toast: $("#toast"),
  sourceEditor: $("#sourceEditor"),
  briefModal: $("#briefModal"),
  briefForm: $("#briefForm"),
  briefErrors: $("#briefErrors"),
  briefType: $("#briefType"),
};

/* Canvas stage: the preview iframe keeps its true device width
   (1280/768/390) and is scaled to fit the canvas, so the whole
   page width is visible — never squashed by max-width:100% into
   the centre panel or clipped by flex centring. The wrap scrolls
   when zoomed past fit; the page itself scrolls inside the
   iframe, so the full height is reachable too. */
const CANVAS_WIDTHS = { desktop: 1280, tablet: 768, mobile: 390 };
let canvasZoom = "fit"; // "fit" (full page width visible) or a scale like 1 = 100%
let canvasScale = 1;
const canvasStage = document.createElement("div");
canvasStage.className = "canvas-stage";
els.previewWrap.appendChild(canvasStage);
canvasStage.appendChild(els.preview);
const zoomGroup = document.createElement("div");
zoomGroup.className = "segmented canvas-zoom";
zoomGroup.setAttribute("role", "group");
zoomGroup.setAttribute("aria-label", "Canvas zoom");
zoomGroup.innerHTML =
  '<button class="seg-btn" type="button" data-zoom="out" aria-label="Zoom out" title="Zoom out">\u2212</button>' +
  '<button class="seg-btn canvas-zoom-label" type="button" data-zoom="fit" aria-label="Canvas zoom — click to fit the whole page width, or 100%">Fit</button>' +
  '<button class="seg-btn" type="button" data-zoom="in" aria-label="Zoom in" title="Zoom in">+</button>' +
  '<button class="seg-btn" type="button" data-zoom="100" aria-label="Zoom to 100% (true size, canvas scrolls)" title="True size — the canvas scrolls sideways">100%</button>';
document.querySelector(".preview-toolbar")?.appendChild(zoomGroup);
const zoomLabelBtn = zoomGroup.querySelector('[data-zoom="fit"]');
function layoutCanvas() {
  const wrap = els.previewWrap;
  if (!wrap.clientWidth) return;
  const cs = getComputedStyle(wrap);
  const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
  const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  const availW = Math.max(200, wrap.clientWidth - padX);
  const availH = Math.max(240, wrap.clientHeight - padY);
  const w = CANVAS_WIDTHS[state.breakpoint] ?? 1280;
  canvasScale = canvasZoom === "fit" ? Math.min(1, availW / w) : canvasZoom;
  const logicalH = Math.round(Math.max(480, Math.min(1400, availH / canvasScale)));
  els.preview.style.width = `${w}px`;
  els.preview.style.height = `${logicalH}px`;
  els.preview.style.maxWidth = "none";
  els.preview.style.transform = `scale(${canvasScale})`;
  const stageW = Math.round(w * canvasScale);
  canvasStage.style.width = `${stageW}px`;
  canvasStage.style.height = `${Math.round(logicalH * canvasScale)}px`;
  canvasStage.style.marginLeft = `${Math.max(0, Math.floor((availW - stageW) / 2))}px`;
  zoomLabelBtn.textContent =
    (canvasZoom === "fit" ? "Fit " : "") + Math.round(canvasScale * 100) + "%";
  zoomLabelBtn.title = `${w}px wide page` + (canvasZoom === "fit"
    ? " scaled to fit the canvas — click for 100%"
    : " — click to fit the whole width in the canvas");
}
const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 2];
zoomGroup.addEventListener("click", (event) => {
  const act = event.target.closest("[data-zoom]")?.dataset.zoom;
  if (!act) return;
  if (act === "fit") canvasZoom = canvasZoom === "fit" ? 1 : "fit";
  else if (act === "100") canvasZoom = 1;
  else if (act === "in") canvasZoom = ZOOM_STEPS.find((s) => s > canvasScale + 0.001) ?? 2;
  else canvasZoom = [...ZOOM_STEPS].reverse().find((s) => s < canvasScale - 0.001) ?? 0.25;
  layoutCanvas();
});
if (window.ResizeObserver) new ResizeObserver(layoutCanvas).observe(els.previewWrap);
window.addEventListener("resize", layoutCanvas);

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* storage full/blocked: Studio keeps working in memory */
    }
  }, 200);
}

function toast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    els.toast.hidden = true;
  }, 3200);
}

function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function debounce(fn, ms) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

function currentPage() {
  return state.pages[Math.min(state.current, state.pages.length - 1)];
}

/** Clean public address for display: "/" for home, "/contact/"
 * for contact.html. Internal page.path keeps its .html spelling;
 * visitors and Studio labels never show the extension. */
function cleanDisplayPath(pagePath) {
  return `/${cleanPagePath(pagePath)}`;
}

function slugify(text) {
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug === "" ? "page" : slug;
}

function uniquePageIdentity(name) {
  const base = slugify(name);
  const taken = new Set(state.pages.map((p) => p.file));
  let slug = base;
  for (let n = 2; taken.has(`${slug}.kelik`); n += 1) slug = `${base}-${n}`;
  return {
    file: `${slug}.kelik`,
    path: slug === "home" || slug === "index" ? "index.html" : `${slug}.html`,
  };
}

/** The full project file map the engine compiles (pages + extras). */
function buildFiles() {
  const files = { ...state.files };
  for (const page of state.pages) files[page.file] = page.source;
  let config = {};
  try {
    config = JSON.parse(files["kelik.json"] ?? "{}");
  } catch {
    config = {};
  }
  config.name = slugify(state.projectName);
  config.entry = state.pages[0].file;
  config.outDir = config.outDir ?? "dist";
  config.target = config.target ?? "html";
  config.pages = state.pages.map((p) => ({ file: p.file, path: p.path, label: p.name }));
  if (state.siteTools) config.siteTools = state.siteTools;
  files["kelik.json"] = `${JSON.stringify(config, null, 2)}\n`;
  state.files["kelik.json"] = files["kelik.json"];
  return files;
}

function compileCurrent() {
  const page = currentPage();
  try {
    lastBuild = buildProject(buildFiles());
  } catch (err) {
    lastBuild = null;
    lastDiagnostics = [
      {
        severity: "error",
        code: "STUDIO",
        message: `Build failed: ${err instanceof Error ? err.message : String(err)}`,
        span: { line: 1, column: 1 },
      },
    ];
    lastHtml = null;
    return;
  }
  const pageBuild =
    lastBuild.pages.find((p) => p.file === page.file) ?? lastBuild.pages[state.current];
  lastDiagnostics = pageBuild?.result.diagnostics ?? [];
  lastHtml = pageBuild?.result.html ?? null;
}

/* ------------------------------------------------------------------ */
/* Kelik Builder (visual page builder inside Kelik Studio, the CMS;   */
/* blocks save as .kelik language source underneath)                   */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Hosted Builder callbacks: photo upload, describe, URL import.      */
/* This hosted copy has no server, so all three run locally in the    */
/* browser and say so plainly when something cannot be done here.     */
/* ------------------------------------------------------------------ */

/** Preview frame only: project photos live in this browser as data
 * URLs under their asset path; swap the path for the data URL so the
 * preview shows the real photo. Saved source keeps the clean path. */
function previewHtmlWithAssets(html) {
  let out = String(html);
  for (const [path, content] of Object.entries(state.files || {})) {
    if (typeof content === "string" && content.startsWith("data:image/") || content.startsWith("data:font/")) {
      out = out.split(`src="${path}"`).join(`src="${content}"`)
               .split(`src='${path}'`).join(`src='${content}'`)
               .split(`url("${path}")`).join(`url("${content}")`)
               .split(`url('${path}')`).join(`url('${content}')`)
               .split(`url(${path})`).join(`url("${content}")`);
    }
  }
  return out;
}

const UPLOAD_PHOTO_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };
const UPLOAD_PHOTO_MAX_BYTES = 2.5 * 1024 * 1024;

/**
 * Choose-from-computer photo: stored as a project asset
 * (assets/<name>.<ext>) in this browser copy. Project files are a
 * string map persisted as JSON, so the photo bytes are kept as a
 * data URL under the asset path; whole-site export writes it back
 * out as a real binary file (base64 bundle entry) and import
 * restores it. Returns the asset path for the photo SOURCE.
 */
async function uploadPhotoToProject(file) {
  const ext = UPLOAD_PHOTO_TYPES[file?.type];
  if (!ext) throw new Error("That file is not a PNG, JPEG, WebP or GIF photo. Pick a photo in one of those formats, or paste a photo link instead.");
  if (file.size > UPLOAD_PHOTO_MAX_BYTES) {
    throw new Error(`That photo is ${(file.size / 1024 / 1024).toFixed(1)} MB. This hosted copy keeps photos in your browser, so each one must be under 2.5 MB — shrink it first, or paste a photo link instead. Nothing was added.`);
  }
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Your browser could not read that file. Nothing was added."));
    reader.readAsDataURL(file);
  });
  state.files = state.files || {};
  const base = slugify(String(file.name || "photo").replace(/\.[^.]+$/, "")) || "photo";
  let path = `assets/${base}.${ext}`;
  for (let n = 2; state.files[path] && state.files[path] !== dataUrl; n += 1) path = `assets/${base}-${n}.${ext}`;
  const previous = state.files[path];
  state.files[path] = dataUrl;
  try {
    // Prove it fits browser storage now, not silently on next save.
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    if (previous === undefined) delete state.files[path]; else state.files[path] = previous;
    throw new Error("This browser's storage is full, so the photo could not be kept here. Export the site to free space, use a smaller photo, or paste a photo link instead. Nothing was added.");
  }
  toast(`Photo added to this project as ${path} — kept in this browser copy and included when you export the site.`);
  return path;
}

function kelikQuote(text) {
  return `"${String(text).replace(/\s+/g, " ").trim().replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}
function capitaliseFirst(text) {
  return text === "" ? "" : text.charAt(0).toUpperCase() + text.slice(1);
}

/** Extract one top-level BODY block (HEADER/FOOTER/SHOP/FORM) so a
 * fill never duplicates chrome or drops a shop/form block. */
function extractBodyBlock(source, keyword) {
  const lines = source.split("\n");
  const start = lines.findIndex((l) => new RegExp(`^\\s*${keyword}\\b`).test(l));
  if (start === -1) return null;
  const indent = lines[start].match(/^\s*/)[0];
  for (let i = start + 1; i < lines.length; i += 1) {
    if (lines[i].startsWith(indent) && new RegExp(`^\\s*END(\\s+${keyword})?\\s*$`).test(lines[i])
        && lines[i].match(/^\s*/)[0] === indent) {
      return lines.slice(start, i + 1).join("\n");
    }
  }
  return null;
}

/**
 * Fill the current page body with Kelik section fragments. HEAD and
 * STYLE stay; an existing header/footer/shop/form is kept; title and
 * description update. Only the owner's/imported words are used.
 */
function fillCurrentPage({ sections, header = null, footer = null, title = "", description = "", warnings = [], summary = "" }) {
  const page = currentPage();
  const source = page.source;
  const keptHeader = extractBodyBlock(source, "HEADER");
  const keptFooter = extractBodyBlock(source, "FOOTER");
  const keptShop = extractBodyBlock(source, "SHOP");
  const keptForm = extractBodyBlock(source, "FORM");
  const parts = [];
  if (keptHeader || header) parts.push(keptHeader || header);
  const mainInner = [...sections, ...(keptShop ? [keptShop] : []), ...(keptForm ? [keptForm] : [])]
    .map((part) => part.split("\n").map((l) => `  ${l}`).join("\n")).join("\n");
  parts.push(`    MAIN\n${mainInner}\n    END MAIN`);
  if (keptFooter || footer) parts.push(keptFooter || footer);
  const body = parts.map((part) => part.split("\n").map((l) => (l.startsWith("    ") ? l : `    ${l}`)).join("\n")).join("\n");
  let next;
  if (/^  BODY$[\s\S]*?^  END BODY$/m.test(source)) {
    next = source.replace(/^  BODY$[\s\S]*?^  END BODY$/m, `  BODY\n${body}\n  END BODY`);
  } else {
    next = source.replace(/^END PAGE$/m, `  BODY\n${body}\n  END BODY\nEND PAGE`);
  }
  if (title) {
    next = next.replace(/^(\s*TITLE)\s+"(?:[^"\\]|\\.)*"/m, `$1 ${kelikQuote(title)}`);
  }
  if (description) {
    if (/^\s*DESCRIPTION\s+"/m.test(next)) {
      next = next.replace(/^(\s*DESCRIPTION)\s+"(?:[^"\\]|\\.)*"/m, `$1 ${kelikQuote(description.slice(0, 300))}`);
    } else {
      next = next.replace(/^([ \t]*TITLE\s+"(?:[^"\\]|\\.)*")$/m, `$1\n    DESCRIPTION ${kelikQuote(description.slice(0, 300))}`);
    }
  }
  page.source = next;
  state.selected = 0;
  builder.record(next);
  refresh();
  const notes = [...warnings];
  if (keptHeader || keptFooter) notes.push("Your existing header/footer was kept.");
  if (keptShop || keptForm) notes.push("Your existing shop/form block was kept.");
  toast(summary + (notes.length ? ` ${notes.join(" ")}` : ""));
  return { sections: sections.length, warnings: notes };
}

function describedFacts(text) {
  const clean = text.replace(/\s+/g, " ").trim();
  const email = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.exec(clean)?.[0] ?? "";
  const phone = [...clean.replace(email, " ").matchAll(/\+?\d[\d\s()-]{5,}\d/g)]
    .map((m) => m[0].trim())
    .find((c) => { const d = c.replace(/\D/g, "").length; return d >= 7 && d <= 15; }) ?? "";
  const postcode = /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/i.exec(clean)?.[0]?.toUpperCase() ?? "";
  const NAME = "[A-Z][\\w&'’.-]*(?:\\s+(?:[A-Z][\\w&'’.-]*|&)){0,4}";
  const first = (patterns) => {
    for (const re of patterns) {
      const v = (re.exec(clean)?.[1] ?? "").trim().replace(/[.,;]+$/, "");
      if (v) return v;
    }
    return "";
  };
  const name = first([
    new RegExp(`\\b(?:called|named)\\s+(${NAME})`),
    new RegExp(`^(${NAME})\\s+is\\s+(?:a|an|the)\\b`),
    new RegExp(`\\b(?:we are|i am|i'm|this is)\\s+(${NAME})`),
    new RegExp(`\\b(?:i run|we run|i own|we own)\\s+(${NAME})`),
  ]);
  const trade = first([
    /\b(?:is|are|run|runs|own|owns)\s+(?:a|an)\s+([a-z][a-z' -]{2,40}?)(?:\s+in\s+[A-Z]|\s+offering\b|\s+providing\b|\s+based\b|,|\.|$)/i,
    /^(?:a|an)\s+([a-z][a-z' -]{2,40}?)(?:\s+in\s+[A-Z]|\s+offering\b|,|\.|$)/i,
  ]);
  const location = first([
    /\b(?:based in|located in|situated in)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/,
    /\bin\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)(?=\s+(?:offering|providing|and|with)\b|,|\.|$)/,
  ]).replace(/\s+(?:And|With|Offering|Providing)$/i, "");
  let services = [];
  const servicesText = first([/\b(?:offering|offers|offer|providing|provides|provide|specialising in|specializing in|services include|we do|including)\s+([^.;]+)/i]);
  if (servicesText) {
    services = servicesText
      .replace(/\s+(?:in|based in|located in)\s+[A-Z][\w\s]*$/, "")
      .replace(/\b(?:call|phone|email|contact)\b[\s\S]*$/i, "")
      .split(/\s*,\s*|\s+and\s+|\s*&\s*/)
      .map((item) => item.trim().replace(/^(?:a|an|the)\s+/i, "").replace(/[.,;]+$/, "").trim())
      .filter((item) => item.length >= 2 && item.length <= 60 && !/@/.test(item) && !/\d{5,}/.test(item))
      .slice(0, 8);
  }
  return { name, trade, location, services, phone, email, postcode };
}

/**
 * Describe-your-business, built locally from the owner's own words
 * only (mirrors describedPageFill in src/studio/url-import.ts, which
 * cannot run in the browser). No prices, reviews or hours invented.
 */
function startPageFromDescription(text) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length < 12) throw new Error('Describe the business in one sentence first — for example: "A driving school in Luton offering automatic lessons and intensive courses." Nothing was changed.');
  if (clean.length > 2000) throw new Error("That description is too long. Keep it to a sentence or two — you can add more sections in the Builder afterwards. Nothing was changed.");
  const facts = describedFacts(clean);
  const warnings = [];
  const sentences = clean.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  const heroTitle = facts.name
    || (facts.trade ? capitaliseFirst(facts.trade) + (facts.location ? ` in ${facts.location}` : "")
      : sentences[0].replace(/[.!?]+$/, "").slice(0, 90));
  const button = (label, url, onDark = false) => [
    "      LINK",
    `        TEXT ${kelikQuote(label)}`,
    `        URL ${kelikQuote(url)}`,
    `        BACKGROUND "${onDark ? "#F59E0B" : "#0B3D66"}"`,
    `        COLOR "${onDark ? "#1A1A1A" : "#FFFFFF"}"`,
    '        PADDING "16px 24px"',
    '        RADIUS "8px"',
    "      END LINK",
  ];
  const sections = [[
    "    SECTION",
    '      BACKGROUND "#0B3D66"',
    '      COLOR "#FFFFFF"',
    '      PADDING "64px 24px"',
    '      ALIGN "center"',
    `      H1 ${kelikQuote(heroTitle)}`,
    `      P ${kelikQuote(sentences[0])}`,
    ...(facts.phone ? button(`Call ${facts.phone}`, `tel:${facts.phone.replace(/[\s()-]/g, "")}`, true) : []),
    "    END SECTION",
  ].join("\n")];
  if (facts.services.length) {
    sections.push([
      "    SECTION", '      PADDING "48px 24px"', '      H2 "Services"', "      LIST",
      ...facts.services.map((item) => `        ITEM ${kelikQuote(capitaliseFirst(item))}`),
      "      END LIST", "    END SECTION",
    ].join("\n"));
  } else {
    warnings.push('No services were named, so no Services section was added — add one in the Builder, or describe again with "offering …".');
  }
  const about = sentences.slice(1).map((extra) => `      P ${kelikQuote(extra)}`);
  if (!about.length && (facts.trade || facts.location)) {
    const fragment = [facts.name, facts.trade ? `${facts.name ? "is a" : "A"} ${facts.trade}` : "",
      facts.location ? `in ${facts.location}` : ""].filter(Boolean).join(" ");
    if (fragment) about.push(`      P ${kelikQuote(`${capitaliseFirst(fragment)}.`)}`);
  }
  if (about.length) {
    sections.push(["    SECTION", '      PADDING "48px 24px"', '      H2 "About"', ...about, "    END SECTION"].join("\n"));
  } else {
    warnings.push("There was not enough in the sentence for an About section — add one in the Builder in your own words.");
  }
  const contact = [];
  if (facts.phone) contact.push(...button(`Call ${facts.phone}`, `tel:${facts.phone.replace(/[\s()-]/g, "")}`));
  if (facts.email) contact.push("      LINK", `        TEXT ${kelikQuote(facts.email)}`, `        URL ${kelikQuote(`mailto:${facts.email}`)}`, "      END LINK");
  if (facts.location || facts.postcode) contact.push(`      P ${kelikQuote([facts.location, facts.postcode].filter(Boolean).join(" "))}`);
  if (contact.length) {
    sections.push(["    SECTION", '      PADDING "48px 24px"', '      H2 "Contact"', ...contact, "    END SECTION"].join("\n"));
  } else {
    warnings.push("No phone, email or place was in the sentence, so no Contact section was added — visitors need a way to reach you.");
  }
  if (!facts.name) warnings.push("No business name was found in the sentence — add your name to the header and hero in the Builder.");
  const brand = facts.name || heroTitle;
  return fillCurrentPage({
    sections,
    header: `    HEADER\n      TEXT ${kelikQuote(brand)}\n    END HEADER`,
    footer: `    FOOTER\n      P ${kelikQuote(brand)}\n    END FOOTER`,
    title: heroTitle,
    description: sentences[0].slice(0, 300),
    warnings,
    summary: `Built ${sections.length} section${sections.length === 1 ? "" : "s"} from your description, on this page only — click any words to edit them.`,
  });
}

/** Extract readable content from fetched/pasted HTML with DOMParser.
 * Text, links and image URLs only — scripts/styles never carry over,
 * and nothing is invented (no prices, reviews or alt text added). */
function importPageFromHtml(html, pageUrl = "") {
  const doc = new DOMParser().parseFromString(String(html || ""), "text/html");
  doc.querySelectorAll("script,style,noscript,iframe,svg,form").forEach((el) => el.remove());
  const textOf = (el) => (el?.textContent || "").replace(/\s+/g, " ").trim();
  // <base href> re-roots relative links/images, as on the server.
  let effectiveBase = pageUrl || undefined;
  const baseHref = doc.querySelector("base[href]")?.getAttribute("href");
  if (baseHref) {
    try {
      const resolved = new URL(baseHref, pageUrl || undefined);
      if (/^https?:$/.test(resolved.protocol)) effectiveBase = resolved.href;
    } catch { /* keep the page URL */ }
  }
  const resolve = (href) => {
    try {
      const url = new URL(href, effectiveBase);
      return /^(https?|mailto|tel):$/.test(url.protocol) ? url.href : "";
    } catch { return ""; }
  };
  const srcsetPick = (srcset) => {
    let best = "", bestWidth = -1;
    for (const candidate of String(srcset || "").split(",")) {
      const parts = candidate.trim().split(/\s+/);
      if (!parts[0]) continue;
      const width = /^(\d+)w$/.exec(parts[1] || "")?.[1];
      const value = width ? Number(width) : 0;
      if (value > bestWidth) { bestWidth = value; best = parts[0]; }
    }
    return best;
  };
  const title = textOf(doc.querySelector("title")) || textOf(doc.querySelector("h1"));
  const description = doc.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() || "";
  const navLinks = [];
  const seenNav = new Set();
  doc.querySelectorAll("header a[href], nav a[href]").forEach((a) => {
    const label = textOf(a), url = resolve(a.getAttribute("href"));
    if (label && label.length <= 40 && url && !seenNav.has(label + url) && navLinks.length < 8) {
      seenNav.add(label + url); navLinks.push({ label, url });
    }
  });
  const footerLines = [...new Set(
    [...doc.querySelectorAll("footer p, footer li, footer span")].map(textOf).filter((t) => t && t.length <= 160),
  )].slice(0, 6);
  const inChrome = (el) => el.closest("header,footer,nav");
  const blocks = [];
  const seenText = new Set();
  doc.querySelectorAll("h1,h2,h3,p,li,blockquote,tr,img,a[href]").forEach((el) => {
    if (blocks.length >= 60 || inChrome(el)) return;
    const tag = el.tagName.toLowerCase();
    if (tag === "img") {
      // Lazy/picture images: real photo in data-src/srcset or a
      // <picture><source>, placeholder in src.
      const pictureSource = el.closest("picture")?.querySelector("source[srcset]");
      const rawSrc = el.getAttribute("src") || "";
      const lazy = el.getAttribute("data-src") || el.getAttribute("data-lazy-src") ||
        srcsetPick(pictureSource?.getAttribute("srcset")) ||
        srcsetPick(el.getAttribute("data-srcset"));
      const placeholder = !rawSrc || rawSrc.startsWith("data:") ||
        /(?:placeholder|spacer|blank|transparent|1x1|pixel)\.[a-z]+(?:\?|$)/i.test(rawSrc);
      const src = resolve((placeholder && lazy) || rawSrc || lazy ||
        srcsetPick(el.getAttribute("srcset")));
      if (src && !src.startsWith("data:")) blocks.push({ kind: "image", src, alt: (el.getAttribute("alt") || "").trim().slice(0, 200) });
      return;
    }
    if (tag === "tr") {
      const cells = [...el.querySelectorAll("th,td")].map(textOf).filter(Boolean);
      const rowText = cells.join(" — ");
      if (rowText && !seenText.has(rowText)) {
        seenText.add(rowText);
        blocks.push({ kind: "paragraph", text: rowText.slice(0, 600) });
      }
      return;
    }
    const text = textOf(el);
    if (!text || seenText.has(text)) return;
    if (tag === "a") {
      const url = resolve(el.getAttribute("href"));
      const isButton = /btn|button|cta/i.test(el.getAttribute("class") || "");
      if (url && text.length <= 60 && (isButton || blocks.length === 0)) {
        seenText.add(text); blocks.push({ kind: "link", text, url, button: isButton });
      }
      return;
    }
    if (tag === "p" && text.length < 20) return;
    seenText.add(text);
    blocks.push({
      kind: tag === "p" || tag === "li" || tag === "blockquote" ? "paragraph" : "heading",
      level: tag === "h1" ? 1 : tag === "h2" ? 2 : 3,
      text: text.slice(0, 600),
    });
  });
  // Div-soup pages: text in plain divs/spans still imports.
  if (!blocks.some((b) => b.kind === "heading" || b.kind === "paragraph")) {
    const lines = [];
    doc.querySelectorAll("main div, main span, main section, body > div, body > section").forEach((el) => {
      if (inChrome(el) || el.querySelector("div, section")) return;
      const text = textOf(el);
      if (text.length >= 3 && text.length <= 600 && !lines.includes(text)) lines.push(text);
    });
    if (lines.length) {
      blocks.unshift(
        { kind: "heading", level: 1, text: lines[0].slice(0, 300) },
        ...lines.slice(1).map((line) => ({ kind: "paragraph", text: line.slice(0, 600) })),
      );
    }
  }
  const headings = blocks.filter((b) => b.kind === "heading");
  const paragraphs = blocks.filter((b) => b.kind === "paragraph");
  if (!headings.length && !paragraphs.length) {
    throw new Error("No readable headings or text were found in that page — it may be built entirely with JavaScript. Nothing was imported; copy the text in by hand, or import a different page.");
  }
  const warnings = [];
  const heroTitle = headings.find((h) => h.level === 1)?.text || title || "Imported page";
  const heroPara = paragraphs[0]?.text || description;
  const rest = blocks.filter((b) => !(b.kind === "heading" && b.text === heroTitle) && b.text !== heroPara);
  const sections = [[
    "    SECTION", '      BACKGROUND "#0B3D66"', '      COLOR "#FFFFFF"',
    '      PADDING "64px 24px"', '      ALIGN "center"',
    `      H1 ${kelikQuote(heroTitle)}`,
    ...(heroPara ? [`      P ${kelikQuote(heroPara)}`] : []),
    "    END SECTION",
  ].join("\n")];
  let current = null;
  const flush = () => { if (current) { current.push("    END SECTION"); sections.push(current.join("\n")); current = null; } };
  for (const block of rest) {
    if (block.kind === "heading" && block.level <= 2) {
      flush();
      current = ["    SECTION", '      PADDING "48px 24px"', `      H2 ${kelikQuote(block.text)}`];
    } else {
      if (!current) current = ["    SECTION", '      PADDING "48px 24px"'];
      if (block.kind === "heading") current.push(`      H3 ${kelikQuote(block.text)}`);
      else if (block.kind === "paragraph") current.push(`      P ${kelikQuote(block.text)}`);
      else if (block.kind === "image") {
        current.push("      IMAGE", `        SOURCE ${kelikQuote(block.src)}`, `        ALT ${kelikQuote(block.alt)}`, '        RADIUS "16px"', "      END IMAGE");
      } else if (block.kind === "link") {
        current.push("      LINK", `        TEXT ${kelikQuote(block.text)}`, `        URL ${kelikQuote(block.url)}`, "      END LINK");
      }
    }
    if (sections.length > 24) break;
  }
  flush();
  const brand = (title.split(/[|\-–—]/)[0] || heroTitle).trim().slice(0, 60) || heroTitle;
  const header = navLinks.length || brand
    ? ["    HEADER", `      TEXT ${kelikQuote(brand)}`,
       ...(navLinks.length ? ["      NAV", '        ARIA "Main"',
         ...navLinks.flatMap((l) => ["        LINK", `          TEXT ${kelikQuote(l.label)}`, `          URL ${kelikQuote(l.url)}`, "        END LINK"]),
         "      END NAV"] : []),
       "    END HEADER"].join("\n")
    : null;
  const footer = footerLines.length
    ? ["    FOOTER", ...footerLines.map((l) => `      P ${kelikQuote(l)}`), "    END FOOTER"].join("\n")
    : null;
  if (!footer) warnings.push("No footer text was found on that page, so no footer was added.");
  return fillCurrentPage({
    sections, header, footer,
    title: title || heroTitle,
    description,
    warnings,
    summary: `Imported ${sections.length} section${sections.length === 1 ? "" : "s"} from that page's own words, links and photos — check them, then publish when ready.`,
  });
}

/**
 * Import from a website URL, fetched directly by this browser (no
 * server in this hosted copy). Most websites block other sites from
 * reading them (CORS), so failure is normal and reported honestly,
 * with the paste-the-HTML fallback on the start card.
 */
async function importPageFromUrl(rawUrl) {
  let url;
  try { url = new URL(rawUrl); } catch { throw new Error("Paste a full website address first, starting with https:// — nothing was imported."); }
  if (!/^https?:$/.test(url.protocol)) throw new Error("Only http:// and https:// website addresses can be imported — nothing was imported.");
  let response;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      response = await fetch(url.href, { mode: "cors", credentials: "omit", signal: controller.signal });
    } finally { clearTimeout(timer); }
  } catch {
    throw new Error(`Your browser could not read ${url.href} — most websites block other websites from reading them, and this hosted copy has no server to fetch it for you. Nothing was imported. Use "Or paste the page HTML" below: open that page, view its source, copy it, and paste it here.`);
  }
  if (!response.ok) throw new Error(`That website answered with an error (${response.status}), so nothing was imported. Check the address, or paste the page HTML below.`);
  const type = response.headers.get("content-type") || "";
  if (type && !/text\/html|application\/xhtml|text\/plain/i.test(type)) {
    throw new Error("That address is not a web page (it is not HTML), so nothing was imported. Paste the page HTML below instead.");
  }
  const html = await response.text();
  if (html.length > 2 * 1024 * 1024) throw new Error("That page is too large to import here (over 2 MB). Nothing was imported — paste just the main part of its HTML below.");
  return importPageFromHtml(html, url.href);
}

const builder = createBuilder(
  {
    getSource: () => currentPage().source,
    getPage: () => currentPage(),
    getSelected: () => state.selected,
    select: (index) => selectSection(index),
    applyEdit: (edit, opts) => applySourceEdit(edit, opts),
    setSourceDirect: (source) => {
      currentPage().source = source;
      refresh();
    },
    compileState: () => {
      compileCurrent();
      return {
        diagnostics: lastDiagnostics,
        html: lastHtml,
        verifyOk: lastHtml !== null ? verifyDocument(lastHtml).ok : null,
      };
    },
    // Verify-gated Builder rollback (3.20): check a candidate
    // source for the current page before it replaces anything.
    verifySource: (source) =>
      verifyPages(
        state.pages.map((page) =>
          page.file === currentPage().file ? { ...page, source } : page),
        state.files,
        state.projectName,
      ),
    download: (filename, content, type) => download(filename, content, type),
    toast: (message) => toast(message),
    isPhone: () => phoneQuery.matches,
    setView: (name) => setView(name),
    getProjectFiles: () => buildFiles(),
    applyProjectFiles: (files) => {
      for (const page of state.pages) {
        if (typeof files[page.file] === "string") page.source = files[page.file];
      }
      for (const [file, content] of Object.entries(files)) {
        if (!state.pages.some((page) => page.file === file)) state.files[file] = content;
      }
      refresh();
    },
    uploadPhoto: (file) => uploadPhotoToProject(file),
    startFromDescription: (text) => startPageFromDescription(text),
    importFromUrl: (url) => importPageFromUrl(url),
    importFromHtml: (html, url) => importPageFromHtml(html, url),
    getPropTarget: () => state.propTarget,
    setPropTarget: (target) => {
      state.propTarget = target;
      save();
    },
  },
  els,
);

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

function renderTopbar() {
  if (document.activeElement !== els.projectName) els.projectName.value = state.projectName;
  els.pageSelect.innerHTML = state.pages
    .map((p, i) => `<option value="${i}"${i === state.current ? " selected" : ""}>${esc(p.name)}</option>`)
    .join("");
  document.querySelectorAll(".seg-btn[data-bp]").forEach((btn) => {
    btn.setAttribute("aria-pressed", btn.dataset.bp === state.breakpoint ? "true" : "false");
  });
  els.roleSelect.value = state.role;
  els.previewWrap.dataset.bp = state.breakpoint;
  layoutCanvas();
  const roleText = {
    public: "Public view — what every visitor sees.",
    staff: "Staff preview — preview only; the server still enforces who can see staff data.",
    owner: "Owner preview — preview only; the server still enforces owner access.",
  };
  els.roleBanner.dataset.role = state.role;
  els.roleBanner.textContent = roleText[state.role] ?? roleText.public;
}

function renderPalette() {
  builder.renderPalette();
}

function renderSections() {
  builder.renderBlocks();
}

function selectSection(index) {
  state.selected = index;
  save();
  renderSections();
  renderProps();
}

function renderPreview() {
  const page = currentPage();
  const errors = lastDiagnostics.filter((d) => d.severity === "error").length;
  const warnings = lastDiagnostics.length - errors;
  els.previewTitle.textContent = `${page.name} · ${cleanDisplayPath(page.path)}`;
  if (lastHtml !== null) {
    els.preview.srcdoc = previewHtmlWithAssets(lastHtml);
    els.compileStatus.textContent =
      errors === 0
        ? `Compiled clean${warnings > 0 ? ` · ${warnings} warning${warnings === 1 ? "" : "s"}` : ""}`
        : `Compiled with ${errors} error${errors === 1 ? "" : "s"}`;
    els.compileStatus.className = `compile-status ${errors === 0 ? "ok" : "bad"}`;
  } else {
    els.compileStatus.textContent = "Compile failed — see Diagnostics";
    els.compileStatus.className = "compile-status bad";
    els.preview.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:system-ui,sans-serif;padding:32px;color:#14213d}h1{font-size:20px}li{margin:6px 0}code{color:#b3261e;font-weight:700}</style></head><body><h1>This page does not compile yet</h1><p>Fix these errors in the Diagnostics tab, the Source tab, or press Repair:</p><ul>${lastDiagnostics
      .filter((d) => d.severity === "error")
      .map((d) => `<li><code>${esc(d.code)}</code> ${esc(d.message)}</li>`)
      .join("")}</ul></body></html>`;
  }
}

function renderProps() {
  builder.renderProps();
}

function renderDiagnostics() {
  const panel = $("#tab-diagnostics");
  const errors = lastDiagnostics.filter((d) => d.severity === "error");
  const warnings = lastDiagnostics.filter((d) => d.severity === "warning");
  let html = "";
  if (repairSummary) {
    html += `<p><strong>Repair:</strong> ${esc(repairSummary)}</p>`;
  }
  if (generatedTodos.length > 0) {
    html += `<p><strong>Generated project TODOs</strong> (facts only you can supply):</p><ul class="diag-list">${generatedTodos
      .map((t) => `<li class="diag warning"><span class="code">${esc(t.severity)}</span><span>${esc(t.message)}</span></li>`)
      .join("")}</ul>`;
  }
  if (lastDiagnostics.length === 0) {
    html += '<p class="all-clear">No diagnostics — this page compiles clean.</p>';
  } else {
    html += `<p>${errors.length} error${errors.length === 1 ? "" : "s"} · ${warnings.length} warning${warnings.length === 1 ? "" : "s"} on ${esc(currentPage().name)}</p><ul class="diag-list">${lastDiagnostics
      .map(
        (d) =>
          `<li class="diag ${esc(d.severity)}"><span class="code">${esc(d.code)}</span><span>${esc(d.message)}</span><span class="where">line ${d.span?.line ?? "?"}, column ${d.span?.column ?? "?"}${d.span?.file ? ` · ${esc(d.span.file)}` : ""}</span></li>`,
      )
      .join("")}</ul>`;
  }
  panel.innerHTML = html;
}

function qaChecks() {
  const checks = [];
  const errors = lastDiagnostics.filter((d) => d.severity === "error").length;
  const warnings = lastDiagnostics.length - errors;
  checks.push({
    status: errors === 0 ? "pass" : "fail",
    label: "Compiles without errors",
    detail: errors === 0 ? `${warnings} warning(s)` : `${errors} error(s) — see Diagnostics`,
  });
  if (lastHtml === null) {
    checks.push({ status: "skip", label: "Document checks", detail: "no compiled HTML to check" });
    return checks;
  }
  const report = verifyDocument(lastHtml);
  checks.push({
    status: report.ok ? "pass" : "fail",
    label: "Proof record verifies (verifyDocument)",
    detail: report.ok
      ? `${report.claims.length} claims recompute exactly · ${report.bytes.toLocaleString()} bytes`
      : report.claims.filter((c) => !c.ok).map((c) => c.name).join(", ") || "proof mismatch",
  });
  for (const claim of report.claims) {
    checks.push({
      status: claim.ok ? "pass" : "fail",
      label: `Proof: ${claim.name}`,
      detail: claim.detail,
    });
  }
  const doc = new DOMParser().parseFromString(lastHtml, "text/html");
  const title = doc.querySelector("title")?.textContent?.trim() ?? "";
  checks.push({
    status: title !== "" ? "pass" : "fail",
    label: "Page has a <title>",
    detail: title || "missing",
  });
  const description = doc.querySelector('meta[name="description"]')?.getAttribute("content") ?? "";
  checks.push({
    status: description !== "" ? "pass" : "warn",
    label: "Meta description present",
    detail: description === "" ? "add DESCRIPTION to HEAD" : `${description.length} characters`,
  });
  const h1s = doc.querySelectorAll("h1").length;
  checks.push({
    status: h1s === 1 ? "pass" : "warn",
    label: "Exactly one H1",
    detail: `${h1s} found`,
  });
  const headings = [...doc.querySelectorAll("h1, h2, h3")].map((h) => Number(h.tagName[1]));
  let skip = false;
  for (let i = 1; i < headings.length; i += 1) {
    if (headings[i] > headings[i - 1] + 1) skip = true;
  }
  checks.push({
    status: skip ? "warn" : "pass",
    label: "Heading order has no skipped levels",
    detail: headings.join(" → ") || "no headings",
  });
  const images = [...doc.querySelectorAll("img")];
  const missingAlt = images.filter((img) => !(img.getAttribute("alt") ?? "").trim()).length;
  checks.push({
    status: missingAlt === 0 ? "pass" : "fail",
    label: "Every image has alt text",
    detail: images.length === 0 ? "no <img> elements" : `${images.length - missingAlt}/${images.length} with alt`,
  });
  const badLinks = [...doc.querySelectorAll("a")].filter((a) => !(a.getAttribute("href") ?? "").trim()).length;
  checks.push({
    status: badLinks === 0 ? "pass" : "warn",
    label: "Every link has an href",
    detail: badLinks === 0 ? "all links resolve to a target" : `${badLinks} link(s) without href`,
  });
  const lang = doc.documentElement.getAttribute("lang") ?? "";
  checks.push({
    status: lang !== "" ? "pass" : "warn",
    label: "Document language declared",
    detail: lang || "set LANGUAGE in HEAD",
  });
  const bytes = new TextEncoder().encode(lastHtml).length;
  checks.push({
    status: bytes < 200_000 ? "pass" : "warn",
    label: "Page weight under 200 KB",
    detail: `${bytes.toLocaleString()} bytes of HTML`,
  });
  return checks;
}

function renderQa() {
  const checks = qaChecks();
  const counts = { pass: 0, warn: 0, fail: 0, skip: 0 };
  checks.forEach((c) => {
    counts[c.status] += 1;
  });
  $("#tab-qa").innerHTML = `
    <p>Static QA for <strong>${esc(currentPage().name)}</strong>: compile diagnostics, the embedded proof record, and DOM checks on the compiled HTML. ${counts.pass} pass · ${counts.warn} warn · ${counts.fail} fail · ${counts.skip} skip.</p>
    <ul class="check-list">${checks
      .map(
        (c) =>
          `<li class="check ${c.status}"><span class="badge">${c.status.toUpperCase()}</span><span>${esc(c.label)}</span><span class="detail">${esc(c.detail)}</span></li>`,
      )
      .join("")}</ul>`;
}

/* Publish and Deploy plan are separate screens, as on
 * localhost: Publish rebuilds + proof-checks (here in the
 * browser, then downloads the finished site and snapshots the
 * version); Deploy plan is the steps/files to put that site
 * on the internet. Neither claims a live deploy from here. */
let publishStatus = "";
let publishProblems = [];

function publishDraftState(versions) {
  if (!versions.length) return true;
  const latest = versions[0];
  const samePages = JSON.stringify((latest.pages || []).map((p) => [p.file, p.source])) ===
    JSON.stringify(state.pages.map((p) => [p.file, p.source]));
  return !samePages || latest.projectName !== state.projectName;
}

function publishProblemsCard() {
  let errors = [];
  let warnings = [];
  try {
    const build = buildProject(buildFiles());
    for (const page of build.pages) {
      for (const d of page.result.diagnostics) {
        const line = `${page.file}: ${d.code} ${d.message}`;
        if (d.severity === "error") errors.push(line);
        else if (d.severity === "warning") warnings.push(line);
      }
    }
  } catch (err) {
    errors = [err instanceof Error ? err.message : String(err)];
  }
  if (!errors.length && !warnings.length) return "";
  let html = `<div class="studio-card"><h3>${errors.length ? "Needs fixing before publishing" : "Suggestions"}</h3>`;
  html += errors.map((line) => `<p>${esc(line)}</p>`).join("");
  if (warnings.length) {
    html += `<details><summary>${warnings.length} suggestion${warnings.length === 1 ? "" : "s"} (optional)</summary>` +
      warnings.map((line) => `<p>${esc(line)}</p>`).join("") + `</details>`;
  }
  return html + `</div>`;
}

/* Minimal stored (uncompressed) zip writer for the finished
 * site download — the whole-site bundle zip carries an export
 * manifest, which does not belong in a deployable site. */
function zipStoredFiles(files) {
  const encoder = new TextEncoder();
  const crcTable = zipStoredFiles.table || (zipStoredFiles.table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  }));
  const crc32 = (bytes) => {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  };
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const file of files) {
    const nameBytes = encoder.encode(file.path);
    const bytes = file.encoding === "base64"
      ? Uint8Array.from(atob(file.content), (c) => c.charCodeAt(0))
      : encoder.encode(file.content);
    const crc = crc32(bytes);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, bytes.length, true);
    local.setUint32(22, bytes.length, true);
    local.setUint16(26, nameBytes.length, true);
    chunks.push(new Uint8Array(local.buffer), nameBytes, bytes);
    const header = new DataView(new ArrayBuffer(46));
    header.setUint32(0, 0x02014b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, 20, true);
    header.setUint32(16, crc, true);
    header.setUint32(20, bytes.length, true);
    header.setUint32(24, bytes.length, true);
    header.setUint16(28, nameBytes.length, true);
    header.setUint32(42, offset, true);
    central.push(new Uint8Array(header.buffer), nameBytes);
    offset += 30 + nameBytes.length + bytes.length;
  }
  const centralBytes = central.reduce((sum, chunk) => sum + chunk.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralBytes, true);
  end.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralBytes + 22);
  let at = 0;
  for (const chunk of [...chunks, ...central, new Uint8Array(end.buffer)]) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

function finishedSiteZip() {
  const build = buildProject(buildFiles());
  const files = [];
  let totalBytes = 0;
  for (const page of build.pages) {
    if (page.result.html === null) continue;
    totalBytes += new TextEncoder().encode(page.result.html).length;
    files.push({ path: pageOutputPath(page.path), content: page.result.html, encoding: "utf8" });
  }
  for (const [path, content] of Object.entries(state.files || {})) {
    if (typeof content !== "string" || files.some((f) => f.path === path)) continue;
    const dataUrl = /^data:(?:image|font)\/[a-z+.-]+;base64,(.*)$/s.exec(content);
    if (dataUrl && /^(assets|images|fonts)\//.test(path)) {
      files.push({ path, content: dataUrl[1], encoding: "base64" });
    }
  }
  return { zip: zipStoredFiles(files), totalBytes, pages: build.pages.length };
}

function renderPublish() {
  const panel = $("#tab-publish");
  if (!panel) return;
  const versions = listVersions(loadVersions());
  const draft = publishDraftState(versions);
  panel.innerHTML =
    `<p class="screen-sub">Publishing rebuilds the site and runs Kelik's proof check. If anything fails, the live site stays untouched. In this hosted copy, Publish now does that rebuild and proof check in your browser, saves a version snapshot here, and downloads the finished site as a .zip — putting it on the internet is the Deploy plan step.</p>` +
    publishProblemsCard() +
    `<div class="studio-card"><div class="shop-row"><h3>Site status</h3>` +
    `<span class="topbar-draft">${draft ? "Draft changes waiting" : "Everything published"}</span></div>` +
    `<div class="shop-actions"><button class="btn btn-primary" type="button" id="publishNow">Publish now</button></div>` +
    (publishStatus ? `<p role="status">${esc(publishStatus)}</p>` : "") +
    publishProblems.map((line) => `<p>${esc(line)}</p>`).join("") +
    `</div>` +
    `<div class="studio-card"><h3>History</h3>` +
    (versions.length === 0
      ? `<p class="screen-sub">Nothing published yet. Your first publish will appear here.</p>`
      : `<table class="plain"><tr><th>When</th><th>What</th><th>Size</th><th>Checks</th><th></th></tr>` +
        versions.map((version, index) => {
          const bytes = (version.pages || []).reduce((sum, p) => sum + (p.source || "").length, 0);
          return `<tr><td>${esc(new Date(version.at).toLocaleString())}</td>` +
            `<td>${esc((version.summary || "Published") + (version.rollbackOf ? " (went back)" : "") + " — " + (version.by || ""))}</td>` +
            `<td>${Math.max(1, Math.round(bytes / 1024))} KB</td>` +
            `<td>${version.verify?.claimsPassed || 0}/${version.verify?.claimsTotal || 0}</td>` +
            `<td>${index === 0 ? `<span class="topbar-draft">Live</span>` :
              `<button class="btn btn-small" type="button" data-publish-rollback="${esc(version.id)}">Go back to this</button>`}</td></tr>`;
        }).join("") + `</table>`) +
    `</div>` +
    `<div class="studio-card"><h3>Activity log</h3>` +
    (versions.length === 0
      ? `<p class="screen-sub">No activity recorded yet.</p>`
      : `<table class="plain"><tr><th>When</th><th>Who</th><th>What</th></tr>` +
        versions.slice(0, 30).map((version) =>
          `<tr><td>${esc(new Date(version.at).toLocaleString())}</td><td>${esc(version.by || "")}</td>` +
          `<td>${esc(version.summary || "Published")}</td></tr>`).join("") + `</table>`) +
    `</div>` +
    `<div class="studio-card"><h3>Putting this site on the internet</h3>` +
    `<p class="screen-sub">Publish now downloads the finished site as a .zip from this browser. To put it live, open the Deploy plan and follow its steps for your host — or connect this website's own database Studio, where Publish commits through the same proof check and the owner edits at yoursite.com/admin/.</p>` +
    `<div class="shop-actions"><button class="btn" type="button" id="publishOpenDeploy">Open Deploy plan</button></div></div>`;

  $("#publishOpenDeploy")?.addEventListener("click", () => openStudioTab("deploy"));
  $("#publishNow")?.addEventListener("click", () => {
    if (versions.length > 0 && !window.confirm(
      "Risk warning: publish now? Kelik compiles and proof-checks every page, saves a version snapshot in this browser and downloads the finished site (.zip). Nothing goes on the internet until you follow the Deploy plan, and the current version stays in History, so you can go back. If the proof check fails, nothing is downloaded.")) return;
    publishProblems = [];
    const verify = verifyPages(state.pages, state.files, state.projectName);
    if (!verify.ok) {
      publishStatus = "Publish stopped — your live site is unchanged.";
      publishProblems = verify.problems;
      renderPublish();
      toast("Publish stopped by the proof check");
      return;
    }
    let snapshotSaved = false;
    try {
      const snapshot = createVersionSnapshot(shopActor(), {
        projectName: state.projectName,
        pages: state.pages,
        files: state.files,
        summary: "Published from Kelik Studio",
        verify,
      });
      snapshotSaved = saveVersions(addVersion(loadVersions(), snapshot));
    } catch (err) {
      publishStatus = err instanceof Error ? err.message : String(err);
      renderPublish();
      return;
    }
    let finished;
    try {
      finished = finishedSiteZip();
    } catch (err) {
      publishStatus = `Publish stopped — the finished site could not be packaged: ${err instanceof Error ? err.message : String(err)} Your current version stays as it is.`;
      renderPublish();
      return;
    }
    download(`${slugify(state.projectName)}-site.zip`, finished.zip, "application/zip");
    publishStatus =
      `Published ✓ — ${finished.pages} page(s), ${Math.max(1, Math.round(finished.totalBytes / 1024))} KB total, proof check ${verify.claimsPassed}/${verify.claimsTotal} passed. ` +
      (snapshotSaved
        ? "The finished site (.zip) has downloaded and this version is in History — follow the Deploy plan to put it on the internet."
        : "The finished site (.zip) has downloaded, but this browser could not store the version snapshot (storage full) — export the project to keep a copy.");
    toast("Published — finished site downloaded");
    renderPublish();
  });
  panel.querySelectorAll("[data-publish-rollback]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const versionsNow = loadVersions();
      const target = versionsNow.find((v) => v.id === btn.dataset.publishRollback);
      if (!target) return;
      if (!window.confirm(
        `Risk warning: go back to the version from ${new Date(target.at).toLocaleString()}? This browser copy will be overwritten with that older version. Anything published since then stops being current (it stays in History, so you can come back). Nothing goes on the internet until you publish and follow the Deploy plan.`)) return;
      let plan;
      try {
        plan = planRollback(versionsNow, shopActor(), target.id,
          (snapshot) => verifyPages(snapshot.pages, snapshot.files, snapshot.projectName));
      } catch (err) {
        publishStatus = err instanceof Error ? err.message : String(err);
        renderPublish();
        return;
      }
      if (!plan.ok) {
        publishStatus = plan.error;
        renderPublish();
        toast("Rollback stopped — current version kept");
        return;
      }
      state.projectName = plan.restored.projectName;
      state.pages = plan.restored.pages.map((page) => ({ ...page }));
      state.files = { ...plan.restored.files };
      state.current = 0;
      state.selected = 0;
      const entry = createVersionSnapshot(shopActor(), {
        projectName: state.projectName,
        pages: state.pages,
        files: state.files,
        summary: `Went back to version ${plan.restored.id}`,
        verify: plan.verify,
        rollbackOf: plan.restored.id,
      });
      saveVersions(addVersion(versionsNow, entry));
      publishStatus = `Went back to ${plan.restored.id} (proof check ${plan.verify.claimsPassed}/${plan.verify.claimsTotal}). Publish now, then follow the Deploy plan to put it live.`;
      refresh();
      renderPublish();
      toast(`Went back to ${plan.restored.id}`);
    }));
}

let deployTarget = "vercel";
function renderDeploy() {
  const plan = deployPlan(deployTarget, buildFiles());
  $("#tab-deploy").innerHTML = `
    <p class="screen-sub">The exact steps and files to put this website live — Publish builds and proof-checks it first.</p>
    <div class="studio-card"><h3>Deploy plan</h3>
    <p>Deploy plan for <strong>${esc(state.projectName)}</strong>. Publish downloads the finished site (.zip) from this browser; these steps put that site live.</p>
    <div class="segmented" role="group" aria-label="Deploy target">
      <button class="seg-btn" type="button" data-deploy="vercel" aria-pressed="${deployTarget === "vercel"}">Vercel</button>
      <button class="seg-btn" type="button" data-deploy="github-pages" aria-pressed="${deployTarget === "github-pages"}">GitHub Pages</button>
    </div>
    <ol class="deploy-steps">${plan.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
    ${plan.command ? `<pre class="snippet">${esc(plan.command.join(" "))}</pre>` : ""}
    <p class="deploy-files">Files this plan adds: ${Object.keys(plan.files).map((f) => `<code>${esc(f)}</code>`).join(", ") || "none"} · Deploy tool available here: ${plan.toolAvailable ? "yes" : "no (browser — run the command locally)"}</p>
    <div class="shop-actions">
      <button class="btn" type="button" id="addDeployFiles">Add deploy files to project</button>
      <button class="btn" type="button" id="deployOpenPublish">Open Publish</button>
    </div></div>`;
  document.querySelectorAll("[data-deploy]").forEach((btn) => {
    btn.addEventListener("click", () => {
      deployTarget = btn.dataset.deploy;
      renderDeploy();
    });
  });
  $("#addDeployFiles").addEventListener("click", () => {
    const names = Object.keys(plan.files);
    if (names.length && !window.confirm(
      `Risk warning: add ${names.join(", ")} to this project? Existing files with those names are replaced.\n\nContinue?`)) return;
    Object.assign(state.files, plan.files);
    save();
    toast(`Added ${names.join(", ")} to the project`);
  });
  $("#deployOpenPublish")?.addEventListener("click", () => openStudioTab("publish"));
}

function apiDocsFor(table) {
  const fields = table.fields.map((f) => f.name).join(", ");
  if (table.backend === "github") {
    const repo = table.repo ?? "owner/repo";
    return {
      title: "GitHub Contents API",
      body: `Records for <code>${esc(table.name)}</code> live as JSON in <code>${esc(repo)}</code>. The generated page reads and writes them through the GitHub Contents API; PRIVATE fields are AES-GCM-encrypted in the browser before storage, and SUBMIT mode decides whether writes land directly or as a pull request for the owner to merge.`,
      snippet: `# Read the table\ncurl https://api.github.com/repos/${repo}/contents/data/${table.name}.json \\\n  -H "Accept: application/vnd.github+json"\n\n# Fields: ${fields}`,
    };
  }
  if (table.backend === "supabase") {
    const url = table.supabaseUrl ?? "https://your-project.supabase.co";
    return {
      title: "Supabase PostgREST",
      body: `<code>${esc(table.name)}</code> is a Postgres table behind PostgREST. Row-level security is enforced by Supabase on every request — the anon key identifies the project, never bypasses policy. ENCRYPTED fields additionally hold only client-side ciphertext.`,
      snippet: `# Read rows (public columns only, per RLS)\ncurl "${url}/rest/v1/${table.name}?select=${fields}" \\\n  -H "apikey: <anon-key>" \\\n  -H "Authorization: Bearer <anon-key>"\n\n# Insert a row\ncurl -X POST "${url}/rest/v1/${table.name}" \\\n  -H "apikey: <anon-key>" -H "Authorization: Bearer <anon-key>" \\\n  -H "Content-Type: application/json" \\\n  -d '{ "name": "Example" }'`,
    };
  }
  return {
    title: "SQL API",
    body: `<code>${esc(table.name)}</code> is stored in a SQL table (${esc(table.backend)} backend). The browser never talks to the database directly — reads and writes go through your API layer, which enforces authentication, validation and per-row ownership server-side.`,
    snippet: `-- Table: ${table.name}\n-- Fields: ${fields}\nSELECT ${fields} FROM ${table.name} ORDER BY id DESC LIMIT 50;`,
  };
}

function renderData() {
  const tables = listDataTables(currentPage().source);
  const panel = $("#tab-data");
  if (tables.length === 0) {
    panel.innerHTML = `<h3>Data tables</h3><p class="prop-empty">No DATA tables on ${esc(currentPage().name)}. Add a <code>DATA "orders" GITHUB "owner/repo"</code> block with FIELD lines in the Source tab, then bind it with DATATABLE / DATAFORM.</p>`;
    return;
  }
  panel.innerHTML =
    `<h3>Data tables</h3>` +
    `<p>DATA tables declared on <strong>${esc(currentPage().name)}</strong>. The role simulator above is preview-only — these backends enforce access on the server.</p>` +
    tables
      .map((table) => {
        const docs = apiDocsFor(table);
        return `
      <article class="data-table-card">
        <h3>${esc(table.name)} <span class="kind-chip">${esc(table.backend)}</span></h3>
        <div class="field-chips">${table.fields
          .map(
            (f) =>
              `<span class="field-chip">${esc(f.name)} · ${esc(f.type)}${f.required ? ' <span class="flag">required</span>' : ""}${f.private ? ' <span class="flag">private</span>' : ""}${f.encrypted ? ' <span class="flag">encrypted</span>' : ""}</span>`,
          )
          .join("")}</div>
        <p><strong>API — ${esc(docs.title)}.</strong> ${docs.body}</p>
        <pre class="snippet">${esc(docs.snippet)}</pre>
      </article>`;
      })
      .join("");
}


/* Shop & Team (spec 3.17/3.18): add/edit products and discount
   codes writing PRODUCT/DISCOUNT blocks through the pure Studio
   shop model; every edit re-runs the build gate and reverts on
   error. Orders inbox + team invites as before. Local mode is
   labelled: with a backend, roles are enforced server-side. */
/* Shop role (spec 3.19): the actor Studio acts as in local mode.
   Owner: everything. Editor: products/orders/discounts, never
   payments or invites. Viewer: read-only. The pure models in
   src/studio/shop.ts throw for actions a role cannot take, and
   the screens below disable those controls up front; with a
   merchant backend the same matrix is enforced server-side. */
function shopActor() {
  let role = "owner";
  try { role = localStorage.getItem("kelik-shop-role") || "owner"; } catch (e) { /* local only */ }
  if (!["owner", "editor", "viewer"].includes(role)) role = "owner";
  return { email: `${role}@studio.local`, role, invitedBy: "", status: "active" };
}

function applyShopEdit(edit, message) {
  const page = currentPage();
  const before = page.source;
  let next;
  try {
    next = edit(before);
  } catch (err) {
    toast(err instanceof Error ? err.message : String(err));
    return false;
  }
  page.source = next;
  compileCurrent();
  const errors = lastDiagnostics.filter((d) => d.severity === "error");
  if (errors.length > 0) {
    page.source = before;
    refresh();
    renderShop();
    toast(`Build gate stopped that edit: ${errors[0].code} ${errors[0].message}`);
    return false;
  }
  // Record the shop edit in Builder undo history before refresh,
  // so builder.sync() keeps history instead of resetting it.
  builder.record(next);
  refresh();
  renderShop();
  toast(`${message} — build gate passed`);
  return true;
}

/* Local-mode shop data: orders/reviews/abandoned carts the
   published shop saved in this browser (kelik-orders-*,
   kelik-reviews-*, kelik-abandoned-*). With a merchant backend
   the same screens read its endpoints; Kelik stores nothing. */
function loadLocalEntries(prefix) {
  const entries = [];
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(prefix))
      .sort()
      .forEach((key) => {
        const list = JSON.parse(localStorage.getItem(key) || "[]");
        if (Array.isArray(list)) list.forEach((item) => entries.push({ key, item }));
      });
  } catch (e) { /* local store unavailable */ }
  return entries;
}

function saveLocalEntries(entries) {
  const byKey = new Map();
  entries.forEach(({ key, item }) => {
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(item);
  });
  try {
    byKey.forEach((list, key) => localStorage.setItem(key, JSON.stringify(list)));
  } catch (e) { /* ignore */ }
}

function normaliseOrder(order) {
  const totalMinor = Number.isFinite(order.totalMinor)
    ? order.totalMinor
    : Math.round((parseFloat(String(order.total || "0").replace(/[^0-9.]/g, "")) || 0) * 100);
  return {
    ...order,
    id: String(order.id || "order"),
    customerEmail: order.customerEmail || null,
    lines: Array.isArray(order.lines) ? order.lines : [],
    totalMinor,
    status: order.status || "new",
    method: order.method || "manual",
    createdAt: order.createdAt || new Date(0).toISOString(),
    notes: Array.isArray(order.notes) ? order.notes : [],
    refunds: Array.isArray(order.refunds) ? order.refunds : [],
  };
}

function moneyText(minor, currency) {
  const symbol = !currency || currency === "GBP" || currency === "£" ? "£"
    : currency === "USD" || currency === "$" ? "$"
    : currency === "EUR" || currency === "€" ? "€"
    : `${currency} `;
  return formatMoney(symbol, Math.round(minor || 0));
}

const ORDER_STATUSES = ["new", "on-hold", "paid", "processing", "shipped", "completed", "cancelled", "failed", "refunded"];
const REFUND_STATUSES = ["manual", "requested", "approved", "processed", "rejected"];

function renderShop() {
  const panel = $("#tab-shop");
  const actor = shopActor();
  const canEdit = teamCan(actor.role, "edit-products");
  const canManage = teamCan(actor.role, "manage-orders");
  const canDiscount = teamCan(actor.role, "manage-discounts");
  const canInvite = teamCan(actor.role, "invite-users");
  const source = currentPage().source;
  const { products, discounts, hasShop } = shopItemsFromSource(source);
  const orderEntries = loadLocalEntries("kelik-orders-")
    .map((entry) => ({ key: entry.key, item: normaliseOrder(entry.item) }));
  const orders = orderEntries.map((entry) => entry.item)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const reviewEntries = loadLocalEntries("kelik-reviews-");
  const reviews = reviewEntries.map((entry) => entry.item);
  const abandonedEntries = loadLocalEntries("kelik-abandoned-");
  const abandoned = abandonedEntries.map((entry) => entry.item);
  let team = [];
  try { team = JSON.parse(localStorage.getItem("kelik-team") || "[]"); } catch (e) { team = []; }
  let customerNotes = {};
  try { customerNotes = JSON.parse(localStorage.getItem("kelik-customer-notes") || "{}"); } catch (e) { customerNotes = {}; }
  const low = products.filter((p) => p.stock !== "" && Number(p.stock) <= 3);
  const editing = renderShop.editingSku
    ? products.find((p) => p.sku === renderShop.editingSku)
    : null;
  const editingDiscount = renderShop.editingCode
    ? discounts.find((d) => d.code === renderShop.editingCode)
    : null;
  const shownOrders = searchOrders(orders, {
    query: renderShop.orderQuery,
    status: renderShop.orderStatus || undefined,
  });
  const customers = studioCustomers(orders, renderShop.customerQuery)
    .map((c) => ({ ...c, notes: customerNotes[c.email] ?? c.notes }));
  const report = studioSalesReport(orders, {
    from: renderShop.reportFrom || undefined,
    to: renderShop.reportTo || undefined,
  });
  const allRefunds = orders.flatMap((o) => (o.refunds || []).map((r) => ({ order: o, refund: r })));
  const dueCarts = dueAbandonedCarts(abandoned, 24);
  const pendingReviews = reviews.filter((r) => r.status === "pending").length;
  const readOnlyNote = canManage ? "" :
    `<p class="prop-empty">You are viewing as <strong>${esc(actor.role)}</strong> — read-only. Switch role above to make changes; with a backend connected, roles are enforced server-side.</p>`;

  panel.innerHTML =
    `<p><strong>Shop</strong> on ${esc(currentPage().name)} — local mode: orders, reviews and abandoned carts below live in this browser. With a backend connected, the same roles (owner / editor / viewer) are enforced server-side, and payment settings stay owner-only. Product edits write to the page source and must pass the build gate (price, stock and checkout guarantees) or they are reverted.</p>` +
    `<form id="shopRoleForm" class="shop-form"><label>Acting role <select name="role" id="shopRole">` +
    ["owner", "editor", "viewer"].map((r) => `<option value="${r}"${r === actor.role ? " selected" : ""}>${r[0].toUpperCase() + r.slice(1)}</option>`).join("") +
    `</select></label></form>` + readOnlyNote +
    `<nav class="shop-nav" aria-label="Shop screens">` +
    [["Products", products.length], ["Orders", orders.length], ["Customers", customers.length],
     ["Reports", ""], ["Refunds", allRefunds.length], ["Reviews", pendingReviews ? `${pendingReviews} pending` : reviews.length],
     ["Abandoned carts", dueCarts.length ? `${dueCarts.length} due` : abandoned.length], ["Team", team.length]]
      .map(([label, count]) => `<a class="btn btn-small" href="#shop-${label.toLowerCase().replace(/[^a-z]+/g, "-")}">${label}${count !== "" ? ` (${count})` : ""}</a>`).join("") +
    `</nav>` +
    `<h3 id="shop-products">${editing ? `Edit product — ${esc(editing.name || editing.sku)}` : "Add a product"}</h3>` +
     (hasShop ? "" : `<h3>Shop setup</h3><p class="prop-empty">No shop on this page yet. Set up the shop, then add your first product below — the shop is created with it. An empty shop cannot publish. Payment secrets never enter Kelik: use public payment links only; orders and customer data live on your backend.</p>` +
    `<form id="shopSetupForm" class="shop-form">` +
    `<label>Store name <input name="store" type="text" placeholder="${esc(state.projectName)}"></label>` +
    `<label>Currency <select name="currency"><option>£</option><option>$</option><option>€</option><option>Rs</option></select></label>` +
    `<label>WhatsApp number <input name="whatsapp" type="tel" placeholder="+44 7123 456789"></label>` +
    `<label>Stripe / PayPal public payment link <input name="paylink" type="url" placeholder="https://buy.stripe.com/…"></label>` +
    `<label><input name="cod" type="checkbox" checked> Cash on Delivery</label>` +
    `<label><input name="accounts" type="checkbox" checked> Customer accounts</label>` +
    `<div class="shop-actions"><button class="btn btn-primary" type="submit">Save shop setup</button></div></form>`) +
    `<form id="productForm" class="shop-form">` +
    `<label>Product name <input name="name" type="text" required value="${esc(editing?.name ?? "")}" placeholder="Blue mug"></label>` +
    `<label>Price <input name="price" type="text" inputmode="decimal" required value="${esc(editing?.price ?? "")}" placeholder="12.50"></label>` +
    `<label>Photo path or URL <input name="photo" type="text" value="${esc(editing?.photo ?? "")}" placeholder="images/blue-mug.jpg"></label>` +
    `<label>Photo description (alt text) <input name="alt" type="text" value="${esc(editing?.alt ?? "")}" placeholder="Blue ceramic mug"></label>` +
    `<label>Stock (blank = unlimited, 0 = out of stock) <input name="stock" type="number" min="0" step="1" value="${esc(editing?.stock ?? "")}"></label>` +
    `<label class="shop-wide">Description <input name="description" type="text" value="${esc(editing?.description ?? "")}" placeholder="Sturdy stoneware mug, 350ml."></label>` +
    `<div class="shop-actions"><button class="btn btn-primary" type="submit" ${canEdit ? "" : "disabled"}>${editing ? "Save product" : "Add product"}</button>` +
    (editing ? `<button class="btn" type="button" id="productCancel">Cancel edit</button>` : "") +
    `</div></form>` +
    `<h3>Products (${products.length})</h3>` +
    (products.length === 0
      ? `<p class="prop-empty">No products yet — add your first one above.</p>`
      : products.map((p) =>
          `<p class="shop-row"><span>${esc(p.name || p.sku)} — ${esc(p.price)}${(p.variations || []).length ? ` · ${p.variations.length} variations` : ""}${p.categories ? ` · ${esc(p.categories)}` : ""}${p.stock !== "" ? ` · stock ${esc(p.stock)}` : ""}${p.stock === "0" ? " · <strong>out of stock</strong>" : ""}</span>` +
          `<span class="shop-row-actions"><button class="btn btn-small" type="button" data-edit-product="${esc(p.sku)}" ${canEdit ? "" : "disabled"}>Edit</button>` +
          `<button class="btn btn-small btn-danger-ghost" type="button" data-delete-product="${esc(p.sku)}" ${canEdit ? "" : "disabled"}>Delete</button></span></p>`,
        ).join("") +
        (low.length ? `<p><strong>Low stock:</strong> ${low.map((p) => `${esc(p.name || p.sku)} (${esc(p.stock)} left)`).join(", ")}</p>` : `<p>Stock healthy — nothing low.</p>`)) +
    `<h3>${editingDiscount ? `Edit discount — ${esc(editingDiscount.code)}` : "Add a discount code"}</h3>` +
    `<form id="discountForm" class="shop-form">` +
    `<label>Code <input name="code" type="text" required value="${esc(editingDiscount?.code ?? "")}" placeholder="WELCOME10" ${editingDiscount ? "readonly" : ""}></label>` +
    `<label>Percent off <input name="percent" type="number" min="1" max="100" step="any" value="${esc(editingDiscount?.percent ?? "")}" placeholder="10"></label>` +
    `<label>Or amount off <input name="amount" type="text" inputmode="decimal" value="${esc(editingDiscount?.amount ?? "")}" placeholder="5.00"></label>` +
    `<div class="shop-actions"><button class="btn btn-primary" type="submit" ${canDiscount ? "" : "disabled"}>${editingDiscount ? "Save discount" : "Add discount"}</button>` +
    (editingDiscount ? `<button class="btn" type="button" id="discountCancel">Cancel edit</button>` : "") +
    `</div></form>` +
    (discounts.length
      ? discounts.map((d) =>
          `<p class="shop-row"><span>${esc(d.code)} — ${d.percent ? `${esc(d.percent)}% off` : `${esc(d.amount)} off`}${d.expires ? ` · expires ${esc(d.expires)}` : ""}${d.minSpend ? ` · min spend ${esc(d.minSpend)}` : ""}</span>` +
          `<span class="shop-row-actions"><button class="btn btn-small" type="button" data-edit-discount="${esc(d.code)}" ${canDiscount ? "" : "disabled"}>Edit</button>` +
          `<button class="btn btn-small btn-danger-ghost" type="button" data-delete-discount="${esc(d.code)}" ${canDiscount ? "" : "disabled"}>Delete</button></span></p>`,
        ).join("")
      : `<p class="prop-empty">No discount codes yet.</p>`) +

    /* Orders: search, status, notes, refund entry. */
    `<h3 id="shop-orders">Orders inbox (${orders.length})</h3>` +
    `<form id="orderFilterForm" class="shop-form">` +
    `<label>Search orders <input name="query" type="search" value="${esc(renderShop.orderQuery)}" placeholder="Name, email, product or order id"></label>` +
    `<label>Status <select name="status"><option value="">All statuses</option>` +
    ORDER_STATUSES.map((s) => `<option value="${s}"${renderShop.orderStatus === s ? " selected" : ""}>${s}</option>`).join("") +
    `</select></label><div class="shop-actions"><button class="btn" type="submit">Filter</button></div></form>` +
    (shownOrders.length === 0
      ? `<p class="prop-empty">${orders.length === 0 ? "No orders yet. Orders placed on the published shop appear here (or at your ORDERS endpoint)." : "No orders match that filter."}</p>`
      : shownOrders.map((o) =>
          `<details class="shop-order"><summary>${esc(o.id)} · ${esc(String(o.createdAt).slice(0, 10))} · ${esc(o.method)} · ${esc(moneyText(o.totalMinor, o.currency))} · <strong>${esc(o.status)}</strong>${o.customerEmail ? ` · ${esc(o.customerEmail)}` : " · guest"}</summary>` +
          `<p>${o.lines.map((l) => `${esc(l.qty)} × ${esc(l.name)}${l.optionsLabel ? ` (${esc(l.optionsLabel)})` : ""}`).join(", ") || "No lines recorded"}</p>` +
          `<p>Subtotal ${esc(moneyText(o.subtotalMinor ?? o.totalMinor, o.currency))}` +
          `${o.discountMinor ? ` · discount −${esc(moneyText(o.discountMinor, o.currency))}` : ""}` +
          `${o.shippingMinor ? ` · shipping ${esc(moneyText(o.shippingMinor, o.currency))}` : ""}` +
          `${o.taxMinor ? ` · tax ${esc(moneyText(o.taxMinor, o.currency))}` : ""}` +
          ` · total <strong>${esc(moneyText(o.totalMinor, o.currency))}</strong></p>` +
          ((o.notes || []).length ? `<ul class="shop-notes">${o.notes.map((n) => `<li>${esc(n.visibility || "internal")} · ${esc(n.author || "")} · ${esc(n.text)}</li>`).join("")}</ul>` : "") +
          `<form class="shop-form" data-order-status="${esc(o.id)}"><label>Status <select name="status">` +
          ORDER_STATUSES.map((s) => `<option value="${s}"${o.status === s ? " selected" : ""}>${s}</option>`).join("") +
          `</select></label><div class="shop-actions"><button class="btn btn-small" type="submit" ${canManage ? "" : "disabled"}>Save status</button></div></form>` +
          `<form class="shop-form" data-order-note="${esc(o.id)}"><label class="shop-wide">Add note <input name="text" type="text" required placeholder="Packed and ready"></label>` +
          `<label>Visibility <select name="visibility"><option value="internal">Internal</option><option value="customer">Customer</option></select></label>` +
          `<div class="shop-actions"><button class="btn btn-small" type="submit" ${canManage ? "" : "disabled"}>Add note</button></div></form>` +
          `<form class="shop-form" data-order-refund="${esc(o.id)}"><label>Refund amount <input name="amount" type="text" inputmode="decimal" required placeholder="12.50"></label>` +
          `<label>Reason <input name="reason" type="text" placeholder="Damaged in transit"></label>` +
          `<label>Restock items <select name="restock"><option value="no">No</option><option value="yes">Yes</option></select></label>` +
          `<div class="shop-actions"><button class="btn btn-small" type="submit" ${canManage ? "" : "disabled"}>Record refund</button></div></form>` +
          `</details>`,
        ).join("")) +

    /* Customers derived from orders. */
    `<h3 id="shop-customers">Customers (${customers.length})</h3>` +
    `<form id="customerSearchForm" class="shop-form"><label>Search customers <input name="query" type="search" value="${esc(renderShop.customerQuery)}" placeholder="Name, email or phone"></label>` +
    `<div class="shop-actions"><button class="btn" type="submit">Search</button></div></form>` +
    (customers.length === 0
      ? `<p class="prop-empty">No customers yet — they appear here from orders, guest and account buyers alike.</p>`
      : customers.map((c) =>
          `<div class="shop-card"><p><strong>${esc(c.name || c.email)}</strong> · ${esc(c.email)}${c.phone ? ` · ${esc(c.phone)}` : ""}</p>` +
          `<p>${c.orderCount} order${c.orderCount === 1 ? "" : "s"} · spent ${esc(moneyText(c.spentMinor))} · last order ${esc(String(c.lastOrderAt).slice(0, 10))}${c.country ? ` · ${esc(c.country)}` : ""}</p>` +
          `<form class="shop-form" data-customer-note="${esc(c.email)}"><label class="shop-wide">Customer note <input name="notes" type="text" value="${esc(c.notes || "")}" placeholder="Prefers morning delivery"></label>` +
          `<div class="shop-actions"><button class="btn btn-small" type="submit" ${canManage ? "" : "disabled"}>Save note</button></div></form></div>`,
        ).join("")) +

    /* Reports. */
    `<h3 id="shop-reports">Reports</h3>` +
    `<form id="reportForm" class="shop-form"><label>From <input name="from" type="date" value="${esc(renderShop.reportFrom)}"></label>` +
    `<label>To <input name="to" type="date" value="${esc(renderShop.reportTo)}"></label>` +
    `<div class="shop-actions"><button class="btn" type="submit">Run report</button>` +
    `<button class="btn" type="button" id="reportCsv">Download CSV</button></div></form>` +
    `<div class="shop-cards">` +
    [["Gross sales", moneyText(report.grossMinor)], ["Net (paid, after refunds)", moneyText(report.netMinor)],
     ["Orders", `${report.orderCount} (${report.paidOrderCount} paid)`], ["Items sold", report.itemsSold],
     ["Average order", moneyText(report.averageOrderMinor)], ["Refunds", moneyText(report.refundMinor)],
     ["Discounts", moneyText(report.discountMinor)], ["Shipping collected", moneyText(report.shippingMinor)],
     ["Tax collected", moneyText(report.taxMinor)]]
      .map(([label, value]) => `<div class="shop-stat"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join("") +
    `</div>` +
    (report.topProducts.length
      ? `<p><strong>Top products:</strong> ${report.topProducts.map((p) => `${esc(p.name)} × ${p.qty} (${esc(moneyText(p.revenueMinor))})`).join(" · ")}</p>`
      : `<p class="prop-empty">No paid sales in this range yet.</p>`) +
    (report.byDay.length
      ? `<div class="shop-table-wrap"><table class="shop-table"><thead><tr><th>Date</th><th>Orders</th><th>Gross</th><th>Net</th></tr></thead><tbody>` +
        report.byDay.map((d) => `<tr><td>${esc(d.date)}</td><td>${d.orders}</td><td>${esc(moneyText(d.grossMinor))}</td><td>${esc(moneyText(d.netMinor))}</td></tr>`).join("") +
        `</tbody></table></div>`
      : "") +

    /* Refunds across orders. */
    `<h3 id="shop-refunds">Refunds (${allRefunds.length})</h3>` +
    (allRefunds.length === 0
      ? `<p class="prop-empty">No refunds recorded. Record one from an order above — with a REFUNDS endpoint your backend sends it to the payment provider; without one it is tracked as a manual refund.</p>`
      : allRefunds.map(({ order, refund }) =>
          `<div class="shop-card"><p><strong>${esc(moneyText(refund.amountMinor, order.currency))}</strong> · order ${esc(order.id)} · ${esc(refund.route)} · ${esc(String(refund.createdAt).slice(0, 10))}${refund.reason ? ` · ${esc(refund.reason)}` : ""}${refund.restock ? " · restock" : ""}</p>` +
          `<form class="shop-form" data-refund-status="${esc(order.id)}|${esc(refund.id)}"><label>Status <select name="status">` +
          REFUND_STATUSES.map((s) => `<option value="${s}"${refund.status === s ? " selected" : ""}>${s}</option>`).join("") +
          `</select></label><div class="shop-actions"><button class="btn btn-small" type="submit" ${canManage ? "" : "disabled"}>Save refund status</button></div></form></div>`,
        ).join("")) +

    /* Review moderation (verified buyers only, held for approval). */
    `<h3 id="shop-reviews">Reviews (${reviews.length}${pendingReviews ? `, ${pendingReviews} pending` : ""})</h3>` +
    (reviews.length === 0
      ? `<p class="prop-empty">No reviews yet. Only verified buyers can review, and every review waits here for approval before it shows on the shop.</p>`
      : reviews.map((r) => {
          const agg = reviewAggregate(reviews, r.productSku);
          return `<div class="shop-card"><p><strong>${esc(r.title || "Review")}</strong> · ${esc(r.rating)}/5 · ${esc(r.productSku)} · ${esc(r.customerName || r.customerEmail)} · verified buyer · <strong>${esc(r.status)}</strong></p>` +
            `<p>${esc(r.text)}</p><p class="prop-empty">Approved average for ${esc(r.productSku)}: ${agg.count ? `${agg.average}/5 from ${agg.count}` : "none approved yet"}</p>` +
            `<div class="shop-actions">` +
            ["approved", "pending", "rejected", "spam"].map((s) =>
              `<button class="btn btn-small" type="button" data-review="${esc(r.id)}|${s}" ${canManage && r.status !== s ? "" : "disabled"}>${s === "approved" ? "Approve" : s[0].toUpperCase() + s.slice(1)}</button>`).join("") +
            `</div></div>`;
        }).join("")) +

    /* Abandoned carts (consent-only reminders). */
    `<h3 id="shop-abandoned-carts">Abandoned carts (${abandoned.length}${dueCarts.length ? `, ${dueCarts.length} reminder${dueCarts.length === 1 ? "" : "s"} due` : ""})</h3>` +
    (abandoned.length === 0
      ? `<p class="prop-empty">No abandoned carts. Consented cart snapshots from checkout appear here; a reminder is due 24 hours after capture (or your ABANDONEDDELAY).</p>`
      : abandoned.map((cart) => {
          const due = dueCarts.some((c) => c.id === cart.id);
          const reminder = abandonedReminderMessage(
            { currency: "£", storeName: state.projectName, whatsapp: "", mailEndpoint: "" },
            cart,
            cleanDisplayPath(currentPage().path),
          );
          return `<div class="shop-card"><p><strong>${esc(cart.email || cart.phone || "Guest cart")}</strong> · ${esc(moneyText(cart.totalMinor, cart.currency))} · captured ${esc(String(cart.capturedAt).slice(0, 10))} · ` +
            `${cart.recoveredOrderId ? `recovered (${esc(cart.recoveredOrderId)})` : due ? "<strong>reminder due</strong>" : "waiting"}${cart.consent ? "" : " · no reminder consent"}</p>` +
            `<p>${(cart.lines || []).map((l) => `${esc(l.qty)} × ${esc(l.name || l.sku)}`).join(", ")}</p>` +
            (reminder.email ? `<p class="prop-empty">Reminder: ${esc(reminder.email.subject)} — ${esc(reminder.email.text)}</p>` : "") +
            `<div class="shop-actions">` +
            (reminder.whatsappUrl ? `<a class="btn btn-small" href="${esc(reminder.whatsappUrl)}" target="_blank" rel="noopener">WhatsApp reminder</a>` : "") +
            (cart.recoveredOrderId ? "" : `<button class="btn btn-small" type="button" data-abandoned-recovered="${esc(cart.id)}" ${canManage ? "" : "disabled"}>Mark recovered</button>`) +
            `</div></div>`;
        }).join("")) +

    `<h3 id="shop-team">Team</h3>` +
    `<p>Owner: everything, including payments and settings. Editor: products, content, orders and discounts — never payments. Viewer: read-only.</p>` +
    (team.length ? team.map((t) => `<p>${esc(t.email)} — ${esc(t.role)} (${esc(t.status)})</p>`).join("") : `<p class="prop-empty">No team members invited yet.</p>`) +
    `<form id="teamInviteForm"><label>Invite by email <input name="email" type="email" required placeholder="editor@example.co.uk"></label> ` +
    `<label>Role <select name="role"><option value="editor">Editor</option><option value="viewer">Viewer</option><option value="owner">Owner</option></select></label> ` +
    `<button class="btn btn-small" type="submit" ${canInvite ? "" : "disabled"}>Invite</button></form>` +
    (canInvite ? "" : `<p class="prop-empty">Only the owner can invite team members.</p>`);

  const saveOrders = (nextOrders) => {
    const byId = new Map(nextOrders.map((o) => [o.id, o]));
    saveLocalEntries(orderEntries.map((entry) => ({ key: entry.key, item: byId.get(entry.item.id) ?? entry.item })));
  };
  const shopAction = (fn, message) => {
    try {
      fn();
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err));
      return;
    }
    renderShop();
    if (message) toast(message);
  };

  $("#shopRole").addEventListener("change", (event) => {
    try { localStorage.setItem("kelik-shop-role", event.target.value); } catch (e) { /* ignore */ }
    renderShop();
    toast(`Acting as ${event.target.value} in local mode`);
  });
  const setupForm = $("#shopSetupForm");
  if (setupForm) setupForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const f = event.target;
    if (/sk_live|sk_test|secret/i.test(f.paylink.value)) { toast("That looks like a secret key — never paste secret keys into Kelik. Use a public payment link."); return; }
    localStorage.setItem("kelik-shop-setup", JSON.stringify({ store: f.store.value, currency: f.currency.value, whatsapp: f.whatsapp.value, paylink: f.paylink.value, cod: f.cod.checked, accounts: f.accounts.checked }));
    toast("Shop setup saved — now add your first product below");
  });
  $("#productForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.target;
    const name = form.name.value.trim();
    const product = {
      ...(editing || {}),
      sku: editing ? editing.sku : skuFromName(name),
      name,
      price: form.price.value.trim(),
      photo: form.photo.value.trim(),
      alt: form.alt.value.trim(),
      stock: form.stock.value.trim(),
      description: form.description.value.trim(),
    };
    if (applyShopEdit((src) => upsertProductInSource(src, actor, product), editing ? "Product saved" : "Product added")) {
      renderShop.editingSku = null;
      renderShop();
    }
  });
  const productCancel = $("#productCancel");
  if (productCancel) productCancel.addEventListener("click", () => { renderShop.editingSku = null; renderShop(); });
  panel.querySelectorAll("[data-edit-product]").forEach((btn) =>
    btn.addEventListener("click", () => { renderShop.editingSku = btn.dataset.editProduct; renderShop(); }),
  );
  panel.querySelectorAll("[data-delete-product]").forEach((btn) =>
    btn.addEventListener("click", () => {
      if (applyShopEdit((src) => deleteProductFromSource(src, actor, btn.dataset.deleteProduct), "Product deleted")) {
        renderShop.editingSku = null;
        renderShop();
      }
    }),
  );
  $("#discountForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.target;
    const discount = {
      ...(editingDiscount || {}),
      code: form.code.value.trim().toUpperCase(),
      percent: form.percent.value.trim(),
      amount: form.amount.value.trim(),
    };
    if (applyShopEdit((src) => upsertDiscountInSource(src, actor, discount), editingDiscount ? "Discount saved" : "Discount added")) {
      renderShop.editingCode = null;
      renderShop();
    }
  });
  const discountCancel = $("#discountCancel");
  if (discountCancel) discountCancel.addEventListener("click", () => { renderShop.editingCode = null; renderShop(); });
  panel.querySelectorAll("[data-edit-discount]").forEach((btn) =>
    btn.addEventListener("click", () => { renderShop.editingCode = btn.dataset.editDiscount; renderShop(); }),
  );
  panel.querySelectorAll("[data-delete-discount]").forEach((btn) =>
    btn.addEventListener("click", () => {
      if (applyShopEdit((src) => deleteDiscountFromSource(src, actor, btn.dataset.deleteDiscount), "Discount deleted")) {
        renderShop.editingCode = null;
        renderShop();
      }
    }),
  );
  $("#orderFilterForm").addEventListener("submit", (event) => {
    event.preventDefault();
    renderShop.orderQuery = event.target.query.value.trim();
    renderShop.orderStatus = event.target.status.value;
    renderShop();
  });
  panel.querySelectorAll("[data-order-status]").forEach((form) =>
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      shopAction(() => {
        const { orders: next, email } = setOrderStatusWithEmail(
          orders, actor, { currency: "£", storeName: state.projectName },
          form.dataset.orderStatus, form.status.value,
        );
        saveOrders(next);
        if (email) toast(`Status saved — customer email ready for ${email.to} (sends via your mail route)`);
      }, "Order status saved");
    }),
  );
  panel.querySelectorAll("[data-order-note]").forEach((form) =>
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      shopAction(() => {
        saveOrders(addOrderNoteInStudio(orders, actor, form.dataset.orderNote, {
          text: form.text.value.trim(),
          visibility: form.visibility.value,
        }));
      }, "Order note added");
    }),
  );
  panel.querySelectorAll("[data-order-refund]").forEach((form) =>
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      shopAction(() => {
        const result = refundOrderInStudio(
          orders, actor, { currency: "£", storeName: state.projectName, refundsEndpoint: "" },
          form.dataset.orderRefund,
          { amount: form.amount.value.trim(), reason: form.reason.value.trim(), restock: form.restock.value === "yes" },
        );
        saveOrders(result.orders);
        toast(result.gatewayRequest
          ? "Refund sent to your backend for the payment provider"
          : "Manual refund recorded — send the money back by your usual route, then mark it processed");
      });
    }),
  );
  $("#customerSearchForm").addEventListener("submit", (event) => {
    event.preventDefault();
    renderShop.customerQuery = event.target.query.value.trim();
    renderShop();
  });
  panel.querySelectorAll("[data-customer-note]").forEach((form) =>
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      shopAction(() => {
        const next = updateCustomerNote(customers, actor, form.dataset.customerNote, form.notes.value.trim());
        const saved = next.find((c) => c.email === form.dataset.customerNote);
        customerNotes[form.dataset.customerNote] = saved ? saved.notes : form.notes.value.trim();
        try { localStorage.setItem("kelik-customer-notes", JSON.stringify(customerNotes)); } catch (e) { /* ignore */ }
      }, "Customer note saved");
    }),
  );
  $("#reportForm").addEventListener("submit", (event) => {
    event.preventDefault();
    renderShop.reportFrom = event.target.from.value;
    renderShop.reportTo = event.target.to.value;
    renderShop();
  });
  $("#reportCsv").addEventListener("click", () => {
    download("kelik-sales-report.csv", salesReportCsv(report), "text/csv");
    toast("Sales report CSV downloaded");
  });
  panel.querySelectorAll("[data-refund-status]").forEach((form) =>
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const [orderId, refundId] = form.dataset.refundStatus.split("|");
      shopAction(() => {
        saveOrders(setRefundStatusInStudio(orders, actor, orderId, refundId, form.status.value));
      }, "Refund status saved");
    }),
  );
  panel.querySelectorAll("[data-review]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const [reviewId, status] = btn.dataset.review.split("|");
      shopAction(() => {
        const next = moderateReview(reviews, actor, reviewId, status);
        const byId = new Map(next.map((r) => [r.id, r]));
        saveLocalEntries(reviewEntries.map((entry) => ({ key: entry.key, item: byId.get(entry.item.id) ?? entry.item })));
      }, `Review ${status}`);
    }),
  );
  panel.querySelectorAll("[data-abandoned-recovered]").forEach((btn) =>
    btn.addEventListener("click", () => {
      shopAction(() => {
        if (!canManage) throw new Error(`Role "${actor.role}" cannot manage abandoned carts`);
        saveLocalEntries(abandonedEntries.map((entry) => ({
          key: entry.key,
          item: entry.item.id === btn.dataset.abandonedRecovered
            ? { ...entry.item, recoveredOrderId: "marked-recovered" }
            : entry.item,
        })));
      }, "Cart marked recovered — no more reminders");
    }),
  );
  const form = $("#teamInviteForm");
  if (form) {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const email = form.email.value.trim().toLowerCase();
      const role = form.role.value;
      shopAction(() => {
        const next = inviteTeamMember(team, actor, email, role);
        try { localStorage.setItem("kelik-team", JSON.stringify(next)); } catch (e) { /* ignore */ }
      }, `Invited ${email} as ${role} — the invite email sends from your SMTP route (Settings tab)`);
    });
  }
}
renderShop.editingSku = null;
renderShop.editingCode = null;
renderShop.orderQuery = "";
renderShop.orderStatus = "";
renderShop.customerQuery = "";
renderShop.reportFrom = "";
renderShop.reportTo = "";

/* Form inbox + version history (3.20): enquiries with reply
   status (new/replied/done) and publish snapshots with
   verify-gated one-click rollback, over the pure models in
   src/studio/inbox.ts + versions.ts. Local mode is labelled:
   rows/snapshots live in this browser; with the editor backend
   the same roles are enforced server-side and history lives in
   the site's publish history. Kelik stores nothing centrally. */
const VERSIONS_KEY = "kelik-versions-v1";

function loadVersions() {
  try {
    const parsed = JSON.parse(localStorage.getItem(VERSIONS_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) { return []; }
}

function saveVersions(versions) {
  try {
    localStorage.setItem(VERSIONS_KEY, JSON.stringify(versions));
    return true;
  } catch (e) { return false; }
}

/** Compile + proof-verify every page; the publish/rollback gate. */
function verifyPages(pages, files, projectName) {
  const map = { ...files };
  for (const page of pages) map[page.file] = page.source;
  let config = {};
  try { config = JSON.parse(map["kelik.json"] ?? "{}"); } catch (e) { config = {}; }
  config.name = slugify(projectName);
  config.entry = pages[0].file;
  config.outDir = config.outDir ?? "dist";
  config.target = config.target ?? "html";
  config.pages = pages.map((p) => ({ file: p.file, path: p.path, label: p.name }));
  map["kelik.json"] = `${JSON.stringify(config, null, 2)}\n`;
  let build;
  try {
    build = buildProject(map);
  } catch (err) {
    return { ok: false, claimsPassed: 0, claimsTotal: 0,
      problems: [`Build failed: ${err instanceof Error ? err.message : String(err)}`] };
  }
  const problems = [];
  let claimsPassed = 0;
  let claimsTotal = 0;
  for (const page of build.pages) {
    for (const d of page.result.diagnostics) {
      if (d.severity === "error") problems.push(`${page.file}: ${d.code} ${d.message}`);
    }
    if (page.result.html === null) {
      if (!problems.some((p) => p.startsWith(`${page.file}:`))) {
        problems.push(`${page.file}: did not compile`);
      }
      continue;
    }
    const report = verifyDocument(page.result.html);
    claimsTotal += report.claims.length;
    claimsPassed += report.claims.filter((c) => c.ok).length;
    for (const claim of report.claims) {
      if (!claim.ok) problems.push(`${page.file}: proof claim "${claim.name}" failed`);
    }
  }
  if (build.pages.length === 0) problems.push("No pages compiled");
  return { ok: problems.length === 0, claimsPassed, claimsTotal, problems };
}

function renderInbox() {
  const panel = $("#tab-inbox");
  const actor = shopActor();
  const canManage = teamCan(actor.role, "manage-enquiries");
  const canPublish = teamCan(actor.role, "publish");
  const localEntries = loadLocalEntries("kelik-enquiries-")
    .map((entry) => ({ key: entry.key, item: normaliseEnquiry(entry.item, "local") }));
  let statusOverlay = {};
  try { statusOverlay = JSON.parse(localStorage.getItem("kelik-enquiry-status") || "{}"); }
  catch (e) { statusOverlay = {}; }
  const backendRows = (renderInbox.backendRows || [])
    .map((row) => (statusOverlay[row.id] ? { ...row, status: statusOverlay[row.id] } : row));
  const all = [...backendRows, ...localEntries.map((entry) => entry.item)];
  const shown = formInbox(all, {
    status: renderInbox.status || undefined,
    query: renderInbox.query,
  });
  const counts = enquiryCounts(all);
  const forms = siteForms(state.pages);
  const versions = listVersions(loadVersions());
  const endpoint = (() => {
    try { return localStorage.getItem("kelik-enquiry-endpoint") || ""; } catch (e) { return ""; }
  })();
  const readOnlyNote = canManage ? "" :
    `<p class="prop-empty">You are viewing as <strong>${esc(actor.role)}</strong> — read-only. Switch role above to reply or publish; with a backend connected, roles are enforced server-side.</p>`;

  panel.innerHTML =
    `<h3>Form inbox (${all.length})</h3>` +
    `<p>${esc(enquirySourceLabel(backendRows.length > 0 ? "backend" : "local", all.length))}</p>` +
    `<label>Acting role <select id="inboxRole">` +
    ["owner", "editor", "viewer"].map((role) =>
      `<option value="${role}"${actor.role === role ? " selected" : ""}>${role}</option>`).join("") +
    `</select></label> ` +
    `<span class="prop-empty">Owner/editor manage enquiries and publish; viewer is read-only.</span>` +
    readOnlyNote +
    (forms.length === 0
      ? `<p class="prop-empty">No forms on this site yet — add a FORM with an ACTION, or a DATAFORM, and enquiries will have somewhere to land.</p>`
      : forms.map((form) =>
          `<p class="shop-row"><span><strong>${esc(form.page)}</strong> · ${form.kind === "dataform" ? `DATAFORM "${esc(form.table)}"` : `FORM${form.host ? ` → ${esc(form.host)}` : ""}`} — ${esc(form.note)}</span></p>`,
        ).join("")) +
    `<form id="enquiryBackendForm" class="shop-form">` +
    `<label>Your backend enquiry endpoint (https, returns JSON) <input name="endpoint" type="url" value="${esc(endpoint)}" placeholder="https://example.co.uk/api/enquiries"></label>` +
    `<div class="shop-actions"><button class="btn" type="submit">Load from backend</button></div></form>` +
    `<p id="enquiryBackendStatus" role="status">${esc(renderInbox.backendStatus || "")}</p>` +
    `<p><strong>${counts.new} new</strong> · ${counts.replied} replied · ${counts.done} done</p>` +
    `<form id="enquiryFilterForm" class="shop-form">` +
    `<label>Search enquiries <input name="query" type="search" value="${esc(renderInbox.query)}" placeholder="Name, email, phone or message"></label>` +
    `<label>Status <select name="status"><option value="">All</option>` +
    ENQUIRY_STATUSES.map((s) => `<option value="${s}"${renderInbox.status === s ? " selected" : ""}>${s}</option>`).join("") +
    `</select></label>` +
    `<div class="shop-actions"><button class="btn" type="submit">Filter</button></div></form>` +
    (shown.length === 0
      ? `<p class="prop-empty">${all.length === 0
          ? "No enquiries here yet. Live-site enquiries go to your form endpoint above — load your backend to read them in Studio."
          : "No enquiries match that filter."}</p>`
      : shown.map((enquiry) =>
          `<div class="shop-card"><p><strong>${esc(enquiry.name || "No name")}</strong> · ` +
          `<span class="inbox-status" data-status="${esc(enquiry.status)}">${esc(enquiry.status)}</span> · ` +
          `${esc(String(enquiry.createdAt).slice(0, 16).replace("T", " "))} · ${enquiry.source === "backend" ? "live backend" : "this browser"}` +
          `${enquiry.form ? ` · ${esc(enquiry.form)}` : ""}</p>` +
          `<p>${enquiry.email ? `<a href="mailto:${esc(enquiry.email)}">${esc(enquiry.email)}</a>` : "No email"}` +
          `${enquiry.phone ? ` · <a href="tel:${esc(enquiry.phone.replace(/[^+0-9]/g, ""))}">${esc(enquiry.phone)}</a>` : ""}</p>` +
          (enquiry.message ? `<p>${esc(enquiry.message)}</p>` : "") +
          `<div class="shop-actions">` +
          (enquiry.email
            ? `<a class="btn btn-small" href="mailto:${esc(enquiry.email)}?subject=${encodeURIComponent(`Re: your enquiry to ${state.projectName}`)}">Reply by email</a>`
            : "") +
          ENQUIRY_STATUSES.filter((s) => s !== enquiry.status).map((s) =>
            `<button class="btn btn-small" type="button" data-enquiry-status="${esc(enquiry.id)}" data-status="${s}" ${canManage ? "" : "disabled"}>Mark ${s}</button>`,
          ).join("") +
          `</div></div>`,
        ).join("")) +

    `<h3>Version history (${versions.length})</h3>` +
    `<p>Publishing takes a snapshot of every page. Rollback re-checks that version first and restores it only if verify passes — if it fails, your current version stays exactly as it is. Snapshots here live in this browser (local mode); with the editor backend they live in the site's publish history.</p>` +
    `<form id="publishSnapshotForm" class="shop-form">` +
    `<label>Publish summary <input name="summary" type="text" placeholder="What changed?"></label>` +
    `<div class="shop-actions"><button class="btn btn-primary" type="submit" ${canPublish ? "" : "disabled"}>Publish &amp; snapshot</button></div></form>` +
    `<p id="versionStatus" role="status">${esc(renderInbox.versionStatus || "")}</p>` +
    (versions.length === 0
      ? `<p class="prop-empty">No versions yet — publish once and the snapshot appears here for one-click rollback.</p>`
      : versions.map((version, index) =>
          `<p class="shop-row"><span><strong>${index === 0 ? "Current · " : ""}${esc(version.id)}</strong> — ${esc(versionLabel(version))} · by ${esc(version.by)}</span>` +
          `<span class="shop-row-actions"><button class="btn btn-small" type="button" data-rollback="${esc(version.id)}" ${canPublish && index !== 0 ? "" : "disabled"}>Roll back to this version</button></span></p>`,
        ).join(""));

  $("#inboxRole").addEventListener("change", (event) => {
    try { localStorage.setItem("kelik-shop-role", event.target.value); } catch (e) { /* ignore */ }
    renderInbox();
  });
  $("#enquiryFilterForm").addEventListener("submit", (event) => {
    event.preventDefault();
    renderInbox.query = event.target.query.value;
    renderInbox.status = event.target.status.value;
    renderInbox();
  });
  $("#enquiryBackendForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const url = event.target.endpoint.value.trim();
    try { localStorage.setItem("kelik-enquiry-endpoint", url); } catch (e) { /* ignore */ }
    renderInbox.backendStatus = "Loading enquiries from your backend…";
    renderInbox();
    try {
      renderInbox.backendRows = await fetchEnquiries(url, (u, init) => fetch(u, init));
      renderInbox.backendStatus =
        `Loaded ${renderInbox.backendRows.length} enquiries from your backend. Reply status you set here is kept in this browser until your backend accepts status updates.`;
    } catch (err) {
      renderInbox.backendRows = [];
      renderInbox.backendStatus = err instanceof Error ? err.message : String(err);
    }
    renderInbox();
  });
  panel.querySelectorAll("[data-enquiry-status]").forEach((btn) =>
    btn.addEventListener("click", () => {
      try {
        const next = setEnquiryStatus(all, actor, btn.dataset.enquiryStatus, btn.dataset.status);
        const byId = new Map(next.map((enquiry) => [enquiry.id, enquiry]));
        saveLocalEntries(localEntries.map((entry) => ({
          key: entry.key,
          item: byId.get(entry.item.id) ?? entry.item,
        })));
        for (const enquiry of next) {
          if (enquiry.source === "backend") statusOverlay[enquiry.id] = enquiry.status;
        }
        try { localStorage.setItem("kelik-enquiry-status", JSON.stringify(statusOverlay)); }
        catch (e) { /* ignore */ }
        toast(`Enquiry marked ${btn.dataset.status}`);
      } catch (err) {
        toast(err instanceof Error ? err.message : String(err));
      }
      renderInbox();
    }),
  );
  $("#publishSnapshotForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const summary = event.target.summary.value.trim() || "Published from Kelik Studio";
    try {
      const verify = verifyPages(state.pages, state.files, state.projectName);
      const snapshot = createVersionSnapshot(actor, {
        projectName: state.projectName,
        pages: state.pages,
        files: state.files,
        summary,
        verify,
      });
      const saved = saveVersions(addVersion(loadVersions(), snapshot));
      renderInbox.versionStatus = saved
        ? `Published and snapshot saved (${snapshot.id}, verify ${verify.claimsPassed}/${verify.claimsTotal}). Deploy the files from the Deploy plan tab to put this version live.`
        : "Verify passed, but this browser could not store the snapshot (storage full). Export the project to keep a copy.";
      toast(saved ? "Published — snapshot saved" : "Snapshot could not be stored");
    } catch (err) {
      renderInbox.versionStatus = err instanceof Error ? err.message : String(err);
      toast("Publish stopped by the verify gate");
    }
    renderInbox();
  });
  panel.querySelectorAll("[data-rollback]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const versionsNow = loadVersions();
      let plan;
      try {
        plan = planRollback(versionsNow, actor, btn.dataset.rollback,
          (snapshot) => verifyPages(snapshot.pages, snapshot.files, snapshot.projectName));
      } catch (err) {
        renderInbox.versionStatus = err instanceof Error ? err.message : String(err);
        renderInbox();
        return;
      }
      if (!plan.ok) {
        renderInbox.versionStatus = plan.error;
        toast("Rollback stopped — current version kept");
        renderInbox();
        return;
      }
      state.projectName = plan.restored.projectName;
      state.pages = plan.restored.pages.map((page) => ({ ...page }));
      state.files = { ...plan.restored.files };
      state.current = 0;
      state.selected = 0;
      const entry = createVersionSnapshot(actor, {
        projectName: state.projectName,
        pages: state.pages,
        files: state.files,
        summary: `Went back to version ${plan.restored.id}`,
        verify: plan.verify,
        rollbackOf: plan.restored.id,
      });
      saveVersions(addVersion(versionsNow, entry));
      renderInbox.versionStatus =
        `Rolled back to ${plan.restored.id} (verify ${plan.verify.claimsPassed}/${plan.verify.claimsTotal}). Deploy from the Deploy plan tab to put it live.`;
      refresh();
      renderInbox();
      toast(`Rolled back to ${plan.restored.id}`);
    }),
  );
}
renderInbox.query = "";
renderInbox.status = "";
renderInbox.backendRows = [];
renderInbox.backendStatus = "";
renderInbox.versionStatus = "";

/* Settings (spec 3.18): SMTP model, update check, domain wizard.
   Secrets are never typed into Studio: the SMTP password lives
   only in the merchant backend environment (env block below). */
let latestVersion = null;
function renderUpdateBanner() {
  const banner = $("#updateBanner");
  if (!banner) return;
  const status = updateStatus(COMPILER_VERSION, latestVersion);
  if (!status.available) { banner.hidden = true; return; }
  banner.hidden = false;
  banner.innerHTML =
    `<strong>Kelik ${esc(status.latest)} is available</strong> (you have ${esc(status.current)}). ` +
    `<a href="${esc(status.changelogUrl)}" target="_blank" rel="noopener">What changed</a> · ` +
    `Update with <code>${esc(status.command)}</code>, then rebuild — Studio switches only when the verify gate passes, with rollback from Form Inbox. ` +
    `<button class="btn btn-small" type="button" id="copyUpdateCmd">Copy update command</button>`;
  const btn = $("#copyUpdateCmd");
  if (btn) btn.addEventListener("click", () => {
    if (navigator.clipboard) navigator.clipboard.writeText(status.command);
    toast("Update command copied: " + status.command);
  });
}

function loadSmtp() {
  try {
    return { host: "", port: 587, secure: false, username: "", fromName: "", fromEmail: "", endpoint: "",
      ...JSON.parse(localStorage.getItem("kelik-smtp") || "{}") };
  } catch (e) {
    return { host: "", port: 587, secure: false, username: "", fromName: "", fromEmail: "", endpoint: "" };
  }
}

/* Head & Footer (spec 3.20.4): custom head links/meta + footer
   links/text, same model as editor Studio. Site-wide writes
   every page; page scope writes the current page. */
function renderHeadFooter() {
  const panel = $("#tab-headfooter");
  const data = headFooterFromSource(currentPage().source);
  const row = (kind, fields, values) =>
    `<div class="shop-row hf-row" data-kind="${kind}">` +
    fields.map((f) =>
      f.options
        ? `<label>${esc(f.label)} <select data-field="${f.key}">${f.options.map((o) => `<option value="${o}"${values[f.key] === o ? " selected" : ""}>${o}</option>`).join("")}</select></label>`
        : `<label>${esc(f.label)} <input data-field="${f.key}" type="text" value="${esc(values[f.key] ?? "")}" placeholder="${esc(f.placeholder ?? "")}"></label>`,
    ).join("") +
    `<button class="btn btn-small" type="button" data-hf-remove>Remove</button></div>`;
  const addLabels = { links: "Add head link", meta: "Add meta tag", footerLinks: "Add footer link", footerText: "Add footer text" };
  const section = (title, hint, kind, fields, rows, blank) =>
    `<h3>${esc(title)}</h3><p>${esc(hint)}</p><div data-hf-list="${kind}">` +
    (rows.length ? rows.map((r) => row(kind, fields, r)).join("") : `<p class="prop-empty">None yet — add one below.</p>`) +
    `</div><button class="btn" type="button" data-hf-add="${kind}">${addLabels[kind]}</button>`;
  panel.innerHTML =
    `<div id="hfbMount"></div><hr>` +
    
    `<p>Your website has one header and one footer, defined once in the shared layout (Appearance → Site editor) and shown on every page, post, archive, 404, search and shop page automatically. Edit it once and every page updates. A page hides it only when you explicitly set LAYOUT "none" on that page.</p><p>Add your own head links and meta tags (SEO, site verification, feeds, icons) and footer links and text on <strong>${esc(currentPage().name)}</strong>, or apply to the whole website.</p>` +
    `<label>Scope <select id="hfScope"><option value="page">Only this page: ${esc(currentPage().name)}</option><option value="site">Whole website (every page)</option></select></label>` +
    section("Head links", "rel + https address (+ optional type). Stylesheets and scripts are refused here.", "links",
      [{ key: "rel", label: "rel", placeholder: "alternate" }, { key: "href", label: "Address (https)", placeholder: "https://example.com/feed.xml" }, { key: "type", label: "Type (optional)", placeholder: "application/rss+xml" }],
      data.links) +
    section("Meta tags", "Kind name (robots, google-site-verification) or property (og:locale). Charset, viewport and refresh are refused.", "meta",
      [{ key: "kind", label: "Kind", options: ["name", "property"] }, { key: "key", label: "Key", placeholder: "robots" }, { key: "content", label: "Content", placeholder: "index,follow" }],
      data.meta) +
    section("Footer links", "Shown in a footer nav. https, mailto:, tel: or site-relative addresses.", "footerLinks",
      [{ key: "label", label: "Label", placeholder: "Privacy" }, { key: "href", label: "Address", placeholder: "https://example.com/privacy" }],
      data.footerLinks) +
    section("Footer text", "Plain-text lines such as copyright. No HTML.", "footerText",
      [{ key: "text", label: "Text", placeholder: "Copyright 2026 Your Business" }],
      data.footerText.map((text) => ({ text }))) +
    `<div class="shop-actions"><button class="btn btn-primary" type="button" id="hfSave">Save head &amp; footer (draft)</button></div>` +
    `<p id="hfStatus" role="status"></p>`;

  const blanks = {
    links: { rel: "", href: "", type: "" },
    meta: { kind: "name", key: "", content: "" },
    footerLinks: { label: "", href: "" },
    footerText: { text: "" },
  };
  const fieldsOf = {
    links: [{ key: "rel", label: "rel" }, { key: "href", label: "Address (https)" }, { key: "type", label: "Type (optional)" }],
    meta: [{ key: "kind", label: "Kind", options: ["name", "property"] }, { key: "key", label: "Key" }, { key: "content", label: "Content" }],
    footerLinks: [{ key: "label", label: "Label" }, { key: "href", label: "Address" }],
    footerText: [{ key: "text", label: "Text" }],
  };
  panel.querySelectorAll("[data-hf-add]").forEach((btn) => btn.addEventListener("click", () => {
    const kind = btn.dataset.hfAdd;
    const list = panel.querySelector(`[data-hf-list="${kind}"]`);
    const empty = list.querySelector(".prop-empty");
    if (empty) empty.remove();
    list.insertAdjacentHTML("beforeend", row(kind, fieldsOf[kind], blanks[kind]));
    wireRemove();
  }));
  const wireRemove = () => panel.querySelectorAll("[data-hf-remove]").forEach((btn) => {
    btn.onclick = () => {
      if (!confirm("Risk warning: remove this entry? Once published, search engines and visitors will no longer see it. You can re-add it later.")) return;
      btn.closest(".hf-row").remove();
    };
  });
  wireRemove();

  if (window.KelikHeaderFooterBuilder) {
    const layoutPages = state.pages.filter((p) => p.file.startsWith("layouts/") && p.file.endsWith(".kelik"));
    const library = [{ name: "main", isDefault: true }];
    for (const p of layoutPages) {
      const name = p.file.replace(/^layouts\//, "").replace(/\.kelik$/, "");
      if (name !== "main") library.push({ name, isDefault: false });
    }
    window.KelikHeaderFooterBuilder.mount($("#hfbMount"), {
      siteName: state.projectName,
      library,
      pages: state.pages
        .filter((p) => !p.file.startsWith("layouts/"))
        .map((p) => ({ file: p.file, label: p.name || p.file, layout: pageLayoutAssignment(p.source) })),
      onAssign: async (file, layout) => {
        const page = state.pages.find((p) => p.file === file);
        if (page) page.source = assignLayoutToPage(page.source, layout);
        refresh();
        toast(layout ? `Page now uses the "${layout}" header/footer` : "Page now uses the default header/footer");
      },
      onSave: async (design, name) => {
        const problems = validateHeaderFooterDesign(design);
        if (problems.length > 0) throw new Error(problems.join(" "));
        const slug = (name || "main").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "main";
        const file = `layouts/${slug}.kelik`;
        const layoutPage = state.pages.find((p) => p.file === file);
        if (layoutPage) {
          layoutPage.source = applyHeaderFooterDesign(layoutPage.source, design);
        } else {
          state.pages.push({
            file, path: `layouts/${slug}.html`,
            name: slug === "main" ? "Shared layout" : `Layout: ${slug}`,
            source: layoutFromDesign(design, state.projectName, slug),
          });
        }
        refresh();
        toast(slug === "main"
          ? "Default header & footer design saved to every page"
          : `Header/footer design "${slug}" saved — assign it to pages above`);
      },
    });
  }

  $("#hfSave").addEventListener("click", () => {
    const collect = (kind) => [...panel.querySelectorAll(`.hf-row[data-kind="${kind}"]`)].map((el) => {
      const out = {};
      el.querySelectorAll("[data-field]").forEach((input) => { out[input.dataset.field] = input.value.trim(); });
      return out;
    });
    const payload = {
      links: collect("links").filter((r) => r.rel !== "" || r.href !== ""),
      meta: collect("meta").filter((r) => r.key !== "" || r.content !== ""),
      footerLinks: collect("footerLinks").filter((r) => r.label !== "" || r.href !== ""),
      footerText: collect("footerText").map((r) => r.text).filter((t) => t !== ""),
    };
    const problems = validateHeadFooterData(payload);
    const status = $("#hfStatus");
    if (problems.length > 0) { status.textContent = `Refused: ${problems.join(" ")} Nothing was saved.`; return; }
    const risky = payload.links.some((l) => l.rel.toLowerCase() === "canonical") ||
      payload.meta.some((m) => /verification|robots/i.test(m.key));
    if (risky && !riskConfirm("Verification / SEO tag warning", [
      "Verification, canonical and robots tags control how search engines see this site.",
      "A wrong value can remove pages from search results or break site ownership verification.",
    ])) { status.textContent = "Not saved — risk not confirmed. Nothing changed."; return; }
    const scope = $("#hfScope").value;
    const targets = scope === "site" ? state.pages : [currentPage()];
    for (const page of targets) page.source = applyHeadFooterToSource(page.source, payload);
    refresh();
    renderHeadFooter();
    $("#hfStatus").textContent = scope === "site"
      ? "Saved to every page. Publish/deploy to make it live."
      : `Saved to ${currentPage().name}. Publish/deploy to make it live.`;
    toast("Head & footer saved");
  });
}

/* Admin and Account & badge are separate screens, as on
 * localhost. Admin = Lists & prices / Colours / Business
 * details (editor renderAdmin wording, adapted to this
 * browser copy). Account & badge = Account / Verified badge /
 * How Kelik keeps your site safe (editor renderSettings),
 * plus this hosted copy's real Email (SMTP), Kelik updates
 * and Custom domain sections. */
let adminTab = "lists";
let adminStatus = "";

function adminTables() {
  const seen = new Set();
  const tables = [];
  for (const page of state.pages) {
    for (const table of listDataTables(page.source)) {
      const key = `${page.file}:${table.name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      tables.push({ ...table, pageName: page.name });
    }
  }
  return tables;
}

function adminStyleColours(source) {
  const style = /^\s*STYLE\s*$([\s\S]*?)^\s*END STYLE\s*$/m.exec(source)?.[1] || "";
  const pick = (block, prop) =>
    new RegExp(`^\\s*${prop}\\s+"(#[0-9a-fA-F]{6})"`, "m").exec(block)?.[1] || "";
  const button = /^\s*BUTTON\s*$([\s\S]*?)^\s*END BUTTON\s*$/m.exec(style)?.[1] || "";
  const link = /^\s*LINK\s*$([\s\S]*?)^\s*END LINK\s*$/m.exec(style)?.[1] || "";
  return [
    { id: "background", label: "Background", value: pick(style, "BACKGROUND") },
    { id: "text", label: "Text", value: pick(style, "COLOR") },
    { id: "button-background", label: "Button background", value: pick(button, "BACKGROUND") },
    { id: "button-text", label: "Button text", value: pick(button, "COLOR") },
    { id: "link", label: "Link", value: pick(link, "COLOR") },
  ].filter((row) => row.value !== "");
}

function applyAdminColour(source, id, value) {
  const styleMatch = /^(\s*STYLE\s*$)([\s\S]*?)(^\s*END STYLE\s*$)/m.exec(source);
  if (!styleMatch) return source;
  let style = styleMatch[2];
  const replaceProp = (block, prop) =>
    block.replace(new RegExp(`^(\\s*${prop}\\s+")#[0-9a-fA-F]{6}(")`, "m"), `$1${value}$2`);
  const replaceInBlock = (blockName, prop) => {
    const re = new RegExp(`^(\\s*${blockName}\\s*$)([\\s\\S]*?)(^\\s*END ${blockName}\\s*$)`, "m");
    style = style.replace(re, (whole, open, inner, close) => open + replaceProp(inner, prop) + close);
  };
  if (id === "background") style = replaceProp(style, "BACKGROUND");
  else if (id === "text") style = replaceProp(style, "COLOR");
  else if (id === "button-background") replaceInBlock("BUTTON", "BACKGROUND");
  else if (id === "button-text") replaceInBlock("BUTTON", "COLOR");
  else if (id === "link") replaceInBlock("LINK", "COLOR");
  return source.slice(0, styleMatch.index) + styleMatch[1] + style + styleMatch[3] +
    source.slice(styleMatch.index + styleMatch[0].length);
}

function businessDetails() {
  const saved = state.businessDetails && typeof state.businessDetails === "object"
    ? state.businessDetails : {};
  const pageText = state.pages.map((page) => page.source || "").join("\n");
  const foundEmail = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.exec(pageText)?.[0] || "";
  const foundPhone = /\+44\s?\d{4}\s?\d{6}/.exec(pageText)?.[0] || "";
  return {
    NAME: saved.NAME || state.projectName || "",
    PHONE: saved.PHONE || foundPhone,
    EMAIL: saved.EMAIL || state.siteTools?.settings?.adminEmail || foundEmail,
    HOURS: saved.HOURS || "",
    AREA: saved.AREA || "",
    ADDRESS: saved.ADDRESS || "",
    URL: saved.URL || "",
  };
}

function renderAdmin() {
  const panel = $("#tab-admin");
  if (!panel) return;
  let body = "";
  if (adminTab === "lists") {
    const tables = adminTables();
    body = tables.length === 0
      ? `<div class="studio-card"><h3>No lists on this site yet</h3>` +
        `<p class="screen-sub">Lists (prices, reviews, passes) appear here when the site uses DATA tables. Text prices can be edited in Edit.</p></div>`
      : tables.map((table) =>
          `<div class="studio-card"><h3>${esc(table.name)}</h3>` +
          `<p class="screen-sub">On ${esc(table.pageName)} · ${esc(table.backend)} backend. Records are read and written through the Data tables screen and the live site; text prices on the pages themselves are edited in Edit.</p>` +
          `<div class="field-chips">${table.fields.map((f) =>
            `<span class="field-chip">${esc(f.name)} · ${esc(f.type)}${f.required ? ' <span class="flag">required</span>' : ""}</span>`).join("")}</div>` +
          `<div class="shop-actions"><button class="btn" type="button" data-admin-open="data">Open Data tables</button>` +
          `<button class="btn" type="button" data-admin-open="edit">Open Edit</button></div></div>`,
        ).join("");
  } else if (adminTab === "colours") {
    const colours = adminStyleColours(currentPage().source);
    body = `<div class="studio-card"><h3>Brand colours</h3>` +
      (colours.length === 0
        ? `<p class="screen-sub">No brand colours are set in this page's STYLE yet. The Customizer / Global Styles screen sets colours for the whole website.</p>` +
          `<div class="shop-actions"><button class="btn" type="button" data-admin-open="design">Open Customizer / Global Styles</button></div>`
        : colours.map((row) =>
            `<div class="shop-row"><label>${esc(row.label)} ` +
            `<input type="color" data-admin-colour-picker="${row.id}" value="${esc(row.value)}"> ` +
            `<input type="text" data-admin-colour="${row.id}" value="${esc(row.value)}" aria-label="${esc(row.label)} colour"></label>` +
            `<button class="btn btn-small" type="button" data-admin-colour-save="${row.id}">Save</button></div>`,
          ).join("") +
          `<p class="screen-sub">Saving applies the colour to every page's STYLE as a draft. Kelik checks that text stays readable on these colours when you publish.</p>`) +
      `</div>`;
  } else {
    const details = businessDetails();
    const fields = [
      ["NAME", "Business name"], ["PHONE", "Phone"], ["EMAIL", "Email"],
      ["HOURS", "Opening hours"], ["AREA", "Areas covered"], ["ADDRESS", "Address"], ["URL", "Website address"],
    ];
    body = `<div class="studio-card"><h3>Business details</h3>` +
      fields.map(([name, label]) =>
        `<div class="shop-row"><label>${esc(label)} ` +
        `<input type="text" data-admin-business="${name}" value="${esc(details[name])}"></label>` +
        `<button class="btn btn-small" type="button" data-admin-business-save="${name}" data-label="${esc(label)}">Save</button></div>`,
      ).join("") +
      `<p class="screen-sub">These details feed Google's business information. Text on the pages themselves is edited in Edit.</p></div>`;
  }
  panel.innerHTML =
    `<p class="screen-sub">Lists, colours and business details for this site. Layout changes live in the visual editor.</p>` +
    `<div class="segmented" role="group" aria-label="Admin">` +
    [["lists", "Lists & prices"], ["colours", "Colours"], ["settings", "Business details"]]
      .map(([id, label]) =>
        `<button class="seg-btn" type="button" data-admin-tab="${id}" aria-pressed="${adminTab === id}">${label}</button>`)
      .join("") + `</div>` +
    (adminStatus ? `<p role="status">${esc(adminStatus)}</p>` : "") + body;

  panel.querySelectorAll("[data-admin-tab]").forEach((btn) =>
    btn.addEventListener("click", () => { adminTab = btn.dataset.adminTab; adminStatus = ""; renderAdmin(); }));
  panel.querySelectorAll("[data-admin-open]").forEach((btn) =>
    btn.addEventListener("click", () => openStudioTab(btn.dataset.adminOpen)));
  panel.querySelectorAll("[data-admin-colour-picker]").forEach((picker) =>
    picker.addEventListener("input", () => {
      const text = panel.querySelector(`[data-admin-colour="${picker.dataset.adminColourPicker}"]`);
      if (text) text.value = picker.value.toUpperCase();
    }));
  panel.querySelectorAll("[data-admin-colour-save]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const id = btn.dataset.adminColourSave;
      const value = panel.querySelector(`[data-admin-colour="${id}"]`)?.value.trim().toUpperCase() || "";
      if (!/^#[0-9A-F]{6}$/.test(value)) {
        adminStatus = "Enter a colour like #0B6E4F first. Nothing was changed.";
        renderAdmin();
        return;
      }
      for (const page of state.pages) page.source = applyAdminColour(page.source, id, value);
      adminStatus = "Colour saved as a draft. Publish to make it live.";
      refresh();
      renderAdmin();
      toast("Brand colour saved");
    }));
  panel.querySelectorAll("[data-admin-business-save]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const name = btn.dataset.adminBusinessSave;
      const value = panel.querySelector(`[data-admin-business="${name}"]`)?.value.trim() || "";
      state.businessDetails = { ...businessDetails(), [name]: value };
      if (name === "NAME" && value) {
        state.projectName = value;
        if (state.siteTools?.settings) state.siteTools.settings.title = value;
        if (state.siteTools?.globalStyles?.identity) state.siteTools.globalStyles.identity.title = value;
      }
      if (name === "EMAIL" && state.siteTools?.settings) {
        state.siteTools.settings.adminEmail = value;
      }
      adminStatus = `${btn.dataset.label} saved as a draft. Publish to make it live.`;
      refresh();
      renderAdmin();
      toast(`${btn.dataset.label} saved`);
    }));
}

function renderSettings() {
  const panel = $("#tab-settings");
  const smtp = loadSmtp();
  const status = updateStatus(COMPILER_VERSION, latestVersion);
  const badgeOn = state.pages.some((page) => badgeFromSource(page.source));
  panel.innerHTML =
    `<div class="studio-card"><h3>Account</h3>` +
    `<p class="screen-sub">This hosted copy has no login — it works in your browser. Logins, two-factor authentication and password changes live in this website's own database Studio, where the owner login is stored in that database.</p>` +
    `<div class="shop-actions"><button class="btn" type="button" data-account-open="users">Open Users</button>` +
    `<button class="btn" type="button" data-account-open="database">Open Database</button></div></div>` +
    `<div class="studio-card"><h3>Verified badge</h3>` +
    `<p class="screen-sub">Show the small “Built with Kelik · verified” badge in this website’s footer. It is off for new websites; turning it on or off applies to every page of this website only.</p>` +
    `<label class="check-line"><input type="checkbox" id="badgeToggle"${badgeOn ? " checked" : ""}> Show verified badge</label>` +
    `<p id="badgeStatus" role="status"></p></div>` +
    `<div class="studio-card"><h3>How Kelik keeps your site safe</h3><ul>` +
    [
      "Every edit is checked by the compiler — broken pages cannot publish.",
      "Publishing runs a proof check and keeps the old site if anything fails.",
      "Login needs a password plus an authenticator code, with lockout after failed tries.",
      "Photos are checked and re-encoded; dangerous files are refused.",
      "Every login, edit and publish is written to the activity log.",
    ].map((line) => `<li>✓ ${esc(line)}</li>`).join("") + `</ul></div>` +
    `<h3>Email (SMTP)</h3>` +
    `<p>Order confirmations and team invites send from your own mail route. The SMTP password is never typed into Studio and never stored in site files — set it only in your backend/hosting environment using the env block below.</p>` +
    `<form id="smtpForm" class="shop-form">` +
    `<label>SMTP host <input name="host" type="text" value="${esc(smtp.host)}" placeholder="smtp.example.co.uk"></label>` +
    `<label>Port <input name="port" type="number" min="1" max="65535" value="${esc(smtp.port)}"></label>` +
    `<label>Username <input name="username" type="text" autocomplete="off" value="${esc(smtp.username)}" placeholder="hello@example.co.uk"></label>` +
    `<label>From name <input name="fromName" type="text" value="${esc(smtp.fromName)}" placeholder="Your business name"></label>` +
    `<label>From email <input name="fromEmail" type="email" value="${esc(smtp.fromEmail)}" placeholder="hello@example.co.uk"></label>` +
    `<label>Mail endpoint on your backend (https) <input name="endpoint" type="url" value="${esc(smtp.endpoint)}" placeholder="https://example.co.uk/api/mail"></label>` +
    `<label>Send test email to <input name="testTo" type="email" placeholder="you@example.co.uk"></label>` +
    `<div class="shop-actions"><button class="btn btn-primary" type="submit">Save SMTP settings</button>` +
    `<button class="btn" type="button" id="smtpTest">Send test email</button></div></form>` +
    `<p id="smtpStatus" role="status"></p>` +
    `<p>Set these on your backend/hosting (fill the password there only):</p>` +
    `<pre class="snippet" id="smtpEnv">${esc(smtpEnvBlock(smtp))}</pre>` +
    `<button class="btn btn-small" type="button" id="copySmtpEnv">Copy env block</button>` +
    `<h3>Kelik updates</h3>` +
    `<p>You have Kelik ${esc(status.current)}.${status.latest ? ` Latest published: ${esc(status.latest)}.` : " Latest version could not be checked (offline) — Studio keeps working."}</p>` +
    (status.available
      ? `<p><strong>Kelik ${esc(status.latest)} is available.</strong> <a href="${esc(status.changelogUrl)}" target="_blank" rel="noopener">Read the changelog</a>, then run <code>${esc(status.command)}</code>.</p>`
      : `<p>No update waiting. Update any time with <code>${esc(status.command)}</code>.</p>`) +
    `<ol class="deploy-steps">${status.switchPlan.map((step) => `<li>${esc(step)}</li>`).join("")}</ol>` +
    `<h3>Custom domain</h3>` +
    `<p>Enter your domain and where your hosting points, copy each DNS record into your domain provider, then check propagation. SSL is issued by your hosting once DNS resolves; www redirects to the main domain.</p>` +
    `<form id="domainForm" class="shop-form">` +
    `<label>Domain <input name="domain" type="text" placeholder="example.co.uk"></label>` +
    `<label>Hosting CNAME target <input name="cname" type="text" placeholder="cname.vercel-dns.com"></label>` +
    `<label>Or hosting A record (IP) <input name="arecord" type="text" placeholder="76.76.21.21"></label>` +
    `<div class="shop-actions"><button class="btn btn-primary" type="submit">Show DNS records</button></div></form>` +
    `<div id="domainRecords"></div>`;

  panel.querySelectorAll("[data-account-open]").forEach((btn) =>
    btn.addEventListener("click", () => openStudioTab(btn.dataset.accountOpen)));
  $("#badgeToggle").addEventListener("change", (event) => {
    const on = event.target.checked;
    for (const page of state.pages) page.source = applyBadgeToSource(page.source, on);
    refresh();
    $("#badgeStatus").textContent = on
      ? "Verified badge is now shown on every page. Publish/deploy to make it live."
      : "Verified badge is now hidden on every page. Publish/deploy to make it live.";
    toast(on ? "Verified badge shown" : "Verified badge hidden");
  });

  const readSmtp = () => {
    const form = $("#smtpForm");
    return {
      host: form.host.value.trim(),
      port: Number(form.port.value) || 587,
      secure: Number(form.port.value) === 465,
      username: form.username.value.trim(),
      fromName: form.fromName.value.trim(),
      fromEmail: form.fromEmail.value.trim(),
      endpoint: form.endpoint.value.trim(),
    };
  };
  $("#smtpForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const settings = readSmtp();
    const errors = validateSmtpSettings(settings);
    const out = $("#smtpStatus");
    if (errors.length > 0) { out.textContent = errors.join(" "); return; }
    try { localStorage.setItem("kelik-smtp", JSON.stringify(settings)); } catch (e) { /* ignore */ }
    $("#smtpEnv").textContent = smtpEnvBlock(settings);
    out.textContent = "SMTP settings saved in this browser (no password stored). Set the env block on your backend to go live.";
    toast("SMTP settings saved");
  });
  $("#smtpTest").addEventListener("click", async () => {
    const settings = readSmtp();
    const to = $("#smtpForm").testTo.value.trim() || settings.fromEmail;
    const out = $("#smtpStatus");
    out.textContent = "Sending test email…";
    const result = await sendMailViaBackend(settings, testEmailMessage(settings, to));
    out.textContent = result.detail;
  });
  $("#copySmtpEnv").addEventListener("click", () => {
    if (navigator.clipboard) navigator.clipboard.writeText($("#smtpEnv").textContent);
    toast("Env block copied — paste it into your backend/hosting settings");
  });
  $("#domainForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.target;
    const domain = normaliseDomain(form.domain.value);
    const holder = $("#domainRecords");
    if (!isValidDomain(domain)) {
      holder.innerHTML = `<p class="prop-empty">Enter a domain such as example.co.uk first.</p>`;
      return;
    }
    const records = domainDnsRecords(domain, {
      cnameTarget: form.cname.value.trim() || undefined,
      aRecord: form.arecord.value.trim() || undefined,
    });
    holder.innerHTML =
      records.map((r, i) =>
        `<p class="shop-row"><span><strong>${esc(r.type)}</strong> · host <code>${esc(r.host)}</code> · value <code>${esc(r.value)}</code><br>${esc(r.purpose)}</span>` +
        `<span class="shop-row-actions"><button class="btn btn-small" type="button" data-copy-record="${i}">Copy value</button>` +
        `<button class="btn btn-small" type="button" data-check-record="${i}">Check</button></span></p>` +
        `<p class="prop-empty" id="dns-result-${i}" role="status"></p>`,
      ).join("") +
      `<p>After saving these at your domain provider, propagation usually takes minutes to a few hours. Then enable SSL in your hosting and point www at the main domain.</p>`;
    holder.querySelectorAll("[data-copy-record]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const record = records[Number(btn.dataset.copyRecord)];
        if (navigator.clipboard) navigator.clipboard.writeText(record.value);
        toast(`${record.type} value copied`);
      }),
    );
    holder.querySelectorAll("[data-check-record]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const record = records[Number(btn.dataset.checkRecord)];
        const host = record.host === "@" ? domain : `${record.host}.${domain}`;
        const out = $(`#dns-result-${btn.dataset.checkRecord}`);
        out.textContent = `Checking ${host} ${record.type}…`;
        const result = await checkPropagation(host, record.type);
        out.textContent = result.ok
          ? `Live: ${host} ${record.type} → ${result.found.join(", ")}`
          : `Not visible yet for ${host} ${record.type} — DNS may still be propagating.`;
      }),
    );
  });
}

function renderSource() {
  if (document.activeElement !== els.sourceEditor) {
    els.sourceEditor.value = currentPage().source;
  }
}

function refresh({ props = true, sections = true } = {}) {
  compileCurrent();
  renderTopbar();
  if (sections) renderSections();
  renderPreview();
  if (props) renderProps();
  renderDiagnostics();
  renderSource();
  renderData();
  builder.sync();
  builder.attachPreview();
  save();
}

/** Apply a studio-core edit (a function returning new source). */
function applySourceEdit(edit, { select = null, keepProps = false, message = null, coalesceKey = null } = {}) {
  let next;
  try {
    next = edit();
  } catch (err) {
    toast(err instanceof Error ? err.message : String(err));
    return;
  }
  if (next === currentPage().source) return; // no-op edit: keep DOM (and the click in flight) intact
  currentPage().source = next;
  builder.record(next, coalesceKey);
  if (select !== null) state.selected = select;
  refresh({ props: !keepProps });
  if (message) toast(message);
}


/* ------------------------------------------------------------------ */
/* Parity with editor Studio 3.20.1: Pages, Themes, Database, risk     */
/* alerts. Hosted Studio runs in-browser: sample/local data is         */
/* labelled as such; nothing here claims a live backend.               */
/* ------------------------------------------------------------------ */

/* Synced with src/studio/themes.ts THEME_PRESETS (structure, fonts,
 * colours, tracking) — keep in step when a preset changes there.
 * A theme is not a recolour: hero, header, footer, homepage section
 * order, image treatment, typography and shop/blog styling differ. */
const THEME_PRESETS = [
  {
    "id": "editorial",
    "name": "Editorial",
    "description": "Magazine layout: narrow reading column, large serif headlines, left-aligned, hairline rules, square corners.",
    "palette": {
      "brand": "#7A1F2B",
      "accent": "#B7791F",
      "paper": "#FCFAF5",
      "ink": "#1F1B16",
      "surface": "#F1EADF",
      "muted": "#6B5D4F"
    },
    "fonts": {
      "heading": "Georgia, 'Times New Roman', Times, serif",
      "body": "Georgia, 'Times New Roman', Times, serif"
    },
    "radius": "2px",
    "buttonRadius": "2px",
    "shadow": "none",
    "sectionPadding": "80px 0",
    "headingTracking": "0.01em",
    "layout": {
      "containerWidth": "860px",
      "baseSize": "19px",
      "h1Size": "64px",
      "h2Size": "42px",
      "h3Size": "26px",
      "headingAlign": "left",
      "headingWeight": "700",
      "navSize": "15px",
      "header": "border",
      "cardPadding": "28px",
      "eyebrowTracking": "0.22em"
    },
    "structure": {
      "hero": {
        "type": "masthead-column",
        "composition": "single-column-hairline-rules",
        "align": "left"
      },
      "header": {
        "style": "masthead-hairline",
        "align": "center"
      },
      "footer": {
        "style": "colophon-hairline",
        "align": "left"
      },
      "homepageSections": [
        "hero",
        "lead-story",
        "pull-quote",
        "article-index",
        "newsletter-cta"
      ],
      "image": {
        "treatment": "duotone-frame",
        "aspect": "4/3",
        "gradientAngle": 160,
        "pattern": "rules"
      },
      "typography": {
        "headingTransform": "none",
        "headingStyle": "normal",
        "bodyLineHeight": "1.75"
      },
      "shop": {
        "layout": "editorial-list",
        "columns": 2,
        "cardStyle": "ruled-row",
        "priceStyle": "serif-inline"
      },
      "blog": {
        "layout": "article-index",
        "columns": 1,
        "cardStyle": "ruled-entry",
        "metaStyle": "dateline"
      }
    }
  },
  {
    "id": "bold-commerce",
    "name": "Bold Commerce",
    "description": "Shop-first layout: wide canvas, huge condensed centred headlines, pill buttons, chunky shadowed cards.",
    "palette": {
      "brand": "#D64541",
      "accent": "#6C3483",
      "paper": "#FFF9F5",
      "ink": "#2B1A24",
      "surface": "#FDEEE6",
      "muted": "#7A5A63"
    },
    "fonts": {
      "heading": "'Arial Narrow', 'Helvetica Neue Condensed', Arial, sans-serif",
      "body": "-apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    },
    "radius": "24px",
    "buttonRadius": "999px",
    "shadow": "card",
    "sectionPadding": "48px 0",
    "headingTracking": "0.01em",
    "layout": {
      "containerWidth": "1320px",
      "baseSize": "18px",
      "h1Size": "76px",
      "h2Size": "52px",
      "h3Size": "30px",
      "headingAlign": "center",
      "headingWeight": "800",
      "navSize": "17px",
      "header": "brand",
      "cardPadding": "20px",
      "eyebrowTracking": "0.08em"
    },
    "structure": {
      "hero": {
        "type": "full-bleed-offer",
        "composition": "centred-offer-over-media-band",
        "align": "center"
      },
      "header": {
        "style": "ink-banner-accent-rule",
        "align": "left"
      },
      "footer": {
        "style": "brand-cta-footer",
        "align": "center"
      },
      "homepageSections": [
        "hero",
        "product-grid",
        "offer-band",
        "reviews",
        "faq",
        "cta"
      ],
      "image": {
        "treatment": "saturated-pop",
        "aspect": "1/1",
        "gradientAngle": 135,
        "pattern": "diagonal"
      },
      "typography": {
        "headingTransform": "uppercase",
        "headingStyle": "normal",
        "bodyLineHeight": "1.55"
      },
      "shop": {
        "layout": "shop-grid-hero",
        "columns": 4,
        "cardStyle": "chunky-shadow",
        "priceStyle": "big-badge"
      },
      "blog": {
        "layout": "magazine-cards",
        "columns": 3,
        "cardStyle": "chunky-card",
        "metaStyle": "chip-row"
      }
    }
  },
  {
    "id": "minimal-portfolio",
    "name": "Minimal Portfolio",
    "description": "Gallery layout: quiet type, small headlines, lots of white space, no shadows, hairline cards.",
    "palette": {
      "brand": "#111111",
      "accent": "#E4572E",
      "paper": "#FFFFFF",
      "ink": "#111111",
      "surface": "#F4F4F4",
      "muted": "#5F5F5F"
    },
    "fonts": {
      "heading": "'Helvetica Neue', Helvetica, Arial, sans-serif",
      "body": "'Helvetica Neue', Helvetica, Arial, sans-serif"
    },
    "radius": "0px",
    "buttonRadius": "0px",
    "shadow": "none",
    "sectionPadding": "96px 0",
    "headingTracking": "0em",
    "layout": {
      "containerWidth": "980px",
      "baseSize": "17px",
      "h1Size": "40px",
      "h2Size": "30px",
      "h3Size": "20px",
      "headingAlign": "left",
      "headingWeight": "500",
      "navSize": "14px",
      "header": "plain",
      "cardPadding": "32px",
      "eyebrowTracking": "0.3em"
    },
    "structure": {
      "hero": {
        "type": "quiet-gallery",
        "composition": "offset-wordmark-whitespace",
        "align": "left"
      },
      "header": {
        "style": "bare-wordmark",
        "align": "left"
      },
      "footer": {
        "style": "single-line-inverse",
        "align": "left"
      },
      "homepageSections": [
        "hero",
        "gallery",
        "about",
        "services-list",
        "contact"
      ],
      "image": {
        "treatment": "bare-edge",
        "aspect": "3/2",
        "gradientAngle": 90,
        "pattern": "none"
      },
      "typography": {
        "headingTransform": "none",
        "headingStyle": "normal",
        "bodyLineHeight": "1.65"
      },
      "shop": {
        "layout": "gallery-shop",
        "columns": 3,
        "cardStyle": "borderless-tile",
        "priceStyle": "quiet-under"
      },
      "blog": {
        "layout": "minimal-list",
        "columns": 2,
        "cardStyle": "hairline-tile",
        "metaStyle": "small-caps-line"
      }
    }
  },
  {
    "id": "warm-local",
    "name": "Warm Local Business",
    "description": "Friendly local layout: centred serif headings, rounded cards, soft shadows, generous spacing.",
    "palette": {
      "brand": "#A45A43",
      "accent": "#7A7C46",
      "paper": "#FDF8F1",
      "ink": "#33231C",
      "surface": "#F6EBDD",
      "muted": "#7C6659"
    },
    "fonts": {
      "heading": "Georgia, 'Times New Roman', Times, serif",
      "body": "-apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    },
    "radius": "28px",
    "buttonRadius": "999px",
    "shadow": "soft",
    "sectionPadding": "64px 0",
    "headingTracking": "0em",
    "layout": {
      "containerWidth": "1120px",
      "baseSize": "18px",
      "h1Size": "54px",
      "h2Size": "40px",
      "h3Size": "26px",
      "headingAlign": "center",
      "headingWeight": "600",
      "navSize": "16px",
      "header": "plain",
      "cardPadding": "30px",
      "eyebrowTracking": "0.14em"
    },
    "structure": {
      "hero": {
        "type": "centred-welcome-card",
        "composition": "centred-card-over-soft-band",
        "align": "center"
      },
      "header": {
        "style": "soft-paper-bar",
        "align": "center"
      },
      "footer": {
        "style": "warm-contact-card",
        "align": "center"
      },
      "homepageSections": [
        "hero",
        "services",
        "about",
        "reviews",
        "visit",
        "cta"
      ],
      "image": {
        "treatment": "rounded-soft",
        "aspect": "5/4",
        "gradientAngle": 145,
        "pattern": "dots"
      },
      "typography": {
        "headingTransform": "none",
        "headingStyle": "italic",
        "bodyLineHeight": "1.7"
      },
      "shop": {
        "layout": "friendly-shelves",
        "columns": 3,
        "cardStyle": "rounded-soft-card",
        "priceStyle": "pill-price"
      },
      "blog": {
        "layout": "warm-cards",
        "columns": 2,
        "cardStyle": "rounded-story-card",
        "metaStyle": "friendly-date"
      }
    }
  },
  {
    "id": "dark-studio",
    "name": "Dark Studio",
    "description": "Dark layout: near-black canvas, left-aligned electric type, wide grid, glowing accent cards.",
    "palette": {
      "brand": "#2E7CF6",
      "accent": "#B6F09C",
      "paper": "#0B1220",
      "ink": "#EAF1FF",
      "surface": "#141E33",
      "muted": "#9DB2D8"
    },
    "fonts": {
      "heading": "'SF Mono', Consolas, 'Liberation Mono', monospace",
      "body": "-apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    },
    "radius": "16px",
    "buttonRadius": "999px",
    "shadow": "soft",
    "sectionPadding": "72px 0",
    "headingTracking": "0.04em",
    "dark": true,
    "layout": {
      "containerWidth": "1280px",
      "baseSize": "18px",
      "h1Size": "68px",
      "h2Size": "44px",
      "h3Size": "26px",
      "headingAlign": "left",
      "headingWeight": "800",
      "navSize": "15px",
      "header": "dark",
      "cardPadding": "26px",
      "eyebrowTracking": "0.18em"
    },
    "structure": {
      "hero": {
        "type": "split-dark-stage",
        "composition": "split-copy-media-dark",
        "align": "left"
      },
      "header": {
        "style": "dark-stage-bar",
        "align": "left"
      },
      "footer": {
        "style": "dark-terminal",
        "align": "left"
      },
      "homepageSections": [
        "hero",
        "work-grid",
        "capabilities",
        "process",
        "testimonial",
        "cta"
      ],
      "image": {
        "treatment": "neon-glow",
        "aspect": "16/9",
        "gradientAngle": 120,
        "pattern": "grid"
      },
      "typography": {
        "headingTransform": "uppercase",
        "headingStyle": "normal",
        "bodyLineHeight": "1.6"
      },
      "shop": {
        "layout": "dark-grid",
        "columns": 4,
        "cardStyle": "glow-tile",
        "priceStyle": "mono-price"
      },
      "blog": {
        "layout": "dark-journal",
        "columns": 3,
        "cardStyle": "glow-entry",
        "metaStyle": "mono-meta"
      }
    }
  },
  {
    "id": "classic-corporate",
    "name": "Classic Corporate",
    "description": "Structured business layout: brand header bar, measured type scale, tidy bordered cards, compact rhythm.",
    "palette": {
      "brand": "#1D3A8F",
      "accent": "#0E7C7B",
      "paper": "#F8FAFC",
      "ink": "#1E2A38",
      "surface": "#EAF0F6",
      "muted": "#5B6B7C"
    },
    "fonts": {
      "heading": "'Palatino Linotype', Palatino, Georgia, serif",
      "body": "'Segoe UI', 'Helvetica Neue', Arial, sans-serif"
    },
    "radius": "8px",
    "buttonRadius": "8px",
    "shadow": "card",
    "sectionPadding": "44px 0",
    "headingTracking": "0.02em",
    "layout": {
      "containerWidth": "1200px",
      "baseSize": "17px",
      "h1Size": "48px",
      "h2Size": "36px",
      "h3Size": "24px",
      "headingAlign": "left",
      "headingWeight": "700",
      "navSize": "16px",
      "header": "brand",
      "cardPadding": "22px",
      "eyebrowTracking": "0.1em"
    },
    "structure": {
      "hero": {
        "type": "structured-split",
        "composition": "split-copy-proof-panel",
        "align": "left"
      },
      "header": {
        "style": "corporate-brand-bar",
        "align": "left"
      },
      "footer": {
        "style": "corporate-columns",
        "align": "left"
      },
      "homepageSections": [
        "hero",
        "services-grid",
        "stats",
        "case-studies",
        "team",
        "cta"
      ],
      "image": {
        "treatment": "framed-proof",
        "aspect": "16/10",
        "gradientAngle": 180,
        "pattern": "checks"
      },
      "typography": {
        "headingTransform": "none",
        "headingStyle": "normal",
        "bodyLineHeight": "1.62"
      },
      "shop": {
        "layout": "catalogue-grid",
        "columns": 3,
        "cardStyle": "bordered-catalogue",
        "priceStyle": "table-price"
      },
      "blog": {
        "layout": "corporate-insights",
        "columns": 3,
        "cardStyle": "bordered-insight",
        "metaStyle": "category-line"
      }
    }
  }
];

/** Structure for any preset; imported/legacy presets get a derived one
 * (mirrors themeStructure in src/studio/themes.ts). */
function themeStructureOf(preset) {
  if (preset.structure) return preset.structure;
  const align = preset.layout?.headingAlign || "left";
  return {
    hero: { type: "standard-hero", composition: "single-column", align },
    header: { style: `legacy-${preset.layout?.header || "plain"}`, align: "left" },
    footer: { style: "standard-footer", align: "left" },
    homepageSections: ["hero", "services", "reviews", "cta"],
    image: { treatment: "standard-frame", aspect: "4/3", gradientAngle: 135, pattern: "none" },
    typography: { headingTransform: "none", headingStyle: "normal", bodyLineHeight: "1.65" },
    shop: { layout: "standard-grid", columns: 3, cardStyle: "standard-card", priceStyle: "standard-price" },
    blog: { layout: "standard-cards", columns: 3, cardStyle: "standard-card", metaStyle: "standard-meta" },
  };
}

function hexLuminance(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex || "").trim());
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  const chan = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * chan((n >> 16) & 255) + 0.7152 * chan((n >> 8) & 255) + 0.0722 * chan(n & 255);
}
function contrastRatioHex(a, b) {
  const [hi, lo] = [hexLuminance(a), hexLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
/** Button text colour on the brand colour (contrast-checked pick,
 * mirroring resolveThemePalette's onBrand choice). */
function themeOnBrand(preset) {
  const p = preset.palette;
  for (const candidate of ["#FFFFFF", p.ink, "#101828", p.paper]) {
    if (contrastRatioHex(candidate, p.brand) >= 4.5) return candidate;
  }
  return "#FFFFFF";
}

/** Header/footer colours per structure style (themeChromeColours). */
function themeChromeColours(preset) {
  const p = preset.palette, onBrand = themeOnBrand(preset);
  const st = themeStructureOf(preset);
  const header =
    st.header.style === "ink-banner-accent-rule" ? { bg: p.ink, fg: p.paper, border: `6px solid ${p.accent}` }
    : st.header.style === "corporate-brand-bar" ? { bg: p.brand, fg: onBrand, border: `3px solid ${p.accent}` }
    : st.header.style === "dark-stage-bar" ? { bg: "#0B1220", fg: "#EAF1FF", border: `1px solid ${p.brand}` }
    : st.header.style === "masthead-hairline" ? { bg: p.paper, fg: p.ink, border: `3px solid ${p.ink}` }
    : st.header.style === "soft-paper-bar" ? { bg: p.surface, fg: p.ink, border: `1px solid ${p.accent}` }
    : { bg: p.paper, fg: p.ink, border: "0px solid transparent" };
  const footer =
    st.footer.style === "brand-cta-footer" ? { bg: p.brand, fg: onBrand, border: `6px solid ${p.accent}` }
    : st.footer.style === "single-line-inverse" || st.footer.style === "corporate-columns"
      ? { bg: p.ink, fg: p.paper, border: `3px solid ${p.accent}` }
    : st.footer.style === "dark-terminal" ? { bg: p.surface, fg: p.ink, border: `1px solid ${p.brand}` }
    : st.footer.style === "warm-contact-card" ? { bg: p.surface, fg: p.ink, border: `1px solid ${p.accent}` }
    : { bg: p.surface, fg: p.ink, border: `3px solid ${p.ink}` };
  return { headerBg: header.bg, headerFg: header.fg, headerBorder: header.border,
           footerBg: footer.bg, footerFg: footer.fg, footerBorder: footer.border };
}

/** CSS-generated media asset (gradient + pattern), never a hotlink. */
function themeMediaBackground(preset) {
  const p = preset.palette, img = themeStructureOf(preset).image;
  const base = `linear-gradient(${img.gradientAngle}deg, ${p.brand}, ${p.accent})`;
  const wash = "rgba(255,255,255,0.22)";
  switch (img.pattern) {
    case "rules": return `linear-gradient(0deg, ${wash} 0%, ${wash} 8%, transparent 8%, transparent 22%, ${wash} 22%, ${wash} 30%, transparent 30%), ${base}`;
    case "diagonal": return `linear-gradient(45deg, ${wash} 0%, ${wash} 18%, transparent 18%, transparent 42%, ${wash} 42%, ${wash} 60%, transparent 60%), ${base}`;
    case "dots": return `radial-gradient(circle at 22% 28%, rgba(255,255,255,0.55) 0%, transparent 34%), radial-gradient(circle at 78% 72%, rgba(255,255,255,0.35) 0%, transparent 42%), ${base}`;
    case "grid": return `linear-gradient(0deg, ${wash} 0%, ${wash} 4%, transparent 4%, transparent 48%, ${wash} 48%, ${wash} 52%, transparent 52%), linear-gradient(90deg, ${wash} 0%, ${wash} 4%, transparent 4%, transparent 48%, ${wash} 48%, ${wash} 52%, transparent 52%), ${base}`;
    case "checks": return `linear-gradient(90deg, ${wash} 0%, ${wash} 25%, transparent 25%, transparent 50%, ${wash} 50%, ${wash} 75%, transparent 75%), ${base}`;
    default: return `linear-gradient(${img.gradientAngle}deg, ${p.surface}, ${p.paper})`;
  }
}

/* Bundled theme artwork (studio/themes/*.svg, generated locally by
 * studio/themes/generate.mjs) + the human copy each preview shows.
 * Internal structure ids (hero/header/footer styles, section slugs)
 * are build data — they must never reach the screen. Everything a
 * person reads goes through themeSectionLabel/themeArtFor below. */
const THEME_ART = {
  "editorial": { eyebrow: "The weekly review", headline: "Stories worth slowing down for", sub: "A narrow reading column, serif headlines and hairline rules — your words lead, everything else steps back.", cta: "Read the latest", alt: "Magazine cover with a burgundy portrait and gold details" },
  "bold-commerce": { eyebrow: "New season, new prices", headline: "Big offers, front and centre", sub: "A wide shop-first layout with huge headlines, pill buttons and product cards that pop off the page.", cta: "Shop the sale", alt: "Shopping bags with a sale badge" },
  "minimal-portfolio": { eyebrow: "Selected work", headline: "Quiet space for loud work", sub: "Gallery walls, small type and lots of white space, so every project gets room to breathe.", cta: "View the gallery", alt: "Framed artwork on a clean gallery wall" },
  "warm-local": { eyebrow: "Open and welcoming", headline: "Your friendly local favourite", sub: "Rounded cards, soft shadows and a warm welcome — made for neighbours finding you nearby.", cta: "Plan your visit", alt: "A welcoming shopfront with a striped awning and plants" },
  "dark-studio": { eyebrow: "Studio showcase", headline: "Work that glows after dark", sub: "A near-black stage with electric type and glowing panels for portfolios that mean business.", cta: "See the work", alt: "Glowing panels on a dark studio stage" },
  "classic-corporate": { eyebrow: "Trusted since day one", headline: "Serious business, clearly laid out", sub: "A structured brand header, tidy bordered cards and proof panels clients can check.", cta: "Talk to the team", alt: "Office towers beside a results chart" },
};
const THEME_SECTION_LABELS = {
  hero: "Welcome", "lead-story": "Lead story", "pull-quote": "Reader quote",
  "article-index": "Latest articles", "newsletter-cta": "Newsletter signup",
  "product-grid": "Shop the range", "offer-band": "Special offer", reviews: "Customer reviews",
  faq: "Questions answered", cta: "Get started", gallery: "Gallery", about: "About us",
  "services-list": "Services", contact: "Contact", services: "Our services",
  visit: "Visit us", "work-grid": "Recent work", capabilities: "What we do",
  process: "How it works", testimonial: "Client words", "services-grid": "Our services",
  stats: "Numbers that matter", "case-studies": "Case studies", team: "Meet the team",
};
function themeSectionLabel(slug) {
  return THEME_SECTION_LABELS[slug]
    || String(slug || "").replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
function themeArtFor(preset) {
  return THEME_ART[preset.id] || {
    eyebrow: preset.name, headline: "A website that feels like your business",
    sub: preset.description || "", cta: "Get started", alt: `${preset.name} theme artwork`,
  };
}
/** Project asset path a theme's artwork installs to on apply. */
function themeAssetPath(preset, kind) {
  return `assets/theme-${preset.id}-${kind}.svg`;
}
/** Copy the bundled artwork into this project (as data URLs under
 * assets/, like uploaded photos) so the applied homepage, preview
 * and whole-site export all carry the real image. Best-effort: if
 * the fetch fails the theme still applies over its gradient. */
async function installThemeArtwork(preset) {
  if (!THEME_ART[preset.id]) return;
  state.files = state.files || {};
  for (const kind of ["hero", "detail"]) {
    const path = themeAssetPath(preset, kind);
    if (typeof state.files[path] === "string" && state.files[path].startsWith("data:image/")) continue;
    try {
      const res = await fetch(`./themes/${preset.id}-${kind}.svg`);
      if (!res.ok) continue;
      const text = await res.text();
      state.files[path] = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(text)))}`;
    } catch { /* gradient fallback still applies */ }
  }
}

/** English risk warning (themeRiskWarning in themes.ts) — plain
 * words only; internal style ids never reach the screen. */
function themeRiskWarning(preset) {
  const st = themeStructureOf(preset);
  const order = st.homepageSections.map(themeSectionLabel).join(", ");
  return `Risk warning: applying "${preset.name}" restyles the whole website — ` +
    `a new opening section, header and footer, fonts, colours, spacing, ` +
    `theme artwork, and shop and blog styling. ` +
    `Your homepage sections are reordered into this theme's layout (${order}); ` +
    `every word, photo, post and product is kept, and other pages are never reordered. ` +
    `Preview it first; only publish when you are happy, and version history can roll it back.`;
}

function themeFontName(stack) {
  const first = String(stack || "").split(",")[0].trim().replace(/^'|'$/g, "");
  return first === "-apple-system" ? "system" : first.replace(/^-/, "");
}

function riskConfirm(title, lines) {
  return confirm(title + "\n\n" + lines.join("\n") + "\n\nContinue?");
}

/**
 * Apply a theme to one page source, in full: rewrite the STYLE
 * block with the preset's layout personality (container, type
 * scale, heading alignment/weight/tracking/transform,
 * header/footer chrome, body line height, button shape) and the
 * FULL font stacks, then restructure the page itself through the
 * shared theme-apply core (src/studio/theme-apply.ts): homepage
 * sections reordered into the theme's section order, hero/cta/
 * section/header/footer classes applied, shop/blog grids, cards
 * and prices themed, and the theme classes this page uses
 * installed into its STYLES block so the CSS actually applies.
 * Every word and photo is kept exactly once.
 */
function applyThemeToSource(source, preset, options = {}) {
  const styled = themeStyleForSource(source, preset);
  return applyThemeStructureToSource(
    styled,
    preset,
    { ...preset.palette, onBrand: themeOnBrand(preset) },
    { ...options, installStyles: true },
  );
}

/** Homepage = first page / index.html; shop/blog by path or name. */
function themeOptionsForPage(page, index) {
  const isHomepage = index === 0 || page.path === "index.html";
  const label = `${page.path} ${page.name}`.toLowerCase();
  return {
    isHomepage,
    pageKind: isHomepage ? "home"
      : /shop|store|products/.test(label) ? "shop"
      : /blog|news|posts|journal/.test(label) ? "blog"
      : "page",
  };
}

function themeStyleForSource(source, preset) {
  const p = preset.palette, l = preset.layout, st = themeStructureOf(preset);
  const chrome = themeChromeColours(preset);
  const tracking = String(preset.headingTracking || "0em").startsWith("-") ? "0em" : preset.headingTracking;
  const headingRule = (tag, size) => [
    `    ${tag}`,
    `      FONT "${preset.fonts.heading}"`,
    `      SIZE "${size}"`,
    `      ALIGN "${l.headingAlign}"`,
    `      WEIGHT "${l.headingWeight}"`,
    // No heading COLOR: body ink is the default, and a dark section's
    // own COLOR must keep winning or headings vanish on dark bands.
    `      LETTERSPACING "${tracking}"`,
    `      TRANSFORM "${st.typography.headingTransform}"`,
    `      FONTSTYLE "${st.typography.headingStyle}"`,
    "    END",
  ];
  const style = [
    "  STYLE",
    `    BACKGROUND "${p.paper}"`,
    `    COLOR "${p.ink}"`,
    `    SIZE "${l.baseSize}"`,
    `    WIDTH "${l.containerWidth}"`,
    `    FONT "${preset.fonts.body}"`,
    "    HEADER",
    `      BACKGROUND "${chrome.headerBg}"`,
    `      COLOR "${chrome.headerFg}"`,
    `      BORDERBOTTOM "${chrome.headerBorder}"`,
    `      ALIGN "${st.header.align}"`,
    `      FONT "${preset.fonts.heading}"`,
    "    END",
    "    FOOTER",
    `      BACKGROUND "${chrome.footerBg}"`,
    `      COLOR "${chrome.footerFg}"`,
    `      BORDERTOP "${chrome.footerBorder}"`,
    `      ALIGN "${st.footer.align}"`,
    "    END",
    "    P",
    `      LINEHEIGHT "${st.typography.bodyLineHeight}"`,
    `      FONT "${preset.fonts.body}"`,
    "    END",
    "    NAV",
    `      SIZE "${l.navSize}"`,
    `      COLOR "${chrome.headerFg}"`,
    "    END",
    ...headingRule("H1", l.h1Size),
    ...headingRule("H2", l.h2Size),
    ...headingRule("H3", l.h3Size),
    "    LINK",
    `      COLOR "${p.brand}"`,
    "    END",
    "    BUTTON",
    `      BACKGROUND "${p.brand}"`,
    `      COLOR "${themeOnBrand(preset)}"`,
    `      RADIUS "${preset.buttonRadius}"`,
    "    END",
    "  END STYLE",
  ].join("\n");
  // Replace the existing STYLE block whatever indent the page
  // uses (canonical 2-space, editor-installed 0, hand-written 4):
  // matching only "  STYLE" left the old block in place and added
  // a second one, so both themes' styles overlapped.
  const existing = /^([ \t]*)STYLE[ \t]*$[\s\S]*?^[ \t]*END STYLE[ \t]*$/m.exec(source);
  if (existing) {
    const indent = existing[1];
    const reindented = style.split("\n")
      .map((line) => indent + line.replace(/^  /, "")).join("\n");
    return source.replace(existing[0], reindented);
  }
  const body = /^([ \t]*)BODY[ \t]*$/m.exec(source);
  if (!body) return source;
  const indent = body[1];
  const reindented = style.split("\n")
    .map((line) => indent + line.replace(/^  /, "")).join("\n");
  return source.replace(body[0], reindented + "\n" + body[0]);
}

/* Classic page editor state + hosted page meta (status, visibility,
 * parent, template, order, featured image, custom fields,
 * discussion, author). Meta is kept with this hosted copy in the
 * browser, like hosted posts, until the website's own database
 * Studio is connected — labelled in the UI, never faked as live. */
let pagesUi = { editing: null };
const PAGE_META_KEY = "kelik-hosted-page-meta";
function pageMetaLoad() {
  try { return JSON.parse(localStorage.getItem(PAGE_META_KEY) || "{}") || {}; } catch { return {}; }
}
function pageMetaSave(all) {
  try { localStorage.setItem(PAGE_META_KEY, JSON.stringify(all)); } catch { /* local only */ }
}

function renderPages() {
  const panel = $("#tab-pages");
  const metaAll = pageMetaLoad();
  const mediaPaths = Object.keys(state.files || {}).filter((path) => /^(assets|images)\//.test(path));

  if (pagesUi.editing !== null) {
    const isNew = pagesUi.editing === "__new__";
    const index = isNew ? -1 : pagesUi.editing;
    const page = isNew
      ? { name: "", path: "", file: "", source: blankPageSource("New page") }
      : state.pages[index];
    if (!page) { pagesUi.editing = null; renderPages(); return; }
    const meta = { status: "published", visibility: "public", publishAt: "", parent: "", template: "default", order: 0, featured: "", featuredAlt: "", customName: "", customValue: "", discussion: false, author: "Site owner", ...(metaAll[page.file] || {}) };
    const box = (id, title, body, foot = "") =>
      `<section class="metabox" data-metabox="${id}"><h3>${title}</h3><div class="metabox-body">${body}</div>${foot}</section>`;
    panel.innerHTML =
      `<div class="classic-head"><h2>${isNew ? "Add New Page" : "Edit Page"}</h2>` +
      `<button class="btn btn-small" type="button" data-page-back>← All Pages</button>` +
      `<div class="classic-screenopts">` +
      `<details><summary>Screen Options</summary><div class="opts-panel"><strong>Show on screen</strong>` +
      [["publish", "Publish"], ["attributes", "Page Attributes"], ["featured", "Featured Image"], ["custom", "Custom Fields"], ["discussion", "Discussion"], ["author", "Author"]]
        .map(([id, label]) => `<label><input type="checkbox" data-screenopt="${id}" checked> ${label}</label>`).join("") +
      `</div></details>` +
      `<details><summary>Help</summary><div class="opts-panel"><strong>Editing a page</strong>` +
      `<p><strong>Visual</strong> opens this page on the Builder canvas — click blocks and words to edit them. <strong>Text</strong> is the page's Kelik source, edited directly.</p>` +
      `<p>Save Draft keeps your changes private in this Studio. Publish saves and marks the page ready — use Publish in the Builder bar to put the site live after checks pass.</p></div></details>` +
      `</div></div>` +
      `<form id="pageEditorForm"><div class="classic-grid"><div class="classic-main">` +
      `<label class="visually-hidden" for="pageTitle">Page title</label>` +
      `<input id="pageTitle" class="classic-title" name="title" type="text" required placeholder="Add title" value="${esc(page.name)}">` +
      `<p class="classic-permalink">Permalink: <code>${esc(page.path ? cleanDisplayPath(page.path) : "set when you save")}</code>${index === 0 ? " · home page" : ""}</p>` +
      `<div class="classic-editor-box">` +
      `<div class="classic-editor-bar"><button class="btn btn-small" type="button" data-page-add-media>Add Media</button>` +
      `<span class="prop-note">Insert a photo into the page source</span>` +
      `<div class="classic-tabs" role="tablist" aria-label="Editor mode">` +
      `<button class="classic-tab" type="button" role="tab" aria-selected="false" data-page-visual title="Open this page on the Builder canvas">Visual</button>` +
      `<button class="classic-tab" type="button" role="tab" aria-selected="true" data-page-text>Text</button></div></div>` +
      `<div class="classic-toolbar" role="toolbar" aria-label="Insert into page">` +
      [["h2", "<b>H2</b>", "Heading"], ["h3", "<b>H3</b>", "Sub-heading"], ["p", "¶ Paragraph", "Paragraph"],
       ["link", "Link", "Link"], ["list", "List", "List"], ["quote", "Quote", "Quote"], ["section", "Section", "New section"]]
        .map(([id, label, title]) => `<button class="classic-tool" type="button" data-page-insert="${id}" title="Insert ${title}">${label}</button>`).join("") +
      `</div>` +
      `<label class="visually-hidden" for="pageSource">Page source (Kelik)</label>` +
      `<textarea id="pageSource" class="classic-source mono" name="source" spellcheck="false">${esc(page.source)}</textarea>` +
      `<div class="classic-wordcount" data-page-wordcount></div></div>` +
      `<p class="prop-empty" id="pageEditorError" role="alert"></p>` +
      `</div><div class="classic-side">` +
      box("publish", "Publish",
        `<div class="publish-row"><button class="btn" type="button" data-page-save="draft">Save Draft</button>` +
        `<button class="btn" type="button" data-page-preview>Preview</button></div>` +
        `<div class="publish-meta">` +
        `<label>Status <select name="status">` +
        [["draft", "Draft"], ["published", "Published"]].map(([v, l]) => `<option value="${v}"${meta.status === v ? " selected" : ""}>${l}</option>`).join("") + `</select></label>` +
        `<label>Visibility <select name="visibility">` +
        [["public", "Public"], ["private", "Private"], ["password", "Password protected"]].map(([v, l]) => `<option value="${v}"${meta.visibility === v ? " selected" : ""}>${l}</option>`).join("") + `</select></label>` +
        `<label>Publish <input name="publishAt" type="datetime-local" value="${esc(meta.publishAt || "")}"></label></div>` +
        `<p class="prop-note">Page settings are kept with this hosted copy until your database Studio is connected.</p>`,
        `<div class="metabox-foot">${isNew || index === 0 ? "<span></span>" : `<button class="trash-link" type="button" data-page-trash>Move to Trash</button>`}` +
        `<button class="btn btn-primary" type="button" data-page-save="published">Publish</button></div>`) +
      box("attributes", "Page Attributes",
        `<label>Parent <select name="parent"><option value="">(no parent)</option>` +
        state.pages.map((p, i) => i === index ? "" : `<option value="${esc(p.file)}"${meta.parent === p.file ? " selected" : ""}>${esc(p.name)}</option>`).join("") + `</select></label>` +
        `<label>Template <select name="template">` +
        [["default", "Default template"], ["full-width", "Full width"], ["landing", "Landing page"], ["sidebar", "With sidebar"]]
          .map(([v, l]) => `<option value="${v}"${meta.template === v ? " selected" : ""}>${l}</option>`).join("") + `</select></label>` +
        `<label>Order <input name="order" type="number" min="0" step="1" value="${esc(meta.order)}"></label>` +
        `<p class="prop-note">Order sets menu position (lower first). The home page always stays first.</p>`) +
      box("featured", "Featured Image",
        `<label>Image <select name="featured"><option value="">No featured image</option>` +
        mediaPaths.map((path) => `<option value="${esc(path)}"${meta.featured === path ? " selected" : ""}>${esc(path)}</option>`).join("") +
        (meta.featured && !mediaPaths.includes(meta.featured) ? `<option value="${esc(meta.featured)}" selected>${esc(meta.featured)}</option>` : "") +
        `</select></label>` +
        `<label>Description (alt text) <input name="featuredAlt" value="${esc(meta.featuredAlt)}" placeholder="Describe the image"></label>`) +
      box("custom", "Custom Fields",
        `<label>Name <input name="customName" value="${esc(meta.customName)}" placeholder="e.g. hero_note"></label>` +
        `<label>Value <input name="customValue" value="${esc(meta.customValue)}"></label>`) +
      box("discussion", "Discussion",
        `<label class="check-line"><input type="checkbox" name="discussion"${meta.discussion ? " checked" : ""}> Allow comments on this page</label>`) +
      box("author", "Author",
        `<label>Author <input name="author" value="${esc(meta.author)}"></label>`) +
      `</div></div></form>`;

    const form = $("#pageEditorForm");
    const sourceEl = $("#pageSource");
    const wordcount = panel.querySelector("[data-page-wordcount]");
    const updateCount = () => {
      const words = sourceEl.value.trim().split(/\s+/).filter(Boolean).length;
      wordcount.textContent = `Word count: ${words} · Kelik source — Visual mode edits the same page on the Builder canvas`;
    };
    updateCount();
    sourceEl.addEventListener("input", updateCount);
    panel.querySelectorAll("[data-screenopt]").forEach((boxEl) =>
      boxEl.addEventListener("change", () => {
        const target = panel.querySelector(`[data-metabox="${boxEl.dataset.screenopt}"]`);
        if (target) target.hidden = !boxEl.checked;
      }));
    const insertAtCursor = (snippet) => {
      const start = sourceEl.selectionStart ?? sourceEl.value.length;
      const end = sourceEl.selectionEnd ?? start;
      sourceEl.value = sourceEl.value.slice(0, start) + snippet + sourceEl.value.slice(end);
      sourceEl.focus();
      sourceEl.setSelectionRange(start + snippet.length, start + snippet.length);
      updateCount();
    };
    const SNIPPETS = {
      h2: `\n      H2 "New heading"\n`,
      h3: `\n      H3 "Sub-heading"\n`,
      p: `\n      P "Write something here."\n`,
      link: `\n      LINK\n        TEXT "Link text"\n        URL "/contact/"\n      END LINK\n`,
      list: `\n      LIST\n        ITEM "First point"\n        ITEM "Second point"\n      END LIST\n`,
      quote: `\n      P "\\"A quote from a happy customer.\\""\n`,
      section: `\n    SECTION\n      PADDING "48px 24px"\n      H2 "New section"\n      P "Write something here."\n    END SECTION\n`,
    };
    panel.querySelectorAll("[data-page-insert]").forEach((btn) =>
      btn.addEventListener("click", () => insertAtCursor(SNIPPETS[btn.dataset.pageInsert] || "")));
    panel.querySelector("[data-page-add-media]").addEventListener("click", () => {
      const first = mediaPaths[0] || "images/your-photo.jpg";
      insertAtCursor(`\n    SECTION\n      IMAGE\n        SOURCE "${first}"\n        ALT "Describe this photo for screen readers"\n      END IMAGE\n    END SECTION\n`);
      toast(mediaPaths.length ? "Photo inserted — set its description (ALT) in the source" : "Photo block inserted — replace images/your-photo.jpg with your photo path");
    });
    const savePage = (status) => {
      const data = new FormData(form);
      const title = String(data.get("title") || "").trim();
      if (!title) { $("#pageEditorError").textContent = "Give the page a title first."; $("#pageTitle").focus(); return null; }
      const source = sourceEl.value;
      let savedIndex = index;
      if (isNew) {
        state.pages.push({ name: title, ...uniquePageIdentity(title), source });
        savedIndex = state.pages.length - 1;
      } else {
        state.pages[index] = { ...state.pages[index], name: title, source };
      }
      const saved = state.pages[savedIndex];
      const all = pageMetaLoad();
      all[saved.file] = {
        status, visibility: String(data.get("visibility") || "public"),
        publishAt: String(data.get("publishAt") || ""), parent: String(data.get("parent") || ""),
        template: String(data.get("template") || "default"), order: Number(data.get("order") || 0),
        featured: String(data.get("featured") || ""), featuredAlt: String(data.get("featuredAlt") || ""),
        customName: String(data.get("customName") || ""), customValue: String(data.get("customValue") || ""),
        discussion: data.get("discussion") === "on", author: String(data.get("author") || ""),
      };
      pageMetaSave(all);
      state.current = savedIndex; state.selected = 0;
      refresh();
      return savedIndex;
    };
    panel.querySelectorAll("[data-page-save]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const status = btn.dataset.pageSave;
        const savedIndex = savePage(status);
        if (savedIndex === null) return;
        pagesUi.editing = savedIndex;
        renderPages();
        toast(status === "draft"
          ? "Draft saved in this Studio — Publish when ready"
          : "Page published in this Studio — use Publish in the Builder bar to put the site live");
      }));
    panel.querySelector("[data-page-back]").addEventListener("click", () => { pagesUi.editing = null; renderPages(); });
    const openVisual = () => {
      const savedIndex = savePage(form.status.value || "draft");
      if (savedIndex === null) return;
      pagesUi.editing = null;
      document.querySelector('[data-nav="builder"]')?.click();
      toast("Visual mode — click a block or double-click words to edit");
    };
    panel.querySelector("[data-page-visual]").addEventListener("click", openVisual);
    panel.querySelector("[data-page-preview]").addEventListener("click", openVisual);
    panel.querySelector("[data-page-trash]")?.addEventListener("click", () => {
      const i = index;
      const linked = state.pages.some((other, j) => j !== i && (other.source.includes(page.path) || other.source.includes(cleanDisplayPath(page.path))));
      if (linked) { toast(`Cannot move "${page.name}" to Trash — another page links to ${cleanDisplayPath(page.path)}. Remove that link first.`); return; }
      if (!riskConfirm(`Move the page "${page.name}" to Trash?`, ["The page and its content will be removed from this site.", "Visitors following old links to " + cleanDisplayPath(page.path) + " will get a not-found page.", "This cannot be undone after publishing."])) return;
      state.pages.splice(i, 1);
      state.current = Math.min(state.current, state.pages.length - 1);
      pagesUi.editing = null;
      refresh(); renderPages(); toast("Page moved to Trash");
    });
    return;
  }

  /* Localhost Pages screen: sub, Add New Page, then one card
   * per page with menu label / show-in-menus / order — Save
   * menu writes the header menu (Menus screen shows the same
   * menu; Apply there writes it into every page). */
  const menuOrder = state.pages.map((page, i) => i).sort((a, b) =>
    (metaAll[state.pages[a].file]?.menuOrder ?? a) - (metaAll[state.pages[b].file]?.menuOrder ?? b));
  panel.innerHTML =
    `<p class="screen-sub">Add a page, edit pages in the classic editor or visually in the Builder, and choose which appear in your website menus and in what order. The safety check makes sure no link breaks.</p>` +
    `<div class="shop-actions"><button class="btn btn-primary" type="button" id="pageNew">Add New Page</button>` +
    `<span class="prop-empty">or pick Edit on a page below</span></div>` +
    menuOrder.map((i, pos) => {
      const page = state.pages[i];
      const meta = metaAll[page.file] || {};
      return `<div class="studio-card page-menu-card">` +
      `<div class="shop-row"><strong>${esc(cleanDisplayPath(page.path))}</strong>${i === 0 ? " · home page" : ""}${i === state.current ? " · open now" : ""}${meta.status === "draft" ? " · Draft" : ""}` +
      `<span class="shop-row-actions">` +
      `<button class="btn btn-small" type="button" data-menu-page-move="up:${i}" ${pos === 0 ? "disabled" : ""} aria-label="Move ${esc(page.name)} up in the menu">↑</button>` +
      `<button class="btn btn-small" type="button" data-menu-page-move="down:${i}" ${pos === menuOrder.length - 1 ? "disabled" : ""} aria-label="Move ${esc(page.name)} down in the menu">↓</button>` +
      `<button class="btn btn-small btn-primary" type="button" data-edit-page="${i}">Edit</button>` +
      `<button class="btn btn-small" type="button" data-open-page="${i}">Open in Builder</button>` +
      `<button class="btn btn-small" type="button" data-duplicate-page="${i}">Duplicate</button>` +
      `<button class="btn btn-small btn-danger-ghost" type="button" data-delete-page="${i}" ${i === 0 || state.pages.length === 1 ? "disabled" : ""}>Delete page</button>` +
      `</span></div>` +
      `<label class="page-menu-label">Menu label <input type="text" data-menu-label="${i}" value="${esc(meta.menuLabel || page.name)}"></label>` +
      `<label class="check-line"><input type="checkbox" data-menu-show="${i}"${meta.menuShow === false ? "" : " checked"}> Show in menus</label>` +
      `</div>`;
    }).join("") +
    `<div class="shop-actions"><button class="btn btn-primary" type="button" id="pageMenuSave">Save menu</button></div>` +
    `<h3>Add a page</h3><form id="addPageForm" class="shop-form">` +
    `<label>Page title <input name="title" type="text" required placeholder="Contact"></label>` +
    `<label>Start from <select name="from"><option value="blank">Blank page</option>` +
    state.pages.map((page, i) => `<option value="${i}">Copy of ${esc(page.name)}</option>`).join("") +
    `</select></label><div class="shop-actions"><button class="btn btn-primary" type="submit">Add page</button></div></form>`;
  $("#pageNew").addEventListener("click", () => { pagesUi.editing = "__new__"; renderPages(); panel.closest(".bottom")?.scrollTo(0, 0); $("#pageTitle")?.focus(); });
  const readMenuForm = () => {
    const all = pageMetaLoad();
    panel.querySelectorAll("[data-menu-label]").forEach((input) => {
      const page = state.pages[Number(input.dataset.menuLabel)];
      all[page.file] = { ...(all[page.file] || {}), menuLabel: input.value.trim() || page.name };
    });
    panel.querySelectorAll("[data-menu-show]").forEach((box) => {
      const page = state.pages[Number(box.dataset.menuShow)];
      all[page.file] = { ...(all[page.file] || {}), menuShow: box.checked };
    });
    return all;
  };
  panel.querySelectorAll("[data-menu-page-move]").forEach((btn) => btn.addEventListener("click", () => {
    const [direction, indexText] = btn.dataset.menuPageMove.split(":");
    const all = readMenuForm();
    const order = state.pages.map((page, i) => i).sort((a, b) =>
      (all[state.pages[a].file]?.menuOrder ?? a) - (all[state.pages[b].file]?.menuOrder ?? b));
    const at = order.indexOf(Number(indexText));
    const swap = direction === "up" ? at - 1 : at + 1;
    if (swap < 0 || swap >= order.length) return;
    [order[at], order[swap]] = [order[swap], order[at]];
    order.forEach((pageIndex, pos) => {
      const page = state.pages[pageIndex];
      all[page.file] = { ...(all[page.file] || {}), menuOrder: pos };
    });
    pageMetaSave(all);
    renderPages();
  }));
  $("#pageMenuSave")?.addEventListener("click", () => {
    const all = readMenuForm();
    pageMetaSave(all);
    /* Sync the header menu the Menus screen manages, so both
     * screens show one menu. Apply (Menus screen) writes it
     * into every page. */
    const shown = state.pages.map((page, i) => i)
      .sort((a, b) => (all[state.pages[a].file]?.menuOrder ?? a) - (all[state.pages[b].file]?.menuOrder ?? b))
      .filter((i) => all[state.pages[i].file]?.menuShow !== false);
    const tools = state.siteTools || {};
    const menusState = tools.menus || { menus: [], locations: { header: null, footer: null, sidebar: null, mobile: null } };
    let menu = menusState.menus.find((m) => m.id === menusState.locations.header)
      || menusState.menus.find((m) => m.name === "Main menu");
    if (!menu) {
      menu = { id: "main-menu", name: "Main menu", items: [] };
      menusState.menus = [...menusState.menus, menu];
    }
    menu.items = shown.map((i) => ({
      id: `page-${state.pages[i].file.replace(/[^a-z0-9]+/gi, "-")}`,
      label: all[state.pages[i].file]?.menuLabel || state.pages[i].name,
      url: state.pages[i].path,
      kind: "page",
      children: [],
    }));
    menusState.locations = { ...menusState.locations, header: menu.id };
    state.siteTools = { ...tools, menus: menusState };
    save();
    toast("Menu saved — open Menus and Apply to write it into every page");
    renderPages();
  });
  panel.querySelectorAll("[data-edit-page]").forEach((btn) => btn.addEventListener("click", () => {
    pagesUi.editing = Number(btn.dataset.editPage); renderPages(); panel.closest(".bottom")?.scrollTo(0, 0);
  }));
  panel.querySelectorAll("[data-open-page]").forEach((btn) => btn.addEventListener("click", () => {
    state.current = Number(btn.dataset.openPage); state.selected = 0; refresh();
    document.querySelector('[data-nav="builder"]')?.click();
    toast("Page open — edit it in the Builder");
  }));
  panel.querySelectorAll("[data-duplicate-page]").forEach((btn) => btn.addEventListener("click", () => {
    const src = state.pages[Number(btn.dataset.duplicatePage)];
    const name = src.name + " copy";
    state.pages.push({ name, ...uniquePageIdentity(name), source: src.source });
    refresh(); renderPages(); toast(`Duplicated as "${name}"`);
  }));
  panel.querySelectorAll("[data-delete-page]").forEach((btn) => btn.addEventListener("click", () => {
    const i = Number(btn.dataset.deletePage);
    const page = state.pages[i];
    const linked = state.pages.some((other, j) => j !== i && (other.source.includes(page.path) || other.source.includes(cleanDisplayPath(page.path))));
    if (linked) { toast(`Cannot delete "${page.name}" — another page links to ${cleanDisplayPath(page.path)}. Remove that link first.`); return; }
    if (!riskConfirm(`Delete the page "${page.name}"?`, ["The page and its content will be removed from this site.", "Visitors following old links to " + cleanDisplayPath(page.path) + " will get a not-found page.", "This cannot be undone after publishing."])) return;
    state.pages.splice(i, 1);
    state.current = Math.min(state.current, state.pages.length - 1);
    refresh(); renderPages(); toast("Page deleted");
  }));
  $("#addPageForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const title = event.target.title.value.trim();
    const from = event.target.from.value;
    const source = from === "blank" ? blankPageSource(title) : state.pages[Number(from)].source;
    state.pages.push({ name: title, ...uniquePageIdentity(title), source });
    state.current = state.pages.length - 1; state.selected = 0;
    refresh(); renderPages();
    toast(`Page "${title}" added — it opens in the Builder; publish when ready`);
  });
}

let themePreviewId = null;

/** Mini homepage for a theme card: its own header, hero copy in
 * its own type, the bundled theme artwork, section cards and a
 * footer — so the six themes read as six finished homepages, not
 * six colour swatches. Human words only, never internal ids. */
function themeMockHtml(preset, large = false) {
  const p = preset.palette, l = preset.layout, st = themeStructureOf(preset);
  const chrome = themeChromeColours(preset);
  const art = themeArtFor(preset);
  const bundled = Boolean(THEME_ART[preset.id]);
  const heroBg = st.hero.type === "full-bleed-offer" ? p.brand
    : st.hero.type === "quiet-gallery" || st.hero.type === "masthead-column" ? p.paper : p.surface;
  const heroFg = st.hero.type === "full-bleed-offer" ? themeOnBrand(preset) : p.ink;
  const centred = st.hero.align === "center";
  const cards = st.homepageSections.slice(1, 4);
  const media = bundled
    ? `<img class="theme-mock-img" src="./themes/${preset.id}-hero.svg" alt="${esc(art.alt)}" loading="eager" style="border-radius:min(${preset.radius},18px)">`
    : `<div class="theme-mock-img theme-mock-img-fallback" role="img" aria-label="${esc(art.alt)}" style="background:${themeMediaBackground(preset)};border-radius:${preset.radius}"></div>`;
  const cardMedia = (i) => bundled
    ? `<img class="theme-mock-card-img" src="./themes/${preset.id}-detail.svg" alt="" loading="lazy" style="object-position:${["left", "center", "right"][i % 3]} center;border-radius:${preset.radius}">`
    : `<span class="theme-mock-card-img" style="background:${themeMediaBackground(preset)};border-radius:${preset.radius}"></span>`;
  return `<div class="theme-mock${large ? " theme-mock-large" : ""}" data-theme-mock="${esc(preset.id)}" style="background:${p.paper};color:${p.ink};font-family:${esc(preset.fonts.body)};border:1px solid ${p.surface};border-radius:${preset.radius}">` +
    `<div class="theme-mock-header" style="background:${chrome.headerBg};color:${chrome.headerFg};border-bottom:${chrome.headerBorder};font-family:${esc(preset.fonts.heading)}">` +
    `<span class="theme-mock-logo"><span class="theme-mock-mark" style="background:${p.brand};color:${themeOnBrand(preset)};border-radius:${preset.buttonRadius}">${esc(preset.name.charAt(0))}</span><strong>${esc(preset.name)}</strong></span>` +
    `<span class="theme-mock-nav" aria-hidden="true"><span>Home</span><span>${esc(themeSectionLabel(cards[0] || "services"))}</span><span>Reviews</span><span>Contact</span></span></div>` +
    `<div class="theme-mock-hero${centred ? " theme-mock-hero-centred" : ""}" style="background:${heroBg};color:${heroFg}">` +
    `<div class="theme-mock-copy">` +
    `<span class="theme-mock-eyebrow" style="color:${st.hero.type === "full-bleed-offer" ? heroFg : p.brand};letter-spacing:${l.eyebrowTracking}">${esc(art.eyebrow)}</span>` +
    `<strong class="theme-mock-h" style="font-family:${esc(preset.fonts.heading)};font-weight:${l.headingWeight};text-transform:${st.typography.headingTransform};font-style:${st.typography.headingStyle};letter-spacing:${preset.headingTracking}">${esc(art.headline)}</strong>` +
    `<span class="theme-mock-body" style="line-height:${st.typography.bodyLineHeight}">${esc(art.sub)}</span>` +
    `<span class="theme-mock-actions"><span class="theme-mock-btn" style="background:${st.hero.type === "full-bleed-offer" ? heroFg : p.brand};color:${st.hero.type === "full-bleed-offer" ? p.brand : themeOnBrand(preset)};border-radius:${preset.buttonRadius}">${esc(art.cta)}</span>` +
    `<span class="theme-mock-btn theme-mock-btn-ghost" style="border:2px solid ${heroFg};color:${heroFg};border-radius:${preset.buttonRadius}">Learn more</span></span></div>` +
    media + `</div>` +
    `<div class="theme-mock-cards">${cards.map((sec, i) =>
      `<span class="theme-mock-card" style="background:${p.surface};border-radius:min(${preset.radius},16px)">${cardMedia(i)}` +
      `<strong style="font-family:${esc(preset.fonts.heading)}">${esc(themeSectionLabel(sec).replace("Customer reviews", "Reviews").replace("Shop the range", "Shop").replace("Special offer", "Offers").replace("Latest articles", "Articles").replace("Reader quote", "Quote").replace("Lead story", "Story").replace("Our services", "Services"))}</strong>` +
      `<span class="theme-mock-card-line" style="background:${p.muted}"></span><span class="theme-mock-card-line theme-mock-card-line-short" style="background:${p.muted}"></span></span>`).join("")}</div>` +
    (large
      ? `<div class="theme-mock-order"><strong>Homepage order</strong><ol>${st.homepageSections.map((sec) => `<li>${esc(themeSectionLabel(sec))}</li>`).join("")}</ol>` +
        `<p class="theme-mock-meta">Shop pages use a ${st.shop.columns}-column layout and blog pages ${st.blog.columns === 1 ? "a single reading column" : `${st.blog.columns} columns`}, ` +
        `set in ${esc(themeFontName(preset.fonts.heading))} headings with ${esc(themeFontName(preset.fonts.body))} body text. The artwork above is included with the theme and installs into your project when you apply it.</p></div>`
      : "") +
    `<div class="theme-mock-footer" style="background:${chrome.footerBg};color:${chrome.footerFg};border-top:${chrome.footerBorder}">` +
    `<span>© Your business</span><span aria-hidden="true">Home · Contact · Privacy</span></div></div>`;
}

/** Keep Customizer / Global Styles in step with the applied
 * theme (shared themeGlobalStyles): the previous theme's
 * colours/fonts must not stamp back over the new theme on the
 * next customizer save. Identity, custom CSS and uploaded
 * fonts are preserved. */
function syncGlobalStylesToTheme(preset) {
  state.siteTools = {
    ...(state.siteTools || {}),
    globalStyles: themeGlobalStyles(
      preset,
      { ...preset.palette, onBrand: themeOnBrand(preset) },
      state.siteTools?.globalStyles,
    ),
  };
}

async function applyThemePresetConfirmed(preset) {
  if (!riskConfirm(`Apply the "${preset.name}" theme?`, [themeRiskWarning(preset)])) return false;
  await installThemeArtwork(preset);
  state.pages.forEach((page, index) => {
    page.source = applyThemeToSource(page.source, preset, themeOptionsForPage(page, index));
  });
  syncGlobalStylesToTheme(preset);
  try { localStorage.setItem("kelik-hosted-theme", preset.id); } catch { /* local only */ }
  themePreviewId = null;
  refresh(); renderThemes();
  toast(`"${preset.name}" theme applied — homepage restructured into its layout, all your content kept. Check the preview, then publish.`);
  return true;
}

/** Preview on the real current page, in the preview frame only.
 * Nothing is saved: the next refresh restores the saved page. */
async function previewThemeOnPage(preset) {
  try {
    await installThemeArtwork(preset);
    const files = buildFiles();
    files[currentPage().file] = applyThemeToSource(
      currentPage().source, preset, themeOptionsForPage(currentPage(), state.current));
    const build = buildProject(files);
    const pageBuild = build.pages.find((pg) => pg.file === currentPage().file) ?? build.pages[state.current];
    if (!pageBuild?.result.html) throw new Error("the themed page did not compile");
    els.preview.srcdoc = previewHtmlWithAssets(pageBuild.result.html);
    els.previewTitle.textContent = `Preview only — "${preset.name}" on ${currentPage().name} (not saved)`;
    els.previewWrap.scrollIntoView({ behavior: "smooth", block: "start" });
    toast(`Previewing "${preset.name}" — nothing saved yet. Apply it from the Themes panel if you like it.`);
  } catch (err) {
    toast(`Preview failed: ${err instanceof Error ? err.message : String(err)} — nothing was changed.`);
  }
}

function renderThemes() {
  const panel = $("#tab-themes");
  const current = localStorage.getItem("kelik-hosted-theme") || "";
  const previewPreset = THEME_PRESETS.find((t) => t.id === themePreviewId) || null;
  panel.innerHTML =
    `<p><strong>Theme presets</strong> — six complete layouts. Each theme has its own hero, header, footer, homepage section order, image treatment, typography and shop/blog styling, not only colours. <strong>Preview a theme before you apply it.</strong> Applying restructures your homepage into the theme's section order and restyles every page, shop and blog included; every word, photo, post and product is kept, and other pages are never reordered. Publish is verify-gated, and version history can roll back.</p>` +
    `<div class="theme-grid">` +
    THEME_PRESETS.map((preset) =>
      `<article class="theme-card" data-theme-card="${preset.id}">${themeMockHtml(preset)}` +
      `<p>${esc(preset.description)}</p>` +
      `<div class="shop-actions">` +
      `<button class="btn btn-small" type="button" data-preview-theme="${preset.id}" aria-expanded="${themePreviewId === preset.id}">${themePreviewId === preset.id ? "Hide preview" : "Preview"}</button>` +
      `<button class="btn btn-small ${current === preset.id ? "" : "btn-primary"}" type="button" data-apply-theme="${preset.id}">${current === preset.id ? "Applied — apply again" : "Apply theme"}</button>` +
      `</div></article>`).join("") +
    `</div>` +
    (previewPreset
      ? `<section class="theme-preview-panel" data-theme-preview-panel aria-label="Theme preview">` +
        `<h3>Preview: ${esc(previewPreset.name)}</h3>${themeMockHtml(previewPreset, true)}` +
        `<p class="theme-risk-note" role="alert">${esc(themeRiskWarning(previewPreset))}</p>` +
        `<p><strong>Content preserved:</strong> applying this theme reorders your homepage sections into its layout and restyles layout, fonts, colours, shop and blog. Your words, photos, pages, posts and products are all kept; other pages keep their order.</p>` +
        `<div class="shop-actions">` +
        `<button class="btn btn-small" type="button" data-preview-on-page="${previewPreset.id}">Preview on my page</button>` +
        `<button class="btn btn-small btn-primary" type="button" data-apply-theme="${previewPreset.id}">Apply "${esc(previewPreset.name)}"</button>` +
        `<button class="btn btn-small" type="button" data-close-theme-preview>Close preview</button></div></section>`
      : "") +
    `<h3>Your own theme</h3>` +
    `<p>Import a <code>kelik-theme.json</code> file (validated before anything changes; scripts and unsafe values are refused), or export the current theme to reuse elsewhere.</p>` +
    `<div class="shop-actions"><label class="btn btn-small">Import theme <input id="themeImport" type="file" accept="application/json,.json" hidden></label>` +
    `<button class="btn btn-small" type="button" id="themeExport">Export current theme</button></div>` +
    `<p id="themeNote" class="prop-empty"></p>`;
  panel.querySelectorAll("[data-preview-theme]").forEach((btn) => btn.addEventListener("click", () => {
    themePreviewId = themePreviewId === btn.dataset.previewTheme ? null : btn.dataset.previewTheme;
    renderThemes();
    panel.querySelector("[data-theme-preview-panel]")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }));
  panel.querySelector("[data-close-theme-preview]")?.addEventListener("click", () => {
    themePreviewId = null; renderThemes();
  });
  panel.querySelector("[data-preview-on-page]")?.addEventListener("click", (event) => {
    const preset = THEME_PRESETS.find((t) => t.id === event.currentTarget.dataset.previewOnPage);
    if (preset) previewThemeOnPage(preset);
  });
  panel.querySelectorAll("[data-apply-theme]").forEach((btn) => btn.addEventListener("click", () => {
    const preset = THEME_PRESETS.find((t) => t.id === btn.dataset.applyTheme);
    if (preset) applyThemePresetConfirmed(preset);
  }));
  $("#themeExport").addEventListener("click", () => {
    const preset = THEME_PRESETS.find((t) => t.id === current) || THEME_PRESETS[0];
    download("kelik-theme.json", JSON.stringify({ kelikTheme: 1, ...preset }, null, 2), "application/json");
    toast("Theme exported as kelik-theme.json");
  });
  $("#themeImport").addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const hex = /^#[0-9a-fA-F]{6}$/;
      const ok = data && data.kelikTheme === 1 && typeof data.name === "string" &&
        data.palette && ["brand", "accent", "paper", "ink", "surface", "muted"].every((k) => hex.test(data.palette[k] || "")) &&
        data.layout && /^\d+px$/.test(data.layout.containerWidth || "") &&
        !JSON.stringify(data).match(/<script|javascript:|https?:\/\//i);
      if (!ok) throw new Error("That file is not a valid, safe Kelik theme — nothing was changed.");
      const base = THEME_PRESETS[0];
      const preset = {
        ...base, ...data, id: "imported",
        palette: { ...base.palette, ...data.palette },
        fonts: { ...base.fonts, ...(data.fonts || {}) },
        layout: { ...base.layout, ...data.layout },
        structure: data.structure || base.structure,
      };
      applyThemePresetConfirmed(preset);
    } catch (err) {
      $("#themeNote").textContent = err instanceof Error ? err.message : "Theme import failed — nothing was changed.";
    }
  });
}

function renderDatabase() {
  const panel = $("#tab-database");
  const selected = localStorage.getItem("kelik-hosted-db") || "";
  const options = [
    ["github", "GitHub repository", "Data lives in your own repo; publish is verify-gated."],
    ["supabase", "Supabase", "Postgres with row-level security; keys stay in your project."],
    ["mysql", "MySQL / Postgres", "Your server, your connection string — never stored by Kelik. Database password is optional: leave it blank if your database has no password (common locally)."],
    ["local", "Local (this browser)", "Sample mode for trying Studio. Not for a live site."],
  ];
  panel.innerHTML =
    `<p><strong>Database</strong> — where this site's data lives. Kelik never stores your data, logins or API keys; the database is yours and stays in your account.</p>
    <p><strong>One Studio, one website:</strong> this Studio belongs to this website only — its own database, its own logins, its own one-time setup. My Sites is only a launcher for separate Studios; accounts and data never mix between websites.</p>
    <p><strong>Setup order:</strong> 1) Create an empty database and give the connection — Kelik auto-creates all tables (logins, pages, posts, media, shop orders/products/customers, form inbox, settings, versions), safely re-runnable. 2) Create the owner login — stored hashed in that database, never plain text, never in a Kelik central database. 3) This website's Studio is ready.</p>` +
    (selected
      ? `<p>Selected database: <strong>${esc(options.find((o) => o[0] === selected)?.[1] || selected)}</strong>. This selection is locked for this website — it cannot be changed or disconnected. Export/import only; changing database means starting over.</p>`
      : `<p class="prop-empty">No database selected yet — pick one. Sample data in this hosted Studio is labelled sample and never leaves your browser.</p>`) +
    options.map(([id, label, note]) =>
      `<p class="shop-row"><span><strong>${label}</strong> — ${note}</span>` +
      `<span class="shop-row-actions"><button class="btn btn-small" type="button" data-select-db="${id}" ${selected ? "disabled" : ""}>${selected === id ? "Selected (locked)" : selected ? "Locked" : "Select"}</button></span></p>`).join("") +
    `<h3>Studio logins for this website</h3>` +
    (selected && selected !== "local" && selected !== "github"
      ? `<p>Owner login will be stored hashed in this website's selected database. In this hosted sample, connect the editor backend to create it for real — nothing is faked here. Save the one-time recovery code at setup; Kelik cannot reset a lost login.</p>`
      : `<p><strong>Local-only logins (this browser/computer).</strong> ${selected === "github" ? "Your data repository is public, so password hashes must never be stored there." : "No database is connected for logins yet — database setup comes first."} Local-only logins do not travel with the website. Connect MySQL, Postgres or Supabase to store logins in your database.</p>`) +
    (selected ? `<h3>Export or import</h3><p>This database is locked for this website. Export a copy any time, or import a Kelik export into this same database in the editor backend. To use a different database, start over with a new website setup from scratch.</p>
      <div class="shop-actions"><button class="btn btn-small" type="button" id="dbExport">Export database</button></div>
      <p id="dbNote" class="prop-empty"></p>` : "");
  const exportDb = () => {
    download("kelik-database-export.json", JSON.stringify({ exportedAt: new Date().toISOString(), database: selected, note: "Hosted Studio sample export — your real data exports from your own backend.", pages: state.pages.map((p) => p.name) }, null, 2), "application/json");
    toast("Database export downloaded");
  };
  panel.querySelectorAll("[data-select-db]").forEach((btn) => btn.addEventListener("click", () => {
    const id = btn.dataset.selectDb;
    localStorage.setItem("kelik-hosted-db", id);
    renderDatabase(); toast("Database selected — connect it in the editor backend to go live");
  }));
  const exportBtn = $("#dbExport");
  if (exportBtn) exportBtn.addEventListener("click", exportDb);
  /* Connect this hosted Studio to the website's own Studio server
     (kelik editor on the owner's hosting, backed by its database).
     Connected is claimed only after a real answer from that server. */
  const endpoint = localStorage.getItem("kelik-hosted-endpoint") || "";
  const connectBox = document.createElement("div");
  connectBox.innerHTML =
    `<h3>Connect your website's Studio server</h3>
     <p>Run <code>kelik editor</code> on your own hosting (it holds your database connection), then paste its address here. This hosted Studio then talks to your server — your data and logins stay in your database, never with Kelik.</p>
     <p class="shop-row"><input id="dbEndpoint" type="url" aria-label="Your website's Studio server address" placeholder="https://studio.your-website.example" value="${esc(endpoint)}" style="flex:1;min-width:0">
     <span class="shop-row-actions"><button class="btn btn-small" type="button" id="dbConnect">Test connection</button></span></p>
     <p id="dbConnectNote" class="prop-empty">${endpoint ? "Saved address. Test the connection to confirm your server answers." : "Not connected — this copy works in your browser until your server is connected."}</p>`;
  panel.appendChild(connectBox);
  connectBox.querySelector("#dbConnect").addEventListener("click", async () => {
    const url = connectBox.querySelector("#dbEndpoint").value.trim().replace(/\/+$/, "");
    const note = connectBox.querySelector("#dbConnectNote");
    if (!/^https:\/\//.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url)) {
      note.textContent = "Use an https address (http is allowed only for localhost while testing). Nothing was saved.";
      return;
    }
    note.textContent = "Contacting your server…";
    try {
      const res = await fetch(url + "/api/session", { credentials: "include" });
      if (!res.ok && res.status !== 401) throw new Error("HTTP " + res.status);
      localStorage.setItem("kelik-hosted-endpoint", url);
      note.textContent = res.status === 401
        ? "Your server answered — sign in on your Studio server, then this hosted Studio can work against your database."
        : "Connected — your Studio server answered. Data and logins live in your database.";
      toast("Studio server connected");
    } catch (err) {
      note.textContent = "Could not reach that address (" + (err instanceof Error ? err.message : "network error") + "). Check the server is running and allows this origin. Nothing was saved as connected.";
    }
  });
}

/* ------------------------------------------------------------------ */
/* Tabs                                                                */
/* ------------------------------------------------------------------ */

const parityScreens = createParityScreens({
  getState: () => state,
  esc,
  toast,
  refresh: () => refresh(),
  download,
  compilerVersion: COMPILER_VERSION,
  getLatestVersion: () => latestVersion,
  compileErrors: () => lastDiagnostics.filter((d) => d.severity === "error").length,
});

const remainingScreens = createRemainingScreens({
  getState: () => state,
  esc,
  toast,
  refresh: () => refresh(),
  download,
  openTab: (tab) => openStudioTab(tab),
  getRole: () => (state.role === "public" ? "owner" : state.role),
  themePresets: THEME_PRESETS,
  applyThemePreset: (preset) => {
    state.pages.forEach((page, index) => {
      page.source = applyThemeToSource(page.source, preset, themeOptionsForPage(page, index));
    });
    syncGlobalStylesToTheme(preset);
    try { localStorage.setItem("kelik-hosted-theme", preset.id); } catch { /* local only */ }
    refresh();
  },
  getProjectFiles: () => buildFiles(),
  dashboardCounts: () => {
    const posts = hostedPostsLoad().posts;
    const comments = manageCommentsStore();
    const commentTotal = commentCounts(comments);
    const bookings = (() => { try { return JSON.parse(localStorage.getItem("kelik-bookings") || "[]"); } catch { return []; } })();
    return {
      pages: state.pages.length,
      posts: posts.filter((p) => p.status === "published").length,
      draftPosts: posts.filter((p) => p.status === "draft").length,
      media: Object.keys(state.files || {}).filter((f) => /^(assets|images)\//.test(f)).length,
      comments: commentTotal.approved ?? commentTotal.total ?? 0,
      pendingComments: commentTotal.pending ?? 0,
      bookings: bookings.length,
      users: 1,
    };
  },
  dashboardActivity: () => {
    const posts = hostedPostsLoad().posts;
    return posts.slice(0, 8).map((post) => ({
      id: `post-${post.slug}`,
      kind: post.status === "published" ? "post-published" : "post-draft",
      title: post.title,
      actor: post.author || "",
      at: post.updatedAt || new Date().toISOString(),
      href: "#/posts",
    }));
  },
  publishQuickDraft: (draft) => {
    const store = hostedPostsLoad();
    const slug = slugify(draft.title || "quick-draft");
    store.posts = [{
      slug, title: draft.title || "Untitled", body: draft.body, excerpt: "",
      cover: "", coverAlt: "", categories: [], tags: [], author: "owner",
      status: "published", publishAt: null, seoTitle: "", seoDescription: "",
      updatedAt: new Date().toISOString(), featured: false,
    }, ...store.posts.filter((p) => p.slug !== slug)];
    hostedPostsSave(store);
  },
});
remainingScreens.mountCommandPalette();

/* ------------------------------------------------------------------ */
/* Comments and Users are separate screens, as on localhost. Same     */
/* shared models as editor Studio (src/studio/* via lib). This hosted */
/* Studio keeps its working copy in this browser, so accounts and     */
/* comments here are local to this browser until the website's own    */
/* database Studio is connected — said plainly, never faked. Posts    */
/* live only in the Posts tab (one post store) and whole-site         */
/* export/import only on its own screen — neither is duplicated here. */
/* ------------------------------------------------------------------ */

function manageCommentsStore() {
  try {
    const raw = localStorage.getItem("kelik-comments");
    if (raw) return parseCommentsFile(raw).store;
  } catch { /* local only */ }
  return emptyCommentStore();
}

function saveManageComments(store) {
  try { localStorage.setItem("kelik-comments", serialiseComments(store)); } catch { /* in-memory */ }
}

/** Seed source only: posts shipped inside the project files. The
 *  Posts tab store is the one live post store; this is read once
 *  to seed it, never shown as a second posts list. */
function managePosts() {
  const raw = state.files && state.files["blog/posts.json"];
  if (!raw) return [];
  try { return JSON.parse(raw).posts || []; } catch { return []; }
}

function renderComments() {
  const panel = $("#tab-comments");
  if (!panel) return;
  const commentStore = manageCommentsStore();
  const counts = commentCounts(commentStore);
  const settings = commentStore.settings;
  const filter = renderComments.filter || "pending";
  const shown = listComments(commentStore, { status: filter });
  const actionButtons = (c) => [
    c.status !== "approved" ? ["approve", "Approve"] : null,
    c.status === "approved" ? ["hold", "Hold"] : null,
    c.status !== "spam" ? ["spam", "Spam"] : null,
    c.status !== "trash" ? ["trash", "Trash"] : null,
    c.status === "trash" ? ["restore", "Restore"] : null,
    c.status === "trash" ? ["delete", "Delete for good"] : null,
  ].filter(Boolean);

  panel.innerHTML =
    `<p class="screen-sub">Visitor comments wait here for approval. Only approved comments appear on your posts when you publish. Spam is held automatically with the reason shown. This hosted copy keeps comments in this browser until this website's own database Studio is connected.</p>` +
    `<div class="studio-card"><h3>Waiting: ${counts.pending} · Approved: ${counts.approved} · Spam: ${counts.spam} · Trash: ${counts.trash}</h3>` +
    `<p class="screen-sub">${settings.holdAll ? "Every new comment is held for approval." : "Clean comments go live straight away; spam is still held."}</p></div>` +
    `<div class="studio-card"><label>Show <select id="commentFilter">` +
    [["pending", "Waiting for approval"], ["approved", "Approved"], ["spam", "Spam"], ["trash", "Trash"], ["all", "All comments"]]
      .map(([value, label]) => `<option value="${value}"${filter === value ? " selected" : ""}>${label}</option>`).join("") +
    `</select></label></div>` +
    `<p id="commentStatus" role="status">${esc(renderComments.status || "")}</p>` +
    (shown.length === 0
      ? `<p class="screen-sub">No comments here.</p>`
      : `<div class="studio-card"><div class="shop-actions">` +
        `<button class="btn btn-small" type="button" data-comment-bulk="approve">Approve all shown</button>` +
        `<button class="btn btn-small" type="button" data-comment-bulk="spam">Spam all shown</button>` +
        `<button class="btn btn-small" type="button" data-comment-bulk="trash">Trash all shown</button>` +
        `</div></div>` +
        shown.map((c) =>
          `<div class="studio-card"><div class="shop-row"><strong>${esc(c.author)} · ${esc(c.postSlug)}</strong>` +
          `<span class="topbar-draft">${esc(c.status)}</span></div>` +
          `<p>${esc(c.body)}</p>` +
          `<p class="screen-sub">${esc(c.email)} · ${esc(new Date(c.createdAt).toLocaleString())}${c.spamReason ? ` · Held: ${esc(c.spamReason)}` : ""}</p>` +
          `<div class="shop-actions">${actionButtons(c).map(([action, label]) =>
            `<button class="btn btn-small" type="button" data-comment-id="${esc(c.id)}" data-comment-action="${action}">${label}</button>`).join("")}</div></div>`,
        ).join("")) +
    `<div class="studio-card"><h3>Submit test comment</h3>` +
    `<form id="commentTestForm" class="shop-form">` +
    `<label>Post slug <input name="postSlug" required value="${esc(hostedPostsLoad().posts[0]?.slug || "hello")}"></label>` +
    `<label>Your name <input name="author" required></label>` +
    `<label>Email (never shown) <input name="email" type="email" required></label>` +
    `<label>Comment <input name="body" required></label>` +
    `<div class="shop-actions"><button class="btn" type="submit">Submit test comment</button></div></form></div>` +
    `<div class="studio-card"><h3>Moderation settings</h3>` +
    `<form id="commentSettingsForm" class="shop-form">` +
    `<label class="check-line"><input type="checkbox" name="holdAll"${settings.holdAll ? " checked" : ""}> Hold every new comment for approval</label>` +
    `<label>Hold comments with more than this many links <input name="maxLinks" type="number" min="0" max="20" value="${esc(settings.maxLinks)}"></label>` +
    `<label>Blocked words (comma separated, sent to spam) <input name="blockedWords" type="text" value="${esc((settings.blockedWords || []).join(", "))}" placeholder="casino, free money"></label>` +
    `<label>Close comments after this many days (0 = never) <input name="closeAfterDays" type="number" min="0" max="3650" value="${esc(settings.closeAfterDays || 0)}"></label>` +
    `<div class="shop-actions"><button class="btn btn-primary" type="submit">Save settings</button></div></form></div>`;

  const moderate = (ids, action) => {
    if (action === "delete" &&
        !window.confirm("Risk warning: delete this comment for good? This cannot be undone.")) return;
    moderateComments(commentStore, ids, action);
    saveManageComments(commentStore);
    renderComments.status = "Comment updated.";
    renderComments();
  };
  $("#commentFilter")?.addEventListener("change", (event) => {
    renderComments.filter = event.target.value;
    renderComments();
  });
  panel.querySelectorAll("[data-comment-bulk]").forEach((btn) =>
    btn.addEventListener("click", () => moderate(shown.map((c) => c.id), btn.dataset.commentBulk)));
  panel.querySelectorAll("[data-comment-id]").forEach((btn) =>
    btn.addEventListener("click", () => moderate([btn.dataset.commentId], btn.dataset.commentAction)));
  $("#commentTestForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      const comment = submitComment(commentStore, {
        postSlug: String(form.get("postSlug") || ""),
        author: String(form.get("author") || ""),
        email: String(form.get("email") || ""),
        body: String(form.get("body") || ""),
      });
      saveManageComments(commentStore);
      renderComments.filter = comment.status;
      renderComments.status = comment.status === "approved"
        ? "Comment is live."
        : "Comment is waiting for approval" + (comment.spamReason ? ` (${comment.spamReason})` : "") + ".";
    } catch (err) {
      renderComments.status = err instanceof Error ? err.message : "That comment could not be saved.";
    }
    renderComments();
  });
  $("#commentSettingsForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    updateCommentSettings(commentStore, {
      holdAll: form.get("holdAll") === "on",
      maxLinks: Number(form.get("maxLinks")),
      blockedWords: String(form.get("blockedWords") || "").split(",").map((w) => w.trim()).filter(Boolean),
      closeAfterDays: Number(form.get("closeAfterDays")),
    });
    saveManageComments(commentStore);
    renderComments.status = "Settings saved.";
    renderComments();
    toast("Comment settings saved");
  });
}
renderComments.filter = "pending";
renderComments.status = "";

function renderUsers() {
  const panel = $("#tab-users");
  if (!panel) return;
  panel.innerHTML =
    `<p class="screen-sub">People who can sign in to this website's Studio. Logins live in this website's own database — one Studio, one website. Invite and reset codes are shown once for you to share; Kelik does not email them.</p>` +
    `<div class="studio-card"><h3>Roles</h3><ul>` +
    STUDIO_ROLES.map((role) =>
      `<li><strong>${esc(role)}</strong> — ${esc(ROLE_LABELS[role])}<br>` +
      `<span class="prop-empty">Can: ${esc(capabilitiesFor(role).join(", "))}</span></li>`).join("") +
    `</ul></div>` +
    `<div class="studio-card"><div class="shop-row"><strong>Site owner · this browser</strong>` +
    `<span class="topbar-draft">owner · active</span></div>` +
    `<p class="screen-sub">Can: ${esc(capabilitiesFor("owner").join(", "))}</p>` +
    `<p class="screen-sub">This hosted copy has no login — it works in your browser, so there are no other users to list here yet. Once this website's own database Studio is connected, its users, roles, invites and password reset codes are managed on this same screen, with logins stored in that database and codes shown once, stored only as hashes.</p>` +
    `<div class="shop-actions"><button class="btn" type="button" data-users-open="database">Open Database</button>` +
    `<button class="btn" type="button" data-users-open="settings">Open Account &amp; badge</button></div></div>` +
    `<div class="studio-card"><h3>Invite a user</h3>` +
    `<p class="screen-sub">Invites are created in this website's own database Studio, where the invite code is shown once for you to share. Connect the database first, then invite from the Users screen there.</p>` +
    `<div class="shop-actions"><button class="btn" type="button" data-users-open="database">Open Database</button></div></div>`;
  panel.querySelectorAll("[data-users-open]").forEach((btn) =>
    btn.addEventListener("click", () => openStudioTab(btn.dataset.usersOpen)));
}

/* Edit is its own classic screen, distinct from the Builder
 * canvas: page picker, preview, and every block's words in a
 * list with Save — the editor renderEdit shape, adapted to
 * this browser copy. Open in Builder jumps to the canvas. */
let editDevice = "desktop";
function renderEdit() {
  const panel = $("#tab-edit");
  if (!panel) return;
  compileCurrent();
  const page = currentPage();
  const sections = listSections(page.source);
  const versions = listVersions(loadVersions());
  const draft = publishDraftState(versions);
  const textLabel = (text) => {
    if (text.path.endsWith("#prop:ALT")) return "Photo description (alt text)";
    const prop = /#prop:([A-Z]+)$/.exec(text.path)?.[1];
    return prop ? prop.charAt(0) + prop.slice(1).toLowerCase() : "Text";
  };
  panel.innerHTML =
    `<p class="screen-sub">Click any text or photo in the preview to change it. Changes are drafts until you publish. In this hosted copy, pick the words from the list below to change them — or open the same page in Builder.</p>` +
    publishProblemsCard() +
    `<div class="studio-card"><div class="shop-row">` +
    `<label>Page <select id="editPageSelect">` +
    state.pages.map((p, i) =>
      `<option value="${i}"${i === state.current ? " selected" : ""}>${esc(p.name)} (${esc(cleanDisplayPath(p.path))})</option>`).join("") +
    `</select></label>` +
    `<div class="segmented" role="group" aria-label="Preview size">` +
    [["desktop", "Desktop"], ["mobile", "Phone"]].map(([id, label]) =>
      `<button class="seg-btn" type="button" data-edit-device="${id}" aria-pressed="${editDevice === id}">${label}</button>`).join("") +
    `</div>` +
    `<span class="topbar-draft">${draft ? "Draft changes — not published" : "Published"}</span>` +
    `<button class="btn btn-primary" type="button" id="editOpenBuilder">Open in Builder</button></div>` +
    `<iframe id="editPreview" title="Website preview — click text or photos to edit" sandbox="allow-scripts allow-same-origin" ` +
    `style="width:${editDevice === "mobile" ? "390px" : "100%"};max-width:100%;height:520px;border:1px solid #e2e6ea;border-radius:12px;background:#fff"></iframe>` +
    `<p class="screen-sub">Preview shows the HTML rendering; publishing uses the site's chosen format and runs the full proof check.</p></div>` +
    `<div class="studio-card"><h3>Click something to edit</h3>` +
    `<p class="screen-sub">Pick from the list below, or open this page in Builder and click text or a photo there.</p></div>` +
    `<div class="studio-card"><h3>All text on this page</h3>` +
    (sections.length === 0
      ? `<p class="screen-sub">No blocks on this page yet. Open it in Builder to add the first block.</p>`
      : sections.map((section) => {
          const texts = section.texts.filter((t) =>
            !t.path.endsWith("#prop:URL") && !t.path.endsWith("#prop:SOURCE"));
          return `<div class="shop-card"><div class="shop-row"><strong>${esc(section.label || section.kind)}</strong>` +
            `<span class="prop-empty">${esc(section.kind)}</span>` +
            `<button class="btn btn-small" type="button" data-edit-builder-section="${section.index}">Open in Builder</button></div>` +
            (texts.length === 0
              ? `<p class="prop-empty">No editable words in this block.</p>`
              : texts.map((text, textIndex) =>
                  `<label>${esc(textLabel(text))} ` +
                  `<textarea rows="2" data-edit-text="${section.index}:${textIndex}" data-edit-path="${esc(text.path)}">${esc(text.text)}</textarea></label>` +
                  `<div class="shop-actions"><button class="btn btn-small" type="button" data-edit-save="${section.index}:${textIndex}">Save</button></div>`,
                ).join("")) +
            `</div>`;
        }).join("")) +
    `</div>`;

  const preview = $("#editPreview");
  if (preview && lastHtml !== null) preview.srcdoc = previewHtmlWithAssets(lastHtml);
  $("#editPageSelect")?.addEventListener("change", (event) => {
    state.current = Number(event.target.value);
    state.selected = 0;
    refresh();
    renderEdit();
  });
  panel.querySelectorAll("[data-edit-device]").forEach((btn) =>
    btn.addEventListener("click", () => { editDevice = btn.dataset.editDevice; renderEdit(); }));
  const openBuilder = (sectionIndex) => {
    if (Number.isInteger(sectionIndex)) {
      state.selected = sectionIndex;
      refresh();
    }
    document.querySelector('[data-nav="builder"]')?.click();
  };
  $("#editOpenBuilder")?.addEventListener("click", () => openBuilder());
  panel.querySelectorAll("[data-edit-builder-section]").forEach((btn) =>
    btn.addEventListener("click", () => openBuilder(Number(btn.dataset.editBuilderSection))));
  panel.querySelectorAll("[data-edit-save]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const input = panel.querySelector(`[data-edit-text="${btn.dataset.editSave}"]`);
      if (!input) return;
      const sectionIndex = Number(btn.dataset.editSave.split(":")[0]);
      applySourceEdit(
        () => setSectionText(currentPage().source, sectionIndex, input.dataset.editPath, input.value),
        { message: "Saved as a draft. Publish to make it live." },
      );
      renderEdit();
    }));
}

/* Extensions: the registry catalogue installs in this
 * website's own database Studio (the component files are not
 * part of this hosted copy, so no Install button here can be
 * real). The ready-made sections that do work in this browser
 * are the Sections library; the built-in screens cover the
 * common extras. Said plainly, never faked. */
function renderExtensions() {
  const holder = $("#extensionsCatalogue");
  if (!holder) return;
  holder.innerHTML =
    `<div class="studio-card"><h3>Installed in this browser</h3>` +
    `<p class="screen-sub">No extensions installed yet. Extension installs run the full safety check in this website's own database Studio, where the catalogue lives; this hosted copy cannot install them. The built-in screens — Shop, Booking, Forms, SEO and Live API — already cover the common extras, and ready-made sections you can add here are in the Sections library.</p>` +
    `<div class="shop-actions">` +
    `<button class="btn" type="button" data-extensions-open="library">Open Sections library</button>` +
    `<button class="btn" type="button" data-extensions-open="database">Open Database</button>` +
    `</div></div>`;
  holder.querySelectorAll("[data-extensions-open]").forEach((btn) =>
    btn.addEventListener("click", () => openStudioTab(btn.dataset.extensionsOpen)));
}

/* Whole-site transfer — the top bar Export/Import is the single
 * entry. Export is the whole-site bundle (content + settings,
 * never logins or credentials); Import accepts that bundle
 * (.zip or .json, plan + risk check first) and older pages-only
 * project .json files, so earlier exports still open. */
function collectSiteBundle() {
  const files = [{
    path: "kelik.json",
    content: JSON.stringify({ name: state.projectName, entry: state.pages[0]?.file || "index.kelik", pages: state.pages.map((p) => ({ file: p.file, path: p.path, label: p.name })), ...(state.siteTools ? { siteTools: state.siteTools } : {}), ...(state.businessDetails ? { businessDetails: state.businessDetails } : {}) }, null, 2),
    encoding: "utf8",
  }];
  for (const page of state.pages) {
    files.push({ path: page.file.startsWith("src/") ? page.file : `src/${page.file}`, content: page.source, encoding: "utf8" });
  }
  for (const [path, content] of Object.entries(state.files || {})) {
    if (typeof content === "string" && !files.some((f) => f.path === path)) {
      const dataUrl = /^data:(?:image|font)\/[a-z+.-]+;base64,(.*)$/s.exec(content);
      if (dataUrl && /^(assets|images|fonts)\//.test(path)) {
        // Uploaded photo/font: export the real binary file, not the data URL.
        files.push({ path, content: dataUrl[1], encoding: "base64" });
      } else {
        files.push({ path, content, encoding: "utf8" });
      }
    }
  }
  return buildSiteBundle({ siteName: state.projectName, files });
}

function importSiteBundle(bundle) {
  const existing = ["kelik.json", ...state.pages.map((p) => (p.file.startsWith("src/") ? p.file : `src/${p.file}`)), ...Object.keys(state.files || {})];
  const plan = planSiteImport(bundle, existing);
  if (!riskConfirm(`Import "${plan.siteName}" into this browser copy?`, [
    `${plan.totalFiles} file(s): ${plan.overwrite.length} replace existing, ${plan.create.length} new.`,
    ...plan.riskLines,
  ])) return false;
  state.files = state.files || {};
  const MIME_BY_EXT = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml", avif: "image/avif", woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", otf: "font/otf" };
  for (const entry of bundle.files) {
    if (entry.encoding === "utf8") state.files[entry.path] = entry.content;
    else if (entry.encoding === "base64" && /^(assets|images|fonts)\//.test(entry.path)) {
      const mime = MIME_BY_EXT[entry.path.split(".").pop().toLowerCase()];
      if (mime) state.files[entry.path] = `data:${mime};base64,${entry.content}`;
    }
  }
  const pageFiles = bundle.files.filter((f) => f.encoding === "utf8" && f.path.endsWith(".kelik"));
  if (pageFiles.length > 0) {
    state.pages = pageFiles.map((f) => ({
      name: f.path.split("/").pop().replace(/\.kelik$/, ""),
      file: f.path,
      path: f.path.replace(/^src\//, "").replace(/\.kelik$/, ".html"),
      source: f.content,
    }));
    state.current = 0;
    state.selected = 0;
  }
  if (bundle.siteName) state.projectName = bundle.siteName;
  const configEntry = bundle.files.find((f) => f.path === "kelik.json" && f.encoding === "utf8");
  if (configEntry) {
    try {
      const config = JSON.parse(configEntry.content);
      if (config.siteTools) state.siteTools = config.siteTools;
      if (config.businessDetails) state.businessDetails = config.businessDetails;
    } catch { /* pages still imported; settings stay as they were */ }
  }
  refresh();
  toast(`Imported ${plan.totalFiles} file(s) into this browser copy — logins and the selected database are unchanged. Check the site, then publish.`);
  return true;
}

/* ------------------------------------------------------------------ */
/* Appearance hub + Posts admin depth                                  */
/* Appearance is the single entry to the look-and-layout screens
/* (Theme presets, Installed themes, Customizer, Menus, Widgets,
/* Sections library, Head & Footer, Site editor, Links) — none of
/* them also has a top tab. No dead links: every card opens the
/* real screen through openStudioTab/switchTab. Posts mirrors the shared pure     */
/* model in src/studio/posts-admin.ts (search/filter/bulk/quick-edit/  */
/* permalink/validation); hosted posts live in this browser until the  */
/* website's own database Studio is connected — labelled, not faked.   */
/* ------------------------------------------------------------------ */

/** Open a Studio screen by id. Works whether or not the screen has
 *  a top tab button — hub-card screens (Appearance, Site settings)
 *  deliberately have none, so this must not depend on clicking one. */
function openStudioTab(name) {
  return switchTab(name);
}

function renderAppearance() {
  const panel = $("#tab-appearance");
  if (!panel) return;
  const cards = [
    ["themes", "Theme presets", "Six layout presets — layout, type scale, header and rhythm, not only colours. Import/export your own theme."],
    ["theme-library", "Installed themes", "Install themes, create a child theme, preview and activate with a risk check."],
    ["design", "Customizer / Global Styles", "Brand colours, fonts, heading sizes, buttons, spacing and site identity, applied to every page."],
    ["sitemenus", "Menus", "Named menus with nested items and custom links, assigned to header, footer, sidebar and mobile locations."],
    ["widgets", "Widgets", "Small blocks around the page — text, links, contact details, an image or a menu — per widget area."],
    ["library", "Sections library", "Reusable sections and synced blocks — save a section once, insert it on any page, edit synced copies everywhere at once."],
    ["headfooter", "Header & Footer Builder", "Design your own header and footer — drag logo, menu, search, cart, social, buttons, text and images into columns. Applies to every page."],
    ["site-editor", "Site editor", "Templates for home, single, archive and 404, plus header/footer parts and assignments."],
    ["links", "Links", "Page addresses (permalinks) and redirects — rename an address and the old one keeps working."],
  ];
  panel.innerHTML =
    `<p><strong>Appearance</strong> — everything that decides how your site looks, in one place. Each card opens the real screen; changes preview instantly and publish is verify-gated.</p>` +
    `<div class="theme-grid">` +
    cards.map(([tab, label, note]) =>
      `<article class="theme-card"><strong style="display:block;font-size:18px">${esc(label)}</strong>` +
      `<p>${esc(note)}</p>` +
      `<button class="btn btn-small btn-primary" type="button" data-appearance-open="${tab}">Open ${esc(label)}</button></article>`).join("") +
    `</div>`;
  panel.querySelectorAll("[data-appearance-open]").forEach((btn) =>
    btn.addEventListener("click", () => openStudioTab(btn.dataset.appearanceOpen)));
}

/* ----- Posts: local state (this browser) ----- */

const HOSTED_POSTS_KEY = "kelik-hosted-posts-v1";
let hostedPostsUi = { query: "", status: "all", category: "", editing: null, quick: null, selected: new Set() };

function hostedPostsSeed() {
  const existing = managePosts();
  if (existing.length > 0) {
    return { posts: existing.map((p) => ({ categories: [], tags: [], ...p })), revisions: [], sample: false };
  }
  const now = new Date().toISOString();
  return {
    sample: true,
    revisions: [],
    posts: [
      { slug: "welcome-to-our-blog", title: "Welcome to our blog", body: "News, tips and stories from the team.", excerpt: "News, tips and stories from the team.", cover: "", coverAlt: "", categories: ["News"], tags: ["welcome"], author: "Site owner", status: "published", publishAt: null, seoTitle: "", seoDescription: "", updatedAt: now, featured: true },
      { slug: "seasonal-tips", title: "Seasonal tips (scheduled)", body: "This post appears on its publish date.", excerpt: "", cover: "", coverAlt: "", categories: ["Guides"], tags: ["tips"], author: "Site owner", status: "published", publishAt: new Date(Date.now() + 7 * 864e5).toISOString(), seoTitle: "", seoDescription: "", updatedAt: now, featured: false },
      { slug: "draft-idea", title: "Draft idea", body: "Still being written.", excerpt: "", cover: "", coverAlt: "", categories: ["News"], tags: [], author: "Site owner", status: "draft", publishAt: null, seoTitle: "", seoDescription: "", updatedAt: now, featured: false },
    ],
  };
}

function hostedPostsLoad() {
  try {
    const raw = localStorage.getItem(HOSTED_POSTS_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (data && Array.isArray(data.posts)) return { revisions: [], sample: false, ...data };
    }
  } catch { /* local only */ }
  return hostedPostsSeed();
}

function hostedPostsSave(store) {
  try { localStorage.setItem(HOSTED_POSTS_KEY, JSON.stringify(store)); } catch { /* in-memory */ }
}

function postDisplayStatus(post, now = new Date()) {
  if (post.status === "trash") return "trash";
  if (post.status !== "published") return "draft";
  if (!post.publishAt) return "live";
  const at = Date.parse(post.publishAt);
  return !Number.isNaN(at) && at <= now.getTime() ? "live" : "scheduled";
}

const POST_STATUS_LABELS = { live: "Live", scheduled: "Scheduled", draft: "Draft", trash: "Trash" };

function hostedPostPermalink(post) {
  return `/blog/${(post.slug || "post").trim() || "post"}/`;
}

function hostedPostsShown(posts) {
  const ui = hostedPostsUi;
  const terms = ui.query.toLowerCase().split(/\s+/).filter(Boolean);
  return posts.filter((post) => {
    const display = postDisplayStatus(post);
    if (ui.status === "all" ? display === "trash" : display !== ui.status) return false;
    if (ui.category && !(post.categories || []).some((c) => c.toLowerCase() === ui.category.toLowerCase())) return false;
    if (terms.length) {
      const hay = [post.title, post.slug, post.author, post.excerpt, post.body,
        (post.categories || []).join(" "), (post.tags || []).join(" ")].join("\n").toLowerCase();
      if (!terms.every((t) => hay.includes(t))) return false;
    }
    return true;
  });
}

function splitTerms(value) {
  const seen = new Set(); const out = [];
  for (const raw of String(value || "").split(",")) {
    const term = raw.trim().replace(/\s+/g, " ");
    if (!term || seen.has(term.toLowerCase())) continue;
    seen.add(term.toLowerCase()); out.push(term);
  }
  return out;
}

function validateHostedPost(input, posts, originalSlug) {
  const problems = [];
  if (!input.title.trim()) problems.push("Give the post a title first.");
  if (input.title.trim().length > 200) problems.push("The title is over 200 characters — shorten it.");
  if (input.slug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug)) {
    problems.push(`The web address "${input.slug}" can only use lowercase letters, numbers and hyphens.`);
  }
  const clash = posts.find((p) => p.slug === input.slug && p.slug !== originalSlug);
  if (input.slug && clash) problems.push(`Another post ("${clash.title}") already uses the web address "${input.slug}".`);
  if ((input.excerpt || "").trim().length > 500) problems.push("The summary is over 500 characters — shorten it.");
  if (input.categories.length > 10) problems.push("Use at most 10 categories per post.");
  if (input.tags.length > 10) problems.push("Use at most 10 tags per post.");
  if (input.publishAt && Number.isNaN(Date.parse(input.publishAt))) problems.push("The publish date is not a valid date.");
  if (input.status === "published" && input.cover && !input.coverAlt.trim()) {
    problems.push("Describe the featured image (alt text) before publishing — screen readers and search engines need it.");
  }
  return problems;
}

function renderPosts() {
  const panel = $("#tab-posts");
  if (!panel) return;
  const store = hostedPostsLoad();
  const posts = store.posts;
  const ui = hostedPostsUi;
  const counts = { all: 0, live: 0, scheduled: 0, draft: 0, trash: 0 };
  for (const p of posts) { const d = postDisplayStatus(p); counts[d] += 1; if (d !== "trash") counts.all += 1; }
  const categories = listCategories(posts.filter((p) => p.status !== "trash"));
  const shown = hostedPostsShown(posts);
  const editing = ui.editing === "__new__"
    ? { slug: "", title: "", body: "", excerpt: "", cover: "", coverAlt: "", categories: [], tags: [], author: "", status: "draft", publishAt: null, seoTitle: "", seoDescription: "", featured: false }
    : posts.find((p) => p.slug === ui.editing) || null;
  const mediaPaths = Object.keys(state.files || {}).filter((path) => /^(assets|images)\//.test(path));
  const dateLabel = (p) => {
    const iso = p.publishAt || p.updatedAt;
    const d = iso ? new Date(iso) : null;
    return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—";
  };

  const statusLinks = [["all", "All"], ["live", "Live"], ["scheduled", "Scheduled"], ["draft", "Drafts"], ["trash", "Trash"]]
    .map(([id, label]) =>
      `<button class="btn btn-small${ui.status === id ? " btn-primary" : ""}" type="button" data-post-status="${id}">${label} (${counts[id]})</button>`).join(" ");

  const rows = shown.map((post) => {
    const display = postDisplayStatus(post);
    const quick = ui.quick === post.slug;
    return `<tr>` +
      `<td><input type="checkbox" data-post-check="${esc(post.slug)}"${ui.selected.has(post.slug) ? " checked" : ""} aria-label="Select ${esc(post.title)}"></td>` +
      `<td><strong>${esc(post.title)}</strong>${post.featured ? " · Featured" : ""}<br><span class="prop-empty">${esc(hostedPostPermalink(post))}</span><br>` +
      `<button class="btn btn-small" type="button" data-post-edit="${esc(post.slug)}">Edit</button> ` +
      `<button class="btn btn-small" type="button" data-post-quick="${esc(post.slug)}">Quick Edit</button> ` +
      (display === "trash"
        ? `<button class="btn btn-small" type="button" data-post-restore="${esc(post.slug)}">Restore</button> `
        : `<button class="btn btn-small" type="button" data-post-trash="${esc(post.slug)}">Trash</button> `) +
      `<button class="btn btn-small btn-danger-ghost" type="button" data-post-delete="${esc(post.slug)}">Delete</button></td>` +
      `<td>${esc(post.author || "—")}</td>` +
      `<td>${esc((post.categories || []).join(", ") || "—")}</td>` +
      `<td>${esc((post.tags || []).join(", ") || "—")}</td>` +
      `<td>${POST_STATUS_LABELS[display]}</td>` +
      `<td>${esc(dateLabel(post))}</td></tr>` +
      (quick
        ? `<tr><td colspan="7"><form data-quick-form="${esc(post.slug)}" class="shop-form">` +
          `<label>Title <input name="title" value="${esc(post.title)}" required></label>` +
          `<label>Slug <input name="slug" value="${esc(post.slug)}" required></label>` +
          `<label>Status <select name="status">` +
          [["draft", "Draft"], ["published", "Published"], ["trash", "Trash"]].map(([v, l]) =>
            `<option value="${v}"${post.status === v ? " selected" : ""}>${l}</option>`).join("") + `</select></label>` +
          `<label>Categories <input name="categories" value="${esc((post.categories || []).join(", "))}"></label>` +
          `<label>Tags <input name="tags" value="${esc((post.tags || []).join(", "))}"></label>` +
          `<span class="shop-actions"><button class="btn btn-primary btn-small" type="submit">Save quick edit</button>` +
          `<button class="btn btn-small" type="button" data-quick-cancel>Cancel</button></span>` +
          `<span class="prop-empty" data-quick-error></span></form></td></tr>`
        : "");
  }).join("");

  const revisions = editing && ui.editing !== "__new__"
    ? (store.revisions || []).filter((r) => r.slug === editing.slug).slice().reverse()
    : [];

  panel.innerHTML = editing ? "" :
    `<p><strong>Posts</strong> — write news and articles. Drafts stay private, scheduled posts appear on their date, trashed posts can be restored, and every live post gets its own page plus a spot in your RSS feed.</p>` +
    `<p class="prop-empty">${store.sample ? "Sample posts shown so you can try the screen. " : ""}This hosted copy keeps posts in this browser until this website's own database Studio is connected — there, the same screen saves to your database.</p>` +
    `<div class="shop-row"><span>${statusLinks}</span>` +
    `<button class="btn btn-primary" type="button" id="postNew">Write a post</button></div>` +
    `<div class="shop-row"><label>Search posts <input id="postSearch" type="search" value="${esc(ui.query)}" placeholder="Title, author, category, tag…"></label>` +
    `<label>Category <select id="postCategory"><option value="">All categories</option>` +
    categories.map((c) => `<option value="${esc(c.name)}"${ui.category === c.name ? " selected" : ""}>${esc(c.name)} (${c.count})</option>`).join("") +
    `</select></label>` +
    `<label>Bulk action <select id="postBulkAction"><option value="">Choose…</option>` +
    `<option value="publish">Publish now</option><option value="draft">Move to Draft</option>` +
    `<option value="trash">Move to Trash</option><option value="restore">Restore from Trash</option>` +
    `<option value="delete">Delete for good</option></select></label>` +
    `<button class="btn" type="button" id="postBulkApply">Apply to ticked</button></div>` +
    (shown.length === 0
      ? `<p class="prop-empty">${posts.length ? "No posts match." : "No posts yet — write your first one."}</p>`
      : `<div style="overflow-x:auto"><table style="width:100%;min-width:640px;border-collapse:collapse;text-align:left">` +
        `<thead><tr><th><input type="checkbox" id="postCheckAll" aria-label="Select all shown posts"></th>` +
        `<th>Title</th><th>Author</th><th>Categories</th><th>Tags</th><th>Status</th><th>Date</th></tr></thead>` +
        `<tbody>${rows}</tbody></table></div>`);
  if (editing) panel.innerHTML =
    (editing
      ? `<div class="classic-head"><h2>${ui.editing === "__new__" ? "Add New Post" : "Edit Post"}</h2>` +
        `<button class="btn btn-small" type="button" id="postEditorCancel">← All Posts</button>` +
        `<div class="classic-screenopts">` +
        `<details><summary>Screen Options</summary><div class="opts-panel"><strong>Show on screen</strong>` +
        [["publish", "Publish"], ["categories", "Categories"], ["tags", "Tags"], ["featured", "Featured Image"], ["excerpt", "Excerpt"], ["custom", "Custom Fields"], ["discussion", "Discussion"], ["author", "Author"], ["seo", "Search (SEO)"]]
          .map(([id, label]) => `<label><input type="checkbox" data-screenopt="${id}" checked> ${label}</label>`).join("") +
        `</div></details>` +
        `<details><summary>Help</summary><div class="opts-panel"><strong>Writing a post</strong>` +
        `<p><strong>Visual</strong> is the easy editor — type and use the toolbar. <strong>Text</strong> shows the plain text with simple marks: <code>**bold**</code>, <code>## heading</code>, <code>- list</code>.</p>` +
        `<p>Save Draft keeps it private. Publish puts it live on its publish date. Scheduled posts appear automatically.</p></div></details>` +
        `</div></div>` +
        `<form id="postEditorForm"><div class="classic-grid"><div class="classic-main">` +
        `<label class="visually-hidden" for="postTitle">Post title</label>` +
        `<input id="postTitle" class="classic-title" name="title" type="text" required placeholder="Add title" value="${esc(editing.title)}">` +
        `<p class="classic-permalink">Permalink: <code id="postPermalink">${esc(hostedPostPermalink(editing))}</code> ` +
        `<label>Slug <input name="slug" value="${esc(editing.slug)}" placeholder="auto from the title" style="width:180px"></label></p>` +
        `<div class="classic-editor-box">` +
        `<div class="classic-editor-bar"><button class="btn btn-small" type="button" data-post-add-media>Add Media</button>` +
        `<span class="prop-note">Insert a photo into the post</span>` +
        `<div class="classic-tabs" role="tablist" aria-label="Editor mode">` +
        `<button class="classic-tab" type="button" role="tab" aria-selected="true" data-post-mode="visual">Visual</button>` +
        `<button class="classic-tab" type="button" role="tab" aria-selected="false" data-post-mode="text">Text</button></div></div>` +
        `<div class="classic-toolbar" role="toolbar" aria-label="Formatting">` +
        [["bold", "<b>B</b>", "Bold"], ["italic", "<i>I</i>", "Italic"], ["underline", "<u>U</u>", "Underline"],
         ["h2", "<b>H2</b>", "Heading"], ["quote", "Quote", "Quote"], ["list", "List", "Bulleted list"],
         ["link", "Link", "Insert link"], ["more", "Read more", "Read-more break"]]
          .map(([id, label, title]) => `<button class="classic-tool" type="button" data-post-format="${id}" title="${title}">${label}</button>`).join("") +
        `</div>` +
        `<div id="postVisual" class="classic-visual" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Post text (visual editor)"></div>` +
        `<label class="visually-hidden" for="postBody">Post text</label>` +
        `<textarea id="postBody" class="classic-source" name="body" rows="14" hidden>${esc(editing.body || "")}</textarea>` +
        `<div class="classic-wordcount" data-post-wordcount></div></div>` +
        `<div class="classic-preview" id="postPreview" hidden></div>` +
        `<p class="prop-empty" id="postEditorError" role="alert"></p>` +
        `<section class="metabox" data-metabox="excerpt"><h3>Excerpt</h3><div class="metabox-body">` +
        `<label>Summary shown in lists and search <textarea name="excerpt" rows="3">${esc(editing.excerpt || "")}</textarea></label></div></section>` +
        `<section class="metabox" data-metabox="custom"><h3>Custom Fields</h3><div class="metabox-body">` +
        `<label>Name <input name="customName" value="${esc(editing.customName || "")}" placeholder="e.g. hero_note"></label>` +
        `<label>Value <input name="customValue" value="${esc(editing.customValue || "")}"></label></div></section>` +
        `<section class="metabox" data-metabox="discussion"><h3>Discussion</h3><div class="metabox-body">` +
        `<label class="check-line"><input type="checkbox" name="discussion"${editing.discussion ? " checked" : ""}> Allow comments on this post</label></div></section>` +
        `<section class="metabox" data-metabox="seo"><h3>Search (SEO)</h3><div class="metabox-body">` +
        `<label>Search title (optional) <input name="seoTitle" value="${esc(editing.seoTitle || "")}"></label>` +
        `<label>Search description (optional) <textarea name="seoDescription" rows="2">${esc(editing.seoDescription || "")}</textarea></label></div></section>` +
        `</div><div class="classic-side">` +
        `<section class="metabox" data-metabox="publish"><h3>Publish</h3><div class="metabox-body">` +
        `<div class="publish-row"><button class="btn" type="button" data-post-save="draft">Save Draft</button>` +
        `<button class="btn" type="button" id="postPreviewBtn">Preview</button></div>` +
        `<div class="publish-meta">` +
        `<label>Status <select name="status">` +
        [["draft", "Draft"], ["published", "Published"], ["trash", "Trash"]].map(([v, l]) =>
          `<option value="${v}"${editing.status === v ? " selected" : ""}>${l}</option>`).join("") + `</select></label>` +
        `<label>Visibility <select name="visibility">` +
        [["public", "Public"], ["private", "Private"], ["password", "Password protected"]].map(([v, l]) =>
          `<option value="${v}"${(editing.visibility || "public") === v ? " selected" : ""}>${l}</option>`).join("") + `</select></label>` +
        `<label>Publish <input name="publishAt" type="datetime-local" value="${editing.publishAt ? esc(editing.publishAt.slice(0, 16)) : ""}"></label></div>` +
        `<label class="check-line"><input type="checkbox" name="featured"${editing.featured ? " checked" : ""}> Featured post (shown first)</label>` +
        `</div><div class="metabox-foot">` +
        (ui.editing === "__new__" ? "<span></span>" : `<button class="trash-link" type="button" data-post-save="trash">Move to Trash</button>`) +
        `<button class="btn btn-primary" type="submit" data-post-save="published">Publish</button></div></section>` +
        `<section class="metabox" data-metabox="categories"><h3>Categories</h3><div class="metabox-body">` +
        categories.map((c) => `<label class="check-line"><input type="checkbox" data-post-category="${esc(c.name)}"${(editing.categories || []).includes(c.name) ? " checked" : ""}> ${esc(c.name)}</label>`).join("") +
        `<label>Add new category <input id="postNewCategory" type="text" placeholder="Type and press Enter"></label>` +
        `<input type="hidden" name="categories" value="${esc((editing.categories || []).join(", "))}">` +
        `</div></section>` +
        `<section class="metabox" data-metabox="tags"><h3>Tags</h3><div class="metabox-body">` +
        `<label>Tags (comma separated) <input name="tags" value="${esc((editing.tags || []).join(", "))}" placeholder="welcome, news"></label></div></section>` +
        `<section class="metabox" data-metabox="featured"><h3>Featured Image</h3><div class="metabox-body">` +
        `<label>Image <select name="cover"><option value="">No featured image (placeholder)</option>` +
        mediaPaths.map((path) => `<option value="${esc(path)}"${editing.cover === path ? " selected" : ""}>${esc(path)}</option>`).join("") +
        (editing.cover && !mediaPaths.includes(editing.cover) ? `<option value="${esc(editing.cover)}" selected>${esc(editing.cover)}</option>` : "") +
        `</select></label>` +
        `<label>Description (alt text) <input name="coverAlt" value="${esc(editing.coverAlt || "")}" placeholder="Describe the image"></label></div></section>` +
        `<section class="metabox" data-metabox="author"><h3>Author</h3><div class="metabox-body">` +
        `<label>Author <input name="author" value="${esc(editing.author || "")}"></label></div></section>` +
        `</div></div></form>` +
        (ui.editing !== "__new__"
          ? `<h3>Revisions</h3>` + (revisions.length === 0
              ? `<p class="prop-empty">No revisions yet — one is recorded every time you save this post.</p>`
              : `<ul>${revisions.map((r) =>
                  `<li>${esc(new Date(r.savedAt).toLocaleString())} · ${esc(r.savedBy || "you")} · “${esc(r.post.title)}” ` +
                  `<button class="btn btn-small" type="button" data-revision-restore="${esc(r.id)}">Restore</button></li>`).join("")}</ul>`)
          : "")
      : "");

  const rerender = () => renderPosts();
  panel.querySelectorAll("[data-post-status]").forEach((btn) =>
    btn.addEventListener("click", () => { ui.status = btn.dataset.postStatus; ui.selected.clear(); rerender(); }));
  $("#postSearch")?.addEventListener("input", (e) => {
    ui.query = e.target.value;
    const pos = e.target.selectionStart;
    rerender();
    const input = $("#postSearch"); input.focus(); input.setSelectionRange(pos, pos);
  });
  $("#postCategory")?.addEventListener("change", (e) => { ui.category = e.target.value; rerender(); });
  $("#postNew")?.addEventListener("click", () => { ui.editing = "__new__"; ui.quick = null; rerender(); panel.closest(".bottom")?.scrollTo(0, 0); });
  panel.querySelectorAll("[data-post-check]").forEach((box) =>
    box.addEventListener("change", () => { box.checked ? ui.selected.add(box.dataset.postCheck) : ui.selected.delete(box.dataset.postCheck); }));
  $("#postCheckAll")?.addEventListener("change", (e) => {
    ui.selected = e.target.checked ? new Set(shown.map((p) => p.slug)) : new Set();
    rerender();
  });

  const bulk = (action, slugs) => {
    if (slugs.length === 0) { toast("Tick at least one post first."); return; }
    const noun = slugs.length === 1 ? "post" : "posts";
    const risk = {
      publish: [`${slugs.length} ${noun} will go live straight away (any future schedule is cleared).`, "Visitors and search engines can see them once you publish the site."],
      draft: [`${slugs.length} ${noun} will become private drafts.`, "Once you publish the site, visitors following old links will get a not-found page."],
      trash: [`${slugs.length} ${noun} will move to Trash and stop showing on the site.`, "You can restore them from Trash until you delete them for good."],
      restore: [`${slugs.length} ${noun} will move back to Drafts. They stay private until you publish them.`],
      delete: [`${slugs.length} ${noun} will be deleted for good. This cannot be undone.`, "Visitors following old links will get a not-found page."],
    }[action];
    if (!riskConfirm(`Risk warning: ${action} ${slugs.length} ${noun}?`, risk)) return;
    const now = new Date().toISOString();
    if (action === "delete") {
      store.posts = posts.filter((p) => !slugs.includes(p.slug));
    } else {
      store.posts = posts.map((p) => {
        if (!slugs.includes(p.slug)) return p;
        if (action === "publish") return { ...p, status: "published", publishAt: null, updatedAt: now };
        if (action === "trash") return { ...p, status: "trash", updatedAt: now };
        return { ...p, status: "draft", updatedAt: now }; // draft + restore
      });
    }
    store.sample = false;
    ui.selected.clear(); ui.editing = null; ui.quick = null;
    hostedPostsSave(store); rerender();
    toast(`Done — ${slugs.length} ${noun} updated.`);
  };
  $("#postBulkApply")?.addEventListener("click", () => {
    const action = $("#postBulkAction").value;
    if (!action) { toast("Choose a bulk action first."); return; }
    bulk(action, [...ui.selected]);
  });
  panel.querySelectorAll("[data-post-trash]").forEach((btn) =>
    btn.addEventListener("click", () => bulk("trash", [btn.dataset.postTrash])));
  panel.querySelectorAll("[data-post-restore]").forEach((btn) =>
    btn.addEventListener("click", () => bulk("restore", [btn.dataset.postRestore])));
  panel.querySelectorAll("[data-post-delete]").forEach((btn) =>
    btn.addEventListener("click", () => bulk("delete", [btn.dataset.postDelete])));
  panel.querySelectorAll("[data-post-edit]").forEach((btn) =>
    btn.addEventListener("click", () => { ui.editing = btn.dataset.postEdit; ui.quick = null; rerender(); panel.closest(".bottom")?.scrollTo(0, 0); }));
  panel.querySelectorAll("[data-post-quick]").forEach((btn) =>
    btn.addEventListener("click", () => { ui.quick = ui.quick === btn.dataset.postQuick ? null : btn.dataset.postQuick; rerender(); }));
  panel.querySelector("[data-quick-cancel]")?.addEventListener("click", () => { ui.quick = null; rerender(); });
  panel.querySelectorAll("[data-quick-form]").forEach((form) =>
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const slug = form.dataset.quickForm;
      const data = new FormData(form);
      const input = {
        title: String(data.get("title") || ""), slug: String(data.get("slug") || "").trim().toLowerCase(),
        status: String(data.get("status") || "draft"),
        categories: splitTerms(data.get("categories")), tags: splitTerms(data.get("tags")),
        excerpt: "", cover: "", coverAlt: "", publishAt: null,
      };
      const problems = validateHostedPost(input, posts, slug);
      if (problems.length) { form.querySelector("[data-quick-error]").textContent = problems.join(" "); return; }
      store.posts = posts.map((p) => p.slug === slug
        ? { ...p, title: input.title.trim(), slug: input.slug, status: input.status, categories: input.categories, tags: input.tags, updatedAt: new Date().toISOString() }
        : p);
      store.sample = false; ui.quick = null;
      hostedPostsSave(store); rerender(); toast("Quick edit saved.");
    }));

  const editorForm = $("#postEditorForm");
  if (editorForm) {
    editorForm.slug.addEventListener("input", () => {
      $("#postPermalink").textContent = hostedPostPermalink({ slug: editorForm.slug.value.trim() });
    });
    $("#postEditorCancel").addEventListener("click", () => { ui.editing = null; rerender(); });
    /* Classic editor wiring: Visual (contenteditable) <-> Text
       (plain text with **bold** / ## heading marks), toolbar,
       categories, preview, Save Draft / Publish / Trash. */
    const bodyEl = $("#postBody");
    const visualEl = $("#postVisual");
    let postMode = "visual";
    const textToVisual = (text) => {
      const inline = (line) => esc(line)
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/\*([^*]+)\*/g, "<em>$1</em>")
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
      const html = String(text || "").split(/\n{2,}/).map((block) => {
        const lines = block.split("\n").filter((l) => l.trim() !== "");
        if (lines.length === 0) return "";
        if (lines.every((l) => l.trim().startsWith("- ")))
          return "<ul>" + lines.map((l) => `<li>${inline(l.trim().slice(2))}</li>`).join("") + "</ul>";
        return lines.map((l) => {
          const t = l.trim();
          if (t.startsWith("## ")) return `<h2>${inline(t.slice(3))}</h2>`;
          if (t.startsWith("> ")) return `<blockquote>${inline(t.slice(2))}</blockquote>`;
          if (t === "<!--more-->") return "<p>— Read more —</p>";
          return `<p>${inline(t)}</p>`;
        }).join("");
      }).join("");
      visualEl.innerHTML = html || "<p></p>";
    };
    const visualToText = () => {
      const clone = visualEl.cloneNode(true);
      clone.querySelectorAll("strong,b").forEach((el) => el.replaceWith(`**${el.textContent}**`));
      clone.querySelectorAll("em,i").forEach((el) => el.replaceWith(`*${el.textContent}*`));
      clone.querySelectorAll("a").forEach((el) => el.replaceWith(`[${el.textContent}](${el.getAttribute("href") || ""})`));
      clone.querySelectorAll("h2").forEach((el) => el.replaceWith(`\n\n## ${el.textContent}\n\n`));
      clone.querySelectorAll("blockquote").forEach((el) => el.replaceWith(`\n\n> ${el.textContent}\n\n`));
      clone.querySelectorAll("li").forEach((el) => el.replaceWith(`- ${el.textContent}\n`));
      clone.querySelectorAll("p,div").forEach((el) => el.append("\n\n"));
      return clone.textContent.replace(/\n{3,}/g, "\n\n").trim();
    };
    const syncBody = () => { if (postMode === "visual") bodyEl.value = visualToText(); };
    const updatePostCount = () => {
      const text = postMode === "visual" ? visualEl.innerText : bodyEl.value;
      const words = text.trim().split(/\s+/).filter(Boolean).length;
      panel.querySelector("[data-post-wordcount]").textContent =
        `Word count: ${words} · ${postMode === "visual" ? "Visual editor" : "Text editor — **bold**, ## heading, - list"}`;
    };
    textToVisual(bodyEl.value);
    updatePostCount();
    visualEl.addEventListener("input", updatePostCount);
    bodyEl.addEventListener("input", updatePostCount);
    panel.querySelectorAll("[data-post-mode]").forEach((btn) =>
      btn.addEventListener("click", () => {
        if (btn.dataset.postMode === postMode) return;
        if (postMode === "visual") syncBody(); else textToVisual(bodyEl.value);
        postMode = btn.dataset.postMode;
        panel.querySelectorAll("[data-post-mode]").forEach((b) =>
          b.setAttribute("aria-selected", String(b === btn)));
        visualEl.hidden = postMode !== "visual";
        bodyEl.hidden = postMode !== "text";
        updatePostCount();
        (postMode === "visual" ? visualEl : bodyEl).focus();
      }));
    panel.querySelectorAll("[data-post-format]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const kind = btn.dataset.postFormat;
        if (postMode === "visual") {
          visualEl.focus();
          if (kind === "bold") document.execCommand("bold");
          else if (kind === "italic") document.execCommand("italic");
          else if (kind === "underline") document.execCommand("underline");
          else if (kind === "h2") document.execCommand("formatBlock", false, "h2");
          else if (kind === "quote") document.execCommand("formatBlock", false, "blockquote");
          else if (kind === "list") document.execCommand("insertUnorderedList");
          else if (kind === "link") { const url = prompt("Link address (URL):", "https://"); if (url) document.execCommand("createLink", false, url); }
          else if (kind === "more") document.execCommand("insertHTML", false, "<p>— Read more —</p><p></p>");
        } else {
          const marks = { bold: ["**", "**"], italic: ["*", "*"], underline: ["", ""], h2: ["\n## ", "\n"], quote: ["\n> ", "\n"], list: ["\n- ", "\n"], link: ["[", "](https://)"], more: ["\n\n<!--more-->\n\n", ""] };
          const [before, after] = marks[kind] || ["", ""];
          const start = bodyEl.selectionStart ?? bodyEl.value.length;
          const end = bodyEl.selectionEnd ?? start;
          const selected = bodyEl.value.slice(start, end) || "text";
          bodyEl.value = bodyEl.value.slice(0, start) + before + selected + after + bodyEl.value.slice(end);
          bodyEl.focus();
        }
        updatePostCount();
      }));
    panel.querySelector("[data-post-add-media]").addEventListener("click", () => {
      const first = mediaPaths[0] || "images/your-photo.jpg";
      if (postMode === "visual") {
        visualEl.focus();
        document.execCommand("insertHTML", false, `<p>[Photo: ${esc(first)}]</p><p></p>`);
      } else {
        bodyEl.value += `\n\n[Photo: ${first}]\n`;
      }
      toast(mediaPaths.length ? "Photo inserted into the post" : "Photo placeholder inserted — upload photos in Edit media, then replace the path");
      updatePostCount();
    });
    const syncCategories = () => {
      const picked = [...panel.querySelectorAll("[data-post-category]:checked")].map((b) => b.dataset.postCategory);
      const extra = splitTerms(editorForm.categories.value).filter((c) => !categories.some((x) => x.name === c));
      editorForm.categories.value = [...picked, ...extra].join(", ");
    };
    panel.querySelectorAll("[data-post-category]").forEach((box) => box.addEventListener("change", syncCategories));
    $("#postNewCategory").addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      const name = event.target.value.trim();
      if (!name) return;
      const current = splitTerms(editorForm.categories.value);
      if (!current.includes(name)) editorForm.categories.value = [...current, name].join(", ");
      event.target.value = "";
      toast(`Category "${name}" will be added when you save`);
    });
    panel.querySelectorAll("[data-screenopt]").forEach((box) =>
      box.addEventListener("change", () => {
        const target = panel.querySelector(`[data-metabox="${box.dataset.screenopt}"]`);
        if (target) target.hidden = !box.checked;
      }));
    $("#postPreviewBtn").addEventListener("click", () => {
      syncBody();
      const preview = $("#postPreview");
      preview.hidden = !preview.hidden;
      if (!preview.hidden) {
        preview.innerHTML = `<h4>Preview — ${esc(editorForm.title.value || "Untitled")}</h4>` +
          bodyEl.value.split(/\n{2,}/).filter((b) => b.trim()).map((b) => `<p>${esc(b.trim())}</p>`).join("");
        preview.scrollIntoView({ block: "nearest" });
      }
    });
    panel.querySelectorAll("[data-post-save]").forEach((btn) =>
      btn.addEventListener("click", () => {
        editorForm.status.value = btn.dataset.postSave;
        if (btn.type !== "submit") editorForm.requestSubmit();
      }));
    editorForm.addEventListener("submit", () => syncBody(), true);
    editorForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const data = new FormData(editorForm);
      const originalSlug = ui.editing === "__new__" ? "" : ui.editing;
      const title = String(data.get("title") || "");
      let slug = String(data.get("slug") || "").trim().toLowerCase();
      if (!slug) slug = title.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "post";
      const publishRaw = String(data.get("publishAt") || "");
      const input = {
        title, slug, body: String(data.get("body") || ""), excerpt: String(data.get("excerpt") || ""),
        cover: String(data.get("cover") || ""), coverAlt: String(data.get("coverAlt") || ""),
        categories: splitTerms(data.get("categories")), tags: splitTerms(data.get("tags")),
        author: String(data.get("author") || ""), status: String(data.get("status") || "draft"),
        publishAt: publishRaw ? new Date(publishRaw).toISOString() : null,
        seoTitle: String(data.get("seoTitle") || ""), seoDescription: String(data.get("seoDescription") || ""),
        featured: data.get("featured") === "on",
        visibility: String(data.get("visibility") || "public"),
        customName: String(data.get("customName") || ""), customValue: String(data.get("customValue") || ""),
        discussion: data.get("discussion") === "on",
      };
      const problems = validateHostedPost(input, posts, originalSlug);
      if (problems.length) { $("#postEditorError").textContent = problems.join(" "); return; }
      const saved = { ...input, title: title.trim(), updatedAt: new Date().toISOString() };
      store.posts = originalSlug
        ? posts.map((p) => (p.slug === originalSlug ? saved : p))
        : [...posts, saved];
      store.revisions = [...(store.revisions || []),
        { id: `r-${Date.now().toString(36)}`, slug: saved.slug, savedAt: saved.updatedAt, savedBy: "you (this browser)", post: saved }]
        .filter((r, i, all) => all.filter((x) => x.slug === r.slug).slice(-25).includes(r));
      store.sample = false; ui.editing = saved.slug;
      hostedPostsSave(store); rerender(); toast("Post saved — revision recorded.");
    });
    panel.querySelectorAll("[data-revision-restore]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const revision = (store.revisions || []).find((r) => r.id === btn.dataset.revisionRestore);
        if (!revision) return;
        if (!riskConfirm("Restore this revision?", [
          `“${revision.post.title}” as saved ${new Date(revision.savedAt).toLocaleString()} will replace the current post.`,
          "The restore itself is recorded as a new revision, so nothing is lost.",
        ])) return;
        const restored = { ...revision.post, slug: ui.editing, updatedAt: new Date().toISOString() };
        store.posts = posts.map((p) => (p.slug === ui.editing ? restored : p));
        store.revisions = [...(store.revisions || []),
          { id: `r-${Date.now().toString(36)}`, slug: restored.slug, savedAt: restored.updatedAt, savedBy: "you (this browser)", post: restored }];
        hostedPostsSave(store); rerender(); toast("Revision restored.");
      }));
  }
}


/** Show one screen panel and render it. Panels without a top tab
 *  button (Appearance hub cards, Site settings, site-tools screens)
 *  are first-class: every .tab-panel is hidden except the target,
 *  so no screen can stay visible underneath another. Returns false
 *  (changing nothing) when the screen does not exist. */

/* Design ideas picker (Zain 2026-12-16): trained 10 styles,
 * 10 palettes, 12 page focuses, business archetypes. Choosing
 * regenerates real .kelik source, compiles every page, shows
 * desktop + 390 preview of the compiled HTML with proof /
 * budget / contrast results, and Undo restores the old site.
 * Same words/screen in localhost and hosted Studio. */
let designIdeasUndo = null;
let designIdeasResult = "";
function renderDesignIdeas() {
  const panel = $("#tab-design-ideas");
  if (!panel) return;
  const styleOpts = DESIGN_STYLES.map((st) =>
    `<option value="${esc(st.label)}">${esc(st.label)}</option>`).join("");
  const paletteOpts = Object.keys(DESIGN_PALETTES).map((name) =>
    `<option value="${esc(name)}">${esc(name)}</option>`).join("");
  const focusOpts = Object.keys(DESIGN_PAGE_FOCUS).map((name) =>
    `<option value="${esc(name)}">${esc(name)}</option>`).join("");
  const typeOpts = Object.values(PACKS).map((pack) =>
    `<option value="${esc(pack.id)}">${esc(pack.label)}</option>`).join("");
  panel.innerHTML = `
    <h2>Design ideas</h2>
    <p class="screen-sub">Pick a trained style, palette and page focus. Kelik regenerates real Kelik source, compiles it, and shows the result with proof, budget and contrast checks. Nothing is faked — the preview is the compiled page.</p>
    <div class="create-grid">
      <div class="studio-card">
        <label>Business name <input id="diName" type="text" value="${esc(state.projectName || "My Website")}"></label>
        <label>Business type <select id="diType">${typeOpts}</select></label>
        <label>Style (10 trained) <select id="diStyle">${styleOpts}</select></label>
        <label>Palette (10 trained) <select id="diPalette">${paletteOpts}</select></label>
        <label>Page focus <select id="diFocus">${focusOpts}</select></label>
        <div class="shop-actions">
          <button class="btn btn-primary" type="button" id="diApply">Apply design idea</button>
          <button class="btn" type="button" id="diUndo" ${designIdeasUndo ? "" : "disabled"}>Undo — back to previous site</button>
        </div>
        <div id="diResult">${designIdeasResult}</div>
      </div>
      <div class="studio-card">
        <h3>Desktop preview</h3>
        <iframe id="diPreviewDesktop" title="Design idea desktop preview" style="width:100%;height:420px;border:1px solid #ccc;border-radius:8px"></iframe>
        <h3>Phone preview (390px)</h3>
        <iframe id="diPreviewPhone" title="Design idea phone preview" style="width:390px;max-width:100%;height:520px;border:1px solid #ccc;border-radius:8px"></iframe>
      </div>
    </div>`;
  const showCompiled = () => {
    const build = buildProject(state.files ?? {});
    const home = build.pages[0];
    const html = home?.result.html ?? "";
    const d = $("#diPreviewDesktop"); if (d) d.srcdoc = html;
    const ph = $("#diPreviewPhone"); if (ph) ph.srcdoc = html;
    return build;
  };
  showCompiled();
  $("#diApply").addEventListener("click", () => {
    const brief = {
      name: $("#diName").value.trim() || "My Website",
      type: $("#diType").value,
      design: {
        style: `${$("#diStyle").value} style`,
        palette: `${$("#diPalette").value} palette`,
        pageFocus: $("#diFocus").value,
      },
      request: `${$("#diFocus").value}, ${$("#diStyle").value} style, ${$("#diPalette").value} palette`,
    };
    const result = generateSite(brief);
    if (!result.ok) {
      designIdeasResult = `<p>Could not generate: ${result.diagnostics.filter((x) => x.severity === "error").map((x) => esc(x.message)).join("; ")}</p>`;
      renderDesignIdeas();
      return;
    }
    designIdeasUndo = JSON.parse(JSON.stringify(state));
    state = {
      ...state,
      projectName: brief.name,
      pages: result.pages.map((page) => ({
        name: page.label, file: page.file, path: page.path,
        source: result.files[page.file] ?? "",
      })),
      files: { ...result.files },
      current: 0, selected: 0,
    };
    generatedTodos = result.todos;
    save(); refresh();
    const build = buildProject(state.files);
    let proof = 0, budget = 0, contrast = 0;
    for (const page of build.pages) {
      const r = page.result;
      if (r.proof) proof += 1;
      if (!r.proof?.budget || r.proof.budget[1]) budget += 1;
      if (r.proof && r.proof.a11y.contrast.every((c) => c[4] !== false)) contrast += 1;
    }
    const kelikFiles = Object.keys(state.files).filter((f) => f.endsWith(".kelik")).length;
    designIdeasResult = `<p><strong>Applied:</strong> ${esc($("#diStyle").value)} · ${esc($("#diPalette").value)} · ${esc($("#diFocus").value)}</p>`
      + `<p>Real Kelik source: ${kelikFiles} .kelik files, ${build.pages.length} pages compiled ${build.ok ? "clean" : "with errors"}.</p>`
      + `<p>Checks — proof ${proof}/${build.pages.length} · budget ${budget}/${build.pages.length} · contrast ${contrast}/${build.pages.length}.</p>`
      + `<p>Sections: ${esc((result.design?.layout?.sectionOrder ?? []).join(" → "))}</p>`;
    renderDesignIdeas();
    toast("Design idea applied — Undo brings the previous site back");
  });
  $("#diUndo").addEventListener("click", () => {
    if (!designIdeasUndo) return;
    state = designIdeasUndo;
    designIdeasUndo = null;
    designIdeasResult = "<p>Undone — previous site restored.</p>";
    save(); refresh(); renderDesignIdeas();
    toast("Previous site restored");
  });
}

function switchTab(name) {
  /* Legacy deep links/palette entries: the old combined
   * "manage" screen is now Comments; Users, Admin, Publish
   * and Edit have their own screens and ids. */
  if (name === "manage") name = "comments";
  const target = $(`#tab-${name}`);
  if (!target) return false;
  document.querySelectorAll(".tab-btn[data-tab]").forEach((btn) => {
    btn.setAttribute("aria-selected", btn.dataset.tab === name ? "true" : "false");
  });
  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.hidden = panel !== target;
  });
  if (name === "qa") renderQa();
  if (name === "design-ideas") renderDesignIdeas();
  if (name === "publish") renderPublish();
  if (name === "deploy") renderDeploy();
  if (name === "edit") renderEdit();
  if (name === "extensions") renderExtensions();
  if (name === "data") renderData();
  if (name === "pages") renderPages();
  if (name === "posts") renderPosts();
  if (name === "appearance") renderAppearance();
  if (name === "themes") renderThemes();
  if (name === "database") renderDatabase();
  if (name === "shop") renderShop();
  if (name === "inbox") renderInbox();
  if (name === "comments") renderComments();
  if (name === "users") renderUsers();
  if (name === "admin") renderAdmin();
  if (name === "headfooter") renderHeadFooter();
  if (name === "seo") parityScreens.renderSeo();
  if (name === "dashboard") {
    remainingScreens.renderDashboard();
  }
  if (name === "content-types") remainingScreens.renderContentTypes();
  if (name === "media-edit") remainingScreens.renderMediaEdit();
  if (name === "theme-library") remainingScreens.renderThemeLibrary();
  if (name === "site-editor") remainingScreens.renderSiteEditor();
  if (name === "booking") { parityScreens.renderBooking(); remainingScreens.renderBookingReminders(); }
  if (name === "forms") parityScreens.renderForms();
  if (name === "api") parityScreens.renderApi();
  if (name === "health") parityScreens.renderHealth();
  if (name === "settings") renderSettings();
  if (name === "source") renderSource();
  if (name === "diagnostics") renderDiagnostics();
  // Site-tools screens (library/design/sitemenus/widgets/
  // sitesettings/links) register their renderers here.
  window.__kelikSiteToolsScreens?.[name]?.();
  return true;
}

/* ------------------------------------------------------------------ */
/* Panel views (tablet & phone switcher)                               */
/* ------------------------------------------------------------------ */

const narrowQuery = window.matchMedia("(max-width: 1024px)");
const phoneQuery = window.matchMedia("(max-width: 768px)");

function setView(name) {
  document.body.dataset.view = name;
  document.querySelectorAll(".view-btn[data-view]").forEach((btn) => {
    btn.setAttribute("aria-pressed", btn.dataset.view === name ? "true" : "false");
  });
  if (name === "source") {
    const bottom = document.querySelector(".bottom");
    bottom.classList.remove("collapsed");
    $("#bottomToggle").textContent = "Hide";
    switchTab("source");
  }
  if (narrowQuery.matches) window.scrollTo(0, 0);
}

/** On narrow screens the details tabs live behind the Source view;
 *  jump there so QA / Deploy / Diagnostics results are visible. */
function showDetails(tab) {
  if (narrowQuery.matches) setView("source");
  switchTab(tab);
}

function download(filename, content, type = "text/plain") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ------------------------------------------------------------------ */
/* Wiring                                                              */
/* ------------------------------------------------------------------ */

function init() {
  builder.attachKeyboard();
  renderPalette();
  els.briefType.innerHTML = Object.values(PACKS)
    .map((pack) => `<option value="${esc(pack.id)}">${esc(pack.label)}</option>`)
    .join("");

  els.projectName.addEventListener("input", () => {
    state.projectName = els.projectName.value;
    save();
  });

  els.pageSelect.addEventListener("change", () => {
    state.current = Number(els.pageSelect.value);
    state.selected = 0;
    repairSummary = null;
    refresh();
  });

  $("#pageAdd").addEventListener("click", () => {
    const name = `New page ${state.pages.length}`;
    const identity = uniquePageIdentity(name);
    state.pages.push({ name, ...identity, source: blankPageSource(name) });
    state.current = state.pages.length - 1;
    state.selected = 0;
    refresh();
    toast(`Page "${name}" added — rename it any time`);
  });

  $("#pageRenameBtn").addEventListener("click", () => {
    els.pageRename.value = currentPage().name;
    els.pageRename.hidden = false;
    els.pageRenameSave.hidden = false;
    els.pageSelect.hidden = true;
    els.pageRename.focus();
    els.pageRename.select();
  });
  const finishRename = () => {
    const name = els.pageRename.value.trim();
    if (name !== "") currentPage().name = name;
    els.pageRename.hidden = true;
    els.pageRenameSave.hidden = true;
    els.pageSelect.hidden = false;
    refresh();
  };
  els.pageRenameSave.addEventListener("click", finishRename);
  els.pageRename.addEventListener("keydown", (event) => {
    if (event.key === "Enter") finishRename();
    if (event.key === "Escape") {
      els.pageRename.hidden = true;
      els.pageRenameSave.hidden = true;
      els.pageSelect.hidden = false;
    }
  });

  $("#pageDelete").addEventListener("click", () => {
    if (state.pages.length === 1) {
      toast("A project needs at least one page");
      return;
    }
    if (!confirm(`Delete the page "${currentPage().name}"? This cannot be undone.`)) return;
    state.pages.splice(state.current, 1);
    state.current = Math.max(0, state.current - 1);
    state.selected = 0;
    refresh();
    toast("Page deleted");
  });

  document.querySelectorAll(".seg-btn[data-bp]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.breakpoint = btn.dataset.bp;
      canvasZoom = "fit"; // whole page width visible on every device switch
      save();
      renderTopbar();
    });
  });

  els.roleSelect.addEventListener("change", () => {
    state.role = els.roleSelect.value;
    save();
    renderTopbar();
    toast(`Previewing as ${state.role} — preview only; the server still enforces access`);
  });

  // Create / brief landing: nothing is required. Three ways in —
  // answer questions (the form below), start blank, or build my
  // theme — and a created site opens immediately (preview, or
  // Themes), never diverted to a database/setup screen.
  function applyGeneratedSite(brief, target) {
    const result = generateSite(brief);
    if (!result.ok) {
      els.briefErrors.innerHTML = result.diagnostics
        .filter((d) => d.severity === "error")
        .map((d) => `<span>${esc(d.code)} ${esc(d.message)} (${esc(d.path)})</span>`)
        .join("");
      return false;
    }
    const name = brief.name?.trim() || "My Website";
    state = {
      ...state,
      projectName: name,
      pages: result.pages.map((page) => ({
        name: page.label,
        file: page.file,
        path: page.path,
        source: result.files[page.file] ?? "",
      })),
      files: { ...result.files },
      current: 0,
      selected: 0,
    };
    generatedTodos = result.todos;
    repairSummary = null;
    els.briefModal.hidden = true;
    refresh();
    setView("preview");
    if (target === "themes") {
      switchTab("themes");
      toast(`Website created — \u201c${name}\u201d is open in Themes. Make it your own theme.`);
    } else {
      switchTab("dashboard");
      toast(`Website created — \u201c${name}\u201d is open and ready to edit (${result.pages.length} page(s), ${result.todos.length} TODO(s) to fill in).`);
    }
    return true;
  }
  function startBlankSite(target) {
    applyGeneratedSite(
      { name: "My Website", type: "generic-business", pages: ["home"] },
      target,
    );
  }
  function ensureBriefCreateOptions() {
    if (document.querySelector("#briefCreateOptions")) return;
    const hint = els.briefModal.querySelector(".hint");
    if (hint) {
      hint.textContent =
        "Nothing is required. Answer a few questions, start blank, or build your own theme — every answer is optional, blank answers get sensible defaults, and you can change everything afterwards. Prices are used exactly as you write them; the engine never invents facts.";
    }
    const wrap = document.createElement("div");
    wrap.id = "briefCreateOptions";
    wrap.style.display = "flex";
    wrap.style.flexWrap = "wrap";
    wrap.style.gap = "8px";
    wrap.style.margin = "0 0 14px";
    const options = [
      ["Answer questions", () => els.briefForm.elements.name.focus()],
      ["Start blank", () => startBlankSite("edit")],
      ["Build my theme", () => startBlankSite("themes")],
    ];
    for (const [label, onclick] of options) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn";
      btn.textContent = label;
      btn.addEventListener("click", onclick);
      wrap.appendChild(btn);
    }
    els.briefForm.before(wrap);
  }

  $("#briefBtn").addEventListener("click", () => {
    els.briefErrors.innerHTML = "";
    ensureBriefCreateOptions();
    els.briefModal.hidden = false;
    els.briefForm.elements.name.focus();
  });
  $("#briefCancel").addEventListener("click", () => {
    els.briefModal.hidden = true;
  });
  els.briefModal.addEventListener("click", (event) => {
    if (event.target === els.briefModal) els.briefModal.hidden = true;
  });

  els.briefForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(els.briefForm);
    const services = String(data.get("services") ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "")
      .map((line) => {
        const [name, price] = line.split("|").map((part) => part.trim());
        return price ? { name, price } : { name };
      })
      .filter((service) => service.name);
    const areas = String(data.get("areas") ?? "")
      .split(",")
      .map((area) => area.trim())
      .filter((area) => area !== "");
    const brief = {
      // Blank name/type default instead of blocking creation.
      name: String(data.get("name") ?? "").trim() || "My Website",
      type: String(data.get("type") ?? "").trim() || "generic-business",
      tagline: String(data.get("tagline") ?? "").trim() || undefined,
      location: {
        city: String(data.get("city") ?? "").trim() || undefined,
        areas: areas.length ? areas : undefined,
      },
      contact: {
        phone: String(data.get("phone") ?? "").trim() || undefined,
        whatsapp: String(data.get("whatsapp") ?? "").trim() || undefined,
        email: String(data.get("email") ?? "").trim() || undefined,
      },
      services,
      tone: String(data.get("tone") ?? "friendly"),
    };
    applyGeneratedSite(brief, "edit");
  });

  $("#repairBtn").addEventListener("click", () => {
    const { files, report } = repairProjectFiles(buildFiles());
    for (const page of state.pages) {
      if (files[page.file] !== undefined) page.source = files[page.file];
    }
    state.files = { ...files };
    repairSummary =
      report.fixesApplied === 0
        ? "no machine-applicable fixes were needed"
        : `applied ${report.fixesApplied} fix(es) across ${report.changedFiles.length} file(s); ${report.remaining.length} diagnostic(s) remain`;
    refresh();
    showDetails("diagnostics");
    toast(`Repair: ${repairSummary}`);
  });

  $("#downloadKelik").addEventListener("click", () => {
    download(currentPage().file, currentPage().source);
    toast(`Downloaded ${currentPage().file}`);
  });

  $("#downloadHtml").addEventListener("click", () => {
    compileCurrent();
    if (lastHtml === null) {
      showDetails("diagnostics");
      toast("This page does not compile yet — fix the errors first");
      return;
    }
    download(currentPage().path, lastHtml, "text/html");
    toast(`Downloaded ${currentPage().name} (${cleanDisplayPath(currentPage().path)})`);
  });

  $("#exportBtn").addEventListener("click", () => {
    try {
      download(`${slugify(state.projectName)}-site-export.zip`,
        siteBundleToZip(collectSiteBundle()), "application/zip");
      toast("Whole site exported (.zip) — content and settings only, never logins or credentials");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err));
    }
  });

  $("#importBtn").addEventListener("click", () => $("#importFile").click());
  /* Export / Import screen: editor button wording, same actions. */
  $("#transferExport")?.addEventListener("click", () => $("#exportBtn").click());
  $("#transferExportJson")?.addEventListener("click", () => {
    try {
      download(`${slugify(state.projectName)}-site-export.json`,
        JSON.stringify(collectSiteBundle(), null, 2), "application/json");
      toast("Whole site exported (.json) — content and settings only, never logins or credentials");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err));
    }
  });
  $("#transferImport")?.addEventListener("click", () => {
    const status = $("#transferStatus");
    if (status) status.textContent = "Choose a Kelik export file — the import plan and risk check appear before anything changes.";
    $("#importFile").click();
  });
  $("#importFile").addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const isZip = bytes.length > 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
      if (isZip) {
        importSiteBundle(siteBundleFromZip(bytes));
        return;
      }
      const text = new TextDecoder().decode(bytes);
      let parsed = null;
      try { parsed = JSON.parse(text); } catch { /* deserializeProject reports it below */ }
      if (parsed && parsed.format === "kelik-site") {
        importSiteBundle(parsed);
        return;
      }
      // Older pages-only project export — still opens.
      const project = deserializeProject(text);
      state = {
        ...state,
        projectName: project.name,
        pages: project.pages.map((p) => ({ name: p.name, ...uniquePageIdentity(p.name), source: p.source })),
        files: {},
        current: 0,
        selected: 0,
      };
      generatedTodos = [];
      repairSummary = null;
      refresh();
      toast(`Imported "${project.name}" (${project.pages.length} pages)`);
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err));
    }
  });

  document.querySelectorAll(".view-btn[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => setView(btn.dataset.view));
  });

  document.querySelectorAll(".tab-btn[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });
  $("#bottomToggle").addEventListener("click", () => {
    const bottom = document.querySelector(".bottom");
    bottom.classList.toggle("collapsed");
    $("#bottomToggle").textContent = bottom.classList.contains("collapsed") ? "Show" : "Hide";
  });

  els.sourceEditor.addEventListener(
    "input",
    debounce(() => {
      currentPage().source = els.sourceEditor.value;
      builder.record(els.sourceEditor.value, "source-editor");
      refresh();
    }, 500),
  );

  refresh();
  switchTab("diagnostics");
  fetchLatestVersion().then((v) => { latestVersion = v; renderUpdateBanner(); }).catch(() => {});
}

window.__kelikBridge = { getState: () => state, save, refresh, toast, currentPage, openTab: openStudioTab };
init();
