import test from 'node:test';
import assert from 'node:assert/strict';
import { acquireBestFix, describeGeolocationError } from './useLiveLocation.ts';

type Success = (position: any) => void;
type Failure = (error: any) => void;
function fakeGeolocation() {
  const watches = new Map<number, { success: Success; failure: Failure }>();
  let next = 1;
  const geolocation = {
    watchPosition(success: Success, failure: Failure) { const id = next++; watches.set(id, { success, failure }); return id; },
    clearWatch(id: number) { watches.delete(id); },
    emit(latitude: number, longitude: number, accuracy: number) {
      for (const watch of [...watches.values()]) watch.success({ coords: { latitude, longitude, accuracy, heading: null, speed: null }, timestamp: Date.now() });
    },
    fail(code: number) { for (const watch of [...watches.values()]) watch.failure({ code, message: 'x' }); },
    get active() { return watches.size; },
  };
  Object.defineProperty(globalThis, 'navigator', { value: { geolocation }, configurable: true });
  return geolocation;
}

test('acquireBestFix keeps reading until the fix is accurate enough, then stops watching', async () => {
  const geo = fakeGeolocation();
  const progress: number[] = [];
  const result = acquireBestFix({ targetAccuracyM: 15, maxWaitMs: 5000 }, fix => progress.push(fix.accuracy));
  geo.emit(10.40, 125.19, 900);   // coarse network fix first
  geo.emit(10.4011, 125.1912, 40);
  geo.emit(10.4012, 125.1913, 60); // worse reading is ignored
  geo.emit(10.40123, 125.19134, 8);
  const fix = await result;
  assert.equal(fix.accuracy, 8);
  assert.deepEqual([fix.latitude, fix.longitude], [10.40123, 125.19134]);
  assert.deepEqual(progress, [900, 40, 40, 8]);
  assert.equal(geo.active, 0);
});

test('acquireBestFix returns the best reading when time runs out', async () => {
  const geo = fakeGeolocation();
  const result = acquireBestFix({ targetAccuracyM: 5, maxWaitMs: 50 });
  geo.emit(10.4, 125.2, 120);
  geo.emit(10.4001, 125.2001, 35);
  assert.equal((await result).accuracy, 35);
  assert.equal(geo.active, 0);
});

test('acquireBestFix explains a denied permission', async () => {
  const geo = fakeGeolocation();
  const result = acquireBestFix({ maxWaitMs: 1000 });
  geo.fail(1);
  await assert.rejects(result, /permission was denied/);
  assert.match(describeGeolocationError({ code: 2 }), /Turn on GPS/);
});
