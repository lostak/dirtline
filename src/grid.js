// Terrain tile grid arrays (positions, analytic normals, uvs, indices, skirt). Pure: used by the tile worker
// and, where workers can't run, by the main thread.
import { pxToLat, pxToLon } from './geo.js';

export function buildGrid(frame, store, z, tx, ty, seg, drop = 0) {
  const n = seg + 1, vCount = n * n + 4 * n;
  const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), uv = new Float32Array(vCount * 2);
  const xs = new Float32Array(n), zs = new Float32Array(n), pxs = new Float64Array(n), pys = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    pxs[i] = tx * 256 + (i * 256) / seg; pys[i] = ty * 256 + (i * 256) / seg;
    xs[i] = (pxToLon(pxs[i], z) - frame.lon0) * frame.kx;
    zs[i] = -(pxToLat(pys[i], z) - frame.lat0) * frame.kz;
  }
  const mpp = (xs[n - 1] - xs[0]) / 256;
  const fb = store.fallback;
  const H = (px, py) => { const h = store.atPx(px, py); return h == null ? fb : h; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, px = pxs[i], py = pys[j];
    pos[k * 3] = xs[i]; pos[k * 3 + 1] = H(px, py) - drop; pos[k * 3 + 2] = zs[j];
    uv[k * 2] = i / seg; uv[k * 2 + 1] = j / seg;
  }
  // normals from the grid itself where possible (cheap), from the source at the borders
  const step = 256 / seg;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    let hx, hz;
    if (i > 0 && i < n - 1 && j > 0 && j < n - 1) {
      hx = (pos[(k + 1) * 3 + 1] - pos[(k - 1) * 3 + 1]) / (2 * step);
      hz = (pos[(k + n) * 3 + 1] - pos[(k - n) * 3 + 1]) / (2 * step);
    } else {
      hx = (H(pxs[i] + 1, pys[j]) - H(pxs[i] - 1, pys[j])) / 2;
      hz = (H(pxs[i], pys[j] + 1) - H(pxs[i], pys[j] - 1)) / 2;
    }
    const nx = -hx, ny = 2 * mpp, nz = -hz, L = Math.hypot(nx, ny, nz);
    nor[k * 3] = nx / L; nor[k * 3 + 1] = ny / L; nor[k * 3 + 2] = nz / L;
  }
  const idx = new Uint32Array(seg * seg * 6 + 4 * seg * 6);
  let q = 0;
  for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
  }
  // skirt: the border repeated 25 m lower hides cracks between detail levels
  const border = new Uint32Array(4 * n);
  for (let i = 0; i < n; i++) { border[i] = i; border[n + i] = i * n + n - 1; border[2 * n + i] = (n - 1) * n + (n - 1 - i); border[3 * n + i] = (n - 1 - i) * n; }
  let v = n * n;
  for (let e = 0; e < 4; e++) {
    for (let s = 0; s < n; s++) {
      const src = border[e * n + s], k = v + s;
      pos[k * 3] = pos[src * 3]; pos[k * 3 + 1] = pos[src * 3 + 1] - 25; pos[k * 3 + 2] = pos[src * 3 + 2];
      nor[k * 3] = nor[src * 3]; nor[k * 3 + 1] = nor[src * 3 + 1]; nor[k * 3 + 2] = nor[src * 3 + 2];
      uv[k * 2] = uv[src * 2]; uv[k * 2 + 1] = uv[src * 2 + 1];
      if (s) { const a = border[e * n + s - 1], b = src, c = k - 1, d = k; idx[q++] = a; idx[q++] = b; idx[q++] = c; idx[q++] = b; idx[q++] = d; idx[q++] = c; }
    }
    v += n;
  }
  return { pos, nor, uv, idx };
}
