/**
 * Kelik local login (Zain rule): accounts live ONLY on the
 * user's own PC, or in the user's own database for a website
 * Studio (see studio/studio-logins.ts). There is no Kelik /
 * Zee Developers central database, no central account, and
 * therefore no central password reset — recovery is a one-time
 * code shown once at setup, kept hashed on this PC only.
 * Passwords: scrypt hashes only, never plaintext, never sent
 * anywhere. The profile file is written 0600 in userData.
 */
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { hashPassword, passwordProblem, verifyPassword, LoginLimiter, SessionStore, type AuthRecord } from "../editor/auth.js";
import { kelikMascotSvg } from "./mascot.js";

export interface LocalProfile extends AuthRecord {
  displayName: string;
  recoveryHash?: string;
  recoverySalt?: string;
  recoveryUsedAt?: string;
}
export interface LocalLoginState { profile: LocalProfile | null; lockEnabled: boolean; }

export const LOGIN_PRIVACY =
  "Log in with your Kelik account. Your password is stored hashed, never as plain text.";

export function newRecoveryCode(): string {
  return randomBytes(10).toString("hex").toUpperCase().replace(/(.{4})/g, "$1-").replace(/-$/, "");
}

export class LocalLoginStore {
  private limiter = new LoginLimiter();
  readonly sessions = new SessionStore();
  constructor(private file: string) {}
  load(): LocalLoginState {
    try {
      if (existsSync(this.file)) {
        const p = JSON.parse(readFileSync(this.file, "utf8"));
        if (p && typeof p === "object") return { profile: p.profile ?? null, lockEnabled: Boolean(p.lockEnabled) };
      }
    } catch {}
    return { profile: null, lockEnabled: false };
  }
  private save(state: LocalLoginState): void {
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, JSON.stringify(state, null, 2), { mode: 0o600 });
  }
  status() {
    const s = this.load();
    return { hasProfile: Boolean(s.profile), lockEnabled: s.lockEnabled, displayName: s.profile?.displayName ?? "", username: s.profile?.username ?? "", privacy: LOGIN_PRIVACY };
  }
  create(input: { username: string; displayName?: string; password: string; lockEnabled?: boolean }) {
    if (this.load().profile) throw new Error("A local profile already exists on this PC. Log in, or recover it with your recovery code.");
    const username = input.username.trim();
    if (username.length < 3 || !/^[A-Za-z0-9._@-]+$/.test(username)) throw new Error("Choose a username of at least 3 characters (letters, numbers, dots, underscores, @, hyphens).");
    const problem = passwordProblem(input.password);
    if (problem) throw new Error(problem);
    const { hash, salt } = hashPassword(input.password);
    const recoveryCode = newRecoveryCode();
    const rec = hashPassword(recoveryCode.replace(/-/g, ""));
    const now = new Date().toISOString();
    const profile: LocalProfile = { username, displayName: (input.displayName || username).trim(), hash, salt, totpSecret: "", lastTotpStep: -1, createdAt: now, passwordChangedAt: now, recoveryHash: rec.hash, recoverySalt: rec.salt };
    this.save({ profile, lockEnabled: input.lockEnabled !== false });
    const { token } = this.sessions.create(username);
    return { token, recoveryCode, status: this.status() };
  }
  login(username: string, password: string) {
    const s = this.load();
    if (!s.profile) throw new Error("No local profile on this PC yet. Create one first.");
    const locked = this.limiter.lockedForMs(username);
    if (locked > 0) throw new Error(`Too many wrong tries. Wait ${Math.ceil(locked / 60000)} minute(s) and try again.`);
    const ok = s.profile.username.toLowerCase() === username.trim().toLowerCase() && verifyPassword(password, s.profile);
    if (!ok) { this.limiter.recordFailure(username); throw new Error("That username or password is not right."); }
    this.limiter.recordSuccess(username);
    const { token } = this.sessions.create(s.profile.username);
    return { token, status: this.status() };
  }
  recover(username: string, recoveryCode: string, newPassword: string) {
    const s = this.load();
    const p = s.profile;
    if (!p || p.username.toLowerCase() !== username.trim().toLowerCase() || !p.recoveryHash || !p.recoverySalt || p.recoveryUsedAt)
      throw new Error("That recovery code is not valid on this PC. Kelik keeps no central account, so there is no other reset.");
    const probe: AuthRecord = { ...p, hash: p.recoveryHash, salt: p.recoverySalt };
    if (!verifyPassword(recoveryCode.replace(/[-\s]/g, "").toUpperCase(), probe))
      throw new Error("That recovery code is not valid on this PC. Kelik keeps no central account, so there is no other reset.");
    const problem = passwordProblem(newPassword);
    if (problem) throw new Error(problem);
    const { hash, salt } = hashPassword(newPassword);
    const nextCode = newRecoveryCode();
    const rec = hashPassword(nextCode.replace(/-/g, ""));
    p.hash = hash; p.salt = salt; p.passwordChangedAt = new Date().toISOString();
    p.recoveryHash = rec.hash; p.recoverySalt = rec.salt; delete p.recoveryUsedAt;
    this.save(s);
    this.sessions.destroyAll();
    const { token } = this.sessions.create(p.username);
    return { token, recoveryCode: nextCode, status: this.status() };
  }
  setLock(enabled: boolean) { const s = this.load(); s.lockEnabled = enabled; this.save(s); return this.status(); }
  /** Gate only when a profile exists AND the user turned the lock on. */
  needsLogin(token: string | null): boolean {
    const s = this.load();
    return Boolean(s.profile && s.lockEnabled && !this.sessions.get(token));
  }
}

export function loginHtml(version = ""): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kelik login ${version}</title>
<style>*{box-sizing:border-box;scrollbar-width:thin;scrollbar-color:#d8b98f #fff6ea}::-webkit-scrollbar{width:10px}::-webkit-scrollbar-track{background:#fff6ea}::-webkit-scrollbar-thumb{background:#d8b98f;border-radius:999px;border:2px solid #fff6ea}body{color-scheme:light;font-family:ui-rounded,system-ui,-apple-system,"Segoe UI",sans-serif;background:#fff6ea;color:#17352b;margin:0;display:grid;place-items:center;min-height:100vh;padding:24px 0}main{width:min(420px,92vw);background:#fffdf8;border:1px solid #f0ddc2;border-radius:20px;padding:24px;box-shadow:0 18px 50px rgba(23,53,43,.14)}h1{margin:0 0 6px;font-size:26px;text-align:center}p{color:#52665a;line-height:1.5;text-align:center}label{display:block;margin:14px 0 6px;font-weight:600;font-size:14px}[hidden]{display:none!important}input{width:100%;box-sizing:border-box;padding:12px;border-radius:10px;border:1px solid #f0ddc2;background:#fff6ea;color:#17352b;font-size:16px}input::placeholder{color:#6f7d72}input:focus-visible{outline:3px solid #e85d3d;outline-offset:2px}button{width:100%;margin-top:16px;padding:12px;border:0;border-radius:12px;background:#e85d3d;color:#fff;font-size:15px;font-weight:700;cursor:pointer}button:focus-visible{outline:3px solid #17352b;outline-offset:2px}.ghost{background:#ffedd6;border:1px solid #f0ddc2;color:#17352b}.tabs{display:flex;gap:8px}.tabs button{flex:1;background:#ffedd6;border:1px solid #f0ddc2;color:#17352b}.tabs button.on{background:#e85d3d;border-color:#e85d3d;color:#fff}#msg{white-space:pre-wrap;color:#b23a1f;font-weight:600}.login-mascot{width:168px;height:168px;display:block;margin:0 auto 4px}.login-mascot .rings,.login-mascot .think-dots,.login-mascot .mouth-bars{opacity:0}.login-mascot .ant-ball{fill:#ff7a59}@media(max-width:480px){.login-mascot{width:128px;height:128px}main{padding:20px}}</style></head>
<body><main>${kelikMascotSvg('class="login-mascot"')}<h1>Kelik login</h1><p>${LOGIN_PRIVACY}</p><p id="msg" role="status"></p>
<div class="tabs"><button id="tabLogin" class="on" type="button">Log in</button><button id="tabCreate" type="button">Create account</button></div>
<label id="nameWrap" hidden>Your name<input id="n" autocomplete="name"></label>
<label>Email<input id="u" type="email" autocomplete="email"></label>
<label>Password<input id="p" type="password" autocomplete="current-password"></label>
<button id="go">Log in</button>
<button id="forgot" class="ghost" type="button">Forgot password?</button>
<div id="verifyBox" hidden>
<label>Verification code<input id="vc" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6-digit code from your email"></label>
<button id="verifyGo" type="button">Verify code</button>
<button id="resendGo" class="ghost" type="button">Resend code</button>
</div>
<div id="resetBox" hidden>
<label>Reset code<input id="rc" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6-digit reset code from your email"></label>
<label>New password<input id="np" type="password" autocomplete="new-password" placeholder="At least 10 characters"></label>
<button id="resetGo" type="button">Set new password</button>
</div>
</main><script>
let mode='login';const $=id=>document.getElementById(id);
function setMode(m){mode=m;$('nameWrap').hidden=m!=='create';$('tabLogin').classList.toggle('on',m==='login');$('tabCreate').classList.toggle('on',m==='create');$('go').textContent=m==='create'?'Create account':'Log in';$('p').autocomplete=m==='create'?'new-password':'current-password';$('forgot').hidden=m!=='login';if(m!=='login')$('resetBox').hidden=true;$('msg').textContent='';}
$('tabLogin').onclick=()=>setMode('login');$('tabCreate').onclick=()=>setMode('create');
fetch('/api/account/status').then(r=>r.json()).then(s=>{if(s.user){location.href='/';}else if(s.email){$('u').value=s.email;}}).catch(()=>{});
async function post(path,body){const r=await fetch(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});const d=await r.json();if(!r.ok){const e=new Error(d.error||'Something went wrong.');e.data=d;throw e;}return d;}
function showVerify(msg){$('verifyBox').hidden=false;if(msg)$('msg').textContent=msg;$('vc').focus();}
$('go').onclick=async()=>{try{const d=await post(mode==='create'?'/api/account/signup':'/api/account/login',{email:$('u').value,displayName:$('n').value,password:$('p').value});if(d.verificationRequired){showVerify(d.message||'We sent a 6-digit verification code to your email. Enter it to finish.');return;}location.href='/';}catch(e){if(e.data&&e.data.verificationRequired)showVerify(e.message);else $('msg').textContent=e.message;}};
$('verifyGo').onclick=async()=>{try{await post('/api/account/verify',{email:$('u').value,code:$('vc').value.trim()});location.href='/';}catch(e){$('msg').textContent=e.message;}};
$('resendGo').onclick=async()=>{try{const d=await post('/api/account/verify/resend',{email:$('u').value});$('msg').textContent=d.message||'If that account still needs verification, a new code is on its way.';}catch(e){$('msg').textContent=e.message;}};
$('forgot').onclick=async()=>{if(!$('u').value.trim()){$('msg').textContent='Enter your email first, then press Forgot password.';$('u').focus();return;}try{const d=await post('/api/account/forgot',{email:$('u').value});$('resetBox').hidden=false;$('rc').focus();$('msg').textContent=d.message||'If that email has a Kelik account, a 6-digit reset code is on its way.';}catch(e){$('msg').textContent=e.message;}};
$('resetGo').onclick=async()=>{try{const d=await post('/api/account/reset',{email:$('u').value,code:$('rc').value.trim(),newPassword:$('np').value});$('resetBox').hidden=true;$('rc').value='';$('np').value='';$('p').value='';setMode('login');$('msg').textContent=d.message||'Password changed. Log in with your new password.';}catch(e){$('msg').textContent=e.message;}};
</script></body></html>`;
}
