import { _electron } from "playwright-core";
import { mkdirSync } from "node:fs";
import { execFileSync, spawn } from "node:child_process";
const outDir="/home/hatch/workspace/your_files/kelik-google-proof-2026-12-16";
mkdirSync(outDir,{recursive:true});
const app=await _electron.launch({executablePath:"/home/hatch/workspace/kelik/desktop/node_modules/electron/dist/electron",args:["--no-sandbox","--ignore-certificate-errors","--proxy-server=http://hatch-egress-proxy:3128","/home/hatch/workspace/kelik/desktop"],env:{...process.env,HOME:"/tmp/kelik-home-google"},timeout:60000});
const win=await app.firstWindow({timeout:60000});
await win.waitForLoadState("domcontentloaded");
await app.evaluate(({BrowserWindow})=>{const w=BrowserWindow.getAllWindows()[0];w.setSize(1600,1000);w.setPosition(0,0);w.show();w.focus();});
await win.waitForTimeout(3000);
console.log("app ready",await win.title(),win.url());
const video=`${outDir}/kelik-app-google-proof.mp4`;
const ff=spawn("ffmpeg",["-y","-f","x11grab","-video_size","1600x1000","-framerate","10","-i",process.env.DISPLAY||":99","-c:v","libx264","-pix_fmt","yuv420p","-preset","veryfast",video],{stdio:["pipe","ignore","ignore"]});
function xshot(label){try{execFileSync("ffmpeg",["-y","-f","x11grab","-video_size","1600x1000","-i",process.env.DISPLAY||":99","-frames:v","1",`${outDir}/kelik-app-google-${label}-x11.png`],{stdio:"ignore"});}catch(e){console.log("xshot fail",e.message)}}
const cmd="Open Google and search best hotel near me";
console.log("CMD",cmd);
await win.fill("#typeBox",cmd); await win.press("#typeBox","Enter");
const start=Date.now(); let last=""; let finished=false;
while(Date.now()-start<180000){
 await win.waitForTimeout(2000);
 const body=await win.evaluate(()=>document.body.innerText).catch(()=>"");
 const tail=body.slice(-1800);
 if(tail!==last){last=tail;console.log("chat tail:",tail.replace(/\n+/g," | ").slice(-700));}
 if(!/Working\.\.\./.test(body)&&Date.now()-start>12000){
   await win.waitForTimeout(4000);
   const b2=await win.evaluate(()=>document.body.innerText).catch(()=>"");
   if(!/Working\.\.\./.test(b2)){finished=true;last=b2.slice(-1800);break;}
 }
}
await win.waitForTimeout(2000); xshot("result");
await win.screenshot({path:`${outDir}/kelik-app-google-result.png`}).catch(()=>{});
console.log("FINISHED",finished); console.log("FINAL TAIL",last.replace(/\n+/g," | ").slice(-900));
try{const guest=await app.evaluate(async({webContents})=>webContents.getAllWebContents().map(wc=>({url:wc.getURL(),title:wc.getTitle(),type:wc.getType()})));console.log("WEBCONTENTS",JSON.stringify(guest));}catch(e){console.log("guest fail",e.message)}
ff.stdin.write("q"); await new Promise(r=>ff.on("exit",r));
console.log("VIDEO",video); await app.close().catch(()=>{}); process.exit(0);
