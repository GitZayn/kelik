import { chromium } from "playwright-core";
import { createServer } from "node:http"; import { readFile } from "node:fs/promises"; import { join, extname } from "node:path";
const root="/home/hatch/workspace/mak-kelik-studio-test/dist";
const mime={".html":"text/html",".jpg":"image/jpeg",".png":"image/png",".avif":"image/avif",".webp":"image/webp"};
const srv=createServer(async(req,res)=>{try{let p=req.url.split("?")[0];const d=await readFile(join(root,p));res.writeHead(200,{"content-type":mime[extname(p)]||"text/html"});res.end(d)}catch{res.writeHead(404);res.end()}});
await new Promise(r=>srv.listen(0,"127.0.0.1",r)); const port=srv.address().port;
const b=await chromium.launch({executablePath:"/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",args:["--no-sandbox"]});
for(const w of [390,1440]){const ctx=await b.newContext({viewport:{width:w,height:900}});const pg=await ctx.newPage();
await pg.goto(`http://127.0.0.1:${port}/index.html`); await pg.waitForTimeout(400);
console.log(w, await pg.evaluate(()=>{const q=s=>document.querySelector(s);const r=e=>e?{x:Math.round(e.getBoundingClientRect().x),y:Math.round(e.getBoundingClientRect().y),w:Math.round(e.getBoundingClientRect().width),h:Math.round(e.getBoundingClientRect().height)}:null;
return {header:r(q("header")),wrap:r(q("header .wrap")),cols:r(q("header .cols")),colsStyle:getComputedStyle(q("header .cols")).gridTemplateColumns,logo:r(q("header img")),logoNat:[q("header img").naturalWidth,q("header img").naturalHeight],mnavB:r(q(".k-mnav-b")),socNav:r(q('nav[aria-label="Social"]')),carH:[...document.querySelectorAll(".car")].map(e=>Math.round(e.getBoundingClientRect().height))}}));
await ctx.close();}
await b.close();srv.close();
