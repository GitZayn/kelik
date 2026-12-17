import { chromium } from "playwright-core";
const exe = process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
for (const [name,path] of [["agent-html","zarvik/site-v2/dist/agent.html"],["agent-index","zarvik/site-v2/dist/agent/index.html"]]) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const errors=[]; page.on("pageerror",e=>errors.push(String(e).slice(0,160)));
  await page.goto("file://"+process.env.HOME+"/workspace/"+path,{waitUntil:"domcontentloaded"});
  await page.waitForTimeout(1000);
  await page.evaluate(()=>window.kelikOpenGames());
  await page.waitForTimeout(600);
  const info = await page.evaluate(()=>{
    const gs=document.getElementById("gameScreen");
    const btns=[...document.querySelectorAll("#gameBoard [data-move^='start:']")];
    return {count:btns.length, labels:btns.map(b=>b.innerText.split("\n")[0]),
      subs:btns.map(b=>b.innerText.split("\n")[1]||""),
      scrollH:gs.scrollHeight, clientH:gs.clientHeight, overflowX:document.documentElement.scrollWidth-document.documentElement.clientWidth,
      status:document.getElementById("gameStatus").innerText};
  });
  console.log(name, JSON.stringify(info), "errors", errors);
  await page.screenshot({path:process.env.HOME+`/workspace/your_files/kelik-mobile-games-fix/${name}-390-top.png`});
  await page.evaluate(()=>{const gs=document.getElementById("gameScreen");gs.scrollTop=gs.scrollHeight});
  await page.waitForTimeout(400);
  const bottom = await page.evaluate(()=>{const gs=document.getElementById("gameScreen");const last=[...document.querySelectorAll("#gameBoard [data-move^='start:']")].pop();const r=last.getBoundingClientRect();return {scrollTop:gs.scrollTop,lastBottom:r.bottom,lastText:last.innerText}});
  console.log(name,"bottom",JSON.stringify(bottom));
  await page.screenshot({path:process.env.HOME+`/workspace/your_files/kelik-mobile-games-fix/${name}-390-bottom.png`});
  await page.close();
}
await browser.close();
