// What is in a shop's window, by what the shop is: clothes on their figures, bikes, bread, fruit in crates, bottles, things to take home, tables
// laid, posters. Painted in code once in the tile worker, a picture of 3 m of window each, as further layers of the windows' own texture
// (src/facade-paint.js); the houses' shader (src/buildings.js) stands them GOODS.IN metres behind the glass, so they slide past the frame as you
// ride by, and again along the back wall. Pure: no three.js.
export const WARE = { WEAR: 0, BIKES: 1, BAKERY: 2, GROCER: 3, BOTTLES: 4, GIFTS: 5, TABLES: 6, OFFICE: 7, COUNT: 8 };
export const GOODS = {
  N: 256, W: 3, H: 2.8,        // dots; metres
  IN: 0.45, BACK: 0.7,         // m behind the glass; how light the back wall's are
  LIFT: 0.45,                  // m: ground this much over the house's floor lifts a shop up to the street
  ROOM: 6.5, CELL: 16,         // m: how far before a shop no tree grows; the grid they are found in
};

// ---------- the pictures: metres, x from the middle, y up from the shop's floor ----------
const hash = (i, k = 0) => { let h = (Math.imul(i, 374761393) + Math.imul(k, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const CLOTH = ['#c4452f', '#2c5f8c', '#d9a02e', '#3c7a5a', '#e8e2d4', '#2b2d33', '#8a4a78', '#6fa3b8'], any = (a, i, k) => a[Math.floor(hash(i, k) * a.length)];
const stage = (P, c = '#b89a72', h = 0.5) => { P.box(0, h / 2, 3.1, h, c, 0.75); P.box(0, h - 0.02, 3.1, 0.05, c, 1.15); };
const shelf = (P, y, x = 0, w = 3.1, c = '#8a6a48') => { P.box(x, y - 0.02, w, 0.045, c); P.box(x, y - 0.055, w, 0.03, c, 0.5); };
const PICTURES = {
  // jackets and trousers on figures, jumpers folded on a table
  [WARE.WEAR]: (P) => {
    stage(P, '#cfc6b4', 0.34);
    for (const [x, i] of [[-1.0, 1], [-0.32, 5], [1.05, 11]]) {
      const c = any(CLOTH, i, 1), d = any(['#39414f', '#5a4a3a', '#8d8a80', '#2a2c31'], i, 2); for (const s of [-1, 1]) P.line(x + s * 0.075, 0.42, x + s * 0.06, 0.98, 0.125, d); P.box(x, 1.24, 0.36, 0.58, c); P.box(x, 0.965, 0.37, 0.05, c, 0.6); for (const s of [-1, 1]) P.line(x + s * 0.2, 1.46, x + s * 0.27, 0.98, 0.1, c, 0.82); P.box(x, 1.24, 0.025, 0.58, c, 0.5); P.box(x, 1.53, 0.2, 0.07, c, 1.2);
      P.box(x, 1.6, 0.075, 0.1, '#d8cdbd'); P.disc(x, 1.73, 0.1, '#e2d8c8'); if (i !== 5) { P.disc(x, 1.785, 0.105, any(CLOTH, i, 3)); P.box(x, 1.69, 0.24, 0.05, any(CLOTH, i, 3), 0.8); } P.box(x, 0.385, 0.34, 0.045, '#55504a');
    }
    P.box(0.37, 0.74, 0.62, 0.045, '#8a6a48'); for (const s of [-1, 1]) P.box(0.37 + s * 0.27, 0.53, 0.04, 0.4, '#6a5038'); for (let k = 0; k < 2; k++) for (let j = 0; j < 4; j++) P.box(0.23 + k * 0.29, 0.795 + j * 0.07, 0.25, 0.06, any(CLOTH, k * 7 + j, 4), 0.95);
    P.box(0.37, 2.02, 0.7, 0.025, '#4a4a4a'); for (let k = 0; k < 6; k++) { const c = any(CLOTH, k, 5); P.box(0.1 + k * 0.105, 1.68, 0.085, 0.6, c, 0.8); P.box(0.1 + k * 0.105, 1.93, 0.08, 0.1, c, 1); }
  },
  // a bike, helmets on their stands, a jersey, tyres on the wall
  [WARE.BIKES]: (P) => {
    stage(P, '#6d6a66', 0.3); const bike = (x, y, c, k = 1) => {
      const a = [x - 0.6 * k, y], b = [x + 0.62 * k, y], m = [x - 0.13 * k, y - 0.03 * k], s = [x - 0.27 * k, y + 0.46 * k], h = [x + 0.38 * k, y + 0.52 * k]; for (const [q, w] of [a, b]) { P.ring(q, w, 0.355 * k, 0.05 * k, '#1d1d1f'); P.ring(q, w, 0.315 * k, 0.018 * k, '#9a9da2'); for (let i = 0; i < 6; i++) { const t = i * Math.PI / 6; P.line(q - Math.cos(t) * 0.31 * k, w - Math.sin(t) * 0.31 * k, q + Math.cos(t) * 0.31 * k, w + Math.sin(t) * 0.31 * k, 0.007, '#a5a8ac'); } P.disc(q, w, 0.045 * k, '#33363a'); }
      P.line(...m, ...a, 0.03 * k, c, 0.8); P.line(...s, ...a, 0.026 * k, c, 0.8); P.line(...m, ...s, 0.045 * k, c); P.line(...m, ...h, 0.06 * k, c); P.line(s[0] + 0.02, s[1] - 0.05 * k, h[0], h[1] + 0.02, 0.045 * k, c, 1.15); P.line(h[0] - 0.02, h[1] + 0.08 * k, ...b, 0.05 * k, '#26282b'); P.line(...s, s[0] - 0.05 * k, s[1] + 0.2 * k, 0.03 * k, '#26282b'); P.box(s[0] - 0.05 * k, s[1] + 0.22 * k, 0.26 * k, 0.05 * k, '#1b1b1d'); P.line(h[0] - 0.03, h[1] + 0.12 * k, h[0] - 0.13 * k, h[1] + 0.15 * k, 0.035 * k, '#1b1b1d'); P.disc(...m, 0.09 * k, '#3a3d42'); P.line(m[0], m[1], m[0] + 0.12 * k, m[1] - 0.12 * k, 0.025 * k, '#1b1b1d');
    };
    bike(-0.52, 0.66, '#e0672b'); shelf(P, 1.45, 0.98, 0.95, '#54504a'); shelf(P, 0.92, 0.98, 0.95, '#54504a'); for (let i = 0; i < 6; i++) { const x = 0.68 + (i % 3) * 0.3, y = i < 3 ? 1.45 : 0.92, c = any(CLOTH, i, 6); P.half(x, y + 0.03, 0.125, c); P.box(x + 0.02, y + 0.045, 0.24, 0.035, '#222326'); P.box(x, y + 0.1, 0.02, 0.09, '#222326'); }
    P.box(0.98, 0.52, 0.95, 0.4, '#7a7670', 0.8); for (let i = 0; i < 5; i++) P.box(0.62 + i * 0.18, 0.5, 0.13, 0.3, any(CLOTH, i, 7), 0.9);
    for (const x of [-1.12, -0.42]) { const c = any(CLOTH, x < -1 ? 2 : 9, 8); P.box(x, 1.72, 0.34, 0.5, c); P.box(x, 1.72, 0.34, 0.09, c, 1.5); for (const s of [-1, 1]) P.line(x + s * 0.16, 1.92, x + s * 0.27, 1.72, 0.12, c, 0.85); } P.ring(0.22, 1.72, 0.24, 0.05, '#232325'); P.ring(0.3, 1.66, 0.24, 0.05, '#2f2f31');
  },
  // loaves on slanted shelves, rolls, a basket of long ones, cakes under the lamp
  [WARE.BAKERY]: (P) => {
    stage(P, '#c9ad82', 0.46); for (const [y, n, r] of [[0.52, 10, 0.12], [0.94, 13, 0.095], [1.34, 11, 0.1]]) { shelf(P, y, -0.35, 2.2, '#a67c4e'); for (let i = 0; i < n; i++) { const x = -1.38 + 2.06 * (i + 0.5) / n, c = any(['#c98a45', '#b8722f', '#d9a45c', '#8f5526'], i + n, 9); P.oval(x, y + r * 0.62, r * 0.94, r * 0.68, c); P.oval(x, y + r * 0.78, r * 0.7, r * 0.36, c, 1.22); for (const s of [-1, 0, 1]) P.line(x + s * r * 0.42 - 0.015, y + r * 0.6, x + s * r * 0.42 + 0.02, y + r * 1.1, 0.014, '#f0d9ac'); } }
    P.box(1.1, 0.72, 0.5, 0.48, '#9a7242'); for (let i = 0; i < 5; i++) P.box(1.1, 0.53 + i * 0.09, 0.5, 0.02, '#6f4f2a'); for (let i = 0; i < 6; i++) P.line(0.94 + i * 0.065, 0.95, 0.9 + i * 0.085, 1.5 + 0.08 * hash(i, 10), 0.07, any(['#c98a45', '#d6a055', '#b87a38'], i, 11));
    shelf(P, 1.74, 0, 2.9, '#a67c4e'); for (let i = 0; i < 6; i++) { const x = -1.15 + i * 0.46, c = any(['#f3e6d2', '#6a3a24', '#e79aa4', '#f0cf7a'], i, 12); P.box(x, 1.83, 0.28, 0.13, c); P.box(x, 1.9, 0.29, 0.035, i & 1 ? '#fff6ea' : '#a8322a'); P.box(x, 1.755, 0.34, 0.02, '#f7f4ec'); }
  },
  // fruit in crates, jars and packets on the shelves
  [WARE.GROCER]: (P) => {
    stage(P, '#8f7a5c', 0.42); for (let c = 0; c < 4; c++) { const x = -1.1 + c * 0.735, f = ['#d8452c', '#e8952a', '#7fa83a', '#e6c93a'][c]; for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) { P.disc(x - 0.27 + i * 0.108 + (j & 1) * 0.05, 0.62 + j * 0.075, 0.062, f, 0.8 + 0.4 * hash(i + j * 7 + c * 31, 13)); } P.box(x, 0.52, 0.7, 0.2, '#b08a56'); P.box(x, 0.52, 0.7, 0.02, '#74562f'); P.box(x + 0.14, 0.72, 0.17, 0.11, '#f6f2e4'); P.box(x + 0.14, 0.72, 0.11, 0.03, '#2d2d2d'); }
    for (const [y, k] of [[1.06, 0], [1.42, 1], [1.78, 2]]) { shelf(P, y, 0, 3.1, '#e4ddcf'); for (let i = 0; i < 21; i++) { const x = -1.42 + i * 0.142, h = 0.14 + 0.12 * hash(i + k * 40, 14), c = any([...CLOTH, '#f2c230', '#5aa04a'], i + k * 40 >> 1, 15); P.box(x, y + h / 2, 0.112, h, c); P.box(x, y + h * 0.5, 0.112, h * 0.3, '#f4efe2', 0.95); } }
  },
  // bottles, rows of them, a cask
  [WARE.BOTTLES]: (P) => {
    stage(P, '#5e452e', 0.5); const bottle = (x, y, h, c, l) => { P.box(x, y + h * 0.31, 0.078, h * 0.62, c); P.half(x, y + h * 0.61, 0.039, c); P.box(x, y + h * 0.8, 0.028, h * 0.36, c); P.box(x, y + h * 0.95, 0.034, h * 0.13, l, 0.8); P.box(x, y + h * 0.3, 0.078, h * 0.25, l); P.box(x - 0.024, y + h * 0.33, 0.01, h * 0.55, '#dfe8e0', 0.8); };
    for (const [y, k, a, b] of [[0.54, 0, -1.42, 0.35], [0.98, 1, -1.42, 1.45], [1.4, 2, -1.42, 1.45], [1.8, 3, -1.42, 1.45]]) { shelf(P, y, 0, 3.1, '#6e4d30'); for (let i = 0; a + i * 0.118 < b; i++) if (hash(i + k * 50, 16) < 0.93) bottle(a + i * 0.118, y, 0.29 + 0.05 * hash((i >> 2) + k * 9, 17), any(['#28442c', '#4a2a18', '#7a4a1c', '#c9b98a', '#1f2f3a', '#7a1f28'], (i >> 2) + k * 9, 18), any(['#f0e6cc', '#d9b35a', '#a8322a', '#f7f4ec'], (i >> 2) + k * 9, 19)); }
    P.disc(0.95, 0.75, 0.24, '#9a6c3a'); P.ring(0.95, 0.75, 0.245, 0.04, '#5a4630'); P.ring(0.95, 0.75, 0.18, 0.016, '#6e4a26'); P.disc(0.95, 0.67, 0.03, '#2f2a24');
  },
  // mugs, soft animals, books, postcards, pictures of the mountains
  [WARE.GIFTS]: (P) => {
    stage(P, '#b9a88c', 0.46); shelf(P, 0.96, -0.4, 2.1, '#cbb893'); shelf(P, 1.4, -0.4, 2.1, '#cbb893');
    for (const [x, c] of [[-1.25, '#8a5a34'], [-0.9, '#d8cfc0'], [-0.5, '#6b6e72']]) { P.oval(x, 0.6, 0.12, 0.14, c); P.disc(x, 0.78, 0.09, c, 1.1); for (const s of [-1, 1]) { P.disc(x + s * 0.07, 0.85, 0.035, c, 0.9); P.disc(x + s * 0.032, 0.79, 0.012, '#141414'); } P.oval(x, 0.755, 0.04, 0.026, '#efe6d6'); }
    for (let i = 0; i < 9; i++) P.box(-0.2 + i * 0.062, 0.6 + 0.02 * hash(i, 21), 0.054, 0.25 + 0.06 * hash(i, 21), any(CLOTH, i, 22));
    for (let i = 0; i < 8; i++) { const x = -1.32 + i * 0.255, c = any(CLOTH, i, 23); P.box(x, 1.03, 0.115, 0.14, c); P.ring(x + 0.075, 1.03, 0.04, 0.02, c, 0.8); P.box(x, 1.03, 0.07, 0.05, '#f4efe4'); }
    for (let i = 0; i < 4; i++) { const x = -1.2 + i * 0.52, sky = any(['#8fbcd8', '#f0b878', '#a8cbe0', '#5d86b0'], i, 24); P.box(x, 1.7, 0.44, 0.5, '#6e5236'); P.box(x, 1.7, 0.37, 0.43, sky); for (const [a, w, h, c] of [[-0.06, 0.12, 0.2, '#5a6a7c'], [0.08, 0.1, 0.13, '#46586a']]) for (let j = 0; j < 8; j++) P.box(x + a, 1.49 + h * (j + 0.5) / 8, 2 * w * (1 - j / 8), h / 8 + 0.004, j > 5 ? '#f4f6f8' : c); P.box(x, 1.51, 0.37, 0.05, '#3f6a3a'); }
    P.box(1.08, 1.2, 0.04, 1.6, '#3c3c3e'); for (let j = 0; j < 6; j++) for (let i = 0; i < 4; i++) { const c = any(['#7fb0d0', '#e9a35c', '#5c8a4c', '#d9e4ec', '#c4452f', '#3a5f88'], i + j * 4, 25); P.box(0.84 + i * 0.16, 0.66 + j * 0.23, 0.14, 0.19, '#f7f5ee'); P.box(0.84 + i * 0.16, 0.68 + j * 0.23, 0.12, 0.13, c); }
  },
  // tables laid, chairs, somebody at one of them, lamps, half a curtain on its rod
  [WARE.TABLES]: (P) => {
    const chair = (x, s) => { P.box(x, 0.46, 0.34, 0.045, '#7a5230'); P.box(x + s * 0.16, 0.7, 0.04, 0.5, '#7a5230'); P.box(x + s * 0.15, 0.88, 0.05, 0.14, '#8d6238'); for (const a of [-0.14, 0.14]) P.box(x + a, 0.23, 0.035, 0.45, '#5f3f24'); };
    for (const [x, c, sat] of [[-0.78, '#a8322a', true], [0.78, '#2f6a4a', false]]) {
      for (const s of [-1, 1]) chair(x + s * 0.5, s); if (sat) { const q = x - 0.5; P.box(q, 0.76, 0.27, 0.52, '#35607f'); P.line(q + 0.08, 0.92, q + 0.26, 0.78, 0.09, '#35607f', 0.85); P.box(q, 1.05, 0.08, 0.08, '#d9a684'); P.disc(q + 0.015, 1.16, 0.095, '#d9a684'); P.half(q - 0.005, 1.17, 0.105, '#4a2f1e'); P.line(q, 0.52, q + 0.24, 0.5, 0.13, '#34373c'); P.line(q + 0.24, 0.5, q + 0.24, 0.08, 0.1, '#34373c'); }
      P.box(x, 0.38, 0.07, 0.72, '#4a3524'); P.box(x, 0.74, 0.72, 0.05, '#efe8da'); P.box(x, 0.65, 0.68, 0.16, c); P.box(x, 0.65, 0.68, 0.03, '#f4eddd'); P.disc(x + 0.05, 0.86, 0.045, '#f3e2d6'); P.box(x + 0.05, 0.8, 0.03, 0.08, '#8fb0a0'); P.disc(x + 0.03, 0.92, 0.035, '#d94f5c'); P.disc(x + 0.08, 0.93, 0.03, '#f0c040'); for (const s of [-1, 1]) { P.box(x + s * 0.2, 0.8, 0.045, 0.08, '#dfe8ea'); }
      P.box(x, 2.2, 0.014, 0.9, '#2a2a2a'); P.half(x, 1.66, 0.17, c, 1.1); P.box(x, 1.65, 0.34, 0.025, '#f8dc9a', 1.2); P.disc(x, 1.635, 0.05, '#fff0c0', 1.2);
    }
    P.box(0, 1.5, 0.5, 0.62, '#26302a'); P.box(0, 1.5, 0.54, 0.03, '#26302a'); for (let i = 0; i < 6; i++) P.box(-0.03 + 0.03 * hash(i, 26), 1.7 - i * 0.075, 0.24 + 0.12 * hash(i, 27), 0.02, '#e8ecdf'); for (const s of [-1, 1]) P.box(s * 0.265, 1.5, 0.035, 0.66, '#8d6238'); for (const s of [-1, 1]) P.box(0, 1.5 + s * 0.32, 0.565, 0.035, '#8d6238');
  },
  // posters in the window, a plant at each side, a desk with a lamp
  [WARE.OFFICE]: (P) => {
    stage(P, '#c3c0b8', 0.3); for (const x of [-1.22, 1.22]) { P.box(x, 0.44, 0.26, 0.3, '#d9d4c8'); for (let i = 0; i < 9; i++) { const a = 0.35 + i * 0.3; P.line(x, 0.58, x + Math.cos(a) * 0.26, 0.62 + Math.sin(a) * (0.4 + 0.25 * hash(i, 28)), 0.05, any(['#3f7a42', '#5c9a4c', '#2f5f38'], i, 29)); } }
    for (const [x, c, d] of [[-0.66, '#2c5f8c', '#e9eef2'], [0, '#f2efe6', '#c4452f'], [0.66, '#3c7a5a', '#f4eccb']]) { P.box(x, 1.5, 0.52, 0.76, '#e9e7e1'); P.box(x, 1.5, 0.47, 0.71, c); P.disc(x, 1.62, 0.14, d); for (let j = 0; j < 3; j++) P.box(x, 1.36 - j * 0.07, 0.34 - 0.07 * j, 0.03, d, 0.95); }
    P.box(0, 0.86, 1.3, 0.05, '#a98a60'); for (const s of [-1, 1]) P.box(s * 0.58, 0.58, 0.06, 0.56, '#8a6d48'); P.box(0.2, 1.0, 0.36, 0.23, '#22252a'); P.box(0.2, 0.89, 0.05, 0.05, '#22252a'); P.line(-0.42, 0.89, -0.3, 1.1, 0.025, '#d98a2b'); P.half(-0.27, 1.07, 0.09, '#d98a2b');
  },
};
const HEX = new Map(), rgb = (h) => { let c = HEX.get(h); if (!c) HEX.set(h, (c = [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16) / 255))); return c; };
// N x N dots, four bytes each (the colour's square root, so its sRGB as good as; how much of the dot it covers), into px from o on
export function paintWare(k, px, o, N = GOODS.N) {
  const { W, H } = GOODS, F = new Float32Array(N * N * 4), ex = W / N, ey = H / N, e = Math.max(ex, ey);
  // within(X, Y): how many metres inside the shape a point is
  const over = (x0, x1, y0, y1, hex, light, within) => { const c = rgb(hex), a = Math.max(0, Math.floor((x0 + W / 2) / ex - 1)), b = Math.min(N - 1, Math.ceil((x1 + W / 2) / ex + 1)), d = Math.max(0, Math.floor(y0 / ey - 1)), f = Math.min(N - 1, Math.ceil(y1 / ey + 1)); for (let j = d; j <= f; j++) for (let i = a; i <= b; i++) { const m = Math.min(1, within((i + 0.5) * ex - W / 2, (j + 0.5) * ey) / e + 0.5); if (m <= 0) continue; const q = (j * N + i) * 4, was = F[q + 3], sum = m + was * (1 - m), t = m / sum; for (let n = 0; n < 3; n++) F[q + n] += (Math.min(1, c[n] * light) - F[q + n]) * t; F[q + 3] = sum; } };
  const P = {
    box: (x, y, w, h, c, l = 1) => over(x - w / 2, x + w / 2, y - h / 2, y + h / 2, c, l, (X, Y) => Math.min(w / 2 - Math.abs(X - x), h / 2 - Math.abs(Y - y))),
    oval: (x, y, rx, ry, c, l = 1) => over(x - rx, x + rx, y - ry, y + ry, c, l, (X, Y) => (1 - Math.hypot((X - x) / rx, (Y - y) / ry)) * Math.min(rx, ry)),
    disc: (x, y, r, c, l = 1) => P.oval(x, y, r, r, c, l),
    half: (x, y, r, c, l = 1) => over(x - r, x + r, y, y + r, c, l, (X, Y) => Math.min(r - Math.hypot(X - x, Y - y), Y - y)),
    ring: (x, y, r, w, c, l = 1) => over(x - r - w, x + r + w, y - r - w, y + r + w, c, l, (X, Y) => w / 2 - Math.abs(Math.hypot(X - x, Y - y) - r)),
    line: (x0, y0, x1, y1, w, c, l = 1) => { const dx = x1 - x0, dy = y1 - y0, L = dx * dx + dy * dy || 1; over(Math.min(x0, x1) - w, Math.max(x0, x1) + w, Math.min(y0, y1) - w, Math.max(y0, y1) + w, c, l, (X, Y) => { const t = Math.max(0, Math.min(1, ((X - x0) * dx + (Y - y0) * dy) / L)); return w / 2 - Math.hypot(X - x0 - dx * t, Y - y0 - dy * t); }); },
  };
  PICTURES[k](P); for (let i = 0; i < N * N * 4; i++) px[o + i] = Math.round(Math.max(0, Math.min(1, F[i])) * 255); bleed(px, o, N); return px;
}
// where nothing is painted the colour is its neighbours': no dark rims round things further off
function bleed(px, o, N) { for (let j = 0; j < N; j++) for (const way of [1, -1]) { let c = null; for (let n = 0; n < N; n++) { const q = o + (j * N + (way > 0 ? n : N - 1 - n)) * 4; if (px[q + 3] > 8) c = q; else if (c !== null && (way > 0 || !(px[q] | px[q + 1] | px[q + 2]))) { px[q] = px[c]; px[q + 1] = px[c + 1]; px[q + 2] = px[c + 2]; } } } }
