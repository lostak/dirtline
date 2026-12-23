// A stand-in for WebRTC and the relay, driven by a fake clock, for the mesh tests.
//   rtcNet(): RTC class whose peer connections pair up through the offer/answer SDP text.
//     net.block(a, b)   those two riders can never connect (symmetric NAT, firewall)
//     net.lat           one-way delay on data channels (ms of the fake clock)
//     net.lossU         share of 'u' (unreliable) messages dropped
//     net.freeze        nothing at all gets through open channels (a stalled link)
//     net.flush(now)    deliver everything due by `now`
//     net.cut(a, b)     the link between two riders drops (channels close)
//   relayHub(): the room on the relay. Counts what the free plan would bill: each broadcast once
//     plus once per receiver. hub.lat delays delivery; hub.down(ids) takes riders' relay away.
export function rtcNet() {
  const net = { pcs: [], blocked: new Set(), lat: 0, lossU: 0, freeze: false, queue: [], now: 0, rng: mulberry(7), made: 0 };
  const key = (a, b) => [a, b].sort().join('|');
  net.block = (a, b) => net.blocked.add(key(a, b));
  net.deliver = (ch, data) => {
    if (net.freeze) return;
    if (ch.label === 'u' && net.lossU && net.rng() < net.lossU) return;
    net.queue.push({ at: net.now + net.lat, ch, data });
    if (!net.lat) net.flush(net.now);
  };
  net.flush = (now) => {
    net.now = now;
    for (;;) {
      const i = net.queue.findIndex((q) => q.at <= now);
      if (i < 0) break;
      const [q] = net.queue.splice(i, 1);
      if (q.ch.readyState === 'open' && q.ch.onmessage) q.ch.onmessage({ data: q.data });
    }
  };
  net.cut = (a, b) => {
    for (const pc of net.pcs) if (pc.owner === a && pc.peer && pc.peer.owner === b && pc.state !== 'closed') { pc.drop(); pc.peer.drop(); }
  };
  class Chan {
    constructor(label, pc) { this.label = label; this.pc = pc; this.readyState = 'connecting'; this.other = null; }
    send(d) { if (this.readyState !== 'open') throw new Error('not open'); net.deliver(this.other, d); }
    close() { if (this.readyState === 'closed') return; this.readyState = 'closed'; if (this.onclose) this.onclose(); if (this.other && this.other.readyState !== 'closed') this.other.close(); }
  }
  class RTC {
    constructor(cfg) { this.cfg = cfg; this.id = ++net.made; this.chans = []; this.state = 'new'; this.connectionState = 'new'; this.iceGatheringState = 'new'; this.owner = RTC.owner; net.pcs.push(this); }
    // sound: tracks added before the answer reach the other side when the call connects (voice)
    addTrack(track, stream) { (this.tracks ||= []).push([track, stream]); }
    createDataChannel(label) { const c = new Chan(label, this); this.chans.push(c); return c; }
    async createOffer() { return { type: 'offer', sdp: `fake ${this.id} ${this.owner}` }; }
    async createAnswer() { return { type: 'answer', sdp: `fake ${this.id} ${this.owner}` }; }
    async setLocalDescription(d) { this.localDescription = d; this.iceGatheringState = 'complete'; }
    async setRemoteDescription(d) {
      if (this.state === 'closed') throw new Error('closed');
      const [, id] = d.sdp.split(' ');
      const other = net.pcs.find((p) => p.id === Number(id));
      this.remote = other;
      if (d.type !== 'answer' || !other) return;
      // the offerer has the answer: connect, unless these two can never reach each other
      if (net.blocked.has(key(this.owner, other.owner))) return;
      this.peer = other; other.peer = this;
      for (const c of this.chans) {
        const o = new Chan(c.label, other); o.other = c; c.other = o; other.chans.push(o);
        if (other.ondatachannel) other.ondatachannel({ channel: o });
      }
      for (const [x, y] of [[this, other], [other, this]]) for (const [track, stream] of x.tracks || []) if (y.ontrack) y.ontrack({ track, streams: [stream] });
      for (const pc of [this, other]) { pc.connectionState = 'connected'; if (pc.onconnectionstatechange) pc.onconnectionstatechange(); }
      for (const c of [...this.chans, ...other.chans]) { c.readyState = 'open'; if (c.onopen) c.onopen(); }
    }
    drop() { if (this.state === 'closed') return; this.connectionState = 'failed'; for (const c of this.chans) c.close(); if (this.onconnectionstatechange) this.onconnectionstatechange(); }
    close() { this.state = 'closed'; this.connectionState = 'closed'; for (const c of this.chans) c.close(); }
  }
  RTC.owner = null;
  net.RTC = RTC;
  // each rider's transport needs to know whose connections it makes (so block() can find them)
  net.rtcFor = (owner) => function OwnedRTC(cfg) { RTC.owner = owner; const pc = new RTC(cfg); RTC.owner = null; return pc; };
  return net;
}

export function relayHub() {
  const hub = { members: new Map(), billed: 0, sends: 0, lat: 0, queue: [], now: 0, rtc: 0, gone: new Set() };
  hub.make = () => {
    const t = { kind: 'test', handlers: [], peerHandlers: [], statusHandlers: [] };
    t.join = async (room, me) => { t.me = me; hub.members.set(me.id, t); hub.emitAll(); };
    t.emitPeers = () => { if (hub.gone.has(t.me.id)) return; const list = [...hub.members.values()].filter((m) => m !== t && !hub.gone.has(m.me.id)).map((m) => m.me); for (const h of t.peerHandlers) h(list); };
    t.send = (msg) => {
      if (hub.gone.has(t.me.id)) return;
      const m = { ...msg, from: t.me.id };
      hub.sends++;
      if (m.type === 'rtc') hub.rtc++;
      const rx = [...hub.members.values()].filter((o) => o !== t && !hub.gone.has(o.me.id));
      hub.billed += 1 + rx.length;
      for (const o of rx) {
        if (m.to && m.to !== o.me.id) continue;
        hub.queue.push({ at: hub.now + hub.lat, o, m });
      }
      if (!hub.lat) hub.flush(hub.now);
    };
    t.onMessage = (fn) => t.handlers.push(fn); t.onPeers = (fn) => t.peerHandlers.push(fn); t.onStatus = (fn) => t.statusHandlers.push(fn);
    t.leave = () => { hub.members.delete(t.me.id); hub.emitAll(); };
    t.setStatus = (s) => { for (const h of t.statusHandlers) h(s); };
    return t;
  };
  hub.emitAll = () => { for (const m of hub.members.values()) m.emitPeers(); };
  hub.flush = (now) => {
    hub.now = now;
    for (;;) {
      const i = hub.queue.findIndex((q) => q.at <= now);
      if (i < 0) break;
      const [q] = hub.queue.splice(i, 1);
      if (hub.members.has(q.o.me.id) && !hub.gone.has(q.o.me.id)) for (const h of q.o.handlers) h(q.m, q.m.from);
    }
  };
  // these riders lose the relay (their socket dropped): they hear nothing, and the others' presence
  // lists show them gone; their own list goes empty
  hub.down = (ids) => {
    for (const id of ids) { hub.gone.add(id); const t = hub.members.get(id); t.setStatus('reconnecting'); for (const h of t.peerHandlers) h([]); }
    hub.emitAll();
  };
  hub.up = (ids) => { for (const id of ids) { hub.gone.delete(id); hub.members.get(id).setStatus('live'); } hub.emitAll(); };
  return hub;
}

function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
