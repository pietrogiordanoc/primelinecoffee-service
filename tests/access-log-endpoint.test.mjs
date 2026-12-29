import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const stubs={
 '@supabase/supabase-js':"export function createClient(url,key){return key==='service-test'?globalThis.__accessMock.admin:globalThis.__accessMock.recovery;}",
 resend:"export class Resend {emails={send:async()=>({data:{id:'FAKE-MAIL'}})}}",
 ws:"export default class WebSocket {}"
};
const bundle=await build({entryPoints:['netlify/functions/staff-access.ts'],bundle:true,format:'esm',platform:'node',write:false,plugins:[{name:'mock-provider',setup(b){b.onResolve({filter:/^(@supabase\/supabase-js|resend|ws)$/},a=>({path:a.path,namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:stubs[a.path],loader:'js'}));}}]});
const {default:handler}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
test('actual access endpoint logs verified outcomes and trusted context without secrets, remains fail-open for audit faults',async()=>{
 const id='00000000-0000-0000-0000-000000000001',email='fixture@example.invalid',sessionId='00000000-0000-0000-0000-000000000002';
 const token='x.'+Buffer.from(JSON.stringify({session_id:sessionId})).toString('base64url')+'.x';
 const refresh='TEST-REFRESH-SECRET', password='TEST-PASSWORD-SECRET';
 let passwordOk=true,validToken=true,active=true,logs=[],issuedHash=null,used=false;
 const user={id,email,email_confirmed_at:'confirmed'},session={access_token:token,refresh_token:refresh};
 globalThis.__accessMock={
 admin:{
  rpc:async(name,params)=>{
   if(name==='coffee_record_access'){logs.push(params);return {data:true};}
   if(name==='coffee_access_allow'||name==='coffee_recovery_allow')return {data:true};
   if(name==='coffee_recovery_staff')return {data:[{id,email}]};
   if(name==='coffee_login_issue'){issuedHash=params.p_code_hash;used=false;return {data:true};}
   if(name==='coffee_login_consume'){const valid=params.p_code_hash===issuedHash&&!used;if(valid)used=true;return {data:valid};}
   throw Error('unexpected RPC '+name);
  },
  auth:{getUser:async()=>validToken?{data:{user}}:{data:{},error:{message:'denied'}},admin:{
   signOut:async()=>({}),getUserById:async()=>({data:{user}}),generateLink:async()=>({data:{user,properties:{verification_type:'magiclink',email_otp:'123456'}}})
  }},
  from:table=>({select:()=>table==='system_settings'?{limit:()=>({maybeSingle:async()=>({data:{email_sender_email:'sender@example.invalid',email_sender_name:'Coffee'}})})}:{
   eq:()=>({maybeSingle:async()=>({data:{id,is_active:active,role:'sales_representative'}})}),
   ilike:()=>({limit:async()=>({data:[]})})
  }})
 },
 recovery:{auth:{signInWithPassword:async()=>passwordOk?{data:{user,session}}:{data:{},error:{message:'failed'}},signOut:async()=>({}),verifyOtp:async()=>({data:{user,session}})}},
 };
 const old={...process.env};Object.assign(process.env,{VITE_SUPABASE_URL:'https://synthetic.invalid',SUPABASE_SERVICE_ROLE_KEY:'service-test',VITE_SUPABASE_ANON_KEY:'anon-test',RESEND_API_KEY:'synthetic'});
 const context={ip:'203.0.113.1',geo:{city:'Test City',country:{name:'Test Country'},subdivision:{name:'Test Region'},latitude:1.123,longitude:2.777}};
 const request=async(input,bearer=true)=>handler(new Request('https://coffeeservice.primelinecoffee.com/.netlify/functions/staff-access',{method:'POST',headers:{'Content-Type':'application/json',origin:'https://coffeeservice.primelinecoffee.com','user-agent':'Mozilla/5.0 (iPhone) Safari/17.0',...(bearer?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(input)}),context);
 try{
  let result=await request({action:'password',email,password,role:'super_admin',staffId:'attacker',city:'Fake City'});assert.equal(result.status,200);
  assert.equal((await result.json()).accountId,id);assert.equal(logs.at(-1).p_staff_id,id);assert.equal(logs.at(-1).p_event,'sign_in');assert.equal(logs.at(-1).p_city,'Test City');assert.equal(logs.at(-1).p_latitude,1.12);assert.equal(logs.at(-1).p_device,'Mobile');assert.equal(logs.at(-1).p_browser,'Safari');
  passwordOk=false;result=await request({action:'password',email,password});assert.equal(result.status,400);assert.equal(logs.at(-1).p_staff_id,null);assert.equal(logs.at(-1).p_event,'sign_in_failed');
  passwordOk=true;active=false;result=await request({action:'password',email,password});assert.equal(result.status,400);assert.equal(logs.at(-1).p_event,'sign_in_failed');active=true;
  result=await request({action:'login_request',email});assert.equal(result.status,200);assert.equal(logs.at(-1).p_event,'code_requested');
  result=await request({action:'login_verify',email,code:'000000'});assert.equal(result.status,400);assert.equal(logs.at(-1).p_event,'sign_in_failed');
  result=await request({action:'login_verify',email,code:'123456'});assert.equal(result.status,200);assert.equal(logs.at(-1).p_event,'sign_in');assert.equal(logs.at(-1).p_method,'email_code');
  const before=logs.length;result=await request({action:'logout'},false);assert.equal(result.status,401);assert.equal(logs.length,before);
  validToken=false;result=await request({action:'logout'});assert.equal(result.status,401);assert.equal(logs.length,before);validToken=true;
  result=await request({action:'logout'});assert.equal(result.status,200);assert.equal(logs.at(-1).p_event,'sign_out');
  result=await request({action:'expiry'});assert.equal(result.status,200);assert.equal(logs.at(-1).p_event,'session_expired');
  assert.match(logs.at(-1).p_session_hash,/^[0-9a-f]{64}$/);
  const serialized=JSON.stringify(logs);
  for(const secret of [token,refresh,password,email,sessionId,'123456','203.0.113.1','Fake City','attacker','super_admin'])assert.ok(!serialized.includes(secret),'secret leaked');
  globalThis.__accessMock.admin.rpc=async()=>({error:{code:'PGRST202'}});
  result=await request({action:'password',email,password});assert.equal(result.status,200);
 }finally{delete globalThis.__accessMock;for(const key of ['VITE_SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','VITE_SUPABASE_ANON_KEY','RESEND_API_KEY'])if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key];}
});
