import {test} from 'node:test';
import assert from 'node:assert/strict';
import {restoreReportSignature,persistReportSignature} from '../src/utils/reportSignature.ts';
const image='data:image/png;base64,AAAA';
const url='https://example.test/signature.png';
test('draft signature roundtrip works without Storage; old fallback and explicit clear',async()=>{
 let calls=0; const upload=async()=>{calls++;return url;};
 const stored=await persistReportSignature(image,true,upload);
 assert.equal(stored,image); assert.equal(restoreReportSignature(stored,image),image);
 assert.equal(restoreReportSignature(null,image),image); assert.equal(restoreReportSignature(url,null),url);
 assert.equal(await persistReportSignature('',true,upload),null); assert.equal(await persistReportSignature('',false,upload),null); assert.equal(restoreReportSignature(null,null),'');
 assert.equal(calls,0);
});
test('final report uploads a new signature, preserves a prior URL, and never drops a failed upload',async()=>{
 let calls=0; const upload=async()=>{calls++;return url;};
 assert.equal(await persistReportSignature(image,false,upload),url);
 assert.equal(await persistReportSignature(url,false,upload),url);
 assert.equal(calls,1);
 await assert.rejects(persistReportSignature(image,false,async()=>{throw new Error('failed');}),/failed/);
 await assert.rejects(persistReportSignature(image,false,async()=>''),/could not be uploaded/);
});
