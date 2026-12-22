import React, { useEffect, useRef, useState } from 'react';
import { JoystickInput } from '../types/controls';
import { evaluateJoystickDrag } from '../utils/joystickSprint';
import {
  getLiveClientToLogical,
  getLiveLogicalRectCenter,
  getLiveLogicalScaleFactor,
} from '../utils/landscapeOrientation';
import { safeSetPointerCapture } from '../utils/multiTouch';

interface MobileJoystickProps {
  onChange: (input: JoystickInput) => void;
  size?: number | string;
  onSprintLockChange?: (sprinting: boolean) => void;
  sprintCancelNonce?: number;
}

/**
 * 135x135 Glassmorphism Virtual Analog Joystick (Bottom-Left):
 * - Deadzone = 0.12
 * - Forward pull > 85% triggers Auto-Sprint capsule ("ركض مستمر") directly above pad
 * - Sliding into upper sprint capsule or tapping it toggles hands-free Sprint Lock
 */
export const MobileJoystick: React.FC<MobileJoystickProps> = ({
  onChange,
  size = 'var(--joy-size)',
  onSprintLockChange,
  sprintCancelNonce = 0,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const originRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onSprintRef = useRef(onSprintLockChange);
  onSprintRef.current = onSprintLockChange;

  const wasSprintActiveRef = useRef(false);
  const lockHoverRef = useRef(false);
  const autoSprintLockedRef = useRef(false);

  const [baseOffset, setBaseOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [magnitude, setMagnitude] = useState(0);
  const [isActive, setIsActive] = useState(false);
  const [sprintActive, setSprintActive] = useState(false);
  const [lockZoneHover, setLockZoneHover] = useState(false);
  const [lockProgress, setLockProgress] = useState(0);
  const [autoSprintLocked, setAutoSprintLocked] = useState(false);

  const fallbackDiameter = typeof size === 'number' ? size : 135;
  const getLiveMaxRadius = () => {
    const pad = padRef.current;
    const rect = pad?.getBoundingClientRect() ?? null;
    const w =
      pad && pad.offsetWidth > 0
        ? pad.offsetWidth
        : rect
          ? Math.max(rect.width, rect.height)
          : fallbackDiameter;
    return w * 0.4;
  };

  const cancelAutoSprintLock = () => {
    if (!autoSprintLockedRef.current) return;
    autoSprintLockedRef.current = false;
    wasSprintActiveRef.current = false;
    lockHoverRef.current = false;
    setAutoSprintLocked(false);
    setSprintActive(false);
    setLockZoneHover(false);
    setLockProgress(0);
    setIsActive(false);
    setBaseOffset({ x: 0, y: 0 });
    setKnobOffset({ x: 0, y: 0 });
    setMagnitude(0);
    onSprintRef.current?.(false);
    onChangeRef.current({
      x: 0,
      y: 0,
      active: false,
      sprint: false,
      sprintLocked: false,
    });
  };

  const engageAutoSprintLock = () => {
    autoSprintLockedRef.current = true;
    wasSprintActiveRef.current = true;
    lockHoverRef.current = false;
    setAutoSprintLocked(true);
    setSprintActive(true);
    setLockZoneHover(false);
    setLockProgress(1);
    setIsActive(false);
    setBaseOffset({ x: 0, y: 0 });
    setKnobOffset({ x: 0, y: -getLiveMaxRadius() * 1.1 });
    setMagnitude(1);
    onSprintRef.current?.(true);
    onChangeRef.current({
      x: 0,
      y: 1,
      active: true,
      sprint: true,
      sprintLocked: true,
    });
  };

  useEffect(() => {
    if (sprintCancelNonce > 0) {
      cancelAutoSprintLock();
    }
  }, [sprintCancelNonce]);

  const updateFromClient = (clientX: number, clientY: number) => {
    const pad = padRef.current;
    const rect = pad ? pad.getBoundingClientRect() : null;
    const baseWidth =
      pad && pad.offsetWidth > 0
        ? pad.offsetWidth
        : rect
          ? Math.max(rect.width, rect.height)
          : fallbackDiameter;
    const scaleFactor =
      pad && rect && rect.width > 0 && rect.height > 0
        ? getLiveLogicalScaleFactor(rect, baseWidth)
        : 1;
    const pt = getLiveClientToLogical(clientX, clientY);
    const dx = (pt.x - originRef.current.x) / scaleFactor;
    const dy = (pt.y - originRef.current.y) / scaleFactor;

    const drag = evaluateJoystickDrag(
      dx,
      dy,
      baseWidth * 0.4,
      wasSprintActiveRef.current
    );

    setKnobOffset({ x: drag.visualX, y: drag.visualY });
    setMagnitude(drag.magnitude);
    setLockProgress(drag.lockZoneProgress);

    if (drag.lockZoneHover !== lockHoverRef.current) {
      lockHoverRef.current = drag.lockZoneHover;
      setLockZoneHover(drag.lockZoneHover);
    }

    if (drag.sprintActive !== wasSprintActiveRef.current) {
      wasSprintActiveRef.current = drag.sprintActive;
      setSprintActive(drag.sprintActive);
      onSprintRef.current?.(drag.sprintActive);
    }

    onChangeRef.current({
      x: drag.x,
      y: drag.y,
      active: true,
      sprint: drag.sprintActive,
      sprintLocked: false,
    });
  };

  const beginAtClient = (clientX: number, clientY: number) => {
    const pad = padRef.current;
    if (!pad) return;

    if (autoSprintLockedRef.current) {
      autoSprintLockedRef.current = false;
      setAutoSprintLocked(false);
    }

    const rect = pad.getBoundingClientRect();
    const baseWidth =
      pad.offsetWidth > 0
        ? pad.offsetWidth
        : Math.max(rect.width, rect.height) || fallbackDiameter;
    const scaleFactor = getLiveLogicalScaleFactor(rect, baseWidth);
    const restCenter = getLiveLogicalRectCenter(rect);
    const pt = getLiveClientToLogical(clientX, clientY);

    const maxShift = 18;
    const shiftX = Math.max(-maxShift, Math.min(maxShift, (pt.x - restCenter.x) / scaleFactor));
    const shiftY = Math.max(-maxShift, Math.min(maxShift, (pt.y - restCenter.y) / scaleFactor));

    originRef.current = {
      x: restCenter.x + shiftX * scaleFactor,
      y: restCenter.y + shiftY * scaleFactor,
    };

    lockHoverRef.current = false;
    setLockZoneHover(false);
    setLockProgress(0);
    setBaseOffset({ x: shiftX, y: shiftY });
    setKnobOffset({ x: 0, y: 0 });
    setMagnitude(0);
    setIsActive(true);
    onChangeRef.current({
      x: 0,
      y: 0,
      active: true,
      sprint: false,
      sprintLocked: false,
    });
  };

  const resetStick = () => {
    activePointerIdRef.current = null;

    if (lockHoverRef.current) {
      engageAutoSprintLock();
      return;
    }

    setIsActive(false);
    setLockProgress(0);
    setLockZoneHover(false);
    if (wasSprintActiveRef.current) {
      wasSprintActiveRef.current = false;
      setSprintActive(false);
      onSprintRef.current?.(false);
    }
    setBaseOffset({ x: 0, y: 0 });
    setKnobOffset({ x: 0, y: 0 });
    setMagnitude(0);
    onChangeRef.current({
      x: 0,
      y: 0,
      active: false,
      sprint: false,
      sprintLocked: false,
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const el = e.currentTarget;
    if (activePointerIdRef.current !== null) {
      try {
        if (el.hasPointerCapture(activePointerIdRef.current)) return;
      } catch {
        // Recover stale pointer ID
      }
    }
    activePointerIdRef.current = e.pointerId;
    safeSetPointerCapture(el, e.pointerId);
    beginAtClient(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateFromClient(e.clientX, e.clientY);
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    resetStick();
  };

  const showSprintCapsule =
    (isActive && (sprintActive || lockProgress > 0.15)) || autoSprintLocked;

  return (
    <div
      style={{ width: size, height: size }}
      className="pointer-events-none relative flex items-center justify-center"
    >
      {/* Glowing Amber Auto-Sprint Capsule ("ركض مستمر") directly above Joystick */}
      {showSprintCapsule && (
        <div
          style={{
            transform: `translate3d(${baseOffset.x}px, ${baseOffset.y}px, 0)`,
          }}
          className="pointer-events-none absolute -top-12 left-1/2 -translate-x-1/2 flex flex-col items-center z-20"
        >
          <button
            type="button"
            data-testid="auto-sprint-capsule"
            onClick={(e) => {
              e.stopPropagation();
              if (autoSprintLocked) {
                cancelAutoSprintLock();
              } else {
                engageAutoSprintLock();
              }
            }}
            aria-label={autoSprintLocked ? 'إيقاف الركض المستمر' : 'تفعيل الركض المستمر'}
            className={`pointer-events-auto cursor-pointer h-8 px-3 rounded-full border flex items-center gap-1.5 transition-all duration-150 ${
              autoSprintLocked || lockZoneHover
                ? 'bg-gradient-to-r from-amber-500/90 via-orange-500/90 to-amber-500/90 border-amber-200 text-white shadow-[0_0_18px_rgba(245,158,11,0.7)] scale-105'
                : 'bg-[rgba(24,20,14,0.82)] border-amber-400/85 text-amber-100 shadow-[0_0_16px_rgba(245,158,11,0.45)]'
            }`}
          >
            {/* Running Soldier SVG */}
            <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0 text-amber-200" fill="currentColor" aria-hidden="true">
              <circle cx="15" cy="4.5" r="2" />
              <path d="M12.2 8.2l-3.4 1.6-1.9 3.1a1 1 0 1 0 1.7 1l1.5-2.4 2-.9-.9 3.4-3.7 3.7a1 1 0 1 0 1.4 1.4l3.7-3.7 2.2 1.6-.6 3.5a1 1 0 1 0 2 .3l.8-4.5a1 1 0 0 0-.4-1l-1.9-1.4.8-3 2 1.5a1 1 0 1 0 1.2-1.6l-3.2-2.4a1.4 1.4 0 0 0-1.5-.1z" />
            </svg>
            <span className="text-[11px] font-extrabold leading-none whitespace-nowrap">
              {autoSprintLocked ? 'ركض مستمر ✓' : 'ركض مستمر'}
            </span>
            {/* Double Chevron Up Arrows */}
            <svg
              viewBox="0 0 20 20"
              className="w-3.5 h-3.5 shrink-0 text-amber-200"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 14l5-5 5 5" />
              <path d="M5 9l5-5 5 5" />
            </svg>
          </button>
        </div>
      )}

      {/* 135x135 Circular Glassmorphism Joystick Pad */}
      <div
        ref={padRef}
        role="application"
        data-testid="mobile-joystick-pad"
        aria-label="عصا التحكم بالحركة"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onLostPointerCapture={handlePointerUpOrCancel}
        onContextMenu={(e) => e.preventDefault()}
        style={{
          width: size,
          height: size,
          transform: `translate3d(${baseOffset.x}px, ${baseOffset.y}px, 0)`,
          background: 'rgba(15, 23, 42, 0.72)',
          boxShadow:
            sprintActive || autoSprintLocked
              ? '0 0 24px rgba(245, 158, 11, 0.45), inset 0 0 20px rgba(245, 158, 11, 0.16)'
              : isActive
                ? '0 0 18px rgba(249, 115, 22, 0.25), inset 0 0 18px rgba(255, 255, 255, 0.08)'
                : '0 8px 24px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.14)',
          transition: isActive
            ? 'border-color 120ms ease, box-shadow 120ms ease'
            : 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1), border-color 150ms ease',
        }}
        className={`pointer-events-auto relative rounded-full touch-none select-none cursor-grab active:cursor-grabbing flex items-center justify-center ${
          sprintActive || autoSprintLocked
            ? 'border-2 border-amber-400'
            : isActive
              ? 'border-2 border-orange-300/80'
              : 'border-[1.5px] border-white/25'
        }`}
      >
        {/* Subtle inner ring & 4-axis crosshair ticks matching tactical mockup */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-2.5 rounded-full border border-white/12"
        />
        <div aria-hidden="true" className="pointer-events-none absolute w-[1.5px] h-3.5 top-2.5 bg-white/45 rounded-full" />
        <div aria-hidden="true" className="pointer-events-none absolute w-[1.5px] h-3.5 bottom-2.5 bg-white/35 rounded-full" />
        <div aria-hidden="true" className="pointer-events-none absolute h-[1.5px] w-3.5 left-2.5 bg-white/35 rounded-full" />
        <div aria-hidden="true" className="pointer-events-none absolute h-[1.5px] w-3.5 right-2.5 bg-white/35 rounded-full" />

        {/* Subtle pull glow */}
        {(isActive || autoSprintLocked) && magnitude > 0.05 && (
          <div
            aria-hidden="true"
            style={{
              opacity: Math.min(0.42, magnitude * 0.42),
              transform: `scale(${0.65 + magnitude * 0.35})`,
            }}
            className="pointer-events-none absolute inset-2 rounded-full bg-orange-400/20"
          />
        )}

        {/* 52x52 Glowing Orange Movable Thumb Knob */}
        <div
          aria-hidden="true"
          style={{
            width: 52,
            height: 52,
            transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0) scale(${
              isActive || autoSprintLocked ? 1.06 : 1
            })`,
            background: 'radial-gradient(circle at 38% 32%, #fdba74 0%, #f97316 55%, #ea580c 100%)',
            boxShadow:
              sprintActive || autoSprintLocked
                ? '0 0 22px rgba(249, 115, 22, 0.85), inset 0 2px 5px rgba(255, 255, 255, 0.65)'
                : isActive
                  ? '0 0 18px rgba(249, 115, 22, 0.65), inset 0 2px 4px rgba(255, 255, 255, 0.55)'
                  : '0 4px 16px rgba(249, 115, 22, 0.48), inset 0 2px 4px rgba(255, 255, 255, 0.55)',
            transition: isActive ? 'none' : 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
          className="pointer-events-none rounded-full border-2 border-amber-100/90 flex items-center justify-center"
        >
          <div className="w-6 h-6 rounded-full border border-white/35 bg-white/10" />
        </div>
      </div>
    </div>
  );
};
