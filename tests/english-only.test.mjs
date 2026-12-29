import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'vite';
import ts from 'typescript';

test('runtime translations are English only even with previous Spanish preference', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: () => 'es', setItem: () => {}, removeItem: () => {} },
  });
  const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { default: i18n } = await server.ssrLoadModule('/src/i18n/config.ts');
    assert.equal(i18n.language, 'en');
    assert.deepEqual(Object.keys(i18n.store.data), ['en']);
    assert.equal(i18n.t('nav.home'), 'Home');
    assert.equal(i18n.t('amend.title'), 'Amend Report');
    await i18n.changeLanguage('es');
    assert.equal(i18n.t('nav.home'), 'Home');
    assert.equal(i18n.t('history.drafts'), 'Drafts');
  } finally {
    await server.close();
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  }
});

async function files(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const result = await Promise.all(entries.map(entry => entry.isDirectory() ? files(`${dir}/${entry.name}`) : `${dir}/${entry.name}`));
  return result.flat();
}
test('all translation keys and known locale-sensitive interface controls are English', async () => {
  const dictionary=JSON.parse(await readFile('src/i18n/locales/en.json','utf8'));
  const rootFiles=(await files('src')).filter(path=>/\.(tsx?|jsx?)$/.test(path));
  let count=0;
  for(const path of rootFiles) {
    const source=await readFile(path,'utf8');
    assert.doesNotMatch(source,/LanguageDetector|<LanguageToggle\b|\btoLocale(?:DateString|TimeString|String)\(\)/,path);
    const tree=ts.createSourceFile(path,source,ts.ScriptTarget.Latest,true);
    function visit(node) {
      if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&node.expression.text==='t'&&node.arguments.length&&ts.isStringLiteral(node.arguments[0])) {
        const key=node.arguments[0].text;
        const value=key.split('.').reduce((entry,k)=>entry?.[k],dictionary);
        assert.equal(typeof value,'string',`${path}: ${key}`);
        count++;
      }
      ts.forEachChild(node,visit);
    }
    visit(tree);
  }
  assert.ok(count>0);
  const select=await readFile('src/components/ui/Select.tsx','utf8');
  const signature=await readFile('src/components/ui/SignaturePad.tsx','utf8');
  assert.match(select,/>Select…<\/option>/);
  assert.match(signature,/Sign here with your finger or mouse/);
  assert.match(signature,/Clear signature/);
  assert.match(signature,/Signature captured/);
});
