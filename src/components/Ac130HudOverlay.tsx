import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Crosshair,
  Eye,
  Flame,
  Lock,
  LogOut,
  Plane,
  ShieldCheck,
} from 'lucide-react';
import {
  Ac130HudSnapshot,
  Ac130WeaponId,
  PlayerControlsBridge,
} from '../types/controls';
import {
  makeMultiTouchTapProps,
  safeSetPointerCapture,
} from '../utils/multiTouch';

interface Ac130HudOverlayProps {
  hud: Ac130HudSnapshot;
  isPaused: boolean;
  controlsRef: React.MutableRefObject<PlayerControlsBridge>;
  onActivateTerminal: () => void;
  onExitGunship: () => void;
}

const WEAPON_OPTIONS: Array<{
  id: Ac130WeaponId;
  label: string;
  subAr: string;
}> = [
  { id: '105mm', label: '105mm', subAr: 'هاوتزر ثقيل' },
  { id: '40mm', label: '40mm', subAr: 'مدفع بوفورز' },
  { id: '25mm', label: '25mm', subAr: 'رشاش دوار' },
];

export const Ac130HudOverlay: React.FC<Ac130HudOverlayProps> = ({
  hud,
  isPaused,
  controlsRef,
  onActivateTerminal,
  onExitGunship,
}) => {
  const lastTouchAtRef = useRef<number>(0);
  const firePointerIdRef = useRef<number | null>(null);
  const [showHitMarker, setShowHitMarker] = useState(false);

  useEffect(() => {
    if (!hud.active || hud.hitMarkerNonce <= 0) {
      setShowHitMarker(false);
      return;
    }
    setShowHitMarker(true);
    const timer = window.setTimeout(() => {
      setShowHitMarker(false);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [hud.active, hud.hitMarkerNonce]);

  if (!hud.active) {
    return (
      <>
        {hud.aiAutopilotActive && (
          <div
            dir="rtl"
            data-testid="ac130-ai-status"
            className="pointer-events-none fixed top-14 left-1/2 -translate-x-1/2 z-25 px-3.5 py-1.5 rounded-lg bg-[#0b131b]/92 border border-amber-400/80 text-amber-200 text-xs font-bold shadow-lg flex items-center gap-2 tabular-nums"
          >
            <Plane className="w-4 h-4 text-amber-400 shrink-0" />
            <span>دعم جوي ذاتي AC-130: {hud.timeLeftSec}ث</span>
          </div>
        )}

        {hud.nearTerminal && (
          <div className="pointer-events-none fixed inset-0 z-25">
            <div className="pointer-events-auto absolute bottom-3 sm:bottom-24 left-1/2 -translate-x-1/2">
              {hud.terminalLockedByOther ? (
                <div
                  dir="rtl"
                  data-testid="ac130-terminal-locked"
                  className="min-h-[44px] flex items-center gap-2.5 px-5 py-2.5 rounded-xl bg-[#1b1012]/95 border-2 border-red-400/85 text-red-100 font-bold text-sm sm:text-base shadow-[0_8px_22px_rgba(0,0,0,0.85)] select-none"
                >
                  <Lock className="w-5 h-5 text-red-400 shrink-0" />
                  <span className="whitespace-nowrap">
                    الطائرة قيد الاستخدام حالياً
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  dir="rtl"
                  data-testid="ac130-terminal-activate"
                  {...makeMultiTouchTapProps(onActivateTerminal, lastTouchAtRef)}
                  className="min-h-[44px] flex items-center gap-2.5 px-5 py-2.5 rounded-xl bg-gradient-to-b from-slate-800 via-slate-900 to-black border-2 border-amber-400 text-amber-50 font-bold text-sm sm:text-base shadow-[0_8px_22px_rgba(0,0,0,0.85)] hover:brightness-110 active:scale-95 transition-transform touch-none select-none cursor-pointer"
                >
                  <Plane className="w-5 h-5 text-amber-400 shrink-0" />
                  <span className="whitespace-nowrap">تشغيل طائرة AC-130</span>
                </button>
              )}
            </div>
          </div>
        )}
      </>
    );
  }

  if (isPaused) return null;

  const isThermal = hud.thermalVision;
  const hudAccentText = isThermal ? 'text-white' : 'text-emerald-200';
  const hudAccentBorder = isThermal ? 'border-white/75' : 'border-emerald-400/65';
  const reticleStroke = isThermal
    ? 'rgba(255,255,255,0.94)'
    : 'rgba(110,231,183,0.92)';

  const handleSelectWeapon = (id: Ac130WeaponId) => {
    controlsRef.current.ac130Weapon = id;
  };

  const handleToggleThermal = () => {
    controlsRef.current.ac130ThermalToggleRequested = true;
  };

  return (
    <div
      data-testid="ac130-gunship-hud"
      className="pointer-events-none fixed inset-0 z-25 overflow-hidden select-none"
      style={{
        background: isThermal
          ? 'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.02) 50%, rgba(0,0,0,0.68) 100%)'
          : 'radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 54%, rgba(4,10,14,0.6) 100%)',
      }}
    >
      {/* Subtle Optical Scanlines */}
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'repeating-linear-gradient(to bottom, rgba(255,255,255,0.08) 0px, rgba(255,255,255,0.08) 1px, transparent 1px, transparent 4px)',
        }}
      />

      {/* Center Military Optical Reticle + Hitmarker */}
      <div className="absolute inset-0 flex items-center justify-center">
        <svg viewBox="0 0 240 240" className="w-48 h-48 sm:w-64 sm:h-64">
          <path
            d="M36 66 V36 H66 M174 36 H204 V66 M36 174 V204 H66 M174 204 H204 V174"
            fill="none"
            stroke={reticleStroke}
            strokeWidth="2"
          />
          <line x1="60" y1="120" x2="104" y2="120" stroke={reticleStroke} strokeWidth="1.5" />
          <line x1="136" y1="120" x2="180" y2="120" stroke={reticleStroke} strokeWidth="1.5" />
          <line x1="120" y1="60" x2="120" y2="104" stroke={reticleStroke} strokeWidth="1.5" />
          <line x1="120" y1="136" x2="120" y2="180" stroke={reticleStroke} strokeWidth="1.5" />

          {hud.selectedWeapon === '105mm' && (
            <rect
              x="92"
              y="92"
              width="56"
              height="56"
              fill="none"
              stroke={reticleStroke}
              strokeWidth="1.8"
            />
          )}
          {hud.selectedWeapon === '40mm' && (
            <circle
              cx="120"
              cy="120"
              r="22"
              fill="none"
              stroke={reticleStroke}
              strokeWidth="1.6"
              strokeDasharray="6 4"
            />
          )}
          {hud.selectedWeapon === '25mm' && (
            <circle
              cx="120"
              cy="120"
              r="10"
              fill="none"
              stroke={reticleStroke}
              strokeWidth="1.6"
            />
          )}

          {showHitMarker && (
            <g stroke="#fbbf24" strokeWidth="2.6" strokeLinecap="round">
              <line x1="102" y1="102" x2="112" y2="112" />
              <line x1="138" y1="102" x2="128" y2="112" />
              <line x1="102" y1="138" x2="112" y2="128" />
              <line x1="138" y1="138" x2="128" y2="128" />
            </g>
          )}

          <circle cx="120" cy="120" r="2.2" fill={reticleStroke} />
        </svg>
      </div>

      {/* Urgent Incoming Missile Alert */}
      {hud.incomingMissileAlert && (
        <div
          dir="rtl"
          data-testid="ac130-missile-warning"
          className="absolute top-16 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-lg bg-red-950/95 border-2 border-red-400 text-red-100 text-xs sm:text-sm font-black shadow-lg flex items-center gap-2 animate-pulse whitespace-nowrap"
        >
          <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
          <span>تحذير: صاروخ معادي قادم! تم إطلاق مشاعل التضليل</span>
        </div>
      )}

      {/* Top-Left Compact Telemetry Strip (below Pause/Home buttons) */}
      <div
        dir="ltr"
        style={{ left: 'var(--safe-margin)' }}
        className={`hud-glass-btn absolute top-[60px] flex flex-wrap items-center gap-2 px-2.5 py-1 border ${hudAccentBorder} font-mono text-[10px] sm:text-[11px] font-bold ${hudAccentText} tabular-nums`}
      >
        <span>AC-130</span>
        <span>HDG {String(Math.round(hud.headingDeg)).padStart(3, '0')}°</span>
        <span>ALT {Math.round(hud.altitudeM)}m</span>
        <span>FOV {Math.round(hud.fov)}°</span>
        <span
          className={`inline-flex items-center gap-1 ${
            hud.flaresReady ? 'text-emerald-300' : 'text-red-300'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          {hud.flaresReady ? 'FLARES READY' : 'FLARES SPENT'}
        </span>
      </div>

      {/* Top-Right: Vision Toggle, 40s Mission Countdown, Exit */}
      <div
        style={{ top: 'var(--safe-margin)', right: 'var(--safe-margin)', gap: 'var(--hud-gap)' }}
        className="pointer-events-auto absolute flex items-center"
      >
        <button
          type="button"
          data-testid="ac130-thermal-toggle"
          {...makeMultiTouchTapProps(handleToggleThermal, lastTouchAtRef)}
          aria-pressed={isThermal}
          className={`hud-glass-btn min-h-[44px] px-3 text-xs font-bold flex items-center gap-1.5 active:scale-95 touch-none select-none cursor-pointer ${
            isThermal
              ? '!bg-white !text-black !border-white'
              : 'text-slate-100'
          }`}
        >
          <Eye className="w-4 h-4 shrink-0" />
          <span dir="rtl">{isThermal ? 'رؤية عادية' : 'رؤية حرارية'}</span>
        </button>

        <div
          dir="ltr"
          data-testid="ac130-timer"
          className="hud-glass-btn min-h-[44px] px-3 !border-amber-400/80 text-amber-200 font-mono text-xs sm:text-sm font-black flex items-center tabular-nums"
        >
          {hud.timeLeftSec}s
        </div>

        <button
          type="button"
          data-testid="ac130-exit-button"
          {...makeMultiTouchTapProps(onExitGunship, lastTouchAtRef)}
          className="min-h-[44px] px-3 rounded-[10px] bg-red-800/90 border border-red-300 text-white text-xs font-black flex items-center gap-1.5 active:scale-95 touch-none select-none cursor-pointer shadow-lg"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>خروج</span>
        </button>
      </div>

      {/* Bottom-Left Tactical Weapon Selector (105mm, 40mm, 25mm) */}
      <div
        dir="rtl"
        style={{
          bottom: 'var(--safe-margin)',
          left: 'var(--safe-margin)',
          gap: 'var(--hud-gap)',
        }}
        className="pointer-events-auto absolute right-24 sm:right-32 flex flex-wrap items-end"
      >
        {WEAPON_OPTIONS.map((w) => {
          const selected = hud.selectedWeapon === w.id;

          let statusText = 'READY';
          let barPct = 100;
          let barWarn = false;

          if (w.id === '105mm') {
            if (hud.reload105mmLeft > 0.02) {
              statusText = `${hud.reload105mmLeft.toFixed(1)}s`;
              barPct = Math.max(0, Math.min(100, (1 - hud.reload105mmLeft / 3.5) * 100));
            }
          } else if (w.id === '40mm') {
            if (hud.reload40mmLeft > 0.02) {
              statusText = `${hud.reload40mmLeft.toFixed(1)}s`;
              barPct = Math.max(0, Math.min(100, (1 - hud.reload40mmLeft / 1.8) * 100));
            } else {
              statusText = `${hud.ammo40mm}/${hud.maxAmmo40mm}`;
              barPct = Math.max(0, Math.min(100, (hud.ammo40mm / Math.max(1, hud.maxAmmo40mm)) * 100));
            }
          } else {
            const heatPct = Math.round(Math.max(0, Math.min(1, hud.heat25mm)) * 100);
            statusText = hud.overheated25mm ? 'مفرط الحرارة' : `${heatPct}%`;
            barPct = heatPct;
            barWarn = hud.overheated25mm || heatPct >= 75;
          }

          return (
            <button
              key={w.id}
              type="button"
              data-testid={`ac130-weapon-${w.id}`}
              onPointerDown={(e) => {
                e.stopPropagation();
                handleSelectWeapon(w.id);
              }}
              onContextMenu={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                if (e.detail === 0) handleSelectWeapon(w.id);
              }}
              className={`min-h-[50px] min-w-[100px] sm:min-w-[126px] px-3 py-2 rounded-xl border-2 text-right transition-all touch-none select-none cursor-pointer ${
                selected
                  ? isThermal
                    ? 'bg-white text-black border-white shadow-[0_0_16px_rgba(255,255,255,0.6)]'
                    : 'bg-[#17261c] text-amber-200 border-amber-400 shadow-[0_0_16px_rgba(251,191,36,0.38)]'
                  : 'bg-[#0a1017]/92 text-slate-200 border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-black">
                <span dir="ltr">{w.label}</span>
                <span
                  className={`text-[10px] font-mono tabular-nums ${
                    barWarn ? 'text-red-400 font-black' : ''
                  }`}
                >
                  {statusText}
                </span>
              </div>
              <div className="text-[10px] font-semibold opacity-85">{w.subAr}</div>
              <div className="mt-1.5 w-full h-1.5 rounded-full bg-black/45 overflow-hidden">
                <div
                  style={{ width: `${barPct}%` }}
                  className={`h-full transition-[width] duration-75 ${
                    barWarn
                      ? 'bg-red-500'
                      : selected
                        ? isThermal
                          ? 'bg-black'
                          : 'bg-amber-400'
                        : 'bg-emerald-400'
                  }`}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Bottom-Right Hold-to-Fire Trigger Button */}
      <button
        type="button"
        aria-label="إطلاق نار AC-130"
        data-testid="ac130-fire-button"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (firePointerIdRef.current !== null) return;
          firePointerIdRef.current = e.pointerId;
          safeSetPointerCapture(e.currentTarget, e.pointerId);
          controlsRef.current.ac130Fire = true;
        }}
        onPointerUp={(e) => {
          if (firePointerIdRef.current !== e.pointerId) return;
          e.stopPropagation();
          firePointerIdRef.current = null;
          controlsRef.current.ac130Fire = false;
        }}
        onPointerCancel={(e) => {
          if (firePointerIdRef.current !== e.pointerId) return;
          firePointerIdRef.current = null;
          controlsRef.current.ac130Fire = false;
        }}
        onLostPointerCapture={(e) => {
          if (firePointerIdRef.current !== e.pointerId) return;
          firePointerIdRef.current = null;
          controlsRef.current.ac130Fire = false;
        }}
        onContextMenu={(e) => e.preventDefault()}
        style={{
          right: 'var(--safe-margin)',
          bottom: 'var(--safe-margin)',
          width: 'var(--fire-size)',
          height: 'var(--fire-size)',
        }}
        className={`pointer-events-auto absolute rounded-full border-2 flex flex-col items-center justify-center gap-0.5 touch-none select-none cursor-pointer transition-transform active:scale-95 ${
          hud.firing
            ? 'bg-red-600 border-amber-200 text-white shadow-[0_0_24px_rgba(239,68,68,0.75)]'
            : 'bg-gradient-to-b from-red-700/92 to-red-950/95 border-amber-400 text-amber-100 shadow-[0_8px_24px_rgba(0,0,0,0.85)]'
        }`}
      >
        {hud.selectedWeapon === '105mm' ? (
          <Flame className="w-6 h-6" />
        ) : (
          <Crosshair className="w-6 h-6" />
        )}
        <span dir="rtl" className="hud-btn-label font-black">
          إطلاق
        </span>
      </button>
    </div>
  );
};
