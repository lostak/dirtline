// A group run among real riders in the real game (offline, two riders in one browser; the board is made up and answers as the server does): Alpha calls it
// on a phone, Bravo joins on a computer. Both race the same riders with the same names and times, on those riders' own lines, in their own colours; one
// whose line Bravo never gets is down in their own time all the same, so the table over the line is the same on both. SHOT=<folder> saves pictures
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve(), SHOT = process.env.SHOT, errors = [], browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const set = { rt: 'local', online: '1', renderEvery: 6, race: '0', field: '1' }, A = await boot(browser, origin, 'portrait', WHISTLER, errors, { ...set, rider: 'Alpha' }), B = await boot(browser, origin, 'desktop', WHISTLER, errors, { ...set, rider: 'Bravo' }, A.ctx), both = [A.page, B.page];
for (const p of both) await p.waitForFunction(() => window.__dirtline.together.crew && window.__dirtline.together.crew.joined, null, { timeout: 30000 });
for (const [p, n] of [[A.page, 'Alpha'], [B.page, 'Bravo']]) await p.evaluate((n) => { const d = window.__dirtline; d.settings.rider = n; d.settings.field = '1'; d.together.crew.rename(n, {}); }, n);
for (const p of both) await p.waitForFunction(() => window.__dirtline.together.crew.peers.size === 1, null, { timeout: 30000 });
// Alpha stands at the top of a trail. Its board: four strangers, and Bravo, who is riding here
await A.page.evaluate(() => { const d = window.__dirtline, r = d.ride.listed.find((t) => t.kind === 'mtb' && t.len > 800 && t.len < 3000); d.rideTrail(r); });
await A.page.waitForFunction(() => { const d = window.__dirtline; return d.ride.run && !d.ride.hold && d.together.h.currentRoute() === d.ride.run.route; }, null, { timeout: 40000 });
const made = await A.page.evaluate(async () => {
  const d = window.__dirtline, r = d.ride.run.route, { packGhost } = await import('/src/online.js'), { pointAt } = await import('/src/trails.js'), look = 'gold.green.white.alloy.trail.204115';
  const ref = d.together.h.raceField(r, 2).ref; return [0.9, 1.05, 1.15, 1.25, 1.1].map((k, i) => { const secs = Math.round(ref * k * 100) / 100, g = []; for (let t = 0; t <= secs; t += 0.1) { const p = pointAt(r.pts, (r.len - 15) * Math.min(1, t / secs)); g.push(p.x, 0, p.z, 0); } return { row: { id: i + 1, rider: i === 4 ? 'Bravo' : `Rider${i + 1}`, secs, created_at: '2027-01-01', signed_in: false }, ghost: packGhost(d.ride.frame, g, look) }; });
});
const asked = []; await A.ctx.route('**/rest/v1/rpc/**', (rt) => { const q = rt.request(), fn = q.url().split('/').pop(), b = q.postDataJSON(), who = q.frame().page() === A.page ? 'A' : 'B', say = (o) => rt.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
  if (fn === 'dirtline_board') { asked.push(who + b.p_limit); return say(made.map((m) => m.row).sort((x, y) => x.secs - y.secs).slice(0, b.p_limit)); }
  if (fn === 'dirtline_ghost') { asked.push(`${who}#${b.p_id}`); return who === 'B' && b.p_id === 3 ? rt.abort() : say(made[b.p_id - 1].ghost); } return say(null); });
await A.page.evaluate(() => { document.getElementById('bCrew').click(); document.querySelector('[data-tab=race]').click(); }); await A.page.waitForFunction(() => { const b = document.getElementById('crewGroupGo'); return window.__shown(b) && !b.disabled; }, null, { timeout: 20000 });
await A.page.evaluate(() => { document.getElementById('unlock')?.remove(); document.getElementById('crewGroupGo').scrollIntoView({ block: 'center' }); }); await A.page.tap('#crewGroupGo');
await B.page.waitForFunction(() => window.__shown(document.getElementById('groupBanner')), null, { timeout: 15000 }); await B.page.click('#gbJoin');
const field = (p, lines) => p.waitForFunction((n) => { const d = window.__dirtline, L = d.field.list.filter((r) => r.who.real); return d.ride.run && d.ride.run.race && !d.ride.hold && L.length && L.filter((r) => r.who.line).length === n ? { real: L.map((r) => [r.who.name, r.who.time]), all: d.ride.run.race.map((w) => [w.name, w.time]), look: L.filter((r) => r.who.line).every((r) => !!r.who.kit.look) } : null; }, lines, { timeout: 60000 }).then((h) => h.jsonValue());
const [fa, fb] = await Promise.all([field(A.page, 4), field(B.page, 3)]), own = made.slice(0, 4).map((m) => [m.row.rider, m.row.secs]).sort((a, b) => a[1] - b[1]);
assert.deepEqual(fa.all, fb.all, 'the same riders and times on both'); assert.deepEqual([...fa.real].sort((a, b) => a[1] - b[1]), own); assert.deepEqual(fb.real.length, 4); assert.ok(fa.look && fb.look); assert.ok(!fa.all.some(([n]) => n === 'Bravo'), 'Bravo is not in it twice'); assert.ok(asked.includes('A50') && !asked.some((x) => x === 'B50'), 'only who calls it asks the board');
if (SHOT) for (const [i, p] of both.entries()) { await p.bringToFront(); await p.waitForTimeout(1500); await p.screenshot({ path: `${SHOT}/group-${i}.png` }); }
// the gate, and over the line: one table
await Promise.all(both.map((p) => p.evaluate(() => { const t = window.__dirtline.together.crew.group.at + 100; Date.now = () => t; }))); for (const p of both) { await p.bringToFront(); await p.waitForFunction(() => window.__dirtline.ride.run.state !== 'ready', null, { timeout: 60000 }); }
const end = (p, t) => p.evaluate(async (t) => { await window.__through(); const r = window.__dirtline.ride.run; r.t = t; r.at = r.route.len; }, t), T = own.map((o) => o[1]), a = (T[0] + T[1]) / 2, b = (T[1] + T[2]) / 2; await end(B.page, b); await A.page.bringToFront(); await end(A.page, a);
const table = (p) => p.waitForFunction(() => { const L = [...document.querySelectorAll('#resGroup li')]; return L.length >= 6 && window.__shown(document.getElementById('result')) ? L.map((l) => [l.querySelector('.who').firstChild.textContent, l.innerText.includes('their own run')]) : null; }, null, { timeout: 30000 }).then((h) => h.jsonValue());
const [ta, tb] = await Promise.all(both.map(table)); assert.deepEqual(ta.map(([n]) => (n === 'You' ? 'Alpha' : n)), tb.map(([n]) => (n === 'You' ? 'Bravo' : n))); assert.equal(ta.filter((r) => r[1]).length, 4); assert.ok(ta.findIndex(([n]) => n === 'You') > ta.findIndex(([n]) => n === own[0][0]));
if (SHOT) { await A.page.screenshot({ path: `${SHOT}/group-card.png` }); } assert.deepEqual(errors.filter((e) => !/Failed to load resource|ERR_FAILED/.test(e)), []); await browser.close(); srv.close(); console.log(`group run among real riders ok: ${own.map((o) => o.join(' ')).join(', ')}`);
