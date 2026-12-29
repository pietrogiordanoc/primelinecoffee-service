import {test} from 'node:test';import assert from 'node:assert/strict';import {parsePastedEmailCode} from '../src/utils/emailCodeInput.ts';
test('paste accepts code or unique code in email, rejects partial and ambiguous input',()=>{
 assert.equal(parsePastedEmailCode('012345'),'012345');assert.equal(parsePastedEmailCode('012-345'),'012345');assert.equal(parsePastedEmailCode('Your sign-in code: 123456\nExpires in 10 minutes.'),'123456');assert.equal(parsePastedEmailCode('012345 012345'),'012345');assert.equal(parsePastedEmailCode('123456 and 654321'),null);assert.equal(parsePastedEmailCode('1234567'),null);assert.equal(parsePastedEmailCode('12345'),null);
});
