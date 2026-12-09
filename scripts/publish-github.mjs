/**
 * 把当前仓库发布到 GitHub（创建仓库 + 推送 main）
 *
 * 用法：
 *   GITHUB_TOKEN=ghp_xxx node scripts/publish-github.mjs [仓库名] [--private]
 *
 * 说明：
 *   - 令牌需要 `repo` 权限；仓库里包含 .github/workflows，因此还需要 `workflow` 权限
 *   - 令牌只用于本次推送的 HTTP 头，不写进 .git/config，也不会打印到日志
 *   - 仓库默认公开（public），加 --private 则为私有
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN ?? '';
const repoName = (process.argv[2] ?? 'civicsense').replace(/[^a-zA-Z0-9._-]/g, '-');
const isPrivate = process.argv.includes('--private');

const GIT_CANDIDATES = [
  process.env.GIT_BIN,
  'D:/devtools/git/cmd/git.exe',
  'git',
].filter(Boolean);

function git(args, options = {}) {
  let lastError;
  for (const bin of GIT_CANDIDATES) {
    try {
      return execFileSync(bin, args, { encoding: 'utf8', stdio: options.stdio ?? 'pipe' }).trim();
    } catch (error) {
      lastError = error;
      if (error?.code === 'ENOENT') continue;
      throw error;
    }
  }
  throw lastError ?? new Error('找不到 git');
}

async function api(method, route, body) {
  const response = await fetch(`https://api.github.com${route}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'civicsense-publish',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text.slice(0, 200) };
  }
  return { ok: response.ok, status: response.status, data };
}

async function main() {
  if (!token) {
    console.error('缺少 GITHUB_TOKEN。请创建一个带 repo + workflow 权限的 Personal Access Token 后重试。');
    process.exit(1);
  }
  if (!fs.existsSync(path.resolve('.git'))) {
    console.error('当前目录不是 git 仓库，请先执行 git init 并提交。');
    process.exit(1);
  }

  const me = await api('GET', '/user');
  if (!me.ok) {
    console.error(`令牌无效或权限不足（HTTP ${me.status}）：${me.data?.message ?? ''}`);
    process.exit(1);
  }
  const owner = me.data.login;
  console.log(`账号：${owner}`);

  const created = await api('POST', '/user/repos', {
    name: repoName,
    description: 'CivicSense — 社区公共设施问题地图（拍照上报、地图可视化、审核与分析）',
    homepage: `https://${owner}.github.io/${repoName}/`,
    private: isPrivate,
    has_issues: true,
    has_wiki: false,
    has_projects: false,
    auto_init: false,
  });

  if (created.ok) {
    console.log(`已创建仓库：${created.data.html_url}`);
  } else if (created.status === 422) {
    console.log(`仓库 ${owner}/${repoName} 已存在，将直接推送`);
  } else {
    console.error(`创建仓库失败（HTTP ${created.status}）：${created.data?.message ?? ''}`);
    process.exit(1);
  }

  const remote = `https://github.com/${owner}/${repoName}.git`;
  const authHeader = `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}`;

  try {
    git(['remote', 'remove', 'origin']);
  } catch {
    /* 没有 origin 时忽略 */
  }
  git(['remote', 'add', 'origin', remote]);

  console.log('正在推送 main …');
  git(
    [
      '-c',
      'credential.helper=',
      '-c',
      `http.https://github.com/.extraheader=${authHeader}`,
      'push',
      '-u',
      'origin',
      'HEAD:main',
    ],
    { stdio: 'inherit' },
  );

  console.log(`\n完成：https://github.com/${owner}/${repoName}`);
  console.log('下一步：在 Vercel 里 Import 这个仓库即可获得一个公开可访问的演示站点（只读模式）。');
}

main().catch((error) => {
  console.error('发布失败：', error?.message ?? error);
  process.exit(1);
});
