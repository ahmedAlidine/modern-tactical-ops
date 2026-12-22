import React, { useEffect, useRef } from 'react';
import {
  SmoothProgressPhysicsState,
  stepSmoothProgressPhysics,
} from '../utils/loadingProgress';

export interface StartupLoadingScreenProps {
  percent: number;
  stageLabelAr: string;
  version: string;
  fadingOut?: boolean;
  onVisualComplete?: () => void;
}

const LOADING_BG_SRC = '/assets/aistudio/image_a4af70b6_6a646738.jpg';

export const StartupLoadingScreen: React.FC<StartupLoadingScreenProps> = ({
  percent,
  stageLabelAr,
  version,
  fadingOut = false,
  onVisualComplete,
}) => {
  const barRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const pctRef = useRef<HTMLSpanElement | null>(null);
  const flareRef = useRef<HTMLSpanElement | null>(null);

  const targetRef = useRef<number>(Math.max(0, Math.min(100, percent)));
  const physicsRef = useRef<SmoothProgressPhysicsState>({
    position: Math.max(0, Math.min(100, percent > 0 ? Math.min(percent, 3) : 0)),
    velocity: 0,
  });
  const visualDoneSentRef = useRef<boolean>(false);
  const onVisualCompleteRef = useRef(onVisualComplete);
  onVisualCompleteRef.current = onVisualComplete;

  useEffect(() => {
    targetRef.current = Math.max(
      targetRef.current,
      Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0))
    );
  }, [percent]);

  useEffect(() => {
    let rafId = 0;
    let lastTs = 0;

    const renderFrame = (pos: number) => {
      const clamped = Math.max(0, Math.min(100, pos));
      const intPct = Math.round(clamped);
      if (barRef.current) {
        barRef.current.style.width = `${clamped.toFixed(2)}%`;
      }
      if (trackRef.current) {
        trackRef.current.setAttribute('aria-valuenow', String(intPct));
      }
      if (pctRef.current) {
        pctRef.current.textContent = `${intPct}%`;
      }
      if (flareRef.current) {
        flareRef.current.style.opacity = clamped > 1.5 ? '1' : '0';
      }
    };

    renderFrame(physicsRef.current.position);

    const tick = (ts: number) => {
      if (lastTs === 0) lastTs = ts;
      const dtSec = Math.max(0.001, Math.min(0.05, (ts - lastTs) / 1000));
      lastTs = ts;

      const next = stepSmoothProgressPhysics(
        physicsRef.current,
        targetRef.current,
        dtSec
      );
      physicsRef.current = next;
      renderFrame(next.position);

      if (next.position >= 100 && targetRef.current >= 100 && !visualDoneSentRef.current) {
        visualDoneSentRef.current = true;
        onVisualCompleteRef.current?.();
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      dir="rtl"
      role="status"
      aria-live="polite"
      data-testid="unified-loading-screen"
      className={`pointer-events-auto fixed inset-0 z-[9999] overflow-hidden bg-[#0a0806] select-none transition-opacity duration-300 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Full-bleed loading artwork filling entire viewport edge-to-edge */}
      <img
        src={LOADING_BG_SRC}
        alt=""
        aria-hidden="true"
        loading="eager"
        decoding="sync"
        fetchPriority="high"
        draggable={false}
        style={{
          objectPosition: '50% 24%',
          transform: 'scale(1.11)',
          transformOrigin: '50% 10%',
        }}
        className="pointer-events-none absolute inset-0 w-full h-full object-cover"
      />

      {/* Subtle cinematic vignette & grounded dark lower edge so the live progress bar reads razor-sharp */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: [
            'linear-gradient(180deg, rgba(10,8,6,0.28) 0%, rgba(10,8,6,0) 22%, rgba(10,8,6,0) 68%, rgba(8,7,5,0.68) 88%, rgba(6,5,4,0.92) 100%)',
            'radial-gradient(ellipse 88% 82% at 50% 42%, rgba(0,0,0,0) 56%, rgba(8,6,4,0.52) 100%)',
          ].join(', '),
        }}
      />

      {/* Quiet version mark in bottom-left */}
      <div
        dir="ltr"
        className="pointer-events-none absolute bottom-3 left-4 sm:bottom-5 sm:left-6 text-[10px] sm:text-[11px] font-mono tracking-wider text-[#f3dca0]/65 tabular-nums drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]"
      >
        v{version}
      </div>

      {/* Live Physics-Driven Golden Progress Bar */}
      <div className="pointer-events-none absolute bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 w-[min(74vw,42rem)] flex flex-col gap-1.5">
        <div className="flex items-center justify-between px-1 text-[12px] sm:text-[13px] font-bold drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
          <span
            data-testid="startup-loading-label"
            className="text-[#f5ebd2] truncate max-w-[75%]"
          >
            {stageLabelAr}
          </span>
          <span
            ref={pctRef}
            dir="ltr"
            data-testid="startup-loading-percent"
            className="font-mono text-[#ffe59e] tabular-nums shrink-0"
          >
            0%
          </span>
        </div>

        {/* Matte dark capsule track with warm thin gold border */}
        <div
          ref={trackRef}
          dir="ltr"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={0}
          aria-label={stageLabelAr}
          data-testid="startup-progress-track"
          className="relative w-full h-[10px] sm:h-[12px] rounded-full bg-[rgba(12,11,9,0.82)] border border-[#c9a35a]/58 shadow-[0_3px_14px_rgba(0,0,0,0.85),inset_0_1px_3px_rgba(0,0,0,0.9)] overflow-hidden"
        >
          {/* Luminous amber-gold fill driven smoothly by spring physics */}
          <div
            ref={barRef}
            data-testid="startup-progress-bar"
            style={{ width: '0%' }}
            className="relative h-full rounded-full bg-gradient-to-r from-[#a86b15] via-[#ebb548] to-[#fff4c2] shadow-[0_0_14px_rgba(245,193,76,0.75)] will-change-[width]"
          >
            {/* Bright incandescent leading-edge tip flare */}
            <span
              ref={flareRef}
              aria-hidden="true"
              style={{ opacity: 0 }}
              className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 w-5 h-full rounded-full bg-gradient-to-r from-transparent to-[#ffffff]/90 shadow-[0_0_10px_rgba(255,245,195,0.95)]"
            />
          </div>
        </div>
      </div>

      {/* Minimal rotating golden tactical ring spinner in bottom-right corner */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-3 right-4 sm:bottom-5 sm:right-6 w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center"
      >
        <svg
          viewBox="0 0 36 36"
          className="w-full h-full animate-spin"
          style={{ animationDuration: '1.6s' }}
        >
          <circle
            cx="18"
            cy="18"
            r="14"
            fill="none"
            stroke="rgba(218, 174, 86, 0.28)"
            strokeWidth="1.6"
          />
          <circle
            cx="18"
            cy="18"
            r="14"
            fill="none"
            stroke="#f5cb69"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeDasharray="24 66"
          />
        </svg>
        <span className="absolute w-3.5 h-3.5 rounded-full border border-[#c9a35a]/45" />
      </div>
    </div>
  );
};
