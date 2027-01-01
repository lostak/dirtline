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
    weather: false,      // Open-Meteo's free service is not for sites with ads: Live light is the sun and moon there, no weather
    ctrl: false,         // Ctrl doesn't tuck too: with W, the pedal key, it closes the browser's tab (their guide: no Ctrl + W). F does
    lines: 600000,       // characters of ridden lines kept (src/runs.js LINES): all saves together have to fit the portal's 1 MB cloud save
    voice: false,        // no microphones: what is said can't be moderated, and the portal's players start at 13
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

// Cloud save (the portal's Data module, for signed-in players): these keys follow the player between devices.
// Settings and progress (levels, medals, garage, dailies) first; personal bests with their ghosts while room is left.
// Not the device id, the test switches or the session. The module keeps ~1 MB and can't list its keys, so an index
// key says which ones it holds (the same scheme as Kickline's src/crazysdk.js).
export const SAVE = { LIMIT: 1000000, INDEX: 'dirtline:keys', CORE: ['dirtline:settings', 'dirtline:progress'], BEST: 'dirtline:best:' };
// a portal account name as a rider name (letters, digits, space, _ and -; 3 to 16 long), or null
export function portalName(n) {
  const v = String(n || '').replace(/[^A-Za-z0-9_ -]/g, '').trim().slice(0, 16).trim();
  return v.length >= 3 ? v : null;
}
export const isSaveKey = (k) => typeof k === 'string' && (SAVE.CORE.includes(k) || k.startsWith(SAVE.BEST));

export class PortalSdk {
  // sdk: the portal's SDK object (window.CrazyGames.SDK) or null; now: clock (ms)
  constructor(sdk = null, { now = () => Date.now(), cooldown = ADS.COOLDOWN } = {}) {
    this.sdk = sdk; this.now = now; this.cooldown = cooldown;
    this.ready = false; this.isPlaying = false; this.isLoading = false; this.inAd = false;
    this.lastAd = -Infinity; this.lastHappy = -Infinity; this.listeners = [];
    this.saved = new Map(); this.full = false;   // cloud save: key -> size held there; a key didn't fit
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
  // the portal's "no chat" setting: the set phrases go too
  get chatOff() { try { return !!(this.ready && this.sdk.game.settings && this.sdk.game.settings.disableChat); } catch { return false; } }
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
  // the portal's link into the game: a crew code, or any query params (a challenge, a daily)
  inviteLink(params) {
    const p = typeof params === 'string' ? { crew: params } : Object.fromEntries(Object.entries(params || {}).map(([k, v]) => [k, String(v)]));
    let out = '';
    this.call((s) => { out = s.game.inviteLink(p) || ''; });
    return typeof out === 'string' ? out : '';
  }
  // the player's portal account name, or null (not signed in, no account system, any failure)
  async username() {
    if (!this.ready || !this.sdk.user) return null;
    try {
      if (this.sdk.user.isUserAccountAvailable === false) return null;
      const u = await this.sdk.user.getUser();
      return (u && typeof u.username === 'string' && u.username) || null;
    } catch { return null; }
  }

  // a guest who logs in while playing (logging out reloads the page)
  onAuth(fn) { this.call((s) => { if (s.user && s.user.addAuthListener) s.user.addAuthListener(fn); }); }

  // ---- cloud save ----
  // Once, before the game reads its saves: the cloud copy wins (a returning player on a new device gets their
  // progress); on a first launch the local saves go up. Then every write to a save key goes to the cloud too.
  // Returns keys brought down (> 0), sent up (< 0), or 0 (no cloud save here).
  mirror(storage) {
    const D = this.ready && this.sdk.data;
    if (!D || !storage) return 0;
    let moved = 0, idx = null;
    try { idx = JSON.parse(D.getItem(SAVE.INDEX) || 'null'); } catch { idx = null; }
    if (Array.isArray(idx)) {
      for (const k of idx) {
        if (!isSaveKey(k)) continue;
        let v = null; try { v = D.getItem(k); } catch { /* skip */ }
        if (v == null) continue;
        try { storage.setItem(k, v); moved++; } catch { /* storage off */ }
        this.saved.set(k, k.length + v.length);
      }
    } else {
      const keys = [];
      for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (isSaveKey(k)) keys.push(k); }
      keys.sort((a, b) => (SAVE.CORE.includes(b) ? 1 : 0) - (SAVE.CORE.includes(a) ? 1 : 0));   // core first
      for (const k of keys) if (this.put(k, storage.getItem(k))) moved--;
      this.writeIndex();
    }
    this.watch(storage);
    return moved;
  }
  // later writes to save keys go to the cloud as well (Storage methods live on its prototype; assigning
  // storage.setItem would store an item called "setItem")
  watch(storage) {
    const proto = Object.getPrototypeOf(storage);
    if (!proto) return;
    let map = Object.prototype.hasOwnProperty.call(proto, '__dlMirror') ? proto.__dlMirror : null;
    if (!map) {
      map = new WeakMap();
      const set = proto.setItem, rm = proto.removeItem;
      Object.defineProperty(proto, '__dlMirror', { value: map });
      proto.setItem = function (k, v) { set.call(this, k, v); const m = map.get(this); if (m && isSaveKey(k)) m.put(String(k), String(v), true); };
      proto.removeItem = function (k) { rm.call(this, k); const m = map.get(this); if (m && isSaveKey(k)) m.drop(String(k)); };
    }
    map.set(storage, this);
  }
  used() { let n = 0; for (const v of this.saved.values()) n += v; return n; }
  put(k, v, index = false) {
    const D = this.ready && this.sdk.data; if (!D || v == null) return false;
    const size = k.length + v.length, had = this.saved.has(k);
    if (this.used() - (this.saved.get(k) || 0) + size > SAVE.LIMIT) { this.full = true; return false; }
    try { D.setItem(k, v); } catch { return false; }
    this.saved.set(k, size);
    if (index && !had) this.writeIndex();
    return true;
  }
  drop(k) {
    const D = this.ready && this.sdk.data; if (!D || !this.saved.has(k)) return;
    try { D.removeItem(k); } catch { /* gone anyway */ }
    this.saved.delete(k); this.writeIndex();
  }
  writeIndex() { try { this.sdk.data.setItem(SAVE.INDEX, JSON.stringify([...this.saved.keys()])); } catch { /* best effort */ } }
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
