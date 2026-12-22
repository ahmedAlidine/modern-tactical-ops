import React, { useEffect, useRef } from 'react';
import {
  Battery,
  Crosshair,
  Eye,
  Pause,
  Radio,
  Search,
  SwitchCamera,
  Wifi,
} from 'lucide-react';
import { DroneHudSnapshot, PlayerControlsBridge } from '../types/controls';
import {
  ControlLayoutConfig,
  DEFAULT_CONTROL_LAYOUT,
  DRONE_20_9_ANCHORS,
  DroneControlId,
  getControlFixedStyle,
  isDefaultDroneControlItem,
  isPortraitNarrowViewport,
} from '../utils/controlLayout';
import {
  makeMultiTouchTapProps,
  safeSetPointerCapture,
} from '../utils/multiTouch';
import { useViewportSize } from '../utils/useViewportSize';

interface DroneFpvOverlayProps {
  hud: DroneHudSnapshot;
  controlsRef: React.MutableRefObject<PlayerControlsBridge>;
  onLaunch: () => void;
  onFireAndForget: () => void;
  onTogglePause?: () => void;
  onReturnToTruck?: () => void;
  isPaused?: boolean;
  layout?: ControlLayoutConfig['drone'];
}

export const BoostThrustIcon: React.FC<{ className?: string }> = ({
  className = 'w-8 h-8',
}) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M8 14l8-8 8 8" />
    <path d="M8 22l8-8 8 8" />
    <path d="M16 14v12" strokeOpacity="0.85" />
  </svg>
);

export const GuidedMissileIcon: React.FC<{ className?: string }> = ({
  className = 'w-7 h-7',
}) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {/* Angled guided missile body */}
    <path
      d="M25 7c-3.8.4-7.6 2-10.7 5.1L8.5 17.9l5.6 5.6 5.8-5.8C23 14.6 24.6 10.8 25 7z"
      fill="currentColor"
      fillOpacity="0.22"
    />
    <path d="M25 7c-3.8.4-7.6 2-10.7 5.1L8.5 17.9l5.6 5.6 5.8-5.8C23 14.6 24.6 10.8 25 7z" />
    {/* Tail fins */}
    <path d="M10.5 15.9l-4.2-.6-1.8 1.8 3.6 2.8" />
    <path d="M16.1 21.5l.6 4.2-1.8 1.8-2.8-3.6" />
    {/* Exhaust pulse */}
    <path d="M6.5 25.5l2.5-2.5" strokeWidth="2.4" />
  </svg>
);

/**
 * Lightweight 0.5s FPV radio static interference canvas shown after drone impact
 * before seamlessly handing control back to the truck or soldier.
 */
const StaticNoiseCanvas: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const w = 180;
    const h = 100;
    canvas.width = w;
    canvas.height = h;
    const img = ctx.createImageData(w, h);
    const data = img.data;

    const renderNoise = () => {
      for (let i = 0; i < data.length; i += 4) {
        const v = Math.random() > 0.14 ? Math.floor(Math.random() * 255) : 12;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = 245;
      }
      ctx.putImageData(img, 0, 0);
      rafId = requestAnimationFrame(renderNoise);
    };
    renderNoise();
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div
      data-testid="drone-static-overlay"
      className="pointer-events-none fixed inset-0 z-40 flex flex-col items-center justify-center bg-black overflow-hidden"
    >
      <canvas
        ref={canvasRef}
        className="w-full h-full object-cover opacity-90"
        style={{ imageRendering: 'pixelated' }}
      />
      <div
        dir="ltr"
        className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center"
        style={{ backgroundColor: 'rgba(0,0,0,0.22)' }}
      >
        <div className="px-4 py-1.5 rounded bg-black/80 border border-red-500/80 font-mono text-sm sm:text-lg font-black tracking-[0.22em] text-red-400">
          SIGNAL LOST
        </div>
        <span
          dir="rtl"
          className="text-xs font-bold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]"
        >
          انقطع الاتصال — جاري العودة للمركبة...
        </span>
      </div>
    </div>
  );
};

const COMPASS_LABELS: Record<number, string> = {
  0: 'N',
  45: 'NE',
  90: 'E',
  135: 'SE',
  180: 'S',
  225: 'SW',
  270: 'W',
  315: 'NW',
};

const DigitalCompassBar: React.FC<{ headingDeg: number }> = ({ headingDeg }) => {
  const normalized = ((headingDeg % 360) + 360) % 360;
  const centerTick = Math.round(normalized / 15) * 15;
  const offsetDeg = normalized - centerTick;
  const pxPerDeg = 2.4;

  const ticks: number[] = [];
  for (let d = -60; d <= 60; d += 15) {
    ticks.push(centerTick + d);
  }

  return (
    <div
      dir="ltr"
      aria-hidden="true"
      className="pointer-events-none flex flex-col items-center select-none"
    >
      <div className="relative w-56 sm:w-72 h-6 overflow-hidden">
        <div
          className="absolute inset-y-0 left-1/2 flex items-end"
          style={{
            transform: `translateX(${-offsetDeg * pxPerDeg}px)`,
          }}
        >
          {ticks.map((rawDeg) => {
            const mod = ((rawDeg % 360) + 360) % 360;
            const relPx = (rawDeg - centerTick) * pxPerDeg;
            const cardinal = COMPASS_LABELS[mod];
            const isMajor = mod % 45 === 0;
            return (
              <div
                key={rawDeg}
                style={{ left: `${relPx}px` }}
                className="absolute bottom-0 -translate-x-1/2 flex flex-col items-center"
              >
                <span
                  className={`font-mono leading-none mb-0.5 tabular-nums ${
                    isMajor
                      ? 'text-[10px] font-black text-emerald-300'
                      : 'text-[8px] font-semibold text-emerald-200/75'
                  }`}
                >
                  {cardinal ?? mod}
                </span>
                <div
                  className={`w-px ${
                    isMajor ? 'h-2 bg-emerald-300' : 'h-1.5 bg-emerald-300/60'
                  }`}
                />
              </div>
            );
          })}
        </div>
        <div className="absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-black/45 to-transparent" />
        <div className="absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-black/45 to-transparent" />
      </div>
      {/* Center Heading Readout */}
      <div className="flex flex-col items-center -mt-0.5">
        <div className="w-0 h-0 border-l-[4px] border-r-[4px] border-b-[5px] border-l-transparent border-r-transparent border-b-emerald-300" />
        <span className="mt-0.5 px-1.5 py-0.5 rounded bg-black/55 border border-emerald-400/50 font-mono text-[10px] font-black text-emerald-200 tabular-nums leading-none">
          {String(Math.round(normalized)).padStart(3, '0')}°
        </span>
      </div>
    </div>
  );
};

const VerticalAltitudeLadder: React.FC<{ altitudeM: number }> = ({ altitudeM }) => {
  const alt = Math.max(0, Math.round(altitudeM));
  const baseStep = Math.floor(alt / 10) * 10;
  const ticks = [baseStep + 20, baseStep + 10, baseStep, Math.max(0, baseStep - 10), Math.max(0, baseStep - 20)];

  return (
    <div
      dir="ltr"
      aria-hidden="true"
      className="pointer-events-none flex items-center gap-1.5 select-none"
    >
      {/* Vertical scale bar & ticks */}
      <div className="relative h-28 sm:h-36 w-10 border-r border-emerald-300/65 flex flex-col justify-between py-1 pr-1.5">
        {ticks.map((val, idx) => (
          <div key={`${val}-${idx}`} className="flex items-center justify-end gap-1">
            <span className="font-mono text-[9px] font-bold text-emerald-200/80 tabular-nums leading-none">
              {val}
            </span>
            <span className="w-2 h-px bg-emerald-300/75" />
          </div>
        ))}
      </div>
      {/* Active Altitude Readout */}
      <div className="flex flex-col items-start">
        <span className="text-[8px] font-bold text-emerald-300/90 leading-none mb-0.5">
          ALT
        </span>
        <div className="px-1.5 py-0.5 rounded bg-black/60 border border-emerald-400/70 font-mono text-xs font-black text-white tabular-nums leading-tight shadow">
          {alt}م
        </div>
      </div>
    </div>
  );
};

const VerticalSpeedLadder: React.FC<{ speedKmh: number; boosting: boolean }> = ({
  speedKmh,
  boosting,
}) => {
  const spd = Math.max(0, Math.round(speedKmh));
  const baseStep = Math.floor(spd / 20) * 20;
  const ticks = [baseStep + 40, baseStep + 20, baseStep, Math.max(0, baseStep - 20), Math.max(0, baseStep - 40)];

  return (
    <div
      dir="ltr"
      aria-hidden="true"
      className="pointer-events-none flex items-center gap-1.5 select-none"
    >
      {/* Active Speed Readout */}
      <div className="flex flex-col items-end">
        <span className="text-[8px] font-bold text-emerald-300/90 leading-none mb-0.5">
          SPD
        </span>
        <div
          className={`px-1.5 py-0.5 rounded bg-black/60 border font-mono text-xs font-black tabular-nums leading-tight shadow ${
            boosting
              ? 'border-orange-400 text-orange-300 shadow-[0_0_12px_rgba(249,115,22,0.45)]'
              : 'border-emerald-400/70 text-white'
          }`}
        >
          {spd}
        </div>
      </div>
      {/* Vertical scale bar & ticks */}
      <div className="relative h-28 sm:h-36 w-10 border-l border-emerald-300/65 flex flex-col justify-between py-1 pl-1.5">
        {ticks.map((val, idx) => (
          <div key={`${val}-${idx}`} className="flex items-center justify-start gap-1">
            <span className="w-2 h-px bg-emerald-300/75" />
            <span className="font-mono text-[9px] font-bold text-emerald-200/80 tabular-nums leading-none">
              {val}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const DroneFpvOverlay: React.FC<DroneFpvOverlayProps> = ({
  hud,
  controlsRef,
  onLaunch,
  onFireAndForget,
  onTogglePause,
  isPaused = false,
  layout = DEFAULT_CONTROL_LAYOUT.drone,
}) => {
  const viewport = useViewportSize();
  const lastTouchAtRef = useRef<number>(0);
  const boostPointerIdRef = useRef<number | null>(null);

  // 1. Static Noise Disconnect Flash
  if (hud.phase === 'static') {
    return <StaticNoiseCanvas />;
  }

  // 2. Launching Cinematic Connection Banner
  if (hud.phase === 'launching') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-25 flex flex-col items-center justify-end pb-14"
      >
        <div
          dir="rtl"
          className="px-4 py-2 rounded-lg border border-amber-400/75 text-amber-100 flex items-center gap-2 text-xs sm:text-sm font-bold shadow-lg"
          style={{ backgroundColor: 'rgba(12, 18, 22, 0.9)' }}
        >
          <Radio className="w-4 h-4 text-amber-400" />
          <span>جاري الاتصال بكاميرا المسيرة FPV...</span>
        </div>
      </div>
    );
  }

  // 3. Proximity Launch Button on foot beside ground launcher
  if (hud.phase === 'idle') {
    if (!hud.nearLauncher) return null;
    const isRefilling = hud.dronesLeft <= 0;
    return (
      <div
        dir="rtl"
        className="pointer-events-none fixed left-1/2 -translate-x-1/2 bottom-3 sm:bottom-28 z-30 flex flex-col items-center gap-1"
      >
        <button
          type="button"
          disabled={isRefilling}
          onClick={onLaunch}
          className={`pointer-events-auto min-h-[44px] px-4 py-2.5 rounded-xl border-2 text-xs sm:text-sm font-bold flex items-center gap-2 shadow-xl transition-transform active:scale-95 cursor-pointer ${
            isRefilling
              ? 'bg-[#181a1c]/90 border-amber-500/50 text-amber-200 opacity-90 cursor-not-allowed'
              : 'bg-[#10201a]/95 border-emerald-400 text-emerald-50 hover:bg-[#163026]'
          }`}
        >
          <Crosshair className="w-4 h-4" />
          <span>
            {isRefilling
              ? `إعادة تعبئة المنصة (${Math.ceil(hud.refillSecondsLeft)} ث)`
              : `استخدام / إطلاق مسيرة (${hud.dronesLeft}/${hud.maxDrones})`}
          </span>
        </button>
      </div>
    );
  }

  if (isPaused) {
    return null;
  }

  // 4. Calibrated 20:9 Landscape FPV Drone Interface (Redmi Note 11 Pro+)
  const altM = Math.max(0, Math.round(hud.altitudeM));
  const spdKmh = Math.max(0, Math.round(hud.speedKmh));
  const signalPct = Math.max(
    0,
    Math.min(100, hud.signalPct ?? Math.round((1 - hud.distanceFromBaseM / 350) * 100))
  );
  const batteryPct = Math.max(
    0,
    Math.min(
      100,
      hud.batteryPct ?? Math.round(((hud.batterySecondsLeft ?? 90) / 90) * 100)
    )
  );
  const batteryLow = batteryPct <= 25;
  const staticLevel = Math.max(0, Math.min(1, hud.staticLevel ?? 0));
  const crosshairHex = '#4ade80';
  const pitchOffsetPx = Math.max(-24, Math.min(24, Math.round(hud.pitchDeg * 0.45)));

  const setBoost = (active: boolean) => {
    controlsRef.current.droneBoost = active;
  };

  const toggleThermal = () => {
    controlsRef.current.droneThermalToggleRequested = true;
  };

  const toggleZoom = () => {
    controlsRef.current.droneZoomToggleRequested = true;
  };

  const toggleCamera = () => {
    controlsRef.current.droneCameraToggleRequested = true;
  };

  const isThirdPerson = Boolean(hud.thirdPerson);

  const isPortrait = isPortraitNarrowViewport(viewport.width, viewport.height);

  const getDroneButtonStyle = (id: DroneControlId): React.CSSProperties => {
    const anchor = DRONE_20_9_ANCHORS[id];
    const item = layout[id] ?? DEFAULT_CONTROL_LAYOUT.drone[id];
    if (!isPortrait && isDefaultDroneControlItem(id, item)) {
      return {
        position: 'fixed',
        right: `calc(${anchor.rightPx}px + var(--sar))`,
        bottom: `calc(${anchor.bottomPx}px + var(--sab))`,
        width: `${anchor.sizePx}px`,
        height: `${anchor.sizePx}px`,
        opacity: item.opacity,
      };
    }
    return {
      ...getControlFixedStyle(item, { tab: 'drone', id, viewport }),
      width: `${anchor.sizePx}px`,
      height: `${anchor.sizePx}px`,
    };
  };

  const barGradient = batteryLow
    ? 'linear-gradient(90deg, #dc2626 0%, #f87171 100%)'
    : 'linear-gradient(90deg, #16a34a 0%, #22c55e 55%, #4ade80 100%)';

  return (
    <div
      data-testid="drone-fpv-overlay"
      className="pointer-events-none fixed inset-0 z-25 flex items-center justify-center overflow-hidden select-none"
      style={{
        background: hud.thermalVision
          ? 'radial-gradient(ellipse 84% 82% at 50% 50%, rgba(0,0,0,0) 56%, rgba(8,14,20,0.62) 100%)'
          : isThirdPerson
            ? 'radial-gradient(ellipse 92% 90% at 50% 50%, rgba(0,0,0,0) 72%, rgba(4,10,12,0.22) 100%)'
            : 'radial-gradient(ellipse 82% 80% at 50% 50%, rgba(0,0,0,0) 56%, rgba(4,10,12,0.52) 100%)',
      }}
    >
      {/* Subtle FPV Video Scanlines */}
      {!isThirdPerson && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'repeating-linear-gradient(to bottom, rgba(220,255,235,0.09) 0px, rgba(220,255,235,0.09) 1px, transparent 1px, transparent 4px)',
          }}
        />
      )}

      {/* Progressive Signal Static Noise Overlay near 350m Range Limit */}
      {staticLevel > 0.02 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            opacity: staticLevel * 0.72,
            backgroundImage:
              'repeating-linear-gradient(0deg, rgba(255,255,255,0.28) 0px, rgba(0,0,0,0.55) 2px, rgba(255,255,255,0.18) 3px, transparent 5px)',
          }}
        />
      )}

      {/* Calibrated 20:9 Landscape HUD Container */}
      <div
        data-testid="drone-hud-container"
        style={{
          aspectRatio: '20 / 9',
          width: '100%',
          height: '100%',
          paddingLeft: 'max(24px, var(--safe-left, 24px))',
          paddingRight: 'max(24px, var(--safe-right, 24px))',
          paddingTop: 'max(14px, var(--safe-top, 14px))',
          paddingBottom: 'max(14px, var(--safe-bottom, 14px))',
        }}
        className="pointer-events-none relative flex flex-col justify-between"
      >
        {/* Top Row: Top-Left Pause + Title/Telemetry & Top-Center Battery/Signal Bar */}
        <div className="relative flex items-start justify-between w-full">
          {/* Top-Left: Pause Button + Arabic Drone Title & Live Telemetry */}
          <div dir="ltr" className="flex items-start gap-2.5 sm:gap-3 z-30">
            {onTogglePause && (
              <button
                type="button"
                data-testid="drone-pause-btn"
                {...makeMultiTouchTapProps(onTogglePause, lastTouchAtRef)}
                aria-label="إيقاف مؤقت"
                className="pointer-events-auto hud-glass-btn w-11 h-11 rounded-xl text-white hover:border-white/50 active:scale-90 transition-transform touch-none select-none flex items-center justify-center cursor-pointer shrink-0"
              >
                <Pause className="w-5 h-5" />
              </button>
            )}

            <div
              dir="rtl"
              data-testid="drone-top-left-telemetry"
              className="pointer-events-none flex flex-col items-start text-right pt-0.5 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]"
            >
              <div className="text-sm sm:text-base font-extrabold text-white leading-tight whitespace-nowrap">
                مسيرة شاهد 136
              </div>
              <div className="mt-0.5 text-[11px] sm:text-xs font-bold text-white/95 tabular-nums whitespace-nowrap">
                الارتفاع: {altM}م • السرعة: {spdKmh}كم/س • الإشارة: {signalPct}%
              </div>
            </div>
          </div>

          {/* Top-Center: Battery & Signal Progress Bar + Digital Compass */}
          <div
            data-testid="drone-top-center-battery"
            className="pointer-events-none absolute left-1/2 -translate-x-1/2 top-0 flex flex-col items-center gap-1.5 z-20"
          >
            <div className="flex flex-col items-center px-3 py-1 rounded-xl bg-black/70 border border-white/20 shadow-[0_6px_18px_rgba(0,0,0,0.5)]">
              <div
                dir="rtl"
                className="flex items-center gap-1.5 text-[11px] sm:text-xs font-extrabold text-white whitespace-nowrap tabular-nums"
              >
                <Battery
                  className={`w-3.5 h-3.5 shrink-0 ${
                    batteryLow ? 'text-red-400' : 'text-emerald-400'
                  }`}
                />
                <span>{batteryPct}% / مسيرة شاهد 136</span>
                <Wifi
                  className={`w-3.5 h-3.5 shrink-0 ${
                    signalPct <= 25 ? 'text-amber-300' : 'text-emerald-400'
                  }`}
                />
              </div>
              <div className="mt-1 w-44 sm:w-56 h-2 rounded-full bg-black/65 border border-white/25 overflow-hidden p-[1px]">
                <div
                  style={{
                    width: `${batteryPct}%`,
                    background: barGradient,
                    boxShadow: batteryLow
                      ? '0 0 10px rgba(239,68,68,0.65)'
                      : '0 0 10px rgba(74,222,128,0.6)',
                  }}
                  className="h-full rounded-full transition-[width] duration-200"
                />
              </div>
            </div>

            <DigitalCompassBar headingDeg={hud.headingDeg} />
          </div>

          {/* Right Spacer (keeps top-right clear, no extra Exit button) */}
          <div className="w-11 h-11" aria-hidden="true" />
        </div>

        {/* Middle Row: Left Vertical Altitude Ladder & Right Vertical Speed Ladder */}
        <div className="relative flex-1 w-full flex items-center justify-between">
          <div className="pointer-events-none flex items-center">
            <VerticalAltitudeLadder altitudeM={altM} />
          </div>

          <div className="pointer-events-none flex items-center -translate-y-6 sm:-translate-y-8">
            <VerticalSpeedLadder speedKmh={spdKmh} boosting={hud.boosting} />
          </div>
        </div>
      </div>

      {/* Center Green Optical Targeting Reticle */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
      >
        <div className="relative w-40 h-40 sm:w-48 sm:h-48 flex items-center justify-center">
          {/* Corner Brackets */}
          <div
            className="absolute top-3 left-3 w-5 h-5 border-t-2 border-l-2"
            style={{ borderColor: crosshairHex }}
          />
          <div
            className="absolute top-3 right-3 w-5 h-5 border-t-2 border-r-2"
            style={{ borderColor: crosshairHex }}
          />
          <div
            className="absolute bottom-3 left-3 w-5 h-5 border-b-2 border-l-2"
            style={{ borderColor: crosshairHex }}
          />
          <div
            className="absolute bottom-3 right-3 w-5 h-5 border-b-2 border-r-2"
            style={{ borderColor: crosshairHex }}
          />

          {/* SVG Precision Crosshair Grid + Pitch Bar */}
          <svg
            viewBox="0 0 160 160"
            className="w-full h-full drop-shadow-[0_0_6px_rgba(74,222,128,0.5)]"
          >
            {/* Horizontal stadia arms */}
            <line x1="20" y1="80" x2="64" y2="80" stroke={crosshairHex} strokeWidth="1.5" strokeOpacity="0.9" />
            <line x1="96" y1="80" x2="140" y2="80" stroke={crosshairHex} strokeWidth="1.5" strokeOpacity="0.9" />
            {/* Vertical stadia arms */}
            <line x1="80" y1="20" x2="80" y2="64" stroke={crosshairHex} strokeWidth="1.5" strokeOpacity="0.9" />
            <line x1="80" y1="96" x2="80" y2="140" stroke={crosshairHex} strokeWidth="1.5" strokeOpacity="0.9" />
            {/* Stadia sub-ticks */}
            {[36, 48, 112, 124].map((p) => (
              <React.Fragment key={p}>
                <line x1={p} y1="77" x2={p} y2="83" stroke={crosshairHex} strokeWidth="1.1" strokeOpacity="0.7" />
                <line x1="77" y1={p} x2="83" y2={p} stroke={crosshairHex} strokeWidth="1.1" strokeOpacity="0.7" />
              </React.Fragment>
            ))}
            {/* Subtle dynamic pitch horizon cues */}
            <g transform={`translate(0, ${pitchOffsetPx})`}>
              <line x1="46" y1="80" x2="58" y2="80" stroke="#86efac" strokeWidth="1.2" strokeOpacity="0.55" />
              <line x1="102" y1="80" x2="114" y2="80" stroke="#86efac" strokeWidth="1.2" strokeOpacity="0.55" />
            </g>
            {/* Center targeting circle + dot */}
            <circle cx="80" cy="80" r="14" fill="none" stroke={crosshairHex} strokeWidth="1.3" strokeOpacity="0.75" />
            <circle cx="80" cy="80" r="2.2" fill={crosshairHex} />
          </svg>

          {(hud.spottedCount ?? 0) > 0 && (
            <span
              dir="rtl"
              className="absolute -bottom-5 px-2 py-0.5 rounded bg-red-950/90 border border-red-400/80 text-[10px] font-extrabold text-red-100 whitespace-nowrap"
            >
              تم رصد {hud.spottedCount}
            </span>
          )}
        </div>
      </div>

      {/* Right-Thumb 4 Calibrated Circular Action Buttons (20:9 Redmi Note 11 Pro+) */}
      {/* 1. Boost Button (86px, bottom: 24px, right: 28px) */}
      <div
        style={getDroneButtonStyle('boost')}
        className="pointer-events-auto z-30 flex flex-col items-center justify-center"
      >
        <button
          type="button"
          data-testid="drone-boost-btn"
          onPointerDown={(e) => {
            e.stopPropagation();
            if (boostPointerIdRef.current !== null) return;
            boostPointerIdRef.current = e.pointerId;
            safeSetPointerCapture(e.currentTarget, e.pointerId);
            setBoost(true);
          }}
          onPointerUp={(e) => {
            if (boostPointerIdRef.current !== e.pointerId) return;
            e.stopPropagation();
            boostPointerIdRef.current = null;
            setBoost(false);
          }}
          onPointerCancel={(e) => {
            if (boostPointerIdRef.current !== e.pointerId) return;
            boostPointerIdRef.current = null;
            setBoost(false);
          }}
          onLostPointerCapture={(e) => {
            if (boostPointerIdRef.current !== e.pointerId) return;
            boostPointerIdRef.current = null;
            setBoost(false);
          }}
          onContextMenu={(e) => e.preventDefault()}
          aria-pressed={hud.boosting}
          aria-label="زيادة سرعة"
          className={`w-full h-full rounded-full border-2 flex items-center justify-center transition-transform active:scale-90 touch-none select-none cursor-pointer ${
            hud.boosting
              ? 'bg-gradient-to-b from-orange-500/90 to-red-700/95 border-amber-200 text-white shadow-[0_0_28px_rgba(249,115,22,0.95)]'
              : 'bg-[#12161c]/88 border-orange-400 text-orange-300 shadow-[0_0_22px_rgba(249,115,22,0.62)] hover:brightness-110'
          }`}
        >
          <BoostThrustIcon className="w-9 h-9" />
        </button>
        <span
          dir="rtl"
          className="pointer-events-none absolute top-full mt-1 left-1/2 -translate-x-1/2 text-[10px] font-extrabold text-orange-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] whitespace-nowrap leading-none"
        >
          زيادة سرعة
        </span>
      </div>

      {/* 2. Fire & Forget Button (72px, bottom: 28px, right: 132px) */}
      <div
        style={getDroneButtonStyle('fireAndForget')}
        className="pointer-events-auto z-30 flex flex-col items-center justify-center"
      >
        <button
          type="button"
          data-testid="drone-fire-forget-btn"
          {...makeMultiTouchTapProps(onFireAndForget, lastTouchAtRef)}
          aria-label="أطلق واترك"
          className="w-full h-full rounded-full border-2 border-cyan-400 bg-[#0d1922]/88 text-cyan-200 flex items-center justify-center shadow-[0_0_22px_rgba(34,211,238,0.6)] hover:brightness-110 active:scale-90 transition-transform touch-none select-none cursor-pointer"
        >
          <GuidedMissileIcon className="w-8 h-8" />
        </button>
        <span
          dir="rtl"
          className="pointer-events-none absolute top-full mt-1 left-1/2 -translate-x-1/2 text-[10px] font-extrabold text-cyan-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] whitespace-nowrap leading-none"
        >
          أطلق واترك
        </span>
      </div>

      {/* 3. Thermal Vision Button (64px, bottom: 126px, right: 36px) */}
      <div
        style={getDroneButtonStyle('thermal')}
        className="pointer-events-auto z-30 flex flex-col items-center justify-center"
      >
        <button
          type="button"
          data-testid="drone-thermal-btn"
          {...makeMultiTouchTapProps(toggleThermal, lastTouchAtRef)}
          aria-pressed={hud.thermalVision}
          aria-label="رؤية حرارية"
          className={`w-full h-full rounded-full border-2 flex items-center justify-center active:scale-90 transition-transform touch-none select-none cursor-pointer ${
            hud.thermalVision
              ? 'bg-amber-400/92 border-amber-100 text-stone-950 shadow-[0_0_24px_rgba(251,191,36,0.9)]'
              : 'bg-[#161510]/88 border-amber-400 text-amber-300 shadow-[0_0_18px_rgba(251,191,36,0.58)] hover:brightness-110'
          }`}
        >
          <Eye className="w-7 h-7" />
        </button>
        <span
          dir="rtl"
          className="pointer-events-none absolute top-full mt-1 left-1/2 -translate-x-1/2 text-[10px] font-extrabold text-amber-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] whitespace-nowrap leading-none"
        >
          رؤية حرارية
        </span>
      </div>

      {/* 4. Zoom Button (64px, bottom: 118px, right: 118px) */}
      <div
        style={getDroneButtonStyle('zoom')}
        className="pointer-events-auto z-30 flex flex-col items-center justify-center"
      >
        <button
          type="button"
          data-testid="drone-zoom-btn"
          {...makeMultiTouchTapProps(toggleZoom, lastTouchAtRef)}
          aria-label={`تقريب ${hud.zoomLevel}X`}
          className="relative w-full h-full rounded-full border-2 border-white/90 bg-[#10161d]/88 text-white flex items-center justify-center shadow-[0_0_18px_rgba(255,255,255,0.48)] hover:brightness-110 active:scale-90 transition-transform touch-none select-none cursor-pointer"
        >
          <Search className="w-6 h-6" />
          <span
            dir="ltr"
            data-testid="drone-zoom-badge"
            className="absolute -top-1 -right-1 w-6 h-6 rounded-full bg-white text-slate-950 border border-slate-900 text-[10px] font-black flex items-center justify-center shadow tabular-nums"
          >
            {hud.zoomLevel}X
          </span>
        </button>
        <span
          dir="rtl"
          className="pointer-events-none absolute top-full mt-1 left-1/2 -translate-x-1/2 text-[10px] font-extrabold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] whitespace-nowrap leading-none"
        >
          تقريب {hud.zoomLevel}X
        </span>
      </div>

      {/* 5. Third-Person / FPV Camera Switch Button (60px, bottom: 118px, right: 196px) */}
      <div
        style={getDroneButtonStyle('switchCam')}
        className="pointer-events-auto z-30 flex flex-col items-center justify-center"
      >
        <button
          type="button"
          data-testid="drone-camera-btn"
          {...makeMultiTouchTapProps(toggleCamera, lastTouchAtRef)}
          aria-pressed={isThirdPerson}
          aria-label={isThirdPerson ? 'العودة إلى منظور FPV' : 'كاميرة الشخص الثالث'}
          className={`w-full h-full rounded-full border-2 flex items-center justify-center active:scale-90 transition-transform touch-none select-none cursor-pointer ${
            isThirdPerson
              ? 'bg-emerald-400/92 border-emerald-100 text-stone-950 shadow-[0_0_24px_rgba(52,211,153,0.9)]'
              : 'bg-[#0e1c1a]/88 border-emerald-400 text-emerald-300 shadow-[0_0_18px_rgba(52,211,153,0.55)] hover:brightness-110'
          }`}
        >
          <SwitchCamera className="w-6 h-6" />
        </button>
        <span
          dir="rtl"
          className="pointer-events-none absolute top-full mt-1 left-1/2 -translate-x-1/2 text-[10px] font-extrabold text-emerald-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] whitespace-nowrap leading-none"
        >
          {isThirdPerson ? 'منظور FPV' : 'شخص ثالث'}
        </span>
      </div>
    </div>
  );
};
