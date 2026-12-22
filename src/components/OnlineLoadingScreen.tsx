import React, { useEffect, useState } from 'react';

export interface OnlineLoadingScreenProps {
  labelAr?: string;
}

const ONLINE_LOADING_BG_SRC = '/assets/aistudio/image_9485eac0__1__c53e3830.jpg';

export const OnlineLoadingScreen: React.FC<OnlineLoadingScreenProps> = ({
  labelAr = 'جاري الاتصال بالمعسكر...',
}) => {
  const [percent, setPercent] = useState(14);

  useEffect(() => {
    const startMs = performance.now();
    const timer = window.setInterval(() => {
      const elapsedSec = (performance.now() - startMs) / 1000;
      // Smoothly ease toward 94% while connecting so the bar feels alive without ever stalling prematurely
      const eased = 14 + (94 - 14) * (1 - Math.exp(-elapsedSec * 1.45));
      setPercent(Math.min(94, Math.round(eased)));
    }, 60);

    return () => window.clearInterval(timer);
  }, []);

  return (
    <div
      dir="rtl"
      role="status"
      aria-live="polite"
      data-testid="mp-loading-overlay"
      className="pointer-events-auto fixed inset-0 z-[9998] overflow-hidden bg-[#0a0806] select-none"
    >
      {/* Full-bleed user-supplied online loading artwork; upward framing crops out the static baked bar cleanly */}
      <img
        src={ONLINE_LOADING_BG_SRC}
        alt=""
        aria-hidden="true"
        loading="eager"
        decoding="sync"
        fetchPriority="high"
        draggable={false}
        style={{
          objectPosition: '50% 0%',
          transform: 'scale(1.17)',
          transformOrigin: '50% 0%',
        }}
        className="pointer-events-none absolute inset-0 w-full h-full object-cover"
      />

      {/* Cinematic vignette & dark bottom band so the live golden progress bar reads razor-sharp */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: [
            'linear-gradient(180deg, rgba(10,8,6,0.22) 0%, rgba(10,8,6,0) 24%, rgba(10,8,6,0) 68%, rgba(8,7,5,0.68) 88%, rgba(6,5,4,0.94) 100%)',
            'radial-gradient(ellipse 88% 82% at 50% 42%, rgba(0,0,0,0) 56%, rgba(8,6,4,0.48) 100%)',
          ].join(', '),
        }}
      />

      {/* Bottom Live Golden Progress Bar matching reference geometry */}
      <div className="pointer-events-none absolute bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 w-[min(76vw,44rem)] flex flex-col gap-1.5">
        <div className="flex items-center justify-between px-1 text-[11px] sm:text-[12.5px] font-bold drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
          <span className="text-[#f5ebd2] truncate max-w-[78%]">{labelAr}</span>
          <span
            dir="ltr"
            data-testid="mp-loading-percent"
            className="font-mono text-[#ffe59e] tabular-nums shrink-0"
          >
            {percent}%
          </span>
        </div>

        <div
          dir="ltr"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-label="تقدم الدخول إلى الأونلاين"
          className="relative w-full h-[10px] sm:h-[12px] rounded-full bg-[rgba(12,11,9,0.84)] border border-[#c9a35a]/65 shadow-[0_3px_14px_rgba(0,0,0,0.85),inset_0_1px_3px_rgba(0,0,0,0.9)] overflow-hidden"
        >
          <div
            style={{ width: `${percent}%` }}
            className="relative h-full rounded-full bg-gradient-to-r from-[#a86b15] via-[#ebb548] to-[#fff4c2] shadow-[0_0_14px_rgba(245,193,76,0.75)] transition-[width] duration-150 ease-out"
          >
            {percent > 2 && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 w-5 h-full rounded-full bg-gradient-to-r from-transparent to-[#ffffff]/90 shadow-[0_0_10px_rgba(255,245,195,0.95)]"
              />
            )}
          </div>
        </div>
      </div>

      {/* Rotating golden tactical crosshair ring in bottom-right corner */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-3 right-4 sm:bottom-5 sm:right-6 w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center"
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
