import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  M4A1_CARBINE_DIMENSIONS,
  createM4A1Carbine,
} from './m4a1Carbine';
import { createHandGripSocketRig } from './handGripSocket';

test('M4A1 carbine exposes complete blueprint hierarchy and metric length (0.79m)', () => {
  const rig = createM4A1Carbine();
  try {
    const requiredNames = [
      'RightHandPrimaryGrip',
      'ButtstockShoulderAnchor',
      'LeftHandSupportGrip',
      'muzzlePoint',
      'ejectionPoint',
      'PistolGrip',
      'MainReceiver',
      'CarryHandle',
      'Buttstock',
      'Magazine',
      'QuadRailHandguard',
      'FrontSightPost',
      'Barrel',
      'FlashHider',
      'BoltGroup',
    ];
    for (const name of requiredNames) {
      assert.ok(
        rig.root.getObjectByName(name),
        `Expected blueprint sub-assembly "${name}" on M4A1Carbine`
      );
    }

    rig.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rig.root);
    const size = box.getSize(new THREE.Vector3());
    assert.ok(
      Math.abs(size.z - M4A1_CARBINE_DIMENSIONS.totalLengthM) < 0.04,
      `Expected total length ~${M4A1_CARBINE_DIMENSIONS.totalLengthM}m, got ${size.z.toFixed(3)}m`
    );
  } finally {
    rig.dispose();
  }
});

test('M4A1 right-hand grip pivot sits at exact (0,0,0) enclosed by pistol grip geometry', () => {
  const rig = createM4A1Carbine();
  try {
    assert.deepEqual(rig.gripPivot.position.toArray(), [0, 0, 0]);
    rig.root.updateMatrixWorld(true);
    const gripObj = rig.root.getObjectByName('PistolGrip')!;
    const gripBox = new THREE.Box3().setFromObject(gripObj);
    assert.ok(
      gripBox.containsPoint(new THREE.Vector3(0, 0, 0)),
      `Expected PistolGrip bounding box (${gripBox.min.toArray()} -> ${gripBox.max.toArray()}) to enclose (0,0,0)`
    );
  } finally {
    rig.dispose();
  }
});

test('M4A1 rigging anchors match blueprint axes (-Z forward internal, +Z forward in handGripSocket)', () => {
  const rig = createM4A1Carbine();
  const soldierRoot = new THREE.Group();
  const rightHand = new THREE.Group();
  rightHand.name = 'RightHand';
  rightHand.rotation.set(0.42, -0.78, 0.31);
  soldierRoot.add(rightHand);

  const socketRig = createHandGripSocketRig(rightHand, soldierRoot);
  try {
    // Muzzle must sit dead-center on X=0 forward (-Z internal)
    assert.equal(rig.muzzlePoint.position.x, 0);
    assert.ok(rig.muzzlePoint.position.z < -0.5);

    // Shoulder anchor must sit at rear buttstock (+Z internal, compact Position-1 >= 0.21m)
    assert.ok(rig.buttstockShoulderAnchor.position.z > 0.21);

    // Left support grip must sit directly underneath quad-rail handguard (bottom rail is at y=0.056)
    assert.ok(Math.abs(rig.leftHandSupportGrip.position.x) <= 0.02);
    assert.ok(rig.leftHandSupportGrip.position.z < -0.2);
    assert.ok(
      rig.leftHandSupportGrip.position.y >= 0.035 &&
        rig.leftHandSupportGrip.position.y <= 0.056,
      `Expected left support grip flush beneath bottom rail (y=0.056), got ${rig.leftHandSupportGrip.position.y}`
    );

    // Mount into handGripSocket: muzzle must point along socket +Z Forward Aim Axis
    socketRig.attachWeapon(rig.root, { flipNegativeZForward: true });
    soldierRoot.updateMatrixWorld(true);

    const muzzleInSocket = socketRig.handGripSocket.worldToLocal(
      rig.muzzlePoint.getWorldPosition(new THREE.Vector3())
    );
    const buttInSocket = socketRig.handGripSocket.worldToLocal(
      rig.buttstockShoulderAnchor.getWorldPosition(new THREE.Vector3())
    );
    assert.ok(muzzleInSocket.z > 0.5, `Expected muzzle +Z inside handGripSocket, got ${muzzleInSocket.z}`);
    assert.ok(buttInSocket.z < -0.2, `Expected buttstock -Z inside handGripSocket, got ${buttInSocket.z}`);
    assert.ok(Math.abs(muzzleInSocket.x) < 1e-4, `Expected muzzle centered on X=0, got ${muzzleInSocket.x}`);
  } finally {
    socketRig.dispose();
    rig.dispose();
  }
});

test('M4A1 carry handle toggles cleanly and uses distinct metallic vs matte polymer PBR finishes', () => {
  const rig = createM4A1Carbine();
  try {
    const rec = rig.root.getObjectByName('MainReceiver')!;
    const grip = rig.root.getObjectByName('PistolGrip')!;
    const findFirstMeshMat = (obj: THREE.Object3D): THREE.MeshStandardMaterial => {
      let found: THREE.MeshStandardMaterial | null = null;
      obj.traverse((ch) => {
        if (!found && (ch as THREE.Mesh).isMesh) {
          const mat = (ch as THREE.Mesh).material;
          if (mat instanceof THREE.MeshStandardMaterial) found = mat;
        }
      });
      assert.ok(found, 'Expected MeshStandardMaterial');
      return found;
    };
    const recMat = findFirstMeshMat(rec);
    const gripMat = findFirstMeshMat(grip);
    assert.ok(
      Math.abs(gripMat.roughness - recMat.roughness) >= 0.25,
      `Expected roughness contrast >= 0.25 between polymer grip (${gripMat.roughness}) and anodized receiver (${recMat.roughness})`
    );
    assert.ok(recMat.metalness > gripMat.metalness);

    assert.equal(rig.carryHandleGroup.visible, true);
    rig.carryHandleGroup.visible = false;
    assert.equal(rig.carryHandleGroup.visible, false);
  } finally {
    rig.dispose();
  }
});
