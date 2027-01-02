// Game night: five games with friends, one after the other, and one table of points. Who calls it is the host, the games are the crew's own
// (src/foxtail.js, src/dash.js, src/jam.js, src/slalom.js, src/hideseek.js, src/slopestyle.js); this says which, when, and what each was worth. Should the host
// leave, the next in the table goes on with it. Pure but for Evening, which is a crew's side of it (src/crew.js).
export const NIGHT = {
  MAX: 8, GAMES: 5,
  LOBBY: 20000, BREAK: 20000, LOOK: 7000, SHOW: 60000,   // ms: to join; between two games, of which so long the last one's result still stands; the last table
  FIND: 30000, TELL: 4000, LOST: 14000,                  // ms: for the next game to begin; how often it is told again; unheard for so long it is gone
  POINTS: [5, 3, 2], REST: 1,                            // for the first three of a game, and for everybody else who rode
  APART: 100,                                            // m: farther from the host than this and you are set down beside them for a game that needs everybody close
};
export const NIGHT_PHASES = ['lobby', 'break', 'game', 'over'];
// what each is called, what to do in it, and whether it needs everybody close
export const PLAY = {
  dash: ['Race to a spot', 'any line, first there wins'], fox: ['Foxtail', 'keep the tail the longest', true], jam: ['Trick jam', 'your best 3 tricks count'],
  slalom: ['Dual slalom', 'through the gates, two runs'], hide: ['Hide and seek', 'ride off and hide, or find them', true], show: ['Slopestyle', 'a trick off every jump'],
};
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// which games, for so many riders: a race first, for it gets everybody rolling to one place, the big one last, and three of the others between them
export function programme(n, id) {
  const pool = ['fox', 'jam', ...(n <= 4 ? ['slalom'] : []), ...(n >= 3 ? ['hide'] : [])]; let h = hash(id); for (let i = pool.length - 1; i > 0; i--) { h = (Math.imul(h, 1103515245) + 12345) >>> 0; const j = (h >>> 8) % (i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return ['dash', ...pool.slice(0, NIGHT.GAMES - 2), 'show'];
}
// what a game that is over was worth: Map id -> points. Level means the same for both; who has nothing to show for it gets what everybody gets
export function worth(s) {
  const P = NIGHT.POINTS, out = new Map(); let L;   // [id, how good (more is better), or null: nothing to show]
  if (s.k === 'hide') {
    const hid = s.p.filter((r) => r[1] !== -1), got = hid.filter((r) => r[1] > 0).length; L = hid.map(([id, t]) => [id, t === 0 ? 1e9 : t]);
    for (const [id, t, n] of s.p) if (t === -1) out.set(id, hid.length && got === hid.length ? P[0] : n * 2 >= hid.length && n > 0 ? P[1] : n > 0 ? P[2] : NIGHT.REST);
  } else if (s.k === 'dash') L = s.p.map(([id, t]) => [id, t > 0 && t < 60000 ? -t : null]);
  else if (s.k === 'slalom') L = s.p.map((r) => { const t = (i) => (r[1 + i * 2] > 0 && r[1 + i * 2] < 6000 ? r[1 + i * 2] : null); return [r[0], t(0) != null && t(1) != null ? 1e6 - t(0) - t(1) : t(0) != null || t(1) != null ? 1 : null]; });
  else if (s.k === 'show') L = s.p.map((r) => [r[0], Math.max(r[1], r[3]) > 1 ? Math.max(r[1], r[3]) : null]);
  else L = s.p.map(([id, v]) => [id, v > 0 ? v : null]);
  for (const [id, v] of L) out.set(id, v == null ? NIGHT.REST : P[L.filter((q) => q[1] != null && q[1] > v).length] ?? NIGHT.REST);
  if (L.length + (s.k === 'hide' ? 1 : 0) < 2) for (const id of out.keys()) out.set(id, NIGHT.REST); return out;
}

export class Night {
  constructor(id, host, now) { this.id = id; this.host = host; this.n = 0; this.p = new Map([[host, [0, 0]]]); this.L = []; this.i = 0; this.phase('lobby', now, NIGHT.LOBBY); }
  // somebody else goes on with one from how it stood: a game that was on is played again
  static after(s, me, left, now) { const q = new Night(s.id, me, now); q.n = s.n + 50; q.p = new Map(s.p.filter((r) => !left.includes(r[0])).map(([id, a, b]) => [id, [a, b]])); q.L = [...s.L]; q.i = s.i; if (s.ph === 'lobby') q.L = []; else q.phase('break', now, NIGHT.BREAK / 2); if (q.p.size < 2) q.over(now); return q; }
  phase(ph, now, ms) { this.ph = ph; this.ends = now + ms; this.n++; }
  rows() { return [...this.p].sort((a, b) => b[1][0] - a[1][0]).map(([id, [a, b]]) => [id, a, b]); }
  join(id) { if (this.ph === 'over' || this.p.has(id) || this.p.size >= NIGHT.MAX) return false; this.p.set(id, [0, 0]); this.n++; return true; }
  quit(id, now) { if (this.ph === 'over' || !this.p.delete(id)) return false; this.n++; if (this.p.size < 2 && this.ph !== 'lobby') this.over(now); return true; }
  over(now) { this.phase('over', now, NIGHT.SHOW); }
  // the break, or the wait for friends, is long enough
  go(now) { if (this.ph === 'break' || (this.ph === 'lobby' && this.p.size > 1)) { this.ends = now; return true; } return false; }
  tick(now) {
    if (this.ph === 'over' || now < this.ends) return false; if (this.ph === 'game') { this.skip(now); return true; }   // (it never began)
    if (this.p.size < 2) { this.over(now); return true; } if (!this.L.length) this.L = programme(this.p.size, this.id);
    if (this.L[this.i] === 'slalom' && this.p.size > 4) this.L[this.i] = this.L.includes('hide') ? 'jam' : 'hide';   // (two courses, four riders at most, and more have come)
    this.phase('game', now, NIGHT.FIND); return true;
  }
  // it is on: from here it takes as long as it takes
  begun() { this.ends = Infinity; }
  // no place for it here, or nobody started it: another one instead that needs none, or one game fewer
  skip(now) { if (this.ph !== 'game') return; const other = ['jam', 'fox', 'hide'].find((k) => !this.L.includes(k) && (k !== 'hide' || this.p.size > 2)); if (other) { this.L[this.i] = other; this.phase('game', now, NIGHT.FIND); } else { this.L.splice(this.i, 1); this.next(now, 0); } }
  score(s, now) { if (this.ph !== 'game') return; const W = worth(s); for (const [id, v] of this.p) { v[1] = W.get(id) || 0; v[0] += v[1]; } this.i++; this.next(now, NIGHT.BREAK); }
  // closed by who runs it: on to the next one, without points
  pass(now) { if (this.ph !== 'game') return; for (const v of this.p.values()) v[1] = 0; this.i++; this.next(now, NIGHT.BREAK); }
  next(now, ms) { if (this.i >= this.L.length) this.over(now); else this.phase('break', now, ms); }
  tell(now) { return { id: this.id, n: this.n, ph: this.ph, i: this.i, L: [...this.L], left: Number.isFinite(this.ends) ? Math.max(0, Math.round(this.ends - now)) : 0, p: this.rows() }; }
}

// what came in, or null when it is not how one can stand
export function cleanNight(s) {
  const str = (v) => typeof v === 'string' && v.length > 0 && v.length <= 64, int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  if (!s || typeof s !== 'object' || !str(s.id) || !int(s.n, 0, 1e6) || !NIGHT_PHASES.includes(s.ph) || !int(s.left, 0, NIGHT.SHOW) || !Array.isArray(s.L) || s.L.length > NIGHT.GAMES || !s.L.every((k) => typeof k === 'string' && Object.hasOwn(PLAY, k)) || !int(s.i, 0, s.L.length) || ((s.ph === 'break' || s.ph === 'game') && s.i >= s.L.length)) return null;
  if (!Array.isArray(s.p) || !s.p.length || s.p.length > NIGHT.MAX) return null; const top = NIGHT.GAMES * NIGHT.POINTS[0], p = s.p.map((r) => (Array.isArray(r) && str(r[0]) && int(r[1], 0, top) && int(r[2], 0, NIGHT.POINTS[0]) ? [r[0], r[1], r[2]] : null));
  if (p.includes(null) || new Set(p.map((r) => r[0])).size !== p.length) return null; return { id: s.id, n: s.n, ph: s.ph, i: s.i, L: [...s.L], left: s.left, p };
}

// ---------- in words ----------
export const nightWin = (s) => (s.ph === 'over' && s.i > 0 && s.p.length > 1 && s.p[0][1] > s.p[1][1] ? s.p[0][0] : null);
const placed = (s, me) => { const r = s.p.find((q) => q[0] === me); return r ? 1 + s.p.filter((q) => q[1] > r[1]).length : 0; }, TH = ['', '1st', '2nd', '3rd'];
export function nightWords(s, me, name) {
  const mine = s.p.some((r) => r[0] === me), n = s.p.length, w = nightWin(s);
  if (s.ph === 'lobby') return !mine ? `${name(s.p[0][0])} calls a game night: ${NIGHT.GAMES} games, one table` : n < 2 ? 'Game night: waiting for your friends' : `Game night: ${n} riders are in`;
  if (s.ph === 'over') return !s.i ? 'No game night this time' : w === me ? `You win the game night with ${s.p[0][1]} points!` : w ? `${name(w)} wins the game night${mine ? `, you are ${TH[placed(s, me)] || `${placed(s, me)}th`}` : ''}` : 'Game night: a draw at the top';
  return `${s.ph === 'game' ? 'Game' : 'Next,'} ${s.i + 1} of ${s.L.length}: ${PLAY[s.L[s.i]][0]}`;
}
// how the next one is won, in a few words
export const nightHow = (s) => (s.ph === 'break' ? PLAY[s.L[s.i]][1].replace(/^./, (c) => c.toUpperCase()) : '');
// what changed for you: 'call' (somebody else calls one), 'next' (a game counted), 'win', 'end', or null
export function nightNews(was, s, me) {
  const same = was && was.id === s.id, mine = s.p.some((r) => r[0] === me); if (!mine) return !same && s.ph === 'lobby' ? 'call' : null;
  if (s.ph === 'over') return same && was.ph !== 'over' && s.i ? (nightWin(s) === me ? 'win' : 'end') : null; return same && s.i > was.i ? 'next' : null;
}

// ---------- a crew's side of it ----------
export class Evening {
  // c: src/crew.js. night: { game: Night or null (somebody else runs it), host, s, ends, heard, told }
  constructor(c) { this.c = c; this.night = null; this.shut = null; this.gone = new Set(); this.game = null; this.asked = -1e9; }
  get on() { return !!this.night && this.night.s.ph !== 'over'; }
  get mine() { return this.on && this.night.s.p.some((r) => r[0] === this.c.me.id); }
  call() {
    const c = this.c; if (this.on || (c.bike && c.bike.s.ph !== 'over') || ![...c.peers.values()].some((p) => c.together(p))) return null; const now = c.clock();
    this.night = { game: new Night(Math.random().toString(36).slice(2, 10) || 'night', c.me.id, now), host: c.me.id, told: -1e9 }; this.game = null; this.tell(now); return this.night;
  }
  join() { const q = this.night; if (q && !q.game && !this.mine && this.on) { q.asked = true; this.c.send({ type: 'night', j: q.s.id }, q.host); } }
  go() { const q = this.night, now = this.c.clock(); if (q && q.game && q.game.go(now)) this.tick(); }
  quit() { const q = this.night; if (!q) return; if (this.on) this.c.send({ type: 'night', q: q.s.id }); this.shut = q.s.id; this.drop(); }   // (to all: whoever hears it from the host knows that somebody has to go on)
  drop(lost = false) { const q = this.night; this.night = this.game = null; this.gone.clear(); if (q) this.c.onChange('night', { was: q.s, s: null, lost }); }
  tell(now) { const q = this.night, s = q.game.tell(now); q.told = now; this.c.send({ type: 'night', s }); this.stand(s, now); }
  stand(s, now) { const q = this.night, was = q.s; q.s = s; q.ends = now + s.left; q.heard = now; if (!was || was.n !== s.n) this.c.onChange('night', { was, s }); }
  hear(m, from, p) {
    const c = this.c, now = c.clock(), q = this.night; if (!p) return;
    if (m.j !== undefined || m.q !== undefined) {
      if (!q || (m.j ?? m.q) !== q.s.id) return; if (q.game) { if (m.j !== undefined ? q.game.join(from) : q.game.quit(from, now)) this.tell(now); } else if (m.q !== undefined) this.gone.add(from); return;
    }
    const s = cleanNight(m.s); if (!s || s.id === this.shut || !c.together(p)) return;
    if (q && this.on && q.s.id !== s.id) return; if (q && q.s.id === s.id) { if (s.n < q.s.n) return; if (from !== q.host && s.n === q.s.n) return; if (from !== q.host && !q.s.p.some((r) => r[0] === from)) return; if (q.game) q.game = null; q.host = from; } else { if (s.ph === 'over') return; this.night = { game: null, host: from }; this.gone.clear(); this.game = null; }
    this.gone.delete(from); this.stand(s, now);
  }
  // a few times a second, also while the tab is hidden
  tick() {
    const c = this.c, q = this.night, now = c.clock(); if (!q) return; const b = c.bike;
    if (q.s.ph === 'over') { if (now > q.ends) this.drop(); return; }
    if (q.game) {
      const g = q.game; let news = false; for (const id of [...g.p.keys()]) if (id !== c.me.id && !c.peers.has(id)) news = g.quit(id, now) || news;
      if (g.ph === 'game') {
        if (this.game && b && b.s.id === this.game) { if (b.s.ph === 'over') { g.score(b.s, now); this.game = null; news = true; } } else if (this.game) { this.game = null; g.pass(now); news = true; }
      }
      if (g.tick(now)) news = true; if (g.ph === 'game' && !this.game && this.looks !== g.n && (!b || b.s.ph === 'over')) { this.looks = g.n; this.want = g.L[g.i]; }
      if (news || now - q.told >= NIGHT.TELL) this.tell(now); if (this.want) { const k = this.want; this.want = null; c.onChange('nightgame', k); } return;
    }
    // into each of its games without a tap
    if (this.mine && b && b.host === q.host && q.s.ph === 'game' && b.s.k === q.s.L[q.s.i] && now - this.asked > 2000 && c.canJoin()) { this.asked = now; c.joinBike(); }   // (again when the word was lost)
    if (this.mine && (this.gone.has(q.host) || !c.peers.has(q.host))) {   // whoever ran it is gone: the first of the table who is still here goes on
      const left = [q.host, ...q.s.p.map((r) => r[0]).filter((id) => id !== c.me.id && (!c.peers.has(id) || this.gone.has(id)))], next = q.s.p.find((r) => !left.includes(r[0])); q.alone ??= now; if (next && next[0] === c.me.id && now - q.alone > 1500) { q.game = Night.after(q.s, c.me.id, left, now); q.host = c.me.id; q.alone = undefined; this.game = null; this.tell(now); return; }
    } else q.alone = undefined;
    if (now - q.heard > NIGHT.LOST) this.drop(true);
  }
  // the game that was wanted has begun (its id), or there was no place for it
  begun(id) { const q = this.night; if (q && q.game && q.game.ph === 'game') { this.game = id; q.game.begun(); } }
  none() { const q = this.night, now = this.c.clock(); if (q && q.game) { q.game.skip(now); this.tell(now); } }
}
