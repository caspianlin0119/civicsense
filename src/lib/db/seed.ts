import fsSync from 'node:fs';
import path from 'node:path';
import type {
  AiClassification,
  Category,
  Database,
  DuplicateCandidate,
  PriorityScore,
  Report,
  ReportImage,
  ReportStatus,
  ReportStatusHistory,
} from '../types';
import { PRIVACY_GRID_METERS, PILOT_AREA } from '../constants';
import { privacyBlur } from '../algorithms/geo';
import { computeCpi, suggestCpiInputs } from '../algorithms/cpi';
import { findDuplicateCandidates } from '../algorithms/duplicates';

/**
 * 演示种子数据（确定性生成）
 * 说明：报告中出现的 AI 分类记录使用 model_name = "seed-demo"，
 * 前端与后台都会明确标注为「演示数据」，不会被误认为真实模型输出。
 */

const SEED_MODEL_NAME = 'seed-demo';
const SEED_MODEL_VERSION = 'synthetic-1';

interface SeedImage {
  file: string;
  category: string;
  alt: string;
}

function loadManifest(): SeedImage[] {
  const file = path.join(process.cwd(), 'src/lib/db/seed-images.json');
  try {
    const raw = fsSync.readFileSync(file, 'utf8');
    const parsed = JSON.parse(raw) as SeedImage[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ROAD_TEXT = [
  '人行道地砖松动翘起，行人经过容易绊倒，雨天积水明显。',
  '非机动车道有连续坑洼，最深处约 5 厘米，电动车经过时明显颠簸。',
  '小区门口路面出现长条裂缝，边缘已经翘起，车辆碾压后碎屑散落。',
  '公交站台前路面破损，露出下方碎石，雨天形成积水坑。',
  '斑马线旁沥青层脱落，形成一个直径约 40 厘米的坑洞，夜间不易察觉。',
  '沿街铺装缺失约两米，露出泥土，雨天泥泞打滑。',
  '路面塌陷形成小坑，边缘锋利，骑车经过需要绕行。',
  '树根顶起人行道砖，连续三块砖高度差接近 5 厘米。',
  '井盖周边沥青碎裂，井盖下陷，车辆碾过有响声。',
  '施工后回填路面下沉，与周边形成约 4 厘米高差，推车轮子会卡住。',
  '盲道在路口处断开，铺装破损，视障人士无法连续通行。',
  '自行车道边缘有连续碎石与坑洞，夜间骑行风险较高。',
];

const BIN_TEXT = [
  '垃圾分类亭内两个桶已满溢，桶盖无法闭合，周边散落餐盒与塑料袋。',
  '沿街果壳箱满溢，垃圾堆到顶部并向外散落，异味较大。',
  '小区垃圾投放点清运不及时，桶外堆放约七八袋垃圾。',
  '公交站旁的垃圾桶满溢，纸杯与包装袋被风吹到人行道。',
  '菜市场入口垃圾桶溢出，污水沿地面流到人行道，气味明显。',
  '公园入口处垃圾桶已满，旁边地面堆放废弃纸箱与泡沫。',
  '沿街桶体破损，底部渗漏，周边地面有明显污渍。',
  '学校门口垃圾桶满溢，放学时段垃圾散落范围较大。',
  '地下通道口垃圾桶长期满溢，桶门无法关闭。',
  '商业街垃圾桶数量不足，垃圾堆放在桶旁地面。',
];

const OTHER_TEXT = [
  '人行道护栏一段缺失，缺口处没有警示标志。',
  '路灯不亮已持续多日，夜间该路段照明不足。',
  '路边隔离桩倾斜，车辆可随意驶入人行道。',
  '公共自行车停放点地面标识磨损，车辆乱停占用人行道。',
];

const UNCERTAIN_TEXT = [
  '照片角度受限，无法判断路面高差是否影响通行。',
  '夜间拍摄、光线不足，无法确认桶体是否满溢。',
  '距离较远，看不清是铺装破损还是地面污渍。',
];

const AI_REASONS: Record<Category, string[]> = {
  road_damage: [
    '画面中可见路面出现凹陷与碎裂边缘，周边伴随骨料脱落，符合道路破损的视觉特征。',
    '目标区域表面存在不规则坑洞，边缘反光与周边路面不一致。',
    '可见连续裂缝与翘起的铺装边缘，判断更接近道路破损。',
  ],
  overflowing_bins: [
    '桶体上方与周边存在溢出垃圾，桶盖开启，符合满溢特征。',
    '可见多个垃圾袋堆放在桶旁，桶口有明显堆积。',
    '桶体容量已超出边缘，周边地面有散落物。',
  ],
  other: ['画面中的对象不属于首版支持的两个类别，建议人工确认。'],
  uncertain: [
    '画面存在遮挡或光线不足，无法稳定判断破损范围与类别。',
    '目标区域占比过小，特征不足以支持分类。',
  ],
};

const ADMIN_NOTES: Record<ReportStatus, string> = {
  pending_review: '报告已提交，等待审核。',
  confirmed: '现场复核确认问题存在，已记录点位。',
  in_progress: '已派单至街道养护班组，按计划处理中。',
  resolved: '已完成补铺/清运，现场复核通过。',
  invalid: '信息不足或不属于公共设施问题范围。',
  duplicate: '与同点位既有报告重复，合并处理。',
};

const CLUSTERS = [
  // 无锡市梁溪区：崇安寺 / 中山路商圈
  { key: 'chongansi', lat: 31.583, lng: 120.301, spread: 0.0013, weight: 0.26 },
  // 无锡火车站 / 北大街
  { key: 'beidajie', lat: 31.5915, lng: 120.315, spread: 0.0011, weight: 0.22 },
  // 南长街 / 清名桥历史街区
  { key: 'nanchangjie', lat: 31.562, lng: 120.303, spread: 0.001, weight: 0.18 },
  // 太湖广场 / 清扬路
  { key: 'taihu', lat: 31.557, lng: 120.317, spread: 0.001, weight: 0.16 },
  // 蠡湖中央公园 / 环湖路
  { key: 'lihu', lat: 31.5245, lng: 120.2705, spread: 0.0012, weight: 0.1 },
  // 散点
  { key: 'scatter', lat: 31.572, lng: 120.306, spread: 0.006, weight: 0.08 },
];

function pick<T>(rand: () => number, list: T[]): T {
  return list[Math.floor(rand() * list.length) % list.length];
}

function randBetween(rand: () => number, min: number, max: number): number {
  return min + rand() * (max - min);
}

function iso(date: Date): string {
  return date.toISOString();
}

function statusForAge(rand: () => number, ageDays: number): ReportStatus {
  const roll = rand();
  if (ageDays < 3) {
    if (roll < 0.58) return 'pending_review';
    if (roll < 0.84) return 'confirmed';
    if (roll < 0.9) return 'in_progress';
    if (roll < 0.96) return 'invalid';
    return 'duplicate';
  }
  if (ageDays < 10) {
    if (roll < 0.28) return 'pending_review';
    if (roll < 0.56) return 'confirmed';
    if (roll < 0.78) return 'in_progress';
    if (roll < 0.88) return 'resolved';
    if (roll < 0.94) return 'invalid';
    return 'duplicate';
  }
  if (roll < 0.11) return 'pending_review';
  if (roll < 0.26) return 'confirmed';
  if (roll < 0.36) return 'in_progress';
  if (roll < 0.82) return 'resolved';
  if (roll < 0.92) return 'invalid';
  return 'duplicate';
}

function categoryForIndex(rand: () => number): Category {
  const roll = rand();
  if (roll < 0.52) return 'road_damage';
  if (roll < 0.86) return 'overflowing_bins';
  if (roll < 0.94) return 'other';
  return 'uncertain';
}

export function createSeedDatabase(now: Date = new Date()): Database {
  const rand = mulberry32(0x5eed2026);
  const manifest = loadManifest();
  const imagesByCategory = {
    road_damage: manifest.filter((m) => m.category === 'road_damage'),
    overflowing_bins: manifest.filter((m) => m.category === 'overflowing_bins'),
    other: manifest.filter((m) => m.category === 'other'),
    uncertain: manifest.filter((m) => m.category === 'other'),
  } satisfies Record<Category, SeedImage[]>;

  const cursor = { road_damage: 0, overflowing_bins: 0, other: 0, uncertain: 0 } as Record<Category, number>;

  function nextImage(category: Category): SeedImage | null {
    const pool = imagesByCategory[category];
    if (!pool.length) return null;
    const image = pool[cursor[category] % pool.length];
    cursor[category] += 1;
    return image;
  }

  const reports: Report[] = [];
  const reportImages: ReportImage[] = [];
  const classifications: AiClassification[] = [];
  const priorities: PriorityScore[] = [];
  const histories: ReportStatusHistory[] = [];
  const duplicates: DuplicateCandidate[] = [];

  const total = 46;

  /**
   * 其中若干条是「同一位居民之外的另一位居民重复上报同一问题」：
   * 位置偏离锚点 10–20 米、时间晚 6–60 小时、类别相同。
   * 这样演示数据里一定会出现可解释的疑似重复候选（真实算法仍会独立判断）。
   */
  const FOLLOW_UPS = new Set([5, 11, 17, 23, 29, 35, 41]);
  const anchors = new Map<number, { lat: number; lng: number; category: Category; created: Date }>();

  for (let i = 0; i < total; i += 1) {
    // 按权重选择聚集区
    const roll = rand();
    let acc = 0;
    let cluster = CLUSTERS[CLUSTERS.length - 1];
    for (const candidate of CLUSTERS) {
      acc += candidate.weight;
      if (roll <= acc) {
        cluster = candidate;
        break;
      }
    }

    const anchorIndex = FOLLOW_UPS.has(i) ? i - 4 : null;
    const followUp = anchorIndex !== null ? anchors.get(anchorIndex) : undefined;

    const category: Category = followUp
      ? followUp.category
      : i === 0
        ? 'road_damage'
        : i === 1
          ? 'overflowing_bins'
          : categoryForIndex(rand);

    const createdAt = followUp
      ? new Date(followUp.created.getTime() + randBetween(rand, 6, 60) * 3_600_000)
      : new Date(
          now.getTime() -
            (i < 6 ? randBetween(rand, 0.2, 2.5) : randBetween(rand, 0.5, 33)) * 86_400_000 -
            Math.floor(rand() * 8) * 3_600_000,
        );
    const ageDays = (now.getTime() - createdAt.getTime()) / 86_400_000;
    const status = statusForAge(rand, ageDays);

    const lat = followUp
      ? followUp.lat + (rand() - 0.5) * 0.00018
      : cluster.lat + (rand() - 0.5) * cluster.spread * 2;
    const lng = followUp
      ? followUp.lng + (rand() - 0.5) * 0.00018
      : cluster.lng + (rand() - 0.5) * cluster.spread * 2;

    anchors.set(i, { lat, lng, category, created: createdAt });
    const id = `rpt_${String(i + 1).padStart(4, '0')}`;
    const publicId = `CS-2026-${String(i + 1).padStart(4, '0')}`;
    const blurred = privacyBlur({ lat, lng }, id, PRIVACY_GRID_METERS);
    const source = rand() > 0.35 ? 'geolocation' : 'manual';

    const descriptionPool =
      category === 'road_damage'
        ? ROAD_TEXT
        : category === 'overflowing_bins'
          ? BIN_TEXT
          : category === 'other'
            ? OTHER_TEXT
            : UNCERTAIN_TEXT;

    const report: Report = {
      id,
      public_id: publicId,
      category,
      confirmed_category: status === 'pending_review' ? null : category,
      description: descriptionPool[i % descriptionPool.length],
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lng.toFixed(6)),
      public_latitude: Number(blurred.lat.toFixed(6)),
      public_longitude: Number(blurred.lng.toFixed(6)),
      location_accuracy_m: source === 'geolocation' ? Math.round(randBetween(rand, 8, 60)) : null,
      location_source: source,
      status,
      is_public: status === 'confirmed' || status === 'in_progress' || status === 'resolved',
      created_at: iso(createdAt),
      updated_at: iso(createdAt),
      created_by: `anon_${Math.floor(rand() * 9_000_000).toString(36)}`,
      review_note: status === 'pending_review' ? null : ADMIN_NOTES[status],
    };

    reports.push(report);

    // 图片：1–2 张
    const imageCount = rand() > 0.72 ? 2 : 1;
    for (let k = 0; k < imageCount; k += 1) {
      const image = nextImage(category);
      if (!image) break;
      reportImages.push({
        id: `img_${id}_${k + 1}`,
        report_id: id,
        storage_path: image.file,
        mime_type: 'image/jpeg',
        size_bytes: 180_000 + Math.floor(rand() * 220_000),
        created_at: iso(createdAt),
      });
    }

    // AI 分类：多数有，少量为「模型不可用」
    if (rand() < 0.82) {
      const unavailable = i % 17 === 5;
      const agrees = rand() < 0.87;
      const aiCategory: Category = agrees ? category : pick(rand, ['road_damage', 'overflowing_bins', 'uncertain'] as Category[]);
      classifications.push({
        id: `aif_${id}`,
        report_id: id,
        category: unavailable ? 'uncertain' : aiCategory,
        confidence: unavailable ? 0 : Number(randBetween(rand, agrees ? 0.62 : 0.28, agrees ? 0.95 : 0.58).toFixed(2)),
        reason: unavailable
          ? '视觉模型服务不可用（演示数据），已降级为人工选择。'
          : pick(rand, AI_REASONS[aiCategory]),
        model_name: SEED_MODEL_NAME,
        model_version: SEED_MODEL_VERSION,
        available: !unavailable,
        created_at: iso(new Date(createdAt.getTime() + 60_000)),
      });
    }

    // 状态历史
    histories.push({
      id: `hst_${id}_0`,
      report_id: id,
      old_status: null,
      new_status: 'pending_review',
      changed_by: null,
      note: '居民提交报告',
      created_at: iso(createdAt),
    });

    if (status !== 'pending_review') {
      const reviewAt = new Date(createdAt.getTime() + randBetween(rand, 2, 30) * 3_600_000);
      if (status === 'in_progress' || status === 'resolved') {
        histories.push({
          id: `hst_${id}_1`,
          report_id: id,
          old_status: 'pending_review',
          new_status: 'confirmed',
          changed_by: 'admin',
          note: ADMIN_NOTES.confirmed,
          created_at: iso(reviewAt),
        });
        histories.push({
          id: `hst_${id}_2`,
          report_id: id,
          old_status: 'confirmed',
          new_status: 'in_progress',
          changed_by: 'admin',
          note: ADMIN_NOTES.in_progress,
          created_at: iso(new Date(reviewAt.getTime() + randBetween(rand, 4, 40) * 3_600_000)),
        });
        if (status === 'resolved') {
          histories.push({
            id: `hst_${id}_3`,
            report_id: id,
            old_status: 'in_progress',
            new_status: 'resolved',
            changed_by: 'admin',
            note: ADMIN_NOTES.resolved,
            created_at: iso(new Date(reviewAt.getTime() + randBetween(rand, 30, 120) * 3_600_000)),
          });
        }
      } else {
        histories.push({
          id: `hst_${id}_1`,
          report_id: id,
          old_status: 'pending_review',
          new_status: status,
          changed_by: 'admin',
          note: ADMIN_NOTES[status],
          created_at: iso(reviewAt),
        });
      }
      report.updated_at = histories
        .filter((h) => h.report_id === id)
        .map((h) => h.created_at)
        .sort()
        .at(-1)!;
    }
  }

  // 优先级评分
  for (const report of reports) {
    const nearby = reports.filter(
      (r) =>
        r.id !== report.id &&
        Math.abs(r.latitude - report.latitude) < 0.0025 &&
        Math.abs(r.longitude - report.longitude) < 0.0025 &&
        (r.confirmed_category ?? r.category) === (report.confirmed_category ?? report.category),
    );
    const nearbyAll = reports.filter(
      (r) => r.id !== report.id && Math.abs(r.latitude - report.latitude) < 0.003 && Math.abs(r.longitude - report.longitude) < 0.003,
    );
    const ageDays = (now.getTime() - new Date(report.created_at).getTime()) / 86_400_000;
    const suggestion = suggestCpiInputs({
      category: report.confirmed_category ?? report.category,
      description: report.description,
      daysOpen: ageDays,
      nearbySameCategoryCount: nearby.length,
      nearbyTotalCount: nearbyAll.length,
      hasImage: reportImages.some((img) => img.report_id === report.id),
    });
    const result = computeCpi(suggestion.input);
    priorities.push({
      id: `pri_${report.id}`,
      report_id: report.id,
      severity: suggestion.input.severity,
      exposure: suggestion.input.exposure,
      frequency: suggestion.input.frequency,
      duration: suggestion.input.duration,
      cpi: result.cpi,
      reason:
        report.status === 'pending_review'
          ? '系统按证据自动生成建议分值，待审核人员确认。'
          : '审核人员采纳系统建议分值，未作调整。',
      updated_by: report.status === 'pending_review' ? null : 'admin',
      updated_at: report.updated_at,
    });
  }

  // 疑似重复候选：同聚集区、同类别、时间接近
  let dupIndex = 0;
  for (let i = 0; i < reports.length; i += 1) {
    for (let j = i + 1; j < reports.length; j += 1) {
      if (dupIndex >= 7) break;
      const a = reports[i];
      const b = reports[j];
      const matches = findDuplicateCandidates(a, [b], { minScore: 0.5 });
      if (!matches.length) continue;
      const match = matches[0];
      const reviewStatus = dupIndex === 0 ? 'confirmed' : dupIndex === 2 ? 'dismissed' : 'pending';
      duplicates.push({
        id: `dup_${a.id}_${b.id}`,
        report_id: b.id,
        candidate_report_id: a.id,
        distance_m: match.distanceM,
        time_gap_hours: match.timeGapHours,
        score: match.score,
        reasons: match.reasons,
        review_status: reviewStatus,
        created_at: b.created_at,
      });
      dupIndex += 1;
    }
    if (dupIndex >= 7) break;
  }

  const profiles = [
    { id: 'admin', display_name: '社区管理员', role: 'admin' as const, created_at: iso(new Date(now.getTime() - 90 * 86_400_000)) },
    { id: 'reviewer_01', display_name: '审核志愿者', role: 'reviewer' as const, created_at: iso(new Date(now.getTime() - 60 * 86_400_000)) },
  ];

  void PILOT_AREA;

  return {
    version: 1,
    seeded_at: iso(now),
    profiles,
    reports,
    report_images: reportImages,
    ai_classifications: classifications,
    duplicate_candidates: duplicates,
    priority_scores: priorities,
    report_status_history: histories,
  };
}

export const SEED_MODEL = { name: SEED_MODEL_NAME, version: SEED_MODEL_VERSION };
