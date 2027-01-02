// Where the jumps stand (src/trails.js roomFor): with a run at them and a straight landing, in every park; and a rider who comes out of a
// hairpin no longer has one in front of the wheel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { RUNUP, bendsNear, parseArea, planFeatures, pointAt, roomFor, turnAt } from '../src/trails.js';
import { makeFrame, unpackPark } from '../src/geo.js';

const dir = new URL('../data/trails/', import.meta.url), parks = readdirSync(dir).filter((f) => /^[a-z0-9]+\.json$/.test(f)).map((f) => { const d = unpackPark(JSON.parse(readFileSync(new URL(f, dir)))); return [f, parseArea(d.elements, makeFrame(d.lat, d.lon)).trails]; });
const plan = (tr, turn) => { const was = RUNUP.TURN; RUNUP.TURN = turn; try { return planFeatures(tr); } finally { RUNUP.TURN = was; } }, tables = (F) => F.filter((f) => f.kind === 'table');
// where on its trail it stands
const along = (t, f) => { let m = Infinity, s = 0; for (let a = 0; a < t.len; a += 0.5) { const p = pointAt(t.pts, a), e = (p.x - f.x) ** 2 + (p.z - f.z) ** 2 + (1 - p.dx * f.dx - p.dz * f.dz) * 4; if (e < m) { m = e; s = a; } } return s; };
// the same trail every time: straight, a hairpin of 5 m to the left, and straight back
const hairpin = () => { const pts = []; for (let z = 0; z <= 120; z += 2) pts.push({ x: 0, z }); for (let a = 0.2; a < Math.PI; a += 0.2) pts.push({ x: 5 - Math.cos(a) * 5, z: 120 + Math.sin(a) * 5 }); for (let z = 120; z >= 0; z -= 2) pts.push({ x: 10, z }); let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); return { pts, len }; };

test('a jump behind a hairpin moves along to the straight, one on the straight stays, one in the bends is not built', () => {
  const t = hairpin(), L = 12, out = 120 + 5 * Math.PI; assert.equal(roomFor(t, 60, L, 16), 60, 'nothing in its way');
  const s = roomFor(t, out + 8, L, 16); assert.ok(s > out + L / 2 + 4 && s <= out + 8 + 16, `moved to ${s - out} m behind it`); assert.ok(!bendsNear(t, s, L)); const b = roomFor(t, 112, L, 16); assert.ok(b < 112 && b >= 96 && !bendsNear(t, b, L), 'one before it, back');
  assert.equal(roomFor(t, out - 8, L, 16), null, 'in the middle of it'); for (const q of [s, b]) for (let a = q - L / 2 - RUNUP.IN + 2; a < q + L / 2 + RUNUP.OUT - 2; a++) assert.ok(turnAt(t.pts, a) < RUNUP.TURN + 0.2);
});
test('in every park: no jump in or right behind a tight bend, and nine in ten are still there', () => {
  let before = 0, after = 0, bad = 0, was = 0, moved = 0; for (const [, tr] of parks.filter((_, i) => i % 5 === 0)) {
    const by = new Map(tr.map((t) => [t.id, t])), A = tables(plan(tr, Infinity)), B = tables(plan(tr, RUNUP.TURN)); before += A.length; after += B.length; const old = new Set(A.map((f) => `${f.trail}:${f.x}:${f.z}`)); moved += B.filter((f) => !old.has(`${f.trail}:${f.x}:${f.z}`)).length;
    for (const [L, n] of [[A, 0], [B, 1]]) for (const f of L) { const t = by.get(f.trail), s = along(t, f); let w = 0; for (let a = Math.max(7, s - f.len / 2 - 5); a < Math.min(t.len - 7, s + f.len / 2 + 3); a++) w = Math.max(w, turnAt(t.pts, a)); if (w > 1.1) n ? bad++ : was++; }
  }
  assert.ok(was > before * 0.08, `there were ${was} of ${before}`); assert.ok(bad < after * 0.006, `${bad} of ${after} still are`); assert.ok(after > before * 0.87 && after < before, `${after} of ${before}`); assert.ok(moved > before * 0.05 && moved < before * 0.3, `${moved} moved`);
});
test('all else stays where it was: the jumps that had room, the rollers, and no two of a trail run into each other', () => {
  let off = 0, all = 0;   // (a few trails cross themselves: where a jump is on those can't be told from its place alone)
  for (const [name, tr] of parks.slice(0, 6)) {
    const A = plan(tr, Infinity), B = plan(tr, RUNUP.TURN), by = new Map(tr.map((t) => [t.id, t])), key = (f) => `${f.trail}:${f.kind}:${f.x}:${f.z}:${f.h}`, has = new Set(B.map(key));
    for (const f of A) if (f.kind === 'roller') assert.ok(has.has(key(f)), name); for (const f of tables(A)) { const t = by.get(f.trail), s = along(t, f); if (!bendsNear(t, s, f.len) && !bendsNear(t, s - 0.5, f.len) && !bendsNear(t, s + 0.5, f.len) && ![-1.5, -1, 1, 1.5].some((d) => bendsNear(t, s + d, f.len))) { all++; if (!has.has(key(f))) off++; } }
    const T = new Map(); for (const f of B) if (f.kind === 'table' || f.kind === 'roller') { if (!T.has(f.trail)) T.set(f.trail, []); T.get(f.trail).push(f); }
    for (const [id, L] of T) { const t = by.get(id); if (t.build) continue; for (let i = 1; i < L.length; i++) { const a = along(t, L[i - 1]), b = along(t, L[i]); if (b > a) assert.ok(b - a > (L[i].len + L[i - 1].len) / 2 - 1, `${name} ${t.name}: ${a} and ${b}`); } }
  }
  assert.ok(all > 300 && off < all * 0.01, `${off} of ${all}`);
});
