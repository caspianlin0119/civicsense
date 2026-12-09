/**
 * 管理端页面截图：报告列表（含导出按钮）与审核工作台（含数据保留区块）
 * 用法: node scripts/qa-admin.mjs [baseUrl]
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const BASE = process.argv[2] ?? 'http://127.0.0.1:3100';
const OUT = path.resolve('qa');
const CHROME =
  process.env.CHROME_PATH ?? 'C:/Users/90543/AppData/Local/Google/Chrome/Application/chrome.exe';

async function main() {
  await fs.mkdir(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu'],
    defaultViewport: { width: 1440, height: 1000, deviceScaleFactor: 1 },
  });
  const page = await browser.newPage();

  await page.goto(`${BASE}/admin/login`, { waitUntil: 'networkidle2' });
  await page.evaluate(async (base) => {
    await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@civicsense.local', password: 'CivicSense2026' }),
    });
  }, BASE);

  await page.goto(`${BASE}/admin/reports`, { waitUntil: 'networkidle2' });
  await new Promise((resolve) => setTimeout(resolve, 1200));
  await page.screenshot({ path: path.join(OUT, '07-admin-reports.png'), fullPage: true });
  console.log('shot 07-admin-reports');

  // 找一条有照片的报告用于审核台截图
  const targetId = await page.evaluate(async (base) => {
    const res = await fetch(`${base}/api/reports?limit=40`);
    const data = await res.json();
    const withPhoto = (data.points ?? []).find((point) => point.thumbnail);
    return withPhoto?.public_id ?? data.points?.[0]?.public_id ?? null;
  }, BASE);

  if (targetId) {
    await page.goto(`${BASE}/admin/reports/${targetId}`, { waitUntil: 'networkidle2' });
    await new Promise((resolve) => setTimeout(resolve, 1800));
    await page.screenshot({ path: path.join(OUT, '08-admin-review.png'), fullPage: true });
    console.log('shot 08-admin-review', targetId);
  }

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
