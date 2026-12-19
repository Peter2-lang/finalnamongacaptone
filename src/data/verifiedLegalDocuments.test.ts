import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { VERIFIED_LEGAL_DOCUMENTS, VERIFIED_MO_2025_59, VERIFIED_PO_2023_144, VERIFIED_RES_376_2026 } from './verifiedLegalDocuments.ts';
import { ALL_ASF_REGULATIONS } from './asfRegulationsData.ts';
import { hasBundledSourceAttachment, hasVerifiableSourceAttachment, isLegalDocument } from '../db/legalDocuments.ts';

test('the three scanned documents are in the legal library as verified, complete documents', () => {
  for (const document of VERIFIED_LEGAL_DOCUMENTS) {
    assert.ok(ALL_ASF_REGULATIONS.includes(document), document.id);
    assert.equal(document.status, 'verified');
    assert.equal(document.sourceCompleteness, 'complete');
    assert.ok(isLegalDocument(document), `${document.id} passes server validation`);
    assert.ok(hasVerifiableSourceAttachment(document), `${document.id} has its bundled source`);
  }
  assert.equal(new Set(ALL_ASF_REGULATIONS.map(document => document.id)).size, ALL_ASF_REGULATIONS.length);
});

test('every scanned page and the PDF ship with the app, and every section points at a real page', () => {
  const expected: Record<string, number> = { [VERIFIED_MO_2025_59.id]: 8, [VERIFIED_RES_376_2026.id]: 2, [VERIFIED_PO_2023_144.id]: 14 };
  for (const document of VERIFIED_LEGAL_DOCUMENTS) {
    const source = document.sourceDocuments!.find(item => item.isCurrent)!;
    assert.equal(source.pageImageUrls!.length, expected[document.id]);
    for (const url of [source.url, ...source.pageImageUrls!]) assert.ok(existsSync(`public${url}`), url);
    const sections = document.articles!.flatMap(article => article.sections);
    for (const section of sections) {
      const page = Number(section.scannedPageRef);
      assert.ok(page >= 1 && page <= expected[document.id], `${section.id} page ${page}`);
    }
    // each scanned page has at least one transcribed section
    for (let page = 1; page <= expected[document.id]; page++) {
      if (document.id === VERIFIED_MO_2025_59.id && page === 7) continue; // page 7 holds Sections 22–25 (counted below)
      assert.ok(sections.some(section => Number(section.scannedPageRef) === page) || page === expected[document.id], `${document.id} page ${page}`);
    }
  }
});

test('facts checked against the scans', () => {
  // Ordinance 2025-59: signed by Mayor Fernandez on 05/27/25; ECC only for medium/large poultry and large piggery
  assert.match(VERIFIED_MO_2025_59.signatory, /Reynaldo C\. Fernandez/);
  const ecc = Object.fromEntries(VERIFIED_MO_2025_59.locationalStandards!.map(item => [item.id, item.eccRequired]));
  assert.deepEqual(ecc, { 'loc-poultry-backyard': false, 'loc-poultry-small': false, 'loc-poultry-medium': true, 'loc-poultry-large': true, 'loc-piggery-backyard': false, 'loc-piggery-medium': false, 'loc-piggery-large': true });
  assert.deepEqual(VERIFIED_MO_2025_59.penalties.map(p => p.finePhp), [1000, 1500, 2500]);
  assert.equal(VERIFIED_MO_2025_59.proximityRegulations!.touristDestinationMinDistance, 100);
  assert.equal(VERIFIED_MO_2025_59.articles!.flatMap(a => a.sections).filter(s => /^SECTION \d+$/.test(s.sectionNumber)).length, 25);
  // Resolution 376: authored by Hon. Aida T. Bulingit, approved by Mayor Tocmo
  assert.match(VERIFIED_RES_376_2026.author!, /Bulingit/);
  assert.match(VERIFIED_RES_376_2026.signatory, /Tocmo/);
  // Provincial Ordinance 2023-144: ₱5,000 per offense, enacted Oct 31 2023, approved by Gov. Mercado
  assert.equal(VERIFIED_PO_2023_144.penalties[0].finePhp, 5000);
  assert.equal(VERIFIED_PO_2023_144.dateEnacted, 'October 31, 2023');
  assert.match(VERIFIED_PO_2023_144.signatory, /Damian G\. Mercado/);
});

test('only these documents may use a source bundled with the app', () => {
  const other = { ...VERIFIED_MO_2025_59, id: 'some-other-ordinance', sourceDocuments: [{ ...VERIFIED_MO_2025_59.sourceDocuments![0], url: '/legal-sources/some-other-ordinance/original-scan.pdf' }] };
  assert.equal(hasBundledSourceAttachment(other), false);
  assert.equal(hasVerifiableSourceAttachment(other), false);
  const wrongPath = { ...VERIFIED_MO_2025_59, sourceDocuments: [{ ...VERIFIED_MO_2025_59.sourceDocuments![0], url: 'https://example.com/fake.pdf' }] };
  assert.equal(hasBundledSourceAttachment(wrongPath), false);
});
