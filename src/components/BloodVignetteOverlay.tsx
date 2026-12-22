import React, { useEffect, useRef, useState } from 'react';

interface BloodVignetteOverlayProps {
  active: boolean;
  hp: number;
  maxHp?: number;
  respawning: boolean;
  damageFlashNonce: number;
  lastDamageAmount?: number;
  lastDamageAngleRad?: number | null;
}

const HOLD_BEFORE_FADE_MS = 460;
const FADE_DURATION_CSS = 'opacity 0.42s ease-out';
const HIT_IN_DURATION_CSS = 'opacity 0.06s ease-out';

/**
 * Computes edge blood intensity [0.34 .. 1.0] proportional to incoming damage.
 * Light hit (10–20 dmg) -> crisp translucent red edge alert (~0.34–0.44).
 * Medium hit (30–45 dmg) -> strong crimson edge (~0.52–0.68).
 * Heavy hit / close blast (65+ dmg) -> dense crimson edge & splatters (0.89–1.0).
 */
export function computeBloodVignetteIntensity(damageAmount: number): number {
  const safeDmg = Number.isFinite(damageAmount) ? Math.max(0, damageAmount) : 0;
  if (safeDmg <= 0) return 0.38;
  return Math.min(1, Math.max(0.34, 0.22 + (safeDmg / 75) * 0.78));
}

export const BloodVignetteOverlay: React.FC<BloodVignetteOverlayProps> = ({
  active,
  hp,
  maxHp = 100,
  respawning,
  damageFlashNonce,
  lastDamageAmount = 0,
  lastDamageAngleRad = null,
}) => {
  const [opacity, setOpacity] = useState(0);
  const [isFading, setIsFading] = useState(false);
  const [instantReset, setInstantReset] = useState(false);
  const [lowHpPulse, setLowHpPulse] = useState(0);

  const prevNonceRef = useRef<number>(damageFlashNonce);
  const prevAliveRef = useRef<boolean>(!respawning && hp > 0);
  const opacityRef = useRef<number>(0);
  const fadeTimerRef = useRef<number | null>(null);
  const clearRafRef = useRef<number | null>(null);

  opacityRef.current = opacity;

  const isLowHealth =
    active && !respawning && hp > 0 && hp / Math.max(1, maxHp) < 0.3;

  const cancelTimers = () => {
    if (fadeTimerRef.current !== null) {
      window.clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    if (clearRafRef.current !== null) {
      window.cancelAnimationFrame(clearRafRef.current);
      clearRafRef.current = null;
    }
  };

  const resetImmediately = () => {
    cancelTimers();
    setInstantReset(true);
    setIsFading(false);
    setOpacity(0);
    opacityRef.current = 0;
    clearRafRef.current = window.requestAnimationFrame(() => {
      clearRafRef.current = null;
      setInstantReset(false);
    });
  };

  useEffect(() => {
    return () => cancelTimers();
  }, []);

  // Gentle 60fps-friendly CSS-less heartbeat pulse opacity only while < 30% HP
  useEffect(() => {
    if (!isLowHealth) {
      setLowHpPulse(0);
      return;
    }
    let rafId = 0;
    const start = performance.now();
    const tickPulse = (now: number) => {
      const t = (now - start) * 0.001;
      // Double-beat lub-dub envelope around 1.25 Hz
      const phase = (t * 1.28) % 1;
      const beat1 = Math.exp(-Math.pow((phase - 0.14) / 0.09, 2));
      const beat2 = 0.65 * Math.exp(-Math.pow((phase - 0.34) / 0.11, 2));
      const baseSeverity = Math.min(1, Math.max(0.25, (0.3 - hp / Math.max(1, maxHp)) / 0.25));
      const next = (0.32 + 0.34 * Math.max(beat1, beat2)) * (0.72 + 0.28 * baseSeverity);
      setLowHpPulse(next);
      rafId = window.requestAnimationFrame(tickPulse);
    };
    rafId = window.requestAnimationFrame(tickPulse);
    return () => window.cancelAnimationFrame(rafId);
  }, [hp, isLowHealth, maxHp]);

  // Immediately clear vignette when leaving gameplay, dying, respawning, or on reset
  useEffect(() => {
    const isAlive = !respawning && hp > 0;
    const justRespawned = !prevAliveRef.current && isAlive;
    prevAliveRef.current = isAlive;

    if (!active || !isAlive || justRespawned || damageFlashNonce === 0) {
      prevNonceRef.current = damageFlashNonce;
      if (opacityRef.current > 0 || fadeTimerRef.current !== null) {
        resetImmediately();
      }
    }
  }, [active, hp, respawning, damageFlashNonce]);

  // Trigger PS4-style hit-alert blood vignette on every damage event
  useEffect(() => {
    if (!active || respawning || hp <= 0) {
      prevNonceRef.current = damageFlashNonce;
      return;
    }

    if (damageFlashNonce <= prevNonceRef.current) {
      return;
    }
    prevNonceRef.current = damageFlashNonce;

    const hitIntensity = computeBloodVignetteIntensity(lastDamageAmount);
    const boostedIntensity =
      opacityRef.current > 0.05
        ? Math.min(1, Math.max(hitIntensity, opacityRef.current + 0.09))
        : hitIntensity;

    cancelTimers();
    setInstantReset(false);
    setIsFading(false);
    setOpacity(boostedIntensity);
    opacityRef.current = boostedIntensity;

    // Auto-fade smoothly to 0 after hold without new hits
    fadeTimerRef.current = window.setTimeout(() => {
      fadeTimerRef.current = null;
      setIsFading(true);
      setOpacity(0);
      opacityRef.current = 0;
    }, HOLD_BEFORE_FADE_MS);
  }, [active, hp, respawning, damageFlashNonce, lastDamageAmount]);

  if (!active) return null;

  const effectiveOpacity = Math.max(opacity, lowHpPulse);
  const splatterOpacity =
    effectiveOpacity <= 0 ? 0 : Math.min(1, Math.max(0, (effectiveOpacity - 0.12) / 0.88));

  return (
    <div
      aria-hidden="true"
      data-testid="damage-vignette"
      data-flash={effectiveOpacity > 0.01 ? '1' : '0'}
      data-low-hp={isLowHealth ? '1' : '0'}
      data-intensity={effectiveOpacity.toFixed(2)}
      className="pointer-events-none fixed inset-0 z-25 overflow-hidden"
      style={{
        opacity: effectiveOpacity,
        transition: isLowHealth
          ? 'none'
          : instantReset
            ? 'none'
            : isFading
              ? FADE_DURATION_CSS
              : HIT_IN_DURATION_CSS,
      }}
    >
      {/* Crisp outer-edge crimson glow leaving center ~75% completely clear (zero blur filter) */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 76% 74% at 50% 50%, rgba(120, 0, 0, 0) 64%, rgba(135, 10, 16, 0.24) 78%, rgba(108, 6, 12, 0.62) 92%, rgba(68, 3, 6, 0.92) 100%)',
        }}
      />

      {/* Corner-only deep crimson edge framing for PS4-style hit alert */}
      <div
        className="absolute inset-0"
        style={{
          background: [
            'radial-gradient(circle at 0% 0%, rgba(92, 5, 10, 0.72) 0%, rgba(92, 5, 10, 0) 26%)',
            'radial-gradient(circle at 100% 0%, rgba(92, 5, 10, 0.68) 0%, rgba(92, 5, 10, 0) 25%)',
            'radial-gradient(circle at 0% 100%, rgba(84, 4, 8, 0.76) 0%, rgba(84, 4, 8, 0) 27%)',
            'radial-gradient(circle at 100% 100%, rgba(84, 4, 8, 0.72) 0%, rgba(84, 4, 8, 0) 26%)',
          ].join(', '),
        }}
      />

      {/* Directional damage arc around center crosshair (vital for mobile speakers) */}
      {opacity > 0.04 &&
        typeof lastDamageAngleRad === 'number' &&
        Number.isFinite(lastDamageAngleRad) && (
          <div
            aria-hidden="true"
            data-testid="damage-direction-arc"
            className="absolute inset-0 flex items-center justify-center"
          >
            <svg
              viewBox="0 0 220 220"
              className="w-48 h-48 sm:w-56 sm:h-56"
              style={{
                opacity: Math.min(0.95, opacity * 1.15),
                transform: `rotate(${(lastDamageAngleRad * 180) / Math.PI}deg)`,
              }}
            >
              <path
                d="M 70 28 A 88 88 0 0 1 150 28"
                fill="none"
                stroke="rgba(239, 68, 68, 0.92)"
                strokeWidth="7"
                strokeLinecap="round"
              />
              <path
                d="M 86 24 L 110 8 L 134 24"
                fill="none"
                stroke="rgba(254, 202, 202, 0.85)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        )}

      {/* Crisp organic blood droplets strictly confined to outer 4 edges & corners */}
      <svg
        viewBox="0 0 1000 600"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full"
        style={{ opacity: splatterOpacity }}
      >
        <defs>
          <radialGradient id="bv-drop-dark" cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor="rgba(138, 12, 18, 0.88)" />
            <stop offset="72%" stopColor="rgba(86, 5, 9, 0.78)" />
            <stop offset="100%" stopColor="rgba(56, 2, 5, 0)" />
          </radialGradient>
        </defs>

        {/* Top-left corner splatter */}
        <g fill="url(#bv-drop-dark)">
          <ellipse cx="28" cy="22" rx="44" ry="26" transform="rotate(-14 28 22)" />
          <ellipse cx="92" cy="14" rx="26" ry="12" transform="rotate(-6 92 14)" />
          <circle cx="64" cy="48" r="9" />
          <circle cx="118" cy="36" r="5" />
          <circle cx="22" cy="78" r="11" />
          <circle cx="46" cy="96" r="4.5" />
          <circle cx="146" cy="18" r="6" />
        </g>

        {/* Top-right corner splatter */}
        <g fill="url(#bv-drop-dark)">
          <ellipse cx="972" cy="24" rx="46" ry="24" transform="rotate(16 972 24)" />
          <ellipse cx="904" cy="12" rx="24" ry="11" />
          <circle cx="934" cy="52" r="8.5" />
          <circle cx="884" cy="38" r="4.8" />
          <circle cx="980" cy="82" r="10" />
          <circle cx="952" cy="108" r="4.2" />
          <circle cx="852" cy="20" r="5.5" />
        </g>

        {/* Bottom-left corner splatter */}
        <g fill="url(#bv-drop-dark)">
          <ellipse cx="32" cy="576" rx="50" ry="28" transform="rotate(14 32 576)" />
          <ellipse cx="106" cy="588" rx="30" ry="12" />
          <circle cx="72" cy="542" r="10" />
          <circle cx="132" cy="558" r="5.2" />
          <circle cx="24" cy="512" r="11.5" />
          <circle cx="52" cy="492" r="4.5" />
          <circle cx="164" cy="578" r="6.5" />
        </g>

        {/* Bottom-right corner splatter */}
        <g fill="url(#bv-drop-dark)">
          <ellipse cx="968" cy="574" rx="48" ry="28" transform="rotate(-15 968 574)" />
          <ellipse cx="894" cy="586" rx="28" ry="12" />
          <circle cx="928" cy="538" r="9.5" />
          <circle cx="868" cy="556" r="5" />
          <circle cx="978" cy="508" r="10.5" />
          <circle cx="946" cy="488" r="4.2" />
          <circle cx="836" cy="580" r="6" />
        </g>

        {/* Sparse mid-edge droplets (far outside center 75% aiming zone) */}
        <g fill="url(#bv-drop-dark)">
          <ellipse cx="12" cy="292" rx="18" ry="32" />
          <circle cx="38" cy="264" r="5.5" />
          <circle cx="34" cy="336" r="4.5" />
          <ellipse cx="988" cy="306" rx="18" ry="30" />
          <circle cx="962" cy="272" r="5" />
          <circle cx="966" cy="342" r="4.5" />
          <ellipse cx="508" cy="10" rx="42" ry="14" />
          <circle cx="468" cy="26" r="4.5" />
          <circle cx="552" cy="28" r="4" />
          <ellipse cx="496" cy="590" rx="44" ry="14" />
          <circle cx="452" cy="572" r="4.5" />
          <circle cx="546" cy="574" r="4.2" />
        </g>
      </svg>
    </div>
  );
};
