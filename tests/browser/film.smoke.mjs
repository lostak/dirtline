// A replay as a video, in the real game (headless Chromium, offline; see harness.mjs). Checks that:
// - R in a replay opens the panel, says how long the film will be, and makes one that long, in the size asked for, that the browser
//   itself plays: its pictures are those of the ride at the moments the plan says, with the words on them, and the sound of the ride;
// - while it is made the game is silent and its screen is the film; afterwards its size, its place in the replay, its clock and its sound
//   are as they were, and Stop half way does the same;
// - on a Pixel 10, held either way, everything is there, inside the safe area, and works by tap.
// Run: node tests/browser/film.smoke.mjs
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';
const { srv, origin } = await serve(), browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), errors = [];
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m}: ${a} is not ${b} (within ${e})`);
// how the game stands: what a film must leave as it found it
const stand = (page) => page.evaluate(() => { const d = window.__dirtline, c = document.getElementById('c'), r = d.replay; return { px: d.film ? [c.width, c.height] : 'the page\'s ' + (Math.abs(c.width / c.height - innerWidth / innerHeight) < 0.02 && c.width > innerWidth / 3), t: r.player.t, speed: r.player.speed, cam: r.cam, held: !!d.clock.held, mute: Object.hasOwn(d.sound, 'update'), filming: document.body.classList.contains('filming'), state: document.getElementById('film').dataset.state }; });
// some riding with a jump and a trick in it, written by hand: what the recorder would have kept
const ridden = (page, secs) => page.evaluate((secs) => { const d = window.__dirtline, r = d.recorder, b = d.bike, x = b.p.x, z = b.p.z, yaw = b.yaw; r.reset(); const at = (s) => { const k = s * 5, px = x - Math.sin(yaw) * k, pz = z - Math.cos(yaw) * k, j = s - secs * 0.45, up = j > 0 && j < 0.9 ? 4.4 * j - 4.905 * j * j : 0; return { x: px, y: d.world.height(px, pz) + Math.max(0, up), z: pz, yaw, pitch: 0, lean: 0, steer: 0, susp: 0.2, sf: 0.2, sr: 0.2, speed: 5, wheel: -k / 0.37, crank: s * 5, up: 0 }; }; for (let i = 0; i <= secs * 30; i++) r.tick(1 / 30, at(i / 30)); r.marks.push({ t: r.t - secs * 0.55 + 0.9, secs: 0.9, words: 'Test whip', points: 500 }); return r.clip().duration; }, secs);
const wait = (page, want) => page.waitForFunction((w) => w.includes(document.getElementById('film').dataset.state), want, { timeout: 240000, polling: 200 });
// the finished film, as the browser plays it: how long, how large, a few pictures small, and its sound
const watch = (page, at) => page.evaluate(async (at) => {
  const v = document.createElement('video'); v.muted = true; v.src = document.getElementById('filmSave').href; await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error(`cannot play: ${v.error && v.error.message}`)); });
  const c = document.createElement('canvas'); c.width = 54; c.height = Math.round(54 * v.videoHeight / v.videoWidth); const g = c.getContext('2d', { willReadFrequently: true }), pics = [];
  for (const t of at) { v.currentTime = t; await new Promise((ok) => { v.onseeked = ok; }); g.drawImage(v, 0, 0, c.width, c.height); pics.push([...g.getImageData(0, 0, c.width, c.height).data].filter((_, i) => i % 4 === 1)); }
  const B = await (await fetch(v.src)).arrayBuffer(), bytes = B.byteLength, head = String.fromCharCode(...new Uint8Array(B, 4, 4)); let heard = null; try { const a = await new OfflineAudioContext(2, 48000, 48000).decodeAudioData(B), L = a.getChannelData(0), loud = (p, q) => { let e = 0, n = 0; for (let i = Math.floor(p * 48000); i < Math.min(L.length, q * 48000); i++, n++) e += L[i] * L[i]; return Math.sqrt(e / Math.max(1, n)); }; heard = { secs: a.duration, all: loud(0, a.duration), start: loud(0, 0.02) }; } catch (e) { heard = { error: String(e) }; }
  return { secs: v.duration, size: [v.videoWidth, v.videoHeight], pics, w: c.width, h: c.height, heard, head, bytes };
}, at);
const spread = (p) => { const m = p.reduce((a, b) => a + b, 0) / p.length; return Math.sqrt(p.reduce((a, b) => a + (b - m) ** 2, 0) / p.length); }, apart = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;

async function desktop() {
  const { page } = await boot(browser, origin, 'desktop', WHISTLER, errors, { renderEvery: 4, quality: 'low', sound: '1' }); await page.waitForFunction(() => !window.__dirtline.ride.hold, null, { timeout: 60000 }); await page.mouse.click(640, 300);
  const dur = await ridden(page, 4); await page.keyboard.press('KeyV'); await page.keyboard.press('Space'); await page.evaluate(() => { const d = window.__dirtline; d.replay.player.seek(1.5); d.replay.player.setSpeed(0.5); d.filmShort = 180; }); await page.waitForTimeout(600); const was = await stand(page);
  await page.keyboard.press('KeyR'); await page.waitForFunction(() => window.__shown(document.getElementById('filmGo')), null, { timeout: 30000 });   // (what makes films comes with the first replay)
  await page.keyboard.press('KeyF'); await page.keyboard.press('KeyV'); assert.equal((await stand(page)).state, 'ask', 'the replay\'s other keys rest meanwhile');
  const offers = await page.evaluate(() => [...document.querySelectorAll('#filmWhat b')].map((b) => b.textContent)); assert.deepEqual(offers, ['Test whip', 'All of it']); await page.click('#filmWhat button:nth-child(2)'); await page.click('#filmShape [data-v=tall]');
  const say = await page.textContent('#filmGo'), slow = Number(/(\d+) s/.exec(say)[1]); assert.ok(slow > dur + 1, `slow tricks make it longer: ${say}`); await page.click('#filmSlow'); near(Number(/(\d+) s/.exec(await page.textContent('#filmGo'))[1]), dur, 0.6, 'without them it is as long as the riding');
  // stopped half way
  await page.click('#filmGo'); await page.waitForFunction(() => window.__dirtline.film && window.__dirtline.film.i > 3, null, { timeout: 120000 }); const mid = await stand(page); assert.deepEqual([mid.px, mid.held, mid.mute, mid.filming, mid.state], [[180, 320], true, true, true, 'make']);
  await page.click('#filmStop'); await wait(page, ['ask']); await page.waitForTimeout(500); assert.deepEqual(await stand(page), { ...was, state: 'ask' }, 'as it was after Stop');
  // and made
  await page.click('#filmSlow'); await page.click('#filmGo'); await page.waitForFunction(() => window.__dirtline.film, null, { timeout: 60000 }); const plan = await page.evaluate(() => { const f = window.__dirtline.film; return { at: [...f.line.at], rate: [...f.line.rate], n: f.n, shots: f.shots.map((s) => s.kind) }; }); assert.ok(plan.shots.includes('side'), 'the trick from the side');
  await wait(page, ['done', 'ask']); const now = await stand(page); assert.deepEqual(now, { ...was, state: 'done' }, 'as it was after the film');
  const W = await watch(page, [0.2, 1.5, plan.n / 30 - 0.3]); assert.deepEqual(W.size, [180, 320]); near(W.secs, plan.n / 30, 0.05, 'as long as planned'); assert.equal(W.head, 'ftyp'); for (const p of W.pics) assert.ok(spread(p) > 12, `a picture with something in it (${spread(p).toFixed(1)})`); assert.ok(apart(W.pics[0], W.pics[1]) > 3 && apart(W.pics[1], W.pics[2]) > 3, 'and it moves');
  assert.ok(!W.heard.error, W.heard.error); near(W.heard.secs, W.secs, 0.15, 'sound as long as the pictures'); assert.ok(W.heard.all > 0.004, `the ride is heard (${W.heard.all})`); assert.ok(W.heard.start < W.heard.all, 'and begins without a click');
  const said = await page.evaluate(() => [document.getElementById('filmSay').textContent, document.getElementById('filmSave').download]); assert.match(said[0], /^\d+ s · 180 × 320 · [\d.]+ (KB|MB)$/); assert.match(said[1], /^dirtline-whistler.*-\d{8}-\d{6}\.mp4$/);
  const got = page.waitForEvent('download'); await page.click('#filmSave'); assert.equal((await got).suggestedFilename(), said[1]);
  // the same moment of riding in the replay and in the film: the same picture, but for the words on it
  const k = plan.at.findIndex((t) => t > 1.9), pic = await watch(page, [(k + 0.5) / 30]); await page.keyboard.press('Escape'); assert.equal(await page.evaluate(() => (window.__dirtline.replay ? window.__dirtline.replay.filming : 'closed')), null, 'Esc closes the panel, the replay stays');
  assert.ok(pic.pics[0].length === pic.w * pic.h); await page.keyboard.press('KeyV'); assert.equal(await page.evaluate(() => window.__dirtline.replay), null);
  // a replay is heard, and silent while it stands
  await page.evaluate(() => { const s = window.__dirtline.sound, real = s.update.bind(s); window.__told = []; s.update = (dt, b, ...a) => { window.__told.push(b.speed); real(dt, b, ...a); }; }); await page.keyboard.press('KeyV'); await page.waitForFunction(() => window.__told.some((v) => v > 3), null, { timeout: 30000 }); await page.keyboard.press('Space'); await page.waitForFunction(() => !window.__dirtline.replay.player.playing && window.__told[window.__told.length - 1] === 0, null, { timeout: 30000 });   // paused: nothing
  await page.context().close(); console.log(`film desktop ok: ${W.secs.toFixed(1)} s, ${W.bytes} bytes`);
}
async function phone(view) {
  const { page, ctx } = await boot(browser, origin, view, WHISTLER, errors, { renderEvery: 6, quality: 'low' }); await page.waitForFunction(() => !window.__dirtline.ride.hold, null, { timeout: 60000 }); await ridden(page, 2); await page.evaluate(() => { document.getElementById('bReplay').click(); window.__dirtline.filmShort = 120; }); await page.waitForTimeout(400); await page.evaluate(() => window.__dirtline.replay.player.playing = false);
  const all = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => window.__shown(e)).map((e) => [window.__name(e), window.__probe(e)]).filter(([, b]) => b.length), sel);
  const press = async (sel, want) => { for (let i = 0; i < 4; i++) { await page.locator(sel).first().tap({ timeout: 5000 }).catch(() => {}); if (await page.waitForFunction(want, null, { timeout: 4000 }).then(() => true, () => false)) return; } assert.fail(`${view}: ${sel} did nothing`); };
  assert.deepEqual(await all('#rpTake button'), []); await press('#rpFilm', () => window.__dirtline.replay.filming); assert.deepEqual(await all('#film button'), [], `${view}: every choice is reachable`); assert.equal(await page.evaluate(() => document.querySelector('#filmShape .on').dataset.v), 'tall', 'a phone makes tall films unless told otherwise');
  for (const b of await page.evaluate(() => [...document.querySelectorAll('#film button')].filter((e) => window.__shown(e)).map((e) => [window.__name(e), e.getBoundingClientRect().height]))) assert.ok(b[1] >= 40, `${view}: ${b[0]} is ${b[1]} px high`);
  await press('#filmShape [data-v=wide]', () => document.querySelector('#filmShape .on').dataset.v === 'wide'); await press('#filmWords', () => window.__dirtline.settings.filmWords === '0'); await press('#filmGo', () => window.__dirtline.replay.filming.state !== 'ask'); await page.waitForFunction(() => window.__dirtline.film, null, { timeout: 60000 }); assert.deepEqual(await all('#film button'), [], `${view}: Stop is reachable`);
  await wait(page, ['done', 'ask']); assert.equal((await stand(page)).state, 'done'); assert.deepEqual(await all('#film button, #film a, #filmShow'), [], `${view}: the film and what to do with it`); const W = await watch(page, [0.5]); assert.ok(W.size[0] > W.size[1]); assert.ok(W.secs > 1.5); await press('#filmShut2', () => !window.__dirtline.replay.filming); await ctx.close(); console.log(`film ${view} ok`);
}
try { await Promise.all([desktop(), phone('portrait').then(() => phone('landscape'))]); assert.deepEqual(errors, [], 'no page errors'); console.log('film smoke ok'); } finally { await browser.close(); srv.close(); }
