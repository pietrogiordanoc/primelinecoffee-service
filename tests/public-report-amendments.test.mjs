import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const b=await build({entryPoints:['src/utils/publicReportAmendments.ts'],bundle:true,format:'esm',platform:'node',write:false});
const h=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
test('public amendment normalization keeps correction text and an ISO date only, supports legacy shares without amendments',()=>{
 assert.deepEqual(h.normalizePublicReportAmendments(undefined),[]);
 assert.deepEqual(h.normalizePublicReportAmendments([{reason:'Correction\nline 2',created_at:'2026-12-02T10:00:00+00:00',amended_by:'internal-id',amended_data:{private:'secret'}},{reason:'   '},{reason:'Legacy correction',created_at:'not a date'}]),[
 {reason:'Correction\nline 2',created_at:'2026-12-02T10:00:00.000Z'},
 {reason:'Legacy correction',created_at:null}
 ]);
});
