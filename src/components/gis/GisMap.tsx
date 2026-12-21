import {usePagePreference,text,tagQuery,choice,flag} from '../../hooks/usePagePreference';
import { googleMapsUnavailable, markGoogleMapsUnavailable, removeGoogleQuotaBanner } from '../../utils/googleMapsQuota';
import { LocalizedFeedback } from '../../i18n/LocalizedFeedback';
import { InterfaceText, translateInterfaceText } from '../../i18n/interfaceText';
import 'leaflet/dist/leaflet.css';
import {escapeHtml} from '../../utils/exportEncoding';
import { MapNavigationControls } from './MapNavigationControls';
import { DensityHeatLayer, HEAT_GRADIENT_CSS, type HeatPoint } from './densityHeatLayer';
import type { LiveFix } from '../../hooks/useLiveLocation';
import { useApiSettings } from '../../services/apiSettings.ts';
import { biosecurityApi } from '../../services/api';
import { AutoPinControl } from './AutoPinControl';
import { isAutoPinnedLocation } from '../../utils/autoPin';
import type { BiosecurityIncident } from '../../types';
import React, { Component, Suspense, lazy, useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  MapPin,
  Layers,
  Flame,
  Shield,
  Eye,
  EyeOff,
  Crosshair,
  Info,
  Maximize2,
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
import L from 'leaflet';
import { Barangay, SwineRecord, UserAccount, UserRole, ASFZone } from '../../types';
import { HINUNANGAN_BARANGAYS, HinunanganBarangayGeo, findClosestBarangay } from '../../data/barangays';
import {
  HINUNANGAN_BARANGAY_BOUNDARIES,
  HINUNANGAN_MUNICIPAL_METADATA,
} from '../../data/hinunanganBoundariesGeoJSON';
import {
  initBoundaryStorage,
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
import { GisPrintButton } from '../print/GisPrintButton';
import { calculateSwineAge } from '../../utils/swineRegistryLogic';
// Google Maps is only loaded when a user switches engines, so the default Leaflet map stays light.
const GoogleGisMap = lazy(() => import('./GoogleGisMap').then(module => ({ default: module.GoogleGisMap })));

// Custom 3D Swine Marker Icon with 🐖
const createSwineMarkerIcon = (isReadyToSell: boolean, tagId: string = '', approximate = false) => {
  const bg = isReadyToSell ? '#f59e0b' : '#dc2626';
  const ring = approximate ? 'border: 2px dashed white; opacity: 0.75;' : 'border: 2px solid white;';
  const iconHtml = `
    <div style="position: relative; cursor: pointer; display: flex; flex-direction: column; align-items: center;" class="swine-map-marker">
      <div style="background-color: ${bg}; color: white; width: 28px; height: 28px; border-radius: 50%; display: flex; align-items: center; justify-content: center; ${ring} box-shadow: 0 3px 6px rgba(0,0,0,0.4); font-size: 14px;"${approximate ? ' title="Approximate location"' : ''}>
        🐖
      </div>
      <div style="background: rgba(24, 24, 27, 0.9); color: white; font-weight: 700; font-size: 10px; padding: 1px 4px; border-radius: 4px; border: 1px solid #3f3f46; white-space: nowrap; margin-top: 2px;">
        ${approximate ? '≈ ' : ''}${escapeHtml(tagId)}
      </div>
    </div>
  `;
  return L.divIcon({
    className: 'custom-swine-marker-div',
    html: iconHtml,
    iconSize: [32, 42],
    iconAnchor: [16, 42],
    popupAnchor: [0, -40],
  });
};

// Custom Farmer Marker Icon with 👤
const createFarmerMarkerIcon = (farmerName: string) => {
  const iconHtml = `
    <div style="position: relative; cursor: pointer; display: flex; flex-direction: column; align-items: center;" class="farmer-map-marker">
      <div style="background-color: #2563eb; color: white; width: 24px; height: 24px; border-radius: 50%; display: flex; align-items: center; justify-content: center; border: 1.5px solid white; box-shadow: 0 2px 5px rgba(0,0,0,0.35); font-size: 11px;">
        👤
      </div>
      <div style="background: rgba(24, 24, 27, 0.9); color: white; font-weight: 700; font-size: 10px; padding: 1px 4px; border-radius: 4px; border: 1px solid #3f3f46; white-space: nowrap; margin-top: 2px;">
        ${escapeHtml(farmerName)}
      </div>
    </div>
  `;
  return L.divIcon({
    className: 'custom-farmer-marker-div',
    html: iconHtml,
    iconSize: [28, 38],
    // Offset the icon in pixels; retain the farmer's actual GPS coordinate.
    iconAnchor: [-26, 38],
    popupAnchor: [40, -36],
  });
};

// Clean Barangay Name Text Label on Map
const createBarangayTextLabel = (
  name: string,
  isUrban: boolean,
  riskLevel: 'green' | 'yellow' | 'red',
  isSelected: boolean
) => {
  const borderColor = isSelected
    ? '#dc2626'
    : riskLevel === 'red'
    ? '#ef4444'
    : riskLevel === 'yellow'
    ? '#d97706'
    : '#059669';

  const bgStyle = isSelected
    ? 'background: #dc2626; color: #ffffff; border: 1.5px solid #ffffff; font-weight: 800; box-shadow: 0 3px 8px rgba(220,38,38,0.5); transform: scale(1.1);'
    : 'background: rgba(255, 255, 255, 0.92); color: #1e293b; border: 1px solid rgba(203, 213, 225, 0.9); box-shadow: 0 1.5px 4px rgba(0,0,0,0.18);';

  const iconHtml = `
    <div style="pointer-events: auto; cursor: pointer; display: flex; align-items: center; justify-content: center; transform: translate(-50%, -50%);">
      <div style="${bgStyle} padding: 2px 7px; border-radius: 6px; font-size: 11px; font-weight: 700; white-space: nowrap; font-family: system-ui, -apple-system, sans-serif; display: flex; align-items: center; gap: 4px; backdrop-blur: 4px; transition: all 0.2s ease;">
        <span style="width: 6px; height: 6px; border-radius: 50%; background: ${borderColor}; flex-shrink: 0;"></span>
        <span>${name}</span>
        ${isUrban ? '<span style="font-size: 10px; font-weight: 800; opacity: 0.75; text-transform: uppercase;">• Urban</span>' : ''}
      </div>
    </div>
  `;

  return L.divIcon({
    className: 'custom-barangay-text-label',
    html: iconHtml,
    iconSize: [80, 20],
    iconAnchor: [40, 10],
  });
};

/** Shared size for map toolbar buttons: 36px tall, icon-only on phones, labelled on wide screens. */
const TOOL_BUTTON = 'h-9 min-w-9 px-1.5 sm:px-2.5 rounded-xl border shadow-md backdrop-blur-md inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition cursor-pointer';

export interface GisMapProps {
  syncStatus?: string;
  swineList: SwineRecord[];
  barangays: Barangay[];
  selectedBarangay?: string;
  currentUser?: UserAccount | null;
  currentRole?: UserRole | 'landing';
  onViewSwineRecord?: (swine: SwineRecord) => void;
  onPickLocation?: (lat: number, lng: number, closestBarangay?: string) => void;
  isLocationPicker?: boolean;
  isManualPinMode?: boolean;
  initialCenter?: [number, number];
  targetSwineId?: string | null;
}

interface LeafletGisMapProps extends GisMapProps {
  onSwitchToGoogle?: () => void;
}

const LeafletGisMap: React.FC<LeafletGisMapProps> = ({
  swineList: suppliedSwineList,
  barangays,
  selectedBarangay,
  currentUser,
  currentRole = currentUser?.role || 'landing',
  onViewSwineRecord,
  onPickLocation,
  isLocationPicker = false,
  isManualPinMode: initialManualPinMode = false,
  initialCenter,
  targetSwineId,
  onSwitchToGoogle,
}) => {
  const { settings: apiSettings } = useApiSettings();
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.Layer | null>(null);

  // Dedicated Layer Groups
  const boundariesLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const labelsLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const swinePinsLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const farmerPinsLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const heatmapLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const droppedPinMarkerRef = useRef<L.Marker | null>(null);
  const droppedPinLayerRef = useRef<L.LayerGroup | null>(null);
  const lastFittedScopeRef = useRef('');
  // Live "you are here" GPS marker and accuracy circle; the map follows it until the user drags.
  const liveDotRef = useRef<L.CircleMarker | null>(null);
  const liveAccuracyRef = useRef<L.Circle | null>(null);
  const followLiveRef = useRef(false);

  // Manual Pin Mode state
  const [isManualPinMode, setIsManualPinMode] = useState<boolean>(initialManualPinMode || isLocationPicker);
  const [droppedPin, setDroppedPin] = useState<{ lat: number; lng: number; barangay: string } | null>(
    initialCenter && (initialManualPinMode || isLocationPicker)
      ? { lat: initialCenter[0], lng: initialCenter[1], barangay: findBarangayContainingPoint(initialCenter[0], initialCenter[1]) || 'Outside configured barangay boundaries' }
      : null
  );

  // Refs for stable map click event handler
  const onPickLocationRef = useRef(onPickLocation);
  onPickLocationRef.current = onPickLocation;
  const onViewSwineRecordRef = useRef(onViewSwineRecord);
  onViewSwineRecordRef.current = onViewSwineRecord;
  const swineMarkersRef = useRef<Map<string, L.Marker>>(new Map());

  const isManualPinModeRef = useRef(isManualPinMode);
  isManualPinModeRef.current = isManualPinMode;

  const isLocationPickerRef = useRef(isLocationPicker);
  isLocationPickerRef.current = isLocationPicker;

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

  const preferenceOwner=`${currentUser?.id||'guest'}:${currentRole}:${currentUser?.assignedBarangay||''}`;
  // The registration location picker must not share or rewrite the GIS page's saved filters and URL.
  const persistPreferences = !isLocationPicker;
  // Map Controls State
  const [mapMode, setMapMode] = usePagePreference(preferenceOwner,'gis','mapMode','satellite',choice(['street','satellite','terrain'] as const),persistPreferences);
  const [currentZoom, setCurrentZoom] = useState<number>(13);

  // Layer Visibility
  // Every layer starts unchecked; whatever the user turns on is remembered for this session.
  const [showBoundaries, setShowBoundaries] = usePagePreference<boolean>(preferenceOwner,'gis','boundaries',false,flag,persistPreferences);
  const [showSwinePins, setShowSwinePins] = usePagePreference<boolean>(preferenceOwner,'gis','swinePins',false,flag,persistPreferences);
  const [showFarmerPins, setShowFarmerPins] = usePagePreference<boolean>(preferenceOwner,'gis','farmerPins',false,flag,persistPreferences);
  const [showLabels, setShowLabels] = usePagePreference<boolean>(preferenceOwner,'gis','labels',false,flag,persistPreferences);
  const [showHeatmap, setShowHeatmap] = usePagePreference<boolean>(preferenceOwner,'gis','heatmap',false,flag,persistPreferences);
  const [heatmapMode, setHeatmapMode] = useState<HeatmapMode>('swine_density');
  const [heatmapClasses, setHeatmapClasses] = useState<SwineHeatmapClass[] | null>(null);
  const [heatmapReadyOnly, setHeatmapReadyOnly] = useState(false);
  const [heatmapOpacity, setHeatmapOpacity] = useState<number>(0.5);
  const [boundaryOpacity, setBoundaryOpacity] = useState<number>(0.18);

  // Filter States
  const [selectedBarangayFilter,setSelectedBarangayFilter]=usePagePreference(preferenceOwner,'gis','barangay',authorizedBarangayName||selectedBarangay||'all',authorizedBarangayName?choice([authorizedBarangayName]):text,persistPreferences);
  const [selectedSwineType, setSelectedSwineType] = usePagePreference(preferenceOwner,'gis','selectedSwineType','all',text,persistPreferences);
  const [selectedMarketStatus, setSelectedMarketStatus] = usePagePreference(preferenceOwner,'gis','selectedMarketStatus','all',text,persistPreferences);
  const [selectedAsfZone, setSelectedAsfZone] = usePagePreference(preferenceOwner,'gis','selectedAsfZone','all',text,persistPreferences);

  // UI Panels & Feedback
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState<boolean>(false);
  useEffect(() => {
    if (!isFilterPanelOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setIsFilterPanelOpen(false); };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [isFilterPanelOpen]);
  const [isLegendOpen, setIsLegendOpen] = useState<boolean>(() => typeof window === 'undefined' || window.matchMedia('(min-width: 640px)').matches);
  const [searchTerm, setSearchTerm] = usePagePreference(preferenceOwner,'gis','search','',tagQuery,persistPreferences);
  const [accessWarning, setAccessWarning] = useState<string | null>(null);
  const [selectedBarangayData, setSelectedBarangayData] = useState<BarangayGisMetrics | null>(null);

  // Tile layer URL definitions
  const tileLayers = {
    street: {
      url: apiSettings.tileServerUrl,
      options: {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, DA Hinunangan GIS',
      },
    },
    satellite: {
      url: apiSettings.satelliteTileUrl,
      options: {
        maxZoom: 19,
        attribution: 'Tiles &copy; Esri &mdash; Hinunangan Satellite Imagery',
      },
    },
    terrain: {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
      options: {
        maxZoom: 19,
        attribution: 'Tiles &copy; Esri Topo &mdash; Hinunangan Terrain Topography',
      },
    },
  };

  // Satellite opens by default; place names and boundaries are drawn on top (like a "hybrid" view).
  const buildBaseLayer = (mode: keyof typeof tileLayers): L.Layer => {
    const config = tileLayers[mode];
    const base = L.tileLayer(config.url, config.options);
    if (mode !== 'satellite') return base;
    return L.layerGroup([base, L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, pane: 'basemapLabels', opacity: 0.9 })]);
  };

  // Compute live metrics from single source of truth: Swine Records
  // Unresolved incidents logged in Barangay Biosecurity, outlined on the map.
  const [biosecurityIncidents, setBiosecurityIncidents] = useState<BiosecurityIncident[]>([]);
  useEffect(() => {
    if (isLocationPicker || !currentUser) return;
    let active = true;
    const load = () => biosecurityApi.getIncidents()
      .then(items => { if (active && Array.isArray(items)) setBiosecurityIncidents(items); })
      .catch(() => { /* No access or offline: the map shows zones only. */ });
    void load();
    window.addEventListener('focus', load);
    return () => { active = false; window.removeEventListener('focus', load); };
  }, [isLocationPicker, currentUser?.id]);
  const openIncidentsByBarangay = useMemo(() => {
    const counts = new Map<string, number>();
    for (const incident of biosecurityIncidents) {
      if (!incident || incident.resolved) continue;
      const key = (incident.barangay || '').trim().toLowerCase();
      if (key) counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
  }, [biosecurityIncidents]);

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

  // Density points come only from records with real GPS: one weighted point per pig (or per
  // farmer). Records without GPS cannot be placed honestly and are counted in the legend instead.
  const densityPoints = useMemo(() => {
    const monthAgo = Date.now() - 30 * 86400000;
    const included = heatmapSwine.filter(s => !s.isArchived && (
      heatmapMode === 'ready_to_sell' ? s.readyToSell
        : heatmapMode === 'breeding_boar' ? s.swineType === 'boar'
          : heatmapMode === 'registry_activity' ? Date.parse(s.registeredAt || '') >= monthAgo
            : true));
    const located = included.filter(s => hasValidGisLocation(s));
    let points: HeatPoint[];
    if (heatmapMode === 'farmer_density') {
      const farms = new Map<string, HeatPoint>();
      for (const s of located) {
        const key = `${(s.farmerName || '').trim().toLowerCase()}|${s.barangay}`;
        if (!farms.has(key)) farms.set(key, { lat: s.latitude, lng: s.longitude, weight: 1 });
      }
      points = [...farms.values()];
    } else {
      points = located.map(s => ({ lat: s.latitude, lng: s.longitude, weight: 1 }));
    }
    return { points, total: included.length, withoutGps: included.length - located.length, unit: heatmapMode === 'farmer_density' ? 'farm' : 'head' };
  }, [heatmapSwine, heatmapMode]);
  const [heatPeak, setHeatPeak] = useState(0);
  const densityLayerRef = useRef<DensityHeatLayer | null>(null);

  // Swine with valid GPS coordinates
  const swineWithGps = useMemo(() => {
    return filteredSwineRecords.filter(
      s => hasValidGisLocation(s)
    );
  }, [filteredSwineRecords]);

  // Distinct Farmer Markers from swine pens
  const farmerMarkers = useMemo(() => {
    const map = new Map<string, { farmerName: string; contact: string; barangay: string; lat: number; lng: number; swineCount: number }>();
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
        });
      } else {
        const existing = map.get(key)!;
        existing.swineCount += 1;
      }
    });
    return Array.from(map.values());
  }, [swineWithGps]);

  useEffect(() => {
    const container = mapInstanceRef.current?.getContainer();
    const map = mapInstanceRef.current;
    if (container) container.style.cursor = isManualPinMode || isLocationPicker ? 'crosshair' : '';
    if (map) {
      if (isManualPinMode || isLocationPicker) { map.stop(); map.doubleClickZoom.disable(); }
      else map.doubleClickZoom.enable();
    }
  }, [isManualPinMode, isLocationPicker]);

  useEffect(() => {
    if (!selectedBarangayData) return;
    const updated = heatmapBarangayMetrics.find(m => m.barangayName === selectedBarangayData.barangayName);
    if (updated) setSelectedBarangayData(updated);
  }, [heatmapBarangayMetrics]);

  // 1. Initialize Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current) return;
    if (mapInstanceRef.current) return;

    let centerLat = 10.4015;
    let centerLng = 125.195;
    let initialZoom = 13;

    if (initialCenter && initialCenter[0] && initialCenter[1]) {
      centerLat = initialCenter[0];
      centerLng = initialCenter[1];
      initialZoom = 15;
    } else if (authorizedBarangayName) {
      const bg = HINUNANGAN_BARANGAYS.find(b => b.name.toLowerCase() === authorizedBarangayName.toLowerCase());
      if (bg) {
        centerLat = bg.latitude;
        centerLng = bg.longitude;
        initialZoom = 14;
      }
    }

    const map = L.map(mapContainerRef.current, {
      center: [centerLat, centerLng],
      zoom: initialZoom,
      zoomControl: false,
    });

    // Place-name labels over satellite imagery: above boundary shapes, below pins, never clickable.
    const labelsPane = map.createPane('basemapLabels');
    labelsPane.style.zIndex = '420';
    labelsPane.style.pointerEvents = 'none';
    tileLayerRef.current = buildBaseLayer(mapMode).addTo(map);

    // Create Layer Groups in visual stacking order
    heatmapLayerGroupRef.current = L.layerGroup().addTo(map);
    boundariesLayerGroupRef.current = L.layerGroup().addTo(map);
    labelsLayerGroupRef.current = L.layerGroup().addTo(map);
    swinePinsLayerGroupRef.current = L.layerGroup().addTo(map);
    swineMarkersRef.current.clear();
    farmerPinsLayerGroupRef.current = L.layerGroup().addTo(map);
    droppedPinLayerRef.current = L.layerGroup().addTo(map);

    mapInstanceRef.current = map;
    // Leaflet's keyboard handler focuses its container on mouse-down and restores
    // window scroll only. Our map lives in a scrolling main element, so focus it
    // first without scrolling; otherwise mouse-up can miss the original marker.
    const container = map.getContainer();
    container.style.cursor = (isManualPinModeRef.current || isLocationPickerRef.current) ? 'crosshair' : '';
    const focusWithoutScrolling = (event: MouseEvent) => {
      if (event.button === 0) container.focus({preventScroll: true});
    };
    container.addEventListener('mousedown', focusWithoutScrolling, true);

    map.on('zoomend', () => {
      setCurrentZoom(map.getZoom());
    });
    map.on('dragstart', () => { followLiveRef.current = false; });

    const placeManualPin = (e: { latlng: L.LatLng | {lat: number; lng: number} }) => {
      // Viewing clicks must never invoke the registration callback.
      if (!isManualPinModeRef.current && !isLocationPickerRef.current) return;
      const { lat, lng } = e.latlng;
      const containingBarangay = findBarangayContainingPoint(lat, lng);
      const roundedLat = lat;
      const roundedLng = lng;

      if (isManualPinModeRef.current || isLocationPickerRef.current) {
        setDroppedPin({ lat: roundedLat, lng: roundedLng, barangay: containingBarangay || 'Outside configured barangay boundaries' });
        setAccessWarning(containingBarangay ? null : 'Selected point is outside configured barangay boundaries. Choose a location inside an official barangay.');
      }

      if (onPickLocationRef.current) {
        onPickLocationRef.current(roundedLat, roundedLng, containingBarangay);
      }
    };

    map.on('click', placeManualPin);
    // Capture clicks before polygons, labels, heat circles, and markers can
    // open auto-panning popups or run their viewing camera handlers.
    const capturePinClick = (event: MouseEvent) => {
      if (!isManualPinModeRef.current && !isLocationPickerRef.current) return;
      if ((event.target as Element).closest('.leaflet-control, .leaflet-popup')) return;
      event.preventDefault();
      event.stopPropagation();
      placeManualPin({ latlng: map.mouseEventToLatLng(event) });
    };
    container.addEventListener('click', capturePinClick, true);
    if (isManualPinModeRef.current || isLocationPickerRef.current) map.doubleClickZoom.disable();

    const timer = setTimeout(() => {
      map.invalidateSize({pan: false});
    }, 200);

    return () => {
      clearTimeout(timer);
      container.removeEventListener('mousedown', focusWithoutScrolling, true);
      container.removeEventListener('click', capturePinClick, true);
      map.remove();
      mapInstanceRef.current = null;
      liveDotRef.current = null;
      liveAccuracyRef.current = null;
    };
  }, []);

  const showLivePosition = useCallback((fix: LiveFix | null) => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (!fix) {
      liveDotRef.current?.remove();
      liveAccuracyRef.current?.remove();
      liveDotRef.current = null;
      liveAccuracyRef.current = null;
      followLiveRef.current = false;
      return;
    }
    const at: L.LatLngExpression = [fix.latitude, fix.longitude];
    // interactive:false keeps map clicks (pin placement) working through the marker.
    if (!liveAccuracyRef.current) {
      liveAccuracyRef.current = L.circle(at, { radius: fix.accuracy, color: '#0284c7', weight: 1, fillColor: '#38bdf8', fillOpacity: 0.15, interactive: false }).addTo(map);
    } else {
      liveAccuracyRef.current.setLatLng(at).setRadius(fix.accuracy);
    }
    if (!liveDotRef.current) {
      liveDotRef.current = L.circleMarker(at, { radius: 8, color: '#ffffff', weight: 3, fillColor: '#0284c7', fillOpacity: 1, interactive: false, className: 'live-gps-dot' }).addTo(map);
    } else {
      liveDotRef.current.setLatLng(at);
    }
    liveDotRef.current.bringToFront();
    if (followLiveRef.current) map.panTo(at, { animate: true, duration: 0.5 });
  }, []);

  const centreOnLivePosition = useCallback((lat: number, lng: number) => {
    followLiveRef.current = true;
    const map = mapInstanceRef.current;
    if (!map) return;
    map.setView([lat, lng], Math.max(map.getZoom(), 17), { animate: true });
  }, []);

  const pinAtLivePosition = useCallback((lat: number, lng: number) => {
    const containingBarangay = findBarangayContainingPoint(lat, lng);
    setDroppedPin({ lat, lng, barangay: containingBarangay || 'Outside configured barangay boundaries' });
    setAccessWarning(containingBarangay ? null : 'Your current GPS position is outside configured barangay boundaries. Choose a location inside an official barangay.');
    onPickLocationRef.current?.(lat, lng, containingBarangay);
  }, []);

  // Update Base Tile Layer when mode changes
  useEffect(() => {
    if (!mapInstanceRef.current) return;
    if (tileLayerRef.current) {
      mapInstanceRef.current.removeLayer(tileLayerRef.current);
    }
    tileLayerRef.current = buildBaseLayer(mapMode).addTo(mapInstanceRef.current);
  }, [mapMode, apiSettings.tileServerUrl, apiSettings.satelliteTileUrl]);

  // Handle clicking a barangay polygon
  const handleBarangayClick = useCallback((name: string) => {
    if (isManualPinModeRef.current || isLocationPickerRef.current) return;
    if (authorizedBarangayName && name.toLowerCase() !== authorizedBarangayName.toLowerCase()) {
      setAccessWarning(`Access restricted. You are assigned to: ${authorizedBarangayName}`);
      setTimeout(() => setAccessWarning(null), 4000);
      return;
    }

    const metric = heatmapBarangayMetrics.find(m => m.barangayName.toLowerCase() === name.toLowerCase());
    if (metric) {
      setSelectedBarangayData(metric);
      if (mapInstanceRef.current) {
        mapInstanceRef.current.flyTo([metric.latitude, metric.longitude], 14, { duration: 1 });
      }
    }
  }, [authorizedBarangayName, heatmapBarangayMetrics]);

  // 2. Render Barangay Cadastral Boundaries
  useEffect(() => {
    if (!boundariesLayerGroupRef.current || !labelsLayerGroupRef.current) return;
    boundariesLayerGroupRef.current.clearLayers();
    labelsLayerGroupRef.current.clearLayers();

    // One barangay in scope (focal account, or a barangay picked in Barangay Scope): draw only
    // that barangay's boundary, even when the Barangay Polygons layer is off, so the selection
    // is always visible. "All barangays" follows the layer checkbox.
    const scopedBarangay = (authorizedBarangayName || (selectedBarangayFilter !== 'all' ? selectedBarangayFilter : '')).toLowerCase();
    if (!showBoundaries && !scopedBarangay) return;

    const storedBgys = getStoredBarangayBoundaries();
    let scopedBounds: L.LatLngBounds | null = null;

    HINUNANGAN_BARANGAYS.forEach(b => {
      if (scopedBarangay && b.name.toLowerCase() !== scopedBarangay) {
        return;
      }

      const polygonCoords = storedBgys[b.name] || HINUNANGAN_BARANGAY_BOUNDARIES[b.name];
      if (!polygonCoords || polygonCoords.length < 3) return;

      const metric = allBarangayMetrics.find(m => m.barangayName.toLowerCase() === b.name.toLowerCase());
      const riskLevel = metric?.riskLevel || 'green';
      const openIncidents = openIncidentsByBarangay.get(b.name.toLowerCase()) || 0;
      const heatMetric = heatmapBarangayMetrics.find(m => m.barangayName.toLowerCase() === b.name.toLowerCase());
      const populationColor = showHeatmap && heatmapMode === 'swine_density' && heatMetric?.totalSwine
        ? getPopulationClassColor(heatMetric.populationClass)
        : null;
      const strokeColor = populationColor || (riskLevel === 'red' ? '#dc2626' : riskLevel === 'yellow' ? '#d97706' : '#059669');

      const isSelected = Boolean(
        (selectedBarangay && b.name.toLowerCase() === selectedBarangay.toLowerCase()) ||
        (selectedBarangayFilter !== 'all' && b.name.toLowerCase() === selectedBarangayFilter.toLowerCase())
      );

      const poly = L.polygon(polygonCoords, {
        // An open incident is outlined with a dashed red border; the fill keeps the declared zone.
        color: isSelected ? '#10b981' : openIncidents ? '#dc2626' : strokeColor,
        weight: isSelected ? 3.5 : openIncidents ? 3 : 1.5,
        dashArray: openIncidents && !isSelected ? '6 4' : undefined,
        opacity: isSelected ? 1 : 0.9,
        fillColor: isSelected ? '#10b981' : strokeColor,
        fillOpacity: isSelected ? Math.max(boundaryOpacity + 0.25, 0.42) : boundaryOpacity,
      });
      const zoneText = riskLevel === 'red' ? 'Red zone (infected)' : riskLevel === 'yellow' ? 'Yellow zone (surveillance)' : 'Green zone (free)';
      poly.bindTooltip(
        `${b.name} · ${populationColor ? `${heatMetric?.totalSwine ?? 0} heads` : zoneText}${openIncidents ? ` · ⚠ ${openIncidents} open incident${openIncidents === 1 ? '' : 's'}` : ''}`,
        { sticky: true, direction: 'top' },
      );

      poly.on('click', (event: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(event);
        handleBarangayClick(b.name);
      });
      poly.addTo(boundariesLayerGroupRef.current!);
      if (isSelected) {
        poly.bringToFront();
      }
      if (scopedBarangay) scopedBounds = poly.getBounds();

      // Label (the scoped barangay is always named so the outline is identifiable)
      if (showLabels || scopedBarangay) {
        const labelMarker = L.marker([b.latitude, b.longitude], {
          icon: createBarangayTextLabel(b.name, b.isUrban, riskLevel, isSelected),
          interactive: true,
          zIndexOffset: isSelected ? 1000 : 0,
        });
        labelMarker.on('click', () => handleBarangayClick(b.name));
        labelMarker.addTo(labelsLayerGroupRef.current!);
      }
    });
    if (scopedBounds && lastFittedScopeRef.current !== scopedBarangay) {
      lastFittedScopeRef.current = scopedBarangay;
      mapInstanceRef.current?.fitBounds(scopedBounds, { padding: [24, 24], maxZoom: 16 });
    }
    if (!scopedBarangay) lastFittedScopeRef.current = '';
  }, [showBoundaries, showLabels, boundaryOpacity, authorizedBarangayName, allBarangayMetrics, heatmapBarangayMetrics, handleBarangayClick, selectedBarangay, selectedBarangayFilter, showHeatmap, heatmapMode, openIncidentsByBarangay]);

  // 3. Kernel-density heatmap (canvas), the technique used by Google Maps / Mapbox heatmaps.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (!showHeatmap) {
      densityLayerRef.current?.remove();
      densityLayerRef.current = null;
      setHeatPeak(0);
      return;
    }
    if (!densityLayerRef.current) {
      // ~350 m kernel: about the spread of a purok, so neighbouring farms merge into one hotspot.
      densityLayerRef.current = new DensityHeatLayer({ radiusMeters: 350, opacity: heatmapOpacity, minRadiusPx: 14, maxRadiusPx: 80 });
      densityLayerRef.current.onDraw = peak => setHeatPeak(peak);
      densityLayerRef.current.addTo(map);
    }
    densityLayerRef.current.setPoints(densityPoints.points);
  }, [showHeatmap, densityPoints]);
  useEffect(() => { densityLayerRef.current?.setOpacity(Math.min(1, heatmapOpacity + 0.35)); }, [heatmapOpacity]);
  useEffect(() => () => { densityLayerRef.current?.remove(); densityLayerRef.current = null; }, []);

  // Render Dropped Manual Pin Marker
  useEffect(() => {
    if (!droppedPinLayerRef.current) return;
    if (!droppedPin) {
      droppedPinLayerRef.current.clearLayers();
      droppedPinMarkerRef.current = null;
      return;
    }

    const pinIcon = L.divIcon({
      className: 'custom-manual-pin',
      html: `
        <div style="position: relative; display: flex; flex-direction: column; align-items: center; z-index: 1000;">
          <div style="background-color: #047857; color: white; width: 38px; height: 38px; border-radius: 50%; display: flex; align-items: center; justify-content: center; border: 3px solid white; box-shadow: 0 4px 14px rgba(0,0,0,0.5); font-size: 18px;">
            📍
          </div>
          <div style="background: rgba(4, 120, 87, 0.95); color: white; font-weight: 700; font-size: 10px; padding: 2px 6px; border-radius: 6px; border: 1px solid white; white-space: nowrap; margin-top: 3px; box-shadow: 0 2px 6px rgba(0,0,0,0.3);">
            Dropped Pin (${droppedPin.lat.toFixed(4)}, ${droppedPin.lng.toFixed(4)})
          </div>
        </div>
      `,
      iconSize: [38, 52],
      iconAnchor: [19, 52],
    });

    const marker = droppedPinMarkerRef.current || L.marker([droppedPin.lat, droppedPin.lng], { icon: pinIcon });
    marker.setLatLng([droppedPin.lat, droppedPin.lng]);
    marker.setIcon(pinIcon);
    droppedPinMarkerRef.current = marker;
    marker.bindPopup(`
      <div style="font-family: system-ui, sans-serif; min-width: 180px; color: #18181b;">
        <strong style="color: #047857; font-size: 13px;">📍 Manual GPS Pin Set</strong>
        <div style="font-size: 11px; margin-top: 4px;">
          <div>Barangay: <strong>${droppedPin.barangay}</strong></div>
          <div>Latitude: <strong>${droppedPin.lat}</strong></div>
          <div>Longitude: <strong>${droppedPin.lng}</strong></div>
        </div>
      </div>
    `, {autoPan: false});
    if (!droppedPinLayerRef.current.hasLayer(marker)) marker.addTo(droppedPinLayerRef.current);
  }, [droppedPin]);

  // 4. Render Swine Markers with "View Swine Record" Button
  useEffect(() => {
    if (!swinePinsLayerGroupRef.current) return;
    // Reconcile by record ID so refreshes cannot replace an in-progress click target.
    const visibleIds = new Set(showSwinePins ? swineWithGps.map(s => s.id) : []);
    swineMarkersRef.current.forEach((marker, id) => {
      if (!visibleIds.has(id)) {
        swinePinsLayerGroupRef.current!.removeLayer(marker);
        swineMarkersRef.current.delete(id);
      }
    });
    if (!showSwinePins) return;

    swineWithGps.forEach(swine => {
      const isReady = swine.readyToSell || swine.status === 'ready_to_sell';
      const approximate = isAutoPinnedLocation(swine as any);
      const existingMarker = swineMarkersRef.current.get(swine.id);
      const marker = existingMarker || L.marker([swine.latitude, swine.longitude], {
        icon: createSwineMarkerIcon(isReady, swine.pigIdTag || swine.earTagNo || '', approximate),
        zIndexOffset: 2000,
      });
      if (existingMarker) {
        const previous = marker.getLatLng();
        if (previous.lat !== swine.latitude || previous.lng !== swine.longitude) {
          marker.setLatLng([swine.latitude, swine.longitude]);
        }
        const iconKey = `${isReady}:${approximate}:${swine.pigIdTag || swine.earTagNo || ''}`;
        if ((marker as L.Marker & {registryIconKey?: string}).registryIconKey !== iconKey) {
          marker.setIcon(createSwineMarkerIcon(isReady, swine.pigIdTag || swine.earTagNo || '', approximate));
        }
      }
      (marker as L.Marker & {registryIconKey?: string}).registryIconKey = `${isReady}:${approximate}:${swine.pigIdTag || swine.earTagNo || ''}`;
      swineMarkersRef.current.set(swine.id, marker);

      // Swine Info Popup
      const weightDisplay = swine.actualWeightKg != null ? `${swine.actualWeightKg} kg` : 'Not recorded';
      const statusBadge = isReady
        ? '<span style="background: #fef3c7; color: #92400e; padding: 2px 6px; border-radius: 4px; font-weight: bold; font-size: 10px;">READY FOR SALE</span>'
        : `<span style="background: #d1fae5; color: #065f46; padding: 2px 6px; border-radius: 4px; font-weight: bold; font-size: 10px; text-transform: uppercase;">${escapeHtml(swine.status)}</span>`;

      const dobVal = swine.birthDate || swine.dateOfBirth || swine.date_of_birth || swine.dob;
      const calculatedAge = calculateSwineAge(dobVal);
      const swineIdDisplay = swine.registry_id || swine.pigIdTag || swine.earTagNo || 'N/A';

      const popupHtml = `
        <div style="font-family: system-ui, -apple-system, sans-serif; min-width: 240px; color: #18181b;">
          <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e4e4e7; padding-bottom: 6px; margin-bottom: 8px;">
            <strong style="color: #065f46; font-size: 13px;">🐖 ${escapeHtml(swineIdDisplay)}</strong>
            ${statusBadge}
          </div>
          <div style="font-size: 11px; line-height: 1.6; margin-bottom: 10px;">
            <div><span style="color: #71717a;">Farmer:</span> <strong>${escapeHtml(swine.farmerName)}</strong></div>
            <div><span style="color: #71717a;">Barangay:</span> <strong>${escapeHtml(swine.barangay)}</strong></div>
            ${approximate ? `<div style="background:#fef3c7;color:#92400e;padding:3px 6px;border-radius:6px;margin:3px 0;font-weight:600;">≈ Approximate location: auto-placed inside ${escapeHtml(swine.barangay)}. Record the farm's real GPS to replace it.</div>` : ''}
            <div><span style="color: #71717a;">Swine Type:</span> <strong>${escapeHtml(swine.swineType)}</strong></div>
            <div><span style="color: #71717a;">Registered:</span> <strong>${escapeHtml(swine.registeredAt || 'Not recorded')}</strong></div>
            <div><span style="color: #71717a;">Ready to sell:</span> <strong>${isReady ? 'Yes' : 'No'}</strong></div>
            ${swine.photoUrl && /^https?:\/\//i.test(swine.photoUrl) ? `<img src="${escapeHtml(swine.photoUrl)}" alt="Record photo" style="max-width:100%;max-height:140px;object-fit:contain" />` : ''}
            <div style="background: #ecfdf5; padding: 4px 6px; border-radius: 6px; margin: 4px 0; border: 1px solid #a7f3d0;">
              <span style="color: #065f46; font-weight: bold;">Age:</span>
              <strong style="color: #064e3b; margin-left: 4px;">${escapeHtml(calculatedAge.isValid ? calculatedAge.display : swine.ageDays > 0 ? `${swine.ageDays} days` : 'Not recorded')}</strong>
            </div>
            <div><span style="color: #71717a;">Weight:</span> <strong>${escapeHtml(weightDisplay)}</strong></div>
            <div><span style="color: #71717a;">Status:</span> <strong style="text-transform: uppercase;">${escapeHtml(isReady ? 'Ready for Sale' : swine.status)}</strong></div>
          </div>
          <button id="btn-view-swine-${swine.id}" style="width: 100%; background: #047857; color: white; border: none; border-radius: 8px; padding: 6px 10px; font-size: 11px; font-weight: bold; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 4px;">
            View Swine Record
          </button>
        </div>
      `;

      if (!marker.getPopup()) marker.bindPopup(popupHtml, {maxWidth: 280, autoPan: false});
      else if (marker.getPopup()!.getContent() !== popupHtml) marker.setPopupContent(popupHtml);
      const bindRecordAction = () => {
        const btn = document.getElementById(`btn-view-swine-${swine.id}`);
        if (btn && onViewSwineRecordRef.current) {
          btn.onclick = () => {
            onViewSwineRecordRef.current?.(swine);
          };
        }
      };
      marker.off('popupopen').on('popupopen', bindRecordAction);
      if (marker.isPopupOpen()) bindRecordAction();


      marker.addTo(swinePinsLayerGroupRef.current!);
    });
  }, [showSwinePins, swineWithGps]);

  // 5. Render Farmer Markers
  useEffect(() => {
    if (!farmerPinsLayerGroupRef.current) return;
    farmerPinsLayerGroupRef.current.clearLayers();

    if (!showFarmerPins) return;

    farmerMarkers.forEach(farmer => {
      const marker = L.marker([farmer.lat, farmer.lng], {
        icon: createFarmerMarkerIcon(farmer.farmerName),
        zIndexOffset: 1900,
      });

      const popupHtml = `
        <div style="font-family: system-ui, -apple-system, sans-serif; min-width: 200px; color: #18181b;">
          <div style="border-bottom: 1px solid #e4e4e7; padding-bottom: 4px; margin-bottom: 6px;">
            <strong style="color: #2563eb; font-size: 13px;">👤 Registered Swine Farmer</strong>
          </div>
          <div style="font-size: 11px; line-height: 1.5;">
            <div><span style="color: #71717a;">Name:</span> <strong>${escapeHtml(farmer.farmerName)}</strong></div>
            <div><span style="color: #71717a;">Contact:</span> <strong>${escapeHtml(farmer.contact)}</strong></div>
            <div><span style="color: #71717a;">Barangay:</span> <strong>${escapeHtml(farmer.barangay)}</strong></div>
            <div><span style="color: #71717a;">Total Swine:</span> <strong style="color: #047857;">${farmer.swineCount} heads</strong></div>
          </div>
        </div>
      `;

      marker.bindPopup(popupHtml);
      marker.addTo(farmerPinsLayerGroupRef.current!);
    });
  }, [showFarmerPins, farmerMarkers]);

  // 6. Target Swine Focus when targetSwineId is passed
  useEffect(() => {
    if (!targetSwineId || !mapInstanceRef.current || isManualPinModeRef.current || isLocationPickerRef.current) return;
    const target = swineList.find(s => s.id === targetSwineId || s.pigIdTag === targetSwineId);
    if (!target) return;

    if (authorizedBarangayName && (target.barangay || '').toLowerCase() !== authorizedBarangayName.toLowerCase()) {
      setAccessWarning(`Access restricted. Swine ${target.pigIdTag || target.id} belongs to Barangay ${target.barangay}. You are assigned to Barangay ${authorizedBarangayName}.`);
      return;
    }

    if (target.latitude && target.longitude && target.latitude > 0 && target.longitude > 0) {
      mapInstanceRef.current.flyTo([target.latitude, target.longitude], 16, { duration: 1.2 });
    } else {
      const bg = HINUNANGAN_BARANGAYS.find(b => b.name.toLowerCase() === (target.barangay || '').toLowerCase());
      if (bg) {
        mapInstanceRef.current.flyTo([bg.latitude, bg.longitude], 14, { duration: 1 });
      }
    }
  }, [targetSwineId, swineList, authorizedBarangayName]);

  // 7. Reactive Synchronize and focus when selectedBarangay prop changes (e.g. Admin selects barangay in SwineForm)
  useEffect(() => {
    if (!selectedBarangay || selectedBarangay === 'all' || isManualPinModeRef.current || isLocationPickerRef.current) return;
    setSelectedBarangayFilter(selectedBarangay);

    const metric = allBarangayMetrics.find(
      m => m.barangayName.toLowerCase() === selectedBarangay.toLowerCase()
    );
    if (metric) {
      setSelectedBarangayData(metric);
      if (mapInstanceRef.current) {
        mapInstanceRef.current.flyTo([metric.latitude, metric.longitude], 14, { duration: 1 });
      }
    } else {
      const bg = HINUNANGAN_BARANGAYS.find(
        b => b.name.toLowerCase() === selectedBarangay.toLowerCase()
      );
      if (bg && mapInstanceRef.current) {
        mapInstanceRef.current.flyTo([bg.latitude, bg.longitude], 14, { duration: 1 });
      }
    }
  }, [selectedBarangay, allBarangayMetrics]);

  // 8. Synchronize selected coordinates without moving a location-picker camera.
  useEffect(() => {
    if (isLocationPicker && !initialCenter) setDroppedPin(null);
    if (initialCenter && Number.isFinite(initialCenter[0]) && Number.isFinite(initialCenter[1])) {
      if (isLocationPicker || initialManualPinMode) {
        setDroppedPin({
          lat: initialCenter[0],
          lng: initialCenter[1],
          barangay: findBarangayContainingPoint(initialCenter[0], initialCenter[1]) || 'Outside configured barangay boundaries',
        });
      }
      if (mapInstanceRef.current && !isManualPinModeRef.current && !isLocationPickerRef.current) {
        mapInstanceRef.current.flyTo([initialCenter[0], initialCenter[1]], 15, { duration: 0.8 });
      }
    }
  }, [initialCenter?.[0], initialCenter?.[1], isLocationPicker, initialManualPinMode]);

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

  return (
    <div data-gis-print-container className="relative w-full h-[min(66dvh,720px)] min-h-[320px] overflow-hidden rounded-2xl border border-stone-200 bg-stone-900 shadow-xl select-none md:h-[min(76dvh,900px)] 2xl:h-[min(82dvh,1100px)]">
      {/* Top Warning Banner for Access Control */}
      {accessWarning && (
        <div role="alert" className="absolute inset-x-2 top-2 z-50 mx-auto flex max-w-xl items-start gap-2 rounded-xl border border-rose-300 bg-rose-600/95 px-3 py-2 text-xs font-semibold text-white shadow-2xl backdrop-blur-md sm:text-sm">
          <AlertTriangle className="w-5 h-5 text-amber-200 flex-shrink-0" />
          <span>{<LocalizedFeedback value={accessWarning} />}</span>
          <button type="button" aria-label="Dismiss warning" onClick={() => setAccessWarning(null)} className="ml-auto shrink-0 hover:opacity-80 p-0.5 rounded cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top bar: one flow on every screen size, so the role badge, search and tools never overlap.
          Phones: badge, then search on its own row, then icon-only tools. Desktop: badge left, tools right. */}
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
      <div data-gis-print-controls className="pointer-events-auto flex min-w-0 flex-wrap items-center justify-start gap-1 sm:gap-1.5 sm:justify-end lg:max-w-[78%]">
        {/* Search Bar */}
        <div className="relative min-w-0 basis-full sm:basis-auto">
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
                      if (res.data.latitude && res.data.longitude && mapInstanceRef.current) {
                        mapInstanceRef.current.flyTo([res.data.latitude, res.data.longitude], 16);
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

        {/* Explicit registration location selection; unavailable to read-only roles. */}
        {onPickLocation && currentRole !== 'agent' && currentRole !== 'landing' && <button type="button"
          onClick={() => setIsManualPinMode(!isManualPinMode)}
          aria-pressed={isManualPinMode}
          aria-label={isManualPinMode ? translateInterfaceText("Pin Mode Active") : translateInterfaceText("Select Location for Registration")}
          className={`${TOOL_BUTTON} ${
            isManualPinMode
              ? 'bg-emerald-600 text-white border-emerald-500 ring-2 ring-emerald-400/30'
              : 'bg-stone-900/90 text-stone-200 border-stone-700 hover:bg-stone-800'
          }`}
          title="Enable Manual Pin Mode to click and drop custom GPS coordinates for swine registration"
        >
          <MapPin className={`w-4 h-4 shrink-0 ${isManualPinMode ? 'text-white' : 'text-emerald-400'}`} />
          <span className="hidden 2xl:inline">{isManualPinMode ? translateInterfaceText("Pin Mode Active") : translateInterfaceText("Select Location for Registration")}</span>
          <span className="hidden sm:inline 2xl:hidden">{isManualPinMode ? 'Pinning' : 'Pin location'}</span>
        </button>}

        {/* Heatmap Checkbox & Toggle Button */}
        <label
          className={`${TOOL_BUTTON} select-none ${
            showHeatmap
              ? 'bg-orange-600 text-white border-orange-500 ring-2 ring-orange-400/30'
              : 'bg-stone-900/90 text-stone-200 border-stone-700 hover:bg-stone-800'
          }`}
          title="Toggle Livestock Swine Density Heatmap Layer"
        >
          <input
            type="checkbox"
            aria-label={translateInterfaceText("Heatmap")}
            checked={showHeatmap}
            onChange={e => setShowHeatmap(e.target.checked)}
            className="sr-only sm:not-sr-only w-3.5 h-3.5 rounded accent-orange-500 cursor-pointer"
          />
          <Flame className={`w-3.5 h-3.5 ${showHeatmap ? 'text-white' : 'text-orange-400'}`} />
          <span className="hidden 2xl:inline"><InterfaceText source="Heatmap" /></span>
        </label>

        {/* Filters Toggle Button */}
        <button
          type="button"
          aria-expanded={isFilterPanelOpen}
          aria-label="Filters"
          onClick={() => setIsFilterPanelOpen(!isFilterPanelOpen)}
          className={`${TOOL_BUTTON} ${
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
            aria-pressed={mapMode === 'street'}
            onClick={() => setMapMode('street')}
            className={`h-8 px-1.5 sm:px-2.5 rounded-lg text-[11px] sm:text-xs font-medium transition cursor-pointer ${
              mapMode === 'street' ? 'bg-emerald-600 text-white' : 'text-stone-300 hover:text-white'
            }`}
          >
            <span className="sm:hidden">Map</span><span className="hidden sm:inline">Street</span>
          </button>
          <button
            type="button"
            aria-pressed={mapMode === 'satellite'}
            onClick={() => setMapMode('satellite')}
            className={`h-8 px-1.5 sm:px-2.5 rounded-lg text-[11px] sm:text-xs font-medium transition cursor-pointer ${
              mapMode === 'satellite' ? 'bg-emerald-600 text-white' : 'text-stone-300 hover:text-white'
            }`}
          ><span className="sm:hidden">Sat</span><span className="hidden sm:inline"><InterfaceText source="Satellite" /></span></button>
          <button
            type="button"
            aria-pressed={mapMode === 'terrain'}
            onClick={() => setMapMode('terrain')}
            className={`h-8 px-1.5 sm:px-2.5 rounded-lg text-[11px] sm:text-xs font-medium transition cursor-pointer ${
              mapMode === 'terrain' ? 'bg-emerald-600 text-white' : 'text-stone-300 hover:text-white'
            }`}
          >
            <span className="sm:hidden">Topo</span><span className="hidden sm:inline">Terrain</span>
          </button>
        </div>

        {!isLocationPicker && (
          <GisPrintButton
            records={filteredSwineRecords}
            scopeLabel={isFocal && authorizedBarangayName ? `Barangay ${authorizedBarangayName}` : 'All Hinunangan barangays'}
          />
        )}

        {/* Switch to Google Map Button */}
        {onSwitchToGoogle && (
          <button
            type="button"
            onClick={onSwitchToGoogle}
            aria-label="Switch to Google Maps"
            className={`${TOOL_BUTTON} bg-stone-900/90 hover:bg-stone-800 text-stone-300 border-stone-700`}
            title="Switch to Google Maps Platform"
          >
            <MapPin className="w-4 h-4 shrink-0 text-red-400" />
            <span className="hidden 2xl:inline">Google Maps</span>
          </button>
        )}

        {!isLegendOpen && (
          <button
            type="button"
            onClick={() => setIsLegendOpen(true)}
            aria-label="Show map legend"
            title="Show map legend"
            className={`${TOOL_BUTTON} bg-stone-900/90 hover:bg-stone-800 text-stone-300 border-stone-700`}
          >
            <Eye className="w-4 h-4 shrink-0" />
            <span className="hidden 2xl:inline">Legend</span>
          </button>
        )}
      </div>
      </div>

      {/* Filter & Layer Drawer Panel */}
      {isFilterPanelOpen && (
        <div role="region" aria-label="GIS layer and record filters" onKeyDown={event => { if (event.key === 'Escape') setIsFilterPanelOpen(false); }} className="absolute inset-2 z-50 overflow-y-auto overscroll-contain bg-stone-900/97 border border-stone-700 rounded-2xl p-4 shadow-2xl backdrop-blur-md text-white text-xs space-y-3.5 sm:inset-auto sm:top-14 sm:right-3 sm:w-80 sm:max-h-[calc(100%-4.5rem)] lg:top-14">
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
              <option value="all">{translateInterfaceText("All Swine Types")}</option>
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
                    <option value="swine_density">Total Swine Density ({heatmapSwine.length})</option>
                    <option value="farmer_density">Farmer Density</option>
                    <option value="ready_to_sell">{translateInterfaceText("Ready-to-Sell Swine")}</option>
                    <option value="breeding_boar">Breeding Boar Density</option>
                    <option value="registry_activity">Registrations (last 30 days)</option>
                  </select>
                </div>

                <HeatmapClassificationFilters
                  selectedClasses={heatmapClasses}
                  onChange={setHeatmapClasses}
                  readyOnly={heatmapReadyOnly}
                  onReadyOnlyChange={setHeatmapReadyOnly}
                  count={heatmapSwine.length}
                />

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

      {/* Manual Pin Mode Active Banner */}
      {isManualPinMode && (
        <div role="status" className="pointer-events-none absolute bottom-10 left-1/2 transform -translate-x-1/2 z-30 w-max max-w-[calc(100%-1rem)] sm:max-w-[calc(100%-7rem)] lg:bottom-auto lg:top-16 bg-emerald-950/95 border border-emerald-500 text-white px-4 py-2 rounded-2xl shadow-2xl backdrop-blur-md text-xs flex items-center gap-2">
          <MapPin className="w-4 h-4 text-emerald-300" />
          <span><strong>Manual Pin Mode Active:</strong> Click anywhere on the map to drop a custom GPS coordinate pin for swine registration.</span>
          <button type="button" aria-label="Exit manual pin mode" onClick={() => setIsManualPinMode(false)} className="pointer-events-auto ml-2 text-emerald-300 hover:text-white font-bold cursor-pointer">×</button>
        </div>
      )}

      <MapNavigationControls
        onZoomIn={() => mapInstanceRef.current?.zoomIn(1, {animate: false})}
        onZoomOut={() => mapInstanceRef.current?.zoomOut(1, {animate: false})}
        onReset={() => mapInstanceRef.current?.setView([10.4015, 125.195], 13, {animate: false})}
        onLocate={centreOnLivePosition}
        onPosition={showLivePosition}
        onUsePosition={isManualPinMode || isLocationPicker ? pinAtLivePosition : undefined}
        autoStart
      />
      {/* Map Container */}
      <div ref={mapContainerRef} className="w-full h-full z-10" />

      {/* Selected Barangay Live Livestock Stats Card (Admin & Focal Inspector) */}
      {selectedBarangayData && (
        <div className="absolute inset-x-2 bottom-2 z-[45] max-h-[60%] md:inset-x-auto md:left-14 md:top-36 md:bottom-auto md:z-30 md:w-84 md:max-h-[calc(100%-10rem)] bg-stone-900/95 border border-stone-700 rounded-2xl p-4 shadow-2xl backdrop-blur-md text-white text-xs overflow-y-auto">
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
                <span className="text-[10px] text-stone-400 block mb-1 font-semibold">ASF BIOSAFETY ZONES (from Barangay Biosecurity):</span>
                <div className="grid grid-cols-2 gap-1 text-[10px]">
                  <span className="flex items-center gap-1 text-red-400">🔴 Red (Infected) · {allBarangayMetrics.filter(m => m.riskLevel === 'red').length}</span>
                  <span className="flex items-center gap-1 text-yellow-400">🟡 Yellow (Surv.) · {allBarangayMetrics.filter(m => m.riskLevel === 'yellow').length}</span>
                  <span className="flex items-center gap-1 text-emerald-400">🟢 Green (Free) · {allBarangayMetrics.filter(m => m.riskLevel === 'green').length}</span>
                  <span className="flex items-center gap-1 text-red-300">┅ Open incidents · {[...openIncidentsByBarangay.values()].reduce((sum, count) => sum + count, 0)}</span>
                </div>
                {showHeatmap && heatmapMode === 'swine_density' && (
                  <p className="mt-1 text-[10px] text-sky-300">Barangay fill shows swine density (light → dark blue), not ASF zones.</p>
                )}
              </div>

              {showHeatmap && (
                <div className="pt-2 border-t border-stone-800 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-stone-400 font-semibold uppercase tracking-wider">
                      {({ swine_density: 'Swine density', farmer_density: 'Farm density', ready_to_sell: 'Ready-to-sell density', breeding_boar: 'Breeding boar density', registry_activity: 'New registrations (30 days)' } as Record<string, string>)[heatmapMode] || 'Density'}
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-md" style={{ background: HEAT_GRADIENT_CSS }} aria-hidden="true" />
                  <div className="flex items-center justify-between text-[10px] text-stone-300">
                    <span>Low</span>
                    <span>{heatPeak > 0 ? `Hottest ≈ ${heatPeak} ${densityPoints.unit}${heatPeak === 1 ? '' : 's'} within ~350 m` : 'No mapped points in view'}</span>
                    <span>High</span>
                  </div>
                  <p className="text-[10px] text-stone-400">
                    {densityPoints.points.length} {densityPoints.unit}{densityPoints.points.length === 1 ? '' : 's'} mapped from GPS
                    {densityPoints.withoutGps > 0 ? ` · ${densityPoints.withoutGps} without GPS not shown` : ''}. Colours rescale to what is on screen.
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};

// Error Boundary for Google Maps with seamless fallback to Leaflet Survey Map
interface GoogleMapErrorBoundaryProps {
  children: React.ReactNode;
  onFallback: () => void;
}

interface GoogleMapErrorBoundaryState {
  hasError: boolean;
}

class GoogleMapErrorBoundary extends React.Component<GoogleMapErrorBoundaryProps, GoogleMapErrorBoundaryState> {
  public override state: GoogleMapErrorBoundaryState = {
    hasError: false,
  };

  static getDerivedStateFromError(): GoogleMapErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: any) {
    console.warn('Google Maps error boundary caught error, switching to Leaflet:', error);
    this.props.onFallback();
  }

  override render() {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

export { googleMapsUnavailable };

export const GisMap: React.FC<GisMapProps> = props => {
  const [engine, setEngine] = useState<'google' | 'leaflet'>('leaflet');
  const [googleNotice, setGoogleNotice] = useState('');
  useEffect(() => {
    const failed = () => {
      markGoogleMapsUnavailable();
      setEngine('leaflet');
      setGoogleNotice('Google Maps is unavailable right now (usage limit reached). Showing the offline map instead.');
      setTimeout(removeGoogleQuotaBanner, 0);
      setTimeout(removeGoogleQuotaBanner, 1500);
    };
    const previous = (window as any).gm_authFailure;
    (window as any).gm_authFailure = () => { failed(); try { previous?.(); } catch { /* optional */ } };
    window.addEventListener('gmp-quota-exceeded', failed);
    // The banner itself is removed app-wide by installGoogleQuotaBannerGuard (main.tsx).
    return () => { window.removeEventListener('gmp-quota-exceeded', failed); (window as any).gm_authFailure = previous; };
  }, []);
  const switchToGoogle = () => {
    if (googleMapsUnavailable()) {
      setGoogleNotice('Google Maps is unavailable right now (usage limit reached). The offline map has the same data.');
      return;
    }
    setGoogleNotice('');
    setEngine('google');
  };
  const authorized = filterSwineByAuthorization(props.swineList, props.currentRole || props.currentUser?.role, props.currentUser?.assignedBarangay);
  const missing = authorized.filter(s => !s.isArchived && !hasValidGisLocation(s)).length;
  const approximate = authorized.filter(s => !s.isArchived && hasValidGisLocation(s) && isAutoPinnedLocation(s as any)).length;
  const role = props.currentRole || props.currentUser?.role;
  const canAutoPin = !props.isLocationPicker && (role === 'admin' || role === 'super_admin');
  return <div className="relative h-full min-h-[500px] w-full">
    {!props.isLocationPicker && <div role="status" className="pointer-events-none absolute bottom-2 left-2 right-2 z-40 truncate rounded-lg bg-stone-950/90 px-2 py-1 text-[11px] text-white sm:right-auto sm:max-w-[70%] sm:text-xs">
      {props.syncStatus || 'RECORD SNAPSHOT'} · {missing} records without valid GPS{approximate ? ` · ${approximate} approximate pins (≈)` : ''}
    </div>}
    {canAutoPin && <AutoPinControl missing={missing} />}
    {engine === 'google' ? (
      <GoogleMapErrorBoundary onFallback={() => setEngine('leaflet')}>
        <Suspense fallback={<div role="status" className="flex h-full min-h-[500px] items-center justify-center text-sm text-stone-500">Loading Google Maps…</div>}>
          <GoogleGisMap {...props} onSwitchToLeaflet={() => setEngine('leaflet')} />
        </Suspense>
      </GoogleMapErrorBoundary>
    ) : <LeafletGisMap {...props} onSwitchToGoogle={switchToGoogle} />}
    {googleNotice && <div role="status" className="absolute inset-x-2 bottom-10 z-50 mx-auto flex max-w-md items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 shadow-lg">
      <span className="flex-1">{googleNotice}</span>
      <button type="button" aria-label="Dismiss" onClick={() => setGoogleNotice('')} className="font-bold">×</button>
    </div>}
  </div>;
};
