import assert from 'node:assert/strict';
import test from 'node:test';
import { companySalespersonName } from '../src/utils/companySalesFilter.ts';

test('company card prefers the explicitly linked active person and retains imported fallback', () => {
  const staff = [
    { id: 'one', full_name: 'Current Staff Name', is_active: true },
    { id: 'two', full_name: 'Inactive Staff Name', is_active: false },
    { id: 'three', full_name: 'Another Staff Name', is_active: true },
  ];
  assert.equal(companySalespersonName({ sales_representative_id: 'one', source_salesperson: 'Imported name' }, staff), 'Current Staff Name');
  assert.equal(companySalespersonName({ sales_representative_id: 'two', source_salesperson: 'Imported name' }, staff), 'Imported name');
  assert.equal(companySalespersonName({ sales_representative_id: 'unavailable', source_salesperson: 'Imported name' }, staff), 'Imported name');
  assert.equal(companySalespersonName({ sales_representative_id: 'one', source_salesperson: 'Imported name' }, []), 'Imported name');
  assert.equal(companySalespersonName({ source_salesperson: '  Imported Name  ' }, staff), 'Imported Name');
  assert.equal(companySalespersonName({ source_salesperson: 'Another Staff Name' }, staff), 'Another Staff Name');
  assert.equal(companySalespersonName({ source_salesperson: '  ' }, staff), 'Unassigned');
  assert.equal(companySalespersonName({ sales_representative_id: 'two' }, staff), 'Unassigned');
});

test('a branch displays its own assignment rather than its parent', () => {
  const staff = [{ id: 'parent-rep', full_name: 'Parent Salesperson', is_active: true }];
  const parent = { sales_representative_id: 'parent-rep', source_salesperson: 'Source Parent' };
  const branch = { source_salesperson: 'Branch Salesperson' };
  assert.equal(companySalespersonName(parent, staff), 'Parent Salesperson');
  assert.equal(companySalespersonName(branch, staff), 'Branch Salesperson');
  assert.equal(companySalespersonName({}, staff), 'Unassigned');
});
