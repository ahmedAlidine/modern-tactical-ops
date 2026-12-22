import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createResponsiveCameraManager } from './cameraManager';

test('third-person camera uses Ghost Recon left-third OTS framing just below the belt', () => {
  const EYE_HEIGHT_M = 1.72;
  const BELT_BACK_Z_M = 0.1;

  const camMgr = createResponsiveCameraManager();
  const offset = new THREE.Vector3();

  // Landscape phone
  const camL = new THREE.PerspectiveCamera(65, 844 / 390, 0.1, 600);
  camMgr.refreshViewport(844, 390, camL);
  const profileL = camMgr.getSoldierThirdPerson(offset);
  const halfTanL = Math.tan(THREE.MathUtils.degToRad(profileL.fov * 0.5));
  const bottomAtRearBeltL =
    EYE_HEIGHT_M + offset.y - (offset.z - BELT_BACK_Z_M) * halfTanL;
  assert.ok(
    bottomAtRearBeltL >= 0.85 && bottomAtRearBeltL <= 0.96,
    `Expected landscape bottom edge slightly below belt, got ${bottomAtRearBeltL.toFixed(3)}m`
  );
  assert.ok(offset.x >= 0.5, 'Camera should shift right (+X) to frame soldier on the left third');
  const topAtCenterL = EYE_HEIGHT_M + offset.y + offset.z * halfTanL;
  assert.ok(topAtCenterL > 2.3, 'Soldier head (1.85m) should retain comfortable headroom');

  // Portrait phone
  const camP = new THREE.PerspectiveCamera(65, 390 / 844, 0.1, 600);
  camMgr.refreshViewport(390, 844, camP);
  const profileP = camMgr.getSoldierThirdPerson(offset);
  const halfTanP = Math.tan(THREE.MathUtils.degToRad(profileP.fov * 0.5));
  const bottomAtRearBeltP =
    EYE_HEIGHT_M + offset.y - (offset.z - BELT_BACK_Z_M) * halfTanP;
  assert.ok(
    bottomAtRearBeltP >= 0.85 && bottomAtRearBeltP <= 0.96,
    `Expected portrait bottom edge slightly below belt, got ${bottomAtRearBeltP.toFixed(3)}m`
  );
  assert.ok(offset.x >= 0.42, 'Portrait camera should shift right (+X) for left-third framing');
});
