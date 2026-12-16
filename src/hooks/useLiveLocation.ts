import { useCallback, useEffect, useRef, useState } from 'react';

export interface LiveFix {
  latitude: number;
  longitude: number;
  /** Radius in metres within which the true position lies (68% confidence). */
  accuracy: number;
  heading: number | null;
  speed: number | null;
  timestamp: number;
}

export type LiveLocationStatus = 'idle' | 'searching' | 'live' | 'error';

const toFix = ({ coords, timestamp }: GeolocationPosition): LiveFix => ({
  latitude: coords.latitude,
  longitude: coords.longitude,
  accuracy: coords.accuracy,
  heading: Number.isFinite(coords.heading) ? coords.heading : null,
  speed: Number.isFinite(coords.speed) ? coords.speed : null,
  timestamp,
});

export function describeGeolocationError(error: GeolocationPositionError | { code: number; message?: string }): string {
  if (error.code === 1) return 'Location permission was denied. Allow location for this site in your browser settings, then try again.';
  if (error.code === 2) return 'Your position is unavailable. Turn on GPS / Location services and move to an open area.';
  if (error.code === 3) return 'GPS is taking too long. Move outdoors or near a window and try again.';
  return 'Unable to determine your location.';
}

export function geolocationSupported(): boolean {
  return typeof navigator !== 'undefined' && 'geolocation' in navigator && (typeof window === 'undefined' || window.isSecureContext !== false);
}

/** Resolves true only when the browser already has location permission (no prompt is shown). */
export async function locationPermissionGranted(): Promise<boolean> {
  try {
    const status = await navigator.permissions?.query({ name: 'geolocation' as PermissionName });
    return status?.state === 'granted';
  } catch {
    return false;
  }
}

/**
 * Continuously tracks the device with high-accuracy GPS (navigator.geolocation.watchPosition)
 * until stop() is called or the component unmounts.
 */
export function useLiveLocation(onFix?: (fix: LiveFix) => void) {
  const [fix, setFix] = useState<LiveFix | null>(null);
  const [status, setStatus] = useState<LiveLocationStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const watchId = useRef<number | null>(null);
  const onFixRef = useRef(onFix);
  onFixRef.current = onFix;

  const stop = useCallback(() => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
    setStatus('idle');
    setFix(null);
  }, []);

  const start = useCallback(() => {
    setError(null);
    if (!geolocationSupported()) {
      setStatus('error');
      setError('Location is unavailable on this device or connection (GPS needs HTTPS).');
      return;
    }
    if (watchId.current !== null) return;
    setStatus('searching');
    watchId.current = navigator.geolocation.watchPosition(
      position => {
        const next = toFix(position);
        setFix(next);
        setStatus('live');
        setError(null);
        onFixRef.current?.(next);
      },
      positionError => {
        setError(describeGeolocationError(positionError));
        // Permission denied ends tracking; timeouts keep the watch alive so it recovers on its own.
        if (positionError.code === 1) {
          if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
          watchId.current = null;
          setStatus('error');
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    );
  }, []);

  useEffect(() => () => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
  }, []);

  return { fix, status, error, start, stop, isTracking: status === 'searching' || status === 'live' };
}

/**
 * Takes the most accurate reading within `maxWaitMs`, returning early once the fix is within
 * `targetAccuracyM`. The first GPS reading is often a coarse network position, so a single
 * getCurrentPosition call can pin a farm hundreds of metres off.
 */
export function acquireBestFix(
  { targetAccuracyM = 15, maxWaitMs = 20000 }: { targetAccuracyM?: number; maxWaitMs?: number } = {},
  onProgress?: (fix: LiveFix) => void,
): Promise<LiveFix> {
  return new Promise((resolve, reject) => {
    if (!geolocationSupported()) {
      reject(new Error('Location is unavailable on this device or connection (GPS needs HTTPS).'));
      return;
    }
    let best: LiveFix | null = null;
    let done = false;
    const finish = (result?: LiveFix, failure?: Error) => {
      if (done) return;
      done = true;
      navigator.geolocation.clearWatch(id);
      clearTimeout(timer);
      if (result) resolve(result);
      else reject(failure || new Error('Unable to determine your location.'));
    };
    const id = navigator.geolocation.watchPosition(
      position => {
        const next = toFix(position);
        if (!best || next.accuracy < best.accuracy) best = next;
        onProgress?.(best);
        if (best.accuracy <= targetAccuracyM) finish(best);
      },
      positionError => {
        if (positionError.code === 1 || !best) finish(undefined, new Error(describeGeolocationError(positionError)));
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: maxWaitMs },
    );
    const timer = setTimeout(() => finish(best || undefined, new Error(describeGeolocationError({ code: 3 }))), maxWaitMs);
  });
}
