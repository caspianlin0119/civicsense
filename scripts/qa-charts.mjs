/**
 * 仅重拍管理端图表页面，用于确认图表尺寸修复
 * 用法: node scripts/qa-charts.mjs [baseUrl]
 */
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const BASE = process.argv[2] ?? 'http://127.0.0.1:3100';
const OUT = path.resolve('qa');
const CHROME =
  process.env.CHROME_PATH ?? 'C:/Users/90543/AppData/Local/Google/Chrome/Application/chrome.exe';

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--disable-gpu'],
  defaultViewport: { width: 1440, height: 1000 },
});
const page = await browser.newPage();

await page.goto(`${BASE}/admin/login`, { waitUntil: 'networkidle2' });
await page.type('#email', 'admin@civicsense.local');
await page.type('#password', 'CivicSense2026');
await Promise.all([
  page.waitForNavigation({ waitUntil: 'networkidle2' }).catch(() => null),
  page.click('button[type="submit"]'),
]);

await page.goto(`${BASE}/admin/analytics`, { waitUntil: 'networkidle2' });
await new Promise((resolve) => setTimeout(resolve, 1800));
await page.screenshot({ path: path.join(OUT, '09-admin-analytics.png'), fullPage: true });
console.log('shot 09-admin-analytics');

await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle2' });
await new Promise((resolve) => setTimeout(resolve, 1800));
await page.screenshot({ path: path.join(OUT, '06-admin-dashboard.png'), fullPage: true });
console.log('shot 06-admin-dashboard');

await browser.close();
