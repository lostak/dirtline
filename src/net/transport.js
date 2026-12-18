// Transports carry crew messages. All share one shape:
//   join(room, me) → Promise; send(msg); update(me); onMessage(fn(msg, from)); onPeers(fn(list)); leave()
// LocalTransport works between tabs of one browser (BroadcastChannel): used by tests and when offline.
// SupabaseTransport uses Supabase Realtime (presence for who's here, broadcast for messages).
// Same shape as Kickline's crew transport, so the two games stay easy to keep in step.

export class LocalTransport {
  constructor() { this.kind = 'local'; this.handlers = []; this.peerHandlers = []; this.peers = new Map(); this.ch = null; }
  async join(room, me) {
    this.me = me;
    this.ch = new BroadcastChannel('dirtline-' + room);
    this.ch.onmessage = (e) => this.receive(e.data);
    this.post({ type: 'hello', me });
    this.beat = setInterval(() => { this.post({ type: 'hello', me: this.me, quiet: true }); this.reap(); }, 1500);
  }
  post(msg) { if (this.ch) this.ch.postMessage({ ...msg, from: this.me.id }); }
  send(msg) { this.post(msg); }
  update(me) { this.me = me; this.post({ type: 'hello', me, quiet: true }); }
  receive(m) {
    if (!m || m.from === this.me.id) return;
    if (m.to && m.to !== this.me.id) return;
    if (m.type === 'hello' || m.type === 'bye') {
      const had = this.peers.has(m.from);
      if (m.type === 'bye') this.peers.delete(m.from);
      else { this.peers.set(m.from, { ...m.me, seen: performance.now() }); if (!had && !m.quiet) this.post({ type: 'hello', me: this.me, to: m.from }); }
      this.emitPeers();
      return;
    }
    const p = this.peers.get(m.from); if (p) p.seen = performance.now();
    for (const h of this.handlers) h(m, m.from);
  }
  reap() { let ch = false; for (const [id, p] of this.peers) if (performance.now() - p.seen > 5000) { this.peers.delete(id); ch = true; } if (ch) this.emitPeers(); }
  emitPeers() { const list = [...this.peers.values()]; for (const h of this.peerHandlers) h(list); }
  onMessage(fn) { this.handlers.push(fn); }
  onPeers(fn) { this.peerHandlers.push(fn); }
  leave() { this.post({ type: 'bye' }); clearInterval(this.beat); if (this.ch) this.ch.close(); this.ch = null; this.peers.clear(); }
}

export class SupabaseTransport {
  constructor(client) { this.kind = 'online'; this.client = client; this.handlers = []; this.peerHandlers = []; }
  async join(room, me) {
    this.me = me;
    this.ch = this.client.channel('dirtline:' + room, { config: { presence: { key: me.id }, broadcast: { self: false } } });
    this.ch.on('broadcast', { event: 'm' }, ({ payload }) => { if (payload && (!payload.to || payload.to === me.id)) for (const h of this.handlers) h(payload, payload.from); });
    this.ch.on('presence', { event: 'sync' }, () => {
      const st = this.ch.presenceState();
      const list = Object.values(st).map((v) => v[v.length - 1]).filter((p) => p && p.id !== me.id);
      for (const h of this.peerHandlers) h(list);
    });
    await new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('TIMED_OUT')), 12000);
      this.ch.subscribe((s) => { if (s === 'SUBSCRIBED') { clearTimeout(t); this.ch.track(this.me); res(); } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') { clearTimeout(t); rej(new Error(s)); } });
    });
  }
  send(msg) { if (this.ch) this.ch.send({ type: 'broadcast', event: 'm', payload: { ...msg, from: this.me.id } }); }
  update(me) { this.me = me; if (this.ch) this.ch.track(me); }
  onMessage(fn) { this.handlers.push(fn); }
  onPeers(fn) { this.peerHandlers.push(fn); }
  leave() { if (this.ch) { const ch = this.ch; this.ch = null; Promise.resolve().then(() => ch.untrack()).catch(() => {}); Promise.resolve(this.client.removeChannel(ch)).catch(() => {}); } }
}
