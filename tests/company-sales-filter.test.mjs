import assert from 'node:assert/strict';
import test from 'node:test';
import { sourceSalespeople, matchesSalesperson, exactSalesRepresentative } from '../src/utils/companySalesFilter.ts';
test('imported name and confirmed staff links filter independently',()=>{
 const rows=[{source_salesperson:'Triveli'},{source_salesperson:' triveli '},{source_salesperson:'Evargo',sales_representative_id:'staff-1'},{}, {sales_representative_id:'staff-2'}];
 assert.deepEqual(sourceSalespeople(rows).map(r=>r.value),['source:evargo','source:triveli']);
 assert.equal(rows.filter(row=>matchesSalesperson(row,'source:triveli')).length,2);
 assert.equal(rows.filter(row=>matchesSalesperson(row,'staff:staff-1')).length,1);
 assert.equal(rows.filter(row=>matchesSalesperson(row,'no-salesperson')).length,1);
 assert.equal(rows.filter(row=>matchesSalesperson(row,'unlinked')).length,3);
 assert.equal(matchesSalesperson(rows[2],'source:evargo'),true);
});
test('only unique exact active normalized staff names are suggested',()=>{
 const staff=[{id:'one',full_name:'Sofía Lorenzo',email:'synthetic@example.invalid',is_active:true}];
 assert.equal(exactSalesRepresentative(' SOFÍA  LORENZO ',staff)?.id,'one');
 assert.equal(exactSalesRepresentative('Sofia Lorenzo',staff),undefined);
 assert.equal(exactSalesRepresentative('Lorenzo',staff),undefined);
 assert.equal(exactSalesRepresentative('Sofía Lorenzo',[...staff,{...staff[0],id:'two'}]),undefined);
 assert.equal(exactSalesRepresentative('Sofía Lorenzo',[{...staff[0],is_active:false}]),undefined);
});
