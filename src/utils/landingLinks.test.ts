import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  resolveLandingAnchor,
  replaceDeadLandingImages,
  isPlaceholderVideoUrl,
  DEAD_LANDING_IMAGE_IDS,
  LANDING_IMAGE_FALLBACK_ID,
} from './landingLinks';

const pageIds = new Set(['main-content', 'barangays', 'about', 'programs', 'features', 'biosecurity-map', 'ordinances', 'gallery', 'videos', 'social', 'contact']);

test('existing section anchors scroll to themselves', () => {
  assert.deepEqual(resolveLandingAnchor('#about', pageIds), { type: 'scroll', id: 'about' });
  assert.deepEqual(resolveLandingAnchor('#contact', pageIds), { type: 'scroll', id: 'contact' });
});

test('legacy CMS anchors resolve to real sections', () => {
  assert.deepEqual(resolveLandingAnchor('#explore', pageIds), { type: 'scroll', id: 'barangays' });
  assert.deepEqual(resolveLandingAnchor('#statistics', pageIds), { type: 'scroll', id: 'barangays' });
  assert.deepEqual(resolveLandingAnchor('#market', pageIds), { type: 'scroll', id: 'barangays' });
  assert.deepEqual(resolveLandingAnchor('#gis-map', pageIds), { type: 'scroll', id: 'biosecurity-map' });
  assert.deepEqual(resolveLandingAnchor('#biosecurity', pageIds), { type: 'scroll', id: 'biosecurity-map' });
  assert.deepEqual(resolveLandingAnchor('#hero', pageIds), { type: 'top' });
});

test('portal anchors open sign-in, empty and unknown anchors do nothing, other links are ignored', () => {
  for (const portal of ['#admin', '#focal', '#agent']) assert.deepEqual(resolveLandingAnchor(portal, pageIds), { type: 'login' });
  assert.deepEqual(resolveLandingAnchor('#', pageIds), { type: 'none' });
  assert.deepEqual(resolveLandingAnchor('#does-not-exist', pageIds), { type: 'none' });
  assert.equal(resolveLandingAnchor('https://da.gov.ph', pageIds), null);
  assert.equal(resolveLandingAnchor(null, pageIds), null);
});

test('dead stock photos are replaced throughout a config without touching other values', () => {
  const config = {
    aboutImageUrl: `https://images.unsplash.com/${DEAD_LANDING_IMAGE_IDS[0]}?w=1000`,
    videos: [{ thumbnailUrl: `https://images.unsplash.com/${DEAD_LANDING_IMAGE_IDS[1]}?w=600`, title: 'Keep me' }],
    heroTitle: 'Unchanged',
  };
  const next = replaceDeadLandingImages(config);
  assert.ok(next.aboutImageUrl.includes(LANDING_IMAGE_FALLBACK_ID));
  assert.ok(next.videos[0].thumbnailUrl.includes(LANDING_IMAGE_FALLBACK_ID));
  assert.equal(next.videos[0].title, 'Keep me');
  assert.equal(next.heroTitle, 'Unchanged');
  const clean = { heroTitle: 'x' };
  assert.equal(replaceDeadLandingImages(clean), clean);
});

test('template placeholder videos are recognised', () => {
  assert.equal(isPlaceholderVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), true);
  assert.equal(isPlaceholderVideoUrl(''), true);
  assert.equal(isPlaceholderVideoUrl('https://www.youtube.com/watch?v=abcdefghijk'), false);
});

test('no source file references the removed stock photos directly', () => {
  for (const file of ['src/data/initialLandingCmsData.ts', 'src/components/landing/LandingPage.tsx', 'src/components/admin/landing/tabs/VideoMediaTab.tsx']) {
    const text = readFileSync(file, 'utf8');
    for (const id of DEAD_LANDING_IMAGE_IDS) assert.equal(text.includes(id), false, `${file} still references ${id}`);
  }
});

test('the public landing page loads published legal documents from the API', () => {
  const text = readFileSync('src/components/landing/LandingPage.tsx', 'utf8');
  assert.match(text, /fetchAsfRegulationsFromApi\(\)/);
});
