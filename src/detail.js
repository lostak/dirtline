// Trail texture: rock gardens and root sections on technical trails, read from OpenStreetMap's tags
// (mtb:scale, difficulty, surface). Real singletrack isn't a smooth ribbon: a black trail crosses roots and
// rocks every few metres, a green one runs smooth. Items are planned once per trail (seeded, so a trail is
// always the same), kept in a spatial index that physics reads as small bumps (Terrain.height), drawn
// instanced only near the rider (src/world.js), and their roughness is what world.surface() reports
// as s.rough for the bike's trail chatter. Pure (no three.js).
import { hashStr, rng } from './geo.js';
import { walker } from './trails.js';

const num = (v) => { const m = /^\s*(\d)/.exec(v || ''); return m ? Number(m[1]) : null; };

// How technical a trail is, 0 (smooth gravel) .. 1 (rock and roots the whole way).
export function trailTech(t) {
  const tags = t.tags || {};
  const sc = num(tags['mtb:scale:dh'] ?? tags['mtb:scale']);
  let k;
  if (sc != null) k = [0.05, 0.25, 0.5, 0.72, 0.9, 0.95, 0.95][Math.min(6, sc)];
  else if (t.diff >= 0) k = [0.12, 0.28, 0.5, 0.7, 0.85][Math.min(4, t.diff)];
  else k = t.kind === 'track' ? 0.04 : t.kind === 'path' ? 0.3 : 0.25;
  const surf = tags.surface || '';
  if (/^(rock|stone|bare_rock)$/.test(surf)) k += 0.3;
  else if (/^roots?$/.test(surf)) k += 0.2;
  else if (/^(gravel|fine_gravel|compacted|asphalt|paved|concrete|paving_stones)$/.test(surf)) k *= 0.35;
  // machine-built flow and jump lines are groomed smooth
  if (/\b(flow|jump)/i.test(t.name || '') || /^(dirt_jump)$/.test(tags['mtb:type'] || '')) k *= 0.5;
  if (t.kind === 'track') k = Math.min(k, 0.2);
  return Math.max(0, Math.min(1, k));
}

// smooth 1-D value noise in 0..1
const h1 = (n, s) => { const x = Math.sin(n * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };
export const vnoise = (x, s) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return h1(i, s) * (1 - u) + h1(i + 1, s) * u; };
// the same noise for a walk along a trail: x creeps up, so the lattice values are kept until x crosses a cell
// (Math.sin on large arguments was a good share of planning a park's rocks and roots at load)
export function walkNoise(s) {
  let ci = NaN, a = 0, b = 0;
  return (x) => {
    const i = Math.floor(x);
    if (i !== ci) { a = i === ci + 1 ? b : h1(i, s); b = h1(i + 1, s); ci = i; }
    const f = x - i, u = f * f * (3 - 2 * f);
    return a * (1 - u) + b * u;
  };
}

// Items along one trail: rocks { kind: 'rock', x, z, r, h, yaw, tone } and roots { kind: 'root', x, z,
// dx, dz (axis), len, th, bow, wave (m sideways: rootBend), thin, tone }, the thick end at the tree's side, with thinner
// arms (arm: true) splitting off. Sections: stretches ~20-40 m long where the noise along the trail passes a
// threshold that drops as the trail gets more technical; each section is rocky or rooty.
// avoid(x, z) -> true where nothing goes (jumps, berms).
const LEAST = 0.08;   // (a trail less technical than that has none)
export function planTrail(t, avoid) { const g = planning(t, avoid); let r; do r = g.next(); while (!r.done); return r.value; }
// the same a bit at a time, for while one rides
export function* planning(t, avoid = () => false) {
  const out = []; let n = 0;
  if (t.kind === 'run' || !t.pts || t.pts.length < 2 || !(t.len > 8)) return out;
  const tech = t.tech ?? trailTech(t);
  if (tech < LEAST) return out;
  const r = rng(hashStr('detail:' + t.id)), seed = (hashStr(t.id) % 997) / 7;
  const half = t.width / 2, surf = (t.tags && t.tags.surface) || '';
  const thr = 1 - tech * 0.85;                 // tech 0.5: ~45% of the trail in sections; tech 0.9: ~75%
  const rootBias = /^roots?$/.test(surf) ? 0.85 : /^(rock|stone|bare_rock)$/.test(surf) ? 0.1 : 0.45;
  let nextRoot = 0;
  const secN = walkNoise(seed), rootN = walkNoise(seed + 5);
  const at = walker(t.pts); let cell = NaN;
  for (let s = 2; s < t.len - 2; s += 0.5) {
    if (!(++n & 63)) yield;
    // the noise runs from one lattice value to the next: where both are under the threshold there is nothing for 28 m
    const u = s / 28 + seed, i = Math.floor(u); if (i !== cell) { cell = i; if (h1(i, seed) < thr && h1(i + 1, seed) < thr) { const on = 2 + 0.5 * Math.floor(((i + 1 - seed) * 28 - 2) / 0.5 - 1); if (on > s) s = on; } }
    const sec = secN(s / 28 + seed);
    if (sec < thr) continue;
    const p = at(s), nx = -p.dz, nz = p.dx;
    const rooty = rootN(s / 60 + seed * 3) < rootBias;
    const strength = Math.min(1, (sec - thr) / (1 - thr + 1e-6) * 1.6);   // denser toward a section's heart
    if (rooty) {
      if (s < nextRoot) continue;
      const gap = r(); nextRoot = s + 0.35 + gap * gap * 3.6 / (0.4 + strength);   // a tree's roots come close together, then a gap
      const ang = (r() - 0.5) * 1.2, ca = Math.cos(ang), sa = Math.sin(ang);
      const ax = nx * ca + p.dx * sa, az = nz * ca + p.dz * sa;     // across the trail, angled
      let off = (r() - 0.5) * half * 0.6, x = p.x + nx * off, z = p.z + nz * off;
      if (avoid(x, z)) continue;
      let len = t.width + 0.8 + r() * 1.2; const side = r() < 0.5 ? -1 : 1;             // which side the tree is on
      // about half of them give out partway across, on the tree's side (which half: from gap, so no other draw moves)
      if (gap * 7.31 % 1 < ROOTS.SHORT) { len *= 0.5; off -= side * half * 0.6; x = p.x + nx * off; z = p.z + nz * off; }
      const girth = r(), root = { kind: 'root', x, z, dx: ax * side, dz: az * side, len, th: ROOTS.TH[0] + girth * girth * ROOTS.TH[1] * (0.5 + tech), bow: (r() - 0.5) * 0.6, wave: (r() - 0.5) * 0.5, thin: 0.6, tone: r() };
      out.push(root);
      for (let k = r() < 0.6 ? 1 : r() < 0.5 ? 2 : 0; k > 0; k--) {
        const at = -0.32 + r() * 0.4, a = (r() < 0.5 ? -1 : 1) * (0.4 + r() * 0.5), c = Math.cos(a), n = Math.sin(a), l = 0.5 + r() * 0.7, o = rootBend(root, at);
        const dx = root.dx * c - root.dz * n, dz = root.dz * c + root.dx * n, sx = x + root.dx * at * len - root.dz * o, sz = z + root.dz * at * len + root.dx * o;
        const cx = sx + dx * l * 0.42, cz = sz + dz * l * 0.42;
        if (!avoid(cx, cz)) out.push({ kind: 'root', arm: true, x: cx, z: cz, dx, dz, len: l, th: root.th * (0.5 + r() * 0.2), bow: (r() - 0.5) * 0.4, wave: 0, thin: 0.8, tone: root.tone });
      }
    } else {
      // rocks per half metre of trail: ~1.1 per metre at tech 1 in a section's heart
      if (r() > tech * 0.55 * strength + 0.04) continue;
      // big rocks sit toward the edges on easier trails, anywhere on hard ones
      let lat = (r() * 2 - 1);
      if (tech < 0.6) lat = Math.sign(lat || 1) * (0.55 + 0.45 * Math.abs(lat));
      const big = r();
      const rad = 0.09 + 0.36 * big * big * (0.45 + tech * 0.7);
      const off = lat * (half + 0.15);
      const x = p.x + nx * off, z = p.z + nz * off;
      if (avoid(x, z)) continue;
      out.push({ kind: 'rock', x, z, r: rad, h: rad * (0.35 + r() * 0.3), yaw: r() * 6.283, tone: r() });
    }
  }
  return out;
}

// how far sideways a root runs from its straight axis, t along it (-0.5 the thick end .. 0.5): a bow and a wave.
// Its thickness there against its middle: rootThick. The drawn root (src/rocks.js ROOT_GLSL) bends the same way.
export const rootBend = (it, t) => (it.bow || 0) * 4 * t * t + (it.wave || 0) * Math.sin(t * 6.2832);
export const rootThick = (it, t) => 1 - (it.thin || 0) * t;
// A trail's roots are worn into it: most are thin, half reach only partway over, and each comes and goes along its
// length, a stretch of it under the dirt every WAVE metres or so. How much of it stands clear at t: 0 (buried) .. 1.
export const ROOTS = { TH: [0.034, 0.062], SHORT: 0.45, WAVE: 1.7, OUT: 0.62, SWING: 0.8 };
export const rootOut = (it, t) => Math.min(1, Math.max(0, ROOTS.OUT + ROOTS.SWING * Math.sin(t * it.len * 6.2832 / ROOTS.WAVE + ((it.bow || 0) + (it.wave || 0)) / it.th)));
export const ROOT_DIVE = 0.4;   // m: at each end a root goes down into the soil over this length

// Bump height of one item at (x, z): rocks are low domes, roots rounded ridges across the trail.
export function itemHeight(it, x, z) {
  const ex = x - it.x, ez = z - it.z;
  if (it.kind === 'rock') {
    const q = (ex * ex + ez * ez) / (it.r * it.r);
    if (q >= 1) return 0;
    const k = 1 - q; return it.h * k * Math.sqrt(k);
  }
  const along = ex * it.dx + ez * it.dz;
  if (along < -it.len / 2 || along > it.len / 2) return 0;
  const t = along / it.len, th = it.th * rootThick(it, t), w = th * 1.3, u = -ex * it.dz + ez * it.dx - rootBend(it, t);
  if (u <= -w || u >= w) return 0;
  const k = 1 - (u * u) / (w * w);
  const taper = Math.min(1, (it.len / 2 - Math.abs(along)) / ROOT_DIVE, rootOut(it, t));     // roots dive into the soil at the ends, and here and there between
  return th * k * k * taper;
}

// m: the squares the trails that aren't planned yet are noted in, how far to a trail's side its rocks and roots reach
export const LATER = { CELL: 32, REACH: 8 };
export class DetailIndex {
  constructor(items, cell = 8) {
    this.cell = cell; this.map = new Map(); this.items = items; this.index(items); this.waiting = null; this.todo = null; this.now = null; this.sift = null;
  }
  // A park has hundreds of trails and the start needs the few beside it: these are planned when something first asks about the ground they
  // run over, the others bit by bit while one rides (work). Which rocks there are goes by the trail alone, so it comes to the same.
  // sift(items): what of them may stay (none under a deck or on a road; src/world.js)
  later(trails, avoid) {
    const W = this.waiting = new Map(), c = LATER.CELL, R = LATER.REACH; this.avoid = avoid; this.todo = new Set();
    for (const t of trails) {
      if (t.kind === 'run') continue; t.tech = trailTech(t); if (t.tech < LEAST || !t.pts || t.pts.length < 2) continue; this.todo.add(t);
      let qa = NaN, qb = NaN, qc = NaN, qd = NaN;
      for (let i = 1; i < t.pts.length; i++) {
        const p = t.pts[i - 1], q = t.pts[i], a = Math.floor((Math.min(p.x, q.x) - R) / c), b = Math.floor((Math.max(p.x, q.x) + R) / c), d = Math.floor((Math.min(p.z, q.z) - R) / c), e = Math.floor((Math.max(p.z, q.z) + R) / c);
        if (a === qa && b === qb && d === qc && e === qd) continue; qa = a; qb = b; qc = d; qd = e;
        for (let i = a; i <= b; i++) for (let j = d; j <= e; j++) { const k = i * 73856093 ^ j * 19349663, l = W.get(k); if (!l) W.set(k, [t]); else if (l[l.length - 1] !== t) l.push(t); }
      }
    }
    if (!this.todo.size) this.waiting = null; return this;
  }
  // the trails over the ground x0 .. x1, z0 .. z1, now
  need(x0, z0, x1, z1) {
    const c = LATER.CELL, b = Math.floor(x1 / c), d = Math.floor(z1 / c);
    for (let i = Math.floor(x0 / c); i <= b; i++) for (let j = Math.floor(z0 / c); j <= d; j++) { const k = i * 73856093 ^ j * 19349663, l = this.waiting && this.waiting.get(k); if (l) { this.waiting.delete(k); for (const t of l) if (this.todo.has(t)) this.plan(t, Infinity); } }
  }
  plan(t, until) {
    const g = this.now && this.now.t === t ? this.now.g : planning(t, this.avoid); let r; do r = g.next(); while (!r.done && performance.now() < until);
    if (!r.done) { this.now = { t, g }; return false; } if (this.now && this.now.t === t) this.now = null; this.todo.delete(t); if (!this.todo.size) this.waiting = null;
    const own = this.sift ? this.sift(r.value) : r.value; for (const it of own) this.items.push(it); this.index(own); return true;
  }
  // some more of the others; true: there are none left
  work(until) { while (this.waiting && performance.now() < until) { const t = this.now ? this.now.t : this.todo.values().next().value; if (!this.plan(t, until)) break; } return !this.waiting; }
  all() { this.work(Infinity); return this.items; }
  // how far from its centre an item reaches
  static reach(it) { return it.kind === 'rock' ? it.r : it.len / 2 + 0.2 + Math.abs(it.bow || 0) + Math.abs(it.wave || 0); }
  index(items) {
    const cell = this.cell;
    for (const it of items) {
      const R = DetailIndex.reach(it);
      for (let cx = Math.floor((it.x - R) / cell); cx <= Math.floor((it.x + R) / cell); cx++)
        for (let cz = Math.floor((it.z - R) / cell); cz <= Math.floor((it.z + R) / cell); cz++) {
          const k = cx * 73856093 ^ cz * 19349663;
          let a = this.map.get(k); if (!a) this.map.set(k, (a = [])); a.push(it);
        }
    }
  }
  height(x, z) {
    if (this.waiting) this.need(x, z, x, z);
    const a = this.map.get(Math.floor(x / this.cell) * 73856093 ^ Math.floor(z / this.cell) * 19349663);
    if (!a) return 0;
    let h = 0;
    for (const it of a) { const v = itemHeight(it, x, z); if (v > h) h = v; }
    return h;
  }
  // take items out (e.g. where a bridge deck now carries the trail); cheap: only their own cells are touched
  drop(items) {
    if (!items.length) return;
    const gone = new Set(items), c = this.cell;
    this.items = this.items.filter((it) => !gone.has(it));
    for (const it of gone) {
      const R = DetailIndex.reach(it);
      for (let cx = Math.floor((it.x - R) / c); cx <= Math.floor((it.x + R) / c); cx++)
        for (let cz = Math.floor((it.z - R) / c); cz <= Math.floor((it.z + R) / c); cz++) {
          const k = cx * 73856093 ^ cz * 19349663, a = this.map.get(k);
          if (a) { const b = a.filter((x) => !gone.has(x)); if (b.length) this.map.set(k, b); else this.map.delete(k); }
        }
    }
  }
  add(items) { if (items.length) { this.items = this.items.concat(items); this.index(items); } }
  // items whose centre is within R of (x, z)
  // (had: only of what is planned already)
  near(x, z, R, out = [], had = false) {
    if (this.waiting && !had) this.need(x - R, z - R, x + R, z + R);
    const c = this.cell, r = Math.ceil(R / c), cx0 = Math.floor(x / c), cz0 = Math.floor(z / c), R2 = R * R, seen = new Set();
    for (let cx = cx0 - r; cx <= cx0 + r; cx++) for (let cz = cz0 - r; cz <= cz0 + r; cz++) {
      const a = this.map.get(cx * 73856093 ^ cz * 19349663); if (!a) continue;
      for (const it of a) if (!seen.has(it) && (it.x - x) ** 2 + (it.z - z) ** 2 < R2) { seen.add(it); out.push(it); }
    }
    return out;
  }
}

// Roots need trees. Where the photo shows none (share(x, z): tree cover 0..1, undefined while unknown) within REACH m of
// a root, it goes, and small stones take the place of some: open alpine trails are rocky. Returns [gone, stones].
export const ROOTED = { REACH: 5, SHARE: 0.5, DRY: 0.4 };
// tree cover as roots go by it. In dry country (1: src/climate.js juniperShare) what the photo shows dark is mostly juniper and scrub,
// whose roots go down and not out: only real woods count there, or black strokes lay across the desert
export const rootCover = (canopy, dry) => (canopy === undefined ? undefined : canopy * (1 - ROOTED.DRY * dry));
export function rootsToStones(items, share) {
  const gone = [], stones = [];
  for (const it of items) {
    if (it.kind !== 'root') continue;
    let known = false, most = 0;
    for (let k = -1; k < 8 && most < ROOTED.SHARE; k++) { const a = k * 0.7854, R = k < 0 ? 0 : ROOTED.REACH, c = share(it.x + Math.cos(a) * R, it.z + Math.sin(a) * R); if (c !== undefined) { known = true; if (c > most) most = c; } }
    if (!known || most >= ROOTED.SHARE) continue;
    gone.push(it);
    if (it.arm || it.tone > 0.6) continue;
    const q = it.tone / 0.6, o = (q - 0.5) * it.len * 0.4, rad = 0.09 + 0.15 * q * q;
    stones.push({ kind: 'rock', x: it.x + it.dx * o, z: it.z + it.dz * o, r: rad, h: rad * 0.45, yaw: q * 40, tone: (q * 7) % 1 });
  }
  return [gone, stones];
}

// Plan every trail; avoid(x, z) keeps items off jumps and berms.
export function planDetail(trails, avoid) {
  const all = [];
  for (const t of trails) { if (t.kind === 'run') continue; t.tech = trailTech(t); for (const it of planTrail(t, avoid)) all.push(it); }
  return all;
}
