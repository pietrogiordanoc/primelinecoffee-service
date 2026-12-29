import assert from 'node:assert/strict';
import test from 'node:test';
import {catalogSelection, manualParts, invalidUsedPart, parsePartsRows, normalizeSearch} from '../src/utils/partsCatalog.ts';
test('preserves legacy parts and marks only explicit Other entries', () => {
 const catalog = catalogSelection({id:'id-1',code:'P001',description:'Example',is_active:true}, 2);
 const other = {name:'Manual item',quantity:1,source:'other'};
 const legacy = {name:'Existing part',quantity:3};
 assert.equal(catalog.code, 'P001'); assert.equal(catalog.name,'Example');
 assert.deepEqual(manualParts({equipmentRecords:[{parts_used:[catalog,other,legacy]}]}), [other]);
 assert.deepEqual(manualParts({equipmentRecords:[null,{}]}), []);
 assert.equal(invalidUsedPart(catalog),false);
 assert.equal(invalidUsedPart({name:' ',quantity:1}),true);
 assert.equal(invalidUsedPart({name:'Test',quantity:0}),true);
 assert.equal(invalidUsedPart({name:'Test',quantity:1.5}),true);
});
test('import recognizes provided headings, ignores repeated physical inventory and rejects conflicts', () => {
 const rows = [['Item ID','Item name','Cabinet'],['P-001','Part name','A'],['P-001','Part name','B'],['P-002','Part B','C']];
 assert.deepEqual(parsePartsRows(rows), [{code:'P-001',description:'Part name'},{code:'P-002',description:'Part B'}]);
 assert.throws(()=>parsePartsRows([...rows,['p-001','Conflicting name','D']]), /conflicting/);
 assert.throws(()=>parsePartsRows([['other','stuff']]), /sheet must contain/);
 assert.equal(normalizeSearch('  P-001  '),'P-001');
});
