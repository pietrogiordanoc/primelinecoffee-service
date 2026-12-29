import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const b=await build({entryPoints:['src/utils/cf105Quality.ts'],bundle:true,format:'esm',platform:'node',write:false});
const h=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
test('four optional equipment sections round-trip with exact labels and no invented default readings',()=>{
 const empty=h.emptyCF105ExtraEquipment();
 assert.deepEqual(h.CF105_EXTRA_SECTIONS.map(s=>s.label),['ICE TEA','HOTWATER','COLD BREW','AFFICIONADO']);
 assert.deepEqual(h.serializeCF105ExtraEquipment(empty),{});
 for(const [index,{key}] of h.CF105_EXTRA_SECTIONS.entries()){
  empty[key]={location:'Area '+index,model:'Model '+index,serial:'Serial '+index,check:index%2?'Adjusted':'Pass',observations:'Observed '+index+'\nSecond line'};
 }
 const saved={cf105Equipment:h.serializeCF105ExtraEquipment(empty)};
 assert.deepEqual(h.restoreCF105ExtraEquipment(saved),empty);
 const rendered=h.cf105QualitySections(saved);
 assert.deepEqual(rendered.map(section=>section.title),['ICE TEA','HOTWATER','COLD BREW','AFFICIONADO']);
 assert.equal(rendered[2].rows.find(r=>r.label==='Observations').value,'Observed 2\nSecond line');
 assert.deepEqual(h.cf105QualitySections({}),[]);
});
test('Fractional Pack without Beans suppresses grinder checks, mixed Beans still shows them, legacy saved reports retain history',()=>{
 assert.equal(h.cf105GrinderApplicable(['Kimbo','Fractional Pack']),false);
 assert.equal(h.cf105GrinderApplicable(['Fractional Pack','Beans']),true);
 assert.equal(h.cf105GrinderApplicable(['Beans']),true);
 assert.equal(h.cf105GrinderApplicable([]),true);
 assert.equal(h.cf105GrinderApplicable(['Cold Brew']),true);
 const raw={espresso_coffeeTypes:['Fractional Pack'],espresso_grinderModel:'historical grinder',espresso_grinderSerial:'history serial',espresso_grindTimeSingle:'8',espresso_machineModel:'Model A',espresso_doseStatus:'Ok'};
 let rendered=h.cf105QualitySections(raw);
 assert.equal(rendered[0].rows.find(r=>r.label==='Grinder Model').value,'historical grinder'); // historical no flag
 rendered=h.cf105QualitySections({...raw,espresso_grinderApplicable:false});
 assert.ok(!rendered[0].rows.some(r=>r.label==='Grinder Model'||r.label==='Grinder Serial'||r.label.includes('Grind Out')));
 assert.equal(rendered[0].rows.find(r=>r.label==='Grinder').value,'N/A — pre-packaged coffee');
 assert.equal(rendered[0].rows.find(r=>r.label==='Machine Model').value,'Model A');
 assert.equal(raw.espresso_grinderModel,'historical grinder'); // source not cleared
 assert.ok(h.cf105QualitySections({...raw,espresso_grinderApplicable:true})[0].rows.some(r=>r.label==='Grinder Model'));
 const nested=h.cf105QualitySections({coffee:{location:'Legacy nested',grinderModel:'Old grinder',volumeStatus:'Ok'}});
 assert.equal(nested[0].rows.find(r=>r.label==='Grinder Model').value,'Old grinder');
 assert.equal(nested[0].rows.find(r=>r.label==='Water Volume').value,'Ok');
 assert.equal(h.isCF105Report(h.CF105_QUALITY_FORM_ID,'Other'),true);
 assert.equal(h.isCF105Report(null,'CF105 - Quality Control'),true);
 assert.equal(h.isCF105Report(null,'CF103 - Equipment'),false);
 assert.equal(h.isCF105QualityDataKey('espresso_grinderModel'),true);
 assert.equal(h.isCF105QualityDataKey('cf105Equipment'),true);
 assert.equal(h.isCF105QualityDataKey('additionalNotes'),false);
});
