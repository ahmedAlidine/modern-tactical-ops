import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  getLiveClientToLogical,
  getLogicalViewportSize,
} from '../utils/landscapeOrientation';
import { createProceduralTextures } from '../scene/textures';
import {
  CITY_HALF_EXTENT,
  PLAYABLE_OOB_MAX_X,
  PLAYABLE_OOB_MAX_Z,
  PLAYABLE_OOB_MIN_X,
  RIVER_WATER_SURFACE_Y,
  WORLD_BOUNDARY,
  createTerrainMesh,
  driveableHeightAt,
  getCurvedDesertRoadZ,
  groundHeightAt,
  isCityAsphaltRoad,
  isRoadSurface,
  queryWaterAt,
} from '../scene/terrain';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildCampFenceEnvironment, CollisionSegment } from '../scene/campFence';
import {
  BUILDING_COLLISION_RADIUS_M,
  PLAYER_STEP_OFFSET_M,
  WorldSpatialGrid,
} from '../scene/spatialGrid';
import { BoxCollider2D, CircleCollider2D, SolidBox3D } from '../scene/campAssets';
import { FootstepAudio } from '../scene/audio';
import { createWeaponsViewmodel, WEAPON_CATALOG_ORDER, WEAPON_SPECS } from '../scene/weaponsModel';
import {
  CinematicPipeline,
  createCinematicPipeline,
  resolveOptimalPixelRatio,
} from '../scene/cinematicPipeline';
import { isPavedAirfieldPoint } from '../scene/modernAirfield';
import {
  SoldierFullBodyModel,
  WEAPON_WALL_PROBE_LEN_M,
  preloadSoldierGlbTemplate,
} from '../scene/soldierModel';
import { createDualSoldierFullBodyModel } from '../scene/dualSoldierModel';
import {
  ADS_DAMP_LAMBDA,
  FN_SCAR_FIRE_INTERVAL_SEC,
  computeAdsBlend,
  computeShotDirection,
} from '../scene/lowPolyProceduralAnim';
import {
  SQUAD_LOCOMOTION_CONFIG,
  stepSquadLocomotion,
} from '../scene/soldierLocomotion';
import {
  AiBotSystem,
  MULTIPLAYER_BOT_BACKFILL_TARGET,
  TRAINING_AI_BOT_COUNT,
  createAiBotSystem,
} from '../scene/aiBots';
import { createBallisticSystem } from '../scene/ballistics';
import { createTrainingTargetSystem } from '../scene/trainingTargets';
import { createSurfaceEffectsSystem } from '../scene/surfaceEffects';
import { createDebrisPhysicsSystem } from '../scene/debrisPhysics';
import { createVehicleExplosionPool } from '../scene/vehicleExplosionPool';
import { resolveVehicleExplosionTier } from '../scene/vehicleExplosionMath';
import { P40AircraftInstance } from '../scene/p40Aircraft';
import { GroundVehicleInstance } from '../scene/reconJeep';
import { preloadVehicleGlbTemplates } from '../scene/vehicleGlbCache';
import {
  OTS_ADS_FOV_DEG,
  OTS_ADS_GROUND_Y,
  OTS_ADS_OFFSET_X,
  OTS_ADS_OFFSET_Z,
  OTS_SPRINT_FOV_BOOST,
  OTS_SPRINT_PULLBACK_Z,
  createResponsiveCameraManager,
} from '../scene/cameraManager';
import { createFlyingDroneModel } from '../scene/droneLauncher';
import {
  SHAHED_CRUISE_SPEED,
  SHAHED_MAX_OMEGA,
  SHAHED_MAX_SPEED,
  ShahedFlightState,
  computePropBlurOpacity,
  computeTargetPropOmega,
  createShahedFlightState,
  stepShahedPhysics,
} from '../scene/shahedPhysics';
import { createAc130Gunship, preloadAc130GlbTemplate } from '../scene/ac130Gunship';
import { preloadHostedAirAssets } from '../scene/hostedAirAssets';
import {
  CLEAR_DAY_ATMOSPHERE,
  MAIN_CAMERA_FAR_M,
  SKY_DOME_RADIUS_M,
} from '../scene/dayAtmosphere';
import { triggerHaptic } from '../utils/haptics';
import {
  MultiplayerRoomSession,
  getServerNowMs,
} from '../multiplayer/firebaseSync';
import {
  CAPTURE_RADIUS_M,
  PROXIMITY_BLAST_RADIUS,
  SOLDIER_INSTANT_KILL_BLAST_RADIUS,
  SOLDIER_MAX_HP,
  SOLDIER_RESPAWN_MS,
  TEAM_HOLD_POINTS_PER_SEC,
  TEAM_KILL_POINTS,
  TEAM_WIN_SCORE,
  VEHICLE_RESPAWN_MS,
  buildScoreboardEntries,
  computeBlastDamage,
  computePlayerScore,
  computeSoldierHitDamage,
  computeVehicleBulletDamage,
  createInitialCapturePoints,
  evaluateSoldierSegmentHit,
  evaluateTotalDominationTransition,
  getVehicleDamageStage,
  getVehicleMaxHp,
  isFriendlyFire,
  lerpAngleRadians,
  normalizePlayerStance,
  normalizeUniformColorId,
  pickRandomCampSpawn,
  resolveRemoteSoldierAnimState,
  shouldIgnoreIncomingHit,
  shouldPlayRemoteSoundEvent,
  stepCapturePoints,
  toSimpleFirebaseAnimState,
} from '../multiplayer/roomLogic';
import {
  CAPTURE_POINT_IDS,
  TACTICAL_MAP_NODES,
} from '../multiplayer/tacticalMap';
import type { ActiveCaptureHudState } from './MultiplayerCombatHud';
import {
  Ac130HudSnapshot,
  Ac130WeaponId,
  AircraftCameraMode,
  AircraftHudSnapshot,
  AircraftLockHudState,
  AircraftMissileType,
  AircraftSecondaryTarget,
  CapturePointId,
  CapturePointsMap,
  DebrisVehicleKind,
  DroneFpvPhase,
  DroneHudSnapshot,
  GraphicsQuality,
  GraphicsSettingsConfig,
  GroundVehicleKind,
  HitZone,
  JeepCameraMode,
  JeepHudSnapshot,
  JokrHudSnapshot,
  JokrLockStatus,
  LocalHealthHudSnapshot,
  LookSensitivity,
  MobileSettingsConfig,
  MultiplayerKillFeedEvent,
  MultiplayerScoreboardEntry,
  OutOfBoundsHudState,
  PlayerControlsBridge,
  PurchasableVehicleId,
  ScreenMode,
  SoldierClassId,
  SpatialSoundType,
  SpottedEnemyBlip,
  SyncedAc130State,
  SyncedAircraftState,
  SyncedCombatEvent,
  SyncedDroneState,
  SyncedGroundVehicleState,
  SyncedMatchState,
  SyncedPlayerHitEvent,
  SyncedPlayerState,
  SyncedSoundEvent,
  TeamId,
  UniformColorId,
  WeaponCamo,
  WeaponId,
  WeaponOptic,
} from '../types/controls';

interface CampViewportProps {
  controlsRef: React.MutableRefObject<PlayerControlsBridge>;
  screenMode: ScreenMode;
  soundEnabled: boolean;
  masterVolume: number;
  lookSensitivity: LookSensitivity;
  cameraSensitivity?: number;
  graphicsQuality: GraphicsQuality;
  graphicsSettings?: GraphicsSettingsConfig;
  weaponId: WeaponId;
  weaponCamo: WeaponCamo;
  weaponOptic: WeaponOptic;
  soldierClass?: SoldierClassId;
  uniformColor?: UniformColorId;
  hasArmor?: boolean;
  hasBackpack?: boolean;
  sciFiToolEquipped?: boolean;
  handGripSocketTuning?: import('../scene/handGripSocket').HandGripSocketTuning;
  handGripSocketTuningMap?: import('../scene/handGripSocket').PerWeaponHandGripSocketTuningMap;
  purchasedWeapons?: WeaponId[];
  purchasedVehicles?: PurchasableVehicleId[];
  mpRoomId?: string | null;
  localPlayerId?: string;
  localPlayerName?: string;
  mpTeam?: TeamId;
  mpDeployed?: boolean;
  mpDeployNonce?: number;
  mpDeploySpawn?: { x: number; z: number; yaw: number } | null;
  mpMatchFrozen?: boolean;
  mpPingMs?: number | null;
  mpRoundNumber?: number;
  isPaused?: boolean;
  mobileSettings?: MobileSettingsConfig;
  restartCombatNonce?: number;
  onLoadingChange?: (loading: boolean) => void;
  onLoadProgress?: (progress: number) => void;
  onLookStart?: () => void;
  onHudUpdate?: (
    headingDeg: number,
    insideCamp: boolean,
    radarState?: { x: number; z: number; yaw: number }
  ) => void;
  onWeaponUpdate?: (
    ammo: number,
    maxAmmo: number,
    reloading: boolean,
    reloadProgress: number
  ) => void;
  onWeaponIdChange?: (id: WeaponId) => void;
  onCrouchChange?: (crouching: boolean) => void;
  onProneChange?: (prone: boolean) => void;
  onTargetHit?: (xp: number, isBullseye: boolean) => void;
  onAircraftHudUpdate?: (snapshot: AircraftHudSnapshot) => void;
  onJeepHudUpdate?: (snapshot: JeepHudSnapshot) => void;
  onLocalHpChange?: (hp: number, respawning: boolean) => void;
  onHealthHudUpdate?: (snapshot: LocalHealthHudSnapshot) => void;
  onAimActiveChange?: (aiming: boolean) => void;
  onJokrHudUpdate?: (snapshot: JokrHudSnapshot) => void;
  onJokrScopeExit?: () => void;
  onDroneHudUpdate?: (snapshot: DroneHudSnapshot) => void;
  onAc130HudUpdate?: (snapshot: Ac130HudSnapshot) => void;
  onMpNotice?: (message: string) => void;
  onBulletWhizBy?: (distanceMeters: number) => void;
  onJoystickSprintCancel?: () => void;
  onKillFeedEvent?: (ev: MultiplayerKillFeedEvent) => void;
  onScoreboardChange?: (entries: MultiplayerScoreboardEntry[]) => void;
  onMpKillEarned?: (ev: MultiplayerKillFeedEvent) => void;
  onRoomSessionReady?: (session: MultiplayerRoomSession | null) => void;
  onCapturePointsUpdate?: (points: CapturePointsMap) => void;
  onActiveCaptureZoneChange?: (zone: ActiveCaptureHudState | null) => void;
  onMatchStateUpdate?: (match: SyncedMatchState) => void;
  onAllPlayersSnapshot?: (players: Record<string, SyncedPlayerState>) => void;
  onRequestDeployScreen?: () => void;
  onLocalTeamSync?: (team: TeamId) => void;
  onOutOfBoundsChange?: (state: OutOfBoundsHudState) => void;
  onCrosshairSpreadChange?: (spreadPx: number) => void;
  onSpottedEnemiesChange?: (blips: SpottedEnemyBlip[]) => void;
  onStaminaChange?: (stamina01: number) => void;
}

// Pre-allocated math helpers (zero GC inside animation loop)
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _muzzleWorld = new THREE.Vector3();
const _ejectWorld = new THREE.Vector3();
const _aimTarget = new THREE.Vector3();
const _bulletDir = new THREE.Vector3();
const _pelletDirTmp = new THREE.Vector3();
const _tpsCamPos = new THREE.Vector3(0.42, 0.08, 2.72); // Full-body Third-Person patrol camera
const _adsCamPos = new THREE.Vector3(); // Centered FPS sight alignment computed dynamically per weapon/optic
const _sightOff = new THREE.Vector3();
const _camDesiredLocal = new THREE.Vector3();
const _camOriginWorld = new THREE.Vector3();
const _camDesiredWorld = new THREE.Vector3();
const _camRayDir = new THREE.Vector3();
const _centerNDC = new THREE.Vector2(0, 0);
const _camQuat = new THREE.Quaternion();
const _planeCamPos = new THREE.Vector3();
const _planeCamTarget = new THREE.Vector3();
const _planeCamOffset = new THREE.Vector3();
const _jokrTargetWorld = new THREE.Vector3();
const _dronePosTmp = new THREE.Vector3();
const _droneDirTmp = new THREE.Vector3();
const _droneQuatTmp = new THREE.Quaternion();
const _droneEulerTmp = new THREE.Euler(0, 0, 0, 'YXZ');
const _droneCamPosTmp = new THREE.Vector3();
const _droneBoxLocal = new THREE.Vector3();
const _diveRayOrigin = new THREE.Vector3();
const _diveRayDir = new THREE.Vector3();
const _diveTargetTmp = new THREE.Vector3();
const _diveBoxLocal = new THREE.Vector3();
const _ac130MuzzleTmp = new THREE.Vector3();
const _ac130DirTmp = new THREE.Vector3();
const _ac130CamPosTmp = new THREE.Vector3();
const _ac130TargetTmp = new THREE.Vector3();
const _ac130EulerTmp = new THREE.Euler(0, 0, 0, 'YXZ');
const _ac130QuatTmp = new THREE.Quaternion();
const _ac130FlareLTmp = new THREE.Vector3();
const _ac130FlareRTmp = new THREE.Vector3();
const _ac130FlareAftTmp = new THREE.Vector3();
const _ac130FlareRightTmp = new THREE.Vector3();
const _ac130FlareUpTmp = new THREE.Vector3();
const _ac130FlareVelTmp = new THREE.Vector3();
const _irStrobePosTmp = new THREE.Vector3();
const _irStrobeMat4Tmp = new THREE.Matrix4();
const _irStrobeScaleTmp = new THREE.Vector3();
const _irStrobeQuatTmp = new THREE.Quaternion();
const _zeroMatrix4 = new THREE.Matrix4().makeScale(0, 0, 0);
const _capCamPos = new THREE.Vector3();
const _capCamSpace = new THREE.Vector3();
const _capProj = new THREE.Vector3();
const _capColorWhite = new THREE.Color(0xffffff);
const _capColorTarget = new THREE.Color(0x3b82f6);
const _capColorAmber = new THREE.Color(0xfbbf24);
const _jeepWheelPts = [
  new THREE.Vector3(),
  new THREE.Vector3(),
  new THREE.Vector3(),
  new THREE.Vector3(),
];
const _raycaster = new THREE.Raycaster();
_raycaster.far = 420;
const _camLocalOrigin = new THREE.Vector3();
const _camLocalDir = new THREE.Vector3();
const _camToCenter = new THREE.Vector3();
const _camHitVec = new THREE.Vector3();
const _camLocalBox = new THREE.Box3();
const _camLocalRay = new THREE.Ray();
const _camAudioWorld = new THREE.Vector3();
const _diveVelTmp = new THREE.Vector3();
const _boomPosTmp = new THREE.Vector3();
const _crashPosTmp = new THREE.Vector3();
const _jokrInitPosTmp = new THREE.Vector3();
const _jokrHitPoint = new THREE.Vector3();
const _fireRayHitPoint = new THREE.Vector3();
const _acBestLockPos = new THREE.Vector3();
const _acSecondLockPos = new THREE.Vector3();
const _floorRayOrigin = new THREE.Vector3();
const _floorRayDown = new THREE.Vector3(0, -1, 0);
const _ceilRayUp = new THREE.Vector3(0, 1, 0);
const _camSunForward = new THREE.Vector3();
const _ikWallOrigin = new THREE.Vector3();
const _ikWallDir = new THREE.Vector3();
const _ikWallHitTmp = new THREE.Vector3();
const _shadowFocus = new THREE.Vector3();
const _leanRayDir = new THREE.Vector3();
const COLLISION_FILTER_DIST = BUILDING_COLLISION_RADIUS_M;

// Clear Sunny Sky & Bright Sun Atmosphere
const _daySunPos = new THREE.Vector3(
  CLEAR_DAY_ATMOSPHERE.sunPosition.x,
  CLEAR_DAY_ATMOSPHERE.sunPosition.y,
  CLEAR_DAY_ATMOSPHERE.sunPosition.z
);
const _daySunDir = _daySunPos.clone().normalize();
const _daySunCol = new THREE.Color(CLEAR_DAY_ATMOSPHERE.sunLightColor);
const _dayBgCol = new THREE.Color(CLEAR_DAY_ATMOSPHERE.horizonColor);
const _dayFogCol = new THREE.Color(CLEAR_DAY_ATMOSPHERE.horizonColor);
const _dayMidSkyCol = new THREE.Color(CLEAR_DAY_ATMOSPHERE.midSkyColor);
const _dayZenithCol = new THREE.Color(CLEAR_DAY_ATMOSPHERE.zenithColor);

const SENSITIVITY_SCALE: Record<LookSensitivity, number> = {
  low: 0.68,
  medium: 1.0,
  high: 1.45,
};

const EFFECTIVE_RANGE = 400;

function resolveSegmentCollision(
  px: number,
  pz: number,
  radius: number,
  seg: CollisionSegment
): [number, number] {
  const abx = seg.bx - seg.ax;
  const abz = seg.bz - seg.az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-6) return [px, pz];

  const t = Math.max(
    0,
    Math.min(1, ((px - seg.ax) * abx + (pz - seg.az) * abz) / lenSq)
  );
  const closestX = seg.ax + abx * t;
  const closestZ = seg.az + abz * t;

  const dx = px - closestX;
  const dz = pz - closestZ;
  const distSq = dx * dx + dz * dz;
  const minDist = radius + seg.thickness * 0.5;

  if (distSq < minDist * minDist) {
    const dist = Math.sqrt(distSq);
    if (dist > 1e-5) {
      const push = minDist - dist;
      return [px + (dx / dist) * push, pz + (dz / dist) * push];
    }
    return [px, pz + minDist];
  }
  return [px, pz];
}

function resolveBoxCollision2D(
  px: number,
  pz: number,
  radius: number,
  box: BoxCollider2D,
  footY = 0
): [number, number] {
  if (box.topY !== undefined && footY >= box.topY - PLAYER_STEP_OFFSET_M) return [px, pz];
  if (box.minY !== undefined && footY + 1.80 <= box.minY) return [px, pz];
  const dx = px - box.cx;
  const dz = pz - box.cz;
  const cos = Math.cos(box.rotY);
  const sin = Math.sin(box.rotY);

  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;

  const clampedX = Math.max(-box.halfW, Math.min(box.halfW, lx));
  const clampedZ = Math.max(-box.halfD, Math.min(box.halfD, lz));

  const diffX = lx - clampedX;
  const diffZ = lz - clampedZ;
  const distSq = diffX * diffX + diffZ * diffZ;

  if (distSq >= radius * radius) return [px, pz];

  let pushLx = 0;
  let pushLz = 0;
  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    pushLx = (diffX / dist) * push;
    pushLz = (diffZ / dist) * push;
  } else {
    const penX = box.halfW - Math.abs(lx);
    const penZ = box.halfD - Math.abs(lz);
    if (penX < penZ) {
      pushLx = (lx >= 0 ? 1 : -1) * (penX + radius);
    } else {
      pushLz = (lz >= 0 ? 1 : -1) * (penZ + radius);
    }
  }

  return [
    px + (pushLx * cos + pushLz * sin),
    pz + (-pushLx * sin + pushLz * cos),
  ];
}

function resolveCircleCollision2D(
  px: number,
  pz: number,
  radius: number,
  circle: CircleCollider2D
): [number, number] {
  const dx = px - circle.cx;
  const dz = pz - circle.cz;
  const minDist = radius + circle.radius;
  const distSq = dx * dx + dz * dz;
  if (distSq >= minDist * minDist) return [px, pz];
  const dist = Math.sqrt(distSq);
  if (dist > 1e-5) {
    const push = minDist - dist;
    return [px + (dx / dist) * push, pz + (dz / dist) * push];
  }
  return [px, pz + minDist];
}

function rayIntersectsSolidBox(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  maxDist: number,
  box: SolidBox3D
): number | null {
  _camToCenter.subVectors(box.center, origin);
  const proj = _camToCenter.dot(dir);
  if (proj < 0 && proj * proj > box.radiusSq) return null;
  if (proj > maxDist && (proj - maxDist) * (proj - maxDist) > box.radiusSq) return null;
  const perpSq = _camToCenter.lengthSq() - proj * proj;
  if (perpSq > box.radiusSq) return null;

  _camLocalOrigin.copy(_camToCenter).negate().applyQuaternion(box.invQuat);
  _camLocalDir.copy(dir).applyQuaternion(box.invQuat);
  _camLocalBox.min.copy(box.halfExtents).negate();
  _camLocalBox.max.copy(box.halfExtents);
  _camLocalRay.set(_camLocalOrigin, _camLocalDir);
  const hit = _camLocalRay.intersectBox(_camLocalBox, _camHitVec);
  if (!hit) return null;
  const dist = _camLocalOrigin.distanceTo(hit);
  if (dist <= 0.01 || dist > maxDist) return null;
  return dist;
}

function computeFastCameraClipScale(
  origin: THREE.Vector3,
  rayDir: THREE.Vector3,
  desiredDist: number,
  staticBoxes: SolidBox3D[],
  vehicleBoxes: SolidBox3D[],
  spatialGrid?: WorldSpatialGrid<any, any, any, SolidBox3D>
): number {
  let closestDist = desiredDist;
  const maxRayDist = desiredDist + 0.15;
  const camStaticBoxes = spatialGrid
    ? spatialGrid.queryCameraBoxes(origin.x, origin.z, COLLISION_FILTER_DIST)
    : staticBoxes;

  for (let i = 0; i < camStaticBoxes.length; i++) {
    const box = camStaticBoxes[i];
    const maxBoxReach =
      COLLISION_FILTER_DIST +
      box.halfExtents.x +
      box.halfExtents.y +
      box.halfExtents.z;
    if (
      Math.abs(box.center.x - origin.x) > maxBoxReach ||
      Math.abs(box.center.z - origin.z) > maxBoxReach
    ) {
      continue;
    }
    const d = rayIntersectsSolidBox(origin, rayDir, maxRayDist, box);
    if (d !== null && d < closestDist) closestDist = d;
  }
  for (let i = 0; i < vehicleBoxes.length; i++) {
    const box = vehicleBoxes[i];
    const maxBoxReach =
      COLLISION_FILTER_DIST +
      box.halfExtents.x +
      box.halfExtents.y +
      box.halfExtents.z;
    if (
      Math.abs(box.center.x - origin.x) > maxBoxReach ||
      Math.abs(box.center.z - origin.z) > maxBoxReach
    ) {
      continue;
    }
    const d = rayIntersectsSolidBox(origin, rayDir, maxRayDist, box);
    if (d !== null && d < closestDist) closestDist = d;
  }

  // Direct mathematical terrain & bridge clearance along the spring arm (zero mesh raycast)
  for (let s = 1; s <= 4; s++) {
    const sampleDist = desiredDist * (s * 0.25);
    if (sampleDist >= closestDist) break;
    const sx = origin.x + rayDir.x * sampleDist;
    const sy = origin.y + rayDir.y * sampleDist;
    const sz = origin.z + rayDir.z * sampleDist;
    const minY = driveableHeightAt(sx, sz) + 0.34;
    if (sy < minY) {
      const safeTerrainDist = Math.max(0.55, sampleDist * 0.85);
      if (safeTerrainDist < closestDist) closestDist = safeTerrainDist;
      break;
    }
  }

  if (closestDist >= desiredDist) return 1;
  const safeDist = Math.max(0.55, closestDist - 0.2);
  return Math.min(1, safeDist / desiredDist);
}

const CampViewportInner: React.FC<CampViewportProps> = ({
  controlsRef,
  screenMode,
  soundEnabled,
  masterVolume,
  lookSensitivity,
  cameraSensitivity = 1.0,
  graphicsQuality,
  graphicsSettings,
  weaponId,
  weaponCamo,
  weaponOptic,
  soldierClass = 'thompson',
  uniformColor = 'desert',
  hasArmor = true,
  hasBackpack = true,
  sciFiToolEquipped = false,
  handGripSocketTuning,
  handGripSocketTuningMap,
  purchasedWeapons,
  purchasedVehicles,
  mpRoomId = null,
  localPlayerId = 'local_player',
  localPlayerName = 'جندي_1944',
  mpTeam = 'blue',
  mpDeployed = true,
  mpDeployNonce = 0,
  mpDeploySpawn = null,
  mpMatchFrozen = false,
  mpPingMs = null,
  mpRoundNumber = 1,
  isPaused = false,
  mobileSettings = {
    aimAssist: 'high',
    autoFire: true,
    hapticsEnabled: true,
    gyroAimEnabled: false,
  },
  restartCombatNonce = 0,
  onLoadingChange,
  onLoadProgress,
  onLookStart,
  onHudUpdate,
  onWeaponUpdate,
  onWeaponIdChange,
  onCrouchChange,
  onProneChange,
  onTargetHit,
  onAircraftHudUpdate,
  onJeepHudUpdate,
  onLocalHpChange,
  onHealthHudUpdate,
  onAimActiveChange,
  onJokrHudUpdate,
  onJokrScopeExit,
  onDroneHudUpdate,
  onAc130HudUpdate,
  onMpNotice,
  onBulletWhizBy,
  onJoystickSprintCancel,
  onKillFeedEvent,
  onScoreboardChange,
  onMpKillEarned,
  onRoomSessionReady,
  onCapturePointsUpdate,
  onActiveCaptureZoneChange,
  onMatchStateUpdate,
  onAllPlayersSnapshot,
  onRequestDeployScreen,
  onLocalTeamSync,
  onOutOfBoundsChange,
  onCrosshairSpreadChange,
  onSpottedEnemiesChange,
  onStaminaChange,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const screenModeRef = useRef<ScreenMode>(screenMode);
  const prevScreenModeRef = useRef<ScreenMode>(screenMode);
  const soundRef = useRef<boolean>(soundEnabled);
  const volumeRef = useRef<number>(masterVolume);
  const sensitivityRef = useRef<LookSensitivity>(lookSensitivity);
  const cameraSensitivityRef = useRef<number>(cameraSensitivity);
  const sunGlareElRef = useRef<HTMLDivElement | null>(null);
  const graphicsRef = useRef<GraphicsQuality>(graphicsQuality);
  const graphicsSettingsRef = useRef<GraphicsSettingsConfig>(
    graphicsSettings ?? {
      quality: graphicsQuality,
      fpsLimit: 60,
      shadowQuality: 'off',
      viewDistancePct: 80,
      fov: 90,
      postProcessing:
        graphicsQuality === 'low'
          ? 'low'
          : graphicsQuality === 'ultra'
            ? 'high'
            : 'medium',
      vsync: true,
    }
  );
  const weaponIdRef = useRef<WeaponId>(weaponId);
  const weaponSwitchTriggerRef = useRef<WeaponId | null>(null);
  const camoRef = useRef<WeaponCamo>(weaponCamo);
  const opticRef = useRef<WeaponOptic>(weaponOptic);
  const soldierClassRef = useRef<SoldierClassId>(soldierClass);
  const uniformColorRef = useRef<UniformColorId>(
    normalizeUniformColorId(uniformColor)
  );
  const hasArmorRef = useRef<boolean>(hasArmor);
  const hasBackpackRef = useRef<boolean>(hasBackpack);
  const sciFiToolEquippedRef = useRef<boolean>(sciFiToolEquipped);
  const handGripSocketTuningRef = useRef(handGripSocketTuning);
  const handGripSocketTuningMapRef = useRef(handGripSocketTuningMap);
  const purchasedWeaponsRef = useRef<WeaponId[] | undefined>(purchasedWeapons);
  const purchasedVehiclesRef = useRef<PurchasableVehicleId[] | undefined>(purchasedVehicles);
  const localPlayerIdRef = useRef<string>(localPlayerId);
  const localPlayerNameRef = useRef<string>(localPlayerName);
  const mpTeamRef = useRef<TeamId>(mpTeam);
  const mpDeployedRef = useRef<boolean>(mpDeployed);
  const mpMatchFrozenRef = useRef<boolean>(mpMatchFrozen);
  const mpPingMsRef = useRef<number>(typeof mpPingMs === 'number' ? mpPingMs : 45);
  const latestMatchStateRef = useRef<SyncedMatchState | null>(null);
  const capturePointsRef = useRef<CapturePointsMap>(createInitialCapturePoints());
  const pendingDeploySpawnRef = useRef<{
    nonce: number;
    x: number;
    z: number;
    yaw: number;
  } | null>(null);
  const localKillsRef = useRef<number>(0);
  const localDeathsRef = useRef<number>(0);
  const localCapturesRef = useRef<number>(0);
  const prevRoundNumberRef = useRef<number>(mpRoundNumber);
  const forceCustomizationSyncRef = useRef<boolean>(false);
  const lastScoreboardSigRef = useRef<string>('');
  const lastActiveCaptureSigRef = useRef<string>('');
  const pendingDeployScreenTimerRef = useRef<number>(0);
  const isPausedRef = useRef<boolean>(isPaused);
  const mobileSettingsRef = useRef<MobileSettingsConfig>(mobileSettings);
  const capMarkerElsRef = useRef<Record<CapturePointId, HTMLDivElement | null>>({
    A: null,
    B: null,
    C: null,
  });
  const capMarkerTextElsRef = useRef<Record<CapturePointId, HTMLSpanElement | null>>({
    A: null,
    B: null,
    C: null,
  });
  const capMarkerDotElsRef = useRef<Record<CapturePointId, HTMLSpanElement | null>>({
    A: null,
    B: null,
    C: null,
  });

  const allRemotePlusLocalPlayersRef = useRef<Record<string, SyncedPlayerState>>({});
  const remotePlayersRef = useRef<Record<string, SyncedPlayerState>>({});
  const remoteVehiclesRef = useRef<Record<number, SyncedGroundVehicleState>>({});
  const remoteAircraftsRef = useRef<Record<number, SyncedAircraftState>>({});
  const remoteDronesRef = useRef<Record<string, SyncedDroneState>>({});
  const remoteAc130Ref = useRef<SyncedAc130State | null>(null);
  const remoteCombatQueueRef = useRef<SyncedCombatEvent[]>([]);
  const remoteSoundQueueRef = useRef<SyncedSoundEvent[]>([]);
  const remoteHitQueueRef = useRef<SyncedPlayerHitEvent[]>([]);
  const roomSessionRef = useRef<MultiplayerRoomSession | null>(null);

  const onLoadingChangeRef = useRef(onLoadingChange);
  const onLoadProgressRef = useRef(onLoadProgress);
  const onLookStartRef = useRef(onLookStart);
  const onHudUpdateRef = useRef(onHudUpdate);
  const onWeaponUpdateRef = useRef(onWeaponUpdate);
  const onWeaponIdChangeRef = useRef(onWeaponIdChange);
  const onCrouchChangeRef = useRef(onCrouchChange);
  const onProneChangeRef = useRef(onProneChange);
  const onTargetHitRef = useRef(onTargetHit);
  const onAircraftHudUpdateRef = useRef(onAircraftHudUpdate);
  const onJeepHudUpdateRef = useRef(onJeepHudUpdate);
  const onLocalHpChangeRef = useRef(onLocalHpChange);
  const onHealthHudUpdateRef = useRef(onHealthHudUpdate);
  const onAimActiveChangeRef = useRef(onAimActiveChange);
  const onJokrHudUpdateRef = useRef(onJokrHudUpdate);
  const onJokrScopeExitRef = useRef(onJokrScopeExit);
  const onDroneHudUpdateRef = useRef(onDroneHudUpdate);
  const onAc130HudUpdateRef = useRef(onAc130HudUpdate);
  const onMpNoticeRef = useRef(onMpNotice);
  const onBulletWhizByRef = useRef(onBulletWhizBy);
  const onJoystickSprintCancelRef = useRef(onJoystickSprintCancel);
  const onKillFeedEventRef = useRef(onKillFeedEvent);
  const onScoreboardChangeRef = useRef(onScoreboardChange);
  const onMpKillEarnedRef = useRef(onMpKillEarned);
  const onRoomSessionReadyRef = useRef(onRoomSessionReady);
  const onCapturePointsUpdateRef = useRef(onCapturePointsUpdate);
  const onActiveCaptureZoneChangeRef = useRef(onActiveCaptureZoneChange);
  const onMatchStateUpdateRef = useRef(onMatchStateUpdate);
  const onAllPlayersSnapshotRef = useRef(onAllPlayersSnapshot);
  const onRequestDeployScreenRef = useRef(onRequestDeployScreen);
  const onLocalTeamSyncRef = useRef(onLocalTeamSync);
  const onOutOfBoundsChangeRef = useRef(onOutOfBoundsChange);
  const onCrosshairSpreadChangeRef = useRef(onCrosshairSpreadChange);
  const onSpottedEnemiesChangeRef = useRef(onSpottedEnemiesChange);
  const onStaminaChangeRef = useRef(onStaminaChange);

  const audioRef = useRef<FootstepAudio | null>(null);
  const effectsReadyRef = useRef<boolean>(false);
  const weaponsRef = useRef<ReturnType<typeof createWeaponsViewmodel> | null>(null);
  const soldierRef = useRef<SoldierFullBodyModel | null>(null);
  const targetsRef = useRef<ReturnType<typeof createTrainingTargetSystem> | null>(null);
  const aiBotSystemRef = useRef<AiBotSystem | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cinematicPipelineRef = useRef<CinematicPipeline | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const sunLightRef = useRef<THREE.DirectionalLight | null>(null);
  const cameraManagerRef = useRef<ReturnType<typeof createResponsiveCameraManager> | null>(null);
  const isSoftwareGlRef = useRef<boolean>(false);
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    isPausedRef.current = isPaused;
    if (isPaused) {
      audioRef.current?.pauseAllLoops();
    }
  }, [isPaused]);

  useEffect(() => {
    mobileSettingsRef.current = mobileSettings;
  }, [mobileSettings]);

  useEffect(() => {
    mpTeamRef.current = mpTeam;
    forceCustomizationSyncRef.current = true;
  }, [mpTeam]);

  useEffect(() => {
    mpDeployedRef.current = mpDeployed;
  }, [mpDeployed]);

  useEffect(() => {
    mpMatchFrozenRef.current = mpMatchFrozen;
    if (mpMatchFrozen) {
      audioRef.current?.pauseAllLoops();
    }
  }, [mpMatchFrozen]);

  useEffect(() => {
    if (typeof mpPingMs === 'number' && Number.isFinite(mpPingMs)) {
      mpPingMsRef.current = Math.max(1, Math.round(mpPingMs));
    }
  }, [mpPingMs]);

  useEffect(() => {
    if (mpRoundNumber !== prevRoundNumberRef.current) {
      prevRoundNumberRef.current = mpRoundNumber;
      localKillsRef.current = 0;
      localDeathsRef.current = 0;
      localCapturesRef.current = 0;
      capturePointsRef.current = createInitialCapturePoints(getServerNowMs());
      lastActiveCaptureSigRef.current = '';
      onActiveCaptureZoneChangeRef.current?.(null);
    }
  }, [mpRoundNumber]);

  useEffect(() => {
    if (mpDeployNonce > 0 && mpDeploySpawn) {
      pendingDeploySpawnRef.current = {
        nonce: mpDeployNonce,
        x: mpDeploySpawn.x,
        z: mpDeploySpawn.z,
        yaw: mpDeploySpawn.yaw,
      };
    }
  }, [mpDeployNonce, mpDeploySpawn]);

  useEffect(() => {
    if (restartCombatNonce > 0 && screenModeRef.current === 'combat') {
      controlsRef.current.resetRequested = true;
    }
  }, [restartCombatNonce, controlsRef]);

  useEffect(() => {
    screenModeRef.current = screenMode;
    targetsRef.current?.setActive(screenMode === 'training');
    const desiredBots =
      screenMode === 'training'
        ? TRAINING_AI_BOT_COUNT
        : screenMode === 'multiplayer-combat'
          ? Math.max(
              0,
              MULTIPLAYER_BOT_BACKFILL_TARGET -
                Object.keys(remotePlayersRef.current).length
            )
          : 0;
    aiBotSystemRef.current?.setActiveCount(desiredBots);
    const prev = prevScreenModeRef.current;
    if (
      (prev === 'menu' || prev === 'multiplayer-lobby') &&
      (screenMode === 'combat' ||
        screenMode === 'training' ||
        screenMode === 'multiplayer-combat')
    ) {
      controlsRef.current.resetRequested = true;
    }
    if (screenMode !== 'multiplayer-combat') {
      remotePlayersRef.current = {};
      allRemotePlusLocalPlayersRef.current = {};
      remoteVehiclesRef.current = {};
      remoteAircraftsRef.current = {};
      remoteDronesRef.current = {};
      remoteAc130Ref.current = null;
      remoteCombatQueueRef.current = [];
      remoteSoundQueueRef.current = [];
      remoteHitQueueRef.current = [];
      localKillsRef.current = 0;
      localDeathsRef.current = 0;
      localCapturesRef.current = 0;
      pendingDeploySpawnRef.current = null;
      lastScoreboardSigRef.current = '';
      lastActiveCaptureSigRef.current = '';
      window.clearTimeout(pendingDeployScreenTimerRef.current);
      pendingDeployScreenTimerRef.current = 0;
    }
    prevScreenModeRef.current = screenMode;
  }, [screenMode, controlsRef]);

  useEffect(() => {
    soldierClassRef.current = soldierClass;
    forceCustomizationSyncRef.current = true;
  }, [soldierClass]);

  useEffect(() => {
    const normalized = normalizeUniformColorId(uniformColor);
    uniformColorRef.current = normalized;
    soldierRef.current?.setUniformColor(normalized);
    forceCustomizationSyncRef.current = true;
  }, [uniformColor]);

  useEffect(() => {
    hasArmorRef.current = hasArmor;
    hasBackpackRef.current = hasBackpack;
    soldierRef.current?.setEquipment(hasArmor, hasBackpack);
    forceCustomizationSyncRef.current = true;
  }, [hasArmor, hasBackpack]);

  useEffect(() => {
    sciFiToolEquippedRef.current = sciFiToolEquipped;
    soldierRef.current?.setSciFiTargetingToolEquipped(sciFiToolEquipped);
  }, [sciFiToolEquipped]);

  useEffect(() => {
    handGripSocketTuningMapRef.current = handGripSocketTuningMap;
    if (handGripSocketTuningMap) {
      soldierRef.current?.setHandGripSocketTuningMap(handGripSocketTuningMap, true);
    }
  }, [handGripSocketTuningMap]);

  useEffect(() => {
    handGripSocketTuningRef.current = handGripSocketTuning;
    if (handGripSocketTuning && !handGripSocketTuningMap) {
      soldierRef.current?.setHandGripSocketTuning(handGripSocketTuning, true);
    }
  }, [handGripSocketTuning, handGripSocketTuningMap]);

  useEffect(() => {
    purchasedWeaponsRef.current = purchasedWeapons;
    purchasedVehiclesRef.current = purchasedVehicles;
    forceCustomizationSyncRef.current = true;
  }, [purchasedWeapons, purchasedVehicles]);

  useEffect(() => {
    localPlayerIdRef.current = localPlayerId;
    localPlayerNameRef.current = localPlayerName;
    forceCustomizationSyncRef.current = true;
  }, [localPlayerId, localPlayerName]);

  useEffect(() => {
    onLocalHpChangeRef.current = onLocalHpChange;
    onHealthHudUpdateRef.current = onHealthHudUpdate;
    onAimActiveChangeRef.current = onAimActiveChange;
    onJokrHudUpdateRef.current = onJokrHudUpdate;
    onJokrScopeExitRef.current = onJokrScopeExit;
    onDroneHudUpdateRef.current = onDroneHudUpdate;
    onAc130HudUpdateRef.current = onAc130HudUpdate;
    onMpNoticeRef.current = onMpNotice;
    onBulletWhizByRef.current = onBulletWhizBy;
    onJoystickSprintCancelRef.current = onJoystickSprintCancel;
    onKillFeedEventRef.current = onKillFeedEvent;
    onScoreboardChangeRef.current = onScoreboardChange;
    onMpKillEarnedRef.current = onMpKillEarned;
    onRoomSessionReadyRef.current = onRoomSessionReady;
    onCapturePointsUpdateRef.current = onCapturePointsUpdate;
    onActiveCaptureZoneChangeRef.current = onActiveCaptureZoneChange;
    onMatchStateUpdateRef.current = onMatchStateUpdate;
    onAllPlayersSnapshotRef.current = onAllPlayersSnapshot;
    onRequestDeployScreenRef.current = onRequestDeployScreen;
    onLocalTeamSyncRef.current = onLocalTeamSync;
    onOutOfBoundsChangeRef.current = onOutOfBoundsChange;
    onCrosshairSpreadChangeRef.current = onCrosshairSpreadChange;
    onSpottedEnemiesChangeRef.current = onSpottedEnemiesChange;
  }, [
    onLocalHpChange,
    onHealthHudUpdate,
    onAimActiveChange,
    onJokrHudUpdate,
    onJokrScopeExit,
    onDroneHudUpdate,
    onAc130HudUpdate,
    onMpNotice,
    onBulletWhizBy,
    onJoystickSprintCancel,
    onKillFeedEvent,
    onScoreboardChange,
    onMpKillEarned,
    onRoomSessionReady,
    onCapturePointsUpdate,
    onActiveCaptureZoneChange,
    onMatchStateUpdate,
    onAllPlayersSnapshot,
    onRequestDeployScreen,
    onLocalTeamSync,
    onOutOfBoundsChange,
    onCrosshairSpreadChange,
    onSpottedEnemiesChange,
  ]);

  useEffect(() => {
    remotePlayersRef.current = {};
    allRemotePlusLocalPlayersRef.current = {};
    remoteVehiclesRef.current = {};
    remoteAircraftsRef.current = {};
    remoteDronesRef.current = {};
    remoteAc130Ref.current = null;
    remoteCombatQueueRef.current = [];
    remoteSoundQueueRef.current = [];
    remoteHitQueueRef.current = [];

    try {
      document.body.style.filter = 'none';
      document.body.style.backdropFilter = 'none';
      if (rendererRef.current) {
        rendererRef.current.domElement.style.filter = 'none';
        rendererRef.current.domElement.style.backdropFilter = 'none';
      }
      document
        .querySelectorAll<HTMLElement>('.death-overlay, .blur-effect, #death-screen')
        .forEach((el) => {
          el.style.display = 'none';
          el.style.opacity = '0';
          el.style.filter = 'none';
          el.style.backdropFilter = 'none';
        });
    } catch {
      // Ignore DOM cleanup errors
    }

    if (screenMode !== 'multiplayer-combat' || !mpRoomId || !localPlayerId) {
      roomSessionRef.current?.dispose();
      roomSessionRef.current = null;
      onRoomSessionReadyRef.current?.(null);
      return;
    }

    localKillsRef.current = 0;
    localDeathsRef.current = 0;
    localCapturesRef.current = 0;
    lastScoreboardSigRef.current = '';
    capturePointsRef.current = createInitialCapturePoints(getServerNowMs());
    const session = new MultiplayerRoomSession(mpRoomId, localPlayerId, {
      onPlayersChange: (players) => {
        remotePlayersRef.current = players;
        if (screenModeRef.current === 'multiplayer-combat') {
          aiBotSystemRef.current?.setActiveCount(
            Math.max(
              0,
              MULTIPLAYER_BOT_BACKFILL_TARGET - Object.keys(players).length
            )
          );
        }
      },
      onAllPlayersChange: (allPlayers) => {
        allRemotePlusLocalPlayersRef.current = allPlayers;
        onAllPlayersSnapshotRef.current?.(allPlayers);
        const remoteLocal = allPlayers[localPlayerId];
        if (remoteLocal?.team && remoteLocal.team !== mpTeamRef.current) {
          mpTeamRef.current = remoteLocal.team;
          onLocalTeamSyncRef.current?.(remoteLocal.team);
        }
        const entries = buildScoreboardEntries(allPlayers, localPlayerId);
        const sig = entries
          .map(
            (e) =>
              `${e.id}:${e.name}:${e.team}:${e.alive ? 1 : 0}:${e.kills}:${e.deaths}:${e.captures}:${e.score}:${e.pingMs ?? -1}:${e.weaponId}`
          )
          .join('|');
        if (sig !== lastScoreboardSigRef.current) {
          lastScoreboardSigRef.current = sig;
          onScoreboardChangeRef.current?.(entries);
        }
      },
      onCapturePointsChange: (points) => {
        capturePointsRef.current = points;
        onCapturePointsUpdateRef.current?.(points);
      },
      onMatchStateChange: (match) => {
        latestMatchStateRef.current = match;
        onMatchStateUpdateRef.current?.(match);
      },
      onGroundVehiclesChange: (vehicles) => {
        remoteVehiclesRef.current = vehicles;
      },
      onAircraftsChange: (aircrafts) => {
        remoteAircraftsRef.current = aircrafts;
      },
      onDronesChange: (drones) => {
        remoteDronesRef.current = drones;
      },
      onAc130Change: (ac130) => {
        remoteAc130Ref.current = ac130;
      },
      onCombatEvent: (ev) => {
        remoteCombatQueueRef.current.push(ev);
      },
      onSoundEvent: (ev) => {
        remoteSoundQueueRef.current.push(ev);
      },
      onLocalPlayerHit: (hit) => {
        remoteHitQueueRef.current.push(hit);
      },
      onKillFeedEvent: (ev) => {
        if (ev.killerId === localPlayerId && ev.victimId !== localPlayerId) {
          localKillsRef.current += 1;
          forceCustomizationSyncRef.current = true;
          onMpKillEarnedRef.current?.(ev);
        }
        onKillFeedEventRef.current?.(ev);
      },
    });
    roomSessionRef.current = session;
    onRoomSessionReadyRef.current?.(session);

    return () => {
      session.dispose();
      if (roomSessionRef.current === session) {
        roomSessionRef.current = null;
        onRoomSessionReadyRef.current?.(null);
      }
      remotePlayersRef.current = {};
      allRemotePlusLocalPlayersRef.current = {};
      remoteVehiclesRef.current = {};
      remoteAircraftsRef.current = {};
      remoteDronesRef.current = {};
      remoteAc130Ref.current = null;
      remoteCombatQueueRef.current = [];
      remoteSoundQueueRef.current = [];
      remoteHitQueueRef.current = [];
    };
  }, [screenMode, mpRoomId, localPlayerId]);

  useEffect(() => {
    onLoadingChangeRef.current = onLoadingChange;
  }, [onLoadingChange]);

  useEffect(() => {
    onLoadProgressRef.current = onLoadProgress;
  }, [onLoadProgress]);

  useEffect(() => {
    soundRef.current = soundEnabled;
    if (effectsReadyRef.current) {
      audioRef.current?.setEnabled(soundEnabled);
    }
  }, [soundEnabled]);

  useEffect(() => {
    volumeRef.current = masterVolume;
    audioRef.current?.setMasterVolume(masterVolume);
  }, [masterVolume]);

  useEffect(() => {
    sensitivityRef.current = lookSensitivity;
  }, [lookSensitivity]);

  useEffect(() => {
    cameraSensitivityRef.current = THREE.MathUtils.clamp(
      cameraSensitivity || 1.0,
      0.4,
      2.2
    );
  }, [cameraSensitivity]);

  useEffect(() => {
    const resolved: GraphicsSettingsConfig = graphicsSettings ?? {
      quality: graphicsQuality,
      fpsLimit: 60,
      shadowQuality: 'off',
      viewDistancePct: 80,
      fov: 90,
      postProcessing:
        graphicsQuality === 'low'
          ? 'low'
          : graphicsQuality === 'ultra'
            ? 'high'
            : 'medium',
      vsync: true,
    };
    graphicsRef.current = resolved.quality;
    graphicsSettingsRef.current = resolved;

    cameraManagerRef.current?.setUserFov(resolved.fov);

    const r = rendererRef.current;
    const sun = sunLightRef.current;
    const sc = sceneRef.current;
    if (!r || isSoftwareGlRef.current) return;

    const rawDpr = window.devicePixelRatio || 1;
    // Mobile-first game: always stay on the single-pass mobile DPR/pipeline budget
    const isMobileTouch = true;
    const vpW = Math.max(1, mountRef.current?.clientWidth || window.innerWidth);
    const vpH = Math.max(1, mountRef.current?.clientHeight || window.innerHeight);
    const targetDpr = Math.min(
      Math.min(rawDpr, 1.5),
      resolveOptimalPixelRatio({
        rawDpr: Math.min(rawDpr, 1.5),
        width: vpW,
        height: vpH,
        quality: resolved.quality,
        isMobileTouch,
      })
    );
    if (Math.abs(r.getPixelRatio() - targetDpr) > 0.01) {
      r.setPixelRatio(targetDpr);
    }
    cinematicPipelineRef.current?.setSize(vpW, vpH, targetDpr);
    cinematicPipelineRef.current?.setPostProcessing(resolved.postProcessing);

    r.shadowMap.enabled = false;
    r.shadowMap.autoUpdate = false;
    if (sun) {
      sun.castShadow = false;
      if (sun.shadow.map) {
        sun.shadow.map.dispose();
        sun.shadow.map = null;
      }
    }

    // Post-processing calibration (tone exposure & PBR environment sheen)
    const ppExposure =
      resolved.postProcessing === 'high'
        ? CLEAR_DAY_ATMOSPHERE.toneMappingExposure * 1.04
        : resolved.postProcessing === 'low'
          ? CLEAR_DAY_ATMOSPHERE.toneMappingExposure * 0.96
          : CLEAR_DAY_ATMOSPHERE.toneMappingExposure;
    r.toneMappingExposure = ppExposure;

    if (sc) {
      sc.environmentIntensity =
        resolved.postProcessing === 'high'
          ? 0.78
          : resolved.postProcessing === 'low'
            ? 0.48
            : 0.62;

      // View distance inversely scales exponential desert fog density
      if (sc.fog instanceof THREE.FogExp2) {
        const clampedPct = THREE.MathUtils.clamp(resolved.viewDistancePct, 40, 100);
        const fogScale = THREE.MathUtils.lerp(1.85, 0.72, (clampedPct - 40) / 60);
        sc.fog.density = CLEAR_DAY_ATMOSPHERE.fogDensity * fogScale;
      }
    }
  }, [graphicsQuality, graphicsSettings]);

  useEffect(() => {
    weaponIdRef.current = weaponId;
    forceCustomizationSyncRef.current = true;
  }, [weaponId]);

  useEffect(() => {
    camoRef.current = weaponCamo;
    opticRef.current = weaponOptic;
    weaponsRef.current?.setCustomization(weaponCamo, weaponOptic);
    forceCustomizationSyncRef.current = true;
  }, [weaponCamo, weaponOptic]);

  useEffect(() => {
    onLookStartRef.current = onLookStart;
  }, [onLookStart]);

  useEffect(() => {
    onHudUpdateRef.current = onHudUpdate;
  }, [onHudUpdate]);

  useEffect(() => {
    onWeaponUpdateRef.current = onWeaponUpdate;
  }, [onWeaponUpdate]);

  useEffect(() => {
    onWeaponIdChangeRef.current = onWeaponIdChange;
  }, [onWeaponIdChange]);

  useEffect(() => {
    onCrouchChangeRef.current = onCrouchChange;
  }, [onCrouchChange]);

  useEffect(() => {
    onProneChangeRef.current = onProneChange;
  }, [onProneChange]);

  useEffect(() => {
    onTargetHitRef.current = onTargetHit;
  }, [onTargetHit]);

  useEffect(() => {
    onAircraftHudUpdateRef.current = onAircraftHudUpdate;
  }, [onAircraftHudUpdate]);

  useEffect(() => {
    onJeepHudUpdateRef.current = onJeepHudUpdate;
  }, [onJeepHudUpdate]);

  useEffect(() => {
    onStaminaChangeRef.current = onStaminaChange;
  }, [onStaminaChange]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    onLoadingChangeRef.current?.(true);
    effectsReadyRef.current = false;
    const loadStartedAt = performance.now();

    let disposed = false;
    let initRafId = 0;
    let startLoopTimerId = 0;
    let effectsTimerId = 0;
    let frameId = 0;
    let respawnWatchdogId = 0;
    let teardownScene: (() => void) | null = null;

    let preloadTimeoutId = 0;

    const initializeScene = () => {
      if (disposed) return;
      try {
      onLoadProgressRef.current?.(6);
      void preloadAc130GlbTemplate().catch(() => false);
      void preloadVehicleGlbTemplates().catch(() => ({ abrams: false, humvee: false }));
      void preloadHostedAirAssets().catch(() => undefined);
      let soldierGlbPreloadDone = false;
      let loadingDismissed = false;
      let hasRenderedFirstFrame = false;
      const dismissLoadingAfterFirstRender = () => {
        if (!loadingDismissed && soldierGlbPreloadDone && hasRenderedFirstFrame) {
          loadingDismissed = true;
          onLoadProgressRef.current?.(100);
          onLoadingChangeRef.current?.(false);
        }
      };
      void preloadSoldierGlbTemplate()
        .catch(() => false)
        .finally(() => {
          soldierGlbPreloadDone = true;
          clearTimeout(preloadTimeoutId);
          if (!disposed) dismissLoadingAfterFirstRender();
        });
      preloadTimeoutId = window.setTimeout(() => {
        soldierGlbPreloadDone = true;
        if (!disposed) dismissLoadingAfterFirstRender();
      }, 6500);

      const isSoftwareGl = (() => {
        try {
          const probe = document.createElement('canvas').getContext('webgl2');
          if (!probe) return true;
          const ext = probe.getExtension('WEBGL_debug_renderer_info');
          const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
          const gpu = String(probe.getParameter(param));
          probe.getExtension('WEBGL_lose_context')?.loseContext();
          return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
        } catch {
          return false;
        }
      })();

      isSoftwareGlRef.current = isSoftwareGl;

      // Mobile-first game: disable desktop MSAA & multi-pass bloom across all devices/WebViews
      const isMobileTouch = true;

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl && !isMobileTouch,
        powerPreference: 'high-performance',
      });
      rendererRef.current = renderer;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = CLEAR_DAY_ATMOSPHERE.toneMappingExposure;
      const rawDpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const initDpr = resolveOptimalPixelRatio({
        rawDpr,
        width: Math.max(1, container.clientWidth),
        height: Math.max(1, container.clientHeight),
        quality: graphicsRef.current,
        isMobileTouch,
      });
      const computeSwPixelRatio = (w: number, h: number) =>
        w * Math.max(1, h) > 650_000 ? 0.65 : 0.85;
      const appliedInitDpr = isSoftwareGl
        ? computeSwPixelRatio(container.clientWidth, container.clientHeight)
        : initDpr;
      renderer.setPixelRatio(appliedInitDpr);
      renderer.setSize(container.clientWidth, container.clientHeight);
      renderer.shadowMap.enabled = false;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = false;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.touchAction = 'none';

      container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener(
      'webglcontextrestored',
      onContextRestored
    );

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRenderTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRenderTarget.texture;
    scene.environmentIntensity =
      graphicsSettingsRef.current.postProcessing === 'high'
        ? 0.78
        : graphicsSettingsRef.current.postProcessing === 'low'
          ? 0.48
          : 0.62;
    pmremGenerator.dispose();

    const hemiLight = new THREE.HemisphereLight(
      CLEAR_DAY_ATMOSPHERE.hemiSkyColor,
      CLEAR_DAY_ATMOSPHERE.hemiGroundColor,
      CLEAR_DAY_ATMOSPHERE.hemiIntensity
    );
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(
      _daySunCol,
      CLEAR_DAY_ATMOSPHERE.sunLightIntensity
    );
    sunLightRef.current = sunLight;
    sunLight.position.copy(_daySunPos);
    sunLight.target.position.set(0, 0, 0);
    sunLight.castShadow = false;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.04;
    scene.add(sunLight);
    scene.add(sunLight.target);

    // Single pooled dynamic PointLight for ~50ms muzzle flashes (zero extra draw calls)
    const muzzleFlashLight = new THREE.PointLight(0xffae42, 0, 18, 2);
    muzzleFlashLight.castShadow = false;
    scene.add(muzzleFlashLight);
    let muzzleFlashTimer = 0;
    let muzzleFlashPeakIntensity = 0;
    const triggerMuzzleFlashLight = (worldPos: THREE.Vector3, isHeavyCannon = false) => {
      muzzleFlashLight.position.copy(worldPos);
      muzzleFlashLight.distance = isHeavyCannon ? 34 : 15;
      muzzleFlashPeakIntensity = isHeavyCannon ? 14 : 6.5;
      muzzleFlashLight.intensity = muzzleFlashPeakIntensity;
      muzzleFlashTimer = isHeavyCannon ? 0.065 : 0.05;
    };

    const skyFillLight = new THREE.DirectionalLight(
      CLEAR_DAY_ATMOSPHERE.skyFillColor,
      CLEAR_DAY_ATMOSPHERE.skyFillIntensity
    );
    skyFillLight.position.set(
      CLEAR_DAY_ATMOSPHERE.skyFillPosition.x,
      CLEAR_DAY_ATMOSPHERE.skyFillPosition.y,
      CLEAR_DAY_ATMOSPHERE.skyFillPosition.z
    );
    skyFillLight.target.position.set(0, 0, 0);
    skyFillLight.castShadow = false;
    scene.add(skyFillLight);
    scene.add(skyFillLight.target);

    // Clear Blue Sky & Exponential Desert Heat-Haze Horizon Fog
    scene.background = _dayBgCol.clone();
    const initFogScale = THREE.MathUtils.lerp(
      1.85,
      0.72,
      (THREE.MathUtils.clamp(graphicsSettingsRef.current.viewDistancePct, 40, 100) - 40) / 60
    );
    scene.fog = new THREE.FogExp2(
      CLEAR_DAY_ATMOSPHERE.fogColor,
      CLEAR_DAY_ATMOSPHERE.fogDensity * initFogScale
    );
    renderer.toneMappingExposure =
      graphicsSettingsRef.current.postProcessing === 'high'
        ? CLEAR_DAY_ATMOSPHERE.toneMappingExposure * 1.04
        : graphicsSettingsRef.current.postProcessing === 'low'
          ? CLEAR_DAY_ATMOSPHERE.toneMappingExposure * 0.96
          : CLEAR_DAY_ATMOSPHERE.toneMappingExposure;
    onLoadProgressRef.current?.(16);

    // Clear Sunny Single SkySphere (radius 450 < camera.far 600) with Smooth Shader Gradient & Soft Embedded Clouds
    const skyGeo = new THREE.SphereGeometry(SKY_DOME_RADIUS_M, 40, 24);
    const skyUniforms = {
      uSunDir: { value: _daySunDir.clone() },
      uHorizonCol: { value: _dayFogCol.clone() },
      uMidSkyCol: { value: _dayMidSkyCol.clone() },
      uZenithCol: { value: _dayZenithCol.clone() },
      uTime: { value: 0 },
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uHorizonCol;
        uniform vec3 uMidSkyCol;
        uniform vec3 uZenithCol;
        uniform float uTime;
        varying vec3 vWorldDir;

        float cloudHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float cloudNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(cloudHash(i), cloudHash(i + vec2(1.0, 0.0)), u.x),
            mix(cloudHash(i + vec2(0.0, 1.0)), cloudHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, -0.05, 1.0);

          // Clear cloudless high-noon desert sky: pure vivid blue zenith blending into bright sunlit horizon
          float midBlend = smoothstep(0.0, 0.28, h);
          float zenithBlend = smoothstep(0.14, 0.84, h);
          vec3 skyCol = mix(uHorizonCol, uMidSkyCol, midBlend);
          skyCol = mix(skyCol, uZenithCol, zenithBlend);

          float aboveHorizon = smoothstep(0.0, 0.08, h);
          float sunDot = max(0.0, dot(dir, uSunDir));

          // Dusty Middle Eastern desert solar halo & warm horizon glare (Squad Fallujah/Mutaha mood)
          float sunHalo = pow(sunDot, 7.0) * 0.24 + pow(sunDot, 36.0) * 0.36;
          float sunCorona = pow(sunDot, 210.0) * 1.55;
          float sunDisc = smoothstep(0.9988, 0.99945, sunDot);

          skyCol += vec3(1.0, 0.92, 0.76) * sunHalo * aboveHorizon;
          skyCol += vec3(1.18, 1.03, 0.80) * sunCorona * aboveHorizon;
          skyCol += vec3(7.4, 6.5, 4.9) * sunDisc * aboveHorizon;

          gl_FragColor = vec4(skyCol, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    skyDome.frustumCulled = false;
    skyDome.renderOrder = -1;
    scene.add(skyDome);

    // Soldier Rig -> WeaponAimPivot -> (Camera + AK-47 + Soldier Over-Shoulder Body)
    const playerRig = new THREE.Group();
    scene.add(playerRig);

    const weaponAimPivot = new THREE.Group();
    playerRig.add(weaponAimPivot);

    // Independent PUBG 360° Free-Orbit Camera pivots (matches weaponAimPivot exactly during Aim/Fire)
    const cameraOrbitYaw = new THREE.Group();
    playerRig.add(cameraOrbitYaw);
    const cameraOrbitPitch = new THREE.Group();
    cameraOrbitYaw.add(cameraOrbitPitch);

    const cameraManager = createResponsiveCameraManager();
    cameraManager.setUserFov(graphicsSettingsRef.current.fov);
    cameraManagerRef.current = cameraManager;

    const camera = new THREE.PerspectiveCamera(
      65,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      MAIN_CAMERA_FAR_M
    );
    camera.rotation.order = 'YXZ';
    const audioListener = new THREE.AudioListener();
    camera.add(audioListener);
    cameraOrbitPitch.add(camera);

    // Dedicated cinematic overview camera when on the Main Start Screen
    const menuCamera = new THREE.PerspectiveCamera(
      52,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.2,
      4000
    );
    scene.add(menuCamera);
    cameraManager.refreshViewport(
      container.clientWidth,
      container.clientHeight,
      camera,
      menuCamera
    );

    const cinematicPipeline = createCinematicPipeline({
      renderer,
      scene,
      camera,
      width: Math.max(1, container.clientWidth),
      height: Math.max(1, container.clientHeight),
      dpr: appliedInitDpr,
      isMobileTouch,
      isSoftwareGl,
      initialPostProcessing: graphicsSettingsRef.current.postProcessing,
    });
    cinematicPipelineRef.current = cinematicPipeline;

    const _rightGripOffsetTmp = new THREE.Vector3();
    const _leftGripOffsetTmp = new THREE.Vector3();
    const weapons = createWeaponsViewmodel();
    weapons.setActiveWeapon(weaponIdRef.current);
    weapons.syncAmmoState(
      weaponIdRef.current,
      WEAPON_SPECS[weaponIdRef.current].maxAmmo
    );
    weapons.setCustomization(camoRef.current, opticRef.current);
    weapons.setBoneMounted(true);
    weaponsRef.current = weapons;
    scene.add(weapons.worldFxGroup);

    const soldier = createDualSoldierFullBodyModel('ukrainian');
    soldier.setUniformColor(uniformColorRef.current);
    soldier.setEquipment(hasArmorRef.current, hasBackpackRef.current);
    soldier.attachWeapon(
      weapons.root,
      weapons.getRightGripLocalOffset(_rightGripOffsetTmp),
      weapons.getLeftGripLocalOffset(_leftGripOffsetTmp),
      weapons.getActiveWeapon()
    );
    if (sciFiToolEquippedRef.current) {
      soldier.setSciFiTargetingToolEquipped(true);
    }
    if (handGripSocketTuningMapRef.current) {
      soldier.setHandGripSocketTuningMap(handGripSocketTuningMapRef.current, false);
    } else if (handGripSocketTuningRef.current) {
      soldier.setHandGripSocketTuning(handGripSocketTuningRef.current, false);
    }
    soldier.root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = false;
      m.receiveShadow = false;
    });
    soldierRef.current = soldier;
    playerRig.add(soldier.root);

    // 3D Parachute Canopy attached above soldier when ejecting mid-air
    const parachuteGroup = new THREE.Group();
    parachuteGroup.visible = false;
    const chuteCanopyGeo = new THREE.SphereGeometry(
      1.75,
      14,
      8,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.48
    );
    const chuteCanopyMat = new THREE.MeshLambertMaterial({
      color: 0x767f58,
      side: THREE.DoubleSide,
    });
    const chuteCanopy = new THREE.Mesh(chuteCanopyGeo, chuteCanopyMat);
    chuteCanopy.position.y = 1.95;
    chuteCanopy.castShadow = false;
    parachuteGroup.add(chuteCanopy);

    const riserLineGeo = new THREE.BufferGeometry();
    riserLineGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(
        new Float32Array([
          0, -0.3, 0, -1.4, 1.95, 0,
          0, -0.3, 0, 1.4, 1.95, 0,
          0, -0.3, 0, 0, 1.95, -1.4,
          0, -0.3, 0, 0, 1.95, 1.4,
        ]),
        3
      )
    );
    const riserMat = new THREE.LineBasicMaterial({ color: 0x262626 });
    const riserLines = new THREE.LineSegments(riserLineGeo, riserMat);
    parachuteGroup.add(riserLines);
    playerRig.add(parachuteGroup);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const textures = createProceduralTextures(maxAniso, { lowEnd: isSoftwareGl });
    onLoadProgressRef.current?.(32);
    const terrain = createTerrainMesh(textures);
    scene.add(terrain);
    onLoadProgressRef.current?.(46);

    const campEnv = buildCampFenceEnvironment(textures);
    campEnv.update(0, -6, 28, 0, 0);
    scene.add(campEnv.root);
    onLoadProgressRef.current?.(68);
    const dynamicVehicleBoxes: SolidBox3D[] = [
      ...campEnv.aircrafts.map((a) => a.colliderBox),
      ...campEnv.groundVehicles.map((v) => v.colliderBox),
    ];

    // 3D Capture Zone Beacons (A, B, C) visible in multiplayer-combat
    const capBeaconsGroup = new THREE.Group();
    capBeaconsGroup.visible = false;
    scene.add(capBeaconsGroup);
    const CAPTURE_VISUAL_RING_RADIUS_M = 14;
    const capRingGeo = new THREE.RingGeometry(
      CAPTURE_VISUAL_RING_RADIUS_M - 0.85,
      CAPTURE_VISUAL_RING_RADIUS_M,
      56
    );
    capRingGeo.rotateX(-Math.PI / 2);
    const capFillGeo = new THREE.RingGeometry(0.45, CAPTURE_VISUAL_RING_RADIUS_M - 0.85, 56);
    capFillGeo.rotateX(-Math.PI / 2);
    const capPedestalGeo = new THREE.CylinderGeometry(0.55, 0.78, 0.5, 12);
    const capPoleGeo = new THREE.CylinderGeometry(0.14, 0.2, 14.0, 10);
    const capOrbGeo = new THREE.SphereGeometry(0.82, 14, 10);
    const capPoleMat = new THREE.MeshLambertMaterial({ color: 0xd6d3d1 });
    const capBeaconEntries: Record<
      CapturePointId,
      {
        ringMat: THREE.MeshBasicMaterial;
        fillMat: THREE.MeshBasicMaterial;
        orbMat: THREE.MeshBasicMaterial;
        flagMat: THREE.MeshBasicMaterial;
        flagGeo: THREE.PlaneGeometry;
        fillMesh: THREE.Mesh;
        orbMesh: THREE.Mesh;
        flagMesh: THREE.Mesh;
        markerWorldPos: THREE.Vector3;
        groundPos: THREE.Vector3;
      }
    > = {} as Record<
      CapturePointId,
      {
        ringMat: THREE.MeshBasicMaterial;
        fillMat: THREE.MeshBasicMaterial;
        orbMat: THREE.MeshBasicMaterial;
        flagMat: THREE.MeshBasicMaterial;
        flagGeo: THREE.PlaneGeometry;
        fillMesh: THREE.Mesh;
        orbMesh: THREE.Mesh;
        flagMesh: THREE.Mesh;
        markerWorldPos: THREE.Vector3;
        groundPos: THREE.Vector3;
      }
    >;
    for (const cid of CAPTURE_POINT_IDS) {
      const node = TACTICAL_MAP_NODES[cid];
      const gy = driveableHeightAt(node.x, node.z);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const fillMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const orbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const flagMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
      });
      const flagGeo = new THREE.PlaneGeometry(4.8, 2.5, 10, 4);
      flagGeo.translate(2.4, 0, 0);

      const zoneGroup = new THREE.Group();
      zoneGroup.position.set(node.x, gy, node.z);

      const ringMesh = new THREE.Mesh(capRingGeo, ringMat);
      ringMesh.position.y = 0.24;
      zoneGroup.add(ringMesh);

      const fillMesh = new THREE.Mesh(capFillGeo, fillMat);
      fillMesh.position.y = 0.18;
      fillMesh.scale.set(0.08, 1, 0.08);
      zoneGroup.add(fillMesh);

      const pedestalMesh = new THREE.Mesh(capPedestalGeo, capPoleMat);
      pedestalMesh.position.y = 0.25;
      zoneGroup.add(pedestalMesh);

      const poleMesh = new THREE.Mesh(capPoleGeo, capPoleMat);
      poleMesh.position.y = 7.0;
      zoneGroup.add(poleMesh);

      const orbMesh = new THREE.Mesh(capOrbGeo, orbMat);
      orbMesh.position.y = 14.3;
      zoneGroup.add(orbMesh);

      const flagMesh = new THREE.Mesh(flagGeo, flagMat);
      flagMesh.position.set(0.12, 12.15, 0);
      zoneGroup.add(flagMesh);

      capBeaconsGroup.add(zoneGroup);
      capBeaconEntries[cid] = {
        ringMat,
        fillMat,
        orbMat,
        flagMat,
        flagGeo,
        fillMesh,
        orbMesh,
        flagMesh,
        markerWorldPos: new THREE.Vector3(node.x, gy + 14.0, node.z),
        groundPos: new THREE.Vector3(node.x, gy, node.z),
      };
    }
    let captureStepTimer = 0;
    let blueHoldAccum = 0;
    let redHoldAccum = 0;
    let trackedScoreRound = 1;
    let lastSyncedBlueScore = -1;
    let lastSyncedRedScore = -1;

    const capMarkerDomCache: Record<
      CapturePointId,
      { visible: boolean; left: string; top: string; opacity: string; color: string; text: string }
    > = {
      A: { visible: false, left: '', top: '', opacity: '', color: '', text: '' },
      B: { visible: false, left: '', top: '', opacity: '', color: '', text: '' },
      C: { visible: false, left: '', top: '', opacity: '', color: '', text: '' },
    };

    const hideCaptureScreenMarkers = () => {
      for (const cid of CAPTURE_POINT_IDS) {
        if (!capMarkerDomCache[cid].visible) continue;
        capMarkerDomCache[cid].visible = false;
        const el = capMarkerElsRef.current[cid];
        if (el) el.style.display = 'none';
      }
    };

    let capMarkerAccum = 0;
    const updateCaptureScreenMarkers = (dt = 0.034) => {
      const visible =
        screenModeRef.current === 'multiplayer-combat' &&
        mpDeployedRef.current &&
        !mpMatchFrozenRef.current;
      if (!visible) {
        hideCaptureScreenMarkers();
        capMarkerAccum = 0;
        return;
      }
      capMarkerAccum += dt;
      if (capMarkerAccum < 0.033) return;
      capMarkerAccum = 0;
      camera.getWorldPosition(_capCamPos);
      const cpMap = capturePointsRef.current;
      for (const cid of CAPTURE_POINT_IDS) {
        const el = capMarkerElsRef.current[cid];
        const distEl = capMarkerTextElsRef.current[cid];
        const letterEl = capMarkerDotElsRef.current[cid];
        const entry = capBeaconEntries[cid];
        const st = cpMap[cid];
        if (!el || !distEl || !letterEl || !entry || !st) continue;

        const distM = Math.max(0, Math.round(playerPos.distanceTo(entry.groundPos)));
        _capCamSpace.copy(entry.markerWorldPos).applyMatrix4(camera.matrixWorldInverse);

        let sx = 50;
        let sy = 50;
        if (_capCamSpace.z < -0.15) {
          _capProj.copy(entry.markerWorldPos).project(camera);
          const rawX = (_capProj.x * 0.5 + 0.5) * 100;
          const rawY = (-_capProj.y * 0.5 + 0.5) * 100;
          sx = THREE.MathUtils.clamp(rawX, 5, 95);
          sy = THREE.MathUtils.clamp(rawY, 11, 86);
        } else {
          const nx = _capCamSpace.x;
          sx = THREE.MathUtils.clamp(50 + (nx / (Math.abs(nx) + 0.35)) * 44, 6, 94);
          sy = 86;
        }

        // Smooth fade from 0.72 down to 0.35 when crossing near the center crosshair
        const crossDist = _capCamSpace.z < -0.15 ? Math.hypot(sx - 50, sy - 50) : 99;
        const nearCrossFactor = crossDist < 14 ? 1 - crossDist / 14 : 0;
        const opacityNum = 0.72 - nearCrossFactor * (0.72 - 0.35);

        const colorHex = st.contested
          ? '#FBBF24'
          : st.owner === 'blue'
            ? '#3B82F6'
            : st.owner === 'red'
              ? '#EF4444'
              : st.capturingTeam === 'blue'
                ? '#60A5FA'
                : st.capturingTeam === 'red'
                  ? '#F87171'
                  : '#FFFFFF';

        const cache = capMarkerDomCache[cid];
        const leftStr = `${sx.toFixed(1)}%`;
        const topStr = `${sy.toFixed(1)}%`;
        const opacityStr = opacityNum.toFixed(2);
        const textStr = `${distM}m`;

        if (!cache.visible) {
          el.style.display = 'flex';
          cache.visible = true;
        }
        if (cache.left !== leftStr) {
          el.style.left = leftStr;
          cache.left = leftStr;
        }
        if (cache.top !== topStr) {
          el.style.top = topStr;
          cache.top = topStr;
        }
        if (cache.opacity !== opacityStr) {
          el.style.opacity = opacityStr;
          cache.opacity = opacityStr;
        }
        if (cache.color !== colorHex) {
          el.style.borderColor = colorHex;
          letterEl.style.color = colorHex;
          cache.color = colorHex;
        }
        if (cache.text !== textStr) {
          distEl.textContent = textStr;
          cache.text = textStr;
        }
      }
    };

    const surfaceEffects = createSurfaceEffectsSystem(textures);
    scene.add(surfaceEffects.root);

    const trainingTargets = createTrainingTargetSystem();
    trainingTargets.setActive(screenModeRef.current === 'training');
    targetsRef.current = trainingTargets;
    scene.add(trainingTargets.root);

    type JokrLockCandidate = { kind: 'ground' | 'aircraft' | 'ac130'; index: number; label: string };
    const _fastRayHitRes: { distance: number; jokrTarget: JokrLockCandidate | null } = {
      distance: 0,
      jokrTarget: null,
    };

    for (let i = 0; i < campEnv.groundVehicles.length; i++) {
      const gv = campEnv.groundVehicles[i];
      gv.root.userData.jokrTarget = {
        kind: 'ground' as const,
        index: i,
        label:
          gv.kind === 'tank'
            ? 'دبابة M1 Abrams'
            : gv.kind === 'tanker'
              ? 'صهريج وقود'
              : gv.kind === 'cargo'
                ? 'شاحنة إمداد'
                : 'مدرعة Humvee',
      };
    }
    for (let i = 0; i < campEnv.aircrafts.length; i++) {
      campEnv.aircrafts[i].root.userData.jokrTarget = {
        kind: 'aircraft' as const,
        index: i,
        label: 'مقاتلة F-16 Falcon',
      };
    }

    const raycastWorldFast = (
      origin: THREE.Vector3,
      dir: THREE.Vector3,
      minClearance: number,
      maxDist: number,
      includeTerrain: boolean,
      includeTrainingPlates: boolean,
      outPoint: THREE.Vector3
    ): { distance: number; jokrTarget: JokrLockCandidate | null } | null => {
      let closestDist = Infinity;
      let closestJokr: JokrLockCandidate | null = null;

      // 1. Static buildings/walls/bridges via 60m spatial hash corridor chunks (zero triangle traversal)
      const CHUNK_LEN = 70;
      for (let t0 = minClearance; t0 < maxDist; t0 += CHUNK_LEN) {
        if (closestDist <= t0) break;
        const t1 = Math.min(maxDist, t0 + CHUNK_LEN);
        const tMid = (t0 + t1) * 0.5;
        const boxes = campEnv.spatialGrid.queryBulletBoxes(
          origin.x + dir.x * tMid,
          origin.z + dir.z * tMid,
          46
        );
        const cap = Math.min(maxDist, closestDist);
        for (let i = 0; i < boxes.length; i++) {
          const d = rayIntersectsSolidBox(origin, dir, cap, boxes[i]);
          if (d !== null && d >= minClearance && d < closestDist) {
            closestDist = d;
          }
        }
      }

      // 2. Dynamic ground vehicles, aircraft, and AC-130 OBBs
      for (let i = 0; i < campEnv.groundVehicles.length; i++) {
        const gv = campEnv.groundVehicles[i];
        if (!gv.root.visible || localVehicleDestroyed[i]) continue;
        const d = rayIntersectsSolidBox(origin, dir, Math.min(maxDist, closestDist), gv.colliderBox);
        if (d !== null && d >= minClearance && d < closestDist) {
          closestDist = d;
          closestJokr = (gv.root.userData.jokrTarget as JokrLockCandidate) ?? null;
        }
      }
      for (let i = 0; i < campEnv.aircrafts.length; i++) {
        const ac = campEnv.aircrafts[i];
        if (!ac.root.visible || localAircraftDestroyed[i]) continue;
        const d = rayIntersectsSolidBox(origin, dir, Math.min(maxDist, closestDist), ac.colliderBox);
        if (d !== null && d >= minClearance && d < closestDist) {
          closestDist = d;
          closestJokr = (ac.root.userData.jokrTarget as JokrLockCandidate) ?? null;
        }
      }
      if (ac130Airborne.root.visible) {
        const d = rayIntersectsSolidBox(
          origin,
          dir,
          Math.min(maxDist, closestDist),
          ac130Airborne.colliderBox
        );
        if (d !== null && d >= minClearance && d < closestDist) {
          closestDist = d;
          closestJokr = (ac130Airborne.root.userData.jokrTarget as JokrLockCandidate) ?? null;
        }
      }

      // 3. Training range steel plates (few tiny flat boxes, only checked when in training mode)
      if (
        includeTrainingPlates &&
        screenModeRef.current === 'training' &&
        trainingTargets.plateMeshes.length > 0
      ) {
        _raycaster.ray.origin.copy(origin);
        _raycaster.ray.direction.copy(dir);
        _raycaster.far = Math.min(maxDist, closestDist);
        const plateHits = _raycaster.intersectObjects(trainingTargets.plateMeshes, false);
        for (let i = 0; i < plateHits.length; i++) {
          const h = plateHits[i];
          if (h.distance >= minClearance && h.distance < closestDist) {
            closestDist = h.distance;
            closestJokr = null;
            break;
          }
        }
      }

      // 4. Analytic terrain + bridge deck heightmap raymarch (zero 100k-tri mesh intersection)
      if (includeTerrain && dir.y < 0.08) {
        const maxTerrainCheck = Math.min(closestDist, Math.min(maxDist, 320));
        if (maxTerrainCheck > minClearance) {
          const steps = 22;
          const stepLen = (maxTerrainCheck - minClearance) / steps;
          let prevT = minClearance;
          for (let s = 1; s <= steps; s++) {
            const t = minClearance + stepLen * s;
            const rx = origin.x + dir.x * t;
            const ry = origin.y + dir.y * t;
            const rz = origin.z + dir.z * t;
            if (ry <= driveableHeightAt(rx, rz)) {
              let lo = prevT;
              let hi = t;
              for (let b = 0; b < 4; b++) {
                const mid = (lo + hi) * 0.5;
                if (
                  origin.y + dir.y * mid <=
                  driveableHeightAt(origin.x + dir.x * mid, origin.z + dir.z * mid)
                ) {
                  hi = mid;
                } else {
                  lo = mid;
                }
              }
              if (hi < closestDist) {
                closestDist = hi;
                closestJokr = null;
              }
              break;
            }
            prevT = t;
          }
        }
      }

      if (closestDist >= Infinity) return null;
      outPoint.copy(origin).addScaledVector(dir, closestDist);
      _fastRayHitRes.distance = closestDist;
      _fastRayHitRes.jokrTarget = closestJokr;
      return _fastRayHitRes;
    };

    const ballistics = createBallisticSystem(
      textures.dustSprite,
      campEnv.bulletBoxes,
      trainingTargets,
      campEnv.spatialGrid
    );
    scene.add(ballistics.root);

    const debrisPhysics = createDebrisPhysicsSystem();
    scene.add(debrisPhysics.root);
    const vehicleExplosions = createVehicleExplosionPool();
    scene.add(vehicleExplosions.root);
    onLoadProgressRef.current?.(82);

    const boxToVehicleMap = new Map<
      SolidBox3D,
      { kind: 'ground' | 'aircraft'; index: number }
    >();
    for (let i = 0; i < campEnv.groundVehicles.length; i++) {
      boxToVehicleMap.set(campEnv.groundVehicles[i].colliderBox, {
        kind: 'ground',
        index: i,
      });
    }
    for (let i = 0; i < campEnv.aircrafts.length; i++) {
      boxToVehicleMap.set(campEnv.aircrafts[i].colliderBox, {
        kind: 'aircraft',
        index: i,
      });
    }

    // Spatial 3D Audio Engine attached to camera AudioListener; graph creation stays deferred until 1s after frame stabilization
    const audio = new FootstepAudio(audioListener, scene);
    audioRef.current = audio;

    const aiBotSystem = createAiBotSystem(scene, {
      spatialGrid: campEnv.spatialGrid,
      ballistics,
      resolveSegmentCollision,
      resolveBoxCollision2D,
      rayIntersectsSolidBox,
      applyThermalRootHighlight: (root, enabled) =>
        applyThermalRootHighlight(root, enabled),
      onBotFireAudio: (botWeaponId, pos) => {
        if (!effectsReady) return;
        camera.updateMatrixWorld();
        camera.getWorldPosition(_camAudioWorld);
        const dist = pos.distanceTo(_camAudioWorld);
        if (dist <= 180) {
          audio.playUnifiedGunshot(botWeaponId, {
            distanceMeters: dist,
            isRemote: true,
            pos: { x: pos.x, y: pos.y, z: pos.z },
          });
        }
      },
      onBotKilled: (_botId, hitZone) => {
        audio.playTargetHit(hitZone === 'head');
        onTargetHitRef.current?.(hitZone === 'head' ? 50 : 25, hitZone === 'head');
      },
    });
    aiBotSystemRef.current = aiBotSystem;
    aiBotSystem.setActiveCount(
      screenModeRef.current === 'training'
        ? TRAINING_AI_BOT_COUNT
        : screenModeRef.current === 'multiplayer-combat'
          ? MULTIPLAYER_BOT_BACKFILL_TARGET
          : 0
    );

    // Pre-compile all materials & shaders ONCE during loading screen
    scene.updateMatrixWorld(true);
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
      renderer.compile(scene, menuCamera);
    }
    renderer.shadowMap.autoUpdate = false;
    onLoadProgressRef.current?.(94);
    cinematicPipeline.render(scene, menuCamera, {
      exposure: renderer.toneMappingExposure,
      timeSec: 0,
      bypassPostFx: isSoftwareGl,
    });
    hasRenderedFirstFrame = true;
    dismissLoadingAfterFirstRender();

    const eyeHeight = 1.72;
    soldier.root.position.set(0, -eyeHeight, 0);
    const playerRadius = 0.35;
    const playerPos = new THREE.Vector3(
      -165,
      driveableHeightAt(-165, 0) + eyeHeight,
      0
    );
    let velocityX = 0;
    let velocityZ = 0;
    let velocityY = 0;
    let isGrounded = true;
    let isJumpAirborne = false;
    let parachuteActive = false;
    let ac130AudioActiveNow = false;
    let ac130ExitedSilenceAudio = false;
    let activeVehicleThrottle = 0;
    let oobTimer = 0;
    let lastOobEmittedActive = false;
    let lastOobEmittedSec = 10;
    let lastCrosshairSpreadPx = -1;
    let crosshairFireBloom = 0;

    // Active F-16 Fighter flight & guided missile lock-on state
    let activeAircraft: P40AircraftInstance | null = null;
    let flightCameraMode: AircraftCameraMode = 'cockpit';
    let gearRequestedDown = true;
    let lastNearAircraftIndex: number | null = null;
    const chaseCamCurrentPos = new THREE.Vector3();
    let aircraftMissileType: AircraftMissileType = 'aim9x';
    const F16_MAX_LOCK_RANGE = 180;
    const F16_MAX_LOCK_RANGE_SQ = F16_MAX_LOCK_RANGE * F16_MAX_LOCK_RANGE; // 32400
    const F16_MIN_LOCK_RANGE_SQ = 15 * 15; // 225
    const F16_MIN_LOCK_DOT = 0.9; // 25-degree forward cone
    const F16_LOCK_SCAN_INTERVAL = 0.2; // 5Hz zero-lag scan
    let aircraftLockTarget: {
      kind: 'aircraft' | 'ground' | 'ac130';
      index: number;
      label: string;
    } | null = null;
    let aircraftSecondaryTargetObj: {
      kind: 'aircraft' | 'ground' | 'ac130';
      index: number;
      label: string;
    } | null = null;
    const _acCand1 = {
      valid: false,
      kind: 'aircraft' as 'aircraft' | 'ground' | 'ac130',
      index: -1,
      label: '',
      distSq: Infinity,
    };
    const _acCand2 = {
      valid: false,
      kind: 'aircraft' as 'aircraft' | 'ground' | 'ac130',
      index: -1,
      label: '',
      distSq: Infinity,
    };
    const aircraftSecondaryHudState: AircraftSecondaryTarget = {
      visible: false,
      screenX: 50,
      screenY: 50,
      label: '',
    };
    let aircraftLockScanAccum = F16_LOCK_SCAN_INTERVAL;
    let aircraftLockTimer = 0;
    let aircraftLocked = false;
    let aircraftTargetInView = false;
    let aircraftTargetScreenX = 50;
    let aircraftTargetScreenY = 50;
    const _acForwardVec = new THREE.Vector3();
    const _acToTargetVec = new THREE.Vector3();
    const _acTargetPos = new THREE.Vector3();
    const _acProjVec = new THREE.Vector3();
    const _acRadarBlips: Array<{ dx: number; dz: number; isAir: boolean }> = [];
    const resetAircraftLockState = (silenceAudio = true) => {
      aircraftLockTarget = null;
      aircraftSecondaryTargetObj = null;
      aircraftSecondaryHudState.visible = false;
      aircraftSecondaryHudState.screenX = 50;
      aircraftSecondaryHudState.screenY = 50;
      aircraftSecondaryHudState.label = '';
      aircraftLockScanAccum = F16_LOCK_SCAN_INTERVAL;
      aircraftLockTimer = 0;
      aircraftLocked = false;
      aircraftTargetInView = false;
      aircraftTargetScreenX = 50;
      aircraftTargetScreenY = 50;
      if (silenceAudio) audio.updateAircraftLockTone('none');
    };

    // Active WWII Ground Vehicle driving state (Jeeps, Tanks, Fuel Tankers, Cargo Trucks)
    let activeVehicle: GroundVehicleInstance | null = null;
    let jeepCameraMode: JeepCameraMode = 'driver';
    let tankThermal = false;
    let lastNearJeepIndex: number | null = null;
    let jeepAimYawOffset = 0;
    let jeepAimPitch = 0.02;
    let cockpitLookYaw = 0;
    let cockpitLookPitch = 0;
    const _vehicleLookQuat = new THREE.Quaternion();
    const _vehicleLookEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    let jeepHornVisualTimer = 0;
    const jeepTrackAccum = campEnv.groundVehicles.map(() => 0);
    const aircraftTrackAccum = campEnv.aircrafts.map(() => 0);
    const jeepSmokeCooldown = campEnv.groundVehicles.map(() => 0);
    const jeepSmokeActive = campEnv.groundVehicles.map(() => 0);
    let prevJeepMissileWarn = false;
    let prevAircraftMissileWarn = false;

    let targetYaw = 0;
    let targetPitch = 0;
    let currentYaw = targetYaw;
    let currentPitch = targetPitch;
    let soldierBodyYaw = currentYaw;
    let moveRefYaw = currentYaw;
    let freeOrbitActive = false;
    let orbitCenterBlend = 0;
    let wasRightDragging = false;
    let dragStartJoyX = 0;
    let dragStartJoyY = 0;
    let prevYaw = soldierBodyYaw;
    let yawInertia = 0;
    let pitchInertia = 0;
    let aimBlend = 0;
    let sprintFovBlend = 0;
    let crouchBlend = 0;
    let proneBlend = 0;
    let combatStanceBlend = 0;
    let leanBlend = 0;
    let barrelHeat = 0;
    let barrelSmokeTimer = 0;
    let isIndoorsNow = false;
    let prevHealthHeartbeatActive = false;
    let cameraRecoilPitch = 0;
    let cameraRecoilYaw = 0;
    let smoothCamDistScale = 1;
    let aimAssistSlowdown = 1;
    let aimAssistLockedNow = false;
    let lastVehicleLookAtMs = 0;
    let soldierStamina = 1;
    let sunGlareSmooth = 0;
    let lastCanvasW = container.clientWidth;
    let lastCanvasH = Math.max(1, container.clientHeight);
    let lastCanvasDpr = renderer.getPixelRatio();
    let lastRadarSpotsSig = '';
    const _autoFireDir = new THREE.Vector3();
    const _assistCamPos = new THREE.Vector3();
    const _assistCamFwd = new THREE.Vector3();
    const _assistToTarget = new THREE.Vector3();
    const _dmgFwd = new THREE.Vector3();
    const _frameCrosshairTarget = new THREE.Vector3();
    let hasFrameCrosshairTarget = false;
    let hasFrameWorldHit = false;
    let frameWorldHitDist = Infinity;

    // Exclusive shoulder-mounted American AT4 launcher weapon state (Javelin shoulder-hold IK)
    let activeWeapon: WeaponId = 'ak47';
    let lastWeaponVisualRevision = weapons.getVisualRevision();
    const ammoByWeapon = (Object.keys(WEAPON_SPECS) as WeaponId[]).reduce<Record<WeaponId, number>>(
      (acc, id) => {
        acc[id] = WEAPON_SPECS[id].maxAmmo;
        return acc;
      },
      {} as Record<WeaponId, number>
    );
    let jokrLockTarget: { kind: 'ground' | 'aircraft' | 'ac130'; index: number; label: string } | null = null;
    let jokrLockTimer = 0;
    let jokrLocked = false;
    let jokrBeepAccum = 0;
    let jokrStatus: JokrLockStatus = 'idle';
    let prevJokrEmittedStatus: JokrLockStatus = 'idle';
    let jokrDistM = 0;
    let jokrScopeWasActive = false;
    let jokrHudEmitTimer = 0;

    // 3-Drone Delta-Wing FPV Launcher & Mobile Drone Truck Runtime State
    const flyingDrone = createFlyingDroneModel();
    flyingDrone.root.visible = false;
    scene.add(flyingDrone.root);
    let dronePhase: DroneFpvPhase = 'idle';
    let dronePhaseTimer = 0;
    let dronePos = new THREE.Vector3();
    let droneVel = new THREE.Vector3();
    const droneOriginPos = new THREE.Vector3();
    let droneBatterySec = 90;
    let droneSpottedEnemies: SpottedEnemyBlip[] = [];
    let droneSpotEmitTimer = 0;
    const _droneFwdVec = new THREE.Vector3();
    const _droneToEnemyVec = new THREE.Vector3();
    let droneYaw = 0;
    let dronePitch = 0.42;
    let droneRoll = 0;
    let droneHudEmitTimer = 0;
    let droneNearLauncher = false;
    let droneLaunchCamAnchor = new THREE.Vector3();
    let lastDroneTruck: GroundVehicleInstance | null = null;
    let droneTruckCooldown = 0;
    let droneLaunchedFromTruck = false;
    let droneThermal = false;
    let droneThirdPerson = false;
    let droneExplodeWatchTimer = 0;
    let droneZoom: 1 | 2 | 3 = 1;
    let activeDroneId = '';
    const _droneChaseOffsetTmp = new THREE.Vector3();
    const _droneLookTargetTmp = new THREE.Vector3();
    const _droneCamEulerTmp = new THREE.Euler(0, 0, 0, 'YXZ');
    const _droneCamQuatTmp = new THREE.Quaternion();
    let shahedFlight: ShahedFlightState | null = null;
    let droneSwipeTurnVel = 0;
    let droneSwipePitchVel = 0;

    interface ActiveDivingDrone {
      active: boolean;
      id: string;
      pos: THREE.Vector3;
      target: THREE.Vector3;
      vel: THREE.Vector3;
      mesh: ReturnType<typeof createFlyingDroneModel>;
      age: number;
    }
    const MAX_DIVING_DRONES = 6;
    const divingDrones: ActiveDivingDrone[] = [];
    let divingDroneCursor = 0;
    for (let i = 0; i < MAX_DIVING_DRONES; i++) {
      const diveMesh = createFlyingDroneModel();
      diveMesh.root.visible = false;
      scene.add(diveMesh.root);
      divingDrones.push({
        active: false,
        id: '',
        pos: new THREE.Vector3(),
        target: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        mesh: diveMesh,
        age: 0,
      });
    }

    interface RemoteDroneActor {
      id: string;
      mesh: ReturnType<typeof createFlyingDroneModel>;
      pos: THREE.Vector3;
      targetPos: THREE.Vector3;
      yaw: number;
      targetYaw: number;
      pitch: number;
      targetPitch: number;
      roll: number;
      targetRoll: number;
    }
    const remoteDronesMap = new Map<string, RemoteDroneActor>();

    // AC-130 Heavy Gunship Airborne Instance & State (Mission-based 40s orbit + AA defense + Smart AI)
    const ac130Airborne = createAc130Gunship({
      position: new THREE.Vector3(148, 115, 0),
      yaw: 0,
      isAirborne: true,
    });
    ac130Airborne.root.visible = false;
    ac130Airborne.root.userData.jokrTarget = {
      kind: 'ac130' as const,
      index: 0,
      label: 'طائرة AC-130 Spooky',
    };
    scene.add(ac130Airborne.root);

    const AC130_ORBIT_RADIUS = 195;
    const AC130_ORBIT_ALT = 115;
    const AC130_MISSION_DURATION_SEC = 40;
    const AC130_40MM_MAG_SIZE = 10;
    const AC130_40MM_FIRE_INTERVAL = 0.38;
    const AC130_40MM_RELOAD_SECS = 1.8;
    const AC130_105MM_RELOAD_SECS = 3.5;
    const AC130_25MM_FIRE_INTERVAL = 0.085;
    const AC130_25MM_HEAT_RATE = 0.2; // 5.0s continuous fire to full overheat
    const AC130_25MM_COOL_RATE = 0.28;
    const AC130_WEAPON_FOV: Record<Ac130WeaponId, number> = {
      '105mm': 50,
      '40mm': 32,
      '25mm': 18,
    };

    let ac130Mode: 'parked' | 'orbit' | 'ai_support' | 'exiting' | 'downed' = 'parked';
    let ac130OwnerId: string | null = null;
    let ac130PlayerActive = false;
    let ac130OrbitAngle = 0;
    let ac130AimYaw = Math.PI * 0.5;
    let ac130AimPitch = -0.68;
    let ac130Weapon: Ac130WeaponId = '105mm';
    let ac130Thermal = false;
    let ac130TimeLeft = 0;
    let ac130ExitTimer = 0;
    let ac130DownedTimer = 0;
    let ac130HitsTaken = 0;
    let ac130FlaresUsed = false;
    let ac130IncomingAlert = false;
    let ac130IncomingBeepTimer = 0;
    let ac130HitMarkerNonce = 0;
    let ac130Ammo40mm = AC130_40MM_MAG_SIZE;
    let ac130Reload40mmLeft = 0;
    let ac130Reload105mmLeft = 0;
    let ac130FireCooldown25 = 0;
    let ac130FireCooldown40 = 0;
    let ac130Heat25mm = 0;
    let ac130Overheated25mm = false;
    let ac130AiFireTimer = 0;
    let ac130NearTerminal = false;
    let ac130LockedByOther = false;
    let ac130HudEmitTimer = 0;
    let ac130ShellWhistleAtMs = 0;
    const ac130SavedReturnPos = new THREE.Vector3(
      -20.0,
      driveableHeightAt(-20.0, 412.0) + eyeHeight,
      412.0
    );
    let ac130SavedReturnYaw = 0;

    // Pooled Allied IR Strobe Beacons (visible blinking double-flash beacons in Thermal view)
    const MAX_IR_STROBES = 12;
    const irStrobeGeo = new THREE.SphereGeometry(0.42, 8, 6);
    const irStrobeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const irStrobeInst = new THREE.InstancedMesh(
      irStrobeGeo,
      irStrobeMat,
      MAX_IR_STROBES
    );
    irStrobeInst.castShadow = false;
    irStrobeInst.receiveShadow = false;
    irStrobeInst.frustumCulled = false;
    irStrobeInst.visible = false;
    for (let i = 0; i < MAX_IR_STROBES; i++) {
      irStrobeInst.setMatrixAt(i, _zeroMatrix4);
    }
    irStrobeInst.instanceMatrix.needsUpdate = true;
    scene.add(irStrobeInst);

    const handleAc130ShellWhistle = (
      distanceMeters: number,
      weapon: '25mm' | '40mm' | '105mm'
    ) => {
      if (ac130PlayerActive) return;
      const now = performance.now();
      if (now - ac130ShellWhistleAtMs < 320) return;
      ac130ShellWhistleAtMs = now;
      audio.playAc130ShellWhistle(distanceMeters, weapon);
    };

    // GPU-friendly White-Hot Thermal Vision (cold dark slate terrain/sky/buildings, hot targets glow #FFFFFF)
    let flirThermalActive = false;
    type ThermalMatBackupEntry = {
      color?: THREE.Color;
      emissive?: THREE.Color;
      emissiveIntensity?: number;
      toneMapped: boolean;
    };
    const thermalMatBackup = new Map<THREE.Material, ThermalMatBackupEntry>();
    let thermalEnvBackup: {
      bgHex: number | null;
      fogHex: number | null;
      fogDensity: number;
      horizonHex: number;
      midHex: number;
      zenithHex: number;
      hemiInt: number;
      sunInt: number;
      fillInt: number;
      exposure: number;
    } | null = null;
    const _thermalSlateCol = new THREE.Color(0x2b333d);
    const _thermalColdVehicleCol = new THREE.Color(0x1e2630);
    const _tankRangePos = new THREE.Vector3();
    const _tankRangeDir = new THREE.Vector3();
    const _tankRangeQuat = new THREE.Quaternion();
    const _tankRangeHitPt = new THREE.Vector3();
    const campDynamicRoots = new Set<THREE.Object3D>([
      ...campEnv.groundVehicles.map((v) => v.root),
      ...campEnv.aircrafts.map((a) => a.root),
    ]);

    const snapshotThermalMat = (mat: THREE.Material) => {
      if (thermalMatBackup.has(mat)) return;
      const mAny = mat as THREE.Material & {
        color?: THREE.Color;
        emissive?: THREE.Color;
        emissiveIntensity?: number;
      };
      thermalMatBackup.set(mat, {
        color: mAny.color ? mAny.color.clone() : undefined,
        emissive: mAny.emissive ? mAny.emissive.clone() : undefined,
        emissiveIntensity:
          typeof mAny.emissiveIntensity === 'number'
            ? mAny.emissiveIntensity
            : undefined,
        toneMapped: mat.toneMapped,
      });
    };

    const applyThermalRootHighlight = (
      rootObj: THREE.Object3D,
      enable: boolean
    ) => {
      rootObj.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (let m = 0; m < mats.length; m++) {
          const mat = mats[m];
          if (
            !(mat instanceof THREE.MeshLambertMaterial) &&
            !(mat instanceof THREE.MeshStandardMaterial) &&
            !(mat instanceof THREE.MeshPhongMaterial)
          ) {
            continue;
          }
          if (enable) {
            snapshotThermalMat(mat);
            mat.color.setHex(0xffffff);
            mat.emissive.setHex(0xffffff);
            mat.emissiveIntensity = 1.65;
            mat.toneMapped = false;
          } else {
            const saved = thermalMatBackup.get(mat);
            if (saved) {
              if (saved.color) mat.color.copy(saved.color);
              if (saved.emissive) mat.emissive.copy(saved.emissive);
              if (saved.emissiveIntensity !== undefined) {
                mat.emissiveIntensity = saved.emissiveIntensity;
              }
              mat.toneMapped = saved.toneMapped;
            }
          }
        }
      });
    };

    const applyThermalColdScenery = (
      rootObj: THREE.Object3D,
      skipRoots: Set<THREE.Object3D> | null,
      targetColor: THREE.Color
    ) => {
      const visit = (obj: THREE.Object3D) => {
        if (skipRoots && skipRoots.has(obj)) return;
        if (obj instanceof THREE.Mesh) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (let m = 0; m < mats.length; m++) {
            const mat = mats[m];
            if (
              !(mat instanceof THREE.MeshLambertMaterial) &&
              !(mat instanceof THREE.MeshStandardMaterial) &&
              !(mat instanceof THREE.MeshPhongMaterial)
            ) {
              continue;
            }
            snapshotThermalMat(mat);
            mat.color.multiplyScalar(0.32).lerp(targetColor, 0.52);
            mat.emissive.setHex(0x000000);
            mat.emissiveIntensity = 0;
          }
        }
        for (let i = 0; i < obj.children.length; i++) {
          visit(obj.children[i]);
        }
      };
      visit(rootObj);
    };

    const setFlirThermalVision = (enabled: boolean) => {
      if (flirThermalActive === enabled) return;
      flirThermalActive = enabled;
      aiBotSystem.setFlirThermalVision(enabled);
      if (enabled) {
        if (!thermalEnvBackup) {
          thermalEnvBackup = {
            bgHex:
              scene.background instanceof THREE.Color
                ? scene.background.getHex()
                : null,
            fogHex:
              scene.fog instanceof THREE.FogExp2
                ? scene.fog.color.getHex()
                : null,
            fogDensity:
              scene.fog instanceof THREE.FogExp2 ? scene.fog.density : 0,
            horizonHex: skyUniforms.uHorizonCol.value.getHex(),
            midHex: skyUniforms.uMidSkyCol.value.getHex(),
            zenithHex: skyUniforms.uZenithCol.value.getHex(),
            hemiInt: hemiLight.intensity,
            sunInt: sunLight.intensity,
            fillInt: skyFillLight.intensity,
            exposure: renderer.toneMappingExposure,
          };
        }
        if (scene.background instanceof THREE.Color) {
          scene.background.setHex(0x141b22);
        }
        if (scene.fog instanceof THREE.FogExp2) {
          scene.fog.color.setHex(0x1e2630);
          scene.fog.density = 0.0022;
        }
        skyUniforms.uHorizonCol.value.setHex(0x1e2630);
        skyUniforms.uMidSkyCol.value.setHex(0x141b22);
        skyUniforms.uZenithCol.value.setHex(0x0c1116);
        hemiLight.intensity = 0.36;
        sunLight.intensity = 0.25;
        skyFillLight.intensity = 0.14;
        renderer.toneMappingExposure = 0.88;
        renderer.domElement.style.filter =
          'grayscale(100%) contrast(135%) brightness(0.84)';

        // Cold dark slate terrain, destroyed city & camp structures (eliminates desert/sky whiteout)
        applyThermalColdScenery(terrain, null, _thermalSlateCol);
        applyThermalColdScenery(campEnv.root, campDynamicRoots, _thermalSlateCol);

        // Keep player's own active tank/vehicle barrel cool dark slate so it never glows white
        if (activeVehicle) {
          applyThermalColdScenery(activeVehicle.root, null, _thermalColdVehicleCol);
        }

        // Highlight ONLY targets & vehicles in pure #FFFFFF white-hot thermal contrast
        applyThermalRootHighlight(trainingTargets.root, true);
        for (let i = 0; i < campEnv.groundVehicles.length; i++) {
          const gv = campEnv.groundVehicles[i];
          if (!localVehicleDestroyed[i] && gv !== activeVehicle) {
            applyThermalRootHighlight(gv.root, true);
          }
        }
        for (let i = 0; i < campEnv.aircrafts.length; i++) {
          const ac = campEnv.aircrafts[i];
          if (!localAircraftDestroyed[i] && ac !== activeAircraft) {
            applyThermalRootHighlight(ac.root, true);
          }
        }
        if (ac130Airborne.root.visible && !ac130PlayerActive) {
          applyThermalRootHighlight(ac130Airborne.root, true);
        }
        remoteActors.forEach((actor) => {
          if (actor.state.hp > 0) applyThermalRootHighlight(actor.rig, true);
        });
        if (flyingDrone.root.visible && dronePhase === 'idle') {
          applyThermalRootHighlight(flyingDrone.root, true);
        }
        remoteDronesMap.forEach((rd) => {
          applyThermalRootHighlight(rd.mesh.root, true);
        });
      } else {
        renderer.domElement.style.filter = 'none';
        if (thermalEnvBackup) {
          if (
            thermalEnvBackup.bgHex !== null &&
            scene.background instanceof THREE.Color
          ) {
            scene.background.setHex(thermalEnvBackup.bgHex);
          }
          if (
            thermalEnvBackup.fogHex !== null &&
            scene.fog instanceof THREE.FogExp2
          ) {
            scene.fog.color.setHex(thermalEnvBackup.fogHex);
            scene.fog.density = thermalEnvBackup.fogDensity;
          }
          skyUniforms.uHorizonCol.value.setHex(thermalEnvBackup.horizonHex);
          skyUniforms.uMidSkyCol.value.setHex(thermalEnvBackup.midHex);
          skyUniforms.uZenithCol.value.setHex(thermalEnvBackup.zenithHex);
          hemiLight.intensity = thermalEnvBackup.hemiInt;
          sunLight.intensity = thermalEnvBackup.sunInt;
          skyFillLight.intensity = thermalEnvBackup.fillInt;
          renderer.toneMappingExposure = thermalEnvBackup.exposure;
          thermalEnvBackup = null;
        }
        thermalMatBackup.forEach((saved, mat) => {
          const mAny = mat as THREE.Material & {
            color?: THREE.Color;
            emissive?: THREE.Color;
            emissiveIntensity?: number;
          };
          if (saved.color && mAny.color) mAny.color.copy(saved.color);
          if (saved.emissive && mAny.emissive) mAny.emissive.copy(saved.emissive);
          if (
            saved.emissiveIntensity !== undefined &&
            typeof mAny.emissiveIntensity === 'number'
          ) {
            mAny.emissiveIntensity = saved.emissiveIntensity;
          }
          mat.toneMapped = saved.toneMapped;
        });
        thermalMatBackup.clear();
        irStrobeInst.visible = false;
      }
    };
    const ADS_FIRE_READY_THRESHOLD = 0.9;
    let fireCooldown = 0;
    let firePoseHoldTimer = 0;
    let pendingRaiseShot = false;
    let pendingRaiseShotTimer = 0;
    let prevWantsToFire = false;
    let scopeAimNoticeShownForHold = false;
    let reloading = false;
    let reloadTimer = 0;
    let reloadRoundsToLoad = 0;
    let reloadRoundsInserted = 0;
    let reloadDurationSec = 1.85;
    let reloadStageMagOutPlayed = false;
    let reloadStageMagInPlayed = false;
    let reloadStageBeltPlayed = false;
    let reloadStageBoltPlayed = false;
    let lobbyYawOffset = 0;
    let wasAimActiveUi = false;

    // Combat health, damage stages & vehicle/aircraft sync state
    let localHp = SOLDIER_MAX_HP;
    let localRespawnTimer = 0;
    let localRespawnAtMs = 0;
    let lastRespawnServerMs = 0;
    let forcePlayerSyncNext = false;
    let damageFlashNonce = 0;
    let lastDamageAmount = 0;
    let lastDamageAngleRad: number | null = null;
    let hitMarkerNonce = 0;
    let lastHitZone: HitZone | null = null;
    const deathCamAnchor = new THREE.Vector3(-165, driveableHeightAt(-165, 0) + 1.72, 0);
    const clearRespawnWatchdog = () => {
      if (respawnWatchdogId) {
        window.clearTimeout(respawnWatchdogId);
        respawnWatchdogId = 0;
      }
    };
    const localVehicleMaxHp = campEnv.groundVehicles.map((v) =>
      getVehicleMaxHp(v.kind)
    );
    const localVehicleHp: number[] = [...localVehicleMaxHp];
    const localVehicleDestroyed = campEnv.groundVehicles.map(() => false);
    const localVehicleRespawnAt = campEnv.groundVehicles.map(() => 0);
    const vehicleSmokeTimers = campEnv.groundVehicles.map(() => 0);
    const localAircraftMaxHp = campEnv.aircrafts.map(() =>
      getVehicleMaxHp('aircraft')
    );
    const localAircraftHp = [...localAircraftMaxHp];
    const localAircraftDestroyed = campEnv.aircrafts.map(() => false);
    const localAircraftRespawnAt = campEnv.aircrafts.map(() => 0);
    const aircraftSmokeTimers = campEnv.aircrafts.map(() => 0);

    const getRespawnSecondsRemaining = (): number => {
      if (localHp > 0) return 0;
      if (
        screenModeRef.current === 'multiplayer-combat' &&
        localRespawnAtMs <= 0 &&
        localRespawnTimer <= 0
      ) {
        return 0;
      }
      const wallMs =
        localRespawnAtMs > 0
          ? Math.max(0, localRespawnAtMs - Date.now())
          : Math.max(0, localRespawnTimer * 1000);
      return Math.max(1, Math.ceil(wallMs / 1000));
    };

    let lastHealthHudSig = '';
    const emitHealthHudSnapshot = () => {
      const respawning = localHp <= 0 || localRespawnTimer > 0;
      const respawnSeconds = respawning ? getRespawnSecondsRemaining() : 0;
      const roundedLocalHp = Math.round(localHp);
      let snap: LocalHealthHudSnapshot;
      if (activeVehicle) {
        snap = {
          hp: Math.max(0, Math.round(localVehicleHp[activeVehicle.id] ?? 0)),
          maxHp: localVehicleMaxHp[activeVehicle.id] ?? 300,
          mode: 'vehicle',
          label: activeVehicle.displayName,
          respawning: localHp <= 0,
          respawnSeconds,
          damageFlashNonce,
          lastDamageAmount,
          lastDamageAngleRad,
          lastHitZone,
          hitMarkerNonce,
        };
      } else if (activeAircraft) {
        snap = {
          hp: Math.max(0, Math.round(localAircraftHp[activeAircraft.id] ?? 0)),
          maxHp: localAircraftMaxHp[activeAircraft.id] ?? 500,
          mode: 'vehicle',
          label: 'مقاتلة F-16 Fighting Falcon',
          respawning: localHp <= 0,
          respawnSeconds,
          damageFlashNonce,
          lastDamageAmount,
          lastDamageAngleRad,
          lastHitZone,
          hitMarkerNonce,
        };
      } else {
        snap = {
          hp: Math.max(0, roundedLocalHp),
          maxHp: SOLDIER_MAX_HP,
          mode: 'soldier',
          label: 'صحة الجندي',
          respawning,
          respawnSeconds,
          damageFlashNonce,
          lastDamageAmount,
          lastDamageAngleRad,
          lastHitZone,
          hitMarkerNonce,
        };
      }
      const sig = `${roundedLocalHp}:${snap.hp}:${snap.maxHp}:${snap.mode}:${snap.label}:${respawning ? 1 : 0}:${snap.respawning ? 1 : 0}:${respawnSeconds}:${damageFlashNonce}:${lastDamageAmount}:${lastDamageAngleRad ?? 'n'}:${lastHitZone ?? ''}:${hitMarkerNonce}`;
      if (sig === lastHealthHudSig) return;
      lastHealthHudSig = sig;
      onLocalHpChangeRef.current?.(roundedLocalHp, respawning);
      onHealthHudUpdateRef.current?.(snap);
    };
    emitHealthHudSnapshot();

    let lastHudDeg = -1;
    let lastHudInside: boolean | null = null;
    let lastHudX = Infinity;
    let lastHudZ = Infinity;
    let lastHudYaw = Infinity;
    let lastStaminaStep = 50;
    let flagWaveAccum = 0;
    const emitHudSnapshotIfChanged = (
      deg: number,
      inside: boolean,
      x: number,
      z: number,
      yaw: number
    ) => {
      if (
        deg === lastHudDeg &&
        inside === lastHudInside &&
        Math.abs(x - lastHudX) < 0.35 &&
        Math.abs(z - lastHudZ) < 0.35 &&
        Math.abs(yaw - lastHudYaw) < 0.035
      ) {
        return;
      }
      lastHudDeg = deg;
      lastHudInside = inside;
      lastHudX = x;
      lastHudZ = z;
      lastHudYaw = yaw;
      onHudUpdateRef.current?.(deg, inside, { x, z, yaw });
    };

    interface RemoteSoldierActor {
      id: string;
      rig: THREE.Group;
      weaponPivot: THREE.Group;
      soldier: SoldierFullBodyModel;
      weapons: ReturnType<typeof createWeaponsViewmodel>;
      pos: THREE.Vector3;
      targetPos: THREE.Vector3;
      yaw: number;
      targetYaw: number;
      pitch: number;
      targetPitch: number;
      lastUniform: UniformColorId;
      lastArmor: boolean;
      lastBackpack: boolean;
      lastWeapon: WeaponId;
      lastWeaponVisualRev: number;
      lastWeaponCamo: WeaponCamo;
      lastWeaponOptic: WeaponOptic;
      lastHp: number;
      deathElapsed: number;
      stepTimer: number;
      state: SyncedPlayerState;
    }
    const remoteActors = new Map<string, RemoteSoldierActor>();
    const lastEnemyShotAt = new Map<string, number>();
    const _remoteOriginTmp = new THREE.Vector3();
    const _remoteDirTmp = new THREE.Vector3();
    const _remoteEjectTmp = new THREE.Vector3();
    const _remoteRightTmp = new THREE.Vector3();
    const _remoteUpTmp = new THREE.Vector3();
    const _damageFxPos = new THREE.Vector3();

    const notifyWeaponHud = () => {
      const spec = WEAPON_SPECS[activeWeapon];
      onWeaponUpdateRef.current?.(
        ammoByWeapon[activeWeapon],
        spec.maxAmmo,
        reloading,
        reloading ? Math.min(1, reloadTimer / Math.max(0.2, reloadDurationSec)) : 0
      );
    };
    notifyWeaponHud();

    const resetJokrLockState = (notifyUi = true) => {
      jokrLockTarget = null;
      jokrLockTimer = 0;
      jokrLocked = false;
      jokrBeepAccum = 0;
      jokrStatus = 'idle';
      prevJokrEmittedStatus = 'idle';
      jokrDistM = 0;
      audio.updateJokrLockTone(false);
      if (notifyUi && jokrScopeWasActive) {
        jokrScopeWasActive = false;
        onJokrHudUpdateRef.current?.({
          scopeActive: false,
          status: 'idle',
          distanceM: 0,
          lockProgress: 0,
          targetLabel: '',
        });
      }
    };

    const emitAc130Hud = () => {
      const hDeg =
        ((Math.round((-ac130AimYaw * 180) / Math.PI) % 360) + 360) % 360;
      onAc130HudUpdateRef.current?.({
        active: ac130PlayerActive,
        nearTerminal: ac130NearTerminal && !ac130PlayerActive,
        terminalLockedByOther: ac130LockedByOther,
        aiAutopilotActive: ac130Mode === 'ai_support' && ac130TimeLeft > 0,
        timeLeftSec: Math.max(0, Math.ceil(ac130TimeLeft)),
        missionDurationSec: AC130_MISSION_DURATION_SEC,
        headingDeg: hDeg,
        altitudeM: Math.round(AC130_ORBIT_ALT),
        thermalVision: ac130Thermal,
        selectedWeapon: ac130Weapon,
        firing: ac130PlayerActive && Boolean(controlsRef.current.ac130Fire),
        ammo40mm: ac130Ammo40mm,
        maxAmmo40mm: AC130_40MM_MAG_SIZE,
        reload40mmLeft: Math.max(0, ac130Reload40mmLeft),
        reload105mmLeft: Math.max(0, ac130Reload105mmLeft),
        heat25mm: THREE.MathUtils.clamp(ac130Heat25mm, 0, 1),
        overheated25mm: ac130Overheated25mm,
        incomingMissileAlert: ac130IncomingAlert,
        flaresReady: !ac130FlaresUsed,
        hitMarkerNonce: ac130HitMarkerNonce,
        fov: AC130_WEAPON_FOV[ac130Weapon],
      });
    };

    const emitDroneHud = () => {
      const launcher = campEnv.droneLauncher;
      const originPos =
        droneLaunchedFromTruck && lastDroneTruck
          ? lastDroneTruck.position
          : droneOriginPos.lengthSq() > 0.01
            ? droneOriginPos
            : launcher.position;
      const altM =
        dronePhase === 'fpv' || dronePhase === 'launching'
          ? Math.max(0, dronePos.y - driveableHeightAt(dronePos.x, dronePos.z))
          : 0;
      const boostActive = controlsRef.current.droneBoost;
      const hoverLockActive = controlsRef.current.droneHoverLock;
      const speedMs =
        dronePhase === 'fpv'
          ? shahedFlight
            ? shahedFlight.airspeed
            : hoverLockActive
              ? 11
              : boostActive
                ? 52
                : SHAHED_CRUISE_SPEED
          : dronePhase === 'launching'
            ? droneVel.length() || 28
            : 0;
      const throttlePct =
        dronePhase === 'fpv' && shahedFlight
          ? Math.round(THREE.MathUtils.clamp(shahedFlight.throttle * 100, 0, 100))
          : boostActive
            ? 100
            : hoverLockActive
              ? 24
              : 62;
      const distM =
        dronePhase === 'fpv' || dronePhase === 'launching'
          ? dronePos.distanceTo(originPos)
          : 0;
      const staticLevel =
        dronePhase === 'fpv'
          ? THREE.MathUtils.clamp((distM - 260) / (350 - 260), 0, 1)
          : dronePhase === 'static'
            ? 1
            : 0;
      const signalPct =
        dronePhase === 'fpv' || dronePhase === 'launching'
          ? Math.round(THREE.MathUtils.clamp((1 - distM / 350) * 100, 0, 100))
          : 0;
      const emittedPhase: DroneFpvPhase =
        dronePhase === 'static' && droneExplodeWatchTimer > 0 && dronePhaseTimer < droneExplodeWatchTimer
          ? 'fpv'
          : dronePhase;
      onDroneHudUpdateRef.current?.({
        phase: emittedPhase,
        nearLauncher: droneNearLauncher,
        dronesLeft: launcher.dronesRemaining,
        maxDrones: launcher.maxDrones,
        refillSecondsLeft: launcher.refillSecondsLeft,
        altitudeM: altM,
        speedKmh: speedMs * 3.6,
        throttlePct,
        headingDeg: ((Math.round((-droneYaw * 180) / Math.PI) % 360) + 360) % 360,
        pitchDeg: (dronePitch * 180) / Math.PI,
        distanceFromBaseM: distM,
        hoverLock: hoverLockActive,
        boosting: boostActive,
        thermalVision: droneThermal,
        thirdPerson: droneThirdPerson,
        zoomLevel: droneZoom,
        launchedFromTruck: droneLaunchedFromTruck,
        truckCooldownLeft: Math.ceil(droneTruckCooldown),
        batterySecondsLeft: Math.max(0, Math.ceil(droneBatterySec)),
        batteryPct: Math.round(THREE.MathUtils.clamp((droneBatterySec / 90) * 100, 0, 100)),
        signalPct,
        staticLevel,
        spottedCount: droneSpottedEnemies.length,
      });
    };

    const returnCameraFromDrone = () => {
      setFlirThermalVision(false);
      droneThermal = false;
      droneThirdPerson = false;
      droneExplodeWatchTimer = 0;
      shahedFlight = null;
      droneSwipeTurnVel = 0;
      droneSwipePitchVel = 0;
      droneZoom = 1;
      droneSpottedEnemies = [];
      lastRadarSpotsSig = '';
      onSpottedEnemiesChangeRef.current?.([]);
      const c = controlsRef.current;
      c.joystick = { x: 0, y: 0, active: false, sprint: false, sprintLocked: false };
      onJoystickSprintCancelRef.current?.();
      c.droneDetonateRequested = false;
      c.droneFireAndForgetRequested = false;
      c.droneReturnToTruckRequested = false;
      c.droneCameraToggleRequested = false;
      c.droneAltInput = 0;
      c.droneHoverLock = false;
      c.droneBoost = false;
      c.pendingLookDx = 0;
      c.pendingLookDy = 0;

      if (
        droneLaunchedFromTruck &&
        lastDroneTruck &&
        !localVehicleDestroyed[lastDroneTruck.id] &&
        localHp > 0
      ) {
        activeVehicle = lastDroneTruck;
        jeepCameraMode = 'driver';
        jeepAimYawOffset = 0;
        jeepAimPitch = 0.02;
        playerRig.visible = false;
        if (camera.parent !== scene) scene.add(camera);
        emitJeepHud();
        emitHealthHudSnapshot();
      } else {
        if (camera.parent !== cameraOrbitPitch) {
          cameraOrbitPitch.add(camera);
        }
        camera.fov = cameraManager.getSoldierThirdPerson(_tpsCamPos).fov;
        camera.near = 0.1;
        camera.updateProjectionMatrix();
        playerRig.visible = localHp > 0;
        weapons.root.visible = true;
        soldier.setFirstPersonAdsHide(false);
      }
      droneLaunchedFromTruck = false;
      emitDroneHud();
    };

    const detonateActiveDrone = (
      directVehicleHit?: { kind: 'ground' | 'aircraft'; index: number }
    ) => {
      if (dronePhase !== 'fpv' && dronePhase !== 'launching') return;
      _boomPosTmp.copy(dronePos);
      flyingDrone.root.visible = false;
      audio.updateDroneBuzz(false, 0);
      audio.playRadioStatic();
      vehicleExplosions.spawn(_boomPosTmp, 'shahed');
      if (directVehicleHit) {
        triggerVehicleDestruction(directVehicleHit.kind, directVehicleHit.index, false);
      }
      handleProjectileExplosion(_boomPosTmp, false, 'shahed', directVehicleHit);
      if (screenModeRef.current === 'multiplayer-combat') {
        if (activeDroneId) {
          roomSessionRef.current?.removeDrone(activeDroneId);
        }
        roomSessionRef.current?.emitCombatEvent({
          kind: 'drone_detonate',
          ox: _boomPosTmp.x,
          oy: _boomPosTmp.y,
          oz: _boomPosTmp.z,
          dx: 0,
          dy: 1,
          dz: 0,
          blastRadius: 32,
        });
      }
      activeDroneId = '';
      setFlirThermalVision(false);
      droneThermal = false;
      // In third-person mode linger briefly so the player sees the massive Shahed-136 fireball before static flash
      droneExplodeWatchTimer = droneThirdPerson ? 0.95 : 0;
      dronePhase = 'static';
      dronePhaseTimer = 0;
      const c = controlsRef.current;
      c.joystick = { x: 0, y: 0, active: false, sprint: false, sprintLocked: false };
      onJoystickSprintCancelRef.current?.();
      c.droneDetonateRequested = false;
      c.droneFireAndForgetRequested = false;
      c.droneCameraToggleRequested = false;
      c.droneAltInput = 0;
      c.droneHoverLock = false;
      c.droneBoost = false;
      c.pendingLookDx = 0;
      c.pendingLookDy = 0;
      emitDroneHud();
    };

    const triggerDroneFireAndForget = () => {
      if (dronePhase !== 'fpv') return;
      if (droneThirdPerson) {
        _diveRayOrigin.copy(dronePos);
        _droneEulerTmp.set(dronePitch, droneYaw, droneRoll, 'YXZ');
        _droneQuatTmp.setFromEuler(_droneEulerTmp);
        _diveRayDir.set(0, 0, -1).applyQuaternion(_droneQuatTmp).normalize();
      } else {
        camera.updateMatrixWorld();
        _raycaster.setFromCamera(_centerNDC, camera);
        _diveRayOrigin.copy(_raycaster.ray.origin);
        _diveRayDir.copy(_raycaster.ray.direction).normalize();
      }

      let bestDist = 380;
      const diveCandBoxes = campEnv.spatialGrid.queryBulletBoxes(
        _diveRayOrigin.x + _diveRayDir.x * 160,
        _diveRayOrigin.z + _diveRayDir.z * 160,
        240
      );
      for (let bx = 0; bx < diveCandBoxes.length; bx++) {
        const d = rayIntersectsSolidBox(_diveRayOrigin, _diveRayDir, bestDist, diveCandBoxes[bx]);
        if (d !== null && d < bestDist) bestDist = d;
      }
      // Also intersect terrain & bridge surface along ray
      for (let step = 8; step <= Math.min(360, bestDist); step += 8) {
        const sx = _diveRayOrigin.x + _diveRayDir.x * step;
        const sy = _diveRayOrigin.y + _diveRayDir.y * step;
        const sz = _diveRayOrigin.z + _diveRayDir.z * step;
        const gy = driveableHeightAt(sx, sz);
        if (sy <= gy) {
          bestDist = step;
          break;
        }
      }
      _diveTargetTmp.copy(_diveRayOrigin).addScaledVector(_diveRayDir, bestDist);
      const minGround = driveableHeightAt(_diveTargetTmp.x, _diveTargetTmp.z) + 0.35;
      if (_diveTargetTmp.y < minGround) _diveTargetTmp.y = minGround;

      let poolSlot: ActiveDivingDrone | null = null;
      for (let i = 0; i < divingDrones.length; i++) {
        if (!divingDrones[i].active) {
          poolSlot = divingDrones[i];
          break;
        }
      }
      if (!poolSlot) {
        poolSlot = divingDrones[divingDroneCursor];
        divingDroneCursor = (divingDroneCursor + 1) % MAX_DIVING_DRONES;
      }

      const diveId = activeDroneId || `${localPlayerIdRef.current}_${Date.now()}`;
      _diveVelTmp.subVectors(_diveTargetTmp, dronePos).normalize().multiplyScalar(82);
      poolSlot.active = true;
      poolSlot.id = diveId;
      poolSlot.pos.copy(dronePos);
      poolSlot.target.copy(_diveTargetTmp);
      poolSlot.vel.copy(_diveVelTmp);
      poolSlot.age = 0;
      poolSlot.mesh.root.position.copy(dronePos);
      poolSlot.mesh.root.quaternion.copy(flyingDrone.root.quaternion);
      poolSlot.mesh.root.visible = true;

      if (screenModeRef.current === 'multiplayer-combat') {
        roomSessionRef.current?.syncDrone(
          {
            id: diveId,
            ownerId: localPlayerIdRef.current,
            x: dronePos.x,
            y: dronePos.y,
            z: dronePos.z,
            yaw: droneYaw,
            pitch: dronePitch,
            roll: droneRoll,
            phase: 'diving',
            targetX: _diveTargetTmp.x,
            targetY: _diveTargetTmp.y,
            targetZ: _diveTargetTmp.z,
            updatedAt: getServerNowMs(),
          },
          true
        );
      }

      flyingDrone.root.visible = false;
      audio.updateDroneBuzz(false, 0);
      audio.playDroneDiveWhine();
      activeDroneId = '';
      dronePhase = 'idle';
      dronePhaseTimer = 0;
      returnCameraFromDrone();
      onMpNoticeRef.current?.('انقضاض المسيرة جاري على الهدف!');
    };

    const isAlliedRemoteActor = (actor: RemoteSoldierActor): boolean => {
      return isFriendlyFire(actor.state.team, mpTeamRef.current);
    };

    const isAlliedGroundVehicle = (index: number): boolean => {
      const gv = campEnv.groundVehicles[index];
      if (!gv) return false;
      if (gv.kind === 'drone_truck') return true;
      return false;
    };

    const deployAc130Flares = (emitSync = true) => {
      if (ac130FlaresUsed || !ac130Airborne.root.visible) return;
      ac130FlaresUsed = true;
      ac130Airborne.getFlareOrigin(-1, _ac130FlareLTmp);
      ac130Airborne.getFlareOrigin(1, _ac130FlareRTmp);
      const yw = ac130Airborne.getYaw();
      _ac130FlareAftTmp.set(Math.sin(yw), -0.15, Math.cos(yw)).normalize();
      _ac130FlareRightTmp.set(Math.cos(yw), 0, -Math.sin(yw)).normalize();
      _ac130FlareUpTmp.set(0, 1, 0);
      _ac130FlareVelTmp.set(-Math.sin(yw), 0, -Math.cos(yw)).multiplyScalar(32);
      ballistics.spawnFlareSalvo(
        _ac130FlareLTmp,
        _ac130FlareRTmp,
        _ac130FlareAftTmp,
        _ac130FlareRightTmp,
        _ac130FlareUpTmp,
        _ac130FlareVelTmp,
        'ac130:0'
      );
      audio.playFlareLaunch();
      if (emitSync && screenModeRef.current === 'multiplayer-combat') {
        roomSessionRef.current?.emitSoundEvent(
          'flares',
          ac130Airborne.position.x,
          ac130Airborne.position.y,
          ac130Airborne.position.z
        );
        roomSessionRef.current?.emitCombatEvent({
          kind: 'ac130_flares',
          ox: ac130Airborne.position.x,
          oy: ac130Airborne.position.y,
          oz: ac130Airborne.position.z,
          dx: _ac130FlareAftTmp.x,
          dy: _ac130FlareAftTmp.y,
          dz: _ac130FlareAftTmp.z,
        });
      }
    };

    const exitAc130Immediate = (
      keepAiSupport = true,
      nextNonAiMode: 'parked' | 'exiting' | 'downed' = 'parked'
    ) => {
      if (!ac130PlayerActive) return;
      setFlirThermalVision(false);
      ac130Thermal = false;
      ac130PlayerActive = false;
      ac130ExitedSilenceAudio = true;
      ac130AudioActiveNow = false;
      ac130IncomingAlert = false;
      controlsRef.current.ac130Fire = false;
      controlsRef.current.ac130ActivateRequested = false;
      controlsRef.current.ac130ExitRequested = false;
      controlsRef.current.ac130ThermalToggleRequested = false;
      controlsRef.current.ac130AimDx = 0;
      controlsRef.current.ac130AimDy = 0;
      audio.stopAutoGunfire(undefined, false);
      audio.updateAc130GatlingLoop(false);
      audio.syncAc130SpatialAudio(ac130Airborne.root, false);
      audio.updateAc130Turboprop(false, 999);

      if (localHp > 0) {
        if (keepAiSupport) {
          // Parachute Drop beneath C-130 over river/city arena
          const dropX = THREE.MathUtils.clamp(ac130Airborne.position.x, -420, 420);
          const dropZ = THREE.MathUtils.clamp(ac130Airborne.position.z, -420, 420);
          const dropY = Math.min(
            115,
            Math.max(driveableHeightAt(dropX, dropZ) + 28, ac130Airborne.position.y - 6)
          );
          playerPos.set(dropX, dropY, dropZ);
          const dropYaw = ac130Airborne.getYaw();
          targetYaw = dropYaw;
          currentYaw = dropYaw;
          soldierBodyYaw = dropYaw;
          moveRefYaw = dropYaw;
          targetPitch = -0.18;
          currentPitch = -0.18;
          velocityX = 0;
          velocityZ = 0;
          velocityY = -2.4;
          isGrounded = false;
          parachuteActive = true;
          parachuteGroup.visible = true;
          audio.playParachuteDeploy();
        } else {
          playerPos.copy(ac130SavedReturnPos);
          const safeGroundY = driveableHeightAt(playerPos.x, playerPos.z) + eyeHeight;
          if (playerPos.y < safeGroundY) playerPos.y = safeGroundY;
          targetYaw = ac130SavedReturnYaw;
          currentYaw = ac130SavedReturnYaw;
          soldierBodyYaw = ac130SavedReturnYaw;
          moveRefYaw = ac130SavedReturnYaw;
          targetPitch = -0.05;
          currentPitch = -0.05;
          velocityX = 0;
          velocityZ = 0;
          velocityY = 0;
          isGrounded = true;
          parachuteActive = false;
          parachuteGroup.visible = false;
        }
      }

      if (keepAiSupport && ac130TimeLeft > 0.25) {
        ac130Mode = 'ai_support';
        ac130AiFireTimer = 0.85;
      } else {
        ac130Mode = nextNonAiMode;
        if (nextNonAiMode === 'exiting') {
          ac130ExitTimer = 6.5;
        } else if (nextNonAiMode === 'downed') {
          ac130DownedTimer = 4.0;
        } else {
          ac130TimeLeft = 0;
          ac130Airborne.root.visible = false;
        }
      }

      if (camera.parent !== cameraOrbitPitch) {
        cameraOrbitPitch.add(camera);
      }
      camera.fov = cameraManager.getSoldierThirdPerson(_tpsCamPos).fov;
      camera.near = 0.1;
      camera.updateProjectionMatrix();
      playerRig.position.copy(playerPos);
      playerRig.visible = localHp > 0;
      weapons.root.visible = true;
      soldier.setFirstPersonAdsHide(false);

      if (screenModeRef.current === 'multiplayer-combat') {
        roomSessionRef.current?.syncAc130(
          {
            mode: ac130Mode,
            ownerId: ac130Mode === 'parked' ? null : ac130OwnerId,
            pilotId: null,
            orbitAngle: ac130OrbitAngle,
            x: ac130Airborne.position.x,
            y: ac130Airborne.position.y,
            z: ac130Airborne.position.z,
            yaw: ac130Airborne.getYaw(),
            pitch: ac130Airborne.getPitch(),
            roll: ac130Airborne.getRoll(),
            aimYaw: ac130AimYaw,
            aimPitch: ac130AimPitch,
            timeLeft: ac130TimeLeft,
            hitsTaken: ac130HitsTaken,
            flaresUsed: ac130FlaresUsed,
            updatedAt: getServerNowMs(),
          },
          true
        );
      }
      emitAc130Hud();
      emitHealthHudSnapshot();
    };

    const triggerAc130MissileHit = (isRemote = false) => {
      if (ac130Mode !== 'orbit' && ac130Mode !== 'ai_support') return;
      if (!ac130FlaresUsed) {
        deployAc130Flares(!isRemote);
        if (ac130PlayerActive) {
          onMpNoticeRef.current?.('تحذير صاروخ معادٍ! تم إطلاق الشهب الحرارية وتضليله');
        }
        return;
      }
      ac130HitsTaken = 2;
      ac130TimeLeft = 0;
      ac130IncomingAlert = false;
      _crashPosTmp.copy(ac130Airborne.position);
      vehicleExplosions.spawn(_crashPosTmp, 'f16');
      debrisPhysics.spawnVehicleDebris(_crashPosTmp, 'aircraft', 12);
      camera.getWorldPosition(_camAudioWorld);
      audio.playExplosion(_crashPosTmp.distanceTo(_camAudioWorld), 4.5, _crashPosTmp);
      if (!isRemote && screenModeRef.current === 'multiplayer-combat') {
        roomSessionRef.current?.emitSoundEvent(
          'explosion_heavy',
          _crashPosTmp.x,
          _crashPosTmp.y,
          _crashPosTmp.z
        );
      }

      if (ac130PlayerActive) {
        exitAc130Immediate(false, 'downed');
        onMpNoticeRef.current?.('تم إسقاط طائرة AC-130 بصاروخ مضاد للطائرات!');
      } else {
        ac130Mode = 'downed';
        ac130DownedTimer = 4.0;
        if (!isRemote && screenModeRef.current === 'multiplayer-combat') {
          roomSessionRef.current?.syncAc130(
            {
              mode: 'downed',
              ownerId: ac130OwnerId,
              pilotId: null,
              orbitAngle: ac130OrbitAngle,
              x: ac130Airborne.position.x,
              y: ac130Airborne.position.y,
              z: ac130Airborne.position.z,
              yaw: ac130Airborne.getYaw(),
              pitch: ac130Airborne.getPitch(),
              roll: ac130Airborne.getRoll(),
              aimYaw: ac130AimYaw,
              aimPitch: ac130AimPitch,
              timeLeft: 0,
              hitsTaken: 2,
              flaresUsed: true,
              updatedAt: getServerNowMs(),
            },
            true
          );
        }
      }
      if (!isRemote && screenModeRef.current === 'multiplayer-combat') {
        roomSessionRef.current?.emitCombatEvent({
          kind: 'ac130_shotdown',
          ox: _crashPosTmp.x,
          oy: _crashPosTmp.y,
          oz: _crashPosTmp.z,
          dx: 0,
          dy: -1,
          dz: 0,
          debrisKind: 'aircraft',
        });
      }
      emitAc130Hud();
    };

    const switchWeaponTo = (nextId: WeaponId) => {
      if (!WEAPON_SPECS[nextId]) return;
      if (nextId === weaponIdRef.current && nextId === activeWeapon) return;
      weaponIdRef.current = nextId;
      onWeaponIdChangeRef.current?.(nextId);
    };

    const hasIncomingEnemyThreat = (
      kind: 'ground' | 'aircraft' | 'ac130',
      index: number,
      pos: THREE.Vector3,
      proximityRadius: number,
      ignoreBox?: SolidBox3D
    ): boolean => {
      const targetKey = `${kind}:${index}`;
      if (kind === 'ground' && ballistics.isTargetSmoked(targetKey, pos)) {
        return false;
      }
      if (
        ballistics.hasIncomingMissileNear(
          pos,
          proximityRadius,
          targetKey,
          ignoreBox
        )
      ) {
        return true;
      }
      if (screenModeRef.current === 'multiplayer-combat') {
        let lockedByEnemy = false;
        remoteActors.forEach((actor) => {
          if (
            !lockedByEnemy &&
            actor.state.hp > 0 &&
            actor.state.jokrLockKind === kind &&
            actor.state.jokrLockIndex === index
          ) {
            lockedByEnemy = true;
          }
        });
        if (lockedByEnemy) return true;
      }
      return false;
    };

    const emitAircraftHud = () => {
      const others = campEnv.aircrafts
        .filter((a) => a !== activeAircraft)
        .map((a) => ({
          x: a.position.x,
          z: a.position.z,
          yaw: a.yaw,
        }));

      if (activeAircraft) {
        const altM = Math.max(
          0,
          Math.round(
            activeAircraft.position.y -
              driveableHeightAt(activeAircraft.position.x, activeAircraft.position.z) -
              (activeAircraft.gearDown ? 1.3 : 0.6)
          )
        );
        const hDeg =
          ((Math.round((-activeAircraft.yaw * 180) / Math.PI) % 360) + 360) % 360;
        const missileWarn = hasIncomingEnemyThreat(
          'aircraft',
          activeAircraft.id,
          activeAircraft.position,
          135,
          activeAircraft.colliderBox
        );
        const reqTime = aircraftMissileType === 'aim9x' ? 1.5 : 2.0;
        const missileHud: AircraftLockHudState = {
          missileType: aircraftMissileType,
          aim9xLeft: activeAircraft.aim9xLeft,
          maxAim9x: activeAircraft.maxAim9x,
          agm65Left: activeAircraft.agm65Left,
          maxAgm65: activeAircraft.maxAgm65,
          lockState: aircraftLockTarget
            ? aircraftLocked
              ? 'locked'
              : 'tracking'
            : 'none',
          lockProgress: aircraftLockTarget
            ? Math.min(1, aircraftLockTimer / reqTime)
            : 0,
          lockLabel:
            aircraftLockTarget && aircraftLocked
              ? aircraftMissileType === 'aim9x'
                ? 'AIR LOCK'
                : 'GROUND LOCK'
              : '',
          targetKind: aircraftLockTarget
            ? aircraftLockTarget.kind === 'ac130'
              ? 'aircraft'
              : aircraftLockTarget.kind
            : null,
          targetLabel: aircraftLockTarget ? aircraftLockTarget.label : '',
          targetScreenX: aircraftTargetScreenX,
          targetScreenY: aircraftTargetScreenY,
          targetInViewport: aircraftTargetInView,
          secondaryTarget: {
            visible: aircraftSecondaryHudState.visible,
            screenX: aircraftSecondaryHudState.screenX,
            screenY: aircraftSecondaryHudState.screenY,
            label: aircraftSecondaryHudState.label,
          },
        };
        onAircraftHudUpdateRef.current?.({
          active: true,
          aircraftIndex: activeAircraft.id,
          nearAircraftIndex: null,
          cameraMode: flightCameraMode,
          throttle: activeAircraft.throttle,
          speedKmh: Math.round(activeAircraft.speed * 3.6),
          altitudeM: altM,
          headingDeg: hDeg,
          pitchDeg: Math.round((activeAircraft.pitch * 180) / Math.PI),
          rollDeg: Math.round((activeAircraft.roll * 180) / Math.PI),
          gearDown: activeAircraft.gearDown,
          rocketsLeft: activeAircraft.rocketsLeft,
          maxRockets: activeAircraft.maxRockets,
          missileHud,
          flaresLeft: activeAircraft.flaresLeft,
          maxFlares: activeAircraft.maxFlares,
          flareRefillSecondsLeft: activeAircraft.flareRefillSecondsLeft,
          missileLockWarning: missileWarn,
          parachuteActive: false,
          fuelPct: Math.round(activeAircraft.fuelPct),
          stalling: activeAircraft.isStalling,
          outOfAirspace: activeAircraft.isOutOfAirspace,
          refueling: activeAircraft.isRefueling,
          planeX: activeAircraft.position.x,
          planeZ: activeAircraft.position.z,
          otherPlanes: others,
        });
      } else {
        onAircraftHudUpdateRef.current?.({
          active: false,
          aircraftIndex: -1,
          nearAircraftIndex: lastNearAircraftIndex,
          cameraMode: flightCameraMode,
          throttle: 0,
          speedKmh: 0,
          altitudeM: 0,
          headingDeg: 0,
          pitchDeg: 0,
          rollDeg: 0,
          gearDown: true,
          rocketsLeft: 2,
          maxRockets: 2,
          missileHud: {
            missileType: aircraftMissileType,
            aim9xLeft: 2,
            maxAim9x: 2,
            agm65Left: 4,
            maxAgm65: 4,
            lockState: 'none',
            lockProgress: 0,
            lockLabel: '',
            targetKind: null,
            targetLabel: '',
            targetScreenX: 50,
            targetScreenY: 50,
            targetInViewport: false,
          },
          flaresLeft: 4,
          maxFlares: 4,
          flareRefillSecondsLeft: 0,
          missileLockWarning: false,
          parachuteActive,
          fuelPct: 100,
          stalling: false,
          outOfAirspace: false,
          refueling: false,
          planeX: playerPos.x,
          planeZ: playerPos.z,
          otherPlanes: others,
        });
      }
    };

    const emitJeepHud = () => {
      const others = campEnv.groundVehicles
        .filter((v) => v !== activeVehicle)
        .map((v) => ({
          x: v.position.x,
          z: v.position.z,
          yaw: v.yaw,
        }));

      if (activeVehicle) {
        const hDeg =
          ((Math.round((-activeVehicle.yaw * 180) / Math.PI) % 360) + 360) % 360;
        const vid = activeVehicle.id;
        const smokeCd = jeepSmokeCooldown[vid] ?? 0;
        const smokeAct = jeepSmokeActive[vid] ?? 0;
        const missileWarn = hasIncomingEnemyThreat(
          'ground',
          vid,
          activeVehicle.position,
          95,
          activeVehicle.colliderBox
        );
        let gunnerRangeM: number | null = null;
        if (activeVehicle.kind === 'tank' && jeepCameraMode === 'driver') {
          const sightMount =
            activeVehicle.gunnerCamMount ?? activeVehicle.driverCamMount;
          sightMount.getWorldPosition(_tankRangePos);
          sightMount.getWorldQuaternion(_tankRangeQuat);
          _tankRangeDir.set(0, 0, -1).applyQuaternion(_tankRangeQuat).normalize();
          const rangeHit = raycastWorldFast(
            _tankRangePos,
            _tankRangeDir,
            3.5,
            480,
            true,
            true,
            _tankRangeHitPt
          );
          gunnerRangeM = rangeHit ? Math.round(rangeHit.distance) : null;
        }
        onJeepHudUpdateRef.current?.({
          active: true,
          jeepIndex: vid,
          nearJeepIndex: null,
          vehicleKind: activeVehicle.kind,
          nearVehicleKind: null,
          vehicleLabel: activeVehicle.displayName,
          canFire: activeVehicle.weaponType !== 'none',
          weaponLabel:
            activeVehicle.weaponType === 'cannon' ? 'FIRE CANNON' : 'FIRE MG',
          cameraMode: jeepCameraMode,
          speedKmh: Math.round(Math.abs(activeVehicle.speed) * 3.6),
          headingDeg: hDeg,
          lightsOn: activeVehicle.lightsOn,
          hornActive: jeepHornVisualTimer > 0,
          smokeReady: smokeCd <= 0.05,
          smokeCooldownLeft: smokeCd > 0.05 ? Math.ceil(smokeCd) : 0,
          smokeActive: smokeAct > 0.05,
          thermalVision:
            activeVehicle.kind === 'tank' &&
            jeepCameraMode === 'driver' &&
            tankThermal,
          canToggleThermal:
            activeVehicle.kind === 'tank' && jeepCameraMode === 'driver',
          missileLockWarning: missileWarn,
          jeepX: activeVehicle.position.x,
          jeepZ: activeVehicle.position.z,
          otherJeeps: others,
          gunnerRangeM,
          turretYawDeg:
            (((Math.round((-(activeVehicle.turretYaw ?? 0) * 180) / Math.PI) % 360) +
              360) %
              360),
          gunPitchDeg: Math.round(
            THREE.MathUtils.radToDeg(activeVehicle.gunPitch ?? 0)
          ),
        });
      } else {
        const nearVeh =
          lastNearJeepIndex !== null
            ? campEnv.groundVehicles[lastNearJeepIndex] ?? null
            : null;
        onJeepHudUpdateRef.current?.({
          active: false,
          jeepIndex: -1,
          nearJeepIndex: lastNearJeepIndex,
          vehicleKind: nearVeh ? nearVeh.kind : 'jeep',
          nearVehicleKind: nearVeh ? nearVeh.kind : null,
          vehicleLabel: nearVeh ? nearVeh.displayName : 'مدرعة Humvee التكتيكية',
          canFire: false,
          weaponLabel: 'FIRE MG',
          cameraMode: jeepCameraMode,
          speedKmh: 0,
          headingDeg: 0,
          lightsOn: false,
          hornActive: false,
          smokeReady: true,
          smokeCooldownLeft: 0,
          smokeActive: false,
          thermalVision: false,
          canToggleThermal: false,
          missileLockWarning: false,
          jeepX: playerPos.x,
          jeepZ: playerPos.z,
          otherJeeps: others,
        });
      }
    };

    let lookPointerId: number | null = null;
    let lookTouchId: number | null = null;
    let lookTouchOnRight = false;
    let lastLookX = 0;
    let lastLookY = 0;
    let lastLookTime = 0;
    let lookNotified = false;

    const canvasEl = renderer.domElement;
    canvasEl.style.touchAction = 'none';
    canvasEl.style.userSelect = 'none';

    const applyLookStep = (
      dx: number,
      dy: number,
      dtSec: number,
      isMouse: boolean,
      applyInertia: boolean
    ) => {
      if (Math.abs(dx) < 0.02 && Math.abs(dy) < 0.02) return;

      if (!lookNotified && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
        lookNotified = true;
        onLookStartRef.current?.();
      }

      const minDim = Math.max(
        320,
        Math.min(window.innerWidth, window.innerHeight)
      );
      const baseSens = (isMouse ? 2.1 : 2.95) / minDim;
      const userScale = THREE.MathUtils.clamp(
        cameraSensitivityRef.current || SENSITIVITY_SCALE[sensitivityRef.current],
        0.4,
        2.2
      );
      // Lower look speed during Ghost Recon ADS aiming for high precision
      const adsPrecisionScale =
        THREE.MathUtils.lerp(1.0, 0.52, aimBlend) * aimAssistSlowdown;

      const speedPxPerSec = Math.hypot(dx, dy) / Math.max(0.004, dtSec);
      const accelBoost = THREE.MathUtils.clamp(
        0.78 + (speedPxPerSec / 950) * 0.85,
        0.78,
        1.65
      );

      const dYaw = -dx * baseSens * userScale * adsPrecisionScale * accelBoost;
      const dPitch =
        -dy * baseSens * userScale * adsPrecisionScale * accelBoost * 0.85;

      if (activeVehicle) {
        lastVehicleLookAtMs = performance.now();
        if (activeVehicle.kind === 'tank') {
          const nextYaw = jeepAimYawOffset + dYaw;
          jeepAimYawOffset = Math.atan2(Math.sin(nextYaw), Math.cos(nextYaw));
          jeepAimPitch = THREE.MathUtils.clamp(
            jeepAimPitch + dPitch * 0.7,
            THREE.MathUtils.degToRad(-8),
            THREE.MathUtils.degToRad(20)
          );
          return;
        }
        const yawLimit = jeepCameraMode === 'driver' ? 1.35 : 2.8;
        jeepAimYawOffset = THREE.MathUtils.clamp(jeepAimYawOffset + dYaw, -yawLimit, yawLimit);
        jeepAimPitch = THREE.MathUtils.clamp(jeepAimPitch + dPitch * 0.7, -0.28, 0.36);
        return;
      }

      if (activeAircraft) {
        cockpitLookYaw = THREE.MathUtils.clamp(cockpitLookYaw + dYaw, -1.1, 1.1);
        cockpitLookPitch = THREE.MathUtils.clamp(cockpitLookPitch + dPitch * 0.75, -0.32, 0.42);
        return;
      }

      if (ac130PlayerActive) {
        const fovScale = AC130_WEAPON_FOV[ac130Weapon] / 50;
        ac130AimYaw += dYaw * 0.9 * fovScale;
        ac130AimPitch = THREE.MathUtils.clamp(
          ac130AimPitch + dPitch * 0.85 * fovScale,
          -1.48,
          -0.18
        );
        return;
      }

      if (dronePhase === 'fpv') {
        const zoomScale = droneZoom === 3 ? 0.45 : droneZoom === 2 ? 0.7 : 1.0;
        const deltaYaw = dYaw * 1.15 * zoomScale;
        const deltaPitch = dPitch * 1.05 * zoomScale;
        if (shahedFlight) {
          shahedFlight.yaw += deltaYaw;
          shahedFlight.pitch = THREE.MathUtils.clamp(
            shahedFlight.pitch + deltaPitch,
            -1.2,
            1.05
          );
          droneYaw = shahedFlight.yaw;
          dronePitch = shahedFlight.pitch;
        } else {
          droneYaw += deltaYaw;
          dronePitch = THREE.MathUtils.clamp(dronePitch + deltaPitch, -1.2, 1.05);
        }
        // Drive authentic aerodynamic banking roll, elevon & rudder deflection from touch steering
        droneSwipeTurnVel = THREE.MathUtils.clamp(
          droneSwipeTurnVel - deltaYaw * 10.5,
          -1.0,
          1.0
        );
        droneSwipePitchVel = THREE.MathUtils.clamp(
          droneSwipePitchVel + deltaPitch * 10.5,
          -1.0,
          1.0
        );
        return;
      }

      if (screenModeRef.current === 'multiplayer-lobby') {
        lobbyYawOffset += dx * 0.009;
        return;
      }

      targetYaw += dYaw;
      targetPitch = THREE.MathUtils.clamp(targetPitch + dPitch, -1.24, 1.24);

      if (applyInertia && !isMouse) {
        yawInertia = THREE.MathUtils.clamp(dYaw / dtSec, -5.5, 5.5);
        pitchInertia = THREE.MathUtils.clamp(dPitch / dtSec, -3.2, 3.2);
      }
    };

    const handleLookDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if (screenModeRef.current === 'menu') return;
      audio.unlock();
      if (lookPointerId !== null) return;
      lookPointerId = e.pointerId;
      const pt = getLiveClientToLogical(e.clientX, e.clientY);
      lastLookX = pt.x;
      lastLookY = pt.y;
      lastLookTime = performance.now();
      yawInertia = 0;
      pitchInertia = 0;
      try {
        canvasEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if unavailable
      }
    };

    const handleLookMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if (lookPointerId !== e.pointerId) return;
      const now = performance.now();
      const dt = Math.max(0.004, (now - lastLookTime) / 1000);
      lastLookTime = now;

      const pt = getLiveClientToLogical(e.clientX, e.clientY);
      const dx = pt.x - lastLookX;
      const dy = pt.y - lastLookY;
      lastLookX = pt.x;
      lastLookY = pt.y;

      applyLookStep(dx, dy, dt, e.pointerType === 'mouse', true);
    };

    const handleLookUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if (lookPointerId !== e.pointerId) return;
      lookPointerId = null;
      if (performance.now() - lastLookTime > 55) {
        yawInertia = 0;
        pitchInertia = 0;
      }
    };

    const handleTouchLookStart = (e: TouchEvent) => {
      if (screenModeRef.current === 'menu') return;
      audio.unlock();
      // Recover if a previous touch ended without firing touchend/touchcancel
      if (lookTouchId !== null) {
        let stillAlive = false;
        for (let i = 0; i < e.touches.length; i++) {
          if (e.touches[i].identifier === lookTouchId) {
            stillAlive = true;
            break;
          }
        }
        if (!stillAlive) {
          lookTouchId = null;
          lookTouchOnRight = false;
        }
      }

      const rightThresholdX = getLogicalViewportSize().width * 0.4;
      let chosen: Touch | null = null;
      let chosenPt = { x: 0, y: 0 };
      let chosenIsRight = false;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const candidate = e.changedTouches[i];
        const pt = getLiveClientToLogical(candidate.clientX, candidate.clientY);
        const isRight = pt.x >= rightThresholdX;
        if (!chosen) {
          chosen = candidate;
          chosenPt = pt;
          chosenIsRight = isRight;
        } else if (isRight && (!chosenIsRight || pt.x > chosenPt.x)) {
          chosen = candidate;
          chosenPt = pt;
          chosenIsRight = true;
        }
      }
      if (!chosen) return;

      // Always allow a right-side swipe to take over camera rotation even if a stray left touch hit the canvas while running
      if (lookTouchId !== null) {
        if (lookTouchOnRight || !chosenIsRight) return;
      }

      lookTouchId = chosen.identifier;
      lookTouchOnRight = chosenIsRight;
      lastLookX = chosenPt.x;
      lastLookY = chosenPt.y;
      lastLookTime = performance.now();
      yawInertia = 0;
      pitchInertia = 0;
    };

    const handleTouchLookMove = (e: TouchEvent) => {
      if (lookTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === lookTouchId) {
          if (e.cancelable) e.preventDefault();
          const now = performance.now();
          const dt = Math.max(0.004, Math.min(0.08, (now - lastLookTime) / 1000));
          lastLookTime = now;
          const pt = getLiveClientToLogical(t.clientX, t.clientY);
          const dx = pt.x - lastLookX;
          const dy = pt.y - lastLookY;
          lastLookX = pt.x;
          lastLookY = pt.y;
          applyLookStep(dx, dy, dt, false, true);
          break;
        }
      }
    };

    const handleTouchLookEnd = (e: TouchEvent) => {
      if (lookTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === lookTouchId) {
          lookTouchId = null;
          lookTouchOnRight = false;
          if (performance.now() - lastLookTime > 55) {
            yawInertia = 0;
            pitchInertia = 0;
          }
          break;
        }
      }
    };

    canvasEl.addEventListener('pointerdown', handleLookDown);
    canvasEl.addEventListener('pointermove', handleLookMove);
    canvasEl.addEventListener('pointerup', handleLookUp);
    canvasEl.addEventListener('pointercancel', handleLookUp);
    canvasEl.addEventListener('touchstart', handleTouchLookStart, { passive: true });
    canvasEl.addEventListener('touchmove', handleTouchLookMove, { passive: false });
    canvasEl.addEventListener('touchend', handleTouchLookEnd, { passive: true });
    canvasEl.addEventListener('touchcancel', handleTouchLookEnd, { passive: true });

    const clearTouchLookInput = () => {
      lookPointerId = null;
      lookTouchId = null;
      lookTouchOnRight = false;
      yawInertia = 0;
      pitchInertia = 0;
    };
    const onVisibilityBlur = () => {
      if (document.hidden) clearTouchLookInput();
    };
    const unlockAudioOnFirstGesture = () => {
      audio.unlockFromGesture(soundRef.current);
    };
    window.addEventListener('touchstart', unlockAudioOnFirstGesture, {
      capture: true,
      passive: true,
    });
    window.addEventListener('pointerdown', unlockAudioOnFirstGesture, {
      capture: true,
      passive: true,
    });
    window.addEventListener('blur', clearTouchLookInput);
    document.addEventListener('visibilitychange', onVisibilityBlur);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      const nextDpr = isSoftwareGl
        ? computeSwPixelRatio(w, h)
        : resolveOptimalPixelRatio({
            rawDpr: Math.min(window.devicePixelRatio || 1, 1.5),
            width: w,
            height: h,
            quality: graphicsRef.current,
            isMobileTouch,
          });
      const dprChanged = Math.abs(nextDpr - lastCanvasDpr) > 0.01;
      const sizeChanged = w !== lastCanvasW || h !== lastCanvasH;
      cameraManager.refreshViewport(w, h, camera, menuCamera);
      if (!dprChanged && !sizeChanged) return;
      if (dprChanged) {
        lastCanvasDpr = nextDpr;
        renderer.setPixelRatio(nextDpr);
      }
      if (sizeChanged || dprChanged) {
        lastCanvasW = w;
        lastCanvasH = h;
        renderer.setSize(w, h);
        cinematicPipeline.setSize(w, h, nextDpr);
      }
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    document.addEventListener('fullscreenchange', handleResize);
    document.addEventListener('webkitfullscreenchange', handleResize);
    window.visualViewport?.addEventListener('resize', handleResize);

    let lastClockMs = performance.now();
    let totalElapsedSec = 0;
    let renderedOneMenuFrame = false;
    let effectsReady = false;
    let hudTimer = 0;
    let reloadHudTimer = 0;
    let lastWindStrength = 0.5;

    const exitGroundVehicleImmediate = (gv: GroundVehicleInstance) => {
      const exitSideX = -Math.cos(gv.yaw) * gv.exitOffset;
      const exitSideZ = Math.sin(gv.yaw) * gv.exitOffset;
      playerPos.x = THREE.MathUtils.clamp(
        gv.position.x + exitSideX,
        -WORLD_BOUNDARY,
        WORLD_BOUNDARY
      );
      playerPos.z = THREE.MathUtils.clamp(
        gv.position.z + exitSideZ,
        -WORLD_BOUNDARY,
        WORLD_BOUNDARY
      );
      playerPos.y = driveableHeightAt(playerPos.x, playerPos.z) + eyeHeight;
      isGrounded = true;
      velocityX = 0;
      velocityZ = 0;
      velocityY = 0;
      gv.stopImmediately();
      if (screenModeRef.current === 'multiplayer-combat') {
        roomSessionRef.current?.releaseGroundVehicle(gv.id);
      }
      targetYaw = gv.yaw;
      currentYaw = gv.yaw;
      soldierBodyYaw = gv.yaw;
      moveRefYaw = gv.yaw;
      freeOrbitActive = false;
      targetPitch = 0;
      currentPitch = 0;
      activeVehicle = null;
      tankThermal = false;
      setFlirThermalVision(false);
      controlsRef.current.jeepThrottle = 0;
      controlsRef.current.jeepBrake = 0;
      controlsRef.current.jeepSteer = 0;
      controlsRef.current.jeepFireMg = false;
      controlsRef.current.jeepSmokeRequested = false;
      controlsRef.current.jeepThermalToggleRequested = false;
      prevJeepMissileWarn = false;
      audio.updateRadarLockAlarm(false);
      audio.updateJeepEngine(false, 0, 0, 'jeep');
      audio.stopAutoGunfire(undefined, false);
      if (camera.parent !== cameraOrbitPitch) {
        cameraOrbitPitch.add(camera);
      }
      camera.fov = cameraManager.getSoldierThirdPerson(_tpsCamPos).fov;
      camera.near = 0.1;
      camera.updateProjectionMatrix();
      playerRig.position.copy(playerPos);
      playerRig.rotation.y = soldierBodyYaw;
      cameraOrbitYaw.rotation.y = 0;
      playerRig.visible = localHp > 0;
      emitJeepHud();
      emitHealthHudSnapshot();
    };

    const exitAircraftImmediate = (
      plane: P40AircraftInstance,
      allowParachute = true
    ) => {
      const altAGL =
        plane.position.y - driveableHeightAt(plane.position.x, plane.position.z);
      _right.set(1, 0, 0).applyQuaternion(plane.root.quaternion);
      playerPos.copy(plane.position).addScaledVector(_right, 4.8);
      playerPos.x = THREE.MathUtils.clamp(playerPos.x, -WORLD_BOUNDARY, WORLD_BOUNDARY);
      playerPos.z = THREE.MathUtils.clamp(playerPos.z, -WORLD_BOUNDARY, WORLD_BOUNDARY);
      if (allowParachute && altAGL >= 4.5) {
        parachuteActive = true;
        parachuteGroup.visible = true;
        isGrounded = false;
        velocityY = -2.2;
        velocityX = plane.velocity.x * 0.2;
        velocityZ = plane.velocity.z * 0.2;
        audio.playParachuteDeploy();
      } else {
        parachuteActive = false;
        parachuteGroup.visible = false;
        isGrounded = true;
        velocityX = 0;
        velocityZ = 0;
        velocityY = 0;
        playerPos.y = driveableHeightAt(playerPos.x, playerPos.z) + eyeHeight;
      }
      plane.stopImmediately();
      if (screenModeRef.current === 'multiplayer-combat') {
        roomSessionRef.current?.releaseAircraft(plane.id);
      }
      targetYaw = plane.yaw;
      currentYaw = plane.yaw;
      soldierBodyYaw = plane.yaw;
      moveRefYaw = plane.yaw;
      freeOrbitActive = false;
      targetPitch = 0;
      currentPitch = 0;
      activeAircraft = null;
      cockpitLookYaw = 0;
      cockpitLookPitch = 0;
      controlsRef.current.flightThrottle = 0;
      controlsRef.current.flightPitch = 0;
      controlsRef.current.flightRoll = 0;
      controlsRef.current.flightFireMg = false;
      controlsRef.current.flightFireMissileRequested = false;
      controlsRef.current.flightMissileTypeToggleRequested = false;
      controlsRef.current.flightFlaresRequested = false;
      prevAircraftMissileWarn = false;
      resetAircraftLockState(true);
      audio.updateRadarLockAlarm(false);
      audio.updateAircraftEngine(false, 0, 0);
      audio.stopAutoGunfire(undefined, false);
      if (camera.parent !== cameraOrbitPitch) {
        cameraOrbitPitch.add(camera);
      }
      camera.fov = cameraManager.getSoldierThirdPerson(_tpsCamPos).fov;
      camera.near = 0.1;
      camera.updateProjectionMatrix();
      playerRig.position.copy(playerPos);
      playerRig.rotation.y = soldierBodyYaw;
      cameraOrbitYaw.rotation.y = 0;
      playerRig.visible = localHp > 0;
      emitAircraftHud();
      emitHealthHudSnapshot();
    };

    const resolveSafeRespawnPos = (
      avoidDeathSpot = true
    ): { x: number; y: number; z: number; yaw: number } => {
      const avoidPositions: Array<{ x: number; z: number }> = [];
      if (
        avoidDeathSpot &&
        Number.isFinite(deathCamAnchor.x) &&
        Number.isFinite(deathCamAnchor.z)
      ) {
        avoidPositions.push({ x: deathCamAnchor.x, z: deathCamAnchor.z });
      }
      if (screenModeRef.current === 'multiplayer-combat') {
        remoteActors.forEach((actor) => {
          if (
            actor.state.hp > 0 &&
            Number.isFinite(actor.pos.x) &&
            Number.isFinite(actor.pos.z)
          ) {
            avoidPositions.push({ x: actor.pos.x, z: actor.pos.z });
          }
        });
      }

      const chosen = pickRandomCampSpawn(avoidPositions);
      let rx = chosen.x + (Math.random() - 0.5) * 3.0;
      let rz = chosen.z + (Math.random() - 0.5) * 3.0;
      const cityInnerLimit = CITY_HALF_EXTENT - 10.0;
      rx = THREE.MathUtils.clamp(rx, -cityInnerLimit, cityInnerLimit);
      rz = THREE.MathUtils.clamp(rz, -cityInnerLimit, cityInnerLimit);

      for (let pass = 0; pass < 2; pass++) {
        const nearSegs = campEnv.spatialGrid.querySegments(rx, rz, COLLISION_FILTER_DIST);
        for (let i = 0; i < nearSegs.length; i++) {
          const seg = nearSegs[i];
          const midX = (seg.ax + seg.bx) * 0.5;
          const midZ = (seg.az + seg.bz) * 0.5;
          const halfSpan = Math.hypot(seg.bx - seg.ax, seg.bz - seg.az) * 0.5 + COLLISION_FILTER_DIST;
          if (Math.abs(rx - midX) > halfSpan || Math.abs(rz - midZ) > halfSpan) continue;
          [rx, rz] = resolveSegmentCollision(rx, rz, playerRadius + 0.35, seg);
        }
        const nearBoxes = campEnv.spatialGrid.queryBoxes2D(rx, rz, COLLISION_FILTER_DIST);
        for (let i = 0; i < nearBoxes.length; i++) {
          const wb = nearBoxes[i];
          const range = COLLISION_FILTER_DIST + wb.halfW + wb.halfD;
          if (Math.abs(rx - wb.cx) > range || Math.abs(rz - wb.cz) > range) continue;
          [rx, rz] = resolveBoxCollision2D(rx, rz, playerRadius + 0.35, wb);
        }
        const nearCircles = campEnv.spatialGrid.queryCircles2D(rx, rz, COLLISION_FILTER_DIST);
        for (let i = 0; i < nearCircles.length; i++) {
          const wc = nearCircles[i];
          const range = COLLISION_FILTER_DIST + wc.radius;
          if (Math.abs(rx - wc.cx) > range || Math.abs(rz - wc.cz) > range) continue;
          [rx, rz] = resolveCircleCollision2D(rx, rz, playerRadius + 0.35, wc);
        }
        for (let i = 0; i < campEnv.aircrafts.length; i++) {
          const a = campEnv.aircrafts[i];
          if (!a.root.visible) continue;
          if (a.position.y - driveableHeightAt(a.position.x, a.position.z) > 4.0) continue;
          [rx, rz] = resolveBoxCollision2D(rx, rz, playerRadius + 0.6, {
            cx: a.position.x,
            cz: a.position.z,
            halfW: 1.45,
            halfD: 4.55,
            rotY: a.yaw,
          });
        }
        for (let i = 0; i < campEnv.groundVehicles.length; i++) {
          const gv = campEnv.groundVehicles[i];
          if (!gv.root.visible) continue;
          [rx, rz] = resolveBoxCollision2D(rx, rz, playerRadius + 0.6, {
            cx: gv.position.x,
            cz: gv.position.z,
            halfW: gv.halfW,
            halfD: gv.halfD,
            rotY: gv.yaw,
          });
        }
        rx = THREE.MathUtils.clamp(rx, -cityInnerLimit, cityInnerLimit);
        rz = THREE.MathUtils.clamp(rz, -cityInnerLimit, cityInnerLimit);
      }

      const yawToCenter = rz > 320 ? 0 : Math.atan2(-rx, -rz);
      return {
        x: rx,
        y: driveableHeightAt(rx, rz) + eyeHeight,
        z: rz,
        yaw: Number.isFinite(yawToCenter) ? yawToCenter : 0,
      };
    };

    const deepCleanScreenFilters = () => {
      try {
        document.body.style.filter = 'none';
        document.body.style.backdropFilter = 'none';
        if (!flirThermalActive) {
          renderer.domElement.style.filter = 'none';
        }
        renderer.domElement.style.backdropFilter = 'none';
        document
          .querySelectorAll<HTMLElement>('.death-overlay, .blur-effect, #death-screen')
          .forEach((el) => {
            el.style.display = 'none';
            el.style.opacity = '0';
            el.style.filter = 'none';
            el.style.backdropFilter = 'none';
          });
      } catch {
        // Ignore DOM cleanup errors
      }
    };

    let explosionShakeTimer = 0;
    let explosionShakeDuration = 0.34;
    let explosionShakeIntensity = 0;

    const triggerExplosionCameraShake = (distanceMeters: number, maxRange = 30) => {
      if (!Number.isFinite(distanceMeters) || distanceMeters >= maxRange) return;
      const falloff = Math.max(0, 1 - distanceMeters / maxRange);
      const strength = Math.min(1, falloff * falloff * 1.15);
      if (strength <= 0.02) return;
      if (strength >= explosionShakeIntensity * 0.7 || explosionShakeTimer <= 0) {
        explosionShakeIntensity = strength;
        explosionShakeDuration = 0.28 + strength * 0.14;
        explosionShakeTimer = explosionShakeDuration;
      }
    };

    const syncAllEntitySpatialAudio = () => {
      if (audioListener.parent !== camera) {
        camera.add(audioListener);
      }
      if (!effectsReady) return;
      const inMpNow = screenModeRef.current === 'multiplayer-combat';
      for (let i = 0; i < campEnv.groundVehicles.length; i++) {
        const gv = campEnv.groundVehicles[i];
        const isPl = gv === activeVehicle;
        const remoteDriver = inMpNow && Boolean(remoteVehiclesRef.current[i]?.driverId);
        const moving = Math.abs(gv.speed) > 0.35;
        const vehActive =
          !localVehicleDestroyed[i] &&
          gv.root.visible &&
          (isPl || remoteDriver || moving);
        const thr = isPl ? activeVehicleThrottle : moving ? 0.65 : 0.15;
        audio.syncGroundVehicleAudio(i, gv.root, vehActive, thr, gv.speed, gv.kind);
      }
      for (let i = 0; i < campEnv.aircrafts.length; i++) {
        const ac = campEnv.aircrafts[i];
        const isPl = ac === activeAircraft;
        const remotePilot = inMpNow && Boolean(remoteAircraftsRef.current[i]?.pilotId);
        const acActive =
          !localAircraftDestroyed[i] &&
          ac.root.visible &&
          (isPl || remotePilot || ac.speed > 2 || ac.throttle > 0.05);
        const thr = isPl ? ac.throttle : Math.max(ac.throttle, ac.speed > 2 ? 0.65 : 0);
        audio.syncAircraftAudio(i, ac.root, acActive, thr, ac.speed);
      }
      audio.syncAc130SpatialAudio(ac130Airborne.root, ac130AudioActiveNow);
      const localDroneActive =
        (dronePhase === 'launching' || dronePhase === 'fpv') && flyingDrone.root.visible;
      audio.syncDroneSpatialAudio(
        'local_drone',
        flyingDrone.root,
        localDroneActive,
        dronePhase === 'launching' ? 0.6 : controlsRef.current.droneBoost ? 0.95 : 0.45,
        false
      );
      for (let di = 0; di < divingDrones.length; di++) {
        const dd = divingDrones[di];
        audio.syncDroneSpatialAudio(
          `dive_${di}`,
          dd.mesh.root,
          dd.active && dd.mesh.root.visible,
          1.0,
          true
        );
      }
    };

    const updateSunShadowFocus = (fx: number, fz: number) => {
      if (isSoftwareGl || !sunLight.castShadow) return;
      // Snap shadow camera center to 2m texel steps so shadows stay flicker-free while moving
      const sx = Math.round(fx / 2) * 2;
      const sz = Math.round(fz / 2) * 2;
      if (
        Math.abs(sunLight.target.position.x - sx) > 0.1 ||
        Math.abs(sunLight.target.position.z - sz) > 0.1
      ) {
        sunLight.target.position.set(sx, 0, sz);
        sunLight.position.copy(sunLight.target.position).add(_daySunPos);
        sunLight.target.updateMatrixWorld();
        sunLight.updateMatrixWorld();
      }
    };

    let spatialAudioAccum = 0;
    const renderSceneClean = (dt: number) => {
      camera.updateMatrixWorld();
      if (dt > 0) {
        spatialAudioAccum += dt;
        if (spatialAudioAccum >= 0.066) {
          spatialAudioAccum = 0;
          syncAllEntitySpatialAudio();
        }
      }
      camera.getWorldPosition(_shadowFocus);
      skyDome.position.copy(_shadowFocus);
      camera.getWorldDirection(_camSunForward);
      const lookAheadDist =
        _shadowFocus.y > 40 ? Math.min(260, _shadowFocus.y * 0.7) : 14;
      updateSunShadowFocus(
        _shadowFocus.x + _camSunForward.x * lookAheadDist,
        _shadowFocus.z + _camSunForward.z * lookAheadDist
      );
      const glareEl = sunGlareElRef.current;
      if (glareEl) {
        const sunDot = Math.max(0, _camSunForward.dot(_daySunDir));
        const showGlare =
          screenModeRef.current !== 'menu' &&
          screenModeRef.current !== 'multiplayer-lobby' &&
          !isPausedRef.current &&
          !isIndoorsNow &&
          !activeAircraft &&
          !ac130PlayerActive &&
          dronePhase !== 'fpv' &&
          sunDot > 0.78;
        const targetGlare = showGlare
          ? Math.min(0.16, Math.pow((sunDot - 0.78) / 0.22, 2) * 0.16)
          : 0;
        const glareDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
        sunGlareSmooth =
          glareDt > 0
            ? THREE.MathUtils.damp(sunGlareSmooth, targetGlare, 5.5, glareDt)
            : targetGlare;
        if (sunGlareSmooth < 0.002) {
          sunGlareSmooth = 0;
          if (glareEl.style.opacity !== '0') glareEl.style.opacity = '0';
        } else {
          glareEl.style.opacity = sunGlareSmooth.toFixed(3);
        }
      }
      if (muzzleFlashTimer > 0 && Number.isFinite(dt)) {
        muzzleFlashTimer = Math.max(0, muzzleFlashTimer - dt);
        muzzleFlashLight.intensity =
          muzzleFlashTimer > 0 ? muzzleFlashPeakIntensity * (muzzleFlashTimer / 0.055) : 0;
      } else if (muzzleFlashLight.intensity > 0) {
        muzzleFlashLight.intensity = 0;
      }
      if (explosionShakeTimer > 0 && Number.isFinite(dt)) {
        explosionShakeTimer = Math.max(0, explosionShakeTimer - dt);
        const progress = explosionShakeTimer / Math.max(0.05, explosionShakeDuration);
        const amp = explosionShakeIntensity * progress * 0.14;
        const sx = (Math.random() - 0.5) * 2 * amp;
        const sy = (Math.random() - 0.5) * 2 * amp;
        const savedX = camera.position.x;
        const savedY = camera.position.y;
        camera.position.x += sx;
        camera.position.y += sy;
        cinematicPipeline.render(scene, camera, {
          exposure: renderer.toneMappingExposure,
          timeSec: totalElapsedSec,
          bypassPostFx:
            isSoftwareGl || flirThermalActive || ac130Thermal || droneThermal || tankThermal,
        });
        camera.position.x = savedX;
        camera.position.y = savedY;
        if (explosionShakeTimer <= 0) {
          explosionShakeIntensity = 0;
        }
      } else {
        cinematicPipeline.render(scene, camera, {
          exposure: renderer.toneMappingExposure,
          timeSec: totalElapsedSec,
          bypassPostFx:
            isSoftwareGl || flirThermalActive || ac130Thermal || droneThermal || tankThermal,
        });
      }
      // Mid-frame dynamic DPR resizing was removed because calling renderer.setPixelRatio()
      // right after render() reallocates and clears the WebGL drawing buffer, causing a blank
      // screen flash every few seconds during gameplay. DPR stays locked to graphics quality.
      hasRenderedFirstFrame = true;
      dismissLoadingAfterFirstRender();
    };

    const respawnLocalSoldier = () => {
      setFlirThermalVision(false);
      ac130Thermal = false;
      droneThermal = false;
      tankThermal = false;
      if (ac130PlayerActive) {
        exitAc130Immediate(true);
      }
      deepCleanScreenFilters();
      clearRespawnWatchdog();
      explosionShakeTimer = 0;
      explosionShakeIntensity = 0;
      // Reset core health/timer state FIRST so nothing can keep the player trapped dead
      localHp = SOLDIER_MAX_HP;
      localRespawnTimer = 0;
      localRespawnAtMs = 0;
      damageFlashNonce = 0;
      lastDamageAmount = 0;
      lastDamageAngleRad = null;
      lastRespawnServerMs = getServerNowMs();
      remoteHitQueueRef.current.length = 0;
      forcePlayerSyncNext = true;

      // Release any stale vehicle/aircraft references safely
      if (activeVehicle) {
        try {
          exitGroundVehicleImmediate(activeVehicle);
        } catch {
          activeVehicle = null;
        }
      }
      if (activeAircraft) {
        try {
          exitAircraftImmediate(activeAircraft, false);
        } catch {
          activeAircraft = null;
        }
      }
      parachuteActive = false;
      parachuteGroup.visible = false;

      const ctrl = controlsRef.current;
      ctrl.aiming = false;
      ctrl.firing = false;
      ctrl.fireTapQueued = false;
      ctrl.crouching = false;
      ctrl.prone = false;
      ctrl.jumpRequested = false;
      ctrl.reloadRequested = false;
      ctrl.jeepEnterExitRequested = false;
      ctrl.flightEnterExitRequested = false;
      ctrl.flightThrottle = 0;
      ctrl.flightPitch = 0;
      ctrl.flightRoll = 0;
      ctrl.flightFireMg = false;
      ctrl.flightFireMissileRequested = false;
      ctrl.flightMissileTypeToggleRequested = false;
      ctrl.flightFlaresRequested = false;
      ctrl.jeepThrottle = 0;
      ctrl.jeepBrake = 0;
      ctrl.jeepSteer = 0;
      ctrl.jeepFireMg = false;
      ctrl.jeepSmokeRequested = false;
      prevJeepMissileWarn = false;
      prevAircraftMissileWarn = false;
      resetAircraftLockState(true);
      wasAimActiveUi = false;

      const safePos = resolveSafeRespawnPos(true);
      playerPos.set(safePos.x, safePos.y, safePos.z);
      velocityX = 0;
      velocityZ = 0;
      velocityY = 0;
      soldierStamina = 1;
      isGrounded = true;
      isJumpAirborne = false;
      ctrl.prone = false;
      targetYaw = safePos.yaw;
      currentYaw = safePos.yaw;
      soldierBodyYaw = safePos.yaw;
      moveRefYaw = safePos.yaw;
      freeOrbitActive = false;
      prevYaw = safePos.yaw;
      targetPitch = 0;
      currentPitch = 0;
      yawInertia = 0;
      pitchInertia = 0;
      aimBlend = 0;
      crouchBlend = 0;
      proneBlend = 0;
      cameraRecoilPitch = 0;
      cameraRecoilYaw = 0;
      combatStanceBlend = 0;
      smoothCamDistScale = 1;
      prevWantsToFire = false;
      pendingRaiseShot = false;
      pendingRaiseShotTimer = 0;
      fireCooldown = 0;
      firePoseHoldTimer = 0;
      reloading = false;
      reloadTimer = 0;
      reloadHudTimer = 0;
      ammoByWeapon[activeWeapon] = WEAPON_SPECS[activeWeapon].maxAmmo;
      weapons.syncAmmoState(activeWeapon, ammoByWeapon[activeWeapon]);

      playerRig.position.copy(playerPos);
      playerRig.rotation.y = soldierBodyYaw;
      weaponAimPivot.position.y = 0;
      weaponAimPivot.rotation.x = currentPitch;
      cameraOrbitYaw.position.y = 0;
      cameraOrbitYaw.rotation.y = 0;
      cameraOrbitPitch.rotation.x = currentPitch;
      playerRig.visible = true;
      weapons.root.visible = true;
      soldier.setFirstPersonAdsHide(false);
      if (camera.parent !== cameraOrbitPitch) {
        cameraOrbitPitch.add(camera);
      }
      camera.position.copy(_tpsCamPos);
      camera.rotation.set(0, 0, 0);
      camera.fov = cameraManager.getSoldierThirdPerson(_tpsCamPos).fov;
      camera.near = 0.1;
      camera.updateProjectionMatrix();

      try {
        audio.stopFootsteps();
        audio.stopAutoGunfire(undefined, false);
        audio.updateRadarLockAlarm(false);
        audio.updateAircraftEngine(false, 0, 0);
        audio.updateJeepEngine(false, 0, 0, 'jeep');
      } catch {
        // Ignore audio errors during respawn
      }

      try {
        resetJokrLockState(true);
        onCrouchChangeRef.current?.(false);
        onProneChangeRef.current?.(false);
        onAimActiveChangeRef.current?.(false);
        notifyWeaponHud();
        emitAircraftHud();
        emitJeepHud();
        emitHealthHudSnapshot();
        onMpNoticeRef.current?.('تمت إعادة الانتشار داخل المعسكر');
      } catch {
        // Never allow UI notification errors to interrupt respawn
      }
      deepCleanScreenFilters();
    };

    const armRespawnWatchdog = () => {
      clearRespawnWatchdog();
      respawnWatchdogId = window.setTimeout(() => {
        respawnWatchdogId = 0;
        if (!disposed && localHp <= 0 && screenModeRef.current !== 'multiplayer-combat') {
          respawnLocalSoldier();
        }
      }, SOLDIER_RESPAWN_MS + 120);
    };

    const computeDamageAngleFromOrigin = (
      originPos?: THREE.Vector3
    ): number | null => {
      if (!originPos) return null;
      const refPos = activeVehicle
        ? activeVehicle.position
        : activeAircraft
          ? activeAircraft.position
          : playerPos;
      const ax = originPos.x - refPos.x;
      const az = originPos.z - refPos.z;
      if (ax * ax + az * az < 0.04) return null;
      camera.getWorldDirection(_dmgFwd);
      const fl = Math.hypot(_dmgFwd.x, _dmgFwd.z);
      if (fl < 1e-4) return null;
      const fx = _dmgFwd.x / fl;
      const fz = _dmgFwd.z / fl;
      const rx = -fz;
      const rz = fx;
      const fwdDot = ax * fx + az * fz;
      const rightDot = ax * rx + az * rz;
      return Math.atan2(rightDot, fwdDot);
    };

    const applyLocalSoldierDamage = (
      dmg: number,
      isBlast = false,
      hitZone?: HitZone,
      attackerMeta?: {
        attackerId?: string;
        attackerName?: string;
        weaponId?: string;
        originPos?: THREE.Vector3;
      }
    ) => {
      if (localHp <= 0 || dmg <= 0) return;
      if (dronePhase !== 'idle') {
        flyingDrone.root.visible = false;
        audio.updateDroneBuzz(false, 0);
        if (activeDroneId && screenModeRef.current === 'multiplayer-combat') {
          roomSessionRef.current?.removeDrone(activeDroneId);
        }
        activeDroneId = '';
        dronePhase = 'idle';
        dronePhaseTimer = 0;
        returnCameraFromDrone();
        onMpNoticeRef.current?.('تتعرض للهجوم! تمت استعادة التحكم بالجندي');
      }
      localHp = Math.max(0, localHp - dmg);
      lastDamageAmount = Math.round(dmg);
      lastDamageAngleRad = computeDamageAngleFromOrigin(attackerMeta?.originPos);
      damageFlashNonce += 1;
      triggerHaptic('damage', mobileSettingsRef.current.hapticsEnabled);

      if (localHp <= 0) {
        // Emit multiplayer kill feed notification & record death + open Tactical Deploy Map
        if (screenModeRef.current === 'multiplayer-combat') {
          localDeathsRef.current += 1;
          if (
            attackerMeta?.attackerId &&
            attackerMeta.attackerId !== localPlayerIdRef.current
          ) {
            roomSessionRef.current?.emitKillFeedEvent(
              attackerMeta.attackerId,
              attackerMeta.attackerName || 'مقاتل',
              localPlayerIdRef.current,
              localPlayerNameRef.current,
              attackerMeta.weaponId
            );
          }
          deepCleanScreenFilters();
          localRespawnTimer = 0;
          localRespawnAtMs = 0;
          forcePlayerSyncNext = true;
          remoteHitQueueRef.current.length = 0;
          window.clearTimeout(pendingDeployScreenTimerRef.current);
          pendingDeployScreenTimerRef.current = window.setTimeout(() => {
            if (
              !disposed &&
              screenModeRef.current === 'multiplayer-combat' &&
              !mpMatchFrozenRef.current
            ) {
              onRequestDeployScreenRef.current?.();
            }
          }, 1100);
        } else {
          // Arm respawn deadline & watchdog when soldier goes down in SP training
          deepCleanScreenFilters();
          localRespawnTimer = SOLDIER_RESPAWN_MS / 1000;
          localRespawnAtMs = Date.now() + SOLDIER_RESPAWN_MS;
          armRespawnWatchdog();
          forcePlayerSyncNext = true;
          remoteHitQueueRef.current.length = 0;
        }

        const srcAnchor = activeAircraft
          ? activeAircraft.position
          : activeVehicle
            ? activeVehicle.position
            : playerPos;
        if (
          Number.isFinite(srcAnchor.x) &&
          Number.isFinite(srcAnchor.y) &&
          Number.isFinite(srcAnchor.z)
        ) {
          deathCamAnchor.copy(srcAnchor);
        }

        const ctrl = controlsRef.current;
        ctrl.aiming = false;
        ctrl.firing = false;
        ctrl.fireTapQueued = false;
        ctrl.crouching = false;
        ctrl.prone = false;
        ctrl.jumpRequested = false;
        ctrl.reloadRequested = false;
        ctrl.jeepEnterExitRequested = false;
        ctrl.flightEnterExitRequested = false;
        wasAimActiveUi = false;
        weapons.root.visible = true;
        soldier.setFirstPersonAdsHide(false);
        try {
          onCrouchChangeRef.current?.(false);
          onProneChangeRef.current?.(false);
          onAimActiveChangeRef.current?.(false);
          audio.stopFootsteps();
          audio.stopAutoGunfire(undefined, false);
          audio.updateRadarLockAlarm(false);
        } catch {
          // Ignore
        }

        if (activeVehicle) {
          try {
            exitGroundVehicleImmediate(activeVehicle);
          } catch {
            activeVehicle = null;
          }
        }
        if (activeAircraft) {
          try {
            exitAircraftImmediate(activeAircraft, false);
          } catch {
            activeAircraft = null;
          }
        }
        parachuteActive = false;
        parachuteGroup.visible = false;
        playerRig.visible = false;
        try {
          onMpNoticeRef.current?.(
            hitZone === 'head'
              ? 'إصابة قاتلة في الرأس! جاري إعادة الانتشار...'
              : 'تمت إصابتك! جاري إعادة الانتشار...'
          );
        } catch {
          // Ignore
        }
      }

      try {
        audio.playPlayerHurtSound(dmg >= 35 || isBlast);
        if (hitZone === 'head') {
          audio.playHeadshotKill();
        } else if (isBlast) {
          audio.playImpact(false, 1.4);
        }
      } catch {
        // Never allow audio failure to interrupt damage or respawn handling
      }
      emitHealthHudSnapshot();
    };

    let blastRecursionDepth = 0;

    const triggerVehicleDestruction = (
      kind: 'ground' | 'aircraft',
      index: number,
      isFromRemote = false
    ) => {
      const inMp = screenModeRef.current === 'multiplayer-combat';
      const nowMs = getServerNowMs();
      const respawnDelayMs = inMp ? VEHICLE_RESPAWN_MS : 15000;

      if (kind === 'ground') {
        if (localVehicleDestroyed[index]) return;
        const gv = campEnv.groundVehicles[index];
        localVehicleHp[index] = 0;
        localVehicleDestroyed[index] = true;
        localVehicleRespawnAt[index] = nowMs + respawnDelayMs;
        _boomPosTmp.set(
          gv.position.x,
          gv.position.y + 1.0,
          gv.position.z
        );
        const wasInside = activeVehicle === gv;
        if (wasInside) {
          exitGroundVehicleImmediate(gv);
          deathCamAnchor.copy(_boomPosTmp);
        }
        gv.setDestroyedState(true);
        const debrisKind: DebrisVehicleKind = gv.kind === 'jeep' ? 'jeep' : 'heavy';
        try {
          camera.updateMatrixWorld();
          camera.getWorldPosition(_camAudioWorld);
          const boomDist = _boomPosTmp.distanceTo(_camAudioWorld);
          deepCleanScreenFilters();
          triggerExplosionCameraShake(boomDist, 36);
          vehicleExplosions.spawn(_boomPosTmp, resolveVehicleExplosionTier(debrisKind));
          debrisPhysics.spawnVehicleDebris(_boomPosTmp, debrisKind, gv.yaw);
          audio.playExplosion(boomDist, 1.45, _boomPosTmp);
        } catch {
          // Never allow explosion VFX/audio errors to skip player death & respawn
        }
        if (wasInside) {
          applyLocalSoldierDamage(SOLDIER_MAX_HP, true);
        }
        if (!isFromRemote) {
          if (inMp) {
            roomSessionRef.current?.destroyGroundVehicleOrDamage(
              index,
              0,
              true,
              {
                x: gv.position.x,
                y: gv.position.y,
                z: gv.position.z,
                yaw: gv.yaw,
              },
              localVehicleMaxHp[index]
            );
            roomSessionRef.current?.emitCombatEvent({
              kind: 'explosion',
              ox: _boomPosTmp.x,
              oy: _boomPosTmp.y,
              oz: _boomPosTmp.z,
              dx: 0,
              dy: 1,
              dz: 0,
              debrisKind,
              blastRadius: PROXIMITY_BLAST_RADIUS,
            });
          }
          if (blastRecursionDepth < 3) {
            handleProjectileExplosion(_boomPosTmp, false, 260, {
              kind: 'ground',
              index,
            });
          }
        }
      } else {
        if (localAircraftDestroyed[index]) return;
        const ac = campEnv.aircrafts[index];
        localAircraftHp[index] = 0;
        localAircraftDestroyed[index] = true;
        localAircraftRespawnAt[index] = nowMs + respawnDelayMs;
        _boomPosTmp.copy(ac.position);
        const wasInside = activeAircraft === ac;
        if (wasInside) {
          exitAircraftImmediate(ac, false);
          deathCamAnchor.copy(_boomPosTmp);
        }
        ac.setDestroyedState(true);
        try {
          camera.updateMatrixWorld();
          camera.getWorldPosition(_camAudioWorld);
          const boomDist = _boomPosTmp.distanceTo(_camAudioWorld);
          deepCleanScreenFilters();
          triggerExplosionCameraShake(boomDist, 36);
          vehicleExplosions.spawn(_boomPosTmp, 'f16');
          debrisPhysics.spawnVehicleDebris(_boomPosTmp, 'aircraft', ac.yaw);
          audio.playExplosion(boomDist, 1.6, _boomPosTmp);
        } catch {
          // Never allow explosion VFX/audio errors to skip player death & respawn
        }
        if (wasInside) {
          applyLocalSoldierDamage(SOLDIER_MAX_HP, true);
        }
        if (!isFromRemote) {
          if (inMp) {
            roomSessionRef.current?.destroyAircraftOrDamage(
              index,
              0,
              true,
              {
                x: ac.position.x,
                y: ac.position.y,
                z: ac.position.z,
                yaw: ac.yaw,
              },
              localAircraftMaxHp[index]
            );
            roomSessionRef.current?.emitCombatEvent({
              kind: 'explosion',
              ox: _boomPosTmp.x,
              oy: _boomPosTmp.y,
              oz: _boomPosTmp.z,
              dx: 0,
              dy: 1,
              dz: 0,
              debrisKind: 'aircraft',
              blastRadius: PROXIMITY_BLAST_RADIUS,
            });
          }
          if (blastRecursionDepth < 3) {
            handleProjectileExplosion(_boomPosTmp, false, 260, {
              kind: 'aircraft',
              index,
            });
          }
        }
      }
      emitHealthHudSnapshot();
    };

    const applyVehicleDamage = (
      kind: 'ground' | 'aircraft',
      index: number,
      dmg: number,
      originPos?: THREE.Vector3
    ) => {
      if (dmg <= 0) return;
      const inMp = screenModeRef.current === 'multiplayer-combat';
      if (kind === 'ground') {
        if (localVehicleDestroyed[index]) return;
        const gv = campEnv.groundVehicles[index];
        const nextHp = Math.max(0, localVehicleHp[index] - dmg);
        localVehicleHp[index] = nextHp;
        if (nextHp <= 0) {
          triggerVehicleDestruction('ground', index, false);
          return;
        }
        if (activeVehicle === gv) {
          lastDamageAmount = Math.round(dmg);
          lastDamageAngleRad = computeDamageAngleFromOrigin(originPos);
          damageFlashNonce += 1;
          emitHealthHudSnapshot();
        }
        if (inMp) {
          roomSessionRef.current?.destroyGroundVehicleOrDamage(
            index,
            nextHp,
            false,
            {
              x: gv.position.x,
              y: gv.position.y,
              z: gv.position.z,
              yaw: gv.yaw,
            },
            localVehicleMaxHp[index]
          );
        }
      } else {
        if (localAircraftDestroyed[index]) return;
        const ac = campEnv.aircrafts[index];
        const nextHp = Math.max(0, localAircraftHp[index] - dmg);
        localAircraftHp[index] = nextHp;
        if (nextHp <= 0) {
          triggerVehicleDestruction('aircraft', index, false);
          return;
        }
        if (activeAircraft === ac) {
          lastDamageAmount = Math.round(dmg);
          damageFlashNonce += 1;
          emitHealthHudSnapshot();
        }
        if (inMp) {
          roomSessionRef.current?.destroyAircraftOrDamage(
            index,
            nextHp,
            false,
            {
              x: ac.position.x,
              y: ac.position.y,
              z: ac.position.z,
              yaw: ac.yaw,
            },
            localAircraftMaxHp[index]
          );
        }
      }
    };

    const triggerBulletWhizBy = (distanceMeters: number) => {
      if (
        localHp <= 0 ||
        !Number.isFinite(distanceMeters) ||
        distanceMeters < 0.4 ||
        distanceMeters > 2.5
      ) {
        return;
      }
      try {
        audio.playBulletWhizBy(distanceMeters);
      } catch {
        // Ignore transient audio failure
      }
      try {
        onBulletWhizByRef.current?.(distanceMeters);
      } catch {
        // Ignore UI callback failure
      }
    };

    const handleProjectileImpact = (
      isMetal: boolean,
      hitPoint: THREE.Vector3,
      hitBox?: SolidBox3D,
      isRemote = false
    ) => {
      audio.playImpact(isMetal, hitPoint.distanceTo(_camAudioWorld), hitPoint);
      if (isRemote || !hitBox) return;
      const target = boxToVehicleMap.get(hitBox);
      if (!target) return;
      const vehKind =
        target.kind === 'aircraft'
          ? 'aircraft'
          : campEnv.groundVehicles[target.index].kind;
      const dmg = activeVehicle
        ? 22
        : activeAircraft
          ? 24
          : computeVehicleBulletDamage(activeWeapon, vehKind);
      if (dmg <= 0) return;
      applyVehicleDamage(target.kind, target.index, dmg);
      lastHitZone = 'torso';
      hitMarkerNonce += 1;
      audio.playBodyHitConfirm(false);
      emitHealthHudSnapshot();
    };

    const handleProjectileExplosion = (
      boomPos: THREE.Vector3,
      isRemote = false,
      ac130WeaponOrMaxDmg: number | Ac130WeaponId | 'shahed' = 315,
      skipEntity?: { kind: 'ground' | 'aircraft'; index: number }
    ) => {
      if (
        !Number.isFinite(boomPos.x) ||
        !Number.isFinite(boomPos.y) ||
        !Number.isFinite(boomPos.z)
      ) {
        return;
      }
      const isShahedBlast = ac130WeaponOrMaxDmg === 'shahed';
      const ac130Wpn =
        typeof ac130WeaponOrMaxDmg === 'string' && !isShahedBlast
          ? ac130WeaponOrMaxDmg
          : undefined;
      const blastRadius = isShahedBlast
        ? 32
        : ac130Wpn === '105mm'
          ? 28
          : ac130Wpn === '40mm'
            ? 18
            : ac130Wpn === '25mm'
              ? 9
              : PROXIMITY_BLAST_RADIUS;
      const maxSoldierDmg = isShahedBlast
        ? 220
        : ac130Wpn === '105mm'
          ? 160
          : ac130Wpn === '40mm'
            ? 110
            : ac130Wpn === '25mm'
              ? 45
              : 135;
      const maxVehicleBlastDmg = isShahedBlast
        ? 450
        : typeof ac130WeaponOrMaxDmg === 'number'
          ? ac130WeaponOrMaxDmg
          : ac130Wpn === '105mm'
            ? 245
            : ac130Wpn === '40mm'
              ? 115
              : 35;
      const audioBlastScale = isShahedBlast
        ? 3.6
        : ac130Wpn === '105mm'
          ? 4.25
          : ac130Wpn === '40mm'
            ? 1.95
            : ac130Wpn === '25mm'
              ? 0.72
              : 1;

      camera.updateMatrixWorld();
      camera.getWorldPosition(_camAudioWorld);
      const boomDist = boomPos.distanceTo(_camAudioWorld);
      deepCleanScreenFilters();
      if (Number.isFinite(boomDist)) {
        if (!skipEntity) {
          audio.playExplosion(boomDist, audioBlastScale, boomPos);
        }
        triggerExplosionCameraShake(
          boomDist,
          isShahedBlast
            ? 280
            : ac130Wpn === '105mm'
              ? 360
              : ac130Wpn === '40mm'
                ? 140
                : 34
        );
      }
      if (isRemote) return;

      if (
        screenModeRef.current === 'multiplayer-combat' &&
        blastRecursionDepth <= 1
      ) {
        roomSessionRef.current?.emitSoundEvent(
          audioBlastScale > 1.8 || Boolean(skipEntity) ? 'explosion_heavy' : 'explosion',
          boomPos.x,
          boomPos.y,
          boomPos.z
        );
      }

      blastRecursionDepth += 1;
      try {
        const inMp = screenModeRef.current === 'multiplayer-combat';
        const session = inMp ? roomSessionRef.current : null;
        let ac130RegisteredHit = false;

        // 1. Proximity blast damage to local soldier on foot
        if (!activeVehicle && !activeAircraft && !ac130PlayerActive && localHp > 0) {
          const dLocal = playerPos.distanceTo(boomPos);
          const localBlastDmg = computeBlastDamage(
            dLocal,
            maxSoldierDmg,
            blastRadius,
            SOLDIER_INSTANT_KILL_BLAST_RADIUS
          );
          if (localBlastDmg > 0) {
            applyLocalSoldierDamage(localBlastDmg, true, undefined, {
              originPos: boomPos,
            });
          }
        }

        // 2. Proximity blast damage to remote soldiers (multiplayer — zero friendly fire)
        if (session) {
          remoteActors.forEach((actor) => {
            if (
              actor.state.hp <= 0 ||
              actor.state.vehicleKind !== 'none' ||
              isAlliedRemoteActor(actor)
            ) {
              return;
            }
            const d = actor.pos.distanceTo(boomPos);
            const dmg = computeBlastDamage(
              d,
              maxSoldierDmg,
              blastRadius,
              SOLDIER_INSTANT_KILL_BLAST_RADIUS
            );
            if (dmg > 0) {
              session.emitPlayerHit(
                actor.id,
                dmg,
                undefined,
                localPlayerNameRef.current,
                ac130Wpn || activeWeapon
              );
              audio.playTargetHit(dmg >= 90);
              if (ac130Wpn) ac130RegisteredHit = true;
            }
          });
        }

        // 2b. Proximity blast damage to Training / Backfill AI Bots
        if (
          screenModeRef.current === 'training' ||
          screenModeRef.current === 'multiplayer-combat'
        ) {
          aiBotSystem.applyBlastDamage(boomPos, blastRadius, maxSoldierDmg);
        }

        // 3. Proximity blast damage to all ground vehicles
        for (let i = 0; i < campEnv.groundVehicles.length; i++) {
          if (skipEntity?.kind === 'ground' && skipEntity.index === i) continue;
          if (ac130Wpn && isAlliedGroundVehicle(i)) continue;
          const gv = campEnv.groundVehicles[i];
          if (localVehicleDestroyed[i]) continue;
          const centerDist = gv.position.distanceTo(boomPos);
          const surfaceDist = Math.max(0, centerDist - gv.collisionRadius * 0.65);
          if (surfaceDist < blastRadius) {
            const dmg = computeBlastDamage(
              surfaceDist,
              maxVehicleBlastDmg,
              blastRadius
            );
            if (dmg > 0) {
              applyVehicleDamage('ground', i, dmg);
              if (ac130Wpn) ac130RegisteredHit = true;
            }
          }
        }

        // 4. Proximity blast damage to all aircrafts
        for (let i = 0; i < campEnv.aircrafts.length; i++) {
          if (skipEntity?.kind === 'aircraft' && skipEntity.index === i) continue;
          const ac = campEnv.aircrafts[i];
          if (localAircraftDestroyed[i]) continue;
          const centerDist = ac.position.distanceTo(boomPos);
          const surfaceDist = Math.max(0, centerDist - 2.4);
          if (surfaceDist < blastRadius) {
            const dmg = computeBlastDamage(
              surfaceDist,
              maxVehicleBlastDmg,
              blastRadius
            );
            if (dmg > 0) {
              applyVehicleDamage('aircraft', i, dmg);
              if (ac130Wpn) ac130RegisteredHit = true;
            }
          }
        }

        if (ac130RegisteredHit && ac130PlayerActive) {
          ac130HitMarkerNonce += 1;
          audio.playAc130Hitmarker();
          emitAc130Hud();
        }
      } finally {
        blastRecursionDepth = Math.max(0, blastRecursionDepth - 1);
      }
    };

    const startReload = () => {
      if (reloading) return;
      const spec = WEAPON_SPECS[activeWeapon];
      const missing = spec.maxAmmo - ammoByWeapon[activeWeapon];
      if (missing <= 0) return;
      controlsRef.current.aiming = false;
      firePoseHoldTimer = 0;
      reloading = true;
      reloadTimer = 0;
      reloadRoundsToLoad = missing;
      reloadRoundsInserted = 0;
      reloadDurationSec =
        spec.weaponClass === 'shotgun'
          ? Math.max(0.85, missing * 0.42 + 0.42)
          : Math.max(0.2, spec.reloadDuration);
      reloadStageMagOutPlayed = false;
      reloadStageMagInPlayed = false;
      reloadStageBeltPlayed = false;
      reloadStageBoltPlayed = false;
      notifyWeaponHud();
    };

    const updateVehicleGroundEffects = (dt: number) => {
      // 1. P-40 rolling tracks & puddle splashes
      for (let i = 0; i < campEnv.aircrafts.length; i++) {
        const p40 = campEnv.aircrafts[i];
        const altAGL = p40.position.y - driveableHeightAt(p40.position.x, p40.position.z);
        if (!p40.gearDown || altAGL > 2.2 || p40.speed < 0.8) continue;
        aircraftTrackAccum[i] += p40.speed * dt;
        if (aircraftTrackAccum[i] >= 1.15) {
          aircraftTrackAccum[i] = 0;
          const cosY = Math.cos(p40.yaw);
          const sinY = Math.sin(p40.yaw);
          let hitWater = false;
          for (const side of [-1, 1]) {
            const wx = p40.position.x + cosY * (side * 1.48) - sinY * -1.35;
            const wz = p40.position.z - sinY * (side * 1.48) - cosY * -1.35;
            const wq = queryWaterAt(wx, wz, p40.position.y - 1.2);
            if (wq.inWater) {
              hitWater = true;
              surfaceEffects.spawnWaterSplash(wx, wq.waterY, wz, 0.8 + p40.speed / 18);
            }
          }
          if (hitWater) {
            audio.playWaterWheelSpray(Math.min(1, p40.speed / 22));
          }
        }
      }

      // 2. Ground Vehicles puddle splashes (tire track decals removed)
      for (let i = 0; i < campEnv.groundVehicles.length; i++) {
        const gv = campEnv.groundVehicles[i];
        const absSpd = Math.abs(gv.speed);
        if (absSpd < 0.65) continue;
        jeepTrackAccum[i] += absSpd * dt;
        if (jeepTrackAccum[i] >= 0.88) {
          jeepTrackAccum[i] = 0;
          gv.getWheelWorldPoints(_jeepWheelPts);
          let hitWater = false;
          for (let w = 0; w < 4; w++) {
            const pt = _jeepWheelPts[w];
            const wq = queryWaterAt(pt.x, pt.z, pt.y);
            if (wq.inWater) {
              hitWater = true;
              surfaceEffects.spawnWaterSplash(pt.x, wq.waterY, pt.z, 0.7 + absSpd / 12);
            }
          }
          if (hitWater) {
            audio.playWaterWheelSpray(Math.min(1, absSpd / 16));
          }
        }
      }
    };

    let isDeepRiverSwimming = false;

    const clearOutOfBoundsWarning = () => {
      if (oobTimer > 0 || lastOobEmittedActive) {
        oobTimer = 0;
        lastOobEmittedActive = false;
        lastOobEmittedSec = 10;
        onOutOfBoundsChangeRef.current?.({ active: false, secondsLeft: 10 });
      }
    };

    const updateGroundOutOfBounds = (dt: number) => {
      const mode = screenModeRef.current;
      const canCheck =
        mode !== 'menu' &&
        mode !== 'multiplayer-lobby' &&
        !activeAircraft &&
        !ac130PlayerActive &&
        dronePhase === 'idle' &&
        localHp > 0;
      if (!canCheck) {
        clearOutOfBoundsWarning();
        return;
      }
      const refPos = activeVehicle ? activeVehicle.position : playerPos;
      const isOut =
        refPos.x < PLAYABLE_OOB_MIN_X ||
        refPos.x > PLAYABLE_OOB_MAX_X ||
        Math.abs(refPos.z) > PLAYABLE_OOB_MAX_Z;
      if (!isOut) {
        clearOutOfBoundsWarning();
        return;
      }
      oobTimer += dt;
      const secLeft = Math.max(0, Math.ceil(10 - oobTimer));
      if (!lastOobEmittedActive || secLeft !== lastOobEmittedSec) {
        lastOobEmittedActive = true;
        lastOobEmittedSec = secLeft;
        onOutOfBoundsChangeRef.current?.({ active: true, secondsLeft: secLeft });
      }
      if (oobTimer >= 10) {
        clearOutOfBoundsWarning();
        if (activeVehicle) {
          triggerVehicleDestruction('ground', activeVehicle.id, false);
        } else {
          applyLocalSoldierDamage(SOLDIER_MAX_HP, false);
        }
      }
    };

    const updateAiBotsTick = (dt: number) => {
      const mode = screenModeRef.current;
      if (
        !effectsReady ||
        (mode !== 'training' && mode !== 'multiplayer-combat')
      ) {
        return;
      }
      aiBotSystem.update({
        delta: dt,
        elapsed: totalElapsedSec,
        nowMs: getServerNowMs(),
        playerPos: activeVehicle
          ? activeVehicle.position
          : activeAircraft
            ? activeAircraft.position
            : playerPos,
        playerAlive: localHp > 0 && !activeAircraft && !ac130PlayerActive,
        playerIsInArmor: Boolean(
          activeVehicle &&
            (activeVehicle.kind === 'tank' || activeVehicle.kind === 'jeep')
        ),
        playerTeam: mpTeamRef.current,
        thermalEnabled: flirThermalActive,
        onHitPlayer: (dmg, isBlast, zone, botWeaponId, originPos) => {
          applyLocalSoldierDamage(dmg, isBlast, zone, {
            attackerName: 'جندي آلي',
            weaponId: botWeaponId,
            originPos,
          });
        },
        onHitPlayerVehicle: (dmg, isRocket, originPos) => {
          if (!activeVehicle) return;
          if (!isRocket && activeVehicle.kind === 'tank') return;
          applyVehicleDamage('ground', activeVehicle.id, dmg, originPos);
        },
      });
    };

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function' || typeof gl.getSyncParameter !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const scheduleNextFrame = () => {
      if (disposed) return;
      if (screenModeRef.current === 'menu' && renderedOneMenuFrame) {
        frameId = window.setTimeout(tick, 100);
        return;
      }
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    const tick = () => {
      if (disposed) return;

      const nowMs = performance.now();
      const targetFps = graphicsSettingsRef.current.fpsLimit || 60;
      const minFrameMs = targetFps < 90 ? 1000 / targetFps - 1.5 : 0;
      if (
        minFrameMs > 0 &&
        screenModeRef.current !== 'menu' &&
        !isPausedRef.current &&
        nowMs - lastClockMs < minFrameMs
      ) {
        scheduleNextFrame();
        return;
      }
      const delta = Math.min(Math.max(0, (nowMs - lastClockMs) * 0.001), 0.05);
      lastClockMs = nowMs;
      totalElapsedSec += delta;
      const elapsed = totalElapsedSec;
      const ctrl = controlsRef.current;
      const inMenu = screenModeRef.current === 'menu';
      const inLobby = screenModeRef.current === 'multiplayer-lobby';
      const inMultiplayerCombat = screenModeRef.current === 'multiplayer-combat';
      if (!inMenu && !isPausedRef.current) {
        skyUniforms.uTime.value = elapsed;
      }
      if (!inMenu) {
        renderedOneMenuFrame = false;
      }

      try {
        if (inMenu && renderedOneMenuFrame) {
          dismissLoadingAfterFirstRender();
          return;
        }
        if (isPausedRef.current && !inMenu && !inLobby) {
          audio.pauseAllLoops();
          renderSceneClean(0);
          return;
        }
        if (
          prevHealthHeartbeatActive &&
          (inMenu || inLobby || activeVehicle || activeAircraft || ac130PlayerActive || localHp <= 0)
        ) {
          audio.updateLowHealthHeartbeat(false);
          prevHealthHeartbeatActive = false;
        }

      if (weaponSwitchTriggerRef.current !== null) {
        const targetWeapon = weaponSwitchTriggerRef.current;
        weaponSwitchTriggerRef.current = null;
        switchWeaponTo(targetWeapon);
      }

      if (jeepHornVisualTimer > 0) {
        jeepHornVisualTimer = Math.max(0, jeepHornVisualTimer - delta);
        if (jeepHornVisualTimer <= 0) emitJeepHud();
      }

      if (ctrl.resetRequested) {
        ctrl.resetRequested = false;
        ctrl.crouching = false;
        ctrl.prone = false;
        isJumpAirborne = false;
        proneBlend = 0;
        cameraRecoilPitch = 0;
        cameraRecoilYaw = 0;
        onCrouchChangeRef.current?.(false);
        onProneChangeRef.current?.(false);
        activeAircraft = null;
        activeVehicle = null;
        parachuteActive = false;
        parachuteGroup.visible = false;
        campEnv.aircrafts.forEach((a) => {
          a.setDestroyedState(false);
          a.resetToHome();
        });
        campEnv.groundVehicles.forEach((v) => {
          v.setDestroyedState(false);
          v.resetToHome();
        });
        debrisPhysics.clearAll();
        for (let i = 0; i < localVehicleHp.length; i++) {
          localVehicleHp[i] = localVehicleMaxHp[i];
          localVehicleDestroyed[i] = false;
          localVehicleRespawnAt[i] = 0;
          vehicleSmokeTimers[i] = 0;
        }
        for (let i = 0; i < localAircraftHp.length; i++) {
          localAircraftHp[i] = localAircraftMaxHp[i];
          localAircraftDestroyed[i] = false;
          localAircraftRespawnAt[i] = 0;
          aircraftSmokeTimers[i] = 0;
        }
        clearRespawnWatchdog();
        setFlirThermalVision(false);
        deepCleanScreenFilters();
        explosionShakeTimer = 0;
        explosionShakeIntensity = 0;
        localHp = SOLDIER_MAX_HP;
        localRespawnTimer = 0;
        localRespawnAtMs = 0;
        lastRespawnServerMs = getServerNowMs();
        remoteHitQueueRef.current.length = 0;
        remoteCombatQueueRef.current.length = 0;
        forcePlayerSyncNext = true;
        damageFlashNonce = 0;
        lastDamageAmount = 0;
        lastDamageAngleRad = null;
        hitMarkerNonce = 0;
        lastHitZone = null;
        aimBlend = 0;
        wasAimActiveUi = false;
        ctrl.aiming = false;
        ctrl.droneLaunchRequested = false;
        ctrl.droneLaunchFromTruckRequested = false;
        ctrl.droneDetonateRequested = false;
        ctrl.droneFireAndForgetRequested = false;
        ctrl.droneReturnToTruckRequested = false;
        ctrl.droneCameraToggleRequested = false;
        ctrl.droneAltInput = 0;
        ctrl.droneHoverLock = false;
        ctrl.droneBoost = false;
        ctrl.ac130ActivateRequested = false;
        ctrl.ac130ExitRequested = false;
        ctrl.ac130Fire = false;
        audio.updateAc130GatlingLoop(false);
        ctrl.ac130ThermalToggleRequested = false;
        dronePhase = 'idle';
        dronePhaseTimer = 0;
        droneExplodeWatchTimer = 0;
        droneTruckCooldown = 0;
        droneThermal = false;
        droneThirdPerson = false;
        shahedFlight = null;
        droneSwipeTurnVel = 0;
        droneSwipePitchVel = 0;
        droneZoom = 1;
        droneLaunchedFromTruck = false;
        lastDroneTruck = null;
        activeDroneId = '';
        for (let i = 0; i < campEnv.groundVehicles.length; i++) {
          campEnv.groundVehicles[i].setDroneRackLoaded?.(true);
        }
        for (let i = 0; i < divingDrones.length; i++) {
          divingDrones[i].active = false;
          divingDrones[i].mesh.root.visible = false;
          audio.removeDroneSpatialAudio(`dive_${i}`);
        }
        ac130PlayerActive = false;
        ac130ExitedSilenceAudio = false;
        ac130Mode = 'parked';
        ac130OwnerId = null;
        ac130TimeLeft = 0;
        ac130ExitTimer = 0;
        ac130DownedTimer = 0;
        ac130HitsTaken = 0;
        ac130FlaresUsed = false;
        ac130IncomingAlert = false;
        ac130Thermal = false;
        ac130Ammo40mm = AC130_40MM_MAG_SIZE;
        ac130Reload40mmLeft = 0;
        ac130Reload105mmLeft = 0;
        ac130FireCooldown25 = 0;
        ac130FireCooldown40 = 0;
        ac130Heat25mm = 0;
        ac130Overheated25mm = false;
        ac130Airborne.root.visible = false;
        audio.updateAc130Turboprop(false, 999);
        audio.syncAc130SpatialAudio(ac130Airborne.root, false);
        flyingDrone.root.visible = false;
        audio.updateDroneBuzz(false, 0);
        droneBatterySec = 90;
        droneSpottedEnemies = [];
        lastRadarSpotsSig = '';
        onSpottedEnemiesChangeRef.current?.([]);
        aiBotSystem.resetAll();
        clearOutOfBoundsWarning();
        crosshairFireBloom = 0;
        lastCrosshairSpreadPx = -1;
        onCrosshairSpreadChangeRef.current?.(12);
        resetJokrLockState(true);
        onAimActiveChangeRef.current?.(false);
        emitHealthHudSnapshot();
        emitDroneHud();
        emitAc130Hud();

        audio.updateAircraftEngine(false, 0, 0);
        audio.updateJeepEngine(false, 0, 0, 'jeep');
        audio.stopFootsteps();
        audio.stopAutoGunfire(undefined, false);
        weapons.root.visible = true;
        soldier.setFirstPersonAdsHide(false);
        // Reset camera back under cameraOrbitPitch
        if (camera.parent !== cameraOrbitPitch) {
          cameraOrbitPitch.add(camera);
        }
        camera.fov = cameraManager.getSoldierThirdPerson(_tpsCamPos).fov;
        camera.near = 0.1;
        camera.updateProjectionMatrix();

        if (inMultiplayerCombat) {
          if (mpDeployedRef.current) {
            const safePos = resolveSafeRespawnPos(false);
            playerPos.set(safePos.x, safePos.y, safePos.z);
            targetYaw = safePos.yaw;
            currentYaw = safePos.yaw;
            soldierBodyYaw = safePos.yaw;
            moveRefYaw = safePos.yaw;
            freeOrbitActive = false;
            localHp = SOLDIER_MAX_HP;
            playerRig.visible = true;
          } else {
            playerPos.set(-165, driveableHeightAt(-165, 0) + eyeHeight, 0);
            deathCamAnchor.set(-165, driveableHeightAt(-165, 0) + 8, 0);
            localHp = 0;
            playerRig.visible = false;
            targetYaw = Math.PI * 0.5;
            currentYaw = Math.PI * 0.5;
            soldierBodyYaw = Math.PI * 0.5;
            moveRefYaw = Math.PI * 0.5;
            freeOrbitActive = false;
          }
        } else {
          playerPos.set(
            -165,
            driveableHeightAt(-165, 0) + eyeHeight,
            0
          );
          targetYaw = Math.PI * 0.5;
          currentYaw = Math.PI * 0.5;
          soldierBodyYaw = Math.PI * 0.5;
          moveRefYaw = Math.PI * 0.5;
          freeOrbitActive = false;
        }
        velocityX = 0;
        velocityZ = 0;
        velocityY = 0;
        isGrounded = true;
        isJumpAirborne = false;
        targetPitch = 0;
        currentPitch = 0;
        yawInertia = 0;
        pitchInertia = 0;
        for (const wid of WEAPON_CATALOG_ORDER) {
          ammoByWeapon[wid] = WEAPON_SPECS[wid].maxAmmo;
        }
        reloading = false;
        reloadTimer = 0;
        reloadHudTimer = 0;
        weapons.syncAmmoState(activeWeapon, ammoByWeapon[activeWeapon]);
        prevWantsToFire = false;
        notifyWeaponHud();
        emitAircraftHud();
        emitJeepHud();
      }

      const nightFactor = 0;

      // Sync remote players, remote vehicles, incoming hits, and remote combat FX when in multiplayer combat
      const syncMultiplayerFrame = () => {
        if (!inMultiplayerCombat) {
          if (remoteActors.size > 0) {
            remoteActors.forEach((actor) => {
              scene.remove(actor.rig);
              actor.weapons.dispose();
              actor.soldier.dispose();
            });
            remoteActors.clear();
          }
          if (remoteDronesMap.size > 0) {
            remoteDronesMap.forEach((rd, id) => {
              audio.removeDroneSpatialAudio(`remote_${id}`);
              scene.remove(rd.mesh.root);
              rd.mesh.dispose();
            });
            remoteDronesMap.clear();
          }
          return;
        }

        const remotePlayers = remotePlayersRef.current;
        const remoteVehicles = remoteVehiclesRef.current;
        const remoteAircrafts = remoteAircraftsRef.current;
        const nowServer = getServerNowMs();

        // 1. Remove departed players
        remoteActors.forEach((actor, id) => {
          if (!remotePlayers[id]) {
            scene.remove(actor.rig);
            actor.weapons.dispose();
            actor.soldier.dispose();
            remoteActors.delete(id);
          }
        });

        // 2. Create/update remote soldier actors (strictly NO floating names above heads)
        for (const [pid, st] of Object.entries(remotePlayers)) {
          if (
            !Number.isFinite(st.x) ||
            !Number.isFinite(st.y) ||
            !Number.isFinite(st.z) ||
            !Number.isFinite(st.hp)
          ) {
            continue;
          }
          let actor = remoteActors.get(pid);
          if (!actor) {
            const rig = new THREE.Group();
            const weaponPivot = new THREE.Group();
            const rSoldier = createDualSoldierFullBodyModel('ukrainian');
            rSoldier.root.position.set(0, -eyeHeight, 0);
            const initUniform = normalizeUniformColorId(st.uniformColor);
            const initArmor = st.hasArmor === undefined ? true : Boolean(st.hasArmor);
            const initBackpack =
              st.hasBackpack === undefined ? true : Boolean(st.hasBackpack);
            rSoldier.setUniformColor(initUniform);
            rSoldier.setEquipment(initArmor, initBackpack);
            const initCamo: WeaponCamo = st.weaponCamo ?? 'classic';
            const initOptic: WeaponOptic = st.weaponOptic ?? 'iron';
            const rWeapons = createWeaponsViewmodel();
            rWeapons.setActiveWeapon(st.weaponId || 'thompson');
            rWeapons.setCustomization(initCamo, initOptic);
            rWeapons.setBoneMounted(true);
            rSoldier.attachWeapon(
              rWeapons.root,
              rWeapons.getRightGripLocalOffset(_rightGripOffsetTmp),
              rWeapons.getLeftGripLocalOffset(_leftGripOffsetTmp),
              rWeapons.getActiveWeapon()
            );
            rSoldier.root.traverse((obj) => {
              const m = obj as THREE.Mesh;
              if (!m.isMesh) return;
              m.castShadow = false;
              m.receiveShadow = false;
            });
            rig.add(weaponPivot);
            rig.add(rSoldier.root);
            scene.add(rig);

            actor = {
              id: pid,
              rig,
              weaponPivot,
              soldier: rSoldier,
              weapons: rWeapons,
              pos: new THREE.Vector3(st.x, st.y, st.z),
              targetPos: new THREE.Vector3(st.x, st.y, st.z),
              yaw: Number.isFinite(st.yaw) ? st.yaw : 0,
              targetYaw: Number.isFinite(st.yaw) ? st.yaw : 0,
              pitch: Number.isFinite(st.pitch) ? st.pitch : -0.06,
              targetPitch: Number.isFinite(st.pitch) ? st.pitch : -0.06,
              lastUniform: initUniform,
              lastArmor: initArmor,
              lastBackpack: initBackpack,
              lastWeapon: st.weaponId || 'thompson',
              lastWeaponVisualRev: rWeapons.getVisualRevision(),
              lastWeaponCamo: initCamo,
              lastWeaponOptic: initOptic,
              lastHp: st.hp,
              deathElapsed: 0,
              stepTimer: 0.25,
              state: st,
            };
            remoteActors.set(pid, actor);
          }

          const wasRemoteAlive = actor.lastHp > 0;
          actor.lastHp = st.hp;
          actor.state = st;
          actor.targetPos.set(st.x, st.y, st.z);
          actor.targetYaw = Number.isFinite(st.yaw) ? st.yaw : actor.targetYaw;
          actor.targetPitch = Number.isFinite(st.pitch) ? st.pitch : actor.targetPitch;

          const nextUniform = normalizeUniformColorId(st.uniformColor);
          if (nextUniform !== actor.lastUniform) {
            actor.lastUniform = nextUniform;
            actor.soldier.setUniformColor(nextUniform);
          }
          const nextArmor = st.hasArmor === undefined ? true : Boolean(st.hasArmor);
          const nextBackpack =
            st.hasBackpack === undefined ? true : Boolean(st.hasBackpack);
          if (nextArmor !== actor.lastArmor || nextBackpack !== actor.lastBackpack) {
            actor.lastArmor = nextArmor;
            actor.lastBackpack = nextBackpack;
            actor.soldier.setEquipment(nextArmor, nextBackpack);
          }
          if (st.weaponId && st.weaponId !== actor.lastWeapon) {
            actor.lastWeapon = st.weaponId;
            actor.weapons.setActiveWeapon(st.weaponId);
          }
          const remoteWeaponRev = actor.weapons.getVisualRevision();
          if (remoteWeaponRev !== actor.lastWeaponVisualRev) {
            actor.lastWeaponVisualRev = remoteWeaponRev;
            actor.soldier.updateWeaponGripOffset(
              actor.weapons.getRightGripLocalOffset(_rightGripOffsetTmp),
              actor.weapons.getLeftGripLocalOffset(_leftGripOffsetTmp),
              actor.lastWeapon
            );
          }
          const nextCamo: WeaponCamo = st.weaponCamo ?? 'classic';
          const nextOptic: WeaponOptic = st.weaponOptic ?? 'iron';
          if (
            nextCamo !== actor.lastWeaponCamo ||
            nextOptic !== actor.lastWeaponOptic
          ) {
            actor.lastWeaponCamo = nextCamo;
            actor.lastWeaponOptic = nextOptic;
            actor.weapons.setCustomization(nextCamo, nextOptic);
          }

          if (st.hp <= 0 && st.vehicleKind === 'none') {
            actor.deathElapsed += delta;
            actor.rig.visible = actor.deathElapsed < 2.2;
            if (actor.rig.visible) {
              actor.rig.position.copy(actor.pos);
              actor.rig.rotation.y = actor.yaw;
              actor.soldier.update({
                delta,
                elapsed,
                forwardVel: 0,
                rightVel: 0,
                yawRate: 0,
                isGrounded: true,
                isSprinting: false,
                crouchBlend: 0,
                proneBlend: 0,
                aimPitch: actor.pitch,
                aimBlend: 0,
                combatBlend: 0,
                reloadProgress: null,
                isDead: true,
                forcedAnimState: 'death',
              });
            }
            continue;
          }
          actor.deathElapsed = 0;

          const visible = st.hp > 0 && st.vehicleKind === 'none';
          actor.rig.visible = visible;
          if (!visible) continue;

          // Snap immediately on respawn, NaN recovery, or large teleport so players never slide or vanish
          const posCorrupted =
            !Number.isFinite(actor.pos.x) ||
            !Number.isFinite(actor.pos.y) ||
            !Number.isFinite(actor.pos.z);
          const teleported =
            posCorrupted || actor.pos.distanceToSquared(actor.targetPos) > 15 * 15;
          if (!wasRemoteAlive || teleported) {
            actor.pos.copy(actor.targetPos);
            actor.yaw = actor.targetYaw;
            actor.pitch = actor.targetPitch;
          } else {
            const dampT = 1 - Math.exp(-14 * delta);
            actor.pos.lerp(actor.targetPos, dampT);
            actor.yaw = lerpAngleRadians(actor.yaw, actor.targetYaw, dampT);
            actor.pitch = THREE.MathUtils.damp(actor.pitch, actor.targetPitch, 14, delta);
          }

          actor.rig.position.copy(actor.pos);
          actor.rig.rotation.y = actor.yaw;
          const remoteStance = normalizePlayerStance(
            st.stance,
            st.crouching,
            st.prone
          );
          const crouchB = remoteStance === 'crouch' ? 1 : 0;
          const proneB = remoteStance === 'prone' ? 1 : 0;
          actor.weaponPivot.position.y = -0.37 * crouchB - 0.85 * proneB;
          actor.weaponPivot.rotation.x = actor.pitch;

          const sinY = Math.sin(actor.yaw);
          const cosY = Math.cos(actor.yaw);
          const fwdVel = st.vx * -sinY + st.vz * -cosY;
          const rightVel = st.vx * cosY + st.vz * -sinY;
          const spd = Math.hypot(st.vx, st.vz);
          const moveNorm = Math.min(1, spd / 6.5);
          const stance = st.aiming ? 1 : 0.35;
          const forcedRemoteAnim = resolveRemoteSoldierAnimState({
            animState: st.animState,
            hp: st.hp,
            crouching: st.crouching,
            aiming: st.aiming,
            speed: spd,
            sprinting: st.sprinting,
          });

          actor.soldier.update({
            delta,
            elapsed,
            forwardVel: fwdVel,
            rightVel,
            yawRate: 0,
            isGrounded: st.grounded,
            isSprinting: st.sprinting,
            crouchBlend: crouchB,
            proneBlend: proneB,
            aimPitch: actor.pitch,
            aimBlend: st.aiming ? 1 : 0,
            combatBlend: stance,
            reloadProgress: null,
            isJumping: false,
            forcedAnimState: forcedRemoteAnim,
          });
          actor.weapons.update(
            delta,
            elapsed,
            moveNorm,
            st.grounded,
            st.sprinting,
            stance,
            null,
            actor.soldier.getStridePhase()
          );
          actor.soldier.solveArmsIK(
            actor.weapons.rightGripTarget,
            actor.weapons.leftGripTarget,
            actor.weapons.getLeftGripMode(),
            actor.lastWeapon
          );
          actor.rig.updateMatrixWorld(true);

          if (effectsReady && st.grounded && spd > 0.35) {
            const stepInterval = st.crouching ? 0.56 : st.sprinting ? 0.32 : 0.48;
            actor.stepTimer += delta;
            if (actor.stepTimer >= stepInterval) {
              actor.stepTimer = 0;
              const onAsphalt =
                isPavedAirfieldPoint(actor.pos.x, actor.pos.z) ||
                isCityAsphaltRoad(actor.pos.x, actor.pos.z);
              audio.playRemoteFootstepAt(
                actor.pos.x,
                actor.pos.y - eyeHeight,
                actor.pos.z,
                onAsphalt ? 'asphalt' : 'sand',
                st.sprinting,
                st.crouching
              );
            }
          } else {
            actor.stepTimer = 0.25;
          }
        }

        // 3. Apply remote ground vehicle states & respawns
        for (let i = 0; i < campEnv.groundVehicles.length; i++) {
          const gv = campEnv.groundVehicles[i];
          const rv = remoteVehicles[i];
          if (!rv) continue;
          if (gv === activeVehicle) {
            if (rv.destroyed && !localVehicleDestroyed[i]) {
              triggerVehicleDestruction('ground', i, true);
            } else if (!rv.destroyed && rv.hp < localVehicleHp[i]) {
              const incomingDmg = localVehicleHp[i] - Math.max(0, rv.hp);
              localVehicleHp[i] = Math.max(0, rv.hp);
              lastDamageAmount = Math.round(incomingDmg);
              damageFlashNonce += 1;
              audio.playImpact(true, 1.5);
              emitHealthHudSnapshot();
            }
            continue;
          }
          if (
            rv.destroyed &&
            (!Number.isFinite(rv.respawnAt) || rv.respawnAt <= 0 || nowServer >= rv.respawnAt)
          ) {
            localVehicleDestroyed[i] = false;
            localVehicleRespawnAt[i] = 0;
            localVehicleHp[i] = localVehicleMaxHp[i];
            gv.setDestroyedState(false);
            gv.resetToHome();
            roomSessionRef.current?.destroyGroundVehicleOrDamage(
              i,
              localVehicleHp[i],
              false,
              {
                x: gv.homeX,
                y: driveableHeightAt(gv.homeX, gv.homeZ),
                z: gv.homeZ,
                yaw: gv.homeYaw,
              },
              localVehicleMaxHp[i]
            );
          } else if (rv.destroyed && !localVehicleDestroyed[i]) {
            triggerVehicleDestruction('ground', i, true);
          } else {
            localVehicleDestroyed[i] = rv.destroyed;
            localVehicleRespawnAt[i] = rv.respawnAt || 0;
            localVehicleHp[i] = Math.min(localVehicleMaxHp[i], rv.hp);
            gv.setDestroyedState(rv.destroyed);
            if (
              !rv.destroyed &&
              Number.isFinite(rv.x) &&
              Number.isFinite(rv.y) &&
              Number.isFinite(rv.z) &&
              Number.isFinite(rv.yaw)
            ) {
              gv.applyRemoteState({
                x: rv.x,
                y: rv.y,
                z: rv.z,
                yaw: rv.yaw,
                speed: Number.isFinite(rv.speed) ? rv.speed : 0,
                steerAngle: Number.isFinite(rv.steerAngle) ? rv.steerAngle : 0,
                turretYaw: Number.isFinite(rv.turretYaw) ? rv.turretYaw : 0,
                gunPitch: Number.isFinite(rv.gunPitch) ? rv.gunPitch : 0,
                lightsOn: rv.lightsOn,
                manned: Boolean(rv.driverId),
                delta,
              });
            }
          }
        }

        // 4. Apply remote aircraft states & respawns
        for (let i = 0; i < campEnv.aircrafts.length; i++) {
          const ac = campEnv.aircrafts[i];
          const ra = remoteAircrafts[i];
          if (!ra) continue;
          if (ac === activeAircraft) {
            if (ra.destroyed && !localAircraftDestroyed[i]) {
              triggerVehicleDestruction('aircraft', i, true);
            } else if (!ra.destroyed && ra.hp < localAircraftHp[i]) {
              const incomingDmg = localAircraftHp[i] - Math.max(0, ra.hp);
              localAircraftHp[i] = Math.max(0, ra.hp);
              lastDamageAmount = Math.round(incomingDmg);
              damageFlashNonce += 1;
              audio.playImpact(true, 1.5);
              emitHealthHudSnapshot();
            }
            continue;
          }
          if (
            ra.destroyed &&
            (!Number.isFinite(ra.respawnAt) || ra.respawnAt <= 0 || nowServer >= ra.respawnAt)
          ) {
            localAircraftDestroyed[i] = false;
            localAircraftRespawnAt[i] = 0;
            localAircraftHp[i] = localAircraftMaxHp[i];
            ac.setDestroyedState(false);
            ac.resetToHome();
            roomSessionRef.current?.destroyAircraftOrDamage(
              i,
              localAircraftMaxHp[i],
              false,
              {
                x: ac.homeX,
                y: driveableHeightAt(ac.homeX, ac.homeZ) + 1.62,
                z: ac.homeZ,
                yaw: ac.homeYaw,
              },
              localAircraftMaxHp[i]
            );
          } else if (ra.destroyed && !localAircraftDestroyed[i]) {
            triggerVehicleDestruction('aircraft', i, true);
          } else {
            localAircraftDestroyed[i] = ra.destroyed;
            localAircraftRespawnAt[i] = ra.respawnAt || 0;
            localAircraftHp[i] = Math.min(localAircraftMaxHp[i], ra.hp);
            ac.setDestroyedState(ra.destroyed);
            if (
              !ra.destroyed &&
              Number.isFinite(ra.x) &&
              Number.isFinite(ra.y) &&
              Number.isFinite(ra.z) &&
              Number.isFinite(ra.yaw)
            ) {
              ac.applyRemoteState({
                x: ra.x,
                y: ra.y,
                z: ra.z,
                yaw: ra.yaw,
                pitch: Number.isFinite(ra.pitch) ? ra.pitch : 0,
                roll: Number.isFinite(ra.roll) ? ra.roll : 0,
                speed: Number.isFinite(ra.speed) ? ra.speed : 0,
                throttle: Number.isFinite(ra.throttle) ? ra.throttle : 0,
                gearDown: ra.gearDown,
                manned: Boolean(ra.pilotId),
                delta,
              });
            }
          }
        }

        // 5. Process incoming remote combat events (bounded per frame + 65m unified gunshot/echo audio)
        if (remoteCombatQueueRef.current.length > 64) {
          remoteCombatQueueRef.current.splice(
            0,
            remoteCombatQueueRef.current.length - 64
          );
        }
        let processedCombat = 0;
        while (remoteCombatQueueRef.current.length > 0 && processedCombat < 32) {
          processedCombat += 1;
          const ev = remoteCombatQueueRef.current.shift()!;
          if (
            !Number.isFinite(ev.ox) ||
            !Number.isFinite(ev.oy) ||
            !Number.isFinite(ev.oz)
          ) {
            continue;
          }
          _remoteOriginTmp.set(ev.ox, ev.oy, ev.oz);
          if (
            Number.isFinite(ev.dx) &&
            Number.isFinite(ev.dy) &&
            Number.isFinite(ev.dz)
          ) {
            _remoteDirTmp.set(ev.dx, ev.dy, ev.dz);
          } else {
            _remoteDirTmp.set(0, 0, -1);
          }
          if (_remoteDirTmp.lengthSq() > 1e-6) {
            _remoteDirTmp.normalize();
          } else {
            _remoteDirTmp.set(0, 0, -1);
          }
          const distToCam = _remoteOriginTmp.distanceTo(_camAudioWorld);
          if (!Number.isFinite(distToCam)) continue;
          if (ev.kind === 'explosion' || ev.kind === 'drone_detonate') {
            deepCleanScreenFilters();
            const isDroneBoom = ev.kind === 'drone_detonate';
            triggerExplosionCameraShake(distToCam, isDroneBoom ? 240 : 32);
            vehicleExplosions.spawn(
              _remoteOriginTmp,
              isDroneBoom
                ? 'shahed'
                : resolveVehicleExplosionTier(ev.debrisKind ?? 'heavy')
            );
            if (ev.debrisKind) {
              debrisPhysics.spawnVehicleDebris(_remoteOriginTmp, ev.debrisKind, 0);
            }
          } else if (
            ev.kind === 'ac130_25mm' ||
            ev.kind === 'ac130_40mm' ||
            ev.kind === 'ac130_105mm'
          ) {
            const wpn: Ac130WeaponId =
              ev.kind === 'ac130_25mm'
                ? '25mm'
                : ev.kind === 'ac130_40mm'
                  ? '40mm'
                  : '105mm';
            ballistics.spawnAc130Round(
              _remoteOriginTmp,
              _remoteDirTmp,
              wpn,
              true,
              ac130Airborne.colliderBox
            );
          } else if (ev.kind === 'ac130_flares') {
            deployAc130Flares(false);
          } else if (ev.kind === 'ac130_shotdown') {
            ac130FlaresUsed = true;
            triggerAc130MissileHit(true);
          } else if (ev.kind === 'flares') {
            const ac =
              typeof ev.targetIndex === 'number'
                ? campEnv.aircrafts[ev.targetIndex]
                : undefined;
            const tKey =
              typeof ev.targetIndex === 'number'
                ? `aircraft:${ev.targetIndex}`
                : undefined;
            if (ac) {
              const salvo = ac.consumeFlareSalvo(false);
              if (salvo) {
                ballistics.spawnFlareSalvo(
                  salvo.leftOrigin,
                  salvo.rightOrigin,
                  salvo.aftDir,
                  salvo.rightDir,
                  salvo.upDir,
                  salvo.carrierVel,
                  tKey
                );
              }
            } else {
              _remoteUpTmp.set(0, 1, 0);
              _remoteRightTmp.set(1, 0, 0);
              ballistics.spawnFlareSalvo(
                _remoteOriginTmp,
                _remoteOriginTmp,
                _remoteDirTmp,
                _remoteRightTmp,
                _remoteUpTmp,
                _remoteEjectTmp.set(0, 0, 0),
                tKey
              );
            }
          } else if (ev.kind === 'smoke') {
            const tKey =
              typeof ev.targetIndex === 'number'
                ? `ground:${ev.targetIndex}`
                : undefined;
            ballistics.spawnDefensiveSmoke(_remoteOriginTmp, tKey);
          } else if (ev.kind === 'rocket') {
            if (ev.airMissileType && ev.targetKind && typeof ev.targetIndex === 'number') {
              const tKind = ev.targetKind;
              const tIdx = ev.targetIndex;
              const tKey = `${tKind}:${tIdx}`;
              const getter = (): THREE.Vector3 | null => {
                if (tKind === 'ac130') {
                  if (!ac130Airborne.root.visible || ac130Mode === 'downed') return null;
                  return _jokrTargetWorld.copy(ac130Airborne.position);
                }
                if (tKind === 'ground') {
                  if (localVehicleDestroyed[tIdx]) return null;
                  const gv = campEnv.groundVehicles[tIdx];
                  return _jokrTargetWorld.set(gv.position.x, gv.position.y + 1.5, gv.position.z);
                }
                if (localAircraftDestroyed[tIdx]) return null;
                const ac = campEnv.aircrafts[tIdx];
                return _jokrTargetWorld.set(ac.position.x, ac.position.y + 0.5, ac.position.z);
              };
              const liveInit = getter();
              _jokrInitPosTmp.copy(liveInit ?? _remoteOriginTmp);
              ballistics.spawnAirGuidedMissile(
                _remoteOriginTmp,
                _remoteDirTmp,
                _jokrInitPosTmp,
                ev.airMissileType,
                getter,
                tKind === 'ac130' ? () => triggerAc130MissileHit(true) : undefined,
                true,
                tKey
              );
            } else if (ev.weaponId === 'jokr' && ev.targetKind && typeof ev.targetIndex === 'number') {
              const tKind = ev.targetKind;
              const tIdx = ev.targetIndex;
              const tKey = `${tKind}:${tIdx}`;
              const getter = (): THREE.Vector3 | null => {
                if (tKind === 'ac130') {
                  if (!ac130Airborne.root.visible || ac130Mode === 'downed') return null;
                  return _jokrTargetWorld.copy(ac130Airborne.position);
                }
                if (tKind === 'ground') {
                  if (localVehicleDestroyed[tIdx]) return null;
                  const gv = campEnv.groundVehicles[tIdx];
                  return _jokrTargetWorld.set(gv.position.x, gv.position.y + 1.85, gv.position.z);
                }
                if (localAircraftDestroyed[tIdx]) return null;
                const ac = campEnv.aircrafts[tIdx];
                return _jokrTargetWorld.set(ac.position.x, ac.position.y + 1.65, ac.position.z);
              };
              const liveInit = getter();
              _jokrInitPosTmp.copy(liveInit ?? _remoteOriginTmp);
              ballistics.spawnJokrMissile(
                _remoteOriginTmp,
                _remoteDirTmp,
                _jokrInitPosTmp,
                getter,
                tKind === 'ac130' ? () => triggerAc130MissileHit(true) : undefined,
                true,
                tKey
              );
            } else {
              ballistics.spawnRocket(
                _remoteOriginTmp,
                _remoteDirTmp,
                Number.isFinite(ev.carrierSpeed) ? ev.carrierSpeed! : 55,
                undefined,
                true
              );
            }
          } else if (ev.kind === 'tank_shell') {
            ballistics.spawnRocket(
              _remoteOriginTmp,
              _remoteDirTmp,
              155,
              undefined,
              true,
              true
            );
          } else if (ev.kind === 'vehicle_mg') {
            ballistics.spawnAircraftMgBullet(
              _remoteOriginTmp,
              _remoteDirTmp,
              undefined,
              true
            );
          } else {
            _remoteUpTmp.set(0, 1, 0);
            _remoteRightTmp.crossVectors(_remoteDirTmp, _remoteUpTmp);
            if (_remoteRightTmp.lengthSq() < 1e-6) {
              _remoteRightTmp.set(1, 0, 0);
            } else {
              _remoteRightTmp.normalize();
            }
            _remoteEjectTmp.copy(_remoteOriginTmp);
            ballistics.spawnBullet(
              _remoteOriginTmp,
              _remoteDirTmp,
              _remoteEjectTmp,
              _remoteRightTmp,
              _remoteUpTmp,
              true
            );
            const shooter = remoteActors.get(ev.senderId);
            lastEnemyShotAt.set(ev.senderId, performance.now());
            shooter?.weapons.triggerShotVisuals(false);
            shooter?.soldier.triggerRecoil();
          }
        }

        // 5b. Process incoming Firebase 3D spatial sound_events (distance-gated 70m / 180m / 500m)
        if (remoteSoundQueueRef.current.length > 0) {
          camera.updateMatrixWorld();
          camera.getWorldPosition(_camAudioWorld);
        }
        if (remoteSoundQueueRef.current.length > 48) {
          remoteSoundQueueRef.current.splice(
            0,
            remoteSoundQueueRef.current.length - 48
          );
        }
        let processedSounds = 0;
        while (remoteSoundQueueRef.current.length > 0 && processedSounds < 24) {
          processedSounds += 1;
          const sev = remoteSoundQueueRef.current.shift()!;
          if (
            effectsReady &&
            shouldPlayRemoteSoundEvent(
              _camAudioWorld.x,
              _camAudioWorld.y,
              _camAudioWorld.z,
              sev.x,
              sev.y,
              sev.z,
              sev.soundType
            ).audible
          ) {
            audio.playSpatialSoundAt(sev.soundType, sev.x, sev.y, sev.z, 1);
          }
        }

        // 6. Process incoming local player hits (drop stale hits & block friendly fire)
        while (remoteHitQueueRef.current.length > 0) {
          const hit = remoteHitQueueRef.current.shift()!;
          const attackerActor = remoteActors.get(hit.attackerId);
          if (attackerActor && isAlliedRemoteActor(attackerActor)) {
            continue;
          }
          if (shouldIgnoreIncomingHit(hit.createdAt, localHp, lastRespawnServerMs)) {
            continue;
          }
          applyLocalSoldierDamage(hit.damage, false, hit.hitZone, {
            attackerId: hit.attackerId,
            attackerName: hit.attackerName,
            weaponId: hit.weaponId,
            originPos: attackerActor?.pos,
          });
        }

        // 7. Sync remote multiplayer drones (smooth lerp + prop spin + 3D PositionalAudio buzz)
        const rDrones = remoteDronesRef.current;
        remoteDronesMap.forEach((actor, id) => {
          if (!rDrones[id]) {
            audio.removeDroneSpatialAudio(`remote_${id}`);
            scene.remove(actor.mesh.root);
            actor.mesh.dispose();
            remoteDronesMap.delete(id);
          }
        });
        for (const [did, rd] of Object.entries(rDrones)) {
          let actor = remoteDronesMap.get(did);
          if (!actor) {
            const mesh = createFlyingDroneModel();
            mesh.root.position.set(rd.x, rd.y, rd.z);
            scene.add(mesh.root);
            actor = {
              id: did,
              mesh,
              pos: new THREE.Vector3(rd.x, rd.y, rd.z),
              targetPos: new THREE.Vector3(rd.x, rd.y, rd.z),
              yaw: rd.yaw,
              targetYaw: rd.yaw,
              pitch: rd.pitch,
              targetPitch: rd.pitch,
              roll: rd.roll,
              targetRoll: rd.roll,
            };
            remoteDronesMap.set(did, actor);
          }
          actor.targetPos.set(rd.x, rd.y, rd.z);
          const prevX = actor.pos.x;
          const prevY = actor.pos.y;
          const prevZ = actor.pos.z;
          actor.targetYaw = rd.yaw;
          actor.targetPitch = rd.pitch;
          actor.targetRoll = rd.roll;
          const dampD = 1 - Math.exp(-16 * delta);
          actor.pos.lerp(actor.targetPos, dampD);
          actor.yaw = lerpAngleRadians(actor.yaw, actor.targetYaw, dampD);
          actor.pitch = THREE.MathUtils.damp(actor.pitch, actor.targetPitch, 16, delta);
          actor.roll = THREE.MathUtils.damp(actor.roll, actor.targetRoll, 16, delta);
          actor.mesh.root.position.copy(actor.pos);
          _droneEulerTmp.set(actor.pitch, actor.yaw, actor.roll, 'YXZ');
          actor.mesh.root.quaternion.setFromEuler(_droneEulerTmp);
          const estRemoteSpeed =
            rd.phase === 'diving'
              ? 68
              : delta > 0.001
                ? Math.hypot(actor.pos.x - prevX, actor.pos.y - prevY, actor.pos.z - prevZ) / delta
                : SHAHED_CRUISE_SPEED;
          const remoteOmega = computeTargetPropOmega(
            estRemoteSpeed,
            rd.phase === 'diving' ? 1.0 : 0.62
          );
          actor.mesh.spinRotors(delta, remoteOmega, computePropBlurOpacity(remoteOmega));
          const remoteBankRight = THREE.MathUtils.clamp(-actor.roll * 1.15, -1, 1);
          const remotePitchUp = THREE.MathUtils.clamp(actor.pitch * 0.45, -0.5, 0.5);
          actor.mesh.setControlSurfaces(
            THREE.MathUtils.clamp(remotePitchUp * 0.44 - remoteBankRight * 0.52, -0.56, 0.56),
            THREE.MathUtils.clamp(remotePitchUp * 0.44 + remoteBankRight * 0.52, -0.56, 0.56),
            THREE.MathUtils.clamp(remoteBankRight * 0.4, -0.44, 0.44)
          );
          if (effectsReady) {
            audio.syncDroneSpatialAudio(
              `remote_${did}`,
              actor.mesh.root,
              true,
              rd.phase === 'diving' ? 1.0 : 0.5,
              rd.phase === 'diving'
            );
          }
        }
      };

      const pushLocalSyncToRoom = () => {
        if (!inMultiplayerCombat) return;
        const session = roomSessionRef.current;
        if (!session) return;
        const st: SyncedPlayerState = {
          id: localPlayerIdRef.current,
          name: localPlayerNameRef.current,
          team: mpTeamRef.current,
          classId: soldierClassRef.current,
          weaponId: activeWeapon,
          weaponCamo: camoRef.current,
          weaponOptic: opticRef.current,
          uniformColor: uniformColorRef.current,
          hasArmor: hasArmorRef.current,
          hasBackpack: hasBackpackRef.current,
          purchasedWeapons: purchasedWeaponsRef.current,
          purchasedVehicles: purchasedVehiclesRef.current,
          kills: localKillsRef.current,
          deaths: localDeathsRef.current,
          captures: localCapturesRef.current,
          score: computePlayerScore(localKillsRef.current, localCapturesRef.current),
          pingMs: mpPingMsRef.current,
          isDeployed: mpDeployedRef.current && localHp > 0,
          x: playerPos.x,
          y: playerPos.y,
          z: playerPos.z,
          yaw: soldierBodyYaw,
          pitch: currentPitch,
          vx: velocityX,
          vz: velocityZ,
          crouching: ctrl.crouching,
          prone: Boolean(ctrl.prone),
          stance: ctrl.prone ? 'prone' : ctrl.crouching ? 'crouch' : 'stand',
          aiming: aimBlend > 0.45,
          grounded: isGrounded,
          sprinting:
            !ctrl.aiming &&
            !ctrl.firing &&
            !ctrl.crouching &&
            !ctrl.prone &&
            Math.hypot(velocityX, velocityZ) > 4.6,
          animState: toSimpleFirebaseAnimState(soldier.getAnimState(), localHp),
          hp: localHp,
          vehicleKind: activeVehicle
            ? 'ground'
            : activeAircraft
              ? 'aircraft'
              : 'none',
          vehicleIndex: activeVehicle
            ? activeVehicle.id
            : activeAircraft
              ? activeAircraft.id
              : -1,
          jokrLockKind: jokrLockTarget?.kind ?? null,
          jokrLockIndex: jokrLockTarget?.index ?? null,
          jokrLockLocked: jokrLocked,
          updatedAt: getServerNowMs(),
        };
        const forceSync = forcePlayerSyncNext || forceCustomizationSyncRef.current;
        forcePlayerSyncNext = false;
        forceCustomizationSyncRef.current = false;
        session.syncLocalPlayer(st, forceSync);

        if (activeVehicle) {
          session.syncGroundVehicle(activeVehicle.id, {
            index: activeVehicle.id,
            driverId: localPlayerIdRef.current,
            x: activeVehicle.position.x,
            y: activeVehicle.position.y,
            z: activeVehicle.position.z,
            yaw: activeVehicle.yaw,
            speed: activeVehicle.speed,
            steerAngle: activeVehicle.steerAngle,
            turretYaw: activeVehicle.turretYaw ?? 0,
            gunPitch: activeVehicle.gunPitch ?? 0,
            lightsOn: activeVehicle.lightsOn,
            hp:
              localVehicleHp[activeVehicle.id] ??
              localVehicleMaxHp[activeVehicle.id] ??
              300,
            maxHp: localVehicleMaxHp[activeVehicle.id] ?? 300,
            destroyed: Boolean(localVehicleDestroyed[activeVehicle.id]),
            respawnAt: localVehicleRespawnAt[activeVehicle.id] ?? 0,
            updatedAt: getServerNowMs(),
          });
        }
        if (activeAircraft) {
          session.syncAircraft(activeAircraft.id, {
            index: activeAircraft.id,
            pilotId: localPlayerIdRef.current,
            x: activeAircraft.position.x,
            y: activeAircraft.position.y,
            z: activeAircraft.position.z,
            yaw: activeAircraft.yaw,
            pitch: activeAircraft.pitch,
            roll: activeAircraft.roll,
            speed: activeAircraft.speed,
            throttle: activeAircraft.throttle,
            gearDown: activeAircraft.gearDown,
            hp:
              localAircraftHp[activeAircraft.id] ??
              localAircraftMaxHp[activeAircraft.id] ??
              500,
            maxHp: localAircraftMaxHp[activeAircraft.id] ?? 500,
            destroyed: Boolean(localAircraftDestroyed[activeAircraft.id]),
            respawnAt: localAircraftRespawnAt[activeAircraft.id] ?? 0,
            updatedAt: getServerNowMs(),
          });
        }
        if (
          ac130PlayerActive ||
          (ac130Mode !== 'parked' && ac130OwnerId === localPlayerIdRef.current)
        ) {
          session.syncAc130({
            mode: ac130Mode,
            ownerId: ac130OwnerId,
            pilotId: ac130PlayerActive ? localPlayerIdRef.current : null,
            orbitAngle: ac130OrbitAngle,
            x: ac130Airborne.position.x,
            y: ac130Airborne.position.y,
            z: ac130Airborne.position.z,
            yaw: ac130Airborne.getYaw(),
            pitch: ac130Airborne.getPitch(),
            roll: ac130Airborne.getRoll(),
            aimYaw: ac130AimYaw,
            aimPitch: ac130AimPitch,
            timeLeft: ac130TimeLeft,
            hitsTaken: ac130HitsTaken,
            flaresUsed: ac130FlaresUsed,
            updatedAt: getServerNowMs(),
          });
        }
      };

      if (inMenu || inLobby) {
        if (effectsReady) {
          audio.updateAircraftEngine(false, 0, 0);
          audio.updateJeepEngine(false, 0, 0, 'jeep');
          audio.updateRadarLockAlarm(false);
          audio.stopFootsteps();
          audio.stopAutoGunfire(undefined, false);
          campEnv.aircrafts.forEach((a) => {
            a.setDestroyedState(false);
            a.update({
              delta,
              elapsed,
              throttle: 0,
              pitchInput: 0,
              rollInput: 0,
              gearDown: true,
              isPlayerControlled: false,
              cameraMode: 'chase',
              worldColliders: campEnv.bulletBoxes,
              otherAircrafts: campEnv.aircrafts,
            });
          });
          campEnv.groundVehicles.forEach((v) => {
            v.setDestroyedState(false);
            v.update({
              delta,
              elapsed,
              throttleInput: 0,
              brakeInput: 0,
              steerInput: 0,
              mgAimYawOffset: 0,
              mgAimPitch: 0,
              isPlayerControlled: false,
              cameraMode: 'chase',
              worldSegments: campEnv.colliders,
              worldBoxes: campEnv.boxColliders,
              worldCircles: campEnv.circleColliders,
              aircrafts: campEnv.aircrafts,
              otherJeeps: campEnv.groundVehicles,
            });
          });
          const envState = campEnv.update(elapsed, -32, 8, 0, nightFactor);
          lastWindStrength = envState.windStrength;
          surfaceEffects.update(delta);
          ballistics.update(
            delta,
            lastWindStrength,
            undefined,
            undefined,
            dynamicVehicleBoxes
          );
        }

        if (inLobby) {
          // Live 3D Character Lobby Framing on the Southern Airfield Apron with F-16 & destroyed city skyline behind
          const isPortraitLobby = menuCamera.aspect < 1;
          menuCamera.fov = isPortraitLobby ? 56 : 48;
          menuCamera.updateProjectionMatrix();
          const isCompactShort =
            container.clientHeight > 0 && container.clientHeight < 520;
          const camX = -4.0;
          const camZ = 398.0;
          const camGround = driveableHeightAt(camX, camZ);
          menuCamera.position.set(
            camX,
            camGround + (isCompactShort ? 0.96 : isPortraitLobby ? 1.0 : 1.02),
            camZ
          );
          const lookX = 12.0;
          const lookZ = 424.0;
          menuCamera.lookAt(
            lookX,
            driveableHeightAt(lookX, lookZ) +
              (isCompactShort ? 0.2 : isPortraitLobby ? -4.8 : 0.36),
            lookZ
          );
          menuCamera.updateMatrixWorld();

          menuCamera.getWorldDirection(_forward);
          _forward.y = 0;
          if (_forward.lengthSq() > 1e-5) _forward.normalize();
          _right.crossVectors(_forward, THREE.Object3D.DEFAULT_UP).normalize();

          const fwdDist = isCompactShort ? 4.85 : isPortraitLobby ? 5.65 : 4.3;
          const lateralOffset = isPortraitLobby
            ? 0.22
            : menuCamera.aspect > 1.7
              ? 1.18
              : 0.96;
          const sx =
            menuCamera.position.x +
            _forward.x * fwdDist -
            _right.x * lateralOffset;
          const sz =
            menuCamera.position.z +
            _forward.z * fwdDist -
            _right.z * lateralOffset;
          const sy = driveableHeightAt(sx, sz) + eyeHeight;

          soldier.setFirstPersonAdsHide(false);
          soldier.setUniformColor(uniformColorRef.current);
          soldier.setEquipment(hasArmorRef.current, hasBackpackRef.current);
          playerRig.visible = true;
          playerRig.position.set(sx, sy, sz);
          const baseFaceYaw = Math.atan2(-(camX - sx), -(camZ - sz)) + 0.34;
          playerRig.rotation.y = baseFaceYaw + lobbyYawOffset;
          weaponAimPivot.position.y = 0;
          weaponAimPivot.rotation.x = 0;
          cameraOrbitYaw.position.y = 0;
          cameraOrbitYaw.rotation.y = 0;
          cameraOrbitPitch.rotation.x = 0;

          soldier.update({
            delta,
            elapsed,
            forwardVel: 0,
            rightVel: 0,
            yawRate: 0,
            isGrounded: true,
            isSprinting: false,
            crouchBlend: 0,
            proneBlend: 0,
            aimPitch: -0.06,
            aimBlend: 0,
            combatBlend: 0.15,
            reloadProgress: null,
            forcedAnimState: 'idle',
          });
          weapons.update(
            delta,
            elapsed,
            0,
            true,
            false,
            0.15,
            null,
            soldier.getStridePhase(),
            true
          );
          const lobbyWeaponRev = weapons.getVisualRevision();
          if (lobbyWeaponRev !== lastWeaponVisualRevision) {
            lastWeaponVisualRevision = lobbyWeaponRev;
            soldier.updateWeaponGripOffset(
              weapons.getRightGripLocalOffset(_rightGripOffsetTmp),
              weapons.getLeftGripLocalOffset(_leftGripOffsetTmp),
              weaponIdRef.current
            );
          }
          soldier.solveArmsIK(
            weapons.rightGripTarget,
            weapons.leftGripTarget,
            weapons.getLeftGripMode(),
            weaponIdRef.current
          );
          playerRig.updateMatrixWorld(true);
        } else {
          playerRig.visible = false;
          const orbitAngle = elapsed * 0.075;
          menuCamera.fov = 52;
          menuCamera.updateProjectionMatrix();
          menuCamera.position.set(
            -36 + Math.sin(orbitAngle) * 7.5,
            4.5 + Math.sin(elapsed * 0.25) * 0.35,
            436 + Math.cos(orbitAngle) * 4.5
          );
          menuCamera.lookAt(-64, 2.2, 408);
        }

        if (audioListener.parent !== menuCamera) {
          menuCamera.add(audioListener);
        }
        updateSunShadowFocus(inLobby ? -64 : -54, inLobby ? 418 : 412);
        skyDome.position.copy(menuCamera.position);
        cinematicPipeline.render(scene, menuCamera, {
          exposure: renderer.toneMappingExposure,
          timeSec: totalElapsedSec,
          bypassPostFx: isSoftwareGl,
        });
        hideCaptureScreenMarkers();
        hasRenderedFirstFrame = true;
        if (inMenu) {
          renderedOneMenuFrame = true;
        }
        dismissLoadingAfterFirstRender();
        return;
      }

      try {
        syncMultiplayerFrame();
      } catch {
        // Never allow remote sync anomaly to stall the frame loop
      }

      // 3D Capture Zone Beacons & Deploy-Spawn Processing
      capBeaconsGroup.visible = inMultiplayerCombat;
      if (inMultiplayerCombat) {
        if (
          pendingDeploySpawnRef.current &&
          mpDeployedRef.current &&
          !mpMatchFrozenRef.current
        ) {
          const dSpawn = pendingDeploySpawnRef.current;
          pendingDeploySpawnRef.current = null;
          window.clearTimeout(pendingDeployScreenTimerRef.current);
          pendingDeployScreenTimerRef.current = 0;
          clearRespawnWatchdog();
          setFlirThermalVision(false);
          ac130Thermal = false;
          droneThermal = false;
          tankThermal = false;
          deepCleanScreenFilters();
          if (ac130PlayerActive) {
            try {
              exitAc130Immediate(true);
            } catch {
              ac130PlayerActive = false;
            }
          }
          if (dronePhase !== 'idle') {
            flyingDrone.root.visible = false;
            audio.updateDroneBuzz(false, 0);
            if (activeDroneId) {
              roomSessionRef.current?.removeDrone(activeDroneId);
            }
            activeDroneId = '';
            dronePhase = 'idle';
            dronePhaseTimer = 0;
            returnCameraFromDrone();
          }
          if (activeVehicle) {
            try {
              exitGroundVehicleImmediate(activeVehicle);
            } catch {
              activeVehicle = null;
            }
          }
          if (activeAircraft) {
            try {
              exitAircraftImmediate(activeAircraft, false);
            } catch {
              activeAircraft = null;
            }
          }
          parachuteActive = false;
          parachuteGroup.visible = false;

          const dCtrl = controlsRef.current;
          dCtrl.aiming = false;
          dCtrl.firing = false;
          dCtrl.fireTapQueued = false;
          dCtrl.crouching = false;
          dCtrl.prone = false;
          dCtrl.jumpRequested = false;
          dCtrl.reloadRequested = false;
          dCtrl.jeepEnterExitRequested = false;
          dCtrl.flightEnterExitRequested = false;
          dCtrl.flightThrottle = 0;
          dCtrl.flightPitch = 0;
          dCtrl.flightRoll = 0;
          dCtrl.flightFireMg = false;
          dCtrl.flightFireMissileRequested = false;
          dCtrl.flightMissileTypeToggleRequested = false;
          dCtrl.flightFlaresRequested = false;
          dCtrl.jeepThrottle = 0;
          dCtrl.jeepBrake = 0;
          dCtrl.jeepSteer = 0;
          dCtrl.jeepFireMg = false;
          dCtrl.jeepSmokeRequested = false;
          prevJeepMissileWarn = false;
          prevAircraftMissileWarn = false;
          wasAimActiveUi = false;
          explosionShakeTimer = 0;
          explosionShakeIntensity = 0;
          damageFlashNonce = 0;
          lastDamageAmount = 0;
          lastDamageAngleRad = null;

          const gy = driveableHeightAt(dSpawn.x, dSpawn.z);
          playerPos.set(dSpawn.x, gy + eyeHeight, dSpawn.z);
          velocityX = 0;
          velocityZ = 0;
          velocityY = 0;
          isGrounded = true;
          isJumpAirborne = false;
          targetYaw = dSpawn.yaw;
          currentYaw = dSpawn.yaw;
          soldierBodyYaw = dSpawn.yaw;
          moveRefYaw = dSpawn.yaw;
          freeOrbitActive = false;
          prevYaw = dSpawn.yaw;
          targetPitch = -0.05;
          currentPitch = -0.05;
          yawInertia = 0;
          pitchInertia = 0;
          aimBlend = 0;
          crouchBlend = 0;
          proneBlend = 0;
          cameraRecoilPitch = 0;
          cameraRecoilYaw = 0;
          combatStanceBlend = 0;
          smoothCamDistScale = 1;
          prevWantsToFire = false;
          pendingRaiseShot = false;
          pendingRaiseShotTimer = 0;
          fireCooldown = 0;
          firePoseHoldTimer = 0;
          localHp = SOLDIER_MAX_HP;
          localRespawnTimer = 0;
          localRespawnAtMs = 0;
          lastRespawnServerMs = getServerNowMs();
          remoteHitQueueRef.current.length = 0;
          ammoByWeapon[activeWeapon] = WEAPON_SPECS[activeWeapon].maxAmmo;
          weapons.syncAmmoState(activeWeapon, ammoByWeapon[activeWeapon]);
          reloading = false;
          reloadTimer = 0;
          reloadHudTimer = 0;
          playerRig.position.copy(playerPos);
          playerRig.rotation.y = soldierBodyYaw;
          weaponAimPivot.position.y = 0;
          weaponAimPivot.rotation.x = currentPitch;
          cameraOrbitYaw.position.y = 0;
          cameraOrbitYaw.rotation.y = 0;
          cameraOrbitPitch.rotation.x = currentPitch;
          playerRig.visible = true;
          weapons.root.visible = true;
          soldier.setFirstPersonAdsHide(false);
          if (camera.parent !== cameraOrbitPitch) {
            cameraOrbitPitch.add(camera);
          }
          camera.position.copy(_tpsCamPos);
          camera.rotation.set(0, 0, 0);
          camera.fov = cameraManager.getSoldierThirdPerson(_tpsCamPos).fov;
          camera.near = 0.1;
          camera.updateProjectionMatrix();
          forcePlayerSyncNext = true;
          try {
            audio.stopFootsteps();
            audio.stopAutoGunfire(undefined, false);
            audio.updateRadarLockAlarm(false);
            audio.updateAircraftEngine(false, 0, 0);
            audio.updateJeepEngine(false, 0, 0, 'jeep');
          } catch {
            // Ignore audio errors during deploy
          }
          resetJokrLockState(true);
          resetAircraftLockState(true);
          onCrouchChangeRef.current?.(false);
          onProneChangeRef.current?.(false);
          onAimActiveChangeRef.current?.(false);
          notifyWeaponHud();
          emitAircraftHud();
          emitJeepHud();
          emitHealthHudSnapshot();
        }

        // Freeze staging camera / drop HP to 0 if undeployed or match ended
        if (!mpDeployedRef.current || mpMatchFrozenRef.current) {
          localHp = 0;
          playerRig.visible = false;
        }

        // Update 3D beacon visuals from capturePointsRef (12m progress ring + waving team flag)
        const cpMap = capturePointsRef.current;
        flagWaveAccum += delta;
        const updateFlagWaveNow = flagWaveAccum >= 0.05;
        if (updateFlagWaveNow) flagWaveAccum = 0;
        for (const cid of CAPTURE_POINT_IDS) {
          const st = cpMap[cid];
          const entry = capBeaconEntries[cid];
          if (!entry || !st) continue;

          const fillFrac = THREE.MathUtils.clamp((st.progress || 0) / 100, 0, 1);
          const targetTeamColorHex =
            st.owner === 'blue'
              ? 0x3b82f6
              : st.owner === 'red'
                ? 0xef4444
                : st.capturingTeam === 'blue'
                  ? 0x3b82f6
                  : st.capturingTeam === 'red'
                    ? 0xef4444
                    : 0xffffff;

          if (st.contested) {
            const pulse = 0.5 + 0.5 * Math.sin(elapsed * 7.5);
            entry.ringMat.color.copy(_capColorWhite).lerp(_capColorAmber, pulse);
          } else if (st.owner === 'neutral') {
            _capColorTarget.setHex(targetTeamColorHex);
            entry.ringMat.color.copy(_capColorWhite).lerp(_capColorTarget, fillFrac);
          } else {
            _capColorTarget.setHex(targetTeamColorHex);
            entry.ringMat.color.copy(_capColorWhite).lerp(_capColorTarget, Math.max(0.25, fillFrac));
          }

          entry.ringMat.opacity = 0.62 + Math.sin(elapsed * 3.0) * 0.14;
          entry.fillMat.color.copy(entry.ringMat.color);
          entry.fillMat.opacity = st.progress > 1 ? 0.12 + fillFrac * 0.14 : 0.05;
          const fillScale = Math.max(0.08, fillFrac);
          entry.fillMesh.scale.set(fillScale, 1, fillScale);

          const flagColorHex =
            st.owner === 'blue' ? 0x3b82f6 : st.owner === 'red' ? 0xef4444 : 0xffffff;
          entry.flagMat.color.setHex(flagColorHex);
          entry.orbMat.color.copy(entry.ringMat.color);
          entry.orbMesh.position.y = 14.3 + Math.sin(elapsed * 2.8) * 0.18;

          if (updateFlagWaveNow) {
            const phaseOffset = cid === 'A' ? 0 : cid === 'B' ? 1.4 : 2.8;
            const windWaveAmp = 0.45 + lastWindStrength * 0.25;
            entry.flagMesh.rotation.y = Math.sin(elapsed * 1.35 + phaseOffset) * 0.16;
            const posAttr = entry.flagGeo.attributes.position;
            for (let vi = 0; vi < posAttr.count; vi++) {
              const vx = posAttr.getX(vi);
              const vy = posAttr.getY(vi);
              const wave =
                Math.sin(elapsed * (4.8 + lastWindStrength * 1.6) - vx * 1.15 + vy * 0.4 + phaseOffset) *
                (vx / 4.8) *
                windWaveAmp;
              posAttr.setZ(vi, wave);
            }
            posAttr.needsUpdate = true;
          }
        }

        // Step capture logic at 4Hz when match active
        if (!mpMatchFrozenRef.current) {
          captureStepTimer += delta;
          if (captureStepTimer >= 0.25) {
            const dtStep = captureStepTimer;
            captureStepTimer = 0;
            const participantList: Array<{
              id: string;
              team: TeamId;
              x: number;
              z: number;
              hp: number;
              isDeployed: boolean;
            }> = [
              {
                id: localPlayerIdRef.current,
                team: mpTeamRef.current,
                x: playerPos.x,
                z: playerPos.z,
                hp: localHp,
                isDeployed: mpDeployedRef.current && localHp > 0,
              },
            ];
            remoteActors.forEach((actor) => {
              participantList.push({
                id: actor.id,
                team: actor.state.team === 'red' ? 'red' : 'blue',
                x: actor.pos.x,
                z: actor.pos.z,
                hp: actor.state.hp,
                isDeployed: actor.state.isDeployed ?? actor.state.hp > 0,
              });
            });

            const pointCoords = {
              A: { x: TACTICAL_MAP_NODES.A.x, z: TACTICAL_MAP_NODES.A.z },
              B: { x: TACTICAL_MAP_NODES.B.x, z: TACTICAL_MAP_NODES.B.z },
              C: { x: TACTICAL_MAP_NODES.C.x, z: TACTICAL_MAP_NODES.C.z },
            };

            const res = stepCapturePoints(
              capturePointsRef.current,
              participantList,
              pointCoords,
              dtStep,
              getServerNowMs()
            );

            // Lowest active playerId acts as deterministic capture authority to avoid write conflicts
            const sortedIds = participantList.map((p) => p.id).sort();
            const isCaptureAuthority = sortedIds[0] === localPlayerIdRef.current;
            if (isCaptureAuthority && res.changed) {
              capturePointsRef.current = res.next;
              roomSessionRef.current?.syncCapturePoints(res.next);
              onCapturePointsUpdateRef.current?.(res.next);
            }
            if (isCaptureAuthority && !mpMatchFrozenRef.current) {
              const nowMs = getServerNowMs();
              const effectivePoints = res.changed ? res.next : capturePointsRef.current;

              // Accumulate team scores (+2 pts/sec per held zone + 5 pts per kill) toward 500-point win target
              const currentRound = latestMatchStateRef.current?.roundNumber ?? 1;
              if (currentRound !== trackedScoreRound) {
                trackedScoreRound = currentRound;
                blueHoldAccum = 0;
                redHoldAccum = 0;
                lastSyncedBlueScore = -1;
                lastSyncedRedScore = -1;
              }
              let blueKillsTotal = mpTeamRef.current === 'blue' ? localKillsRef.current : 0;
              let redKillsTotal = mpTeamRef.current === 'red' ? localKillsRef.current : 0;
              remoteActors.forEach((actor) => {
                const k = Math.max(0, Math.round(actor.state.kills || 0));
                if (actor.state.team === 'red') redKillsTotal += k;
                else blueKillsTotal += k;
              });
              if (lastSyncedBlueScore === -1 && latestMatchStateRef.current) {
                blueHoldAccum = Math.max(
                  0,
                  (latestMatchStateRef.current.blueScore ?? 0) - blueKillsTotal * TEAM_KILL_POINTS
                );
                redHoldAccum = Math.max(
                  0,
                  (latestMatchStateRef.current.redScore ?? 0) - redKillsTotal * TEAM_KILL_POINTS
                );
              }
              let blueZonesOwned = 0;
              let redZonesOwned = 0;
              for (const cid of CAPTURE_POINT_IDS) {
                if (effectivePoints[cid]?.owner === 'blue') blueZonesOwned += 1;
                else if (effectivePoints[cid]?.owner === 'red') redZonesOwned += 1;
              }
              blueHoldAccum += blueZonesOwned * TEAM_HOLD_POINTS_PER_SEC * dtStep;
              redHoldAccum += redZonesOwned * TEAM_HOLD_POINTS_PER_SEC * dtStep;

              const nextBlueScore = Math.min(
                TEAM_WIN_SCORE,
                Math.round(blueHoldAccum) + blueKillsTotal * TEAM_KILL_POINTS
              );
              const nextRedScore = Math.min(
                TEAM_WIN_SCORE,
                Math.round(redHoldAccum) + redKillsTotal * TEAM_KILL_POINTS
              );
              if (
                nextBlueScore !== lastSyncedBlueScore ||
                nextRedScore !== lastSyncedRedScore
              ) {
                lastSyncedBlueScore = nextBlueScore;
                lastSyncedRedScore = nextRedScore;
                roomSessionRef.current?.syncMatchScores(nextBlueScore, nextRedScore);
              }

              const dom = evaluateTotalDominationTransition(
                latestMatchStateRef.current?.dominationTeam,
                latestMatchStateRef.current?.dominationEndsAt,
                effectivePoints,
                nowMs
              );
              if (dom.changed) {
                latestMatchStateRef.current = {
                  matchStartTime: latestMatchStateRef.current?.matchStartTime ?? nowMs,
                  durationSec: latestMatchStateRef.current?.durationSec ?? 600,
                  roundNumber: currentRound,
                  endedAt: latestMatchStateRef.current?.endedAt ?? null,
                  dominationTeam: dom.dominationTeam,
                  dominationEndsAt: dom.dominationEndsAt,
                  blueScore: nextBlueScore,
                  redScore: nextRedScore,
                };
                void roomSessionRef.current?.setTotalDomination(
                  dom.dominationTeam,
                  dom.dominationEndsAt
                );
              }
              if (
                dom.shouldEndMatch ||
                nextBlueScore >= TEAM_WIN_SCORE ||
                nextRedScore >= TEAM_WIN_SCORE
              ) {
                void roomSessionRef.current?.markMatchEnded(nowMs);
              }
            }

            for (const comp of res.completions) {
              if (comp.beneficiaryPlayerIds.includes(localPlayerIdRef.current)) {
                localCapturesRef.current += 1;
                forcePlayerSyncNext = true;
                onMpNoticeRef.current?.(`تم الاستحواذ على النقطة ${comp.pointId}! (+200 نقطة)`);
              }
            }

            // Detect if local player is inside any capture radius for live HUD progress bar
            let insidePoint: ActiveCaptureHudState | null = null;
            if (mpDeployedRef.current && localHp > 0) {
              const effectiveMap = isCaptureAuthority ? res.next : capturePointsRef.current;
              for (const cid of CAPTURE_POINT_IDS) {
                const ptCoord = pointCoords[cid];
                const dSq =
                  (playerPos.x - ptCoord.x) * (playerPos.x - ptCoord.x) +
                  (playerPos.z - ptCoord.z) * (playerPos.z - ptCoord.z);
                if (dSq <= CAPTURE_RADIUS_M * CAPTURE_RADIUS_M) {
                  const s = effectiveMap[cid];
                  if (s.owner !== mpTeamRef.current || s.contested || s.progress < 100) {
                    insidePoint = {
                      pointId: cid,
                      progress: s.progress,
                      capturingTeam: s.capturingTeam,
                      contested: s.contested,
                    };
                  }
                  break;
                }
              }
            }
            const capSig = insidePoint
              ? `${insidePoint.pointId}:${Math.round(insidePoint.progress)}:${insidePoint.capturingTeam ?? 'none'}:${insidePoint.contested ? 1 : 0}`
              : '';
            if (capSig !== lastActiveCaptureSigRef.current) {
              lastActiveCaptureSigRef.current = capSig;
              onActiveCaptureZoneChangeRef.current?.(insidePoint);
            }
          }
        } else if (lastActiveCaptureSigRef.current !== '') {
          lastActiveCaptureSigRef.current = '';
          onActiveCaptureZoneChangeRef.current?.(null);
        }
      }

      // Tick cooldowns / reloads / overheat for Drone Truck & AC-130 Gunship
      if (droneTruckCooldown > 0) {
        droneTruckCooldown = Math.max(0, droneTruckCooldown - delta);
        if (droneTruckCooldown <= 0) {
          lastDroneTruck?.setDroneRackLoaded?.(true);
          emitDroneHud();
        }
      }
      if (ac130FireCooldown25 > 0) {
        ac130FireCooldown25 = Math.max(0, ac130FireCooldown25 - delta);
      }
      if (ac130FireCooldown40 > 0) {
        ac130FireCooldown40 = Math.max(0, ac130FireCooldown40 - delta);
      }
      if (ac130Reload105mmLeft > 0) {
        ac130Reload105mmLeft = Math.max(0, ac130Reload105mmLeft - delta);
        if (ac130Reload105mmLeft === 0 && ac130PlayerActive) {
          audio.playAc130ReloadComplete();
        }
      }
      if (ac130Reload40mmLeft > 0) {
        ac130Reload40mmLeft = Math.max(0, ac130Reload40mmLeft - delta);
        if (ac130Reload40mmLeft === 0) {
          ac130Ammo40mm = AC130_40MM_MAG_SIZE;
          if (ac130PlayerActive) audio.playAc130ReloadComplete();
        }
      }
      const firing25Now =
        ac130PlayerActive &&
        ac130Weapon === '25mm' &&
        !ac130Overheated25mm &&
        Boolean(ctrl.ac130Fire);
      if (!firing25Now && ac130Heat25mm > 0) {
        ac130Heat25mm = Math.max(0, ac130Heat25mm - AC130_25MM_COOL_RATE * delta);
        if (ac130Overheated25mm && ac130Heat25mm <= 0.14) {
          ac130Overheated25mm = false;
        }
      }

      // Update autonomous Fire-and-Forget Terminal Dive drones (Zero-GC Pooled)
      for (let di = 0; di < divingDrones.length; di++) {
        const dd = divingDrones[di];
        if (!dd.active) continue;
        dd.age += delta;
        _diveTargetTmp.subVectors(dd.target, dd.pos);
        const remDist = _diveTargetTmp.length();
        if (remDist > 0.05) {
          _diveTargetTmp.divideScalar(remDist);
          dd.vel.copy(_diveTargetTmp).multiplyScalar(82);
        }
        dd.pos.addScaledVector(dd.vel, delta);
        dd.mesh.root.position.copy(dd.pos);
        dd.mesh.root.lookAt(dd.target);
        dd.mesh.spinRotors(delta, SHAHED_MAX_OMEGA, 0.68);
        dd.mesh.setControlSurfaces(-0.38, -0.38, 0);
        if (effectsReady) {
          audio.syncDroneSpatialAudio(`dive_${di}`, dd.mesh.root, true, 1.0, true);
        }

        let diveHit = remDist < 2.6 || dd.age > 9.0;
        let diveDirectVeh: { kind: 'ground' | 'aircraft'; index: number } | undefined;
        const gy = driveableHeightAt(dd.pos.x, dd.pos.z) + 0.35;
        if (!diveHit && dd.pos.y <= gy) {
          dd.pos.y = gy;
          diveHit = true;
        }
        if (!diveHit) {
          const diveBoxes = campEnv.spatialGrid.queryBulletBoxes(
            dd.pos.x,
            dd.pos.z,
            COLLISION_FILTER_DIST
          );
          for (let bx = 0; bx < diveBoxes.length; bx++) {
            const box = diveBoxes[bx];
            const maxReach =
              COLLISION_FILTER_DIST +
              box.halfExtents.x +
              box.halfExtents.y +
              box.halfExtents.z;
            if (
              Math.abs(dd.pos.x - box.center.x) > maxReach ||
              Math.abs(dd.pos.z - box.center.z) > maxReach
            ) {
              continue;
            }
            _diveBoxLocal.subVectors(dd.pos, box.center).applyQuaternion(box.invQuat);
            if (
              Math.abs(_diveBoxLocal.x) <= box.halfExtents.x + 0.65 &&
              Math.abs(_diveBoxLocal.y) <= box.halfExtents.y + 0.65 &&
              Math.abs(_diveBoxLocal.z) <= box.halfExtents.z + 0.65
            ) {
              diveHit = true;
              diveDirectVeh = boxToVehicleMap.get(box);
              break;
            }
          }
        }
        if (!diveHit) {
          for (let vi = 0; vi < campEnv.groundVehicles.length; vi++) {
            if (localVehicleDestroyed[vi]) continue;
            const gv = campEnv.groundVehicles[vi];
            if (dd.pos.distanceTo(gv.position) < gv.collisionRadius + 1.4) {
              diveHit = true;
              diveDirectVeh = { kind: 'ground', index: vi };
              break;
            }
          }
        }
        if (diveHit) {
          _boomPosTmp.copy(dd.pos);
          dd.active = false;
          dd.mesh.root.visible = false;
          audio.removeDroneSpatialAudio(`dive_${di}`);
          vehicleExplosions.spawn(_boomPosTmp, 'shahed');
          if (diveDirectVeh) {
            triggerVehicleDestruction(diveDirectVeh.kind, diveDirectVeh.index, false);
          }
          handleProjectileExplosion(_boomPosTmp, false, 'shahed', diveDirectVeh);
          if (inMultiplayerCombat) {
            roomSessionRef.current?.removeDrone(dd.id);
            roomSessionRef.current?.emitCombatEvent({
              kind: 'drone_detonate',
              ox: _boomPosTmp.x,
              oy: _boomPosTmp.y,
              oz: _boomPosTmp.z,
              dx: 0,
              dy: 1,
              dz: 0,
              blastRadius: 32,
            });
          }
        }
      }

      // Global AC-130 Heavy Gunship State (40s Orbit / Smart AI Support / Straight Horizon Exit / Downed / Remote MP)
      camera.getWorldPosition(_camAudioWorld);

      const tickAc130DefenseAndFlares = () => {
        if (!ac130Airborne.root.visible) {
          ac130IncomingAlert = false;
          return;
        }
        const incomingClose = ballistics.hasIncomingMissileNear(
          ac130Airborne.position,
          96,
          'ac130:0',
          ac130Airborne.colliderBox
        );
        const lockedByAnyEnemy = hasIncomingEnemyThreat(
          'ac130',
          0,
          ac130Airborne.position,
          125,
          ac130Airborne.colliderBox
        );
        ac130IncomingAlert = incomingClose || lockedByAnyEnemy;

        if (incomingClose && !ac130FlaresUsed) {
          deployAc130Flares(true);
          if (ac130PlayerActive) {
            onMpNoticeRef.current?.('صاروخ قادم! إطلاق تلقائي للشهب الحرارية');
          }
        }
        if (ac130PlayerActive && ac130IncomingAlert) {
          ac130IncomingBeepTimer -= delta;
          if (ac130IncomingBeepTimer <= 0) {
            ac130IncomingBeepTimer = incomingClose ? 0.22 : 0.48;
            audio.playSniperLockWarning();
          }
        }
      };

      const resetAc130MissionToParked = (syncToRoom = true) => {
        ac130Mode = 'parked';
        ac130OwnerId = null;
        ac130TimeLeft = 0;
        ac130ExitTimer = 0;
        ac130DownedTimer = 0;
        ac130HitsTaken = 0;
        ac130FlaresUsed = false;
        ac130IncomingAlert = false;
        ac130Airborne.root.visible = false;
        audio.updateAc130Turboprop(false, 999);
        if (syncToRoom && inMultiplayerCombat) {
          roomSessionRef.current?.syncAc130(
            {
              mode: 'parked',
              ownerId: null,
              pilotId: null,
              orbitAngle: 0,
              x: AC130_ORBIT_RADIUS,
              y: AC130_ORBIT_ALT,
              z: 0,
              yaw: 0,
              pitch: 0,
              roll: 0,
              aimYaw: 0,
              aimPitch: -0.68,
              timeLeft: 0,
              hitsTaken: 0,
              flaresUsed: false,
              updatedAt: getServerNowMs(),
            },
            true
          );
        }
        emitAc130Hud();
      };

      ac130AudioActiveNow = false;
      if (ac130PlayerActive) {
        ac130Mode = 'orbit';
        ac130AudioActiveNow = true;
        ac130TimeLeft = Math.max(0, ac130TimeLeft - delta);
        ac130OrbitAngle += 0.14 * delta;
        ac130Airborne.updateOrbit(
          ac130OrbitAngle,
          AC130_ORBIT_RADIUS,
          AC130_ORBIT_ALT,
          0,
          0
        );
        ac130Airborne.updateProps(delta, 48);
        ac130Airborne.root.visible = true;
        audio.updateAc130Turboprop(false, 999);
        tickAc130DefenseAndFlares();

        if (ac130TimeLeft <= 0) {
          exitAc130Immediate(false, 'exiting');
          onMpNoticeRef.current?.('انتهت مدة المهمة، تغادر طائرة AC-130 نحو الأفق');
        }
      } else if (ac130Mode === 'ai_support') {
        ac130AudioActiveNow = !ac130ExitedSilenceAudio && !parachuteActive;
        ac130TimeLeft = Math.max(0, ac130TimeLeft - delta);
        ac130OrbitAngle += 0.14 * delta;
        ac130Airborne.updateOrbit(
          ac130OrbitAngle,
          AC130_ORBIT_RADIUS,
          AC130_ORBIT_ALT,
          0,
          0
        );
        ac130Airborne.updateProps(delta, 48);
        ac130Airborne.root.visible = true;
        audio.updateAc130Turboprop(false, 999);
        tickAc130DefenseAndFlares();

        if (ac130TimeLeft <= 0) {
          ac130Mode = 'exiting';
          ac130ExitTimer = 6.5;
          emitAc130Hud();
        } else if (
          !inMultiplayerCombat ||
          ac130OwnerId === localPlayerIdRef.current
        ) {
          // Smart Auto-Pilot Targeting: prioritize hostiles & non-allied targets with context-aware cannon selection
          ac130AiFireTimer -= delta;
          if (ac130AiFireTimer <= 0) {
            let bestTargetPos: THREE.Vector3 | null = null;
            let bestWeapon: Ac130WeaponId = '25mm';
            let targetScore = -1;

            const isSafeFromAllies = (p: THREE.Vector3): boolean => {
              if (!ac130PlayerActive && localHp > 0 && p.distanceTo(playerPos) < 22) {
                return false;
              }
              for (let vi = 0; vi < campEnv.groundVehicles.length; vi++) {
                if (!isAlliedGroundVehicle(vi) || localVehicleDestroyed[vi]) continue;
                if (p.distanceTo(campEnv.groundVehicles[vi].position) < 20) return false;
              }
              let allyConflict = false;
              remoteActors.forEach((actor) => {
                if (actor.state.hp > 0 && isAlliedRemoteActor(actor)) {
                  if (p.distanceTo(actor.pos) < 20) allyConflict = true;
                }
              });
              return !allyConflict;
            };

            // Check enemy soldiers (multiplayer opponents not allied)
            let bestSoldierPos: THREE.Vector3 | null = null;
            let soldierNeighbors = 0;
            if (inMultiplayerCombat) {
              remoteActors.forEach((actor) => {
                if (
                  actor.state.hp <= 0 ||
                  actor.state.vehicleKind !== 'none' ||
                  isAlliedRemoteActor(actor)
                ) {
                  return;
                }
                if (!isSafeFromAllies(actor.pos)) return;
                if (!bestSoldierPos) {
                  bestSoldierPos = actor.pos;
                  targetScore = 2;
                } else if (actor.pos.distanceTo(bestSoldierPos) < 16) {
                  soldierNeighbors++;
                }
              });
            }

            // Check hostile / non-allied ground vehicles
            for (let vi = 0; vi < campEnv.groundVehicles.length; vi++) {
              if (localVehicleDestroyed[vi] || isAlliedGroundVehicle(vi)) continue;
              const gv = campEnv.groundVehicles[vi];
              if (gv === activeVehicle) continue;
              if (!isSafeFromAllies(gv.position)) continue;
              const score = gv.kind === 'tank' ? 5 : 4;
              if (score > targetScore) {
                targetScore = score;
                bestTargetPos = gv.position;
                bestWeapon = ac130Reload105mmLeft <= 0 ? '105mm' : '40mm';
              }
            }

            // Check airborne non-allied F-16s
            for (let ai = 0; ai < campEnv.aircrafts.length; ai++) {
              if (localAircraftDestroyed[ai]) continue;
              const ac = campEnv.aircrafts[ai];
              if (ac === activeAircraft) continue;
              if (!isSafeFromAllies(ac.position)) continue;
              if (3 > targetScore) {
                targetScore = 3;
                bestTargetPos = ac.position;
                bestWeapon = '40mm';
              }
            }

            if (bestSoldierPos && (soldierNeighbors >= 1 || targetScore <= 2)) {
              bestTargetPos = bestSoldierPos;
              bestWeapon =
                soldierNeighbors >= 1 && ac130Reload105mmLeft <= 0
                  ? '105mm'
                  : '25mm';
            }

            if (bestTargetPos) {
              if (bestWeapon === '105mm' && ac130Reload105mmLeft > 0) {
                bestWeapon = ac130Reload40mmLeft <= 0 ? '40mm' : '25mm';
              }
              if (bestWeapon === '40mm' && (ac130Reload40mmLeft > 0 || ac130Ammo40mm <= 0)) {
                bestWeapon = '25mm';
              }
              ac130Airborne.getWeaponMuzzle(bestWeapon, _ac130MuzzleTmp);
              _ac130DirTmp.subVectors(bestTargetPos, _ac130MuzzleTmp).normalize();
              ballistics.spawnAc130Round(
                _ac130MuzzleTmp,
                _ac130DirTmp,
                bestWeapon,
                false,
                ac130Airborne.colliderBox
              );
              const shotDist = _ac130MuzzleTmp.distanceTo(_camAudioWorld);
              audio.playAc130Shot(bestWeapon, shotDist, _ac130MuzzleTmp);

              if (bestWeapon === '105mm') {
                ac130Reload105mmLeft = AC130_105MM_RELOAD_SECS;
                ac130AiFireTimer = 1.6;
              } else if (bestWeapon === '40mm') {
                ac130Ammo40mm = Math.max(0, ac130Ammo40mm - 1);
                if (ac130Ammo40mm <= 0) ac130Reload40mmLeft = AC130_40MM_RELOAD_SECS;
                ac130AiFireTimer = 0.55;
              } else {
                ac130AiFireTimer = 0.22;
              }

              if (inMultiplayerCombat) {
                const acSoundType: SpatialSoundType =
                  bestWeapon === '25mm'
                    ? 'ac130_25mm'
                    : bestWeapon === '40mm'
                      ? 'ac130_40mm'
                      : 'ac130_105mm';
                roomSessionRef.current?.emitSoundEvent(
                  acSoundType,
                  _ac130MuzzleTmp.x,
                  _ac130MuzzleTmp.y,
                  _ac130MuzzleTmp.z
                );
                roomSessionRef.current?.emitCombatEvent({
                  kind: acSoundType,
                  ox: _ac130MuzzleTmp.x,
                  oy: _ac130MuzzleTmp.y,
                  oz: _ac130MuzzleTmp.z,
                  dx: _ac130DirTmp.x,
                  dy: _ac130DirTmp.y,
                  dz: _ac130DirTmp.z,
                });
              }
            } else {
              ac130AiFireTimer = 0.75;
            }
          }
          ac130HudEmitTimer += delta;
          if (ac130HudEmitTimer > 0.25) {
            ac130HudEmitTimer = 0;
            emitAc130Hud();
          }
        }
      } else if (ac130Mode === 'exiting') {
        ac130AudioActiveNow = !ac130ExitedSilenceAudio && !parachuteActive;
        ac130ExitTimer -= delta;
        ac130Airborne.root.visible = true;
        ac130Airborne.updateStraightExit(delta, 64);
        ac130Airborne.updateProps(delta, 48);
        audio.updateAc130Turboprop(false, 999);
        if (
          ac130ExitTimer <= 0 ||
          ac130Airborne.position.length() > 540
        ) {
          resetAc130MissionToParked(true);
        }
      } else if (ac130Mode === 'downed') {
        ac130DownedTimer -= delta;
        ac130Airborne.root.visible = true;
        ac130Airborne.updateDowned(delta, 24);
        ac130Airborne.updateProps(delta, 18);
        ballistics.spawnVehicleDamageFX(ac130Airborne.position, true);
        audio.updateAc130Turboprop(false, 999);
        const crashGy = driveableHeightAt(
          ac130Airborne.position.x,
          ac130Airborne.position.z
        );
        if (ac130DownedTimer <= 0 || ac130Airborne.position.y <= crashGy + 3) {
          vehicleExplosions.spawn(ac130Airborne.position, 'f16');
          debrisPhysics.spawnVehicleDebris(ac130Airborne.position, 'aircraft', 15);
          audio.playExplosion(
            ac130Airborne.position.distanceTo(_camAudioWorld),
            4.5,
            ac130Airborne.position
          );
          if (
            inMultiplayerCombat &&
            (ac130OwnerId === localPlayerIdRef.current || ac130OwnerId === null)
          ) {
            roomSessionRef.current?.emitSoundEvent(
              'explosion_heavy',
              ac130Airborne.position.x,
              ac130Airborne.position.y,
              ac130Airborne.position.z
            );
          }
          resetAc130MissionToParked(true);
        }
      } else if (
        inMultiplayerCombat &&
        remoteAc130Ref.current &&
        remoteAc130Ref.current.mode !== 'parked' &&
        remoteAc130Ref.current.ownerId !== localPlayerIdRef.current &&
        Date.now() - remoteAc130Ref.current.updatedAt < 14000
      ) {
        const ra = remoteAc130Ref.current;
        ac130AudioActiveNow =
          ra.mode !== 'downed' && !ac130ExitedSilenceAudio && !parachuteActive;
        ac130Airborne.root.visible = true;
        ac130Airborne.applyTransform(ra.x, ra.y, ra.z, ra.yaw, ra.pitch, ra.roll);
        ac130Airborne.updateProps(delta, ra.mode === 'downed' ? 18 : 48);
        if (ra.mode === 'downed') {
          ballistics.spawnVehicleDamageFX(ac130Airborne.position, true);
        }
        ac130FlaresUsed = ra.flaresUsed;
        ac130HitsTaken = ra.hitsTaken;
        audio.updateAc130Turboprop(false, 999);
      } else {
        ac130Mode = 'parked';
        ac130OwnerId = null;
        ac130TimeLeft = 0;
        ac130Airborne.root.visible = false;
        audio.syncAc130SpatialAudio(ac130Airborne.root, false);
        audio.updateAc130Turboprop(false, 999);
      }

      // Update Pooled Allied IR Strobe Beacons (blinking double-flash MS-2000 pulse in thermal view)
      if (flirThermalActive) {
        irStrobeInst.visible = true;
        const strobeCycle = elapsed % 1.15;
        const strobeOn =
          strobeCycle < 0.08 || (strobeCycle > 0.16 && strobeCycle < 0.24);
        let strobeCount = 0;
        if (strobeOn) {
          _irStrobeQuatTmp.identity();
          const pulseScale = 1.15 + Math.sin(elapsed * 24) * 0.2;
          _irStrobeScaleTmp.setScalar(pulseScale);
          for (let vi = 0; vi < campEnv.groundVehicles.length && strobeCount < MAX_IR_STROBES; vi++) {
            if (localVehicleDestroyed[vi] || !isAlliedGroundVehicle(vi)) continue;
            const gv = campEnv.groundVehicles[vi];
            _irStrobePosTmp.set(gv.position.x, gv.position.y + 3.4, gv.position.z);
            _irStrobeMat4Tmp.compose(_irStrobePosTmp, _irStrobeQuatTmp, _irStrobeScaleTmp);
            irStrobeInst.setMatrixAt(strobeCount++, _irStrobeMat4Tmp);
          }
          remoteActors.forEach((actor) => {
            if (
              strobeCount < MAX_IR_STROBES &&
              actor.state.hp > 0 &&
              isAlliedRemoteActor(actor)
            ) {
              _irStrobePosTmp.set(actor.pos.x, actor.pos.y + 2.35, actor.pos.z);
              _irStrobeMat4Tmp.compose(_irStrobePosTmp, _irStrobeQuatTmp, _irStrobeScaleTmp);
              irStrobeInst.setMatrixAt(strobeCount++, _irStrobeMat4Tmp);
            }
          });
        }
        for (let i = strobeCount; i < MAX_IR_STROBES; i++) {
          irStrobeInst.setMatrixAt(i, _zeroMatrix4);
        }
        irStrobeInst.instanceMatrix.needsUpdate = true;
      } else if (irStrobeInst.visible) {
        irStrobeInst.visible = false;
      }

      const terminalAvailable =
        !ac130PlayerActive &&
        ac130Mode === 'parked' &&
        (!inMultiplayerCombat ||
          !remoteAc130Ref.current ||
          remoteAc130Ref.current.mode === 'parked' ||
          Date.now() - remoteAc130Ref.current.updatedAt >= 14000);
      campEnv.ac130Terminal.update(elapsed, terminalAvailable);

      // Local soldier auto-respawn timer (single-player training & combat; multiplayer returns to Deploy Map)
      if (
        localHp <= 0 &&
        (screenModeRef.current === 'training' || screenModeRef.current === 'combat')
      ) {
        if (localRespawnAtMs <= 0) {
          // Defensive guarantee: never allow a permanently stuck dead state
          localRespawnAtMs = Date.now() + SOLDIER_RESPAWN_MS;
          localRespawnTimer = SOLDIER_RESPAWN_MS / 1000;
          forcePlayerSyncNext = true;
          armRespawnWatchdog();
          emitHealthHudSnapshot();
        }
        localRespawnTimer = Math.max(0, (localRespawnAtMs - Date.now()) / 1000);
        if (Date.now() >= localRespawnAtMs) {
          try {
            respawnLocalSoldier();
          } catch {
            // Hard fallback reset so the player can never remain stuck dead
            clearRespawnWatchdog();
            localHp = SOLDIER_MAX_HP;
            localRespawnTimer = 0;
            localRespawnAtMs = 0;
            forcePlayerSyncNext = true;
            playerRig.visible = true;
          }
        }
      } else if (localRespawnTimer > 0) {
        clearRespawnWatchdog();
        localRespawnTimer = 0;
        localRespawnAtMs = 0;
      }

      // 10-second vehicle/aircraft respawn timers & damage stage smoke/fire FX (single-player & multiplayer)
      const nowFrameMs = getServerNowMs();
      for (let i = 0; i < campEnv.groundVehicles.length; i++) {
        if (jeepSmokeCooldown[i] > 0) {
          jeepSmokeCooldown[i] = Math.max(0, jeepSmokeCooldown[i] - delta);
        }
        if (jeepSmokeActive[i] > 0) {
          jeepSmokeActive[i] = Math.max(0, jeepSmokeActive[i] - delta);
        }
        const gv = campEnv.groundVehicles[i];
        if (localVehicleDestroyed[i]) {
          if (localVehicleRespawnAt[i] > 0 && nowFrameMs >= localVehicleRespawnAt[i]) {
            localVehicleDestroyed[i] = false;
            localVehicleRespawnAt[i] = 0;
            localVehicleHp[i] = localVehicleMaxHp[i];
            vehicleSmokeTimers[i] = 0;
            gv.setDestroyedState(false);
            gv.resetToHome();
            if (inMultiplayerCombat) {
              roomSessionRef.current?.destroyGroundVehicleOrDamage(
                i,
                localVehicleHp[i],
                false,
                {
                  x: gv.homeX,
                  y: driveableHeightAt(gv.homeX, gv.homeZ),
                  z: gv.homeZ,
                  yaw: gv.homeYaw,
                },
                localVehicleMaxHp[i]
              );
            }
          }
        } else {
          const vStage = getVehicleDamageStage(
            localVehicleHp[i],
            localVehicleMaxHp[i]
          );
          if (
            localVehicleHp[i] / Math.max(1, localVehicleMaxHp[i]) < 0.4 ||
            vStage.stage === 'smoke' ||
            vStage.stage === 'fire'
          ) {
            vehicleSmokeTimers[i] -= delta;
            if (vehicleSmokeTimers[i] <= 0) {
              vehicleSmokeTimers[i] = vStage.stage === 'fire' ? 0.085 : 0.16;
              _damageFxPos.set(
                gv.position.x - Math.sin(gv.yaw) * (gv.kind === 'jeep' ? 0.95 : 1.5),
                gv.position.y + (gv.kind === 'tank' ? 1.45 : 1.35),
                gv.position.z - Math.cos(gv.yaw) * (gv.kind === 'jeep' ? 0.95 : 1.5)
              );
              ballistics.spawnVehicleDamageFX(_damageFxPos, vStage.stage === 'fire');
            }
          }
        }
      }
      for (let i = 0; i < campEnv.aircrafts.length; i++) {
        const ac = campEnv.aircrafts[i];
        if (localAircraftDestroyed[i]) {
          if (localAircraftRespawnAt[i] > 0 && nowFrameMs >= localAircraftRespawnAt[i]) {
            localAircraftDestroyed[i] = false;
            localAircraftRespawnAt[i] = 0;
            localAircraftHp[i] = localAircraftMaxHp[i];
            aircraftSmokeTimers[i] = 0;
            ac.setDestroyedState(false);
            ac.resetToHome();
            if (inMultiplayerCombat) {
              roomSessionRef.current?.destroyAircraftOrDamage(
                i,
                localAircraftHp[i],
                false,
                {
                  x: ac.homeX,
                  y: driveableHeightAt(ac.homeX, ac.homeZ) + 1.62,
                  z: ac.homeZ,
                  yaw: ac.homeYaw,
                },
                localAircraftMaxHp[i]
              );
            }
          }
        } else {
          const aStage = getVehicleDamageStage(
            localAircraftHp[i],
            localAircraftMaxHp[i]
          );
          if (
            localAircraftHp[i] / Math.max(1, localAircraftMaxHp[i]) < 0.4 ||
            aStage.stage === 'smoke' ||
            aStage.stage === 'fire'
          ) {
            aircraftSmokeTimers[i] -= delta;
            if (aircraftSmokeTimers[i] <= 0) {
              aircraftSmokeTimers[i] = aStage.stage === 'fire' ? 0.085 : 0.16;
              _damageFxPos.set(
                ac.position.x - Math.sin(ac.yaw) * 1.85,
                ac.position.y + 0.45,
                ac.position.z - Math.cos(ac.yaw) * 1.85
              );
              ballistics.spawnVehicleDamageFX(_damageFxPos, aStage.stage === 'fire');
            }
          }
        }
      }

      // Check proximity to any parked/landed P-40 or Ground Vehicle when on foot
      let nearestIdx: number | null = null;
      let nearestDist = 11.5;
      let nearestJeepIdx: number | null = null;
      let nearestJeepDist = Infinity;
      if (!activeAircraft && !activeVehicle && !parachuteActive && localHp > 0) {
        for (let i = 0; i < campEnv.aircrafts.length; i++) {
          if (localAircraftDestroyed[i]) continue;
          const a = campEnv.aircrafts[i];
          const altAGL =
            a.position.y - driveableHeightAt(a.position.x, a.position.z);
          if (altAGL > 4.2 || a.speed > 7) continue;
          const d = Math.hypot(
            playerPos.x - a.position.x,
            playerPos.z - a.position.z
          );
          if (d < nearestDist) {
            nearestDist = d;
            nearestIdx = i;
          }
        }
        for (let i = 0; i < campEnv.groundVehicles.length; i++) {
          if (localVehicleDestroyed[i]) continue;
          const v = campEnv.groundVehicles[i];
          const d = Math.hypot(
            playerPos.x - v.position.x,
            playerPos.z - v.position.z
          );
          const maxEnterDist = Math.max(4.6, v.collisionRadius + 3.2);
          if (d < maxEnterDist && d < nearestJeepDist) {
            nearestJeepDist = d;
            nearestJeepIdx = i;
          }
        }
      }
      if (nearestIdx !== lastNearAircraftIndex) {
        lastNearAircraftIndex = nearestIdx;
        emitAircraftHud();
      }
      if (nearestJeepIdx !== lastNearJeepIndex) {
        lastNearJeepIndex = nearestJeepIdx;
        emitJeepHud();
      }

      // Check proximity strictly to the Control Terminal (<= 3.5 meters) & enforce Firebase room lock
      const distToTerminal = Math.hypot(
        playerPos.x - campEnv.ac130Terminal.position.x,
        playerPos.z - campEnv.ac130Terminal.position.z
      );
      const nearTermNow =
        !activeAircraft &&
        !activeVehicle &&
        !ac130PlayerActive &&
        dronePhase === 'idle' &&
        !parachuteActive &&
        localHp > 0 &&
        distToTerminal <= 3.5;

      const remoteBusy =
        inMultiplayerCombat &&
        Boolean(remoteAc130Ref.current) &&
        remoteAc130Ref.current!.mode !== 'parked' &&
        Date.now() - remoteAc130Ref.current!.updatedAt < 14000;
      const lockedNow = ac130Mode !== 'parked' || remoteBusy;

      if (nearTermNow !== ac130NearTerminal || lockedNow !== ac130LockedByOther) {
        ac130NearTerminal = nearTermNow;
        ac130LockedByOther = lockedNow;
        emitAc130Hud();
      }

      if (ctrl.ac130ActivateRequested) {
        ctrl.ac130ActivateRequested = false;
        if (nearTermNow && !lockedNow) {
          audio.unlock();
          ac130ExitedSilenceAudio = false;
          ac130SavedReturnPos.copy(playerPos);
          ac130SavedReturnYaw = currentYaw;
          ac130PlayerActive = true;
          ac130Mode = 'orbit';
          ac130OwnerId = localPlayerIdRef.current;
          ac130OrbitAngle = 0;
          ac130TimeLeft = AC130_MISSION_DURATION_SEC;
          ac130HitsTaken = 0;
          ac130FlaresUsed = false;
          ac130IncomingAlert = false;
          ac130Ammo40mm = AC130_40MM_MAG_SIZE;
          ac130Reload40mmLeft = 0;
          ac130Reload105mmLeft = 0;
          ac130FireCooldown25 = 0;
          ac130FireCooldown40 = 0;
          ac130Heat25mm = 0;
          ac130Overheated25mm = false;
          ac130Thermal = false;
          ac130Weapon = '105mm';
          ctrl.ac130Weapon = '105mm';
          setFlirThermalVision(false);
          ac130Airborne.updateOrbit(
            ac130OrbitAngle,
            AC130_ORBIT_RADIUS,
            AC130_ORBIT_ALT,
            0,
            0
          );
          ac130AimYaw = Math.atan2(
            ac130Airborne.position.x,
            ac130Airborne.position.z
          );
          ac130AimPitch = -0.66;
          ac130Airborne.root.visible = true;
          ac130NearTerminal = false;
          parachuteActive = false;
          parachuteGroup.visible = false;
          playerRig.visible = false;
          ctrl.aiming = false;
          ctrl.firing = false;
          resetJokrLockState(true);
          onAimActiveChangeRef.current?.(false);
          if (camera.parent !== scene) scene.add(camera);
          audio.stopFootsteps();
          audio.stopAutoGunfire(undefined, false);
          if (inMultiplayerCombat) {
            roomSessionRef.current?.syncAc130(
              {
                mode: 'orbit',
                ownerId: ac130OwnerId,
                pilotId: localPlayerIdRef.current,
                orbitAngle: ac130OrbitAngle,
                x: ac130Airborne.position.x,
                y: ac130Airborne.position.y,
                z: ac130Airborne.position.z,
                yaw: ac130Airborne.getYaw(),
                pitch: ac130Airborne.getPitch(),
                roll: ac130Airborne.getRoll(),
                aimYaw: ac130AimYaw,
                aimPitch: ac130AimPitch,
                timeLeft: ac130TimeLeft,
                hitsTaken: 0,
                flaresUsed: false,
                updatedAt: getServerNowMs(),
              },
              true
            );
          }
          emitAc130Hud();
          emitHealthHudSnapshot();
        } else if (nearTermNow && lockedNow) {
          onMpNoticeRef.current?.('الطائرة قيد الاستخدام حالياً');
        }
      }
      if (ctrl.ac130ExitRequested) {
        ctrl.ac130ExitRequested = false;
        if (ac130PlayerActive) {
          exitAc130Immediate(true);
        }
      }

      // Handle Enter / Exit Ground Vehicle Toggle
      if (ctrl.jeepEnterExitRequested) {
        ctrl.jeepEnterExitRequested = false;
        audio.unlock();
        if (!activeVehicle && !activeAircraft && nearestJeepIdx !== null) {
          const targetVeh = campEnv.groundVehicles[nearestJeepIdx];
          const rv = inMultiplayerCombat ? remoteVehiclesRef.current[targetVeh.id] : undefined;
          const occupiedByOther =
            inMultiplayerCombat &&
            ((rv && rv.driverId && rv.driverId !== localPlayerIdRef.current) ||
              Object.values(remotePlayersRef.current).some(
                (p) => p.vehicleKind === 'ground' && p.vehicleIndex === targetVeh.id
              ));
          if (localVehicleDestroyed[targetVeh.id] || (inMultiplayerCombat && rv?.destroyed)) {
            onMpNoticeRef.current?.('المركبة مدمرة، انتظر إعادة انتشارها');
          } else if (occupiedByOther) {
            onMpNoticeRef.current?.('المركبة مشغولة حالياً من لاعب آخر');
          } else {
            activeVehicle = targetVeh;
            jeepCameraMode = 'driver';
            tankThermal = false;
            setFlirThermalVision(false);
            jeepAimYawOffset = 0;
            jeepAimPitch = 0.02;
            ctrl.jeepThrottle = 0;
            ctrl.jeepBrake = 0;
            ctrl.jeepSteer = 0;
            ctrl.jeepFireMg = false;
            ctrl.jeepThermalToggleRequested = false;
            ctrl.aiming = false;
            ctrl.firing = false;
            playerRig.visible = false;
            if (camera.parent !== scene) {
              scene.add(camera);
            }
            const enterChaseProf = cameraManager.getChaseProfile(
              targetVeh.kind,
              targetVeh.root,
              false
            );
            _planeCamOffset
              .set(0, enterChaseProf.height, enterChaseProf.distance)
              .applyAxisAngle(_up.set(0, 1, 0), targetVeh.yaw)
              .add(targetVeh.position);
            chaseCamCurrentPos.copy(_planeCamOffset);
            audio.stopFootsteps();
            audio.stopAutoGunfire(undefined, false);
            audio.playJeepSwitchClick();
            emitJeepHud();
            emitHealthHudSnapshot();
            if (inMultiplayerCombat) {
              roomSessionRef.current?.syncGroundVehicle(
                targetVeh.id,
                {
                  index: targetVeh.id,
                  driverId: localPlayerIdRef.current,
                  x: targetVeh.position.x,
                  y: targetVeh.position.y,
                  z: targetVeh.position.z,
                  yaw: targetVeh.yaw,
                  speed: targetVeh.speed,
                  steerAngle: targetVeh.steerAngle,
                  turretYaw: targetVeh.turretYaw ?? 0,
                  gunPitch: targetVeh.gunPitch ?? 0,
                  lightsOn: targetVeh.lightsOn,
                  hp: localVehicleHp[targetVeh.id] ?? localVehicleMaxHp[targetVeh.id] ?? 300,
                  maxHp: localVehicleMaxHp[targetVeh.id] ?? 300,
                  destroyed: Boolean(localVehicleDestroyed[targetVeh.id]),
                  respawnAt: localVehicleRespawnAt[targetVeh.id] ?? 0,
                  updatedAt: getServerNowMs(),
                },
                true
              );
            }
          }
        } else if (activeVehicle) {
          exitGroundVehicleImmediate(activeVehicle);
        }
      }

      // Handle Enter / Eject Aircraft Toggle
      if (ctrl.flightEnterExitRequested) {
        ctrl.flightEnterExitRequested = false;
        audio.unlock();
        if (!activeAircraft && !activeVehicle && nearestIdx !== null) {
          const targetPlane = campEnv.aircrafts[nearestIdx];
          const ra = inMultiplayerCombat ? remoteAircraftsRef.current[targetPlane.id] : undefined;
          const occupiedByOther =
            inMultiplayerCombat &&
            ((ra && ra.pilotId && ra.pilotId !== localPlayerIdRef.current) ||
              Object.values(remotePlayersRef.current).some(
                (p) => p.vehicleKind === 'aircraft' && p.vehicleIndex === targetPlane.id
              ));
          if (localAircraftDestroyed[targetPlane.id] || (inMultiplayerCombat && ra?.destroyed)) {
            onMpNoticeRef.current?.('الطائرة مدمرة، انتظر إعادة انتشارها');
          } else if (occupiedByOther) {
            onMpNoticeRef.current?.('الطائرة مشغولة حالياً من لاعب آخر');
          } else {
            activeAircraft = targetPlane;
            aircraftMissileType = targetPlane.selectedMissileType;
            resetAircraftLockState(true);
            const isHeliBoard =
              'isHelicopter' in targetPlane &&
              Boolean((targetPlane as { isHelicopter?: boolean }).isHelicopter);
            const isOspreyBoard =
              isHeliBoard &&
              (targetPlane as { heliKind?: string }).heliKind === 'osprey';
            flightCameraMode = 'cockpit';
            gearRequestedDown = targetPlane.gearDown;
            ctrl.flightThrottle = 0;
            ctrl.flightPitch = 0;
            ctrl.flightRoll = 0;
            ctrl.flightFireMg = false;
            ctrl.flightFireMissileRequested = false;
            ctrl.flightMissileTypeToggleRequested = false;
            ctrl.aiming = false;
            ctrl.firing = false;
            parachuteActive = false;
            parachuteGroup.visible = false;
            playerRig.visible = false;
            if (camera.parent !== scene) {
              scene.add(camera);
            }
            if (isHeliBoard) {
              const heliDist = isOspreyBoard ? 21.5 : 17.5;
              const heliHeight = isOspreyBoard ? 6.4 : 5.4;
              _planeCamOffset
                .set(
                  Math.sin(targetPlane.yaw) * heliDist,
                  heliHeight,
                  Math.cos(targetPlane.yaw) * heliDist
                )
                .add(targetPlane.position);
            } else {
              const planeProf = cameraManager.getChaseProfile(
                'p40',
                targetPlane.root,
                true
              );
              _planeCamOffset
                .set(0, planeProf.height, planeProf.distance)
                .applyQuaternion(targetPlane.root.quaternion)
                .add(targetPlane.position);
            }
            chaseCamCurrentPos.copy(_planeCamOffset);
            audio.stopFootsteps();
            audio.stopAutoGunfire(undefined, false);
            emitAircraftHud();
            emitHealthHudSnapshot();
            if (inMultiplayerCombat) {
              roomSessionRef.current?.syncAircraft(
                targetPlane.id,
                {
                  index: targetPlane.id,
                  pilotId: localPlayerIdRef.current,
                  x: targetPlane.position.x,
                  y: targetPlane.position.y,
                  z: targetPlane.position.z,
                  yaw: targetPlane.yaw,
                  pitch: targetPlane.pitch,
                  roll: targetPlane.roll,
                  speed: targetPlane.speed,
                  throttle: targetPlane.throttle,
                  gearDown: targetPlane.gearDown,
                  hp: localAircraftHp[targetPlane.id] ?? localAircraftMaxHp[targetPlane.id] ?? 500,
                  maxHp: localAircraftMaxHp[targetPlane.id] ?? 500,
                  destroyed: Boolean(localAircraftDestroyed[targetPlane.id]),
                  respawnAt: localAircraftRespawnAt[targetPlane.id] ?? 0,
                  updatedAt: getServerNowMs(),
                },
                true
              );
            }
          }
        } else if (activeAircraft) {
          exitAircraftImmediate(activeAircraft);
        }
      }

      // =====================================================================
      // AC-130 HEAVY GUNSHIP GUNNER MODE
      // =====================================================================
      if (ac130PlayerActive) {
        playerRig.visible = false;
        audio.stopFootsteps();
        audio.updateAircraftEngine(false, 0, 0);
        audio.updateJeepEngine(false, 0, 0, 'jeep');

        if (ctrl.ac130ThermalToggleRequested) {
          ctrl.ac130ThermalToggleRequested = false;
          ac130Thermal = !ac130Thermal;
          setFlirThermalVision(ac130Thermal);
          audio.playJeepSwitchClick();
          emitAc130Hud();
        }
        if (ctrl.ac130Weapon !== ac130Weapon) {
          ac130Weapon = ctrl.ac130Weapon;
          audio.playJeepSwitchClick();
          emitAc130Hud();
        }

        const targetFov = AC130_WEAPON_FOV[ac130Weapon];
        const aimFovScale = targetFov / 50;
        if (ctrl.ac130AimDx !== 0 || ctrl.ac130AimDy !== 0) {
          ac130AimYaw -= ctrl.ac130AimDx * 0.0038 * aimFovScale;
          ac130AimPitch = THREE.MathUtils.clamp(
            ac130AimPitch - ctrl.ac130AimDy * 0.0034 * aimFovScale,
            -1.48,
            -0.18
          );
          ctrl.ac130AimDx = 0;
          ctrl.ac130AimDy = 0;
        }

        if (camera.parent !== scene) scene.add(camera);
        ac130Airborne.root.updateMatrixWorld(true);
        ac130Airborne.gunnerCamMount.getWorldPosition(_ac130CamPosTmp);
        camera.position.copy(_ac130CamPosTmp);
        _ac130EulerTmp.set(ac130AimPitch, ac130AimYaw, 0, 'YXZ');
        _ac130QuatTmp.setFromEuler(_ac130EulerTmp);
        camera.quaternion.copy(_ac130QuatTmp);
        cameraManager.applySmoothFov(camera, targetFov, 0.1, delta, 12);

        const wantsAcFire = Boolean(ctrl.ac130Fire);
        const isFiring25mmLoop =
          wantsAcFire && ac130Weapon === '25mm' && !ac130Overheated25mm;
        audio.updateAc130GatlingLoop(isFiring25mmLoop);

        let canFireSelected = false;
        if (wantsAcFire) {
          if (ac130Weapon === '105mm') {
            canFireSelected = ac130Reload105mmLeft <= 0;
          } else if (ac130Weapon === '40mm') {
            canFireSelected =
              ac130Reload40mmLeft <= 0 &&
              ac130Ammo40mm > 0 &&
              ac130FireCooldown40 <= 0;
          } else {
            if (!ac130Overheated25mm) {
              ac130Heat25mm = Math.min(
                1,
                ac130Heat25mm + AC130_25MM_HEAT_RATE * delta
              );
              if (ac130Heat25mm >= 1) {
                ac130Overheated25mm = true;
                audio.updateAc130GatlingLoop(false);
                audio.playAc130Overheat();
              } else {
                canFireSelected = ac130FireCooldown25 <= 0;
              }
            }
          }
        }

        if (canFireSelected) {
          if (ac130Weapon === '105mm') {
            ac130Reload105mmLeft = AC130_105MM_RELOAD_SECS;
          } else if (ac130Weapon === '40mm') {
            ac130Ammo40mm = Math.max(0, ac130Ammo40mm - 1);
            ac130FireCooldown40 = AC130_40MM_FIRE_INTERVAL;
            if (ac130Ammo40mm <= 0) {
              ac130Reload40mmLeft = AC130_40MM_RELOAD_SECS;
            }
          } else {
            ac130FireCooldown25 = AC130_25MM_FIRE_INTERVAL;
          }

          _forward.set(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
          _ac130TargetTmp.copy(_ac130CamPosTmp).addScaledVector(_forward, 260);
          ac130Airborne.getWeaponMuzzle(ac130Weapon, _ac130MuzzleTmp);
          _ac130DirTmp.subVectors(_ac130TargetTmp, _ac130MuzzleTmp).normalize();
          ballistics.spawnAc130Round(
            _ac130MuzzleTmp,
            _ac130DirTmp,
            ac130Weapon,
            false,
            ac130Airborne.colliderBox
          );
          audio.unlock();
          if (ac130Weapon !== '25mm') {
            audio.playAc130Shot(ac130Weapon, 0, _ac130MuzzleTmp);
          }
          if (ac130Weapon === '105mm') {
            triggerExplosionCameraShake(1.5, 60);
          } else if (ac130Weapon === '40mm') {
            triggerExplosionCameraShake(12, 40);
          }
          if (inMultiplayerCombat) {
            const acGunSound: SpatialSoundType =
              ac130Weapon === '25mm'
                ? 'ac130_25mm'
                : ac130Weapon === '40mm'
                  ? 'ac130_40mm'
                  : 'ac130_105mm';
            roomSessionRef.current?.emitSoundEvent(
              acGunSound,
              _ac130MuzzleTmp.x,
              _ac130MuzzleTmp.y,
              _ac130MuzzleTmp.z
            );
            roomSessionRef.current?.emitCombatEvent({
              kind: acGunSound,
              ox: _ac130MuzzleTmp.x,
              oy: _ac130MuzzleTmp.y,
              oz: _ac130MuzzleTmp.z,
              dx: _ac130DirTmp.x,
              dy: _ac130DirTmp.y,
              dz: _ac130DirTmp.z,
            });
          }
          emitAc130Hud();
        }

        for (let i = 0; i < campEnv.aircrafts.length; i++) {
          const p40 = campEnv.aircrafts[i];
          const acStage = getVehicleDamageStage(
            localAircraftHp[i],
            localAircraftMaxHp[i]
          );
          p40.update({
            delta,
            elapsed,
            throttle: 0,
            pitchInput: 0,
            rollInput: 0,
            gearDown: p40.gearDown,
            isPlayerControlled: false,
            cameraMode: 'chase',
            worldColliders: campEnv.bulletBoxes,
            otherAircrafts: campEnv.aircrafts,
            damageSpeedScale: acStage.speedScale,
          });
        }
        for (let i = 0; i < campEnv.groundVehicles.length; i++) {
          const gv = campEnv.groundVehicles[i];
          const gvStage = getVehicleDamageStage(
            localVehicleHp[i],
            localVehicleMaxHp[i]
          );
          gv.update({
            delta,
            elapsed,
            throttleInput: 0,
            brakeInput: 0,
            steerInput: 0,
            mgAimYawOffset: 0,
            mgAimPitch: 0,
            isPlayerControlled: false,
            cameraMode: 'chase',
            spatialGrid: campEnv.spatialGrid,
            worldSegments: campEnv.colliders,
            worldBoxes: campEnv.boxColliders,
            worldCircles: campEnv.circleColliders,
            aircrafts: campEnv.aircrafts,
            otherJeeps: campEnv.groundVehicles,
            damageSpeedScale: gvStage.speedScale,
          });
        }
        const envState = campEnv.update(elapsed, 0, 0, 0, nightFactor);
        lastWindStrength = envState.windStrength;
        surfaceEffects.update(delta);
        debrisPhysics.update(delta);
        vehicleExplosions.update(delta, lastWindStrength);
        camera.updateMatrixWorld();
        camera.getWorldPosition(_camAudioWorld);
        ballistics.update(
          delta,
          lastWindStrength,
          handleProjectileImpact,
          (xp, isBullseye) => {
            audio.playTargetHit(isBullseye);
            onTargetHitRef.current?.(xp, isBullseye);
          },
          dynamicVehicleBoxes,
          handleProjectileExplosion,
          _camAudioWorld,
          triggerBulletWhizBy
        );

        ac130HudEmitTimer += delta;
        if (ac130HudEmitTimer > 0.06) {
          ac130HudEmitTimer = 0;
          emitAc130Hud();
          emitHealthHudSnapshot();
        }
        try {
          pushLocalSyncToRoom();
        } catch {
          // Ignore transient sync error
        }
        renderSceneClean(delta);
        return;
      } else {
        audio.updateAc130GatlingLoop(false);
      }

      // Handle Mobile Drone Command Truck UAV Launch Request
      if (activeVehicle && activeVehicle.kind === 'drone_truck' && ctrl.droneLaunchFromTruckRequested) {
        ctrl.droneLaunchFromTruckRequested = false;
        if (droneTruckCooldown <= 0) {
          lastDroneTruck = activeVehicle;
          activeVehicle.stopImmediately();
          if (activeVehicle.getDroneLaunchTransform) {
            activeVehicle.getDroneLaunchTransform(_dronePosTmp, _droneDirTmp, _droneQuatTmp);
          } else {
            _dronePosTmp.set(
              activeVehicle.position.x,
              activeVehicle.position.y + 3.2,
              activeVehicle.position.z
            );
            _droneDirTmp.set(-Math.sin(activeVehicle.yaw), 0.55, -Math.cos(activeVehicle.yaw)).normalize();
            _droneQuatTmp.setFromAxisAngle(_up.set(0, 1, 0), activeVehicle.yaw);
          }
          activeVehicle.setDroneRackLoaded?.(false);
          activeVehicle.triggerDroneLaunchWarning?.();
          if (inMultiplayerCombat) {
            roomSessionRef.current?.releaseGroundVehicle(activeVehicle.id);
          }
          activeVehicle = null;
          dronePos.copy(_dronePosTmp);
          droneVel.copy(_droneDirTmp).multiplyScalar(28);
          droneYaw = Math.atan2(-_droneDirTmp.x, -_droneDirTmp.z);
          dronePitch = Math.asin(THREE.MathUtils.clamp(_droneDirTmp.y, -0.8, 0.85));
          droneRoll = 0;
          shahedFlight = createShahedFlightState({
            x: dronePos.x,
            y: dronePos.y,
            z: dronePos.z,
            vx: droneVel.x,
            vy: droneVel.y,
            vz: droneVel.z,
            yaw: droneYaw,
            pitch: dronePitch,
            roll: 0,
            throttle: 0.9,
          });
          droneSwipeTurnVel = 0;
          droneSwipePitchVel = 0;
          dronePhase = 'launching';
          dronePhaseTimer = 0;
          droneLaunchedFromTruck = true;
          droneOriginPos.copy(dronePos);
          droneBatterySec = 90;
          droneSpottedEnemies = [];
          droneSpotEmitTimer = 0;
          lastRadarSpotsSig = '';
          onSpottedEnemiesChangeRef.current?.([]);
          droneTruckCooldown = 12;
          droneThermal = false;
          droneThirdPerson = false;
          droneExplodeWatchTimer = 0;
          setFlirThermalVision(false);
          droneZoom = 1;
          ctrl.droneHoverLock = false;
          ctrl.droneBoost = false;
          ctrl.droneAltInput = 0;
          ctrl.droneCameraToggleRequested = false;
          activeDroneId = `${localPlayerIdRef.current}_${Date.now()}`;
          flyingDrone.root.position.copy(dronePos);
          flyingDrone.root.quaternion.copy(_droneQuatTmp);
          flyingDrone.root.visible = true;
          droneLaunchCamAnchor
            .set(0, 3.6, 8.2)
            .applyAxisAngle(_up.set(0, 1, 0), lastDroneTruck.yaw)
            .add(lastDroneTruck.position);
          audio.unlock();
          audio.updateJeepEngine(false, 0, 0, 'jeep');
          audio.playDroneLaunch();
          audio.updateDroneBuzz(false, 0);
          if (inMultiplayerCombat) {
            roomSessionRef.current?.emitSoundEvent(
              'drone_launch',
              dronePos.x,
              dronePos.y,
              dronePos.z
            );
          }
          emitJeepHud();
          emitDroneHud();
        }
      } else {
        ctrl.droneLaunchFromTruckRequested = false;
      }

      // =====================================================================
      // GROUND VEHICLE DRIVING MODE (Jeep / Tank / Fuel Tanker / Cargo Truck / Drone Truck)
      // =====================================================================
      if (activeVehicle) {
        playerRig.visible = false;
        audio.updateAircraftEngine(false, 0, 0);

        if (ctrl.jeepCameraToggleRequested) {
          ctrl.jeepCameraToggleRequested = false;
          jeepCameraMode = jeepCameraMode === 'driver' ? 'chase' : 'driver';
          if (jeepCameraMode !== 'driver' && tankThermal) {
            tankThermal = false;
            setFlirThermalVision(false);
          }
          audio.playJeepSwitchClick();
          emitJeepHud();
        }
        if (ctrl.jeepLightsToggleRequested) {
          ctrl.jeepLightsToggleRequested = false;
          activeVehicle.setLights(!activeVehicle.lightsOn);
          audio.playJeepSwitchClick();
          emitJeepHud();
        }
        if (ctrl.jeepHornRequested) {
          ctrl.jeepHornRequested = false;
          jeepHornVisualTimer = 0.3;
          audio.playJeepHorn(activeVehicle.kind);
          emitJeepHud();
        }
        if (ctrl.jeepThermalToggleRequested) {
          ctrl.jeepThermalToggleRequested = false;
          if (activeVehicle.kind === 'tank' && jeepCameraMode === 'driver') {
            tankThermal = !tankThermal;
            setFlirThermalVision(tankThermal);
            audio.playJeepSwitchClick();
            emitJeepHud();
          } else if (tankThermal) {
            tankThermal = false;
            setFlirThermalVision(false);
            emitJeepHud();
          }
        }
        if (ctrl.jeepSmokeRequested) {
          ctrl.jeepSmokeRequested = false;
          const vid = activeVehicle.id;
          if ((jeepSmokeCooldown[vid] ?? 0) <= 0.05) {
            jeepSmokeCooldown[vid] = 14.0;
            jeepSmokeActive[vid] = 8.0;
            ballistics.spawnDefensiveSmoke(activeVehicle.position, `ground:${vid}`);
            audio.unlock();
            audio.playSmokeDeploy();
            if (inMultiplayerCombat) {
              roomSessionRef.current?.emitSoundEvent(
                'smoke',
                activeVehicle.position.x,
                activeVehicle.position.y,
                activeVehicle.position.z
              );
              roomSessionRef.current?.emitCombatEvent({
                kind: 'smoke',
                ox: activeVehicle.position.x,
                oy: activeVehicle.position.y,
                oz: activeVehicle.position.z,
                dx: 0,
                dy: 1,
                dz: 0,
                targetKind: 'ground',
                targetIndex: vid,
              });
            }
            emitJeepHud();
          }
        }

        const thrIn = ctrl.jeepThrottle;
        const brkIn = ctrl.jeepBrake;
        const strIn = ctrl.jeepSteer;

        for (let i = 0; i < campEnv.aircrafts.length; i++) {
          const p40 = campEnv.aircrafts[i];
          const acStage = getVehicleDamageStage(
            localAircraftHp[i],
            localAircraftMaxHp[i]
          );
          p40.update({
            delta,
            elapsed,
            throttle: 0,
            pitchInput: 0,
            rollInput: 0,
            gearDown: p40.gearDown,
            isPlayerControlled: false,
            cameraMode: 'chase',
            worldColliders: campEnv.bulletBoxes,
            otherAircrafts: campEnv.aircrafts,
            damageSpeedScale: acStage.speedScale,
          });
        }

        for (let i = 0; i < campEnv.groundVehicles.length; i++) {
          const gv = campEnv.groundVehicles[i];
          const isPlayer = gv === activeVehicle;
          const gvStage = getVehicleDamageStage(
            localVehicleHp[i],
            localVehicleMaxHp[i]
          );
          gv.update({
            delta,
            elapsed,
            throttleInput: isPlayer ? thrIn : 0,
            brakeInput: isPlayer ? brkIn : 0,
            steerInput: isPlayer ? strIn : 0,
            mgAimYawOffset: isPlayer ? jeepAimYawOffset : 0,
            mgAimPitch: isPlayer ? jeepAimPitch : 0,
            isPlayerControlled: isPlayer,
            cameraMode: jeepCameraMode,
            spatialGrid: campEnv.spatialGrid,
            worldSegments: campEnv.colliders,
            worldBoxes: campEnv.boxColliders,
            worldCircles: campEnv.circleColliders,
            aircrafts: campEnv.aircrafts,
            otherJeeps: campEnv.groundVehicles,
            damageSpeedScale: gvStage.speedScale,
          });
        }

        // Vehicle Armament Firing (Jeep Heavy MG or M4 Tank 75mm Main Cannon)
        const vehicleFiring = Boolean(ctrl.jeepFireMg && activeVehicle);
        if (vehicleFiring && activeVehicle.weaponType === 'mg') {
          audio.startAutoGunfire('heavy');
        } else {
          audio.stopAutoGunfire('heavy');
        }
        if (vehicleFiring && activeVehicle) {
          const round = activeVehicle.consumeMgRound();
          if (round) {
            if (activeVehicle.weaponType === 'cannon') {
              ballistics.spawnRocket(
                round.origin,
                round.dir,
                155,
                activeVehicle.colliderBox,
                false,
                true
              );
              triggerExplosionCameraShake(1.2, 22);
              triggerMuzzleFlashLight(round.origin, true);
              audio.playTankCannonShot();
              if (inMultiplayerCombat) {
                roomSessionRef.current?.emitSoundEvent(
                  'tank_cannon',
                  round.origin.x,
                  round.origin.y,
                  round.origin.z
                );
                roomSessionRef.current?.emitCombatEvent({
                  kind: 'tank_shell',
                  ox: round.origin.x,
                  oy: round.origin.y,
                  oz: round.origin.z,
                  dx: round.dir.x,
                  dy: round.dir.y,
                  dz: round.dir.z,
                  carrierSpeed: 155,
                });
              }
            } else {
              ballistics.spawnAircraftMgBullet(
                round.origin,
                round.dir,
                activeVehicle.colliderBox
              );
              triggerMuzzleFlashLight(round.origin, false);
              audio.playUnifiedGunshot('heavy');
              if (inMultiplayerCombat) {
                roomSessionRef.current?.emitSoundEvent(
                  'gun_heavy',
                  round.origin.x,
                  round.origin.y,
                  round.origin.z
                );
                roomSessionRef.current?.emitCombatEvent({
                  kind: 'vehicle_mg',
                  ox: round.origin.x,
                  oy: round.origin.y,
                  oz: round.origin.z,
                  dx: round.dir.x,
                  dy: round.dir.y,
                  dz: round.dir.z,
                });
              }
            }
          }
        }

        activeVehicleThrottle = Math.max(thrIn, brkIn * 0.7);
        audio.updateJeepEngine(false, 0, 0, 'jeep');
        updateVehicleGroundEffects(delta);

        if (camera.parent !== scene) {
          scene.add(camera);
        }
        activeVehicle.root.updateMatrixWorld(true);
        if (jeepCameraMode === 'driver') {
          if (activeVehicle.kind === 'tank' && activeVehicle.gunnerCamMount) {
            activeVehicle.gunnerCamMount.getWorldPosition(_planeCamPos);
            activeVehicle.gunnerCamMount.getWorldQuaternion(_camQuat);
            camera.position.copy(_planeCamPos);
            camera.quaternion.copy(_camQuat);
            cameraManager.applySmoothFov(camera, 60, 0.08, delta, 10);
          } else {
            activeVehicle.driverCamMount.getWorldPosition(_planeCamPos);
            activeVehicle.driverCamMount.getWorldQuaternion(_camQuat);
            _vehicleLookEuler.set(jeepAimPitch, jeepAimYawOffset, 0, 'YXZ');
            _vehicleLookQuat.setFromEuler(_vehicleLookEuler);
            camera.position.copy(_planeCamPos);
            camera.quaternion.copy(_camQuat).multiply(_vehicleLookQuat);
            cameraManager.applySmoothFov(camera, 74, 0.05, delta, 10);
          }
        } else {
          const chaseProf = cameraManager.getChaseProfile(
            activeVehicle.kind,
            activeVehicle.root,
            false
          );
          // Auto-center chase camera gently behind moving vehicle on mobile when player isn't dragging look
          if (
            activeVehicle.kind !== 'tank' &&
            Math.abs(activeVehicle.speed) > 1.5 &&
            lookPointerId === null &&
            lookTouchId === null &&
            performance.now() - lastVehicleLookAtMs > 1100
          ) {
            jeepAimYawOffset = THREE.MathUtils.damp(jeepAimYawOffset, 0, 2.2, delta);
            jeepAimPitch = THREE.MathUtils.damp(jeepAimPitch, 0.02, 2.2, delta);
          }
          const chaseYaw = activeVehicle.yaw + jeepAimYawOffset * 0.65;
          _planeCamOffset.set(
            activeVehicle.position.x + Math.sin(chaseYaw) * chaseProf.distance,
            activeVehicle.position.y + chaseProf.height + jeepAimPitch * 1.4,
            activeVehicle.position.z + Math.cos(chaseYaw) * chaseProf.distance
          );
          const minCamY = driveableHeightAt(_planeCamOffset.x, _planeCamOffset.z) + 0.75;
          if (_planeCamOffset.y < minCamY) _planeCamOffset.y = minCamY;

          cameraManager.lerpChasePosition(
            chaseCamCurrentPos,
            _planeCamOffset,
            delta,
            10
          );
          _planeCamTarget.set(
            activeVehicle.position.x - Math.sin(chaseYaw) * chaseProf.lookAhead,
            activeVehicle.position.y + Math.max(1.25, chaseProf.height * 0.62),
            activeVehicle.position.z - Math.cos(chaseYaw) * chaseProf.lookAhead
          );
          camera.position.copy(chaseCamCurrentPos);
          camera.lookAt(_planeCamTarget);
          cameraManager.applySmoothFov(camera, chaseProf.fov, 0.1, delta, 10);
        }

        const envState = campEnv.update(
          elapsed,
          activeVehicle.position.x,
          activeVehicle.position.z,
          Math.abs(activeVehicle.speed),
          nightFactor
        );
        lastWindStrength = envState.windStrength;
        surfaceEffects.update(delta);
        debrisPhysics.update(delta);
        vehicleExplosions.update(delta, lastWindStrength);

        camera.updateMatrixWorld();
        camera.getWorldPosition(_camAudioWorld);
        ballistics.update(
          delta,
          lastWindStrength,
          handleProjectileImpact,
          (xp, isBullseye) => {
            audio.playTargetHit(isBullseye);
            onTargetHitRef.current?.(xp, isBullseye);
          },
          dynamicVehicleBoxes,
          handleProjectileExplosion,
          _camAudioWorld,
          triggerBulletWhizBy,
          handleAc130ShellWhistle
        );

        const jeepMissileWarnNow = hasIncomingEnemyThreat(
          'ground',
          activeVehicle.id,
          activeVehicle.position,
          95,
          activeVehicle.colliderBox
        );
        audio.updateRadarLockAlarm(jeepMissileWarnNow);
        if (jeepMissileWarnNow !== prevJeepMissileWarn) {
          prevJeepMissileWarn = jeepMissileWarnNow;
          emitJeepHud();
        }

        hudTimer += delta;
        if (hudTimer > 0.1) {
          hudTimer = 0;
          emitJeepHud();
          emitHealthHudSnapshot();
          const vehDeg =
            ((Math.round((-activeVehicle.yaw * 180) / Math.PI) % 360) + 360) % 360;
          const vehInside =
            Math.abs(activeVehicle.position.x) <= CITY_HALF_EXTENT &&
            Math.abs(activeVehicle.position.z) <= CITY_HALF_EXTENT;
          emitHudSnapshotIfChanged(
            vehDeg,
            vehInside,
            activeVehicle.position.x,
            activeVehicle.position.z,
            activeVehicle.yaw
          );
        }
        try {
          pushLocalSyncToRoom();
        } catch {
          // Ignore transient sync failure
        }

        updateAiBotsTick(delta);
        updateGroundOutOfBounds(delta);

        renderSceneClean(delta);
        return;
      }

      // =====================================================================
      // AIRCRAFT FLIGHT MODE (when piloting a P-40 Warhawk)
      // =====================================================================
      if (activeAircraft) {
        playerRig.visible = false;

        if (ctrl.flightCameraToggleRequested) {
          ctrl.flightCameraToggleRequested = false;
          flightCameraMode =
            flightCameraMode === 'cockpit' ? 'chase' : 'cockpit';
          emitAircraftHud();
        }

        if (ctrl.flightGearToggleRequested) {
          ctrl.flightGearToggleRequested = false;
          gearRequestedDown = !gearRequestedDown;
          audio.playGearToggle();
          emitAircraftHud();
        }

        if (ctrl.flightMissileTypeToggleRequested) {
          ctrl.flightMissileTypeToggleRequested = false;
          aircraftMissileType = activeAircraft.toggleMissileType();
          resetAircraftLockState(true);
          audio.playJeepSwitchClick();
          emitAircraftHud();
        }

        // Build compact radar blips array for cockpit Left MFD (relative to aircraft nose)
        _acRadarBlips.length = 0;
        const acCos = Math.cos(-activeAircraft.yaw);
        const acSin = Math.sin(-activeAircraft.yaw);
        const radarRangeM = 480;
        for (let i = 0; i < campEnv.aircrafts.length; i++) {
          const other = campEnv.aircrafts[i];
          if (other === activeAircraft || localAircraftDestroyed[i] || !other.root.visible) continue;
          const rx = other.position.x - activeAircraft.position.x;
          const rz = other.position.z - activeAircraft.position.z;
          const localX = (rx * acCos - rz * acSin) / radarRangeM;
          const localZ = (rx * acSin + rz * acCos) / radarRangeM;
          if (Math.hypot(localX, localZ) <= 1.2) {
            _acRadarBlips.push({ dx: localX, dz: localZ, isAir: true });
          }
        }
        for (let i = 0; i < campEnv.groundVehicles.length; i++) {
          const gv = campEnv.groundVehicles[i];
          if (localVehicleDestroyed[i] || !gv.root.visible) continue;
          const rx = gv.position.x - activeAircraft.position.x;
          const rz = gv.position.z - activeAircraft.position.z;
          const localX = (rx * acCos - rz * acSin) / radarRangeM;
          const localZ = (rx * acSin + rz * acCos) / radarRangeM;
          if (Math.hypot(localX, localZ) <= 1.1) {
            _acRadarBlips.push({ dx: localX, dz: localZ, isAir: false });
          }
        }

        const pitchIn = ctrl.flightPitch;
        const rollIn = ctrl.flightRoll;

        // Update all F-16 aircraft (player-controlled + parked/airborne peers)
        let crashedThisFrame = false;
        const hudLockBadge = aircraftLocked
          ? aircraftMissileType === 'aim9x'
            ? 'AIR LOCK'
            : 'GROUND LOCK'
          : aircraftLockTarget
            ? 'TRK'
            : '';
        for (let i = 0; i < campEnv.aircrafts.length; i++) {
          const p40 = campEnv.aircrafts[i];
          const isPlayer = p40 === activeAircraft;
          const acStage = getVehicleDamageStage(
            localAircraftHp[i],
            localAircraftMaxHp[i]
          );
          const isHeliCraft =
            'isHelicopter' in p40 &&
            Boolean((p40 as { isHelicopter?: boolean }).isHelicopter);
          p40.update({
            delta,
            elapsed,
            throttle: isPlayer ? ctrl.flightThrottle : 0,
            // Touch joystick: dragging UP (dy < 0) sends flightPitch < 0 -> nose down -> flies FORWARD;
            // dragging DOWN (dy > 0) sends flightPitch > 0 -> nose up -> slows / flies BACKWARD.
            pitchInput: isPlayer ? (isHeliCraft ? ctrl.flightPitch : pitchIn) : 0,
            rollInput: isPlayer ? rollIn : 0,
            gearDown: isPlayer ? gearRequestedDown : p40.gearDown,
            isPlayerControlled: isPlayer,
            cameraMode: flightCameraMode,
            worldColliders: campEnv.bulletBoxes,
            otherAircrafts: campEnv.aircrafts,
            damageSpeedScale: acStage.speedScale,
            selectedMissileType: isPlayer ? aircraftMissileType : undefined,
            lockLabel: isPlayer ? hudLockBadge : '',
            radarBlips: isPlayer ? _acRadarBlips : undefined,
            onTouchdown: (spd) => {
              if (spd > 8) audio.playTouchdownThud(Math.min(1, spd / 28));
            },
            onCrash: () => {
              triggerVehicleDestruction('aircraft', i, false);
              if (isPlayer) crashedThisFrame = true;
            },
          });
        }

        if (crashedThisFrame) {
          ctrl.flightThrottle = 0;
          gearRequestedDown = true;
        }
        if (!activeAircraft) {
          resetAircraftLockState(true);
          audio.updateAircraftEngine(false, 0, 0);
          audio.stopAutoGunfire('heavy');
          if (localHp <= 0) {
            if (camera.parent !== scene) scene.add(camera);
            camera.position.set(
              deathCamAnchor.x,
              Math.max(
                driveableHeightAt(deathCamAnchor.x, deathCamAnchor.z) + 5.5,
                deathCamAnchor.y + 4.5
              ),
              deathCamAnchor.z + 9.0
            );
            camera.lookAt(deathCamAnchor.x, deathCamAnchor.y, deathCamAnchor.z);
          }
          try {
            pushLocalSyncToRoom();
          } catch {
            // Ignore transient sync failure
          }
          renderSceneClean(delta);
          return;
        }

        // Wing-Mounted M61 Vulcan 20mm Cannon
        const aircraftFiringMg = Boolean(ctrl.flightFireMg && activeAircraft);
        if (aircraftFiringMg) {
          audio.startAutoGunfire('heavy');
        } else {
          audio.stopAutoGunfire('heavy');
        }
        if (aircraftFiringMg && activeAircraft) {
          const round = activeAircraft.consumeMgRound();
          if (round) {
            ballistics.spawnAircraftMgBullet(
              round.origin,
              round.dir,
              activeAircraft.colliderBox
            );
            triggerMuzzleFlashLight(round.origin, false);
            audio.playUnifiedGunshot('heavy');
            if (inMultiplayerCombat) {
              roomSessionRef.current?.emitSoundEvent(
                'gun_heavy',
                round.origin.x,
                round.origin.y,
                round.origin.z
              );
              roomSessionRef.current?.emitCombatEvent({
                kind: 'vehicle_mg',
                ox: round.origin.x,
                oy: round.origin.y,
                oz: round.origin.z,
                dx: round.dir.x,
                dy: round.dir.y,
                dz: round.dir.z,
              });
            }
          }
        }

        // Defensive Thermal Flares (4-salvo countermeasure breaking incoming JOKR & AIM-9X locks)
        if (ctrl.flightFlaresRequested && activeAircraft) {
          ctrl.flightFlaresRequested = false;
          const salvo = activeAircraft.consumeFlareSalvo();
          if (salvo) {
            const acIdx = activeAircraft.id;
            ballistics.spawnFlareSalvo(
              salvo.leftOrigin,
              salvo.rightOrigin,
              salvo.aftDir,
              salvo.rightDir,
              salvo.upDir,
              salvo.carrierVel,
              `aircraft:${acIdx}`
            );
            audio.unlock();
            audio.playFlareLaunch();
            emitAircraftHud();
            if (inMultiplayerCombat) {
              roomSessionRef.current?.emitSoundEvent(
                'flares',
                activeAircraft.position.x,
                activeAircraft.position.y,
                activeAircraft.position.z
              );
              roomSessionRef.current?.emitCombatEvent({
                kind: 'flares',
                ox: activeAircraft.position.x,
                oy: activeAircraft.position.y,
                oz: activeAircraft.position.z,
                dx: salvo.aftDir.x,
                dy: salvo.aftDir.y,
                dz: salvo.aftDir.z,
                targetKind: 'aircraft',
                targetIndex: acIdx,
              });
            }
          }
        }

        audio.updateAircraftEngine(false, 0, 0);

        // Smooth Cockpit View OR 3rd-Person Behind-Aircraft Chase Camera
        if (camera.parent !== scene) {
          scene.add(camera);
        }
        activeAircraft.root.updateMatrixWorld(true);
        if (flightCameraMode === 'cockpit') {
          activeAircraft.cockpitCamMount.getWorldPosition(_planeCamPos);
          activeAircraft.cockpitCamMount.getWorldQuaternion(_camQuat);
          _vehicleLookEuler.set(cockpitLookPitch, cockpitLookYaw, 0, 'YXZ');
          _vehicleLookQuat.setFromEuler(_vehicleLookEuler);
          camera.position.copy(_planeCamPos);
          camera.quaternion.copy(_camQuat).multiply(_vehicleLookQuat);
          cameraManager.applySmoothFov(camera, 75, 0.1, delta, 10);
        } else {
          const isHeliCam =
            'isHelicopter' in activeAircraft &&
            Boolean((activeAircraft as { isHelicopter?: boolean }).isHelicopter);
          if (isHeliCam) {
            const isOspreyCam =
              (activeAircraft as { heliKind?: string }).heliKind === 'osprey';
            const heliDist = isOspreyCam ? 21.5 : 17.5;
            const heliHeight = isOspreyCam ? 6.4 : 5.4;
            // Horizon-stabilized 3rd-person helicopter chase camera (follows yaw smoothly behind tail!)
            const sinHy = Math.sin(activeAircraft.yaw);
            const cosHy = Math.cos(activeAircraft.yaw);
            _planeCamOffset
              .set(sinHy * heliDist, heliHeight, cosHy * heliDist)
              .add(activeAircraft.position);
            const minCamY =
              driveableHeightAt(_planeCamOffset.x, _planeCamOffset.z) + 1.4;
            if (_planeCamOffset.y < minCamY) _planeCamOffset.y = minCamY;

            cameraManager.lerpChasePosition(
              chaseCamCurrentPos,
              _planeCamOffset,
              delta,
              6.8
            );
            _planeCamTarget
              .set(-sinHy * 4.5, isOspreyCam ? 2.8 : 2.1, -cosHy * 4.5)
              .add(activeAircraft.position);
            camera.position.copy(chaseCamCurrentPos);
            camera.lookAt(_planeCamTarget);

            const speedNorm = Math.min(1, activeAircraft.speed / 72);
            cameraManager.applySmoothFov(
              camera,
              THREE.MathUtils.lerp(60, 72, speedNorm),
              0.1,
              delta,
              6
            );
          } else {
            const planeProf = cameraManager.getChaseProfile(
              'p40',
              activeAircraft.root,
              true
            );
            _planeCamOffset
              .set(0, planeProf.height, planeProf.distance)
              .applyQuaternion(activeAircraft.root.quaternion)
              .add(activeAircraft.position);
            const minCamY =
              driveableHeightAt(_planeCamOffset.x, _planeCamOffset.z) + 1.1;
            if (_planeCamOffset.y < minCamY) _planeCamOffset.y = minCamY;

            cameraManager.lerpChasePosition(
              chaseCamCurrentPos,
              _planeCamOffset,
              delta,
              8.5
            );

            _planeCamTarget
              .set(0, 0.85, -planeProf.lookAhead)
              .applyQuaternion(activeAircraft.root.quaternion)
              .add(activeAircraft.position);
            camera.position.copy(chaseCamCurrentPos);
            camera.lookAt(_planeCamTarget);

            const speedNorm = Math.min(1, activeAircraft.speed / 105);
            const targetFov = THREE.MathUtils.lerp(
              planeProf.fov,
              planeProf.fov + 12,
              speedNorm
            );
            cameraManager.applySmoothFov(camera, targetFov, 0.1, delta, 7);
          }
        }

        // Short-Range 5Hz Zero-Lag F-16 Radar Lock-On Scanner (180m max, 25° forward cone, closest 2 targets)
        camera.updateMatrixWorld();
        camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
        _acForwardVec.set(0, 0, -1).applyQuaternion(activeAircraft.root.quaternion).normalize();
        const currentAmmoLeft =
          aircraftMissileType === 'aim9x'
            ? activeAircraft.aim9xLeft
            : activeAircraft.agm65Left;

        aircraftLockScanAccum += delta;
        if (aircraftLockScanAccum >= F16_LOCK_SCAN_INTERVAL) {
          aircraftLockScanAccum = 0;
          _acCand1.valid = false;
          _acCand1.distSq = Infinity;
          _acCand2.valid = false;
          _acCand2.distSq = Infinity;

          const recordLockCandidate = (
            kind: 'aircraft' | 'ground' | 'ac130',
            index: number,
            label: string,
            distSq: number
          ) => {
            if (distSq < _acCand1.distSq) {
              _acCand2.valid = _acCand1.valid;
              _acCand2.kind = _acCand1.kind;
              _acCand2.index = _acCand1.index;
              _acCand2.label = _acCand1.label;
              _acCand2.distSq = _acCand1.distSq;

              _acCand1.valid = true;
              _acCand1.kind = kind;
              _acCand1.index = index;
              _acCand1.label = label;
              _acCand1.distSq = distSq;
            } else if (distSq < _acCand2.distSq) {
              _acCand2.valid = true;
              _acCand2.kind = kind;
              _acCand2.index = index;
              _acCand2.label = label;
              _acCand2.distSq = distSq;
            }
          };

          if (currentAmmoLeft > 0) {
            if (aircraftMissileType === 'aim9x') {
              for (let i = 0; i < campEnv.aircrafts.length; i++) {
                const other = campEnv.aircrafts[i];
                if (other === activeAircraft || localAircraftDestroyed[i] || !other.root.visible) {
                  continue;
                }
                _acTargetPos.set(other.position.x, other.position.y + 0.5, other.position.z);
                _acToTargetVec.subVectors(_acTargetPos, activeAircraft.position);
                const distSq = _acToTargetVec.lengthSq();
                if (distSq < F16_MIN_LOCK_RANGE_SQ || distSq > F16_MAX_LOCK_RANGE_SQ) continue;
                const invDist = 1 / Math.sqrt(distSq);
                const dot = _acToTargetVec.dot(_acForwardVec) * invDist;
                if (dot >= F16_MIN_LOCK_DOT) {
                  recordLockCandidate('aircraft', i, `F-16 #${i + 1}`, distSq);
                }
              }
              if (
                ac130Airborne.root.visible &&
                (ac130Mode === 'orbit' || ac130Mode === 'ai_support')
              ) {
                _acTargetPos.copy(ac130Airborne.position);
                _acToTargetVec.subVectors(_acTargetPos, activeAircraft.position);
                const distSq = _acToTargetVec.lengthSq();
                if (distSq >= F16_MIN_LOCK_RANGE_SQ && distSq <= F16_MAX_LOCK_RANGE_SQ) {
                  const invDist = 1 / Math.sqrt(distSq);
                  const dot = _acToTargetVec.dot(_acForwardVec) * invDist;
                  if (dot >= F16_MIN_LOCK_DOT) {
                    recordLockCandidate('ac130', 0, 'AC-130 SPOOKY', distSq);
                  }
                }
              }
            } else {
              for (let i = 0; i < campEnv.groundVehicles.length; i++) {
                const gv = campEnv.groundVehicles[i];
                if (localVehicleDestroyed[i] || !gv.root.visible) continue;
                if (ballistics.isTargetSmoked(`ground:${i}`, gv.position)) continue;
                _acTargetPos.set(gv.position.x, gv.position.y + 1.4, gv.position.z);
                _acToTargetVec.subVectors(_acTargetPos, activeAircraft.position);
                const distSq = _acToTargetVec.lengthSq();
                if (distSq < F16_MIN_LOCK_RANGE_SQ || distSq > F16_MAX_LOCK_RANGE_SQ) continue;
                const invDist = 1 / Math.sqrt(distSq);
                const dot = _acToTargetVec.dot(_acForwardVec) * invDist;
                if (dot >= F16_MIN_LOCK_DOT) {
                  const lbl =
                    gv.kind === 'tank'
                      ? 'M4 TANK'
                      : gv.kind === 'jeep'
                        ? 'RECON HUMVEE'
                        : gv.kind === 'tanker'
                          ? 'FUEL TANKER'
                          : 'CARGO TRUCK';
                  recordLockCandidate('ground', i, lbl, distSq);
                }
              }
            }
          }

          if (_acCand1.valid) {
            const sameTarget =
              aircraftLockTarget &&
              aircraftLockTarget.kind === _acCand1.kind &&
              aircraftLockTarget.index === _acCand1.index;
            if (!sameTarget) {
              aircraftLockTarget = {
                kind: _acCand1.kind,
                index: _acCand1.index,
                label: _acCand1.label,
              };
              aircraftLockTimer = 0;
              aircraftLocked = false;
            }
            aircraftSecondaryTargetObj = _acCand2.valid
              ? {
                  kind: _acCand2.kind,
                  index: _acCand2.index,
                  label: _acCand2.label,
                }
              : null;
          } else {
            resetAircraftLockState(true);
          }
        }

        const resolveLockWorldPos = (
          target: { kind: 'aircraft' | 'ground' | 'ac130'; index: number },
          outPos: THREE.Vector3
        ): boolean => {
          if (target.kind === 'ac130') {
            if (!ac130Airborne.root.visible || ac130Mode === 'downed') return false;
            outPos.copy(ac130Airborne.position);
            return true;
          }
          if (target.kind === 'aircraft') {
            const ac = campEnv.aircrafts[target.index];
            if (!ac || localAircraftDestroyed[target.index] || !ac.root.visible) return false;
            outPos.set(ac.position.x, ac.position.y + 0.5, ac.position.z);
            return true;
          }
          const gv = campEnv.groundVehicles[target.index];
          if (!gv || localVehicleDestroyed[target.index] || !gv.root.visible) return false;
          outPos.set(gv.position.x, gv.position.y + 1.4, gv.position.z);
          return true;
        };

        if (
          currentAmmoLeft > 0 &&
          aircraftLockTarget &&
          resolveLockWorldPos(aircraftLockTarget, _acBestLockPos)
        ) {
          const distSqNow = _acBestLockPos.distanceToSquared(activeAircraft.position);
          if (distSqNow < F16_MIN_LOCK_RANGE_SQ || distSqNow > F16_MAX_LOCK_RANGE_SQ) {
            resetAircraftLockState(true);
          } else {
            const reqLockSec = aircraftMissileType === 'aim9x' ? 1.5 : 2.0;
            aircraftLockTimer = Math.min(reqLockSec, aircraftLockTimer + delta);
            aircraftLocked = aircraftLockTimer >= reqLockSec;

            _acProjVec.copy(_acBestLockPos).project(camera);
            const sx = (_acProjVec.x * 0.5 + 0.5) * 100;
            const sy = (-_acProjVec.y * 0.5 + 0.5) * 100;
            aircraftTargetInView =
              _acProjVec.z < 1 && sx >= 4 && sx <= 96 && sy >= 4 && sy <= 96;
            aircraftTargetScreenX = THREE.MathUtils.clamp(sx, 5, 95);
            aircraftTargetScreenY = THREE.MathUtils.clamp(sy, 6, 94);

            if (
              aircraftSecondaryTargetObj &&
              resolveLockWorldPos(aircraftSecondaryTargetObj, _acSecondLockPos)
            ) {
              _acProjVec.copy(_acSecondLockPos).project(camera);
              const sx2 = (_acProjVec.x * 0.5 + 0.5) * 100;
              const sy2 = (-_acProjVec.y * 0.5 + 0.5) * 100;
              const inView2 =
                _acProjVec.z < 1 && sx2 >= 4 && sx2 <= 96 && sy2 >= 4 && sy2 <= 96;
              aircraftSecondaryHudState.visible = inView2;
              aircraftSecondaryHudState.screenX = THREE.MathUtils.clamp(sx2, 5, 95);
              aircraftSecondaryHudState.screenY = THREE.MathUtils.clamp(sy2, 6, 94);
              aircraftSecondaryHudState.label = aircraftSecondaryTargetObj.label;
            } else {
              aircraftSecondaryHudState.visible = false;
            }

            audio.updateAircraftLockTone(
              aircraftMissileType === 'aim9x'
                ? aircraftLocked
                  ? 'air_lock'
                  : 'air_track'
                : aircraftLocked
                  ? 'ground_lock'
                  : 'ground_track'
            );
          }
        } else if (aircraftLockTarget) {
          resetAircraftLockState(true);
        }

        // Launch Guided AIM-9X/AGM-65 Missile or Unguided Air-to-Ground Rocket (AGM-65 free-fire)
        if (ctrl.flightFireMissileRequested && activeAircraft) {
          ctrl.flightFireMissileRequested = false;
          if (!aircraftLocked || !aircraftLockTarget) {
            if (aircraftMissileType === 'agm65') {
              const launched = activeAircraft.consumeGuidedMissile('agm65');
              if (launched) {
                ballistics.spawnRocket(
                  launched.origin,
                  launched.dir,
                  Math.max(175, activeAircraft.speed + 95),
                  activeAircraft.colliderBox,
                  false,
                  true
                );
                audio.unlock();
                audio.playRocketLaunch();
                emitAircraftHud();
                if (inMultiplayerCombat) {
                  roomSessionRef.current?.emitSoundEvent(
                    'rocket_jokr',
                    launched.origin.x,
                    launched.origin.y,
                    launched.origin.z
                  );
                  roomSessionRef.current?.emitCombatEvent({
                    kind: 'rocket',
                    airMissileType: 'agm65',
                    ox: launched.origin.x,
                    oy: launched.origin.y,
                    oz: launched.origin.z,
                    dx: launched.dir.x,
                    dy: launched.dir.y,
                    dz: launched.dir.z,
                    carrierSpeed: activeAircraft.speed,
                  });
                }
              }
            } else {
              onMpNoticeRef.current?.(
                'وجّه مقدمة الطائرة نحو الهدف وانتظر اكتمال القفل الأحمر قبل الإطلاق'
              );
            }
          } else {
            const launched = activeAircraft.consumeGuidedMissile(aircraftMissileType);
            if (launched) {
              const savedTarget = { ...aircraftLockTarget };
              const savedMissileType = aircraftMissileType;
              const getGuidedTargetPos = (): THREE.Vector3 | null => {
                if (savedTarget.kind === 'ac130') {
                  if (!ac130Airborne.root.visible || ac130Mode === 'downed') return null;
                  return _acTargetPos.copy(ac130Airborne.position);
                }
                if (savedTarget.kind === 'aircraft') {
                  if (localAircraftDestroyed[savedTarget.index]) return null;
                  const ac = campEnv.aircrafts[savedTarget.index];
                  return _acTargetPos.set(ac.position.x, ac.position.y + 0.5, ac.position.z);
                }
                if (localVehicleDestroyed[savedTarget.index]) return null;
                const gv = campEnv.groundVehicles[savedTarget.index];
                return _acTargetPos.set(gv.position.x, gv.position.y + 1.4, gv.position.z);
              };
              const liveInit = getGuidedTargetPos();
              _jokrInitPosTmp.copy(liveInit ?? activeAircraft.position);
              ballistics.spawnAirGuidedMissile(
                launched.origin,
                launched.dir,
                _jokrInitPosTmp,
                savedMissileType,
                getGuidedTargetPos,
                () => {
                  if (savedTarget.kind === 'ac130') {
                    triggerAc130MissileHit(false);
                  } else {
                    triggerVehicleDestruction(savedTarget.kind, savedTarget.index, false);
                  }
                },
                false,
                `${savedTarget.kind}:${savedTarget.index}`,
                activeAircraft.colliderBox
              );
              audio.unlock();
              audio.playRocketLaunch();
              resetAircraftLockState(true);
              emitAircraftHud();
              if (inMultiplayerCombat) {
                roomSessionRef.current?.emitSoundEvent(
                  'rocket_jokr',
                  launched.origin.x,
                  launched.origin.y,
                  launched.origin.z
                );
                roomSessionRef.current?.emitCombatEvent({
                  kind: 'rocket',
                  airMissileType: savedMissileType,
                  ox: launched.origin.x,
                  oy: launched.origin.y,
                  oz: launched.origin.z,
                  dx: launched.dir.x,
                  dy: launched.dir.y,
                  dz: launched.dir.z,
                  carrierSpeed: activeAircraft.speed,
                  targetKind: savedTarget.kind,
                  targetIndex: savedTarget.index,
                });
              }
            }
          }
        }

        for (let i = 0; i < campEnv.groundVehicles.length; i++) {
          const gv = campEnv.groundVehicles[i];
          const gvStage = getVehicleDamageStage(
            localVehicleHp[i],
            localVehicleMaxHp[i]
          );
          gv.update({
            delta,
            elapsed,
            throttleInput: 0,
            brakeInput: 0,
            steerInput: 0,
            mgAimYawOffset: 0,
            mgAimPitch: 0,
            isPlayerControlled: false,
            cameraMode: 'chase',
            spatialGrid: campEnv.spatialGrid,
            worldSegments: campEnv.colliders,
            worldBoxes: campEnv.boxColliders,
            worldCircles: campEnv.circleColliders,
            aircrafts: campEnv.aircrafts,
            otherJeeps: campEnv.groundVehicles,
            damageSpeedScale: gvStage.speedScale,
          });
        }

        const envState = campEnv.update(
          elapsed,
          activeAircraft.position.x,
          activeAircraft.position.z,
          activeAircraft.speed,
          nightFactor,
          delta
        );
        lastWindStrength = envState.windStrength;
        updateVehicleGroundEffects(delta);
        surfaceEffects.update(delta);
        debrisPhysics.update(delta);
        vehicleExplosions.update(delta, lastWindStrength);

        camera.updateMatrixWorld();
        camera.getWorldPosition(_camAudioWorld);
        ballistics.update(
          delta,
          lastWindStrength,
          handleProjectileImpact,
          (xp, isBullseye) => {
            audio.playTargetHit(isBullseye);
            onTargetHitRef.current?.(xp, isBullseye);
          },
          dynamicVehicleBoxes,
          handleProjectileExplosion,
          _camAudioWorld,
          triggerBulletWhizBy
        );

        const acMissileWarnNow = hasIncomingEnemyThreat(
          'aircraft',
          activeAircraft.id,
          activeAircraft.position,
          135,
          activeAircraft.colliderBox
        );
        audio.updateRadarLockAlarm(acMissileWarnNow);
        if (acMissileWarnNow !== prevAircraftMissileWarn) {
          prevAircraftMissileWarn = acMissileWarnNow;
          emitAircraftHud();
        }

        hudTimer += delta;
        if (hudTimer > 0.1) {
          hudTimer = 0;
          emitAircraftHud();
          emitHealthHudSnapshot();
          const acDeg =
            ((Math.round((-activeAircraft.yaw * 180) / Math.PI) % 360) + 360) % 360;
          const acInside =
            Math.abs(activeAircraft.position.x) <= CITY_HALF_EXTENT &&
            Math.abs(activeAircraft.position.z) <= CITY_HALF_EXTENT;
          emitHudSnapshotIfChanged(
            acDeg,
            acInside,
            activeAircraft.position.x,
            activeAircraft.position.z,
            activeAircraft.yaw
          );
        }
        try {
          pushLocalSyncToRoom();
        } catch {
          // Ignore transient sync failure
        }

        clearOutOfBoundsWarning();
        updateAiBotsTick(delta);

        renderSceneClean(delta);
        return;
      }

      // Always advance the 3-Drone Launcher 30s auto-refill countdown
      campEnv.droneLauncher.update(delta, elapsed);

      // Proximity check for the 3-Drone Delta-Wing Launcher when soldier is on foot
      if (dronePhase === 'idle' && !activeVehicle && !activeAircraft && !ac130PlayerActive && localHp > 0) {
        const distToLauncher = Math.hypot(
          playerPos.x - campEnv.droneLauncher.position.x,
          playerPos.z - campEnv.droneLauncher.position.z
        );
        const nowNear = distToLauncher <= 8.8;
        if (nowNear !== droneNearLauncher) {
          droneNearLauncher = nowNear;
          emitDroneHud();
        }
        if (ctrl.droneLaunchRequested) {
          ctrl.droneLaunchRequested = false;
          if (nowNear && campEnv.droneLauncher.dronesRemaining > 0) {
            const slotIdx = campEnv.droneLauncher.dronesRemaining - 1;
            campEnv.droneLauncher.setDronesRemaining(slotIdx);
            campEnv.droneLauncher.getSlotLaunchTransform(
              slotIdx,
              _dronePosTmp,
              _droneDirTmp,
              _droneQuatTmp
            );
            lastDroneTruck = null;
            droneLaunchedFromTruck = false;
            droneOriginPos.copy(_dronePosTmp);
            droneBatterySec = 90;
            droneSpottedEnemies = [];
            droneSpotEmitTimer = 0;
            lastRadarSpotsSig = '';
            onSpottedEnemiesChangeRef.current?.([]);
            droneThermal = false;
            droneThirdPerson = false;
            droneExplodeWatchTimer = 0;
            setFlirThermalVision(false);
            droneZoom = 1;
            ctrl.droneHoverLock = false;
            ctrl.droneBoost = false;
            ctrl.droneAltInput = 0;
            ctrl.droneCameraToggleRequested = false;
            activeDroneId = `${localPlayerIdRef.current}_${Date.now()}`;
            dronePos.copy(_dronePosTmp);
            droneVel.copy(_droneDirTmp).multiplyScalar(28);
            droneYaw = Math.atan2(-_droneDirTmp.x, -_droneDirTmp.z);
            dronePitch = Math.asin(THREE.MathUtils.clamp(_droneDirTmp.y, -0.8, 0.85));
            droneRoll = 0;
            shahedFlight = createShahedFlightState({
              x: dronePos.x,
              y: dronePos.y,
              z: dronePos.z,
              vx: droneVel.x,
              vy: droneVel.y,
              vz: droneVel.z,
              yaw: droneYaw,
              pitch: dronePitch,
              roll: 0,
              throttle: 0.9,
            });
            droneSwipeTurnVel = 0;
            droneSwipePitchVel = 0;
            dronePhase = 'launching';
            dronePhaseTimer = 0;
            droneNearLauncher = false;
            flyingDrone.root.position.copy(dronePos);
            flyingDrone.root.quaternion.copy(_droneQuatTmp);
            flyingDrone.root.visible = true;
            droneLaunchCamAnchor
              .set(0, 3.2, 6.2)
              .applyAxisAngle(_up.set(0, 1, 0), campEnv.droneLauncher.yaw)
              .add(campEnv.droneLauncher.position);
            audio.unlock();
            audio.playDroneLaunch();
            audio.updateDroneBuzz(false, 0);
            if (inMultiplayerCombat) {
              roomSessionRef.current?.emitSoundEvent(
                'drone_launch',
                dronePos.x,
                dronePos.y,
                dronePos.z
              );
            }
            ctrl.aiming = false;
            ctrl.firing = false;
            resetJokrLockState(true);
            onAimActiveChangeRef.current?.(false);
            emitDroneHud();
          }
        }
        if (nowNear && campEnv.droneLauncher.dronesRemaining <= 0) {
          droneHudEmitTimer += delta;
          if (droneHudEmitTimer >= 0.25) {
            droneHudEmitTimer = 0;
            emitDroneHud();
          }
        }
      } else {
        ctrl.droneLaunchRequested = false;
      }

      // =====================================================================
      // NO-JOYSTICK DIRECT-TOUCH DELTA-WING FPV DRONE STATE MACHINE
      // =====================================================================
      if (dronePhase !== 'idle') {
        audio.stopFootsteps();
        audio.stopAutoGunfire(undefined, false);
        audio.updateRadarLockAlarm(false);
        audio.updateAircraftEngine(false, 0, 0);
        audio.updateJeepEngine(false, 0, 0, 'jeep');

        if (camera.parent !== scene) {
          scene.add(camera);
        }

        if (dronePhase === 'launching') {
          dronePhaseTimer += delta;
          dronePos.addScaledVector(droneVel, delta);
          droneVel.y += 4.5 * delta;
          const launchSpeed = droneVel.length();
          const launchOmega = computeTargetPropOmega(launchSpeed, 0.92);
          _droneEulerTmp.set(dronePitch, droneYaw, 0, 'YXZ');
          flyingDrone.root.position.copy(dronePos);
          flyingDrone.root.quaternion.setFromEuler(_droneEulerTmp);
          flyingDrone.spinRotors(delta, launchOmega, computePropBlurOpacity(launchOmega));
          flyingDrone.setControlSurfaces(0.28, 0.28, 0);
          audio.updateDroneBuzz(true, 0.72, true);

          camera.position.copy(droneLaunchCamAnchor);
          camera.lookAt(dronePos);
          cameraManager.applySmoothFov(camera, 58, 0.1, delta, 10);

          if (dronePhaseTimer >= 1.0) {
            dronePhase = 'fpv';
            dronePhaseTimer = 0;
            shahedFlight = createShahedFlightState({
              x: dronePos.x,
              y: dronePos.y,
              z: dronePos.z,
              vx: droneVel.x,
              vy: droneVel.y,
              vz: droneVel.z,
              yaw: droneYaw,
              pitch: dronePitch,
              roll: 0,
              throttle: 0.78,
            });
            droneSwipeTurnVel = 0;
            droneSwipePitchVel = 0;
            ctrl.pendingLookDx = 0;
            ctrl.pendingLookDy = 0;
            ctrl.droneDetonateRequested = false;
            ctrl.droneFireAndForgetRequested = false;
            ctrl.droneReturnToTruckRequested = false;
            emitDroneHud();
          }
        } else if (dronePhase === 'fpv') {
          if (ctrl.droneReturnToTruckRequested) {
            ctrl.droneReturnToTruckRequested = false;
            flyingDrone.root.visible = false;
            audio.updateDroneBuzz(false, 0);
            if (activeDroneId && inMultiplayerCombat) {
              roomSessionRef.current?.removeDrone(activeDroneId);
            }
            activeDroneId = '';
            dronePhase = 'idle';
            dronePhaseTimer = 0;
            lastDroneTruck?.setDroneRackLoaded?.(true);
            droneTruckCooldown = 0;
            returnCameraFromDrone();
            renderSceneClean(delta);
            return;
          } else if (ctrl.droneFireAndForgetRequested || ctrl.droneDetonateRequested) {
            ctrl.droneFireAndForgetRequested = false;
            ctrl.droneDetonateRequested = false;
            triggerDroneFireAndForget();
            renderSceneClean(delta);
            return;
          } else {
            if (ctrl.droneThermalToggleRequested) {
              ctrl.droneThermalToggleRequested = false;
              droneThermal = !droneThermal;
              setFlirThermalVision(droneThermal);
              audio.playJeepSwitchClick();
              emitDroneHud();
            }
            if (ctrl.droneZoomToggleRequested) {
              ctrl.droneZoomToggleRequested = false;
              droneZoom = droneZoom === 1 ? 2 : droneZoom === 2 ? 3 : 1;
              audio.playJeepSwitchClick();
              emitDroneHud();
            }
            if (ctrl.droneCameraToggleRequested) {
              ctrl.droneCameraToggleRequested = false;
              droneThirdPerson = !droneThirdPerson;
              audio.playJeepSwitchClick();
              emitDroneHud();
            }

            const lookScale =
              (sensitivityRef.current === 'high'
                ? 1.4
                : sensitivityRef.current === 'low'
                  ? 0.72
                  : 1.0) * (droneZoom === 3 ? 0.45 : droneZoom === 2 ? 0.7 : 1.0);

            // Convert queued swipe/pointer deltas directly into Shahed-136 heading + bank/elevon feel
            if (ctrl.pendingLookDx !== 0 || ctrl.pendingLookDy !== 0) {
              const qYaw = -ctrl.pendingLookDx * 0.0038 * lookScale;
              const qPitch = -ctrl.pendingLookDy * 0.0034 * lookScale;
              if (shahedFlight) {
                shahedFlight.yaw += qYaw;
                shahedFlight.pitch = THREE.MathUtils.clamp(shahedFlight.pitch + qPitch, -1.2, 1.05);
                droneYaw = shahedFlight.yaw;
                dronePitch = shahedFlight.pitch;
              } else {
                droneYaw += qYaw;
                dronePitch = THREE.MathUtils.clamp(dronePitch + qPitch, -1.2, 1.05);
              }
              droneSwipeTurnVel = THREE.MathUtils.clamp(
                droneSwipeTurnVel + ctrl.pendingLookDx * 0.048 * lookScale,
                -1.0,
                1.0
              );
              droneSwipePitchVel = THREE.MathUtils.clamp(
                droneSwipePitchVel - ctrl.pendingLookDy * 0.044 * lookScale,
                -1.0,
                1.0
              );
              ctrl.pendingLookDx = 0;
              ctrl.pendingLookDy = 0;
            }
            droneSwipeTurnVel = THREE.MathUtils.damp(droneSwipeTurnVel, 0, 7.5, delta);
            droneSwipePitchVel = THREE.MathUtils.damp(droneSwipePitchVel, 0, 7.5, delta);

            const joyActive = ctrl.joystick && ctrl.joystick.active;
            const joyTurn = joyActive ? ctrl.joystick.x : 0;
            const joyPitch = joyActive ? -ctrl.joystick.y : 0;
            const altInput = ctrl.droneAltInput;

            if (!shahedFlight) {
              shahedFlight = createShahedFlightState({
                x: dronePos.x,
                y: dronePos.y,
                z: dronePos.z,
                vx: droneVel.x,
                vy: droneVel.y,
                vz: droneVel.z,
                yaw: droneYaw,
                pitch: dronePitch,
                roll: droneRoll,
              });
            }

            const turnCmd = THREE.MathUtils.clamp(
              Math.abs(joyTurn) > 0.04 ? joyTurn : droneSwipeTurnVel,
              -1,
              1
            );
            const pitchCmd = THREE.MathUtils.clamp(
              Math.abs(joyPitch) > 0.04 ? joyPitch : droneSwipePitchVel,
              -1,
              1
            );

            stepShahedPhysics(shahedFlight, {
              turnRightCmd: turnCmd,
              pitchUpCmd: pitchCmd,
              altCmd: altInput,
              boost: ctrl.droneBoost,
              loiter: ctrl.droneHoverLock,
              dt: delta,
            });

            droneYaw = shahedFlight.yaw;
            dronePitch = shahedFlight.pitch;
            droneRoll = shahedFlight.roll;
            droneVel.set(shahedFlight.vx, shahedFlight.vy, shahedFlight.vz);
            _droneEulerTmp.set(dronePitch, droneYaw, droneRoll, 'YXZ');
            _droneQuatTmp.setFromEuler(_droneEulerTmp);
            _droneDirTmp.set(0, 0, -1).applyQuaternion(_droneQuatTmp).normalize();
            _dronePosTmp.set(shahedFlight.x, shahedFlight.y, shahedFlight.z);

            droneBatterySec = Math.max(0, droneBatterySec - delta);
            const originRef =
              droneOriginPos.lengthSq() > 0.01
                ? droneOriginPos
                : lastDroneTruck
                  ? lastDroneTruck.position
                  : campEnv.droneLauncher.position;
            const distFromOrigin = _dronePosTmp.distanceTo(originRef);
            if (droneBatterySec <= 0 || distFromOrigin >= 350) {
              flyingDrone.root.visible = false;
              audio.updateDroneBuzz(false, 0);
              if (activeDroneId && inMultiplayerCombat) {
                roomSessionRef.current?.removeDrone(activeDroneId);
              }
              activeDroneId = '';
              dronePhase = 'static';
              dronePhaseTimer = 0;
              droneSpottedEnemies = [];
              lastRadarSpotsSig = '';
              onSpottedEnemiesChangeRef.current?.([]);
              emitDroneHud();
              onMpNoticeRef.current?.(
                droneBatterySec <= 0
                  ? 'نفدت بطارية المسيّرة!'
                  : 'انقطع الاتصال بالمسيّرة (تجاوزت المدى 350م)'
              );
              clearOutOfBoundsWarning();
              updateAiBotsTick(delta);
              renderSceneClean(delta);
              return;
            }

            // Impact Collisions
            let collided = false;
            let hitVehicle: { kind: 'ground' | 'aircraft'; index: number } | undefined;

            const groundY = driveableHeightAt(_dronePosTmp.x, _dronePosTmp.z) + 0.38;
            if (_dronePosTmp.y <= groundY) {
              _dronePosTmp.y = groundY;
              collided = true;
            }
            if (!collided && _dronePosTmp.y > 450) {
              collided = true;
            }
            if (!collided) {
              const droneBoxes = campEnv.spatialGrid.queryBulletBoxes(
                _dronePosTmp.x,
                _dronePosTmp.z,
                COLLISION_FILTER_DIST
              );
              for (let bx = 0; bx < droneBoxes.length; bx++) {
                const box = droneBoxes[bx];
                const maxReach =
                  COLLISION_FILTER_DIST +
                  box.halfExtents.x +
                  box.halfExtents.y +
                  box.halfExtents.z;
                if (
                  Math.abs(_dronePosTmp.x - box.center.x) > maxReach ||
                  Math.abs(_dronePosTmp.z - box.center.z) > maxReach
                ) {
                  continue;
                }
                _droneBoxLocal.subVectors(_dronePosTmp, box.center).applyQuaternion(box.invQuat);
                if (
                  Math.abs(_droneBoxLocal.x) <= box.halfExtents.x + 0.55 &&
                  Math.abs(_droneBoxLocal.y) <= box.halfExtents.y + 0.55 &&
                  Math.abs(_droneBoxLocal.z) <= box.halfExtents.z + 0.55
                ) {
                  collided = true;
                  const mapped = boxToVehicleMap.get(box);
                  if (mapped) hitVehicle = mapped;
                  break;
                }
              }
            }
            if (!collided) {
              for (let i = 0; i < campEnv.groundVehicles.length; i++) {
                if (localVehicleDestroyed[i]) continue;
                const gv = campEnv.groundVehicles[i];
                const d = Math.hypot(
                  _dronePosTmp.x - gv.position.x,
                  _dronePosTmp.y - (gv.position.y + 1.2),
                  _dronePosTmp.z - gv.position.z
                );
                if (d < 2.6) {
                  collided = true;
                  hitVehicle = { kind: 'ground', index: i };
                  break;
                }
              }
            }
            if (!collided) {
              for (let i = 0; i < campEnv.aircrafts.length; i++) {
                if (localAircraftDestroyed[i]) continue;
                const ac = campEnv.aircrafts[i];
                const d = Math.hypot(
                  _dronePosTmp.x - ac.position.x,
                  _dronePosTmp.y - (ac.position.y + 1.1),
                  _dronePosTmp.z - ac.position.z
                );
                if (d < 4.2) {
                  collided = true;
                  hitVehicle = { kind: 'aircraft', index: i };
                  break;
                }
              }
            }
            if (!collided && screenModeRef.current === 'multiplayer-combat') {
              remoteActors.forEach((actor) => {
                if (collided || actor.state.hp <= 0) return;
                if (_dronePosTmp.distanceTo(actor.pos) < 2.2) collided = true;
              });
            }

            dronePos.copy(_dronePosTmp);
            if (collided) {
              detonateActiveDrone(hitVehicle);
            } else {
              // Subtle high-speed airframe buffet in 3rd-person view
              const buffet = shahedFlight.buffetAmp * 0.032;
              const bx = buffet * Math.sin(elapsed * 37.3);
              const by = buffet * Math.cos(elapsed * 29.7);
              flyingDrone.root.position.set(dronePos.x + bx, dronePos.y + by, dronePos.z);
              flyingDrone.root.quaternion.copy(_droneQuatTmp);
              flyingDrone.spinRotors(delta, shahedFlight.propOmega, shahedFlight.propBlur);
              flyingDrone.setControlSurfaces(
                shahedFlight.leftElevon,
                shahedFlight.rightElevon,
                shahedFlight.rudder
              );
              flyingDrone.root.updateMatrixWorld(true);
              if (droneThirdPerson) {
                // Smooth horizon-stabilized 3rd-person chase camera so banking, prop spin & elevons read clearly
                _droneCamEulerTmp.set(dronePitch * 0.85, droneYaw, droneRoll * 0.22, 'YXZ');
                _droneCamQuatTmp.setFromEuler(_droneCamEulerTmp);
                _droneChaseOffsetTmp
                  .set(0, 1.95, 6.4)
                  .applyQuaternion(_droneCamQuatTmp);
                _droneCamPosTmp.copy(dronePos).add(_droneChaseOffsetTmp);
                const minCamY = driveableHeightAt(_droneCamPosTmp.x, _droneCamPosTmp.z) + 1.0;
                if (_droneCamPosTmp.y < minCamY) _droneCamPosTmp.y = minCamY;
                camera.position.copy(_droneCamPosTmp);
                _droneLookTargetTmp.copy(dronePos).addScaledVector(_droneDirTmp, 4.2);
                camera.lookAt(_droneLookTargetTmp);
                const target3pFov =
                  droneZoom === 3 ? 34 : droneZoom === 2 ? 48 : ctrl.droneBoost ? 74 : 64;
                cameraManager.applySmoothFov(camera, target3pFov, 0.1, delta, 12);
              } else {
                flyingDrone.fpvCameraMount.getWorldPosition(_droneCamPosTmp);
                camera.position.copy(_droneCamPosTmp);
                camera.quaternion.copy(_droneQuatTmp);
                const targetDroneFov =
                  droneZoom === 3 ? 25 : droneZoom === 2 ? 42 : ctrl.droneBoost ? 88 : 76;
                cameraManager.applySmoothFov(camera, targetDroneFov, 0.1, delta, 12);
              }
              const droneBuzzNorm = THREE.MathUtils.clamp(
                (shahedFlight.airspeed - 10) / (SHAHED_MAX_SPEED - 10),
                0.08,
                1.0
              );
              audio.updateDroneBuzz(
                true,
                droneBuzzNorm,
                Boolean(ctrl.droneBoost || dronePitch < -0.32 || shahedFlight.airspeed > 40)
              );

              if (inMultiplayerCombat && activeDroneId) {
                roomSessionRef.current?.syncDrone({
                  id: activeDroneId,
                  ownerId: localPlayerIdRef.current,
                  x: dronePos.x,
                  y: dronePos.y,
                  z: dronePos.z,
                  yaw: droneYaw,
                  pitch: dronePitch,
                  roll: droneRoll,
                  phase: 'fpv',
                  targetX: dronePos.x,
                  targetY: dronePos.y,
                  targetZ: dronePos.z,
                  updatedAt: getServerNowMs(),
                });
              }

              droneSpotEmitTimer += delta;
              if (droneSpotEmitTimer >= 0.25) {
                droneSpotEmitTimer = 0;
                _droneFwdVec.set(0, 0, -1).applyQuaternion(_droneQuatTmp).normalize();
                const spots: SpottedEnemyBlip[] = [];
                const botSnaps = aiBotSystem.getSnapshots();
                for (let bi = 0; bi < botSnaps.length; bi++) {
                  const b = botSnaps[bi];
                  if (!b.alive) continue;
                  const dx = b.x - dronePos.x;
                  const dy = b.y + 1.0 - dronePos.y;
                  const dz = b.z - dronePos.z;
                  const dist = Math.hypot(dx, dy, dz);
                  if (dist < 1 || dist > 160) continue;
                  const dot = (dx * _droneFwdVec.x + dy * _droneFwdVec.y + dz * _droneFwdVec.z) / dist;
                  if (dot >= 0.45) {
                    spots.push({ id: b.id, x: b.x, z: b.z });
                  }
                }
                if (inMultiplayerCombat) {
                  remoteActors.forEach((actor) => {
                    if (actor.state.hp <= 0 || isAlliedRemoteActor(actor)) return;
                    const dx = actor.pos.x - dronePos.x;
                    const dy = actor.pos.y + 1.0 - dronePos.y;
                    const dz = actor.pos.z - dronePos.z;
                    const dist = Math.hypot(dx, dy, dz);
                    if (dist < 1 || dist > 160) return;
                    const dot = (dx * _droneFwdVec.x + dy * _droneFwdVec.y + dz * _droneFwdVec.z) / dist;
                    if (dot >= 0.45) {
                      spots.push({ id: actor.id, x: actor.pos.x, z: actor.pos.z });
                    }
                  });
                }
                droneSpottedEnemies = spots;
                onSpottedEnemiesChangeRef.current?.(spots);
              }

              droneHudEmitTimer += delta;
              if (droneHudEmitTimer >= 0.06) {
                droneHudEmitTimer = 0;
                emitDroneHud();
              }
            }
          }
        } else if (dronePhase === 'static') {
          const prevTimer = dronePhaseTimer;
          dronePhaseTimer += delta;
          if (
            droneExplodeWatchTimer > 0 &&
            prevTimer < droneExplodeWatchTimer &&
            dronePhaseTimer >= droneExplodeWatchTimer
          ) {
            emitDroneHud();
          }
          if (dronePhaseTimer >= 0.52 + droneExplodeWatchTimer) {
            dronePhase = 'idle';
            dronePhaseTimer = 0;
            droneExplodeWatchTimer = 0;
            returnCameraFromDrone();
          }
        }

        if (effectsReady) {
          camera.updateMatrixWorld();
          camera.getWorldPosition(_camAudioWorld);
          ballistics.update(
            delta,
            lastWindStrength,
            handleProjectileImpact,
            (xp, isBullseye) => {
              audio.playTargetHit(isBullseye);
              onTargetHitRef.current?.(xp, isBullseye);
            },
            dynamicVehicleBoxes,
            handleProjectileExplosion,
            _camAudioWorld,
            triggerBulletWhizBy
          );
        }
        clearOutOfBoundsWarning();
        updateAiBotsTick(delta);
        renderSceneClean(delta);
        return;
      }

      // =====================================================================
      // DEAD / RESPAWNING SPECTATOR VIEW (prevents ghost movement or shooting)
      // =====================================================================
      if (localHp <= 0) {
        audio.updateAircraftEngine(false, 0, 0);
        audio.updateJeepEngine(false, 0, 0, 'jeep');
        audio.stopFootsteps();
        audio.stopAutoGunfire(undefined, false);
        playerRig.visible = false;
        parachuteActive = false;
        parachuteGroup.visible = false;
        weapons.root.visible = true;
        soldier.setFirstPersonAdsHide(false);
        if (wasAimActiveUi || jokrScopeWasActive) {
          wasAimActiveUi = false;
          resetJokrLockState(true);
          onAimActiveChangeRef.current?.(false);
        }
        // Clear pending action requests while waiting for respawn
        ctrl.aiming = false;
        ctrl.firing = false;
        ctrl.fireTapQueued = false;
        ctrl.jumpRequested = false;
        ctrl.reloadRequested = false;
        ctrl.jeepEnterExitRequested = false;
        ctrl.flightEnterExitRequested = false;
        ctrl.pendingLookDx = 0;
        ctrl.pendingLookDy = 0;

        if (camera.parent !== scene) {
          scene.add(camera);
        }
        const deadCamX = deathCamAnchor.x + Math.sin(elapsed * 0.35) * 3.5;
        const deadCamZ = deathCamAnchor.z + Math.cos(elapsed * 0.35) * 6.5;
        const deadCamMinY = driveableHeightAt(deadCamX, deadCamZ) + 2.2;
        camera.position.set(
          deadCamX,
          Math.max(deadCamMinY, deathCamAnchor.y + 3.4),
          deadCamZ
        );
        camera.lookAt(deathCamAnchor.x, deathCamAnchor.y - 0.3, deathCamAnchor.z);
        cameraManager.applySmoothFov(camera, 56, 0.1, delta, 8);

        if (effectsReady) {
          for (let i = 0; i < campEnv.aircrafts.length; i++) {
            const p40 = campEnv.aircrafts[i];
            const acStage = getVehicleDamageStage(localAircraftHp[i], localAircraftMaxHp[i]);
            p40.update({
              delta,
              elapsed,
              throttle: 0,
              pitchInput: 0,
              rollInput: 0,
              gearDown: p40.gearDown,
              isPlayerControlled: false,
              cameraMode: 'chase',
              worldColliders: campEnv.bulletBoxes,
              otherAircrafts: campEnv.aircrafts,
              damageSpeedScale: acStage.speedScale,
            });
          }
          for (let i = 0; i < campEnv.groundVehicles.length; i++) {
            const gv = campEnv.groundVehicles[i];
            const gvStage = getVehicleDamageStage(localVehicleHp[i], localVehicleMaxHp[i]);
            gv.update({
              delta,
              elapsed,
              throttleInput: 0,
              brakeInput: 0,
              steerInput: 0,
              mgAimYawOffset: 0,
              mgAimPitch: 0,
              isPlayerControlled: false,
              cameraMode: 'chase',
              spatialGrid: campEnv.spatialGrid,
              worldSegments: campEnv.colliders,
              worldBoxes: campEnv.boxColliders,
              worldCircles: campEnv.circleColliders,
              aircrafts: campEnv.aircrafts,
              otherJeeps: campEnv.groundVehicles,
              damageSpeedScale: gvStage.speedScale,
            });
          }
          const envState = campEnv.update(
            elapsed,
            deathCamAnchor.x,
            deathCamAnchor.z,
            0,
            nightFactor
          );
          lastWindStrength = envState.windStrength;
          surfaceEffects.update(delta);
          debrisPhysics.update(delta);
          vehicleExplosions.update(delta, lastWindStrength);
          ballistics.update(
            delta,
            lastWindStrength,
            handleProjectileImpact,
            undefined,
            dynamicVehicleBoxes,
            handleProjectileExplosion
          );
        }

        hudTimer += delta;
        if (hudTimer > 0.08) {
          hudTimer = 0;
          emitHealthHudSnapshot();
        }
        try {
          pushLocalSyncToRoom();
        } catch {
          // Ignore transient sync failure
        }

        clearOutOfBoundsWarning();
        updateAiBotsTick(delta);

        renderSceneClean(delta);
        return;
      }

      // =====================================================================
      // ON-FOOT SOLDIER MODE
      // =====================================================================
      audio.updateAircraftEngine(false, 0, 0);
      audio.updateJeepEngine(false, 0, 0, 'jeep');
      if (camera.parent !== cameraOrbitPitch) {
        cameraOrbitPitch.add(camera);
      }
      playerRig.visible = true;

      // Update parked/unmanned P-40 aircraft & Ground Vehicles smoothly after 1s warmup
      if (effectsReady) {
        for (let i = 0; i < campEnv.aircrafts.length; i++) {
          const p40 = campEnv.aircrafts[i];
          const acStage = getVehicleDamageStage(
            localAircraftHp[i],
            localAircraftMaxHp[i]
          );
          p40.update({
            delta,
            elapsed,
            throttle: 0,
            pitchInput: 0,
            rollInput: 0,
            gearDown: p40.gearDown,
            isPlayerControlled: false,
            cameraMode: 'chase',
            worldColliders: campEnv.bulletBoxes,
            otherAircrafts: campEnv.aircrafts,
            damageSpeedScale: acStage.speedScale,
            onCrash: () => {
              triggerVehicleDestruction('aircraft', i, false);
            },
          });
        }
        for (let i = 0; i < campEnv.groundVehicles.length; i++) {
          const gv = campEnv.groundVehicles[i];
          const gvStage = getVehicleDamageStage(
            localVehicleHp[i],
            localVehicleMaxHp[i]
          );
          gv.update({
            delta,
            elapsed,
            throttleInput: 0,
            brakeInput: 0,
            steerInput: 0,
            mgAimYawOffset: 0,
            mgAimPitch: 0,
            isPlayerControlled: false,
            cameraMode: 'chase',
            spatialGrid: campEnv.spatialGrid,
            worldSegments: campEnv.colliders,
            worldBoxes: campEnv.boxColliders,
            worldCircles: campEnv.circleColliders,
            aircrafts: campEnv.aircrafts,
            otherJeeps: campEnv.groundVehicles,
            damageSpeedScale: gvStage.speedScale,
          });
        }
      }

      // Consume Touch-Drag & Gyroscope look deltas
      if (ctrl.pendingLookDx !== 0 || ctrl.pendingLookDy !== 0) {
        applyLookStep(
          ctrl.pendingLookDx,
          ctrl.pendingLookDy,
          Math.max(delta, 0.012),
          false,
          false
        );
        ctrl.pendingLookDx = 0;
        ctrl.pendingLookDy = 0;
      }

      if (ctrl.pendingGyroDx !== 0 || ctrl.pendingGyroDy !== 0) {
        targetYaw += ctrl.pendingGyroDx;
        targetPitch = THREE.MathUtils.clamp(targetPitch + ctrl.pendingGyroDy, -1.24, 1.24);
        ctrl.pendingGyroDx = 0;
        ctrl.pendingGyroDy = 0;
      }

      if (freeOrbitActive) {
        yawInertia = 0;
        pitchInertia = 0;
      } else if (
        lookPointerId === null &&
        lookTouchId === null &&
        !ctrl.firing &&
        (Math.abs(yawInertia) > 0.01 || Math.abs(pitchInertia) > 0.01)
      ) {
        targetYaw += yawInertia * delta * 0.35;
        targetPitch = THREE.MathUtils.clamp(
          targetPitch + pitchInertia * delta * 0.25,
          -1.24,
          1.24
        );
        yawInertia = THREE.MathUtils.damp(yawInertia, 0, 12, delta);
        pitchInertia = THREE.MathUtils.damp(pitchInertia, 0, 14, delta);
      }

      // Real Mobile Aim Assist (gentle slowdown near target) & Auto-Fire on tight target alignment
      aimAssistSlowdown = 1;
      aimAssistLockedNow = false;
      let autoFireEngaged = false;
      const msNow = mobileSettingsRef.current;
      if (
        localHp > 0 &&
        !activeVehicle &&
        !activeAircraft &&
        !ac130PlayerActive &&
        dronePhase === 'idle' &&
        (msNow.aimAssist !== 'off' || msNow.autoFire)
      ) {
        camera.getWorldPosition(_assistCamPos);
        camera.getWorldDirection(_assistCamFwd);
        const wSpec = WEAPON_SPECS[activeWeapon];
        const assistRange =
          activeWeapon === 'jokr' || wSpec.weaponClass === 'launcher'
            ? 0
            : wSpec.weaponClass === 'sniper'
              ? 220
              : 120;
        const slowConeCos = Math.cos(
          THREE.MathUtils.degToRad(msNow.aimAssist === 'high' ? 5.8 : 3.8)
        );
        const autoConeCos = Math.cos(THREE.MathUtils.degToRad(1.9));
        let bestDot = -1;

        if (assistRange > 0) {
          const checkTarget = (tx: number, ty: number, tz: number) => {
            _assistToTarget.set(tx - _assistCamPos.x, ty - _assistCamPos.y, tz - _assistCamPos.z);
            const distSq = _assistToTarget.lengthSq();
            if (distSq < 1.2 || distSq > assistRange * assistRange) return;
            const dist = Math.sqrt(distSq);
            const dot = _assistToTarget.dot(_assistCamFwd) / dist;
            if (dot > bestDot) bestDot = dot;
          };

          const bots = aiBotSystem.getSnapshots();
          for (let bi = 0; bi < bots.length; bi++) {
            const b = bots[bi];
            if (!b.alive) continue;
            checkTarget(b.x, b.y + 1.22, b.z);
          }

          if (screenModeRef.current === 'multiplayer-combat') {
            remoteActors.forEach((actor) => {
              if (
                actor.state.hp <= 0 ||
                actor.state.vehicleKind !== 'none' ||
                isAlliedRemoteActor(actor)
              ) {
                return;
              }
              checkTarget(actor.pos.x, actor.pos.y + 1.22, actor.pos.z);
            });
          }

          if (msNow.aimAssist !== 'off' && bestDot >= slowConeCos) {
            aimAssistSlowdown = msNow.aimAssist === 'high' ? 0.56 : 0.78;
            aimAssistLockedNow = true;
          }

          if (
            msNow.autoFire &&
            !reloading &&
            ammoByWeapon[activeWeapon] > 0 &&
            wSpec.weaponClass !== 'launcher' &&
            bestDot >= autoConeCos
          ) {
            // Confirm clean raycast against an enemy bot (or tight remote actor line)
            const botHit = aiBotSystem.raycastHit(
              _assistCamPos.x,
              _assistCamPos.y,
              _assistCamPos.z,
              _assistCamFwd.x,
              _assistCamFwd.y,
              _assistCamFwd.z,
              assistRange
            );
            if (botHit || (screenModeRef.current === 'multiplayer-combat' && bestDot >= Math.cos(THREE.MathUtils.degToRad(1.3)))) {
              autoFireEngaged = true;
            }
          }
        }
      }

      // Block ADS aiming while reloading or dead
      if (reloading && ctrl.aiming) {
        ctrl.aiming = false;
      }

      // Sync activeWeapon when player switches weapons (e.g. FN SCAR <-> FGM-148 Javelin)
      if (weaponIdRef.current !== activeWeapon) {
        const prevW = activeWeapon;
        activeWeapon = weaponIdRef.current;
        reloading = false;
        reloadTimer = 0;
        reloadHudTimer = 0;
        fireCooldown = 0;
        prevWantsToFire = false;
        pendingRaiseShot = false;
        pendingRaiseShotTimer = 0;
        if (prevW === 'jokr' || activeWeapon === 'jokr') {
          resetJokrLockState(true);
          onJokrScopeExitRef.current?.();
        }
        weapons.setActiveWeapon(activeWeapon);
        weapons.syncAmmoState(activeWeapon, ammoByWeapon[activeWeapon]);
        soldier.updateWeaponGripOffset(
          weapons.getRightGripLocalOffset(_rightGripOffsetTmp),
          weapons.getLeftGripLocalOffset(_leftGripOffsetTmp),
          activeWeapon
        );
        lastWeaponVisualRevision = weapons.getVisualRevision();
        notifyWeaponHud();
      }

      // Smooth Third-Person (PUBG 360° Free-Orbit) <-> Ghost Recon Over-the-Shoulder Aim (or 8x Scope for Snipers)
      const activeSpec = WEAPON_SPECS[activeWeapon];
      const isSniperWeapon = activeSpec.weaponClass === 'sniper';
      const isJokrWeapon = activeWeapon === 'jokr';
      const isScopeWeapon = isSniperWeapon || isJokrWeapon;
      const wantsToFireNow = Boolean(ctrl.firing || autoFireEngaged);
      const hasFireTap = Boolean(ctrl.fireTapQueued);
      if (pendingRaiseShot) {
        pendingRaiseShotTimer = Math.max(0, pendingRaiseShotTimer - delta);
        if (
          pendingRaiseShotTimer <= 0 ||
          reloading ||
          localHp <= 0 ||
          isDeepRiverSwimming ||
          isScopeWeapon
        ) {
          pendingRaiseShot = false;
          pendingRaiseShotTimer = 0;
        }
      }
      if (
        hasFireTap &&
        !reloading &&
        localHp > 0 &&
        !isDeepRiverSwimming &&
        !isScopeWeapon &&
        aimBlend < ADS_FIRE_READY_THRESHOLD
      ) {
        pendingRaiseShot = true;
        pendingRaiseShotTimer = 0.65;
      }
      if ((wantsToFireNow || hasFireTap || pendingRaiseShot) && !reloading) {
        firePoseHoldTimer = 0.36;
      } else {
        firePoseHoldTimer = Math.max(0, firePoseHoldTimer - delta);
      }
      // Pressing fire on non-scope weapons automatically raises the soldier into aiming stance first
      const fireTriggeredRaise =
        !isScopeWeapon &&
        !reloading &&
        localHp > 0 &&
        !isDeepRiverSwimming &&
        (wantsToFireNow || hasFireTap || pendingRaiseShot || firePoseHoldTimer > 0);
      const effectiveAiming =
        (ctrl.aiming || fireTriggeredRaise) && !reloading && localHp > 0;
      const aimRate = isScopeWeapon ? 22 : ADS_DAMP_LAMBDA;
      aimBlend = computeAdsBlend(aimBlend, effectiveAiming ? 1 : 0, delta, aimRate);
      const combatActiveNow =
        effectiveAiming || (!reloading && (wantsToFireNow || firePoseHoldTimer > 0));
      combatStanceBlend = THREE.MathUtils.damp(
        combatStanceBlend,
        combatActiveNow ? 1 : 0,
        20,
        delta
      );

      const soldierTps = cameraManager.getSoldierThirdPerson(_tpsCamPos);
      // Center camera X around the soldier's vertical axis during 360° free orbit so rotation stays rock-steady
      const wantCenterOrbit = freeOrbitActive && !effectiveAiming && !combatActiveNow ? 1 : 0;
      orbitCenterBlend = THREE.MathUtils.damp(orbitCenterBlend, wantCenterOrbit, 12, delta);
      _tpsCamPos.x *= 1 - orbitCenterBlend;
      // Subtle sprint camera pullback for a clear sense of speed
      _tpsCamPos.z += OTS_SPRINT_PULLBACK_Z * sprintFovBlend;
      if (isScopeWeapon) {
        weapons.getAdsLocalPos(_adsCamPos);
        weapons.getSightLocalOffset(_sightOff);
        _adsCamPos.add(_sightOff);
      } else {
        // Tight right-shoulder OTS ADS offset: closer above right shoulder for clear precision framing
        _adsCamPos.set(
          OTS_ADS_OFFSET_X,
          OTS_ADS_GROUND_Y - eyeHeight,
          OTS_ADS_OFFSET_Z
        );
      }

      _camDesiredLocal.lerpVectors(_tpsCamPos, _adsCamPos, aimBlend);
      camera.rotation.set(
        0,
        THREE.MathUtils.lerp(-0.022 * (1 - orbitCenterBlend), 0.0, aimBlend),
        0
      );

      const adsFov = isSniperWeapon
        ? 9.25
        : isJokrWeapon
          ? 24
          : activeWeapon === 'bazooka' || activeWeapon === 'at4'
            ? 40
            : opticRef.current === 'scope2x'
              ? 31
              : OTS_ADS_FOV_DEG;
      const aimUiNow = isScopeWeapon
        ? effectiveAiming
          ? aimBlend > 0.15
          : aimBlend > 0.55
        : aimBlend > 0.42;
      const hideKar98kScopeModel = isScopeWeapon && aimUiNow;
      const targetNear = hideKar98kScopeModel ? 0.12 : 0.1;
      // Keep soldier shoulder & weapon visible during Ghost Recon OTS Aim; hide only inside Barrett M82 8x or JOKR FLIR scope
      soldier.setFirstPersonAdsHide(hideKar98kScopeModel);
      weapons.root.visible = !hideKar98kScopeModel;
      if (aimUiNow !== wasAimActiveUi) {
        wasAimActiveUi = aimUiNow;
        onAimActiveChangeRef.current?.(aimUiNow);
      }

      const jokrScopeActiveNow = isJokrWeapon && aimUiNow && localHp > 0;

      // Movement & Auto-Sprint when left joystick is pushed forward at full power
      let inputX = ctrl.joystick.x;
      let inputY = ctrl.joystick.y;

      if (
        ctrl.joystick.sprintLocked &&
        (effectiveAiming || wantsToFireNow || firePoseHoldTimer > 0 || ctrl.crouching)
      ) {
        ctrl.joystick = {
          x: 0,
          y: 0,
          active: false,
          sprint: false,
          sprintLocked: false,
        };
        inputX = 0;
        inputY = 0;
        onJoystickSprintCancelRef.current?.();
      }

      const joyMag = Math.hypot(inputX, inputY);
      if (ctrl.prone && ctrl.crouching) {
        ctrl.crouching = false;
        onCrouchChangeRef.current?.(false);
      }
      const joystickSprintRequested =
        ctrl.joystick.active &&
        (Boolean(ctrl.joystick.sprint) || joyMag > 0.8);
      const autoSprint =
        !effectiveAiming &&
        !wantsToFireNow &&
        firePoseHoldTimer <= 0 &&
        !ctrl.crouching &&
        !ctrl.prone &&
        joystickSprintRequested;

      crouchBlend = THREE.MathUtils.damp(
        crouchBlend,
        ctrl.crouching && !ctrl.prone && isGrounded ? 1 : 0,
        10,
        delta
      );
      proneBlend = THREE.MathUtils.damp(
        proneBlend,
        ctrl.prone && isGrounded ? 1 : 0,
        8,
        delta
      );

      // Realistic Squad-style human locomotion (grounded speeds, directional penalties,
      // weighty inertia/momentum, and smooth stamina fatigue taper)
      const isDraggingCamNow = lookPointerId !== null || lookTouchId !== null;
      const isLeaningNow = Math.abs(ctrl.lean ?? 0) > 0.05;
      if (combatActiveNow || isLeaningNow) {
        freeOrbitActive = false;
        moveRefYaw = currentYaw;
      } else if (isDraggingCamNow && joyMag > 0.08) {
        if (!wasRightDragging) {
          dragStartJoyX = inputX;
          dragStartJoyY = inputY;
        }
        if (Math.hypot(inputX - dragStartJoyX, inputY - dragStartJoyY) < 0.45) {
          freeOrbitActive = true;
        } else {
          freeOrbitActive = false;
          moveRefYaw = currentYaw;
        }
      } else if (joyMag <= 0.08 && (isDraggingCamNow || freeOrbitActive)) {
        // Keep free 360° orbit locked where released while standing idle (no whip-back spin)
        freeOrbitActive = true;
      } else {
        freeOrbitActive = false;
        moveRefYaw = currentYaw;
      }
      wasRightDragging = isDraggingCamNow;

      const refYaw = freeOrbitActive ? moveRefYaw : currentYaw;
      _forward.set(-Math.sin(refYaw), 0, -Math.cos(refYaw));
      _right.set(Math.cos(refYaw), 0, -Math.sin(refYaw));

      const locoStep = stepSquadLocomotion({
        delta,
        inputX,
        inputY,
        forwardX: _forward.x,
        forwardZ: _forward.z,
        rightX: _right.x,
        rightZ: _right.z,
        velX: velocityX,
        velZ: velocityZ,
        stamina: soldierStamina,
        crouchBlend,
        proneBlend,
        isAiming: effectiveAiming,
        wantsSprint: autoSprint,
        isGrounded,
        isSwimming: isDeepRiverSwimming,
        weaponSpeedMultiplier: activeSpec.speedMultiplier,
      });
      velocityX = locoStep.velX;
      velocityZ = locoStep.velZ;
      soldierStamina = locoStep.stamina;

      const prevX = playerPos.x;
      const prevZ = playerPos.z;
      let nextX = playerPos.x + velocityX * delta;
      let nextZ = playerPos.z + velocityZ * delta;

      const playerSegs = campEnv.spatialGrid.querySegments(nextX, nextZ, COLLISION_FILTER_DIST);
      for (let i = 0; i < playerSegs.length; i++) {
        const seg = playerSegs[i];
        const midX = (seg.ax + seg.bx) * 0.5;
        const midZ = (seg.az + seg.bz) * 0.5;
        const halfSpan = Math.hypot(seg.bx - seg.ax, seg.bz - seg.az) * 0.5 + COLLISION_FILTER_DIST;
        if (Math.abs(nextX - midX) > halfSpan || Math.abs(nextZ - midZ) > halfSpan) {
          continue;
        }
        [nextX, nextZ] = resolveSegmentCollision(
          nextX,
          nextZ,
          playerRadius,
          seg
        );
      }
      const playerFootY = playerPos.y - eyeHeight;
      const playerBoxes = campEnv.spatialGrid.queryBoxes2D(nextX, nextZ, COLLISION_FILTER_DIST);
      for (let i = 0; i < playerBoxes.length; i++) {
        const wb = playerBoxes[i];
        const range = COLLISION_FILTER_DIST + wb.halfW + wb.halfD;
        if (Math.abs(nextX - wb.cx) > range || Math.abs(nextZ - wb.cz) > range) {
          continue;
        }
        [nextX, nextZ] = resolveBoxCollision2D(
          nextX,
          nextZ,
          playerRadius,
          wb,
          playerFootY
        );
      }
      const playerCircles = campEnv.spatialGrid.queryCircles2D(nextX, nextZ, COLLISION_FILTER_DIST);
      for (let i = 0; i < playerCircles.length; i++) {
        const wc = playerCircles[i];
        const range = COLLISION_FILTER_DIST + wc.radius;
        if (Math.abs(nextX - wc.cx) > range || Math.abs(nextZ - wc.cz) > range) {
          continue;
        }
        [nextX, nextZ] = resolveCircleCollision2D(
          nextX,
          nextZ,
          playerRadius,
          wc
        );
      }
      // Collide soldier cleanly with parked/landed P-40s & Ground Vehicles
      for (let i = 0; i < campEnv.aircrafts.length; i++) {
        const a = campEnv.aircrafts[i];
        if (!a.root.visible) continue;
        if (a.position.y - driveableHeightAt(a.position.x, a.position.z) > 4.0) {
          continue;
        }
        [nextX, nextZ] = resolveBoxCollision2D(nextX, nextZ, playerRadius, {
          cx: a.position.x,
          cz: a.position.z,
          halfW: 1.45,
          halfD: 4.55,
          rotY: a.yaw,
        });
      }
      for (let i = 0; i < campEnv.groundVehicles.length; i++) {
        const gv = campEnv.groundVehicles[i];
        if (!gv.root.visible) continue;
        [nextX, nextZ] = resolveBoxCollision2D(nextX, nextZ, playerRadius, {
          cx: gv.position.x,
          cz: gv.position.z,
          halfW: gv.halfW,
          halfD: gv.halfD,
          rotY: gv.yaw,
        });
      }

      nextX = THREE.MathUtils.clamp(nextX, -WORLD_BOUNDARY, WORLD_BOUNDARY);
      nextZ = THREE.MathUtils.clamp(nextZ, -WORLD_BOUNDARY, WORLD_BOUNDARY);

      playerPos.x = nextX;
      playerPos.z = nextZ;

      const movedDist = Math.hypot(nextX - prevX, nextZ - prevZ);
      const terrainY = driveableHeightAt(playerPos.x, playerPos.z);
      const currentFootY = playerPos.y - eyeHeight;

      // Zero-Sinking Downward Floor Raycast (within 35m building radius) across Ground, Floor, Stair Step, & Roof
      const citySurface = campEnv.spatialGrid.sampleWalkableSurface(
        playerPos.x,
        playerPos.z,
        currentFootY,
        PLAYER_STEP_OFFSET_M,
        COLLISION_FILTER_DIST
      );
      let floorHitY = Math.max(terrainY, citySurface.y);
      _floorRayOrigin.set(
        playerPos.x,
        currentFootY + PLAYER_STEP_OFFSET_M,
        playerPos.z
      );
      const nearFloorBoxes = campEnv.spatialGrid.queryBulletBoxes(
        playerPos.x,
        playerPos.z,
        COLLISION_FILTER_DIST
      );
      if (!citySurface.onStairs) {
        for (let i = 0; i < nearFloorBoxes.length; i++) {
          const box = nearFloorBoxes[i];
          const boxTopY = box.center.y + box.halfExtents.y;
          if (boxTopY > _floorRayOrigin.y + 0.005 || boxTopY <= floorHitY) continue;
          if (
            Math.abs(playerPos.x - box.center.x) > box.halfExtents.x + box.halfExtents.z + 0.25 ||
            Math.abs(playerPos.z - box.center.z) > box.halfExtents.x + box.halfExtents.z + 0.25
          ) {
            continue;
          }
          const hitDist = rayIntersectsSolidBox(_floorRayOrigin, _floorRayDown, 8.0, box);
          if (hitDist !== null && hitDist > 0.01) {
            const hitY = _floorRayOrigin.y - hitDist;
            if (hitY > floorHitY && hitY <= _floorRayOrigin.y) {
              floorHitY = hitY;
            }
          }
        }
      }
      const waterAtFeet = queryWaterAt(playerPos.x, playerPos.z, floorHitY);
      isDeepRiverSwimming = Boolean(
        waterAtFeet.inWater && floorHitY < RIVER_WATER_SURFACE_Y - 0.85
      );
      if (waterAtFeet.inWater && floorHitY < RIVER_WATER_SURFACE_Y - 1.05) {
        floorHitY = RIVER_WATER_SURFACE_Y - 1.05;
      }
      const floorEyeY = floorHitY + eyeHeight;

      // Overhead ceiling ray probe for realistic Indoor vs Outdoor gunshot acoustics & sun glare masking
      let ceilingHit = false;
      _floorRayOrigin.set(playerPos.x, currentFootY + 1.85, playerPos.z);
      for (let i = 0; i < nearFloorBoxes.length; i++) {
        const box = nearFloorBoxes[i];
        if (box.center.y + box.halfExtents.y <= _floorRayOrigin.y) continue;
        if (
          Math.abs(playerPos.x - box.center.x) > box.halfExtents.x + box.halfExtents.z + 0.25 ||
          Math.abs(playerPos.z - box.center.z) > box.halfExtents.x + box.halfExtents.z + 0.25
        ) {
          continue;
        }
        if (rayIntersectsSolidBox(_floorRayOrigin, _ceilRayUp, 6.5, box) !== null) {
          ceilingHit = true;
          break;
        }
      }
      isIndoorsNow = ceilingHit;

      if (
        ctrl.joystick.active ||
        ctrl.firing ||
        ctrl.aiming ||
        ctrl.jumpRequested ||
        ctrl.reloadRequested
      ) {
        audio.unlock();
      }

      const wasGrounded = isGrounded;
      if (ctrl.jumpRequested) {
        ctrl.jumpRequested = false;
        if (ctrl.prone) {
          ctrl.prone = false;
          onProneChangeRef.current?.(false);
        }
        if (ctrl.crouching) {
          ctrl.crouching = false;
          onCrouchChangeRef.current?.(false);
        }
        if (isGrounded) {
          velocityY = SQUAD_LOCOMOTION_CONFIG.jumpImpulse;
          isGrounded = false;
          isJumpAirborne = true;
        }
      }

      if (!isGrounded || playerPos.y > floorEyeY + PLAYER_STEP_OFFSET_M) {
        if (parachuteActive) {
          velocityY = Math.max(-5.8, velocityY - 3.8 * delta);
        } else {
          velocityY -= SQUAD_LOCOMOTION_CONFIG.gravity * delta;
        }
        let nextY = playerPos.y + velocityY * delta;
        // Prevent upward jump from clipping through interior ceilings/lintels (exact OBB upward ray)
        if (velocityY > 0) {
          const curHeadY = currentFootY + 1.80;
          const travelH = nextY - playerPos.y + 0.05;
          _floorRayOrigin.set(playerPos.x, curHeadY - 0.12, playerPos.z);
          for (let i = 0; i < nearFloorBoxes.length; i++) {
            const box = nearFloorBoxes[i];
            const boxMinY = box.center.y - box.halfExtents.y;
            if (boxMinY <= currentFootY + 1.45 || boxMinY > curHeadY + travelH) continue;
            const hitUp = rayIntersectsSolidBox(_floorRayOrigin, _ceilRayUp, travelH + 0.18, box);
            if (hitUp !== null) {
              velocityY = 0;
              nextY = Math.min(nextY, boxMinY - 1.80 + eyeHeight);
              break;
            }
          }
        }
        playerPos.y = nextY;
        if (playerPos.y <= floorEyeY) {
          playerPos.y = floorEyeY;
          velocityY = 0;
          isGrounded = true;
          isJumpAirborne = false;
          if (parachuteActive) {
            parachuteActive = false;
            parachuteGroup.visible = false;
            ac130ExitedSilenceAudio = true;
            ac130AudioActiveNow = false;
            audio.syncAc130SpatialAudio(ac130Airborne.root, false);
            audio.updateAc130Turboprop(false, 999);
            emitAircraftHud();
          }
        }
      } else {
        // Lock player height cleanly to downward-raycast floor/stair/roof surface (zero sinking & zero jitter)
        playerPos.y = floorEyeY;
        velocityY = 0;
        isGrounded = true;
        isJumpAirborne = false;
      }
      const justLanded = !wasGrounded && isGrounded;

      // Defer soldierBodyYaw, playerRig, weaponAimPivot & camera updates until strictly AFTER mixer.update(delta)

      const horizontalSpeed = movedDist / Math.max(delta, 0.001);

      // Non-blocking Reload handling (strict guard prevents repeat restarts while reloading)
      if (!reloading && ammoByWeapon[activeWeapon] <= 0 && localHp > 0 && localRespawnTimer <= 0) {
        startReload();
      }
      if (ctrl.reloadRequested) {
        ctrl.reloadRequested = false;
        if (!reloading) {
          startReload();
        }
      }

      let reloadProgress: number | null = null;
      if (reloading) {
        const isShotgunReload = activeSpec.weaponClass === 'shotgun';
        const wantsInterruptFire = Boolean(ctrl.firing || autoFireEngaged || ctrl.fireTapQueued);
        // Shotgun shell-by-shell reload can be interrupted immediately to fire when ammo >= 1
        if (isShotgunReload && ammoByWeapon[activeWeapon] > 0 && wantsInterruptFire) {
          reloading = false;
          reloadTimer = 0;
          reloadHudTimer = 0;
          reloadProgress = null;
          prevWantsToFire = false;
          fireCooldown = 0;
          weapons.syncAmmoState(activeWeapon, ammoByWeapon[activeWeapon]);
          notifyWeaponHud();
        } else {
          const isSingleRoundReload = isShotgunReload;
          const reloadDur = Math.max(0.2, reloadDurationSec || activeSpec.reloadDuration);
          reloadTimer += delta;
          const p = Math.min(1, reloadTimer / reloadDur);
          reloadProgress = p;

          if (isSingleRoundReload) {
            if (p >= 0.04 && !reloadStageMagOutPlayed) {
              reloadStageMagOutPlayed = true;
              audio.playReloadStage(activeWeapon, 'magOut');
            }
            const n = Math.max(1, reloadRoundsToLoad);
            if (p >= 0.12 && reloadRoundsInserted < n) {
              const loadT = Math.min(1, (p - 0.12) / (0.8 - 0.12));
              const targetInserted = Math.min(
                n,
                Math.floor(loadT * n + 0.28)
              );
              while (reloadRoundsInserted < targetInserted) {
                const roundIdx = reloadRoundsInserted;
                reloadRoundsInserted += 1;
                ammoByWeapon[activeWeapon] = Math.min(
                  activeSpec.maxAmmo,
                  ammoByWeapon[activeWeapon] + 1
                );
                audio.playReloadStage(activeWeapon, 'roundIn', roundIdx);
                notifyWeaponHud();
              }
            }
            if (p >= 0.8 && !reloadStageBoltPlayed) {
              reloadStageBoltPlayed = true;
              audio.playReloadStage(activeWeapon, 'boltRack');
            }
          } else {
            const isLmgClass = activeSpec.weaponClass === 'lmg';
            const isSniperClass = activeSpec.weaponClass === 'sniper';
            const isSmgClass = activeSpec.weaponClass === 'smg';
            const magOutAt =
              activeWeapon === 'kar98_bolt'
                ? 0.12
                : isLmgClass || activeWeapon === 'bazooka' || activeWeapon === 'at4'
                  ? 0.18
                  : activeWeapon === 'jokr'
                    ? 0.14
                    : 0.1;
            const magInAt =
              activeWeapon === 'kar98_bolt'
                ? 0.56
                : isLmgClass
                  ? 0.5
                  : activeWeapon === 'bazooka' || activeWeapon === 'at4'
                    ? 0.44
                    : isSniperClass || activeWeapon === 'jokr'
                      ? 0.56
                      : 0.54;
            const boltRackAt =
              activeWeapon === 'kar98_bolt'
                ? 0.78
                : isLmgClass
                  ? 0.85
                  : isSmgClass
                    ? 0.78
                    : activeWeapon === 'bazooka' || activeWeapon === 'at4'
                      ? 0.78
                      : activeWeapon === 'jokr'
                        ? 0.72
                        : 0.73;

            if (p >= magOutAt && !reloadStageMagOutPlayed) {
              reloadStageMagOutPlayed = true;
              audio.playReloadStage(activeWeapon, 'magOut');
            }
            if (p >= magInAt && !reloadStageMagInPlayed) {
              reloadStageMagInPlayed = true;
              audio.playReloadStage(activeWeapon, 'magIn');
            }
            if (isLmgClass && p >= 0.66 && !reloadStageBeltPlayed) {
              reloadStageBeltPlayed = true;
              audio.playReloadStage(activeWeapon, 'roundIn');
            }
            if (p >= boltRackAt && !reloadStageBoltPlayed) {
              reloadStageBoltPlayed = true;
              audio.playReloadStage(activeWeapon, 'boltRack');
            }
          }

          if (p >= 1) {
            reloading = false;
            reloadTimer = 0;
            reloadHudTimer = 0;
            ammoByWeapon[activeWeapon] = activeSpec.maxAmmo;
            weapons.syncAmmoState(activeWeapon, ammoByWeapon[activeWeapon]);
            reloadProgress = null;
            notifyWeaponHud();
          } else {
            reloadHudTimer += delta;
            if (reloadHudTimer >= 0.032) {
              reloadHudTimer = 0;
              notifyWeaponHud();
            }
          }
        }
      }

      // Update WWII Weapons & Human Biomechanics BEFORE reading Muzzle world coordinates
      const moveNorm = Math.min(1, horizontalSpeed / SQUAD_LOCOMOTION_CONFIG.sprintSpeed);
      const activeStance = Math.max(aimBlend, combatStanceBlend);
      const yawRate =
        Math.atan2(
          Math.sin(soldierBodyYaw - prevYaw),
          Math.cos(soldierBodyYaw - prevYaw)
        ) / Math.max(delta, 0.001);
      prevYaw = soldierBodyYaw;

      const sinYaw = Math.sin(soldierBodyYaw);
      const cosYaw = Math.cos(soldierBodyYaw);
      const frameVelX = (nextX - prevX) / Math.max(delta, 0.001);
      const frameVelZ = (nextZ - prevZ) / Math.max(delta, 0.001);
      const forwardVel = frameVelX * -sinYaw + frameVelZ * -cosYaw;
      const rightVel = frameVelX * cosYaw + frameVelZ * -sinYaw;

      const isActivelySprinting =
        autoSprint &&
        crouchBlend < 0.25 &&
        !combatActiveNow &&
        !isDeepRiverSwimming;
      const weaponRaisedToAim = aimBlend >= ADS_FIRE_READY_THRESHOLD;
      const canFireWeaponNow =
        localHp > 0 &&
        !reloading &&
        !isActivelySprinting &&
        !isDeepRiverSwimming &&
        weaponRaisedToAim;
      crosshairFireBloom = Math.max(0, crosshairFireBloom - delta * 18);
      {
        const baseGap =
          activeSpec.weaponClass === 'lmg'
            ? 16
            : activeSpec.weaponClass === 'shotgun'
              ? 18
              : activeSpec.weaponClass === 'smg' || activeSpec.weaponClass === 'pistol'
                ? 10
                : 13;
        const aimMult = effectiveAiming ? 0.58 : 1;
        const stanceMult = proneBlend > 0.35 ? 0.62 : crouchBlend > 0.35 ? 0.78 : 1;
        const moveBonus = moveNorm * 8.5 + (isActivelySprinting ? 6 : 0);
        const computedSpreadPx = Math.round(
          THREE.MathUtils.clamp(
            (baseGap + moveBonus + crosshairFireBloom) * aimMult * stanceMult,
            5,
            38
          )
        );
        if (Math.abs(computedSpreadPx - lastCrosshairSpreadPx) >= 1) {
          lastCrosshairSpreadPx = computedSpreadPx;
          onCrosshairSpreadChangeRef.current?.(computedSpreadPx);
        }
      }
      const aimIsEngaged = effectiveAiming || aimBlend > 0.05;
      const aimAlpha =
        1 - Math.exp(-(aimIsEngaged ? 18.0 : 24.0) * Math.max(delta, 0.0001));
      const nextAimPitchPreview =
        Math.abs(targetPitch - currentPitch) >= 0.0005
          ? THREE.MathUtils.lerp(currentPitch, targetPitch, aimAlpha)
          : currentPitch;

      // Composed tactical FOV shift: baseline -> +7° wider during active sprint -> tighter adsFov when aiming
      sprintFovBlend = THREE.MathUtils.damp(
        sprintFovBlend,
        isActivelySprinting && horizontalSpeed > 3.6 ? 1 : 0,
        5.5,
        delta
      );
      const sprintAwareTpsFov = THREE.MathUtils.lerp(
        soldierTps.fov,
        soldierTps.fov + OTS_SPRINT_FOV_BOOST,
        sprintFovBlend
      );
      const targetFov = THREE.MathUtils.lerp(sprintAwareTpsFov, adsFov, aimBlend);
      cameraManager.applySmoothFov(camera, targetFov, targetNear, delta, 12);

      const rawLeanTarget: -1 | 0 | 1 =
        isActivelySprinting || isJumpAirborne || parachuteActive || localHp <= 0
          ? 0
          : ctrl.lean ?? 0;
      leanBlend = THREE.MathUtils.damp(leanBlend, rawLeanTarget, 12, delta);

      // Fast 1.1m chest-forward wall/barrier probe for Weapon Wall-Pullback IK (zero triangle raycast)
      const chestProbeY =
        playerPos.y - (crouchBlend * 0.42 + proneBlend * 1.15) - 0.36;
      _ikWallOrigin.set(playerPos.x, chestProbeY, playerPos.z);
      _ikWallDir.set(-sinYaw, 0, -cosYaw);
      const wallProbeHit =
        isGrounded && localHp > 0
          ? raycastWorldFast(
              _ikWallOrigin,
              _ikWallDir,
              0.1,
              WEAPON_WALL_PROBE_LEN_M,
              false,
              false,
              _ikWallHitTmp
            )
          : null;

      const footGroundSampler = (wx: number, wz: number, refY: number): number | null => {
        const surf = campEnv.spatialGrid.sampleWalkableSurface(
          wx,
          wz,
          refY,
          PLAYER_STEP_OFFSET_M,
          12
        );
        const terrY = driveableHeightAt(wx, wz);
        return Math.max(terrY, surf.y);
      };

      // 1. Update camera & PUBG Mobile directional soldierBodyYaw + playerRig transform FIRST
      // so soldier.update computes world right/forward axes and foot IK on the CURRENT frame (zero 1-frame rotation lag/jitter).
      if (freeOrbitActive) {
        currentYaw = targetYaw;
        currentPitch = targetPitch;
      } else {
        if (Math.abs(targetYaw - currentYaw) >= 0.0005) {
          currentYaw = THREE.MathUtils.lerp(currentYaw, targetYaw, aimAlpha);
        }
        if (Math.abs(targetPitch - currentPitch) >= 0.0005) {
          currentPitch = THREE.MathUtils.lerp(currentPitch, targetPitch, aimAlpha);
        }
      }

      if (combatActiveNow || Math.abs(leanBlend) > 0.12) {
        soldierBodyYaw = currentYaw;
      } else if (joyMag > 0.08) {
        const isGentleBackstep =
          !freeOrbitActive &&
          inputY < -0.1 &&
          inputY >= -0.5 &&
          joyMag <= 0.55 &&
          Math.abs(inputX) <= 0.38;
        const desiredBodyYaw = isGentleBackstep
          ? refYaw
          : refYaw - Math.atan2(inputX, inputY);
        soldierBodyYaw = lerpAngleRadians(
          soldierBodyYaw,
          desiredBodyYaw,
          1 - Math.exp(-9.5 * delta)
        );
      } else if (!freeOrbitActive) {
        soldierBodyYaw = lerpAngleRadians(
          soldierBodyYaw,
          currentYaw,
          1 - Math.exp(-8.5 * delta)
        );
      }

      playerRig.position.set(playerPos.x, playerPos.y, playerPos.z);
      playerRig.rotation.y = soldierBodyYaw;
      playerRig.updateMatrixWorld(true);

      // 2. Run skeletal AnimationMixer + Root Motion Lock + Full-Body IK + Lean post-mixer updates
      soldier.update({
        delta,
        elapsed,
        forwardVel,
        rightVel,
        yawRate,
        isGrounded,
        isSprinting: isActivelySprinting,
        crouchBlend,
        proneBlend,
        aimPitch: currentPitch,
        aimBlend,
        combatBlend: activeStance,
        leanRad: leanBlend * 0.314,
        reloadProgress,
        reloadDurationSec: reloadDurationSec || activeSpec.reloadDuration,
        isJumping: isJumpAirborne || parachuteActive,
        footGroundSampler,
        wallPullbackDistance: wallProbeHit ? wallProbeHit.distance : null,
        aimWorldTarget: aimBlend > 0.01 && hasFrameCrosshairTarget ? _frameCrosshairTarget : null,
        isAiming: effectiveAiming,
        floorY: floorHitY,
      });

      // Wall-safety probe along lateral peek offset so camera & torso never clip into wall geometry
      let leanWallScale = 1;
      if (Math.abs(leanBlend) > 0.02) {
        const leanSign = leanBlend >= 0 ? 1 : -1;
        _leanRayDir.set(Math.cos(currentYaw) * leanSign, 0, -Math.sin(currentYaw) * leanSign);
        _floorRayOrigin.set(playerPos.x, playerPos.y - 0.15, playerPos.z);
        for (let i = 0; i < nearFloorBoxes.length; i++) {
          const hitD = rayIntersectsSolidBox(_floorRayOrigin, _leanRayDir, 0.72, nearFloorBoxes[i]);
          if (hitD !== null) {
            leanWallScale = Math.min(leanWallScale, Math.max(0.18, (hitD - 0.24) / 0.48));
          }
        }
      }

      cameraRecoilPitch = THREE.MathUtils.damp(
        cameraRecoilPitch,
        0,
        THREE.MathUtils.lerp(14, 22, aimBlend),
        delta
      );
      cameraRecoilYaw = aimIsEngaged || freeOrbitActive
        ? 0
        : THREE.MathUtils.damp(cameraRecoilYaw, 0, 16, delta);
      weaponAimPivot.position.y = -0.37 * crouchBlend - 0.85 * proneBlend;
      weaponAimPivot.rotation.x = currentPitch;

      const yawOffset = Math.atan2(
        Math.sin(currentYaw - soldierBodyYaw),
        Math.cos(currentYaw - soldierBodyYaw)
      );
      const adsShakeScale = THREE.MathUtils.lerp(1.0, 0.45, aimBlend);
      cameraOrbitYaw.position.y = -0.37 * crouchBlend - 0.85 * proneBlend;
      cameraOrbitYaw.rotation.y = yawOffset + cameraRecoilYaw * adsShakeScale;
      cameraOrbitPitch.position.x = leanBlend * 0.42 * leanWallScale;
      cameraOrbitPitch.rotation.x = currentPitch + cameraRecoilPitch * adsShakeScale;
      camera.rotation.set(
        0,
        THREE.MathUtils.lerp(-0.022 * (1 - orbitCenterBlend), 0.0, aimBlend),
        -leanBlend * 0.122
      );

      camera.position.copy(_camDesiredLocal);
      playerRig.updateMatrixWorld(true);
      if (aimBlend < 0.55) {
        cameraOrbitPitch.getWorldPosition(_camOriginWorld);
        camera.getWorldPosition(_camDesiredWorld);
        _camRayDir.subVectors(_camDesiredWorld, _camOriginWorld);
        const desiredDist = _camRayDir.length();
        let targetDistScale = 1;
        if (desiredDist > 0.05) {
          _camRayDir.divideScalar(desiredDist);
          targetDistScale = computeFastCameraClipScale(
            _camOriginWorld,
            _camRayDir,
            desiredDist,
            campEnv.cameraBoxes,
            dynamicVehicleBoxes,
            campEnv.spatialGrid
          );
        }
        smoothCamDistScale =
          targetDistScale < smoothCamDistScale
            ? THREE.MathUtils.damp(smoothCamDistScale, targetDistScale, 28, delta)
            : THREE.MathUtils.damp(smoothCamDistScale, targetDistScale, 10, delta);
        camera.position.copy(_camDesiredLocal).multiplyScalar(smoothCamDistScale);
        camera.updateMatrixWorld();
        camera.getWorldPosition(_camDesiredWorld);
        const camFloorMin = driveableHeightAt(_camDesiredWorld.x, _camDesiredWorld.z) + 0.34;
        if (_camDesiredWorld.y < camFloorMin) {
          _camDesiredWorld.y = camFloorMin;
          cameraOrbitPitch.worldToLocal(_camDesiredWorld);
          camera.position.copy(_camDesiredWorld);
        }
      }
      camera.updateMatrixWorld();

      // Every-frame Fast OBB + Analytic Terrain Crosshair Raycast (zero mesh triangle traversal)
      _raycaster.far = EFFECTIVE_RANGE;
      _raycaster.setFromCamera(_centerNDC, camera);
      const frameClearance = hideKar98kScopeModel
        ? 0.55
        : Math.max(1.5, camera.position.z + 0.65);
      const fastFrameHit = raycastWorldFast(
        _raycaster.ray.origin,
        _raycaster.ray.direction,
        frameClearance,
        EFFECTIVE_RANGE,
        true,
        true,
        _frameCrosshairTarget
      );
      hasFrameWorldHit = Boolean(fastFrameHit);
      frameWorldHitDist = fastFrameHit ? fastFrameHit.distance : Infinity;
      let frameClosestDist = frameWorldHitDist;
      if (!fastFrameHit) {
        _frameCrosshairTarget
          .copy(_raycaster.ray.origin)
          .addScaledVector(_raycaster.ray.direction, 100);
      }
      hasFrameCrosshairTarget = true;
      if (inMultiplayerCombat && remoteActors.size > 0) {
        const actorRayMax = frameClosestDist < Infinity ? frameClosestDist : 100;
        remoteActors.forEach((actor) => {
          if (
            actor.state.hp <= 0 ||
            actor.state.vehicleKind !== 'none' ||
            isAlliedRemoteActor(actor)
          ) {
            return;
          }
          const segHit = evaluateSoldierSegmentHit(
            _raycaster.ray.origin.x,
            _raycaster.ray.origin.y,
            _raycaster.ray.origin.z,
            _raycaster.ray.direction.x,
            _raycaster.ray.direction.y,
            _raycaster.ray.direction.z,
            Math.min(actorRayMax, frameClosestDist),
            actor.pos.x,
            actor.pos.y,
            actor.pos.z,
            actor.state.crouching,
            normalizePlayerStance(actor.state.stance, actor.state.crouching, actor.state.prone)
          );
          if (
            segHit &&
            segHit.distance >= frameClearance &&
            segHit.distance < frameClosestDist
          ) {
            frameClosestDist = segHit.distance;
            _frameCrosshairTarget
              .copy(_raycaster.ray.origin)
              .addScaledVector(_raycaster.ray.direction, segHit.distance);
          }
        });
      }

      weapons.update(
        delta,
        elapsed,
        moveNorm,
        isGrounded,
        isActivelySprinting,
        activeStance,
        reloadProgress,
        soldier.getStridePhase(),
        false,
        reloadRoundsToLoad,
        floorHitY
      );
      const currWeaponVisualRev = weapons.getVisualRevision();
      if (currWeaponVisualRev !== lastWeaponVisualRevision) {
        lastWeaponVisualRevision = currWeaponVisualRev;
        soldier.updateWeaponGripOffset(
          weapons.getRightGripLocalOffset(_rightGripOffsetTmp),
          weapons.getLeftGripLocalOffset(_leftGripOffsetTmp),
          activeWeapon
        );
      }
      soldier.solveArmsIK(
        weapons.rightGripTarget,
        weapons.leftGripTarget,
        weapons.getLeftGripMode(),
        activeWeapon,
        _frameCrosshairTarget,
        weapons.muzzlePoint,
        weapons.getReloadPose()
      );
      playerRig.updateMatrixWorld(true);

      // JOKR / FGM-148 Javelin Fast OBB Thermal Lock-On (zero terrain/building triangle raycast)
      if (jokrScopeActiveNow) {
        jokrScopeWasActive = true;
        camera.updateMatrixWorld();

        _raycaster.far = 680;
        _raycaster.setFromCamera(_centerNDC, camera);
        const jokrFastHit = raycastWorldFast(
          _raycaster.ray.origin,
          _raycaster.ray.direction,
          0.8,
          680,
          true,
          false,
          _jokrHitPoint
        );

        let soldierHitDist = Infinity;
        const rayMax = jokrFastHit ? jokrFastHit.distance : 680;
        remoteActors.forEach((actor) => {
          if (actor.state.hp <= 0 || actor.state.vehicleKind !== 'none') return;
          const segHit = evaluateSoldierSegmentHit(
            _raycaster.ray.origin.x,
            _raycaster.ray.origin.y,
            _raycaster.ray.origin.z,
            _raycaster.ray.direction.x,
            _raycaster.ray.direction.y,
            _raycaster.ray.direction.z,
            Math.min(rayMax, soldierHitDist),
            actor.pos.x,
            actor.pos.y,
            actor.pos.z,
            actor.state.crouching,
            normalizePlayerStance(actor.state.stance, actor.state.crouching, actor.state.prone)
          );
          if (segHit && segHit.distance >= 0.8 && segHit.distance < soldierHitDist) {
            soldierHitDist = segHit.distance;
          }
        });
        const soldierBlocking = soldierHitDist <= rayMax;

        let hitTarget: JokrLockCandidate | null = null;
        if (!soldierBlocking && jokrFastHit?.jokrTarget) {
          const candidate = jokrFastHit.jokrTarget;
          const alive =
            candidate.kind === 'ac130'
              ? ac130Airborne.root.visible &&
                (ac130Mode === 'orbit' || ac130Mode === 'ai_support')
              : candidate.kind === 'ground'
                ? !localVehicleDestroyed[candidate.index] &&
                  !ballistics.isTargetSmoked(
                    `ground:${candidate.index}`,
                    _jokrHitPoint
                  )
                : !localAircraftDestroyed[candidate.index];
          if (alive) {
            hitTarget = candidate;
          }
        }

        let tooCloseLabel = '';
        if (hitTarget && jokrFastHit) {
          jokrDistM = jokrFastHit.distance;
          if (jokrDistM < 15) {
            tooCloseLabel = hitTarget.label;
            jokrLockTarget = null;
            jokrLockTimer = 0;
            jokrLocked = false;
            jokrBeepAccum = 0;
            jokrStatus = 'too_close';
            audio.updateJokrLockTone(false);
          } else {
            const sameTarget =
              jokrLockTarget &&
              jokrLockTarget.kind === hitTarget.kind &&
              jokrLockTarget.index === hitTarget.index;
            if (!sameTarget) {
              jokrLockTarget = { ...hitTarget };
              jokrLockTimer = 0;
              jokrLocked = false;
              jokrBeepAccum = 0.28;
            }
            jokrLockTimer = Math.min(2.0, jokrLockTimer + delta);
            if (jokrLockTimer >= 2.0) {
              jokrLocked = true;
              jokrStatus = 'locked';
              audio.updateJokrLockTone(true);
            } else {
              jokrLocked = false;
              jokrStatus = 'locking';
              audio.updateJokrLockTone(false);
              jokrBeepAccum += delta;
              if (jokrBeepAccum >= 0.28) {
                jokrBeepAccum = 0;
                audio.unlock();
                audio.playJokrLockBeep();
              }
            }
          }
        } else {
          jokrDistM = soldierBlocking
            ? Math.min(600, soldierHitDist)
            : jokrFastHit
              ? Math.min(600, jokrFastHit.distance)
              : 0;
          jokrLockTarget = null;
          jokrLockTimer = 0;
          jokrLocked = false;
          jokrBeepAccum = 0;
          jokrStatus = 'idle';
          audio.updateJokrLockTone(false);
        }

        jokrHudEmitTimer += delta;
        if (jokrStatus !== prevJokrEmittedStatus || jokrHudEmitTimer >= 0.05) {
          jokrHudEmitTimer = 0;
          prevJokrEmittedStatus = jokrStatus;
          onJokrHudUpdateRef.current?.({
            scopeActive: true,
            status: jokrStatus,
            distanceM: jokrDistM,
            lockProgress: Math.min(1, jokrLockTimer / 2.0),
            targetLabel:
              jokrLockTarget?.label ??
              (jokrStatus === 'too_close' ? tooCloseLabel : ''),
          });
        }
      } else if (jokrScopeWasActive) {
        resetJokrLockState(true);
      }

      // Firing Logic: strict gate prevents firing until soldier has raised the weapon into aiming stance
      fireCooldown = Math.max(0, fireCooldown - delta);
      const wantsToFire = Boolean(ctrl.firing || autoFireEngaged || ctrl.fireTapQueued);
      ctrl.fireTapQueued = false;
      const effectiveWantsToFire = wantsToFire || pendingRaiseShot;
      const firedPendingRaiseShot = pendingRaiseShot && weaponRaisedToAim;
      const triggerAllowed =
        activeSpec.fireMode === 'auto'
          ? effectiveWantsToFire
          : (effectiveWantsToFire && !prevWantsToFire) || firedPendingRaiseShot;

      if (!wantsToFire || ctrl.aiming) {
        scopeAimNoticeShownForHold = false;
      } else if (
        isScopeWeapon &&
        !scopeAimNoticeShownForHold &&
        !reloading &&
        localHp > 0 &&
        !isDeepRiverSwimming
      ) {
        scopeAimNoticeShownForHold = true;
        onMpNoticeRef.current?.('ارفع السلاح للتصويب أولاً قبل الإطلاق');
      }

      if (!effectiveWantsToFire) {
        prevWantsToFire = false;
      } else if (weaponRaisedToAim) {
        prevWantsToFire = true;
      }

      const isAutoWeapon = activeSpec.fireMode === 'auto';
      const autoSoundVariant =
        activeSpec.weaponClass === 'lmg'
          ? 'mg42'
          : activeSpec.weaponClass === 'ar' || activeSpec.weaponClass === 'dmr'
            ? 'm1garand'
            : 'thompson';
      if (
        isAutoWeapon &&
        effectiveWantsToFire &&
        canFireWeaponNow &&
        ammoByWeapon[activeWeapon] > 0
      ) {
        audio.unlock();
        audio.startAutoGunfire(autoSoundVariant);
      } else {
        audio.stopAutoGunfire('thompson');
        audio.stopAutoGunfire('m1garand');
        audio.stopAutoGunfire('mg42');
      }

      if (triggerAllowed && canFireWeaponNow && fireCooldown <= 0) {
        pendingRaiseShot = false;
        pendingRaiseShotTimer = 0;
        // JOKR / Javelin hard lock-on safety gate: CANNOT fire unless target is LOCKED (red box)
        if (activeWeapon === 'jokr' && (!jokrLocked || !jokrLockTarget)) {
          onMpNoticeRef.current?.('انتظر اكتمال القفل الأحمر (LOCKED) داخل المنظار الحراري قبل الإطلاق');
        } else {
        const curAmmo = ammoByWeapon[activeWeapon];
        if (curAmmo > 0) {
          audio.unlock();
          const savedJokrTarget =
            activeWeapon === 'jokr' && jokrLockTarget ? { ...jokrLockTarget } : null;
          if (savedJokrTarget) {
            // Immediately exit thermal scope & silence continuous tone on JOKR launch
            ctrl.aiming = false;
            aimBlend = 0;
            wasAimActiveUi = false;
            resetJokrLockState(true);
            onAimActiveChangeRef.current?.(false);
            onJokrScopeExitRef.current?.();
          }
          const nextAmmo = curAmmo - 1;
          ammoByWeapon[activeWeapon] = nextAmmo;
          fireCooldown =
            soldier.isGlbReady() && activeSpec.weaponClass === 'ar'
              ? FN_SCAR_FIRE_INTERVAL_SEC
              : activeSpec.fireInterval;
          const isLastRound = nextAmmo === 0;

          weapons.triggerShotVisuals(isLastRound);
          soldier.triggerRecoil();
          crosshairFireBloom = Math.min(
            16,
            crosshairFireBloom +
              (activeSpec.weaponClass === 'lmg'
                ? 2.4
                : activeSpec.weaponClass === 'shotgun'
                  ? 4.5
                  : 3.0)
          );
          // Camera recoil + procedural spring-damper shoulder/weapon kick
          const camPitchKick =
            activeSpec.weaponClass === 'sniper'
              ? 0.036
              : activeSpec.weaponClass === 'launcher'
                ? 0.042
                : activeSpec.weaponClass === 'shotgun'
                  ? 0.028
                  : activeSpec.weaponClass === 'lmg' ||
                      activeSpec.weaponClass === 'ar' ||
                      activeSpec.weaponClass === 'dmr'
                    ? 0.011
                    : 0.008;
          targetPitch = THREE.MathUtils.clamp(
            targetPitch + camPitchKick * 0.45,
            -1.24,
            1.24
          );
          cameraRecoilPitch = Math.min(0.065, cameraRecoilPitch + camPitchKick);
          cameraRecoilYaw = aimIsEngaged
            ? 0
            : THREE.MathUtils.clamp(
                cameraRecoilYaw + (Math.random() - 0.5) * camPitchKick * 0.55,
                -0.025,
                0.025
              );
          audio.playUnifiedGunshot(activeWeapon, {
            isLastRound,
            isIndoors: isIndoorsNow,
          });

          if (!soldier.getMuzzleWorldPosition(_muzzleWorld)) {
            weapons.muzzlePoint.getWorldPosition(_muzzleWorld);
          }
          triggerMuzzleFlashLight(_muzzleWorld, activeSpec.weaponClass === 'launcher');
          weapons.ejectionPoint.getWorldPosition(_ejectWorld);
          if (activeWeapon !== 'bazooka' && activeWeapon !== 'at4' && activeWeapon !== 'jokr') {
            barrelHeat = Math.min(1, barrelHeat + 0.28);
            if (barrelHeat > 0.36 && !hideKar98kScopeModel) {
              ballistics.spawnBarrelSmoke(_muzzleWorld);
            }
          }
          if (inMultiplayerCombat) {
            const wpnSoundType: SpatialSoundType =
              activeSpec.weaponClass === 'shotgun'
                ? 'gun_shotgun'
                : activeSpec.weaponClass === 'pistol'
                  ? 'gun_pistol'
                  : activeSpec.weaponClass === 'sniper'
                    ? 'gun_sniper'
                    : activeSpec.weaponClass === 'lmg'
                      ? 'gun_mg42'
                      : activeSpec.weaponClass === 'smg'
                        ? 'gun_smg'
                        : activeSpec.weaponClass === 'ar' ||
                            activeSpec.weaponClass === 'dmr'
                          ? 'gun_m1garand'
                          : activeWeapon === 'jokr'
                            ? 'rocket_jokr'
                            : 'rocket_bazooka';
            if (activeWeapon !== 'jokr' || savedJokrTarget) {
              roomSessionRef.current?.emitSoundEvent(
                wpnSoundType,
                _muzzleWorld.x,
                _muzzleWorld.y,
                _muzzleWorld.z
              );
            }
          }

          // Reuse this frame's already-computed camera crosshair raycast target (eliminates duplicate world raycast on fire)
          _aimTarget.copy(_frameCrosshairTarget);

          computeShotDirection(_muzzleWorld, _aimTarget, _bulletDir);

          camera.getWorldQuaternion(_camQuat);
          _right.set(1, 0, 0).applyQuaternion(_camQuat);
          _up.set(0, 1, 0).applyQuaternion(_camQuat);

          if (activeWeapon === 'jokr' && savedJokrTarget) {
            const getLiveTargetRoof = (): THREE.Vector3 | null => {
              if (savedJokrTarget.kind === 'ac130') {
                if (!ac130Airborne.root.visible || ac130Mode === 'downed') return null;
                return _jokrTargetWorld.copy(ac130Airborne.position);
              }
              if (savedJokrTarget.kind === 'ground') {
                if (localVehicleDestroyed[savedJokrTarget.index]) return null;
                const gv = campEnv.groundVehicles[savedJokrTarget.index];
                return _jokrTargetWorld.set(
                  gv.position.x,
                  gv.position.y + 1.85,
                  gv.position.z
                );
              }
              if (localAircraftDestroyed[savedJokrTarget.index]) return null;
              const ac = campEnv.aircrafts[savedJokrTarget.index];
              return _jokrTargetWorld.set(
                ac.position.x,
                ac.position.y + 1.65,
                ac.position.z
              );
            };
            const liveInit = getLiveTargetRoof();
            _jokrInitPosTmp.copy(liveInit ?? _aimTarget);
            const jokrTargetKey = `${savedJokrTarget.kind}:${savedJokrTarget.index}`;
            ballistics.spawnJokrMissile(
              _muzzleWorld,
              _bulletDir,
              _jokrInitPosTmp,
              getLiveTargetRoof,
              () => {
                if (savedJokrTarget.kind === 'ac130') {
                  triggerAc130MissileHit(false);
                } else {
                  triggerVehicleDestruction(
                    savedJokrTarget.kind,
                    savedJokrTarget.index,
                    false
                  );
                }
              },
              false,
              jokrTargetKey
            );
            if (inMultiplayerCombat) {
              roomSessionRef.current?.emitCombatEvent({
                kind: 'rocket',
                weaponId: 'jokr',
                ox: _muzzleWorld.x,
                oy: _muzzleWorld.y,
                oz: _muzzleWorld.z,
                dx: _bulletDir.x,
                dy: _bulletDir.y,
                dz: _bulletDir.z,
                carrierSpeed: 55,
                targetKind: savedJokrTarget.kind,
                targetIndex: savedJokrTarget.index,
              });
            }
          } else if (activeWeapon === 'bazooka' || activeWeapon === 'at4') {
            ballistics.spawnRocket(_muzzleWorld, _bulletDir, 55);
            if (inMultiplayerCombat) {
              roomSessionRef.current?.emitCombatEvent({
                kind: 'rocket',
                weaponId: activeWeapon,
                ox: _muzzleWorld.x,
                oy: _muzzleWorld.y,
                oz: _muzzleWorld.z,
                dx: _bulletDir.x,
                dy: _bulletDir.y,
                dz: _bulletDir.z,
                carrierSpeed: 55,
              });
            }
          } else {
            const pellets = Math.max(1, activeSpec.pellets ?? 1);
            const spreadRad = activeSpec.spreadRad ?? 0;
            const maxRange = hasFrameWorldHit ? frameWorldHitDist : EFFECTIVE_RANGE;
            const session = inMultiplayerCombat ? roomSessionRef.current : null;

            let bestBotHit: { botId: string; distance: number; zone: HitZone } | null = null;
            let bestMpHit: { playerId: string; distance: number; zone: HitZone } | null = null;

            for (let p = 0; p < pellets; p++) {
              _pelletDirTmp.copy(_bulletDir);
              if (spreadRad > 0) {
                const ang = Math.random() * Math.PI * 2;
                const rad = Math.sqrt(Math.random()) * spreadRad;
                _pelletDirTmp
                  .addScaledVector(_right, Math.cos(ang) * rad)
                  .addScaledVector(_up, Math.sin(ang) * rad)
                  .normalize();
              }

              ballistics.spawnBullet(
                _muzzleWorld,
                _pelletDirTmp,
                _ejectWorld,
                _right,
                _up,
                false,
                soldier.isGlbReady(),
                spreadRad <= 0
              );

              if (p === 0) {
                triggerHaptic('shot', mobileSettingsRef.current.hapticsEnabled);
              }

              if (session) {
                session.emitCombatEvent({
                  kind: 'bullet',
                  weaponId: activeWeapon,
                  ox: _muzzleWorld.x,
                  oy: _muzzleWorld.y,
                  oz: _muzzleWorld.z,
                  dx: _pelletDirTmp.x,
                  dy: _pelletDirTmp.y,
                  dz: _pelletDirTmp.z,
                });
              }

              const botHit = aiBotSystem.raycastHit(
                _muzzleWorld.x,
                _muzzleWorld.y,
                _muzzleWorld.z,
                _pelletDirTmp.x,
                _pelletDirTmp.y,
                _pelletDirTmp.z,
                maxRange
              );

              let mpPelletDist = maxRange;
              let mpPelletId: string | null = null;
              let mpPelletZone: HitZone | null = null;
              if (session) {
                remoteActors.forEach((actor) => {
                  if (
                    actor.state.hp <= 0 ||
                    actor.state.vehicleKind !== 'none' ||
                    isAlliedRemoteActor(actor)
                  ) {
                    return;
                  }
                  const segHit = evaluateSoldierSegmentHit(
                    _muzzleWorld.x,
                    _muzzleWorld.y,
                    _muzzleWorld.z,
                    _pelletDirTmp.x,
                    _pelletDirTmp.y,
                    _pelletDirTmp.z,
                    mpPelletDist,
                    actor.pos.x,
                    actor.pos.y,
                    actor.pos.z,
                    actor.state.crouching,
                    normalizePlayerStance(actor.state.stance, actor.state.crouching, actor.state.prone)
                  );
                  if (segHit && segHit.distance < mpPelletDist) {
                    mpPelletDist = segHit.distance;
                    mpPelletId = actor.id;
                    mpPelletZone = segHit.zone;
                  }
                });
              }

              if (botHit && (!mpPelletId || botHit.distance <= mpPelletDist)) {
                const botHitDmg = computeSoldierHitDamage(activeWeapon, botHit.zone);
                aiBotSystem.applyDamage(botHit.botId, botHitDmg, botHit.zone);
                if (!bestBotHit || botHit.distance < bestBotHit.distance) {
                  bestBotHit = botHit;
                }
              } else if (mpPelletId && mpPelletZone && session) {
                const hitDmg = computeSoldierHitDamage(activeWeapon, mpPelletZone);
                session.emitPlayerHit(
                  mpPelletId,
                  hitDmg,
                  mpPelletZone,
                  localPlayerNameRef.current,
                  activeWeapon
                );
                if (!bestMpHit || mpPelletDist < bestMpHit.distance) {
                  bestMpHit = {
                    playerId: mpPelletId,
                    distance: mpPelletDist,
                    zone: mpPelletZone,
                  };
                }
              }
            }

            const confirmZone = bestBotHit?.zone ?? bestMpHit?.zone ?? null;
            if (confirmZone) {
              lastHitZone = confirmZone;
              hitMarkerNonce += 1;
              if (confirmZone === 'head') {
                audio.playHeadshotKill();
              } else {
                audio.playBodyHitConfirm(confirmZone === 'limbs');
              }
              emitHealthHudSnapshot();
            }
          }

          if (nextAmmo <= 0) {
            audio.stopAutoGunfire('thompson');
            audio.stopAutoGunfire('m1garand');
            audio.stopAutoGunfire('mg42');
            startReload();
          } else {
            notifyWeaponHud();
          }
        } else {
          audio.stopAutoGunfire('thompson');
          audio.stopAutoGunfire('m1garand');
          audio.stopAutoGunfire('mg42');
          startReload();
        }
        }
      }

      if (effectsReady) {
        trainingTargets.update(delta, elapsed);

        const envState = campEnv.update(
          elapsed,
          playerPos.x,
          playerPos.z,
          horizontalSpeed,
          nightFactor,
          delta,
          camera.position.x,
          camera.position.z
        );
        lastWindStrength = envState.windStrength;
        updateVehicleGroundEffects(delta);
        surfaceEffects.update(delta);
        debrisPhysics.update(delta);
        vehicleExplosions.update(delta, lastWindStrength);

        barrelHeat = Math.max(0, barrelHeat - delta * 0.42);
        if (barrelHeat > 0.30 && !hideKar98kScopeModel && localHp > 0) {
          barrelSmokeTimer -= delta;
          if (barrelSmokeTimer <= 0) {
            barrelSmokeTimer = THREE.MathUtils.lerp(0.12, 0.045, barrelHeat);
            if (!soldier.getMuzzleWorldPosition(_muzzleWorld)) {
              weapons.muzzlePoint.getWorldPosition(_muzzleWorld);
            }
            ballistics.spawnBarrelSmoke(_muzzleWorld);
          }
        } else {
          barrelSmokeTimer = 0;
        }

        camera.updateMatrixWorld();
        camera.getWorldPosition(_camAudioWorld);
        ballistics.update(
          delta,
          lastWindStrength,
          handleProjectileImpact,
          (xp, isBullseye) => {
            audio.playTargetHit(isBullseye);
            lastHitZone = isBullseye ? 'head' : 'torso';
            hitMarkerNonce += 1;
            emitHealthHudSnapshot();
            onTargetHitRef.current?.(xp, isBullseye);
          },
          dynamicVehicleBoxes,
          handleProjectileExplosion,
          _camAudioWorld,
          triggerBulletWhizBy,
          handleAc130ShellWhistle
        );

        const isMovingOnFoot = isGrounded && horizontalSpeed > 0.35;
        const onWaterSurface =
          playerPos.y < RIVER_WATER_SURFACE_Y + 0.14 &&
          Math.abs(playerPos.z) <= 18.0 &&
          citySurface.surfaceKind === null;
        const onAsphaltSurface =
          isPavedAirfieldPoint(playerPos.x, playerPos.z) ||
          isCityAsphaltRoad(playerPos.x, playerPos.z);
        const onConcreteSurface =
          citySurface.surfaceKind !== null || floorHitY > terrainY + 0.18;
        const inUrbanCanyonNow =
          Math.abs(playerPos.x) <= 220 &&
          Math.abs(playerPos.z) <= 290 &&
          Math.abs(playerPos.z) >= 24;
        audio.setEnvironmentAcoustic(isIndoorsNow, inUrbanCanyonNow);
        audio.update({
          delta,
          isMoving: isMovingOnFoot,
          grounded: isGrounded,
          isSprinting: isActivelySprinting,
          crouchBlend,
          justLanded,
          surface: onWaterSurface
            ? 'water'
            : onConcreteSurface
              ? 'concrete'
              : onAsphaltSurface
                ? 'asphalt'
                : 'sand',
        });

        const lowHpFraction = localHp / Math.max(1, SOLDIER_MAX_HP);
        if (localHp > 0 && lowHpFraction < 0.30 && !inMenu && !inLobby) {
          const severity = THREE.MathUtils.clamp((0.30 - lowHpFraction) / 0.30, 0.15, 1);
          audio.updateLowHealthHeartbeat(true, severity);
          prevHealthHeartbeatActive = true;
        } else if (prevHealthHeartbeatActive) {
          audio.updateLowHealthHeartbeat(false);
          prevHealthHeartbeatActive = false;
        }
      }

      hudTimer += delta;
      if (hudTimer > 0.14) {
        hudTimer = 0;
        const deg =
          ((Math.round((-currentYaw * 180) / Math.PI) % 360) + 360) % 360;
        const inside =
          Math.abs(playerPos.x) <= CITY_HALF_EXTENT &&
          Math.abs(playerPos.z) <= CITY_HALF_EXTENT;
        ctrl.headingDeg = deg;
        ctrl.insideCamp = inside;
        emitHudSnapshotIfChanged(deg, inside, playerPos.x, playerPos.z, currentYaw);
        const staminaStep = Math.max(0, Math.min(50, Math.round(soldierStamina * 50)));
        if (staminaStep !== lastStaminaStep) {
          lastStaminaStep = staminaStep;
          onStaminaChangeRef.current?.(staminaStep / 50);
        }
        emitHealthHudSnapshot();
        if (dronePhase === 'idle') {
          const radarSpots: SpottedEnemyBlip[] = [];
          const nowMs = performance.now();
          const botSnaps = aiBotSystem.getSnapshots();
          for (let bi = 0; bi < botSnaps.length; bi++) {
            const b = botSnaps[bi];
            if (!b.alive) continue;
            if (Math.hypot(b.x - playerPos.x, b.z - playerPos.z) <= 105) {
              radarSpots.push({ id: b.id, x: b.x, z: b.z });
            }
          }
          if (screenModeRef.current === 'multiplayer-combat') {
            remoteActors.forEach((actor) => {
              if (actor.state.hp <= 0 || isAlliedRemoteActor(actor)) return;
              const dist = Math.hypot(actor.pos.x - playerPos.x, actor.pos.z - playerPos.z);
              const shotAt = lastEnemyShotAt.get(actor.id) ?? 0;
              if (dist <= 75 || nowMs - shotAt <= 3500) {
                radarSpots.push({ id: actor.id, x: actor.pos.x, z: actor.pos.z });
              }
            });
          }
          let spotsSig = '';
          for (let si = 0; si < radarSpots.length; si++) {
            const sp = radarSpots[si];
            spotsSig += `${sp.id}:${Math.round(sp.x)},${Math.round(sp.z)}|`;
          }
          if (spotsSig !== lastRadarSpotsSig) {
            lastRadarSpotsSig = spotsSig;
            onSpottedEnemiesChangeRef.current?.(radarSpots);
          }
        }
        if (reloading) {
          notifyWeaponHud();
        }
      }

      try {
        pushLocalSyncToRoom();
      } catch {
        // Ignore transient sync failure
      }

      updateAiBotsTick(delta);
      updateGroundOutOfBounds(delta);

      // Keep sniper scope glass completely free of weapon tube or arm geometry
      soldier.root.visible = !hideKar98kScopeModel;
      weapons.root.visible = !hideKar98kScopeModel;

      renderSceneClean(delta);
      updateCaptureScreenMarkers(delta);
      } catch (err) {
        console.error('[CampViewport tick error]', err);
      } finally {
        scheduleNextFrame();
      }
    };

    const remainingLoadMs = Math.max(0, 220 - (performance.now() - loadStartedAt));
    startLoopTimerId = window.setTimeout(() => {
      if (disposed) return;
      lastClockMs = performance.now();
      tick();

      // Defer audio graph creation and physics/surface effects 1 second after frames stabilize
      effectsTimerId = window.setTimeout(() => {
        if (disposed) return;
        effectsReady = true;
        effectsReadyRef.current = true;
        audio.setEnabled(soundRef.current);
        audio.setMasterVolume(volumeRef.current);
      }, 1000);
    }, remainingLoadMs);

    const testWindow = window as unknown as {
      __GAME_TEST__?: {
        getState: () => {
          mode: 'soldier' | 'vehicle' | 'aircraft';
          vehicleKind: string | null;
          x: number;
          y: number;
          z: number;
          yaw: number;
          speed: number;
          steerAngle: number;
          cameraMode: string;
        };
        getSystemDebug: () => {
          skyRadius: number;
          cameraFar: number;
          skyDomePos: [number, number, number];
          cameraWorldPos: [number, number, number];
          fogColorHex: string | null;
          horizonColorHex: string;
          midSkyColorHex: string;
          zenithColorHex: string;
          skyDepthWrite: boolean;
          skySide: number;
          skyCount: number;
          audio: ReturnType<FootstepAudio['getAudioDebugState']>;
        };
        enterVehicleByKind: (kind: string, cam?: 'driver' | 'chase') => boolean;
        warpVehicle: (x: number, z: number, yawVal: number) => boolean;
        exitVehicle: () => void;
      };
    };

    testWindow.__GAME_TEST__ = {
      getState: () => {
        if (activeVehicle) {
          return {
            mode: 'vehicle',
            vehicleKind: activeVehicle.kind,
            x: activeVehicle.position.x,
            y: activeVehicle.position.y,
            z: activeVehicle.position.z,
            yaw: activeVehicle.yaw,
            speed: activeVehicle.speed,
            steerAngle: activeVehicle.steerAngle,
            cameraMode: jeepCameraMode,
          };
        }
        if (activeAircraft) {
          return {
            mode: 'aircraft',
            vehicleKind: 'f16',
            x: activeAircraft.position.x,
            y: activeAircraft.position.y,
            z: activeAircraft.position.z,
            yaw: activeAircraft.yaw,
            speed: activeAircraft.speed,
            steerAngle: 0,
            cameraMode: 'chase',
          };
        }
        return {
          mode: 'soldier',
          vehicleKind: null,
          x: playerPos.x,
          y: playerPos.y,
          z: playerPos.z,
          yaw: currentYaw,
          speed: Math.hypot(velocityX, velocityZ),
          steerAngle: 0,
          cameraMode: 'soldier',
        };
      },
      getSystemDebug: () => {
        camera.getWorldPosition(_camDesiredWorld);
        let skyCount = 0;
        scene.traverse((obj) => {
          if (
            obj instanceof THREE.Mesh &&
            obj.geometry instanceof THREE.SphereGeometry &&
            obj.material instanceof THREE.ShaderMaterial
          ) {
            skyCount += 1;
          }
        });
        return {
          skyRadius: SKY_DOME_RADIUS_M,
          cameraFar: camera.far,
          skyDomePos: [skyDome.position.x, skyDome.position.y, skyDome.position.z],
          cameraWorldPos: [_camDesiredWorld.x, _camDesiredWorld.y, _camDesiredWorld.z],
          fogColorHex:
            scene.fog instanceof THREE.FogExp2
              ? `#${scene.fog.color.getHexString()}`
              : null,
          horizonColorHex: `#${skyUniforms.uHorizonCol.value.getHexString()}`,
          midSkyColorHex: `#${skyUniforms.uMidSkyCol.value.getHexString()}`,
          zenithColorHex: `#${skyUniforms.uZenithCol.value.getHexString()}`,
          skyDepthWrite: skyMat.depthWrite,
          skySide: skyMat.side,
          skyCount,
          audio: audio.getAudioDebugState(),
        };
      },
      enterVehicleByKind: (kind: string, cam: 'driver' | 'chase' = 'chase') => {
        const target = campEnv.groundVehicles.find((gv) => gv.kind === kind && gv.root.visible);
        if (!target) return false;
        activeVehicle = target;
        jeepCameraMode = cam;
        tankThermal = false;
        setFlirThermalVision(false);
        jeepAimYawOffset = 0;
        jeepAimPitch = 0.02;
        playerRig.visible = false;
        controlsRef.current.jeepThrottle = 0;
        controlsRef.current.jeepBrake = 0;
        controlsRef.current.jeepSteer = 0;
        emitJeepHud();
        return true;
      },
      warpVehicle: (x: number, z: number, yawVal: number) => {
        if (!activeVehicle) return false;
        if (activeVehicle.setPose) {
          activeVehicle.setPose(x, z, yawVal);
        } else {
          activeVehicle.position.set(x, driveableHeightAt(x, z) + 0.03, z);
          activeVehicle.stopImmediately();
        }
        return true;
      },
      exitVehicle: () => {
        if (activeVehicle) {
          controlsRef.current.jeepEnterExitRequested = true;
        }
      },
    };

    teardownScene = () => {
      delete testWindow.__GAME_TEST__;
      canvasEl.removeEventListener('pointerdown', handleLookDown);
      canvasEl.removeEventListener('pointermove', handleLookMove);
      canvasEl.removeEventListener('pointerup', handleLookUp);
      canvasEl.removeEventListener('pointercancel', handleLookUp);
      canvasEl.removeEventListener('touchstart', handleTouchLookStart);
      canvasEl.removeEventListener('touchmove', handleTouchLookMove);
      canvasEl.removeEventListener('touchend', handleTouchLookEnd);
      canvasEl.removeEventListener('touchcancel', handleTouchLookEnd);
      canvasEl.removeEventListener('webglcontextlost', onContextLost);
      canvasEl.removeEventListener('webglcontextrestored', onContextRestored);
      window.removeEventListener('touchstart', unlockAudioOnFirstGesture, {
        capture: true,
      });
      window.removeEventListener('pointerdown', unlockAudioOnFirstGesture, {
        capture: true,
      });
      window.removeEventListener('blur', clearTouchLookInput);
      document.removeEventListener('visibilitychange', onVisibilityBlur);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      document.removeEventListener('fullscreenchange', handleResize);
      document.removeEventListener('webkitfullscreenchange', handleResize);
      window.visualViewport?.removeEventListener('resize', handleResize);

      setFlirThermalVision(false);
      for (let i = 0; i < divingDrones.length; i++) {
        scene.remove(divingDrones[i].mesh.root);
        divingDrones[i].mesh.dispose();
      }
      divingDrones.length = 0;
      remoteDronesMap.forEach((rd) => {
        scene.remove(rd.mesh.root);
        rd.mesh.dispose();
      });
      remoteDronesMap.clear();
      remoteActors.forEach((actor) => {
        scene.remove(actor.rig);
        actor.weapons.dispose();
        actor.soldier.dispose();
      });
      remoteActors.clear();
      audio.dispose();
      scene.remove(weapons.worldFxGroup);
      weapons.dispose();
      soldier.dispose();
      surfaceEffects.dispose();
      chuteCanopyGeo.dispose();
      chuteCanopyMat.dispose();
      riserLineGeo.dispose();
      riserMat.dispose();
      trainingTargets.dispose();
      ballistics.dispose();
      debrisPhysics.dispose();
      vehicleExplosions.dispose();
      aiBotSystem.dispose();
      aiBotSystemRef.current = null;
      campEnv.dispose();
      capRingGeo.dispose();
      capFillGeo.dispose();
      capPedestalGeo.dispose();
      capPoleGeo.dispose();
      capOrbGeo.dispose();
      capPoleMat.dispose();
      Object.values(capBeaconEntries).forEach((entry) => {
        entry.ringMat.dispose();
        entry.fillMat.dispose();
        entry.orbMat.dispose();
        entry.flagMat.dispose();
        entry.flagGeo.dispose();
      });
      ac130Airborne.dispose();
      irStrobeGeo.dispose();
      irStrobeMat.dispose();
      flyingDrone.dispose();
      skyGeo.dispose();
      skyMat.dispose();
      terrain.geometry.dispose();
      (terrain.material as THREE.Material).dispose();
      textures.dispose();
      envRenderTarget.dispose();
      cinematicPipeline.dispose();
      if (cinematicPipelineRef.current === cinematicPipeline) {
        cinematicPipelineRef.current = null;
      }
      scene.remove(muzzleFlashLight);
      muzzleFlashLight.dispose();
      renderer.dispose();
      if (canvasEl.parentNode === container) {
        container.removeChild(canvasEl);
      }
    };
      } catch (err) {
        console.error('[CampViewport init error]', err);
        onLoadProgressRef.current?.(100);
        onLoadingChangeRef.current?.(false);
      }
  };

  initRafId = requestAnimationFrame(initializeScene);

  return () => {
    disposed = true;
    effectsReadyRef.current = false;
    cancelAnimationFrame(initRafId);
    cancelAnimationFrame(frameId);
    clearTimeout(frameId);
    clearTimeout(startLoopTimerId);
    clearTimeout(effectsTimerId);
    clearTimeout(preloadTimeoutId);
    clearTimeout(respawnWatchdogId);
    teardownScene?.();
  };
}, [controlsRef]);

  return (
    <div className="relative w-full h-full touch-none select-none bg-[#0d1117]">
      <div ref={mountRef} className="w-full h-full touch-none select-none bg-[#0d1117]" />

      {/* Dynamic Desert Sun Glare Overlay (soft alpha blend, smoothly damped to prevent flash) */}
      <div
        ref={sunGlareElRef}
        aria-hidden="true"
        style={{
          opacity: 0,
          background:
            'radial-gradient(circle at 50% 24%, rgba(255, 244, 200, 0.58) 0%, rgba(253, 224, 138, 0.22) 32%, rgba(253, 224, 138, 0) 68%)',
        }}
        className="pointer-events-none absolute inset-0 z-10"
      />

      {/* 3D-to-2D Floating Capture Point Screen Markers (A, B, C + Distance) */}
      <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
        {CAPTURE_POINT_IDS.map((cid) => (
          <div
            key={cid}
            ref={(node) => {
              capMarkerElsRef.current[cid] = node;
            }}
            data-testid={`hud-3d-marker-${cid}`}
            style={{
              display: 'none',
              backgroundColor: 'rgba(18, 22, 26, 0.72)',
              borderColor: '#FFFFFF',
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center px-2 py-1 rounded border shadow-[0_3px_12px_rgba(0,0,0,0.75)] whitespace-nowrap transition-opacity duration-100"
          >
            <span
              ref={(node) => {
                capMarkerDotElsRef.current[cid] = node;
              }}
              className="text-[13px] font-black leading-none"
              style={{ color: '#FFFFFF' }}
            >
              {cid}
            </span>
            <span
              ref={(node) => {
                capMarkerTextElsRef.current[cid] = node;
              }}
              dir="ltr"
              className="text-[9px] font-bold font-mono tabular-nums tracking-tight text-white/90 leading-tight mt-0.5"
            >
              0m
            </span>
          </div>
        ))}
      </div>

      {contextLost && (
        <div
          dir="rtl"
          className="absolute inset-0 z-30 flex items-center justify-center bg-stone-950/90 text-stone-100 p-6 text-center"
        >
          <div className="max-w-xs space-y-2">
            <p className="text-base font-semibold">تم إيقاف العرض ثلاثي الأبعاد مؤقتاً</p>
            <p className="text-sm text-stone-400">جاري استعادة سياق الرسوميات…</p>
          </div>
        </div>
      )}
    </div>
  );
};

export const CampViewport = React.memo(CampViewportInner);
