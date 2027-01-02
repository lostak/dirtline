// The place picker: a 3D satellite globe (MapLibre) with every ski area, MTB trail networks and featured bike parks.
import { TERRAIN_URL, IMAGERY, searchPlace } from './loader.js';
import { FEATURED } from './spots.js';
import { haversine } from './geo.js';
import { measure, wordsIn } from './measure.js';

const EMPTY = { type: 'FeatureCollection', features: [] };
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// what the map's dots are, in the colours the layers below use
export const DOTS = [['#ff7a2f', 'Bike park'], ['#36c46a', 'MTB trails'], ['#ffffff', 'Ski area']];
function legend() {
  const d = document.createElement('div'); d.className = 'maplibregl-ctrl mlegend';
  d.innerHTML = DOTS.map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join('');
  return d;
}

export async function loadIndex(url) {
  try {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 20000);
    const r = await fetch(url, { signal: ctrl.signal }); clearTimeout(t);
    if (!r.ok) return [];
    const j = await r.json();
    return j.items || [];
  } catch { return []; }
}

export class Globe {
  constructor(el, { onRide, onStatus, onList, portal = null, north = '', imperial = () => false }) {
    this.imperial = imperial;
    this.portal = portal; this.onRide = onRide; this.onStatus = onStatus || (() => {}); this.onList = onList || (() => {});
    this.resorts = []; this.networks = [];
    const ml = window.maplibregl;
    if (!ml) { this.onStatus('The globe could not load here.'); return; }
    try {
      this.map = new ml.Map({
        container: el,
        style: {
          version: 8,
          projection: { type: 'globe' },
          sources: {
            // a portal build shows no Esri photo (its terms): shaded relief from the terrain instead
            ...(portal ? {} : { sat: { type: 'raster', tiles: [IMAGERY.esri.url], tileSize: 256, maxzoom: 18, attribution: IMAGERY.esri.attribution } }),
            dem: { type: 'raster-dem', tiles: [TERRAIN_URL], encoding: 'terrarium', tileSize: 256, maxzoom: 14, attribution: 'Terrain: Mapzen, AWS Open Data' },
            resorts: { type: 'geojson', data: EMPTY, cluster: true, clusterRadius: 34, clusterMaxZoom: 8, attribution: 'Ski areas: OpenSkiMap, © OpenStreetMap contributors' },
            nets: { type: 'geojson', data: EMPTY, cluster: true, clusterRadius: 30, clusterMaxZoom: 9, attribution: '© OpenStreetMap contributors' },
          },
          sky: { 'sky-color': '#3f74b8', 'horizon-color': '#c9d7e0', 'fog-color': '#c9d7e0', 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 6, 0.6, 12, 0] },
          layers: [
            ...(portal ? [{ id: 'land', type: 'background', paint: { 'background-color': '#4f6b4a' } }, { id: 'relief', type: 'hillshade', source: 'dem', paint: { 'hillshade-shadow-color': '#1d2a1c', 'hillshade-highlight-color': '#c9d6b0', 'hillshade-exaggeration': 0.6 } }] : [{ id: 'sat', type: 'raster', source: 'sat' }]),
            { id: 'nets-c', type: 'circle', source: 'nets', filter: ['has', 'point_count'], paint: { 'circle-radius': ['interpolate', ['linear'], ['get', 'point_count'], 2, 5, 100, 11, 2000, 20], 'circle-color': '#36c46a', 'circle-opacity': 0.4, 'circle-stroke-color': '#36c46a', 'circle-stroke-width': 1.2 } },
            { id: 'nets', type: 'circle', source: 'nets', filter: ['!', ['has', 'point_count']], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 2.5, 14, 6], 'circle-color': '#36c46a', 'circle-stroke-color': '#0c1411', 'circle-stroke-width': 1.2 } },
            { id: 'resorts-c', type: 'circle', source: 'resorts', filter: ['has', 'point_count'], paint: { 'circle-radius': ['interpolate', ['linear'], ['get', 'point_count'], 2, 6, 50, 12, 800, 22], 'circle-color': '#ffffff', 'circle-opacity': 0.16, 'circle-stroke-color': '#ffffff', 'circle-stroke-opacity': 0.6, 'circle-stroke-width': 1.5 } },
            { id: 'resorts', type: 'circle', source: 'resorts', filter: ['!', ['has', 'point_count']], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 3.5, 14, 8], 'circle-color': ['case', ['>', ['get', 'bike'], 0], '#ff7a2f', '#ffffff'], 'circle-stroke-color': '#0c1411', 'circle-stroke-width': 1.5 } },
          ],
        },
        locale: north ? { 'NavigationControl.ResetBearing': north } : {},   // the compass says what it does the way this device works
        center: [-100, 42], zoom: 2.2, pitch: 0, maxPitch: 80, attributionControl: { compact: true },
        pixelRatio: Math.min(devicePixelRatio || 1, 2), fadeDuration: 0,
      });
      this.map.addControl(new ml.NavigationControl({ visualizePitch: true }), 'top-right');
      this.map.addControl({ onAdd: legend, onRemove() {} }, 'top-left');
      // MapLibre opens its credits over the middle of a phone's map until the first drag. The sheet under the map says the
      // same all the time, so they start folded behind their button there.
      if (innerWidth <= 760) { const fold = () => { const a = el.querySelector('.maplibregl-ctrl-attrib'); if (a) { a.removeAttribute('open'); a.classList.remove('maplibregl-compact-show'); } }; fold(); this.map.once('load', fold); }
      this.pad();
      addEventListener('resize', () => this.pad());
      this.ok = true;
    } catch (e) { this.onStatus('The globe needs WebGL and network access.'); return; }
    this.popup = new ml.Popup({ closeButton: true, maxWidth: '300px', offset: 12 });
    // a place's card opens where the key to the dots is: the key makes way
    for (const [ev, on] of [['open', true], ['close', false]]) this.popup.on(ev, () => el.classList.toggle('carded', on));
    this.markers = FEATURED.map((f) => {
      const d = document.createElement('button');
      d.className = 'fpin' + (f.kind === 'trails' ? ' t' : ''); d.innerHTML = `<span>${esc(f.name)}</span>`; d.title = `${f.name}, ${f.place}`;
      d.addEventListener('click', (e) => { e.stopPropagation(); this.show({ ...f, featured: true }); });
      return new ml.Marker({ element: d, anchor: 'bottom' }).setLngLat([f.lon, f.lat]).addTo(this.map);
    });
    const sizeMarkers = () => { const z = this.map.getZoom(); for (const m of this.markers) m.getElement().classList.toggle('small', z < 4.2); };
    sizeMarkers();
    this.map.on('zoom', sizeMarkers);
    this.map.on('zoomend', () => this.terrain());
    this.map.on('moveend', () => this.onList(this.inView()));
    for (const [layer, src] of [['resorts-c', 'resorts'], ['nets-c', 'nets']]) {
      this.map.on('click', layer, async (e) => {
        const f = e.features[0];
        try { const z = await this.map.getSource(src).getClusterExpansionZoom(f.properties.cluster_id); this.map.easeTo({ center: f.geometry.coordinates, zoom: Math.min(z + 0.5, 14), duration: 800 }); }
        catch { this.map.easeTo({ center: f.geometry.coordinates, zoom: this.map.getZoom() + 2 }); }
      });
    }
    for (const layer of ['resorts', 'nets', 'resorts-c', 'nets-c']) {
      this.map.on('mouseenter', layer, () => { this.map.getCanvas().style.cursor = 'pointer'; });
      this.map.on('mouseleave', layer, () => { this.map.getCanvas().style.cursor = ''; });
    }
    this.map.on('click', 'resorts', (e) => { const p = e.features[0].properties, [lon, lat] = e.features[0].geometry.coordinates; this.show({ name: p.name, place: p.country, lat, lon, runs: p.runs, lifts: p.lifts, vert: p.vert, bike: p.bike, kind: 'resort' }); });
    this.map.on('click', 'nets', (e) => { const p = e.features[0].properties, [lon, lat] = e.features[0].geometry.coordinates; this.show({ name: p.name, place: 'MTB trail network', lat, lon, kind: 'trails' }); });
    this.map.on('click', (e) => {
      if (this.map.queryRenderedFeatures(e.point, { layers: ['resorts', 'nets', 'resorts-c', 'nets-c'] }).length) return;
      if (this.map.getZoom() < 10) { this.onStatus('Zoom in closer to ride anywhere, or pick a pin.'); return; }
      this.show({ name: 'Trails here', place: `${e.lngLat.lat.toFixed(4)}, ${e.lngLat.lng.toFixed(4)}`, lat: e.lngLat.lat, lon: e.lngLat.lng, kind: 'here' });
    });
    this.map.on('load', () => this.loadData());
  }
  async loadData() {
    const [resorts, nets] = await Promise.all([loadIndex('data/resorts.json'), loadIndex('data/networks.json')]);
    this.resorts = resorts; this.networks = nets;
    const feat = (lon, lat, props) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: props });
    this.map.getSource('resorts').setData({ type: 'FeatureCollection', features: resorts.map((r) => feat(r[2], r[1], { name: r[0], country: r[3], runs: r[4], lifts: r[5], vert: r[6], bike: r[7] & 2 ? 1 : 0 })) });
    this.map.getSource('nets').setData({ type: 'FeatureCollection', features: nets.map((r) => feat(r[2], r[1], { name: r[0] })) });
    this.onList(this.inView());
  }
  terrain() {
    const want = this.map.getZoom() > 9;
    if (want && !this.map.getTerrain()) this.map.setTerrain({ source: 'dem', exaggeration: 1.2 });
    else if (!want && this.map.getTerrain()) this.map.setTerrain(null);
  }
  inView() {
    if (!this.map || this.map.getZoom() < 4.5) return null;
    const b = this.map.getBounds(), out = [];
    for (const r of this.resorts) if (b.contains([r[2], r[1]])) { out.push({ name: r[0], place: r[3], lat: r[1], lon: r[2], runs: r[4], lifts: r[5], vert: r[6], bike: r[7] & 2, kind: 'resort' }); if (out.length > 150) break; }
    for (const f of FEATURED) if (b.contains([f.lon, f.lat])) out.unshift({ ...f, featured: true });
    return out.sort((a, b2) => (b2.featured ? 1 : 0) - (a.featured ? 1 : 0) || (b2.bike ? 1 : 0) - (a.bike ? 1 : 0) || (b2.vert || 0) - (a.vert || 0));
  }
  // Everything rideable near a point, nearest first: featured parks, ski areas (bike parks first when
  // equally close) and MTB networks. Each item gets dist (metres).
  nearest(lat, lon, n = 40) {
    const out = [];
    const add = (p) => { p.dist = haversine(lat, lon, p.lat, p.lon); if (p.dist < 400000) out.push(p); };
    for (const f of FEATURED) add({ ...f, featured: true });
    for (const r of this.resorts) add({ name: r[0], place: r[3], lat: r[1], lon: r[2], runs: r[4], lifts: r[5], vert: r[6], bike: r[7] & 2, kind: 'resort' });
    for (const r of this.networks) add({ name: r[0], lat: r[1], lon: r[2], kind: 'trails', blurb: 'Mapped mountain bike route network.' });
    const rank = (p) => p.dist * (p.featured ? 0.6 : p.bike ? 0.75 : 1);
    return out.sort((a, b) => rank(a) - rank(b)).slice(0, n);
  }
  fly(lat, lon, zoom = 12.5) { this.map.flyTo({ center: [lon, lat], zoom, pitch: zoom > 10 ? 55 : 0, duration: 2200, essential: true }); }
  show(p) {
    if (!this.map) return;
    if (this.map.getZoom() < 9.5) this.fly(p.lat, p.lon, 12.2);
    const stats = [p.runs ? `${p.runs} runs` : '', p.lifts ? `${p.lifts} lifts` : '', p.vert ? `${measure(p.vert, 'm', this.imperial())} vertical` : ''].filter(Boolean).join(' · ');
    const blurb = p.blurb || (p.kind === 'resort' ? (p.bike ? 'Mapped bike park trails here.' : 'Ride the ski runs, lift lines and any mapped trails around the resort.') : p.kind === 'here' ? 'Ride every mapped trail, path and lift within 5 km of here.' : 'Ride the mapped singletrack around here.');
    this.popup.setLngLat([p.lon, p.lat]).setHTML(`<b>${esc(p.name)}</b><div class="muted" style="font-size:12.5px">${esc(p.place || '')}${stats ? ' · ' + esc(stats) : ''}</div><p>${esc(wordsIn(blurb, this.imperial()))}</p><button class="btn go" id="rideBtn">Ride here</button>`).addTo(this.map);
    const btn = document.getElementById('rideBtn');
    if (btn) btn.onclick = () => { this.popup.remove(); this.onRide(p); };
  }
  async search(q) {
    const hits = this.portal && !this.portal.search ? [] : await searchPlace(q);   // a portal: our own index only
    // also match the ski area index by name
    const ql = q.toLowerCase();
    const local = [];
    for (const f of FEATURED) if ((f.name + ' ' + f.place).toLowerCase().includes(ql)) local.push({ ...f, featured: true });
    for (const r of this.resorts) if (r[0].toLowerCase().includes(ql)) { local.push({ name: r[0], place: r[3], lat: r[1], lon: r[2], runs: r[4], lifts: r[5], vert: r[6], bike: r[7] & 2, kind: 'resort' }); if (local.length > 25) break; }
    return local.concat(hits.map((h) => ({ name: h.name.split(',')[0], place: h.name.split(',').slice(1, 3).join(',').trim(), lat: h.lat, lon: h.lon, kind: 'here' })));
  }
  // keep the globe's centre clear of the side rail (bottom sheet on phones)
  pad() {
    if (!this.map) return;
    const rail = document.getElementById('rail');
    const phone = innerWidth <= 760;
    const h = rail ? rail.getBoundingClientRect().height : 0;
    // phones: keep a place's popup below the status bar / camera cutout and above the bottom sheet
    const sat = phone ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sat')) || 0 : 0;
    this.map.setPadding(phone ? { top: sat ? sat + 60 : 0, bottom: Math.min(h, innerHeight * 0.5), left: 0, right: 0 } : { left: 400, top: 0, bottom: 0, right: 0 });
  }
  resize() { if (this.map) { this.map.resize(); this.pad(); } }
}
