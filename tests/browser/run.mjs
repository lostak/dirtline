// The browser checks, one after another: npm run test:browser. On GitHub they are shared out over machines (PART=1/2), as all of them on
// one take longer than a job may. A new check goes in the list, with about how many seconds it takes there.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const CHECKS = { boot: 25, turns: 60, radar: 45, look: 60, city: 60, tune: 60, mass: 70, group: 75, season: 90, watch: 100, sky: 25, relay: 121, hide: 60, night: 50, seesaw: 40, coach: 90, goals: 70, fair: 22, log: 44, drop: 48, hip: 16, wall: 31, bag: 37, pump: 50, motor: 61, panels: 19, keys: 30, couch: 60, real: 70, lists: 30, draw: 138, own: 112, plans: 70, over: 21, rows: 1, garage: 49, phone: 141, replay: 95, film: 110, company: 37, pose: 93, duo: 133, race: 83, enduro: 133, train: 59, liftpal: 25, golf: 20, hay: 36, steam: 17, grove: 26, water: 18, voice: 38, daily: 45, cup: 60, watch: 33, phototrue: 4, sky: 6, post: 4, pad: 112, sw: 29, fun: 43, hop: 70, portal: 28, load: 101, pixels: 2, manual: 22, tricks: 26, graphics: 229, ladders: 29, gap: 53, slick: 11, slalom: 166, show: 170, dash: 88, regain: 123, perf: 200 };
// shares: the longest first, each to whoever has the least to do; in the list's order within a share
export function shares(n) {
  const out = Array.from({ length: n }, () => ({ t: 0, of: [] }));
  for (const [k, t] of Object.entries(CHECKS).sort((a, b) => b[1] - a[1])) { const s = out.reduce((a, b) => (b.t < a.t ? b : a)); s.t += t; s.of.push(k); }
  return out.map((s) => Object.keys(CHECKS).filter((k) => s.of.includes(k)));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = fileURLToPath(new URL('.', import.meta.url)), there = readdirSync(dir).filter((f) => f.endsWith('.smoke.mjs')).map((f) => f.slice(0, -10)), left = there.filter((k) => !(k in CHECKS));
  if (left.length) { console.error(`not in the list of ${import.meta.url}: ${left.join(', ')}`); process.exit(1); }
  const [i, n] = (process.env.PART || '1/1').split('/').map(Number);
  for (const k of shares(n)[i - 1]) {
    const t = Date.now(), r = spawnSync(process.execPath, [`${dir}${k}.smoke.mjs`], { stdio: 'inherit' }); console.log(`${k}: ${r.status === 0 ? 'passed' : 'FAILED'} in ${Math.round((Date.now() - t) / 1000)} s`);
    if (r.status !== 0) process.exit(1);
  }
}
