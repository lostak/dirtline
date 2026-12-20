// Graphics on Auto (src/gpu.js): which phones get Medium, the step-down safety net, and the one-time move of old
// saved settings to Auto.
import test from 'node:test';
import assert from 'node:assert/strict';
import { phoneGpuTier, autoQuality, effectiveQuality, AutoGuard, GUARD, stepDown, migrateQuality } from '../src/gpu.js';

test('phone GPUs: current flagships get Medium, older or unknown ones Low', () => {
  const medium = ['Adreno (TM) 750', 'Adreno (TM) 830', 'Adreno (TM) 660', 'Mali-G715 MC7', 'Mali-G78 MP20', 'Immortalis-G925 MC12', 'Mali-G720-Immortalis MC12',
    'PowerVR D-Series DXT-48-1536', 'Samsung Xclipse 940', 'Apple GPU'];
  const low = ['Adreno (TM) 618', 'Adreno (TM) 642L', 'Mali-G57 MC2', 'Mali-G610 MC6', 'Mali-G52', 'PowerVR Rogue GE8320', '', undefined, 'Google SwiftShader'];
  for (const r of medium) assert.equal(phoneGpuTier(r), 'medium', r);
  for (const r of low) assert.equal(phoneGpuTier(r), 'low', String(r));
});

test('Auto: phones by their GPU (and memory), tablets as before, desktops by cores; a cap is never exceeded', () => {
  const pixel10 = { touch: true, renderer: 'PowerVR D-Series DXT-48-1536', memory: 8, cores: 8, screenMin: 412 };
  assert.equal(autoQuality(pixel10), 'medium');
  assert.equal(autoQuality({ ...pixel10, memory: 2 }), 'low', 'too little memory');
  assert.equal(autoQuality({ ...pixel10, renderer: 'Mali-G52' }), 'low');
  assert.equal(autoQuality({ touch: true, renderer: 'Mali-G52', memory: 8, screenMin: 800 }), 'medium', 'a big-memory tablet');
  assert.equal(autoQuality({ touch: false, cores: 12 }), 'high');
  assert.equal(autoQuality({ touch: false, cores: 4 }), 'medium');
  assert.equal(autoQuality(pixel10, 'low'), 'low', 'stepped down before');
  assert.equal(autoQuality({ touch: false, cores: 12 }, 'medium'), 'medium');
  assert.equal(autoQuality(pixel10, 'high'), 'medium', 'a cap is a ceiling, not a floor');
  assert.equal(effectiveQuality('high', pixel10), 'high', 'a chosen quality is kept');
  assert.equal(effectiveQuality('auto', pixel10), 'medium');
});

test('step-down: only after the warm-up, only when frames stay slow at the scaler\'s floor, once', () => {
  const g = new AutoGuard(), run = (ms, s, floor = true) => { let fired = 0; for (let t = 0; t < s * 1000; t += ms) if (g.sample(ms, floor)) fired++; return fired; };
  assert.equal(run(50, GUARD.WARM - 1), 0, 'loading: slow frames in the first seconds are not judged');
  assert.equal(run(50, GUARD.HOLD * 0.8), 0);
  // a smooth stretch resets the count
  run(16, 3);
  assert.equal(run(50, GUARD.HOLD * 0.8), 0);
  // slow but the scaler still has room: not yet
  g.reset(); run(16, GUARD.WARM);
  assert.equal(run(50, GUARD.HOLD * 2, false), 0);
  assert.equal(run(50, GUARD.HOLD + 3), 1, 'slow at the floor for the hold: step down');
  assert.equal(run(50, GUARD.HOLD * 2), 0, 'once');
  // 30 fps exactly (33 ms) at the floor counts; 40 fps (25 ms) does not
  const h = new AutoGuard(); run.call(null, 16, 0); 
  let f = 0; for (let t = 0; t < (GUARD.WARM + GUARD.HOLD + 5) * 1000; t += 25) if (h.sample(25, true)) f++;
  assert.equal(f, 0, '40 fps is fine');
  assert.equal(stepDown('high'), 'medium'); assert.equal(stepDown('medium'), 'low'); assert.equal(stepDown('low'), 'low');
});

test('old saved settings: the old automatic pick becomes Auto (once); a real choice stays', () => {
  const phone = { touch: true, memory: 8, screenMin: 412 }, desk = { touch: false, cores: 12 };
  assert.equal(migrateQuality({ quality: 'low', light: 'dusk' }, phone).quality, 'auto');
  assert.equal(migrateQuality({ quality: 'low', light: 'dusk' }, phone).light, 'dusk');
  assert.equal(migrateQuality({ quality: 'high' }, phone).quality, 'high', 'a phone set to High on purpose');
  assert.equal(migrateQuality({ quality: 'high' }, desk).quality, 'auto');
  assert.equal(migrateQuality({ quality: 'low' }, desk).quality, 'low');
  assert.equal(migrateQuality({}, phone).quality, 'auto');
  const done = migrateQuality({ quality: 'low' }, phone);
  assert.equal(done.qv, 2);
  assert.equal(migrateQuality({ ...done, quality: 'low' }, phone).quality, 'low', 'after the move, Low is a choice');
});
