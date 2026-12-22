import * as THREE from 'three';
import { GroundVehicleKind, SpatialSoundType, WeaponId } from '../types/controls';
import {
  DRONE_FLIGHT_AUDIO_MAX_DIST_M,
  GUNSHOT_ECHO_DELAY_MS,
  GUNSHOT_ECHO_VOLUME,
  GUNSHOT_MAX_HEAR_DISTANCE_M,
  HEAVY_EXPLOSION_AC130_MAX_DIST_M,
  VEHICLE_DRONE_MAX_DIST_M,
  computeDroneSpatialGain,
  computeSpatialGunshotGain,
  getSoundSpatialProfile,
} from '../multiplayer/roomLogic';
import {
  ConcurrentVoiceLimiter,
  MAX_CONCURRENT_VOICES,
} from './audioVoiceLimiter';
import {
  decodeAudioAssetSmart,
  fetchAssetBlobUrlSmart,
} from '../utils/offlineAssetCache';

export type AutoGunfireKind = 'thompson' | 'm1garand' | 'mg42' | 'heavy';

export type GunfireEchoProfile =
  | 'thompson'
  | 'mg42'
  | 'garand'
  | 'kar98k'
  | 'bazooka'
  | 'heavy'
  | 'enemy';

export type UnifiedGunshotWeapon = WeaponId | 'heavy';

export interface FootstepUpdateParams {
  delta: number;
  isMoving: boolean;
  grounded: boolean;
  isSprinting: boolean;
  crouchBlend: number;
  justLanded: boolean;
  surface?: 'asphalt' | 'sand' | 'concrete' | 'water';
}

export interface SpatialPos3 {
  x: number;
  y: number;
  z: number;
}

interface EntitySpatialLoop {
  positional: THREE.PositionalAudio;
  gain: GainNode;
  filter: BiquadFilterNode;
  oscA: OscillatorNode;
  oscB: OscillatorNode;
  shaper?: WaveShaperNode;
  noiseSrc?: AudioBufferSourceNode;
  noiseFilter?: BiquadFilterNode;
  noiseGain?: GainNode;
  propOsc?: OscillatorNode;
  propModGain?: GainNode;
  whineOsc?: OscillatorNode;
  whineGain?: GainNode;
  prevWorldPos: THREE.Vector3;
  hasPrevPos: boolean;
  lastSampleMs: number;
}

const _listenerWorldTmp = new THREE.Vector3();
const _prevListenerWorld = new THREE.Vector3();
const _listenerVel = new THREE.Vector3();
const _entityVel = new THREE.Vector3();
const _toEntityDir = new THREE.Vector3();
let _hasPrevListenerPos = false;
let _lastListenerSampleMs = 0;

/**
 * 100% Procedural Web Audio API + Three.js 3D Spatial Audio engine.
 * - Uses THREE.AudioListener mounted on the active camera.
 * - Routes spatial combat/footstep/explosion events through pooled THREE.PositionalAudio
 *   emitters with realistic distance curves (70m light/steps, 180m vehicles/drones, 500m heavy/AC-130).
 * - Attaches continuous PositionalAudio engine loops directly onto ground vehicles, F-16s (with Doppler + Afterburner), AC-130 (4-engine turboprop), and drones (with terminal-dive pitch climb).
 */
export class FootstepAudio {
  private ctx: AudioContext | null = null;
  private listener: THREE.AudioListener | null = null;
  private scene: THREE.Scene | null = null;
  private spatialGroup: THREE.Group | null = null;
  private spatialPool: THREE.PositionalAudio[] = [];
  private spatialPoolCursor = 0;

  private masterBus: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterOutGain: GainNode | null = null;
  private softClipper: WaveShaperNode | null = null;
  private echoSendGain: GainNode | null = null;
  private echoDelay: DelayNode | null = null;
  private echoLowpass: BiquadFilterNode | null = null;
  private echoFeedbackGain: GainNode | null = null;
  private echoOutGain: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private footstepSandBuffer: AudioBuffer | null = null;
  private footstepAsphaltBuffer: AudioBuffer | null = null;
  private footstepConcreteBuffer: AudioBuffer | null = null;
  private footstepWaterBuffer: AudioBuffer | null = null;
  private footstepFilter: BiquadFilterNode | null = null;
  private footstepGain: GainNode | null = null;
  private activeStepSource: AudioBufferSourceNode | null = null;
  private distantBattleTimer = 6.5;

  // Pre-rendered procedural firearm, explosion, and rocket buffers (zero external audio files)
  private mp5ShotBuffer: AudioBuffer | null = null;
  private m4a1ShotBuffer: AudioBuffer | null = null;
  private m249ShotBuffer: AudioBuffer | null = null;
  private barrettShotBuffer: AudioBuffer | null = null;
  private pistolShotBuffer: AudioBuffer | null = null;
  private shotgunShotBuffer: AudioBuffer | null = null;
  private vulcanShotBuffer: AudioBuffer | null = null;
  private tankCannonShotBuffer: AudioBuffer | null = null;
  private explosionBuffer: AudioBuffer | null = null;
  private rocketLaunchBuffer: AudioBuffer | null = null;
  private ac130_25mmBuffer: AudioBuffer | null = null;
  private ac130_40mmBuffer: AudioBuffer | null = null;
  private ac130_105mmBuffer: AudioBuffer | null = null;
  private flareBuffer: AudioBuffer | null = null;
  private smokeBuffer: AudioBuffer | null = null;
  private droneLaunchBuffer: AudioBuffer | null = null;
  private impactMetalBuffer: AudioBuffer | null = null;
  private impactDirtBuffer: AudioBuffer | null = null;

  private readonly voiceLimiter = new ConcurrentVoiceLimiter(MAX_CONCURRENT_VOICES);

  // Continuous 3D PositionalAudio entity loops mounted directly on Three.js scene objects
  private groundVehicleLoops = new Map<number, EntitySpatialLoop>();
  private aircraftLoops = new Map<number, EntitySpatialLoop>();
  private droneLoops = new Map<string, EntitySpatialLoop>();
  private ac130Loop: EntitySpatialLoop | null = null;

  // Procedural auto-fire scheduler state
  private activeAutoKind: AutoGunfireKind | null = null;
  private autoFireTimer: number | null = null;
  private autoReleaseEchoTimer: number | null = null;
  private echoTimers = new Set<number>();

  // Legacy fallback F-16 / Jeep continuous nodes (used only if no 3D entity loop active)
  private jetTurbineOsc: OscillatorNode | null = null;
  private jetExhaustOsc: OscillatorNode | null = null;
  private jetRoarNoiseSrc: AudioBufferSourceNode | null = null;
  private jetRoarFilter: BiquadFilterNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private jeepOsc: OscillatorNode | null = null;
  private jeepSubOsc: OscillatorNode | null = null;
  private jeepWhineOsc: OscillatorNode | null = null;
  private jeepWhineGain: GainNode | null = null;
  private jeepFilter: BiquadFilterNode | null = null;
  private jeepGain: GainNode | null = null;

  // JOKR thermal lock-on & FPV drone buzz
  private jokrLockOsc: OscillatorNode | null = null;
  private jokrLockGain: GainNode | null = null;
  private droneBuzzOsc: OscillatorNode | null = null;
  private droneBuzzOsc2: OscillatorNode | null = null;
  private droneBuzzFilter: BiquadFilterNode | null = null;
  private droneBuzzShaper: WaveShaperNode | null = null;
  private droneBuzzGain: GainNode | null = null;

  // AC-130 4-Engine Turboprop spatial hum fallback
  private ac130Osc: OscillatorNode | null = null;
  private ac130SubOsc: OscillatorNode | null = null;
  private ac130PropOsc: OscillatorNode | null = null;
  private ac130Filter: BiquadFilterNode | null = null;
  private ac130Gain: GainNode | null = null;

  // AC-130 25mm GAU-12 Gatling Continuous 55Hz Loop (zero per-shot oscillator creation)
  private ac130GatlingOsc: OscillatorNode | null = null;
  private ac130GatlingFilter: BiquadFilterNode | null = null;
  private ac130GatlingNoiseSrc: AudioBufferSourceNode | null = null;
  private ac130GatlingNoiseFilter: BiquadFilterNode | null = null;
  private ac130GatlingNoiseGain: GainNode | null = null;
  private ac130GatlingGain: GainNode | null = null;
  private ac130GatlingActive = false;

  // F-16 AIM-9X & AGM-65 seeker lock/track tone (single persistent oscillator)
  private aircraftLockOsc: OscillatorNode | null = null;
  private aircraftLockFilter: BiquadFilterNode | null = null;
  private aircraftLockGain: GainNode | null = null;
  private aircraftTrackMode:
    | 'none'
    | 'air_track'
    | 'air_lock'
    | 'ground_track'
    | 'ground_lock' = 'none';

  // Cockpit Radar Warning Receiver (RWR) Missile Lock Alarm
  private rwrActive = false;
  private rwrIntervalId: number | null = null;
  private rwrBeepPhase = 0;

  private enabled = false;
  private masterVolume = 0.75;
  private stepTimer = 0;
  private wasGrounded = true;
  private lastWheelSprayAt = 0;
  private activeImpactEndTimes: number[] = [];
  private activeExplosionEndTimes: number[] = [];
  private activeWhizEndTimes: number[] = [];
  private lastWhizPlayedMs = 0;
  private isIndoors = false;
  private lowHpHeartbeatActive = false;
  private lowHpHeartbeatIntervalId: number | null = null;
  private lowHpSeverity = 0.5;
  private graphBuilt = false;
  private cachedAudioBuffers = new Map<string, AudioBuffer>();
  private cachedAudioLoading = new Map<string, Promise<AudioBuffer | null>>();

  constructor(listener?: THREE.AudioListener, scene?: THREE.Scene) {
    if (listener && scene) {
      this.attachSpatialRig(listener, scene);
    }
  }

  /**
   * Loads & decodes an audio file (.mp3/.wav/.ogg) offline-first from APK/IndexedDB/network
   * using a cloned ArrayBuffer so WebView never encounters CORS failures.
   */
  public async loadCachedAudioSample(
    id: string,
    localPath: string,
    remoteUrl: string
  ): Promise<AudioBuffer | null> {
    const cached = this.cachedAudioBuffers.get(id);
    if (cached) return cached;

    const existing = this.cachedAudioLoading.get(id);
    if (existing) return existing;

    this.ensureContext();
    const ctx = this.ctx;
    if (!ctx) return null;

    const promise = decodeAudioAssetSmart(ctx, localPath, remoteUrl, {
      kind: 'audio',
    })
      .then((buf) => {
        if (buf) this.cachedAudioBuffers.set(id, buf);
        return buf;
      })
      .finally(() => {
        this.cachedAudioLoading.delete(id);
      });

    this.cachedAudioLoading.set(id, promise);
    return promise;
  }

  /**
   * Plays an offline-cached audio asset via Web Audio API masterBus, falling back
   * gracefully to an ObjectURL <audio> element when WebAudio decoding is unavailable.
   */
  public async playCachedAudioSample(
    id: string,
    localPath: string,
    remoteUrl: string,
    options: { volume?: number; playbackRate?: number; loop?: boolean } = {}
  ): Promise<boolean> {
    if (!this.enabled) return false;
    this.ensureContext();
    const vol = Math.max(0, Math.min(1, options.volume ?? 0.8));
    const rate = Math.max(0.25, Math.min(4, options.playbackRate ?? 1));

    const buf = await this.loadCachedAudioSample(id, localPath, remoteUrl);
    if (buf && this.ctx && this.masterBus) {
      try {
        const src = this.ctx.createBufferSource();
        const gain = this.ctx.createGain();
        src.buffer = buf;
        src.loop = Boolean(options.loop);
        src.playbackRate.value = rate;
        gain.gain.value = vol;
        src.connect(gain);
        gain.connect(this.masterBus);
        src.start();
        return true;
      } catch {
        // Fall through to ObjectURL <audio> element
      }
    }

    const blobUrl = await fetchAssetBlobUrlSmart(localPath, remoteUrl, {
      kind: 'audio',
    });
    if (blobUrl && typeof Audio !== 'undefined') {
      try {
        const el = new Audio(blobUrl);
        el.volume = vol * this.masterVolume;
        el.loop = Boolean(options.loop);
        el.playbackRate = rate;
        await el.play();
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  public attachSpatialRig(listener: THREE.AudioListener, scene: THREE.Scene) {
    this.listener = listener;
    this.scene = scene;
    if (!this.spatialGroup) {
      const grp = new THREE.Group();
      grp.name = 'spatialAudioPool';
      grp.userData.ignoreRaycast = true;
      this.spatialGroup = grp;
      scene.add(grp);
    } else if (this.spatialGroup.parent !== scene) {
      scene.add(this.spatialGroup);
    }
    this.ensureSpatialPoolBuilt();
    this.syncOutputGain();
  }

  private syncOutputGain() {
    const targetVol = this.enabled ? this.masterVolume : 0;
    if (this.masterOutGain && this.ctx) {
      this.masterOutGain.gain.setTargetAtTime(targetVol, this.ctx.currentTime, 0.025);
      this.listener?.setMasterVolume(this.enabled ? 1 : 0);
    } else if (this.listener) {
      this.listener.setMasterVolume(targetVol);
    } else if (this.masterBus && this.ctx) {
      this.masterBus.gain.setTargetAtTime(targetVol, this.ctx.currentTime, 0.025);
    }
  }

  private ensureSpatialPoolBuilt() {
    if (!this.listener || !this.spatialGroup || this.spatialPool.length > 0) return;
    for (let i = 0; i < 16; i++) {
      const emitter = new THREE.PositionalAudio(this.listener);
      emitter.setDistanceModel('inverse');
      emitter.setRefDistance(6);
      emitter.setMaxDistance(150);
      emitter.setRolloffFactor(1.2);
      emitter.userData.ignoreRaycast = true;
      this.spatialGroup.add(emitter);
      this.spatialPool.push(emitter);
    }
  }

  private ensureContext() {
    if (!this.ctx && typeof window !== 'undefined') {
      if (this.listener?.context) {
        this.ctx = this.listener.context;
      } else {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
    }
    if (this.ctx && !this.graphBuilt) {
      this.graphBuilt = true;
      this.buildAudioGraphAndBuffers();
    }
    if (this.ctx && this.ctx.state === 'suspended' && this.enabled) {
      void this.ctx.resume();
    }
  }

  public setEnabled(on: boolean) {
    this.enabled = on;
    if (on) {
      this.ensureContext();
    }
    this.syncOutputGain();

    if (this.ctx) {
      if (on) {
        if (this.ctx.state === 'suspended') {
          void this.ctx.resume();
        }
      } else {
        if (this.engineGain) {
          this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
        }
        if (this.jeepGain) {
          this.jeepGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
        }
        this.silenceAllEntitySpatialLoops();
        this.stopFootsteps();
        this.stopAllGunfire();
        this.updateAc130GatlingLoop(false);
        this.voiceLimiter.clearAll();
        this.updateJokrLockTone(false);
        this.updateDroneBuzz(false, 0);
        this.updateAc130Turboprop(false, 0);
        this.updateRadarLockAlarm(false);
        this.updateLowHealthHeartbeat(false);
      }
    } else if (!on) {
      this.silenceAllEntitySpatialLoops();
      this.stopAllGunfire();
      this.updateAc130GatlingLoop(false);
      this.voiceLimiter.clearAll();
      this.updateJokrLockTone(false);
      this.updateDroneBuzz(false, 0);
      this.updateAc130Turboprop(false, 0);
      this.updateRadarLockAlarm(false);
      this.updateLowHealthHeartbeat(false);
    }
  }

  public setMasterVolume(vol: number) {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    this.syncOutputGain();
  }

  public unlock() {
    if (this.enabled) {
      this.ensureContext();
    }
  }

  /**
   * Unlocks Web Audio synchronously inside a mobile/desktop user gesture
   * (touchstart / pointerdown / keydown) so iOS Safari & Android Chrome
   * permit immediate 3D spatial playback on first touch.
   */
  public unlockFromGesture(enableIfWanted: boolean) {
    if (!enableIfWanted) return;
    if (!this.enabled) {
      this.enabled = true;
    }
    this.ensureContext();
    this.syncOutputGain();
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private createSaturationCurve(drive: number): Float32Array<ArrayBuffer> {
    const samples = 1024;
    const buffer = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buffer);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = Math.tanh(x * drive) / Math.tanh(drive);
    }
    return curve;
  }

  private buildAudioGraphAndBuffers() {
    if (!this.ctx) return;
    const sampleRate = this.ctx.sampleRate;
    const now = this.ctx.currentTime;

    const masterBus = this.ctx.createGain();
    masterBus.gain.setValueAtTime(1, now);

    // Master DynamicsCompressor + Master Output Gain (0.75) right before audioCtx.destination
    // prevents mobile speaker distortion and clipping when overlapping gunfire/explosions occur.
    const compressor = this.ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-18, now);
    compressor.knee.setValueAtTime(12, now);
    compressor.ratio.setValueAtTime(8, now);
    compressor.attack.setValueAtTime(0.003, now);
    compressor.release.setValueAtTime(0.15, now);

    const masterOutGain = this.ctx.createGain();
    masterOutGain.gain.setValueAtTime(this.enabled ? this.masterVolume : 0, now);

    compressor.connect(masterOutGain);
    masterOutGain.connect(this.ctx.destination);

    if (this.listener) {
      const listenerInput = this.listener.getInput();
      try {
        listenerInput.disconnect(this.ctx.destination);
      } catch {
        try {
          listenerInput.disconnect();
        } catch {
          // Ignore
        }
      }
      listenerInput.connect(compressor);
      this.listener.setMasterVolume(this.enabled ? 1 : 0);
      masterBus.connect(listenerInput);
    } else {
      masterBus.connect(compressor);
    }

    const softClipper = this.ctx.createWaveShaper();
    softClipper.curve = this.createSaturationCurve(2.8);
    softClipper.oversample = 'none';
    softClipper.connect(masterBus);

    // Lightweight shared outdoor canyon/desert echo bus (zero per-shot allocation)
    const echoSendGain = this.ctx.createGain();
    echoSendGain.gain.value = 0.2;
    const echoDelay = this.ctx.createDelay(0.6);
    echoDelay.delayTime.value = 0.145;
    const echoLowpass = this.ctx.createBiquadFilter();
    echoLowpass.type = 'lowpass';
    echoLowpass.frequency.value = 1050;
    echoLowpass.Q.value = 0.65;
    const echoFeedbackGain = this.ctx.createGain();
    echoFeedbackGain.gain.value = 0.24;
    const echoOutGain = this.ctx.createGain();
    echoOutGain.gain.value = 0.34;

    echoSendGain.connect(echoDelay);
    echoDelay.connect(echoLowpass);
    echoLowpass.connect(echoFeedbackGain);
    echoFeedbackGain.connect(echoDelay);
    echoLowpass.connect(echoOutGain);
    echoOutGain.connect(masterBus);

    this.masterBus = masterBus;
    this.compressor = compressor;
    this.masterOutGain = masterOutGain;
    this.softClipper = softClipper;
    this.echoSendGain = echoSendGain;
    this.echoDelay = echoDelay;
    this.echoLowpass = echoLowpass;
    this.echoFeedbackGain = echoFeedbackGain;
    this.echoOutGain = echoOutGain;

    // 1. 2.0s white noise buffer (shared for impacts, jet afterburner, gun tails)
    const noiseLen = Math.floor(sampleRate * 2.0);
    const noiseBuf = this.ctx.createBuffer(1, noiseLen, sampleRate);
    const noiseData = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) {
      noiseData[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = noiseBuf;

    // 2A. Desert Sand / Dirt Footstep Buffer
    {
      const stepLen = Math.floor(sampleRate * 0.155);
      const stepBuf = this.ctx.createBuffer(1, stepLen, sampleRate);
      const stepData = stepBuf.getChannelData(0);
      let heelPhase = 0;
      let dirtLp1 = 0;
      let dirtLp2 = 0;
      let peak = 0;
      for (let i = 0; i < stepLen; i++) {
        const t = i / sampleRate;
        const attack = Math.min(1, t / 0.007);
        const decay = Math.exp(-t * 23);

        const heelFreq = 42 + 46 * Math.exp(-t * 45);
        heelPhase += (2 * Math.PI * heelFreq) / sampleRate;
        const heelThud = Math.sin(heelPhase) * Math.exp(-t * 34) * 0.34;

        const white = Math.random() * 2 - 1;
        const gritGrain = Math.random() > 0.89 ? 1.55 : 0.6;
        dirtLp1 = dirtLp1 + (white * gritGrain - dirtLp1) * 0.24;
        dirtLp2 = dirtLp2 + (dirtLp1 - dirtLp2) * 0.28;
        const dirtSlide = dirtLp2 * decay * 0.94;

        const sample = (heelThud + dirtSlide) * attack;
        stepData[i] = sample;
        const abs = Math.abs(sample);
        if (abs > peak) peak = abs;
      }
      if (peak > 0.001) {
        const norm = 0.85 / peak;
        for (let i = 0; i < stepLen; i++) stepData[i] *= norm;
      }
      this.footstepSandBuffer = stepBuf;
    }

    // 2B. Crisp Asphalt / Concrete Boot Tap Buffer
    {
      const stepLen = Math.floor(sampleRate * 0.11);
      const stepBuf = this.ctx.createBuffer(1, stepLen, sampleRate);
      const stepData = stepBuf.getChannelData(0);
      let tapPhase = 0;
      let lp = 0;
      let peak = 0;
      for (let i = 0; i < stepLen; i++) {
        const t = i / sampleRate;
        const attack = Math.min(1, t / 0.002);
        const tapFreq = 92 + 135 * Math.exp(-t * 70);
        tapPhase += (2 * Math.PI * tapFreq) / sampleRate;
        const bootSole = Math.sin(tapPhase) * Math.exp(-t * 48) * 0.65;
        const white = Math.random() * 2 - 1;
        lp = lp + (white - lp) * 0.42;
        const crispSlap = lp * Math.exp(-t * 62) * 0.62;
        const sample = (bootSole + crispSlap) * attack;
        stepData[i] = sample;
        const abs = Math.abs(sample);
        if (abs > peak) peak = abs;
      }
      if (peak > 0.001) {
        const norm = 0.85 / peak;
        for (let i = 0; i < stepLen; i++) stepData[i] *= norm;
      }
      this.footstepAsphaltBuffer = stepBuf;
    }

    // 2C. Hard Concrete / Interior Stone & Stair Step Buffer
    {
      const stepLen = Math.floor(sampleRate * 0.125);
      const stepBuf = this.ctx.createBuffer(1, stepLen, sampleRate);
      const stepData = stepBuf.getChannelData(0);
      let impactPhase = 0;
      let hp = 0;
      let prev = 0;
      let peak = 0;
      for (let i = 0; i < stepLen; i++) {
        const t = i / sampleRate;
        const attack = Math.min(1, t / 0.0014);
        const freq = 148 + 210 * Math.exp(-t * 95);
        impactPhase += (2 * Math.PI * freq) / sampleRate;
        const heelKnock = Math.sin(impactPhase) * Math.exp(-t * 56) * 0.78;
        const white = Math.random() * 2 - 1;
        hp = 0.84 * (hp + white - prev);
        prev = white;
        const slap = hp * Math.exp(-t * 48) * 0.52;
        const slapEcho =
          t > 0.024
            ? Math.sin(impactPhase * 1.18) * Math.exp(-(t - 0.024) * 52) * 0.2
            : 0;
        const sample = (heelKnock + slap + slapEcho) * attack;
        stepData[i] = sample;
        const abs = Math.abs(sample);
        if (abs > peak) peak = abs;
      }
      if (peak > 0.001) {
        const norm = 0.88 / peak;
        for (let i = 0; i < stepLen; i++) stepData[i] *= norm;
      }
      this.footstepConcreteBuffer = stepBuf;
    }

    // Procedural shallow river water splash footstep (bandpass slosh + ripple droplets)
    {
      const splashLen = Math.floor(sampleRate * 0.24);
      const splashBuf = this.ctx.createBuffer(1, splashLen, sampleRate);
      const sd = splashBuf.getChannelData(0);
      let bp = 0;
      let prev = 0;
      let peak = 0;
      for (let i = 0; i < splashLen; i++) {
        const t = i / sampleRate;
        const env = Math.min(1, t / 0.012) * Math.exp(-t * 14.5);
        const tail = t > 0.045 ? Math.exp(-(t - 0.045) * 18) * 0.45 : 0;
        const w = Math.random() * 2 - 1;
        bp = 0.72 * bp + 0.28 * (w - prev);
        prev = w;
        const bubble =
          Math.sin(2 * Math.PI * (320 + 480 * Math.sin(t * 78)) * t) *
          Math.exp(-t * 22) *
          0.16;
        const s = (bp * 1.45 + bubble) * (env + tail);
        sd[i] = s;
        const a = Math.abs(s);
        if (a > peak) peak = a;
      }
      if (peak > 0.001) {
        const norm = 0.85 / peak;
        for (let i = 0; i < splashLen; i++) sd[i] *= norm;
      }
      this.footstepWaterBuffer = splashBuf;
    }

    const footstepFilter = this.ctx.createBiquadFilter();
    footstepFilter.type = 'lowpass';
    footstepFilter.frequency.value = 1150;
    footstepFilter.Q.value = 0.7;

    const footstepGain = this.ctx.createGain();
    footstepGain.gain.value = 0;

    footstepFilter.connect(footstepGain);
    footstepGain.connect(masterBus);
    this.footstepFilter = footstepFilter;
    this.footstepGain = footstepGain;

    // 4. Procedural Weapon Acoustic Buffers
    // A. MP5 SD 9mm Suppressed ("مكتوم" muted gas whoosh + subsonic bolt snap)
    {
      const len = Math.floor(sampleRate * 0.14);
      const buf = this.ctx.createBuffer(1, len, sampleRate);
      const d = buf.getChannelData(0);
      let ph = 0;
      let boltPh = 0;
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sampleRate;
        const white = Math.random() * 2 - 1;
        lp = lp + (white - lp) * (0.14 + 0.18 * Math.exp(-t * 38));
        const thumpHz = 68 + 145 * Math.exp(-t * 85);
        ph += (2 * Math.PI * thumpHz) / sampleRate;
        const mutedPop = Math.sin(ph) * Math.exp(-t * 42) * 0.58;
        boltPh += (2 * Math.PI * (t > 0.012 ? 980 : 1420)) / sampleRate;
        const boltClack = Math.sin(boltPh) * Math.exp(-Math.max(0, t - 0.008) * 95) * 0.18;
        const gasWhoosh = lp * Math.exp(-t * 28) * 0.68;
        d[i] = Math.tanh((mutedPop + boltClack + gasWhoosh) * 1.45);
      }
      this.mp5ShotBuffer = buf;
    }

    // B. M4A1 5.56mm Carbine (sharp punchy supersonic crack + metallic carrier snap)
    {
      const len = Math.floor(sampleRate * 0.24);
      const buf = this.ctx.createBuffer(1, len, sampleRate);
      const d = buf.getChannelData(0);
      let ph = 0;
      let metallicPh = 0;
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sampleRate;
        const white = Math.random() * 2 - 1;
        lp = lp + (white - lp) * Math.max(0.08, Math.exp(-t * 22) * 0.65);
        const punchHz = 56 + 190 * Math.exp(-t * 72);
        ph += (2 * Math.PI * punchHz) / sampleRate;
        const chestPunch = Math.sin(ph) * Math.exp(-t * 28) * 0.68;
        const sharpCrack = white * Math.exp(-t * 68) * 0.72;
        metallicPh += (2 * Math.PI * 1680) / sampleRate;
        const carrierSnap = Math.sin(metallicPh) * Math.exp(-t * 58) * 0.16;
        const blastTail = lp * Math.exp(-t * 14) * 0.65;
        d[i] = Math.tanh((chestPunch + sharpCrack + carrierSnap + blastTail) * 1.65);
      }
      this.m4a1ShotBuffer = buf;
    }

    // C. M249 SAW 5.56mm LMG (heavy metallic receiver bang + brass link snap)
    {
      const len = Math.floor(sampleRate * 0.2);
      const buf = this.ctx.createBuffer(1, len, sampleRate);
      const d = buf.getChannelData(0);
      let ph = 0;
      let linkPh = 0;
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sampleRate;
        const white = Math.random() * 2 - 1;
        lp = lp + (white - lp) * Math.max(0.1, Math.exp(-t * 20) * 0.7);
        const punchHz = 64 + 170 * Math.exp(-t * 62);
        ph += (2 * Math.PI * punchHz) / sampleRate;
        const punch = Math.sin(ph) * Math.exp(-t * 30) * 0.62;
        const crack = white * Math.exp(-t * 58) * 0.75;
        linkPh += (2 * Math.PI * 2450) / sampleRate;
        const metallicFeed = Math.sin(linkPh) * Math.exp(-t * 72) * 0.22;
        const bark = lp * Math.exp(-t * 16) * 0.72;
        d[i] = Math.tanh((punch + crack + metallicFeed + bark) * 1.7);
      }
      this.m249ShotBuffer = buf;
    }

    // D. Barrett M82 .50 BMG Anti-Materiel Cannon (massive sub-bass + supersonic boom + muzzle brake bark)
    {
      const len = Math.floor(sampleRate * 0.68);
      const buf = this.ctx.createBuffer(1, len, sampleRate);
      const d = buf.getChannelData(0);
      let ph1 = 0;
      let ph2 = 0;
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sampleRate;
        const white = Math.random() * 2 - 1;
        lp = lp + (white - lp) * Math.max(0.05, Math.exp(-t * 11) * 0.62);
        const subHz = 28 + 145 * Math.exp(-t * 42);
        ph1 += (2 * Math.PI * subHz) / sampleRate;
        ph2 += (2 * Math.PI * (subHz * 2.05)) / sampleRate;
        const subBoom = Math.sin(ph1) * Math.exp(-t * 7.2) * 0.95;
        const brakeBark = Math.sin(ph2) * Math.exp(-t * 18) * 0.45;
        const supersonicCrack = white * Math.exp(-t * 42) * 0.85;
        const thunderTail = lp * Math.exp(-t * 5.6) * 0.92;
        d[i] = Math.tanh((subBoom + brakeBark + supersonicCrack + thunderTail) * 1.6);
      }
      this.barrettShotBuffer = buf;
    }

    // D2. Tactical Pistol 9mm/.45/.50AE Crack Buffer
    {
      const len = Math.floor(sampleRate * 0.16);
      const buf = this.ctx.createBuffer(1, len, sampleRate);
      const d = buf.getChannelData(0);
      let ph = 0;
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sampleRate;
        const white = Math.random() * 2 - 1;
        lp = lp + (white - lp) * Math.max(0.12, Math.exp(-t * 28) * 0.72);
        const snapHz = 110 + 260 * Math.exp(-t * 95);
        ph += (2 * Math.PI * snapHz) / sampleRate;
        const punch = Math.sin(ph) * Math.exp(-t * 38) * 0.65;
        const crack = white * Math.exp(-t * 78) * 0.8;
        const tail = lp * Math.exp(-t * 22) * 0.52;
        d[i] = Math.tanh((punch + crack + tail) * 1.55);
      }
      this.pistolShotBuffer = buf;
    }

    // D3. 12-Gauge Shotgun Heavy Boom + Buckshot Burst Buffer
    {
      const len = Math.floor(sampleRate * 0.38);
      const buf = this.ctx.createBuffer(1, len, sampleRate);
      const d = buf.getChannelData(0);
      let ph = 0;
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sampleRate;
        const white = Math.random() * 2 - 1;
        lp = lp + (white - lp) * Math.max(0.06, Math.exp(-t * 14) * 0.65);
        const boomHz = 42 + 160 * Math.exp(-t * 48);
        ph += (2 * Math.PI * boomHz) / sampleRate;
        const chestThump = Math.sin(ph) * Math.exp(-t * 13) * 0.92;
        const blast = white * Math.exp(-t * 42) * 0.85;
        const rumble = lp * Math.exp(-t * 8.5) * 0.86;
        d[i] = Math.tanh((chestThump + blast + rumble) * 1.7);
      }
      this.shotgunShotBuffer = buf;
    }

    // E. M61 Vulcan 20mm / Heavy Armored MG
    {
      const len = Math.floor(sampleRate * 0.16);
      const buf = this.ctx.createBuffer(1, len, sampleRate);
      const d = buf.getChannelData(0);
      let ph = 0;
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sampleRate;
        const white = Math.random() * 2 - 1;
        lp = lp + (white - lp) * 0.54;
        const f = 54 + 165 * Math.exp(-t * 55);
        ph += (2 * Math.PI * f) / sampleRate;
        const thud = Math.sin(ph) * Math.exp(-t * 24) * 0.78;
        const bark = lp * Math.exp(-t * 19) * 0.82;
        d[i] = Math.tanh((thud + bark) * 1.65);
      }
      this.vulcanShotBuffer = buf;
    }

    // F. M1A2 Tank 120mm Smoothbore Cannon
    {
      const len = Math.floor(sampleRate * 0.72);
      const buf = this.ctx.createBuffer(1, len, sampleRate);
      const d = buf.getChannelData(0);
      let phase = 0;
      let lpState = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sampleRate;
        const white = Math.random() * 2 - 1;
        lpState = lpState + (white - lpState) * Math.max(0.05, Math.exp(-t * 12) * 0.5);
        const freq = 24 + 115 * Math.exp(-t * 26);
        phase += (2 * Math.PI * freq) / sampleRate;
        const thump = Math.sin(phase) * Math.exp(-t * 6.8) * 0.96;
        const crack = white * Math.exp(-t * 30) * 0.52;
        const body = lpState * Math.exp(-t * 5.2) * 0.98;
        d[i] = Math.tanh((thump + crack + body) * 1.55);
      }
      this.tankCannonShotBuffer = buf;
    }

    // Impact buffers
    {
      const mLen = Math.floor(sampleRate * 0.22);
      const mBuf = this.ctx.createBuffer(1, mLen, sampleRate);
      const mData = mBuf.getChannelData(0);
      let mPh1 = 0;
      let mPh2 = 0;
      for (let i = 0; i < mLen; i++) {
        const t = i / sampleRate;
        const f = 1950 * (0.45 + 0.55 * Math.exp(-t * 12));
        mPh1 += (2 * Math.PI * f) / sampleRate;
        mPh2 += (2 * Math.PI * f * 1.56) / sampleRate;
        const ring =
          Math.sin(mPh1) * Math.exp(-t * 15) * 0.22 +
          Math.sin(mPh2) * Math.exp(-t * 22) * 0.12;
        const ping = (Math.random() * 2 - 1) * Math.exp(-t * 75) * 0.18;
        mData[i] = ring + ping;
      }
      this.impactMetalBuffer = mBuf;
    }

    {
      const dLen = Math.floor(sampleRate * 0.1);
      const dBuf = this.ctx.createBuffer(1, dLen, sampleRate);
      const dData = dBuf.getChannelData(0);
      let dLp = 0;
      for (let i = 0; i < dLen; i++) {
        const t = i / sampleRate;
        dLp = dLp + (Math.random() * 2 - 1 - dLp) * 0.12;
        dData[i] = dLp * Math.exp(-t * 36) * 0.34;
      }
      this.impactDirtBuffer = dBuf;
    }

    // G. Pre-baked 3D Spatial Buffers (Explosions, Rocket/Javelin, AC-130 Cannons, Flares, Smoke, Drone Launch)
    // Explosion Buffer (1.05s)
    {
      const len = Math.floor(sampleRate * 1.05);
      const buf = this.ctx.createBuffer(1, len, sampleRate);
      const d = buf.getChannelData(0);
      let ph1 = 0;
      let ph2 = 0;
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sampleRate;
        const f1 = 92 * Math.exp(-t * 3.8) + 18;
        const f2 = 142 * Math.exp(-t * 5.2) + 26;
        ph1 += (2 * Math.PI * f1) / sampleRate;
        ph2 += (2 * Math.PI * f2) / sampleRate;
        const sub = Math.sin(ph1) * Math.exp(-t * 3.4) * 0.85;
        const body = Math.sin(ph2) * Math.exp(-t * 5.1) * 0.45;
        const w = Math.random() * 2 - 1;
        lp = lp + (w - lp) * Math.max(0.04, 0.42 * Math.exp(-t * 3.2));
        const blast = lp * Math.exp(-t * 2.9) * 0.92;
        d[i] = Math.tanh((sub + body + blast) * 1.65);
      }
      this.explosionBuffer = buf;
    }

    // Rocket / JOKR Launch Buffer (0.72s)
    {
      const len = Math.floor(sampleRate * 0.72);
      const buf = this.ctx.createBuffer(1, len, sampleRate);
      const d = buf.getChannelData(0);
      let ph = 0;
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sampleRate;
        const f = 220 * Math.exp(-t * 7.5) + 58;
        ph += (2 * Math.PI * f) / sampleRate;
        const thump = Math.sin(ph) * Math.exp(-t * 14) * 0.48;
        const w = Math.random() * 2 - 1;
        lp = lp + (w - lp) * Math.max(0.08, 0.55 * Math.exp(-t * 2.6));
        const whoosh = lp * Math.min(1, t / 0.03) * Math.exp(-t * 2.9) * 0.76;
        d[i] = Math.tanh((thump + whoosh) * 1.5);
      }
      this.rocketLaunchBuffer = buf;
    }

    // AC-130 25mm / 40mm / 105mm Spatial Buffers
    {
      const mkAcBuf = (dur: number, fStart: number, fEnd: number, lpDecay: number, drive: number) => {
        const len = Math.floor(sampleRate * dur);
        const buf = this.ctx!.createBuffer(1, len, sampleRate);
        const d = buf.getChannelData(0);
        let ph = 0;
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const t = i / sampleRate;
          const f = fEnd + (fStart - fEnd) * Math.exp(-t * 14);
          ph += (2 * Math.PI * f) / sampleRate;
          const tone = Math.sin(ph) * Math.exp(-t * (6.5 / dur)) * 0.72;
          const w = Math.random() * 2 - 1;
          lp = lp + (w - lp) * Math.max(0.05, 0.48 * Math.exp(-t * lpDecay));
          const crack = lp * Math.exp(-t * (4.2 / dur)) * 0.75;
          d[i] = Math.tanh((tone + crack) * drive);
        }
        return buf;
      };
      this.ac130_25mmBuffer = mkAcBuf(0.11, 250, 72, 16, 1.45);
      this.ac130_40mmBuffer = mkAcBuf(0.26, 175, 42, 8, 1.6);
      this.ac130_105mmBuffer = mkAcBuf(0.62, 118, 24, 4.5, 1.8);
    }

    // Flares Buffer (0.36s)
    {
      const len = Math.floor(sampleRate * 0.36);
      const buf = this.ctx.createBuffer(1, len, sampleRate);
      const d = buf.getChannelData(0);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sampleRate;
        const burst = ((Math.floor(t / 0.06) % 2 === 0 ? 1 : 0.45) * Math.exp(-t * 6.5));
        const w = Math.random() * 2 - 1;
        lp = lp + (w - lp) * 0.52;
        d[i] = Math.tanh((w * 0.35 + lp * 0.55) * burst * 1.4);
      }
      this.flareBuffer = buf;
    }

    // Smoke Deploy Buffer (1.15s)
    {
      const len = Math.floor(sampleRate * 1.15);
      const buf = this.ctx.createBuffer(1, len, sampleRate);
      const d = buf.getChannelData(0);
      let ph = 0;
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sampleRate;
        ph += (2 * Math.PI * (205 * Math.exp(-t * 10) + 60)) / sampleRate;
        const pop = Math.sin(ph) * Math.exp(-t * 18) * 0.4;
        const w = Math.random() * 2 - 1;
        lp = lp + (w - lp) * 0.25;
        const hiss = lp * Math.min(1, t / 0.04) * Math.exp(-t * 2.1) * 0.55;
        d[i] = Math.tanh((pop + hiss) * 1.35);
      }
      this.smokeBuffer = buf;
    }

    // Drone Launch Buffer (0.55s)
    {
      const len = Math.floor(sampleRate * 0.55);
      const buf = this.ctx.createBuffer(1, len, sampleRate);
      const d = buf.getChannelData(0);
      let ph = 0;
      let rotor = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sampleRate;
        ph += (2 * Math.PI * (165 * Math.exp(-t * 8) + 58)) / sampleRate;
        rotor += (2 * Math.PI * (220 + t * 620)) / sampleRate;
        const thump = Math.sin(ph) * Math.exp(-t * 11) * 0.5;
        const spool = Math.sin(rotor) * Math.min(1, t / 0.1) * Math.exp(-t * 3.5) * 0.28;
        d[i] = Math.tanh((thump + spool) * 1.45);
      }
      this.droneLaunchBuffer = buf;
    }

    // 5. Continuous F-16 Jet Turbine Whine + Afterburner Roar
    const jetTurbineOsc = this.ctx.createOscillator();
    jetTurbineOsc.type = 'sine';
    jetTurbineOsc.frequency.value = 340;

    const jetExhaustOsc = this.ctx.createOscillator();
    jetExhaustOsc.type = 'sawtooth';
    jetExhaustOsc.frequency.value = 54;

    const engineFilter = this.ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineFilter.Q.value = 1.2;

    const jetRoarNoiseSrc = this.ctx.createBufferSource();
    jetRoarNoiseSrc.buffer = this.noiseBuffer;
    jetRoarNoiseSrc.loop = true;

    const jetRoarFilter = this.ctx.createBiquadFilter();
    jetRoarFilter.type = 'bandpass';
    jetRoarFilter.frequency.value = 260;
    jetRoarFilter.Q.value = 0.65;

    const engineGain = this.ctx.createGain();
    engineGain.gain.value = 0;

    jetTurbineOsc.connect(engineFilter);
    jetExhaustOsc.connect(engineFilter);
    jetRoarNoiseSrc.connect(jetRoarFilter);
    jetRoarFilter.connect(engineGain);
    engineFilter.connect(engineGain);
    engineGain.connect(masterBus);

    jetTurbineOsc.start();
    jetExhaustOsc.start();
    jetRoarNoiseSrc.start();

    this.jetTurbineOsc = jetTurbineOsc;
    this.jetExhaustOsc = jetExhaustOsc;
    this.jetRoarNoiseSrc = jetRoarNoiseSrc;
    this.jetRoarFilter = jetRoarFilter;
    this.engineFilter = engineFilter;
    this.engineGain = engineGain;

    // 6. Continuous Ground Vehicle Engine (45Hz -> 140Hz velocity-scaled synthesis)
    const jeepOsc = this.ctx.createOscillator();
    jeepOsc.type = 'sawtooth';
    jeepOsc.frequency.value = 45;

    const jeepSubOsc = this.ctx.createOscillator();
    jeepSubOsc.type = 'triangle';
    jeepSubOsc.frequency.value = 90;

    const jeepFilter = this.ctx.createBiquadFilter();
    jeepFilter.type = 'lowpass';
    jeepFilter.frequency.value = 155;
    jeepFilter.Q.value = 1.6;

    const jeepGain = this.ctx.createGain();
    jeepGain.gain.value = 0;

    const jeepWhineOsc = this.ctx.createOscillator();
    jeepWhineOsc.type = 'sine';
    jeepWhineOsc.frequency.value = 440;

    const jeepWhineGain = this.ctx.createGain();
    jeepWhineGain.gain.value = 0;

    jeepOsc.connect(jeepFilter);
    jeepSubOsc.connect(jeepFilter);
    jeepFilter.connect(jeepGain);
    jeepWhineOsc.connect(jeepWhineGain);
    jeepWhineGain.connect(jeepGain);
    jeepGain.connect(masterBus);
    jeepOsc.start();
    jeepSubOsc.start();
    jeepWhineOsc.start();

    this.jeepOsc = jeepOsc;
    this.jeepSubOsc = jeepSubOsc;
    this.jeepWhineOsc = jeepWhineOsc;
    this.jeepWhineGain = jeepWhineGain;
    this.jeepFilter = jeepFilter;
    this.jeepGain = jeepGain;
  }

  private getBufferForSpatialSoundType(soundType: SpatialSoundType): {
    buffer: AudioBuffer | null;
    gain: number;
    playbackRateJitter: number;
  } {
    switch (soundType) {
      case 'gun_thompson':
        return { buffer: this.mp5ShotBuffer, gain: 0.85, playbackRateJitter: 0.06 };
      case 'gun_smg':
        return { buffer: this.mp5ShotBuffer, gain: 0.88, playbackRateJitter: 0.08 };
      case 'gun_pistol':
        return { buffer: this.pistolShotBuffer ?? this.m4a1ShotBuffer, gain: 0.86, playbackRateJitter: 0.08 };
      case 'gun_shotgun':
        return { buffer: this.shotgunShotBuffer ?? this.barrettShotBuffer, gain: 1.04, playbackRateJitter: 0.06 };
      case 'gun_m1garand':
        return { buffer: this.m4a1ShotBuffer, gain: 0.95, playbackRateJitter: 0.06 };
      case 'gun_kar98k':
      case 'gun_sniper':
        return { buffer: this.barrettShotBuffer, gain: 1.05, playbackRateJitter: 0.04 };
      case 'gun_mg42':
        return { buffer: this.m249ShotBuffer, gain: 0.95, playbackRateJitter: 0.06 };
      case 'gun_heavy':
        return { buffer: this.vulcanShotBuffer, gain: 0.98, playbackRateJitter: 0.06 };
      case 'tank_cannon':
        return { buffer: this.tankCannonShotBuffer, gain: 1.15, playbackRateJitter: 0.05 };
      case 'rocket_bazooka':
        return { buffer: this.rocketLaunchBuffer, gain: 1.05, playbackRateJitter: 0.05 };
      case 'rocket_jokr':
        return { buffer: this.rocketLaunchBuffer, gain: 1.2, playbackRateJitter: 0.04 };
      case 'explosion':
        return { buffer: this.explosionBuffer, gain: 1.1, playbackRateJitter: 0.08 };
      case 'explosion_heavy':
        return { buffer: this.explosionBuffer, gain: 1.35, playbackRateJitter: 0.06 };
      case 'ac130_25mm':
        return { buffer: this.ac130_25mmBuffer, gain: 0.72, playbackRateJitter: 0.06 };
      case 'ac130_40mm':
        return { buffer: this.ac130_40mmBuffer, gain: 0.98, playbackRateJitter: 0.05 };
      case 'ac130_105mm':
        return { buffer: this.ac130_105mmBuffer, gain: 1.25, playbackRateJitter: 0.04 };
      case 'flares':
        return { buffer: this.flareBuffer, gain: 0.85, playbackRateJitter: 0.08 };
      case 'smoke':
        return { buffer: this.smokeBuffer, gain: 0.85, playbackRateJitter: 0.06 };
      case 'drone_launch':
        return { buffer: this.droneLaunchBuffer, gain: 0.85, playbackRateJitter: 0.06 };
      case 'footstep_asphalt':
        return { buffer: this.footstepAsphaltBuffer, gain: 0.36, playbackRateJitter: 0.1 };
      case 'footstep_sand':
      default:
        return { buffer: this.footstepSandBuffer, gain: 0.36, playbackRateJitter: 0.1 };
    }
  }

  public getListenerDistanceTo(x: number, y: number, z: number): number {
    if (!this.listener) return 0;
    this.listener.getWorldPosition(_listenerWorldTmp);
    return Math.hypot(
      x - _listenerWorldTmp.x,
      y - _listenerWorldTmp.y,
      z - _listenerWorldTmp.z
    );
  }

  public playSpatialSoundAt(
    soundType: SpatialSoundType,
    x: number,
    y: number,
    z: number,
    gainMultiplier = 1
  ): boolean {
    if (!this.enabled) return false;
    this.ensureContext();
    if (!this.ctx || this.ctx.state !== 'running') return false;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;

    const profile = getSoundSpatialProfile(soundType);
    const dist = this.getListenerDistanceTo(x, y, z);
    if (!Number.isFinite(dist) || dist > profile.maxDistance) {
      return false;
    }

    const spec = this.getBufferForSpatialSoundType(soundType);
    if (!spec.buffer) return false;

    const edgeFade =
      dist > profile.maxDistance * 0.82
        ? Math.max(0, (profile.maxDistance - dist) / (profile.maxDistance * 0.18))
        : 1;
    const finalGain = spec.gain * gainMultiplier * edgeFade;
    if (finalGain <= 0.005) return false;

    this.ensureSpatialPoolBuilt();
    if (this.spatialPool.length === 0) {
      const atten = Math.max(0, 1 - dist / profile.maxDistance);
      this.playPooledBuffer(spec.buffer, 1, finalGain * atten, true);
      return true;
    }

    const emitter = this.spatialPool[this.spatialPoolCursor];
    this.spatialPoolCursor = (this.spatialPoolCursor + 1) % this.spatialPool.length;
    emitter.setDistanceModel('inverse');
    emitter.setRefDistance(profile.refDistance);
    emitter.setMaxDistance(profile.maxDistance);
    emitter.setRolloffFactor(profile.rolloffFactor);
    emitter.position.set(x, y, z);
    emitter.updateMatrixWorld(true);

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = spec.buffer;
    src.playbackRate.value = Math.max(
      0.1,
      1 + (Math.random() - 0.5) * spec.playbackRateJitter
    );
    const voiceGain = this.ctx.createGain();
    voiceGain.gain.setValueAtTime(finalGain, now);
    src.connect(voiceGain);
    voiceGain.connect(emitter.getOutput());

    const isEchoEligible =
      soundType !== 'footstep_asphalt' &&
      soundType !== 'footstep_sand' &&
      soundType !== 'gun_thompson';
    let echoTap: GainNode | null = null;
    if (isEchoEligible && this.echoSendGain) {
      const distNorm = Math.max(0.08, 1 - dist / Math.max(1, profile.maxDistance));
      echoTap = this.ctx.createGain();
      echoTap.gain.setValueAtTime(finalGain * 0.28 * distNorm, now);
      src.connect(echoTap);
      echoTap.connect(this.echoSendGain);
    }

    let cleaned = false;
    const teardownVoice = () => {
      if (cleaned) return;
      cleaned = true;
      src.onended = null;
      try {
        src.stop();
      } catch {
        // Ignore if already ended
      }
      src.disconnect();
      voiceGain.disconnect();
      if (echoTap) echoTap.disconnect();
    };

    const voiceId = this.voiceLimiter.acquire(teardownVoice);
    src.onended = () => {
      this.voiceLimiter.release(voiceId);
      teardownVoice();
    };
    src.start(now);
    return true;
  }

  public playRemoteFootstepAt(
    x: number,
    y: number,
    z: number,
    surface: 'asphalt' | 'sand' = 'sand',
    isSprinting = false,
    isCrouching = false
  ) {
    const soundType: SpatialSoundType =
      surface === 'asphalt' ? 'footstep_asphalt' : 'footstep_sand';
    const mult = isCrouching ? 0.55 : isSprinting ? 1.05 : 0.85;
    this.playSpatialSoundAt(soundType, x, y, z, mult);
  }

  private sampleListenerVelocity() {
    if (!this.listener) {
      _listenerVel.set(0, 0, 0);
      return;
    }
    const perfNow = performance.now();
    this.listener.getWorldPosition(_listenerWorldTmp);
    if (!_hasPrevListenerPos) {
      _prevListenerWorld.copy(_listenerWorldTmp);
      _lastListenerSampleMs = perfNow;
      _hasPrevListenerPos = true;
      _listenerVel.set(0, 0, 0);
      return;
    }
    const dt = (perfNow - _lastListenerSampleMs) * 0.001;
    if (dt >= 0.004) {
      if (dt < 0.25) {
        _listenerVel
          .subVectors(_listenerWorldTmp, _prevListenerWorld)
          .divideScalar(dt);
      } else {
        _listenerVel.set(0, 0, 0);
      }
      _prevListenerWorld.copy(_listenerWorldTmp);
      _lastListenerSampleMs = perfNow;
    }
  }

  public syncGroundVehicleAudio(
    id: number,
    targetObject: THREE.Object3D,
    active: boolean,
    throttle: number,
    speedMs: number,
    vehicleKind: GroundVehicleKind = 'jeep'
  ) {
    if (!this.enabled || !this.listener) {
      const existing = this.groundVehicleLoops.get(id);
      if (existing && this.ctx) {
        existing.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      }
      return;
    }
    this.ensureContext();
    if (!this.ctx || this.ctx.state !== 'running') return;

    const maxRange = VEHICLE_DRONE_MAX_DIST_M;
    let loop = this.groundVehicleLoops.get(id);
    if (!loop) {
      if (!active) return;
      const positional = new THREE.PositionalAudio(this.listener);
      positional.setDistanceModel('inverse');
      positional.setRefDistance(10);
      positional.setMaxDistance(maxRange);
      positional.setRolloffFactor(1.15);
      positional.userData.ignoreRaycast = true;
      targetObject.add(positional);

      const oscA = this.ctx.createOscillator();
      oscA.type = vehicleKind === 'tank' ? 'triangle' : 'sawtooth';
      oscA.frequency.value = 45;

      const oscB = this.ctx.createOscillator();
      oscB.type = 'triangle';
      oscB.frequency.value = 90;

      const whineOsc = this.ctx.createOscillator();
      whineOsc.type = 'sine';
      whineOsc.frequency.value = vehicleKind === 'tank' ? 420 : 1250;

      const whineGain = this.ctx.createGain();
      whineGain.gain.value = vehicleKind === 'tank' ? 0.24 : 0.04;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 155;
      filter.Q.value = 1.6;

      const gain = this.ctx.createGain();
      gain.gain.value = 0;

      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(gain);
      whineOsc.connect(whineGain);
      whineGain.connect(gain);
      gain.connect(positional.getOutput());
      oscA.start();
      oscB.start();
      whineOsc.start();

      loop = {
        positional,
        gain,
        filter,
        oscA,
        oscB,
        whineOsc,
        whineGain,
        prevWorldPos: new THREE.Vector3(),
        hasPrevPos: false,
        lastSampleMs: 0,
      };
      this.groundVehicleLoops.set(id, loop);
    }

    const now = this.ctx.currentTime;
    targetObject.getWorldPosition(_toEntityDir);
    const dist = this.getListenerDistanceTo(
      _toEntityDir.x,
      _toEntityDir.y,
      _toEntityDir.z
    );
    const cutoff = maxRange + 6;
    if (!active || dist > cutoff) {
      loop.gain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    const isTank = vehicleKind === 'tank';
    const maxRef = isTank ? 15 : vehicleKind === 'jeep' ? 21 : 17;
    const speedNorm = Math.min(1, Math.abs(speedMs) / maxRef);
    const driveBlend = Math.min(1, speedNorm * 0.85 + Math.abs(throttle) * 0.15);
    const engineHz = 45 + driveBlend * (140 - 45);
    const rpmNorm = Math.min(1.15, Math.abs(throttle) * 0.5 + speedNorm * 0.65);
    const fadeStart = maxRange * 0.8;
    const edgeFade =
      dist > fadeStart
        ? Math.max(0, (cutoff - dist) / Math.max(1, cutoff - fadeStart))
        : 1;
    loop.oscA.frequency.setTargetAtTime(engineHz, now, 0.08);
    loop.oscB.frequency.setTargetAtTime(engineHz * 2, now, 0.08);
    if (isTank) {
      // Honeywell AGT-1500 Gas Turbine: 45Hz-140Hz rumble + signature turbine compressor whine
      loop.filter.frequency.setTargetAtTime(160 + driveBlend * 220, now, 0.08);
      loop.whineOsc?.frequency.setTargetAtTime(420 + rpmNorm * 520, now, 0.09);
      loop.whineGain?.gain.setTargetAtTime(0.18 + rpmNorm * 0.22, now, 0.08);
    } else {
      // Modern Turbo-Diesel Engine: 45Hz-140Hz engine sweep + turbo spool whistle
      loop.filter.frequency.setTargetAtTime(150 + driveBlend * 320, now, 0.08);
      loop.whineOsc?.frequency.setTargetAtTime(1180 + rpmNorm * 1350, now, 0.12);
      loop.whineGain?.gain.setTargetAtTime(Math.max(0, rpmNorm - 0.35) * 0.12, now, 0.1);
    }
    loop.gain.gain.setTargetAtTime((0.068 + rpmNorm * 0.095) * edgeFade, now, 0.08);
  }

  public syncAircraftAudio(
    id: number,
    targetObject: THREE.Object3D,
    active: boolean,
    throttle: number,
    speedMs: number
  ) {
    if (!this.enabled || !this.listener) {
      const existing = this.aircraftLoops.get(id);
      if (existing && this.ctx) {
        existing.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      }
      return;
    }
    this.ensureContext();
    if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;

    const maxRange = HEAVY_EXPLOSION_AC130_MAX_DIST_M;
    let loop = this.aircraftLoops.get(id);
    if (!loop) {
      if (!active) return;
      const positional = new THREE.PositionalAudio(this.listener);
      positional.setDistanceModel('inverse');
      positional.setRefDistance(26);
      positional.setMaxDistance(maxRange);
      positional.setRolloffFactor(0.85);
      positional.userData.ignoreRaycast = true;
      targetObject.add(positional);

      const oscA = this.ctx.createOscillator();
      oscA.type = 'sine';
      oscA.frequency.value = 340;

      const oscB = this.ctx.createOscillator();
      oscB.type = 'sawtooth';
      oscB.frequency.value = 54;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      filter.Q.value = 1.2;

      const noiseSrc = this.ctx.createBufferSource();
      noiseSrc.buffer = this.noiseBuffer;
      noiseSrc.loop = true;

      const noiseFilter = this.ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.value = 280;
      noiseFilter.Q.value = 0.65;

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.value = 0.65;

      const gain = this.ctx.createGain();
      gain.gain.value = 0;

      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(gain);
      noiseSrc.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(gain);
      gain.connect(positional.getOutput());

      oscA.start();
      oscB.start();
      noiseSrc.start();

      loop = {
        positional,
        gain,
        filter,
        oscA,
        oscB,
        noiseSrc,
        noiseFilter,
        noiseGain,
        prevWorldPos: new THREE.Vector3(),
        hasPrevPos: false,
        lastSampleMs: 0,
      };
      this.aircraftLoops.set(id, loop);
    }

    const now = this.ctx.currentTime;
    const perfNow = performance.now();
    this.sampleListenerVelocity();
    targetObject.getWorldPosition(_toEntityDir);

    let dopplerFactor = 1.0;
    if (!loop.hasPrevPos) {
      loop.prevWorldPos.copy(_toEntityDir);
      loop.lastSampleMs = perfNow;
      loop.hasPrevPos = true;
    } else {
      const dt = (perfNow - loop.lastSampleMs) * 0.001;
      if (dt >= 0.004 && dt < 0.25) {
        _entityVel.subVectors(_toEntityDir, loop.prevWorldPos).divideScalar(dt);
        loop.prevWorldPos.copy(_toEntityDir);
        loop.lastSampleMs = perfNow;

        // Vector from aircraft toward listener
        _toEntityDir.subVectors(_listenerWorldTmp, _toEntityDir);
        const distSq = _toEntityDir.lengthSq();
        if (distSq > 4) {
          _toEntityDir.divideScalar(Math.sqrt(distSq));
          // Positive vRel means aircraft & listener are closing toward each other -> higher pitch
          const vRel =
            (_entityVel.x - _listenerVel.x) * _toEntityDir.x +
            (_entityVel.y - _listenerVel.y) * _toEntityDir.y +
            (_entityVel.z - _listenerVel.z) * _toEntityDir.z;
          const clampedRel = THREE_CLAMP(vRel, -125, 125);
          dopplerFactor = THREE_CLAMP(340 / (340 - clampedRel), 0.72, 1.38);
        }
      } else if (dt >= 0.25) {
        loop.prevWorldPos.copy(_toEntityDir);
        loop.lastSampleMs = perfNow;
      }
    }

    targetObject.getWorldPosition(_toEntityDir);
    const dist = this.getListenerDistanceTo(
      _toEntityDir.x,
      _toEntityDir.y,
      _toEntityDir.z
    );
    const cutoff = maxRange + 15;
    if (!active || dist > cutoff) {
      loop.gain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    const rpmNorm = Math.min(1.25, throttle * 0.88 + (speedMs / 135) * 0.37);
    const afterburner =
      throttle > 0.82 ? Math.min(1, (throttle - 0.82) / 0.18) : 0;
    const fadeStart = maxRange * 0.84;
    const edgeFade =
      dist > fadeStart
        ? Math.max(0, (cutoff - dist) / Math.max(1, cutoff - fadeStart))
        : 1;

    loop.oscA.frequency.setTargetAtTime(
      (310 + rpmNorm * 620 + afterburner * 140) * dopplerFactor,
      now,
      0.06
    );
    loop.oscB.frequency.setTargetAtTime(
      (46 + rpmNorm * 62 + afterburner * 26) * dopplerFactor,
      now,
      0.06
    );
    loop.filter.frequency.setTargetAtTime(
      420 + rpmNorm * 1150 + afterburner * 680,
      now,
      0.07
    );
    loop.noiseFilter?.frequency.setTargetAtTime(
      (230 + rpmNorm * 490 + afterburner * 340) * dopplerFactor,
      now,
      0.07
    );
    loop.noiseGain?.gain.setTargetAtTime(0.62 + afterburner * 0.95, now, 0.07);
    loop.gain.gain.setTargetAtTime(
      (0.08 + rpmNorm * 0.12 + afterburner * 0.09) * edgeFade,
      now,
      0.07
    );
  }

  public syncAc130SpatialAudio(targetObject: THREE.Object3D, active: boolean) {
    if (!this.enabled || !this.listener) {
      if (this.ac130Loop && this.ctx) {
        this.ac130Loop.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
      }
      return;
    }
    this.ensureContext();
    if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;

    const maxRange = HEAVY_EXPLOSION_AC130_MAX_DIST_M;
    if (!this.ac130Loop) {
      if (!active) return;
      const positional = new THREE.PositionalAudio(this.listener);
      positional.setDistanceModel('inverse');
      positional.setRefDistance(36);
      positional.setMaxDistance(maxRange);
      positional.setRolloffFactor(0.75);
      positional.userData.ignoreRaycast = true;
      targetObject.add(positional);

      // 4-Engine Allison T56 Heavy Turboprop Sky Rumble + Prop Wash Noise
      const oscA = this.ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.value = 88;

      const oscB = this.ctx.createOscillator();
      oscB.type = 'triangle';
      oscB.frequency.value = 44;

      const propOsc = this.ctx.createOscillator();
      propOsc.type = 'sine';
      propOsc.frequency.value = 17.5;

      const propModGain = this.ctx.createGain();
      propModGain.gain.value = 0.022;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      filter.Q.value = 0.9;

      const noiseSrc = this.ctx.createBufferSource();
      noiseSrc.buffer = this.noiseBuffer;
      noiseSrc.loop = true;

      const noiseFilter = this.ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.value = 175;
      noiseFilter.Q.value = 0.7;

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.value = 0.42;

      const gain = this.ctx.createGain();
      gain.gain.value = 0;

      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(gain);
      noiseSrc.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(gain);
      propOsc.connect(propModGain);
      propModGain.connect(gain.gain);
      gain.connect(positional.getOutput());

      oscA.start();
      oscB.start();
      propOsc.start();
      noiseSrc.start();

      this.ac130Loop = {
        positional,
        gain,
        filter,
        oscA,
        oscB,
        noiseSrc,
        noiseFilter,
        noiseGain,
        propOsc,
        propModGain,
        prevWorldPos: new THREE.Vector3(),
        hasPrevPos: false,
        lastSampleMs: 0,
      };
    }

    const now = this.ctx.currentTime;
    targetObject.getWorldPosition(_toEntityDir);
    const dist = this.getListenerDistanceTo(
      _toEntityDir.x,
      _toEntityDir.y,
      _toEntityDir.z
    );
    const cutoff = maxRange + 15;
    if (!active || dist > cutoff) {
      this.ac130Loop.gain.gain.setTargetAtTime(0, now, 0.12);
      return;
    }

    const fadeStart = maxRange * 0.84;
    const edgeFade =
      dist > fadeStart
        ? Math.max(0, (cutoff - dist) / Math.max(1, cutoff - fadeStart))
        : 1;
    this.ac130Loop.filter.frequency.setTargetAtTime(240 + edgeFade * 220, now, 0.12);
    this.ac130Loop.gain.gain.setTargetAtTime(0.125 * edgeFade, now, 0.12);
  }

  public syncDroneSpatialAudio(
    id: string,
    targetObject: THREE.Object3D,
    active: boolean,
    throttleNorm: number,
    isDiving = false
  ) {
    if (!this.enabled || !this.listener) {
      const existing = this.droneLoops.get(id);
      if (existing && this.ctx) {
        existing.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      }
      return;
    }
    this.ensureContext();
    if (!this.ctx || this.ctx.state !== 'running') return;

    const maxRange = DRONE_FLIGHT_AUDIO_MAX_DIST_M;
    let loop = this.droneLoops.get(id);
    if (!loop) {
      if (!active) return;
      const positional = new THREE.PositionalAudio(this.listener);
      // Keep 3D stereo panning active while gain applies exact inverse-square attenuation up to 75m
      positional.setDistanceModel('linear');
      positional.setRefDistance(1);
      positional.setMaxDistance(maxRange);
      positional.setRolloffFactor(0);
      positional.userData.ignoreRaycast = true;
      targetObject.add(positional);

      const oscA = this.ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.value = 185;

      const oscB = this.ctx.createOscillator();
      oscB.type = 'sawtooth';
      oscB.frequency.value = 374;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 950;
      filter.Q.value = 3.5;

      const shaper = this.ctx.createWaveShaper();
      shaper.curve = this.createSaturationCurve(4.2);
      shaper.oversample = '2x';

      const gain = this.ctx.createGain();
      gain.gain.value = 0;

      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(shaper);
      shaper.connect(gain);
      gain.connect(positional.getOutput());

      oscA.start();
      oscB.start();

      loop = {
        positional,
        gain,
        filter,
        shaper,
        oscA,
        oscB,
        prevWorldPos: new THREE.Vector3(),
        hasPrevPos: false,
        lastSampleMs: 0,
      };
      this.droneLoops.set(id, loop);
    }

    const now = this.ctx.currentTime;
    targetObject.getWorldPosition(_toEntityDir);
    const dist = this.getListenerDistanceTo(
      _toEntityDir.x,
      _toEntityDir.y,
      _toEntityDir.z
    );
    const spatialGain = computeDroneSpatialGain(dist, maxRange);
    if (!active || spatialGain <= 0.0005) {
      loop.gain.gain.setTargetAtTime(0, now, 0.04);
      return;
    }
    const t = Math.max(0, Math.min(1.2, throttleNorm));
    // Hover: 185Hz / 374Hz -> Cruise up to ~420Hz -> Terminal dive/boost up to 480-520Hz
    const f1 = isDiving ? Math.min(520, 420 + Math.min(1, t) * 100) : 185 + Math.min(1, t) * 235;
    const f2 = f1 * (374 / 185);
    loop.oscA.frequency.setTargetAtTime(f1, now, 0.045);
    loop.oscB.frequency.setTargetAtTime(f2, now, 0.045);
    loop.filter.frequency.setTargetAtTime(
      isDiving ? 1580 : 950 + Math.min(1, t) * 460,
      now,
      0.05
    );
    const baseGain = isDiving ? 0.165 : 0.095 + Math.min(1, t) * 0.055;
    loop.gain.gain.setTargetAtTime(baseGain * spatialGain, now, 0.035);
  }

  public removeDroneSpatialAudio(id: string) {
    const loop = this.droneLoops.get(id);
    if (!loop) return;
    this.disposeEntityLoop(loop);
    this.droneLoops.delete(id);
  }

  private silenceAllEntitySpatialLoops() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.groundVehicleLoops.forEach((l) => l.gain.gain.setTargetAtTime(0, now, 0.06));
    this.aircraftLoops.forEach((l) => l.gain.gain.setTargetAtTime(0, now, 0.06));
    this.droneLoops.forEach((l) => l.gain.gain.setTargetAtTime(0, now, 0.04));
    if (this.ac130Loop) {
      this.ac130Loop.gain.gain.setTargetAtTime(0, now, 0.08);
    }
  }

  private disposeEntityLoop(loop: EntitySpatialLoop) {
    try {
      loop.oscA.stop();
      loop.oscA.disconnect();
    } catch {
      // Ignore
    }
    try {
      loop.oscB.stop();
      loop.oscB.disconnect();
    } catch {
      // Ignore
    }
    if (loop.noiseSrc) {
      try {
        loop.noiseSrc.stop();
        loop.noiseSrc.disconnect();
      } catch {
        // Ignore
      }
    }
    if (loop.propOsc) {
      try {
        loop.propOsc.stop();
        loop.propOsc.disconnect();
      } catch {
        // Ignore
      }
    }
    if (loop.whineOsc) {
      try {
        loop.whineOsc.stop();
        loop.whineOsc.disconnect();
      } catch {
        // Ignore
      }
    }
    loop.noiseFilter?.disconnect();
    loop.noiseGain?.disconnect();
    loop.propModGain?.disconnect();
    loop.whineGain?.disconnect();
    loop.shaper?.disconnect();
    loop.filter.disconnect();
    loop.gain.disconnect();
    loop.positional.removeFromParent();
  }

  private playPooledBuffer(
    buffer: AudioBuffer | null,
    playbackRate: number,
    gainScale: number,
    useClipper: boolean,
    sendEcho = false
  ) {
    if (!this.ctx || !buffer || !this.masterBus) return;
    if (!Number.isFinite(playbackRate) || !Number.isFinite(gainScale) || gainScale <= 0) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!Number.isFinite(now)) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = Math.max(0.05, playbackRate);

    const voiceGain = this.ctx.createGain();
    voiceGain.gain.setValueAtTime(gainScale, now);

    const targetNode = useClipper && this.softClipper ? this.softClipper : this.masterBus;
    src.connect(voiceGain);
    voiceGain.connect(targetNode);
    if (sendEcho && this.echoSendGain) {
      voiceGain.connect(this.echoSendGain);
    }

    let cleaned = false;
    const teardownVoice = () => {
      if (cleaned) return;
      cleaned = true;
      src.onended = null;
      try {
        src.stop();
      } catch {
        // Ignore if already ended
      }
      src.disconnect();
      voiceGain.disconnect();
    };

    const voiceId = this.voiceLimiter.acquire(teardownVoice);
    src.onended = () => {
      this.voiceLimiter.release(voiceId);
      teardownVoice();
    };
    src.start(now);
  }

  private playNoiseSlice(
    startTime: number,
    duration: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q: number,
    gainPeak: number,
    attackSec = 0.002,
    useClipper = false
  ) {
    if (!this.ctx || !this.noiseBuffer || !this.masterBus) return;
    if (
      !Number.isFinite(startTime) ||
      !Number.isFinite(duration) ||
      duration <= 0.001 ||
      !Number.isFinite(freqStart) ||
      !Number.isFinite(freqEnd) ||
      !Number.isFinite(q) ||
      !Number.isFinite(gainPeak) ||
      gainPeak <= 0 ||
      !Number.isFinite(attackSec)
    ) {
      return;
    }
    const safeStart = Math.max(this.ctx.currentTime, startTime);
    const safeAttack = Math.min(Math.max(0.0005, attackSec), duration * 0.9);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const maxOffset = Math.max(0.01, this.noiseBuffer.duration - duration - 0.03);
    const offset = Math.random() * maxOffset;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = Math.max(0.001, q);
    filter.frequency.setValueAtTime(Math.max(40, freqStart), safeStart);
    if (Math.abs(freqEnd - freqStart) > 5) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, freqEnd),
        safeStart + duration
      );
    }

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, safeStart);
    gain.gain.linearRampToValueAtTime(gainPeak, safeStart + safeAttack);
    gain.gain.exponentialRampToValueAtTime(0.0008, safeStart + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(
      useClipper && this.softClipper ? this.softClipper : this.masterBus
    );

    let cleaned = false;
    const teardownVoice = () => {
      if (cleaned) return;
      cleaned = true;
      src.onended = null;
      try {
        src.stop();
      } catch {
        // Ignore if already ended
      }
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };

    const voiceId = this.voiceLimiter.acquire(teardownVoice);
    src.onended = () => {
      this.voiceLimiter.release(voiceId);
      teardownVoice();
    };
    src.start(safeStart, offset, duration + 0.01);
  }

  private playToneImpulse(
    startTime: number,
    duration: number,
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    gainPeak: number,
    useClipper = false
  ) {
    if (!this.ctx || !this.masterBus) return;
    if (
      !Number.isFinite(startTime) ||
      !Number.isFinite(duration) ||
      duration <= 0.001 ||
      !Number.isFinite(freqStart) ||
      !Number.isFinite(freqEnd) ||
      !Number.isFinite(gainPeak) ||
      gainPeak <= 0
    ) {
      return;
    }
    const safeStart = Math.max(this.ctx.currentTime, startTime);
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), safeStart);
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, freqEnd),
      safeStart + duration
    );

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, safeStart);
    gain.gain.exponentialRampToValueAtTime(0.0008, safeStart + duration);

    osc.connect(gain);
    gain.connect(
      useClipper && this.softClipper ? this.softClipper : this.masterBus
    );

    let cleaned = false;
    const teardownVoice = () => {
      if (cleaned) return;
      cleaned = true;
      osc.onended = null;
      try {
        osc.stop();
      } catch {
        // Ignore if already ended
      }
      osc.disconnect();
      gain.disconnect();
    };

    const voiceId = this.voiceLimiter.acquire(teardownVoice);
    osc.onended = () => {
      this.voiceLimiter.release(voiceId);
      teardownVoice();
    };
    osc.start(safeStart);
    osc.stop(safeStart + duration + 0.015);
  }

  public stopFootsteps() {
    this.stepTimer = 0;
    if (this.footstepGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.footstepGain.gain.cancelScheduledValues(now);
      this.footstepGain.gain.setTargetAtTime(0, now, 0.012);
    }
    if (this.activeStepSource) {
      try {
        this.activeStepSource.stop();
      } catch {
        // Ignore
      }
      this.activeStepSource.disconnect();
      this.activeStepSource = null;
    }
  }

  private playUnifiedFootstep(
    volumeLevel: number,
    surface: 'asphalt' | 'sand' | 'concrete' | 'water'
  ) {
    if (
      !this.enabled ||
      !this.ctx ||
      !this.footstepFilter ||
      !this.footstepGain ||
      this.ctx.state !== 'running'
    ) {
      return;
    }
    const buf =
      surface === 'water'
        ? (this.footstepWaterBuffer ?? this.footstepSandBuffer)
        : surface === 'concrete'
          ? (this.footstepConcreteBuffer ?? this.footstepAsphaltBuffer)
          : surface === 'asphalt'
            ? this.footstepAsphaltBuffer
            : this.footstepSandBuffer;
    if (!buf) return;

    if (this.activeStepSource) {
      try {
        this.activeStepSource.stop();
      } catch {
        // Ignore
      }
      this.activeStepSource.disconnect();
      this.activeStepSource = null;
    }

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value =
      surface === 'water'
        ? 0.9 + Math.random() * 0.22
        : 0.94 + Math.random() * 0.12;

    const cutoffHz =
      surface === 'water'
        ? 3600
        : surface === 'concrete'
          ? 2950
          : surface === 'asphalt'
            ? 2400
            : 1050;
    this.footstepFilter.frequency.setValueAtTime(cutoffHz, now);
    this.footstepGain.gain.cancelScheduledValues(now);
    this.footstepGain.gain.setValueAtTime(
      surface === 'water'
        ? Math.min(0.48, volumeLevel * 1.25)
        : surface === 'concrete'
          ? Math.min(0.45, volumeLevel * 1.15)
          : volumeLevel,
      now
    );

    src.connect(this.footstepFilter);
    src.onended = () => {
      if (this.activeStepSource === src) {
        this.activeStepSource = null;
      }
      src.disconnect();
    };
    this.activeStepSource = src;
    src.start(now);
  }

  public setEnvironmentAcoustic(isIndoors: boolean, isUrbanCanyon = false) {
    const next = Boolean(isIndoors);
    const urban = Boolean(isUrbanCanyon);
    if (!this.ctx || this.ctx.state !== 'running') {
      this.isIndoors = next;
      return;
    }
    this.isIndoors = next;
    const now = this.ctx.currentTime;
    const targetDelay = next ? 0.065 : urban ? 0.115 : 0.165;
    const targetCutoff = next ? 1650 : urban ? 1320 : 950;
    const targetFeedback = next ? 0.34 : urban ? 0.31 : 0.24;
    const targetOut = next ? 0.48 : urban ? 0.42 : 0.32;
    const targetSend = next ? 0.3 : urban ? 0.27 : 0.2;
    if (this.echoDelay) {
      this.echoDelay.delayTime.setTargetAtTime(targetDelay, now, 0.05);
    }
    if (this.echoLowpass) {
      this.echoLowpass.frequency.setTargetAtTime(targetCutoff, now, 0.05);
    }
    if (this.echoFeedbackGain) {
      this.echoFeedbackGain.gain.setTargetAtTime(targetFeedback, now, 0.05);
    }
    if (this.echoOutGain) {
      this.echoOutGain.gain.setTargetAtTime(targetOut, now, 0.05);
    }
    if (this.echoSendGain) {
      this.echoSendGain.gain.setTargetAtTime(targetSend, now, 0.05);
    }
  }

  public update(params: FootstepUpdateParams) {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') {
      return;
    }

    // Subtle distant war cues (wind ambience removed per user request)
    this.distantBattleTimer -= params.delta;
    if (this.distantBattleTimer <= 0 && this.noiseBuffer && this.masterBus) {
      this.distantBattleTimer = 7.5 + Math.random() * 8.5;
      const now = this.ctx.currentTime;
      const isBoom = Math.random() < 0.42;
      if (isBoom) {
        // Distant muffled horizon artillery thump
        this.playNoiseSlice(now, 0.95, 'lowpass', 240, 85, 0.9, 0.032 + Math.random() * 0.018);
      } else {
        // Distant suppressed/muffled rifle burst far across the city
        const shots = 2 + Math.floor(Math.random() * 3);
        for (let s = 0; s < shots; s++) {
          const offset = s * (0.11 + Math.random() * 0.05);
          this.playNoiseSlice(now + offset, 0.14, 'lowpass', 580, 190, 0.7, 0.022 + Math.random() * 0.014);
        }
      }
    }

    if (this.wasGrounded && !params.grounded) {
      this.stopFootsteps();
    }
    this.wasGrounded = params.grounded;

    if (!params.grounded) {
      this.stepTimer = 0;
      return;
    }

    const surface: 'asphalt' | 'sand' | 'concrete' | 'water' =
      params.surface === 'water'
        ? 'water'
        : params.surface === 'concrete'
          ? 'concrete'
          : params.surface === 'asphalt'
            ? 'asphalt'
            : 'sand';

    if (params.justLanded) {
      this.playUnifiedFootstep(0.3, surface);
      this.stepTimer = 0;
      return;
    }

    const isCrouching = params.crouchBlend > 0.4;
    const stepInterval = isCrouching ? 0.56 : params.isSprinting ? 0.32 : 0.48;

    if (!params.isMoving) {
      this.stepTimer = stepInterval * 0.72;
      return;
    }

    this.stepTimer += params.delta;
    if (this.stepTimer >= stepInterval) {
      this.stepTimer = 0;
      const volumeLevel = isCrouching ? 0.16 : params.isSprinting ? 0.28 : 0.25;
      this.playUnifiedFootstep(volumeLevel, surface);
    }
  }

  public playWaterWheelSpray(speedNorm: number) {
    if (!this.enabled || !this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;
    if (now - this.lastWheelSprayAt < 0.11) return;
    this.lastWheelSprayAt = now;
    const lvl = THREE_CLAMP(speedNorm, 0.2, 1.0);
    this.playNoiseSlice(
      now,
      0.16,
      'bandpass',
      1150 + lvl * 800,
      2600,
      0.85,
      0.08 * lvl,
      0.01
    );
  }

  private clearGunfireEchoTimers() {
    if (this.autoFireTimer !== null) {
      window.clearInterval(this.autoFireTimer);
      this.autoFireTimer = null;
    }
    if (this.autoReleaseEchoTimer !== null) {
      window.clearTimeout(this.autoReleaseEchoTimer);
      this.autoReleaseEchoTimer = null;
    }
    this.echoTimers.forEach((timerId) => {
      window.clearTimeout(timerId);
    });
    this.echoTimers.clear();
  }

  private stopAllGunfire() {
    this.clearGunfireEchoTimers();
    this.activeAutoKind = null;
  }

  private scheduleDelayedEcho(profile: GunfireEchoProfile, spatialScale = 1) {
    if (!this.enabled || spatialScale <= 0.005) return;
    const delayMs = this.isIndoors
      ? Math.max(48, Math.round(GUNSHOT_ECHO_DELAY_MS * 0.46))
      : GUNSHOT_ECHO_DELAY_MS;
    const timerId = window.setTimeout(() => {
      this.echoTimers.delete(timerId);
      if (!this.enabled) return;
      this.playDelayedEchoTail(profile, spatialScale);
    }, delayMs);
    this.echoTimers.add(timerId);
  }

  private playDelayedEchoTail(profile: GunfireEchoProfile, spatialScale = 1) {
    if (!this.enabled || spatialScale <= 0.005) return;
    this.ensureContext();
    if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const targetGain = Math.min(1, GUNSHOT_ECHO_VOLUME * spatialScale);

    // MP5 SD is suppressed: subtle short reflection (sharper inside rooms)
    if (profile === 'thompson') {
      this.playNoiseSlice(
        now,
        this.isIndoors ? 0.18 : 0.14,
        'bandpass',
        this.isIndoors ? 920 : 620,
        240,
        0.9,
        targetGain * (this.isIndoors ? 0.28 : 0.18),
        0.012
      );
      return;
    }

    const isHeavy =
      profile === 'kar98k' || profile === 'heavy' || profile === 'bazooka';
    const dur = this.isIndoors
      ? (isHeavy ? 0.42 : 0.28)
      : (isHeavy ? 0.68 : profile === 'mg42' ? 0.44 : 0.4);
    const startHz = this.isIndoors
      ? (isHeavy ? 1280 : 1620)
      : (isHeavy ? 880 : profile === 'mg42' ? 1350 : 1220);
    const roomGain = this.isIndoors ? 1.15 : 0.82;
    this.playNoiseSlice(
      now,
      dur,
      'bandpass',
      startHz,
      this.isIndoors ? 320 : 190,
      this.isIndoors ? 0.85 : 0.68,
      targetGain * (isHeavy ? 0.72 : 0.45) * roomGain,
      0.018
    );
  }

  private fireProceduralVoice(weaponId: UnifiedGunshotWeapon, gainScale: number) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const jitter = 0.96 + Math.random() * 0.08;
    const sendEcho = weaponId !== 'thompson' || this.isIndoors;
    if (weaponId === 'thompson') {
      this.playPooledBuffer(this.mp5ShotBuffer, jitter, 0.74 * gainScale, true, sendEcho);
    } else if (weaponId === 'mini_uzi') {
      this.playPooledBuffer(this.mp5ShotBuffer, jitter * 1.24, 0.78 * gainScale, true, true);
    } else if (weaponId === 'm1garand' || weaponId === 'g36') {
      this.playPooledBuffer(this.m4a1ShotBuffer, jitter, 0.88 * gainScale, true, sendEcho);
    } else if (weaponId === 'scarl' || weaponId === 'an94') {
      this.playPooledBuffer(this.m4a1ShotBuffer, jitter * 0.94, 0.9 * gainScale, true, sendEcho);
    } else if (weaponId === 'ak47' || weaponId === 'groza') {
      this.playPooledBuffer(this.m4a1ShotBuffer, jitter * 0.84, 0.94 * gainScale, true, true);
    } else if (weaponId === 'm14') {
      this.playPooledBuffer(this.barrettShotBuffer, jitter * 1.22, 0.82 * gainScale, true, true);
    } else if (weaponId === 'mg42') {
      this.playPooledBuffer(this.m249ShotBuffer, jitter, 0.86 * gainScale, true, sendEcho);
    } else if (weaponId === 'kar98k' || weaponId === 'awp') {
      this.playPooledBuffer(
        this.barrettShotBuffer,
        (weaponId === 'awp' ? 1.04 : 0.97) + Math.random() * 0.05,
        1.0 * gainScale,
        true,
        true
      );
    } else if (weaponId === 'm24' || weaponId === 'kar98_bolt') {
      this.playPooledBuffer(
        this.barrettShotBuffer,
        1.12 + Math.random() * 0.05,
        0.92 * gainScale,
        true,
        true
      );
    } else if (weaponId === 'm1014' || weaponId === 'm1873') {
      this.playPooledBuffer(
        this.shotgunShotBuffer ?? this.barrettShotBuffer,
        (weaponId === 'm1873' ? 0.93 : 1.02) + Math.random() * 0.06,
        0.98 * gainScale,
        true,
        true
      );
    } else if (weaponId === 'm9') {
      this.playPooledBuffer(
        this.pistolShotBuffer ?? this.m4a1ShotBuffer,
        1.0 + Math.random() * 0.06,
        0.78 * gainScale,
        true,
        true
      );
    } else if (weaponId === 'heavy') {
      this.playPooledBuffer(this.vulcanShotBuffer, jitter, 0.88 * gainScale, true, sendEcho);
    }
  }

  public startAutoGunfire(kind: AutoGunfireKind, runInternalTicker = false) {
    if (!this.enabled) return;
    this.ensureContext();
    if (this.autoReleaseEchoTimer !== null) {
      window.clearTimeout(this.autoReleaseEchoTimer);
      this.autoReleaseEchoTimer = null;
    }
    if (this.activeAutoKind === kind) {
      return;
    }
    this.stopAutoGunfire(undefined, false);
    this.activeAutoKind = kind;

    if (!runInternalTicker) {
      return;
    }

    const intervalMs =
      kind === 'heavy'
        ? 58
        : kind === 'mg42'
          ? 66
          : kind === 'thompson'
            ? 68
            : 94;

    if (kind === 'heavy') {
      this.fireProceduralVoice('heavy', 0.95);
    }
    this.autoFireTimer = window.setInterval(() => {
      if (!this.enabled || this.activeAutoKind !== kind) return;
      this.fireProceduralVoice(kind, 0.92);
    }, intervalMs);
  }

  public stopAutoGunfire(kind?: AutoGunfireKind, playReleaseTail = true) {
    if (!this.activeAutoKind) return;
    if (kind && this.activeAutoKind !== kind) return;

    const stopped = this.activeAutoKind;
    this.activeAutoKind = null;
    if (this.autoFireTimer !== null) {
      window.clearInterval(this.autoFireTimer);
      this.autoFireTimer = null;
    }

    if (playReleaseTail && this.enabled) {
      const profile: GunfireEchoProfile =
        stopped === 'heavy'
          ? 'heavy'
          : stopped === 'mg42'
            ? 'mg42'
            : stopped === 'm1garand'
              ? 'garand'
              : 'thompson';
      if (this.autoReleaseEchoTimer !== null) {
        window.clearTimeout(this.autoReleaseEchoTimer);
      }
      this.autoReleaseEchoTimer = window.setTimeout(() => {
        this.autoReleaseEchoTimer = null;
        this.playDelayedEchoTail(profile, 1);
      }, GUNSHOT_ECHO_DELAY_MS);
    }
  }

  public playFiringReleaseTail(
    profile: GunfireEchoProfile,
    distanceMeters = 0
  ) {
    if (!this.enabled) return;
    const spatialScale =
      profile === 'enemy'
        ? computeSpatialGunshotGain(distanceMeters, GUNSHOT_MAX_HEAR_DISTANCE_M)
        : 1;
    if (spatialScale <= 0.005) return;
    this.playDelayedEchoTail(profile, spatialScale);
  }

  public playUnifiedGunshot(
    weaponId: UnifiedGunshotWeapon,
    options?: {
      isLastRound?: boolean;
      distanceMeters?: number;
      isRemote?: boolean;
      pos?: SpatialPos3;
      isIndoors?: boolean;
    }
  ) {
    if (!this.enabled) return;
    if (options?.isIndoors !== undefined) {
      this.setEnvironmentAcoustic(options.isIndoors);
    }

    const isRemote = Boolean(options?.isRemote);
    const pos = options?.pos;
    if (pos && isRemote && this.listener) {
      const soundType: SpatialSoundType =
        weaponId === 'thompson'
          ? 'gun_thompson'
          : weaponId === 'mini_uzi'
            ? 'gun_smg'
            : weaponId === 'm1garand' ||
                weaponId === 'ak47' ||
                weaponId === 'scarl' ||
                weaponId === 'an94' ||
                weaponId === 'g36' ||
                weaponId === 'groza' ||
                weaponId === 'm14'
              ? 'gun_m1garand'
              : weaponId === 'kar98k' ||
                  weaponId === 'awp' ||
                  weaponId === 'm24' ||
                  weaponId === 'kar98_bolt'
                ? 'gun_sniper'
                : weaponId === 'm1014' || weaponId === 'm1873'
                  ? 'gun_shotgun'
                  : weaponId === 'm9'
                    ? 'gun_pistol'
                    : weaponId === 'mg42'
                      ? 'gun_mg42'
                      : weaponId === 'heavy'
                        ? 'gun_heavy'
                        : weaponId === 'jokr'
                          ? 'rocket_jokr'
                          : 'rocket_bazooka';
      this.playSpatialSoundAt(soundType, pos.x, pos.y, pos.z, 1);
      return;
    }

    const distanceMeters = options?.distanceMeters ?? 0;
    const spatialScale = isRemote
      ? computeSpatialGunshotGain(distanceMeters, GUNSHOT_MAX_HEAR_DISTANCE_M)
      : 1;
    if (spatialScale <= 0.005) return;

    this.ensureContext();
    if (!this.ctx || this.ctx.state !== 'running') return;

    if (weaponId === 'bazooka' || weaponId === 'at4' || weaponId === 'jokr') {
      if (!isRemote) {
        this.stopAutoGunfire(undefined, false);
        this.updateJokrLockTone(false);
      }
      this.playRocketLaunch(weaponId === 'jokr' ? spatialScale * 1.15 : spatialScale);
      this.scheduleDelayedEcho('bazooka', spatialScale);
      return;
    }

    const isAutoWeapon =
      weaponId === 'thompson' ||
      weaponId === 'mini_uzi' ||
      weaponId === 'm1garand' ||
      weaponId === 'ak47' ||
      weaponId === 'scarl' ||
      weaponId === 'an94' ||
      weaponId === 'g36' ||
      weaponId === 'groza' ||
      weaponId === 'mg42' ||
      weaponId === 'heavy';

    if (!isRemote) {
      if (isAutoWeapon) {
        this.fireProceduralVoice(weaponId, 1.0);
        if (options?.isLastRound) {
          const tailProfile: GunfireEchoProfile =
            weaponId === 'heavy'
              ? 'heavy'
              : weaponId === 'mg42'
                ? 'mg42'
                : weaponId === 'thompson' || weaponId === 'mini_uzi'
                  ? 'thompson'
                  : 'garand';
          this.scheduleDelayedEcho(tailProfile, 1);
        }
        return;
      }
      this.stopAutoGunfire(undefined, false);
    }

    this.fireProceduralVoice(weaponId, spatialScale);

    const echoProfile: GunfireEchoProfile =
      weaponId === 'kar98k' ||
      weaponId === 'awp' ||
      weaponId === 'm24' ||
      weaponId === 'kar98_bolt' ||
      weaponId === 'm1014' ||
      weaponId === 'm1873'
        ? 'kar98k'
        : weaponId === 'heavy'
          ? 'heavy'
          : weaponId === 'mg42'
            ? 'mg42'
            : weaponId === 'thompson' || weaponId === 'mini_uzi'
              ? 'thompson'
              : isRemote
                ? 'enemy'
                : 'garand';
    this.scheduleDelayedEcho(echoProfile, spatialScale);
  }

  public playWeaponShot(weaponId: WeaponId, isLastRound = false) {
    this.playUnifiedGunshot(weaponId, { isLastRound, isRemote: false });
  }

  public playSpatialEnemyGunfire(distanceMeters: number) {
    this.playUnifiedGunshot('m1garand', {
      distanceMeters,
      isRemote: true,
    });
  }

  public playReloadStage(
    weaponId: WeaponId,
    stage: 'magOut' | 'magIn' | 'roundIn' | 'boltRack',
    roundIndex = 0
  ) {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;

    // 1. RPG-7 (bazooka): tilt slide, warhead insert into empty muzzle, metallic detent clack lock
    if (weaponId === 'bazooka' || weaponId === 'at4') {
      if (stage === 'magOut') {
        this.playNoiseSlice(now, 0.14, 'bandpass', 620, 420, 1.2, 0.11, 0.01);
        this.playToneImpulse(now + 0.02, 0.04, 'triangle', 480, 220, 0.08);
      } else if (stage === 'magIn') {
        this.playNoiseSlice(now, 0.28, 'bandpass', 880, 1420, 2.0, 0.13, 0.012);
        this.playToneImpulse(now + 0.08, 0.06, 'triangle', 310, 175, 0.11);
      } else if (stage === 'boltRack') {
        // Distinct metallic detent clack when warhead locks home
        this.playToneImpulse(now, 0.048, 'triangle', 270, 92, 0.22, true);
        this.playToneImpulse(now + 0.018, 0.032, 'triangle', 1280, 440, 0.14);
        this.playNoiseSlice(now + 0.004, 0.055, 'bandpass', 2600, 1450, 2.9, 0.16, 0.002);
      }
      return;
    }

    // 2. JOKR / FGM-148 Javelin: tube detach/drop, heavy fresh tube latch onto CLU, CLU ready chirp
    if (weaponId === 'jokr') {
      if (stage === 'magOut') {
        this.playToneImpulse(now, 0.038, 'triangle', 760, 260, 0.14);
        this.playNoiseSlice(now + 0.02, 0.17, 'bandpass', 1050, 480, 1.4, 0.13, 0.008);
        this.playToneImpulse(now + 0.19, 0.065, 'triangle', 145, 58, 0.11);
      } else if (stage === 'magIn') {
        this.playNoiseSlice(now, 0.14, 'bandpass', 980, 1680, 1.6, 0.12, 0.008);
        this.playToneImpulse(now + 0.09, 0.075, 'triangle', 158, 62, 0.22, true);
      } else if (stage === 'boltRack') {
        // Heavy mechanical latch + dual CLU lock tone
        this.playToneImpulse(now, 0.06, 'triangle', 210, 72, 0.22, true);
        this.playNoiseSlice(now + 0.008, 0.055, 'bandpass', 2850, 1680, 2.5, 0.16, 0.002);
        this.playToneImpulse(now + 0.085, 0.055, 'sine', 1560, 1560, 0.07);
        this.playToneImpulse(now + 0.155, 0.065, 'sine', 1940, 1940, 0.065);
      }
      return;
    }

    // 3. M249 SAW (mg42): box release, box clunk, brass belt drape ticks, heavy feed-cover slam
    if (weaponId === 'mg42') {
      if (stage === 'magOut') {
        this.playToneImpulse(now, 0.032, 'triangle', 1420, 520, 0.12);
        this.playNoiseSlice(now + 0.025, 0.13, 'bandpass', 1500, 720, 1.6, 0.11, 0.005);
      } else if (stage === 'magIn') {
        this.playNoiseSlice(now, 0.08, 'bandpass', 1200, 1750, 1.5, 0.11, 0.006);
        this.playToneImpulse(now + 0.065, 0.07, 'triangle', 170, 68, 0.2, true);
      } else if (stage === 'roundIn') {
        this.playNoiseSlice(now, 0.08, 'bandpass', 2800, 2100, 2.8, 0.12, 0.003);
        this.playToneImpulse(now + 0.018, 0.028, 'triangle', 2150, 1320, 0.09);
        this.playToneImpulse(now + 0.062, 0.03, 'triangle', 2380, 1480, 0.09);
        this.playToneImpulse(now + 0.108, 0.032, 'triangle', 1980, 1180, 0.095);
      } else {
        this.playNoiseSlice(now, 0.04, 'bandpass', 1450, 880, 1.6, 0.12, 0.002);
        this.playToneImpulse(now + 0.02, 0.08, 'triangle', 205, 58, 0.24, true);
        this.playNoiseSlice(now + 0.022, 0.065, 'bandpass', 3200, 1520, 2.2, 0.17, 0.001);
      }
      return;
    }

    // 4. Semi-auto Pistol (Beretta M9)
    if (weaponId === 'm9') {
      const pitchScale = 0.96;
      if (stage === 'magOut') {
        this.playToneImpulse(now, 0.022, 'triangle', 1950 * pitchScale, 720 * pitchScale, 0.1);
        this.playNoiseSlice(now + 0.025, 0.085, 'bandpass', 2200 * pitchScale, 980 * pitchScale, 1.9, 0.09, 0.003);
      } else if (stage === 'magIn') {
        this.playNoiseSlice(now, 0.048, 'bandpass', 1800 * pitchScale, 2500 * pitchScale, 1.7, 0.085, 0.004);
        this.playToneImpulse(now + 0.055, 0.048, 'triangle', 290 * pitchScale, 92 * pitchScale, 0.15, true);
        this.playNoiseSlice(now + 0.057, 0.04, 'bandpass', 3500 * pitchScale, 2100 * pitchScale, 2.6, 0.12, 0.001);
      } else if (stage === 'boltRack') {
        // Crisp pistol slide rack / release snap
        this.playNoiseSlice(now, 0.065, 'bandpass', 2350 * pitchScale, 3900 * pitchScale, 2.4, 0.1, 0.003);
        this.playToneImpulse(now + 0.075, 0.044, 'triangle', 420 * pitchScale, 108 * pitchScale, 0.17, true);
        this.playNoiseSlice(now + 0.077, 0.042, 'bandpass', 4200 * pitchScale, 2200 * pitchScale, 2.7, 0.14, 0.001);
      }
      return;
    }

    // 6. Shotguns (M1014 tactical pump/bolt, M1873 lever-action) shell-by-shell
    if (weaponId === 'm1014' || weaponId === 'm1873') {
      const isLever = weaponId === 'm1873';
      if (stage === 'magOut') {
        this.playToneImpulse(now, 0.028, 'triangle', isLever ? 1180 : 960, 480, 0.11);
        this.playNoiseSlice(now + 0.02, 0.07, 'bandpass', 1750, 1020, 1.8, 0.095, 0.004);
      } else if (stage === 'roundIn') {
        const pitchStep = Math.min(8, Math.max(0, roundIndex)) * 46;
        const baseHz = (isLever ? 1420 : 1240) + pitchStep;
        this.playNoiseSlice(now, 0.036, 'bandpass', 2400 + pitchStep, 1480, 2.5, 0.11, 0.002);
        this.playToneImpulse(now + 0.016, 0.038, 'triangle', baseHz, baseHz * 0.44, 0.125);
        this.playToneImpulse(now + 0.042, 0.02, 'triangle', 620 + pitchStep * 0.5, 290, 0.085);
      } else if (stage === 'boltRack') {
        if (isLever) {
          // Classic lever-action "ca-chunk"
          this.playNoiseSlice(now, 0.055, 'bandpass', 1900, 2950, 2.2, 0.13, 0.003);
          this.playToneImpulse(now + 0.055, 0.035, 'triangle', 740, 320, 0.14);
          this.playNoiseSlice(now + 0.095, 0.05, 'bandpass', 2800, 1650, 2.4, 0.15, 0.002);
          this.playToneImpulse(now + 0.105, 0.055, 'triangle', 260, 78, 0.21, true);
        } else {
          // M1014 heavy pump / charging handle rack
          this.playNoiseSlice(now, 0.075, 'bandpass', 1600, 2600, 2.0, 0.14, 0.003);
          this.playToneImpulse(now + 0.095, 0.06, 'triangle', 215, 70, 0.22, true);
          this.playNoiseSlice(now + 0.098, 0.055, 'bandpass', 3300, 1750, 2.3, 0.16, 0.001);
        }
      }
      return;
    }

    // 7. Kar98k Mauser Bolt-Action (stripper clip top feed + classic metallic bolt lock)
    if (weaponId === 'kar98_bolt') {
      if (stage === 'magOut') {
        // Bolt lift + draw back
        this.playToneImpulse(now, 0.032, 'triangle', 1520, 920, 0.11);
        this.playNoiseSlice(now + 0.035, 0.095, 'bandpass', 1800, 2600, 2.1, 0.12, 0.004);
      } else if (stage === 'magIn' || stage === 'roundIn') {
        // Brass stripper clip rapid 5-round thumb feed
        for (let i = 0; i < 4; i++) {
          const dt = i * 0.055;
          this.playToneImpulse(now + dt, 0.024, 'triangle', 1760 + i * 110, 820, 0.085);
          this.playNoiseSlice(now + dt + 0.006, 0.025, 'bandpass', 2900, 2100, 2.6, 0.08, 0.002);
        }
      } else if (stage === 'boltRack') {
        // Classic Mauser bolt push forward + metallic lock down
        this.playNoiseSlice(now, 0.11, 'bandpass', 1650, 3100, 2.1, 0.12, 0.005);
        this.playToneImpulse(now + 0.105, 0.06, 'triangle', 260, 84, 0.21, true);
        this.playNoiseSlice(now + 0.11, 0.05, 'bandpass', 3600, 1900, 2.5, 0.16, 0.001);
      }
      return;
    }

    // 8. Barrett M82 .50 BMG (heavy steel mag + thunderous bolt)
    if (weaponId === 'kar98k') {
      if (stage === 'magOut') {
        this.playToneImpulse(now, 0.04, 'triangle', 740, 280, 0.15);
        this.playNoiseSlice(now + 0.03, 0.14, 'bandpass', 1100, 580, 1.5, 0.13, 0.006);
      } else if (stage === 'magIn') {
        this.playNoiseSlice(now, 0.08, 'bandpass', 1050, 1600, 1.5, 0.12, 0.006);
        this.playToneImpulse(now + 0.075, 0.085, 'triangle', 142, 52, 0.24, true);
        this.playNoiseSlice(now + 0.078, 0.06, 'bandpass', 2700, 1450, 2.1, 0.15, 0.002);
      } else if (stage === 'boltRack') {
        this.playNoiseSlice(now, 0.16, 'bandpass', 1150, 2350, 1.8, 0.15, 0.008);
        this.playToneImpulse(now + 0.155, 0.09, 'triangle', 165, 48, 0.26, true);
        this.playNoiseSlice(now + 0.16, 0.075, 'bandpass', 2900, 1400, 2.0, 0.18, 0.002);
      }
      return;
    }

    // 9. Bolt-Action Box-Mag Snipers (AWP .338, M24 SWS): deliberate 4-part bolt cycle
    if (weaponId === 'awp' || weaponId === 'm24') {
      const pitchMul = weaponId === 'awp' ? 0.88 : 1.04;
      if (stage === 'magOut') {
        this.playToneImpulse(now, 0.028, 'triangle', 1240 * pitchMul, 580 * pitchMul, 0.11);
        this.playNoiseSlice(now + 0.028, 0.1, 'bandpass', 1550 * pitchMul, 780 * pitchMul, 1.6, 0.1, 0.004);
      } else if (stage === 'magIn') {
        this.playNoiseSlice(now, 0.06, 'bandpass', 1420 * pitchMul, 1980 * pitchMul, 1.6, 0.1, 0.005);
        this.playToneImpulse(now + 0.068, 0.062, 'triangle', 195 * pitchMul, 78 * pitchMul, 0.19, true);
        this.playNoiseSlice(now + 0.07, 0.048, 'bandpass', 3050 * pitchMul, 1820 * pitchMul, 2.4, 0.14, 0.001);
      } else if (stage === 'boltRack') {
        // Lift -> pull back -> push forward -> lock down
        this.playToneImpulse(now, 0.022, 'triangle', 1480 * pitchMul, 920 * pitchMul, 0.09);
        this.playNoiseSlice(now + 0.032, 0.07, 'bandpass', 1450 * pitchMul, 2750 * pitchMul, 2.0, 0.11, 0.004);
        this.playNoiseSlice(now + 0.118, 0.065, 'bandpass', 2550 * pitchMul, 1550 * pitchMul, 2.0, 0.11, 0.004);
        this.playToneImpulse(now + 0.18, 0.062, 'triangle', 225 * pitchMul, 74 * pitchMul, 0.21, true);
        this.playNoiseSlice(now + 0.184, 0.052, 'bandpass', 3450 * pitchMul, 1780 * pitchMul, 2.3, 0.15, 0.001);
      }
      return;
    }

    // 10. MP5 SD (thompson): iconic HK Slap
    if (weaponId === 'thompson' && stage === 'boltRack') {
      this.playNoiseSlice(now, 0.032, 'bandpass', 2100, 3100, 2.0, 0.11, 0.002);
      this.playToneImpulse(now + 0.045, 0.042, 'triangle', 420, 120, 0.21, true);
      this.playNoiseSlice(now + 0.048, 0.045, 'bandpass', 4100, 2200, 2.6, 0.18, 0.001);
      return;
    }

    // 11. AR / DMR / SMG (AK-47, AN-94, Groza, M4A1/m1garand, SCAR-L, G36C, M14 EBR, MP5 SD, Mini Uzi)
    const pitchScale =
      weaponId === 'mini_uzi'
        ? 1.24
        : weaponId === 'thompson'
          ? 1.08
          : weaponId === 'm14'
            ? 0.8
            : weaponId === 'ak47' || weaponId === 'an94' || weaponId === 'groza'
              ? 0.86
              : weaponId === 'g36'
                ? 1.04
                : 0.96; // M4A1, SCAR-L
    const isAkFamily = weaponId === 'ak47' || weaponId === 'an94' || weaponId === 'groza';

    if (stage === 'magOut') {
      this.playToneImpulse(now, 0.025, 'triangle', (isAkFamily ? 1280 : 1720) * pitchScale, 590 * pitchScale, 0.1);
      this.playNoiseSlice(now + 0.032, 0.105, 'bandpass', 1680 * pitchScale, 820 * pitchScale, 1.6, 0.095, 0.005);
    } else if (stage === 'roundIn') {
      const pitchStep = Math.min(8, Math.max(0, roundIndex)) * 42;
      const baseHz = 1380 + pitchStep;
      this.playNoiseSlice(now, 0.028, 'bandpass', 2400 + pitchStep, 1650, 2.6, 0.07, 0.002);
      this.playToneImpulse(now + 0.014, 0.032, 'triangle', baseHz, baseHz * 0.48, 0.095);
    } else if (stage === 'magIn') {
      this.playNoiseSlice(now, 0.055, 'bandpass', 1550 * pitchScale, 2050 * pitchScale, 1.5, 0.09, 0.005);
      this.playToneImpulse(now + 0.068, 0.055, 'triangle', (isAkFamily ? 205 : 245) * pitchScale, 80 * pitchScale, 0.17, true);
      this.playNoiseSlice(now + 0.07, 0.046, 'bandpass', 3200 * pitchScale, 1920 * pitchScale, 2.5, 0.14, 0.001);
    } else {
      this.playNoiseSlice(now, 0.11, 'bandpass', 1720 * pitchScale, 3380 * pitchScale, 2.1, 0.105, 0.005);
      this.playToneImpulse(now + 0.145, 0.056, 'triangle', (isAkFamily ? 290 : 350) * pitchScale, 86 * pitchScale, 0.18, true);
      this.playNoiseSlice(now + 0.148, 0.048, 'bandpass', 3600 * pitchScale, 1850 * pitchScale, 2.3, 0.14, 0.001);
    }
  }

  public playImpact(isMetal: boolean, distanceMeters = 0, pos?: SpatialPos3) {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') {
      return;
    }
    if (!Number.isFinite(distanceMeters) || distanceMeters > 35) {
      return;
    }

    const now = this.ctx.currentTime;
    for (let i = this.activeImpactEndTimes.length - 1; i >= 0; i--) {
      if (this.activeImpactEndTimes[i] <= now) {
        this.activeImpactEndTimes.splice(i, 1);
      }
    }
    if (this.activeImpactEndTimes.length >= 4) {
      return;
    }
    this.activeImpactEndTimes.push(now + (isMetal ? 0.18 : 0.1));

    const buf = isMetal ? this.impactMetalBuffer : this.impactDirtBuffer;
    if (pos && this.listener && buf && distanceMeters > 1.5) {
      this.ensureSpatialPoolBuilt();
      if (this.spatialPool.length > 0) {
        const emitter = this.spatialPool[this.spatialPoolCursor];
        this.spatialPoolCursor = (this.spatialPoolCursor + 1) % this.spatialPool.length;
        emitter.setDistanceModel('inverse');
        emitter.setRefDistance(3);
        emitter.setMaxDistance(35);
        emitter.setRolloffFactor(1.5);
        emitter.position.set(pos.x, pos.y, pos.z);
        emitter.updateMatrixWorld(true);
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = 0.9 + Math.random() * 0.22;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(isMetal ? 0.65 : 0.55, now);
        src.connect(g);
        g.connect(emitter.getOutput());
        let cleaned = false;
        const teardownVoice = () => {
          if (cleaned) return;
          cleaned = true;
          src.onended = null;
          try {
            src.stop();
          } catch {
            // Ignore if already ended
          }
          src.disconnect();
          g.disconnect();
        };
        const voiceId = this.voiceLimiter.acquire(teardownVoice);
        src.onended = () => {
          this.voiceLimiter.release(voiceId);
          teardownVoice();
        };
        src.start(now);
        return;
      }
    }

    const safeDist = Math.max(0, distanceMeters);
    const volume = Math.pow(Math.max(0, 1 - safeDist / 35), 1.4);
    if (!Number.isFinite(volume) || volume <= 0.005) {
      return;
    }

    const jitter = 0.9 + Math.random() * 0.22;
    this.playPooledBuffer(
      buf,
      jitter,
      (isMetal ? 0.56 : 0.48) * volume,
      false
    );
  }

  public playTouchdownThud(speedNorm = 0.6) {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') {
      return;
    }
    const jitter = 0.92 + Math.random() * 0.16;
    const lvl = THREE_CLAMP(speedNorm, 0.25, 1.0);
    this.playPooledBuffer(this.impactDirtBuffer, jitter, 0.36 * lvl, false);
  }

  public playTargetHit(isBullseye: boolean) {
    if (
      !this.enabled ||
      !this.ctx ||
      !this.masterBus ||
      this.ctx.state !== 'running'
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    const base = isBullseye ? 1320 : 940;
    this.playToneImpulse(now, 0.24, 'sine', base, base * 0.88, 0.14);
    this.playToneImpulse(now, 0.14, 'triangle', base * 1.5, base * 1.25, 0.065);
    this.playNoiseSlice(now, 0.03, 'highpass', 3200, 1900, 1.4, 0.06, 0.001);
  }

  public playHeadshotKill() {
    if (
      !this.enabled ||
      !this.ctx ||
      !this.masterBus ||
      this.ctx.state !== 'running'
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    this.playToneImpulse(now, 0.085, 'triangle', 2280, 1620, 0.24, true);
    this.playToneImpulse(now + 0.02, 0.26, 'sine', 1760, 1480, 0.2);
    this.playToneImpulse(now + 0.045, 0.22, 'sine', 2640, 2240, 0.14);
    this.playNoiseSlice(now, 0.04, 'bandpass', 3800, 2100, 2.1, 0.14, 0.001);
  }

  public playBodyHitConfirm(isLimb = false) {
    if (
      !this.enabled ||
      !this.ctx ||
      !this.masterBus ||
      this.ctx.state !== 'running'
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    const base = isLimb ? 540 : 760;
    this.playToneImpulse(now, 0.075, 'triangle', base, base * 0.72, 0.11);
    this.playNoiseSlice(now, 0.028, 'bandpass', 1900, 950, 1.4, 0.07, 0.001);
  }

  public playPlayerHurtSound(heavy = false) {
    if (
      !this.enabled ||
      !this.ctx ||
      !this.masterBus ||
      this.ctx.state !== 'running'
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    const gainScale = heavy ? 0.28 : 0.19;
    // Crisp body-thud impact + brief low-end pulse when player takes damage
    this.playToneImpulse(now, heavy ? 0.16 : 0.11, 'sine', 135, 52, gainScale, true);
    this.playNoiseSlice(
      now,
      heavy ? 0.075 : 0.045,
      'bandpass',
      780,
      280,
      1.1,
      gainScale * 0.75,
      0.002
    );
  }

  public updateAircraftEngine(active: boolean, throttle: number, speedMs: number) {
    if (
      !this.ctx ||
      !this.engineGain ||
      !this.jetTurbineOsc ||
      !this.jetExhaustOsc ||
      !this.jetRoarFilter ||
      !this.engineFilter
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!this.enabled || !active || this.ctx.state !== 'running') {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }
    // F-16 Pratt & Whitney F100 Turbofan + Afterburner roar
    const rpmNorm = Math.min(1.25, throttle * 0.88 + (speedMs / 135) * 0.37);
    this.jetTurbineOsc.frequency.setTargetAtTime(320 + rpmNorm * 640, now, 0.08);
    this.jetExhaustOsc.frequency.setTargetAtTime(48 + rpmNorm * 64, now, 0.08);
    this.engineFilter.frequency.setTargetAtTime(420 + rpmNorm * 1150, now, 0.08);
    this.jetRoarFilter.frequency.setTargetAtTime(240 + rpmNorm * 520, now, 0.08);
    this.engineGain.gain.setTargetAtTime(0.07 + rpmNorm * 0.11, now, 0.08);
  }

  public updateJeepEngine(
    active: boolean,
    throttle: number,
    speedMs: number,
    vehicleKind: GroundVehicleKind = 'jeep'
  ) {
    if (!this.ctx || !this.jeepGain || !this.jeepOsc || !this.jeepSubOsc || !this.jeepFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!this.enabled || !active || this.ctx.state !== 'running') {
      this.jeepGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }
    const isTank = vehicleKind === 'tank';
    const maxRef = isTank ? 15 : vehicleKind === 'jeep' ? 21 : 17;
    const speedNorm = Math.min(1, Math.abs(speedMs) / maxRef);
    const driveBlend = Math.min(1, speedNorm * 0.85 + Math.abs(throttle) * 0.15);
    const engineHz = 45 + driveBlend * (140 - 45);
    const rpmNorm = Math.min(1.15, Math.abs(throttle) * 0.5 + speedNorm * 0.65);
    this.jeepOsc.frequency.setTargetAtTime(engineHz, now, 0.08);
    this.jeepSubOsc.frequency.setTargetAtTime(engineHz * 2, now, 0.08);
    if (isTank) {
      this.jeepFilter.frequency.setTargetAtTime(160 + driveBlend * 220, now, 0.08);
      this.jeepWhineOsc?.frequency.setTargetAtTime(420 + rpmNorm * 520, now, 0.09);
      this.jeepWhineGain?.gain.setTargetAtTime(0.18 + rpmNorm * 0.22, now, 0.08);
    } else {
      this.jeepFilter.frequency.setTargetAtTime(150 + driveBlend * 320, now, 0.08);
      this.jeepWhineOsc?.frequency.setTargetAtTime(1180 + rpmNorm * 1350, now, 0.12);
      this.jeepWhineGain?.gain.setTargetAtTime(Math.max(0, rpmNorm - 0.35) * 0.12, now, 0.1);
    }
    this.jeepGain.gain.setTargetAtTime(0.055 + rpmNorm * 0.085, now, 0.08);
  }

  public playJeepHorn(vehicleKind: GroundVehicleKind = 'jeep') {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.masterBus || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (vehicleKind === 'tank') {
      this.playToneImpulse(now, 0.34, 'sawtooth', 195, 188, 0.12, true);
      this.playToneImpulse(now, 0.34, 'triangle', 260, 252, 0.08, true);
    } else if (vehicleKind === 'tanker' || vehicleKind === 'cargo') {
      this.playToneImpulse(now, 0.42, 'sawtooth', 242, 236, 0.13, true);
      this.playToneImpulse(now, 0.42, 'square', 304, 298, 0.075, true);
    } else {
      this.playToneImpulse(now, 0.28, 'sawtooth', 368, 362, 0.11, true);
      this.playToneImpulse(now, 0.28, 'square', 462, 456, 0.065, true);
    }
  }

  public playTankCannonShot() {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.playPooledBuffer(
      this.tankCannonShotBuffer,
      0.96 + Math.random() * 0.08,
      1.0,
      true
    );
    this.scheduleDelayedEcho('heavy', 0.85);
  }

  public playJeepSwitchClick() {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.masterBus || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    this.playToneImpulse(now, 0.022, 'triangle', 1600, 720, 0.09);
  }

  public playAircraftMgShot() {
    this.startAutoGunfire('heavy');
  }

  public playRocketLaunch(spatialScale = 1) {
    if (!this.enabled || spatialScale <= 0.005) return;
    this.ensureContext();
    if (!this.ctx || !this.noiseBuffer || !this.softClipper || this.ctx.state !== 'running')
      return;
    const now = this.ctx.currentTime;
    // Soft ejection thump -> high-thrust rocket ignition roar
    this.playToneImpulse(now, 0.18, 'sawtooth', 240, 68, 0.24 * spatialScale, true);
    this.playNoiseSlice(
      now + 0.04,
      0.62,
      'bandpass',
      2500,
      580,
      0.72,
      0.48 * spatialScale,
      0.025,
      true
    );
  }

  public playFlareLaunch() {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.055;
      this.playToneImpulse(t, 0.07, 'triangle', 420 - i * 40, 140, 0.18, true);
      this.playNoiseSlice(t, 0.24, 'bandpass', 3400, 1200, 1.4, 0.2, 0.004);
    }
  }

  public playSmokeDeploy() {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    // Dual smoke grenade mortar pops + thick pressurized hissing cloud
    this.playToneImpulse(now, 0.09, 'sine', 210, 68, 0.24, true);
    this.playToneImpulse(now + 0.07, 0.09, 'sine', 230, 72, 0.2, true);
    this.playNoiseSlice(now + 0.04, 1.25, 'bandpass', 1800, 720, 0.75, 0.34, 0.04);
  }

  public updateRadarLockAlarm(active: boolean) {
    if (!active || !this.enabled) {
      this.rwrActive = false;
      if (this.rwrIntervalId !== null) {
        window.clearInterval(this.rwrIntervalId);
        this.rwrIntervalId = null;
      }
      return;
    }
    if (this.rwrActive && this.rwrIntervalId !== null) return;
    this.rwrActive = true;
    this.ensureContext();

    const triggerChirp = () => {
      if (!this.enabled || !this.rwrActive || !this.ctx || this.ctx.state !== 'running') {
        return;
      }
      const now = this.ctx.currentTime;
      const hi = this.rwrBeepPhase % 2 === 0 ? 1380 : 1040;
      this.rwrBeepPhase += 1;
      this.playToneImpulse(now, 0.095, 'square', hi, hi * 0.96, 0.14);
    };

    triggerChirp();
    this.rwrIntervalId = window.setInterval(triggerChirp, 210);
  }

  public playJokrLockBeep() {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.masterBus || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1180, now);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1220;
    filter.Q.value = 2.6;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterBus);
    let cleaned = false;
    const teardownVoice = () => {
      if (cleaned) return;
      cleaned = true;
      osc.onended = null;
      try {
        osc.stop();
      } catch {
        // Ignore if already ended
      }
      osc.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    const voiceId = this.voiceLimiter.acquire(teardownVoice);
    osc.onended = () => {
      this.voiceLimiter.release(voiceId);
      teardownVoice();
    };
    osc.start(now);
    osc.stop(now + 0.085);
  }

  public updateJokrLockTone(locked: boolean) {
    if (!locked || !this.enabled) {
      if (this.jokrLockGain && this.ctx) {
        try {
          this.jokrLockGain.gain.cancelScheduledValues(this.ctx.currentTime);
          this.jokrLockGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.012);
        } catch {
          // Ignore
        }
      }
      return;
    }
    this.ensureContext();
    if (!this.ctx || !this.masterBus || this.ctx.state !== 'running') return;
    if (!this.jokrLockOsc || !this.jokrLockGain) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = 1520;
      filter.type = 'bandpass';
      filter.frequency.value = 1560;
      filter.Q.value = 3.2;
      gain.gain.value = 0.0001;
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterBus);
      osc.start();
      this.jokrLockOsc = osc;
      this.jokrLockGain = gain;
    }
    this.jokrLockGain.gain.setTargetAtTime(0.095, this.ctx.currentTime, 0.015);
  }

  public updateAircraftLockTone(
    mode: 'none' | 'air_track' | 'air_lock' | 'ground_track' | 'ground_lock'
  ) {
    const resolved = !this.enabled ? 'none' : mode;
    this.aircraftTrackMode = resolved;

    if (resolved === 'none') {
      if (this.aircraftLockGain && this.ctx) {
        try {
          this.aircraftLockGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.015);
        } catch {
          // Ignore
        }
      }
      return;
    }

    this.ensureContext();
    if (!this.ctx || !this.masterBus || this.ctx.state !== 'running') {
      return;
    }

    // Single fixed persistent oscillator (zero setInterval & zero per-tick oscillator allocation)
    if (!this.aircraftLockOsc || !this.aircraftLockFilter || !this.aircraftLockGain) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = 1760;
      filter.type = 'bandpass';
      filter.frequency.value = 1780;
      filter.Q.value = 3.0;
      gain.gain.value = 0.0001;
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterBus);
      osc.start();
      this.aircraftLockOsc = osc;
      this.aircraftLockFilter = filter;
      this.aircraftLockGain = gain;
    }

    const now = this.ctx.currentTime;
    const targetHz =
      resolved === 'air_lock'
        ? 1760
        : resolved === 'ground_lock'
          ? 1140
          : resolved === 'air_track'
            ? 1420
            : 880;
    this.aircraftLockOsc.frequency.setTargetAtTime(targetHz, now, 0.015);
    this.aircraftLockFilter.frequency.setTargetAtTime(targetHz * 1.02, now, 0.015);

    if (resolved === 'air_track' || resolved === 'ground_track') {
      const periodMs = resolved === 'air_track' ? 240 : 300;
      const isPulseOn = performance.now() % periodMs < 75;
      this.aircraftLockGain.gain.setTargetAtTime(isPulseOn ? 0.068 : 0.0001, now, 0.008);
    } else {
      this.aircraftLockGain.gain.setTargetAtTime(0.088, now, 0.015);
    }
  }

  public playDroneLaunch() {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.noiseBuffer || !this.masterBus || this.ctx.state !== 'running')
      return;
    const now = this.ctx.currentTime;
    this.playToneImpulse(now, 0.22, 'sawtooth', 165, 58, 0.24);
    this.playToneImpulse(now + 0.04, 0.52, 'triangle', 220, 620, 0.14);
    this.playNoiseSlice(now, 0.32, 'bandpass', 1800, 680, 1.1, 0.28, 0.01);
  }

  public updateDroneBuzz(
    active: boolean,
    throttleNorm: number,
    isBoostOrDive = false
  ) {
    if (!active || !this.enabled) {
      if (this.droneBuzzGain && this.ctx) {
        try {
          this.droneBuzzGain.gain.cancelScheduledValues(this.ctx.currentTime);
          this.droneBuzzGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.03);
        } catch {
          // Ignore
        }
      }
      return;
    }
    this.ensureContext();
    if (!this.ctx || !this.masterBus || this.ctx.state !== 'running') return;
    if (
      !this.droneBuzzOsc ||
      !this.droneBuzzOsc2 ||
      !this.droneBuzzFilter ||
      !this.droneBuzzShaper ||
      !this.droneBuzzGain
    ) {
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const shaper = this.ctx.createWaveShaper();
      const gain = this.ctx.createGain();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 185;
      osc2.type = 'sawtooth';
      osc2.frequency.value = 374;
      filter.type = 'bandpass';
      filter.frequency.value = 950;
      filter.Q.value = 3.5;
      shaper.curve = this.createSaturationCurve(4.2);
      shaper.oversample = '2x';
      gain.gain.value = 0.0001;
      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(shaper);
      shaper.connect(gain);
      gain.connect(this.masterBus);
      osc1.start();
      osc2.start();
      this.droneBuzzOsc = osc1;
      this.droneBuzzOsc2 = osc2;
      this.droneBuzzFilter = filter;
      this.droneBuzzShaper = shaper;
      this.droneBuzzGain = gain;
    }
    const t = Math.max(0, Math.min(1, throttleNorm));
    const f1 = isBoostOrDive
      ? Math.min(520, 420 + t * 100)
      : 185 + t * 235;
    const f2 = f1 * (374 / 185);
    const filterHz = isBoostOrDive ? 1560 : 950 + t * 440;
    const now = this.ctx.currentTime;
    this.droneBuzzOsc.frequency.setTargetAtTime(f1, now, 0.04);
    this.droneBuzzOsc2.frequency.setTargetAtTime(f2, now, 0.04);
    this.droneBuzzFilter.frequency.setTargetAtTime(filterHz, now, 0.045);
    this.droneBuzzGain.gain.setTargetAtTime(
      isBoostOrDive ? 0.095 : 0.055 + t * 0.036,
      now,
      0.04
    );
  }

  public playRadioStatic() {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.noiseBuffer || !this.masterBus || this.ctx.state !== 'running')
      return;
    const now = this.ctx.currentTime;
    this.playNoiseSlice(now, 0.48, 'bandpass', 2600, 1900, 0.65, 0.24, 0.01);
  }

  public playDroneDiveWhine() {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.masterBus || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    this.playToneImpulse(now, 0.55, 'sawtooth', 420, 960, 0.09);
    this.playToneImpulse(now + 0.06, 0.45, 'triangle', 680, 1320, 0.06);
  }

  public updateAc130Turboprop(active: boolean, distanceMeters = 120) {
    const maxRange = HEAVY_EXPLOSION_AC130_MAX_DIST_M;
    if (
      !active ||
      !this.enabled ||
      !Number.isFinite(distanceMeters) ||
      distanceMeters > maxRange
    ) {
      if (this.ac130Gain && this.ctx) {
        try {
          this.ac130Gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.12);
        } catch {
          // Ignore
        }
      }
      return;
    }
    this.ensureContext();
    if (!this.ctx || !this.masterBus || this.ctx.state !== 'running') return;
    if (!this.ac130Osc || !this.ac130SubOsc || !this.ac130PropOsc || !this.ac130Filter || !this.ac130Gain) {
      const osc = this.ctx.createOscillator();
      const subOsc = this.ctx.createOscillator();
      const propOsc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = 88;
      subOsc.type = 'triangle';
      subOsc.frequency.value = 44;
      propOsc.type = 'sine';
      propOsc.frequency.value = 17.5; // 4-prop beat modulation
      const propModGain = this.ctx.createGain();
      propModGain.gain.value = 0.015;
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      filter.Q.value = 0.9;
      gain.gain.value = 0.0001;

      osc.connect(filter);
      subOsc.connect(filter);
      filter.connect(gain);
      propOsc.connect(propModGain);
      propModGain.connect(gain.gain);
      gain.connect(this.masterBus);

      osc.start();
      subOsc.start();
      propOsc.start();
      this.ac130Osc = osc;
      this.ac130SubOsc = subOsc;
      this.ac130PropOsc = propOsc;
      this.ac130Filter = filter;
      this.ac130Gain = gain;
    }
    const safeDist = Math.max(10, distanceMeters);
    const atten = Math.pow(Math.max(0, 1 - safeDist / maxRange), 1.25);
    const now = this.ctx.currentTime;
    this.ac130Filter.frequency.setTargetAtTime(220 + atten * 210, now, 0.12);
    this.ac130Gain.gain.setTargetAtTime(Math.max(0.0001, 0.085 * atten), now, 0.12);
  }

  /**
   * Continuous 55Hz GAU-12 25mm Gatling roar loop for AC-130 Gunship.
   * Reuses a single persistent OscillatorNode + filtered noise loop without
   * spawning per-shot oscillators; fades in while held and silences immediately on release.
   */
  public updateAc130GatlingLoop(active: boolean) {
    if (!active || !this.enabled) {
      this.ac130GatlingActive = false;
      if (this.ac130GatlingGain && this.ctx) {
        try {
          const now = this.ctx.currentTime;
          this.ac130GatlingGain.gain.cancelScheduledValues(now);
          this.ac130GatlingGain.gain.setTargetAtTime(0, now, 0.015);
        } catch {
          // Ignore
        }
      }
      return;
    }

    this.ensureContext();
    if (!this.ctx || !this.masterBus || this.ctx.state !== 'running') return;

    if (!this.ac130GatlingOsc || !this.ac130GatlingGain || !this.ac130GatlingFilter) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 55;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 460;
      filter.Q.value = 2.0;

      const gain = this.ctx.createGain();
      gain.gain.value = 0;

      osc.connect(filter);
      filter.connect(gain);

      if (this.noiseBuffer) {
        const noiseSrc = this.ctx.createBufferSource();
        noiseSrc.buffer = this.noiseBuffer;
        noiseSrc.loop = true;

        const noiseFilter = this.ctx.createBiquadFilter();
        noiseFilter.type = 'bandpass';
        noiseFilter.frequency.value = 540;
        noiseFilter.Q.value = 1.4;

        const noiseGain = this.ctx.createGain();
        noiseGain.gain.value = 0.24;

        noiseSrc.connect(noiseFilter);
        noiseFilter.connect(noiseGain);
        noiseGain.connect(gain);
        noiseSrc.start();

        this.ac130GatlingNoiseSrc = noiseSrc;
        this.ac130GatlingNoiseFilter = noiseFilter;
        this.ac130GatlingNoiseGain = noiseGain;
      }

      gain.connect(this.softClipper ?? this.masterBus);
      osc.start();

      this.ac130GatlingOsc = osc;
      this.ac130GatlingFilter = filter;
      this.ac130GatlingGain = gain;
    }

    const now = this.ctx.currentTime;
    this.ac130GatlingActive = true;
    this.ac130GatlingOsc.frequency.setTargetAtTime(55, now, 0.01);
    this.ac130GatlingGain.gain.cancelScheduledValues(now);
    this.ac130GatlingGain.gain.setTargetAtTime(0.32, now, 0.014);
  }

  public getAudioDebugState() {
    return {
      masterVolume: this.masterVolume,
      compressorThreshold: this.compressor?.threshold.value ?? null,
      compressorKnee: this.compressor?.knee.value ?? null,
      compressorRatio: this.compressor?.ratio.value ?? null,
      compressorAttack: this.compressor?.attack.value ?? null,
      compressorRelease: this.compressor?.release.value ?? null,
      masterOutGain: this.masterOutGain?.gain.value ?? null,
      ac130GatlingFreqHz: this.ac130GatlingOsc?.frequency.value ?? null,
      ac130GatlingActive: this.ac130GatlingActive,
      activeConcurrentVoices: this.voiceLimiter.activeCount,
      maxConcurrentVoices: MAX_CONCURRENT_VOICES,
    };
  }

  public playAc130Shot(
    weapon: '25mm' | '40mm' | '105mm',
    distanceMeters = 0,
    pos?: SpatialPos3
  ) {
    if (!this.enabled) return;
    const maxRange = HEAVY_EXPLOSION_AC130_MAX_DIST_M;
    if (!Number.isFinite(distanceMeters) || distanceMeters > maxRange) return;
    if (pos && this.listener && distanceMeters > 12) {
      const st: SpatialSoundType =
        weapon === '25mm'
          ? 'ac130_25mm'
          : weapon === '40mm'
            ? 'ac130_40mm'
            : 'ac130_105mm';
      this.playSpatialSoundAt(st, pos.x, pos.y, pos.z, 1);
      return;
    }
    // 25mm local Gatling audio uses continuous 55Hz loop (no per-shot oscillator creation)
    if (weapon === '25mm') {
      if (distanceMeters > 12 && this.ac130_25mmBuffer) {
        const safeDist = Math.max(12, distanceMeters);
        const vol = Math.pow(Math.max(0.14, 1 - safeDist / maxRange), 1.15);
        this.playPooledBuffer(
          this.ac130_25mmBuffer,
          0.97 + Math.random() * 0.06,
          0.65 * vol,
          true
        );
      }
      return;
    }

    this.ensureContext();
    if (!this.ctx || !this.noiseBuffer || !this.masterBus || this.ctx.state !== 'running')
      return;

    const now = this.ctx.currentTime;
    const isPilotInside = distanceMeters <= 12;

    if (isPilotInside) {
      // Separate heavy cannon shots for 40mm Bofors and 105mm Howitzer (1-2 voices max)
      if (weapon === '40mm') {
        this.playToneImpulse(now, 0.16, 'sine', 135, 38, 0.44, true);
        this.playNoiseSlice(now, 0.18, 'lowpass', 680, 190, 0.9, 0.34, 0.004, true);
      } else {
        this.playToneImpulse(now, 0.44, 'sine', 88, 22, 0.68, true);
        this.playNoiseSlice(now, 0.46, 'lowpass', 520, 95, 0.8, 0.54, 0.005, true);
      }
      return;
    }

    const safeDist = Math.max(12, distanceMeters);
    const vol = Math.pow(Math.max(0.14, 1 - safeDist / maxRange), 1.15);
    if (weapon === '40mm') {
      this.playToneImpulse(now, 0.18, 'triangle', 175, 42, 0.42 * vol, true);
      this.playNoiseSlice(now, 0.22, 'lowpass', 1450, 260, 1.0, 0.38 * vol, 0.003, true);
    } else {
      this.playToneImpulse(now, 0.42, 'sine', 110, 24, 0.64 * vol, true);
      this.playNoiseSlice(now, 0.55, 'lowpass', 1900, 140, 0.85, 0.58 * vol, 0.003, true);
    }
  }

  public playAc130Hitmarker() {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.masterBus || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    this.playToneImpulse(now, 0.045, 'triangle', 1850, 2450, 0.14);
    this.playToneImpulse(now + 0.025, 0.045, 'sine', 2200, 1600, 0.1);
  }

  public playAc130ShellWhistle(
    distanceMeters = 18,
    weapon: '25mm' | '40mm' | '105mm' = '105mm'
  ) {
    if (!this.enabled || weapon === '25mm') return;
    if (!Number.isFinite(distanceMeters) || distanceMeters > 62) return;
    this.ensureContext();
    if (!this.ctx || !this.noiseBuffer || !this.masterBus || this.ctx.state !== 'running')
      return;
    const vol = Math.pow(Math.max(0.08, 1 - distanceMeters / 62), 1.15);
    const now = this.ctx.currentTime;
    if (weapon === '105mm') {
      this.playToneImpulse(now, 0.45, 'sine', 1180, 320, 0.18 * vol);
      this.playNoiseSlice(now, 0.42, 'bandpass', 1400, 420, 3.2, 0.16 * vol, 0.02);
    } else {
      this.playToneImpulse(now, 0.28, 'sine', 1450, 540, 0.11 * vol);
      this.playNoiseSlice(now, 0.26, 'bandpass', 1750, 650, 2.8, 0.1 * vol, 0.015);
    }
  }

  public playAc130Overheat() {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.noiseBuffer || !this.masterBus || this.ctx.state !== 'running')
      return;
    const now = this.ctx.currentTime;
    this.playNoiseSlice(now, 0.36, 'highpass', 2400, 1100, 1.4, 0.16, 0.01);
    this.playToneImpulse(now, 0.12, 'sawtooth', 980, 640, 0.1);
  }

  public playAc130ReloadComplete() {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.masterBus || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    this.playToneImpulse(now, 0.06, 'triangle', 520, 780, 0.12);
    this.playToneImpulse(now + 0.055, 0.07, 'sine', 960, 1080, 0.09);
  }

  public playExplosion(distanceMeters = 0, scale = 1, pos?: SpatialPos3) {
    if (pos && this.listener && distanceMeters > 6) {
      this.playSpatialSoundAt(
        scale > 1.8 ? 'explosion_heavy' : 'explosion',
        pos.x,
        pos.y,
        pos.z,
        Math.min(1.4, 0.8 + scale * 0.14)
      );
      return;
    }
    const maxHearDist = HEAVY_EXPLOSION_AC130_MAX_DIST_M;
    if (!Number.isFinite(distanceMeters) || distanceMeters > maxHearDist) return;
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.noiseBuffer || !this.softClipper || this.ctx.state !== 'running')
      return;

    const safeDist = Math.max(0, distanceMeters);
    const volume = Math.pow(Math.max(0, 1 - safeDist / maxHearDist), 1.35);
    if (!Number.isFinite(volume) || volume <= 0.005) return;

    const now = this.ctx.currentTime;
    for (let i = this.activeExplosionEndTimes.length - 1; i >= 0; i--) {
      if (this.activeExplosionEndTimes[i] <= now) {
        this.activeExplosionEndTimes.splice(i, 1);
      }
    }
    if (this.activeExplosionEndTimes.length >= 3) {
      return;
    }
    const durScale = Math.min(1.6, Math.max(0.75, scale * 0.45 + 0.55));
    this.activeExplosionEndTimes.push(now + 0.65 * durScale);

    const gainScale = Math.min(1.25, 0.72 + scale * 0.16) * volume;
    this.playToneImpulse(now, 0.52 * durScale, 'sine', 92, 18, 0.74 * gainScale, true);
    this.playToneImpulse(now, 0.34 * durScale, 'triangle', 142, 28, 0.46 * gainScale, true);
    this.playNoiseSlice(
      now,
      0.95 * durScale,
      'lowpass',
      2100,
      120,
      0.8,
      0.72 * gainScale,
      0.004,
      true
    );
  }

  public playGearToggle() {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    this.playToneImpulse(now, 0.28, 'sawtooth', 180, 260, 0.08);
    this.playNoiseSlice(now + 0.04, 0.24, 'bandpass', 1200, 780, 1.8, 0.09, 0.02);
  }

  public playParachuteDeploy() {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    this.playNoiseSlice(now, 0.34, 'bandpass', 1800, 480, 0.9, 0.24, 0.01);
    this.playToneImpulse(now, 0.12, 'triangle', 220, 72, 0.14);
  }

  public playBulletWhizBy(distanceMeters = 1.2) {
    if (!this.enabled) return;
    if (!Number.isFinite(distanceMeters) || distanceMeters < 0.35 || distanceMeters > 3.5) {
      return;
    }
    const perfNow = performance.now();
    if (perfNow - this.lastWhizPlayedMs < 85) return;

    this.ensureContext();
    if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    if (!Number.isFinite(now)) return;
    for (let i = this.activeWhizEndTimes.length - 1; i >= 0; i--) {
      if (this.activeWhizEndTimes[i] <= now) {
        this.activeWhizEndTimes.splice(i, 1);
      }
    }
    if (this.activeWhizEndTimes.length >= 3) return;

    this.lastWhizPlayedMs = perfNow;
    this.activeWhizEndTimes.push(now + 0.18);

    const clamped = Math.min(2.5, Math.max(0.4, distanceMeters));
    const closeness = 1 - (clamped - 0.4) / (2.5 - 0.4);
    const vol = 0.22 + closeness * 0.48;
    const jitter = 0.9 + Math.random() * 0.22;

    this.playNoiseSlice(
      now,
      0.065,
      'bandpass',
      4100 * jitter,
      820,
      2.6,
      0.54 * vol,
      0.0015,
      true
    );
    this.playToneImpulse(now, 0.14, 'sawtooth', 2650 * jitter, 320 * jitter, 0.24 * vol);
    this.playNoiseSlice(
      now + 0.012,
      0.14,
      'bandpass',
      1750 * jitter,
      390,
      3.0,
      0.32 * vol,
      0.005
    );
  }

  public updateLowHealthHeartbeat(active: boolean, severity01 = 0.5) {
    this.lowHpSeverity = Math.max(0, Math.min(1, severity01));
    if (!active || !this.enabled) {
      this.lowHpHeartbeatActive = false;
      if (this.lowHpHeartbeatIntervalId !== null) {
        window.clearInterval(this.lowHpHeartbeatIntervalId);
        this.lowHpHeartbeatIntervalId = null;
      }
      return;
    }
    if (this.lowHpHeartbeatActive && this.lowHpHeartbeatIntervalId !== null) {
      return;
    }
    this.lowHpHeartbeatActive = true;
    this.ensureContext();

    const triggerBeat = () => {
      if (
        !this.enabled ||
        !this.lowHpHeartbeatActive ||
        !this.ctx ||
        this.ctx.state !== 'running'
      ) {
        return;
      }
      const now = this.ctx.currentTime;
      const g = 0.14 + this.lowHpSeverity * 0.11;
      // Warm "lub-dub" low-frequency heartbeat
      this.playToneImpulse(now, 0.11, 'sine', 60, 36, g, false);
      this.playToneImpulse(now + 0.165, 0.125, 'sine', 52, 31, g * 0.78, false);
    };

    triggerBeat();
    this.lowHpHeartbeatIntervalId = window.setInterval(triggerBeat, 760);
  }

  public pauseAllLoops() {
    this.stopFootsteps();
    this.stopAutoGunfire(undefined, false);
    this.updateAc130GatlingLoop(false);
    this.updateAircraftEngine(false, 0, 0);
    this.updateJeepEngine(false, 0, 0, 'jeep');
    this.updateDroneBuzz(false, 0);
    this.updateAc130Turboprop(false, 0);
    this.silenceAllEntitySpatialLoops();
    this.updateRadarLockAlarm(false);
    this.updateJokrLockTone(false);
    this.updateAircraftLockTone('none');
    this.updateLowHealthHeartbeat(false);
  }

  public playWaveStart(wave: number) {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.masterBus || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const root = wave >= 5 ? 523.25 : 440;
    this.playToneImpulse(now, 0.14, 'triangle', root, root, 0.11);
    this.playToneImpulse(now + 0.09, 0.16, 'triangle', root * 1.25, root * 1.25, 0.12);
    this.playToneImpulse(now + 0.18, 0.24, 'sine', root * 1.5, root * 1.5, 0.14);
  }

  public playSniperLockWarning() {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.masterBus || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    this.playToneImpulse(now, 0.09, 'sawtooth', 1480, 1820, 0.065);
    this.playToneImpulse(now + 0.11, 0.09, 'sine', 1920, 1740, 0.06);
  }

  public playSupplyPickup(kind: 'medkit' | 'ammo') {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.masterBus || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (kind === 'medkit') {
      this.playToneImpulse(now, 0.12, 'sine', 587.3, 659.25, 0.12);
      this.playToneImpulse(now + 0.08, 0.18, 'sine', 783.99, 987.77, 0.14);
    } else {
      this.playToneImpulse(now, 0.09, 'triangle', 493.88, 587.33, 0.12);
      this.playToneImpulse(now + 0.07, 0.12, 'triangle', 740.0, 880.0, 0.12);
      if (this.noiseBuffer) {
        this.playNoiseSlice(now + 0.02, 0.04, 'bandpass', 2600, 1900, 2.2, 0.07, 0.002);
      }
    }
  }

  public playVictoryCue() {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.masterBus || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this.playToneImpulse(now + idx * 0.09, 0.28, 'triangle', f, f * 1.01, 0.14);
    });
  }

  public playDefeatCue() {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.masterBus || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    this.playToneImpulse(now, 0.28, 'sawtooth', 261.6, 220.0, 0.11);
    this.playToneImpulse(now + 0.22, 0.42, 'sawtooth', 196.0, 146.8, 0.12);
  }

  public dispose() {
    this.stopFootsteps();
    this.stopAllGunfire();
    this.updateAc130GatlingLoop(false);
    this.voiceLimiter.clearAll();
    this.updateRadarLockAlarm(false);
    this.updateAircraftLockTone('none');
    this.updateLowHealthHeartbeat(false);
    this.groundVehicleLoops.forEach((loop) => this.disposeEntityLoop(loop));
    this.groundVehicleLoops.clear();
    this.aircraftLoops.forEach((loop) => this.disposeEntityLoop(loop));
    this.aircraftLoops.clear();
    this.droneLoops.forEach((loop) => this.disposeEntityLoop(loop));
    this.droneLoops.clear();
    if (this.ac130Loop) {
      this.disposeEntityLoop(this.ac130Loop);
      this.ac130Loop = null;
    }
    this.spatialPool.forEach((e) => e.removeFromParent());
    this.spatialPool = [];
    this.spatialGroup?.removeFromParent();
    this.spatialGroup = null;
    if (this.footstepFilter) {
      this.footstepFilter.disconnect();
      this.footstepFilter = null;
    }
    if (this.footstepGain) {
      this.footstepGain.disconnect();
      this.footstepGain = null;
    }
    if (this.echoSendGain) {
      this.echoSendGain.disconnect();
      this.echoSendGain = null;
    }
    if (this.echoDelay) {
      this.echoDelay.disconnect();
      this.echoDelay = null;
    }
    if (this.echoLowpass) {
      this.echoLowpass.disconnect();
      this.echoLowpass = null;
    }
    if (this.echoFeedbackGain) {
      this.echoFeedbackGain.disconnect();
      this.echoFeedbackGain = null;
    }
    if (this.echoOutGain) {
      this.echoOutGain.disconnect();
      this.echoOutGain = null;
    }
    if (this.softClipper) {
      this.softClipper.disconnect();
      this.softClipper = null;
    }
    if (this.listener && this.ctx) {
      try {
        const listenerInput = this.listener.getInput();
        listenerInput.disconnect();
        listenerInput.connect(this.ctx.destination);
      } catch {
        // Ignore
      }
    }
    if (this.compressor) {
      this.compressor.disconnect();
      this.compressor = null;
    }
    if (this.masterOutGain) {
      this.masterOutGain.disconnect();
      this.masterOutGain = null;
    }
    if (this.masterBus) {
      this.masterBus.disconnect();
      this.masterBus = null;
    }
    if (this.jetRoarNoiseSrc) {
      try {
        this.jetRoarNoiseSrc.stop();
      } catch {
        // Ignore
      }
      this.jetRoarNoiseSrc.disconnect();
      this.jetRoarNoiseSrc = null;
    }
    if (this.jetRoarFilter) {
      this.jetRoarFilter.disconnect();
      this.jetRoarFilter = null;
    }
    if (this.ac130GatlingNoiseSrc) {
      try {
        this.ac130GatlingNoiseSrc.stop();
      } catch {
        // Ignore
      }
      this.ac130GatlingNoiseSrc.disconnect();
      this.ac130GatlingNoiseSrc = null;
    }
    if (this.ac130GatlingNoiseFilter) {
      this.ac130GatlingNoiseFilter.disconnect();
      this.ac130GatlingNoiseFilter = null;
    }
    if (this.ac130GatlingNoiseGain) {
      this.ac130GatlingNoiseGain.disconnect();
      this.ac130GatlingNoiseGain = null;
    }
    for (const osc of [
      this.jetTurbineOsc,
      this.jetExhaustOsc,
      this.jeepOsc,
      this.jeepSubOsc,
      this.jeepWhineOsc,
      this.jokrLockOsc,
      this.droneBuzzOsc,
      this.droneBuzzOsc2,
      this.aircraftLockOsc,
      this.ac130Osc,
      this.ac130SubOsc,
      this.ac130PropOsc,
      this.ac130GatlingOsc,
    ]) {
      if (osc) {
        try {
          osc.stop();
        } catch {
          // Ignore
        }
        osc.disconnect();
      }
    }
    this.jeepWhineGain?.disconnect();
    this.jeepWhineGain = null;
    this.jetTurbineOsc = null;
    this.jetExhaustOsc = null;
    this.jeepOsc = null;
    this.jeepSubOsc = null;
    this.jeepWhineOsc = null;
    this.jokrLockOsc = null;
    this.droneBuzzOsc = null;
    this.droneBuzzOsc2 = null;
    this.aircraftLockOsc = null;
    this.ac130Osc = null;
    this.ac130SubOsc = null;
    this.ac130PropOsc = null;
    this.ac130GatlingOsc = null;
    if (this.ac130GatlingFilter) {
      this.ac130GatlingFilter.disconnect();
      this.ac130GatlingFilter = null;
    }
    if (this.ac130GatlingGain) {
      this.ac130GatlingGain.disconnect();
      this.ac130GatlingGain = null;
    }
    if (this.ac130Filter) {
      this.ac130Filter.disconnect();
      this.ac130Filter = null;
    }
    if (this.ac130Gain) {
      this.ac130Gain.disconnect();
      this.ac130Gain = null;
    }
    if (this.jokrLockGain) {
      this.jokrLockGain.disconnect();
      this.jokrLockGain = null;
    }
    if (this.droneBuzzFilter) {
      this.droneBuzzFilter.disconnect();
      this.droneBuzzFilter = null;
    }
    if (this.droneBuzzShaper) {
      this.droneBuzzShaper.disconnect();
      this.droneBuzzShaper = null;
    }
    if (this.droneBuzzGain) {
      this.droneBuzzGain.disconnect();
      this.droneBuzzGain = null;
    }
    if (this.aircraftLockFilter) {
      this.aircraftLockFilter.disconnect();
      this.aircraftLockFilter = null;
    }
    if (this.aircraftLockGain) {
      this.aircraftLockGain.disconnect();
      this.aircraftLockGain = null;
    }
    this.activeImpactEndTimes = [];
    this.activeExplosionEndTimes = [];
    this.activeWhizEndTimes = [];
    if (this.ctx) {
      if (!this.listener) {
        void this.ctx.close();
      }
      this.ctx = null;
      this.graphBuilt = false;
      this.noiseBuffer = null;
      this.footstepSandBuffer = null;
      this.footstepAsphaltBuffer = null;
      this.footstepConcreteBuffer = null;
      this.footstepWaterBuffer = null;
      this.mp5ShotBuffer = null;
      this.m4a1ShotBuffer = null;
      this.m249ShotBuffer = null;
      this.barrettShotBuffer = null;
      this.pistolShotBuffer = null;
      this.shotgunShotBuffer = null;
      this.vulcanShotBuffer = null;
      this.tankCannonShotBuffer = null;
      this.explosionBuffer = null;
      this.rocketLaunchBuffer = null;
      this.ac130_25mmBuffer = null;
      this.ac130_40mmBuffer = null;
      this.ac130_105mmBuffer = null;
      this.flareBuffer = null;
      this.smokeBuffer = null;
      this.droneLaunchBuffer = null;
      this.impactMetalBuffer = null;
      this.impactDirtBuffer = null;
      this.engineFilter = null;
      this.engineGain = null;
      this.jeepFilter = null;
      this.jeepGain = null;
      this.cachedAudioBuffers.clear();
      this.cachedAudioLoading.clear();
    }
  }
}

function THREE_CLAMP(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
