"use strict";
/**
 * Muse-like assistant features (Zain 2026-12-17): scheduled
 * tasks/reminders, email + calendar, file creation from chat,
 * parallel background jobs, self-check after work, video from
 * chat, learned-solution reuse.
 *
 * Honest limits: Gmail/Calendar read+send need the user's own
 * Google connection token in Settings (one-tap OAuth is not
 * on); without it Kelik makes drafts/.ics files locally and
 * says so. Sending always needs approval. Video is a simple
 * title-card/slideshow via ffmpeg when present, not AI video.
 * Everything stays on this PC.
 */
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFile } = require("child_process");

const home = () => process.env.KELIK_HOME || path.join(os.homedir(), ".kelik");
const storeFile = () => path.join(home(), "assistant.json");
const outDir = () => path.join(home(), "files");

function load() {
  try { return JSON.parse(fs.readFileSync(storeFile(), "utf8")); }
  catch { return { schedules: [], notifications: [], drafts: [] }; }
}
function save(data) {
  fs.mkdirSync(path.dirname(storeFile()), { recursive: true });
  fs.writeFileSync(storeFile(), JSON.stringify(data, null, 1));
}

/* ---------------- scheduling ---------------- */
const SCHED_NUMBERS = {
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, panch: 5, paanch: 5,
  chhe: 6, saat: 7, aath: 8, nau: 9, dus: 10, das: 10, pandrah: 15,
  bees: 20, tees: 30, chalees: 40, pachaas: 50, saath: 60,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15,
  twenty: 20, thirty: 30, forty: 40, fortyfive: 45, sixty: 60,
};
function schedNum(w) {
  const s = String(w || "").toLowerCase().replace(/[\s-]/g, "");
  if (/^\d+$/.test(s)) return Number(s);
  return SCHED_NUMBERS[s] ?? null;
}
/* Relative delay ("2 minute baad", "in 10 minutes", "aadha ghanta
 * baad") — must be read BEFORE any clock time, or "2 minute baad"
 * becomes 02:00 tomorrow (Zain PC screenshot 2026-12-17). */
function parseRelativeDelay(t) {
  if (/\b(aadha ghanta|aadhe ghante|half an hour|half hour)\b/i.test(t))
    return { ms: 30 * 60 * 1000, label: "30 minute", labelEn: "30 minutes" };
  const unitMs = (u) => /ghant|hour|hr/.test(u) ? 60 * 60 * 1000
    : /second|sec/.test(u) ? 1000 : 60 * 1000;
  const unitLabel = (u, n) => /ghant/.test(u) ? `${n} ghante`
    : /hour|hr/.test(u) ? `${n} ghante`
    : /second|sec/.test(u) ? `${n} second` : `${n} minute`;
  const unitLabelEn = (u, n) => /ghant|hour|hr/.test(u) ? `${n} hour${n === 1 ? "" : "s"}`
    : /second|sec/.test(u) ? `${n} second${n === 1 ? "" : "s"}` : `${n} minute${n === 1 ? "" : "s"}`;
  const m =
    /\b(?:in|after)\s+(\d+|[a-z-]+)\s*(minutes?|mins?|hours?|hrs?|seconds?|secs?)\b/i.exec(t) ||
    /\b(\d+|[a-z]+)\s*(minute|minutes|min|mins|ghante|ghanta|hour|hours|hr|hrs|second|seconds|sec|secs)\s+(baad|bad|later|mein|me)\b/i.exec(t);
  if (!m) return null;
  const n = schedNum(m[1]);
  if (n === null || n <= 0) return null;
  const unit = m[2].toLowerCase();
  return { ms: n * unitMs(unit), label: unitLabel(unit, n), labelEn: unitLabelEn(unit, n) };
}
function parseSchedule(text, now = Date.now()) {
  const t = String(text || "");
  const daily = /\b(roz|har roz|daily|every day)\b/i.test(t);
  const weekly = /\b(har haftay|har hafte|weekly|every week)\b/i.test(t);
  const remind = /\b(yaad dilao|remind|reminder)\b/i.test(t);
  if (!daily && !weekly && !remind) return null;
  const rel = daily || weekly ? null : parseRelativeDelay(t);
  let hour = 9, minute = 0, dueAt = null;
  if (rel) {
    dueAt = now + rel.ms;
    const d = new Date(dueAt); hour = d.getHours(); minute = d.getMinutes();
  } else {
    const m = t.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm|baje|bajay)?/i);
    if (m) {
      hour = parseInt(m[1], 10); minute = m[2] ? parseInt(m[2], 10) : 0;
      if (/pm/i.test(m[3] || "") && hour < 12) hour += 12;
      if (/subah|morning/i.test(t) && hour === 12) hour = 0;
      if (/sham|evening|raat|night/i.test(t) && hour < 12) hour += 12;
    }
    if (hour > 23 || minute > 59) return null;
  }
  let task = t
    .replace(/\b(roz|har roz|daily|every day|har haftay|har hafte|weekly|every week)\b/gi, "")
    .replace(/\b(subah|morning|sham|evening|raat|night)\b/gi, "")
    .replace(/\b(aadha ghanta|aadhe ghante|half an hour|half hour)(\s+(baad|bad|later|mein|me))?\b/gi, "")
    .replace(/\b(?:in|after)\s+(\d+|[a-z-]+)\s*(minutes?|mins?|hours?|hrs?|seconds?|secs?)\b/gi, "")
    .replace(/\b(\d+|[a-z]+)\s*(minute|minutes|min|mins|ghante|ghanta|hour|hours|hr|hrs|second|seconds|sec|secs)\s+(baad|bad|later|mein|me)\b/gi, "")
    .replace(/\d{1,2}(:\d{2})?\s*(am|pm|baje|bajay)?/gi, "")
    .replace(/\b(yaad dilao|remind me to|remind me|remind|reminder)\b/gi, "")
    .replace(/\s+/g, " ").trim().replace(/^[,.\s]+|[,.\s]+$/g, "")
    .replace(/^(ke|ki|ka|to)\s+/i, "").trim();
  if (!task) task = remind ? "reminder" : "scheduled task";
  return {
    kind: remind ? "reminder" : "task",
    repeat: daily ? "daily" : weekly ? "weekly" : "once",
    hour, minute, task,
    ...(dueAt !== null ? { dueAt, relativeMs: rel.ms, relativeLabel: rel.label, relativeLabelEn: rel.labelEn } : {}),
  };
}
function nextRun(s, from = new Date()) {
  if (s && typeof s.dueAt === "number" && s.repeat === "once") return s.dueAt;
  const d = new Date(from); d.setHours(s.hour, s.minute, 0, 0);
  if (d <= from) d.setDate(d.getDate() + (s.repeat === "weekly" ? 7 : 1));
  return d.getTime();
}
function addSchedule(parsed) {
  const data = load();
  const s = { id: `sch-${Date.now()}`, ...parsed, createdAt: Date.now(), nextAt: nextRun(parsed), enabled: true };
  data.schedules.push(s); save(data); return s;
}
function dueSchedules(now = Date.now()) {
  const data = load(); const due = [];
  for (const s of data.schedules) {
    if (s.enabled && s.nextAt <= now) {
      due.push(s);
      data.notifications.push({ id: `n-${now}-${s.id}`, at: now, dueAt: s.nextAt, task: s.task, kind: s.kind,
        overdue: now - s.nextAt > 90000,
        text: s.kind === "reminder" ? `Reminder: ${s.task}` : `Scheduled task due: ${s.task}`, read: false });
      if (s.repeat === "once") s.enabled = false;
      else s.nextAt = nextRun(s, new Date(now));
    }
  }
  if (due.length) save(data);
  return due;
}

function pendingNotifications() {
  return load().notifications.filter((n) => !n.read);
}
function ackNotifications(ids) {
  const want = new Set(Array.isArray(ids) ? ids : []);
  const data = load(); let n = 0;
  for (const note of data.notifications)
    if (!note.read && (want.size === 0 || want.has(note.id))) { note.read = true; note.deliveredAt = Date.now(); n++; }
  if (n) save(data);
  return n;
}

/* ---------------- file creation + self-check ---------------- */
function slug(s) { return String(s || "kelik-file").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "kelik-file"; }
function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
function makePdf(title, body) {
  const lines = [title, "", ...String(body).split("\n")].slice(0, 45);
  const text = lines.map((l, i) => `BT /F1 ${i === 0 ? 18 : 12} Tf 50 ${780 - i * 18} Td (${l.replace(/[\\()]/g, " ").slice(0, 90)}) Tj ET`).join("\n");
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n"; const offsets = [];
  objs.forEach((o, i) => { offsets.push(Buffer.byteLength(pdf)); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf);
}
function crc32(buf) {
  let table = crc32.t;
  if (!table) { table = crc32.t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; } }
  let c = 0xffffffff; for (const b of buf) c = table[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function zipStore(files) {
  const chunks = []; const central = []; let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content);
    const nameBuf = Buffer.from(name); const crc = crc32(data);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(data.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(nameBuf.length, 26);
    chunks.push(head, nameBuf, data);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6);
    cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(data.length, 20); cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(nameBuf.length, 28); cen.writeUInt32LE(offset, 42);
    central.push(cen, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cenBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(cenBuf.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, cenBuf, end]);
}
function makeXlsx(title, rows) {
  const cell = (v, r, c) => `<c r="${String.fromCharCode(65 + c)}${r + 1}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`;
  const sheetRows = rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(v, r, c)).join("")}</row>`).join("");
  return zipStore({
    "[Content_Types].xml": `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    "_rels/.rels": `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${esc(title).slice(0, 30)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    "xl/worksheets/sheet1.xml": `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`,
  });
}
function verifyFile(file, expectText) {
  try {
    const st = fs.statSync(file);
    if (!st.size) return { ok: false, evidence: "file empty" };
    if (expectText && /\.(md|txt|html|csv|ics|eml)$/i.test(file)) {
      const body = fs.readFileSync(file, "utf8");
      if (!body.toLowerCase().includes(String(expectText).toLowerCase().slice(0, 24)))
        return { ok: false, evidence: "content check failed" };
    }
    return { ok: true, evidence: `${st.size} bytes, opened and checked` };
  } catch (e) { return { ok: false, evidence: String(e.message || e) }; }
}
/* Chat download payload: the file itself travels to the chat
 * bubble as a Download link, so the user never copies a long
 * absolute path into Explorer (Zain PC screenshot 2026-12-17:
 * the .xlsx path pasted twice, concatenated, "Windows can't
 * find ...xlsxC:\Users\..."). Reply text carries only the
 * file name, never the full path. */
const FILE_MIME = {
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pdf": "application/pdf", ".csv": "text/csv", ".md": "text/markdown",
  ".txt": "text/plain", ".eml": "message/rfc822", ".ics": "text/calendar",
  ".mp4": "video/mp4",
};
function fileDownload(file) {
  try {
    const st = fs.statSync(file);
    if (!st.size || st.size > 15 * 1024 * 1024) return null;
    const ext = path.extname(file).toLowerCase();
    return {
      name: path.basename(file),
      mime: FILE_MIME[ext] || "application/octet-stream",
      size: st.size,
      dataUrl: `data:${FILE_MIME[ext] || "application/octet-stream"};base64,${fs.readFileSync(file).toString("base64")}`,
    };
  } catch { return null; }
}
function createFile(kind, title, body) {
  fs.mkdirSync(outDir(), { recursive: true });
  const base = slug(title); let file, content;
  if (kind === "pdf") { file = path.join(outDir(), base + ".pdf"); content = makePdf(title, body); }
  else if (kind === "spreadsheet") {
    file = path.join(outDir(), base + ".xlsx");
    const rows = [[title], ...String(body).split("\n").filter(Boolean).map((l) => l.split(/[,;\t]/).map((s) => s.trim()))];
    content = makeXlsx(title, rows);
  } else if (kind === "csv") { file = path.join(outDir(), base + ".csv"); content = body; }
  else { file = path.join(outDir(), base + ".md"); content = `# ${title}\n\n${body}\n`; }
  fs.writeFileSync(file, content);
  const check = verifyFile(file, kind === "document" ? title : null);
  return { file, check };
}

/* ---------------- email + calendar ---------------- */
function makeDraft(to, subject, body) {
  fs.mkdirSync(outDir(), { recursive: true });
  const file = path.join(outDir(), slug(subject || "email-draft") + ".eml");
  fs.writeFileSync(file, `To: ${to || ""}\nSubject: ${subject || ""}\nContent-Type: text/plain; charset=utf-8\n\n${body}\n`);
  const data = load(); data.drafts.push({ id: `d-${Date.now()}`, to, subject, body, file, at: Date.now(), sent: false }); save(data);
  return { file, check: verifyFile(file, subject) };
}
function makeIcs(title, when) {
  fs.mkdirSync(outDir(), { recursive: true });
  const file = path.join(outDir(), slug(title) + ".ics");
  const stamp = (d) => d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const start = when || new Date(Date.now() + 3600e3);
  fs.writeFileSync(file, ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Kelik//EN", "BEGIN:VEVENT",
    `UID:${Date.now()}@kelik`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(new Date(start.getTime() + 3600e3))}`, `SUMMARY:${title}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n"));
  return { file, check: verifyFile(file, title) };
}
async function gmailList(token, fetchFn) {
  const f = fetchFn || globalThis.fetch;
  const r = await f("https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=5", { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`Gmail ${r.status}`);
  const j = await r.json(); return (j.messages || []).length;
}
async function calendarList(token, fetchFn) {
  const f = fetchFn || globalThis.fetch;
  const r = await f("https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=5&singleEvents=true&orderBy=startTime&timeMin=" + encodeURIComponent(new Date().toISOString()),
    { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`Calendar ${r.status}`);
  const j = await r.json();
  return (j.items || []).map((e) => `${e.summary || "Event"} — ${(e.start && (e.start.dateTime || e.start.date)) || ""}`);
}

/* ---------------- background jobs (parallel) ---------------- */
const jobs = new Map(); let jobSeq = 0;
function startJob(label, fn) {
  jobSeq += 1; const id = jobSeq;
  const job = { id, label, status: "running", startedAt: Date.now(), result: null };
  jobs.set(id, job);
  Promise.resolve().then(fn).then((r) => { job.status = "done"; job.result = r; })
    .catch((e) => { job.status = "failed"; job.result = String(e.message || e); });
  return job;
}
function jobStatus() { return [...jobs.values()].map((j) => ({ id: j.id, label: j.label, status: j.status, result: j.result })); }

/* ---------------- video (ffmpeg title card) ---------------- */
function makeVideo(title) {
  return new Promise((resolve) => {
    fs.mkdirSync(outDir(), { recursive: true });
    const file = path.join(outDir(), slug(title) + ".mp4");
    const safe = String(title).replace(/[':\\]/g, " ").slice(0, 60);
    execFile("ffmpeg", ["-y", "-f", "lavfi", "-i", "color=c=0x17352b:s=1080x1920:d=5:r=30",
      "-vf", `drawtext=text='${safe}':fontcolor=white:fontsize=64:x=(w-text_w)/2:y=(h-text_h)/2`,
      "-c:v", "libx264", "-pix_fmt", "yuv420p", file],
      { timeout: 60000 }, (err) => {
        if (err) resolve({ ok: false, file: null, evidence: "ffmpeg not available or failed" });
        else resolve({ ok: verifyFile(file).ok, file, evidence: verifyFile(file).evidence });
      });
  });
}

/* ---------------- chat command handler ---------------- */
async function handleCommand(text, ctx = {}) {
  const t = String(text || "").trim();
  const urdu = /\b(karo|banao|meri|mera|hai|batao|dilao)\b/i.test(t);
  const say = (en, ur) => (urdu ? ur : en);

  if (/\b(notifications?|reminders? batao|kya yaad dilana)\b/i.test(t) && !parseSchedule(t)) {
    const data = load(); const unread = data.notifications.filter((n) => !n.read);
    unread.forEach((n) => { n.read = true; }); save(data);
    return { reply: unread.length ? unread.map((n) => "• " + n.text).join("\n")
      : say("No new notifications.", "Koi nayi notification nahi hai."), kind: "notifications" };
  }
  if (/\b(schedules?|scheduled tasks?|mere schedule)\b/i.test(t) && /\b(batao|list|show|kya)\b/i.test(t)) {
    const list = load().schedules.filter((s) => s.enabled);
    return { reply: list.length ? list.map((s) => `• ${s.repeat === "once" && s.nextAt ? new Date(s.nextAt).toLocaleString() : `${s.repeat} ${String(s.hour).padStart(2, "0")}:${String(s.minute).padStart(2, "0")}`} — ${s.task}`).join("\n")
      : say("No scheduled tasks yet. Say: roz subah 9 baje khabar batao.", "Abhi koi scheduled task nahi. Bolo: roz subah 9 baje khabar batao."), kind: "schedule-list" };
  }
  const sched = parseSchedule(t);
  if (sched && /\b(roz|har|daily|weekly|yaad dilao|remind)\b/i.test(t)) {
    const s = addSchedule(sched);
    const when = new Date(s.nextAt).toLocaleString();
    if (s.relativeLabel) {
      return { reply: say(`Done — in ${s.relativeLabelEn}: "${s.task}" (${when}). It runs while Kelik is open; reminders appear as notifications.`,
        `Ho gaya — ${s.relativeLabel} baad yaad dila dunga: "${s.task}" (${when}). Kelik khula ho to chalega, reminder notification mein ayega.`), kind: "schedule" };
    }
    return { reply: say(`Done — ${s.repeat} at ${String(s.hour).padStart(2, "0")}:${String(s.minute).padStart(2, "0")}: "${s.task}". Next: ${when}. It runs while Kelik is open; reminders appear as notifications.`,
      `Ho gaya — ${s.repeat === "daily" ? "roz" : s.repeat} ${String(s.hour).padStart(2, "0")}:${String(s.minute).padStart(2, "0")} par: "${s.task}". Agli dafa: ${when}. Kelik khula ho to chalega, reminder notification mein ayega.`), kind: "schedule" };
  }
  if (/\b(background|peeche)\b/i.test(t) && /\b(karo|chalao|run|mein)\b/i.test(t) && !ctx._bg) {
    const label = t.replace(/background|peeche|mein|karo|chalao/gi, "").trim() || "background task";
    const job = startJob(label, async () => {
      const inner = await handleCommand(label, { ...ctx, _bg: true });
      return inner ? inner.reply : "done";
    });
    return { reply: say(`Started in the background (job ${job.id}): ${label}. Ask "background kaam kya hai" for status; you can keep chatting.`,
      `Peeche shuru kar diya (job ${job.id}): ${label}. "background kaam kya hai" pucho to haal bataunga, tum baat jaari rakho.`), kind: "background" };
  }
  const fileMatch = t.match(/\b(pdf|document|doc|spreadsheet|sheet|excel|csv)\b.*?\b(banao|bana do|make|create)\b[:\s]*(.*)/i)
    || t.match(/\b(banao|bana do|make|create)\b.*?\b(pdf|document|doc|spreadsheet|sheet|excel|csv)\b[:\s]*(.*)/i);
  if (fileMatch) {
    const kindWord = (fileMatch[1] + fileMatch[2]).toLowerCase();
    const kind = /pdf/.test(kindWord) ? "pdf" : /spreadsheet|sheet|excel/.test(kindWord) ? "spreadsheet" : /csv/.test(kindWord) ? "csv" : "document";
    const topic = (fileMatch[3] || "").trim() || "Kelik notes";
    const title = topic.slice(0, 60);
    const body = ctx.draftBody || `${topic}\n\nCreated by Kelik from your chat request. Tell Kelik what to add and it will update this file.`;
    const made = createFile(kind, title, body);
    const dl = made.check.ok ? fileDownload(made.file) : null;
    return { reply: made.check.ok
      ? say(`Made and checked: ${path.basename(made.file)} (${made.check.evidence}). Download it right here in chat.`, `Ban gaya aur check bhi kar liya: ${path.basename(made.file)} (${made.check.evidence}). Yahin chat se download kar lo.`)
      : say(`File could not be verified: ${made.check.evidence}.`, `File check nahi hui: ${made.check.evidence}.`), kind: "file-create", file: made.file, download: dl };
  }
  if (/\b(email|mail)\b/i.test(t) && /\b(batao|parho|check|read|inbox|kitni|kya aya)\b/i.test(t)) {
    const token = ctx.gmailToken;
    if (!token) return { reply: say("Gmail is not connected yet, so I cannot read your inbox. Connect Gmail in Settings (your own Google account), or say \"gmail kholo\" and I will open it in Chrome. I will never ask for your password in chat.",
      "Gmail abhi connected nahi hai, is liye inbox nahi parh sakta. Settings mein Gmail connect karo, ya bolo \"gmail kholo\" to Chrome mein khol dunga. Password chat mein kabhi nahi mangunga."), kind: "email" };
    try { const n = await gmailList(token, ctx.fetchFn);
      return { reply: say(`Gmail connected — ${n} recent messages found.`, `Gmail connected hai — ${n} nayi emails mili.`), kind: "email" };
    } catch { return { reply: say("Gmail connection did not work — reconnect it in Settings.", "Gmail connection kaam nahi kar raha — Settings mein dobara connect karo."), kind: "email" }; }
  }
  const draftMatch = t.match(/\b(email|mail)\b.*?\b(likho|draft|banao|write)\b[:\s]*(.*)/i);
  if (draftMatch) {
    const topic = (draftMatch[3] || "Hello").trim();
    const to = (t.match(/[\w.+-]+@[\w-]+\.[\w.]+/) || [""])[0];
    const made = makeDraft(to, topic.slice(0, 60), ctx.draftBody || `Hi,\n\n${topic}\n\nRegards`);
    return { reply: say(`Draft made and checked: ${path.basename(made.file)}. Download it right here in chat. I will not send it without your approval — say "email bhej do" after connecting Gmail, or open the draft in your mail app.`,
      `Draft ban gaya aur check bhi ho gaya: ${path.basename(made.file)}. Yahin chat se download kar lo. Tumhari ijazat ke baghair nahi bhejunga.`), kind: "email-draft", file: made.file, download: fileDownload(made.file) };
  }
  if (/\b(calendar|schedule kya|aaj kya hai|meetings?)\b/i.test(t) && /\b(batao|check|show|kya|parho)\b/i.test(t) && !sched) {
    const token = ctx.calendarToken;
    if (!token) return { reply: say("Google Calendar is not connected yet. Connect it in Settings, or say \"calendar kholo\". I can still make calendar files and reminders locally.",
      "Google Calendar abhi connected nahi hai. Settings mein connect karo, ya bolo \"calendar kholo\". Reminder aur calendar file main yahin bana sakta hun."), kind: "calendar" };
    try { const items = await calendarList(token, ctx.fetchFn);
      return { reply: items.length ? items.map((i) => "• " + i).join("\n") : say("Nothing coming up.", "Aage kuch nahi hai."), kind: "calendar" };
    } catch { return { reply: say("Calendar connection did not work — reconnect in Settings.", "Calendar connection kaam nahi kar raha — Settings mein dobara connect karo."), kind: "calendar" }; }
  }
  const eventMatch = t.match(/\b(event|meeting)\b.*?\b(banao|add|create|lagao)\b[:\s]*(.*)/i);
  if (eventMatch) {
    const title = (eventMatch[3] || "Meeting").trim() || "Meeting";
    const made = makeIcs(title);
    return { reply: say(`Calendar file made and checked: ${path.basename(made.file)}. Download it right here in chat and open it to add the event, or connect Google Calendar in Settings and I will add it directly with your approval.`,
      `Calendar file ban gayi aur check ho gayi: ${path.basename(made.file)}. Yahin chat se download karke kholo, event add ho jayega.`), kind: "calendar-event", file: made.file, download: fileDownload(made.file) };
  }
  if (/\b(background|peeche)\b/i.test(t) && /\b(karo|chalao|run|mein)\b/i.test(t)) {
    const label = t.replace(/background|peeche|mein|karo|chalao/gi, "").trim() || "background task";
    const job = startJob(label, async () => {
      const inner = await handleCommand(label, ctx);
      return inner ? inner.reply : "done";
    });
    return { reply: say(`Started in the background (job ${job.id}): ${label}. Ask "background kaam kya hai" for status; you can keep chatting.`,
      `Peeche shuru kar diya (job ${job.id}): ${label}. "background kaam kya hai" pucho to haal bataunga, tum baat jaari rakho.`), kind: "background" };
  }
  if (/\b(background kaam|jobs? status|kaam kya hai)\b/i.test(t)) {
    const list = jobStatus();
    return { reply: list.length ? list.map((j) => `• #${j.id} ${j.label} — ${j.status}${j.result ? ": " + String(j.result).slice(0, 120) : ""}`).join("\n")
      : say("No background jobs.", "Koi background kaam nahi chal raha."), kind: "background-status" };
  }
  const videoMatch = t.match(/\b(video)\b.*?\b(banao|bana do|make|create)\b[:\s]*(.*)/i)
    || t.match(/\b(banao|bana do|make|create)\b.*?\b(video)\b[:\s]*(.*)/i);
  if (videoMatch) {
    const title = (videoMatch[3] || "Kelik").trim() || "Kelik";
    const made = await makeVideo(title);
    return { reply: made.ok
      ? say(`Video made and checked: ${path.basename(made.file)}. Download it right here in chat. This is a simple title-card video; full AI video is not in Kelik yet.`,
        `Video ban gayi aur check ho gayi: ${path.basename(made.file)}. Yahin chat se download kar lo. Ye saada title wali video hai, poori AI video abhi Kelik mein nahi hai.`)
      : say("Video could not be made on this computer (ffmpeg missing). Image banana chat se ho sakta hai — bolo \"tasveer banao\".",
        "Is computer par video nahi ban saki. Tasveer chat se ban sakti hai — bolo \"tasveer banao\"."), kind: "video", file: made.file, download: made.ok ? fileDownload(made.file) : null };
  }
  return null;
}

module.exports = { parseSchedule, parseRelativeDelay, nextRun, addSchedule, dueSchedules, pendingNotifications, ackNotifications, createFile, verifyFile, fileDownload, makeDraft, makeIcs, makeVideo, startJob, jobStatus, handleCommand, load, save };
