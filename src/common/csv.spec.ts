import { describe, expect, it } from 'vitest';

import { toCsv } from './csv.js';

describe('toCsv', () => {
  it('quotes separators and starts with a BOM for Excel', () => {
    const csv = toCsv(['orderNo', 'name', 'total'], [['MCS-000001', 'রহিম, করিম', 4150]]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1)).toBe('orderNo,name,total\r\nMCS-000001,"রহিম, করিম",4150\r\n');
  });

  it('defuses formulas in text cells but keeps numbers', () => {
    const csv = toCsv(
      ['note', 'amount'],
      [
        ['=HYPERLINK("x")', -50],
        ['@SUM(A1)', null],
      ],
    );
    expect(csv.slice(1)).toBe('note,amount\r\n"\'=HYPERLINK(""x"")",-50\r\n\'@SUM(A1),\r\n');
  });

  it('catches formulas behind spaces and keeps plain negative amounts', () => {
    const csv = toCsv(['note', 'due'], [['  =1+1', '-500.00']]);
    expect(csv.slice(1)).toBe("note,due\r\n'  =1+1,-500.00\r\n");
  });
});
