// Which spots of the far forest carry a tree, and what colour it is (pure: the tile worker runs it). src/farforest.js draws them.
import { canopy, TREE } from './decode.js';
import { OPEN } from './fields.js';

// N: planting cells across a map tile (a tile is 1.6 km at Whistler, 2 km in Carolina), CLOSE: across the tiles round the
// rider, NEAR: m from the camera where they start to stand, FADE: over how many m they grow to full height (past NEAR + FADE
// the tiles' own trees are left out: treesShown in src/world.js)
export const FARF = {
  low: { N: 46, CLOSE: 104, NEAR: 55, FADE: 18 }, medium: { N: 72, CLOSE: 112, NEAR: 86, FADE: 28 }, high: { N: 86, CLOSE: 128, NEAR: 116, FADE: 34 },
  BLOCKS: 4,                   // a near tile's cards are drawn in BLOCKS x BLOCKS pieces, those out of view not at all
  THIN: [450, 650],            // m: over which three of a near tile's four trees sink away: the rest is as thick as the tiles beyond
  FACE: [0.5, 1.2],            // slope (rise by run) from which some of those stay .. all of them
  H: [12, 20],                 // height range (m); how wide they are: CARD in src/farpaint.js
  STAND: 0.6,                  // how thick the woods must be (spireThick) for a stand of trees instead of one
  MIN: 0.3,                    // canopy under this: no tree
  TRIES: 4,                    // places tried in a cell before it stays empty: scattered trees stand on their own crowns in the photo
};

// in the tile worker: at most one tree a cell, where the photo shows canopy. Six numbers a tree: u, v (0..65535 across the tile),
// size (0..255) plus 256 for every other place tried in its cell that is canopy too (how thick the woods are: spireThick), and
// the canopy's sRGB colour there. seed: the same tile always grows the same forest
export const spireThick = (size) => (size >> 8) / (FARF.TRIES - 1);   // 0: a tree on its own .. 1: woods all round
// marks: what markCrowns took for a tree is one here too (rain forest, whose crowns are too bright for canopy)
export function findSpires(rgba, w, h, n, seed = 1, marks = false) {
  let a = seed >>> 0 || 1; const rnd = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
  const out = [], r1 = Math.max(1, Math.round(w / 512));
  const leafy = (u, v) => { const k = (Math.min(h - 1, Math.floor(v * h)) * w + Math.min(w - 1, Math.floor(u * w))) * 4; return rgba[k + 3] !== OPEN && (marks && rgba[k + 3] === TREE || canopy(rgba[k], rgba[k + 1], rgba[k + 2]) >= FARF.MIN); };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let t = 0; t < FARF.TRIES; t++) {
    const u = (i + rnd()) / n, v = (j + rnd()) / n, s = rnd(), px = Math.min(w - 1 - r1, Math.max(r1, Math.floor(u * w))), py = Math.min(h - 1 - r1, Math.max(r1, Math.floor(v * h)));
    let r = 0, g = 0, b = 0;
    for (const dy of [-r1, 0, r1]) for (const dx of [-r1, 0, r1]) { const k = ((py + dy) * w + px + dx) * 4; r += rgba[k]; g += rgba[k + 1]; b += rgba[k + 2]; }
    const own = rgba[(py * w + px) * 4 + 3]; if (own === OPEN || !(marks && own === TREE) && canopy(r / 9, g / 9, b / 9) < FARF.MIN) continue;
    let more = 0; const at = out.length;
    out.push(Math.round(u * 65535), Math.round(v * 65535), Math.round(s * 255), Math.round(r / 9), Math.round(g / 9), Math.round(b / 9));
    for (t++; t < FARF.TRIES; t++) { const u2 = (i + rnd()) / n, v2 = (j + rnd()) / n; rnd(); if (leafy(u2, v2)) more++; }   // (every cell draws as many numbers: a change in one leaves the others alone)
    out[at + 2] += more * 256;
  }
  return new Uint16Array(out);
}


// a near tile's trees in k x k blocks, row by row: each a list of tree numbers, those that stay (one cell in four) first,
// and how many those are. n: its planting cells across
export function spireBlocks(spots, n, k = FARF.BLOCKS) {
  const stay = Array.from({ length: k * k }, () => []), thin = stay.map(() => []);
  for (let i = 0; i * 6 < spots.length; i++) {
    const u = Math.min(0.99999, spots[i * 6] / 65535), v = Math.min(0.99999, spots[i * 6 + 1] / 65535), b = Math.floor(v * k) * k + Math.floor(u * k);
    ((Math.floor(u * n) | Math.floor(v * n)) & 1 ? thin : stay)[b].push(i);
  }
  return stay.map((s, b) => ({ ids: s.concat(thin[b]), stay: s.length }));
}
