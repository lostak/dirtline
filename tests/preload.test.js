// Load time: index.html lists every module the game imports up front (<link rel="modulepreload">), so the
// browser fetches all of them in parallel instead of discovering them one import level at a time (the
// service worker revalidates each file on every load, so each level costs a round trip).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
export function staticGraph(entry) {
  const seen = new Set(), out = [];
  const walk = (f) => {
    if (seen.has(f)) return; seen.add(f);
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/^\s*import\s[^'"]*?from\s*'([^']+)'|^\s*import\s*'([^']+)'|^\s*export\s[^'"]*?from\s*'([^']+)'/gm)) {
      const p = m[1] || m[2] || m[3]; if (p.startsWith('.')) walk(resolve(dirname(f), p));
    }
    out.push(relative(ROOT, f).split(sep).join('/'));   // URL paths: '/' on Windows too
  };
  walk(resolve(ROOT, entry));
  return out;
}

test('every statically imported module is preloaded, and nothing else', () => {
  const html = readFileSync(resolve(ROOT, 'index.html'), 'utf8');
  const pre = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]);
  const graph = staticGraph('src/main.js');
  assert.deepEqual([...pre].sort(), [...graph].sort());
  assert.equal(pre[0], 'vendor/three.module.min.js', 'the biggest file starts first');
  assert.equal(new Set(pre).size, pre.length, 'no duplicates');
});

test('the browser is told to remember all the files it loads: the update check goes by that list (250 is what it keeps by itself)', () => {
  const html = readFileSync(resolve(ROOT, 'index.html'), 'utf8'), n = Number((html.match(/setResourceTimingBufferSize\((\d+)\)/) || [])[1]), files = (html.match(/rel="modulepreload"/g) || []).length;
  assert.ok(n >= files + 1000, `${n} for ${files} files and the land's tiles`); assert.ok(html.indexOf('setResourceTimingBufferSize') < html.indexOf('src="src/main.js"'));
});
