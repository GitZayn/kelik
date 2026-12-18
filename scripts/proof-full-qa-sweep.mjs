import { createRequire } from "node:module";
import fs from "node:fs"; import path from "node:path";
import { chromium } from "playwright-core";
const require = createRequire(import.meta.url);
process.env.KELIK_HOME = "/tmp/kelik-qa-home";
fs.rmSync(process.env.KELIK_HOME, { recursive: true, force: true });
const home = "/tmp/kelik-qa-userhome";
fs.rmSync(home, { recursive: true, force: true });
const seed = (name, dir, iso, size=4096) => { const f=path.join(home,dir,name); fs.mkdirSync(path.dirname(f),{recursive:true}); fs.writeFileSync(f,"x".repeat(size)); const d=new Date(iso); fs.utimesSync(f,d,d); };
seed("photo-family.jpg","Pictures","2019-05-01T00:00:00Z");
seed("old-setup.exe","Downloads","2020-01-02T00:00:00Z", 900000);
seed("notes.pdf","Documents","2021-03-04T00:00:00Z");
seed("backup.zip","Desktop","2022-06-07T00:00:00Z", 500000);
seed("random.bin","Downloads","2023-08-09T00:00:00Z");
seed("recent.txt","Documents","2026-12-17T00:00:00Z");
const voice = require("/home/hatch/workspace/kelik/dist/agent/voice-interface.js");
const { createKelikDesktopServer, listenLocal } = require("/home/hatch/workspace/kelik/desktop/server.cjs");
const { executePlan } = require("/home/hatch/workspace/kelik/desktop/execute.cjs");
const outDir = process.env.HOME + "/workspace/your_files/kelik-full-qa-proof";
fs.mkdirSync(outDir, { recursive: true });
const queries = [];
// Simulated sourced backend search + Windows layer on Linux;
// actual Kelik app/chat/parser/executor. Zain PC proof owed.
const webAnswer = async (q) => { queries.push(q); return { ok:true,
  answer:"Windows 11 needs TPM 2.0 and Secure Boot; check with Get-Tpm and Confirm-SecureBootUEFI. Keep two backup copies and verify archives before deleting originals.",
  sourceName:"example.com", sourceUrl:"https://example.com/readiness" }; };
const execFile = (file,args,opts,cb)=>{ const a=args.join(" "); cb(null, a.includes("Get-ChildItem") ? "old-setup.exe|900000\nrandom.bin|4096" : "TPM present: True ready: True version: 2.0\nSecure Boot: True\nBIOS: Dell 1.2\nDisk: SSD health: Healthy\nDNS: 8.8.8.8",""); return {}; };
const deps = { home, platform:"win32", execFile,
  webSearch: async (q)=>{ queries.push(q); return { ok:true, answer:"Keep at least two backup copies on different media, verify the archive opens before deleting originals, and keep one copy off-site.", sourceName:"example.com", sourceUrl:"https://example.com/archive" }; } };
let settingsData = { longMemory:{consent:true,items:[]} };
const server = createKelikDesktopServer(voice,"3.20.73", async(plan)=>executePlan(plan,deps),
  { settings:{load:()=>settingsData,save:(v)=>{settingsData=v;}}, webAnswer });
const url = await listenLocal(server);
const exe = process.env.HOME+"/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({executablePath:exe,headless:true,args:["--no-sandbox"]});
const ctx = await browser.newContext({viewport:{width:1100,height:900},recordVideo:{dir:outDir,size:{width:1100,height:900}}});
const page = await ctx.newPage(); let errors=0;
page.on("pageerror",e=>{errors++;console.log("PAGEERROR",String(e).slice(0,200));});
await page.goto(url,{waitUntil:"domcontentloaded"}); await page.waitForTimeout(1500);
const cases = [
 ["mera naam Zain hai yaad rakho", /yaad|Zain/i],
 ["kya yaad hai", /Zain/i],
 ["meri disk mein kitni jagah khali hai", /disk|jagah|free|GB|MB/i],
 ["Mere PC ki sab se purani 5 files dhoondo, internet par dekho unko safe tareeqe se archive kese karte hain, phir mujhe batao konsi rakhun konsi nahi", /photo-family\.jpg/],
 ["Mere Downloads mein sab se bari 5 files batao, internet par dekho bari files ko safe tareeqe se kese sambhalte hain", /old-setup\.exe/],
 ["mera PC Windows 11 ke liye tayyar hai check karo", /TPM present: True/],
 ["2 minute baad paani peene ka reminder lagao", /reminder|paani/i],
 ["neeli car ki 3d scene banao", /3d|scene|car/i],
 ["meri skills dikhao", /skill/i],
];
let pass=0;
for (const [prompt,rx] of cases) {
  const before = await page.evaluate(()=>document.body.innerText.length);
  const input = page.locator("#typeBox").first();
  await page.keyboard.press("Escape"); await input.fill(prompt); await page.keyboard.press("Enter");
  try {
    await page.waitForFunction((a)=>document.body.innerText.length>a+40, before, {timeout:45000});
    await page.waitForTimeout(3500);
    const text = await page.evaluate(()=>document.body.innerText);
    const ok = rx.test(text.slice(Math.max(0,before-200)));
    console.log(ok?"PASS":"FAIL", prompt.slice(0,60)); if(!ok) console.log("TAIL:", text.slice(-1200));
    if (ok) pass++;
  } catch { console.log("TIMEOUT", prompt.slice(0,60)); }
}
console.log(`sweep ${pass}/${cases.length} errors=${errors} queries=${queries.length}`);
await page.screenshot({path:outDir+"/01-full-qa-sweep.png"});
await ctx.close(); await browser.close(); server.close();
const vids=fs.readdirSync(outDir).filter(f=>f.endsWith(".webm"));
if(vids.length) fs.renameSync(outDir+"/"+vids[vids.length-1], outDir+"/kelik-full-qa-real.webm");
