// Braking bumps: where a trail runs down into a tight corner everybody brakes, and a thousand locked wheels have worn ripples into the riding line, a
// hand's breadth high by the time the corner comes. They rattle the fork, and a tyre on them holds less, so one brakes before them or
// rides the smooth edge of the trail. Which corners have them goes by the trail alone, the same for everybody; how the land falls says how deep they
// are. Pure (tests/brakebumps.accuracy.test.js); the trail's shader and the bike (src/bike.js) use the same wave.
import { pointAt } from './trails.js';

export const BUMPS = {
  LONG: [9, 17],           // m of trail they take up, and they end PAST m into the corner
  PAST: 1.5,
  BEND: 13, OVER: 7,       // m: a corner at least this tight, its turn read over so much of the trail
  RUN: 16, EASY: 26,       // m before it without a bend tighter than that: nobody brakes where nobody is fast
  APART: 30,               // m between two of them on a trail
  FALL: [0.05, 0.13],      // how steep it has to run down into the corner: from none to full ones
  HIGH: 0.05,              // m from trough to crest at the most
  WAVE: 0.74,              // m from crest to crest
  IN: 0.65,                // share of the stretch over which they grow; after it they are full until a metre before their end
  MID: [0.42, 0.78],       // share of the half width over which they lie, and where there are none any more
  ROUGH: 0.5,              // how much rougher the ground is on them, for tyres, hands and ears (src/world.js solid)
  LOSE: 0.14,              // of its grip a tyre loses that skips from crest to crest
  SHARE: 0.75,             // of the corners that could have them
};
const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const chance = (id, n) => { let h = 2166136261 ^ n; for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; return (h >>> 0) / 4294967296; };

// The stretches of a trail that may have them: [{ a, b, k, way }] in m along, way: 1 for who rides it as it is drawn, -1 for the other direction
export function stretches(t) {
  if (t.kind !== 'mtb' || !(t.len > 60) || t.diff === 0 || !t.pts || t.pts.length < 3) return [];
  const B = BUMPS, n = Math.floor(t.len), H = new Float32Array(n + 1), turn = new Float32Array(n + 1), out = []; let was = null, h = 0;
  for (let s = 0; s <= n; s++) { const p = pointAt(t.pts, Math.min(s + 0.5, t.len - 0.01)), d = Math.atan2(p.dx, p.dz); if (was !== null) h += Math.atan2(Math.sin(d - was), Math.cos(d - was)); was = d; H[s] = h; }
  const half = Math.round(B.OVER / 2); for (let s = 0; s <= n; s++) { const a = Math.max(0, s - half), b = Math.min(n, s + half); turn[s] = Math.abs(H[b] - H[a]) / (b - a); }
  for (const way of [1, -1]) {
    let last = -1e9; const at = (i) => (way > 0 ? i : n - i);
    for (let i = B.RUN + 4; i < n - 3; i++) {
      if (!(turn[at(i)] > 1 / B.BEND) || turn[at(i - 1)] > 1 / B.BEND) continue;
      let calm = true; for (let j = i - B.RUN; j < i - 3 && calm; j++) calm = turn[at(j)] < 1 / B.EASY; if (!calm || i - last < B.APART) continue;
      const r = chance(t.id, Math.round(at(i) / 3)); last = i; if (r > B.SHARE) continue;
      const long = B.LONG[0] + (B.LONG[1] - B.LONG[0]) * (r / B.SHARE), e = i + B.PAST, s0 = Math.max(2, e - long); out.push({ a: way > 0 ? s0 : n - e, b: way > 0 ? e : n - s0, k: 0.6 + 0.4 * chance(t.id, at(i) + 7919), way });
    }
  }
  return out.sort((p, q) => p.a - q.a);
}
// how deep they are for a fall of `fall` m from a to b (less than 0: it climbs)
export const depthFor = (z, fall) => z.k * smooth(BUMPS.FALL[0], BUMPS.FALL[1], z.way * fall / (z.b - z.a));
// their share of the full height s m along, in a stretch of this depth
export function swell(z, deep, s) {
  if (!(s > z.a && s < z.b)) return 0; const L = z.b - z.a, u = z.way > 0 ? s - z.a : z.b - s; return deep * smooth(0, L * BUMPS.IN, u) * smooth(0, 1, L - u);
}
// and off m to the side on a trail half as wide as `half`
export const across = (off, half) => 1 - smooth(BUMPS.MID[0], BUMPS.MID[1], Math.abs(off) / Math.max(half, 0.3));
// the wave itself, 0 .. 1. Not quite even: no two of them are. It starts again every LAP waves, since the sine of a large number (five kilometres
// down a trail) comes out as anything at all on a graphics chip
const LAP = 100, TURN = 2 * Math.PI / (LAP * BUMPS.WAVE), turns = (n) => TURN * n;
export const wave = (s) => { const q = s - Math.floor(s / (LAP * BUMPS.WAVE)) * LAP * BUMPS.WAVE; return 0.5 + 0.5 * Math.sin(q * turns(LAP) + 0.9 * Math.sin(q * turns(10)) + 0.6 * Math.sin(q * turns(4) + 1)); };
// in the trail's shader: needs lat, al, hw, line, near, fw, and the swell in vWay.z. Their troughs lie in shade and hold the damp, their crests are worn dry and pale
const f = (v) => v.toFixed(6);
export const BUMPS_PARS = `
        float bumpH = 0.0;
        float bumpWave(float s) { float q = mod(s, ${f(LAP * BUMPS.WAVE)}); return 0.5 + 0.5 * sin(q * ${f(turns(LAP))} + 0.9 * sin(q * ${f(turns(10))}) + 0.6 * sin(q * ${f(turns(4))} + 1.0)); }`;
export const BUMPS_LAY = `
          if (vWay.z > 0.01) {
            float bk = vWay.z * (1.0 - smoothstep(${f(BUMPS.MID[0])}, ${f(BUMPS.MID[1])}, abs(lat + (ragged - 0.5) * 0.3) / hw)) * (1.0 - smoothstep(0.16, 0.4, fw)), am = mod(al, ${f(LAP * BUMPS.WAVE)}), bw = bumpWave(am + 0.16 * sin(lat * 3.1 + am * ${f(turns(22))}) + lat * 0.3 * sin(am * ${f(turns(8))}));
            bumpH = bk; shade *= 1.0 + bk * (0.8 + 0.2 * sin(am * ${f(turns(27))})) * (0.9 * (bw - 0.54) + 0.3 * (ragged - 0.5) * bw);
          }`;
// the light on their flanks: how the height changes along the trail, turned into the view
export const BUMPS_LEAN = `
        if (bumpH > 0.01) {
          float al = vTrl.y, slope = bumpH * ${f(BUMPS.HIGH)} * (bumpWave(al + 0.04) - bumpWave(al - 0.04)) / 0.08; vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1);
          vec3 up = (r1 * dFdx(al) + r2 * dFdy(al)) * sign(det); normal = normalize(normal - up / max(abs(det), 1e-7) * slope * 1.8);
        }`;
