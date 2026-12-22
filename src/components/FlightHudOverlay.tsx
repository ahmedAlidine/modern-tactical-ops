import React, { useEffect, useRef, useState } from 'react';
import {
  getLiveClientToLogical,
  getLiveLogicalRectCenter,
  getLiveLogicalScaleFactor,
  getLiveLogicalVerticalNorm,
  isAppCssLandscapeRotated,
} from '../utils/landscapeOrientation';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Disc,
  Flame,
  LogOut,
  Plane,
  Rocket,
  SwitchCamera,
  Target,
} from 'lucide-react';
import { AircraftHudSnapshot, PlayerControlsBridge } from '../types/controls';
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

interface FlightHudOverlayProps {
  hud: AircraftHudSnapshot;
  controlsRef: React.MutableRefObject<PlayerControlsBridge>;
  onEnterOrExit: () => void;
  onSwitchCamera: () => void;
  onToggleGear: () => void;
  onFireMissile: () => void;
  onToggleMissileType: () => void;
  onDeployFlares: () => void;
  layout?: ControlLayoutConfig['aircraft'];
}

const GlassHudButtonShell: React.FC<{
  children: React.ReactNode;
  active?: boolean;
  danger?: boolean;
  circular?: boolean;
  style?: React.CSSProperties;
  className?: string;
}> = ({
  children,
  active = false,
  danger = false,
  circular = true,
  style,
  className = '',
}) => (
  <div
    style={{
      background: danger
        ? 'rgba(153, 27, 27, 0.78)'
        : active
          ? 'rgba(180, 115, 22, 0.76)'
          : 'rgba(16, 18, 22, 0.80)',
      border: danger
        ? '1px solid rgba(252, 165, 165, 0.65)'
        : active
          ? '1px solid rgba(251, 191, 36, 0.85)'
          : '1px solid rgba(255, 255, 255, 0.24)',
      borderRadius: circular ? '9999px' : '10px',
      ...style,
    }}
    className={`relative flex items-center justify-center shadow-[0_4px_14px_rgba(0,0,0,0.55)] ${className}`}
  >
    {children}
  </div>
);

export const FlightHudOverlay: React.FC<FlightHudOverlayProps> = ({
  hud,
  controlsRef,
  onEnterOrExit,
  onSwitchCamera,
  onToggleGear,
  onFireMissile,
  onToggleMissileType,
  onDeployFlares,
  layout = DEFAULT_CONTROL_LAYOUT.aircraft,
}) => {
  const viewport = useViewportSize();
  const stickRef = useRef<HTMLDivElement | null>(null);
  const stickPointerIdRef = useRef<number | null>(null);
  const [stickOffset, setStickOffset] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });

  const sliderRef = useRef<HTMLDivElement | null>(null);
  const sliderPointerIdRef = useRef<number | null>(null);
  const throttleUpPointerIdRef = useRef<number | null>(null);
  const throttleDownPointerIdRef = useRef<number | null>(null);
  const throttleUpHoldRef = useRef<number | null>(null);
  const throttleDownHoldRef = useRef<number | null>(null);
  const mgPointerIdRef = useRef<number | null>(null);
  const lastTouchAtRef = useRef<number>(0);

  const hasLiveCapture = (el: HTMLElement, id: number | null): boolean => {
    if (id === null) return false;
    try {
      return el.hasPointerCapture(id);
    } catch {
      return false;
    }
  };

  const updateStickFromClient = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const rotated = isAppCssLandscapeRotated();
    const center = getLiveLogicalRectCenter(rect);
    const pt = getLiveClientToLogical(clientX, clientY);
    const renderedW = rotated ? rect.height : rect.width;
    const scaleFactor = getLiveLogicalScaleFactor(rect, el.offsetWidth || renderedW);
    const maxR = Math.max(1, renderedW * 0.34);
    let dx = pt.x - center.x;
    let dy = pt.y - center.y;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR && dist > 1e-4) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setStickOffset({
      x: dx / scaleFactor,
      y: dy / scaleFactor,
    });
    controlsRef.current.flightRoll = Math.max(-1, Math.min(1, dx / maxR));
    // Standard flight stick: Pull DOWN (dy > 0) = climb (+1), Push UP = dive (-1)
    controlsRef.current.flightPitch = Math.max(-1, Math.min(1, dy / maxR));
  };

  const resetStick = () => {
    stickPointerIdRef.current = null;
    setStickOffset({ x: 0, y: 0 });
    controlsRef.current.flightRoll = 0;
    controlsRef.current.flightPitch = 0;
  };

  const updateThrottleFromClient = (clientX: number, clientY: number) => {
    const el = sliderRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    controlsRef.current.flightThrottle = getLiveLogicalVerticalNorm(clientX, clientY, rect);
  };

  const startThrottleStep = (dir: 1 | -1) => {
    const holdRef = dir === 1 ? throttleUpHoldRef : throttleDownHoldRef;
    if (holdRef.current !== null) {
      window.clearInterval(holdRef.current);
    }
    const applyStep = () => {
      controlsRef.current.flightThrottle = Math.max(
        0,
        Math.min(1, controlsRef.current.flightThrottle + dir * 0.045)
      );
    };
    applyStep();
    holdRef.current = window.setInterval(applyStep, 45);
  };

  const stopThrottleStep = (dir: 1 | -1) => {
    const holdRef = dir === 1 ? throttleUpHoldRef : throttleDownHoldRef;
    const pointerRef = dir === 1 ? throttleUpPointerIdRef : throttleDownPointerIdRef;
    pointerRef.current = null;
    if (holdRef.current !== null) {
      window.clearInterval(holdRef.current);
      holdRef.current = null;
    }
  };

  useEffect(() => {
    if (!hud.active) {
      stopThrottleStep(1);
      stopThrottleStep(-1);
    }
    return () => {
      stopThrottleStep(1);
      stopThrottleStep(-1);
    };
  }, [hud.active]);

  // On-foot prompt: "ركوب المقاتلة F-35" when standing near any jet + Parachute Descent banner
  if (!hud.active) {
    return (
      <div className="pointer-events-none fixed inset-0 z-20">
        {hud.parachuteActive && (
          <div
            dir="rtl"
            className="absolute top-16 left-1/2 -translate-x-1/2 rounded-lg bg-slate-950/90 border border-amber-400/80 px-3 py-1 text-xs font-bold text-amber-200 shadow-lg"
          >
            المظلة مفتوحة · جاري الهبوط الآمن
          </div>
        )}

        {hud.nearAircraftIndex !== null && !hud.parachuteActive && (
          <div className="pointer-events-auto absolute bottom-3 sm:bottom-20 left-1/2 -translate-x-1/2">
            <button
              type="button"
              dir="rtl"
              {...makeMultiTouchTapProps(onEnterOrExit, lastTouchAtRef)}
              className="flex items-center gap-2.5 px-5 py-2.5 rounded-xl bg-gradient-to-b from-slate-700 via-slate-800 to-slate-950 border-2 border-amber-400 text-slate-50 font-bold text-sm sm:text-base shadow-[0_8px_22px_rgba(0,0,0,0.75)] hover:brightness-115 active:scale-95 transition-transform touch-none select-none cursor-pointer"
            >
              <Plane className="w-5 h-5 text-amber-400 shrink-0" />
              <span className="whitespace-nowrap">ركوب الطائرة</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  const radarScale = 44 / 240;
  const clampRadar = (v: number) => Math.max(-40, Math.min(40, v));
  const playerRadarX = clampRadar(hud.planeX * radarScale);
  const playerRadarY = clampRadar(hud.planeZ * radarScale);
  const campHalfRadar = 80 * radarScale;
  const runwayXRadar = -42 * radarScale;
  const throttlePct = Math.round(hud.throttle * 100);

  const isSameLayoutPos = (
    a: ControlLayoutConfig['aircraft']['radar'],
    b: ControlLayoutConfig['aircraft']['radar']
  ) =>
    Math.abs(a.xPct - b.xPct) <= 0.25 &&
    Math.abs(a.yPct - b.yPct) <= 0.25 &&
    Math.abs(a.scale - b.scale) <= 0.02;

  const isDefaultLayout =
    isSameLayoutPos(layout.radar, DEFAULT_CONTROL_LAYOUT.aircraft.radar) &&
    isSameLayoutPos(layout.pitchRoll, DEFAULT_CONTROL_LAYOUT.aircraft.pitchRoll) &&
    isSameLayoutPos(layout.throttle, DEFAULT_CONTROL_LAYOUT.aircraft.throttle) &&
    isSameLayoutPos(layout.switchCam, DEFAULT_CONTROL_LAYOUT.aircraft.switchCam) &&
    isSameLayoutPos(layout.ejectExit, DEFAULT_CONTROL_LAYOUT.aircraft.ejectExit) &&
    isSameLayoutPos(layout.landingGear, DEFAULT_CONTROL_LAYOUT.aircraft.landingGear) &&
    isSameLayoutPos(layout.flares, DEFAULT_CONTROL_LAYOUT.aircraft.flares) &&
    isSameLayoutPos(layout.fireMg, DEFAULT_CONTROL_LAYOUT.aircraft.fireMg) &&
    isSameLayoutPos(layout.missileType, DEFAULT_CONTROL_LAYOUT.aircraft.missileType) &&
    isSameLayoutPos(layout.fireMissile, DEFAULT_CONTROL_LAYOUT.aircraft.fireMissile);

  // Pooled 2D Lock-On Boxes (Primary + Secondary) moved strictly via translate3d
  const primaryActive = hud.missileHud.lockState !== 'none' && hud.missileHud.targetInViewport;
  const primaryLocked = hud.missileHud.lockState === 'locked';
  const primaryPct = Math.min(100, Math.round(hud.missileHud.lockProgress * 100));
  const secTarget = hud.missileHud.secondaryTarget;
  const secondaryActive = Boolean(secTarget && secTarget.visible);

  const isAir = hud.missileHud.missileType === 'aim9x';
  const missilesRemaining = isAir ? hud.missileHud.aim9xLeft : hud.missileHud.agm65Left;
  const isMissileLocked = hud.missileHud.lockState === 'locked';

  const renderRadarBlock = (docked: boolean) => (
    <div
      style={
        docked
          ? { opacity: layout.radar.opacity }
          : getControlFixedStyle(layout.radar, { tab: 'aircraft', id: 'radar', viewport })
      }
      className="pointer-events-auto flex flex-col items-start gap-0.5"
    >
      <div className="relative w-[54px] h-[54px] sm:w-[62px] sm:h-[62px] rounded-full bg-[#0f172a]/90 border-2 border-slate-400/80 shadow-[0_4px_14px_rgba(0,0,0,0.88)] flex items-center justify-center ring-1 ring-slate-900">
        <svg viewBox="-50 -50 100 100" className="w-full h-full rounded-full">
          <defs>
            <radialGradient id="radarBg" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#164e63" />
              <stop offset="100%" stopColor="#09131c" />
            </radialGradient>
          </defs>
          <circle cx="0" cy="0" r="48" fill="url(#radarBg)" />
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
          {hud.otherPlanes.map((op, idx) => (
            <circle
              key={idx}
              cx={clampRadar(op.x * radarScale)}
              cy={clampRadar(op.z * radarScale)}
              r="2.8"
              fill="#34d399"
              stroke="#062218"
              strokeWidth="0.8"
            />
          ))}
          <g transform={`translate(${playerRadarX}, ${playerRadarY}) rotate(${hud.headingDeg})`}>
            <polygon points="0,-6 4.5,4.8 0,2.3 -4.5,4.8" fill="#fbbf24" stroke="#0f172a" strokeWidth="1" />
          </g>
          <text x="0" y="-38" textAnchor="middle" fill="#e0f2fe" fontSize="8.5" fontWeight="bold">
            N
          </text>
          <text x="0" y="44" textAnchor="middle" fill="#94a3b8" fontSize="7.5" fontWeight="bold">
            S
          </text>
          <text x="41" y="2.5" textAnchor="middle" fill="#94a3b8" fontSize="7.5" fontWeight="bold">
            E
          </text>
          <text x="-41" y="2.5" textAnchor="middle" fill="#94a3b8" fontSize="7.5" fontWeight="bold">
            W
          </text>
        </svg>
      </div>
      <div className="pointer-events-none flex items-center gap-1 text-[9px] font-mono font-bold text-cyan-200 drop-shadow-[0_1px_2px_rgba(0,0,0,1)] tabular-nums whitespace-nowrap">
        <span>{hud.speedKmh}km/h</span>
        <span aria-hidden="true">·</span>
        <span>{hud.altitudeM}m</span>
        <span aria-hidden="true">·</span>
        <span className={(hud.fuelPct ?? 100) <= 20 ? 'text-red-400' : 'text-amber-200'}>
          FUEL {Math.round(hud.fuelPct ?? 100)}%
        </span>
      </div>
    </div>
  );

  const renderPitchRollStick = (docked: boolean) => (
    <div
      style={
        docked
          ? { opacity: layout.pitchRoll.opacity }
          : getControlFixedStyle(layout.pitchRoll, { tab: 'aircraft', id: 'pitchRoll', viewport })
      }
      className="pointer-events-auto flex flex-col items-center gap-1"
    >
      <div
        ref={stickRef}
        style={{
          width: 'var(--joy-size)',
          height: 'var(--joy-size)',
          background: 'rgba(16, 18, 22, 0.80)',
        }}
        onPointerDown={(e) => {
          e.stopPropagation();
          if (hasLiveCapture(e.currentTarget, stickPointerIdRef.current)) return;
          stickPointerIdRef.current = e.pointerId;
          safeSetPointerCapture(e.currentTarget, e.pointerId);
          updateStickFromClient(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (stickPointerIdRef.current !== e.pointerId) return;
          e.stopPropagation();
          updateStickFromClient(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (stickPointerIdRef.current !== e.pointerId) return;
          e.stopPropagation();
          resetStick();
        }}
        onPointerCancel={(e) => {
          if (stickPointerIdRef.current !== e.pointerId) return;
          resetStick();
        }}
        onLostPointerCapture={(e) => {
          if (stickPointerIdRef.current !== e.pointerId) return;
          resetStick();
        }}
        onContextMenu={(e) => e.preventDefault()}
        aria-label="Pitch and Roll Flight Stick"
        className="relative rounded-full border border-white/25 ring-1 ring-black/60 shadow-[0_6px_16px_rgba(0,0,0,0.72)] touch-none select-none flex items-center justify-center cursor-grab active:cursor-grabbing"
      >
        <ArrowUp className="absolute top-1.5 w-3 h-3 text-cyan-200 pointer-events-none" />
        <ArrowDown className="absolute bottom-1.5 w-3 h-3 text-cyan-200 pointer-events-none" />
        <ArrowLeft className="absolute left-1.5 w-3 h-3 text-cyan-200 pointer-events-none" />
        <ArrowRight className="absolute right-1.5 w-3 h-3 text-cyan-200 pointer-events-none" />
        <div
          style={{
            transform: `translate3d(${stickOffset.x}px, ${stickOffset.y}px, 0)`,
          }}
          className="w-9 h-9 rounded-full bg-gradient-to-b from-slate-300/85 to-slate-600/85 border-[1.5px] border-amber-300 shadow-md pointer-events-none"
        />
      </div>
      <span className="hud-btn-label font-bold tracking-wider text-slate-100 drop-shadow-[0_1px_2px_rgba(0,0,0,1)] whitespace-nowrap">
        PITCH / ROLL
      </span>
    </div>
  );

  const renderThrottleControls = (docked: boolean) => (
    <div
      style={
        docked
          ? { opacity: layout.throttle.opacity }
          : getControlFixedStyle(layout.throttle, { tab: 'aircraft', id: 'throttle', viewport })
      }
      className="pointer-events-auto flex flex-col items-center gap-1"
    >
      <div className="flex items-center gap-1.5">
        <div
          ref={sliderRef}
          style={{
            height: docked ? 'var(--joy-size)' : '72px',
            background: 'rgba(16, 18, 22, 0.82)',
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (hasLiveCapture(e.currentTarget, sliderPointerIdRef.current)) return;
            sliderPointerIdRef.current = e.pointerId;
            safeSetPointerCapture(e.currentTarget, e.pointerId);
            updateThrottleFromClient(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (sliderPointerIdRef.current !== e.pointerId) return;
            e.stopPropagation();
            updateThrottleFromClient(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (sliderPointerIdRef.current !== e.pointerId) return;
            e.stopPropagation();
            sliderPointerIdRef.current = null;
          }}
          onPointerCancel={(e) => {
            if (sliderPointerIdRef.current !== e.pointerId) return;
            sliderPointerIdRef.current = null;
          }}
          onLostPointerCapture={(e) => {
            if (sliderPointerIdRef.current !== e.pointerId) return;
            sliderPointerIdRef.current = null;
          }}
          onContextMenu={(e) => e.preventDefault()}
          aria-label="Throttle Slider"
          className="relative w-6 rounded-[10px] border border-white/25 shadow-[0_4px_12px_rgba(0,0,0,0.65)] touch-none select-none cursor-ns-resize flex justify-center"
        >
          <div className="w-1 h-[84%] my-auto rounded-full bg-slate-700" />
          <div
            style={{ bottom: `calc(${throttlePct}% * 0.78 + 4%)` }}
            className="absolute w-7 h-3 rounded-sm bg-gradient-to-b from-amber-300 to-amber-600 border border-slate-100 shadow-md"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (hasLiveCapture(e.currentTarget, throttleUpPointerIdRef.current)) return;
              throttleUpPointerIdRef.current = e.pointerId;
              safeSetPointerCapture(e.currentTarget, e.pointerId);
              startThrottleStep(1);
            }}
            onPointerUp={(e) => {
              if (throttleUpPointerIdRef.current !== e.pointerId) return;
              e.stopPropagation();
              stopThrottleStep(1);
            }}
            onPointerCancel={(e) => {
              if (throttleUpPointerIdRef.current !== e.pointerId) return;
              stopThrottleStep(1);
            }}
            onLostPointerCapture={(e) => {
              if (throttleUpPointerIdRef.current !== e.pointerId) return;
              stopThrottleStep(1);
            }}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="Throttle Up"
            className="active:scale-95 transition-transform touch-none select-none cursor-pointer"
          >
            <GlassHudButtonShell circular={false} className="w-8 h-8">
              <ChevronUp className="w-4 h-4 text-slate-100 stroke-[2.8]" />
            </GlassHudButtonShell>
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (hasLiveCapture(e.currentTarget, throttleDownPointerIdRef.current)) return;
              throttleDownPointerIdRef.current = e.pointerId;
              safeSetPointerCapture(e.currentTarget, e.pointerId);
              startThrottleStep(-1);
            }}
            onPointerUp={(e) => {
              if (throttleDownPointerIdRef.current !== e.pointerId) return;
              e.stopPropagation();
              stopThrottleStep(-1);
            }}
            onPointerCancel={(e) => {
              if (throttleDownPointerIdRef.current !== e.pointerId) return;
              stopThrottleStep(-1);
            }}
            onLostPointerCapture={(e) => {
              if (throttleDownPointerIdRef.current !== e.pointerId) return;
              stopThrottleStep(-1);
            }}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="Throttle Down"
            className="active:scale-95 transition-transform touch-none select-none cursor-pointer"
          >
            <GlassHudButtonShell circular={false} className="w-8 h-8">
              <ChevronDown className="w-4 h-4 text-slate-100 stroke-[2.8]" />
            </GlassHudButtonShell>
          </button>
        </div>
      </div>
      <span className="hud-btn-label font-bold tracking-wide text-amber-300 drop-shadow-[0_1px_2px_rgba(0,0,0,1)] text-center whitespace-nowrap tabular-nums">
        THR {throttlePct}%
      </span>
    </div>
  );

  const circularActionSize = {
    width: 'clamp(44px, 11.2vh, 54px)',
    height: 'clamp(44px, 11.2vh, 54px)',
  };

  const renderSwitchCameraBtn = (docked: boolean) => (
    <button
      type="button"
      style={
        docked
          ? { opacity: layout.switchCam.opacity }
          : getControlFixedStyle(layout.switchCam, { tab: 'aircraft', id: 'switchCam', viewport })
      }
      {...makeMultiTouchTapProps(onSwitchCamera, lastTouchAtRef)}
      aria-label="Switch Camera"
      className="pointer-events-auto flex flex-col items-center gap-0.5 hover:brightness-115 active:scale-95 transition-transform touch-none select-none cursor-pointer"
    >
      <GlassHudButtonShell style={circularActionSize}>
        <SwitchCamera className="w-5 h-5 text-cyan-200" />
      </GlassHudButtonShell>
      <span className="hud-btn-label font-bold text-slate-100 drop-shadow-[0_1px_2px_rgba(0,0,0,1)] whitespace-nowrap">
        CAMERA
      </span>
    </button>
  );

  const renderLandingGearBtn = (docked: boolean) => (
    <button
      type="button"
      style={
        docked
          ? { opacity: layout.landingGear.opacity }
          : getControlFixedStyle(layout.landingGear, { tab: 'aircraft', id: 'landingGear', viewport })
      }
      {...makeMultiTouchTapProps(onToggleGear, lastTouchAtRef)}
      aria-pressed={hud.gearDown}
      aria-label="Toggle Landing Gear"
      className="pointer-events-auto flex flex-col items-center gap-0.5 hover:brightness-115 active:scale-95 transition-transform touch-none select-none cursor-pointer"
    >
      <GlassHudButtonShell active={hud.gearDown} style={circularActionSize}>
        <Disc className={`w-5 h-5 ${hud.gearDown ? 'text-amber-100' : 'text-slate-200'}`} />
      </GlassHudButtonShell>
      <span className="hud-btn-label font-bold text-slate-100 drop-shadow-[0_1px_2px_rgba(0,0,0,1)] whitespace-nowrap">
        GEAR
      </span>
    </button>
  );

  const renderEjectBtn = (docked: boolean) => (
    <button
      type="button"
      style={
        docked
          ? { opacity: layout.ejectExit.opacity }
          : getControlFixedStyle(layout.ejectExit, { tab: 'aircraft', id: 'ejectExit', viewport })
      }
      {...makeMultiTouchTapProps(onEnterOrExit, lastTouchAtRef)}
      aria-label="Eject or Exit Aircraft"
      className="pointer-events-auto flex flex-col items-center gap-0.5 hover:brightness-115 active:scale-95 transition-transform touch-none select-none cursor-pointer"
    >
      <GlassHudButtonShell style={circularActionSize}>
        <LogOut className="w-5 h-5 text-amber-300" />
      </GlassHudButtonShell>
      <span className="hud-btn-label font-bold text-slate-100 drop-shadow-[0_1px_2px_rgba(0,0,0,1)] whitespace-nowrap">
        EJECT
      </span>
    </button>
  );

  const renderFlaresBtn = (docked: boolean) => (
    <div
      style={
        docked
          ? { opacity: layout.flares.opacity }
          : getControlFixedStyle(layout.flares, { tab: 'aircraft', id: 'flares', viewport })
      }
      className="pointer-events-auto flex flex-col items-center gap-0.5"
    >
      <button
        type="button"
        {...makeMultiTouchTapProps(onDeployFlares, lastTouchAtRef)}
        disabled={hud.flaresLeft <= 0}
        aria-label="شعلات حرارية FLARES"
        className="disabled:opacity-45 hover:brightness-115 active:scale-95 transition-transform touch-none select-none cursor-pointer"
      >
        <GlassHudButtonShell
          active={hud.missileLockWarning && hud.flaresLeft > 0}
          style={circularActionSize}
        >
          <Flame className={`w-5 h-5 ${hud.flaresLeft > 0 ? 'text-orange-300' : 'text-slate-400'}`} />
          <span className="absolute bottom-1 right-1.5 text-[9px] font-mono font-bold text-amber-200 tabular-nums leading-none">
            {hud.flaresLeft}
          </span>
        </GlassHudButtonShell>
      </button>
      <span className="hud-btn-label font-bold text-orange-200 drop-shadow-[0_1px_2px_rgba(0,0,0,1)] whitespace-nowrap tabular-nums">
        {hud.flaresLeft < hud.maxFlares && hud.flareRefillSecondsLeft > 0
          ? `FLARES ${hud.flareRefillSecondsLeft}s`
          : `FLARES (${hud.flaresLeft})`}
      </span>
    </div>
  );

  const renderMissileTypeBtn = (docked: boolean) => (
    <div
      style={
        docked
          ? { opacity: layout.missileType.opacity }
          : getControlFixedStyle(layout.missileType, { tab: 'aircraft', id: 'missileType', viewport })
      }
      className="pointer-events-auto flex flex-col items-center gap-0.5"
    >
      <button
        type="button"
        {...makeMultiTouchTapProps(onToggleMissileType, lastTouchAtRef)}
        aria-label="Missile Type Switch"
        className="hover:brightness-115 active:scale-95 transition-transform touch-none select-none cursor-pointer"
      >
        <GlassHudButtonShell
          active={hud.missileHud.missileType === 'agm65'}
          style={circularActionSize}
        >
          <Target className={`w-5 h-5 ${isAir ? 'text-cyan-200' : 'text-amber-200'}`} />
          <span className="absolute bottom-1 right-1.5 text-[9px] font-mono font-bold text-emerald-200 tabular-nums leading-none">
            {missilesRemaining}
          </span>
        </GlassHudButtonShell>
      </button>
      <span className={`hud-btn-label font-mono font-extrabold drop-shadow-[0_1px_2px_rgba(0,0,0,1)] whitespace-nowrap ${isAir ? 'text-cyan-300' : 'text-amber-300'}`}>
        {isAir ? 'AIM-9X' : 'AGM-65'}
      </span>
    </div>
  );

  const renderFireMgBtn = (docked: boolean) => (
    <div
      style={
        docked
          ? { opacity: layout.fireMg.opacity }
          : getControlFixedStyle(layout.fireMg, { tab: 'aircraft', id: 'fireMg', viewport })
      }
      className="pointer-events-auto flex flex-col items-center gap-0.5"
    >
      <button
        type="button"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (hasLiveCapture(e.currentTarget, mgPointerIdRef.current)) return;
          mgPointerIdRef.current = e.pointerId;
          safeSetPointerCapture(e.currentTarget, e.pointerId);
          controlsRef.current.flightFireMg = true;
        }}
        onPointerUp={(e) => {
          if (mgPointerIdRef.current !== e.pointerId) return;
          e.stopPropagation();
          mgPointerIdRef.current = null;
          controlsRef.current.flightFireMg = false;
        }}
        onPointerCancel={(e) => {
          if (mgPointerIdRef.current !== e.pointerId) return;
          mgPointerIdRef.current = null;
          controlsRef.current.flightFireMg = false;
        }}
        onLostPointerCapture={(e) => {
          if (mgPointerIdRef.current !== e.pointerId) return;
          mgPointerIdRef.current = null;
          controlsRef.current.flightFireMg = false;
        }}
        onContextMenu={(e) => e.preventDefault()}
        aria-label="Fire Machine Guns"
        className="hover:brightness-115 active:scale-95 transition-transform touch-none select-none cursor-pointer"
      >
        <GlassHudButtonShell style={circularActionSize}>
          <svg viewBox="0 0 36 36" className="w-6 h-6 fill-slate-100 text-slate-100" aria-hidden="true">
            <path d="M9 27 L21 15 L25 11 L27 9 L25 14 L22 17 L11 29 Z" />
            <path d="M8 15 L14 13 M11 8 L15 12 M21 25 L23 30 M24 21 L29 22" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
        </GlassHudButtonShell>
      </button>
      <span className="hud-btn-label font-bold text-slate-100 drop-shadow-[0_1px_2px_rgba(0,0,0,1)] whitespace-nowrap">
        FIRE MG
      </span>
    </div>
  );

  const renderFireMissileBtn = (docked: boolean) => (
    <div
      style={
        docked
          ? { opacity: layout.fireMissile.opacity }
          : getControlFixedStyle(layout.fireMissile, { tab: 'aircraft', id: 'fireMissile', viewport })
      }
      className="pointer-events-auto flex flex-col items-center gap-0.5"
    >
      <button
        type="button"
        {...makeMultiTouchTapProps(onFireMissile, lastTouchAtRef)}
        disabled={missilesRemaining <= 0}
        aria-label="Fire Guided Missile"
        className="disabled:opacity-45 hover:brightness-115 active:scale-95 transition-transform touch-none select-none cursor-pointer"
      >
        <GlassHudButtonShell
          danger={isMissileLocked && missilesRemaining > 0}
          active={!isMissileLocked && missilesRemaining > 0}
          style={{
            width: 'clamp(50px, 12.8vh, 64px)',
            height: 'clamp(50px, 12.8vh, 64px)',
          }}
        >
          <Rocket className={`w-6 h-6 ${isMissileLocked ? 'text-red-200' : 'text-amber-200'}`} />
          <span className="absolute bottom-1 right-2 text-[10px] font-mono font-bold text-amber-200 tabular-nums leading-none">
            {missilesRemaining}
          </span>
        </GlassHudButtonShell>
      </button>
      <span className="hud-btn-label font-bold text-slate-100 drop-shadow-[0_1px_2px_rgba(0,0,0,1)] whitespace-nowrap">
        {isAir ? 'MISSILE' : 'ROCKET'}
      </span>
    </div>
  );

  return (
    <div dir="ltr" className="pointer-events-none fixed inset-0 z-20 select-none overflow-hidden">
      {/* Pooled Box 1: Primary Target Tracking & Lock-On Square (GPU translate3d, zero mount/unmount) */}
      <div
        data-testid="f16-primary-lock-box"
        style={{
          left: 0,
          top: 0,
          transform: `translate3d(calc(${hud.missileHud.targetScreenX}vw - 50%), calc(${hud.missileHud.targetScreenY}vh - 50%), 0)`,
          opacity: primaryActive ? 1 : 0,
          visibility: primaryActive ? 'visible' : 'hidden',
          willChange: 'transform',
        }}
        className="pointer-events-none fixed z-20 flex flex-col items-center gap-1"
      >
        <div
          style={{ opacity: primaryLocked ? 1 : 0 }}
          className="px-1.5 py-0.5 rounded bg-red-950/90 border border-red-400 text-[9px] sm:text-[10px] font-mono font-black tracking-wider text-red-200 shadow-[0_0_12px_rgba(239,68,68,0.85)] whitespace-nowrap"
        >
          {hud.missileHud.lockLabel || (isAir ? 'AIR LOCK' : 'GROUND LOCK')}
        </div>
        <div
          className={`relative w-12 h-12 sm:w-14 sm:h-14 border-2 transition-colors ${
            primaryLocked
              ? 'border-red-500 shadow-[0_0_18px_rgba(239,68,68,0.85)]'
              : 'border-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.65)]'
          }`}
        >
          <span className={`absolute -top-1 -left-1 w-2.5 h-2.5 border-t-2 border-l-2 ${primaryLocked ? 'border-red-300' : 'border-emerald-200'}`} />
          <span className={`absolute -top-1 -right-1 w-2.5 h-2.5 border-t-2 border-r-2 ${primaryLocked ? 'border-red-300' : 'border-emerald-200'}`} />
          <span className={`absolute -bottom-1 -left-1 w-2.5 h-2.5 border-b-2 border-l-2 ${primaryLocked ? 'border-red-300' : 'border-emerald-200'}`} />
          <span className={`absolute -bottom-1 -right-1 w-2.5 h-2.5 border-b-2 border-r-2 ${primaryLocked ? 'border-red-300' : 'border-emerald-200'}`} />
          <Crosshair className={`w-3.5 h-3.5 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 ${primaryLocked ? 'text-red-400' : 'text-emerald-300'}`} />
        </div>
        <div
          style={{ opacity: primaryLocked ? 0 : 1 }}
          className="w-12 h-1 rounded-full bg-black/70 border border-emerald-400/50 overflow-hidden"
        >
          <div style={{ width: `${primaryPct}%` }} className="h-full bg-emerald-400 transition-[width] duration-75" />
        </div>
        <span
          style={{ opacity: hud.missileHud.targetLabel ? 1 : 0 }}
          className={`text-[8.5px] font-bold px-1.5 py-0.5 rounded bg-slate-950/85 border whitespace-nowrap ${
            primaryLocked ? 'text-red-200 border-red-400/70' : 'text-emerald-200 border-emerald-400/60'
          }`}
        >
          {hud.missileHud.targetLabel || ' '}
        </span>
      </div>

      {/* Pooled Box 2: Secondary Closest Target Tracking Bracket (GPU translate3d, max 2 targets) */}
      <div
        data-testid="f16-secondary-lock-box"
        style={{
          left: 0,
          top: 0,
          transform: `translate3d(calc(${secTarget?.screenX ?? 50}vw - 50%), calc(${secTarget?.screenY ?? 50}vh - 50%), 0)`,
          opacity: secondaryActive ? 0.85 : 0,
          visibility: secondaryActive ? 'visible' : 'hidden',
          willChange: 'transform',
        }}
        className="pointer-events-none fixed z-20 flex flex-col items-center gap-0.5"
      >
        <div className="relative w-10 h-10 border border-dashed border-emerald-300/85 bg-emerald-950/15 flex items-center justify-center">
          <div className="w-1.5 h-1.5 rounded-full bg-emerald-300/90" />
        </div>
        <span className="text-[8px] font-bold px-1 py-0.5 rounded bg-slate-950/80 border border-emerald-400/45 text-emerald-200 whitespace-nowrap">
          {secTarget?.label || ' '}
        </span>
      </div>

      {/* Flashing Red Radar Missile Lock Alert / Airspace / Stall Warnings */}
      {(hud.missileLockWarning || hud.outOfAirspace || hud.stalling || hud.refueling) && (
        <div
          dir="rtl"
          role="alert"
          className="pointer-events-none fixed top-14 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5"
        >
          {hud.missileLockWarning && (
            <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-red-950/95 border-2 border-red-400 text-red-100 shadow-[0_0_24px_rgba(239,68,68,0.85)] animate-[pulse_0.45s_ease-in-out_infinite]">
              <AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5 text-red-300 shrink-0" />
              <span className="text-xs sm:text-sm font-black tracking-wide whitespace-nowrap">
                تحذير: صاروخ موجه! (MISSILE LOCK!)
              </span>
            </div>
          )}
          {hud.outOfAirspace && (
            <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-amber-950/95 border-2 border-amber-400 text-amber-100 shadow-lg">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="text-xs sm:text-sm font-black whitespace-nowrap">
                خارج المجال الجوي - جارٍ الالتفاف التلقائي
              </span>
            </div>
          )}
          {hud.stalling && (
            <div className="flex items-center gap-2 px-3 py-1 rounded-lg bg-red-950/95 border border-red-400 text-red-200 shadow-lg">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <span className="text-xs font-black tracking-wider whitespace-nowrap">
                تحذير سرعة الانهيار! (STALL — اخفض المقدمة)
              </span>
            </div>
          )}
          {hud.refueling && (
            <div className="px-3 py-1 rounded-lg bg-emerald-950/95 border border-emerald-400 text-emerald-200 text-xs font-black shadow-lg whitespace-nowrap">
              تزود بالوقود والذخيرة فوق القاعدة...
            </div>
          )}
        </div>
      )}

      {isDefaultLayout ? (
        <>
          {/* Top-Left Vertical Stack: Radar + Speed/Alt/Fuel Telemetry, with CAMERA cleanly below */}
          <div
            style={{
              top: 'max(16px, var(--sat))',
              left: 'max(16px, var(--sal))',
              gap: '8px',
            }}
            className="pointer-events-none fixed z-20 flex flex-col items-start"
          >
            {renderRadarBlock(true)}
            {renderSwitchCameraBtn(true)}
          </div>

          {/* Left Bottom: Flight Stick + Throttle Dock */}
          <div
            style={{
              left: 'max(24px, var(--sal))',
              bottom: 'max(24px, var(--sab))',
              gap: '14px',
            }}
            className="pointer-events-none fixed z-20 flex items-end"
          >
            {renderPitchRollStick(true)}
            {renderThrottleControls(true)}
          </div>

          {/* Bottom-Right Two Parallel Circular Columns (right: 24px, bottom: 24px):
              Left Column: GEAR, FLARES, FIRE MG
              Right Column: EJECT, AIM-9X/AGM-65, MISSILE */}
          <div
            style={{
              right: 'max(24px, var(--sar))',
              bottom: 'max(24px, var(--sab))',
              gap: '14px',
            }}
            className="pointer-events-none fixed z-20 flex items-end"
          >
            <div style={{ gap: '8px' }} className="flex flex-col items-center">
              {renderLandingGearBtn(true)}
              {renderFlaresBtn(true)}
              {renderFireMgBtn(true)}
            </div>
            <div style={{ gap: '8px' }} className="flex flex-col items-center">
              {renderEjectBtn(true)}
              {renderMissileTypeBtn(true)}
              {renderFireMissileBtn(true)}
            </div>
          </div>
        </>
      ) : (
        <>
          {renderRadarBlock(false)}
          {renderPitchRollStick(false)}
          {renderThrottleControls(false)}
          {renderSwitchCameraBtn(false)}
          {renderEjectBtn(false)}
          {renderLandingGearBtn(false)}
          {renderFlaresBtn(false)}
          {renderFireMgBtn(false)}
          {renderMissileTypeBtn(false)}
          {renderFireMissileBtn(false)}
        </>
      )}
    </div>
  );
};
