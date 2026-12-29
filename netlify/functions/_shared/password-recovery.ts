import {createHmac} from 'node:crypto';
export const RECOVERY_ORIGIN='https://coffeeservice.primelinecoffee.com';
export const REQUEST_MESSAGE='If an active account matches that email, a secure password reset link will be sent.';
export const RESET_ERROR='This password reset link is invalid, expired or no longer available. Request a new link.';
export const normalizeEmail=(input:unknown)=>typeof input==='string'? input.trim().toLowerCase():'';
export const validEmail=(email:string)=>email.length<=254 && /^[^\s@<>(),;:"\[\]\\]+@[^\s@<>(),;:"\[\]\\]+\.[^\s@<>(),;:"\[\]\\]+$/.test(email);
export const validToken=(token:unknown):token is string=>typeof token==='string' && /^[A-Za-z0-9_-]{20,512}$/.test(token);
export const validPassword=(password:unknown):password is string=>typeof password==='string' && password.length>=12 && password.length<=128 && !/^\s+$/.test(password);
export const recoveryHash=(secret:string,namespace:string,value:string)=>createHmac('sha256',secret).update(namespace+'\0'+value).digest('hex');
export const recoveryLink=(token:string)=>RECOVERY_ORIGIN+'/reset-password#recovery_token='+encodeURIComponent(token);
const escapeHtml=(s:string)=>s.replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]!));
export function recoveryEmail(token:string) {
 const link=escapeHtml(recoveryLink(token));
 return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#1f2937;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;text-align:center">
 <div style="background:#003f7f;padding:28px 20px"><img src="${RECOVERY_ORIGIN}/logo-white.png" alt="Prime Line Coffee Service" style="max-width:90%;height:38px"><h1 style="font-size:20px;color:white;margin:18px 0 0">Reset your password</h1></div>
 <div style="padding:28px"><p>You requested a password reset for your Prime Line Coffee Service account.</p>
 <p>Click below to securely choose a new password. This link is temporary and can only be used once.</p>
 <p style="margin:28px 0"><a href="${link}" style="display:inline-block;background:#003f7f;color:#fff;text-decoration:none;padding:14px 26px;border-radius:6px;font-weight:bold">Reset Password</a></p>
 <p style="font-size:13px;color:#64748b">If you did not request this change, you can safely ignore this email. Your password has not been changed.</p></div>
 <div style="background:#f8fafc;padding:16px;font-size:12px;color:#64748b">Prime Line Coffee Service · Staff account security</div></div>`;
}
export type RecoveryStaff={id:string;email:string};
export type RecoveryDeps={
 rate:(kind:'request'|'reset',identity:string,ip:string)=>Promise<boolean>;
 staff:(email:string)=>Promise<RecoveryStaff|null>;
 authUser:(id:string)=>Promise<{id:string;email?:string;email_confirmed_at?:string}|null>;
 token:(email:string)=>Promise<string|null>;
 mail:(email:string,token:string)=>Promise<void>;
 verify:(token:string)=>Promise<{id:string;email?:string;email_confirmed_at?:string}|null>;
 update:(password:string)=>Promise<boolean>;
 signOut:()=>Promise<void>;
};
export type RequestOutcome='invalid_email'|'rate_limited'|'staff_ineligible'|'auth_user_ineligible'|'auth_identity_mismatch'|'auth_email_unconfirmed'|'recovery_token_unavailable'|'otp_unavailable'|'challenge_denied'|'resend_accepted';
export async function requestPasswordRecovery(deps:RecoveryDeps,emailValue:unknown,ip:string):Promise<RequestOutcome> {
 const email=normalizeEmail(emailValue);
 if(!validEmail(email)) return 'invalid_email';
 if(!await deps.rate('request',email,ip)) return 'rate_limited';
 const staff=await deps.staff(email);
 if(!staff || normalizeEmail(staff.email)!==email) return 'staff_ineligible';
 const auth=await deps.authUser(staff.id);
 if(!auth)return 'auth_user_ineligible';
 if(auth.id!==staff.id||normalizeEmail(auth.email)!==email)return 'auth_identity_mismatch';
 if(!auth.email_confirmed_at)return 'auth_email_unconfirmed';
 const token=await deps.token(auth.email!);
 if(!validToken(token)) return 'recovery_token_unavailable';
 await deps.mail(auth.email!,token);
 return 'resend_accepted';
}
export async function finishPasswordRecovery(deps:RecoveryDeps,token:unknown,password:unknown,ip:string) {
 if(!validToken(token) || !validPassword(password)) return false;
 if(!await deps.rate('reset',token,ip)) return false;
 const auth=await deps.verify(token);
 if(!auth) return false;
 try {
  if(!auth.email || !auth.email_confirmed_at) return false;
  const staff=await deps.staff(normalizeEmail(auth.email));
  if(!staff || staff.id!==auth.id || normalizeEmail(staff.email)!==normalizeEmail(auth.email)) return false;
  return await deps.update(password);
 } finally {
  // A verified recovery session is server-only; revoke its refresh token and all
  // account sessions after reset, or sign out the ephemeral session on denial.
  await deps.signOut().catch(()=>{});
 }
}

export const LOGIN_REQUEST_MESSAGE='A sign-in code has been sent. Check your inbox and spam folder.';
export const LOGIN_REQUEST_ERROR='Unable to send a sign-in code. Check your email address and try again later.';
export const LOGIN_ERROR='This code is incorrect, expired or no longer available. Request a new code.';
export const validCode=(value:unknown):value is string=>typeof value==='string' && /^\d{6}$/.test(value);
export function loginCodeEmail(code:string){
 return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#1f2937;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;text-align:center">
 <div style="background:#003f7f;padding:28px 20px"><img src="${RECOVERY_ORIGIN}/logo-white.png" alt="Prime Line Coffee Service" style="max-width:90%;height:38px"><h1 style="font-size:20px;color:white;margin:18px 0 0">Your sign-in code</h1></div>
 <div style="padding:28px"><p>Enter this one-time code on the Prime Line Coffee Service sign-in screen.</p>
 <div style="margin:22px auto;background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;color:#003f7f;font-size:34px;font-weight:bold;letter-spacing:7px;padding:18px 8px;max-width:260px">${escapeHtml(code)}</div>
 <p style="font-size:14px;color:#475569">The code can be used once within 10 minutes. A new code replaces the previous one.</p>
 <p style="margin:24px 0"><a href="${RECOVERY_ORIGIN}/login" style="display:inline-block;background:#003f7f;color:#fff;text-decoration:none;padding:13px 22px;border-radius:6px;font-weight:bold">Open Coffee Service</a></p>
 <p style="font-size:13px;color:#64748b">Never share this code with anyone. If you did not request it, you can safely ignore this email.</p></div>
 <div style="background:#f8fafc;padding:16px;font-size:12px;color:#64748b">Prime Line Coffee Service · Staff account security</div></div>`;
}
type EligibleAuth={id:string;email?:string;email_confirmed_at?:string};
export type LoginSession={access_token:string;refresh_token:string};
export type LoginDeps={
 rate:(kind:'login_request'|'login_verify',identity:string,ip:string)=>Promise<boolean>;
 staff:(email:string)=>Promise<RecoveryStaff|null>;
 authUser:(id:string)=>Promise<EligibleAuth|null>;
 generate:(email:string,id:string)=>Promise<string|null>;
 issue:(email:string,id:string,code:string)=>Promise<boolean>;
 consume:(email:string,id:string,code:string)=>Promise<boolean>;
 mail:(email:string,code:string)=>Promise<void>;
 verify:(email:string,code:string)=>Promise<{user:EligibleAuth;session:LoginSession}|null>;
 denySession:()=>Promise<void>;
};
async function eligibleStaff(deps:Pick<LoginDeps,'staff'|'authUser'>,email:string){
 const staff=await deps.staff(email);
 if(!staff||normalizeEmail(staff.email)!==email) return null;
 const auth=await deps.authUser(staff.id);
 if(!auth||auth.id!==staff.id||!auth.email_confirmed_at||normalizeEmail(auth.email)!==email)return null;
 return {id:staff.id,email:auth.email!};
}
export async function requestEmailLogin(deps:LoginDeps,emailValue:unknown,ip:string):Promise<RequestOutcome>{
 const email=normalizeEmail(emailValue);if(!validEmail(email)) return 'invalid_email';
 if(!await deps.rate('login_request',email,ip)) return 'rate_limited';
 const staff=await deps.staff(email);
 if(!staff||normalizeEmail(staff.email)!==email)return 'staff_ineligible';
 const auth=await deps.authUser(staff.id);
 if(!auth)return 'auth_user_ineligible';
 if(auth.id!==staff.id||normalizeEmail(auth.email)!==email)return 'auth_identity_mismatch';
 if(!auth.email_confirmed_at)return 'auth_email_unconfirmed';
 const code=await deps.generate(auth.email!,staff.id);if(!validCode(code))return 'otp_unavailable';
 if(!await deps.issue(email,staff.id,code))return 'challenge_denied';
 await deps.mail(auth.email!,code);
 return 'resend_accepted';
}
export async function verifyEmailLogin(deps:LoginDeps,emailValue:unknown,code:unknown,ip:string){
 const email=normalizeEmail(emailValue);if(!validEmail(email)||!validCode(code))return null;
 if(!await deps.rate('login_verify',email,ip))return null;
 const staff=await eligibleStaff(deps,email);if(!staff)return null;
 if(!await deps.consume(email,staff.id,code))return null;
 const result=await deps.verify(staff.email,code);if(!result)return null;
 let accepted=false;
 try{
  const active=await deps.staff(email);
  if(result.user.id!==staff.id||normalizeEmail(result.user.email)!==email||!result.user.email_confirmed_at
   ||!active||active.id!==staff.id||normalizeEmail(active.email)!==email)return null;
  accepted=true;
  return {accountId:staff.id,access_token:result.session.access_token,refresh_token:result.session.refresh_token};
 }finally{if(!accepted)await deps.denySession().catch(()=>{});}
}
