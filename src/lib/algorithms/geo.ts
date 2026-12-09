/**
 * 地理计算工具（WGS84 / EPSG:4326）
 * 注意：GeoJSON 坐标顺序为 [longitude, latitude]，本文件所有对象参数统一使用
 * { lat, lng } 具名对象，避免经纬度顺序错误。
 */

export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_M = 6371008.8;
const METERS_PER_DEG_LAT = 110574;

export function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function toDegrees(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/** 两点间大圆距离（米） */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);

  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function metersPerDegLng(atLat: number): number {
  return 111320 * Math.cos(toRadians(atLat));
}

/** 米 → 纬度差 */
export function metersToLat(meters: number): number {
  return meters / METERS_PER_DEG_LAT;
}

/** 米 → 经度差（随纬度收缩） */
export function metersToLng(meters: number, atLat: number): number {
  const perDeg = metersPerDegLng(atLat);
  return perDeg === 0 ? 0 : meters / perDeg;
}

/** 确定性 32 位字符串散列，用于隐私抖动，保证同一报告每次显示在同一模糊位置 */
export function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export interface PrivacyResult {
  lat: number;
  lng: number;
  offsetMeters: number;
  gridMeters: number;
}

/**
 * 位置隐私模糊：把坐标吸附到网格中心并叠加确定性偏移。
 * 公开地图用它显示位置，真实坐标只在管理端可见。
 */
export function privacyBlur(point: LatLng, seed: string, gridMeters: number): PrivacyResult {
  const grid = Math.max(20, gridMeters);
  const mPerLng = metersPerDegLng(point.lat);
  const x = point.lng * mPerLng;
  const y = point.lat * METERS_PER_DEG_LAT;

  const cellX = Math.round(x / grid);
  const cellY = Math.round(y / grid);

  const h1 = hashString(`${seed}:x`);
  const h2 = hashString(`${seed}:y`);
  // 在单元格内 ±38% 的确定性抖动，避免所有点位整齐排成网格
  const jitterX = ((h1 % 1000) / 1000 - 0.5) * 0.76 * grid;
  const jitterY = ((h2 % 1000) / 1000 - 0.5) * 0.76 * grid;

  const blurredX = cellX * grid + jitterX;
  const blurredY = cellY * grid + jitterY;

  const lat = blurredY / METERS_PER_DEG_LAT;
  const lng = mPerLng === 0 ? point.lng : blurredX / mPerLng;

  return {
    lat,
    lng,
    offsetMeters: Math.round(haversineMeters(point, { lat, lng })),
    gridMeters: grid,
  };
}

export interface BBox {
  minLat: number;
  minLng: number;
  maxLat: number;
  maxLng: number;
}

export function pointInBBox(point: LatLng, bbox: BBox): boolean {
  return (
    point.lat >= bbox.minLat &&
    point.lat <= bbox.maxLat &&
    point.lng >= bbox.minLng &&
    point.lng <= bbox.maxLng
  );
}

export function isValidLatitude(value: number): boolean {
  return Number.isFinite(value) && value >= -90 && value <= 90;
}

export function isValidLongitude(value: number): boolean {
  return Number.isFinite(value) && value >= -180 && value <= 180;
}

/** 经纬度是否互换（常见录入错误）：纬度 > 90 且经度 <= 90 视为疑似颠倒 */
export function looksSwapped(lat: number, lng: number): boolean {
  return Math.abs(lat) > 90 && Math.abs(lng) <= 90;
}

export function formatCoordinate(point: LatLng, digits = 5): string {
  return `${point.lat.toFixed(digits)}, ${point.lng.toFixed(digits)}`;
}

/** 把米换算成人类可读距离 */
export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters)) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}
