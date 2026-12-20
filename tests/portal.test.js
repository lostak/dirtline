// Game portals (src/portal.js): the profile, and the SDK wrapper's promises: gameplay and loading told once per
// change, ads only at breaks and not too often (the game paused and muted while one plays), crew rooms, and a slow
// or blocked SDK never holding the game up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { portalOf, PortalSdk, PORTALS, ADS, loadSdk } from '../src/portal.js';

function fakeSdk({ env = 'crazygames', init = () => Promise.resolve(), ad = 'finish' } = {}) {
  const calls = [];
  const sdk = {
    environment: 'uninitialized',
    init: () => init().then(() => { sdk.environment = env; }),
    game: {
      settings: { muteAudio: false, disableChat: false },
      inviteParams: null,
      gameplayStart: () => calls.push('start'), gameplayStop: () => calls.push('stop'),
      loadingStart: () => calls.push('loadStart'), loadingStop: () => calls.push('loadStop'),
      happytime: () => calls.push('happy'),
      addSettingsChangeListener: (f) => { sdk.fire = f; },
      updateRoom: (r) => calls.push(['room', r]), leftRoom: () => calls.push('left'),
      inviteLink: (p) => `https://www.crazygames.com/game/dirtline?${new URLSearchParams(p)}`,
    },
    ad: {
      requestAd: (kind, cb) => {
        calls.push(['ad', kind]);
        if (ad === 'throw') throw new Error('no ads');
        cb.adStarted();
        sdk.endAd = () => (ad === 'error' ? cb.adError({ code: 'other' }) : cb.adFinished());
        if (ad !== 'hold') sdk.endAd();
      },
    },
  };
  return { sdk, calls };
}

test('portal profile: from ?portal= or the build\'s meta tag; none on the game\'s own site', () => {
  assert.equal(portalOf('?portal=crazygames').id, 'crazygames');
  assert.equal(portalOf('', 'CrazyGames').id, 'crazygames');
  assert.equal(portalOf('?at=1,2'), null);
  assert.equal(portalOf('?portal=elsewhere'), null);
  const p = PORTALS.crazygames;
  // its rules: straight into a ride, no public Overpass/Nominatim, no outside sign-in, no service worker, clean imagery
  assert.ok(p.land && !p.overpass && !p.search && !p.google && !p.sw && p.imagery === 'open');
  assert.ok(/^https:\/\/sdk\.crazygames\.com\/crazygames-sdk-v3\.js$/.test(p.sdk));
});

test('the SDK: ready only on the portal (or its local test mode); a hung or missing SDK gives up fast', async () => {
  const ok = new PortalSdk(fakeSdk().sdk); assert.equal(await ok.init(), true);
  const local = new PortalSdk(fakeSdk({ env: 'local' }).sdk); assert.equal(await local.init(), true);
  const off = new PortalSdk(fakeSdk({ env: 'disabled' }).sdk); assert.equal(await off.init(), false);
  const t0 = Date.now(), hung = new PortalSdk(fakeSdk({ init: () => new Promise(() => {}) }).sdk);
  assert.equal(await hung.init(60), false); assert.ok(Date.now() - t0 < 1000, 'gave up');
  assert.equal(await new PortalSdk(null).init(), false);
  const broken = new PortalSdk(fakeSdk({ init: () => Promise.reject(new Error('x')) }).sdk);
  assert.equal(await broken.init(), false);
  // not ready: every call is a quiet no-op
  hung.playing = true; hung.loading = true; assert.equal(hung.happy(), false); assert.equal(await hung.midgame(), false);
});

test('gameplay and loading: told once per change', async () => {
  const { sdk, calls } = fakeSdk(), s = new PortalSdk(sdk); await s.init();
  s.loading = true; s.loading = true; s.loading = false;
  for (const on of [true, true, true, false, false, true]) s.playing = on;
  assert.deepEqual(calls, ['loadStart', 'loadStop', 'start', 'stop', 'start']);
});

test('ads: only at a break, paused and resumed around it, at most every few minutes, survive errors', async () => {
  let t = 0;
  const { sdk, calls } = fakeSdk(), s = new PortalSdk(sdk, { now: () => t }); await s.init();
  const log = [];
  s.playing = true;
  assert.equal(await s.midgame({ pause: () => log.push('pause'), resume: () => log.push('resume') }), true);
  assert.deepEqual(log, ['pause', 'resume']);
  assert.ok(calls.includes('stop'), 'gameplay stops for the ad');
  t += ADS.COOLDOWN - 1;
  assert.equal(await s.midgame(), false, 'too soon');
  t += 1;
  // an ad that errors still resumes the game
  const e = fakeSdk({ ad: 'error' }), se = new PortalSdk(e.sdk, { now: () => t }); await se.init();
  const l2 = []; assert.equal(await se.midgame({ pause: () => l2.push('p'), resume: () => l2.push('r') }), false); assert.deepEqual(l2, ['p', 'r']);
  // a request that throws: no pause, no hang
  const th = fakeSdk({ ad: 'throw' }), st = new PortalSdk(th.sdk); await st.init();
  const l3 = []; assert.equal(await st.midgame({ pause: () => l3.push('p'), resume: () => l3.push('r') }), false); assert.deepEqual(l3, []);
  // while an ad plays, the game can't report gameplay; a second ad can't start
  const h = fakeSdk({ ad: 'hold' }), sh = new PortalSdk(h.sdk, { now: () => t }); await sh.init();
  const p = sh.midgame();
  sh.playing = true; assert.equal(sh.playing, false, 'no gameplay during an ad');
  t += ADS.COOLDOWN * 2; assert.equal(await sh.midgame(), false, 'one at a time');
  h.sdk.endAd(); assert.equal(await p, true);
  sh.playing = true; assert.equal(sh.playing, true);
});

test('happy moments at most once a minute; mute follows the portal\'s setting', async () => {
  let t = 0;
  const { sdk, calls } = fakeSdk(), s = new PortalSdk(sdk, { now: () => t }); await s.init();
  assert.equal(s.happy(), true); t += 30000; assert.equal(s.happy(), false); t += 30000; assert.equal(s.happy(), true);
  assert.equal(calls.filter((c) => c === 'happy').length, 2);
  assert.equal(s.muted, false);
  const seen = []; s.onSettings((x) => seen.push(x.muteAudio));
  sdk.game.settings.muteAudio = true; sdk.fire({ muteAudio: true });
  assert.equal(s.muted, true); assert.deepEqual(seen, [true]);
});

test('crews: a joinable portal room per crew code, left when the crew is; invited codes cleaned', async () => {
  const { sdk, calls } = fakeSdk(), s = new PortalSdk(sdk); await s.init();
  s.room('ABC123'); s.room('');
  assert.deepEqual(calls, [['room', { roomId: 'ABC123', isJoinable: true, inviteParams: { crew: 'ABC123' } }], 'left']);
  assert.equal(s.invitedCrew(), '');
  sdk.game.inviteParams = { crew: 'ab-c1<23xyz' };
  assert.equal(s.invitedCrew(), 'ABC123');
  assert.ok(s.inviteLink('ABC123').includes('crew=ABC123'));
});

test('the SDK script: a blocked one resolves to nothing (the game goes on)', async () => {
  const added = [];
  const doc = { createElement: () => ({}), head: { appendChild: (s) => { added.push(s); setTimeout(() => s.onerror(), 5); } } };
  const portal = { ...PORTALS.crazygames, global: () => null };
  assert.equal(await loadSdk(portal, doc, 1000), null);
  assert.equal(added[0].src, PORTALS.crazygames.sdk);
  assert.equal(await loadSdk(null, doc), null);
});

test('the game follows the portal\'s rules (wiring)', async () => {
  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const globe = await readFile(new URL('../src/globe.js', import.meta.url), 'utf8');
  assert.ok(/askOverpass = \(\) => \(PORTAL && !PORTAL\.overpass \? Promise\.reject/.test(main), 'no public Overpass');
  assert.ok(main.includes('if (!PORTAL || PORTAL.google) account.init();'), 'no Google sign-in');
  assert.ok(main.includes("PORTAL && !PORTAL.sw ? { check() {}, atGlobe() {} } : startSW("), 'no service worker');
  assert.ok(main.includes('if (PORTAL) settings.imagery = PORTAL.imagery;'), 'clean imagery');
  assert.ok(/resClose'\)\.onclick = \(\) => \{ \$\('result'\)\.classList\.add\('hide'\); adBreak/.test(main), 'ads only when leaving the result card');
  assert.ok(main.includes('if (adPause) return;'), 'the ride waits during an ad');
  assert.ok(globe.includes('this.portal && !this.portal.search ? [] : await searchPlace(q)'), 'no Nominatim');
  assert.ok(globe.includes("...(portal ? {} : { sat:"), 'no Esri on the globe');
});

test('portal build: baked photos ship as data/imagery; the first download counts the heaviest spot\'s photos', async () => {
  const { initialFiles, buildPortal, absolutePaths, portalHtml } = await import('../scripts/portal-build.mjs');
  const files = ['index.html', 'src/main.js', 'vendor/three.module.min.js', 'vendor/maplibre-gl.js', 'data/spots/a.json', 'data/spots/b.json',
    'data/imagery/index.json', 'data/imagery/a-far.jpg', 'data/imagery/a-mid.jpg', 'data/imagery/b-far.jpg', 'data/imagery/b-mid.jpg', 'data/imagery/b-near.jpg'];
  const sizes = { 'data/spots/a.json': 9, 'data/spots/b.json': 5, 'data/imagery/a-far.jpg': 900, 'data/imagery/a-mid.jpg': 300, 'data/imagery/b-far.jpg': 500, 'data/imagery/b-mid.jpg': 500, 'data/imagery/b-near.jpg': 500 };
  assert.deepEqual(initialFiles(files, sizes), ['index.html', 'src/main.js', 'vendor/three.module.min.js', 'data/spots/a.json', 'data/imagery/index.json', 'data/imagery/b-far.jpg', 'data/imagery/b-mid.jpg', 'data/imagery/b-near.jpg']);
  assert.deepEqual(absolutePaths('<script src="/x.js"></script><img src="data/a.png"><a href="https://x">'), ['/x.js']);
  assert.match(portalHtml('<head><title>x</title>', 'crazygames'), /<head>\n<meta name="dirtline-portal" content="crazygames">/);
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const dir = mkdtempSync('/tmp/dl-img-');
  writeFileSync(`${dir}/whistler-far.jpg`, Buffer.alloc(2e6)); writeFileSync(`${dir}/whistler-mid.jpg`, Buffer.alloc(1e6));
  writeFileSync(`${dir}/whistler-far.json`, '{}'); writeFileSync(`${dir}/index.json`, '{}'); writeFileSync(`${dir}/probe.json`, '{}'); writeFileSync(`${dir}/notes.txt`, 'x');
  const r = await buildPortal({ write: false, imagery: dir });
  const none = await buildPortal({ write: false, imagery: '/nonexistent' });
  rmSync(dir, { recursive: true });
  assert.equal(r.photos, 2);
  assert.equal(r.files - none.files, 4, 'two photos, a sidecar and the index; not the probe report or other files');
  assert.ok(Math.abs(r.initialMB - none.initialMB - 3e6 / 1048576) < 0.01, 'both photos of the only spot count in the first download');
  assert.ok(r.ok);
});
