// The race season (src/season.js): its tracks are on the map, the rivals are the same riders all season and no faster than the track can be ridden,
// who rides the final and when, the time to beat, the hot seat, points and the table, what is kept, and what is written about it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as Z from '../src/season.js';
import { FEATURED } from '../src/spots.js';
import { FIELD, canRace } from '../src/field.js';
import { Progress } from '../src/progress.js';
import { parseArea } from '../src/trails.js';
import { makeFrame, unpackPark } from '../src/geo.js';
import { mergeRoutes, listRoutes, fmtTime } from '../src/runs.js';

const S = Z.SEASON, e = { r: 200, g: 0.15 }, place = (id) => (FEATURED.find((s) => s.id === id) || {}).name;
const read = (id) => { const j = unpackPark(JSON.parse(readFileSync(new URL(`../data/trails/${id}.json`, import.meta.url), 'utf8'))); return listRoutes(mergeRoutes(parseArea(j.elements, makeFrame(j.lat, j.lon)).trails), null, null, j.drops); };
// a season in which you ride k times the reference time every run
const season = (c, n, k) => { const st = Z.newSeason(c, n, 2); let i = 0; while (!Z.seasonDone(st)) { const u = Z.nextUp(st), t = typeof k === 'function' ? k(u, i++) : 200 * k * (u.cond.id === 'rain' ? S.WET : 1); assert.ok(Z.rode(st, t, e)); } return st; }, me = (rows) => rows.find((x) => x.you);

test('the tracks: every round is at a mountain of the game, on a proper descent that is on its map, and no mountain comes twice in a season', () => {
  for (const c of S.CLASSES) { assert.equal(new Set(c.rounds.map((r) => r[0])).size, c.rounds.length); for (const [id, trail] of c.rounds) { assert.ok(place(id), id); const r = Z.roundTrack(trail, read(id)); assert.ok(r && canRace(r) && r.name === trail, `${id} ${trail}`); const fall = r.fall ?? r.drop; assert.ok(r.len > 900 && r.len < 3000 && fall > 90 && fall / r.len > 0.07, `${id} ${trail}: ${Math.round(r.len)} m, ${Math.round(fall)} down`); } }
  assert.ok(S.CLASSES[0].pace[0] > S.CLASSES[1].pace[0] && S.CLASSES[1].pace[0] > S.CLASSES[2].pace[0]); assert.equal(new Set(S.RIDERS).size, 24);
  const two = [{ kind: 'mtb', name: 'DH', len: 700, id: 'a' }, { kind: 'mtb', name: 'DH', len: 900, id: 'b' }, { kind: 'run', name: 'DH', len: 2000, id: 'c' }]; assert.equal(Z.roundTrack('DH', two).id, 'b'); assert.equal(Z.roundTrack('X', two), null);
});

test('the rivals: the same times however often you ask, none faster than the track, spread over the class, and whoever is good is good all season', () => {
  for (const [c, K] of S.CLASSES.entries()) for (let n = 1; n < 6; n++) {
    const first = Array.from({ length: K.rounds.length }, (_, i) => Z.rivalTimes(c, n, i, 'f', e)); assert.deepEqual(Z.rivalTimes(c, n, 0, 'f', e), first[0]);
    for (const [i, L] of first.entries()) { const wet = Z.wetRound(c, n, i) ? S.WET : 1, T = L.map((x) => x.time).sort((a, b) => a - b); assert.ok(T[0] >= 200 * FIELD.FLOOR - 0.01); assert.ok(Math.abs(T[0] / 200 / wet - K.pace[0]) < 0.05, `${K.id} ${i}: best ${T[0]}`); assert.ok(T[11] / 200 > K.pace[0] + 0.05 && T[23] / 200 / wet > K.pace[1] - 0.06); }
    const sum = S.RIDERS.map((_, k) => first.reduce((a, L) => a + L.map((x) => x).sort((p, q) => p.time - q.time).findIndex((x) => x.id === `s${k}`), 0) / first.length).sort((a, b) => a - b); assert.ok(sum[0] < 3.5 && sum[23] > 19, `mean places ${sum[0]} to ${sum[23]}`);
  }
  const a = Z.standings(season(0, 1, 1.4)).slice(0, 5).map((x) => x.id), b = Z.standings(season(0, 2, 1.4)).slice(0, 5).map((x) => x.id); assert.notDeepEqual(a, b, 'another season, other favourites');
  const fell = [0, 1, 2].flatMap((c) => Array.from({ length: 40 }, (_, n) => Z.rivalTimes(c, n + 1, 0, 'f', e)).flat()); const q = fell.filter((x) => x.fell).length / fell.length; assert.ok(q > 0.03 && q < 0.07, `${q} go down`);
  const wet = Array.from({ length: 200 }, (_, n) => [0, 1, 2, 3, 4].filter((i) => Z.wetRound(0, n + 1, i)).length).reduce((x, y) => x + y) / 1000; assert.ok(wet > 0.14 && wet < 0.26, `${wet} of the rounds are wet`);
});

test('qualifying: the best sixteen go on, you among them or not, and the time you are told is just enough', () => {
  for (const i of [0, 3]) for (const c of [0, 1, 2]) {
    const st = Z.newSeason(c, 2, 2), cut = Z.toBeat(c, 2, 0, 'q', e); assert.equal(Z.rode(st, cut.time, e).out, false, 'as fast as they told you'); const u = Z.nextUp(st); assert.equal(u.run, 'f'); assert.equal(me(Z.qualiRows(c, 2, 0, st.h[0])).place, S.CUT); assert.equal(Z.startList(c, 2, 0, st.h[0])[0].you, true, 'the last one in goes first'); assert.equal(Z.toBeat(c, 2, 0, 'f', st.h[0]), null, 'and nobody is down yet');
    const no = Z.newSeason(c, 2, 2), g = Z.rode(no, cut.time + 0.01, e); assert.ok(g.out && g.over && g.me.place === 17); assert.equal(Z.nextUp(no).i, 1); assert.equal(Z.roundPoints(no, 0).get('you'), undefined); assert.equal(Z.finalRows(c, 2, 0, no.h[0]).length, S.CUT);
  }
  const dnf = Z.newSeason(), g = Z.rode(dnf, -1, e); assert.ok(g.out && g.me.place === 25); assert.equal(Z.rode(Z.newSeason(), 100, { r: 0 }), null);
});

test('the final: the slowest of qualifying first, the time to beat is the best of those before you, and the hot seat ends in the table', () => {
  for (const c of [0, 1, 2]) for (const k of [1.1, 1.2, 1.3]) for (let n = 1; n < 5; n++) {
    const st = Z.newSeason(c, n, 2), q = Z.rode(st, 200 * k, e); if (q.out) continue; const E = st.h[0], L = Z.startList(c, n, 0, E), Q = L.map((x) => x.time); assert.equal(L.length, 16); assert.deepEqual(Q, [...Q].sort((a, b) => b - a));
    const at = L.findIndex((x) => x.you), lead = Z.toBeat(c, n, 0, 'f', E), before = new Set(L.slice(0, at).map((x) => x.id)), all = Z.rivalTimes(c, n, 0, 'f', E).filter((x) => before.has(x.id)); assert.equal(lead ? lead.time : 0, all.length ? Math.min(...all.map((x) => x.time)) : 0);
    const f = Z.rode(st, 200 * k - 3, e), seat = Z.hotSeat(c, n, 0, st.h[0]); assert.equal(f.rows.length, 16); assert.equal(seat.length, 15 - at); assert.ok(f.over);
    let best = Math.min(200 * k - 3, lead ? lead.time : 1e9); for (const s of seat) { assert.ok(Math.abs(s.gap - (s.time - best)) < 0.011); assert.equal(s.place === 1, s.time < best); best = Math.min(best, s.time); if (Math.abs(s.gap) > 6 && !s.fell) assert.equal(Math.sign(s.split[1]), Math.sign(s.gap), 'the splits tell which way it goes'); }
    if (seat.length) { const last = seat[seat.length - 1].rows; assert.deepEqual(last.map((x) => [x.id, x.time, x.place]), f.rows.map((x) => [x.id, x.time, x.place])); assert.equal(seat[seat.length - 1].you, f.me.place); } assert.ok(Z.seatPace(seat.length) * seat.length <= S.SEAT.ALL + 1e-9 && Z.seatPace(seat.length) >= S.SEAT.MIN);
  }
});

test('three starts for a run, and the first you finish counts', () => {
  const st = Z.newSeason(); assert.deepEqual([1, 2, 3].map(() => Z.leaveHut(st, e)), [true, true, true]); assert.equal(Z.nextUp(st).tries, 0); assert.equal(Z.leaveHut(st, e), false); assert.equal(st.h[0].q, -1); assert.equal(Z.nextUp(st).i, 1); assert.equal(st.t, 0);
  Z.leaveHut(st, e); Z.leaveHut(st, e); Z.rode(st, 250, e); assert.equal(Z.nextUp(st).tries, 3, 'three again for the final'); Z.rode(st, -1, e); assert.equal(Z.finalRows(0, 1, 1, st.h[1]).at(-1).you, true); assert.equal(Z.standings(st).find((x) => x.you).best, 99);
});

test('points add up, the season ends, the best three move up, and a class is as hard as it says', () => {
  const st = season(0, 1, 1.1), T = Z.standings(st); assert.equal(T[0].you, true); assert.equal(T[0].points, S.CLASSES[0].rounds.length * (S.FINAL[0] + S.QUALI[0])); assert.equal(T.length, 25);
  const given = st.h.length * [...S.FINAL, ...S.QUALI].reduce((a, b) => a + b), got = T.reduce((a, x) => a + x.points, 0); assert.equal(got, given); T.forEach((x, i) => { assert.equal(x.place, i + 1); if (i) assert.ok(x.points <= T[i - 1].points); });
  const o = Z.endSeason({ ...st, up: 0 }); assert.deepEqual([o.place, o.up, o.title, o.st.c, o.st.n, o.st.up], [1, true, true, 1, 1, 1]); assert.equal(Z.titles(o.st), 1); assert.equal(Z.endSeason(o.st), null);
  const low = Z.endSeason({ ...season(0, 1, 1.7), up: 0 }); assert.ok(!low.up && low.st.c === 0 && low.st.n === 2); const top = Z.endSeason(season(2, 1, 1.03)); assert.ok(!top.up && top.st.c === 2 && top.st.n === 2 && top.place === 1); assert.equal(Z.seasonIn(0, 2, [[0, 1, 2], [0, 2, 1]]).n, 3); assert.equal(Z.seasonIn(2, 1, []).c, 1, 'not open to you yet');
  // gold (1.1) wins the first two classes and is near the podium of the third; silver (1.3) is on the first one's podium; bronze pace is mid-field at best
  const at = (c, k) => [1, 2, 3, 4, 5].map((n) => me(Z.standings(season(c, n, k))).place); assert.ok(at(0, 1.1).every((p) => p === 1) && at(1, 1.1).every((p) => p <= 2)); assert.ok(at(2, 1.1).every((p) => p >= 2 && p <= 7), `${at(2, 1.1)}`); assert.ok(at(0, 1.3).every((p) => p <= 4)); assert.ok(at(0, 1.65).every((p) => p > 8)); assert.ok(at(2, 1.3).every((p) => p > 12));
});

test('kept and merged: only your own times, nothing broken gets in, and the device that is further on wins', () => {
  const store = new Map(), io = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }, P = new Progress(io); assert.equal(P.season, null); P.season = Z.newSeason(); Z.rode(P.season, 250, e); Z.rode(P.season, 245, e); Z.leaveHut(P.season, e); P.save(true); const back = new Progress(io).season; assert.deepEqual(back, P.season); assert.ok(JSON.stringify(P.toJSON().season).length < 200);
  for (const bad of [null, 5, {}, { c: -1, n: 1 }, { c: 0, n: 0 }, 'x']) assert.equal(Z.cleanSeason(bad), null); const c = Z.cleanSeason({ c: 9, n: 1e9, h: [{ r: 200, q: 250, f: 1e9 }, { r: 200, q: 250, f: 3 }], t: 99, up: 77, w: [[0, 1, 1], [7, 1, 1], 'x', [0, 1, 99]] }); assert.deepEqual([c.c, c.n, c.h.length, c.t, c.up, c.w], [2, 9999, 1, 3, 2, [[0, 1, 1]]]);
  const a = Z.newSeason(), b = Z.newSeason(); Z.rode(b, 250, e); assert.equal(Z.mergeSeasons(a, b).h.length, 1); assert.equal(Z.mergeSeasons(b, a).h.length, 1); assert.equal(Z.mergeSeasons(null, b).h.length, 1); assert.equal(Z.mergeSeasons({ ...a, w: [[0, 1, 2]], n: 2 }, b).n, 2); assert.equal(Z.mergeSeasons(null, null), null);
  P.merge({ season: { ...Z.newSeason(1, 1, 1, [[0, 1, 1]]) } }); assert.equal(P.season.c, 1);
});

test('what it unlocks: into the final, a round won, a season won', () => {
  const store = new Map(), P = new Progress({ getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }); P.season = Z.newSeason(); const won = []; while (!Z.seasonDone(P.season)) { const got = Z.rode(P.season, 205, e); won.push(...P.seasonRun(got, got.done && Z.standings(P.season)[0].you).map((x) => x.id)); }
  assert.deepEqual(won.filter((x) => /^sea/.test(x)), ['sea1', 'sea2', 'sea3']); assert.deepEqual([P.stats.seaFinals, P.stats.seaWins, P.stats.seaTitles], [5, 5, 1]);
});

test('what is written: what comes next, the table with you in it, the rounds, and a key for the light', () => {
  const st = Z.newSeason(), say = () => Z.seasonSay(st, place); assert.deepEqual([say().go, say().head, say().name], ['Ride qualifying', 'Regional season · round 1 of 5', 'Bikepark Winterberg']); Z.leaveHut(st, e); assert.equal(say().go, 'Ride qualifying (2 starts left)'); Z.rode(st, 250, e); assert.equal(say().go, 'Ride the final'); const html = Z.seasonHtml(st, place, true); assert.ok(html.includes('final next') && !html.includes('undefined') && !html.includes('NaN')); Z.rode(st, 249, e);
  assert.equal(Z.seasonKey(st), '0:1:1'); assert.deepEqual(Z.keyCondition('0:1:1'), Z.nextUp(st).cond); const rows = Z.roundsHtml(st, place); assert.match(rows, /<b>\d+(st|nd|rd|th)<\/b><u>\+\d+<\/u>/); const T = Z.pointsTable(Z.standings(st)); assert.equal((T.match(/class="me/g) || []).length, 1); const q = Z.runTable(Z.qualiRows(0, 1, 0, st.h[0]), fmtTime, 5, 16); assert.ok(q.includes('Noor Castell') || q.includes('<span class="n">1</span>'));
  const done = season(0, 1, 1.1); done.up = 0; assert.deepEqual([Z.seasonSay(done, place).go, Z.seasonSay(done, place).name], ['On to the National season', 'You won it']); assert.ok(Z.seasonHtml(done, place).includes('data-season="next"')); const x = Z.runTable([{ id: 'a', name: '<b>', time: -1, place: 1 }], fmtTime); assert.ok(x.includes('&lt;b&gt;') && x.includes('did not finish'));
});
