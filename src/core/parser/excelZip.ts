const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const ZIP64_SIZE = 0xffffffff;

function invalidSizes(): never {
  throw new Error('Excel file sizes could not be verified. Save a new copy as .xlsx and try importing it again.');
}

/**
 * Some Excel writers reserve ZIP64 sizes in local headers even for small
 * workbooks. SheetJS 0.18 reads the placeholders as literal sizes. Resolve
 * only sizes confirmed by BOTH the extra field and the central directory.
 * Leave the input, compressed payloads and ordinary Excel files untouched.
 */
export function excelReaderBuffer(input: ArrayBuffer): ArrayBuffer {
  const view = new DataView(input);
  const u16 = (at: number) => view.getUint16(at, true);
  const u32 = (at: number) => view.getUint32(at, true);
  if (input.byteLength < 22 || u32(0) !== LOCAL) return input;

  // The end record may be followed by up to 65535 bytes of archive comment.
  let end = input.byteLength - 22;
  const first = Math.max(0, end - 0xffff);
  while (end >= first && (u32(end) !== END || end + 22 + u16(end + 20) !== input.byteLength)) end--;
  if (end < first) return invalidSizes();

  const count = u16(end + 10);
  const directory = u32(end + 16);
  if (directory === ZIP64_SIZE || u32(end + 12) === ZIP64_SIZE || count === 0xffff) {
    throw new Error('This Excel archive needs full ZIP64 support. Export the worksheet as CSV or split the workbook and retry.');
  }
  if (directory + u32(end + 12) > end) return invalidSizes();

  let output: DataView<ArrayBuffer> | undefined;
  let entry = directory;
  for (let i = 0; i < count; i++) {
    if (entry + 46 > end || u32(entry) !== CENTRAL) return invalidSizes();
    const local = u32(entry + 42);
    const compressed = u32(entry + 20);
    const uncompressed = u32(entry + 24);
    entry += 46 + u16(entry + 28) + u16(entry + 30) + u16(entry + 32);
    if (entry > end || local + 30 > directory || u32(local) !== LOCAL) return invalidSizes();
    if (u32(local + 18) !== ZIP64_SIZE && u32(local + 22) !== ZIP64_SIZE) continue;

    let field = local + 30 + u16(local + 26);
    const data = field + u16(local + 28);
    if (data + compressed > directory || uncompressed === ZIP64_SIZE) return invalidSizes();
    // Walk the extra fields by length. ZIP64 need not be the first field.
    while (field + 4 <= data && u16(field) !== 1) field += 4 + u16(field + 2);
    if (field + 4 > data) return invalidSizes();
    const limit = field + 4 + u16(field + 2);
    if (limit > data) return invalidSizes();
    let size = field + 4;
    // ZIP64 stores the uncompressed size first, opposite the local header.
    for (const [offset, expected] of [[22, uncompressed], [18, compressed]]) {
      if (u32(local + offset) !== ZIP64_SIZE) continue;
      if (size + 8 > limit || view.getBigUint64(size, true) !== BigInt(expected)) return invalidSizes();
      output ??= new DataView(input.slice(0));
      output.setUint32(local + offset, expected, true);
      size += 8;
    }
  }
  return output?.buffer ?? input;
}
