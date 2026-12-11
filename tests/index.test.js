import test from 'node:test';
import assert from 'node:assert/strict';
import { skiRows, markBikeParks, networkRows, centroid } from '../scripts/build-index.mjs';

test('ski area rows from OpenSkiMap features', () => {
  const fc = { features: [
    { geometry: { type: 'Polygon', coordinates: [[[-123, 50], [-122.9, 50], [-122.9, 50.1], [-123, 50.1]]] }, properties: { type: 'skiArea', name: 'Whistler', status: 'operating', activities: ['downhill'], location: { localized: { en: { country: 'Canada', region: 'BC' } } },
      statistics: { runs: { byActivity: { downhill: { byDifficulty: { easy: { count: 10 }, advanced: { count: 5 } } } } }, lifts: { byType: { chair_lift: { count: 3 }, t_bar: { count: 1 } } }, minElevation: 650, maxElevation: 2180 } } },
    { geometry: { type: 'Point', coordinates: [1, 2] }, properties: { type: 'skiArea', name: 'Gone', status: 'abandoned' } },
    { geometry: { type: 'Point', coordinates: [1, 2] }, properties: { type: 'skiArea', name: 'XC only', activities: ['nordic'], statistics: { runs: { byActivity: { nordic: { byDifficulty: { easy: { count: 4 } } } } } } } },
  ] };
  const rows = skiRows(fc);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].slice(3), ['BC, Canada', 15, 4, 1530, 1]);
  markBikeParks(rows, [[50.04, -122.95], [50.05, -122.95], [50.06, -122.94]]);
  assert.equal(rows[0][7], 3);
  assert.deepEqual(centroid({ type: 'Point', coordinates: [3, 4] }), [3, 4]);
});

test('network rows dedupe nearby names', () => {
  const n = networkRows([
    { center: { lat: 44.0, lon: -121.3 }, tags: { name: 'Phil' } },
    { center: { lat: 44.001, lon: -121.301 }, tags: { name: 'Phil 2' } },
    { center: { lat: 45, lon: -121 }, tags: {} },
  ]);
  assert.equal(n.length, 1);
});
