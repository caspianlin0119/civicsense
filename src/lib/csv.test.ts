import { describe, expect, it } from 'vitest';
import { toCsv, toCsvCell } from './csv';

describe('toCsvCell', () => {
  it('always quotes and escapes double quotes', () => {
    expect(toCsvCell('普通文本')).toBe('"普通文本"');
    expect(toCsvCell('他说"你好"')).toBe('"他说""你好"""');
  });

  it('replaces newlines so rows stay on one line', () => {
    expect(toCsvCell('第一行\n第二行')).toBe('"第一行 第二行"');
  });

  it('renders null and undefined as empty cells', () => {
    expect(toCsvCell(null)).toBe('""');
    expect(toCsvCell(undefined)).toBe('""');
  });

  it('neutralises Excel formula injection', () => {
    expect(toCsvCell('=1+1')).toBe(`"'=1+1"`);
    expect(toCsvCell('+86 13800000000')).toBe(`"'+86 13800000000"`);
    expect(toCsvCell('-2')).toBe(`"'-2"`);
    expect(toCsvCell('@SUM(A1)')).toBe(`"'@SUM(A1)"`);
  });

  it('keeps a leading quote when the value is already quoted text', () => {
    expect(toCsvCell('100 元')).toBe('"100 元"');
  });
});

describe('toCsv', () => {
  it('adds a BOM and CRLF line endings', () => {
    const csv = toCsv(['编号', '描述'], [['CS-2026-0001', '路面破损']]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('\r\n');
    expect(csv.trim().split('\r\n')).toHaveLength(2);
  });

  it('produces a header row plus one row per record', () => {
    const csv = toCsv(['a', 'b'], [
      [1, 2],
      [3, 4],
    ]);
    const rows = csv.replace(/^\uFEFF/, '').trim().split('\r\n');
    expect(rows).toEqual(['"a","b"', '"1","2"', '"3","4"']);
  });
});
