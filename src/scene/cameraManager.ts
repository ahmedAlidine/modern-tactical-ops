import * as THREE from 'three';
import { getLogicalViewportSize } from '../utils/landscapeOrientation';

export interface ChaseCameraProfile {
  distance: number;
  height: number;
  lookAhead: number;
  fov: number;
}

export interface SoldierThirdPersonProfile {
  fov: number;
}

const _box = new THREE.Box3();
const _size = new THREE.Vector3();

/**
 * Unified Responsive Camera Manager (Zero per-frame allocations)
 * Automatically detects Landscape mode (window.innerWidth > window.innerHeight)
 * and tightens third-person camera distance (~30% closer) with a comfortable
 * mobile FOV = 58 while preserving exact First-Person / Cockpit / Driver / ADS views.
 */
export const OTS_SPRINT_PULLBACK_Z = 0.36;
export const OTS_SPRINT_FOV_BOOST = 7.0;
export const OTS_ADS_OFFSET_X = 0.48;
export const OTS_ADS_GROUND_Y = 1.62;
export const OTS_ADS_OFFSET_Z = 1.12;
export const OTS_ADS_FOV_DEG = 40;

export class ResponsiveCameraManager {
  private readonly sizeCache = new Map<string, THREE.Vector3>();
  private _isLandscape = (() => {
    if (typeof window === 'undefined') return true;
    const lv = getLogicalViewportSize();
    return lv.width >= lv.height;
  })();
  private _userFovOffset = 0;

  public get isLandscape(): boolean {
    return this._isLandscape;
  }

  public setUserFov(fovSetting: number): void {
    const clamped = Math.max(60, Math.min(110, Number.isFinite(fovSetting) ? fovSetting : 90));
    this._userFovOffset = (clamped - 90) * 0.45;
  }

  public refreshViewport(
    width: number,
    height: number,
    ...cameras: THREE.PerspectiveCamera[]
  ): boolean {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    const lv =
      typeof window !== 'undefined' ? getLogicalViewportSize() : { width: safeW, height: safeH };
    this._isLandscape = lv.width >= lv.height || safeW >= safeH;

    const aspect = safeW / safeH;
    for (let i = 0; i < cameras.length; i++) {
      const cam = cameras[i];
      if (Math.abs(cam.aspect - aspect) > 1e-4) {
        cam.aspect = aspect;
        cam.updateProjectionMatrix();
      }
    }
    return this._isLandscape;
  }

  public getSoldierThirdPerson(
    outOffset: THREE.Vector3
  ): SoldierThirdPersonProfile {
    const fov = Math.max(50, Math.min(88, 65 + this._userFovOffset));
    if (this._isLandscape) {
      // Ghost Recon OTS framing: pulled slightly back (~16cm so the belt gains ~8mm screen clearance
      // above the bottom edge) and camera shifted right (+0.54m) to place the soldier cleanly on
      // the left third of the viewport.
      outOffset.set(0.54, -0.02, 1.38);
      return { fov };
    }
    // Portrait Ghost Recon OTS framing (same pullback, balanced left-third shift)
    outOffset.set(0.45, -0.02, 1.38);
    return { fov };
  }

  public getChaseProfile(
    key: string,
    targetObject: THREE.Object3D,
    isPlane = false
  ): ChaseCameraProfile {
    const landscape = this._isLandscape;

    const chaseDelta = this._userFovOffset * 0.6;
    if (isPlane) {
      return landscape
        ? { distance: 14.5, height: 4.4, lookAhead: 20.0, fov: Math.max(48, Math.min(82, 60 + chaseDelta)) }
        : { distance: 17.8, height: 5.0, lookAhead: 20.0, fov: Math.max(50, Math.min(86, 66 + chaseDelta)) };
    }

    if (key === 'tank') {
      return {
        distance: 11.5,
        height: 4.5,
        lookAhead: 5.5,
        fov: Math.max(46, Math.min(80, (landscape ? 58 : 64) + chaseDelta)),
      };
    }

    if (key === 'jeep') {
      return {
        distance: 7.8,
        height: 3.6,
        lookAhead: 4.2,
        fov: Math.max(46, Math.min(80, (landscape ? 58 : 64) + chaseDelta)),
      };
    }

    // Auto-scaling Box3 rule for Tanks, Fuel Tankers, Cargo Trucks & future entities
    let cachedSize = this.sizeCache.get(key);
    if (!cachedSize) {
      targetObject.updateMatrixWorld(true);
      _box.setFromObject(targetObject);
      _box.getSize(_size);
      // Guard against degenerate bounds
      if (_size.lengthSq() < 0.25) {
        _size.set(2.5, 2.2, 5.2);
      }
      cachedSize = _size.clone();
      this.sizeCache.set(key, cachedSize);
    }

    const diag = cachedSize.length();
    return {
      distance: diag * (landscape ? 1.4 : 1.75),
      height: Math.max(2.0, cachedSize.y * 0.92),
      lookAhead: Math.max(3.2, cachedSize.z * 0.55),
      fov: landscape ? 58 : 64,
    };
  }

  public applySmoothFov(
    camera: THREE.PerspectiveCamera,
    targetFov: number,
    targetNear: number,
    delta: number,
    rate = 10
  ): void {
    const fovDiff = Math.abs(camera.fov - targetFov);
    const nearDiff = Math.abs(camera.near - targetNear);
    if (fovDiff > 0.04 || nearDiff > 0.002) {
      camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, rate, delta);
      if (Math.abs(camera.fov - targetFov) <= 0.04) {
        camera.fov = targetFov;
      }
      camera.near = targetNear;
      camera.updateProjectionMatrix();
    }
  }

  public lerpChasePosition(
    currentPos: THREE.Vector3,
    desiredPos: THREE.Vector3,
    delta: number,
    rate = 10
  ): void {
    const alpha = 1 - Math.exp(-rate * delta);
    currentPos.lerp(desiredPos, alpha);
  }
}

export function createResponsiveCameraManager(): ResponsiveCameraManager {
  return new ResponsiveCameraManager();
}
