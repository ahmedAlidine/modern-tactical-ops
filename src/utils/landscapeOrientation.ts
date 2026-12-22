export interface LogicalPoint {
  x: number;
  y: number;
}

export interface LogicalDelta {
  dx: number;
  dy: number;
}

export interface OrientationViewport {
  /** Logical game width (always landscape when CSS-rotated on mobile portrait). */
  width: number;
  /** Logical game height (always landscape when CSS-rotated on mobile portrait). */
  height: number;
  /** Raw physical browser viewport width. */
  physicalWidth: number;
  /** Raw physical browser viewport height. */
  physicalHeight: number;
  /** True when mobile portrait fallback rotates the root container 90deg clockwise. */
  isCssRotated: boolean;
}

export interface RectLike {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export const CSS_LANDSCAPE_DATA_ATTR = 'cssLandscapeRotated';

export function isTouchMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const coarse =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    const touchPoints =
      typeof navigator !== 'undefined' ? (navigator.maxTouchPoints ?? 0) > 0 : false;
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const mobileUa = /Android|iPhone|iPad|iPod|Mobile|wv|WebView/i.test(ua);
    return coarse || touchPoints || mobileUa;
  } catch {
    return false;
  }
}

export function shouldForceCssLandscape(
  physicalWidth: number,
  physicalHeight: number,
  isTouchMobile: boolean
): boolean {
  if (!isTouchMobile) return false;
  if (!Number.isFinite(physicalWidth) || !Number.isFinite(physicalHeight)) return false;
  if (physicalWidth <= 0 || physicalHeight <= 0) return false;
  return physicalHeight > physicalWidth;
}

export function getPhysicalViewportSize(): { width: number; height: number } {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 720 };
  }
  const width = Math.max(1, Math.round(window.innerWidth || document.documentElement?.clientWidth || 1280));
  const height = Math.max(1, Math.round(window.innerHeight || document.documentElement?.clientHeight || 720));
  return { width, height };
}

export function computeOrientationViewport(
  physicalWidth: number,
  physicalHeight: number,
  isTouchMobile: boolean
): OrientationViewport {
  const safeW = Math.max(1, physicalWidth);
  const safeH = Math.max(1, physicalHeight);
  const isCssRotated = shouldForceCssLandscape(safeW, safeH, isTouchMobile);
  return {
    width: isCssRotated ? safeH : safeW,
    height: isCssRotated ? safeW : safeH,
    physicalWidth: safeW,
    physicalHeight: safeH,
    isCssRotated,
  };
}

export function isAppCssLandscapeRotated(): boolean {
  if (typeof window === 'undefined') return false;
  const { width, height } = getPhysicalViewportSize();
  const attr =
    typeof document !== 'undefined'
      ? document.documentElement?.dataset?.[CSS_LANDSCAPE_DATA_ATTR]
      : undefined;
  if (attr === 'true') return height > width;
  if (attr === 'false') return false;
  return shouldForceCssLandscape(width, height, isTouchMobileDevice());
}

export function getLogicalViewportSize(): { width: number; height: number } {
  const { width, height } = getPhysicalViewportSize();
  if (isAppCssLandscapeRotated()) {
    return { width: height, height: width };
  }
  return { width, height };
}

/**
 * Inverse mapping for a container rotated 90deg clockwise centered in the viewport:
 * Forward:  clientX = physicalWidth - localY,  clientY = localX
 * Inverse:  localX  = clientY,                 localY  = physicalWidth - clientX
 */
export function clientToLogicalPoint(
  clientX: number,
  clientY: number,
  rotated: boolean,
  physicalWidth: number
): LogicalPoint {
  if (!rotated) {
    return { x: clientX, y: clientY };
  }
  return {
    x: clientY,
    y: physicalWidth - clientX,
  };
}

/**
 * Delta mapping for a container rotated 90deg clockwise:
 *   localDx = +clientDy
 *   localDy = -clientDx
 */
export function clientDeltaToLogicalDelta(
  clientDx: number,
  clientDy: number,
  rotated: boolean
): LogicalDelta {
  if (!rotated) {
    return { dx: clientDx, dy: clientDy };
  }
  return {
    dx: clientDy,
    dy: clientDx === 0 ? 0 : -clientDx,
  };
}

export function getLogicalRectCenter(
  rect: RectLike,
  rotated: boolean,
  physicalWidth: number
): LogicalPoint {
  return clientToLogicalPoint(
    rect.left + rect.width * 0.5,
    rect.top + rect.height * 0.5,
    rotated,
    physicalWidth
  );
}

/**
 * Scale factor comparing an element's rendered logical width to its layout offsetWidth.
 * Under a 90deg rotation, CSS bounding-rect height corresponds to the element's logical width.
 */
export function getLogicalScaleFactor(
  rect: RectLike,
  baseWidth: number,
  rotated: boolean
): number {
  const renderedLogicalWidth = rotated ? rect.height : rect.width;
  return Math.max(0.25, renderedLogicalWidth / Math.max(1, baseWidth));
}

/**
 * Computes normalized vertical slider value in [0, 1] (0 = bottom, 1 = top) in logical space.
 * When rotated 90deg clockwise, the slider's logical top lies at physical `rect.right`
 * and its logical bottom lies at physical `rect.left`.
 */
export function getLogicalVerticalNorm(
  clientX: number,
  clientY: number,
  rect: RectLike,
  rotated: boolean,
  physicalWidth: number
): number {
  if (!rotated) {
    const raw = 1 - (clientY - rect.top) / Math.max(1, rect.height);
    return Math.max(0, Math.min(1, raw));
  }
  const logicalTop = physicalWidth - rect.right;
  const logicalHeight = Math.max(1, rect.width);
  const localY = physicalWidth - clientX;
  const raw = 1 - (localY - logicalTop) / logicalHeight;
  return Math.max(0, Math.min(1, raw));
}

export function getLiveClientToLogical(clientX: number, clientY: number): LogicalPoint {
  const rotated = isAppCssLandscapeRotated();
  if (!rotated) return { x: clientX, y: clientY };
  return clientToLogicalPoint(clientX, clientY, true, getPhysicalViewportSize().width);
}

export function getLiveClientDeltaToLogical(clientDx: number, clientDy: number): LogicalDelta {
  return clientDeltaToLogicalDelta(clientDx, clientDy, isAppCssLandscapeRotated());
}

export function getLiveLogicalRectCenter(rect: RectLike): LogicalPoint {
  const rotated = isAppCssLandscapeRotated();
  if (!rotated) {
    return {
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5,
    };
  }
  return getLogicalRectCenter(rect, true, getPhysicalViewportSize().width);
}

export function getLiveLogicalScaleFactor(rect: RectLike, baseWidth: number): number {
  return getLogicalScaleFactor(rect, baseWidth, isAppCssLandscapeRotated());
}

export function getLiveLogicalVerticalNorm(
  clientX: number,
  clientY: number,
  rect: RectLike
): number {
  const rotated = isAppCssLandscapeRotated();
  if (!rotated) {
    return getLogicalVerticalNorm(clientX, clientY, rect, false, 0);
  }
  return getLogicalVerticalNorm(
    clientX,
    clientY,
    rect,
    true,
    getPhysicalViewportSize().width
  );
}
