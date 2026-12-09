'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  CircleAlert,
  CircleCheck,
  Crosshair,
  ImagePlus,
  LocateFixed,
  Loader2,
  MapPin,
  ScanEye,
  Sparkles,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide-react';
import ReportMap from '@/components/map/ReportMap';
import { CategoryBadge, StatusBadge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { Alert, Card, SectionLabel } from '@/components/ui/display';
import { CATEGORIES, CATEGORY_ORDER, MAP_DEFAULT_CENTER, UPLOAD_LIMITS } from '@/lib/constants';
import { rememberReport } from '@/lib/client/my-reports';
import type { Category } from '@/lib/types';
import { cn } from '@/lib/utils';

interface UploadedFile {
  localId: string;
  name: string;
  size: number;
  previewUrl: string;
  path: string | null;
  uploading: boolean;
  error: string | null;
}

interface AiState {
  status: 'idle' | 'loading' | 'done' | 'unavailable' | 'error';
  category?: Category;
  confidence?: number;
  reason?: string;
  model?: string;
  modelVersion?: string;
  error?: string;
}

interface SubmitResult {
  id: string;
  public_id: string;
  status: string;
  category: string;
  created_at: string;
  duplicate_candidates: number;
  priority_suggestion: number;
}

function bytesToMb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function StepCard({
  index,
  title,
  hint,
  children,
  done,
  invalid,
}: {
  index: string;
  title: string;
  hint?: string;
  children: React.ReactNode;
  done?: boolean;
  invalid?: boolean;
}) {
  return (
    <Card className="overflow-hidden">
      <div className="flex items-start gap-3 border-b border-line/70 px-5 py-4">
        <span
          className={cn(
            'mono mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[10.5px]',
            done
              ? 'bg-civic text-white'
              : invalid
                ? 'bg-rose-soft text-rose'
                : 'bg-paper-deep text-muted',
          )}
        >
          {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : index}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[14.5px] font-semibold text-ink">{title}</h2>
          {hint ? <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{hint}</p> : null}
        </div>
      </div>
      <div className="px-5 py-4">{children}</div>
    </Card>
  );
}

export default function ReportForm() {
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [position, setPosition] = useState<{ lat: number; lng: number } | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [source, setSource] = useState<'geolocation' | 'manual'>('manual');
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const [category, setCategory] = useState<Category | null>(null);
  const [description, setDescription] = useState('');
  const [ai, setAi] = useState<AiState>({ status: 'idle' });
  const [aiDismissed, setAiDismissed] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<SubmitResult | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const pendingFiles = useRef<Map<string, File>>(new Map());
  const filesRef = useRef<UploadedFile[]>([]);
  filesRef.current = files;

  useEffect(() => {
    return () => {
      filesRef.current.forEach((file) => URL.revokeObjectURL(file.previewUrl));
    };
  }, []);

  const uploadedPaths = useMemo(
    () => files.filter((file) => file.path).map((file) => file.path as string),
    [files],
  );

  /* ---------------- 上传 ---------------- */
  const handleSelect = useCallback(
    async (selected: FileList | null) => {
      if (!selected || selected.length === 0) return;
      setFormError(null);

      const room = UPLOAD_LIMITS.maxFiles - files.length;
      if (room <= 0) {
        setFormError(`最多上传 ${UPLOAD_LIMITS.maxFiles} 张照片`);
        return;
      }

      const incoming = Array.from(selected).slice(0, room);
      const prepared: UploadedFile[] = [];

      for (const file of incoming) {
        if (!UPLOAD_LIMITS.acceptedMime.includes(file.type as (typeof UPLOAD_LIMITS.acceptedMime)[number])) {
          setFormError('仅支持 JPG / PNG / WEBP 格式的照片');
          continue;
        }
        if (file.size > UPLOAD_LIMITS.maxBytesPerFile) {
          setFormError(`单张照片不能超过 ${bytesToMb(UPLOAD_LIMITS.maxBytesPerFile)}`);
          continue;
        }
        prepared.push({
          localId: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 8)}`,
          name: file.name,
          size: file.size,
          previewUrl: URL.createObjectURL(file),
          path: null,
          uploading: true,
          error: null,
        });
        // 保留原始 File 供上传
        pendingFiles.current.set(prepared[prepared.length - 1].localId, file);
      }

      if (prepared.length === 0) return;
      setFiles((prev) => [...prev, ...prepared]);

      for (const item of prepared) {
        const file = pendingFiles.current.get(item.localId);
        if (!file) continue;
        const body = new FormData();
        body.append('files', file);
        try {
          const response = await fetch('/api/uploads', { method: 'POST', body });
          const payload = (await response.json()) as {
            files?: Array<{ path: string }>;
            error?: string;
          };
          if (!response.ok) throw new Error(payload.error ?? '上传失败');
          const uploaded = payload.files?.[0];
          if (!uploaded) throw new Error('上传失败');
          setFiles((prev) =>
            prev.map((entry) =>
              entry.localId === item.localId
                ? { ...entry, path: uploaded.path, uploading: false }
                : entry,
            ),
          );
          pendingFiles.current.delete(item.localId);
        } catch (error) {
          setFiles((prev) =>
            prev.map((entry) =>
              entry.localId === item.localId
                ? {
                    ...entry,
                    uploading: false,
                    error: error instanceof Error ? error.message : '上传失败',
                  }
                : entry,
            ),
          );
        }
      }
    },
    [files.length],
  );

  /* ---------------- AI 分类 ---------------- */
  const runClassify = useCallback(async (imagePath: string) => {
    setAi({ status: 'loading' });
    try {
      const response = await fetch('/api/ai/classify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image_path: imagePath }),
      });
      const payload = (await response.json()) as {
        available?: boolean;
        category?: Category;
        confidence?: number;
        reason?: string;
        model_name?: string;
        model_version?: string;
        error?: string;
      };

      if (!response.ok) {
        setAi({ status: 'error', error: payload.error ?? '识别服务暂时不可用' });
        return;
      }

      if (!payload.available) {
        setAi({ status: 'unavailable', reason: payload.reason });
        return;
      }

      setAi({
        status: 'done',
        category: payload.category,
        confidence: payload.confidence,
        reason: payload.reason,
        model: payload.model_name,
        modelVersion: payload.model_version,
      });
      setCategory((prev) => prev ?? payload.category ?? null);
    } catch {
      setAi({ status: 'error', error: '识别服务暂时不可用' });
    }
  }, []);

  const firstUploaded = files.find((file) => file.path && !file.error);
  const firstUploadedPath = firstUploaded?.path ?? null;

  useEffect(() => {
    if (firstUploadedPath && ai.status === 'idle') {
      void runClassify(firstUploadedPath);
    }
  }, [firstUploadedPath, ai.status, runClassify]);

  /* ---------------- 定位 ---------------- */
  const locate = useCallback(() => {
    setLocationError(null);
    if (!('geolocation' in navigator)) {
      setLocationError('当前浏览器不支持定位，请在地图上手动选点。');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setAccuracy(Math.round(pos.coords.accuracy));
        setSource('geolocation');
        setLocating(false);
      },
      (error) => {
        setLocating(false);
        setLocationError(
          error.code === error.PERMISSION_DENIED
            ? '定位授权被拒绝，请在地图上手动选点。'
            : '定位失败或超时，请在地图上手动选点。',
        );
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
  }, []);

  const handlePick = useCallback((point: { lat: number; lng: number }) => {
    setPosition(point);
    setSource('manual');
    setAccuracy(null);
    setLocationError(null);
  }, []);

  /* ---------------- 提交 ---------------- */
  const removeFile = (localId: string) => {
    setFiles((prev) => {
      const target = prev.find((file) => file.localId === localId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((file) => file.localId !== localId);
    });
  };

  const submit = async () => {
    setFormError(null);
    const errors: Record<string, string> = {};
    if (files.length === 0) errors.images = '请至少上传一张现场照片';
    if (files.some((file) => file.uploading)) errors.images = '照片仍在上传，请稍候';
    if (!position) errors.location = '请先定位或在地图上选择位置';
    if (!category) errors.category = '请选择问题类别';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setFormError('还有必填项没有完成，请检查标记为红色的部分。');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          description,
          latitude: position!.lat,
          longitude: position!.lng,
          location_accuracy_m: accuracy,
          location_source: source,
          image_paths: uploadedPaths,
        }),
      });
      const payload = (await response.json()) as SubmitResult & {
        error?: string;
        fields?: Record<string, string>;
      };
      if (!response.ok) {
        if (payload.fields) setFieldErrors(payload.fields);
        throw new Error(payload.error ?? '提交失败，请稍后再试');
      }
      setResult(payload);
      // 轻量居民标识：只在本机记录编号，不上传任何个人信息
      rememberReport({
        public_id: payload.public_id,
        created_at: payload.created_at,
        category: payload.category as Category,
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      setFormError(error instanceof Error ? error.message : '提交失败，请稍后再试');
    } finally {
      setSubmitting(false);
    }
  };

  /* ---------------- 成功页 ---------------- */
  if (result) {
    return (
      <div className="mx-auto max-w-[720px] px-5 py-16">
        <div className="card-surface animate-rise overflow-hidden">
          <div className="flex items-center gap-3 border-b border-line bg-civic-soft/60 px-6 py-5">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-civic text-white">
              <CircleCheck className="h-5 w-5" strokeWidth={2.2} />
            </span>
            <div>
              <p className="eyebrow text-civic">Submitted</p>
              <h1 className="mt-1 text-[19px] font-semibold text-ink">报告已提交，进入审核队列</h1>
            </div>
          </div>
          <div className="px-6 py-6">
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <dt className="text-[11px] text-muted">报告编号</dt>
                <dd className="mono mt-1 text-[13px] font-medium text-ink">{result.public_id}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted">当前状态</dt>
                <dd className="mt-1">
                  <StatusBadge status="pending_review" size="sm" />
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted">类别</dt>
                <dd className="mt-1">
                  <CategoryBadge category={result.category as Category} size="sm" />
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted">优先级建议</dt>
                <dd className="mono mt-1 text-[13px] font-medium text-ink">
                  CPI {result.priority_suggestion?.toFixed(2) ?? '—'}
                </dd>
              </div>
            </dl>

            <div className="mt-5 rounded-xl border border-line bg-paper/70 px-4 py-3 text-[12px] leading-relaxed text-muted">
              <p>
                报告需要人工核实后才会出现在公开地图上；在此之前，它的坐标只以模糊形式展示。
                {result.duplicate_candidates > 0
                  ? `系统发现 ${result.duplicate_candidates} 条疑似重复候选，会一并交给审核人员判断，不会自动合并。`
                  : '系统未发现明显的疑似重复报告。'}
              </p>
            </div>

            <div className="mt-6 flex flex-wrap gap-2.5">
              <ButtonLink href={`/reports/${result.public_id}`}>
                查看报告详情
                <ArrowRight className="h-4 w-4" />
              </ButtonLink>
              <ButtonLink href="/my-reports" variant="secondary">
                我的报告
              </ButtonLink>
              <ButtonLink href="/map" variant="ghost">
                在地图上查看
              </ButtonLink>
              <Button
                variant="ghost"
                onClick={() => {
                  setResult(null);
                  setFiles([]);
                  setPosition(null);
                  setCategory(null);
                  setDescription('');
                  setAi({ status: 'idle' });
                  setAccuracy(null);
                  setSource('manual');
                }}
              >
                再提交一条
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ---------------- 表单 ---------------- */
  return (
    <div className="mx-auto max-w-[1220px] px-5 py-8 lg:py-10">
      <nav className="flex items-center gap-1.5 text-[11.5px] text-muted">
        <Link href="/" className="hover:text-ink">
          首页
        </Link>
        <span className="text-muted-soft">/</span>
        <span className="text-ink">提交问题</span>
      </nav>

      <div className="mt-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.025em] text-ink">提交一条社区问题</h1>
          <p className="mt-1.5 max-w-xl text-[13px] leading-relaxed text-muted">
            照片和位置会先做格式校验，提交后由管理员核实，通过后才出现在公开地图上。
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2">
          <TriangleAlert className="h-3.5 w-3.5 text-amber" strokeWidth={2} />
          <span className="text-[11px] text-muted">只拍摄公共设施，避免拍到他人类面部与门牌号</span>
        </div>
      </div>

      <div className="mt-7 grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          {/* 步骤 1：照片 */}
          <StepCard
            index="01"
            title="现场照片"
            hint={`最多 ${UPLOAD_LIMITS.maxFiles} 张，支持 JPG / PNG / WEBP，单张不超过 ${bytesToMb(UPLOAD_LIMITS.maxBytesPerFile)}`}
            done={uploadedPaths.length > 0}
            invalid={Boolean(fieldErrors.images)}
          >
            <div
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                void handleSelect(event.dataTransfer.files);
              }}
              className={cn(
                'rounded-xl border border-dashed px-4 py-6 text-center transition-colors',
                files.length === 0 ? 'border-line-strong bg-paper/60' : 'border-line bg-paper/40',
              )}
            >
              <input
                ref={inputRef}
                type="file"
                accept={UPLOAD_LIMITS.acceptedMime.join(',')}
                multiple
                className="hidden"
                onChange={(event) => {
                  void handleSelect(event.target.files);
                  event.target.value = '';
                }}
              />
              <div className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-civic-soft text-civic">
                <Upload className="h-5 w-5" strokeWidth={1.8} />
              </div>
              <p className="mt-3 text-[13px] font-medium text-ink">拖拽照片到这里，或选择文件</p>
              <p className="mt-1 text-[11.5px] text-muted">
                支持手机相册直接上传。
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="mt-3"
                onClick={() => inputRef.current?.click()}
                disabled={files.length >= UPLOAD_LIMITS.maxFiles}
              >
                <ImagePlus className="h-3.5 w-3.5" />
                选择照片
              </Button>
            </div>

            {fieldErrors.images ? (
              <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-rose">
                <CircleAlert className="h-3.5 w-3.5" />
                {fieldErrors.images}
              </p>
            ) : null}

            {files.length > 0 ? (
              <ul className="mt-3 grid grid-cols-3 gap-2">
                {files.map((file) => (
                  <li key={file.localId} className="group relative overflow-hidden rounded-lg border border-line bg-paper">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={file.previewUrl} alt={file.name} className="h-24 w-full object-cover" />
                    {file.uploading ? (
                      <div className="absolute inset-0 grid place-items-center bg-ink/45 text-white">
                        <Loader2 className="h-4 w-4 animate-spin" />
                      </div>
                    ) : null}
                    {file.error ? (
                      <div className="absolute inset-0 grid place-items-center bg-rose/80 px-2 text-center text-[10px] text-white">
                        {file.error}
                      </div>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => removeFile(file.localId)}
                      className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-ink/70 text-white opacity-0 transition-opacity group-hover:opacity-100"
                      aria-label="移除照片"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                    <span className="absolute bottom-1 left-1.5 mono text-[9px] text-white/90 drop-shadow">
                      {bytesToMb(file.size)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </StepCard>

          {/* 步骤 2：位置 */}
          <StepCard
            index="02"
            title="问题位置"
            hint="优先使用浏览器定位；授权失败或定位不准时，直接在地图上点击标记位置。"
            done={Boolean(position)}
            invalid={Boolean(fieldErrors.location)}
          >
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={locate} disabled={locating}>
                {locating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LocateFixed className="h-3.5 w-3.5" />}
                {locating ? '正在定位…' : '使用当前定位'}
              </Button>
              {position ? (
                <span className="mono inline-flex items-center gap-1.5 rounded-lg bg-paper-deep px-2.5 py-1.5 text-[11px] text-ink-soft">
                  <MapPin className="h-3 w-3" />
                  {position.lat.toFixed(5)}, {position.lng.toFixed(5)}
                </span>
              ) : (
                <span className="text-[11.5px] text-muted">尚未选择位置</span>
              )}
              {position && source === 'geolocation' ? (
                <span className="text-[11px] text-muted">
                  定位精度约 ±{accuracy ?? '—'} 米
                  {accuracy && accuracy > 60 ? '（精度较低，建议在地图上手动微调）' : ''}
                </span>
              ) : null}
              {position && source === 'manual' ? (
                <span className="text-[11px] text-muted">手动选点，无定位精度数据</span>
              ) : null}
            </div>

            {locationError ? (
              <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-amber">
                <CircleAlert className="h-3.5 w-3.5" />
                {locationError}
              </p>
            ) : null}
            {fieldErrors.location ? (
              <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-rose">
                <CircleAlert className="h-3.5 w-3.5" />
                {fieldErrors.location}
              </p>
            ) : null}

            <div className="relative mt-3 h-[260px] overflow-hidden rounded-xl border border-line">
              <ReportMap
                picker={position}
                onPick={handlePick}
                center={position ?? MAP_DEFAULT_CENTER}
                zoom={position ? 16 : 15}
                showControls={false}
                cluster={false}
                ariaLabel="选择问题位置"
              />
              {!position ? (
                <div className="pointer-events-none absolute inset-0 grid place-items-center">
                  <span className="rounded-full bg-ink/85 px-3 py-1.5 text-[11px] font-medium text-white shadow-lift">
                    点击地图选择问题位置
                  </span>
                </div>
              ) : null}
            </div>
            <p className="mt-2 text-[11px] text-muted-soft">
              提示：可以拖动图钉微调位置。公开地图只显示模糊后的位置。
            </p>
          </StepCard>

          {/* 步骤 3：类别 */}
          <StepCard
            index="03"
            title="问题类别"
            hint="AI 只提供建议；请确认或自行选择最符合照片的类别。"
            done={Boolean(category)}
            invalid={Boolean(fieldErrors.category)}
          >
            {ai.status === 'loading' ? (
              <div className="mb-3 flex items-center gap-2 rounded-xl border border-line bg-paper/70 px-3.5 py-2.5 text-[12px] text-muted">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                正在请求图像分类服务…
              </div>
            ) : null}

            {ai.status === 'done' && !aiDismissed ? (
              <div className="mb-3 rounded-xl border border-civic/25 bg-civic-soft/60 px-3.5 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.1em] text-civic">
                      <Sparkles className="h-3.5 w-3.5" />
                      建议类别
                    </p>
                    <p className="mt-1.5 text-[13px] text-ink">
                      可能是
                      <span className="mx-1 font-semibold">
                        {ai.category ? CATEGORIES[ai.category].label : '未知'}
                      </span>
                      ，置信度
                      <span className="mono ml-1">
                        {ai.confidence !== undefined ? `${Math.round(ai.confidence * 100)}%` : '—'}
                      </span>
                    </p>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-muted">{ai.reason}</p>
                    <p className="mt-1.5 mono text-[10px] uppercase tracking-[0.08em] text-muted-soft">
                      {ai.model} · {ai.modelVersion}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAiDismissed(true)}
                    className="shrink-0 text-[11px] text-muted hover:text-ink"
                  >
                    忽略
                  </button>
                </div>
              </div>
            ) : null}

            {ai.status === 'unavailable' ? (
              <Alert tone="warning" className="mb-3" title="暂时无法自动判断">
                <p className="text-[11.5px] leading-relaxed">
                  {ai.reason ?? '识别服务未配置或暂时不可用。'} 请直接手动选择类别，不影响提交。
                </p>
              </Alert>
            ) : null}

            {ai.status === 'error' ? (
              <Alert tone="error" className="mb-3" title="识别请求失败">
                <p className="text-[11.5px] leading-relaxed">{ai.error} 你仍然可以手动选择类别。</p>
              </Alert>
            ) : null}

            <div className="grid grid-cols-2 gap-2">
              {CATEGORY_ORDER.map((item) => {
                const meta = CATEGORIES[item];
                const active = category === item;
                const suggested = ai.status === 'done' && ai.category === item;
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setCategory(item)}
                    className={cn(
                      'relative flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition-colors',
                      active
                        ? 'border-transparent shadow-sm'
                        : 'border-line-strong bg-surface hover:border-ink/25 hover:bg-paper',
                    )}
                    style={active ? { backgroundColor: meta.tint, color: meta.color } : undefined}
                  >
                    <span className="flex w-full items-center justify-between">
                      <span className="text-[13px] font-medium">{meta.label}</span>
                      {active ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : null}
                    </span>
                    <span
                      className="text-[10.5px] leading-snug"
                      style={{ color: active ? meta.color : 'var(--color-muted)' }}
                    >
                      {meta.en}
                    </span>
                    {suggested ? (
                      <span className="mono absolute right-2 top-8 text-[9px] uppercase tracking-[0.08em] opacity-70">
                        AI 建议
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
            {fieldErrors.category ? (
              <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-rose">
                <CircleAlert className="h-3.5 w-3.5" />
                {fieldErrors.category}
              </p>
            ) : null}

            <div className="mt-3 rounded-lg bg-paper/70 px-3 py-2 text-[11px] leading-relaxed text-muted">
              只按照片里能看到的现象判断；看不清就选「暂时无法判断」，由管理员核实。
            </div>
          </StepCard>

          {/* 步骤 4：描述 */}
          <StepCard index="04" title="补充描述（可选）" hint="描述能帮助审核人员判断范围与影响，例如是否影响通行、持续多久。">
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value.slice(0, 600))}
              rows={4}
              placeholder="例如：人行道地砖松动约两米，雨天积水，推婴儿车不方便。"
              className="w-full resize-none rounded-xl border border-line-strong bg-surface px-3.5 py-3 text-[13px] leading-relaxed text-ink placeholder:text-muted-soft focus:border-civic focus:outline-none"
            />
            <div className="mt-1.5 flex items-center justify-between">
              <p className="text-[11px] text-muted-soft">不要填写姓名、电话、门牌号等与问题无关的个人信息。</p>
              <span className="mono text-[10.5px] text-muted-soft">{description.length} / 600</span>
            </div>
          </StepCard>

          {formError ? (
            <Alert tone="error" title="提交未完成">
              <p className="text-[12px]">{formError}</p>
            </Alert>
          ) : null}
        </div>

        {/* 右侧摘要 / 地图 */}
        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Card className="overflow-hidden">
            <div className="h-[240px] border-b border-line">
              <ReportMap
                picker={position}
                onPick={handlePick}
                center={position ?? MAP_DEFAULT_CENTER}
                zoom={position ? 16 : 14}
                showControls={false}
                cluster={false}
                ariaLabel="位置预览"
              />
            </div>
            <div className="px-4 py-4">
              <SectionLabel>Summary · 提交摘要</SectionLabel>
              <ul className="mt-3 space-y-2.5 text-[12px]">
                <li className="flex items-center justify-between gap-3">
                  <span className="text-muted">照片</span>
                  <span className={cn('font-medium', uploadedPaths.length ? 'text-ink' : 'text-muted-soft')}>
                    {uploadedPaths.length ? `${uploadedPaths.length} 张已上传` : '未上传'}
                  </span>
                </li>
                <li className="flex items-center justify-between gap-3">
                  <span className="text-muted">位置</span>
                  <span className={cn('mono text-[11.5px]', position ? 'text-ink' : 'text-muted-soft')}>
                    {position ? `${position.lat.toFixed(4)}, ${position.lng.toFixed(4)}` : '未选择'}
                  </span>
                </li>
                <li className="flex items-center justify-between gap-3">
                  <span className="text-muted">类别</span>
                  {category ? (
                    <CategoryBadge category={category} size="sm" />
                  ) : (
                    <span className="text-muted-soft">未选择</span>
                  )}
                </li>
                <li className="flex items-center justify-between gap-3">
                  <span className="text-muted">描述</span>
                  <span className="text-ink-soft">{description ? `${description.length} 字` : '—'}</span>
                </li>
              </ul>

              <Button className="mt-4 w-full" onClick={submit} disabled={submitting}>
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crosshair className="h-4 w-4" />}
                {submitting ? '正在提交…' : '提交报告'}
              </Button>
              <p className="mt-2 text-center text-[10.5px] leading-relaxed text-muted-soft">
                提交即表示你同意按项目隐私说明处理照片与位置数据。
              </p>
            </div>
          </Card>

          <Card className="p-4">
            <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-ink">
              <ScanEye className="h-3.5 w-3.5 text-civic" />
              提交之后会发生什么？
            </p>
            <ol className="mt-3 space-y-2.5">
              {[
                '报告进入待核实队列，暂不在公开地图显示。',
                '管理员会核实位置与照片，必要时和你确认。',
                '核实通过后，问题会出现在公开地图上。',
                '处理进度变化后，你可以在「我的报告」里看到。',
              ].map((text, index) => (
                <li key={text} className="flex gap-2 text-[11.5px] leading-relaxed text-muted">
                  <span className="mono text-[10px] text-muted-soft">0{index + 1}</span>
                  {text}
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </div>
  );
}



