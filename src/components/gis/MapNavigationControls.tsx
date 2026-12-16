import { LocalizedFeedback } from '../../i18n/LocalizedFeedback';
import React, { useEffect, useRef } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, Navigation, LocateFixed, MapPin, X } from 'lucide-react';
import { LiveFix, locationPermissionGranted, useLiveLocation } from '../../hooks/useLiveLocation';

interface Props {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  /** Centre the map on the user (first GPS fix, or when Locate Me is pressed again). */
  onLocate: (latitude: number, longitude: number) => void;
  /** Every live GPS update (null when tracking stops), used to draw the "you are here" marker. */
  onPosition?: (fix: LiveFix | null) => void;
  /** When set, a "Pin my location" action places the farm pin at the current GPS position. */
  onUsePosition?: (latitude: number, longitude: number, accuracy: number) => void;
  /** Start tracking on open, but only if location permission was already granted (never prompts). */
  autoStart?: boolean;
}

/** Controls stay outside the map canvas so their clicks cannot select a location. */
export function MapNavigationControls({ onZoomIn, onZoomOut, onReset, onLocate, onPosition, onUsePosition, autoStart = false }: Props) {
  const centredOnce = useRef(false);
  const onLocateRef = useRef(onLocate);
  onLocateRef.current = onLocate;
  const onPositionRef = useRef(onPosition);
  onPositionRef.current = onPosition;

  const { fix, status, error, start, stop, isTracking } = useLiveLocation(next => {
    onPositionRef.current?.(next);
    if (!centredOnce.current) {
      centredOnce.current = true;
      onLocateRef.current(next.latitude, next.longitude);
    }
  });

  useEffect(() => {
    if (!autoStart) return;
    let cancelled = false;
    void locationPermissionGranted().then(granted => { if (granted && !cancelled) start(); });
    return () => { cancelled = true; };
  }, [autoStart, start]);

  const locate = () => {
    if (isTracking && fix) {
      onLocate(fix.latitude, fix.longitude);
      return;
    }
    centredOnce.current = false;
    start();
  };
  const stopTracking = () => {
    stop();
    centredOnce.current = false;
    onPosition?.(null);
  };

  const LocateIcon = isTracking ? LocateFixed : Navigation;
  return <div data-gis-print-controls className="absolute left-2 bottom-11 z-40 flex flex-col gap-1.5 lg:left-3 lg:bottom-auto lg:top-14" onClick={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}>
    {[
      { label: 'Zoom In (+)', Icon: ZoomIn, action: onZoomIn },
      { label: 'Zoom Out (−)', Icon: ZoomOut, action: onZoomOut },
      { label: 'Reset View', Icon: RotateCcw, action: onReset },
    ].map(({ label, Icon, action }) => <button key={label} type="button" title={label} aria-label={label} onClick={action} className="flex h-9 w-9 items-center justify-center rounded-xl border border-stone-700 bg-stone-900/90 text-stone-200 hover:bg-stone-800 shadow-md cursor-pointer"><Icon className="w-4 h-4" /></button>)}
    <button
      type="button"
      title={isTracking ? 'Centre on my live location' : 'Locate me (live GPS)'}
      aria-label={isTracking ? 'Centre on my live location' : 'Locate me (live GPS)'}
      aria-pressed={isTracking}
      onClick={locate}
      className={`flex h-9 w-9 items-center justify-center rounded-xl border shadow-md cursor-pointer ${isTracking ? 'border-sky-400 bg-sky-600 text-white hover:bg-sky-500' : 'border-stone-700 bg-stone-900/90 text-stone-200 hover:bg-stone-800'}`}
    >
      <LocateIcon className={`w-4 h-4 ${status === 'searching' ? 'animate-pulse' : ''}`} />
    </button>

    {(isTracking || error) && (
      <div role="status" aria-live="polite" className="absolute left-11 bottom-0 lg:bottom-auto lg:top-[8.25rem] w-[min(15rem,calc(100vw-5rem))] rounded-xl border border-stone-700 bg-stone-900/95 p-2.5 text-xs text-white shadow-xl">
        <div className="flex items-start justify-between gap-2">
          <p className="font-bold">
            {status === 'searching' && 'Getting your GPS position…'}
            {status === 'live' && fix && <>Live GPS <span className={fix.accuracy <= 20 ? 'text-emerald-300' : fix.accuracy <= 50 ? 'text-amber-300' : 'text-rose-300'}>±{Math.round(fix.accuracy)} m</span></>}
            {status === 'error' && 'GPS unavailable'}
          </p>
          {isTracking && <button type="button" aria-label="Stop live GPS" onClick={stopTracking} className="text-stone-400 hover:text-white"><X className="h-3.5 w-3.5" /></button>}
        </div>
        {fix && status === 'live' && <p className="mt-0.5 font-mono text-[11px] text-stone-300">{fix.latitude.toFixed(6)}, {fix.longitude.toFixed(6)}</p>}
        {fix && status === 'live' && fix.accuracy > 50 && <p className="mt-1 text-[11px] text-amber-200">Weak signal. Move to an open area for a more exact pin.</p>}
        {error && <p role="alert" className="mt-1 text-[11px] text-rose-200"><LocalizedFeedback value={error} /></p>}
        {onUsePosition && fix && status === 'live' && (
          <button
            type="button"
            onClick={() => onUsePosition(fix.latitude, fix.longitude, fix.accuracy)}
            className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-2 py-1.5 font-bold text-white hover:bg-emerald-500"
          >
            <MapPin className="h-3.5 w-3.5" /> Pin farm at my location
          </button>
        )}
      </div>
    )}
  </div>;
}
