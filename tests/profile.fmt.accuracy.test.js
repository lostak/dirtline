// The Rider panel's number formatting (profile.js Profile#fmt): metric and imperial, hand-worked conversions and
// the rounding/decimal switch-over points. fmt only reads h.imperial(), so it runs without a DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Profile } from '../src/profile.js';

const fmt = (imperial) => (v, f) => Profile.prototype.fmt.call({ h: { imperial: () => imperial } }, v, f);
const M = fmt(false), I = fmt(true);
const loc = (n) => n.toLocaleString();

test('metres and feet (descended)', () => {
  assert.equal(M(0, 'm'), '0 m');
  assert.equal(M(412.5, 'm'), '413 m');
  assert.equal(M(412.49, 'm'), '412 m');
  assert.equal(M(1234.4, 'm'), `${loc(1234)} m`);
  assert.equal(I(100, 'm'), '328 ft');                     // 100 x 3.281 = 328.1
  assert.equal(I(300, 'm'), '984 ft');                     // 984.3
  assert.equal(I(1000, 'm'), `${loc(3281)} ft`);
});

test('kilometres and miles: one decimal until 10 km / 10 mi, whole numbers after', () => {
  assert.equal(M(0, 'km'), '0.0 km');
  assert.equal(M(5250, 'km'), '5.3 km');                   // 5.25 -> toFixed(1) rounds the float 5.25 to 5.3
  assert.equal(M(10000, 'km'), '10.0 km', 'exactly 10 km still has a decimal');
  assert.equal(M(10001, 'km'), '10 km');
  assert.equal(M(123456, 'km'), '123 km');
  assert.equal(I(1609.34, 'km'), '1.0 mi');
  assert.equal(I(8046.7, 'km'), '5.0 mi');
  assert.equal(I(16093, 'km'), '10.0 mi');
  assert.equal(I(16094, 'km'), '10 mi');
  assert.equal(I(42195, 'km'), '26 mi');                   // a marathon: 26.22 mi
});

test('speed: m/s to km/h (x 3.6) and mph (x 2.237)', () => {
  assert.equal(M(10, 'kmh'), '36 km/h');
  assert.equal(M(13.9, 'kmh'), '50 km/h');                 // 50.04
  assert.equal(M(0.1, 'kmh'), '0 km/h');
  assert.equal(I(10, 'kmh'), '22 mph');                    // 22.37
  assert.equal(I(26.8224, 'kmh'), '60 mph');               // 60 mph exactly in m/s
});

test('time: tenths under 10 s, whole seconds to 2 min, then whole minutes', () => {
  assert.equal(M(0, 's'), '0.0 s');
  assert.equal(M(2.345, 's'), '2.3 s');
  assert.equal(M(9.94, 's'), '9.9 s');
  assert.equal(M(10, 's'), '10 s');
  assert.equal(M(119.4, 's'), '119 s');
  assert.equal(M(120, 's'), '2 min');
  assert.equal(M(179, 's'), '2 min', 'minutes are floored');
  assert.equal(I(3600, 's'), '60 min', 'no imperial difference');
});

test('plain counts are floored with separators', () => {
  assert.equal(M(7.9), '7');
  assert.equal(M(12345.6, 'count'), loc(12345));
  assert.equal(I(3), '3');
});
