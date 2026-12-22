import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Car,
  CloudFog,
  Crosshair,
  Eye,
  Lightbulb,
  LogOut,
  SwitchCamera,
  Volume2,
} from 'lucide-react';
import { JeepHudSnapshot, PlayerControlsBridge } from '../types/controls';
import {
  makeMultiTouchTapProps,
  safeSetPointerCapture,
} from '../utils/multiTouch';
import {
  ControlLayoutConfig,
  DEFAULT_CONTROL_LAYOUT,
  getControlFixedStyle,
} from '../utils/controlLayout';
import { useViewportSize } from '../utils/useViewportSize';

interface JeepHudOverlayProps {
  hud: JeepHudSnapshot;
  controlsRef: React.MutableRefObject<PlayerControlsBridge>;
  onEnterOrExit: () => void;
  onSwitchCamera: () => void;
  onToggleLights: () => void;
  onHorn: () => void;
  onDeploySmoke: () => void;
  onToggleThermal?: () => void;
  onLaunchDroneFromTruck?: () => void;
  droneTruckCooldownLeft?: number;
  layout?: ControlLayoutConfig['vehicle'];
}

const GlassVehicleBtn: React.FC<{
  children: React.ReactNode;
  active?: boolean;
  circular?: boolean;
  style?: React.CSSProperties;
  className?: string;
}> = ({ children, active = false, circular = true, style, className = '' }) => (
  <div
    style={{
      background: active
        ? 'rgba(180, 115, 22, 0.82)'
        : 'rgba(15, 23, 42, 0.76)',
      border: active
        ? '1.5px solid rgba(251, 191, 36, 0.9)'
        : '1.5px solid rgba(255, 255, 255, 0.26)',
      borderRadius: circular ? '9999px' : '18px',
      ...style,
    }}
    className={`relative flex items-center justify-center shadow-[0_6px_16px_rgba(0,0,0,0.48)] ${className}`}
  >
    {children}
  </div>
);

export const JeepHudOverlay: React.FC<JeepHudOverlayProps> = ({
  hud,
  controlsRef,
  onEnterOrExit,
  onSwitchCamera,
  onToggleLights,
  onHorn,
  onDeploySmoke,
  onToggleThermal,
  onLaunchDroneFromTruck,
  droneTruckCooldownLeft = 0,
  layout = DEFAULT_CONTROL_LAYOUT.vehicle,
}) => {
  const viewport = useViewportSize();
  const leftSteerPointerIdRef = useRef<number | null>(null);
  const rightSteerPointerIdRef = useRef<number | null>(null);
  const mgPointerIdRef = useRef<number | null>(null);
  const brakePointerIdRef = useRef<number | null>(null);
  const throttlePointerIdRef = useRef<number | null>(null);
  const lastTouchAtRef = useRef<number>(0);
  const [leftSteerActive, setLeftSteerActive] = useState(false);
  const [rightSteerActive, setRightSteerActive] = useState(false);

  const hasLiveCapture = (el: HTMLElement, id: number | null): boolean => {
    if (id === null) return false;
    try {
      return el.hasPointerCapture(id);
    } catch {
      return false;
    }
  };

  const syncSteerInput = (nextLeft: boolean, nextRight: boolean) => {
    setLeftSteerActive(nextLeft);
    setRightSteerActive(nextRight);
    controlsRef.current.jeepSteer = (nextRight ? 1 : 0) - (nextLeft ? 1 : 0);
  };

  // On-foot prompt when standing beside any drivable Ground Vehicle
  if (!hud.active) {
    if (hud.nearJeepIndex === null) return null;
    const enterPrompt =
      hud.nearVehicleKind === 'tank'
        ? 'قيادة دبابة Abrams M1A2'
        : hud.nearVehicleKind === 'drone_truck'
          ? 'قيادة شاحنة إطلاق المسيرات'
          : hud.nearVehicleKind === 'tanker'
            ? 'قيادة شاحنة الوقود التكتيكية'
            : hud.nearVehicleKind === 'cargo'
              ? 'قيادة شاحنة الإمداد التكتيكية'
              : 'ركوب مدرعة Humvee';
    return (
      <div className="pointer-events-none fixed inset-0 z-20">
        <div className="pointer-events-auto absolute bottom-3 sm:bottom-24 left-1/2 -translate-x-1/2">
          <button
            type="button"
            dir="rtl"
            {...makeMultiTouchTapProps(onEnterOrExit, lastTouchAtRef)}
            className="flex items-center gap-2.5 px-5 py-2.5 rounded-xl bg-gradient-to-b from-slate-700 via-slate-800 to-slate-950 border-2 border-amber-400 text-slate-50 font-bold text-sm sm:text-base shadow-[0_8px_22px_rgba(0,0,0,0.75)] hover:brightness-115 active:scale-95 transition-transform touch-none select-none cursor-pointer"
          >
            <Car className="w-5 h-5 text-amber-400 shrink-0" />
            <span className="whitespace-nowrap">{enterPrompt}</span>
          </button>
        </div>
      </div>
    );
  }

  // Radar scaling: 200m radius mapped to 44 SVG units
  const radarScale = 44 / 200;
  const clampRadar = (v: number) => Math.max(-40, Math.min(40, v));
  const jeepRadarX = clampRadar(hud.jeepX * radarScale);
  const jeepRadarY = clampRadar(hud.jeepZ * radarScale);
  const campHalfRadar = 80 * radarScale;
  const runwayXRadar = -48 * radarScale;

  const isSameControlPos = (
    a: ControlLayoutConfig['vehicle']['accelerate'],
    b: ControlLayoutConfig['vehicle']['accelerate']
  ) =>
    Math.abs(a.xPct - b.xPct) <= 0.25 &&
    Math.abs(a.yPct - b.yPct) <= 0.25 &&
    Math.abs(a.scale - b.scale) <= 0.02;

  const isDefaultVehicleLayout =
    isSameControlPos(layout.radar, DEFAULT_CONTROL_LAYOUT.vehicle.radar) &&
    isSameControlPos(layout.horn, DEFAULT_CONTROL_LAYOUT.vehicle.horn) &&
    isSameControlPos(layout.lights, DEFAULT_CONTROL_LAYOUT.vehicle.lights) &&
    isSameControlPos(layout.steerPad, DEFAULT_CONTROL_LAYOUT.vehicle.steerPad) &&
    isSameControlPos(layout.switchCam, DEFAULT_CONTROL_LAYOUT.vehicle.switchCam) &&
    isSameControlPos(layout.exitVehicle, DEFAULT_CONTROL_LAYOUT.vehicle.exitVehicle) &&
    isSameControlPos(layout.smoke, DEFAULT_CONTROL_LAYOUT.vehicle.smoke) &&
    isSameControlPos(layout.fireWeapon, DEFAULT_CONTROL_LAYOUT.vehicle.fireWeapon) &&
    isSameControlPos(layout.brake, DEFAULT_CONTROL_LAYOUT.vehicle.brake) &&
    isSameControlPos(layout.accelerate, DEFAULT_CONTROL_LAYOUT.vehicle.accelerate);

  const isDefaultRightCluster =
    isSameControlPos(layout.accelerate, DEFAULT_CONTROL_LAYOUT.vehicle.accelerate) &&
    isSameControlPos(layout.brake, DEFAULT_CONTROL_LAYOUT.vehicle.brake) &&
    isSameControlPos(layout.fireWeapon, DEFAULT_CONTROL_LAYOUT.vehicle.fireWeapon) &&
    isSameControlPos(layout.smoke, DEFAULT_CONTROL_LAYOUT.vehicle.smoke);

  const vehicleTopUtilitySize = {
    width: 'clamp(42px, 10.6vh, 50px)',
    height: 'clamp(42px, 10.6vh, 50px)',
  };
  const vehicleMidActionSize = {
    width: 'clamp(44px, 11vh, 52px)',
    height: 'clamp(44px, 11vh, 52px)',
  };

  const renderSwitchCamButton = (docked: boolean) => (
    <button
      type="button"
      style={
        docked
          ? { opacity: layout.switchCam.opacity }
          : getControlFixedStyle(layout.switchCam, { tab: 'vehicle', id: 'switchCam', viewport })
      }
      {...makeMultiTouchTapProps(onSwitchCamera, lastTouchAtRef)}
      aria-label="Switch Camera"
      className="pointer-events-auto flex flex-col items-center gap-0.5 hover:brightness-110 active:scale-95 transition-transform touch-none select-none cursor-pointer"
    >
      <GlassVehicleBtn style={vehicleTopUtilitySize}>
        <SwitchCamera className="w-5 h-5 text-[#f7f4e6]" />
      </GlassVehicleBtn>
      <span className="hud-btn-label font-bold tracking-wide text-[#f6f2df] drop-shadow-[0_1px_2px_rgba(0,0,0,1)] whitespace-nowrap">
        CAMERA
      </span>
    </button>
  );

  const renderExitVehicleButton = (docked: boolean) => (
    <button
      type="button"
      style={
        docked
          ? { opacity: layout.exitVehicle.opacity }
          : getControlFixedStyle(layout.exitVehicle, { tab: 'vehicle', id: 'exitVehicle', viewport })
      }
      {...makeMultiTouchTapProps(onEnterOrExit, lastTouchAtRef)}
      aria-label="Exit Vehicle"
      className="pointer-events-auto flex flex-col items-center gap-0.5 hover:brightness-110 active:scale-95 transition-transform touch-none select-none cursor-pointer"
    >
      <GlassVehicleBtn style={vehicleTopUtilitySize}>
        <LogOut className="w-5 h-5 text-[#ffe8b5]" />
      </GlassVehicleBtn>
      <span className="hud-btn-label font-bold tracking-wide text-[#f6f2df] drop-shadow-[0_1px_2px_rgba(0,0,0,1)] whitespace-nowrap">
        EXIT
      </span>
    </button>
  );

  const renderSmokeButton = (docked: boolean) => (
    <button
      type="button"
      style={
        docked
          ? { opacity: layout.smoke.opacity }
          : getControlFixedStyle(layout.smoke, { tab: 'vehicle', id: 'smoke', viewport })
      }
      {...makeMultiTouchTapProps(onDeploySmoke, lastTouchAtRef)}
      disabled={!hud.smokeReady && !hud.smokeActive}
      aria-label="دخان دفاعي SMOKE"
      className="pointer-events-auto flex flex-col items-center gap-0.5 disabled:opacity-50 hover:brightness-110 active:scale-95 transition-transform touch-none select-none cursor-pointer"
    >
      <GlassVehicleBtn
        active={hud.smokeActive || (hud.missileLockWarning && hud.smokeReady)}
        style={vehicleMidActionSize}
      >
        <CloudFog
          className={`w-5 h-5 ${
            hud.smokeActive
              ? 'text-cyan-200'
              : hud.smokeReady
                ? 'text-[#e2e8f0]'
                : 'text-slate-400'
          }`}
        />
      </GlassVehicleBtn>
      <span className="hud-btn-label font-mono font-semibold text-cyan-200 drop-shadow-[0_1px_2px_rgba(0,0,0,1)] whitespace-nowrap tabular-nums">
        {hud.smokeActive ? 'ACTIVE' : hud.smokeReady ? 'SMOKE' : `${hud.smokeCooldownLeft}s`}
      </span>
    </button>
  );

  const renderFireWeaponButton = (docked: boolean) =>
    hud.canFire ? (
      <button
        type="button"
        style={
          docked
            ? { opacity: layout.fireWeapon.opacity }
            : getControlFixedStyle(layout.fireWeapon, { tab: 'vehicle', id: 'fireWeapon', viewport })
        }
        onPointerDown={(e) => {
          e.stopPropagation();
          if (hasLiveCapture(e.currentTarget, mgPointerIdRef.current)) return;
          mgPointerIdRef.current = e.pointerId;
          safeSetPointerCapture(e.currentTarget, e.pointerId);
          controlsRef.current.jeepFireMg = true;
        }}
        onPointerUp={(e) => {
          if (mgPointerIdRef.current !== e.pointerId) return;
          e.stopPropagation();
          mgPointerIdRef.current = null;
          controlsRef.current.jeepFireMg = false;
        }}
        onPointerCancel={(e) => {
          if (mgPointerIdRef.current !== e.pointerId) return;
          mgPointerIdRef.current = null;
          controlsRef.current.jeepFireMg = false;
        }}
        onLostPointerCapture={(e) => {
          if (mgPointerIdRef.current !== e.pointerId) return;
          mgPointerIdRef.current = null;
          controlsRef.current.jeepFireMg = false;
        }}
        onContextMenu={(e) => e.preventDefault()}
        aria-label={hud.weaponLabel}
        className="pointer-events-auto flex flex-col items-center gap-0.5 hover:brightness-110 active:scale-95 transition-transform touch-none select-none cursor-pointer"
      >
        <GlassVehicleBtn style={vehicleMidActionSize}>
          <Crosshair className="w-5 h-5 text-[#ffd7b8]" />
        </GlassVehicleBtn>
        <span className="hud-btn-label font-bold tracking-wide text-[#f6f2df] drop-shadow-[0_1px_2px_rgba(0,0,0,1)] whitespace-nowrap">
          {hud.weaponLabel}
        </span>
      </button>
    ) : docked ? (
      <div style={vehicleMidActionSize} className="pointer-events-none" aria-hidden="true" />
    ) : null;

  const renderBrakeButton = (docked: boolean) => (
    <div
      style={
        docked
          ? { opacity: layout.brake.opacity }
          : getControlFixedStyle(layout.brake, { tab: 'vehicle', id: 'brake', viewport })
      }
      className="pointer-events-auto flex flex-col items-center gap-0.5"
    >
      <button
        type="button"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (hasLiveCapture(e.currentTarget, brakePointerIdRef.current)) return;
          brakePointerIdRef.current = e.pointerId;
          safeSetPointerCapture(e.currentTarget, e.pointerId);
          controlsRef.current.jeepBrake = 1;
        }}
        onPointerUp={(e) => {
          if (brakePointerIdRef.current !== e.pointerId) return;
          e.stopPropagation();
          brakePointerIdRef.current = null;
          controlsRef.current.jeepBrake = 0;
        }}
        onPointerCancel={(e) => {
          if (brakePointerIdRef.current !== e.pointerId) return;
          brakePointerIdRef.current = null;
          controlsRef.current.jeepBrake = 0;
        }}
        onLostPointerCapture={(e) => {
          if (brakePointerIdRef.current !== e.pointerId) return;
          brakePointerIdRef.current = null;
          controlsRef.current.jeepBrake = 0;
        }}
        onContextMenu={(e) => e.preventDefault()}
        aria-label="Brake and Reverse Pedal"
        className="hover:brightness-110 active:scale-95 transition-transform touch-none select-none cursor-pointer"
      >
        <GlassVehicleBtn
          style={{
            width: 'clamp(48px, 12vh, 58px)',
            height: 'clamp(48px, 12vh, 58px)',
          }}
        >
          <svg
            viewBox="0 0 40 28"
            className="w-7 h-5 fill-none stroke-[#f7f4e6]"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M5 20 L35 20 L33 24 L7 24 Z" fill="#f7f4e6" />
            <path d="M12 19 L27 9 L31 13 L17 19" />
          </svg>
        </GlassVehicleBtn>
      </button>
      <span className="hud-btn-label font-bold tracking-wide text-[#f6f2df] drop-shadow-[0_1px_2px_rgba(0,0,0,1)] whitespace-nowrap">
        BRAKE
      </span>
    </div>
  );

  const renderAccelerateButton = (docked: boolean) => (
    <div
      style={
        docked
          ? { opacity: layout.accelerate.opacity }
          : getControlFixedStyle(layout.accelerate, { tab: 'vehicle', id: 'accelerate', viewport })
      }
      className="pointer-events-auto flex flex-col items-center gap-0.5"
    >
      <button
        type="button"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (hasLiveCapture(e.currentTarget, throttlePointerIdRef.current)) return;
          throttlePointerIdRef.current = e.pointerId;
          safeSetPointerCapture(e.currentTarget, e.pointerId);
          controlsRef.current.jeepThrottle = 1;
        }}
        onPointerUp={(e) => {
          if (throttlePointerIdRef.current !== e.pointerId) return;
          e.stopPropagation();
          throttlePointerIdRef.current = null;
          controlsRef.current.jeepThrottle = 0;
        }}
        onPointerCancel={(e) => {
          if (throttlePointerIdRef.current !== e.pointerId) return;
          throttlePointerIdRef.current = null;
          controlsRef.current.jeepThrottle = 0;
        }}
        onLostPointerCapture={(e) => {
          if (throttlePointerIdRef.current !== e.pointerId) return;
          throttlePointerIdRef.current = null;
          controlsRef.current.jeepThrottle = 0;
        }}
        onContextMenu={(e) => e.preventDefault()}
        aria-label="Accelerate Gas Pedal"
        className="hover:brightness-110 active:scale-95 transition-transform touch-none select-none cursor-pointer"
      >
        <GlassVehicleBtn
          circular={false}
          style={{
            width: 'clamp(50px, 12.6vh, 62px)',
            height: 'clamp(60px, 15vh, 76px)',
            borderRadius: '9999px',
          }}
        >
          <svg
            viewBox="0 0 34 46"
            className="w-6 h-8 fill-none stroke-[#f7f4e6]"
            strokeWidth="2.2"
            aria-hidden="true"
          >
            <rect x="8" y="5" width="18" height="36" rx="3" fill="rgba(247,244,230,0.16)" />
            <circle cx="13" cy="13" r="1.7" fill="#f7f4e6" />
            <circle cx="21" cy="13" r="1.7" fill="#f7f4e6" />
            <circle cx="13" cy="22" r="1.7" fill="#f7f4e6" />
            <circle cx="21" cy="22" r="1.7" fill="#f7f4e6" />
            <circle cx="13" cy="31" r="1.7" fill="#f7f4e6" />
            <circle cx="21" cy="31" r="1.7" fill="#f7f4e6" />
          </svg>
        </GlassVehicleBtn>
      </button>
      <span className="hud-btn-label font-bold tracking-wide text-[#f6f2df] drop-shadow-[0_1px_2px_rgba(0,0,0,1)] whitespace-nowrap">
        GAS
      </span>
    </div>
  );

  const renderRadarCard = (docked: boolean) => (
    <div
      style={
        docked
          ? {
              position: 'fixed',
              top: 'max(16px, var(--sat))',
              left: 'max(16px, var(--sal))',
              opacity: layout.radar.opacity,
            }
          : getControlFixedStyle(layout.radar, { tab: 'vehicle', id: 'radar', viewport })
      }
      className="pointer-events-auto flex flex-col items-center gap-0.5"
    >
      <div className="relative w-[56px] h-[56px] sm:w-[64px] sm:h-[64px] rounded-full bg-[#0f172a]/90 border-2 border-slate-400/80 shadow-[0_4px_14px_rgba(0,0,0,0.88)] flex items-center justify-center ring-1 ring-slate-900">
        <svg viewBox="-50 -50 100 100" className="w-full h-full rounded-full">
          <defs>
            <radialGradient id="jeepRadarBg" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#164e63" />
              <stop offset="100%" stopColor="#09131c" />
            </radialGradient>
          </defs>
          <circle cx="0" cy="0" r="48" fill="url(#jeepRadarBg)" />
          <circle cx="0" cy="0" r="32" fill="none" stroke="#38bdf8" strokeOpacity="0.45" strokeWidth="0.8" strokeDasharray="2 2" />
          <circle cx="0" cy="0" r="16" fill="none" stroke="#38bdf8" strokeOpacity="0.45" strokeWidth="0.8" />
          <line x1="-46" y1="0" x2="46" y2="0" stroke="#0284c7" strokeOpacity="0.45" strokeWidth="0.8" />
          <line x1="0" y1="-46" x2="0" y2="46" stroke="#0284c7" strokeOpacity="0.45" strokeWidth="0.8" />
          <rect
            x={-campHalfRadar}
            y={-campHalfRadar}
            width={campHalfRadar * 2}
            height={campHalfRadar * 2}
            fill="rgba(56, 189, 248, 0.14)"
            stroke="#38bdf8"
            strokeWidth="1.1"
          />
          <line
            x1={runwayXRadar}
            y1={-65 * radarScale}
            x2={runwayXRadar}
            y2={65 * radarScale}
            stroke="#fbbf24"
            strokeWidth="2.4"
          />
          {hud.otherJeeps.map((oj, idx) => (
            <circle
              key={idx}
              cx={clampRadar(oj.x * radarScale)}
              cy={clampRadar(oj.z * radarScale)}
              r="2.8"
              fill="#34d399"
              stroke="#062218"
              strokeWidth="0.8"
            />
          ))}
          <g transform={`translate(${jeepRadarX}, ${jeepRadarY}) rotate(${hud.headingDeg})`}>
            <polygon points="0,-6 4.5,4.8 0,2.3 -4.5,4.8" fill="#fbbf24" stroke="#0f172a" strokeWidth="1" />
          </g>
          <text x="0" y="-38" textAnchor="middle" fill="#e0f2fe" fontSize="8.5" fontWeight="bold">
            N
          </text>
        </svg>
      </div>
      <div className="pointer-events-none text-[10px] font-mono font-bold text-cyan-200 drop-shadow-[0_1px_2px_rgba(0,0,0,1)] tabular-nums whitespace-nowrap">
        {hud.speedKmh} km/h
      </div>
    </div>
  );

  const renderHornButton = (docked: boolean) => (
    <button
      type="button"
      style={
        docked
          ? { opacity: layout.horn.opacity }
          : getControlFixedStyle(layout.horn, { tab: 'vehicle', id: 'horn', viewport })
      }
      onPointerDown={(e) => {
        e.stopPropagation();
        onHorn();
      }}
      onContextMenu={(e) => e.preventDefault()}
      aria-label="Horn"
      className="pointer-events-auto flex flex-col items-center gap-0.5 hover:brightness-110 active:scale-95 transition-transform touch-none select-none cursor-pointer"
    >
      <GlassVehicleBtn active={hud.hornActive} style={vehicleMidActionSize}>
        <Volume2 className="w-5 h-5 text-[#f7f4e6]" />
      </GlassVehicleBtn>
      <span className="hud-btn-label font-bold tracking-wide text-[#f6f2df] drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
        HORN
      </span>
    </button>
  );

  const renderLightsButton = (docked: boolean) => (
    <button
      type="button"
      style={
        docked
          ? { opacity: layout.lights.opacity }
          : getControlFixedStyle(layout.lights, { tab: 'vehicle', id: 'lights', viewport })
      }
      {...makeMultiTouchTapProps(onToggleLights, lastTouchAtRef)}
      aria-pressed={hud.lightsOn}
      aria-label="Toggle Headlights"
      className="pointer-events-auto flex flex-col items-center gap-0.5 hover:brightness-110 active:scale-95 transition-transform touch-none select-none cursor-pointer"
    >
      <GlassVehicleBtn active={hud.lightsOn} style={vehicleMidActionSize}>
        <Lightbulb className={`w-5 h-5 ${hud.lightsOn ? 'text-[#fff199]' : 'text-[#f7f4e6]'}`} />
      </GlassVehicleBtn>
      <span className="hud-btn-label font-bold tracking-wide text-[#f6f2df] drop-shadow-[0_1px_2px_rgba(0,0,0,1)] whitespace-nowrap">
        LIGHTS
      </span>
    </button>
  );

  const renderSteerButtons = (docked: boolean) => {
    const isRightHeld = rightSteerPointerIdRef.current !== null;
    const isLeftHeld = leftSteerPointerIdRef.current !== null;
    const btnStyle = (active: boolean): React.CSSProperties => ({
      width: 'clamp(56px, 14.5vh, 66px)',
      height: 'clamp(56px, 14.5vh, 66px)',
      background: active
        ? 'rgba(180, 115, 22, 0.84)'
        : 'rgba(15, 23, 42, 0.76)',
      border: active
        ? '1.5px solid rgba(251, 191, 36, 0.9)'
        : '1.5px solid rgba(255, 255, 255, 0.28)',
      borderRadius: '9999px',
    });

    return (
      <div
        style={
          docked
            ? { gap: '14px', opacity: layout.steerPad.opacity }
            : {
                ...getControlFixedStyle(layout.steerPad, {
                  tab: 'vehicle',
                  id: 'steerPad',
                  viewport,
                }),
                gap: '14px',
              }
        }
        data-testid="vehicle-steer-buttons"
        className="pointer-events-auto flex items-center"
      >
        <button
          type="button"
          data-testid="vehicle-steer-left"
          style={btnStyle(leftSteerActive)}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (hasLiveCapture(e.currentTarget, leftSteerPointerIdRef.current)) return;
            leftSteerPointerIdRef.current = e.pointerId;
            safeSetPointerCapture(e.currentTarget, e.pointerId);
            syncSteerInput(true, isRightHeld);
          }}
          onPointerUp={(e) => {
            if (leftSteerPointerIdRef.current !== e.pointerId) return;
            e.stopPropagation();
            leftSteerPointerIdRef.current = null;
            syncSteerInput(false, isRightHeld);
          }}
          onPointerCancel={(e) => {
            if (leftSteerPointerIdRef.current !== e.pointerId) return;
            leftSteerPointerIdRef.current = null;
            syncSteerInput(false, isRightHeld);
          }}
          onLostPointerCapture={(e) => {
            if (leftSteerPointerIdRef.current !== e.pointerId) return;
            leftSteerPointerIdRef.current = null;
            syncSteerInput(false, isRightHeld);
          }}
          onContextMenu={(e) => e.preventDefault()}
          aria-label="Steer Left"
          className="flex flex-col items-center justify-center gap-0.5 shadow-[0_6px_18px_rgba(0,0,0,0.65)] hover:brightness-110 active:scale-95 transition-transform touch-none select-none cursor-pointer"
        >
          <ArrowLeft className="w-6 h-6 text-[#f7f4e6]" />
          <span className="text-[10px] font-bold tracking-wider text-[#f6f2df] leading-none">
            LEFT
          </span>
        </button>

        <button
          type="button"
          data-testid="vehicle-steer-right"
          style={btnStyle(rightSteerActive)}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (hasLiveCapture(e.currentTarget, rightSteerPointerIdRef.current)) return;
            rightSteerPointerIdRef.current = e.pointerId;
            safeSetPointerCapture(e.currentTarget, e.pointerId);
            syncSteerInput(isLeftHeld, true);
          }}
          onPointerUp={(e) => {
            if (rightSteerPointerIdRef.current !== e.pointerId) return;
            e.stopPropagation();
            rightSteerPointerIdRef.current = null;
            syncSteerInput(isLeftHeld, false);
          }}
          onPointerCancel={(e) => {
            if (rightSteerPointerIdRef.current !== e.pointerId) return;
            rightSteerPointerIdRef.current = null;
            syncSteerInput(isLeftHeld, false);
          }}
          onLostPointerCapture={(e) => {
            if (rightSteerPointerIdRef.current !== e.pointerId) return;
            rightSteerPointerIdRef.current = null;
            syncSteerInput(isLeftHeld, false);
          }}
          onContextMenu={(e) => e.preventDefault()}
          aria-label="Steer Right"
          className="flex flex-col items-center justify-center gap-0.5 shadow-[0_6px_18px_rgba(0,0,0,0.65)] hover:brightness-110 active:scale-95 transition-transform touch-none select-none cursor-pointer"
        >
          <ArrowRight className="w-6 h-6 text-[#f7f4e6]" />
          <span className="text-[10px] font-bold tracking-wider text-[#f6f2df] leading-none">
            RIGHT
          </span>
        </button>
      </div>
    );
  };

  const isTankGunnerFirstPerson =
    hud.vehicleKind === 'tank' && hud.cameraMode === 'driver';
  const sightColor = hud.thermalVision ? '#ffffff' : '#4ade80';
  const rangeText =
    hud.gunnerRangeM !== null && hud.gunnerRangeM !== undefined
      ? `${String(hud.gunnerRangeM).padStart(3, '0')} M`
      : '--- M';

  return (
    <div
      dir="ltr"
      className="pointer-events-none fixed inset-0 z-20 select-none overflow-hidden"
    >
      {/* M1A2 Abrams First-Person Gunner Optical Reticle + Laser Rangefinder */}
      {isTankGunnerFirstPerson && (
        <div
          data-testid="tank-gunner-reticle"
          className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center"
        >
          <div
            className="absolute inset-0"
            style={{
              background: hud.thermalVision
                ? 'radial-gradient(circle at 50% 50%, rgba(255,255,255,0) 44%, rgba(6,10,14,0.62) 100%)'
                : 'radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 52%, rgba(8,12,10,0.42) 100%)',
            }}
          />
          <svg
            viewBox="0 0 260 260"
            className="relative w-52 h-52 sm:w-64 sm:h-64 opacity-90"
          >
            {/* Corner optical sight brackets */}
            <path
              d="M34 62 V34 H62 M198 34 H226 V62 M34 198 V226 H62 M198 226 H226 V198"
              fill="none"
              stroke={sightColor}
              strokeWidth="1.8"
            />
            {/* Horizontal stadia crosshair + milliradian range ticks */}
            <line x1="48" y1="130" x2="112" y2="130" stroke={sightColor} strokeWidth="1.6" />
            <line x1="148" y1="130" x2="212" y2="130" stroke={sightColor} strokeWidth="1.6" />
            <line x1="72" y1="124" x2="72" y2="136" stroke={sightColor} strokeWidth="1.3" />
            <line x1="92" y1="125" x2="92" y2="135" stroke={sightColor} strokeWidth="1.3" />
            <line x1="168" y1="125" x2="168" y2="135" stroke={sightColor} strokeWidth="1.3" />
            <line x1="188" y1="124" x2="188" y2="136" stroke={sightColor} strokeWidth="1.3" />
            {/* Vertical stadia + ballistic drop ladder */}
            <line x1="130" y1="54" x2="130" y2="114" stroke={sightColor} strokeWidth="1.6" />
            <line x1="130" y1="146" x2="130" y2="206" stroke={sightColor} strokeWidth="1.6" />
            <line x1="123" y1="158" x2="137" y2="158" stroke={sightColor} strokeWidth="1.4" />
            <line x1="120" y1="174" x2="140" y2="174" stroke={sightColor} strokeWidth="1.4" />
            <line x1="124" y1="190" x2="136" y2="190" stroke={sightColor} strokeWidth="1.4" />
            {/* Center GPS aiming diamond */}
            <polygon
              points="130,124 136,130 130,136 124,130"
              fill="none"
              stroke={sightColor}
              strokeWidth="1.6"
            />
            <circle cx="130" cy="130" r="1.8" fill={sightColor} />
          </svg>
          {/* Laser Rangefinder & Turret Telemetry Readout */}
          <div
            style={{
              borderColor: hud.thermalVision
                ? 'rgba(255,255,255,0.55)'
                : 'rgba(74,222,128,0.5)',
              color: sightColor,
            }}
            className="absolute top-[calc(50%+104px)] sm:top-[calc(50%+124px)] flex items-center gap-3 px-3 py-1 rounded bg-black/70 border font-mono text-[10px] sm:text-xs font-extrabold tracking-wider tabular-nums shadow-lg"
          >
            <span>120MM APFSDS</span>
            <span>RNG {rangeText}</span>
            <span>AZ {String(hud.turretYawDeg ?? 0).padStart(3, '0')}°</span>
            <span>
              EL{' '}
              {hud.gunPitchDeg !== undefined
                ? `${hud.gunPitchDeg >= 0 ? '+' : ''}${hud.gunPitchDeg}°`
                : '0°'}
            </span>
          </div>
        </div>
      )}
      {/* Flashing Red Radar Missile Lock Alert */}
      {hud.missileLockWarning && (
        <div
          dir="rtl"
          role="alert"
          className="pointer-events-none fixed top-14 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-red-950/95 border-2 border-red-400 text-red-100 shadow-[0_0_24px_rgba(239,68,68,0.85)] animate-[pulse_0.45s_ease-in-out_infinite]"
        >
          <AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5 text-red-300 shrink-0" />
          <span className="text-xs sm:text-sm font-black tracking-wide whitespace-nowrap">
            تحذير: صاروخ موجه! (MISSILE LOCK)
          </span>
        </div>
      )}

      {isDefaultVehicleLayout ? (
        <>
          {renderRadarCard(true)}

          {/* Bottom-Left (left: 24px, bottom: 24px): Circular glass LEFT/RIGHT with LIGHTS & HORN directly above */}
          <div
            style={{
              left: 'max(24px, var(--sal))',
              bottom: 'max(24px, var(--sab))',
              gap: '10px',
            }}
            className="pointer-events-none fixed z-20 flex flex-col items-start"
          >
            <div style={{ gap: '12px' }} className="flex items-center">
              {renderLightsButton(true)}
              {renderHornButton(true)}
            </div>
            {renderSteerButtons(true)}
          </div>

          {/* Bottom-Right (right: 24px, bottom: 24px): BRAKE + GAS on bottom row,
              with FIRE MG, SMOKE, CAMERA, EXIT arranged cleanly above without touching top-right minimap */}
          <div
            style={{
              right: 'max(24px, var(--sar))',
              bottom: 'max(24px, var(--sab))',
              gap: '6px',
            }}
            className="pointer-events-none fixed z-20 flex flex-col items-end"
          >
            <div style={{ gap: '14px' }} className="flex items-center">
              {renderSwitchCamButton(true)}
              {renderExitVehicleButton(true)}
            </div>
            <div style={{ gap: '14px' }} className="flex items-center">
              {renderSmokeButton(true)}
              {renderFireWeaponButton(true)}
            </div>
            <div style={{ gap: '12px' }} className="flex items-end">
              {renderBrakeButton(true)}
              {renderAccelerateButton(true)}
            </div>
          </div>
        </>
      ) : (
        <>
          {renderRadarCard(false)}
          {renderHornButton(false)}
          {renderLightsButton(false)}
          {renderSteerButtons(false)}
          {renderSwitchCamButton(false)}
          {renderExitVehicleButton(false)}
          {isDefaultRightCluster ? (
            <div
              style={{
                right: 'max(24px, var(--sar))',
                bottom: 'max(24px, var(--sab))',
                gap: '6px',
              }}
              className="pointer-events-none fixed z-20 flex flex-col items-end"
            >
              <div style={{ gap: '14px' }} className="flex items-center">
                {renderSmokeButton(true)}
                {renderFireWeaponButton(true)}
              </div>
              <div style={{ gap: '12px' }} className="flex items-end">
                {renderBrakeButton(true)}
                {renderAccelerateButton(true)}
              </div>
            </div>
          ) : (
            <>
              {renderSmokeButton(false)}
              {renderFireWeaponButton(false)}
              {renderBrakeButton(false)}
              {renderAccelerateButton(false)}
            </>
          )}
        </>
      )}

      {/* Polygonal Military Launch Drone Button for Mobile Drone Command Truck */}
      {hud.vehicleKind === 'drone_truck' && onLaunchDroneFromTruck && (
        <div className="pointer-events-auto absolute bottom-[260px] sm:bottom-5 left-1/2 -translate-x-1/2 z-25">
          <button
            type="button"
            dir="rtl"
            disabled={droneTruckCooldownLeft > 0}
            {...makeMultiTouchTapProps(() => {
              if (droneTruckCooldownLeft <= 0) {
                onLaunchDroneFromTruck();
              }
            }, lastTouchAtRef)}
            style={{
              clipPath: 'polygon(10% 0%, 100% 0%, 90% 100%, 0% 100%)',
            }}
            className={`min-h-[48px] px-7 py-2.5 font-black text-sm sm:text-base tracking-wide border-2 shadow-[0_10px_28px_rgba(0,0,0,0.88)] touch-none select-none cursor-pointer transition-transform active:scale-95 flex items-center gap-2 whitespace-nowrap ${
              droneTruckCooldownLeft > 0
                ? 'bg-[#1a222b] text-slate-300 border-slate-600 cursor-not-allowed opacity-85'
                : 'bg-gradient-to-b from-amber-400 via-amber-500 to-orange-700 text-stone-950 border-amber-200 hover:brightness-110'
            }`}
          >
            <span>
              {droneTruckCooldownLeft > 0
                ? `إعادة تجهيز المنصة (${Math.ceil(droneTruckCooldownLeft)}ث)`
                : '🚀 إطلاق المسيرة'}
            </span>
          </button>
        </div>
      )}
      {/* Tank Gunner FLIR Thermal Vision Toggle (M1A2 Abrams Only) */}
      {hud.canToggleThermal && onToggleThermal && (
        <div className="pointer-events-auto absolute bottom-[260px] sm:bottom-5 left-1/2 -translate-x-1/2 z-25">
          <button
            type="button"
            dir="rtl"
            {...makeMultiTouchTapProps(onToggleThermal, lastTouchAtRef)}
            aria-pressed={hud.thermalVision}
            aria-label="رؤية حرارية FLIR"
            style={{
              clipPath: 'polygon(10% 0%, 100% 0%, 90% 100%, 0% 100%)',
            }}
            className={`min-h-[44px] px-5 py-2 font-black text-xs sm:text-sm tracking-wide border-2 shadow-[0_8px_22px_rgba(0,0,0,0.88)] touch-none select-none cursor-pointer transition-transform active:scale-95 flex items-center gap-2 whitespace-nowrap ${
              hud.thermalVision
                ? 'bg-gradient-to-b from-emerald-300 via-emerald-500 to-teal-800 text-stone-950 border-emerald-200'
                : 'bg-[#101923] text-cyan-100 border-cyan-400/70 hover:brightness-115'
            }`}
          >
            <Eye className="w-4 h-4 shrink-0" />
            <span>{hud.thermalVision ? 'FLIR حراري: نشط (T)' : 'رؤية حرارية FLIR (T)'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
