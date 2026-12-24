// Bakes the stars you see with the naked eye into data/stars.bin: node scripts/bake-stars.mjs <bsc5-short.json> [out]
// From the Yale Bright Star Catalogue, 5th edition (public domain), as JSON: github.com/brettonw/YaleBrightStarCatalog.
// Six bytes a star, the brightest first (src/stars.js reads them): right ascension and declination, magnitude, colour.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FAINT, packStars } from '../src/stars.js';

const num = (s) => { const m = s.match(/^([+-]?)(\d+)[^\d]+(\d+)[^\d]+([\d.]+)/); return (m[1] === '-' ? -1 : 1) * (+m[2] + m[3] / 60 + m[4] / 3600); };
const all = JSON.parse(readFileSync(process.argv[2], 'utf8')).filter((s) => s.V && s.RA && s.Dec && +s.V <= FAINT).map((s) => ({ ra: num(s.RA) * 15, dec: num(s.Dec), mag: +s.V, kelvin: +s.K || 6000 })).sort((a, b) => a.mag - b.mag);
const out = packStars(all); writeFileSync(process.argv[3] || fileURLToPath(new URL('../data/stars.bin', import.meta.url)), out); console.log(`${all.length} stars, ${out.length} bytes`);
