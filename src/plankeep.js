// What a park was worked out to (src/area.js) is kept on the device, so the next ride there has its trails at once: on a slow phone that work is
// what the loading screen waits for. A plan is kept under everything it comes from: the park's file, the spot, and the code that did it (CODE: a sum over
// FILES, tests/plankeep.accuracy.test.js says what it has to be). Only a worker whose own files come to that sum puts one in, so a page that is
// half an old version and half a new one leaves nothing wrong behind. Runs in src/area.worker.js; without a database there it does nothing. Pure but for shelf().
export const PLANS = {
  CODE: '10unycy-1bfowbt',
  FILES: ['area', 'bends', 'city', 'detail', 'drops', 'geo', 'hips', 'ladders', 'logs', 'overpass', 'pieces', 'seesaw', 'trails', 'wallride'],
  MOST: 5,       // parks that are kept: the last ones ridden
  LATER: 6000,   // ms after a plan is sent that it is put away: the ride has begun by then
};
// two sums of 32 bits over a text (the way its lines end doesn't count)
export function sumOf(text, a = 0x811c9dc5, b = 0x9e3779b9) { for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); if (c === 13) continue; a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b + c, 0x85ebca6b) ^ (b >>> 13); } return [a >>> 0, b >>> 0]; }
const written = (s) => s.map((v) => v.toString(36)).join('-');
export const codeOf = (texts) => { let s = []; for (const t of texts) s = sumOf(t, ...s); return written(s); };
export const keyOf = (text, lat, lon, code = PLANS.CODE) => `${code}/${lat},${lon}/${text.length}/${written(sumOf(text))}`;
// its flat numbers, which go over to the page without a copy
export function buffersOf(say, out = new Set()) { if (ArrayBuffer.isView(say)) out.add(say.buffer); else if (say && typeof say === 'object' && !Array.isArray(say)) for (const v of Object.values(say)) buffersOf(v, out); return [...out]; }
// the plan as it was, for the shelf: what goes over to the page without a copy (send: its buffers) is no longer here afterwards
export function copyOf(say, send) {
  const gone = new Set(send), go = (v) => (ArrayBuffer.isView(v) ? (gone.has(v.buffer) ? v.slice() : v) : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).map(([k, w]) => [k, go(w)])) : v);
  return go(say);
}
// shelf: { get(key), put(key, plan, at), list() -> [[key, at]], drop(key) }, each a promise
export async function keep(shelf, key, plan, at) {
  await shelf.put(key, plan, at); const all = (await shelf.list()).sort((a, b) => b[1] - a[1]);
  for (const [k] of all.slice(PLANS.MOST)) await shelf.drop(k); return Math.min(all.length, PLANS.MOST);
}
// this browser's: a plan by its key, and beside it when it was ridden last (a list of them should not read ten megabytes each)
export async function shelf(idb = globalThis.indexedDB) {
  const ask = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => no(r.error || new Error('blocked')); });
  const open = idb.open('dirtline-plans', 1); open.onupgradeneeded = () => { open.result.createObjectStore('plan'); open.result.createObjectStore('when'); };
  const db = await ask(open), on = (name, mode = 'readonly') => db.transaction(name, mode).objectStore(name);
  const both = (f) => new Promise((ok, no) => { const t = db.transaction(['plan', 'when'], 'readwrite'); t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error || new Error('not kept')); f(t.objectStore('plan'), t.objectStore('when')); });
  return {
    get: (k) => ask(on('plan').get(k)), put: (k, plan, at) => both((p, w) => { p.put(plan, k); w.put(at, k); }), drop: (k) => both((p, w) => { p.delete(k); w.delete(k); }), touch: (k, at) => ask(on('when', 'readwrite').put(at, k)),
    list: async () => { const s = on('when'), [k, v] = await Promise.all([ask(s.getAllKeys()), ask(s.getAll())]); return k.map((q, i) => [q, v[i]]); },
  };
}
