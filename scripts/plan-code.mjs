// Writes the sum over the code that works a park out into src/plankeep.js (PLANS.CODE). Run it after a change to one of its files: node scripts/plan-code.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { PLANS, codeOf } from '../src/plankeep.js';
const src = (f) => new URL(`../src/${f}.js`, import.meta.url), code = codeOf(PLANS.FILES.map((f) => readFileSync(src(f), 'utf8'))), at = src('plankeep'), was = readFileSync(at, 'utf8');
writeFileSync(at, was.replace(/CODE: '[^']*'/, `CODE: '${code}'`)); console.log(code === PLANS.CODE ? `as it was: ${code}` : `${PLANS.CODE || 'none'} -> ${code}`);
