// Winter: snow on the ground, on the trail's shoulders, in the spruces, on rocks, jumps and roofs; bare broadleaf trees; dead
// grass standing through it. All of it is a few lines in the shaders the land already has, switched on by one number (the
// fourth of WET, src/rain.js), so it can come and go at any time and costs nothing in summer. Where the season is Live, the
// snow that lies there today decides (Open-Meteo's snow depth), and until that is known, the time of year and the height.
// Pure (tested); knows nothing of three.js.
export const SNOW = {
  WHITE: [0.655, 0.70, 0.77],            // linear albedo: bright, with the eye (src/eye.js) where it is
  PACKED: 0.8,                           // ridden snow, against that
  STEEP: [0.5, 0.72],                    // world normal.y from which it holds .. lies everywhere
  TRAIL: { MID: 0.22, EDGE: 1.05, SOFT: 0.16, WET: 0.72 },   // share of the riding line and of the shoulders under it; how soft its patches end; the dirt between is damp
  WOODS: 0.3,                            // less of it on the ground under thick crowns
  TREES: [0.035, 0.085],                 // a photo this dark, far away, is forest: it shows through
  NEEDLES: 0.72, FAR: 0.5, TWIG: [0.085, 0.07, 0.06], TWIGS: 17,   // most of a bough's upper side; bare twigs, and how many cross a crown's card
  HAZE: 2.0,                             // twigs thinner than a pixel, drawn a pixel wide: paler by this
  LIFT: [14, 42, 0.5],                   // m off, from where a spruce is a few upright cards .. and nothing else, and how much more of them the snow takes for that
  GRASS: { KEEP: 0.24, LOW: 0.72, THIN: 0.62, STRAW: [1.28, 1.06, 0.74] },   // share of the tufts that stick out, how high and wide of what they were
  COVER: { soil: 0.8, rock: 0.62, wood: 0.5, log: 0.9, asphalt: 0.22, roof: 0.96, wall: 0.1 },   // share of a flat top under it
  LINE: { AT45: 150, PER_DEG: 160, MILD: 1300, LEAST: 500 },   // m: how low it lies in midwinter at 45 degrees, for each degree further north, and how much higher by a mild sea or in the desert, never under LEAST there
  DEPTH: [0.01, 0.06],                   // m of real snow: from where any is drawn .. all of it
};
// mild sea air (the Pacific coast, Britain, Ireland, New Zealand, coastal Norway, Liguria) and the desert of the Colorado Plateau: [S, N, W, E]
export const MILD = [[41, 56, -130, -121.2], [49, 61, -11, 2], [-48, -34, 166, 179], [58, 71, 4, 9], [43, 44.6, 7, 9.6], [34, 39.4, -114, -108.6]];
const ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// how deep in winter it is there, 0 .. 1: full from mid December to the end of February, none from May to October (half a year on in the south)
export function deepWinter(lat, d = new Date()) {
  const day = (Date.UTC(2001, d.getMonth(), d.getDate()) - Date.UTC(2001, 0, 20)) / 864e5, off = Math.abs((((day + (lat < 0 ? 182.5 : 0)) % 365) + 547.5) % 365 - 182.5);   // days from the coldest of the year
  return 1 - ss(35, 95, off);
}
export function snowLine(lat, lon) {
  const L = SNOW.LINE, own = L.AT45 - (Math.abs(lat) - 45) * L.PER_DEG;
  return MILD.some(([s, n, w, e]) => lat >= s && lat <= n && lon >= w && lon <= e) ? Math.max(L.LEAST, own + L.MILD) : own;
}
// how much snow lies there, 0 .. 1. y: m above the sea; depth: m of it measured, or null
export function snowThere(lat, lon, y, d = new Date(), depth = null) {
  if (Number.isFinite(depth)) return ss(...SNOW.DEPTH, depth);
  const w = deepWinter(lat, d); return w <= 0 ? 0 : ss(0, 150, y - snowLine(lat, lon) - (1 - w) * 2200);
}
// season: the setting
export const seasonSnow = (season, lat, lon, y, d, depth) => (season === 'winter' ? 1 : season === 'live' ? snowThere(lat, lon, y, d, depth) : 0);

// ---------- GLSL (wetP.w: how much snow lies, 0 .. 1) ----------
const f = (v) => v.toFixed(3);
export const v3 = (a) => `vec3(${a.map(f).join(', ')})`;
export const SNOW_WHITE = v3(SNOW.WHITE);
// nobody rides bare-legged in the snow: where a rider's or a spectator's legs are skin (the only thing so much redder than blue
// down there), they wear tights. c: the colour, on: a condition for it to be a leg
export const TIGHTS = { COLOR: [0.034, 0.037, 0.046], SKIN: [1.5, 2.1] };
export const tightsOver = ([r, , b], snow) => snow * ss(...TIGHTS.SKIN, r / Math.max(b, 0.001));
export const LEG_WARM = (c, on = '1.0') => `${c} = mix(${c}, ${v3(TIGHTS.COLOR)}, wetP.w * ${on} * smoothstep(${TIGHTS.SKIN.map(f).join(', ')}, ${c}.r / max(${c}.b, 0.001)));`;
// the ground and the land far off (src/world.js groundMaterial): after its albedo is known. wn: its normal, dn: its grain, camD: m away
export const SNOW_GROUND = `
        if (wetP.w > 0.0) {
          float snowT = (1.0 - smoothstep(${f(SNOW.TREES[0])}, ${f(SNOW.TREES[1])}, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)))) * smoothstep(60.0, 260.0, camD);
          float snowK = wetP.w * smoothstep(${f(SNOW.STEEP[0])}, ${f(SNOW.STEEP[1])}, wn.y + (dn - 0.5) * 0.3) * (1.0 - 0.72 * snowT) * (1.0 - ${f(SNOW.WOODS)} * duffK * smoothstep(0.4, 0.6, dn));
          // (what lies under it still shows a little: hollows, stones and tussocks, or a far hillside is a blank sheet)
          float under = clamp(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) * 5.0, 0.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.25 * wetP.w), ${SNOW_WHITE} * (0.72 + 0.2 * dn + 0.26 * under), snowK);
        }`;
// the trail: brown in the line, white to its sides. edge: 0 .. 1 across it, line: how much ridden, r: a rag of noise 0 .. 1
export const SNOW_TRAIL = `
          if (wetP.w > 0.0) {
            float want = mix(${f(SNOW.TRAIL.MID)}, ${f(SNOW.TRAIL.EDGE)}, smoothstep(0.3, 0.95, edge)) * (1.0 - 0.6 * line), rag = blotch * 0.4 + (e2.g * 0.6 + e1.g * 0.4) * 0.6;
            float snowK = wetP.w * smoothstep(1.0 - want - ${f(SNOW.TRAIL.SOFT)}, 1.0 - want + ${f(SNOW.TRAIL.SOFT)}, (rag - 0.5) * 1.7 + 0.5);
            diffuseColor.rgb = mix(diffuseColor.rgb * mix(1.0, ${f(SNOW.TRAIL.WET)}, wetP.w), ${SNOW_WHITE} * ${f(SNOW.PACKED)} * (0.85 + 0.3 * e1.g), snowK);
          }`;
// a jump: its sides are white, what is ridden is patted snow with the dirt coming through (side: how far across, as wide as its dirt is there)
// (banked: a berm. Its low rim lies on the trail's own white shoulder: as white, or a brown wedge stands in the snow)
export const SNOW_JUMP = `
          if (wetP.w > 0.0) {
            float rimS = banked && vRide.x < 0.0 ? min(1.0, -4.5 * vRide.x) : side, lineS = banked && vRide.x < 0.0 ? line * (1.0 - smoothstep(0.5, 0.9, rimS)) : line;
            float want = mix(${f(SNOW.TRAIL.MID)}, ${f(SNOW.TRAIL.EDGE)}, smoothstep(0.35, 0.95, rimS)) * (1.0 - 0.5 * lineS);
            float snowK = wetP.w * smoothstep(1.0 - want - ${f(SNOW.TRAIL.SOFT)}, 1.0 - want + ${f(SNOW.TRAIL.SOFT)}, (a * 0.5 + rag * 0.5 - 0.5) * 1.7 + 0.5);
            diffuseColor.rgb = mix(diffuseColor.rgb * mix(1.0, ${f(SNOW.TRAIL.WET)}, wetP.w), ${SNOW_WHITE} * ${f(SNOW.PACKED)} * (0.85 + 0.3 * e1.g), snowK);
          }`;
// Ice: a lake freezes over, with snow drifted across it and the wind's bare patches between; a creek keeps running, between
// shelves of ice and snow that grow in from its banks. Rivers and the sea stay open.
export const ICE = {
  BARE: [0.31, 0.5], DARK: [0.075, 0.115, 0.135], SHEEN: 0.55,   // share of the drift noise from which a lake is under snow; bare ice, and how much of the water's mirror it keeps
  BEARS: 0.5, GRIP: 0.3,                                         // snow on the ground (WET[3]) from which a lake's ice carries a rider, and what tyres find on it bare
  SHELF: 0.42, RAG: 0.7,                                         // m from a creek's edge that the ice reaches in, and how ragged
};
// p: metres on the map. x: 0 bare ice .. 1 snow; y: finer drifts
export const ICE_PARS = `
float iceH(vec2 p) { p = fract(p * vec2(0.1031, 0.1167)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
float iceN(vec2 p) { vec2 i = floor(p), q = fract(p); q = q * q * (3.0 - 2.0 * q); return mix(mix(iceH(i), iceH(i + vec2(1.0, 0.0)), q.x), mix(iceH(i + vec2(0.0, 1.0)), iceH(i + vec2(1.0)), q.x), q.y); }
vec2 iceAt(vec2 p) { float a = iceN(p * vec2(0.045, 0.09)), b = iceN(p * vec2(0.21, 0.37) + 7.0), c = iceN(p * 1.3 + 3.0); return vec2(smoothstep(${ICE.BARE.map(f).join(', ')}, a * 0.55 + b * 0.33 + c * 0.12), b * 0.6 + c * 0.4); }`;

// JS twin of its first number
export function iceSnow(x, z) {
  const fr = (v) => v - Math.floor(v), h = (i, j) => { let a = fr(i * 0.1031), b = fr(j * 0.1167); const d = a * (b + 33.33) + b * (a + 33.33); a += d; b += d; return fr((a + b) * a * 7.13); };
  const n = (u, v) => { const i = Math.floor(u), j = Math.floor(v), s = (t) => t * t * (3 - 2 * t), a = s(u - i), b = s(v - j); return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; };
  return ss(...ICE.BARE, n(x * 0.045, z * 0.09) * 0.55 + n(x * 0.21 + 7, z * 0.37 + 7) * 0.33 + n(x * 1.3 + 3, z * 1.3 + 3) * 0.12);
}

// what lies on top of anything else that is lit (src/rain.js wetten): share k of a flat top, in patches
export const SNOW_ON = (k) => `
          if (wetP.w > 0.0) {
            vec3 snowP = (vec4(-vViewPosition, 0.0) * viewMatrix).xyz + cameraPosition; vec2 sq = snowP.xz * 1.7, si = floor(sq), sf = sq - si; sf = sf * sf * (3.0 - 2.0 * sf);
            #define SNH(o) fract((si.x + o.x) * 0.3713 + (si.y + o.y) * 0.7197 + fract((si.x + o.x) * (si.y + o.y) * 0.1931))
            float sn = mix(mix(SNH(vec2(0.0)), SNH(vec2(1.0, 0.0)), sf.x), mix(SNH(vec2(0.0, 1.0)), SNH(vec2(1.0)), sf.x), sf.y);
            float snUp = (vec4(normalize(vNormal), 0.0) * viewMatrix).y;
            diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_WHITE}, wetP.w * smoothstep(0.35, 0.75, snUp) * smoothstep(${f(1 - k - 0.14)}, ${f(1 - k + 0.14)}, sn));
          }`;
