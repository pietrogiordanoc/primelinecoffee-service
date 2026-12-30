import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('both mobile report forms can open and confirm the signature without orientation gating', async () => {
  const pad = await readFile('src/components/ui/SignaturePad.tsx', 'utf8');
  assert.doesNotMatch(pad, /orientation:\s*landscape|Rotate your phone|unlock screen rotation|if\s*\(!landscape\)/i);
  assert.match(pad, /<SignatureCanvas expanded key=\{revision\} value=\{draft\} onChange=\{setDraft\} \/>/);
  assert.match(pad, /onClick=\{finish\}/);
  assert.match(pad, /props\.onChange\(draft\)/);
  assert.match(pad, /flex-1 min-h-0 overflow-hidden/);
  assert.match(pad, /absolute inset-0 block h-full/);
  assert.match(pad, /new ResizeObserver\(resize\)/);
  assert.match(pad, /original\.current = snapshot\(canvas\)/);
  for (const file of ['FillReport.tsx', 'FillReportCF105.tsx']) {
    const form = await readFile('src/pages/technician/' + file, 'utf8');
    assert.match(form, /<SignaturePad\b/);
  }
});
