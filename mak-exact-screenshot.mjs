import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname } from "node:path";
import { chromium } from "playwright-core";
const root = process.argv[2] || "/home/hatch/workspace/mak-kelik-studio-test/dist";
const out = process.argv[3] || "/home/hatch/workspace/mak-kelik-studio-test/screenshots";
mkdirSync(out,{recursive:true});
const mime={".html":"text/html",".css":"text/css",".js":"text/javascript",".jpg":"image/jpeg",".png":"image/png",".avif":"image/avif",".webp":"image/webp",".svg":"image/svg+xml",".json":"application/json"};
const srv=createServer(async(req,res)=>{try{let p=decodeURIComponent(req.url.split("?")[0]);if(p.endsWith("/"))p+="index.html";const f=join(root,p);const d=await readFile(f);res.writeHead(200,{"content-type":mime[extname(f)]||"application/octet-stream"});res.end(d);}catch{res.writeHead(404);res.end("nf");}});
await new Promise(r=>srv.listen(0,"127.0.0.1",r));
const port=srv.address().port;
const browser=await chromium.launch({executablePath:"/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",args:["--no-sandbox"]});
const pages=["index","about","prices","services","contact"];
for(const [name,w,h,mobile] of [["desktop",1440,1000,false],["mobile",390,844,true]]){
  const ctx=await browser.newContext({viewport:{width:w,height:h},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1});
  const page=await ctx.newPage();
  const errors=[];
  page.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
  page.on("pageerror",e=>errors.push(String(e)));
  for(const p of pages){
    await page.goto(`http://127.0.0.1:${port}/${p}.html`,{waitUntil:"networkidle"}).catch(()=>{});
    await page.waitForTimeout(600);
    const metrics=await page.evaluate(()=>({sw:document.documentElement.scrollWidth,iw:innerWidth,sh:document.documentElement.scrollHeight,title:document.title,
      overflow:[...document.querySelectorAll("*")].filter(e=>e.getBoundingClientRect().right>innerWidth+2).slice(0,8).map(e=>e.tagName+"."+(e.className||"").toString().slice(0,60)+" r="+Math.round(e.getBoundingClientRect().right))}));
    console.log(name,p,JSON.stringify(metrics));
    await page.screenshot({path:`${out}/${p}-${name}.png`});
    await page.screenshot({path:`${out}/${p}-${name}-full.png`,fullPage:true});
  }
  console.log(name,"consoleErrors",JSON.stringify(errors.slice(0,20)));
  await ctx.close();
}
await browser.close(); srv.close();
