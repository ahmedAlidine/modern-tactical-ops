import { useEffect, useState } from 'react';
import { ViewportDimensions } from './controlLayout';
import {
  OrientationViewport,
  computeOrientationViewport,
  getPhysicalViewportSize,
  isTouchMobileDevice,
} from './landscapeOrientation';

function readOrientationViewport(): OrientationViewport {
  const { width, height } = getPhysicalViewportSize();
  return computeOrientationViewport(width, height, isTouchMobileDevice());
}

export function useOrientationViewport(): OrientationViewport {
  const [state, setState] = useState<OrientationViewport>(() => readOrientationViewport());

  useEffect(() => {
    const update = () => {
      setState((prev) => {
        const next = readOrientationViewport();
        if (
          prev.width === next.width &&
          prev.height === next.height &&
          prev.physicalWidth === next.physicalWidth &&
          prev.physicalHeight === next.physicalHeight &&
          prev.isCssRotated === next.isCssRotated
        ) {
          return prev;
        }
        return next;
      });
    };

    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    document.addEventListener('fullscreenchange', update);
    document.addEventListener('webkitfullscreenchange', update);
    vv?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      document.removeEventListener('fullscreenchange', update);
      document.removeEventListener('webkitfullscreenchange', update);
      vv?.removeEventListener('resize', update);
    };
  }, []);

  return state;
}

export function useViewportSize(): ViewportDimensions {
  const vp = useOrientationViewport();
  return { width: vp.width, height: vp.height };
}

