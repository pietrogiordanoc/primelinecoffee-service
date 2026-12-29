import {logAuthStage,type AuthAction,type AuthStage} from './_shared/auth-diagnostics';
import type {Handler,HandlerEvent} from '@netlify/functions';
import {accessMetadata,recordAccess,type AccessMeta} from './_shared/access-log';
import {isIP} from 'node:net';
import {createClient} from '@supabase/supabase-js';
import {Resend} from 'resend';
import WebSocket from 'ws';
import {RECOVERY_ORIGIN,REQUEST_MESSAGE,RESET_ERROR,normalizeEmail,validEmail,validPassword,recoveryHash,recoveryEmail,recoveryLink,requestPasswordRecovery,finishPasswordRecovery,LOGIN_REQUEST_MESSAGE,LOGIN_REQUEST_ERROR,LOGIN_ERROR,loginCodeEmail,validCode,requestEmailLogin,verifyEmailLogin,type RecoveryDeps,type LoginDeps} from './_shared/password-recovery';
const headers={'Content-Type':'application/json','Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
const response=(statusCode:number,body:Record<string,unknown>)=>({statusCode,headers,body:JSON.stringify(body)});
const allowedOrigins=new Set([RECOVERY_ORIGIN,'https://primelinecoffee-service.netlify.app']);
const pause=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
export async function handleRecovery(event:Pick<HandlerEvent,'httpMethod'|'headers'|'body'>,serverMeta?:AccessMeta){
 if(event.httpMethod!=='POST') return response(405,{error:'Method not allowed'});
 const origin=event.headers.origin || event.headers.Origin;
 if(origin && !allowedOrigins.has(origin)) return response(403,{error:'Access denied'});
 if(!/^application\/json(?:;|$)/i.test(event.headers['content-type']||event.headers['Content-Type']||'')) return response(415,{error:'Invalid request'});
 if((event.body||'').length>4096) return response(400,{error:'Invalid request'});
 let input:any;
 try {input=JSON.parse(event.body||'{}');} catch{return response(400,{error:'Invalid request'});}
 if(!['request','reset','login_request','login_verify'].includes(input?.action)) return response(400,{error:'Invalid request'});
 const action=input.action as AuthAction;
 const trace=(stage:AuthStage,error?:unknown)=>logAuthStage(action,stage,error);
 const start=Date.now();
 let loginRequestAccepted=false;
 let auditFailure:(()=>Promise<void>)|null=null;
 // Netlify supplies this connection IP. Never trust arbitrary forwarded addresses; missing IP shares a conservative bucket.
 const rawIp=event.headers['x-nf-client-connection-ip'] || '';
 const ip=serverMeta?.ip|| (isIP(rawIp)?rawIp:'unknown');
 const accessMeta=serverMeta||accessMetadata(event.headers['user-agent'],ip);
 try{
  const url=process.env.VITE_SUPABASE_URL, service=process.env.SUPABASE_SERVICE_ROLE_KEY, anon=process.env.VITE_SUPABASE_ANON_KEY;
  if(!url){trace('supabase_url_missing');throw new Error('Recovery configuration unavailable');}
  if(!service){trace('supabase_service_key_missing');throw new Error('Recovery configuration unavailable');}
  if(!anon){trace('supabase_anon_key_missing');throw new Error('Recovery configuration unavailable');}
  const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},realtime:{transport:WebSocket as any}};
  const admin=createClient(url,service,options);
  const recovery=createClient(url,anon,options);
  let resetCompleted=false;
  let verifiedAccountId:string|undefined;
  let attemptStaffId:string|null=null;
  if(action==='login_request'||action==='login_verify')auditFailure=()=>recordAccess(admin,service,accessMeta,action==='login_request'?'code_request_failed':'sign_in_failed','email_code',attemptStaffId);
  async function sendEmail(email:string,subject:string,html:string,text:string){
    const {data:settings,error}=await admin.from('system_settings').select('email_sender_name,email_sender_email').limit(1).maybeSingle();
    const sender=normalizeEmail(settings?.email_sender_email);
    if(error){trace('sender_settings_lookup_failed',error);throw new Error('Staff sender unavailable');}
    if(!validEmail(sender)){trace('sender_not_configured');throw new Error('Staff sender unavailable');}
    if(!process.env.RESEND_API_KEY){trace('resend_key_missing');throw new Error('Staff sender unavailable');}
    const name=String(settings?.email_sender_name||'Prime Line Coffee Service').replace(/[<>\r\n]/g,'').slice(0,100);
    const resend=new Resend(process.env.RESEND_API_KEY);
    let sentResult:Awaited<ReturnType<typeof resend.emails.send>>;
    try{sentResult=await resend.emails.send({from:`${name} <${sender}>`,to:[email],subject,html,text});}
    catch(error){trace('resend_transport_failed',error);throw new Error('Staff email unavailable');}
    const {data:sent,error:sendError}=sentResult;
    if(sendError){trace('resend_rejected',sendError);throw new Error('Staff email unavailable');}
    if(!sent?.id){trace('resend_response_unconfirmed');throw new Error('Staff email unavailable');}
  }
  async function rate(kind:string,identity:string,address:string){
   const {data,error}=await admin.rpc('coffee_recovery_allow',{p_kind:kind,p_identity_hash:recoveryHash(service!,kind+':identity',identity),p_ip_hash:recoveryHash(service!,kind+':ip',address)});
   if(error){trace('rate_rpc_failed',error);throw new Error('Staff rate check unavailable');}
   return data===true;
  }
  async function staff(email:string){
   const {data,error}=await admin.rpc('coffee_recovery_staff',{p_email:normalizeEmail(email)});
   if(error){trace('staff_lookup_failed',error);throw new Error('Staff account lookup unavailable');}
   const match=Array.isArray(data)&&data.length===1?data[0]:null;
   if(match?.id)attemptStaffId=match.id;
   return match;
  }
  const authUser:RecoveryDeps['authUser']=async id=>{
   const {data,error}=await admin.auth.admin.getUserById(id);
   if(error){trace('auth_user_lookup_failed',error);return null;}
   return data.user;
  };
  const deps:RecoveryDeps={
   rate,staff,authUser,
   token:async email=>{
    const {data,error}=await admin.auth.admin.generateLink({type:'recovery',email,options:{redirectTo:RECOVERY_ORIGIN+'/reset-password'}});
    if(error){trace('recovery_provider_error',error);return null;}
    if(data?.user?.email?.toLowerCase()!==email.toLowerCase()){trace('recovery_identity_mismatch');return null;}
    return data.properties.hashed_token;
   },
   mail:(email,token)=>sendEmail(email,'Reset your Prime Line Coffee Service password',recoveryEmail(token),'Reset your Prime Line Coffee Service password: '+recoveryLink(token)+'\nIf you did not request this, ignore this email.'),
   verify:async token=>{
    const {data,error}=await recovery.auth.verifyOtp({token_hash:token,type:'recovery'});
    if(error){trace('recovery_verify_failed',error);return null;}
    if(!data.session || !data.user) return null;
    verifiedAccountId=data.user.id;
    return data.user;
   },
   update:async password=>{
    const {error}=await recovery.auth.updateUser({password});
    if(error)trace('password_update_failed',error);
    resetCompleted=!error;
    return resetCompleted;
   },
   signOut:async()=>{
    const {error}=await recovery.auth.signOut({scope:resetCompleted?'global':'local'});
    if(error)trace('signout_unconfirmed',error);
   },
  };
  const loginDeps:LoginDeps={
   rate,staff,authUser,
   generate:async(email,id)=>{
    const {data,error}=await admin.auth.admin.generateLink({type:'magiclink',email,options:{redirectTo:RECOVERY_ORIGIN+'/login'}});
    if(error){trace('otp_provider_error',error);return null;}
    if(data?.user?.id!==id||normalizeEmail(data.user.email)!==normalizeEmail(email)){trace('otp_identity_mismatch');return null;}
    if(data.properties?.verification_type!=='magiclink'){trace('otp_type_mismatch');return null;}
    if(!validCode(data.properties?.email_otp)){trace('otp_not_six_digits');return null;}
    return data.properties.email_otp;
   },
   issue:async(email,id,code)=>{
    const {data,error}=await admin.rpc('coffee_login_issue',{p_email_hash:recoveryHash(service,'login:email',email),p_account_id:id,p_code_hash:recoveryHash(service,'login:code:'+email,code)});
    if(error){trace('challenge_issue_failed',error);throw new Error('Sign-in challenge unavailable');}return data===true;
   },
   consume:async(email,id,code)=>{
    const {data,error}=await admin.rpc('coffee_login_consume',{p_email_hash:recoveryHash(service,'login:email',email),p_account_id:id,p_code_hash:recoveryHash(service,'login:code:'+email,code)});
    if(error){trace('challenge_consume_failed',error);throw new Error('Sign-in challenge unavailable');}return data===true;
   },
   mail:(email,code)=>sendEmail(email,'Your Prime Line Coffee Service sign-in code',loginCodeEmail(code),'Your sign-in code: '+code+'\nOpen '+RECOVERY_ORIGIN+'/login. The code can be used once within 10 minutes.'),
   verify:async(email,code)=>{
    const {data,error}=await recovery.auth.verifyOtp({email,token:code,type:'email'});
    if(error){trace('otp_verify_failed',error);return null;}
    if(!data.session||!data.user)return null;
    return {user:data.user,session:{access_token:data.session.access_token,refresh_token:data.session.refresh_token}};
   },
   denySession:async()=>{await recovery.auth.signOut({scope:'local'});},
  };
  if(input.action==='request')trace(await requestPasswordRecovery(deps,input.email,ip));
  else if(input.action==='login_request'){
   const outcome=await requestEmailLogin(loginDeps,input.email,ip);
   trace(outcome);
   loginRequestAccepted=outcome==='resend_accepted';
   if(outcome!=='invalid_email'&&outcome!=='rate_limited')await recordAccess(admin,service,accessMeta,loginRequestAccepted?'code_requested':'code_request_failed','email_code',attemptStaffId);
  }
  else if(input.action==='login_verify'){
   const session=await verifyEmailLogin(loginDeps,input.email,input.code,ip);
   trace(session?'login_verified':'login_denied');
   await recordAccess(admin,service,accessMeta,session?'sign_in':'sign_in_failed','email_code',session?.accountId||attemptStaffId,session?.access_token);
   return session?response(200,{success:true,...session}):response(400,{error:LOGIN_ERROR});
  }else {
   if(!validPassword(input.password)) return response(400,{error:'Choose a password with at least 12 characters (maximum 128).'});
   const success=await finishPasswordRecovery(deps,input.token,input.password,ip);
   trace(success?'password_updated':'reset_denied');
   return success?response(200,{success:true,accountId:verifiedAccountId}):response(400,{error:RESET_ERROR});
  }

 }catch{
  // Never log email, password, token, provider response or request body.
  trace('operation_failed');
  await auditFailure?.();
  if(input.action==='reset') return response(503,{error:RESET_ERROR});
  if(input.action==='login_verify') return response(503,{error:LOGIN_ERROR});
 }
 // Equalize normal request responses across unknown/inactive/active addresses and rate limits.
 await pause(Math.max(0,1800+Math.floor(Math.random()*300)-(Date.now()-start)));
 // The login screen advances only after actual mail acceptance. Every failed
 // request shares the same status, body and timing floor; no account details.
 if(input.action==='login_request')return loginRequestAccepted
  ? response(200,{success:true,message:LOGIN_REQUEST_MESSAGE})
  : response(400,{error:LOGIN_REQUEST_ERROR});
 return response(200,{message:REQUEST_MESSAGE});
};
export const handler:Handler=event=>handleRecovery(event);
