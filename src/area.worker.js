// Works out a featured park's trails beside the page, while that shapes the rider and sets the scene up (src/area.js, src/headstart.js).
// { text (data/trails/<id>.json as it came), lat, lon } in; { ok, say (the area, packed) } out
import './trails.js';   // (all it needs, asked for at once and not one after the other)
import './bends.js';
import './drops.js';
import './hips.js';
import './wallride.js';
import './detail.js';
import './ladders.js';
import './seesaw.js';
import './logs.js';
import './pieces.js';
import { unpackPark } from './geo.js';
import { workOut } from './area.js';

self.onmessage = (e) => {
  const { text, lat, lon } = e.data;
  try { const { elements, ...about } = unpackPark(JSON.parse(text)), { say, send } = workOut(elements, lat, lon); say.about = about; self.postMessage({ ok: true, say }, send); } catch (err) { self.postMessage({ ok: false, error: String(err && err.message || err) }); }
};
