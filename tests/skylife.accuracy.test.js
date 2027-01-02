import test from 'node:test';
import assert from 'node:assert/strict';
import { GLIDE, GLIDE_LIGHT, flown, flight, gliderAt, slotAt, METEOR, SHOWERS, showersAt, meteorIn, streakOf, BOW, bowNow, bowTop } from '../src/skylife.js';
import { FEATURED } from '../src/spots.js';

const hill = (x, z) => 1400 + 500 * Math.sin(x / 900) * Math.cos(z / 1100) + 90 * Math.sin(x / 170), all = [];
for (let k = 0; k < GLIDE.SLOTS; k++) for (let n = 0; n < 12; n++) all.push(flight('46.20,6.80', k, n, hill));
test('a paraglider flies as a real one does: 10 m/s, no jumps, no faster up or down than air goes, and always clear of the land', () => {
  for (const F of all) {
    assert.ok(F.parts.length >= 6 && F.ends > 200 && F.ends <= GLIDE.CYCLE, `${F.ends}`); let was = null;
    for (let t = 0; t < F.ends; t += 0.1) {
      const g = gliderAt(F, t); if (was) { const v = Math.hypot(g.x - was.x, g.z - was.z) / 0.1, turn = Math.abs(Math.atan2(Math.sin(g.yaw - was.yaw), Math.cos(g.yaw - was.yaw))) / 0.1, up = (g.y - was.y) / 0.1; assert.ok(Math.abs(v - GLIDE.V) < 0.15, `${v} m/s at ${t}`); assert.ok(turn < GLIDE.V / GLIDE.R + 0.02, `${turn} rad/s`); assert.ok(up < GLIDE.LIFT[1] + 0.05 && up > -GLIDE.SINK - 0.01, `${up} m/s up`); assert.ok(Math.abs(g.bank - was.bank) < 0.05);
        // it goes where it looks
        const d = Math.hypot(g.x - was.x, g.z - was.z); assert.ok((-Math.sin(g.yaw) * (g.x - was.x) - Math.cos(g.yaw) * (g.z - was.z)) / d > 0.99); }
      assert.ok(g.y - hill(g.x, g.z) > 25, `${(g.y - hill(g.x, g.z)).toFixed(0)} m over the ground at ${t}`); was = g;
    }
  }
  // into the turn: to the right of its way is where the wing goes down, and where the middle of the circle is
  const F = all.find((f) => f.way > 0), c = F.parts[0].turn, g = gliderAt(F, 20), right = [Math.cos(g.yaw), -Math.sin(g.yaw)]; assert.ok(g.bank > 0.25 && g.bank < 0.4); assert.ok(right[0] * (c[0] - g.x) + right[1] * (c[1] - g.z) > 30);
});
test('the same flight for a whole crew, none over flat land, none before the land is known, and nobody in the rain or the dark', () => {
  assert.deepEqual(flight('a', 1, 5, hill), flight('a', 1, 5, hill)); assert.notDeepEqual(flight('a', 1, 5, hill).parts, flight('a', 1, 6, hill).parts); assert.equal(flight('a', 1, 5, () => null), null); assert.equal(flight('a', 1, 5, (x) => 100 + x * 0.005).ends, 0); assert.equal(gliderAt(flight('a', 1, 5, () => 100), 10), null);
  assert.deepEqual([GLIDE_LIGHT.rain, GLIDE_LIGHT.night, GLIDE_LIGHT.dusk], [0, 0, 0]); let n = 0, m = 0; for (let k = 0; k < 6; k++) for (let s = 0; s < 40; s++) { n += !!slotAt('x', k, s * 660, 1); m += !!slotAt('x', k, s * 660, 0.5); } assert.equal(n, 240); assert.ok(m > 90 && m < 150, `${m}`);
  const a = slotAt('x', 2, 1000, 1), b = slotAt('x', 2, 1001, 1); assert.equal(a[0], b[0]); assert.ok(Math.abs(b[1] - a[1] - 1) < 1e-9);
  const at = (id) => { const s = FEATURED.find((q) => q.id === id); return flown(s.lat, s.lon); }; assert.equal(at('morzine'), 1); assert.equal(at('chatel'), 1); assert.ok(at('bentonville') < 0.3); assert.ok(at('whistler') >= 0.5);
});
test('shooting stars: a few by themselves, and the real showers on their nights, out of where they really come from', () => {
  const count = (ms, lat = 46, lon = 7, N = 20000) => { const S = showersAt(lat, lon, ms), got = []; for (let n = 0; n < N; n++) { const m = meteorIn('k', n, S); if (m) got.push(m); } return { S, got, hour: got.length / (N * METEOR.SLOT / 3600) }; };
  const plain = count(Date.UTC(2027, 2, 10, 23)); assert.equal(plain.S.length, 0); assert.ok(Math.abs(plain.hour - METEOR.ALONE * METEOR.MORE) < 5, `${plain.hour}`);
  const per = count(Date.UTC(2027, 7, 13, 1)), gem = count(Date.UTC(2026, 11, 14, 1)); assert.deepEqual(per.S.map((s) => s.name).includes('Perseids'), true); assert.ok(per.hour > plain.hour * 5 && gem.hour > plain.hour * 8, `${per.hour} ${gem.hour}`);
  // high in the north-east late in an August night
  const P = per.S.find((s) => s.name === 'Perseids'); assert.ok(P.from[1] > 0.6 && P.from[0] > 0 && P.from[2] < 0, `${P.from}`); assert.ok(Math.abs(Math.hypot(...P.from) - 1) < 1e-6);
  for (const m of per.got.slice(0, 400)) {
    assert.ok(m.a[1] > Math.sin(0.2)); assert.ok(m.at >= 0 && m.lasts <= METEOR.LASTS[1]); const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2]; assert.ok(Math.abs(Math.hypot(...m.b) - 1) < 1e-6); assert.ok(Math.abs(Math.acos(Math.min(1, dot(m.a, m.b))) - m.turn) < 1e-3);
    if (m.of === 'Perseids') { assert.ok(dot(m.b, P.from) < dot(m.a, P.from) || m.turn < 1e-3, 'away from its shower'); const nrm = [P.from[1] * m.a[2] - P.from[2] * m.a[1], P.from[2] * m.a[0] - P.from[0] * m.a[2], P.from[0] * m.a[1] - P.from[1] * m.a[0]]; assert.ok(Math.abs(dot(nrm, m.b)) < 1e-6, 'its line goes back through where they come from'); }
    const s = streakOf(m, m.lasts * 0.5); assert.ok(s.k > 0.1 && s.k <= 1); assert.ok(Math.acos(Math.min(1, dot(s.head, m.a))) >= Math.acos(Math.min(1, dot(s.tail, m.a))) - 1e-6); assert.equal(streakOf(m, -0.01), null); assert.equal(streakOf(m, 3), null);
  }
  assert.ok(showersAt(46, 7, Date.UTC(2026, 11, 31, 4)).length <= showersAt(46, 7, Date.UTC(2027, 0, 4, 4)).length); assert.ok(showersAt(46, 7, Date.UTC(2027, 0, 4, 4)).some((s) => s.name === 'Quadrantids')); assert.ok(SHOWERS.length === 9);
});
test('a rainbow stands after the rain, when the sun is lower than it is wide, and goes', () => {
  const b = (o) => bowNow({ light: 'golden', since: Infinity, sunUp: 0.2, key: 'k', secs: 30, ...o }); assert.ok(Math.abs(bowTop(0) - 42.4) < 1e-9); assert.ok(bowTop(0.2) > 30 && bowTop(0.62) > 2 && bowTop(0.8) < 0);
  assert.equal(b({ since: 60 }), 1); assert.equal(b({ since: 60, sunUp: 0.8 }), 0); assert.equal(b({ since: 60, light: 'overcast' }), 0); assert.ok(b({ since: 190 }) < 1 && b({ since: 190 }) > 0); let was = 0; for (let s = 0; s < 6; s += 0.1) { const v = b({ since: s, secs: 0 }); assert.ok(v >= was && v - was < 0.05); was = v; }
  let far = 0; for (let n = 0; n < 1000; n++) far += b({ secs: n * BOW.SLOT + 300 }) > 0; assert.ok(Math.abs(far / 1000 - BOW.SHOWER) < 0.05); assert.equal(b({ light: 'day', secs: 300 }), 0);
});
