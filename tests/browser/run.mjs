// The browser checks, one after another: npm run test:browser. On GitHub they are shared out over machines (PART=1/2), as all of them on
// one take longer than a job may. A new check goes in the list, with about how many seconds it takes there.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const CHECKS = { boot: 25, relay: 75, seesaw: 50, coach: 50, fair: 50, log: 60, drop: 30, hip: 30, wall: 30, bag: 35, pump: 60, motor: 60, panels: 30, draw: 145, own: 75, plans: 60, over: 60, rows: 5, garage: 49, phone: 120, replay: 140, film: 70, company: 52, pose: 97, duo: 136, race: 105, enduro: 199, train: 42, liftpal: 39, golf: 20, hay: 25, steam: 25, grove: 25, water: 25, voice: 31, daily: 48, watch: 38, phototrue: 14, sky: 5, post: 30, pad: 117, sw: 28, fun: 40, hop: 76, portal: 26, load: 160, pixels: 5, manual: 20, tricks: 33, graphics: 250, ladders: 30, gap: 56, slick: 12, slalom: 248, show: 90, dash: 80, regain: 60, perf: 200 };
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
