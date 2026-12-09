/**
 * CSV 生成工具（仅用于管理端导出）
 * 关注两件事：正确转义、防止 Excel 公式注入。
 */

const FORMULA_PREFIX = /^[=+\-@\t]/;

/** 把一个单元格转成 CSV 安全形式（始终加引号） */
export function toCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  let text = String(value).replace(/\r?\n/g, ' ').replace(/"/g, '""');
  // 以 = + - @ 开头的内容会被 Excel 当作公式执行，加前导单引号使其成为纯文本
  if (FORMULA_PREFIX.test(text)) text = `'${text}`;
  return `"${text}"`;
}

/** 生成带 UTF-8 BOM 的 CSV 文本（Excel 打开中文不乱码） */
export function toCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(toCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(toCsvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
