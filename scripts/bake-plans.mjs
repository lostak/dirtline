// The plans of house fronts, settled by wave function collapse (scripts/wfc.mjs) and written into src/facade-plan.js, where houses take them from:
// which bay of which storey has a window, another kind of window, a stairwell's small one, a balcony's French door or only wall.
// What may stand beside, over and under what is what builders do: a stairwell goes all the way up and has windows of its own, never beside another
// blank stretch; balcony doors stand where there is a balcony; a row of the other windows is never one alone up and down.
// Run: node scripts/bake-plans.mjs   (tests/facadeplan.accuracy.test.js checks that the file holds what this makes)
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { collapse } from './wfc.mjs';
import { PLAN } from '../src/facade-plan.js';
const { W, H, DOOR, PLAIN, OTHER, STAIR, FRENCH, BLANK, KINDS } = PLAN;

// down: what it wants of the bay above it and below it; side: of those beside it. Rows are counted from the ground up, so "south" is the storey above
const T = (is, part, weight) => ({ is, part, weight, sides: [is + part, is, is + part, is] });
export const TILES = [T(PLAIN, '', 10), T(OTHER, 'low', 0.6), T(OTHER, 'mid', 4), T(OTHER, 'high', 0.5), T(STAIR, '', 1), T(FRENCH, 'low', 3), T(FRENCH, 'mid', 3), T(FRENCH, 'high', 3), T(BLANK, '', 1.2)];
const wall = new Set([STAIR, BLANK]);
// a: here, b: there; side: 0 below, 1 right, 2 above, 3 left
export function fits(a, b, side) {
  const [p, q] = side === 2 ? [a, b] : [b, a], of = (s) => +String(s)[0], part = (s) => String(s).slice(1);
  if (side === 1 || side === 3) return !(wall.has(a) && wall.has(b)) && !(a === FRENCH && wall.has(b)) && !(b === FRENCH && wall.has(a));
  const lo = of(p), hi = of(q); if (lo === STAIR || hi === STAIR) return lo === hi;                       // all the way up, or not at all
  if (part(p) && part(p) !== 'high') return hi === lo && part(q) !== 'low'; if (part(q) && part(q) !== 'low') return false;   // one over the other: at least two storeys of the other windows, and balcony doors from the first balcony to the last
  if (hi === BLANK) return lo === BLANK || lo === PLAIN; if (lo === BLANK) return hi === BLANK || hi === PLAIN;
  return true;
}
// what each kind of plan is for: only(x, y, what stands there), how likely, and what a finished one has to have
const count = (g, k, f) => { let n = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y * W + x] === k && f(x, y)) n++; return n; };
const near = (x) => Math.abs(x - DOOR) <= 3;
export const RULES = {
  // the wall with the door: over it the stairs, or a window; seldom only wall, and none close by
  front: { only: (x, y, t) => t !== FRENCH && !(t === BLANK && (near(x) || y === 0)) && !(x === DOOR && t === BLANK), weigh: (x, y, t) => (t.is === STAIR ? (x === DOOR ? 14 : 0.1) : t.is === BLANK ? 0.4 : 1), twin: true, good: (g) => count(g, STAIR, (x) => near(x) && x !== DOOR) === 0 && count(g, OTHER, () => true) < 50 },
  // the same with a balcony along each storey but the lowest: a French door over the door, others along it, up to the last that has one (DECKS)
  deck: { only: (x, y, t, part) => t !== STAIR && t !== BLANK && !(t === FRENCH && part !== (y === 1 ? 'low' : y === PLAN.DECKS ? 'high' : y > 1 && y < PLAN.DECKS ? 'mid' : '-')) && !(x === DOOR && y > 0 && y <= PLAN.DECKS && t !== FRENCH), weigh: (x, y, t) => (t.is === FRENCH ? 0.9 : t.is === OTHER ? 0.6 : 1), twin: true, good: (g) => { const n = count(g, FRENCH, (_, y) => y === 1), o = count(g, OTHER, () => true); return n >= 3 && n <= 8 && o < 46; } },
  // the others: a bathroom's or a stairwell's stretch here and there
  side: { only: (x, y, t) => t !== FRENCH, weigh: (x, y, t) => (t.is === BLANK ? 1.6 : t.is === STAIR ? 1.4 : 1), good: (g) => { const n = count(g, BLANK, () => true) + count(g, STAIR, () => true); return n >= 14 && n <= 40 && count(g, OTHER, () => true) < 50; } },
  // walls with one window or two: always windows
  small: { only: (x, y, t) => t === PLAIN || t === OTHER, good: (g) => count(g, OTHER, () => true) < 50 },
};
export function make(kind, seed) {
  const R = RULES[kind], w = R.twin ? W / 2 + 1 : W, around = (c) => { for (let y = 0; y < H && !R.twin; y++) { const a = TILES[c[y * W + W - 1]], b = TILES[c[y * W]]; if (!fits(a.is, b.is, 1)) return false; } return true; };   // (it goes round: a wall may have more bays than a plan. Fronts are the same to both sides of the door: half of one is settled, and so it does by itself)
  const whole = (c) => Array.from({ length: W * H }, (_, i) => { const x = i % W; return TILES[c[Math.floor(i / W) * w + (x < w ? x : W - x)]].is; });
  const r = collapse({ w, h: H, tiles: TILES, seed, fits, only: (x, y, t) => R.only(x, y, t.is, t.part), weigh: R.weigh, good: (c) => around(c) && (!R.good || R.good(whole(c))), tries: 4000 });
  if (!r) throw new Error(`no ${kind} plan from seed ${seed}`); return whole(r.cells).join('');
}
export const all = () => KINDS.flatMap(([kind, n], k) => Array.from({ length: n }, (_, i) => make(kind, 100 * (k + 1) + i)));
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const f = new URL('../src/facade-plan.js', import.meta.url), s = readFileSync(f, 'utf8'), P = all(); writeFileSync(f, s.replace(/(\/\/ baked>\n)[\s\S]*?(\/\/ <baked)/, (_, a, b) => a + 'export const PLANS = [\n' + P.map((p) => `  '${p}',\n`).join('') + '];\n' + b));
  for (const p of P) { console.log(''); for (let y = H - 1; y >= 0; y--) console.log(p.slice(y * W, y * W + W).replace(/./g, (c) => '.o:F '[c] + ' ')); }
}
