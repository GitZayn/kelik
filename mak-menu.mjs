
import { chromium } from "playwright-core";
import { createServer } from "node:http"; import { readFile } from "node:fs/promises"; import { join, extname } from "node:path";
const root="/home/hatch/workspace/mak-kelik-studio-test/dist";
const mime={".html":"text/html",".jpg":"image/jpeg",".png":"image/png",".avif":"image/avif",".webp":"image/webp"};
const srv=createServer(async(req,res)=>{try{let p=req.url.split("?")[0];const d=await readFile(join(root,p));res.writeHead(200,{"content-type":mime[extname(p)]||"text/html"});res.end(d)}catch{res.writeHead(404);res.end()}});
await new Promise(r=>srv.listen(0,"127.0.0.1",r)); const port=srv.address().port;
const b=await chromium.launch({executablePath:"/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",args:["--no-sandbox"]});
const ctx=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
const pg=await ctx.newPage(); await pg.goto(`http://127.0.0.1:${port}/index.html`); await pg.waitForTimeout(500);
await pg.click(".k-mnav-b"); await pg.waitForTimeout(400);
await pg.screenshot({path:"/home/hatch/workspace/mak-kelik-studio-test/screenshots/index-mobile-menu.png"});
console.log(await pg.evaluate(()=>{const n=document.querySelector("nav.k-mnav");const r=n.getBoundingClientRect();return {display:getComputedStyle(n).display,x:r.x,w:r.width,h:r.height}}));
await b.close();srv.close();
