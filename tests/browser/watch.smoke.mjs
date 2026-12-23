// The "Watching <rider>" bar on a Pixel 10 (portrait and landscape, with system bars) and on desktop:
// its text and both buttons are on screen, inside the safe area, uncovered, and clear of every HUD
// control (on phones the top is full of HUD; in landscape it takes the speedo's place, which hides).
// The two-tab behaviour (camera follows, controls bring you back) is in duo.smoke.mjs.
// Run: npm run test:browser
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve();
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
try {
  for (const view of ['portrait', 'landscape', 'desktop']) {
    const { page, ctx } = await boot(browser, origin, view, WHISTLER, errors, { renderEvery: 6 });   // 1 frame in 6 drawn: hosted CI's software GL
    const res = await page.evaluate(() => {
      const bar = document.getElementById('watchBar');
      document.getElementById('wbText').innerHTML = 'Watching <b>LoamyFox42Long</b> · 34 km/h';
      bar.classList.remove('hide'); document.body.classList.add('watching');
      const others = [...document.querySelectorAll('#hud button, #hud .glass, #mini, #touch > *, #speedo')]
        .filter((e) => !bar.contains(e) && window.__shown(e) && window.__overlap(e, bar)).map((e) => window.__name(e));
      return { ride: window.__probe('#wbRide'), next: window.__probe('#wbNext'), text: window.__probe('#wbText'), overlaps: others };
    });
    assert.deepEqual(res, { ride: [], next: [], text: [], overlaps: [] }, view);
    console.log(`watch bar ok on ${view}`);
    // friends out of view: wherever their arrow goes round the box, it is on screen and off every control; so is the chat button,
    // with the microphone beside it, and the words it opens
    const find = await page.evaluate(async () => {
      document.getElementById('watchBar').classList.add('hide'); document.body.classList.remove('watching');
      const { together: T } = window.__dirtline, bad = [], touch = document.body.classList.contains('touch'), $ = (id) => document.getElementById(id);
      T.update = () => {};   // (the real one would take the made-up arrows away)
      for (const id of ['chatBtn', 'micBtn']) $(id).classList.remove('hide'); $('micWho').textContent = 'LoamyFox42Long';
      const others = (el, but = []) => [...document.querySelectorAll('#hud button, #hud .glass, #mini, #touch > *, #speedo')].filter((e) => !el.contains(e) && !e.contains(el) && !but.some((b) => b.contains(e)) && window.__shown(e) && window.__overlap(e, el)).map((e) => window.__name(e));
      for (let k = 0; k < 32; k++) {
        const way = (k / 16 - 1) * Math.PI; if (Math.abs(way) < 0.45) continue;   // (in view)
        T.showArrows([{ id: 'x', name: 'LoamyFox42', jersey: 'blue', d: 140, way }], performance.now() + 1e5 * k);
        const el = document.querySelector('.find'); if (k % 2) el.querySelector('b').textContent = 'LoamyFox42: Race you down?';
        const r = el.getBoundingClientRect(), o = others(el);
        if (o.length || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight) bad.push(`${way.toFixed(2)}: ${o} ${Math.round(r.left)}-${Math.round(r.right)}`);
      }
      T.showArrows([], 0);
      if (touch) {
        bad.push(...window.__probe('#chatBtn'), ...window.__probe('#micBtn'), ...others($('chatBtn')), ...others($('micBtn')));
        $('chatBtn').click(); for (const b of document.querySelectorAll('#chatPop button')) { bad.push(...window.__probe(b)); if (b.getBoundingClientRect().height < 40) bad.push('small'); }
        if (document.querySelectorAll('#chatPop button').length !== 12) bad.push('words missing');
        const sent = []; T.crew = { joined: true, say: (i) => (sent.push(i), 'Wait up'), react: (e) => sent.push(e) };
        document.querySelectorAll('#chatPop button')[1].click(); if (window.__shown($('chatPop'))) bad.push('still open');
        $('chatBtn').click(); document.querySelector('#chatPop [data-e]').click(); if (JSON.stringify(sent) !== '[1,"🔥"]') bad.push(JSON.stringify(sent)); T.crew = null;
      } else if (window.__shown($('chatBtn'))) bad.push('chat button on a desktop');
      return bad;
    });
    assert.deepEqual(find, [], view); console.log(`friend arrows and quick chat ok on ${view}`);
    await ctx.close();
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); srv.close(); }
