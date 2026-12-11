import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { decodePng } from '../src/png.js';
import { decodeHeights, despike } from '../src/decode.js';

// build a PNG by hand, cycling through every row filter, so the decoder's unfiltering is exercised
function crc32(buf) { let c, crc = 0xffffffff; for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xffffffff) >>> 0; }
function chunk(type, data) { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'ascii'); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; }
const paeth = (a, b, c) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };
function encode(w, h, ch, px) {
  const stride = w * ch, raw = Buffer.alloc(h * (stride + 1));
  for (let y = 0; y < h; y++) {
    const f = y % 5; raw[y * (stride + 1)] = f;
    for (let x = 0; x < stride; x++) {
      const v = px[y * stride + x], a = x >= ch ? px[y * stride + x - ch] : 0, b = y ? px[(y - 1) * stride + x] : 0, c = x >= ch && y ? px[(y - 1) * stride + x - ch] : 0;
      const pred = [0, a, b, (a + b) >> 1, paeth(a, b, c)][f];
      raw[y * (stride + 1) + 1 + x] = (v - pred) & 255;
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = ch === 3 ? 2 : 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
// a Terrarium tile of a real-looking mountainside (900-1700 m)
function mountain(size = 256) {
  const px = new Uint8Array(size * size * 3), hts = new Float64Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const m = 900 + x * 2.2 + y * 1.1 + 40 * Math.sin(x / 9) * Math.cos(y / 13), v = m + 32768, i = y * size + x;
    hts[i] = Math.round(v * 256) / 256 - 32768;
    px[i * 3] = Math.floor(v / 256); px[i * 3 + 1] = Math.floor(v) % 256; px[i * 3 + 2] = Math.floor((v % 1) * 256);
  }
  return { px, hts };
}

test('PNG decoder reads every filter type exactly (RGB and RGBA)', async () => {
  const { px } = mountain(64);
  const rgb = await decodePng(encode(64, 64, 3, px));
  assert.equal(rgb.width, 64);
  for (let i = 0; i < 64 * 64; i++) for (let c = 0; c < 3; c++) assert.equal(rgb.rgba[i * 4 + c], px[i * 3 + c]);
  const p4 = new Uint8Array(64 * 64 * 4); for (let i = 0; i < 64 * 64; i++) { p4.set(px.subarray(i * 3, i * 3 + 3), i * 4); p4[i * 4 + 3] = (i * 7) & 255; }
  const rgba = await decodePng(encode(64, 64, 4, p4));
  assert.deepEqual(Array.from(rgba.rgba), Array.from(p4));
});

test('elevation decoded from PNG bytes matches the source heights', async () => {
  const { px, hts } = mountain();
  const png = await decodePng(encode(256, 256, 3, px));
  const h = decodeHeights(png.rgba);
  let worst = 0; for (let y = 2; y < 254; y++) for (let x = 2; x < 254; x++) worst = Math.max(worst, Math.abs(h[y * 256 + x] - hts[y * 256 + x]));
  assert.ok(worst < 2, `worst ${worst}`); // only the light 3x3 smoothing
});

test('canvas noise (a flipped red bit = 256 m spike) is removed before it reaches the ground', () => {
  const { px, hts } = mountain();
  const rgba = new Uint8Array(256 * 256 * 4);
  for (let i = 0; i < 256 * 256; i++) { rgba.set(px.subarray(i * 3, i * 3 + 3), i * 4); rgba[i * 4 + 3] = 255; }
  // farble: flip the low bit of red on ~1% of pixels, including two neighbours
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 650; i++) rgba[Math.floor(rnd() * 65536) * 4] ^= 1;
  rgba[(100 * 256 + 100) * 4] ^= 1; rgba[(100 * 256 + 101) * 4] ^= 1;
  const h = decodeHeights(rgba);
  let worst = 0; for (let i = 0; i < 65536; i++) worst = Math.max(worst, Math.abs(h[i] - hts[i]));
  assert.ok(worst < 8, `worst ${worst}`);
});

test('despike leaves real steep ground alone', () => {
  const size = 32, h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = x < 16 ? 1000 : 1045; // a 45 m cliff
  const before = h.slice();
  assert.equal(despike(h, size), 0);
  assert.deepEqual(Array.from(h), Array.from(before));
});
