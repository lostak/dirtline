// Riding together, in the game: other riders' bikes and name tags, the Riders panel (public room,
// private crews, invite links, reactions, group runs) and the group-run banner. The networking
// itself is crew.js; this file only draws and wires buttons. main.js hands in what it owns.
import { trailAhead } from './trails.js';
import { Doings, tabOf, whyNot } from './doings.js';
import { NIGHT, PLAY, nightHow, nightNews, nightWords } from './gamenight.js';
import { Voice, canTalk, micError } from './net/voice.js';
import * as THREE from '../vendor/three.module.min.js';
import { GESTURE, Gesture, SAID, SENT, meet } from './gesture.js';
import { Crew, REACTIONS, SAYINGS, DRAW_M, MAX_SHOWN, makeInvite, cleanInvite, validInvite, groundFit, raceTag, raceLog } from './crew.js';
import { GROUP } from './groupshot.js';
import { LocalTransport, SupabaseTransport } from './net/transport.js';
import { supabaseClient } from './net/client.js';
import { SUPABASE_URL, deviceId } from './online.js';
import { getDirty, fallDirty, getSnowy } from './grime.js';
import { WET } from './rain.js';
import { BREATH } from './breath.js';
import { buildRider, disposeRider, poseRider, jointsOf, poseFallen } from './model.js';
import { Fall } from './fall.js';
import { hang, HANG } from './lifts.js';
import { Airborne } from './airpose.js';
import { StyleView, packStyle } from './style.js';
import { Posture } from './posture.js';
import { Legs, Pedalling, FootDown, Dab, lookIn } from './legs.js';
import { aside, rollTo, ELBOW } from './elbow.js';
import { Kits } from './kits.js';
import { BIKE, gameWords, gameNews, letters } from './bikegame.js';
import { jamWords, jamNews } from './jam.js';
import { markText, showNews, showRows, showWords } from './slopestyle.js';
import { foxWords, foxNews, foxRows } from './foxtail.js';
import { HIDE, hideWords, hideNews, hideRows, secretOf, isHidden, shutEyes, rung, bellWords } from './hideseek.js';
import { GAME_RIDER, slalomNews, slalomRows, slalomWords, timeText } from './slalom.js';
import { RELAY, legAfter, relayNews, relayRows, relayTeam, relayTime, relayWords } from './relay.js';
import { DASH, dashNews, dashRows, dashTime, dashWords } from './dash.js';
import { FIELD, packWords, shortList } from './field.js';
import { FoxBrush } from './foxbrush.js';
import { inOrder } from './field.js';
import { SPOT, Spots, pointAt, spotWords, makeShaft, tintShaft, dropShaft, shaftWide } from './spot.js';
import { say, titled } from './controls.js';
import { CrewDay } from './crewday.js';
import { CrewGoals, CREW, farWords } from './crewgoals.js';
import { skyLine } from './crewsky.js';
import { BEST, CrewBests, newsWords, runWords, secsWords } from './crewbest.js';
import { KEPT, Friends, apartWords } from './friends.js';
import { FIND, bearing, outOfView, lost, layOut } from './finder.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FALL_M = 120;       // a friend's crash is worked out joint by joint within this
const MARK_M = 60;        // tyre tracks of other riders are laid within this
const TAG_M = 450;        // name tags out to here (a crew's: as far as they are drawn)

const VOICE_SAYS = { talking: '🎙 Talking', on: '🎙 Voice on', muted: 'Muted', calling: 'Connecting voice…', failed: 'Voice could not connect' };
// the crew's games: which tile calls each (src/doings.js), and its name in a sentence
const KINDS = { bike: ['crewBike', 'game of B-I-K-E'], jam: ['crewJam', 'trick jam'], fox: ['crewFox', 'game of Foxtail'], hide: ['crewHide', 'hide and seek'], slalom: ['crewSlalom', 'dual slalom'], dash: ['crewDash', 'race to a spot'], relay: ['crewRelay', 'relay'], show: ['crewShow', 'slopestyle contest'] };
export class Together {
  // h: { scene, camera, colors, settings, getRide, getBike, getWorld, toast, pop, fmtNear, fmtTime, routeKey,
  //      routeForKey, currentRoute, rideRoute(route, at), teleport(x, z, yaw), isOpen(id), togglePanel(id) }
  constructor(h) {
    this.kits = new Kits(h.freeJerseys);
    this.h = h; this.models = new Map(); this.tags = new Map(); this.crew = null; this.ready = false;
    this.v = new THREE.Vector3(); this.placeT = 0; this.listT = 0; this.local = [];
    this.arrows = new Map(); this.said = new Map(); this.zoneT = 0;   // out-of-view friends (src/finder.js); what each rider just said
    this.spots = new Spots(); this.shafts = new Map(); this.marks = [];   // spots pointed out (src/spot.js): their shafts of light, and those in reach, nearest first
    this.friends = new Friends({ store: this.store() }); this.noLine = new Set(); this.lineT = 0;   // who you rode with on other days, with their times and lines (src/friends.js)
    this.sign = new Gesture(); this.met = new Map();   // your own hand off the bar (src/gesture.js), and when you last met whose
    this.voice = new Voice({
      me: () => this.me().id, peers: () => (this.crew ? [...this.crew.peers.keys()] : []), allowed: () => !!(this.crew && this.crew.joined && this.crew.crew),
      send: (m, to) => this.crew && this.crew.send(m, to), onChange: () => this.renderVoice(), onEnd: (why) => this.h.toast(why, 3500),
    });
    this.bikeT = setInterval(() => { const c = this.crew; if (!c || !(c.bike || c.evening.night)) return; if (c.bike) c.tickBike(); c.evening.tick(); this.renderBike(); }, 250);
    this.voiceT = setInterval(() => { if (this.voice.state !== 'off') this.voice.pump(); }, 100);
    this.wire();
    // closing the tab: say goodbye now, so the others see you leave at once rather than after a timeout
    addEventListener('pagehide', () => { this.voice.stop(); if (this.crew) { this.crew.tellDay(true); this.crew.leaveRoom(); } });
    addEventListener('pageshow', (e) => { if (e.persisted) this.setOnline(); });   // back from the back/forward cache
    // switched apps / tabs: stay parked on the mountain for the others instead of vanishing
    document.addEventListener('visibilitychange', () => { this.voice.setAway(document.hidden); if (this.crew) this.crew.setAway(document.hidden); });
    // Esc while watching someone goes back to your own rider (not out of the ride)
    addEventListener('keydown', (e) => { if (e.code === 'Escape' && this.watch) { this.stopWatch(); e.stopImmediatePropagation(); } }, true);
  }
  get on() { return this.h.settings.online === '1' && !!SUPABASE_URL; }
  // Tests (and two tabs on one machine) can ride over BroadcastChannel: localStorage dirtline:rt = local.
  get localOnly() { try { return localStorage.getItem('dirtline:rt') === 'local'; } catch { return false; } }
  me() {
    const s = this.h.settings;
    let id = deviceId();
    if (this.localOnly) { id = sessionStorage.getItem('dirtline:tab') || crypto.randomUUID(); sessionStorage.setItem('dirtline:tab', id); }
    return { id, name: s.rider, frame: s.frame, jersey: s.jersey, helmet: s.helmet, rims: s.rims, you: s.you, bike: s.bike };
  }
  transport() { return () => (this.client && !this.localOnly ? new SupabaseTransport(this.client) : new LocalTransport()); }

  async start(place) {
    if (!this.on) { this.stop(); this.renderButton(); return; }
    if (!this.crew) {
      try { this.client = await supabaseClient(); } catch { this.client = null; }
      let store = null; try { store = localStorage; } catch { /* not allowed */ }
      this.crew = new Crew(this.transport(), this.me(), { onChange: (k, d) => this.changed(k, d), day: new CrewDay({ store }), friends: this.friends, mineNow: () => this.mineAre() });
      this.crew.ground = (lat, lon) => { const w = this.h.getWorld(), r = this.h.getRide(); if (!w || !r || !r.frame) return NaN; const l = r.frame.toLocal(lat, lon), y = w.height(l.x, l.z); return Number.isFinite(y) ? y : NaN; };
      this.crew.wayOf = (lat, lon, yaw) => { const w = this.h.getWorld(), r = this.h.getRide(); return w && w.index && r && r.frame ? trailAhead(w.index, r.frame, lat, lon, yaw) : null; };
    }
    const code = cleanInvite(place.crew || new URLSearchParams(location.search).get('crew') || this.crew.crew || '');
    // a page loaded in a background tab or on flaky wifi often fails the first handshake: try again before giving up
    const token = (this.attempt = (this.attempt || 0) + 1);
    for (const wait of [0, 3000, 10000]) {
      if (wait) await new Promise((r) => setTimeout(r, wait));
      if (token !== this.attempt || !this.on || !this.crew) return;
      try {
        if (validInvite(code)) await this.crew.setCrew(code, place.lat, place.lon);
        else await this.crew.place(place.lat, place.lon);
        this.renderButton(); this.renderPanel();
        return;
      } catch { /* retry */ }
    }
    this.h.toast('Riding solo: could not reach the other riders.');
    this.renderButton(); this.renderPanel();
  }
  stop() {
    this.voice.stop();
    if (this.crew) this.crew.leave();
    for (const m of this.models.values()) { this.h.scene.remove(m); disposeRider(m); }
    this.models.clear();
    for (const t of this.tags.values()) t.remove();
    this.tags.clear(); this.said.clear(); this.spots.clear(); this.showSpots(0); this.showArrows([], 0); this.openChat(false);
    this.stopWatch(); this.renderBike();
    this.local = [];
    $('groupBanner').classList.add('hide');
  }
  setOnline() { const r = this.h.getRide(); if (this.on && r) this.start(r.place); else this.stop(); this.renderButton(); }
  rename() { const s = this.h.settings; if (this.crew) this.crew.rename(s.rider, { frame: s.frame, jersey: s.jersey, helmet: s.helmet, rims: s.rims, you: s.you, bike: s.bike }); }

  changed(k, d) {
    if (k === 'night') return this.nightNews(d);
    if (k === 'nightgame') { this.nightCall(d); return; }
    if (k === 'voice') { if (!this.h.noVoice) this.voice.receive(d.m, d.from); return; }
    if (k === 'say' && this.h.noChat && this.h.noChat()) return;
    if (k === 'room' && this.voice.state !== 'off') this.voice.pump();
    if (k === 'peers' || k === 'room' || k === 'status') { this.renderButton(); if (this.h.isOpen('crew')) this.renderPanel(); }
    if (k === 'links' && this.h.isOpen('crew')) this.renderPanel();
    if (k === 'feed' && d && (d.kind === 'join') && !this.quietUntil) this.h.toast(`${d.name} is riding here`, 2200);
    if (k === 'feed' && this.h.isOpen('crew')) this.renderFeed();
    if (k === 'peers') this.dayOver();
    if (k === 'react') { this.bubble(d.id, d.e); this.theySign(d.id, SENT[d.e]); }
    if (k === 'say') this.theySign(d.id, SAID[d.i]);
    if (k === 'spot' && this.spots.put(d.id, d.name, { lat: d.lat, lon: d.lon, k: d.k }, performance.now())) { this.theySign(d.id, 'point'); this.h.toast(spotWords(d.name, d.k), 2600); if (this.h.ping) this.h.ping(); }
    // what a friend just landed: over their head or on their arrow (not a line for one you can't see: that would be all day)
    if (k === 'trick') { if (this.h.landedBy) this.h.landedBy(d); this.bubble(d.id, `${d.text} +${d.points}`, true); this.trickLead(d, `${d.name} takes the trick lead`); if (this.h.isOpen('crew')) this.renderTricks(); }
    if (k === 'ball' && this.h.ballFrom) this.h.ballFrom(d);
    if (k === 'hit' && this.h.ballHit) this.h.ballHit(d);
    if (k === 'far' && this.h.flewFar) this.h.flewFar(d);
    if (k === 'trap' && this.h.trapHeard) this.h.trapHeard(d);
    if (k === 'trail' && this.h.friendDrew) this.h.friendDrew(d);
    if (k === 'plan' && this.h.friendPlans) this.h.friendPlans(d);
    if (k === 'again' && this.h.friendAgain) this.h.friendAgain(d);
    if (k === 'pose' && this.h.pose) this.h.pose(d.name);
    if (k === 'sky') { if (this.h.crewSky) this.h.crewSky(d); if (this.h.isOpen('crew')) this.renderPanel(); }
    if (k === 'newcomer') { this.tellBests(d); const f = this.h.myFire && this.h.myFire(); if (f) this.crew.tellFire(f, d); const g = this.h.myBag && this.h.myBag(); if (g) this.crew.tellBag(g, d); const u = this.h.myPump && this.h.myPump(); if (u) this.crew.tellPump(u, d); if (this.h.tellNotes) this.h.tellNotes(d); }
    if (k === 'note' && this.h.friendNotes) this.h.friendNotes(d);
    if (k === 'fire' && this.h.friendFire && this.h.friendFire(d)) { this.spots.put(d.id, d.name, { lat: d.lat, lon: d.lon, k: SPOT.FIRE }, performance.now()); this.crew.addFeed({ name: d.name, text: 'lit a campfire', kind: 'spot', id: d.id }); }
    if (k === 'bag' && this.h.friendBag && this.h.friendBag(d)) { this.crew.addFeed({ name: d.name, text: 'put up an air bag', kind: 'spot', id: d.id }); if (this.h.isOpen('crew')) this.renderPanel(); }
    if (k === 'pump' && this.h.friendPump && this.h.friendPump(d)) { this.crew.addFeed({ name: d.name, text: 'set up a pump track', kind: 'spot', id: d.id }); if (this.h.isOpen('crew')) this.renderPanel(); }
    if (k === 'pumpoff' && this.h.friendPump) this.h.friendPump(d, true);
    if (k === 'pumplap' && this.h.friendLap) this.h.friendLap(d);
    if (k === 'bagoff' && this.h.friendBag) this.h.friendBag(d, true);
    if (k === 'best') { this.bestNews(d); if (this.h.isOpen('crew')) this.renderBests(); }
    if (k === 'ask') { const l = this.h.lineOf && this.h.lineOf(d.key); if (l) this.crew.sendLine(d.id, d.key, l.secs, l.ghost); }
    if (k === 'line') { if (d.ghost) this.friends.keep(d.id, d.key, d.secs, d.ghost); else this.noLine.add(`${d.id}|${d.key}|${((this.crew.best.who.get(d.id) || {}).t || new Map()).get(d.key)}`); }
    if (k === 'line' && !d.quiet) { if (!d.ghost || !this.h.raceLine(d)) this.h.toast(`${d.name}'s line did not come through. Try again in a moment.`); }
    if (k === 'bike') this.bikeNews(d);
    if (k === 'day') this.pastDay = d;
    if (k === 'say' && this.h.ping) this.h.ping();
    if (k === 'say' && !this.bubble(d.id, d.text, true)) this.h.toast(`${d.name}: ${d.text}`, 2600);   // (over their head or on their arrow, or else as a line)
    if (k === 'group') { this.renderBanner(); if (this.h.isOpen('crew')) this.renderPanel(); if (this.onGroup) this.onGroup(); }
  }

  theySign(id, kind) { const m = this.models.get(id); if (m && kind) m.userData.spin.sign.start(kind); }
  // your own landing: points when someone rides with you (null otherwise)
  landed(ev) { const got = this.crew && this.on ? this.crew.trick(ev) : null; if (got) { this.trickLead(got, 'You take the trick lead'); if (this.h.isOpen('crew')) this.renderTricks(); } return got; }
  trickLead(got, words) { if (got.lead) this.h.toast(`${words}: ${got.row.total.toLocaleString('en-US')} to ${got.from.total.toLocaleString('en-US')}`, 2600); }
  // the day's card (src/crewday.js): its button is there once somebody has ridden along for a while, and is pointed out once when they have gone
  dayRows() { const c = this.crew; if (!c) return null; if (!c.day.ready) return this.pastDay || null; c.tellDay(true); return c.day.rows(c.me); }
  renderDay() { const c = this.crew; $('crewDay').classList.toggle('hide', !(c && (c.day.ready || this.pastDay))); }
  // today's goals for whoever rides together (src/crewgoals.js), and what was just reached
  goalRows() { const c = this.crew; return c && c.day ? c.day.rows(c.me).map((r) => ({ ...r, here: r.you || c.peers.has(r.id) })) : null; }
  goalLook(now) {
    if (now - (this.goalT || 0) < CREW.LOOK) return; this.goalT = now; const G = this.goals ||= new CrewGoals({ store: this.store() }), got = G.look(this.goalRows());
    for (const { g, goal } of got) { this.h.toast(`${G.all ? 'All three crew goals done' : 'Crew goal done'}: ${g.words(goal, this.h.units())}`, 4500); if (this.h.goal) this.h.goal(); }
    if (this.h.isOpen('crew')) this.renderGoals();
  }
  renderGoals() {
    const c = this.crew, el = $('crewGoals'), G = this.goals ||= new CrewGoals({ store: this.store() }), on = !!c && !!c.day && (c.peers.size > 0 || c.day.ready); el.classList.toggle('hide', !on); if (!on) return;
    const f = this.h.units(), html = `<h3>Crew goals today</h3>` + G.list(this.goalRows()).map((s) => `<div class="goal${s.done ? ' done' : ''}"><span>${esc(s.g.words(s.goal, f))}<small>${s.done ? 'Done' : esc(farWords(s.g, s, f))}</small></span><i><u style="width:${Math.round(s.share * 100)}%"></u></i></div>`).join(''); if (el._html !== html) el.innerHTML = el._html = html;
  }
  store() { try { return localStorage; } catch { return null; } }
  dayOver() {
    const c = this.crew, here = !!c && c.peers.size > 0; if (here) { this.wasHere = true; return; } if (!this.wasHere || !c || c.status !== 'live') return; this.wasHere = false;
    if (c.day.ready && c.day.me.dist > 1000 && this.daySaid !== c.day.line) { this.daySaid = c.day.line; this.h.toast('Your crew day card is ready, under Riders', 4500); }
  }
  renderTricks() {
    const rows = this.crew ? this.crew.trickBoard() : [], el = $('crewTricks'); el.classList.toggle('hide', !rows.length);
    el.innerHTML = rows.length ? `<h3>Trick session</h3>` + rows.slice(0, 5).map((r, i) => `<div class="tr${r.you ? ' me' : ''}"><b>${i + 1}</b><span>${esc(r.you ? 'You' : r.name)}<small>best: ${esc(r.best.words)}</small></span><em>${r.total.toLocaleString('en-US')}</em></div>`).join('') : '';
  }

  // standing where a friend stands (you both just started here): roll aside, unless you ride off first. Called between the
  // bike's own steps, because update() below sees it at the pose it is drawn in.
  elbow(dt, now) {
    const ride = this.h.getRide(), bike = this.h.getBike(), world = this.h.getWorld(), p = bike.p;
    if (!this.crew || !world || ride.lift || ride.hold || ride.still || this.watch || bike.crashed > 0 || !bike.grounded || bike.speed > ELBOW.STILL) { this.roll = null; if (bike.speed > ELBOW.STILL) this.rolls = 0; return; }
    if (!this.roll && this.local.length && (this.rolls || 0) < ELBOW.TRIES && now - (this.elbowT || 0) > 400) {
      this.elbowT = now;
      this.roll = aside({ id: this.crew.me.id, x: p.x, z: p.z, yaw: bike.yaw, speed: bike.speed }, this.local.filter((r) => !r.s.lift).map((r) => ({ id: r.id, x: r.x, z: r.z, speed: r.s.speed })), (x, z) => world.height(x, z));
      if (this.roll) this.rolls = (this.rolls || 0) + 1;
    }
    const to = this.roll; if (!to) return;
    if (!rollTo(p, to, dt)) this.roll = null;
    p.y = world.height(p.x, p.z);
  }
  // their bike and rider, built when they are first seen or have changed how they look
  modelOf(r) {
    let m = this.models.get(r.id); const look = `${r.frame}|${r.jersey}|${r.helmet}|${r.rims}|${r.you || ''}|${r.bike || ''}`; if (m && m.userData.look === look) return m;
    if (m) { this.h.scene.remove(m); disposeRider(m); }
    m = buildRider(this.h.look(r));
    m.userData.look = look; m.userData.spin = { wheel: 0, legs: new Legs(), eye: new Pedalling(), fly: new Airborne(), sign: new Gesture(), style: new StyleView() };
    this.h.scene.add(m); this.models.set(r.id, m); return m;
  }
  // In a replay (src/company.js) nobody is drawn where they are now but where they were then: past: [{ id, who, f }], put(model, f, id) poses one.
  // They may have left since.
  showPast(past, put) {
    for (const m of this.models.values()) m.visible = false; const cam = this.h.camera, names = $('rpTags'); cam.updateMatrixWorld();
    for (const r of past) {
      const m = this.modelOf(r.who); m.visible = true; put(m, r.f, r.id); r.model = m; this.v.set(r.f.x, r.f.y + 2.3, r.f.z).project(cam);
      let t = names.querySelector(`[data-id="${CSS.escape(r.id)}"]`); if (!t) { t = document.createElement('div'); t.className = 'rtag'; t.dataset.id = r.id; t.innerHTML = `<b>${esc(r.who.name)}</b>`; names.appendChild(t); }
      t.style.display = r.me || this.v.z >= 1 || Math.abs(this.v.x) >= 1.1 || Math.abs(this.v.y) >= 1.1 ? 'none' : '';
      t.style.transform = `translate(${(this.v.x * 0.5 + 0.5) * innerWidth}px, ${(-this.v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
    }
    for (const t of names.children) if (!past.some((r) => r.id === t.dataset.id)) t.style.display = 'none';
  }
  // the replay is over: whoever is not here any more goes
  endPast() {
    const here = (id) => this.crew && this.crew.peers.has(id);
    for (const [id, m] of this.models) { m.userData.fall = null; m.userData.posed = false; m.userData.fit = undefined; if (!here(id)) { this.h.scene.remove(m); disposeRider(m); this.models.delete(id); } }
    $('rpTags').textContent = '';
  }
  tagOf(r) {
    let tag = this.tags.get(r.id); if (!tag) { tag = document.createElement('div'); tag.className = 'rtag'; $('tags').appendChild(tag); this.tags.set(r.id, tag); }
    if (tag.dataset.name !== r.name) { tag.dataset.name = r.name; tag.innerHTML = `<b>${esc(r.name)}<small></small></b><i></i>`; } return tag;
  }
  // ---------- per frame ----------
  update(dt, now, drawn = true) {
    const ride = this.h.getRide(), bike = this.h.getBike(), crew = this.crew;
    if (!crew || !ride || !bike || document.hidden) return;   // hidden: you're parked as away (setAway)
    crew.heal(); this.goalLook(now); this.keepLines(now);
    if (this.watch) this.watchTick();
    const fr = ride.frame, g = fr.toGeo(bike.p.x, bike.p.z);
    if (now - this.placeT > 2000) { this.placeT = now; crew.place(g.lat, g.lon).catch(() => {}); }
    const run = ride.run && ride.run.state === 'running' ? ride.run : null, solo = !(ride.run && ride.run.race), race = run ? this.raceMe(run) : null;
    crew.tick({ lat: g.lat, lon: g.lon, y: bike.p.y, yaw: bike.yaw, speed: ride.still ? 0 : bike.speed, pitch: bike.pitch, lean: bike.lean, crashed: bike.crashed > 0, air: !bike.grounded, lift: !!ride.lift, run: !!run, race, crouch: Math.max(bike.charge || 0, bike.grounded ? 0 : 0.25),
      steer: bike.steer, susp: bike.susp, spin: bike.crashSpin, fwd: this.h.fwdLean ? this.h.fwdLean() : 0, skid: bike.skid, up: bike.up, style: packStyle(bike.sty) });
    // remote riders, nearest first
    let rs = crew.riders(now).map((r) => { const l = fr.toLocal(r.s.lat, r.s.lon); return { ...r, x: l.x, z: l.z, d: Math.hypot(l.x - bike.p.x, l.z - bike.p.z) }; }).sort((a, b) => a.d - b.d);
    const hs = this.hideOn(), all = rs; if (hs) { this.hideBells(hs, all, fr); rs = all.filter((r) => { const k = secretOf(hs, crew.me.id, r.id); r.secret = !!k; return k !== 'gone'; }); }
    this.local = hs ? rs.filter((r) => !r.secret) : rs; if (!drawn) return;   // (a replay is open: showPast)
    const seen = new Set(), out = [], tagM = crew.crew ? DRAW_M : TAG_M, slow = now - (this.farT || 0) > 250; if (slow) this.farT = now;
    if (slow || rs.some((r) => !this.kits.shown.has(r.id))) this.kits.deal(this.h.settings.jersey, rs);
    for (const r of rs) r.jersey = this.kits.of(r);
    const cam = this.h.camera, W = innerWidth, H = innerHeight, fox = this.foxId();
    rs.forEach((r, i) => {
      if (r.d > DRAW_M || i >= MAX_SHOWN) return;
      seen.add(r.id);
      const m = this.modelOf(r), s = r.s, world = this.h.getWorld();
      m.visible = true;
      // their height came from their copy of the ground; sit the wheels on ours so nobody floats or sinks
      if (world && world.level) world.level(s.lift ? Infinity : s.y); const gy = s.air || s.lift || !world ? NaN : world.height(r.x, r.z);
      s.y = groundFit(m.userData, s.y, gy, dt);
      // on a lift: on a chair of the one that stands here, their bike hung beside it
      const seat = s.lift && world && world.liftLines ? world.liftLines.hail(r.id, r.x, r.z, () => this.h.look(r).jersey, (s.lag || 0) / 1000) : null, o = seat && seat.o;
      if (o) { r.seat = seat; r.x = o.x; r.z = o.z; r.d = Math.hypot(r.x - bike.p.x, r.z - bike.p.z); s.y = o.y - HANG; s.yaw = Math.atan2(-o.dx, -o.dz); s.pitch = s.lean = 0; m.userData.fit = 0; }
      // a crash near enough to see: they fall over your own ground, from the pose they were last seen in (src/fall.js)
      const u = m.userData;
      if (!s.crashed) { u.fall = null; u.ran = s.speed; } else if (!u.fall && u.posed && !u.wasCrash && world && r.d < FALL_M) { const v = Math.max(u.ran || 0, s.speed); u.fall = new Fall(jointsOf(m), { x: -Math.sin(s.yaw) * v, y: 0, z: -Math.cos(s.yaw) * v }, s.lean < 0 ? -1 : 1); if (this.h.keepFall) this.h.keepFall(u.fall); }
      m.position.set(r.x, s.y + (s.lift || !world ? u.seat = 0 : world.sit(u, r.x, r.z, dt, s.yaw, s.air)), r.z);
      m.rotation.order = 'YXZ';
      // the same pose the local rider gets: crash tumble, steering, suspension, body fore/aft
      m.rotation.set(s.pitch, s.yaw, s.crashed ? -1.3 * Math.min(1, s.spin || 1) : -s.lean);
      const sp = m.userData.spin;
      sp.wheel += (s.speed / 0.36) * dt;
      const pedal = sp.eye.see(dt, s.speed, s.pitch || 0, !s.air && !s.lift), crank = sp.legs.step(dt, { pedal, speed: s.speed, lean: s.lean || 0, grounded: !s.air, crashed: !!s.crashed }), fly = sp.fly.step(dt, !!s.air && !s.lift && !s.crashed, s.pitch || 0, s.lean || 0);
      sp.foot ||= new FootDown(); if (s.lift || !world) sp.foot = new FootDown(); else sp.foot.step(dt, { speed: s.speed, pedal, grounded: !s.air, crashed: !!s.crashed }, { x: r.x, y: m.position.y, z: r.z, yaw: s.yaw }, (x, z) => world.top(x, z));
      const look = s.air || s.crashed ? 0 : lookIn(s.speed, s.lean || 0), sty = sp.style.step(dt, s.crashed ? 0 : s.style), up = s.air ? 0 : s.up, lean = s.crashed ? 0 : s.lean || 0;
      const sits = (sp.posture ||= new Posture()).step(dt, { kind: u.kind, speed: s.speed, pitch: s.air ? 0 : s.pitch || 0, pedal, grounded: !s.air && !s.lift, crashed: !!s.crashed, busy: s.crouch > 0.3 || up > 0.05 });
      const dab = (sp.dab ||= new Dab()).step(dt, { speed: s.speed, lean, skid: s.skid || 0, grounded: !s.air && !s.lift, crashed: !!s.crashed, free: !(up > 0.05) });
      poseRider(m, { ...sits, foot: sp.foot, dab, wheel: sp.wheel, crank, crouch: s.crouch, steer: s.steer, susp: s.susp, crashed: s.crashed, spin: s.spin, fwdLean: s.fwd, wind: s.speed, lean, look, air: fly.k, airRef: fly.ref, airRoll: fly.roll, up, sign: sp.sign.step(dt, s.crashed || s.air || s.up > 0.1).pose, style: sty });
      if (u.fall) { u.fall.step(world, dt); poseFallen(m, u.fall.p, u.fall.o, u.fall.t, sp.wheel); if (this.h.thuds) this.h.thuds(u.fall, Math.max(0, 1 - r.d / 60)); }
      u.posed = true; if (!s.lift && !s.crashed) getDirty(u.grime.value, s.air ? 0 : s.speed * dt, {}, WET[0], WET[3]);
      if (WET[3] > 0 || u.grime.value[3] > 0) { if (s.crashed && !u.fellSnow) fallDirty(u.grime.value, WET[0], WET[3]); u.fellSnow = !!s.crashed; getSnowy(u.grime.value, dt, { speed: s.speed }, WET[3], WET[1]); }
      if (o) hang(m.userData, seat.P.kind, seat.seat);
      // as a frame of a recording (src/replay.js), for your replays
      r.f = s.lift || s.away || r.secret ? null : { x: r.x, y: s.y, z: r.z, yaw: s.yaw, pitch: s.pitch, lean, steer: s.steer, susp: s.susp, crouch: s.crouch, wheel: sp.wheel, crank, crash: s.crashed ? 1 : 0, spin: s.spin, speed: s.speed, fwd: s.fwd, sf: s.susp, sr: s.susp, da: s.steer * 0.35, stance: 0.4, look, stand: 0, air: fly.k, ref: fly.ref, roll: fly.roll, fall: u.fall ? u.fall.id : 0, ft: u.fall ? u.fall.t : 0, up, bars: sty.bars, tail: sty.tail, sup: sty.sup, noh: sty.noh, skid: s.skid || 0 };
      if (this.h.breath && !s.crashed && r.d < BREATH.FAR) this.h.breath(m, s.yaw, s.speed, dt);
      this.dirt(m, r, s, dt);
      // name tag
      const tag = this.tagOf(r);
      if (slow) { const sm = tag.querySelector('small'), far = r.d > FIND.NEAR ? this.h.fmtNear(r.d) : ''; if (sm.textContent !== far) sm.textContent = far; }
      tag.classList.toggle('away', !!s.away); tag.classList.toggle('talk', this.voice.of(r.id) === 'talking'); tag.classList.toggle('fox', r.id === fox); tag.classList.toggle('train', !!this.h.inTrain && this.h.inTrain(r.id));
      this.v.set(r.x, s.y + 1, r.z).applyMatrix4(cam.matrixWorldInverse);
      const way = bearing(this.v.x, this.v.z), depth = -this.v.z, ear = this.v.length();   // (heard from the camera: it rides a few metres behind you)
      this.v.set(r.x, s.y + 2.3, r.z).project(cam);
      out.push({ id: r.id, secret: r.secret, name: r.name, jersey: r.jersey, d: r.d, way, out: outOfView(this.v.x, depth, this.arrows.has(r.id)), pan: Math.sin(way), ear: Math.max(1, ear - 4), s });
      const vis = !r.secret && r.d < tagM && !out[out.length - 1].out && this.v.z < 1 && Math.abs(this.v.x) < 1.1 && Math.abs(this.v.y) < 1.1;
      tag.style.display = vis ? '' : 'none';
      if (vis) { tag.style.transform = `translate(${(this.v.x * 0.5 + 0.5) * W}px, ${(-this.v.y * 0.5 + 0.5) * H}px) translate(-50%, -100%)`; tag.style.opacity = r.d < 150 ? 1 : 0.75; }
    });
    for (const [id, m] of this.models) if (!seen.has(id)) { if (!crew.peers.has(id)) { this.h.scene.remove(m); disposeRider(m); this.models.delete(id); } else m.visible = false; }
    for (const [id, t] of this.tags) if (!seen.has(id)) { if (!crew.peers.has(id)) { t.remove(); this.tags.delete(id); } else t.style.display = 'none'; }
    if (this.h.hear) this.h.hear(out.filter((r) => !r.s.away && !r.s.lift).map((r) => ({ id: r.id, d: r.ear, pan: r.pan, speed: r.s.speed, air: r.s.air, crashed: r.s.crashed, skid: r.s.skid })).sort((a, b) => a.d - b.d));
    const mate = this.mateId();
    this.showArrows(this.watch ? [] : [...this.showFox(dt, fox, rs, out, tagM), ...this.showMate(mate, rs, out, tagM), ...lost(out.filter((r) => !r.secret && r.id !== fox && r.id !== mate), !!crew.crew, DRAW_M), ...this.showSpots(now)], now);
    // group run countdown banner and the live race order
    if (crew.group && now - this.listT > 250) { this.listT = now; this.renderBanner(); if (solo) this.renderRace(run, now); }
    else if (!crew.group && solo && this.raceShown) this.renderRace(null, now);
  }
  // hide and seek (src/hideseek.js): how it stands, or null; whether your eyes are shut; m you are too far off to hide
  hideOn() { const b = this.crew && this.crew.bike; return b && b.s.k === 'hide' ? b.s : null; }
  shutEyes() { const s = this.hideOn(); return !!s && shutEyes(s, this.crew.me.id); }
  hideOut() { const s = this.hideOn(), ride = this.h.getRide(), bike = this.h.getBike(); if (!s || !s.h || !ride || !bike) return 0; const q = ride.frame.toLocal(s.h[0] / 1e6, s.h[1] / 1e6), d = Math.hypot(q.x - bike.p.x, q.z - bike.p.z) - HIDE.R; return d > 0 ? Math.ceil(d) : 0; }
  // the bells: one rings where each hidden rider is, all at the same moment for everybody
  hideBells(s, rs, fr) {
    const b = this.crew.bike, n = s.ph === 'seek' ? rung(b.ends - this.crew.clock()) : 0, was = this.bellAt; this.bellAt = { id: s.id, n }; if (!was || was.id !== s.id || n <= was.n) return;
    const me = this.crew.me.id, rings = rs.filter((r) => isHidden(s, r.id)).map((r) => { this.v.set(r.x, r.s.y + 1, r.z).applyMatrix4(this.h.camera.matrixWorldInverse); return { d: r.d, way: bearing(this.v.x, this.v.z) }; });
    if (isHidden(s, me)) { rings.unshift({ d: 4, way: 0 }); this.bell = null; } else if (rings.length) this.bell = { words: bellWords(rings[0].way, rings[0].d), until: this.crew.clock() + HIDE.RING };
    rings.forEach((r, i) => setTimeout(() => { if (this.h.cowbell) this.h.cowbell(r.d, Math.sin(r.way), i); }, i * 650));
  }
  // who wears the tail in a game of Foxtail (src/foxtail.js), or null
  foxId() { const b = this.crew && this.crew.bike; return b && b.s.k === 'fox' ? b.s.tail : null; }
  // the tail itself on whoever has it, and an arrow to them while you are after it, however far off they are
  showFox(dt, fox, rs, out, tagM) {
    if (fox || this.brush) { this.brush ||= new FoxBrush(this.h.scene); this.brush.update(dt, fox ? (fox === this.crew.me.id ? this.h.rider() : this.models.get(fox)) : null); }
    const r = fox && this.crew.inBike() && rs.find((x) => x.id === fox); if (!r) return [];
    const seen = out.find((x) => x.id === fox); if (seen) return seen.out || r.d >= tagM ? [{ ...seen, fox: true }] : [];
    this.v.set(r.x, r.s.y + 1, r.z).applyMatrix4(this.h.camera.matrixWorldInverse); return [{ id: r.id, name: r.name, jersey: r.jersey, d: r.d, way: bearing(this.v.x, this.v.z), fox: true }];
  }
  // ... and to who brings you the baton
  showMate(id, rs, out, tagM) {
    const r = id && rs.find((x) => x.id === id); if (!r) return []; const seen = out.find((x) => x.id === id); if (seen) return seen.out || r.d >= tagM ? [{ ...seen, mate: true }] : [];
    this.v.set(r.x, r.s.y + 1, r.z).applyMatrix4(this.h.camera.matrixWorldInverse); return [{ id: r.id, name: r.name, jersey: r.jersey, d: r.d, way: bearing(this.v.x, this.v.z), mate: true }];
  }
  // this rider's own timed run: its tag, progress and clock, logged so others' gaps can be measured
  // the others in the group run you ride: { name, times: when they came by each split, and at the bottom; null: not yet }
  racing(run, own = false) {
    const g = this.crew && this.crew.group; if (!g || !g.joined || g.key !== this.h.routeKey(run.route)) return []; const at = run.splits.places.map((s) => this.crew.passed(s, own)), end = this.crew.passed(run.route.len, own);
    return end.map((p, i) => ({ name: p.name, times: [...at.map((L) => L[i].t), p.time] }));
  }
  raceMe(run) {
    if (this.myRun !== run) { this.myRun = run; this.myRace = {}; this.myTag = raceTag(this.h.routeKey(run.route)); }
    const race = { tag: this.myTag, at: run.at, t: run.t };
    raceLog(this.myRace, race);
    return race;
  }
  // During a group run you're riding, or a race (field: src/field.js fieldRows): where everyone is, nearest the finish first, with
  // time gaps. All the rows, in order
  renderRace(run, now, field = []) {
    const el = $('runRace'), g = this.crew && this.crew.group;
    const mine = this.myRace && this.myRace.race, group = !!(run && g && g.joined && g.key === this.h.routeKey(run.route)), on = !!(run && mine && (group || field.length));
    if (!on) { if (this.raceShown) { el.classList.add('hide'); el.innerHTML = ''; this.raceShown = false; } return []; }
    const me = { at: run.at, t: run.t, hist: mine.hist }, rows = inOrder([...(group ? this.crew.race(me, now) : [{ id: this.crew ? this.crew.me.id : 'you', name: 'You', you: true, at: me.at, t: me.t, gap: 0 }]), ...field]);
    if (rows.length < 2) { el.classList.add('hide'); this.raceShown = false; return rows; }
    // you and the riders either side of you; the leader always
    const i = rows.findIndex((r) => r.you), keep = rows.filter((r, k) => k === 0 || Math.abs(k - i) <= 1 || (i === 0 && k <= 2));
    el.innerHTML = keep.map((r) => `<div class="rr${r.you ? ' me' : ''}"><b>${r.place}</b><span>${esc(r.you ? 'You' : r.name)}</span><em>${r.done ? this.h.fmtTime(r.time) : r.you ? `${r.place}/${rows.length}` : r.gap == null ? '' : `${r.gap < 0 ? '−' : '+'}${Math.abs(r.gap).toFixed(1)} s`}</em></div>`).join('');
    el.classList.remove('hide'); this.raceShown = true; return rows;
  }
  // Dust from other riders, like your own (src/fx.js kick): skids, loose ground, a dry trail at speed, a puff on landing, a burst
  // on a crash. Only close by (< 150 m), where you'd see it.
  dirt(m, r, s, dt) {
    const u = m.userData, emit = this.h.dust;
    if (!emit || r.d > 150) { if (this.h.unmark) this.h.unmark(r.id); u.wasAir = s.air; u.wasCrash = s.crashed; return; }
    const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw), ground = !s.air && !s.lift;
    if (s.speed > 3 && this.h.kick) this.h.kick(r.x, s.y, r.z, fx, fz, { speed: s.speed, grounded: ground, crashed: s.crashed, skid: s.skid }, dt);
    // and their tyre tracks, where you would see them
    if (this.h.mark) { if (ground && !s.crashed && s.speed > 1.5 && r.d < MARK_M) this.h.mark(r.id, r.x, r.z, s.yaw, s.skid || 0); else this.h.unmark(r.id); }
    if (u.wasAir && ground && s.speed > 4) emit(r.x, s.y, r.z, 8, 1.6, 0.8);
    if (s.crashed && !u.wasCrash) emit(r.x, s.y, r.z, 24, 2.2, 1.2);
    u.wasAir = s.air; u.wasCrash = s.crashed;
  }
  // ---------- watching another rider ----------
  startWatch(id) {
    const r = this.local.find((x) => x.id === id); if (!r) return;
    this.watch = id; this.watchIn = this.inputNow();
    if (this.h.isOpen('crew')) this.h.togglePanel('crew');
    this.h.camReset(); this.renderWatch();
    $('watchBar').classList.remove('hide'); document.body.classList.add('watching');
  }
  stopWatch(msg) {
    if (!this.watch) return;
    this.watch = null; this.h.camReset();
    $('watchBar').classList.add('hide'); document.body.classList.remove('watching');
    if (msg) this.h.toast(msg, 2200);
  }
  nextWatch() {
    const near = this.local.filter((r) => r.d <= DRAW_M); if (!near.length) return;
    const i = near.findIndex((r) => r.id === this.watch);
    this.startWatch(near[(i + 1) % near.length].id);
  }
  inputNow() { const i = this.h.input ? this.h.input() : null; return !!(i && (i.pedal || i.brake || Math.abs(i.steer) > 0.1 || i.hop)); }
  watchTick() {
    // touching the controls takes you back to your own bike
    const busy = this.inputNow();
    if (busy && !this.watchIn) { this.stopWatch(); return; }
    this.watchIn = busy;
    if (performance.now() - (this.watchUiT || 0) > 250) { this.watchUiT = performance.now(); this.renderWatch(); }
  }
  // what the camera follows while watching: the rider as drawn, shaped like your own bike state
  watchTarget() {
    if (!this.watch) return null;
    const r = this.local.find((x) => x.id === this.watch);
    if (!r || r.d > DRAW_M) { const p = this.crew && this.crew.peers.get(this.watch); this.stopWatch(`${p ? p.name : 'That rider'} is out of sight.`); return null; }
    const s = r.s, sp = s.speed || 0;
    return { p: { x: r.x, y: s.y, z: r.z }, v: { x: -Math.sin(s.yaw) * sp, y: 0, z: -Math.cos(s.yaw) * sp }, yaw: s.yaw, pitch: s.pitch || 0, lean: s.lean || 0, crashed: s.crashed ? 1 : 0, grounded: !s.air, onTrail: true, speed: sp, lift: r.seat ? Object.assign(this.liftView ||= {}, { kind: r.seat.P.kind }) : (this.liftView = null) };
  }
  nameOf(id) { const p = this.crew && this.crew.peers.get(id); return p ? p.name : 'a friend'; }
  renderWatch() {
    const r = this.local.find((x) => x.id === this.watch); if (!r) return;
    const kmh = this.h.settings.units === 'imperial' ? `${Math.round(r.s.speed * 2.23694)} mph` : `${Math.round(r.s.speed * 3.6)} km/h`;
    $('wbText').innerHTML = `Watching <b>${esc(r.name)}</b> · ${r.s.lift ? 'on the lift' : kmh}${r.s.away ? ' · away' : ''}`;
    $('wbNext').classList.toggle('hide', this.local.filter((x) => x.d <= DRAW_M).length < 2);
  }
  // riders in this frame's coordinates, for the minimap and trail map
  dots() { return this.local.map((r) => ({ x: r.x, z: r.z, name: r.name, color: this.h.colors.jersey[r.jersey] || '#1f6feb' })).concat(this.marks.map((m) => ({ x: m.x, z: m.z, name: m.goal ? (m.name === 'the flags' ? 'The flags' : 'The finish') : m.own ? 'Your mark' : `${m.name}'s mark`, color: m.color, mark: true }))); }

  // A group photo of whoever stands near you (src/groupshot.js): everybody's game takes its own after the countdown
  groupPhoto() {
    const ride = this.h.getRide(), bike = this.h.getBike(), c = this.crew; if (!ride || !bike || !this.on || !c || !c.joined) return false;
    if (!c.crew) { this.h.toast('Group photos are for private crews. Make one under Riders.', 3000); return false; }
    if (!this.local.some((r) => r.d < GROUP.NEAR && !r.lift && !r.seat)) { this.h.toast('Roll up to a friend first: a group photo takes two.', 2600); return false; }
    const g = ride.frame.toGeo(bike.p.x, bike.p.z); if (!this.h.pose('', true) || !c.pose({ lat: g.lat, lon: g.lon })) return false; this.h.pose(''); return true;
  }
  // Point a spot out: the next jump in front of you, or where you stand; at: a place on the map
  pointOut(at = null) {
    const ride = this.h.getRide(), bike = this.h.getBike(), world = this.h.getWorld(), c = this.crew; if (!ride || !bike || !world || !this.on || !c || !c.joined) return false;
    const s = at ? { x: at.x, z: at.z, k: 0 } : pointAt({ x: bike.p.x, z: bike.p.z, yaw: bike.yaw }, world.features.list), g = ride.frame.toGeo(s.x, s.z);
    if (!c.spot({ lat: g.lat, lon: g.lon, k: s.k })) return false;
    this.spots.put('me', this.h.settings.rider || 'You', { lat: g.lat, lon: g.lon, k: s.k, own: true }, performance.now());
    const n = c.peers.size; this.sign.start('point'); this.h.toast(n ? `Marked ${SPOT.WORDS[s.k]} for ${n === 1 ? this.nameOf([...c.peers.keys()][0]) : `${n} riders`}` : `Marked ${SPOT.WORDS[s.k]}. Friends who ride here see it.`, 2200);
    return true;
  }
  // the marks' shafts of light and names; -> arrows to the one nearest out of view
  showSpots(now) {
    const ride = this.h.getRide(), bike = this.h.getBike(), world = this.h.getWorld(), cam = this.h.camera, W = innerWidth, H = innerHeight, arrows = [];
    if (this.crew) for (const id of [...this.spots.map.keys()]) if (id !== 'me' && id !== 'goal' && !this.crew.peers.has(id)) this.spots.drop(id);
    this.marks = ride && bike && world && this.spots.map.size ? this.spots.tick(now, bike.p.x, bike.p.z, (m) => ride.frame.toLocal(m.lat, m.lon)) : [];
    const keep = new Set(this.marks.map((m) => m.id));
    for (const [id, s] of this.shafts) if (!keep.has(id)) { dropShaft(s.mesh); s.tag.remove(); this.shafts.delete(id); }
    for (const m of this.marks) {
      const r = this.local.find((q) => q.id === m.id); m.jersey = m.own ? this.h.settings.jersey : r ? r.jersey : m.jersey; m.color = m.goal ? '#ffc931' : this.h.colors.jersey[m.jersey] || '#1f6feb';
      let s = this.shafts.get(m.id);
      if (!s) { s = { mesh: makeShaft(m.color), tag: document.createElement('div') }; s.tag.className = 'rtag spot'; s.tag.innerHTML = '<b><span></span><small></small></b>'; $('tags').appendChild(s.tag); this.h.scene.add(s.mesh); this.shafts.set(m.id, s); }
      const y = world.height(m.x, m.z), up = Number.isFinite(y) ? y : bike.p.y, wide = shaftWide(m.d), [name, far] = s.tag.firstChild.children, words = m.goal ? `⚑ ${m.name[0].toUpperCase()}${m.name.slice(1)}` : m.k === SPOT.FIRE ? `🔥 ${m.name}` : `◆ ${m.own ? 'Your mark' : m.name}`, away = this.h.fmtNear(m.d);
      tintShaft(s.mesh, m.color, m.left); s.mesh.position.set(m.x, up, m.z); s.mesh.scale.set(wide, Math.max(1, wide * 0.7), wide);
      if (name.textContent !== words) name.textContent = words; if (far.textContent !== away && now - (s.t || 0) > 250) { s.t = now; far.textContent = away; }
      this.v.set(m.x, up + 1, m.z).applyMatrix4(cam.matrixWorldInverse); const way = bearing(this.v.x, this.v.z), depth = -this.v.z;
      this.v.set(m.x, up + 3.2, m.z).project(cam); const off = outOfView(this.v.x, depth, this.arrows.has(`spot:${m.id}`)), vis = !off && !this.watch && Math.abs(this.v.y) < 1.1;
      s.tag.style.display = vis ? '' : 'none'; if (vis) s.tag.style.transform = `translate(${(this.v.x * 0.5 + 0.5) * W}px, ${(-this.v.y * 0.5 + 0.5) * H}px) translate(-50%, -100%)`;
      if (off && !m.own && !arrows.length) arrows.push({ id: `spot:${m.id}`, name: m.goal ? (m.name === 'the flags' ? 'The flags' : 'The finish') : m.k === SPOT.FIRE ? `${m.name}'s fire` : `${m.name}'s mark`, d: m.d, way, jersey: m.jersey, goal: !!m.goal });
    }
    return arrows;
  }
  // riders: those out of view, each with its way (src/finder.js)
  showArrows(riders, now) {
    if (riders.length && (!this.zone || now - this.zoneT > 1000)) { this.zoneT = now; const b = $('findZone').getBoundingClientRect(); this.zone = { l: b.left, t: Math.min(b.top, b.bottom - 40), r: b.right, b: b.bottom }; }
    const at = riders.length ? layOut(riders.map((r) => r.way), this.zone) : [], keep = new Set(riders.map((r) => r.id));
    for (const [id, a] of this.arrows) if (!keep.has(id)) { a.remove(); this.arrows.delete(id); }
    riders.forEach((r, i) => {
      let a = this.arrows.get(r.id);
      if (!a) {
        a = document.createElement('div'); a.className = 'find'; a.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.5 17 17l-7-3.6L3 17z"/></svg><b></b><small></small>';
        $('tags').appendChild(a); this.arrows.set(r.id, a);
      }
      const said = this.said.get(r.id), words = said && now < said.until ? said.text : '', name = words ? `${r.name}: ${words}` : r.name, far = this.h.fmtNear(r.d);
      const [svg, b, sm] = a.children;
      if (b.textContent !== name) b.textContent = name;
      if (sm.textContent !== far && (!sm.textContent || now - (a._t || 0) > 250)) { a._t = now; sm.textContent = far; }
      a.classList.toggle('say', !!words); a.classList.toggle('fox', !!r.fox); a.classList.toggle('mate', !!r.mate); a.classList.toggle('talk', this.voice.of(r.id) === 'talking');
      svg.style.transform = `rotate(${r.way}rad)`; svg.style.color = r.goal ? '#ffc931' : this.h.colors.jersey[r.jersey] || '#1f6feb';
      // its own left edge on the box's left edge, its right on the right: long words never leave the screen
      a.style.transform = `translate(${at[i].x}px, ${at[i].y}px) translate(${(-100 * (at[i].x - this.zone.l) / (this.zone.r - this.zone.l)).toFixed(1)}%, -50%)`;
    });
  }
  // what a rider says: over their head, or on their arrow when they are out of view. False when neither is on screen
  bubble(id, e, words = false) {
    this.said.set(id, { text: e, until: performance.now() + FIND.SAY });
    const t = this.tags.get(id); if (this.arrows.has(id)) return true; if (!t) return false;
    const i = t.querySelector('i'); i.textContent = e; i.classList.toggle('say', words); t.classList.add('react');
    clearTimeout(t._rt); t._rt = setTimeout(() => t.classList.remove('react'), FIND.SAY);
    return t.style.display !== 'none';
  }

  // ---------- UI ----------
  wire() {
    $('bCrew').onclick = () => { this.h.togglePanel('crew'); if (this.h.isOpen('crew')) this.renderPanel(); };
    $('crewNew').onclick = async () => {
      const r = this.h.getRide(); if (!r || !this.crew) return;
      const code = makeInvite(); this.quietUntil = true;
      try { await this.crew.setCrew(code, r.place.lat, r.place.lon); if (this.h.mySky && this.h.settings.crewSky !== '0') this.crew.pickSky(...this.h.mySky()); } catch { this.h.toast('Could not start a crew right now.'); }
      this.quietUntil = false; this.syncUrl(); this.renderPanel(); this.copyInvite();
    };
    $('crewInvite').onclick = () => this.copyInvite();
    $('crewLeave').onclick = async () => {
      const r = this.h.getRide(); if (!r || !this.crew) return;
      const g = r.frame.toGeo(this.h.getBike().p.x, this.h.getBike().p.z);
      try { await this.crew.setCrew(null, g.lat, g.lon); } catch { /* retried on the next move */ }
      this.syncUrl(); this.renderPanel();
    };
    $('crewBests').onclick = (e) => { const b = e.target.closest('[data-cb]'); if (b) this.raceBest(b.dataset.cb); };
    $('crewJoin').onclick = () => this.joinCode($('crewCode').value);
    // Enter in the code box presses Join crew (keys.js submitFor), so no separate Enter handler here
    this.doings = new Doings($('crewDo')); $('crewReact').innerHTML = REACTIONS.map((e) => `<button class="rx" data-e="${e}" aria-label="React ${e}">${e}</button>`).join('');
    $('crewSay').innerHTML = SAYINGS.map((t, i) => `<button class="sx" data-i="${i}"${this.h.touch ? '' : ` title="Key ${i + 1}"`}>${esc(t)}</button>`).join('');
    $('crewSay').onclick = (e) => { const b = e.target.closest('.sx'); if (b) this.say(Number(b.dataset.i)); };
    $('crewReact').onclick = (e) => { const b = e.target.closest('.rx'); if (b && this.crew) { this.signal(b.dataset.e); } };
    $('crewList').onclick = (e) => {
      const w = e.target.closest('[data-watch]'); if (w) { this.startWatch(w.dataset.watch); return; }
      const b = e.target.closest('[data-to]'); if (!b) return;
      const r = this.local.find((x) => x.id === b.dataset.to); if (!r) return;
      if (r.seat && this.h.joinLift && this.h.joinLift(r.seat)) { if (this.h.isOpen('crew')) this.h.togglePanel('crew'); return; }
      this.h.togglePanel('crew'); this.rideTo(r);
    };
    // phones: the same words and reactions from a button on the ride itself (a keyboard has 1 to 6)
    $('chatPop').innerHTML = SAYINGS.map((t, i) => `<button data-i="${i}">${esc(t)}</button>`).join('') + `<button data-pose="1" aria-label="Group photo">📸 Photo</button><button data-fire="1" aria-label="Light a campfire">🔥 Campfire</button><button data-bag="1" aria-label="Put up an air bag">🎈 Air bag</button><button data-pump="1" aria-label="Set up a pump track">➰ Pump loop</button><div><button data-spot="1" aria-label="Mark the jump ahead for the others">📍</button><button data-note="1" aria-label="Leave a trail note for your friends">📝</button>${REACTIONS.map((e) => `<button data-e="${e}" aria-label="React ${e}">${e}</button>`).join('')}</div>`;
    $('chatBtn').onclick = () => this.beside && !(this.crew && this.crew.peers && this.crew.peers.size) ? this.signal('🙌') : this.openChat($('chatPop').classList.contains('hide'));
    $('chatPop').onclick = (e) => {
      const b = e.target.closest('button'); if (!b || !this.crew) return;
      if (b.dataset.pose) this.groupPhoto(); else if (b.dataset.fire) this.h.lightFire(); else if (b.dataset.bag) this.h.bagUp(); else if (b.dataset.pump) this.h.pumpUp(); else if (b.dataset.note) this.h.writeNote(); else if (b.dataset.spot) this.pointOut(); else if (b.dataset.e) this.signal(b.dataset.e); else this.say(Number(b.dataset.i));
      this.openChat(false);
    };
    $('crewVoice').onclick = () => (this.voice.state === 'off' ? this.startVoice() : this.voice.stop());
    $('micBtn').onclick = () => this.voice.setMuted(!this.voice.muted);
    $('crewGroupGo').onclick = () => this.callGroup(); $('crewFair').onclick = () => this.callGroup(true);
    $('crewPhoto').onclick = () => { if (this.groupPhoto() && this.h.isOpen('crew')) this.h.togglePanel('crew'); };
    $('crewNote').onclick = () => { if (this.h.isOpen('crew')) this.h.togglePanel('crew'); this.h.writeNote(); };
    $('crewFire').onclick = () => { if (this.h.lightFire() && this.h.isOpen('crew')) this.h.togglePanel('crew'); };
    $('crewPump').onclick = () => { if (this.h.isOpen('crew')) this.h.togglePanel('crew'); this.h.pumpUp(true); };
    $('crewBag').onclick = () => { if (this.h.isOpen('crew')) this.h.togglePanel('crew'); this.h.bagUp(true); };
    $('crewEnduro').onclick = () => { const r = this.h.currentRoute(); if (r && this.crew && this.h.enduro(r) && this.h.isOpen('crew')) this.h.togglePanel('crew'); };
    $('wbNext').onclick = () => this.nextWatch();
    $('wbRide').onclick = () => this.stopWatch();
    $('gbJoin').onclick = () => this.joinGroup();
    for (const [kind, [id]] of Object.entries(KINDS)) $(id).onclick = () => { const c = this.crew; if (!c) return; if (c.inBike()) c.quitBike(); else if (c.canJoin()) c.joinBike(); else if (kind === 'slalom') this.callSlalom(); else if (kind === 'dash') this.callDash(); else if (kind === 'relay') this.callRelay(); else if (kind === 'show') this.callShow(); else c.callBike(kind); if (this.h.isOpen('crew')) this.h.togglePanel('crew'); };
    $('bkJoin').onclick = () => { if (this.nightUp()) { const E = this.crew.evening; if (E.night.game) E.go(); else E.join(); } else if (this.nextSpot()) this.callDash(); else if (this.crew) this.crew.joinBike(); this.renderBike(); };
    $('bkQuit').onclick = () => { if (this.nightUp()) this.crew.evening.quit(); else if (this.crew) this.crew.quitBike(); };
    $('crewNight').onclick = () => { const E = this.crew && this.crew.evening; if (!E) return; if (E.mine) E.quit(); else if (E.on) E.join(); else E.call(); if (this.h.isOpen('crew')) this.h.togglePanel('crew'); this.renderBike(); };
    $('gbClose').onclick = () => { if (this.crew && this.crew.group) this.crew.group.dismissed = true; $('groupBanner').classList.add('hide'); };
  }
  openChat(on) {
    if (on) for (const q of ['pose', 'note']) $('chatPop').querySelector(`[data-${q}]`).classList.toggle('hide', !(this.crew && this.crew.crew));   // (strangers who happen to ride by take no photos together)
    clearTimeout(this.chatT); $('chatPop').classList.toggle('hide', !on); $('chatBtn').setAttribute('aria-expanded', String(!!on));
    if (on) this.chatT = setTimeout(() => this.openChat(false), 6000);   // (left open by mistake: out of the way again)
  }
  // voice needs a microphone, and a site that allows it (src/portal.js)
  canTalk() { return !this.h.noVoice && canTalk(); }
  async startVoice() {
    if (!this.canTalk()) return;
    try { if (await this.voice.start()) this.h.toast(say('voiceOn', this.h.touch), 2600); } catch (e) { this.h.toast(micError(e), 4500); }
  }
  // the microphone on the HUD (only while voice is on), the button in the Riders panel, and who is talking
  renderVoice() {
    const v = this.voice, crew = !!(this.crew && this.crew.crew), talk = v.on ? v.talking() : [];
    $('crewVoice').classList.toggle('hide', !crew || !this.canTalk());
    $('crewVoice').textContent = v.on ? 'Leave voice' : v.state === 'asking' ? 'Allow the microphone…' : 'Talk to your crew';
    $('crewVoice').classList.toggle('go', !v.on);
    $('micBtn').classList.toggle('hide', !v.on); $('micBtn').classList.toggle('off', v.muted); $('micBtn').setAttribute('aria-pressed', String(v.muted));
    $('micBtn').setAttribute('aria-label', v.muted ? 'Unmute your microphone' : 'Mute your microphone');
    const names = talk.map((id) => { const p = this.crew.peers.get(id); return p ? p.name : ''; }).filter(Boolean).slice(0, 2).join(', ');
    $('micWho').textContent = names || (v.muted ? 'Muted' : ''); $('micBtn').classList.toggle('hear', !!names);
    if (this.h.duck) this.h.duck(talk.length > 0);
    if (this.h.isOpen('crew')) this.renderPanel();
  }
  // a sign to the others: over your head on their screens, and your rider's hand does it
  signal(e) {
    if (SENT[e]) this.sign.start(SENT[e]); const n = this.crew && this.on ? this.crew.peers.size : 0; if (this.crew) this.crew.react(e);
    const near = SENT[e] === 'five' && this.local.find((r) => r.d < 60); this.h.toast(near && near.d > GESTURE.NEAR ? `${e} Roll up beside ${near.name} for a high five` : n ? `You: ${e}` : e, 1500);
  }
  // hands: every rider's gesture goes on, and two of them side by side meet
  // beside: somebody met on the trail (src/locals.js), who is on this phone only
  hands(dt, me, beside = null) {
    const near = !!beside && beside.d < GESTURE.HAIL; if (near !== this.beside) { this.beside = near; this.renderButton(); }
    const you = { gesture: this.sign, x: me.p.x, z: me.p.z, yaw: me.yaw, speed: me.speed }, now = performance.now(); this.sign.step(dt, me.crashed > 0 || !me.grounded || !!me.man);
    for (const r of near ? [...this.local, beside] : this.local) {
      const s = r.s || r, m = r.s ? this.models.get(r.id) : r.model, g = r.s ? m && m.userData.spin.sign : m && r.sign; if (!g) continue; const h = meet(you, { gesture: g, x: r.x, z: r.z, yaw: s.yaw, speed: s.speed });
      if (!h || now - (this.met.get(r.id) ?? -1e9) < GESTURE.REST * 1000) continue;
      this.met.set(r.id, now); const up = m.position.y - me.p.y; this.sign.start('slap', h[0], r.d, up); g.start('slap', h[1], r.d, -up); if (this.h.five) this.h.five(r.name || 'Up high');
    }
  }
  say(i) {
    if (!this.crew || !this.crew.joined || (this.h.noChat && this.h.noChat())) return;
    const text = this.crew.say(i);
    if (text) { this.h.toast(`You: ${text}`, 1500); if (SAID[i]) this.sign.start(SAID[i]); }
  }
  async joinCode(v) {
    const code = cleanInvite(v), r = this.h.getRide();
    if (!validInvite(code)) { $('crewCode').classList.add('bad'); return; }
    $('crewCode').classList.remove('bad');
    if (!r || !this.crew) return;
    try { await this.crew.setCrew(code, r.place.lat, r.place.lon); this.h.toast(`Joined crew ${code}`); } catch { this.h.toast('Could not join that crew right now.'); }
    this.syncUrl(); this.renderPanel();
  }
  syncUrl() {
    const u = new URL(location.href);
    if (this.crew && this.crew.crew) u.searchParams.set('crew', this.crew.crew); else u.searchParams.delete('crew');
    history.replaceState(null, '', u.pathname + u.search);
    if (this.h.onCrew) this.h.onCrew(this.crew && this.crew.crew || '');   // a portal's room (joinable by its invite link)
  }
  inviteUrl() {
    const r = this.h.getRide(), b = this.h.getBike(); if (!r || !b || !this.crew || !this.crew.crew) return '';
    const g = r.frame.toGeo(b.p.x, b.p.z), u = new URL(location.href), code = this.h.codeOf ? this.h.codeOf(this.h.currentRoute()) : '';   // (a trail somebody drew comes along)
    // a portal makes its own invite links (the game runs inside its page)
    if (this.h.link) return this.h.link({ at: `${g.lat.toFixed(5)},${g.lon.toFixed(5)}`, n: r.place.name || 'Trails', crew: this.crew.crew, ...(code ? { dl: code } : {}) });
    u.search = '';
    u.searchParams.set('at', `${g.lat.toFixed(5)},${g.lon.toFixed(5)}`);
    u.searchParams.set('n', r.place.name || 'Trails');
    u.searchParams.set('crew', this.crew.crew); if (code) u.searchParams.set('dl', code);
    return u.toString();
  }
  async copyInvite() {
    const url = this.inviteUrl(); if (!url) return;
    try {
      if (navigator.share && matchMedia('(pointer:coarse)').matches) await navigator.share({ title: 'Ride with me on Dirtline', text: `Join my crew ${this.crew.crew} on Dirtline`, url });
      else { await navigator.clipboard.writeText(url); this.h.toast(`Invite link copied. Crew code ${this.crew.crew}`, 3500); }
    } catch { this.h.toast(`Crew code ${this.crew.crew}`, 4000); }
  }
  renderButton() {
    const n = this.crew && this.crew.joined ? this.crew.peers.size : 0;
    $('bCrew').classList.toggle('hide', !this.on);
    $('crewN').textContent = n ? String(n) : '';
    $('crewN').classList.toggle('hide', !n);
    $('chatBtn').classList.toggle('hide', !(this.on && n) && !this.beside); if (!this.on || !n) this.openChat(false);
    $('bCrew').classList.toggle('crew', !!(this.crew && this.crew.crew));
    const recon = !!(this.crew && this.crew.status === 'reconnecting');
    $('bCrew').classList.toggle('recon', recon);
    $('bCrew').title = titled(recon ? 'Riders here (P): reconnecting…' : 'Riders here (P)', this.h.touch);
  }
  renderPanel() {
    if (!this.crew) { this.renderBests(); $('crewRoom').textContent = this.on ? 'Connecting…' : 'Online is off in Settings.'; return; }
    const c = this.crew, r = this.h.getRide();
    $('crewRoom').innerHTML = c.status === 'reconnecting' ? 'Connection dropped. Reconnecting by itself; keep riding.'
      : !c.joined ? 'Not connected. Riding solo.'
      : c.crew ? `Private crew <b class="code">${c.crew}</b>: only riders with the code or link see you.`
        : `Public: everyone riding near <b>${esc(r ? r.place.name : 'here')}</b> sees you, and you see them.`;
    $('crewNew').classList.toggle('hide', !!c.crew);
    $('crewInvite').classList.toggle('hide', !c.crew); const sky = c.crew && c.sky.now && this.h.settings.crewSky !== '0' ? skyLine(c.sky.now) : ''; $('crewSky').textContent = sky; $('crewSky').classList.toggle('hide', !sky);
    $('crewLeave').classList.toggle('hide', !c.crew);
    $('crewVoice').classList.toggle('hide', !c.crew || !this.canTalk());
    const route = this.h.currentRoute();
    const on = c.bike && c.bike.s.ph !== 'over' ? c.gameKind() : null, E = c.evening, D = this.doings, alone = !c.joined || ![...c.peers.values()].some((p) => c.together(p)), o = { joined: c.joined, alone, crew: !!c.crew, route: !!route, night: E.mine, other: on && !(c.inBike() || c.canJoin()) ? KINDS[on][1] : null };
    D.face('crewGroupGo', { line: route ? route.name || 'This trail' : undefined, off: whyNot('crewGroupGo', o) }); for (const id of ['crewFair', 'crewEnduro', 'crewPhoto', 'crewNote', 'crewFire']) D.face(id, { off: whyNot(id, o) });
    D.face('crewPump', this.h.myPump && this.h.myPump() ? { name: 'Pump track', line: 'Take it down again', live: true } : {}); D.face('crewBag', this.h.myBag && this.h.myBag() ? { name: 'Air bag', line: 'Take it down again', live: true } : {});
    for (const [kind, [id, what]] of Object.entries(KINDS)) { const live = on === kind && (c.inBike() || c.canJoin()); D.face(id, live ? { line: c.inBike() ? `Leave the ${what}` : `Join the ${what}`, live } : { name: kind === 'dash' && this.spots.map.has('me') ? 'Race to your mark' : undefined, off: whyNot(id, { ...o, other: on ? KINDS[on][1] : null }) }); }
    D.face('crewNight', E.on ? { line: E.mine ? 'Leave the game night' : 'Join the game night', live: true } : { off: whyNot('crewNight', { ...o, other: on ? KINDS[on][1] : null }) });
    D.begin(alone ? 'race' : 'play'); const call = E.on && !E.mine ? E.night.s.id : on && c.canJoin() ? c.bike.s.id : null; if (call && call !== this.calledBy) { this.calledBy = call; D.picked = true; D.show(tabOf(E.on && !E.mine ? 'crewNight' : KINDS[on][0])); }   // (somebody calls one: that tab)
    this.renderGoals(); this.renderTricks(); this.renderBests(); this.renderDay();
    const list = this.local.slice(), hs = this.hideOn();
    for (const p of c.peers.values()) if (!list.some((x) => x.id === p.id)) list.push({ id: p.id, name: p.name, d: Infinity });
    // Patch the list in place: presence updates arrive every second or two, and rebuilding the rows
    // would swap a button out from under a finger mid-tap. Only rows whose buttons change are rebuilt.
    const box = $('crewList'); $('crew').classList.toggle('some', !!list.length);   // (someone here: the list goes above the chat)
    if (!list.length) { box.innerHTML = `<p class="muted" style="padding:6px 12px">${c.crew ? 'Nobody else in your crew yet. Send them the invite link.' : 'Nobody else riding here right now. Start a crew and invite friends.'}</p>`; return this.renderFeed(); }
    if (box.querySelector('p')) box.innerHTML = '';
    const old = new Map([...box.children].map((el) => [el.dataset.id, el]));
    let prev = null;
    for (const x of list) {
      const sub = `${x.d === Infinity ? (hs && isHidden(hs, x.id) ? 'Hiding' : 'Somewhere else') : x.d < 30 ? 'Right here' : `${this.h.fmtNear(x.d)} away`}${x.s && x.s.away ? ' · stepped away' : x.s && x.s.lift ? ' · on the lift' : ''}`;
      const watch = x.d <= DRAW_M, to = x.d !== Infinity && (x.d > 30 || (!!x.seat && x.d > 2)), sig = `${x.name}|${x.jersey}|${watch}|${to}`;
      let el = old.get(x.id);
      if (!el || el.dataset.sig !== sig) {
        const fresh = document.createElement('div');
        fresh.className = 'trow crow'; fresh.dataset.id = x.id; fresh.dataset.sig = sig;
        fresh.innerHTML = `<span class="dot" style="background:${this.h.colors.jersey[x.jersey] || '#8aa'}"></span><span class="nm">${esc(x.name)}<br><small class="muted"></small></span>${watch ? `<button class="btn sm" data-watch="${esc(x.id)}">Watch</button>` : ''}${to ? `<button class="btn sm" data-to="${esc(x.id)}">Ride to</button>` : ''}`;
        if (el) el.replaceWith(fresh); el = fresh;
      }
      old.delete(x.id);
      // how they're reached: Direct (peer to peer) or Relay, with the round trip once it's measured
      const lk = c.link(x.id), vo = VOICE_SAYS[this.voice.of(x.id)], line = `${vo ? `${vo} · ` : ''}${sub} · ${lk.label}`;
      const sm = el.querySelector('small'); if (sm.textContent !== line) sm.textContent = line;
      if (sm.dataset.tone !== lk.tone) sm.dataset.tone = lk.tone;
      if (prev ? prev.nextSibling !== el : box.firstChild !== el) box.insertBefore(el, prev ? prev.nextSibling : box.firstChild);
      prev = el;
    }
    for (const el of old.values()) el.remove();
    this.renderFeed();
  }
  // drop in a few metres behind them, facing the way they're riding, so they're right in front of you
  rideTo(r) { const fx = -Math.sin(r.s.yaw), fz = -Math.cos(r.s.yaw); this.h.teleport(r.x - fx * 9, r.z - fz * 9, r.s.yaw); }
  renderFeed() {
    const f = this.crew ? this.crew.feed.slice(0, 8) : [];
    $('crewFeed').innerHTML = f.map((x) => `<div><b>${esc(x.self ? 'You' : x.name)}</b> ${esc(x.text)}</div>`).join('');
  }

  // ---------- a game of B-I-K-E, a trick jam, Foxtail or hide and seek ----------
  riderName(id) { return this.crew && id === this.crew.me.id ? 'You' : id === GAME_RIDER ? FIELD.NAMES[(this.crew && this.crew.bike ? this.crew.bike.s.v || 0 : 0) % FIELD.NAMES.length] : this.nameOf(id); }
  // a dual slalom needs a slope first (src/slalom.js findCourse): looked for where you are, then called
  // still: for a game night, whether it is still this that is wanted (src/gamenight.js). -> the game, or null
  async callSlalom(still = null) {
    const c = this.crew; if (!c || !this.h.findSlalom || this.looking) return null; this.looking = true; let at = null; try { at = await this.h.findSlalom(); } finally { this.looking = false; }
    if (this.crew !== c || c.bike && c.bike.s.ph !== 'over' || still && !still()) return null; if (!at) { if (!still) this.h.toast('No open slope near here. Try a meadow or a ski run.', 3500); return null; } return c.callBike('slalom', at, 1 + Math.floor(Math.random() * 1e6));
  }
  // a slopestyle contest needs a course first (src/slopestyle.js fits): the one you have here, or a new one on the nearest slope that takes it
  async callShow(still = null) {
    const c = this.crew; if (!c || !this.h.findShow || this.looking) return null; this.looking = true; let code = ''; this.h.toast('Looking for a slope for the course…', 15000); try { code = await this.h.findShow(); } finally { this.looking = false; }
    if (this.crew !== c || c.bike && c.bike.s.ph !== 'over' || still && !still()) return null; if (!code) { this.h.toast('No slope near here takes a slopestyle course. Try a longer hillside.', 3500); return null; } this.h.toast('Found one.', 900); return c.callBike('show', code);
  }
  showNews(was, s) {
    const me = this.crew.me.id, n = showNews(was, s, me); if (n === 'call' && this.h.ping) this.h.ping(); if (n) this.heat(); if (this.h.show) this.h.show(n, s, me);
  }
  // a race to a spot (src/dash.js): to your own mark if you put one down, else somewhere the map has
  nextSpot() { const c = this.crew, b = c && c.bike; return !!b && !!b.game && !c.evening.on && b.s.k === 'dash' && b.s.ph === 'over'; }
  callDash() {
    const c = this.crew, ride = this.h.getRide(), bike = this.h.getBike(); if (!c || !this.h.findSpot || c.bike && c.bike.s.ph !== 'over') return null; const m = this.spots.map.get('me'), p = m && ride && bike && ride.frame.toLocal(m.lat, m.lon), d = p ? Math.hypot(p.x - bike.p.x, p.z - bike.p.z) : 0;
    const at = this.h.findSpot(d > DASH.MARK[0] && d < DASH.MARK[1] ? { ...p, name: 'your mark' } : null, this.beenTo ||= []); if (!at) { if (!c.evening.on) this.h.toast('Nowhere to race to from here. Try farther up the mountain.', 3500); return null; }
    if (at.name === 'your mark') { at.name = `${this.h.settings.rider || 'Rider'}'s mark`.slice(0, DASH.NAME); this.spots.drop('me'); } else this.beenTo = [...this.beenTo, at.name].slice(-6); return c.callBike('dash', at);
  }
  // a relay (src/relay.js) down the trail you are at
  callRelay() {
    const c = this.crew, route = this.h.currentRoute(); if (!c || !route || !this.h.relayOn || c.bike && c.bike.s.ph !== 'over') return; const at = this.h.relayOn(route); if (at) c.callBike('relay', at); else this.h.toast('That trail is too short for a relay. Try a longer one.', 3500);
  }
  // ---------- a game night (src/gamenight.js) ----------
  // you run it: the next game, called where you are
  async nightCall(kind) {
    const c = this.crew, E = c.evening, id = E.night.s.id, still = () => this.crew === c && E.night && E.night.game && E.night.s.id === id && E.night.game.ph === 'game' && E.night.game.L[E.night.game.i] === kind && !E.game;
    for (let k = 0; this.looking && k < 40; k++) await new Promise((r) => setTimeout(r, 250)); if (!still()) return; const b = await (kind === 'slalom' ? this.callSlalom(still) : kind === 'show' ? this.callShow(still) : kind === 'dash' ? this.callDash() : c.callBike(kind));
    if (b) E.begun(b.s.id); else if (still()) E.none(); this.renderBike();
  }
  nightNews({ was, s, lost }) {
    this.bikeSig = ''; this.renderBike(); if (this.h.isOpen('crew')) this.renderPanel(); if (lost) this.h.toast('The game night ended: nobody is left to run it.', 3000); if (!s) return;
    const me = this.crew.me.id, n = nightNews(was, s, me), q = this.crew.evening.night, kind = s.L[s.i]; if (n && this.h.ping) this.h.ping(); if (n) this.heat();
    if (n === 'call' && !was) this.crew.addFeed({ name: this.nameOf(q.host), text: 'calls a game night', kind: 'spot', id: q.host });
    if ((n === 'win' || n === 'end') && this.h.nighted) this.h.nighted(n === 'win');
    // a game that needs everybody close: who is far off is set down beside the host
    if (s.ph === 'game' && PLAY[kind][2] && !q.game && s.p.some((r) => r[0] === me) && !(was && was.ph === 'game' && was.L[was.i] === kind)) { const r = this.local.find((x) => x.id === q.host), b = this.h.getBike(); if (r && !r.seat && b && Math.hypot(r.x - b.p.x, r.z - b.p.z) > NIGHT.APART) { this.rideTo(r); this.h.toast(`${PLAY[kind][0]}: beside ${this.nameOf(q.host)}`, 2200); } }
  }
  // its table stands where a game's does: between two games, once the last one's result has been seen
  nightUp() {
    const c = this.crew, q = c && c.evening.night, b = c && c.bike; return !!q && !(b && b.s.ph !== 'over') && !(b && q.s.i > 0 && b.overAt && c.clock() - b.overAt < NIGHT.LOOK);
  }
  renderNight() {
    const c = this.crew, E = c.evening, q = E.night, s = q.s, me = c.me.id, mine = s.p.some((r) => r[0] === me), left = Math.max(0, Math.ceil((q.ends - c.clock()) / 1000)), clock = s.ph === 'lobby' || s.ph === 'break' ? `${left}` : '', name = (id) => this.riderName(id), go = !!q.game && (s.ph === 'break' || (s.ph === 'lobby' && s.p.length > 1)), join = !mine && s.ph !== 'over' && s.p.length < NIGHT.MAX;
    const el = $('bikeBox'); document.body.classList.add('bikegame'); el.classList.remove('hide', 'show'); if ($('bkLeft').textContent !== clock) $('bkLeft').textContent = clock; $('bkLeft').classList.remove('low');
    const words = nightWords(s, me, name), rank = (r) => 1 + s.p.filter((x) => x[1] > r[1]).length, rows = s.ph === 'lobby' ? [] : s.p.filter((r, i) => i < (s.ph === 'over' ? 4 : 3) || r[0] === me), sig = JSON.stringify(['night', words, rows, go, join, q.asked, mine]); if (sig === this.bikeSig) return; this.bikeSig = sig;
    const how = nightHow(s); $('bkText').textContent = words; $('bkRiders').innerHTML = (how ? `<em class="how">${esc(how)}</em>` : '') + rows.map((r) => `<span class="jam night${r[0] === me ? ' turn' : ''}"><small>${rank(r)}</small><b>${esc(name(r[0]))}</b><strong>${r[1]}${s.i && r[2] ? `<i>+${r[2]}</i>` : ''}</strong></span>`).join('');
    $('bkJoin').classList.toggle('hide', !go && !join); $('bkJoin').textContent = go ? 'Go' : q.asked ? 'Joining…' : 'Join'; $('bkQuit').setAttribute('aria-label', mine && s.ph !== 'over' ? 'Leave the game night' : 'Close');
  }
  relayNews(was, s) {
    const me = this.crew.me.id, n = relayNews(was, s, me); if (n === 'call' && this.h.ping) this.h.ping(); if (n && n !== 'moved') this.heat();
    if ((n === 'win' || n === 'end') && this.h.relayed) this.h.relayed(s, relayTeam(s, me), me);
  }
  // whose baton you wait for in a relay, or null; and a rider as drawn here
  mateId() { const b = this.crew && this.crew.bike, me = this.crew && this.crew.me.id, s = b && b.s, t = s && s.k === 'relay' && s.ph === 'run' ? relayTeam(s, me) : null; return t && !t.t && t.c !== me && legAfter(s, me) === t.j + 1 ? t.c : null; }
  drawnAs(id) { return this.crew && id === this.crew.me.id ? this.h.rider() : this.models.get(id) || null; }
  goal(g, ms) { this.spots.goal(g, performance.now(), ms); }
  dashNews(was, s) {
    const n = dashNews(was, s, this.crew.me.id), out = s.p.find((r) => r[0] === this.crew.me.id); if ((n === 'call' || n === 'other') && this.h.ping) this.h.ping(); if (n) this.heat();
    if ((n === 'win' || n === 'end') && this.h.dashed) this.h.dashed(n === 'win', out[1] < DASH.LOST / 10, s.p.length === 1);
  }
  bikeNews({ was, s, lost }) {
    if (s && s.ph === 'over' && this.crew.bike && !this.crew.bike.overAt) this.crew.bike.overAt = this.crew.clock();
    const jam = (s || was).k === 'jam'; if (jam && s && jamNews(was, s, this.crew.me.id) === 'go') this.jamBest = this.h.jamBest ? this.h.jamBest() : 0;   // (what there is to beat, as it was before this one)
    if ((s || was).k === 'slalom' && this.h.slalom) this.h.slalom(was, s, this.crew.bike ? this.crew.bike.ends - this.crew.clock() : 0);
    if ((s || was).k === 'dash' && this.h.dash) this.h.dash(was, s, this.crew.bike ? this.crew.bike.ends - this.crew.clock() : 0);
    if ((s || was).k === 'relay' && this.h.relay) this.h.relay(was, s, this.crew.bike ? this.crew.bike.ends - this.crew.clock() : 0);
    this.renderBike(); if (this.h.isOpen('crew')) this.renderPanel(); if (lost) this.h.toast(`The ${jam ? 'trick jam' : (s || was).k === 'fox' ? 'game of Foxtail' : (s || was).k === 'hide' ? 'hide and seek' : (s || was).k === 'slalom' ? 'dual slalom' : (s || was).k === 'dash' ? 'race' : (s || was).k === 'relay' ? 'relay' : (s || was).k === 'show' ? 'slopestyle contest' : 'game of B-I-K-E'} ended: its caller left.`, 3000); if (!s) return; if (jam) return this.jamNews(was, s); if (s.k === 'show') return this.showNews(was, s); if (s.k === 'fox') return this.foxNews(was, s); if (s.k === 'hide') return this.hideNews(was, s); if (s.k === 'slalom') return this.slalomNews(was, s); if (s.k === 'dash') return this.dashNews(was, s); if (s.k === 'relay') return this.relayNews(was, s);
    const me = this.crew.me.id, n = gameNews(was, s, me), mine = s.p.find((r) => r[0] === me);
    if ((n || (!was && !mine)) && this.h.ping) this.h.ping();
    if (n === 'letter') this.h.toast(`You take a letter: ${letters(mine[1]).split('').join('-')}`, 2600);
    if (n === 'out') this.h.toast('B-I-K-E: you are out. Good riding!', 3000);
    if (n === 'win') this.h.toast('You win the game of B-I-K-E!', 4000);
    if (n === 'turn' || n === 'call' || n === 'matched') this.heat();
  }
  jamNews(was, s) {
    const me = this.crew.me.id, n = jamNews(was, s, me), at = s.p.findIndex((r) => r[0] === me);
    if ((n && n !== 'better') || (!was && at < 0)) { if (this.h.ping) this.h.ping(); }
    if (n) this.heat();
    if ((n === 'win' || n === 'end') && this.h.jammed) this.h.jammed(s.p[at][1], n === 'win', s.p.length === 1);
  }
  foxNews(was, s) {
    const me = this.crew.me.id, n = foxNews(was, s, me), mine = s.p.find((r) => r[0] === me);
    if ((n && n !== 'moved') || (!was && !mine)) { if (this.h.ping) this.h.ping(); }
    if (n) this.heat();
    if ((n === 'win' || n === 'end') && s.p.length > 1 && this.h.foxed) this.h.foxed(Math.floor(mine[1] / 10), n === 'win');
  }
  hideNews(was, s) {
    const me = this.crew.me.id, n = hideNews(was, s, me), old = was && was.id === s.id ? was.p : [], now = s.p.filter((r) => r[1] > 0 && (old.find((q) => q[0] === r[0]) || [])[1] === 0 && r[0] !== me).map((r) => this.nameOf(r[0]));
    if (['call', 'go', 'shut', 'look', 'hunt'].includes(n) && this.h.ping) this.h.ping(); if (n) this.heat(); if (n === 'shut' || n === 'go') { this.bell = null; if (this.watch) this.stopWatch(); if (this.h.isOpen('crew')) this.h.togglePanel('crew'); }
    const say = { shut: 'You seek. Eyes shut until the clock runs out!', go: `Off into the woods: up to ${this.h.fmtNear(HIDE.R)} away. Nobody sees your name.`, look: 'Eyes open. Listen for the bells!', hunt: 'They are looking for you now. You may still move.', found: 'Found! Now help to look for the others.' }[n]; if (say) this.h.toast(say, 3800); else if (now.length) this.h.toast(`${n === 'got' ? 'You found' : 'Found:'} ${now.join(' and ')}`, 2600);
    if (this.h.hid && n) this.h.hid(n, s, me);
  }
  slalomNews(was, s) {
    const n = slalomNews(was, s, this.crew.me.id); if (n === 'call' && this.h.ping) this.h.ping(); if (n) this.heat();
    if ((n === 'win' || n === 'end') && this.h.slalomed) this.h.slalomed(n === 'win', !!s.win, s.p.some((r) => r[0] === GAME_RIDER));
  }
  heat() { const el = $('bikeBox'); el.classList.remove('hot'); void el.offsetWidth; el.classList.add('hot'); }
  renderBike() {
    if (this.nightUp()) return this.renderNight(); const c = this.crew, b = c && c.bike, el = $('bikeBox'); document.body.classList.toggle('bikegame', !!b); el.classList.toggle('hide', !b); el.classList.toggle('show', !!b && b.s.k === 'show' && b.s.ph !== 'lobby'); if (!b) { this.bikeSig = ''; return; }
    const s = b.s, me = c.me.id, mine = s.p.some((r) => r[0] === me), left = Math.max(0, Math.ceil((b.ends - c.clock()) / 1000)), ridden = s.k === 'dash' && s.ph === 'run' && mine && !s.p.some((r) => r[1]) && this.h.dashSecs ? this.h.dashSecs() : null, gone = s.k === 'relay' && s.ph === 'run' ? Math.max(0, s.gone + c.clock() - b.heard) / 1000 : null, clock = s.ph === 'over' || (s.k === 'show' && left > 600) ? '' : (s.k === 'show' || s.k === 'hide') && left > 99 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : gone != null ? `${Math.floor(gone / 60)}:${String(Math.floor(gone % 60)).padStart(2, '0')}` : ridden != null ? `${Math.floor(ridden / 60)}:${String(Math.floor(ridden % 60)).padStart(2, '0')}` : `${left}`, jam = s.k === 'jam', fox = s.k === 'fox', hide = s.k === 'hide', slalom = s.k === 'slalom', dash = s.k === 'dash', relay = s.k === 'relay', show = s.k === 'show', next = this.nextSpot(), join = next || (jam || fox || show ? c.canJoin() : !mine && s.ph === 'lobby');
    if ($('bkLeft').textContent !== clock) $('bkLeft').textContent = clock; $('bkLeft').classList.toggle('low', left <= 10 && s.ph !== 'lobby' && ridden == null && gone == null);
    const name = (id) => this.riderName(id), words = show ? showWords(s, me, name, this.h.showLive ? this.h.showLive() : null, this.showBest || 0) : relay ? relayWords(s, me, name, this.h.relayNear ? this.h.relayNear() : null, (d) => this.h.fmtNear(Math.round(d / 10) * 10)) : dash ? dashWords(s, me, name) : slalom ? slalomWords(s, me, name) : hide ? hideWords(s, me, name, this.hideOut() ? this.h.fmtNear(Math.max(10, this.hideOut())) : '', this.bell && c.clock() < this.bell.until ? this.bell.words : '') : fox ? foxWords(s, me, name, c.clock() - b.heard) : jam ? jamWords(s, me, name, b.ends - c.clock(), this.jamBest) : gameWords(s, me, name), rows = show ? showRows(s).map((r, i) => [...r, i + 1]).filter((r, i) => i < 3 || r[0] === me) : relay ? relayRows(s).map(({ i, t }, k) => [t.o.includes(me) ? me : t.o[0], [...t.o].sort((x, y) => (y === me) - (x === me)).map(name).join(', '), t.t ? (t.t >= RELAY.LOST / 10 ? 'out' : relayTime(t.t)) : `leg ${t.j + 1} of ${s.h.length - 1}`, k + 1, i]) : (jam || fox || hide || slalom || dash ? (hide ? hideRows(s, me) : dash ? dashRows(s, (id) => { const m = c.stillToGo(id, s.g[0] / 1e7, s.g[1] / 1e7); return m == null ? null : Math.round(m / 10) * 10; }) : slalom ? slalomRows(s) : fox ? foxRows(s, c.clock() - b.heard) : s.p).map((r, i) => [...r, i + 1]).filter((r, i) => i < 3 || r[0] === me) : [...s.p].sort((x, y) => (y[0] === me) - (x[0] === me) || x[1] - y[1])).slice(0, 4), sig = JSON.stringify([words, rows, s.ph, s.turn, s.tail, mine, join, b.asked, rows.map((r) => this.riderName(r[0]))]);
    if (sig === this.bikeSig) return; this.bikeSig = sig;
    $('bkText').textContent = (s.ph === 'lobby' && mine && c.evening.mine && c.evening.night.s.ph === 'game' ? nightWords(c.evening.night.s, me, name) : words).replace('B-I-K-E', 'B\u2011I\u2011K\u2011E');   // (never broken over two lines)
    $('bkRiders').innerHTML = s.ph === 'lobby' || (show && s.p.length === 1) || (relay && s.ph !== 'run' && !s.T.length) ? '' : show ? rows.map((r) => `<span class="jam${r[0] === me ? ' turn' : ''}"><small>${r[3]}</small><b>${esc(this.riderName(r[0]))}</b><strong>${markText(r[1])}</strong></span>`).join('') : relay ? rows.map((r) => `<span class="jam relay${r[0] === me ? ' turn' : ''}"><small class="team${r[4]}">${r[3]}</small><b>${esc(r[1])}</b><strong>${r[2]}</strong></span>`).join('') : s.ph === 'lobby' || (dash && s.p.length === 1) ? '' : dash ? rows.map((r) => `<span class="jam${r[0] === me ? ' turn' : ''}"><small>${r[3]}</small><b>${esc(this.riderName(r[0]))}</b><strong>${r[1] >= DASH.LOST / 10 ? 'out' : r[1] ? dashTime(r[1]) : r[2] == null ? '–' : this.h.fmtNear(r[2])}</strong></span>`).join('') : slalom ? rows.map((r) => `<span class="jam${r[0] === me ? ' turn' : ''}"><small>${r[4]}</small><b>${esc(this.riderName(r[0]))}</b><strong>${r[2] ? timeText(r[1]) : '–'}</strong></span>`).join('') : fox ? rows.map((r) => `<span class="jam${r[0] === me ? ' turn' : ''}"><small${r[0] === s.tail ? ' class="tail">🦊' : `>${r[2]}`}</small><b>${esc(this.riderName(r[0]))}</b><strong>${r[1]} s</strong></span>`).join('') : hide ? rows.map((r) => `<span class="jam${r[0] === me ? ' turn' : ''}"><small>${r[2] === -1 ? '👀' : r[2] === 0 ? '🌲' : '✓'}</small><b>${esc(this.riderName(r[0]))}</b><strong>${r[1]}</strong></span>`).join('') : jam ? rows.map((r) => `<span class="jam${r[0] === me ? ' turn' : ''}"><small>${r[3]}</small><b>${esc(this.riderName(r[0]))}</b><strong>${r[1].toLocaleString('en-US')}</strong></span>`).join('') : rows.map((r) => `<span class="${r[0] === s.turn ? 'turn' : ''}${r[1] >= BIKE.WORD.length ? ' out' : ''}"><b>${esc(this.riderName(r[0]))}</b>${[...BIKE.WORD].map((l, i) => `<i${i < r[1] ? ' class="on"' : ''}>${l}</i>`).join('')}${s.ph === 'match' && r[2] ? '<em>✓</em>' : ''}</span>`).join('');
    $('bkJoin').classList.toggle('hide', !join); $('bkJoin').textContent = next ? 'Next spot' : b.asked ? 'Joining…' : 'Join'; $('bkQuit').setAttribute('aria-label', mine ? 'Leave the game' : 'Close');
  }

  // ---------- group runs ----------
  // fair: who takes longest down it drops first (src/fair.js)
  async callGroup(fair = false) {
    const route = this.h.currentRoute(), c = this.crew; if (!route || !c || this.calling) return; let F = !fair && this.h.raceField ? this.h.raceField(route, 1 + c.peers.size) : null;
    // real riders among them, named in the call so that everybody has the same ones: the board gets a moment to answer
    if (F && this.h.realFor) { this.calling = true; try { F = await this.h.realFor(route, F); } finally { this.calling = false; } if (this.crew !== c) return; }
    const g = this.crew.callGroup(this.h.routeKey(route), route.name || 'Trail', undefined, F, null, this.h.startOf(route), this.h.codeOf ? this.h.codeOf(route) : '', fair);
    if (fair) this.crew.tellPace(this.h.expect(route));
    if (this.h.isOpen('crew')) this.h.togglePanel('crew');   // out of the way of the countdown (never opens it)
    this.h.rideRoute(route, g.at);
  }
  joinGroup() {
    const g = this.crew && this.crew.group; if (!g) return;
    const route = this.h.routeForKey(g.key, g.start);
    const go = (r) => { if (!this.crew || this.crew.group !== g) return; if (g.fair) this.crew.tellPace(this.h.expect(r)); this.h.rideRoute(r, g.at); };
    if (!route && !(g.drawn && this.h.layDrawn && this.h.layDrawn(g.drawn, go))) { this.h.toast(`${g.name} isn't on your map here.`); return; }   // (a trail your friend drew is built here first)
    g.joined = true; $('groupBanner').classList.add('hide'); if (this.onGroup) this.onGroup();
    if (route) go(route);
  }
  renderBanner() {
    const g = this.crew && this.crew.group, el = $('groupBanner');
    if (!g || g.mine || g.joined || g.dismissed || Date.now() > g.at + 20000) { el.classList.add('hide'); return; }
    const left = Math.ceil((g.at - Date.now()) / 1000);
    $('gbText').innerHTML = `<b>${esc(g.by)}</b> ${g.enduro ? `called an enduro${g.enduro.i ? '' : ' that starts'} on` : g.fair ? 'called a group run with a fair start on' : 'called a group run on'} <b>${esc(g.name)}</b> · ${left > 0 ? `gate drops in ${left} s` : 'riding now'}`;
    el.classList.remove('hide');
  }
  // after a finished run: the group standings, or null if this run wasn't part of one
  finish(route, time, ghost) {
    const g = this.crew && this.crew.group;
    if (!g || !g.joined || g.key !== this.h.routeKey(route)) return null;
    return this.crew.finish(g.key, time, ghost);
  }
  // a crew mate's finished line from the last group run: { key, name, time, ghost (packed) } or null
  ghostOf(id) {
    const g = this.crew && this.crew.group, r = g && g.results.get(id);
    return r && r.ghost && id !== this.crew.me.id ? { key: g.key, name: r.name, time: r.time, ghost: r.ghost, look: r.look || null } : null;
  }
  // ---------- the crew's fastest (src/crewbest.js) ----------
  tellBests(to) { if (!this.crew || !this.h.myBests) return; const list = this.h.myBests(); this.crew.best.mineAre(list); this.crew.tellBests(list, to); }
  bestNews({ name, news, fresh, back }) {
    const away = back && !fresh ? apartWords(name, news, this.h.trailNames(), secsWords) : ''; if (away) { this.h.toast(away, 6000); this.crew.addFeed({ name, text: 'is faster than you somewhere now', kind: 'best' }); if (this.h.ping) this.h.ping(); }
    if (!fresh || !news.length) return; const names = this.h.trailNames(), n = news.find((x) => names.has(x.key)); if (!n) return;
    const text = newsWords(name, names.get(n.key), n, this.h.fmtTime); this.h.toast(text, 4000); this.crew.addFeed({ name, text: n.beat > 0 ? `beat your time on ${names.get(n.key)}` : `is the crew's fastest on ${names.get(n.key)}`, kind: 'best' }); if (n.beat > 0 && this.h.ping) this.h.ping();
  }
  // everybody's times: your crew's with those of friends from other days, and the latter alone while nobody is reached
  bests() { return (this.crew && this.crew.best) || (this.past ||= new CrewBests(this.friends, this.me().id)); }
  mineAre(now = performance.now()) { const r = this.h.getRide(), b = this.bests(); if (!this.h.myBests || (this.mineOf === r && this.mineIn === b && now - this.mineT < 8000)) return b; this.mineOf = r; this.mineIn = b; this.mineT = now; b.mineAre(this.h.myBests()); return b; }   // (reads every best run of the mountain: not at each look)
  // who holds this trail, for the trail list and the start: { name, secs, you }, or null when only you have a time on it. mine: your best on it
  holder(key, mine = null) { const b = this.bests(); if (!b.who.size) return null; if (mine) b.mine.set(key, mine); const a = b.top(key); return a && (a.id !== null || a.next != null) ? { name: a.name, secs: a.secs, you: a.id === null } : null; }
  // their line is here, or they are
  canRace(id, key) { return id !== null && (!!this.friends.line(id, key) || !!(this.crew && this.crew.crew && this.crew.peers.has(id))); }
  // a run just ridden, a best one: the crew hears of it. -> what stands under the run (HTML), '' when no friend has a time
  rode(key, secs, best) {
    const c = this.crew, b = this.bests(); if (best) { b.mineAre(this.h.myBests()); if (c && c.crew) c.tellBests([[key, secs]], undefined, true); } else this.mineAre();
    const a = b.who.size ? b.top(key) : null, say = runWords(a, secs); return say ? `<p class="lbh crewbest"><span>${esc(say)}</span>${this.canRace(a.id, key) ? `<button class="btn sm" data-cb="${esc(key)}">Race ${esc(a.name)}</button>` : ''}</p>` : '';
  }
  // against the line of who is fastest there: the one kept, or from them when they are here and have a newer one
  raceBest(key) {
    const c = this.crew, a = this.bests().top(key), l = a && a.id !== null && this.friends.line(a.id, key), here = !!(a && a.id !== null && c && c.crew && c.peers.has(a.id));
    if (here && !(l && l.secs <= a.secs + 0.011) && c.askLine(key)) { this.h.toast(`Getting ${a.name}'s line…`, 3000); return; }
    if (!l || !this.h.raceLine({ key, ...l })) this.h.toast('They are not riding with you right now.');
  }
  // the lines of friends riding with you, one after the other and quietly, those first where they are fastest: to race on another day
  keepLines(now) {
    const c = this.crew; if (now - this.lineT < KEPT.ASK_S * 1000 || !c || !c.best || !c.crew || !c.peers.size || c.waits || !this.h.trailNames) return; this.lineT = now;
    const rows = c.best.rows(this.h.trailNames()); if (!rows.length) return;
    for (const id of c.peers.keys()) { const keys = [...rows.filter((r) => r.id === id), ...rows.filter((r) => r.id !== id)].map((r) => r.key), k = this.friends.wants(id, keys, this.noLine); if (k && c.askLine(k, id, true)) return; }
  }
  renderBests() {
    const el = $('crewBests'), b = this.h.trailNames ? this.bests() : null; let rows = []; if (b && b.who.size) { this.mineAre(); rows = b.rows(this.h.trailNames()).slice(0, BEST.SHOWN).map((r) => ({ ...r, race: this.canRace(r.id, r.key) })); }
    const sig = JSON.stringify(rows); el.classList.toggle('hide', !rows.length); if (el._sig === sig) return; el._sig = sig;
    el.innerHTML = rows.length ? `<h3>Fastest among your friends</h3>${rows.map((r) => `<div class="tr${r.id === null ? ' me' : ''}"><span>${esc(r.trail)}<small>${r.id === null ? `You, by ${secsWords(r.gap)}` : `${esc(r.name)}${r.gap == null ? '' : `, ${secsWords(r.gap)} ahead of you`}`}</small></span><em>${this.h.fmtTime(r.secs)}</em>${r.race ? `<button class="btn sm" data-cb="${esc(r.key)}" title="Ride this trail against ${esc(r.name)}'s line">Race</button>` : ''}</div>`).join('')}` : '';
  }
  // race: src/main.js raceOrder, everybody in a race with a field of riders
  standingsHtml(race = null) {
    const rows = race || (this.crew ? this.crew.standings() : []);
    if (!rows.length) return '';
    const say = (r, i) => `<li class="${r.you ? 'me' : ''}"><span class="n">${i + 1}</span><span class="who">${esc(r.you ? 'You' : r.name)}${r.real ? ' <small>their own run</small>' : ''}${r.late ? ` <small>${r.late.toFixed(1)} s later</small>` : ''}</span><span class="t">${this.h.fmtTime(r.time)}</span>${!r.you && r.ghost ? `<button class="btn sm" data-gr="${esc(r.id)}" title="Ride this trail against ${esc(r.name)}'s line">Race</button>` : ''}</li>`;
    return `<p class="lbh">${race ? packWords(rows) : this.crew && this.crew.group && this.crew.group.fair ? 'Group run, fair start' : 'Group run'}</p><ol class="lb">${shortList(rows).map((i) => (i < 0 ? '<li class="gap" aria-hidden="true"></li>' : say(rows[i], i))).join('')}</ol>`;
  }
}
