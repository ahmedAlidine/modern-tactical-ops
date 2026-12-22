import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  SCI_FI_TARGETING_TOOL_DIMENSIONS,
  createSciFiTargetingTool,
} from './sciFiTargetingTool';

function isFiniteBox(box: THREE.Box3): boolean {
  return (
    !box.isEmpty() &&
    Number.isFinite(box.min.x) &&
    Number.isFinite(box.min.y) &&
    Number.isFinite(box.min.z) &&
    Number.isFinite(box.max.x) &&
    Number.isFinite(box.max.y) &&
    Number.isFinite(box.max.z)
  );
}

test('sciFiTargetingTool builds all 5 required structural nodes in the exact game coordinate system', () => {
  const tool = createSciFiTargetingTool();
  try {
    assert.ok(tool.root instanceof THREE.Group);
    assert.ok(tool.mainBody instanceof THREE.Group);
    assert.ok(tool.forwardExtension instanceof THREE.Group);
    assert.ok(tool.rearSupport instanceof THREE.Group);
    assert.ok(tool.gripPivot instanceof THREE.Group);
    assert.ok(tool.effectPoint instanceof THREE.Object3D);
    assert.equal(tool.effectPoint.name, 'effectPoint');

    // Named hierarchy lookup must match returned references
    assert.equal(tool.root.getObjectByName('MainBody'), tool.mainBody);
    assert.equal(tool.root.getObjectByName('ForwardExtension'), tool.forwardExtension);
    assert.equal(tool.root.getObjectByName('RearSupport'), tool.rearSupport);
    assert.equal(tool.root.getObjectByName('GripPivot'), tool.gripPivot);
    assert.equal(tool.root.getObjectByName('effectPoint'), tool.effectPoint);

    // Coordinate orientation along Z: ForwardExtension (-Z) < MainBody < RearSupport (+Z)
    tool.root.updateMatrixWorld(true);
    const bodyBox = new THREE.Box3().setFromObject(tool.mainBody);
    const fwdBox = new THREE.Box3().setFromObject(tool.forwardExtension);
    const rearBox = new THREE.Box3().setFromObject(tool.rearSupport);
    const fullBox = new THREE.Box3().setFromObject(tool.root);

    assert.ok(isFiniteBox(bodyBox));
    assert.ok(isFiniteBox(fwdBox));
    assert.ok(isFiniteBox(rearBox));
    assert.ok(isFiniteBox(fullBox));

    const fwdCenter = fwdBox.getCenter(new THREE.Vector3());
    const bodyCenter = bodyBox.getCenter(new THREE.Vector3());
    const rearCenter = rearBox.getCenter(new THREE.Vector3());

    assert.ok(fwdCenter.z < bodyCenter.z, 'ForwardExtension must extend toward -Z ahead of MainBody');
    assert.ok(rearCenter.z > bodyCenter.z, 'RearSupport must extend toward +Z behind MainBody');
    assert.ok(Math.abs(fwdCenter.x) < 0.02, 'ForwardExtension must be centered on X=0');
    assert.ok(Math.abs(rearCenter.x) < 0.02, 'RearSupport must be centered on X=0');

    // Real-world metric proportions (~0.75m length)
    const size = fullBox.getSize(new THREE.Vector3());
    assert.ok(size.z > 0.65 && size.z < 0.85, `Expected compact length ~0.75m, got ${size.z}`);
  } finally {
    tool.dispose();
  }
});

test('sciFiTargetingTool places Grip & Pivot strictly at exact (0, 0, 0) with palm geometry enclosing origin', () => {
  const tool = createSciFiTargetingTool();
  try {
    assert.deepEqual(tool.root.position.toArray(), [0, 0, 0]);
    assert.deepEqual(tool.gripPivot.position.toArray(), [0, 0, 0]);

    const gripCore = tool.gripPivot.getObjectByName('GripCore');
    assert.ok(gripCore, 'GripCore mesh must exist inside GripPivot');
    const gripCoreBox = new THREE.Box3().setFromObject(gripCore);
    assert.ok(
      gripCoreBox.containsPoint(new THREE.Vector3(0, 0, 0)),
      `GripCore box ${JSON.stringify(gripCoreBox)} must enclose exact origin (0, 0, 0)`
    );
  } finally {
    tool.dispose();
  }
});

test('sciFiTargetingTool aligns effectPoint strictly at the front aperture along -Z', () => {
  const tool = createSciFiTargetingTool();
  try {
    tool.root.updateMatrixWorld(true);
    const fwdBox = new THREE.Box3().setFromObject(tool.forwardExtension);
    const effectWorld = tool.effectPoint.getWorldPosition(new THREE.Vector3());
    const effectForward = new THREE.Vector3(0, 0, -1).applyQuaternion(
      tool.effectPoint.getWorldQuaternion(new THREE.Quaternion())
    );

    assert.ok(Math.abs(effectWorld.x) < 1e-4, `effectPoint X must be centered, got ${effectWorld.x}`);
    assert.ok(
      Math.abs(effectWorld.y - SCI_FI_TARGETING_TOOL_DIMENSIONS.boreAxisY) < 1e-4,
      `effectPoint Y must match bore centerline, got ${effectWorld.y}`
    );
    assert.ok(
      effectWorld.z <= fwdBox.min.z + 0.005,
      `effectPoint Z (${effectWorld.z}) must sit at the front tip of ForwardExtension (${fwdBox.min.z})`
    );
    assert.ok(
      effectForward.z < -0.999,
      `effectPoint local -Z forward vector must point straight downrange, got ${effectForward.toArray()}`
    );
  } finally {
    tool.dispose();
  }
});

test('sciFiTargetingTool uses MeshStandardMaterial metallic/tech finishes and supports pulse updates', () => {
  const tool = createSciFiTargetingTool();
  try {
    let meshCount = 0;
    let metallicCount = 0;
    let emissiveCount = 0;

    tool.root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      meshCount++;
      // Shadows are intentionally disabled on meshes for mobile GPU smoothness
      assert.equal(obj.castShadow, false);
      assert.equal(obj.receiveShadow, false);
      assert.equal(obj.userData.ignoreRaycast, true);
      const mat = obj.material;
      assert.ok(mat instanceof THREE.MeshStandardMaterial, `Expected MeshStandardMaterial on ${obj.name}`);
      if (mat.metalness >= 0.7) metallicCount++;
      if (mat.emissiveIntensity > 0) emissiveCount++;
    });

    assert.ok(meshCount >= 25, `Expected detailed multi-part procedural assembly, got ${meshCount} meshes`);
    assert.ok(metallicCount >= 10, `Expected metallic parts, got ${metallicCount}`);
    assert.ok(emissiveCount >= 3, `Expected subtle emissive tech accents, got ${emissiveCount}`);

    // Pulse update must raise emissive intensity when aiming vs idle
    tool.updatePulse(0, false);
    const idleEmitter = (tool.forwardExtension.getObjectByName('EmitterFocalRing') as THREE.Mesh)
      .material as THREE.MeshStandardMaterial;
    const idleIntensity = idleEmitter.emissiveIntensity;
    tool.updatePulse(0, true);
    assert.ok(idleEmitter.emissiveIntensity > idleIntensity);
  } finally {
    tool.dispose();
  }
});

test('sciFiTargetingTool attachToRightHand mounts cleanly at (0,0,0) and replaces previous copy', () => {
  const soldier = new THREE.Group();
  const rightHand = new THREE.Bone();
  rightHand.name = 'mixamorigRightHand';
  soldier.add(rightHand);

  const tool1 = createSciFiTargetingTool();
  const tool2 = createSciFiTargetingTool();
  try {
    const bone1 = tool1.attachToRightHand(soldier);
    assert.equal(bone1, rightHand);
    assert.equal(tool1.root.parent, rightHand);
    assert.deepEqual(tool1.root.position.toArray(), [0, 0, 0]);
    assert.equal(rightHand.children.length, 1);

    const bone2 = tool2.attachToRightHand(soldier, { replaceExisting: true });
    assert.equal(bone2, rightHand);
    assert.equal(tool2.root.parent, rightHand);
    assert.equal(rightHand.children.length, 1);
  } finally {
    tool1.dispose();
    tool2.dispose();
  }
});
