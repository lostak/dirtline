// An enduro (src/enduro.js): which trails, whose times, who leads; the same on every phone. And its riders (src/field.js) and its calls (src/crew.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { cleanEnduro, Enduro, ENDURO, isStage, pickStages } from '../src/enduro.js';
import { drawField, FIELD } from '../src/field.js';
import { Crew } from '../src/crew.js';
import { parseArea } from '../src/trails.js';
import { listRoutes, mergeRoutes } from '../src/runs.js';
import { makeFrame } from '../src/geo.js';

const T = (name, x, len, diff = 1, more = {}) => ({ name, kind: 'mtb', diff, len, drop: 100, statsOk: true, pts: [{ x, z: 0 }, { x, z: len / 2 }, { x, z: len }], ...more }), key = (r) => `${r.kind}:${r.name.toLowerCase()}`;
const names = (L) => L.map((r) => r.name);

test('stages: near, alike, each trail once, the hardest last; short, flat, nameless ones and ski runs never', () => {
  const a = T('A', 0, 1500), all = [a, T('Far', 9000, 1500), T('Near', 100, 1400), T('Hard', 200, 1600, 2), T('Pro', 50, 1500, 4), T('Tiny', 10, 200), T('Flat', 10, 1500, 1, { drop: 4 }), T('', 10, 1500), T('Ski', 10, 1500, 1, { kind: 'run' }), T('a', 20, 1500)];
  assert.deepEqual(names(pickStages(a, all, key)), ['A', 'Near', 'Hard']); assert.deepEqual(names(pickStages(a, [...all].reverse(), key)), ['A', 'Near', 'Hard'], 'however the list is ordered');
  assert.equal(pickStages(a, all, key, 5).length, 4); assert.deepEqual(names(pickStages(a, [a], key)), ['A']);
  assert.ok(isStage(T('New', 0, 900, 1, { drop: undefined })) && isStage(T('Not measured yet', 0, 900, 1, { drop: 0, statsOk: false })) && !isStage(null) && !isStage(all[5]));
  assert.ok(!isStage(T('Known to be flat', 0, 900, 1, { drop: 100, fall: 4 })) && isStage(T('Known to fall', 0, 900, 1, { drop: 0, fall: 90 })), 'the drop that came with the park counts first: the same on every phone');
});

test('times: the first one counts, the lowest total leads, a missed stage is the slowest there and half a minute', () => {
  const e = new Enduro({ id: 'q', stages: [['a', 'A'], ['b', 'B'], ['c', 'C']] });
  assert.ok(e.put(0, 'you', 'Me', 100, { you: true })); assert.ok(!e.put(0, 'you', 'Me', 90)); e.put(0, 'x', 'Ann', 95.5); e.put(0, 'y', 'Bo', 120);
  let t = e.table(1); assert.deepEqual(t.map((r) => [r.name, r.total, r.gap, r.place, r.up]), [['Ann', 95.5, 0, 1, 0], ['Me', 100, 4.5, 2, 0], ['Bo', 120, 24.5, 3, 0]]);
  e.i = 1; e.put(1, 'you', 'Me', 80); e.put(1, 'x', 'Ann', 90.25);
  t = e.table(2); assert.deepEqual(t.map((r) => [r.name, r.total, r.gap, r.up, r.late]), [['Me', 180, 0, 1, 0], ['Ann', 185.75, 5.75, -1, 0], ['Bo', 120 + 90.25 + ENDURO.LATE, 60.25, 0, 1]]); assert.ok(t[0].you);
  for (const bad of [0, -5, NaN, 4000, 'x']) assert.ok(!e.put(2, 'z', 'Cy', bad)); assert.ok(!e.put(7, 'z', 'Cy', 50)); assert.ok(e.has(1, 'x') && !e.has(1, 'y'));
});

test('over the wire: whoever hears the call of a stage has the same table; nonsense is refused', () => {
  const a = new Enduro({ id: 'q', stages: [['a', 'A'], ['b', 'B']] }); a.put(0, 'A1', 'Ann', 61.234); a.put(0, 'B2', 'Bo', 64); a.put(0, 'field:0', 'Moss', 60, { bot: true }); a.i = 1;
  const w = cleanEnduro(JSON.parse(JSON.stringify(a.wire()))); assert.ok(!JSON.stringify(w).includes('Moss'));
  const b = new Enduro({ id: w.id, stages: w.s }); b.put(0, 'B2', 'Bo', 64, { you: true }); b.hear(w, 'B2'); b.put(0, 'field:0', 'Moss', 60, { bot: true });
  assert.equal(b.i, 1); const plain = (e) => e.table(1).map((r) => [r.id, r.name, r.total, r.place]); assert.deepEqual(plain(b), plain(a));
  for (const bad of [null, 'x', {}, { id: 'q', i: 0, s: [['a', 'A']] }, { id: 'q', i: 2, s: [['a'], ['b']] }, { id: '', i: 0, s: [['a'], ['b']] }, { id: 'q', i: 0.5, s: [['a'], ['b']] }, { id: 'q', i: 0, s: [['a'], 7] }, { id: 'q', i: 0, s: Array(9).fill(['a', 'A']) }]) assert.equal(cleanEnduro(bad), null);
  const odd = cleanEnduro({ id: 'q'.repeat(99), i: 1, s: [['a', 'x'.repeat(999)], ['b']], t: [['z', 'Z', 'NaN', 50], 5, ...Array(99).fill(['k', 'K', 1e9])] }); assert.ok(odd.id.length <= 16 && odd.s[0][1].length <= 60 && odd.t.length <= 24); assert.deepEqual(odd.t[0], ['z', 'Z', 0, 0], 'no time on a stage still to come');
});

test('its riders: the same faces on every stage, better and worse days, never quicker than a rider can be', () => {
  const S = [0, 1, 2].map((stage) => drawField({ seed: 'k', ref: 100, stage })), who = (f) => f.map((w) => `${w.id} ${w.name} ${w.kit}`).sort();
  assert.deepEqual(who(S[0]), who(S[1])); assert.deepEqual(who(S[1]), who(S[2])); assert.deepEqual(S[1], drawField({ seed: 'k', ref: 100, stage: 1 }));
  let swaps = 0; for (let n = 0; n < 60; n++) { const o = [0, 1, 2].map((stage) => drawField({ seed: `s${n}`, ref: 100, stage })); for (const f of o) { assert.ok(f.every((w, i) => w.time >= 100 * FIELD.FLOOR && (!i || w.time >= f[i - 1].time))); } if (new Set(o.map((f) => f[0].id)).size > 1) swaps++; const plain = drawField({ seed: `s${n}`, ref: 100 }); for (const w of o[0]) assert.ok(Math.abs(w.time / plain.find((x) => x.id === w.id).time - 1) <= FIELD.FORM + 0.03); }
  assert.ok(swaps > 6, `somebody else wins a stage now and then: ${swaps} of 60`);
});

test('its calls: friends go on to the next stage with the caller, others may not cut in', () => {
  // two rooms wired back to back
  let now = 1e6; const crews = [], mk = (id) => { const c = new Crew(() => null, { id, name: id }, { now: () => now, clock: () => now }); c.send = (m) => { for (const o of crews) if (o !== c) o.receive(JSON.parse(JSON.stringify(m)), id); }; crews.push(c); return c; };
  const a = mk('ann'), b = mk('bo'), x = mk('cy'); for (const c of crews) for (const o of crews) if (o !== c) c.syncPeers([{ id: o.me.id, name: o.me.name }], null);
  const e = new Enduro({ id: 'q', stages: [['mtb:a', 'A'], ['mtb:b', 'B']] }); a.callGroup('mtb:a', 'A', undefined, null, e.wire()); assert.equal(b.group.enduro.i, 0); b.group.joined = true;
  x.callGroup('mtb:c', 'C', undefined, null, { id: 'q', i: 1, s: [['mtb:a', 'A'], ['mtb:c', 'C']] }); assert.equal(b.group.key, 'mtb:a', 'only its caller calls the next');
  e.put(0, 'ann', 'ann', 60); e.i = 1; now += 60000; a.callGroup('mtb:b', 'B', ENDURO.LEAD, null, e.wire()); assert.equal(b.group.key, 'mtb:b'); assert.ok(b.group.joined && !b.group.mine); assert.equal(b.group.results.size, 0); assert.deepEqual(b.group.enduro.t, [['ann', 'ann', 60, 0]]); assert.equal(b.group.at, now + ENDURO.LEAD);
  now += 1000; a.reannounce(); assert.equal(b.group.enduro.i, 1); assert.ok(b.group.joined);
});

test('the parks have enduros in them', async () => {
  const j = JSON.parse(gunzipSync(await readFile(new URL('./fixtures/whistler.json.gz', import.meta.url)))), area = parseArea(j.elements, makeFrame(j.lat, j.lon)), L = listRoutes(mergeRoutes(area.trails), (x, z) => 1000 + z * 0.2 + x * 0.1, () => true), k = (r) => (r.name ? `${r.kind}:${r.name.toLowerCase()}` : r.id);
  const firsts = L.filter(isStage); let n = 0; assert.ok(firsts.length > 40); for (const r of firsts) { const s = pickStages(r, L, k); assert.equal(new Set(s.map(k)).size, s.length); if (s.length === ENDURO.STAGES) n++; for (const q of s) assert.ok(isStage(q)); } assert.ok(n > firsts.length * 0.95, `${n} of ${firsts.length}`);
});
