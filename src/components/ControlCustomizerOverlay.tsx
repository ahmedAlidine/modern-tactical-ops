import React, { useMemo, useRef, useState } from 'react';
import {
  getLiveClientToLogical,
  getLiveLogicalRectCenter,
  getLogicalViewportSize,
} from '../utils/landscapeOrientation';
import {
  ArrowDown,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  Car,
  ChevronDown,
  ChevronUp,
  CloudFog,
  Crosshair,
  Disc,
  Eye,
  Flame,
  Lightbulb,
  LogOut,
  Plane,
  Radio,
  Rocket,
  RotateCcw,
  RotateCw,
  Save,
  Search,
  Shield,
  SwitchCamera,
  Target,
  Volume2,
  X,
} from 'lucide-react';
import {
  AIRCRAFT_CONTROLS_META,
  DRONE_20_9_ANCHORS,
  DRONE_CONTROLS_META,
  DroneControlId,
  MobileControlPresetId,
  applyControlPreset,
  clampControlItem,
  cloneControlLayout,
  ControlItemLayout,
  ControlLayoutConfig,
  ControlMeta,
  ControlTabId,
  getControlFixedStyle,
  isDefaultDroneControlItem,
  isPortraitNarrowViewport,
  resetControlLayoutTab,
  SOLDIER_CONTROLS_META,
  VEHICLE_CONTROLS_META,
} from '../utils/controlLayout';
import { BoostThrustIcon, GuidedMissileIcon } from './DroneFpvOverlay';
import { safeSetPointerCapture } from '../utils/multiTouch';
import { useViewportSize } from '../utils/useViewportSize';

interface ControlCustomizerOverlayProps {
  initialLayout: ControlLayoutConfig;
  initialTab?: ControlTabId;
  onSave: (layout: ControlLayoutConfig) => void;
  onClose: () => void;
}

const MiniOctagon: React.FC<{
  children: React.ReactNode;
  sizeClass: string;
  active?: boolean;
}> = ({ children, sizeClass, active = false }) => (
  <div
    className={`${sizeClass} rounded-full border shadow-[0_4px_12px_rgba(0,0,0,0.6)] flex items-center justify-center ${
      active
        ? 'bg-amber-900/75 border-amber-300/80'
        : 'bg-slate-900/78 border-white/25'
    }`}
  >
    {children}
  </div>
);

const RadarPreview: React.FC<{ sizeClass: string; label: string }> = ({
  sizeClass,
  label,
}) => (
  <div className="flex flex-col items-center gap-0.5 pointer-events-none">
    <div
      className={`${sizeClass} rounded-full bg-[#0b1622] border-2 border-slate-400 flex items-center justify-center relative shadow-lg`}
    >
      <div className="absolute inset-2 rounded-full border border-dashed border-sky-400/50" />
      <div className="absolute inset-4 rounded-full border border-sky-400/40" />
      <div className="w-full h-px bg-sky-500/40" />
      <div className="h-full w-px bg-sky-500/40 absolute" />
      <div className="w-2 h-2 rounded-full bg-amber-400 border border-slate-900" />
      <span className="absolute top-0.5 text-[7px] font-bold text-sky-100">N</span>
    </div>
    <span className="text-[8px] font-mono font-bold text-cyan-200 whitespace-nowrap">
      {label}
    </span>
  </div>
);

function renderControlPreview(tab: ControlTabId, id: string): React.ReactNode {
  if (tab === 'soldier') {
    switch (id) {
      case 'joystick':
        return (
          <div className="w-[106px] h-[106px] rounded-full bg-[#0d141c]/65 border border-white/30 flex items-center justify-center relative shadow-xl">
            <div className="absolute inset-3 rounded-full border border-dashed border-white/20" />
            <div className="w-11 h-11 rounded-full bg-gradient-to-b from-slate-100/85 to-slate-300/75 border border-white flex items-center justify-center">
              <div className="w-3 h-3 rounded-full bg-slate-900/25" />
            </div>
          </div>
        );
      case 'switchWeapon':
        return null;
      case 'reload':
        return (
          <div className="w-[48px] h-[48px] rounded-xl bg-[#0d141c]/65 border border-cyan-300/40 text-white flex items-center justify-center shadow-md">
            <RotateCw className="w-5 h-5" />
          </div>
        );
      case 'prone':
        return (
          <div className="w-[50px] h-[50px] rounded-full bg-[rgba(15,23,42,0.72)] border border-white/35 text-white flex items-center justify-center shadow-md">
            <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor" aria-hidden="true">
              <circle cx="17.5" cy="14" r="2" />
              <path d="M3 16.5h11.5l3.5-1v2.2H3z" />
            </svg>
          </div>
        );
      case 'crouch':
        return (
          <div className="w-[50px] h-[50px] rounded-full bg-[rgba(15,23,42,0.72)] border border-white/35 text-white flex items-center justify-center shadow-md">
            <ArrowDown className="w-5 h-5" />
          </div>
        );
      case 'jump':
        return (
          <div className="w-[50px] h-[50px] rounded-xl bg-[#0d141c]/65 border border-white/35 text-white flex items-center justify-center shadow-md">
            <ArrowUp className="w-5 h-5" />
          </div>
        );
      case 'aim':
        return (
          <div className="w-[56px] h-[56px] rounded-2xl bg-[#0d141c]/68 border border-cyan-300/45 text-cyan-200 flex items-center justify-center shadow-md">
            <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="7.5" strokeOpacity="0.7" />
              <path d="M12 7v10M7 12h10" />
            </svg>
          </div>
        );
      case 'fire':
      default:
        return (
          <div className="w-[78px] h-[78px] rounded-full bg-gradient-to-b from-orange-500/60 to-red-600/80 border-2 border-orange-300/80 text-white flex items-center justify-center shadow-xl p-1.5">
            <div className="w-full h-full rounded-full border border-white/45 bg-black/20 flex items-center justify-center">
              <Crosshair className="w-7 h-7" />
            </div>
          </div>
        );
    }
  }

  if (tab === 'aircraft') {
    switch (id) {
      case 'radar':
        return <RadarPreview sizeClass="w-[58px] h-[58px]" label="420 km/h · 180 m" />;
      case 'pitchRoll':
        return (
          <div className="flex flex-col items-center gap-0.5">
            <div className="relative w-[72px] h-[72px] rounded-full bg-gradient-to-b from-slate-700 to-slate-950 border-2 border-slate-400 flex items-center justify-center shadow-lg">
              <ArrowUp className="absolute top-1 w-2.5 h-2.5 text-cyan-200" />
              <ArrowDown className="absolute bottom-1 w-2.5 h-2.5 text-cyan-200" />
              <ArrowLeft className="absolute left-1 w-2.5 h-2.5 text-cyan-200" />
              <ArrowRight className="absolute right-1 w-2.5 h-2.5 text-cyan-200" />
              <div className="w-7 h-7 rounded-full bg-gradient-to-b from-slate-400 to-slate-700 border border-amber-300" />
            </div>
            <span className="text-[8px] font-bold text-slate-100 whitespace-nowrap">
              PITCH / ROLL
            </span>
          </div>
        );
      case 'throttle':
        return (
          <div className="flex flex-col items-center gap-0.5">
            <div className="flex items-center gap-1.5">
              <div className="relative w-4 h-[62px] rounded bg-slate-950 border border-slate-400 flex justify-center">
                <div className="w-1 h-[84%] my-auto rounded-full bg-slate-800" />
                <div className="absolute bottom-[45%] w-6 h-2.5 rounded-sm bg-gradient-to-b from-amber-300 to-amber-600 border border-slate-100" />
              </div>
              <div className="flex flex-col gap-1">
                <MiniOctagon sizeClass="w-7 h-7">
                  <ChevronUp className="w-3.5 h-3.5 text-slate-100" />
                </MiniOctagon>
                <MiniOctagon sizeClass="w-7 h-7">
                  <ChevronDown className="w-3.5 h-3.5 text-slate-100" />
                </MiniOctagon>
              </div>
            </div>
            <span className="text-[8px] font-bold text-amber-300 whitespace-nowrap">
              THROTTLE
            </span>
          </div>
        );
      case 'switchCam':
        return (
          <div className="flex flex-col items-center gap-0.5">
            <MiniOctagon sizeClass="w-9 h-9">
              <SwitchCamera className="w-4 h-4 text-cyan-200" />
            </MiniOctagon>
            <span className="text-[7.5px] font-bold text-slate-100 whitespace-nowrap">
              SWITCH CAMERA
            </span>
          </div>
        );
      case 'ejectExit':
        return (
          <div className="flex flex-col items-center gap-0.5">
            <MiniOctagon sizeClass="w-9 h-9">
              <LogOut className="w-4 h-4 text-amber-300" />
            </MiniOctagon>
            <span className="text-[7.5px] font-bold text-slate-100 whitespace-nowrap">
              EJECT / EXIT
            </span>
          </div>
        );
      case 'landingGear':
        return (
          <div className="flex flex-col items-center gap-0.5">
            <MiniOctagon sizeClass="w-9 h-9" active>
              <Disc className="w-4 h-4 text-amber-100" />
            </MiniOctagon>
            <span className="text-[7.5px] font-bold text-slate-100 whitespace-nowrap">
              LANDING GEAR
            </span>
          </div>
        );
      case 'flares':
        return (
          <div className="flex flex-col items-center gap-0.5">
            <MiniOctagon sizeClass="w-[46px] h-[46px]">
              <Flame className="w-5 h-5 text-orange-300" />
            </MiniOctagon>
            <span className="text-[8px] font-bold text-orange-200 whitespace-nowrap">
              FLARES
            </span>
          </div>
        );
      case 'fireMg':
        return (
          <div className="flex flex-col items-center gap-0.5">
            <MiniOctagon sizeClass="w-[46px] h-[46px]">
              <Crosshair className="w-5 h-5 text-slate-100" />
            </MiniOctagon>
            <span className="text-[8px] font-bold text-slate-100 leading-none whitespace-nowrap">
              FIRE MG
            </span>
            <span className="text-[6.5px] font-mono font-semibold text-amber-300/90 leading-none whitespace-nowrap">
              M61 VULCAN
            </span>
          </div>
        );
      case 'missileType':
        return (
          <div className="flex flex-col items-center gap-0.5">
            <MiniOctagon sizeClass="w-[46px] h-[46px]" active>
              <Target className="w-5 h-5 text-emerald-300" />
            </MiniOctagon>
            <span className="text-[7.5px] font-bold text-emerald-200 whitespace-nowrap">
              MISSILE TYPE
            </span>
          </div>
        );
      case 'fireMissile':
      default:
        return (
          <div className="flex flex-col items-center gap-0.5">
            <MiniOctagon sizeClass="w-[46px] h-[46px]">
              <Rocket className="w-5 h-5 text-amber-300" />
            </MiniOctagon>
            <span className="text-[8px] font-bold text-slate-100 whitespace-nowrap">
              FIRE MISSILE
            </span>
          </div>
        );
    }
  }

  if (tab === 'drone') {
    switch (id) {
      case 'boost':
        return (
          <div className="relative w-[86px] h-[86px] flex items-center justify-center">
            <div className="w-full h-full rounded-full border-2 border-orange-400 bg-[#12161c]/80 text-orange-300 flex items-center justify-center shadow-[0_0_22px_rgba(249,115,22,0.62)]">
              <BoostThrustIcon className="w-9 h-9" />
            </div>
            <span
              dir="rtl"
              className="absolute top-full mt-1 left-1/2 -translate-x-1/2 text-[10px] font-extrabold text-orange-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] whitespace-nowrap leading-none"
            >
              زيادة سرعة
            </span>
          </div>
        );
      case 'fireAndForget':
        return (
          <div className="relative w-[72px] h-[72px] flex items-center justify-center">
            <div className="w-full h-full rounded-full border-2 border-cyan-400 bg-[#0d1922]/82 text-cyan-200 flex items-center justify-center shadow-[0_0_22px_rgba(34,211,238,0.6)]">
              <GuidedMissileIcon className="w-8 h-8" />
            </div>
            <span
              dir="rtl"
              className="absolute top-full mt-1 left-1/2 -translate-x-1/2 text-[10px] font-extrabold text-cyan-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] whitespace-nowrap leading-none"
            >
              أطلق واترك
            </span>
          </div>
        );
      case 'thermal':
        return (
          <div className="relative w-[64px] h-[64px] flex items-center justify-center">
            <div className="w-full h-full rounded-full border-2 border-amber-400 bg-[#161510]/82 text-amber-300 flex items-center justify-center shadow-[0_0_18px_rgba(251,191,36,0.58)]">
              <Eye className="w-7 h-7" />
            </div>
            <span
              dir="rtl"
              className="absolute top-full mt-1 left-1/2 -translate-x-1/2 text-[10px] font-extrabold text-amber-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] whitespace-nowrap leading-none"
            >
              رؤية حرارية
            </span>
          </div>
        );
      case 'switchCam':
        return (
          <div className="relative w-[60px] h-[60px] flex items-center justify-center">
            <div className="w-full h-full rounded-full border-2 border-emerald-400 bg-[#0e1c1a]/82 text-emerald-300 flex items-center justify-center shadow-[0_0_18px_rgba(52,211,153,0.55)]">
              <SwitchCamera className="w-6 h-6" />
            </div>
            <span
              dir="rtl"
              className="absolute top-full mt-1 left-1/2 -translate-x-1/2 text-[10px] font-extrabold text-emerald-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] whitespace-nowrap leading-none"
            >
              شخص ثالث
            </span>
          </div>
        );
      case 'zoom':
      default:
        return (
          <div className="relative w-[64px] h-[64px] flex items-center justify-center">
            <div className="relative w-full h-full rounded-full border-2 border-white/90 bg-[#10161d]/82 text-white flex items-center justify-center shadow-[0_0_18px_rgba(255,255,255,0.48)]">
              <Search className="w-6 h-6" />
              <span
                dir="ltr"
                className="absolute -top-1 -right-1 w-6 h-6 rounded-full bg-white text-slate-950 border border-slate-900 text-[10px] font-black flex items-center justify-center shadow tabular-nums"
              >
                1X
              </span>
            </div>
            <span
              dir="rtl"
              className="absolute top-full mt-1 left-1/2 -translate-x-1/2 text-[10px] font-extrabold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] whitespace-nowrap leading-none"
            >
              تقريب 1X
            </span>
          </div>
        );
    }
  }

  // Vehicle tab
  switch (id) {
    case 'radar':
      return <RadarPreview sizeClass="w-[66px] h-[66px]" label="64 km/h" />;
    case 'horn':
      return (
        <div className="flex flex-col items-center gap-0.5">
          <MiniOctagon sizeClass="w-11 h-11">
            <Volume2 className="w-5 h-5 text-[#f7f4e6]" />
          </MiniOctagon>
          <span className="text-[8px] font-bold text-[#f6f2df]">HORN</span>
        </div>
      );
    case 'lights':
      return (
        <div className="flex flex-col items-center gap-0.5">
          <MiniOctagon sizeClass="w-11 h-11" active>
            <Lightbulb className="w-5 h-5 text-[#fff199]" />
          </MiniOctagon>
          <span className="text-[8px] font-bold text-[#f6f2df] whitespace-nowrap">
            LIGHTS
          </span>
        </div>
      );
    case 'steerPad':
      return (
        <div className="flex items-center gap-[14px]">
          <div className="w-[62px] h-[62px] rounded-full bg-[rgba(15,23,42,0.74)] border border-white/25 flex flex-col items-center justify-center gap-0.5 shadow-lg">
            <ArrowLeft className="w-5 h-5 text-[#f7f4e6]" />
            <span className="text-[8.5px] font-bold text-[#f6f2df]">LEFT</span>
          </div>
          <div className="w-[62px] h-[62px] rounded-full bg-[rgba(15,23,42,0.74)] border border-white/25 flex flex-col items-center justify-center gap-0.5 shadow-lg">
            <ArrowRight className="w-5 h-5 text-[#f7f4e6]" />
            <span className="text-[8.5px] font-bold text-[#f6f2df]">RIGHT</span>
          </div>
        </div>
      );
    case 'switchCam':
      return (
        <div className="flex flex-col items-center gap-0.5">
          <MiniOctagon sizeClass="w-11 h-11">
            <SwitchCamera className="w-5 h-5 text-[#f7f4e6]" />
          </MiniOctagon>
          <span className="text-[8px] font-bold text-[#f6f2df] whitespace-nowrap">
            CAMERA
          </span>
        </div>
      );
    case 'exitVehicle':
      return (
        <div className="flex flex-col items-center gap-0.5">
          <MiniOctagon sizeClass="w-11 h-11">
            <LogOut className="w-5 h-5 text-[#ffe8b5]" />
          </MiniOctagon>
          <span className="text-[8px] font-bold text-[#f6f2df] whitespace-nowrap">
            EXIT
          </span>
        </div>
      );
    case 'smoke':
      return (
        <div className="flex flex-col items-center gap-0.5">
          <MiniOctagon sizeClass="w-11 h-11">
            <CloudFog className="w-5 h-5 text-slate-100" />
          </MiniOctagon>
          <span className="text-[8px] font-bold text-[#f6f2df] whitespace-nowrap">
            SMOKE
          </span>
        </div>
      );
    case 'fireWeapon':
      return (
        <div className="flex flex-col items-center gap-0.5">
          <MiniOctagon sizeClass="w-11 h-11">
            <Crosshair className="w-5 h-5 text-[#ffd7b8]" />
          </MiniOctagon>
          <span className="text-[8px] font-bold text-[#f6f2df] whitespace-nowrap">
            FIRE MG
          </span>
        </div>
      );
    case 'brake':
      return (
        <div className="flex flex-col items-center gap-0.5">
          <MiniOctagon sizeClass="w-[54px] h-[54px]">
            <span className="text-[10px] font-extrabold text-[#f7f4e6]">BRK</span>
          </MiniOctagon>
          <span className="text-[8.5px] font-bold text-[#f6f2df]">BRAKE</span>
        </div>
      );
    case 'accelerate':
    default:
      return (
        <div className="flex flex-col items-center gap-0.5">
          <div className="w-[58px] h-[72px] rounded-full bg-[rgba(15,23,42,0.74)] border border-amber-300/45 flex items-center justify-center shadow-lg">
            <span className="text-[10px] font-extrabold text-amber-300">GAS</span>
          </div>
          <span className="text-[8.5px] font-bold text-[#f6f2df]">GAS</span>
        </div>
      );
  }
}

export const ControlCustomizerOverlay: React.FC<ControlCustomizerOverlayProps> = ({
  initialLayout,
  initialTab = 'soldier',
  onSave,
  onClose,
}) => {
  const viewport = useViewportSize();
  const [tab, setTab] = useState<ControlTabId>(initialTab);
  const [draft, setDraft] = useState<ControlLayoutConfig>(() =>
    cloneControlLayout(initialLayout)
  );
  const [selectedId, setSelectedId] = useState<string>(() => {
    if (initialTab === 'aircraft') return 'pitchRoll';
    if (initialTab === 'vehicle') return 'steerPad';
    if (initialTab === 'drone') return 'boost';
    return 'fire';
  });
  const [savedNotice, setSavedNotice] = useState(false);

  const dragRef = useRef<{
    pointerId: number;
    controlId: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const metaList: ReadonlyArray<ControlMeta> = useMemo(() => {
    if (tab === 'aircraft') return AIRCRAFT_CONTROLS_META;
    if (tab === 'vehicle') return VEHICLE_CONTROLS_META;
    if (tab === 'drone') return DRONE_CONTROLS_META;
    return SOLDIER_CONTROLS_META;
  }, [tab]);

  const currentGroup = draft[tab] as Record<string, ControlItemLayout>;
  const activeSelectedId = currentGroup[selectedId] ? selectedId : metaList[0].id;
  const selectedItem = currentGroup[activeSelectedId];
  const selectedMeta =
    metaList.find((m) => m.id === activeSelectedId) ?? metaList[0];

  const updateControl = (id: string, patch: Partial<ControlItemLayout>) => {
    setDraft((prev) => {
      const next = cloneControlLayout(prev);
      const group = next[tab] as Record<string, ControlItemLayout>;
      const prevItem = group[id];
      if (!prevItem) return prev;
      group[id] = clampControlItem({ ...prevItem, ...patch });
      return next;
    });
  };

  const handleTabChange = (nextTab: ControlTabId) => {
    setTab(nextTab);
    dragRef.current = null;
    if (nextTab === 'soldier') setSelectedId('fire');
    else if (nextTab === 'aircraft') setSelectedId('pitchRoll');
    else if (nextTab === 'drone') setSelectedId('boost');
    else setSelectedId('steerPad');
  };

  const handleSave = () => {
    onSave(draft);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1500);
  };

  const handleReset = () => {
    setDraft((prev) => resetControlLayoutTab(prev, tab));
  };

  return (
    <div
      dir="rtl"
      data-testid="control-customizer-overlay"
      className="fixed inset-0 z-[70] bg-[#0b121a] select-none overflow-hidden touch-none"
      style={{
        backgroundImage:
          'linear-gradient(rgba(148,163,184,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.08) 1px, transparent 1px)',
        backgroundSize: '36px 36px',
      }}
    >
      {/* Subtle tactical center reticle crosshair for alignment */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 flex items-center justify-center opacity-25"
      >
        <div className="w-px h-full bg-amber-300/40 absolute" />
        <div className="h-px w-full bg-amber-300/40 absolute" />
        <div className="w-12 h-12 rounded-full border border-amber-300/60" />
      </div>

      {/* Stacked Top Toolbar + Selected Button Inspector (Zero overlap on narrow screens) */}
      <div className="fixed top-2 inset-x-2 z-30 flex flex-col items-center gap-1.5 pointer-events-none">
        <div className="pointer-events-auto w-full flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 rounded-xl bg-[#111923] border border-[#475569] px-2.5 py-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.75)]">
          {/* 4 Mode Tabs (Soldier / Aircraft / Vehicle / Drone FPV) */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                { id: 'soldier', label: 'الجندي', icon: Shield },
                { id: 'aircraft', label: 'الطائرة المقاتلة F-16', icon: Plane },
                { id: 'vehicle', label: 'المركبات والدبابات', icon: Car },
                { id: 'drone', label: 'الطائرة المسيرة FPV', icon: Radio },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleTabChange(id)}
                  className={`px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg border text-[11px] sm:text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-gradient-to-b from-[#d97706] to-[#92400e] border-[#fde68a] text-white shadow'
                      : 'bg-[#1a2430] border-[#334155] text-[#cbd5e1] hover:border-[#94a3b8]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {/* Save / Reset / Close Actions */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleSave}
              className="px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg bg-gradient-to-b from-[#16a34a] to-[#15803d] border border-[#86efac] text-[11px] sm:text-xs font-bold text-white flex items-center gap-1 cursor-pointer active:scale-95 transition-transform"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savedNotice ? 'تم الحفظ' : 'حفظ'}</span>
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg bg-[#1e293b] border border-[#64748b] text-[11px] sm:text-xs font-bold text-[#f1f5f9] flex items-center gap-1 hover:border-amber-300 cursor-pointer active:scale-95 transition-transform"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-300" />
              <span>إعادة ضبط</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg bg-[#3b1d20] border border-red-400/70 text-[11px] sm:text-xs font-bold text-red-100 flex items-center gap-1 hover:bg-[#522328] cursor-pointer active:scale-95 transition-transform"
            >
              <X className="w-3.5 h-3.5" />
              <span>خروج</span>
            </button>
          </div>
        </div>

        {/* Mobile Quick Presets for Soldier Layout */}
        {tab === 'soldier' && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-xl bg-[#101822] border border-cyan-400/35 px-2.5 py-1.5 shadow">
            <span className="text-[10px] font-bold text-cyan-200 ml-1">
              قوالب الهاتف:
            </span>
            {(
              [
                { id: 'standard', label: 'قياسي للهاتف' },
                { id: 'claw', label: '4 أصابع Claw' },
                { id: 'lefty', label: 'أعسر (يمين)' },
              ] as ReadonlyArray<{ id: MobileControlPresetId; label: string }>
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setDraft((prev) => applyControlPreset(prev, preset.id))}
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#1a2534] border border-white/20 hover:border-amber-300 text-[11px] font-bold text-slate-100 cursor-pointer transition-colors"
              >
                {preset.label}
              </button>
            ))}
          </div>
        )}

        {/* Selected Button Inspector (Scale 50%-150% & Opacity 20%-100%) */}
        <div className="pointer-events-auto w-[min(94vw,540px)] rounded-xl bg-[#0f1722] border border-amber-400/70 px-3 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.85)]">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
          <div className="flex items-center gap-1.5 text-amber-300">
            <span className="w-2 h-2 rounded-full bg-amber-400" />
            <span className="truncate">{selectedMeta.labelAr}</span>
            <span className="text-[10px] font-mono text-slate-400">
              ({selectedMeta.labelEn})
            </span>
          </div>
          <span className="text-[10px] font-normal text-slate-300">
            المس أي زر واسحبه بحرية على الشاشة
          </span>
        </div>

        <div className="mt-1.5 grid grid-cols-2 gap-3" dir="ltr">
          <label className="flex flex-col gap-0.5 text-[10px] font-bold text-slate-200">
            <div className="flex items-center justify-between">
              <span>Scale</span>
              <span className="font-mono text-amber-300">
                {Math.round(selectedItem.scale * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={50}
              max={150}
              step={1}
              value={Math.round(selectedItem.scale * 100)}
              onChange={(e) =>
                updateControl(activeSelectedId, {
                  scale: Number(e.target.value) / 100,
                })
              }
              className="w-full accent-amber-400 cursor-pointer h-1.5"
            />
          </label>

          <label className="flex flex-col gap-0.5 text-[10px] font-bold text-slate-200">
            <div className="flex items-center justify-between">
              <span>Opacity</span>
              <span className="font-mono text-cyan-300">
                {Math.round(selectedItem.opacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={20}
              max={100}
              step={1}
              value={Math.round(selectedItem.opacity * 100)}
              onChange={(e) =>
                updateControl(activeSelectedId, {
                  opacity: Number(e.target.value) / 100,
                })
              }
              className="w-full accent-cyan-400 cursor-pointer h-1.5"
            />
          </label>
        </div>
        </div>
      </div>

      {/* Live Draggable Controls Canvas */}
      <div className="fixed inset-0 z-10 overflow-hidden" dir="ltr">
        {metaList.map((meta) => {
          const item = currentGroup[meta.id];
          if (!item) return null;
          const isPortrait = isPortraitNarrowViewport(viewport.width, viewport.height);
          const useDroneAnchor =
            tab === 'drone' &&
            !isPortrait &&
            isDefaultDroneControlItem(meta.id as DroneControlId, item);
          const anchor =
            tab === 'drone' ? DRONE_20_9_ANCHORS[meta.id as DroneControlId] : null;
          const itemStyle: React.CSSProperties =
            useDroneAnchor && anchor
              ? {
                  position: 'fixed',
                  right: `calc(${anchor.rightPx - 4}px + var(--sar))`,
                  bottom: `calc(${anchor.bottomPx - 4}px + var(--sab))`,
                  opacity: item.opacity,
                }
              : getControlFixedStyle(item, { tab, id: meta.id, viewport });
          const isSelected = meta.id === activeSelectedId;
          return (
            <div
              key={`${tab}-${meta.id}`}
              data-testid={`customizer-item-${tab}-${meta.id}`}
              style={itemStyle}
              onPointerDown={(e) => {
                e.stopPropagation();
                setSelectedId(meta.id);
                const rect = e.currentTarget.getBoundingClientRect();
                const center = getLiveLogicalRectCenter(rect);
                const pt = getLiveClientToLogical(e.clientX, e.clientY);
                dragRef.current = {
                  pointerId: e.pointerId,
                  controlId: meta.id,
                  offsetX: pt.x - center.x,
                  offsetY: pt.y - center.y,
                };
                safeSetPointerCapture(e.currentTarget, e.pointerId);
              }}
              onPointerMove={(e) => {
                const drag = dragRef.current;
                if (!drag || drag.pointerId !== e.pointerId || drag.controlId !== meta.id) {
                  return;
                }
                e.stopPropagation();
                const logicalVp = getLogicalViewportSize();
                const vw = Math.max(1, logicalVp.width);
                const vh = Math.max(1, logicalVp.height);
                const pt = getLiveClientToLogical(e.clientX, e.clientY);
                const nextX = ((pt.x - drag.offsetX) / vw) * 100;
                const nextY = ((pt.y - drag.offsetY) / vh) * 100;
                updateControl(meta.id, { xPct: nextX, yPct: nextY });
              }}
              onPointerUp={(e) => {
                if (dragRef.current?.pointerId === e.pointerId) {
                  e.stopPropagation();
                  dragRef.current = null;
                }
              }}
              onPointerCancel={() => {
                dragRef.current = null;
              }}
              onLostPointerCapture={() => {
                dragRef.current = null;
              }}
              aria-label={`تحريك ${meta.labelAr}`}
              className={`touch-none select-none cursor-grab active:cursor-grabbing ${
                tab === 'drone' ? 'rounded-full p-1' : 'rounded-xl p-1'
              } ${
                isSelected
                  ? 'z-20 ring-2 ring-amber-400 bg-amber-400/10 shadow-[0_0_18px_rgba(251,191,36,0.4)]'
                  : 'z-10 ring-1 ring-dashed ring-white/25 hover:ring-cyan-300/70'
              }`}
            >
              <div className="pointer-events-none flex items-center justify-center">
                {renderControlPreview(tab, meta.id)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
