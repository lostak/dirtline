// The game's modules for a portal, which is mostly opened by people who have never been there: some 300 files become a few dozen without comments and
// spaces, with what is only fetched when needed still on its own. Names stay as they are: some materials tell their programs apart by the text of a
// function, and short names could make two of them read the same (they would save another 5%). esbuild does it and is handed in by who calls (the game itself needs no packages).
import { readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { PLANS } from '../src/plankeep.js';

// the page's two scripts share what they both use; a worker is one file, so it starts after one request
export const PAGE = ['headstart', 'main'], WORKERS = ['area.worker', 'tiles.worker'];
// read as text by a worker that checks its own version (src/plankeep.js): they stay as they are
export const ASIS = PLANS.FILES.map((f) => `src/${f}.js`);

// a module that asks for its own address still gets the one it had
const where = (src) => ({ name: 'where', setup(b) { b.onLoad({ filter: /\.js$/ }, async ({ path }) => { const rel = relative(src, path).split('\\').join('/'), code = await readFile(path, 'utf8'); return rel.startsWith('..') ? null : { contents: code.replaceAll('import.meta.url', `new URL('./${rel}', import.meta.url).href`), loader: 'js' }; }); } });

// -> { files: { served path: text }, first: [served paths the page needs before it starts] }
export async function bundle(esbuild, root) {
  const src = join(root, 'src'), out = join(root, 'src'), files = {}, first = [];
  const make = (names, o) => esbuild.build({ entryPoints: names.map((n) => join(src, `${n}.js`)), bundle: true, format: 'esm', minifyWhitespace: true, minifySyntax: true, target: 'es2022', legalComments: 'none', charset: 'utf8', outdir: out, chunkNames: 'part-[hash]', external: ['*/three.module.min.js'], write: false, metafile: true, absWorkingDir: root, plugins: [where(src)], logLevel: 'error', ...o });
  const page = await make(PAGE, { splitting: true }), work = await make(WORKERS, {}), named = (p) => relative(root, p).split('\\').join('/');
  for (const r of [page, work]) for (const f of r.outputFiles) { const k = named(f.path); if (ASIS.includes(k) || files[k]) throw new Error(`${k} is there twice`); files[k] = f.text; }
  const see = (k) => { if (first.includes(k)) return; first.push(k); for (const i of page.metafile.outputs[k].imports) if (i.kind === 'import-statement' && !i.external) see(i.path); }; for (const n of PAGE) see(`src/${n}.js`);
  return { files, first };
}
// the page asks for those files early, and no longer for the ones that went into them
export function preload(html, first) {
  const gone = html.replace(/<link rel="modulepreload" href="src\/[^"]+">\n?/g, ''), mark = '<link rel="modulepreload" href="vendor/three.module.min.js">'; if (!gone.includes(mark)) throw new Error('no place for the preloads');
  return gone.replace(mark, [mark, ...first.map((f) => `<link rel="modulepreload" href="${f}">`)].join('\n'));
}
