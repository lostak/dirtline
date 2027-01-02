// What a park's map data comes to before there is any ground: the trails, the lookups that find them, the jumps, berms and ladders
// built on them and the tread they wear. A park has five hundred kilometres of trails, and on a phone all this was most of a second of
// the loading screen; for a featured park src/area.worker.js does it beside everything else and sends it over packed (packArea), as flat
// numbers that need hardly any unpacking (openArea). It comes to the same either way (tests/area.accuracy.test.js). Pure: no three.js here.
import { TrailIndex, FeatureIndex, TreadIndex, planFeatures, blocking, parseArea } from './trails.js';
import { DetailIndex } from './detail.js';
import { planLadders, planMapped, shareAt } from './ladders.js';
import { overDeck } from './overpass.js';
import { planSeesaws } from './seesaw.js';
import { planLogs } from './logs.js';
import { ownDecks } from './pieces.js';
import { makeFrame, southwest } from './geo.js';

// no root or stone where something is built
const clearOf = (features) => (x, z) => features.height(x, z) > 0.02;
// the ladders of planks a park at that frame has (src/ladders.js), its see-saws (src/seesaw.js) and its log rides (src/logs.js), and those somebody put on a trail of their own (src/pieces.js)
export const laddersOf = (trails, P, at) => { const share = shareAt(at.lat0, at.lon0, southwest(at.lat0, at.lon0, 0) > 0), L = planLadders(trails, P.features, P.index, share); L.push(...planSeesaws(trails, P.features, P.index, share, L)); return [...L, ...planLogs(trails, P.features, P.index, share, L), ...ownDecks(trails)]; };

// the bridges and boardwalks the map itself has, over water or another trail (src/ladders.js, src/overpass.js)
export const mappedOf = (trails, spans) => planMapped([...trails, ...(spans || [])], overDeck);

// The part of World.setArea that needs no ground: lookups, planned berms and jumps, tread, resampled trails.
// startRide works it out while the ground is still downloading (~0.6 s of a slowed phone's main thread).
export function prepareArea(area) { for (const step of areaSteps(area)) step(); return area.prepared; }
// the same work as separate steps, so a caller can run one per frame and let tile replies in between
export function areaSteps(area) {
  const { trails } = area, P = {};
  return [
    () => {
      for (const t of trails) {
        laySamples(t);
        // box around it: a dressing chunk skips every trail whose box misses it
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (const p of t.pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.z < z0) z0 = p.z; if (p.z > z1) z1 = p.z; }
        t.box = [x0, x1, z0, z1];
      }
    },
    () => { P.index = new TrailIndex(trails); },
    () => { P.featureList = planFeatures(trails); P.features = new FeatureIndex(P.featureList); },
    () => { const bad = blocking(trails, P.features, P.index); if (bad.size) P.features = new FeatureIndex(P.featureList = P.featureList.filter((f) => !bad.has(f))); },
    () => { P.detail = new DetailIndex([]).later(trails.filter((t) => !t.lane), clearOf(P.features)); },
    () => { P.tread = new TreadIndex(trails); area.prepared = P; },
  ];
}

// A trail's samples, every 1.5 m with the metres to each, made when they are first asked for: a park has five hundred kilometres of
// trails, a third of a million samples, and most of them are never ridden near
export const SAMPLE = { STEP: 1.5 };   // m
export function laySamples(t) {
  const set = (value) => Object.defineProperty(t, 'samples', { value, writable: true, configurable: true, enumerable: true });
  Object.defineProperty(t, 'samples', { configurable: true, enumerable: true, set, get() {
    const S = resample(t.pts, SAMPLE.STEP); let d = 0; for (let i = 0; i < S.length; i++) { if (i) { const ex = S[i].x - S[i - 1].x, ez = S[i].z - S[i - 1].z; d += Math.sqrt(ex * ex + ez * ez); } S[i].s = d; } set(S); return S;
  } });
}
export function resample(pts, step) {
  const out = [];
  if (!pts.length) return out;
  out.push({ x: pts[0].x, z: pts[0].z, s: 0 });
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], ex = b.x - a.x, ez = b.z - a.z, L = Math.sqrt(ex * ex + ez * ez);
    let d = step - carry;
    while (d <= L) { out.push({ x: a.x + (ex * d) / L, z: a.z + (ez * d) / L, s: 0 }); d += step; }
    carry = L - (d - step);
  }
  const last = pts[pts.length - 1], pl = out[out.length - 1];
  if (Math.hypot(last.x - pl.x, last.z - pl.z) > 0.2) out.push({ x: last.x, z: last.z });
  return out;
}

// ---------- the same, packed for the way from the worker to the page ----------
// A lookup from a square's number to a list, as four flat arrays: a table to find the number in, where each list begins, and the lists
// one after the other. A list is made when it is first asked for: a ride asks for a few hundred of thirty thousand
export function packCells(map, num = (v) => v) {
  const n = map.size, bits = Math.max(2, Math.ceil(Math.log2(n * 2 + 1))), table = new Int32Array(1 << bits), keys = new Int32Array(n), from = new Int32Array(n + 1); let all = 0, i = 0;
  for (const l of map.values()) all += l.length;
  const lists = new Int32Array(all); all = 0;
  for (const [k, l] of map) {
    keys[i] = k; for (const v of l) lists[all++] = num(v);
    let at = Math.imul(k, 0x9E3779B1) >>> (32 - bits); while (table[at]) at = (at + 1) & (table.length - 1); table[at] = ++i; from[i] = all;
  }
  return { table, keys, from, lists };
}
// of: what the numbers stand for (none: themselves). The same answers as the Map gave
export class Cells {
  constructor({ table, keys, from, lists }, of = null) { this.table = table; this.keys = keys; this.from = from; this.lists = lists; this.of = of; this.shift = 32 - Math.log2(table.length); this.made = []; }
  where(k) { const T = this.table, K = this.keys, m = T.length - 1; for (let at = Math.imul(k, 0x9E3779B1) >>> this.shift; ; at = (at + 1) & m) { const i = T[at]; if (!i) return -1; if (K[i - 1] === k) return i - 1; } }
  get(k) {
    const i = this.where(k); if (i < 0) return undefined; const had = this.made[i]; if (had !== undefined) return had || undefined;
    const out = []; for (let j = this.from[i]; j < this.from[i + 1]; j++) out.push(this.of ? this.of[this.lists[j]] : this.lists[j]);
    return this.made[i] = out;
  }
  delete(k) { const i = this.where(k); if (i < 0 || this.made[i] === null) return false; this.made[i] = null; return true; }
}

// everything about an area, as something postMessage carries: { say, send } (send: what goes over without a copy)
export function packArea(area, frame) {
  const { trails, lifts, spans } = area, P = area.prepared || prepareArea(area), no = new Map(trails.map((t, i) => [t, i])), fno = new Map(P.featureList.map((f, i) => [f, i])), n = trails.reduce((s, t) => s + t.pts.length, 0);
  const line = new Float64Array(2 * n), long = new Int32Array(trails.length); let k = 0; trails.forEach((t, i) => { long[i] = t.pts.length; for (const p of t.pts) { line[k++] = p.x; line[k++] = p.z; } });
  const say = {
    at: [frame.lat0, frame.lon0], lifts, spans, line, long, trails: trails.map((t) => { const o = {}; for (const q in t) if (q !== 'pts' && q !== 'samples') o[q] = t[q]; return o; }),
    index: packCells(P.index.map), featureList: P.featureList, features: packCells(P.features.map, (f) => fno.get(f)), todo: Int32Array.from(P.detail.todo, (t) => no.get(t)), detail: P.detail.waiting && packCells(P.detail.waiting, (t) => no.get(t)),
    tread: { blocks: packCells(P.tread.blocks), of: Int32Array.from(P.tread.of), no: Int32Array.from(P.tread.no) }, ladders: laddersOf(trails, P, frame), mapped: mappedOf(trails, spans),
  };
  const send = [line, long, say.todo, say.tread.of, say.tread.no, ...[say.index, say.features, say.detail, say.tread.blocks].flatMap((c) => (c ? Object.values(c) : []))].map((a) => a.buffer);
  return { say, send };
}
// and back: what parseArea and prepareArea give, in steps like areaSteps. area: filled in by them
export function openSteps(say, area) {
  const P = { featureList: say.featureList, ladders: say.ladders, mapped: say.mapped, kept: !!say.kept }, trails = area.trails = say.trails; area.lifts = say.lifts; area.spans = say.spans;
  const bare = (Kind, own) => Object.assign(new Kind([]), own);
  return [
    () => { const L = say.line; let k = 0; trails.forEach((t, i) => { const pts = t.pts = []; for (let n = say.long[i]; n > 0; n--) { pts.push({ x: L[k], z: L[k + 1] }); k += 2; } laySamples(t); }); },
    () => {
      P.index = bare(TrailIndex, { trails, map: new Cells(say.index) }); P.features = bare(FeatureIndex, { list: P.featureList, map: new Cells(say.features, P.featureList) });
      P.detail = bare(DetailIndex, { avoid: clearOf(P.features), todo: new Set(Array.from(say.todo, (i) => trails[i])), waiting: say.detail && new Cells(say.detail, trails) });
      P.tread = bare(TreadIndex, { trails, blocks: new Cells(say.tread.blocks), of: say.tread.of, no: say.tread.no }); area.prepared = P;
    },
  ];
}
// all of it for a park's map data around lat, lon
export function workOut(elements, lat, lon) { const frame = makeFrame(lat, lon), area = parseArea(elements, frame); prepareArea(area); return packArea(area, frame); }
