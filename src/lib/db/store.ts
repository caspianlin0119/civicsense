import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import type { Database } from '../types';
import { AppError } from '../errors';
import { createSeedDatabase } from './seed';

/**
 * 本地 JSON 存储层
 * -----------------
 * 首版目标：零外部依赖即可完整运行（不需 Supabase 项目、不需 Postgres）。
 * - 每次读取都回到磁盘，避免 Next.js 多份路由打包各自缓存导致读到旧数据
 * - 写入使用「唯一临时文件 + rename」保证原子性，进程崩溃不会留下半个 JSON
 * - 所有写操作在进程内串行化
 *
 * **只读降级**：Vercel、只读容器等环境下文件系统不可写，此时自动退化为
 * 「内存演示数据」——浏览、地图、统计照常可用，写操作返回明确的只读提示。
 * 生产环境请按 docs/schema.sql 迁移到 PostgreSQL + RLS。
 */

const DATA_DIR = process.env.CIVICSENSE_DATA_DIR
  ? path.resolve(process.env.CIVICSENSE_DATA_DIR)
  : path.join(process.cwd(), '.data');

const DB_FILE = path.join(DATA_DIR, 'db.json');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

let writeQueue: Promise<unknown> = Promise.resolve();
let seedPromise: Promise<void> | null = null;
let memoryDb: Database | null = null;
let readOnly = false;

export function dataPaths() {
  return { dataDir: DATA_DIR, dbFile: DB_FILE, uploadDir: UPLOAD_DIR, readOnly };
}

/** 文件系统不可写的常见错误（只读挂载、无权限、路径冲突） */
function isReadOnlyFsError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return code === 'EROFS' || code === 'EACCES' || code === 'EPERM' || code === 'ENOTDIR';
}

async function ensureDirs(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
}

async function writeDb(db: Database): Promise<void> {
  await ensureDirs();
  const tmp = `${DB_FILE}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  await fs.writeFile(tmp, `${JSON.stringify(db, null, 2)}\n`, 'utf8');
  try {
    await fs.rename(tmp, DB_FILE);
  } catch (error) {
    await fs.rm(tmp, { force: true }).catch(() => undefined);
    throw error;
  }
}

function enterReadOnlyMode(): void {
  readOnly = true;
  memoryDb = createSeedDatabase();
}

/** 只初始化一次：文件不存在时写入确定性种子数据；不可写时退化为内存模式 */
async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      try {
        await ensureDirs();
        try {
          await fs.access(DB_FILE);
        } catch {
          await writeDb(createSeedDatabase());
        }
      } catch (error) {
        if (!isReadOnlyFsError(error)) throw error;
        console.warn('[civicsense] 数据目录不可写，已切换到只读演示模式（内存数据）');
        enterReadOnlyMode();
      }
    })().catch((error) => {
      seedPromise = null;
      throw error;
    });
  }
  return seedPromise;
}

function parseDb(raw: string): Database {
  const parsed = JSON.parse(raw) as Database;
  if (!parsed || !Array.isArray(parsed.reports) || !Array.isArray(parsed.report_images)) {
    throw new Error('数据库结构异常');
  }
  return parsed;
}

export async function loadDb(): Promise<Database> {
  await ensureSeeded();
  if (readOnly && memoryDb) return memoryDb;

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const raw = await fs.readFile(DB_FILE, 'utf8');
      return parseDb(raw);
    } catch (error) {
      lastError = error;
      const code = (error as NodeJS.ErrnoException).code;
      // 另一个写入者正在 rename 的极短窗口：稍等重试
      if (code === 'ENOENT') {
        await new Promise((resolve) => setTimeout(resolve, 40));
        continue;
      }
      if (isReadOnlyFsError(error)) {
        enterReadOnlyMode();
        return memoryDb as Database;
      }
      break;
    }
  }

  const code = (lastError as NodeJS.ErrnoException | undefined)?.code;
  if (code && code !== 'ENOENT') throw lastError;

  // 文件缺失或损坏：备份后重建，保证演示环境不会直接崩溃
  try {
    await fs.copyFile(DB_FILE, `${DB_FILE}.corrupt-${Date.now()}`);
  } catch {
    /* 文件不存在时不备份 */
  }
  const seeded = createSeedDatabase();
  try {
    await writeDb(seeded);
  } catch (error) {
    if (!isReadOnlyFsError(error)) throw error;
    readOnly = true;
    memoryDb = seeded;
  }
  return seeded;
}

export const READ_ONLY_MESSAGE =
  '当前是只读演示站点：数据不会被保存。要启用提交与审核，请按 README 部署自己的实例（本地存储或 Supabase）。';

/**
 * 只读模式判定，供页面展示提示。
 * 除了文件系统不可写，也支持用环境变量显式开启：
 * 例如 Render / Railway 的磁盘是「可写但重启即丢」，这种情况下必须强制只读，
 * 否则用户提交的报告会在下次部署后无声消失。
 */
export async function isReadOnlyMode(): Promise<boolean> {
  if (process.env.CIVICSENSE_READ_ONLY === '1') return true;
  await ensureSeeded();
  return readOnly;
}

/** 串行化的读-改-写事务 */
export function mutateDb<T>(mutator: (db: Database) => T | Promise<T>): Promise<T> {
  const run = async (): Promise<T> => {
    const db = await loadDb();
    if (readOnly) throw new AppError(READ_ONLY_MESSAGE, 503, 'read_only');
    const result = await mutator(db);
    await writeDb(db);
    return result;
  };
  const next = writeQueue.then(run, run);
  writeQueue = next.catch(() => undefined);
  return next;
}

export async function resetDb(): Promise<Database> {
  const seeded = createSeedDatabase();
  if (readOnly) {
    memoryDb = seeded;
    return seeded;
  }
  await writeDb(seeded);
  return seeded;
}

