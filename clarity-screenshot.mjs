import http from "node:http";import {readFile} from "node:fs/promises";import {join,extname} from "node:path";import * as pw from "playwright-core";
const root=new URL("./studio/dist/",import.meta.url).pathname;
const mime={".html":"text/html",".css":"text/css",".js":"text/javascript",".json":"application/json",".png":"image/png",".svg":"image/svg+xml"};
const server=http.createServer(async(req,res)=>{try{let p=decodeURIComponent(new URL(req.url,"http://x").pathname);if(p.endsWith("/"))p+="index.html";const d=await readFile(join(root,p));res.writeHead(200,{"content-type":mime[extname(p)]||"application/octet-stream"});res.end(d)}catch{res.writeHead(404);res.end()}});
await new Promise(r=>server.listen(0,"127.0.0.1",r));const base=`http://127.0.0.1:${server.address().port}/`;
const browser=await pw.chromium.launch();
for(const [id,w,h] of [["desktop",1440,900],["mobile",390,844]]){
 const page=await browser.newPage({viewport:{width:w,height:h}});const errs=[];page.on("pageerror",e=>errs.push(e.message));
 await page.goto(base,{waitUntil:"load"});await page.waitForTimeout(1500);
 await page.screenshot({path:`/home/hatch/workspace/your_files/kelik-studio-clear-${id}.png`});
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
 console.log(id,"overflow",overflow,"errors",errs);
 if(id==="desktop"){await page.locator('[data-nav="builder"]').first().click();await page.waitForTimeout(1200);await page.screenshot({path:"/home/hatch/workspace/your_files/kelik-builder-fullpage.png"});console.log("builder sidebar visible",await page.locator(".side-nav").isVisible());}
 await page.close();
}
await browser.close();server.close();
