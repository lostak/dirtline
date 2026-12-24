// Round 2 (Dec 18 2026): what the leaderboard client sends and caches (fetch stubbed, nothing leaves the
// machine), and how the trail map colours and picks trails.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Board, SUPABASE_URL } from '../src/online.js';
import { trailColor, pickAt } from '../src/trailmap.js';
import { DIFF } from '../src/trails.js';
import { makeFrame } from '../src/geo.js';

function stubFetch(answer) {
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, opt) => {
    calls.push({ url, body: JSON.parse(opt.body), method: opt.method });
    const a = typeof answer === 'function' ? answer(url, calls.length) : answer;
    return { ok: a.ok !== false, status: a.status || 200, json: async () => a.json };
  };
  return { calls, restore: () => { globalThis.fetch = real; } };
}

test('submit: time to hundredths, whole metres, names and keys trimmed, ghost packed with its origin', async () => {
  const f = stubFetch({ json: [{ rank: 3, best: 81.23, improved: true }] });
  try {
    const b = new Board({ name: () => 'DustyElk42' });
    const ghost = []; for (let i = 0; i < 40; i++) ghost.push(i, 1000 - i, -2 * i, 0);
    const res = await b.submit({ place: 'cell:50.1:-122.9', route: 'r'.repeat(150), routeName: 'N'.repeat(100), time: 81.2349, len: 1234.6, frame: makeFrame(50.1, -122.9), ghost });
    assert.deepEqual(res, { rank: 3, best: 81.23, improved: true });
    assert.equal(f.calls.length, 1);
    const { url, body, method } = f.calls[0];
    assert.equal(url, `${SUPABASE_URL}/rest/v1/rpc/dirtline_submit`);
    assert.equal(method, 'POST');
    assert.equal(body.p_time, 81.23);
    assert.equal(body.p_len, 1235);
    assert.equal(body.p_route.length, 120);
    assert.equal(body.p_route_name.length, 80);
    assert.equal(body.p_rider, 'DustyElk42');
    assert.equal(body.p_place, 'cell:50.1:-122.9');
    assert.match(body.p_ghost, /^50\.100000,-122\.900000\|[A-Za-z0-9_-]+$/);
    assert.match(body.p_device, /^[0-9a-f-]{36}$/);
    // no ghost, no name: null ghost, "Trail"
    await b.submit({ place: 'p', route: 'r', time: 10.005, len: 0, frame: makeFrame(0, 0), ghost: [] });
    assert.deepEqual([f.calls[1].body.p_ghost, f.calls[1].body.p_route_name, f.calls[1].body.p_time], [null, 'Trail', 10.01]);
  } finally { f.restore(); }
});

test('submit: an oversized ghost is dropped rather than rejected', async () => {
  const f = stubFetch({ json: { rank: 1 } });
  try {
    const ghost = []; for (let i = 0; i < 4 * 6000; i++) ghost.push(Math.sin(i) * 3000, Math.cos(i) * 900, (i % 977) * 31, 0);
    const res = await new Board().submit({ place: 'p', route: 'r', time: 600, len: 9000, frame: makeFrame(0, 0), ghost });
    assert.deepEqual(res, { rank: 1 }, 'a single object answer is returned as is');
    assert.equal(f.calls[0].body.p_ghost, null);
  } finally { f.restore(); }
});

test('top: cached for 60 s per place + route, cleared by a submit, errors carry the server message', async () => {
  let now = Date.UTC(2026, 11, 18, 12);
  const realNow = Date.now;
  Date.now = () => now;
  const rows = [{ id: 1, rider: 'A', secs: 80.1 }, { id: 2, rider: 'B', secs: 90.5 }];
  const f = stubFetch((url) => (url.endsWith('dirtline_board') ? { json: rows } : { json: [{ rank: 1 }] }));
  try {
    const b = new Board();
    assert.deepEqual(await b.top('p', 'r'), rows);
    assert.deepEqual(f.calls[0].body, { p_place: 'p', p_route: 'r', p_limit: 10 });
    now += 59999; await b.top('p', 'r');
    assert.equal(f.calls.length, 1, 'served from cache inside 60 s');
    await b.top('p', 'other');
    assert.equal(f.calls.length, 2, 'another route is its own board');
    now += 1; await b.top('p', 'r');
    assert.equal(f.calls.length, 3, 'refetched at 60 s');
    await b.submit({ place: 'p', route: 'r', time: 70, len: 1000, frame: makeFrame(0, 0), ghost: [] });
    await b.top('p', 'r');
    assert.equal(f.calls.length, 5, 'a new time clears that board from the cache');
  } finally { f.restore(); Date.now = realNow; }
  const bad = stubFetch({ ok: false, status: 400, json: { message: 'time out of range' } });
  try { await assert.rejects(new Board().top('x', 'y'), /time out of range/); } finally { bad.restore(); }
  const bare = stubFetch({ ok: false, status: 503, json: null });
  try { await assert.rejects(new Board().top('x', 'z'), /HTTP 503/); } finally { bare.restore(); }
});

test('a switched-off board makes no calls', async () => {
  const f = stubFetch({ json: [] });
  try {
    const b = new Board({ enabled: () => false });
    assert.equal(await b.submit({ place: 'p', route: 'r', time: 1, len: 1, frame: makeFrame(0, 0), ghost: [] }), null);
    assert.deepEqual(await b.top('p', 'r'), []);
    assert.equal(f.calls.length, 0);
  } finally { f.restore(); }
});

test('trail map colours: rating colours for easy/intermediate, light dashes for black, orange for pro, tan unrated', () => {
  const c = (kind, diff) => trailColor({ kind, diff });
  assert.deepEqual([0, 1].map((d) => c('mtb', d)), [DIFF[0].color, DIFF[1].color]);
  assert.deepEqual([c('mtb', 2), c('mtb', 3), c('mtb', 4), c('mtb', -1)], ['#f2efe8', '#f2efe8', '#ff7a2f', '#d9b38c']);
  assert.deepEqual([c('run', 1), c('track', 0), c('path', 0)], ['rgba(255,255,255,.28)', 'rgba(200,200,200,.45)', 'rgba(214,190,160,.6)']);
});

test('trail map tap: nearest within range, bike trails win close calls, only rideable lifts', () => {
  const line = (x) => [{ x, z: 0 }, { x, z: -100 }];
  const mtb = { kind: 'mtb', pts: line(10) }, path = { kind: 'path', pts: line(-8) };
  const chair = { rideable: true, pts: line(30) }, tbar = { rideable: false, pts: line(2) };
  // 10 m to the bike trail (scored 100 × 0.6 = 60) beats 8 m to the path (64)
  assert.equal(pickAt([mtb, path], [], 0, -50, 20).item, mtb);
  // 7 m to the path (49) beats 10 m to the bike trail (60)
  assert.equal(pickAt([mtb, path], [], -1, -50, 20).item, path);
  assert.equal(pickAt([mtb, path], [chair, tbar], 2, -50, 20).item, mtb, 'a T-bar you cannot ride is never picked');
  assert.deepEqual(pickAt([mtb], [chair], 29, -50, 20), { item: chair, kind: 'lift', x: 30, z: -50 });
  assert.equal(pickAt([mtb, path], [], 100, -50, 20), null, 'nothing within range');
  assert.equal(pickAt([{ kind: 'lift', pts: line(0) }], [], 1, -50, 5).kind, 'lift');
});
