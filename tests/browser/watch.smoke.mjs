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
    // the trick session in the Riders panel: every row inside the panel and the screen, a long name and a long trick cut short, not wrapped
    const board = await page.evaluate(() => {
      const { together: T } = window.__dirtline, bad = [], rows = [['LoamyFox42LongName', '3x Backflip + 1080 + Whip + Scrub', 12450], ['You', 'Whip', 9900], ['Bo', '1.2 s air', 120]].map(([name, words, total], i) => ({ id: String(i), name, you: i === 1, total, best: { words } }));
      T.crew = { trickBoard: () => rows }; document.getElementById('crew').classList.add('some'); document.getElementById('crewList').innerHTML = '<div class="trow crow"><span class="dot"></span><span class="nm">LoamyFox42LongName<br><small class="muted">120 ft away · Direct</small></span><button class="btn sm">Watch</button></div>'.repeat(2); if (!T.h.isOpen('crew')) { const p = T.renderPanel; T.renderPanel = () => {}; T.h.togglePanel('crew'); T.renderPanel = p; } T.renderTricks();
      const box = document.getElementById('crew').getBoundingClientRect(), el = [...document.querySelectorAll('#crewTricks .tr')]; if (el.length !== 3) bad.push(`${el.length} rows`);
      document.querySelector('#crewTricks').scrollIntoView({ block: 'end' });
      for (const r of el) { const b = r.getBoundingClientRect(), e = r.querySelector('em').getBoundingClientRect(); if (b.left < box.left || b.right > box.right || e.right > innerWidth || b.height > 48 || b.height < 30) bad.push(`${Math.round(b.left)}-${Math.round(b.right)} x ${Math.round(b.height)} in ${Math.round(box.left)}-${Math.round(box.right)}`); }
      // and every button of the panel can be brought into view, clear of its title
      for (const q of ['#crewGroupGo', '#crewSay button:last-child', '#crewJoin', '#crewList .btn']) { const e = document.querySelector(q); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(), hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); if (r.bottom > box.bottom + 1 || r.top < box.top || !(hit === e || e.contains(hit))) bad.push(`${q} out of reach: ${Math.round(r.top)}-${Math.round(r.bottom)} in ${Math.round(box.top)}-${Math.round(box.bottom)}`); }
      if (el[0].querySelector('em').textContent !== '12,450' || !el[1].classList.contains('me')) bad.push(el[0].textContent);
      return bad;
    });
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${view}.png` });
    await page.evaluate(() => { window.__dirtline.together.crew = null; });
    assert.deepEqual(board, [], view); console.log(`trick session ok on ${view}`);
    await ctx.close();
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); srv.close(); }
