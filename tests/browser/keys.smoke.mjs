// Your controls your way, in the real game: another key chosen in Settings rides the bike and is what the game tells you to press, here and after a
// reload; on a phone the steering pad goes under the other thumb with nothing over anything else. Run: node tests/browser/keys.smoke.mjs [folder for pictures]
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';
const { srv, origin } = await serve(), browser = await chromium.launch(), errors = [], shots = process.argv[2];
const text = (p, id) => p.evaluate((id) => document.getElementById(id).textContent, id), ready = (p) => p.waitForFunction(() => { const d = window.__dirtline; return d && d.ride && !d.ride.hold; }, null, { timeout: 60000 });
const doing = (p) => p.evaluate(() => { const d = window.__dirtline; return { fwd: d.inp.pedal, steer: d.inp.steer, trick: d.inp.trick }; }), settle = (p, f) => p.waitForFunction(f, null, { timeout: 20000 });
try {
  const { page: p, ctx } = await boot(browser, origin, 'desktop', WHISTLER, errors, { renderEvery: 8, once: true }); await ready(p);
  await p.click('#bSettings'); await p.click('#keysOwn'); const rows = await p.evaluate(() => [...document.querySelectorAll('#keyPick .kp')].map((r) => Math.round(r.getBoundingClientRect().height))); assert.ok(rows.length >= 20 && new Set(rows).size === 1, `${rows}`);
  const pick = async (id, key) => { await p.click(`#keyPick [data-id="${id}"]`); await p.keyboard.press(key); return p.evaluate(() => document.querySelector('#keyPick [role=status]').textContent); };
  assert.equal(await pick('trick', 'k'), 'Pump and tricks is K now.'); assert.equal(await pick('cam', 'v'), 'Camera is V now, and replay took C.');
  const no = await pick('hop', 'Tab'); assert.match(no, /^Tab .*Press another one\.$/); if (shots) await p.screenshot({ path: `${shots}/keys.jpg`, quality: 85, type: 'jpeg' });
  await p.keyboard.press('Escape'); assert.equal(await p.evaluate(() => document.getElementById('settings').classList.contains('hide')), false, 'Esc leaves the choice, not the panel');
  assert.match(await text(p, 'keyRows'), /KOn the ground: pump/); assert.equal(await p.getAttribute('#bCam', 'title'), 'Camera (V)'); assert.equal(await p.getAttribute('#bReplay', 'title'), 'Replay and photo (C)');
  await p.click('[data-set=steer] [data-v=quick]'); await p.click('#settings [data-close]');
  const rides = async (q) => {
    await q.keyboard.down('k'); await settle(q, () => window.__dirtline.inp.trick === true); await q.keyboard.up('k'); await settle(q, () => window.__dirtline.inp.trick === false);
    await q.keyboard.down('j'); await q.waitForTimeout(300); assert.equal((await doing(q)).trick, false, 'J has nothing to do any more'); await q.keyboard.up('j');
    await q.keyboard.down('d'); await settle(q, () => window.__dirtline.inp.steer === 1); await q.keyboard.up('d');
  };
  await rides(p); await p.keyboard.press('c'); await settle(p, () => !document.getElementById('replay').classList.contains('hide')); await p.keyboard.press('c'); await settle(p, () => document.getElementById('replay').classList.contains('hide'));
  await p.reload(); await p.waitForFunction(() => window.__dirtline && window.__dirtline.bike && !document.getElementById('hud').classList.contains('hide'), null, { timeout: 60000 }); await ready(p); assert.equal(await p.getAttribute('#bCam', 'title'), 'Camera (V)'); await rides(p);
  await p.click('#bSettings'); await p.click('#keysOwn'); await p.click('#keyPick [data-all]'); assert.equal(await p.getAttribute('#bCam', 'title'), 'Camera (C)'); assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('dirtline:settings')).keys), {}); await ctx.close();
  for (const view of ['portrait', 'landscape']) {
    const { page: q, ctx: c } = await boot(browser, origin, view, WHISTLER, errors, { renderEvery: 8 }); await ready(q); await q.evaluate(() => document.getElementById('tutSkip')?.click());
    const at = () => q.evaluate(() => Object.fromEntries(['stick', 'bHop', 'bTrick', 'bBrake', 'bTuck', 'speedo', 'mini'].map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [id, [r.left, r.top, r.right, r.bottom]]; }))), W = q.viewportSize().width, was = await at();
    await q.evaluate(() => { document.querySelector('[data-set=hand] [data-v=right]').click(); }); const now = await at();
    for (const id of ['stick', 'bHop', 'bTrick', 'bBrake', 'bTuck']) assert.ok(Math.abs(now[id][0] - (W - was[id][2])) <= 1 && now[id][1] === was[id][1], `${view} ${id}: the mirror of where it was`);
    const ids = Object.keys(now); for (const a of ids) for (const b of ids) if (a < b) { const [A, B] = [now[a], now[b]]; assert.ok(A[2] <= B[0] + 1 || B[2] <= A[0] + 1 || A[3] <= B[1] + 1 || B[3] <= A[1] + 1, `${view}: ${a} over ${b}`); }
    for (const id of ids) assert.ok(now[id][0] >= 0 && now[id][2] <= W, `${view} ${id} on the screen`);
    assert.equal(await q.evaluate(() => document.getElementById('keysRow').classList.contains('hide')), true); if (shots) await q.screenshot({ path: `${shots}/keys-${view}.jpg`, quality: 85, type: 'jpeg', scale: 'css' });
    const s = now.stick; await q.touchscreen.tap((s[0] + s[2]) / 2, (s[1] + s[3]) / 2); await c.close();
  }
  assert.deepEqual(errors, []); console.log('keys: ok');
} finally { await browser.close(); srv.close(); }
