// Which spots of the far forest carry a tree, and what colour it is (pure: the tile worker runs it). src/farforest.js draws them.
import { canopy } from './decode.js';
import { OPEN } from './fields.js';

// N: planting cells across a map tile (~0.8 km at Whistler), NEAR: m from the camera where they start to stand, FADE: over
// how many m they grow to full height (past NEAR + FADE the tiles' own trees are left out: treesShown in src/world.js)
export const FARF = {
  low: { N: 46, NEAR: 210, FADE: 90 }, medium: { N: 72, NEAR: 260, FADE: 100 }, high: { N: 86, NEAR: 320, FADE: 120 },
  H: [12, 20],                 // height range (m); how wide they are: CARD in src/farpaint.js
  STAND: 0.6,                  // how thick the woods must be (spireThick) for a stand of trees instead of one
  MIN: 0.3,                    // canopy under this: no tree
  TRIES: 4,                    // places tried in a cell before it stays empty: scattered trees stand on their own crowns in the photo
};

// in the tile worker: at most one tree a cell, where the photo shows canopy. Six numbers a tree: u, v (0..65535 across the tile),
// size (0..255) plus 256 for every other place tried in its cell that is canopy too (how thick the woods are: spireThick), and
// the canopy's sRGB colour there. seed: the same tile always grows the same forest
export const spireThick = (size) => (size >> 8) / (FARF.TRIES - 1);   // 0: a tree on its own .. 1: woods all round
export function findSpires(rgba, w, h, n, seed = 1) {
  let a = seed >>> 0 || 1; const rnd = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
  const out = [], r1 = Math.max(1, Math.round(w / 512));
  const leafy = (u, v) => { const k = (Math.min(h - 1, Math.floor(v * h)) * w + Math.min(w - 1, Math.floor(u * w))) * 4; return rgba[k + 3] !== OPEN && canopy(rgba[k], rgba[k + 1], rgba[k + 2]) >= FARF.MIN; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let t = 0; t < FARF.TRIES; t++) {
    const u = (i + rnd()) / n, v = (j + rnd()) / n, s = rnd(), px = Math.min(w - 1 - r1, Math.max(r1, Math.floor(u * w))), py = Math.min(h - 1 - r1, Math.max(r1, Math.floor(v * h)));
    let r = 0, g = 0, b = 0;
    for (const dy of [-r1, 0, r1]) for (const dx of [-r1, 0, r1]) { const k = ((py + dy) * w + px + dx) * 4; r += rgba[k]; g += rgba[k + 1]; b += rgba[k + 2]; }
    if (rgba[(py * w + px) * 4 + 3] === OPEN || canopy(r / 9, g / 9, b / 9) < FARF.MIN) continue;
    let more = 0; const at = out.length;
    out.push(Math.round(u * 65535), Math.round(v * 65535), Math.round(s * 255), Math.round(r / 9), Math.round(g / 9), Math.round(b / 9));
    for (t++; t < FARF.TRIES; t++) { const u2 = (i + rnd()) / n, v2 = (j + rnd()) / n; rnd(); if (leafy(u2, v2)) more++; }   // (every cell draws as many numbers: a change in one leaves the others alone)
    out[at + 2] += more * 256;
  }
  return new Uint16Array(out);
}

