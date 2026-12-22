import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  PROCEDURAL_SOLDIER_HEIGHT_M,
  createProceduralSoldierRig,
} from './proceduralSoldierRig';
import {
  INFANTRY_REFERENCE_HEIGHT_M,
  applyInfantryBulkToSkinnedMeshes,
} from './riggedSoldierAsset';
import {
  SOLDIER_REFERENCE_PROPORTIONS,
  TARGET_SOLDIER_HEIGHT_M,
} from './soldierModel';

test('soldier reference sheet constants and procedural rig match 1.85m landmarks and bulky infantry build', () => {
  assert.equal(TARGET_SOLDIER_HEIGHT_M, 1.85);
  assert.equal(INFANTRY_REFERENCE_HEIGHT_M, 1.85);
  assert.equal(PROCEDURAL_SOLDIER_HEIGHT_M, 1.85);
  assert.deepEqual(SOLDIER_REFERENCE_PROPORTIONS, {
    totalHeightM: 1.85,
    kneeHeightM: 0.5,
    waistBeltHeightM: 1.0,
    shoulderHeightM: 1.5,
  });

  const rig = createProceduralSoldierRig('desert');
  try {
    rig.root.updateMatrixWorld(true);
    const totalBox = new THREE.Box3().setFromObject(rig.root);
    assert.ok(Math.abs(totalBox.min.y) < 0.005, `Boots must sit flat at Y=0, got ${totalBox.min.y}`);
    assert.ok(
      Math.abs(totalBox.max.y - 1.85) < 0.005,
      `Helmet crest must sit at 1.85m, got ${totalBox.max.y}`
    );

    const kneeY = rig.leftLeg.getWorldPosition(new THREE.Vector3()).y;
    const beltPos = rig.root.getObjectByName('UtilityBelt')!.getWorldPosition(new THREE.Vector3());
    const neckY = rig.neck.getWorldPosition(new THREE.Vector3()).y;
    const shoulderTopBox = new THREE.Box3().setFromObject(
      rig.root.getObjectByName('RightTrapBridge')!
    );

    assert.ok(Math.abs(kneeY - 0.5) < 0.01, `Knee must sit at ~0.50m, got ${kneeY}`);
    assert.ok(Math.abs(beltPos.y - 1.0) < 0.02, `Belt must sit at ~1.00m, got ${beltPos.y}`);
    assert.ok(
      shoulderTopBox.max.y >= 1.49 && shoulderTopBox.max.y <= 1.54,
      `Shoulders must sit near 1.50m, got ${shoulderTopBox.max.y}`
    );
    assert.ok(neckY >= 1.5 && neckY <= 1.55, `Neck base must sit near 1.525m, got ${neckY}`);

    const chestSize = new THREE.Box3()
      .setFromObject(rig.root.getObjectByName('Chest')!)
      .getSize(new THREE.Vector3());
    const thighSize = new THREE.Box3()
      .setFromObject(rig.root.getObjectByName('RightThighMesh')!)
      .getSize(new THREE.Vector3());
    assert.ok(chestSize.x >= 0.4, `Expected broad infantry chest >= 0.40m, got ${chestSize.x}`);
    assert.ok(thighSize.x >= 0.15, `Expected bulky infantry thigh >= 0.15m, got ${thighSize.x}`);

    // Headset earcups + boom mic present
    assert.ok(rig.root.getObjectByName('HeadsetCupL'));
    assert.ok(rig.root.getObjectByName('HeadsetCupR'));
    assert.ok(rig.root.getObjectByName('HeadsetMic'));
  } finally {
    rig.dispose();
  }
});

test('applyInfantryBulkToSkinnedMeshes bulks torso and legs while leaving hands, feet, and weapon meshes untouched', () => {
  const root = new THREE.Group();
  const chestBone = new THREE.Bone();
  chestBone.name = 'DEF-Chest_167';
  const thighBone = new THREE.Bone();
  thighBone.name = 'DEF-thighR_190';
  const handBone = new THREE.Bone();
  handBone.name = 'DEF-handR_285';
  const footBone = new THREE.Bone();
  footBone.name = 'DEF-footR_191';
  root.add(chestBone, thighBone, handBone, footBone);
  const skeleton = new THREE.Skeleton([chestBone, thighBone, handBone, footBone]);

  const makeSkinned = (name: string, boneIdx: number) => {
    const geo = new THREE.BoxGeometry(0.2, 0.2, 0.2);
    const count = geo.getAttribute('position').count;
    const skinIndices = new Uint16Array(count * 4);
    const skinWeights = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      skinIndices[i * 4] = boneIdx;
      skinWeights[i * 4] = 1;
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
    const sm = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial());
    sm.name = name;
    sm.bind(skeleton);
    return sm;
  };

  const torsoMesh = makeSkinned('SoldierTorso', 0);
  const thighMesh = makeSkinned('SoldierThigh', 1);
  const handMesh = makeSkinned('SoldierHand', 2);
  const footMesh = makeSkinned('SoldierFoot', 3);
  const weaponMesh = makeSkinned('Object_186', 0);
  root.add(torsoMesh, thighMesh, handMesh, footMesh, weaponMesh);

  const origTorsoBox = new THREE.Box3().setFromBufferAttribute(
    torsoMesh.geometry.getAttribute('position') as THREE.BufferAttribute
  );
  const origThighBox = new THREE.Box3().setFromBufferAttribute(
    thighMesh.geometry.getAttribute('position') as THREE.BufferAttribute
  );
  const origHandPos = (handMesh.geometry.getAttribute('position') as THREE.BufferAttribute).array.slice();
  const origFootPos = (footMesh.geometry.getAttribute('position') as THREE.BufferAttribute).array.slice();
  const origWeaponPos = (weaponMesh.geometry.getAttribute('position') as THREE.BufferAttribute).array.slice();

  const adjusted = applyInfantryBulkToSkinnedMeshes(root, new Set(['Object_186']));
  assert.equal(adjusted, 2, 'Only torso and thigh meshes should inflate');

  const nextTorsoBox = new THREE.Box3().setFromBufferAttribute(
    torsoMesh.geometry.getAttribute('position') as THREE.BufferAttribute
  );
  const nextThighBox = new THREE.Box3().setFromBufferAttribute(
    thighMesh.geometry.getAttribute('position') as THREE.BufferAttribute
  );
  assert.ok(
    nextTorsoBox.getSize(new THREE.Vector3()).x > origTorsoBox.getSize(new THREE.Vector3()).x + 0.01,
    'Torso width must increase smoothly'
  );
  assert.ok(
    nextThighBox.getSize(new THREE.Vector3()).x > origThighBox.getSize(new THREE.Vector3()).x + 0.01,
    'Thigh width must increase smoothly'
  );

  // Hands, feet, and built-in weapon must stay identical (0.000m drift)
  assert.deepEqual(
    Array.from((handMesh.geometry.getAttribute('position') as THREE.BufferAttribute).array),
    Array.from(origHandPos)
  );
  assert.deepEqual(
    Array.from((footMesh.geometry.getAttribute('position') as THREE.BufferAttribute).array),
    Array.from(origFootPos)
  );
  assert.deepEqual(
    Array.from((weaponMesh.geometry.getAttribute('position') as THREE.BufferAttribute).array),
    Array.from(origWeaponPos)
  );
});
