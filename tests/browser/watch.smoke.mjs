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
    await ctx.close();
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); srv.close(); }
