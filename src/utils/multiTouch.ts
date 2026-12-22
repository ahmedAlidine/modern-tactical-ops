import React from 'react';

/**
 * Returns true if the given touch identifier is still present in the active TouchList.
 * Used to self-heal controls if a browser ever drops a touchend/touchcancel event
 * during heavy multi-touch interaction.
 */
export function isTouchStillActive(
  touches: React.TouchList,
  id: number | null
): boolean {
  if (id === null) return false;
  for (let i = 0; i < touches.length; i++) {
    if (touches[i].identifier === id) return true;
  }
  return false;
}

export interface TouchLike {
  identifier: number;
  clientX: number;
  clientY: number;
  target?: EventTarget | null;
}

export interface TouchListLike<T extends TouchLike = TouchLike> {
  length: number;
  [index: number]: T;
}

/**
 * Finds the touch matching `id` inside a TouchList (changedTouches or touches).
 */
export function findChangedTouchById<T extends TouchLike>(
  touches: TouchListLike<T> | null | undefined,
  id: number | null
): T | null {
  if (id === null || !touches) return null;
  for (let i = 0; i < touches.length; i++) {
    if (touches[i].identifier === id) return touches[i];
  }
  return null;
}

/**
 * Picks the newly initiated touch belonging to the current control target first
 * (`changedTouches` targeting `currentTarget`), then `targetTouches[0]`,
 * then `changedTouches[0]`. Prevents cross-talk when another finger is pressed
 * elsewhere on the screen simultaneously.
 */
export function pickTargetTouch(
  e: React.TouchEvent<HTMLElement>
): React.Touch | null {
  const currentTarget = e.currentTarget as HTMLElement | null;
  if (e.changedTouches && e.changedTouches.length > 0 && currentTarget) {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const candidate = e.changedTouches[i];
      const targetNode = candidate.target as Node | null;
      if (
        targetNode &&
        (targetNode === currentTarget || currentTarget.contains(targetNode))
      ) {
        return candidate;
      }
    }
  }
  if (e.targetTouches && e.targetTouches.length > 0) {
    return e.targetTouches[0];
  }
  if (e.changedTouches && e.changedTouches.length > 0) {
    return e.changedTouches[0];
  }
  return null;
}

/**
 * Safely captures a pointer ID without throwing NotFoundError on rapid multi-touch.
 */
export function safeSetPointerCapture(
  el: HTMLElement,
  pointerId: number
): void {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // Ignore if pointer was already released/invalidated by the browser.
  }
}

/**
 * Creates multi-touch-safe tap handlers for HUD buttons that must remain clickable
 * even while other fingers are holding joysticks, pedals, or weapon buttons.
 * Uses unified Pointer Events (`onPointerDown` / `onPointerUp`) with
 * `onContextMenu` suppression so rapid multi-finger touch/mouse actions never
 * double-fire or trigger browser long-press menus, while preserving keyboard `click`.
 */
export function makeMultiTouchTapProps(
  action: () => void,
  lastTouchRef: React.MutableRefObject<number>,
  options?: { useTouchEnd?: boolean }
) {
  const preventContext = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
  };

  if (options?.useTouchEnd) {
    let activePointerId: number | null = null;
    return {
      onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
        e.stopPropagation();
        activePointerId = e.pointerId;
        if (e.pointerType !== 'mouse') {
          lastTouchRef.current = performance.now();
        }
      },
      onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
        e.stopPropagation();
        if (activePointerId !== null && activePointerId !== e.pointerId) return;
        activePointerId = null;
        if (e.pointerType !== 'mouse') {
          lastTouchRef.current = performance.now();
        }
        action();
      },
      onPointerCancel: () => {
        activePointerId = null;
      },
      onContextMenu: preventContext,
      onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
        e.stopPropagation();
        // Allow keyboard Enter/Space activation (`e.detail === 0`) when not triggered by pointer
        if (e.detail === 0 && performance.now() - lastTouchRef.current >= 400) {
          action();
        }
      },
    };
  }

  return {
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (e.pointerType !== 'mouse') {
        lastTouchRef.current = performance.now();
      }
      action();
    },
    onContextMenu: preventContext,
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (e.detail === 0 && performance.now() - lastTouchRef.current >= 400) {
        action();
      }
    },
  };
}
