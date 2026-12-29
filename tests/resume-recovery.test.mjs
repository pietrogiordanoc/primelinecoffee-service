import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { transform } from 'esbuild';

const workerSource=await readFile(new URL('../public/sw.js',import.meta.url),'utf8');
function installWorker({online=true}={}) {
  const handlers={}, deleted=[], fetched=[];let skipped=false,claimed=false;
  vm.runInNewContext(workerSource,{URL,Response,fetch:async(req,options)=>{
    fetched.push({req,options});if(!online)throw new Error('offline');return new Response('fresh document');
  },self:{location:{origin:'https://synthetic.invalid'},addEventListener:(name,fn)=>handlers[name]=fn,skipWaiting:async()=>{skipped=true;},clients:{claim:async()=>{claimed=true;}}},caches:{keys:async()=>['plforms-old','plforms-v4-20260811','other-app'],delete:async key=>deleted.push(key)}});
  return {handlers,deleted,fetched,get skipped(){return skipped},get claimed(){return claimed}};
}
test('worker claims updated version and removes only its own unsafe legacy caches',async()=>{
  const w=installWorker();let pending;w.handlers.install({waitUntil:p=>pending=p});await pending;assert.equal(w.skipped,true);
  w.handlers.activate({waitUntil:p=>pending=p});await pending;assert.deepEqual(w.deleted,['plforms-old','plforms-v4-20260811']);assert.equal(w.claimed,true);
});
test('worker only handles same-origin document navigation with no-store; API, assets and POST bypass',async()=>{
  const w=installWorker();let pending;
  const respondWith=p=>pending=p;
  w.handlers.fetch({request:{method:'GET',mode:'navigate',url:'https://synthetic.invalid/admin'},respondWith});
  assert.equal(await (await pending).text(),'fresh document');assert.equal(w.fetched[0].options.cache,'no-store');
  for(const request of [{method:'GET',mode:'cors',url:'https://synthetic.invalid/.netlify/functions/staff-access'},{method:'GET',mode:'cors',url:'https://synthetic.invalid/assets/index.js'},{method:'GET',mode:'cors',url:'https://example.supabase.co/rest/v1/users'},{method:'POST',mode:'navigate',url:'https://synthetic.invalid/admin'},{method:'GET',mode:'navigate',url:'https://else.invalid/'}]){
    pending=null;w.handlers.fetch({request,respondWith});assert.equal(pending,null);
  }
  assert.equal(w.fetched.length,1);
});
test('offline navigation returns a useful retry page, not cached private content',async()=>{
  const w=installWorker({online:false});let pending;w.handlers.fetch({request:{method:'GET',mode:'navigate',url:'https://synthetic.invalid/admin'},respondWith:p=>pending=p});
  const result=await pending;assert.equal(result.status,503);assert.equal(result.headers.get('Cache-Control'),'no-store');assert.match(await result.text(),/Try again/);
});
test('connection timeout resolves success, propagates error, and bounds a stuck request',async()=>{
  const source=await readFile(new URL('../src/utils/connectionTimeout.ts',import.meta.url),'utf8');
  const {code}=await transform(source,{loader:'ts',format:'esm'});const {withConnectionTimeout}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
  assert.equal(await withConnectionTimeout(Promise.resolve(42),10),42);
  await assert.rejects(withConnectionTimeout(Promise.reject(new Error('offline')),10),/offline/);
  await assert.rejects(withConnectionTimeout(new Promise(()=>{}),10),/timed out/);
});

test('only REST reads are bounded and non-cached; caller cancellation honored; writes/media/auth unchanged',async()=>{
  const source=await readFile(new URL('../src/utils/connectionTimeout.ts',import.meta.url),'utf8');
  const {code}=await transform(source,{loader:'ts',format:'esm'});const {boundedDatabaseReads}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
  const calls=[];const fake=async(input,init)=>{calls.push({input,init});if(init?.signal)return new Promise((_,reject)=>{if(init.signal.aborted)reject(init.signal.reason);else init.signal.addEventListener('abort',()=>reject(init.signal.reason),{once:true});});return new Response('ok');};
  const bound=boundedDatabaseReads(fake,10);
  await assert.rejects(bound('https://synthetic.invalid/rest/v1/users'),/timed out/);assert.equal(calls[0].init.cache,'no-store');
  const controller=new AbortController();const cancelled=bound('https://synthetic.invalid/rest/v1/users',{signal:controller.signal});controller.abort(new Error('caller cancelled'));await assert.rejects(cancelled,/caller cancelled/);
  const write={method:'POST'};await bound('https://synthetic.invalid/rest/v1/rpc/save_report',write);assert.equal(calls[2].init,write);
  await bound('https://synthetic.invalid/auth/v1/token');await bound('https://synthetic.invalid/storage/v1/object/file');assert.equal(calls[3].init,undefined);assert.equal(calls[4].init,undefined);
});
