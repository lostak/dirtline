// One sky for a crew: a private crew rides in the same light and season. Whoever changes either changes it for everybody, the last one
// wins, and those who come in later are told. Your own choice is kept, and is back when you leave the crew. Pure: no DOM, no net.
export const LIGHTS = { day: 'Day', golden: 'Golden hour', overcast: 'Overcast', dusk: 'Dusk', rain: 'Rain', storm: 'Thunderstorm', night: 'Night', live: 'Live light' };
export const SEASONS = { summer: 'Summer', fall: 'Fall', winter: 'Winter', live: 'Live season' };
const has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
// off the wire: { l, s, v: how many changes there were, b: whose it is }, or null (never n: src/net/mesh.js numbers its messages with that)
export const cleanSky = (m) => (m && has(LIGHTS, m.l) && has(SEASONS, m.s) && Number.isInteger(m.v) && m.v > 0 && m.v < 1e6 && typeof m.b === 'string' && m.b.length > 0 && m.b.length <= 64 ? { l: m.l, s: m.s, v: m.v, b: m.b } : null);
export class OneSky {
  constructor() { this.now = null; }
  clear() { const had = !!this.now; this.now = null; return had; }
  // you change it: what to send, or null when it is that already
  pick(l, s, me) { const o = this.now; if ((o && o.l === l && o.s === s) || !has(LIGHTS, l) || !has(SEASONS, s)) return null; return (this.now = { l, s, v: (o ? o.v : 0) + 1, b: me }); }
  // somebody's (cleaned): what changed ({ l, s }: true where it did), or null when it is older than what you have or the same. Two at the same
  // moment: everybody takes the same one of them
  hear(c) {
    const o = this.now; if (o && (c.v < o.v || (c.v === o.v && c.b <= o.b))) return null;
    this.now = c; const d = { l: !o || o.l !== c.l, s: !o || o.s !== c.s }; return d.l || d.s ? d : null;
  }
  // is it you who tells a newcomer? Whoever set it, or if they have left, the first by id. here: the others' ids, without the newcomer's
  tells(me, here) { const o = this.now; if (!o) return false; if (o.b === me) return true; return !here.includes(o.b) && here.every((id) => me < id); }
}
// what a line says of it: d: what changed
export const skyWords = (name, c, d) => `${name} changed ${d.l && d.s ? 'the sky' : d.l ? 'the light' : 'the season'} for the crew: ${[d.l && LIGHTS[c.l], d.s && SEASONS[c.s]].filter(Boolean).join(', ')}`;
export const skyLine = (c) => `One sky for the crew: ${LIGHTS[c.l]}, ${SEASONS[c.s].toLowerCase()}. Anyone can change it in Settings.`;
