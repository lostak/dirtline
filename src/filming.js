// A film as a file: pictures squeezed by the browser's own encoder (WebCodecs) as they are drawn, one after the other however long each
// takes, then the sound to them, then both put into an MP4 (src/mp4.js). Loaded when somebody wants a film, nobody else pays for it.
import { bitsOf, FILM } from './film.js';
import { mp4 } from './mp4.js';
import { paperFor, playTape } from './ears.js';
import { Sound } from './sound.js';
export * from './film.js';
export * from './ears.js';

// H.264 plays everywhere, and is what the places that take short films want; VP9 where a browser cannot make it
const PICTURES = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.42001f', 'vp09.00.40.08'], SOUNDS = ['mp4a.40.2', 'opus'], RATE = 48000, LOUD = 160000;
export const canFilm = () => typeof VideoEncoder === 'function' && typeof VideoFrame === 'function';
// how this browser squeezes pictures of that size, or null
export async function pickPictures(size, fps = FILM.FPS) {
  if (!canFilm()) return null;
  for (const codec of PICTURES) {
    const c = { codec, width: size[0], height: size[1], bitrate: bitsOf(size, fps), framerate: fps, latencyMode: 'quality', ...(codec.startsWith('avc') ? { avc: { format: 'avc' } } : {}) };
    try { if ((await VideoEncoder.isConfigSupported(c)).supported) return c; } catch { /* the next */ }
  }
  return null;
}
export class Filming {
  // how: from pickPictures
  constructor(how) {
    this.how = how; this.samples = []; this.desc = null; this.color = null; this.failed = null;
    this.enc = new VideoEncoder({ output: (c, m) => { const data = new Uint8Array(c.byteLength); c.copyTo(data); this.samples.push({ data, ts: c.timestamp, dur: c.duration || 1e6 / how.framerate, key: c.type === 'key' }); if (m && m.decoderConfig) { this.desc ||= m.decoderConfig.description || null; this.color ||= m.decoderConfig.colorSpace || null; } }, error: (e) => { this.failed = e; } });
    this.enc.configure(how);
  }
  // no more than a few pictures wait for the encoder: they are large
  get ready() { return !!this.failed || this.enc.encodeQueueSize < 3; }
  add(canvas, i) { const us = 1e6 / this.how.framerate, f = new VideoFrame(canvas, { timestamp: Math.round(i * us), duration: Math.round(us) }); try { this.enc.encode(f, { keyFrame: i % (FILM.KEY * this.how.framerate) === 0 }); } catch (e) { this.failed ||= e; } finally { f.close(); } }
  stop() { try { if (this.enc.state !== 'closed') this.enc.close(); } catch { /* closed already */ } }
  // tape: what is heard (src/ears.js), or null. { blob, codec, sound: what it is squeezed with, or null }
  async finish(tape) {
    if (this.failed) throw this.failed; await this.enc.flush(); if (this.failed) throw this.failed; const n = this.samples.length, { framerate: fps, codec, width: w, height: h } = this.how; this.stop();
    const audio = tape ? await squeeze(await hear(tape, n, fps)).catch((e) => { console.warn('a film without sound', e); return null; }) : null;
    return { blob: new Blob(mp4({ video: { codec, w, h, desc: this.desc, color: this.color, samples: this.samples }, audio }), { type: 'video/mp4' }), codec, sound: audio && audio.codec, secs: n / fps };
  }
}
// a phone's speaker in a feed: the loudest moment goes up to where films usually have it, but a quiet ride is not blown up into a storm
export const loudness = (top) => (top > 0 ? Math.min(2.2, 0.85 / top) : 1);
// the tape, heard: n pictures of it, in stereo
export async function hear(tape, n, fps) {
  const ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, Math.ceil(n / fps * RATE), RATE), paper = paperFor(ctx), s = new Sound(); s.build(paper); playTape(tape, s, paper, fps);
  const out = await ctx.startRendering(), edge = Math.round(RATE * 0.06); let top = 0; for (let c = 0; c < out.numberOfChannels; c++) { const d = out.getChannelData(c); for (let i = 0; i < d.length; i++) top = Math.max(top, Math.abs(d[i])); } const k = loudness(top);
  for (let c = 0; c < out.numberOfChannels; c++) { const d = out.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] *= k * Math.min(1, i / edge, (d.length - 1 - i) / edge); }   // (no click where it begins and ends)
  return out;
}
async function squeeze(buf) {
  if (typeof AudioEncoder !== 'function' || typeof AudioData !== 'function') return null; let how = null;
  for (const codec of SOUNDS) { const c = { codec, sampleRate: RATE, numberOfChannels: 2, bitrate: LOUD }; try { if ((await AudioEncoder.isConfigSupported(c)).supported) { how = c; break; } } catch { /* the next */ } } if (!how) return null;
  const samples = []; let desc = null, bad = null; const enc = new AudioEncoder({ output: (c, m) => { const data = new Uint8Array(c.byteLength); c.copyTo(data); samples.push({ data, ts: c.timestamp, dur: c.duration || 0, key: true }); if (m && m.decoderConfig) desc ||= m.decoderConfig.description || null; }, error: (e) => { bad = e; } });
  enc.configure(how); const L = buf.getChannelData(0), R = buf.getChannelData(1), step = RATE / 10;
  for (let i = 0; i < L.length; i += step) { const n = Math.min(step, L.length - i), d = new Float32Array(n * 2); d.set(L.subarray(i, i + n)); d.set(R.subarray(i, i + n), n); const a = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(i / RATE * 1e6), data: d }); enc.encode(a); a.close(); }
  await enc.flush(); enc.close(); if (bad) throw bad; const one = (how.codec === 'opus' ? 960 : 1024) / RATE * 1e6; for (const s of samples) s.dur ||= one; return samples.length ? { codec: how.codec, rate: RATE, channels: 2, bits: LOUD, desc, samples } : null;
}
// What is written on a picture W × H: the trail's name for the first seconds, the trick while it is done, and how fast it goes. On a tall film
// it all stands over the lowest fifth and clear of the right edge: that is where the places that show such films put their own buttons.
export function write(g, W, H, { title, trick }, { title: name, line, speed, unit }) {
  const tall = H > W * 1.2, u = Math.min(W, H) / 400, pad = 20 * u, y = tall ? H * 0.79 : H - pad, right = tall ? W - 58 * u : W - pad, face = '"Barlow Condensed", "Arial Narrow", Inter, sans-serif', top = y - 150 * u;
  const shade = g.createLinearGradient(0, top, 0, y + 30 * u); shade.addColorStop(0, 'rgba(8,14,12,0)'); shade.addColorStop(1, 'rgba(8,14,12,.5)'); g.fillStyle = shade; g.fillRect(0, top, W, y + 30 * u - top); if (y + 30 * u < H) { const low = g.createLinearGradient(0, y + 30 * u, 0, H); low.addColorStop(0, 'rgba(8,14,12,.5)'); low.addColorStop(1, 'rgba(8,14,12,.3)'); g.fillStyle = low; g.fillRect(0, y + 30 * u, W, H); }
  const space = (v) => { if ('letterSpacing' in g) g.letterSpacing = `${v * u}px`; }; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  // the speed, on the right
  g.textAlign = 'right'; g.fillStyle = '#f2efe8'; g.font = `800 ${46 * u}px ${face}`; g.fillText(String(speed), right, y); const wide = g.measureText('88').width; g.fillStyle = 'rgba(242,239,232,.75)'; g.font = `700 ${11 * u}px Inter, sans-serif`; g.fillText(unit, right, y - 42 * u); g.textAlign = 'left';
  // the name under it all, going up a little as the trail's comes in
  const room = right - wide - 14 * u - pad; g.fillStyle = '#ff7a2f'; g.font = `800 ${13 * u}px ${face}`; space(2.4); g.fillText('DIRTLINE', pad, y - 46 * u * title); space(0);
  if (title > 0) { g.globalAlpha = title; g.fillStyle = '#f2efe8'; let big = 32; do g.font = `700 ${big * u}px ${face}`; while (g.measureText(name).width > room && (big -= 2) > 18); g.fillText(name, pad, y - 15 * u, room); g.fillStyle = 'rgba(242,239,232,.85)'; g.font = `600 ${12 * u}px Inter, sans-serif`; g.fillText(line, pad, y, room); g.globalAlpha = 1; }
  if (trick && trick.k > 0) {
    const k = trick.k, ty = tall ? H * 0.17 : H * 0.15; g.textAlign = 'center'; g.globalAlpha = k; g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 12 * u; let big = 44; do g.font = `italic 800 ${big * u}px ${face}`; while (g.measureText(trick.words).width > W - pad * 2 && (big -= 2) > 20);
    g.fillStyle = '#f2efe8'; g.fillText(trick.words, W / 2, ty + (1 - k) * 10 * u, W - pad * 2); g.font = `700 ${16 * u}px Inter, sans-serif`; g.fillStyle = '#ffd3b4'; g.fillText(`${trick.secs.toFixed(1)} s · ${trick.points.toLocaleString()} points`, W / 2, ty + 24 * u + (1 - k) * 10 * u); g.shadowBlur = 0; g.shadowColor = 'transparent'; g.globalAlpha = 1; g.textAlign = 'left';
  }
}
