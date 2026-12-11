// Loads and decodes map tiles off the main thread so the game never stutters while the world streams in.
import { decodeHeights, findTrees } from './decode.js';

async function fetchBitmap(url, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, mode: 'cors' });
    if (!res.ok) throw new Error(`${res.status}`);
    return await createImageBitmap(await res.blob());
  } finally { clearTimeout(t); }
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.kind === 'height') {
      const bmp = await fetchBitmap(m.url, 12000);
      const cv = new OffscreenCanvas(256, 256), g = cv.getContext('2d', { willReadFrequently: true });
      g.drawImage(bmp, 0, 0); bmp.close && bmp.close();
      const h = decodeHeights(g.getImageData(0, 0, 256, 256).data, 256);
      self.postMessage({ id: m.id, ok: true, heights: h }, [h.buffer]);
    } else if (m.kind === 'image') {
      const N = m.size, cv = new OffscreenCanvas(N, N), g = cv.getContext('2d', { willReadFrequently: true });
      g.fillStyle = '#56603f'; g.fillRect(0, 0, N, N);
      const step = N / m.n;
      let ok = 0;
      await Promise.all(m.urls.map(([url, dx, dy]) => fetchBitmap(url, 12000)
        .then((b) => { g.drawImage(b, dx * step, dy * step, step, step); b.close && b.close(); ok++; })
        .catch(() => {})));
      if (!ok) { self.postMessage({ id: m.id, ok: false, error: 'no imagery' }); return; }
      let trees = new Float32Array(0);
      if (m.trees) trees = findTrees(g.getImageData(0, 0, N, N).data, N, N, m.trees.spacing, m.trees.max, m.trees.seed);
      const bitmap = cv.transferToImageBitmap();
      self.postMessage({ id: m.id, ok: true, bitmap, trees, partial: ok < m.urls.length }, [bitmap, trees.buffer]);
    }
  } catch (err) {
    self.postMessage({ id: m.id, ok: false, error: String(err && err.message || err) });
  }
};
