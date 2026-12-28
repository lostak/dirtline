// A photo's pixels without a canvas. Reading a canvas back waits for the graphics process, and while a ride starts that one is
// busy building shaders: the tile worker stood still for 180 to 750 ms at every small photo it read, with the ground of the start
// waiting behind it. The browser's own picture decoder (WebCodecs) hands over what is in the file straight away. Browsers without
// it, or with one that can't, give null here and the canvas does it as before (src/tiles.worker.js).
import { decodePng } from './png.js';
let works = typeof ImageDecoder !== 'undefined', once = false;
export const kindOf = (d) => (d[0] === 0xff && d[1] === 0xd8 ? 'image/jpeg' : d[0] === 0x89 && d[1] === 0x50 ? 'image/png' : d[0] === 0x52 && d[1] === 0x49 && d[8] === 0x57 ? 'image/webp' : '');

// buf: a picture file's bytes. { w, h, px } (RGBA), or null when this browser can't, or the picture is broken
export async function pixelsIn(buf, Decoder = globalThis.ImageDecoder) {
  const type = kindOf(new Uint8Array(buf, 0, Math.min(12, buf.byteLength)));
  if (type === 'image/png') { try { const p = await decodePng(buf); return { w: p.width, h: p.height, px: p.rgba }; } catch { return null; } }
  if (type !== 'image/jpeg' || !Decoder || (!works && Decoder === globalThis.ImageDecoder)) return null;
  let dec, image;
  try {
    dec = new Decoder({ data: buf.slice(0), type }); ({ image } = await dec.decode());
    // (as the file has it, brightness and two colours. Asked for RGBA the browser goes to the graphics process after all)
    const half = image.format === 'I420' ? 1 : image.format === 'I444' ? 0 : -1, w = image.codedWidth, h = image.codedHeight, W = image.displayWidth, H = image.displayHeight; if (half < 0 || W > w || H > h) throw new Error('format');
    const rect = { x: 0, y: 0, width: w, height: h }, raw = new Uint8Array(image.allocationSize({ rect })), planes = await image.copyTo(raw, { rect });
    const px = new Uint8Array(W * H * 4); toRGB(px, W, H, raw, planes, half); once = true; return { w: W, h: H, px };
  } catch { if (!once) works = false; return null; }   // (after one that went well it is the picture's fault, not the browser's)
  finally { if (image) image.close(); if (dec) try { dec.close(); } catch { /* it failed by itself */ } }
}

// brightness and colour (a JPEG's: BT.601, 0 to 255) to RGBA. half: the colours come at half the size, and are blended between
// their middles, 3 to 1 each way, as the browsers' own decoders do
export function toRGB(px, w, h, raw, [Y, U, V], half) {
  const cw = half ? (w + 1) >> 1 : w, ch = half ? (h + 1) >> 1 : h, u = new Int16Array(w), v = new Int16Array(w);
  // one row of a colour, at full width, 16 times its size and 128 off
  const row = (out, P, y) => {
    const a = P.offset + (half ? y >> 1 : y) * P.stride; if (!half) { for (let x = 0; x < w; x++) out[x] = (raw[a + x] - 128) * 16; return; }
    const b = P.offset + Math.min(ch - 1, Math.max(0, (y >> 1) + (y & 1 ? 1 : -1))) * P.stride;
    for (let i = 0, was = 3 * raw[a] + raw[b], now = was; i < cw; i++) { const next = i + 1 < cw ? 3 * raw[a + i + 1] + raw[b + i + 1] : now; out[i * 2] = 3 * now + was - 2048; if (i * 2 + 1 < w) out[i * 2 + 1] = 3 * now + next - 2048; was = now; now = next; }
  };
  const c = (n) => (n < 0 ? 0 : n > 255 ? 255 : n);
  for (let y = 0, k = 0; y < h; y++) {
    row(u, U, y); row(v, V, y);
    for (let x = 0, a = Y.offset + y * Y.stride; x < w; x++, k += 4) {
      const l = raw[a + x] * 1048576 + 524288, U1 = u[x], V1 = v[x];   // (fixed point, 20 bits: 1.402, 0.344136, 0.714136, 1.772 over 16)
      px[k] = c((l + 91881 * V1) >> 20); px[k + 1] = c((l - 22554 * U1 - 46802 * V1) >> 20); px[k + 2] = c((l + 116130 * U1) >> 20); px[k + 3] = 255;
    }
  }
}

// Can a picture this wide be laid in a square of `step` pixels without a canvas: as it is, or at half its size
export const fits = (p, step) => !!p && p.w === p.h && (p.w === step || p.w === step * 2);
// lay picture p into the N wide square px, its corner at (x, y), step pixels wide
export function lay(px, N, p, x, y, step) {
  if (p.w === step) { for (let r = 0; r < step; r++) px.set(p.px.subarray(r * step * 4, (r + 1) * step * 4), ((y + r) * N + x) * 4); return; }
  const s = p.px, W = p.w * 4;
  for (let r = 0; r < step; r++) for (let c = 0, o = ((y + r) * N + x) * 4, i = r * 2 * W; c < step; c++, o += 4, i += 8) for (let k = 0; k < 4; k++) px[o + k] = (s[i + k] + s[i + 4 + k] + s[i + W + k] + s[i + W + 4 + k] + 2) >> 2;
}
export function fill(px, r, g, b) { new Uint32Array(px.buffer, px.byteOffset, px.length >> 2).fill((255 << 24 | b << 16 | g << 8 | r) >>> 0); }
// the piece at (at) of a picture `n` pieces wide, step pixels wide, blended between its points: a coarser photo standing in
// for a square that didn't come (sureSquare in src/loader.js)
export function pieceOf(p, n, at, step) {
  const px = new Uint8Array(step * step * 4), W = p.w, w = W / n, s = p.px, x0 = at[0] * w, y0 = at[1] * w, k = w / step, top = (v) => Math.min(W - 1, Math.max(0, v));
  for (let r = 0, o = 0; r < step; r++) {
    const v = top(y0 + (r + 0.5) * k - 0.5), j = Math.floor(v), fy = v - j, a = j * W, b = Math.min(W - 1, j + 1) * W;
    for (let c = 0; c < step; c++, o += 4) {
      const u = top(x0 + (c + 0.5) * k - 0.5), i = Math.floor(u), fx = u - i, i1 = Math.min(W - 1, i + 1);
      for (let q = 0; q < 4; q++) { const t = s[(a + i) * 4 + q], d = s[(b + i) * 4 + q], T = t + (s[(a + i1) * 4 + q] - t) * fx, D = d + (s[(b + i1) * 4 + q] - d) * fx; px[o + q] = T + (D - T) * fy + 0.5; }
    }
  }
  return { w: step, h: step, px };
}
