import test from 'node:test';
import assert from 'node:assert/strict';
import { MIN_TABLE_FONT_PX, REPORT_PAPERS, fitTable, normalizeReportSettings, pageGeometry, reportColumnWeights } from './reportLayout.ts';
import { applyReportDraft, draftWithAdd, draftWithDelete, draftWithEdit, EMPTY_DRAFT, reportTotals, sanitizeDraft } from './reportDraft.ts';
import { reportMatrix } from './reportExport.ts';
import { resolvePageSetup } from './printUtils.ts';

test('page geometry: real paper sizes, orientation swaps, margins come off both sides', () => {
  const folio = pageGeometry({ paper: 'folio', orientation: 'landscape', margins: 'normal', density: 'standard' });
  assert.deepEqual([folio.pageWidthIn, folio.pageHeightIn, folio.contentWidthPx, folio.cssPageSize, folio.cssMargin], [13, 8.5, 1152, '13in 8.5in', '0.5in']);
  const a4 = pageGeometry({ paper: 'a4', orientation: 'portrait', margins: 'wide', density: 'standard' });
  assert.equal(a4.contentWidthPx, Math.floor((8.27 - 2) * 96));
  // the print rule accepts every geometry this module produces
  for (const paper of REPORT_PAPERS) for (const orientation of ['portrait', 'landscape'] as const) for (const margins of ['normal', 'narrow', 'wide'] as const) {
    const g = pageGeometry({ paper, orientation, margins, density: 'standard' });
    assert.deepEqual(resolvePageSetup('official-report', g.cssPageSize, [], g.cssMargin), { size: g.cssPageSize, margin: g.cssMargin });
  }
});

test('auto-fit: more columns or narrower paper shrink the text, never past the minimum, widths add up to 100%', () => {
  const few = fitTable([10, 20, 10], 1152, 'standard');
  const many = fitTable(Array(14).fill(14), 720, 'standard');
  const extreme = fitTable(Array(40).fill(30), 600, 'standard');
  assert.equal(few.fontPx, 10.5);
  assert.ok(many.fontPx < few.fontPx && many.fontPx >= MIN_TABLE_FONT_PX);
  assert.equal(extreme.fontPx, MIN_TABLE_FONT_PX);
  for (const fit of [few, many, extreme]) assert.ok(Math.abs(fit.widthsPct.reduce((a, b) => a + b, 0) - 100) < 0.5);
  assert.ok(fitTable([10, 10], 1152, 'compact').fontPx < fitTable([10, 10], 1152, 'spacious').fontPx);
});

test('header words never get a column narrower than themselves', () => {
  assert.deepEqual(reportColumnWeights([{ weight: 5, label: 'Heads' }, { weight: 30, label: 'Name' }], true).map(Math.round), [4, 7, 30]);
});

test('settings from storage are validated', () => {
  assert.deepEqual(normalizeReportSettings({ paper: 'tabloid' as any, orientation: 'portrait', margins: 'wide', density: 'x' as any }), { paper: 'folio', orientation: 'portrait', margins: 'wide', density: 'standard' });
});

const base = [{ id: 'a', cells: { name: 'ANA', heads: '2', fee: '₱50.00' } }, { id: 'b', cells: { name: 'BEN', heads: '3', fee: '50' } }];
test('report edits: edit, delete and add apply to the report rows only; totals follow', () => {
  let draft = draftWithEdit(EMPTY_DRAFT, base[0], { name: 'ANA CRUZ', heads: '5' });
  draft = draftWithDelete(draft, 'b');
  draft = draftWithAdd(draft, { name: 'NEW', heads: '1' }, 'n1');
  const rows = applyReportDraft(base, draft);
  assert.deepEqual(rows.map(row => [row.id, row.cells.name, row.cells.heads, Boolean(row.edited), Boolean(row.added)]), [['a', 'ANA CRUZ', '5', true, false], ['n1', 'NEW', '1', false, true]]);
  assert.equal(base[0].cells.name, 'ANA');
  assert.deepEqual(reportTotals(rows, [{ key: 'name', label: 'Name', weight: 10 }, { key: 'heads', label: 'Heads', weight: 5, numeric: true }, { key: 'fee', label: 'Fee', weight: 8, numeric: true }]), { heads: '6', fee: '50' });
  // editing / deleting an added row changes that row, not the generated rows
  const edited = draftWithEdit(draft, rows[1], { heads: '4' });
  assert.equal(applyReportDraft(base, edited)[1].cells.heads, '4');
  assert.equal(applyReportDraft(base, draftWithDelete(edited, 'n1')).length, 1);
  assert.deepEqual(sanitizeDraft({ edits: 'x', deleted: [1, 'b'], added: [{ id: 'q', cells: { a: 1 } }, null] }), { edits: {}, deleted: ['b'], added: [{ id: 'q', cells: { a: '1' }, added: true }] });
});

test('export matrix: numbered rows, visible columns only, TOTAL label in the first text column', () => {
  const columns = [{ key: 'name', label: 'Name', weight: 10 }, { key: 'heads', label: 'Heads', weight: 5, numeric: true }];
  const matrix = reportMatrix({ columns, rows: base, numbered: true, totals: { heads: '5' } });
  assert.deepEqual(matrix.header, ['#', 'Name', 'Heads']);
  assert.deepEqual(matrix.body, [['1', 'ANA', '2'], ['2', 'BEN', '3']]);
  assert.deepEqual(matrix.totals, ['', 'TOTAL', '5']);
});
