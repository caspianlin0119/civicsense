/**
 * 运行模式与资源路径
 * ------------------
 * 静态导出（GitHub Pages）时没有 Node 服务端：
 *   - 页面在构建时生成，数据是构建时的快照
 *   - 地图筛选改为浏览器内本地过滤
 *   - 提交与管理后台不可用（导航里隐藏）
 */

export const IS_STATIC_DEMO = process.env.NEXT_PUBLIC_STATIC_DEMO === '1';

/** GitHub Pages 项目站点部署在子路径下，例如 /civicsense */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

/** 给 public 目录下的静态资源加上 basePath */
export function assetPath(pathname: string): string {
  if (!pathname) return pathname;
  if (/^https?:\/\//.test(pathname)) return pathname;
  if (!BASE_PATH) return pathname;
  return pathname.startsWith('/') ? `${BASE_PATH}${pathname}` : `${BASE_PATH}/${pathname}`;
}
