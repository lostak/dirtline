// City downhills: from the walls above a town down its stairs and lanes, laid over the town's own ways on the map (© OpenStreetMap contributors, ODbL). What is ridden there
// is paved: src/lane.js lays the stones, the steps and the walls beside them. CITY: what each town has. Pure (tests/city.accuracy.test.js); scripts/bake-spots.mjs puts them among the trails.
import { unpackLine, tileRect } from './geo.js';

export const CITY = {
  // from the top of the Righi funicular, on the old walls of Genoa, to the Largo della Zecca: by the steps of the Porta delle Chiappe and the Salita di San Nicolò, and by the Salita Emanuele Cavallo and the
  // terrace of Castelletto. lane: from which m on it is paved (p), paved in steps (s) or a road of the town's (r); pieces: src/pieces.js
  genoa: [
    { id: 9900000001, name: 'Righi to the Zecca', dh: 3, lane: 'p0 s28 p584 s629 p1016 s1040 p1126 s1280 p1344 r1360 p1486 s1709 p1768 s1805 r1821 p1912', pieces: '0.0.270 0.1.502 3.1.640 0.1.740 3.1.846 0.1.1064 0.1.1210 0.0.1575 0.1.1650 0.1.1926',
      line: "yunvsAy_m`Pt@jAxCkFzA~Bz@^zG`HfKt@pB_AfEKr@vEMxWbBh@pHvFmFtFnD^lKjFnJvMqBjD`C^jAIpChCfPxTaC`Ez@tAjBjGbB~A`CvJe@H?j@bAh@m@~@pClOgOjBdFjGlEjEpH~EF^OTcFtB?j@lEtC|QvQxBtAjG~BfDvCfPRhO`KdKvJ`NbPEjDhBtGnJlTpHvKhIlJF^URmF_CWTF^`NvIv[jO`C^jBsAdKcR|@aC|@i@rAI~ItDnETrAtFjAu@\\~@zBiBxBaAbHS|P~DrXlKzA?hBk@`JkFhBi@bBKhI`@xStGlL~BzLtAhH`ClAUxNtEd@_@`CmOt@Sd@~EFlI}@tKcAvG{A`GwE~FUtBNtAdFkDfC_DzH`FrAmKbAyUdA_BxHvMbGyWfEcV\\UrB~@nIlKrRbPhC~DfEtDrA^hCJjA~@lAtBl@tBrWkCNlK~IHnDUvUlK~O_@bYkG`CaAnEIe@aJDuA",
      grade: '3 -2 3 -8 -8 -3 3 2 -8 2 4 -4 -13 -15 -3 86 26 -69 -45 4 0 -13 0 79 -21 -46 -12 5 1 5 42 -32 -21 12 0 32 -19 -36 39 90 5 -44 -59 -13 -3 9 37 70 -73 -38 -5 5 0 -1 7 5 -18 22 11 6 -24 -1 4 -6 -5 1 -4 0 6 2 -2 3 0 -2 0 2 -2 8 25 50 73 -52 -51 -34 -19 -6 -2 0 -3 -3 4 15 3 3 11 -12 -24 9 8 -8 4 9 2 -13 -4 0 -1 1 2 -1 0 2 4 11 3 1 -9 -2 5 -7 3 0 -3 -2 2 -2 -2 5 -1 -3 5 -5 1 33 17 16 45 34 22 5 -3 10 3 -49 -35 -17 -39 -27 21 21 6 -7 -14 -24 14 18 20 7 6 8 9 18 10 -27 -19 -7 -4 -8 -7 -4 -6 -7 1 7 -12 12 10 -6 1 -1 -18 8 5 2 -11 -3 5 6 4 5 9 9 11 12 9 8 8 11 -4 -5 -24' },
    { id: 9900000002, name: 'Castelletto Line', dh: 2, lane: 'r0 p305 s368 p405 r452 s522 p670 s787 p969 r1068 s1274 p1305 r1322 p1527 s1594 p1688 s1715 p1842', pieces: '0.0.566 0.0.650 0.1.712 3.0.786 0.1.862 0.0.1046 0.0.1582',
      line: "shkvsAcwp`Pt\\yPb_@mUlm@}g@|@iCz@kHjBcJbBuD|EkHfD`HvDu@lLu@`CjCfOlMlAR`N_Ad@tAwCvPOxNxCb^\\j@l@HbB_@d@bN~ChD|@vCxCvN~IxZpCjHpMvNxObO`CjD~DtDbRjLpCjAnPvS~_@hr@~JvOjG`DpH^hCt@`ChAzGvGjGh@N`Al@^rMtFjGjFbLvL`D~B~[nSz]vO~Ct@fg@tEGtAd@TVaB~Cj@UjFhC~@{AvJ|VaA|a@j@tAjJ`BjFpCvGjG`KtKHpCjFzL`A|FbUjGb]d@vI]xVm@^cN?kA~BjAjAe@jD~D~CU`DiDkA{@`FwDt@aDjLcBvJtFt@m@jFm@tBkMUaCiA",
      grade: '-34 -4 1 1 2 1 -3 2 3 -2 5 7 -1 1 2 1 0 1 2 0 0 2 -6 -4 -2 1 -1 20 61 -49 -29 -3 1 11 -12 -1 -1 -14 0 -5 19 23 -9 -23 5 -11 -1 -4 -8 -7 23 1 -29 7 10 0 -6 2 7 2 -4 -3 1 7 5 1 4 7 3 4 7 3 -4 -5 -5 0 -2 -4 -2 -1 -7 -7 1 3 -4 1 6 0 -1 3 3 -2 0 -5 2 5 9 6 -11 12 -11 0 1 3 -1 1 0 -3 5 7 0 1 2 -3 -5 2 1 -1 -1 0 -4 -3 4 1 1 1 -1 4 16 3 12 -13 -2 -12 -9 0 -1 -3 2 1 0 2 1 -1 -6 -1 2 0 -3 0 22 -1 -21 10 8 -8 -8 -1 0 2 -4 -6 -5 3 1 -4 -5 14 27 -6 -28 -8 13 16 25 -35 6 -12 -7 2 26 34 -36 0 0 -7 11' },
  ],
};
export const WIDE = 3.4;   // m, a lane
// as ways of the map's own kind, for the spot's file of trails
export const cityWays = (id) => (CITY[id] || []).map((c) => ({ type: 'way', id: c.id, tags: { highway: 'path', name: c.name, bicycle: 'designated', oneway: 'yes', 'mtb:scale:imba': String(c.dh), 'dirtline:lane': c.lane, 'dirtline:pieces': c.pieces }, geometry: unpackLine(c.line) }));
// a place's ways with its town's lines among them (fresh from the map they are not)
export const withCity = (ways, id) => (!CITY[id] || ways.some((w) => w.tags && w.tags['dirtline:lane']) ? ways : [...ways, ...cityWays(id)]);
// 'p0 s188 r743' -> [{ k: 'p', s: 0 }, { k: 's', s: 188 }, { k: 'r', s: 743 }]
export const laneFrom = (t) => String(t || '').split(' ').filter((q) => /^[psr]\d+$/.test(q)).map((q) => ({ k: q[0], s: Number(q.slice(1)) }));
// what is underfoot s m along one
export function kindAt(lane, s) { let k = 'r'; for (const q of lane) { if (q.s > s) break; k = q.k; } return k; }
export const STAIR = { TREAD: 1.4, RISE: 0.1, EDGE: 0.07 };   // m from step to step, how high one is, how long its edge takes
// how far the stones lie over or under the line of the hill s m along the lane where it has steps: each tread is flatter than the hill, then it drops (dir 1: downhill with s, -1: uphill)
export function stair(s, dir = 1) { const q = s / STAIR.TREAD - Math.floor(s / STAIR.TREAD), e = STAIR.EDGE / STAIR.TREAD, u = q < 1 - e ? q / (1 - e) : (1 - q) / e; return STAIR.RISE * (u - 0.5) * (dir < 0 ? -1 : 1); }
// The heights the land comes with were taken from above, roofs and trees and all: among houses a lane that runs down all its way in truth went up 5 to 9 m in places. grade: how far to take the
// ground off those heights, or put it on, in tenths of a metre every EVERY m along the line (scripts/grade-city.mjs works it out), all of it within FULL m of the line, none OUT m from it
export const GRADE = { EVERY: 10, FULL: 10, OUT: 45, SOFT: 12, FALL: 0.02 };
const grades = new Map(), m2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
// the points of a town's lines near this frame, each with its d m
export function gradePoints(frame, all = CITY) {
  const out = []; if (!frame) return out; for (const L of Object.values(all)) for (const c of L) {
    if (!c.grade) continue; if (!grades.has(c)) grades.set(c, { at: unpackLine(c.line), d: (Array.isArray(c.grade) ? c.grade : c.grade.split(' ')).map((v) => Number(v) / 10) }); const { at, d } = grades.get(c); if (Math.abs(at[0].lat - frame.lat0) > 0.15 || Math.abs(at[0].lon - frame.lon0) > 0.2) continue;
    const P = at.map((q) => ({ x: (q.lon - frame.lon0) * frame.kx, z: -(q.lat - frame.lat0) * frame.kz })); let s = 0, k = 0; for (let i = 1; i < P.length; i++) { const l = Math.sqrt(m2(P[i], P[i - 1])); while (k < d.length && k * GRADE.EVERY <= s + l + 1e-6) { const t = l ? (k * GRADE.EVERY - s) / l : 0; out.push({ x: P[i - 1].x + (P[i].x - P[i - 1].x) * t, z: P[i - 1].z + (P[i].z - P[i - 1].z) * t, d: d[k++] }); } s += l; }
  } return out;
}
// how far the ground at (x, z) is put up (m), by the points near it
export function gradeAt(P, x, z) { let near = Infinity, a = 0, b = 0; for (const p of P) { const q = (p.x - x) ** 2 + (p.z - z) ** 2; if (q > GRADE.OUT ** 2) continue; if (q < near) near = q; const k = Math.exp(-q / (2 * GRADE.SOFT ** 2)); a += k * p.d; b += k; } if (!b) return 0; const t = Math.max(0, Math.min(1, (GRADE.OUT - Math.sqrt(near)) / (GRADE.OUT - GRADE.FULL))); return a / b * t * t * (3 - 2 * t); }
// a tile's heights H (256 x 256) put right, in place. Returns which it changed: { idx, h } or null
export function gradeTile(H, frame, z, tx, ty, P = gradePoints(frame)) {
  if (!P.length) return null; const { x0, x1, z0, z1 } = tileRect(frame, z, tx, ty), m = GRADE.OUT, near = P.filter((p) => p.x > x0 - m && p.x < x1 + m && p.z > z0 - m && p.z < z1 + m); if (!near.length) return null; const idx = [], h = []; const u = (x1 - x0) / 256, v = (z1 - z0) / 256;
  for (let j = 0; j < 256; j++) { const wz = z0 + (j + 0.5) * v, row = near.filter((p) => Math.abs(p.z - wz) < m); if (row.length) for (let i = 0; i < 256; i++) { const d = gradeAt(row, x0 + (i + 0.5) * u, wz); if (d) { const k = j * 256 + i; H[k] += d; idx.push(k); h.push(H[k]); } } }
  return idx.length ? { idx: Uint32Array.from(idx), h: Float32Array.from(h) } : null;
}
