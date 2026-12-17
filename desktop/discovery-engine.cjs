"use strict";
/** Mini Discovery Engine (Kelik desktop, lightweight JS port).
 * Deterministic, offline, no LLM. Every finding traces to imported
 * document ids. Hypotheses are untested, never "discoveries".
 * Store: ~/.kelik/research.json (local only). TXT/CSV/JSON + pasted
 * text; PDF/DOCX are in the standalone Python engine. */
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),crypto=require("node:crypto");
const STOP=new Set("the a an and or of to in is are was were for on with as by at from this that it be has have had not but".split(" "));
const tokens=t=>[...String(t).toLowerCase().matchAll(/[a-z][a-z-]{2,}/g)].map(m=>m[0]).filter(w=>!STOP.has(w));
function storeFile(){const dir=process.env.KELIK_HOME||path.join(os.homedir(),".kelik");fs.mkdirSync(dir,{recursive:true});return path.join(dir,"research.json");}
function load(){try{return JSON.parse(fs.readFileSync(storeFile(),"utf8"));}catch{return{documents:[],nextId:1};}}
function save(s){fs.writeFileSync(storeFile(),JSON.stringify(s));}
function importText(filename,text,collection="Default"){
  const s=load();const hash=crypto.createHash("sha256").update(text).digest("hex");
  const dup=s.documents.find(d=>d.sha256===hash);
  if(dup)return{duplicate:true,document_id:dup.id,filename:dup.filename};
  const chunks=[];for(let i=0;i<text.length;i+=1200)chunks.push(text.slice(i,i+1200));
  const doc={id:s.nextId++,filename,collection,sha256:hash,size:Buffer.byteLength(text),chunks:chunks.map((t,i)=>({page:1,index:i,text:t})),created_at:new Date().toISOString()};
  s.documents.push(doc);save(s);return{duplicate:false,document_id:doc.id,filename,chunks:chunks.length};
}
function importFile(filename,content,collection){
  const ext=filename.split(".").pop().toLowerCase();
  if(ext==="csv"){const lines=content.trim().split(/\r?\n/);const head=lines[0].split(",");
    const text=lines.slice(1).map(l=>l.split(",").map((v,i)=>`${head[i]}=${v}`).join("; ")).join("\n");
    return importText(filename,text,collection);}
  if(ext==="json"){const o=JSON.parse(content);const rows=Array.isArray(o)?o:[o];
    return importText(filename,rows.map(r=>typeof r==="object"?Object.entries(r).map(([k,v])=>`${k}=${v}`).join("; "):String(r)).join("\n"),collection);}
  if(ext==="txt"||ext==="md")return importText(filename,content,collection);
  throw new Error("In Kelik, Research imports TXT, CSV and JSON (or paste text). PDF/DOCX: use the standalone Mini Discovery Engine.");
}
function allChunks(s){return s.documents.flatMap(d=>d.chunks.map(c=>({...c,document_id:d.id,filename:d.filename})));}
function search(query,limit=10){
  const s=load(),chunks=allChunks(s),q=tokens(query);
  const df={};chunks.forEach(c=>new Set(tokens(c.text)).forEach(t=>df[t]=(df[t]||0)+1));
  const idf=t=>Math.log(1+chunks.length/(1+(df[t]||0)));
  return chunks.map(c=>{const tf={};tokens(c.text).forEach(t=>tf[t]=(tf[t]||0)+1);
    const score=q.reduce((a,t)=>a+(tf[t]||0)*idf(t),0);
    return{document_id:c.document_id,filename:c.filename,page:c.page,score:+score.toFixed(3),snippet:c.text.slice(0,300)};})
    .filter(r=>r.score>0).sort((a,b)=>b.score-a.score).slice(0,limit);
}
function numericColumns(s){const cols={};
  for(const c of allChunks(s))for(const m of c.text.matchAll(/([A-Za-z_][\w ]*)=(-?\d+(?:\.\d+)?)/g))
    (cols[m[1].trim()]=cols[m[1].trim()]||[]).push({doc:c.document_id,v:+m[2]});
  return Object.fromEntries(Object.entries(cols).filter(([,v])=>v.length>=4));}
const pearson=(xs,ys)=>{const n=xs.length,mx=xs.reduce((a,b)=>a+b)/n,my=ys.reduce((a,b)=>a+b)/n;
  const den=Math.sqrt(xs.reduce((a,x)=>a+(x-mx)**2,0)*ys.reduce((a,y)=>a+(y-my)**2,0));
  return den?xs.reduce((a,x,i)=>a+(x-mx)*(ys[i]-my),0)/den:0;};
function patterns(){
  const s=load(),chunks=allChunks(s),found=[],pair={},pairDocs={};
  for(const c of chunks){const top=[...new Set(tokens(c.text))].slice(0,20).sort();
    for(let i=0;i<top.length;i++)for(let j=i+1;j<top.length;j++){const k=top[i]+"|"+top[j];
      pair[k]=(pair[k]||0)+1;(pairDocs[k]=pairDocs[k]||new Set()).add(c.document_id);}}
  Object.entries(pair).filter(([,n])=>n>=2).sort((a,b)=>b[1]-a[1]).slice(0,15).forEach(([k,n])=>{
    const[a,b]=k.split("|");found.push({kind:"co-occurrence",title:`'${a}' and '${b}' frequently appear together`,
    detail:`Co-occur in ${n} chunks. Observation only; co-occurrence is not causation.`,
    evidence:{documents:[...pairDocs[k]],chunks:n},confidence:Math.min(0.9,0.3+n*0.1)});});
  const cols=numericColumns(s),names=Object.keys(cols).sort();
  for(let i=0;i<names.length;i++)for(let j=i+1;j<names.length;j++){
    const va=cols[names[i]].map(x=>x.v),vb=cols[names[j]].map(x=>x.v),n=Math.min(va.length,vb.length);
    if(n>=4){const r=pearson(va.slice(0,n),vb.slice(0,n));
      if(Math.abs(r)>=0.5)found.push({kind:"correlation",title:`'${names[i]}' correlates with '${names[j]}' (r=${r.toFixed(2)}, n=${n})`,
      detail:"Statistical correlation only; this does not prove causation.",
      evidence:{documents:[...new Set([...cols[names[i]],...cols[names[j]]].map(x=>x.doc))],r:+r.toFixed(3),n},confidence:Math.min(0.85,Math.abs(r))});}}
  for(const[col,vals]of Object.entries(cols)){const vs=vals.map(x=>x.v),mean=vs.reduce((a,b)=>a+b)/vs.length;
    const sd=Math.sqrt(vs.reduce((a,v)=>a+(v-mean)**2,0)/vs.length)||1;
    vals.forEach(({doc,v})=>{if(Math.abs(v-mean)>2.5*sd)found.push({kind:"outlier",title:`Unusual value in '${col}': ${v}`,
      detail:`Mean ${mean.toFixed(2)}, sd ${sd.toFixed(2)}.`,evidence:{documents:[doc],value:v},confidence:0.7});});}
  return found.sort((a,b)=>b.confidence-a.confidence);
}
function graph(){
  const s=load(),freq={};allChunks(s).forEach(c=>tokens(c.text).forEach(t=>freq[t]=(freq[t]||0)+1));
  const concepts=Object.entries(freq).sort((a,b)=>b[1]-a[1]).slice(0,25).map(([t])=>t);
  const nodes=[...s.documents.map(d=>({id:"doc:"+d.id,label:d.filename,kind:"document"})),
    ...concepts.map(t=>({id:"concept:"+t,label:t,kind:"concept"}))];
  const edges=[],seen=new Set();
  for(const c of allChunks(s))for(const t of new Set(tokens(c.text)))
    if(concepts.includes(t)){const k=c.document_id+"|"+t;if(!seen.has(k)){seen.add(k);
      edges.push({source:"doc:"+c.document_id,target:"concept:"+t,kind:"mentions",inferred:false,evidence:"page "+c.page});}}
  return{nodes,edges};
}
function hypotheses(){
  return patterns().slice(0,10).filter(p=>p.evidence.documents?.length).map(p=>({
    title:"Hypothesis (untested): "+p.title,
    explanation:`Based on observed ${p.kind}: ${p.detail} This is a testable hypothesis, not a discovery.`,
    evidence:p.evidence,sources:p.evidence.documents,
    confidence:Math.min(0.8,+(p.confidence*0.8).toFixed(2)),
    confidence_method:"Pattern strength scaled down (x0.8, cap 0.8) because untested.",
    alternatives:"Confounding variables, small sample, vocabulary artefacts, or chance.",
    limitations:"Derived only from imported documents; no external validation yet.",
    validation_experiment:"Collect independent data, pre-register the prediction, test with correlation/regression and a control."}));
}
function experiment(kind,params={}){
  const cols=numericColumns(load());
  if(kind==="simulation"){let seed=42;const rnd=()=>{seed=(seed*1103515245+12345)%2147483648;return seed/2147483648;};
    const trials=Math.min(params.trials||1000,100000),p=params.p??0.5;let hits=0;
    for(let i=0;i<trials;i++)if(rnd()<p)hits++;
    return{kind,result:{trials,p,observed_rate:+(hits/trials).toFixed(4),seed:42},methodology:"Seeded Monte Carlo (reproducible, capped)."};}
  const a=params.a,b=params.b;
  if(!cols[a]||(kind!=="summary"&&kind!=="compare"&&!cols[b]))
    throw new Error("numeric columns available: "+Object.keys(cols).join(", "));
  const va=cols[a].map(x=>x.v);
  if(kind==="summary"){const vs=[...va].sort((x,y)=>x-y),mean=va.reduce((x,y)=>x+y)/va.length;
    return{kind,result:{column:a,n:va.length,mean:+mean.toFixed(3),median:vs[vs.length>>1],min:vs[0],max:vs[vs.length-1]},methodology:"Descriptive statistics."};}
  const vb=cols[b].map(x=>x.v),n=Math.min(va.length,vb.length);
  if(kind==="correlation")return{kind,result:{a,b,n,pearson_r:+pearson(va.slice(0,n),vb.slice(0,n)).toFixed(4)},methodology:"Pearson correlation. Correlation is not causation."};
  if(kind==="regression"){const xs=va.slice(0,n),ys=vb.slice(0,n),mx=xs.reduce((x,y)=>x+y)/n,my=ys.reduce((x,y)=>x+y)/n;
    const slope=xs.reduce((s,x,i)=>s+(x-mx)*(ys[i]-my),0)/(xs.reduce((s,x)=>s+(x-mx)**2,0)||1);
    return{kind,result:{a,b,n,slope:+slope.toFixed(4),intercept:+(my-slope*mx).toFixed(4),r:+pearson(xs,ys).toFixed(4)},methodology:"Ordinary least squares."};}
  throw new Error("kind must be correlation|regression|summary|simulation");
}
function report(question="What patterns exist in the imported knowledge?"){
  return{question,patterns:patterns(),hypotheses:hypotheses(),
  confidence_and_limitations:"Patterns are observations. Hypotheses are untested. Correlation is not causation. Evidence traces to imported document ids.",
  recommended_next:["Validate top hypothesis on independent data","Import more sources","Review contradictions manually"]};
}
function stats(){const s=load();return{documents:s.documents.length,chunks:allChunks(s).length,
  documents_list:s.documents.map(d=>({id:d.id,filename:d.filename,collection:d.collection,size:d.size}))};}
/** Chat command handler. English UI; reply language follows user. */
function handleResearchCommand(text){
  const t=String(text||"").trim(),low=t.toLowerCase();
  const urdu=/\b(karo|batao|dikhao|kholo|mein|hai|kya)\b/.test(low);
  const R=(en,ur)=>urdu?ur:en;
  if(/^(research|discovery)( tab)? (kholo|open)|open research/.test(low))
    return{kind:"research",action:"open",reply:R("Opening Research — import documents, search, find patterns and hypotheses with sources.","Research khol raha hun — documents import karo, search, pattern aur hypothesis source ke sath milenge.")};
  let m=low.match(/research (?:mein )?(?:search|dhoondo|talash)[: ]+(.+)/)||low.match(/search research[: ]+(.+)/);
  if(m){const r=search(m[1]);return{kind:"research",action:"search",results:r,
    reply:r.length?R(`Found in: ${r.map(x=>x.filename+" p."+x.page).join(", ")}`,`Mil gaya: ${r.map(x=>x.filename+" p."+x.page).join(", ")}`)
    :R("Nothing found in imported research documents.","Import kiye documents mein kuch nahi mila.")};}
  if(/research.*(pattern|patterns)|pattern.*(dikhao|show|discover)/.test(low)){const p=patterns();
    return{kind:"research",action:"patterns",results:p,reply:p.length?p.slice(0,5).map(x=>x.title).join("\n"):R("No patterns yet — import documents first.","Abhi pattern nahi — pehle documents import karo.")};}
  if(/hypothes/.test(low)){const h=hypotheses();
    return{kind:"research",action:"hypotheses",results:h,reply:h.length?h.slice(0,3).map(x=>x.title).join("\n")+R("\n(Untested hypotheses, not discoveries.)","\n(Ye untested hypothesis hain, discovery nahi.)"):R("No hypotheses yet — import documents first.","Abhi hypothesis nahi — pehle documents import karo.")};}
  if(/research.*report|report.*research/.test(low)){const r=report();
    return{kind:"research",action:"report",results:r,reply:R(`Report ready: ${r.patterns.length} patterns, ${r.hypotheses.length} untested hypotheses, all with sources. Open Research tab to export.`,`Report tayyar: ${r.patterns.length} pattern, ${r.hypotheses.length} untested hypothesis, sab source ke sath. Export ke liye Research tab kholo.`)};}
  return null;
}
module.exports={importText,importFile,search,patterns,graph,hypotheses,experiment,report,stats,handleResearchCommand};
