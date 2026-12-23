// How dry the climate is anywhere on Earth (0 wet .. 1 desert or steppe), so dry country grows juniper and sagebrush
// instead of spruce and ferns. data/climate.bin holds the arid classes of the Köppen-Geiger world map (Rubel et al. 2017,
// from the kgcpy package, vendor/climate-LICENSE.txt) on a 1/12 degree grid, 4 levels, as run lengths row by row from
// the north pole and 180 W: each run is a varint, length * 4 + level. scripts/climate-bake.py makes it.
export const GRID = { W: 4320, H: 2160 };
export const JUNIPER = [0.3, 0.75];       // dryness from which junipers join in .. where they are the only trees
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export const juniperShare = (dry) => smooth(...JUNIPER, dry);

export class Climate {
  // bytes: data/climate.bin. Keeps the runs, and where each row starts
  constructor(bytes, { W, H } = GRID) {
    const len = [], lev = [], rows = new Uint32Array(H + 1); let v = 0, sh = 0, x = 0, row = 0;
    for (const b of bytes) {
      v += (b & 127) * 2 ** sh; if (b & 128) { sh += 7; continue; }
      x += v >>> 2; len.push(x); lev.push(v & 3); v = sh = 0;
      if (x > W) throw new Error('climate: a run crosses a row');
      if (x === W) { rows[++row] = len.length; x = 0; }
    }
    if (row !== H || x) throw new Error('climate: rows are missing');
    this.W = W; this.H = H; this.rows = rows; this.end = Uint16Array.from(len); this.lev = Uint8Array.from(lev);
  }
  cell(i, j) {
    const { W, H, rows, end } = this; i = ((i % W) + W) % W; j = Math.min(H - 1, Math.max(0, j));
    let a = rows[j], b = rows[j + 1] - 1; while (a < b) { const m = (a + b) >> 1; if (end[m] > i) b = m; else a = m + 1; }
    return this.lev[a] / 3;
  }
  // blended between the four cells round the point, so nothing changes along a line
  at(lat, lon) {
    const x = (lon + 180) / 360 * this.W - 0.5, y = (90 - lat) / 180 * this.H - 0.5, i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
    return (this.cell(i, j) * (1 - u) + this.cell(i + 1, j) * u) * (1 - v) + (this.cell(i, j + 1) * (1 - u) + this.cell(i + 1, j + 1) * u) * v;
  }
}

let climate = null, asked = null;
export const dryness = (lat, lon) => (climate ? climate.at(lat, lon) : 0);
export const setClimate = (c) => { climate = c; };
// resolves true once it is there, false where it can't be had (then the plants are the usual ones)
export function loadClimate(url = 'data/climate.bin') {
  return asked ||= fetch(url).then((r) => { if (!r.ok) throw new Error(`climate ${r.status}`); return r.arrayBuffer(); })
    .then((b) => { climate = new Climate(new Uint8Array(b)); return true; }).catch(() => { asked = null; return false; });
}
