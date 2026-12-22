import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import {
  parseBakedSoldierAnimLibrary,
  sampleClipBoneDelta,
  sampleClipHipsOffset,
  selectSoldierAnimClipKey,
  type BakedClipMeta,
} from './soldierAnimLibrary';

const baseInput = {
  forwardVel: 0,
  rightVel: 0,
  isGrounded: true,
  isJumping: false,
  isSprinting: false,
  isCrouching: false,
  isAiming: false,
  isFiring: false,
  isReloading: false,
  isDead: false,
};

test('selectSoldierAnimClipKey picks exact Mixamo clip across idle, 8-way walk/run, sprint, crouch, jump, fire, reload, death', () => {
  assert.equal(selectSoldierAnimClipKey(baseInput), 'idle_aim');
  assert.equal(selectSoldierAnimClipKey({ ...baseInput, isAiming: true }), 'idle_aim');
  assert.equal(selectSoldierAnimClipKey({ ...baseInput, isFiring: true }), 'fire');
  assert.equal(selectSoldierAnimClipKey({ ...baseInput, isReloading: true }), 'reload');
  assert.equal(selectSoldierAnimClipKey({ ...baseInput, isCrouching: true }), 'idle_crouch');
  assert.equal(
    selectSoldierAnimClipKey({ ...baseInput, isCrouching: true, isAiming: true }),
    'idle_crouch_aim'
  );
  assert.equal(selectSoldierAnimClipKey({ ...baseInput, isDead: true }), 'death_front');
  assert.equal(
    selectSoldierAnimClipKey({ ...baseInput, isDead: true, isCrouching: true }),
    'death_crouch'
  );
  assert.equal(
    selectSoldierAnimClipKey({ ...baseInput, isGrounded: false, isJumping: true }),
    'jump'
  );
  assert.equal(
    selectSoldierAnimClipKey({ ...baseInput, isGrounded: false, isJumping: false }),
    'jump_loop'
  );

  // 8-way walk
  assert.equal(selectSoldierAnimClipKey({ ...baseInput, forwardVel: 2 }), 'walk_f');
  assert.equal(selectSoldierAnimClipKey({ ...baseInput, forwardVel: -2 }), 'walk_b');
  assert.equal(selectSoldierAnimClipKey({ ...baseInput, rightVel: 2 }), 'walk_r');
  assert.equal(selectSoldierAnimClipKey({ ...baseInput, rightVel: -2 }), 'walk_l');
  assert.equal(selectSoldierAnimClipKey({ ...baseInput, forwardVel: 1.5, rightVel: 1.5 }), 'walk_fr');
  assert.equal(selectSoldierAnimClipKey({ ...baseInput, forwardVel: 1.5, rightVel: -1.5 }), 'walk_fl');

  // 8-way run
  assert.equal(selectSoldierAnimClipKey({ ...baseInput, forwardVel: 4.5 }), 'run_f');
  assert.equal(selectSoldierAnimClipKey({ ...baseInput, forwardVel: -4.5 }), 'run_b');
  assert.equal(selectSoldierAnimClipKey({ ...baseInput, rightVel: 4.5 }), 'run_r');
  assert.equal(selectSoldierAnimClipKey({ ...baseInput, rightVel: -4.5 }), 'run_l');
  assert.equal(selectSoldierAnimClipKey({ ...baseInput, forwardVel: 3.5, rightVel: 3.5 }), 'run_fr');
  assert.equal(selectSoldierAnimClipKey({ ...baseInput, forwardVel: -3.5, rightVel: -3.5 }), 'run_bl');

  // Sprint
  assert.equal(selectSoldierAnimClipKey({ ...baseInput, forwardVel: 6, isSprinting: true }), 'sprint_f');
  assert.equal(selectSoldierAnimClipKey({ ...baseInput, rightVel: 6, isSprinting: true }), 'sprint_r');
  assert.equal(selectSoldierAnimClipKey({ ...baseInput, rightVel: -6, isSprinting: true }), 'sprint_l');

  // Crouch walk
  assert.equal(
    selectSoldierAnimClipKey({ ...baseInput, isCrouching: true, forwardVel: 1.8 }),
    'crouch_walk_f'
  );
  assert.equal(
    selectSoldierAnimClipKey({ ...baseInput, isCrouching: true, rightVel: -1.8 }),
    'crouch_walk_l'
  );
});

test('baked public/assets/models/soldier_anims.bin loads cleanly with valid unit quaternions and expected Mixamo clips', () => {
  const metaPath = path.resolve('public/assets/models/soldier_anims.json');
  const binPath = path.resolve('public/assets/models/soldier_anims.bin');
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as {
    bones: string[];
    clips: BakedClipMeta[];
  };
  const buf = fs.readFileSync(binPath);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const lib = parseBakedSoldierAnimLibrary(meta, ab);

  for (const required of ['idle', 'run_f', 'walk_f', 'sprint_f', 'fire', 'reload', 'jump', 'death_front'] as const) {
    assert.ok(lib.clips.has(required), `Missing required clip ${required}`);
  }

  const runClip = lib.clips.get('run_f')!;
  assert.ok(runClip.duration > 0.5 && runClip.duration < 1.2, `Unexpected run_f duration ${runClip.duration}`);

  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const hipsIdx = lib.boneIndexByName.get('Hips')!;
  sampleClipBoneDelta(runClip, hipsIdx, lib.bones.length, 0.25, q);
  assert.ok(Math.abs(q.length() - 1) < 0.01, `Quaternion must be unit length, got ${q.length()}`);
  sampleClipHipsOffset(runClip, 0.25, v);
  assert.ok(Number.isFinite(v.y) && Math.abs(v.y) < 0.5, `Unexpected run_f hips bob ${v.y}`);

  // Death clip drops hips height near floor
  const deathClip = lib.clips.get('death_front')!;
  sampleClipHipsOffset(deathClip, deathClip.duration, v);
  assert.ok(v.y < -0.5, `Expected death_front to drop hips toward floor, got ${v.y}`);
});
