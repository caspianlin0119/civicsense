/**
 * 底图瓦片源配置
 * --------------
 * 通过 MAP_TILE_PROVIDER 切换，默认 osm-de。
 *
 * 选择依据（2026-12 在无锡实测）：
 *   - OpenStreetMap 官方瓦片（tile.openstreetmap.org）在大陆网络下超时；
 *   - Esri World Street/Topo 在无锡 z≥15 返回 "Map data not yet available" 占位瓦片；
 *   - 高德 / 腾讯瓦片是 GCJ-02 坐标系，与项目统一使用的 WGS84 数据存在数百米偏移，
 *     除非对整套数据做坐标转换，否则不能混用；
 *   - FOSSGIS 提供的 tile.openstreetmap.de 是 OSM 数据、WGS84 对齐，本地实测可用
 *     （单瓦片 1.5s 左右，浏览器会缓存）。
 *
 * ⚠️ 正式公开部署前，必须按所选服务商的使用政策确认授权、缓存与流量限制。
 *    本项目默认配置仅用于本地 / 内网演示与试点评审；生产环境建议自建或购买瓦片服务。
 */

export type TileProvider = 'osm-de' | 'osm' | 'osmfr' | 'esri' | 'esri-imagery' | 'amap' | 'custom';

export interface TileSource {
  provider: TileProvider;
  name: string;
  url: string;
  attribution: string;
  subdomains?: string;
  maxZoom: number;
  /** 是否为 GCJ-02 坐标系（与 WGS84 数据存在偏移，未实现转换时不要用于生产） */
  gcj02?: boolean;
}

const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';

const PROVIDERS: Record<Exclude<TileProvider, 'custom'>, TileSource> = {
  'osm-de': {
    provider: 'osm-de',
    name: 'OpenStreetMap (FOSSGIS)',
    url: 'https://tile.openstreetmap.de/{z}/{x}/{y}.png',
    attribution: `${OSM_ATTRIBUTION} · tiles by <a href="https://www.openstreetmap.de/" target="_blank" rel="noreferrer">FOSSGIS</a>`,
    maxZoom: 19,
  },
  osm: {
    provider: 'osm',
    name: 'OpenStreetMap',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    subdomains: 'abc',
    attribution: OSM_ATTRIBUTION,
    maxZoom: 19,
  },
  osmfr: {
    provider: 'osmfr',
    name: 'OpenStreetMap France',
    url: 'https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',
    subdomains: 'abc',
    attribution: `${OSM_ATTRIBUTION} · tiles by OSM France`,
    maxZoom: 19,
  },
  esri: {
    provider: 'esri',
    name: 'Esri World Street Map',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    attribution:
      'Tiles &copy; <a href="https://www.esri.com/" target="_blank" rel="noreferrer">Esri</a> — Esri, HERE, Garmin, &copy; OpenStreetMap contributors',
    maxZoom: 19,
  },
  'esri-imagery': {
    provider: 'esri-imagery',
    name: 'Esri World Imagery',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution:
      'Tiles &copy; <a href="https://www.esri.com/" target="_blank" rel="noreferrer">Esri</a> — Esri, Maxar, Earthstar Geographics',
    maxZoom: 19,
  },
  amap: {
    provider: 'amap',
    name: '高德地图（GCJ-02）',
    url: 'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}',
    subdomains: '1234',
    attribution: '&copy; 高德地图 — GCJ-02 坐标系，与 WGS84 数据存在偏移，仅限本地演示',
    maxZoom: 18,
    gcj02: true,
  },
};

export function tileProvider(): TileProvider {
  const raw = (process.env.MAP_TILE_PROVIDER ?? 'osm-de').trim().toLowerCase();
  const allowed: TileProvider[] = ['osm-de', 'osm', 'osmfr', 'esri', 'esri-imagery', 'amap', 'custom'];
  return (allowed as string[]).includes(raw) ? (raw as TileProvider) : 'osm-de';
}

export function tileSource(): TileSource {
  const provider = tileProvider();

  if (provider === 'custom') {
    return {
      provider: 'custom',
      name: '自定义瓦片',
      url: process.env.MAP_TILE_URL ?? PROVIDERS.esri.url,
      attribution: process.env.MAP_TILE_ATTRIBUTION ?? '',
      subdomains: process.env.MAP_TILE_SUBDOMAINS,
      maxZoom: Number(process.env.MAP_TILE_MAX_ZOOM ?? 19),
    };
  }

  return PROVIDERS[provider];
}
