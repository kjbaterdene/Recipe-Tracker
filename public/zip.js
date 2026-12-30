// Reads and writes .zip files, so all recipes can be backed up as one download of plain .md files.
const enc = new TextEncoder(), dec = new TextDecoder();
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = bytes => { let c = -1; for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };
const LIMIT = 1_000_000; // bytes per file; a recipe is about 2,000

// files: [{ name, text }]. Stored without compression: recipes are tiny.
export function zip(files, date = new Date()) {
  const time = date.getHours() << 11 | date.getMinutes() << 5 | date.getSeconds() >> 1;
  const day = Math.max(0, date.getFullYear() - 1980) << 9 | date.getMonth() + 1 << 5 | date.getDate();
  const parts = [], index = [];
  let at = 0;
  for (const { name, text } of files) {
    const n = enc.encode(name), data = enc.encode(text);
    // The fields both kinds of header share. 0x800 says names are UTF-8.
    const shared = new DataView(new ArrayBuffer(26));
    [[0, 20], [2, 0x800], [4, 0], [6, time], [8, day], [22, n.length]].forEach(([o, v]) => shared.setUint16(o, v, true));
    [[10, crc(data)], [14, data.length], [18, data.length]].forEach(([o, v]) => shared.setUint32(o, v, true));
    parts.push(Uint8Array.of(80, 75, 3, 4), shared.buffer, n, data);
    const rest = new DataView(new ArrayBuffer(14));
    rest.setUint32(10, at, true);
    index.push(Uint8Array.of(80, 75, 1, 2, 20, 0), shared.buffer, rest.buffer, n);
    at += 30 + n.length + data.length;
  }
  const size = index.reduce((sum, p) => sum + p.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, size, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...index, end.buffer], { type: "application/zip" });
}

// Returns the .md files in a zip, including one that was unpacked and zipped again by the computer.
export async function unzip(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer()), view = new DataView(bytes.buffer);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a zip");
  const out = [];
  let at = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    const method = view.getUint16(at + 10, true), packed = view.getUint32(at + 20, true), size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true), start = view.getUint32(at + 42, true);
    const name = dec.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (!/\.md$/i.test(name) || /(^|\/)(__MACOSX\/|\.)/.test(name) || size > LIMIT) continue;
    const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true);
    const data = new Blob([bytes.subarray(from, from + packed)]);
    if (method !== 0 && method !== 8) continue;
    out.push({ name, text: await (method ? new Response(data.stream().pipeThrough(new DecompressionStream("deflate-raw"))) : data).text() });
  }
  return out;
}
