import test from 'node:test';
import assert from 'node:assert/strict';
import { PRINT_PAGE_SETUP, resolvePageSetup } from './printUtils.ts';

test('each document prints on its own paper size', () => {
  assert.deepEqual(resolvePageSetup('registry-report', undefined, []), { size: 'legal landscape', margin: '8mm' });
  assert.deepEqual(resolvePageSetup('transmittal', undefined, []), { size: 'letter portrait', margin: '12mm' });
  assert.equal(resolvePageSetup('unknown-doc', undefined, []), null);
  for (const setup of Object.values(PRINT_PAGE_SETUP)) assert.match(setup.size, /^[A-Za-z0-9 .]+$/);
});

test('an explicit paper size wins and keeps the document margin; unsafe values are ignored', () => {
  assert.deepEqual(resolvePageSetup('masterlist', '13in 8.5in', []), { size: '13in 8.5in', margin: '8mm' });
  assert.deepEqual(resolvePageSetup('masterlist', 'A4; } body { display:none', []), { size: 'legal landscape', margin: '8mm' });
});

test("certificates print on the template's own paper with no margin", () => {
  assert.deepEqual(resolvePageSetup('certificate', undefined, ['mx-auto', 'certificate-page-folio-landscape']), { size: '13in 8.5in', margin: '0' });
  assert.deepEqual(resolvePageSetup('certificate', undefined, ['certificate-page-letter-portrait']), { size: 'letter portrait', margin: '0' });
  assert.deepEqual(resolvePageSetup('certificate', undefined, []), { size: 'A4 portrait', margin: '0' });
});

test('a chosen margin is used when it is a plain length; anything else keeps the default', () => {
  assert.deepEqual(resolvePageSetup('masterlist', '13in 8.5in', [], '0.25in'), { size: '13in 8.5in', margin: '0.25in' });
  assert.deepEqual(resolvePageSetup('masterlist', undefined, [], '1in; color:red'), { size: 'legal landscape', margin: '8mm' });
});
