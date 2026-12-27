// The sky's clouds, as the tile worker makes them ready (src/clouds.js wears them, src/scene.js draws the sky with them):
//   heaps  fair-weather clouds in a strip half way round the sky (it repeats behind you). scripts/bake-clouds.mjs built them as
//          volumes and worked out how much light comes back from every spot for light from any side: data/clouds.webp holds
//          that in six grey pictures, so that any sun, or the moon, can light them. In two textures:
//          px    R lit from above, G from the right less from the left (a half: the same), B from our side, A how solid
//          side  R lit from the sides, on average, G from behind; half the size
//   veil   thin high cloud and the grey deck of a dull day: tiling noise, painted here. R: the veil; G: a finer one
export const CLOUDP = { W: 2048, H: 512, UP: Math.PI / 4, N: 90, LOW: 0.04, HIGH: 0.56, CLEAR: 0.16, VEIL: 256, UNITS: 16, URL: new URL('../data/clouds.webp', import.meta.url).href };
const hash = (i, k = 0) => { let h = (i * 374761393 + k * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// value noise of four octaves, 0..1, repeating every UNITS of its own units
export function paintVeil(N = CLOUDP.VEIL) {
  const px = new Uint8Array(N * N * 2), sum = new Float32Array(N * N * 2);
  for (let o = 0; o < 4; o++) {
    const per = CLOUDP.UNITS << o;
    const lat = new Float32Array(per * per); for (let i = 0; i < per * per; i++) lat[i] = hash(i, 60 + o);
    const amp = 0.53 / (1 << o), fine = o ? 0.57 / (1 << (o - 1)) : 0;
    for (let y = 0; y < N; y++) {
      const v = (y / N) * per, yi = Math.floor(v), fy = v - yi, sy = fy * fy * (3 - 2 * fy), a = yi * per, b = ((yi + 1) % per) * per;
      for (let x = 0; x < N; x++) {
        const u = (x / N) * per, xi = Math.floor(u), fx = u - xi, sx = fx * fx * (3 - 2 * fx), x1 = (xi + 1) % per;
        const v0 = (lat[a + xi] * (1 - sx) + lat[a + x1] * sx) * (1 - sy) + (lat[b + xi] * (1 - sx) + lat[b + x1] * sx) * sy, i = (y * N + x) * 2;
        sum[i] += amp * v0; sum[i + 1] += fine * v0;
      }
    }
  }
  for (let i = 0; i < px.length; i++) px[i] = Math.round(Math.min(1, sum[i]) * 255);
  return px;
}

// The pictures in the file, one under the other with the sky's top up: how solid, from above, right less left, from our side
// (each W x H), and at half the size, side by side, the sides' average and from behind.
export const SHEET = { W: CLOUDP.W, H: CLOUDP.H * 4.5 };
// read(y, h): the rgba bytes of h rows of the sheet from row y on. Taken a strip at a time, or a phone holds the whole sheet in colour
export function openClouds(read) {
  const { W, H } = CLOUDP, px = new Uint8Array(W * H * 4), side = new Uint8Array(W * H / 2);
  [3, 0, 1, 2].forEach((c, k) => { const d = read(k * H, H); for (let y = 0; y < H; y++) for (let x = 0, i = y * W * 4, o = (H - 1 - y) * W * 4 + c; x < W; x++, i += 4, o += 4) px[o] = d[i]; });
  const d = read(4 * H, H / 2); for (let y = 0; y < H / 2; y++) for (let x = 0; x < W / 2; x++) { const i = (y * W + x) * 4, o = ((H / 2 - 1 - y) * W / 2 + x) * 2; side[o] = d[i]; side[o + 1] = d[i + W * 2]; }
  return { px, side };
}
// ... from a decoded picture; canvas(w, h): something to draw it on
export function sheetReader(img, canvas) {
  const g = canvas(SHEET.W, CLOUDP.H).getContext('2d', { willReadFrequently: true });
  return (y, h) => { g.drawImage(img, 0, y, SHEET.W, h, 0, 0, SHEET.W, h); return g.getImageData(0, 0, SHEET.W, h).data; };
}
