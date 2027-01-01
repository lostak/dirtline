// A bike set up for the day (src/setup.js): does each tyre and each spring give and take what it says, and is none of them simply the best?
import test from 'node:test';
import assert from 'node:assert/strict';
import { TYRE_SETS, SPRING_SETS, cleanTyres, cleanSprings, treadOn, springs, tyresFor, TyreOffer, DAY } from '../src/setup.js';
import { BIKES, BIKE_IDS, bikeOf, ratings, bikeCards } from '../src/bikes.js';
import { newBike, placeBike, step, sagOf, wetSurface, WEATHER, SUSP } from '../src/bike.js';
import { bikeParts, tyreShape, TYRES, KNOBBLY, FINE } from '../src/bikeparts.js';
import { buildRider, disposeRider, recut } from '../src/model.js';
import { KNOB_HUM } from '../src/sound.js';

const DT = 1 / 120, still = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false };
const world = (height = () => 0, s = {}) => ({ height, normal: (x, z) => { const e = 0.05, a = height(x + e, z) - height(x - e, z), b = height(x, z + e) - height(x, z - e), l = Math.hypot(a, 2 * e, b); return { x: -a / l, y: 2 * e / l, z: -b / l }; }, surface: () => ({ grip: 0.95, roll: 0.02, onTrail: true, rough: 0.15, dir: null, ...s }) });
const ride = (w, set, { secs = 8, v = 6, inp = {}, weather = {}, kind = 'trail' } = {}) => { Object.assign(WEATHER, { wet: 0, snow: 0 }, weather); const b = newBike(0, 0, 0, 0, kind, set); placeBike(w, b, 0, 0, 0); b.v.z = -v; let turn = 0, bottoms = 0, top = 0; for (let i = 0; i < secs / DT; i++) { const yaw = b.yaw; for (const e of step(w, b, { ...still, ...inp, ...(inp.hop ? { hop: i < 60 } : {}) }, DT)) if (e.type === 'bottom') bottoms++; turn += Math.abs(b.yaw - yaw) < 1 ? Math.abs(b.yaw - yaw) : 0; top = Math.max(top, b.p.y - w.height(b.p.x, b.p.z)); } Object.assign(WEATHER, { wet: 0, snow: 0 }); return { far: -b.p.z, turn, bottoms, top, speed: b.speed, b }; };
const flat = world(), hill = (k) => world((x, z) => k * z), T = (tyres) => ({ tyres }), S = (s) => ({ springs: s });

test('the tyres and springs they come with change nothing, and what is none of them is those', () => {
  for (const v of [undefined, null, '', 'x', '__proto__', 7]) { assert.equal(cleanTyres(v), 'all'); assert.equal(cleanSprings(v), 'mid'); }
  assert.deepEqual([...treadOn('all', { onTrail: true }, { grip: 0.8, roll: 1.3 }, 1)], [1, 1]); assert.equal(springs(BIKES.trail, 'mid'), BIKES.trail); assert.equal(springs(BIKES.dh, 'soft'), springs(BIKES.dh, 'soft'), 'worked out once'); assert.equal(BIKES.dh.stiff, undefined, 'the bike itself is left alone');
  const a = ride(hill(0.08), {}), c = ride(hill(0.08), undefined); assert.equal(a.far, c.far);
});

test('fast tyres roll further in the dry and turn less sharply; mud tyres drag', () => {
  const far = (t, o) => ride(hill(0.05), T(t), o).far, bend = (t, o) => ride(flat, T(t), { secs: 1.2, v: 9, inp: { steer: 1 }, ...o }).turn;
  const d = { fast: far('fast'), all: far('all'), mud: far('mud') }; assert.ok(d.fast > d.all * 1.01 && d.all > d.mud * 1.01, JSON.stringify(d)); assert.ok(d.fast < d.all * 1.12, 'a little, not a motor');
  assert.ok(bend('fast') < bend('all') * 0.985, `${bend('fast')} ${bend('all')}`); assert.ok(bend('mud') <= bend('all'));
});

test('in mud and in snow the spikes hold best, roll best, and the fast ones least', () => {
  for (const weather of [{ wet: 1 }, { snow: 1 }]) for (const s of [{}, { onTrail: false, grip: 0.8, roll: 0.05 }]) {
    const w = world(() => 0, s), bend = (t) => ride(w, T(t), { secs: 1.2, v: 9, inp: { steer: 1 }, weather }).turn; assert.ok(bend('mud') > bend('all') * 1.02 && bend('all') > bend('fast') * 1.02, `${JSON.stringify([weather, s])} ${bend('mud')} ${bend('all')} ${bend('fast')}`);
  }
  const far = (t) => ride(hill(0.05), T(t), { weather: { wet: 1 } }).far; assert.ok(far('mud') > far('all'), `${far('mud')} ${far('all')}`);
  // never more than the same ground gives dry, and no knob bites into a wet root, a wet road or planks
  for (const wet of [0.2, 0.6, 1]) for (const rough of [0, 0.5, 1]) for (const paved of [false, true]) { const s = { onTrail: true, rough, paved }, W = wetSurface(s, wet), [g, r] = treadOn('mud', s, W, rough); assert.ok(W.grip * g < 1 && r > 0.8, `${wet} ${rough} ${paved}: ${g} ${r}`); if (paved || rough === 1) assert.ok(g < 1, `no better on ${paved ? 'a road' : 'roots'}: ${g}`); }
});

test('what a tyre does comes on smoothly as the ground gets wet', () => {
  for (const t of ['fast', 'mud']) { let was = null; for (let i = 0; i <= 100; i++) { const s = { onTrail: true, rough: 0.3 }, now = treadOn(t, s, wetSurface(s, i / 100), 0.45); if (was) for (const k of [0, 1]) assert.ok(Math.abs(now[k] - was[k]) < 0.01, `${t} ${i}: ${was} ${now}`); was = now; } }
});

test('soft springs keep rolling over rough ground, firm ones hop, pump and land: each bike keeps its travel', () => {
  const rough = (s) => ride(world((x, z) => 0.14 * z, { rough: 0.8, roll: 0.05 }), S(s)).far; assert.ok(rough('soft') > rough('mid') * 1.01 && rough('mid') > rough('firm') * 1.01, `${rough('soft')} ${rough('mid')} ${rough('firm')}`);
  const hop = (s) => ride(flat, S(s), { secs: 2, inp: { hop: true } }).top; assert.ok(hop('firm') > hop('mid') * 1.04 && hop('mid') > hop('soft') * 1.04);
  const bumps = world((x, z) => 0.16 * Math.sin(z * 1.6)), hits = (s) => ride(bumps, S(s), { v: 10, secs: 3, inp: { pedal: 1 } }).bottoms; assert.ok(hits('soft') >= hits('mid') && hits('mid') >= hits('firm') && hits('soft') > hits('firm'), `${hits('soft')} ${hits('mid')} ${hits('firm')}`);
  for (const k of BIKE_IDS) for (const s of Object.keys(SPRING_SETS)) { const b = newBike(0, 0, 0, 0, k, S(s)), [f, r] = sagOf(b); placeBike(flat, b, 0, 0, 0); assert.deepEqual([b.suspF, b.suspR], [f, r]); assert.ok(f / BIKES[k].front > 0.2 && f / BIKES[k].front < 0.4); for (let i = 0; i < 240; i++) step(flat, b, still, DT); assert.ok(Math.abs(b.susp) < 0.02, `${k} ${s} stands still at ${b.susp}`); }
  assert.ok(sagOf(newBike(0, 0, 0, 0, 'trail', S('soft')))[0] > SUSP.travelF * SUSP.sag && sagOf(newBike(0, 0, 0, 0, 'trail', S('firm')))[0] < SUSP.travelF * SUSP.sag);
});

test('the bars say so, and none of them is best at everything', () => {
  const sum = (o) => { const r = Object.fromEntries(ratings('trail', o)); return r; }, d = sum({}), fast = sum(T('fast')), mud = sum(T('mud')), soft = sum(S('soft')), firm = sum(S('firm'));
  assert.ok(fast.Pedalling > d.Pedalling && d.Pedalling > mud.Pedalling); assert.ok(mud['Mud and snow'] > d['Mud and snow'] && d['Mud and snow'] > fast['Mud and snow']); assert.ok(fast['Dry corners'] < d['Dry corners']); assert.ok(soft['Rough ground'] > firm['Rough ground'] && firm.Pumping > soft.Pumping && firm['Hard landings'] > soft['Hard landings']);
  for (const o of [T('fast'), T('mud'), S('soft'), S('firm')]) { const r = sum(o), up = Object.keys(r).filter((k) => r[k] > d[k]), down = Object.keys(r).filter((k) => r[k] < d[k]); assert.ok(up.length && down.length, JSON.stringify([o, up, down])); }
  for (const id of BIKE_IDS) for (const t of Object.keys(TYRE_SETS)) for (const s of Object.keys(SPRING_SETS)) for (const [what, n] of ratings(id, { tyres: t, springs: s })) assert.ok(Number.isInteger(n) && n >= 1 && n <= 10, `${id} ${what}`);
  const html = bikeCards('dh', { tyres: 'mud', springs: 'nope' }); assert.match(html, /aria-checked="true" data-setup="tyres:mud"/); assert.match(html, /aria-checked="true" data-setup="springs:mid"/); assert.equal(html.match(/data-setup=/g).length, 6); assert.equal(bikeOf('dh').name, 'Downhill bike');
});

test('the knobs are cut for it: as high off the ground, taller and fewer for mud, on the same bike', () => {
  const tall = (kind, t) => { const g = bikeParts(kind, 1, t).wheels[0], all = []; for (const q of Object.values(g)) { const P = q.attributes.position; for (let i = 0; i < P.count; i++) all.push(Math.hypot(P.getY(i), P.getZ(i))); } return Math.max(...all); };
  for (const kind of BIKE_IDS) { for (const t of Object.keys(KNOBBLY)) { const q = tyreShape(kind, t); assert.ok(Math.abs(q.R + q.r + q.KNOB - (TYRES[kind].R + TYRES[kind].r + TYRES[kind].KNOB)) < 1e-9); assert.ok(q.R - q.r > 0.28 && q.R - q.r < 0.306, 'on its rim'); assert.ok(Math.abs(tall(kind, t) - tall(kind, 'all')) < 0.002, `${kind} ${t}`); } assert.ok(tyreShape(kind, 'mud').KNOB > tyreShape(kind, 'all').KNOB && tyreShape(kind, 'fast').KNOB < tyreShape(kind, 'all').KNOB); }
  assert.ok(KNOB_HUM.mud[0] > 1 && KNOB_HUM.fast[0] < 1 && KNOB_HUM.mud[1] < KNOB_HUM.fast[1]); assert.deepEqual(Object.keys(KNOB_HUM).sort(), Object.keys(TYRE_SETS).sort()); assert.deepEqual(KNOB_HUM.all, [1, 1]);
  assert.equal(bikeParts('trail', 1, 'mud').frame, bikeParts('trail', 1).frame); assert.equal(bikeParts('trail', 1, 'mud').crank, bikeParts('trail', 1).crank, 'only its wheels are its own');
  const n = (d, t) => Object.values(bikeParts('trail', d, t).wheels[0]).reduce((a, g) => a + g.attributes.position.count, 0); assert.ok(n(2, 'mud') > n(1, 'mud') * 1.5, 'the fine cut is finer there too'); assert.ok(n(2, 'fast') < n(2, 'all') * 1.3 && FINE.KNOBS === 80);
  const A = buildRider({ tyres: 'mud' }), B = buildRider({}); assert.notEqual(A.userData.whole.geometry, B.userData.whole.geometry); const g1 = A.userData.whole.geometry; recut(A, 2); assert.notEqual(A.userData.whole.geometry, g1); recut(A, 1); assert.equal(A.userData.whole.geometry, g1); disposeRider(A); disposeRider(B);
});

test('on a wet day the prompt offers spikes, on a dry one it takes them off, once, and says no more when you leave it', () => {
  assert.deepEqual([tyresFor(1, 0), tyresFor(0, 1), tyresFor(0, 0), tyresFor(0.3, 0)], ['wet', 'snow', 'dry', '']);
  const run = (o, t, day) => { let said = ''; for (let i = 0; i < t / 0.1; i++) said = o.step(0.1, day) || said; return said; }, wet = { wet: 1, snow: 0, tyres: 'all', moving: true };
  let o = new TyreOffer(); assert.equal(run(o, DAY.AFTER - 1, wet), '', 'not at once'); assert.equal(run(o, 3, wet), 'mud'); assert.match(o.words('mud').text, /Wet/); assert.equal(o.step(0.1, { ...wet, tyres: 'mud' }), '', 'they are on');
  o = new TyreOffer(); run(o, 60, wet); assert.equal(o.step(0.1, wet), 'mud', 'it waits for you to stop'); run(o, DAY.SHOW + 1, { ...wet, moving: false }); assert.equal(o.step(0.1, wet), '', 'then it lets it be'); assert.equal(run(o, 20, { wet: 0, snow: 0, tyres: 'mud', moving: true }), 'all'); assert.match(o.words('all').text, /Dry/); assert.equal(run(o, 20, { wet: 0, snow: 1, tyres: 'all', moving: true }), 'mud'); assert.match(o.words('mud').text, /Snow/);
  o = new TyreOffer(); assert.equal(run(o, 60, { wet: 0, snow: 0, tyres: 'all', moving: true }), ''); assert.equal(run(o, 60, { wet: 0, snow: 0, tyres: 'fast', moving: true }), '');
});
