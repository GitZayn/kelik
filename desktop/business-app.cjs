"use strict";
/**
 * Business-app generation from a build spec (Zain 2026-12-16:
 * train Kelik on the business-app prompts file — 10,000 prompts,
 * 200 business types x 50 cities, own licence).
 *
 * The old generator ignored the spec and always shipped the same
 * customers/products/invoices/payments shell, so a dental practice
 * in Karachi and a plumbing company in London got the same app and
 * most of the 12 requested modules were missing. This module parses
 * the spec (business, city, currency + tax, roles, the numbered
 * module list incl. the two business-specific modules) and builds
 * a single-file app with exactly those modules: login with role
 * permissions, dashboard (revenue / outstanding / active work),
 * CRUD add/edit/delete, search + status filter + sorting, enquiry
 * pipeline stages, deadlines + progress, invoices with automatic
 * tax totals, part-payment tracking with balances, validation, and
 * localStorage persistence. No real payment is ever made.
 */

const TAX_DEFAULTS = { GBP: 20, EUR: 23, USD: 0, AUD: 10, CAD: 13, NZD: 15, PKR: 18, INR: 18, AED: 5, SAR: 15, ZAR: 15, SGD: 9 };
const CURRENCY_SYMBOL = { GBP: "£", EUR: "€", USD: "$", AUD: "$", CAD: "$", NZD: "$", PKR: "Rs ", INR: "₹", AED: "AED ", SAR: "SAR ", ZAR: "R ", SGD: "$" };

function slugify(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "module";
}
function titleCase(text) {
  return String(text || "").replace(/\b\w/g, (c) => c.toUpperCase());
}
function escHtml(text) {
  return String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const F = (name, label, type = "text", extra = {}) => ({ name, label, type, ...extra });
const STATUS = (options) => F("status", "Status", "select", { options });

/** Field set for a module, chosen by what the module is. */
function fieldsFor(label) {
  const l = label.toLowerCase();
  if (/invoice/.test(l)) return [
    F("client", "Client", "text", { required: true }),
    F("description", "Description"),
    F("amount", "Amount (ex-tax)", "number", { required: true, min: 0 }),
    F("taxRate", "Tax %", "number", { min: 0 }),
    F("due", "Due date", "date"),
    STATUS(["Draft", "Sent", "Part paid", "Paid", "Overdue"]),
  ];
  if (/payment/.test(l)) return [
    F("invoice", "Invoice ref", "text", { required: true }),
    F("amount", "Amount", "number", { required: true, min: 0 }),
    F("method", "Method", "select", { options: ["Bank transfer", "Card", "Cash", "Cheque"] }),
    F("date", "Date", "date"),
  ];
  if (/enquir|lead/.test(l)) return [
    F("name", "Name", "text", { required: true }),
    F("contact", "Phone / email"),
    F("source", "Source", "select", { options: ["Website", "Phone", "Referral", "Walk-in", "Social media"] }),
    F("value", "Estimated value", "number", { min: 0 }),
    STATUS(["New", "Contacted", "Quoted", "Won", "Lost"]),
  ];
  if (/task/.test(l)) return [
    F("title", "Task", "text", { required: true }),
    F("owner", "Owner"),
    F("due", "Due date", "date"),
    F("priority", "Priority", "select", { options: ["Low", "Normal", "High", "Urgent"] }),
    STATUS(["To do", "In progress", "Done"]),
  ];
  if (/(project|job|order|booking|treatment|case|course|matter|event|assignment|work)/.test(l) && /management|plan/.test(l)) return [
    F("title", "Title", "text", { required: true }),
    F("client", "Client"),
    F("deadline", "Deadline", "date"),
    F("progress", "Progress %", "number", { min: 0, max: 100 }),
    F("value", "Value", "number", { min: 0 }),
    STATUS(["Not started", "In progress", "On hold", "Completed", "Cancelled"]),
  ];
  if (/(client|customer|patient|student|member|guest|tenant|resident|owner|supplier|contact)/.test(l)) return [
    F("name", "Name", "text", { required: true }),
    F("phone", "Phone"),
    F("email", "Email", "email"),
    F("address", "Address"),
    STATUS(["Active", "Inactive"]),
  ];
  // Business-specific module (e.g. "Engineer dispatch", "Keyword
  // rank tracking"): a real CRUD module with sensible fields.
  return [
    F("title", "Title", "text", { required: true }),
    F("details", "Details"),
    F("date", "Date", "date"),
    F("owner", "Owner"),
    STATUS(["Open", "In progress", "Done"]),
  ];
}

function sampleRows(label, business) {
  const l = label.toLowerCase();
  if (/invoice/.test(l)) return [
    { client: "Sample Client Ltd", description: `${titleCase(business)} services`, amount: 1000, taxRate: "", due: "", status: "Sent", ref: "INV-1" },
    { client: "Example Trading Co", description: "Monthly package", amount: 450, taxRate: "", due: "", status: "Part paid", ref: "INV-2" },
  ];
  if (/payment/.test(l)) return [
    { invoice: "INV-2", amount: 200, method: "Bank transfer", date: "" },
  ];
  if (/enquir|lead/.test(l)) return [
    { name: "New Enquiry", contact: "07700 900000", source: "Website", value: 750, status: "New" },
    { name: "Referred Lead", contact: "lead@example.com", source: "Referral", value: 1200, status: "Quoted" },
  ];
  if (/task/.test(l)) return [
    { title: "Follow up new enquiries", owner: "Admin", due: "", priority: "High", status: "To do" },
    { title: "Send outstanding invoices", owner: "Manager", due: "", priority: "Normal", status: "In progress" },
  ];
  const fields = fieldsFor(label);
  const row = {};
  for (const f of fields) {
    if (f.name === "name" || f.name === "title") row[f.name] = `Sample ${label.replace(/ management.*$/i, "")}`;
    else if (f.type === "number") row[f.name] = f.name === "progress" ? 40 : 500;
    else if (f.type === "select") row[f.name] = f.options[Math.min(1, f.options.length - 1)];
    else if (f.type === "email") row[f.name] = "sample@example.com";
    else if (f.type === "date") row[f.name] = "";
    else row[f.name] = "";
  }
  return [row];
}

/**
 * Parse a business-app build spec into a structured config.
 * Handles the prompts-file shape and free-form specs alike;
 * anything not found falls back to a sensible default module set
 * (never an empty app).
 */
function parseBusinessSpec(spec) {
  const text = String(spec || "");
  const bizMatch = /for an?\s+(?:small\s+|complete\s+)?(.+?)\s+in\s+([A-Za-z][A-Za-z .'-]*?)(?:,|\.|$)/i.exec(text)
    || /for an?\s+(.+?)(?:\.|\n|$)/i.exec(text);
  const business = bizMatch ? bizMatch[1].trim().replace(/\s+/g, " ") : "business";
  const city = bizMatch && bizMatch[2] ? bizMatch[2].trim() : "";
  const taxMatch = /(VAT|GST\/HST|GST|sales tax)\s+calculations?\s+in\s+([A-Z]{3})/i.exec(text)
    || /\bin\s+(GBP|EUR|USD|AUD|CAD|NZD|PKR|INR|AED|SAR|ZAR|SGD)\b/.exec(text);
  const taxLabel = taxMatch && taxMatch[2] ? taxMatch[1].toUpperCase() : "VAT";
  const currency = taxMatch ? (taxMatch[2] || taxMatch[1]).toUpperCase() : "GBP";
  const roleMatch = /authentication with\s+(.+?)\s+roles/i.exec(text);
  let roles = roleMatch
    ? roleMatch[1].split(/,|\band\b/).map((r) => r.trim()).filter(Boolean).map(titleCase)
    : ["Admin", "Manager", "Staff"];
  if (!roles.some((r) => /admin/i.test(r))) roles = ["Admin", ...roles];

  const lines = [...text.matchAll(/^\s*\d+\.\s+(.+?)\s*$/gm)].map((m) => m[1].replace(/\.$/, "").trim());
  const modules = [];
  const seen = new Set();
  for (const line of lines) {
    // Feature lines, not modules: dashboard/search/responsive/auth
    // are built into every app.
    if (/^(dashboard|search|responsive|user authentication)/i.test(line)) continue;
    let label = line
      .replace(/\s*\(create, view, edit, delete\)/i, "")
      .replace(/\s+with (pipeline stages|deadlines and progress)$/i, "")
      .replace(/\s+with automatic totals.*$/i, "")
      .replace(/, including part payments$/i, "")
      .trim();
    if (/^invoices$/i.test(label)) label = "Invoices";
    if (/^payment tracking$/i.test(label)) label = "Payments";
    if (/^task management$/i.test(label)) label = "Tasks";
    if (/^enquiry management$/i.test(label)) label = "Enquiries";
    const key = slugify(label);
    if (!label || seen.has(key)) continue;
    seen.add(key);
    modules.push({ key, label: titleCase(label), fields: fieldsFor(label) });
  }
  if (!modules.length) {
    for (const label of ["Clients", "Enquiries", "Projects", "Invoices", "Payments", "Tasks"]) {
      modules.push({ key: slugify(label), label, fields: fieldsFor(label) });
    }
  }
  // Invoices/payments/tasks are core: a spec that mentions them in
  // prose but not in the numbered list still gets them.
  for (const [label, re] of [["Invoices", /invoice/i], ["Payments", /payment/i], ["Tasks", /\btasks?\b/i]]) {
    if (re.test(text) && !seen.has(slugify(label))) {
      modules.push({ key: slugify(label), label, fields: fieldsFor(label) });
    }
  }
  const title = `${titleCase(business)}${city ? ` — ${city}` : ""}`;
  return {
    business, city, title, currency, taxLabel,
    taxRate: TAX_DEFAULTS[currency] ?? 20,
    symbol: CURRENCY_SYMBOL[currency] || `${currency} `,
    roles, modules,
    slug: slugify(`${business}-${city}`),
  };
}

function buildBusinessAppHtml(spec) {
  const cfg = parseBusinessSpec(spec);
  const seed = {};
  for (const m of cfg.modules) seed[m.key] = sampleRows(m.label, cfg.business);
  const users = cfg.roles.map((role) => ({
    username: slugify(role).split("-")[0],
    password: slugify(role).split("-")[0],
    role,
  }));
  const config = { ...cfg, users, seed };
  const navButtons = cfg.modules
    .map((m) => `<button data-mod="${m.key}" onclick="show('${m.key}')">${escHtml(m.label)}</button>`)
    .join("\n");
  const loginHint = users.map((u) => `${u.username} / ${u.password} (${escHtml(u.role)})`).join(" · ");
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${escHtml(cfg.title)} — Business Management</title>
<style>body{font-family:system-ui,sans-serif;margin:0;background:#fff6ea;color:#17352b}
header{background:#17352b;color:#fff;padding:16px 22px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px}
main{padding:20px;max-width:1100px;margin:auto}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px}
.card{background:#fff;border:1px solid #f0ddc2;border-radius:14px;padding:16px}
button{background:#ff7a59;color:#fff;border:0;padding:9px 14px;border-radius:9px;cursor:pointer;margin:2px}
button.ghost{background:#ffedd6;color:#17352b}button:disabled{opacity:.45;cursor:not-allowed}
input,select{padding:9px;border:1px solid #ddd;border-radius:9px;margin:4px;max-width:100%}
.tablewrap{overflow-x:auto}table{width:100%;border-collapse:collapse}td,th{padding:8px;border-bottom:1px solid #eee;text-align:left;white-space:nowrap}
nav{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:12px}.err{color:#b00020}.muted{color:#5a6b63;font-size:.9em}
@media(max-width:640px){main{padding:12px}header{padding:12px}}</style></head><body>
<header><strong>${escHtml(cfg.title)}</strong><span id="who"></span></header><main>
<section id="login" class="card"><h2>Login</h2><p class="muted">Demo logins: ${loginHint}</p>
<input id="u" placeholder="Username" autocomplete="username"><input id="p" type="password" placeholder="Password" autocomplete="current-password">
<button onclick="doLogin()">Login</button><p id="loginMsg" class="err"></p></section>
<section id="app" style="display:none"><nav>
<button class="ghost" onclick="show('dash')">Dashboard</button>
${navButtons}
<button class="ghost" onclick="doLogout()">Logout</button></nav>
<div id="dash"><h2>Dashboard</h2><div class="grid" id="stats"></div>
<p class="muted">${escHtml(cfg.taxLabel)} rate: <span id="taxRateLabel"></span>% (Admin can change it in Invoices). Currency: ${escHtml(cfg.currency)}.</p></div>
<div id="crud"></div></section></main>
<script>
var CFG=${JSON.stringify(config).replace(/</g, "\\u003c")};
var DB_KEY="kelikBizDb:"+CFG.slug;
var DB=JSON.parse(localStorage.getItem(DB_KEY)||"null")||JSON.parse(JSON.stringify(CFG.seed));
var user=JSON.parse(sessionStorage.getItem("kelikUser")||"null");
var current="dash", editing=-1;
function esc(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}
function money(n){return CFG.symbol+Number(n||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}
function save(){localStorage.setItem(DB_KEY,JSON.stringify(DB));renderStats()}
function isAdmin(){return user&&/admin/i.test(user.role)}
function isManager(){return user&&(/admin|manager/i.test(user.role))}
function canEdit(mod){if(isManager())return true;return !/invoice|payment/.test(mod)}
function canDelete(){return isAdmin()}
function doLogin(){var found=CFG.users.filter(function(x){return x.username===u.value.trim().toLowerCase()&&x.password===p.value})[0];
if(found){user={username:found.username,role:found.role};sessionStorage.setItem("kelikUser",JSON.stringify(user));enter()}
else loginMsg.textContent="Wrong username or password."}
function doLogout(){sessionStorage.removeItem("kelikUser");location.reload()}
function enter(){document.getElementById("login").style.display="none";document.getElementById("app").style.display="block";
who.textContent=user.username+" ("+user.role+")";taxRateLabel.textContent=CFG.taxRate;renderStats();show("dash")}
function invoiceTotals(inv){var rate=inv.taxRate===""||inv.taxRate==null?CFG.taxRate:Number(inv.taxRate);
var net=Number(inv.amount||0),tax=net*rate/100,total=net+tax;
var paid=(DB.payments||[]).filter(function(p){return p.invoice===inv.ref}).reduce(function(a,p){return a+Number(p.amount||0)},0);
return{net:net,tax:tax,total:total,paid:paid,balance:total-paid}}
function renderStats(){var paid=(DB.payments||[]).reduce(function(a,p){return a+Number(p.amount||0)},0);
var outstanding=(DB.invoices||[]).reduce(function(a,inv){return a+Math.max(0,invoiceTotals(inv).balance)},0);
var workMod=CFG.modules.filter(function(m){return /(project|job|order|booking|treatment|case|course|matter)/i.test(m.label)})[0];
var active=workMod?(DB[workMod.key]||[]).filter(function(r){return !/completed|cancelled|done/i.test(r.status||"")}).length:0;
var cards=[["Revenue received",money(paid)],["Outstanding invoices",money(outstanding)],
["Active "+(workMod?workMod.label.toLowerCase():"work"),active]];
CFG.modules.slice(0,3).forEach(function(m){cards.push([m.label,(DB[m.key]||[]).length])});
stats.innerHTML=cards.map(function(x){return '<div class="card"><h3>'+esc(x[1])+'</h3><p>'+esc(x[0])+'</p></div>'}).join("")}
function moduleByKey(key){return CFG.modules.filter(function(m){return m.key===key})[0]}
function show(mod){current=mod;editing=-1;
document.getElementById("dash").style.display=mod==="dash"?"block":"none";
if(mod==="dash"){crud.innerHTML="";renderStats();return}
var m=moduleByKey(mod),rows=DB[mod]||[];
var statusField=m.fields.filter(function(f){return f.name==="status"})[0];
var html="<h2>"+esc(m.label)+"</h2>";
html+='<input id="q" placeholder="Search..." oninput="renderRows()">';
if(statusField)html+='<select id="statusFilter" onchange="renderRows()"><option value="">All statuses</option>'
+statusField.options.map(function(o){return '<option>'+esc(o)+'</option>'}).join("")+"</select>";
html+='<select id="sortBy" onchange="renderRows()"><option value="">Sort: newest</option>'
+m.fields.map(function(f){return '<option value="'+f.name+'">Sort: '+esc(f.label)+'</option>'}).join("")+"</select>";
html+='<div id="form"></div><p id="formMsg" class="err"></p><div class="tablewrap" id="rows"></div>';
crud.innerHTML=html;renderForm();renderRows()}
function renderForm(){var m=moduleByKey(current);if(!canEdit(current)){form.innerHTML='<p class="muted">Your role ('+esc(user.role)+') can view this module but not change it.</p>';return}
var row=editing>=0?(DB[current][editing]||{}):{};
form.innerHTML=m.fields.map(function(f){
var v=row[f.name]==null?"":row[f.name];
if(f.type==="select")return '<select id="f_'+f.name+'">'+f.options.map(function(o){
return '<option'+(o===v?" selected":"")+'>'+esc(o)+'</option>'}).join("")+"</select>";
return '<input id="f_'+f.name+'" type="'+f.type+'" placeholder="'+esc(f.label)+(f.required?" *":"")+'" value="'+esc(v)+'">'
}).join("")+'<button onclick="saveRow()">'+(editing>=0?"Save changes":"Add")+"</button>"
+(editing>=0?' <button class="ghost" onclick="editing=-1;renderForm()">Cancel</button>':"")}
function renderRows(){var m=moduleByKey(current),rows=(DB[current]||[]).map(function(r,i){return{r:r,i:i}});
var q=(document.getElementById("q")||{}).value||"";q=q.toLowerCase();
var sf=(document.getElementById("statusFilter")||{}).value||"";
var sort=(document.getElementById("sortBy")||{}).value||"";
rows=rows.filter(function(x){return(!q||JSON.stringify(x.r).toLowerCase().indexOf(q)>=0)&&(!sf||x.r.status===sf)});
if(sort)rows.sort(function(a,b){var av=a.r[sort],bv=b.r[sort];
return isNaN(Number(av))||isNaN(Number(bv))?String(av||"").localeCompare(String(bv||"")):Number(av)-Number(bv)});
var extra=current==="invoices"?["Ref","Tax","Total","Paid","Balance"]:[];
var html="<table><tr>"+extra.map(function(h){return"<th>"+h+"</th>"}).join("")
+m.fields.map(function(f){return"<th>"+esc(f.label)+"</th>"}).join("")+"<th></th></tr>";
html+=rows.map(function(x){var r=x.r,cells="";
if(current==="invoices"){var t=invoiceTotals(r);
cells="<td>"+esc(r.ref||"")+"</td><td>"+money(t.tax)+"</td><td>"+money(t.total)+"</td><td>"+money(t.paid)+"</td><td>"+money(t.balance)+"</td>"}
cells+=m.fields.map(function(f){var v=r[f.name];
return"<td>"+esc(f.type==="number"&&/amount|value|price/.test(f.name)?money(v):v)+"</td>"}).join("");
cells+="<td>"+(canEdit(current)?'<button class="ghost" onclick="editRow('+x.i+')">Edit</button>':"")
+(canDelete()?'<button class="ghost" onclick="delRow('+x.i+')">Delete</button>':"")+"</td>";
return"<tr>"+cells+"</tr>"}).join("");
rowsEl=document.getElementById("rows");rowsEl.innerHTML=html+"</table>"+(rows.length?"":'<p class="muted">No records match.</p>')}
function saveRow(){var m=moduleByKey(current),r=editing>=0?Object.assign({},DB[current][editing]):{};
for(var i=0;i<m.fields.length;i++){var f=m.fields[i],el=document.getElementById("f_"+f.name),v=el?el.value.trim():"";
if(f.required&&!v){formMsg.textContent=f.label+" is required.";return}
if(f.type==="number"&&v!==""){if(isNaN(Number(v))||Number(v)<(f.min||0)||(f.max!=null&&Number(v)>f.max)){
formMsg.textContent=f.label+" must be a number"+(f.max!=null?" between "+(f.min||0)+" and "+f.max:" of at least "+(f.min||0))+".";return}v=Number(v)}
if(f.type==="email"&&v&&!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(v)){formMsg.textContent="Enter a valid email.";return}
r[f.name]=v}
formMsg.textContent="";
if(current==="invoices"&&!r.ref)r.ref="INV-"+((DB.invoices||[]).length+1);
if(editing>=0)DB[current][editing]=r;else DB[current].push(r);
editing=-1;save();renderForm();renderRows()}
function editRow(i){editing=i;renderForm()}
function delRow(i){if(!canDelete())return;DB[current].splice(i,1);save();renderRows()}
if(user)enter();
</script></body></html>`;
}

/** Static QA over a generated app: every requested module present,
 *  login/roles/dashboard/search/tax/persistence wiring present. */
function qaBusinessApp(spec, html) {
  const cfg = parseBusinessSpec(spec);
  const checks = [];
  const add = (name, ok) => checks.push({ name, ok: Boolean(ok) });
  add("title/business", html.includes(escHtml(cfg.title)));
  add("login + roles", cfg.roles.every((r) => html.includes(r)) && /function doLogin\(\)/.test(html));
  add("dashboard revenue/outstanding/active", /Revenue received/.test(html) && /Outstanding invoices/.test(html) && /Active /.test(html));
  for (const m of cfg.modules) add(`module: ${m.label}`, html.includes(`data-mod="${m.key}"`));
  add("search/filter/sort", /id=\\"q\\"|placeholder="Search/.test(html) && /statusFilter/.test(html) && /sortBy/.test(html));
  add("CRUD add/edit/delete", /saveRow/.test(html) && /editRow/.test(html) && /delRow/.test(html));
  add(`${cfg.taxLabel} totals in ${cfg.currency}`, html.includes(cfg.taxLabel) && html.includes(cfg.currency) && /invoiceTotals/.test(html));
  add("part payments + balance", /balance/.test(html) && /paid/.test(html));
  add("validation", /is required/.test(html) && /valid email/.test(html));
  add("persistence", /localStorage\.setItem\(DB_KEY/.test(html));
  add("responsive", /@media\(max-width:640px\)/.test(html) && /overflow-x:auto/.test(html));
  add("no fake buttons", !/href="#"/.test(html) && !/onclick="void/.test(html));
  return { cfg, checks, passed: checks.filter((c) => c.ok).length, failed: checks.filter((c) => !c.ok) };
}

module.exports = { parseBusinessSpec, buildBusinessAppHtml, qaBusinessApp, slugify };
