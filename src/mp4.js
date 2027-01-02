// An MP4 file from pictures and sound that are already squeezed (pure, tested). Everything a player needs is in front, so a film starts
// before all of it has arrived. Written for what a browser's encoders give (src/filming.js): H.264 or VP9 pictures, AAC or Opus sound.
const enc = new TextEncoder();
const bytes = (...parts) => {
  const L = parts.flat(Infinity).map((p) => (typeof p === 'number' ? Uint8Array.of(p) : typeof p === 'string' ? enc.encode(p) : p)); const out = new Uint8Array(L.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of L) { out.set(p, o); o += p.length; } return out;
};
const u16 = (v) => Uint8Array.of((v >> 8) & 255, v & 255), u24 = (v) => Uint8Array.of((v >> 16) & 255, (v >> 8) & 255, v & 255);
const u32 = (v) => { const a = new Uint8Array(4); new DataView(a.buffer).setUint32(0, v >>> 0); return a; }, i32 = (v) => u32(v | 0), zero = (n) => new Uint8Array(n);
const box = (type, ...parts) => { const b = bytes(...parts); return bytes(u32(b.length + 8), type, b); };
const full = (type, version, flags, ...parts) => box(type, version, u24(flags), ...parts);
const table = (type, rows, version = 0) => full(type, version, 0, u32(rows.length), rows.map((r) => r.map((v) => (v < 0 ? i32(v) : u32(v)))));
const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32);
// like numbers in a row, counted: [how many, which]
export const runs = (list) => { const out = []; for (const v of list) { const l = out[out.length - 1]; if (l && l[1] === v) l[0]++; else out.push([1, v]); } return out; };

// ---- how each is described ----
const raw = (d) => (d ? (ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d)) : null);
// colours as the encoder took them in: [primaries, curve, matrix, all 256 steps]
const CP = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 }, TC = { bt709: 1, smpte170m: 6, linear: 8, 'iec61966-2-1': 13 }, MC = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, 'bt2020-ncl': 9 };
const hue = (c = {}) => [CP[c && c.primaries] ?? 1, TC[c && c.transfer] ?? 1, MC[c && c.matrix] ?? 1, c && c.fullRange ? 1 : 0];
function pictures(v) {
  const [cp, tc, mc, fr] = hue(v.color), avc = v.codec.startsWith('avc'), vp9 = /^vp09\.(\d+)\.(\d+)\.(\d+)/.exec(v.codec); if (!avc && !vp9) throw new Error(`no way to put ${v.codec} in an MP4`);
  const how = avc ? box('avcC', raw(v.desc)) : full('vpcC', 1, 0, +vp9[1], +vp9[2], (+vp9[3] << 4) | (1 << 1) | fr, cp, tc, mc, u16(0));
  return box(avc ? 'avc1' : 'vp09', zero(6), u16(1), zero(16), u16(v.w), u16(v.h), u32(0x480000), u32(0x480000), u32(0), u16(1), zero(32), u16(24), u16(0xffff), how, box('colr', 'nclx', u16(cp), u16(tc), u16(mc), fr << 7), box('pasp', u32(1), u32(1)));
}
const sized = (tag, ...parts) => { const b = bytes(...parts), n = b.length; return bytes(tag, 0x80 | (n >> 21), 0x80 | ((n >> 14) & 127), 0x80 | ((n >> 7) & 127), n & 127, b); };
function sounds(a) {
  const opus = a.codec === 'opus', d = raw(a.desc), entry = (type, how) => box(type, zero(6), u16(1), zero(8), u16(a.channels), u16(16), zero(4), u32(a.rate << 16 >>> 0), how);
  if (!opus) {
    const r = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000].indexOf(a.rate), asc = d && d.length ? d : Uint8Array.of((2 << 3) | (r >> 1), ((r & 1) << 7) | (a.channels << 3));
    return entry('mp4a', full('esds', 0, 0, sized(3, u16(1), 0, sized(4, 0x40, 0x15, u24(0), u32(a.bits || 128000), u32(a.bits || 128000), sized(5, asc)), sized(6, 2))));
  }
  const skip = preskip(a), gain = d && d.length >= 18 ? d[16] | (d[17] << 8) : 0, rate = d && d.length >= 16 ? new DataView(d.buffer, d.byteOffset).getUint32(12, true) : a.rate; return entry('Opus', box('dOps', 0, a.channels, u16(skip), u32(rate), u16(gain), 0));
}
// what an Opus encoder needs to get going, in samples: the player leaves it out
const preskip = (a) => { const d = raw(a.desc); return a.codec === 'opus' ? (d && d.length >= 12 ? d[10] | (d[11] << 8) : 312) : 0; };

// samples: [{ data, ts, dur (both µs), key }], in the order the encoder gave them. Pictures that lean on a later one come after it: when
// each is shown is then written beside when it is unpacked
function track(id, kind, T, scale, entry) {
  const S = T.samples, tick = (us) => Math.round(us * scale / 1e6), t0 = Math.min(...S.map((s) => s.ts)), show = S.map((s) => tick(s.ts - t0)), order = [...show].sort((a, b) => a - b), end = Math.max(...S.map((s) => tick(s.ts - t0 + s.dur)));
  const dts = order, late = Math.max(0, ...dts.map((d, i) => d - show[i])), shift = show.map((t, i) => t + late - dts[i]), gaps = dts.map((d, i) => (i + 1 < dts.length ? dts[i + 1] : Math.max(end, d + 1)) - d), video = kind === 'vide', skip = late + preskip(T);
  const length = video ? end : Math.max(1, end - preskip(T)), movie = Math.round(length * 1000 / scale);
  return { id, S, scale, movie, dts, chunks: [], offsets(stco) {
    const stbl = box('stbl', full('stsd', 0, 0, u32(1), entry), table('stts', runs(gaps)), video && shift.some((v) => v) ? table('ctts', runs(shift)) : [], video ? full('stss', 0, 0, u32(S.filter((s) => s.key).length), S.map((s, i) => (s.key ? u32(i + 1) : []))) : [],
      table('stsc', this.chunks.map((c, i) => [i + 1, c.n, 1]).filter((r, i, L) => !i || r[1] !== L[i - 1][1])), full('stsz', 0, 0, u32(0), u32(S.length), S.map((s) => u32(s.data.byteLength))), full('stco', 0, 0, u32(stco.length), stco.map(u32)));
    return box('trak', full('tkhd', 0, 3, u32(0), u32(0), u32(id), u32(0), u32(movie), zero(8), u16(0), u16(0), u16(video ? 0 : 0x100), u16(0), MATRIX, u32((T.w || 0) << 16 >>> 0), u32((T.h || 0) << 16 >>> 0)),
      skip ? box('edts', full('elst', 0, 0, u32(1), u32(movie), i32(skip), u16(1), u16(0))) : [],
      box('mdia', full('mdhd', 0, 0, u32(0), u32(0), u32(scale), u32(end), u16(0x55c4), u16(0)), full('hdlr', 0, 0, u32(0), kind, zero(12), video ? 'Pictures\0' : 'Sound\0'), box('minf', video ? full('vmhd', 0, 1, zero(8)) : full('smhd', 0, 0, zero(4)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), stbl)));
  } };
}
// The whole file, in pieces for a Blob. video: { codec, w, h, desc, color, samples }; audio: { codec, rate, channels, desc, bits, samples } or null
export function mp4({ video, audio = null }) {
  const V = track(1, 'vide', video, 90000, pictures(video)), A = audio && audio.samples.length ? track(2, 'soun', audio, audio.codec === 'opus' ? 48000 : audio.rate, sounds(audio)) : null, T = A ? [V, A] : [V], at = T.map(() => 0), list = [];
  // half a second of pictures, then the sound to them, and so on: a player never has to jump about
  for (let until = 0.5; T.some((t, k) => at[k] < t.S.length); until += 0.5) T.forEach((t, k) => { const from = at[k]; while (at[k] < t.S.length && t.dts[at[k]] / t.scale < until) at[k]++; const n = at[k] - from; if (n) { const c = { n, parts: t.S.slice(from, at[k]).map((s) => raw(s.data)) }; c.size = c.parts.reduce((a, p) => a + p.length, 0); t.chunks.push(c); list.push([k, c]); } });
  const head = box('ftyp', 'isom', u32(512), 'isom', 'iso2', video.codec.startsWith('avc') ? 'avc1' : 'vp09', 'mp41');
  const moov = (stco) => box('moov', full('mvhd', 0, 0, u32(0), u32(0), u32(1000), u32(Math.max(...T.map((t) => t.movie))), u32(0x10000), u16(0x100), zero(10), MATRIX, zero(24), u32(T.length + 1)), T.map((t, k) => t.offsets(stco[k])));
  const size = list.reduce((n, [, c]) => n + c.size, 0); let o = head.length + moov(T.map((t) => t.chunks.map(() => 0))).length + 8; const stco = T.map(() => []); for (const [k, c] of list) { stco[k].push(o); o += c.size; }
  return [head, moov(stco), bytes(u32(size + 8), 'mdat'), ...list.flatMap(([, c]) => c.parts)];
}
