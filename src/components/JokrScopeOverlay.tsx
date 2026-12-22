import React, { useState } from 'react';
import { JokrHudSnapshot } from '../types/controls';

interface JokrScopeOverlayProps {
  hud: JokrHudSnapshot;
}

/**
 * FGM-148 Javelin / JOKR Command Launch Unit (CLU)
 * FLIR digital thermal lock-on scope overlay with WHOT / BHOT polarity toggle.
 * Avoids CSS backdrop-filter/backdrop-blur over WebGL for smooth mobile framerate.
 */
export const JokrScopeOverlay: React.FC<JokrScopeOverlayProps> = ({ hud }) => {
  const [polarity, setPolarity] = useState<'WHOT' | 'BHOT'>('WHOT');

  const isLocked = hud.status === 'locked';
  const isLocking = hud.status === 'locking';
  const isTooClose = hud.status === 'too_close';
  const isWhot = polarity === 'WHOT';

  const frameColor = isLocked
    ? '#ff2e2e'
    : isLocking
      ? '#fbbf24'
      : isTooClose
        ? '#f97316'
        : isWhot
          ? '#a7f3d0'
          : '#38bdf8';

  const hudText = isWhot ? '#a7f3c4' : '#bae6fd';
  const pct = Math.max(0, Math.min(100, Math.round(hud.lockProgress * 100)));

  return (
    <div
      aria-hidden="true"
      data-testid="jokr-scope-overlay"
      data-thermal-polarity={polarity}
      className="pointer-events-none fixed inset-0 z-15 flex items-center justify-center overflow-hidden select-none"
      style={{
        background: isWhot
          ? 'radial-gradient(ellipse 68% 68% at 50% 50%, rgba(210, 240, 222, 0.14) 0%, rgba(12, 28, 22, 0.62) 66%, rgba(2, 6, 4, 0.96) 100%)'
          : 'radial-gradient(ellipse 68% 68% at 50% 50%, rgba(14, 26, 42, 0.22) 0%, rgba(6, 12, 22, 0.68) 66%, rgba(1, 4, 8, 0.97) 100%)',
      }}
    >
      {/* Subtle CRT/FLIR digital thermal scanlines */}
      <div
        className="absolute inset-0 opacity-30"
        style={{
          backgroundImage: isWhot
            ? 'repeating-linear-gradient(to bottom, rgba(160,255,190,0.09) 0px, rgba(160,255,190,0.09) 1px, transparent 1px, transparent 4px)'
            : 'repeating-linear-gradient(to bottom, rgba(125,211,252,0.09) 0px, rgba(125,211,252,0.09) 1px, transparent 1px, transparent 4px)',
        }}
      />

      {/* Inner CLU Digital Viewfinder Bezel */}
      <div
        className="relative w-[min(86vw,680px)] h-[min(72vh,460px)] rounded-xl border-2 flex flex-col justify-between p-3 sm:p-4"
        style={{
          borderColor: isLocked
            ? 'rgba(255, 62, 62, 0.72)'
            : isWhot
              ? 'rgba(130, 210, 160, 0.48)'
              : 'rgba(56, 189, 248, 0.48)',
          boxShadow: isWhot
            ? '0 0 0 9999px rgba(2, 7, 5, 0.85), inset 0 0 42px rgba(0, 0, 0, 0.56)'
            : '0 0 0 9999px rgba(2, 5, 10, 0.87), inset 0 0 46px rgba(0, 0, 0, 0.64)',
        }}
      >
        {/* Top CLU Telemetry Row */}
        <div
          dir="ltr"
          className="flex items-start justify-between text-[10px] sm:text-xs font-mono font-bold tracking-wider"
          style={{ color: hudText }}
        >
          <div className="flex items-center gap-2">
            <div className="flex flex-col gap-0.5">
              <span>CLU · FLIR {polarity}</span>
              <span className="text-[9px] sm:text-[10px] opacity-80">
                FGM-148 JOKR
              </span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPolarity((p) => (p === 'WHOT' ? 'BHOT' : 'WHOT'));
              }}
              className="pointer-events-auto px-1.5 py-0.5 rounded border border-current/45 bg-black/50 text-[9px] hover:bg-white/15 cursor-pointer"
              title="تبديل النمط الحراري"
            >
              {isWhot ? 'BHOT' : 'WHOT'}
            </button>
          </div>
          <div
            className="px-2.5 py-0.5 rounded border text-center"
            style={{
              borderColor: isLocked ? '#ff3b3b' : 'rgba(167,243,196,0.45)',
              backgroundColor: isLocked
                ? 'rgba(185, 20, 20, 0.48)'
                : 'rgba(8, 24, 20, 0.72)',
              color: isLocked ? '#ffdddd' : hudText,
            }}
          >
            TOP-ATTACK
          </div>
          <div className="flex flex-col items-end gap-0.5">
            <span>RNG 600M</span>
            <span className="text-[9px] sm:text-[10px] opacity-80">
              MIN 15M
            </span>
          </div>
        </div>

        {/* Center Thermal Lock-On Tracking Gate */}
        <div className="relative flex-1 flex items-center justify-center">
          {/* Outer CLU reticle ticks */}
          <div
            className="absolute w-[82%] h-px"
            style={{
              backgroundColor: isWhot
                ? 'rgba(158, 230, 184, 0.28)'
                : 'rgba(125, 211, 252, 0.28)',
            }}
          />
          <div
            className="absolute h-[82%] w-px"
            style={{
              backgroundColor: isWhot
                ? 'rgba(158, 230, 184, 0.28)'
                : 'rgba(125, 211, 252, 0.28)',
            }}
          />

          {/* Main Tracking Gate Box */}
          <div
            className={`relative w-36 h-28 sm:w-44 sm:h-32 transition-transform duration-150 ${
              isLocked
                ? 'scale-95'
                : isLocking
                  ? 'scale-100 animate-pulse'
                  : 'scale-105'
            }`}
            style={{
              boxShadow: isLocked
                ? '0 0 26px rgba(255, 42, 42, 0.6), inset 0 0 16px rgba(255, 42, 42, 0.28)'
                : isLocking
                  ? '0 0 16px rgba(251, 191, 36, 0.4)'
                  : 'none',
            }}
          >
            {/* 4 Corner Brackets */}
            <div
              className="absolute top-0 left-0 w-7 h-7 border-t-[3px] border-l-[3px]"
              style={{ borderColor: frameColor }}
            />
            <div
              className="absolute top-0 right-0 w-7 h-7 border-t-[3px] border-r-[3px]"
              style={{ borderColor: frameColor }}
            />
            <div
              className="absolute bottom-0 left-0 w-7 h-7 border-b-[3px] border-l-[3px]"
              style={{ borderColor: frameColor }}
            />
            <div
              className="absolute bottom-0 right-0 w-7 h-7 border-b-[3px] border-r-[3px]"
              style={{ borderColor: frameColor }}
            />

            {/* Center IR Cross & Dot */}
            <div className="absolute inset-0 flex items-center justify-center">
              <div
                className="absolute w-6 h-px"
                style={{ backgroundColor: frameColor, opacity: 0.7 }}
              />
              <div
                className="absolute h-6 w-px"
                style={{ backgroundColor: frameColor, opacity: 0.7 }}
              />
              <div
                className="w-2 h-2 rounded-full"
                style={{
                  backgroundColor: frameColor,
                  boxShadow: `0 0 8px ${frameColor}`,
                }}
              />
            </div>
          </div>

          {/* Floating Status Label ABOVE Box */}
          <div
            dir="ltr"
            className="absolute top-[11%] sm:top-[13%] flex flex-col items-center gap-1"
          >
            {isLocked && (
              <div
                className="px-3 py-0.5 rounded font-mono font-black text-sm sm:text-base tracking-[0.22em] border"
                style={{
                  backgroundColor: 'rgba(205, 18, 18, 0.88)',
                  borderColor: '#ff7070',
                  color: '#ffffff',
                  boxShadow: '0 0 20px rgba(255, 38, 38, 0.7)',
                }}
              >
                LOCKED
              </div>
            )}
            {isLocking && (
              <div className="flex flex-col items-center gap-1">
                <span className="font-mono text-xs sm:text-sm font-bold tracking-widest text-amber-300">
                  LOCKING {pct}%
                </span>
                <div className="w-28 h-1.5 rounded-full bg-black/65 border border-amber-400/55 overflow-hidden">
                  <div
                    className="h-full bg-amber-400"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            )}
            {isTooClose && (
              <div className="px-2.5 py-0.5 rounded bg-orange-900/85 border border-orange-400/85 font-mono text-[11px] font-bold text-orange-100">
                TOO CLOSE (&lt;15M)
              </div>
            )}
            {!isLocked && !isLocking && !isTooClose && (
              <span
                className="font-mono text-[10px] sm:text-xs font-semibold tracking-widest opacity-85"
                style={{ color: hudText }}
              >
                CLU THERMAL SCAN...
              </span>
            )}
          </div>

          {/* Live Target Label & Laser Rangefinder BELOW Box */}
          <div
            dir="ltr"
            className="absolute bottom-[10%] sm:bottom-[12%] flex flex-col items-center gap-0.5"
          >
            <div
              className="px-2.5 py-0.5 rounded font-mono text-xs sm:text-sm font-bold tracking-wider border"
              style={{
                backgroundColor: 'rgba(4, 14, 9, 0.8)',
                borderColor: isLocked
                  ? 'rgba(255,70,70,0.8)'
                  : 'rgba(158,230,184,0.38)',
                color: isLocked ? '#fecaca' : hudText,
              }}
            >
              DIST:{' '}
              {hud.distanceM > 0 ? `${Math.round(hud.distanceM)} m` : '--- m'}
            </div>
            {hud.targetLabel && (
              <span
                dir="rtl"
                className="text-[11px] sm:text-xs font-bold drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
                style={{ color: isLocked ? '#fca5a5' : '#fde68a' }}
              >
                {hud.targetLabel}
              </span>
            )}
          </div>
        </div>

        {/* Bottom Status Indicators Row */}
        <div
          dir="ltr"
          className="flex items-end justify-between text-[9px] sm:text-[10px] font-mono font-bold tracking-wider"
          style={{ color: hudText }}
        >
          <span>SEEKER: {isLocked ? 'HOT' : isLocking ? 'ACQ' : 'COOL'}</span>
          <span style={{ color: isLocked ? '#fca5a5' : hudText }}>
            {isLocked ? 'READY TO FIRE' : 'LOCK REQUIRED'}
          </span>
          <span>MODE: DIR/TOP</span>
        </div>
      </div>
    </div>
  );
};
