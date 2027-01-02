// Works out a featured park's trails beside the page, while that shapes the rider and sets the scene up (src/area.js, src/headstart.js), or
// finds them as they were worked out the last time (src/plankeep.js).
// { text (data/trails/<id>.json as it came), lat, lon } in; { ok, say (the area, packed), kept } out, and { done } once nothing more is to come
import './trails.js';   // (all it needs, asked for at once and not one after the other)
import './bends.js';
import './city.js';
import './drops.js';
import './hips.js';
import './wallride.js';
import './detail.js';
import './ladders.js';
import './seesaw.js';
import './logs.js';
import './pieces.js';
import './overpass.js';
import { unpackPark } from './geo.js';
import { workOut } from './area.js';
import { PLANS, buffersOf, codeOf, copyOf, keep, keyOf, shelf } from './plankeep.js';

const kept = shelf().catch(() => null);   // (none in a private window, or where the disk is full)
const rest = (ms) => new Promise((ok) => setTimeout(ok, ms));
self.onmessage = async (e) => {
  const { text, lat, lon } = e.data, S = await Promise.race([kept, rest(300)]).catch(() => null), key = S && keyOf(text, lat, lon);
  const had = S && await Promise.race([S.get(key), rest(1500)]).catch(() => null);
  if (had) { self.postMessage({ ok: true, say: had, kept: true }, buffersOf(had)); await S.touch(key, Date.now()).catch(() => {}); self.postMessage({ done: true }); return; }
  let copy = null;
  try { const { elements, ...about } = unpackPark(JSON.parse(text)), { say, send } = workOut(elements, lat, lon); say.about = about; if (S) copy = copyOf(say, send); self.postMessage({ ok: true, say }, send); } catch (err) { self.postMessage({ ok: false, error: String(err && err.message || err) }); return; }
  // put away once the ride has begun, and only if this very code is what it says it is
  if (copy) try { await rest(PLANS.LATER); const own = await Promise.all(PLANS.FILES.map((f) => fetch(new URL(`./${f}.js`, import.meta.url)).then((r) => r.text()))); if (codeOf(own) === PLANS.CODE) await keep(S, key, copy, Date.now()); } catch { /* the next time it is worked out again */ }
  self.postMessage({ done: true });
};
