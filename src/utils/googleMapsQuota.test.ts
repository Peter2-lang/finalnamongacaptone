import test from 'node:test';
import assert from 'node:assert/strict';
import { isGoogleQuotaBannerText } from './googleMapsQuota.ts';

test('recognises Google Maps quota and auth banners only', () => {
  assert.equal(isGoogleQuotaBannerText('Google Maps Platform quota reached. Google Maps Platform quota is reached. Check usage in the Google Cloud Console. Learn more'), true);
  assert.equal(isGoogleQuotaBannerText("  This page can't load Google Maps correctly. Do you own this website?"), true);
  assert.equal(isGoogleQuotaBannerText('Google Maps Platform rejected your request'), true);
  assert.equal(isGoogleQuotaBannerText('Hinunangan Swine Registry — Open registry'), false);
  assert.equal(isGoogleQuotaBannerText('Map data © Google Maps Platform quota notes in a sentence'), false);
});

test('matches the "If you are the app owner" variant and ignores long page text', () => {
  assert.equal(isGoogleQuotaBannerText('Google Maps Platform quota reached. If you are the app owner, visit maps developer site for instructions to update your account.'), true);
  assert.equal(isGoogleQuotaBannerText('Google Maps Platform quota reached. ' + 'Records '.repeat(80)), false);
});
