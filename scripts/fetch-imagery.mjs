#!/usr/bin/env node
// Fetch the latest baked spot photos (the "imagery" release the Bake imagery workflow publishes) into dist/imagery,
// where scripts/portal-build.mjs picks them up.   node scripts/fetch-imagery.mjs [--tag imagery-v1] [--out dist/imagery]
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('../', import.meta.url)));
export const RELEASE = { repo: 'lostak/dirtline', tag: 'imagery-v1', asset: 'dirtline-imagery.tar.gz' };
export const assetUrl = ({ repo, tag, asset } = RELEASE) => `https://github.com/${repo}/releases/download/${tag}/${asset}`;

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), opt = (k, d) => (a.indexOf(k) >= 0 ? a[a.indexOf(k) + 1] : d);
  const out = resolve(opt('--out', join(ROOT, 'dist', 'imagery'))), url = assetUrl({ ...RELEASE, tag: opt('--tag', RELEASE.tag) });
  const r = await fetch(url);
  if (!r.ok) { console.error(`${url}: HTTP ${r.status}`); process.exit(1); }
  const tgz = join(ROOT, 'dist', RELEASE.asset);
  await mkdir(join(ROOT, 'dist'), { recursive: true });
  await writeFile(tgz, Buffer.from(await r.arrayBuffer()));
  await rm(out, { recursive: true, force: true }); await mkdir(out, { recursive: true });
  execFileSync('tar', ['-xzf', tgz, '-C', out]);
  console.log(`imagery in ${out}`);
}
