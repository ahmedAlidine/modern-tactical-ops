import React, { useMemo } from 'react';

interface SquadCompassStripProps {
  visible: boolean;
  headingDeg: number;
  stamina01: number;
  /** Offset downward when multiplayer objectives bar sits at top-center */
  compactBelowObjectives?: boolean;
  /** Optional subtle context badge (e.g., training hit count or room name) */
  contextLabel?: string;
}

const PX_PER_DEG = 2.6;
const STRIP_MIN_DEG = -180;
const STRIP_MAX_DEG = 540;
const TICK_STEP_DEG = 15;

const CARDINAL_LABELS: Record<number, string> = {
  0: 'N',
  45: 'NE',
  90: 'E',
  135: 'SE',
  180: 'S',
  225: 'SW',
  270: 'W',
  315: 'NW',
};

interface CompassTick {
  deg: number;
  label: string | null;
  isCardinal: boolean;
  isMajor: boolean;
  leftPx: number;
}

/**
 * Ultra-lightweight Squad-style tactical compass bearing strip + auto-fading stamina bar.
 * Moves strictly via GPU-composited `transform: translate3d(...)` with zero backdrop-filter
 * so mobile framerate remains rock-solid at 60 FPS.
 */
export const SquadCompassStrip: React.FC<SquadCompassStripProps> = ({
  visible,
  headingDeg,
  stamina01,
  compactBelowObjectives = false,
  contextLabel,
}) => {
  const ticks = useMemo<CompassTick[]>(() => {
    const list: CompassTick[] = [];
    for (let d = STRIP_MIN_DEG; d <= STRIP_MAX_DEG; d += TICK_STEP_DEG) {
      const norm = ((d % 360) + 360) % 360;
      const cardinal = CARDINAL_LABELS[norm] ?? null;
      const isMajor = norm % 45 === 0;
      const isCardinal = norm % 90 === 0;
      list.push({
        deg: d,
        label: cardinal,
        isCardinal,
        isMajor,
        leftPx: (d - STRIP_MIN_DEG) * PX_PER_DEG,
      });
    }
    return list;
  }, []);

  if (!visible) return null;

  const normHeading = ((Math.round(headingDeg) % 360) + 360) % 360;
  const headingPadded = String(normHeading).padStart(3, '0');
  const clampedStamina = Math.max(0, Math.min(1, stamina01));
  const showStamina = clampedStamina < 0.985;
  const staminaColor =
    clampedStamina < 0.2 ? '#ef4444' : clampedStamina < 0.45 ? '#f59e0b' : '#e5e7eb';

  // Center the active degree inside the strip viewport using GPU translate3d
  const offsetPx = (normHeading - STRIP_MIN_DEG) * PX_PER_DEG;

  return (
    <div
      dir="ltr"
      data-testid="squad-compass-strip"
      style={{
        top: compactBelowObjectives
          ? 'calc(max(12px, var(--sat)) + 44px)'
          : 'max(12px, var(--sat))',
      }}
      className="pointer-events-none fixed left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-0.5 select-none"
    >
      {/* Numeric bearing readout + subtle center hairline */}
      <div className="flex items-center gap-1.5 text-[11px] font-extrabold tracking-widest text-amber-100 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] tabular-nums leading-none">
        <span>{headingPadded}°</span>
        {contextLabel && (
          <span
            dir="rtl"
            className="hidden sm:inline text-[10px] font-bold text-slate-200/85 tracking-normal"
          >
            · {contextLabel}
          </span>
        )}
      </div>

      {/* Sliding bearing tape (GPU translate3d, flat translucent matte backing, zero blur) */}
      <div
        className="relative w-[190px] sm:w-[260px] h-[22px] overflow-hidden rounded-sm border-b border-white/25"
        style={{
          background:
            'linear-gradient(90deg, rgba(12,15,18,0) 0%, rgba(12,15,18,0.52) 18%, rgba(12,15,18,0.58) 50%, rgba(12,15,18,0.52) 82%, rgba(12,15,18,0) 100%)',
        }}
      >
        {/* Center amber caret */}
        <div
          aria-hidden="true"
          className="absolute top-0 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-t-[5px] border-t-amber-300 z-10"
        />

        {/* Wrapped degree scale */}
        <div
          className="absolute top-0 left-1/2 h-full will-change-transform"
          style={{
            transform: `translate3d(${-offsetPx}px, 0, 0)`,
          }}
        >
          {ticks.map((t) => (
            <div
              key={t.deg}
              style={{ left: `${t.leftPx}px` }}
              className="absolute bottom-0 -translate-x-1/2 flex flex-col items-center"
            >
              {t.label ? (
                <span
                  className={`text-[9px] font-black leading-none mb-[1px] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] ${
                    t.isCardinal ? 'text-amber-300' : 'text-slate-100/90'
                  }`}
                >
                  {t.label}
                </span>
              ) : null}
              <span
                className={
                  t.isCardinal
                    ? 'w-[2px] h-[6px] bg-amber-300'
                    : t.isMajor
                      ? 'w-[1.5px] h-[5px] bg-white/85'
                      : 'w-[1px] h-[4px] bg-white/45'
                }
              />
            </div>
          ))}
        </div>
      </div>

      {/* Auto-fading minimalist Squad-style stamina bar */}
      <div
        data-testid="squad-stamina-bar"
        aria-hidden="true"
        className={`w-[120px] sm:w-[156px] h-[3px] rounded-full bg-black/55 overflow-hidden transition-opacity duration-200 ${
          showStamina ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div
          className="h-full origin-left will-change-transform"
          style={{
            backgroundColor: staminaColor,
            transform: `scaleX(${clampedStamina.toFixed(3)})`,
          }}
        />
      </div>
    </div>
  );
};
