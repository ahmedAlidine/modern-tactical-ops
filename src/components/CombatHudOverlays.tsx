import React from 'react';
import {
  GraphicsQuality,
  GraphicsSettingsConfig,
  LookSensitivity,
  MobileSettingsConfig,
  WeaponId,
} from '../types/controls';
import { WEAPON_CATALOG_ORDER, WEAPON_SPECS } from '../scene/weaponsModel';
import { SettingsPanel } from './SettingsPanel';

export const SHORT_WEAPON_LABELS: Record<WeaponId, string> = {
  m1garand: 'M4A1',
  ak47: 'AK-47',
  scarl: 'SCAR-L',
  an94: 'AN-94',
  g36: 'G36C',
  groza: 'Groza',
  m14: 'M14 EBR',
  thompson: 'MP5 SD',
  mini_uzi: 'Mini Uzi',
  mg42: 'M249 SAW',
  kar98k: 'Barrett .50',
  awp: 'AWP .338',
  m24: 'M24',
  kar98_bolt: 'Kar98k',
  m1014: 'M1014',
  m1873: 'M1873',
  m9: 'Beretta M9',
  bazooka: 'RPG-7',
  at4: 'AT4',
  jokr: 'JOKR',
};

interface QuickWeaponDrawerProps {
  open: boolean;
  activeWeapon: WeaponId;
  purchasedWeapons?: WeaponId[];
  sciFiToolEquipped?: boolean;
  onToggleSciFiTool?: () => void;
  onSelect: (w: WeaponId) => void;
  onClose: () => void;
}

export const QuickWeaponDrawer: React.FC<QuickWeaponDrawerProps> = ({
  open,
  activeWeapon,
  purchasedWeapons,
  sciFiToolEquipped = false,
  onToggleSciFiTool,
  onSelect,
  onClose,
}) => {
  if (!open) return null;
  const displayWeapons =
    purchasedWeapons && purchasedWeapons.length > 0
      ? WEAPON_CATALOG_ORDER.filter(
          (id) => id === activeWeapon || purchasedWeapons.includes(id)
        )
      : WEAPON_CATALOG_ORDER;

  return (
    <div
      dir="rtl"
      data-testid="quick-weapon-drawer"
      className="fixed inset-x-0 bottom-[260px] sm:bottom-24 z-30 flex justify-center px-3 pointer-events-none"
    >
      <div className="pointer-events-auto w-full max-w-md rounded-2xl bg-[#0c131c]/95 border border-amber-400/55 p-2.5 shadow-[0_14px_34px_rgba(0,0,0,0.85)]">
        <div className="flex items-center justify-between px-1 pb-1.5 text-xs font-bold text-amber-200">
          <span>اختبار وتبديل الأسلحة ({displayWeapons.length})</span>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-slate-100 text-xs font-bold cursor-pointer"
          >
            إغلاق
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1.5 max-h-56 overflow-y-auto no-scrollbar">
          {displayWeapons.map((wid) => {
            const active = !sciFiToolEquipped && wid === activeWeapon;
            return (
              <button
                key={wid}
                type="button"
                onClick={() => {
                  onSelect(wid);
                  onClose();
                }}
                className={`min-h-[46px] px-2 py-1.5 rounded-xl border text-right transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-500/25 border-amber-300 text-amber-100'
                    : 'bg-[#15202e] border-white/15 text-slate-200 hover:border-white/40'
                }`}
              >
                <div className="text-[11px] font-bold truncate">
                  {SHORT_WEAPON_LABELS[wid] ?? WEAPON_SPECS[wid].nameAr}
                </div>
                <div className="text-[9px] text-slate-400 tabular-nums">
                  {WEAPON_SPECS[wid].maxAmmo} طلقة
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface PauseMenuModalProps {
  open: boolean;
  soundEnabled: boolean;
  masterVolume: number;
  lookSensitivity?: LookSensitivity;
  cameraSensitivity: number;
  graphicsQuality?: GraphicsQuality;
  graphicsSettings?: GraphicsSettingsConfig;
  mobileSettings: MobileSettingsConfig;
  gyroSupported: boolean;
  isFullscreen?: boolean;
  onResume: () => void;
  onRestart: () => void;
  onOpenCustomizer: () => void;
  onExitToMenu: () => void;
  onToggleSound: () => void;
  onSoundEnabledChange?: (on: boolean) => void;
  onMasterVolumeChange: (vol: number) => void;
  onSensitivityChange?: (sens: LookSensitivity) => void;
  onCameraSensitivityChange: (sens: number) => void;
  onGraphicsQualityChange?: (quality: GraphicsQuality) => void;
  onGraphicsSettingsChange?: (settings: GraphicsSettingsConfig) => void;
  onUpdateMobileSettings: (patch: Partial<MobileSettingsConfig>) => void;
  onRequestGyroPermission: () => void;
  onToggleFullscreen?: () => void;
}

export const PauseMenuModal: React.FC<PauseMenuModalProps> = ({
  open,
  soundEnabled,
  masterVolume,
  lookSensitivity,
  cameraSensitivity,
  graphicsQuality = 'high',
  graphicsSettings,
  mobileSettings,
  gyroSupported,
  isFullscreen = false,
  onResume,
  onRestart,
  onOpenCustomizer,
  onExitToMenu,
  onToggleSound,
  onSoundEnabledChange,
  onMasterVolumeChange,
  onSensitivityChange,
  onCameraSensitivityChange,
  onGraphicsQualityChange,
  onGraphicsSettingsChange,
  onUpdateMobileSettings,
  onRequestGyroPermission,
  onToggleFullscreen,
}) => {
  if (!open) return null;

  return (
    <div dir="rtl" data-testid="pause-overlay" className="fixed inset-0 z-50">
      <SettingsPanel
        mode="pause"
        initialTab="graphics"
        soundEnabled={soundEnabled}
        masterVolume={masterVolume}
        lookSensitivity={lookSensitivity}
        cameraSensitivity={cameraSensitivity}
        graphicsQuality={graphicsQuality}
        graphicsSettings={graphicsSettings}
        mobileSettings={mobileSettings}
        gyroSupported={gyroSupported}
        isFullscreen={isFullscreen}
        onSoundEnabledChange={(on) => {
          if (onSoundEnabledChange) {
            onSoundEnabledChange(on);
          } else if (on !== soundEnabled) {
            onToggleSound();
          }
        }}
        onMasterVolumeChange={onMasterVolumeChange}
        onSensitivityChange={onSensitivityChange}
        onCameraSensitivityChange={onCameraSensitivityChange}
        onGraphicsQualityChange={(q) => onGraphicsQualityChange?.(q)}
        onGraphicsSettingsChange={onGraphicsSettingsChange}
        onUpdateMobileSettings={onUpdateMobileSettings}
        onRequestGyroPermission={onRequestGyroPermission}
        onToggleFullscreen={onToggleFullscreen}
        onOpenControlCustomizer={onOpenCustomizer}
        onClose={onResume}
        onRestart={onRestart}
        onExitToMenu={onExitToMenu}
      />
    </div>
  );
};

