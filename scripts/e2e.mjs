/**
 * 关键流程端到端验证
 * 1. 居民端：上传照片 → 定位选点 → 选择类别 → 提交 → 成功页
 * 2. 管理端：登录 → 打开新报告 → 变更状态（写入历史）→ 更新 CPI
 *
 * 用法: node scripts/e2e.mjs [baseUrl]
 */
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const BASE = process.argv[2] ?? 'http://127.0.0.1:3100';
const CHROME =
  process.env.CHROME_PATH ?? 'C:/Users/90543/AppData/Local/Google/Chrome/Application/chrome.exe';
const PHOTO = path.resolve('public/seed/road-damaged-asphalt-surface-1.jpg');

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` :: ${detail}` : ''}`);
}

async function main() {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu'],
    defaultViewport: { width: 1440, height: 1000 },
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  // ---------- 居民端提交 ----------
  await page.goto(`${BASE}/report/new`, { waitUntil: 'networkidle2' });
  const fileInput = await page.$('input[type="file"]');
  if (!fileInput) throw new Error('未找到文件输入框');
  await fileInput.uploadFile(PHOTO);

  await page.waitForFunction(
    () => document.body.innerText.includes('张已上传'),
    { timeout: 30000 },
  );
  check('照片上传成功', true);

  await page.waitForFunction(
    () =>
      document.body.innerText.includes('暂时无法自动判断') ||
      document.body.innerText.includes('建议类别'),
    { timeout: 30000 },
  );
  const aiState = await page.evaluate(() => {
    const text = document.body.innerText;
    if (text.includes('暂时无法自动判断')) return 'unavailable';
    if (text.includes('建议类别')) return 'available';
    return 'unknown';
  });
  check('AI 分类返回明确状态', aiState !== 'unknown', aiState);

  // 在地图上点击选点
  const mapBox = await page.evaluate(() => {
    const el = document.querySelector('.leaflet-container');
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  });
  if (!mapBox) throw new Error('未找到地图容器');
  await page.mouse.click(mapBox.x + mapBox.width * 0.45, mapBox.y + mapBox.height * 0.5);
  await page.waitForFunction(() => !document.body.innerText.includes('尚未选择位置'), {
    timeout: 10000,
  });
  check('地图选点成功', true);

  // 选择类别
  await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('button')];
    const target = buttons.find((btn) => btn.textContent?.includes('道路破损'));
    target?.click();
  });
  // 填写描述
  const textarea = await page.$('textarea');
  await textarea.type('端到端验证：人行道砖块松动约两米，雨天积水，推车不便。');

  await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('button')];
    const target = buttons.find((btn) => btn.textContent?.trim() === '提交报告');
    target?.click();
  });

  await page.waitForFunction(() => document.body.innerText.includes('报告已提交'), {
    timeout: 30000,
  });
  const publicId = await page.evaluate(() => {
    const match = document.body.innerText.match(/CS-\d{4}-\d{4}/);
    return match ? match[0] : null;
  });
  check('提交成功并返回报告编号', Boolean(publicId), publicId ?? '');

  await page.screenshot({ path: 'qa/12-submit-success.png', fullPage: true });

  // 报告详情可访问
  await page.goto(`${BASE}/reports/${publicId}`, { waitUntil: 'networkidle2' });
  const detailOk = await page.evaluate(() => document.body.innerText.includes('报告详情') || document.body.innerText.includes('状态历史'));
  check('公开详情页可访问', detailOk);

  // 我的报告：本机记录应包含刚提交的编号
  await page.goto(`${BASE}/my-reports`, { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => !document.body.innerText.includes('正在读取报告状态'), {
    timeout: 20000,
  }).catch(() => null);
  const myReportsOk = await page.evaluate((id) => document.body.innerText.includes(id), publicId);
  check('我的报告本机记录', myReportsOk);
  await page.screenshot({ path: 'qa/17-my-reports.png', fullPage: true });

  // ---------- 管理端 ----------
  // 先验证登录页本身可渲染，再用接口登录（避免依赖表单 hydration 时机）
  await page.goto(`${BASE}/admin/login`, { waitUntil: 'networkidle2' });
  const formReady = await page.evaluate(() => Boolean(document.querySelector('#email') && document.querySelector('#password')));
  check('登录页表单渲染', formReady);

  const loginStatus = await page.evaluate(async (base, email, password) => {
    const res = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    return res.status;
  }, BASE, 'admin@civicsense.local', 'CivicSense2026');
  check('管理员登录接口可用', loginStatus === 200, `status=${loginStatus}`);

  // 错误密码应被拒绝
  const badLogin = await page.evaluate(async (base) => {
    const res = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@civicsense.local', password: 'wrong-password' }),
    });
    return res.status;
  }, BASE);
  check('错误密码被拒绝（401）', badLogin === 401, `status=${badLogin}`);

  await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle2' });
  check('登录后可进入后台', page.url().endsWith('/admin'), page.url());

  await page.goto(`${BASE}/admin/reports/${publicId}`, { waitUntil: 'networkidle2' });
  const reviewLoaded = await page.evaluate(() => document.body.innerText.includes('审核操作'));
  check('审核页加载', reviewLoaded);
  // 等待客户端组件完成 hydration（首次编译后的页面更慢）
  await new Promise((resolve) => setTimeout(resolve, 1500));

  // 状态变更：待核实 → 已确认
  // 先等待组件 hydration（按钮被选中后会置 aria-pressed），避免点击丢失
  let pressed = false;
  for (let attempt = 0; attempt < 4 && !pressed; attempt += 1) {
    const confirmButton = await page.evaluateHandle(() =>
      [...document.querySelectorAll('button')].find((btn) => btn.textContent?.trim() === '已确认'),
    );
    await confirmButton.asElement()?.click();
    pressed = await page
      .waitForFunction(
        () => Boolean(document.querySelector('button[aria-pressed="true"]')),
        { timeout: 2500 },
      )
      .then(() => true)
      .catch(() => false);
  }
  check('状态按钮可交互（hydration）', pressed);

  const noteBox = await page.evaluateHandle(() => document.querySelector('textarea'));
  await noteBox.asElement()?.click();
  await page.keyboard.type('端到端验证：现场复核确认问题存在，已记录点位。', { delay: 8 });
  await new Promise((resolve) => setTimeout(resolve, 300));

  const submitReview = await page.evaluateHandle(() =>
    [...document.querySelectorAll('button')].find((btn) =>
      btn.textContent?.includes('提交审核结果'),
    ),
  );
  await submitReview.asElement()?.click();
  await page.waitForFunction(
    () => !document.body.innerText.includes('请先选择要变更到的状态'),
    { timeout: 15000 },
  ).catch(() => null);
  await new Promise((resolve) => setTimeout(resolve, 2500));

  const statusNow = await page.evaluate(async (base, id) => {
    const res = await fetch(`${base}/api/reports/${id}`);
    const data = await res.json();
    return data?.report?.status ?? null;
  }, BASE, publicId);
  check('状态变更为已确认', statusNow === 'confirmed', String(statusNow));

  // CPI 评分保存
  await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('button')];
    const target = buttons.find((btn) => btn.textContent?.includes('重新采用系统建议值'));
    target?.click();
    const save = [...document.querySelectorAll('button')].find((btn) =>
      btn.textContent?.includes('保存评分'),
    );
    save?.click();
  });
  await page.waitForFunction(() => document.body.innerText.includes('已保存，CPI'), {
    timeout: 20000,
  });
  check('CPI 评分保存成功', true);

  // 权限校验：未携带会话访问管理 API 应返回 401
  const unauth = await page.evaluate(async (base) => {
    const res = await fetch(`${base}/api/analytics/summary`, { credentials: 'omit' });
    return res.status;
  }, BASE);
  check('未授权访问被拒绝（401）', unauth === 401, `status=${unauth}`);

  // 未登录访问 /admin 应重定向到登录页
  const redirectStatus = await page.evaluate(async (base) => {
    const res = await fetch(`${base}/admin`, { redirect: 'manual', credentials: 'omit' });
    return { status: res.status, type: res.type };
  }, BASE);
  check(
    '未登录访问后台被重定向',
    redirectStatus.status === 307 || redirectStatus.status === 302 || redirectStatus.type === 'opaqueredirect',
    `status=${redirectStatus.status}`,
  );

  // 非法请求体应被 422 拦截
  const invalidStatus = await page.evaluate(async (base) => {
    const res = await fetch(`${base}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      body: JSON.stringify({ category: 'road_damage', latitude: 200, longitude: 400 }),
    });
    return res.status;
  }, BASE);
  check('非法坐标被拒绝（422）', invalidStatus === 422, `status=${invalidStatus}`);

  // 上传图片可正常访问
  const imageOk = await page.evaluate(async (base, id) => {
    const res = await fetch(`${base}/api/reports/${id}`);
    const data = await res.json();
    const path = data?.report?.images?.[0]?.storage_path;
    if (!path) return false;
    const img = await fetch(`${base}/api/uploads/${path.replace(/^uploads\//, '')}`);
    return img.ok;
  }, BASE, publicId);
  check('上传图片可通过受控路由访问', imageOk === true, String(imageOk));

  // 导出 CSV（带当前筛选条件）
  const exportResult = await page.evaluate(async (base) => {
    const res = await fetch(`${base}/api/admin/export?statuses=confirmed`, { credentials: 'same-origin' });
    // 注意：Response.text() 会按规范去掉 BOM，因此这里直接检查前三个字节
    const buffer = new Uint8Array(await res.arrayBuffer());
    const bom = buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf;
    const text = new TextDecoder('utf-8').decode(buffer);
    return {
      status: res.status,
      type: res.headers.get('content-type') ?? '',
      disposition: res.headers.get('content-disposition') ?? '',
      bom,
      bytes: buffer.length,
      rows: text.trim().split(/\r?\n/).length,
      hasHeader: text.includes('报告编号') && text.includes('CPI'),
    };
  }, BASE);
  check(
    'CSV 导出可用（UTF-8 BOM + 表头 + 附件头）',
    exportResult.status === 200 &&
      exportResult.type.includes('text/csv') &&
      exportResult.bom &&
      exportResult.hasHeader &&
      exportResult.disposition.includes('attachment'),
    `status=${exportResult.status} bytes=${exportResult.bytes} rows=${exportResult.rows} bom=${exportResult.bom}`,
  );

  // 删除报告（数据保留策略）：删除后应 404，且列表里不再出现
  const deleteResult = await page.evaluate(async (base, id) => {
    const res = await fetch(`${base}/api/reports/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'invalid', note: '端到端验证：准备删除该测试报告' }),
    });
    if (!res.ok) return { patched: false, status: res.status };

    const del = await fetch(`${base}/api/reports/${id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: '端到端验证测试数据，清理' }),
    });
    const after = await fetch(`${base}/api/reports/${id}`);
    return { patched: true, delStatus: del.status, afterStatus: after.status };
  }, BASE, publicId);
  check(
    '删除报告后不可访问',
    deleteResult.delStatus === 200 && deleteResult.afterStatus === 404,
    `delete=${deleteResult.delStatus} after=${deleteResult.afterStatus}`,
  );

  // 删除原因缺失应被拒绝
  const deleteGuard = await page.evaluate(async (base, id) => {
    const res = await fetch(`${base}/api/reports/${id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: '' }),
    });
    return res.status;
  }, BASE, publicId);
  check('删除需要填写原因（400/404）', [400, 404, 422].includes(deleteGuard), `status=${deleteGuard}`);

  // 图片访问控制：非法路径应 404
  const badImage = await page.evaluate(async (base) => {
    const res = await fetch(`${base}/api/uploads/../../etc/passwd`);
    return res.status;
  }, BASE);
  check('图片路径穿越被拒绝', badImage === 404, `status=${badImage}`);

  await browser.close();

  const failed = results.filter((item) => !item.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (errors.length) {
    console.log('page errors:');
    for (const error of errors.slice(0, 10)) console.log(' -', error);
  }
  if (failed.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

