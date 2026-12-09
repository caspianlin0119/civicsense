import type { Category } from '../types';

/**
 * AI 图像分类 Adapter
 * -------------------
 * 业务代码只依赖 classifyImage()，不绑定任何一家模型供应商。
 * 通过环境变量切换：AI_PROVIDER = none | openai-compatible | mock
 *
 * 关键约束（来自项目规格）：
 *  - 输出必须是结构化 JSON，不把模型自由文本直接写入数据库；
 *  - 低置信度 → uncertain，要求人工选择；
 *  - 供应商不可用 / 未配置 → 返回 available:false 的明确降级结果，
 *    绝不伪造模型输出，也绝不把 AI 建议当作最终类别。
 */

export interface ClassificationResult {
  category: Category;
  confidence: number;
  reason: string;
  model_name: string;
  model_version: string;
  available: boolean;
  /** 内部诊断信息，不直接展示给居民 */
  diagnostic?: string;
}

export type AiProvider = 'none' | 'openai-compatible' | 'mock';

const ALLOWED_CATEGORIES: Category[] = ['road_damage', 'overflowing_bins', 'other', 'uncertain'];
const DEFAULT_CONFIDENCE_FLOOR = 0.55;

export function aiConfig() {
  const provider = (process.env.AI_PROVIDER ?? 'none').toLowerCase() as AiProvider;
  return {
    provider,
    baseUrl: process.env.AI_BASE_URL ?? 'https://api.openai.com/v1',
    apiKey: process.env.AI_API_KEY ?? '',
    model: process.env.AI_MODEL ?? 'gpt-4o-mini',
    modelVersion: process.env.AI_MODEL_VERSION ?? '2026-01',
    timeoutMs: Number(process.env.AI_TIMEOUT_MS ?? 12_000),
    confidenceFloor: Number(process.env.AI_CONFIDENCE_FLOOR ?? DEFAULT_CONFIDENCE_FLOOR),
  };
}

export function isAiConfigured(): boolean {
  const cfg = aiConfig();
  if (cfg.provider === 'mock') return true;
  return cfg.provider === 'openai-compatible' && cfg.apiKey.length > 8;
}

export function unavailableResult(diagnostic: string): ClassificationResult {
  return {
    category: 'uncertain',
    confidence: 0,
    reason: '自动识别当前不可用，请手动选择类别。',
    model_name: 'unavailable',
    model_version: '-',
    available: false,
    diagnostic,
  };
}

const SYSTEM_PROMPT = `你是一个社区公共设施问题的图像分类助手。只依据照片中可直接观察到的现象分类。
允许的类别：
- road_damage：路面坑洼、破损、铺装缺失等
- overflowing_bins：垃圾桶满溢或桶边垃圾堆积
- other：属于公共空间问题但不属于上面两类
- uncertain：照片信息不足、看不清或存在遮挡

严格输出 JSON，不要输出任何其它文字：
{"category":"road_damage|overflowing_bins|other|uncertain","confidence":0.0-1.0,"reason":"不超过60字的中文理由"}
不得断言地下管线、电路故障或法律责任等照片之外的信息。`;

function normalizeCategory(raw: unknown): Category {
  const value = String(raw ?? '').trim().toLowerCase();
  if (value === 'road damage' || value === 'road-damage' || value === 'pothole') return 'road_damage';
  if (value === 'overflowing bins' || value === 'overflowing-bins' || value === 'bins') return 'overflowing_bins';
  if (ALLOWED_CATEGORIES.includes(value as Category)) return value as Category;
  return 'uncertain';
}

function parseModelJson(text: string): { category: Category; confidence: number; reason: string } | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]) as Record<string, unknown>;
    const category = normalizeCategory(parsed.category);
    const confidenceRaw = Number(parsed.confidence);
    const confidence = Number.isFinite(confidenceRaw)
      ? Math.min(1, Math.max(0, confidenceRaw > 1 ? confidenceRaw / 100 : confidenceRaw))
      : 0;
    const reason = String(parsed.reason ?? '').slice(0, 200);
    return { category, confidence, reason: reason || '模型未给出理由。' };
  } catch {
    return null;
  }
}

export interface ClassifyImageInput {
  /** data URL 或纯 base64 */
  imageBase64: string;
  mimeType: string;
  hint?: string;
}

/**
 * 调用视觉模型进行分类。
 * 失败模式全部显式返回 unavailable，调用方必须保留人工选择入口。
 */
export async function classifyImage(input: ClassifyImageInput): Promise<ClassificationResult> {
  const cfg = aiConfig();

  if (cfg.provider === 'mock') {
    return {
      category: 'uncertain',
      confidence: 0.5,
      reason: '测试用 mock provider：仅用于自动化测试，不代表任何模型判断。',
      model_name: 'mock-provider',
      model_version: 'test',
      available: true,
      diagnostic: 'AI_PROVIDER=mock',
    };
  }

  if (!isAiConfigured()) {
    return unavailableResult('未配置 AI_PROVIDER / AI_API_KEY');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);

  try {
    const dataUrl = input.imageBase64.startsWith('data:')
      ? input.imageBase64
      : `data:${input.mimeType};base64,${input.imageBase64}`;

    const response = await fetch(`${cfg.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0,
        max_tokens: 300,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          {
            role: 'user',
            content: [
              { type: 'text', text: input.hint?.slice(0, 200) ?? '请判断这张照片属于哪个类别，并给出理由。' },
              { type: 'image_url', image_url: { url: dataUrl } },
            ],
          },
        ],
      }),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      return unavailableResult(`模型服务返回 ${response.status}: ${body.slice(0, 160)}`);
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      model?: string;
    };
    const content = payload.choices?.[0]?.message?.content ?? '';
    const parsed = parseModelJson(content);
    if (!parsed) {
      return unavailableResult('模型返回内容无法解析为结构化 JSON');
    }

    const belowFloor = parsed.confidence < cfg.confidenceFloor;
    return {
      category: belowFloor ? 'uncertain' : parsed.category,
      confidence: parsed.confidence,
      reason: belowFloor
        ? `置信度 ${(parsed.confidence * 100).toFixed(0)}% 低于阈值，已标记为待人工判断。模型理由：${parsed.reason}`
        : parsed.reason,
      model_name: payload.model ?? cfg.model,
      model_version: cfg.modelVersion,
      available: true,
    };
  } catch (error) {
    const aborted = (error as Error).name === 'AbortError';
    return unavailableResult(aborted ? `模型服务超时（>${cfg.timeoutMs}ms）` : '模型服务请求失败');
  } finally {
    clearTimeout(timer);
  }
}
