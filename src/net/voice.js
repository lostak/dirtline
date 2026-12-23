// Voice between friends in a private crew: hands-free, phone to phone (WebRTC), nothing through our servers but the
// two hello messages that set a call up. It is off until you turn it on, never exists in public rooms, and the
// microphone is let go the moment you turn it off, leave the crew or go back to public.
//
// How it works: everyone who turns voice on says so ('hi'). For each pair who both have it on, the rider with the lower
// id calls (one offer, one answer, every ICE candidate inside: src/net/mesh.js does the same for the game's own data).
// Muting keeps the call and sends silence. Putting the app away mutes you until you are back.
// Voice messages ({ type: 'vc' }) go through the crew (src/crew.js): over the direct link when there is one.
// Driven by pump(), so tests can run it with a fake clock and fake WebRTC.
import { ICE, GATHER_MS, CONNECT_MS, REDIAL_MS, RETRY_MS, gathered } from './mesh.js';

export const TALK = { ON: 0.018, HOLD: 600 };       // audio level (0..1) that counts as talking; ms it lasts past the last word
export const HI_MS = [4000, 12000, 30000];          // ask again whether someone has voice on: they may have missed the first
export const BITRATE = 28000;                       // bits per second to each friend: clear speech, easy on a phone's data
const MIC = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false };

export const micError = (e) => (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'The microphone is blocked. Allow it for this site in your browser settings, then try again.'
  : e && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') ? 'No microphone found.'
    : e && e.name === 'NotReadableError' ? 'Another app is using the microphone.' : 'Could not start voice.');
export const canTalk = (g = globalThis) => !!(g.RTCPeerConnection && g.navigator && g.navigator.mediaDevices && g.navigator.mediaDevices.getUserMedia);

// a friend's voice: a plain audio element, so the phone's echo canceller hears it too
function audioOut(stream) {
  const el = document.createElement('audio'); el.autoplay = true; el.setAttribute('playsinline', ''); el.srcObject = stream;
  el.play().catch(() => { const go = () => { removeEventListener('pointerdown', go); el.play().catch(() => {}); }; addEventListener('pointerdown', go); });
  return { stop() { el.pause(); el.srcObject = null; } };
}
const levelOf = (pc) => { let v = 0; for (const r of pc.getReceivers ? pc.getReceivers() : []) for (const s of r.getSynchronizationSources ? r.getSynchronizationSources() : []) v = Math.max(v, s.audioLevel || 0); return v; };

export class Voice {
  // o: { me() -> id, peers() -> [ids], allowed() -> in a private crew, send(msg, to), onChange(), onEnd(why) }
  constructor(o) {
    this.o = o; this.state = 'off'; this.muted = false; this.away = false; this.mic = null;
    this.RTC = o.RTC !== undefined ? o.RTC : globalThis.RTCPeerConnection;
    this.getMic = o.getMic || (() => navigator.mediaDevices.getUserMedia(MIC)); this.out = o.out || audioOut; this.level = o.level || levelOf;
    this.clock = o.clock || (() => performance.now()); this.timers = o.timers || { set: (f, ms) => setTimeout(f, ms), clear: (h) => clearTimeout(h) };
    this.they = new Map();       // friend → { on, muted, asked, tries } as they last said
    this.calls = new Map();      // friend → { k, pc, state: 'connecting' | 'open' | 'failed', ... }
    this.k = 0; this.turn = 0;
  }
  get on() { return this.state === 'on'; }
  get silent() { return this.muted || this.away; }
  // resolves true once the microphone is live; throws what getUserMedia threw
  async start() {
    if (this.state !== 'off' || !this.o.allowed()) return false;
    const turn = ++this.turn; this.state = 'asking'; this.o.onChange();
    let mic;
    try { mic = await this.getMic(); } catch (e) { if (turn === this.turn) { this.state = 'off'; this.o.onChange(); } throw e; }
    // turned off, or left the crew, while the browser was asking: let the microphone go
    if (turn !== this.turn || !this.o.allowed()) { for (const t of mic.getTracks()) t.stop(); if (turn === this.turn) { this.state = 'off'; this.o.onChange(); } return false; }
    this.mic = mic; this.state = 'on'; this.muted = false;
    for (const t of mic.getTracks()) t.onended = () => { if (this.mic === mic) { this.stop(); if (this.o.onEnd) this.o.onEnd('The microphone went away.'); } };
    this.gate(); this.they.clear(); this.o.send(this.hi(true)); this.pump(); this.o.onChange();
    return true;
  }
  stop() {
    if (this.state === 'off') return;
    const was = this.on; this.turn++; this.state = 'off';
    if (this.mic) for (const t of this.mic.getTracks()) { t.onended = null; t.stop(); }
    this.mic = null;
    for (const c of this.calls.values()) this.hang(c);
    this.calls.clear(); this.they.clear();
    if (was) this.o.send(this.hi(false));
    this.o.onChange();
  }
  hi(ask) { return { type: 'vc', v: 'hi', on: this.on ? 1 : 0, mute: this.silent ? 1 : 0, ask: ask ? 1 : 0 }; }
  gate() { if (this.mic) for (const t of this.mic.getTracks()) t.enabled = !this.silent; }
  setMuted(m) { m = !!m; if (!this.on || m === this.muted) return; this.muted = m; this.gate(); this.o.send(this.hi(false)); this.o.onChange(); }
  setAway(a) { a = !!a; if (a === this.away) return; this.away = a; if (this.on) { this.gate(); this.o.send(this.hi(false)); this.o.onChange(); } }

  receive(m, from) {
    if (!m || from === this.o.me() || !this.o.allowed()) return;
    if (m.v === 'hi') {
      const t = this.they.get(from) || { tries: 0 }; t.on = !!m.on; t.muted = !!m.mute; t.known = true;
      if (this.on) this.they.set(from, t);
      if (!t.on && this.calls.has(from)) { this.hang(this.calls.get(from)); this.calls.delete(from); }
      if (m.ask) this.o.send(this.hi(false), from);
      if (this.on) this.pump();
      this.o.onChange();
    } else if (m.v === 'sdp' && this.on && typeof m.sdp === 'string' && m.sdp.length < 20000) this.signal(m, from);
  }
  caller(id) { return String(this.o.me()) < String(id); }
  call(id, k, tries = 0) {
    const old = this.calls.get(id); if (old) this.hang(old);
    const pc = new this.RTC({ iceServers: ICE }), c = { id, k, pc, state: 'connecting', at: this.clock(), tries, retryAt: 0, sound: null, spoke: -Infinity, downAt: null };
    this.calls.set(id, c);
    for (const t of this.mic.getAudioTracks()) pc.addTrack(t, this.mic);
    pc.ontrack = (e) => { if (this.calls.get(id) !== c) return; if (c.sound) c.sound.stop(); c.sound = this.out(e.streams && e.streams[0] ? e.streams[0] : new MediaStream([e.track])); };
    pc.onconnectionstatechange = () => {
      if (this.calls.get(id) !== c) return;
      const s = pc.connectionState; c.downAt = s === 'disconnected' ? this.clock() : null;
      if (s === 'connected') { c.state = 'open'; c.tries = 0; this.thrift(pc); this.o.onChange(); } else if (s === 'failed' || s === 'closed') this.fail(c);
    };
    return c;
  }
  thrift(pc) {
    for (const s of pc.getSenders ? pc.getSenders() : []) try { const p = s.getParameters(); if (p.encodings && p.encodings[0]) { p.encodings[0].maxBitrate = BITRATE; const r = s.setParameters(p); if (r && r.catch) r.catch(() => {}); } } catch { /* the browser's own choice then */ }
  }
  async offer(id, tries) {
    const c = this.call(id, ++this.k, tries);
    try {
      await c.pc.setLocalDescription(await c.pc.createOffer()); await gathered(c.pc, GATHER_MS, this.timers);
      if (this.calls.get(id) === c && this.on) this.o.send({ type: 'vc', v: 'sdp', kind: 'offer', k: c.k, sdp: c.pc.localDescription.sdp }, id);
    } catch { this.fail(c); }
  }
  async signal(m, from) {
    if (m.kind === 'offer') {
      if (this.caller(from) || !this.o.peers().includes(from)) return;
      const c = this.call(from, m.k), t = this.they.get(from) || { tries: 0 }; Object.assign(t, { on: true, known: true }); this.they.set(from, t);
      try {
        await c.pc.setRemoteDescription({ type: 'offer', sdp: m.sdp }); await c.pc.setLocalDescription(await c.pc.createAnswer()); await gathered(c.pc, GATHER_MS, this.timers);
        if (this.calls.get(from) === c && this.on) this.o.send({ type: 'vc', v: 'sdp', kind: 'answer', k: m.k, sdp: c.pc.localDescription.sdp }, from);
      } catch { this.fail(c); }
    } else if (m.kind === 'answer') {
      const c = this.calls.get(from); if (!c || c.k !== m.k || c.state !== 'connecting' || !this.caller(from)) return;
      try { await c.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }); } catch { this.fail(c); }
    }
  }
  fail(c) {
    if (this.calls.get(c.id) !== c || c.state === 'failed') return;
    const was = c.state === 'open'; this.hang(c); c.state = 'failed'; c.tries = was ? 0 : c.tries + 1;
    c.retryAt = this.clock() + (was ? REDIAL_MS : RETRY_MS[Math.min(RETRY_MS.length - 1, c.tries - 1)]); this.o.onChange();
  }
  hang(c) { if (c.sound) { c.sound.stop(); c.sound = null; } c.pc.ontrack = c.pc.onconnectionstatechange = null; try { c.pc.close(); } catch { /* already */ } }

  // ten times a second, so that no short word slips by unseen: who is here, calls to make, make again or give up, who is talking
  pump() {
    if (this.state !== 'off' && !this.o.allowed()) { this.stop(); return; }
    if (!this.on) return;
    const now = this.clock(), here = this.o.peers(), was = this.talking().join();
    for (const m of [this.calls, this.they]) for (const [id, c] of m) if (!here.includes(id)) { if (c.pc) this.hang(c); m.delete(id); }
    for (const id of here) {
      let t = this.they.get(id);
      if (!t) this.they.set(id, t = { on: false, tries: 0, asked: now, known: false });           // (start() has just asked everyone)
      if (!t.known && now - (t.asked ?? -Infinity) >= HI_MS[Math.min(HI_MS.length - 1, t.tries)]) { t.asked = now; t.tries++; this.o.send(this.hi(true), id); }
      const c = this.calls.get(id);
      if (c && c.state === 'connecting' && now - c.at > CONNECT_MS + GATHER_MS) this.fail(c);
      if (c && c.state === 'open' && c.downAt != null && now - c.downAt > 4000) this.fail(c);
      if (t.on && this.caller(id) && (!c || (c.state === 'failed' && now >= c.retryAt))) this.offer(id, c ? c.tries : 0);
      if (c && c.state === 'open' && this.level(c.pc) > TALK.ON) c.spoke = now;
    }
    if (this.talking().join() !== was) this.o.onChange();
  }
  talking() { const now = this.clock(), out = []; for (const c of this.calls.values()) if (c.state === 'open' && now - c.spoke < TALK.HOLD) out.push(c.id); return out; }
  // 'talking' | 'on' | 'muted' | 'calling' | 'failed' | null (they have it off, or you do)
  of(id) {
    const c = this.calls.get(id), t = this.they.get(id); if (!this.on || !t || !t.on) return null;
    if (!c || c.state === 'connecting') return 'calling'; if (c.state === 'failed') return 'failed';
    return t.muted ? 'muted' : this.clock() - c.spoke < TALK.HOLD ? 'talking' : 'on';
  }
}
