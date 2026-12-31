import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { excelReaderBuffer } from '../core/parser/excelZip';
import { parseUploadedFile } from '../core/parser/universalParser';

// Reproduce the writer's ZIP64 local header on a tiny workbook. Use the last
// member so inserting an extra field leaves all member offsets unchanged.
function fixture() {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ['transaction_id', 'net_sales_inr'], ['TXN-01', 175.25],
  ]), 'Retail');
  const original = new Uint8Array(XLSX.write(workbook, {
    type: 'array', bookType: 'xlsx', compression: true,
  }));
  const source = new DataView(original.buffer);
  const end = original.length - 22;
  const directory = source.getUint32(end + 16, true);
  let last = 0;
  for (let pos = directory; pos < end;) {
    last = Math.max(last, source.getUint32(pos + 42, true));
    pos += 46 + source.getUint16(pos + 28, true) + source.getUint16(pos + 30, true)
      + source.getUint16(pos + 32, true);
  }
  const extra = last + 30 + source.getUint16(last + 26, true);
  const bytes = new Uint8Array(original.length + 24);
  bytes.set(original.subarray(0, extra));
  bytes.set(original.subarray(extra), extra + 24);
  const v = new DataView(bytes.buffer);
  v.setUint32(end + 24 + 16, directory + 24, true);
  v.setUint16(last + 4, 45, true);
  v.setUint16(last + 28, source.getUint16(last + 28, true) + 24, true);
  v.setUint16(extra, 0xcafe, true); // unrelated field before ZIP64
  v.setUint16(extra + 4, 1, true);
  v.setUint16(extra + 6, 16, true);
  v.setUint32(extra + 8, source.getUint32(last + 22, true), true);
  v.setUint32(extra + 16, source.getUint32(last + 18, true), true);
  v.setUint32(last + 18, 0xffffffff, true);
  v.setUint32(last + 22, 0xffffffff, true);
  return { bytes, original, v, extra };
}

describe('Excel ZIP64 local sizes', () => {
  it('imports an original upload without modifying the source buffer', async () => {
    const { bytes } = fixture();
    const before = bytes.slice();
    const normalized = excelReaderBuffer(bytes.buffer);
    expect(normalized).not.toBe(bytes.buffer);
    expect(bytes).toEqual(before);
    const result = await parseUploadedFile(new File([bytes], 'retail.xlsx'));
    expect(result.activeSheet).toBe('Retail');
    expect(result.parseResult.data).toEqual([{transaction_id:'TXN-01', net_sales_inr:175.25}]);
  });

  it('passes ordinary XLSX and legacy XLS input through without copying', () => {
    const { original } = fixture();
    const legacy = new Uint8Array([0xd0,0xcf,0x11,0xe0,...Array(30).fill(0)]);
    for (const file of [original,legacy]) expect(excelReaderBuffer(file.buffer)).toBe(file.buffer);
  });

  it('rejects inconsistent or oversized sizes instead of truncating them', () => {
    const { bytes, v, extra } = fixture();
    v.setUint32(extra + 20, 1, true);
    expect(()=>excelReaderBuffer(bytes.buffer)).toThrow(/sizes could not be verified/);
    v.setUint32(extra + 20, 0, true);
    v.setUint32(extra + 8, 0, true);
    expect(()=>excelReaderBuffer(bytes.buffer)).toThrow(/sizes could not be verified/);
  });

  it('rejects a truncated ZIP64 extra field before reading the compressed data', () => {
    const { bytes, v, extra } = fixture();
    v.setUint16(extra + 6, 8, true);
    expect(()=>excelReaderBuffer(bytes.buffer)).toThrow(/sizes could not be verified/);
  });
});
