import type { Category, ReportStatus } from './types';

export interface CategoryMeta {
  key: Category;
  label: string;
  en: string;
  short: string;
  /** 主色，用于地图点位、图表、徽章 */
  color: string;
  /** 浅色底，用于徽章背景 */
  tint: string;
  description: string;
  observing: string;
}

export const CATEGORIES: Record<Category, CategoryMeta> = {
  road_damage: {
    key: 'road_damage',
    label: '道路破损',
    en: 'Road Damage',
    short: '路面',
    color: '#E2701F',
    tint: '#FDF0E3',
    description: '坑洼、路面破损、铺装缺失、边缘翘起等可从照片观察到的现象。',
    observing: '可观察到：坑洞、裂缝、地砖松动、铺装缺失',
  },
  overflowing_bins: {
    key: 'overflowing_bins',
    label: '垃圾桶满溢',
    en: 'Overflowing Bins',
    short: '垃圾',
    color: '#0F7A5F',
    tint: '#E6F4F0',
    description: '垃圾桶明显满溢，或桶周边垃圾堆积、桶盖无法闭合。',
    observing: '可观察到：桶体溢出、周边堆放、桶盖开启',
  },
  other: {
    key: 'other',
    label: '其它问题',
    en: 'Other',
    short: '其它',
    color: '#5B6780',
    tint: '#EEF0F4',
    description: '属于公共空间问题，但不属于首版两个类别的其它现象。',
    observing: '可观察到：公共空间中的其它可见问题',
  },
  uncertain: {
    key: 'uncertain',
    label: '暂时无法判断',
    en: 'Uncertain',
    short: '待判',
    color: '#7A5CD6',
    tint: '#EFEBFB',
    description: '照片信息不足或角度受限，需要人工判断。',
    observing: '照片不足：光线、角度或距离导致无法判断',
  },
};

export const CATEGORY_ORDER: Category[] = ['road_damage', 'overflowing_bins', 'other', 'uncertain'];

export interface StatusMeta {
  key: ReportStatus;
  label: string;
  en: string;
  color: string;
  tint: string;
  /** 公开地图上的点位表现 */
  mapStyle: 'solid' | 'ring' | 'faded';
  description: string;
}

export const STATUSES: Record<ReportStatus, StatusMeta> = {
  pending_review: {
    key: 'pending_review',
    label: '待核实',
    en: 'Pending review',
    color: '#B4661A',
    tint: '#FBEFE1',
    mapStyle: 'ring',
    description: '已提交，等待审核人员核实真实性。',
  },
  confirmed: {
    key: 'confirmed',
    label: '已确认',
    en: 'Confirmed',
    color: '#1D4ED8',
    tint: '#E8EDFC',
    mapStyle: 'solid',
    description: '已由审核人员确认问题存在。',
  },
  in_progress: {
    key: 'in_progress',
    label: '处理中',
    en: 'In progress',
    color: '#6D3BD1',
    tint: '#F0EBFB',
    mapStyle: 'solid',
    description: '已确认并进入处理流程。',
  },
  resolved: {
    key: 'resolved',
    label: '已处理',
    en: 'Resolved',
    color: '#0F7A5F',
    tint: '#E6F4F0',
    mapStyle: 'faded',
    description: '问题已处理完成，保留历史记录。',
  },
  invalid: {
    key: 'invalid',
    label: '无效',
    en: 'Invalid',
    color: '#6B7280',
    tint: '#EFF1F3',
    mapStyle: 'faded',
    description: '信息不足或不属于公共设施问题。',
  },
  duplicate: {
    key: 'duplicate',
    label: '重复',
    en: 'Duplicate',
    color: '#9F1239',
    tint: '#FBE9EE',
    mapStyle: 'faded',
    description: '经人工确认与其它报告重复，不单独计入统计。',
  },
};

export const STATUS_ORDER: ReportStatus[] = [
  'pending_review',
  'confirmed',
  'in_progress',
  'resolved',
  'invalid',
  'duplicate',
];

/** 允许的相邻状态迁移；服务端会再次校验，前端按钮只是提示 */
export const ALLOWED_TRANSITIONS: Record<ReportStatus, ReportStatus[]> = {
  pending_review: ['confirmed', 'invalid', 'duplicate', 'in_progress'],
  confirmed: ['in_progress', 'resolved', 'invalid', 'duplicate'],
  in_progress: ['resolved', 'confirmed', 'invalid'],
  resolved: ['in_progress', 'confirmed'],
  invalid: ['pending_review', 'confirmed'],
  duplicate: ['pending_review', 'confirmed'],
};

export const MAP_DEFAULT_CENTER = { lat: 31.5762, lng: 120.3042 };
export const MAP_DEFAULT_ZOOM = 15;

/** 演示区域名称（试点范围）：无锡市梁溪区中心片区 */
export const PILOT_AREA = {
  name: '梁溪区 · 中心片区',
  city: '无锡市',
  bbox: { minLat: 31.495, maxLat: 31.615, minLng: 120.24, maxLng: 120.345 },
};

/** 上传限制 */
export const UPLOAD_LIMITS = {
  maxFiles: 3,
  maxBytesPerFile: 6 * 1024 * 1024,
  acceptedMime: ['image/jpeg', 'image/png', 'image/webp'] as const,
  acceptedExt: ['jpg', 'jpeg', 'png', 'webp'] as const,
};

/** 隐私：公开地图坐标按网格吸附 + 确定性抖动，约 60–140m */
export const PRIVACY_GRID_METERS = 90;

export const APP_NAME = 'CivicSense';
export const APP_TAGLINE = '社区公共设施问题识别与地图分析平台';
