// A small stand-in for WebAudio, enough to check that the game's sound can't outlive the page.
// FakeParam keeps the automation events and evaluates them like the audio thread would
// (setTargetAtTime approaches its target exponentially; cancelScheduledValues drops later events).
export class FakeParam {
  constructor(v = 0) { this.v0 = v; this.ev = []; }
  set value(v) { this.v0 = v; this.ev = []; }
  get value() { return this.v0; }
  setTargetAtTime(target, t, tc) { this.ev.push({ kind: 'target', t, target, tc }); this.ev.sort((a, b) => a.t - b.t); }
  setValueAtTime(v, t) { this.ev.push({ kind: 'set', t, v }); this.ev.sort((a, b) => a.t - b.t); }
  linearRampToValueAtTime(v, t) { this.ev.push({ kind: 'set', t, v }); this.ev.sort((a, b) => a.t - b.t); }
  exponentialRampToValueAtTime(v, t) { this.ev.push({ kind: 'set', t, v }); this.ev.sort((a, b) => a.t - b.t); }
  cancelScheduledValues(t) { const keep = []; for (const e of this.ev) if (e.t < t) keep.push(e); this.ev = keep; }
  at(time) {
    let v = this.v0, from = 0, cur = null;
    const run = (until) => { if (cur && until > from) v = cur.target + (v - cur.target) * Math.exp(-(until - from) / cur.tc); from = until; };
    for (const e of this.ev) {
      if (e.t > time) break;
      run(e.t);
      if (e.kind === 'set') { v = e.v; cur = null; } else cur = e;
    }
    run(time);
    return v;
  }
}
class Node { constructor() { this.out = []; } connect(n) { this.out.push(n); return n; } }
export class FakeCtx {
  constructor() { this.currentTime = 0; this.sampleRate = 8000; this.state = 'running'; this.destination = new Node(); this.calls = []; this.sources = []; this.oscs = []; FakeCtx.last = this; }
  createBuffer(ch, len) { const d = new Float32Array(len); return { getChannelData: () => d }; }
  createGain() { const n = new Node(); n.gain = new FakeParam(1); return n; }
  createBiquadFilter() { const n = new Node(); n.frequency = new FakeParam(350); n.Q = new FakeParam(1); return n; }
  createBufferSource() { const n = new Node(); n.start = (t) => { n.started = t ?? 0; this.calls.push('src'); }; n.stop = (t) => { n.stopped = t; }; this.sources.push(n); return n; }
  createOscillator() { const n = new Node(); n.type = 'sine'; n.frequency = new FakeParam(440); n.start = () => { this.calls.push('osc'); }; n.stop = (t) => { n.stopped = t; }; this.oscs.push(n); return n; }
  createStereoPanner() { const n = new Node(); n.pan = new FakeParam(0); this.panners = (this.panners || []).concat(n); return n; }
  suspend() { this.calls.push('suspend'); this.state = 'suspended'; return Promise.resolve(); }
  resume() { this.calls.push('resume'); this.state = 'running'; return Promise.resolve(); }
  close() { this.calls.push('close'); this.state = 'closed'; return Promise.resolve(); }
}
// A page: window and document as EventTargets with the bits Sound.bindPage reads.
export function fakePage() {
  const win = new EventTarget(), doc = new EventTarget();
  doc.hidden = false; doc.hasFocus = () => !doc.hidden;
  const fire = (target, type, extra = {}) => { const e = new Event(type); Object.assign(e, extra); target.dispatchEvent(e); };
  return { win, doc, fire };
}
export function installGlobals() {
  globalThis.window = { AudioContext: FakeCtx };
  globalThis.document = { hidden: false };
}
