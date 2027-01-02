// Dirtline: UI, input, camera and the game loop.
import { loader, ahead, spotOf, spotData } from './headstart.js';     // first: it sends the ride's downloads off before the rest starts up
import * as THREE from '../vendor/three.module.min.js';
import { baseFov, createScene, setHazeEdge, setHazeBase, setHazePost, HAZE, HAZE_EDGE, RAYS, VIEW, windowLight } from './scene.js';
import { easeEdge } from './farview.js';
import { TerrainShade, shadeAt } from './terrainshade.js';
import { TreeShade } from './treeshade.js';
import { HouseShade } from './houseshade.js';
import { EveningLight, GLOW } from './lightfield.js';
import { LandLight } from './landlight.js';
import { CastShade } from './castshade.js';
import { makeFrame, clamp, wrapAngle, southwest } from './geo.js';
import { overpass, IMAGERY } from './loader.js';
import { bakedList, creditsAt } from './baked.js';
import { loadAreaFromTiles } from './osmtiles.js';
import { fallAlong, fallOf, mainFall, sunOver } from './sunside.js';
import { GROUP, groupEye, handOf, poseWords } from './groupshot.js';
import { Gesture } from './gesture.js';
import { FIND } from './finder.js';
import { GHOST, lookCode, readLook, ghostKit, ghostName } from './ghostlook.js';
import { Board, riderName, NAME_RE, LEADERBOARDS_LIVE, packGhost, unpackGhost } from './online.js';
import { route, submitFor, allowMenu } from './keys.js';
import { say as saidHere, tip, TIPS, dress as sayPage, helpHTML, keyedHTML, worded } from './controls.js';
import { mine } from './ownkeys.js';
import { KeyPanel } from './keypanel.js';
import { TrailMap, eyeMark } from './trailmap.js';
import { STYLES, Sketchbook, codeOf as lineCode, decodeTrail, hereOf, isDrawn, wayOf } from './drawn.js';
import { PIECES, halfOf, refit } from './pieces.js';
import { Maker } from './maker.js';
import { Planning } from './planning.js';
import { watchShown } from './shown.js';
import { landing } from './hop.js';
import { World, QUALITY } from './world.js';
import { areaSteps, openSteps } from './area.js';
import { rideSpeed, hang, HANG, LookRound } from './lifts.js';
import { areaQuery, parseArea, pointAt, DIFF, stretchesNear, alongAt, cleared, gapAhead, AHEAD, progressAlong } from './trails.js';
import { withCity } from './city.js';
import { hipAhead } from './hips.js';
import { SEESAW, sawAhead } from './seesaw.js';
import { logAhead } from './logs.js';
import { wallAhead } from './wallride.js';
import { flown } from './drops.js';
import { WHEEL_R, newBike, step, placeBike, forwardOf, TUNING, HANDS, handed, sagOf, blendPose, drawYaw, drawPitch, WEATHER } from './bike.js';
import { MANUAL } from './manual.js';
import { buildRider, disposeRider, recut, warmRider, setFirstPerson, poseRider, jointsOf, poseFallen, setRiderLights } from './model.js';
import { Fall, trackAt, heart } from './fall.js';
import { HudFold } from './hudfold.js';
import { keepTaps } from './taps.js';
import { lookThrough } from './seethrough.js';
import { ChaseRig, HelmetRig, helmLens, lineOfSight } from './camrig.js';
import { Airborne } from './airpose.js';
import { Legs, Pedalling, FootDown, Dab, ghostMotion } from './legs.js';
import { clockText } from './gate.js';
import { Splits, lineSplits, sections, sectionsHtml, splitWords, SPLIT } from './splits.js';
import { pace as paceOf, mergeRoutes, listRoutes, routeStats, startRoute, Run, Records, fmtTime, ghostAt, linkGhost, decodeGhost, medalTimes, medalFor, refTime, routeOf, lieOf, fallsAs, MEDALS } from './runs.js';
import { Globe } from './globe.js';
import { FEATURED, findFeatured } from './spots.js';
import { byArea, homeArea } from './areas.js';
import { measure as inUnits, wordsIn } from './measure.js';
import { lavaHeard } from './ash.js';
import { FUN, FUN_START, findFun, funAt, funArea } from './funmaps.js';
import { Sound, TRAIN_HEARD } from './sound.js';
import { SPACE, heardAt } from './space.js';
import { BROOK, brookAt, brookPan } from './ambience.js';
import { Crossing } from './ladders.js';
import { FAR, FarBook, Flags, measure } from './farflag.js';
import { VIEWS, Views, panAt } from './lookout.js';
import { BOOK as TRAPS, words as trapWords } from './radar.js';
import { Again, rollOn } from './again.js';
import { expected, fairWords, lates, learn } from './fair.js';
import { COACH, Drill, coachHtml, drillWords, metres, places, readLine, readPlan } from './coach.js';
import { skyWords } from './crewsky.js';
import { STORM, Storm, placeKey, stormy, thundery, thunderOf } from './storm.js';
import { TiltSteer, TILT } from './tilt.js';
import { TRICKS, BOOK, describeLanding, trickWords, trickPoints, worthTelling } from './tricks.js';
import { STYLE_KEYS, packStyle } from './style.js';
import { PadMenu, MENU } from './padmenu.js';
import { Pad, merge as mergeInput, rumbleFor, phoneBuzz, trailFeel } from './pad.js';
import { Tutorial } from './tutorial.js';
import { Behind, ResScaler, startScale, keptScale, FrameStats, ceilOf } from './perf.js';
import { Post } from './post.js';
import { Ready, Swap } from './ready.js';
let post = null;
import { steam, STEAM } from './breath.js';
import { Snowballs, BALL, pickTarget, splat } from './snowball.js';
import { NOTE, Notes, notePlace } from './notes.js';
import { photoAlbedo } from './phototrue.js';
import { earthHue } from './groundcover.js';
import { PUMP, WIDEST, Chase, Laps, Pumps, findFlat, lapOf, medalOf, onLoop, pumpWords, startAt, startOf, whereOn as loopWhere } from './pumptrack.js';
import { BAG, Bags, bagWords, fits as bagFits, spotOn as bagSpot, whereOn as bagWhere, worse as bagCost } from './airbag.js';
import { Campfires, FIRE, crackleAt, firePlace, fireWords, seatAt } from './campfire.js';
import { newGrime, getDirty, fallDirty, getSnowy } from './grime.js';
import { Dust, Tracks, prints, inSnow } from './fx.js';
import { LeafFall } from './leaffall.js';
import { Rain, RAIN, Drips, DRIPS, WET, WATER, tickWeather, kickup, setSnow, snowing } from './rain.js';
import { Birds } from './birds.js';
import { valleyFloor, easeFloor, setMistFloor, tickMist } from './mist.js';
import { Grass } from './grass.js';
import { Understory } from './understory.js';
import { Scrub } from './scrub.js';
import { Desert } from './desert.js';
import { GroundShade, GSHADE } from './groundshade.js';
import { Wildlife } from './wildlife.js';
import { Crowd, CROWD } from './crowd.js';
import { Walkers } from './walkers.js';
import { Locals } from './locals.js';
import { findCourse, rivalPace, yawOf } from './slalom.js';
import { Tally, GOALS, countOf, goalWords, marksHtml } from './goals.js';
import { goalsOf } from './trailgoals.js';
import { Judges, MEDALS as SHOW_MEDALS, SHOW, advice, fits as showFits, isCourse, layout, medalFor as showMedal, showRows, worse as showCost } from './slopestyle.js';
import { RELAY, relayBest, relayMedal, relayTime } from './relay.js';
import { parPace, parTime, pickOpen, pickPlace, placesOf } from './dash.js';
import { Stages } from './stages.js';
import { TRAIN, Train, trainLine, trainOver } from './train.js';
import { WAKE, easeTo, shelter, shown } from './slipstream.js';
import { RUB, rub, rubbed } from './elbow.js';
import { Line } from './trace.js';
import { Plan, Field, FIELD, canRace, drawField, fieldRows, howMany, inOrder, lineOn, nth, whoReal, withReal, REAL } from './field.js';
import { nextMap, nextTrail } from './onward.js';
import { Overground, ofClip, ofGhost } from './overground.js';
import { LINE_PX } from './slender.js';
import { lightSward } from './sward.js';
import { Strew } from './strew.js';
import { Climbers, onHedges } from './climbers.js';
import { setSee } from './foliage.js';
import { Eye, Meter } from './eye.js';
import { effectiveQuality, migrateQuality, AutoGuard, stepDown } from './gpu.js';
import { BUILDING, hasGL, keepPrograms, lossesOf, lowerOf, neverDelete, regain, shyGPU, standOf } from './regain.js';
import { Pace, SHARPEST, cleanMix, markOf, mixOf, partsFrom, qualityFrom, sameWorld } from './graphics.js';
import { GraphicsPanel } from './graphicspanel.js';
import { tonight } from './stars.js';
import { liveLight, fetchWeather, snowy, LIVE } from './live.js';
import { seasonSnow } from './winter.js';
import { seasonFall } from './autumn.js';
import { Headlamp } from './night.js';
import { Beams, setSoft } from './softlight.js';
import { SKY_F } from './sky.js';
import { PeakLabels, labelReach } from './peaks.js';
import { Together } from './together.js';
import { cleanYou, numbered } from './person.js';
import { BIKES, cleanBike, bikeOf } from './bikes.js';
import { TyreOffer, cleanTyres, cleanSprings } from './setup.js';
import { Posture } from './posture.js';
import { ClimbOffer, lawAt, shownAs } from './emotor.js';
import { Progress, GEAR, gearItem, starterKit } from './progress.js';
import { Profile } from './profile.js';
import { Garage } from './garage.js';
import { cardFrom, profileModel, profileHTML, localBests, parseRiderParam, riderLink, compareCards, titleFor } from './riderpage.js';
import { Account } from './account.js';
import { cellOf, timeAt } from './crew.js';
import { dayKey, dailySpot, dailyRoute, dailyBoard, msToNextDay, dailyCondition, dailyOpen, dailyNumber, dailyShareText, dailyStreak, monthOf, fmtDay } from './daily.js';
import { dailyPanelHtml, dailyResultHtml, streakNote } from './dailyview.js';
import { SEASON, newSeason as freshSeason, nextUp, toBeat, leaveHut, rode, hotSeat, seatPace, seatHtml, standings, endSeason, seasonIn, seasonKey, keyCondition, roundTrack, runTable, pointsTable, startList, roundPoints, seasonHtml, seasonSay, finalRows } from './season.js';
import { CUP, weekOf, cupNumber, cupOpen, cupLeft, cupSpot, cupCondition, cupStages, stageBoard, nextStage, sumTimes, cupTable, stagesHtml, tableHtml, leftText, cupText } from './cup.js';
import { startSW } from './swclient.js';
import { portalName, portalFromPage, PortalSdk, loadSdk } from './portal.js';
import { filterWords, cleanName, cleanMap } from './wordfilter.js';
import { clock } from './clock.js';
import { beside, gapAt as apartAt, WATCH } from './watchrun.js';
import { Recorder, MARKS, marksOf, markAt, Player, CAMS, CAM_NAME, camAt, photoScale, photoName, photoCaption, fmtClock, liftOf } from './replay.js';
import { Company, withWords } from './company.js';

const $ = (id) => document.getElementById(id);
// load timeline: performance marks dl:* (tests/browser/load.smoke.mjs reads them; F3 shows the last ride's)
const mark = (n) => { try { performance.mark('dl:' + n); } catch { /* old browsers */ } };
mark('main');
// a game portal's build (src/portal.js): its SDK, its rules. null on the game's own site
const PORTAL = portalFromPage();
const portalSdk = new PortalSdk(null);
const portalUp = PORTAL ? loadSdk(PORTAL).then((sdk) => { portalSdk.sdk = sdk; return portalSdk.init(); }) : Promise.resolve(false);
document.body.classList.toggle('portal', !!PORTAL); filterWords(!!PORTAL);
let adPause = false;   // a portal ad is playing: the ride waits, the sound is off
// a link into the game with these query params: on a portal, its own invite link (the game runs in its frame)
// (a plain object keeps the old daily-link spelling: `at` as written, other values URI-encoded)
function gameLink(params) {
  const q = params instanceof URLSearchParams ? params : null;
  const pairs = q ? [...q] : Object.entries(params);
  if (PORTAL) { const l = portalSdk.inviteLink(Object.fromEntries(pairs)); if (l) return l; }
  const g = q && q.get('g'); if (g) { const rest = new URLSearchParams(pairs.filter(([k]) => k !== 'g')); return `${location.origin}${location.pathname}?${rest}#g=${encodeURIComponent(g)}`; }   // (a run is long: behind the # it is not sent to the server, and servers refuse addresses that are too long)
  const search = q ? `${q}` : pairs.map(([k, v]) => `${k}=${k === 'at' ? v : encodeURIComponent(v)}`).join('&');
  return `${location.origin}${location.pathname}?${search}`;
}
// an ad at a natural break (portals only, at most every few minutes), then go on
function adBreak(then) {
  if (!PORTAL || !portalSdk.ready) { then(); return; }
  portalSdk.midgame({ pause: () => { adPause = true; sound.sleep(); }, resume: () => { adPause = false; sound.rouse(); } }).then(() => then());
}
// a few real trails have names that are not for the portal's players (13 and up): the worst words are cut short, on a portal only
function mildNames(area) { if (PORTAL) for (const t of [...area.trails, ...area.lifts]) t.name = cleanMap(t.name); }
const soundWanted = () => settings.sound === '1' && !portalSdk.muted;
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const RADIUS = 5000;
const TILE_RADIUS = 4500;   // vector-tile fallback: ~40 z14 tiles
async function fetchJson(url, ms) { const c = new AbortController(); const t = setTimeout(() => c.abort(), ms); try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(t); } }       // trails loaded around the start
const FREE_R = 6500;       // free-ride limit
const isTouch = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
document.body.classList.toggle('touch', isTouch); watchShown();
// every tip, title and help line the way this device works (src/controls.js)
const tell = (id) => saidHere(id, isTouch);
const showHelp = (pad = !isTouch) => { $('keyRows').innerHTML = helpHTML(isTouch, pad, PORTAL ? { voice: PORTAL.voice } : {}); };
keepTaps(document);   // a tap right after a drag, or with the other thumb while you steer, still presses the button

// ---------- settings ----------
// the device, for Graphics on Auto (src/gpu.js); its GPU's name is filled in once the renderer is up
// on a portal the player's cloud save comes down before the game reads its saves (the SDK answers in well under
// a second there; a blocked or slow one is given up on at ADS.INIT_MS)
if (PORTAL) { await portalUp.catch(() => false); portalSdk.mirror(localStorage); }
const DEV = { touch: isTouch, memory: navigator.deviceMemory, cores: navigator.hardwareConcurrency, screenMin: Math.min(screen.width, screen.height), renderer: '' };
// a first ride on this device: a kit of their own, kept for next time
if (!localStorage.getItem('dirtline:settings')) localStorage.setItem('dirtline:settings', JSON.stringify(starterKit()));
const settings = Object.assign({ frame: 'orange', jersey: 'blue', quality: 'auto', assist: '1', autoLevel: '1', units: /US|LR|MM/.test(navigator.language || '') ? 'imperial' : 'metric', imagery: 'esri', sound: '1', music: '0', rumble: '1', fps: '0', tutDone: '', online: '1', rider: '', light: 'day', season: 'live', cam: 'mid', peaks: '1', helmet: 'white', rims: 'alloy', you: '', race: '0', field: '1', line: '1', crewSky: '1', tilt: '0', steer: 'mid', hand: 'left' },
  migrateQuality(JSON.parse(localStorage.getItem('dirtline:settings') || '{}'), DEV));
if (!settings.rider || !NAME_RE.test(settings.rider)) settings.rider = riderName();
// on a portal you ride under your account's name there, as it is today (it can be changed there at any time); a guest under a made-up one
if (PORTAL) {
  const named = () => portalSdk.username().then((n) => { const v = n && portalName(n); if (!v || v === settings.rider) return; settings.rider = v; saveSettings(); try { together.rename(); } catch { /* not up yet: it starts with this name */ } });
  named(); portalSdk.onAuth(named);
}
if (PORTAL) settings.imagery = PORTAL.imagery;
// baked spot photos (portal imagery, src/baked.js): the index comes down once, early, with the rest of the boot
const bakedIdx = IMAGERY[settings.imagery] && IMAGERY[settings.imagery].baked ? fetchJson(IMAGERY[settings.imagery].baked, 15000).catch(() => null) : null;
const board = new Board({ enabled: () => settings.online === '1', name: () => settings.rider });
const saveSettings = () => localStorage.setItem('dirtline:settings', JSON.stringify(settings));
mine.set(settings.keys); sayPage(document, isTouch); showHelp();
// keys of your own, and their names as your keyboard has them: whatever names one is said again when that changes
const keysSaid = () => { sayPage(document, isTouch); showHelp(); keyPanel.draw(); if (tut && !tut.done) showTut(); };
const keyPanel = new KeyPanel($('keyPick'), mine, () => { keys.clear(); settings.keys = mine.save(); saveSettings(); keysSaid(); });
const learnKey = (e) => { if (!e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && mine.learn(e.code, e.key)) keysSaid(); };
$(isTouch ? 'handRow' : 'keysRow').classList.remove('hide');
if (!isTouch) { $('keysOwn').onclick = () => { const on = $('keyPick').classList.toggle('hide'); $('keysOwn').textContent = on ? 'Change' : 'Done'; keyPanel.draw(); }; }
const applyTuning = () => { TUNING.assist = settings.assist === '1' ? 1 : 0; TUNING.autoLevel = settings.autoLevel === '1' ? 1 : 0; TUNING.hand = (HANDS[settings.steer] || HANDS.mid)[0]; document.body.classList.toggle('righty', isTouch && settings.hand === 'right'); };
applyTuning();

// ---------- light ----------
// The ride's light: a daily's own, the chosen preset, or Live (src/live.js: the real sun over this place now, and
// its weather). p: the place being ridden (null on the map: Live shows a clear day there). say: tell the rider.
const live = { wx: null, wxAt: 0, wxFor: '', at: 0, asking: false };
// the weather there, read now and every quarter hour; the light (and the snow) follow when it lands
function askWeather(p, then = null) {
  if (PORTAL && !PORTAL.weather) return;   // (its terms: not on a site with ads)
  const key = `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`, now = Date.now();
  if (live.asking || (live.wxFor === key && now - live.wxAt <= LIVE.WEATHER)) return;
  live.asking = true; live.wxAt = now;
  fetchWeather(p.lat, p.lon).then((w) => { live.asking = false; live.wx = w; live.wxFor = key; if (!ride || ride.place !== p) return; snowWant = snowAt(p); if (then) then(w); });
}
const weatherAt = (p) => (live.wxFor === `${p.lat.toFixed(2)},${p.lon.toFixed(2)}` ? live.wx : null);
// how much snow lies on the place being ridden (src/winter.js), by the season set; snowWant: where it is heading
let snowWant = 0;
// the light and season to ride in: your own, or your crew's (src/crewsky.js). crewHas: () -> { l, s } or null (there is no crew until further down)
let crewHas = () => null;
const skySet = () => { const c = settings.crewSky !== '0' && crewHas(); return c ? { light: c.l, season: c.s } : { light: settings.light, season: settings.season }; };
const snowAt = (p) => { const w = weatherAt(p); return seasonSnow(skySet().season, p.lat, p.lon, world && world.terrain.tiles.size ? world.ground(0, 0) : 0, new Date(), w && Number.isFinite(w.snow) ? w.snow : null); };
// a ready-made light with its sun where it stands over this mountain (src/sunside.js). sunFall: how the slope you start on falls away, once it is there
let sunFall = null, skyMs = Date.now();   // (skyMs: the moment whose stars are overhead)
const sideFall = () => (settings.crewSky !== '0' && crewHas() && ride && ride.listed && mainFall(ride.listed)) || sunFall;   // (a crew has one sky: one sun)
const readyLight = (pick, p) => { const name = pick === 'storm' ? 'rain' : pick, L = pick === 'storm' ? stormy(S.LIGHTS.rain) : S.LIGHTS[name]; storming = pick === 'storm'; S.setLight(name, L && p ? { ...L, dir: sunOver(L.dir, p.lat, sideFall()) } : null); };
function setLight(p, say = false) {
  if (p) S.turnStars(p.lat, p.lon, skyMs = skySet().light === 'live' && !p.daily && !p.cup && !p.season ? Date.now() : tonight(p.lon));   // the real stars over it: now, or tonight
  if (p && (p.daily || p.cup || p.season)) { readyLight((p.daily ? dailyCondition(p.daily) : p.cup ? cupCondition(p.cup) : keyCondition(p.season)).light, p); return; }
  if (skySet().light !== 'live') { readyLight(skySet().light, p); return; }
  if (!p) { storming = false; S.setLight('day'); return; }
  const now = Date.now();
  const wx = weatherAt(p), r = liveLight(S.LIGHTS, p.lat, p.lon, now, wx);
  if (wx && snowy(wx.code) && snowWant > 0.5) r.L = { ...r.L, rain: 0.7 };   // it snows there
  storming = !!r.storm; S.setLight(r.name, r.L); live.at = now;
  if (say) toast(`Live light: ${r.storm ? 'a thunderstorm there now' : r.name === 'rain' ? 'raining there now' : r.name === 'overcast' ? 'cloudy there now' : r.name === 'night' ? `night there${r.moon && r.moon.el > 0 ? `, ${moonWord(r.moon.illum)} up` : ', no moon'}: lamp on` : r.el < 0 ? 'after sunset there' : r.name === 'golden' ? 'golden hour there' : r.name === 'dusk' ? 'dusk there' : 'daylight there'}`, 3000);
  askWeather(p, (w) => { if (skySet().light === 'live') setLight(p, say && !!w && rainyOrGrey(w)); });
}
let storming = false;   // is there a thunderstorm (src/storm.js)?
const moonWord = (k) => (k > 0.94 ? 'full moon' : k > 0.6 ? 'bright moon' : k > 0.35 ? 'half moon' : 'thin moon');
const rainyOrGrey = (w) => w.code >= 45 || (w.cloud || 0) >= LIVE.CLOUDY[0];
// ---------- renderer ----------
// (Medium and High smooth their edges in the post pass's own picture: the screen's needs none)
// what is told while there are no graphics (src/regain.js); null: the game again
function showGone(w) {
  const el = $('gone'), b = el.querySelector('button'); el.classList.toggle('hide', !w); if (!w) return;
  el.querySelector('h2').textContent = w.title; el.querySelector('p').textContent = w.text; el.querySelector('.bar').classList.toggle('hide', !!w.button); b.classList.toggle('hide', !w.button); b.textContent = w.button || ''; b.onclick = () => location.reload();
}
let S; try { S = createScene($('c'), { antialias: !isTouch && settings.quality !== 'custom' && !QUALITY[effectiveQuality(settings.quality, DEV, settings.autoCap)]?.post }); } catch (e) {
  if (hasGL()) throw e;
  regain({ show: showGone, reload: () => location.reload(), phone: isTouch, start: true }); await new Promise(() => {});   // none to be had: nothing else starts, the page opens anew once there are
}
const ready = new Ready(S.renderer), vital = (o) => !!(o.material.userData && o.material.userData.vital);   // (never kept waiting: the ground)
setLight(null);
try { const gl = S.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'); DEV.renderer = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || ''); } catch { /* no name: an unknown GPU */ }
const shy = isTouch && shyGPU(DEV.renderer); if (shy) neverDelete(S.renderer.getContext());
// G: the graphics in force, row by row (src/graphics.js): the chosen mix, Auto's pick for this device, or the player's own; QN: the ready mix that is, or that
// it began as; QK: a mark for notes about it; Q: the settings the world and the screen go by; P: what the rest goes by
let G, QN, QK, Q, P;
function chooseGraphics() {
  const own = settings.quality === 'custom', auto = effectiveQuality(settings.quality, DEV, settings.autoCap); G = own ? cleanMix(settings.gfx, auto) : mixOf(auto);
  QN = G.base; QK = own ? markOf(G) : QN; Q = own ? qualityFrom(G, QUALITY) : QUALITY[QN]; P = partsFrom(G); VIEW.FOV = P.fov; S.setBright(P.bright);
}
chooseGraphics();
// pic: the picture as it is drawn. It follows the settings (picOf) once every program of the other one is there (changePicture)
const picOf = () => ({ post: !!Q.post, shadows: !!Q.shadows, made: Q.post ? !!Q.ao + '/' + (Q.samples ?? 4) : '' });
let pic = picOf(), swap = null;
const smoothed = () => !!Q.post && Q.samples !== 0, pace = new Pace(), behind = new Behind(), postNow = () => { const o = { ao: !!Q.ao, samples: Q.samples ?? 4 }, p = new Post(S.renderer, o); p.made = o.ao + '/' + o.samples; p.glow = P.glow; p.beams = P.beams; return p; };
const autoGuard = new AutoGuard();
const scaler = new ResScaler({ min: 0.5 });
const today = () => Math.floor(Date.now() / 864e5);
// a quick phone draws finer than its quality asks for (Q.sharp: up to how many pixels a CSS pixel), never finer than its screen
// own: pixels drawn for a CSS pixel at scale 1. With the post pass the screen's canvas keeps its size (most) and the scene is drawn at fewer pixels
// and sharpened up to it (src/post.js); without it the canvas itself changes size
// (a sharpness the player has fixed is a share of the screen's own, and stays)
const own = () => (S.size ? 1 : Q.res ? most() * Q.res : Math.min(devicePixelRatio || 1, Q.dpr)), most = () => (S.size ? 1 : Math.min(devicePixelRatio || 1, Q.res ? SHARPEST : Q.sharp || Q.dpr));
// how many pixels a CSS pixel the scene is drawn at in this frame
const drawnAt = () => (S.size ? 1 : replay && replay.shoot ? photoScale(innerWidth, innerHeight, devicePixelRatio) : Math.min(most(), own() * scaler.scale));
const resetSharp = () => { if (Q.res) { scaler.max = 1; scaler.reset(); return; } scaler.min = Q.post ? 0.5 : 0.55; scaler.max = Math.max(1, most() / own()); scaler.reset(ceilOf(settings.sharp, QK, today()), Q.post ? keptScale(settings.res, QK, today()) || startScale(innerWidth, innerHeight, own(), isTouch) : 1); };
// what this device settled on is where its next ride begins
// (unless the picture's size turned out not to be what's slow)
const keepRes = () => { const scale = Math.min(1, scaler.scale); if (!Q.post) return; if (scaler.futile) delete settings.res; else settings.res = { q: QK, scale, day: today() }; saveSettings(); };
scaler.onCeil = (ceil) => { settings.sharp = { q: QK, ceil, day: today() }; saveSettings(); };
resetSharp();
const vw = () => (S.size ? S.size[0] : innerWidth), vh = () => (S.size ? S.size[1] : innerHeight);   // the picture's size: the page's, or a film's own
const resize = () => S.resize(pic.post ? most() : own() * scaler.scale);
addEventListener('resize', () => { resize(); globe && globe.resize(); });
resize();
S.setShadows(pic.shadows);
loader.parallel = isTouch ? 4 : 6;
const sound = new Sound().bindPage();
// game controllers: polled every frame; rumble and phone buzz on landings, crashes and bottom-outs
const pad = new Pad();
let pads = true;   // (one that was there before the page has no event for it until a button is pressed)
addEventListener('gamepadconnected', () => { pads = true; toast('Controller connected', 1800); showHelp(true); sound.wake(soundWanted()); });
addEventListener('gamepaddisconnected', () => { if (!pad.current()) { pads = false; toast('Controller disconnected', 1800); showHelp(); } });
function feel(ev) {
  sound.event(ev);
  if (settings.rumble === '0') return;
  if (pad.rumble(rumbleFor(ev))) return;
  const ms = isTouch && navigator.vibrate ? phoneBuzz(ev) : 0;
  if (ms) try { navigator.vibrate(ms); } catch { /* not allowed */ }
}
const records = new Records(), sketches = new Sketchbook();
// records follow a trail's name, so they survive switching between map sources (ids differ)
const routeKey = (r) => (r.name && !isDrawn(r.id) && !r.via && !r.nameless ? `${r.kind}:${r.name.toLowerCase()}` : r.id);
const spray = new Dust(S.scene, 200), dust = new Dust(S.scene, 160, spray); spray.setKind(WATER); spray.points.name = 'spray'; spray.points.visible = false;
const air = new Dust(S.scene, 90); air.setKind(STEAM); air.points.name = 'breath'; air.points.visible = false;   // breath in the cold (src/breath.js)
const chin = new THREE.Vector3(), breath = (m, yaw, speed, dt) => steam(air, m.userData, () => m.userData.head.getWorldPosition(chin), yaw, speed, dt, WET[3]);
function airs(dt) { if (!(air.points.visible = (air.alive = (air.alive || 0) - dt) > 0)) return; air.update(dt); }
spray.lightAt = dust.lightAt = (x, y, z) => { const [sun, sky] = treeShade.at(x, y, z); return 0.65 * sun * houseShade.at(x, y, z) + 0.35 * sky; };   // dim under the trees
const headlamp = new Headlamp();   // the rider's helmet lamp after dark (src/night.js)
const tracks = new Tracks(S.scene), lineAhead = new Line(S.scene);
const rain = new Rain(S.scene, RAIN.N.high), drips = new Drips(S.scene), leafFall = new LeafFall(S.scene), looking = new THREE.Vector3();
const birds = new Birds(S.scene);
const birdLight = { sun: S.sun, hemi: S.hemi, fog: S.scene.fog, sunDir: S.sunDir, camera: S.camera, height: innerHeight };
const grass = new Grass(S.scene);
const understory = new Understory(S.scene);   // ferns and shrubs on the forest floor and beside the trails
const climbers = new Climbers(S.scene), hedges = new Climbers(S.scene, onHedges(() => world && world.gardens));       // ivy and creepers up the houses
const strew = new Strew(S.scene);             // sticks, leaves and small plants on the forest floor
const groundShade = new GroundShade(S.scene);   // rocks' and shrubs' shadows
const wildlife = new Wildlife(S.scene, groundShade.U.gSun);   // deer, cows, sheep, horses
const walkers = new Walkers(S.scene, groundShade.U.gSun);   // people on foot in the villages
const crowd = new Crowd(S.scene, groundShade.U.gSun), aloft = new Map();   // people by the trails; how long each friend has been in the air (s)
const desert = new Desert(S.scene);           // yucca and cactus in the American Southwest
const scrub = new Scrub(S.scene);             // sagebrush out to the horizon in dry country
const peakLabels = new PeakLabels($('peaks'));   // named summits on the skyline
const COLORS = Object.fromEntries(Object.entries(GEAR).map(([k, list]) => [k, Object.fromEntries(list.map((g) => [g.id, g.color]))]));
// rider progress: achievements, levels, gear. Gear you haven't unlocked (old settings) falls back to the default.
const progress = new Progress();
for (const kind of Object.keys(GEAR)) if (!progress.has(kind, settings[kind])) settings[kind] = GEAR[kind][0].id;
const lookOf = (o) => ({ frameColor: gearItem('frame', o.frame).color, frameMetal: !!gearItem('frame', o.frame).metal, jersey: gearItem('jersey', o.jersey).color, helmet: gearItem('helmet', o.helmet).color, helmetMetal: !!gearItem('helmet', o.helmet).metal, rims: gearItem('rims', o.rims).color, you: o.you, bike: cleanBike(o.bike), tyres: cleanTyres(o.tyres) });
const setupOf = () => ({ tyres: cleanTyres(settings.tyres), springs: cleanSprings(settings.springs) });   // (src/setup.js)

// ---------- input ----------
const keys = new Set();
const inp = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false };
const touch = { x: 0, y: 0, hop: false, trick: false, brake: false, tuck: false, sprint: false };
function refreshData() {
  // F5 / Ctrl+R: refresh what is on screen in place, never a full reload that drops your run
  if (mode === 'ride') {
    if (openPanel === 'trails') renderTrails();
    else if (openPanel === 'prof') profile.render();
    else if (openPanel === 'crew' && together.on) together.renderPanel();
    else if (openPanel === 'dailyp') renderDaily();
    toast('Refreshed');
  } else { renderList(); if (dailyIsOpen()) renderDaily(); toastPick('Refreshed'); }
}
function focusSearch() {
  if (mode === 'ride') {
    if (openPanel !== 'trails') togglePanel('trails');
    $('trailQ').focus(); $('trailQ').select();
  } else if (mode === 'pick') { $('q').focus(); $('q').select(); }
}
addEventListener('keydown', (e) => {
  const r = route(e);
  if (r.prevent) e.preventDefault();
  if (r.act === 'refresh') { if (!e.repeat) refreshData(); return; }
  if (r.act === 'search') { focusSearch(); return; }
  if (r.act === 'submit') { submitFor(e.target); return; }
  if (r.act === 'close' && r.field) { e.target.blur(); if (replay) replayBack(); else if (tmap.isOpen) toggleMap(); else if (openPanel) togglePanel(openPanel); else if (dailyIsOpen()) closeDaily(); return; }
  if (r.act === 'text') return;
  const code = mine.game(e.code); learnKey(e);   // (the usual key that yours stands for: src/ownkeys.js)
  keys.add(code); if (code === 'KeyJ' && !e.repeat) tapped = true;
  if (r.act === 'held') return;
  if (mode !== 'ride') { if (code === 'Escape' && dailyIsOpen()) closeDaily(); return; }
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  sound.wake(soundWanted());
  if (replay) {
    // in a replay: Space pause, arrows skip 2 s (Shift: one frame), C camera, F photo, R film, V / Esc back to riding
    if (code === 'ArrowLeft') replaySeek(replay.player.t - (e.shiftKey ? 1 / 30 : 2));
    if (code === 'ArrowRight') replaySeek(replay.player.t + (e.shiftKey ? 1 / 30 : 2));
    if (e.repeat) return;
    if (code === 'Escape') replayBack();
    if (replay && replay.shotOpen) return;
    if (code === 'Space') replayToggle();
    if (code === 'KeyC') setReplayCam(CAMS[(CAMS.indexOf(replay.cam) + 1) % CAMS.length]);
    if (code === 'KeyF') takePhoto();
    if (code === 'KeyR') openFilm();
    if (code === 'KeyV') closeReplay();
    return;
  }
  if (e.repeat) return;
  if (pan) { panEnd(); if (code === 'KeyZ' || code === 'Escape') return; }
  if (code === 'KeyV') openReplay(!$('result').classList.contains('hide'));
  if (code === 'KeyM') toggleMap();
  if (code === 'KeyN' && together.voice.on) together.voice.setMuted(!together.voice.muted);
  if (code === 'KeyT') togglePanel('trails');
  if (code === 'KeyB') { togglePanel('prof'); if (openPanel === 'prof') profile.render(); }
  if (/^Digit[1-6]$/.test(code) && together.on) together.say(Number(code.slice(5)) - 1);   // quick chat
  if (code === 'KeyP' && together.on) { togglePanel('crew'); if (openPanel === 'crew') together.renderPanel(); }
  if (code === 'KeyC') cycleCam();
  if (code === 'KeyX' && together.on) together.pointOut();   // look at that: the next jump, marked for the others
  if (code === 'KeyG') together.signal('🙌');   // a hand up: a high five, for whoever rides up beside you
  if (code === 'F3') { e.preventDefault(); settings.fps = settings.fps === '1' ? '0' : '1'; saveSettings(); renderSettings(); }
  if (code === 'KeyQ' && !e.repeat) throwBall();
  if (code === 'KeyE' && !e.repeat) promptKey();
  if (code === 'KeyZ') goAgain();
  if (code === 'KeyR') restartRun();
  if (code === 'KeyO' && shownCard() && !$('resOn').classList.contains('hide')) $('resOn').click();
  if (code === 'Escape') { if (tmap.isOpen) toggleMap(); else if (openPanel) togglePanel(openPanel); else exitRide(); }
});
addEventListener('keyup', (e) => keys.delete(mine.game(e.code)));
addEventListener('blur', () => keys.clear());
let tapped = false;   // the trick key went down since the last frame: a tap can be over before anyone looks
function readInput() {
  const k = (c) => keys.has(c);
  const up = k('KeyW') || k('ArrowUp'), down = k('KeyS') || k('ArrowDown');
  const left = k('KeyA') || k('ArrowLeft'), right = k('KeyD') || k('ArrowRight');
  let steer = (right ? 1 : 0) - (left ? 1 : 0), fwd = (up ? 1 : 0) - (down ? 1 : 0);
  if (isTouch && (touch.x || touch.y)) { steer = touch.x; fwd = -touch.y; }
  if (tilt.kind !== '0') steer = clamp(steer + tilt.read(!!bike && !bike.grounded), -1, 1);
  // PUMP held and pulling back, or the front wheel up already: that is your weight on the bike, not the brake or the pedals (src/manual.js)
  const pp = pad.poll(), gp = padded ? null : pp, trick = k('KeyJ') || touch.trick || tapped, man = !!bike && bike.grounded && (bike.up > 0 || !!bike.man || (bike.speed > MANUAL.SLOW && (trick || (gp && gp.trick)) && Math.min(fwd, gp ? gp.fwd : 0) < -MANUAL.PULL));
  tapped = false;
  // keyboard / touch and a controller together: the biggest push on each axis wins
  const kb = { steer, fwd, pedal: man ? 0 : Math.max(0, fwd), brake: Math.max(0, man ? 0 : -fwd, touch.brake ? 1 : 0),
    hop: k('Space') || touch.hop, trick,
    sprint: k('ShiftLeft') || touch.sprint,   // touch: the pad pushed all the way up
    tuck: k('KeyF') || touch.tuck };   // touch: hold TUCK (why no Ctrl and no right Shift: src/keys.js TAKEN)
  if (gp) padActions(gp);
  const m = mergeInput(kb, gp);
  const air = bike && !bike.grounded;
  inp.steer = handed(clamp(m.steer, -1, 1), settings.steer);
  inp.pedal = air ? 0 : clamp(m.pedal, 0, 1);
  inp.brake = air ? 0 : clamp(m.brake, 0, 1);
  inp.lean = air || man ? clamp(m.fwd, -1, 1) : 0;
  inp.hop = m.hop; inp.trick = m.trick; inp.sprint = m.sprint; inp.tuck = m.tuck;
  return inp;
}
// everything else a controller does: lifts, runs, panels, maps (src/padmenu.js). What the game does on a key is asked for with that key
let padded = false; const padKey = (id) => window.dispatchEvent(new KeyboardEvent('keydown', { code: mine.of(id), bubbles: true })), padUp = (id) => window.dispatchEvent(new KeyboardEvent('keyup', { code: mine.of(id), bubbles: true }));
const isUp = (id) => !$(id).classList.contains('hide');
const padMenu = new PadMenu({
  open: () => mode !== 'ride' || paused() || garage.isOpen() || isUp('film') || isUp('shot') || !!together.watch, riding: () => mode === 'ride' && !!bike && !replay, replay: () => !!replay,
  key: (id) => { padKey(id); padUp(id); }, back: () => { for (const t of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(t, { code: 'Escape', key: 'Escape', bubbles: true })); },
  has: (k) => (k === 'map' ? true : k === 'crew' ? together.on : true), now: () => (tmap.isOpen ? 'map' : openPanel && MENU.MAIN.includes(openPanel) ? openPanel : null),
  panel: (k) => { if (tmap.isOpen) toggleMap(); if (k === 'map') { if (openPanel) togglePanel(openPanel); toggleMap(); return; } const b = $({ trails: 'bTrails', crew: 'bCrew', prof: 'bProf', settings: 'bSettings' }[k]); if (openPanel !== k) b.click(); },
  home: () => (isUp('shot') ? $('shot') : isUp('film') ? $('film') : isUp('riderPage') ? $('riderPage') : garage.isOpen() ? $('garage') : tmap.isOpen ? (isUp('tmPick') ? $('tmPick') : $('tmap')) : openPanel ? $(openPanel) : mode === 'pick' ? document.querySelector('.maplibregl-popup') || $('list') : mode === 'loading' ? $('loading') : $('watchBar')),
  card: () => (isUp('result') ? $('result') : null), seek: (d) => { if (replay && !replay.shotOpen) replaySeek(replay.player.t + d * 2); },
  look: (x, y, dt) => { if (bike && camMode !== 2) liftLook.aim(x, y, dt, camMode === 1 ? 1 : -1); },
  map: () => {
    if (tmap.isOpen) { const r = tmap.cv.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return { x, y, pan: (dx, dy) => { tmap.cx += dx / tmap.scale; tmap.cz += dy / tmap.scale; tmap.draw(); }, zoom: (k) => { tmap.zoomAt(x, y, k); tmap.draw(); }, tap: () => tmap.tap(x, y) }; }
    const m = mode === 'pick' && !openPanel && !garage.isOpen() && globe && globe.map; if (!m) return null; const c = m.getCanvas(), r = c.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    return { x, y, pan: (dx, dy) => m.panBy([dx, dy], { animate: false }), zoom: (k) => m.zoomTo(m.getZoom() + Math.log2(k), { animate: false }), tap: () => { for (const t of ['mousedown', 'mouseup', 'click']) c.dispatchEvent(new MouseEvent(t, { clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0, detail: 1 })); } };
  },
  aim: ({ x, y }) => { const e = $('padAim'); e.style.left = `${x}px`; e.style.top = `${y}px`; e.classList.remove('hide'); clearTimeout(aimT); aimT = setTimeout(() => e.classList.add('hide'), 4000); },
  used: (make) => { if (mine.pad === make) return; mine.pad = make; document.body.classList.add('padded'); keysSaid(); },
});
let aimT = 0;
// a key, the mouse or a finger again: back to their names
for (const t of ['keydown', 'pointerdown']) addEventListener(t, (e) => { if (!e.isTrusted || !mine.pad) return; mine.pad = ''; document.body.classList.remove('padded'); padMenu.to(null); keysSaid(); }, true);
// a controller's press-once buttons: Y camera, View replay (like C and V)
function padActions(gp) {
  if (!gp.camPress && !gp.replayPress) return;
  sound.wake(soundWanted());
  if (mode !== 'ride' || openPanel || tmap.isOpen) return;
  if (gp.camPress) { if (replay) { if (!replay.shotOpen) setReplayCam(CAMS[(CAMS.indexOf(replay.cam) + 1) % CAMS.length]); } else cycleCam(); }
  if (gp.replayPress) { if (replay) replayBack(); else openReplay(!$('result').classList.contains('hide')); }
}
// steering by turning the phone (src/tilt.js): on a tap in Settings, and after a reload on your first tap, as an iPhone wants one to ask at
const tilt = new TiltSteer(window);
async function setTilt(ask) {
  if (!isTouch) return; const ok = await tilt.set(settings.tilt, ask); if (!ask || settings.tilt === '0') return;
  if (ok) setTimeout(() => { if (settings.tilt !== '0') toast(tell(performance.now() - tilt.heard < TILT.WAIT ? 'tiltOn' : 'tiltNone'), 3500); }, TILT.WAIT / 3); else toast(tell('tiltNone'), 3500);
}
if (isTouch) { $('tiltRow').classList.toggle('hide', !tilt.can); if (settings.tilt !== '0') { setTilt(false); addEventListener('pointerup', () => { if (settings.tilt !== '0' && tilt.kind === '0') tilt.set(settings.tilt, true); }, { once: true }); } }
// touch: left stick, right buttons
(function touchControls() {
  const stick = $('stick'), knob = $('knob');
  let id = null;
  const move = (e) => {
    const r = stick.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = (e.clientX - cx) / (r.width / 2), dy = (e.clientY - cy) / (r.height / 2);
    const L = Math.hypot(dx, dy); if (L > 1) { dx /= L; dy /= L; }
    knob.style.transform = `translate(${dx * 44}px, ${dy * 44}px)`;
    // a little dead zone, then a curve for fine steering
    const curve = (v) => { const a = Math.max(0, Math.abs(v) - 0.12) / 0.88; return Math.sign(v) * a * a * 0.6 + Math.sign(v) * a * 0.4; };
    touch.x = curve(dx); touch.y = curve(dy); touch.sprint = dy < -0.85;
  };
  stick.addEventListener('pointerdown', (e) => { id = e.pointerId; stick.setPointerCapture(id); move(e); sound.wake(soundWanted()); });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
  const end = (e) => { if (e.pointerId !== id) return; id = null; knob.style.transform = ''; touch.x = touch.y = 0; touch.sprint = false; };
  stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
  const hold = (el, key) => {
    const on = (e) => { e.preventDefault(); touch[key] = true; if (key === 'trick') tapped = true; el.classList.add('on'); sound.wake(soundWanted()); };
    const off = () => { touch[key] = false; el.classList.remove('on'); };
    el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('pointerleave', off);
  };
  hold($('bHop'), 'hop'); hold($('bTrick'), 'trick'); hold($('bBrake'), 'brake'); hold($('bTuck'), 'tuck');
  // with PUMP held, pulling the pad back is a manual; in the air the pad says which trick
  for (const n of ['pointerdown', 'pointerup', 'pointercancel', 'pointerleave']) $('bTrick').addEventListener(n, () => { const up = !!bike && !bike.grounded; $('padLow').textContent = !touch.trick ? 'BRAKE' : up ? 'NO HANDS' : 'MANUAL'; $('padHigh').textContent = touch.trick && up ? 'SUPERMAN' : 'PEDAL'; });
  // a drag on the view looks round, on a lift or riding (src/lifts.js LookRound)
  let at = null; const drop = (e) => { if (at && e.pointerId === at.id) { at = null; liftLook.held = false; } };
  $('c').addEventListener('pointerdown', (e) => { if (at || !ride || !bike || (!ride.lift && together.watch && !together.liftView) || camMode === 2 || replay) return; at = { id: e.pointerId, x: e.clientX, y: e.clientY }; liftLook.held = true; });
  addEventListener('pointermove', (e) => { if (!at || e.pointerId !== at.id) return; liftLook.drag(e.clientX - at.x, e.clientY - at.y); at.x = e.clientX; at.y = e.clientY; });
  addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
  document.addEventListener('contextmenu', (e) => { const sel = getSelection(); if (!allowMenu(e.target, sel && !sel.isCollapsed && e.target.contains(sel.anchorNode) ? String(sel) : '', mode === 'ride')) e.preventDefault(); });
})();

// ---------- picker ----------
let mode = 'pick', globe = null;
// the service worker: repeat visits start from cached files and tiles; an update is moved into on the globe
const sw = PORTAL && !PORTAL.sw ? { check() {}, atGlobe() {} } : startSW({ canReload: () => mode === 'pick' && !openPanel && document.activeElement?.id !== 'q', waiting: () => { if (mode === 'ride') toast('New version ready: go back to the map', 3500); } });
function showPicker() {
  mode = 'pick';
  for (const id of ['hud', 'touch', 'loading', 'trails', 'settings', 'crew', 'prof', 'replay', 'dailyp']) $(id).classList.add('hide');
  if (openPanel) openPanel = null;
  document.body.classList.remove('dopen');
  $('map').classList.remove('hide'); $('rail').classList.remove('hide'); $('pickHint').classList.remove('hide');
  renderList();
  $('c').classList.add('hide');
  sw.check(); sw.atGlobe();
  if (!globe) {
    // MapLibre (~280 KB gzipped) is only for this globe: a ride link never loads it (index.html starts it
    // early for the picker)
    globeP ||= mapLibre().then(() => {
      if (!globe) globe = new Globe($('map'), { portal: PORTAL, imperial: () => settings.units === 'imperial', north: tell('mapNorth'), onRide: (p) => startRide(p), onStatus: toastPick, onList: (l) => { inView = l; if (tab === 'nearby') renderList(); } });
    });
  } else globe.resize();
}
let globeP = null;
function mapLibre() {
  if (window.maplibregl) return Promise.resolve();
  return new Promise((ok) => {
    let s = document.getElementById('mlScript');
    if (!s) { s = document.createElement('script'); s.id = 'mlScript'; s.src = 'vendor/maplibre-gl.js'; document.head.appendChild(s); }
    s.addEventListener('load', ok); s.addEventListener('error', ok);   // no MapLibre: the Globe says so
    if (window.maplibregl) ok();
  });
}
let tab = 'featured', inView = null, results = [], area = '';   // area: the part of the world picked on the Featured list ('': all of them, the nearest first)
const isNew = (p) => !!p.added && Date.now() - Date.parse(p.added) < 21 * 864e5;
let zone = null; try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* then as if in Colorado */ }
const PARTS = byArea(FEATURED.map((f) => ({ ...f, featured: true })), homeArea(zone), isNew), shownParts = () => PARTS.filter((a) => !area || a.id === area);
function card(p, i) {
  const stats = p.kind === 'resort' ? [p.runs ? `${p.runs} runs` : '', p.lifts ? `${p.lifts} lifts` : '', p.vert ? inUnits(p.vert, 'm', settings.units === 'imperial') : ''].filter(Boolean).join(' · ') : '';
  const pill = p.kind === 'fun' ? `<span class="pill f">${esc(p.look)}</span>` : p.featured ? `<span class="pill ${p.kind === 'trails' ? 't' : ''}">${p.kind === 'trails' ? 'Trail network' : 'Bike park'}</span>` : p.bike ? '<span class="pill">Bike trails</span>' : '';
  const fresh = (p.featured || p.kind === 'fun') && isNew(p) ? '<span class="pill new">New</span>' : '';
  const dist = p.dist != null ? `<span>${settings.units === 'imperial' ? Math.round(p.dist / 1609.34) + ' mi' : Math.round(p.dist / 1000) + ' km'} away</span>` : '';
  return `<button class="card" data-i="${i}"><b>${esc(p.name)}</b><div class="meta">${fresh}${pill}${dist}<span>${esc(p.place || '')}</span>${stats ? `<span>${esc(stats)}</span>` : ''}</div>${p.blurb ? `<p>${esc(wordsIn(p.blurb, settings.units === 'imperial'))}</p>` : ''}</button>`;
}
function currentList() { return tab === 'fun' ? FUN : tab === 'featured' ? shownParts().flatMap((a) => a.spots) : tab === 'nearby' ? inView || [] : results; }
function dailyCard() {
  const day = dayKey(), spot = dailySpot(day, FEATURED); if (!spot) return '';
  const h = Math.floor(msToNextDay() / 3600000), mine = progress.dailyLog[day], done = progress.dailyDone === day, cond = dailyCondition(day);
  const st = dailyStreak(progress.dailyDays, day);
  return `<div class="daily"><small>Daily #${dailyNumber(day)} · new in ${h ? h + ' h' : 'under an hour'}</small><b>${esc(spot.name)}</b><span class="muted">${cond.icon} ${esc(cond.name)} · ${mine && mine.t ? `your best ${fmtTime(mine.t)}` : done ? 'you have a time in' : 'one trail, one leaderboard for every rider'}${st.current ? ` · ${streakNote(st, h)}` : ''}</span><span class="drow"><button class="btn go sm" id="dailyGo">${done ? 'Ride it again' : "Ride today's trail"}</button><button class="btn sm" id="dailyCal" aria-label="Daily calendar and your results">Calendar</button></span></div>`;
}
// what is on today (the daily, the cup, the season), the parts of the world to choose from, and the mountains under their part's name
function featuredHtml() {
  let i = 0; return `<div class="events">${dailyCard()}${cupHtml(weekOf(dayKey()))}${seasonHtml(seasonOf(), placeName)}</div><div class="areas" role="group" aria-label="Part of the world"><button data-area="" class="${area ? '' : 'on'}" aria-pressed="${!area}">All ${FEATURED.length}</button>${PARTS.map((a) => `<button data-area="${a.id}" class="${area === a.id ? 'on' : ''}" aria-pressed="${area === a.id}">${esc(a.name)}</button>`).join('')}</div>`
    + shownParts().map((a) => `<h4 class="area">${esc(a.name)}<small>${a.spots.length}</small></h4>${a.spots.map((p) => card(p, i++)).join('')}`).join('');
}
// a ride you did for real, from its file (src/realui.js, loaded when it is asked for)
let realMod = null, real = null;
const needReal = () => (realMod ||= import('./realui.js').then((M) => (real = new M.RealRides({ spots: FEATURED, toast: (t, ms) => (mode === 'ride' ? toast(t, ms) : toastPick(t)), fmtTime, fmtLen, fmtAlt, dif: difIcon, best: bestOf, fresh: () => { if (tab === 'rides') renderList(); }, go: (p) => { if (mode === 'ride') exitRide(); startRide(p); } }))).catch((e) => { realMod = null; throw e; }));
const openReal = (files) => { if (files && files.length) needReal().then((R) => R.open(files)).catch(() => toast('That could not be opened. Try it again.')); };
{
  const inp = $('realFile'); if (isTouch) inp.removeAttribute('accept');   // (phones grey out files of a kind they do not know)
  inp.onchange = () => { const f = [...inp.files]; inp.value = ''; openReal(f); };
  const holds = (e) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files'); addEventListener('dragover', (e) => { if (holds(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  addEventListener('drop', (e) => { if (holds(e)) { e.preventDefault(); openReal(e.dataTransfer.files); } });
}
function renderList() {
  if (tab === 'rides') { if (real) $('list').innerHTML = real.html(); else { $('list').innerHTML = ''; needReal().then(() => { if (tab === 'rides') renderList(); }, () => toast('That could not be loaded. Try it again.')); } return; }
  const l = currentList();
  $('list').innerHTML = tab === 'featured' ? featuredHtml() : l.length ? l.slice(0, 120).map(card).join('') : `<p class="muted" style="padding:12px">${tab === 'nearby' ? 'Zoom in on a mountain range to list the ski areas in view.' : 'Nothing found.'}</p>`;
}
function pickArea(id) {   // the chips stay where they are under the finger, the list starts at its top
  const L = $('list'), x = L.querySelector('.areas').scrollLeft, e = L.querySelector('.events').scrollLeft; area = id; renderList(); L.querySelector('.events').scrollLeft = e;
  const row = L.querySelector('.areas'); row.scrollLeft = x; L.scrollTop = Math.min(L.scrollTop, L.querySelector('.events').offsetHeight); const on = row.querySelector('.on'); on.scrollIntoView({ block: 'nearest', inline: 'nearest' }); on.focus({ preventScroll: true });
}
$('list').addEventListener('click', (e) => {
  const ar = e.target.closest('[data-area]'); if (ar) { pickArea(ar.dataset.area); return; }
  if (e.target.closest('#dailyGo')) { rideDaily(dayKey()); return; }
  if (e.target.closest('#dailyCal')) { openDaily(); return; }
  if (e.target.closest('#cupGo')) { rideCup(); return; } const sg = e.target.closest('[data-season]'); if (sg) { seasonGo(sg.dataset.season); return; }
  if (e.target.closest('#cupTab')) { openDaily(); const c = $('dailyBody').querySelector('.cup'); if (c) c.scrollIntoView({ block: 'start' }); return; }
  if (e.target.closest('#realOpen')) { $('realFile').click(); return; } if (e.target.closest('#realForget')) { real.forget(); return; }
  const b = e.target.closest('.card'); if (!b) return; if (b.dataset.ride) { real.ride(b.dataset.ride); return; }
  const p = currentList()[Number(b.dataset.i)];
  if (p && p.kind === 'fun') startRide(p);   // (there is nothing to see of it on the globe)
  else if (p && globe) globe.show(p);
});
document.querySelectorAll('#rail .tabs button').forEach((b) => b.addEventListener('click', () => {
  tab = b.dataset.tab;
  document.querySelectorAll('#rail .tabs button').forEach((x) => x.classList.toggle('on', x === b));
  b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  renderList();
}));
$('search').addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = $('q').value.trim(); if (!q || !globe) return;
  $('list').innerHTML = '<p class="muted" style="padding:12px">Searching…</p>';
  try { results = await globe.search(q); } catch { results = []; }
  const rt = document.querySelector('[data-tab="results"]'); rt.textContent = 'Results'; rt.classList.remove('hide'); rt.click();
  if (results[0]) globe.fly(results[0].lat, results[0].lon, 11.5);
});
// Rides near me: the browser asks for location once; nothing leaves the page.
$('nearMe').addEventListener('click', () => {
  if (!globe || !navigator.geolocation) { toastPick('Location is not available in this browser.'); return; }
  $('list').innerHTML = '<p class="muted" style="padding:12px">Finding you…</p>';
  navigator.geolocation.getCurrentPosition((pos) => {
    const { latitude: lat, longitude: lon } = pos.coords;
    results = globe.nearest(lat, lon);
    const rt = document.querySelector('[data-tab="results"]'); rt.textContent = 'Near you'; rt.classList.remove('hide'); rt.click();
    if (!results.length) $('list').innerHTML = `<p class="muted" style="padding:12px">${tell('nearNone')}</p>`;
    globe.fly(lat, lon, results.length ? 8 : 11);
  }, () => { toastPick('Could not get your location. Search for a town instead.'); renderList(); }, { timeout: 12000, maximumAge: 600000 });
});
let pickToastT = 0;
function toastPick(t) { const h = $('pickHint'); h.textContent = t; h.classList.remove('hide'); h.classList.add('on'); clearTimeout(pickToastT); pickToastT = setTimeout(() => { h.classList.remove('on'); h.textContent = tell('pick'); }, 4000); }
renderList();

// ---------- a ride ----------
let ride = null, bike = null, rider = null, ghostModel = null, world = null;

let worldG = null;   // the graphics the present world was built with
const riderDetail = () => (P.life === 'high' ? 2 : 1);   // you are the one that is always seen from close by (src/bikeparts.js FINE)
// what grows, lives and stands round the rider, as the graphics have it; was: only what is different from then
function dressWorld(was = null) {
  const smooth = smoothed(), again = (k) => !was || was[k] !== P[k];
  if (again('plants') || was.smooth !== smooth) { for (const o of [grass, scrub, desert]) o.setQuality(P.plants); for (const o of [understory, strew, climbers, hedges]) o.setQuality(P.plants, smooth); for (const o of [grass, understory, scrub, desert, climbers, strew]) o.reset(); }
  if (world && again('plants')) { world.plants = P.plants; if (world.reeds) world.reeds.setQuality(P.plants); }
  if (again('shade')) { groundShade.setQuality(P.shade); groundShade.reset(); }
  if (again('life')) { for (const o of [wildlife, crowd, walkers]) { o.setQuality(P.life); o.reset(); } if (world && ride && ride.listed) { crowd.meet(ride.listed); dressCourses(); } }
  if (rider) recut(rider, riderDetail());
  if (world && again('towns')) for (const o of [world.buildings.dress, world.buildings.boards, world.eaves, world.pave, world.banks, world.lanes, world.street, world.courts, world.graves, world.wayside, world.rail, world.golf, world.hay, world.groves, world.steam, world.boats]) if (o) o.setQuality(P.towns);
}
// a change in the settings: all that can be is changed at once; the land, the trees and the shadows on them want the place built anew (applyGraphics)
function changeGraphics() {
  const was = { ...P, smooth: smoothed() }; chooseGraphics(); resetSharp(); resize(); if (world) dressWorld(was);
  if (post) { post.glow = P.glow; post.beams = P.beams; } changePicture(); gfxPanel.draw();
}
// Another kind of picture (shadows, the post pass, its samples) needs nearly every graphics program anew: the ride goes on in the one there is until they are
// built (src/ready.js Swap). Nothing ridden: at once
function changePicture() {
  const to = picOf(), same = (a, b) => a.post === b.post && a.shadows === b.shadows && a.made === b.made; if (swap && same(swap.to, to)) return; dropSwap(); if (same(pic, to)) return;
  if (mode !== 'ride' || !world || !rideDrawn) { takePicture(); return; }
  const next = to.post ? postNow() : null; swap = new Swap(ready, (f) => { S.setShadows(to.shadows); try { f(); } finally { S.setShadows(pic.shadows); } }, () => [...S.passes(next && next.rt, world.farRoot), ...(next ? next.passes() : [])], to.shadows && !pic.shadows);
  swap.to = to; swap.post = next; $('settings').classList.add('making');
}
function dropSwap() { if (swap && swap.post) swap.post.dispose(); swap = null; $('settings').classList.remove('making'); }
// from now on the picture is as the settings have it
function takePicture() {
  const to = picOf(); if (to.post === pic.post && to.shadows === pic.shadows && to.made === pic.made && !swap) { if (pic.post && !post) post = postNow(); return; }
  const next = swap && swap.post, was = post; if (swap) swap.done(); else ready.renew(); swap = null; pic = to; post = to.post ? next || postNow() : null; if (post && was) post.blur = was.blur; if (was) was.dispose(); S.setShadows(pic.shadows); resize(); $('settings').classList.remove('making');
}
const gfxPanel = new GraphicsPanel($('gfx'), { mix: () => G, custom: () => settings.quality === 'custom', set: (g) => { settings.quality = 'custom'; settings.gfx = g; saveSettings(); renderSettings(); changeGraphics(); }, waits: () => !!(ride && world && worldG && !sameWorld(worldG, G)), apply: applyGraphics, fps: () => (mode === 'ride' && stats.count > 20 ? stats.fps() : 0) });
// the same place again, right where you are
function applyGraphics() { if (!ride || !bike) return; if (openPanel) togglePanel(openPanel); closeReplay(); offLift(); startRide({ ...ride.place, at: { x: bike.p.x, z: bike.p.z, yaw: bike.yaw } }); }

const grime = newGrime();   // the dirt on you and your bike (src/grime.js)
let starts = 0;
const breathe = () => new Promise((r) => setTimeout(r, 0));   // the loading screen is drawn, and what has come in is handed on
async function startRide(p) {
  const turn = ++starts;
  rideDrawn = false; grime.value.fill(0);
  for (const n of ['ride', 'heights', 'osm', 'trails', 'gate', 'near', 'riding']) try { performance.clearMarks('dl:' + n); } catch { /* fine */ }
  mark('ride');
  const at = p.at; if (at) { p = { ...p }; delete p.at; }   // (where to stand, once: src/main.js applyGraphics)
  ahead(loader, p);             // its ground and trails, before the work below keeps the phone busy
  // a daily rides only at the day's own park, from the first daily up to today; it brings the day's light
  if (p.daily && !(dailyOpen(p.daily, dayKey()) && (dailySpot(p.daily, FEATURED) || {}).id === p.id)) p.daily = undefined;
  if (p.cup && (p.daily || !(cupOpen(p.cup, dayKey()) && (cupSpot(p.cup, FEATURED) || {}).id === p.id))) p.cup = undefined;   // (and the cup at the week's mountain: src/cup.js)
  if (p.season && (p.daily || p.cup || p.season !== seasonKey(seasonOf()))) p.season = p.seasonGo = undefined;   // (a round of the season that is over by now)
  sunFall = null; setLight(p, true); if (skySet().season === 'live') askWeather(p);
  closeDaily();
  mode = 'loading';
  sound.wake(soundWanted());
  $('rail').classList.add('hide'); $('pickHint').classList.add('hide');
  $('loading').classList.remove('hide'); $('rideNow').classList.add('hide');
  $('loadName').textContent = p.name; $('loadSub').textContent = p.place || '';
  $('loadTip').textContent = tip(Math.floor(Math.random() * TIPS.length), isTouch);
  const stage = (t, f) => { $('loadStage').textContent = t; if (f != null) $('loadBar').style.width = `${Math.round(f * 100)}%`; };
  stage('Laying out the mountain', 0.05);
  history.replaceState(null, '', `?at=${p.lat.toFixed(5)},${p.lon.toFixed(5)}&n=${encodeURIComponent(p.name)}${p.id ? `&s=${p.id}` : ''}${p.trail ? `&t=${encodeURIComponent(p.trail)}` : ''}${crewCode(p) ? `&crew=${crewCode(p)}` : ''}${p.daily ? `&d=${p.daily}` : ''}${p.cup ? `&w=${p.cup}` : ''}${p.drawn ? `&dl=${p.drawn}` : ''}`);

  await breathe(); if (turn !== starts) return;
  if (world) { world.dispose(); world = null; } birds.hide();
  const frame = makeFrame(p.lat, p.lon);
  hazeNow = HAZE_EDGE; setHazeEdge(HAZE_EDGE); setHazeBase(null); mistFloor = null; mistWant = null; mistT = 0;   // a new place starts with the near haze until its far view is in
  const baked = bakedIdx ? bakedList(await bakedIdx, IMAGERY[settings.imagery].baked) : null;
  if (baked && !funAt(p.lat, p.lon)) { const c = creditsAt(baked, p.lat, p.lon, 64000); if (c.length) $('creditOpen').textContent = `Imagery: ${c.map((a) => a.replace(/^Imagery:\s*/, '')).join('; ')}`; }
  world = new World(S.scene, frame, loader, { quality: Q, imagery: settings.imagery, season: skySet().season, maxAniso: S.renderer.capabilities.getMaxAnisotropy(), baked });
  world.waited = true; world.dressBudget = 12;   // nothing to keep smooth behind the loading screen
  autoGuard.reset();
  worldG = G; dressWorld(); locals.reset(); eye.reset(); tracks.reset(); recorder.reset(); company.reset();
  const token = {}; ride = { token, place: p, frame, routes: [], listed: [], run: null, lift: null, cam: 0, startAlt: 0, placeKey: `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`, drawn: [], offers: [] };
  { const t = decodeTrail(p.drawn); if (t) sketches.add(t); ride.drawn = hereOf(sketches.all, p.lat, p.lon); }   // (one that came with a link is yours to keep)
  world.update(0, 0);   // the start's ground is asked for now
  world.onWater = () => { if (world.reeds) world.reeds.reset(); grass.reset(); understory.reset(); scrub.reset(); desert.reset(); strew.reset(); };          // tufts planted before the lakes were known come out of them
  { const s = spotOf(p); world.loadWater(p.lat, p.lon, undefined, s && s.id); }
  peakLabels.set([]);
  world.loadPeaks(p.lat, p.lon).then((pk) => { if (ride && ride.token === token) peakLabels.set(pk); });
  // shapes and textures the first picture needs, made while the map data is on its way: one a frame, so nothing that comes in waits long
  document.fonts?.load('600 20px "Barlow Condensed"').catch(() => {});   // some shop signs are lettered in it: drawn before it is in, they would keep a stand-in
  // you and your ghost (nothing is drawn yet)
  const me = [() => { if (!rider) { rider = buildRider({ ...lookOf(settings), grime, detail: riderDetail() }); S.scene.add(rider); } rider.visible = true; }, () => castShade.warm(rider), () => { if (!ghostModel) dressGhost(''); }];
  const warm = [...warmRider, ...(riderDetail() > 1 ? [() => disposeRider(buildRider({ detail: 2, bike: cleanBike(settings.bike), tyres: setupOf().tyres }))] : []), ...me];

  // map data in parallel with the terrain; never block on it for long.
  // Featured spots ship pre-baked data with the site. Anywhere else races Overpass (full detail) against
  // OpenFreeMap vector tiles (always up, paths + lifts only); a late Overpass answer upgrades the tiles.
  let osm = null, osmErr = null, osmSrc = '';
  let terrainInDone; const terrainIn = new Promise((r) => { terrainInDone = r; });
  const spot = spotOf(p), fun = funAt(p.lat, p.lon);   // a made-up map brings its own trails (src/funmaps.js)
  const fromSpot = fun ? Promise.resolve(funArea(fun)) : spot ? spotData(spot.id).catch(() => null) : Promise.resolve(null);
  const askOverpass = () => (PORTAL && !PORTAL.overpass ? Promise.reject(new Error('no public Overpass on a portal')) : overpass(areaQuery(p.lat, p.lon, RADIUS), { ms: 25000 }));
  const osmP = fromSpot.then((j) => {
    if (j && (j.plan || (j.elements && j.elements.length))) {
      osm = j; osmSrc = 'baked';
      // a spot baked from vector tiles (Overpass was down at bake time) still upgrades to full Overpass data
      if (j.source === 'openfreemap') { osmSrc = 'tiles'; askOverpass().then((x) => upgradeOsm(x, 'overpass'), () => {}); }
      return;
    }
    const overP = askOverpass(), tilesP = loadAreaFromTiles(p.lat, p.lon, TILE_RADIUS);
    overP.then((x) => { if (!osm || osmSrc === 'tiles') upgradeOsm(x, 'overpass'); }, () => {});
    // tiles count once Overpass has had a fair head start (or failed), or as soon as the ground is in:
    // nobody should wait on a busy Overpass, its richer data swaps in between runs
    const late = new Promise((r) => setTimeout(r, 6000));
    const groundIn = terrainIn.then(() => new Promise((r) => setTimeout(r, 1200)));
    const tilesWhenFair = Promise.all([tilesP, Promise.race([late, groundIn, overP.catch(() => {})])]).then(([x]) => x);
    return Promise.any([overP.then((x) => ['overpass', x]), tilesWhenFair.then((x) => ['tiles', x])])
      .then(([src, x]) => { if (!osm) { osm = x; osmSrc = src; } });
  }).catch((e) => { osmErr = e; });
  let upgradeOsm = (x, src) => { if (!osm || (osmSrc === 'tiles' && src === 'overpass')) { osm = x; osmSrc = src; } };
  // the trails into the world. Not before the start's ground is in (measured Dec 18 on a throttled phone:
  // trails in early make every height lookup, mesh and tree on the way dearer, and the load 1-2 s slower).
  // What needs no ground (parsing, berms and jumps, lookups) is worked out while the ground downloads.
  // one step a frame, so the ground's tiles keep coming in between steps
  const ways = () => [...withCity(osm && osm.elements || [], spot && spot.id), ...ride.drawn.map(wayOf)];
  // worked out beforehand for this very place, and nobody has drawn a trail of their own here (src/headstart.js)
  const planOf = ({ plan }) => { if (!plan || ride.drawn.length || plan.at[0] !== frame.lat0 || plan.at[1] !== frame.lon0) return false; const area = {}; ride.parsed = { osm, area, steps: openSteps(plan, area) }; return true; };
  const prepare = () => {
    if (!osm || ride.areaOf === osm) return;
    if (ride.parsed?.osm !== osm) { if (planOf(osm)) return; const area = parseArea(ways(), frame); ride.parsed = { osm, area, steps: areaSteps(area) }; return; }
    if (ride.parsed.steps.length) ride.parsed.steps.shift()();
  };
  const applyArea = () => {
    if (!osm || ride?.token !== token || ride.areaOf === osm) return;
    ride.areaOf = osm;
    if (!ride.trailsMarked) { ride.trailsMarked = 1; mark('trails'); }
    let area; if (ride.parsed?.osm !== osm) planOf(osm);
    if (ride.parsed?.osm === osm) { for (const step of ride.parsed.steps.splice(0)) step(); area = ride.parsed.area; }   // the rest of the steps
    else area = parseArea(ways(), frame);
    layArea(area);
  };
  const layArea = (area) => { mildNames(area); world.setArea(area); ride.routes = mergeRoutes(area.trails, 4, area.lifts); ride.lifts = area.lifts; };
  const t0 = performance.now();
  await new Promise((resolve) => {
    const tick = () => {
      if (ride?.token !== token) return resolve();
      world.update(0, 0);
      // heights are enough here: the ground's meshes finish while the trails load, and only the
      // ground around the start has to be built before you ride (the rest streams in)
      const tf = world.heightsProgress();
      if (tf >= 1) { if (!terrainIn.marked) { terrainIn.marked = 1; mark('heights'); } terrainInDone(); }
      const osmDone = osm || osmErr;
      if (osm && !ride.osmMarked) { ride.osmMarked = 1; mark('osm'); }
      if (osm && tf < 1) prepare();
      // (and while the trails are still being worked out: the shapes that are left. Not the graphics programs: tried, and the building of them took the worker's time, the trails came half a second later)
      if (warm.length) { if (tf < 1 || !osmDone) warm.shift()(); }
      stage(tf < 1 ? `Terrain ${Math.round(tf * 100)}%` : osmDone ? 'Ready' : 'Finding trails and lifts in OpenStreetMap', 0.1 + tf * 0.5 + (osmDone ? 0.3 : 0));
      const waited = performance.now() - t0;
      if (tf >= 1 && (osmDone || waited > 9000)) return resolve();
      if (waited > 25000 && osmDone && world.terrain.has(0, 0)) return resolve();   // (a tile beside the start that never comes: ride, it is asked for again)
      if (tf >= 1 && waited > 4000) $('rideNow').classList.remove('hide');
      if (waited > 30000 && world.terrain.tiles.size === 0) stage('The terrain server is not answering. Check your connection and try again.', 0);   // (should it answer after all, the ride goes on)
      requestAnimationFrame(tick);
    };
    $('rideNow').onclick = () => resolve();
    tick();
  });
  if (ride?.token !== token) return;
  mark('gate'); snowWant = snowAt(p); setSnow(snowWant);  meter.reset(); eye.reset();
  // build the world from map data (now, or when it arrives)
  const applyOsm = () => {
    if (!osm || ride?.token !== token) return;
    applyArea(); listArea();
  };
  const listArea = () => {
    ride.listed = listRoutes(ride.routes, (x, z) => world.ground(x, z), (x, z) => world.terrain.has(x, z), osm && osm.drops);
    setTimeout(() => together.tellBests(), 0);   // your times of this mountain, for your crew
    crowd.meet(ride.listed); dressCourses(); world.setSigns(ride.listed, (r) => (r.statsOk && r.len ? `${fmtLen(r.len)}  ·  ${fmtAlt(r.drop)} DOWN` : r.len ? fmtLen(r.len) : ''), ride.place.name);
    renderTrails();
  };
  // the same map with the trails somebody drew as they are now (ride.drawn): a step a frame, then on with done
  ride.relay = (done) => {
    const area = parseArea(ways(), frame), steps = areaSteps(area), from = osm;
    const go = () => { if (ride?.token !== token) return; if (steps.length) { steps.shift()(); requestAnimationFrame(go); return; } if (osm !== from) { ride.relay(done); return; } layArea(area); listArea(); done(); };
    requestAnimationFrame(go);
  };
  upgradeOsm = (x, src) => {
    if (ride?.token !== token) return;
    if (!osm) { osm = x; osmSrc = src; applyOsm(); return; }
    if (osmSrc !== 'tiles' || src !== 'overpass') return;
    // swap in the richer data only between runs, so a timed run's trail doesn't change under you
    const swap = () => {
      if (ride?.token !== token) return;
      if ((ride.run && ride.run.state === 'running') || ride.count > 0 || ride.lift) { setTimeout(swap, 3000); return; }
      osm = x; osmSrc = src; applyOsm(); toast('Full trail map loaded.', 2500);
    };
    swap();
  };
  const retry = (n) => {
    if (ride?.token !== token || osm) return;
    if (n > 6) { toast('The trail map servers are still busy. Free-ride the mountain, or come back in a bit.', 6000); return; }
    setTimeout(() => {
      if (ride?.token !== token || osm) return;
      const again = n % 2 || (PORTAL && !PORTAL.overpass) ? loadAreaFromTiles(p.lat, p.lon, TILE_RADIUS) : overpass(areaQuery(p.lat, p.lon, RADIUS), { ms: 30000 });
      again.then((j) => { if (!osm) { osm = j; osmSrc = n % 2 ? 'tiles' : 'overpass'; applyOsm(); toast('Trails loaded.', 2500); } }).catch(() => retry(n + 1));
    }, 6000 + n * 8000);
  };
  if (osm) applyOsm();
  else osmP.then(() => { if (osm) applyOsm(); else { toast('Trail map servers are busy. Retrying in the background, ride on.', 5000); retry(0); } });
  // the rider
  if (!bike) bike = newBike(0, 0, 0, 0, cleanBike(settings.bike), setupOf());
  for (const step of me) step();
  const start = pickStart(p, at);
  // the low sun on the side it shines on
  sunFall = (start.route && fallAlong(start.route)) || fallOf((x, z) => (world.terrain.has(x, z) ? world.terrain.ground(x, z) : null), start.x, start.z); if (p.daily || p.cup || p.season || skySet().light !== 'live') setLight(p);
  // build the ground around the start first; everything else streams in while you ride
  stage('Building the trail', 0.92);
  await new Promise((resolve) => {
    const t1 = performance.now();
    const tick = () => {
      if (ride?.token !== token) return resolve();
      world.update(start.x, start.z);
      if (world.nearReady(start.x, start.z) || performance.now() - t1 > 8000) return resolve();
      requestAnimationFrame(tick);
    };
    tick();
  });
  if (ride?.token !== token) return;
  mark('near');
  // every graphics program of the first picture, built while the loading screen is up (src/ready.js)
  dropSwap(); takePicture(); setSoft(!pic.post && P.glow, windowLight.value, S.lamp);
  await ready.all([...S.passes(pic.post ? post.rt : null, world.farRoot), ...(pic.post ? post.passes() : []), castShade.pass(rider)], (k) => stage('Lighting the trail', 0.94 + 0.06 * k)).catch(() => {});
  if (ride?.token !== token) return;
  mark('programs');
  placeBike(world, bike, start.x, start.z, start.yaw); bike.cut = lawAt(p.lat, p.lon); bike.cell = 1;
  ride.startAlt = bike.p.y;
  setHazeBase(ride.startAlt - HAZE.VALLEY);   // haze sits in the valley under the park, thinner up high
  $('placeName').textContent = p.name;
  mode = 'ride';
  $('loading').classList.add('hide'); $('map').classList.add('hide'); $('c').classList.remove('hide');
  $('hud').classList.remove('hide'); $('touch').classList.toggle('hide', !isTouch);
  camInit = true;
  world.waited = false; world.dressBudget = 3;
  mark('riding'); world.growSky();
  sw.check(4000);   // once the ride has settled: are the game's files still current?
  if (start.route) prepareRun(start.route, !!p.challenge || !!ride.seasonGo);
  if (!settings.tutDone) startTutorial();
  together.start(p); showReal(!at);
  ride.prevY = null;
  award(progress.place(cellOf(p.lat, p.lon)));
}
const crewCode = (p) => (together.crew && together.crew.crew) || (/^[A-Z0-9]{6}$/.test(p.crew || '') ? p.crew : '');

// Where to start: a named trail from the link, else the best bike trail near the pin, else the pin.
function pickStart(p, at = null) {
  if (at) return at;
  let route = null; const mapped = ride.listed.filter((r) => !isDrawn(r.id));   // (what all agree on: the daily and the first trail are never one that only you have)
  if (p.daily) {
    ride.dailyRoute = dailyRoute(p.daily, mapped); route = ride.dailyRoute;
    const c = dailyCondition(p.daily);
    if (!route) toast(`${p.daily === dayKey() ? "Today's" : 'That day\'s'} trail isn't on the map here. Ride anything!`);
    else toast(`Daily #${dailyNumber(p.daily)}${p.daily === dayKey() ? '' : ` · ${fmtDay(p.daily)} · practice`} · ${c.icon} ${c.name}`, 3500);
  }
  if (p.cup) {
    ride.cup = cupStages(p.cup, mapped); const e = progress.cups[p.cup], i = ride.cup ? nextStage(e && e.t) ?? 0 : -1, c = cupCondition(p.cup); route = ride.cup ? ride.cup[i] : null;
    if (route) toast(`Weekly cup #${cupNumber(p.cup)} · stage ${i + 1} of ${CUP.STAGES} · ${c.icon} ${c.name}`, 3500);
  }
  if (p.season) {
    const u = nextUp(seasonOf()); route = ride.season = u && u.spot === p.id ? roundTrack(u.trail, mapped) : null; ride.seasonGo = !!route && !!p.seasonGo; delete p.seasonGo;
    if (route) toast(`${seasonSay(seasonOf(), placeName).head} · ${ride.seasonGo ? (u.run === 'q' ? 'qualifying' : 'the final') : 'practice'} · ${u.cond.icon} ${u.cond.name}`, 3500);
  }
  if (!route && p.trail) route = ride.listed.find((r) => r.id === p.trail) || mapped.find((r) => r.name === p.trail) || null;
  if (!route) {
    route = startRoute(mapped, (x, z) => world.onStart(x, z));
  }
  if (route) {
    const a = route.pts[0], b = route.pts[Math.min(route.pts.length - 1, 3)];
    return { x: a.x, z: a.z, yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)), route };
  }
  // no trails: face downhill
  const n = world.normal(0, 0);
  return { x: 0, z: 0, yaw: Math.atan2(-n.x, -n.z) };
}

function exitRide() {
  closeReplay();
  if (ride) ride.token = null; document.body.classList.remove('lifting');
  together.stop(); stages.quit(); if (turns) { turns.T = null; turns.h.kit(null); }
  peakLabels.set([]);
  ride = null;
  if (world) { world.dispose(); world = null; } birds.hide();
  grass.reset(); understory.reset(); scrub.reset(); desert.reset(); groundShade.reset(); wildlife.reset(); if (sides) sides.reset(); crowd.reset(); walkers.reset(); locals.reset(); balls.reset(); fires.reset(); bags.reset(); pumpReset(); noteReset(); field.clear(); lineAhead.reset(); strew.reset(); climbers.reset(); hedges.reset(); tracks.reset();
  if (rider) rider.visible = false;
  if (ghostModel) ghostModel.visible = false;
  $('runBox').classList.add('hide'); $('prompt').classList.add('hide'); $('again').classList.add('hide'); again.reset(); $('tut').classList.add('hide');
  history.replaceState(null, '', location.pathname);
  setLight(null);   // a daily's light was only for the daily
  showPicker();
}
$('bExit').onclick = exitRide;
$('loadBack').onclick = exitRide;

// ---------- trails panel ----------
let openPanel = null, trailTab = 'mtb', trailSort = 'near', trailQ = '';
function togglePanel(id) {
  if (openPanel && openPanel !== id) $(openPanel).classList.add('hide');
  const shut = openPanel === 'turnsp'; openPanel = openPanel === id ? null : id;
  $(id).classList.toggle('hide', openPanel !== id); if (shut && openPanel !== 'turnsp') turnsClosed();
  document.body.classList.toggle('dopen', openPanel === 'dailyp');
  if (openPanel === 'trails') { renderTrails(); tutEvent({ type: 'trails' }); }
  if (openPanel === 'settings') gfxPanel.draw();
}
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => togglePanel(b.closest('.panel').id)));
// Anything open over the ride (a panel, the trail map, a rider's page) stops the bike, the run and its clock, and closing it
// carries on at the same speed (Bradley, Dec 24 2026). The world and your friends go on meanwhile.
const paused = () => !!openPanel || tmap.isOpen || !$('riderPage').classList.contains('hide');
function closeOver() { if (openPanel) togglePanel(openPanel); if (tmap.isOpen) tmap.close(); closeRiderPage(); }
$('bTrails').onclick = () => togglePanel('trails');
$('bSettings').onclick = () => { renderSettings(); togglePanel('settings'); };
$('trailQ').addEventListener('input', (e) => { trailQ = e.target.value.trim().toLowerCase(); renderTrails(); });
document.querySelectorAll('#trailSort button').forEach((b) => b.addEventListener('click', () => {
  trailSort = b.dataset.v; document.querySelectorAll('#trailSort button').forEach((x) => x.classList.toggle('on', x === b)); renderTrails();
}));
document.querySelectorAll('#trailTabs button').forEach((b) => b.addEventListener('click', () => {
  trailTab = b.dataset.k; document.querySelectorAll('#trailTabs button').forEach((x) => x.classList.toggle('on', x === b)); renderTrails();
}));
const difIcon = (d, est) => `<span class="dif ${d >= 0 ? 'd' + d : 'dn'}${est ? ' est' : ''}"${est ? ' title="Not rated on the map: estimated from the slope"' : ''}></span>`;
const fmtLen = (m) => settings.units === 'imperial' ? `${(m / 1609.34).toFixed(m > 1609 ? 1 : 2)} mi` : m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;
// how far off something near is: tens of feet or metres, not hundredths of a mile
const fmtNear = (m) => (m < 300 ? (settings.units === 'imperial' ? `${Math.round(m * 3.281 / 10) * 10} ft` : `${Math.round(m / 10) * 10} m`) : fmtLen(m));
const fmtAway = (m) => (m < 30 ? 'You are here' : `${fmtNear(m)} away`);
const fmtAlt = (m) => settings.units === 'imperial' ? `${Math.round(m * 3.281).toLocaleString()} ft` : `${Math.round(m).toLocaleString()} m`;
// Trail log: a trail counts as ridden once it has a finished time at this place.
// Records and leaderboards key on the map cell of the trail's start, so every rider at a mountain shares one
// board per trail whichever pin they came in from. Older records (keyed by the start pin) still count.
const placeOf = (r) => { if (!r._place) { const g = ride.frame.toGeo(r.pts[0].x, r.pts[0].z); r._place = cellOf(g.lat, g.lon); } return r._place; };
const bestOf = (r) => records.get(placeOf(r), routeKey(r)) || records.get(ride.placeKey, routeKey(r));
const ridden = (r) => !!bestOf(r);
// medal target times, once the trail's terrain has been measured
const medalsOf = (r) => (r && r.statsOk && world ? medalTimes(r, (x, z) => world.ground(x, z)) : null);
const MEDAL_NAME = ['', 'Bronze', 'Silver', 'Gold'];
const medalDot = (m, title = '') => (m ? `<span class="md m${m}"${title ? ` title="${title}"` : ''}></span>` : '');
function renderRunMedals(run) {
  const el = $('runMedals'), md = medalsOf(run.route);
  if (run.season) { const b = run.season.beat; el.innerHTML = `<span class="sea">${run.season.run === 'q' ? `To make the final <b>${fmtTime(b.time)}</b>` : b ? `${esc(b.name)} leads <b>${fmtTime(b.time)}</b>` : 'The final: you go first'}</span>`; run.medalEls = []; run.md = md; return; }   // (one time counts now)
  if (!md) { el.innerHTML = ''; return; }
  const have = progress.medalOf(trailId(run.route));
  el.innerHTML = [3, 2, 1].map((k) => `<span class="mt m${k}${have >= k ? ' got' : ''}" data-k="${k}">${medalDot(k)}${fmtTime(md[MEDALS[k]])}</span>`).join('');
  run.medalEls = [...el.querySelectorAll('.mt')];
  run.md = md;
}
// the three goals of a bike trail (src/goals.js), once its ground is measured: what stands on it then is where it stays
const goalsFor = (r) => { if (!r || !r.statsOk || !world || r.kind !== 'mtb') return null; if (!r._goals || r._goals.of !== world.featureList) { world.knownDrops(); r._goals = goalsOf(r, world.featureList, (x, z) => world.ground(x, z)); r._goals.of = world.featureList; } return r._goals; };
const spoken = (kmh) => (settings.units === 'imperial' ? `${Math.round(kmh / 1.609344)} mph` : `${Math.round(kmh)} km/h`);
function chaseGoals(run) { const g = !run.judge && !run.turn && !run.chase && goalsFor(run.route); if (g) run.chase = new Tally(g, progress.goalsOf(trailId(run.route))); showGoals(run); }
// the line under the clock: what is done, and how far you are with what isn't. Written only when it changes
function showGoals(run) {
  const c = run.chase, el = $('runGoals'); if (!c) { el.innerHTML = ''; run.goalSaid = ''; return; } const done = c.done(), key = `${done}/${c.falls > 0}/${c.g.need ? c.flown.size : Math.round(c.fast / 2)}/${c.points}`; if (key === run.goalSaid) return; run.goalSaid = key;
  el.innerHTML = goalWords(c.g, c, spoken).map((w) => { const on = w.bit === GOALS.CLEAN ? !w.lost && !!(c.had & w.bit) : !!((done | c.had) & w.bit); return `<span class="gl${on ? ' on' : ''}${w.lost ? ' lost' : ''}" title="${w.text}"><i></i><span>${w.name}</span>${w.bit === GOALS.CLEAN || on ? '' : `<b>${w.at}</b>`}</span>`; }).join('');
}
// one of them is reached on the way: said once, when it is new to this trail
function goalNews(run) { const c = run.chase; if (!c) return; const b = c.done() & ~(run.goalTold | c.had); if (b) { run.goalTold |= b; const w = goalWords(c.g, null, spoken).find((x) => x.bit & b); toast(`Goal: ${w.text}. Now bring it home.`, 2600); sound.ping(); } showGoals(run); }
function trailLog(kind = 'mtb') {
  const seen = new Set(), all = [];
  for (const r of ride.listed) { if (r.kind !== kind) continue; const k = routeKey(r); if (!seen.has(k)) { seen.add(k); all.push(r); } }
  return { total: all.length, done: all.filter(ridden).length };
}
function renderProgress() {
  const el = $('trailProg');
  if (!ride || trailTab === 'lift' || trailTab === 'path' || trailTab === 'real') { el.classList.add('hide'); return; }
  const { total, done } = trailLog(trailTab);
  el.classList.toggle('hide', !total);
  if (!total) return;
  const noun = trailTab === 'run' ? 'ski runs' : 'bike trails';
  el.innerHTML = `<div class="tpbar"><i style="width:${(100 * done / total).toFixed(1)}%"></i></div><span>${done === total ? `All ${total} ${noun} ridden here` : `${done} of ${total} ${noun} ridden here`}</span>`;
}
const heldBy = (r, best = null) => { const h = together.holder(crewKey(r), best && best.time); return h ? `<span class="pk held${h.you ? ' me' : ''}" title="Fastest among your friends">${h.you ? 'YOU' : esc(h.name).toUpperCase()} ${fmtTime(h.secs)}</span>` : ''; };   // which of your friends is fastest on it
// the tab with your real ride: there when you came with one
function showReal(open = false) {
  const b = $('realTab'), on = !!(ride && ride.place.real); b.classList.toggle('hide', !on); if (!on) { if (trailTab === 'real') document.querySelector('#trailTabs button').click(); return; }
  if (open) { b.click(); if (openPanel !== 'trails') togglePanel('trails'); }
}
function renderReal(el) {
  const at = ride; if (!real) { needReal().then(() => { if (ride === at) renderTrails(); }, () => {}); return; }
  if (!ride.listed.length && !ride.routes.length) { el.innerHTML = '<p class="muted" style="padding:10px">Loading trails from OpenStreetMap…</p>'; return; }
  const f = real.found(ride); el.innerHTML = f ? `<p class="muted realsay">${esc(real.say(f))}</p>${real.rows(f)}` : '<p class="muted" style="padding:10px">That ride is no longer on this device.</p>';
}
// your real ride on one of them for a friend, or in the replay
async function useReal(b) {
  const now = ride, high = (x, z) => world.ground(x, z), x = real.found(ride).on[Number(b.dataset.send ?? b.dataset.see)], v = b.dataset.send != null ? real.sent(x, high) : real.rival(x.route, x.best, high), lr = ride.lastRun; await world.groundLine(v.ghost).catch(() => {}); if (ride !== now || replay) return;
  if (b.dataset.send != null) { sendChallenge(v); return; } if (openPanel === 'trails') togglePanel('trails');
  try { showRun(x.route, { ghost: v.ghost, secs: v.time, flat: true, who: { name: v.name, ...readLook(lookCode(kitIds())) } }, lr && lr.route === x.route && lr.clip && lr.clip.length > 1 ? lr : null); } catch { toast('That ride can\'t be shown here.'); }
}
function raceReal(b) {
  const f = real.found(ride), high = (x, z) => world.ground(x, z), go = (r, run) => { if (run) { ride.nextRival = real.rival(r, run, high); world.groundLine(ride.nextRival.ghost).catch(() => {}); } teleportToRoute(r); }; if (!f) return; togglePanel('trails');
  if (b.dataset.real != null) { const x = f.on[Number(b.dataset.real)]; go(x.route, x.best); return; }
  const i = Number(b.dataset.off), x = real.build(f, i, maker.o.at(), ride.frame); if (x.why) { toast(wordsIn(x.why, settings.units === 'imperial'), 5000); return; }
  sketches.add(x.t); account.sync(false); layDrawn(x.t.code, (r) => go(r, real.timed(f, i, r)));
}
function renderTrails() {
  if (!ride || openPanel !== 'trails') return;
  const el = $('trailList');
  renderProgress(); $('trails').classList.toggle('real', trailTab === 'real'); if (trailTab === 'real') { renderReal(el); return; }
  if (trailTab === 'lift') {
    const lifts = (ride.lifts || []).filter((l) => l.rideable);
    el.innerHTML = lifts.length ? lifts.map((l, i) => `<button class="trow" data-lift="${i}"><span class="dif lift"></span><span class="nm">${esc(l.name)}</span><span class="mt">${fmtLen(l.len)}</span></button>`).join('') : '<p class="muted" style="padding:10px">No bike-friendly lifts mapped here.</p>';
    return;
  }
  const away = (r) => (bike ? Math.hypot(r.pts[0].x - bike.p.x, r.pts[0].z - bike.p.z) : 0);
  const list = ride.listed.filter((r) => r.kind === trailTab && (!trailQ || (r.name || '').toLowerCase().includes(trailQ)));
  if (trailSort === 'near') list.sort((a, b) => away(a) - away(b));
  else if (trailSort === 'drop') list.sort((a, b) => (b.drop || 0) - (a.drop || 0));
  else if (trailSort === 'new') { const seen = new Map(list.map((r) => [r, ridden(r)])); list.sort((a, b) => seen.get(a) - seen.get(b) || away(a) - away(b)); }
  else list.sort((a, b) => (a.diff < 0 ? 9 : a.diff) - (b.diff < 0 ? 9 : b.diff) || (b.drop || 0) - (a.drop || 0));
  if (!ride.listed.length && !ride.routes.length) { el.innerHTML = '<p class="muted" style="padding:10px">Loading trails from OpenStreetMap…</p>'; return; }
  const offers = trailTab === 'mtb' && !trailQ ? ride.offers.filter((o) => !ride.drawn.some((t) => t.id === o.t.id)) : [];
  el.innerHTML = offers.map((o) => `<button class="trow" data-offer="${o.t.id}">${difIcon(o.t.grade)}<span class="nm">${esc(o.t.name)}<span class="pk drw">FROM ${esc(o.by).toUpperCase()}</span></span><span class="mt">Build it</span></button>`).join('') + (list.length ? list.slice(0, 200).map((r, i) => {
    const best = bestOf(r), mdl = best ? progress.medalOf(trailId(r)) : 0, gls = best && r.kind === 'mtb' ? marksHtml(progress.goalsOf(trailId(r))) : '';
    return `<button class="trow${best ? ' done' : ''}" data-r="${ride.listed.indexOf(r)}">${difIcon(r.diff, r.diffEst)}<span class="nm">${mdl ? medalDot(mdl, MEDAL_NAME[mdl] + ' medal') : best ? '<span class="ck" title="Ridden">✓</span>' : ''}${esc(r.name)}${isDrawn(r.id) ? '<span class="pk drw">DRAWN</span>' : r.gravity ? '<span class="pk">PARK</span>' : ''}${heldBy(r, best)}${ride.dailyRoute && routeKey(r) === routeKey(ride.dailyRoute) ? '<span class="pk dly">DAILY</span>' : ''}<br><small class="muted">${fmtAway(away(r))}</small></span><span class="mt">${fmtLen(r.len)} · ↓${fmtAlt(r.drop || 0)}${best ? `<br>${gls}best ${fmtTime(best.time)}` : ''}</span></button>`;
  }).join('') : trailQ ? `<p class="muted" style="padding:10px">No trail here matches “${esc(trailQ)}”.</p>` : `<p class="muted" style="padding:10px">No ${trailTab === 'mtb' ? 'named bike trails' : trailTab === 'run' ? 'ski runs' : 'long paths'} mapped within ${inUnits(5000, 'km', settings.units === 'imperial')}. ${trailTab === 'mtb' ? 'Try ski runs or free-ride the mountain.' : ''}</p>`);
}
$('trailList').addEventListener('click', (e) => {
  const other = e.target.closest('[data-send],[data-see]'); if (other && ride) { useReal(other); return; }
  const b = e.target.closest('.trow'); if (!b || !ride) return; if (b.dataset.real != null || b.dataset.off != null) { raceReal(b); return; }
  if (b.dataset.lift != null) { const l = ride.lifts.filter((x) => x.rideable)[Number(b.dataset.lift)]; togglePanel('trails'); goToLift(l); return; }
  const from = b.dataset.offer && ride.offers.find((o) => o.t.id === b.dataset.offer); if (from) { togglePanel('trails'); layDrawn(from.t.code, (r) => rideTrail(r)); return; }
  const r = ride.listed[Number(b.dataset.r)];
  togglePanel('trails');
  if (r) rideTrail(r);
});

// ---------- settings panel ----------
let nameSyncT = 0;
$('riderName').addEventListener('input', (e) => {
  const v = e.target.value.trim(), ok = NAME_RE.test(v);
  e.target.classList.toggle('bad', !ok);
  if (ok) { settings.rider = v; saveSettings(); together.rename(); clearTimeout(nameSyncT); nameSyncT = setTimeout(() => account.sync(false), 1500); }
});
document.querySelectorAll('.lbset').forEach((e) => e.classList.toggle('hide', !LEADERBOARDS_LIVE));
function renderSettings() {
  gfxPanel.draw();
  $('riderName').value = settings.rider; $('riderName').classList.remove('bad');
  document.querySelectorAll('[data-set]').forEach((seg) => {
    const k = seg.dataset.set;
    seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === String(k === 'light' || k === 'season' ? skySet()[k] : settings[k])));
  });
}
document.querySelectorAll('[data-set]').forEach((seg) => seg.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const k = seg.dataset.set; settings[k] = b.dataset.v; saveSettings(); renderSettings(); applyTuning();
  if (k === 'light' || k === 'season') { const c = settings.crewSky !== '0' && crewHas(), now = c ? { light: c.l, season: c.s, [k]: settings[k] } : settings; if (together.crew && settings.crewSky !== '0') together.crew.pickSky(now.light, now.season); renderSettings(); }
  if (k === 'light') newLight();
  if (k === 'season') newSeason();
  if (k === 'tilt') setTilt(true);
  if (k === 'crewSky') { newLight(); newSeason(); renderSettings(); }
  if (k === 'quality') {
    if (settings.quality !== 'auto') delete settings.autoCap; if (settings.quality === 'custom' && !settings.gfx) settings.gfx = { ...G }; saveSettings(); changeGraphics();
    if (gfxPanel.waits()) toast('Part of it needs a reload: Apply now, under Graphics.');
  }
  if (k === 'imagery') toast('Imagery change applies to the next place you ride.');
  if (k === 'sound' || k === 'music') sound.wake(soundWanted());
  if (k === 'online') together.setOnline();
}));
function newLight() { live.wx = null; live.wxFor = ''; setLight(ride && ride.place, true); }
function newSeason(say = true) {
  if (!ride || !world) return; const s = skySet().season; snowWant = snowAt(ride.place); if (s === 'live') askWeather(ride.place);
  const f = seasonFall(s, ride.place.lat, ride.place.lon); if (say && (f && f.id) !== (world.fall && world.fall.id)) toast('Leaves change colour at the next place you ride.');
}
// a friend changed the sky for the crew; null: you have left it
function crewSky(d) {
  if (settings.crewSky === '0') return; setLight(ride && ride.place); newSeason(false); if (openPanel === 'settings') renderSettings();
  if (d && mode === 'ride') toast(skyWords(d.name, d, d.d), 3000);
}
$('replayTut').onclick = () => { togglePanel('settings'); startTutorial(); };

// ---------- runs ----------
// a trail picked from a list or the map: a run down it, or the first stage of an enduro
function rideTrail(r) { if (settings.race === '4') { needTurns().then((t) => { if (ride && world) t.open(r, routeKey(r)); }).catch(() => toast('That could not be loaded. Are you online?', 3000)); return; } if (settings.race === '2' && stages.start(r)) return; teleportToRoute(r); }
// another trail may lie on the mountain's other side: the low sun goes with you
function sunTo(r) {
  const L = S.LIGHTS[S.light], f = L && ride.place && skySet().light !== 'live' && fallAlong(r); if (!f) return; const lat = ride.place.lat, was = sunOver(L.dir, lat, sideFall()); sunFall = f; const now = sunOver(L.dir, lat, sideFall()); if (now[0] !== was[0]) setLight(ride.place);
}
// several riders on this one device (src/turns.js), loaded when somebody first asks for it
let turns = null, turnsMod = null, wearing = null;
const needTurns = () => (turnsMod ||= import('./turnsui.js').then((M) => (turns = new M.TurnsUi({
  $, fmt: fmtTime, me: () => settings.rider || '', chime: (good) => sound.chime(good), ride: (r) => { $('result').classList.add('hide'); teleportToRoute(r); },
  show: (on) => { if (on === (openPanel === 'turnsp')) return; if (on && tmap.isOpen) toggleMap(); togglePanel('turnsp'); },
  kit: (jersey) => { if (jersey === wearing) return; wearing = jersey; dress(); },
  names: () => ({ names: String(settings.turnNames || '').split('\n').filter(Boolean), rounds: +settings.turnRounds || 1 }), keep: (names, n) => { settings.turnNames = names.join('\n'); settings.turnRounds = String(n); saveSettings(); },
}))).catch((e) => { turnsMod = null; throw e; }));
// the card was closed: a game that is over is over, any other waits
function turnsClosed() { const T = turns && turns.T; if (!T || T.over) { if (turns) { turns.T = null; turns.h.kit(null); } return; } if (turns.step === 'next') toast(`It is still ${T.name}'s turn. Pick the trail again to go on.`, 4200); }
function teleportToRoute(r) {
  closeReplay(); sunTo(r);
  const a = r.pts[0], b = r.pts[Math.min(r.pts.length - 1, 3)];
  placeBike(world, bike, a.x, a.z, Math.atan2(-(b.x - a.x), -(b.z - a.z)));
  recorder.cut(true);
  camInit = true;
  waitForGround(() => { placeBike(world, bike, a.x, a.z, Math.atan2(-(b.x - a.x), -(b.z - a.z))); prepareRun(r, true); });
}
// a timed run ends when you are taken somewhere else: riding on from there would finish it in no time. Restart still knows which it was
function dropRun() {
  if (!ride || !ride.run) return false;
  ride.again = ride.run.route; ride.run = null; ride.count = 0; ride.gateAt = ride.dropAt = 0; ride.fair = null; field.clear();
  $('runBox').classList.add('hide'); $('count').classList.add('hide'); ghostModel.visible = false;
  return true;
}
// To a point on the map. find: looks for the place to stand once the ground there is in ({ x, z, yaw }, or null: back to where you were)
function hopTo(x, z, yaw = 0, find = null, v = 0) {   // (v: and rolling, m/s)
  if (!ride || !bike) return;
  drill = null; const from = { x: bike.p.x, z: bike.p.z, yaw: bike.yaw }, put = (q) => { placeBike(world, bike, q.x, q.z, q.yaw); recorder.cut(true); camInit = true; ride.prevY = null; };
  closeReplay(); offLift(); const ran = dropRun();
  put({ x, z, yaw });
  waitForGround(() => {
    const at = find ? find() : { x, z, yaw };
    if (at) { put(at); if (v) rollOn(bike, v); if (ran) toast(tell('runOff'), 3000); return; }
    put(from); waitForGround(() => { put(from); toast(tell('noRoom'), 3000); });
  }, 'Loading the ground…');
}
// a tap on the trail map: the nearest place there you can stand on
const MAP_R = FREE_R - 200;
function hopFromMap(x, z) {
  if (Math.hypot(x, z) > MAP_R) { $('tmap').classList.add('past'); return; }
  if (tmap.isOpen) toggleMap();
  hopTo(x, z, bike.yaw, () => landing(world, x, z, { yaw: bike.yaw, limit: MAP_R }));
}
// after a teleport, hold the bike until the ground under it has streamed in
function waitForGround(done, say = 'Loading the trail…') {
  ride.hold = true;
  toast(say, 20000);
  const t0 = performance.now();
  const check = () => {
    if (!ride) return;
    world.update(bike.p.x, bike.p.z);
    if ((world.readyAround(bike.p.x, bike.p.z, 0) && (!ride.drawn.length || world.laidOut(bike.p.x, bike.p.z))) || performance.now() - t0 > 15000) { ride.hold = false; hideToast(); done(); return; }
    setTimeout(check, 100);
  };
  check();
}
function prepareRun(r, countdown) {
  if (countdown && stages.on && (stages.over || !stages.at(r))) stages.quit();   // another trail, or once more down the last: that enduro is done with
  const run = new Run(r); ride.again = null; drill = null;
  run.daily = ride.dailyRoute && routeKey(ride.dailyRoute) === routeKey(r) ? ride.place.daily : null;
  run.cup = cupRun(r); run.season = countdown ? seasonRun(r) : null;
  run.late = !!run.daily && run.daily !== dayKey();   // a past daily rides as practice: no streak, no daily board
  const mine = bestOf(r);
  run.turn = countdown && !ride.groupAt && turns ? turns.at(routeKey(r)) : null; if (run.turn) run.daily = run.cup = run.season = null;
  run.best = run.turn ? 0 : (mine || {}).time || 0;
  run.ownLine = run.ghostData = run.turn ? null : (mine || {}).ghost || null; run.ghostLook = (mine || {}).look || '';
  if (ride.place.challenge && (ride.place.trail === r.id || ride.place.trail === r.name)) { run.rival = ride.place.challenge; }
  if (ride.nextRival && ride.nextRival.route === r) { run.rival = ride.nextRival; ride.nextRival = null; }
  if (run.turn) { const l = run.turn.lead; run.rival = l && l.line ? { ghost: l.line, time: l.time, name: l.name, look: lookCode({ ...kitIds(), jersey: turns.kitOf(l.i) }) } : null; }
  if (run.season) { const b = run.season.beat; run.rival = b ? { ghost: ghostOn(r, b.time, b.id), time: b.time, name: b.name, flat: true } : null; if (b) world.groundLine(run.rival.ghost).catch(() => {}); run.ghostData = null; }
  run.splits = new Splits(r); run.against = againstOf(run, run.turn ? null : mine); showSplit(null); if (countdown && !run.against) setTimeout(() => { if (ride && ride.run === run) run.against ||= goldOf(run); }, 1200);   // (in the quiet of the countdown)
  dressGhost(run.rival ? lookCode(run.rival.look || run.rival.ghost.look) : run.ghostLook);
  judgeRun(run, r); ride.run = run;
  const grp = countdown && ride.groupAt && ride.groupAt.key === routeKey(r) ? ride.groupAt : null; setRace(run, grp, countdown);
  $('result').classList.add('hide');
  $('runBox').classList.remove('hide'); $('runBox').classList.toggle('turning', !!run.turn);
  $('runTime').textContent = '0:00.00';
  const held = together.holder(crewKey(r), run.best || null), info = (rec) => `${run.daily ? `<b class="dly">DAILY #${dailyNumber(run.daily)}${run.late ? ' · PRACTICE' : ''}</b> ` : run.cup ? `<b class="dly">CUP ${run.cup.i + 1} OF ${CUP.STAGES}</b> ` : run.season ? `<b class="dly">${run.season.run === 'q' ? 'QUALIFYING' : 'FINAL'}</b> ` : ''}${difIcon(r.diff, r.diffEst)} ${esc(r.name)} · ${fmtLen(r.len)}${stages.at(r) ? ` · stage ${stages.e.i + 1} of ${stages.e.stages.length}` : run.race && !grp ? ` · race of ${run.race.length + 1}` : run.rival ? run.season ? '' : ` · beat ${run.rival.real ? 'your real self ' : run.rival.name ? esc(run.rival.name) + ' ' : ''}${fmtTime(run.rival.time)}` : run.best ? ` · best ${fmtTime(run.best)}` : ''}${held && !held.you && !run.rival && !run.race ? ` · ${esc(held.name)} ${fmtTime(held.secs)}` : ''}${rec && !run.rival ? ` · record ${fmtTime(rec.secs)}` : ''}`;
  $('runInfo').innerHTML = run.turn ? `<b class="dly">${esc(run.turn.name.toUpperCase())}</b><span>${run.rival ? `beat ${esc(run.rival.name)} ${fmtTime(run.rival.time)}` : 'sets the first time'}</span>` : info(null);
  if (run.judge) { $('runInfo').innerHTML = `${SHOW.NAME} · ${run.judge.jumps.length} jumps, a trick off each · gold is ${SHOW_MEDALS.gold}`; $('runMedals').innerHTML = ''; $('runTime').textContent = '0.0'; } else renderRunMedals(run);
  run.goalTold = 0; chaseGoals(run);
  // the trail record, when the leaderboard answers
  if (!run.judge && !run.turn) board.top(...boardOf(run), 1).then((rows) => { if (ride && ride.run === run && rows[0]) $('runInfo').innerHTML = info(rows[0]); }).catch(() => {});
  if (countdown) {
    ride.count = 3.2; ride.dropAt = 0; ride.fair = null;
    if (grp) { ride.gateAt = Math.max(Date.now() + 600, ride.groupAt.at); ride.count = (ride.gateAt - Date.now()) / 1000; ride.groupAt = null; const g = together.crew && together.crew.group; if (g && g.fair && g.at === grp.at) ride.fair = { g, at: ride.gateAt, said: false }; } else ride.gateAt = 0;
  } else run.open();
  updateTrailChip();
}
// Riders to race (src/field.js): when you asked for a race, or the friend who called the group run did; everybody in it gets the same
// what they need to know of the trail: its reference time and how it falls
const lieOn = (r) => { const lie = lieOf(r.pts, (x, z) => world.ground(x, z), (x, z) => world.terrain.has(x, z), r.fall), m = medalsOf(r); return { ref: m ? m.ref : refTime(r.pts, fallsAs(lie, r.len)), lie }; };
// whom a run's splits are held against: the rider you chase, else your own best, else somebody who rides it in just the time for gold
function againstOf(run, mine) {
  const r = run.route, P = run.splits.places; if (!P.length) return null;
  if (run.rival) return { name: run.rival.name || 'their run', times: [...lineSplits(r, P, run.rival.ghost, 0.2), run.rival.time] };
  if (mine && mine.time && mine.ghost) return { name: 'your best', mine: true, times: [...lineSplits(r, P, mine.ghost), mine.time] };
  return null;
}
function goldOf(run) {
  const r = run.route, P = run.splits.places, md = P.length && r.kind === 'mtb' ? medalsOf(r) : null; if (!md) return null;
  const p = new Plan(paceOf(r.pts, fallsAs(lieOn(r).lie, r.len)), r.len, { time: md.gold, seed: 1 }, 2); return { name: 'gold', plan: p, times: [...P.map((s) => p.by(s)), md.gold] };
}
// the others in the race: { name, times, or a time for each split they have been at and null }
const rivalsOf = (run, own = false) => (run.race ? field.list.map(({ who, plan }) => ({ name: who.name, times: [...run.splits.places.map((s) => plan.by(s)), who.time] })) : []).concat(together.racing(run, own));
let splitT = 0;
function showSplit(w) {
  const el = $('runSplit'); clearTimeout(splitT); el.classList.toggle('hide', !w); if (!w) return;
  el.innerHTML = `<b>${w.label}</b>${w.place ? `<b>${nth(w.place)}</b>` : ''}${w.gap ? `<em class="${w.good ? 'up' : 'down'}">${w.gap}</em>` : ''}${w.of ? `<small>${esc(w.of)}</small>` : ''}`; splitT = setTimeout(() => el.classList.add('hide'), SPLIT.SHOW * 1000);
}
function atSplit(run, { i, t }) {
  const others = rivalsOf(run); if (!others.length) run.against ||= goldOf(run);
  const w = splitWords(i, t, run.against, others.length ? others.map((o) => o.times[i]) : null); showSplit(w); sound.split(w.good);
}
// which part of the trail won or lost the time: against the fastest of the others there, else as the splits were
function partsOf(run) {
  const mine = [...run.splits.times, run.t], n = run.splits.places.length; if (!n || mine.length !== n + 1) return '';
  const o = rivalsOf(run, true).filter((x) => x.times.every((t) => t > 0)).sort((a, b) => a.times[n] - b.times[n])[0] || run.against, S = sections(mine, o && o.times);
  if (run.against && run.against.mine && run.t < run.against.times[n]) { const own = sections(mine, run.against.times); if (own.length && own.every((s) => s.d != null && s.d < 0)) award(progress.swept()); }
  return sectionsHtml(S, o ? o.name : '', esc);
}
// The coach (src/coach.js): where the time went, against whom you raced, else your own best until now, else a run that takes gold; and one such place again
let drill = null, coached = null; const coachFmt = { far: (m) => { const ft = settings.units === 'imperial', n = m * (ft ? 3.281 : 1); return `${n > 100 ? Math.round(n / 10) * 10 : Math.round(n)} ${ft ? 'ft' : 'm'}`; }, speed: (v) => `${Math.max(1, Math.round(v * (settings.units === 'imperial' ? 2.237 : 3.6)))} ${settings.units === 'imperial' ? 'mph' : 'km/h'}` };
function coachOf(run) {
  const r = run.route, M = metres(r), mine = readLine(M, run.ghost, 0.1, 0.1); if (!mine || (stages.on && !stages.over)) return null;
  const on = (a, b) => { const o = []; for (let s = Math.round(a); s <= b; s += 2) for (const f of world.features.at(M[Math.min(s, M.length - 1)].x, M[Math.min(s, M.length - 1)].z)) o.push({ s, kind: f.kind }); return o; };
  const won = run.race && raceOrder(run).find((x) => !x.you), ahead = won && won.time < run.t ? field.list.find(({ who }) => who.name === won.name) : null, gold = () => (run.against && run.against.plan ? run.against : goldOf(run)), at = [
    () => run.rival && { who: run.rival.name || 'their run', line: { ghost: run.rival.ghost, every: 0.2, first: 0.1 }, look: lookCode(run.rival.look || run.rival.ghost.look) },
    () => ahead && { who: ahead.who.name, plan: ahead.plan }, () => run.ownLine && { who: 'your best', line: { ghost: run.ownLine, every: 0.1, first: 0.1 }, look: run.ghostLook }, () => { const g = gold(); return g && g.times.at(-1) < run.t && { who: 'gold', plan: g.plan }; }];
  for (const f of at) { const c = f(), read = c && (c.line ? readLine(M, c.line.ghost, c.line.every, c.line.first) : readPlan(r.len, (s) => c.plan.by(s))); if (!read) continue; read.plan = !c.line; const list = places(mine, read, M, on, run.falls); if (list.length) return { route: r, M, read, list, ...c }; }
  return null;
}
// the goals on the card at the end: which are done, which are new, and what was missing
function showReached(run) {
  const c = run.chase, el = $('resGoals'); if (!c) { el.innerHTML = ''; return; } const bits = c.done(true), got = progress.reached(trailId(run.route), bits); award(got.list);
  el.innerHTML = goalWords(c.g, c, spoken).map((w) => `<span class="gl${got.all & w.bit ? ' on' : ''}${got.fresh & w.bit ? ' new' : ''}" title="${w.text}"><i></i><span>${w.text}${bits & w.bit ? '' : got.all & w.bit ? '<small>done before</small>' : `<small>${w.bit === GOALS.CLEAN ? `${c.falls} crash${c.falls > 1 ? 'es' : ''}` : w.at}</small>`}</span></span>`).join('');
  if (got.fresh && got.all === GOALS.ALL) toast(bits === GOALS.ALL && countOf(got.fresh) === 3 ? 'All three goals in one run!' : 'All three goals of this trail are yours.', 3600);
}
function showCoach(run) { coached = coachOf(run); $('resCoach').innerHTML = coached ? coachHtml(coached.list, coached.who, coachFmt, esc) : ''; }
$('resCoach').onclick = (e) => { const b = e.target.closest('[data-coach]'), c = coached; if (!b || !c || !ride) return; $('result').classList.add('hide'); adBreak(() => { if (!ride || coached !== c) return; drillStart(new Drill(c.list[+b.dataset.coach], c.M, c.read, c.line || null, c.who), c); }); };
function drillStart(D, c = null) {
  const f = D.from; if (c) dressGhost(c.look || ''); D.ready(); hopTo(f.x, f.z, f.yaw, null, f.v); drill = D; again.reset();
  if (c) toast(`${D.part.name}: the clock runs until just after it.${D.line && settings.line !== '0' ? ' Their line is on the ground, red where they braked.' : ''}`, 4200);
}
function drillFrame(dt) {
  if (!drill) return; if (ride.lift || replay) { drill = null; return; } const o = drill.step(dt, bike.p.x, bike.p.z, bike.crashed > 0); if (drill.out && !drill.offer) { drill = null; return; } if (!o) return;
  if (o.k === 'done') { pop(o.d <= 0 ? 'That was quicker' : o.best ? 'Better' : 'Not yet', esc(drillWords(o, drill.who)), o.d <= 0 ? '' : 'bad'); sound.split(o.d <= 0); if (o.d <= 0) award(progress.drilled()); }
}
// the line that rides along with you: the run's ghost, or the faster rider's of the place you practise. { line, every, t, of, name }
function riding() {
  const r = ride && ride.run; if (r && r.state === 'running') return r.rival ? { line: r.rival.ghost, every: 0.2, t: r.t, of: r, name: ghostName(r) } : r.ghostData ? { line: r.ghostData, every: 0.1, t: r.t, of: r, name: ghostName(r) } : null;
  return drill && drill.on && drill.line ? { line: drill.line.ghost, every: drill.line.every, t: Math.max(0, drill.theirs - drill.line.first), of: drill, name: drill.who === 'your best' ? GHOST.OWN : drill.who } : null;
}
// Real riders in the race you ride alone: their own runs, from the trail's leaderboard. Asked for as you are set down at the top; they step into the
// field while you wait at the gate, and if they come too late they are there next time
const realRuns = new Map();
const kitOf = (look) => { const o = look && lookOf(look), rgb = (c) => [1, 3, 5].map((i) => parseInt(String(c).slice(i, i + 2), 16) || 0), near = (c) => { const a = rgb(c); let best = 0, bd = Infinity; CROWD.KITS.forEach((k, i) => { const b = rgb(k), d = a.reduce((t, v, j) => t + (v - b[j]) ** 2, 0); if (d < bd) { bd = d; best = i; } }); return best; }; return o ? Object.assign([near(o.jersey), near(o.frameColor), near(o.helmet)], { look }) : null; };
async function askReal(run) {
  const r = run.route, R = ride, key = `${ride.token}|${boardOf(run).join('|')}`, had = realRuns.get(key); if (had && Date.now() - had.at < 300000) return; if (!board.enabled()) return;
  const mine = { at: Date.now(), runs: [] }; realRuns.set(key, mine); if (realRuns.size > 12) realRuns.delete(realRuns.keys().next().value);
  try {
    const rows = (await board.top(...boardOf(run), REAL.ASK)).filter((x) => x.rider !== settings.rider), near = run.best || lieOn(r).ref * FIELD.REF[2];
    const who = whoReal(rows, near, REAL.MOST[1]); await linesInto(mine.runs, who, r, R.frame); if (who.length && !mine.runs.length) mine.at = 0;   // (none of them came: asked again next time)
  } catch { mine.at = 0; return; /* offline: the made-up ones ride */ }
  stepIn(mine.runs, run, R, null, run.raceSeed);
}
// they step in as long as you stand there; not while the last light goes out: just after it then
function stepIn(runs, run, R, grp, seed) {
  if (!runs.length || ride !== R || ride.run !== run || !run.race || run.state !== 'ready') return; if (ride.count > 0 && ride.count < 0.7) { if (!grp) setTimeout(stepIn, 300, runs, run, R, grp, seed); return; }
  if (!grp || ride.count > 0) setRace(run, grp, true, seed);
}
const linesInto = (runs, rows, r, frame) => Promise.all(rows.map(async (x) => { const g = await board.ghost(x.id, frame).catch(() => null), line = g && lineOn(r, g, x.secs); if (line) runs.push({ id: x.id, name: x.rider, time: x.secs, line, kit: kitOf(g.look) }); }));
// The same in a group run. Who calls it names them (f.r: [[id, name, s]], REAL.WAIT ms for the board to answer), everybody fetches their lines while the gate counts down
async function realFor(r, f) {
  if (!board.enabled()) return f; const rows = await Promise.race([board.top(placeOf(r), routeKey(r), REAL.ASK).catch(() => []), new Promise((ok) => setTimeout(ok, REAL.WAIT, []))]), here = new Set([settings.rider, ...[...(together.crew ? together.crew.peers.values() : [])].map((p) => p.name)]);
  const r2 = whoReal(rows.filter((x) => !here.has(x.rider)), f.ref * FIELD.REF[2], REAL.MOST[f.n >= FIELD.MASS.FROM ? 1 : 0]).map((x) => [x.id, x.rider, x.secs]); return r2.length ? { ...f, r: r2 } : f;
}
async function askGroup(run, grp, f) {
  const key = `${ride.token}|${f.seed}`, R = ride, mine = { at: Date.now(), runs: [] }; realRuns.set(key, mine); if (realRuns.size > 12) realRuns.delete(realRuns.keys().next().value);
  await linesInto(mine.runs, f.r.map(([id, rider, secs]) => ({ id, rider, secs })), run.route, R.frame); stepIn(mine.runs, run, R, grp);
}
const realOf = (run) => { const o = realRuns.get(`${ride.token}|${boardOf(run).join('|')}`); return o ? o.runs : []; };
function setRace(run, grp, countdown, seed = null) {
  field.clear(); run.race = null; showPlace(null); $('runBox').classList.remove('racing'); const r = run.route, g = grp && together.crew && together.crew.group, st = countdown && stages.at(r) ? stages : null, f = grp ? g && g.key === grp.key && g.field : st ? st.field : countdown && (settings.race === '1' || settings.race === '3') && !run.daily && !run.cup && !run.season && !run.rival ? { n: howMany(r, 1, settings.race === '3'), ...lieOn(r), seed: seed || Math.random().toString(36).slice(2, 12), alone: true } : null;
  if (!f || !canRace(r) || !(f.ref > 5)) { world.signs.pack(null); return; }
  run.race = drawField({ ...f, best: grp || (st && st.crewed) ? 0 : run.best, kits: CROWD.KITS.length, stage: st ? st.e.i : null }); if (f.alone) { run.raceSeed = f.seed; const real = realOf(run); run.race = withReal(run.race, whoReal(real.map((x) => ({ ...x, secs: x.time })), run.best || f.ref * FIELD.REF[2], REAL.MOST[run.race.length >= FIELD.MASS.FROM ? 1 : 0])); if (!seed) askReal(run); } else if (grp && f.r) { const had = realRuns.get(`${ride.token}|${f.seed}`), lines = had ? had.runs : []; run.race = withReal(run.race, f.r.map(([id, name, time]) => lines.find((x) => x.id === id) || { id, name, time })); if (!had && board.enabled()) askGroup(run, grp, f); } field.meet(r, run.race, fallsAs(f.lie || lieOn(r).lie, r.len)); world.signs.pack(run.race.length >= FIELD.MASS.FROM ? r : null); run.ghostData = null; $('runBox').classList.add('racing'); showPlace({ place: run.race.length + 1 }, run.race.length + 1);
}
// a fair start (src/fair.js): your gate drops as much later as you are quicker. How much is known once everybody has said how they ride
function fairGate() {
  const F = ride.fair, c = together.crew; if (!c || c.group !== F.g) { ride.fair = null; return; } ride.gateAt = F.at + c.late() * 1000;
  if (!F.said && Date.now() >= F.g.at) { F.said = true; const say = fairWords(new Map([...lates(F.g.paces)].map(([id]) => [id, c.late(id)])), c.me.id, (id) => together.riderName(id)); if (say) toast(say, 5000); }
}
const expect = (r) => expected({ best: (bestOf(r) || {}).time || 0, ref: lieOn(r).ref, pace: +settings.pace || 0 });
// a timed run starts as you go through the gate: the recording marks it, so the run's replay is exactly as long as its time
function startRun(dt) {
  const run = ride.run, s = recState(), late = Math.min(run.t, dt); if (run.season) { leaveHut(seasonOf()); progress.dirty = true; if (nextUp(seasonOf()).tries < SEASON.TRIES - 1) toast(nextUp(seasonOf()).tries ? `${nextUp(seasonOf()).tries} start left after this one` : 'Your last start: this one has to do'); }
  const then = { ...s, x: s.x - bike.v.x * late, y: s.y - bike.v.y * late, z: s.z - bike.v.z * late };
  recorder.tick(dt - late, then); recorder.mark(then); run.recFrom = recorder.t; recorder.tick(late, s);   // (you were through a part of this picture ago)
}
function restartRun() {
  const T = ride && ride.run && ride.run.state === 'running' && ride.run.turn; if (T) { if (!T.again()) { finishRun('left'); return; } toast(`${T.name}'s fresh start. There is one a turn.`, 3000); }
  if (ride && stages.on && !stages.over && stages.done === stages.e.i && (!ride.run || ride.run.state === 'done')) { stages.next(); return; }   // this stage is ridden: on to the next
  const r = ride && (ride.run ? ride.run.route : ride.again || (ride.lastRun && ride.lastRun.route)); if (r) teleportToRoute(r);
}
function finishRun(res) {
  const run = ride.run; if (run.judge) { judged(run, res); return; }
  if (run.turn) { ride.run = null; ride.again = run.route; $('runBox').classList.add('hide'); ghostModel.visible = false; recorder.mark(recState()); turns.done(res === 'finished' ? run.t : 0, run.ghost.slice()); if (run.turn.over && PORTAL) portalSdk.happy(); return; }   // (somebody else may be riding: nothing of it is yours)
  if (res === 'finished') {
    const pk = placeOf(run.route), rk = routeKey(run.route);
    if (!records.get(pk, rk)) { const leg = records.get(ride.placeKey, rk); if (leg) records.submit(pk, rk, leg.time, leg.ghost || [], leg.look); }   // carry an old pin-keyed best over
    const r = records.submit(pk, rk, run.t, run.ghost, lookCode(kitIds()));
    const beat = run.rival && !run.season ? run.t < run.rival.time : null;
    if (run.route.kind === 'mtb' && !stages.on) { const ref = lieOn(run.route).ref, p = learn(+settings.pace || 0, run.t, ref); if (p) { settings.pace = String(p); saveSettings(); } }   // (how you ride: for a fair start on trails you don't know)
    const first = r.best && !r.prev, log = first ? trailLog(run.route.kind) : null;
    $('resKind').textContent = beat !== null && run.rival.real ? (beat ? 'You beat your real self' : 'Your real self was faster') : beat === true ? 'Challenge won' : beat === false ? 'Challenge lost' : run.daily ? (r.best ? 'Daily trail · new best' : 'Daily trail') : first ? 'New trail ridden' : r.best ? 'New best' : 'Finished';
    $('resTime').textContent = fmtTime(run.t); $('resAgain').innerHTML = keyedHTML('Ride it again <kbd>R</kbd>'); $('resChallenge').classList.remove('hide');
    $('resSub').innerHTML = `${difIcon(run.route.diff, run.route.diffEst)} ${esc(run.route.name)}${run.rival && !run.season ? ` · ${run.rival.real ? 'your real' : 'their'} time ${fmtTime(run.rival.time)}` : r.prev ? ` · best ${fmtTime(Math.min(r.prev, run.t))}` : ''}${log && log.total ? `<br>${log.done} of ${log.total} ${run.route.kind === 'run' ? 'ski runs' : 'trails'} ridden here` : ''}`;
    $('result').classList.remove('hide');
    recorder.mark(recState());
    ride.lastRun = { route: run.route, time: run.t, ghost: run.ghost.slice(), clip: recorder.clip(run.recFrom, recorder.t), company: company.clip(run.recFrom, recorder.t), daily: run.daily || null, cup: run.cup, season: run.season };
    const grp = together.finish(run.route, run.t, run.ghost.length ? packGhost(ride.frame, run.ghost) : null);
    const crewHtml = together.rode(crewKey(run.route), run.t, r.best);
    const order = run.race ? raceOrder(run) : null, place = order && order.find((x) => x.you).place; ride.lastRun.race = run.race;
    const staged = stages.finish(run.route, run.t, settings.rider, run.race);
    if (order && !grp) $('resKind').textContent = place === 1 ? 'Race won' : `${nth(place)} of ${order.length}`;
    const named = ride.listed.filter((x) => x.kind === 'mtb' && x.name && !isDrawn(x.id));
    if (!run.route.statsOk) routeStats(run.route, (x, z) => world.ground(x, z), (x, z) => world.terrain.has(x, z));
    const md = medalsOf(run.route), medal = medalFor(run.t, md), had = progress.medalOf(trailId(run.route)); if (place === 1 || medal > had || beat) together.sign.start('fist', 1);   // your rider is pleased with that
    $('resMedal').innerHTML = !md ? '' : medal
      ? `<div class="medal m${medal}">${medalDot(medal)}<b>${MEDAL_NAME[medal]}${medal > had ? (had ? ' · upgraded' : ' · new medal') : ''}</b>${medal < 3 ? `<small>${MEDAL_NAME[medal + 1]} is ${fmtTime(md[MEDALS[medal + 1]])} · ${(run.t - md[MEDALS[medal + 1]]).toFixed(1)} s to find</small>` : '<small>Top medal on this trail</small>'}</div>`
      : `<div class="medal m0"><b>No medal yet</b><small>Bronze is ${fmtTime(md.bronze)} · ${(run.t - md.bronze).toFixed(1)} s to find</small></div>`;
    $('resParts').innerHTML = partsOf(run); showCoach(run);
    if (PORTAL && md && (medal > had || (r.best && r.prev > 0))) portalSdk.happy();   // a new medal or a best: the portal's happy moment
    const dr = run.daily ? progress.dailyRun({ day: run.daily, today: dayKey(), time: run.t, medal, gold: md ? md.gold : 0, spot: ride.place.id, trail: run.route.name }) : null;
    if (dr) $('resKind').textContent = beat === true ? 'Challenge won' : beat === false ? 'Challenge lost' : `Daily #${dailyNumber(run.daily)}${dr.late ? ' · practice' : dr.best && dr.tries > 1 ? ' · new best today' : ''}`;
    $('resDaily').innerHTML = dr ? dailyResultHtml({ day: run.daily, today: dayKey(), log: progress.dailyLog, dailyDays: progress.dailyDays, time: run.t, best: dr.best, tries: dr.tries, fmt: fmtTime }) : '';
    const cr = run.cup ? cupResult(run) : null;
    $('result').classList.toggle('sea', !!run.season); const sr = run.season ? seasonResult(run) : null;
    $('resChallenge').textContent = dr || cr ? 'Share result' : 'Challenge a friend';
    $('resDailyCal').classList.toggle('hide', !dr); $('resCup').classList.toggle('hide', !cr || cr.next === null); $('resChallenge').classList.toggle('go', !cr || cr.next === null); if (cr && cr.next !== null) $('resCup').textContent = `Next: ${ride.cup[cr.next].name}`; if (sr) seasonButtons();
    award(progress.finished({ daily: !!run.daily && !run.late, trailKey: trailId(run.route), diff: run.route.diff, clean: !run.crashed, best: r.best && r.prev > 0, placeKey: cellOf(ride.place.lat, ride.place.lon), placeTrails: [...new Set(named.map(trailId))], medal }));
    showReached(run);
    if (grp) { award(progress.group(false)); checkGroupWin(); }
    if (order) award(progress.raced(place, order.length, run.race.length >= FIELD.MASS.FROM));
    if (staged) { $('resKind').textContent = stages.over || !place ? stages.title() : `${stages.title()} · ${nth(place)} here`; if (stages.over) award(progress.enduro(stages.place().place, stages.e.riders.size)); stages.tick(true, false); }
    $('resGroup').innerHTML = staged ? stages.html() : grp || order ? together.standingsHtml(order) : ''; if (!staged) $('resGroup').innerHTML += crewHtml;
    $('resRace').classList.toggle('hide', !canRace(run.route) || !!run.daily || !!run.cup || !!run.season); $('resRace').textContent = staged ? 'Another enduro' : run.race && !grp ? 'Against the clock' : 'Race this trail';
    onwardFrom(run, medal, grp || staged || dr || cr || sr || order);
    ride.lastGroup = grp ? routeKey(run.route) : null;
    showBoard(run);
    sound.chime(beat !== false);
  } else { pop('Off course', tell('offCourse'), 'bad'); sound.chime(false); }
  if (run.race) ride.raceOut = FIELD.LINGER;
  setTimeout(() => { if (ride && ride.run === run) { ride.run = null; $('runBox').classList.add('hide'); ghostModel.visible = false; } }, 3500);
}
// where to from here (src/onward.js): the next trail, or the next map, on the card's first button. Not after what has a way on of its own (led)
const shownCard = () => !$('result').classList.contains('hide');
let onward = null;
function onwardFrom(run, medal, led) {
  const el = $('resOn'), r = run.route; onward = null;
  if (!led && !run.rival && r.kind === 'mtb' && !isDrawn(r.id)) {
    const medalHere = (t) => progress.medalOf(trailId(t)), got = nextTrail(r, ride.listed.filter((t) => !isDrawn(t.id)), { medal, falls: run.chase ? run.chase.falls : run.crashed ? 1 : 0, ridden, medalOf: medalHere, same: (a, b) => routeKey(a) === routeKey(b) }), map = findFun(ride.place.id);
    if (got && !(map && got.why === 'medal' && medal < 1)) onward = { trail: got.route, why: got.why };
    if (map && (!got || got.why === 'medal')) {   // (every trail of a made-up map ridden: there are more of them, and then the real mountains)
      const seen = new Set(String(settings.mapsDone || '').split(',').filter(Boolean)); if (!seen.has(map.id)) { seen.add(map.id); settings.mapsDone = [...seen].join(); saveSettings(); }
      const to = nextMap(FUN, map.id, (m) => seen.has(m.id)) || { ...dailySpot(dayKey(), FEATURED), featured: true }; if (to.id) onward = { map: to };
    }
  }
  el.classList.toggle('hide', !onward); if (!onward) return; $('resChallenge').classList.remove('go');
  el.innerHTML = keyedHTML(onward.map ? `${onward.map.kind === 'fun' ? 'Next map' : 'Next, a real mountain'}: ${esc(onward.map.name)} <kbd>O</kbd>` : `${onward.why === 'new' ? 'Next' : `Go for ${medalHereName(onward.trail)}`}: ${difIcon(onward.trail.diff, onward.trail.diffEst)} ${esc(onward.trail.name)} <kbd>O</kbd>`);
}
const medalHereName = (t) => MEDAL_NAME[Math.min(3, progress.medalOf(trailId(t)) + 1)].toLowerCase();
$('resOn').onclick = () => { const to = onward; if (!to || !ride) return; $('result').classList.add('hide'); adBreak(() => { if (!ride) return; if (to.map) { if (mode === 'ride') exitRide(); startRide({ ...to.map }); } else rideTrail(to.trail); }); };
// Global leaderboard for the trail just finished: submit, then list the top riders with a Race button each.
async function showBoard(run) {
  const el = $('resBoard'), r = run.route, [place, key] = boardOf(run), token = ride.token;
  if (!board.enabled()) { el.innerHTML = ''; return; }
  el.innerHTML = '<p class="muted">Checking the leaderboard…</p>';
  let mine = null;
  try { mine = await board.submit({ place, route: key, routeName: r.name || 'Trail', time: run.t, len: r.len, frame: ride.frame, ghost: run.ghost, look: lookCode(kitIds()) }); } catch (e) { mine = { error: e.message }; }
  if (run.cup) cupBoards(run.cup.week, $('cupTable'), ride);
  let rows = [];
  try { rows = await board.top(place, key, 5); } catch { /* offline */ }
  if (!ride || ride.token !== token) return;
  if (!rows.length && mine && mine.error) { el.innerHTML = `<p class="muted">Leaderboard unavailable right now${/slow|busy|implausible/.test(mine.error) ? ` (${esc(mine.error)})` : ''}.</p>`; return; }
  const head = mine && mine.rank ? `<p class="lbh">${mine.improved ? 'Your best' : 'Your best stays'} ${fmtTime(mine.best)} · <b>#${mine.rank}</b> ${run.daily && !run.late ? "on today's daily trail" : run.cup ? 'on this stage' : 'on this trail'}</p>` : '';
  el.innerHTML = head + `<ol class="lb">${rows.map((x, i) => `<li${x.rider === settings.rider ? ' class="me"' : ''}><span class="n">${i + 1}</span><span class="who">${esc(x.rider)}</span><span class="t">${fmtTime(x.secs)}</span>${x.rider === settings.rider ? '' : `<button class="btn sm see" data-watch="${x.id}" title="Watch this run${run.ghost.length ? ' beside yours' : ''}" aria-label="Watch ${esc(x.rider)}'s run">${WATCH_ICON}</button><button class="btn sm" data-race="${x.id}">Race</button>`}</li>`).join('')}</ol>`;
  el.querySelectorAll('[data-watch]').forEach((b) => b.onclick = () => watchRun(r, rows.find((x) => String(x.id) === b.dataset.watch), b, true));
  el.querySelectorAll('[data-race]').forEach((b) => b.onclick = async () => {
    const row = rows.find((x) => String(x.id) === b.dataset.race);
    b.disabled = true; b.textContent = '…';
    try {
      const g = await board.ghost(row.id, ride.frame);
      if (!g || !g.length) throw new Error('no ghost');
      ride.nextRival = { route: r, ghost: g, time: row.secs, name: row.rider };
      $('result').classList.add('hide'); teleportToRoute(r);
    } catch { b.textContent = 'No ghost'; }
  });
}
// A run of the leaderboard as a replay (src/watchrun.js): with all the cameras, and beside your own if you have just ridden that trail (own). b: the button it was asked with
const WATCH_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>';
async function watchRun(r, row, b, own = false) {
  if (!ride || !row || b.disabled) return; const token = ride.token; b.disabled = true;
  try {
    const g = await board.ghost(row.id, ride.frame); if (!ride || ride.token !== token || replay) return; const lr = ride.lastRun, mine = own && lr && lr.route === r && lr.clip && lr.clip.length > 1 ? lr : null;
    const free = GEAR.jersey.filter((o) => o.free && o.id !== settings.jersey), code = [...row.rider].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7), who = { name: row.rider, ...((g && g.look) || { jersey: free[code % free.length].id, helmet: GEAR.helmet.filter((o) => o.free)[code % 2].id, bike: 'trail' }) };
    showRun(r, { ghost: g, secs: row.secs, who }, mine);
  } catch { toast(`${row.rider}'s run can't be watched: its line wasn't kept.`); } finally { b.disabled = false; }
}
// somebody's line in the replay, beside your own run of that trail if there is one (mine)
// (flat: its heights are only the ground's, and it has to go over what is built on the trail: src/overground.js)
const landOf = () => { const w = world; return { high: (x, z) => w.height(x, z), here: (x, z) => w.terrain.has(x, z) }; };
function showRun(r, { ghost: g, secs, who, flat = false }, mine) {
  const o = beside({ ghost: g, time: secs, who }, mine, (x, z) => world.height(x, z)); if (!o) throw new Error('no line');
  const M = mine && metres(r), A = mine && readLine(M, g, WATCH.EVERY, WATCH.FIRST), B = A && readLine(M, mine.ghost, 0.1, 0.1), ahead = (d, name, is) => `${name} ${is} ${Math.abs(d).toFixed(1)} s ${d >= 0 ? 'ahead' : 'behind'}`;
  openReplay({ watch: true, ...o, kind: flat ? 'Your real ride' : '', run: { route: r, get time() { return mine && replay && !replay.who ? mine.time : secs; } }, label: mine ? `${who.name} ${fmtTime(secs)} · you ${fmtTime(mine.time)}` : `${who.name} · ${fmtTime(secs)}`,
    gap: B ? (t, theirs) => { const d = apartAt(A, B, t, COACH.GRID); return d == null ? '' : theirs ? ahead(d, who.name, 'is') : ahead(-d, 'You', 'are'); } : null });
  if (flat && replay) { replay.over = new Overground(ofClip(o.company[0].clip), landOf()); }
  if (replay && replay.waits) toast('Loading the trail…', WATCH.WAIT);
}
// ---------- trails somebody drew (src/drawn.js, src/maker.js) ----------
const codeOf = (r) => { const t = r && ride && isDrawn(r.id) && ride.drawn.find((o) => `way/${o.id}` === r.id); return t ? t.code : ''; };
// a link that starts whoever opens it at the top of this trail
function trailLink(r) { const p = ride.place, q = new URLSearchParams({ at: `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`, n: p.name, t: isDrawn(r.id) ? r.id : r.name || r.id }); if (p.id) q.set('s', p.id); if (codeOf(r)) q.set('dl', codeOf(r)); return gameLink(q); }
// the trail map changes under you: no run goes on, and you stand still until the ground is shaped anew
function relayTrails(say, then) { closeReplay(); dropRun(); offLift(); const now = ride; ride.hold = true; toast(say, 20000); ride.relay(() => { ride.again = null; ride.hold = false; hideToast(); then(); if (ride === now) renderTrails(); }); }
// builds it into the mountain, if it is not there yet, and hands on its route
function layDrawn(code, then) {
  const t = decodeTrail(code); if (!t || !ride || !ride.relay) return false; const done = () => { const r = ride.listed.find((o) => o.id === `way/${t.id}`); if (r) then(r); else toast(`${t.name} can't be built here.`); };
  if (ride.drawn.some((o) => o.id === t.id)) { done(); return true; }
  ride.drawn = [...ride.drawn, t]; relayTrails(`Building ${t.name}…`, done); return true;
}
// your crew hears of the trails you drew on this mountain, and theirs stand in your trail list until you build them (ride.offers: { t, by })
const TELL = { EVERY: 1000, MOST: 6 }; let tellAt = 0;
function tellTrails(now) { if (now < tellAt) return; tellAt = now + TELL.EVERY; const c = together.crew; if (!c || !c.crew || !ride.drawn.length) return; const mine = sketches.all; for (const t of ride.drawn.filter((o) => mine.some((m) => m.id === o.id)).slice(0, TELL.MOST)) if (c.trail(t)) return; }
function friendDrew({ name, trail: t }) {
  if (!ride || !ride.frame || ride.offers.length >= 24 || !hereOf([t], ride.place.lat, ride.place.lon).length || [...ride.drawn, ...ride.offers.map((o) => o.t)].some((o) => o.id === t.id)) return;
  ride.offers.push({ t, by: name }); toast(`${name} drew ${t.name} here. It's in your trail list.`, 4200); sound.chime(); renderTrails();
}
async function shareTrail(r) {
  const url = trailLink(r), text = `Ride ${r.name}, a trail I drew at ${ride.place.name}, on Dirtline`;
  try { if (navigator.share) await navigator.share({ title: r.name, text, url }); else { await navigator.clipboard.writeText(url); toast('Trail link copied'); } } catch { /* cancelled */ }
}
// the map's card of a trail somebody drew: send it on; keep it (it came with a friend's group run) or take it off the mountain
function drawnCard(r) {
  const on = !!codeOf(r), mine = on && sketches.has(r.id), b = $('tmKeep'); for (const k of ['tmShare', 'tmChange']) $(k).classList.toggle('hide', !on); b.classList.toggle('hide', !on); if (!on) return;
  let sure = false; b.textContent = mine ? 'Delete' : 'Keep it'; $('tmShare').onclick = () => shareTrail(r); $('tmChange').onclick = () => { $('tmPick').classList.add('hide'); maker.load(ride.drawn.find((o) => `way/${o.id}` === r.id)); };
  b.onclick = () => {
    if (!mine) { sketches.add(ride.drawn.find((o) => `way/${o.id}` === r.id)); drawnCard(r); return; }
    if (!sure) { sure = true; b.textContent = 'Really delete?'; return; }
    sketches.drop(r.id); account.sync(false); ride.drawn = ride.drawn.filter((o) => `way/${o.id}` !== r.id); if (ride.lastRun && ride.lastRun.route.id === r.id) { ride.lastRun = null; $('result').classList.add('hide'); } closeOver(); relayTrails(`Taking ${r.name} off the mountain…`, () => {});
  };
}
function challengeLink(lr) {
  const p = ride.place;
  const q = new URLSearchParams({ at: `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`, n: p.name, t: codeOf(lr.route) ? lr.route.id : lr.route.name || lr.route.id, gt: lr.time.toFixed(2), g: linkGhost(lr.ghost), gl: lookCode(kitIds()), ...(NAME_RE.test(settings.rider) && { gw: settings.rider }), ...(lr.real && { gr: '1' }) });
  if (p.id) q.set('s', p.id);
  if (codeOf(lr.route)) q.set('dl', codeOf(lr.route));
  return gameLink(q);
}
$('resChallenge').onclick = async () => {
  if (!ride || !ride.lastRun) return;
  if (ride.lastRun.daily) { shareDaily(ride.lastRun.daily); return; } if (ride.lastRun.cup) { shareCup(ride.lastRun.cup.week); return; }
  sendChallenge(ride.lastRun);
};
async function sendChallenge(lr) {
  const url = challengeLink(lr), text = `Beat my ${lr.real ? 'real ' : ''}${fmtTime(lr.time)} on ${lr.route.name} at ${ride.place.name} in Dirtline`;
  try { if (navigator.share) await navigator.share({ title: 'Dirtline challenge', text, url }); else { await navigator.clipboard.writeText(`${text}: ${url}`); toast('Challenge link copied'); } } catch { /* cancelled */ }
}
// ---------- the weekly cup (src/cup.js): one mountain, three stages, the lowest sum of your best times ----------
// which stage of this week's this trail is, where you came for the cup: { week, i }, or null
function cupRun(r) { const p = ride.place, i = p.cup && ride.cup && cupOpen(p.cup, dayKey()) ? ride.cup.findIndex((s) => routeKey(s) === routeKey(r)) : -1; return i >= 0 ? { week: p.cup, i } : null; }
// the board a run goes on: the day's, the cup stage's, or the trail's own
const boardOf = (run) => (run.cup ? stageBoard(run.cup.week, run.cup.i) : [run.daily && !run.late ? dailyBoard(run.daily) : placeOf(run.route), routeKey(run.route)]);
function cupResult(run) {
  const { week, i } = run.cup, got = progress.cupRun({ week, i, time: run.t, spot: ride.place.id, names: ride.cup.map((r) => r.name) }); if (!got) return null; award(got.won);
  $('resKind').textContent = `Cup stage ${i + 1} of ${CUP.STAGES}${got.best && got.prev ? ' · new best' : ''}`; $('resDaily').innerHTML = `${stagesHtml(got.entry, fmtTime, i)}<div id="cupTable"></div>`; if (got.first) { sound.chime(); pop('All three stages', `${fmtTime(got.total)} in the weekly cup`, 'best'); }
  return { ...got, next: nextStage(got.entry.t, i) };
}
// how everybody stands, put into el when the boards have answered; now: the ride it is for
async function cupBoards(week, el, now = null) {
  if (!el || !board.enabled()) return; const e = progress.cups[week]; let rows; try { rows = await Promise.all(Array.from({ length: CUP.STAGES }, (_, i) => board.top(...stageBoard(week, i), CUP.TOP))); } catch { return; }
  if (!el.isConnected || (now && ride !== now)) return; const all = cupTable(rows, settings.rider, e && e.t), me = all.find((r) => r.you); cupPlace = me && me.n === CUP.STAGES ? { week, pos: me.place, of: all.length } : null;
  el.innerHTML = `<p class="lbh">Cup table${me ? ` · you are <b>#${me.place}</b> of ${all.length}` : ''}</p>${tableHtml(all, fmtTime)}`;
}
let cupPlace = null;
// ---------- the race season (src/season.js): a calendar of race tracks, the same rivals, qualifying and a final at each ----------
function seasonOf() { return (progress.season ||= freshSeason()); }
function placeName(id) { const f = FEATURED.find((s) => s.id === id); return f ? f.name : id; }
// a rider's line in just that time, for you to chase
function ghostOn(r, time, seed) {
  const p = new Plan(paceOf(r.pts, fallsAs(lieOn(r).lie, r.len)), r.len, { time, seed }, 2), g = []; for (let t = 0; t <= time + 0.2; t += 0.2) { const q = pointAt(r.pts, p.when(t).s); g.push(q.x, world.ground(q.x, q.z), q.z, Math.atan2(-q.dx, -q.dz)); } return Float32Array.from(g);
}
// is this start one of the season's? { run, i, e: what is known of the track, beat }, or null: practice
function seasonRun(r) {
  if (!ride.season || ride.groupAt || routeKey(r) !== routeKey(ride.season)) { ride.seasonGo = false; return null; } if (!ride.seasonGo || stages.on) return null; const st = seasonOf(), u = nextUp(st); if (!u || u.spot !== ride.place.id || u.trail !== r.name) { ride.seasonGo = false; return null; }
  const e = st.h[u.i] || { r: lieOn(r).ref, g: (r.fall ?? r.drop ?? 0) / r.len };
  if (!u.tries) { const got = rode(st, -1, e); ride.seasonGo = false; award(progress.seasonRun(got)); toast(`That was your third start: ${u.run === 'q' ? 'you are out of the final' : 'down as not finished'}`, 5000); setTimeout(openSeason, 1200); return null; }
  return { run: u.run, i: u.i, e, beat: toBeat(st.c, st.n, u.i, u.run, e) };
}
// what the buttons do. 'go': the run at hand; 'try': the track without the clock that counts; 'next': the season after this one; 'class', c: another class; 'skip': on with it
function seasonGo(what, c = 0) {
  const st = seasonOf();
  if (what === 'panel') { openSeason(); return; } if (what === 'skip') { seat = null; seasonCard(); return; }
  if (what === 'class') { if (!st.h.length && c <= st.up) { progress.season = seasonIn(c, st.up, st.w); progress.dirty = true; renderDaily(); } return; }
  if (what === 'next') { const o = endSeason(st); if (!o) return; progress.season = o.st; progress.dirty = true; if (o.up) { pop(`${SEASON.CLASSES[o.st.c].name} class`, 'You moved up', 'best'); sound.chime(); } openSeason(); return; }
  const u = nextUp(st), spot = u && FEATURED.find((s) => s.id === u.spot); if (!spot) return; closeDaily(); $('result').classList.add('hide'); seat = null;
  if (mode === 'ride' && ride && ride.season && ride.place.id === spot.id && ride.place.season === seasonKey(st)) { ride.seasonGo = what === 'go'; teleportToRoute(ride.season); return; }
  if (mode === 'ride') exitRide(); startRide({ ...spot, featured: true, season: seasonKey(st), seasonGo: what === 'go' });
}
function openSeason() { openDaily(); const c = $('dailyBody').querySelector('.season'); if (c) c.scrollIntoView({ block: 'start' }); }
// your run is in. In the final the rest still have to come down: one after the other, on the card
let seat = null, seasonGot = null;
function seasonResult(run) {
  const st = seasonOf(), got = rode(st, run.t, run.season.e); if (!got) return null; ride.seasonGo = false; seasonGot = got; award(progress.seasonRun(got, got.done && standings(st)[0].you)); progress.save();
  const list = got.run === 'f' ? hotSeat(st.c, st.n, got.i, st.h[got.i]) : []; seat = list.length ? { list, at: 0, step: 0, first: finalRows(st.c, st.n, got.i, st.h[got.i]).filter((x) => x.you || !list.some((q) => q.id === x.id)).map((x, i) => ({ ...x, place: i + 1 })), each: seatPace(list.length) * 1000, of: run } : null; seasonCard(); return got;
}
function seasonButtons() { const st = seasonOf(), w = seasonSay(st, placeName), wait = !!seat, got = seasonGot; $('resCup').classList.toggle('hide', wait); $('resCup').innerHTML = got.run === 'q' && !got.out ? 'Ride the final' : nextUp(st) ? `Next round<span>: ${esc(w.name)}</span>` : esc(w.go); $('resChallenge').classList.add('hide'); $('resAgain').classList.toggle('hide', wait); }
function seasonCard() {
  const st = seasonOf(), got = seasonGot, el = $('resDaily'); if (!got) return;
  if (seat) {
    const s = seat, x = s.list[s.at]; $('resKind').textContent = 'The final'; el.innerHTML = `<div class="season">${seatHtml(s.list, s.at, s.step, fmtTime, s.first)}</div>`; if (s.step === 3) { if (x.place === 1) sound.chime(false); else if (x.you === 1) sound.chime(); }
    setTimeout(() => { if (seat !== s) return; if (!ride || !ride.lastRun || $('result').classList.contains('hide')) { seat = null; return; } if (s.step < 3) s.step++; else if (++s.at < s.list.length) s.step = 0; else seat = null; seasonCard(); }, s.each * [0.2, 0.25, 0.25, 0.3][s.step]); seasonButtons(); return;
  }
  const p = got.over ? roundPoints(st, got.i).get('you') || 0 : 0, T = standings(st), me = T.find((r) => r.you), nr = got.i + 1, of = SEASON.CLASSES[st.c].rounds.length;
  $('resKind').textContent = got.run === 'q' ? `Qualifying · ${nth(got.me.place)} of ${got.rows.length}` : got.me.place === 1 ? 'You won the final' : `Final · ${nth(got.me.place)} of ${got.rows.length}`;
  const say = got.run === 'q' ? (got.out ? `The best ${SEASON.CUT} ride the final: not this time` : (() => { const L = startList(st.c, st.n, got.i, st.h[got.i]), at = L.findIndex((x) => x.you); return `You are in the final and start ${nth(at + 1)}${L.length - at - 1 ? `, with ${L.length - at - 1} to come after you` : ', last of all'}`; })()) : `+${p} points · ${nth(me.place)} in the season`;
  el.innerHTML = `<div class="season"><p class="lbh">${say}</p>${runTable(got.rows, fmtTime, got.over ? 3 : 5, got.run === 'q' ? SEASON.CUT : 0)}${got.over ? `<p class="lbh">${got.done ? 'The season, final table' : `The season after round ${nr} of ${of}`}</p>${pointsTable(T, got.done ? 5 : 3)}` : ''}</div>`;
  if (got.run === 'f' && got.me.place === 1) { sound.chime(); pop('Round won', `${placeName(SEASON.CLASSES[st.c].rounds[got.i][0])}`, 'best'); } seasonButtons();
}
$('resDaily').addEventListener('click', (e) => { const b = e.target.closest('[data-season]'); if (b) seasonGo(b.dataset.season); });
function cupHtml(week, panel = '') {
  const spot = cupSpot(week, FEATURED); if (!spot) return ''; const e = progress.cups[week], c = cupCondition(week), left = nextStage(e && e.t), go = !e ? 'Ride the cup' : left === null ? 'Ride it again' : `Ride stage ${left + 1}`;
  const head = `<small>Weekly cup #${cupNumber(week)} · ${leftText(cupLeft())}</small><b>${esc(spot.name)}</b>`, what = `${c.icon} ${esc(c.name)} · ${e ? '' : 'three trails, the lowest total time wins'}`;
  if (panel) return `<div class="dtoday cup">${head}<span class="dres">${what.replace(/ · $/, '')}</span>${stagesHtml(e, fmtTime)}<div class="cuptab"></div><div class="drow"><button class="btn go sm" data-cup="ride">${go}</button>${e ? '<button class="btn sm" data-cup="share">Share result</button>' : ''}</div></div>`;
  const sum = e && left === null ? sumTimes(e.t) : 0; return `<div class="daily cup">${head}<span class="muted">${what}${e ? (sum ? `your total ${fmtTime(sum)}` : `${e.t.filter(Boolean).length} of ${CUP.STAGES} stages ridden`) : ''}</span><span class="drow"><button class="btn go sm" id="cupGo">${go}</button><button class="btn sm" id="cupTab">Standings</button></span></div>`;
}
function rideCup() {
  const week = weekOf(dayKey()), spot = cupSpot(week, FEATURED); if (!spot) return; closeDaily(); $('result').classList.add('hide'); if (mode === 'ride') exitRide(); startRide({ ...spot, featured: true, cup: week });
}
async function shareCup(week) {
  const e = progress.cups[week], spot = cupSpot(week, FEATURED); if (!e || !spot) return; const at = cupPlace && cupPlace.week === week ? cupPlace : {};
  await sendText(`Dirtline weekly cup #${cupNumber(week)}`, cupText({ week, place: spot.name, e, fmt: fmtTime, pos: at.pos, of: at.of, url: gameLink({ at: `${spot.lat.toFixed(5)},${spot.lon.toFixed(5)}`, n: spot.name, s: spot.id, w: week }) }));
}
$('resCup').onclick = () => { if (ride && ride.lastRun && ride.lastRun.season) { seasonGo(nextUp(seasonOf()) ? 'go' : 'next'); return; } const c = ride && ride.lastRun && ride.lastRun.cup, e = c && progress.cups[c.week], i = c ? nextStage(e && e.t, c.i) : null; if (i === null || !ride.cup) return; $('result').classList.add('hide'); teleportToRoute(ride.cup[i]); };
// ---------- the Daily panel: today's daily, streak and pace, the last two weeks, a calendar of every daily ----------
const daily = { month: null, sel: null };
function renderDaily() {
  const today = dayKey();
  $('dailyBody').innerHTML = dailyPanelHtml({ today, month: daily.month || monthOf(today), sel: daily.sel || today, log: progress.dailyLog, dailyDays: progress.dailyDays, spots: FEATURED, hoursLeft: Math.floor(msToNextDay() / 3600000), fmt: fmtTime });
  const week = weekOf(today), c = cupHtml(week, 'data-'); if (c) { const d = document.createElement('div'); d.innerHTML = c; $('dailyBody').querySelector('.dtoday').after(d.firstChild); cupBoards(week, $('dailyBody').querySelector('.cuptab')); }
  const s = document.createElement('div'); s.innerHTML = seasonHtml(seasonOf(), placeName, true); const T = $('dailyBody').querySelectorAll('.dtoday'); T[T.length - 1].after(s.firstChild);
}
function dailyIsOpen() { return openPanel === 'dailyp'; }
function openDaily(day) {
  const today = dayKey();
  daily.sel = day && dailyOpen(day, today) ? day : today; daily.month = monthOf(daily.sel);
  renderDaily();
  if (!dailyIsOpen()) togglePanel('dailyp');
}
function closeDaily() { if (dailyIsOpen()) togglePanel('dailyp'); }
function rideDaily(day) {
  const spot = dailySpot(day, FEATURED); if (!spot || !dailyOpen(day, dayKey())) return;
  closeDaily(); $('result').classList.add('hide');
  if (mode === 'ride') exitRide();
  startRide({ ...spot, featured: true, daily: day });
}
async function shareDaily(day) {
  const e = progress.dailyLog[day], spot = dailySpot(day, FEATURED); if (!e || !spot) return;
  const onDay = !!e.t, url = gameLink({ at: `${spot.lat.toFixed(5)},${spot.lon.toFixed(5)}`, n: spot.name, s: spot.id, d: day });
  const text = dailyShareText({ day, today: onDay ? day : dayKey(), place: spot.name, trail: e.trail, cond: dailyCondition(day), time: onDay ? e.t : e.lt, medal: onDay ? e.m : e.lm, tries: onDay ? e.n : 0, streak: dailyStreak(progress.dailyDays, day).current, log: progress.dailyLog, url, fmt: fmtTime });
  await sendText(`Dirtline Daily #${dailyNumber(day)}`, text);
}
async function sendText(title, text) {
  const say = (t) => (mode === 'ride' ? toast(t) : toastPick(t));
  try {
    if (navigator.share) await navigator.share({ title, text });
    else { await navigator.clipboard.writeText(text); say('Result copied: paste it anywhere'); }
  } catch (err) { if (!err || err.name !== 'AbortError') say('Could not share from this browser.'); }
}
$('dailyBody').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  if (b.dataset.season) { seasonGo(b.dataset.season, +b.dataset.c); return; }
  if (b.dataset.cup) { if (b.dataset.cup === 'share') shareCup(weekOf(dayKey())); else rideCup(); return; }
  if (b.dataset.mon) { daily.month = b.dataset.mon; renderDaily(); return; }
  if (b.dataset.ride) { rideDaily(b.dataset.ride); return; }
  if (b.dataset.share) { shareDaily(b.dataset.share); return; }
  if (b.dataset.day) { daily.sel = b.dataset.day; daily.month = monthOf(b.dataset.day); renderDaily(); }
});
$('resDailyCal').onclick = () => { openDaily(ride && ride.lastRun && ride.lastRun.daily); };

// Race a crew mate's line from the group run (their ghost came with their finish time)
$('resGroup').addEventListener('click', (e) => {
  const cb = e.target.closest('[data-cb]'); if (cb) { together.raceBest(cb.dataset.cb); return; }
  const b = e.target.closest('[data-gr]'); if (!b || !ride) return;
  const o = together.ghostOf(b.dataset.gr), r = o && ride.listed.find((x) => routeKey(x) === o.key), g = o && unpackGhost(ride.frame, o.ghost);
  if (!r || !g || !g.length) { b.textContent = 'No ghost'; b.disabled = true; return; }
  ride.nextRival = { route: r, ghost: g, time: o.time, name: o.name, look: o.look };
  $('result').classList.add('hide'); teleportToRoute(r);
});
// The crew's fastest (src/crewbest.js). A trail's key among friends: where it is and which, as two mountains have a "Green Trail" each
const crewKey = (r) => `${placeOf(r)}|${routeKey(r)}`;
const myBests = () => (ride && ride.frame ? ride.listed.map((r) => [r, bestOf(r)]).filter(([, b]) => b).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).map(([r, b]) => [crewKey(r), b.time]) : []);
const trailNames = () => new Map(ride && ride.frame ? ride.listed.map((r) => [crewKey(r), r.name || 'Trail']) : []);
const byCrewKey = (key) => (ride && ride.frame ? ride.listed.find((r) => crewKey(r) === key) : null);
function lineOf(key) { const r = byCrewKey(key), b = r && bestOf(r); return b ? { secs: b.time, ghost: b.ghost && b.ghost.length ? packGhost(ride.frame, b.ghost, b.look || '') : null } : null; }
// a friend's line came: ride against it. false: it can't be
function raceLine({ key, name, secs, ghost }) {
  const r = byCrewKey(key), g = r && unpackGhost(ride.frame, ghost); if (!g || !g.length) return false;
  if (openPanel) togglePanel(openPanel); $('result').classList.add('hide'); ride.nextRival = { route: r, ghost: g, time: secs, name }; teleportToRoute(r); return true;
}
// everybody in the race in the order they finish: who is still out there does the time they are on for
function raceOrder(run) {
  const g = together.crew && together.crew.group, friends = g && g.joined && g.key === routeKey(run.route) ? together.crew.standings().filter((x) => !x.you) : [];
  return inOrder([{ id: 'you', name: 'You', you: true, done: true, time: run.t }, ...friends.map((x) => ({ ...x, done: true })), ...run.race.map((w) => ({ id: w.id, name: w.name, bot: true, real: w.real, done: true, time: w.time }))]);
}
// the same trail the other way: a race, or you and the clock
$('resRace').onclick = () => { if (!ride || !ride.lastRun) return; if (stages.over) { const r = ride.lastRun.route, on = stages.crewed; $('result').classList.add('hide'); adBreak(() => { if (ride) stages.start(r, on); }); return; } settings.race = ride.lastRun.race && (settings.race === '1' || settings.race === '3') ? '0' : '1'; saveSettings(); renderRaceMode(); $('result').classList.add('hide'); const r = ride.lastRun.route; adBreak(() => { if (ride) teleportToRoute(r); }); };
const RACE_SAYS = ['You, the clock and your best line.', 'Five riders set off with you. Where others have been down the trail, up to four of them ride their own run again, from its leaderboard.', 'Three trails, one after the other, against five riders. The lowest total time wins.', `${FIELD.MASS.N} riders set off with you, and you start behind them all, up to ten of them real ones from the leaderboard. On trails shorter than ${FIELD.MASS.LEN} m there are five.`, 'Two to six of you on this one device, one after the other. The best time wins.'];
const renderRaceMode = () => { $('raceSay').textContent = RACE_SAYS[settings.race] || RACE_SAYS[0]; $('raceMode').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === settings.race)); };
$('raceMode').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; settings.race = b.dataset.v; saveSettings(); renderRaceMode(); };
renderRaceMode();
// leaving the result card is the natural break for a portal's ad (never mid-run)
$('resAgain').onclick = () => { $('result').classList.add('hide'); adBreak(() => { if (ride && ride.lastRun) teleportToRoute(ride.lastRun.route); }); };
$('resClose').onclick = () => { $('result').classList.add('hide'); adBreak(() => {}); };

// ---------- lifts ----------
function liftEnds(l) {
  const a = l.pts[0], b = l.pts[l.pts.length - 1];
  const ha = world.ground(a.x, a.z), hb = world.ground(b.x, b.z);
  return ha <= hb ? { bottom: a, top: b, rev: false } : { bottom: b, top: a, rev: true };
}
function nearLiftBottom() {
  if (!ride || !ride.lifts) return null;
  let best = null, bd = 30;
  for (const l of ride.lifts) {
    if (!l.rideable) continue;
    const e = liftEnds(l), d = Math.hypot(bike.p.x - e.bottom.x, bike.p.z - e.bottom.z);
    if (d < bd) { bd = d; best = l; }
  }
  return best;
}
// ---------- full-screen trail map ----------
// A tap goes there. On a trail or a lift it asks first: from its start, or from the point you tapped
const tmap = new TrailMap($('tmap'), $('tmapC'), { onPick: (sel, at) => {
  $('tmap').classList.remove('past');
  if (!sel) { $('tmPick').classList.add('hide'); hopFromMap(at.x, at.z); return; }
  const it = sel.item, lift = sel.kind === 'lift';
  $('tmIcon').innerHTML = lift ? '<span class="dif lift"></span>' : difIcon(it.diff, it.diffEst);
  $('tmName').textContent = it.name || (lift ? 'Lift' : 'Trail');
  $('tmMeta').textContent = lift ? `${fmtLen(it.len)} lift · ride it up` : `${fmtLen(it.len)} · ↓${fmtAlt(it.drop || 0)} · ${fmtAway(Math.hypot(it.pts[0].x - bike.p.x, it.pts[0].z - bike.p.z))}${it.diffEst ? ' · rated by slope' : ''}`;
  $('tmRide').textContent = lift ? 'Take this lift' : 'Ride it';
  $('tmRide').onclick = () => { toggleMap(); if (lift) goToLift(it); else rideTrail(it); };
  $('tmHop').onclick = () => hopFromMap(at.x, at.z);
  const W = $('tmWatch'), key = it.pts && it; W.classList.add('hide'); W.of = key;   // the fastest on the leaderboard, if somebody is, to watch
  if (!lift && board.enabled()) board.top(placeOf(it), routeKey(it), 1).then(([x]) => { if (!x || W.of !== key || !x.id) return; $('tmMeta').textContent += ` · ${x.rider} holds the record, ${fmtTime(x.secs)}`; W.classList.remove('hide'); W.onclick = () => watchRun(it, x, W); }).catch(() => {});
  drawnCard(it); $('tmSpot').classList.toggle('hide', !together.on); $('tmSpot').onclick = () => markOnMap(at.x, at.z);
  $('tmPick').classList.remove('hide');
}, onHold: (at) => markOnMap(at.x, at.z) });
// a spot on the map, held or picked: marked for everybody riding with you
function markOnMap(x, z) { if (together.pointOut({ x, z })) { $('tmPick').classList.add('hide'); tmap.others = mapDots(); tmap.draw(); } }
function toggleMap() {
  if (!ride || mode !== 'ride') return;
  if (tmap.isOpen) { tmap.close(); return; }
  if (openPanel) togglePanel(openPanel);
  $('tmPick').classList.add('hide'); $('tmap').classList.remove('past');
  tmap.open({ ridden, others: mapDots(), routes: ride.listed, lifts: ride.lifts || [], trails: world.trails, bike, run: ride.run, frame: ride.frame, imagery: world.fun ? null : IMAGERY[settings.imagery] || IMAGERY.esri, baked: world.baked, peaks: peakLabels.peaks, fmtAlt, imperial: settings.units === 'imperial', limit: MAP_R, rails: (world.rail && world.rail.lines) || [], drops: world.knownDrops(), views: mapViews(), height: (x, z) => (world.terrain.has(x, z) ? world.ground(x, z) : NaN) });
}
$('mini').onclick = toggleMap;
$('tmClose').onclick = toggleMap;
const maker = new Maker({ map: tmap, say: tell, words: (t) => wordsIn(t, settings.units === 'imperial'), fmtLen, fmtAlt, frame: () => ride && ride.frame, names: () => (ride ? ride.drawn.map((t) => t.name) : []),
  at: () => ({ height: (x, z) => (world.terrain.has(x, z) ? world.ground(x, z) : NaN), house: (x, z) => !!(world.buildings.index && world.buildings.index.at(x, z)), wet: (x, z) => world.water.wet(x, z), edge: MAP_R,
    creek: (x, z) => !!world.water.creeks.near(x, z, 3), other: (x, z, r, not) => !!world.index.nearest(x, z, r, (o) => o.kind !== 'run' && o.id !== `way/${not}`) }),
  // was: the trail this one takes the place of, when it is one of yours that you changed
  build: (t, was) => { if (was && sketches.has(was)) { sketches.drop(was); ride.drawn = ride.drawn.filter((o) => o.id !== was); } ride.drawn = ride.drawn.filter((o) => o.id !== t.id); sketches.add(t); account.sync(false); closeOver(); layDrawn(t.code, (r) => { rideTrail(r); pop('Trail built', esc(t.name), 'best'); }); } });
// a friend in your crew draws at this moment: you see it on the map and can join in (src/planning.js)
const planning = new Planning({ maker, map: tmap, toast, crew: () => { const c = together.crew; return c && c.crew && c.peers.size ? c : null; }, frame: () => ride && ride.frame, here: (pts) => !!ride && hereOf([{ pts }], ride.place.lat, ride.place.lon).length > 0,
  color: (id) => { const p = together.crew && together.crew.peers.get(id); return COLORS.jersey[p && p.jersey] || '#1f6feb'; }, has: (id) => !!id && ride.drawn.some((t) => t.id === id), build: (t, was) => maker.o.build(t, was) });
maker.onBuild = (t) => planning.leave(t.code);
const drawOne = () => { $('tmPick').classList.add('hide'); if (!planning.resume()) maker.open(); planning.fresh(); };
$('tmDraw').onclick = drawOne; $('trailDraw').onclick = () => { toggleMap(); drawOne(); };

function goToLift(l) {
  closeReplay();
  const e = liftEnds(l);
  placeBike(world, bike, e.bottom.x + 4, e.bottom.z + 4, 0);
  recorder.cut(true);
  camInit = true;
  waitForGround(() => { placeBike(world, bike, e.bottom.x + 4, e.bottom.z + 4, 0); rideLift(l); });
}
function rideLift(l = nearLiftBottom(), friend) {
  if (!l || !ride || ride.lift || bike.crashed) return;
  const e = liftEnds(l);
  const pts = (e.rev ? l.pts.slice().reverse() : l.pts).map((p) => ({ x: p.x, z: p.z }));
  const speed = rideSpeed(l.len), on = world.liftLines.board(l.id, speed, lookOf(settings).jersey, friend), from = on && on.friend ? on.d : 0;
  ride.lift = { l, pts, d: from, at: performance.now(), len: l.len, speed, on };
  dropRun();
  toast(`${l.name}: riding up${from ? ` with ${together.nameOf(on.friend)}` : ''}. Drag to look around.`, 3000);
  liftLook.reset(); liftHud(l);
}
// E, or the button at the bottom: on at the bottom station, and on the way up straight to the top
// (a double tap gets you on, not off again: by the clock on the wall, as the game's own runs slow when frames do)
function liftKey() { if (!ride || !ride.lift) rideLift(); else if (performance.now() - ride.lift.at > 400) ride.lift.skip = true; }
const promptKey = () => { const s = ride && !ride.lift && sideNow; if (s) { sideNow = null; s.go(); } else liftKey(); };
const offLift = () => { if (ride && ride.lift) { ride.lift = null; world.liftLines.leave(); } };   // taken somewhere else on the way up
const liftLook = new LookRound();
// the prompt: at the bottom station it offers the ride, on the way up the skip. Phones put the bike's buttons away meanwhile.
function liftHud(l, on = !!ride.lift) {
  document.body.classList.toggle('lifting', on); $('prompt').classList.toggle('hide', !l); if (!l) return;
  const pal = on ? ride.lift.on && ride.lift.on.friend : (world.liftLines.near(l.id) || {}).id, name = pal && together.nameOf(pal), text = !pal ? l.name : on ? `Riding up with ${name}` : `${l.name} with ${name}`;
  if ($('promptText').textContent !== text) $('promptText').textContent = text;
  if ($('promptDo').textContent !== (on ? 'Skip to top' : 'Ride lift')) $('promptDo').textContent = on ? 'Skip to top' : 'Ride lift';
}
function liftStep(dt) {
  const L = ride.lift;
  const on = L.on && world.liftLines.me === L.on, seat = on ? world.liftLines.ride(dt) : null; if (L.on && !seat) L.skip = true;
  L.d += on ? L.on.by : dt * L.speed; bike.speed = 0;
  let d = L.d, i = 1;
  for (; i < L.pts.length; i++) { const s = Math.hypot(L.pts[i].x - L.pts[i - 1].x, L.pts[i].z - L.pts[i - 1].z); if (d <= s) break; d -= s; }
  if (i >= L.pts.length || L.d >= L.len || L.skip) {
    // off at the top, facing downhill
    const top = L.pts[L.pts.length - 1], prev = L.pts[L.pts.length - 2];
    const dx = top.x - prev.x, dz = top.z - prev.z, Ld = Math.hypot(dx, dz) || 1;
    const x = top.x + (dx / Ld) * 12, z = top.z + (dz / Ld) * 12;
    const n = world.normal(x, z);
    placeBike(world, bike, x, z, Math.hypot(n.x, n.z) > 0.05 ? Math.atan2(n.x, n.z) + Math.PI : Math.atan2(-dx, -dz));
    ride.lift = null; world.liftLines.leave(); camInit = true; ride.prevY = null; recorder.cut(true);
    award(progress.lift());
    toast(tell('liftTop'), 3500);
    return;
  }
  bike.v = { x: 0, y: 0, z: 0 }; bike.pitch = 0; bike.lean = 0; L.kind = seat && seat.kind;
  if (seat) { bike.p = { x: seat.x, y: seat.y - HANG, z: seat.z }; bike.yaw = Math.atan2(-seat.dx, -seat.dz); return; }
  // (the far end of a very long lift isn't in yet, so it doesn't stand: up along the map's line)
  const a = L.pts[i - 1], b = L.pts[i], s = Math.hypot(b.x - a.x, b.z - a.z) || 1, t = d / s;
  const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
  bike.p = { x, y: world.ground(x, z) + 7.2, z };
  bike.yaw = Math.atan2(-(b.x - a.x), -(b.z - a.z));
}
// on a lift you sit on the chair (or in the cabin: src/lifts.js draws you) and the bike hangs beside it by its front wheel
function hangBike(kind) { if (world.liftLines.me) world.liftLines.me.eyes = camMode === 1; hang(rider.userData, kind); }
$('promptGo').onclick = () => promptKey();

// ---------- HUD ----------
const fold = new HudFold();   // phones: the buttons fold away while you ride
function drawFold() { $('hudTR').classList.toggle('fold', fold.folded); $('hudTR').classList.toggle('deaf', fold.deaf); $('hudMore').classList.toggle('hide', !fold.folded); }
$('hudMore').onclick = () => { fold.open(); drawFold(); };
$('hudTR').addEventListener('click', () => fold.touched());
let toastT = 0;
function toast(t, ms = 2500) { const el = $('toast'); el.textContent = t; el.classList.remove('hide'); el.style.opacity = 1; clearTimeout(toastT); toastT = setTimeout(hideToast, ms); }
function hideToast() { $('toast').style.opacity = 0; setTimeout(() => $('toast').style.opacity === '0' && $('toast').classList.add('hide'), 300); }
// a word at the top lies under the clock and the race's places, never over them; whichever of them comes, grows or goes
const wordsUnder = () => { const r = $('runBox').getBoundingClientRect(); for (const id of ['toast', 'groupBanner', 'stageBar']) { const el = $(id); if (el.classList.contains('hide')) continue; el.style.top = ''; if (!r.height) continue; const q = el.getBoundingClientRect(); if (q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top) el.style.top = `${Math.round(r.bottom + 8)}px`; } };
if (globalThis.ResizeObserver) { const RO = new ResizeObserver(wordsUnder); for (const id of ['runBox', 'toast', 'groupBanner', 'stageBar']) RO.observe($(id)); }
let popT = 0;
function pop(title, sub, cls = '') {
  const el = $('pop'); el.className = `on ${cls}`; el.querySelector('h3').textContent = title; el.querySelector('div').innerHTML = sub || '';
  clearTimeout(popT); popT = setTimeout(() => { el.className = cls; }, 1800);
}
let chipKey = '';
function updateTrailChip() {
  let name = 'Freeride', d = -2;
  if (ride && ride.lift) { name = ride.lift.l.name; d = -3; }
  else if (ride && ride.run) { name = ride.run.route.name; d = ride.run.route.diff; }
  else if (world) {
    const s = world.surface(bike.p.x, bike.p.z);
    if (s.onTrail && s.trail) { name = s.trail.name || ({ mtb: 'Bike trail', path: 'Path', track: 'Fire road' })[s.trail.kind] || 'Trail'; d = s.trail.diff; }
  }
  const key = name + d; if (key === chipKey) return; chipKey = key;
  $('trailName').innerHTML = `${d === -3 ? '<span class="dif lift"></span>' : d === -2 ? '' : difIcon(d)}<span>${esc(name)}</span>`;
}

// ---------- minimap ----------
const mini = $('miniC'), mg = mini.getContext('2d');
let miniT = 0;
const SEEN = [];
function drawMini() {
  const W = mini.width, R = W / 2, scale = 0.55;   // px per metre (in canvas px)
  mg.clearRect(0, 0, W, W);
  mg.save();
  mg.beginPath(); mg.arc(R, R, R, 0, Math.PI * 2); mg.clip();
  mg.fillStyle = 'rgba(8,14,12,.55)'; mg.fillRect(0, 0, W, W);
  const up = pictured(); mg.translate(R, R); mg.rotate(up); mg.scale(scale, scale); mg.translate(-bike.p.x, -bike.p.z);
  const range = R / scale + 30;
  const cols = { mtb: null, path: 'rgba(214,190,160,.55)', track: 'rgba(200,200,200,.4)', run: 'rgba(255,255,255,.22)' };
  // (only the stretches inside the circle: src/trails.js; dash: the dashes go on from where the line got to, so they stand still on the map)
  const line = (pts, dash = false) => { stretchesNear(pts, bike.p.x, bike.p.z, range, SEEN); for (let k = 0; k < SEEN.length; k += 2) { if (dash) mg.lineDashOffset = alongAt(pts, SEEN[k]); mg.beginPath(); for (let i = SEEN[k]; i <= SEEN[k + 1]; i++) mg.lineTo(pts[i].x, pts[i].z); mg.stroke(); } };
  for (const t of world.trails) {
    mg.strokeStyle = t.kind === 'mtb' ? (t.diff >= 0 ? (t.diff >= 2 ? (t.diff === 4 ? '#ff7a2f' : '#f2efe8') : DIFF[t.diff].color) : '#d9b38c') : cols[t.kind];
    mg.lineWidth = (t.kind === 'mtb' ? 3.2 : t.kind === 'run' ? 6 : 2) / scale;
    const dash = t.kind === 'mtb' && t.diff >= 2 && t.diff < 4; mg.setLineDash(dash ? [7 / scale, 4 / scale] : []);
    line(t.pts, dash);
  }
  mg.setLineDash([]); mg.lineDashOffset = 0;
  mg.strokeStyle = '#cfd6dd'; mg.lineWidth = 1.6 / scale;
  for (const l of world.lifts) line(l.pts);
  if (ride.run) { mg.strokeStyle = '#ffb347'; mg.lineWidth = 5 / scale; mg.globalAlpha = 0.7; line(ride.run.route.pts); mg.globalAlpha = 1; }
  if (!replay && field.on) for (const d of field.dots()) { mg.fillStyle = '#ffd35c'; mg.beginPath(); mg.arc(d.x, d.z, 4.5 / scale, 0, 7); mg.fill(); }
  for (const o of mapViews()) { const u = 1 / scale; mg.save(); mg.translate(o.x, o.z); mg.rotate(-up); eyeMark(mg, u * 9, o.found); mg.restore(); }
  for (const d of together.dots()) { mg.fillStyle = d.color; mg.strokeStyle = '#fff'; mg.lineWidth = 2 / scale; mg.beginPath(); if (d.mark) { const r = 9 / scale; mg.moveTo(d.x, d.z - r); mg.lineTo(d.x + r, d.z); mg.lineTo(d.x, d.z + r); mg.lineTo(d.x - r, d.z); mg.closePath(); } else mg.arc(d.x, d.z, 6 / scale, 0, 7); mg.fill(); mg.stroke(); }
  mg.restore();
  // rider arrow: up, but for a skid or a spin
  mg.translate(R, R); mg.rotate(up - bike.yaw); mg.translate(-R, -R);
  mg.fillStyle = '#ff7a2f'; mg.strokeStyle = '#0c1411'; mg.lineWidth = 3;
  mg.beginPath(); mg.moveTo(R, R - 14); mg.lineTo(R + 10, R + 11); mg.lineTo(R, R + 5); mg.lineTo(R - 10, R + 11); mg.closePath(); mg.stroke(); mg.fill(); mg.setTransform(1, 0, 0, 1, 0, 0);
}

// ---------- tutorial ----------
let tut = null;
if (!isTouch) mine.ask().then((n) => { if (n) keysSaid(); });   // (the names of the keys on this keyboard)
function startTutorial() { tut = new Tutorial(isTouch); showTut(); }
function showTut() {
  document.querySelectorAll('.tut-hi').forEach((b) => b.classList.remove('tut-hi'));
  if (!tut || tut.done) { $('tut').classList.add('hide'); if (tut && tut.done) { settings.tutDone = '1'; saveSettings(); } return; }
  $('tut').classList.remove('hide');
  $('tutN').textContent = `${tut.progress.at + 1}/${tut.progress.of}`;
  $('tutT').innerHTML = worded(tut.step, isTouch);
  if (isTouch) for (const k of tut.step.pads) ({ stick: $('stick'), hop: $('bHop'), brake: $('bBrake') })[k]?.classList.add('tut-hi');
}
function tutEvent(ev) { if (tut && tut.event(ev)) { sound.chime(true); showTut(); } }
$('tutSkip').onclick = () => { tut = null; settings.tutDone = '1'; saveSettings(); showTut(); };

// ---------- camera ----------
let camInit = true, camMode = 0;
const _lk = new THREE.Vector3();
function cycleCam() { camMode = (camMode + 1) % 3; camInit = true; toast(['Chase camera', 'Helmet camera', 'Trailside camera'][camMode], 1200); }
$('bCam').onclick = cycleCam;
let trailside = null;
const CAM_HEIGHT = { low: { up: 1.9, back: 4.4, ahead: 5, lookY: 0.7 }, mid: { up: 2.7, back: 5.0, ahead: 8, lookY: 0.4 }, high: { up: 3.7, back: 5.6, ahead: 10, lookY: 0.1 } };
const rig = new ChaseRig(), helm = new HelmetRig();
const { blocked, clearSight } = lineOfSight({ height: (x, z) => world.height(x, z), treeBlock: (x, y, z) => world.sightBlock(x, y, z) });
// the way the picture looks: what goes by it (the little map, how the eyes adjust) keeps still through a 360, as the chase camera does
const pictured = () => (camMode === 0 && rig.view && !camInit && !ride.lift && !together.watchTarget() ? rig.dirAng : bike.yaw);
const camEnv = { height: (x, z) => world.height(x, z), ceiling: (x, z) => world.bridges.ceiling(x, z), clearSight, blocked };
function updateCamera(dt) {
  // watching another rider (Riders panel → Watch): the same cameras follow them instead of you
  const w = together.watchTarget(), b = w || bike, f = forwardOf(b.yaw);
  const cut = camInit; if (camInit && camMode !== 2) { rig.reset(); helm.reset(); camInit = false; }
  const target = new THREE.Vector3(b.p.x, b.p.y + 1.0, b.p.z);
  if (camMode === 1 && !w) {
    // helmet cam
    const head = new THREE.Vector3();
    rider.userData.head.getWorldPosition(head);
    const lens = helmLens(innerWidth / innerHeight, baseFov(innerWidth / innerHeight));
    S.camera.position.copy(head).add(new THREE.Vector3(-f.x * lens.back, lens.up, -f.z * lens.back));
    S.camera.rotation.order = 'YXZ';
    const hv = helm.update(dt, b.pitch * 0.8 - lens.down - (pose.suspF + pose.suspR) * 0.6, -b.lean * 0.5);
    liftLook.tick(dt, !ride.lift);
    S.camera.rotation.set(hv.pitch + liftLook.pitch, b.yaw - pose.look * 0.8 - liftLook.yaw, hv.roll);
    if (S.camera.fov !== lens.fov) { S.camera.fov = lens.fov; S.camera.updateProjectionMatrix(); }
    return;
  }
  if (camMode === 2) {
    // trailside: a fixed spot ahead, re-placed when the rider passes it
    if (!trailside || camInit || Math.hypot(trailside.x - b.p.x, trailside.z - b.p.z) > 45) {
      const sv = Math.hypot(b.v.x, b.v.z) > 2 ? { x: b.v.x / Math.hypot(b.v.x, b.v.z), z: b.v.z / Math.hypot(b.v.x, b.v.z) } : f;
      const x = b.p.x + sv.x * 22 + sv.z * 6, z = b.p.z + sv.z * 22 - sv.x * 6;
      trailside = { x, z, y: world.height(x, z) + 1.6 };
      camInit = false;
    }
    const at = new THREE.Vector3(trailside.x, trailside.y, trailside.z);
    clearSight(target, at);
    S.camera.position.copy(at);
    S.camera.lookAt(target);
    return;
  }
  const L = w ? w.lift : ride.lift;
  if (L && L.kind) {
    // on a lift: hung on the same rope, behind you and a little outside, clear of the towers
    const k = L.look ? Math.min(1, dt * 3) : 1, big = (L.kind === 'chair' ? 1 : L.kind === 'cabin' ? 1.3 : 2.2) * (innerWidth < innerHeight ? 1.3 : 1); L.look ||= { x: f.x, z: f.z };
    L.look.x += (f.x - L.look.x) * k; L.look.z += (f.z - L.look.z) * k; const n = Math.hypot(L.look.x, L.look.z) || 1, fx = L.look.x / n, fz = L.look.z / n;
    liftLook.tick(dt); const c = Math.cos(liftLook.yaw), s = Math.sin(liftLook.yaw), dx = fx * c + fz * s, dz = fz * c - fx * s, x = b.p.x - dx * 4.7 * big - dz * 1.1, z = b.p.z - dz * 4.7 * big + dx * 1.1;
    S.camera.position.set(x, Math.max(b.p.y + (2.3 + liftLook.pitch * 4.5) * big, world.ground(x, z) + 0.8 || 0), z);
    S.camera.lookAt(b.p.x + dx * 3 - dz * 0.25, b.p.y + 1.3, b.p.z + dz * 3 + dx * 0.25); camInit = true;
    const fov = baseFov(innerWidth / innerHeight); if (S.camera.fov !== fov) { S.camera.fov = fov; S.camera.updateProjectionMatrix(); }
    return;
  }
  // chase cam: behind the direction of travel, a little above, on the smoothed rig (src/camrig.js)
  const hs = Math.hypot(b.v.x, b.v.z);
  const H = CAM_HEIGHT[settings.cam] || CAM_HEIGHT.mid;
  // in a crash, frame the rider tumbling away as well as the bike
  const T = !w && b.crashed && tumble ? heart(tumble.p, tumble.o) : null, P = T && { x: T.x, y: T.y - 0.5, z: T.z }, spread = T ? Math.min(6, T.apart * 0.5) : 0;
  world.level(b.p.y); const v = rig.update(dt, { p: b.p, v: b.v, yaw: b.yaw, grounded: b.grounded, airT: b.air ? b.air.t : 0, crashed: b.crashed > 0, yawRate: b.yawRate, lean: b.lean, P, spread, H }, camEnv);
  // trail chatter: a gentle shake from the suspension that moves the eye and the look point together (the
  // view's angle never jitters); slow enough to read at any frame rate
  const now = performance.now() / 1000;
  const shake = b.grounded && !b.crashed ? Math.min(0.02, hs * 0.0014) * (0.25 + (b.rough || 0)) : 0;
  const sx = shake * (Math.sin(now * 7.1) * 0.6 + Math.sin(now * 11.3 + 1.3) * 0.4), sy = shake * (Math.sin(now * 8.9 + 0.7) * 0.6 + Math.sin(now * 12.7) * 0.4) + Math.min(0.02, Math.abs(b.suspVF || 0) * 0.002);
  S.camera.position.set(v.eye.x + sx, v.eye.y + sy, v.eye.z);
  _lk.set(v.look.x + sx, v.look.y + sy, v.look.z);
  // looking round as you ride: the camera and what it looks at swing round you, over the ground
  liftLook.tick(dt, true); if (!w && (liftLook.yaw || liftLook.pitch)) {
    const c = Math.cos(liftLook.yaw), n = Math.sin(liftLook.yaw), round = (o) => { const x = o.x - b.p.x, z = o.z - b.p.z; o.x = b.p.x + x * c + z * n; o.z = b.p.z + z * c - x * n; }; round(S.camera.position); round(_lk);
    const g = world.ground(S.camera.position.x, S.camera.position.z); S.camera.position.y = Math.max(S.camera.position.y + liftLook.pitch * 4.5, (Number.isFinite(g) ? g : b.p.y) + 0.8);
  }
  S.camera.lookAt(_lk);
  if (v.roll) S.camera.rotateZ(v.roll);
  // a wider view as speed builds
  const fov = baseFov(innerWidth / innerHeight) + Math.min(8, Math.max(0, hs - 6) * 0.5);
  if (Math.abs(S.camera.fov - fov) > 0.1) { S.camera.fov += (fov - S.camera.fov) * (cut ? 1 : Math.min(1, dt * 3)); S.camera.updateProjectionMatrix(); }
}

// ---------- replay and photo mode ----------
// The game records your riding (src/replay.js): V (or the replay button) plays back the last 30 seconds,
// or your whole run from its result card, with slow motion, cinematic cameras, a free camera you drag
// around, and photos of any moment with an optional caption.
const recorder = new Recorder({ hz: 30, keep: 600 });
// and of whoever rides near you (src/company.js): a replay shows them where they were, and can follow one of them
const company = new Company();
const QUIET = { speed: 0, grounded: true, crashed: 0, skid: 0, onTrail: true };
let replay = null;
const rec = {}, airborne = new Airborne();
function recState() {
  const b = bike;
  rec.x = b.p.x; rec.y = b.p.y; rec.z = b.p.z; rec.yaw = drawYaw(b); rec.pitch = drawPitch(b); rec.lean = b.lean; rec.steer = b.steer; rec.susp = b.susp;
  rec.crouch = Math.max(b.charge, b.grounded ? pose.absorb : 0.25); rec.wheel = b.wheel; rec.crank = ride.crank || 0; rec.crash = b.crashed > 0 ? 1 : 0; rec.spin = b.crashSpin;
  rec.speed = b.speed; rec.skid = b.skid; rec.brk = b.brakeOn || 0; rec.fwd = b.up > 0 ? 0 : inp.lean;
  if (b.crashed && !tumble) startTumble(b);
  rec.fall = b.crashed && tumble ? tumble.id : 0; rec.ft = rec.fall ? tumble.t : 0;
  rec.sf = pose.suspF; rec.sr = pose.suspR; rec.da = pose.steerAngle; rec.stance = pose.stance; rec.look = pose.look; rec.stand = pose.stand; rec.up = b.up; rec.air = airborne.k; rec.ref = airborne.ref; rec.roll = airborne.roll; for (const k of STYLE_KEYS) rec[k] = b.sty[k];
  return rec;
}
function openReplay(ofRun) {
  if (!ride || mode !== 'ride' || replay || !bike) return;
  if (ride.lift) { toast('Replays open once you are off the lift.'); return; }
  if (ride.hold) { toast('Wait for the trail to load.'); return; }
  const lr = ride.lastRun, run = ofRun === true && lr && lr.clip && lr.clip.length > 1 ? lr : null, seen = ofRun && ofRun.watch ? ofRun : null;   // (seen: somebody else's run, watchRun)
  const clip = seen ? seen.clip : run ? run.clip : recorder.recent(30);
  if (clip.length < 2) { toast('Ride a little first: the replay keeps your last 30 seconds.'); return; }
  if (tmap.isOpen) toggleMap();
  if (openPanel) togglePanel(openPanel);
  const from = run ? 0 : recorder.t - clip.duration;
  replay = { clip, run: seen ? seen.run : run, seen, solo: !!seen && seen.solo, waits: seen ? performance.now() : 0, company: seen ? seen.company : run ? run.company || [] : company.clip(from, recorder.t), who: seen ? seen.who : null, past: [], on: null, player: new Player(clip), cam: 'auto', free: { yaw: 0, pitch: 0.35, dist: 6 }, f: clip.sample(0), resOpen: !$('result').classList.contains('hide'), shoot: false, shotOpen: false, uiT: 1, raceAt: seen ? null : field.on ? (run ? (run.race && run.race === field.who ? 0 : null) : ride.run && ride.run.race && ride.run.recFrom != null ? recorder.t - clip.duration - ride.run.recFrom : null) : null };
  keys.clear(); for (const k of Object.keys(touch)) touch[k] = typeof touch[k] === 'number' ? 0 : false;
  needFilm(); document.querySelectorAll('#touch .on').forEach((b) => b.classList.remove('on')); $('knob').style.transform = '';
  for (const id of ['result', 'hud', 'touch', 'tut', 'count']) $(id).classList.add('hide');
  ghostModel.visible = false; tracks.lift(); lineAhead.hide();
  $('rpKind').textContent = seen ? seen.kind || 'Leaderboard run' : run ? 'Run replay' : 'Instant replay';
  $('rpLabel').textContent = seen ? seen.label : run ? `${run.route.name || 'Trail'} · ${fmtTime(run.time)}` : `${ride.place.name} · last ${Math.max(1, Math.round(clip.duration))} s`;
  replay.marks = marksOf({ marks: [...clip.marks, ...replay.company.flatMap((c) => c.marks.filter((m) => m.t >= 0 && m.t <= clip.duration + 0.1))] }); replay.going = null; replayAt();
  $('rpWho').innerHTML = replay.company.length && !replay.solo ? [{ id: '', name: 'You', color: settings.jersey }, ...replay.company.map((c) => ({ id: c.id, name: c.who.name, color: c.who.jersey }))].map((w) => `<button data-who="${esc(w.id)}" title="${w.id ? `Follow ${esc(w.name)}` : 'Follow yourself'}"><i style="background:${COLORS.jersey[w.color] || '#1f6feb'}"></i>${esc(w.name)}</button>`).join('') : '';
  $('rpMarks').innerHTML = replay.marks.map((m, i) => `<button data-i="${i}"${m.best ? ' class="best"' : ''} title="Watch it again, slowly"><small>${m.best ? '★ ' : ''}${fmtClock(m.t).replace(/\.\d$/, '')}</small>${m.name ? `${esc(m.name)}: ` : ''}${esc(m.words)}</button>`).join(''); $('rpStrip').scrollLeft = 0;
  $('rpSeek').max = clip.duration; $('rpSeek').step = 'any';
  $('rpUnit').textContent = settings.units === 'imperial' ? 'MPH' : 'KM/H';
  $('replay').classList.remove('hide', 'shooting');
  renderReplay();
}
function closeReplay() {
  if (!replay) return;
  const r = replay;
  closeShot(); if (r.filming) closeFilm();   // (one being made is stopped first, then its panel closes)
  replay = null; together.endPast(); raisePicture(0); if (rider) rider.visible = true; if (r.waits) hideToast();
  $('replay').classList.add('hide');
  $('hud').classList.remove('hide'); $('touch').classList.toggle('hide', !isTouch);
  if (r.resOpen) $('result').classList.remove('hide');
  if (tut && !tut.done) $('tut').classList.remove('hide');
  if (ride && ride.count > 0) $('count').classList.remove('hide');
  keys.clear(); camInit = true; chipKey = '';
  S.camera.fov = baseFov(innerWidth / innerHeight); S.camera.updateProjectionMatrix();
  if (ride && !ride.hold && bike && !world.readyAround(bike.p.x, bike.p.z, 0)) waitForGround(() => {});   // (it was of somewhere else on the mountain: the ground under you is on its way back)
}
// Esc: the photo first, then the replay
function replayBack() { if (replay && replay.shotOpen) closeShot(); else closeReplay(); }
function replayToggle() { if (replay) { replay.player.toggle(); renderReplay(); } }
function replaySeek(t) { if (!replay) return; replay.player.seek(t); replayAt(); renderReplay(); }
// where you and everyone with you were at the replay's moment. on: whom it follows, with their clip and the time in it: you, unless you chose one of them and they were there
function replayAt() {
  const r = replay, t = r.player.t; if (r.over) r.over.near(t, 5); r.f = r.clip.sample(t); r.past = [];
  for (const c of r.company) { const f = c.at(t); if (f) r.past.push({ id: c.id, who: c.who, f, clip: c.clip, t: t - c.off, me: c.id === r.who, away: Math.hypot(f.x - r.f.x, f.z - r.f.z) }); }
  r.on = r.past.find((p) => p.me) || { id: null, f: r.f, clip: r.clip, t, who: null };
}
// follow one of them (null: yourself), from the moment nearest to this one at which they were there
function replayWho(id) {
  const r = replay; if (!r || r.shotOpen) return; const c = r.company.find((x) => x.id === id); r.who = c ? c.id : null; r.going = null;
  if (c) { const t = c.nearest(r.player.t, r.clip.duration); if (t != null && t !== r.player.t) r.player.seek(t); }
  replayAt(); toast(c ? `Following ${c.who.name}` : 'Following you', 1000); renderReplay();
}
// one of your tricks again, slowly and from the side; after it the replay goes on as it was, unless you have changed something meanwhile
function replayMark(i) {
  const r = replay, m = r && r.marks[i]; if (!m || r.shotOpen) return;
  const was = r.going ? r.going.was : { speed: r.player.speed, cam: r.cam, who: r.who }; r.player.seek(m.at); r.who = m.id || null; r.player.setSpeed(0.5); r.player.playing = true; if (r.cam === 'auto') r.cam = 'side';
  r.going = { until: m.t + MARKS.AFTER, was, speed: 0.5, cam: r.cam, from: m.at, who: r.who }; replayAt(); renderReplay();
}
function setReplayCam(c) {
  if (!replay || !CAMS.includes(c)) return;
  if (c === 'free' && replay.cam !== 'free') {
    // the free camera starts where the camera is now, orbiting the rider
    const p = S.camera.position, f = replay.on.f, dx = p.x - f.x, dy = p.y - (f.y + 1), dz = p.z - f.z, d = Math.hypot(dx, dy, dz) || 6;
    replay.free = { yaw: Math.atan2(dx, dz), pitch: Math.asin(Math.max(-1, Math.min(1, dy / d))), dist: Math.max(2, Math.min(30, d)) };
  }
  replay.cam = c;
  if (c !== 'free') toast(`${CAM_NAME[c]} camera`, 1000);
  renderReplay();
}
function stepReplay(dt) {
  const r = replay;
  if (film) { r.player.playing = film.wait <= 0; r.player.speed = 1; r.player.t = film.line.at[film.i]; replayAt(); return; }
  if (r.waits) { const f = r.on.f; if (world.readyAround(f.x, f.z, 0) || performance.now() - r.waits > WATCH.WAIT) { r.waits = 0; hideToast(); } else dt = 0; }
  if (!r.scrub) r.player.tick(dt);
  const g = r.going; if (g && (r.player.t > g.until || r.player.t < g.from || r.player.ended)) { if (r.player.speed === g.speed) r.player.setSpeed(g.was.speed); if (r.cam === g.cam) r.cam = g.was.cam; if (r.who === g.who) r.who = g.was.who; r.going = null; }
  replayAt();
}
// the trick being done, or just landed, by whomever it follows
const replayMarkNow = (r) => markAt({ marks: r.on && r.on.id ? r.company.find((c) => c.id === r.on.id).marks : r.clip.marks }, r.player.t);
function renderReplay() {
  const r = replay; if (!r) return;
  const P = r.player, b = $('rpPlay');
  if (r.seen && r.seen.gap) { const text = r.seen.gap(P.t, !!r.who) || r.seen.kind || 'Leaderboard run'; if ($('rpKind').textContent !== text) $('rpKind').textContent = text; }
  b.classList.toggle('playing', P.playing); b.setAttribute('aria-label', P.playing ? 'Pause' : 'Play');
  if (!r.scrub) $('rpSeek').value = P.t;
  $('rpTime').textContent = `${fmtClock(P.t)} / ${fmtClock(P.duration)}`;
  $('rpSpeed').textContent = Math.round((r.on ? r.on.f.speed : 0) * (settings.units === 'imperial' ? 2.23694 : 3.6));
  document.querySelectorAll('#rpRate button').forEach((x) => x.classList.toggle('on', +x.dataset.v === P.speed));
  document.querySelectorAll('#rpCam button').forEach((x) => x.classList.toggle('on', x.dataset.v === r.cam));
  const said = r.shotOpen ? null : replayMarkNow(r), text = said ? `${esc(said.words)}<small>${said.secs.toFixed(1)} s · ${said.points.toLocaleString()} points</small>` : ''; if (text && r.said !== text) $('rpSaid').innerHTML = text; r.said = text; $('rpSaid').classList.toggle('on', !!text);
  document.querySelectorAll('#rpMarks button').forEach((x) => { const m = r.marks[+x.dataset.i]; x.classList.toggle('on', !!said && said.t === m.t && said.id === m.id); });
  document.querySelectorAll('#rpWho button').forEach((x) => { const on = x.dataset.who === ((r.on && r.on.id) || ''); x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
  $('rpHint').classList.toggle('hide', r.cam !== 'free' || r.shotOpen || !!text);
}
const seeAt = new THREE.Vector3(), eye = new Eye(), meter = new Meter(), landAt = (x, z) => { const c = world.coverAt(x, z), snow = WET[3]; if (!c) return snow > 0.9 ? snow : undefined; const y = 0.2126 * (c[0] / 255) ** 2.2 + 0.7152 * (c[1] / 255) ** 2.2 + 0.0722 * (c[2] / 255) ** 2.2; return y + (0.8 - y) * snow; }, eyeAt = (x, z) => { if (world.buildings.inside(x, z)) return null; const y = world.height(x, z), [sun, sky] = treeShade.at(x, y, z); return [sun * houseShade.at(x, y, z), sky]; };
const rpEye = new THREE.Vector3(), rpLook = new THREE.Vector3();
// The picture goes up by so many pixels, so that whom it is of stands in the middle of what the replay's bars leave free: on a phone held
// sideways they were behind them. (A new view each time: the far camera sees by that it has changed, src/scene.js.)
let raised = 0;
function raisePicture(px) {
  if (px === raised) return; raised = px; const W = innerWidth, H = innerHeight;
  S.camera.view = px ? { enabled: true, fullWidth: W, fullHeight: H, offsetX: 0, offsetY: px, width: W, height: H } : null; S.camera.updateProjectionMatrix();
}
// a rider as a frame of a recording has them; st: what is kept from frame to frame (how they stand on the trail, their foot down)
function poseThen(model, f, st, dt, sign = null) {
  world.level(f.y); model.position.set(f.x, f.y + world.sit(st, f.x, f.z, 0, f.yaw, f.y - world.height(f.x, f.z) > 0.3, dt), f.z); model.userData.seat = st.seat;
  model.rotation.order = 'YXZ';
  const fell = f.crash && falls.get(f.fall);
  st.foot ||= new FootDown(); st.foot.step(dt, { speed: f.speed, grounded: f.y - world.height(f.x, f.z) < 0.15, crashed: f.crash > 0 }, { x: f.x, y: model.position.y, z: f.z, yaw: f.yaw }, (x, z) => world.top(x, z));
  const turns = dt > 0 && st.crank != null ? (f.crank - st.crank) / dt : 0; st.crank = f.crank; const air = f.y - world.height(f.x, f.z) > 0.3;
  const sits = (st.posture ||= new Posture()).step(dt, { kind: model.userData.kind, speed: f.speed, pitch: air ? 0 : f.pitch, pedal: turns > 3, grounded: !air, crashed: f.crash > 0, busy: f.stand > 0.3 || f.stance > 0.6 || f.up > 0.05 || f.crouch > 0.3 });
  model.rotation.set(f.pitch, f.yaw, f.crash ? -1.3 * Math.min(1, f.spin) : -f.lean);
  const dab = (st.dab ||= new Dab()).step(dt, { speed: f.speed, lean: f.lean, skid: f.skid || 0, grounded: !air, crashed: f.crash > 0, free: !(Math.abs(f.up) > 0.05) });
  poseRider(model, { ...sits, foot: st.foot, dab, wheel: f.wheel, crank: f.crank, crouch: f.crouch, steer: f.steer, susp: f.susp, suspF: f.sf, suspR: f.sr, steerAngle: f.da, stance: f.stance, look: f.look, stand: f.stand, lean: f.lean, crashed: f.crash > 0, spin: f.spin, fwdLean: f.fwd, wind: f.speed, air: f.air, airRef: f.ref, airRoll: f.roll, up: f.up, style: f, sign });
  if (fell) poseFallen(model, trackAt(fell.track, f.ft), fell.o, f.ft, f.wheel);
}
function replayFrame(dt, now) {
  const r = replay, on = r.on, f = on.f, gone = r.player.playing ? dt * r.player.speed : 0;   // f: whom the camera follows
  together.update(dt, now, false); poseThen(rider, r.f, r, gone, r.group && r.group.hand(together.crew ? together.crew.me.id : 'me')); together.showPast(r.past, (m, f, id) => poseThen(m, f, (r.feet ||= new Map()).get(id) || r.feet.set(id, {}).get(id), gone, r.group && r.group.near(f) && r.group.hand(id)));
  if (r.player.playing && f.speed > 3) { const d = forwardOf(f.yaw); dust.ride(f.x, f.y, f.z, d.x, d.z, footing(f.x, f.z, { speed: f.speed, grounded: f.y - world.height(f.x, f.z) < 0.3, crashed: f.crash }), dt * r.player.speed); }
  dust.update(dt); tracks.update(dt);
  const fell = f.crash && falls.get(f.fall);
  setFirstPerson(rider, false);
  ghostModel.visible = false;
  rider.visible = !r.solo; if (r.player.playing) for (const p of [...(r.solo ? [] : [{ f: r.f, model: rider }]), ...r.past]) if (p.model && !(p.f.crash > 0)) breath(p.model, p.f.yaw, p.f.speed, gone); airs(dt);
  world.level(f.y); const k = r.group && r.cam === 'group' ? r.group.view() : (film && on.clip === film.clip ? FM.filmCam.bind(null, r.cam, film.shots) : camAt.bind(null, r.cam))(on.clip, on.t, (x, z) => world.height(x, z), r.free);
  rpEye.set(k.eye.x, k.eye.y, k.eye.z); rpLook.set(k.look.x, k.look.y, k.look.z);
  if (fell) {   // the recording knows where the bike came down; the camera goes along with the rider
    const h = heart(trackAt(fell.track, f.ft), fell.o, 0.85), q = Math.min(1, f.ft * 2.5), x = (h.x - f.x) * q, y = (h.y - f.y - 0.7) * q, z = (h.z - f.z) * q;
    rpEye.sub(rpLook).multiplyScalar(1 + 0.2 * q * Math.min(4, h.apart)); rpLook.x += x; rpLook.y += y; rpLook.z += z; rpEye.add(rpLook); rpEye.y = Math.max(rpEye.y, world.height(rpEye.x, rpEye.z) + 0.9);
  }
  if (k.kind !== 'free' && k.kind !== 'group' && !f.crash) clearSight(rpLook, rpEye);
  if (r.group && r.group.wait > 0 && --r.group.wait === 0) takePhoto();   // (a few pictures first: the grass and the leaves are laid out for where you look)
  S.camera.position.copy(rpEye); S.camera.lookAt(rpLook);
  const fov = baseFov(vw() / vh()) + (k.kind === 'drone' ? -6 : k.kind === 'trailside' ? -10 : 0);
  if (Math.abs(S.camera.fov - fov) > 0.05) { S.camera.fov = fov; S.camera.updateProjectionMatrix(); }
  r.lowT = (r.lowT || 0) - dt; if (r.lowT <= 0) { r.lowT = 0.5; const a = $('rpTop').getBoundingClientRect(), b = $('rpBar').getBoundingClientRect(); r.lift = b.height && !r.shotOpen ? liftOf(innerHeight, a.bottom, b.top) : 0; }
  raisePicture(r.shoot || film ? 0 : r.lift);
  r.uiT += dt;
  if (r.uiT > 0.066) { r.uiT = 0; renderReplay(); }
}
// photos: the next frame renders at photo size and is copied out right after it is drawn
function takePhoto() {
  if (!replay || replay.shotOpen) return;
  replay.wasPlaying = replay.player.playing; replay.player.playing = false;
  replay.shoot = true;
}
// who else can be made out in the picture: in front of the camera, inside its edges and near enough
const shotAt = new THREE.Vector3();
const inShot = (r) => r.past.filter((p) => { if (p.me) return false; const d = shotAt.set(p.f.x, p.f.y + 1, p.f.z).distanceTo(S.camera.position); shotAt.project(S.camera); return d < 45 && shotAt.z < 1 && Math.abs(shotAt.x) < 0.98 && Math.abs(shotAt.y) < 0.98; }).map((p) => p.who.name);
function capturePhoto() {
  const r = replay; r.shoot = false;
  const src = S.renderer.domElement, raw = document.createElement('canvas');
  raw.width = src.width; raw.height = src.height;
  raw.getContext('2d').drawImage(src, 0, 0);
  const run = r.run, f = r.on.f;
  r.photo = {
    raw, cap: settings.photoCap !== '0', name: photoName(ride.place.name, run ? run.route.name : '', new Date()),
    caption: photoCaption({ trail: run ? run.route.name : '', place: ride.place.name, speed: r.group ? null : f.speed, imperial: settings.units === 'imperial', clock: run ? fmtTime(Math.min(run.time, r.player.t)) : '', trick: (replayMarkNow(r) || {}).words || '', rider: r.on.id ? r.on.who.name : '', company: withWords(inShot(r)) }),
  };
  r.shotOpen = true;
  $('replay').classList.add('shooting');
  $('shot').classList.remove('hide');
  $('shotShare').classList.toggle('hide', !navigator.canShare);
  renderReplay();
  composePhoto();
}
function composePhoto() {
  const r = replay; if (!r || !r.photo) return;
  const ph = r.photo, out = document.createElement('canvas'), W = ph.raw.width, H = ph.raw.height;
  out.width = W; out.height = H;
  const g = out.getContext('2d');
  g.drawImage(ph.raw, 0, 0);
  if (ph.cap) {
    const u = Math.min(W, H) / 400, pad = 18 * u;
    const grad = g.createLinearGradient(0, H * 0.62, 0, H);
    grad.addColorStop(0, 'rgba(8,14,12,0)'); grad.addColorStop(1, 'rgba(8,14,12,.62)');
    g.fillStyle = grad; g.fillRect(0, H * 0.62, W, H * 0.38);
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#ff7a2f'; g.font = `800 ${10 * u}px "Barlow Condensed", Inter, sans-serif`;
    if ('letterSpacing' in g) g.letterSpacing = `${2 * u}px`;
    g.fillText('DIRTLINE', pad, H - pad - 36 * u);
    if ('letterSpacing' in g) g.letterSpacing = '0px';
    g.fillStyle = '#f2efe8'; g.font = `700 ${24 * u}px "Barlow Condensed", Inter, sans-serif`;
    g.fillText(ph.caption.title, pad, H - pad - 14 * u, W - pad * 2);
    g.fillStyle = 'rgba(242,239,232,.82)'; g.font = `500 ${9 * u}px Inter, sans-serif`;
    g.fillText(ph.caption.line, pad, H - pad, W - pad * 2);
  }
  const b = $('shotCap'); b.textContent = ph.cap ? 'Caption on' : 'Caption off'; b.setAttribute('aria-pressed', String(ph.cap));
  ph.ready = new Promise((ok) => out.toBlob((blob) => {
    if (!replay || replay.photo !== ph) return ok(null);
    if (ph.url) URL.revokeObjectURL(ph.url);
    ph.blob = blob; ph.url = URL.createObjectURL(blob);
    $('shotImg').src = ph.url; $('shotSave').href = ph.url; $('shotSave').download = ph.name;
    ok(blob);
  }, 'image/png'));
}
function closeShot() {
  const r = replay; if (!r || !r.shotOpen) return; if (r.filming) { closeFilm(); return; }
  r.shotOpen = false;
  if (r.photo && r.photo.url) URL.revokeObjectURL(r.photo.url);
  r.photo = null;
  $('shot').classList.add('hide'); $('replay').classList.remove('shooting');
  $('shotImg').removeAttribute('src'); $('shotSave').href = '#';
  if (r.group) { r.group = null; closeReplay(); return; }   // (a group photo came by itself: back to riding)
  renderReplay();
}
// what a replay sounds like: worked out from the recording (src/ears.js), at the pace it is played; silence while it stands
// (that, and films, come with the first replay somebody opens: src/filming.js)
let FM = null, filmMod = null, ears = null, earsOn; const needFilm = () => (filmMod ||= import('./filming.js').then((m) => { ears = new m.Ears(); return (FM = m); }, () => (filmMod = null)));
function hearReplay() {
  if (!ears) return null; const r = replay, on = r.on, f = on && on.f; if (!f || !(film ? film.wait <= 0 : r.player.playing) || !film && (r.scrub || r.shotOpen)) { ears.forget(); sound.planks = false; return null; }
  if (earsOn !== on.id) { earsOn = on.id; ears.forget(); } world.level(f.y); const s = world.surface(f.x, f.z), then = ears.step(on.t, f, { y: world.height(f.x, f.z), onTrail: s.onTrail, rough: s.rough }, film ? film.line.rate[film.i] : r.player.speed); if (!then) return null;
  const roll = then.bike.grounded && f.speed > 0.5; sound.planks = roll && world.onWood(f.x, f.z); sound.loam = roll && !sound.planks ? world.loamAt(f.x, f.z) : 0; if (!on.id) then.bike.tyres = bike.tyres;
  for (const ev of then.events) { sound.event(ev); if (ev.type === 'crash') sound.thud(6); else if (world.deepAt(f.x, f.z) > LAKE_JUMP) sound.splash(Math.min(3, 0.8 + ev.impact * 0.3)); else if (world.bag(f.x, f.z)) sound.flop(ev.impact); else sound.thud(ev.impact); }
  return then;
}

// ---------- a film of it ----------
// The replay as a video to keep or send on (src/film.js plans it, src/filming.js makes the file). The game draws it a picture at a time, at the
// film's own size, as fast as this device can; the page shows each as it is made.
let film = null, filmShort = 0;
const FILM_SET = ['filmShape', 'filmSlow', 'filmWords', 'filmSound'], filmOn = (k) => settings[k] !== '0', filmShape = () => (FM.SHAPES[settings.filmShape] ? settings.filmShape : isTouch ? 'tall' : 'wide');
const followed = (r) => (r.on && r.on.id ? r.company.find((c) => c.id === r.on.id).marks : r.clip.marks);
async function openFilm() {
  const had = replay; if (!had || had.shotOpen || had.group) return;
  if (typeof VideoEncoder !== 'function') { toast('This browser cannot make videos. Chrome, Edge, Safari and Firefox on a computer can.', 4200); return; }
  if (!FM && !await needFilm()) { toast('That did not load. Check your connection and try again.', 3600); return; } const r = replay; if (r !== had || r.shotOpen) return;
  r.filming = { was: { playing: r.player.playing, t: r.player.t, speed: r.player.speed }, takes: FM.takes(followed(r), r.player.t, r.clip.duration), pick: 0, made: null, state: 'ask' };
  r.player.playing = false; r.shotOpen = true; $('replay').classList.add('shooting'); $('film').classList.remove('hide'); drawFilm(); renderReplay();
}
const filmPlan = (r) => { const T = r.filming.takes[r.filming.pick], marks = followed(r); return { take: T, line: FM.timeline(T.from, T.to, filmOn('filmSlow') ? FM.slowed(T, marks) : []) }; };
function drawFilm() {
  const r = replay, F = r && r.filming; if (!F) return; const el = $('film'); el.dataset.state = F.state;
  if (F.state === 'ask') {
    $('filmWhat').innerHTML = F.takes.map((t, i) => `<button data-i="${i}" class="${i === F.pick ? 'on' : ''}" aria-pressed="${i === F.pick}"><b>${t.what === 'trick' ? esc(t.mark.words) : t.what === 'here' ? `${FM.FILM.HERE} s from here` : r.run && t.from === 0 && t.to === r.clip.duration ? 'The whole run' : t.to - t.from < r.clip.duration - 0.1 ? `${Math.round(t.to - t.from)} s round here` : 'All of it'}</b><small>${t.what === 'trick' ? `${t.mark.points.toLocaleString()} points` : `${fmtClock(t.from).replace(/\.\d$/, '')} to ${fmtClock(t.to).replace(/\.\d$/, '')}`}</small></button>`).join('');
    document.querySelectorAll('#filmShape button').forEach((b) => { const on = b.dataset.v === filmShape(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    for (const k of FILM_SET.slice(1)) { const b = $(k), on = filmOn(k); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    $('filmGo').textContent = `Make the video · ${Math.round(filmPlan(r).line.at.length / FM.FILM.FPS)} s`;
  }
  if (F.state === 'done') { const M = F.made; $('filmSave').href = M.url; $('filmSave').download = M.name; $('filmSay').textContent = `${Math.round(M.secs)} s · ${M.size[0]} × ${M.size[1]} · ${FM.fmtSize(M.blob.size)}${filmOn('filmSound') && !M.sound ? ' · without sound: this browser cannot put it in' : ''}`; $('filmShare').classList.toggle('hide', !navigator.canShare); }
}
async function makeFilm() {
  const r = replay, F = r && r.filming; if (!F || F.state !== 'ask' || film) return; F.state = 'wait'; drawFilm(); filmBar(0, 'Getting ready');
  const low = QN === 'low' ? 720 : 1080, now = () => replay === r && r.filming === F && F.state === 'wait';
  let size = null, how = null; for (const px of filmShort ? [filmShort] : [low, 720]) { size = FM.sizeOf(filmShape(), px); how = await FM.pickPictures(size); if (how) break; } if (!now()) return;
  if (!how) { F.state = 'ask'; toast('This device cannot make videos of that size.', 3600); drawFilm(); return; }
  const { take, line } = filmPlan(r), off = r.player.t - r.on.t, marks = followed(r), clip = r.on.clip, near = marks.filter((m) => m.t > take.from && m.t - m.secs < take.to), cv = document.createElement('canvas'); [cv.width, cv.height] = size;
  const cap = photoCaption({ trail: r.run ? r.run.route.name : '', place: ride.place.name, speed: null, clock: r.run && take.what === 'all' ? fmtTime(r.run.time) : '', rider: r.on.id ? r.on.who.name : '' });
  F.state = 'make'; F.name = FM.filmName(photoName(ride.place.name, r.run ? r.run.route.name : '', new Date())); ears.forget(); clock.hold();
  film = { line, size, cv, g: cv.getContext('2d', { alpha: false }), enc: new FM.Filming(how), i: 0, n: line.at.length, wait: FM.FILM.SETTLE, clip, shots: FM.shotsOf(clip, take.from - off, take.to - off, near.map((m) => ({ ...m, t: m.t - off }))), marks, cap, words: filmOn('filmWords'), tape: filmOn('filmSound') ? new FM.Tape(sound) : null, barT: 0 };
  if (!film.tape) { film.mute = new FM.Tape(sound); film.mute.on = false; } document.body.classList.add('filming'); S.size = size; resize(); drawFilm();
}
const filmBar = (k, say) => { $('filmBar').firstElementChild.style.width = `${(k * 100).toFixed(1)}%`; $('filmBar').setAttribute('aria-valuenow', Math.round(k * 100)); $('filmDoing').textContent = say; };
// before each of its pictures: the time it takes in the world
function filmStep() { const F = film, tape = F.tape; if (tape) { tape.at = F.i; tape.on = F.wait <= 0; } const dt = (F.wait > 0 ? 1 : F.line.rate[Math.max(0, F.i - 1)]) / FM.FILM.FPS; clock.step(dt); return dt; }
// and after it: into the film
function filmShot() {
  const F = film; if (F.wait > 0) { F.wait--; return; } const [W, H] = F.size;
  F.g.drawImage(S.renderer.domElement, 0, 0, W, H); if (F.words) FM.write(F.g, W, H, FM.wordsAt(F.i, F.n, F.line, F.marks), { ...F.cap, speed: Math.round(replay.on.f.speed * (settings.units === 'imperial' ? 2.23694 : 3.6)), unit: settings.units === 'imperial' ? 'MPH' : 'KM/H' });
  F.enc.add(F.cv, F.i); F.i++; if (F.enc.failed) { console.warn('film', F.enc.failed); endFilm(); filmBack('The video could not be made on this device.'); return; }
  const now = performance.now(); if (now - F.barT > 120 || F.i === F.n) { F.barT = now; filmBar(F.i / F.n * 0.96, `${Math.floor(F.i / FM.FILM.FPS)} of ${Math.round(F.n / FM.FILM.FPS)} s`); }
  if (F.i >= F.n) finishFilm();
}
// the game has its screen, its clock and its sound back
function endFilm() { const F = film; if (!F) return; film = null; for (const t of [F.tape, F.mute]) if (t) t.stop(); clock.free(); S.size = null; resize(); lastFrame = performance.now(); photoFrame = true; document.body.classList.remove('filming'); ears.forget(); const r = replay; if (r) { Object.assign(r.player, r.filming ? { speed: r.filming.was.speed, t: r.filming.was.t } : {}, { playing: false }); replayAt(); } }
async function finishFilm() {
  const F = film, r = replay, D = r.filming; endFilm(); D.state = 'pack'; drawFilm(); filmBar(0.97, 'Adding the sound');
  let made = null; try { made = await F.enc.finish(F.tape); } catch (e) { console.warn('film', e); }
  if (replay !== r || r.filming !== D || D.state !== 'pack') return; if (!made) { filmBack('The video could not be made on this device.'); return; }
  D.made = { ...made, name: D.name, size: F.size, cap: F.cap, url: URL.createObjectURL(made.blob) }; D.state = 'done'; drawFilm(); const v = $('filmShow'); v.src = D.made.url; v.play().catch(() => {});
}
// back to what can be chosen: stopped, failed, or another one
function filmBack(why) { const F = replay && replay.filming; if (!F) return; if (film) { film.enc.stop(); endFilm(); } dropFilm(F); F.state = 'ask'; if (why) toast(why, 3600); drawFilm(); }
function dropFilm(F) { const v = $('filmShow'); v.pause(); v.removeAttribute('src'); v.load(); $('filmSave').href = '#'; if (F.made) URL.revokeObjectURL(F.made.url); F.made = null; }
function closeFilm() {
  const r = replay, F = r && r.filming; if (!F) return; if (F.state === 'make' || F.state === 'pack' || F.state === 'wait') { filmBack(); return; }
  dropFilm(F); r.filming = null; r.shotOpen = false; $('film').classList.add('hide'); $('replay').classList.remove('shooting'); r.player.playing = F.was.playing; renderReplay();
}
$('filmWhat').addEventListener('click', (e) => { const b = e.target.closest('button'), F = replay && replay.filming; if (b && F) { F.pick = +b.dataset.i; drawFilm(); } });
$('filmShape').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { settings.filmShape = b.dataset.v; saveSettings(); drawFilm(); } });
for (const k of FILM_SET.slice(1)) $(k).onclick = () => { settings[k] = filmOn(k) ? '0' : '1'; saveSettings(); drawFilm(); };
$('filmGo').onclick = makeFilm; $('filmStop').onclick = () => filmBack(); $('filmAgain').onclick = () => filmBack(); for (const id of ['filmShut', 'filmShut2']) $(id).onclick = closeFilm;
$('filmSave').addEventListener('click', (e) => { if (!replay || !replay.filming || !replay.filming.made) e.preventDefault(); else toast('Video saved', 1500); });
$('filmShare').onclick = async () => {
  const M = replay && replay.filming && replay.filming.made; if (!M) return; const file = new File([M.blob], M.name, { type: 'video/mp4' });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: 'Dirtline', text: [M.cap.title, M.cap.line].filter(Boolean).join(' · ') }); else $('filmSave').click(); } catch { /* cancelled */ }
};
$('bReplay').onclick = () => openReplay(!$('result').classList.contains('hide'));
$('resReplay').onclick = () => openReplay(true);
$('rpClose').onclick = closeReplay;
$('rpPlay').onclick = replayToggle;
$('rpMarks').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) replayMark(+b.dataset.i); });
$('rpWho').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) replayWho(b.dataset.who || null); });
$('rpShot').onclick = takePhoto;
$('rpFilm').onclick = openFilm;
$('rpSeek').addEventListener('pointerdown', () => { if (replay) replay.scrub = true; });
$('rpSeek').addEventListener('input', (e) => { if (replay) { replay.player.seek(+e.target.value); replayAt(); renderReplay(); } });
const endScrub = (e) => { if (replay) replay.scrub = false; e.target.blur(); };
$('rpSeek').addEventListener('change', endScrub); $('rpSeek').addEventListener('pointerup', endScrub); $('rpSeek').addEventListener('pointercancel', endScrub);
$('rpRate').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && replay) { replay.player.setSpeed(+b.dataset.v); renderReplay(); } });
$('rpCam').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setReplayCam(b.dataset.v); });
$('shotClose').onclick = closeShot;
$('shotCap').onclick = () => { if (replay && replay.photo) { replay.photo.cap = !replay.photo.cap; settings.photoCap = replay.photo.cap ? '1' : '0'; saveSettings(); composePhoto(); } };
$('shotSave').addEventListener('click', (e) => { if (!replay || !replay.photo || !replay.photo.url) e.preventDefault(); else toast('Photo saved', 1500); });
$('shotShare').onclick = async () => {
  const ph = replay && replay.photo; if (!ph) return;
  const blob = await ph.ready; if (!blob) return;
  const file = new File([blob], ph.name, { type: 'image/png' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: 'Dirtline', text: `${ph.caption.title} · ${ph.caption.line}` });
    else $('shotSave').click();
  } catch { /* cancelled */ }
};
// the free camera: drag to orbit the rider, pinch or scroll to zoom (dragging from another camera switches to it)
const rpPtrs = new Map();
$('c').addEventListener('pointerdown', (e) => {
  if (!replay || replay.shotOpen) return;
  rpPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  try { $('c').setPointerCapture(e.pointerId); } catch { /* fine */ }
  if (replay.cam !== 'free') setReplayCam('free');
});
$('c').addEventListener('pointermove', (e) => {
  if (!replay || !rpPtrs.has(e.pointerId)) return;
  const prev = rpPtrs.get(e.pointerId), fr = replay.free;
  if (rpPtrs.size === 1) {
    fr.yaw -= (e.clientX - prev.x) * 0.008;
    fr.pitch = Math.max(-0.15, Math.min(1.45, fr.pitch + (e.clientY - prev.y) * 0.006));
  } else {
    const [a, b] = [...rpPtrs.values()], d0 = Math.hypot(a.x - b.x, a.y - b.y);
    rpPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [c, d] = [...rpPtrs.values()], d1 = Math.hypot(c.x - d.x, c.y - d.y);
    if (d0 > 10 && d1 > 10) fr.dist = Math.max(1.5, Math.min(40, fr.dist * d0 / d1));
    return;
  }
  rpPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
});
const rpUp = (e) => rpPtrs.delete(e.pointerId);
$('c').addEventListener('pointerup', rpUp); $('c').addEventListener('pointercancel', rpUp);
$('c').addEventListener('wheel', (e) => {
  if (!replay || replay.shotOpen) return;
  e.preventDefault();
  if (replay.cam !== 'free') setReplayCam('free');
  replay.free.dist = Math.max(1.5, Math.min(40, replay.free.dist * Math.exp(e.deltaY * 0.0015)));
}, { passive: false });

// ---------- loop ----------
let acc = 0, hudT = 0, lastFrame = performance.now();
const DT = 1 / 120;
// Routes listed before their terrain arrived get measured (drop, slope rating) once it has.
let lastMeasure = 0;
function measureRoutes() {
  const now = performance.now();
  if (now - lastMeasure < 2000 || !ride || !ride.listed) return;
  lastMeasure = now;
  const changed = [], known = [], active = ride.run && ride.run.route;
  for (const r of ride.listed) {
    if (r.statsOk || r === active) continue;
    const before = r.diff;
    if (!routeStats(r, (x, z) => world.ground(x, z), (x, z) => world.terrain.has(x, z))) continue;
    r.medals = null; known.push(r);
    if (r.diff !== before) changed.push(r);
  }
  if (known.length) world.refreshSigns(known);
  if (changed.length) renderTrails();
}

// frame statistics: FPS, 1% low and the game's own CPU time per frame (update + render submit); the
// overlay (F3 / Settings > Frame rate) and the perf tests read them
const stats = new FrameStats(240);
let statsT = 0;
function showStats(dt) {
  statsT += dt;
  const el = $('perfLine'), on = settings.fps === '1';
  if (el.classList.contains('hide') === on) el.classList.toggle('hide', !on);
  if (!on || statsT < 0.5) return;
  statsT = 0;
  const info = S.renderer.info.render;
  el.textContent = `${Math.round(stats.fps())} FPS · 1% ${Math.round(stats.low())} · CPU ${stats.cpuMs().toFixed(1)} ms · ${info.calls} calls · ${(info.triangles / 1000).toFixed(0)}k tris · ${Math.round(scaler.scale * 100)}%`;
}
// Tests that only check the page (controls, panels, insets) on slow software GL can ask for every Nth frame
// to be drawn (localStorage dirtline:renderEvery): hosted CI draws a frame in seconds, which stalls input.
let renderEvery = (() => { try { return Math.max(1, Number(localStorage.getItem('dirtline:renderEvery')) || 1); } catch { return 1; } })();
let rideDrawn = false;   // the ride has been drawn at least once (a portal hears gameplay start only then)
let frameNo = 0, hazeNow = HAZE_EDGE, mistFloor = null, mistWant = null, mistT = 0;
const tshade = new TerrainShade(S.renderer);
// the land's own light, a cell at a time (src/landlight.js): its colour, and how much of the sun and the sky gets down to it past the mountains, the trees and the houses
const landCell = (x, z) => { if (world.buildings.inside(x, z)) return null; const y = world.height(x, z), F = treeShade.field, near = F && Math.max(Math.abs(x - F.cx), Math.abs(z - F.cz)) < F.n * F.cell * 0.42; let sun, sky; if (near) [sun, sky] = treeShade.at(x, y, z); else { const c = world.canopyAt(x, z) || 0; sun = 1 - 0.8 * c; sky = 1 - 0.5 * c; } return { color: world.coverAt(x, z), sun: sun * houseShade.at(x, y, z) * shadeAt(tshade.fields.near, x, y, z), sky }; };
const treeShade = new TreeShade(S.renderer), houseShade = new HouseShade(S.renderer), evening = new EveningLight(S.renderer), landLight = new LandLight(S.renderer), beams = new Beams(S.scene), beamHue = new THREE.Color(), landHigh = (x, z) => world.shadeHeight(x, z), castShade = new CastShade(S.renderer, S.scene);
// your shadow and your friends' (src/castshade.js), nearest first
function riderShadows() {
  const all = replay && replay.solo ? [] : [{ model: rider, crashed: replay ? replay.f.crash : bike.crashed > 0, seat: (replay || ride).seat }];
  if (replay) { for (const p of replay.past) if (p.model) all.push({ model: p.model, crashed: !!p.f.crash, seat: p.model.userData.seat }); } else for (const r of together.local || []) { const m = together.models.get(r.id); if (m && m.visible) all.push({ model: m, crashed: !!r.s.crashed, seat: m.userData.seat }); }
  for (const p of passers) if (p.model) all.push({ model: p.model, crashed: false, seat: p.seat });
  castShade.on = !!Q.shade; castShade.update(all, S.camera.position, S.sunDir, S.sharp, (x, z) => world.height(x, z), !pic.shadows);
}
// ---------- the graphics are gone, and come back (src/regain.js) ----------
let gone = null;   // while they are: { over: the wait has ended, wait }
const tabs = (k, v) => { try { if (v === undefined) return JSON.parse(sessionStorage.getItem(k)); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* no store: it opens at the start of the place */ } return null; };
// The browser gives none any more: the page opens anew, at the same spot. A phone goes on with one step less, or the third crash would be next
function openAnew() {
  const less = lowerOf(settings, QN, isTouch, stepDown); if (less) { Object.assign(settings, less); saveSettings(); }
  if (ride && bike && mode === 'ride') tabs('dirtline:stand', { t: Date.now(), search: location.search, at: { x: bike.p.x, z: bike.p.z, yaw: bike.yaw }, lower: less ? less.quality || less.autoCap : null });
  progress.save(true); location.reload();
}
$('c').addEventListener('webglcontextlost', (e) => {
  e.preventDefault(); if (gone) gone.wait.back();
  const now = lossesOf(tabs('dirtline:losses')); tabs('dirtline:losses', now.list);
  $('c').style.visibility = 'hidden'; sound.sleep(); keys.clear(); if (film) filmBack('The graphics stopped for a moment, and the video with them.');   // (a canvas without graphics is drawn white, with a sad face)
  gone = { wait: regain({ show: showGone, reload: openAnew, phone: isTouch, again: now.again }) };
});
// They are back: three.js sends everything it has once more. What was drawn on the card itself is drawn anew, and the programs are made before the first picture
$('c').addEventListener('webglcontextrestored', async () => {
  const me = gone; if (!me) return; me.wait.back(); const slow = setTimeout(() => { if (gone === me) showGone(BUILDING); }, 700);
  try {
    S.lost(); castShade.lost(); dropSwap(); ready.renew(); resize();
    if (mode === 'ride' && world && rider) await ready.all([...S.passes(pic.post ? post.rt : null, world.farRoot), ...(pic.post ? post.passes() : []), castShade.pass(rider)]);
  } catch (e) { console.warn('graphics back', e); }
  clearTimeout(slow); if (gone !== me) return;   // (gone again meanwhile)
  gone = null; showGone(null); $('c').style.visibility = ''; lastFrame = performance.now(); if (!document.hidden) sound.rouse();
});
function frame() {
  requestAnimationFrame(frame);
  const now = performance.now(); padded = padMenu.tick(pads ? pad.current() : null, now);   // (every time, also where a picture is left out)
  if (film ? !film.enc.ready : !pace.go(now, P.limit) || !behind.go(now, paused() && ride && !replay && !swap && !photoFrame && !(ride.lift && ride.lift.on && ride.lift.on.friend))) return; const ms = now - lastFrame; lastFrame = now;
  const dt = film ? filmStep() : Math.min(0.05, ms / 1000);   // (a film's pictures are a fixed step apart)
  // a portal hears when the game is being played (riding, nothing over it) and when it's loading
  if (PORTAL) { portalSdk.loading = mode === 'loading'; portalSdk.playing = mode === 'ride' && !!bike && rideDrawn && !paused() && !garage.isOpen() && !replay && !adPause && !document.hidden && $('result').classList.contains('hide'); }
  if (gone) return;                             // the graphics are gone: the ride waits
  if (adPause) return;                          // a portal ad is up: the ride waits
  if (garage.isOpen()) return;                  // the 3D garage is up: the ride waits
  if (mode !== 'ride' || !world || !bike) return;
  // count every pass of the frame (the post pass would otherwise reset the counters to its own one call)
  S.renderer.info.autoReset = false; S.renderer.info.reset();
  if (shy) keepPrograms(S.renderer.info.programs);
  try { frameBody(now, ms, dt); } finally { blendOut(); if (!behind.rare && !film) stats.push(ms, performance.now() - now); }
  showStats(dt);
}
// render interpolation: the physics state is put back right after the frame is drawn. What is drawn is the
// visual pose (bike.js drawYaw/drawPitch: a landing's heading and pitch ease in) between the last two steps.
const prevS = { x: NaN }, realS = {}, drawS = {}, curS = {};
let blended = null;   // the bike's place while it is drawn: another by the end (the next stage began, src/bike.js placeBike) and there is nothing to put back
function snap(o) { o.x = bike.p.x; o.y = bike.p.y; o.z = bike.p.z; o.yaw = bike.yaw; o.pitch = bike.pitch; o.lean = bike.lean; o.wheel = bike.wheel; o.up = bike.up; for (const k of STYLE_KEYS) o[k] = bike.sty[k]; }
function vsnap(o) { snap(o); o.yaw = drawYaw(bike); o.pitch = drawPitch(bike); }
function blendIn(k) {
  snap(realS); vsnap(curS);
  const d = blendPose(prevS, curS, k, drawS) ? drawS : curS;        // blendPose refuses across a respawn or teleport
  bike.p.x = d.x; bike.p.y = d.y; bike.p.z = d.z; bike.yaw = d.yaw; bike.pitch = d.pitch; bike.lean = d.lean; bike.wheel = d.wheel; bike.up = d.up; for (const k of STYLE_KEYS) bike.sty[k] = d[k];
  blended = bike.p;
}
function blendOut() {
  const same = blended && blended === bike.p; blended = null; if (!same) return;
  bike.p.x = realS.x; bike.p.y = realS.y; bike.p.z = realS.z; bike.yaw = realS.yaw; bike.pitch = realS.pitch; bike.lean = realS.lean; bike.wheel = realS.wheel; bike.up = realS.up; for (const k of STYLE_KEYS) bike.sty[k] = realS[k];
}
// everybody a car has to stop for, and the time since the last frame also while the ride stands still
let roadT = 0; const realDt = (now) => { const d = roadT ? Math.min(0.25, Math.max(0, (now - roadT) / 1000)) : 0; roadT = now; return d; };
const onRoad = (at) => { const a = replay || ride.lift ? [] : [{ x: bike.p.x, z: bike.p.z, vx: bike.v.x, vz: bike.v.z, me: true }]; for (const r of together.local) if (!r.s.lift) a.push({ x: r.x, z: r.z, vx: 0, vz: 0 }); for (const p of passers) a.push({ x: p.x, z: p.z }); return a; };
let photoFrame = false;   // the frame after a photo carries the photo's own (2x) render: not a slow GPU
let brook = null, brookT = 0, spaceT = 0;   // the creek you hear (src/ambience.js), looked for a few times a second
function frameBody(now, ms, dt) {
  const s = film || photoFrame || swap || Q.res || behind.rare ? null : scaler.sample(P.limit === 30 ? ms / 2 : ms); if (s) { if (!pic.post) resize(); keepRes(); }
  // Auto's safety net: smooth beats pretty. Frames slow even at the scaler's floor: a step down from the next ride
  // (not for a screen that is merely held at 30 frames a second: neither the pixels nor the processor are what's slow)
  if (!film && !photoFrame && !swap && !behind.rare && !replay && settings.quality === 'auto' && QN !== 'low' && autoGuard.sample(scaler.futile && stats.cpuMs() < 12 ? 16.7 : ms, scaler.scale <= scaler.min || scaler.futile)) {
    settings.autoCap = stepDown(QN); saveSettings();
    toast(`Graphics on Auto: ${settings.autoCap === 'low' ? 'Low' : 'Medium'} from your next ride, to keep it smooth.`, 4000);
  }
  photoFrame = false;
  readInput();
  const still = ride.still = !replay && paused();
  if (replay) stepReplay(dt);
  else if (ride.lift) {
    liftStep(still && !(ride.lift.on && ride.lift.on.friend) ? 0 : dt);   // (a chair you share goes on with your friend)
  } else if (!ride.hold && !still) {
    if (ride.count > 0) {
      // a group run's gate drops on the wall clock, the same moment for everyone
      if (ride.fair) fairGate();
      if (ride.gateAt) ride.count = (ride.gateAt - Date.now()) / 1000; else if (ride.dropAt) ride.count = (ride.dropAt - performance.now()) / 1000; else ride.count -= dt;   // (dropAt: a dual slalom's)
      const c = Math.ceil(ride.count);
      $('count').classList.toggle('hide', ride.count <= 0);
      $('count').textContent = c > 0 ? c : 'GO';
      if (ride.count <= 0) { ride.gateAt = ride.dropAt = 0; ride.run && ride.run.open(); $('count').classList.add('hide'); }
      else { inp.pedal = 0; inp.brake = 1; }
    } else if (relay && relay.id && relay.waits(inp)) inp.brake = 1;
    else if (together.shutEyes()) { inp.pedal = 0; inp.brake = 1; }   // (who seeks stands where they are and counts: src/hideseek.js)
    acc += dt;
    while (acc >= DT) {
      acc -= DT;
      vsnap(prevS);
      const evs = step(world, bike, inp, DT);
      for (const ev of evs) { onEvent(ev); feel(ev); }
      sawStep(DT); const over = crossing.step(world.bridges.ladderAt(bike.p.x, bike.p.z), !!bike.crashed, DT); if (over) onEvent({ type: 'ladder', ...over });
    }
    gapTip(dt); again.note(dt, bike); drillFrame(dt);
    // the gate is open: the clock waits until you go through it
    const through = ride.run && !(ride.count > 0) && ride.run.wait(dt, bike); if (through === 'go') startRun(dt); else if (!(ride.count > 0)) recorder.tick(dt, recState());
    // free-ride limit
    const r = Math.hypot(bike.p.x, bike.p.z);
    if (r > FREE_R) { bike.v.x -= (bike.p.x / r) * 6 * dt; bike.v.z -= (bike.p.z / r) * 6 * dt; if (!ride.edgeWarned) { toast('Edge of the riding area. Turn back.'); ride.edgeWarned = true; } } else ride.edgeWarned = false;
    if (through === 'left') { const { near } = ride.run; dropRun(); if (near) toast('Not timed: the clock starts at the start gate.', 3600); }
    else if (through !== 'go' && ride.run && ride.run.state === 'running') {
      const res = ride.run.tick(dt, bike);
      const R = ride.run, sp = !R.judge && R.splits.tick(R.at, R.t); if (sp) atSplit(R, sp); if (R.judge) R.judge.ride(dt, R.at, bike.speed, bike.crashed > 0); else if (R.chase) { R.chase.ride(bike.speed); goalNews(R); } else if (R.at < 40 && !R.chase && R.route.statsOk) chaseGoals(R);
      if (R.md && R.medalEls) for (const e of R.medalEls) { const gone = R.t > R.md[MEDALS[+e.dataset.k]]; if (gone !== e.classList.contains('gone')) e.classList.toggle('gone', gone); }
      if (res) finishRun(res);
    }
    if (dual && !(ride.count > 0)) dual.step(dt, true); if (dash && !(ride.count > 0) && !ride.hold) dash.step(dt);
    together.elbow(dt, now);
    if (rubV && bike.grounded && !bike.crashed) { bike.p.x += Math.cos(bike.yaw) * rubV * dt; bike.p.z -= Math.sin(bike.yaw) * rubV * dt; }   // (shoulder to shoulder: src/elbow.js)
    if (tut && tut.tick(bike, inp, dt)) { sound.chime(true); showTut(); }
  }
  sawFrame(replay ? Math.max(dt, 1e-4) : still || ride.lift || ride.hold || ride.count > 0 ? dt : 0);
  // draw the bike between its last two physics steps (120 Hz), so 75/90/144 Hz screens get even motion
  if (!replay && !ride.lift && !ride.hold) blendIn(acc / DT);
  const at = replay ? replay.on.f : bike.p, about = replay ? replay.past.map((p) => ({ id: p.id, x: p.f.x, z: p.f.z, d: p.away, s: { speed: p.f.speed, air: p.f.y - world.height(p.f.x, p.f.z) > 0.35 } })) : together.local;   // (about: the riders round you, now or then)
  world.update(at.x, at.z); world.bridges.planksAt(at.x, at.z, replay || ride.lift || ride.hold ? 1 : acc / DT);
  const wallDt = film ? dt : realDt(now); if (world.street) world.street.drive(wallDt, clock.date() / 1000, at.x, at.z, world.rail && world.rail.crossings.length ? [...onRoad(at), ...world.rail.stops()] : onRoad(at)); if (world.rail) world.rail.drive(world.rail.clock || clock.date() / 1000, at.x, at.z);   // (they go on behind an open panel, as your friends see them)
  tshade.on = !!Q.shade; tshade.update(world, at.x, at.z, S.sunDir);   // mountains' shadows over the land
  if (skySet().light === 'live' && ride && !ride.place.daily && !ride.place.cup && !ride.place.season && Date.now() - live.at > LIVE.REFRESH) setLight(ride.place);   // the sun moves on
  treeShade.on = !!Q.shade; treeShade.update(world, at.x, at.z, S.sunDir, P.shade); houseShade.on = treeShade.on; houseShade.update(world, at.x, at.z, S.sunDir); evening.on = treeShade.on; evening.update(world, at.x, at.z, windowLight.value, performance.now(), fires.up); landLight.on = treeShade.on && !(windowLight.value >= GLOW.ON); if (landLight.on) landLight.update(landCell, at.x, at.z, { ...S.sums(), sunDir: S.sunDir, snow: WET[3], news: `${world.buildings.built || 0},${Math.round(world.treeCount() / 300)}` }, dt); else landLight.off();   // trees' shadows and the forest's shade
  measureRoutes();
  world.animate(dt);
  birdLight.height = vh(); S.ratio = drawnAt(); LINE_PX.value = vh() * S.ratio;
  birds.update(dt, at, (x, z) => world.shadeHeight(x, z), P.life || 'none', S.light, birdLight);   // a little life in the sky
  skyFrame(dt);
  wildlife.update(dt, world, at, about, S.camera);
  for (const r of about) aloft.set(r.id, r.s.air && !r.s.lift ? (aloft.get(r.id) || 0) + dt : 0);
  if (replay) aloft.set('replay', replay.f.y - world.height(replay.f.x, replay.f.z) > 0.35 ? (aloft.get('replay') || 0) + dt : 0);
  // somebody else on the trail, when you ride alone
  const run = ride && ride.run, alone = !replay && !field.on && !(dual && dual.c) && !(dash && dash.id) && !(relay && relay.id) && !together.local.some((r) => r.d < 400) && !(run && run.rival) && !(run && run.state === 'running' && run.ghostData), cam = S.camera.position;
  passer = locals.update(dt, world, ride && ride.listed, { x: bike.p.x, z: bike.p.z, speed: bike.speed, lift: !!(ride && ride.lift), waves: together.sign.kind === 'wave' || together.sign.kind === 'five' ? together.sign.kind : null }, alone, inPicture, cam);
  if (passer && passer.d < 60) { const e = S.camera.matrixWorld.elements, dx = passer.x - cam.x, dz = passer.z - cam.z, d = Math.hypot(dx, dz) || 1; passerHeard = [{ id: 'local', d: Math.max(1, d - 4), pan: (dx * e[0] + dz * e[2]) / d, speed: passer.speed, air: passer.air > 0 }]; } else passerHeard = [];
  if (dual && dual.c && !(together.crew && together.crew.bike)) dual.clear();
  if (dash) { if (dash.id && !(together.crew && together.crew.bike)) dash.clear(); else dash.draw(); }
  if (relay && relay.id) { if (!(together.crew && together.crew.bike)) relay.clear(); else { if (!replay) relay.step(wallDt); relay.draw(still || replay ? 0 : dt); } }
  if (dual) dual.draw(still || replay ? 0 : dt, now, !(ride && ride.count > 0) && !(ride && ride.hold));
  passers = passer ? [passer] : []; if (field.on) raceFrame(dt, now, at, still);
  if (stages.on && now - stageT > 250) { stageT = now; stages.tick(!$('result').classList.contains('hide'), !!ride.run && ride.run.state !== 'done'); }
  trainFrame(dt, now, still);
  const lifted = ride && ride.lift, you = replay ? { x: replay.f.x, z: replay.f.z, speed: replay.f.speed, air: aloft.get('replay') } : { x: bike.p.x, z: bike.p.z, speed: lifted || still ? 0 : bike.speed, air: bike.air && !lifted ? bike.air.t : 0 };
  walkers.update(wallDt, clock.date() / 1000, world, at, [you, ...about.map((r) => ({ x: r.x, z: r.z, speed: r.s.lift ? 0 : r.s.speed })), ...passers], S.camera);
  if (sides) sides.update(world, at);
  crowd.update(dt, world, at, [you, ...about.map((r) => ({ x: r.x, z: r.z, speed: r.s.lift ? 0 : r.s.speed, air: aloft.get(r.id) })), ...passers], S.camera, passers.map((p) => p.far).filter(Boolean));
  if (birds.calls.length || wildlife.calls.length || crowd.calls.length || walkers.calls.length) {
    const e = S.camera.matrixWorld.elements, cp = S.camera.position;   // e[0..2]: the camera's right
    for (const c of [...birds.calls, ...wildlife.calls, ...crowd.calls, ...walkers.calls]) { const dx = c.x - cp.x, dy = c.y - cp.y, dz = c.z - cp.z, d = Math.hypot(dx, dy, dz) || 1; sound.call(c.kind, d, (dx * e[0] + dy * e[1] + dz * e[2]) / d, c.n); }
  }
  // the creek beside the trail, from its own side; crickets after dark
  { const cp = S.camera.position, e = S.camera.matrixWorld.elements; brookT -= dt; if (brookT <= 0) { brookT = BROOK.EVERY; brook = soundWanted() ? brookAt(world.water.creeks.around(cp.x, cp.z, BROOK.REACH, (x, z) => (world.terrain.has(x, z) ? world.terrain.ground(x, z) : null), WET[0]), cp.x, cp.z) : null; }
    if (brook) brook.pan = brookPan(brook, cp.x, cp.z, e[0], e[2]); sound.brook(brook); sound.crickets(S.lamp * (1 - WET[3]) * (world.lava ? 0 : 1)); sound.lava(soundWanted() ? lavaHeard(world.lava, cp.x, cp.y, cp.z, e[0], e[2]) : null);
    musicFrame(dt, still);
    // the land throws the ride's sounds back (src/space.js)
    spaceT -= dt; if (spaceT <= 0) { spaceT = SPACE.EVERY; if (soundWanted()) { const s = heardAt(cp.x, cp.y, cp.z, (x, z) => (world.terrain.has(x, z) ? world.terrain.ground(x, z) : NaN), (x, z) => world.canopyAt(x, z)); s.pan = s.way[0] * e[0] + s.way[1] * e[2]; sound.space(s); } } }
  S.camera.updateMatrixWorld(); lookThrough(S.camera, replay || camMode || ride.lift ? null : (together.watchTarget() || bike).p);   // (nothing parked hides you: src/seethrough.js)
  if (world.forest) world.forest.look(S.camera);
  const B = film ? 12 : 1;   // (a film has time: what grows is laid out at once wherever it cuts to)
  grass.update(world, S.camera.position.x, S.camera.position.z, 2.5 * B, S.camera);
  understory.update(world, S.camera.position.x, S.camera.position.z, 1.5 * B, S.camera); scrub.update(world, S.camera.position.x, S.camera.position.z, 1 * B, S.camera); desert.update(world, S.camera.position.x, S.camera.position.z, 0.7 * B, S.camera); strew.update(world, S.camera.position.x, S.camera.position.z, 1 * B, S.camera); if (world.buildings) for (const c of [climbers, hedges]) c.update(world.buildings.list, world.buildings.place ? world.buildings.place.name : '', S.camera.position.x, S.camera.position.z, dt);
  if (world) lightSward(S.sunDir, S.sharp, world.loader);   // the ground's grain has the sun painted in
  groundShade.update(S.camera.position.x, S.camera.position.z, S.sunDir, S.sharp, (x, z) => world.ground(x, z), world.rocks, understory, scrub, strew, [world.forest, world.bridges.shade(S.camera.position.x, S.camera.position.z, (x, z) => world.ground(x, z))], world.gardens.shade(S.camera.position.x, S.camera.position.z, performance.now()), desert, world.street ? world.street.shade(S.camera.position.x, S.camera.position.z, GSHADE[P.shade].R, pic.shadows) : null);
  const then = replay ? hearReplay() : null;
  if (!replay) { const go = bike.speed > 0.5 && !still; sound.planks = go && bike.grounded && world.onWood(bike.p.x, bike.p.z); sound.loam = go && !sound.planks ? world.loamAt(bike.p.x, bike.p.z) : 0; }
  if (settings.rumble === '1') pad.trail(replay || still || lifted ? null : trailFeel(bike, sound.planks), now, isTouch && navigator.vibrate ? (ms) => navigator.vibrate(ms) : null);   // (the trail in your hands)
  sound.update(dt, then ? then.bike : replay || still ? QUIET : bike, then ? then.pedal : !replay && !still && !!ride.legs && ride.legs.turning, replay || still ? 0 : inp.brake);
  heardNow = false;
  if (replay) replayFrame(dt, now);
  else riderFrame(dt, now, still);
  { const T = world.street && world.street.traffic, e = S.camera.matrixWorld.elements, c = S.camera.position, pan = (o) => { const dx = o.x - c.x, dz = o.z - c.z; return (dx * e[0] + dz * e[2]) / (Math.hypot(dx, dz) || 1); }; let n = null, d = Infinity; if (T && !still && !replay) for (const o of T.cars) { const v = Math.hypot(o.x - at.x, o.z - at.z); if (v < d) { d = v; n = o; } } sound.car(n && d < 90 ? { d: Math.max(1, d - 2), pan: pan(n), v: n.v || 0, pull: n.rate < 1 && !n.braking ? 1 : 0.3 } : null); if (n && T.hoot) sound.hoot(Math.hypot(T.hoot.x - at.x, T.hoot.z - at.z), pan(T.hoot)); railSound(at, pan, !still && !replay); }
  if (!heardNow) sound.friends(passerHeard);   // (nobody online: src/together.js has nothing to say)
  // branches between the camera and who it follows dissolve (src/foliage.js)
  { const w = replay ? null : together.watchTarget(), p = w ? w.p : replay ? replay.on.f : bike.p; seeAt.set(p.x, p.y + 0.9, p.z); setSee(S.camera.position, seeAt); }
  { const y = replay ? replay.on.f.yaw : pictured(); S.setEye(eye.update(dt, eyeAt, at.x, at.z, -Math.sin(y), -Math.cos(y), Math.max(0, 1 - S.lamp))); S.setLand(meter.update(dt, landAt, at.x, at.z)); }
  S.follow(at); S.camera.updateMatrixWorld(); world.water.reflect(world, S.camera);
  // after dark: the helmet lamp lights the trail ahead; every rider's lamp and rear light glow
  headlamp.update(rider.position, rider.rotation.y, (x, z) => world.height(x, z), S.lamp, dt);
  setRiderLights(S.lamp); dust.setLevel(S.level); air.setLevel(S.level);
  if (swap && !(replay && replay.shoot) && swap.step()) takePicture();   // (before anything of this frame goes by which picture it is)
  S.drift(dt, pic.post); { const e = S.camera.matrixWorld.elements; S.march(at, Math.atan2(e[8], e[10]), pic.shadows ? 'high' : pic.post ? 'medium' : 'low', dt); }
  if (WET[3] !== snowWant) setSnow(Math.abs(snowWant - WET[3]) < 0.01 ? snowWant : WET[3] + (snowWant - WET[3]) * (1 - Math.exp(-dt * 1.2)));
  tickWeather(dt); S.camera.getWorldDirection(looking); rain.update(S.camera.position, S.scene.fog.color, P.weather ? RAIN.N[P.weather] : 0, RAIN.CUBE[P.weather] || RAIN.CUBE.medium, looking, dt);
  leafFall.update(dt, S.camera.position, looking, P.weather ? world : null, P.weather); stormFrame();
  drips.update(dt, S.camera.position, looking, (x, z) => (world.terrain.has(x, z) ? world.top(x, z) : NaN), S.scene.fog.color, P.weather ? DRIPS.N[P.weather] : 0);
  sound.snow = WET[3]; sound.rainLevel = snowing() ? 0 : WET[1]; dust.setKind(kickup(WET[0], WET[3])); spray.wet = WET[0] > 0.5; tracks.setWet(WET[0]);
  WEATHER.wet = WET[0]; WEATHER.snow = WET[3];   // wet trails ride differently: less grip (roots and rock slabs most), more drag (bike.js)
  // the haze recedes to the far view's edge once it's in (eased: distant ranges fade up, no pop), labels follow
  hazeNow = easeEdge(hazeNow, world.hazeEdge(S.camera.position.x, S.camera.position.z), dt);
  setHazeEdge(hazeNow); peakLabels.reach = labelReach(hazeNow);
  // valley mist pools in the lowest ground round the rider (re-measured every 2 s as the backdrop and far view fill in)
  if ((mistT -= dt) <= 0) { mistT = 2; mistWant = valleyFloor((x, z) => world.shadeHeight(x, z), S.camera.position.x, S.camera.position.z) ?? mistWant; }
  mistFloor = easeFloor(mistFloor, mistWant, dt); if (mistFloor != null) setMistFloor(mistFloor);
  tickMist(dt, mistFloor != null);
  peakFrame(); lookFrame(still && !replay ? 0 : dt); againHud(); poseFrame(performance.now()); ghostTag(); flagFrame(dt); if (ride && bike && world) trapFrame(still && !replay ? 0 : dt);
  const shooting = replay && (replay.shoot || film);
  if (shooting && !film) { S.renderer.setPixelRatio(photoScale(innerWidth, innerHeight, devicePixelRatio)); S.renderer.setSize(innerWidth, innerHeight, false); }
  S.sky.material.uniforms.post.value = pic.post ? 1 : 0; setHazePost(pic.post, S.renderer.toneMappingExposure, S.eye);
  setSoft(!pic.post && P.glow, windowLight.value, S.lamp);
  beams.update(dt, P.beams, S.camera, S.sunDir, RAYS[0], beamHue.setRGB(SKY_F[42], SKY_F[43], SKY_F[44]), treeShade, landHigh, !!pic.post);
  if (shooting || ++frameNo % renderEvery === 0) {
    riderShadows();
    if (!shooting || film && film.wait > 0) { const to = pic.post ? post.rt : null; ready.look(S.scene, S.camera, to, vital); ready.ahead(S.farScene, S.farCam, to); }
    if (pic.post) {
      // speed blur from ~40 km/h, full by ~85 km/h; none in replays' slow motion or photos
      const want = !P.blur || replay || still || !bike || bike.crashed ? 0 : clamp((bike.speed - 11) / 13, 0, 1) * 0.7;
      post.blur += (want - post.blur) * Math.min(1, dt * 4);
      post.scale = shooting ? 1 : drawnAt() / most();
      post.render(S.scene, S.camera, S.sunDir, (t) => S.draw(t, world && world.farRoot));
    }
    else S.draw(null, world && world.farRoot);
    rideDrawn = true;
  }
  if (film) filmShot(); else if (shooting) { capturePhoto(); resize(); photoFrame = true; }
  if (replay) return;

  // HUD at ~15 Hz
  hudT += dt;
  if (hudT > 0.066) {
    if (isTouch) { fold.tick(hudT, bike.speed, still || tut?.step?.id === 'trails' || !!together.watchTarget() || !!ride.lift); drawFold(); }
    hudT = 0;
    const v = bike.speed * (settings.units === 'imperial' ? 2.23694 : 3.6);
    $('speed').textContent = Math.round(v);
    $('speedUnit').textContent = settings.units === 'imperial' ? 'MPH' : 'KM/H';
    $('alt').textContent = fmtAlt(bike.p.y);
    $('drop').textContent = fmtAlt(Math.max(0, ride.startAlt - bike.p.y));
    // the gates' own clocks: counting down, then your time, which stays up when you are through
    const at = ride.count > 0 ? String(Math.ceil(ride.count)) : ride.run ? (ride.run.state === 'running' ? clockText(ride.run.t) : ride.run.state === 'gate' ? 'GO' : '0:00.0') : ride.lastRun ? clockText(ride.lastRun.time) : null;
    if (at) world.signs.time(at, bike.p.x, bike.p.z);
    if (ride.run && ride.run.state === 'running') {
      $('runTime').textContent = ride.run.judge ? ride.run.judge.marks.total.toFixed(1) : fmtTime(ride.run.t);
      $('runBar').firstElementChild.style.width = `${ride.run.progress * 100}%`;
    }
    updateTrailChip();
    { const l = together.watch ? null : ride.lift ? ride.lift.l : bike.speed < 4 ? nearLiftBottom() : null; if (l || !sideHud()) liftHud(l); }
    miniT++;
    if (miniT % 2 === 0) drawMini();
  }
}
// named summits on the skyline (Settings > Peak names)
const peakLine = (ele, d) => (ele != null ? `${fmtAlt(ele)} · ${fmtLen(d)}` : fmtLen(d));
const PEAK_AVOID = ['hudTL', 'hudTR', 'runBox', 'speedo', 'mini', 'toast', 'prompt', 'result', 'watchBar', 'groupBanner', 'bikeBox'];
let peakAvoid = [], peakAvoidT = 0;
function peakFrame() {
  peakLabels.on = settings.peaks !== '0' && !!world && !(replay && replay.shoot);
  if (!peakLabels.on) { peakLabels.hideAll(); return; }
  // the HUD panels' boxes, a couple of times a second: labels stay off them
  const now = performance.now();
  if (now - peakAvoidT > 400) {
    peakAvoidT = now;
    peakAvoid = PEAK_AVOID.map((id) => $(id)).filter((e) => e && e.offsetParent !== null && !e.classList.contains('hide')).map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
  }
  peakLabels.update(S.camera, (x, z) => world.drawnGround(x, z), innerWidth, innerHeight, peakLine, isTouch || innerWidth < 700, (x, y, z) => world.treeBlock(x, y, z), peakAvoid);
}
// what the tyres are on, for the dirt they throw up (planks are as clean as tarmac)
// your own dirt: it stays on when you change your clothes, and a new place starts clean
let grimeT = 0;
function grimy(dt) {
  if (WET[3] > 0 || grime.value[3] > 0) getSnowy(grime.value, dt, { speed: ride.lift ? 0 : bike.speed, grounded: bike.grounded, onTrail: ride.lift || bike.onTrail }, WET[3], WET[1]);
  if (ride.lift) return; ride.dirtM = (ride.dirtM || 0) + (bike.grounded && !bike.crashed ? bike.speed * dt : 0);
  if (bike.crashed && !ride.fellDirty) fallDirty(grime.value, WET[0], WET[3]); ride.fellDirty = !!bike.crashed;
  if ((grimeT += dt) < 0.2) return; grimeT = 0; if (ride.dirtM > 0) getDirty(grime.value, ride.dirtM, footing(bike.p.x, bike.p.z, bike), WET[0], WET[3]); ride.dirtM = 0;
}
function footing(x, z, o) { const s = world.surface(x, z); s.paved ||= world.onWood(x, z); return { speed: o.speed, grounded: o.grounded, crashed: !!o.crashed, skid: o.skid || 0, onTrail: !!s.onTrail, paved: !!s.paved, loam: s.paved ? 0 : world.loamAt(x, z), bank: s.bank || 0, pool: s.deep > 0 ? Math.min(1, s.deep / 0.3) : !s.road && (s.paved || !s.onTrail) ? 0 : world.poolAt(x, z) }; }
// a rider's rear tyre at work: who is a friend's id, or undefined for you
function print(who, x, z, yaw, skid) {
  const s = world.surface(x, z); if (!prints(s, skid, WET[3]) || world.onWood(x, z)) { tracks.lift(who); return; }
  const f = forwardOf(yaw); tracks.lay(x - f.x * 0.6, z - f.z * 0.6, (px, pz) => world.height(px, pz), skid, undefined, who, inSnow(s, WET[3]));
}
let splashT = 0;   // s until the next slap of water is heard
// wheels in water: yours, your friends' and whoever else rides by (src/stir.js)
function stirFrame(dt) {
  const S = world.stir, go = (id, x, y, z, yaw) => S.wheels(id, x, z, yaw, y - world.height(x, z), dt); if (!ride.lift && !(bike.crashed > 0)) go('me', bike.p.x, bike.p.y, bike.p.z, bike.yaw);
  if (S.near) { for (const r of together.local) if (r.d < 8 && !r.s.lift && !r.s.crashed) go(r.id, r.x, r.s.y, r.z, r.s.yaw); for (const p of passers) if (Math.hypot(p.x - bike.p.x, p.z - bike.p.z) < 8) go(p.id || 'by', p.x, p.y, p.z, p.yaw); }
  S.update(dt, bike.p.x, bike.p.z);
}
// riding: dust, tyre tracks, the rider's pose, the ghost and the camera follow the live bike
// (still: something is open over the ride, so the bike hangs where it is, wheels, legs and camera too)
function riderFrame(dt, now, still = false) {
  splashT = Math.max(0, splashT - dt);
  if (bike.speed > 3 && !still) {
    const f = forwardOf(bike.yaw), o = footing(bike.p.x, bike.p.z, bike); dust.ride(bike.p.x, bike.p.y, bike.p.z, f.x, f.z, o, dt);
    if (o.pool > 0 && o.grounded && !o.crashed && !splashT) { sound.splash(o.pool * Math.min(1, bike.speed / 10)); splashT = 0.16; }
  }
  if (!still) grimy(dt);
  dust.update(dt); if (!bike.crashed && !still) breath(rider, bike.yaw, bike.speed, dt); airs(dt); if (!still) stirFrame(dt);
  if (still) { /* the track goes on from here */ } else if (bike.grounded && !bike.crashed && bike.speed > 1.5) print(undefined, bike.p.x, bike.p.z, bike.yaw, bike.skid); else tracks.lift();
  tracks.update(dt);

  // pose the rider
  rider.position.set(bike.p.x, bike.p.y + (ride.sat = ride.lift ? ride.seat = 0 : still && ride.sat != null ? ride.sat : world.sit(ride, bike.p.x, bike.p.z, dt, bike.yaw, !bike.grounded)), bike.p.z);
  rider.rotation.order = 'YXZ';
  if (!bike.crashed) tumble = null; else if (!still) stepTumble(dt);
  rider.rotation.set(bike.pitch, bike.yaw, -bike.lean);
  ride.legs ||= new Legs(); if (!still) ride.crank = ride.legs.step(dt, { pedal: inp.pedal > 0, speed: bike.speed, sprint: inp.sprint, lean: bike.lean, grounded: bike.grounded, crashed: bike.crashed > 0, top: bikeOf(bike.kind).top });
  if (!still) riderPose(bike, dt); if (!still) airborne.step(dt, !bike.grounded && !bike.crashed, drawPitch(bike), bike.lean);
  ride.foot ||= new FootDown(); if (ride.lift) ride.foot = new FootDown(); else if (!still) ride.foot.step(dt, { speed: bike.speed, pedal: inp.pedal > 0, grounded: bike.grounded, crashed: bike.crashed > 0 }, { x: bike.p.x, y: rider.position.y, z: bike.p.z, yaw: bike.yaw }, (x, z) => world.top(x, z));
  if (!still) together.hands(dt, bike, field.on ? null : passer);
  ballFrame(still ? 0 : dt, now); fireFrame(dt); noteFrame(now); bagFrame(still ? 0 : dt); pumpFrame(still ? 0 : dt, now); motorFrame(still ? 0 : dt);
  ride.dab ||= new Dab(); if (!still) ride.dab.step(dt, { speed: bike.speed, lean: bike.lean, skid: bike.skid, grounded: bike.grounded && !ride.lift, crashed: bike.crashed > 0, free: !bike.man });
  poseRider(rider, { foot: ride.foot, dab: ride.dab, wheel: bike.wheel, crank: ride.crank, crouch: Math.max(bike.charge, bike.grounded ? pose.absorb : 0.25), steer: bike.steer, ...pose, lean: bike.lean, fwdLean: bike.up > 0 ? 0 : inp.lean, wind: bike.speed, air: airborne.k, airRef: airborne.ref, airRoll: airborne.roll, up: bike.up, sign: together.sign.pose, style: bike.sty });
  drawBalance(!replay && !ride.lift);
  if (tumble) poseFallen(rider, tumble.p, tumble.o, tumble.t, bike.wheel);
  if (ride.lift && ride.lift.kind) hangBike(ride.lift.kind);
  together.update(dt, now); world.level(bike.p.y); if (!still && !ride.lift && !ride.hold && !(ride.count > 0)) company.tick(recorder.t, together.local.filter((r) => r.f).map((r) => ({ id: r.id, d: r.d, who: r, f: r.f })));
  trackProgress(dt, now);
  world.setRun(ride.run ? ride.run.route : null);
  // ghost
  const rides = still ? null : riding();
  if (still) { /* waits with you */ } else if (rides) {
    const { line, every, t } = rides; if (rides.of.rival && rides.of.rival.flat) { const R = rides.of.rival; (R.over ||= new Overground(ofGhost(R.ghost, every), landOf())).near(t); } const g = ghostAt(line, t, every);
    ghostModel.visible = !!g && !g.done;
    if (g) {   // it rides its line: nose up and down with it, leaning into the turns, pedalling where that took pedalling (src/legs.js)
      const m = ghostMotion(line, t, every, ghostAt), u = ghostModel.userData; if (u.run !== rides.of) { u.run = rides.of; u.legs = new Legs(); u.eye = new Pedalling(); u.posture = new Posture(); u.wheel = 0; }
      u.wheel += m.speed / WHEEL_R * dt; const crank = u.legs.step(dt, { pedal: u.eye.see(dt, m.speed, m.pitch), speed: m.speed, lean: m.lean }), sits = u.posture.step(dt, { kind: u.kind, speed: m.speed, pitch: m.pitch, pedal: u.legs.turning });
      world.level(g.y); ghostModel.position.set(g.x, g.y + world.sit(u, g.x, g.z, dt, g.yaw, g.y - world.height(g.x, g.z) > 0.3), g.z); ghostModel.rotation.set(m.pitch, g.yaw, -m.lean, 'YXZ'); poseRider(ghostModel, { ...sits, wheel: u.wheel, crank, lean: m.lean, look: clamp(m.turn * 0.3, -0.5, 0.5), wind: m.speed });
    }
  } else ghostModel.visible = false;

  setFirstPerson(rider, camMode === 1 && !bike.crashed && !together.watch);
  if (!still || camInit || together.watch || ride.lift || openPanel === 'settings' || pan) { updateCamera(dt); if (pan) panCamera(); }   // (Settings: a new camera height shows at once)
}
// a crash (src/fall.js): rider and bike fall each their own way from the pose they were last drawn in. The last KEPT falls stay,
// for the replays.
let tumble = null, fallNo = 0; const falls = new Map(), KEPT = 60;
function startTumble(b) {
  tumble = new Fall(jointsOf(rider), b.v, b.lean < 0 ? -1 : 1); keepFall(tumble);
}
function keepFall(f) { f.id = ++fallNo; falls.set(f.id, { track: f.track, o: f.o }); if (falls.size > KEPT) falls.delete(falls.keys().next().value); }
function stepTumble(dt) {
  if (!tumble) startTumble(bike);
  tumble.step(world, dt); thuds(tumble, 1);
}
// where a body or a bike comes down it knocks up dust, and is heard (near: 1 for you, less for a friend further off)
function thuds(fall, near) { for (const k of fall.heard()) { if (world.bag(k.x, k.z)) { if (near > 0.05) sound.flop(k.speed * near * 0.4); continue; } dust.emit(k.x, k.y, k.z, Math.min(10, Math.round(k.speed * 1.6)), 1.1, 0.6); if (near > 0.05) sound.thud(k.speed * near, k.bike); } }
// the rider's pose beyond the bike's attitude: suspension travel, the front wheel's real steering angle,
// pumping, standing to sprint and looking into the turn (also recorded for replays)
const pose = { suspF: 0, suspR: 0, steerAngle: 0, stance: 0.4, look: 0, stand: 0, absorb: 0, absorbV: 0 };
function riderPose(b, dt) {
  const [sagF, sagR] = sagOf(b); pose.suspF = b.suspF - sagF; pose.suspR = b.suspR - sagR;
  const hs = Math.hypot(b.v.x, b.v.z);
  pose.steerAngle = b.grounded && !b.crashed ? b.steer * (0.6 - 0.48 * clamp(hs / 15, 0, 1)) : b.steer * 0.12;
  pose.stance = b.stance;
  pose.look += (clamp((b.grounded ? b.yawRate || 0 : 0) * 0.3, -0.5, 0.5) - pose.look) * Math.min(1, dt * 5);
  pose.stand += ((inp.sprint && ride.legs.turning ? 1 : 0) - pose.stand) * Math.min(1, dt * 6);
  // on the saddle or over it, forward or back (src/posture.js)
  Object.assign(pose, (ride.posture ||= new Posture()).step(dt, { kind: b.kind, speed: hs, pitch: b.grounded ? b.pitch : 0, pedal: ride.legs.turning, brake: b.brakeOn, rough: b.rough, grounded: b.grounded && !ride.lift, crashed: b.crashed > 0, busy: !!(inp.sprint && ride.legs.turning) || b.pumping || b.charge > 0 || !!b.man }));
  // legs soak up a landing: a quick knee bend that springs back (kicked in onEvent)
  pose.absorbV += (-pose.absorb * 90 - pose.absorbV * 13) * dt; pose.absorb = clamp(pose.absorb + pose.absorbV * dt, 0, 1);
}
// how many things you have strung together, from the third on
const BAL = { H: 112, TOP: MANUAL.OVER, ZONE: 0.13 }; let balOn = false, balT = '';
// the needle beside you while the front wheel is up
function drawBalance(show) {
  const el = $('bal'), m = bike && bike.man, on = !!(show && m && m.t > 0.12); if (on !== balOn) { balOn = on; el.classList.toggle('on', on); if (on) { const at = 1 - MANUAL.AT / BAL.TOP; el.firstChild.style.top = `${((at - BAL.ZONE) * 100).toFixed(1)}%`; el.firstChild.style.height = `${(BAL.ZONE * 200).toFixed(1)}%`; } }
  if (!on) return;
  el.children[1].style.transform = `translateY(${((1 - Math.min(1, bike.up / BAL.TOP)) * BAL.H).toFixed(1)}px)`; el.classList.toggle('edge', bike.up > BAL.TOP * 0.86 || (m.t > 0.7 && bike.up < BAL.TOP * 0.14));
  const t = m.t >= MANUAL.COUNT ? m.t.toFixed(1) : ''; if (t !== balT) el.lastChild.textContent = balT = t;
}
// a trick you have not landed yet, after a jump that had the time for it: a word on how, now and then, and never while you race
let tipAt = 0;
function trickTip(ev) {
  const now = performance.now(), told = +settings.tricktips || 0; if (ev.airtime < 0.8 || told >= 8 || now - tipAt < 60000 || (tut && !tut.done) || ride.run || describeLanding(ev).some((w) => w !== 'Gap' && w !== 'Drop' && w !== 'Hip')) return;
  const t = BOOK.find((b) => ['whips', 'barspins', 'nohanders', 'tailwhips', 'supermans'].includes(b.stat) && !progress.stats[b.stat]); if (!t) return;
  tipAt = now; settings.tricktips = String(told + 1); saveSettings(); toast(`${t.name}: ${worded(t, isTouch).replace(/<\/?(kbd|b)>/g, '')}`, 5000);
}
// the first few gap jumps and drops you come to: a word while there is still time to pedal
// the see-saws turn under whoever is on them (src/seesaw.js): you step by step with the bike, the others where they are seen; in a replay under who rode then
const weighs = { you: { x: 0, z: 0, vx: 0, vz: 0, air: false }, all: [], others: [] };
const sawRider = (x, z, yaw, speed, air, y) => ({ x, z, vx: -Math.sin(yaw) * speed, vz: -Math.cos(yaw) * speed, air, y });
function sawFrame(dt) {
  if (!world.bridges.saws.length) return; const W = weighs;
  W.others = replay ? [replay.f, ...replay.past.map((p) => p.f)].map((f) => sawRider(f.x, f.z, f.yaw, f.speed, false, f.y)) : [...together.local.filter((r) => !r.s.lift && !r.s.crashed).map((r) => sawRider(r.x, r.z, r.s.yaw, r.s.speed, r.s.air)), ...passers.map((p) => sawRider(p.x, p.z, p.yaw, p.speed, p.air > 0.05))];
  if (dt > 0) sawStep(dt, replay || ride.lift ? null : bike, !!replay); else W.all.length = 0;
}
function sawStep(dt, b = bike, exact = false) {
  if (!world.bridges.saws.length) return; const { you, all, others } = weighs; all.length = 0; if (b && !b.crashed) { you.x = b.p.x; you.z = b.p.z; you.vx = b.v.x; you.vz = b.v.z; you.air = !b.grounded; all.push(you); } all.push(...others);
  for (const h of world.bridges.sway(all, dt, exact) || []) { const d = Math.hypot(h.x - bike.p.x, h.z - bike.p.z); if (d > 40) continue; const k = Math.min(1, h.rate / 1.8) / (1 + d / 8); sound.plank(k); if (d < 15 && h.rate > 1.2) dust.emit(h.x, world.terrain.height(h.x, h.z, true), h.z, 6, 0.8, 0.5); }
}
// paragliders, shooting stars, the rainbow after rain (src/skylife.js): fetched once you ride
let skyLife = null, skyLoad = null, skyKey = ''; const LIVELY = { none: 0, low: 0.6 };
function skyFrame(dt) {
  if (!skyLife) { if (!skyLoad && ride && !ride.hold) skyLoad = import('./skylife-look.js').then((M) => { skyLife = new M.SkyLife(S.scene, S.farScene); }, () => { setTimeout(() => { skyLoad = null; }, 20000); }); return; }
  const p = ride && ride.place; if (!p) return; const key = placeKey(p.lat, p.lon); if (key !== skyKey) { skyKey = key; skyLife.leave(); }
  skyLife.update({ dt, secs: clock.date() / 1000, key, lat: p.lat, lon: p.lon, light: S.light, sun: S.sunDir, sunColor: S.sun.color, eye: S.camera.position, ground: (x, z) => world.shadeHeight(x, z), raining: WET[1] > 0 && !snowing(), much: LIVELY[P.life || 'none'] ?? 1, ms: skyMs, size: [vw() * S.ratio, vh() * S.ratio], far: !!(world.farRoot && world.farRoot.visible && world.farRoot.children.length) });
}
// the storm: its flash in the picture's exposure (the clouds', the land's and the haze's at once), the bolt (src/storm-look.js), its thunder from where it struck
const storm = new Storm(), lessMotion = matchMedia('(prefers-reduced-motion: reduce)'); let boltLook = null, boltLoad = null;
function stormFrame() {
  const on = storming && ride && ride.place && !(world && world.fun), c = S.camera.position; if (!on) { if (storm.key) { storm.stop(); S.setFlash(0); if (boltLook) boltLook.update(null); } return; }
  const R = storm.tick(placeKey(ride.place.lat, ride.place.lon), clock.date() / 1000, c.x, c.z), calm = lessMotion.matches ? STORM.CALM : 1; S.setFlash(R.light * calm);
  if (!boltLook && !boltLoad) boltLoad = import('./storm-look.js').then((M) => { boltLook = new M.Lightning(S.scene); }, () => { boltLoad = null; });
  if (boltLook) boltLook.update(R.strike, R.age, c, (x, z) => world.shadeHeight(x, z), calm);
  const e = S.camera.matrixWorld.elements; for (const h of R.heard) sound.thunder({ ...thunderOf(h.d), pan: ((h.x - c.x) * e[0] + (h.z - c.z) * e[2]) / h.d, seed: h.s.seed });
}
let gapAt = 0, leapt = null;   // leapt: where you left the ground
function gapTip(dt) {
  if ((gapAt -= dt) > 0 || drill) return; gapAt = 0.3;
  if (bike.grounded && bike.speed > 1 && (+settings.sawtips || 0) < 3 && !(tut && !tut.done) && sawAhead(world.bridges.saws, bike.p, forwardOf(bike.yaw), SEESAW.TIP)) { gapAt = 30; settings.sawtips = String((+settings.sawtips || 0) + 1); saveSettings(); toast('See-saw ahead: roll up it slowly. Past the middle it tips and lets you down.', 4200); return; } const log = bike.grounded && bike.speed > 1 && (+settings.logtips || 0) < 3 && !ride.run && !(tut && !tut.done) ? logAhead(world.bridges.logs, bike.p, forwardOf(bike.yaw)) : null;
  if (log) { gapAt = 45; settings.logtips = String((+settings.logtips || 0) + 1); saveSettings(); toast(`Log ride ahead on your ${log.left ? 'left' : 'right'}: steer onto its ramp, then let go and roll along the top.`, 4600); return; } const told = +settings.gaptips || 0; if (told >= 3 || !bike.grounded || bike.speed < 3 || ride.run || (tut && !tut.done)) return;
  const dir = forwardOf(bike.yaw), f = gapAhead(world.features, bike.p, dir), hip = f ? null : hipAhead(world.features, bike.p, dir, AHEAD), wall = f || hip ? null : wallAhead(world.features, bike.p, dir, AHEAD); if (!f && !hip && !wall) return; gapAt = 45; settings.gaptips = String(told + 1); saveSettings(); toast(wall ? `Wall ride ahead: keep your speed and it carries you round. Steer ${wall.right ? 'right' : 'left'} as you reach it to go higher.` : hip ? `Hip ahead: the landing goes ${hip.right ? 'right' : 'left'}. Turn the bike that way in the air.` : f.kind === 'drop' ? 'Drop ahead. Ride off it, or roll down it slowly.' : 'Gap jump ahead. Fly over the pit, or roll through it slowly.', 4000);
}
// how far you flew off a jump, and the flags where you and your friends came down furthest (src/farflag.js)
const fmtFar = (m) => (settings.units === 'imperial' ? `${Math.round(m * 3.281)} ft` : `${m.toFixed(1)} m`);
const farBook = new FarBook(localStorage), flags = new Flags({ scene: S.scene, book: farBook, colour: (j) => COLORS.jersey[j] || '#1f6feb', mine: () => settings.jersey });
function flewFar(from) {
  const m = from && ride && ride.frame && measure(world.features, from, bike.p); if (!m) return null;
  const g = ride.frame.toGeo(m.f.x, m.f.z), r = farBook.land(g.lat, g.lon, m.s, m.d), c = together.crew;
  if (c && r.row.me) c.far(`${m.f.trail}|${Math.round(m.f.x)}|${m.s}`, { lat: g.lat, lon: g.lon, s: m.s, d: r.row.me });
  if (!settings.flagtip && r.first && !(tut && !tut.done)) { settings.flagtip = '1'; saveSettings(); toast('A flag marks where you came down. It moves when you fly further.', 4000); }
  if (r.past) { sound.chime(); toast(`Furthest here: ${fmtFar(m.d)}. That beats ${r.past.name}'s ${fmtFar(r.past.d)}.`, 3200); } return r;
}
function friendFlew(d) {
  const r = farBook.hear({ id: d.id, name: d.name, jersey: d.jersey }, d), x = ride && ride.frame ? ride.frame.toLocal(d.lat, d.lon) : null; if (!r.lead || !x || !bike) return;
  if (r.past || Math.hypot(x.x - bike.p.x, x.z - bike.p.z) < 150) toast(r.past ? `${d.name} beat your flag: ${fmtFar(d.d)} to your ${fmtFar(r.past)}` : `${d.name} set a flag at ${fmtFar(d.d)}`, 2800);
}
// the speed traps beside the trails (src/radar.js): they read whoever comes, and remember how fast you and your friends were
const trapBook = new FarBook(localStorage, TRAPS), trapAt = (t) => (t.geo ||= ride.frame.toGeo(t.p.x, t.p.z));
function trapBest(t) {
  const unit = settings.units === 'imperial' ? 'MPH' : 'KM/H', g = ride && ride.frame && trapAt(t), r = g && trapBook.row(g.lat, g.lon, 1); if (!r || !(r.me || r.top)) return unit;
  const top = r.top && r.top.d > r.me ? r.top : null; return `${top ? top.name.toUpperCase() : 'BEST'} ${dayUnits.speed(top ? top.d : r.me).toUpperCase()}`;
}
function trapFrame(dt) {
  const T = world.traps; if (!T.up.length || !ride.frame) return; T.best = trapBest; T.inUnits = (v) => v * (settings.units === 'imperial' ? 2.23694 : 3.6);
  const by = T.up.some((t) => Math.hypot(t.p.x - bike.p.x, t.p.z - bike.p.z) < 160), riders = !by ? [] : replay ? [replay.f, ...replay.past.map((p) => p.f)] : [...(ride.lift ? [] : [{ x: bike.p.x, z: bike.p.z, speed: bike.speed }]), ...together.local.filter((r) => !r.s.lift).map((r) => ({ x: r.x, z: r.z, speed: r.s.speed })), ...passers];
  const got = T.step(dt, riders, replay || ride.lift || ride.hold || bike.crashed ? null : { x: bike.p.x, z: bike.p.z, v: bike.speed }); if (!got || got.v < TRAPS.LEAST) return;
  const g = trapAt(got.t), r = trapBook.land(g.lat, g.lon, 1, got.v), c = together.crew; got.t.blink = r.best && !r.first; if (c) c.far(`trap|${g.lat}|${g.lon}`, { lat: g.lat, lon: g.lon, s: 1, d: r.row.me }, 'trap');
  if (ride.run && ride.run.judge || (tut && !tut.done)) return; sound.split(r.best); pop(dayUnits.speed(got.v), trapWords(r, dayUnits.speed).replace(/[&<>]/g, ''), 'trap');
}
function trapHeard(d) {
  const r = trapBook.hear({ id: d.id, name: d.name, jersey: d.jersey }, d), x = ride && ride.frame ? ride.frame.toLocal(d.lat, d.lon) : null; if (!r.lead || !x || !bike) return;
  if (r.past || Math.hypot(x.x - bike.p.x, x.z - bike.p.z) < 200) toast(r.past ? `${d.name} beat you through the speed trap: ${dayUnits.speed(d.d)} to your ${dayUnits.speed(r.past)}` : `${d.name} came through the speed trap at ${dayUnits.speed(d.d)}`, 2800);
}
// The viewpoints of this mountain (src/lookout.js): who stops at the bench has found it, and may have a look round from there
const viewBook = new Views(localStorage); let lookAt = null, lookDone = null, pan = null;
const lookGeo = (o) => (o.geo ||= ride.frame.toGeo(o.x, o.z)), viewFound = (o) => { const g = lookGeo(o); return viewBook.has(g.lat, g.lon); };
const mapViews = () => (world && world.looks && ride && ride.frame ? world.looks.map((o) => ({ x: o.x, z: o.z, name: o.name, found: viewFound(o) })) : []);
function lookFrame(dt) {
  const L = (world && ride && ride.frame && world.looks) || [], calm = L.length && bike && !replay && !ride.lift && !ride.hold && !bike.crashed && !racing() && !(tut && !tut.done) && !together.watch;
  let o = null, d = VIEWS.NEAR; if (calm) for (const q of L) { const e = Math.hypot(q.x - bike.p.x, q.z - bike.p.z); if (e < d) { d = e; o = q; } } if (!o) lookDone = null;
  lookAt = o && (bike.speed < VIEWS.SLOW || o === lookAt && bike.speed < VIEWS.SLOW * 2) ? o : null;
  if (lookAt) { const g = lookGeo(lookAt); if (viewBook.find(g.lat, g.lon)) { const n = L.filter(viewFound).length; sound.chime(true); toast(n === L.length ? `Every viewpoint here found: ${n} of ${n}` : `${lookAt.name || 'Viewpoint'} found: ${n} of ${L.length}`, 3200); profile.badge(); } }
  if (pan) { pan.t += dt; if (!lookAt || pan.o !== lookAt || pan.t >= VIEWS.LONG || openPanel || tmap.isOpen || inp.pedal || inp.brake || Math.abs(inp.steer) > 0.2 || inp.hop) panEnd(); }
}
function lookRound() { pan = { o: lookAt, t: 0, y: world.ground(lookAt.x, lookAt.z) }; $('again').classList.add('hide'); document.body.classList.add('looking'); }
function panEnd() { if (!pan) return; lookDone = pan.o; pan = null; camInit = true; document.body.classList.remove('looking'); }
addEventListener('pointerdown', () => panEnd(), true);
// the riding camera's picture is where it eases from and back to
const _pe = new THREE.Vector3(), _pq = new THREE.Quaternion(), _pc = new THREE.PerspectiveCamera();
function panCamera() {
  const v = panAt({ ...pan.o, y: pan.y }, pan.t), g = world.ground(v.eye.x, v.eye.z); _pe.set(v.eye.x, Math.max(v.eye.y, (Number.isFinite(g) ? g : pan.y) + 1.5), v.eye.z);
  _pc.position.copy(_pe); _pc.lookAt(v.look.x, v.look.y, v.look.z); _pq.copy(_pc.quaternion); S.camera.position.lerp(_pe, v.k); S.camera.quaternion.slerp(_pq, v.k);
}
// the trail's own tune (src/tune.js, src/band.js), when music is on: from the top as the clock starts, and another trail's at the end of a phrase
let band = null, Band = null, tuneT = 0, tuneRun = null, tuneCalm = 0;
function musicFrame(dt, still) {
  const lv = soundWanted() ? +settings.music || 0 : 0, c = sound.ctx; if (band && (!lv || band.c !== c)) { if (band.c === c) band.stop(); band = null; } if (!lv) { musicTip(dt, still); return; } if (!sound.live()) return;
  if (!Band) { Band = 1; import('./band.js').then((m) => { Band = m.Band; }, () => { Band = null; settings.music = '0'; }); } if (typeof Band !== 'function') return;
  const r = ride.run, on = r && r.state === 'running'; if (!band) { band = new Band(c, sound.master); tuneT = 0; tuneRun = on ? r : null; }
  if (on && r !== tuneRun) { tuneRun = r; band.play(r.route.name, true); } else if ((tuneT -= dt) <= 0) { tuneT = 1; const s = r || ride.lift ? null : world.surface(bike.p.x, bike.p.z), n = r ? r.route.name : s && s.onTrail && s.trail && s.trail.name; if (n || !band.tune) band.play(n || ride.place.name); }
  const f = replay ? replay.f : null, calm = !!(openPanel || ride.lift || (still && !replay) || ride.hold); band.frame(dt, { speed: f ? f.speed : bike.speed, air: f ? f.y - world.height(f.x, f.z) > 0.25 : !bike.grounded && !bike.crashed && !ride.lift, calm, race: !!on && !replay }, lv, together.voice.on && together.voice.talking().length ? 0.35 : 1);
}
// told once, while nothing else goes on
function musicTip(dt, still) { if (settings.musictip || !soundWanted() || still || replay || ride.run || ride.lift || openPanel || bike.speed > 1 || (tut && !tut.done)) return; if ((tuneCalm += dt) < 45) return; settings.musictip = '1'; saveSettings(); toast('Every trail has its own tune. You can switch music on in Settings.', 5000); }
let farEl = null;
function flagFrame(dt) {
  const out = ride && bike && world, q = flags.update(dt, out ? world : null, out ? ride.frame : null, S.camera.position, looking), v = ghostAtNDC;
  const there = q && !replay && (v.set(q.x, q.y + FAR.POLE + 0.3, q.z).project(S.camera), v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1); if (!there) { if (farEl) farEl.style.display = 'none'; return; }
  if (!farEl) { farEl = document.createElement('div'); farEl.className = 'rtag far'; farEl.innerHTML = '<b><span></span><small></small></b>'; $('tags').appendChild(farEl); }
  const [who, far] = farEl.firstChild.children, name = q.mine ? 'You' : q.name, d = fmtFar(q.d); if (who.textContent !== name) who.textContent = name; if (far.textContent !== d) far.textContent = d;
  farEl.style.display = ''; farEl.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
}
// "Again" (src/again.js): the jump you just rode, or where you just crashed, once more
const again = new Again(); let againKey = '';
const racing = () => { const r = ride && ride.run; return !!r && r.state !== 'done' && !!(r.race || ride.gateAt || stages.on); };
function goAgain() {
  if (!ride || !bike || ride.hold || $('again').classList.contains('hide')) return; if (drill) { if (drill.offer) { $('again').classList.add('hide'); drillStart(drill); } return; }
  const own = !!againOffer(); if (!own && againKey[0] === 'v' && lookAt) { lookRound(); return; } const from = own ? again.take() : again.join(); if (!from) { const g = bags.invited(fireSecs()), u = !g && pumps.invited(fireSecs()); if (g) { bags.asked = null; $('again').classList.add('hide'); toBag(g.b); } else if (u) { pumps.asked = null; $('again').classList.add('hide'); toPump(u.b); } else toFire(); return; }
  $('again').classList.add('hide'); hopTo(from.x, from.z, from.yaw, null, from.v);
}
// on a run only a crash is worth giving it up for, in a race nothing is
const idle = (r) => !r || r.state === 'done' || r.state === 'gate';   // (at the open gate nothing is timed yet)
const againOffer = () => { const o = again.offer, r = ride && ride.run; return o && !racing() && (o.fell || idle(r)) ? o : null; };
function againHud() {
  const free = ride && bike && !replay && !ride.lift && !ride.hold && !(tut && !tut.done) && !document.body.classList.contains('watching') && $('prompt').classList.contains('hide') && $('result').classList.contains('hide');
  const due = free && drill && drill.offer ? drill : null, calm = free && !drill && idle(ride.run), o = free && !drill && againOffer(), v = free && !drill && !o && !pan && lookAt && lookAt !== lookDone ? lookAt : null, q = calm && !o && !v && again.asked || null, g = calm && !o && !v && !q && (bags.invited(performance.now() / 1000) || pumps.invited(performance.now() / 1000)) || null, w = calm && !o && !v && !q && !g && fires.invited(performance.now() / 1000) || null, key = due ? `d${due.n}` : v ? `v${v.id}` : g ? `g${g.name}` : o ? `o${o.fell}${again.mine(o) ? again.at.n : 0}` : q ? `q${q.name}` : w ? `w${w.name}` : '';
  if (key !== againKey) {
    againKey = key; $('again').classList.toggle('hide', !key); if (!key) return;
    $('againText').textContent = due ? drillWords(due.out, due.who) : v ? v.name || 'Viewpoint' : g ? (pumps.all.includes(g.b) ? pumpWords : bagWords)(g.name) : w ? fireWords(w.name) : q ? `${q.name} is working on a jump` : again.mine(o) ? `Try ${again.at.n} done` : o.fell ? 'Crashed here' : 'That jump'; $('againDo').textContent = due ? 'Once more' : v ? 'Look round' : g || w ? 'Ride there' : q ? 'Join in' : 'Again';
  }
  const tell = again.news(), c = together.crew; if (tell && c && ride && ride.frame) { const g = ride.frame.toGeo(tell.x, tell.z); if (c.again({ lat: g.lat, lon: g.lon, yaw: tell.yaw, v: tell.v })) again.told(); }
}
function friendAgain(d) {
  const x = ride && ride.frame && ride.frame.toLocal(d.lat, d.lon); if (!x || !(Math.hypot(x.x, x.z) < MAP_R)) return;
  again.ask(d.name, { x: x.x, z: x.z, yaw: d.yaw, v: d.v }); sound.chime(); if (!idle(ride.run)) toast(`${d.name} is working on a jump`, 2600);
}
$('againGo').onclick = () => goAgain();
// Snowballs (src/snowball.js): at whoever rides near, where snow lies
const balls = new Snowballs({
  splash: (x, y, z) => { dust.emit(x, y - 0.1, z, 14, 1.1, 1, 1); if (bike && Math.hypot(x - bike.p.x, z - bike.p.z) < 25) sound.slap(1.5); },
  hit: (id, b) => {
    const r = ballRiders().find((q) => q.id === id), k = balls.tally.get(id), local = id === 'local'; snowOn(id); if (local && passer) passer.sign.start('fist'); else if (together.crew) together.crew.ballHit(b.i, id);
    sound.chime(); toast(`${local ? 'Got them' : `You got ${r ? r.name : 'them'}`}${k > 1 ? `, ${k} so far` : ''}`, 1600);
  },
}).build(S.scene);
let ballT = 0, ballSeen = -1e9;
const ballRiders = () => [...together.local.filter((r) => r.d < 80 && !r.s.away).map((r) => ({ id: r.id, name: r.name, x: r.x, y: r.s.y, z: r.z, yaw: r.s.yaw, speed: r.s.lift ? 0 : r.s.speed })), ...(passer && !field.on ? [{ id: 'local', name: '', x: passer.x, y: passer.y, z: passer.z, yaw: passer.yaw, speed: passer.speed }] : [])];
const canThrow = () => !!(ride && bike && world && !replay && !ride.hold && WET[3] > BALL.SNOW && !(bike.crashed > 0) && !document.body.classList.contains('watching'));
const snowOn = (id) => { const m = id === 'local' ? passer && passer.model : together.models.get(id), g = m && m.userData.grime; if (g) splat(g.value); };
function throwBall() {
  if (!canThrow()) return; const me = { x: bike.p.x, y: bike.p.y, z: bike.p.z, yaw: bike.yaw, speed: ride.lift ? 0 : bike.speed }, b = balls.throw(me, pickTarget(me, ballRiders()), performance.now()); if (!b) return;
  together.sign.start('throw', 1); const g = ride.frame.toGeo(b.p.x, b.p.z); if (together.crew) together.crew.ball({ lat: g.lat, lon: g.lon, h: b.p.y - world.height(b.p.x, b.p.z), v: b.v, i: b.i, g: b.g === 'local' ? null : b.g });
}
// a friend's, on its way
function ballFrom(d) {
  if (!canThrow() && !(ride && world && WET[3] > BALL.SNOW)) return; const l = ride.frame.toLocal(d.lat, d.lon); if (!(Math.hypot(l.x - bike.p.x, l.z - bike.p.z) < 150)) return;
  const m = together.models.get(d.id), me = together.crew && d.g === together.crew.me.id, r = me ? bike : ballRiders().find((q) => q.id === d.g), yaw = r && r.yaw; if (m) m.userData.spin.sign.start('throw', 1);
  balls.heard(d.id, d, { x: l.x, y: world.height(l.x, l.z) + d.h, z: l.z }, r ? [-Math.sin(yaw) * r.speed, -Math.cos(yaw) * r.speed] : null);
}
function ballHit(d) {
  balls.gone(d.id, d.i); if (!ride || !bike || !(WET[3] > BALL.SNOW)) return;
  if (!(together.crew && d.w === together.crew.me.id)) { const r = ballRiders().find((q) => q.id === d.w); if (r) { snowOn(d.w); balls.h.splash(r.x, r.y + 1, r.z); } return; }
  splat(grime.value); balls.h.splash(bike.p.x, bike.p.y + 1, bike.p.z); toast(`${d.name} got you with a snowball`, 1800); if (navigator.vibrate) try { navigator.vibrate(30); } catch { /* not allowed */ }
}
function ballFrame(dt, now) {
  if (replay || !world) balls.reset(); else { if (dt && balls.all.length) balls.step(dt, ballRiders(), (x, z) => world.height(x, z)); balls.draw(S.camera.position); }
  if (now - ballT < 200) return; ballT = now;
  if (canThrow() && pickTarget({ x: bike.p.x, z: bike.p.z, yaw: bike.yaw }, ballRiders())) ballSeen = now;
  $('ballBtn').classList.toggle('hide', !canThrow() || now - ballSeen > 2500); $('ballBtn').classList.toggle('wait', !balls.ready(performance.now()));
}
$('ballBtn').onclick = () => throwBall();
// ---------- campfires (src/campfire.js) ----------
const fires = new Campfires(); let fireT = 0, sideNow = null, rings = [], fireLook = null;
const fireSecs = () => performance.now() / 1000, fireGround = (x, z) => (world && world.terrain.has(x, z) ? world.ground(x, z) : null);
const canLight = () => !!(ride && bike && world && mode === 'ride' && !replay && !ride.lift && !ride.hold && idle(ride.run) && !(ride.count > 0) && !(bike.crashed > 0) && !document.body.classList.contains('watching'));
// ring: the camp's you stand at; without: that one if there is any, else on the spot. true when it burns
function lightFire(ring = null) {
  if (!canLight()) { if (!ring) toast(ride && ride.run ? 'Finish your run first, then light a fire.' : 'Not right now.', 2400); return false; }
  if (bike.speed > FIRE.SLOW * 2) { toast('Stop first, then light the fire.', 2400); return false; }
  const now = fireSecs(), near = ring || fires.ring(bike.p.x, bike.p.z, rings), at = near || firePlace({ x: bike.p.x, z: bike.p.z, yaw: bike.yaw }, (x, z, steep) => world.fireRoom(x, z, steep));
  if (!at) { toast('No level, free ground here. Roll a little off the trail.', 2800); return false; }
  if (fires.at(at.x, at.z, now)) return false; const g = ride.frame.toGeo(at.x, at.z), c = together.crew; if (c && !c.fire({ lat: g.lat, lon: g.lon, s: FIRE.BURN })) { toast('One fire at a time. Give it a moment.', 2200); return false; }
  fires.light('me', at.x, at.z, now, { own: true, ring: !!near }); sideNow = null; fireT = 0; together.sign.start('point'); if (c && c.peers.size) toast('Your friends see where it burns.', 2400); return true;
}
// a friend's
function friendFire(d) {
  const x = ride && ride.frame && ride.frame.toLocal(d.lat, d.lon), now = fireSecs(); if (!x || !bike || !(Math.hypot(x.x, x.z) < MAP_R)) return false;
  const { f, news } = fires.light(d.id, x.x, x.z, now, { s: d.s, ring: world.fireRings(x.x, x.z, 4).length > 0 }); fireT = 0; if (!news) return false;
  if (Math.hypot(f.x - bike.p.x, f.z - bike.p.z) > FIRE.SEAT * 2) fires.ask(d.name, f, now); if (!idle(ride.run)) toast(fireWords(d.name), 2600); sound.chime(); return true;
}
function toFire() {
  const f = fires.invited(fireSecs()); if (!f) return; fires.asked = null; $('again').classList.add('hide');
  const seat = () => seatAt(f, together.local.map((r) => ({ x: r.x, z: r.z })), (x, z) => !world.treeHit(x, (world.ground(x, z) || 0) + 0.6, z) && !world.wet(x, z)), q = seat(); hopTo(q.x, q.z, q.yaw, seat);
}
// by an air bag, and not at its start already: another go
function sideBag(free) { const b = free && bags.all.length ? bags.at(bike.p.x, bike.p.z, BAG.NEAR) : null, q = b && bagStart(b); return b && Math.hypot(q.x - bike.p.x, q.z - bike.p.z) > 6 ? { text: 'Air bag', do: 'To the start', go: () => toBag(b) } : null; }
// standing about on a pump track: back to its line
function sidePump(free) { const b = free && pumps.all.length && bike.speed < 1.5 ? pumps.at(bike.p.x, bike.p.z, 6) : null, q = b && startOf(b); return b && Math.hypot(q.x - bike.p.x, q.z - bike.p.z) > 6 ? { text: 'Pump track', do: 'To the line', go: () => toPump(b) } : null; }
// on foot up a steep climb: the electric bike, and at the top of it your own again (src/emotor.js)
const climb = new ClimbOffer(); let climbSays = '';
function sideClimb(free) {
  if (!free || !climbSays || (tut && !tut.done)) return null; const own = climb.was;
  return climbSays === 'up' ? { text: 'Steep climb', do: 'Take the electric bike', go: () => { const k = bike.kind; equip('bike', 'electric'); climb.took(k); } } : { text: 'Top of the climb', do: `Back to the ${BIKES[own].name.toLowerCase()}`, go: () => { climb.was = null; equip('bike', own); } };
}
// the tyres for the day's ground (src/setup.js)
const tyreOffer = new TyreOffer(); let tyreSays = '';
function sideTyres(free) { return free && tyreSays && !(tut && !tut.done) ? { ...tyreOffer.words(tyreSays), go: () => { equip('tyres', tyreSays); tyreSays = ''; } } : null; }
// the motor: off while a clock runs or a game with friends is on that you are in; the battery is changed for a full one where a lift starts
let motorSig = '', charged = 0;
function motorFrame(dt) {
  const g = together.crew && together.crew.bike, mine = g && g.s.p && g.s.p.some((r) => r[0] === together.crew.me.id), own = !!bikeOf(bike.kind).motor; bike.motor = idle(ride.run) && !mine;
  tyreSays = idle(ride.run) ? tyreOffer.step(dt, { wet: WEATHER.wet, snow: WEATHER.snow, tyres: bike.tyres, moving: bike.speed > 2 }) : '';
  climbSays = climb.step(dt, { pitch: bike.pitch, speed: bike.speed, pedal: inp.pedal > 0.3, electric: own });
  if (own && bike.cell < 0.98 && (charged -= dt) < 0 && bike.speed < 3) { charged = 0.5; if (ride.lift || nearLiftBottom()) { bike.cell = 1; toast('A full battery from the lift station', 2600); } }
  const s = own ? shownAs(bike, bike.speed) : null, load = s ? Math.round(s.load * 10) : 0, sig = s ? `${s.cell};${s.low};${load};${s.off}` : ''; if (sig === motorSig) return; motorSig = sig;
  const el = $('motor'); el.classList.toggle('hide', !s); if (!s) return; el.classList.toggle('low', s.low); el.classList.toggle('off', !!s.off); $('cell').textContent = s.off === 'off' ? 'Motor off' : s.off ? 'Battery empty' : `${s.cell}%`; $('motorBar').style.transform = `scaleX(${load / 10})`;
}
// Where you stand: at a camp's cold ring the prompt offers to light it, at a friend's trail note to say thanks, at your own to take it down. true while it does
function sideHud() {
  const free = !together.watch && canLight() && bike.speed < FIRE.SLOW, r = free ? fires.ring(bike.p.x, bike.p.z, rings) : null, n = free && !r ? noteNear.find((q) => q.d < NOTE.NEAR && (q.own || !notes.liked.has(q.key))) : null, m = n && n.own ? notes.count(n.q) : 0;
  sideNow = r ? { text: 'Fire ring', do: 'Light it', go: () => lightFire(r) } : n ? (n.own ? { text: m ? `Your note, ${m} said thanks` : 'Your trail note', do: 'Take it down', go: () => takeNote(n) } : { text: `${n.name}'s note`, do: 'Say thanks', go: () => thankNote(n) }) : sideBag(free) || sidePump(free) || sideClimb(free) || sideTyres(free); if (!sideNow) return false;
  document.body.classList.remove('lifting'); $('prompt').classList.remove('hide'); if ($('promptText').textContent !== sideNow.text) $('promptText').textContent = sideNow.text; if ($('promptDo').textContent !== sideNow.do) $('promptDo').textContent = sideNow.do; return true;
}
function fireFrame(dt) {
  fireT -= dt; const p = S.camera.position; if (fireT <= 0 && world && ride) {
    fireT = 0.1; const now = fireSecs(), at = replay ? replay.on.f : bike.p; rings = world.fireRings(at.x, at.z, FIRE.SEEN); const up = fires.round(at.x, at.z, now, rings, windowLight.value, WET[3] > 0.4);
    if ((up.length || fires.look) && !fires.look && !fireLook) { fireLook = import('./campfire-look.js').then((M) => { fires.look = new M.FireLook(S.scene); }, () => { fireLook = null; }); }
    if (fires.look) fires.look.show(up, fires.all, fireGround);
    const met = replay ? [] : fires.sit(0.1, { x: bike.p.x, z: bike.p.z, speed: ride.lift ? 99 : bike.speed }, together.local.map((r) => ({ id: r.id, name: r.name, x: r.x, z: r.z, speed: r.s.lift ? 99 : r.s.speed }))); if (met.length) award(progress.fire());
  }
  const e = S.camera.matrixWorld.elements; sound.crackle(soundWanted() && fires.up.length ? crackleAt(fires.up, p.x, p.z, e[0], e[2]) : null);
}
// ---------- pump tracks (src/pumptrack.js) ----------
const pumps = new Pumps(), laps = new Laps(), chase = new Chase(); let pumpLook = null, pumpBusy = false, pumpLookT = 0, lapT = 0, lapHit = 0, lapShown = 0, lapIdle = 9, lapTops = new Map();   // (lapT: s of the game's own time; lapTops: your friends' best)
function pumpReset() { pumps.reset(); pumpLies = []; laps.reset(); chase.step(null, []); lapTops = new Map(); $('lapBar').classList.add('hide'); }
const fmtLap = (t) => `${t.toFixed(2)} s`, pumpKey = () => (isTouch ? 'PUMP' : 'J');
// onto it, as far as can be from whoever is on it already
function toPump(b) { const on = together.local.filter((r) => !r.s.lift && !r.s.away).map((r) => onLoop(...loopWhere(b, r.x, r.z))).filter((o) => o && Math.abs(o.c) < PUMP.HALF + 0.5), q = startOf(b, 0, startAt(on.map((o) => o.s))); laps.reset(); hopTo(q.x, q.z, q.yaw); if (+(settings.pumptips || 0) < 3) { settings.pumptips = String(+(settings.pumptips || 0) + 1); saveSettings(); toast(`Pedal up to speed, then no more: hold ${pumpKey()} on the orange, let go over the top.`, 6000); } }
// You set one up, or go back to the one you have; down: take it away again
async function pumpUp(down = false) {
  const had = pumps.mine('me', fireSecs()); if (had) { if (down) { pumps.take('me'); if (together.crew) together.crew.pumpOff(); toast('The pump track is gone.', 2000); } else toPump(had); return; }
  if (pumpBusy) return; if (!canLight()) { toast(ride && ride.run && !idle(ride.run) ? 'Finish your run first, then set up the pump track.' : 'Not right now.', 2400); return; }
  const w = world, me = { x: bike.p.x, z: bike.p.z }; pumpBusy = true; toast('Looking for flat ground…', 2600); let f = null; try { const feet = world.lifts.filter((l) => l.rideable).map((l) => liftEnds(l).bottom).sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z)).slice(0, 4);   // (up on a steep mountain: at the foot of the nearest lifts)
    for (const at of [me, ...feet]) { f = await openSlope(at === me ? 700 : 400, (x, z) => (w.trunkNear(x, z, 3) ? 1 : w.canopyAt(x, z) || 0), null, (x, z) => { const n = w.index.nearest(x, z, 9, (t) => t.kind !== 'run'); return !n || n.dist > n.trail.width / 2 + 2; }, findFlat, true, at); if (f || world !== w || !bike) break; } } finally { pumpBusy = false; }
  if (!f || world !== w || !bike) { toast('No flat, open ground near here. Try it lower down, by the lift.', 3600); return; } if (!canLight() || Math.hypot(bike.p.x - me.x, bike.p.z - me.z) > 60) return;
  const g = ride.frame.toGeo(f.x, f.z), c = together.crew; if (c && !c.pump({ lat: g.lat, lon: g.lon, yaw: f.yaw, s: PUMP.LAST })) { toast('One pump track at a time. Give it a moment.', 2200); return; }
  const { b } = pumps.put('me', f.x, f.z, f.yaw, {}, fireSecs()); pumpLay(); toPump(b); sound.chime();
}
let pumpLies = [];   // where one lies by now, for what grows there
function pumpLay() {
  if (world.pumps !== pumps) world.setPumps(pumps); world.withPumps(); pumps.lay((x, z) => (world.terrain.has(x, z) ? world.terrain.ground(x, z) : null), world.terrain.epoch);
  const now = pumps.all.filter((b) => b.bed).map((b) => ({ x: b.x, z: b.z, k: `${b.key} ${Math.round(b.bed.y * 10)}` })), new_ = [...now.filter((b) => !pumpLies.some((q) => q.k === b.k)), ...pumpLies.filter((b) => !now.some((q) => q.k === b.k))]; pumpLies = now; if (!new_.length) return;
  for (const b of new_) world.replant(b.x, b.z, WIDEST + 4); for (const g of [grass, understory, scrub, desert, groundShade, strew]) g.reset();   // (the trees of that tile, and what grows round you)
}
// the land's own colour round it, as the photo has it
const pumpLand = (b) => { const C = new THREE.Color(), s = [0, 0, 0]; let n = 0; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, x = b.x + Math.cos(a) * WIDEST * 1.05, z = b.z + Math.sin(a) * WIDEST * 1.05, t = world.coverAt(x, z) || world.tintAt(x, z); if (!t) continue; C.setRGB(t[0] / 255, t[1] / 255, t[2] / 255, THREE.SRGBColorSpace); photoAlbedo([C.r, C.g, C.b]).forEach((v, k) => { s[k] += v; }); n++; } if (!n) return null; const dry = world.strawAt(b.x, b.z), rgb = s.map((v) => v / n), lum = 1.12 * (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]), E = earthHue(world.redLand()); return { rgb: rgb.map((v, i) => v + (lum * E[i] - v) * 0.8 * dry), dry }; };   // (where it is dry, the warm earth of it)
// a friend did, or took it away
function friendPump(d, off = false) {
  if (off) { pumps.take(d.id); return true; } const q = ride && ride.frame && ride.frame.toLocal(d.lat, d.lon), now = fireSecs(); if (!q || !bike || !world || !(Math.hypot(q.x, q.z) < MAP_R) || Math.hypot(q.x - bike.p.x, q.z - bike.p.z) < 30) return false;
  const { b, news } = pumps.put(d.id, q.x, q.z, d.yaw, {}, now, d.s); if (!news) return false; pumpLay(); pumps.ask(d.name, b, now); if (!idle(ride.run)) toast(pumpWords(d.name), 2600); sound.chime(); return true;
}
// a lap of a friend's: told when it is their best here
function friendLap(d) { const was = lapTops.get(d.id); if (was && was.time <= d.time) return; lapTops.set(d.id, { name: d.name, time: d.time }); if (pumps.all.length) together.crew && together.crew.addFeed({ name: d.name, text: `${fmtLap(d.time)} round the pump track`, kind: 'spot', id: d.id }); }
function pumpFrame(dt, now) {
  if (world && world.pumps !== pumps) world.setPumps(pumps); if (!pumps.all.length && !pumpLook) return; lapT += dt;
  const live = bike && ride && !ride.lift && !replay, o = live && pumps.all.length ? pumps.on(bike.p.x, bike.p.z, 1) : null; lapIdle = o && (bike.speed > 0.5 || laps.from != null) ? 0 : lapIdle + dt;
  if (dt > 0) {
    const e = laps.step(lapT, o, !!o && !(bike.crashed > 0), inp.pedal > 0.1), others = o ? together.local.filter((r) => r.d < 60 && !r.s.lift && !r.s.away && !r.s.crashed).map((r) => ({ r, q: onLoop(...loopWhere(o.b, r.x, r.z)) })).filter((v) => v.q && Math.abs(v.q.c) < PUMP.HALF + 1).map(({ r, q }) => ({ id: r.id, s: q.s })) : [];
    if (e && e.kind === 'lap') {
      if (e.clean) { const { best, list } = progress.lap(e.time), m = medalOf(e.time); award(list); if (together.crew) { const t = lapTops.get('me'); if (!t || e.time < t.time) { lapTops.set('me', { name: 'You', time: e.time }); together.crew.pumpLap(e.time); } } lapHit = now + 1900; $('lbHit').textContent = `${fmtLap(e.time)}${best ? ' · your best' : ''}${m ? ` · ${m}` : ''}`; sound.chime(best); }
      else { lapHit = now + 1600; $('lbHit').textContent = `${fmtLap(e.time)} · with pedalling`; }
    }
    for (const c of chase.step(o && !(bike.crashed > 0) ? o.s : null, others)) { const r = together.local.find((q) => q.id === c.id); if (!r) continue; sound.chime(c.mine); pop(c.mine ? `Caught ${esc(r.name)}` : `${esc(r.name)} caught you`, c.mine ? 'on the pump track' : 'Pump harder!'); if (c.mine) { progress.stats.pumpCatches++; progress.dirty = true; award(progress.check()); } }
  }
  lapBar(now, live); pumpLookT -= dt; if (pumpLookT > 0) return; pumpLookT = 0.25; if (pumps.all.length || pumpLies.length) pumpLay(); const was = pumps.turn; pumps.step(fireSecs(), (b) => live && pumps.at(bike.p.x, bike.p.z) === b); if (pumps.turn !== was) laps.reset();
  if (!pumps.look && !pumpLook && pumps.all.length) pumpLook = import('./pumptrack-look.js').then((M) => { pumps.look = new M.PumpLook(S.scene); }, () => { pumpLook = null; });
  if (pumps.look) pumps.look.show(pumps.all, pumpLand);
}
// the lap you are on, what there is to beat, and who rides ahead of you
function lapBar(now, live) {
  const bar = $('lapBar'), on = live && pumps.all.length > 0 && lapIdle < 2.5; bar.classList.toggle('hide', !on); if (!on) return; bar.classList.toggle('hit', now < lapHit); if (now - lapShown < 100) return; lapShown = now;
  const t = laps.now(lapT), mine = lapOf(progress.stats.pumpBest), n = chase.next(), r = n && together.local.find((q) => q.id === n.id), top = [...lapTops.values()].sort((a, b) => a.time - b.time)[0];
  $('lbN').textContent = t == null ? 'Lap' : t.toFixed(1); $('lbM').textContent = r ? `${r.name} ${settings.units === 'imperial' ? `${Math.round(n.gap * 3.281)} ft` : `${Math.round(n.gap)} m`} ahead` : laps.pedalled && t != null ? 'pedalled: this one does not count' : top && top.name !== 'You' ? `${top.name} ${top.time.toFixed(2)}${mine ? ` · you ${mine.toFixed(2)}` : ''}` : mine ? `best ${mine.toFixed(2)}` : `gold ${PUMP.MEDALS[0].toFixed(1)}`;
}
// ---------- air bags (src/airbag.js) ----------
const bags = new Bags(); let bagLook = null, bagBusy = false, bagLookT = 0, bagT = 0;   // (bagT: s of the game's own time, so a slow device sees all of a landing)
const bagStart = (b) => ({ ...bagSpot(b, -b.run - BAG.BACK, 0), yaw: b.yaw });
// at the top of its run-up, where nobody stands
function toBag(b) { const q = bagStart(b), taken = (c) => together.local.some((r) => { const p = bagSpot(b, -b.run - BAG.BACK, c); return Math.hypot(r.x - p.x, r.z - p.z) < 1; }), c = [0, -1.1, 1.1, 2].find((v) => !taken(v)) ?? 0, p = c ? bagSpot(b, -b.run - BAG.BACK, c) : q; hopTo(p.x, p.z, b.yaw); }
// down: a second press takes yours down. Else one goes up on the nearest open slope, and you stand before it
async function bagUp(down = false) {
  const had = bags.mine('me', fireSecs()); if (had) { if (down) { bags.take('me'); if (together.crew) together.crew.bagOff(); toast('The air bag is down.', 2000); } else toBag(had); return; }
  if (bagBusy) return; if (!canLight()) { toast(ride && ride.run && !idle(ride.run) ? 'Finish your run first, then put up the air bag.' : 'Not right now.', 2400); return; }
  const w = world, me = { x: bike.p.x, z: bike.p.z }; bagBusy = true; toast('Looking for an open slope…', 2600); let f = null; try { f = await openSlope(700, bagFits, bagCost, (x, z) => { const n = w.index.nearest(x, z, 9, (t) => t.kind !== 'run'); return !n || n.dist > n.trail.width / 2 + 1; }); } finally { bagBusy = false; }
  if (world !== w || !ride) return; if (!f) { toast('No open slope near here. Try it on a ski run or a meadow.', 3600); return; } if (Math.hypot(bike.p.x - me.x, bike.p.z - me.z) > 400 || !canLight()) return;
  const yaw = yawOf(f), g = ride.frame.toGeo(f.x, f.z), c = together.crew; if (c && !c.bag({ lat: g.lat, lon: g.lon, yaw, run: f.run, s: BAG.LAST })) { toast('One air bag at a time. Give it a moment.', 2200); return; }
  const { b } = bags.put('me', f.x, f.z, yaw, f.run, fireSecs()); toBag(b); sound.chime(); toast('Ride at the kicker and try anything. Falls are soft here.', 4200);
}
// a friend's: off: taken down. Not where a trail runs, nor under your own wheels
function friendBag(d, off = false) {
  if (off) { bags.take(d.id); return true; } const q = ride && ride.frame && ride.frame.toLocal(d.lat, d.lon), now = fireSecs(); if (!q || !bike || !world || !(Math.hypot(q.x, q.z) < MAP_R)) return false;
  const t = { x: q.x, z: q.z, yaw: d.yaw, run: d.run }; for (let s = 0; s < 36; s += 3) { const p = bagSpot(t, s, 0), n = world.index.nearest(p.x, p.z, 9, (r) => r.kind !== 'run'); if (n && n.dist < n.trail.width / 2 + 1) return false; }
  const [s, c] = bagWhere(t, bike.p.x, bike.p.z); if (s > -4 && s < 40 && Math.abs(c) < BAG.WIDE + 2) return false;
  const { b, news } = bags.put(d.id, q.x, q.z, d.yaw, d.run, now, d.s); if (!news) return false; bags.ask(d.name, b, now); if (!idle(ride.run)) toast(bagWords(d.name), 2600); sound.chime(); return true;
}
function bagFrame(dt) {
  if (world && world.bags !== bags) world.setBags(bags); if (!bags.all.length && !bagLook) { if (bags.dents.length) bags.dents = []; return; }
  // (in a replay it is pressed in by those in the picture, at the replay's own pace)
  const now = fireSecs(), riders = replay ? [{ id: 're', f: replay.f }, ...replay.past.map((p) => ({ id: `re ${p.id}`, f: p.f }))].map(({ id, f }) => ({ id, x: f.x, z: f.z, air: f.y - world.height(f.x, f.z) > 0.15, fell: !!f.crash, v: 7 })) : bike && ride && !ride.lift ? [{ id: 'me', x: tumble && bike.crashed ? heart(tumble.p, tumble.o).x : bike.p.x, z: tumble && bike.crashed ? heart(tumble.p, tumble.o).z : bike.p.z, air: !bike.grounded, fell: bike.crashed > 0, v: Math.max(0, -bike.v.y) }] : []; if (!replay) for (const r of together.local) if (r.d < 200 && !r.s.lift) riders.push({ id: r.id, x: r.x, z: r.z, air: !!r.s.air, fell: !!r.s.crashed, v: 6 });
  bagT += dt; bags.press(riders, replay ? replay.player.t : bagT); if (bags.look) bags.look.press(bags.dents);
  bagLookT -= dt; if (bagLookT > 0) return; bagLookT = 0.25; bags.step(now, (b) => riders.some((r) => bags.at(r.x, r.z) === b));
  if (!bags.look && !bagLook && bags.all.length) bagLook = import('./airbag-look.js').then((M) => { bags.look = new M.BagLook(S.scene); }, () => { bagLook = null; });
  if (bags.look) bags.look.show(bags.all, fireGround, (b) => world && world.terrain.has(b.x, b.z) && [-b.run, 40].every((s) => { const p = bagSpot(b, s, 0); return world.terrain.has(p.x, p.z); }));
}
// ---------- trail notes (src/notes.js) ----------
const notes = new Notes({ store: (() => { try { return localStorage; } catch { return null; } })() }); let noteT = 0, noteNear = [], noteLook = null, noteLoad = null, noteTag = null, notePopT = 0;
const noteReset = () => { noteNear = []; if (noteLook) noteLook.clear(); closeNotes(); }, noteHere = () => ({ lat: ride.frame.lat0, lon: ride.frame.lon0 }), noteLocal = (q) => ride.frame.toLocal(q.lat, q.lon);
function closeNotes() { clearTimeout(notePopT); $('notePop').classList.add('hide'); }
// the set phrases to choose from
function writeNote() {
  const el = $('notePop'); if (world && world.fun) { toast('Trail notes are for the real mountains.', 2400); return; } if (!canLight()) { toast(ride && ride.run ? 'Finish your run first, then leave a note.' : 'Not right now.', 2400); return; }
  if (!el.firstChild) { el.innerHTML = `<p>A sign beside the trail, for the friends who come after you</p>${NOTE.SAYS.map(([t, s], i) => `<button data-i="${i}" style="--k:${['#e8662a', '#5fae3a', '#2f86c9'][s]}">${esc(t)}</button>`).join('')}`; el.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; closeNotes(); leaveNote(+b.dataset.i); }; }
  el.classList.remove('hide'); clearTimeout(notePopT); notePopT = setTimeout(closeNotes, 12000);
}
function leaveNote(k) {
  if (!canLight()) return false; const at = notePlace({ x: bike.p.x, z: bike.p.z, yaw: bike.yaw }, (x, z) => world.trailEdge(x, z), (x, z) => world.fireRoom(x, z, 0.95, 0.5)); if (!at) { toast('No room for a sign here. Try a little further on.', 2600); return false; }
  const g = ride.frame.toGeo(at.x, at.z); notes.leave(k, { lat: g.lat, lon: g.lon, y: at.y }); noteT = 0; const c = together.crew; if (c && c.crew) c.tellNotes(notes.tell(noteHere()));
  toast(c && c.crew && c.peers.size ? 'Your friends see it now, and on any other day.' : 'Friends see it when you next ride together.', 3000); together.sign.start('point'); return true;
}
function takeNote(n) { if (!notes.take(n.q)) return; noteT = 0; const c = together.crew; if (c && c.crew) c.tellNotes(notes.tell(noteHere())); toast('Your note is gone.', 1600); }
function thankNote(n) { if (!notes.like(n.id, n.q)) return; const c = together.crew; if (c && c.crew && c.peers.has(n.id)) { c.tellNotes(null, n.id, notes.thanksFor(n.id)); toast(`${n.name} hears that it helped.`, 2200); } else toast(`${n.name} hears of it when you next ride together.`, 2600); sound.ping(); }
// one who joins the crew hears of yours, and which of theirs you liked
const tellNotes = (to) => { if (ride && ride.frame && together.crew) together.crew.tellNotes(notes.tell(noteHere()), to, notes.thanksFor(to)); };
function friendNotes(d) {
  if (!ride || !ride.frame) return; const n = notes.thanked(d.id, d.thanks); if (n) { award(progress.thanked(n)); toast(`${d.name} says thanks for your trail note${n > 1 ? 's' : ''}`, 3000); sound.chime(); }
  const news = d.list ? notes.hear(d.id, d.name, d.list, noteHere()) : []; noteT = 0; if (news.length) toast(news.length > 1 ? `${d.name} has left ${news.length} notes on this mountain` : `${d.name} left a trail note: ${NOTE.SAYS[news[0].k][0]}`, 3200);
}
const mapDots = () => together.dots().concat(notes.all(noteHere()).map((q) => ({ ...noteLocal(q), name: `${q.own ? 'You' : q.name}: ${NOTE.SAYS[q.k][0]}`, color: ['#e8662a', '#5fae3a', '#2f86c9'][NOTE.SAYS[q.k][1]], mark: true })));
function noteFrame(now) {
  if (!world || !ride || !ride.frame) return; if (now >= noteT) {
    noteT = now + 300; const at = replay ? replay.on.f : bike.p; noteNear = world.fun ? [] : notes.round(at.x, at.z, noteLocal); if (bike.speed > 5) closeNotes();
    if (noteNear.length && !noteLook && !noteLoad) noteLoad = import('./notes-look.js').then((M) => { noteLook = new M.NoteLook(S.scene); noteT = 0; }, () => { noteLoad = null; }); if (noteLook) noteLook.show(noteNear, fireGround);
  }
  // whose it is, over the nearest one you come up to
  const q = !replay && noteNear.find((n) => !n.own && Math.hypot(n.x - bike.p.x, n.z - bike.p.z) < NOTE.READ), y = q ? fireGround(q.x, q.z) : null, v = ghostAtNDC, on = y != null && (v.set(q.x, y + 1.62, q.z).project(S.camera), v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1); if (!on) { if (noteTag) noteTag.style.display = 'none'; return; }
  if (!noteTag) { noteTag = document.createElement('div'); noteTag.className = 'rtag'; noteTag.innerHTML = '<b></b>'; $('tags').appendChild(noteTag); } if (noteTag.firstChild.textContent !== q.name) noteTag.firstChild.textContent = q.name;
  noteTag.style.display = ''; noteTag.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
}
// ---------- a group photo (src/groupshot.js) ----------
let posing = null;   // the countdown: { by, at, k, x, z }
const canPose = () => !!(ride && bike && world && mode === 'ride' && !replay && !ride.lift && !ride.hold && (!ride.run || ride.run.state === 'gate') && !(ride.count > 0) && !(bike.crashed > 0) && bike.speed < GROUP.SLOW && !document.body.classList.contains('watching'));
// by: who called it ('': you). ask: only whether you could now
function startPose(by, ask = false) {
  if (!canPose()) { if (ask) toast(ride && ride.run ? 'Finish your run first, then take the photo.' : 'Stop for the photo first.', 2400); return false; }
  if (!ask && !posing) posing = { by, at: performance.now() + GROUP.SECS * 1000, k: GROUP.SECS + 1, x: bike.p.x, z: bike.p.z }; return true;
}
function poseFrame(now) {
  const p = posing; if (!p) return; const k = Math.max(0, Math.ceil((p.at - now) / 1000));
  if (!canPose() || Math.hypot(bike.p.x - p.x, bike.p.z - p.z) > GROUP.NEAR) { posing = null; return; }   // you rode on: it goes without you
  if (k < p.k) { p.k = k; toast(poseWords(p.by, k), 1100); sound.ping(); }
  if (k === 0) { posing = null; groupShot(); }
}
// the moment as a replay that stands still, seen from in front of you all
function groupShot() {
  openReplay(false); const r = replay; if (!r) return; hideToast();
  r.player.playing = false; r.player.seek(r.clip.duration - 0.04); replayAt(); r.who = null; r.cam = 'group';
  const near = (f) => Math.hypot(f.x - r.f.x, f.z - r.f.z) < GROUP.NEAR * 1.5, all = [r.f, ...r.past.map((p) => p.f).filter(near)], g = (x, z) => world.height(x, z), hands = new Map(); let seen = null;
  const spot = () => groupEye(all, { tan: Math.tan(baseFov(innerWidth / innerHeight) * Math.PI / 360), aspect: innerWidth / innerHeight, ground: g, hid: blocked, sun: S.sunDir.toArray() });
  r.group = { near, wait: 12, view: () => { seen ||= spot(); return { eye: seen.eye, look: seen.look, kind: 'group' }; }, hand: (id) => { let h = hands.get(id); if (!h) { h = new Gesture(); h.start(handOf(id), 1); h.step(0.35); hands.set(id, h); } return h.pose; } };
}
const LAKE_JUMP = 0.3;   // m of water that make a landing a splash
const crossing = new Crossing();   // over the ladder bridges (src/ladders.js)
const lineSaid = (ev) => (ev.link >= 2 ? ` · line of ${ev.link + 1}` : '');
// the run's goals while its clock runs, and how far along its trail you are this very moment
const chasing = () => (ride && ride.run && ride.run.state === 'running' && ride.run.chase) || null, onRun = () => progressAlong(ride.run.route, bike.p.x, bike.p.z).at;
function onEvent(ev) {
  tutEvent(ev); if (ev.type === 'manual' || ev.type === 'wall' || ev.type === 'nose') { const c = chasing(); if (c && (ev.type !== 'manual' || worthTelling(ev))) c.score(trickPoints(ev)); }
  if (ev.type === 'launch' || ev.type === 'hop') { leapt = { x: bike.p.x, z: bike.p.z }; again.launch(bike); if (ride && ride.run && ride.run.judge) ride.run.judge.launch(ride.run.at); const c = chasing(); if (c) c.launch(onRun()); }
  else if (ev.type === 'land') {
    const far = flewFar(leapt), deep = world.deepAt(bike.p.x, bike.p.z); if (leapt && cleared(world.features, leapt, bike.p)) ev.gap = true; if (leapt && flown(world.features, leapt, bike.p)) ev.drop = true; if (deep > LAKE_JUMP && leapt && world.onJetty(leapt.x, leapt.z)) ev.lake = world.seaAround(bike.p.x, bike.p.z) ? 'sea' : 'lake'; leapt = null; const go = again.land(ev.airtime, far ? far.d : 0), nth = go ? ` · try ${go.n}${go.best ? ', your best' : ''}` : '';
    rig.kick(Math.min(3, ev.impact * 0.28));
    pose.absorbV += Math.min(6, ev.impact * 0.7);
    if (deep > LAKE_JUMP) { sound.splash(Math.min(3, 0.8 + ev.impact * 0.3)); dust.plunge(bike.p.x, bike.p.y + deep, bike.p.z, Math.max(2, ev.impact), bike.v.x, bike.v.z); } else if (ev.bag) sound.flop(ev.impact); else sound.thud(ev.impact);
    award(progress.landed(ev));
    if (ev.impact > 3 && !ev.bag && !(deep > LAKE_JUMP)) dust.emit(bike.p.x, bike.p.y, bike.p.z, Math.min(18, Math.round(ev.impact * 2)), 1.6, 0.8);
    if (worthTelling(ev)) recorder.note(ev.airtime, trickWords(ev), trickPoints(ev));
    const aims = chasing(); if (aims) { if (worthTelling(ev)) aims.score(trickPoints(ev)); aims.land(onRun(), ev.airtime); }
    const tricks = describeLanding(ev), told = together.landed(ev), J = ride && ride.run && ride.run.state === 'running' && ride.run.judge, mark = J && J.land(ev);   // (told: its points, when someone rides with you; mark: the jump the judges marked)
    if (tricks.length || ev.airtime > 0.7 || go) {
      const q = ev.quality === 'perfect' ? 'Perfect' : ev.quality === 'clean' ? 'Clean' : 'Sketchy';
      pop(tricks.length ? tricks.join(' + ').replace(/^Gap$/, 'Gap cleared').replace(/^Jetty jump$/, `Into the ${ev.lake}`) : q, `${ev.airtime.toFixed(1)} s air · ${fmtFar(ev.height)}${far ? ` high · ${fmtFar(far.d)} far` : ''} · ${q}${far && far.by ? ' · your furthest here' : nth}${lineSaid(ev)}${mark ? ` · judges: ${mark.mark.toFixed(1)} of 10` : told ? ` · +${told.points}` : ''}`, ev.quality === 'sketchy' ? 'bad' : '');
    }
    if (ev.quality !== 'sketchy') trickTip(ev);
  } else if (ev.type === 'manual') {
    if (worthTelling(ev)) recorder.note(ev.time, trickWords(ev), trickPoints(ev)); award(progress.manual(ev)); const told = together.landed(ev);
    if (ev.time >= TRICKS.MANUAL) pop('Manual', `${ev.time.toFixed(1)} s · ${fmtAlt(ev.dist)}${lineSaid(ev)}${told ? ` · +${told.points}` : ''}`);
  } else if (ev.type === 'wall') {
    recorder.note(ev.time, trickWords(ev), trickPoints(ev)); award(progress.wall(ev)); const told = together.landed(ev);
    pop('Wall ride', `${ev.time.toFixed(1)} s · ${fmtFar(ev.up)} up${lineSaid(ev)}${told ? ` · +${told.points}` : ''}`);
  } else if (ev.type === 'nose') {
    recorder.note(ev.time, trickWords(ev), trickPoints(ev)); award(progress.nose(ev)); const told = together.landed(ev);
    pop('Nose pivot', `${Math.round(ev.turned * 36 / Math.PI) * 5}° round${lineSaid(ev)}${told ? ` · +${told.points}` : ''}`);
  } else if (ev.type === 'ladder') {
    award(progress.ladder()); if (ev.b.saw) pop('See-saw ridden', `up, over and down in ${ev.time.toFixed(1)} s`); else if (ev.b.log) pop('Log ride', `${fmtFar(ev.b.trunk)} along a tree trunk · ${ev.time.toFixed(1)} s`); else pop('Ladder ridden', `${fmtAlt(ev.len)} of planks · ${ev.time.toFixed(1)} s`);
  } else if (ev.type === 'sunk') {   // into an air bag, not on the wheels
    leapt = null; again.land(ev.airtime, 0); sound.flop(ev.impact); rig.kick(0.8); pop('Into the bag', `${esc(ev.why)} · ${ev.airtime.toFixed(1)} s air`);
  } else if (ev.type === 'crash') {
    if (ride && ride.run) { ride.run.crashed = true; (ride.run.falls ||= []).push(ride.run.at); if (ride.run.judge && ride.run.state === 'running') ride.run.judge.crash(ride.run.at); const c = chasing(); if (c) c.crash(); } again.crash(bike.p);
    sound.thud(6);
    dust.emit(bike.p.x, bike.p.y, bike.p.z, 24, 2.2, 1.2);
    pop('Crash', esc(ev.why), 'bad');
  } else if (ev.type === 'respawn') {
    camInit = true;   // (the camera stands behind you at once, still: src/camrig.js)
    recorder.cut();
  }
}

$('bShare').onclick = async () => {
  if (!ride) return;
  const dr = ride.run && codeOf(ride.run.route) && ride.run.route, url = dr ? trailLink(dr) : PORTAL ? gameLink(new URLSearchParams(location.search)) : location.href;
  const text = ride.run ? `Ride ${ride.run.route.name} at ${ride.place.name} on Dirtline` : `Ride ${ride.place.name} on Dirtline`;
  try {
    if (navigator.share) await navigator.share({ title: 'Dirtline', text, url });
    else { await navigator.clipboard.writeText(url); toast('Link copied'); }
  } catch { /* cancelled */ }
};

// ---------- rider progress ----------
// the ghost looks like whoever rode that line (src/ghostlook.js); built anew at the gate, only when it is somebody else
function dressGhost(code) {
  if (ghostModel && ghostModel.userData.code === code) return; if (ghostModel) { S.scene.remove(ghostModel); disposeRider(ghostModel); }
  ghostModel = buildRider(ghostKit(readLook(code), lookOf)); ghostModel.userData.code = code; ghostModel.visible = false; S.scene.add(ghostModel);
}
// its rider's name over it, and how far off it is: as over a friend, but not while it rides right where you are
const ghostAtNDC = new THREE.Vector3(); let ghostEl = null;
function ghostTag() {
  const m = ghostModel, by = m && m.visible && bike && riding(), on = !!by, d = on ? Math.hypot(m.position.x - bike.p.x, m.position.z - bike.p.z) : 0, v = ghostAtNDC, there = on && d > GHOST.NEAR && (v.copy(m.position), v.y += 2.3, v.project(S.camera), v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1);
  if (!there) { if (ghostEl) ghostEl.style.display = 'none'; return; }
  if (!ghostEl) { ghostEl = document.createElement('div'); ghostEl.className = 'rtag ghost'; ghostEl.innerHTML = '<b><span></span><small></small></b>'; $('tags').appendChild(ghostEl); }
  const [who, far] = ghostEl.firstChild.children, name = by.name, way = d > FIND.NEAR ? fmtNear(d) : ''; if (who.textContent !== name) who.textContent = name; if (far.textContent !== way) far.textContent = way;
  ghostEl.style.display = ''; ghostEl.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
}
function dress() { if (rider) { const vis = rider.visible; S.scene.remove(rider); disposeRider(rider); rider = buildRider({ ...lookOf(wearing ? { ...settings, jersey: wearing } : settings), grime, detail: riderDetail() }); rider.visible = vis; S.scene.add(rider); } if (bike) Object.assign(bike, { kind: cleanBike(settings.bike) }, setupOf()); }
function equip(kind, id) {
  const sets = kind === 'tyres' || kind === 'springs';   // (src/setup.js)
  if (!sets && kind !== 'you' && kind !== 'bike' && !progress.has(kind, id)) return;   // (you: who is under the helmet, src/person.js; bike: src/bikes.js)
  if (kind === 'bike' && ride && ride.run && id !== cleanBike(settings.bike)) { ride.run = null; toast('New bike: ride back to the gate for a new run.', 3200); }   // (a run is ridden on one bike)
  if (sets && ride && ride.run && id !== setupOf()[kind]) { ride.run = null; toast('New setup: ride back to the gate for a new run.', 3200); }
  settings[kind] = id; saveSettings(); if (kind === 'springs') { if (bike) bike.springs = setupOf().springs; } else dress(); if (sets) return;
  together.rename();
  account.sync(false);
}
const profile = new Profile({ progress, settings, equip, touch: isTouch, imperial: () => settings.units === 'imperial', openDaily: () => openDaily(), practise: () => { if (openPanel) togglePanel(openPanel); bagUp(); }, contest: () => { if (openPanel) togglePanel(openPanel); together.callShow(); }, pump: () => { if (openPanel) togglePanel(openPanel); pumpUp(); } });
profile.onShow = () => sound.chime(true);
$('bProf').onclick = () => { togglePanel('prof'); if (openPanel === 'prof') profile.render(); };
// ---------- the 3D garage (src/garage.js) and the rider profile page (src/riderpage.js) ----------
const kitIds = () => ({ frame: gearItem('frame', settings.frame).id, jersey: gearItem('jersey', settings.jersey).id, helmet: gearItem('helmet', settings.helmet).id, rims: gearItem('rims', settings.rims).id, you: cleanYou(settings.you), bike: cleanBike(settings.bike), ...setupOf() });
const garage = new Garage($('garage'), {
  progress, coarse: isTouch, shy, imperial: () => settings.units === 'imperial', look: kitIds, lookOf: (ids) => ({ ...lookOf(ids), detail: QN === 'low' ? 1 : 2 }), equip: (k, id) => equip(k, id),
  onChange: () => { progress.save(true); account.sync(false); },
  who: () => { const L = progress.level; return { name: settings.rider, level: L.level, title: titleFor(L.level) }; },
});
function openGarage(station) { headlamp.off(); setRiderLights(0); if (openPanel) togglePanel(openPanel); closeRiderPage(); garage.open(typeof station === 'string' ? station : 'bike'); }
$('openGarage').onclick = openGarage;
$('profGarage').onclick = () => openGarage();
$('profPage').onclick = () => openRiderPage();
$('rpGarage').onclick = () => openGarage();
$('rpDone').onclick = () => closeRiderPage();
$('gProf').onclick = () => { garage.close(); openRiderPage(); };
addEventListener('keydown', (e) => { if (e.code === 'Escape' && !$('riderPage').classList.contains('hide')) { closeRiderPage(); e.stopImmediatePropagation(); } }, true);
function closeRiderPage() { $('riderPage').classList.add('hide'); }
// your own page, or (name) someone's public page from a ?rider=NAME link
async function openRiderPage(name) {
  if (openPanel) togglePanel(openPanel);
  const mine = !name || name === settings.rider;
  $('rpShare').classList.toggle('hide', !mine); $('rpGarage').classList.toggle('hide', !mine);
  $('rpFollow').classList.add('hide'); riderShown = mine ? null : name;
  const imp = settings.units === 'imperial';
  $('riderPage').classList.remove('hide');
  const body = $('rpBody'); body.parentElement.scrollTop = 0;
  if (mine) {
    const card = { ...cardFrom(progress), gear: kitIds(), pbs: localBests() };
    body.innerHTML = profileHTML(profileModel(card, { name: settings.rider, guest: !account.user }, imp), { portrait: garage.portrait(kitIds()), following: progress.following() });
    return;
  }
  body.innerHTML = '<p class="muted">Loading…</p>';
  let row = null;
  try { const { supabaseClient } = await import('./net/client.js'); const c = await supabaseClient(); const { data, error } = await c.rpc('dirtline_rider_card', { p_rider: name }); if (error) throw error; row = data; } catch (e) { console.warn('rider card', e); }
  if (!row) { body.innerHTML = `<h2>${esc(name)}</h2><p class="muted">No signed-in rider by that name yet, or you're offline.</p>`; return; }
  const card = cardFrom({ ...(row.progress || {}), gear: row.gear, pbs: row.pbs });
  const m = profileModel(card, { name: row.rider, since: row.since ? String(row.since).slice(0, 7) : null }, imp);
  const me = { ...cardFrom(progress), pbs: localBests(localStorage, 200) };
  body.innerHTML = profileHTML(m, { portrait: garage.portrait(card.gear), compare: compareCards(me, card, imp) });
  renderFollow();
}
let riderShown = null;
function renderFollow() {
  const n = riderShown, el = $('rpFollow');
  el.classList.toggle('hide', !n); if (!n) return;
  const on = progress.isFollowing(n);
  el.textContent = on ? 'Following ✓' : 'Follow'; el.classList.toggle('go', !on); el.setAttribute('aria-pressed', on);
}
$('rpFollow').onclick = () => {
  const n = riderShown; if (!n) return;
  const on = !progress.isFollowing(n);
  if (progress.follow(n, on)) { progress.save(true); account.sync(false); toast(on ? `Following ${n}` : `Unfollowed ${n}`); }
  else if (on) toast('You follow as many riders as you can (100)');
  renderFollow();
};
$('rpBody').addEventListener('click', (e) => { const b = e.target.closest('[data-rider]'); if (b) openRiderPage(b.dataset.rider); });
$('rpShare').onclick = async () => {
  if (!account.user) { toast('Sign in with Google (Rider panel) to get a public profile link'); return; }
  const url = riderLink(location.href, settings.rider);
  try { if (navigator.share && isTouch) await navigator.share({ title: 'Dirtline rider', url }); else { await navigator.clipboard.writeText(url); toast('Profile link copied'); } } catch { /* cancelled */ }
};
{ const rq = parseRiderParam(location.search); if (rq) setTimeout(() => openRiderPage(rq), 600); }
profile.badge();
// accounts (Continue with Google): progress, gear and name follow you to every device
const account = new Account({ progress, settings, saveSettings, onChange: renderAccount, award: (l) => award(l), more: { drawn: sketches, far: farBook, traps: trapBook, views: viewBook }, onSynced: () => { dress(); together.rename(); profile.badge(); } });
function renderAccount() {
  const el = $('profAcct'), on = account.google || account.user;
  el.classList.toggle('hide', !on);
  if (!on) return;
  el.innerHTML = account.user
    ? `<span>Signed in as <b>${esc(account.name)}</b>. Progress, gear and times sync to your account.</span><button class="btn sm" id="acctOut">Sign out</button>`
    : `<span>Keep your progress, gear and times on every device.</span><button class="btn go sm gbtn" id="acctIn"><svg viewBox="0 0 24 24" width="16" height="16"><path fill="#4285F4" d="M22.6 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6a5.1 5.1 0 0 1-2.2 3.4v2.8h3.6c2-1.9 3.2-4.7 3.2-8.3z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.9A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7H2.1a11 11 0 0 0 0 10z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7l3.7 2.9C6.7 7.3 9.1 5.4 12 5.4z"/></svg>Continue with Google</button>`;
  const i = $('acctIn'), o = $('acctOut');
  if (i) i.onclick = () => { progress.save(true); account.signIn().catch(() => toast('Google sign-in is not available right now.')); };
  if (o) o.onclick = () => account.signOut();
  if (account.user && openPanel === 'prof') profile.render();
}
if (!PORTAL || PORTAL.google) account.init(); else renderAccount();   // portals allow only their own accounts
const award = (list) => { if (list && list.length) { profile.announce(list); progress.save(); } };
// the "cleaned out" check needs every named bike trail at this place, keyed the same way as ridden trails
const trailId = (r) => `${placeOf(r)}:${routeKey(r)}`;
let progT = 0, saveT = 0;
function trackProgress(dt, now) {
  if (!ride || !bike) return; tellTrails(now); planning.tick(now, ride);
  const y = bike.p.y, dy = ride.prevY == null ? 0 : y - ride.prevY; ride.prevY = y;
  if (ride.hold || ride.still || bike.crashed) return;
  progress.ride(dt, { speed: bike.speed, dy, onLift: !!ride.lift, air: !bike.grounded });
  if (together.local.some((r) => r.d < 80)) progress.together(dt);
  if (now - progT > 1000) { progT = now; award(progress.check()); }
  if (now - saveT > 5000) { saveT = now; progress.save(); account.tick(); }
}
addEventListener('pagehide', () => progress.save(true));

// ---------- riding together ----------
function currentRoute() {
  if (!ride) return null;
  if (ride.run) return ride.run.route;
  let best = null, bd = 250;
  for (const r of ride.listed) { if (r.kind !== 'mtb' && r.kind !== 'run') continue; const d = Math.hypot(r.pts[0].x - bike.p.x, r.pts[0].z - bike.p.z); if (d < bd) { bd = d; best = r; } }
  return best || (ride.lastRun && ride.lastRun.route) || null;
}
const together = new Together({
  touch: isTouch,
  scene: S.scene, camera: S.camera, colors: COLORS, look: lookOf, settings, freeJerseys: GEAR.jersey.filter((g) => g.free).map((g) => g.id),
  getRide: () => ride, getBike: () => bike, getWorld: () => world,
  toast, fmtNear, fmtTime, routeKey,
  routeForKey: (key, start) => (ride ? routeOf(ride.listed, routeKey, key, start && ride.frame.toLocal(...start)) : null),
  codeOf, layDrawn,
  startOf: (r) => { const g = ride.frame.toGeo(r.pts[0].x, r.pts[0].z); return [g.lat, g.lon]; },
  currentRoute,
  rideRoute: (route, at) => { if (!ride) return; closeReplay(); closeOver(); ride.groupAt = { key: routeKey(route), at }; if (ride.run) { ride.run = null; } field.clear(); teleportToRoute(route); },
  // a jump to another rider ends a timed run (riding on from there would finish it in no time)
  duck: (on) => sound.duck(on), hear: (riders) => { heardNow = true; sound.friends([...riders, ...passerHeard]); }, ping: () => sound.ping(),
  // a trick jam (src/jam.js): what there is to beat, and how it went
  jamBest: () => progress.stats.jamBest, jammed: (score, won, alone) => { const best = score > progress.stats.jamBest; award(progress.jam(score, won)); if (won || (best && score)) { sound.chime(); if (best && score) pop(won ? 'You win the jam' : 'New best jam', `${score.toLocaleString('en-US')} points`, 'best'); } },
  // a dual slalom (src/slalom.js): the slope for one, how it stands, and how it went
  findShow: () => findShow(), show: (n, s, me) => showNow(n, s, me), showLive: () => showLive(),
  findSlalom: () => findSlalom(), slalom: (was, s, ends) => slalomNow(was, s, ends),
  slalomed: (won, any, alone) => { award(progress.slalom(won)); if (won) { sound.chime(); pop('You win the slalom', alone ? 'The next one will be faster' : 'Two runs, lowest total', 'best'); } else if (any) sound.chime(false); },
  // a relay (src/relay.js): down which trail, how it stands, how far the baton is, and how it went
  relayOn: (route) => relayOn(route), relay: (was, s, ends) => relayNow(was, s, ends), relayNear: () => (relay ? relay.near() : null),
  relayed: (s, t, me) => {
    if (!t) return; const m = s.T.length === 1 ? relayMedal(s, t) : 0, won = s.T.length > 1 ? s.win !== null && s.T[s.win] === t : m > 0, best = relayBest(t), home = t.t < RELAY.LOST / 10; award(progress.relay(home, s.T.length > 1 && won, m === 3, best.hand));
    if (home) { sound.chime(won); pop(s.T.length > 1 ? (won ? 'Your team wins' : 'The baton is home') : ['The baton is home', 'Bronze together', 'Silver together', 'Gold together'][m], `${relayTime(t.t)}${best.hand ? ` · fastest handover ${dayUnits.speed(best.hand)}` : ''}`, 'best'); }
  },
  // a race to a spot (src/dash.js): where to, how it stands, and how it went
  findSpot: (mark, past) => findSpot(mark, past), dash: (was, s, ends) => dashNow(was, s, ends), dashSecs: () => (dash && dash.run ? dash.run.t : null),
  dashed: (won, there, alone) => { award(progress.dash(won)); if (won) { sound.chime(); pop(alone ? 'You beat the time' : 'You were there first', alone ? 'The next one will be tighter' : 'Your line was the best', 'best'); } else if (there) sound.chime(false); },
  // a game of Foxtail (src/foxtail.js), and who you are in the world: the tail hangs from there
  nighted: (won) => { award(progress.night(won)); if (won) sound.chime(); },
  foxed: (secs, won) => { award(progress.fox(secs, won)); if (won) sound.chime(); }, rider: () => (replay ? null : rider),
  // hide and seek (src/hideseek.js): a bell where somebody hides, and how it went
  cowbell: (d, pan, n) => sound.call('hidden', d, pan, n),
  hid: (n, s, me) => {
    if (n === 'got') sound.chime(); else if (n === 'found') sound.chime(false); if (n !== 'win' && n !== 'end') return; const r = s.p.find((q) => q[0] === me); if (!s.win) return;
    award(progress.hid(r[1] !== -1 && n === 'win', r[2], r[1] === -1 && n === 'win')); if (n === 'win') { sound.chime(); pop(r[1] === -1 ? 'You found them all' : 'Nobody found you', r[1] === -1 ? 'Nobody hides from you' : 'Four minutes without a trace', 'best'); }
  },
  teleport: (x, z, yaw) => hopTo(x, z, yaw || 0),
  // onto the same chair as a friend who is riding up (seat: src/lifts.js hail)
  joinLift: (seat) => { const l = ride && ride.lifts && ride.lifts.find((x) => x.id === seat.P.id); if (!l || bike.crashed) return false; closeReplay(); offLift(); recorder.cut(true); camInit = true; ride.hold = false; rideLift(l, seat); return true; },
  // riders to race besides, when you call a group run: enough to make a race of it
  expect,
  realFor, raceField: (route, riders, mass = settings.field === '2') => (settings.field !== '0' && canRace(route) ? { n: howMany(route, riders, mass), ...lieOn(route), seed: Math.random().toString(36).slice(2, 12) } : null),
  enduro: (route) => stages.start(route, true),
  isOpen: (id) => openPanel === id, togglePanel,
  myBests, trailNames, lineOf, raceLine, mySky: () => [settings.light, settings.season], crewSky, keepFall, flewFar: friendFlew, trapHeard, friendDrew, friendPlans: (d) => { if (ride && ride.frame) planning.hear(d); }, friendAgain, writeNote, friendNotes, tellNotes, lightFire, friendFire, pumpUp, friendPump, friendLap, myPump: () => { const b = pumps.mine('me', fireSecs()), g = b && ride && ride.frame.toGeo(b.x, b.z); return g ? { lat: g.lat, lon: g.lon, yaw: b.yaw, s: b.till - fireSecs() } : null; }, bagUp, friendBag, myBag: () => { const b = bags.mine('me', fireSecs()), g = b && ride && ride.frame.toGeo(b.x, b.z); return g ? { lat: g.lat, lon: g.lon, yaw: b.yaw, run: b.run, s: b.till - fireSecs() } : null; }, myFire: () => { const f = fires.mine(fireSecs()).at(-1), g = f && ride && ride.frame.toGeo(f.x, f.z); return g ? { lat: g.lat, lon: g.lon, s: f.s } : null; }, pose: startPose, ballFrom, ballHit, landedBy: (d) => company.note(d.id, recorder.t, d.secs, d.text, d.points),
  units: () => dayUnits, goal: () => award(progress.crewGoal()),
  five: (name) => { sound.clap(); pop('High five', esc(name), 'best'); award(progress.five()); if (navigator.vibrate) try { navigator.vibrate(30); } catch { /* not allowed */ } },
  breath, dust: (x, y, z, n, size, life) => dust.emit(x, y, z, n, size, life), thuds, kick: (x, y, z, fx, fz, o, dt) => dust.ride(x, y, z, fx, fz, footing(x, z, o), dt), fwdLean: () => (bike && bike.up > 0 ? 0 : inp.lean),
  inTrain: (id) => !!train.on && train.on.ids.has(id),
  mark: print, unmark: (id) => tracks.lift(id),
  input: () => inp, camReset: () => { camInit = true; },
  ...(PORTAL ? { link: (q) => gameLink(q), onCrew: (code) => portalSdk.room(code), noVoice: !PORTAL.voice, noChat: () => portalSdk.chatOff } : {}),
});
if (PORTAL) { const chat = () => document.body.classList.toggle('nochat', portalSdk.chatOff); chat(); portalSdk.onSettings(chat); }
crewHas = () => (together.crew && together.crew.crew && together.crew.sky ? together.crew.sky.now : null);
// the crew's day as a picture (src/crewday.js, src/daycard.js: only fetched when somebody asks for it)
let dayUrl = null, dayBlob = null;
const dayUnits = { len: fmtLen, alt: fmtAlt, near: fmtFar, speed: (v) => (settings.units === 'imperial' ? `${Math.round(v * 2.23694)} mph` : `${Math.round(v * 3.6)} km/h`) };
async function openDay() {
  const rows = together.dayRows(); if (!rows || !ride) return; let card; try { card = await import('./daycard.js'); } catch { toast('The card could not be loaded. Try again in a moment.'); return; } if (!ride || !world) return;
  const d = { rows, place: ride.place.name, date: new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' }), f: dayUnits, foot: PORTAL ? '' : 'lostak.github.io/dirtline', colour: (j) => gearItem('jersey', j).color, reach: MAP_R,
    local: (lat, lon) => ride.frame.toLocal(lat, lon), height: (x, z) => (world.terrain.has(x, z) ? world.ground(x, z) : NaN), land: { wood: (x, z) => world.canopyAt(x, z), lake: (x, z) => !!world.water.lakeAt(x, z), dry: world.dryAt(0, 0), red: world.fun ? 0 : southwest(ride.place.lat, ride.place.lon, world.ground(0, 0)), snow: WET[3] }, trails: ride.listed.filter((r) => r.kind === 'mtb').map((r) => r.pts), lifts: (ride.lifts || []).map((l) => l.pts) };
  const cv = card.drawCard(d); dayBlob = await new Promise((ok) => cv.toBlob(ok, 'image/png')); if (!dayBlob) return; if (dayUrl) URL.revokeObjectURL(dayUrl); dayUrl = URL.createObjectURL(dayBlob);
  $('dayImg').src = dayUrl; $('dayImg').alt = card.cardAlt(d); $('daySave').href = dayUrl; $('dayShare').classList.toggle('hide', !navigator.canShare); if (openPanel !== 'dayp') togglePanel('dayp');
}
$('crewDay').onclick = openDay;
$('daySave').addEventListener('click', (e) => { if (!dayUrl) e.preventDefault(); else toast('Card saved', 1500); });
$('dayShare').onclick = async () => {
  if (!dayBlob) return; const file = new File([dayBlob], 'dirtline-crew-day.png', { type: 'image/png' });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: 'Dirtline', text: `Our day at ${ride ? ride.place.name : 'the park'} on Dirtline` }); else $('daySave').click(); } catch { /* cancelled */ }
};
// several stages in a row (src/stages.js)
const stages = new Stages({
  crew: () => together.crew, routes: () => (ride ? ride.listed.filter((r) => !isDrawn(r.id) || !(together.crew && together.crew.peers.size)) : []), routeKey, routeForKey: together.h.routeForKey, startOf: together.h.startOf, toast, fmtTime, pause: adBreak,
  fieldFor: (route, riders, seed) => { const f = riders ? together.h.raceField(route, riders, false) : canRace(route) ? { n: FIELD.N, ...lieOn(route) } : null; return f && { ...f, seed }; },
  ride: (route, at) => { if (!ride) return; if (at) together.h.rideRoute(route, at); else { closeReplay(); closeOver(); teleportToRoute(route); } },
});
// another rider on the trail when nobody else is there (src/locals.js), where they are now, and what is heard of them
const kitLook = (k) => ({ jersey: CROWD.KITS[k[0]], frameColor: CROWD.KITS[k[1]], helmet: CROWD.KITS[k[2]], you: numbered(k[0] * 100 + k[1] * 10 + k[2]), bike: ['trail', 'dh', 'electric', 'trail', 'jump'][(k[0] * 3 + k[1] + k[2]) % 5] }), seenAt = new THREE.Vector3();
const locals = new Locals({ scene: S.scene, kits: CROWD.KITS.length, build: (k) => buildRider({ ...(k.look ? lookOf(k.look) : kitLook(k)), grime: newGrime(0.35 + 0.1 * ((k[0] + k[1]) % 4), WET[0] * 0.6) }), pose: poseRider, drop: (m) => { S.scene.remove(m); disposeRider(m); }, breath, dust: together.h.dust, kick: together.h.kick, mark: together.h.mark, unmark: together.h.unmark });
// a dual slalom (src/slalom.js): what stands on the hill for it comes once somebody calls one (src/slalomrun.js)
let dual = null, dualMod = null;
// the nearest open slope for something (fit: does it go there, cost: how good the place is; also: what more must be so)
async function openSlope(reach, fit, cost, also = null, find = findCourse, felled = false, from = bike.p) {   // (felled: trees may go for it; from: where one would like it)
  if (!ride || !world) return null; const w = world, ground = (x, z) => (w.terrain.has(x, z) ? w.terrain.ground(x, z) : null), t0 = performance.now(); let had = t0;
  const open = (x, z) => { const y = ground(x, z); const hit = y != null && w.treeHit(x, y + 0.6, z); return y != null && (felled ? !hit || hit === true : !hit && !w.trunkNear(x, z, 0.9)) && !(w.roads.index && w.roads.mapped(x, z, 0.5)) && !w.water.wet(x, z) && !w.water.creeks.near(x, z, 0.5) && !w.nearLift(x, z, 2) && !(w.features && w.features.height(x, z) > 0.05) && (!also || also(x, z)); };
  for (const look = find(from.x, from.z, ground, open, reach, fit, cost); ;) {
    const until = performance.now() + clamp((performance.now() - had) * 0.15, 3, 40); let r; do r = look.next(); while (!r.done && performance.now() < until); if (world !== w) return null; had = performance.now();   // (where pictures come slowly a longer look at a time is not felt either)
    if (r.done) return r.value; if (performance.now() - t0 > 15000) return null; await new Promise((go) => setTimeout(go, 8));
  }
}
async function findSlalom() { const c = await openSlope(); if (!c || !ride) return null; const g = ride.frame.toGeo(c.x, c.z); return { lat: g.lat, lon: g.lon, yaw: yawOf(c), len: c.len }; }
async function slalomNow(was, s, ends) {
  const at = performance.now(); if (!s) { if (dual) dual.clear(); return; } dualMod ||= import('./slalomrun.js'); let M; try { M = await dualMod; } catch { dualMod = null; toast('The slalom gates could not be loaded. Check your connection.', 3500); return; }
  const now = together.crew && together.crew.bike; if (!now || now.s.id !== s.id || !ride) return;
  dual ||= new M.SlalomRun({
    scene: S.scene, figure: locals.h, me: () => together.crew.me.id, world: () => world, bike: () => bike, toLocal: (lat, lon) => ride.frame.toLocal(lat, lon), eye: () => S.camera.position, seen: inPicture,
    put: (x, z, yaw, ms) => { const drop = performance.now() + ms; hopTo(x, z, yaw); ride.gateAt = 0; ride.dropAt = drop; ride.count = Math.max(0.1, ms / 1000); if (openPanel === 'crew') togglePanel('crew'); },
    down: (id, run, ms, missed) => together.crew && together.crew.down(id, run, ms, missed), pace: () => rivalPace(progress.stats.slalomWins, progress.stats.slaloms - progress.stats.slalomWins),
    pass: (ok) => { if (ok) sound.click(0.5); else { sound.thud(0.5); toast('Gate missed: one second more', 1400); } },
  });
  dual.news(was, s, ends - (performance.now() - at));
}
// a slopestyle contest (src/slopestyle.js): its course is a trail like a drawn one (src/drawn.js), so that its code builds it for everybody
const courseOn = (r) => { const t = r && ride && isDrawn(r.id) && ride.drawn.find((o) => `way/${o.id}` === r.id); return isCourse(t) ? t : null; };
async function findShow() {
  if (!ride || !ride.relay || !world || !bike) return ''; const near = (t) => { const a = ride.frame.toLocal(t.pts[0].lat, t.pts[0].lon); return Math.hypot(a.x - bike.p.x, a.z - bike.p.z); };
  const stands = ride.drawn.filter((t) => isCourse(t) && near(t) < SHOW.REACH).sort((a, b) => near(a) - near(b))[0]; if (stands) return stands.code;
  const w = world, F = ride.frame, c = await openSlope(SHOW.REACH, showFits, showCost, (x, z) => !w.index.nearest(x, z, 5, (o) => o.kind !== 'run'), findCourse, true); if (!c || !ride || world !== w) return '';
  const code = (pieces) => lineCode(c.pts, { name: SHOW.NAME, style: STYLES.findIndex((s) => s.id === 'own'), grade: 2, down: true, pieces }, F), way = parseArea([wayOf(decodeTrail(code([])))], F).trails[0]; if (!way) return '';
  const at = { ground: (x, z) => (w.terrain.has(x, z) ? w.terrain.ground(x, z) : NaN), creek: null, other: null }, P = refit(way, layout(way.len), at, 6); return P.length > 3 ? code(P) : '';
}
// flags, boards, the judges' stand and people along it (src/courseside.js): fetched with the first course on the mountain
let sides = null, sidesMod = null;
function dressCourses() {
  const L = ride.listed.map((r) => [r, courseOn(r)]).filter((q) => q[1]).map(([r, t]) => ({ id: r.id, pts: r.pts, len: r.len, pieces: t.pieces })); if (sides) { sides.meet(L); return; } if (!L.length) return;
  const now = ride; (sidesMod ||= import('./courseside.js')).then((M) => { sides ||= new M.CourseSide(S.scene, crowd); if (ride === now) dressCourses(); }).catch(() => { sidesMod = null; });
}
// the judges of a run down one, or none. A run you broke off after its first jump counts as well
function judgeRun(run, r) { const was = ride.judging, t = courseOn(r); ride.judging = null; if (was && was.on && !was.sent) sendMarks(was); if (!t) return; run.judge = ride.judging = new Judges(t.pieces.map((p) => ({ s: p.s, half: halfOf(p), label: PIECES[p.k].label }))); run.judge.game = contest() ? contest().id : ''; run.against = null; }
// the contest you are in while it is being ridden, or null
const contest = () => { const c = together.crew, s = c && c.bike && c.bike.s; return s && s.k === 'show' && s.ph === 'ride' && s.p.some((r) => r[0] === c.me.id) ? s : null; };
function sendMarks(J) {
  J.sent = true; const c = together.crew, s = contest(), me = s && s.id === J.game && s.p.find((r) => r[0] === c.me.id), run = me ? (me[1] ? 1 : 0) + (me[3] ? 1 : 0) : SHOW.RUNS;
  award(progress.judged(J.marks.total)); if (run < SHOW.RUNS) { c.down(c.me.id, run, Math.round(J.marks.total * 10) + 1, J.falls); return run + 1; } return 0;
}
const showLive = () => { const J = ride && ride.run && ride.run.state === 'running' && ride.run.judge; return J ? { of: J.jumps.length, at: J.ridden, total: J.marks.total } : null; };
// you are down: the card with what each jump was worth
function judged(run, res) {
  const J = run.judge, had = progress.stats.showBest, n = sendMarks(J), m = J.marks, k = showMedal(m.total), names = ['bronze', 'silver', 'gold'], more = n && n < SHOW.RUNS; ride.judging = null;
  $('resKind').textContent = res !== 'finished' ? 'Off the course' : n ? `Slopestyle · run ${n} of ${SHOW.RUNS}` : 'Slopestyle'; $('resTime').textContent = m.total.toFixed(1);
  $('resSub').textContent = m.total > had ? (had ? `Your best yet, by ${(m.total - had).toFixed(1)}` : 'Out of 100') : `Out of 100 · your best ${had.toFixed(1)}`;
  $('resMedal').innerHTML = k ? `<div class="medal m${k}">${medalDot(k)}<b>${MEDAL_NAME[k]}</b><small>${k < 3 ? `${MEDAL_NAME[k + 1]} is ${SHOW_MEDALS[names[k]]}` : 'Top medal'}</small></div>` : `<div class="medal m0"><b>No medal yet</b><small>Bronze is ${SHOW_MEDALS.bronze}</small></div>`;
  $('resParts').innerHTML = `<ol class="marks">${J.jumps.map((j) => `<li${j.mark === null || j.fell ? ' class="none"' : ''}><small>${j.label}</small><span>${j.fell ? 'Fall' : j.mark === null ? 'Left out' : esc(trickWords({ ...j.ev, gap: 0, drop: 0, hip: 0 }))}</span><b>${j.mark === null ? '–' : j.mark.toFixed(1)}</b></li>`).join('')}</ol><p class="marksum"><span>Jumps <b>${m.jumps.toFixed(1)}</b>/70</span><span>Variety <b>${m.variety.toFixed(1)}</b>/15</span><span>Flow <b>${m.flow.toFixed(1)}</b>/15</span></p><p class="muted">${advice(J)}</p>`;
  $('result').classList.remove('sea'); for (const id of ['resCoach', 'resDaily', 'resGroup', 'resBoard']) $(id).innerHTML = ''; coached = null; for (const id of ['resChallenge', 'resRace', 'resDailyCal', 'resNext', 'resCup', 'resOn']) $(id).classList.add('hide'); $('resAgain').innerHTML = `${more ? 'Second run' : 'Ride it again'} <kbd>R</kbd>`;
  $('result').classList.remove('hide'); recorder.mark(recState()); ride.lastRun = { route: run.route, time: run.t, ghost: run.ghost.slice(), clip: recorder.clip(run.recFrom, recorder.t), company: company.clip(run.recFrom, recorder.t), daily: null };
  sound.chime(k > 0 || m.total > had); if (k > 1) together.sign.start('fist', 1); setTimeout(() => { if (ride && ride.run === run) { ride.run = null; $('runBox').classList.add('hide'); } }, 3500);
}
function showNow(news, s, me) {
  if (news === 'go') { together.showBest = progress.stats.showBest; if (!layDrawn(s.c, (r) => { closeOver(); if (openPanel) togglePanel(openPanel); teleportToRoute(r); })) toast('The course can\'t be built here.', 3000); return; }
  if (news === 'win' || news === 'end') { const T = showRows(s), at = T.findIndex((r) => r[0] === me); if (s.p.length > 1) { award(progress.show(news === 'win')); sound.chime(news === 'win'); pop(news === 'win' ? 'You win the slopestyle' : `${nth(at + 1)} of ${T.length}`, `${((Math.max(1, T[at][1]) - 1) / 10).toFixed(1)} points`, news === 'win' ? 'best' : ''); } }
  if (news === 'lead') sound.chime();
}
// a race to a spot (src/dash.js): where to. mark: { x, z, name } the rider's own, or null; past: names of the places of late
let dash = null, dashMod = null;
function findSpot(mark, past) {
  if (!ride || !world || !bike) return null; const w = world, from = { x: bike.p.x, z: bike.p.z }, ground = (x, z) => (Math.hypot(x, z) < MAP_R && w.terrain.has(x, z) ? w.terrain.ground(x, z) : null);
  const p = mark || pickPlace(from, placesOf(ride.listed, ride.lifts || [], (a, b) => ground(a.x, a.z) < ground(b.x, b.z)), ground, Math.random, past) || pickOpen(from, ground, (x, z) => !w.water.wet(x, z)); if (!p) return null;
  const o = landing(w, p.x, p.z, { limit: MAP_R }), s = landing(w, from.x, from.z, { limit: MAP_R }) || from; if (!o) return null; const d = Math.hypot(o.x - s.x, o.z - s.z), a = ride.frame.toGeo(o.x, o.z), b = ride.frame.toGeo(s.x, s.z), st = progress.stats;
  return { lat: a.lat, lon: a.lon, from: [b.lat, b.lon, Math.atan2(s.x - o.x, s.z - o.z)], name: p.name, par: parTime(d, (ground(s.x, s.z) ?? 0) - (ground(o.x, o.z) ?? 0), parPace(st.dashWins, st.dashes - st.dashWins)) };
}
async function dashNow(was, s, ends) {
  const at = performance.now(); if (!s) { if (dash) dash.clear(); return; } dashMod ||= import('./dashride.js'); let M; try { M = await dashMod; } catch { dashMod = null; toast('The race could not be loaded. Check your connection.', 3500); return; }
  const now = together.crew && together.crew.bike; if (!now || now.s.id !== s.id || !ride) return;
  dash ||= new M.DashRide({
    scene: S.scene, me: () => together.crew.me.id, world: () => world, bike: () => bike, toLocal: (lat, lon) => ride.frame.toLocal(lat, lon), goal: (g, ms) => together.goal(g, ms),
    put: (x, z, yaw, ms) => { const drop = performance.now() + ms; hopTo(x, z, yaw, () => { const p = landing(world, x, z, { yaw, limit: MAP_R }); return p && { ...p, yaw }; }); ride.gateAt = 0; ride.dropAt = drop; ride.count = Math.max(0.1, ms / 1000); if (tmap.isOpen) toggleMap(); if (openPanel === 'crew') togglePanel('crew'); },
    down: (id, run, ms, missed) => together.crew && together.crew.down(id, run, ms, missed),
    told: (n) => { if (n === 'there') sound.chime(); else if (n === 'cut') toast('You are out of the race: only riding counts', 3000); },
  });
  dash.news(was, s, ends - (performance.now() - at));
}
// a relay (src/relay.js) down a route: its line, what the medals ask, and how bad a place is to hand over at: in a bend, on a jump, a deck or a steep bit
let relay = null, relayMod = null;
function relayOn(route) {
  const medals = ride && world && medalsOf(route); if (!medals || !(route.len >= RELAY.LEN)) return null; const w = world, F = ride.frame, P = route.pts, gy = (x, z) => w.terrain.ground(x, z);
  const cost = (s) => {
    let k = 0; const a = pointAt(P, Math.max(0, s - 10)); let was = a; for (let q = s - 5; q <= s + 25; q += 5) { const p = pointAt(P, Math.min(route.len, Math.max(0, q))), turn = Math.abs(Math.atan2(was.dx * p.dz - was.dz * p.dx, was.dx * p.dx + was.dz * p.dz)); k += turn * 1.2; was = p; if (w.features && w.features.at(p.x, p.z).some((f) => Math.hypot(f.x - p.x, f.z - p.z) < 7) || w.bridges && w.bridges.on(p.x, p.z, 1)) k += 1; }
    const b = pointAt(P, Math.min(route.len, s + 25)), ya = gy(a.x, a.z), yb = gy(b.x, b.z); if (ya != null && yb != null) { const g = (ya - yb) / 35; k += g < 0 ? -g * 12 : Math.max(0, g - 0.22) * 8; } return k;
  };
  return { line: P.map((p) => { const g = F.toGeo(p.x, p.z); return [g.lat, g.lon]; }), name: String(route.name || 'the trail').slice(0, RELAY.NAME), medals: [medals.gold, medals.silver, medals.bronze], ref: medals.ref, cost };
}
async function relayNow(was, s, ends) {
  const at = performance.now(); if (!s) { if (relay) relay.clear(); return; } relayMod ||= import('./relayride.js'); let M; try { M = await relayMod; } catch { relayMod = null; toast('The relay could not be loaded. Check your connection.', 3500); return; }
  const now = together.crew && together.crew.bike; if (!now || now.s.id !== s.id || !ride) return;
  relay ||= new M.RelayRide({
    scene: S.scene, me: () => together.crew.me.id, world: () => world, bike: () => bike, toLocal: (lat, lon) => ride.frame.toLocal(lat, lon), goal: (g, ms) => together.goal(g, ms), model: (id) => (replay ? null : together.drawnAs(id)),
    rider: (id) => { const r = together.local.find((q) => q.id === id), p = together.crew.peers.get(id), l = p && p.interp && p.interp.latest; if (r) return { d: r.d, v: r.s.speed || 0 }; if (!l) return null; const q = ride.frame.toLocal(l.lat, l.lon); return { d: Math.hypot(q.x - bike.p.x, q.z - bike.p.z), v: l.speed || 0 }; },
    put: (x, z, yaw, ms, hold) => { const drop = performance.now() + ms; hopTo(x, z, yaw, () => ({ x, z, yaw })); if (hold) { ride.gateAt = 0; ride.dropAt = drop; ride.count = Math.max(0.1, ms / 1000); } if (tmap.isOpen) toggleMap(); if (openPanel === 'crew') togglePanel('crew'); },
    told: (n) => { if (n === 'yours') { sound.clap(); sound.chime(true); } else if (n === 'gave') { sound.clap(); toast('Handed over! Your next place comes up.', 2200); } else if (n === 'roll') sound.ping(); if (n !== 'moved' && navigator.vibrate) try { navigator.vibrate(n === 'roll' ? 60 : 30); } catch { /* not allowed */ } },
  });
  relay.news(was, s, ends - (performance.now() - at));
}
const RAIL_BELL = 13;   // s before a train comes that a crossing's bell rings
// a train is heard from far off, and in America blows for every road it comes to: two long, a short and a long one (src/railway.js, src/sound.js)
const blown = new Map();
function railSound(at, pan, on) {
  const R = world.rail; if (!R) return; const n = on ? R.heard(at.x, at.z) : null; sound.rails(n && n.d < TRAIN_HEARD.FAR ? { d: n.d, pan: pan(n), v: n.v } : null); if (!on) return;
  let bell = null; for (const c of R.crossings) {
    const s = R.soon(c), d = Math.hypot(c.x - at.x, c.z - at.z); if (s < RAIL_BELL && d < 90 && (!bell || d < bell.d)) bell = { d, pan: pan(c) };
    if (s > 0 && s < 11 && d < 900) { const k = `${Math.round(c.x)};${Math.round(c.z)}`, comes = R.t + s; if (!(Math.abs(comes - blown.get(k)) < 40)) { blown.set(k, comes); sound.horn(d, pan(c), R.land === 'far west'); } }
  }
  sound.bell(bell);
}
// riding as a train, with friends or whoever else is on the trail (src/train.js)
const train = new Train(); let trainT = 0, trainHit = 0;
// the line of the ghost you race, or of the friend ahead (src/trace.js)
function lineFrame(dt, me, friends) {
  lineAhead.watch(friends); const g = riding(), of = g && { ghost: g.line, every: g.every };
  if (settings.line === '0' || me.out || together.watch || (!of && !friends.length)) return lineAhead.hide();
  lineAhead.update(dt, me, of && of.ghost.length ? of : null, friends, (x, z) => world.height(x, z));
}
function trainFrame(dt, now, still) {
  if (still && !ride.lift && !replay) return;
  const me = { id: 'you', x: bike.p.x, y: bike.p.y, z: bike.p.z, yaw: bike.yaw, speed: bike.speed, air: !bike.grounded, out: bike.crashed > 0 || !!ride.lift || !!replay };
  const friends = together.local.filter((r) => r.d < 120).map((r) => ({ id: r.id, name: r.name, x: r.x, y: r.s.y, z: r.z, yaw: r.s.yaw, speed: r.s.speed, air: r.s.air, out: !!(r.s.crashed || r.s.lift || r.s.away) }));
  const others = me.out ? [] : friends.slice(); lineFrame(dt, me, friends);
  if (passer && !field.on && !me.out) others.push({ id: 'local', name: '', x: passer.x, y: passer.y, z: passer.z, yaw: passer.yaw, speed: passer.speed, air: passer.air > 0, out: false });
  towFrame(dt, me, others);
  if (!others.length && !train.on) return;
  const e = train.step(dt, me, others, !!world.index.nearest(me.x, me.z, 5)), T = train.on, bar = $('trainBar'); if (!e && (!T || now - trainT < 200)) return; trainT = now;
  if (e && e.kind === 'off') { const best = progress.trained(e.train); toast(trainOver(e.train, fmtNear, best), 3800); award(progress.check()); }
  if (e && e.kind === 'jump') { trainHit = now + 1400; sound.chime(true); $('tnHit').textContent = e.riders > 2 ? `All ${e.riders} over it! +${TRAIN.JUMP.POINTS * (e.riders - 1)}` : `Both over it! +${TRAIN.JUMP.POINTS}`; }
  bar.classList.toggle('hide', !T); bar.classList.toggle('hit', !!T && now < trainHit); if (T) { const [a, b] = trainLine(T, fmtNear); $('tnN').textContent = a; $('tnM').textContent = b; bar.classList.toggle('loose', T.n < 2); }
}
// in the slipstream of whoever rides in front: a friend, somebody on the trail or a rival (src/slipstream.js). A daily is everybody's own ride: no help there
let towOn = 0, towLit = 0, rubV = 0, rubAt = 0;
function towFrame(dt, me, others) {
  const run = ride.run, racers = field.on ? passers : [], riders = me.out || (run && (run.daily || run.cup || run.season)) ? [] : racers.length ? [...others, ...racers] : others;
  bike.tow = easeTo(bike.tow, riders.length ? shelter(me, riders) : 0, dt);
  rubV = rubbed(rubV, riders.length && !together.watch ? rub({ ...me, id: together.crew ? together.crew.me.id : me.id }, riders) : 0, dt); if (Math.abs(rubV) > RUB.FELT && performance.now() > rubAt) { rubAt = performance.now() + 900; feel({ type: 'rub' }); }   // each other's shoulder
  const on = bike.tow >= WAKE.FELT && bike.speed > WAKE.SPEED[0]; if (on) { towOn += dt; progress.stats.towed += bike.speed * dt; progress.dirty = true; } else if (towOn) { towOn = 0; award(progress.check()); }
  if (towOn > 1.2 && +(settings.towtips || 0) < 2 && !(tut && !tut.done)) { towOn = -1e6; settings.towtips = String(+(settings.towtips || 0) + 1); saveSettings(); toast('In the slipstream: less wind, more speed. Then pull out and pass.', 4500); }
  const lit = on ? shown(bike.tow) : 0; if (Math.abs(lit - towLit) < 0.02 && !!lit === !!towLit) return; towLit = lit; $('speedo').classList.toggle('towed', !!lit); $('tow').style.transform = `scaleX(${lit.toFixed(2)})`;
}
let passer = null, passers = [], passerHeard = [], heardNow = false;
// the riders in a race with you (src/field.js)
const field = new Field({ ...locals.h, tags: $('tags') });
let tagged = [];   // (where name tags are already: one that would lie over a nearer one waits)
const tagTo = (tag, x, y, z, d) => { seenAt.set(x, y, z).project(S.camera); const px = (seenAt.x * 0.5 + 0.5) * innerWidth, py = (-seenAt.y * 0.5 + 0.5) * innerHeight, on = !replay && tagged && seenAt.z < 1 && Math.abs(seenAt.x) < 1.1 && Math.abs(seenAt.y) < 1.1 && !tagged.some(([a, b]) => Math.abs(a - px) < 66 && Math.abs(b - py) < 19); if (on) tagged.push([px, py]); tag.style.display = on ? '' : 'none'; if (on) { tag.style.transform = `translate(${px}px, ${py}px) translate(-50%, -100%)`; tag.style.opacity = d < 45 ? 1 : 0.7; } };
// your place, big beside the clock; it jumps when you win one or lose one
let placeWas = 0;
function showPlace(me, of) {
  const el = $('runPlace'), n = me ? me.place : 0; el.classList.toggle('hide', !n); if (n === placeWas) return;
  if (n) { el.firstChild.textContent = nth(n); el.lastChild.textContent = `/${of}`; el.classList.remove('up', 'down'); void el.offsetWidth; if (placeWas) el.classList.add(n < placeWas ? 'up' : 'down'); }
  placeWas = n;
}
let stageT = 0, raceClock = 0, raceLead = 0, raceT = 0, racePlaces = new Map();
function raceFrame(dt, now, at, still) {
  const run = ride && ride.run && ride.run.race ? ride.run : null;
  // once you are down they ride on for a while; a replay of the race has them where they were
  // (they set off when you do, as the gate is open, and go by your clock: the little they had ridden by the time you were through is made up over the first seconds)
  if (run && run.state === 'running') { raceLead *= Math.exp(-(still || replay ? 0 : dt) / 2.5); raceClock = run.t + raceLead; } else if (run && run.state === 'gate') raceLead = raceClock = raceClock > 0 || bike.speed > 0.5 ? Math.min(1.6, raceClock + (still || replay ? 0 : dt)) : 0; else if (run && run.state === 'ready') raceLead = raceClock = 0; else if (!replay && !still) { raceClock += dt; ride.raceOut -= dt; }
  const again = replay && replay.raceAt != null, clock = again ? Math.max(0, replay.raceAt + replay.player.t) : raceClock;
  if (replay ? !again : !run && ride.raceOut <= 0) { field.hide(); if (!replay) $('runRace').classList.add('hide'); return; }
  const step = again ? Math.min(0.05, Math.max(0, clock - field.clock)) : still ? 0 : dt;
  passers = field.update(step, world, clock, { x: at.x, z: at.z, speed: at.speed ?? bike.speed }, QN, inPicture, S.camera);
  { const e = S.camera.matrixWorld.elements, c = S.camera.position; passerHeard = still || again ? [] : passers.filter((p) => p.d < 45).sort((a, b) => a.d - b.d).slice(0, 3).map((p) => { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz) || 1; return { id: p.id, d: Math.max(1, d - 4), pan: (dx * e[0] + dz * e[2]) / d, speed: p.speed, air: p.air > 0 }; }); }
  if (run && run.state === 'running') { const me = together.raceMe(run); if (now - raceT > 250) { raceT = now; const rows = together.renderRace(run, now, fieldRows(field.list, run.t, { at: run.at, t: run.t, hist: together.myRace.race.hist }, timeAt)); racePlaces = new Map(rows.map((x) => [x.id, x.place])); showPlace(rows.find((x) => x.you), rows.length); } } else if (run && run.state === 'ready') racePlaces.clear();
  tagged = $('result').classList.contains('hide') ? [] : null; field.tags(racePlaces, tagTo);
}
const inPicture = (x, y, z) => { seenAt.set(x, y, z).project(S.camera); return seenAt.z < 1 && Math.abs(seenAt.x) < 1.15 && Math.abs(seenAt.y) < 1.15; };
function checkGroupWin() {
  const g = together.crew && together.crew.group, rows = together.crew ? together.crew.standings() : [];
  if (g && !g.winCredited && rows.length >= 2 && rows[0].you) { g.winCredited = true; progress.stats.groupWins++; progress.dirty = true; award(progress.check()); }
}
together.onGroup = () => {
  checkGroupWin(); stages.heard(); if (!ride || $('result').classList.contains('hide')) return;
  if (stages.on && stages.done >= 0) $('resGroup').innerHTML = stages.html(); else if (ride.lastGroup) {   // a friend is down too: the table again, with everybody the game brought along; not for a call to the next trail
    const g = together.crew && together.crew.group, run = ride.lastRun; if (!g || g.key === ride.lastGroup) $('resGroup').innerHTML = together.standingsHtml(run && run.race ? raceOrder({ ...run, t: run.time }) : null);
  }
};

// ---------- boot ----------
document.addEventListener('visibilitychange', () => { if (document.hidden) keys.clear(); });
requestAnimationFrame(frame);
const qs = new URLSearchParams(location.search); { const g = new URLSearchParams(location.hash.slice(1)).get('g'); if (g) qs.set('g', g); }   // (a run to beat: gameLink)
// a portal passes invite links' params through its SDK, not the page's own query
if (PORTAL) await Promise.race([portalUp, new Promise((r) => setTimeout(r, 1500))]).then(() => { const ip = portalSdk.ready && portalSdk.sdk.game.inviteParams; if (ip) for (const [k, v] of Object.entries(ip)) if (!qs.has(k)) qs.set(k, String(v)); }).catch(() => {});
if (!qs.get('at') && PORTAL && PORTAL.land) {
  // a portal lands the player on a trail: the first fun map
  startRide({ ...FUN_START });
} else if (qs.get('at')) {
  const [lat, lon] = qs.get('at').split(',').map(Number);
  const f = findFeatured(qs.get('s') || '') || findFun(qs.get('s') || '');
  const g = qs.get('g') ? decodeGhost(qs.get('g')) : null;
  const challenge = g && g.length ? { ghost: g, time: Number(qs.get('gt')) || 0, look: readLook(qs.get('gl')), name: ((n) => (qs.get('gr') === '1' ? `${n || 'A rider'}'s real ride` : n))(NAME_RE.test(qs.get('gw') || '') ? cleanName(qs.get('gw'), 'A rider') : ''), flat: qs.get('gr') === '1' } : null;
  const stand = standOf(tabs('dirtline:stand'), location.search); tabs('dirtline:stand', null);   // (the page opened anew for its graphics: where you were)
  if (Number.isFinite(lat) && Number.isFinite(lon)) startRide({ ...(stand ? { at: stand.at } : {}), ...(f || {}), name: qs.get('n') || (f && f.name) || 'Trails', lat, lon, trail: qs.get('t') || (f && f.trail) || undefined, challenge, crew: (qs.get('crew') || '').toUpperCase() || undefined, daily: /^\d{4}-\d\d-\d\d$/.test(qs.get('d') || '') ? qs.get('d') : undefined, cup: /^\d{4}-\d\d-\d\d$/.test(qs.get('w') || '') ? qs.get('w') : undefined, drawn: decodeTrail(qs.get('dl')) ? qs.get('dl') : undefined }).then(() => { if (stand && stand.lower && ride && mode === 'ride') toast(`Graphics are on ${stand.lower === 'low' ? 'Low' : 'Medium'} now, because they stopped twice. You can change that in Settings.`, 7000); });
  else showPicker();
} else showPicker();
window.__dirtline = { inp, get pan() { return pan; }, viewBook, get lookAt() { return lookAt; }, onEvent, openSeason, restartRun, setLight, get skyLife() { return skyLife; }, routeKey, rideTrail, get sides() { return sides; }, get film() { return film; }, set filmShort(v) { filmShort = v; }, openFilm, clock, trapHeard, get band() { return band; }, get drill() { return drill; }, get coached() { return coached; }, storm, get storming() { return storming; }, climb, pumps, laps, chase, pumpUp, toPump, bags, bagUp, landLight, get rubbing() { return rubV; }, get dual() { return dual; }, get dash() { return dash; }, get relay() { return relay; }, planning, notes, leaveNote, get noteNear() { return noteNear; }, fires, lightFire, firePlace, again, balls, throwBall, tilt, ready, decodeTrail, graphics: { get G() { return G; }, get Q() { return Q; }, get waits() { return gfxPanel.waits(); } }, behind, farBook, get ghost() { return ghostModel; }, desert, beams, get post() { return post; }, houseShade, evening, drawScene: (t) => S.draw(t, world && world.farRoot), stage: S, tmap, maker, layDrawn, trailLink, sketches, paused, get tumble() { return tumble; }, dust, strew, climbers, hedges, groundShade, wildlife, crowd, walkers, locals, field, stages, train, company, line: lineAhead, castShade, get frameNow() { return lastFrame; }, get swap() { return swap; }, screenRatio: () => (pic.post ? most() : own() * scaler.scale), get renderEvery() { return renderEvery; }, set renderEvery(n) { renderEvery = Math.max(1, Math.round(n) || 1); }, input: inp, sound, feel, stats, scene: S.scene, lights: S.LIGHTS, recorder, get replay() { return replay; }, get rider() { return rider; }, setQuality: (q) => { settings.quality = q; QN = effectiveQuality(q, DEV, settings.autoCap); Q = QUALITY[QN]; resize(); }, get quality() { return QN; }, dev: DEV, get mode() { return mode; }, get camMode() { return camMode; }, get openPanel() { return openPanel; }, tracks, camera: S.camera, renderer: S.renderer, grass, get bike() { return bike; }, get world() { return world; }, get ride() { return ride; }, startRide, settings, together, progress, profile, account, garage, peakLabels, tshade, treeShade, understory, birds, scaler };
