import fs from "node:fs";
const before={firstPartialMs:600,partialEveryMs:700,endpointMs:1200,firstTtsChars:220};
const after={firstPartialMs:450,partialEveryMs:550,endpointMs:1200,firstTtsChars:120};
// CPU/RAM of the pure helpers + WAV downsample shape used by UI.
const {provisionalIntent,splitSpeakSegments,percentile}=await import("../dist/agent/voice-latency.js");
const samples=["Vercel kholo","Pasoori chalao","website banao Karachi Biryani House","delete this file","kya haal hai","open GitHub and tell me latest release"];
function bench(fn,n=20000){const t=[];const cpu0=process.cpuUsage();const start=performance.now();for(let i=0;i<n;i++){const a=performance.now();fn(samples[i%samples.length]);t.push(performance.now()-a)}const cpu=process.cpuUsage(cpu0);return{ms:+(performance.now()-start).toFixed(2),p50:+percentile(t,50).toFixed(4),p95:+percentile(t,95).toFixed(4),cpuMs:+((cpu.user+cpu.system)/1000).toFixed(2),rssMb:+(process.memoryUsage().rss/1048576).toFixed(1)}}
const report={generatedAt:new Date().toISOString(),honesty:"Sandbox helper benchmark only; real mic/Whisper/TTS latency must be measured on Zain Windows PC. No real-time claim from this file.",before,after,delta:{firstPartialMs:after.firstPartialMs-before.firstPartialMs,partialEveryMs:after.partialEveryMs-before.partialEveryMs,firstTtsChars:after.firstTtsChars-before.firstTtsChars},earlyIntent:bench(provisionalIntent),ttsSegment:bench(s=>splitSpeakSegments(s.repeat(8))),cases:samples.map(s=>({s,...provisionalIntent(s)}))};
fs.mkdirSync(new URL("../docs/",import.meta.url),{recursive:true});
fs.writeFileSync(new URL("../docs/voice-latency-benchmark.json",import.meta.url),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
