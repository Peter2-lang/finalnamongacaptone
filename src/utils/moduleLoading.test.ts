import test from 'node:test';
import assert from 'node:assert/strict';
import { isStaleChunkError } from './moduleLoading.ts';

test('recognises the errors browsers raise for a removed build file', () => {
  assert.equal(isStaleChunkError(new TypeError('Failed to fetch dynamically imported module: https://x/assets/GisMap-abc.js')), true);
  assert.equal(isStaleChunkError(new TypeError('Importing a module script failed.')), true);
  assert.equal(isStaleChunkError(new Error('error loading dynamically imported module')), true);
  assert.equal(isStaleChunkError(new Error('Unable to preload CSS for /assets/index-1.css')), true);
  assert.equal(isStaleChunkError(Object.assign(new Error('The page module did not finish loading.'), { name: 'ModuleLoadTimeout' })), false);
  assert.equal(isStaleChunkError(new Error('Cannot read properties of undefined')), false);
});
