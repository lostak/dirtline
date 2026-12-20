// A game portal's build of Dirtline (CrazyGames first): the same game with the portal's profile switched on
// (src/portal.js reads the <meta name="dirtline-portal"> tag this adds), only the files the game uses, relative paths
// only, and the portal's limits checked: file count, total size, and what loads before the first ride.
//   node scripts/portal-build.mjs [outDir] [--portal crazygames]   (default dist/crazygames)
// Prints a JSON report; exits non-zero when a limit is broken. buildPortal() is what the tests call.
import { readFile, writeFile, mkdir, readdir, stat, rm, copyFile } from 'node:fs/promises';
import { join, dirname, relative, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('../', import.meta.url)));
// the portal's limits (docs.crazygames.com/requirements/technical, read Dec 2026)
export const LIMITS = { files: 1500, totalMB: 250, initialMB: 50, mobileInitialMB: 20 };
// what ships: the page, the game's modules, the vendored libraries, the baked map data (and open imagery once baked)
const SHIP = ['index.html', 'src', 'vendor', 'data'];
const SKIP = [/\.test\.js$/, /(^|\/)\./, /\.map$/];

async function walk(dir, out = []) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (SKIP.some((r) => r.test(relative(ROOT, p)))) continue;
    if (e.isDirectory()) await walk(p, out); else out.push(p);
  }
  return out;
}

// local paths the page asks for must be relative (the portal serves the game from its own path)
export function absolutePaths(html) {
  const bad = [];
  for (const m of html.matchAll(/\b(?:src|href)="([^"]+)"/g)) {
    const u = m[1];
    if (/^(https?:|data:|blob:|#|mailto:)/.test(u)) continue;
    if (u.startsWith('/')) bad.push(u);
  }
  for (const m of html.matchAll(/\bimport\(\s*['"](\/[^'"]*)['"]/g)) bad.push(m[1]);
  return bad;
}
export function portalHtml(html, portal) {
  const tag = `<meta name="dirtline-portal" content="${portal}">`;
  if (/<meta name="dirtline-portal"/.test(html)) return html;
  return html.replace(/<head>/i, `<head>\n${tag}`);
}

// What a player downloads before the first ride starts on the portal: the page, every module it preloads or imports
// (the whole src tree is a safe over-count), three.js, the online client, and the landing spot's map data (the day's
// featured park lands, so count the biggest spot). Not MapLibre (the globe only) or the other spots.
export function initialFiles(files, sizes) {
  const spots = files.filter((f) => /^data\/spots\/[^/]+\.json$/.test(f)).sort((a, b) => sizes[b] - sizes[a]);
  return files.filter((f) => f === 'index.html' || (f.startsWith('src/') && f.endsWith('.js')) || f === 'vendor/three.module.min.js' || f === 'vendor/supabase.js' || f === spots[0]);
}

export async function buildPortal({ out = join(ROOT, 'dist', 'crazygames'), portal = 'crazygames', write = true } = {}) {
  const files = [];
  for (const s of SHIP) {
    const p = join(ROOT, s);
    const st = await stat(p).catch(() => null);
    if (!st) continue;
    if (st.isDirectory()) files.push(...await walk(p)); else files.push(p);
  }
  const rel = files.map((f) => relative(ROOT, f).split('\\').join('/')).sort();
  const sizes = {};
  for (const f of rel) sizes[f] = (await stat(join(ROOT, f))).size;
  const html = portalHtml(await readFile(join(ROOT, 'index.html'), 'utf8'), portal);
  sizes['index.html'] = Buffer.byteLength(html);
  const MB = 1024 * 1024, total = rel.reduce((s, f) => s + sizes[f], 0);
  const init = initialFiles(rel, sizes), initial = init.reduce((s, f) => s + (sizes[f] || 0), 0);
  const report = {
    portal, files: rel.length, totalMB: +(total / MB).toFixed(2), initialMB: +(initial / MB).toFixed(2),
    absolute: absolutePaths(html), biggestSpot: init.find((f) => f.startsWith('data/spots/')),
  };
  report.ok = report.files <= LIMITS.files && report.totalMB <= LIMITS.totalMB && report.initialMB <= LIMITS.mobileInitialMB && !report.absolute.length;
  if (write) {
    await rm(out, { recursive: true, force: true });
    for (const f of rel) {
      const to = join(out, f);
      await mkdir(dirname(to), { recursive: true });
      if (f === 'index.html') await writeFile(to, html); else await copyFile(join(ROOT, f), to);
    }
    await writeFile(join(out, 'portal-report.json'), JSON.stringify(report, null, 2));
  }
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), pi = args.indexOf('--portal');
  const portal = pi >= 0 ? args[pi + 1] : 'crazygames';
  const out = args.find((a, i) => !a.startsWith('--') && (pi < 0 || i !== pi + 1));
  const report = await buildPortal({ out: out ? resolve(out) : undefined, portal });
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exit(1);
}
