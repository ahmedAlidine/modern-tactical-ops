import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MOBILE_FRESNEL_SPHERE_FRAGMENT_SHADER,
  MOBILE_FRESNEL_SPHERE_VERTEX_SHADER,
  VEHICLE_EXPLOSION_PRESETS,
  resolveVehicleExplosionTier,
  sampleCrimsonFuelColor,
  sampleSootySmokeColor,
} from './vehicleExplosionMath';

test('VEHICLE_EXPLOSION_PRESETS match exact requested radii, spark counts, and smoke durations', () => {
  assert.equal(VEHICLE_EXPLOSION_PRESETS.drone.shockwaveRadius, 8);
  assert.equal(VEHICLE_EXPLOSION_PRESETS.drone.sparkCount, 12);
  assert.equal(VEHICLE_EXPLOSION_PRESETS.drone.smokeDuration, 1.2);

  assert.equal(VEHICLE_EXPLOSION_PRESETS.humvee.shockwaveRadius, 18);
  assert.equal(VEHICLE_EXPLOSION_PRESETS.humvee.sparkCount, 20);
  assert.equal(VEHICLE_EXPLOSION_PRESETS.humvee.smokeDuration, 2.0);

  assert.equal(VEHICLE_EXPLOSION_PRESETS.abrams.shockwaveRadius, 35);
  assert.equal(VEHICLE_EXPLOSION_PRESETS.abrams.sparkCount, 45);
  assert.equal(VEHICLE_EXPLOSION_PRESETS.abrams.smokeDuration, 3.5);

  assert.equal(VEHICLE_EXPLOSION_PRESETS.f16.shockwaveRadius, 50);
  assert.equal(VEHICLE_EXPLOSION_PRESETS.f16.sparkCount, 65);
  assert.equal(VEHICLE_EXPLOSION_PRESETS.f16.smokeDuration, 4.5);

  assert.ok(VEHICLE_EXPLOSION_PRESETS.abrams.fireColumnBoost > VEHICLE_EXPLOSION_PRESETS.humvee.fireColumnBoost);
  assert.ok(VEHICLE_EXPLOSION_PRESETS.f16.fireEndScale > VEHICLE_EXPLOSION_PRESETS.abrams.fireEndScale);
  assert.ok(VEHICLE_EXPLOSION_PRESETS.shahed.shockwaveRadius > VEHICLE_EXPLOSION_PRESETS.abrams.shockwaveRadius);
  assert.ok(VEHICLE_EXPLOSION_PRESETS.shahed.fireEndScale > VEHICLE_EXPLOSION_PRESETS.abrams.fireEndScale);
  assert.ok(VEHICLE_EXPLOSION_PRESETS.shahed.sparkCount > VEHICLE_EXPLOSION_PRESETS.abrams.sparkCount);
});

test('resolveVehicleExplosionTier maps all game debris and vehicle kinds cleanly', () => {
  assert.equal(resolveVehicleExplosionTier('drone'), 'drone');
  assert.equal(resolveVehicleExplosionTier('shahed'), 'shahed');
  assert.equal(resolveVehicleExplosionTier('jeep'), 'humvee');
  assert.equal(resolveVehicleExplosionTier('humvee'), 'humvee');
  assert.equal(resolveVehicleExplosionTier('heavy'), 'abrams');
  assert.equal(resolveVehicleExplosionTier('abrams'), 'abrams');
  assert.equal(resolveVehicleExplosionTier('aircraft'), 'f16');
  assert.equal(resolveVehicleExplosionTier('f16'), 'f16');
});

test('sooty crimson fireball and black smoke color ramps stay normalized and darken properly', () => {
  const c = { r: 0, g: 0, b: 0 };
  sampleCrimsonFuelColor(0, c);
  assert.ok(c.r > 0.9 && c.g > 0.6);

  sampleCrimsonFuelColor(0.45, c);
  assert.ok(c.r > 0.6 && c.g < 0.15 && c.b < 0.1);

  sampleCrimsonFuelColor(1, c);
  assert.ok(c.r < 0.15 && c.g < 0.15 && c.b < 0.15);

  sampleSootySmokeColor(0, c);
  assert.ok(c.r > c.g && c.r < 0.35);

  sampleSootySmokeColor(0.6, c);
  assert.ok(c.r < 0.2 && c.g < 0.2 && c.b < 0.2);
});

test('mobile Fresnel shockwave shader exposes instanced attributes', () => {
  assert.match(MOBILE_FRESNEL_SPHERE_VERTEX_SHADER, /attribute float aProgress;/);
  assert.match(MOBILE_FRESNEL_SPHERE_VERTEX_SHADER, /attribute float aStrength;/);
  assert.match(MOBILE_FRESNEL_SPHERE_FRAGMENT_SHADER, /fresnel/);
  assert.match(MOBILE_FRESNEL_SPHERE_FRAGMENT_SHADER, /discard;/);
});
