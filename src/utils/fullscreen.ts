type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  mozFullScreenElement?: Element | null;
  msFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  mozCancelFullScreen?: () => Promise<void> | void;
  msExitFullscreen?: () => Promise<void> | void;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: (options?: FullscreenOptions) => Promise<void> | void;
  webkitRequestFullScreen?: () => Promise<void> | void;
  mozRequestFullScreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => Promise<void> | void;
};

type OrientationWithLock = ScreenOrientation & {
  lock?: (orientation: string) => Promise<void>;
};

export function getFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as FullscreenDocument;
  return (
    doc.fullscreenElement ||
    doc.webkitFullscreenElement ||
    doc.mozFullScreenElement ||
    doc.msFullscreenElement ||
    null
  );
}

export function isStandaloneDisplayMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const isFsMatch =
      typeof window.matchMedia === 'function' &&
      (window.matchMedia('(display-mode: fullscreen)').matches ||
        window.matchMedia('(display-mode: standalone)').matches);
    const navStandalone =
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    return isFsMatch || navStandalone;
  } catch {
    return false;
  }
}

export function isFullscreenActive(): boolean {
  return Boolean(getFullscreenElement()) || isStandaloneDisplayMode();
}

export function canRequestFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const docEl = document.documentElement as FullscreenElement | null;
  if (!docEl) return false;
  return Boolean(
    typeof docEl.requestFullscreen === 'function' ||
      typeof docEl.webkitRequestFullscreen === 'function' ||
      typeof docEl.webkitRequestFullScreen === 'function' ||
      typeof docEl.mozRequestFullScreen === 'function' ||
      typeof docEl.msRequestFullscreen === 'function'
  );
}

export async function lockLandscapeIfMobile(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof screen === 'undefined') return false;
  try {
    const isTouch =
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(pointer: coarse)').matches) ||
      (navigator.maxTouchPoints ?? 0) > 0 ||
      /Android|iPhone|iPad|iPod|Mobile|wv|WebView/i.test(navigator.userAgent || '');
    if (!isTouch) return false;
    const orientation = screen.orientation as OrientationWithLock | undefined;
    if (orientation && typeof orientation.lock === 'function') {
      try {
        await orientation.lock('landscape');
        return true;
      } catch {
        try {
          await orientation.lock('landscape-primary');
          return true;
        } catch {
          return false;
        }
      }
    }
  } catch {
    // Orientation lock may be unsupported or blocked outside fullscreen
  }
  return false;
}

type NativeFullscreenWindow = Window & {
  AndroidFullScreen?: {
    immersiveMode?: () => void;
    leanMode?: () => void;
    showSystemUI?: () => void;
  };
  Capacitor?: {
    Plugins?: {
      StatusBar?: {
        hide?: () => Promise<void> | void;
        setOverlaysWebView?: (opts: { overlay: boolean }) => Promise<void> | void;
      };
      NavigationBar?: {
        hide?: () => Promise<void> | void;
      };
    };
  };
  cordova?: {
    plugins?: {
      fullscreen?: {
        immersiveMode?: () => void;
      };
    };
  };
};

export function tryHideNativeSystemBars(): void {
  if (typeof window === 'undefined') return;
  const win = window as NativeFullscreenWindow;
  try {
    win.AndroidFullScreen?.immersiveMode?.();
  } catch {
    // Ignore missing native bridge
  }
  try {
    win.cordova?.plugins?.fullscreen?.immersiveMode?.();
  } catch {
    // Ignore missing Cordova plugin
  }
  try {
    const statusBar = win.Capacitor?.Plugins?.StatusBar;
    if (statusBar) {
      void statusBar.setOverlaysWebView?.({ overlay: true });
      void statusBar.hide?.();
    }
    void win.Capacitor?.Plugins?.NavigationBar?.hide?.();
  } catch {
    // Ignore missing Capacitor plugin
  }
}

export async function requestAppFullscreen(options?: {
  lockLandscape?: boolean;
}): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  tryHideNativeSystemBars();
  if (getFullscreenElement()) {
    if (options?.lockLandscape) {
      await lockLandscapeIfMobile();
    }
    return true;
  }

  const docEl = document.documentElement as FullscreenElement | null;
  if (!docEl) return false;

  let entered = false;

  if (typeof docEl.requestFullscreen === 'function') {
    try {
      await docEl.requestFullscreen({ navigationUI: 'hide' });
      entered = true;
    } catch {
      try {
        await docEl.requestFullscreen();
        entered = true;
      } catch {
        // Blocked by browser policy until a user gesture occurs
      }
    }
  }

  if (!entered && typeof docEl.webkitRequestFullscreen === 'function') {
    try {
      await docEl.webkitRequestFullscreen({ navigationUI: 'hide' });
      entered = true;
    } catch {
      try {
        await docEl.webkitRequestFullscreen();
        entered = true;
      } catch {
        // Ignore vendor fallback denial
      }
    }
  }

  if (!entered && typeof docEl.webkitRequestFullScreen === 'function') {
    try {
      await docEl.webkitRequestFullScreen();
      entered = true;
    } catch {
      // Ignore vendor fallback denial
    }
  }

  if (!entered && typeof docEl.mozRequestFullScreen === 'function') {
    try {
      await docEl.mozRequestFullScreen();
      entered = true;
    } catch {
      // Ignore vendor fallback denial
    }
  }

  if (!entered && typeof docEl.msRequestFullscreen === 'function') {
    try {
      await docEl.msRequestFullscreen();
      entered = true;
    } catch {
      // Ignore vendor fallback denial
    }
  }

  if (entered) {
    tryHideNativeSystemBars();
  }

  if (options?.lockLandscape) {
    await lockLandscapeIfMobile();
  }

  return entered || Boolean(getFullscreenElement());
}

export async function exitAppFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  if (!getFullscreenElement()) return true;

  const doc = document as FullscreenDocument;
  try {
    if (typeof doc.exitFullscreen === 'function') {
      await doc.exitFullscreen();
    } else if (typeof doc.webkitExitFullscreen === 'function') {
      await doc.webkitExitFullscreen();
    } else if (typeof doc.mozCancelFullScreen === 'function') {
      await doc.mozCancelFullScreen();
    } else if (typeof doc.msExitFullscreen === 'function') {
      await doc.msExitFullscreen();
    }
    return !getFullscreenElement();
  } catch {
    return false;
  }
}

export function subscribeFullscreenChange(handler: () => void): () => void {
  if (typeof document === 'undefined') return () => {};
  const events = [
    'fullscreenchange',
    'webkitfullscreenchange',
    'mozfullscreenchange',
    'MSFullscreenChange',
  ];
  for (const evt of events) {
    document.addEventListener(evt, handler);
  }
  return () => {
    for (const evt of events) {
      document.removeEventListener(evt, handler);
    }
  };
}

export function shouldIgnoreAutoFullscreenTarget(
  target: EventTarget | null
): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('[data-fullscreen-toggle="true"]')) return true;
  if (target.closest('input, textarea, select, [contenteditable="true"]')) return true;
  return false;
}
