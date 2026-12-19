import test from 'node:test';
import assert from 'node:assert/strict';
import { computePreviewScale } from './FitPagePreview.tsx';

const a4 = { width: 794, height: 1123 };

test('whole page: the certificate fits the panel in both directions', () => {
  const scale = computePreviewScale('page', a4, { width: 700, height: 460 });
  assert.ok(a4.height * scale <= 460 && a4.width * scale <= 700);
  assert.equal(Number(scale.toFixed(3)), Number((460 / 1123).toFixed(3)));
});

test('fit width fills the panel width; 100% and large panels never enlarge', () => {
  assert.equal(computePreviewScale('width', a4, { width: 397, height: 300 }), 0.5);
  assert.equal(computePreviewScale('actual', a4, { width: 300, height: 300 }), 1);
  assert.equal(computePreviewScale('page', a4, { width: 3000, height: 3000 }), 1);
  assert.equal(computePreviewScale('page', { width: 0, height: 0 }, { width: 300, height: 300 }), 1);
});
