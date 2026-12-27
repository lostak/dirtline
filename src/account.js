// Accounts: "Continue with Google" through Supabase Auth. Signing in keeps progress, gear and the rider name
// on every device and moves this browser's leaderboard times onto the account. Everything still works
// signed out. The button appears by itself once Google is switched on in the Supabase project.
import { cleanYou } from './person.js';
import { cleanBike } from './bikes.js';
import { supabaseClient } from './net/client.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY, deviceId, NAME_RE } from './online.js';

export async function googleEnabled(fetchFn = fetch) {
  if (!SUPABASE_URL) return false;
  try {
    const r = await fetchFn(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_ANON_KEY } });
    if (!r.ok) return false;
    const j = await r.json();
    return !!(j.external && j.external.google);
  } catch { return false; }
}

export class Account {
  // h: { progress, settings, saveSettings, onChange(), more: { key: a book with out() and take(what came) }, kept beside the progress }
  constructor(h) { this.h = h; this.user = null; this.google = false; this.syncing = null; this.lastSync = 0; }
  async init() {
    this.google = await googleEnabled();
    // a session can exist from an earlier sign-in even if the button isn't shown
    const hasSession = Object.keys(localStorage).some((k) => /^sb-.*-auth-token$/.test(k)) || /access_token=|[?&]code=/.test(location.href);
    if (!this.google && !hasSession) { this.h.onChange(); return this; }
    try {
      this.client = await supabaseClient();
      const { data } = await this.client.auth.getSession();
      this.user = data.session ? data.session.user : null;
      this.client.auth.onAuthStateChange((ev, sess) => {
        const was = this.user && this.user.id;
        this.user = sess ? sess.user : null;
        if (this.user && this.user.id !== was) this.signedIn();
        this.h.onChange();
      });
      if (this.user) this.signedIn();
    } catch { /* offline: stay signed out */ }
    this.h.onChange();
    return this;
  }
  get name() { const m = (this.user && this.user.user_metadata) || {}; return m.full_name || m.name || 'your Google account'; }
  async signIn() {
    if (!this.client) this.client = await supabaseClient();
    const back = location.href.split('#')[0];
    const { error } = await this.client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back } });
    if (error) throw error;
  }
  async signOut() { if (this.client) await this.client.auth.signOut(); this.user = null; this.h.onChange(); }

  async signedIn() {
    // this browser's anonymous leaderboard times join the account
    try { await this.client.rpc('dirtline_claim_device', { p_device: deviceId() }); } catch { /* try next time */ }
    const got = await this.sync(true);
    if (this.h.award) this.h.award(got);
    if (this.h.onSynced) this.h.onSynced();
  }
  // Pull the account copy, merge it into this browser's, push the result. Returns new unlocks from the merge.
  async sync(pull = false) {
    if (!this.user || !this.client) return [];
    if (this.syncing) return this.syncing;
    const p = this.h.progress, s = this.h.settings;
    this.syncing = (async () => {
      let got = [];
      if (pull) {
        const { data } = await this.client.from('dirtline_profiles').select('rider, gear, progress').eq('user_id', this.user.id).maybeSingle();
        if (data) {
          got = p.merge(data.progress); for (const [k, b] of Object.entries(this.h.more || {})) b.take(data.progress && data.progress[k]);
          if (data.rider && NAME_RE.test(data.rider)) s.rider = data.rider;
          for (const [k, v] of Object.entries(data.gear || {})) if (p.has(k, v)) s[k] = v; else if (k === 'you') s.you = cleanYou(v); else if (k === 'bike') s.bike = cleanBike(v);
          this.h.saveSettings(); p.save(true);
        }
      }
      const row = { user_id: this.user.id, rider: NAME_RE.test(s.rider) ? s.rider : null, gear: { frame: s.frame, jersey: s.jersey, helmet: s.helmet, rims: s.rims, you: cleanYou(s.you), bike: cleanBike(s.bike) }, progress: { ...p.toJSON(), ...Object.fromEntries(Object.entries(this.h.more || {}).map(([k, b]) => [k, b.out()])) }, updated_at: new Date().toISOString() };
      const { error } = await this.client.from('dirtline_profiles').upsert(row);
      if (!error) this.lastSync = Date.now();
      return got;
    })();
    try { return await this.syncing; } catch { return []; } finally { this.syncing = null; }
  }
  // call now and then: pushes when there's something new, at most once a minute
  tick(now = Date.now()) { if (this.user && now - this.lastSync > 60000 && this.h.progress.updated > this.lastSync) this.sync(false); }
}
