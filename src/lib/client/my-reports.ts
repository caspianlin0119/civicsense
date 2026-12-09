'use client';

import type { Category } from '@/lib/types';

/**
 * 轻量居民标识：不注册账号，只在本机浏览器记录自己提交过的报告编号。
 * 这满足计划书里「匿名 / 轻量用户标识」的 MVP 范围，同时不收集任何个人信息。
 */

const STORAGE_KEY = 'civicsense.my-reports.v1';
const MAX_ENTRIES = 40;

export interface MyReportEntry {
  public_id: string;
  created_at: string;
  category: Category;
}

function isEntry(value: unknown): value is MyReportEntry {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.public_id === 'string' &&
    typeof entry.created_at === 'string' &&
    typeof entry.category === 'string'
  );
}

export function readMyReports(): MyReportEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isEntry).slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

function write(entries: MyReportEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
  } catch {
    /* 隐私模式下写入可能失败，忽略即可 */
  }
}

export function rememberReport(entry: MyReportEntry): void {
  const existing = readMyReports().filter((item) => item.public_id !== entry.public_id);
  write([entry, ...existing]);
}

export function forgetReport(publicId: string): void {
  write(readMyReports().filter((item) => item.public_id !== publicId));
}

export function clearMyReports(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
