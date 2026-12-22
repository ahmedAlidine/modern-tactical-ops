import React, { useEffect, useRef, useState } from 'react';
import { getLiveClientToLogical } from '../utils/landscapeOrientation';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ArrowLeftRight } from 'lucide-react';
import {
  PurchasableVehicleId,
  UniformColorId,
  WeaponCamo,
  WeaponId,
  WeaponOptic,
} from '../types/controls';
import { createWeaponsViewmodel, WeaponsViewmodel } from '../scene/weaponsModel';
import { SoldierFullBodyModel } from '../scene/soldierModel';
import { createDualSoldierFullBodyModel } from '../scene/dualSoldierModel';
import { createReconJeep, GroundVehicleInstance } from '../scene/reconJeep';
import { createHeavyVehicle } from '../scene/heavyVehicles';
import { createP40Aircraft, P40AircraftInstance } from '../scene/p40Aircraft';
import { createAc130Gunship, Ac130GunshipInstance } from '../scene/ac130Gunship';
import { createFlyingDroneModel, FlyingDroneModel } from '../scene/droneLauncher';

export type ArmoryPreviewSubject =
  | 'weapon'
  | 'soldier'
  | PurchasableVehicleId
  | 'ac130'
  | 'fpv_drone'
  | 'cargo'
  | 'tanker';

export interface ArmoryPreview3DProps {
  subject: ArmoryPreviewSubject;
  weaponId: WeaponId;
  weaponCamo: WeaponCamo;
  weaponOptic: WeaponOptic;
  uniformColor: UniformColorId;
  hasArmor: boolean;
  hasBackpack: boolean;
  isActive?: boolean;
  disableAutoSpin?: boolean;
  className?: string;
}

const _meshBox = new THREE.Box3();
const _previewBounds = new THREE.Box3();
const _corner = new THREE.Vector3();
const _boxSize = new THREE.Vector3();
const _boxCenter = new THREE.Vector3();
const _gripOffset = new THREE.Vector3();
const _leftGripOffset = new THREE.Vector3();

function computeVisibleBounds(rootObj: THREE.Object3D, out: THREE.Box3): void {
  out.makeEmpty();
  rootObj.updateMatrixWorld(true);

  const visit = (node: THREE.Object3D) => {
    if (!node.visible) return;
    if ((node as THREE.Mesh).isMesh) {
      const mesh = node as THREE.Mesh;
      if (mesh.geometry && !mesh.userData.ignorePreviewBounds) {
        if (!mesh.geometry.boundingBox) {
          mesh.geometry.computeBoundingBox();
        }
        const gb = mesh.geometry.boundingBox;
        if (gb && !gb.isEmpty()) {
          _meshBox.copy(gb);
          const minX = _meshBox.min.x;
          const minY = _meshBox.min.y;
          const minZ = _meshBox.min.z;
          const maxX = _meshBox.max.x;
          const maxY = _meshBox.max.y;
          const maxZ = _meshBox.max.z;
          for (let ix = 0; ix < 2; ix++) {
            const x = ix === 0 ? minX : maxX;
            for (let iy = 0; iy < 2; iy++) {
              const y = iy === 0 ? minY : maxY;
              for (let iz = 0; iz < 2; iz++) {
                const z = iz === 0 ? minZ : maxZ;
                _corner.set(x, y, z).applyMatrix4(mesh.matrixWorld);
                out.expandByPoint(_corner);
              }
            }
          }
        }
      }
    }
    const children = node.children;
    for (let i = 0; i < children.length; i++) {
      visit(children[i]);
    }
  };

  visit(rootObj);
}

function createHangarFloorTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;

  // Deep radial contact shadow & concrete hangar sheen
  const grad = ctx.createRadialGradient(half, half, 12, half, half, half - 4);
  grad.addColorStop(0, 'rgba(6, 10, 15, 0.78)');
  grad.addColorStop(0.48, 'rgba(14, 20, 28, 0.56)');
  grad.addColorStop(0.76, 'rgba(24, 33, 45, 0.28)');
  grad.addColorStop(1, 'rgba(10, 15, 22, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Outer sleek tactical metallic turntable ring
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.42)';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.84, 0, Math.PI * 2);
  ctx.stroke();

  // Inner subtle amber precision accent ring
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.79, 0, Math.PI * 2);
  ctx.stroke();

  // Segmented degree ticks on hangar turntable perimeter
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.24)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const r0 = half * 0.80;
    const r1 = half * (i % 3 === 0 ? 0.85 : 0.825);
    ctx.beginPath();
    ctx.moveTo(half + Math.cos(a) * r0, half + Math.sin(a) * r0);
    ctx.lineTo(half + Math.cos(a) * r1, half + Math.sin(a) * r1);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export const ArmoryPreview3D: React.FC<ArmoryPreview3DProps> = ({
  subject,
  weaponId,
  weaponCamo,
  weaponOptic,
  uniformColor,
  hasArmor,
  hasBackpack,
  isActive = true,
  disableAutoSpin = false,
  className = '',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const propsRef = useRef({
    subject,
    weaponId,
    weaponCamo,
    weaponOptic,
    uniformColor,
    hasArmor,
    hasBackpack,
    isActive,
    disableAutoSpin,
  });
  propsRef.current = {
    subject,
    weaponId,
    weaponCamo,
    weaponOptic,
    uniformColor,
    hasArmor,
    hasBackpack,
    isActive,
    disableAutoSpin,
  };

  const syncSignalRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    syncSignalRef.current?.();
  }, [
    subject,
    weaponId,
    weaponCamo,
    weaponOptic,
    uniformColor,
    hasArmor,
    hasBackpack,
    isActive,
  ]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.shadowMap.enabled = false;
    renderer.setClearColor(0x000000, 0);

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const width0 = Math.max(200, container.clientWidth || 640);
    const height0 = Math.max(140, container.clientHeight || 340);
    renderer.setSize(width0, height0, false);

    const camera = new THREE.PerspectiveCamera(36, width0 / height0, 0.04, 240);
    camera.position.set(0, 0.4, 2.5);
    camera.lookAt(0, 0, 0);

    // Hangar Studio 3-Point Tactical Lighting
    const hemiLight = new THREE.HemisphereLight(0xd2e6ff, 0x362e23, 1.15);
    scene.add(hemiLight);

    const overheadKey = new THREE.DirectionalLight(0xfff5e0, 2.05);
    overheadKey.position.set(5.5, 9.0, 6.2);
    scene.add(overheadKey);

    const coolRim = new THREE.DirectionalLight(0x88c2ff, 1.15);
    coolRim.position.set(-6.0, 4.5, -6.0);
    scene.add(coolRim);

    const amberUnderFill = new THREE.DirectionalLight(0xfbbf24, 0.36);
    amberUnderFill.position.set(0, -3.0, 5.0);
    scene.add(amberUnderFill);

    // Rotatable Hangar Turntable Stage
    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    const floorTex = createHangarFloorTexture();
    const floorGeo = new THREE.PlaneGeometry(1, 1);
    const floorMat = new THREE.MeshBasicMaterial({
      map: floorTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.96,
    });
    const turntableDisc = new THREE.Mesh(floorGeo, floorMat);
    turntableDisc.rotation.x = -Math.PI / 2;
    turntableDisc.userData.ignorePreviewBounds = true;
    stageGroup.add(turntableDisc);

    // Thin dark bevelled turntable plinth below the ring
    const plinthGeo = new THREE.CylinderGeometry(0.42, 0.435, 0.04, 48);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x161d26,
      roughness: 0.62,
      metalness: 0.45,
      transparent: true,
      opacity: 0.72,
    });
    const turntablePlinth = new THREE.Mesh(plinthGeo, plinthMat);
    turntablePlinth.userData.ignorePreviewBounds = true;
    stageGroup.add(turntablePlinth);

    // 1. Standalone Weapons
    const weaponHolder = new THREE.Group();
    stageGroup.add(weaponHolder);
    const standaloneWeapons: WeaponsViewmodel = createWeaponsViewmodel();
    standaloneWeapons.setBoneMounted(true);
    weaponHolder.add(standaloneWeapons.root);

    // 2. Real Soldier + Held Weapon
    const soldierHolder = new THREE.Group();
    soldierHolder.visible = false;
    stageGroup.add(soldierHolder);
    const soldierModel: SoldierFullBodyModel =
      createDualSoldierFullBodyModel('ukrainian');
    const soldierWeapons: WeaponsViewmodel = createWeaponsViewmodel();
    soldierWeapons.setBoneMounted(true);
    soldierModel.attachWeapon(
      soldierWeapons.root,
      soldierWeapons.getRightGripLocalOffset(_gripOffset),
      soldierWeapons.getLeftGripLocalOffset(_leftGripOffset),
      soldierWeapons.getActiveWeapon()
    );
    soldierHolder.add(soldierModel.root);

    // 3. Lazy-Created Showcase Vehicles / Aircraft / AC-130 / FPV Drone
    const assetHolder = new THREE.Group();
    assetHolder.visible = false;
    stageGroup.add(assetHolder);

    const groundAssets: Partial<
      Record<
        'jeep' | 'tank' | 'drone_truck' | 'cargo' | 'tanker',
        GroundVehicleInstance
      >
    > = {};
    let aircraftModel: P40AircraftInstance | null = null;
    let ac130Model: Ac130GunshipInstance | null = null;
    let fpvDroneBundle: FlyingDroneModel | null = null;

    const getOrCreateShowcaseAsset = (
      kind: Exclude<ArmoryPreviewSubject, 'weapon' | 'soldier'>
    ): THREE.Object3D => {
      if (kind === 'aircraft') {
        if (!aircraftModel) {
          aircraftModel = createP40Aircraft({
            id: 901,
            homeX: 0,
            homeZ: 0,
            homeYaw: 0,
            maxAnisotropy: Math.min(4, renderer.capabilities.getMaxAnisotropy()),
          });
          aircraftModel.root.position.set(0, 0, 0);
          aircraftModel.root.rotation.set(0, 0, 0);
          assetHolder.add(aircraftModel.root);
        }
        return aircraftModel.root;
      }

      if (kind === 'ac130') {
        if (!ac130Model) {
          ac130Model = createAc130Gunship({
            position: new THREE.Vector3(0, 0, 0),
            yaw: 0,
            isAirborne: false,
          });
          ac130Model.root.position.set(0, 0, 0);
          ac130Model.root.rotation.set(0, 0, 0);
          assetHolder.add(ac130Model.root);
        }
        return ac130Model.root;
      }

      if (kind === 'fpv_drone') {
        if (!fpvDroneBundle) {
          fpvDroneBundle = createFlyingDroneModel();
          fpvDroneBundle.root.position.set(0, 0, 0);
          fpvDroneBundle.root.rotation.set(0, 0, 0);
          assetHolder.add(fpvDroneBundle.root);
        }
        return fpvDroneBundle.root;
      }

      if (!groundAssets[kind]) {
        const inst =
          kind === 'jeep'
            ? createReconJeep({ id: 902, homeX: 0, homeZ: 0, homeYaw: 0 })
            : createHeavyVehicle({
                id:
                  kind === 'tank'
                    ? 903
                    : kind === 'drone_truck'
                      ? 904
                      : kind === 'cargo'
                        ? 905
                        : 906,
                kind,
                homeX: 0,
                homeZ: 0,
                homeYaw: 0,
              });
        inst.root.position.set(0, 0, 0);
        inst.root.rotation.set(0, 0, 0);
        assetHolder.add(inst.root);
        groundAssets[kind] = inst;
      }
      return groundAssets[kind]!.root;
    };

    const hideAllShowcaseAssets = () => {
      if (aircraftModel) aircraftModel.root.visible = false;
      if (ac130Model) ac130Model.root.visible = false;
      if (fpvDroneBundle) fpvDroneBundle.root.visible = false;
      if (groundAssets.jeep) groundAssets.jeep.root.visible = false;
      if (groundAssets.tank) groundAssets.tank.root.visible = false;
      if (groundAssets.drone_truck) groundAssets.drone_truck.root.visible = false;
      if (groundAssets.cargo) groundAssets.cargo.root.visible = false;
      if (groundAssets.tanker) groundAssets.tanker.root.visible = false;
    };

    let targetYaw = Math.PI * 0.44;
    let targetPitch = 0.14;
    let currentYaw = targetYaw;
    let currentPitch = targetPitch;
    let autoSpinResumeAt = 0;
    let camDist = 2.0;
    let lastSubjectCategory: 'weapon' | 'soldier' | 'asset' | null = null;
    let lastFramedKey = '';
    let wasSoldierGlbReady = soldierModel.isGlbReady();
    let lastStandaloneWeaponRev = standaloneWeapons.getVisualRevision();
    let lastSoldierWeaponRev = soldierWeapons.getVisualRevision();
    let ac130ChildCountCheck = 0;

    const refitActiveSubject = (resetAngles: boolean) => {
      const p = propsRef.current;
      let activeHolder: THREE.Object3D = weaponHolder;
      if (p.subject === 'soldier') activeHolder = soldierHolder;
      else if (p.subject !== 'weapon') activeHolder = assetHolder;

      stageGroup.position.set(0, 0, 0);
      stageGroup.rotation.set(0, 0, 0);
      activeHolder.position.set(0, 0, 0);

      computeVisibleBounds(activeHolder, _previewBounds);
      if (_previewBounds.isEmpty()) {
        _boxCenter.set(0, 0.4, 0);
        _boxSize.set(0.8, 0.8, 0.8);
      } else {
        _previewBounds.getCenter(_boxCenter);
        _previewBounds.getSize(_boxSize);
      }

      activeHolder.position.set(-_boxCenter.x, -_boxCenter.y, -_boxCenter.z);

      const isAirAsset =
        p.subject === 'aircraft' ||
        p.subject === 'ac130' ||
        p.subject === 'fpv_drone';
      const isVehicleAsset =
        p.subject !== 'weapon' && p.subject !== 'soldier';

      const radialSpan = Math.max(0.5, Math.hypot(_boxSize.x, _boxSize.z));
      const discScale = radialSpan * (p.subject === 'soldier' ? 1.25 : isAirAsset ? 1.08 : 1.15);
      turntableDisc.scale.set(discScale, discScale, 1);
      const discY =
        -_boxSize.y * 0.5 -
        (p.subject === 'weapon' ? 0.09 : p.subject === 'fpv_drone' ? 0.14 : 0.015);
      turntableDisc.position.set(0, discY, 0);

      const plinthScale = discScale * 0.94;
      turntablePlinth.scale.set(plinthScale, Math.max(0.4, discScale * 0.25), plinthScale);
      turntablePlinth.position.set(0, discY - 0.018, 0);

      const vTan = Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5);
      const hTan = vTan * Math.max(0.6, camera.aspect);
      const horizR = Math.max(0.18, radialSpan * 0.5);
      const vertR = Math.max(0.14, _boxSize.y * 0.5);

      const padding =
        p.subject === 'weapon'
          ? 1.32
          : p.subject === 'soldier'
            ? 1.28
            : isAirAsset
              ? 1.22
              : 1.25;
      camDist = Math.max(
        0.52,
        (vertR / vTan) * padding,
        (horizR / hTan) * padding
      );

      // Slightly lower camera target so floating bottom info bar sits below the 3D subject cleanly
      camera.near = Math.max(0.03, camDist * 0.02);
      camera.far = Math.max(200, camDist * 10);
      const camElevY = camDist * (isVehicleAsset ? 0.19 : 0.13);
      const lookOffsetY = -camDist * 0.06;
      camera.position.set(0, camElevY, camDist);
      camera.lookAt(0, lookOffsetY, 0);
      camera.updateProjectionMatrix();

      if (resetAngles) {
        if (p.subject === 'weapon') {
          targetYaw = Math.PI * 0.42;
          targetPitch = 0.12;
        } else if (p.subject === 'soldier') {
          targetYaw = 0.34;
          targetPitch = 0.05;
        } else if (isAirAsset) {
          targetYaw = Math.PI * 0.72;
          targetPitch = 0.18;
        } else {
          targetYaw = Math.PI * 0.74;
          targetPitch = 0.16;
        }
        currentYaw = targetYaw;
        currentPitch = targetPitch;
      }

      stageGroup.rotation.set(currentPitch, currentYaw, 0, 'YXZ');
    };

    const applyPreviewProps = () => {
      const p = propsRef.current;

      weaponHolder.visible = p.subject === 'weapon';
      soldierHolder.visible = p.subject === 'soldier';
      assetHolder.visible = p.subject !== 'weapon' && p.subject !== 'soldier';

      standaloneWeapons.setActiveWeapon(p.weaponId);
      standaloneWeapons.setCustomization(p.weaponCamo, p.weaponOptic);
      standaloneWeapons.update(0.016, 0, 0, true, false, 0, null);

      soldierModel.setUniformColor(p.uniformColor);
      soldierModel.setEquipment(p.hasArmor, p.hasBackpack);
      soldierWeapons.setActiveWeapon(p.weaponId);
      soldierWeapons.setCustomization(p.weaponCamo, p.weaponOptic);
      soldierModel.updateWeaponGripOffset(
        soldierWeapons.getRightGripLocalOffset(_gripOffset),
        soldierWeapons.getLeftGripLocalOffset(_leftGripOffset),
        p.weaponId
      );
      const standaloneRevNow = standaloneWeapons.getVisualRevision();
      const soldierWeaponRevNow = soldierWeapons.getVisualRevision();
      if (standaloneRevNow !== lastStandaloneWeaponRev) {
        lastStandaloneWeaponRev = standaloneRevNow;
        if (p.subject === 'weapon') {
          standaloneWeapons.update(0.016, 0, 0, true, false, 0, null);
          refitActiveSubject(false);
        }
      }
      if (soldierWeaponRevNow !== lastSoldierWeaponRev) {
        lastSoldierWeaponRev = soldierWeaponRevNow;
        soldierModel.updateWeaponGripOffset(
          soldierWeapons.getRightGripLocalOffset(_gripOffset),
          soldierWeapons.getLeftGripLocalOffset(_leftGripOffset),
          p.weaponId
        );
        if (p.subject === 'soldier') {
          refitActiveSubject(false);
        }
      }

      if (p.subject === 'soldier') {
        soldierModel.update({
          delta: 0.016,
          elapsed: 0,
          forwardVel: 0,
          rightVel: 0,
          yawRate: 0,
          isGrounded: true,
          isSprinting: false,
          crouchBlend: 0,
          aimPitch: 0,
          aimBlend: 0.25,
          combatBlend: 1,
          reloadProgress: null,
        });
        soldierWeapons.update(0.016, 0, 0, true, false, 0.25, null);
        soldierModel.solveArmsIK(
          soldierWeapons.rightGripTarget,
          soldierWeapons.leftGripTarget,
          soldierWeapons.getLeftGripMode(),
          p.weaponId,
          null,
          soldierWeapons.muzzlePoint,
          soldierWeapons.getReloadPose()
        );
      }

      if (p.subject !== 'weapon' && p.subject !== 'soldier') {
        hideAllShowcaseAssets();
        const activeObj = getOrCreateShowcaseAsset(p.subject);
        activeObj.visible = true;
      }

      const categoryNow: 'weapon' | 'soldier' | 'asset' =
        p.subject === 'weapon'
          ? 'weapon'
          : p.subject === 'soldier'
            ? 'soldier'
            : 'asset';
      const categoryChanged = lastSubjectCategory !== categoryNow;
      const key =
        p.subject === 'weapon'
          ? `w:${p.weaponId}`
          : p.subject === 'soldier'
            ? `s:${wasSoldierGlbReady}`
            : `a:${p.subject}`;

      const subjectChanged = key !== lastFramedKey;
      if (categoryChanged || subjectChanged) {
        lastSubjectCategory = categoryNow;
        lastFramedKey = key;
        refitActiveSubject(subjectChanged || categoryChanged);
      }
    };

    syncSignalRef.current = () => {
      applyPreviewProps();
      ensureLoopRunning();
    };

    // Drag-to-orbit pointer + touch handling
    let dragging = false;
    let activePointerId: number | null = null;
    let lastClientX = 0;
    let lastClientY = 0;

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      dragging = true;
      activePointerId = e.pointerId;
      const pt = getLiveClientToLogical(e.clientX, e.clientY);
      lastClientX = pt.x;
      lastClientY = pt.y;
      setHasInteracted(true);
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!dragging || activePointerId !== e.pointerId) return;
      const pt = getLiveClientToLogical(e.clientX, e.clientY);
      const dx = pt.x - lastClientX;
      const dy = pt.y - lastClientY;
      lastClientX = pt.x;
      lastClientY = pt.y;
      targetYaw += dx * 0.011;
      targetPitch = THREE.MathUtils.clamp(targetPitch + dy * 0.007, -0.45, 0.62);
      autoSpinResumeAt = performance.now() + 1400;
    };

    const endDrag = (e: PointerEvent) => {
      if (activePointerId !== e.pointerId) return;
      dragging = false;
      activePointerId = null;
      autoSpinResumeAt = performance.now() + 1200;
      try {
        if (canvas.hasPointerCapture(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      running = false;
      cancelAnimationFrame(rafId);
      clearTimeout(rafId);
      setContextLost(true);
    };

    const onContextRestored = () => {
      setContextLost(false);
      applyPreviewProps();
      ensureLoopRunning();
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const cr = entry.contentRect;
        const w = Math.max(160, Math.round(cr.width));
        const h = Math.max(100, Math.round(cr.height));
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        refitActiveSubject(false);
      }
    });
    resizeObserver.observe(container);

    let disposed = false;
    let rafId = 0;
    let running = false;
    let lastTimeMs = performance.now();
    let elapsedSec = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        rafId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          rafId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          rafId = window.setTimeout(cb, 80);
        }
      };
      rafId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const p = propsRef.current;
      if (!p.isActive || document.visibilityState === 'hidden') {
        running = false;
        return;
      }

      const nowMs = performance.now();
      const delta = Math.min(0.05, Math.max(0.001, (nowMs - lastTimeMs) / 1000));
      lastTimeMs = nowMs;
      elapsedSec += delta;

      if (!dragging && !p.disableAutoSpin && nowMs >= autoSpinResumeAt) {
        targetYaw += delta * 0.36;
      }

      if (isSoftwareGl) {
        currentYaw = targetYaw;
        currentPitch = targetPitch;
      } else {
        currentYaw = THREE.MathUtils.damp(currentYaw, targetYaw, 14, delta);
        currentPitch = THREE.MathUtils.damp(currentPitch, targetPitch, 14, delta);
      }
      stageGroup.rotation.set(currentPitch, currentYaw, 0, 'YXZ');

      if (p.subject === 'soldier') {
        const readyNow = soldierModel.isGlbReady();
        if (readyNow && !wasSoldierGlbReady) {
          wasSoldierGlbReady = true;
          refitActiveSubject(false);
        }
        soldierModel.update({
          delta,
          elapsed: elapsedSec,
          forwardVel: 0,
          rightVel: 0,
          yawRate: 0,
          isGrounded: true,
          isSprinting: false,
          crouchBlend: 0,
          aimPitch: 0,
          aimBlend: 0.25,
          combatBlend: 1,
          reloadProgress: null,
        });
        soldierWeapons.update(delta, elapsedSec, 0, true, false, 0.25, null);
        soldierModel.solveArmsIK(
          soldierWeapons.rightGripTarget,
          soldierWeapons.leftGripTarget,
          soldierWeapons.getLeftGripMode(),
          p.weaponId,
          null,
          soldierWeapons.muzzlePoint,
          soldierWeapons.getReloadPose()
        );
      } else if (p.subject === 'ac130' && ac130Model) {
        ac130Model.updateProps(delta, 24);
        const childCount = ac130Model.root.children[0]?.children.length ?? 0;
        if (childCount !== ac130ChildCountCheck) {
          ac130ChildCountCheck = childCount;
          refitActiveSubject(false);
        }
      } else if (p.subject === 'fpv_drone' && fpvDroneBundle) {
        fpvDroneBundle.spinRotors(delta, 26);
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    function ensureLoopRunning() {
      if (disposed || running) return;
      if (!propsRef.current.isActive || document.visibilityState === 'hidden') {
        return;
      }
      running = true;
      lastTimeMs = performance.now();
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        running = false;
        cancelAnimationFrame(rafId);
        clearTimeout(rafId);
      } else {
        ensureLoopRunning();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    applyPreviewProps();
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    ensureLoopRunning();

    return () => {
      disposed = true;
      running = false;
      syncSignalRef.current = null;
      cancelAnimationFrame(rafId);
      clearTimeout(rafId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      resizeObserver.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', endDrag);
      canvas.removeEventListener('pointercancel', endDrag);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);

      standaloneWeapons.dispose();
      soldierWeapons.dispose();
      soldierModel.dispose();
      aircraftModel?.dispose();
      ac130Model?.dispose();
      fpvDroneBundle?.dispose();
      groundAssets.jeep?.dispose();
      groundAssets.tank?.dispose();
      groundAssets.drone_truck?.dispose();
      groundAssets.cargo?.dispose();
      groundAssets.tanker?.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      floorTex.dispose();
      plinthGeo.dispose();
      plinthMat.dispose();
      envTarget.dispose();
      renderer.dispose();

      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    };
  }, []);

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`relative w-full h-full overflow-hidden select-none cursor-grab active:cursor-grabbing ${className}`}
    >
      <div
        ref={mountRef}
        aria-label="معاينة ثلاثية الأبعاد تفاعلية"
        className="w-full h-full"
      />
      {contextLost && (
        <div
          dir="rtl"
          className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-[#0d141d]/92 text-xs font-bold text-[#cbd5e1]"
        >
          جارٍ استعادة العرض ثلاثي الأبعاد...
        </div>
      )}
      <div
        dir="rtl"
        className={`pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-[76px] sm:bottom-[64px] lg:bottom-[76px] flex items-center gap-1.5 text-[10px] lg:text-xs font-semibold text-[#cbd5e1] drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] transition-opacity duration-500 ${
          hasInteracted ? 'opacity-30' : 'opacity-85'
        }`}
      >
        <ArrowLeftRight className="w-3.5 h-3.5 text-[#fbbf24]" />
        <span>تدوير 3D</span>
      </div>
    </div>
  );
};
