import test from 'node:test';
import assert from 'node:assert/strict';
import { hasConfiguredLogos, logosAt, normalizePrintLogos, orderedEnabledLogos } from './printLogos.ts';

const png = 'data:image/png;base64,iVBORw0KGgo=';

test('stored print logos are validated: unsafe or empty images are dropped', () => {
  const logos = normalizePrintLogos([
    { id: 'a', name: 'DA', imageUrl: png, position: 'left' },
    { id: 'b', name: 'Bad', imageUrl: 'javascript:alert(1)', position: 'right' },
    { id: 'c', name: 'Remote', imageUrl: 'https://example.org/seal.png', position: 'nowhere' },
    { id: 'a', name: 'Dup id', imageUrl: '/icon.svg', position: 'right', enabled: false },
    null, 'x',
  ]);
  assert.deepEqual(logos.map(l => [l.name, l.position, l.enabled]), [['DA', 'left', true], ['Remote', 'left', true], ['Dup id', 'right', false]]);
  assert.equal(new Set(logos.map(l => l.id)).size, 3);
  assert.deepEqual(normalizePrintLogos('nope'), []);
});

test('logos are placed by position and only enabled ones print', () => {
  const logos = normalizePrintLogos([
    { id: 'r', name: 'Right', imageUrl: png, position: 'right' },
    { id: 'l', name: 'Left', imageUrl: png, position: 'left' },
    { id: 'c', name: 'Center', imageUrl: png, position: 'center' },
    { id: 'off', name: 'Off', imageUrl: png, position: 'left', enabled: false },
  ]);
  assert.deepEqual(logosAt(logos, 'left').map(l => l.id), ['l']);
  assert.deepEqual(orderedEnabledLogos(logos).map(l => l.id), ['l', 'c', 'r']);
  assert.equal(hasConfiguredLogos(logos), true);
  assert.equal(hasConfiguredLogos(logos.map(l => ({ ...l, enabled: false }))), false);
});

test('at most eight logos are kept', () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ id: `l${i}`, name: `L${i}`, imageUrl: png, position: 'left' }));
  assert.equal(normalizePrintLogos(many).length, 8);
});
