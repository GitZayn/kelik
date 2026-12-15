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
<style>body{font-family:system-ui,sans-serif;background:#0b1220;color:#e8eefc;margin:0;display:grid;place-items:center;min-height:100vh}main{width:min(420px,92vw);background:#121c30;border:1px solid #26365a;border-radius:16px;padding:24px}h1{margin:0 0 6px;font-size:24px}p{color:#a9b8d8;line-height:1.5}label{display:block;margin:14px 0 6px}[hidden]{display:none!important}input{width:100%;box-sizing:border-box;padding:12px;border-radius:10px;border:1px solid #33497a;background:#0b1220;color:#fff}button{width:100%;margin-top:16px;padding:12px;border:0;border-radius:10px;background:#16a34a;color:#fff;font-weight:700;cursor:pointer}.ghost{background:transparent;border:1px solid #33497a}.tabs{display:flex;gap:8px}.tabs button{flex:1;background:transparent;border:1px solid #33497a}.tabs button.on{background:#16a34a;border-color:#16a34a}#msg{white-space:pre-wrap;color:#fbbf24}</style></head>
<body><main><h1>Kelik login</h1><p>${LOGIN_PRIVACY}</p><p id="msg"></p>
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
