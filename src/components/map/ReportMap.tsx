'use client';

import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import type * as LeafletNS from 'leaflet';
import { CATEGORIES, MAP_DEFAULT_CENTER, MAP_DEFAULT_ZOOM, STATUSES } from '@/lib/constants';
import { tileSource } from '@/lib/map-tiles';
import type { Category, ReportStatus } from '@/lib/types';
import { cn, formatRelative, imageUrl, truncate } from '@/lib/utils';

type LeafletModule = typeof LeafletNS;
type LeafletMap = LeafletNS.Map;
type LeafletMarker = LeafletNS.Marker;
type LeafletLayerGroup = LeafletNS.LayerGroup;

let leafletPromise: Promise<LeafletModule> | null = null;
function loadLeaflet(): Promise<LeafletModule> {
  if (!leafletPromise) {
    leafletPromise = import('leaflet').then((mod) => {
      const withDefault = mod as unknown as { default?: LeafletModule };
      return withDefault.default ?? (mod as unknown as LeafletModule);
    });
  }
  return leafletPromise;
}

export interface MapPointData {
  id: string;
  public_id: string;
  category: Category;
  status: ReportStatus;
  latitude: number;
  longitude: number;
  created_at: string;
  thumbnail: string | null;
  cpi?: number | null;
  description?: string;
}

export interface DensityPoint {
  lat: number;
  lng: number;
  weight: number;
  avg_cpi?: number;
  dominant?: Category;
}

export interface BBoxValue {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}

interface ReportMapProps {
  points?: MapPointData[];
  density?: DensityPoint[] | null;
  densityMax?: number;
  className?: string;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  onBoundsChange?: (bbox: BBoxValue, zoom: number) => void;
  picker?: { lat: number; lng: number } | null;
  onPick?: (point: { lat: number; lng: number }) => void;
  privacyCircle?: { lat: number; lng: number; radiusM: number } | null;
  center?: { lat: number; lng: number };
  zoom?: number;
  interactive?: boolean;
  wheelZoom?: boolean;
  showControls?: boolean;
  fitToPoints?: boolean;
  cluster?: boolean;
  ariaLabel?: string;
}

const CATEGORY_SVG: Record<Category, string> = {
  road_damage:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4 3.5 19h17L12 4Z"/><path d="M9 14h6"/></svg>',
  overflowing_bins:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9.5 7V4.5h5V7"/><path d="M6.5 7 7.6 20h8.8L17.5 7"/></svg>',
  other:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.6 2.3c-.7.4-1.2 1-1.2 1.8v.4"/><path d="M12 17.4h.01"/></svg>',
  uncertain:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5v-3a2 2 0 0 1 2-2h3"/><path d="M20.5 8.5v-3a2 2 0 0 0-2-2h-3"/><path d="M3.5 15.5v3a2 2 0 0 0 2 2h3"/><path d="M20.5 15.5v3a2 2 0 0 1-2 2h-3"/><circle cx="12" cy="12" r="2.4"/></svg>',
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pinHtml(point: MapPointData, selected: boolean): string {
  const category = CATEGORIES[point.category];
  const style = STATUSES[point.status].mapStyle;
  const classes = [
    'cs-pin-inner',
    style === 'ring' ? 'is-ring' : '',
    style === 'faded' ? 'is-faded' : '',
    selected ? 'is-selected' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return `<div class="${classes}" style="--pin-color:${category.color}">${CATEGORY_SVG[point.category]}</div>`;
}

function popupHtml(point: MapPointData): string {
  const category = CATEGORIES[point.category];
  const status = STATUSES[point.status];
  const thumb = point.thumbnail ? imageUrl(point.thumbnail) : null;
  const media = thumb
    ? `<img src="${thumb}" alt="" loading="lazy" />`
    : `<div style="height:88px;display:grid;place-items:center;background:${category.tint};color:${category.color};font-size:11px;font-family:var(--font-mono);letter-spacing:.08em">NO PHOTO</div>`;
  const cpi =
    typeof point.cpi === 'number'
      ? `<span style="margin-left:auto;font-family:var(--font-mono);font-size:10px;color:#63737b">CPI ${point.cpi.toFixed(2)}</span>`
      : '';
  return `<div class="cs-popup">
    ${media}
    <div class="cs-popup-body">
      <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px">
        <span style="background:${category.tint};color:${category.color};font-size:10.5px;padding:2px 7px;border-radius:999px;font-weight:600">${category.label}</span>
        <span style="background:${status.tint};color:${status.color};font-size:10.5px;padding:2px 7px;border-radius:999px;font-weight:600">${status.label}</span>
        ${cpi}
      </div>
      <div style="font-size:12px;font-weight:600;letter-spacing:.01em;color:#101a1f">${escapeHtml(point.public_id)}</div>
      <div style="font-size:11.5px;color:#4b5a61;margin-top:3px;line-height:1.4">${escapeHtml(
        truncate(point.description ?? '', 44),
      )}</div>
      <div style="display:flex;align-items:center;justify-content:space-between;margin-top:8px">
        <span style="font-size:10.5px;color:#8a979d">${formatRelative(point.created_at)}</span>
        <a href="/reports/${encodeURIComponent(point.public_id)}" style="font-size:11px;font-weight:600;color:#0e6f58;text-decoration:none">查看详情 →</a>
      </div>
    </div>
  </div>`;
}

function heatColor(ratio: number): string {
  const stops = [
    { at: 0, rgb: [14, 111, 88] },
    { at: 0.55, rgb: [194, 113, 29] },
    { at: 1, rgb: [159, 18, 57] },
  ];
  const clamped = Math.min(1, Math.max(0, ratio));
  for (let i = 1; i < stops.length; i += 1) {
    if (clamped <= stops[i].at) {
      const prev = stops[i - 1];
      const next = stops[i];
      const t = (clamped - prev.at) / (next.at - prev.at || 1);
      const rgb = prev.rgb.map((c, index) => Math.round(c + (next.rgb[index] - c) * t));
      return `rgb(${rgb.join(',')})`;
    }
  }
  return 'rgb(159,18,57)';
}

export default function ReportMap({
  points = [],
  density = null,
  densityMax,
  className,
  selectedId = null,
  onSelect,
  onBoundsChange,
  picker = null,
  onPick,
  privacyCircle = null,
  center = MAP_DEFAULT_CENTER,
  zoom = MAP_DEFAULT_ZOOM,
  interactive = true,
  wheelZoom = true,
  showControls = true,
  fitToPoints = false,
  cluster = true,
  ariaLabel = '社区问题地图',
}: ReportMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const leafletRef = useRef<LeafletModule | null>(null);
  const markerLayerRef = useRef<LeafletLayerGroup | null>(null);
  const densityLayerRef = useRef<LeafletLayerGroup | null>(null);
  const pickerMarkerRef = useRef<LeafletMarker | null>(null);
  const circleRef = useRef<LeafletNS.Circle | null>(null);
  const markersByIdRef = useRef<Map<string, LeafletMarker>>(new Map());
  const pointsRef = useRef<MapPointData[]>(points);
  const selectedRef = useRef<string | null>(selectedId);
  const callbacksRef = useRef({ onSelect, onBoundsChange, onPick });
  const hasFitRef = useRef(false);
  const [ready, setReady] = useState(false);
  const [tilesBlocked, setTilesBlocked] = useState(false);

  pointsRef.current = points;
  selectedRef.current = selectedId;
  callbacksRef.current = { onSelect, onBoundsChange, onPick };

  /* ---------------- 初始化地图 ---------------- */
  useEffect(() => {
    let cancelled = false;
    loadLeaflet().then((L) => {
      if (cancelled || !containerRef.current || mapRef.current) return;
      leafletRef.current = L;

      const map = L.map(containerRef.current, {
        center: [center.lat, center.lng],
        zoom,
        zoomControl: false,
        attributionControl: true,
        dragging: interactive,
        scrollWheelZoom: wheelZoom,
        doubleClickZoom: interactive,
        boxZoom: interactive,
        keyboard: interactive,
        zoomSnap: 0.5,
        minZoom: 11,
        maxZoom: 19,
      });

      const source = tileSource();
      const tiles = L.tileLayer(source.url, {
        subdomains: source.subdomains ?? 'abc',
        maxZoom: source.maxZoom,
        detectRetina: source.provider === 'osm',
        attribution: source.attribution,
      });
      tiles.on('tileerror', () => setTilesBlocked(true));
      tiles.addTo(map);

      if (showControls && interactive) {
        L.control.zoom({ position: 'bottomright' }).addTo(map);
        L.control.scale({ position: 'bottomleft', imperial: false, maxWidth: 90 }).addTo(map);
      }

      markerLayerRef.current = L.layerGroup().addTo(map);
      densityLayerRef.current = L.layerGroup().addTo(map);

      const emitBounds = () => {
        const bounds = map.getBounds();
        const handler = callbacksRef.current.onBoundsChange;
        if (!handler) return;
        handler(
          {
            minLat: bounds.getSouth(),
            maxLat: bounds.getNorth(),
            minLng: bounds.getWest(),
            maxLng: bounds.getEast(),
          },
          map.getZoom(),
        );
      };

      map.on('moveend', emitBounds);
      map.on('zoomend', emitBounds);
      map.on('click', (event: LeafletNS.LeafletMouseEvent) => {
        const handler = callbacksRef.current.onPick;
        if (handler) handler({ lat: event.latlng.lat, lng: event.latlng.lng });
      });

      mapRef.current = map;
      setTimeout(() => map.invalidateSize(), 60);
      setReady(true);
    });

    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------------- 点位绘制 / 聚合 ---------------- */
  useEffect(() => {
    if (!ready) return;
    const L = leafletRef.current;
    const map = mapRef.current;
    const layer = markerLayerRef.current;
    if (!L || !map || !layer) return;

    layer.clearLayers();
    markersByIdRef.current.clear();

    const currentZoom = map.getZoom();
    const gridSize = currentZoom >= 16.5 ? 0 : 64;

    const groups = new Map<string, MapPointData[]>();
    const singles: MapPointData[] = [];

    if (!cluster || gridSize === 0) {
      singles.push(...pointsRef.current);
    } else {
      for (const point of pointsRef.current) {
        const projected = map.project([point.latitude, point.longitude], currentZoom);
        const key = `${Math.floor(projected.x / gridSize)}:${Math.floor(projected.y / gridSize)}`;
        const bucket = groups.get(key);
        if (bucket) bucket.push(point);
        else groups.set(key, [point]);
      }
      for (const bucket of groups.values()) {
        if (bucket.length === 1) singles.push(bucket[0]);
        else {
          const lat = bucket.reduce((acc, item) => acc + item.latitude, 0) / bucket.length;
          const lng = bucket.reduce((acc, item) => acc + item.longitude, 0) / bucket.length;
          const size = bucket.length > 9 ? 'lg' : 'sm';
          const icon = L.divIcon({
            className: 'cs-cluster',
            html: `<div class="cs-cluster-inner" data-size="${size}">${bucket.length}</div>`,
            iconSize: [42, 42],
            iconAnchor: [21, 21],
          });
          L.marker([lat, lng], { icon, keyboard: false })
            .on('click', () => {
              map.setView([lat, lng], Math.min(map.getZoom() + 2, 18), { animate: true });
            })
            .addTo(layer);
        }
      }
    }

    for (const point of singles) {
      const selected = selectedRef.current === point.id;
      const icon = L.divIcon({
        className: 'cs-pin',
        html: pinHtml(point, selected),
        iconSize: [26, 26],
        iconAnchor: [13, 26],
        popupAnchor: [0, -24],
      });
      const marker = L.marker([point.latitude, point.longitude], {
        icon,
        keyboard: false,
        riseOnHover: true,
        zIndexOffset: selected ? 600 : 0,
      });
      marker.bindPopup(popupHtml(point), {
        closeButton: true,
        maxWidth: 240,
        minWidth: 232,
        autoPanPadding: [24, 24],
      });
      marker.on('click', () => {
        callbacksRef.current.onSelect?.(point.id);
      });
      marker.addTo(layer);
      markersByIdRef.current.set(point.id, marker);
    }

    if (fitToPoints && !hasFitRef.current && singles.length + groups.size > 1) {
      const bounds = L.latLngBounds(
        pointsRef.current.map((point) => [point.latitude, point.longitude] as [number, number]),
      );
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 });
        hasFitRef.current = true;
      }
    }
  }, [ready, points, cluster, fitToPoints]);

  /* ---------------- 密度图层 ---------------- */
  useEffect(() => {
    if (!ready) return;
    const L = leafletRef.current;
    const layer = densityLayerRef.current;
    if (!L || !layer) return;
    layer.clearLayers();
    if (!density || density.length === 0) return;

    const max = densityMax ?? density.reduce((acc, point) => Math.max(acc, point.weight), 1);

    for (const cell of density) {
      const ratio = Math.min(1, cell.weight / max);
      const color = heatColor(ratio);
      L.circle([cell.lat, cell.lng], {
        radius: 78 + ratio * 62,
        stroke: false,
        fillColor: color,
        fillOpacity: 0.22 + ratio * 0.24,
        interactive: false,
      }).addTo(layer);
      L.circle([cell.lat, cell.lng], {
        radius: 34 + ratio * 26,
        stroke: false,
        fillColor: color,
        fillOpacity: 0.3 + ratio * 0.3,
        interactive: false,
      }).addTo(layer);
    }
  }, [ready, density, densityMax]);

  /* ---------------- 选中项：定位并打开弹窗 ---------------- */
  useEffect(() => {
    if (!ready || !selectedId) return;
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map) return;
    const marker = markersByIdRef.current.get(selectedId);
    if (!marker) return;
    map.flyTo(marker.getLatLng(), Math.max(map.getZoom(), 16.5), { duration: 0.6 });
    setTimeout(() => marker.openPopup(), 420);
  }, [ready, selectedId, points]);

  /* ---------------- 选点模式 ---------------- */
  useEffect(() => {
    if (!ready) return;
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map) return;

    if (containerRef.current) {
      containerRef.current.style.cursor = onPick ? 'crosshair' : '';
    }

    if (!picker) {
      pickerMarkerRef.current?.remove();
      pickerMarkerRef.current = null;
      return;
    }

    const icon = L.divIcon({
      className: 'cs-pin',
      html: '<div class="cs-pin-inner is-selected" style="--pin-color:#0e6f58"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="3.4"/><path d="M12 2.5v3.2M12 18.3v3.2M2.5 12h3.2M18.3 12h3.2"/></svg></div>',
      iconSize: [26, 26],
      iconAnchor: [13, 26],
    });

    if (!pickerMarkerRef.current) {
      const marker = L.marker([picker.lat, picker.lng], { icon, draggable: true, keyboard: false }).addTo(map);
      marker.on('dragend', () => {
        const position = marker.getLatLng();
        callbacksRef.current.onPick?.({ lat: position.lat, lng: position.lng });
      });
      pickerMarkerRef.current = marker;
    } else {
      pickerMarkerRef.current.setLatLng([picker.lat, picker.lng]);
    }
  }, [ready, picker, onPick]);

  /* ---------------- 隐私半径 ---------------- */
  useEffect(() => {
    if (!ready) return;
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map) return;

    if (circleRef.current) {
      circleRef.current.remove();
      circleRef.current = null;
    }
    if (!privacyCircle) return;

    circleRef.current = L.circle([privacyCircle.lat, privacyCircle.lng], {
      radius: privacyCircle.radiusM,
      color: '#0e6f58',
      weight: 1.5,
      dashArray: '4 4',
      fillColor: '#0e6f58',
      fillOpacity: 0.1,
      interactive: false,
    }).addTo(map);
    map.setView([privacyCircle.lat, privacyCircle.lng], 16);
  }, [ready, privacyCircle]);

  return (
    <div className={cn('relative h-full w-full overflow-hidden', className)}>
      <div ref={containerRef} className="h-full w-full" role="application" aria-label={ariaLabel} />
      {!ready ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center bg-paper-deep/80">
          <span className="mono text-[11px] uppercase tracking-[0.16em] text-muted">loading map…</span>
        </div>
      ) : null}
      {ready && tilesBlocked ? (
        <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full border border-line bg-surface/95 px-3 py-1.5 shadow-card">
          <span className="text-[10.5px] text-muted">
            底图瓦片加载受限 · 点位与筛选仍可正常使用
          </span>
        </div>
      ) : null}
    </div>
  );
}
