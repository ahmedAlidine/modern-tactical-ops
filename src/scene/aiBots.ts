import * as THREE from 'three';
import { HitZone, TeamId, WeaponId } from '../types/controls';
import {
  computeSoldierHitDamage,
  evaluateSoldierSegmentHit,
} from '../multiplayer/roomLogic';
import {
  TACTICAL_MAP_NODES,
  TACTICAL_WORLD_HALF_EXTENT,
} from '../multiplayer/tacticalMap';
import { BallisticSystem } from './ballistics';
import { BoxCollider2D, CircleCollider2D, SolidBox3D } from './campAssets';
import { CollisionSegment } from './campFence';
import { SoldierFullBodyModel } from './soldierModel';
import { createDualSoldierFullBodyModel } from './dualSoldierModel';
import { WorldSpatialGrid } from './spatialGrid';
import { driveableHeightAt } from './terrain';
import { WEAPON_SPECS, createWeaponsViewmodel } from './weaponsModel';

export const BOT_RESPAWN_MS = 5000;
export const TRAINING_AI_BOT_COUNT = 5;
export const MULTIPLAYER_BOT_BACKFILL_TARGET = 2;

const BOT_RADIUS_M = 0.44;
const BOT_MAX_HP = 100;
const BOT_PATROL_SPEED = 3.65;
const BOT_RETREAT_SPEED = 4.65;
const BOT_DETECTION_RANGE = 115;

const BOT_PATROL_WAYPOINTS: ReadonlyArray<{ x: number; z: number }> = [
  { x: TACTICAL_MAP_NODES.B.x, z: TACTICAL_MAP_NODES.B.z },
  { x: TACTICAL_MAP_NODES.A.x, z: TACTICAL_MAP_NODES.A.z },
  { x: TACTICAL_MAP_NODES.C.x, z: TACTICAL_MAP_NODES.C.z },
  { x: -18, z: 32 },
  { x: 18, z: -32 },
  { x: -37, z: -63.5 },
  { x: 37, z: 63.5 },
];

const BOT_SPAWN_ANCHORS: ReadonlyArray<{ x: number; z: number; yaw: number }> = [
  { x: -8, z: -165, yaw: 0 },
  { x: 38, z: -125, yaw: 0.2 },
  { x: -45, z: -115, yaw: -0.2 },
  { x: 64, z: -78, yaw: 0.4 },
  { x: -64, z: 18, yaw: Math.PI * 0.7 },
];

const BOT_LOADOUT_POOL: readonly WeaponId[] = ['ak47', 'jokr', 'at4'];

export interface AiBotSystemOptions {
  spatialGrid: WorldSpatialGrid<
    BoxCollider2D,
    CircleCollider2D,
    CollisionSegment,
    SolidBox3D
  >;
  ballistics: BallisticSystem;
  resolveSegmentCollision: (
    px: number,
    pz: number,
    radius: number,
    seg: CollisionSegment
  ) => [number, number];
  resolveBoxCollision2D: (
    px: number,
    pz: number,
    radius: number,
    box: BoxCollider2D,
    footY?: number
  ) => [number, number];
  rayIntersectsSolidBox: (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    box: SolidBox3D
  ) => number | null;
  applyThermalRootHighlight: (root: THREE.Object3D, enabled: boolean) => void;
  onBotFireAudio?: (weaponId: WeaponId, pos: THREE.Vector3) => void;
  onBotKilled?: (botId: string, hitZone: HitZone) => void;
}

export interface AiBotUpdateParams {
  delta: number;
  elapsed: number;
  nowMs: number;
  playerPos: THREE.Vector3;
  playerAlive: boolean;
  playerIsInArmor: boolean;
  playerTeam: TeamId;
  thermalEnabled: boolean;
  onHitPlayer: (
    dmg: number,
    isBlast: boolean,
    hitZone: HitZone,
    botWeaponId: WeaponId,
    originPos?: THREE.Vector3
  ) => void;
  onHitPlayerVehicle: (
    dmg: number,
    isRocket: boolean,
    originPos: THREE.Vector3
  ) => void;
}

export interface AiBotHitResult {
  botId: string;
  distance: number;
  zone: HitZone;
}

export interface AiBotSnapshot {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  alive: boolean;
  weaponId: WeaponId;
}

interface AiBotUnit {
  id: string;
  index: number;
  rig: THREE.Group;
  weaponAimPivot: THREE.Group;
  soldier: SoldierFullBodyModel;
  weapons: ReturnType<typeof createWeaponsViewmodel>;
  baseWeaponId: WeaponId;
  activeWeaponId: WeaponId;
  visualRevisionSynced: number;
  alive: boolean;
  hp: number;
  crouching: boolean;
  pos: THREE.Vector3;
  velX: number;
  velZ: number;
  yaw: number;
  aimPitch: number;
  patrolIdx: number;
  state: 'patrol' | 'cover' | 'engage' | 'retreat';
  aimPauseTimer: number;
  fireCooldown: number;
  coverTimer: number;
  coverStrafeDir: number;
  deathElapsed: number;
  respawnAtMs: number;
  stuckTimer: number;
  lastProgressPos: THREE.Vector3;
  animAccum: number;
  losTimer: number;
  cachedCanSee: boolean;
}

export interface AiBotSystem {
  setActiveCount: (count: number) => void;
  setFlirThermalVision: (enabled: boolean) => void;
  resetAll: () => void;
  update: (params: AiBotUpdateParams) => void;
  raycastHit: (
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number
  ) => AiBotHitResult | null;
  applyDamage: (
    botId: string,
    dmg: number,
    zone: HitZone
  ) => { killed: boolean; hpLeft: number };
  applyBlastDamage: (
    boomPos: THREE.Vector3,
    blastRadius: number,
    maxDmg: number
  ) => number;
  getSnapshots: () => AiBotSnapshot[];
  dispose: () => void;
}

const _losOrigin = new THREE.Vector3();
const _losTarget = new THREE.Vector3();
const _losDir = new THREE.Vector3();
const _aimDir = new THREE.Vector3();
const _muzzlePos = new THREE.Vector3();
const _ejectPos = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3(0, 1, 0);
const _crosshairTarget = new THREE.Vector3();
const _botGripOffset = new THREE.Vector3();
const _botLeftGripOffset = new THREE.Vector3();

function shortestAngleDiff(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function createAiBotSystem(
  scene: THREE.Scene,
  options: AiBotSystemOptions
): AiBotSystem {
  const bots: AiBotUnit[] = [];
  let activeTargetCount = 0;
  let thermalActive = false;

  const pickSpawnPosition = (index: number) => {
    const base = BOT_SPAWN_ANCHORS[index % BOT_SPAWN_ANCHORS.length];
    const angle = index * 1.37 + Math.random() * 0.8;
    const dist = 2.5 + Math.random() * 7;
    const x = THREE.MathUtils.clamp(
      base.x + Math.cos(angle) * dist,
      -TACTICAL_WORLD_HALF_EXTENT + 20,
      TACTICAL_WORLD_HALF_EXTENT - 20
    );
    const z = THREE.MathUtils.clamp(
      base.z + Math.sin(angle) * dist,
      -TACTICAL_WORLD_HALF_EXTENT + 20,
      TACTICAL_WORLD_HALF_EXTENT - 20
    );
    return {
      x,
      y: driveableHeightAt(x, z),
      z,
      yaw: base.yaw,
    };
  };

  const applyBotWeapon = (bot: AiBotUnit, nextWeapon: WeaponId) => {
    const rev = bot.weapons.getVisualRevision();
    if (bot.activeWeaponId === nextWeapon && bot.visualRevisionSynced === rev) {
      return;
    }
    bot.activeWeaponId = nextWeapon;
    bot.weapons.setActiveWeapon(nextWeapon);
    bot.weapons.setCustomization('classic', 'iron');
    bot.visualRevisionSynced = bot.weapons.getVisualRevision();
    bot.soldier.updateWeaponGripOffset(
      bot.weapons.getRightGripLocalOffset(_botGripOffset),
      bot.weapons.getLeftGripLocalOffset(_botLeftGripOffset),
      nextWeapon
    );
  };

  const spawnOrReviveBot = (bot: AiBotUnit) => {
    const sp = pickSpawnPosition(bot.index);
    bot.alive = true;
    bot.hp = BOT_MAX_HP;
    bot.crouching = false;
    bot.pos.set(sp.x, sp.y, sp.z);
    bot.lastProgressPos.set(sp.x, sp.y, sp.z);
    bot.velX = 0;
    bot.velZ = 0;
    bot.yaw = sp.yaw;
    bot.aimPitch = 0;
    bot.state = 'patrol';
    bot.patrolIdx = bot.index % BOT_PATROL_WAYPOINTS.length;
    bot.aimPauseTimer = 0;
    bot.fireCooldown = 0.6 + Math.random() * 0.6;
    bot.coverTimer = 0;
    bot.coverStrafeDir = bot.index % 2 === 0 ? 1 : -1;
    bot.deathElapsed = 0;
    bot.respawnAtMs = 0;
    bot.stuckTimer = 0;
    applyBotWeapon(bot, bot.baseWeaponId);
    bot.rig.position.copy(bot.pos);
    bot.rig.rotation.y = bot.yaw;
    bot.rig.visible = true;
    bot.weapons.root.visible = true;
    if (thermalActive) {
      options.applyThermalRootHighlight(bot.rig, true);
    }
  };

  const createBotUnit = (index: number): AiBotUnit => {
    const baseWeapon = BOT_LOADOUT_POOL[index % BOT_LOADOUT_POOL.length];
    const rig = new THREE.Group();
    const weaponAimPivot = new THREE.Group();
    weaponAimPivot.position.set(0, 1.38, 0);
    rig.add(weaponAimPivot);

    const soldier = createDualSoldierFullBodyModel('ukrainian');
    soldier.setUniformColor('black_ops');
    soldier.setEquipment(true, false);
    const weapons = createWeaponsViewmodel();
    weapons.setActiveWeapon(baseWeapon);
    weapons.setCustomization('classic', 'iron');
    weapons.setBoneMounted(true);
    soldier.attachWeapon(
      weapons.root,
      weapons.getRightGripLocalOffset(_botGripOffset),
      weapons.getLeftGripLocalOffset(_botLeftGripOffset),
      baseWeapon
    );

    rig.add(soldier.root);
    rig.visible = false;
    scene.add(rig);

    const unit: AiBotUnit = {
      id: `ai_bot_${index}`,
      index,
      rig,
      weaponAimPivot,
      soldier,
      weapons,
      baseWeaponId: baseWeapon,
      activeWeaponId: baseWeapon,
      visualRevisionSynced: weapons.getVisualRevision(),
      alive: false,
      hp: BOT_MAX_HP,
      crouching: false,
      pos: new THREE.Vector3(),
      velX: 0,
      velZ: 0,
      yaw: 0,
      aimPitch: 0,
      patrolIdx: index % BOT_PATROL_WAYPOINTS.length,
      state: 'patrol',
      aimPauseTimer: 0,
      fireCooldown: 0.75,
      coverTimer: 0,
      coverStrafeDir: index % 2 === 0 ? 1 : -1,
      deathElapsed: 0,
      respawnAtMs: 0,
      stuckTimer: 0,
      lastProgressPos: new THREE.Vector3(),
      animAccum: 0,
      losTimer: (index * 0.04) % 0.16,
      cachedCanSee: false,
    };
    spawnOrReviveBot(unit);
    return unit;
  };

  const ensurePoolSize = (targetCount: number) => {
    const clamped = Math.max(0, Math.min(TRAINING_AI_BOT_COUNT, targetCount));
    while (bots.length < clamped) {
      bots.push(createBotUnit(bots.length));
    }
  };

  const hasLineOfSight = (
    fromX: number,
    fromY: number,
    fromZ: number,
    toX: number,
    toY: number,
    toZ: number
  ): boolean => {
    _losOrigin.set(fromX, fromY, fromZ);
    _losTarget.set(toX, toY, toZ);
    _losDir.subVectors(_losTarget, _losOrigin);
    const dist = _losDir.length();
    if (dist < 0.2) return true;
    _losDir.divideScalar(dist);

    const boxes = options.spatialGrid.queryBulletBoxes(
      (fromX + toX) * 0.5,
      (fromZ + toZ) * 0.5,
      dist * 0.5 + 8
    );
    for (let i = 0; i < boxes.length; i++) {
      const hit = options.rayIntersectsSolidBox(
        _losOrigin,
        _losDir,
        dist - 0.5,
        boxes[i]
      );
      if (hit !== null) {
        return false;
      }
    }
    return true;
  };

  const setActiveCount = (count: number) => {
    const clamped = Math.max(0, Math.min(TRAINING_AI_BOT_COUNT, count));
    if (clamped === activeTargetCount) return;
    activeTargetCount = clamped;
    ensurePoolSize(clamped);
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i];
      if (i < clamped) {
        if (!b.alive && b.respawnAtMs === 0) {
          spawnOrReviveBot(b);
        } else if (b.alive) {
          b.rig.visible = true;
        }
      } else {
        b.rig.visible = false;
        if (thermalActive) {
          options.applyThermalRootHighlight(b.rig, false);
        }
      }
    }
  };

  const setFlirThermalVision = (enabled: boolean) => {
    thermalActive = enabled;
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i];
      if (i < activeTargetCount && b.alive && b.rig.visible) {
        options.applyThermalRootHighlight(b.rig, enabled);
      } else if (!enabled) {
        options.applyThermalRootHighlight(b.rig, false);
      }
    }
  };

  const resetAll = () => {
    for (let i = 0; i < bots.length; i++) {
      if (i < activeTargetCount) {
        spawnOrReviveBot(bots[i]);
      } else {
        bots[i].rig.visible = false;
      }
    }
  };

  const killBot = (bot: AiBotUnit, zone: HitZone) => {
    if (!bot.alive) return;
    bot.alive = false;
    bot.hp = 0;
    bot.deathElapsed = 0;
    bot.respawnAtMs = Date.now() + BOT_RESPAWN_MS;
    bot.weapons.root.visible = false;
    if (thermalActive) {
      options.applyThermalRootHighlight(bot.rig, false);
    }
    options.onBotKilled?.(bot.id, zone);
  };

  const applyDamage = (
    botId: string,
    dmg: number,
    zone: HitZone
  ): { killed: boolean; hpLeft: number } => {
    const bot = bots.find((b) => b.id === botId);
    if (!bot || !bot.alive || dmg <= 0) {
      return { killed: false, hpLeft: bot?.hp ?? 0 };
    }
    bot.hp = Math.max(0, bot.hp - dmg);
    // React to incoming fire by ducking into cover briefly if alive
    if (bot.hp > 0 && bot.coverTimer <= 0) {
      bot.state = 'cover';
      bot.coverTimer = 1.45;
      bot.crouching = true;
    }
    if (bot.hp <= 0) {
      killBot(bot, zone);
      return { killed: true, hpLeft: 0 };
    }
    return { killed: false, hpLeft: bot.hp };
  };

  const applyBlastDamage = (
    boomPos: THREE.Vector3,
    blastRadius: number,
    maxDmg: number
  ): number => {
    let kills = 0;
    const rad = Math.max(1, blastRadius);
    for (let i = 0; i < activeTargetCount && i < bots.length; i++) {
      const bot = bots[i];
      if (!bot.alive) continue;
      const dx = bot.pos.x - boomPos.x;
      const dy = bot.pos.y + 0.9 - boomPos.y;
      const dz = bot.pos.z - boomPos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > rad) continue;
      const dmg = Math.round(maxDmg * (1 - (dist / rad) * 0.72));
      const res = applyDamage(bot.id, dmg, 'torso');
      if (res.killed) kills += 1;
    }
    return kills;
  };

  const raycastHit = (
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number
  ): AiBotHitResult | null => {
    let best: AiBotHitResult | null = null;
    let bestDist = maxDist;
    for (let i = 0; i < activeTargetCount && i < bots.length; i++) {
      const bot = bots[i];
      if (!bot.alive) continue;
      const seg = evaluateSoldierSegmentHit(
        ox,
        oy,
        oz,
        dx,
        dy,
        dz,
        bestDist,
        bot.pos.x,
        bot.pos.y,
        bot.pos.z,
        bot.crouching
      );
      if (seg && seg.distance < bestDist) {
        bestDist = seg.distance;
        best = {
          botId: bot.id,
          distance: seg.distance,
          zone: seg.zone,
        };
      }
    }
    return best;
  };

  const getSnapshots = (): AiBotSnapshot[] => {
    const out: AiBotSnapshot[] = [];
    for (let i = 0; i < activeTargetCount && i < bots.length; i++) {
      const b = bots[i];
      out.push({
        id: b.id,
        x: b.pos.x,
        y: b.pos.y,
        z: b.pos.z,
        yaw: b.yaw,
        hp: b.hp,
        alive: b.alive,
        weaponId: b.activeWeaponId,
      });
    }
    return out;
  };

  const update = (params: AiBotUpdateParams) => {
    const {
      delta,
      elapsed,
      nowMs,
      playerPos,
      playerAlive,
      playerIsInArmor,
      thermalEnabled,
      onHitPlayer,
      onHitPlayerVehicle,
    } = params;

    if (thermalEnabled !== thermalActive) {
      setFlirThermalVision(thermalEnabled);
    }

    for (let i = 0; i < activeTargetCount && i < bots.length; i++) {
      const bot = bots[i];
      if (!bot.alive) {
        bot.deathElapsed += delta;
        if (bot.deathElapsed <= 2.2) {
          bot.soldier.update({
            delta,
            elapsed,
            forwardVel: 0,
            rightVel: 0,
            yawRate: 0,
            isGrounded: true,
            isSprinting: false,
            crouchBlend: 0,
            aimPitch: 0,
            aimBlend: 0,
            combatBlend: 0,
            reloadProgress: null,
            isDead: true,
          });
        } else if (bot.rig.visible) {
          bot.rig.visible = false;
        }
        if (nowMs >= bot.respawnAtMs) {
          spawnOrReviveBot(bot);
        }
        continue;
      }

      const desiredWeapon: WeaponId = playerIsInArmor ? 'at4' : 'ak47';
      applyBotWeapon(bot, desiredWeapon);

      const dxToPlayer = playerPos.x - bot.pos.x;
      const dzToPlayer = playerPos.z - bot.pos.z;
      const distToPlayer = Math.hypot(dxToPlayer, dzToPlayer);
      const inRange = playerAlive && distToPlayer <= BOT_DETECTION_RANGE;
      if (!inRange) {
        bot.cachedCanSee = false;
        bot.losTimer = 0;
      } else {
        bot.losTimer -= delta;
        if (bot.losTimer <= 0) {
          // Staggered ~6Hz LOS check eliminates per-frame spatial query spikes on mobile
          bot.losTimer = distToPlayer > 75 ? 0.22 : 0.14;
          bot.cachedCanSee = hasLineOfSight(
            bot.pos.x,
            bot.pos.y + 1.45,
            bot.pos.z,
            playerPos.x,
            playerPos.y - 0.15,
            playerPos.z
          );
        }
      }
      const canSeePlayer = inRange && bot.cachedCanSee;

      bot.fireCooldown = Math.max(0, bot.fireCooldown - delta);
      if (bot.coverTimer > 0) {
        bot.coverTimer = Math.max(0, bot.coverTimer - delta);
        if (bot.coverTimer <= 0) {
          bot.crouching = false;
        }
      }

      let moveDirX = 0;
      let moveDirZ = 0;
      let moveSpeed = 0;
      let aimBlend = 0;
      let desiredYaw = bot.yaw;

      if (canSeePlayer) {
        const yawToPlayer = Math.atan2(-dxToPlayer, -dzToPlayer);
        desiredYaw = yawToPlayer;

        if (playerIsInArmor && distToPlayer < 26) {
          // Retreat or seek flank distance when player approaches in Tank / Humvee
          bot.state = 'retreat';
          bot.crouching = false;
          const inv = distToPlayer > 0.01 ? 1 / distToPlayer : 1;
          moveDirX = -dxToPlayer * inv + Math.cos(yawToPlayer) * 0.45 * bot.coverStrafeDir;
          moveDirZ = -dzToPlayer * inv - Math.sin(yawToPlayer) * 0.45 * bot.coverStrafeDir;
          moveSpeed = BOT_RETREAT_SPEED;
          aimBlend = 0.7;
        } else if (bot.coverTimer > 0) {
          // Strafe behind nearest wall/box cover while staying oriented
          bot.state = 'cover';
          moveDirX = Math.cos(yawToPlayer) * bot.coverStrafeDir;
          moveDirZ = -Math.sin(yawToPlayer) * bot.coverStrafeDir;
          moveSpeed = 2.6;
          aimBlend = 0.85;
        } else {
          // Stop briefly to aim and fire at target
          bot.state = 'engage';
          aimBlend = 1.0;
          if (bot.aimPauseTimer <= 0) {
            bot.aimPauseTimer = 0.42;
          } else {
            bot.aimPauseTimer = Math.max(0, bot.aimPauseTimer - delta);
          }
          if (distToPlayer > 48 && !playerIsInArmor) {
            const inv = distToPlayer > 0.01 ? 1 / distToPlayer : 1;
            moveDirX = dxToPlayer * inv;
            moveDirZ = dzToPlayer * inv;
            moveSpeed = 2.2;
          }
        }
      } else {
        bot.state = 'patrol';
        bot.crouching = false;
        bot.aimPauseTimer = 0;
        const wp = BOT_PATROL_WAYPOINTS[bot.patrolIdx % BOT_PATROL_WAYPOINTS.length];
        const wdx = wp.x - bot.pos.x;
        const wdz = wp.z - bot.pos.z;
        const wDist = Math.hypot(wdx, wdz);
        if (wDist < 6.0) {
          bot.patrolIdx = (bot.patrolIdx + 1) % BOT_PATROL_WAYPOINTS.length;
        } else {
          moveDirX = wdx / wDist;
          moveDirZ = wdz / wDist;
          moveSpeed = BOT_PATROL_SPEED;
          desiredYaw = Math.atan2(-moveDirX, -moveDirZ);
        }
      }

      // Smooth yaw & vertical pitch toward target
      const yawStep = shortestAngleDiff(bot.yaw, desiredYaw);
      const maxTurn = delta * (canSeePlayer ? 7.5 : 4.2);
      bot.yaw += THREE.MathUtils.clamp(yawStep, -maxTurn, maxTurn);

      const targetPitch = canSeePlayer
        ? THREE.MathUtils.clamp(
            Math.atan2(playerPos.y - 0.25 - (bot.pos.y + 1.4), Math.max(1, distToPlayer)),
            -0.6,
            0.6
          )
        : 0;
      bot.aimPitch = THREE.MathUtils.damp(bot.aimPitch, targetPitch, 10, delta);

      // Normalize movement vector and resolve concrete wall / building / bridge collisions
      const mLen = Math.hypot(moveDirX, moveDirZ);
      const wishVX = mLen > 0.01 ? (moveDirX / mLen) * moveSpeed : 0;
      const wishVZ = mLen > 0.01 ? (moveDirZ / mLen) * moveSpeed : 0;
      bot.velX = THREE.MathUtils.damp(bot.velX, wishVX, 10, delta);
      bot.velZ = THREE.MathUtils.damp(bot.velZ, wishVZ, 10, delta);

      let nextX = bot.pos.x + bot.velX * delta;
      let nextZ = bot.pos.z + bot.velZ * delta;

      const segs = options.spatialGrid.querySegments(nextX, nextZ, 18);
      for (let s = 0; s < segs.length; s++) {
        [nextX, nextZ] = options.resolveSegmentCollision(
          nextX,
          nextZ,
          BOT_RADIUS_M,
          segs[s]
        );
      }
      const boxes = options.spatialGrid.queryBoxes2D(nextX, nextZ, 18);
      for (let b = 0; b < boxes.length; b++) {
        [nextX, nextZ] = options.resolveBoxCollision2D(
          nextX,
          nextZ,
          BOT_RADIUS_M,
          boxes[b],
          bot.pos.y
        );
      }

      // Clamp to 8x10 outer map perimeter
      const mapLimit = TACTICAL_WORLD_HALF_EXTENT - 10;
      nextX = THREE.MathUtils.clamp(nextX, -mapLimit, mapLimit);
      nextZ = THREE.MathUtils.clamp(nextZ, -mapLimit, mapLimit);

      bot.pos.x = nextX;
      bot.pos.z = nextZ;
      bot.pos.y = driveableHeightAt(nextX, nextZ);

      // Stuck watchdog: advance patrol waypoint if blocked by concrete wall for > 2s
      if (bot.state === 'patrol' && moveSpeed > 0.5) {
        if (bot.pos.distanceTo(bot.lastProgressPos) < 0.65) {
          bot.stuckTimer += delta;
          if (bot.stuckTimer > 2.2) {
            bot.patrolIdx = (bot.patrolIdx + 1) % BOT_PATROL_WAYPOINTS.length;
            bot.stuckTimer = 0;
          }
        } else {
          bot.lastProgressPos.copy(bot.pos);
          bot.stuckTimer = 0;
        }
      }

      bot.rig.position.copy(bot.pos);
      bot.rig.rotation.y = bot.yaw;

      const forwardX = -Math.sin(bot.yaw);
      const forwardZ = -Math.cos(bot.yaw);
      const rightX = Math.cos(bot.yaw);
      const rightZ = -Math.sin(bot.yaw);
      const fwdVel = bot.velX * forwardX + bot.velZ * forwardZ;
      const rightVel = bot.velX * rightX + bot.velZ * rightZ;

      // Throttle full skeletal, weapon, and IK matrix solves for distant patrol bots
      const isFarPatrol = !canSeePlayer && distToPlayer > 75;
      bot.animAccum += delta;
      if (!isFarPatrol || bot.animAccum >= 0.11) {
        const animDt = bot.animAccum;
        bot.animAccum = 0;

        bot.soldier.update({
          delta: animDt,
          elapsed,
          forwardVel: fwdVel,
          rightVel,
          yawRate: 0,
          isGrounded: true,
          isSprinting: bot.state === 'retreat',
          crouchBlend: bot.crouching ? 1 : 0,
          aimPitch: bot.aimPitch,
          aimBlend,
          combatBlend: canSeePlayer ? 1 : 0,
          reloadProgress: null,
          isDead: false,
        });

        const hSpeed = Math.hypot(bot.velX, bot.velZ);
        bot.weapons.update(
          animDt,
          elapsed,
          Math.min(1, hSpeed / BOT_PATROL_SPEED),
          true,
          bot.state === 'retreat',
          aimBlend,
          null,
          bot.soldier.getStridePhase(),
          false,
          0,
          bot.pos.y
        );

        _crosshairTarget.set(
          bot.pos.x - Math.sin(bot.yaw) * 18,
          bot.pos.y + 1.42 + Math.sin(bot.aimPitch) * 18,
          bot.pos.z - Math.cos(bot.yaw) * 18
        );
        bot.soldier.solveArmsIK(
          bot.weapons.rightGripTarget,
          bot.weapons.leftGripTarget,
          bot.weapons.getLeftGripMode(),
          bot.activeWeaponId,
          _crosshairTarget,
          bot.weapons.muzzlePoint,
          null
        );
        bot.rig.updateMatrixWorld(true);
      }

      // Bot combat firing after brief aim-acquire pause
      if (canSeePlayer && bot.fireCooldown <= 0 && bot.aimPauseTimer <= 0.15) {
        bot.weapons.muzzlePoint.getWorldPosition(_muzzlePos);
        bot.weapons.ejectionPoint.getWorldPosition(_ejectPos);
        _aimDir.subVectors(playerPos, _muzzlePos);
        _aimDir.y += playerIsInArmor ? -0.35 : -0.18;
        if (_aimDir.lengthSq() > 1e-4) {
          _aimDir.normalize();
        }
        // Tactical bot accuracy spread
        const spread =
          bot.activeWeaponId === 'bazooka' || bot.activeWeaponId === 'at4' ? 0.032 : 0.055;
        _aimDir.x += (Math.random() - 0.5) * spread;
        _aimDir.y += (Math.random() - 0.5) * spread * 0.7;
        _aimDir.z += (Math.random() - 0.5) * spread;
        _aimDir.normalize();

        _camRight.set(Math.cos(bot.yaw), 0, -Math.sin(bot.yaw));
        bot.weapons.triggerShotVisuals(false);
        bot.soldier.triggerRecoil();
        options.onBotFireAudio?.(bot.activeWeaponId, _muzzlePos);

        if (bot.activeWeaponId === 'bazooka' || bot.activeWeaponId === 'at4') {
          bot.fireCooldown = 2.6 + Math.random() * 0.9;
          options.ballistics.spawnRocket(_muzzlePos, _aimDir, 42, undefined, true);
          if (playerIsInArmor && distToPlayer < 85 && Math.random() < 0.72) {
            onHitPlayerVehicle(85, true, _muzzlePos);
          }
        } else {
          const spec = WEAPON_SPECS[bot.activeWeaponId];
          bot.fireCooldown = Math.max(0.22, spec.fireInterval * 2.2) + Math.random() * 0.25;
          options.ballistics.spawnBullet(
            _muzzlePos,
            _aimDir,
            _ejectPos,
            _camRight,
            _camUp,
            true
          );
          // Probabilistic hit check scaled by distance so bot pressure feels fair & realistic
          const hitChance = THREE.MathUtils.clamp(0.46 - distToPlayer * 0.0032, 0.08, 0.44);
          if (Math.random() < hitChance) {
            if (playerIsInArmor) {
              // Small-arms bots chip Humvees slightly; 0 damage vs M1 Abrams is handled in callback
              onHitPlayerVehicle(
                Math.max(2, Math.round(computeSoldierHitDamage(bot.activeWeaponId, 'torso') * 0.15)),
                false,
                _muzzlePos
              );
            } else {
              const zone: HitZone = Math.random() < 0.12 ? 'head' : Math.random() < 0.65 ? 'torso' : 'limbs';
              const rawDmg = computeSoldierHitDamage(bot.activeWeaponId, zone);
              const botDmg = Math.min(24, Math.max(6, Math.round(rawDmg * 0.32)));
              onHitPlayer(botDmg, false, zone, bot.activeWeaponId, _muzzlePos);
            }
          }
        }
      }
    }
  };

  const dispose = () => {
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i];
      scene.remove(b.rig);
      b.weapons.dispose();
      b.soldier.dispose();
    }
    bots.length = 0;
  };

  return {
    setActiveCount,
    setFlirThermalVision,
    resetAll,
    update,
    raycastHit,
    applyDamage,
    applyBlastDamage,
    getSnapshots,
    dispose,
  };
}
