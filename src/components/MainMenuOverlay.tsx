import React, { useEffect, useRef, useState } from 'react';
import {
  Backpack,
  Check,
  ChevronLeft,
  Coins,
  Loader2,
  Lock,
  LogOut,
  Maximize2,
  Minimize2,
  Pencil,
  Shield,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  GraphicsQuality,
  GraphicsSettingsConfig,
  LookSensitivity,
  MobileSettingsConfig,
  PurchasableVehicleId,
  UniformColorId,
  WeaponCamo,
  WeaponId,
  WeaponOptic,
} from '../types/controls';
import { UNIFORM_COLORS, clampPlayerNameInput, validatePlayerName } from '../multiplayer/roomLogic';
import { WEAPON_CATALOG_ORDER, WEAPON_SPECS } from '../scene/weaponsModel';
import modernBaseBg from '../assets/images/modern_ops_base_bg_1797349200270.jpg';
import { getInstalledGameVersion } from '../config/appVersion';
import { VEHICLE_SHOP_CATALOG, WEAPON_PRICES } from '../utils/playerProfile';
import { ArmoryPreview3D, ArmoryPreviewSubject } from './ArmoryPreview3D';
import { SettingsPanel } from './SettingsPanel';

type MenuModal = 'none' | 'armory' | 'nameGate' | 'settings' | 'exit';
type ArmoryTab =
  | 'aircraft'
  | 'cars'
  | 'armored'
  | 'tanks'
  | 'soldier_gear';
type HangarShowcaseSubject = Exclude<ArmoryPreviewSubject, 'weapon' | 'soldier'>;

interface MainMenuOverlayProps {
  playerName: string;
  hasConfirmedName: boolean;
  onPlayerNameChange: (name: string) => void;
  onConfirmPlayerName: (name: string) => void;
  playerXp: number;
  bestScore?: number;
  currency: number;
  purchasedWeapons: WeaponId[];
  purchasedVehicles: PurchasableVehicleId[];
  lookSensitivity: LookSensitivity;
  cameraSensitivity?: number;
  onSensitivityChange: (sens: LookSensitivity) => void;
  onCameraSensitivityChange?: (sens: number) => void;
  soundEnabled: boolean;
  onSoundEnabledChange: (on: boolean) => void;
  masterVolume: number;
  onMasterVolumeChange: (vol: number) => void;
  graphicsQuality: GraphicsQuality;
  graphicsSettings?: GraphicsSettingsConfig;
  onGraphicsQualityChange: (q: GraphicsQuality) => void;
  onGraphicsSettingsChange?: (settings: GraphicsSettingsConfig) => void;
  mobileSettings: MobileSettingsConfig;
  onUpdateMobileSettings: (patch: Partial<MobileSettingsConfig>) => void;
  gyroSupported: boolean;
  onRequestGyroPermission: () => void;
  weaponId: WeaponId;
  onWeaponIdChange: (id: WeaponId) => boolean;
  onPurchaseVehicle: (id: PurchasableVehicleId) => boolean;
  weaponCamo: WeaponCamo;
  onWeaponCamoChange: (camo: WeaponCamo) => void;
  weaponOptic: WeaponOptic;
  onWeaponOpticChange: (optic: WeaponOptic) => void;
  uniformColor: UniformColorId;
  onUniformColorChange: (color: UniformColorId) => void;
  hasArmor: boolean;
  onToggleArmor: () => void;
  hasBackpack: boolean;
  onToggleBackpack: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onEnterCombat: () => void;
  onEnterTraining: () => void;
  onEnterMultiplayerLobby: () => void;
  onQuickDeployOnline?: () => Promise<{ ok: boolean; error?: string }>;
  deployBusy?: boolean;
  onResetSession: () => void;
  onOpenControlCustomizer?: () => void;
}

const CAMO_OPTIONS: Array<{
  id: WeaponCamo;
  label: string;
  swatch: string;
}> = [
  { id: 'classic', label: 'أسود تكتيكي مطفي', swatch: '#1c2026' },
  { id: 'desert', label: 'تمويه صحراوي حديث', swatch: '#b99d70' },
  { id: 'olive', label: 'رمادي-زيتي قوات خاصة', swatch: '#4a5448' },
  { id: 'carbon', label: 'كربون شبح داكن', swatch: '#11161c' },
];

const OPTIC_OPTIONS: Array<{
  id: WeaponOptic;
  label: string;
  zoomLabel: string;
}> = [
  { id: 'iron', label: 'منظار حديدي تكتيكي', zoomLabel: '1.0x' },
  { id: 'reddot', label: 'منظار نقطة حمراء Red Dot', zoomLabel: '1.2x' },
  { id: 'scope2x', label: 'منظار هولوغرافيك مقرب', zoomLabel: '2.0x' },
];

function ModernOpsEmblem() {
  return (
    <svg
      viewBox="0 0 64 64"
      className="w-8 h-8 sm:w-10 sm:h-10 shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.7)]"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="squadGold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f5d57d" />
          <stop offset="50%" stopColor="#e5a934" />
          <stop offset="100%" stopColor="#a97018" />
        </linearGradient>
        <linearGradient id="squadMetal" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2c2f32" />
          <stop offset="100%" stopColor="#141618" />
        </linearGradient>
      </defs>
      <path
        d="M32 4 L54 14 L50 42 L32 58 L14 42 L10 14 Z"
        fill="url(#squadMetal)"
        stroke="url(#squadGold)"
        strokeWidth="2.8"
      />
      <path
        d="M32 9 L49 17 L45.5 39.5 L32 52.5 L18.5 39.5 L15 17 Z"
        fill="none"
        stroke="rgba(229,169,52,0.45)"
        strokeWidth="1.2"
      />
      {/* Tactical winged chevron star */}
      <path
        d="M32 18 L34.8 25 L43 22 L37.5 29 L45 33 L36 33 L32 42 L28 33 L19 33 L26.5 29 L21 22 L29.2 25 Z"
        fill="url(#squadGold)"
      />
      <path
        d="M23 41 L32 47 L41 41"
        fill="none"
        stroke="#f5d57d"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

type ArmoryWeaponFilter =
  | 'all'
  | 'ar'
  | 'smg_lmg'
  | 'sniper'
  | 'shotgun'
  | 'pistol'
  | 'launcher';

const ARMORY_WEAPON_FILTERS: ReadonlyArray<{
  id: ArmoryWeaponFilter;
  label: string;
}> = [
  { id: 'all', label: 'الكل' },
  { id: 'ar', label: 'هجومي' },
  { id: 'smg_lmg', label: 'رشاش' },
  { id: 'sniper', label: 'قنص' },
  { id: 'shotgun', label: 'شوزن' },
  { id: 'pistol', label: 'مسدس' },
  { id: 'launcher', label: 'قاذفات' },
];

const VEHICLE_SHOWCASE_META: Record<
  HangarShowcaseSubject,
  {
    nameAr: string;
    subtitleAr: string;
    typeSpecAr: string;
    stat1Label: string;
    stat1Val: number;
    stat2Label: string;
    stat2Val: number;
    defaultBadge?: string;
    purchasableId?: PurchasableVehicleId;
  }
> = {
  aircraft: {
    nameAr: 'مقاتلة F-16 فالكون',
    subtitleAr: 'قصف صاروخي متعدد',
    typeSpecAr: 'النوع: مقاتلة تكتيكية · تسليح جو-أرض',
    stat1Label: 'الضرر',
    stat1Val: 94,
    stat2Label: 'السرعة',
    stat2Val: 100,
    purchasableId: 'aircraft',
  },
  ac130: {
    nameAr: 'طائرة C-130 هيركوليز',
    subtitleAr: 'دعم ناري وقصف ثقيل',
    typeSpecAr: 'النوع: طائرة دعم جوي · مدفع 105mm و40mm',
    stat1Label: 'الضرر',
    stat1Val: 98,
    stat2Label: 'السرعة',
    stat2Val: 66,
    defaultBadge: 'دعم جوي',
  },
  fpv_drone: {
    nameAr: 'طائرة مسيّرة FPV',
    subtitleAr: 'استطلاع وانقضاض تكتيكي',
    typeSpecAr: 'النوع: مسيّرة انتحارية · توجيه مباشر',
    stat1Label: 'الضرر',
    stat1Val: 84,
    stat2Label: 'السرعة',
    stat2Val: 92,
    defaultBadge: 'دعم ميداني',
  },
  jeep: {
    nameAr: 'جيب الاستطلاع JLTV',
    subtitleAr: '4x4 مسلح سريع الحركة',
    typeSpecAr: 'النوع: مركبة استطلاع · رشاش M2 .50 Cal',
    stat1Label: 'التدريع',
    stat1Val: 52,
    stat2Label: 'السرعة',
    stat2Val: 94,
    purchasableId: 'jeep',
  },
  drone_truck: {
    nameAr: 'شاحنة المسيّرات',
    subtitleAr: 'منصة إطلاق FPV مدرعة',
    typeSpecAr: 'النوع: مدرعة قيادة · قاذف مسيّرات رباعي',
    stat1Label: 'التدريع',
    stat1Val: 72,
    stat2Label: 'السرعة',
    stat2Val: 68,
    purchasableId: 'drone_truck',
  },
  cargo: {
    nameAr: 'شاحنة إمداد مدرعة',
    subtitleAr: 'نقل وذخيرة ثقيلة',
    typeSpecAr: 'النوع: مدرعة دعم لوجستي · دفع 6x6',
    stat1Label: 'التدريع',
    stat1Val: 76,
    stat2Label: 'السرعة',
    stat2Val: 64,
    defaultBadge: 'متاحة بالميدان',
  },
  tanker: {
    nameAr: 'ناقلة وقود مدرعة',
    subtitleAr: 'وحدة تزويد ثقيلة',
    typeSpecAr: 'النوع: شاحنة تزويد مدرعة · هيكل مقوّى',
    stat1Label: 'التدريع',
    stat1Val: 70,
    stat2Label: 'السرعة',
    stat2Val: 58,
    defaultBadge: 'متاحة بالميدان',
  },
  tank: {
    nameAr: 'دبابة أبرامز M1A2',
    subtitleAr: 'مدفع ثقيل 120mm',
    typeSpecAr: 'النوع: دبابة قتال رئيسية · درع مركّب',
    stat1Label: 'الضرر',
    stat1Val: 100,
    stat2Label: 'التدريع',
    stat2Val: 98,
    purchasableId: 'tank',
  },
};

type HangarIconKind =
  | WeaponId
  | HangarShowcaseSubject
  | 'soldier_uniform'
  | 'armor_vest'
  | 'tactical_pack';

function HangarItemIcon({ kind }: { kind: HangarIconKind }) {
  const cls = 'w-11 h-7 lg:w-14 lg:h-9 shrink-0 text-[#cbd5e1] drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]';
  switch (kind) {
    case 'aircraft':
      return (
        <svg viewBox="0 0 64 36" className={cls} fill="currentColor" aria-hidden="true">
          <path d="M59 19 L42 17 L24 5 L20 6 L29 17 L14 16 L8 9 L4 9 L8 18 L4 27 L8 27 L14 20 L29 20 L20 31 L24 32 L42 20 Z" />
        </svg>
      );
    case 'ac130':
      return (
        <svg viewBox="0 0 64 36" className={cls} fill="currentColor" aria-hidden="true">
          <path d="M58 18 C58 15 47 14 39 14 L25 4 L21 4 L27 14 L12 14 L7 7 L3 7 L6 17 L3 26 L7 26 L12 20 L27 20 L21 32 L25 32 L39 21 C47 21 58 20 58 18 Z" />
          <rect x="30" y="9" width="2" height="5" opacity="0.7" />
          <rect x="30" y="21" width="2" height="5" opacity="0.7" />
        </svg>
      );
    case 'fpv_drone':
      return (
        <svg viewBox="0 0 64 36" className={cls} fill="currentColor" aria-hidden="true">
          <path d="M54 18 L18 6 L14 10 L24 17 L10 18 L24 19 L14 26 L18 30 Z" />
          <circle cx="54" cy="18" r="2.2" fill="#fbbf24" />
        </svg>
      );
    case 'jeep':
      return (
        <svg viewBox="0 0 64 36" className={cls} fill="currentColor" aria-hidden="true">
          <path d="M8 22 L10 15 L22 14 L28 9 L44 9 L50 15 L56 17 L56 23 L52 24 A4 4 0 0 1 44 24 L22 24 A4 4 0 0 1 14 24 Z" />
          <circle cx="18" cy="25" r="4" fill="#0f172a" stroke="currentColor" strokeWidth="2" />
          <circle cx="48" cy="25" r="4" fill="#0f172a" stroke="currentColor" strokeWidth="2" />
        </svg>
      );
    case 'drone_truck':
      return (
        <svg viewBox="0 0 64 36" className={cls} fill="currentColor" aria-hidden="true">
          <path d="M6 23 L6 12 L26 12 L26 15 L36 15 L40 9 L51 9 L56 16 L56 23 Z" />
          <path d="M9 11 L24 6 L25 9 L9 12 Z" fill="#fbbf24" opacity="0.85" />
          <circle cx="15" cy="25" r="3.8" fill="#0f172a" stroke="currentColor" strokeWidth="2" />
          <circle cx="48" cy="25" r="3.8" fill="#0f172a" stroke="currentColor" strokeWidth="2" />
        </svg>
      );
    case 'cargo':
      return (
        <svg viewBox="0 0 64 36" className={cls} fill="currentColor" aria-hidden="true">
          <rect x="6" y="10" width="31" height="13" rx="1.5" />
          <path d="M39 11 L50 11 L56 17 L56 23 L39 23 Z" />
          <circle cx="14" cy="25" r="3.6" fill="#0f172a" stroke="currentColor" strokeWidth="2" />
          <circle cx="29" cy="25" r="3.6" fill="#0f172a" stroke="currentColor" strokeWidth="2" />
          <circle cx="48" cy="25" r="3.6" fill="#0f172a" stroke="currentColor" strokeWidth="2" />
        </svg>
      );
    case 'tanker':
      return (
        <svg viewBox="0 0 64 36" className={cls} fill="currentColor" aria-hidden="true">
          <rect x="6" y="11" width="31" height="11" rx="5.5" />
          <path d="M39 12 L50 12 L56 17 L56 23 L39 23 Z" />
          <circle cx="14" cy="25" r="3.6" fill="#0f172a" stroke="currentColor" strokeWidth="2" />
          <circle cx="29" cy="25" r="3.6" fill="#0f172a" stroke="currentColor" strokeWidth="2" />
          <circle cx="48" cy="25" r="3.6" fill="#0f172a" stroke="currentColor" strokeWidth="2" />
        </svg>
      );
    case 'tank':
      return (
        <svg viewBox="0 0 64 36" className={cls} fill="currentColor" aria-hidden="true">
          <path d="M18 11 L39 11 L43 15 L60 15 L60 17 L43 17 L41 19 L17 19 Z" />
          <rect x="8" y="20" width="44" height="7" rx="3.5" />
        </svg>
      );
    case 'bazooka':
    case 'at4':
    case 'jokr':
      return (
        <svg viewBox="0 0 64 36" className={cls} fill="currentColor" aria-hidden="true">
          <path d="M5 14 L54 14 L58 17 L54 20 L5 20 Z" />
          <rect x="24" y="20" width="5" height="8" rx="1" />
          <rect x="40" y="10" width="7" height="4" rx="1" fill="#fbbf24" />
        </svg>
      );
    case 'kar98k':
      return (
        <svg viewBox="0 0 64 36" className={cls} fill="currentColor" aria-hidden="true">
          <path d="M4 21 L18 17 L38 17 L42 15 L60 15 L60 17 L42 17 L38 20 L22 20 L12 27 L5 25 Z" />
          <rect x="26" y="11" width="14" height="3" rx="1" fill="#fbbf24" />
        </svg>
      );
    case 'soldier_uniform':
      return <Shield className="w-7 h-7 lg:w-8 lg:h-8 text-[#fbbf24] shrink-0" />;
    case 'armor_vest':
      return <Shield className="w-7 h-7 lg:w-8 lg:h-8 text-[#6ee7b7] shrink-0" />;
    case 'tactical_pack':
      return <Backpack className="w-7 h-7 lg:w-8 lg:h-8 text-[#fbbf24] shrink-0" />;
    default: {
      const wClass = WEAPON_SPECS[kind as WeaponId]?.weaponClass;
      if (wClass === 'pistol') {
        return (
          <svg viewBox="0 0 64 36" className={cls} fill="currentColor" aria-hidden="true">
            <rect x="14" y="10" width="32" height="6" rx="1.2" />
            <path d="M16 16 L24 16 L21 30 L13 29 Z" />
          </svg>
        );
      }
      if (wClass === 'sniper') {
        return (
          <svg viewBox="0 0 64 36" className={cls} fill="currentColor" aria-hidden="true">
            <path d="M4 21 L18 17 L38 17 L42 15 L60 15 L60 17 L42 17 L38 20 L22 20 L12 27 L5 25 Z" />
            <rect x="26" y="11" width="14" height="3" rx="1" fill="#fbbf24" />
          </svg>
        );
      }
      if (wClass === 'shotgun') {
        return (
          <svg viewBox="0 0 64 36" className={cls} fill="currentColor" aria-hidden="true">
            <path d="M4 17 L18 14 L58 14 L58 17 L44 17 L44 20 L16 20 L8 26 L4 24 Z" />
          </svg>
        );
      }
      return (
        <svg viewBox="0 0 64 24" className={cls} fill="currentColor" aria-hidden="true">
          <path d="M2 10 L14 10 L16 8 L36 8 L38 6 L43 6 L44 8 L50 8 L50 9.5 L61 9.5 L61 11.5 L50 11.5 L49 13 L35 13 L33 21 L29 20 L30 13 L23 13 L20 19 L17 18.5 L19 13 L13 13 L11 16 L3 16 Z" />
        </svg>
      );
    }
  }
}

function RifleMenuIcon() {
  return (
    <svg
      viewBox="0 0 64 24"
      className="w-7 h-4 sm:w-8 sm:h-4 shrink-0 text-[#cbd5e1]"
      fill="currentColor"
      aria-hidden="true"
    >
      {/* Modern M4A1 tactical carbine silhouette */}
      <path d="M2 10 L14 10 L16 8 L36 8 L38 6 L43 6 L44 8 L50 8 L50 9.5 L61 9.5 L61 11.5 L50 11.5 L49 13 L35 13 L33 21 L29 20 L30 13 L23 13 L20 19 L17 18.5 L19 13 L13 13 L11 16 L3 16 Z" />
    </svg>
  );
}

export const MainMenuOverlay: React.FC<MainMenuOverlayProps> = ({
  playerName,
  hasConfirmedName,
  onPlayerNameChange,
  onConfirmPlayerName,
  playerXp,
  bestScore = 0,
  currency,
  purchasedWeapons,
  purchasedVehicles,
  lookSensitivity,
  cameraSensitivity,
  onSensitivityChange,
  onCameraSensitivityChange,
  soundEnabled,
  onSoundEnabledChange,
  masterVolume,
  onMasterVolumeChange,
  graphicsQuality,
  graphicsSettings,
  onGraphicsQualityChange,
  onGraphicsSettingsChange,
  mobileSettings,
  onUpdateMobileSettings,
  gyroSupported,
  onRequestGyroPermission,
  weaponId,
  onWeaponIdChange,
  onPurchaseVehicle,
  weaponCamo,
  onWeaponCamoChange,
  weaponOptic,
  onWeaponOpticChange,
  uniformColor,
  onUniformColorChange,
  hasArmor,
  onToggleArmor,
  hasBackpack,
  onToggleBackpack,
  isFullscreen,
  onToggleFullscreen,
  onEnterCombat,
  onEnterTraining,
  onEnterMultiplayerLobby,
  onQuickDeployOnline,
  deployBusy = false,
  onResetSession,
  onOpenControlCustomizer,
}) => {
  const needsInitialName =
    !hasConfirmedName || !validatePlayerName(playerName).valid;
  const [activeModal, setActiveModal] = useState<MenuModal>(() =>
    needsInitialName ? 'nameGate' : 'none'
  );
  const [armoryTab, setArmoryTab] = useState<ArmoryTab>('soldier_gear');
  const [previewSubject, setPreviewSubject] = useState<ArmoryPreviewSubject>('soldier');
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(playerName);
  const [gateNameInput, setGateNameInput] = useState('');
  const [gateNameError, setGateNameError] = useState<string | null>(null);
  const [sessionResetNotice, setSessionResetNotice] = useState(false);
  const [shopFeedback, setShopFeedback] = useState<string | null>(null);
  const [menuNotice, setMenuNotice] = useState<string | null>(null);
  const [localDeployBusy, setLocalDeployBusy] = useState(false);

  const shopFeedbackTimerRef = useRef<number | null>(null);
  const menuNoticeTimerRef = useRef<number | null>(null);
  const isDeploying = deployBusy || localDeployBusy;

  // Ensure players must pick a name on first open (or after session reset) before playing
  useEffect(() => {
    if (needsInitialName) {
      setGateNameError(null);
      setActiveModal('nameGate');
    }
  }, [needsInitialName]);

  useEffect(() => {
    return () => {
      if (shopFeedbackTimerRef.current !== null) {
        window.clearTimeout(shopFeedbackTimerRef.current);
      }
      if (menuNoticeTimerRef.current !== null) {
        window.clearTimeout(menuNoticeTimerRef.current);
      }
    };
  }, []);

  const showMenuNotice = (msg: string) => {
    setMenuNotice(msg);
    if (menuNoticeTimerRef.current !== null) {
      window.clearTimeout(menuNoticeTimerRef.current);
    }
    menuNoticeTimerRef.current = window.setTimeout(() => {
      menuNoticeTimerRef.current = null;
      setMenuNotice((curr) => (curr === msg ? null : curr));
    }, 3200);
  };

  const notifyShop = (msg: string) => {
    setShopFeedback(msg);
    if (shopFeedbackTimerRef.current !== null) {
      window.clearTimeout(shopFeedbackTimerRef.current);
    }
    shopFeedbackTimerRef.current = window.setTimeout(() => {
      shopFeedbackTimerRef.current = null;
      setShopFeedback((curr) => (curr === msg ? null : curr));
    }, 2200);
  };

  const runQuickDeploy = async () => {
    if (isDeploying) return;
    if (!onQuickDeployOnline) {
      onEnterCombat();
      return;
    }
    setLocalDeployBusy(true);
    try {
      const res = await onQuickDeployOnline();
      if (!res.ok) {
        showMenuNotice(res.error || 'لاتوجد فرقة');
      }
    } finally {
      setLocalDeployBusy(false);
    }
  };

  const handleQuickDeployClick = () => {
    if (isDeploying) return;
    if (needsInitialName) {
      setGateNameError(null);
      setActiveModal('nameGate');
      return;
    }
    void runQuickDeploy();
  };

  const xpPerLevel = 500;
  const level = Math.floor(playerXp / xpPerLevel) + 1;
  const xpProgressPct = Math.round(((playerXp % xpPerLevel) / xpPerLevel) * 100);

  const commitName = () => {
    const check = validatePlayerName(draftName);
    if (!check.valid) {
      setDraftName(playerName);
      setEditingName(false);
      return;
    }
    setDraftName(check.cleaned);
    onConfirmPlayerName(check.cleaned);
    onPlayerNameChange(check.cleaned);
    setEditingName(false);
  };

  const handleOpenMultiplayer = () => {
    if (needsInitialName) {
      setGateNameError(null);
      setActiveModal('nameGate');
      return;
    }
    onEnterMultiplayerLobby();
  };

  const handleGateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validatePlayerName(gateNameInput);
    if (!check.valid) {
      setGateNameError(check.error || 'يرجى كتابة اسم الجندي أولاً');
      return;
    }
    setGateNameError(null);
    onConfirmPlayerName(check.cleaned);
    setActiveModal('none');
  };

  const activeNavTab: 'servers' | 'training' | 'armory' | 'settings' =
    activeModal === 'armory'
      ? 'armory'
      : activeModal === 'settings'
        ? 'settings'
        : 'servers';

  return (
    <div
      dir="ltr"
      style={{ backgroundImage: `url(${modernBaseBg})` }}
      className="pointer-events-auto relative h-full w-full overflow-hidden flex flex-col justify-between bg-[#141618] bg-cover bg-center bg-no-repeat"
    >
      {/* Subtle cinematic vignette scrim (keeps hangar center crisp and unobstructed) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.04)_40%,rgba(0,0,0,0.42)_100%)]"
      />

      {/* Tactical outer frame corner brackets */}
      <div aria-hidden="true" className="pointer-events-none absolute top-2 left-2 sm:top-3 sm:left-3 w-4 h-4 sm:w-5 sm:h-5 border-t-2 border-l-2 border-white/55 z-20" />
      <div aria-hidden="true" className="pointer-events-none absolute top-2 right-2 sm:top-3 sm:right-3 w-4 h-4 sm:w-5 sm:h-5 border-t-2 border-r-2 border-white/55 z-20" />
      <div aria-hidden="true" className="pointer-events-none absolute bottom-2 left-2 sm:bottom-3 sm:left-3 w-4 h-4 sm:w-5 sm:h-5 border-b-2 border-l-2 border-white/55 z-20" />
      <div aria-hidden="true" className="pointer-events-none absolute bottom-2 right-2 sm:bottom-3 sm:right-3 w-4 h-4 sm:w-5 sm:h-5 border-b-2 border-r-2 border-white/55 z-20" />

      {/* Top Tactical Gunmetal Bar (3-zone contract matching Squad Mobile reference) */}
      <header className="pointer-events-auto relative z-20 shrink-0 mx-3 mt-2.5 sm:mx-5 lg:mx-7 sm:mt-3.5 lg:mt-4 h-[48px] lg:h-[60px] rounded-lg bg-[rgba(38,40,42,0.92)] border border-white/14 shadow-[0_8px_28px_rgba(0,0,0,0.58)] px-2.5 sm:px-3 lg:px-5 flex items-center justify-between gap-2 lg:gap-5">
        {/* Zone 1 (Left): Gold Emblem + Single-line Wordmark */}
        <div className="flex items-center gap-1.5 lg:gap-3 shrink-0 min-w-0">
          <ModernOpsEmblem />
          <h1
            dir="rtl"
            className="text-[13px] sm:text-[15px] lg:text-[23px] font-bold tracking-tight text-[#f0d48a] whitespace-nowrap shrink-0 drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]"
          >
            القاعدة التكتيكية
          </h1>
        </div>

        {/* Zone 2 (Center): Single-row Navigation Tabs Strip */}
        <nav
          dir="rtl"
          aria-label="التنقل الرئيسي"
          className="flex items-center h-[34px] lg:h-[40px] rounded-md bg-[rgba(22,24,26,0.72)] border border-white/10 overflow-x-auto no-scrollbar shrink-0"
        >
          {(
            [
              {
                id: 'servers',
                label: 'السيرفرات',
                onClick: handleOpenMultiplayer,
              },
              {
                id: 'training',
                label: 'التدريب',
                onClick: onEnterTraining,
              },
              {
                id: 'armory',
                label: 'الترسانة',
                onClick: () => {
                  setArmoryTab('soldier_gear');
                  setPreviewSubject('soldier');
                  setActiveModal('armory');
                },
              },
              {
                id: 'settings',
                label: 'الإعدادات',
                onClick: () => setActiveModal('settings'),
              },
            ] as const
          ).map((tab) => {
            const isActive = activeNavTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={tab.onClick}
                className={`relative h-full px-2.5 lg:px-5 text-[11px] sm:text-[12px] lg:text-[14px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  isActive
                    ? 'text-[#f8fafc] bg-gradient-to-t from-[#e5a934]/22 via-[#e5a934]/6 to-transparent'
                    : 'text-[#cbd0d5] hover:text-[#ffffff] hover:bg-white/6'
                }`}
              >
                {tab.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0 inset-x-1.5 h-[2px] rounded-full bg-[#e5a934] shadow-[0_0_8px_rgba(229,169,52,0.85)]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3 (Right): Soldier Profile Plate + Signal Bars + Utility Icons */}
        <div className="flex items-center gap-1.5 lg:gap-2.5 shrink-0">
          {/* Compact Soldier Profile Card */}
          <div
            dir="rtl"
            className="flex items-center gap-1.5 lg:gap-2.5 rounded-md bg-[rgba(22,24,26,0.88)] border border-white/12 px-2 py-1 lg:px-3 lg:py-1.5"
          >
            {/* Gold rank chevron badge */}
            <div className="hidden lg:flex flex-col items-center justify-center w-6 h-7 shrink-0">
              <svg viewBox="0 0 24 28" className="w-5 h-6" aria-hidden="true">
                <path d="M4 9 L12 3 L20 9" fill="none" stroke="#e5a934" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M4 15 L12 9 L20 15" fill="none" stroke="#e5a934" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M4 21 L12 15 L20 21" fill="none" stroke="#c89226" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>

            <div className="flex flex-col min-w-[66px] sm:min-w-[116px]">
              {editingName ? (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => {
                      const clamped = clampPlayerNameInput(e.target.value);
                      setDraftName(clamped.value);
                    }}
                    onBlur={commitName}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitName();
                      if (e.key === 'Escape') {
                        setDraftName(playerName);
                        setEditingName(false);
                      }
                    }}
                    maxLength={10}
                    autoFocus
                    className="w-20 sm:w-28 rounded bg-[#141618] border border-[#e5a934] px-1.5 py-0.5 text-[11px] font-bold text-[#f4eedc] focus:outline-none"
                  />
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      commitName();
                    }}
                    aria-label="حفظ الاسم"
                    className="p-0.5 rounded bg-[#e5a934] text-[#17191a] cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setDraftName(playerName);
                    setEditingName(true);
                  }}
                  title="اضغط لتعديل اسم الجندي"
                  className="group flex items-center gap-1 text-right hover:opacity-90 cursor-pointer whitespace-nowrap"
                >
                  <span className="text-[10.5px] sm:text-[12px] font-bold text-[#f1f3f5] truncate max-w-[62px] sm:max-w-[92px]">
                    {playerName}
                  </span>
                  <span className="text-[9.5px] sm:text-[10.5px] font-bold text-[#e5a934] tabular-nums shrink-0">
                    [مستوى {level}]
                  </span>
                  <Pencil className="hidden md:inline w-2.5 h-2.5 text-[#c8a95d] opacity-70 group-hover:opacity-100 shrink-0" />
                </button>
              )}

              <div className="mt-0.5 flex items-center gap-1.5">
                <span
                  data-testid="menu-currency-balance"
                  className="inline-flex items-center gap-0.5 text-[9.5px] sm:text-[10.5px] font-mono font-bold text-[#f2c45a] tabular-nums"
                >
                  <Coins className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
                  {currency}
                </span>
                <div className="hidden sm:block flex-1 h-1 rounded-full bg-white/10 overflow-hidden">
                  <div
                    style={{ width: `${Math.max(10, xpProgressPct)}%` }}
                    className="h-full bg-gradient-to-r from-[#b8831f] to-[#f4cf6a] transition-[width] duration-300"
                  />
                </div>
                {bestScore > 0 && (
                  <span className="hidden md:inline text-[9px] font-mono font-bold text-[#d8dce0] tabular-nums">
                    ★{bestScore}
                  </span>
                )}
              </div>
            </div>

            {/* Minimal silhouette avatar */}
            <div className="hidden sm:flex items-center justify-center w-7 h-7 rounded bg-[#2d3033] border border-white/10 text-[#d0d5da] shrink-0">
              <User className="w-4 h-4" />
            </div>
          </div>

          {/* 4-bar signal indicator */}
          <div className="hidden md:flex items-end gap-[2.5px] h-5 px-0.5 shrink-0" aria-hidden="true">
            <span className="w-[3px] h-[6px] rounded-[1px] bg-[#22c55e]" />
            <span className="w-[3px] h-[10px] rounded-[1px] bg-[#22c55e]" />
            <span className="w-[3px] h-[14px] rounded-[1px] bg-[#22c55e]" />
            <span className="w-[3px] h-[18px] rounded-[1px] bg-[#16a34a]/75" />
          </div>

          {/* Fullscreen & Sign Out icon buttons */}
          <button
            type="button"
            data-fullscreen-toggle="true"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}
            title={isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}
            className="hidden sm:flex items-center justify-center w-8 h-8 rounded-md bg-[rgba(22,24,26,0.75)] border border-white/10 text-[#cfd4d8] hover:text-white hover:border-[#e5a934]/70 cursor-pointer transition-colors shrink-0"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setActiveModal('exit')}
            aria-label="تسجيل الخروج"
            title="تسجيل الخروج"
            className="flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-md bg-[rgba(22,24,26,0.75)] border border-white/10 text-[#cfd4d8] hover:text-[#f87171] hover:border-[#e5a934]/70 cursor-pointer transition-colors shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Open Unobstructed Hangar Showcase Center */}
      <div className="pointer-events-none flex-1 min-h-0" />

      {/* Bottom Row: Quiet version credit (Left) + Squad Mobile Deploy Cluster (Right) */}
      <footer className="pointer-events-none relative z-20 shrink-0 px-3 pb-2.5 sm:px-7 sm:pb-5 flex items-end justify-between gap-3">
        {/* Bottom-Left: Minimal unboxed version label */}
        <div
          dir="ltr"
          className="flex items-center gap-2 text-[10px] sm:text-xs font-medium text-white/75 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)] tabular-nums"
        >
          <span>Modern Ops</span>
          <span aria-hidden="true">·</span>
          <span data-testid="app-version-label" className="font-mono text-[#f0d48a]">
            v{getInstalledGameVersion()}
          </span>
        </div>

        {/* Bottom-Right: Tactical Deploy Cluster (matching Squad Mobile reference) */}
        <div
          dir="rtl"
          className="pointer-events-auto flex flex-col gap-2 w-[212px] sm:w-[292px]"
        >
          {/* Secondary Row: Find Squad + Quick Play */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleOpenMultiplayer}
              className="min-h-[36px] sm:min-h-[38px] px-2.5 rounded-md bg-[rgba(36,38,40,0.92)] border border-white/16 text-[#f1f3f5] text-[11px] sm:text-[12.5px] font-bold shadow-[0_6px_16px_rgba(0,0,0,0.5)] hover:bg-[rgba(50,53,56,0.95)] hover:border-[#e5a934]/80 active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Users className="w-3.5 h-3.5 text-[#e5a934] shrink-0" />
              <span>البحث عن فرقة</span>
            </button>
            <button
              type="button"
              onClick={onEnterCombat}
              className="min-h-[36px] sm:min-h-[38px] px-2.5 rounded-md bg-[rgba(36,38,40,0.92)] border border-white/16 text-[#f1f3f5] text-[11px] sm:text-[12.5px] font-bold shadow-[0_6px_16px_rgba(0,0,0,0.5)] hover:bg-[rgba(50,53,56,0.95)] hover:border-[#e5a934]/80 active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center whitespace-nowrap"
            >
              <span>اوف لاين</span>
            </button>
          </div>

          {/* Primary Hero CTA: Deploy (انتشار) — Auto-join open online room */}
          <button
            type="button"
            data-start="true"
            disabled={isDeploying}
            onClick={handleQuickDeployClick}
            className="w-full min-h-[46px] sm:min-h-[58px] px-4 sm:px-5 rounded-md bg-gradient-to-b from-[#e0ab3e] via-[#c78b22] to-[#9b6612] border border-[#f8db82] text-[#fffdf5] text-[19px] sm:text-[25px] font-extrabold tracking-wide shadow-[0_10px_28px_rgba(0,0,0,0.55),0_0_24px_rgba(229,169,52,0.34),inset_0_1px_0_rgba(255,248,215,0.62)] hover:brightness-[1.08] active:scale-[0.985] disabled:opacity-80 disabled:cursor-wait transition-all cursor-pointer flex items-center justify-between gap-2 whitespace-nowrap"
          >
            <span className="flex-1 text-center drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)] flex items-center justify-center gap-2">
              {isDeploying ? (
                <>
                  <Loader2 className="w-5 h-5 sm:w-6 sm:h-6 animate-spin shrink-0" />
                  <span className="text-[16px] sm:text-[20px]">جاري البحث...</span>
                </>
              ) : (
                'انتشار'
              )}
            </span>
            {!isDeploying && (
              <ChevronLeft className="w-6 h-6 sm:w-7 sm:h-7 text-[#fff9e2] shrink-0 drop-shadow-[0_1px_3px_rgba(0,0,0,0.45)]" />
            )}
          </button>
        </div>
      </footer>

      {/* Menu Notification Toast (e.g., لاتوجد فرقة) */}
      {menuNotice && (
        <div
          dir="rtl"
          role="alert"
          data-testid="menu-notice-toast"
          className="pointer-events-auto absolute top-20 left-1/2 -translate-x-1/2 z-50 rounded-lg bg-[#242019]/95 border border-[#f0b429] px-5 py-2.5 text-sm sm:text-base font-extrabold text-[#fff4d6] shadow-[0_12px_32px_rgba(0,0,0,0.75)] whitespace-nowrap"
        >
          {menuNotice}
        </div>
      )}

      {/* Optional Reset Notice Toast */}
      {sessionResetNotice && !menuNotice && (
        <div
          dir="rtl"
          className="pointer-events-auto absolute top-20 left-1/2 -translate-x-1/2 z-50 rounded-lg bg-[#242729] border border-[#e5a934] px-4 py-2 text-xs sm:text-sm font-bold text-[#f5eed8] shadow-xl"
        >
          تم تسجيل الخروج وإعادة تعيين ملف الجندي بنجاح
        </div>
      )}

      {/* Fullscreen Tactical Settings Overlay */}
      {activeModal === 'settings' && (
        <SettingsPanel
          mode="menu"
          initialTab="graphics"
          soundEnabled={soundEnabled}
          masterVolume={masterVolume}
          lookSensitivity={lookSensitivity}
          cameraSensitivity={
            typeof cameraSensitivity === 'number'
              ? cameraSensitivity
              : lookSensitivity === 'low'
                ? 0.68
                : lookSensitivity === 'high'
                  ? 1.45
                  : 1.0
          }
          graphicsQuality={graphicsQuality}
          graphicsSettings={graphicsSettings}
          mobileSettings={mobileSettings}
          gyroSupported={gyroSupported}
          isFullscreen={isFullscreen}
          playerName={playerName}
          onSoundEnabledChange={onSoundEnabledChange}
          onMasterVolumeChange={onMasterVolumeChange}
          onSensitivityChange={onSensitivityChange}
          onCameraSensitivityChange={(sens) => {
            if (onCameraSensitivityChange) {
              onCameraSensitivityChange(sens);
            } else {
              onSensitivityChange(
                sens < 0.85 ? 'low' : sens > 1.25 ? 'high' : 'medium'
              );
            }
          }}
          onGraphicsQualityChange={onGraphicsQualityChange}
          onGraphicsSettingsChange={onGraphicsSettingsChange}
          onUpdateMobileSettings={onUpdateMobileSettings}
          onRequestGyroPermission={onRequestGyroPermission}
          onToggleFullscreen={onToggleFullscreen}
          onOpenControlCustomizer={onOpenControlCustomizer}
          onClose={() => setActiveModal('none')}
        />
      )}

      {/* Military Modals */}
      {activeModal !== 'none' && activeModal !== 'settings' && (
        <div
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-2 sm:p-4"
          onClick={() => {
            if (activeModal !== 'nameGate') setActiveModal('none');
          }}
        >
          <div
            dir="rtl"
            onClick={(e) => e.stopPropagation()}
            className={
              activeModal === 'armory'
                ? 'relative w-[min(98vw,1220px)] h-[min(94dvh,690px)] overflow-hidden flex flex-col rounded-xl bg-gradient-to-b from-[#232628] to-[#141618] border border-white/15 text-[#f1f3f5] shadow-[0_24px_60px_rgba(0,0,0,0.92)]'
                : 'w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl bg-gradient-to-b from-[#26292c] to-[#16181a] border border-[#e5a934]/75 p-4 sm:p-5 text-[#f1f3f5] shadow-[0_18px_45px_rgba(0,0,0,0.88)]'
            }
          >
            {/* Standard Modal Header (Name Gate / Exit) */}
            {activeModal !== 'armory' && (
              <div className="flex items-center justify-between border-b border-white/12 pb-3 mb-4">
                <h2 className="text-sm lg:text-lg font-bold text-[#f0c762] flex items-center gap-2 whitespace-nowrap">
                  {activeModal === 'nameGate' && (
                    <>
                      <User className="w-5 h-5 text-[#fbbf24]" />
                      <span>اختر اسم الجندي</span>
                    </>
                  )}
                  {activeModal === 'exit' && <span>تسجيل الخروج / خروج</span>}
                </h2>
                {activeModal !== 'nameGate' && (
                  <button
                    type="button"
                    onClick={() => setActiveModal('none')}
                    aria-label="إغلاق"
                    className="p-1.5 rounded-lg bg-[#0f172a] border border-[#475569] text-[#cbd5e1] hover:border-[#f59e0b] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}

            {/* 1. Armory Hangar Showcase Modal (No-Scroll Landscape 72% 3D Stage + 28% Sidebar, Responsive on Portrait) */}
            {activeModal === 'armory' && (
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                {shopFeedback && (
                  <div
                    role="status"
                    className="pointer-events-none absolute top-11 lg:top-14 left-1/2 -translate-x-1/2 z-30 rounded-md bg-[#1f1708] border border-amber-400/80 px-3 py-1 text-[11px] font-bold text-amber-100 shadow-lg whitespace-nowrap"
                  >
                    {shopFeedback}
                  </div>
                )}

                {/* Horizontal Hangar Top Bar: Close + Currency + Title on Far Right | 6 Category Tabs Beside Them */}
                <header className="shrink-0 flex items-center justify-between gap-2 lg:gap-4 px-2 sm:px-3 lg:px-5 h-10 lg:h-13 bg-[#0f151e] border-b border-[#253244]">
                  {/* Far Right in RTL: (X), Currency Balance, and Title */}
                  <div className="flex items-center gap-1.5 sm:gap-2 lg:gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveModal('none')}
                      aria-label="إغلاق"
                      className="w-7 h-7 lg:w-8 lg:h-8 rounded-full bg-[#131b26] border border-[#475569] text-[#cbd5e1] hover:border-[#fbbf24] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <X className="w-3.5 h-3.5 lg:w-4 lg:h-4" />
                    </button>
                    <span
                      data-testid="armory-currency-balance"
                      className="inline-flex items-center gap-1 rounded-full bg-[#131b26] border border-amber-400/50 px-2 py-0.5 lg:px-2.5 lg:py-0.5 text-[11px] lg:text-xs font-mono font-black text-amber-300 tabular-nums"
                    >
                      <Coins className="w-3.5 h-3.5" />
                      {currency}
                    </span>
                    <h2 className="hidden sm:block text-xs sm:text-sm lg:text-lg font-black text-white whitespace-nowrap">
                      المركبات والعتاد
                    </h2>
                  </div>

                  {/* 5 Main Categories Horizontal Strip (Weapons removed; soldier built-in FN SCAR only) */}
                  <nav
                    role="tablist"
                    aria-label="فئات المركبات والعتاد"
                    className="flex-1 min-w-0 flex items-center justify-start lg:justify-center gap-2.5 sm:gap-3.5 lg:gap-6 h-full overflow-x-auto no-scrollbar px-1"
                  >
                    {(
                      [
                        { id: 'soldier_gear' as ArmoryTab, label: 'الجندي والعتاد' },
                        { id: 'aircraft' as ArmoryTab, label: 'طائرات' },
                        { id: 'cars' as ArmoryTab, label: 'سيارات' },
                        { id: 'armored' as ArmoryTab, label: 'مدرعات' },
                        { id: 'tanks' as ArmoryTab, label: 'دبابات' },
                      ] as const
                    ).map((tab) => {
                      const active = armoryTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => {
                            setArmoryTab(tab.id);
                            if (tab.id === 'aircraft') {
                              setPreviewSubject('aircraft');
                            } else if (tab.id === 'cars') {
                              setPreviewSubject('jeep');
                            } else if (tab.id === 'armored') {
                              setPreviewSubject('drone_truck');
                            } else if (tab.id === 'tanks') {
                              setPreviewSubject('tank');
                            } else {
                              setPreviewSubject('soldier');
                            }
                          }}
                          className={`relative h-full px-1 sm:px-1.5 flex items-center text-[11px] sm:text-xs lg:text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                            active
                              ? 'text-[#fbbf24]'
                              : 'text-[#94a3b8] hover:text-[#e2e8f0]'
                          }`}
                        >
                          <span>{tab.label}</span>
                          {active && (
                            <span
                              aria-hidden="true"
                              className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-t-full bg-[#fbbf24] shadow-[0_0_8px_rgba(251,191,36,0.75)]"
                            />
                          )}
                        </button>
                      );
                    })}
                  </nav>
                </header>

                {/* Main Hangar Body: Landscape = Right 72% 3D Showcase | Left 28% Sidebar; Portrait = Stacked Cleanly */}
                <div className="flex-1 min-h-0 flex flex-col sm:flex-row gap-2 lg:gap-3 p-2 lg:p-3 overflow-hidden">
                  {/* Right 72% in RTL (Top on Portrait): Full-Height 3D Hangar Viewport + Floating Bottom Info Bar */}
                  <section className="relative flex-1 min-w-0 min-h-[205px] sm:h-full rounded-xl overflow-hidden border border-[#243041] bg-[radial-gradient(ellipse_at_50%_46%,#1b2635_0%,#0e141d_62%,#080c12_100%)]">
                    <ArmoryPreview3D
                      subject={previewSubject}
                      weaponId={weaponId}
                      weaponCamo={weaponCamo}
                      weaponOptic={weaponOptic}
                      uniformColor={uniformColor}
                      hasArmor={hasArmor}
                      hasBackpack={hasBackpack}
                      isActive={activeModal === 'armory'}
                    />

                    {/* Floating Bottom Info Bar Inside 72% Showcase */}
                    {(() => {
                      const activeUniformPreset =
                        UNIFORM_COLORS.find((u) => u.id === uniformColor) ??
                        UNIFORM_COLORS[0];

                      const previewVehicleShopId =
                        previewSubject !== 'weapon' && previewSubject !== 'soldier'
                          ? VEHICLE_SHOWCASE_META[previewSubject].purchasableId
                          : undefined;
                      const previewVehicleOwned = previewVehicleShopId
                        ? purchasedVehicles.includes(previewVehicleShopId)
                        : true;
                      const previewVehiclePrice = previewVehicleShopId
                        ? (VEHICLE_SHOP_CATALOG.find((v) => v.id === previewVehicleShopId)
                            ?.price ?? 0)
                        : 0;

                      const isLockedVehiclePreview =
                        previewSubject !== 'weapon' &&
                        previewSubject !== 'soldier' &&
                        Boolean(previewVehicleShopId) &&
                        !previewVehicleOwned;

                      const info = (() => {
                        if (previewSubject === 'soldier' || previewSubject === 'weapon') {
                          return {
                            title: activeUniformPreset.labelAr,
                            subtitle: `${hasArmor ? 'درع تكتيكي مجهّز' : 'بدون درع'} · ${hasBackpack ? 'حقيبة ظهر + هوائي' : 'تجهيز خفيف'}`,
                            s1Label: 'الحماية',
                            s1Val: hasArmor ? 92 : 45,
                            s2Label: 'الرشاقة',
                            s2Val: hasBackpack ? 76 : 94,
                          };
                        }
                        const m = VEHICLE_SHOWCASE_META[previewSubject];
                        return {
                          title: m.nameAr,
                          subtitle: m.typeSpecAr,
                          s1Label: m.stat1Label,
                          s1Val: m.stat1Val,
                          s2Label: m.stat2Label,
                          s2Val: m.stat2Val,
                        };
                      })();

                      const handleBottomAction = () => {
                        if (isLockedVehiclePreview && previewVehicleShopId) {
                          const vName = VEHICLE_SHOWCASE_META[previewSubject as HangarShowcaseSubject].nameAr;
                          const ok = onPurchaseVehicle(previewVehicleShopId);
                          if (!ok) {
                            notifyShop(
                              `الرصيد غير كافٍ لشراء ${vName} (${previewVehiclePrice} عملة)`
                            );
                            return;
                          }
                          notifyShop(`تم شراء ${vName} بنجاح!`);
                          return;
                        }
                        setActiveModal('none');
                      };

                      void purchasedWeapons;
                      void onWeaponIdChange;
                      void onWeaponCamoChange;
                      void onWeaponOpticChange;
                      void WEAPON_CATALOG_ORDER;
                      void WEAPON_SPECS;
                      void WEAPON_PRICES;
                      void CAMO_OPTIONS;
                      void OPTIC_OPTIONS;
                      void ARMORY_WEAPON_FILTERS;
                      void RifleMenuIcon;

                      return (
                        <div className="pointer-events-auto absolute bottom-2 inset-x-2 lg:bottom-3 lg:inset-x-3 z-20 rounded-xl bg-[#0e151f]/94 border border-[#2c3a4d] px-2.5 py-1.5 lg:px-4 lg:py-2.5 flex flex-wrap md:flex-nowrap items-center justify-between gap-x-2.5 gap-y-1.5 lg:gap-4 shadow-[0_12px_32px_rgba(0,0,0,0.75)]">
                          <div className="min-w-0 flex-1 flex flex-col justify-center gap-1">
                            <div className="min-w-0">
                              <h3 className="text-[11px] sm:text-xs lg:text-base font-black text-white truncate">
                                {info.title}
                              </h3>
                              <div className="text-[9px] lg:text-[11px] text-[#94a3b8] truncate">
                                {info.subtitle}
                              </div>
                            </div>
                          </div>

                          {/* Center: 2 Compact Stat Bars */}
                          <div className="w-[96px] sm:w-[132px] lg:w-[205px] shrink-0 space-y-1">
                            <div className="flex items-center gap-1.5 lg:gap-2 text-[9px] lg:text-[11px] tabular-nums">
                              <span className="w-9 lg:w-12 text-[#cbd5e1] font-semibold shrink-0 text-right">
                                {info.s1Label}
                              </span>
                              <div className="flex-1 h-1.5 rounded-full bg-[#1e293b] overflow-hidden">
                                <div
                                  style={{ width: `${info.s1Val}%` }}
                                  className="h-full rounded-full bg-gradient-to-l from-[#fbbf24] to-[#d97706] transition-[width] duration-300"
                                />
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 lg:gap-2 text-[9px] lg:text-[11px] tabular-nums">
                              <span className="w-9 lg:w-12 text-[#cbd5e1] font-semibold shrink-0 text-right">
                                {info.s2Label}
                              </span>
                              <div className="flex-1 h-1.5 rounded-full bg-[#1e293b] overflow-hidden">
                                <div
                                  style={{ width: `${info.s2Val}%` }}
                                  className="h-full rounded-full bg-gradient-to-l from-[#94a3b8] to-[#cbd5e1] transition-[width] duration-300"
                                />
                              </div>
                            </div>
                          </div>

                          {/* Far Left: Prominent Golden Action CTA */}
                          <button
                            type="button"
                            data-testid="armory-save-btn"
                            onClick={handleBottomAction}
                            className="shrink-0 h-8 sm:h-9 lg:h-11 px-2.5 sm:px-3.5 lg:px-5 rounded-lg bg-gradient-to-b from-[#f3cb65] via-[#d9a63a] to-[#a77719] border border-[#fde68a] text-[#171913] text-[10.5px] sm:text-[11px] lg:text-sm font-black shadow-[0_6px_18px_rgba(245,158,11,0.32)] hover:brightness-110 active:scale-[0.985] transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                          >
                            {isLockedVehiclePreview ? (
                              <>
                                <Coins className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0" />
                                <span className="tabular-nums">
                                  شراء وفتح ({previewVehiclePrice})
                                </span>
                              </>
                            ) : (
                              <>
                                <span className="w-3.5 h-3.5 lg:w-4 lg:h-4 rounded-full bg-[#171913]/85 text-[#fbbf24] flex items-center justify-center shrink-0">
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                </span>
                                <span>تجهيز وحفظ</span>
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })()}
                  </section>

                  {/* Left 28% in RTL (Bottom Grid on Portrait): Category Sidebar Starting Cleanly From the Top */}
                  <aside className="w-full h-[38%] sm:h-full sm:w-[29%] lg:w-[27.5%] shrink-0 rounded-xl bg-[#0e151f]/95 border border-[#243041] p-1.5 lg:p-2.5 flex flex-col justify-start overflow-hidden">
                    <div className="shrink-0 flex items-center justify-between gap-2 text-[10px] lg:text-xs font-bold text-[#94a3b8] pb-1 lg:pb-1.5 px-1">
                      <span>
                        {armoryTab === 'aircraft' && 'قائمة الطائرات'}
                        {armoryTab === 'cars' && 'قائمة السيارات'}
                        {armoryTab === 'armored' && 'قائمة المدرعات'}
                        {armoryTab === 'tanks' && 'قائمة الدبابات'}
                        {armoryTab === 'soldier_gear' && 'تجهيز الجندي والعتاد'}
                      </span>
                    </div>

                    <div className="flex-1 min-h-0 grid grid-cols-2 sm:flex sm:flex-col sm:justify-start gap-1 lg:gap-2 overflow-y-auto no-scrollbar">
                      {/* Categories 2–5: Aircraft / Cars / Armored / Tanks */}
                      {(armoryTab === 'aircraft' ||
                        armoryTab === 'cars' ||
                        armoryTab === 'armored' ||
                        armoryTab === 'tanks') &&
                        (armoryTab === 'aircraft'
                          ? (['aircraft', 'ac130', 'fpv_drone'] as HangarShowcaseSubject[])
                          : armoryTab === 'cars'
                            ? (['jeep'] as HangarShowcaseSubject[])
                            : armoryTab === 'armored'
                              ? (['drone_truck', 'cargo', 'tanker'] as HangarShowcaseSubject[])
                              : (['tank'] as HangarShowcaseSubject[])
                        ).map((subj) => {
                          const meta = VEHICLE_SHOWCASE_META[subj];
                          const shopId = meta.purchasableId;
                          const shopItem = shopId
                            ? VEHICLE_SHOP_CATALOG.find((v) => v.id === shopId)
                            : undefined;
                          const owned = shopId ? purchasedVehicles.includes(shopId) : true;
                          const price = shopItem?.price ?? 0;
                          const selected = previewSubject === subj;
                          return (
                            <button
                              key={subj}
                              type="button"
                              data-testid={
                                shopId
                                  ? `armory-vehicle-${shopId}`
                                  : `armory-vehicle-${subj}`
                              }
                              onClick={() => {
                                setPreviewSubject(subj);
                              }}
                              className={`shrink-0 w-full rounded-lg px-2 py-1.5 lg:px-3 lg:py-2.5 border text-right flex items-center justify-between gap-2 cursor-pointer transition-all ${
                                selected
                                  ? 'bg-gradient-to-b from-[#2b2416] to-[#1a1813] border-[#fbbf24] text-[#fff6d6] shadow-[0_0_14px_rgba(245,158,11,0.24)]'
                                  : 'bg-[#121923] border-[#293548] text-[#e2e8f0] hover:border-[#f59e0b]/60'
                              }`}
                            >
                              <div className="min-w-0 flex-1 flex flex-col items-start">
                                <span className="text-[10.5px] lg:text-xs font-black leading-tight truncate w-full">
                                  {meta.nameAr}
                                </span>
                                <span className="text-[9px] lg:text-[10px] text-[#94a3b8] truncate w-full mt-0.5">
                                  {meta.subtitleAr}
                                </span>
                                <div className="mt-1 flex items-center gap-1.5">
                                  {owned ? (
                                    <span className="text-[9px] lg:text-[10px] font-bold text-[#6ee7b7]">
                                      {meta.defaultBadge ?? 'مملوكة'}
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-[9.5px] lg:text-xs font-mono font-bold text-[#fbbf24] tabular-nums">
                                      <Coins className="w-3 h-3" />
                                      {price}
                                      <Lock className="w-2.5 h-2.5 text-[#94a3b8]" />
                                    </span>
                                  )}
                                </div>
                              </div>
                              <HangarItemIcon kind={subj} />
                            </button>
                          );
                        })}

                      {/* Category 6: Soldier & Gear */}
                      {armoryTab === 'soldier_gear' && (
                        <>
                          {UNIFORM_COLORS.map((preset) => {
                            const active = uniformColor === preset.id;
                            const [c0, c1, c2] = preset.camoColors ?? [
                              preset.suitHex,
                              preset.armorHex,
                              preset.helmetHex,
                            ];
                            const swatchStyle = preset.isCamoPattern
                              ? {
                                  backgroundImage: `radial-gradient(circle at 28% 30%, ${c1} 26%, transparent 29%), radial-gradient(circle at 75% 70%, ${c2} 28%, transparent 31%)`,
                                  backgroundColor: c0,
                                }
                              : {
                                  backgroundImage: `linear-gradient(145deg, ${c1} 0%, ${c0} 60%, ${c2} 100%)`,
                                };
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => {
                                  setPreviewSubject('soldier');
                                  onUniformColorChange(preset.id);
                                }}
                                aria-pressed={active}
                                className={`shrink-0 w-full rounded-lg px-2 py-1 lg:px-2.5 lg:py-2 border text-right flex items-center justify-between gap-2 cursor-pointer transition-all ${
                                  active
                                    ? 'bg-gradient-to-b from-[#2b2416] to-[#1a1813] border-[#fbbf24] text-[#fff6d6]'
                                    : 'bg-[#121923] border-[#293548] text-[#e2e8f0] hover:border-[#f59e0b]/60'
                                }`}
                              >
                                <div className="min-w-0 flex-1 flex flex-col items-start">
                                  <span className="text-[10px] lg:text-xs font-bold truncate w-full">
                                    {preset.labelAr}
                                  </span>
                                  <span className="text-[8.5px] lg:text-[10px] text-[#94a3b8]">
                                    زي قتالي ميداني
                                  </span>
                                  <span className="mt-0.5 text-[8.5px] lg:text-[10px] font-bold text-[#fbbf24]">
                                    {active ? 'مجهّز' : 'اختيار'}
                                  </span>
                                </div>
                                <span
                                  className="w-7 h-7 lg:w-8 lg:h-8 rounded-lg border border-white/35 shrink-0"
                                  style={swatchStyle}
                                />
                              </button>
                            );
                          })}

                          <button
                            type="button"
                            onClick={() => {
                              setPreviewSubject('soldier');
                              onToggleArmor();
                            }}
                            aria-pressed={hasArmor}
                            className={`shrink-0 w-full rounded-lg px-2 py-1 lg:px-2.5 lg:py-2 border text-right flex items-center justify-between gap-2 cursor-pointer transition-all ${
                              hasArmor
                                ? 'bg-[#1b2c20] border-[#6ee7b7]/65 text-[#ecfdf5]'
                                : 'bg-[#121923] border-[#293548] text-[#94a3b8]'
                            }`}
                          >
                            <div className="min-w-0 flex-1 flex flex-col items-start">
                              <span className="text-[10px] lg:text-xs font-bold truncate w-full">
                                درع صدر + أكتاف
                              </span>
                              <span className="text-[8.5px] lg:text-[10px] text-[#94a3b8]">
                                حماية بالستية إضافية
                              </span>
                              <span className="mt-0.5 text-[8.5px] lg:text-[10px] font-bold text-[#fbbf24]">
                                {hasArmor ? 'مجهّز' : 'مزال'}
                              </span>
                            </div>
                            <HangarItemIcon kind="armor_vest" />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setPreviewSubject('soldier');
                              onToggleBackpack();
                            }}
                            aria-pressed={hasBackpack}
                            className={`shrink-0 w-full rounded-lg px-2 py-1 lg:px-2.5 lg:py-2 border text-right flex items-center justify-between gap-2 cursor-pointer transition-all ${
                              hasBackpack
                                ? 'bg-[#1b2c20] border-[#6ee7b7]/65 text-[#ecfdf5]'
                                : 'bg-[#121923] border-[#293548] text-[#94a3b8]'
                            }`}
                          >
                            <div className="min-w-0 flex-1 flex flex-col items-start">
                              <span className="text-[10px] lg:text-xs font-bold truncate w-full">
                                حقيبة + هوائي
                              </span>
                              <span className="text-[8.5px] lg:text-[10px] text-[#94a3b8]">
                                جهاز اتصال ومعدات
                              </span>
                              <span className="mt-0.5 text-[8.5px] lg:text-[10px] font-bold text-[#fbbf24]">
                                {hasBackpack ? 'مجهّز' : 'مزالة'}
                              </span>
                            </div>
                            <HangarItemIcon kind="tactical_pack" />
                          </button>
                        </>
                      )}
                    </div>
                  </aside>
                </div>
              </div>
            )}

            {/* 2. Mandatory First-Launch Player Name Modal (Max 10 chars, used everywhere including online) */}
            {activeModal === 'nameGate' && (
              <form onSubmit={handleGateSubmit} className="space-y-4">
                <p className="text-xs sm:text-sm text-[#e7e1cd] leading-relaxed">
                  أدخل اسمك قبل بدء اللعب (بحد أقصى 10 أحرف). سيُعتمد هذا الاسم في اللعبة وعند دخول الأونلاين تلقائياً.
                </p>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="mp-gate-name-input"
                      className="block text-xs font-bold text-[#f2d079]"
                    >
                      اسم اللاعب
                    </label>
                    <span
                      dir="ltr"
                      className={`text-[11px] font-mono tabular-nums ${
                        gateNameInput.length >= 10
                          ? 'text-[#fbbf24] font-bold'
                          : 'text-[#a8aaad]'
                      }`}
                    >
                      {gateNameInput.length}/10
                    </span>
                  </div>
                  <input
                    id="mp-gate-name-input"
                    type="text"
                    value={gateNameInput}
                    onChange={(e) => {
                      const clamped = clampPlayerNameInput(e.target.value);
                      setGateNameInput(clamped.value);
                      if (clamped.overflowed) {
                        setGateNameError('الحد الأقصى للاسم 10 أحرف فقط');
                      } else if (gateNameError) {
                        setGateNameError(null);
                      }
                    }}
                    placeholder="اكتب اسمك (حتى 10 أحرف)..."
                    maxLength={10}
                    autoFocus
                    className="w-full rounded-lg bg-[#141812] border border-[#7d846c] focus:border-[#f0cf7b] px-3 py-2.5 text-sm font-bold text-[#fff8e4] placeholder:text-[#7f8374] focus:outline-none"
                  />
                  {gateNameError && (
                    <p role="alert" className="text-xs font-bold text-[#F87171] bg-[rgba(248,113,113,0.12)] rounded px-2 py-1">
                      {gateNameError}
                    </p>
                  )}
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-lg bg-gradient-to-b from-[#e0ab3e] via-[#c78b22] to-[#9b6612] border border-[#f8db82] text-sm sm:text-base font-extrabold text-[#fffdf5] cursor-pointer hover:brightness-110 shadow-[0_6px_18px_rgba(0,0,0,0.45)]"
                >
                  حفظ الاسم ودخول اللعبة
                </button>
              </form>
            )}



            {/* 4. Exit / Session Reset Modal */}
            {activeModal === 'exit' && (
              <div className="space-y-4">
                <p className="text-sm text-[#e7e1cd]">
                  هل تريد تسجيل الخروج وإعادة تعيين بيانات الجندي والعودة لوضع البداية؟
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onResetSession();
                      setActiveModal('none');
                      setSessionResetNotice(true);
                      window.setTimeout(() => setSessionResetNotice(false), 2600);
                    }}
                    className="flex-1 py-2.5 rounded-lg bg-red-700/90 border border-red-400/70 text-xs sm:text-sm font-bold text-white cursor-pointer"
                  >
                    نعم، تسجيل الخروج
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveModal('none')}
                    className="flex-1 py-2.5 rounded-lg bg-[#232920] border border-[#6a7059] text-xs sm:text-sm font-bold text-[#e2dcc8] cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  );
};
