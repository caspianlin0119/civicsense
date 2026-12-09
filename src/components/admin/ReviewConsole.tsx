'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  Bot,
  Check,
  CircleAlert,
  CircleCheck,
  Gauge,
  History,
  Loader2,
  MapPin,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  TriangleAlert,
  Waypoints,
  X,
} from 'lucide-react';
import ReportMap from '@/components/map/ReportMap';
import { CategoryBadge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Alert, Card, KeyValue, SectionLabel } from '@/components/ui/display';
import { StatusTimeline } from '@/components/report/StatusTimeline';
import { CATEGORIES, CATEGORY_ORDER, STATUSES, ALLOWED_TRANSITIONS } from '@/lib/constants';
import { computeCpi, cpiBucket, CPI_FACTORS, suggestCpiInputs } from '@/lib/algorithms/cpi';
import { duplicateTier } from '@/lib/algorithms/duplicates';
import type { AdminReportView, Category, DuplicateReviewStatus, ReportStatus } from '@/lib/types';
import { cn, formatDateTime, imageUrl } from '@/lib/utils';
import RelativeTime from '@/components/ui/relative-time';

interface Props {
  report: AdminReportView;
  suggestion: { input: ReturnType<typeof suggestCpiInputs>['input']; rationale: string[] } | null;
}

export default function ReviewConsole({ report, suggestion }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const [targetStatus, setTargetStatus] = useState<ReportStatus | null>(null);
  const [note, setNote] = useState('');
  const [categoryChoice, setCategoryChoice] = useState<Category | 'keep'>(
    report.confirmed_category ?? 'keep',
  );
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);

  const [cpiInput, setCpiInput] = useState({
    severity: report.priority?.severity ?? suggestion?.input.severity ?? 3,
    exposure: report.priority?.exposure ?? suggestion?.input.exposure ?? 3,
    frequency: report.priority?.frequency ?? suggestion?.input.frequency ?? 1,
    duration: report.priority?.duration ?? suggestion?.input.duration ?? 1,
  });
  const [cpiReason, setCpiReason] = useState(
    report.priority?.reason ?? suggestion?.rationale.join('；') ?? '',
  );
  const [cpiBusy, setCpiBusy] = useState(false);
  const [cpiMessage, setCpiMessage] = useState<string | null>(null);

  const [duplicateBusy, setDuplicateBusy] = useState<string | null>(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const liveCpi = useMemo(() => computeCpi(cpiInput), [cpiInput]);
  const bucket = cpiBucket(report.priority?.cpi ?? liveCpi.cpi);
  const allowed = ALLOWED_TRANSITIONS[report.status] ?? [];

  const submitStatus = async () => {
    if (!targetStatus) {
      setStatusError('请先选择要变更到的状态');
      return;
    }
    if (note.trim().length < 3) {
      setStatusError('请填写至少 3 个字的处理说明，它会写入状态历史');
      return;
    }
    setStatusBusy(true);
    setStatusError(null);
    try {
      const response = await fetch(`/api/reports/${report.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: targetStatus,
          note: note.trim(),
          ...(categoryChoice !== 'keep' ? { confirmed_category: categoryChoice } : {}),
        }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? '更新失败');
      setNote('');
      setTargetStatus(null);
      startTransition(() => router.refresh());
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : '更新失败');
    } finally {
      setStatusBusy(false);
    }
  };

  const saveCpi = async () => {
    setCpiBusy(true);
    setCpiMessage(null);
    try {
      const response = await fetch(`/api/reports/${report.id}/priority`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...cpiInput, reason: cpiReason }),
      });
      const payload = (await response.json()) as { error?: string; cpi?: number };
      if (!response.ok) throw new Error(payload.error ?? '保存失败');
      setCpiMessage(`已保存，CPI = ${payload.cpi?.toFixed(2)}`);
      startTransition(() => router.refresh());
    } catch (error) {
      setCpiMessage(error instanceof Error ? error.message : '保存失败');
    } finally {
      setCpiBusy(false);
    }
  };

  const reviewDuplicate = async (candidateId: string, reviewStatus: DuplicateReviewStatus) => {
    setDuplicateBusy(candidateId);
    try {
      const response = await fetch(`/api/reports/${report.id}/duplicates`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ candidate_id: candidateId, review_status: reviewStatus }),
      });
      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        throw new Error(payload.error ?? '操作失败');
      }
      startTransition(() => router.refresh());
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : '操作失败');
    } finally {
      setDuplicateBusy(null);
    }
  };

  const removeReport = async () => {
    if (deleteReason.trim().length < 3) {
      setDeleteError('请填写至少 3 个字的删除原因');
      return;
    }
    setDeleting(true);
    setDeleteError(null);
    try {
      const response = await fetch(`/api/reports/${report.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: deleteReason.trim() }),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok) throw new Error(payload.error ?? '删除失败');
      router.push('/admin/reports');
      router.refresh();
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : '删除失败');
      setDeleting(false);
    }
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_372px]">
      {/* ---------------- 左：证据 ---------------- */}
      <div className="space-y-4">
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="mono text-[11px] uppercase tracking-[0.1em] text-muted-soft">
                {report.public_id}
              </span>
              <StatusBadge status={report.status} size="sm" />
              <CategoryBadge category={report.confirmed_category ?? report.category} size="sm" />
            </div>
            <Link
              href={`/reports/${report.public_id}`}
              className="inline-flex items-center gap-1 text-[11px] text-muted hover:text-ink"
            >
              居民视角
              <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>

          {report.images.length > 0 ? (
            <div className={cn('grid gap-0.5 bg-line', report.images.length > 1 && 'sm:grid-cols-2')}>
              {report.images.map((image, index) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={image.id}
                  src={imageUrl(image.storage_path)}
                  alt={`现场照片 ${index + 1}`}
                  className="h-[280px] w-full bg-paper-deep object-cover"
                />
              ))}
            </div>
          ) : (
            <div className="grid h-[200px] place-items-center bg-paper-deep text-[12px] text-muted">
              无照片
            </div>
          )}

          <div className="px-4 py-3">
            <p className="text-[13px] leading-relaxed text-ink">{report.description || '（提交者未填写描述）'}</p>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <SectionLabel>Location · 位置对照</SectionLabel>
            <span className="mono text-[10px] text-muted-soft">精确 vs 公开模糊</span>
          </div>
          <div className="h-[300px]">
            <ReportMap
              picker={{ lat: report.latitude, lng: report.longitude }}
              privacyCircle={{
                lat: report.public_latitude,
                lng: report.public_longitude,
                radiusM: 90,
              }}
              center={{ lat: report.latitude, lng: report.longitude }}
              zoom={16}
              showControls={false}
              cluster={false}
              ariaLabel="精确位置与公开模糊位置"
            />
          </div>
          <div className="grid gap-3 border-t border-line px-4 py-3 sm:grid-cols-2">
            <div>
              <p className="text-[10.5px] uppercase tracking-[0.08em] text-muted-soft">精确坐标（仅管理端）</p>
              <p className="mono mt-1 text-[11.5px] text-ink">
                {report.latitude.toFixed(6)}, {report.longitude.toFixed(6)}
              </p>
              <p className="mt-0.5 text-[10.5px] text-muted">
                {report.location_source === 'geolocation'
                  ? `浏览器定位${report.location_accuracy_m ? ` · ±${report.location_accuracy_m} 米` : ''}`
                  : '手动选点'}
              </p>
            </div>
            <div>
              <p className="text-[10.5px] uppercase tracking-[0.08em] text-muted-soft">公开坐标（模糊后）</p>
              <p className="mono mt-1 text-[11.5px] text-ink">
                {report.public_latitude.toFixed(6)}, {report.public_longitude.toFixed(6)}
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-[10.5px] text-muted">
                <ShieldCheck className="h-3 w-3" />
                约 90 米网格偏移
              </p>
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <SectionLabel>AI · 模型原始输出</SectionLabel>
            {report.ai?.model_name?.startsWith('seed-') ? (
              <span className="rounded-full bg-paper-deep px-2 py-0.5 text-[9.5px] text-muted">
                演示数据
              </span>
            ) : null}
          </div>

          {report.ai ? (
            <>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <CategoryBadge category={report.ai.category} />
                <span className="mono text-[11px] text-muted">
                  置信度 {(report.ai.confidence * 100).toFixed(0)}%
                </span>
                {!report.ai.available ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-soft px-2 py-0.5 text-[10px] text-amber">
                    <TriangleAlert className="h-2.5 w-2.5" />
                    模型不可用
                  </span>
                ) : null}
              </div>
              <p className="mt-2 text-[12px] leading-relaxed text-ink-soft">{report.ai.reason}</p>
              <p className="mt-2 mono text-[10px] uppercase tracking-[0.08em] text-muted-soft">
                {report.ai.model_name} · {report.ai.model_version} · {formatDateTime(report.ai.created_at)}
              </p>
              <div className="mt-3 rounded-lg bg-paper/70 px-3 py-2 text-[10.5px] leading-relaxed text-muted">
                人工确认类别：
                <span className="ml-1 font-medium text-ink-soft">
                  {report.confirmed_category ? CATEGORIES[report.confirmed_category].label : '尚未确认'}
                </span>
              </div>
            </>
          ) : (
            <p className="mt-2 text-[12px] text-muted">该报告没有 AI 分类记录（提交时模型不可用或未启用）。</p>
          )}


        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <SectionLabel>Duplicates · 疑似重复候选</SectionLabel>
            <Waypoints className="h-3.5 w-3.5 text-rose" />
          </div>

          {report.duplicate_candidates.length === 0 ? (
            <p className="mt-2 text-[12px] text-muted">未发现满足距离、时间与类别条件的候选。</p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {report.duplicate_candidates.map((candidate) => {
                const tier = duplicateTier(candidate.score);
                const isSource = candidate.report_id === report.id;
                return (
                  <li key={candidate.id} className="rounded-xl border border-line p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="mono text-[11px] text-ink">
                          {isSource ? '本报告' : report.public_id} ↔{' '}
                          {candidate.candidate_public_id ?? '—'}
                        </span>
                        <span
                          className="rounded-full px-2 py-0.5 text-[9.5px] font-medium"
                          style={{
                            backgroundColor:
                              tier.key === 'high' ? '#FBE9EE' : tier.key === 'medium' ? '#FBEEE0' : '#EFF1F3',
                            color: tier.key === 'high' ? '#9F1239' : tier.key === 'medium' ? '#B4661A' : '#5B6780',
                          }}
                        >
                          {tier.label} {Math.round(candidate.score * 100)}%
                        </span>
                      </div>
                      <span className="text-[10px] text-muted">
                        {candidate.review_status === 'pending'
                          ? '待判断'
                          : candidate.review_status === 'confirmed'
                            ? '已确认重复'
                            : '已排除'}
                      </span>
                    </div>

                    <div className="mt-2 grid gap-1 sm:grid-cols-3">
                      {candidate.reasons.map((reason) => (
                        <div key={reason.code} className="rounded-md bg-paper/80 px-2 py-1">
                          <p className="text-[9.5px] font-medium uppercase tracking-[0.06em] text-muted-soft">
                            {reason.label}
                          </p>
                          <p className="mt-0.5 text-[10.5px] leading-snug text-ink-soft">{reason.detail}</p>
                        </div>
                      ))}
                    </div>

                    <div className="mt-2 flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={duplicateBusy === candidate.id}
                        onClick={() => void reviewDuplicate(candidate.id, 'confirmed')}
                      >
                        <Check className="h-3 w-3" />
                        确认重复
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={duplicateBusy === candidate.id}
                        onClick={() => void reviewDuplicate(candidate.id, 'dismissed')}
                      >
                        <X className="h-3 w-3" />
                        排除
                      </Button>
                      {candidate.candidate_public_id ? (
                        <Link
                          href={`/admin/reports/${candidate.candidate_public_id}`}
                          className="ml-auto text-[10.5px] text-civic hover:underline"
                        >
                          查看候选报告
                        </Link>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-3 text-[10.5px] leading-relaxed text-muted-soft">
            距离 30 米内、7 天以内、类别相同或相近的报告会列为候选，确认后才算重复。
          </p>
        </Card>
      </div>

      {/* ---------------- 右：操作 ---------------- */}
      <div className="space-y-4 xl:sticky xl:top-6 xl:self-start">
        <Card className="p-4">
          <SectionLabel>Review · 审核操作</SectionLabel>
          <p className="mt-1.5 text-[12px] text-muted">
            当前状态：<span className="font-medium text-ink">{STATUSES[report.status].label}</span>
          </p>

          <div className="mt-3 grid grid-cols-2 gap-1.5">
            {STATUSES[report.status] && allowed.length === 0 ? (
              <p className="col-span-2 text-[11px] text-muted">当前状态没有可用的后续迁移。</p>
            ) : null}
            {allowed.map((status) => {
              const active = targetStatus === status;
              return (
                <button
                  key={status}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTargetStatus(active ? null : status)}
                  className={cn(
                    'rounded-lg border px-2.5 py-2 text-[11.5px] font-medium transition-colors',
                    active
                      ? 'border-transparent text-white'
                      : 'border-line-strong text-ink-soft hover:bg-paper',
                  )}
                  style={active ? { backgroundColor: STATUSES[status].color } : undefined}
                >
                  {STATUSES[status].label}
                </button>
              );
            })}
          </div>

          <label className="mt-3 block text-[11.5px] font-medium text-ink">人工确认类别</label>
          <select
            value={categoryChoice}
            onChange={(event) => setCategoryChoice(event.target.value as Category | 'keep')}
            className="mt-1 h-9 w-full rounded-lg border border-line-strong bg-surface px-2 text-[12px] text-ink focus:border-civic focus:outline-none"
          >
            <option value="keep">
              保持不变（{report.confirmed_category ? CATEGORIES[report.confirmed_category].label : '未确认'}）
            </option>
            {CATEGORY_ORDER.map((item) => (
              <option key={item} value={item}>
                {CATEGORIES[item].label}
              </option>
            ))}
          </select>

          <label className="mt-3 block text-[11.5px] font-medium text-ink">
            处理说明 <span className="text-rose">*</span>
          </label>
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value.slice(0, 500))}
            rows={3}
            placeholder="例如：现场复核确认，已通知养护单位。"
            className="mt-1 w-full resize-none rounded-lg border border-line-strong bg-surface px-2.5 py-2 text-[12px] leading-relaxed focus:border-civic focus:outline-none"
          />

          {statusError ? (
            <p className="mt-2 flex items-start gap-1.5 text-[11px] text-rose">
              <CircleAlert className="mt-0.5 h-3 w-3 shrink-0" />
              {statusError}
            </p>
          ) : null}

          <Button className="mt-3 w-full" onClick={submitStatus} disabled={statusBusy || pending}>
            {statusBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CircleCheck className="h-4 w-4" />}
            {statusBusy ? '正在提交…' : '提交审核结果'}
          </Button>
          <p className="mt-2 text-[10px] leading-relaxed text-muted-soft">
            每次状态变化都会写入 report_status_history，记录操作者、时间与说明。
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <SectionLabel>Priority · CPI 评分</SectionLabel>
            <Gauge className="h-3.5 w-3.5 text-amber" />
          </div>

          <div className="mt-2 flex items-end gap-2">
            <span className="num text-[30px] font-semibold leading-none text-ink">
              {(report.priority?.cpi ?? liveCpi.cpi).toFixed(2)}
            </span>
            <span className="mb-1 rounded-full px-2 py-0.5 text-[10px] font-medium" style={{ backgroundColor: `${bucket.color}18`, color: bucket.color }}>
              {bucket.label}
            </span>
            {report.priority ? (
              <span className="mb-1 ml-auto text-[10px] text-muted-soft">
                {report.priority.updated_by ? '已人工确认' : '系统建议'}
              </span>
            ) : null}
          </div>

          <div className="mt-3 space-y-3">
            {CPI_FACTORS.map((factor) => (
              <div key={factor.key}>
                <div className="flex items-center justify-between">
                  <label htmlFor={factor.key} className="text-[11px] text-ink-soft">
                    {factor.label}
                    <span className="ml-1.5 text-[9.5px] text-muted-soft">
                      {(liveCpi.weights[factor.key] * 100).toFixed(0)}%
                    </span>
                  </label>
                  <span className="mono text-[11px] text-ink">{cpiInput[factor.key].toFixed(1)}</span>
                </div>
                <input
                  id={factor.key}
                  type="range"
                  min={1}
                  max={5}
                  step={0.5}
                  value={cpiInput[factor.key]}
                  onChange={(event) =>
                    setCpiInput((prev) => ({ ...prev, [factor.key]: Number(event.target.value) }))
                  }
                  className="mt-1 w-full accent-[var(--color-civic)]"
                />
              </div>
            ))}
          </div>

          <div className="mt-3 rounded-lg bg-paper/80 px-2.5 py-2">
            <p className="mono text-[10px] leading-relaxed text-ink-soft">
              CPI = {liveCpi.parts.map((part) => `${part.weight.toFixed(2)}×${part.value}`).join(' + ')} ={' '}
              {liveCpi.cpi.toFixed(2)}
            </p>
          </div>

          {suggestion ? (
            <button
              type="button"
              onClick={() => {
                setCpiInput(suggestion.input);
                setCpiReason(`采用系统建议：${suggestion.rationale.join('；')}`);
              }}
              className="mt-2 inline-flex items-center gap-1 text-[10.5px] font-medium text-civic hover:underline"
            >
              <Sparkles className="h-3 w-3" />
              重新采用系统建议值
            </button>
          ) : null}

          <label className="mt-3 block text-[11.5px] font-medium text-ink">评分依据</label>
          <textarea
            value={cpiReason}
            onChange={(event) => setCpiReason(event.target.value.slice(0, 500))}
            rows={3}
            className="mt-1 w-full resize-none rounded-lg border border-line-strong bg-surface px-2.5 py-2 text-[11.5px] leading-relaxed focus:border-civic focus:outline-none"
          />

          {cpiMessage ? (
            <p className="mt-2 text-[11px] text-civic">{cpiMessage}</p>
          ) : null}

          <Button size="sm" variant="secondary" className="mt-2 w-full" onClick={saveCpi} disabled={cpiBusy}>
            {cpiBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            保存评分
          </Button>
        </Card>

        <Card className="p-4">
          <SectionLabel>History · 状态历史</SectionLabel>
          <div className="mt-3">
            <StatusTimeline history={report.history} />
          </div>
        </Card>

        <Card className="p-4">
          <SectionLabel>Meta · 记录信息</SectionLabel>
          <dl className="mt-1 divide-y divide-line/70">
            <KeyValue label="报告编号" value={report.public_id} mono />
            <KeyValue label="提交时间" value={formatDateTime(report.created_at)} />
            <KeyValue label="最近更新" value={<RelativeTime value={report.updated_at} />} />
            <KeyValue label="公开状态" value={report.is_public ? '公开' : '未公开'} />
            <KeyValue label="照片" value={`${report.images.length} 张`} />
            <KeyValue label="疑似重复" value={`${report.duplicate_candidates.length} 条候选`} />
          </dl>
          <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-paper/70 px-2.5 py-2 text-[10.5px] text-muted">
            <Bot className="h-3 w-3" />
            AI 结果仅供参照，正式类别由人工确认
          </div>
        </Card>

        <Alert tone="neutral" className="flex items-start gap-2">
          <History className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <p className="text-[10.5px] leading-relaxed">
            审核完成前，报告不会出现在公开地图；确认后会自动公开隐私模糊坐标。
          </p>
        </Alert>

        <Card className="border-rose/25 p-4">
          <div className="flex items-center justify-between">
            <SectionLabel>Danger · 数据保留</SectionLabel>
            <Trash2 className="h-3.5 w-3.5 text-rose" />
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
            删除会一并移除照片、评分与处理记录，且不可恢复。
          </p>

          {!deleteOpen ? (
            <Button
              size="sm"
              variant="ghost"
              className="mt-2 w-full text-rose hover:bg-rose-soft"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="h-3.5 w-3.5" />
              删除这条报告
            </Button>
          ) : (
            <div className="mt-2 space-y-2">
              <input
                value={deleteReason}
                onChange={(event) => setDeleteReason(event.target.value.slice(0, 200))}
                placeholder="删除原因（写入留痕，例如：测试数据 / 重复提交）"
                className="h-9 w-full rounded-lg border border-line-strong bg-surface px-2.5 text-[11.5px] focus:border-rose focus:outline-none"
              />
              {deleteError ? (
                <p className="flex items-start gap-1.5 text-[10.5px] text-rose">
                  <CircleAlert className="mt-0.5 h-3 w-3 shrink-0" />
                  {deleteError}
                </p>
              ) : null}
              <div className="flex gap-2">
                <Button
                  size="sm"
                  className="flex-1 bg-rose hover:bg-[#831030]"
                  onClick={removeReport}
                  disabled={deleting}
                >
                  {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                  {deleting ? '正在删除…' : '确认删除'}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setDeleteOpen(false);
                    setDeleteReason('');
                    setDeleteError(null);
                  }}
                  disabled={deleting}
                >
                  取消
                </Button>
              </div>
            </div>
          )}
        </Card>

        <p className="flex items-center gap-1 text-[10px] text-muted-soft">
          <MapPin className="h-3 w-3" />
          所有变更实时写入本地数据文件，请勿重复提交
        </p>
      </div>
    </div>
  );
}


