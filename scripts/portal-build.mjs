// A game portal's build of Dirtline (CrazyGames first): the same game with the portal's profile switched on
// (src/portal.js reads the <meta name="dirtline-portal"> tag this adds), only the files the game uses, relative paths
// only, and the portal's limits checked: file count, total size, and what loads before the first ride.
//   node scripts/portal-build.mjs [outDir] [--portal crazygames] [--imagery dir]   (default dist/crazygames)
// --imagery: the baked spot photos (scripts/bake-imagery.mjs; default dist/imagery when it exists, which
// scripts/fetch-imagery.mjs fills from the latest bake), shipped as data/imagery/.
// --bundle: the modules packed into a few small files (scripts/portal-bundle.mjs; needs esbuild: npm install --no-save esbuild).
// Prints a JSON report; exits non-zero when a limit is broken. buildPortal() is what the tests call.
import { readFile, writeFile, mkdir, readdir, stat, rm, copyFile } from 'node:fs/promises';
import { join, dirname, relative, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASIS, bundle, preload } from './portal-bundle.mjs';

const ROOT = resolve(fileURLToPath(new URL('../', import.meta.url)));
// the portal's limits (docs.crazygames.com/requirements/technical, read Dec 2026)
export const LIMITS = { files: 1500, totalMB: 250, initialMB: 50, mobileInitialMB: 20 };
// what ships: the page, the game's modules, the vendored libraries, the baked map data (and open imagery once baked)
const SHIP = ['index.html', 'privacy.html', 'src', 'vendor', 'data'];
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
// the portal's rule (requirements/gameplay): text is 11 px or more
export const MIN_TEXT = 11;
export const readable = (html) => html.replace(/(font(?:-size)?:[^;{}"]*?)(?<![\d.])(\d+(?:\.\d+)?)px/g, (all, before, n) => (Number(n) < MIN_TEXT ? `${before}${MIN_TEXT}px` : all));
export function portalHtml(html, portal) {
  const tag = `<meta name="dirtline-portal" content="${portal}">`;
  html = readable(html);
  if (/<meta name="dirtline-portal"/.test(html)) return html;
  return html.replace(/<head>/i, `<head>\n${tag}`);
}

// What a player downloads before the first ride starts on the portal: the page, every module it preloads or imports
// (the whole src tree is a safe over-count), three.js, the online client, and the landing spot's map data (the day's
// featured park lands, so count the biggest spot), plus the imagery index and the heaviest spot's baked photos.
// Not MapLibre (the globe only) or the other spots.
const PHOTO = /^data\/imagery\/(.+)-(far|mid|near)\.(jpg|png|webp)$/;
export function initialFiles(files, sizes) {
  const spots = files.filter((f) => /^data\/trails\/[^/]+\.json$/.test(f)).sort((a, b) => sizes[b] - sizes[a]);
  const groups = {};
  for (const f of files) { const m = PHOTO.exec(f); if (m) groups[m[1]] = (groups[m[1]] || 0) + sizes[f]; }
  const heavy = Object.keys(groups).sort((a, b) => groups[b] - groups[a])[0];
  return files.filter((f) => f === 'index.html' || f === 'data/climate.bin' || f === 'data/folk.bin' || f === 'data/slope.bin' || (f.startsWith('src/') && f.endsWith('.js')) || f === 'vendor/three.module.min.js' || f === 'vendor/supabase.js' || f === 'vendor/fonts/fonts.css' || /^vendor\/fonts\/.*-latin-(\d+-normal|wght-normal)\.woff2$/.test(f) || f === spots[0]
    || f === 'data/imagery/index.json' || (heavy && (PHOTO.exec(f) || [])[1] === heavy));
}

export async function buildPortal({ out = join(ROOT, 'dist', 'crazygames'), portal = 'crazygames', write = true, imagery = join(ROOT, 'dist', 'imagery'), esbuild = null } = {}) {
  const files = [];
  for (const s of SHIP) {
    const p = join(ROOT, s);
    const st = await stat(p).catch(() => null);
    if (!st) continue;
    if (st.isDirectory()) files.push(...await walk(p)); else files.push(p);
  }
  // served path -> file on disk: the repo's files, then the baked photos as data/imagery/*
  const from = {};
  for (const f of files) from[relative(ROOT, f).split('\\').join('/')] = f;
  if (imagery && (await stat(imagery).catch(() => null))?.isDirectory()) {
    for (const e of await readdir(imagery)) if (/\.(jpg|png|webp|json)$/.test(e) && e !== 'probe.json') from[`data/imagery/${e}`] = join(imagery, e);
  }
  // packed: every module of the game gives way to what it went into
  const pack = esbuild ? await bundle(esbuild, ROOT) : null;
  if (pack) { for (const f of Object.keys(from)) if (/^src\/.*\.js$/.test(f) && !ASIS.includes(f)) delete from[f]; for (const f in pack.files) from[f] = null; }
  const rel = Object.keys(from).sort();
  const sizes = {};
  for (const f of rel) sizes[f] = from[f] ? (await stat(from[f])).size : Buffer.byteLength(pack.files[f]);
  const page = await readFile(join(ROOT, 'index.html'), 'utf8'), html = portalHtml(pack ? preload(page, pack.first) : page, portal);
  sizes['index.html'] = Buffer.byteLength(html);
  const MB = 1024 * 1024, total = rel.reduce((s, f) => s + sizes[f], 0);
  const init = initialFiles(rel, sizes), initial = init.reduce((s, f) => s + (sizes[f] || 0), 0);
  const report = {
    portal, files: rel.length, packed: pack ? Object.keys(pack.files).length : 0, photos: rel.filter((f) => PHOTO.test(f)).length, totalMB: +(total / MB).toFixed(2), initialMB: +(initial / MB).toFixed(2),
    absolute: absolutePaths(html), biggestSpot: init.find((f) => f.startsWith('data/trails/')),
  };
  report.ok = report.files <= LIMITS.files && report.totalMB <= LIMITS.totalMB && report.initialMB <= LIMITS.mobileInitialMB && !report.absolute.length;
  if (write) {
    await rm(out, { recursive: true, force: true });
    for (const f of rel) {
      const to = join(out, f);
      await mkdir(dirname(to), { recursive: true });
      if (f === 'index.html') await writeFile(to, html); else if (from[f]) await copyFile(from[f], to); else await writeFile(to, pack.files[f]);
    }
    await writeFile(join(out, 'portal-report.json'), JSON.stringify(report, null, 2));
  }
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), pi = args.indexOf('--portal'), ii = args.indexOf('--imagery');
  const portal = pi >= 0 ? args[pi + 1] : 'crazygames';
  const out = args.find((a, i) => !a.startsWith('--') && (pi < 0 || i !== pi + 1) && (ii < 0 || i !== ii + 1));
  const esbuild = args.includes('--bundle') ? await import('esbuild') : null;
  const report = await buildPortal({ out: out ? resolve(out) : undefined, portal, esbuild, ...(ii >= 0 ? { imagery: resolve(args[ii + 1]) } : {}) });
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exit(1);
}
