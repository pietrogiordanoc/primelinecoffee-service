import assert from 'node:assert/strict';
import test from 'node:test';
import { serviceFormChoice } from '../src/utils/serviceFormChoice.ts';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { createServer } from 'vite';

const forms = [
  { id: '00000000-0000-0000-0000-000000000103', name: 'CF103 - Equipment Service Report' },
  { id: '00000000-0000-0000-0000-000000000105', name: 'CF105 - Quality Control' },
];

test('form cards separate code and readable title, preserving arbitrary forms', () => {
  assert.deepEqual(serviceFormChoice(forms[0]), { code: 'CF103', title: 'Equipment Service Report', icon: 'service' });
  assert.deepEqual(serviceFormChoice(forms[1]), { code: 'CF105', title: 'Quality Control', icon: 'quality' });
  assert.deepEqual(serviceFormChoice({ id: forms[1].id, name: 'CF105' }), { code: 'CF105', title: 'Quality Control', icon: 'quality' });
  assert.deepEqual(serviceFormChoice({ id: forms[0].id, name: 'CF103' }), { code: 'CF103', title: 'Equipment Service Report', icon: 'service' });
  assert.deepEqual(serviceFormChoice({ id: forms[1].id, name: 'Renamed quality form' }), { code: 'CF105', title: 'Renamed quality form', icon: 'quality' });
  assert.deepEqual(serviceFormChoice({ id: 'custom', name: 'Another report' }), { code: '', title: 'Another report', icon: 'form' });
});

test('both product-like controls use a mobile two-column grid and complete accessible names', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { default: Choices } = await server.ssrLoadModule('/src/components/ui/ServiceFormChoices.tsx');
    const html = renderToStaticMarkup(React.createElement(Choices, { forms, onSelect: () => {} }));
    assert.match(html, /grid-cols-2/);
    assert.equal((html.match(/<button /g) || []).length, 2);
    assert.match(html, /aria-label="Open CF103 Equipment Service Report"/);
    assert.match(html, /aria-label="Open CF105 Quality Control"/);
    assert.match(html, /min-h-\[124px\]/);
    assert.doesNotMatch(html, /\btruncate\b/);
  } finally { await server.close(); }
});
