import React, { useEffect, useRef, useState } from 'react';

interface WhizVignetteOverlayProps {
  active: boolean;
  hp: number;
  respawning: boolean;
  whizNonce: number;
  whizDistance: number;
}

const WHIZ_FADE_DELAY_MS = 105;

export function computeBulletWhizOpacity(distanceMeters: number): number {
  if (!Number.isFinite(distanceMeters)) return 0.55;
  const clamped = Math.min(2.5, Math.max(0.4, distanceMeters));
  const closeness = 1 - (clamped - 0.4) / (2.5 - 0.4);
  return Math.min(0.92, Math.max(0.36, 0.36 + closeness * 0.56));
}

export const WhizVignetteOverlay: React.FC<WhizVignetteOverlayProps> = ({
  active,
  hp,
  respawning,
  whizNonce,
  whizDistance,
}) => {
  const [opacity, setOpacity] = useState(0);
  const [isFading, setIsFading] = useState(false);
  const [instantReset, setInstantReset] = useState(false);

  const prevNonceRef = useRef<number>(whizNonce);
  const fadeTimerRef = useRef<number | null>(null);
  const resetRafRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (fadeTimerRef.current !== null) {
      window.clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    if (resetRafRef.current !== null) {
      window.cancelAnimationFrame(resetRafRef.current);
      resetRafRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  // Immediately hide on leaving gameplay, death, or reset
  useEffect(() => {
    if (!active || respawning || hp <= 0 || whizNonce === 0) {
      prevNonceRef.current = whizNonce;
      clearTimers();
      setInstantReset(true);
      setIsFading(false);
      setOpacity(0);
      resetRafRef.current = window.requestAnimationFrame(() => {
        resetRafRef.current = null;
        setInstantReset(false);
      });
    }
  }, [active, hp, respawning, whizNonce]);

  // Flash dark edge vignette instantaneously (0.1s) then auto-fade quickly (0.35s)
  useEffect(() => {
    if (!active || respawning || hp <= 0) {
      prevNonceRef.current = whizNonce;
      return;
    }
    if (whizNonce <= prevNonceRef.current) return;
    prevNonceRef.current = whizNonce;

    clearTimers();
    const targetOpacity = computeBulletWhizOpacity(whizDistance);
    setInstantReset(false);
    setIsFading(false);
    setOpacity(targetOpacity);

    fadeTimerRef.current = window.setTimeout(() => {
      fadeTimerRef.current = null;
      setIsFading(true);
      setOpacity(0);
    }, WHIZ_FADE_DELAY_MS);
  }, [active, hp, respawning, whizNonce, whizDistance]);

  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      data-testid="bullet-whiz-vignette"
      data-active={opacity > 0.01 ? '1' : '0'}
      className="pointer-events-none fixed inset-0 z-24 overflow-hidden"
      style={{
        opacity,
        transition: instantReset
          ? 'none'
          : isFading
            ? 'opacity 0.35s ease'
            : 'opacity 0.1s ease-out',
        background:
          'radial-gradient(ellipse 76% 74% at 50% 50%, rgba(0, 0, 0, 0) 62%, rgba(28, 22, 14, 0.30) 82%, rgba(12, 9, 6, 0.76) 100%)',
      }}
    />
  );
};
