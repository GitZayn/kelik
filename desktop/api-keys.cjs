"use strict";
/** Kelik API keys: generated in Settings, shown once, stored
 * hashed locally only (scrypt+salt) in ~/.kelik/api-keys.json.
 * Plain key never saved/logged/returned again. */
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),crypto=require("node:crypto");
const SCOPES=["chat","tasks"];
function storePath(){const dir=process.env.KELIK_HOME||path.join(os.homedir(),".kelik");return path.join(dir,"api-keys.json");}
function load(){try{const d=JSON.parse(fs.readFileSync(storePath(),"utf8"));return Array.isArray(d.keys)?d:{keys:[]};}catch{return{keys:[]};}}
function save(d){const p=storePath();fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,JSON.stringify(d,null,2),{mode:0o600});}
function pub(k){return{id:k.id,name:k.name,scopes:k.scopes,createdAt:k.createdAt,lastUsedAt:k.lastUsedAt||null,revokedAt:k.revokedAt||null,hint:"••••"+k.last4};}
function create({name,scopes}={}){
  const cleanScopes=[...new Set((Array.isArray(scopes)&&scopes.length?scopes:["chat"]).filter(s=>SCOPES.includes(s)))];
  if(!cleanScopes.length)throw new Error("Choose chat or tasks access.");
  const plain="kelik_live_"+crypto.randomBytes(24).toString("base64url");
  const salt=crypto.randomBytes(16).toString("hex");
  const rec={id:crypto.randomUUID(),name:String(name||"My key").slice(0,60),scopes:cleanScopes,
    salt,hash:crypto.scryptSync(plain,salt,32).toString("hex"),last4:plain.slice(-4),
    createdAt:new Date().toISOString(),lastUsedAt:null,revokedAt:null};
  const d=load();d.keys.push(rec);save(d);
  return{key:plain,...pub(rec)}; // plain shown once only
}
function list(){return load().keys.map(pub);}
function revoke(id){const d=load();const k=d.keys.find(x=>x.id===id);if(!k)return{ok:false,error:"Key not found."};
  if(!k.revokedAt){k.revokedAt=new Date().toISOString();save(d);}return{ok:true,key:pub(k)};}
function verify(plain,scope){
  if(!plain||typeof plain!=="string")return null;
  const d=load();
  for(const k of d.keys){if(k.revokedAt||(scope&&!k.scopes.includes(scope)))continue;
    const got=crypto.scryptSync(plain,k.salt,32);
    if(crypto.timingSafeEqual(got,Buffer.from(k.hash,"hex"))){
      k.lastUsedAt=new Date().toISOString();save(d);return pub(k);}}
  return null;
}
module.exports={create,list,revoke,verify,SCOPES,storePath};
