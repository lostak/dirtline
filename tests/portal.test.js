// Game portals (src/portal.js): the profile, and the SDK wrapper's promises: gameplay and loading told once per
// change, ads only at breaks and not too often (the game paused and muted while one plays), crew rooms, and a slow
// or blocked SDK never holding the game up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { portalOf, PortalSdk, PORTALS, ADS, loadSdk } from '../src/portal.js';
import { rude, cleanName, cleanMap, cleanIn, filterWords } from '../src/wordfilter.js';
import { riderName as GUEST } from '../src/online.js';
import { helpRows } from '../src/controls.js';
import { portalHtml, readable } from '../scripts/portal-build.mjs';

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
  const mirror = main.indexOf('portalSdk.mirror(localStorage)'), reads = main.indexOf("localStorage.getItem('dirtline:settings')"), prog = main.indexOf('new Progress(');
  assert.ok(mirror > 0 && mirror < reads && mirror < prog, 'the cloud save comes down before settings and progress are read');
  assert.ok(main.includes('named(); portalSdk.onAuth(named);'), 'the portal account name, on every start and when a guest logs in');
});

test('portal build: baked photos ship as data/imagery; the first download counts the heaviest spot\'s photos', async () => {
  const { initialFiles, buildPortal, absolutePaths, portalHtml } = await import('../scripts/portal-build.mjs');
  const files = ['index.html', 'src/main.js', 'vendor/three.module.min.js', 'vendor/maplibre-gl.js', 'data/trails/a.json', 'data/trails/b.json',
    'data/imagery/index.json', 'data/imagery/a-far.jpg', 'data/imagery/a-mid.jpg', 'data/imagery/b-far.jpg', 'data/imagery/b-mid.jpg', 'data/imagery/b-near.jpg'];
  const sizes = { 'data/trails/a.json': 9, 'data/trails/b.json': 5, 'data/imagery/a-far.jpg': 900, 'data/imagery/a-mid.jpg': 300, 'data/imagery/b-far.jpg': 500, 'data/imagery/b-mid.jpg': 500, 'data/imagery/b-near.jpg': 500 };
  assert.deepEqual(initialFiles(files, sizes), ['index.html', 'src/main.js', 'vendor/three.module.min.js', 'data/trails/a.json', 'data/imagery/index.json', 'data/imagery/b-far.jpg', 'data/imagery/b-mid.jpg', 'data/imagery/b-near.jpg']);
  assert.deepEqual(absolutePaths('<script src="/x.js"></script><img src="data/a.png"><a href="https://x">'), ['/x.js']);
  assert.match(portalHtml('<head><title>x</title>', 'crazygames'), /<head>\n<meta name="dirtline-portal" content="crazygames">/);
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const dir = mkdtempSync(path.join(os.tmpdir(), 'dl-img-'));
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

// a Storage stand-in whose methods live on its prototype, like the browser's (the mirror patches the prototype)
class FakeStorage {
  constructor(init = {}) { this.m = new Map(Object.entries(init)); }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}
const fakeData = (init = {}) => { const m = new Map(Object.entries(init)); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

test('cloud save: a first launch sends the saves up (settings + progress first, within the size cap)', async () => {
  const { SAVE, isSaveKey } = await import('../src/portal.js');
  const { sdk } = fakeSdk(); sdk.data = fakeData();
  const p = new PortalSdk(sdk); await p.init();
  const big = 'x'.repeat(600000);
  const st = new FakeStorage({ 'dirtline:best:a:1': big, 'dirtline:device': 'd1', 'dirtline:settings': '{"rider":"Loamy"}', 'dirtline:best:b:2': big, 'dirtline:progress': '{"xp":5}', 'dirtline.sw': '1' });
  assert.equal(p.mirror(st), -3, 'settings, progress and one best (the second best would pass 1 MB)');
  assert.deepEqual(JSON.parse(sdk.data.m.get(SAVE.INDEX)), ['dirtline:settings', 'dirtline:progress', 'dirtline:best:a:1']);
  assert.ok(p.full); assert.ok(p.used() <= SAVE.LIMIT);
  assert.equal(sdk.data.m.has('dirtline:device'), false, 'the device id stays on the device');
  // later writes follow; other keys don't; a removed save leaves the cloud and the index
  st.setItem('dirtline:progress', '{"xp":9}'); st.setItem('dirtline:rt', 'local');
  assert.equal(sdk.data.m.get('dirtline:progress'), '{"xp":9}'); assert.equal(sdk.data.m.has('dirtline:rt'), false);
  st.removeItem('dirtline:best:a:1');
  assert.equal(sdk.data.m.has('dirtline:best:a:1'), false);
  assert.deepEqual(JSON.parse(sdk.data.m.get(SAVE.INDEX)), ['dirtline:settings', 'dirtline:progress']);
  st.setItem('dirtline:best:c:3', '{"time":61}');
  assert.deepEqual(JSON.parse(sdk.data.m.get(SAVE.INDEX)), ['dirtline:settings', 'dirtline:progress', 'dirtline:best:c:3'], 'a new best joins the index');
  assert.ok(isSaveKey('dirtline:best:x:y') && !isSaveKey('dirtline:device') && !isSaveKey('dirtline:renderEvery') && !isSaveKey(null));
});

test('cloud save: a returning player on a new device gets their saves (the cloud copy wins); off the portal nothing', async () => {
  const { SAVE } = await import('../src/portal.js');
  const { sdk } = fakeSdk();
  sdk.data = fakeData({ [SAVE.INDEX]: JSON.stringify(['dirtline:progress', 'dirtline:settings', 'evil:key']), 'dirtline:progress': '{"xp":120}', 'dirtline:settings': '{"rider":"Gnar"}', 'evil:key': 'x' });
  const p = new PortalSdk(sdk); await p.init();
  const st = new FakeStorage({ 'dirtline:progress': '{"xp":1}' });
  assert.equal(p.mirror(st), 2);
  assert.equal(st.getItem('dirtline:progress'), '{"xp":120}'); assert.equal(st.getItem('dirtline:settings'), '{"rider":"Gnar"}');
  assert.equal(st.getItem('evil:key'), null, 'only our save keys come down');
  assert.equal(new PortalSdk(null).mirror(new FakeStorage()), 0);
  const local = fakeSdk({ env: 'disabled' }); local.sdk.data = fakeData(); const q = new PortalSdk(local.sdk); await q.init();
  assert.equal(q.mirror(new FakeStorage({ 'dirtline:progress': '{}' })), 0, 'SDK not ready: no cloud save');
});

test('portal account name: used as the rider name when it fits the name rules; links carry any params', async () => {
  const { portalName } = await import('../src/portal.js');
  const { NAME_RE } = await import('../src/online.js');
  assert.equal(portalName('Shredder_99'), 'Shredder_99');
  assert.equal(portalName('Ünïcode Rider!!'), 'ncode Rider');
  assert.equal(portalName('averyveryverylongname123'), 'averyveryverylon');
  assert.equal(portalName('ab'), null); assert.equal(portalName(''), null); assert.equal(portalName(null), null);
  for (const n of ['Shredder_99', 'Ünïcode Rider!!', 'averyveryverylongname123']) assert.match(portalName(n), NAME_RE);
  const { sdk } = fakeSdk(); const p = new PortalSdk(sdk); await p.init();
  assert.equal(await p.username(), null, 'no user module');
  sdk.user = { isUserAccountAvailable: true, getUser: async () => ({ username: 'TrailCat' }) };
  assert.equal(await p.username(), 'TrailCat');
  sdk.user.getUser = async () => null; assert.equal(await p.username(), null, 'signed out');
  sdk.user.getUser = async () => { throw new Error('x'); }; assert.equal(await p.username(), null);
  sdk.user.isUserAccountAvailable = false; assert.equal(await p.username(), null);
  assert.equal(p.inviteLink('AB12CD'), 'https://www.crazygames.com/game/dirtline?crew=AB12CD');
  assert.equal(p.inviteLink({ at: '50.1,-122.9', n: 'Whistler Bike Park', d: '2026-12-18' }), 'https://www.crazygames.com/game/dirtline?at=50.1%2C-122.9&n=Whistler+Bike+Park&d=2026-12-18');
});

// ---- names and words from other players (src/wordfilter.js) ----
test('rude names are caught, also spelled round; names that only hold the letters are not', () => {
  const r13 = (s) => s.replace(/[a-z]/gi, (c) => String.fromCharCode((c.charCodeAt(0) - (c < 'a' ? 65 : 97) + 13) % 26 + (c < 'a' ? 65 : 97)));
  for (const n of ['ShpxLbh', 'fu1gurnq', 'n55ubyr', 's h p x', 'Ovt_Qvpx', 'o1gpu99', 'Shhhpx', 'AnmvObl', 'nff', 'XXX']) assert.equal(rude(r13(n)), true, n);
  for (const n of ['Class', 'Cockpit', 'Dickens', 'Scunthorpe', 'Peacock', 'Saltwater', 'Swank', 'Miyashita Park', 'Pakistan', 'PushIt', 'Shenanigans', 'Titan 717', '1.4666', 'Nigeria', '', null, undefined]) assert.equal(rude(n), false, String(n));
  for (let i = 0; i < 2000; i++) assert.equal(rude(GUEST()), false);
});
test('the filter: off it hands on the very same thing; on it cleans names and lines, and leaves the rest', () => {
  const bad = 'Fuvgurnq'.replace(/[a-z]/gi, (c) => String.fromCharCode((c.charCodeAt(0) - (c < 'a' ? 65 : 97) + 13) % 26 + (c < 'a' ? 65 : 97))), list = [{ id: 'a', name: bad, look: 'x' }, { id: 'b', name: 'Bo' }];
  filterWords(false); assert.equal(cleanIn(list), list); assert.equal(cleanName(bad), bad); assert.equal(cleanMap(bad), bad);
  filterWords(true);
  try {
    assert.deepEqual(cleanIn(list, 'Rider'), [{ id: 'a', name: 'Rider', look: 'x' }, { id: 'b', name: 'Bo' }]); assert.equal(list[0].name, bad, 'what came in is not written on');
    const m = { type: 'combo', text: 'Kickflip', pts: 100 }; assert.equal(cleanIn(m), m, 'nothing to clean: nothing copied');
    assert.deepEqual(cleanIn({ type: 'x', text: bad, players: [{ name: bad }] }, 'Rider'), { type: 'x', text: '***', players: [{ name: 'Rider' }] });
    assert.equal(cleanMap(`${bad} Trail`), 'S*** Trail'); assert.equal(cleanMap('Dyke Trail'), 'Dyke Trail'); assert.equal(cleanMap(''), '');
  } finally { filterWords(false); }
});

test('on a portal: no weather service, no microphones (nor help about them), the portal\'s "no chat" heard', async () => {
  const p = PORTALS.crazygames; assert.equal(p.weather, false); assert.equal(p.voice, false);
  for (const touch of [true, false]) { assert.ok(helpRows(touch).some((r) => /microphone/i.test(r.join()))); assert.ok(!helpRows(touch, true, { voice: false }).some((r) => /microphone|voice/i.test(r.join()))); }
  const keys = helpRows(false, true, { voice: false }).flat().join(' '); assert.ok(/\[\{F\}\] tuck/.test(keys) && !/Ctrl/.test(keys));
  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8'); assert.match(main, /function askWeather\([^\n]*\n\s*if \(PORTAL && !PORTAL\.weather\) return;/);
  assert.match(main, /tuck: k\('KeyF'\) \|\| touch\.tuck/, 'F tucks, Ctrl nowhere: Ctrl + W would close the tab');
  assert.equal(main.split('fetchWeather(').length, 2, 'the weather is asked for in one place only');
  const { sdk } = fakeSdk(), s = new PortalSdk(sdk); assert.equal(s.chatOff, false); await s.init(); sdk.game.settings.disableChat = true; assert.equal(s.chatOff, true);
});
test('a portal page: no text under 11 px, the privacy notice is in the build and linked while the game loads', async () => {
  assert.equal(readable('a{font-size:8px}b{font:700 10.5px/1.1 X}d{width:9px;font-size:12px}'), 'a{font-size:11px}b{font:700 11px/1.1 X}d{width:9px;font-size:12px}');
  const html = portalHtml(await readFile(new URL('../index.html', import.meta.url), 'utf8'), 'crazygames');
  assert.deepEqual([...html.matchAll(/font(?:-size)?:[^;{}"]*?(?<![\d.])(\d+(?:\.\d+)?)px/g)].filter((m) => Number(m[1]) < 11).map((m) => m[0]), []);
  assert.match(html.slice(html.indexOf('<div id="loading"'), html.indexOf('<div id="hud"')), /href="privacy\.html"/);
  const notice = await readFile(new URL('../privacy.html', import.meta.url), 'utf8'); for (const w of ['Supabase', 'IP', 'CrazyGames', 'issues']) assert.ok(notice.includes(w), w);
});

test('the packed build: only what it was packed into ships, the plan files stay as they are, and the page asks for the new files first', async () => {
  const { buildPortal, portalHtml } = await import('../scripts/portal-build.mjs'), { ASIS, PAGE, WORKERS, preload } = await import('../scripts/portal-bundle.mjs'), { PLANS } = await import('../src/plankeep.js');
  const { readFile, mkdtemp, rm } = await import('node:fs/promises'), { tmpdir } = await import('node:os'), { join } = await import('node:path'), root = new URL('..', import.meta.url).pathname, asked = [];
  // a stand-in for esbuild: one file an entry, and a shared one for the page
  const fake = { async build(o) {
    asked.push(o); const outputs = {}, outputFiles = o.entryPoints.map((e) => { const k = `src/${e.split('/src/')[1]}`; outputs[k] = { imports: o.splitting ? [{ path: 'src/part-A.js', kind: 'import-statement' }, { path: 'src/part-B.js', kind: 'dynamic-import' }, { path: '../vendor/three.module.min.js', kind: 'import-statement', external: true }] : [] }; return { path: join(root, k), text: `packed ${k}` }; });
    if (o.splitting) for (const k of ['src/part-A.js', 'src/part-B.js']) { outputs[k] = { imports: [] }; outputFiles.push({ path: join(root, k), text: k }); } return { outputFiles, metafile: { outputs } };
  } };
  const out = await mkdtemp(join(tmpdir(), 'pack-')), r = await buildPortal({ out, esbuild: fake, imagery: '/nonexistent' }), plain = await buildPortal({ write: false, imagery: '/nonexistent' });
  try {
    assert.equal(r.packed, PAGE.length + WORKERS.length + 2); assert.ok(r.ok && r.files < plain.files - 200 && r.initialMB < plain.initialMB); assert.equal(plain.packed, 0);
    assert.equal(await readFile(join(out, 'src/main.js'), 'utf8'), 'packed src/main.js'); await assert.rejects(readFile(join(out, 'src/world.js')));
    for (const f of PLANS.FILES) assert.equal(await readFile(join(out, `src/${f}.js`), 'utf8'), await readFile(join(root, `src/${f}.js`), 'utf8')); assert.equal(ASIS.length, PLANS.FILES.length);
    const html = await readFile(join(out, 'index.html'), 'utf8'); assert.deepEqual([...html.matchAll(/modulepreload" href="([^"]+)"/g)].map((m) => m[1]), ['vendor/three.module.min.js', 'src/headstart.js', 'src/part-A.js', 'src/main.js']);
    // names are kept (two functions of one text would share a graphics program), and every worker the page starts is one of those packed
    for (const o of asked) assert.ok(!o.minify && !o.minifyIdentifiers && o.minifyWhitespace); const page = await readFile(join(root, 'index.html'), 'utf8'); for (const [, w] of page.matchAll(/new Worker\('src\/([\w.]+)\.js'/g)) assert.ok(WORKERS.includes(w), w); for (const [, w] of page.matchAll(/<script type="module" src="src\/([\w.]+)\.js"/g)) assert.ok(PAGE.includes(w), w);
    assert.throws(() => preload('<head></head>', []), /no place/); assert.ok(portalHtml(html, 'crazygames').includes('part-A'));
  } finally { await rm(out, { recursive: true, force: true }); }
  // a module asks for its own address as if it were still where it was
  const load = {}; asked[0].plugins[0].setup({ onLoad: (_, f) => { load.f = f; } }); const c = await load.f({ path: join(root, 'src/net/client.js') }); assert.ok(c.contents.includes("new URL('../../vendor/supabase.js', new URL('./net/client.js', import.meta.url).href)")); assert.equal(await load.f({ path: join(root, 'vendor/three.module.min.js') }), null);
});
