// Test helper: a tiny Mapbox Vector Tile encoder (line features, string/int/double values).
// --- a tiny MVT encoder, just enough to build fixtures ---
const varint = (n, out) => { while (n >= 0x80) { out.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); } out.push(n); };
const zz = (n) => (n << 1) ^ (n >> 31);
const field = (tag, wire, out) => varint((tag << 3) | wire, out);
const bytesField = (tag, bytes, out) => { field(tag, 2, out); varint(bytes.length, out); out.push(...bytes); };
const str = (s) => [...new TextEncoder().encode(s)];
const packed = (nums) => { const o = []; for (const n of nums) varint(n, o); return o; };
export function encodeLayer(name, features, extent = 4096) {
  const keys = [], values = [], out = [];
  const ki = (k) => { let i = keys.indexOf(k); if (i < 0) { keys.push(k); i = keys.length - 1; } return i; };
  const vi = (v) => { let i = values.findIndex((x) => x === v); if (i < 0) { values.push(v); i = values.length - 1; } return i; };
  bytesField(1, str(name), out);
  for (const f of features) {
    const fo = [], tags = [];
    for (const [k, v] of Object.entries(f.tags)) tags.push(ki(k), vi(v));
    bytesField(2, packed(tags), fo);
    field(3, 0, fo); varint(f.type ?? 2, fo);
    const cmds = []; let x = 0, y = 0;
    for (const line of f.lines) {
      cmds.push((1 << 3) | 1, zz(line[0][0] - x), zz(line[0][1] - y)); [x, y] = line[0];
      cmds.push(((line.length - 1) << 3) | 2);
      for (const p of line.slice(1)) { cmds.push(zz(p[0] - x), zz(p[1] - y)); [x, y] = p; }
    }
    bytesField(4, packed(cmds), fo);
    bytesField(2, fo, out);
  }
  for (const k of keys) bytesField(3, str(k), out);
  for (const v of values) {
    const vo = [];
    if (typeof v === 'string') bytesField(1, str(v), vo);
    else if (Number.isInteger(v) && v >= 0) { field(5, 0, vo); varint(v, vo); }
    else if (typeof v === 'number') { field(3, 1, vo); const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, v, true); vo.push(...b); }
    bytesField(4, vo, out);
  }
  field(5, 0, out); varint(extent, out);
  field(15, 0, out); varint(2, out);
  return out;
}
export const encodeTile = (layers) => { const out = []; for (const [n, fs] of Object.entries(layers)) bytesField(3, encodeLayer(n, fs), out); return new Uint8Array(out); };

