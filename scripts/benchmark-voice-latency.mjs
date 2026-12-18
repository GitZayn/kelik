import fs from "node:fs";
// Before = 3.20.73 as Zain tested it (endpoint 1000-1500ms, then a
// full final transcription queued behind any in-flight partial).
// After = tuned endpoint + pre-transcribe at 250ms silence, so
// Whisper runs inside the endpoint wait and the final reuses it.
const before={firstPartialMs:450,partialEveryMs:550,endpointShortMs:1000,endpointDefaultMs:1200,endpointConnectorMs:1500,preTranscribeSilenceMs:null,firstTtsChars:120};
const {provisionalIntent,splitSpeakSegments,percentile,endpointMsFor,VOICE_LATENCY}=await import("../dist/agent/voice-latency.js");
const {parseVoiceIntent}=await import("../dist/agent/voice-interface.js");
const after={firstPartialMs:VOICE_LATENCY.firstPartialMs,partialEveryMs:VOICE_LATENCY.partialEveryMs,endpointCommandMs:VOICE_LATENCY.endpointCommandMs,endpointShortMs:VOICE_LATENCY.endpointShortMs,endpointDefaultMs:VOICE_LATENCY.endpointDefaultMs,endpointConnectorMs:VOICE_LATENCY.endpointConnectorMs,preTranscribeSilenceMs:VOICE_LATENCY.preTranscribeSilenceMs,firstTtsChars:VOICE_LATENCY.firstTtsChunkChars};
const samples=["Vercel kholo","Pasoori chalao","website banao Karachi Biryani House","delete this file","kya haal hai","open GitHub and tell me latest release"];
function bench(fn,n=20000){const t=[];const cpu0=process.cpuUsage();const start=performance.now();for(let i=0;i<n;i++){const a=performance.now();fn(samples[i%samples.length]);t.push(performance.now()-a)}const cpu=process.cpuUsage(cpu0);return{ms:+(performance.now()-start).toFixed(2),p50:+percentile(t,50).toFixed(4),p95:+percentile(t,95).toFixed(4),cpuMs:+((cpu.user+cpu.system)/1000).toFixed(2),rssMb:+(process.memoryUsage().rss/1048576).toFixed(1)}}
// Modelled understanding latency after speech ends. Whisper time is
// an ASSUMED PC value (labelled, three scenarios), not measured here.
const cases=[["YouTube kholo",900,1000],["Pasoori chalao",1100,1000],["awaz bohat tez hai",1300,1000],["open GitHub and tell me latest release",2200,1200],["Vercel kholo aur",1400,1500],["kya haal hai",900,1000],["mere chrome main youtube py song chal raha hai wo mute kardo",2800,1200]];
const modelled={};
for(const whisper of [400,800,1200]){
  const b=cases.reduce((a,c)=>a+c[2]+whisper,0)/cases.length;
  const a2=cases.reduce((a,c)=>a+Math.max(endpointMsFor(c[0],c[1]),VOICE_LATENCY.preTranscribeSilenceMs+whisper),0)/cases.length;
  modelled["whisper"+whisper+"ms"]={beforeAvgMs:Math.round(b),afterAvgMs:Math.round(a2),savedMs:Math.round(b-a2)};
}
const report={generatedAt:new Date().toISOString(),honesty:"Sandbox helper + modelled benchmark only; Whisper ms are assumed scenarios, real mic/Whisper/TTS latency must be measured on Zain Windows PC. No real-time claim from this file.",before,after,modelledAfterSpeechEnd:modelled,earlyIntent:bench(provisionalIntent),miniRoutingParse:bench(parseVoiceIntent,3000),ttsSegment:bench(s=>splitSpeakSegments(s.repeat(8))),cases:samples.map(s=>({s,...provisionalIntent(s)}))};
fs.mkdirSync(new URL("../docs/",import.meta.url),{recursive:true});
fs.writeFileSync(new URL("../docs/voice-latency-benchmark.json",import.meta.url),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
