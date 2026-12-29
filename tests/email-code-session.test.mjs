import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const b=await build({entryPoints:['src/utils/emailCodeSession.ts'],bundle:true,format:'esm',platform:'node',write:false});
const h=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
const jwt=id=>'header.'+Buffer.from(JSON.stringify({session_id:id})).toString('base64url')+'.signature';
test('24-hour marker follows the code session through refresh, not other users or password sessions',()=>{
 const oldStorage=globalThis.localStorage,store=new Map();
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k)||null,removeItem:k=>store.delete(k)}});
 try{
  const time=Date.now();const expiry=h.markEmailCodeSession('user-a',jwt('session-a'),time);
  assert.equal(expiry,time+24*60*60*1000);
  assert.equal(h.getEmailCodeSessionExpiry({user:{id:'user-a'},access_token:jwt('session-a')}),expiry);
  assert.equal(h.getEmailCodeSessionExpiry({user:{id:'user-a'},access_token:jwt('password-session')}),null);
  assert.equal(h.getEmailCodeSessionExpiry({user:{id:'other-user'},access_token:jwt('session-a')}),null);
  h.clearEmailCodeSession();assert.equal(h.getEmailCodeSessionExpiry({user:{id:'user-a'},access_token:jwt('session-a')}),null);
 }finally{Object.defineProperty(globalThis,'localStorage',{configurable:true,value:oldStorage});}
});
