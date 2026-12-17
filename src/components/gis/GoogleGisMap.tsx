import { calculateSwineAge } from '../../utils/swineRegistryLogic';
import { LocalizedFeedback } from '../../i18n/LocalizedFeedback';
import { InterfaceText, translateInterfaceText } from '../../i18n/interfaceText';
import { MapNavigationControls } from './MapNavigationControls';
import type { LiveFix } from '../../hooks/useLiveLocation';
import { useApiSettings } from '../../services/apiSettings.ts';
import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  InfoWindow,
  Polygon,
  Circle,
  useMap,
  useApiIsLoaded,
  useApiLoadingStatus,
  APILoadingStatus,
} from '@vis.gl/react-google-maps';
import {
  MapPin,
  Layers,
  Flame,
  Shield,
  Eye,
  EyeOff,
  Crosshair,
  Info,
  CheckCircle2,
  AlertTriangle,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Navigation,
  X,
  Search,
  Users,
  Building,
  Activity,
  Phone,
  Calendar,
  Sparkles,
  ChevronRight,
  ExternalLink,
  Lock,
} from 'lucide-react';
import { Barangay, SwineRecord, UserAccount, UserRole, ASFZone } from '../../types';
import { HINUNANGAN_BARANGAYS, findClosestBarangay } from '../../data/barangays';
import {
  HINUNANGAN_BARANGAY_BOUNDARIES,
  HINUNANGAN_MUNICIPAL_METADATA,
} from '../../data/hinunanganBoundariesGeoJSON';
import {
  initBoundaryStorage,
  getStoredMunicipalGooglePaths,
  getStoredBarangayBoundaries,
} from '../../services/boundaryStorageService';
import {
  HeatmapMode,
  computeBarangayGisMetrics,
  hasValidGisLocation,
  filterSwineByAuthorization,
  generateHeatmapPoints,
  getHeatmapColor,
  getPopulationClassColor,
  filterSwineForHeatmap,
  findBarangayContainingPoint,
  SwineHeatmapClass,
  BarangayGisMetrics,
} from '../../utils/gisCalculations';
import { HeatmapClassificationFilters } from './HeatmapClassificationFilters';

// Helper component to control map camera via useMap
function MapCameraController({
  targetCenter,
  targetZoom,
  manualPinActive,
}: {
  targetCenter: { lat: number; lng: number } | null;
  targetZoom: number | null;
  manualPinActive: boolean;
}) {
  const map = useMap();
  const consumedCamera = useRef<{center: typeof targetCenter; zoom: typeof targetZoom} | null>(null);
  useEffect(() => {
    if (!map) return;
    if (consumedCamera.current?.center === targetCenter && consumedCamera.current?.zoom === targetZoom) return;
    consumedCamera.current = {center:targetCenter,zoom:targetZoom};
    if (manualPinActive) return;
    if (targetCenter) {
      map.panTo(targetCenter);
      if (targetZoom) {
        map.setZoom(targetZoom);
      }
    }
  }, [map, targetCenter, targetZoom, manualPinActive]);
  return null;
}

function GoogleMapNavigationControls({ onUsePosition }: { onUsePosition?: (lat: number, lng: number) => void }) {
  const map = useMap();
  const [live, setLive] = useState<LiveFix | null>(null);
  const followRef = useRef(false);
  useEffect(() => {
    if (!map) return;
    const listener = map.addListener('dragstart', () => { followRef.current = false; });
    return () => listener.remove();
  }, [map]);
  return <>
    <MapNavigationControls
      onZoomIn={() => map?.setZoom((map.getZoom() ?? 13) + 1)}
      onZoomOut={() => map?.setZoom((map.getZoom() ?? 13) - 1)}
      onReset={() => {map?.setCenter({lat:10.4015,lng:125.195});map?.setZoom(13);}}
      onLocate={(lat,lng) => {followRef.current = true; map?.setCenter({lat,lng}); map?.setZoom(Math.max(map.getZoom() ?? 13, 17));}}
      onPosition={fix => {
        setLive(fix);
        if (fix && followRef.current) map?.panTo({ lat: fix.latitude, lng: fix.longitude });
        if (!fix) followRef.current = false;
      }}
      onUsePosition={onUsePosition}
      autoStart
    />
    {live && <>
      <Circle center={{ lat: live.latitude, lng: live.longitude }} radius={live.accuracy} strokeColor="#0284c7" strokeWeight={1} fillColor="#38bdf8" fillOpacity={0.15} clickable={false} />
      <AdvancedMarker position={{ lat: live.latitude, lng: live.longitude }} zIndex={6000} clickable={false}>
        <div aria-label="Your live location" className="live-gps-dot-google" />
      </AdvancedMarker>
    </>}
  </>;
}

// Guard component that safely renders map overlays ONLY after the Google Maps API and Map instance are fully initialized
function GoogleMapOverlays({ children }: { children: React.ReactNode }) {
  const isLoaded = useApiIsLoaded();
  const status = useApiLoadingStatus();
  const map = useMap();

  if (status === APILoadingStatus.FAILED || !isLoaded || !map) {
    return null;
  }

  return <>{children}</>;
}

export interface GoogleGisMapProps {
  swineList: SwineRecord[];
  barangays: Barangay[];
  selectedBarangay?: string;
  currentUser?: UserAccount | null;
  currentRole?: UserRole | 'landing';
  onViewSwineRecord?: (swine: SwineRecord) => void;
  onPickLocation?: (lat: number, lng: number, closestBarangay?: string) => void;
  isLocationPicker?: boolean;
  initialCenter?: [number, number];
  targetSwineId?: string | null;
  onSwitchToLeaflet?: () => void;
}

export const GoogleGisMap: React.FC<GoogleGisMapProps> = ({
  swineList: suppliedSwineList,
  barangays,
  selectedBarangay,
  currentUser,
  currentRole = currentUser?.role || 'landing',
  onViewSwineRecord,
  onPickLocation,
  isLocationPicker = false,
  initialCenter,
  targetSwineId,
  onSwitchToLeaflet,
}) => {
  const { settings: apiSettings, error: settingsError, loading: settingsLoading } = useApiSettings();
  // Determine if current user is strictly a Focal Person (Admin has FULL UNRESTRICTED ACCESS to all 40 barangays)
  const isFocal = (currentRole === 'focal' || currentUser?.role === 'focal') && currentUser?.role !== 'admin' && currentRole !== 'admin';
  const assignedBarangay = isFocal
    ? (currentUser?.assignedBarangay || currentUser?.barangay_id)
    : undefined;

  // Normalized assigned barangay name
  const authorizedBarangayName = useMemo(() => {
    if (!assignedBarangay) return undefined;
    const match = HINUNANGAN_BARANGAYS.find(
      b =>
        b.name.toLowerCase() === assignedBarangay.toLowerCase() ||
        b.id.toLowerCase() === assignedBarangay.toLowerCase()
    );
    return match ? match.name : assignedBarangay;
  }, [assignedBarangay]);

  const swineList = useMemo(() => filterSwineByAuthorization(
    suppliedSwineList, isFocal ? 'focal' : currentRole, authorizedBarangayName
  ), [suppliedSwineList, isFocal, currentRole, authorizedBarangayName]);

  // Center coordinate calculation
  const defaultCenter = useMemo(() => {
    if (initialCenter && initialCenter[0] && initialCenter[1]) {
      return { lat: initialCenter[0], lng: initialCenter[1] };
    }
    if (authorizedBarangayName) {
      const bg = HINUNANGAN_BARANGAYS.find(
        b => b.name.toLowerCase() === authorizedBarangayName.toLowerCase()
      );
      if (bg) return { lat: bg.latitude, lng: bg.longitude };
    }
    return { lat: 10.4015, lng: 125.195 };
  }, [initialCenter, authorizedBarangayName]);

  // Camera State
  const [targetCenter, setTargetCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [targetZoom, setTargetZoom] = useState<number | null>(null);

  // Map Mode: hybrid, roadmap, satellite, terrain
  const [mapType, setMapType] = useState<'hybrid' | 'roadmap' | 'satellite' | 'terrain'>('hybrid');

  // Layer Visibility Toggles
  // Every layer starts unchecked (same as the offline map); the user turns on what they need.
  const [showBoundaries, setShowBoundaries] = useState<boolean>(false);
  const [showSwinePins, setShowSwinePins] = useState<boolean>(false);
  const [showFarmerPins, setShowFarmerPins] = useState<boolean>(false);
  const [showLabels, setShowLabels] = useState<boolean>(false);
  const [showAsfZones, setShowAsfZones] = useState<boolean>(false);
  const [showHeatmap, setShowHeatmap] = useState<boolean>(false);
  const [heatmapMode, setHeatmapMode] = useState<HeatmapMode>('swine_density');
  const [heatmapClasses, setHeatmapClasses] = useState<SwineHeatmapClass[] | null>(null);
  const [heatmapReadyOnly, setHeatmapReadyOnly] = useState(false);
  const [heatmapOpacity, setHeatmapOpacity] = useState<number>(0.5);
  const [boundaryOpacity, setBoundaryOpacity] = useState<number>(0.18);

  // Filter States
  const [selectedBarangayFilter, setSelectedBarangayFilter] = useState<string>(
    authorizedBarangayName || selectedBarangay || 'all'
  );
  const [selectedSwineType, setSelectedSwineType] = useState<string>('all');
  const [selectedMarketStatus, setSelectedMarketStatus] = useState<string>('all');
  const [selectedAsfZone, setSelectedAsfZone] = useState<string>('all');

  // UI Panels
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState<boolean>(false);
  useEffect(() => {
    if (!isFilterPanelOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setIsFilterPanelOpen(false); };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [isFilterPanelOpen]);
  const [isLegendOpen, setIsLegendOpen] = useState<boolean>(() => typeof window === 'undefined' || window.matchMedia('(min-width: 640px)').matches);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [accessWarning, setAccessWarning] = useState<string | null>(null);

  // Selection States
  const [selectedSwineRecord, setSelectedSwineRecord] = useState<SwineRecord | null>(null);
  const [selectedFarmerData, setSelectedFarmerData] = useState<any | null>(null);
  const [selectedBarangayData, setSelectedBarangayData] = useState<BarangayGisMetrics | null>(null);
  const [hoveredBarangay, setHoveredBarangay] = useState<string | null>(null);
  const [pickedPoint, setPickedPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [isManualPinMode, setIsManualPinMode] = useState(isLocationPicker);

  // Boundary Storage
  useEffect(() => {
    initBoundaryStorage();
  }, []);

  const storedBarangayBoundaries = useMemo<Record<string, [number, number][]>>(() => {
    return getStoredBarangayBoundaries();
  }, []);

  // Compute live metrics from the single source of truth: Swine Records
  const allBarangayMetrics = useMemo(() => {
    return computeBarangayGisMetrics(barangays, swineList, authorizedBarangayName);
  }, [barangays, swineList, authorizedBarangayName]);

  // Filtered Swine Records for Display
  const filteredSwineRecords = useMemo(() => {
    return swineList.filter(s => {
      if (s.isArchived) return false;
      if (selectedMarketStatus !== 'sold' && ['sold', 'deceased'].includes(String(s.status).toLowerCase())) return false;

      // 1. Strict Focal Person Restriction
      if (authorizedBarangayName) {
        if ((s.barangay || '').trim().toLowerCase() !== authorizedBarangayName.toLowerCase()) {
          return false;
        }
      }

      // 2. Admin Barangay Filter
      if (
        !authorizedBarangayName &&
        selectedBarangayFilter !== 'all' &&
        (s.barangay || '').toLowerCase() !== selectedBarangayFilter.toLowerCase()
      ) {
        return false;
      }

      // 3. Swine Type Filter
      if (selectedSwineType !== 'all' && s.swineType !== selectedSwineType) {
        return false;
      }

      // 4. Market Status Filter
      if (selectedMarketStatus === 'ready_to_sell' && !s.readyToSell && s.status !== 'ready_to_sell') {
        return false;
      }
      if (selectedMarketStatus === 'active' && s.status !== 'healthy') {
        return false;
      }
      if (selectedMarketStatus === 'sold' && s.status !== 'sold') {
        return false;
      }

      // 5. ASF Zone Filter
      if (selectedAsfZone !== 'all') {
        const bgMetric = allBarangayMetrics.find(
          b => b.barangayName.toLowerCase() === (s.barangay || '').toLowerCase()
        );
        if (bgMetric && bgMetric.asfZone !== selectedAsfZone) {
          return false;
        }
      }

      return true;
    });
  }, [
    swineList,
    authorizedBarangayName,
    selectedBarangayFilter,
    selectedSwineType,
    selectedMarketStatus,
    selectedAsfZone,
    allBarangayMetrics,
  ]);

  const heatmapSwine = useMemo(
    () => filterSwineForHeatmap(filteredSwineRecords, heatmapClasses, heatmapReadyOnly),
    [filteredSwineRecords, heatmapClasses, heatmapReadyOnly]
  );
  const heatmapBarangayMetrics = useMemo(
    () => computeBarangayGisMetrics(barangays, heatmapSwine, authorizedBarangayName),
    [barangays, heatmapSwine, authorizedBarangayName]
  );

  // Compute Heatmap Points
  const heatmapData = useMemo(() => {
    return generateHeatmapPoints(heatmapBarangayMetrics, heatmapMode);
  }, [heatmapBarangayMetrics, heatmapMode]);

  // Swine with valid GPS coordinates
  const swineWithGps = useMemo(() => {
    return filteredSwineRecords.filter(
      s => hasValidGisLocation(s)
    );
  }, [filteredSwineRecords]);

  useEffect(() => {
    setSelectedSwineRecord(selected => selected ? swineWithGps.find(record => record.id === selected.id) || null : null);
    setSelectedFarmerData(null);
  }, [swineWithGps]);

  // Distinct Farmer Markers from swine pens
  const farmerMarkers = useMemo(() => {
    const map = new Map<string, { farmerName: string; contact: string; barangay: string; lat: number; lng: number; swineCount: number; farmType: string }>();
    swineWithGps.forEach(s => {
      const key = `${s.farmerName || 'Unknown'}-${s.barangay}`;
      if (!map.has(key)) {
        map.set(key, {
          farmerName: s.farmerName || 'Farmer',
          contact: s.farmerContact || 'N/A',
          barangay: s.barangay,
          lat: s.latitude,
          lng: s.longitude,
          swineCount: 1,
          farmType: s.farmType || 'backyard',
        });
      } else {
        const existing = map.get(key)!;
        existing.swineCount += 1;
      }
    });
    return Array.from(map.values());
  }, [swineWithGps]);

  // Target swine focus on load/update
  useEffect(() => {
    if (!targetSwineId || isManualPinMode || isLocationPicker) return;
    const target = swineList.find(s => s.id === targetSwineId || s.pigIdTag === targetSwineId);
    if (!target) return;

    if (authorizedBarangayName && (target.barangay || '').toLowerCase() !== authorizedBarangayName.toLowerCase()) {
      setAccessWarning(`Access restricted. Swine ${target.pigIdTag || target.id} belongs to Barangay ${target.barangay}. You are assigned to Barangay ${authorizedBarangayName}.`);
      return;
    }

    if (target.latitude && target.longitude && target.latitude > 0 && target.longitude > 0) {
      setTargetCenter({ lat: target.latitude, lng: target.longitude });
      setTargetZoom(16);
      setSelectedSwineRecord(target);
    } else {
      const bg = HINUNANGAN_BARANGAYS.find(b => b.name.toLowerCase() === (target.barangay || '').toLowerCase());
      if (bg) {
        setTargetCenter({ lat: bg.latitude, lng: bg.longitude });
        setTargetZoom(14);
      }
      setSelectedSwineRecord(target);
    }
  }, [targetSwineId, swineList, authorizedBarangayName]);

  // Reactive Synchronize and focus when selectedBarangay prop changes (e.g. Admin selects barangay in SwineForm)
  useEffect(() => {
    if (!selectedBarangay || selectedBarangay === 'all' || isLocationPicker || isManualPinMode) return;
    setSelectedBarangayFilter(selectedBarangay);

    const metric = allBarangayMetrics.find(
      m => m.barangayName.toLowerCase() === selectedBarangay.toLowerCase()
    );
    if (metric) {
      setSelectedBarangayData(metric);
      setTargetCenter({ lat: metric.latitude, lng: metric.longitude });
      setTargetZoom(14);
    } else {
      const bg = HINUNANGAN_BARANGAYS.find(
        b => b.name.toLowerCase() === selectedBarangay.toLowerCase()
      );
      if (bg) {
        setTargetCenter({ lat: bg.latitude, lng: bg.longitude });
        setTargetZoom(14);
      }
    }
  }, [selectedBarangay, allBarangayMetrics]);

  // Reactive Synchronize map camera and pin when initialCenter coordinates change
  useEffect(() => {
    if (isLocationPicker && !initialCenter) setPickedPoint(null);
    if (initialCenter && Number.isFinite(initialCenter[0]) && Number.isFinite(initialCenter[1])) {
      if (isLocationPicker) setPickedPoint({ lat: initialCenter[0], lng: initialCenter[1] });
      if (!isLocationPicker && !isManualPinMode) {
        setTargetCenter({ lat: initialCenter[0], lng: initialCenter[1] });
        setTargetZoom(15);
      }
    }
  }, [initialCenter?.[0], initialCenter?.[1], isLocationPicker]);

  // Search Results
  const searchResults = useMemo(() => {
    if (!searchTerm.trim()) return [];
    const term = searchTerm.toLowerCase();

    // If focal person, restrict search to assigned barangay
    if (authorizedBarangayName) {
      const pigs = filteredSwineRecords.filter(
        s =>
          (s.pigIdTag && s.pigIdTag.toLowerCase().includes(term)) ||
          (s.farmerName && s.farmerName.toLowerCase().includes(term))
      );
      return pigs.slice(0, 5).map(p => ({
        type: 'swine' as const,
        label: `${p.pigIdTag || p.earTagNo} - ${p.farmerName} (${p.barangay})`,
        data: p,
      }));
    }

    // Admin search: Barangays + Swine
    const matchedBg = HINUNANGAN_BARANGAYS.filter(b => b.name.toLowerCase().includes(term));
    const matchedSwine = swineList.filter(
      s =>
        (s.pigIdTag && s.pigIdTag.toLowerCase().includes(term)) ||
        (s.farmerName && s.farmerName.toLowerCase().includes(term))
    );

    const results: any[] = [];
    matchedBg.forEach(b => results.push({ type: 'barangay', label: `Brgy. ${b.name}`, data: b }));
    matchedSwine.slice(0, 5).forEach(s =>
      results.push({
        type: 'swine',
        label: `${s.pigIdTag || s.earTagNo} - ${s.farmerName} (${s.barangay})`,
        data: s,
      })
    );
    return results;
  }, [searchTerm, authorizedBarangayName, filteredSwineRecords, swineList]);

  // Handle clicking a barangay polygon
  const handleBarangayClick = (name: string) => {
    if (isManualPinMode || isLocationPicker) return;
    if (authorizedBarangayName && name.toLowerCase() !== authorizedBarangayName.toLowerCase()) {
      setAccessWarning(`Access restricted. You are assigned to: ${authorizedBarangayName}`);
      setTimeout(() => setAccessWarning(null), 4000);
      return;
    }

    const metric = heatmapBarangayMetrics.find(m => m.barangayName.toLowerCase() === name.toLowerCase());
    if (metric) {
      setSelectedBarangayData(metric);
      setTargetCenter({ lat: metric.latitude, lng: metric.longitude });
      setTargetZoom(14);
    }
  };

  useEffect(() => {
    if (!selectedBarangayData) return;
    const updated = heatmapBarangayMetrics.find(m => m.barangayName === selectedBarangayData.barangayName);
    if (updated) setSelectedBarangayData(updated);
  }, [heatmapBarangayMetrics]);

  useEffect(() => {
    if (!settingsLoading && !apiSettings.googleMapsKey) onSwitchToLeaflet?.();
  }, [settingsLoading, apiSettings.googleMapsKey, onSwitchToLeaflet]);

  if (settingsLoading) return <div role="status" className="p-6">Loading map configuration…</div>;
  if (!apiSettings.googleMapsKey) {
    return <div role="status" className="p-6 rounded-xl bg-amber-50 text-amber-900">Google Maps is not configured. Ask an administrator to configure the Maps key in API settings. {onSwitchToLeaflet && <button onClick={onSwitchToLeaflet} className="underline">Use Leaflet</button>}</div>;
  }

  return (
    <div className="relative w-full h-[min(66dvh,720px)] min-h-[320px] overflow-hidden rounded-2xl border border-stone-200 bg-stone-900 shadow-xl select-none md:h-[min(76dvh,900px)] 2xl:h-[min(82dvh,1100px)]">
      {/* Top Warning Banner for Access Control */}
      {accessWarning && (
        <div role="alert" className="absolute inset-x-2 top-2 z-50 mx-auto flex max-w-xl items-start gap-2 rounded-xl border border-rose-300 bg-rose-600/95 px-3 py-2 text-xs font-semibold text-white shadow-2xl backdrop-blur-md sm:text-sm">
          <AlertTriangle className="w-5 h-5 text-amber-200 flex-shrink-0" />
          <span>{<LocalizedFeedback value={accessWarning} />}</span>
          <button
            type="button"
            aria-label="Dismiss warning"
            onClick={() => setAccessWarning(null)}
            className="ml-auto shrink-0 hover:opacity-80 p-0.5 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top bar: badge, search and tools flow without overlapping on phones; one row on wide screens. */}
      <div className="pointer-events-none absolute inset-x-2 top-2 z-30 flex flex-col gap-1.5 lg:flex-row lg:items-start lg:justify-between lg:gap-3">
      {/* Role / Assigned Barangay Indicator Badge */}
      <div className="pointer-events-auto flex min-w-0 items-center self-start">
        <div className="flex h-9 min-w-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-stone-700 bg-stone-900/90 px-2.5 text-[11px] text-white shadow-md backdrop-blur-md sm:text-xs">
          {isFocal ? (
            <>
              <Lock className="w-3.5 h-3.5 shrink-0 text-amber-400" />
              <span className="hidden text-stone-400 sm:inline">Focal Account:</span>
              <span className="truncate font-bold text-emerald-400">Brgy. {authorizedBarangayName}</span>
              <span className="hidden shrink-0 rounded border border-amber-500/30 bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300 sm:inline">
                RESTRICTED ACCESS
              </span>
            </>
          ) : (
            <>
              <Shield className="w-3.5 h-3.5 shrink-0 text-blue-400" />
              <span className="text-stone-400">Admin<span className="hidden sm:inline"> Mode</span>:</span>
              <span className="truncate font-bold text-white"><span className="2xl:hidden">All 40 barangays</span><span className="hidden 2xl:inline">Full Municipality Access (40 Barangays)</span></span>
            </>
          )}
        </div>
      </div>

      {/* Search & tools */}
      <div className="pointer-events-auto flex min-w-0 flex-wrap items-center justify-start gap-1 sm:gap-1.5 sm:justify-end lg:max-w-[78%]">
        {onPickLocation && currentRole !== 'agent' && currentRole !== 'landing' && (
          <button type="button" onClick={() => setIsManualPinMode(value => !value)} aria-pressed={isManualPinMode}
            aria-label={isManualPinMode ? translateInterfaceText("Pin Mode Active") : translateInterfaceText("Select Location for Registration")}
            className={`h-9 min-w-9 px-2 sm:px-2.5 rounded-xl border shadow-md backdrop-blur-md inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition cursor-pointer ${isManualPinMode ? 'bg-emerald-600 text-white border-emerald-500' : 'bg-stone-900/90 text-stone-200 border-stone-700 hover:bg-stone-800'}`}>
            <MapPin className="w-4 h-4 shrink-0" /><span className="hidden xl:inline">{isManualPinMode ? translateInterfaceText("Pin Mode Active") : translateInterfaceText("Select Location for Registration")}</span>
          </button>
        )}
        {/* Search Bar */}
        <div className="relative min-w-0 basis-full sm:basis-auto order-first sm:order-none">
          <div className="flex h-9 items-center bg-stone-900/90 border border-stone-700 rounded-xl px-2.5 shadow-md backdrop-blur-md text-xs text-white">
            <Search className="w-3.5 h-3.5 shrink-0 text-stone-400 mr-1.5" />
            <input
              type="text"
              placeholder={isFocal ? `Search Brgy. ${authorizedBarangayName}...` : translateInterfaceText("Search barangay or swine...")}
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              aria-label={translateInterfaceText("Search barangay or swine...")}
              className="min-w-0 flex-1 bg-transparent text-white placeholder-stone-400 outline-none sm:w-44 xl:w-56 text-xs"
            />
            {searchTerm && (
              <button type="button" aria-label="Clear search" onClick={() => setSearchTerm('')} className="text-stone-400 hover:text-white">
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Search Results Dropdown */}
          {searchResults.length > 0 && (
            <div className="absolute top-full mt-1 right-0 w-full sm:w-64 bg-stone-900/95 border border-stone-700 rounded-xl shadow-2xl p-1.5 z-40 backdrop-blur-md">
              {searchResults.map((res, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    if (res.type === 'barangay') {
                      handleBarangayClick(res.data.name);
                    } else {
                      setSelectedSwineRecord(res.data);
                      if (res.data.latitude && res.data.longitude) {
                        setTargetCenter({ lat: res.data.latitude, lng: res.data.longitude });
                        setTargetZoom(16);
                      }
                    }
                    setSearchTerm('');
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-stone-800 text-xs text-stone-200 flex items-center justify-between transition cursor-pointer"
                >
                  <span className="truncate">{res.label}</span>
                  <ChevronRight className="w-3.5 h-3.5 text-stone-500" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Filters Toggle Button */}
        <button
          type="button"
          aria-expanded={isFilterPanelOpen}
          aria-label="Filters"
          onClick={() => setIsFilterPanelOpen(!isFilterPanelOpen)}
          className={`h-9 min-w-9 px-2 sm:px-2.5 rounded-xl border shadow-md backdrop-blur-md inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition cursor-pointer ${
            isFilterPanelOpen
              ? 'bg-emerald-600 text-white border-emerald-500'
              : 'bg-stone-900/90 text-stone-200 border-stone-700 hover:bg-stone-800'
          }`}
        >
          <Layers className="w-4 h-4 shrink-0" />
          <span className="hidden xl:inline"><InterfaceText source="Filters" /></span>
        </button>

        {/* Map Type Toggle */}
        <div role="group" aria-label="Base map" className="flex h-9 items-center bg-stone-900/90 border border-stone-700 rounded-xl p-0.5 shadow-md backdrop-blur-md text-xs">
          <button
            type="button"
            aria-pressed={mapType === 'hybrid'}
            onClick={() => setMapType('hybrid')}
            className={`h-8 px-1.5 sm:px-2.5 rounded-lg text-[11px] sm:text-xs font-medium transition cursor-pointer ${
              mapType === 'hybrid' ? 'bg-emerald-600 text-white' : 'text-stone-300 hover:text-white'
            }`}
          ><span className="sm:hidden">Sat</span><span className="hidden sm:inline"><InterfaceText source="Satellite" /></span></button>
          <button
            type="button"
            aria-pressed={mapType === 'roadmap'}
            onClick={() => setMapType('roadmap')}
            className={`h-8 px-1.5 sm:px-2.5 rounded-lg text-[11px] sm:text-xs font-medium transition cursor-pointer ${
              mapType === 'roadmap' ? 'bg-emerald-600 text-white' : 'text-stone-300 hover:text-white'
            }`}
          >
            Roads
          </button>
          <button
            type="button"
            aria-pressed={mapType === 'terrain'}
            onClick={() => setMapType('terrain')}
            className={`h-8 px-1.5 sm:px-2.5 rounded-lg text-[11px] sm:text-xs font-medium transition cursor-pointer ${
              mapType === 'terrain' ? 'bg-emerald-600 text-white' : 'text-stone-300 hover:text-white'
            }`}
          >
            Terrain
          </button>
        </div>

        {/* Fallback to Leaflet Button */}
        {onSwitchToLeaflet && (
          <button
            type="button"
            aria-label="Switch to the offline-ready map"
            onClick={onSwitchToLeaflet}
            className="h-9 min-w-9 px-2 sm:px-2.5 rounded-xl border shadow-md backdrop-blur-md inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition cursor-pointer bg-stone-900/90 hover:bg-stone-800 text-stone-300 border-stone-700"
            title="Switch to Offline-Ready Leaflet Map"
          >
            <Activity className="w-4 h-4 shrink-0 text-amber-400" />
            <span className="hidden xl:inline">Leaflet</span>
          </button>
        )}
        {!isLegendOpen && (
          <button type="button" onClick={() => setIsLegendOpen(true)} aria-label="Show map legend" title="Show map legend"
            className="h-9 min-w-9 px-2 sm:px-2.5 rounded-xl border shadow-md backdrop-blur-md inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition cursor-pointer bg-stone-900/90 hover:bg-stone-800 text-stone-300 border-stone-700">
            <Eye className="w-4 h-4 shrink-0" /><span className="hidden 2xl:inline">Legend</span>
          </button>
        )}
      </div>
      </div>

      {/* Filter & Layer Drawer Panel */}
      {isFilterPanelOpen && (
        <div role="region" aria-label="GIS layer and record filters" onKeyDown={event => { if (event.key === 'Escape') setIsFilterPanelOpen(false); }} className="absolute inset-2 z-50 overflow-y-auto overscroll-contain bg-stone-900/97 border border-stone-700 rounded-2xl p-4 shadow-2xl backdrop-blur-md text-white text-xs space-y-3.5 sm:inset-auto sm:top-14 sm:right-3 sm:w-80 sm:max-h-[calc(100%-4.5rem)]">
          <div className="flex items-center justify-between pb-2 border-b border-stone-800">
            <h3 className="font-bold text-sm text-emerald-400 flex items-center gap-1.5">
              <Layers className="w-4 h-4" /> GIS Layer & Record Filters
            </h3>
            <button type="button" aria-label="Close filters" onClick={() => setIsFilterPanelOpen(false)} className="-m-1 flex h-9 w-9 items-center justify-center rounded-lg text-stone-400 hover:bg-stone-800 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Barangay Filter (Admin Only; Locked for Focal Person) */}
          <div>
            <label className="text-[11px] font-semibold text-stone-400 uppercase tracking-wider block mb-1"><InterfaceText source="Barangay Scope" /></label>
            {isFocal ? (
              <div className="bg-stone-800/80 border border-amber-500/40 rounded-xl px-3 py-2 text-stone-300 flex items-center justify-between">
                <span>{authorizedBarangayName}</span>
                <span className="text-[10px] text-amber-400 font-semibold uppercase flex items-center gap-1">
                  <Lock className="w-3 h-3" /> Locked to Assigned
                </span>
              </div>
            ) : (
              <select
                value={selectedBarangayFilter}
                onChange={e => setSelectedBarangayFilter(e.target.value)}
                className="w-full bg-stone-800 border border-stone-700 rounded-xl px-3 py-2 text-white outline-none cursor-pointer"
              >
                <option value="all">All 40 Hinunangan Barangays</option>
                {HINUNANGAN_BARANGAYS.map(b => (
                  <option key={b.id} value={b.name}>
                    Brgy. {b.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Swine Type Filter */}
          <div>
            <label className="text-[11px] font-semibold text-stone-400 uppercase tracking-wider block mb-1"><InterfaceText source="Swine Type" /></label>
            <select
              value={selectedSwineType}
              onChange={e => setSelectedSwineType(e.target.value)}
              className="w-full bg-stone-800 border border-stone-700 rounded-xl px-3 py-2 text-white outline-none cursor-pointer"
            >
              <option value="all">All Swine Types (Boar, Sow, Piglet, etc.)</option>
              <option value="boar">{translateInterfaceText("Breeding Boars")}</option>
              <option value="sow">Breeding Sows</option>
              <option value="piglet">Piglets</option>
              <option value="grower">Growers</option>
              <option value="finisher">Fatteners / Finishers</option>
            </select>
          </div>

          {/* Market Status Filter */}
          <div>
            <label className="text-[11px] font-semibold text-stone-400 uppercase tracking-wider block mb-1"><InterfaceText source="Market Status" /></label>
            <select
              value={selectedMarketStatus}
              onChange={e => setSelectedMarketStatus(e.target.value)}
              className="w-full bg-stone-800 border border-stone-700 rounded-xl px-3 py-2 text-white outline-none cursor-pointer"
            >
              <option value="all">All Market Statuses</option>
              <option value="ready_to_sell">🌟 Ready for Market Sale Only</option>
              <option value="active">Active / Healthy</option>
              <option value="sold">{translateInterfaceText("Sold")}</option>
            </select>
          </div>

          {/* ASF Zone Filter */}
          <div>
            <label className="text-[11px] font-semibold text-stone-400 uppercase tracking-wider block mb-1">
              ASF Biosafety Zone
            </label>
            <select
              value={selectedAsfZone}
              onChange={e => setSelectedAsfZone(e.target.value)}
              className="w-full bg-stone-800 border border-stone-700 rounded-xl px-3 py-2 text-white outline-none cursor-pointer"
            >
              <option value="all">{translateInterfaceText("All ASF Zones")}</option>
              <option value="RED">🔴 Red Zone (Infected / Quarantine)</option>
              <option value="PINK">🟣 Pink Zone (Buffer)</option>
              <option value="YELLOW">🟡 Yellow Zone (Surveillance)</option>
              <option value="GREEN">🟢 Green Zone (Protected / Free)</option>
            </select>
          </div>

          {/* Heatmap Controls */}
          <div className="pt-2 border-t border-stone-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-stone-300 flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-orange-400" /> Livestock Heatmap
              </span>
              <input
                type="checkbox"
                checked={showHeatmap}
                onChange={e => setShowHeatmap(e.target.checked)}
                className="w-4 h-4 rounded text-emerald-600 cursor-pointer accent-emerald-500"
              />
            </div>

            {showHeatmap && (
              <div className="space-y-2 pl-2 border-l-2 border-orange-500/40 mt-1.5">
                <div>
                  <label className="text-[10px] text-stone-400 block mb-1">Heatmap Mode</label>
                  <select
                    value={heatmapMode}
                    onChange={e => setHeatmapMode(e.target.value as HeatmapMode)}
                    className="w-full bg-stone-800 border border-stone-700 rounded-lg px-2 py-1 text-xs text-stone-200 outline-none"
                  >
                    <option value="swine_density">Total Swine Density</option>
                    <option value="farmer_density">Farmer Density</option>
                    <option value="ready_to_sell">{translateInterfaceText("Ready-to-Sell Swine")}</option>
                    <option value="breeding_boar">Breeding Boar Density</option>
                    <option value="registry_activity">Registrations (last 30 days)</option>
                  </select>
                </div>
                <HeatmapClassificationFilters selectedClasses={heatmapClasses} onChange={setHeatmapClasses}
                  readyOnly={heatmapReadyOnly} onReadyOnlyChange={setHeatmapReadyOnly} count={heatmapSwine.length} />

                <div>
                  <div className="flex justify-between text-[10px] text-stone-400 mb-0.5">
                    <span>Heatmap Opacity</span>
                    <span>{Math.round(heatmapOpacity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0.1"
                    max="0.9"
                    step="0.05"
                    value={heatmapOpacity}
                    onChange={e => setHeatmapOpacity(parseFloat(e.target.value))}
                    className="w-full accent-orange-500 cursor-pointer"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Layer Visibility Toggles */}
          <div className="pt-2 border-t border-stone-800 space-y-1.5">
            <label className="text-[11px] font-semibold text-stone-400 uppercase tracking-wider block mb-1">
              Display Layers
            </label>
            <label className="flex min-h-9 items-center justify-between gap-3 text-stone-300 hover:text-white cursor-pointer py-1">
              <span>Barangay Polygons</span>
              <input
                type="checkbox"
                checked={showBoundaries}
                onChange={e => setShowBoundaries(e.target.checked)}
                className="h-5 w-5 shrink-0 rounded accent-emerald-500 cursor-pointer"
              />
            </label>
            <label className="flex min-h-9 items-center justify-between gap-3 text-stone-300 hover:text-white cursor-pointer py-1">
              <span>Swine Locations (🐖)</span>
              <input
                type="checkbox"
                checked={showSwinePins}
                onChange={e => setShowSwinePins(e.target.checked)}
                className="h-5 w-5 shrink-0 rounded accent-emerald-500 cursor-pointer"
              />
            </label>
            <label className="flex min-h-9 items-center justify-between gap-3 text-stone-300 hover:text-white cursor-pointer py-1">
              <span>Farmer Locations (👤)</span>
              <input
                type="checkbox"
                checked={showFarmerPins}
                onChange={e => setShowFarmerPins(e.target.checked)}
                className="h-5 w-5 shrink-0 rounded accent-emerald-500 cursor-pointer"
              />
            </label>
            <label className="flex min-h-9 items-center justify-between gap-3 text-stone-300 hover:text-white cursor-pointer py-1">
              <span>Barangay Labels</span>
              <input
                type="checkbox"
                checked={showLabels}
                onChange={e => setShowLabels(e.target.checked)}
                className="h-5 w-5 shrink-0 rounded accent-emerald-500 cursor-pointer"
              />
            </label>
          </div>
        </div>
      )}

      {settingsError && <p role="alert" className="absolute bottom-0 z-50 bg-white p-2 text-red-700">{<LocalizedFeedback value={settingsError} />}</p>}
      {pickedPoint && <div role="status" className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 max-w-[90%] rounded-xl border border-emerald-700 bg-white px-3 py-2 text-xs text-emerald-950 shadow-lg">
        <strong><InterfaceText source="Selected GPS location" /></strong><br />
        {pickedPoint.lat.toFixed(6)}, {pickedPoint.lng.toFixed(6)} · {findBarangayContainingPoint(pickedPoint.lat,pickedPoint.lng) || 'Outside configured barangay boundaries'}
      </div>}
      {/* Main Google Maps Viewport */}
      <APIProvider apiKey={apiSettings.googleMapsKey} onError={() => { if (apiSettings.quotaDefenseEnabled) onSwitchToLeaflet?.(); }}>
        <GoogleMap
          mapId={import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID'}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={defaultCenter}
          defaultZoom={13}
          mapTypeId={mapType}
          disableDefaultUI={true}
          gestureHandling="greedy"
          className="w-full h-full"
          onClick={e => {
            if ((isLocationPicker || isManualPinMode) && onPickLocation && e.detail.latLng) {
              const { lat, lng } = e.detail.latLng;
              setPickedPoint({ lat, lng });
              const containingBarangay = findBarangayContainingPoint(lat, lng);
              setAccessWarning(containingBarangay ? null : 'Selected point is outside configured barangay boundaries. Choose a location inside an official barangay.');
              onPickLocation(lat, lng, containingBarangay);
            }
          }}
          options={{ draggableCursor: isManualPinMode || isLocationPicker ? 'crosshair' : undefined, disableDoubleClickZoom: isManualPinMode || isLocationPicker }}
        >
          <MapCameraController targetCenter={targetCenter} targetZoom={targetZoom} manualPinActive={isManualPinMode || isLocationPicker} />
          <GoogleMapNavigationControls onUsePosition={isManualPinMode || isLocationPicker ? (lat, lng) => {
            setPickedPoint({ lat, lng });
            if (onPickLocation) {
              const containingBarangay = findBarangayContainingPoint(lat, lng);
              setAccessWarning(containingBarangay ? null : 'Your current GPS position is outside configured barangay boundaries. Choose a location inside an official barangay.');
              onPickLocation(lat, lng, containingBarangay);
            }
          } : undefined} />
          {pickedPoint && <AdvancedMarker position={pickedPoint} zIndex={5000}>
            <div aria-label={translateInterfaceText("Selected GPS location")} style={{ transform: 'translate(-50%, -100%)', fontSize: 28, filter: 'drop-shadow(0 2px 4px rgba(0,0,0,.5))' }}>📍</div>
          </AdvancedMarker>}

          <GoogleMapOverlays>
            {/* 1. Barangay Cadastral Boundaries (Filtered by Authorization) */}
            {/* One barangay in scope (focal account or Barangay Scope filter): only its outline is
                drawn, even with the Barangay Polygons layer off. */}
            {(showBoundaries || Boolean(authorizedBarangayName) || selectedBarangayFilter !== 'all') &&
              HINUNANGAN_BARANGAYS.map(b => {
                const scopedBarangay = (authorizedBarangayName || (selectedBarangayFilter !== 'all' ? selectedBarangayFilter : '')).toLowerCase();
                if (scopedBarangay && b.name.toLowerCase() !== scopedBarangay) {
                  return null;
                }

                const rawCoords =
                  storedBarangayBoundaries[b.name] || HINUNANGAN_BARANGAY_BOUNDARIES[b.name] || [];
                if (!rawCoords || rawCoords.length < 3) return null;

                const path = rawCoords.map(coord => ({ lat: coord[0], lng: coord[1] }));
                const metric = allBarangayMetrics.find(
                  m => m.barangayName.toLowerCase() === b.name.toLowerCase()
                );

                const riskLevel = metric?.riskLevel || b.defaultRiskLevel;
                const heatMetric = heatmapBarangayMetrics.find(m => m.barangayName.toLowerCase() === b.name.toLowerCase());
                const populationColor = showHeatmap && heatmapMode === 'swine_density' && heatMetric?.totalSwine
                  ? getPopulationClassColor(heatMetric.populationClass)
                  : null;
                const strokeColor = populationColor ||
                  (riskLevel === 'red' ? '#dc2626' : riskLevel === 'yellow' ? '#d97706' : '#059669');
                const fillColor = populationColor || strokeColor;
                const isHovered = hoveredBarangay === b.name;
                const isSelected = Boolean(
                  (selectedBarangay && b.name.toLowerCase() === selectedBarangay.toLowerCase()) ||
                  (selectedBarangayFilter !== 'all' && b.name.toLowerCase() === selectedBarangayFilter.toLowerCase())
                );

                return (
                  <Polygon
                    key={b.id}
                    paths={path}
                    strokeColor={isSelected ? '#10b981' : strokeColor}
                    strokeOpacity={isSelected ? 1 : 0.9}
                    strokeWeight={isSelected ? 4 : isHovered ? 3 : 1.5}
                    fillColor={isSelected ? '#10b981' : fillColor}
                    fillOpacity={isSelected ? 0.42 : isHovered ? 0.35 : boundaryOpacity}
                    clickable={!isManualPinMode && !isLocationPicker}
                    zIndex={isSelected ? 100 : 1}
                    onClick={() => handleBarangayClick(b.name)}
                    onMouseOver={() => setHoveredBarangay(b.name)}
                    onMouseOut={() => setHoveredBarangay(null)}
                  />
                );
              })}

            {/* 2. Heatmap Density Circles (Calculated from Real Swine Records) */}
            {showHeatmap &&
              heatmapData.points.map((pt, idx) => {
                const color = heatmapMode === 'swine_density'
                  ? getPopulationClassColor(pt.populationClass)
                  : getHeatmapColor(pt.intensity, heatmapOpacity);
                const radius = Math.max(120, Math.min(650, pt.intensity * 600));

                return (
                  <Circle
                    key={`heat-${idx}`}
                    center={{ lat: pt.lat, lng: pt.lng }}
                    radius={radius}
                    fillColor={color}
                    fillOpacity={heatmapOpacity}
                    strokeColor="#ffffff"
                    strokeOpacity={0.3}
                    strokeWeight={0.75}
                    clickable={false}
                  />
                );
              })}

            {/* 3. Swine Markers with Pig Icon 🐖 */}
            {showSwinePins &&
              swineWithGps.map(swine => {
                const isReady = swine.readyToSell || swine.status === 'ready_to_sell';
                return (
                  <AdvancedMarker
                    clickable={!isManualPinMode && !isLocationPicker}
                    key={swine.id}
                    position={{ lat: swine.latitude, lng: swine.longitude }}
                    onClick={() => {
                      setSelectedSwineRecord(swine);
                      setSelectedFarmerData(null);
                    }}
                  >
                    <div
                      style={{
                        transform: 'translate(-50%, -100%)',
                        cursor: 'pointer',
                        filter: 'drop-shadow(0 3px 6px rgba(0,0,0,0.4))',
                        transition: 'transform 0.15s ease-out',
                      }}
                      className="hover:scale-125 flex flex-col items-center"
                    >
                      <div
                        style={{
                          backgroundColor: isReady ? '#f59e0b' : '#dc2626',
                          color: '#ffffff',
                          borderRadius: '50%',
                          width: '28px',
                          height: '28px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          border: '2px solid #ffffff',
                          fontSize: '14px',
                          boxShadow: isReady ? '0 0 10px rgba(245,158,11,0.8)' : 'none',
                        }}
                      >
                        🐖
                      </div>
                      <div className="bg-stone-900/90 text-white font-bold text-[10px] px-1 py-0.2 rounded mt-0.5 border border-stone-700 whitespace-nowrap">
                        {swine.pigIdTag || swine.earTagNo}
                      </div>
                    </div>
                  </AdvancedMarker>
                );
              })}

            {/* 4. Farmer Markers with Icon 👤 */}
            {showFarmerPins &&
              farmerMarkers.map((farmer, idx) => (
                <AdvancedMarker
                    clickable={!isManualPinMode && !isLocationPicker}
                  key={`farmer-${idx}`}
                  position={{ lat: farmer.lat, lng: farmer.lng }}
                  onClick={() => {
                    setSelectedFarmerData(farmer);
                    setSelectedSwineRecord(null);
                  }}
                >
                  <div
                    style={{
                      transform: 'translate(calc(-50% + 40px), -100%)',
                      cursor: 'pointer',
                      filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.3))',
                    }}
                    className="hover:scale-115 flex items-center justify-center bg-blue-600 text-white w-6 h-6 rounded-full border border-white text-xs"
                    title={`Farmer: ${farmer.farmerName}`}
                  >
                    👤
                  </div>
                </AdvancedMarker>
              ))}

            {/* 5. Swine Marker Detail InfoWindow with "View Swine Record" button */}
            {selectedSwineRecord && selectedSwineRecord.latitude > 0 && selectedSwineRecord.longitude > 0 && (
              <InfoWindow
                disableAutoPan={isManualPinMode || isLocationPicker}
                position={{ lat: selectedSwineRecord.latitude, lng: selectedSwineRecord.longitude }}
                onCloseClick={() => setSelectedSwineRecord(null)}
              >
                <div className="p-2 max-w-xs text-stone-900">
                  <div className="flex items-center justify-between pb-1.5 border-b border-stone-200">
                    <span className="font-bold text-sm text-emerald-800 flex items-center gap-1">
                      🐖 {selectedSwineRecord.pigIdTag || selectedSwineRecord.earTagNo}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase ${
                        selectedSwineRecord.readyToSell || selectedSwineRecord.status === 'ready_to_sell'
                          ? 'bg-amber-100 text-amber-800 border border-amber-300'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {selectedSwineRecord.readyToSell ? translateInterfaceText("Ready for Sale") : selectedSwineRecord.status}
                    </span>
                  </div>

                  <div className="text-xs space-y-1 my-2">
                    <div>
                      <span className="text-stone-500"><InterfaceText source="Farmer:" /></span>{' '}
                      <strong className="text-stone-900">{selectedSwineRecord.farmerName}</strong>
                    </div>
                    <div>
                      <span className="text-stone-500"><InterfaceText source="Barangay:" /></span>{' '}
                      <strong>{selectedSwineRecord.barangay}</strong>
                    </div>
                    <div>
                      <span className="text-stone-500">Swine Type:</span>{' '}
                      <strong className="capitalize">{selectedSwineRecord.swineType}</strong>
                    </div>
                    <div>
                      <span className="text-stone-500"><InterfaceText source="Age:" /></span>{' '}
                      <strong>{selectedSwineRecord.birthDate ? calculateSwineAge(selectedSwineRecord.birthDate).display : selectedSwineRecord.ageDays > 0 ? `${selectedSwineRecord.ageDays} days` : 'Not recorded'}</strong>
                    </div>
                    <div>
                      <span className="text-stone-500">Weight:</span>{' '}
                      <strong>
                        {selectedSwineRecord.actualWeightKg != null ? `${selectedSwineRecord.actualWeightKg} kg` : 'Not recorded'}
                      </strong>
                    </div>
                  </div>

                  <div className="text-xs">Registered: {selectedSwineRecord.registeredAt || 'Not recorded'}</div>
                  <div className="text-xs">Ready to sell: {selectedSwineRecord.readyToSell || selectedSwineRecord.status === 'ready_to_sell' ? 'Yes' : 'No'}</div>
                  {selectedSwineRecord.photoUrl && /^https?:\/\//i.test(selectedSwineRecord.photoUrl) && <img src={selectedSwineRecord.photoUrl} alt="Record photo" className="max-h-36 max-w-full object-contain" />}
                  {onViewSwineRecord && (
                    <button
                      onClick={() => {
                        onViewSwineRecord(selectedSwineRecord);
                        setSelectedSwineRecord(null);
                      }}
                      className="w-full mt-2 bg-emerald-700 hover:bg-emerald-600 text-white font-bold py-1.5 px-3 rounded-lg text-xs flex items-center justify-center gap-1.5 transition cursor-pointer shadow-sm"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> View Swine Record
                    </button>
                  )}
                </div>
              </InfoWindow>
            )}

            {/* 6. Farmer Marker Detail InfoWindow */}
            {selectedFarmerData && (
              <InfoWindow
                disableAutoPan={isManualPinMode || isLocationPicker}
                position={{ lat: selectedFarmerData.lat, lng: selectedFarmerData.lng }}
                onCloseClick={() => setSelectedFarmerData(null)}
              >
                <div className="p-2 max-w-xs text-stone-900">
                  <div className="flex items-center gap-1.5 pb-1 border-b border-stone-200">
                    <span className="text-blue-600 font-bold text-sm">👤 Registered Swine Farmer</span>
                  </div>
                  <div className="text-xs space-y-1 my-2">
                    <div>
                      <span className="text-stone-500">Name:</span> <strong>{selectedFarmerData.farmerName}</strong>
                    </div>
                    <div>
                      <span className="text-stone-500">Contact:</span> <strong>{selectedFarmerData.contact}</strong>
                    </div>
                    <div>
                      <span className="text-stone-500"><InterfaceText source="Barangay:" /></span> <strong>{selectedFarmerData.barangay}</strong>
                    </div>
                    <div>
                      <span className="text-stone-500">Total Registered Swine:</span>{' '}
                      <strong className="text-emerald-700 font-bold">{selectedFarmerData.swineCount}{" "}<InterfaceText source="heads" /></strong>
                    </div>
                  </div>
                </div>
              </InfoWindow>
            )}
          </GoogleMapOverlays>
        </GoogleMap>
      </APIProvider>

      {/* Selected Barangay Live Livestock Stats Card (Admin & Focal Inspector) */}
      {selectedBarangayData && (
        <div className="absolute inset-x-2 bottom-2 z-[45] max-h-[60%] overflow-y-auto md:inset-x-auto md:left-14 md:bottom-4 md:w-84 md:max-h-[calc(100%-10rem)] bg-stone-900/95 border border-stone-700 rounded-2xl p-4 shadow-2xl backdrop-blur-md text-white text-xs">
          <div className="flex items-center justify-between pb-2 border-b border-stone-800">
            <div>
              <h4 className="font-bold text-sm text-emerald-400 flex items-center gap-1.5">
                <Building className="w-4 h-4" /> Brgy. {selectedBarangayData.barangayName}
              </h4>
              <span className="text-[10px] text-stone-400">
                Focal Officer: {selectedBarangayData.focalPersonName || translateInterfaceText("Municipal Office")}
              </span>
            </div>
            <button type="button" aria-label="Close barangay information" onClick={() => setSelectedBarangayData(null)} className="text-stone-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 my-2.5">
            <div className="bg-stone-800/80 p-2 rounded-xl border border-stone-700/60">
              <span className="text-stone-400 text-[10px] block"><InterfaceText source="Total Swine Heads" /></span>
              <strong className="text-lg text-emerald-400 font-black">{selectedBarangayData.totalSwine}</strong>
            </div>
            <div className="bg-stone-800/80 p-2 rounded-xl border border-stone-700/60">
              <span className="text-stone-400 text-[10px] block"><InterfaceText source="Registered Farmers" /></span>
              <strong className="text-lg text-blue-400 font-black">{selectedBarangayData.registeredFarmers}</strong>
            </div>
          </div>

          <div className="space-y-1.5 bg-stone-800/40 p-2 rounded-xl border border-stone-800">
            <div className="flex justify-between">
              <span className="text-stone-400">Breeding Boars:</span>
              <strong className="text-amber-400">{selectedBarangayData.breedingBoars}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-400">Breeding Sows:</span>
              <strong className="text-purple-400">{selectedBarangayData.breedingSows}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-400">Piglets:</span>
              <strong>{selectedBarangayData.piglets}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-400">Growers:</span>
              <strong>{selectedBarangayData.growers}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-400">Fatteners / Finishers:</span>
              <strong>{selectedBarangayData.fatteners}</strong>
            </div>
            <div className="flex justify-between pt-1 border-t border-stone-700">
              <span className="text-stone-400">Ready for Market Sale:</span>
              <strong className="text-emerald-400">🌟 {selectedBarangayData.readyForSale}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-400">ASF Zone Status:</span>
              <span
                className={`font-bold text-[10px] px-1.5 py-0.5 rounded uppercase ${
                  selectedBarangayData.asfZone === 'RED'
                    ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                    : selectedBarangayData.asfZone === 'YELLOW'
                    ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                    : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                }`}
              >
                {selectedBarangayData.asfZone}<InterfaceText source="ZONE" /></span>
            </div>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
            <span>Total registered records: {allBarangayMetrics.find(metric => metric.barangayName === selectedBarangayData.barangayName)?.totalRegisteredSwine || 0}</span>
            <span>Active swine: {selectedBarangayData.activeSwine}</span>
            <span>Farms with GPS: {selectedBarangayData.farmsWithGps}</span>
            <span>Records with GPS: {selectedBarangayData.swineWithGps}</span>
            <span>Missing GPS: {selectedBarangayData.swineWithoutGps}</span>
            <span>Registrations (30 days): {selectedBarangayData.registrationActivity}</span>
          </div>
          {selectedBarangayData.swineWithoutGps > 0 && (
            <div className="mt-2 p-2 bg-stone-800/60 rounded-xl border border-stone-700 text-[10px] text-stone-300">
              <span className="text-amber-400 font-semibold block mb-0.5">ℹ Geographic Polygon Association:</span>
              {selectedBarangayData.swineWithoutGps} swine record(s) without pen GPS coordinates are associated with this barangay polygon without invented coordinates.
            </div>
          )}
        </div>
      )}

      {/* Map Legend (Permanent / Collapsible) */}
      <div className="absolute bottom-10 right-2 z-30 sm:right-3 lg:bottom-12">
        {isLegendOpen ? (
          <div className="max-h-[min(22rem,calc(100dvh-12rem))] overflow-y-auto bg-stone-900/95 border border-stone-700 rounded-2xl p-3 shadow-2xl backdrop-blur-md text-white text-xs w-[min(16rem,calc(100vw-5rem))] space-y-2">
            <div className="flex items-center justify-between pb-1 border-b border-stone-800">
              <span className="font-bold text-[11px] text-stone-300 uppercase tracking-wider">GIS Map Legend</span>
              <button type="button" aria-label="Close map legend" onClick={() => setIsLegendOpen(false)} className="text-stone-400 hover:text-white">
                <EyeOff className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-1.5 text-[11px]">
              <div className="flex items-center gap-2">
                <span className="w-4 h-2.5 border border-emerald-500 bg-emerald-500/20 rounded-xs"></span>
                <span>Barangay Cadastral Boundary</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 rounded-full bg-red-600 text-white flex items-center justify-center text-[10px]">
                  🐖
                </span>
                <span>Swine Location (Red: Active, Gold: Ready)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 rounded-full bg-blue-600 text-white flex items-center justify-center text-[10px]">
                  👤
                </span>
                <span>Registered Farmer Location</span>
              </div>
              <div className="pt-1 border-t border-stone-800">
                <span className="text-[10px] text-stone-400 block mb-1 font-semibold">ASF BIOSAFETY ZONES:</span>
                <div className="grid grid-cols-2 gap-1 text-[10px]">
                  <span className="flex items-center gap-1 text-red-400">🔴 Red (Infected)</span>
                  <span className="flex items-center gap-1 text-purple-400">🟣 Pink (Buffer)</span>
                  <span className="flex items-center gap-1 text-yellow-400">🟡 Yellow (Surv.)</span>
                  <span className="flex items-center gap-1 text-emerald-400">🟢 Green (Free)</span>
                </div>
              </div>

              {showHeatmap && (
                <div className="pt-1 border-t border-stone-800">
                  {heatmapMode === 'swine_density' ? (
                    <>
                      <span className="text-[10px] text-stone-300 block mb-1 font-semibold">REGISTERED SWINE POPULATION</span>
                      <div className="space-y-1 text-[10px] text-stone-300">
                        <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-[#dc2626]" />Very high (61+)</div>
                        <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-[#eab308]" />High (31–60)</div>
                        <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-[#8b5cf6]" />Moderate (11–30)</div>
                        <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-[#22c55e]" />Low (1–10); zero = no heat</div>
                      </div>
                      <p className="text-[10px] text-stone-400 mt-1">Colors show active registered swine counts in the selected classifications.</p>
                    </>
                  ) : (
                    <>
                      <span className="text-[10px] text-stone-400 block mb-1 font-semibold">
                        HEATMAP INTENSITY ({heatmapMode.replace('_', ' ').toUpperCase()}):
                      </span>
                      <div className="h-2 w-full rounded bg-gradient-to-r from-emerald-500 via-amber-400 to-red-600" />
                      <div className="flex justify-between text-[10px] text-stone-400 mt-0.5">
                        <span>Min: {heatmapData.minVal}</span>
                        <span>Max: {heatmapData.maxVal}</span>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};
