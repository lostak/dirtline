// Winter: snow on the ground, on the trail's shoulders, in the spruces, on rocks, jumps and roofs; bare broadleaf trees; dead
// grass standing through it. All of it is a few lines in the shaders the land already has, switched on by one number (the
// fourth of WET, src/rain.js), so it can come and go at any time and costs nothing in summer. Where the season is Live, the
// snow that lies there today decides (Open-Meteo's snow depth), and until that is known, the time of year and the height.
// Pure (tested); knows nothing of three.js.
export const SNOW = {
  WHITE: [0.82, 0.865, 0.94],            // linear albedo: sunlit snow shines, and its shade is still blue-grey
  PACKED: 0.8,                           // ridden snow, against that
  STEEP: [0.5, 0.72],                    // world normal.y from which it holds .. lies everywhere
  TRAIL: { MID: 0.22, EDGE: 1.05, SOFT: 0.24, WET: 1.6, BARE: [1.16, 0.98, 0.72], BROWN: 0.85 },   // share of the riding line and of the shoulders under it; how soft its patches end; the dirt between is as light as this against the summer's (the white all round makes it look like tar otherwise), and brown: no dust and no grass gives it another colour then (its hue, of the same lightness, and how much of it)
  // what lies on the tread itself: snow trodden hard by tyres and boots, grey-brown with the soil they carry into it. Without it the trail was a strip of tar in a
  // white field. SHARE: how much of it on the wheels' line .. beside it; AT: from which share of its noise it lies .. covers; TINT: linear; LEAST: how much soil shows through it at its thickest
  TROD: { TINT: [0.56, 0.53, 0.5], SHARE: [0.46, 1], AT: [0.22, 0.66], LEAST: 0.12 },
  BRUSH: { OPEN: 0.62, FAR: [150, 480] },   // evergreen brush where its shrubs are drawn no more (src/scrub.js): share of the snow not seen there, m off
  WOODS: 0.3,                            // less of it on the ground under thick crowns
  TREES: [0.035, 0.085],                 // a photo this dark, far away, is forest: it shows through
  FOREST: { FROM: [0.16, 0.42], FAR: [60, 260], OPEN: 0.72, GREY: 0.7, BEHIND: [0.36, 0.37, 0.39], HUE: [1.03, 1, 0.95] },   // the same by its colour (src/decode.js canopy): from what a dot of the photo is woods .. surely; m off; share of the snow that is not seen there: between the trunks it lies in their shade; how much of the leaves' green is gone, and what twigs and bark are instead; BEHIND: what shows through a bare crown far off, snow and other twigs
  NEEDLES: 0.72, FAR: 0.5, TWIG: [0.17, 0.152, 0.14],   // most of a bough's upper side; bare twigs
  EVER: 0.8,                             // of that on trees that keep their leaves (EVER_U)
  HAZE: 1.5,                             // twigs thinner than a pixel, drawn a pixel wide: paler by this
  BARK: [0.3, 0.85], CLODS: 22, LOW: 0.72, HEAP: 0.84,   // how far up bark has to look (1: straight up) for snow to lie on it: any .. all over; its clods to the m; how white it is down there in the shade, and where it is heaped round the foot of a trunk (src/treefoot.js)
  LIFT: [14, 42, 0.5],                   // m off, from where a spruce is a few upright cards .. and nothing else, and how much more of them the snow takes for that
  TOP: [5.5, 9.5, 0.45],                 // m up a tree as it is built (src/foliage.js: they are 11 to 12 high), from where more of it lies on the boughs .. most, and how much more
  GRASS: { KEEP: 0.24, LOW: 0.72, THIN: 0.62, STRAW: [1.28, 1.06, 0.74] },   // share of the tufts that stick out, how high and wide of what they were
  COVER: { soil: 0.8, rock: 0.62, wood: 0.5, log: 0.9, roof: 0.96, wall: 0.1 },   // share of a flat top under it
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
// 1 where the broadleaf trees keep their leaves all winter (gums, New Zealand's bush: src/autumn.js leavesStay): snow lies on them as on a spruce's
// boughs then, and they don't stand bare. Set by src/world.js for the place you ride
export const EVER_U = { value: 0 };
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
// is this dot of a photo woods? src/decode.js canopy for the shader; c: linear
export const FOREST_GLSL = `
        float snowW = 0.0;   // (a whole mountainside of lit woods is no darker than a meadow: under snow it was a white sheet with a tree here and there)
        if (wetP.w > 0.0 && distance(vWorldP, cameraPosition) > ${f(SNOW.FOREST.FAR[0])}) {
          vec3 fc = pow(max(diffuseColor.rgb, 0.0), vec3(0.4545)) * 255.0; float fl = dot(fc, vec3(0.299, 0.587, 0.114));
          if (fc.g > fc.r * 0.98 && fc.b < fc.g * 1.3) snowW = smoothstep(${f(SNOW.FOREST.FROM[0])}, ${f(SNOW.FOREST.FROM[1])}, (1.0 - fl / 105.0) * 0.9 + (fc.g - (fc.r + fc.b) * 0.5) / (fl + 8.0) * 1.5);
        }`;
// the ground and the land far off (src/world.js groundMaterial): after its albedo is known. wn: its normal, dn: its grain, camD: m away
export const SNOW_GROUND = `
        if (wetP.w > 0.0) {
          float snowT = (1.0 - smoothstep(${f(SNOW.TREES[0])}, ${f(SNOW.TREES[1])}, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)))) * smoothstep(60.0, 260.0, camD), snowF = snowW * smoothstep(${f(SNOW.FOREST.FAR[0])}, ${f(SNOW.FOREST.FAR[1])}, camD);
          diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) * ${v3(SNOW.FOREST.HUE)}, snowF * ${f(SNOW.FOREST.GREY)} * (1.0 - uEver));
          float snowK = wetP.w * smoothstep(${f(SNOW.STEEP[0])}, ${f(SNOW.STEEP[1])}, wn.y + (dn - 0.5) * 0.3) * (1.0 - max(0.72 * snowT, ${f(SNOW.FOREST.OPEN)} * snowF)) * (1.0 - ${f(SNOW.WOODS)} * duffK * smoothstep(0.4, 0.6, dn))
            * (1.0 - ${f(SNOW.BRUSH.OPEN)} * brushOn * smoothstep(${f(SNOW.BRUSH.FAR[0])}, ${f(SNOW.BRUSH.FAR[1])}, camD) * mix(0.55, 1.0, smoothstep(0.38, 0.6, dn)));
          // (what lies under it still shows a little: hollows, stones and tussocks, or a far hillside is a blank sheet)
          float under = clamp(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) * 5.0, 0.0, 1.0);
          // (close by not: blades and needles showed as scratches in it. There it has crumbs of its own, the earth's: sw, src/groundcover.js)
          under = mix(under, clamp(0.5 + 1.1 * (mix(sw.g, 0.5, 0.6 * sw.a) - 0.5), 0.0, 1.0), 0.85 * swf);
          diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.25 * wetP.w), ${SNOW_WHITE} * (0.72 + 0.2 * dn + 0.26 * under), snowK); snowOn = snowK;
        }`;
// The wind's work in it: ripples round your wheels, drifts up the slope, and long soft swells as far as you can see. They are only
// tilted light (the ground's own shape stays), laid as plain waves that bend and die away, each gone before it is finer than a pixel.
// [m from crest to crest, how steep, way it runs in rad, m off from which it fades .. is gone]
export const DRIFTS = { WAVES: [[2.7, 0.14, 0.5, 22, 60], [8.3, 0.16, 0.85, 80, 240], [31, 0.13, 0.3, 320, 1000], [118, 0.11, 0.95, 1400, 4200]], BEND: 0.9,
  SHADE: [0.6, 0.72, 0.9], LIT: 1.12, TURN: [0.35, 1.3] };   // (a picture's bright end is squeezed together, and bright snow lost its shape in it: what is turned from the sun is this much of what flat ground is, and bluer, and what faces it this much more; from what share of the light flat ground has .. to)
// how the snow's surface tilts at a place, camD m off: [dh/dx, dh/dz] (JS twin of the shader's)
export function driftAt(x, z, camD) {
  let gx = 0, gz = 0, bend = 0;
  for (const [L, S, a, from, to] of [...DRIFTS.WAVES].reverse()) {
    const c = Math.cos(a), s = Math.sin(a), k = 2 * Math.PI / L, u = (x * c + z * s) * k, b = Math.sin((z * c - x * s) * k * 0.37), w = Math.cos(u + 1.4 * bend + DRIFTS.BEND * b) * (0.6 + 0.4 * bend) * S * (1 - ss(from, to, camD));
    gx += w * c; gz += w * s; bend = b;
  }
  return [gx, gz];
}
export const SNOW_DRIFTS = `
  if (snowOn > 0.0) {
    vec2 dg = vec2(0.0); float bend = 0.0, b;
${[...DRIFTS.WAVES].reverse().map(([L, S, a, from, to], i) => { const k = 2 * Math.PI / L, g = (v) => v.toFixed(6), c = Math.cos(a), s = Math.sin(a); return `${i === DRIFTS.WAVES.length - 1 ? '    #ifdef GROUND_COVER   // (the ripples round the wheels: not on Low)\n' : ''}    ${i ? `if (camD < ${f(to)}) { ` : '{ '}b = sin(dot(vWorldP.xz, vec2(${g(-s * k * 0.37)}, ${g(c * k * 0.37)}))); dg += cos(dot(vWorldP.xz, vec2(${g(c * k)}, ${g(s * k)})) + 1.4 * bend + ${f(DRIFTS.BEND)} * b) * (0.6 + 0.4 * bend) * ${f(S)} * (1.0 - smoothstep(${f(from)}, ${f(to)}, camD)) * vec2(${g(c)}, ${g(s)}); bend = b; }`; }).join('\n')}
    #endif
    normal = normalize(normal - (viewMatrix * vec4(dg.x, 0.0, dg.y, 0.0)).xyz * snowOn);
    #if NUM_DIR_LIGHTS > 0
      vec3 sunL = directionalLights[0].direction; float faces = dot(normalize(normalize(vNormal) - (viewMatrix * vec4(dg.x, 0.0, dg.y, 0.0)).xyz), sunL) / max(0.08, dot(viewMatrix[1].xyz, sunL));
      diffuseColor.rgb *= mix(vec3(1.0), mix(${v3(DRIFTS.SHADE)}, vec3(${f(DRIFTS.LIT)}), smoothstep(${f(DRIFTS.TURN[0])}, ${f(DRIFTS.TURN[1])}, faces)), snowOn * min(1.0, directionalLights[0].color.r * 0.8));
    #endif
  }`;
const BARE_DIRT = `mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))) * ${v3(SNOW.TRAIL.BARE)}, ${f(SNOW.TRAIL.BROWN)} * wetP.w) * mix(1.0, ${f(SNOW.TRAIL.WET)}, wetP.w)`;
// (JS twin) how much of the tread is under trodden snow at a noise n 0 .. 1, k: how much ridden (the wheels' line)
export const trodAt = (n, k) => { const T = SNOW.TROD; return (T.SHARE[1] + (T.SHARE[0] - T.SHARE[1]) * k) * (1 - T.LEAST) * ss(...T.AT, n); };
const TRODDEN = (n, k) => `mix(${BARE_DIRT}, ${v3(SNOW.TROD.TINT)} * (0.7 + 0.6 * e1.g), wetP.w * mix(${f(SNOW.TROD.SHARE[1])}, ${f(SNOW.TROD.SHARE[0])}, ${k}) * ${f(1 - SNOW.TROD.LEAST)} * smoothstep(${f(SNOW.TROD.AT[0])}, ${f(SNOW.TROD.AT[1])}, ${n}))`;
// the trail: brown in the line, trodden snow beside it, white to its sides. edge: 0 .. 1 across it, line: how much ridden, r: a rag of noise 0 .. 1
// (patches a step long are bars across a trail seen from far off, flat as it lies there: near you only)
export const SNOW_TRAIL = `
          if (wetP.w > 0.0) {
            float want = mix(${f(SNOW.TRAIL.MID)}, ${f(SNOW.TRAIL.EDGE)}, smoothstep(0.3, 0.95, edge)) * (1.0 - 0.6 * line), patchy = mix(0.5, blotch, 0.3 + 0.7 * near), rag = patchy * 0.4 + (e2.g * 0.6 + e1.g * 0.4) * 0.6;
            float snowK = wetP.w * smoothstep(1.0 - want - ${f(SNOW.TRAIL.SOFT)}, 1.0 - want + ${f(SNOW.TRAIL.SOFT)}, (rag - 0.5) * 1.7 + 0.5);
            diffuseColor.rgb = mix(${TRODDEN('patchy * 0.3 + e2.g * 0.5 + e1.g * 0.2 + 0.12 * edge', 'line')}, ${SNOW_WHITE} * ${f(SNOW.PACKED)} * (0.85 + 0.3 * e1.g), snowK);
          }`;
// a jump: its sides are white, what is ridden is patted snow with the dirt coming through (side: how far across, as wide as its dirt is there)
// (banked: a berm. Its low rim lies on the trail's own white shoulder: as white, or a brown wedge stands in the snow)
export const SNOW_JUMP = `
          if (wetP.w > 0.0) {
            float rimS = banked && vRide.x < 0.0 ? min(1.0, -4.5 * vRide.x) : side, lineS = banked && vRide.x < 0.0 ? line * (1.0 - smoothstep(0.5, 0.9, rimS)) : line;
            float want = mix(${f(SNOW.TRAIL.MID)}, ${f(SNOW.TRAIL.EDGE)}, smoothstep(0.35, 0.95, rimS)) * (1.0 - 0.5 * lineS);
            float snowK = wetP.w * smoothstep(1.0 - want - ${f(SNOW.TRAIL.SOFT)}, 1.0 - want + ${f(SNOW.TRAIL.SOFT)}, (a * 0.5 + rag * 0.5 - 0.5) * 1.7 + 0.5);
            diffuseColor.rgb = mix(${TRODDEN('a * 0.3 + e2.g * 0.5 + e1.g * 0.2 + 0.12 * rimS', 'lineS')}, ${SNOW_WHITE} * ${f(SNOW.PACKED)} * (0.85 + 0.3 * e1.g), snowK);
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

// A road after the plough: wheels have worn it down to the tarmac, wet and dark, with salt dried on it; between them and along its
// edges the snow is still there, pressed hard, dirty where tyres throw it. Share of it that lies on: the wheels' two bands of a lane,
// the strip between them, the edge (from EDGE m inside it), a crossing where everybody turns, a car park's bays; CRISP: how sudden its patches end
export const PLOUGHED = { BAND: 0.05, CROWN: 0.42, EDGE: [0.75, 0.05, 0.97], CROSS: 0.2, BAY: 0.62, CRISP: 0.045, DAMP: 0.62, SALT: [0.33, 0.335, 0.34], GREY: [0.3, 0.285, 0.265] };
// (JS twin) a: m from the centre line, hw: half its width, open: how far inside another road, bay: in a car park's bay
export function roadSnow(a, hw, open = 0, bay = 0) {
  const P = PLOUGHED, lane = hw > 2.4 ? Math.abs(a - hw * 0.5) : a, m = (x, y, t) => x + (y - x) * t;
  return m(m(m(m(P.CROWN, P.BAND, 1 - ss(0.3, 0.62, Math.abs(lane - 0.75))), P.BAY, bay), P.EDGE[2], ss(hw - P.EDGE[0], hw - P.EDGE[1], a) * (1 - open)), P.CROSS, open * (1 - bay));
}
// goes into the road's own colour code (src/roads.js): needs its two looks at the tarmac, t (chips) and w (wear), wear, chip, hw, open, gravel; no look more: a road fills half the picture
export const SNOW_ROAD = (aisle) => `
          if (wetP.w > 0.0 && gravel < 0.5) {
            float aS = abs(vRd.x), bay = step(0.5, vLook.w) * smoothstep(${f(aisle / 2 - 0.2)}, ${f(aisle / 2 + 0.3)}, aS), laneS = hw > 2.4 ? abs(aS - hw * 0.5) : aS;
            float want = mix(mix(mix(mix(${f(PLOUGHED.CROWN)}, ${f(PLOUGHED.BAND)}, 1.0 - smoothstep(0.3, 0.62, abs(laneS - 0.75))), ${f(PLOUGHED.BAY)}, bay), ${f(PLOUGHED.EDGE[2])}, smoothstep(hw - ${f(PLOUGHED.EDGE[0])}, hw - ${f(PLOUGHED.EDGE[1])}, aS) * (1.0 - open)), ${f(PLOUGHED.CROSS)}, open * (1.0 - bay));
            // patches, lumps and grit: the tarmac's own wear and chips
            float grit = t.r, n = clamp(0.5 + wear * 2.1 + chip * 0.45, 0.0, 1.0), soft = ${f(PLOUGHED.CRISP)} + 0.7 * fwidth(n), at = 1.0 - want;
            float on = smoothstep(at - soft, at + soft, n), wet = smoothstep(at - 0.3, at, n), thick = smoothstep(at, at + 0.35, n);
            vec3 bare = diffuseColor.rgb * mix(1.0, ${f(PLOUGHED.DAMP)}, 0.5 + 0.5 * wet); bare = mix(bare, ${v3(PLOUGHED.SALT)}, 0.22 * (1.0 - wet) * smoothstep(0.35, 0.7, grit + wear));
            vec3 lies = mix(${v3(PLOUGHED.GREY)}, ${SNOW_WHITE} * ${f(SNOW.PACKED)}, 0.45 + 0.55 * thick) * (0.82 + 0.36 * grit);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(bare, lies, on), wetP.w);
          }`;

// a pavement: swept in the middle, trodden snow left in the joints and along the wall; what the plough threw lies on the kerb. PATH: m from the
// kerb where the swept strip begins, how wide it is at most; the share that lies on: kerb, path, behind
export const SWEPT = { PATH: [0.55, 1.5], ON: [0.96, 0.2, 0.9] };
export const pathSnow = (u, wide) => { const S = SWEPT, to = Math.min(S.PATH[0] + S.PATH[1], wide - 0.15), m = (x, y, t) => x + (y - x) * t; return m(m(S.ON[0], S.ON[1], ss(S.PATH[0] - 0.2, S.PATH[0] + 0.15, u)), S.ON[2], ss(to - 0.2, to + 0.15, u)); };
// needs tarMap, vPv (m along, m from the kerb, how wide)
export const SNOW_PAVE = `
          if (wetP.w > 0.0) {
            float to = min(${f(SWEPT.PATH[0] + SWEPT.PATH[1])}, vPv.z - 0.15), want = mix(mix(${f(SWEPT.ON[0])}, ${f(SWEPT.ON[1])}, smoothstep(${f(SWEPT.PATH[0] - 0.2)}, ${f(SWEPT.PATH[0] + 0.15)}, vPv.y)), ${f(SWEPT.ON[2])}, smoothstep(to - 0.2, to + 0.15, vPv.y));
            float big = texture2D(tarMap, vec2(vPv.y * 0.07, vPv.x * 0.05) + 0.17).b, lump = texture2D(tarMap, vPv.yx * 0.19).b, grit = texture2D(tarMap, vPv.yx * 0.4).r;
            float n = clamp(0.5 + (big - 0.5) * 1.3 + (lump - 0.5) * 1.1 + (grit - 0.5) * 0.4, 0.0, 1.0), soft = ${f(PLOUGHED.CRISP)} + 0.7 * fwidth(n), at = 1.0 - want, up = smoothstep(0.35, 0.75, (vec4(normalize(vNormal), 0.0) * viewMatrix).y);
            vec3 bare = diffuseColor.rgb * mix(1.0, 0.72, smoothstep(at - 0.3, at, n) * up);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(bare, ${SNOW_WHITE} * mix(${f(SNOW.PACKED)}, 1.0, smoothstep(0.5, 0.9, want)) * (0.86 + 0.28 * grit), smoothstep(at - soft, at + soft, n) * up), wetP.w);
          }`;

// what lies on top of anything else that is lit (src/rain.js wetten): share k of a flat top, in patches
export const SNOW_ON = (k) => `
          if (wetP.w > 0.0) {
            vec3 snowP = (vec4(-vViewPosition, 0.0) * viewMatrix).xyz + cameraPosition; vec2 sq = snowP.xz * 1.7, si = floor(sq), sf = sq - si; sf = sf * sf * (3.0 - 2.0 * sf);
            #define SNH(o) fract((si.x + o.x) * 0.3713 + (si.y + o.y) * 0.7197 + fract((si.x + o.x) * (si.y + o.y) * 0.1931))
            float sn = mix(mix(SNH(vec2(0.0)), SNH(vec2(1.0, 0.0)), sf.x), mix(SNH(vec2(0.0, 1.0)), SNH(vec2(1.0)), sf.x), sf.y);
            // (its edge is crumbled, not a blot's: finer lumps up close)
            sq = snowP.xz * 11.0 + sn * 3.0; si = floor(sq); sf = sq - si; sf = sf * sf * (3.0 - 2.0 * sf); float snW = fwidth(sq.x) + fwidth(sq.y);
            sn += (mix(mix(SNH(vec2(0.0)), SNH(vec2(1.0, 0.0)), sf.x), mix(SNH(vec2(0.0, 1.0)), SNH(vec2(1.0)), sf.x), sf.y) - 0.5) * 0.3 * (1.0 - smoothstep(0.4, 1.6, snW)); snW = 0.045 + 0.09 * smoothstep(0.2, 1.6, snW);
            float snUp = (vec4(normalize(vNormal), 0.0) * viewMatrix).y;
            diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_WHITE}, wetP.w * smoothstep(0.35, 0.75, snUp)${k > 0.9 ? '' : ` * smoothstep(${f(1 - k)} - snW, ${f(1 - k)} + snW, sn)`});
          }`;
