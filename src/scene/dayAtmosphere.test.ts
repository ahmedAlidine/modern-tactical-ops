import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLEAR_DAY_ATMOSPHERE,
  MAIN_CAMERA_FAR_M,
  SKY_DOME_RADIUS_M,
  computeExp2FogFactor,
  normalizeVec3,
} from './dayAtmosphere.ts';

test('Squad desert sun direction normalizes from (120, 160, 80) angled vector', () => {
  const dir = normalizeVec3(CLEAR_DAY_ATMOSPHERE.sunPosition);
  const mag = Math.hypot(dir.x, dir.y, dir.z);
  assert.ok(Math.abs(mag - 1) < 1e-6);
  assert.equal(CLEAR_DAY_ATMOSPHERE.sunPosition.x, 120);
  assert.equal(CLEAR_DAY_ATMOSPHERE.sunPosition.y, 160);
  assert.equal(CLEAR_DAY_ATMOSPHERE.sunPosition.z, 80);
});

test('dusty desert FogExp2 blends distant horizon seamlessly into sky gradient', () => {
  const { fogColor, horizonColor, midSkyColor, zenithColor, fogDensity } =
    CLEAR_DAY_ATMOSPHERE;
  assert.equal(fogColor, 0xd8c7a8);
  assert.equal(horizonColor, 0xd8c7a8);
  assert.equal(midSkyColor, 0xb7b9ab);
  assert.equal(zenithColor, 0x8ca6bd);
  assert.equal(fogDensity, 0.0022);
  assert.equal(SKY_DOME_RADIUS_M, 450);
  assert.equal(MAIN_CAMERA_FAR_M, 600);
  assert.ok(SKY_DOME_RADIUS_M < MAIN_CAMERA_FAR_M);
  assert.equal(computeExp2FogFactor(0, fogDensity), 0);
  const midRange = computeExp2FogFactor(180, fogDensity);
  assert.ok(midRange > 0.12 && midRange < 0.18);
  const farRange = computeExp2FogFactor(600, fogDensity);
  assert.ok(farRange > 0.8);
});

test('warm desert sun and bounce hemisphere fill match Squad Middle Eastern palette', () => {
  assert.equal(CLEAR_DAY_ATMOSPHERE.sunLightColor, 0xfff1d6);
  assert.equal(CLEAR_DAY_ATMOSPHERE.sunLightIntensity, 2.2);
  assert.equal(CLEAR_DAY_ATMOSPHERE.hemiSkyColor, 0xb5c7d3);
  assert.equal(CLEAR_DAY_ATMOSPHERE.hemiGroundColor, 0xb89f78);
  assert.equal(CLEAR_DAY_ATMOSPHERE.hemiIntensity, 0.85);
  assert.equal(CLEAR_DAY_ATMOSPHERE.toneMappingExposure, 1.05);
});
