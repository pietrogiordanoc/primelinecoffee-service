import type {Session} from '@supabase/supabase-js';
const KEY='coffee-email-code-session';
export const CODE_SESSION_LENGTH_MS=24*60*60*1000;
type Marker={userId:string;sessionId:string|null;expiresAt:number};
let memoryMarker:Marker|null=null;
export function sessionIdentity(accessToken:string):string|null{
 try{
  const payload=accessToken.split('.')[1];if(!payload)return null;
  const decoded=atob(payload.replace(/-/g,'+').replace(/_/g,'/'));
  const {session_id}=JSON.parse(decoded);
  return typeof session_id==='string'&&session_id?session_id:null;
 }catch{return null;}
}
export function markEmailCodeSession(userId:string,accessToken:string,now=Date.now()){
 const marker={userId,sessionId:sessionIdentity(accessToken),expiresAt:now+CODE_SESSION_LENGTH_MS};
 memoryMarker=marker;
 try{localStorage.setItem(KEY,JSON.stringify(marker));}catch{/* memory fallback */}
 return marker.expiresAt;
}
export function clearEmailCodeSession(){
 memoryMarker=null;try{localStorage.removeItem(KEY);}catch{}
}
export function getEmailCodeSessionExpiry(session:Pick<Session,'user'|'access_token'>|null){
 if(!session)return null;
 let marker=memoryMarker;
 try {const raw=localStorage.getItem(KEY);marker=raw?JSON.parse(raw):null;}catch{}
 if(!marker||marker.userId!==session.user.id||!Number.isFinite(marker.expiresAt))return null;
 const id=sessionIdentity(session.access_token);
 if(marker.sessionId && marker.sessionId!==id)return null;
 return marker.expiresAt;
}
