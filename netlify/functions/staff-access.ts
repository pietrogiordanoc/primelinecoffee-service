import type {Context} from '@netlify/functions';
import {createClient} from '@supabase/supabase-js';
import {isIP} from 'node:net';
import WebSocket from 'ws';
import {handleRecovery} from './password-recovery';
import {accessMetadata,accessAllow,recordAccess} from './_shared/access-log';
import {normalizeEmail,validEmail,RECOVERY_ORIGIN} from './_shared/password-recovery';
const headers={'Content-Type':'application/json','Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
const json=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers});
const generic='Unable to sign in. Check your credentials and try again.';
const allowedOrigins=new Set([RECOVERY_ORIGIN,'https://primelinecoffee-service.netlify.app']);
export default async function handler(req:Request,context:Context){
 if(req.method!=='POST')return json(405,{error:'Method not allowed'});
 const origin=req.headers.get('origin');if(origin&&!allowedOrigins.has(origin))return json(403,{error:'Access denied'});
 if(!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return json(415,{error:'Invalid request'});
 const body=await req.text();if(body.length>4096)return json(400,{error:'Invalid request'});
 let input:any;try{input=JSON.parse(body);}catch{return json(400,{error:'Invalid request'});}
 const ip=isIP(context.ip||'')?context.ip:'unknown';
 const meta=accessMetadata(req.headers.get('user-agent')||undefined,ip,context.geo);
 if(input?.action==='login_request'||input?.action==='login_verify'){
  const legacy=await handleRecovery({httpMethod:req.method,headers:Object.fromEntries(req.headers.entries()),body},meta);
  return new Response(legacy.body,{status:legacy.statusCode,headers});
 }
 if(!['password','logout','expiry'].includes(input?.action))return json(400,{error:'Invalid request'});
 try{
  const url=process.env.VITE_SUPABASE_URL,secret=process.env.SUPABASE_SERVICE_ROLE_KEY,anon=process.env.VITE_SUPABASE_ANON_KEY;
  if(!url||!secret||!anon)return json(503,{error:generic});
  const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},realtime:{transport:WebSocket as any}};
  const admin=createClient(url,secret,options);
  if(input.action==='password'){
   const email=normalizeEmail(input.email),password=input.password;
   if(!validEmail(email)||typeof password!=='string'||!password||password.length>1024)return json(400,{error:generic});
   if(!await accessAllow(admin,secret,'password_ip',ip,60)||!await accessAllow(admin,secret,'password_identity',email,15))return json(429,{error:generic});
   const auth=createClient(url,anon,options);
   const {data,error}=await auth.auth.signInWithPassword({email,password});
   if(error||!data.session||!data.user){
    // Known target only, never write attempted address to a log. This is not a verified identity.
    let target:string|null=null;
    try{const lookup=await admin.from('users').select('id').ilike('email',email.replace(/[\\%_]/g,'\\$&')).limit(2);
      if(!lookup.error&&lookup.data?.length===1)target=lookup.data[0].id;}catch{}
    await recordAccess(admin,secret,meta,'sign_in_failed','password',target);
    return json(400,{error:generic});
   }
   const {data:staff,error:profileError}=await admin.from('users').select('id,is_active,role').eq('id',data.user.id).maybeSingle();
   let techEnabled=true;
   if(staff?.role==='technician'){
    const {data:technician,error:techError}=await admin.from('technicians').select('id').eq('user_id',staff.id).eq('is_active',true).limit(1);
    techEnabled=!techError&&Boolean(technician?.length);
   }
   if(profileError||!staff?.is_active||!techEnabled||!['admin','super_admin','technician','sales_representative'].includes(staff.role)){
    await auth.auth.signOut({scope:'local'}).catch(()=>{});
    await recordAccess(admin,secret,meta,'sign_in_failed','password',staff?.id||null);
    return json(400,{error:generic});
   }
   await recordAccess(admin,secret,meta,'sign_in','password',staff.id,data.session.access_token);
   return json(200,{success:true,accountId:staff.id,access_token:data.session.access_token,refresh_token:data.session.refresh_token});
  }
  const token=req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if(!token)return json(401,{error:'Access denied'});
  const {data,error}=await admin.auth.getUser(token);
  if(error||!data.user)return json(401,{error:'Access denied'});
  const {error:outError}=await admin.auth.admin.signOut(token,input.action==='expiry'?'local':'global');
  if(outError)return json(503,{error:'Unable to confirm sign-out'});
  await recordAccess(admin,secret,meta,input.action==='expiry'?'session_expired':'sign_out','session',data.user.id,token);
  return json(200,{success:true});
 }catch{return json(503,{error:generic});}
}
