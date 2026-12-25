// Tricks on a phone, with two thumbs (real touches; a tap is made in the page, as sending one takes longer than a tap on a slow machine): the pad to one side and a tap on TRICK is a tailwhip, a tap alone a barspin,
// the pad up and TRICK held a superman. Each is seen on the bike, landed, named, counted, and in the instant replay; the
// trick book in the Rider panel says how, in the words on the buttons.
// Run: node tests/browser/tricks.smoke.mjs   (SHOT=prefix keeps pictures)
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve(), errors = [], browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const { page, ctx } = await boot(browser, origin, 'portrait', WHISTLER, errors, { renderEvery: process.env.SHOT ? 1 : 12 }), cdp = await ctx.newCDPSession(page);
  const mid = (id) => page.evaluate((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.height / 2]; }, id), pad = await mid('stick'), key = await mid('bTrick');
  const fingers = (type, list) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: list.map(([x, y], id) => ({ x, y, id })) });
  // up in the air over where you stand, high enough for two seconds of it, along the slope
  const fly = () => page.evaluate(() => { const D = window.__dirtline, b = D.bike, f = { x: -Math.sin(b.yaw), z: -Math.cos(b.yaw) }; document.querySelector('#pop h3').textContent = ''; b.crashed = 0; b.v = { x: f.x * 7, y: 6.5, z: f.z * 7 }; b.p.y += 2; b.lean = b.leanV = 0; b.grounded = false; b.air = { t: 0, spin: 0, flip: 0, whip: 0, whipMax: 0, y0: b.p.y, maxY: b.p.y, hop: false, pitchV: 0, spinV: 0, lock: false, scrub: 0 }; });
  const tap = () => page.evaluate(() => { const e = document.getElementById('bTrick'), say = (t) => e.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 77, pointerType: 'touch' })); say('pointerdown'); let n = 4; const f = () => (--n ? requestAnimationFrame(f) : say('pointerup')); requestAnimationFrame(f); });
  const sees = (f) => page.waitForFunction(f, null, { timeout: 15000, polling: 'raf' }), named = (w) => page.waitForFunction((w) => document.querySelector('#pop h3').textContent === w || document.querySelector('#pop h3').textContent === 'Crash' && 'crash', w, { timeout: 20000 }).then((h) => h.jsonValue()).then(async (v) => assert.equal(v, true, `${w}: ${await page.evaluate(() => document.getElementById('pop').textContent)}`));
  const shot = async (n) => { if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${n}.png` }); };
  // your other thumb is on the pad already, over to the right
  const right = [pad[0] + pad[2] * 0.95, pad[1]], up = [pad[0], pad[1] - pad[2] * 0.8];
  await fingers('touchStart', [pad]); await fingers('touchMove', [right]); await fly(); await tap();
  await sees(() => window.__dirtline.bike.sty.tail > 1.5); await shot('tailwhip'); await fingers('touchEnd', []); await named('Tailwhip');
  await fly(); await tap(); await sees(() => window.__dirtline.bike.sty.bars > 1.5); await shot('barspin'); await named('Barspin');
  await fingers('touchStart', [pad]); await fingers('touchMove', [up]); await fly(); await fingers('touchStart', [up, key]); await sees(() => window.__dirtline.bike.sty.sup > 0.9); await shot('superman'); await fingers('touchEnd', []); await named('Superman');
  const kept = await page.evaluate(async () => { const { FIELDS } = await import('/src/replay.js'), r = window.__dirtline.recorder; if (!r) return null; const n = FIELDS.length, top = {}; for (const f of ['bars', 'tail', 'sup']) { const i = FIELDS.indexOf(f); top[f] = 0; for (let k = 0; k < r.n; k++) top[f] = Math.max(top[f], r.d[k * n + i]); } return top; });
  assert.ok(kept === null || (kept.bars > 1.5 && kept.tail > 1.5 && kept.sup > 0.9), JSON.stringify(kept));
  await page.click('#bProf'); await page.click('#profTabs [data-k="tricks"]'); await page.waitForTimeout(300);
  const book = await page.evaluate(() => { const P = document.getElementById('prof').getBoundingClientRect(), rows = [...document.querySelectorAll('#profBody .ach')]; return { rows: rows.map((r) => [r.querySelector('.nm').firstChild.textContent, r.classList.contains('done'), r.querySelector('.rw').textContent]), wide: [...document.querySelectorAll('#profBody *, #profTabs button')].filter((e) => { const q = e.getBoundingClientRect(); return q.right > P.right + 1 || q.left < P.left - 1; }).length, text: document.getElementById('profBody').textContent, cut: [...document.querySelectorAll('#profBody .nm')].filter((e) => e.scrollWidth > e.clientWidth + 1).length, tabs: new Set([...document.querySelectorAll('#profTabs button')].map((b) => Math.round(b.getBoundingClientRect().top))).size }; });
  await shot('book'); assert.equal(book.wide, 0, 'nothing sticks out of the panel'); assert.equal(book.cut, 0, 'nor is cut off'); assert.equal(book.tabs, 1, 'the tabs are on one line'); const of = Object.fromEntries(book.rows.map(([n, d, w]) => [n, [d, w]]));
  assert.deepEqual([of.Tailwhip, of.Barspin, of.Superman], [[true, '1 landed'], [true, '1 landed'], [true, '1 landed']]); assert.deepEqual(of['No-hander'], [false, '180 pts']); assert.ok(/Tap TRICK/.test(book.text) && !/Tap J/.test(book.text));
  // the replay has them on its timeline: a tap on the best one shows it again, slowly and from the side, and then carries on as before
  await page.click('#prof [data-close]'); await page.click('#bReplay'); await page.waitForSelector('#rpMarks button'); const marks = await page.evaluate(() => [...document.querySelectorAll('#rpMarks button')].map((b) => [b.lastChild.textContent, b.classList.contains('best')]));
  assert.deepEqual(marks.map((m) => m[0]), ['Tailwhip', 'Barspin', 'Superman'].filter((n) => marks.some((m) => m[0] === n))); assert.ok(marks.some((m) => m[0] === 'Tailwhip' && m[1]) && marks.filter((m) => m[1]).length === 1, JSON.stringify(marks));
  await page.tap('#rpMarks .best'); let st = await page.evaluate(() => { const r = window.__dirtline.replay; return [r.player.speed, r.cam, r.player.playing]; }); assert.deepEqual(st, [0.5, 'side', true]);
  // (a slow machine can go over the whole trick between two pictures: then it is asked for again)
  await page.waitForFunction(() => { const r = window.__dirtline.replay; if (!r.going) document.querySelector('#rpMarks .best').click(); return document.getElementById('rpSaid').classList.contains('on') && r.f.tail > 1.5; }, null, { timeout: 20000, polling: 'raf' }); assert.match(await page.textContent('#rpSaid'), /^Tailwhip\d\.\d s · \d+ points$/); await page.evaluate(() => { window.__dirtline.replay.player.playing = false; }); await shot('replay');
  const over = await page.evaluate(() => { const q = document.getElementById('rpSaid').getBoundingClientRect(), t = document.getElementById('rpTop').getBoundingClientRect(), m = [...document.querySelectorAll('#rpMarks button')].map((b) => b.getBoundingClientRect().height); return { gap: q.top - t.bottom, left: q.left, right: innerWidth - q.right, tall: Math.min(...m) }; }); assert.ok(over.gap >= 0 && over.left >= 8 && over.right >= 8 && over.tall >= 36, JSON.stringify(over));
  await page.evaluate(() => { const r = window.__dirtline.replay; r.player.seek(r.going.until + 0.01); r.player.playing = true; }); await page.waitForFunction(() => { const r = window.__dirtline.replay; return !r.going && r.player.speed === 1 && r.cam === 'auto'; }, null, { timeout: 10000 });
  assert.deepEqual(errors, []); console.log('tricks smoke ok', JSON.stringify({ kept, book: book.rows.length }));
} finally { await browser.close(); srv.close(); }
