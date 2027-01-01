// What is open, as classes on the body (src/shown.js), and no style rule that makes the browser look through the whole page at every new number.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SHOWN, watchShown } from '../src/shown.js';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), css = html.slice(0, html.indexOf('<body'));

test('no rule asks the body or the page what is in it', () => {
  const bad = [...css.matchAll(/(?:body|html|:root)[^\s{},>+~]*:has\([^{}]*/g), ...css.matchAll(/(?:^|[{},\s]):has\([^{}]*/g)].map((m) => m[0]); assert.deepEqual(bad, []);
});
test('each class the rules use is kept, and what it watches is on the page', () => {
  const used = new Set([...css.matchAll(/\.(is-[a-z]+)/g)].map((m) => m[1])); assert.deepEqual([...used].sort(), Object.keys(SHOWN).sort());
  for (const [q] of Object.values(SHOWN).flat()) assert.ok(q[0] === '#' ? html.includes(`id="${q.slice(1)}"`) : new RegExp(`class="[^"]*\\b${q.slice(1)}\\b`).test(html), q);
});
test('the classes follow what opens and closes, and touch the body only when something changes', () => {
  const el = (...c) => { const s = new Set(c); return { s, classList: { contains: (k) => s.has(k) } }; }, E = { '#result': [el('hide')], '#hud': [el()], '.panel': [el('hide'), el('hide')], '#notePop': [el('hide')], '#chatPop': [el('hide')], '#pop': [el()] }, on = new Set(); let writes = 0, tell = null; const seen = new Set();
  watchShown({ querySelectorAll: (q) => E[q], body: { classList: { toggle: (k, v) => { writes++; if (v) on.add(k); else on.delete(k); } } } }, class { constructor(f) { tell = f; } observe(e, o) { assert.deepEqual(o.attributeFilter, ['class']); seen.add(e); } });
  assert.deepEqual([...on], ['is-hud']); assert.equal(seen.size, 7); writes = 0; tell(); assert.equal(writes, 0);
  E['.panel'][1].s.delete('hide'); E['#chatPop'][0].s.delete('hide'); E['#pop'][0].s.add('best'); tell(); assert.deepEqual([...on].sort(), ['is-hud', 'is-panel', 'is-pop']); assert.equal(writes, 2); E['#pop'][0].s.add('on'); E['#result'][0].s.delete('hide'); E['#chatPop'][0].s.add('hide'); tell(); assert.deepEqual([...on].sort(), ['is-best', 'is-hud', 'is-panel', 'is-result']);
});
