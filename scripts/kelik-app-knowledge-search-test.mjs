import { _electron } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const outDir="/home/hatch/workspace/your_files/kelik-knowledge-search-2026-12-16";
mkdirSync(outDir,{recursive:true});
const app=await _electron.launch({executablePath:"/home/hatch/workspace/kelik/desktop/node_modules/electron/dist/electron",args:["--no-sandbox","--ignore-certificate-errors","--proxy-server=http://hatch-egress-proxy:3128","/home/hatch/workspace/kelik/desktop"],env:{...process.env,HOME:"/tmp/kelik-home-knowledge4",HTTPS_PROXY:"http://hatch-egress-proxy:3128",HTTP_PROXY:"http://hatch-egress-proxy:3128",NODE_USE_ENV_PROXY:"1",TZ:"Asia/Karachi"},timeout:60000});
const win=await app.firstWindow({timeout:60000});
await win.waitForLoadState("domcontentloaded");
await app.evaluate(({BrowserWindow})=>{const w=BrowserWindow.getAllWindows()[0];w.setSize(1600,1000);w.setPosition(0,0);w.show();w.focus();});
await win.waitForTimeout(4000);
console.log("app ready",await win.title(),win.url());
function xshot(label){try{execFileSync("ffmpeg",["-y","-f","x11grab","-video_size","1600x1000","-i",process.env.DISPLAY||":99","-frames:v","1",`${outDir}/${label}-x11.png`],{stdio:"ignore"});}catch(e){console.log("xshot fail",e.message)}}
const questions=[
 ["01-search-232cr","Why is 232cr trending?"],
 ["02-capital","What is the capital of Pakistan?"],
 ["03-math","What is 2+2?"],
 ["04-who-is-zain","Who is Zain?"],
 ["06-time-now","what is time now"],
 ["05-roman-urdu","Suraj mashriq se kyun nikalta hai? Asaan alfaaz mein batao."],
];
const results=[];
for(const [label,q] of questions){
  const before=await win.evaluate(()=>document.body.innerText).catch(()=>"");
  console.log("\nQ",label,q);
  await win.fill("#typeBox",q); await win.press("#typeBox","Enter");
  const start=Date.now(); let finished=false; let last="";
  while(Date.now()-start<180000){
    await win.waitForTimeout(2000);
    const body=await win.evaluate(()=>document.body.innerText).catch(()=>"");
    last=body;
    const working=/Working\.\.\.|Thinking|Searching/i.test(body.slice(before.length));
    if(Date.now()-start>8000 && !working && body.length>before.length+q.length+5){
      await win.waitForTimeout(3000);
      const b2=await win.evaluate(()=>document.body.innerText).catch(()=>"");
      if(b2===body || !/Working\.\.\./.test(b2.slice(before.length))){finished=true;last=b2;break;}
    }
  }
  await win.evaluate(()=>{const els=[...document.querySelectorAll('*')].filter(e=>e.scrollHeight>e.clientHeight+50);els.forEach(e=>e.scrollTop=e.scrollHeight);window.scrollTo(0,document.body.scrollHeight);}).catch(()=>{});
  await win.waitForTimeout(1500);
  xshot(label);
  await win.screenshot({path:`${outDir}/${label}.png`}).catch(()=>{});
  const answer=last.slice(before.length).trim();
  console.log("FINISHED",finished,"ANSWER:",answer.replace(/\n+/g," | ").slice(-1200));
  results.push({label,q,finished,answer});
  writeFileSync(`${outDir}/results.json`,JSON.stringify(results,null,2));
}
await app.close().catch(()=>{}); process.exit(0);
