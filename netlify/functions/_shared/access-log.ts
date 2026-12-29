import {createHmac} from 'node:crypto';
import type {SupabaseClient} from '@supabase/supabase-js';
export type AccessEvent='sign_in'|'sign_in_failed'|'code_requested'|'code_request_failed'|'sign_out'|'session_expired';
export type AccessMethod='email_code'|'password'|'session';
export type AccessMeta={ip:string;device:'Desktop'|'Mobile'|'Tablet'|'Unknown';browser:'Chrome'|'Edge'|'Safari'|'Firefox'|'Opera'|'Samsung Internet'|'Other'|'Unknown';city:string|null;region:string|null;country:string|null;latitude:number|null;longitude:number|null};
type Geo={city?:string; subdivision?:{name?:string}; country?:{name?:string};latitude?:number;longitude?:number};
const clean=(value:unknown)=>typeof value==='string'?value.trim().replace(/[\x00-\x1f\x7f]/g,'').slice(0,80)||null:null;
const coordinate=(value:unknown,max:number)=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=max?Math.round(value*100)/100:null;
export function accessMetadata(agent:string|undefined,ip:string,geo?:Geo):AccessMeta{
 const ua=(agent||'').slice(0,512);
 const browser= !ua?'Unknown':/Edg(?:A|iOS)?\//i.test(ua)?'Edge':/OPR\//i.test(ua)?'Opera':/SamsungBrowser\//i.test(ua)?'Samsung Internet':/Firefox\/|FxiOS\//i.test(ua)?'Firefox':/Chrome\/|CriOS\//i.test(ua)?'Chrome':/Safari\//i.test(ua)?'Safari':'Other';
 const device=!ua?'Unknown':/iPad|Tablet|Android(?!.*Mobile)/i.test(ua)?'Tablet':/Mobi|iPhone|Android/i.test(ua)?'Mobile':/Windows|Macintosh|Linux|X11/i.test(ua)?'Desktop':'Unknown';
 return {ip,device,browser,city:clean(geo?.city),region:clean(geo?.subdivision?.name),country:clean(geo?.country?.name),latitude:coordinate(geo?.latitude,90),longitude:coordinate(geo?.longitude,180)};
}
export const hashAccess=(secret:string,namespace:string,value:string)=>createHmac('sha256',secret).update(namespace+'\0'+value).digest('hex');
// Used only after a token has been authenticated by Supabase or directly issued by Auth.
export function accessSessionHash(secret:string,token?:string):string|null{
 if(!token)return null;
 try{
  const {session_id}=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'));
  return typeof session_id==='string'&&/^[0-9a-f-]{36}$/i.test(session_id)?hashAccess(secret,'access-session',session_id):null;
 }catch{return null;}
}
async function bounded<T>(promise:PromiseLike<T>,ms=1200):Promise<T|null>{
 let timer:ReturnType<typeof setTimeout>;
 try{return await Promise.race([Promise.resolve(promise),new Promise<null>(resolve=>{timer=setTimeout(()=>resolve(null),ms);})]);}
 finally{clearTimeout(timer!);}
}
export async function accessAllow(client:SupabaseClient<any>,secret:string,kind:'password_ip'|'password_identity'|'access_failures',value:string,limit:number):Promise<boolean>{
 try{
  const result=await bounded(client.rpc('coffee_access_allow',{p_kind:kind,p_hash:hashAccess(secret,kind,value),p_limit:limit}));
  // If the audit migration or logging temporarily fails, existing Supabase auth still works.
  return !result||result.error?kind!=='access_failures':result.data===true;
 }catch{return kind!=='access_failures';}
}
export async function recordAccess(client:SupabaseClient<any>,secret:string,meta:AccessMeta,event:AccessEvent,method:AccessMethod,staffId:string|null,token?:string):Promise<void>{
 try{
  if(event==='sign_in_failed'||event==='code_request_failed'){
   if(!await accessAllow(client,secret,'access_failures',meta.ip,60))return;
  }
  await bounded(client.rpc('coffee_record_access',{p_event:event,p_method:method,p_staff_id:staffId,p_device:meta.device,p_browser:meta.browser,p_city:meta.city,p_region:meta.region,p_country:meta.country,p_latitude:meta.latitude,p_longitude:meta.longitude,p_session_hash:accessSessionHash(secret,token)}));
 }catch{/* audit is best effort and must never prevent access */}
}
