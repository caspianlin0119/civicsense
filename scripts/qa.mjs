/**
 * QA 截图与关键流程验证脚本（本地开发用）
 * 用法: node scripts/qa.mjs [baseUrl]
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const BASE = process.argv[2] ?? 'http://127.0.0.1:3100';
const OUT = path.resolve('qa');
const CHROME =
  process.env.CHROME_PATH ?? 'C:/Users/90543/AppData/Local/Google/Chrome/Application/chrome.exe';

const consoleErrors = [];

async function main() {
  await fs.mkdir(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--font-render-hinting=none'],
    defaultViewport: { width: 1440, height: 1000, deviceScaleFactor: 1 },
  });

  const page = await browser.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`[console] ${msg.text()}`);
  });
  page.on('pageerror', (err) => consoleErrors.push(`[pageerror] ${err.message}`));
  page.on('requestfailed', (req) => {
    const url = req.url();
    if (url.includes('tile.openstreetmap')) return;
    // Next.js 预取请求在页面跳转时被取消属于正常现象
    if (url.includes('_rsc=') && req.failure()?.errorText?.includes('ERR_ABORTED')) return;
    // 地图瓦片在页面跳转/视口变化时被取消同样正常
    if (/tile\.|autonavi|arcgisonline/.test(url) && req.failure()?.errorText?.includes('ERR_ABORTED')) return;
    consoleErrors.push(`[requestfailed] ${url} :: ${req.failure()?.errorText}`);
  });

  async function shot(name, { fullPage = true, wait = 1200 } = {}) {
    await new Promise((resolve) => setTimeout(resolve, wait));
    await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage });
    console.log(`shot ${name}`);
  }

  // 1. 首页
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle2', timeout: 60000 });
  await shot('01-home-full', { wait: 1800 });

  // 2. 地图页
  await page.goto(`${BASE}/map`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await shot('02-map', { fullPage: false, wait: 6000 });

  // 3. 提交页
  await page.goto(`${BASE}/report/new`, { waitUntil: 'networkidle2', timeout: 60000 });
  await shot('03-report-new');

  // 4. 报告详情
  const detailId = await page.evaluate(async (base) => {
    const res = await fetch(`${base}/api/reports?limit=1&sort=recent`);
    const data = await res.json();
    return data.points?.[0]?.public_id ?? null;
  }, BASE);
  if (detailId) {
    await page.goto(`${BASE}/reports/${detailId}`, { waitUntil: 'networkidle2', timeout: 60000 });
    await shot('04-report-detail');
  }

  // 5. 登录页
  await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle2', timeout: 60000 });
  await shot('05-admin-login', { fullPage: false });

  // 6. 登录（直接调用接口，避免依赖表单 hydration 时机）
  const email = process.env.ADMIN_EMAIL ?? 'admin@civicsense.local';
  const password = process.env.ADMIN_PASSWORD ?? 'CivicSense2026';
  await page.goto(`${BASE}/admin/login`, { waitUntil: 'networkidle2' });
  await page.evaluate(
    async (base, mail, pwd) => {
      await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: mail, password: pwd }),
      });
    },
    BASE,
    email,
    password,
  );
  await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle2' });
  await shot('06-admin-dashboard', { wait: 1600 });

  // 7. 报告审核列表
  await page.goto(`${BASE}/admin/reports`, { waitUntil: 'networkidle2' });
  await shot('07-admin-reports', { wait: 1000 });

  // 8. 单条审核
  const adminId = await page.evaluate(async (base) => {
    const res = await fetch(`${base}/api/reports?limit=30`);
    const data = await res.json();
    return data.points?.[0]?.public_id ?? null;
  }, BASE);
  if (adminId) {
    await page.goto(`${BASE}/admin/reports/${adminId}`, { waitUntil: 'networkidle2' });
    await shot('08-admin-review', { wait: 1600 });
  }

  // 9. 分析页
  await page.goto(`${BASE}/admin/analytics`, { waitUntil: 'networkidle2' });
  await shot('09-admin-analytics', { wait: 1800 });

  // 10. 移动端
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle2' });
  await shot('10-mobile-home', { fullPage: false, wait: 1200 });
  await page.goto(`${BASE}/map`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await shot('11-mobile-map', { fullPage: false, wait: 6000 });

  await browser.close();

  if (consoleErrors.length) {
    console.log('\n--- browser errors ---');
    for (const line of consoleErrors.slice(0, 30)) console.log(line);
  } else {
    console.log('\nno browser errors');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

