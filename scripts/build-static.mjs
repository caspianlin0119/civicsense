/**
 * 构建静态站点（用于 GitHub Pages）
 * ---------------------------------
 * 静态托管没有 Node 服务端，因此构建时：
 *   1. 暂时移出 src/app/api 与 src/app/admin（Route Handler / cookies 无法静态导出）
 *   2. 把公开页面的 force-dynamic 改成 auto（导出模式不允许强制动态）
 *   3. 以 STATIC_EXPORT=1 运行 next build，产物在 out/
 *   4. 无论成功失败都恢复源码
 *
 * 用法：node scripts/build-static.mjs [--base-path=/civicsense]
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const backupDir = path.join(root, '.static-bak');
const basePathArg = process.argv.find((arg) => arg.startsWith('--base-path='));
const basePath = basePathArg ? basePathArg.split('=')[1] : '/civicsense';

const MOVED = [
  { from: 'src/app/api', to: '.static-bak/api' },
  { from: 'src/app/admin', to: '.static-bak/admin' },
];

const PATCHED = [
  'src/app/(public)/page.tsx',
  'src/app/(public)/map/page.tsx',
  'src/app/(public)/reports/[id]/page.tsx',
  'src/app/(public)/report/new/page.tsx',
];

async function pathExists(target) {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const restore = [];

  // 1. 备份并移出不能静态导出的目录
  for (const item of MOVED) {
    const from = path.join(root, item.from);
    const to = path.join(root, item.to);
    if (!(await pathExists(from))) continue;
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.rename(from, to);
    restore.push(() => fs.rename(to, from));
    console.log(`移出 ${item.from}`);
  }

  // 2. 备份并改写 force-dynamic
  for (const file of PATCHED) {
    const full = path.join(root, file);
    const original = await fs.readFile(full, 'utf8');
    if (!original.includes("export const dynamic = 'force-dynamic';")) continue;
    const patched = original.replace(
      "export const dynamic = 'force-dynamic';",
      "export const dynamic = 'auto';",
    );
    await fs.writeFile(full, patched, 'utf8');
    restore.push(() => fs.writeFile(full, original, 'utf8'));
    console.log(`改写 ${file}`);
  }

  try {
    console.log(`\n开始静态构建（basePath=${basePath}）…\n`);
    execFileSync(process.execPath, [path.join(root, 'node_modules/next/dist/bin/next'), 'build'], {
      cwd: root,
      stdio: 'inherit',
      env: {
        ...process.env,
        STATIC_EXPORT: '1',
        NEXT_PUBLIC_STATIC_DEMO: '1',
        NEXT_PUBLIC_BASE_PATH: basePath,
        NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL ?? `https://caspianlin0119.github.io${basePath}`,
      },
    });
    console.log('\n静态构建完成，产物在 out/');
  } finally {
    // 3. 逆序恢复
    for (const undo of restore.reverse()) {
      await undo();
    }
    await fs.rm(backupDir, { recursive: true, force: true });
    console.log('源码已恢复');
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
