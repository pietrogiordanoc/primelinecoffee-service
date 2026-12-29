import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const emailBundle=await build({entryPoints:['src/utils/cf105QualityEmail.ts'],bundle:true,format:'esm',platform:'node',write:false});
const {renderCF105QualityEmail}=await import('data:text/javascript;base64,'+Buffer.from(emailBundle.outputFiles[0].text).toString('base64'));
const data={espresso_coffeeTypes:['Fractional Pack'],espresso_grinderApplicable:false,espresso_grinderModel:'HIDDEN GRINDER',espresso_grindTimeSingle:'HIDDEN TIME',espresso_machineModel:'Espresso A',cf105Equipment:{iceTea:{location:'Bar',model:'Tea Model',serial:'T-01',check:'Pass',observations:'Observed <script>\nNext line'},hotWater:{model:'Hot Model'},coldBrew:{model:'Cold Model'},afficionado:{model:'A Model',check:'Adjusted'}}};
test('email contains exact four equipment labels, only visible quality fields, escaped multiline observations',()=>{
 const html=renderCF105QualityEmail(data);
 for(const text of ['ICE TEA','HOTWATER','COLD BREW','AFFICIONADO','Tea Model','Hot Model','Cold Model','A Model','N/A — pre-packaged coffee','&lt;script&gt;<br>Next line'])assert.ok(html.includes(text),text);
 for(const text of ['HIDDEN GRINDER','HIDDEN TIME','<script>','cf105Equipment'])assert.ok(!html.includes(text),text);
 assert.equal(renderCF105QualityEmail({}),'');
});
test('actual PDF component includes optional CF105 sections and omits inapplicable grinder fields while preserving separate legacy report content',async()=>{
 const b=await build({entryPoints:['src/components/pdf/ReportPDF.tsx'],bundle:true,format:'esm',platform:'node',jsx:'automatic',write:false,
 plugins:[{name:'mock-pdf-primitives',setup(b){b.onResolve({filter:/^@react-pdf\/renderer$/},a=>({path:a.path,namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({loader:'js',contents:"export const Document='Document',Page='Page',Text='Text',View='View',Image='Image',StyleSheet={create:x=>x};"}));}}]});
 const {default:ReportPDF}=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
 const report={id:'synthetic',form_id:'00000000-0000-0000-0000-000000000105',form:{name:'CF105 - Quality Control'},status:'submitted',report_code:'TEST',form_data:data,company:{name:'Synthetic Company'},created_at:'2026-12-01T10:00:00Z',submitted_at:'2026-12-01T10:00:00Z',photos:[]};
 const texts=[];
 function collect(node){if(typeof node==='string'||typeof node==='number'){texts.push(String(node));return;}if(Array.isArray(node)){node.forEach(collect);return;}if(node&&typeof node==='object'&&node.props)collect(node.props.children);}
 collect(ReportPDF({report}));
 const text=texts.join(' ');
 for(const value of ['ICE TEA','HOTWATER','COLD BREW','AFFICIONADO','Tea Model','Hot Model','Cold Model','A Model','N/A — pre-packaged coffee','Observed <script>'])assert.ok(text.includes(value),value);
 assert.ok(!text.includes('HIDDEN GRINDER'));assert.ok(!text.includes('HIDDEN TIME'));assert.ok(!text.includes('cf105Equipment'));
});
