// Peer-to-peer links between nearby riders (WebRTC data channels), with the relay (Supabase Realtime,
// or BroadcastChannel between tabs) as the fallback and the signalling path. Ported from Kickline's
// mesh (same file, same rules); in Dirtline the Crew feeds it (crew.js: Crew.mesh), because who's
// around comes from our room plus the neighbouring cells we listen to, and `want` picks which of them
// are close enough to be worth a direct link.
//
// Why: the free relay counts every broadcast once per receiver and has a monthly message quota, and it
// adds a hop. A direct link costs the relay nothing, carries 15 updates a second at a fraction of the
// delay (so other riders are drawn closer to where they really are), and keeps working while the relay
// reconnects.
//
// How it works:
//   - who's around still comes from the relay (presence / hello), fed in by the Crew
//   - for each pair, the rider with the lower id makes the offer (no glare); the offer and answer
//     go over the relay as one message each, with every ICE candidate already inside (no trickle:
//     2 relay messages per link instead of ~10)
//   - two data channels per link: 'u' unordered with no retransmits for rider states (a late state
//     is useless), 'r' reliable for everything else (combos, chat, reactions, jams)
//   - every message carries a number `n`, so a copy that arrives by both routes is used once
//   - a link that doesn't open, or drops, hands that rider back to the relay at once and is tried
//     again later (3 s after a drop; 15 s, 1 min, 3 min, then every 10 min for one that never opened)
//   - link quality: direct links ping once a second over 'u' (round trip + loss); relay links echo
//     each other's send time inside messages they were sending anyway (no extra relay traffic)
// Everything time-based runs off pump(), so tests can drive it with a fake clock and fake WebRTC.

export const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }];
export const GATHER_MS = 2500;       // wait at most this long for ICE candidates before sending the offer/answer
export const CONNECT_MS = 10000;     // a link not open by then is given up for now: the relay carries that rider
// A page held for seconds at a time (a map still loading) misses that with the friend's answer already
// waiting in line. That says nothing about whether the two can link, so up to SLOW_TRIES such dials are tried
// again after REDIAL_MS, each with CONNECT_MS longer, before the RETRY_MS schedule starts.
export const SLOW_TRIES = 2;
export const SLOW_SHARE = 0.75;      // "held": the page got its turn for less than this share of the wait
export const RETRY_MS = [15000, 60000, 180000, 600000];   // a link that never opened (strict NAT rarely changes)
export const REDIAL_MS = 3000;       // a link that worked and dropped: try again quickly
// Signalling goes over the relay, which bills every message once per rider in the room, and allows
// 100 a second for the whole project. So dialling is paced: one new dial per DIAL_GAP per rider, and
// the first dial to a newcomer waits a random 0..DIAL_SPREAD·(n+1) ms (so a room of riders who all see
// the same newcomer don't all offer in the same instant).
export const DIAL_GAP = 1000;
export const DIAL_SPREAD = 400;
export const PING_MS = 1000;
export const QUIET_MS = 3000;        // nothing over an open link for this long: use the relay until it speaks again
export const DOWN_MS = 4000;         // ICE 'disconnected' this long: the link is dropped and redialled
export const ECHO_MS = 2000;         // how often a relay message carries the echo table
export const LOSS_WINDOW = 10;       // pings counted for the loss figure
export const MESH_MAX = 7;           // direct links per rider (a full room of 8)
const PUMP_MS = 500;

// ---- link quality, as the UI shows it ----
// good: smooth; ok: fine for skating; weak: riders will look late or jumpy; bad: nothing arriving
export function linkTone({ route, rtt, loss = 0, stale = false } = {}) {
  if (stale) return 'bad';
  if (rtt == null) return route === 'direct' ? 'good' : 'ok';
  if (rtt < 90 && loss < 0.03) return 'good';
  if (rtt < 220 && loss < 0.1) return 'ok';
  return 'weak';
}
export function linkLabel(l = {}) {
  if (l.stale) return 'No signal';
  const base = l.route === 'direct' ? 'Direct' : l.linking ? 'Linking' : 'Relay';
  const parts = [base];
  if (l.rtt != null) parts.push(`${Math.round(l.rtt)} ms`);
  if (l.loss >= 0.05) parts.push(`${Math.round(l.loss * 100)}% lost`);
  return parts.join(' · ');
}
// one line for the whole room: what the status dot on the HUD says
export function roomTone(status, links) {
  if (status === 'reconnecting') return links.some((l) => l.route === 'direct') ? 'weak' : 'bad';
  if (status === 'offline') return 'bad';
  const tones = links.map((l) => linkTone(l));
  return tones.includes('bad') ? 'bad' : tones.includes('weak') ? 'weak' : tones.includes('ok') ? 'ok' : 'good';
}

// a few seconds of message numbers per sender: drops the second copy of anything
class Seen {
  constructor() { this.max = -1; this.set = new Set(); }
  fresh(n) {
    if (!Number.isFinite(n)) return true;            // an older build that doesn't number messages
    if (n <= this.max - 512 || this.set.has(n)) return false;
    this.set.add(n);
    if (n > this.max) this.max = n;
    if (this.set.size > 600) for (const v of this.set) { if (v <= this.max - 512) this.set.delete(v); }
    return true;
  }
}

export function gathered(pc, ms, timers) {
  return new Promise((res) => {
    if (pc.iceGatheringState === 'complete') return res();
    const done = () => { timers.clear(to); res(); };
    const to = timers.set(res, ms);
    const prev = pc.onicegatheringstatechange;
    pc.onicegatheringstatechange = (e) => { if (prev) prev(e); if (pc.iceGatheringState === 'complete') done(); };
  });
}

export class MeshTransport {
  constructor(base, opts = {}) {
    this.base = base; this.kind = base.kind;
    this.RTC = opts.RTC !== undefined ? opts.RTC : globalThis.RTCPeerConnection;
    this.ice = opts.ice || ICE;
    this.clock = opts.clock || (() => performance.now());
    this.timers = opts.timers || { set: (f, ms) => setTimeout(f, ms), clear: (h) => clearTimeout(h) };
    this.auto = opts.auto !== false;                  // run pump() on an interval (tests drive it by hand)
    this.rng = opts.rng || null;
    this.want = opts.want || null;   // want(id): dial this rider? (Dirtline: only riders within reach)
    this.handlers = []; this.peerHandlers = []; this.linkHandlers = []; this.statusHandlers = [];
    this.links = new Map();          // peer id → link
    this.presence = [];              // the relay's list of who's in the room
    this.info = new Map();           // peer id → their presence entry (kept while a direct link outlives the relay)
    this.seen = new Map();           // peer id → Seen
    this.relayIn = new Map();        // peer id → { c, at } their last relay send time, for the echo
    this.relayRtt = new Map();       // peer id → round trip over the relay (ms)
    this.n = 0; this.k = 0; this.lastEcho = -Infinity;
    this.status = 'live';
    base.onMessage((m, from) => this.fromRelay(m, from));
    base.onPeers((list) => this.relayPeersChanged(list));
    if (base.onStatus) base.onStatus((s) => this.setStatus(s));
  }
  get enabled() { return typeof this.RTC === 'function'; }

  async join(room, me) {
    this.me = me; this.room = room; this.joined = true;
    await this.base.join(room, me);
    if (this.auto) this.pumpT = setInterval(() => this.pump(), PUMP_MS);
  }
  leave() {
    this.joined = false;
    if (this.pumpT) clearInterval(this.pumpT);
    for (const l of this.links.values()) this.close(l);
    this.links.clear(); this.presence = []; this.info.clear();
    this.base.leave();
  }
  onMessage(fn) { this.handlers.push(fn); }
  onPeers(fn) { this.peerHandlers.push(fn); }
  onLinks(fn) { this.linkHandlers.push(fn); }
  onStatus(fn) { this.statusHandlers.push(fn); }
  setStatus(s) {
    if (s === this.status) return;
    this.status = s;
    for (const h of this.statusHandlers) h(s);
    if (s === 'live') this.relayPeersChanged(this.presence);   // presence while we were away may be stale
    else this.emitPeers();
  }

  // ---- sending ----
  usable(l) { return !!l && l.open && this.clock() - l.heard < QUIET_MS; }
  ids() { return [...this.info.keys()]; }
  // riders we can only reach over the relay right now
  relayPeers() { let n = 0; for (const id of this.info.keys()) if (!this.usable(this.links.get(id))) n++; return n; }
  direct() { return this.info.size > 0 && this.relayPeers() === 0; }
  // send(msg, { direct, relay }): both default true. direct: false skips the links (the caller knows
  // they had this recently); relay: false skips the relay (for riders who only have the relay, a
  // state sent too often would blow the budget, so the session paces that side separately).
  send(msg, opts = {}) {
    if (!this.joined) return;
    const m = { ...msg, n: ++this.n };
    const to = msg.to ? [msg.to] : this.ids();
    let needRelay = !to.length && !msg.to;                 // nobody here yet: the relay as before
    for (const id of to) {
      const l = this.links.get(id);
      if (this.usable(l)) { if (opts.direct !== false) this.sendLink(l, m); }
      else needRelay = true;
    }
    if (needRelay && opts.relay !== false) this.toRelay(m);
  }
  toRelay(m) {
    const now = this.clock();
    const out = { ...m, c: Math.round(now) };
    if (now - this.lastEcho >= ECHO_MS) {
      const ek = [];
      for (const [id, r] of this.relayIn) if (this.info.has(id) && now - r.at < 10000) ek.push([id, r.c, Math.round(now - r.at)]);
      if (ek.length) { out.ek = ek; this.lastEcho = now; }
    }
    this.base.send(out);
  }
  sendLink(l, m) {
    const ch = m.type === 's' || m.type === '_p' || m.type === '_q' ? l.u : l.r;
    try { if (ch && ch.readyState === 'open') ch.send(JSON.stringify(m)); } catch { /* closing: the next pump notices */ }
  }

  // ---- receiving ----
  deliver(m, from) {
    let s = this.seen.get(from);
    if (!s) { s = new Seen(); this.seen.set(from, s); }
    if (!s.fresh(m.n)) return;
    for (const h of this.handlers) h(m, from);
  }
  fromRelay(m, from) {
    if (!m || from === (this.me && this.me.id)) return;
    if (m.type === 'rtc') { this.signal(m, from); return; }
    // a rider state that also came (or will come) over our direct link: the link's copies are enough
    if (m.type === 's' && this.usable(this.links.get(from))) return;
    const now = this.clock();
    if (Number.isFinite(m.c)) this.relayIn.set(from, { c: m.c, at: now });
    if (Array.isArray(m.ek)) for (const e of m.ek) {
      if (Array.isArray(e) && e[0] === this.me.id && Number.isFinite(e[1]) && Number.isFinite(e[2])) {
        const rtt = now - e[1] - e[2];
        if (rtt >= 0 && rtt < 10000) { const o = this.relayRtt.get(from); this.relayRtt.set(from, o == null ? rtt : o + (rtt - o) * 0.3); this.emitLinks(); }
      }
    }
    this.deliver(m, from);
  }
  fromLink(l, data) {
    let m; try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== 'object') return;
    l.heard = this.clock();
    if (m.type === '_p') { this.sendLink(l, { type: '_q', s: m.s }); return; }
    if (m.type === '_q') { this.pong(l, m.s); return; }
    this.deliver(m, l.id);              // `from` is who the link goes to: a message can't claim to be someone else
  }

  // ---- who's here ----
  relayPeersChanged(list) {
    this.presence = Array.isArray(list) ? list : [];
    const ids = new Set(this.presence.map((p) => p.id));
    for (const p of this.presence) this.info.set(p.id, p);
    for (const id of [...this.info.keys()]) {
      if (ids.has(id)) continue;
      // gone from the relay's list. Their own relay connection may have dropped (or ours): keep
      // anyone we still have a live direct link to. pump() lets them go once that link goes quiet.
      if (this.usable(this.links.get(id))) continue;
      this.forget(id);
    }
    this.dialAll();
    this.emitPeers();
  }
  forget(id) {
    this.info.delete(id); this.relayIn.delete(id); this.relayRtt.delete(id); if (this.firstAt) this.firstAt.delete(id);
    const l = this.links.get(id); if (l) { this.close(l); this.links.delete(id); }
  }
  emitPeers() { const list = [...this.info.values()]; for (const h of this.peerHandlers) h(list); }
  emitLinks() { for (const h of this.linkHandlers) h(); }

  // ---- links ----
  offerer(id) { return String(this.me.id) < String(id); }
  dialAll() {
    if (!this.enabled || !this.joined) return;
    const now = this.clock();
    if (now - (this.lastDial ?? -Infinity) < DIAL_GAP) return;
    let count = 0;
    for (const l of this.links.values()) if (l.state !== 'failed') count++;
    if (count >= MESH_MAX) return;
    const rnd = this.rng || Math.random;
    for (const id of this.info.keys()) {
      if (!this.offerer(id)) continue;
      if (this.want && !this.want(id)) continue;
      const l = this.links.get(id);
      if (l && (l.state === 'connecting' || l.state === 'open')) continue;
      if (l && l.state === 'failed' && now < l.retryAt) continue;
      if (!l) {
        if (!this.firstAt) this.firstAt = new Map();
        if (!this.firstAt.has(id)) this.firstAt.set(id, now + rnd() * DIAL_SPREAD * (this.info.size + 1));
        if (now < this.firstAt.get(id)) continue;
      }
      this.lastDial = now;
      this.dial(id, l ? l.tries : 0, l ? l.slow : 0);
      return;                                        // one per DIAL_GAP
    }
  }
  newLink(id, k, tries = 0, slow = 0, wait = CONNECT_MS * (1 + slow)) {
    const old = this.links.get(id); if (old) this.close(old);
    const pc = new this.RTC({ iceServers: this.ice });
    const l = { id, k, pc, u: null, r: null, state: 'connecting', open: false, started: this.clock(), awake: 0, slow, wait, heard: 0, tries, retryAt: 0,
      rtt: null, pings: [], ps: 0, downAt: null };
    this.links.set(id, l);
    pc.onconnectionstatechange = () => this.pcState(l);
    pc.oniceconnectionstatechange = () => this.pcState(l);
    pc.ondatachannel = (e) => this.bindChannel(l, e.channel);
    return l;
  }
  bindChannel(l, ch) {
    if (ch.label === 'u') l.u = ch; else l.r = ch;
    ch.onopen = () => this.chanState(l);
    ch.onclose = () => this.chanState(l);
    ch.onerror = () => this.chanState(l);
    ch.onmessage = (e) => { if (this.links.get(l.id) === l) this.fromLink(l, e.data); };
    this.chanState(l);
  }
  chanState(l) {
    if (this.links.get(l.id) !== l) return;
    const up = l.u && l.r && l.u.readyState === 'open' && l.r.readyState === 'open';
    if (up && l.state === 'connecting') {
      l.state = 'open'; l.open = true; l.heard = this.clock(); l.tries = 0; l.downAt = null;
      this.emitLinks(); this.emitPeers();
    } else if (!up && l.state === 'open' && ((l.u && l.u.readyState === 'closed') || (l.r && l.r.readyState === 'closed'))) {
      this.fail(l, 'closed');
    }
  }
  pcState(l) {
    if (this.links.get(l.id) !== l) return;
    const cs = l.pc.connectionState || l.pc.iceConnectionState;
    if (cs === 'failed' || cs === 'closed') return this.fail(l, cs);
    if (cs === 'disconnected') { if (l.downAt == null) l.downAt = this.clock(); if (l.open) { l.open = false; this.emitLinks(); } return; }
    if ((cs === 'connected' || cs === 'completed') && l.state === 'open' && !l.open) { l.open = true; l.downAt = null; l.heard = this.clock(); this.emitLinks(); }
  }
  async dial(id, tries = 0, slow = 0) {
    const l = this.newLink(id, ++this.k, tries, slow);
    try {
      this.bindChannel(l, l.pc.createDataChannel('r', { ordered: true }));
      this.bindChannel(l, l.pc.createDataChannel('u', { ordered: false, maxRetransmits: 0 }));
      const offer = await l.pc.createOffer();
      await l.pc.setLocalDescription(offer);
      await gathered(l.pc, GATHER_MS, this.timers);
      if (this.links.get(id) !== l || !this.joined) return;
      this.base.send({ type: 'rtc', to: id, k: l.k, kind: 'offer', wait: l.wait, sdp: l.pc.localDescription.sdp });
    } catch (e) { this.fail(l, 'offer'); }
  }
  async signal(m, from) {
    if (!this.enabled || !this.joined || m.to !== this.me.id || typeof m.sdp !== 'string') return;
    if (m.kind === 'offer') {
      if (this.offerer(from)) return;               // I make the offers to this rider, not them
      const l = this.newLink(from, m.k, 0, 0, Math.min(CONNECT_MS * (1 + SLOW_TRIES), Math.max(CONNECT_MS, Number(m.wait) || 0)));   // as long as they'll wait
      try {
        await l.pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
        const ans = await l.pc.createAnswer();
        await l.pc.setLocalDescription(ans);
        await gathered(l.pc, GATHER_MS, this.timers);
        if (this.links.get(from) !== l || !this.joined) return;
        this.base.send({ type: 'rtc', to: from, k: m.k, kind: 'answer', sdp: l.pc.localDescription.sdp });
      } catch { this.fail(l, 'answer'); }
    } else if (m.kind === 'answer') {
      const l = this.links.get(from);
      if (!l || l.k !== m.k || l.state !== 'connecting') return;   // an answer to an offer we gave up on
      try { await l.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }); } catch { this.fail(l, 'answer'); }
    }
  }
  fail(l, why) {
    if (this.links.get(l.id) !== l || l.state === 'failed') return;
    const was = l.open || l.state === 'open';
    this.close(l);
    l.state = 'failed'; l.open = false; l.why = why;
    // a link that worked and dropped is redialled quickly; one that never opened backs off
    const held = why === 'timeout' && l.slow < SLOW_TRIES && l.awake < l.wait * SLOW_SHARE;   // our page was busy, not the network
    if (held) l.slow++; else l.tries = was ? 0 : l.tries + 1;
    l.retryAt = this.clock() + (was || held ? REDIAL_MS : RETRY_MS[Math.min(RETRY_MS.length - 1, l.tries - 1)]);
    this.emitLinks();
    // a rider the relay no longer lists and whose link just dropped has left
    if (!this.presence.some((p) => p.id === l.id) && this.status === 'live') { this.forget(l.id); this.emitPeers(); }
  }
  close(l) {
    for (const ch of [l.u, l.r]) { if (ch) { ch.onmessage = ch.onclose = ch.onopen = ch.onerror = null; try { ch.close(); } catch { /* already */ } } }
    if (l.pc) { l.pc.onconnectionstatechange = l.pc.oniceconnectionstatechange = l.pc.ondatachannel = null; try { l.pc.close(); } catch { /* already */ } }
  }

  // ---- quality ----
  pong(l, s) {
    const p = l.pings.find((x) => x.s === s);
    if (!p || p.back) return;
    p.back = true;
    const rtt = this.clock() - p.at;
    l.rtt = l.rtt == null ? rtt : l.rtt + (rtt - l.rtt) * 0.25;
    this.emitLinks();
  }
  lossOf(l) {
    const now = this.clock();
    const due = l.pings.filter((p) => now - p.at > 1500);   // ones that have had time to come back
    if (due.length < 3) return 0;
    return due.filter((p) => !p.back).length / due.length;
  }
  link(id) {
    const l = this.links.get(id);
    if (this.usable(l)) return { route: 'direct', rtt: l.rtt, loss: this.lossOf(l) };
    return { route: 'relay', rtt: this.relayRtt.get(id) ?? null, loss: 0, linking: !!(l && l.state === 'connecting' && l.tries === 0) };
  }
  // per tick: pings, timeouts, redials
  pump() {
    if (!this.joined) return;
    const now = this.clock(), last = this.lastPump ?? now;
    this.lastPump = now;
    for (const l of [...this.links.values()]) {
      if (l.state === 'connecting') l.awake += Math.min(PUMP_MS, now - Math.max(last, l.started));
      if (l.state === 'connecting' && now - l.started > l.wait) { this.fail(l, 'timeout'); continue; }
      if (l.state !== 'open') continue;
      if (l.downAt != null && now - l.downAt > DOWN_MS) { this.fail(l, 'disconnected'); continue; }
      if (!l.lastPing || now - l.lastPing >= PING_MS) {
        l.lastPing = now;
        l.pings.push({ s: ++l.ps, at: now, back: false });
        if (l.pings.length > LOSS_WINDOW + 2) l.pings.shift();
        this.sendLink(l, { type: '_p', s: l.ps });
      }
      const usable = this.usable(l);
      if (usable !== l.wasUsable) { l.wasUsable = usable; this.emitLinks(); }
    }
    // riders the relay no longer lists, kept only for their direct link: gone once it's quiet
    if (this.status === 'live') {
      const ids = new Set(this.presence.map((p) => p.id));
      let gone = false;
      for (const id of [...this.info.keys()]) if (!ids.has(id) && !this.usable(this.links.get(id))) { this.forget(id); gone = true; }
      if (gone) this.emitPeers();
    }
    this.dialAll();
  }
}
