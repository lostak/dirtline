// A small PNG decoder for elevation tiles, so heights never pass through a canvas.
// Some browsers (Brave's fingerprint "farbling", Firefox resistFingerprinting) add noise to canvas
// getImageData. On a Terrarium tile one flipped bit in the red channel is a 256 m spike, which shows up
// as giant sheets of ground and holes you can see the sky through. Pure + async (DecompressionStream).

const SIG = [137, 80, 78, 71, 13, 10, 26, 10];

async function inflate(bytes) {
  const ds = new DecompressionStream('deflate');
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}

const paeth = (a, b, c) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };

// buffer: ArrayBuffer or Uint8Array of a PNG file. Returns { width, height, rgba } (Uint8Array, 4 bytes/pixel).
// Handles 8-bit greyscale, RGB, palette, grey+alpha and RGBA, non-interlaced: everything elevation servers send.
export async function decodePng(buffer) {
  const d = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  for (let i = 0; i < 8; i++) if (d[i] !== SIG[i]) throw new Error('not a PNG');
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
  let w = 0, h = 0, depth = 0, type = 0, interlace = 0, pal = null, trns = null;
  const idat = [];
  let total = 0;
  for (let i = 8; i + 8 <= d.length;) {
    const len = dv.getUint32(i), kind = String.fromCharCode(d[i + 4], d[i + 5], d[i + 6], d[i + 7]), body = d.subarray(i + 8, i + 8 + len);
    if (kind === 'IHDR') { w = dv.getUint32(i + 8); h = dv.getUint32(i + 12); depth = d[i + 16]; type = d[i + 17]; interlace = d[i + 20]; }
    else if (kind === 'PLTE') pal = body;
    else if (kind === 'tRNS') trns = body;
    else if (kind === 'IDAT') { idat.push(body); total += len; }
    else if (kind === 'IEND') break;
    i += 12 + len;
  }
  if (!w || !h || depth !== 8 || interlace) throw new Error(`unsupported PNG (depth ${depth}, interlace ${interlace})`);
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  if (!ch) throw new Error(`unsupported PNG colour type ${type}`);
  const z = new Uint8Array(total); let o = 0; for (const c of idat) { z.set(c, o); o += c.length; }
  const raw = await inflate(z);
  const stride = w * ch;
  if (raw.length < h * (stride + 1)) throw new Error('truncated PNG');
  const px = new Uint8Array(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, row = y * stride, prev = row - stride;
    for (let x = 0; x < stride; x++) {
      const v = raw[src + x], a = x >= ch ? px[row + x - ch] : 0, b = y ? px[prev + x] : 0, c = x >= ch && y ? px[prev + x - ch] : 0;
      px[row + x] = (f === 0 ? v : f === 1 ? v + a : f === 2 ? v + b : f === 3 ? v + ((a + b) >> 1) : f === 4 ? v + paeth(a, b, c) : NaN) & 255;
      if (f > 4) throw new Error('bad PNG filter');
    }
  }
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0, n = w * h; i < n; i++) {
    const k = i * 4;
    if (type === 2) { rgba[k] = px[i * 3]; rgba[k + 1] = px[i * 3 + 1]; rgba[k + 2] = px[i * 3 + 2]; rgba[k + 3] = 255; }
    else if (type === 6) { rgba[k] = px[k]; rgba[k + 1] = px[k + 1]; rgba[k + 2] = px[k + 2]; rgba[k + 3] = px[k + 3]; }
    else if (type === 0) { rgba[k] = rgba[k + 1] = rgba[k + 2] = px[i]; rgba[k + 3] = 255; }
    else if (type === 4) { rgba[k] = rgba[k + 1] = rgba[k + 2] = px[i * 2]; rgba[k + 3] = px[i * 2 + 1]; }
    else { const p = px[i] * 3; rgba[k] = pal[p]; rgba[k + 1] = pal[p + 1]; rgba[k + 2] = pal[p + 2]; rgba[k + 3] = trns && px[i] < trns.length ? trns[px[i]] : 255; }
  }
  return { width: w, height: h, rgba };
}
