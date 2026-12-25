// A photo's pixels straight from the browser's decoder (src/pixels.js): the colours are the file's, at any size, and where the
// decoder isn't there or does something else the canvas is asked instead.
import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { pixelsIn, toRGB, kindOf, fits, lay, fill } from '../src/pixels.js';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]).buffer;
const clamp = (v) => Math.min(255, Math.max(0, v)), rgb = (y, u, v) => [clamp(y + 1.402 * (v - 128)), clamp(y - 0.344136 * (u - 128) - 0.714136 * (v - 128)), clamp(y + 1.772 * (u - 128))];
// a decoder as browsers have it: planes with room at the end of each row, a picture coded wider than it is shown
const decoder = ({ w, h, W = w, H = h, format, Y, U, V, pad = 0, log = {} }) => class {
  constructor(o) { log.type = o.type; }
  async decode() {
    const half = format === 'I420', cw = half ? (w + 1) >> 1 : w, ch = half ? (h + 1) >> 1 : h, P = [[Y, w, h], [U, cw, ch], [V, cw, ch]], size = P.reduce((n, [, a, b]) => n + (a + pad) * b, 0);
    return { image: { format, codedWidth: w, codedHeight: h, displayWidth: W, displayHeight: H, allocationSize: () => size, close() { log.closed = true; }, async copyTo(out) { let at = 0; return P.map(([f, a, b]) => { const p = { offset: at, stride: a + pad }; for (let y = 0; y < b; y++) for (let x = 0; x < a; x++) out[at + y * p.stride + x] = f(x, y); at += p.stride * b; return p; }); } } };
  }
  close() { log.shut = true; }
};

test('every colour a JPEG can hold comes out as the standard says, to the nearest step', async () => {
  const n = 64, Y = (x, y) => (x * 37 + y * 11) & 255, U = (x, y) => (x * 53 + y * 29) & 255, V = (x, y) => (x * 17 + y * 71 + 9) & 255, log = {}, p = await pixelsIn(JPEG, decoder({ w: n, h: n, W: 61, H: 60, format: 'I444', Y, U, V, pad: 5, log }));
  assert.deepEqual([p.w, p.h, p.px.length, log.type, log.closed, log.shut], [61, 60, 61 * 60 * 4, 'image/jpeg', true, true]); let worst = 0;
  for (let y = 0; y < 60; y++) for (let x = 0; x < 61; x++) { const want = rgb(Y(x, y), U(x, y), V(x, y)), k = (y * 61 + x) * 4; for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(p.px[k + c] - want[c])); assert.equal(p.px[k + 3], 255); }
  assert.ok(worst < 0.52, `off by ${worst} at most`);
});

test('colours kept at half the size are blended between their middles: flat stays flat, a slope stays a slope, nothing shifts', async () => {
  for (const [w, h] of [[16, 16], [15, 13], [2, 2], [1, 1]]) {
    const flat = await pixelsIn(JPEG, decoder({ w, h, format: 'I420', Y: () => 90, U: () => 100, V: () => 160, pad: 3 })), want = rgb(90, 100, 160);
    for (let k = 0; k < flat.px.length; k++) assert.ok(Math.abs(flat.px[k] - (k % 4 === 3 ? 255 : want[k % 4])) < 0.52, `${w} x ${h}: ${flat.px[k]} at ${k}`);
  }
  // (the middle of colour i lies between the pixels 2i and 2i + 1)
  const s = await pixelsIn(JPEG, decoder({ w: 32, h: 32, format: 'I420', Y: () => 128, U: () => 128, V: (x, y) => 100 + x * 2 + y })); let worst = 0;
  for (let y = 2; y < 30; y++) for (let x = 2; x < 30; x++) worst = Math.max(worst, Math.abs(s.px[(y * 32 + x) * 4] - rgb(128, 128, 100 + (x - 0.5) + (y - 0.5) / 2)[0]));
  assert.ok(worst < 0.6, `a slope off by ${worst} at most`);
});

test('no decoder, another kind of file or a layout it does not know: null, so that the canvas does it', async () => {
  const f = { w: 2, h: 2, Y: () => 1, U: () => 1, V: () => 1 }, log = {};
  assert.equal(await pixelsIn(JPEG, null), null); assert.equal(await pixelsIn(new ArrayBuffer(4), decoder({ ...f, format: 'I420' })), null);
  assert.equal(await pixelsIn(JPEG, decoder({ ...f, format: 'BGRX', log })), null); assert.ok(log.closed && log.shut, 'and leaves nothing open');
  assert.equal(await pixelsIn(JPEG, class { constructor() { throw new Error('no'); } }), null);
  assert.deepEqual([[0xff, 0xd8], [0x89, 0x50], [1, 2]].map(kindOf), ['image/jpeg', 'image/png', '']);
});

test('a PNG goes through the game\'s own reader, with no decoder at all', async () => {
  const crc = (b) => { let c = -1; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return (c ^ -1) >>> 0; };
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o; };
  const head = Buffer.alloc(13); head.writeUInt32BE(2); head.writeUInt32BE(1, 4); head[8] = 8; head[9] = 2;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.from([0, 1, 2, 3, 200, 100, 50]))), chunk('IEND', Buffer.alloc(0))]), p = await pixelsIn(png.buffer.slice(png.byteOffset, png.byteOffset + png.length), null);
  assert.deepEqual([p.w, p.h, ...p.px], [2, 1, 1, 2, 3, 255, 200, 100, 50, 255]);
});

test('tiles are laid side by side, or at half their size as the mean of four; what is missing stays the plain green', () => {
  const N = 8, px = new Uint8ClampedArray(N * N * 4), tile = (w, v) => ({ w, h: w, px: Uint8Array.from({ length: w * w * 4 }, (_, i) => v(i >> 2, i & 3)) });
  fill(px, 0x56, 0x60, 0x3f); assert.deepEqual([...px.slice(0, 4), ...px.slice(-4)], [0x56, 0x60, 0x3f, 255, 0x56, 0x60, 0x3f, 255]);
  const a = tile(4, (i, k) => (k === 3 ? 255 : i * 3 + k)), b = tile(8, (i, k) => (k === 3 ? 255 : (i & 1) * 100 + (i >> 3 & 1) * 20)); assert.ok(fits(a, 4) && fits(b, 4) && !fits(b, 2) && !fits(null, 4) && !fits({ w: 4, h: 3 }, 4));
  lay(px, N, a, 4, 0, 4); lay(px, N, b, 0, 4, 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const at = [...px.slice((y * N + x) * 4, (y * N + x) * 4 + 4)], i = y * 4 + x - 4; assert.deepEqual(at, y < 4 && x >= 4 ? [i * 3, i * 3 + 1, i * 3 + 2, 255] : y >= 4 && x < 4 ? [60, 60, 60, 255] : [0x56, 0x60, 0x3f, 255], `${x}, ${y}`); }
});
