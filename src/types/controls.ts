export type LookSensitivity = 'low' | 'medium' | 'high';

export type ScreenMode =
  | 'menu'
  | 'combat'
  | 'training'
  | 'multiplayer-lobby'
  | 'multiplayer-combat';

export type GraphicsQuality = 'ultra' | 'high' | 'medium' | 'low';

export type FpsLimit = 30 | 60 | 90;

export type ShadowQuality = 'off' | 'low' | 'medium' | 'high';

export type PostProcessingQuality = 'low' | 'medium' | 'high';

export interface GraphicsSettingsConfig {
  quality: GraphicsQuality;
  fpsLimit: FpsLimit;
  shadowQuality: ShadowQuality;
  viewDistancePct: number; // 40..100
  fov: number; // 60..110
  postProcessing: PostProcessingQuality;
  vsync: boolean;
}

export type GameState = 'MENU' | 'LOADOUT' | 'PLAYING' | 'PAUSED' | 'GAMEOVER';

export type WeaponClassId =
  | 'ar'
  | 'dmr'
  | 'smg'
  | 'lmg'
  | 'sniper'
  | 'shotgun'
  | 'pistol'
  | 'launcher';

export type WeaponId =
  | 'm1garand'
  | 'ak47'
  | 'scarl'
  | 'an94'
  | 'g36'
  | 'groza'
  | 'm14'
  | 'thompson'
  | 'mini_uzi'
  | 'mg42'
  | 'kar98k'
  | 'awp'
  | 'm24'
  | 'kar98_bolt'
  | 'm1014'
  | 'm1873'
  | 'm9'
  | 'bazooka'
  | 'at4'
  | 'jokr';

export type SoldierClassId = 'thompson' | 'kar98k' | 'bazooka' | 'mg42';

export type PlayerPostureState = 'stand' | 'walk' | 'sprint' | 'crouch' | 'jump' | 'swim' | 'vehicle';

export interface PlayerState {
  posture: PlayerPostureState;
  isWalking: boolean;
  isSprinting: boolean;
  isJumping: boolean;
  isCrouching: boolean;
  isSwimming: boolean;
  isGrounded: boolean;
  isAiming: boolean;
  isInVehicle: boolean;
  canFire: boolean;
  moveSpeed: number;
  weaponId: WeaponId;
}

export type UniformColorId = 'desert' | 'woodland' | 'black_ops';

export type SoldierCharacterId = 'ukrainian';

export type WeaponCamo = 'classic' | 'desert' | 'olive' | 'carbon';

export type WeaponOptic = 'iron' | 'reddot' | 'scope2x';

export type AircraftCameraMode = 'cockpit' | 'chase';

export type JeepCameraMode = 'driver' | 'chase';

export type GroundVehicleKind = 'jeep' | 'tank' | 'tanker' | 'cargo' | 'drone_truck';

export type PurchasableVehicleId = 'jeep' | 'tank' | 'aircraft' | 'drone_truck';

export type HitZone = 'head' | 'torso' | 'limbs';

export type DebrisVehicleKind = 'jeep' | 'aircraft' | 'heavy';

export interface LocalHealthHudSnapshot {
  hp: number;
  maxHp: number;
  mode: 'soldier' | 'vehicle';
  label: string;
  respawning: boolean;
  respawnSeconds?: number;
  damageFlashNonce: number;
  lastDamageAmount?: number;
  lastDamageAngleRad?: number | null;
  lastHitZone?: HitZone | null;
  hitMarkerNonce?: number;
}

export type JokrLockStatus = 'idle' | 'locking' | 'locked' | 'too_close';

export interface JokrHudSnapshot {
  scopeActive: boolean;
  status: JokrLockStatus;
  distanceM: number;
  lockProgress: number; // 0..1
  targetLabel: string;
}

export type DroneFpvPhase = 'idle' | 'launching' | 'fpv' | 'static';

export interface DroneHudSnapshot {
  phase: DroneFpvPhase;
  nearLauncher: boolean;
  dronesLeft: number;
  maxDrones: number;
  refillSecondsLeft: number;
  altitudeM: number;
  speedKmh: number;
  throttlePct: number;
  headingDeg: number;
  pitchDeg: number;
  distanceFromBaseM: number;
  hoverLock: boolean;
  boosting: boolean;
  thermalVision: boolean;
  thirdPerson?: boolean;
  zoomLevel: 1 | 2 | 3;
  launchedFromTruck: boolean;
  truckCooldownLeft: number;
  batterySecondsLeft?: number;
  batteryPct?: number;
  signalPct?: number;
  staticLevel?: number;
  spottedCount?: number;
}

export interface OutOfBoundsHudState {
  active: boolean;
  secondsLeft: number;
}

export interface SpottedEnemyBlip {
  id: string;
  x: number;
  z: number;
}

export type Ac130WeaponId = '25mm' | '40mm' | '105mm';

export interface Ac130HudSnapshot {
  active: boolean;
  nearTerminal: boolean;
  terminalLockedByOther: boolean;
  aiAutopilotActive: boolean;
  timeLeftSec: number;
  missionDurationSec: number;
  headingDeg: number;
  altitudeM: number;
  thermalVision: boolean;
  selectedWeapon: Ac130WeaponId;
  firing: boolean;
  ammo40mm: number;
  maxAmmo40mm: number;
  reload40mmLeft: number;
  reload105mmLeft: number;
  heat25mm: number; // 0..1
  overheated25mm: boolean;
  incomingMissileAlert: boolean;
  flaresReady: boolean;
  hitMarkerNonce: number;
  fov: number;
}

export type TeamId = 'blue' | 'red';

export type CapturePointId = 'A' | 'B' | 'C';

export type SpawnPointId = 'blue_base' | 'red_base' | CapturePointId;

export type CaptureOwner = 'neutral' | TeamId;

export interface CapturePointState {
  id: CapturePointId;
  owner: CaptureOwner;
  progress: number; // 0..100 toward capturingTeam (or 100 if fully owned and uncontested)
  capturingTeam: TeamId | null;
  contested: boolean;
  updatedAt: number;
}

export type CapturePointsMap = Record<CapturePointId, CapturePointState>;

export interface SyncedMatchState {
  matchStartTime: number;
  durationSec: number;
  roundNumber: number;
  endedAt?: number | null;
  dominationTeam?: TeamId | null;
  dominationEndsAt?: number | null;
  blueScore?: number;
  redScore?: number;
}

export interface MultiplayerRoomSummary {
  id: string;
  name: string;
  createdAt: number;
  maxPlayers: number;
  playerCount: number;
  blueCount?: number;
  redCount?: number;
  assignedTeam?: TeamId;
  emptySince: number | null;
  hostId: string;
  matchStartTime?: number;
}

export type FirebaseSimpleAnimState =
  | 'idle'
  | 'run'
  | 'crouch'
  | 'aim'
  | 'death';

export type SoldierAnimState =
  | 'idle'
  | 'run'
  | 'walk'
  | 'crouch'
  | 'crouch_walk'
  | 'aim'
  | 'crouch_aim'
  | 'jump'
  | 'reload'
  | 'death';

export type SoldierStance = 'stand' | 'crouch' | 'prone';

export interface SyncedPlayerState {
  id: string;
  name: string;
  team?: TeamId;
  classId: SoldierClassId;
  weaponId: WeaponId;
  weaponCamo?: WeaponCamo;
  weaponOptic?: WeaponOptic;
  uniformColor: UniformColorId;
  hasArmor?: boolean;
  hasBackpack?: boolean;
  purchasedWeapons?: WeaponId[];
  purchasedVehicles?: PurchasableVehicleId[];
  kills?: number;
  deaths?: number;
  captures?: number;
  score?: number;
  pingMs?: number;
  isDeployed?: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  vx: number;
  vz: number;
  stance?: SoldierStance;
  crouching: boolean;
  prone?: boolean;
  aiming: boolean;
  isAiming?: boolean;
  grounded: boolean;
  sprinting: boolean;
  isSprinting?: boolean;
  animState?: FirebaseSimpleAnimState;
  hp: number;
  vehicleKind: 'none' | 'ground' | 'aircraft';
  vehicleIndex: number;
  jokrLockKind?: 'ground' | 'aircraft' | 'ac130' | null;
  jokrLockIndex?: number | null;
  jokrLockLocked?: boolean;
  updatedAt: number;
}

export interface SyncedGroundVehicleState {
  index: number;
  driverId: string | null;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  steerAngle: number;
  turretYaw?: number;
  gunPitch?: number;
  lightsOn: boolean;
  hp: number;
  maxHp?: number;
  destroyed: boolean;
  respawnAt: number;
  updatedAt: number;
}

export interface SyncedAircraftState {
  index: number;
  pilotId: string | null;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  throttle: number;
  gearDown: boolean;
  hp: number;
  maxHp?: number;
  destroyed: boolean;
  respawnAt: number;
  updatedAt: number;
}

export interface SyncedDroneState {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  phase: 'launching' | 'fpv' | 'diving' | 'detonated';
  targetX: number;
  targetY: number;
  targetZ: number;
  updatedAt: number;
}

export interface SyncedAc130State {
  mode: 'parked' | 'orbit' | 'ai_support' | 'exiting' | 'downed';
  ownerId: string | null;
  pilotId: string | null;
  orbitAngle: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  aimYaw: number;
  aimPitch: number;
  timeLeft: number;
  hitsTaken: number;
  flaresUsed: boolean;
  updatedAt: number;
}

export interface SyncedCombatEvent {
  id: string;
  senderId: string;
  kind:
    | 'bullet'
    | 'rocket'
    | 'explosion'
    | 'vehicle_mg'
    | 'tank_shell'
    | 'flares'
    | 'smoke'
    | 'ac130_25mm'
    | 'ac130_40mm'
    | 'ac130_105mm'
    | 'ac130_flares'
    | 'ac130_shotdown'
    | 'drone_detonate';
  weaponId?: WeaponId;
  airMissileType?: AircraftMissileType;
  ox: number;
  oy: number;
  oz: number;
  dx: number;
  dy: number;
  dz: number;
  carrierSpeed?: number;
  debrisKind?: DebrisVehicleKind;
  blastRadius?: number;
  targetKind?: 'ground' | 'aircraft' | 'ac130';
  targetIndex?: number;
  createdAt: number;
}

export type SpatialSoundType =
  | 'gun_thompson'
  | 'gun_m1garand'
  | 'gun_kar98k'
  | 'gun_mg42'
  | 'gun_pistol'
  | 'gun_shotgun'
  | 'gun_sniper'
  | 'gun_smg'
  | 'gun_heavy'
  | 'tank_cannon'
  | 'rocket_bazooka'
  | 'rocket_jokr'
  | 'explosion'
  | 'explosion_heavy'
  | 'ac130_25mm'
  | 'ac130_40mm'
  | 'ac130_105mm'
  | 'flares'
  | 'smoke'
  | 'drone_launch'
  | 'footstep_sand'
  | 'footstep_asphalt';

export interface SyncedSoundEvent {
  id?: string;
  soundType: SpatialSoundType;
  x: number;
  y: number;
  z: number;
  senderId: string;
  timestamp: number;
}

export interface SyncedPlayerHitEvent {
  id: string;
  targetId: string;
  attackerId: string;
  attackerName?: string;
  weaponId?: string;
  damage: number;
  hitZone?: HitZone;
  createdAt: number;
}

export interface MultiplayerKillFeedEvent {
  id: string;
  killerId: string;
  killerName: string;
  victimId: string;
  victimName: string;
  weaponId?: string;
  createdAt: number;
}

export interface MultiplayerScoreboardEntry {
  id: string;
  name: string;
  team: TeamId;
  alive: boolean;
  isDeployed: boolean;
  kills: number;
  deaths: number;
  captures: number;
  score: number;
  pingMs: number | null;
  weaponId: WeaponId;
  isLocal: boolean;
}

export interface JoystickInput {
  x: number; // -1 (left) to +1 (right)
  y: number; // -1 (backward) to +1 (forward)
  active: boolean;
  sprint?: boolean;
  sprintLocked?: boolean;
}

export type AircraftMissileType = 'aim9x' | 'agm65';

export interface AircraftSecondaryTarget {
  visible: boolean;
  screenX: number; // 0..100
  screenY: number; // 0..100
  label: string;
}

export interface AircraftLockHudState {
  missileType: AircraftMissileType;
  aim9xLeft: number;
  maxAim9x: number;
  agm65Left: number;
  maxAgm65: number;
  lockState: 'none' | 'tracking' | 'locked';
  lockProgress: number; // 0..1
  lockLabel: string; // 'AIR LOCK' | 'GROUND LOCK' | ''
  targetKind: 'aircraft' | 'ground' | null;
  targetLabel: string;
  targetScreenX: number; // 0..100
  targetScreenY: number; // 0..100
  targetInViewport: boolean;
  secondaryTarget?: AircraftSecondaryTarget;
}

export interface OtherAircraftRadarBlip {
  x: number;
  z: number;
  yaw: number;
}

export interface AircraftHudSnapshot {
  active: boolean;
  aircraftIndex: number;
  nearAircraftIndex: number | null;
  cameraMode: AircraftCameraMode;
  throttle: number;
  speedKmh: number;
  altitudeM: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  gearDown: boolean;
  rocketsLeft: number;
  maxRockets: number;
  missileHud: AircraftLockHudState;
  flaresLeft: number;
  maxFlares: number;
  flareRefillSecondsLeft: number;
  missileLockWarning: boolean;
  parachuteActive: boolean;
  planeX: number;
  planeZ: number;
  otherPlanes: OtherAircraftRadarBlip[];
  fuelPct?: number;
  stalling?: boolean;
  outOfAirspace?: boolean;
  refueling?: boolean;
}

export interface JeepHudSnapshot {
  active: boolean;
  jeepIndex: number;
  nearJeepIndex: number | null;
  vehicleKind: GroundVehicleKind;
  nearVehicleKind: GroundVehicleKind | null;
  vehicleLabel: string;
  canFire: boolean;
  weaponLabel: string;
  cameraMode: JeepCameraMode;
  speedKmh: number;
  headingDeg: number;
  lightsOn: boolean;
  hornActive: boolean;
  smokeReady: boolean;
  smokeCooldownLeft: number;
  smokeActive: boolean;
  thermalVision: boolean;
  canToggleThermal: boolean;
  missileLockWarning: boolean;
  jeepX: number;
  jeepZ: number;
  otherJeeps: OtherAircraftRadarBlip[];
  gunnerRangeM?: number | null;
  turretYawDeg?: number;
  gunPitchDeg?: number;
}

export type AimAssistStrength = 'off' | 'low' | 'high';

export interface MobileSettingsConfig {
  aimAssist: AimAssistStrength;
  autoFire: boolean;
  hapticsEnabled: boolean;
  gyroAimEnabled: boolean;
}

export interface MinimapBlip {
  x: number;
  z: number;
  kind: 'enemy' | 'sniper' | 'heavy' | 'medkit' | 'ammo';
}

export interface CombatKillFeedEntry {
  id: number;
  textAr: string;
  isHeadshot: boolean;
  points: number;
}

export type CombatMatchPhase = 'active' | 'wave_clear' | 'victory' | 'defeat';

export interface CombatHudSnapshot {
  wave: number;
  waveTitleAr: string;
  enemiesRemaining: number;
  totalWaveEnemies: number;
  kills: number;
  headshots: number;
  score: number;
  combo: number;
  bestScore: number;
  phase: CombatMatchPhase;
  endlessMode: boolean;
  lastHitBearingRad: number | null; // relative bearing in radians from player forward
  damageDirNonce: number;
  sniperWarningActive: boolean;
  aimAssistLocked: boolean;
  killFeed: CombatKillFeedEntry[];
  playerX: number;
  playerZ: number;
  playerYaw: number;
  minimapBlips: MinimapBlip[];
}

export interface PlayerControlsBridge {
  joystick: JoystickInput;
  aiming: boolean;
  crouching: boolean;
  prone?: boolean;
  lean?: -1 | 0 | 1;
  jumpRequested: boolean;
  resetRequested: boolean;
  firing: boolean;
  fireTapQueued: boolean;
  reloadRequested: boolean;
  pendingLookDx: number;
  pendingLookDy: number;
  pendingGyroDx: number;
  pendingGyroDy: number;
  headingDeg: number;
  insideCamp: boolean;
  // Aircraft controls
  flightThrottle: number; // 0..1
  flightPitch: number; // -1..+1 (+1 = climb / stick up, -1 = dive / stick down)
  flightRoll: number; // -1..+1 (-1 = bank left, +1 = bank right)
  flightFireMg: boolean;
  flightFireMissileRequested: boolean;
  flightMissileTypeToggleRequested: boolean;
  flightFlaresRequested: boolean;
  flightGearToggleRequested: boolean;
  flightCameraToggleRequested: boolean;
  flightEnterExitRequested: boolean;
  // Recon Jeep controls
  jeepThrottle: number; // 0..1 forward
  jeepBrake: number; // 0..1 brake / reverse
  jeepSteer: number; // -1 (left) .. +1 (right)
  jeepFireMg: boolean;
  jeepSmokeRequested: boolean;
  jeepEnterExitRequested: boolean;
  jeepCameraToggleRequested: boolean;
  jeepLightsToggleRequested: boolean;
  jeepHornRequested: boolean;
  jeepThermalToggleRequested: boolean;
  // Delta-Wing FPV Drone & Mobile Command Truck controls (No-Joystick Direct Touch)
  droneLaunchRequested: boolean;
  droneLaunchFromTruckRequested: boolean;
  droneDetonateRequested: boolean;
  droneFireAndForgetRequested: boolean;
  droneReturnToTruckRequested: boolean;
  droneAltInput: -1 | 0 | 1;
  droneHoverLock: boolean;
  droneBoost: boolean;
  droneThermalToggleRequested: boolean;
  droneZoomToggleRequested: boolean;
  droneCameraToggleRequested: boolean;
  // AC-130 Heavy Gunship controls
  ac130ActivateRequested: boolean;
  ac130ExitRequested: boolean;
  ac130Weapon: Ac130WeaponId;
  ac130Fire: boolean;
  ac130ThermalToggleRequested: boolean;
  ac130AimDx: number;
  ac130AimDy: number;
}
