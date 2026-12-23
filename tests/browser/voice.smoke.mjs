// Voice in a private crew, for real: two riders in two tabs with the browser's test microphone (a beep), real WebRTC.
// Checks that there is no voice in public, that each hears the other's beep, that mute silences it, the talking marks,
// that leaving voice lets the microphone go, and that the microphone button covers no other control on a phone.
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve();
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const errors = [], settings = { online: '1', rider: 'Alpha', rt: 'local', renderEvery: 8 };
const voice = (P, f, a) => P.page.evaluate(`(${f})(window.__dirtline.together, ${JSON.stringify(a ?? null)})`);
const until = (P, f, a, ms = 30000) => P.page.waitForFunction(`(${f})(window.__dirtline.together, ${JSON.stringify(a ?? null)})`, null, { timeout: ms, polling: 50 });
try {
  const A = await boot(browser, origin, process.env.VIEW || 'portrait', WHISTLER, errors, settings), B = await boot(browser, origin, process.env.VIEW || 'portrait', WHISTLER, errors, settings, A.ctx);
  globalThis.__P = [A, B];
  await B.page.evaluate(() => { const d = window.__dirtline; d.settings.rider = 'Bravo'; d.together.rename(); });
  for (const P of [A, B]) await until(P, (t) => t.crew && t.crew.joined && t.crew.peers.size === 1);
  assert.equal(await voice(A, (t) => { t.renderVoice(); return document.getElementById('crewVoice').classList.contains('hide'); }), true, 'no voice button in public');
  assert.equal(await voice(A, async (t) => { return await t.voice.start(); }), false, 'and it cannot be started there');
  for (const P of [A, B]) await voice(P, (t) => t.joinCode('ABC234'));
  for (const P of [A, B]) { await until(P, (t) => t.crew.crew === 'ABC234' && t.crew.peers.size === 1); }
  for (const P of [A, B]) { await P.page.bringToFront(); await P.page.click('#bCrew'); await P.page.click('#crewVoice'); await until(P, (t) => t.voice.on); }
  for (const P of [A, B]) await until(P, (t) => t.voice.calls.size === 1 && [...t.voice.calls.values()][0].state === 'open');
  // the test microphone beeps once a second: each side hears the other, and says who is talking
  for (const [P, name] of [[A, 'Bravo'], [B, 'Alpha']]) { await P.page.bringToFront(); await until(P, (t, n) => document.getElementById('micWho').textContent === n, name); await until(P, () => /Talking/.test(document.getElementById('crewList').textContent)); }
  console.log('both hear each other');
  // loudest level heard in so many seconds, or until it is as loud as `enough` (the test beep is short, once a second: a slow
  // machine that looks a few times a second can miss a few of them); and how long that took
  const heard = (P, sec, enough = Infinity) => voice(P, (t, [sec, enough]) => new Promise((ok) => { let m = 0; const c = [...t.voice.calls.values()][0], t0 = performance.now(), s = setInterval(() => { m = Math.max(m, t.voice.level(c.pc)); const took = (performance.now() - t0) / 1000; if (took >= sec || m > enough) { clearInterval(s); ok({ m, took }); } }, 30); }), [sec, enough === Infinity ? 1e9 : enough]);
  const { m: loud, took } = await heard(B, 25, 0.03); await A.page.bringToFront(); await A.page.click('#crew [data-close]'); await A.page.click('#micBtn'); await until(B, (t) => [...t.voice.they.values()][0].muted); await new Promise((r) => setTimeout(r, 700));
  await B.page.bringToFront(); const { m: quiet } = await heard(B, Math.max(3, took * 1.5)); console.log('level heard', loud.toFixed(3), 'muted', quiet.toFixed(4)); assert.ok(loud > 0.03 && quiet < loud * 0.05, 'mute is silence');
  await until(B, () => /Muted/.test(document.getElementById('crewList').textContent));
  if (process.env.SHOT) await B.page.screenshot({ path: process.env.SHOT.replace('.png', '_list.png') });
  // the button covers nothing on this screen, is big enough to tap, and stays off the edges
  await A.page.bringToFront();
  const box = await A.page.evaluate(() => { const q = (e) => e.getBoundingClientRect(), m = q(document.getElementById('micBtn')), hit = []; for (const e of document.querySelectorAll('#hudTL,#hudTR .icon-btn,#stick,.tbtn,#speedo,#minimap,#mini,#runBox')) { const r = q(e); if (r.width && getComputedStyle(e).visibility !== 'hidden' && r.left < m.right && r.right > m.left && r.top < m.bottom && r.bottom > m.top) hit.push(e.id || e.className); } return { hit, w: m.width, h: m.height, in: m.left >= 0 && m.right <= innerWidth && m.top >= 0 && m.bottom <= innerHeight }; });
  if (process.env.SHOT) await A.page.screenshot({ path: process.env.SHOT });
  assert.deepEqual(box.hit, []); assert.ok(box.w >= 44 && box.h >= 44 && box.in, JSON.stringify(box));
  // A leaves voice: the microphone is let go, B's call ends, the button is gone
  const left = await voice(A, (t) => { const m = t.voice.mic.getTracks(); document.getElementById('crewVoice').click(); return m.map((x) => x.readyState); });
  assert.deepEqual(left, ['ended']); await until(B, (t) => t.voice.calls.size === 0); assert.ok(await A.page.evaluate(() => document.getElementById('micBtn').classList.contains('hide')));
  // B goes back to public: voice ends by itself
  await B.page.evaluate(() => document.getElementById('crewLeave').click()); await until(B, (t) => !t.crew.crew && t.voice.state === 'off' && !t.voice.mic);
  assert.deepEqual(errors, []); console.log('voice smoke OK');
} catch (e) { for (const P of globalThis.__P || []) console.log(await voice(P, (t) => JSON.stringify({ state: t.voice.state, calls: [...t.voice.calls.values()].map((c) => [c.state, c.k, c.pc.connectionState, t.voice.level(c.pc)]), who: document.getElementById('micWho').textContent, list: document.getElementById('crewList').textContent, open: t.h.isOpen('crew') })).catch(String)); throw e;
} finally { await browser.close(); srv.close(); }
