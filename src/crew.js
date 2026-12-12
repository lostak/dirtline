// Riding together. Everyone near the same mountain shares a public room (a ~10 km map cell, so it
// doesn't matter which pin or link you came in from); a crew is a private room behind a 6-letter
// invite code. Riders send where they are as lat/lon + altitude, so two riders whose games were
// started from different points still line up. Pure module: no DOM, no three.js.

export const SEND_HZ = 6;            // while moving (free realtime quota: keep it lean)
export const IDLE_HZ = 1;            // standing still: just enough to stay visible
export const MAX_SHOWN = 24;         // nearest riders drawn; the rest only counted
export const CELL = 0.1;             // degrees per public room cell
export const GROUP_LEAD = 15000;     // ms between calling a group run and the gate dropping
export const REACTIONS = ['🔥', '🤙', '👏', '😮', '💀', '🙌'];
const INVITE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function makeInvite(rng = Math.random) {
  let s = '';
  for (let i = 0; i < 6; i++) s += INVITE_ABC[Math.floor(rng() * INVITE_ABC.length)];
  return s;
}
export const cleanInvite = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
export const validInvite = (s) => /^[A-HJ-NP-Z2-9]{6}$/.test(s);

const PER = Math.round(1 / CELL);
export function cellOf(lat, lon) { return `${Math.floor(lat * PER + 1e-9)}_${Math.floor(lon * PER + 1e-9)}`; }
// Stay in the current cell until the rider is `margin` degrees past its edge (no flapping on a border).
export function cellFor(cur, lat, lon, margin = 0.01) {
  if (cur) {
    const [a, b] = cur.split('_').map(Number);
    if (lat >= a / PER - margin && lat < (a + 1) / PER + margin && lon >= b / PER - margin && lon < (b + 1) / PER + margin) return cur;
  }
  return cellOf(lat, lon);
}
export const roomFor = ({ cell, crew }) => (crew ? `crew-${crew}` : `pub-${cell}`);

const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
const r7 = (v) => Math.round(v * 1e7) / 1e7;
// One rider's state, ~80 bytes of JSON: [t, lat, lon, alt, yaw, speed, pitch, lean, flags, crouch]
export const F_CRASH = 1, F_AIR = 2, F_LIFT = 4, F_RUN = 8;
export function encodeState(s, t) {
  return [Math.round(t), r7(s.lat), r7(s.lon), r2(s.y), r3(s.yaw), r1(s.speed || 0), r2(s.pitch || 0), r2(s.lean || 0),
    (s.crashed ? F_CRASH : 0) | (s.air ? F_AIR : 0) | (s.lift ? F_LIFT : 0) | (s.run ? F_RUN : 0), r2(s.crouch || 0)];
}
export function decodeState(a) {
  if (!Array.isArray(a) || a.length < 9 || !a.slice(0, 8).every(Number.isFinite)) return null;
  const [t, lat, lon, y, yaw, speed, pitch, lean, fl, crouch] = a;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { t, lat, lon, y, yaw, speed, pitch, lean, crashed: !!(fl & F_CRASH), air: !!(fl & F_AIR), lift: !!(fl & F_LIFT), run: !!(fl & F_RUN), crouch: crouch || 0 };
}

const lerp = (a, b, k) => a + (b - a) * k;
const lerpAng = (a, b, k) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; };
// Remote riders are drawn DELAY ms in the past so there are two snapshots to blend between.
export const DELAY = 260;
export class Interp {
  constructor() { this.buf = []; }
  push(s) {
    if (this.buf.length && s.t <= this.buf[this.buf.length - 1].t) return;
    this.buf.push(s);
    if (this.buf.length > 24) this.buf.shift();
  }
  sample(now) {
    const b = this.buf; if (!b.length) return null;
    const t = now - DELAY;
    if (t <= b[0].t) return b[0];
    for (let i = b.length - 1; i > 0; i--) {
      const a = b[i - 1], c = b[i];
      if (t >= a.t && t <= c.t) {
        const k = (t - a.t) / (c.t - a.t || 1);
        return { ...c, lat: lerp(a.lat, c.lat, k), lon: lerp(a.lon, c.lon, k), y: lerp(a.y, c.y, k), yaw: lerpAng(a.yaw, c.yaw, k), pitch: lerp(a.pitch, c.pitch, k), lean: lerp(a.lean, c.lean, k) };
      }
    }
    return b[b.length - 1];   // no newer snapshot: hold the last pose
  }
}

// me: { id, name, frame, jersey }. makeTransport() gives a fresh transport per room.
export class Crew {
  constructor(makeTransport, me, opts = {}) {
    this.makeTransport = makeTransport; this.me = { ...me };
    this.clock = opts.clock || (() => performance.now());
    this.now = opts.now || (() => Date.now());
    this.onChange = opts.onChange || (() => {});
    this.peers = new Map();          // id → { id, name, frame, jersey, interp, offset }
    this.feed = [];                  // { name, text, kind, at }
    this.group = null;               // { key, name, at, by, byId, results: Map id → { name, time } , joined }
    this.cell = null; this.crew = null; this.room = null; this.t = null;
    this.lastSend = 0; this.lastMoved = 0; this.joining = null;
  }
  get count() { return this.peers.size + 1; }
  get joined() { return !!this.t; }

  // Call when the rider moves (lat/lon) or when the crew code changes; switches rooms as needed.
  async place(lat, lon) {
    if (!this.crew) this.cell = cellFor(this.cell, lat, lon);
    const room = roomFor({ cell: this.cell, crew: this.crew });
    if (room === this.room) return;
    await this.switchTo(room);
  }
  async setCrew(code, lat, lon) {
    this.crew = code && validInvite(code) ? code : null;
    if (lat != null) this.cell = cellOf(lat, lon);
    this.group = null;
    await this.switchTo(roomFor({ cell: this.cell, crew: this.crew }));
  }
  async switchTo(room) {
    this.leaveRoom();
    this.room = room;
    const t = this.makeTransport();
    t.onMessage((m, from) => { if (this.t === t) this.receive(m, from); });
    t.onPeers((list) => { if (this.t === t) this.syncPeers(list); });
    this.t = t;
    this.onChange('room');
    try { await t.join(room, this.me); } catch (e) {
      try { t.leave(); } catch { /* never joined */ }   // don't leave a half-open channel retrying in the background
      if (this.t === t) { this.t = null; this.room = null; }
      this.onChange('error', e); throw e;
    }
  }
  leaveRoom() { if (this.t) { try { this.t.leave(); } catch { /* gone */ } } this.t = null; this.room = null; if (this.peers.size) { this.peers.clear(); this.onChange('peers'); } }
  leave() { this.leaveRoom(); this.cell = null; this.group = null; }
  rename(name, colors = {}) { Object.assign(this.me, { name }, colors); if (this.t) this.t.update(this.me); }

  syncPeers(list) {
    const ids = new Set(list.map((p) => p.id)), joined = [], left = [];
    for (const [id, p] of this.peers) if (!ids.has(id)) { this.peers.delete(id); left.push(p.name); }
    for (const p of list) {
      if (!p || !p.id) continue;
      const cur = this.peers.get(p.id);
      const look = { frame: String(p.frame || ''), jersey: String(p.jersey || ''), helmet: String(p.helmet || ''), rims: String(p.rims || '') };
      if (!cur) { this.peers.set(p.id, { id: p.id, name: String(p.name || 'Rider').slice(0, 16), ...look, interp: new Interp() }); joined.push(p.name); }
      else Object.assign(cur, { name: String(p.name || cur.name).slice(0, 16), ...look });
    }
    for (const n of joined) this.addFeed({ name: n, text: 'joined', kind: 'join' });
    for (const n of left) this.addFeed({ name: n, text: 'left', kind: 'leave' });
    this.onChange('peers');
  }
  receive(m, from) {
    const p = this.peers.get(from), name = p ? p.name : 'A rider';
    if (m.type === 's') {
      const s = decodeState(m.d); if (!s) return;
      let q = p; if (!q) { q = { id: from, name: 'Rider', interp: new Interp() }; this.peers.set(from, q); }
      q.interp.push(s); q.recv = this.clock();
    } else if (m.type === 'group') {
      const at = Number(m.at), now = this.now();
      if (!(at > now - 2000 && at < now + 60000) || typeof m.key !== 'string') return;
      if (this.group && !this.groupOver() && this.group.key !== m.key) return;   // one at a time
      this.group = { key: m.key.slice(0, 120), name: String(m.name || 'Trail').slice(0, 60), at, by: name, byId: from, results: new Map(), joined: false };
      this.onChange('group');
    } else if (m.type === 'fin') {
      const g = this.group, time = Number(m.time);
      if (!g || m.key !== g.key || !(time > 0 && time < 3600)) return;
      g.results.set(from, { name, time });
      this.addFeed({ name, text: `finished ${g.name} in ${fmt(time)}`, kind: 'fin' });
      this.onChange('group');
    } else if (m.type === 'react') {
      if (REACTIONS.includes(m.e)) { this.addFeed({ name, text: m.e, kind: 'react', id: from }); this.onChange('react', { id: from, e: m.e }); }
    }
  }
  addFeed(item) { this.feed.unshift({ ...item, at: this.now() }); this.feed.length = Math.min(this.feed.length, 30); this.onChange('feed', item); }

  // Every frame with the local rider (geo + pose). Sends only when someone is there to see it.
  tick(s) {
    if (!this.t || !this.peers.size) return;
    const now = this.clock();
    if (s.speed > 0.5 || s.air || s.lift) this.lastMoved = now;
    const hz = now - this.lastMoved < 2000 ? SEND_HZ : IDLE_HZ;
    if (now - this.lastSend < 1000 / hz) return;
    this.lastSend = now;
    this.t.send({ type: 's', d: encodeState(s, now) });
  }
  react(e) { if (!REACTIONS.includes(e)) return; this.addFeed({ name: this.me.name, text: e, kind: 'react', self: true }); if (this.t) this.t.send({ type: 'react', e }); }

  // Group runs: anyone calls one on a trail; the gate drops for everyone at the same wall-clock time.
  callGroup(key, name, lead = GROUP_LEAD) {
    const at = this.now() + lead;
    this.group = { key, name, at, by: this.me.name, byId: this.me.id, results: new Map(), joined: true, mine: true };
    if (this.t) this.t.send({ type: 'group', key, name, at });
    this.onChange('group');
    return this.group;
  }
  groupOver() { const g = this.group; return !g || this.now() > g.at + 15 * 60000; }
  finish(key, time) {
    const g = this.group;
    if (!g || g.key !== key || !g.joined) return null;
    g.results.set(this.me.id, { name: this.me.name, time, you: true });
    if (this.t) this.t.send({ type: 'fin', key, time });
    this.onChange('group');
    return this.standings();
  }
  standings() {
    const g = this.group; if (!g) return [];
    return [...g.results.entries()].map(([id, r]) => ({ id, ...r, you: id === this.me.id })).sort((a, b) => a.time - b.time);
  }

  // Remote riders posed for drawing now. Each peer's clock is shifted so its newest snapshot lines
  // up with when it arrived here.
  riders(now = this.clock()) {
    const out = [];
    for (const p of this.peers.values()) {
      const b = p.interp.buf; if (!b.length) continue;
      const last = b[b.length - 1];
      if (now - (p.recv || 0) > 12000) continue;   // gone quiet: don't draw a frozen rider
      if (p.offset === undefined || Math.abs(last.t + p.offset - now) > 1500) p.offset = now - last.t;
      const st = p.interp.sample(now - p.offset);
      if (st) out.push({ id: p.id, name: p.name, frame: p.frame, jersey: p.jersey, helmet: p.helmet, rims: p.rims, s: st });
    }
    return out;
  }
}
function fmt(t) { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`; }
