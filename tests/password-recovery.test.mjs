import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const bundle=await build({entryPoints:['netlify/functions/_shared/password-recovery.ts'],bundle:true,format:'esm',platform:'node',write:false});
const h=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const token='a'.repeat(56),email='staff@example.invalid',active={id:'active-user',email,email_confirmed_at:'confirmed'};
const mock=()=>{const calls=[];return {calls,deps:{
 rate:async(kind,identity,ip)=>{calls.push(['rate',kind,identity,ip]);return true;},
 staff:async value=>{calls.push(['staff',value]);return {id:active.id,email};},
 authUser:async id=>{calls.push(['authUser',id]);return active;},
 token:async address=>{calls.push(['token',address]);return token;},
 mail:async(address,secret)=>{calls.push(['mail',address,secret]);},
 verify:async value=>{calls.push(['verify',value]);return active;},
 update:async password=>{calls.push(['update',password]);return true;},
 signOut:async()=>{calls.push(['signOut']);},
}};};
test('requests use verified active auth email only, reject inactive, mismatch, invalid and rate limited',async()=>{
 let {calls,deps}=mock();
 await h.requestPasswordRecovery(deps,' STAFF@example.invalid ','203.0.113.1');
 assert.deepEqual(calls.map(x=>x[0]),['rate','staff','authUser','token','mail']);
 assert.deepEqual(calls.at(-1),['mail',email,token]);
 for(const patch of [
  {staff:async()=>null},
  {staff:async()=>({id:'mismatch',email:'other@example.invalid'})},
  {authUser:async()=>({...active,email:'other@example.invalid'})},
  {authUser:async()=>({...active,email_confirmed_at:null})},
  {rate:async()=>false},
 ]) {
  ({calls,deps}=mock());Object.assign(deps,patch);
  await h.requestPasswordRecovery(deps,email,'203.0.113.1');assert.ok(!calls.some(x=>x[0]==='mail'||x[0]==='token'));
 }
 ({calls,deps}=mock());await h.requestPasswordRecovery(deps,'invalid address','203.0.113.1');assert.equal(calls.length,0);
});
test('reset verifies server-side, checks account again and never changes inactive or mismatched identities',async()=>{
 let {calls,deps}=mock();
 assert.equal(await h.finishPasswordRecovery(deps,token,'new strong password','203.0.113.1'),true);
 assert.deepEqual(calls.map(x=>x[0]),['rate','verify','staff','update','signOut']);
 for(const patch of [{staff:async()=>null},{staff:async()=>({id:'different',email})},{verify:async()=>null},{rate:async()=>false}]) {
  ({calls,deps}=mock());Object.assign(deps,patch);
  assert.equal(await h.finishPasswordRecovery(deps,token,'new strong password','203.0.113.1'),false);
  assert.ok(!calls.some(x=>x[0]==='update'));
 }
 ({calls,deps}=mock());assert.equal(await h.finishPasswordRecovery(deps,token,'short','203.0.113.1'),false);assert.equal(calls.length,0);
 ({calls,deps}=mock());deps.update=async()=>false;assert.equal(await h.finishPasswordRecovery(deps,token,'new strong password','203.0.113.1'),false);assert.deepEqual(calls.at(-1),['signOut']);
});
test('link uses canonical HTTPS origin and fragment, template never includes a password',()=>{
 const link=h.recoveryLink(token);const parsed=new URL(link);
 assert.equal(parsed.origin,'https://coffeeservice.primelinecoffee.com');assert.equal(parsed.pathname,'/reset-password');assert.equal(parsed.search,'');assert.equal(parsed.hash,'#recovery_token='+token);
 assert.ok(h.recoveryEmail(token).includes(link));
 assert.ok(!h.recoveryEmail(token).includes('temporary password'));
 const hash=h.recoveryHash('synthetic-secret','identity','staff@example.invalid');
 assert.match(hash,/^[0-9a-f]{64}$/);assert.notEqual(hash,h.recoveryHash('synthetic-secret','ip','staff@example.invalid'));
});

test('login codes are bound to an existing account, one-time challenge and post-verification eligibility',async()=>{
 const code='123456',calls=[];
 let consumed=false,enabled=true;
 const deps={
  rate:async(kind,identity,ip)=>{calls.push(['rate',kind]);return true;},
  staff:async value=>enabled?{id:active.id,email}:null,
  authUser:async id=>active,
  generate:async(address,id)=>{calls.push(['generate',address,id]);return code;},
  issue:async(address,id,secret)=>{calls.push(['issue',address,id,secret]);consumed=false;return true;},
  consume:async(address,id,secret)=>{calls.push(['consume',address,id,secret]);if(consumed||secret!==code)return false;consumed=true;return true;},
  mail:async(address,secret)=>{calls.push(['mail',address,secret]);},
  verify:async(address,secret)=>{calls.push(['verify',address,secret]);return {user:active,session:{access_token:'access',refresh_token:'refresh'}};},
  denySession:async()=>{calls.push(['deny']);},
 };
 await h.requestEmailLogin(deps,email,'ip');
 assert.deepEqual(calls.map(x=>x[0]),['rate','generate','issue','mail']);
 assert.equal(await h.verifyEmailLogin(deps,email,'999999','ip'),null);
 assert.ok(!calls.some(x=>x[0]==='verify'));
 const session=await h.verifyEmailLogin(deps,email,code,'ip');
 assert.deepEqual(session,{accountId:active.id,access_token:'access',refresh_token:'refresh'});
 assert.equal(await h.verifyEmailLogin(deps,email,code,'ip'),null);
 await h.requestEmailLogin(deps,email,'ip');
 deps.verify=async()=>{enabled=false;return {user:active,session:{access_token:'no',refresh_token:'no'}};};
 assert.equal(await h.verifyEmailLogin(deps,email,code,'ip'),null);assert.deepEqual(calls.at(-1),['deny']);
 enabled=false;const before=calls.filter(x=>x[0]==='mail').length;
 await h.requestEmailLogin(deps,email,'ip');assert.equal(calls.filter(x=>x[0]==='mail').length,before);
 assert.ok(h.loginCodeEmail(code).includes(code));assert.ok(!h.loginCodeEmail(code).includes('recovery_token'));
});
