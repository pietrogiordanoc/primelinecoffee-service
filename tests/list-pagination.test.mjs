import test from 'node:test';
import assert from 'node:assert/strict';
import { pageCount, clampPage, pageWindow, resultRange } from '../src/utils/pagination.ts';

test('compact page window includes boundaries, current and ellipses', () => {
  assert.deepEqual(pageWindow(1,1),[1]);
  assert.deepEqual(pageWindow(7,4),[1,2,3,4,5,6,7]);
  assert.deepEqual(pageWindow(31,1),[1,2,3,4,5,'end-ellipsis',31]);
  assert.deepEqual(pageWindow(31,15),[1,'start-ellipsis',14,15,16,'end-ellipsis',31]);
  assert.deepEqual(pageWindow(31,31),[1,'start-ellipsis',27,28,29,30,31]);
  for(let total=1;total<100;total++) for(let page=1;page<=total;page++) {
    const tokens=pageWindow(total,page);
    assert.ok(tokens.length<=7);
    assert.equal(tokens[0],1);
    assert.equal(tokens.at(-1),total);
    assert.ok(tokens.includes(page));
    const numbers=tokens.filter(t=>typeof t==='number');
    assert.equal(new Set(numbers).size,numbers.length);
    assert.deepEqual(numbers,[...numbers].sort((a,b)=>a-b));
  }
});

test('counts and indexes clamp after filtering, deleting or changing size', () => {
  assert.equal(pageCount(768,25),31);
  assert.deepEqual(resultRange(768,25,31),[751,768]);
  assert.equal(clampPage(31,25,25),1);
  assert.equal(clampPage(8,51,25),3);
  assert.equal(clampPage(10,0,50),1);
  assert.deepEqual(resultRange(0,25,6),[0,0]);
  assert.deepEqual(resultRange(131,50,3),[101,131]);
  assert.deepEqual(resultRange(131,100,1),[1,100]);
});
