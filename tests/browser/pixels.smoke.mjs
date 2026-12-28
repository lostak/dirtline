// A photo's pixels without a canvas (src/pixels.js), in the real tile worker: the same picture as the canvas gives, tile by tile,
// and no canvas made on the way, as reading one back waits for the graphics process (180 to 750 ms a photo while a ride loads).
// A browser without the decoder gets its photo through the canvas.
// A square of the photo that can't be had is asked for twice and then cut out of a coarser one; with none of those either it stays
// plain, and the answer says so.
// Run: node tests/browser/pixels.smoke.mjs
import assert from 'node:assert/strict';
import { serve, chromium } from './harness.mjs';

const { srv, origin } = await serve(), browser = await chromium.launch();
try {
  const ctx = await browser.newContext(), asked = {}, files = {}, page = await ctx.newPage();
  await ctx.route('**/sq/**', (r) => { const k = r.request().url().split('/sq/')[1]; asked[k] = (asked[k] || 0) + 1; const b = files[k]; return b ? r.fulfill({ body: Buffer.from(b, 'base64'), contentType: 'image/jpeg' }) : r.fulfill({ status: 503 }); });
  await page.exposeFunction('keep', (k, b) => { files[k] = b; }); await page.goto(`${origin}/tests/browser/none`).catch(() => {});
  const r = await page.evaluate(async () => {
    // four photo-like tiles as JPEG, two sizes; the last one can't be had
    const tile = async (seed, N) => { const c = new OffscreenCanvas(N, N), g = c.getContext('2d'), im = g.createImageData(N, N); for (let i = 0; i < N * N; i++) { const x = i % N, y = i / N | 0, w = Math.sin(x / 9 + seed) * Math.cos(y / 13) * 50; im.data.set([110 + w + (x * 7 + y * 13 + seed) % 11, 120 + w * 0.6, 70 + y * 90 / N - w * 0.3, 255], i * 4); } g.putImageData(im, 0, 0); const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer()); return btoa(String.fromCharCode(...b)); };
    const from = `${location.origin}/sq/{z}/{x}/{y}`, urls = [[0, 0, 0], [0, 1, 0], [0, 0, 1], [0, 1, 1]];
    // set a: the square's coarser one is there. Set b: nothing is
    for (const [z, x] of [[5, 4], [5, 20]]) { await keep(`${z}/${x}/6`, await tile(1, 256)); await keep(`${z}/${x + 1}/6`, await tile(2, 256)); await keep(`${z}/${x}/7`, await tile(3, 512)); }
    await keep('4/2/3', await tile(9, 256));
    const run = (off, tx = 10) => new Promise((ok, no) => {
      const src = `let made = 0; const C = self.OffscreenCanvas; self.OffscreenCanvas = class extends C { constructor(...a) { super(...a); made++; } }; ${off ? 'delete self.ImageDecoder; self.ImageDecoder = undefined;' : ''}
        const post = self.postMessage.bind(self); self.postMessage = (m, t) => { m.made = made; post(m, t); }; import('${location.origin}/src/tiles.worker.js').then(() => post({ up: true }));`;
      const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })), { type: 'module' }); w.onerror = (e) => no(new Error(e.message));
      w.onmessage = ({ data: d }) => { if (d.up) { w.postMessage({ id: 7, kind: 'image', size: 512, n: 2, urls, from: [from, 5, tx * 2, 6] }); return; } if (!d.ok) return no(new Error(d.error)); const c = new OffscreenCanvas(512, 512), g = c.getContext('2d'); g.drawImage(d.bitmap, 0, 0); ok({ made: d.made, partial: d.partial, bare: d.bare, sharp: d.sharp, w: d.bitmap.width, px: g.getImageData(0, 0, 512, 512).data, tint: d.tint }); };
    });
    const a = await run(false), b = await run(true), worst = [0, 0]; let gone = 0;
    for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) for (let k = 0; k < 4; k++) { const i = (y * 512 + x) * 4 + k, d = Math.abs(a.px[i] - b.px[i]), t = y >= 256 && x < 256 ? 1 : 0; if (d > worst[t]) worst[t] = d; if (x >= 256 && y >= 256 && a.px[i] !== [0x56, 0x60, 0x3f, 255][k]) gone++; }
    const c = [await run(false, 2), await run(true, 2)], want = (() => { const g = new OffscreenCanvas(256, 256).getContext('2d'); return g; })();
    want.drawImage(await createImageBitmap(await (await fetch(`${location.origin}/sq/4/2/3`)).blob()), 128, 128, 128, 128, 0, 0, 256, 256); const w = want.getImageData(0, 0, 256, 256).data, off = [0, 0];
    for (const j of [0, 1]) { let s = 0; for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) for (let k = 0; k < 3; k++) s += Math.abs(c[j].px[((y + 256) * 512 + x + 256) * 4 + k] - w[(y * 256 + x) * 4 + k]); off[j] = s / 196608; }
    return { off, cut: c.map((o) => [o.bare, o.sharp, o.partial]), whole: [a, b].map((o) => [o.bare, o.sharp]), decoder: typeof ImageDecoder, made: [a.made, b.made], partial: [a.partial, b.partial], w: [a.w, b.w], worst, gone };
  });
  console.log(JSON.stringify(r)); assert.equal(r.decoder, 'function');
  assert.equal(r.made[0], 0, 'no canvas made where the decoder is there'); assert.ok(r.made[1] >= 1, 'a canvas where it is not');
  assert.deepEqual([...r.partial, ...r.w], [true, true, 512, 512]); assert.equal(r.gone, 0, 'the tile that can\'t be had stays plain green');
  assert.deepEqual(r.whole, [[1, 3], [1, 3]], 'one square bare, three sharp'); assert.deepEqual(r.cut, [[0, 3, true], [0, 3, true]], 'the coarser one stands in, and it is known');
  assert.ok(Math.max(...r.off) < 3, `the right piece of the coarser one, off by ${r.off}`); assert.equal(asked['5/5/7'], 4, 'asked for twice each time');
  assert.ok(r.worst[0] <= 2, `the same picture as the canvas gives (off by ${r.worst[0]} of 255 at most)`); assert.ok(r.worst[1] <= 4, `also at half the size (${r.worst[1]})`);
} finally { await browser.close(); srv.close(); }
