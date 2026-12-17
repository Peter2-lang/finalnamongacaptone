import test from 'node:test';
import assert from 'node:assert/strict';
import { HEAT_GRADIENT, HEAT_GRADIENT_CSS, peakCellWeight } from './heatMath.ts';

test('peak weight is the busiest cell, so one cluster of farms is the hottest colour', () => {
  const cluster = Array.from({ length: 12 }, (_, i) => ({ x: 100 + i, y: 100 + i, weight: 1 }));
  const scattered = [{ x: 400, y: 400, weight: 1 }, { x: 600, y: 50, weight: 1 }];
  assert.equal(peakCellWeight([...cluster, ...scattered], 40), 12);
  assert.equal(peakCellWeight(scattered, 40), 1);
  assert.equal(peakCellWeight([], 40), 0);
});

test('gradient runs from transparent blue to red, and the legend uses the same stops', () => {
  assert.equal(HEAT_GRADIENT[0][0], 0);
  assert.equal(HEAT_GRADIENT.at(-1)![0], 1);
  assert.match(HEAT_GRADIENT[0][1], /rgba\(.*, 0\)/);
  assert.match(HEAT_GRADIENT_CSS, /^linear-gradient\(to right, rgba\(37, 99, 235, 0\) 0%.*rgb\(220, 38, 38\) 100%\)$/);
});
