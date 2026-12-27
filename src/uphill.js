// Houses on a slope: the uphill side stands in the ground. A door there is as high as the ground before it, not half under it, and a window the ground
// would cover isn't there: that part of the wall is a cellar's. Pure (tests/uphill.accuracy.test.js); src/buildings.js builds the walls by it, and
// whatever hangs on windows or doors asks isSunk and b.doorUp.
import { BAY, COAT } from './facade-paint.js';
import { PLAN, bayOf, landing } from './facade-plan.js';

// a window's place in its bay: [half its width, from .. to: how high over the storey's floor], m in the picture (src/facade-paint.js), a little generous
export const HOLE = { [BAY.SHUTTERS]: [0.98, 0.84, 2.3], [BAY.CASEMENT]: [0.8, 0.73, 2.3], [BAY.PAIR]: [0.98, 0.65, 2.3], [BAY.SASH]: [0.6, 0.57, 2.3], [BAY.PICTURE]: [1.12, 0.64, 2.3], [BAY.SMALL]: [0.4, 1.15, 2.1] };
export const UPHILL = { DOOR: 0.22, HEAD: 2.35, DECK: 0.45, SILL: 0.08, HALF: 0.55, OUT: 0.35, LOST: 0.9, WIDE: 1.24, STEP: 0.4, SHOE: 0.12, FRAME: 0.66, TALL: 2.3, SKIN: 0.012,
  OVER: 0.3, CLEAR: 0.22, ROOFLET: 3.02, STRIP: 0.56 };   // m of ground before a door that lift it; that a door needs under the eaves; lifted more than this it stands in the way of a balcony over it, and that hangs a storey higher (src/shopfront.js firstDeck); of wall there has to be under a window; to each side of a door's middle; out of the wall where the ground is looked at; under this much a door that can't be lifted is left out; half the picture of a door with its lamp; ground that a way out other than the front door puts up with; as high as the step before a door is, so much of its picture is behind that; half a door with its frame, and how high; how far the changed walls stand before the old ones (less than any trim does)
const COURSE = { [COAT.SIDING]: COAT.M / 12, [COAT.LOGS]: COAT.M / 8, [COAT.BRICK]: COAT.M / 13 };   // m
// how far the door is lifted. up(s): how high the ground is over the house's floor, s m along the door's wall; s: the door's middle, h: how high the walls are
// (by whole courses of what the wall is clad with, so they meet)
export function doorLift(up, s, h, coat) { const l = Math.max(up(s - UPHILL.HALF), up(s), up(s + UPHILL.HALF)), step = COURSE[coat] || 0.05; return l > UPHILL.DOOR ? Math.max(0, Math.floor(Math.min(Math.ceil(l / step - 0.2) * step, h - UPHILL.HEAD) / step + 1e-6) * step) : 0; }
// Where the earth took a window but there is wall enough over it, a cellar has a small one, a hand over the ground; and over a lifted door, which stands in the
// way of the window upstairs, the stairs have theirs a little higher. UPHILL.OVER: m from the ground up to it; CLEAR: of wall between it and what is over it;
// ROOFLET: how high over a door's sill the little roof meets the wall; STRIP: half the width of the piece of wall it comes in, in the picture's metres
const [, LOW, HIGH] = HOLE[BAY.SMALL];
// the windows of a wall that aren't there: a Set of storey * 100 + bay, or null. L: how long it is, w: its bays (src/buildings.js baysOf), door: the door's bay or 255, lift: how far that is up; lost: the door isn't there either
// H: how high the wall is there, deck: which storey has the balcony (0: none). The Set's lights: Map bay -> how high the storey of its small window begins; over: up to where the
// door's piece of wall may go, when the window over it stays
export function sunkBays(S, plan, L, w, door, up, lift = 0, lost = false, { H = 0, deck = 0 } = {}) {
  if (!w.n) return null; const out = new Set(), v = S.floor / BAY.H, u = 1 / (w.k * BAY.W), F = S.floor; out.lights = new Map();
  const whatAt = (c, j) => bayOf(plan, S.seed, door, c, j, S.ground < BAY.GARAGE), sillAt = (c, j) => { const q = whatAt(c, j), o = HOLE[!j ? S.ground : q === PLAN.OTHER ? S.other : S.upper]; return q === PLAN.FRENCH || !o ? 0 : q === PLAN.STAIR ? LOW * v + Math.max(0, landing(j, S.storeys)) * F : o[1] * v; };
  // room for a small window in bay c that begins y m up, under storey j's window
  const light = (c, y, j) => { const top = y + (HIGH - LOW) * v + UPHILL.CLEAR; if (S.hut || top > H || (j < S.storeys && top > j * F + sillAt(c, j)) || (deck >= j && top > deck * F)) return; out.lights.set(c, y - LOW * v); };
  for (let c = 0; c < w.n; c++) {
    const s = L / 2 + (c + 0.5 - w.n / 2) / w.k; if (c === door) { if (lost) out.add(c); if (lift) { let j = 1; if (S.storeys > 1 && lift + (deck === 1 ? UPHILL.TALL + 0.05 : UPHILL.ROOFLET) <= F + sillAt(c, 1)) out.over = F + Math.max(0, sillAt(c, 1) - 0.1); else { for (; j * F < lift + F - 0.05; j++) out.add(j * 100 + c); if (S.storeys > 1 && !lost) light(c, lift + UPHILL.ROOFLET + 0.1, j); } } }
    let was = -1, high = 0; for (let j = c === door ? 1 : 0; j < S.storeys; j++) {
      const what = bayOf(plan, S.seed, door, c, j, S.ground < BAY.GARAGE), o = HOLE[what === PLAN.STAIR ? BAY.SMALL : !j ? S.ground : what === PLAN.OTHER ? S.other : S.upper], half = o ? o[0] * u : 0.6, sill = (o && what !== PLAN.FRENCH ? o[1] * v : UPHILL.STEP) + (what === PLAN.STAIR ? Math.max(0, landing(j, S.storeys)) * S.floor : 0);
      const g = Math.max(up(s - half), up(s), up(s + half)); if (g <= j * S.floor) break; if (g > j * S.floor + sill - UPHILL.SILL) { out.add(j * 100 + c); was = what === PLAN.BLANK ? -1 : j; high = g; }
    }
    if (was >= 0 && c !== door) light(c, high + UPHILL.OVER, was + 1);
  }
  return out.size || out.over ? out : null;
}
// the small window of bay c in wall i: [from, to] m over the house's floor, or null
export const lightAt = (b, i, c) => { const y = b.sunk && b.sunk[i] && b.sunk[i].lights && b.sunk[i].lights.get(c); return y === undefined || y === null || y === false ? null : [y + LOW * b.style.floor / BAY.H, y + HIGH * b.style.floor / BAY.H]; };
export const isSunk = (b, i, c, j) => !!(b.sunk && b.sunk[i] && b.sunk[i].has(j * 100 + c));
// where a strip along a wall that starts in A, L long, runs from y0 up to y1: [[from, to] ...], in two where a lifted door stands in its way (b.doorS: the door's middle along the wall b.front)
export function aroundDoor(b, A, L, y0, y1) {
  if (!b.doorUp || !b.front || A[0] !== b.front[0][0] || A[1] !== b.front[0][1]) return [[0, L]];
  const y = b.base + b.doorUp, s = b.doorS; if (y1 <= y || y0 >= y + UPHILL.TALL) return [[0, L]];
  return [[0, s - UPHILL.FRAME], [s + UPHILL.FRAME, L]].filter(([a, c]) => c - a > 0.05);
}
// what of such a wall changes. w: its bays, hl: half its length, at: the door's bay, lift: how far that is up, sunk: from sunkBays. mid, half: the door's own
// piece of wall, m from the wall's middle; stretches: [from, to, up to which storey it is bare] of the rest, as few as there can be. (Windows are wider
// than a door: to both sides of a lifted one the wall is bare too, or slivers of the window over it would show.)
export function columns(w, hl, at, lift, sunk) {
  const mid = (at + 0.5 - w.n / 2) / w.k, half = Math.min(0.5, UPHILL.WIDE / BAY.W) / w.k, stretches = [];
  for (let c = 0, s = -hl; c < w.n; c++) {
    let k = lift && c === at ? 1 : 0; for (const q of sunk || []) if (q % 100 === c) k = Math.max(k, Math.floor(q / 100) + 1);
    const to = c === w.n - 1 ? hl : (c + 1 - w.n / 2) / w.k, put = (a, b) => { const l = stretches[stretches.length - 1]; if (!k || b - a < 1e-6) return; if (l && l[2] === k && l[1] === a) l[1] = b; else stretches.push([a, b, k]); };
    if (lift && c === at) { put(s, mid - half); put(mid + half, to); } else put(s, to); s = to;
  }
  return { mid, half, stretches };
}
