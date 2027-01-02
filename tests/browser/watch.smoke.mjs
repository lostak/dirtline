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
        $('chatBtn').click(); for (const b of document.querySelectorAll('#chatPop button')) { if ((b.dataset.pose || b.dataset.note) && !(T.crew && T.crew.crew)) { if (!b.classList.contains('hide')) bad.push('a group photo or a note with strangers'); continue; } bad.push(...window.__probe(b)); if (b.getBoundingClientRect().height < 40) bad.push('small'); }
        if (document.querySelectorAll('#chatPop button').length !== 19) bad.push('words missing');
        const sent = []; T.crew = { evening: { tick() {} }, joined: true, say: (i) => (sent.push(i), 'Wait up'), react: (e) => sent.push(e) };
        document.querySelectorAll('#chatPop button')[1].click(); if (window.__shown($('chatPop'))) bad.push('still open');
        $('chatBtn').click(); document.querySelector('#chatPop [data-e]').click(); if (JSON.stringify(sent) !== '[1,"🔥"]') bad.push(JSON.stringify(sent)); T.crew = null;
      } else if (window.__shown($('chatBtn'))) bad.push('chat button on a desktop');
      return bad;
    });
    assert.deepEqual(find, [], view); console.log(`friend arrows and quick chat ok on ${view}`);
    // a game of B-I-K-E, at each stage, with long names and a long trick, during a timed run: on screen, off every control, its buttons big enough
    for (const ph of ['lobby', 'set', 'match', 'over', 'jam lobby', 'jam jam', 'jam over', 'fox lobby', 'fox fox', 'fox mine', 'fox over', 'gates lobby', 'gates set', 'gates run', 'gates see', 'gates over', 'dash lobby', 'dash set', 'dash run', 'dash late', 'dash over', 'baton lobby', 'baton set', 'baton run', 'baton mine', 'baton over', 'hide lobby', 'hide hide', 'hide shut', 'hide seek', 'hide mine', 'hide over']) {
      const bad = await page.evaluate(async (ph) => {
        const { together: T } = window.__dirtline, $ = (id) => document.getElementById(id), bad = [], names = { b: 'LoamyFox42Long', c: 'PowderPanda77', d: 'BermBandit' };
        T.nameOf = (id) => names[id]; $('runBox').classList.remove('hide'); T.bikeSig = ''; const p = [['b', 0, 1], ['c', 2, 0], ['d', 4, 0]]; if (ph !== 'lobby') p.push(['me', 1, 0]);
        T.crew = { evening: { tick() {} }, me: { id: 'me' }, clock: () => 0, tickBike() {}, bike: { ends: 38000, s: { id: 'g', ph, turn: ph === 'set' || ph === 'match' ? 'b' : null, call: ph === 'match' ? [3, -3, 3, 24, 1] : null, win: ph === 'over' ? 'b' : null, p } } }; 
        const jam = ph.startsWith('jam '); if (jam) { const s = T.crew.bike.s; ph = s.ph = ph.slice(4); s.k = 'jam'; s.call = s.turn = null; s.left = 38000; s.p = [['b', 12450, 3], ['c', 9900, 3], ['d', 4120, 3]]; if (ph !== 'lobby') s.p.push(['me', 1200, 2]); T.crew.gameKind = () => 'jam'; T.crew.canJoin = () => ph === 'lobby'; }
        const fox = ph.startsWith('fox '); if (fox) { const s = T.crew.bike.s, kind = ph.slice(4); T.crew.bike.heard = 0; ph = s.ph = kind === 'mine' ? 'fox' : kind; Object.assign(s, { k: 'fox', turn: null, safe: 0, runs: 0, tail: ph !== 'fox' ? null : kind === 'mine' ? 'me' : 'b', p: [['b', 624, 0], ['c', 99, 0], ['d', 41, 0]] }); if (ph !== 'lobby') s.p.push(['me', 12, 0]); T.crew.gameKind = () => 'fox'; T.crew.canJoin = () => ph === 'lobby'; }
        const dual = ph.startsWith('gates '); if (dual) { const s = T.crew.bike.s; ph = s.ph = ph.slice(6); const late = ph === 'see' || ph === 'over', done = ph === 'over'; Object.assign(s, { k: 'slalom', win: done ? 'b' : null, turn: null, call: null, r: done ? 1 : 0, v: 5, g: [46.5, 10.1, 0.7, 120], p: [['b', late ? 1512 : 0, 0, done ? 1498 : 0, 0], ['c', late || ph === 'run' ? 1833 : 0, 2, done ? 6000 : 0, 0], ['d', late ? 2050 : 0, 1, done ? 1999 : 0, 0]] }); if (ph !== 'lobby') s.p.push(['me', late ? 2714 : 0, 3, done ? 2650 : 0, 1]); T.crew.gameKind = () => 'slalom'; T.crew.canJoin = () => ph === 'lobby'; }
        const dash = ph.startsWith('dash '), stage = ph.slice(5); if (dash) { const s = T.crew.bike.s; ph = s.ph = stage === 'late' ? 'run' : stage; const some = stage === 'late' || stage === 'over', done = stage === 'over'; Object.assign(s, { k: 'dash', turn: null, call: null, win: done ? 'c' : null, g: [465000000, 101000000], f: [465050000, 101000000, 7000], w: 'the foot of Whistler Village Gon…', b: 1312, p: [['b', done ? 14233 : 0], ['c', some ? 13185 : 0], ['d', done ? 60000 : 0]] }); if (ph !== 'lobby') s.p.push(['me', done ? 15120 : 0]); T.crew.gameKind = () => 'dash'; T.crew.canJoin = () => ph === 'lobby'; T.crew.stillToGo = (id) => ({ b: 1234, c: 20, d: 388, me: 640 })[id]; }
        const baton = ph.startsWith('baton '); if (baton) { const s = T.crew.bike.s, kind = ph.slice(6), done = kind === 'over', on = kind === 'run' || kind === 'mine' ? 1 : 0; T.crew.bike.heard = 0; ph = s.ph = kind === 'mine' ? 'run' : kind; const q = [465000000, 101000000, 7000]; Object.assign(s, { k: 'relay', turn: null, call: null, gone: 83000, win: done ? 1 : null, w: 'Crank It Up and All the Way Down …', b: [20000, 24000, 30000], h: ph === 'lobby' ? [] : [q, q, q, q, q], T: ph === 'lobby' ? [] : [{ o: ['b', 'me'], c: kind === 'run' ? 'b' : kind === 'mine' ? 'me' : 'b', j: done ? 3 : on + (kind === 'run' ? 1 : 0), g: 700, t: done ? 21240 : 0, l: [], w: [], x: 0 }, { o: ['c', 'd'], c: 'c', j: done ? 3 : on, g: 400, t: done ? 20180 : 0, l: [], w: [], x: 0 }], p: [['b', 0], ['c', 1], ['d', 1]] }); if (ph !== 'lobby') s.p.push(['me', 0]); T.crew.gameKind = () => 'relay'; T.crew.canJoin = () => ph === 'lobby'; }
        const wood = ph.startsWith('hide '); if (wood) { const s = T.crew.bike.s, kind = ph.slice(5), done = kind === 'over', seek = kind === 'shut' || kind === 'seek'; ph = s.ph = kind === 'shut' ? 'hide' : kind === 'mine' ? 'seek' : kind; T.h.fmtNear = (m) => `${Math.round(m)} m`; T.hideOut = () => (kind === 'hide' ? 138 : 0); T.bell = kind === 'seek' ? { words: 'A bell to your right, farther off', until: 1e9 } : null; Object.assign(s, { k: 'hide', h: null, turn: null, call: null, win: done ? 'hide' : null, p: [['b', ph === 'lobby' || seek ? 0 : -1, done ? 2 : 0], ['c', done ? 2214 : 0, 0], ['d', done ? 93 : 0, 0]] }); if (ph !== 'lobby') s.p.push(['me', seek ? -1 : 0, 0]); T.crew.gameKind = () => 'hide'; T.crew.canJoin = () => ph === 'lobby'; }
        T.renderBike();
        const box = $('bikeBox'); for (const e of document.querySelectorAll('#hud button, #hud .glass, #mini, #touch > *, #speedo')) if (!box.contains(e) && !e.contains(box) && window.__shown(e) && window.__overlap(e, box)) bad.push(window.__name(e));
        bad.push(...window.__probe('#bkText'), ...window.__probe('#bkQuit')); if (ph === 'lobby') bad.push(...window.__probe('#bkJoin')); else if (window.__shown($('bkJoin'))) bad.push('join, too late');
        if (document.body.classList.contains('touch')) for (const b of box.querySelectorAll('button')) { const r = b.getBoundingClientRect(); if (window.__shown(b) && (r.height < 40 || r.width < 40)) bad.push(`${b.id} ${r.width}x${r.height}`); }
        const r = box.getBoundingClientRect(); if (r.left < 0 || r.right > innerWidth || r.height > 132) bad.push(`${Math.round(r.left)}-${Math.round(r.right)} x ${Math.round(r.height)}`);
        for (const e of box.querySelectorAll('.jam strong')) if (window.__shown(e) && e.getBoundingClientRect().right > r.right - 2) bad.push(`points past the edge: ${e.textContent}`);
        if (jam && ph !== 'lobby' && JSON.stringify([...box.querySelectorAll('#bkRiders span')].filter(window.__shown).map((e) => e.innerText.replace(/\s+/g, ' ').trim())) !== JSON.stringify(['1 LoamyFox42Long 12,450', '2 PowderPanda77 9,900', ...(innerWidth < innerHeight ? [] : ['3 BermBandit 4,120']), '4 You 1,200'])) bad.push([...box.querySelectorAll('#bkRiders span')].map((e) => e.innerText).join('|'));
        if (fox && ph === 'fox' && JSON.stringify([...box.querySelectorAll('#bkRiders span')].filter(window.__shown).map((e) => e.innerText.replace(/\s+/g, ' ').trim())) !== JSON.stringify([`${T.crew.bike.s.tail === 'b' ? '🦊' : '1'} LoamyFox42Long 62 s`, '2 PowderPanda77 9 s', ...(innerWidth < innerHeight ? [] : ['3 BermBandit 4 s']), `${T.crew.bike.s.tail === 'b' ? '4' : '🦊'} You 1 s`])) bad.push([...box.querySelectorAll('#bkRiders span')].map((e) => e.innerText).join('|'));
        if (dual) { const said = [...box.querySelectorAll('#bkRiders span')].filter(window.__shown).map((e) => e.innerText.replace(/\s+/g, ' ').trim()); if (ph === 'over' && JSON.stringify(said) !== JSON.stringify(['1 LoamyFox42Long 30.10', '2 BermBandit 40.49', '3 You 53.64']) || (ph !== 'lobby' && !said.length)) bad.push(`${ph}: ${said.join('|')}`); for (const e of box.querySelectorAll('#bkRiders span')) if (window.__shown(e) && e.getBoundingClientRect().right > r.right + 0.5) bad.push(`past the edge: ${e.innerText}`); }
        if (dash) { const said = [...box.querySelectorAll('#bkRiders span')].filter(window.__shown).map((e) => e.innerText.replace(/\s+/g, ' ').trim()); if (ph === 'lobby' ? said.length : stage === 'over' ? said.join('|') !== ['1 PowderPanda77 2:11.8', '2 LoamyFox42Long 2:22.3', '3 You 2:31.2'].join('|') : stage === 'late' && !(said[0] === '1 PowderPanda77 2:11.8' && /^3 You /.test(said[2]))) bad.push(`${stage}: ${said.join('|')}`); for (const e of box.querySelectorAll('#bkRiders span')) if (window.__shown(e) && e.getBoundingClientRect().right > r.right + 0.5) bad.push(`past the edge: ${e.innerText}`); }
        if (baton) { const said = [...box.querySelectorAll('#bkRiders span')].filter(window.__shown).map((e) => e.innerText.replace(/\s+/g, ' ').trim()), want = { lobby: [], set: ['1 You, LoamyFox42Long leg 1 of 4', '2 PowderPanda77, BermBandit leg 1 of 4'], over: ['1 PowderPanda77, BermBandit 3:21.8', '2 You, LoamyFox42Long 3:32.4'] }[ph]; if (want ? said.join('|') !== want.join('|') : said.length !== 2 || !/^1 You, LoamyFox42Long leg [23] of 4$/.test(said[0])) bad.push(`${ph}: ${said.join('|')}`); for (const e of box.querySelectorAll('#bkRiders span')) if (window.__shown(e) && e.getBoundingClientRect().right > r.right + 0.5) bad.push(`past the edge: ${e.innerText}`); }
        if (wood) { const said = [...box.querySelectorAll('#bkRiders span')].filter(window.__shown).map((e) => e.innerText.replace(/\s+/g, ' ').trim()), want = ph === 'over' ? ['👀 LoamyFox42Long found 2', '🌲 You not found'] : null; if (ph === 'lobby' ? said.length : want ? said.slice(0, 2).join('|') !== want.join('|') : said.length < 2) bad.push(`${ph}: ${said.join('|')}`); for (const e of box.querySelectorAll('#bkRiders span')) if (window.__shown(e) && e.getBoundingClientRect().right > r.right + 0.5) bad.push(`past the edge: ${e.innerText}`); }
        if (ph === 'over' && (dual || jam)) { const p = $('pop'); p.style.transition = 'none'; p.className = 'on best'; p.querySelector('h3').textContent = 'You win the slalom'; p.querySelector('div').textContent = 'The next one will be faster'; $('achToast').innerHTML = '<div><small>Achievement</small><br>Side by side<br><em>Win a dual slalom · +300 XP</em></div>'; $('achToast').style.transition = 'none'; for (const q of ['chatBtn', 'micBtn']) $(q).style.transition = 'none'; $('achToast').classList.add('on'); await Promise.resolve();   /* (src/shown.js tells the style rules before the next picture, not at once) */ for (const q of ['bikeBox', 'achToast', 'runBox', 'chatBtn', 'micBtn']) if (window.__shown($(q)) && window.__overlap($(q), p.querySelector('h3'))) bad.push(`what one won over ${q}`); const h = p.querySelector('h3').getBoundingClientRect(); if (h.left < 0 || h.right > innerWidth) bad.push('what one won past the edge'); }
        if (ph === 'match' && !(box.querySelectorAll('#bkRiders span').length === 4 && box.querySelector('#bkRiders span b').textContent === 'You' && box.querySelector('#bkRiders span').querySelectorAll('i.on').length === 1)) bad.push('letters wrong');
        return bad;
      }, ph);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}-${view}-${ph.replace(' ', '')}.png` });
      assert.deepEqual(bad, [], `${view} ${ph}`);
    }
    await page.evaluate(() => { const T = window.__dirtline.together; T.crew = null; delete T.nameOf; T.renderBike(); document.getElementById('runBox').classList.add('hide'); }); console.log(`a game of B-I-K-E ok on ${view}`);
    // the trick session in the Riders panel: every row inside the panel and the screen, a long name and a long trick cut short, not wrapped
    const board = await page.evaluate(() => {
      const { together: T } = window.__dirtline, bad = [], rows = [['LoamyFox42LongName', '3x Backflip + 1080 + Whip + Scrub', 12450], ['You', 'Whip', 9900], ['Bo', '1.2 s air', 120]].map(([name, words, total], i) => ({ id: String(i), name, you: i === 1, total, best: { words } }));
      T.crew = { evening: { tick() {} }, trickBoard: () => rows }; document.getElementById('crew').classList.add('some'); document.getElementById('crewList').innerHTML = '<div class="trow crow"><span class="dot"></span><span class="nm">LoamyFox42LongName<br><small class="muted">120 ft away · Direct</small></span><button class="btn sm">Watch</button></div>'.repeat(2); if (!T.h.isOpen('crew')) { const p = T.renderPanel; T.renderPanel = () => {}; T.h.togglePanel('crew'); T.renderPanel = p; } T.renderTricks();
      const box = document.getElementById('crew').getBoundingClientRect(), el = [...document.querySelectorAll('#crewTricks .tr')]; if (el.length !== 3) bad.push(`${el.length} rows`);
      document.querySelector('#crewTricks').scrollIntoView({ block: 'end' });
      for (const r of el) { const b = r.getBoundingClientRect(), e = r.querySelector('em').getBoundingClientRect(); if (b.left < box.left || b.right > box.right || e.right > innerWidth || b.height > 48 || b.height < 30) bad.push(`${Math.round(b.left)}-${Math.round(b.right)} x ${Math.round(b.height)} in ${Math.round(box.left)}-${Math.round(box.right)}`); }
      // and every button of the panel can be brought into view, clear of its title
      for (const q of ['#crewGroupGo', '#crewBike', '#crewSay button:last-child', '#crewJoin', '#crewList .btn']) { const e = document.querySelector(q), t = e.closest('.dolist'); if (t) document.querySelector(`[data-tab="${t.id.slice(3)}"]`).click(); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(), hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); if (r.bottom > box.bottom + 1 || r.top < box.top || !(hit === e || e.contains(hit))) bad.push(`${q} out of reach: ${Math.round(r.top)}-${Math.round(r.bottom)} in ${Math.round(box.top)}-${Math.round(box.bottom)}`); }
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
