import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BAZOOKA_RELOAD_DURATION_SEC,
  CAMP_SPAWN_POINTS,
  CAPTURE_DURATION_SEC,
  CAPTURE_RADIUS_M,
  DRONE_FLIGHT_AUDIO_MAX_DIST_M,
  EMPTY_ROOM_DELETE_DELAY_MS,
  FOOTSTEP_LIGHT_WEAPON_MAX_DIST_M,
  GUNSHOT_ECHO_DELAY_MS,
  GUNSHOT_ECHO_VOLUME,
  GUNSHOT_MAX_HEAR_DISTANCE_M,
  HEAVY_EXPLOSION_AC130_MAX_DIST_M,
  KILL_FEED_DURATION_MS,
  MATCH_DURATION_SEC,
  MULTIPLAYER_WEAPON_CATALOG,
  NEW_ROUND_COUNTDOWN_SEC,
  PLAYER_NAME_MAX_LENGTH,
  PROXIMITY_BLAST_RADIUS,
  ROOM_MAX_PLAYERS,
  SOLDIER_INSTANT_KILL_BLAST_RADIUS,
  SOLDIER_RESPAWN_MS,
  TEAM_MAX_PLAYERS,
  TEAM_WIN_SCORE,
  TOTAL_DOMINATION_DURATION_SEC,
  UNIFORM_COLORS,
  VEHICLE_DRONE_MAX_DIST_M,
  VEHICLE_RESPAWN_MS,
  assignAutoBalanceTeam,
  buildScoreboardEntries,
  buildTeamScoreboard,
  canJoinRoom,
  canSwitchTeam,
  checkAllPointsCapturedWinner,
  clampPlayerNameInput,
  computeBlastDamage,
  computeDominationRemainingSec,
  computeDroneSpatialGain,
  computeMatchRemainingSec,
  computePlayerScore,
  computeSoldierHitDamage,
  computeSpatialGunshotGain,
  createInitialCapturePoints,
  evaluateSoldierSegmentHit,
  evaluateTotalDominationTransition,
  formatKillFeedText,
  formatMatchClock,
  getPingTier,
  getSoundSpatialProfile,
  getTopThreeMvp,
  getVehicleDamageStage,
  getVehicleMaxHp,
  getWeaponBaseDamage,
  isFriendlyFire,
  isSpawnPointAvailable,
  lerpAngleRadians,
  normalizeFirebaseAnimState,
  normalizePlayerStance,
  normalizeUniformColorId,
  parseFirebaseRooms,
  pickRandomCampSpawn,
  pruneExpiredKillFeed,
  resolveMatchWinner,
  resolveRemoteSoldierAnimState,
  shouldIgnoreIncomingHit,
  shouldPlayRemoteSoundEvent,
  stepCapturePoints,
  toSimpleFirebaseAnimState,
  validatePlayerName,
  validateRoomName,
} from './roomLogic';
import {
  TACTICAL_MAP_NODES,
  mapPercentToWorld,
  worldToMapPercent,
  worldYawToMapDeg,
} from './tacticalMap';

test('validatePlayerName enforces 2..10 char limit and trims whitespace', () => {
  assert.equal(PLAYER_NAME_MAX_LENGTH, 10);
  assert.equal(validatePlayerName('').valid, false);
  assert.equal(validatePlayerName('   ').valid, false);
  assert.equal(validatePlayerName('أ').valid, false);
  const tooLong = validatePlayerName('12345678901');
  assert.equal(tooLong.valid, false);
  assert.equal(tooLong.cleaned, '1234567890');
  const clamped = clampPlayerNameInput('abcdefghijk');
  assert.equal(clamped.overflowed, true);
  assert.equal(clamped.value, 'abcdefghij');
  const ok = validatePlayerName('  أحمد  علي  ');
  assert.equal(ok.valid, true);
  assert.equal(ok.cleaned, 'أحمد علي');
});

test('validateRoomName requires non-empty valid room name', () => {
  assert.equal(validateRoomName('').valid, false);
  assert.equal(validateRoomName('   ').valid, false);
  assert.equal(validateRoomName('غ').valid, false);
  const ok = validateRoomName('  معركة   الصحراء ');
  assert.equal(ok.valid, true);
  assert.equal(ok.cleaned, 'معركة الصحراء');
});

test('parseFirebaseRooms immediately expires empty rooms and keeps active rooms', () => {
  const now = 100_000;
  const parsed = parseFirebaseRooms(
    {
      room_active: {
        name: 'غرفة المعسكر',
        createdAt: 95_000,
        maxPlayers: 10,
        emptySince: null,
        hostId: 'p1',
        players: {
          p1: { updatedAt: now - 500 },
          p2: { updatedAt: now - 1000 },
        },
      },
      room_newly_empty: {
        name: 'غرفة فارغة للتو',
        createdAt: 90_000,
        maxPlayers: 10,
        emptySince: null,
        hostId: 'p3',
        players: {},
      },
      room_expired: {
        name: 'غرفة منتهية',
        createdAt: 80_000,
        maxPlayers: 10,
        emptySince: now - EMPTY_ROOM_DELETE_DELAY_MS - 100,
        hostId: 'p5',
        players: {},
      },
    },
    now
  );

  assert.equal(parsed.expiredRoomIds.includes('room_expired'), true);
  assert.equal(parsed.expiredRoomIds.includes('room_newly_empty'), true);
  assert.equal(parsed.activeRooms.length, 1);
  assert.equal(parsed.activeRooms[0].id, 'room_active');
  assert.equal(parsed.activeRooms[0].playerCount, 2);
});

test('canJoinRoom enforces 20-player ROOM_MAX_PLAYERS limit', () => {
  assert.equal(ROOM_MAX_PLAYERS, 20);
  assert.equal(TEAM_MAX_PLAYERS, 10);
  assert.equal(
    canJoinRoom({
      id: 'r1',
      name: 'test',
      createdAt: 1,
      maxPlayers: ROOM_MAX_PLAYERS,
      playerCount: 19,
      emptySince: null,
      hostId: 'h1',
    }),
    true
  );
  assert.equal(
    canJoinRoom({
      id: 'r1',
      name: 'test',
      createdAt: 1,
      maxPlayers: ROOM_MAX_PLAYERS,
      playerCount: 20,
      emptySince: null,
      hostId: 'h1',
    }),
    false
  );
});

test('soldier 3-zone hitbox damage: head=100 instant kill, torso=100%, limbs=50%', () => {
  // Even lowest damage weapon (MG42 = 18, Thompson = 22) kills instantly on headshot
  assert.equal(computeSoldierHitDamage('mg42', 'head'), 100);
  assert.equal(computeSoldierHitDamage('thompson', 'head'), 100);
  assert.equal(computeSoldierHitDamage('kar98k', 'head'), 100);

  // Torso deals 100% weapon damage
  assert.equal(computeSoldierHitDamage('thompson', 'torso'), getWeaponBaseDamage('thompson'));
  assert.equal(computeSoldierHitDamage('m1garand', 'torso'), 42);
  assert.equal(computeSoldierHitDamage('kar98k', 'torso'), 90);

  // Limbs deal 50% weapon damage
  assert.equal(computeSoldierHitDamage('thompson', 'limbs'), 11);
  assert.equal(computeSoldierHitDamage('m1garand', 'limbs'), 21);
  assert.equal(computeSoldierHitDamage('mg42', 'limbs'), 9);
});

test('evaluateSoldierSegmentHit distinguishes head, torso, and limbs accurately', () => {
  const soldierEyeY = 1.72; // ground at y = 0
  // Headshot straight at y = 1.62
  const headHit = evaluateSoldierSegmentHit(
    0, 1.62, 10,
    0, 0, -1,
    100,
    0, soldierEyeY, 0,
    false
  );
  assert.equal(headHit?.zone, 'head');

  // Torso shot at y = 1.15, center x = 0
  const torsoHit = evaluateSoldierSegmentHit(
    0, 1.15, 10,
    0, 0, -1,
    100,
    0, soldierEyeY, 0,
    false
  );
  assert.equal(torsoHit?.zone, 'torso');

  // Arm / limb shot at lateral offset x = 0.38, y = 1.15
  const armHit = evaluateSoldierSegmentHit(
    0.38, 1.15, 10,
    0, 0, -1,
    100,
    0, soldierEyeY, 0,
    false
  );
  assert.equal(armHit?.zone, 'limbs');

  // Leg / limb shot at y = 0.45, x = 0.1
  const legHit = evaluateSoldierSegmentHit(
    0.1, 0.45, 10,
    0, 0, -1,
    100,
    0, soldierEyeY, 0,
    false
  );
  assert.equal(legHit?.zone, 'limbs');

  // Complete miss at x = 0.9
  const miss = evaluateSoldierSegmentHit(
    0.9, 1.15, 10,
    0, 0, -1,
    100,
    0, soldierEyeY, 0,
    false
  );
  assert.equal(miss, null);

  // Crouch (height * 0.65) lowers head height to ~1.12m; shot at standing head height 1.62 misses!
  const crouchStandingHeadMiss = evaluateSoldierSegmentHit(
    0, 1.62, 10,
    0, 0, -1,
    100,
    0, soldierEyeY, 0,
    true,
    'crouch'
  );
  assert.equal(crouchStandingHeadMiss, null);
  const crouchHeadHit = evaluateSoldierSegmentHit(
    0, 1.12, 10,
    0, 0, -1,
    100,
    0, soldierEyeY, 0,
    true,
    'crouch'
  );
  assert.equal(crouchHeadHit?.zone, 'head');

  // Prone collider height = 0.4m: shot at y = 0.65 misses, shot at y = 0.25 hits head/torso
  const proneOverHeadMiss = evaluateSoldierSegmentHit(
    0, 0.65, 10,
    0, 0, -1,
    100,
    0, soldierEyeY, 0,
    false,
    'prone'
  );
  assert.equal(proneOverHeadMiss, null);
  const proneLowHit = evaluateSoldierSegmentHit(
    0, 0.25, 10,
    0, 0, -1,
    100,
    0, soldierEyeY, 0,
    false,
    'prone'
  );
  assert.equal(proneLowHit?.zone, 'head');
});

test('normalizePlayerStance resolves stand/crouch/prone reliably from Firebase payload', () => {
  assert.equal(normalizePlayerStance('prone', false, false), 'prone');
  assert.equal(normalizePlayerStance('crouch', false, false), 'crouch');
  assert.equal(normalizePlayerStance('stand', true, true), 'stand');
  assert.equal(normalizePlayerStance(undefined, false, true), 'prone');
  assert.equal(normalizePlayerStance(undefined, true, false), 'crouch');
  assert.equal(normalizePlayerStance(undefined, false, false), 'stand');
});

test('vehicle max HP, damage stages (<60% smoke, <30% fire+slow, 0 destroyed), and 10s respawn', () => {
  assert.equal(VEHICLE_RESPAWN_MS, 10000);
  assert.equal(getVehicleMaxHp('jeep'), 300);
  assert.equal(getVehicleMaxHp('aircraft'), 500);
  assert.equal(getVehicleMaxHp('tank'), 400);
  assert.equal(getVehicleMaxHp('tanker'), 400);
  assert.equal(getVehicleMaxHp('cargo'), 400);

  assert.equal(getVehicleDamageStage(210, 300).stage, 'healthy');
  assert.equal(getVehicleDamageStage(180, 300).stage, 'healthy');

  const smokeStage = getVehicleDamageStage(179, 300);
  assert.equal(smokeStage.stage, 'smoke');
  assert.equal(smokeStage.speedScale, 1.0);

  const fireStage = getVehicleDamageStage(89, 300);
  assert.equal(fireStage.stage, 'fire');
  assert.equal(fireStage.speedScale < 1.0, true);

  assert.equal(getVehicleDamageStage(0, 300).stage, 'destroyed');
});

test('15m proximity blast damage: <4m lethal for soldiers, linear falloff up to 15m', () => {
  assert.equal(PROXIMITY_BLAST_RADIUS, 15);
  assert.equal(SOLDIER_INSTANT_KILL_BLAST_RADIUS, 4);

  // Soldier within 4m dies instantly (100 damage)
  assert.equal(computeBlastDamage(0.5, 135, 15, 4), 100);
  assert.equal(computeBlastDamage(3.9, 135, 15, 4), 100);

  // Linear falloff: damage = maxDamage * (1 - distance / 15)
  assert.equal(computeBlastDamage(7.5, 120, 15, 4), 60);
  assert.equal(computeBlastDamage(15, 120, 15, 4), 0);
  assert.equal(computeBlastDamage(16.2, 120, 15, 4), 0);

  // Vehicle AoE damage (no 4m instant soldier override)
  assert.equal(computeBlastDamage(0, 320, 15, 0), 320);
  assert.equal(computeBlastDamage(7.5, 320, 15, 0), 160);
});

test('lerpAngleRadians wraps cleanly across PI/-PI boundary', () => {
  const res = lerpAngleRadians(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
  assert.equal(Math.abs(Math.abs(res) - Math.PI) < 0.05, true);
});

test('bazooka reload duration and unified gunshot echo/spatial 70m attenuation constants', () => {
  assert.equal(BAZOOKA_RELOAD_DURATION_SEC, 3.2);
  assert.equal(GUNSHOT_ECHO_DELAY_MS, 140);
  assert.equal(GUNSHOT_ECHO_VOLUME, 0.45);
  assert.equal(GUNSHOT_MAX_HEAR_DISTANCE_M, 70);

  assert.equal(computeSpatialGunshotGain(-5), 1);
  assert.equal(computeSpatialGunshotGain(0), 1);
  assert.equal(computeSpatialGunshotGain(35), 0.5);
  assert.equal(computeSpatialGunshotGain(70), 0);
  assert.equal(computeSpatialGunshotGain(90), 0);
});

test('shouldIgnoreIncomingHit drops hits while dead or created before respawn', () => {
  assert.equal(SOLDIER_RESPAWN_MS, 3200);
  // Dead player ignores all incoming hits
  assert.equal(shouldIgnoreIncomingHit(10_000, 0, 5_000), true);
  // Stale hit arriving from before or at last respawn is ignored
  assert.equal(shouldIgnoreIncomingHit(4_999, 100, 5_000), true);
  assert.equal(shouldIgnoreIncomingHit(5_000, 100, 5_000), true);
  // Fresh hit after respawn is applied
  assert.equal(shouldIgnoreIncomingHit(5_001, 100, 5_000), false);
  // Missing timestamp while alive is still allowed
  assert.equal(shouldIgnoreIncomingHit(undefined, 100, 5_000), false);
});

test('pickRandomCampSpawn returns safe points strictly inside the 450m×320m Regular Army Base away from death spot', () => {
  assert.equal(CAMP_SPAWN_POINTS.length >= 10, true);
  for (const pt of CAMP_SPAWN_POINTS) {
    assert.equal(pt.x >= -525 && pt.x <= -75, true);
    assert.equal(pt.z >= -160 && pt.z <= 160, true);
  }

  // Deterministic check: avoids enemy/death position at (-165, 0)
  const chosen = pickRandomCampSpawn([{ x: -165, z: 0 }], () => 0);
  const dist = Math.hypot(chosen.x - (-165), chosen.z - 0);
  assert.equal(dist > 40, true);

  // Can pick varied spots across the base
  const first = pickRandomCampSpawn([], () => 0.05);
  const second = pickRandomCampSpawn([], () => 0.85);
  assert.equal(first.x !== second.x || first.z !== second.z, true);
});

test('UNIFORM_COLORS exposes Desert, Woodland, and Black Ops and normalizeUniformColorId migrates legacy ids', () => {
  assert.deepEqual(
    UNIFORM_COLORS.map((c) => c.id),
    ['desert', 'woodland', 'black_ops']
  );
  assert.equal(normalizeUniformColorId('desert'), 'desert');
  assert.equal(normalizeUniformColorId('woodland'), 'woodland');
  assert.equal(normalizeUniformColorId('black_ops'), 'black_ops');
  assert.equal(normalizeUniformColorId('desert_tan'), 'desert');
  assert.equal(normalizeUniformColorId('desert_camo'), 'desert');
  assert.equal(normalizeUniformColorId('olive_drab'), 'woodland');
  assert.equal(normalizeUniformColorId('charcoal'), 'black_ops');
  assert.equal(normalizeUniformColorId(undefined), 'desert');
});

test('soldier animation normalization blocks prone states and syncs simple idle/run/crouch/aim/death', () => {
  assert.equal(toSimpleFirebaseAnimState('idle'), 'idle');
  assert.equal(toSimpleFirebaseAnimState('walk'), 'run');
  assert.equal(toSimpleFirebaseAnimState('run'), 'run');
  assert.equal(toSimpleFirebaseAnimState('crouch_walk'), 'crouch');
  assert.equal(toSimpleFirebaseAnimState('crouch_aim'), 'crouch');
  assert.equal(toSimpleFirebaseAnimState('aim'), 'aim');
  assert.equal(toSimpleFirebaseAnimState('death'), 'death');

  // Legacy or invalid prone values must never remain prone
  assert.equal(normalizeFirebaseAnimState('prone_idle', 100), 'idle');
  assert.equal(normalizeFirebaseAnimState('prone_crawl', 100), 'idle');
  assert.equal(normalizeFirebaseAnimState('random_dance', 100), 'idle');
  assert.equal(normalizeFirebaseAnimState('run', 0), 'death');

  assert.equal(
    resolveRemoteSoldierAnimState({
      animState: 'prone_crawl',
      hp: 100,
      crouching: false,
      aiming: false,
      speed: 2.0,
      sprinting: false,
    }),
    'walk'
  );
  assert.equal(
    resolveRemoteSoldierAnimState({
      animState: 'crouch',
      hp: 100,
      crouching: true,
      aiming: false,
      speed: 2.0,
      sprinting: false,
    }),
    'crouch_walk'
  );
  assert.equal(
    resolveRemoteSoldierAnimState({
      animState: 'run',
      hp: 100,
      crouching: false,
      aiming: false,
      speed: 5.5,
      sprinting: true,
    }),
    'run'
  );
  assert.equal(
    resolveRemoteSoldierAnimState({
      animState: 'aim',
      hp: 100,
      crouching: false,
      aiming: true,
      speed: 0,
      sprinting: false,
    }),
    'aim'
  );
  assert.equal(
    resolveRemoteSoldierAnimState({
      animState: 'idle',
      hp: 0,
      crouching: false,
      aiming: false,
      speed: 0,
      sprinting: false,
    }),
    'death'
  );
});

test('3D spatial audio distance profiles enforce 70m / 180m / 500m tiers', () => {
  assert.equal(FOOTSTEP_LIGHT_WEAPON_MAX_DIST_M, 70);
  assert.equal(VEHICLE_DRONE_MAX_DIST_M, 180);
  assert.equal(HEAVY_EXPLOSION_AC130_MAX_DIST_M, 500);

  assert.equal(getSoundSpatialProfile('footstep_sand').maxDistance, 70);
  assert.equal(getSoundSpatialProfile('gun_thompson').maxDistance, 70);
  assert.equal(getSoundSpatialProfile('gun_heavy').maxDistance, 180);
  assert.equal(getSoundSpatialProfile('drone_launch').maxDistance, 180);
  assert.equal(getSoundSpatialProfile('explosion').maxDistance, 500);
  assert.equal(getSoundSpatialProfile('rocket_jokr').maxDistance, 500);
  assert.equal(getSoundSpatialProfile('ac130_105mm').maxDistance, 500);

  // Light gunshot audible at 69m, muted at 71m
  assert.equal(shouldPlayRemoteSoundEvent(0, 0, 0, 69, 0, 0, 'gun_thompson').audible, true);
  assert.equal(shouldPlayRemoteSoundEvent(0, 0, 0, 71, 0, 0, 'gun_thompson').audible, false);

  // Drone launch audible at 170m, muted at 185m
  assert.equal(shouldPlayRemoteSoundEvent(0, 0, 0, 170, 0, 0, 'drone_launch').audible, true);
  assert.equal(shouldPlayRemoteSoundEvent(0, 0, 0, 185, 0, 0, 'drone_launch').audible, false);

  // AC-130 / explosion / JOKR audible at 490m, muted at 510m
  assert.equal(shouldPlayRemoteSoundEvent(0, 0, 0, 490, 0, 0, 'ac130_105mm').audible, true);
  assert.equal(shouldPlayRemoteSoundEvent(0, 0, 0, 510, 0, 0, 'ac130_105mm').audible, false);
});

test('kill feed formatting & 3-second TTL pruning and sorted scoreboard entries', () => {
  assert.equal(KILL_FEED_DURATION_MS, 3000);
  assert.equal(formatKillFeedText('خالد', 'طارق'), 'خالد 🔫 طارق');

  const items = [
    { id: '1', createdAt: 10_000 },
    { id: '2', createdAt: 12_000 },
  ];
  const kept = pruneExpiredKillFeed(items, 13_500);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].id, '2');

  const entries = buildScoreboardEntries(
    {
      p1: {
        id: 'p1',
        name: 'سالم',
        classId: 'thompson',
        weaponId: 'thompson',
        uniformColor: 'desert',
        kills: 2,
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        pitch: 0,
        vx: 0,
        vz: 0,
        crouching: false,
        aiming: false,
        grounded: true,
        sprinting: false,
        hp: 100,
        vehicleKind: 'none',
        vehicleIndex: -1,
        updatedAt: 1000,
      },
      p2: {
        id: 'p2',
        name: 'أحمد',
        classId: 'kar98k',
        weaponId: 'kar98k',
        uniformColor: 'black_ops',
        kills: 7,
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        pitch: 0,
        vx: 0,
        vz: 0,
        crouching: false,
        aiming: false,
        grounded: true,
        sprinting: false,
        hp: 100,
        vehicleKind: 'none',
        vehicleIndex: -1,
        updatedAt: 1000,
      },
    },
    'p1'
  );
  assert.equal(entries.length, 2);
  assert.equal(entries[0].id, 'p2');
  assert.equal(entries[0].kills, 7);
  assert.equal(entries[1].id, 'p1');
  assert.equal(entries[1].isLocal, true);
});

test('MULTIPLAYER_WEAPON_CATALOG exposes all 6 weapons and ping tiers match spec', () => {
  assert.equal(MULTIPLAYER_WEAPON_CATALOG.length, 6);
  assert.deepEqual(
    MULTIPLAYER_WEAPON_CATALOG.map((w) => w.id),
    ['thompson', 'm1garand', 'kar98k', 'bazooka', 'mg42', 'jokr']
  );
  assert.equal(getPingTier(42).hex, '#22C55E');
  assert.equal(getPingTier(110).hex, '#EAB308');
  assert.equal(getPingTier(220).hex, '#EF4444');
});

test('auto-balance team assignment, team switch constraints, and friendly fire guard', () => {
  assert.equal(assignAutoBalanceTeam({}, 'p1'), 'blue');
  assert.equal(
    assignAutoBalanceTeam({ p1: { team: 'blue' } }, 'p2'),
    'red'
  );
  assert.equal(
    assignAutoBalanceTeam({ p1: { team: 'blue' }, p2: { team: 'red' } }, 'p3'),
    'blue'
  );

  // Switching from blue(3) to red(2) is allowed
  assert.equal(canSwitchTeam('blue', 3, 2).allowed, true);
  // Switching from red(2) to blue(3) is disallowed because target has more players
  assert.equal(canSwitchTeam('red', 3, 2).allowed, false);
  // Switching to full team (10) is disallowed
  assert.equal(canSwitchTeam('blue', 10, 10).allowed, false);

  assert.equal(isFriendlyFire('blue', 'blue'), true);
  assert.equal(isFriendlyFire('red', 'red'), true);
  assert.equal(isFriendlyFire('blue', 'red'), false);
});

test('capture points A/B/C take 10s to capture, block neutral/enemy spawns, and resolve match winner + top 3 MVP', () => {
  assert.equal(CAPTURE_DURATION_SEC, 10);
  assert.equal(MATCH_DURATION_SEC, 600);
  let pts = createInitialCapturePoints(0);
  assert.equal(isSpawnPointAvailable('blue_base', 'blue', pts), true);
  assert.equal(isSpawnPointAvailable('red_base', 'blue', pts), false);
  assert.equal(isSpawnPointAvailable('A', 'blue', pts), false);

  const coords = {
    A: { x: TACTICAL_MAP_NODES.A.x, z: TACTICAL_MAP_NODES.A.z },
    B: { x: TACTICAL_MAP_NODES.B.x, z: TACTICAL_MAP_NODES.B.z },
    C: { x: TACTICAL_MAP_NODES.C.x, z: TACTICAL_MAP_NODES.C.z },
  };
  const step1 = stepCapturePoints(
    pts,
    [{ id: 'p1', team: 'blue', x: coords.A.x, z: coords.A.z, hp: 100, isDeployed: true }],
    coords,
    10,
    10_000
  );
  pts = step1.next;
  assert.equal(pts.A.owner, 'blue');
  assert.equal(step1.completions.length, 1);
  assert.equal(isSpawnPointAvailable('A', 'blue', pts), true);
  assert.equal(isSpawnPointAvailable('A', 'red', pts), false);

  // Equal Blue and Red presence contests B
  const contested = stepCapturePoints(
    pts,
    [
      { id: 'p1', team: 'blue', x: coords.B.x, z: coords.B.z, hp: 100, isDeployed: true },
      { id: 'p2', team: 'red', x: coords.B.x, z: coords.B.z, hp: 100, isDeployed: true },
    ],
    coords,
    3,
    13_000
  );
  assert.equal(contested.next.B.contested, true);
  assert.equal(contested.next.B.owner, 'neutral');

  assert.equal(computePlayerScore(3, 2), 700);
  assert.equal(computeMatchRemainingSec(100_000, 225_000), 475);
  assert.equal(formatMatchClock(475), '07:55');

  // Winner & tie-breaker: pts.A is blue, pts.C is red => 1-1 points, break tie by kills
  pts.C.owner = 'red';
  const scoreboard = buildScoreboardEntries(
    {
      p1: {
        id: 'p1', name: 'علي', team: 'blue', kills: 5, deaths: 1, captures: 1,
        score: computePlayerScore(5, 1), weaponId: 'm1garand', classId: 'thompson',
        uniformColor: 'desert', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0,
        crouching: false, aiming: false, grounded: true, sprinting: false, hp: 100,
        vehicleKind: 'none', vehicleIndex: -1, updatedAt: 1000,
      },
      p2: {
        id: 'p2', name: 'بدر', team: 'red', kills: 2, deaths: 3, captures: 1,
        score: computePlayerScore(2, 1), weaponId: 'kar98k', classId: 'kar98k',
        uniformColor: 'black_ops', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0,
        crouching: false, aiming: false, grounded: true, sprinting: false, hp: 0,
        vehicleKind: 'none', vehicleIndex: -1, updatedAt: 1000,
      },
      p3: {
        id: 'p3', name: 'سعد', team: 'blue', kills: 4, deaths: 0, captures: 2,
        score: computePlayerScore(4, 2), weaponId: 'mg42', classId: 'mg42',
        uniformColor: 'woodland', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0,
        crouching: false, aiming: false, grounded: true, sprinting: false, hp: 100,
        vehicleKind: 'none', vehicleIndex: -1, updatedAt: 1000,
      },
      p4: {
        id: 'p4', name: 'ناصر', team: 'red', kills: 1, deaths: 4, captures: 0,
        score: computePlayerScore(1, 0), weaponId: 'bazooka', classId: 'bazooka',
        uniformColor: 'desert', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0,
        crouching: false, aiming: false, grounded: true, sprinting: false, hp: 100,
        vehicleKind: 'none', vehicleIndex: -1, updatedAt: 1000,
      },
    },
    'p1'
  );
  const grouped = buildTeamScoreboard(scoreboard);
  assert.equal(grouped.blue.length, 2);
  assert.equal(grouped.red.length, 2);
  assert.equal(grouped.blue[0].id, 'p3'); // 800 pts > 700 pts
  const matchOutcome = resolveMatchWinner(pts, scoreboard);
  assert.equal(matchOutcome.winner, 'blue'); // 1-1 points, 9 vs 3 kills
  const mvp = getTopThreeMvp(scoreboard);
  assert.deepEqual(mvp.map((m) => m.id), ['p3', 'p1', 'p2']);

  // Partial ownership does not trigger 3-point sweep victory
  assert.equal(checkAllPointsCapturedWinner(pts), null);

  // Full 3-point capture by Blue or Red immediately declares that team winner
  const blueSweep = {
    A: { ...pts.A, owner: 'blue' as const, progress: 100 },
    B: { ...pts.B, owner: 'blue' as const, progress: 100 },
    C: { ...pts.C, owner: 'blue' as const, progress: 100 },
  };
  assert.equal(checkAllPointsCapturedWinner(blueSweep), 'blue');
  assert.equal(resolveMatchWinner(blueSweep, scoreboard).winner, 'blue');

  const redSweep = {
    A: { ...pts.A, owner: 'red' as const, progress: 100 },
    B: { ...pts.B, owner: 'red' as const, progress: 100 },
    C: { ...pts.C, owner: 'red' as const, progress: 100 },
  };
  assert.equal(checkAllPointsCapturedWinner(redSweep), 'red');
  assert.equal(resolveMatchWinner(redSweep, scoreboard).winner, 'red');
});

test('tactical map worldToMapPercent and yaw conversion match 3D West-to-East blueprint', () => {
  const bPercent = worldToMapPercent(TACTICAL_MAP_NODES.B.x, TACTICAL_MAP_NODES.B.z);
  assert.equal(bPercent.v, 50);
  assert.equal(bPercent.u > 50 && bPercent.u < 65, true);
  const roundTrip = mapPercentToWorld(bPercent.u, bPercent.v);
  assert.equal(Math.round(roundTrip.x), TACTICAL_MAP_NODES.B.x);
  assert.equal(Math.round(roundTrip.z), TACTICAL_MAP_NODES.B.z);
  assert.equal(worldYawToMapDeg(0), 0);
  assert.equal(Math.round(worldYawToMapDeg(-Math.PI / 2)), 90);
});

test('Total Domination starts 20s countdown on 3-point sweep, cancels on breach, and ends at 00s', () => {
  assert.equal(TOTAL_DOMINATION_DURATION_SEC, 20);
  assert.equal(CAPTURE_RADIUS_M, 14);
  assert.equal(NEW_ROUND_COUNTDOWN_SEC, 10);
  assert.equal(TEAM_WIN_SCORE, 500);

  const pts = createInitialCapturePoints(1000);
  const blueSweep = {
    A: { ...pts.A, owner: 'blue' as const, progress: 100 },
    B: { ...pts.B, owner: 'blue' as const, progress: 100 },
    C: { ...pts.C, owner: 'blue' as const, progress: 100 },
  };

  // 1. Starts 20-second countdown when all 3 points are captured by Blue
  const start = evaluateTotalDominationTransition(null, null, blueSweep, 50_000);
  assert.equal(start.dominationTeam, 'blue');
  assert.equal(start.dominationEndsAt, 50_000 + TOTAL_DOMINATION_DURATION_SEC * 1000);
  assert.equal(start.shouldEndMatch, false);
  assert.equal(start.changed, true);
  assert.equal(computeDominationRemainingSec(start.dominationEndsAt, 50_000), 20);

  // 2. Midway through countdown (at 60s -> 10s left)
  const mid = evaluateTotalDominationTransition('blue', start.dominationEndsAt, blueSweep, 60_000);
  assert.equal(mid.shouldEndMatch, false);
  assert.equal(mid.changed, false);
  assert.equal(computeDominationRemainingSec(mid.dominationEndsAt, 60_000), 10);

  // 3. Opponent neutralizes point B -> cancels countdown immediately
  const breached = {
    ...blueSweep,
    B: { ...blueSweep.B, owner: 'neutral' as const, progress: 0 },
  };
  const cancel = evaluateTotalDominationTransition('blue', start.dominationEndsAt, breached, 65_000);
  assert.equal(cancel.dominationTeam, null);
  assert.equal(cancel.dominationEndsAt, null);
  assert.equal(cancel.shouldEndMatch, false);
  assert.equal(cancel.changed, true);

  // 4. Holding all 3 points until 00s triggers immediate match end
  const expired = evaluateTotalDominationTransition('blue', start.dominationEndsAt, blueSweep, 70_000);
  assert.equal(expired.shouldEndMatch, true);
  assert.equal(computeDominationRemainingSec(start.dominationEndsAt, 70_000), 0);
});

test('500-point score limit and FPV drone 75m inverse-square audio attenuation', () => {
  const pts = createInitialCapturePoints(1000);
  pts.A.owner = 'blue';
  pts.C.owner = 'red';
  const scoreLimitRes = resolveMatchWinner(pts, [], { blueScore: 500, redScore: 410 });
  assert.equal(scoreLimitRes.winner, 'blue');
  assert.equal(scoreLimitRes.winReason, 'score_limit');
  assert.equal(scoreLimitRes.blueScore, 500);
  assert.equal(scoreLimitRes.redScore, 410);

  assert.equal(DRONE_FLIGHT_AUDIO_MAX_DIST_M, 75);
  const gNear = computeDroneSpatialGain(6, 75);
  const gMid = computeDroneSpatialGain(24, 75);
  const gEdge = computeDroneSpatialGain(75, 75);
  assert.equal(gNear, 1);
  assert.ok(gMid > 0 && gMid < 0.1);
  assert.equal(gEdge, 0);
});



