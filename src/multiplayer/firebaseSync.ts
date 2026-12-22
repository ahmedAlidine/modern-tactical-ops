import { FirebaseApp, FirebaseOptions, getApp, getApps, initializeApp } from 'firebase/app';
import {
  Database,
  DataSnapshot,
  get,
  getDatabase,
  limitToLast,
  onChildAdded,
  onDisconnect,
  onValue,
  push,
  query,
  ref,
  remove,
  set,
  update,
} from 'firebase/database';
import {
  CapturePointsMap,
  HitZone,
  MultiplayerKillFeedEvent,
  MultiplayerRoomSummary,
  PurchasableVehicleId,
  SoldierClassId,
  SpatialSoundType,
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
import {
  DEFAULT_FIREBASE_APP_CONFIG,
  FirebaseAppConfig,
  parseAppConfigPayload,
} from '../config/appVersion';
import {
  SavedPlayerProfile,
  normalizeSavedPlayerProfile,
} from '../utils/playerProfile';
import {
  EMPTY_ROOM_DELETE_DELAY_MS,
  MATCH_DURATION_SEC,
  RawFirebaseRoomRecord,
  ROOM_MAX_PLAYERS,
  VEHICLE_RESPAWN_MS,
  assignAutoBalanceTeam,
  computePlayerScore,
  countTeamPlayers,
  createInitialCapturePoints,
  normalizeCapturePoints,
  normalizeFirebaseAnimState,
  normalizePlayerStance,
  normalizeTeamId,
  normalizeUniformColorId,
  parseFirebaseRooms,
  toSimpleFirebaseAnimState,
  validatePlayerName,
  validateRoomName,
} from './roomLogic';

const firebaseConfig = {
  apiKey: "AIzaSyBA9Spf1_BtxYkWUeFXZ9maUfXCb6P9gZ4",
  authDomain: "my-game-26f33.firebaseapp.com",
  databaseURL: "https://my-game-26f33-default-rtdb.firebaseio.com",
  projectId: "my-game-26f33",
  storageBucket: "my-game-26f33.firebasestorage.app",
  messagingSenderId: "255142375675",
  appId: "1:255142375675:web:0759ad38bedb1be8e6c05e",
  measurementId: "G-G04PYSE5WL"
};

export function resolveFirebaseDatabaseUrl(
  rawUrl: string | undefined | null,
  fallbackUrl: string = firebaseConfig.databaseURL
): string {
  const candidate = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!candidate) return fallbackUrl;
  try {
    const parsed = new URL(candidate);
    const validScheme =
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'wss:' ||
      parsed.protocol === 'ws:';
    const host = parsed.hostname.toLowerCase();
    const validHost =
      host.endsWith('.firebaseio.com') ||
      host.endsWith('.firebasedatabase.app') ||
      host === 'localhost' ||
      host === '127.0.0.1';
    if (validScheme && validHost && host.split('.')[0] !== 'undefined') {
      return candidate;
    }
  } catch {
    // Reject non-URL placeholders
  }
  return fallbackUrl;
}

export const FIREBASE_RTDB_URL = firebaseConfig.databaseURL;

export const FIREBASE_CONFIG: FirebaseOptions = firebaseConfig;

let cachedApp: FirebaseApp | null = null;
let cachedDb: Database | null = null;
let anonAuthPromise: Promise<string | null> | null = null;
let cachedAuthUid: string | null = null;
let serverOffsetMs = 0;
let offsetListenerAttached = false;

export function getFirebaseApp(): FirebaseApp {
  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  }
  return cachedApp;
}

export function getRtdb(): Database {
  if (!cachedDb) {
    const app = getFirebaseApp();
    cachedDb = getDatabase(app, FIREBASE_RTDB_URL);
  }
  if (!offsetListenerAttached) {
    offsetListenerAttached = true;
    try {
      const offsetRef = ref(cachedDb, '.info/serverTimeOffset');
      onValue(offsetRef, (snap) => {
        const val = snap.val();
        if (typeof val === 'number' && Number.isFinite(val)) {
          serverOffsetMs = val;
        }
      });
    } catch {
      // Fallback to local clock when offline/restricted
    }
  }
  return cachedDb;
}

export function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: unknown; message?: unknown };
  const code = typeof e.code === 'string' ? e.code.toLowerCase() : '';
  const msg = typeof e.message === 'string' ? e.message.toLowerCase() : '';
  return (
    code === 'permission_denied' ||
    code === 'permission-denied' ||
    msg.includes('permission_denied') ||
    msg.includes('permission denied')
  );
}

/**
 * Automatically signs the player in anonymously via Firebase Auth (or waits for
 * an existing persisted session via onAuthStateChanged). Pass forceRefresh=true
 * after a PERMISSION_DENIED error to refresh the ID token or re-run signInAnonymously.
 */
export function ensureAnonymousAuth(forceRefresh = false): Promise<string | null> {
  if (!forceRefresh && cachedAuthUid) return Promise.resolve(cachedAuthUid);
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (forceRefresh) {
    cachedAuthUid = null;
    anonAuthPromise = null;
  }
  if (anonAuthPromise) return anonAuthPromise;

  anonAuthPromise = (async () => {
    try {
      const app = getFirebaseApp();
      const { getAuth, onAuthStateChanged, signInAnonymously } = await import(
        'firebase/auth'
      );
      const auth = getAuth(app);

      if (auth.currentUser?.uid) {
        if (forceRefresh) {
          try {
            await auth.currentUser.getIdToken(true);
            cachedAuthUid = auth.currentUser.uid;
            return cachedAuthUid;
          } catch {
            // Fall through to fresh signInAnonymously
          }
        } else {
          cachedAuthUid = auth.currentUser.uid;
          return cachedAuthUid;
        }
      }

      if (!forceRefresh) {
        const existingUid = await new Promise<string | null>((resolve) => {
          const timer = window.setTimeout(() => {
            unsub();
            resolve(null);
          }, 1500);
          const unsub = onAuthStateChanged(
            auth,
            (user) => {
              window.clearTimeout(timer);
              unsub();
              resolve(user?.uid ?? null);
            },
            () => {
              window.clearTimeout(timer);
              unsub();
              resolve(null);
            }
          );
        });

        if (existingUid) {
          cachedAuthUid = existingUid;
          return cachedAuthUid;
        }
      }

      const cred = await signInAnonymously(auth);
      cachedAuthUid = cred.user.uid;
      return cachedAuthUid;
    } catch {
      // Allow retry later if offline or anonymous auth is toggled on later in console
      anonAuthPromise = null;
      return null;
    }
  })();

  return anonAuthPromise;
}

export async function getAuthenticatedRtdb(forceRefresh = false): Promise<Database> {
  await ensureAnonymousAuth(forceRefresh);
  return getRtdb();
}

async function withAuthRetry<T>(op: (db: Database) => Promise<T>): Promise<T> {
  const db = await getAuthenticatedRtdb(false);
  try {
    return await op(db);
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      const retryDb = await getAuthenticatedRtdb(true);
      return await op(retryDb);
    }
    throw err;
  }
}

export function getCachedAuthUid(): string | null {
  return cachedAuthUid;
}

export async function fetchRemotePlayerProgress(
  uid: string,
  timeoutMs = 5500
): Promise<SavedPlayerProfile | null> {
  if (!uid || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return null;
  }
  let timerId = 0;
  try {
    const snap = await withAuthRetry(async (db) => {
      const progressRef = ref(db, `player_progress/${uid}`);
      return await Promise.race<DataSnapshot>([
        get(progressRef),
        new Promise<never>((_, reject) => {
          timerId = window.setTimeout(
            () => reject(new Error('player_progress timeout')),
            timeoutMs
          );
        }),
      ]);
    });
    if (!snap.exists()) return null;
    return normalizeSavedPlayerProfile(snap.val());
  } catch {
    return null;
  } finally {
    if (timerId) window.clearTimeout(timerId);
  }
}

export async function syncRemotePlayerProgress(
  uid: string,
  profile: SavedPlayerProfile
): Promise<boolean> {
  if (!uid || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return false;
  }
  try {
    await withAuthRetry(async (db) => {
      const updatedAt = fin(profile.updatedAt ?? getServerNowMs(), Date.now());
      await set(ref(db, `player_progress/${uid}`), {
        ...profile,
        uid,
        updatedAt,
      });
    });
    return true;
  } catch {
    return false;
  }
}

export function getServerNowMs(): number {
  return Date.now() + serverOffsetMs;
}

const CLIENT_ID_SESSION_KEY = 'wwii_mp_client_id_v1';

export function getLocalClientId(): string {
  try {
    const existing = window.sessionStorage.getItem(CLIENT_ID_SESSION_KEY);
    if (existing) return existing;
    const generated = `p_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    window.sessionStorage.setItem(CLIENT_ID_SESSION_KEY, generated);
    return generated;
  } catch {
    return `p_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 8)}`;
  }
}

export async function measureRtdbPingMs(clientId: string): Promise<number | null> {
  try {
    return await withAuthRetry(async (db) => {
      const pingRef = ref(db, `_pings/${clientId}`);
      void onDisconnect(pingRef).remove().catch(() => {});
      const t0 = performance.now();
      await set(pingRef, Date.now());
      const rtt = Math.round(performance.now() - t0);
      return Math.max(8, Math.min(999, rtt));
    });
  } catch {
    return null;
  }
}

export async function fetchAndEnsureAppConfig(timeoutMs = 8000): Promise<FirebaseAppConfig> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ...DEFAULT_FIREBASE_APP_CONFIG };
  }

  const baseRestUrl = `${FIREBASE_RTDB_URL.replace(/\/+$/, '')}/app_config.json`;
  const effectiveTimeoutMs = Math.max(3000, timeoutMs);

  // Start anonymous auth in parallel right away so auth-protected `/app_config` rules
  // don't pay an extra sequential round-trip after the unauthenticated REST probe returns 401.
  const parallelAuthPromise = ensureAnonymousAuth(false).catch(() => null);

  // 1) Fast direct REST read (wins in ~100ms if `/app_config` has public `.read: true`)
  if (typeof fetch === 'function') {
    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
    const abortTimer =
      controller && typeof setTimeout === 'function'
        ? setTimeout(() => controller.abort(), Math.min(effectiveTimeoutMs, 3500))
        : null;
    try {
      const res = await fetch(`${baseRestUrl}?t=${Date.now()}`, {
        cache: 'no-store',
        signal: controller?.signal,
      });
      if (abortTimer !== null) clearTimeout(abortTimer);
      if (res && res.ok) {
        const json = (await res.json()) as unknown;
        if (json && typeof json === 'object') {
          return parseAppConfigPayload(json);
        }
        // Node does not exist yet (null) -> fall through to authenticated SDK seed attempt
      }
    } catch {
      if (abortTimer !== null) clearTimeout(abortTimer);
      // Fall through to authenticated REST / SDK fallback
    }
  }

  // 2) Authenticated REST read using Firebase ID token (faster than booting full RTDB WebSocket)
  const uid = await parallelAuthPromise;
  if (uid && typeof fetch === 'function') {
    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
    const abortTimer =
      controller && typeof setTimeout === 'function'
        ? setTimeout(() => controller.abort(), Math.min(effectiveTimeoutMs, 4500))
        : null;
    try {
      const { getAuth } = await import('firebase/auth');
      const currentUser = getAuth(getFirebaseApp()).currentUser;
      const idToken = currentUser ? await currentUser.getIdToken() : '';
      if (idToken) {
        const authRes = await fetch(
          `${baseRestUrl}?auth=${encodeURIComponent(idToken)}&t=${Date.now()}`,
          {
            cache: 'no-store',
            signal: controller?.signal,
          }
        );
        if (abortTimer !== null) clearTimeout(abortTimer);
        if (authRes && authRes.ok) {
          const json = (await authRes.json()) as unknown;
          if (json && typeof json === 'object') {
            return parseAppConfigPayload(json);
          }
        }
      } else if (abortTimer !== null) {
        clearTimeout(abortTimer);
      }
    } catch {
      if (abortTimer !== null) clearTimeout(abortTimer);
      // Fall through to authenticated RTDB SDK read
    }
  }

  // 3) Authenticated RTDB SDK fallback
  let timerId = 0;
  try {
    return await withAuthRetry(async (db) => {
      const cfgRef = ref(db, 'app_config');
      const snap = await Promise.race<DataSnapshot>([
        get(cfgRef),
        new Promise<never>((_, reject) => {
          timerId = window.setTimeout(
            () => reject(new Error('app_config timeout')),
            effectiveTimeoutMs
          );
        }),
      ]);

      if (!snap.exists()) {
        // Seed minimal canonical `{ version, url }` schema only when `/app_config` is absent
        void set(cfgRef, {
          version: DEFAULT_FIREBASE_APP_CONFIG.version,
          url: DEFAULT_FIREBASE_APP_CONFIG.url,
        }).catch(() => {});
        return { ...DEFAULT_FIREBASE_APP_CONFIG };
      }

      return parseAppConfigPayload(snap.val());
    });
  } catch {
    return { ...DEFAULT_FIREBASE_APP_CONFIG };
  } finally {
    if (timerId) window.clearTimeout(timerId);
  }
}

export function subscribeToRooms(
  onRooms: (rooms: MultiplayerRoomSummary[]) => void,
  onError?: (err: Error) => void
): () => void {
  let disposed = false;
  let unsub: (() => void) | null = null;
  let retryTimer = 0;
  let activeDb: Database | null = null;
  let latestRaw: Record<string, RawFirebaseRoomRecord> | null = null;
  let permissionRetries = 0;
  const MAX_PERMISSION_RETRIES = 2;

  const processLatest = () => {
    if (disposed || !activeDb) return;
    const db = activeDb;
    const nowMs = getServerNowMs();
    const { activeRooms, expiredRoomIds, newlyEmptyRoomIds } =
      parseFirebaseRooms(latestRaw, nowMs);

    onRooms(activeRooms);

    for (const id of newlyEmptyRoomIds) {
      void update(ref(db, `rooms/${id}`), { emptySince: nowMs }).catch(() => {});
    }
    for (const id of expiredRoomIds) {
      void remove(ref(db, `rooms/${id}`)).catch(() => {});
    }
  };

  const attachListener = async (forceReauth: boolean) => {
    const db = await getAuthenticatedRtdb(forceReauth);
    if (disposed) return;
    activeDb = db;
    if (unsub) {
      unsub();
      unsub = null;
    }
    const roomsRef = ref(db, 'rooms');
    unsub = onValue(
      roomsRef,
      (snap: DataSnapshot) => {
        if (disposed) return;
        permissionRetries = 0;
        latestRaw = (snap.val() as Record<string, RawFirebaseRoomRecord> | null) || null;
        processLatest();
      },
      (err) => {
        if (disposed) return;
        if (isPermissionDeniedError(err) && permissionRetries < MAX_PERMISSION_RETRIES) {
          permissionRetries += 1;
          if (unsub) {
            unsub();
            unsub = null;
          }
          retryTimer = window.setTimeout(() => {
            if (!disposed) {
              void attachListener(true);
            }
          }, 350 * permissionRetries);
          return;
        }
        onError?.(err);
      }
    );
  };

  void attachListener(false);

  // Periodic sweep ensures empty rooms are deleted promptly at the 8-second mark
  const sweepTimer = window.setInterval(() => {
    if (latestRaw) processLatest();
  }, 1000);

  return () => {
    disposed = true;
    if (retryTimer) window.clearTimeout(retryTimer);
    if (unsub) {
      unsub();
      unsub = null;
    }
    window.clearInterval(sweepTimer);
  };
}

export async function fetchActiveMultiplayerRooms(
  timeoutMs = 6000
): Promise<MultiplayerRoomSummary[]> {
  let timerId = 0;
  try {
    return await withAuthRetry(async (db) => {
      const roomsRef = ref(db, 'rooms');
      const timeoutPromise = new Promise<never>((_, reject) => {
        timerId = window.setTimeout(() => {
          reject(new Error('timeout'));
        }, timeoutMs);
      });

      const snap = await Promise.race([get(roomsRef), timeoutPromise]);
      const latestRaw =
        (snap.val() as Record<string, RawFirebaseRoomRecord> | null) || null;
      const nowMs = getServerNowMs();
      const { activeRooms, expiredRoomIds, newlyEmptyRoomIds } =
        parseFirebaseRooms(latestRaw, nowMs);

      for (const id of newlyEmptyRoomIds) {
        void update(ref(db, `rooms/${id}`), { emptySince: nowMs }).catch(() => {});
      }
      for (const id of expiredRoomIds) {
        void remove(ref(db, `rooms/${id}`)).catch(() => {});
      }

      return activeRooms;
    });
  } finally {
    if (timerId) window.clearTimeout(timerId);
  }
}

export interface RoomJoinPayload {
  playerId: string;
  playerName: string;
  team?: TeamId;
  classId: SoldierClassId;
  weaponId: WeaponId;
  weaponCamo?: WeaponCamo;
  weaponOptic?: WeaponOptic;
  uniformColor: UniformColorId;
  hasArmor: boolean;
  hasBackpack: boolean;
  purchasedWeapons?: WeaponId[];
  purchasedVehicles?: PurchasableVehicleId[];
  kills?: number;
  deaths?: number;
  captures?: number;
  score?: number;
  pingMs?: number;
  isDeployed?: boolean;
}

export function buildInitialPlayerState(
  payload: RoomJoinPayload,
  spawnX: number,
  spawnY: number,
  spawnZ: number
): SyncedPlayerState {
  const kills =
    typeof payload.kills === 'number' && Number.isFinite(payload.kills) ? payload.kills : 0;
  const deaths =
    typeof payload.deaths === 'number' && Number.isFinite(payload.deaths) ? payload.deaths : 0;
  const captures =
    typeof payload.captures === 'number' && Number.isFinite(payload.captures)
      ? payload.captures
      : 0;
  const score =
    typeof payload.score === 'number' && Number.isFinite(payload.score)
      ? payload.score
      : computePlayerScore(kills, captures);
  return {
    id: payload.playerId,
    name: payload.playerName,
    team: normalizeTeamId(payload.team),
    classId: payload.classId,
    weaponId: payload.weaponId,
    weaponCamo: payload.weaponCamo ?? 'classic',
    weaponOptic: payload.weaponOptic ?? 'iron',
    uniformColor: normalizeUniformColorId(payload.uniformColor),
    hasArmor: Boolean(payload.hasArmor),
    hasBackpack: Boolean(payload.hasBackpack),
    ...(Array.isArray(payload.purchasedWeapons)
      ? { purchasedWeapons: payload.purchasedWeapons }
      : {}),
    ...(Array.isArray(payload.purchasedVehicles)
      ? { purchasedVehicles: payload.purchasedVehicles }
      : {}),
    kills,
    deaths,
    captures,
    score,
    pingMs:
      typeof payload.pingMs === 'number' && Number.isFinite(payload.pingMs)
        ? Math.max(1, Math.round(payload.pingMs))
        : 45,
    isDeployed: Boolean(payload.isDeployed),
    x: spawnX,
    y: spawnY,
    z: spawnZ,
    yaw: 0,
    pitch: -0.04,
    vx: 0,
    vz: 0,
    stance: 'stand',
    crouching: false,
    prone: false,
    aiming: false,
    isAiming: false,
    grounded: true,
    sprinting: false,
    isSprinting: false,
    animState: 'idle',
    hp: payload.isDeployed ? 100 : 0,
    vehicleKind: 'none',
    vehicleIndex: -1,
    updatedAt: getServerNowMs(),
  };
}

export async function createMultiplayerRoom(
  rawRoomName: string,
  player: RoomJoinPayload,
  spawnPos: { x: number; y: number; z: number }
): Promise<MultiplayerRoomSummary> {
  const nameCheck = validatePlayerName(player.playerName);
  if (!nameCheck.valid) {
    throw new Error(nameCheck.error || 'يرجى إدخال اسم اللاعب');
  }
  const roomCheck = validateRoomName(rawRoomName);
  if (!roomCheck.valid) {
    throw new Error(roomCheck.error || 'يرجى إدخال اسم الغرفة');
  }

  return await withAuthRetry(async (db) => {
    const roomsRef = ref(db, 'rooms');
    const newRoomRef = push(roomsRef);
    const roomId = newRoomRef.key;
    if (!roomId) {
      throw new Error('تعذر إنشاء معرف الغرفة');
    }

    const now = getServerNowMs();
    const initialPlayer = buildInitialPlayerState(
      {
        ...player,
        playerName: nameCheck.cleaned,
        team: 'blue',
        isDeployed: false,
      },
      spawnPos.x,
      spawnPos.y,
      spawnPos.z
    );
    const matchState: SyncedMatchState = {
      matchStartTime: now,
      durationSec: MATCH_DURATION_SEC,
      roundNumber: 1,
      endedAt: null,
      dominationTeam: null,
      dominationEndsAt: null,
      blueScore: 0,
      redScore: 0,
    };
    const capturePoints = createInitialCapturePoints(now);

    await set(newRoomRef, {
      name: roomCheck.cleaned,
      createdAt: now,
      maxPlayers: ROOM_MAX_PLAYERS,
      emptySince: null,
      hostId: player.playerId,
      match: matchState,
      capturePoints,
      players: {
        [player.playerId]: initialPlayer,
      },
    });

    const playerRef = ref(db, `rooms/${roomId}/players/${player.playerId}`);
    void onDisconnect(playerRef).remove().catch(() => {});

    return {
      id: roomId,
      name: roomCheck.cleaned,
      createdAt: now,
      maxPlayers: ROOM_MAX_PLAYERS,
      playerCount: 1,
      blueCount: 1,
      redCount: 0,
      assignedTeam: 'blue',
      emptySince: null,
      hostId: player.playerId,
      matchStartTime: now,
    };
  });
}

export async function joinMultiplayerRoom(
  roomId: string,
  player: RoomJoinPayload,
  spawnPos: { x: number; y: number; z: number }
): Promise<MultiplayerRoomSummary> {
  const nameCheck = validatePlayerName(player.playerName);
  if (!nameCheck.valid) {
    throw new Error(nameCheck.error || 'يرجى إدخال اسم اللاعب');
  }

  let activeDb = await getAuthenticatedRtdb(false);
  let roomRef = ref(activeDb, `rooms/${roomId}`);
  let snap: DataSnapshot;
  try {
    snap = await get(roomRef);
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      activeDb = await getAuthenticatedRtdb(true);
      roomRef = ref(activeDb, `rooms/${roomId}`);
      snap = await get(roomRef);
    } else {
      throw err;
    }
  }
  if (!snap.exists()) {
    throw new Error('لم تعد هذه الغرفة متاحة');
  }

  const val = snap.val() as RawFirebaseRoomRecord;
  const maxPlayers =
    typeof val.maxPlayers === 'number' && val.maxPlayers > 0
      ? Math.min(ROOM_MAX_PLAYERS, val.maxPlayers)
      : ROOM_MAX_PLAYERS;
  const existingPlayers =
    val.players && typeof val.players === 'object' ? Object.keys(val.players) : [];
  if (
    existingPlayers.length >= maxPlayers &&
    !existingPlayers.includes(player.playerId)
  ) {
    throw new Error(`الغرفة ممتلئة (${maxPlayers} / ${maxPlayers})`);
  }

  const assignedTeam = assignAutoBalanceTeam(val.players, player.playerId);
  const playerState = buildInitialPlayerState(
    {
      ...player,
      playerName: nameCheck.cleaned,
      team: assignedTeam,
      isDeployed: false,
    },
    spawnPos.x,
    spawnPos.y,
    spawnPos.z
  );

  const now = getServerNowMs();
  const roomUpdates: Record<string, unknown> = {
    emptySince: null,
    [`players/${player.playerId}`]: playerState,
    [`hits/${player.playerId}`]: null,
  };

  // Sanitize any corrupted or expired destroyed vehicle/aircraft records left in an old room
  const rawVehicles = (val as Record<string, unknown>).vehicles as
    | Record<string, Record<string, unknown> | null>
    | undefined;
  if (rawVehicles && typeof rawVehicles === 'object') {
    for (const [k, v] of Object.entries(rawVehicles)) {
      if (!v || typeof v !== 'object') {
        roomUpdates[`vehicles/${k}`] = null;
        continue;
      }
      const badCoords =
        typeof v.x !== 'number' ||
        !Number.isFinite(v.x) ||
        typeof v.y !== 'number' ||
        !Number.isFinite(v.y) ||
        typeof v.z !== 'number' ||
        !Number.isFinite(v.z) ||
        typeof v.hp !== 'number' ||
        !Number.isFinite(v.hp);
      const respawnAt =
        typeof v.respawnAt === 'number' && Number.isFinite(v.respawnAt)
          ? v.respawnAt
          : 0;
      const staleDestroyed =
        Boolean(v.destroyed) && (respawnAt <= 0 || now >= respawnAt);
      if (badCoords || staleDestroyed) {
        roomUpdates[`vehicles/${k}`] = null;
      }
    }
  }

  const rawAircrafts = (val as Record<string, unknown>).aircrafts as
    | Record<string, Record<string, unknown> | null>
    | undefined;
  if (rawAircrafts && typeof rawAircrafts === 'object') {
    for (const [k, a] of Object.entries(rawAircrafts)) {
      if (!a || typeof a !== 'object') {
        roomUpdates[`aircrafts/${k}`] = null;
        continue;
      }
      const badCoords =
        typeof a.x !== 'number' ||
        !Number.isFinite(a.x) ||
        typeof a.y !== 'number' ||
        !Number.isFinite(a.y) ||
        typeof a.z !== 'number' ||
        !Number.isFinite(a.z) ||
        typeof a.hp !== 'number' ||
        !Number.isFinite(a.hp);
      const respawnAt =
        typeof a.respawnAt === 'number' && Number.isFinite(a.respawnAt)
          ? a.respawnAt
          : 0;
      const staleDestroyed =
        Boolean(a.destroyed) && (respawnAt <= 0 || now >= respawnAt);
      if (badCoords || staleDestroyed) {
        roomUpdates[`aircrafts/${k}`] = null;
      }
    }
  }

  // Drop old/corrupted combat events left behind in a previous room
  const rawEvents = (val as Record<string, unknown>).events as
    | Record<string, Record<string, unknown> | null>
    | undefined;
  if (rawEvents && typeof rawEvents === 'object') {
    for (const [ek, ev] of Object.entries(rawEvents)) {
      if (
        !ev ||
        typeof ev !== 'object' ||
        typeof ev.createdAt !== 'number' ||
        !Number.isFinite(ev.createdAt) ||
        ev.createdAt < now - 5000 ||
        typeof ev.ox !== 'number' ||
        !Number.isFinite(ev.ox) ||
        typeof ev.oy !== 'number' ||
        !Number.isFinite(ev.oy) ||
        typeof ev.oz !== 'number' ||
        !Number.isFinite(ev.oz)
      ) {
        roomUpdates[`events/${ek}`] = null;
      }
    }
  }

  let playerRef = ref(activeDb, `rooms/${roomId}/players/${player.playerId}`);
  try {
    await update(roomRef, roomUpdates);
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      activeDb = await getAuthenticatedRtdb(true);
      roomRef = ref(activeDb, `rooms/${roomId}`);
      playerRef = ref(activeDb, `rooms/${roomId}/players/${player.playerId}`);
      await update(roomRef, roomUpdates);
    } else {
      throw err;
    }
  }
  void onDisconnect(playerRef).remove().catch(() => {});

  const teamCounts = countTeamPlayers(val.players, player.playerId);
  const finalBlueCount = teamCounts.blueCount + (assignedTeam === 'blue' ? 1 : 0);
  const finalRedCount = teamCounts.redCount + (assignedTeam === 'red' ? 1 : 0);
  const matchStartTime =
    val.match && typeof val.match.matchStartTime === 'number'
      ? val.match.matchStartTime
      : typeof val.createdAt === 'number'
        ? val.createdAt
        : now;

  return {
    id: roomId,
    name: typeof val.name === 'string' ? val.name : 'غرفة معركة',
    createdAt: typeof val.createdAt === 'number' ? val.createdAt : getServerNowMs(),
    maxPlayers,
    playerCount: existingPlayers.includes(player.playerId)
      ? existingPlayers.length
      : existingPlayers.length + 1,
    blueCount: finalBlueCount,
    redCount: finalRedCount,
    assignedTeam,
    emptySince: null,
    hostId: typeof val.hostId === 'string' ? val.hostId : '',
    matchStartTime,
  };
}

export async function leaveMultiplayerRoom(
  roomId: string,
  playerId: string
): Promise<void> {
  const db = await getAuthenticatedRtdb(false);
  const playerRef = ref(db, `rooms/${roomId}/players/${playerId}`);
  const hitsRef = ref(db, `rooms/${roomId}/hits/${playerId}`);
  try {
    await onDisconnect(playerRef).cancel();
    await onDisconnect(hitsRef).cancel();
  } catch {
    // Ignore
  }
  try {
    await remove(playerRef);
    await remove(hitsRef).catch(() => {});
    const playersSnap = await get(ref(db, `rooms/${roomId}/players`));
    const remaining = playersSnap.val() as Record<string, unknown> | null;
    if (!remaining || Object.keys(remaining).length === 0) {
      await remove(ref(db, `rooms/${roomId}`)).catch(() => {});
    }
  } catch {
    // Ignore disconnect errors
  }
}

export interface RoomSessionHandlers {
  onPlayersChange: (players: Record<string, SyncedPlayerState>) => void;
  onAllPlayersChange?: (allPlayers: Record<string, SyncedPlayerState>) => void;
  onGroundVehiclesChange: (vehicles: Record<number, SyncedGroundVehicleState>) => void;
  onAircraftsChange: (aircrafts: Record<number, SyncedAircraftState>) => void;
  onDronesChange?: (drones: Record<string, SyncedDroneState>) => void;
  onAc130Change?: (ac130: SyncedAc130State | null) => void;
  onCapturePointsChange?: (capturePoints: CapturePointsMap) => void;
  onMatchStateChange?: (matchState: SyncedMatchState) => void;
  onCombatEvent: (ev: SyncedCombatEvent) => void;
  onSoundEvent?: (ev: SyncedSoundEvent) => void;
  onLocalPlayerHit: (hit: SyncedPlayerHitEvent) => void;
  onKillFeedEvent?: (ev: MultiplayerKillFeedEvent) => void;
}

function fin(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

export class MultiplayerRoomSession {
  private readonly roomId: string;
  private readonly playerId: string;
  private readonly db: Database;
  private unsubs: Array<() => void> = [];
  private heartbeatTimer: number | null = null;
  private lastPlayerPushMs = 0;
  private lastVehiclePushMs = 0;
  private lastAircraftPushMs = 0;
  private lastDronePushMs = 0;
  private lastAc130PushMs = 0;
  private disposed = false;
  private seenEventIds = new Set<string>();
  private seenSoundEventIds = new Set<string>();
  private seenHitIds = new Set<string>();
  private seenKillFeedIds = new Set<string>();
  private soundCleanupTimers = new Set<number>();
  private joinedAtMs: number;
  private lastSyncedPlayer: SyncedPlayerState | null = null;
  private armedVehicleDisconnectIdx: number | null = null;
  private armedAircraftDisconnectIdx: number | null = null;
  private armedDroneDisconnectIds = new Set<string>();

  constructor(
    roomId: string,
    playerId: string,
    handlers: RoomSessionHandlers
  ) {
    this.roomId = roomId;
    this.playerId = playerId;
    this.db = getRtdb();
    this.joinedAtMs = getServerNowMs();

    // Automatically re-arm onDisconnect whenever RTDB connects/reconnects
    const connectedRef = ref(this.db, '.info/connected');
    const localPlayerRef = ref(this.db, `rooms/${roomId}/players/${playerId}`);
    const localHitsRef = ref(this.db, `rooms/${roomId}/hits/${playerId}`);
    this.unsubs.push(
      onValue(connectedRef, (snap) => {
        if (this.disposed || snap.val() !== true) return;
        void onDisconnect(localPlayerRef).remove().catch(() => {});
        void onDisconnect(localHitsRef).remove().catch(() => {});
        if (this.lastSyncedPlayer) {
          void set(localPlayerRef, {
            ...this.lastSyncedPlayer,
            updatedAt: fin(getServerNowMs(), Date.now()),
          }).catch(() => {});
        }
      })
    );

    const playersRef = ref(this.db, `rooms/${roomId}/players`);
    this.unsubs.push(
      onValue(playersRef, (snap) => {
        const raw =
          (snap.val() as Record<string, SyncedPlayerState | null> | null) || {};
        const filtered: Record<string, SyncedPlayerState> = {};
        const allValid: Record<string, SyncedPlayerState> = {};
        for (const [pid, p] of Object.entries(raw)) {
          if (
            p &&
            typeof p === 'object' &&
            typeof p.x === 'number' &&
            Number.isFinite(p.x) &&
            typeof p.y === 'number' &&
            Number.isFinite(p.y) &&
            typeof p.z === 'number' &&
            Number.isFinite(p.z) &&
            typeof p.hp === 'number' &&
            Number.isFinite(p.hp)
          ) {
            const normalizedKills =
              typeof p.kills === 'number' && Number.isFinite(p.kills) ? p.kills : 0;
            const normalizedDeaths =
              typeof p.deaths === 'number' && Number.isFinite(p.deaths) ? p.deaths : 0;
            const normalizedCaptures =
              typeof p.captures === 'number' && Number.isFinite(p.captures)
                ? p.captures
                : 0;
            const normalized: SyncedPlayerState = {
              ...p,
              team: normalizeTeamId(p.team),
              uniformColor: normalizeUniformColorId(p.uniformColor),
              hasArmor: p.hasArmor === undefined ? true : Boolean(p.hasArmor),
              hasBackpack:
                p.hasBackpack === undefined ? true : Boolean(p.hasBackpack),
              kills: normalizedKills,
              deaths: normalizedDeaths,
              captures: normalizedCaptures,
              score:
                typeof p.score === 'number' && Number.isFinite(p.score)
                  ? p.score
                  : computePlayerScore(normalizedKills, normalizedCaptures),
              pingMs:
                typeof p.pingMs === 'number' && Number.isFinite(p.pingMs)
                  ? p.pingMs
                  : 45,
              isDeployed: p.isDeployed === undefined ? true : Boolean(p.isDeployed),
              stance: normalizePlayerStance(p.stance, Boolean(p.crouching), Boolean(p.prone)),
              crouching: normalizePlayerStance(p.stance, Boolean(p.crouching), Boolean(p.prone)) === 'crouch',
              prone: normalizePlayerStance(p.stance, Boolean(p.crouching), Boolean(p.prone)) === 'prone',
              aiming: Boolean(p.isAiming ?? p.aiming),
              isAiming: Boolean(p.isAiming ?? p.aiming),
              sprinting: Boolean(p.isSprinting ?? p.sprinting),
              isSprinting: Boolean(p.isSprinting ?? p.sprinting),
              pitch: typeof p.pitch === 'number' && Number.isFinite(p.pitch) ? p.pitch : 0,
              animState: normalizeFirebaseAnimState(p.animState, p.hp),
            };
            allValid[pid] = normalized;
            if (pid !== this.playerId) {
              filtered[pid] = normalized;
            }
          }
        }
        handlers.onPlayersChange(filtered);
        handlers.onAllPlayersChange?.(allValid);
      })
    );

    const capturePointsRef = ref(this.db, `rooms/${roomId}/capturePoints`);
    this.unsubs.push(
      onValue(capturePointsRef, (snap) => {
        if (!handlers.onCapturePointsChange) return;
        const normalized = normalizeCapturePoints(
          snap.val() as Partial<Record<'A' | 'B' | 'C', Record<string, unknown>>> | null,
          getServerNowMs()
        );
        handlers.onCapturePointsChange(normalized);
      })
    );

    const matchRef = ref(this.db, `rooms/${roomId}/match`);
    this.unsubs.push(
      onValue(matchRef, (snap) => {
        if (!handlers.onMatchStateChange) return;
        const raw = (snap.val() as Partial<SyncedMatchState> | null) || {};
        const matchStartTime =
          typeof raw.matchStartTime === 'number' && Number.isFinite(raw.matchStartTime)
            ? raw.matchStartTime
            : this.joinedAtMs;
        const durationSec =
          typeof raw.durationSec === 'number' && Number.isFinite(raw.durationSec) && raw.durationSec > 0
            ? raw.durationSec
            : MATCH_DURATION_SEC;
        const roundNumber =
          typeof raw.roundNumber === 'number' && Number.isFinite(raw.roundNumber) && raw.roundNumber >= 1
            ? Math.round(raw.roundNumber)
            : 1;
        const dominationTeam =
          raw.dominationTeam === 'blue' || raw.dominationTeam === 'red'
            ? raw.dominationTeam
            : null;
        const dominationEndsAt =
          typeof raw.dominationEndsAt === 'number' && Number.isFinite(raw.dominationEndsAt)
            ? raw.dominationEndsAt
            : null;
        const blueScore =
          typeof raw.blueScore === 'number' && Number.isFinite(raw.blueScore)
            ? Math.max(0, Math.round(raw.blueScore))
            : 0;
        const redScore =
          typeof raw.redScore === 'number' && Number.isFinite(raw.redScore)
            ? Math.max(0, Math.round(raw.redScore))
            : 0;
        handlers.onMatchStateChange({
          matchStartTime,
          durationSec,
          roundNumber,
          endedAt: typeof raw.endedAt === 'number' ? raw.endedAt : null,
          dominationTeam,
          dominationEndsAt,
          blueScore,
          redScore,
        });
      })
    );

    const vehiclesRef = ref(this.db, `rooms/${roomId}/vehicles`);
    this.unsubs.push(
      onValue(vehiclesRef, (snap) => {
        const raw =
          (snap.val() as Record<string, SyncedGroundVehicleState | null> | null) ||
          {};
        const out: Record<number, SyncedGroundVehicleState> = {};
        for (const [k, v] of Object.entries(raw)) {
          const idx = Number(k);
          if (
            Number.isFinite(idx) &&
            v &&
            typeof v === 'object' &&
            typeof v.x === 'number' &&
            Number.isFinite(v.x) &&
            typeof v.y === 'number' &&
            Number.isFinite(v.y) &&
            typeof v.z === 'number' &&
            Number.isFinite(v.z) &&
            typeof v.hp === 'number' &&
            Number.isFinite(v.hp)
          ) {
            out[idx] = {
              ...v,
              yaw: fin(v.yaw, 0),
              speed: fin(v.speed, 0),
              steerAngle: fin(v.steerAngle, 0),
              turretYaw: fin(v.turretYaw ?? 0, 0),
              gunPitch: fin(v.gunPitch ?? 0, 0),
              respawnAt: fin(v.respawnAt ?? 0, 0),
              destroyed: Boolean(v.destroyed),
            };
          }
        }
        handlers.onGroundVehiclesChange(out);
      })
    );

    const aircraftsRef = ref(this.db, `rooms/${roomId}/aircrafts`);
    this.unsubs.push(
      onValue(aircraftsRef, (snap) => {
        const raw =
          (snap.val() as Record<string, SyncedAircraftState | null> | null) || {};
        const out: Record<number, SyncedAircraftState> = {};
        for (const [k, a] of Object.entries(raw)) {
          const idx = Number(k);
          if (
            Number.isFinite(idx) &&
            a &&
            typeof a === 'object' &&
            typeof a.x === 'number' &&
            Number.isFinite(a.x) &&
            typeof a.y === 'number' &&
            Number.isFinite(a.y) &&
            typeof a.z === 'number' &&
            Number.isFinite(a.z) &&
            typeof a.hp === 'number' &&
            Number.isFinite(a.hp)
          ) {
            out[idx] = {
              ...a,
              yaw: fin(a.yaw, 0),
              pitch: fin(a.pitch, 0),
              roll: fin(a.roll, 0),
              speed: fin(a.speed, 0),
              throttle: fin(a.throttle, 0),
              respawnAt: fin(a.respawnAt ?? 0, 0),
              destroyed: Boolean(a.destroyed),
            };
          }
        }
        handlers.onAircraftsChange(out);
      })
    );

    const eventsQuery = query(
      ref(this.db, `rooms/${roomId}/events`),
      limitToLast(24)
    );
    this.unsubs.push(
      onChildAdded(eventsQuery, (snap) => {
        const key = snap.key;
        const val = snap.val() as SyncedCombatEvent | null;
        if (!key || !val || this.seenEventIds.has(key)) return;
        this.seenEventIds.add(key);
        if (this.seenEventIds.size > 160) {
          const first = this.seenEventIds.values().next().value;
          if (first) this.seenEventIds.delete(first);
        }
        if (val.senderId === this.playerId) return;
        if (
          typeof val.createdAt !== 'number' ||
          !Number.isFinite(val.createdAt) ||
          val.createdAt < this.joinedAtMs - 500
        ) {
          return;
        }
        handlers.onCombatEvent({ ...val, id: key });
      })
    );

    const soundEventsQuery = query(
      ref(this.db, `rooms/${roomId}/sound_events`),
      limitToLast(24)
    );
    this.unsubs.push(
      onChildAdded(soundEventsQuery, (snap) => {
        const key = snap.key;
        const val = snap.val() as SyncedSoundEvent | null;
        if (!key || !val || this.seenSoundEventIds.has(key)) return;
        this.seenSoundEventIds.add(key);
        if (this.seenSoundEventIds.size > 160) {
          const first = this.seenSoundEventIds.values().next().value;
          if (first) this.seenSoundEventIds.delete(first);
        }

        const eventRef = ref(this.db, `rooms/${this.roomId}/sound_events/${key}`);
        const now = getServerNowMs();
        const isStale =
          typeof val.timestamp !== 'number' ||
          !Number.isFinite(val.timestamp) ||
          val.timestamp < this.joinedAtMs - 500 ||
          now - val.timestamp > 2600;

        if (isStale) {
          void remove(eventRef).catch(() => {});
          return;
        }

        // Schedule auto-cleanup so sound_events stays light and clean after all clients receive it
        const tid = window.setTimeout(() => {
          this.soundCleanupTimers.delete(tid);
          void remove(eventRef).catch(() => {});
        }, 2000);
        this.soundCleanupTimers.add(tid);

        if (val.senderId === this.playerId) return;
        if (
          typeof val.x === 'number' &&
          Number.isFinite(val.x) &&
          typeof val.y === 'number' &&
          Number.isFinite(val.y) &&
          typeof val.z === 'number' &&
          Number.isFinite(val.z) &&
          typeof val.soundType === 'string'
        ) {
          handlers.onSoundEvent?.({ ...val, id: key });
        }
      })
    );

    const hitsQuery = query(
      ref(this.db, `rooms/${roomId}/hits/${playerId}`),
      limitToLast(12)
    );
    this.unsubs.push(
      onChildAdded(hitsQuery, (snap) => {
        const key = snap.key;
        const val = snap.val() as SyncedPlayerHitEvent | null;
        if (!key || !val || this.seenHitIds.has(key)) return;
        this.seenHitIds.add(key);
        if (
          typeof val.createdAt !== 'number' ||
          !Number.isFinite(val.createdAt) ||
          val.createdAt < this.joinedAtMs - 500
        ) {
          void remove(
            ref(this.db, `rooms/${roomId}/hits/${playerId}/${key}`)
          ).catch(() => {});
          return;
        }
        handlers.onLocalPlayerHit({ ...val, id: key });
        void remove(
          ref(this.db, `rooms/${roomId}/hits/${playerId}/${key}`)
        ).catch(() => {});
      })
    );

    const killFeedQuery = query(
      ref(this.db, `rooms/${roomId}/kill_feed`),
      limitToLast(16)
    );
    this.unsubs.push(
      onChildAdded(killFeedQuery, (snap) => {
        const key = snap.key;
        const val = snap.val() as MultiplayerKillFeedEvent | null;
        if (!key || !val || this.seenKillFeedIds.has(key)) return;
        this.seenKillFeedIds.add(key);
        if (this.seenKillFeedIds.size > 120) {
          const first = this.seenKillFeedIds.values().next().value;
          if (first) this.seenKillFeedIds.delete(first);
        }
        const killRef = ref(this.db, `rooms/${this.roomId}/kill_feed/${key}`);
        const now = getServerNowMs();
        const isStale =
          typeof val.createdAt !== 'number' ||
          !Number.isFinite(val.createdAt) ||
          val.createdAt < this.joinedAtMs - 1000 ||
          now - val.createdAt > 4500;
        if (isStale) {
          void remove(killRef).catch(() => {});
          return;
        }
        const tid = window.setTimeout(() => {
          this.soundCleanupTimers.delete(tid);
          void remove(killRef).catch(() => {});
        }, 4200);
        this.soundCleanupTimers.add(tid);

        handlers.onKillFeedEvent?.({
          id: key,
          killerId: String(val.killerId || ''),
          killerName: String(val.killerName || 'مقاتل'),
          victimId: String(val.victimId || ''),
          victimName: String(val.victimName || 'خصم'),
          weaponId: val.weaponId ? String(val.weaponId) : undefined,
          createdAt: fin(val.createdAt, now),
        });
      })
    );

    const dronesRef = ref(this.db, `rooms/${roomId}/drones`);
    this.unsubs.push(
      onValue(dronesRef, (snap) => {
        if (!handlers.onDronesChange) return;
        const raw =
          (snap.val() as Record<string, SyncedDroneState | null> | null) || {};
        const now = getServerNowMs();
        const out: Record<string, SyncedDroneState> = {};
        for (const [id, d] of Object.entries(raw)) {
          if (
            d &&
            typeof d === 'object' &&
            d.ownerId !== this.playerId &&
            typeof d.x === 'number' &&
            Number.isFinite(d.x) &&
            typeof d.y === 'number' &&
            Number.isFinite(d.y) &&
            typeof d.z === 'number' &&
            Number.isFinite(d.z) &&
            now - fin(d.updatedAt, now) < 8000
          ) {
            out[id] = {
              ...d,
              id,
              yaw: fin(d.yaw, 0),
              pitch: fin(d.pitch, 0),
              roll: fin(d.roll, 0),
              targetX: fin(d.targetX, d.x),
              targetY: fin(d.targetY, d.y),
              targetZ: fin(d.targetZ, d.z),
            };
          }
        }
        handlers.onDronesChange(out);
      })
    );

    const ac130Ref = ref(this.db, `rooms/${roomId}/ac130`);
    this.unsubs.push(
      onValue(ac130Ref, (snap) => {
        if (!handlers.onAc130Change) return;
        const raw = snap.val() as SyncedAc130State | null;
        if (
          !raw ||
          typeof raw !== 'object' ||
          typeof raw.x !== 'number' ||
          !Number.isFinite(raw.x)
        ) {
          handlers.onAc130Change(null);
          return;
        }
        const parsedMode: SyncedAc130State['mode'] =
          raw.mode === 'orbit' ||
          raw.mode === 'ai_support' ||
          raw.mode === 'exiting' ||
          raw.mode === 'downed'
            ? raw.mode
            : 'parked';
        handlers.onAc130Change({
          mode: parsedMode,
          ownerId: raw.ownerId ? String(raw.ownerId) : null,
          pilotId: raw.pilotId ? String(raw.pilotId) : null,
          orbitAngle: fin(raw.orbitAngle, 0),
          x: fin(raw.x, 0),
          y: fin(raw.y, 115),
          z: fin(raw.z, 0),
          yaw: fin(raw.yaw, 0),
          pitch: fin(raw.pitch, 0),
          roll: fin(raw.roll, 0),
          aimYaw: fin(raw.aimYaw, 0),
          aimPitch: fin(raw.aimPitch, -0.55),
          timeLeft: fin(raw.timeLeft, 0),
          hitsTaken: fin(raw.hitsTaken, 0),
          flaresUsed: Boolean(raw.flaresUsed),
          updatedAt: fin(raw.updatedAt, Date.now()),
        });
      })
    );

    // Keep-alive full player sync every 6s (prevents partial { updatedAt } stubs if node was dropped)
    this.heartbeatTimer = window.setInterval(() => {
      if (this.disposed || !this.lastSyncedPlayer) return;
      try {
        void set(ref(this.db, `rooms/${roomId}/players/${playerId}`), {
          ...this.lastSyncedPlayer,
          updatedAt: fin(getServerNowMs(), Date.now()),
        }).catch(() => {});
      } catch {
        // Ignore transient sync failure
      }
    }, 6000);
  }

  public syncLocalPlayer(state: SyncedPlayerState, force = false) {
    if (this.disposed) return;
    const now = performance.now();
    if (!force && now - this.lastPlayerPushMs < 55) return;
    this.lastPlayerPushMs = now;
    try {
      const kills = fin(state.kills ?? 0, 0);
      const deaths = fin(state.deaths ?? 0, 0);
      const captures = fin(state.captures ?? 0, 0);
      const score =
        typeof state.score === 'number' && Number.isFinite(state.score)
          ? fin(state.score, 0)
          : computePlayerScore(kills, captures);
      const payload: SyncedPlayerState = {
        id: String(state.id),
        name: String(state.name),
        team: normalizeTeamId(state.team),
        classId: state.classId,
        weaponId: state.weaponId,
        weaponCamo: state.weaponCamo ?? 'classic',
        weaponOptic: state.weaponOptic ?? 'iron',
        uniformColor: normalizeUniformColorId(state.uniformColor),
        hasArmor: state.hasArmor === undefined ? true : Boolean(state.hasArmor),
        hasBackpack:
          state.hasBackpack === undefined ? true : Boolean(state.hasBackpack),
        ...(Array.isArray(state.purchasedWeapons)
          ? { purchasedWeapons: state.purchasedWeapons }
          : {}),
        ...(Array.isArray(state.purchasedVehicles)
          ? { purchasedVehicles: state.purchasedVehicles }
          : {}),
        kills,
        deaths,
        captures,
        score,
        pingMs:
          typeof state.pingMs === 'number' && Number.isFinite(state.pingMs)
            ? Math.max(1, Math.round(state.pingMs))
            : 45,
        isDeployed: state.isDeployed === undefined ? true : Boolean(state.isDeployed),
        x: fin(state.x),
        y: fin(state.y),
        z: fin(state.z),
        yaw: fin(state.yaw),
        pitch: fin(state.pitch),
        vx: fin(state.vx),
        vz: fin(state.vz),
        stance: normalizePlayerStance(state.stance, Boolean(state.crouching), Boolean(state.prone)),
        crouching: Boolean(state.crouching),
        prone: Boolean(state.prone),
        aiming: Boolean(state.isAiming ?? state.aiming),
        isAiming: Boolean(state.isAiming ?? state.aiming),
        grounded: Boolean(state.grounded),
        sprinting: Boolean(state.isSprinting ?? state.sprinting),
        isSprinting: Boolean(state.isSprinting ?? state.sprinting),
        animState: toSimpleFirebaseAnimState(state.animState, state.hp),
        hp: fin(state.hp, 100),
        vehicleKind: state.vehicleKind,
        vehicleIndex: fin(state.vehicleIndex, -1),
        jokrLockKind: state.jokrLockKind ?? null,
        jokrLockIndex:
          typeof state.jokrLockIndex === 'number'
            ? fin(state.jokrLockIndex, -1)
            : null,
        jokrLockLocked: Boolean(state.jokrLockLocked),
        updatedAt: fin(getServerNowMs(), Date.now()),
      };
      this.lastSyncedPlayer = payload;
      void set(
        ref(this.db, `rooms/${this.roomId}/players/${this.playerId}`),
        payload
      ).catch(() => {});
    } catch {
      // Never allow sync errors to halt the frame loop
    }
  }

  public updateLocalProfileFields(
    patch: Partial<
      Pick<
        SyncedPlayerState,
        'name' | 'weaponId' | 'classId' | 'uniformColor' | 'hasArmor' | 'hasBackpack' | 'pingMs'
      >
    >
  ) {
    if (this.disposed) return;
    try {
      const cleanPatch: Record<string, unknown> = {
        updatedAt: fin(getServerNowMs(), Date.now()),
      };
      if (patch.name !== undefined) cleanPatch.name = String(patch.name);
      if (patch.weaponId !== undefined) cleanPatch.weaponId = patch.weaponId;
      if (patch.classId !== undefined) cleanPatch.classId = patch.classId;
      if (patch.uniformColor !== undefined) {
        cleanPatch.uniformColor = normalizeUniformColorId(patch.uniformColor);
      }
      if (patch.hasArmor !== undefined) cleanPatch.hasArmor = Boolean(patch.hasArmor);
      if (patch.hasBackpack !== undefined) cleanPatch.hasBackpack = Boolean(patch.hasBackpack);
      if (patch.pingMs !== undefined && Number.isFinite(patch.pingMs)) {
        cleanPatch.pingMs = Math.max(1, Math.round(patch.pingMs));
      }
      if (this.lastSyncedPlayer) {
        this.lastSyncedPlayer = {
          ...this.lastSyncedPlayer,
          ...(cleanPatch as Partial<SyncedPlayerState>),
        };
      }
      void update(
        ref(this.db, `rooms/${this.roomId}/players/${this.playerId}`),
        cleanPatch
      ).catch(() => {});
    } catch {
      // Ignore
    }
  }

  public async switchPlayerTeam(nextTeam: TeamId): Promise<void> {
    if (this.disposed) return;
    const now = fin(getServerNowMs(), Date.now());
    if (this.lastSyncedPlayer) {
      this.lastSyncedPlayer = {
        ...this.lastSyncedPlayer,
        team: nextTeam,
        isDeployed: false,
        hp: 0,
        updatedAt: now,
      };
    }
    await update(ref(this.db, `rooms/${this.roomId}/players/${this.playerId}`), {
      team: nextTeam,
      isDeployed: false,
      hp: 0,
      updatedAt: now,
    });
  }

  public async deployPlayer(params: {
    classId: SoldierClassId;
    weaponId: WeaponId;
    x: number;
    y: number;
    z: number;
    yaw: number;
    pingMs?: number;
  }): Promise<void> {
    if (this.disposed) return;
    const now = fin(getServerNowMs(), Date.now());
    const patch: Record<string, unknown> = {
      classId: params.classId,
      weaponId: params.weaponId,
      x: fin(params.x, 4),
      y: fin(params.y, 0.2),
      z: fin(params.z, 432),
      yaw: fin(params.yaw, 0),
      hp: 100,
      isDeployed: true,
      vehicleKind: 'none',
      vehicleIndex: -1,
      animState: 'idle',
      updatedAt: now,
    };
    if (typeof params.pingMs === 'number' && Number.isFinite(params.pingMs)) {
      patch.pingMs = Math.max(1, Math.round(params.pingMs));
    }
    if (this.lastSyncedPlayer) {
      this.lastSyncedPlayer = {
        ...this.lastSyncedPlayer,
        ...(patch as Partial<SyncedPlayerState>),
      };
    }
    await update(ref(this.db, `rooms/${this.roomId}/players/${this.playerId}`), patch);
  }

  public syncCapturePoints(points: CapturePointsMap) {
    if (this.disposed) return;
    try {
      void set(ref(this.db, `rooms/${this.roomId}/capturePoints`), points).catch(
        () => {}
      );
    } catch {
      // Ignore
    }
  }

  public syncMatchScores(blueScore: number, redScore: number) {
    if (this.disposed) return;
    try {
      void update(ref(this.db, `rooms/${this.roomId}/match`), {
        blueScore: Math.max(0, Math.round(fin(blueScore, 0))),
        redScore: Math.max(0, Math.round(fin(redScore, 0))),
      }).catch(() => {});
    } catch {
      // Ignore transient write errors
    }
  }

  public async setTotalDomination(
    team: TeamId | null,
    endsAtMs: number | null
  ): Promise<void> {
    if (this.disposed) return;
    try {
      await update(ref(this.db, `rooms/${this.roomId}/match`), {
        dominationTeam: team,
        dominationEndsAt: endsAtMs !== null ? fin(endsAtMs, Date.now()) : null,
      });
    } catch {
      // Ignore transient write errors
    }
  }

  public async markMatchEnded(endedAtMs = getServerNowMs()): Promise<void> {
    if (this.disposed) return;
    try {
      await update(ref(this.db, `rooms/${this.roomId}/match`), {
        endedAt: fin(endedAtMs, Date.now()),
      });
    } catch {
      // Ignore transient write errors
    }
  }

  public async restartMatchRound(currentRoundNumber = 1): Promise<void> {
    if (this.disposed) return;
    const now = fin(getServerNowMs(), Date.now());
    const playersSnap = await get(ref(this.db, `rooms/${this.roomId}/players`));
    const rawPlayers =
      (playersSnap.val() as Record<string, SyncedPlayerState | null> | null) || {};
    const updates: Record<string, unknown> = {
      match: {
        matchStartTime: now,
        durationSec: MATCH_DURATION_SEC,
        roundNumber: Math.max(1, Math.round(currentRoundNumber)) + 1,
        endedAt: null,
        dominationTeam: null,
        dominationEndsAt: null,
        blueScore: 0,
        redScore: 0,
      },
      capturePoints: createInitialCapturePoints(now),
      kill_feed: null,
    };
    for (const [pid, p] of Object.entries(rawPlayers)) {
      if (!p || typeof p !== 'object') continue;
      updates[`players/${pid}/kills`] = 0;
      updates[`players/${pid}/deaths`] = 0;
      updates[`players/${pid}/captures`] = 0;
      updates[`players/${pid}/score`] = 0;
      updates[`players/${pid}/hp`] = 0;
      updates[`players/${pid}/isDeployed`] = false;
      updates[`players/${pid}/vehicleKind`] = 'none';
      updates[`players/${pid}/vehicleIndex`] = -1;
      updates[`players/${pid}/updatedAt`] = now;
    }
    await update(ref(this.db, `rooms/${this.roomId}`), updates);
  }

  public syncGroundVehicle(
    index: number,
    state: SyncedGroundVehicleState,
    force = false
  ) {
    if (this.disposed || !Number.isFinite(index)) return;
    const now = performance.now();
    if (!force && now - this.lastVehiclePushMs < 55) return;
    this.lastVehiclePushMs = now;
    try {
      const driverRef = ref(
        this.db,
        `rooms/${this.roomId}/vehicles/${index}/driverId`
      );
      if (state.driverId === this.playerId && this.armedVehicleDisconnectIdx !== index) {
        this.armedVehicleDisconnectIdx = index;
        void onDisconnect(driverRef).set(null).catch(() => {});
      }
      const payload: SyncedGroundVehicleState = {
        index: fin(index),
        driverId: state.driverId ? String(state.driverId) : null,
        x: fin(state.x),
        y: fin(state.y),
        z: fin(state.z),
        yaw: fin(state.yaw),
        speed: fin(state.speed),
        steerAngle: fin(state.steerAngle),
        turretYaw: fin(state.turretYaw ?? 0, 0),
        gunPitch: fin(state.gunPitch ?? 0, 0),
        lightsOn: Boolean(state.lightsOn),
        hp: fin(state.hp, 300),
        maxHp: fin(state.maxHp ?? 300, 300),
        destroyed: Boolean(state.destroyed),
        respawnAt: fin(state.respawnAt ?? 0, 0),
        updatedAt: fin(getServerNowMs(), Date.now()),
      };
      void set(
        ref(this.db, `rooms/${this.roomId}/vehicles/${index}`),
        payload
      ).catch(() => {});
    } catch {
      // Never allow sync errors to halt the frame loop
    }
  }

  public releaseGroundVehicle(index: number) {
    if (this.disposed || !Number.isFinite(index)) return;
    try {
      if (this.armedVehicleDisconnectIdx === index) {
        this.armedVehicleDisconnectIdx = null;
        void onDisconnect(
          ref(this.db, `rooms/${this.roomId}/vehicles/${index}/driverId`)
        )
          .cancel()
          .catch(() => {});
      }
      void update(ref(this.db, `rooms/${this.roomId}/vehicles/${index}`), {
        driverId: null,
        speed: 0,
        updatedAt: fin(getServerNowMs(), Date.now()),
      }).catch(() => {});
    } catch {
      // Ignore
    }
  }

  public syncAircraft(
    index: number,
    state: SyncedAircraftState,
    force = false
  ) {
    if (this.disposed || !Number.isFinite(index)) return;
    const now = performance.now();
    if (!force && now - this.lastAircraftPushMs < 55) return;
    this.lastAircraftPushMs = now;
    try {
      const pilotRef = ref(
        this.db,
        `rooms/${this.roomId}/aircrafts/${index}/pilotId`
      );
      if (state.pilotId === this.playerId && this.armedAircraftDisconnectIdx !== index) {
        this.armedAircraftDisconnectIdx = index;
        void onDisconnect(pilotRef).set(null).catch(() => {});
      }
      const payload: SyncedAircraftState = {
        index: fin(index),
        pilotId: state.pilotId ? String(state.pilotId) : null,
        x: fin(state.x),
        y: fin(state.y),
        z: fin(state.z),
        yaw: fin(state.yaw),
        pitch: fin(state.pitch),
        roll: fin(state.roll),
        speed: fin(state.speed),
        throttle: fin(state.throttle),
        gearDown: Boolean(state.gearDown),
        hp: fin(state.hp, 500),
        maxHp: fin(state.maxHp ?? 500, 500),
        destroyed: Boolean(state.destroyed),
        respawnAt: fin(state.respawnAt ?? 0, 0),
        updatedAt: fin(getServerNowMs(), Date.now()),
      };
      void set(
        ref(this.db, `rooms/${this.roomId}/aircrafts/${index}`),
        payload
      ).catch(() => {});
    } catch {
      // Never allow sync errors to halt the frame loop
    }
  }

  public releaseAircraft(index: number) {
    if (this.disposed || !Number.isFinite(index)) return;
    try {
      if (this.armedAircraftDisconnectIdx === index) {
        this.armedAircraftDisconnectIdx = null;
        void onDisconnect(
          ref(this.db, `rooms/${this.roomId}/aircrafts/${index}/pilotId`)
        )
          .cancel()
          .catch(() => {});
      }
      void update(ref(this.db, `rooms/${this.roomId}/aircrafts/${index}`), {
        pilotId: null,
        throttle: 0,
        updatedAt: fin(getServerNowMs(), Date.now()),
      }).catch(() => {});
    } catch {
      // Ignore
    }
  }

  public syncDrone(state: SyncedDroneState, force = false) {
    if (this.disposed || !state.id) return;
    const now = performance.now();
    if (!force && now - this.lastDronePushMs < 55) return;
    this.lastDronePushMs = now;
    try {
      const dRef = ref(this.db, `rooms/${this.roomId}/drones/${state.id}`);
      if (!this.armedDroneDisconnectIds.has(state.id)) {
        this.armedDroneDisconnectIds.add(state.id);
        void onDisconnect(dRef).remove().catch(() => {});
      }
      void set(dRef, {
        id: String(state.id),
        ownerId: String(this.playerId),
        x: fin(state.x),
        y: fin(state.y),
        z: fin(state.z),
        yaw: fin(state.yaw),
        pitch: fin(state.pitch),
        roll: fin(state.roll),
        phase: state.phase,
        targetX: fin(state.targetX),
        targetY: fin(state.targetY),
        targetZ: fin(state.targetZ),
        updatedAt: fin(getServerNowMs(), Date.now()),
      }).catch(() => {});
    } catch {
      // Ignore transient failure
    }
  }

  public removeDrone(droneId: string) {
    if (this.disposed || !droneId) return;
    try {
      const dRef = ref(this.db, `rooms/${this.roomId}/drones/${droneId}`);
      if (this.armedDroneDisconnectIds.delete(droneId)) {
        void onDisconnect(dRef).cancel().catch(() => {});
      }
      void remove(dRef).catch(() => {});
    } catch {
      // Ignore
    }
  }

  public syncAc130(state: SyncedAc130State, force = false) {
    if (this.disposed) return;
    const now = performance.now();
    if (!force && now - this.lastAc130PushMs < 55) return;
    this.lastAc130PushMs = now;
    try {
      void set(ref(this.db, `rooms/${this.roomId}/ac130`), {
        mode: state.mode,
        ownerId: state.ownerId ? String(state.ownerId) : null,
        pilotId: state.pilotId ? String(state.pilotId) : null,
        orbitAngle: fin(state.orbitAngle),
        x: fin(state.x),
        y: fin(state.y),
        z: fin(state.z),
        yaw: fin(state.yaw),
        pitch: fin(state.pitch),
        roll: fin(state.roll),
        aimYaw: fin(state.aimYaw),
        aimPitch: fin(state.aimPitch),
        timeLeft: fin(state.timeLeft),
        hitsTaken: fin(state.hitsTaken, 0),
        flaresUsed: Boolean(state.flaresUsed),
        updatedAt: fin(getServerNowMs(), Date.now()),
      }).catch(() => {});
    } catch {
      // Ignore transient failure
    }
  }

  public emitCombatEvent(
    ev: Omit<SyncedCombatEvent, 'id' | 'senderId' | 'createdAt'>
  ) {
    if (this.disposed) return;
    try {
      const eventsRef = ref(this.db, `rooms/${this.roomId}/events`);
      const itemRef = push(eventsRef);
      const cleanPayload: Record<string, string | number | boolean> = {
        kind: ev.kind,
        ox: fin(ev.ox),
        oy: fin(ev.oy),
        oz: fin(ev.oz),
        dx: fin(ev.dx),
        dy: fin(ev.dy, 1),
        dz: fin(ev.dz),
        senderId: String(this.playerId),
        createdAt: fin(getServerNowMs(), Date.now()),
      };
      if (ev.weaponId) cleanPayload.weaponId = String(ev.weaponId);
      if (ev.airMissileType) cleanPayload.airMissileType = String(ev.airMissileType);
      if (typeof ev.carrierSpeed === 'number') {
        cleanPayload.carrierSpeed = fin(ev.carrierSpeed);
      }
      if (ev.debrisKind) cleanPayload.debrisKind = String(ev.debrisKind);
      if (typeof ev.blastRadius === 'number') {
        cleanPayload.blastRadius = fin(ev.blastRadius);
      }
      if (ev.targetKind) cleanPayload.targetKind = String(ev.targetKind);
      if (typeof ev.targetIndex === 'number') {
        cleanPayload.targetIndex = fin(ev.targetIndex, -1);
      }
      void set(itemRef, cleanPayload).catch(() => {});
    } catch {
      // Never allow sync errors to halt the frame loop
    }
  }

  public emitSoundEvent(
    soundType: SpatialSoundType,
    x: number,
    y: number,
    z: number
  ) {
    if (this.disposed) return;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
    try {
      const soundEventsRef = ref(this.db, `rooms/${this.roomId}/sound_events`);
      const itemRef = push(soundEventsRef);
      const payload: SyncedSoundEvent = {
        soundType,
        x: fin(x),
        y: fin(y),
        z: fin(z),
        senderId: String(this.playerId),
        timestamp: fin(getServerNowMs(), Date.now()),
      };
      void set(itemRef, payload).catch(() => {});
      const tid = window.setTimeout(() => {
        this.soundCleanupTimers.delete(tid);
        void remove(itemRef).catch(() => {});
      }, 2200);
      this.soundCleanupTimers.add(tid);
    } catch {
      // Never allow sync errors to halt the frame loop
    }
  }

  public emitPlayerHit(
    targetPlayerId: string,
    damage: number,
    hitZone?: HitZone,
    attackerName?: string,
    weaponId?: string
  ) {
    if (this.disposed || !targetPlayerId || !Number.isFinite(damage) || damage <= 0) {
      return;
    }
    try {
      const hitRef = push(
        ref(this.db, `rooms/${this.roomId}/hits/${targetPlayerId}`)
      );
      const payload: Record<string, string | number> = {
        targetId: String(targetPlayerId),
        attackerId: String(this.playerId),
        damage: fin(damage),
        createdAt: fin(getServerNowMs(), Date.now()),
      };
      if (hitZone) payload.hitZone = hitZone;
      if (attackerName) payload.attackerName = String(attackerName);
      if (weaponId) payload.weaponId = String(weaponId);
      void set(hitRef, payload).catch(() => {});
    } catch {
      // Never allow sync errors to halt the frame loop
    }
  }

  public emitKillFeedEvent(
    killerId: string,
    killerName: string,
    victimId: string,
    victimName: string,
    weaponId?: string
  ) {
    if (this.disposed || !killerId || !victimId) return;
    try {
      const kfRef = ref(this.db, `rooms/${this.roomId}/kill_feed`);
      const itemRef = push(kfRef);
      const payload: Record<string, string | number> = {
        killerId: String(killerId),
        killerName: String(killerName || 'مقاتل'),
        victimId: String(victimId),
        victimName: String(victimName || 'خصم'),
        createdAt: fin(getServerNowMs(), Date.now()),
      };
      if (weaponId) payload.weaponId = String(weaponId);
      void set(itemRef, payload).catch(() => {});
      const tid = window.setTimeout(() => {
        this.soundCleanupTimers.delete(tid);
        void remove(itemRef).catch(() => {});
      }, 4200);
      this.soundCleanupTimers.add(tid);
    } catch {
      // Never allow sync errors to halt the frame loop
    }
  }

  public destroyGroundVehicleOrDamage(
    index: number,
    nextHp: number,
    destroyed: boolean,
    fallbackPos: { x: number; y: number; z: number; yaw: number },
    maxHp?: number
  ) {
    if (this.disposed || !Number.isFinite(index)) return;
    try {
      const now = fin(getServerNowMs(), Date.now());
      const payload: Record<string, string | number | boolean | null> = {
        index: fin(index),
        x: fin(fallbackPos.x),
        y: fin(fallbackPos.y),
        z: fin(fallbackPos.z),
        yaw: fin(fallbackPos.yaw),
        hp: Math.max(0, fin(nextHp)),
        destroyed: Boolean(destroyed),
        respawnAt: destroyed ? now + VEHICLE_RESPAWN_MS : 0,
        updatedAt: now,
      };
      if (typeof maxHp === 'number') payload.maxHp = fin(maxHp, 300);
      if (destroyed) payload.driverId = null;
      void update(ref(this.db, `rooms/${this.roomId}/vehicles/${index}`), payload).catch(
        () => {}
      );
    } catch {
      // Ignore
    }
  }

  public destroyAircraftOrDamage(
    index: number,
    nextHp: number,
    destroyed: boolean,
    fallbackState: { x: number; y: number; z: number; yaw: number },
    maxHp?: number
  ) {
    if (this.disposed || !Number.isFinite(index)) return;
    try {
      const now = fin(getServerNowMs(), Date.now());
      const payload: Record<string, string | number | boolean | null> = {
        index: fin(index),
        x: fin(fallbackState.x),
        y: fin(fallbackState.y),
        z: fin(fallbackState.z),
        yaw: fin(fallbackState.yaw),
        hp: Math.max(0, fin(nextHp)),
        destroyed: Boolean(destroyed),
        respawnAt: destroyed ? now + VEHICLE_RESPAWN_MS : 0,
        updatedAt: now,
      };
      if (typeof maxHp === 'number') payload.maxHp = fin(maxHp, 500);
      if (destroyed) payload.pilotId = null;
      void update(ref(this.db, `rooms/${this.roomId}/aircrafts/${index}`), payload).catch(
        () => {}
      );
    } catch {
      // Ignore
    }
  }

  public dispose() {
    this.disposed = true;
    for (const u of this.unsubs) {
      try {
        u();
      } catch {
        // Ignore
      }
    }
    this.unsubs = [];
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    this.soundCleanupTimers.forEach((tid) => {
      window.clearTimeout(tid);
    });
    this.soundCleanupTimers.clear();
    this.armedDroneDisconnectIds.forEach((droneId) => {
      void onDisconnect(ref(this.db, `rooms/${this.roomId}/drones/${droneId}`))
        .cancel()
        .catch(() => {});
    });
    this.armedDroneDisconnectIds.clear();
  }
}
