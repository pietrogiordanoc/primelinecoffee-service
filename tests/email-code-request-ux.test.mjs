import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const b=await build({entryPoints:['src/utils/emailCodeRequest.ts'],bundle:true,format:'esm',platform:'node',write:false});
const h=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
test('UI requires explicit provider acceptance, rejects old generic success and clears OTP state on Back',()=>{
 assert.equal(h.acceptedEmailCodeRequest(true,{success:true,message:'A sign-in code has been sent.'}),true);
 for(const body of [null,undefined,{},false,{message:'If an active account matches…'},{success:false},{success:'true'},{error:'Failure'}])assert.equal(h.acceptedEmailCodeRequest(true,body),false);
 assert.equal(h.acceptedEmailCodeRequest(false,{success:true}),false);
 const entered='example-fixture@example.invalid';
 assert.deepEqual(h.returnToEmailStep(entered),{email:entered,codeRequested:false,code:'',error:''});
});
