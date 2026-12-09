/**
 * 重置本地演示数据：删除 .data 目录（数据库 + 已上传图片）。
 * 下一次请求会重新生成确定性的种子数据。
 *
 * 用法: npm run db:reset
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const dir = path.join(process.cwd(), '.data');

try {
  await fs.rm(dir, { recursive: true, force: true });
  console.log(`已删除 ${dir}`);
  console.log('下一次访问会自动重新生成演示数据（46 条报告 / 41 张演示图片）。');
} catch (error) {
  console.error('重置失败:', error);
  process.exit(1);
}
