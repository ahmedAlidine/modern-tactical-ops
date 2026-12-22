import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLEAR_DAY_ATMOSPHERE,
  MAIN_CAMERA_FAR_M,
  SKY_DOME_RADIUS_M,
  computeExp2FogFactor,
  normalizeVec3,
} from './dayAtmosphere.ts';

test('high-noon sun direction normalizes from (18, 120, 24) overhead vector', () => {
  const dir = normalizeVec3(CLEAR_DAY_ATMOSPHERE.sunPosition);
  const mag = Math.hypot(dir.x, dir.y, dir.z);
  assert.ok(Math.abs(mag - 1) < 1e-6);
  assert.equal(CLEAR_DAY_ATMOSPHERE.sunPosition.x, 18);
  assert.equal(CLEAR_DAY_ATMOSPHERE.sunPosition.y, 120);
  assert.equal(CLEAR_DAY_ATMOSPHERE.sunPosition.z, 24);
});

test('clear high-noon FogExp2 keeps high visibility and blends smoothly into blue horizon', () => {
  const { fogColor, horizonColor, midSkyColor, zenithColor, fogDensity } =
    CLEAR_DAY_ATMOSPHERE;
  assert.equal(fogColor, 0xdbeeff);
  assert.equal(horizonColor, 0xdbeeff);
  assert.equal(midSkyColor, 0x7cb8f0);
  assert.equal(zenithColor, 0x2f7dd1);
  assert.equal(fogDensity, 0.0018);
  assert.equal(SKY_DOME_RADIUS_M, 450);
  assert.equal(MAIN_CAMERA_FAR_M, 600);
  assert.ok(SKY_DOME_RADIUS_M < MAIN_CAMERA_FAR_M);
  assert.equal(computeExp2FogFactor(0, fogDensity), 0);
  const midRange = computeExp2FogFactor(180, fogDensity);
  assert.ok(midRange > 0.08 && midRange < 0.14);
  const farRange = computeExp2FogFactor(600, fogDensity);
  assert.ok(farRange > 0.65);
});

test('bright noon sun and clear sky hemisphere fill match midday desert palette', () => {
  assert.equal(CLEAR_DAY_ATMOSPHERE.sunLightColor, 0xfff8e8);
  assert.equal(CLEAR_DAY_ATMOSPHERE.sunLightIntensity, 2.65);
  assert.equal(CLEAR_DAY_ATMOSPHERE.hemiSkyColor, 0xbfe0ff);
  assert.equal(CLEAR_DAY_ATMOSPHERE.hemiGroundColor, 0xd0b88f);
  assert.equal(CLEAR_DAY_ATMOSPHERE.hemiIntensity, 1.05);
  assert.equal(CLEAR_DAY_ATMOSPHERE.toneMappingExposure, 1.12);
});
