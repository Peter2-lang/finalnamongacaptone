import test from 'node:test';
import assert from 'node:assert/strict';
import { paginateForPrint } from './printPagination.ts';

const rows = (n: number, brgy = 'Otama') => Array.from({ length: n }, (_, i) => ({ id: `${brgy}-${i}`, barangay: brgy }));

test('records are split into pages with continuous row numbers', () => {
  const pages = paginateForPrint(rows(45), 20);
  assert.deepEqual(pages.map(p => p.rows.length), [20, 20, 5]);
  assert.deepEqual(pages.map(p => p.firstRowNumber), [1, 21, 41]);
  assert.deepEqual(pages.map(p => `${p.groupPage}/${p.groupPages}`), ['1/3', '2/3', '3/3']);
});

test('each barangay can start on its own page, in alphabetical order', () => {
  const pages = paginateForPrint([...rows(3, 'Otama'), ...rows(25, 'Ambacon'), ...rows(1, '')], 20, r => r.barangay);
  assert.deepEqual(pages.map(p => [p.group, p.rows.length]), [['Ambacon', 20], ['Ambacon', 5], ['Otama', 3], ['Unassigned', 1]]);
  assert.deepEqual(pages.map(p => p.firstRowNumber), [1, 21, 26, 29]);
});

test('an empty report still has one page, and bad sizes fall back to 20', () => {
  assert.equal(paginateForPrint([], 20).length, 1);
  assert.equal(paginateForPrint(rows(25), 0)[0].rows.length, 20);
});

test('first page leaves room for the summary and the last page for the signatures', () => {
  const rows = Array.from({ length: 17 }, (_, i) => i + 1);
  const pages = paginateForPrint(rows, 20, undefined, { firstPageReserve: 4, lastPageReserve: 5 });
  assert.deepEqual(pages.map(p => p.rows.length), [16, 1]);
  assert.deepEqual(pages.map(p => p.firstRowNumber), [1, 17]);
  assert.equal(pages.reduce((n, p) => n + p.rows.length, 0), 17);
  const big = paginateForPrint(Array.from({ length: 50 }, (_, i) => i), 20, undefined, { firstPageReserve: 4, lastPageReserve: 5 });
  assert.deepEqual(big.map(p => p.rows.length), [16, 20, 14]);
  // 16 rows on a single page: 16 > 20 - 4 - 5, so the signatures move with the last rows to page 2.
  assert.deepEqual(paginateForPrint(Array.from({ length: 16 }, (_, i) => i), 20, undefined, { firstPageReserve: 4, lastPageReserve: 5 }).map(p => p.rows.length), [11, 5]);
  assert.deepEqual(paginateForPrint([], 20, undefined, { firstPageReserve: 4, lastPageReserve: 5 }).map(p => p.rows.length), [0]);
});
