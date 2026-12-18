import fs from "node:fs";
// Before = 3.20.74 as Zain tested it (partials 350/450ms, endpoint
// 500-1200ms, pre-transcribe 250ms, but every partial/final ran
// base.en with the default 1500-frame encoder context).
// After = partials 250/350ms, endpoint 400-1100ms, pre-transcribe
// 150ms, audio_ctx sized to the utterance, token timestamps off.
const before={firstPartialMs:350,partialEveryMs:450,endpointCommandMs:500,endpointShortMs:650,endpointDefaultMs:850,endpointConnectorMs:1200,preTranscribeSilenceMs:250,audioCtx:1500,firstTtsChars:120};
const {provisionalIntent,splitSpeakSegments,percentile,endpointMsFor,VOICE_LATENCY}=await import("../dist/agent/voice-latency.js");
const {audioCtxForWav}=await import("../dist/agent/whisper.js");
const {parseVoiceIntent}=await import("../dist/agent/voice-interface.js");
const after={firstPartialMs:VOICE_LATENCY.firstPartialMs,partialEveryMs:VOICE_LATENCY.partialEveryMs,endpointCommandMs:VOICE_LATENCY.endpointCommandMs,endpointShortMs:VOICE_LATENCY.endpointShortMs,endpointDefaultMs:VOICE_LATENCY.endpointDefaultMs,endpointConnectorMs:VOICE_LATENCY.endpointConnectorMs,preTranscribeSilenceMs:VOICE_LATENCY.preTranscribeSilenceMs,audioCtx:"sized to utterance (256 for <=3s)",firstTtsChars:VOICE_LATENCY.firstTtsChunkChars};
const samples=["Vercel kholo","Pasoori chalao","website banao Karachi Biryani House","delete this file","kya haal hai","open GitHub and tell me latest release"];
function bench(fn,n=20000){const t=[];const cpu0=process.cpuUsage();const start=performance.now();for(let i=0;i<n;i++){const a=performance.now();fn(samples[i%samples.length]);t.push(performance.now()-a)}const cpu=process.cpuUsage(cpu0);return{ms:+(performance.now()-start).toFixed(2),p50:+percentile(t,50).toFixed(4),p95:+percentile(t,95).toFixed(4),cpuMs:+((cpu.user+cpu.system)/1000).toFixed(2),rssMb:+(process.memoryUsage().rss/1048576).toFixed(1)}}
// Modelled understanding latency after speech ends. Whisper time is
// an ASSUMED PC value (labelled, three scenarios), not measured here.
const cases=[["YouTube kholo",900,500],["Pasoori chalao",1100,500],["awaz bohat tez hai",1300,500],["open GitHub and tell me latest release",2200,850],["Vercel kholo aur",1400,1200],["kya haal hai",900,650],["mere chrome main youtube py song chal raha hai wo mute kardo",2800,850]];
const modelled={};
for(const whisper of [400,800,1200]){
  const b=cases.reduce((a,c)=>a+Math.max(c[2],250+whisper),0)/cases.length;
  // Modelled: encoder is ~70% of Whisper time and scales with
  // audio_ctx/1500; decoder/prompt the rest. Assumption labelled.
  const eff=(c)=>whisper*(0.3+0.7*audioCtxForWav(Buffer.alloc(44+c[1]*32))/1500);
  const a2=cases.reduce((a,c)=>a+Math.max(endpointMsFor(c[0],c[1]),VOICE_LATENCY.preTranscribeSilenceMs+eff(c)),0)/cases.length;
  modelled["whisper"+whisper+"ms"]={beforeAvgMs:Math.round(b),afterAvgMs:Math.round(a2),savedMs:Math.round(b-a2)};
}
const report={generatedAt:new Date().toISOString(),honesty:"Sandbox helper + modelled benchmark only; Whisper ms are assumed scenarios, real mic/Whisper/TTS latency must be measured on Zain Windows PC. No real-time claim from this file.",before,after,modelledAfterSpeechEnd:modelled,earlyIntent:bench(provisionalIntent),miniRoutingParse:bench(parseVoiceIntent,3000),ttsSegment:bench(s=>splitSpeakSegments(s.repeat(8))),cases:samples.map(s=>({s,...provisionalIntent(s)}))};
fs.mkdirSync(new URL("../docs/",import.meta.url),{recursive:true});
fs.writeFileSync(new URL("../docs/voice-latency-benchmark.json",import.meta.url),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
