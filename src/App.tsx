import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Pause,
  Shield,
  SlidersHorizontal,
} from 'lucide-react';
import { Ac130HudOverlay } from './components/Ac130HudOverlay';
import { BloodVignetteOverlay } from './components/BloodVignetteOverlay';
import { CampViewport } from './components/CampViewport';
import {
  PauseMenuModal,
  QuickWeaponDrawer,
  SHORT_WEAPON_LABELS,
} from './components/CombatHudOverlays';
import { ControlCustomizerOverlay } from './components/ControlCustomizerOverlay';
import { DroneFpvOverlay } from './components/DroneFpvOverlay';
import { FlightHudOverlay } from './components/FlightHudOverlay';
import { JeepHudOverlay } from './components/JeepHudOverlay';
import { JokrScopeOverlay } from './components/JokrScopeOverlay';
import { LiveTacticalRadar } from './components/LiveTacticalRadar';
import { MainMenuOverlay } from './components/MainMenuOverlay';
import { MobileJoystick } from './components/MobileJoystick';
import {
  ActiveCaptureHudState,
  MultiplayerCombatHud,
} from './components/MultiplayerCombatHud';
import { MultiplayerDeployOverlay } from './components/MultiplayerDeployOverlay';
import { MultiplayerTeamSelectOverlay } from './components/MultiplayerTeamSelectOverlay';
import { RegularArmyLoadoutOverlay } from './components/RegularArmyLoadoutOverlay';
import { MultiplayerLobbyOverlay } from './components/MultiplayerLobbyOverlay';
import { MatchEndMvpOverlay } from './components/MatchEndMvpOverlay';
import { StartupUpdateGate } from './components/StartupUpdateGate';
import { SquadCompassStrip } from './components/SquadCompassStrip';
import { WeaponCalibrationPanel } from './components/WeaponCalibrationPanel';
import { WhizVignetteOverlay } from './components/WhizVignetteOverlay';
import {
  HandGripSocketTuning,
  HandGripSocketTuningKey,
  PerWeaponHandGripSocketTuningMap,
  loadPerWeaponHandGripSocketTuning,
  resolveWeaponHandGripTuning,
  savePerWeaponHandGripSocketTuning,
} from './scene/handGripSocket';
import {
  APP_VERSION,
  buildCacheBustUpdateUrl,
  ensureInitialInstalledVersion,
  getInstalledGameVersion,
  normalizeVersionString,
  shouldTriggerOtaUpdate,
} from './config/appVersion';
import {
  OtaProgressSnapshot,
  downloadAndInstallOtaUpdate,
} from './utils/smartOtaUpdater';
import { MathUtils } from 'three';
import {
  CONTROL_LAYOUT_STORAGE_KEY,
  ControlLayoutConfig,
  DEFAULT_CONTROL_LAYOUT,
  FIRE_ANCHOR_BOTTOM_PX,
  FIRE_ANCHOR_RIGHT_PX,
  FIRE_BUTTON_SIZE_PX,
  THUMB_ARC_RADIUS_PX,
  computeThumbArcButtonOffset,
  getControlFixedStyle,
  loadControlLayout,
  loadControlLayoutFromIndexedDB,
  saveControlLayout,
  saveControlLayoutToIndexedDB,
} from './utils/controlLayout';
import { triggerHaptic } from './utils/haptics';
import {
  PreloadProgressSnapshot,
  preloadAllGameAssets,
} from './utils/offlineAssetCache';
import {
  exitAppFullscreen,
  getFullscreenElement,
  isFullscreenActive,
  lockLandscapeIfMobile,
  requestAppFullscreen,
  shouldIgnoreAutoFullscreenTarget,
  subscribeFullscreenChange,
  tryHideNativeSystemBars,
} from './utils/fullscreen';
import {
  CSS_LANDSCAPE_DATA_ATTR,
  getLiveClientToLogical,
  isTouchMobileDevice,
} from './utils/landscapeOrientation';
import { computeUnifiedLoadProgress } from './utils/loadingProgress';
import { StartupLoadingScreen } from './components/StartupLoadingScreen';
import { OnlineLoadingScreen } from './components/OnlineLoadingScreen';
import {
  DEFAULT_CURRENCY,
  DEFAULT_GRAPHICS_SETTINGS,
  DEFAULT_PURCHASED_VEHICLES,
  DEFAULT_PURCHASED_WEAPONS,
  MP_KILL_CURRENCY_REWARD,
  MP_KILL_XP_REWARD,
  SavedPlayerProfile,
  attemptPurchaseVehicle,
  attemptPurchaseWeapon,
  loadPlayerProfile,
  loadPlayerProfileFromIndexedDb,
  mergePlayerProgress,
  savePlayerProfileSync,
  savePlayerProfileToIndexedDb,
} from './utils/playerProfile';
import { useOrientationViewport } from './utils/useViewportSize';
import { WEAPON_CATALOG_ORDER, WEAPON_SPECS } from './scene/weaponsModel';
import { groundHeightAt } from './scene/terrain';
import {
  MultiplayerRoomSession,
  createMultiplayerRoom,
  ensureAnonymousAuth,
  fetchAndEnsureAppConfig,
  fetchActiveMultiplayerRooms,
  fetchRemotePlayerProgress,
  getCachedAuthUid,
  getLocalClientId,
  getServerNowMs,
  joinMultiplayerRoom,
  leaveMultiplayerRoom,
  measureRtdbPingMs,
  syncRemotePlayerProgress,
} from './multiplayer/firebaseSync';
import {
  KILL_FEED_DURATION_MS,
  MATCH_DURATION_SEC,
  MATCH_LOSS_COINS,
  MATCH_WIN_COINS,
  NEW_ROUND_COUNTDOWN_SEC,
  checkAllPointsCapturedWinner,
  computeDominationRemainingSec,
  computeMatchRemainingSec,
  createInitialCapturePoints,
  getWeaponSoldierClass,
  isSpawnPointAvailable,
  normalizeUniformColorId,
  pickRandomCampSpawn,
  resolveMatchWinner,
} from './multiplayer/roomLogic';
import { getSpawnCoordinatesWithJitter } from './multiplayer/tacticalMap';
import {
  makeMultiTouchTapProps,
  safeSetPointerCapture,
} from './utils/multiTouch';
import {
  Ac130HudSnapshot,
  AircraftHudSnapshot,
  CapturePointsMap,
  DroneHudSnapshot,
  GameState,
  GraphicsQuality,
  GraphicsSettingsConfig,
  HitZone,
  JeepHudSnapshot,
  JokrHudSnapshot,
  JoystickInput,
  LocalHealthHudSnapshot,
  LookSensitivity,
  MobileSettingsConfig,
  MultiplayerKillFeedEvent,
  MultiplayerRoomSummary,
  MultiplayerScoreboardEntry,
  OutOfBoundsHudState,
  PlayerControlsBridge,
  PurchasableVehicleId,
  ScreenMode,
  SoldierClassId,
  SpawnPointId,
  SpottedEnemyBlip,
  SyncedMatchState,
  SyncedPlayerState,
  TeamId,
  UniformColorId,
  WeaponCamo,
  WeaponId,
  WeaponOptic,
} from './types/controls';

function getCardinalArabic(deg: number): string {
  const dirs = [
    'شمال',
    'شمال شرق',
    'شرق',
    'جنوب شرق',
    'جنوب',
    'جنوب غرب',
    'غرب',
    'شمال غرب',
  ];
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return dirs[idx];
}

function TacticalScopeIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-6 h-6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="8" strokeOpacity="0.85" />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
      <path d="M12 2v5.5M12 16.5V22M2 12h5.5M16.5 12H22" />
    </svg>
  );
}

function TacticalFireIcon() {
  return (
    <svg
      viewBox="0 0 28 28"
      className="w-8 h-8 sm:w-9 sm:h-9"
      fill="none"
      aria-hidden="true"
    >
      {/* Glowing tactical bullet + directional blast rays */}
      <path
        d="M14 4.5c2.2 0 3.6 3.1 3.6 6.8v7.2h-7.2v-7.2C10.4 7.6 11.8 4.5 14 4.5z"
        fill="currentColor"
        fillOpacity="0.95"
      />
      <rect x="9.6" y="19.6" width="8.8" height="2.8" rx="0.8" fill="currentColor" />
      <path
        d="M5.5 10.5L8 12M22.5 10.5L20 12M4.5 15.5h3M20.5 15.5h3"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeOpacity="0.75"
      />
    </svg>
  );
}

function TacticalJumpIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-6 h-6"
      fill="currentColor"
      aria-hidden="true"
    >
      {/* Clear Jumping / Vaulting Soldier Silhouette */}
      <circle cx="14.5" cy="4.8" r="2.1" />
      <path d="M11 8.5c.4-.9 1.4-1.3 2.3-1l2.8.9 2.3-1.4a1 1 0 1 1 1.1 1.7l-2.7 1.7a1 1 0 0 1-.9.1l-1.5-.5-1.1 3 2.8 2.4a1 1 0 0 1 .3 1.1l-1 3.3a1 1 0 1 1-1.9-.6l.8-2.6-3-2.5-2 2.8a1 1 0 1 1-1.6-1.2l2.4-3.4 1-3.5-2.1 1.1a1 1 0 1 1-.9-1.8l3-1.2z" />
    </svg>
  );
}

function TacticalProneIcon() {
  return (
    <svg
      viewBox="0 0 28 24"
      className="w-7 h-6"
      fill="currentColor"
      aria-hidden="true"
    >
      {/* Prone Soldier Silhouette Aiming Rifle */}
      <circle cx="18.2" cy="12.2" r="2.1" />
      <path d="M2.5 16.8c0-.9.7-1.6 1.6-1.6h8.2l3.8-1.1c.9-.2 1.8.2 2.2 1l1.2 1.2h3.5a.8.8 0 0 1 0 1.6h-4.2l-1.4-.9-4.1.9H4.1a1.6 1.6 0 0 1-1.6-1.1z" />
      <rect x="19.5" y="13.8" width="6.2" height="1.4" rx="0.6" />
    </svg>
  );
}

function TacticalCrouchIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-6 h-6"
      fill="currentColor"
      aria-hidden="true"
    >
      {/* Clear Crouching Soldier Silhouette */}
      <circle cx="13.5" cy="5.5" r="2.3" />
      <path d="M9.5 10.2c0-1.1.9-2 2-2h3.4c.9 0 1.7.6 1.9 1.5l1.1 3.6a1.1 1.1 0 0 1-2.1.6l-.7-2.2-1.8.2-1 2.7 3.4 1.9a1.2 1.2 0 0 1 .6 1.1v2.6a1.2 1.2 0 0 1-2.4 0v-1.9l-3.9-2.1a1.5 1.5 0 0 1-.7-1.8l1.2-3.2-2.2 1.4v3.4a1.1 1.1 0 1 1-2.2 0v-4c0-.4.2-.8.6-1l2.3-1.4z" />
    </svg>
  );
}

function TacticalReloadIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-5 h-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4.6 11a7.6 7.6 0 0 1 12.6-4.4l1.5 1.4" />
      <path d="M18.8 4.4v3.8h-3.8" />
      <path d="M19.4 13a7.6 7.6 0 0 1-12.6 4.4l-1.5-1.4" />
      <path d="M5.2 19.6v-3.8h3.8" />
    </svg>
  );
}

function TacticalRifleIcon({ className = 'w-11 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 56 22"
      className={className}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M2 8.2h7.5l2.2-2.1h14.2V4.5h6.5v1.6h8.2v1.6H53v2.1H40.6v1.6h-6.8l-1.4 6.1h-3.1l1-6.1H24l-1.9 4.9h-2.9l1.3-4.9h-5.8L11 15.8H7.2l1.1-4.1H2V8.2z" />
    </svg>
  );
}

function TacticalPistolIcon({ className = 'w-8 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 22"
      className={className}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M5 5.5h24v3.6h-9.5l-1.2 1.8h-2.6l-2.4 8.2H8.4l2.1-8.8H5V5.5z" />
      <path d="M14.2 10.6h4.2l-.8 2.6h-3.9z" fillOpacity="0.45" />
    </svg>
  );
}

function TacticalLauncherIcon({ className = 'w-12 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 60 22"
      className={className}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M4 8.5l4 1.6h12v-.9h18v1.1h7.5l7.5-2.6v6.6l-7.5-2.6H38v1.1H27.2l-1.4 4.6h-2.7l.9-4.6h-4v3.8h-2.5v-3.8H8L4 13.5v-5z" />
    </svg>
  );
}

export default function App() {
  const saved = useMemo(() => loadPlayerProfile(), []);
  const localPlayerId = useMemo(() => getLocalClientId(), []);

  const controlsRef = useRef<PlayerControlsBridge>({
    joystick: { x: 0, y: 0, active: false },
    aiming: false,
    crouching: false,
    prone: false,
    lean: 0,
    jumpRequested: false,
    resetRequested: false,
    firing: false,
    fireTapQueued: false,
    reloadRequested: false,
    pendingLookDx: 0,
    pendingLookDy: 0,
    pendingGyroDx: 0,
    pendingGyroDy: 0,
    headingDeg: 0,
    insideCamp: true,
    flightThrottle: 0,
    flightPitch: 0,
    flightRoll: 0,
    flightFireMg: false,
    flightFireMissileRequested: false,
    flightMissileTypeToggleRequested: false,
    flightFlaresRequested: false,
    flightGearToggleRequested: false,
    flightCameraToggleRequested: false,
    flightEnterExitRequested: false,
    jeepThrottle: 0,
    jeepBrake: 0,
    jeepSteer: 0,
    jeepFireMg: false,
    jeepSmokeRequested: false,
    jeepEnterExitRequested: false,
    jeepCameraToggleRequested: false,
    jeepLightsToggleRequested: false,
    jeepHornRequested: false,
    jeepThermalToggleRequested: false,
    droneLaunchRequested: false,
    droneLaunchFromTruckRequested: false,
    droneDetonateRequested: false,
    droneFireAndForgetRequested: false,
    droneReturnToTruckRequested: false,
    droneAltInput: 0,
    droneHoverLock: false,
    droneBoost: false,
    droneThermalToggleRequested: false,
    droneZoomToggleRequested: false,
    droneCameraToggleRequested: false,
    ac130ActivateRequested: false,
    ac130ExitRequested: false,
    ac130Weapon: '105mm',
    ac130Fire: false,
    ac130ThermalToggleRequested: false,
    ac130AimDx: 0,
    ac130AimDy: 0,
  });

  const [installedVersion, setInstalledVersion] = useState<string>(() =>
    getInstalledGameVersion()
  );
  const [calibrationOpen, setCalibrationOpen] = useState<boolean>(false);
  const [weaponTuningMap, setWeaponTuningMap] = useState<PerWeaponHandGripSocketTuningMap>(() =>
    loadPerWeaponHandGripSocketTuning()
  );
  const handleCalibrationChange = useCallback(
    (key: HandGripSocketTuningKey, next: HandGripSocketTuning) => {
      setWeaponTuningMap((prev) => {
        const updated = { ...prev, [key]: next };
        savePerWeaponHandGripSocketTuning(updated);
        return updated;
      });
    },
    []
  );
  const handleCalibrationSave = useCallback(
    (key: HandGripSocketTuningKey, next: HandGripSocketTuning) => {
      setWeaponTuningMap((prev) => {
        const updated = { ...prev, [key]: next };
        savePerWeaponHandGripSocketTuning(updated);
        return updated;
      });
    },
    []
  );
  const handleCalibrationReset = useCallback((key: HandGripSocketTuningKey) => {
    setWeaponTuningMap((prev) => {
      const updated = { ...prev };
      delete updated[key];
      savePerWeaponHandGripSocketTuning(updated);
      return updated;
    });
  }, []);

  const [updateGate, setUpdateGate] = useState<{
    status: 'checking' | 'updating' | 'allowed';
    currentVersion: string;
    latestVersion: string;
    updateMessage: string;
    updateUrl: string;
    otaProgress: OtaProgressSnapshot | null;
  }>(() => {
    const initialVer = ensureInitialInstalledVersion();
    const isOfflineBoot =
      typeof navigator !== 'undefined' && navigator.onLine === false;
    return {
      status: isOfflineBoot ? 'allowed' : 'checking',
      currentVersion: initialVer,
      latestVersion: initialVer,
      updateMessage: '',
      updateUrl: '',
      otaProgress: null,
    };
  });
  const [sceneLoadProgress, setSceneLoadProgress] = useState<number>(6);
  const [loadingTimedOut, setLoadingTimedOut] = useState<boolean>(false);
  const [loadingOverlayDismissed, setLoadingOverlayDismissed] = useState<boolean>(false);
  const [loadingFadingOut, setLoadingFadingOut] = useState<boolean>(false);
  const [loadingVisualDone, setLoadingVisualDone] = useState<boolean>(false);
  const handleLoadingVisualComplete = useCallback(() => {
    setLoadingVisualDone(true);
  }, []);
  const maxDisplayedLoadPctRef = useRef<number>(1);
  const [assetPreloadState, setAssetPreloadState] = useState<PreloadProgressSnapshot>({
    percent: 0,
    completedCount: 0,
    totalCount: 0,
    loadedBytes: 0,
    totalBytes: 0,
    currentLabelAr: 'جاري التحميل',
    cacheHits: 0,
    localHits: 0,
    networkDownloads: 0,
    failedCount: 0,
    allFromCache: true,
    done: false,
  });

  useEffect(() => {
    let active = true;
    void preloadAllGameAssets(
      (snap) => {
        if (!active) return;
        setAssetPreloadState(snap);
      },
      undefined,
      { waitForOptional: true }
    );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const isLocalDevHost =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1' ||
        window.location.hostname === '[::1]' ||
        window.location.hostname.startsWith('ais-dev-'));

    // Offline or local dev server: launch immediately from local files with zero delay
    if (
      isLocalDevHost ||
      (typeof navigator !== 'undefined' && navigator.onLine === false)
    ) {
      setUpdateGate((prev) =>
        prev.status === 'checking' ? { ...prev, status: 'allowed' } : prev
      );
      return;
    }

    let active = true;
    let reloadTimerId = 0;
    let checkInFlight = false;
    let lastCheckedAt = 0;
    let updatingStarted = false;
    const localVersionAtBoot = ensureInitialInstalledVersion();

    const checkTimeoutId = window.setTimeout(() => {
      if (!active) return;
      // Only allow fallback once the full 8.5s update probe window expires (never cut it short prematurely)
      setUpdateGate((prev) =>
        prev.status === 'checking' ? { ...prev, status: 'allowed' } : prev
      );
    }, 8500);

    const runUpdateCheck = async (force = false) => {
      if (!active || updatingStarted || checkInFlight) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const now = Date.now();
      if (!force && now - lastCheckedAt < 30000) return;
      lastCheckedAt = now;
      checkInFlight = true;
      try {
        const cfg = await fetchAndEnsureAppConfig(8000);
        if (!active || updatingStarted) return;
        window.clearTimeout(checkTimeoutId);

        const currentInstalled = getInstalledGameVersion() || localVersionAtBoot;
        const remoteVer =
          normalizeVersionString(cfg.version) ||
          normalizeVersionString(cfg.latest_version) ||
          APP_VERSION;
        const targetUrl = String(cfg.url || cfg.update_url || '').trim();

        if (!shouldTriggerOtaUpdate(cfg, currentInstalled, true)) {
          setInstalledVersion(currentInstalled);
          setUpdateGate((prev) =>
            prev.status === 'updating'
              ? prev
              : {
                  status: 'allowed',
                  currentVersion: currentInstalled,
                  latestVersion: remoteVer,
                  updateMessage: cfg.update_message,
                  updateUrl: targetUrl,
                  otaProgress: null,
                }
          );
          return;
        }

        updatingStarted = true;
        // Show Smart OTA downloading screen & cache all update files in IndexedDB + Cache API
        setUpdateGate({
          status: 'updating',
          currentVersion: currentInstalled,
          latestVersion: remoteVer,
          updateMessage: cfg.update_message,
          updateUrl: targetUrl,
          otaProgress: {
            stage: 'downloading',
            percent: 5,
            completedFiles: 0,
            totalFiles: 1,
            loadedBytes: 0,
            totalBytes: 0,
            currentFileLabel: 'index.html',
            statusTextAr: 'جاري تنزيل التحديث...',
            currentVersion: currentInstalled,
            targetVersion: remoteVer,
          },
        });

        const result = await downloadAndInstallOtaUpdate({
          currentVersion: currentInstalled,
          targetVersion: remoteVer,
          updateUrl: targetUrl,
          onProgress: (snap) => {
            if (!active) return;
            setUpdateGate((prev) => ({
              ...prev,
              otaProgress: snap,
            }));
          },
        });

        if (!active) return;

        if (result.ok) {
          setInstalledVersion(remoteVer);
          reloadTimerId = window.setTimeout(() => {
            window.location.href = buildCacheBustUpdateUrl(
              targetUrl,
              window.location.href,
              remoteVer
            );
          }, 700);
        } else {
          updatingStarted = false;
          // Failed download/offline drop: preserve installed version and play local copy
          setInstalledVersion(getInstalledGameVersion());
          setUpdateGate({
            status: 'allowed',
            currentVersion: currentInstalled,
            latestVersion: remoteVer,
            updateMessage: cfg.update_message,
            updateUrl: targetUrl,
            otaProgress: null,
          });
        }
      } finally {
        checkInFlight = false;
      }
    };

    void runUpdateCheck(true);

    const handleResumeCheck = () => {
      if (document.visibilityState === 'visible') {
        void runUpdateCheck(false);
      }
    };
    const handleOnlineCheck = () => {
      void runUpdateCheck(true);
    };
    window.addEventListener('online', handleOnlineCheck);
    document.addEventListener('visibilitychange', handleResumeCheck);

    return () => {
      active = false;
      window.clearTimeout(checkTimeoutId);
      if (reloadTimerId) window.clearTimeout(reloadTimerId);
      window.removeEventListener('online', handleOnlineCheck);
      document.removeEventListener('visibilitychange', handleResumeCheck);
    };
  }, []);

  const firePointerIdRef = useRef<number | null>(null);
  const fireLastPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const jokrFirePointerIdRef = useRef<number | null>(null);

  const aimPointerIdRef = useRef<number | null>(null);
  const aimStartPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const aimLastPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const aimDraggedRef = useRef<boolean>(false);

  const jumpTouchIdRef = useRef<number | null>(null);
  const crouchTouchIdRef = useRef<number | null>(null);
  const proneTouchIdRef = useRef<number | null>(null);
  const reloadTouchIdRef = useRef<number | null>(null);
  const switchTouchIdRef = useRef<number | null>(null);
  const leanLeftTouchIdRef = useRef<number | null>(null);
  const leanRightTouchIdRef = useRef<number | null>(null);
  const lastTouchAtRef = useRef<number>(0);

  const manualFullscreenExitRef = useRef<boolean>(false);
  const autoFullscreenLastAttemptRef = useRef<number>(0);

  const orientationViewport = useOrientationViewport();
  const viewport = useMemo(
    () => ({ width: orientationViewport.width, height: orientationViewport.height }),
    [orientationViewport.width, orientationViewport.height]
  );
  const [joystickSprintCancelNonce, setJoystickSprintCancelNonce] = useState(0);
  const [screenMode, setScreenMode] = useState<ScreenMode>(() => {
    if (typeof window === 'undefined') return 'menu';
    return new URLSearchParams(window.location.search).get('autostart') === '1'
      ? 'combat'
      : 'menu';
  });
  const [playerName, setPlayerName] = useState<string>(saved.playerName);
  const [hasConfirmedName, setHasConfirmedName] = useState<boolean>(
    saved.hasConfirmedName
  );
  const [playerXp, setPlayerXp] = useState<number>(saved.playerXp);
  const [bestScore, setBestScore] = useState<number>(saved.bestScore);
  const [currency, setCurrency] = useState<number>(saved.currency);
  const [purchasedWeapons, setPurchasedWeapons] = useState<WeaponId[]>(
    saved.purchasedWeapons
  );
  const [purchasedVehicles, setPurchasedVehicles] = useState<PurchasableVehicleId[]>(
    saved.purchasedVehicles
  );
  const [mobileSettings, setMobileSettings] = useState<MobileSettingsConfig>(
    saved.mobileSettings
  );
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [restartCombatNonce, setRestartCombatNonce] = useState<number>(0);
  const gyroSupported = useMemo(
    () => typeof window !== 'undefined' && 'DeviceOrientationEvent' in window,
    []
  );
  const lastGyroAnglesRef = useRef<{ alpha: number; beta: number } | null>(null);
  const [weaponId, setWeaponId] = useState<WeaponId>('ak47');
  const [weaponCamo, setWeaponCamo] = useState<WeaponCamo>(saved.weaponCamo);
  const [weaponOptic, setWeaponOptic] = useState<WeaponOptic>(saved.weaponOptic);
  const [soldierClass, setSoldierClass] = useState<SoldierClassId>('thompson');
  const [uniformColor, setUniformColor] = useState<UniformColorId>(
    saved.uniformColor
  );
  const [hasArmor, setHasArmor] = useState<boolean>(saved.hasArmor);
  const [hasBackpack, setHasBackpack] = useState<boolean>(saved.hasBackpack);
  const [mpRoom, setMpRoom] = useState<MultiplayerRoomSummary | null>(null);
  const mpSessionRef = useRef<MultiplayerRoomSession | null>(null);
  const [mpConnecting, setMpConnecting] = useState<boolean>(false);
  const [mpLoadingLabel, setMpLoadingLabel] = useState<string>('جاري الاتصال بالمعسكر...');
  const [mpLobbyError, setMpLobbyError] = useState<string | null>(null);
  const [mpRespawning, setMpRespawning] = useState<boolean>(false);
  const [mpKillFeed, setMpKillFeed] = useState<MultiplayerKillFeedEvent[]>([]);
  const [mpScoreboard, setMpScoreboard] = useState<MultiplayerScoreboardEntry[]>([]);
  const [scoreboardOpen, setScoreboardOpen] = useState<boolean>(false);
  const [tacticalMapOpen, setTacticalMapOpen] = useState<boolean>(false);
  const [weaponDrawerOpen, setWeaponDrawerOpen] = useState<boolean>(false);
  const [sciFiToolEquipped, setSciFiToolEquipped] = useState<boolean>(false);
  const [radarPlayerPos, setRadarPlayerPos] = useState<{
    x: number;
    z: number;
    yaw: number;
  }>({ x: -165, z: 0, yaw: Math.PI * 0.5 });
  const [leanSide, setLeanSide] = useState<-1 | 0 | 1>(0);
  const [mpTeam, setMpTeam] = useState<TeamId>('blue');
  const [mpDeployed, setMpDeployed] = useState<boolean>(false);
  const [mpTeamSelectOpen, setMpTeamSelectOpen] = useState<boolean>(false);
  const [mpLoadoutOpen, setMpLoadoutOpen] = useState<boolean>(false);
  const [mpDeployOpen, setMpDeployOpen] = useState<boolean>(false);
  const [mpDeployNonce, setMpDeployNonce] = useState<number>(0);
  const [mpDeploySpawn, setMpDeploySpawn] = useState<{
    x: number;
    z: number;
    yaw: number;
  } | null>(null);
  const [mpSelectedSpawn, setMpSelectedSpawn] = useState<SpawnPointId>('blue_base');
  const [mpCapturePoints, setMpCapturePoints] = useState<CapturePointsMap>(() =>
    createInitialCapturePoints()
  );
  const [mpActiveCaptureZone, setMpActiveCaptureZone] =
    useState<ActiveCaptureHudState | null>(null);
  const [mpMatchState, setMpMatchState] = useState<SyncedMatchState | null>(null);
  const [mpRemainingSec, setMpRemainingSec] = useState<number>(MATCH_DURATION_SEC);
  const [mpDominationRemainingSec, setMpDominationRemainingSec] = useState<number | null>(
    null
  );
  const [mpAllPlayers, setMpAllPlayers] = useState<Record<string, SyncedPlayerState>>({});
  const [mpPingMs, setMpPingMs] = useState<number | null>(null);
  const [mpMatchEnded, setMpMatchEnded] = useState<boolean>(false);
  const [mpRoundCountdownSec, setMpRoundCountdownSec] = useState<number>(
    NEW_ROUND_COUNTDOWN_SEC
  );
  const [sniperAimActive, setSniperAimActive] = useState<boolean>(false);
  const [jokrHud, setJokrHud] = useState<JokrHudSnapshot>({
    scopeActive: false,
    status: 'idle',
    distanceM: 0,
    lockProgress: 0,
    targetLabel: '',
  });
  const handleJokrScopeExit = useCallback(() => {
    controlsRef.current.aiming = false;
    setAimOn(false);
    setSniperAimActive(false);
    setJokrHud({
      scopeActive: false,
      status: 'idle',
      distanceM: 0,
      lockProgress: 0,
      targetLabel: '',
    });
  }, []);
  const [droneHud, setDroneHud] = useState<DroneHudSnapshot>({
    phase: 'idle',
    nearLauncher: false,
    dronesLeft: 3,
    maxDrones: 3,
    refillSecondsLeft: 0,
    altitudeM: 0,
    speedKmh: 0,
    throttlePct: 50,
    headingDeg: 0,
    pitchDeg: 0,
    distanceFromBaseM: 0,
    hoverLock: false,
    boosting: false,
    thermalVision: false,
    thirdPerson: false,
    zoomLevel: 1,
    launchedFromTruck: false,
    truckCooldownLeft: 0,
  });
  const [ac130Hud, setAc130Hud] = useState<Ac130HudSnapshot>({
    active: false,
    nearTerminal: false,
    terminalLockedByOther: false,
    aiAutopilotActive: false,
    timeLeftSec: 0,
    missionDurationSec: 40,
    headingDeg: 0,
    altitudeM: 115,
    thermalVision: false,
    selectedWeapon: '105mm',
    firing: false,
    ammo40mm: 10,
    maxAmmo40mm: 10,
    reload40mmLeft: 0,
    reload105mmLeft: 0,
    heat25mm: 0,
    overheated25mm: false,
    incomingMissileAlert: false,
    flaresReady: true,
    hitMarkerNonce: 0,
    fov: 50,
  });
  const handleDroneLaunch = useCallback(() => {
    controlsRef.current.droneLaunchRequested = true;
  }, []);
  const handleDroneLaunchFromTruck = useCallback(() => {
    controlsRef.current.droneLaunchFromTruckRequested = true;
  }, []);
  const handleDroneFireAndForget = useCallback(() => {
    controlsRef.current.droneFireAndForgetRequested = true;
  }, []);
  const handleDroneReturnToTruck = useCallback(() => {
    controlsRef.current.droneReturnToTruckRequested = true;
  }, []);
  const handleActivateAc130 = useCallback(() => {
    controlsRef.current.ac130ActivateRequested = true;
  }, []);
  const handleExitAc130 = useCallback(() => {
    controlsRef.current.ac130ExitRequested = true;
  }, []);
  const [healthHud, setHealthHud] = useState<LocalHealthHudSnapshot>({
    hp: 100,
    maxHp: 100,
    mode: 'soldier',
    label: 'صحة الجندي',
    respawning: false,
    damageFlashNonce: 0,
    lastDamageAmount: 0,
    lastHitZone: null,
    hitMarkerNonce: 0,
  });
  const [hitIndicator, setHitIndicator] = useState<{
    id: number;
    zone: HitZone;
  } | null>(null);
  const [whizEvent, setWhizEvent] = useState<{ nonce: number; distance: number }>({
    nonce: 0,
    distance: 2.5,
  });
  const prevHitMarkerNonceRef = useRef<number>(0);

  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>(
    saved.graphicsQuality || 'high'
  );
  const [graphicsSettings, setGraphicsSettings] = useState<GraphicsSettingsConfig>(
    saved.graphicsSettings || {
      ...DEFAULT_GRAPHICS_SETTINGS,
      quality: saved.graphicsQuality || 'high',
    }
  );

  const [isSceneLoading, setIsSceneLoading] = useState<boolean>(true);
  useEffect(() => {
    // Only allow scene-compile watchdog AFTER all assets & update checks are completely done
    if (!assetPreloadState.done || updateGate.status === 'checking' || !isSceneLoading || loadingTimedOut) {
      return;
    }
    const watchdogId = window.setTimeout(() => {
      setLoadingTimedOut(true);
      setIsSceneLoading(false);
    }, 10000);
    return () => window.clearTimeout(watchdogId);
  }, [
    isSceneLoading,
    loadingTimedOut,
    assetPreloadState.done,
    updateGate.status,
    sceneLoadProgress,
  ]);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [masterVolume, setMasterVolume] = useState<number>(
    typeof saved.masterVolume === 'number' ? saved.masterVolume : 0.75
  );
  const [aimOn, setAimOn] = useState<boolean>(false);
  const [crouchOn, setCrouchOn] = useState<boolean>(false);
  const [proneOn, setProneOn] = useState<boolean>(false);
  const [lookSensitivity, setLookSensitivity] = useState<LookSensitivity>(
    saved.lookSensitivity || 'medium'
  );
  const [cameraSensitivity, setCameraSensitivity] = useState<number>(
    typeof saved.cameraSensitivity === 'number' ? saved.cameraSensitivity : 1.0
  );
  const [hasLooked, setHasLooked] = useState<boolean>(false);
  const [headingDeg, setHeadingDeg] = useState<number>(0);
  const [soldierStamina, setSoldierStamina] = useState<number>(1);
  const [insideCamp, setInsideCamp] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => isFullscreenActive());
  const [controlLayout, setControlLayout] = useState<ControlLayoutConfig>(() =>
    loadControlLayout()
  );
  const controlLayoutUserEditedRef = useRef<boolean>(false);
  const [customizerOpen, setCustomizerOpen] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    void loadControlLayoutFromIndexedDB().then((idbLayout) => {
      if (cancelled || controlLayoutUserEditedRef.current) return;
      if (idbLayout) {
        setControlLayout(idbLayout);
        try {
          window.localStorage.setItem(
            CONTROL_LAYOUT_STORAGE_KEY,
            JSON.stringify(idbLayout)
          );
        } catch {
          // Ignore storage quota errors
        }
      } else {
        void saveControlLayoutToIndexedDB(loadControlLayout());
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const [ammo, setAmmo] = useState<number>(WEAPON_SPECS[weaponId].maxAmmo);
  const [maxAmmo, setMaxAmmo] = useState<number>(WEAPON_SPECS[weaponId].maxAmmo);
  const [reloading, setReloading] = useState<boolean>(false);
  const [reloadProgress, setReloadProgress] = useState<number>(0);
  const [displayHealthPct, setDisplayHealthPct] = useState<number>(100);
  const displayHealthPctRef = useRef<number>(100);
  const [isFiringUi, setIsFiringUi] = useState<boolean>(false);
  const [lmgBurstSpread, setLmgBurstSpread] = useState<number>(0);
  const [hudNotice, setHudNotice] = useState<string | null>(null);
  const [outOfBoundsHud, setOutOfBoundsHud] = useState<OutOfBoundsHudState>({
    active: false,
    secondsLeft: 10,
  });
  const [crosshairSpreadPx, setCrosshairSpreadPx] = useState<number>(12);
  const [spottedEnemies, setSpottedEnemies] = useState<SpottedEnemyBlip[]>([]);

  const weaponIdRef = useRef<WeaponId>(weaponId);
  const savedOwnedWeaponRef = useRef<WeaponId>(
    purchasedWeapons.includes(saved.weaponId)
      ? saved.weaponId
      : purchasedWeapons[0] ?? 'm1garand'
  );
  const lastPrimaryWeaponRef = useRef<WeaponId>(
    WEAPON_SPECS[weaponId].weaponClass !== 'pistol' &&
      WEAPON_SPECS[weaponId].weaponClass !== 'launcher'
      ? weaponId
      : 'm1garand'
  );
  useEffect(() => {
    weaponIdRef.current = weaponId;
    if (purchasedWeapons.includes(weaponId)) {
      savedOwnedWeaponRef.current = weaponId;
    }
    const cls = WEAPON_SPECS[weaponId].weaponClass;
    if (cls !== 'pistol' && cls !== 'launcher') {
      lastPrimaryWeaponRef.current = weaponId;
    }
  }, [purchasedWeapons, weaponId]);

  const buildFullAmmoCache = useCallback((): Record<WeaponId, number> => {
    const map = {} as Record<WeaponId, number>;
    for (const id of WEAPON_CATALOG_ORDER) {
      map[id] = WEAPON_SPECS[id].maxAmmo;
    }
    return map;
  }, []);

  const buildFullReserveCache = useCallback((): Record<WeaponId, number> => {
    const map = {} as Record<WeaponId, number>;
    for (const id of WEAPON_CATALOG_ORDER) {
      const spec = WEAPON_SPECS[id];
      map[id] = spec.weaponClass === 'pistol' ? spec.maxAmmo * 3 : spec.maxAmmo * 4;
    }
    return map;
  }, []);

  const ammoCacheRef = useRef<Record<WeaponId, number>>(buildFullAmmoCache());
  const reserveCacheRef = useRef<Record<WeaponId, number>>(buildFullReserveCache());
  const prevReloadingRef = useRef<boolean>(false);

  const resetAmmoCache = useCallback(() => {
    ammoCacheRef.current = buildFullAmmoCache();
    reserveCacheRef.current = buildFullReserveCache();
    prevReloadingRef.current = false;
  }, [buildFullAmmoCache, buildFullReserveCache]);

  const syncImmediateWeaponUi = useCallback((nextWeapon: WeaponId) => {
    weaponIdRef.current = nextWeapon;
    const spec = WEAPON_SPECS[nextWeapon];
    setAmmo(ammoCacheRef.current[nextWeapon] ?? spec.maxAmmo);
    setMaxAmmo(spec.maxAmmo);
    setReloading(false);
    setReloadProgress(0);
    prevReloadingRef.current = false;
  }, []);

  const [trainingHits, setTrainingHits] = useState<number>(0);
  const [hitBanner, setHitBanner] = useState<{
    id: number;
    xp: number;
    bullseye: boolean;
  } | null>(null);
  const [aircraftHud, setAircraftHud] = useState<AircraftHudSnapshot>({
    active: false,
    aircraftIndex: -1,
    nearAircraftIndex: null,
    cameraMode: 'cockpit',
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
      missileType: 'aim9x',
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
      secondaryTarget: {
        visible: false,
        screenX: 50,
        screenY: 50,
        label: '',
      },
    },
    flaresLeft: 4,
    maxFlares: 4,
    flareRefillSecondsLeft: 0,
    missileLockWarning: false,
    parachuteActive: false,
    planeX: 0,
    planeZ: 0,
    otherPlanes: [],
  });
  const [jeepHud, setJeepHud] = useState<JeepHudSnapshot>({
    active: false,
    jeepIndex: -1,
    nearJeepIndex: null,
    vehicleKind: 'jeep',
    nearVehicleKind: null,
    vehicleLabel: 'جيب الاستطلاع العسكري',
    canFire: true,
    weaponLabel: 'FIRE MG',
    cameraMode: 'driver',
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
    jeepX: 0,
    jeepZ: 0,
    otherJeeps: [],
  });

  const profileSnapshotRef = useRef<SavedPlayerProfile>(saved);
  profileSnapshotRef.current = {
    playerName,
    hasConfirmedName,
    playerXp,
    bestScore,
    currency,
    weaponId,
    weaponCamo,
    weaponOptic,
    soldierClass,
    uniformColor,
    hasArmor,
    hasBackpack,
    purchasedWeapons,
    purchasedVehicles,
    lookSensitivity,
    cameraSensitivity,
    masterVolume,
    graphicsQuality,
    graphicsSettings,
    mobileSettings,
  };

  const authUidRef = useRef<string | null>(null);
  const progressHydratedRef = useRef<boolean>(false);
  const cloudSyncTimerRef = useRef<number | null>(null);

  const persistNow = useCallback((patch?: Partial<SavedPlayerProfile>) => {
    const next: SavedPlayerProfile = {
      ...profileSnapshotRef.current,
      ...(patch || {}),
      updatedAt: getServerNowMs(),
    };
    profileSnapshotRef.current = next;
    savePlayerProfileSync(next);
    void savePlayerProfileToIndexedDb(next);
    const uid = authUidRef.current || getCachedAuthUid();
    if (uid) {
      void syncRemotePlayerProgress(uid, next);
    }
  }, []);

  // Automatically hydrate player progress from IndexedDB, sign in anonymously
  // via Firebase Auth, and merge/sync progress with Realtime Database.
  useEffect(() => {
    let cancelled = false;

    const applyMergedProfile = (merged: SavedPlayerProfile) => {
      profileSnapshotRef.current = merged;
      setPlayerName(merged.playerName);
      setHasConfirmedName(merged.hasConfirmedName);
      setPlayerXp(merged.playerXp);
      setBestScore(merged.bestScore);
      setCurrency(merged.currency);
      setPurchasedWeapons(merged.purchasedWeapons);
      setPurchasedVehicles(merged.purchasedVehicles);
      setUniformColor(merged.uniformColor);
      setHasArmor(merged.hasArmor);
      setHasBackpack(merged.hasBackpack);
      setWeaponCamo(merged.weaponCamo);
      setWeaponOptic(merged.weaponOptic);
      setLookSensitivity(merged.lookSensitivity);
      if (typeof merged.cameraSensitivity === 'number') {
        setCameraSensitivity(merged.cameraSensitivity);
      }
      setMasterVolume(merged.masterVolume);
      setGraphicsQuality(merged.graphicsQuality);
      setGraphicsSettings(merged.graphicsSettings);
      setMobileSettings(merged.mobileSettings);
      savePlayerProfileSync(merged);
      void savePlayerProfileToIndexedDb(merged);
    };

    void (async () => {
      const idbProfile = await loadPlayerProfileFromIndexedDb();
      if (cancelled) return;
      let current = profileSnapshotRef.current;
      if (idbProfile) {
        const mergedLocal = mergePlayerProgress(current, idbProfile);
        if (
          mergedLocal.playerXp !== current.playerXp ||
          mergedLocal.bestScore !== current.bestScore ||
          mergedLocal.currency !== current.currency ||
          mergedLocal.purchasedWeapons.length !== current.purchasedWeapons.length ||
          mergedLocal.purchasedVehicles.length !== current.purchasedVehicles.length ||
          (mergedLocal.updatedAt ?? 0) > (current.updatedAt ?? 0)
        ) {
          current = mergedLocal;
          applyMergedProfile(mergedLocal);
        }
      }

      const uid = await ensureAnonymousAuth();
      if (cancelled) return;
      if (uid) {
        authUidRef.current = uid;
        const remoteProfile = await fetchRemotePlayerProgress(uid);
        if (cancelled) return;
        if (remoteProfile) {
          const merged = mergePlayerProgress(profileSnapshotRef.current, remoteProfile);
          applyMergedProfile(merged);
          // Push back to RTDB if local holds newer/higher progress
          if (
            !remoteProfile.updatedAt ||
            (merged.updatedAt ?? 0) >= remoteProfile.updatedAt ||
            merged.playerXp > remoteProfile.playerXp ||
            merged.bestScore > remoteProfile.bestScore ||
            merged.purchasedWeapons.length > remoteProfile.purchasedWeapons.length ||
            merged.purchasedVehicles.length > remoteProfile.purchasedVehicles.length
          ) {
            void syncRemotePlayerProgress(uid, merged);
          }
        } else {
          const initialWithTs: SavedPlayerProfile = {
            ...profileSnapshotRef.current,
            updatedAt: profileSnapshotRef.current.updatedAt ?? getServerNowMs(),
          };
          profileSnapshotRef.current = initialWithTs;
          void syncRemotePlayerProgress(uid, initialWithTs);
        }
      }
      progressHydratedRef.current = true;
    })();

    return () => {
      cancelled = true;
      if (cloudSyncTimerRef.current !== null) {
        window.clearTimeout(cloudSyncTimerRef.current);
        cloudSyncTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const next: SavedPlayerProfile = {
      playerName,
      hasConfirmedName,
      playerXp,
      bestScore,
      currency,
      weaponId,
      weaponCamo,
      weaponOptic,
      soldierClass,
      uniformColor,
      hasArmor,
      hasBackpack,
      purchasedWeapons,
      purchasedVehicles,
      lookSensitivity,
      cameraSensitivity,
      masterVolume,
      graphicsQuality,
      graphicsSettings,
      mobileSettings,
      updatedAt: progressHydratedRef.current
        ? getServerNowMs()
        : profileSnapshotRef.current.updatedAt,
    };
    profileSnapshotRef.current = next;
    savePlayerProfileSync(next);

    if (progressHydratedRef.current) {
      if (cloudSyncTimerRef.current !== null) {
        window.clearTimeout(cloudSyncTimerRef.current);
      }
      cloudSyncTimerRef.current = window.setTimeout(() => {
        cloudSyncTimerRef.current = null;
        const uid = authUidRef.current || getCachedAuthUid();
        if (uid) {
          void syncRemotePlayerProgress(uid, profileSnapshotRef.current);
        }
      }, 650);
    }
  }, [
    playerName,
    hasConfirmedName,
    playerXp,
    bestScore,
    currency,
    weaponId,
    weaponCamo,
    weaponOptic,
    soldierClass,
    uniformColor,
    hasArmor,
    hasBackpack,
    purchasedWeapons,
    purchasedVehicles,
    lookSensitivity,
    cameraSensitivity,
    masterVolume,
    graphicsQuality,
    graphicsSettings,
    mobileSettings,
  ]);

  useLayoutEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset[CSS_LANDSCAPE_DATA_ATTR] =
      orientationViewport.isCssRotated ? 'true' : 'false';
  }, [orientationViewport.isCssRotated]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new Event('resize'));
  }, [
    orientationViewport.isCssRotated,
    orientationViewport.width,
    orientationViewport.height,
  ]);

  useEffect(() => {
    const syncFullscreen = () => {
      const active = isFullscreenActive();
      setIsFullscreen(active);
      if (getFullscreenElement()) {
        void lockLandscapeIfMobile();
      }
    };
    syncFullscreen();
    return subscribeFullscreenChange(syncFullscreen);
  }, []);

  // Automatically enter immersive fullscreen & lock landscape on mobile/Android APK/WebView
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const isMobile = isTouchMobileDevice();
    let disposed = false;

    const enforceFullscreen = (withGesture: boolean) => {
      if (disposed || manualFullscreenExitRef.current) return;
      tryHideNativeSystemBars();
      if (isFullscreenActive()) {
        if (isMobile) {
          void lockLandscapeIfMobile();
        }
        return;
      }
      if (!isMobile && !withGesture) return;
      if (!isMobile) return;
      const now = performance.now();
      if (withGesture && now - autoFullscreenLastAttemptRef.current < 350) return;
      autoFullscreenLastAttemptRef.current = now;
      void requestAppFullscreen({ lockLandscape: true }).then((entered) => {
        if (!disposed && entered) {
          setIsFullscreen(true);
        }
      });
    };

    if (isMobile) {
      enforceFullscreen(false);
    }

    const tryAutoFullscreenAndLock = (ev: Event) => {
      if (shouldIgnoreAutoFullscreenTarget(ev.target)) return;
      enforceFullscreen(true);
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        enforceFullscreen(false);
      }
    };

    const handleOrientation = () => {
      enforceFullscreen(false);
    };

    const preventGestureZoom = (ev: Event) => {
      if (ev.cancelable) ev.preventDefault();
    };
    const preventMultiTouchZoom = (ev: TouchEvent) => {
      if (ev.touches.length > 1 && ev.cancelable) {
        ev.preventDefault();
      }
    };

    window.addEventListener('pointerdown', tryAutoFullscreenAndLock, {
      capture: true,
      passive: true,
    });
    window.addEventListener('touchstart', tryAutoFullscreenAndLock, {
      capture: true,
      passive: true,
    });
    window.addEventListener('touchend', tryAutoFullscreenAndLock, {
      capture: true,
      passive: true,
    });
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('orientationchange', handleOrientation);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    document.addEventListener('gesturestart', preventGestureZoom, { passive: false });
    document.addEventListener('gesturechange', preventGestureZoom, { passive: false });
    document.addEventListener('gestureend', preventGestureZoom, { passive: false });
    document.addEventListener('touchmove', preventMultiTouchZoom, { passive: false });

    return () => {
      disposed = true;
      window.removeEventListener('pointerdown', tryAutoFullscreenAndLock, {
        capture: true,
      });
      window.removeEventListener('touchstart', tryAutoFullscreenAndLock, {
        capture: true,
      });
      window.removeEventListener('touchend', tryAutoFullscreenAndLock, {
        capture: true,
      });
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('orientationchange', handleOrientation);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      document.removeEventListener('gesturestart', preventGestureZoom);
      document.removeEventListener('gesturechange', preventGestureZoom);
      document.removeEventListener('gestureend', preventGestureZoom);
      document.removeEventListener('touchmove', preventMultiTouchZoom);
    };
  }, []);

  // Keep phone screen awake during active gameplay (released on pause/background)
  useEffect(() => {
    const shouldLock =
      (screenMode === 'training' || screenMode === 'multiplayer-combat') &&
      !isPaused &&
      !customizerOpen;
    if (
      !shouldLock ||
      typeof navigator === 'undefined' ||
      !('wakeLock' in navigator)
    ) {
      return;
    }
    type WakeLockLike = { release: () => Promise<void> };
    const wakeApi = (
      navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<WakeLockLike> };
      }
    ).wakeLock;
    if (!wakeApi) return;

    let disposed = false;
    let sentinel: WakeLockLike | null = null;
    const acquire = () => {
      if (disposed || document.visibilityState !== 'visible') return;
      void wakeApi
        .request('screen')
        .then((lock) => {
          if (disposed) {
            void lock.release().catch(() => undefined);
            return;
          }
          sentinel = lock;
        })
        .catch(() => undefined);
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') acquire();
    };
    acquire();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVis);
      if (sentinel) {
        void sentinel.release().catch(() => undefined);
        sentinel = null;
      }
    };
  }, [screenMode, isPaused, customizerOpen]);

  const gameState: GameState =
    screenMode === 'menu' || screenMode === 'multiplayer-lobby'
      ? 'MENU'
      : screenMode === 'multiplayer-combat' &&
          (mpDeployOpen || mpTeamSelectOpen || mpLoadoutOpen) &&
          !mpMatchEnded
        ? 'LOADOUT'
        : screenMode === 'multiplayer-combat' && mpMatchEnded
          ? 'GAMEOVER'
          : isPaused || customizerOpen
            ? 'PAUSED'
            : 'PLAYING';

  useEffect(() => {
    document.body.dataset.gameState = gameState;
    document.body.dataset.state =
      screenMode === 'menu'
        ? 'title'
        : screenMode === 'multiplayer-lobby'
          ? 'lobby'
          : isPaused
            ? 'paused'
            : 'playing';
  }, [gameState, screenMode, isPaused]);

  const isLmgActiveFiring =
    WEAPON_SPECS[weaponId].weaponClass === 'lmg' && !reloading && isFiringUi;
  useEffect(() => {
    if (!isLmgActiveFiring) {
      const timer = window.setInterval(() => {
        setLmgBurstSpread((prev) => {
          if (prev <= 0.05) {
            window.clearInterval(timer);
            return 0;
          }
          return prev - 0.14;
        });
      }, 45);
      return () => window.clearInterval(timer);
    }
    const timer = window.setInterval(() => {
      setLmgBurstSpread((prev) => Math.min(1, prev + 0.12));
    }, 55);
    return () => window.clearInterval(timer);
  }, [isLmgActiveFiring]);

  useEffect(() => {
    const nonce = healthHud.hitMarkerNonce ?? 0;
    if (nonce > prevHitMarkerNonceRef.current && healthHud.lastHitZone) {
      prevHitMarkerNonceRef.current = nonce;
      const id = Date.now() + Math.random();
      setHitIndicator({ id, zone: healthHud.lastHitZone });
      const timer = window.setTimeout(() => {
        setHitIndicator((curr) => (curr && curr.id === id ? null : curr));
      }, 650);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [healthHud.hitMarkerNonce, healthHud.lastHitZone]);

  useEffect(() => {
    const targetPct = Math.max(
      0,
      Math.min(100, (healthHud.hp / Math.max(1, healthHud.maxHp)) * 100)
    );
    if (Math.abs(displayHealthPctRef.current - targetPct) < 0.08) {
      displayHealthPctRef.current = targetPct;
      setDisplayHealthPct(targetPct);
      return undefined;
    }
    let rafId = 0;
    let lastTime = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const next = MathUtils.lerp(displayHealthPctRef.current, targetPct, Math.min(1, dt * 10));
      if (Math.abs(next - targetPct) < 0.12) {
        displayHealthPctRef.current = targetPct;
        setDisplayHealthPct(targetPct);
        return;
      }
      displayHealthPctRef.current = next;
      setDisplayHealthPct(next);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [healthHud.hp, healthHud.maxHp]);

  useEffect(() => {
    reloadTouchIdRef.current = null;
    if (reloading) {
      controlsRef.current.aiming = false;
      setAimOn(false);
    }
  }, [reloading]);

  const toggleFullscreen = useCallback(async () => {
    if (!getFullscreenElement()) {
      manualFullscreenExitRef.current = false;
      const entered = await requestAppFullscreen({ lockLandscape: true });
      if (entered) {
        setIsFullscreen(true);
      }
    } else {
      manualFullscreenExitRef.current = true;
      const exited = await exitAppFullscreen();
      if (exited) {
        setIsFullscreen(isFullscreenActive());
      }
    }
  }, []);

  const clearActiveControls = useCallback(() => {
    controlsRef.current.joystick = { x: 0, y: 0, active: false };
    controlsRef.current.firing = false;
    controlsRef.current.fireTapQueued = false;
    controlsRef.current.aiming = false;
    controlsRef.current.crouching = false;
    controlsRef.current.prone = false;
    controlsRef.current.lean = 0;
    controlsRef.current.pendingLookDx = 0;
    controlsRef.current.pendingLookDy = 0;
    controlsRef.current.pendingGyroDx = 0;
    controlsRef.current.pendingGyroDy = 0;
    controlsRef.current.flightThrottle = 0;
    controlsRef.current.flightPitch = 0;
    controlsRef.current.flightRoll = 0;
    controlsRef.current.flightFireMg = false;
    controlsRef.current.jeepThrottle = 0;
    controlsRef.current.jeepBrake = 0;
    controlsRef.current.jeepSteer = 0;
    controlsRef.current.jeepFireMg = false;
    controlsRef.current.droneAltInput = 0;
    controlsRef.current.droneBoost = false;
    controlsRef.current.ac130Fire = false;
    setAimOn(false);
    setCrouchOn(false);
    setProneOn(false);
    setLeanSide(0);
    setIsFiringUi(false);
    firePointerIdRef.current = null;
    jokrFirePointerIdRef.current = null;
    aimPointerIdRef.current = null;
    jumpTouchIdRef.current = null;
    crouchTouchIdRef.current = null;
    proneTouchIdRef.current = null;
    reloadTouchIdRef.current = null;
    switchTouchIdRef.current = null;
    leanLeftTouchIdRef.current = null;
    leanRightTouchIdRef.current = null;
  }, []);

  useEffect(() => {
    const onBlur = () => clearActiveControls();
    const onVisibilityChange = () => {
      if (document.hidden) clearActiveControls();
    };
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [clearActiveControls]);

  useEffect(() => {
    if (mpRespawning) {
      clearActiveControls();
    }
  }, [mpRespawning, clearActiveControls]);

  const handleUpdateMobileSettings = useCallback(
    (patch: Partial<MobileSettingsConfig>) => {
      setMobileSettings((prev) => {
        const next = { ...prev, ...patch };
        persistNow({ mobileSettings: next });
        return next;
      });
    },
    [persistNow]
  );

  const handleRequestGyroPermission = useCallback(async () => {
    if (mobileSettings.gyroAimEnabled) {
      setMobileSettings((prev) => {
        const next = { ...prev, gyroAimEnabled: false };
        persistNow({ mobileSettings: next });
        return next;
      });
      lastGyroAnglesRef.current = null;
      return;
    }
    try {
      const devOri = window.DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (devOri && typeof devOri.requestPermission === 'function') {
        const res = await devOri.requestPermission();
        if (res !== 'granted') {
          return;
        }
      }
      lastGyroAnglesRef.current = null;
      setMobileSettings((prev) => {
        const next = { ...prev, gyroAimEnabled: true };
        persistNow({ mobileSettings: next });
        return next;
      });
    } catch {
      // Permission rejected or unsupported
    }
  }, [mobileSettings.gyroAimEnabled, persistNow]);

  const handlePlayerNameChange = useCallback(
    (name: string) => {
      setPlayerName(name);
      persistNow({ playerName: name });
    },
    [persistNow]
  );

  const handleConfirmPlayerName = useCallback(
    (name: string) => {
      setPlayerName(name);
      setHasConfirmedName(true);
      persistNow({ playerName: name, hasConfirmedName: true });
    },
    [persistNow]
  );

  const handleWeaponCamoChange = useCallback(
    (camo: WeaponCamo) => {
      setWeaponCamo(camo);
      persistNow({ weaponCamo: camo });
    },
    [persistNow]
  );

  const handleWeaponOpticChange = useCallback(
    (optic: WeaponOptic) => {
      setWeaponOptic(optic);
      persistNow({ weaponOptic: optic });
    },
    [persistNow]
  );

  const handleUniformColorChange = useCallback(
    (color: UniformColorId) => {
      const normalized = normalizeUniformColorId(color);
      setUniformColor(normalized);
      persistNow({ uniformColor: normalized });
    },
    [persistNow]
  );

  const handleToggleArmor = useCallback(() => {
    setHasArmor((prev) => {
      const next = !prev;
      persistNow({ hasArmor: next });
      return next;
    });
  }, [persistNow]);

  const handleToggleBackpack = useCallback(() => {
    setHasBackpack((prev) => {
      const next = !prev;
      persistNow({ hasBackpack: next });
      return next;
    });
  }, [persistNow]);

  const handleSensitivityChange = useCallback(
    (sens: LookSensitivity) => {
      const numeric = sens === 'low' ? 0.68 : sens === 'high' ? 1.45 : 1.0;
      setLookSensitivity(sens);
      setCameraSensitivity(numeric);
      persistNow({ lookSensitivity: sens, cameraSensitivity: numeric });
    },
    [persistNow]
  );

  const handleCameraSensitivityChange = useCallback(
    (sens: number) => {
      const clamped = Math.max(0.4, Math.min(2.2, sens));
      setCameraSensitivity(clamped);
      persistNow({ cameraSensitivity: clamped });
    },
    [persistNow]
  );

  const handleMasterVolumeChange = useCallback(
    (vol: number) => {
      setMasterVolume(vol);
      persistNow({ masterVolume: vol });
    },
    [persistNow]
  );

  const handleGraphicsQualityChange = useCallback(
    (q: GraphicsQuality) => {
      setGraphicsQuality(q);
      setGraphicsSettings((prev) => {
        const next: GraphicsSettingsConfig = { ...prev, quality: q };
        persistNow({ graphicsQuality: q, graphicsSettings: next });
        return next;
      });
    },
    [persistNow]
  );

  const handleGraphicsSettingsChange = useCallback(
    (next: GraphicsSettingsConfig) => {
      setGraphicsSettings(next);
      setGraphicsQuality(next.quality);
      persistNow({ graphicsQuality: next.quality, graphicsSettings: next });
    },
    [persistNow]
  );

  const handleSelectOrPurchaseWeapon = useCallback(
    (_id: WeaponId): boolean => {
      setWeaponId('m1garand');
      syncImmediateWeaponUi('m1garand');
      return true;
    },
    [syncImmediateWeaponUi]
  );

  const handlePurchaseVehicle = useCallback(
    (id: PurchasableVehicleId): boolean => {
      const result = attemptPurchaseVehicle(currency, purchasedVehicles, id);
      if (!result.success) {
        return false;
      }
      setCurrency(result.currency);
      setPurchasedVehicles(result.purchasedVehicles);
      persistNow({
        currency: result.currency,
        purchasedVehicles: result.purchasedVehicles,
      });
      return true;
    },
    [currency, persistNow, purchasedVehicles]
  );

  const handleEnterCombat = useCallback(() => {
    clearActiveControls();
    resetAmmoCache();
    syncImmediateWeaponUi(weaponIdRef.current);
    setSniperAimActive(false);
    setIsPaused(false);
    setScreenMode('combat');
  }, [clearActiveControls, resetAmmoCache, syncImmediateWeaponUi]);

  const handleEnterTraining = useCallback(() => {
    clearActiveControls();
    resetAmmoCache();
    syncImmediateWeaponUi(weaponIdRef.current);
    setSniperAimActive(false);
    setIsPaused(false);
    setTrainingHits(0);
    setHitBanner(null);
    setScreenMode('training');
  }, [clearActiveControls, resetAmmoCache, syncImmediateWeaponUi]);

  const handleEnterMultiplayerLobby = useCallback(() => {
    clearActiveControls();
    setSniperAimActive(false);
    setIsPaused(false);
    setMpLobbyError(null);
    setMpDeployOpen(false);
    setMpTeamSelectOpen(false);
    setMpLoadoutOpen(false);
    setMpDeployed(false);
    setMpMatchEnded(false);
    rewardedMatchRoundRef.current = 0;
    setWeaponId('m1garand');
    weaponIdRef.current = 'm1garand';
    syncImmediateWeaponUi('m1garand');
    setScreenMode('multiplayer-lobby');
  }, [clearActiveControls, syncImmediateWeaponUi]);

  const handleSelectLobbyWeapon = useCallback(
    (wid: WeaponId, cls: SoldierClassId) => {
      const resolvedClass = WEAPON_SPECS[wid] ? getWeaponSoldierClass(wid) : cls;
      setSoldierClass(resolvedClass);
      setWeaponId(wid);
      weaponIdRef.current = wid;
      syncImmediateWeaponUi(wid);
      persistNow({
        soldierClass: resolvedClass,
        weaponId: wid,
      });
      mpSessionRef.current?.updateLocalProfileFields({
        weaponId: wid,
        classId: resolvedClass,
      });
    },
    [persistNow, syncImmediateWeaponUi]
  );

  const handleCreateRoom = useCallback(
    async (roomName: string) => {
      setMpLoadingLabel('جاري إنشاء الغرفة وتجهيز المعسكر...');
      setMpConnecting(true);
      setMpLobbyError(null);
      const t0 = performance.now();
      try {
        const activeWeapon = weaponIdRef.current;
        const pt = pickRandomCampSpawn();
        const spawnPos = {
          x: pt.x,
          y: groundHeightAt(pt.x, pt.z) + 1.72,
          z: pt.z,
        };
        const room = await createMultiplayerRoom(
          roomName,
          {
            playerId: localPlayerId,
            playerName,
            team: 'blue',
            classId: soldierClass,
            weaponId: activeWeapon,
            weaponCamo,
            weaponOptic,
            uniformColor,
            hasArmor,
            hasBackpack,
            purchasedWeapons,
            purchasedVehicles,
            kills: 0,
            deaths: 0,
            captures: 0,
            score: 0,
            pingMs: mpPingMs ?? 45,
            isDeployed: false,
          },
          spawnPos
        );
        const elapsedMs = performance.now() - t0;
        if (elapsedMs < 450) {
          await new Promise((r) => window.setTimeout(r, 450 - elapsedMs));
        }
        clearActiveControls();
        setMpRoom(room);
        setMpTeam('blue');
        setMpDeployed(false);
        setMpDeployOpen(false);
        setMpTeamSelectOpen(true);
        setMpSelectedSpawn('blue_base');
        setMpCapturePoints(createInitialCapturePoints(room.matchStartTime));
        setMpActiveCaptureZone(null);
        setMpMatchState({
          matchStartTime: room.matchStartTime || getServerNowMs(),
          durationSec: MATCH_DURATION_SEC,
          roundNumber: 1,
          endedAt: null,
        });
        setMpRemainingSec(MATCH_DURATION_SEC);
        setMpMatchEnded(false);
        rewardedMatchRoundRef.current = 0;
        setMpRoundCountdownSec(NEW_ROUND_COUNTDOWN_SEC);
        setMpAllPlayers({});
        setMpKillFeed([]);
        setScoreboardOpen(false);
        setMpScoreboard([
          {
            id: localPlayerId,
            name: playerName,
            team: 'blue',
            kills: 0,
            deaths: 0,
            captures: 0,
            score: 0,
            pingMs: mpPingMs ?? 45,
            alive: false,
            isDeployed: false,
            weaponId: activeWeapon,
            isLocal: true,
          },
        ]);
        setMpRespawning(false);
        setWhizEvent({ nonce: 0, distance: 2.5 });
        setHealthHud((prev) => ({
          ...prev,
          hp: 100,
          maxHp: 100,
          mode: 'soldier',
          label: 'صحة الجندي',
          respawning: false,
          respawnSeconds: 0,
          damageFlashNonce: 0,
          lastDamageAmount: 0,
        }));
        setSniperAimActive(false);
        resetAmmoCache();
        syncImmediateWeaponUi(activeWeapon);
        setScreenMode('multiplayer-combat');
      } catch (err) {
        setMpLobbyError(
          err instanceof Error ? err.message : 'تعذر إنشاء الغرفة، حاول مجدداً'
        );
      } finally {
        setMpConnecting(false);
      }
    },
    [
      clearActiveControls,
      hasArmor,
      hasBackpack,
      localPlayerId,
      mpPingMs,
      playerName,
      purchasedVehicles,
      purchasedWeapons,
      resetAmmoCache,
      soldierClass,
      syncImmediateWeaponUi,
      uniformColor,
      weaponCamo,
      weaponOptic,
    ]
  );

  const handleJoinRoom = useCallback(
    async (roomSummary: MultiplayerRoomSummary): Promise<boolean> => {
      setMpLoadingLabel('جاري الاتصال بالمعسكر ومزامنة اللاعبين...');
      setMpConnecting(true);
      setMpLobbyError(null);
      const t0 = performance.now();
      try {
        const activeWeapon = weaponIdRef.current;
        const pt = pickRandomCampSpawn();
        const spawnPos = {
          x: pt.x,
          y: groundHeightAt(pt.x, pt.z) + 1.72,
          z: pt.z,
        };
        const room = await joinMultiplayerRoom(
          roomSummary.id,
          {
            playerId: localPlayerId,
            playerName,
            classId: soldierClass,
            weaponId: activeWeapon,
            weaponCamo,
            weaponOptic,
            uniformColor,
            hasArmor,
            hasBackpack,
            purchasedWeapons,
            purchasedVehicles,
            kills: 0,
            deaths: 0,
            captures: 0,
            score: 0,
            pingMs: mpPingMs ?? 45,
            isDeployed: false,
          },
          spawnPos
        );
        const elapsedMs = performance.now() - t0;
        if (elapsedMs < 450) {
          await new Promise((r) => window.setTimeout(r, 450 - elapsedMs));
        }
        const assignedTeam: TeamId =
          room.assignedTeam ??
          ((roomSummary.blueCount ?? 0) <= (roomSummary.redCount ?? 0) ? 'blue' : 'red');
        clearActiveControls();
        setMpRoom(room);
        setMpTeam(assignedTeam);
        setMpDeployed(false);
        setMpDeployOpen(false);
        setMpTeamSelectOpen(true);
        setMpSelectedSpawn(assignedTeam === 'red' ? 'red_base' : 'blue_base');
        setMpCapturePoints(createInitialCapturePoints(room.matchStartTime));
        setMpActiveCaptureZone(null);
        const matchStart = room.matchStartTime || getServerNowMs();
        setMpMatchState({
          matchStartTime: matchStart,
          durationSec: MATCH_DURATION_SEC,
          roundNumber: 1,
          endedAt: null,
        });
        setMpRemainingSec(
          computeMatchRemainingSec(matchStart, getServerNowMs(), MATCH_DURATION_SEC)
        );
        setMpMatchEnded(false);
        rewardedMatchRoundRef.current = 0;
        setMpRoundCountdownSec(NEW_ROUND_COUNTDOWN_SEC);
        setMpAllPlayers({});
        setMpKillFeed([]);
        setScoreboardOpen(false);
        setMpScoreboard([
          {
            id: localPlayerId,
            name: playerName,
            team: assignedTeam,
            kills: 0,
            deaths: 0,
            captures: 0,
            score: 0,
            pingMs: mpPingMs ?? 45,
            alive: false,
            isDeployed: false,
            weaponId: activeWeapon,
            isLocal: true,
          },
        ]);
        setMpRespawning(false);
        setWhizEvent({ nonce: 0, distance: 2.5 });
        setHealthHud((prev) => ({
          ...prev,
          hp: 100,
          maxHp: 100,
          mode: 'soldier',
          label: 'صحة الجندي',
          respawning: false,
          respawnSeconds: 0,
          damageFlashNonce: 0,
          lastDamageAmount: 0,
        }));
        setSniperAimActive(false);
        resetAmmoCache();
        syncImmediateWeaponUi(activeWeapon);
        setScreenMode('multiplayer-combat');
        return true;
      } catch (err) {
        setMpLobbyError(
          err instanceof Error ? err.message : 'تعذر الانضمام للغرفة'
        );
        return false;
      } finally {
        setMpConnecting(false);
      }
    },
    [
      clearActiveControls,
      hasArmor,
      hasBackpack,
      localPlayerId,
      mpPingMs,
      playerName,
      purchasedVehicles,
      purchasedWeapons,
      resetAmmoCache,
      soldierClass,
      syncImmediateWeaponUi,
      uniformColor,
      weaponCamo,
      weaponOptic,
    ]
  );

  const handleQuickDeployOnline = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    setMpLoadingLabel('جاري البحث عن غرفة مفتوحة...');
    setMpConnecting(true);
    setMpLobbyError(null);
    try {
      const activeRooms = await fetchActiveMultiplayerRooms();
      const openRooms = activeRooms
        .filter((room) => room.playerCount < room.maxPlayers)
        .sort((a, b) => b.playerCount - a.playerCount);

      if (openRooms.length === 0) {
        return { ok: false, error: 'لاتوجد فرقة' };
      }

      for (const candidate of openRooms) {
        const joined = await handleJoinRoom(candidate);
        if (joined) {
          return { ok: true };
        }
      }

      return { ok: false, error: 'لاتوجد فرقة' };
    } catch {
      return { ok: false, error: 'لاتوجد فرقة' };
    } finally {
      setMpConnecting(false);
    }
  }, [handleJoinRoom]);

  const handleReturnToMenu = useCallback(() => {
    clearActiveControls();
    setSniperAimActive(false);
    setIsPaused(false);
    setMpRespawning(false);
    setMpKillFeed([]);
    setMpScoreboard([]);
    setScoreboardOpen(false);
    setTacticalMapOpen(false);
    setMpDeployOpen(false);
    setMpTeamSelectOpen(false);
    setMpLoadoutOpen(false);
    setMpDeployed(false);
    setMpMatchEnded(false);
    rewardedMatchRoundRef.current = 0;
    setMpActiveCaptureZone(null);
    setMpAllPlayers({});
    setMpMatchState(null);
    setMpCapturePoints(createInitialCapturePoints());
    setWhizEvent({ nonce: 0, distance: 2.5 });
    setHealthHud((prev) => ({
      ...prev,
      hp: 100,
      maxHp: 100,
      mode: 'soldier',
      label: 'صحة الجندي',
      respawning: false,
      respawnSeconds: 0,
      damageFlashNonce: 0,
      lastDamageAmount: 0,
    }));
    if (screenMode === 'multiplayer-combat' && mpRoom) {
      const roomIdToLeave = mpRoom.id;
      mpSessionRef.current = null;
      setMpRoom(null);
      void leaveMultiplayerRoom(roomIdToLeave, localPlayerId);
      setScreenMode('multiplayer-lobby');
      return;
    }
    const activeWep = weaponIdRef.current;
    if (!purchasedWeapons.includes(activeWep)) {
      const restore = savedOwnedWeaponRef.current;
      setWeaponId(restore);
      weaponIdRef.current = restore;
      syncImmediateWeaponUi(restore);
    }
    setScreenMode('menu');
  }, [
    clearActiveControls,
    localPlayerId,
    mpRoom,
    purchasedWeapons,
    screenMode,
    syncImmediateWeaponUi,
  ]);

  const handleSwitchTeam = useCallback(async (targetTeam: TeamId) => {
    await mpSessionRef.current?.switchPlayerTeam(targetTeam);
    setMpTeam(targetTeam);
    setMpSelectedSpawn(targetTeam === 'red' ? 'red_base' : 'blue_base');
  }, []);

  const handleDeployConfirm = useCallback(async () => {
    const validSpawn: SpawnPointId = isSpawnPointAvailable(
      mpSelectedSpawn,
      mpTeam,
      mpCapturePoints
    )
      ? mpSelectedSpawn
      : mpTeam === 'red'
        ? 'red_base'
        : 'blue_base';
    if (validSpawn !== mpSelectedSpawn) {
      setMpSelectedSpawn(validSpawn);
    }
    const coords = getSpawnCoordinatesWithJitter(validSpawn);
    const spawnY = groundHeightAt(coords.x, coords.z) + 1.72;
    const activeWeapon = weaponIdRef.current;
    try {
      const deployPromise = mpSessionRef.current?.deployPlayer({
        classId: soldierClass,
        weaponId: activeWeapon,
        x: coords.x,
        y: spawnY,
        z: coords.z,
        yaw: coords.yaw,
        pingMs: mpPingMs ?? undefined,
      });
      if (deployPromise) {
        await Promise.race([
          deployPromise,
          new Promise<void>((resolve) => window.setTimeout(resolve, 2200)),
        ]);
      }
    } catch {
      // Proceed with local deploy; forcePlayerSyncNext syncs state once connection recovers
    }
    clearActiveControls();
    resetAmmoCache();
    syncImmediateWeaponUi(activeWeapon);
    setMpRespawning(false);
    setHealthHud((prev) => ({
      ...prev,
      hp: 100,
      maxHp: 100,
      mode: 'soldier',
      label: 'صحة الجندي',
      respawning: false,
      respawnSeconds: 0,
      damageFlashNonce: 0,
      lastDamageAmount: 0,
    }));
    setMpDeploySpawn(coords);
    setMpDeployNonce((n) => n + 1);
    setMpDeployed(true);
    setMpDeployOpen(false);
    setMpTeamSelectOpen(false);
    setMpLoadoutOpen(false);
  }, [
    clearActiveControls,
    mpCapturePoints,
    mpPingMs,
    mpSelectedSpawn,
    mpTeam,
    resetAmmoCache,
    soldierClass,
    syncImmediateWeaponUi,
  ]);

  const handleSelectTeamAndDeploy = useCallback(
    async (targetTeam: TeamId) => {
      if (targetTeam !== mpTeam) {
        try {
          await mpSessionRef.current?.switchPlayerTeam(targetTeam);
        } catch {
          // Proceed locally and let session sync reconcile team assignment
        }
      }
      const targetSpawn: SpawnPointId =
        targetTeam === 'red' ? 'red_base' : 'blue_base';
      setMpTeam(targetTeam);
      setMpSelectedSpawn(targetSpawn);

      // Regular Army (القوات النظامية / blue) opens its weapon loadout pack first
      if (targetTeam === 'blue') {
        setMpTeamSelectOpen(false);
        setMpLoadoutOpen(true);
        return;
      }

      const coords = getSpawnCoordinatesWithJitter(targetSpawn);
      const spawnY = groundHeightAt(coords.x, coords.z) + 1.72;
      const activeWeapon = weaponIdRef.current;
      try {
        const deployPromise = mpSessionRef.current?.deployPlayer({
          classId: soldierClass,
          weaponId: activeWeapon,
          x: coords.x,
          y: spawnY,
          z: coords.z,
          yaw: coords.yaw,
          pingMs: mpPingMs ?? undefined,
        });
        if (deployPromise) {
          await Promise.race([
            deployPromise,
            new Promise<void>((resolve) => window.setTimeout(resolve, 2200)),
          ]);
        }
      } catch {
        // Proceed into combat; forcePlayerSyncNext reconciles state once connected
      }
      clearActiveControls();
      resetAmmoCache();
      syncImmediateWeaponUi(activeWeapon);
      setMpRespawning(false);
      setHealthHud((prev) => ({
        ...prev,
        hp: 100,
        maxHp: 100,
        mode: 'soldier',
        label: 'صحة الجندي',
        respawning: false,
        respawnSeconds: 0,
        damageFlashNonce: 0,
        lastDamageAmount: 0,
      }));
      setMpDeploySpawn(coords);
      setMpDeployNonce((n) => n + 1);
      setMpDeployed(true);
      setMpDeployOpen(false);
      setMpTeamSelectOpen(false);
      setMpLoadoutOpen(false);
    },
    [
      clearActiveControls,
      mpPingMs,
      mpTeam,
      resetAmmoCache,
      soldierClass,
      syncImmediateWeaponUi,
    ]
  );

  const handleConfirmRegularArmyLoadout = useCallback(
    async (chosenWeapon: WeaponId) => {
      const chosenClass = getWeaponSoldierClass(chosenWeapon);
      setSoldierClass(chosenClass);
      setWeaponId(chosenWeapon);
      weaponIdRef.current = chosenWeapon;
      persistNow({
        soldierClass: chosenClass,
        weaponId: chosenWeapon,
      });
      mpSessionRef.current?.updateLocalProfileFields({
        weaponId: chosenWeapon,
        classId: chosenClass,
      });

      const targetSpawn: SpawnPointId = 'blue_base';
      setMpTeam('blue');
      setMpSelectedSpawn(targetSpawn);
      const coords = getSpawnCoordinatesWithJitter(targetSpawn);
      const spawnY = groundHeightAt(coords.x, coords.z) + 1.72;
      try {
        const deployPromise = mpSessionRef.current?.deployPlayer({
          classId: chosenClass,
          weaponId: chosenWeapon,
          x: coords.x,
          y: spawnY,
          z: coords.z,
          yaw: coords.yaw,
          pingMs: mpPingMs ?? undefined,
        });
        if (deployPromise) {
          await Promise.race([
            deployPromise,
            new Promise<void>((resolve) => window.setTimeout(resolve, 2200)),
          ]);
        }
      } catch {
        // Proceed into combat; forcePlayerSyncNext reconciles state once connected
      }
      clearActiveControls();
      resetAmmoCache();
      syncImmediateWeaponUi(chosenWeapon);
      setMpRespawning(false);
      setHealthHud((prev) => ({
        ...prev,
        hp: 100,
        maxHp: 100,
        mode: 'soldier',
        label: 'صحة الجندي',
        respawning: false,
        respawnSeconds: 0,
        damageFlashNonce: 0,
        lastDamageAmount: 0,
      }));
      setMpDeploySpawn(coords);
      setMpDeployNonce((n) => n + 1);
      setMpDeployed(true);
      setMpDeployOpen(false);
      setMpTeamSelectOpen(false);
      setMpLoadoutOpen(false);
    },
    [
      clearActiveControls,
      mpPingMs,
      persistNow,
      resetAmmoCache,
      syncImmediateWeaponUi,
    ]
  );

  const handleBackFromRegularArmyLoadout = useCallback(() => {
    setMpLoadoutOpen(false);
    setMpTeamSelectOpen(true);
  }, []);

  const handleRequestDeployScreen = useCallback(() => {
    clearActiveControls();
    setSniperAimActive(false);
    setScoreboardOpen(false);
    setMpDeployed(false);
    setMpDeployOpen(true);
    setMpSelectedSpawn((prev) =>
      isSpawnPointAvailable(prev, mpTeam, mpCapturePoints)
        ? prev
        : mpTeam === 'red'
          ? 'red_base'
          : 'blue_base'
    );
  }, [clearActiveControls, mpCapturePoints, mpTeam]);

  const handleStartNewRound = useCallback(async () => {
    const currentRound = Math.max(1, Math.round(mpMatchState?.roundNumber ?? 1));
    await mpSessionRef.current?.restartMatchRound(currentRound);
    const resetTime = getServerNowMs();
    clearActiveControls();
    setMpMatchState({
      matchStartTime: resetTime,
      durationSec: MATCH_DURATION_SEC,
      roundNumber: currentRound + 1,
      endedAt: null,
    });
    setMpMatchEnded(false);
    setMpRoundCountdownSec(NEW_ROUND_COUNTDOWN_SEC);
    setMpDeployed(false);
    setMpDeployOpen(true);
    setMpSelectedSpawn(mpTeam === 'red' ? 'red_base' : 'blue_base');
    setMpCapturePoints(createInitialCapturePoints(resetTime));
    setMpRemainingSec(MATCH_DURATION_SEC);
  }, [clearActiveControls, mpMatchState?.roundNumber, mpTeam]);

  useEffect(() => {
    if (screenMode !== 'multiplayer-combat' || !mpRoom) return;
    const roomId = mpRoom.id;
    const onBeforeUnload = () => {
      void leaveMultiplayerRoom(roomId, localPlayerId);
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [localPlayerId, mpRoom, screenMode]);

  const handleResetSession = useCallback(() => {
    setPlayerName('جندي_1944');
    setHasConfirmedName(false);
    setPlayerXp(0);
    setBestScore(0);
    setCurrency(DEFAULT_CURRENCY);
    setPurchasedWeapons([...DEFAULT_PURCHASED_WEAPONS]);
    setPurchasedVehicles([...DEFAULT_PURCHASED_VEHICLES]);
    resetAmmoCache();
    setWeaponId('m1garand');
    syncImmediateWeaponUi('m1garand');
    setWeaponCamo('classic');
    setWeaponOptic('iron');
    setSoldierClass('thompson');
    setUniformColor('desert');
    setHasArmor(true);
    setHasBackpack(true);
    setLookSensitivity('medium');
    setCameraSensitivity(1.0);
    setGraphicsQuality('high');
    setGraphicsSettings({ ...DEFAULT_GRAPHICS_SETTINGS });
    setTrainingHits(0);
    persistNow({
      playerName: 'جندي_1944',
      hasConfirmedName: false,
      playerXp: 0,
      bestScore: 0,
      currency: DEFAULT_CURRENCY,
      purchasedWeapons: [...DEFAULT_PURCHASED_WEAPONS],
      purchasedVehicles: [...DEFAULT_PURCHASED_VEHICLES],
      weaponId: 'ak47',
      weaponCamo: 'classic',
      weaponOptic: 'iron',
      soldierClass: 'thompson',
      uniformColor: 'desert',
      hasArmor: true,
      hasBackpack: true,
      lookSensitivity: 'medium',
      cameraSensitivity: 1.0,
      graphicsQuality: 'high',
      graphicsSettings: { ...DEFAULT_GRAPHICS_SETTINGS },
    });
  }, [persistNow, resetAmmoCache, syncImmediateWeaponUi]);

  const handleTargetHit = useCallback(
    (xp: number, isBullseye: boolean) => {
      const coinBonus = isBullseye ? 30 : 15;
      setTrainingHits((h) => {
        const nextHits = h + 1;
        if (nextHits > profileSnapshotRef.current.bestScore) {
          setBestScore(nextHits);
          persistNow({ bestScore: nextHits });
        }
        return nextHits;
      });
      setPlayerXp((prev) => {
        const nextXp = prev + xp;
        persistNow({ playerXp: nextXp });
        return nextXp;
      });
      setCurrency((prev) => {
        const nextCurrency = prev + coinBonus;
        persistNow({ currency: nextCurrency });
        return nextCurrency;
      });
      const id = Date.now() + Math.random();
      setHitBanner({ id, xp, bullseye: isBullseye });
      window.setTimeout(() => {
        setHitBanner((curr) => (curr && curr.id === id ? null : curr));
      }, 1150);
    },
    [persistNow]
  );

  const handleKillFeedEvent = useCallback((ev: MultiplayerKillFeedEvent) => {
    const stamped: MultiplayerKillFeedEvent = { ...ev, createdAt: Date.now() };
    setMpKillFeed((prev) => [...prev.filter((x) => x.id !== stamped.id), stamped].slice(-6));
    window.setTimeout(() => {
      setMpKillFeed((curr) => curr.filter((x) => x.id !== stamped.id));
    }, KILL_FEED_DURATION_MS);
  }, []);

  const handleMpKillEarned = useCallback(() => {
    setCurrency((prev) => {
      const next = prev + MP_KILL_CURRENCY_REWARD;
      persistNow({ currency: next });
      return next;
    });
    setPlayerXp((prev) => {
      const next = prev + MP_KILL_XP_REWARD;
      persistNow({ playerXp: next });
      return next;
    });
  }, [persistNow]);

  const handleJoystickChange = useCallback((input: JoystickInput) => {
    controlsRef.current.joystick = input;
  }, []);

  const handleHudUpdate = useCallback(
    (
      deg: number,
      inside: boolean,
      radarState?: { x: number; z: number; yaw: number }
    ) => {
      setHeadingDeg((prev) => (prev === deg ? prev : deg));
      setInsideCamp((prev) => (prev === inside ? prev : inside));
      if (radarState) {
        setRadarPlayerPos((prev) =>
          Math.abs(prev.x - radarState.x) < 0.25 &&
          Math.abs(prev.z - radarState.z) < 0.25 &&
          Math.abs(prev.yaw - radarState.yaw) < 0.03
            ? prev
            : radarState
        );
      }
    },
    []
  );

  const handleWeaponUpdate = useCallback(
    (
      nextAmmo: number,
      nextMax: number,
      isReloading: boolean,
      nextReloadProgress: number = 0
    ) => {
      const wId = weaponIdRef.current;
      const prevAmmo = ammoCacheRef.current[wId] ?? nextMax;
      if (prevReloadingRef.current && !isReloading && nextAmmo > prevAmmo) {
        const consumed = Math.max(0, nextAmmo - prevAmmo);
        reserveCacheRef.current[wId] = Math.max(
          0,
          (reserveCacheRef.current[wId] ?? nextMax * 4) - consumed
        );
      }
      prevReloadingRef.current = isReloading;
      ammoCacheRef.current[wId] = nextAmmo;
      setAmmo((prev) => (prev === nextAmmo ? prev : nextAmmo));
      setMaxAmmo((prev) => (prev === nextMax ? prev : nextMax));
      setReloading((prev) => (prev === isReloading ? prev : isReloading));
      const clampedProg = isReloading
        ? Math.max(0, Math.min(1, nextReloadProgress))
        : 0;
      setReloadProgress((prev) =>
        Math.abs(prev - clampedProg) < 0.01 ? prev : clampedProg
      );
    },
    []
  );

  const handleViewportWeaponIdChange = useCallback(
    (nextWeapon: WeaponId) => {
      if (!WEAPON_SPECS[nextWeapon]) return;
      if (weaponIdRef.current === 'jokr' && nextWeapon !== 'jokr') {
        handleJokrScopeExit();
      }
      setWeaponId(nextWeapon);
      weaponIdRef.current = nextWeapon;
      syncImmediateWeaponUi(nextWeapon);
      if (screenMode === 'multiplayer-combat') {
        mpSessionRef.current?.updateLocalProfileFields({
          weaponId: nextWeapon,
          classId: getWeaponSoldierClass(nextWeapon),
        });
      }
    },
    [handleJokrScopeExit, screenMode, syncImmediateWeaponUi]
  );

  const handleLookStart = useCallback(() => {
    setHasLooked(true);
  }, []);

  const triggerJump = () => {
    triggerHaptic('tap', mobileSettings.hapticsEnabled);
    controlsRef.current.jumpRequested = true;
    if (controlsRef.current.crouching) {
      controlsRef.current.crouching = false;
      setCrouchOn(false);
    }
    if (controlsRef.current.prone) {
      controlsRef.current.prone = false;
      setProneOn(false);
    }
  };

  const toggleCrouch = () => {
    triggerHaptic('tap', mobileSettings.hapticsEnabled);
    controlsRef.current.prone = false;
    setProneOn(false);
    setCrouchOn((prev) => {
      const next = !prev;
      controlsRef.current.crouching = next;
      return next;
    });
  };

  const toggleProne = () => {
    triggerHaptic('tap', mobileSettings.hapticsEnabled);
    controlsRef.current.crouching = false;
    setCrouchOn(false);
    setProneOn((prev) => {
      const next = !prev;
      controlsRef.current.prone = next;
      return next;
    });
  };

  const toggleLeanSide = (side: -1 | 1) => {
    triggerHaptic('tap', mobileSettings.hapticsEnabled);
    setLeanSide((prev) => {
      const next = prev === side ? 0 : side;
      controlsRef.current.lean = next;
      return next;
    });
  };

  const triggerManualReload = () => {
    if (reloading) return;
    triggerHaptic('tap', mobileSettings.hapticsEnabled);
    controlsRef.current.reloadRequested = true;
  };

  const showBriefNotice = useCallback((msg: string) => {
    setHudNotice(msg);
    window.setTimeout(() => {
      setHudNotice((curr) => (curr === msg ? null : curr));
    }, 1500);
  }, []);

  const selectSpecificWeapon = useCallback(
    (next: WeaponId, _options?: { announceTrial?: boolean }) => {
      const target: WeaponId = WEAPON_CATALOG_ORDER.includes(next) ? next : 'ak47';
      if (weaponIdRef.current !== target) {
        if (weaponIdRef.current === 'jokr') {
          handleJokrScopeExit();
        }
        triggerHaptic('tap', mobileSettings.hapticsEnabled);
      }
      const nextClass = getWeaponSoldierClass(target);
      setSciFiToolEquipped(false);
      setSoldierClass(nextClass);
      setWeaponId(target);
      weaponIdRef.current = target;
      syncImmediateWeaponUi(target);
      if (screenMode === 'multiplayer-combat') {
        mpSessionRef.current?.updateLocalProfileFields({
          weaponId: target,
          classId: nextClass,
        });
      }
    },
    [handleJokrScopeExit, mobileSettings.hapticsEnabled, screenMode, syncImmediateWeaponUi]
  );

  const cycleAllWeaponsOffline = useCallback(() => {
    const idx = WEAPON_CATALOG_ORDER.indexOf(weaponIdRef.current);
    const next = WEAPON_CATALOG_ORDER[(idx + 1) % WEAPON_CATALOG_ORDER.length];
    selectSpecificWeapon(next);
  }, [selectSpecificWeapon]);

  const cycleNextWeapon = useCallback(() => {
    const idx = WEAPON_CATALOG_ORDER.indexOf(weaponIdRef.current);
    const next = WEAPON_CATALOG_ORDER[(idx + 1) % WEAPON_CATALOG_ORDER.length];
    selectSpecificWeapon(next);
  }, [selectSpecificWeapon]);

  const handleLocalHpChange = useCallback((_hp: number, respawning: boolean) => {
    setMpRespawning((prev) => (prev === respawning ? prev : respawning));
  }, []);

  const handleHealthHudUpdate = useCallback((snap: LocalHealthHudSnapshot) => {
    setHealthHud(snap);
    setMpRespawning((prev) => (prev === snap.respawning ? prev : snap.respawning));
  }, []);

  const handleJoystickSprintCancel = useCallback(() => {
    controlsRef.current.lean = 0;
    setLeanSide(0);
    setJoystickSprintCancelNonce((n) => n + 1);
  }, []);

  const handleRoomSessionReady = useCallback((session: MultiplayerRoomSession | null) => {
    mpSessionRef.current = session;
  }, []);

  const handleBulletWhizBy = useCallback((distanceMeters: number) => {
    setWhizEvent((prev) => ({
      nonce: prev.nonce + 1,
      distance: distanceMeters,
    }));
  }, []);

  const handleTogglePause = useCallback(() => {
    setTacticalMapOpen(false);
    setWeaponDrawerOpen(false);
    setIsPaused((prev) => {
      const next = !prev;
      if (next) {
        clearActiveControls();
      }
      return next;
    });
  }, [clearActiveControls]);

  const handleRestartCombat = useCallback(() => {
    clearActiveControls();
    resetAmmoCache();
    syncImmediateWeaponUi(weaponIdRef.current);
    setIsPaused(false);
    setRestartCombatNonce((n) => n + 1);
  }, [clearActiveControls, resetAmmoCache, syncImmediateWeaponUi]);

  // Unified Pointer-Event Fire Button (supports multi-touch hold + drag-to-aim + pointer capture)
  const handleFireDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const el = e.currentTarget;
    if (firePointerIdRef.current !== null) {
      try {
        if (el.hasPointerCapture(firePointerIdRef.current)) return;
      } catch {
        // Stale pointer ID; recover cleanly
      }
    }
    if (e.pointerType !== 'mouse') {
      lastTouchAtRef.current = performance.now();
    }
    firePointerIdRef.current = e.pointerId;
    fireLastPosRef.current = getLiveClientToLogical(e.clientX, e.clientY);
    safeSetPointerCapture(el, e.pointerId);
    controlsRef.current.firing = true;
    controlsRef.current.fireTapQueued = true;
    setIsFiringUi(true);
    setHasLooked(true);
  };

  const handleFireMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (firePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    const pt = getLiveClientToLogical(e.clientX, e.clientY);
    const dx = pt.x - fireLastPosRef.current.x;
    const dy = pt.y - fireLastPosRef.current.y;
    fireLastPosRef.current = pt;
    controlsRef.current.pendingLookDx += dx;
    controlsRef.current.pendingLookDy += dy;
  };

  const handleFireUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (firePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    firePointerIdRef.current = null;
    controlsRef.current.firing = false;
    setIsFiringUi(false);
  };

  // Unified Pointer-Event Aim Button (Tap toggles ADS, Drag steers camera)
  const handleAimDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const el = e.currentTarget;
    if (aimPointerIdRef.current !== null) {
      try {
        if (el.hasPointerCapture(aimPointerIdRef.current)) return;
      } catch {
        // Stale pointer ID; recover cleanly
      }
    }
    if (e.pointerType !== 'mouse') {
      lastTouchAtRef.current = performance.now();
    }
    aimPointerIdRef.current = e.pointerId;
    const aimPt = getLiveClientToLogical(e.clientX, e.clientY);
    aimStartPosRef.current = aimPt;
    aimLastPosRef.current = aimPt;
    aimDraggedRef.current = false;
    safeSetPointerCapture(el, e.pointerId);
    setHasLooked(true);
  };

  const handleAimMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (aimPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    const pt = getLiveClientToLogical(e.clientX, e.clientY);
    const dx = pt.x - aimLastPosRef.current.x;
    const dy = pt.y - aimLastPosRef.current.y;
    aimLastPosRef.current = pt;

    const totalDist = Math.hypot(
      pt.x - aimStartPosRef.current.x,
      pt.y - aimStartPosRef.current.y
    );
    if (totalDist > 6) {
      aimDraggedRef.current = true;
    }

    controlsRef.current.pendingLookDx += dx;
    controlsRef.current.pendingLookDy += dy;
  };

  const handleAimUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (aimPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    aimPointerIdRef.current = null;
    if (!aimDraggedRef.current && !reloading) {
      setAimOn((prev) => {
        const next = !prev;
        controlsRef.current.aiming = next;
        return next;
      });
    }
  };

  const makeSimpleTouchHandlers = (
    pointerIdRef: React.MutableRefObject<number | null>,
    action: () => void
  ) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      const el = e.currentTarget;
      if (pointerIdRef.current !== null) {
        try {
          if (el.hasPointerCapture(pointerIdRef.current)) return;
        } catch {
          // Stale pointer ID; recover cleanly
        }
      }
      if (e.pointerType !== 'mouse') {
        lastTouchAtRef.current = performance.now();
      }
      pointerIdRef.current = e.pointerId;
      safeSetPointerCapture(el, e.pointerId);
      action();
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (pointerIdRef.current !== e.pointerId) return;
      e.stopPropagation();
      pointerIdRef.current = null;
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (pointerIdRef.current !== e.pointerId) return;
      pointerIdRef.current = null;
    },
    onLostPointerCapture: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (pointerIdRef.current !== e.pointerId) return;
      pointerIdRef.current = null;
    },
    onContextMenu: (e: React.MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
    },
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
      if (e.detail === 0) {
        e.stopPropagation();
        action();
      }
    },
  });

  const cardinal = useMemo(() => getCardinalArabic(headingDeg), [headingDeg]);
  const inGameplay =
    screenMode === 'combat' ||
    screenMode === 'training' ||
    (screenMode === 'multiplayer-combat' &&
      mpDeployed &&
      !mpDeployOpen &&
      !mpTeamSelectOpen &&
      !mpLoadoutOpen &&
      !mpMatchEnded);
  const inDroneFpv = droneHud.phase !== 'idle';
  const inVehicle =
    aircraftHud.active || jeepHud.active || inDroneFpv || ac130Hud.active;
  const isCompactMobile = viewport.width < 640;

  // Keep selected deploy spawn point valid if capture ownership or team changes
  useEffect(() => {
    if (!mpDeployOpen) return;
    if (!isSpawnPointAvailable(mpSelectedSpawn, mpTeam, mpCapturePoints)) {
      setMpSelectedSpawn(mpTeam === 'red' ? 'red_base' : 'blue_base');
    }
  }, [mpDeployOpen, mpSelectedSpawn, mpTeam, mpCapturePoints]);

  // Live RTDB ping probe while in multiplayer combat / deploy map
  useEffect(() => {
    if (screenMode !== 'multiplayer-combat') return;
    let active = true;
    const probe = async () => {
      const ms = await measureRtdbPingMs(localPlayerId);
      if (!active || ms === null) return;
      setMpPingMs(ms);
      mpSessionRef.current?.updateLocalProfileFields({ pingMs: ms });
    };
    void probe();
    const timer = window.setInterval(() => {
      void probe();
    }, 4500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [localPlayerId, screenMode]);

  // Clear transient scoreboard overlay when app loses focus
  useEffect(() => {
    if (!inGameplay || isPaused || customizerOpen) {
      return;
    }
    const onBlur = () => setScoreboardOpen(false);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('blur', onBlur);
    };
  }, [customizerOpen, inGameplay, isPaused]);

  // 10-minute synchronized match clock & automatic end-of-round trigger (timer or all 3 points captured)
  const triggerMatchEnd = useCallback(() => {
    clearActiveControls();
    setScoreboardOpen(false);
    setMpDeployOpen(false);
    setMpDeployed(false);
    setMpMatchEnded(true);
    setMpRoundCountdownSec(NEW_ROUND_COUNTDOWN_SEC);
  }, [clearActiveControls]);

  useEffect(() => {
    if (screenMode !== 'multiplayer-combat' || !mpMatchState) {
      setMpDominationRemainingSec(null);
      return;
    }
    const tickClock = () => {
      const nowMs = getServerNowMs();
      const rem = computeMatchRemainingSec(
        mpMatchState.matchStartTime,
        nowMs,
        mpMatchState.durationSec || MATCH_DURATION_SEC
      );
      setMpRemainingSec((prev) => (prev === rem ? prev : rem));

      const domTeam = mpMatchState.dominationTeam ?? null;
      const domEndsAt = mpMatchState.dominationEndsAt ?? null;
      if (domTeam && typeof domEndsAt === 'number' && domEndsAt > 0) {
        const domRem = computeDominationRemainingSec(domEndsAt, nowMs);
        setMpDominationRemainingSec((prev) => (prev === domRem ? prev : domRem));
        if (
          domRem <= 0 &&
          !mpMatchEnded &&
          checkAllPointsCapturedWinner(mpCapturePoints) === domTeam
        ) {
          void mpSessionRef.current?.markMatchEnded(nowMs);
          triggerMatchEnd();
          return;
        }
      } else {
        setMpDominationRemainingSec((prev) => (prev === null ? prev : null));
      }

      if (rem <= 0 && !mpMatchEnded) {
        triggerMatchEnd();
      }
    };
    tickClock();
    const timer = window.setInterval(tickClock, 250);
    return () => window.clearInterval(timer);
  }, [mpCapturePoints, mpMatchEnded, mpMatchState, screenMode, triggerMatchEnd]);

  // End match when server endedAt is set (10m timer, 500 pts win, or 20s Total Domination expiry)
  useEffect(() => {
    if (screenMode !== 'multiplayer-combat' || mpMatchEnded || !mpMatchState) return;
    const hasRemoteEnd =
      typeof mpMatchState.endedAt === 'number' && mpMatchState.endedAt > 0;
    if (hasRemoteEnd) {
      triggerMatchEnd();
    }
  }, [mpMatchEnded, mpMatchState, screenMode, triggerMatchEnd]);

  // Award End-of-Round Coin Rewards (+150 win / +50 loss) once per roundNumber
  const rewardedMatchRoundRef = useRef<number>(0);
  useEffect(() => {
    if (screenMode !== 'multiplayer-combat' || !mpMatchEnded || !mpMatchState) return;
    const roundNum = Math.max(1, Math.round(mpMatchState.roundNumber || 1));
    if (rewardedMatchRoundRef.current === roundNum) return;
    rewardedMatchRoundRef.current = roundNum;
    const outcome = resolveMatchWinner(mpCapturePoints, mpScoreboard, {
      blueScore: mpMatchState.blueScore ?? 0,
      redScore: mpMatchState.redScore ?? 0,
    });
    const won = outcome.winner === mpTeam;
    const deltaCoins = won ? MATCH_WIN_COINS : MATCH_LOSS_COINS;
    const nextCoins = (profileSnapshotRef.current.currency ?? 0) + deltaCoins;
    setCurrency(nextCoins);
    persistNow({ currency: nextCoins });
    showBriefNotice(
      won
        ? `+${deltaCoins} عملة مكافأة الانتصار!`
        : `+${deltaCoins} عملة مكافأة المشاركة`
    );
  }, [
    mpCapturePoints,
    mpMatchEnded,
    mpMatchState,
    mpScoreboard,
    mpTeam,
    persistNow,
    screenMode,
    showBriefNotice,
  ]);

  // Reopen Deploy Map if another player advances roundNumber remotely
  const prevSyncedRoundRef = useRef<number>(1);
  useEffect(() => {
    if (!mpMatchState) {
      prevSyncedRoundRef.current = 1;
      return;
    }
    if (mpMatchState.roundNumber > prevSyncedRoundRef.current) {
      prevSyncedRoundRef.current = mpMatchState.roundNumber;
      setMpCapturePoints(createInitialCapturePoints(mpMatchState.matchStartTime));
      setMpRemainingSec(MATCH_DURATION_SEC);
      if (mpMatchEnded) {
        setMpMatchEnded(false);
        setMpRoundCountdownSec(NEW_ROUND_COUNTDOWN_SEC);
        setMpDeployed(false);
        setMpDeployOpen(true);
        setMpSelectedSpawn(mpTeam === 'red' ? 'red_base' : 'blue_base');
      }
    }
  }, [mpMatchEnded, mpMatchState, mpTeam]);

  // 15-second auto-countdown on Match End MVP screen
  useEffect(() => {
    if (screenMode !== 'multiplayer-combat' || !mpMatchEnded) return;
    let remaining = NEW_ROUND_COUNTDOWN_SEC;
    setMpRoundCountdownSec(remaining);
    const timer = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        window.clearInterval(timer);
        setMpRoundCountdownSec(0);
        void handleStartNewRound();
        return;
      }
      setMpRoundCountdownSec(remaining);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [handleStartNewRound, mpMatchEnded, screenMode]);


  useEffect(() => {
    if (
      !inGameplay ||
      isPaused ||
      !mobileSettings.gyroAimEnabled ||
      !gyroSupported
    ) {
      lastGyroAnglesRef.current = null;
      return;
    }
    const onOrientation = (ev: DeviceOrientationEvent) => {
      if (ev.alpha === null || ev.beta === null) return;
      const prev = lastGyroAnglesRef.current;
      if (!prev) {
        lastGyroAnglesRef.current = { alpha: ev.alpha, beta: ev.beta };
        return;
      }
      let dAlpha = ev.alpha - prev.alpha;
      if (dAlpha > 180) dAlpha -= 360;
      if (dAlpha < -180) dAlpha += 360;
      const dBeta = ev.beta - prev.beta;
      lastGyroAnglesRef.current = { alpha: ev.alpha, beta: ev.beta };

      const clampDelta = (v: number) => Math.max(-14, Math.min(14, v));
      controlsRef.current.pendingGyroDx += clampDelta(-dAlpha * 2.2);
      controlsRef.current.pendingGyroDy += clampDelta(-dBeta * 1.9);
    };
    window.addEventListener('deviceorientation', onOrientation);
    return () => window.removeEventListener('deviceorientation', onOrientation);
  }, [
    gyroSupported,
    inGameplay,
    isPaused,
    mobileSettings.gyroAimEnabled,
  ]);

  const updateCheckDone = updateGate.status !== 'checking';
  const assetsCachedDone = assetPreloadState.done;
  const loadState = computeUnifiedLoadProgress({
    updateCheckDone,
    isUpdating: false,
    assetPreloadPercent: assetPreloadState.percent,
    assetPreloadDone: assetsCachedDone,
    networkDownloads: assetPreloadState.networkDownloads,
    sceneLoadProgress,
    isSceneLoading,
    loadingTimedOut,
    currentLabelAr: '',
    prevDisplayedPct: maxDisplayedLoadPctRef.current,
  });
  if (loadState.percent > maxDisplayedLoadPctRef.current) {
    maxDisplayedLoadPctRef.current = loadState.percent;
  }
  const unifiedLoadPct = loadState.percent;
  const allStartupReady = loadState.allReady;

  useEffect(() => {
    if (!allStartupReady || !loadingVisualDone || loadingOverlayDismissed) return;
    // Hold briefly once the physics bar physically arrives at 100%, then fade out cleanly
    const fadeTimer = window.setTimeout(() => {
      setLoadingFadingOut(true);
    }, 180);
    const hideTimer = window.setTimeout(() => {
      setLoadingOverlayDismissed(true);
    }, 520);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
  }, [allStartupReady, loadingVisualDone, loadingOverlayDismissed]);

  const showUnifiedLoading =
    updateGate.status !== 'updating' && !loadingOverlayDismissed;

  const shellClassName = orientationViewport.isCssRotated
    ? 'landscape-rotated-shell bg-stone-950 select-none'
    : 'relative w-full h-[100dvh] overflow-hidden bg-stone-950 select-none';
  const shellStyle: React.CSSProperties | undefined = orientationViewport.isCssRotated
    ? {
        width: `${orientationViewport.physicalHeight}px`,
        height: `${orientationViewport.physicalWidth}px`,
      }
    : undefined;

  if (updateGate.status === 'updating') {
    return (
      <div
        data-css-rotated={orientationViewport.isCssRotated ? 'true' : 'false'}
        style={shellStyle}
        className={shellClassName}
      >
        <StartupUpdateGate
          status="updating"
          currentVersion={updateGate.currentVersion}
          latestVersion={updateGate.latestVersion}
          updateMessage={updateGate.updateMessage}
          otaProgress={updateGate.otaProgress}
        />
      </div>
    );
  }

  return (
    <main
      dir="ltr"
      data-screen-mode={screenMode}
      data-css-rotated={orientationViewport.isCssRotated ? 'true' : 'false'}
      style={shellStyle}
      className={shellClassName}
    >
      {/* Full-viewport 3D Camp Scene */}
      <div className="absolute inset-0 z-0">
        <CampViewport
          controlsRef={controlsRef}
          screenMode={screenMode}
          soundEnabled={soundEnabled}
          masterVolume={masterVolume}
          lookSensitivity={lookSensitivity}
          cameraSensitivity={cameraSensitivity}
          graphicsQuality={graphicsQuality}
          graphicsSettings={graphicsSettings}
          weaponId={weaponId}
          weaponCamo={weaponCamo}
          weaponOptic={weaponOptic}
          soldierClass={soldierClass}
          uniformColor={uniformColor}
          hasArmor={hasArmor}
          hasBackpack={hasBackpack}
          sciFiToolEquipped={sciFiToolEquipped}
          handGripSocketTuningMap={weaponTuningMap}
          purchasedWeapons={purchasedWeapons}
          purchasedVehicles={purchasedVehicles}
          mpRoomId={mpRoom?.id ?? null}
          localPlayerId={localPlayerId}
          localPlayerName={playerName}
          mpTeam={mpTeam}
          mpDeployed={mpDeployed}
          mpDeployNonce={mpDeployNonce}
          mpDeploySpawn={mpDeploySpawn}
          mpMatchFrozen={mpMatchEnded}
          mpPingMs={mpPingMs}
          mpRoundNumber={mpMatchState?.roundNumber ?? 1}
          isPaused={isPaused || customizerOpen}
          mobileSettings={mobileSettings}
          restartCombatNonce={restartCombatNonce}
          onLoadingChange={setIsSceneLoading}
          onLoadProgress={setSceneLoadProgress}
          onLookStart={handleLookStart}
          onHudUpdate={handleHudUpdate}
          onWeaponUpdate={handleWeaponUpdate}
          onWeaponIdChange={handleViewportWeaponIdChange}
          onCrouchChange={setCrouchOn}
          onProneChange={setProneOn}
          onTargetHit={handleTargetHit}
          onAircraftHudUpdate={setAircraftHud}
          onJeepHudUpdate={setJeepHud}
          onAc130HudUpdate={setAc130Hud}
          onLocalHpChange={handleLocalHpChange}
          onHealthHudUpdate={handleHealthHudUpdate}
          onAimActiveChange={setSniperAimActive}
          onJokrHudUpdate={setJokrHud}
          onJokrScopeExit={handleJokrScopeExit}
          onDroneHudUpdate={setDroneHud}
          onMpNotice={showBriefNotice}
          onBulletWhizBy={handleBulletWhizBy}
          onJoystickSprintCancel={handleJoystickSprintCancel}
          onKillFeedEvent={handleKillFeedEvent}
          onScoreboardChange={setMpScoreboard}
          onMpKillEarned={handleMpKillEarned}
          onRoomSessionReady={handleRoomSessionReady}
          onCapturePointsUpdate={setMpCapturePoints}
          onActiveCaptureZoneChange={setMpActiveCaptureZone}
          onMatchStateUpdate={setMpMatchState}
          onAllPlayersSnapshot={setMpAllPlayers}
          onRequestDeployScreen={handleRequestDeployScreen}
          onLocalTeamSync={setMpTeam}
          onOutOfBoundsChange={setOutOfBoundsHud}
          onCrosshairSpreadChange={setCrosshairSpreadPx}
          onSpottedEnemiesChange={setSpottedEnemies}
          onStaminaChange={setSoldierStamina}
        />
      </div>

      {/* Unified Single Startup Loading Screen synced to Update Check, Offline Cache & Real 3D Asset Build */}
      {showUnifiedLoading && (
        <StartupLoadingScreen
          percent={unifiedLoadPct}
          stageLabelAr={loadState.stageLabelAr}
          version={installedVersion}
          fadingOut={loadingFadingOut}
          onVisualComplete={handleLoadingVisualComplete}
        />
      )}

      {/* Main Start Screen Overlay — blocked until ALL assets and updates finish loading */}
      {screenMode === 'menu' && (!showUnifiedLoading || loadingFadingOut) && (
        <MainMenuOverlay
          playerName={playerName}
          hasConfirmedName={hasConfirmedName}
          onPlayerNameChange={handlePlayerNameChange}
          onConfirmPlayerName={handleConfirmPlayerName}
          playerXp={playerXp}
          bestScore={bestScore}
          currency={currency}
          purchasedWeapons={purchasedWeapons}
          purchasedVehicles={purchasedVehicles}
          lookSensitivity={lookSensitivity}
          cameraSensitivity={cameraSensitivity}
          onSensitivityChange={handleSensitivityChange}
          onCameraSensitivityChange={handleCameraSensitivityChange}
          soundEnabled={soundEnabled}
          onSoundEnabledChange={setSoundEnabled}
          masterVolume={masterVolume}
          onMasterVolumeChange={handleMasterVolumeChange}
          graphicsQuality={graphicsQuality}
          graphicsSettings={graphicsSettings}
          onGraphicsQualityChange={handleGraphicsQualityChange}
          onGraphicsSettingsChange={handleGraphicsSettingsChange}
          mobileSettings={mobileSettings}
          onUpdateMobileSettings={handleUpdateMobileSettings}
          gyroSupported={gyroSupported}
          onRequestGyroPermission={handleRequestGyroPermission}
          weaponId={weaponId}
          onWeaponIdChange={handleSelectOrPurchaseWeapon}
          onPurchaseVehicle={handlePurchaseVehicle}
          weaponCamo={weaponCamo}
          onWeaponCamoChange={handleWeaponCamoChange}
          weaponOptic={weaponOptic}
          onWeaponOpticChange={handleWeaponOpticChange}
          uniformColor={uniformColor}
          onUniformColorChange={handleUniformColorChange}
          hasArmor={hasArmor}
          onToggleArmor={handleToggleArmor}
          hasBackpack={hasBackpack}
          onToggleBackpack={handleToggleBackpack}
          isFullscreen={isFullscreen}
          onToggleFullscreen={toggleFullscreen}
          onEnterCombat={handleEnterCombat}
          onEnterTraining={handleEnterTraining}
          onEnterMultiplayerLobby={handleEnterMultiplayerLobby}
          onQuickDeployOnline={handleQuickDeployOnline}
          deployBusy={mpConnecting}
          onResetSession={handleResetSession}
          onOpenControlCustomizer={() => setCustomizerOpen(true)}
        />
      )}

      {/* Fullscreen Control Layout Customizer Overlay */}
      {customizerOpen && (
        <ControlCustomizerOverlay
          initialLayout={controlLayout}
          initialTab={
            inDroneFpv
              ? 'drone'
              : aircraftHud.active
                ? 'aircraft'
                : jeepHud.active
                  ? 'vehicle'
                  : 'soldier'
          }
          onSave={(nextLayout) => {
            controlLayoutUserEditedRef.current = true;
            saveControlLayout(nextLayout);
            setControlLayout(nextLayout);
            showBriefNotice('تم حفظ تخطيط أزرار التحكم');
          }}
          onClose={() => setCustomizerOpen(false)}
        />
      )}

      {/* Online Multiplayer 3D Lobby & Live Rooms Overlay */}
      {screenMode === 'multiplayer-lobby' && (
        <MultiplayerLobbyOverlay
          playerId={localPlayerId}
          playerName={playerName}
          onPlayerNameChange={handleConfirmPlayerName}
          selectedWeapon={weaponId}
          onSelectWeapon={handleSelectLobbyWeapon}
          selectedUniform={uniformColor}
          onSelectUniform={handleUniformColorChange}
          hasArmor={hasArmor}
          onToggleArmor={handleToggleArmor}
          hasBackpack={hasBackpack}
          onToggleBackpack={handleToggleBackpack}
          onBack={handleReturnToMenu}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={async (room) => {
            await handleJoinRoom(room);
          }}
          isConnecting={mpConnecting}
          lobbyError={mpLobbyError}
          onClearError={() => setMpLobbyError(null)}
        />
      )}

      {/* Multiplayer Dual-Faction Team Select Screen (after joining room) */}
      {screenMode === 'multiplayer-combat' &&
        mpTeamSelectOpen &&
        !mpMatchEnded &&
        mpRoom && (
          <MultiplayerTeamSelectOverlay
            roomName={mpRoom.name}
            myTeam={mpTeam}
            allPlayers={mpAllPlayers}
            pingMs={mpPingMs}
            onSelectTeam={handleSelectTeamAndDeploy}
            onBack={handleReturnToMenu}
          />
        )}

      {/* Regular Army (القوات النظامية) Weapon Loadout Screen */}
      {screenMode === 'multiplayer-combat' &&
        mpLoadoutOpen &&
        !mpMatchEnded &&
        mpRoom && (
          <RegularArmyLoadoutOverlay
            initialWeapon={weaponId}
            weaponCamo={weaponCamo}
            weaponOptic={weaponOptic}
            uniformColor={uniformColor}
            hasArmor={hasArmor}
            hasBackpack={hasBackpack}
            onConfirm={handleConfirmRegularArmyLoadout}
            onBack={handleBackFromRegularArmyLoadout}
          />
        )}

      {/* Phase 2: Multiplayer Tactical Deploy Map Screen (Pre-Spawn & Post-Death) */}
      {screenMode === 'multiplayer-combat' &&
        !mpTeamSelectOpen &&
        !mpLoadoutOpen &&
        mpDeployOpen &&
        !mpMatchEnded &&
        mpRoom && (
          <MultiplayerDeployOverlay
            roomName={mpRoom.name}
            playerName={playerName}
            localPlayerId={localPlayerId}
            myTeam={mpTeam}
            selectedWeapon={weaponId}
            onSelectWeapon={handleSelectLobbyWeapon}
            selectedSpawn={mpSelectedSpawn}
            onSelectSpawn={setMpSelectedSpawn}
            capturePoints={mpCapturePoints}
            allPlayers={mpAllPlayers}
            pingMs={mpPingMs}
            remainingMatchSec={mpRemainingSec}
            isFirstDeploy={mpDeployNonce === 0}
            onSwitchTeam={handleSwitchTeam}
            onDeploy={handleDeployConfirm}
            onLeaveRoom={handleReturnToMenu}
          />
        )}

      {/* Multiplayer Room Connection Loading Screen */}
      {mpConnecting && <OnlineLoadingScreen labelAr={mpLoadingLabel} />}

      {/* Sniper 8x Mil-Dot Tactical Scope Overlay */}
      {inGameplay && !inVehicle && WEAPON_SPECS[weaponId].weaponClass === 'sniper' && sniperAimActive && (
        <div
          aria-hidden="true"
          data-testid="kar98k-scope-overlay"
          className="pointer-events-none fixed inset-0 z-15 flex items-center justify-center overflow-hidden"
        >
          <div
            className="relative w-[min(82vh,82vw)] h-[min(82vh,82vw)] rounded-full border-[5px] border-[#050709] flex items-center justify-center"
            style={{
              boxShadow:
                '0 0 0 9999px rgba(2, 4, 7, 0.9), inset 0 0 30px rgba(0, 0, 0, 0.65)',
            }}
          >
            {/* Authentic Mil-Dot 8x Tactical Reticle */}
            <svg viewBox="0 0 200 200" className="w-full h-full">
              {/* Thin center crosshairs */}
              <line x1="8" y1="100" x2="192" y2="100" stroke="rgba(12,16,20,0.88)" strokeWidth="0.55" />
              <line x1="100" y1="8" x2="100" y2="192" stroke="rgba(12,16,20,0.88)" strokeWidth="0.55" />
              {/* Heavy outer German/Mil-Dot posts */}
              <line x1="0" y1="100" x2="50" y2="100" stroke="rgba(4,6,8,0.98)" strokeWidth="2.6" />
              <line x1="150" y1="100" x2="200" y2="100" stroke="rgba(4,6,8,0.98)" strokeWidth="2.6" />
              <line x1="100" y1="150" x2="100" y2="200" stroke="rgba(4,6,8,0.98)" strokeWidth="2.6" />
              <line x1="100" y1="0" x2="100" y2="42" stroke="rgba(4,6,8,0.98)" strokeWidth="2.2" />
              {/* Classic Mil-Dots along X & Y axes */}
              {[58, 67, 76, 85, 92, 108, 115, 124, 133, 142].map((p) => (
                <React.Fragment key={`mil-${p}`}>
                  <circle cx={p} cy="100" r="1.05" fill="rgba(5,7,10,0.95)" />
                  <circle cx="100" cy={p} r="1.05" fill="rgba(5,7,10,0.95)" />
                </React.Fragment>
              ))}
              {/* Sub-tensions & Bullet Drop Holdover Ticks */}
              {[108, 115, 124, 133].map((y, idx) => (
                <line
                  key={`drop-${y}`}
                  x1={100 - (idx + 2) * 2.2}
                  y1={y}
                  x2={100 + (idx + 2) * 2.2}
                  y2={y}
                  stroke="rgba(5,7,10,0.75)"
                  strokeWidth="0.6"
                />
              ))}
              {/* Glowing illuminated crimson center mil-dot */}
              <circle cx="100" cy="100" r="1.45" fill="#ff2a2a" />
              <text x="16" y="91" fill="rgba(251,191,36,0.82)" fontSize="6.5" fontFamily="monospace" fontWeight="bold">
                8x ZOOM
              </text>
              <text x="155" y="91" fill="rgba(226,232,240,0.78)" fontSize="6" fontFamily="monospace">
                .50 BMG
              </text>
              <text x="18" y="112" fill="rgba(148,163,184,0.75)" fontSize="5" fontFamily="monospace">
                MIL-DOT
              </text>
            </svg>
          </div>
        </div>
      )}

      {/* JOKR / FGM-148 Javelin Digital FLIR CLU Thermal Lock-On Scope */}
      {inGameplay && !inVehicle && weaponId === 'jokr' && jokrHud.scopeActive && (
        <JokrScopeOverlay hud={jokrHud} />
      )}

      {/* Weapon-Specific Dynamic Center Crosshair */}
      {inGameplay &&
        !inVehicle &&
        !isPaused &&
        !(WEAPON_SPECS[weaponId].weaponClass === 'sniper' && sniperAimActive) &&
        !(weaponId === 'jokr' && jokrHud.scopeActive) && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
        >
          {(() => {
            const wClass = WEAPON_SPECS[weaponId].weaponClass;
            const isSmg = wClass === 'smg' || wClass === 'pistol';
            const isLmg = wClass === 'lmg';
            const assistLocked = false;
            const gapPx = Math.max(
              5,
              Math.round(crosshairSpreadPx + (isLmg ? lmgBurstSpread * 8 : 0))
            );
            const armLen = isSmg ? 7 : isLmg ? 11 : wClass === 'shotgun' ? 12 : 9;
            const armColor = assistLocked ? 'bg-amber-300' : 'bg-white/85';
            return (
              <div className="relative flex items-center justify-center">
                <div
                  className={`w-1.5 h-1.5 rounded-full shadow-sm ${
                    assistLocked
                      ? 'bg-red-500 ring-2 ring-amber-300/80'
                      : aimOn && weaponOptic === 'reddot'
                        ? 'bg-red-500 shadow-[0_0_6px_#ef4444]'
                        : isSmg
                          ? 'bg-emerald-300 shadow-[0_0_4px_rgba(110,231,183,0.75)]'
                          : 'bg-amber-300/95'
                  }`}
                />
                <div
                  style={{ right: `${gapPx}px`, width: `${armLen}px` }}
                  className={`absolute h-[1.5px] ${armColor} rounded-full transition-all duration-75`}
                />
                <div
                  style={{ left: `${gapPx}px`, width: `${armLen}px` }}
                  className={`absolute h-[1.5px] ${armColor} rounded-full transition-all duration-75`}
                />
                <div
                  style={{ bottom: `${gapPx}px`, height: `${armLen}px` }}
                  className={`absolute w-[1.5px] ${armColor} rounded-full transition-all duration-75`}
                />
                <div
                  style={{ top: `${gapPx}px`, height: `${armLen}px` }}
                  className={`absolute w-[1.5px] ${armColor} rounded-full transition-all duration-75`}
                />
                {aimOn && weaponOptic === 'scope2x' && (
                  <div className="absolute w-14 h-14 rounded-full border border-amber-300/45" />
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* Training Target Hit Notification */}
      {inGameplay && screenMode === 'training' && hitBanner && (
        <div
          dir="rtl"
          className="pointer-events-none absolute top-20 left-1/2 -translate-x-1/2 z-20 rounded-lg bg-[#1d231a]/90 border border-[#e3bb5b]/80 px-3 py-1 text-xs font-bold text-[#ffe596] shadow-lg"
        >
          {hitBanner.bullseye ? 'إصابة دقيقة في المركز!' : 'إصابة هدف'} +{hitBanner.xp} XP
        </div>
      )}

      {/* Bullet Whiz-By Suppression Dark Edge Vignette */}
      <WhizVignetteOverlay
        active={inGameplay}
        hp={healthHud.hp}
        respawning={healthHud.respawning}
        whizNonce={whizEvent.nonce}
        whizDistance={whizEvent.distance}
      />

      {/* Hit-Alert & Critical Low-Health Blood Edge Vignette */}
      <BloodVignetteOverlay
        active={inGameplay}
        hp={healthHud.hp}
        maxHp={healthHud.maxHp}
        respawning={healthHud.respawning}
        damageFlashNonce={healthHud.damageFlashNonce}
        lastDamageAmount={healthHud.lastDamageAmount}
        lastDamageAngleRad={healthHud.lastDamageAngleRad}
      />

      {/* Hit Zone Crosshair & Headshot Confirmation */}
      {inGameplay && hitIndicator && (
        <div
          aria-hidden="true"
          data-testid="hit-zone-indicator"
          data-zone={hitIndicator.zone}
          className="pointer-events-none fixed inset-0 z-25 flex items-center justify-center"
        >
          <div className="relative flex flex-col items-center">
            <svg
              viewBox="0 0 28 28"
              className={`w-7 h-7 ${
                hitIndicator.zone === 'head'
                  ? 'text-red-400 drop-shadow-[0_0_6px_rgba(248,113,113,0.95)]'
                  : hitIndicator.zone === 'torso'
                    ? 'text-amber-200'
                    : 'text-white/80'
              }`}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            >
              <path d="M5 5l5 5M23 5l-5 5M5 23l5-5M23 23l-5-5" />
            </svg>
            {hitIndicator.zone === 'head' && (
              <span
                dir="rtl"
                className="mt-6 rounded bg-red-950/90 border border-red-400/80 px-2.5 py-0.5 text-[11px] font-extrabold text-red-100 shadow-lg whitespace-nowrap"
              >
                إصابة قاتلة في الرأس!
              </span>
            )}
          </div>
        </div>
      )}

      {/* Top-Center Lerp-Animated Glass Soldier Health Bar */}
      {inGameplay && !ac130Hud.active && !inDroneFpv && (() => {
        const clampedPct = Math.max(0, Math.min(100, displayHealthPct));
        const isCritical = clampedPct < 30;
        const barBg = isCritical
          ? 'linear-gradient(90deg, #dc2626 0%, #f87171 100%)'
          : 'linear-gradient(90deg, #10b981 0%, #34d399 55%, #a7f3d0 100%)';
        const barGlow = isCritical
          ? '0 0 12px rgba(239, 68, 68, 0.7)'
          : '0 0 12px rgba(52, 211, 153, 0.55)';
        return (
          <div
            dir="ltr"
            data-testid="private-health-hud"
            data-health-mode={healthHud.mode}
            data-hp={healthHud.hp}
            data-max-hp={healthHud.maxHp}
            style={{
              top:
                viewport.width < 560
                  ? 'calc(max(16px, var(--sat)) + 106px)'
                  : 'max(16px, var(--sat))',
              width:
                viewport.width < 560
                  ? 'min(276px, 74%)'
                  : viewport.width < 960
                    ? 'min(230px, 28%)'
                    : 'min(320px, 44%)',
              background: 'rgba(15, 23, 42, 0.78)',
              border: '1px solid rgba(255, 255, 255, 0.24)',
            }}
            className="pointer-events-none fixed left-1/2 -translate-x-1/2 z-30 rounded-xl px-3 py-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
          >
            <div className="flex items-center justify-between gap-2 text-xs leading-tight font-extrabold mb-1.5">
              <span
                className={`tabular-nums whitespace-nowrap font-black ${
                  isCritical ? 'text-red-300' : 'text-white'
                }`}
              >
                {healthHud.hp} / {healthHud.maxHp}
              </span>
              <span dir="rtl" className="text-white truncate">
                {healthHud.label}
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-black/55 border border-white/20 overflow-hidden p-[1px]">
              <div
                style={{
                  width: `${clampedPct}%`,
                  background: barBg,
                  boxShadow: barGlow,
                }}
                className="h-full rounded-full"
              />
            </div>
          </div>
        );
      })()}

      {/* Brief HUD Setting Notice */}
      {inGameplay && hudNotice && (
        <div
          dir="rtl"
          className="pointer-events-none absolute top-14 right-3 z-30 text-xs font-bold text-[#f7de91] drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]"
        >
          {hudNotice}
        </div>
      )}

      {/* Out-of-Bounds 10s Countdown Warning Banner */}
      {inGameplay && outOfBoundsHud.active && (
        <div
          dir="rtl"
          role="alert"
          data-testid="out-of-bounds-banner"
          className="pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 z-40 rounded-xl bg-red-950/92 border-2 border-red-400 px-5 py-2.5 text-center shadow-[0_10px_30px_rgba(220,38,38,0.6)] animate-pulse"
        >
          <span className="text-xs sm:text-sm font-black text-red-100">
            تحذير: أنت تغادر منطقة العمليات - عد فوراً خلال {outOfBoundsHud.secondsLeft} ثوانٍ!
          </span>
        </div>
      )}

      {/* Squad-Style Bearing Compass Strip & Auto-Fading Stamina Bar (Mobile) */}
      {inGameplay &&
        !inVehicle &&
        !inDroneFpv &&
        !ac130Hud.active &&
        !(weaponId === 'jokr' && jokrHud.scopeActive) && (
        <SquadCompassStrip
          visible={true}
          headingDeg={headingDeg}
          stamina01={soldierStamina}
          contextLabel={
            screenMode === 'training'
              ? `${trainingHits} هدف`
              : screenMode === 'multiplayer-combat' && mpRoom?.name
                ? mpRoom.name
                : insideCamp
                  ? 'داخل المعسكر'
                  : 'خارج المعسكر'
          }
        />
      )}

      {/* Top-Left Corner Bar: Mobile-first 44px touch buttons (Pause + Fullscreen) */}
      {inGameplay && !inDroneFpv && (
        <header className="pointer-events-none fixed inset-0 z-30">
          {!inVehicle ? (
            <div
              style={{
                top: 'max(14px, var(--sat))',
                left: 'max(14px, var(--sal))',
              }}
              className="pointer-events-none fixed flex items-center gap-2"
            >
              <button
                type="button"
                {...makeMultiTouchTapProps(handleTogglePause, lastTouchAtRef)}
                aria-label="إيقاف مؤقت"
                className="pointer-events-auto hud-glass-btn w-11 h-11 rounded-xl text-white active:scale-90 transition-transform touch-none select-none flex items-center justify-center cursor-pointer shrink-0"
              >
                <Pause className="w-5 h-5" />
              </button>

              <button
                type="button"
                data-fullscreen-toggle="true"
                {...makeMultiTouchTapProps(toggleFullscreen, lastTouchAtRef, {
                  useTouchEnd: true,
                })}
                aria-label={isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}
                className="pointer-events-auto hud-glass-btn w-11 h-11 rounded-xl text-white/90 active:scale-90 transition-transform touch-none select-none flex items-center justify-center cursor-pointer shrink-0"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
            </div>
          ) : (
            <div
              style={{
                top: 'max(14px, var(--sat))',
                left: 'calc(max(14px, var(--sal)) + 78px)',
                gap: '8px',
              }}
              className="pointer-events-none fixed flex items-center"
            >
              <button
                type="button"
                {...makeMultiTouchTapProps(handleTogglePause, lastTouchAtRef)}
                aria-label="إيقاف مؤقت"
                className="pointer-events-auto hud-glass-btn w-11 h-11 rounded-xl text-white active:scale-90 transition-transform touch-none select-none flex items-center justify-center cursor-pointer"
              >
                <Pause className="w-5 h-5" />
              </button>

              <button
                type="button"
                data-fullscreen-toggle="true"
                {...makeMultiTouchTapProps(toggleFullscreen, lastTouchAtRef, {
                  useTouchEnd: true,
                })}
                aria-label={isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}
                className="pointer-events-auto hud-glass-btn w-11 h-11 rounded-xl text-white/90 active:scale-90 transition-transform touch-none select-none flex items-center justify-center cursor-pointer"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
            </div>
          )}

          {inGameplay && mpRespawning && (
            <div
              dir="rtl"
              data-testid="respawn-countdown-banner"
              className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center"
            >
              <div className="rounded-xl bg-red-950/88 border border-red-400/70 px-5 py-3 text-center shadow-[0_10px_30px_rgba(0,0,0,0.75)]">
                <div className="text-sm font-extrabold text-red-100">
                  تمت إصابتك! جاري إعادة الانتشار
                </div>
                <div className="mt-1 text-2xl font-black text-amber-300 tabular-nums">
                  {healthHud.respawnSeconds && healthHud.respawnSeconds > 0
                    ? `${healthHud.respawnSeconds}`
                    : '...'}
                </div>
              </div>
            </div>
          )}
        </header>
      )}

      {/* Multiplayer Kill Feed, Objectives Bar, Capture Progress & 2-Column Scoreboard */}
      <MultiplayerCombatHud
        visible={
          screenMode === 'multiplayer-combat' &&
          mpDeployed &&
          !mpDeployOpen &&
          !mpMatchEnded &&
          !inDroneFpv &&
          !isPaused
        }
        roomName={mpRoom?.name}
        localPlayerId={localPlayerId}
        myTeam={mpTeam}
        killFeed={mpKillFeed}
        scoreboard={mpScoreboard}
        scoreboardOpen={scoreboardOpen}
        capturePoints={mpCapturePoints}
        activeCaptureZone={mpActiveCaptureZone}
        remainingMatchSec={mpRemainingSec}
        blueScore={mpMatchState?.blueScore ?? 0}
        redScore={mpMatchState?.redScore ?? 0}
        dominationTeam={mpMatchState?.dominationTeam ?? null}
        dominationRemainingSec={mpDominationRemainingSec}
        ac130Active={ac130Hud.active}
        onCloseScoreboard={() => setScoreboardOpen(false)}
      />

      {/* Top-Right Compact Live Tactical Minimap + Tab Expandable Semi-Transparent Overlay */}
      {inGameplay && !inDroneFpv && !isPaused && (
        <LiveTacticalRadar
          mode={screenMode === 'multiplayer-combat' ? 'mp' : 'solo'}
          localPos={radarPlayerPos}
          localPlayerId={localPlayerId}
          localPlayerName={playerName}
          myTeam={mpTeam}
          capturePoints={mpCapturePoints}
          allPlayers={mpAllPlayers}
          expanded={tacticalMapOpen}
          onToggleExpanded={setTacticalMapOpen}
          onOpenScoreboard={
            screenMode === 'multiplayer-combat'
              ? () => setScoreboardOpen(true)
              : undefined
          }
          ac130Active={ac130Hud.active}
          spottedEnemies={spottedEnemies}
        />
      )}

      {/* Phase 3: End-of-Round Winner & Top 3 MVP Podium */}
      <MatchEndMvpOverlay
        visible={screenMode === 'multiplayer-combat' && mpMatchEnded}
        myTeam={mpTeam}
        capturePoints={mpCapturePoints}
        scoreboard={mpScoreboard}
        blueScore={mpMatchState?.blueScore ?? 0}
        redScore={mpMatchState?.redScore ?? 0}
        countdownSec={mpRoundCountdownSec}
        onStartNewRound={() => void handleStartNewRound()}
        onReturnLobby={handleReturnToMenu}
      />

      {/* Auto-fading Hint */}
      {inGameplay && !inVehicle && !isPaused && (
        <div
          dir="rtl"
          className={`pointer-events-none absolute left-1/2 -translate-x-1/2 top-[218px] sm:top-auto sm:bottom-[88px] z-20 text-xs font-medium text-white/90 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] whitespace-nowrap transition-opacity duration-500 ${
            hasLooked ? 'opacity-0' : 'opacity-100'
          }`}
        >
          {screenMode === 'training'
            ? 'أصِب الأهداف الثابتة والمتحركة لرفع نقاط XP'
            : 'اسحب الشاشة للالتفاف · عصا اليسار للحركة'}
        </div>
      )}

      {/* Delta-Wing FPV Drone HUD (20:9 Landscape Direct Touch + Fire-and-Forget) */}
      {inGameplay && !aircraftHud.active && !jeepHud.active && !ac130Hud.active && (
        <DroneFpvOverlay
          hud={droneHud}
          controlsRef={controlsRef}
          onLaunch={handleDroneLaunch}
          onReturnToTruck={handleDroneReturnToTruck}
          onFireAndForget={handleDroneFireAndForget}
          onTogglePause={handleTogglePause}
          isPaused={isPaused || customizerOpen}
          layout={controlLayout.drone}
        />
      )}

      {/* AC-130 Heavy Gunship Terminal Prompt & Optical HUD */}
      {inGameplay && !aircraftHud.active && !jeepHud.active && !inDroneFpv && (
        <Ac130HudOverlay
          hud={ac130Hud}
          isPaused={isPaused}
          controlsRef={controlsRef}
          onActivateTerminal={handleActivateAc130}
          onExitGunship={handleExitAc130}
        />
      )}

      {/* Flight HUD */}
      {inGameplay && !jeepHud.active && !inDroneFpv && !ac130Hud.active && (
        <FlightHudOverlay
          hud={aircraftHud}
          controlsRef={controlsRef}
          onEnterOrExit={() => {
            controlsRef.current.flightEnterExitRequested = true;
          }}
          onSwitchCamera={() => {
            controlsRef.current.flightCameraToggleRequested = true;
          }}
          onToggleGear={() => {
            controlsRef.current.flightGearToggleRequested = true;
          }}
          onFireMissile={() => {
            controlsRef.current.flightFireMissileRequested = true;
          }}
          onToggleMissileType={() => {
            controlsRef.current.flightMissileTypeToggleRequested = true;
          }}
          onDeployFlares={() => {
            controlsRef.current.flightFlaresRequested = true;
          }}
          layout={controlLayout.aircraft}
        />
      )}

      {/* Recon Jeep & Mobile Drone Command Truck HUD */}
      {inGameplay && !aircraftHud.active && !inDroneFpv && !ac130Hud.active && (
        <JeepHudOverlay
          hud={jeepHud}
          controlsRef={controlsRef}
          onEnterOrExit={() => {
            controlsRef.current.jeepEnterExitRequested = true;
          }}
          onSwitchCamera={() => {
            controlsRef.current.jeepCameraToggleRequested = true;
          }}
          onToggleLights={() => {
            controlsRef.current.jeepLightsToggleRequested = true;
          }}
          onHorn={() => {
            controlsRef.current.jeepHornRequested = true;
          }}
          onDeploySmoke={() => {
            controlsRef.current.jeepSmokeRequested = true;
          }}
          onToggleThermal={() => {
            controlsRef.current.jeepThermalToggleRequested = true;
          }}
          onLaunchDroneFromTruck={handleDroneLaunchFromTruck}
          droneTruckCooldownLeft={droneHud.truckCooldownLeft}
          layout={controlLayout.vehicle}
        />
      )}

      {/* Unified Ergonomic Soldier Mobile Controls (Polar Thumb-Arc + 135x135 Joystick + 3-Slot Weapon Bar) */}
      {inGameplay && !inVehicle && !isPaused && (() => {
        const sLayout = controlLayout.soldier;
        const sDef = DEFAULT_CONTROL_LAYOUT.soldier;
        const sameSoldierItem = (
          a: typeof sLayout.joystick,
          b: typeof sDef.joystick
        ) =>
          Math.abs(a.xPct - b.xPct) <= 0.25 &&
          Math.abs(a.yPct - b.yPct) <= 0.25 &&
          Math.abs(a.scale - b.scale) <= 0.02;
        const isDefaultSoldierLayout =
          sameSoldierItem(sLayout.joystick, sDef.joystick) &&
          sameSoldierItem(sLayout.reload, sDef.reload) &&
          sameSoldierItem(sLayout.prone, sDef.prone) &&
          sameSoldierItem(sLayout.crouch, sDef.crouch) &&
          sameSoldierItem(sLayout.jump, sDef.jump) &&
          sameSoldierItem(sLayout.aim, sDef.aim) &&
          sameSoldierItem(sLayout.fire, sDef.fire);

        // Compact responsive scale only on narrow portrait screens so zero elements collide
        const compactPortrait = viewport.width < 660;
        const joySizePx = compactPortrait ? 114 : 135;
        const arcButtonScale = compactPortrait ? 0.72 : 1;
        const arcRadiusPx = compactPortrait ? 100 : THUMB_ARC_RADIUS_PX;
        const fireAnchorBottom = compactPortrait ? 18 : FIRE_ANCHOR_BOTTOM_PX;
        const fireAnchorRight = compactPortrait ? 38 : FIRE_ANCHOR_RIGHT_PX;
        const fireSizePx = Math.round(FIRE_BUTTON_SIZE_PX * arcButtonScale);
        const fireCenterBottom = fireAnchorBottom + fireSizePx / 2;
        const fireCenterRight = fireAnchorRight + fireSizePx / 2;

        const computePolarStyle = (angleDeg: number, rawSizePx: number, opacity: number): React.CSSProperties => {
          const btnSize = Math.round(rawSizePx * arcButtonScale);
          const off = computeThumbArcButtonOffset(angleDeg, arcRadiusPx);
          const centerRight = fireCenterRight + off.rightOffsetFromFireCenter;
          const centerBottom = fireCenterBottom + off.bottomOffsetFromFireCenter;
          return {
            position: 'fixed',
            right: Math.max(6, Math.round(centerRight - btnSize / 2)),
            bottom: Math.max(8, Math.round(centerBottom - btnSize / 2)),
            width: btnSize,
            height: btnSize,
            opacity,
          };
        };

        void cycleAllWeaponsOffline;
        void showBriefNotice;
        void attemptPurchaseWeapon;
        void getWeaponSoldierClass;
        void lastPrimaryWeaponRef;
        void savedOwnedWeaponRef;

        const joystickNode = (
          <div
            style={
              isDefaultSoldierLayout
                ? {
                    position: 'fixed',
                    left: compactPortrait ? 16 : 28,
                    bottom: compactPortrait ? 18 : 24,
                    opacity: sLayout.joystick.opacity,
                  }
                : getControlFixedStyle(sLayout.joystick, {
                    tab: 'soldier',
                    id: 'joystick',
                    viewport,
                  })
            }
            className="pointer-events-none z-20"
          >
            <MobileJoystick
              onChange={handleJoystickChange}
              sprintCancelNonce={joystickSprintCancelNonce}
              onSprintLockChange={(sprinting) => {
                if (sprinting) {
                  triggerHaptic('sprint', mobileSettings.hapticsEnabled);
                }
              }}
              size={isDefaultSoldierLayout ? joySizePx : 116}
            />
          </div>
        );

        const reloadRingR = 23.5;
        const reloadRingCircumference = 2 * Math.PI * reloadRingR;
        const clampedReloadProgress = Math.max(0, Math.min(1, reloadProgress));
        const reloadRingDashOffset =
          reloadRingCircumference * (1 - clampedReloadProgress);
        const isShotgunActive = WEAPON_SPECS[weaponId].weaponClass === 'shotgun';
        const reloadCenterLabel = isShotgunActive
          ? `${ammo}/${maxAmmo}`
          : `${Math.round(clampedReloadProgress * 100)}%`;

        const reloadNode = (
          <button
            type="button"
            data-testid="hud-reload-btn"
            style={
              isDefaultSoldierLayout
                ? computePolarStyle(68, 54, sLayout.reload.opacity)
                : getControlFixedStyle(sLayout.reload, {
                    tab: 'soldier',
                    id: 'reload',
                    viewport,
                  })
            }
            {...makeSimpleTouchHandlers(reloadTouchIdRef, triggerManualReload)}
            disabled={reloading || ammo >= maxAmmo}
            aria-label="إعادة التلقيم"
            title="إعادة التلقيم"
            className="pointer-events-auto hud-glass-circle z-20 text-white disabled:opacity-75 active:scale-90 touch-none select-none flex items-center justify-center cursor-pointer relative"
          >
            {reloading && (
              <svg
                viewBox="0 0 54 54"
                className="pointer-events-none absolute inset-0 w-full h-full -rotate-90 drop-shadow-[0_0_6px_rgba(245,158,11,0.55)]"
                aria-hidden="true"
              >
                <circle
                  cx="27"
                  cy="27"
                  r={reloadRingR}
                  fill="none"
                  stroke="rgba(255,255,255,0.2)"
                  strokeWidth="2.8"
                />
                <circle
                  cx="27"
                  cy="27"
                  r={reloadRingR}
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth="3.4"
                  strokeLinecap="round"
                  strokeDasharray={reloadRingCircumference}
                  strokeDashoffset={reloadRingDashOffset}
                />
              </svg>
            )}
            {reloading ? (
              <span
                dir="ltr"
                className="text-[10px] font-bold tracking-tight text-amber-200 tabular-nums leading-none"
              >
                {reloadCenterLabel}
              </span>
            ) : (
              <TacticalReloadIcon />
            )}
          </button>
        );

        const jumpNode = (
          <button
            type="button"
            data-testid="hud-jump-btn"
            style={
              isDefaultSoldierLayout
                ? computePolarStyle(96, 56, sLayout.jump.opacity)
                : getControlFixedStyle(sLayout.jump, {
                    tab: 'soldier',
                    id: 'jump',
                    viewport,
                  })
            }
            {...makeSimpleTouchHandlers(jumpTouchIdRef, triggerJump)}
            aria-label="قفز وتسلق"
            title="قفز"
            className="pointer-events-auto hud-glass-circle z-20 text-white active:scale-90 touch-none select-none flex items-center justify-center cursor-pointer"
          >
            <TacticalJumpIcon />
          </button>
        );

        const aimNode = (
          <button
            type="button"
            data-testid="hud-ads-btn"
            style={
              isDefaultSoldierLayout
                ? computePolarStyle(122, 62, sLayout.aim.opacity)
                : getControlFixedStyle(sLayout.aim, {
                    tab: 'soldier',
                    id: 'aim',
                    viewport,
                  })
            }
            onPointerDown={handleAimDown}
            onPointerMove={handleAimMove}
            onPointerUp={handleAimUp}
            onPointerCancel={handleAimUp}
            onLostPointerCapture={handleAimUp}
            onContextMenu={(e) => e.preventDefault()}
            aria-pressed={aimOn}
            aria-label="تصويب دقيق"
            title="تصويب دقيق (ADS)"
            className={`pointer-events-auto hud-glass-circle z-20 active:scale-90 touch-none select-none flex items-center justify-center cursor-pointer ${
              aimOn
                ? '!border-2 !border-[#f97316] !bg-orange-500/30 text-amber-100 shadow-[0_0_22px_rgba(249,115,22,0.65)]'
                : 'text-white'
            }`}
          >
            <TacticalScopeIcon />
          </button>
        );

        const crouchNode = (
          <button
            type="button"
            data-testid="hud-crouch-btn"
            style={
              isDefaultSoldierLayout
                ? computePolarStyle(148, 56, sLayout.crouch.opacity)
                : getControlFixedStyle(sLayout.crouch, {
                    tab: 'soldier',
                    id: 'crouch',
                    viewport,
                  })
            }
            {...makeSimpleTouchHandlers(crouchTouchIdRef, toggleCrouch)}
            aria-pressed={crouchOn}
            aria-label="انحناء تكتيكي"
            title="انحناء"
            className={`pointer-events-auto hud-glass-circle z-20 active:scale-90 touch-none select-none flex items-center justify-center cursor-pointer ${
              crouchOn
                ? '!border-2 !border-[#f59e0b] !bg-amber-500/35 text-amber-100 shadow-[0_0_18px_rgba(245,158,11,0.55)]'
                : 'text-white'
            }`}
          >
            <TacticalCrouchIcon />
          </button>
        );

        const proneNode = (
          <button
            type="button"
            data-testid="hud-prone-btn"
            style={
              isDefaultSoldierLayout
                ? computePolarStyle(175, 56, sLayout.prone.opacity)
                : getControlFixedStyle(sLayout.prone, {
                    tab: 'soldier',
                    id: 'prone',
                    viewport,
                  })
            }
            {...makeSimpleTouchHandlers(proneTouchIdRef, toggleProne)}
            aria-pressed={proneOn}
            aria-label="انبطاح كامل"
            title="انبطاح"
            className={`pointer-events-auto hud-glass-circle z-20 active:scale-90 touch-none select-none flex items-center justify-center cursor-pointer ${
              proneOn
                ? '!border-2 !border-[#f59e0b] !bg-amber-500/35 text-amber-100 shadow-[0_0_18px_rgba(245,158,11,0.55)]'
                : 'text-white'
            }`}
          >
            <TacticalProneIcon />
          </button>
        );

        const fireNode = (
          <button
            type="button"
            data-testid="hud-fire-btn"
            style={
              isDefaultSoldierLayout
                ? {
                    position: 'fixed',
                    right: fireAnchorRight,
                    bottom: fireAnchorBottom,
                    width: fireSizePx,
                    height: fireSizePx,
                    opacity: sLayout.fire.opacity,
                  }
                : getControlFixedStyle(sLayout.fire, {
                    tab: 'soldier',
                    id: 'fire',
                    viewport,
                  })
            }
            onPointerDown={handleFireDown}
            onPointerMove={handleFireMove}
            onPointerUp={handleFireUp}
            onPointerCancel={handleFireUp}
            onLostPointerCapture={handleFireUp}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="إطلاق النار"
            title="إطلاق النار (اضغط واسحب للتصويب)"
            className={`pointer-events-auto z-20 rounded-full border-2 flex items-center justify-center touch-none select-none transition-transform active:scale-90 cursor-pointer p-1.5 ${
              isDefaultSoldierLayout ? '' : 'w-[86px] h-[86px]'
            } ${
              reloading
                ? 'bg-[rgba(15,23,42,0.55)] border-white/25 text-white/45'
                : isFiringUi
                  ? 'bg-gradient-to-b from-[#f97316]/90 to-[#ef4444]/95 border-amber-200 text-white scale-90 shadow-[0_0_30px_rgba(249,115,22,0.85)]'
                  : 'bg-gradient-to-b from-[#f97316]/55 to-[#ef4444]/75 border-[#f97316] text-white shadow-[0_0_24px_rgba(239,68,68,0.6),inset_0_0_12px_rgba(249,115,22,0.35)] hover:from-[#f97316]/70 hover:to-[#ef4444]/85'
            }`}
          >
            <div className="w-full h-full rounded-full border border-white/45 bg-black/20 flex items-center justify-center">
              <TacticalFireIcon />
            </div>
          </button>
        );

        return (
          <>
            {joystickNode}

            {/* Bottom-center ammo counter + quick weapon switch button (FN SCAR <-> Javelin) */}
            <div
              dir="ltr"
              style={
                compactPortrait
                  ? {
                      top: 'calc(max(16px, var(--sat)) + 160px)',
                      left: '50%',
                      transform: 'translateX(-50%)',
                    }
                  : {
                      bottom: 16,
                      left: '50%',
                      transform: 'translateX(-50%)',
                    }
              }
              className="fixed z-20 flex items-center gap-2 select-none"
            >
              <div
                data-testid="soldier-ammo-readout"
                style={{
                  background: 'rgba(15, 23, 42, 0.78)',
                  border: '1px solid rgba(255, 255, 255, 0.2)',
                }}
                className="pointer-events-none px-3.5 py-1.5 rounded-lg flex items-baseline gap-1 shadow-[0_6px_20px_rgba(0,0,0,0.42)] tabular-nums"
              >
                <span className="text-sm sm:text-base font-black text-white leading-none">
                  {ammo}
                </span>
                <span className="text-[11px] sm:text-xs font-semibold text-white/60 leading-none">
                  / {reserveCacheRef.current[weaponId] ?? (weaponId === 'jokr' ? 4 : maxAmmo * 4)}
                </span>
              </div>

              <button
                type="button"
                data-testid="hud-switch-weapon-btn"
                aria-label="قائمة اختبار الأسلحة"
                title="قائمة جميع الأسلحة"
                {...makeSimpleTouchHandlers(switchTouchIdRef, () =>
                  setWeaponDrawerOpen((prev) => !prev)
                )}
                style={{
                  background: weaponDrawerOpen
                    ? 'rgba(217, 119, 6, 0.55)'
                    : weaponId === 'jokr'
                      ? 'rgba(16, 185, 129, 0.42)'
                      : 'rgba(15, 23, 42, 0.78)',
                  border: weaponDrawerOpen
                    ? '1px solid rgba(251, 191, 36, 0.85)'
                    : weaponId === 'jokr'
                      ? '1px solid rgba(52, 211, 153, 0.6)'
                      : '1px solid rgba(255, 255, 255, 0.28)',
                  touchAction: 'none',
                }}
                className="px-3 py-1.5 rounded-lg flex items-center gap-1.5 text-white shadow-[0_6px_20px_rgba(0,0,0,0.42)] active:scale-95 transition-transform cursor-pointer"
              >
                <span className="text-[11px] sm:text-xs font-black tracking-wide leading-none">
                  {SHORT_WEAPON_LABELS[weaponId] ?? WEAPON_SPECS[weaponId].nameAr}
                </span>
                {WEAPON_CATALOG_ORDER.length > 1 && (
                  <span className="text-[10px] font-bold text-amber-300 leading-none tabular-nums">
                    {WEAPON_CATALOG_ORDER.length}
                  </span>
                )}
              </button>

              {WEAPON_CATALOG_ORDER.length > 1 && (
                <button
                  type="button"
                  data-testid="hud-next-weapon-btn"
                  aria-label="السلاح التالي"
                  title="السلاح التالي"
                  onClick={cycleNextWeapon}
                  style={{
                    background: 'rgba(15, 23, 42, 0.78)',
                    border: '1px solid rgba(255, 255, 255, 0.24)',
                    touchAction: 'none',
                  }}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-amber-300 shadow-[0_6px_20px_rgba(0,0,0,0.42)] active:scale-90 transition-transform cursor-pointer"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="w-4 h-4 shrink-0"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M9 18l6-6-6-6" />
                  </svg>
                </button>
              )}
            </div>

            <QuickWeaponDrawer
              open={weaponDrawerOpen}
              activeWeapon={weaponId}
              onSelect={(wid) => selectSpecificWeapon(wid)}
              onClose={() => setWeaponDrawerOpen(false)}
            />

            {/* Right Thumb-Arc Polar Cluster (Prone 175°, Crouch 148°, ADS 122°, Jump 96°, Reload 68°, Fire Anchor) */}
            {proneNode}
            {crouchNode}
            {aimNode}
            {jumpNode}
            {reloadNode}
            {fireNode}

            {/* Tactical Lean / Peek Q & E cleanly arranged below Pause (top: 66px) without crowding */}
            <div
              style={{
                top: 'calc(max(16px, var(--sat)) + 50px)',
                left: 'max(16px, var(--sal))',
                gap: '10px',
              }}
              className="pointer-events-none fixed z-20 flex items-center"
            >
              <button
                type="button"
                {...makeSimpleTouchHandlers(leanLeftTouchIdRef, () => toggleLeanSide(-1))}
                aria-pressed={leanSide === -1}
                aria-label="انحناء لليسار"
                title="انحناء لليسار"
                className={`pointer-events-auto hud-glass-btn w-9 h-9 active:scale-90 transition-all touch-none select-none flex items-center justify-center cursor-pointer ${
                  leanSide === -1
                    ? '!bg-amber-500/80 !border-amber-200 !text-stone-950 shadow-[0_0_14px_rgba(245,158,11,0.55)]'
                    : 'text-white/90'
                }`}
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M14 20v-7l-4-6" />
                  <circle cx="9" cy="5" r="1.5" fill="currentColor" stroke="none" />
                </svg>
              </button>

              <button
                type="button"
                {...makeSimpleTouchHandlers(leanRightTouchIdRef, () => toggleLeanSide(1))}
                aria-pressed={leanSide === 1}
                aria-label="انحناء لليمين"
                title="انحناء لليمين"
                className={`pointer-events-auto hud-glass-btn w-9 h-9 active:scale-90 transition-all touch-none select-none flex items-center justify-center cursor-pointer ${
                  leanSide === 1
                    ? '!bg-amber-500/80 !border-amber-200 !text-stone-950 shadow-[0_0_14px_rgba(245,158,11,0.55)]'
                    : 'text-white/90'
                }`}
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M10 20v-7l4-6" />
                  <circle cx="15" cy="5" r="1.5" fill="currentColor" stroke="none" />
                </svg>
              </button>

              <button
                type="button"
                data-testid="hud-calibration-toggle-btn"
                onClick={() => setCalibrationOpen((prev) => !prev)}
                aria-pressed={calibrationOpen}
                aria-label="أداة معايرة السلاح واليدين"
                title="معايرة السلاح واليدين"
                className={`pointer-events-auto hud-glass-btn h-9 px-2.5 gap-1.5 active:scale-90 transition-all touch-none select-none flex items-center justify-center cursor-pointer ${
                  calibrationOpen
                    ? '!bg-amber-500/85 !border-amber-200 !text-stone-950 shadow-[0_0_14px_rgba(245,158,11,0.55)]'
                    : 'text-amber-300'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                <span className="text-[10px] font-bold">معايرة</span>
              </button>
            </div>

            <WeaponCalibrationPanel
              open={calibrationOpen}
              weaponKey={sciFiToolEquipped ? 'scifi_tool' : weaponId}
              weaponLabel={
                sciFiToolEquipped
                  ? 'أداة التوجيه'
                  : (SHORT_WEAPON_LABELS[weaponId] ?? WEAPON_SPECS[weaponId].nameAr)
              }
              tuning={resolveWeaponHandGripTuning(
                weaponTuningMap,
                sciFiToolEquipped ? 'scifi_tool' : weaponId
              )}
              onChange={handleCalibrationChange}
              onSave={handleCalibrationSave}
              onReset={handleCalibrationReset}
              onClose={() => setCalibrationOpen(false)}
            />
          </>
        );
      })()}

      {/* Pause Overlay (Quick Audio/Sensitivity + Graphics Quality + Mobile Aids + Customizer + Restart + Exit) */}
      {inGameplay && (
        <PauseMenuModal
          open={isPaused && !customizerOpen}
          soundEnabled={soundEnabled}
          masterVolume={masterVolume}
          lookSensitivity={lookSensitivity}
          cameraSensitivity={cameraSensitivity}
          graphicsQuality={graphicsQuality}
          graphicsSettings={graphicsSettings}
          mobileSettings={mobileSettings}
          gyroSupported={gyroSupported}
          isFullscreen={isFullscreen}
          onResume={handleTogglePause}
          onRestart={
            screenMode === 'combat' ? handleRestartCombat : handleEnterTraining
          }
          onOpenCustomizer={() => setCustomizerOpen(true)}
          onExitToMenu={handleReturnToMenu}
          onToggleSound={() => setSoundEnabled((s) => !s)}
          onSoundEnabledChange={setSoundEnabled}
          onMasterVolumeChange={handleMasterVolumeChange}
          onSensitivityChange={handleSensitivityChange}
          onCameraSensitivityChange={handleCameraSensitivityChange}
          onGraphicsQualityChange={handleGraphicsQualityChange}
          onGraphicsSettingsChange={handleGraphicsSettingsChange}
          onUpdateMobileSettings={handleUpdateMobileSettings}
          onRequestGyroPermission={handleRequestGyroPermission}
          onToggleFullscreen={toggleFullscreen}
        />
      )}
    </main>
  );
}
