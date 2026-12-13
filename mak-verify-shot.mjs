import {createServer} from "node:http";import{readFile}from"node:fs/promises";import{join,extname}from"node:path";import{chromium}from"playwright-core";
const root="/home/hatch/workspace/mak-kelik-studio-test/dist";
const mime={".html":"text/html",".css":"text/css",".js":"text/javascript",".jpg":"image/jpeg",".png":"image/png",".avif":"image/avif",".webp":"image/webp",".svg":"image/svg+xml",".json":"application/json"};
const srv=createServer(async(req,res)=>{try{let p=decodeURIComponent(req.url.split("?")[0]);if(p.endsWith("/"))p+="index.html";const d=await readFile(join(root,p));res.writeHead(200,{"content-type":mime[extname(p)]||"application/octet-stream"});res.end(d)}catch{res.writeHead(404);res.end()}});
await new Promise(r=>srv.listen(0,"127.0.0.1",r));const port=srv.address().port;
const b=await chromium.launch({executablePath:"/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",args:["--no-sandbox"]});
const ctx=await b.newContext({viewport:{width:1440,height:1000}});const page=await ctx.newPage();
await page.goto(`http://127.0.0.1:${port}/index.html`);await page.waitForTimeout(800);
const m=await page.evaluate(()=>{const q=s=>document.querySelector(s);const hero=q(".k-fullbleed");const fb=q('header a[aria-label="Facebook"]');const prices=[...document.querySelectorAll("p")].find(e=>e.textContent.includes("Transparent pricing"));return{hero:{x:hero.getBoundingClientRect().x,w:hero.getBoundingClientRect().width},fb:{x:fb.getBoundingClientRect().x,w:fb.getBoundingClientRect().width,visible:fb.getBoundingClientRect().width>0},pricesAlign:getComputedStyle(prices).textAlign,reviews:[...document.querySelectorAll("p")].filter(e=>/Husnain|abbie|Mamora/.test(e.textContent)).map(e=>e.textContent),options:[...document.querySelectorAll("select")].map(s=>[...s.options].map(o=>o.text)),footer:[...document.querySelectorAll("footer a")].map(a=>[a.textContent.trim(),a.getAttribute("href")])}});
console.log(JSON.stringify(m,null,1));
for(const [name,txt] of [["prices","Our Prices"],["reviews","Customer Reviews"],["footer","Quick Links"]]){
 await page.evaluate(t=>{const e=[...document.querySelectorAll("h2,h3")].find(x=>x.textContent.trim()===t);e.scrollIntoView()},txt);
 await page.waitForTimeout(400);await page.screenshot({path:`/home/hatch/workspace/your_files/mak-exact-${name}.png`});}
await b.close();srv.close();
