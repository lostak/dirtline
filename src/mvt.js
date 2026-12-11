// Minimal Mapbox Vector Tile (protobuf) decoder: layers, features, tags and line/point geometry.
// Enough to read paths, tracks and lifts out of OpenMapTiles-schema tiles. Pure, no dependencies.

class Pbf {
  constructor(buf) { this.buf = buf; this.pos = 0; this.end = buf.length; }
  varint() {
    let v = 0, shift = 0, b;
    do { b = this.buf[this.pos++]; if (shift < 28) v |= (b & 0x7f) << shift; else v += (b & 0x7f) * 2 ** shift; shift += 7; } while (b >= 0x80);
    return v >>> 0 === v ? v : v;
  }
  svarint() { const n = this.varint(); return n % 2 === 1 ? (n + 1) / -2 : n / 2; }
  bytes() { const len = this.varint(), s = this.pos; this.pos += len; return this.buf.subarray(s, s + len); }
  string() { return new TextDecoder().decode(this.bytes()); }
  double() { const v = new DataView(this.buf.buffer, this.buf.byteOffset + this.pos, 8).getFloat64(0, true); this.pos += 8; return v; }
  float() { const v = new DataView(this.buf.buffer, this.buf.byteOffset + this.pos, 4).getFloat32(0, true); this.pos += 4; return v; }
  skip(wire) {
    if (wire === 0) this.varint();
    else if (wire === 1) this.pos += 8;
    else if (wire === 2) this.pos += this.varint();
    else if (wire === 5) this.pos += 4;
    else throw new Error('bad wire type ' + wire);
  }
  // iterate fields: fn(tag, wire, pbf) must consume the field (or call skip)
  read(fn, end = this.end) {
    while (this.pos < end) {
      const k = this.varint(), tag = k >> 3, wire = k & 7, before = this.pos;
      fn(tag, wire, this);
      if (this.pos === before) this.skip(wire);
    }
  }
}

function readValue(p) {
  const end = p.varint() + p.pos;
  let v = null;
  p.read((tag, wire) => {
    if (tag === 1) v = p.string();
    else if (tag === 2) v = p.float();
    else if (tag === 3) v = p.double();
    else if (tag === 4 || tag === 5) v = p.varint();
    else if (tag === 6) v = p.svarint();
    else if (tag === 7) v = !!p.varint();
    else p.skip(wire);
  }, end);
  return v;
}

// Decode a tile: { layerName: { extent, features: [{ type, tags, geom: [[[x,y],...], ...] }] } }
// wanted: optional set of layer names to decode (others are skipped).
export function decodeTile(buf, wanted = null) {
  const p = new Pbf(buf instanceof Uint8Array ? buf : new Uint8Array(buf));
  const layers = {};
  p.read((tag, wire) => {
    if (tag !== 3) { p.skip(wire); return; }
    const end = p.varint() + p.pos;
    const L = { name: '', extent: 4096, keys: [], values: [], raw: [] };
    p.read((t, w) => {
      if (t === 1) L.name = p.string();
      else if (t === 3) L.keys.push(p.string());
      else if (t === 4) L.values.push(readValue(p));
      else if (t === 5) L.extent = p.varint();
      else if (t === 2) { const len = p.varint(); L.raw.push([p.pos, p.pos + len]); p.pos += len; }
      else p.skip(w);
    }, end);
    p.pos = end;
    if (wanted && !wanted.has(L.name)) return;
    const features = [];
    for (const [s, e] of L.raw) {
      const f = { type: 0, tags: {}, geom: [] };
      let tagIdx = [], cmds = [];
      p.pos = s;
      p.read((t, w) => {
        if (t === 2) { const e2 = p.varint() + p.pos; while (p.pos < e2) tagIdx.push(p.varint()); }
        else if (t === 3) f.type = p.varint();
        else if (t === 4) { const e2 = p.varint() + p.pos; while (p.pos < e2) cmds.push(p.varint()); }
        else p.skip(w);
      }, e);
      for (let i = 0; i + 1 < tagIdx.length; i += 2) f.tags[L.keys[tagIdx[i]]] = L.values[tagIdx[i + 1]];
      f.geom = geometry(cmds);
      features.push(f);
    }
    p.pos = end;
    layers[L.name] = { extent: L.extent, features };
  });
  return layers;
}

function geometry(cmds) {
  const rings = []; let ring = null, x = 0, y = 0;
  for (let i = 0; i < cmds.length;) {
    const c = cmds[i++], id = c & 7, count = c >> 3;
    if (id === 1 || id === 2) {
      for (let k = 0; k < count; k++) {
        const dx = cmds[i++], dy = cmds[i++];
        x += (dx >> 1) ^ -(dx & 1); y += (dy >> 1) ^ -(dy & 1);
        if (id === 1) { ring = [[x, y]]; rings.push(ring); } else ring.push([x, y]);
      }
    } else if (id === 7) { if (ring && ring.length) ring.push(ring[0].slice()); }
  }
  return rings;
}
