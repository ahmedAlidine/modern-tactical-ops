import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SHOCKWAVE_SPHERE_FRAGMENT_SHADER,
  SHOCKWAVE_SPHERE_VERTEX_SHADER,
  computeShockwaveParams,
  sampleShockwaveFrame,
} from './shockwaveMath';

test('computeShockwaveParams scales smoothly across weapon sizes', () => {
  const cannon25 = computeShockwaveParams(0.72);
  const rpg = computeShockwaveParams(1.0);
  const vehicle = computeShockwaveParams(1.6);
  const jokr = computeShockwaveParams(2.75);
  const gunship105 = computeShockwaveParams(4.25);

  assert.ok(cannon25.maxRadius < rpg.maxRadius);
  assert.ok(rpg.maxRadius < vehicle.maxRadius);
  assert.ok(vehicle.maxRadius < jokr.maxRadius);
  assert.ok(jokr.maxRadius < gunship105.maxRadius);
  assert.ok(gunship105.maxRadius <= 52);

  assert.ok(cannon25.maxAge < rpg.maxAge);
  assert.ok(rpg.maxAge < gunship105.maxAge);
  assert.ok(cannon25.startRadius > 0 && cannon25.startRadius < cannon25.maxRadius);
});

test('computeShockwaveParams guards non-finite and extreme inputs', () => {
  const bad = computeShockwaveParams(Number.NaN);
  const tiny = computeShockwaveParams(-10);
  const huge = computeShockwaveParams(999);

  assert.ok(Number.isFinite(bad.maxRadius) && bad.maxRadius > 5);
  assert.ok(tiny.maxRadius >= 5.2);
  assert.equal(huge.maxRadius, 52);
  assert.ok(huge.maxAge <= 0.98);
});

test('sampleShockwaveFrame bursts rapidly then decelerates and finishes inactive', () => {
  const p = computeShockwaveParams(1.0);
  const f0 = sampleShockwaveFrame(0, p.maxAge, p.startRadius, p.maxRadius, p.strength);
  const f20 = sampleShockwaveFrame(p.maxAge * 0.2, p.maxAge, p.startRadius, p.maxRadius, p.strength);
  const f50 = sampleShockwaveFrame(p.maxAge * 0.5, p.maxAge, p.startRadius, p.maxRadius, p.strength);
  const f90 = sampleShockwaveFrame(p.maxAge * 0.9, p.maxAge, p.startRadius, p.maxRadius, p.strength);
  const fEnd = sampleShockwaveFrame(p.maxAge, p.maxAge, p.startRadius, p.maxRadius, p.strength);

  assert.equal(f0.active, true);
  assert.equal(f0.radius, p.startRadius);
  assert.ok(f20.radius > f0.radius);
  assert.ok(f50.radius > f20.radius);
  assert.ok(f90.radius > f50.radius && f90.radius < p.maxRadius);

  // Rapid initial velocity: first 20% covers > 50% of total expansion
  const fracAt20 = (f20.radius - p.startRadius) / (p.maxRadius - p.startRadius);
  assert.ok(fracAt20 > 0.5, `Expected rapid initial burst > 0.5, got ${fracAt20}`);

  assert.equal(fEnd.active, false);
  assert.equal(fEnd.strength, 0);
  assert.equal(fEnd.progress, 1);
});

test('shockwave shaders declare expected instanced attributes and Fresnel logic', () => {
  assert.match(SHOCKWAVE_SPHERE_VERTEX_SHADER, /attribute float aProgress;/);
  assert.match(SHOCKWAVE_SPHERE_VERTEX_SHADER, /attribute float aStrength;/);
  assert.match(SHOCKWAVE_SPHERE_VERTEX_SHADER, /attribute float aSeed;/);
  assert.match(SHOCKWAVE_SPHERE_VERTEX_SHADER, /instanceMatrix/);
  assert.match(SHOCKWAVE_SPHERE_FRAGMENT_SHADER, /cameraPosition/);
  assert.match(SHOCKWAVE_SPHERE_FRAGMENT_SHADER, /fresnel/);
  assert.match(SHOCKWAVE_SPHERE_FRAGMENT_SHADER, /discard;/);
});
