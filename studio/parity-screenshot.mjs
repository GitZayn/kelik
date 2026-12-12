import http from "node:http";
import { readFile, stat, mkdir } from "node:fs/promises";
import { extname, join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as pw from "playwright-core";
const here = dirname(fileURLToPath(import.meta.url));
const MIME={".html":"text/html",".css":"text/css",".js":"text/javascript",".json":"application/json",".png":"image/png",".svg":"image/svg+xml"};
const server=http.createServer(async(req,res)=>{try{let p=decodeURIComponent(new URL(req.url,"http://x").pathname);if(p==="/")p="/index.html";const f=join(here,"dist",p);const d=await readFile(f);res.writeHead(200,{"content-type":MIME[extname(f)]||"application/octet-stream"});res.end(d);}catch{res.writeHead(404);res.end("nf");}});
await new Promise(r=>server.listen(0,r));
const port=server.address().port;
const exe=process.env.CHROMIUM||"/usr/bin/chromium";
let browser;
try{browser=await pw.chromium.launch({executablePath:exe,args:["--no-sandbox"]});}
catch{browser=await pw.chromium.launch({args:["--no-sandbox"]});}
await mkdir(join(here,"screenshots/hosted-parity"),{recursive:true});
const tabs=["diagnostics","qa","deploy","data","pages","themes","shop","database","inbox","settings","source"];
let failures=0;
for(const [label,width,height] of [["desktop",1440,1000],["mobile-390",390,844]]){
  const page=await browser.newPage({viewport:{width,height}});
  const errors=[];page.on("console",m=>{if(m.type()==="error"){const t=m.text();if(!t.includes("ERR_TUNNEL")&&!t.includes("Failed to load resource"))errors.push(t);};});page.on("pageerror",e=>errors.push(String(e)));
  page.on("dialog",async d=>{await d.dismiss();});
  await page.goto(`http://127.0.0.1:${port}/`,{waitUntil:"networkidle"});await page.evaluate(()=>localStorage.clear());await page.reload({waitUntil:"networkidle"});
  await page.waitForTimeout(800);
  await page.screenshot({path:join(here,`screenshots/hosted-parity/builder-${label}.png`)});
  if(width<800){await page.evaluate(()=>document.querySelector('.view-btn[data-view="source"]').click());await page.waitForTimeout(300);}
  for(const tab of tabs){
    await page.evaluate(t=>document.querySelector(`.tab-btn[data-tab="${t}"]`).click(),tab);
    await page.waitForTimeout(350);
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1);
    if(overflow){console.log(`OVERFLOW ${label} ${tab}`);failures++;}
    await page.screenshot({path:join(here,`screenshots/hosted-parity/${tab}-${label}.png`)});
  }
  // exercise: add page, apply theme, select db
  await page.evaluate(()=>document.querySelector('.tab-btn[data-tab="pages"]').click());await page.waitForTimeout(200);
  await page.evaluate(()=>{const f=document.querySelector("#addPageForm");f.title.value="Contact";f.requestSubmit();});await page.waitForTimeout(400);
  const pages=await page.evaluate(()=>document.querySelectorAll("#tab-pages .shop-row").length);
  await page.evaluate(()=>document.querySelector('.tab-btn[data-tab="themes"]').click());await page.waitForTimeout(200);
  const themeCards=await page.evaluate(()=>document.querySelectorAll(".theme-card").length);
  await page.evaluate(()=>document.querySelector('.tab-btn[data-tab="database"]').click());await page.waitForTimeout(200);
  await page.evaluate(()=>document.querySelector('[data-select-db="supabase"]').click());await page.waitForTimeout(300);
  const dbText=await page.evaluate(()=>document.querySelector("#tab-database").textContent.includes("permanent"));
  console.log(label,"pages",pages,"themes",themeCards,"dbPermanent",dbText,"consoleErrors",errors.length,errors.slice(0,3));
  if(errors.length||pages<3||themeCards!==6||!dbText)failures++;
  await page.close();
}
await browser.close();server.close();
console.log(failures?"FAILURES "+failures:"ALL OK");
process.exit(failures?1:0);
