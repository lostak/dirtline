// Graphics, one by one. Low, Medium and High are three ready mixes (src/world.js QUALITY); Custom is a mix of your own: each row of the panel takes its
// part from whichever of the three you say, or turns it off. It starts as a copy of what you had. Pure: no DOM, no three.js (tests/graphics.test.js).
export const TIERS = ['low', 'medium', 'high'];
const LMH = [['low', 'Low'], ['medium', 'Med'], ['high', 'High']], OFF_ON = [['0', 'Off'], ['1', 'On']];
// k: its name in the settings; opts: [value, label]; later: only a place built anew shows it (Apply now); heavy: how much a phone pays for its highest, 1 to 3
export const GROUPS = [
  { name: 'Picture', rows: [
    { k: 'res', name: 'Sharpness', hint: 'How much of your screen’s resolution is drawn. Auto keeps it smooth', opts: [['auto', 'Auto'], ['50', '50%'], ['75', '75%'], ['100', '100%']], heavy: 3 },
    { k: 'smooth', name: 'Edge smoothing', hint: 'No jagged edges on trees, wires and roofs', opts: [['0', 'Off'], ['2', '2x'], ['4', '4x']], heavy: 3 },
    { k: 'limit', name: 'Frame limit', hint: '30 saves battery and heat', opts: [['30', '30'], ['60', '60'], ['0', 'None']] },
    { k: 'fov', name: 'Field of view', hint: 'Wide shows more and feels faster', opts: [['narrow', 'Narrow'], ['normal', 'Normal'], ['wide', 'Wide']] },
    { k: 'bright', name: 'Brightness', hint: 'For riding in the sun, or in a dark room', opts: [['dark', 'Darker'], ['normal', 'Normal'], ['bright', 'Brighter']] },
  ] },
  { name: 'World', rows: [
    { k: 'land', name: 'Terrain', hint: 'How finely hills and cliffs are shaped', opts: LMH, later: true, heavy: 2 },
    { k: 'ground', name: 'Ground texture', hint: 'Sharper aerial photos, grain in the dirt', opts: LMH, later: true, heavy: 2 },
    { k: 'view', name: 'Far mountains', hint: 'How sharp the land is out to the horizon', opts: LMH, later: true, heavy: 1 },
    { k: 'trees', name: 'Trees', hint: 'How many, and how far out they are whole', opts: LMH, later: true, heavy: 3 },
    { k: 'rocks', name: 'Rocks and jumps', hint: 'Boulders, cliffs, woodwork and trail stones', opts: LMH, later: true, heavy: 1 },
    { k: 'plants', name: 'Grass and plants', hint: 'Grass, ferns, bushes, twigs and leaves', opts: LMH, heavy: 2 },
    { k: 'towns', name: 'Towns', hint: 'Balconies, signs, streets and gardens', opts: LMH, heavy: 2 },
    { k: 'life', name: 'People and animals', hint: 'Walkers, crowds, deer and birds', opts: [['off', 'Off'], ...LMH], heavy: 1 },
  ] },
  { name: 'Light and effects', rows: [
    { k: 'shadows', name: 'Shadows', hint: 'Full: every twig and spoke throws its own', opts: [['off', 'Off'], ['soft', 'Soft'], ['full', 'Full']], later: true, heavy: 2 },
    { k: 'ao', name: 'Corner shading', hint: 'Darker where things touch', opts: OFF_ON, heavy: 1 },
    { k: 'glow', name: 'Glow', hint: 'Lamps and lit windows shine', opts: OFF_ON },
    { k: 'beams', name: 'Sunbeams', hint: 'Light through the trees', opts: OFF_ON },
    { k: 'blur', name: 'Speed blur', hint: 'The edges streak when you fly', opts: OFF_ON },
    { k: 'weather', name: 'Rain, snow and leaves', hint: 'How much of it is in the air', opts: [['off', 'Off'], ...LMH], heavy: 1 },
  ] },
];
export const ROWS = GROUPS.flatMap((g) => g.rows);
const has = (row, v) => row.opts.some(([o]) => o === v);
// a ready mix as such a list; base: the mix it began as (what Auto sharpness goes by)
export function mixOf(tier) {
  const t = TIERS.includes(tier) ? tier : 'medium', low = t === 'low', high = t === 'high';
  return { base: t, res: 'auto', smooth: low ? '0' : '4', limit: '0', fov: 'normal', bright: 'normal', land: t, ground: t, view: t, trees: t, rocks: t, plants: t, towns: t, life: t, shadows: high ? 'full' : 'soft', ao: high ? '1' : '0', glow: '1', beams: '1', blur: low ? '0' : '1', weather: t };
}
// what was stored, whatever it is, made whole: a value this version doesn't know goes back to the mix's own
export function cleanMix(g, tier = 'medium') { const own = mixOf(TIERS.includes(g && g.base) ? g.base : tier); if (g && typeof g === 'object') for (const r of ROWS) if (has(r, String(g[r.k]))) own[r.k] = String(g[r.k]); return own; }
// is it still just one of the three?
export const tierOf = (g) => TIERS.find((t) => { const m = mixOf(t); return ROWS.every((r) => m[r.k] === g[r.k]); }) || null;

// which fields of a mix (src/world.js QUALITY) each row brings along
export const FIELDS = { land: ['radius', 'seg', 'tol', 'backdrop'], ground: ['img', 'aniso', 'cover'], view: ['far'], trees: ['treeLod', 'treeChunks', 'treeRings', 'treeMax', 'treeSpacing', 'forest', 'spires'], rocks: ['crags', 'fine', 'rocksR', 'dressFar', 'dressNear', 'featNear'] };
// the mix g as the settings the game runs on. Q3: { low, medium, high }
export function qualityFrom(g, Q3) {
  const q = {}, put = (k, v) => { if (v !== undefined) q[k] = v; };
  for (const [row, keys] of Object.entries(FIELDS)) for (const k of keys) put(k, Q3[g[row]][k]);
  put('dpr', Q3[g.base].dpr); put('sharp', Q3[g.base].sharp); q.shadows = g.shadows === 'full'; q.shade = g.shadows !== 'off';
  // the pass over the finished frame: there as soon as something needs it (glow and beams have a plain way of their own without it: src/softlight.js)
  if (+g.smooth || g.ao === '1' || g.blur === '1') q.post = true;
  if (g.ao === '1') q.ao = true; q.samples = +g.smooth; if (g.res !== 'auto') q.res = +g.res / 100;
  return q;
}
// what the rest goes by. A ready mix: all of it that tier, every effect the pass has
export function partsFrom(g) {
  const no = (v) => (v === 'off' ? null : v);
  return { plants: g.plants, towns: g.towns, life: no(g.life), weather: no(g.weather), shade: g.shadows === 'full' ? 'high' : g.base === 'low' ? 'low' : 'medium', trees: g.trees, glow: g.glow === '1', beams: g.beams === '1', blur: g.blur === '1', limit: +g.limit, fov: FOV[g.fov], bright: BRIGHT[g.bright] };
}
export const FOV = { narrow: -8, normal: 0, wide: 10 };           // degrees more, up and down
export const BRIGHT = { dark: 0.8, normal: 1, bright: 1.25 };      // x the film's own light
export const SHARPEST = 3;                                          // pixels a CSS pixel, the most a fixed sharpness draws
// are two mixes built from the same world? (what only a place built anew shows)
export const sameWorld = (a, b) => ROWS.every((r) => !r.later || a[r.k] === b[r.k]);
// a short mark for notes kept about one mix (how sharp this device can draw it)
export const markOf = (g) => tierOf(g) || 'c:' + [g.base, ...ROWS.map((r) => g[r.k])].join('.');

// Frame limit: is it time for the next picture? last: when the one before was drawn (ms), limit: a second, 0: none. A screen's beat never fits exactly, so
// it may come a little early, and what it comes late by is not lost for the one after.
export class Pace {
  constructor() { this.due = 0; }
  go(now, limit) {
    if (!limit) { this.due = 0; return true; } const step = 1000 / limit; if (!this.due || now - this.due > step * 2) this.due = now;
    if (now < this.due - 3) return false; this.due += step; return true;
  }
}
