// Transports carry crew messages. All share one shape:
//   join(room, me, { listen }) → Promise; send(msg); update(me); onMessage(fn(msg, from)); onPeers(fn(list)); leave()
//   listen(on): a listen-only member hears the room's messages and who's there but isn't listed itself
//   (used for neighbouring map cells); onStatus(fn('live' | 'reconnecting')) where the network can drop.
// LocalTransport works between tabs of one browser (BroadcastChannel): used by tests and when offline.
// SupabaseTransport uses Supabase Realtime (presence for who's here, broadcast for messages).
// Same shape as Kickline's crew transport, so the two games stay easy to keep in step.

// GONE_MS: silent for so long, a tab has gone without a word (one that closes says so). One still loading on a slow machine can stand
// still for six seconds: at five it was dropped and taken up again
export const BEAT_MS = 1500, GONE_MS = 15000;
export class LocalTransport {
  constructor() { this.kind = 'local'; this.handlers = []; this.peerHandlers = []; this.peers = new Map(); this.ch = null; }
  async join(room, me, o = {}) {
    this.me = me; this.listening = !!o.listen;
    this.ch = new BroadcastChannel('dirtline-' + room);
    this.ch.onmessage = (e) => this.receive(e.data);
    if (!this.listening) this.post({ type: 'hello', me });
    this.pulseAt = performance.now(); this.beat = setInterval(() => this.pulse(), BEAT_MS);
  }
  // A tab that stood still itself (a long load, a busy machine) has its friends' messages waiting unread: their silence is
  // ours, so nobody is dropped until the next beat, when they have been read
  pulse(now = performance.now()) {
    const stalled = now - this.pulseAt > BEAT_MS * 2; this.pulseAt = now;
    if (!this.listening) this.post({ type: 'hello', me: this.me, quiet: true });
    if (!stalled) this.reap();
  }
  listen(on) { if (on === this.listening) return; this.listening = on; this.post(on ? { type: 'bye' } : { type: 'hello', me: this.me }); }
  post(msg) { if (this.ch) this.ch.postMessage({ ...msg, from: this.me.id }); }
  send(msg) { this.post(msg); }
  update(me) { this.me = me; this.post({ type: 'hello', me, quiet: true }); }
  receive(m) {
    if (!m || m.from === this.me.id) return;
    if (m.to && m.to !== this.me.id) return;
    if (m.type === 'hello' || m.type === 'bye') {
      const had = this.peers.has(m.from);
      if (m.type === 'bye') this.peers.delete(m.from);
      else { this.peers.set(m.from, { ...m.me, seen: performance.now() }); if (!had && !m.quiet && !this.listening) this.post({ type: 'hello', me: this.me, to: m.from }); }
      this.emitPeers();
      return;
    }
    const p = this.peers.get(m.from); if (p) p.seen = performance.now();
    for (const h of this.handlers) h(m, m.from);
  }
  reap() { let ch = false; for (const [id, p] of this.peers) if (performance.now() - p.seen > GONE_MS) { this.peers.delete(id); ch = true; } if (ch) this.emitPeers(); }
  emitPeers() { const list = [...this.peers.values()]; for (const h of this.peerHandlers) h(list); }
  onMessage(fn) { this.handlers.push(fn); }
  onPeers(fn) { this.peerHandlers.push(fn); }
  leave() { if (!this.listening) this.post({ type: 'bye' }); clearInterval(this.beat); if (this.ch) this.ch.close(); this.ch = null; this.peers.clear(); }
}

export const TRACK_CHECK_MS = 4000;   // after a track, look for ourselves in the presence list this long later

export class SupabaseTransport {
  constructor(client) { this.kind = 'online'; this.client = client; this.handlers = []; this.peerHandlers = []; this.statusHandlers = []; }
  async join(room, me, o = {}) {
    this.me = me; this.listening = !!o.listen;
    const ch = this.ch = this.client.channel('dirtline:' + room, { config: { presence: { key: me.id }, broadcast: { self: false } } });
    ch.on('broadcast', { event: 'm' }, ({ payload }) => { if (payload && (!payload.to || payload.to === me.id)) for (const h of this.handlers) h(payload, payload.from); });
    ch.on('presence', { event: 'sync' }, () => {
      const st = ch.presenceState();
      const list = Object.values(st).map((v) => v[v.length - 1]).filter((p) => p && p.id !== me.id);
      for (const h of this.peerHandlers) h(list);
    });
    // The library rejoins by itself after a drop and calls back SUBSCRIBED again: track again then
    // (presence is per connection) and report live; an error or close after joining means reconnecting.
    let joined = false;
    await new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('TIMED_OUT')), 12000);
      ch.subscribe((s) => {
        if (this.ch !== ch) return;                          // left already
        if (s === 'SUBSCRIBED') { clearTimeout(t); joined = true; if (!this.listening) this.track(); this.status('live'); res(); }
        else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') { if (joined) this.status('reconnecting'); else { clearTimeout(t); rej(new Error(s)); } }
      });
    });
  }
  status(s) { if (s !== this.st) { this.st = s; for (const h of this.statusHandlers) h(s); } }
  onStatus(fn) { this.statusHandlers.push(fn); }
  send(msg) { if (this.ch) this.ch.send({ type: 'broadcast', event: 'm', payload: { ...msg, from: this.me.id } }); }
  update(me) { this.me = me; if (this.ch && !this.listening) this.track(); }
  listen(on) {
    if (on === this.listening) return;
    this.listening = on;
    const ch = this.ch; if (!ch) return;
    if (on) { clearTimeout(this.checkT); Promise.resolve().then(() => ch.untrack()).catch(() => {}); } else this.track();
  }
  // Put us in the room's presence list, and make sure it took: our own entry shows up in the channel's
  // presence state once the server has it. Seen live: a rider's track was silently lost, so the others
  // only knew them from their states. If we're still missing after a few seconds, track again
  // (backing off to 30 s). this.tracks counts attempts, this.trackRes is the server's last answer.
  track() {
    const ch = this.ch; if (!ch || this.listening) return;
    this.tracks = (this.tracks || 0) + 1;
    let r; try { r = ch.track(this.me); } catch (e) { r = Promise.reject(e); }
    Promise.resolve(r).then((v) => { this.trackRes = v; }, (e) => { this.trackRes = `error: ${e && e.message}`; });
    clearTimeout(this.checkT);
    const wait = Math.min(30000, TRACK_CHECK_MS * 2 ** Math.min(4, (this.retracks || 0)));
    this.checkT = setTimeout(() => this.checkListed(), wait);
    if (this.checkT && this.checkT.unref) this.checkT.unref();
  }
  listed() { const ch = this.ch; try { return !!(ch && this.me && ch.presenceState()[this.me.id]); } catch { return false; } }
  checkListed() {
    if (!this.ch || this.listening || this.st === 'reconnecting') return;
    if (this.listed()) { this.retracks = 0; return; }
    this.retracks = (this.retracks || 0) + 1;
    this.track();
  }
  onMessage(fn) { this.handlers.push(fn); }
  onPeers(fn) { this.peerHandlers.push(fn); }
  leave() { clearTimeout(this.checkT); if (this.ch) { const ch = this.ch; this.ch = null; Promise.resolve().then(() => ch.untrack()).catch(() => {}); Promise.resolve(this.client.removeChannel(ch)).catch(() => {}); } }
}
