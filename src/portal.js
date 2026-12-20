// Game portals (CrazyGames first). A portal build is the same game with a profile switched on: it lands the player
// straight on a trail, keeps to data sources that are fine for commercial use (no public Overpass or Nominatim
// servers, no Esri imagery), offers no outside sign-in (portals allow only their own accounts), registers no service
// worker (the portal hosts the files), and talks to the portal's SDK: gameplay start/stop, loading, ads at natural
// breaks only, mute when the portal says so, and crew invites as portal room links.
// The profile comes from the build (<meta name="dirtline-portal" content="crazygames">) or ?portal=crazygames.
// PortalSdk wraps the SDK so a slow, blocked (ad blockers) or missing SDK never stalls or breaks the game. Pure (tested
// with a fake SDK).

export const PORTALS = {
  crazygames: {
    name: 'CrazyGames',
    sdk: 'https://sdk.crazygames.com/crazygames-sdk-v3.js',
    global: () => (typeof window !== 'undefined' && window.CrazyGames && window.CrazyGames.SDK) || null,
    land: true,          // straight into a ride (no globe first)
    overpass: false,     // public Overpass servers: off (baked spots + OpenFreeMap tiles instead)
    search: false,       // Nominatim place search: off (our own spot and resort index only)
    google: false,       // outside sign-in: not allowed on the portal
    sw: false,           // the portal serves the files; no service worker of ours
    imagery: 'open',     // commercially clean imagery (src/loader.js IMAGERY.open)
  },
};

// the portal profile in force, or null for the game's own site
export function portalOf(search = '', meta = null) {
  let id = '';
  try { id = new URLSearchParams(search).get('portal') || ''; } catch { /* no query */ }
  if (!id && meta) id = meta;
  id = String(id).toLowerCase();
  return PORTALS[id] ? { id, ...PORTALS[id] } : null;
}
export function portalFromPage(win = typeof window !== 'undefined' ? window : null) {
  if (!win) return null;
  const m = win.document && win.document.querySelector && win.document.querySelector('meta[name="dirtline-portal"]');
  return portalOf(win.location ? win.location.search : '', m ? m.getAttribute('content') : null);
}

export const ADS = { COOLDOWN: 180000, INIT_MS: 3000, HAPPY_GAP: 60000 };

export class PortalSdk {
  // sdk: the portal's SDK object (window.CrazyGames.SDK) or null; now: clock (ms)
  constructor(sdk = null, { now = () => Date.now(), cooldown = ADS.COOLDOWN } = {}) {
    this.sdk = sdk; this.now = now; this.cooldown = cooldown;
    this.ready = false; this.isPlaying = false; this.isLoading = false; this.inAd = false;
    this.lastAd = -Infinity; this.lastHappy = -Infinity; this.listeners = [];
  }
  // resolves to whether the SDK is usable; never waits more than ms
  async init(ms = ADS.INIT_MS) {
    if (!this.sdk || typeof this.sdk.init !== 'function') return false;
    let timer;
    try {
      await Promise.race([this.sdk.init(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('sdk timeout')), ms); })]);
    } catch { return false; } finally { clearTimeout(timer); }
    const env = this.sdk.environment;
    this.ready = env === 'crazygames' || env === 'local';
    if (this.ready) {
      try { this.sdk.game.addSettingsChangeListener((s) => { for (const f of this.listeners) f(s); }); } catch { /* older SDK */ }
    }
    return this.ready;
  }
  call(fn) { if (!this.ready) return false; try { fn(this.sdk); return true; } catch { return false; } }
  // gameplay: told only on a change (the portal counts sessions from these)
  set playing(on) {
    on = !!on && !this.inAd;
    if (on === this.isPlaying || !this.ready) return;
    this.isPlaying = on;
    this.call((s) => (on ? s.game.gameplayStart() : s.game.gameplayStop()));
  }
  get playing() { return this.isPlaying; }
  set loading(on) {
    on = !!on;
    if (on === this.isLoading || !this.ready) return;
    this.isLoading = on;
    this.call((s) => (on ? s.game.loadingStart() : s.game.loadingStop()));
  }
  // a moment of joy (a medal, a personal best): at most one a minute
  happy() {
    const t = this.now();
    if (t - this.lastHappy < ADS.HAPPY_GAP) return false;
    if (this.call((s) => s.game.happytime())) { this.lastHappy = t; return true; }
    return false;
  }
  get muted() { try { return !!(this.ready && this.sdk.game.settings && this.sdk.game.settings.muteAudio); } catch { return false; } }
  onSettings(fn) { this.listeners.push(fn); }
  // a midgame ad at a natural break: pause() when it starts, resume() when it ends or fails. Resolves to whether one
  // played. Not more often than the cooldown, never while one is showing.
  midgame({ pause = () => {}, resume = () => {} } = {}) {
    const t = this.now();
    if (!this.ready || this.inAd || t - this.lastAd < this.cooldown) return Promise.resolve(false);
    this.lastAd = t;
    return new Promise((done) => {
      let started = false, over = false;
      const end = (ok) => { if (over) return; over = true; this.inAd = false; if (started) resume(); done(ok); };
      const ok = this.call((s) => s.ad.requestAd('midgame', {
        adStarted: () => { started = true; this.inAd = true; if (this.isPlaying) { this.isPlaying = false; this.call((x) => x.game.gameplayStop()); } pause(); },
        adFinished: () => end(true),
        adError: () => end(false),
      }));
      if (!ok) end(false);
    });
  }
  // crews: a joinable portal room for a crew code, the room left, and a crew code the player was invited to
  room(code) {
    if (code) this.call((s) => s.game.updateRoom({ roomId: code, isJoinable: true, inviteParams: { crew: code } }));
    else this.call((s) => s.game.leftRoom());
  }
  invitedCrew() {
    if (!this.ready) return '';
    try { const p = this.sdk.game.inviteParams; return p && p.crew ? String(p.crew).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) : ''; } catch { return ''; }
  }
  inviteLink(code) {
    let out = '';
    this.call((s) => { out = s.game.inviteLink({ crew: code }) || ''; });
    return out;
  }
}

// load the portal's SDK script (resolves either way; a blocked script leaves the game on its own)
export function loadSdk(portal, doc = typeof document !== 'undefined' ? document : null, ms = ADS.INIT_MS) {
  if (!portal || !doc) return Promise.resolve(null);
  if (portal.global()) return Promise.resolve(portal.global());
  return new Promise((ok) => {
    const s = doc.createElement('script'); s.src = portal.sdk; s.async = true;
    const timer = setTimeout(() => ok(portal.global()), ms);
    s.onload = () => { clearTimeout(timer); ok(portal.global()); };
    s.onerror = () => { clearTimeout(timer); ok(null); };
    doc.head.appendChild(s);
  });
}
