import React, { useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronsLeft,
  Gamepad2,
  Home,
  Maximize2,
  Minimize2,
  Monitor,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Volume2,
} from 'lucide-react';
import {
  AimAssistStrength,
  FpsLimit,
  GraphicsQuality,
  GraphicsSettingsConfig,
  LookSensitivity,
  MobileSettingsConfig,
  PostProcessingQuality,
} from '../types/controls';
import { getInstalledGameVersion } from '../config/appVersion';
import {
  DEFAULT_GRAPHICS_SETTINGS,
  DEFAULT_MOBILE_SETTINGS,
} from '../utils/playerProfile';
import modernBaseBg from '../assets/images/modern_ops_base_bg_1797349200270.jpg';

export type SettingsTabId = 'gameplay' | 'controls' | 'audio' | 'graphics';

export interface SettingsPanelProps {
  mode: 'menu' | 'pause';
  initialTab?: SettingsTabId;
  soundEnabled: boolean;
  masterVolume: number;
  lookSensitivity?: LookSensitivity;
  cameraSensitivity: number;
  graphicsQuality: GraphicsQuality;
  graphicsSettings?: GraphicsSettingsConfig;
  mobileSettings: MobileSettingsConfig;
  gyroSupported: boolean;
  isFullscreen?: boolean;
  playerName?: string;
  onSoundEnabledChange: (on: boolean) => void;
  onMasterVolumeChange: (vol: number) => void;
  onSensitivityChange?: (sens: LookSensitivity) => void;
  onCameraSensitivityChange: (sens: number) => void;
  onGraphicsQualityChange: (quality: GraphicsQuality) => void;
  onGraphicsSettingsChange?: (settings: GraphicsSettingsConfig) => void;
  onUpdateMobileSettings: (patch: Partial<MobileSettingsConfig>) => void;
  onRequestGyroPermission: () => void;
  onToggleFullscreen?: () => void;
  onOpenControlCustomizer?: () => void;
  onClose: () => void;
  onRestart?: () => void;
  onExitToMenu?: () => void;
  onResetSettings?: () => void;
}

const QUALITY_OPTIONS: ReadonlyArray<{ id: GraphicsQuality; label: string }> = [
  { id: 'ultra', label: 'فائق' },
  { id: 'high', label: 'عالي' },
  { id: 'medium', label: 'متوسط' },
  { id: 'low', label: 'منخفض' },
];

const FPS_OPTIONS: ReadonlyArray<FpsLimit> = [90, 60, 30];

const POST_PROCESS_OPTIONS: ReadonlyArray<{ id: PostProcessingQuality; label: string }> = [
  { id: 'high', label: 'عالي' },
  { id: 'medium', label: 'متوسط' },
  { id: 'low', label: 'منخفض' },
];

const SENSITIVITY_PRESETS: ReadonlyArray<{
  id: LookSensitivity;
  label: string;
  value: number;
}> = [
  { id: 'high', label: 'سريعة', value: 1.45 },
  { id: 'medium', label: 'متوازنة', value: 1.0 },
  { id: 'low', label: 'هادئة', value: 0.68 },
];

const AIM_ASSIST_OPTIONS: ReadonlyArray<{ id: AimAssistStrength; label: string }> = [
  { id: 'high', label: 'عالي' },
  { id: 'low', label: 'خفيف' },
  { id: 'off', label: 'مغلق' },
];

const VOLUME_PRESETS: ReadonlyArray<{ label: string; value: number }> = [
  { label: '100%', value: 1 },
  { label: '75%', value: 0.75 },
  { label: '50%', value: 0.5 },
  { label: '25%', value: 0.25 },
  { label: 'كتم', value: 0 },
];

const TABS: ReadonlyArray<{
  id: SettingsTabId;
  label: string;
}> = [
  { id: 'gameplay', label: 'اللعب' },
  { id: 'controls', label: 'التحكم' },
  { id: 'audio', label: 'الصوت' },
  { id: 'graphics', label: 'الرسوميات' },
];

function getSliderFill(value: number, min: number, max: number, active = true): string {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  const fill = active ? '#f0b429' : '#636058';
  return `linear-gradient(to left, ${fill} 0%, ${fill} ${pct}%, rgba(255,255,255,0.16) ${pct}%, rgba(255,255,255,0.16) 100%)`;
}

interface SegmentedBtnProps {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  testId?: string;
}

const SegmentedBtn: React.FC<SegmentedBtnProps> = ({
  active,
  onClick,
  children,
  testId,
}) => (
  <button
    type="button"
    data-testid={testId}
    aria-pressed={active}
    onClick={onClick}
    className={`flex-1 min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-3.5 rounded-md border text-xs sm:text-[13.5px] font-bold whitespace-nowrap cursor-pointer transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0b429] ${
      active
        ? 'bg-[#4f3d16]/78 border-[#f0b429] text-[#fff4c8] shadow-[0_0_12px_rgba(240,180,41,0.22),inset_0_0_12px_rgba(240,180,41,0.16)]'
        : 'bg-[#2a2924]/70 border-white/18 text-[#dfd8c7] hover:bg-[#35332d]/85 hover:border-white/35 hover:text-white'
    }`}
  >
    {children}
  </button>
);

interface AmberSwitchProps {
  id: string;
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
  ariaLabel: string;
}

const AmberSwitch: React.FC<AmberSwitchProps> = ({
  id,
  checked,
  disabled = false,
  onToggle,
  ariaLabel,
}) => (
  <button
    id={id}
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    disabled={disabled}
    onClick={onToggle}
    className={`relative flex items-center justify-start px-1 w-[54px] h-[30px] rounded-full border transition-all duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0b429] ${
      disabled
        ? 'bg-[#262521]/60 border-white/10 opacity-50 cursor-not-allowed'
        : checked
          ? 'bg-[#5c4617]/80 border-[#f0b429] shadow-[0_0_10px_rgba(240,180,41,0.25)] cursor-pointer'
          : 'bg-[#262521]/85 border-white/22 hover:border-white/38 cursor-pointer'
    }`}
  >
    <span
      aria-hidden="true"
      className={`pointer-events-none block w-[20px] h-[20px] rounded-full transition-transform duration-150 ease-out shadow-sm ${
        checked
          ? 'bg-[#f6c438] shadow-[0_0_8px_rgba(246,196,56,0.7)] -translate-x-[24px]'
          : 'bg-[#d0c9b8] translate-x-0'
      }`}
    />
  </button>
);

interface SettingRowProps {
  label: string;
  subtitle?: string;
  children: React.ReactNode;
}

const SettingRow: React.FC<SettingRowProps> = ({ label, subtitle, children }) => (
  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-6 py-3.5 sm:py-4">
    <div className="min-w-0 shrink-0 sm:w-[215px]">
      <div className="text-[13.5px] sm:text-[15px] font-bold text-[#f2ece0] leading-snug">
        {label}
      </div>
      {subtitle && (
        <div className="mt-0.5 text-[11px] text-[#aba493] leading-snug">
          {subtitle}
        </div>
      )}
    </div>
    <div className="flex-1 min-w-0 flex items-center justify-end gap-2">
      {children}
    </div>
  </div>
);

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  mode,
  initialTab = 'graphics',
  soundEnabled,
  masterVolume,
  lookSensitivity,
  cameraSensitivity,
  graphicsQuality,
  graphicsSettings,
  mobileSettings,
  gyroSupported,
  isFullscreen = false,
  playerName,
  onSoundEnabledChange,
  onMasterVolumeChange,
  onSensitivityChange,
  onCameraSensitivityChange,
  onGraphicsQualityChange,
  onGraphicsSettingsChange,
  onUpdateMobileSettings,
  onRequestGyroPermission,
  onToggleFullscreen,
  onOpenControlCustomizer,
  onClose,
  onRestart,
  onExitToMenu,
  onResetSettings,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const resolvedGfx: GraphicsSettingsConfig = graphicsSettings ?? {
    ...DEFAULT_GRAPHICS_SETTINGS,
    quality: graphicsQuality,
  };

  const updateGfx = (patch: Partial<GraphicsSettingsConfig>) => {
    const next: GraphicsSettingsConfig = { ...resolvedGfx, ...patch };
    if (patch.quality && patch.quality !== resolvedGfx.quality) {
      onGraphicsQualityChange(patch.quality);
      next.shadowQuality = 'off';
      if (patch.postProcessing === undefined) {
        next.postProcessing =
          patch.quality === 'low'
            ? 'low'
            : patch.quality === 'ultra'
              ? 'high'
              : 'medium';
      }
    }
    onGraphicsSettingsChange?.(next);
  };

  const handleSaveAndClose = () => {
    setSavedNotice(true);
    window.setTimeout(() => {
      setSavedNotice(false);
      onClose();
    }, 260);
  };

  const handleResetDefaults = () => {
    if (onResetSettings) {
      onResetSettings();
    } else {
      onGraphicsQualityChange(DEFAULT_GRAPHICS_SETTINGS.quality);
      onGraphicsSettingsChange?.({ ...DEFAULT_GRAPHICS_SETTINGS });
      onMasterVolumeChange(0.75);
      onSoundEnabledChange(true);
      onSensitivityChange?.('medium');
      onCameraSensitivityChange(1.0);
      onUpdateMobileSettings({ ...DEFAULT_MOBILE_SETTINGS });
    }
    setConfirmingReset(false);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  const volumePct = Math.round(masterVolume * 100);
  const effectiveSens = Number.isFinite(cameraSensitivity)
    ? Math.max(0.4, Math.min(2.2, cameraSensitivity))
    : lookSensitivity === 'low'
      ? 0.68
      : lookSensitivity === 'high'
        ? 1.45
        : 1.0;

  const isMenu = mode === 'menu';

  const sectionMeta: Record<
    SettingsTabId,
    { title: string; icon: React.ComponentType<{ className?: string }> }
  > = {
    gameplay: { title: 'إعدادات اللعب', icon: Gamepad2 },
    controls: { title: 'إعدادات التحكم', icon: SlidersHorizontal },
    audio: { title: 'إعدادات الصوت', icon: Volume2 },
    graphics: { title: 'إعدادات الرسوميات', icon: Monitor },
  };
  const ActiveSectionIcon = sectionMeta[activeTab].icon;

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="إعدادات اللعبة"
      data-testid="settings-screen"
      onClick={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed inset-0 z-50 flex flex-col justify-between overflow-hidden select-none text-[#f2ece0]"
      style={
        isMenu
          ? {
              backgroundImage: `linear-gradient(180deg, rgba(16,15,12,0.82) 0%, rgba(18,17,13,0.70) 50%, rgba(14,13,10,0.86) 100%), url(${modernBaseBg})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }
          : {
              backgroundColor: 'rgba(13, 13, 10, 0.80)',
            }
      }
    >
      {/* Subtle Tactical Grid Overlay matching reference */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.032) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.032) 1px, transparent 1px)',
          backgroundSize: '46px 46px',
        }}
      />

      {/* Top Header Bar: Title (Right) · 4-Tab Bar (Center) · Back Button (Left) */}
      <header className="relative z-10 shrink-0 px-3 sm:px-7 pt-3 sm:pt-4 pb-2 flex items-center justify-between gap-2 sm:gap-4 border-b border-white/[0.08] bg-[#141310]/92">
        {/* Right (RTL): Gear + إعدادات اللعبة */}
        <div className="flex items-center gap-2 shrink-0">
          <Settings className="w-5 h-5 sm:w-6 sm:h-6 text-[#e8dec6] shrink-0" />
          <h2 className="text-sm sm:text-xl font-extrabold tracking-tight text-[#f0e9d8] whitespace-nowrap">
            إعدادات اللعبة
          </h2>
        </div>

        {/* Center: Segmented Tab Strip */}
        <nav
          role="tablist"
          aria-label="أقسام الإعدادات"
          className="flex items-center rounded-lg bg-[#1d1c17]/90 border border-white/14 overflow-x-auto no-scrollbar shrink-0"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`settings-tab-${tab.id}`}
                onClick={() => {
                  setActiveTab(tab.id);
                  setConfirmingReset(false);
                }}
                className={`relative h-[36px] sm:h-[42px] px-3 sm:px-6 text-xs sm:text-[14px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'text-[#f8d572] bg-gradient-to-t from-[#e5a934]/28 via-[#e5a934]/8 to-transparent'
                    : 'text-[#d2cbb9] hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                {tab.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0 inset-x-0 h-[2.5px] bg-[#f0b429] shadow-[0_0_10px_rgba(240,180,41,0.9)]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Left (RTL): Outlined Back Button */}
        <button
          type="button"
          data-resume={!isMenu ? 'true' : undefined}
          onClick={onClose}
          className="min-h-[36px] sm:min-h-[40px] px-3 sm:px-4 rounded-lg bg-[#201f1a]/80 hover:bg-[#2c2a24]/90 border border-white/22 hover:border-white/40 text-[#efe9db] text-xs sm:text-[13.5px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          <span>{isMenu ? 'عودة' : 'استئناف'}</span>
          <ChevronLeft className="w-4 h-4 shrink-0" />
        </button>
      </header>

      {/* Center Stage: Frosted Tactical Panel with 4 White Corner Brackets */}
      <div className="relative z-10 flex-1 min-h-0 flex items-center justify-center p-3 sm:p-6 overflow-hidden">
        <div className="relative w-full max-w-[780px] max-h-full flex flex-col rounded-lg bg-[#1d1c17]/95 border border-white/15 shadow-[0_24px_70px_rgba(0,0,0,0.72)]">
          {/* Four Tactical White Corner Brackets */}
          <span aria-hidden="true" className="pointer-events-none absolute -top-[1px] -left-[1px] w-3.5 h-3.5 border-t-2 border-l-2 border-white/70 rounded-tl-md" />
          <span aria-hidden="true" className="pointer-events-none absolute -top-[1px] -right-[1px] w-3.5 h-3.5 border-t-2 border-r-2 border-white/70 rounded-tr-md" />
          <span aria-hidden="true" className="pointer-events-none absolute -bottom-[1px] -left-[1px] w-3.5 h-3.5 border-b-2 border-l-2 border-white/70 rounded-bl-md" />
          <span aria-hidden="true" className="pointer-events-none absolute -bottom-[1px] -right-[1px] w-3.5 h-3.5 border-b-2 border-r-2 border-white/70 rounded-br-md" />

          {/* Card Content (Scrollable only if viewport height is tiny) */}
          <div className="flex-1 min-h-0 overflow-y-auto tactical-scroll px-4 sm:px-8 py-4 sm:py-6">
            {/* Section Title Row */}
            <div className="flex items-center justify-between gap-2 pb-3 mb-1 border-b border-white/[0.10]">
              <div className="flex items-center gap-2.5 text-[#f0e9d8]">
                <h3 className="text-base sm:text-[18px] font-extrabold">
                  {sectionMeta[activeTab].title}
                </h3>
                <ActiveSectionIcon className="w-4.5 h-4.5 sm:w-5 sm:h-5 text-[#dfd7c5]" />
              </div>
              {savedNotice && (
                <span
                  role="status"
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#f6d068]"
                >
                  <Check className="w-3.5 h-3.5" />
                  تم الحفظ
                </span>
              )}
            </div>

            {/* 1. GRAPHICS TAB (Exact match to reference screenshot) */}
            {activeTab === 'graphics' && (
              <div className="divide-y divide-white/[0.08]">
                <SettingRow label="جودة الرسوميات">
                  <div className="w-full sm:w-[400px] grid grid-cols-4 gap-2">
                    {QUALITY_OPTIONS.map((opt) => (
                      <SegmentedBtn
                        key={opt.id}
                        testId={`pause-gfx-${opt.id}`}
                        active={resolvedGfx.quality === opt.id}
                        onClick={() => updateGfx({ quality: opt.id })}
                      >
                        {opt.label}
                      </SegmentedBtn>
                    ))}
                  </div>
                </SettingRow>

                <SettingRow label="معدل الإطارات (FPS)">
                  <div className="w-full sm:w-[400px] grid grid-cols-3 gap-2">
                    {FPS_OPTIONS.map((fps) => (
                      <SegmentedBtn
                        key={fps}
                        testId={`settings-fps-${fps}`}
                        active={resolvedGfx.fpsLimit === fps}
                        onClick={() => updateGfx({ fpsLimit: fps })}
                      >
                        <span className="tabular-nums font-mono">{fps}</span>
                      </SegmentedBtn>
                    ))}
                  </div>
                </SettingRow>

                <SettingRow label="مدى الرؤية">
                  <div className="w-full sm:w-[400px] flex items-center gap-3.5">
                    <input
                      type="range"
                      dir="rtl"
                      min={40}
                      max={100}
                      step={5}
                      value={resolvedGfx.viewDistancePct}
                      onChange={(e) =>
                        updateGfx({ viewDistancePct: Number(e.target.value) })
                      }
                      aria-label="مدى الرؤية"
                      style={{
                        background: getSliderFill(resolvedGfx.viewDistancePct, 40, 100),
                      }}
                      className="tactical-range flex-1"
                    />
                    <span
                      dir="ltr"
                      data-testid="settings-view-distance-value"
                      className="w-[46px] text-left text-xs sm:text-[13.5px] font-mono font-bold text-[#f2ece0] tabular-nums shrink-0"
                    >
                      {resolvedGfx.viewDistancePct}%
                    </span>
                  </div>
                </SettingRow>

                <SettingRow label="مجال الرؤية (FOV)">
                  <div className="w-full sm:w-[400px] flex items-center gap-3.5">
                    <input
                      type="range"
                      dir="rtl"
                      min={60}
                      max={110}
                      step={2}
                      value={resolvedGfx.fov}
                      onChange={(e) => updateGfx({ fov: Number(e.target.value) })}
                      aria-label="مجال الرؤية (FOV)"
                      style={{
                        background: getSliderFill(resolvedGfx.fov, 60, 110),
                      }}
                      className="tactical-range flex-1"
                    />
                    <span
                      dir="ltr"
                      data-testid="settings-fov-value"
                      className="w-[46px] text-left text-xs sm:text-[13.5px] font-mono font-bold text-[#f2ece0] tabular-nums shrink-0"
                    >
                      {resolvedGfx.fov}
                    </span>
                  </div>
                </SettingRow>

                <SettingRow label="مؤثرات ما بعد المعالجة">
                  <div className="w-full sm:w-[400px] grid grid-cols-3 gap-2">
                    {POST_PROCESS_OPTIONS.map((opt) => (
                      <SegmentedBtn
                        key={opt.id}
                        testId={`settings-post-${opt.id}`}
                        active={resolvedGfx.postProcessing === opt.id}
                        onClick={() => updateGfx({ postProcessing: opt.id })}
                      >
                        {opt.label}
                      </SegmentedBtn>
                    ))}
                  </div>
                </SettingRow>

                <SettingRow label="مزامنة عمودية (V-Sync)">
                  <AmberSwitch
                    id="settings-vsync"
                    checked={resolvedGfx.vsync}
                    onToggle={() => updateGfx({ vsync: !resolvedGfx.vsync })}
                    ariaLabel="مزامنة عمودية (V-Sync)"
                  />
                </SettingRow>
              </div>
            )}

            {/* 2. GAMEPLAY TAB */}
            {activeTab === 'gameplay' && (
              <div className="divide-y divide-white/[0.08]">
                <SettingRow
                  label="مساعدة التصويب"
                  subtitle="تساعد في تثبيت التصويب على الأهداف أثناء اللعب باللمس."
                >
                  <div className="w-full sm:w-[400px] grid grid-cols-3 gap-2">
                    {AIM_ASSIST_OPTIONS.map((opt) => (
                      <SegmentedBtn
                        key={opt.id}
                        active={mobileSettings.aimAssist === opt.id}
                        onClick={() => onUpdateMobileSettings({ aimAssist: opt.id })}
                      >
                        {opt.label}
                      </SegmentedBtn>
                    ))}
                  </div>
                </SettingRow>

                <SettingRow
                  label="الإطلاق التلقائي"
                  subtitle="إطلاق النار تلقائياً عند توجيه التصويب نحو الهدف."
                >
                  <AmberSwitch
                    id="settings-autofire"
                    checked={mobileSettings.autoFire}
                    onToggle={() =>
                      onUpdateMobileSettings({ autoFire: !mobileSettings.autoFire })
                    }
                    ariaLabel="الإطلاق التلقائي"
                  />
                </SettingRow>

                <SettingRow
                  label="الاهتزاز اللمسي"
                  subtitle="اهتزاز خفيف عند الإطلاق أو تلقي الضرر أو الضغط على الأزرار."
                >
                  <AmberSwitch
                    id="settings-haptics"
                    checked={mobileSettings.hapticsEnabled}
                    onToggle={() =>
                      onUpdateMobileSettings({
                        hapticsEnabled: !mobileSettings.hapticsEnabled,
                      })
                    }
                    ariaLabel="الاهتزاز اللمسي"
                  />
                </SettingRow>

                {onToggleFullscreen && (
                  <SettingRow
                    label="وضع ملء الشاشة"
                    subtitle="يخفي أشرطة المتصفح لتوسيع مجال الرؤية."
                  >
                    <button
                      type="button"
                      data-fullscreen-toggle="true"
                      onClick={onToggleFullscreen}
                      className="min-h-[40px] px-4 rounded-md bg-[#2a2924]/80 hover:bg-[#35332d] border border-white/20 hover:border-[#f0b429]/70 text-[#f2ece0] text-xs sm:text-[13px] font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      {isFullscreen ? (
                        <Minimize2 className="w-4 h-4 text-[#f0b429]" />
                      ) : (
                        <Maximize2 className="w-4 h-4 text-[#f0b429]" />
                      )}
                      <span>{isFullscreen ? 'إنهاء ملء الشاشة' : 'تفعيل ملء الشاشة'}</span>
                    </button>
                  </SettingRow>
                )}

                {playerName && (
                  <SettingRow label="اسم الجندي الحالي">
                    <span className="text-sm font-bold text-[#f6d068] whitespace-nowrap">
                      {playerName}
                    </span>
                  </SettingRow>
                )}
              </div>
            )}

            {/* 3. CONTROLS TAB */}
            {activeTab === 'controls' && (
              <div className="divide-y divide-white/[0.08]">
                <SettingRow
                  label="حساسية التصويب والكاميرا"
                  subtitle="سرعة دوران الكاميرا باللمس أو الفأرة."
                >
                  <div className="w-full sm:w-[400px] flex items-center gap-3.5">
                    <input
                      type="range"
                      dir="rtl"
                      min={0.4}
                      max={2.2}
                      step={0.05}
                      value={effectiveSens}
                      onChange={(e) => onCameraSensitivityChange(Number(e.target.value))}
                      aria-label="حساسية التصويب والكاميرا"
                      style={{
                        background: getSliderFill(effectiveSens, 0.4, 2.2),
                      }}
                      className="tactical-range flex-1"
                    />
                    <span
                      dir="ltr"
                      data-testid="settings-sensitivity-value"
                      className="w-[46px] text-left text-xs sm:text-[13.5px] font-mono font-bold text-[#f2ece0] tabular-nums shrink-0"
                    >
                      {effectiveSens.toFixed(2)}x
                    </span>
                  </div>
                </SettingRow>

                <SettingRow label="نمط الحساسية السريع">
                  <div className="w-full sm:w-[400px] grid grid-cols-3 gap-2">
                    {SENSITIVITY_PRESETS.map((preset) => (
                      <SegmentedBtn
                        key={preset.id}
                        active={Math.abs(effectiveSens - preset.value) < 0.04}
                        onClick={() => {
                          onSensitivityChange?.(preset.id);
                          onCameraSensitivityChange(preset.value);
                        }}
                      >
                        {preset.label}
                      </SegmentedBtn>
                    ))}
                  </div>
                </SettingRow>

                <SettingRow
                  label="التصويب بالجيروسكوب"
                  subtitle={
                    gyroSupported
                      ? 'تحريك الجهاز لتصحيح زاوية التصويب بدقة.'
                      : 'غير مدعوم على هذا الجهاز أو المتصفح.'
                  }
                >
                  <AmberSwitch
                    id="settings-gyro"
                    checked={mobileSettings.gyroAimEnabled}
                    disabled={!gyroSupported}
                    onToggle={onRequestGyroPermission}
                    ariaLabel="التصويب بالجيروسكوب"
                  />
                </SettingRow>

                {onOpenControlCustomizer && (
                  <SettingRow
                    label="تخطيط أزرار اللمس"
                    subtitle="تعديل أماكن وأحجام وشفافية الأزرار للجندي والمركبات."
                  >
                    <button
                      type="button"
                      data-testid="settings-open-customizer"
                      onClick={onOpenControlCustomizer}
                      className="min-h-[42px] px-5 rounded-md bg-[#4f3d16]/72 hover:bg-[#5f4a1c]/85 border border-[#f0b429] text-[#fff2c2] text-xs sm:text-[13px] font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      <SlidersHorizontal className="w-4 h-4 text-[#f6c438]" />
                      <span>تخصيص الأزرار</span>
                    </button>
                  </SettingRow>
                )}
              </div>
            )}

            {/* 4. AUDIO TAB */}
            {activeTab === 'audio' && (
              <div className="divide-y divide-white/[0.08]">
                <SettingRow
                  label="المؤثرات الصوتية"
                  subtitle="تشغيل أو كتم أصوات الأسلحة والمركبات والانفجارات."
                >
                  <AmberSwitch
                    id="settings-sound-enabled"
                    checked={soundEnabled}
                    onToggle={() => onSoundEnabledChange(!soundEnabled)}
                    ariaLabel="تشغيل المؤثرات الصوتية"
                  />
                </SettingRow>

                <SettingRow label="مستوى الصوت الرئيسي">
                  <div className="w-full sm:w-[400px] flex items-center gap-3.5">
                    <input
                      type="range"
                      dir="rtl"
                      min={0}
                      max={100}
                      step={5}
                      value={volumePct}
                      onChange={(e) => {
                        const nextVol = Number(e.target.value) / 100;
                        onMasterVolumeChange(nextVol);
                        if (nextVol > 0 && !soundEnabled) {
                          onSoundEnabledChange(true);
                        }
                      }}
                      aria-label="مستوى الصوت الرئيسي"
                      style={{
                        background: getSliderFill(volumePct, 0, 100, soundEnabled),
                      }}
                      className="tactical-range flex-1"
                    />
                    <span
                      dir="ltr"
                      data-testid="settings-volume-value"
                      className="w-[46px] text-left text-xs sm:text-[13.5px] font-mono font-bold text-[#f2ece0] tabular-nums shrink-0"
                    >
                      {soundEnabled ? `${volumePct}%` : 'مكتوم'}
                    </span>
                  </div>
                </SettingRow>

                <SettingRow label="مستوى صوت سريع">
                  <div className="w-full sm:w-[400px] grid grid-cols-5 gap-1.5">
                    {VOLUME_PRESETS.map((preset) => {
                      const isMute = preset.value === 0;
                      const active = isMute
                        ? !soundEnabled || volumePct === 0
                        : soundEnabled && volumePct === Math.round(preset.value * 100);
                      return (
                        <SegmentedBtn
                          key={preset.label}
                          active={active}
                          onClick={() => {
                            if (isMute) {
                              onSoundEnabledChange(false);
                            } else {
                              onMasterVolumeChange(preset.value);
                              if (!soundEnabled) onSoundEnabledChange(true);
                            }
                          }}
                        >
                          <span className="tabular-nums text-[11px] sm:text-xs">
                            {preset.label}
                          </span>
                        </SegmentedBtn>
                      );
                    })}
                  </div>
                </SettingRow>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Footer Bar: Save + Reset (Right) · Quiet Version (Left) */}
      <footer className="relative z-10 shrink-0 px-3 sm:px-7 py-3 sm:py-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-white/[0.06] bg-[#12110e]/92">
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          {/* Primary Gold Save CTA */}
          <button
            type="button"
            onClick={handleSaveAndClose}
            className="min-h-[42px] sm:min-h-[46px] px-5 sm:px-7 rounded-md bg-gradient-to-b from-[#f6c844] via-[#e5a928] to-[#c48712] border border-[#fde68a]/85 text-[#181409] text-xs sm:text-[15px] font-black shadow-[0_6px_22px_rgba(240,180,41,0.34),inset_0_1px_0_rgba(255,250,220,0.75)] hover:brightness-105 active:scale-[0.985] flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-all"
          >
            <span>{isMenu ? 'حفظ التغييرات' : 'حفظ واستئناف'}</span>
            <ChevronsLeft className="w-4.5 h-4.5 stroke-[2.5] shrink-0" />
          </button>

          {/* Secondary Reset Defaults Button (Inline Confirm) */}
          {confirmingReset ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleResetDefaults}
                className="min-h-[42px] sm:min-h-[46px] px-4 rounded-md bg-[#7f1d1d] hover:bg-[#991b1b] border border-red-400/60 text-red-50 text-xs sm:text-[13px] font-bold whitespace-nowrap cursor-pointer transition-colors"
              >
                تأكيد الاستعادة
              </button>
              <button
                type="button"
                onClick={() => setConfirmingReset(false)}
                className="min-h-[42px] sm:min-h-[46px] px-3.5 rounded-md bg-[#24231e] border border-white/20 text-[#dfd8c7] text-xs sm:text-[13px] font-bold whitespace-nowrap cursor-pointer transition-colors"
              >
                إلغاء
              </button>
            </div>
          ) : (
            <button
              type="button"
              data-testid="settings-reset-defaults"
              onClick={() => setConfirmingReset(true)}
              className="min-h-[42px] sm:min-h-[46px] px-4 sm:px-5 rounded-md bg-[#1e1d18]/82 hover:bg-[#2b2a24]/92 border border-white/22 hover:border-white/40 text-[#efe9db] text-xs sm:text-[14px] font-bold whitespace-nowrap cursor-pointer transition-colors"
            >
              استعادة الافتراضي
            </button>
          )}

          {/* In-Combat Pause Quick Actions */}
          {!isMenu && onRestart && (
            <button
              type="button"
              onClick={onRestart}
              className="min-h-[42px] sm:min-h-[46px] px-3.5 rounded-md bg-[#1e1d18]/82 hover:bg-[#2b2a24] border border-white/18 text-[#dfd8c7] text-xs sm:text-[13px] font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <RotateCcw className="w-4 h-4 text-[#f0b429] shrink-0" />
              <span>إعادة التموضع</span>
            </button>
          )}

          {!isMenu && onExitToMenu && (
            <button
              type="button"
              data-testid="pause-exit-match-btn"
              onClick={onExitToMenu}
              className="min-h-[42px] sm:min-h-[46px] px-3.5 rounded-md bg-[#4c181a]/90 hover:bg-[#641f22] border border-red-400/55 text-red-50 text-xs sm:text-[13px] font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Home className="w-4 h-4 shrink-0" />
              <span>الخروج للوبي</span>
            </button>
          )}
        </div>

        {/* Left (RTL): Quiet unboxed version metadata */}
        <div
          dir="ltr"
          className="text-[11px] sm:text-xs font-mono text-[#c5beb0]/80 tabular-nums whitespace-nowrap"
        >
          Modern Ops · v{getInstalledGameVersion()}
        </div>
      </footer>
    </div>
  );
};
