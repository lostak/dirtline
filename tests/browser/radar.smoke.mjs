// A speed trap in the real game (offline, Whistler on the synthetic mountainside), on a computer and a phone: a sign stands beside the trail, reads you as you come, says
// what you did and remembers it; faster is a new best, a friend who was faster leads the sign, and it reads in your units. SHOT=<folder> saves pictures. Run: npm run test:browser
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve(), SHOT = process.env.SHOT, errors = [], browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
async function view(v) {
  const { page, ctx } = await boot(browser, origin, v, WHISTLER, errors, { renderEvery: SHOT ? 1 : 8 }), shot = (n) => SHOT && page.screenshot({ path: `${SHOT}/radar-${v}-${n}.png` });
  await page.waitForFunction(() => window.__dirtline.ride.listed && window.__dirtline.ride.listed.length, null, { timeout: 40000 });
  // a trail whose trap has room beside it: you stand 20 m before it
  const name = await page.evaluate(async () => {
    const d = window.__dirtline, { trapPlace } = await import('/src/radar.js'), T = d.world.traps;
    for (const t of T.list) { const p = t.r.statsOk && trapPlace(t.r, (x, z) => d.world.ground(x, z)); if (!p || !d.world.terrain.has(p.x, p.z) || !T.spot({ r: t.r, p })) continue; window.__p = p; const q = d.bike.p; q.x = p.x - p.dx * 20; q.z = p.z - p.dz * 20; q.y = d.world.height(q.x, q.z); d.bike.v.x = d.bike.v.z = 0; for (let i = 0; i < 400 && !T.up.some((u) => u.r === t.r); i++) T.update(q.x, q.z); window.__t = T.up.find((u) => u.r === t.r); if (window.__t) return t.r.name; }
    return null;
  }); assert.ok(name, 'a trap stands');
  // led over the line at so many m/s, frame by frame
  const through = (speed) => page.evaluate((speed) => new Promise((done) => {
    const d = window.__dirtline, p = window.__p, b = d.bike; let a = -12, last = performance.now(), live = '', said = null; const look = new MutationObserver(() => { const t = document.querySelector('#pop h3').textContent, u = document.querySelector('#pop div').textContent; if (/Speed trap/.test(u)) said = [t, u]; }); look.observe(document.getElementById('pop'), { childList: true, subtree: true, characterData: true }); document.querySelector('#pop h3').textContent = '';
    const go = (now) => { a += Math.min(1.5, speed * (now - last) / 1000); last = now; b.crashed = 0; d.ride.run = null; b.yaw = Math.atan2(-p.dx, -p.dz); b.p.x = p.x + p.dx * a; b.p.z = p.z + p.dz * a; b.p.y = d.world.height(b.p.x, b.p.z); b.v.x = p.dx * speed; b.v.z = p.dz * speed; b.v.y = 0; b.speed = speed; if (a < -1) live = window.__t.says; if (a < 6) requestAnimationFrame(go); else setTimeout(() => { look.disconnect(); done({ live, says: window.__t.says, title: said ? said[0] : '', sub: said ? said[1] : '', kept: localStorage.getItem('dirtline:traps') }); }, 60); }; requestAnimationFrame(go);
  }), speed);
  const n = (s) => Number(/^\d+/.exec(s)?.[0]), one = await through(12); assert.ok(n(one.live) > 15 && n(one.live) < 30, `it reads you as you come: ${one.live}`); assert.ok(n(one.title) > 15 && n(one.title) < 30, one.title); assert.match(one.title, /^\d+ mph$/); assert.equal(one.sub, 'Speed trap. Your first time here'); assert.equal(JSON.parse(one.kept).length, 1); assert.equal(n(one.says), n(one.title)); assert.match(one.says, new RegExp(`\\|BEST ${n(one.title)} MPH$`)); await shot('first');
  const off = await page.evaluate(() => { const q = (id) => document.getElementById(id).getBoundingClientRect(), p = q('pop'), s = q('speedo'); return p.left >= 0 && p.right <= innerWidth && p.top >= 0 && (p.bottom <= s.top || p.top >= s.bottom || p.right <= s.left || p.left >= s.right); }); assert.ok(off, `${v}: the words are on the screen and clear of the speed`);
  const slow = await through(6); assert.equal(slow.sub, `Speed trap. Your best is ${one.title}`); assert.match(slow.says, new RegExp(`\\|BEST ${n(one.title)} MPH$`));
  const fast = await through(19); assert.equal(fast.sub, `Speed trap. Your best was ${one.title}`); assert.ok(n(fast.title) > n(one.title)); await shot('best');
  // a friend was faster: the sign says so, and it is theirs until you beat it
  await page.evaluate(() => { const d = window.__dirtline, g = d.ride.frame.toGeo(window.__p.x, window.__p.z); d.trapHeard({ id: 'bo', name: 'Bo', jersey: 'red', lat: g.lat, lon: g.lon, s: 1, d: 26 }); }); assert.match(await page.evaluate(() => document.getElementById('toast').textContent), /^Bo beat you through the speed trap: 58 mph to your \d+ mph$/);
  const lost = await through(14); assert.match(lost.says, /\|BO 58 MPH$/); const won = await through(38); assert.equal(won.sub, "Speed trap. Past Bo's 58 mph"); assert.match(won.says, /\|BEST \d+ MPH$/);
  await page.evaluate(() => { window.__dirtline.settings.units = 'metric'; window.__t.hold = 0; }); const km = await through(12); assert.match(km.title, /^\d\d km\/h$/); assert.match(km.says, new RegExp(`^${n(km.title)}\\|BEST \\d+ KM/H$`)); assert.ok(n(km.title) > 24, km.title);
  console.log(`${v}: ${name}, ${one.title}, then ${fast.title}, past Bo at ${won.title}`); await ctx.close();
}
await Promise.all((process.env.VIEWS || 'desktop,portrait').split(',').map(view)); assert.deepEqual(errors, []); console.log('radar ok'); await browser.close(); srv.close();
