import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronsRight,
  Crosshair,
  Filter,
  Search,
  Shield,
  VolumeX,
  Grip,
} from 'lucide-react';
import {
  UniformColorId,
  WeaponCamo,
  WeaponClassId,
  WeaponId,
  WeaponOptic,
} from '../types/controls';
import { WEAPON_CATALOG_ORDER, WEAPON_SPECS } from '../scene/weaponsModel';
import { ArmoryPreview3D, ArmoryPreviewSubject } from './ArmoryPreview3D';
import { SHORT_WEAPON_LABELS } from './CombatHudOverlays';
import { TacticalWeaponSilhouetteSvg } from './TacticalWeaponIcons';

export interface RegularArmyLoadoutOverlayProps {
  initialWeapon: WeaponId;
  weaponCamo: WeaponCamo;
  weaponOptic: WeaponOptic;
  uniformColor: UniformColorId;
  hasArmor: boolean;
  hasBackpack: boolean;
  playerRankLabel?: string;
  onConfirm: (selectedWeapon: WeaponId) => void;
  onBack: () => void;
}

type LoadoutTabId = 'weapons' | 'aircraft' | 'tanks' | 'cars';

interface RegularArmyWeaponEntry {
  id: WeaponId;
  titleAr: string;
  shortName: string;
  categoryAr: string;
  damage: number;
  range: number;
  accuracy: number;
  fireRate: number;
  attachments: readonly { id: string; label: string; kind: 'optic' | 'grip' | 'suppressor' }[];
  tierSegments: number;
}

const CURATED_REGULAR_ARMY_WEAPONS: readonly RegularArmyWeaponEntry[] = [
  {
    id: 'ak47',
    titleAr: 'AK-47 كلاشينكوف',
    shortName: 'AK-47',
    categoryAr: 'بندقية هجومية 7.62×39mm',
    damage: 78,
    range: 70,
    accuracy: 76,
    fireRate: 78,
    attachments: [
      { id: 'optic', label: 'نيشان حديدي', kind: 'optic' },
      { id: 'grip', label: 'حاضن خشبي', kind: 'grip' },
      { id: 'supp', label: 'مخفف ارتداد مائل', kind: 'suppressor' },
    ],
    tierSegments: 4,
  },
  {
    id: 'jokr',
    titleAr: 'جافلين FGM-148',
    shortName: 'JAVELIN',
    categoryAr: 'قاذف صواريخ موجّه',
    damage: 100,
    range: 96,
    accuracy: 95,
    fireRate: 12,
    attachments: [
      { id: 'optic', label: 'وحدة تصويب CLU', kind: 'optic' },
      { id: 'grip', label: 'مقبضان على الكتف', kind: 'grip' },
      { id: 'supp', label: 'رأس 127mm موجّه', kind: 'suppressor' },
    ],
    tierSegments: 5,
  },
  {
    id: 'at4',
    titleAr: 'قاذف AT4',
    shortName: 'AT4',
    categoryAr: 'قاذف مضاد للدروع',
    damage: 100,
    range: 74,
    accuracy: 70,
    fireRate: 14,
    attachments: [
      { id: 'optic', label: 'منظار حديدي', kind: 'optic' },
      { id: 'grip', label: 'مقبض أمامي', kind: 'grip' },
      { id: 'supp', label: 'رأس 84mm HEAT', kind: 'suppressor' },
    ],
    tierSegments: 4,
  },
];

const CLASS_LABEL_AR: Record<WeaponClassId, string> = {
  ar: 'بندقية هجومية',
  dmr: 'قناص تكتيكي',
  smg: 'رشاش خفيف',
  lmg: 'رشاش دعم ثقيل',
  sniper: 'قناصة',
  shotgun: 'شوتقن',
  pistol: 'مسدس',
  launcher: 'قاذف مضاد للدروع',
};

const REGULAR_ARMY_WEAPONS: readonly RegularArmyWeaponEntry[] = (() => {
  const existingIds = new Set(CURATED_REGULAR_ARMY_WEAPONS.map((w) => w.id));
  const extras: RegularArmyWeaponEntry[] = [];
  for (const wid of WEAPON_CATALOG_ORDER) {
    if (existingIds.has(wid)) continue;
    const spec = WEAPON_SPECS[wid];
    const fireRate = Math.max(
      12,
      Math.min(98, Math.round((1 / Math.max(0.06, spec.fireInterval)) * 6.5))
    );
    extras.push({
      id: wid,
      titleAr: spec.nameAr,
      shortName: SHORT_WEAPON_LABELS[wid] ?? wid.toUpperCase(),
      categoryAr: CLASS_LABEL_AR[spec.weaponClass],
      damage: Math.max(25, Math.min(100, spec.damageStat)),
      range: Math.max(20, Math.min(100, spec.rangeStat)),
      accuracy:
        spec.weaponClass === 'sniper'
          ? 94
          : spec.weaponClass === 'dmr'
            ? 86
            : spec.weaponClass === 'shotgun'
              ? 48
              : spec.weaponClass === 'smg'
                ? 68
                : spec.weaponClass === 'lmg'
                  ? 62
                  : 76,
      fireRate,
      attachments: [
        { id: 'optic', label: 'منظار', kind: 'optic' },
        { id: 'grip', label: 'مقبض', kind: 'grip' },
        { id: 'supp', label: 'ملحق فوهة', kind: 'suppressor' },
      ],
      tierSegments:
        spec.damageStat >= 88
          ? 4
          : spec.damageStat >= 70
            ? 3
            : 2,
    });
  }
  return [...CURATED_REGULAR_ARMY_WEAPONS, ...extras];
})();

const LOADOUT_TABS: readonly { id: LoadoutTabId; label: string; subject: ArmoryPreviewSubject }[] = [
  { id: 'weapons', label: 'الأسلحة', subject: 'soldier' },
  { id: 'aircraft', label: 'الطائرات', subject: 'aircraft' },
  { id: 'tanks', label: 'الدبابات', subject: 'tank' },
  { id: 'cars', label: 'السيارات', subject: 'jeep' },
];

const HANGAR_BACKDROP_SRC = '/assets/aistudio/image_2e1bda79_af8272f1.jpg';

const CornerBrackets: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`pointer-events-none absolute inset-0 ${className}`} aria-hidden="true">
    <span className="absolute left-0 top-0 h-4 w-4 border-l-2 border-t-2 border-stone-300/45" />
    <span className="absolute right-0 top-0 h-4 w-4 border-r-2 border-t-2 border-stone-300/45" />
    <span className="absolute bottom-0 left-0 h-4 w-4 border-b-2 border-l-2 border-stone-300/45" />
    <span className="absolute bottom-0 right-0 h-4 w-4 border-b-2 border-r-2 border-stone-300/45" />
  </div>
);

const StatBarRow: React.FC<{ label: string; value: number }> = ({ label, value }) => (
  <div className="flex flex-col gap-0.5">
    <div className="flex items-center justify-between text-[10px] sm:text-[11px] leading-tight text-stone-300">
      <span>{label}</span>
      <span className="font-mono text-[10px] text-amber-300/90 tabular-nums">{value}</span>
    </div>
    <div className="relative h-[3px] w-full rounded-full bg-stone-700/75 overflow-visible">
      <div
        className="h-full rounded-full bg-gradient-to-l from-amber-300 to-stone-200 transition-all duration-300"
        style={{ width: `${Math.max(8, Math.min(100, value))}%` }}
      />
      <span
        className="absolute top-1/2 -translate-y-1/2 h-2 w-[2px] rounded-full bg-white shadow-[0_0_6px_rgba(255,255,255,0.85)] transition-all duration-300"
        style={{ right: `calc(${Math.max(8, Math.min(100, value))}% - 1px)` }}
      />
    </div>
  </div>
);

export const RegularArmyLoadoutOverlay: React.FC<RegularArmyLoadoutOverlayProps> = ({
  initialWeapon,
  weaponCamo,
  weaponOptic,
  uniformColor,
  hasArmor,
  hasBackpack,
  playerRankLabel = 'الترسانة',
  onConfirm,
  onBack,
}) => {
  const defaultId = useMemo<WeaponId>(() => {
    return REGULAR_ARMY_WEAPONS.some((w) => w.id === initialWeapon)
      ? initialWeapon
      : 'ak47';
  }, [initialWeapon]);

  const [selectedWeapon, setSelectedWeapon] = useState<WeaponId>(defaultId);
  const [activeTab, setActiveTab] = useState<LoadoutTabId>('weapons');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [previewOptic, setPreviewOptic] = useState<WeaponOptic>(weaponOptic);
  const [isConfirming, setIsConfirming] = useState(false);

  const selectedEntry = useMemo(
    () =>
      REGULAR_ARMY_WEAPONS.find((w) => w.id === selectedWeapon) ??
      REGULAR_ARMY_WEAPONS[0],
    [selectedWeapon]
  );

  const filteredWeapons = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return REGULAR_ARMY_WEAPONS;
    return REGULAR_ARMY_WEAPONS.filter(
      (w) =>
        w.titleAr.toLowerCase().includes(q) ||
        w.shortName.toLowerCase().includes(q) ||
        w.categoryAr.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const previewSubject: ArmoryPreviewSubject =
    LOADOUT_TABS.find((t) => t.id === activeTab)?.subject ?? 'soldier';

  const handleConfirm = () => {
    if (isConfirming) return;
    setIsConfirming(true);
    onConfirm(selectedWeapon);
  };

  const handleEquipDefault = () => {
    setSelectedWeapon('ak47');
    setActiveTab('weapons');
    setPreviewOptic('iron');
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[105] overflow-hidden select-none bg-[#121413] text-stone-100"
      data-regular-army-loadout="true"
    >
      {/* Atmospheric Military Hangar Backdrop (cropped to center-right bay so zero baked UI shows) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <img
          src={HANGAR_BACKDROP_SRC}
          alt=""
          aria-hidden="true"
          className="h-full w-full object-cover opacity-55 blur-[2px]"
          style={{
            objectPosition: '76% 48%',
            transform: 'scale(1.48)',
            transformOrigin: '78% 50%',
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 52% 48%, rgba(28,32,29,0.22) 0%, rgba(16,18,17,0.72) 58%, rgba(10,11,11,0.92) 100%)',
          }}
        />
        <div
          className="absolute inset-0 opacity-[0.14]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(212,175,55,0.22) 1px, transparent 1px), linear-gradient(90deg, rgba(212,175,55,0.22) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
      </div>

      {/* Full-Screen Centered 3D Soldier / Vehicle Preview Stage */}
      <div className="absolute inset-0 z-10 flex items-center justify-center">
        <div className="relative h-full w-full max-w-full">
          <ArmoryPreview3D
            subject={previewSubject}
            weaponId={selectedWeapon}
            weaponCamo={weaponCamo}
            weaponOptic={previewOptic}
            uniformColor={uniformColor}
            hasArmor={hasArmor}
            hasBackpack={hasBackpack}
            isActive
            disableAutoSpin
            className="h-full w-full"
          />
        </div>
      </div>

      {/* Framing Corner Brackets around the center inspection zone */}
      <div
        className="pointer-events-none fixed inset-x-[230px] sm:inset-x-[272px] lg:inset-x-[300px] top-[60px] bottom-[72px] z-20 hidden md:block"
        style={{ right: '40px' }}
        aria-hidden="true"
      >
        <CornerBrackets />
      </div>

      {/* TOP BAR */}
      <header className="relative z-30 flex items-center justify-between gap-2 border-b border-stone-500/25 bg-[#121514]/92 px-3 py-2 sm:px-5 sm:py-2.5">
        {/* Right in RTL: Rank / Armory Badge */}
        <div className="flex items-center gap-2 rounded-md border border-stone-500/30 bg-[#1a1e1c]/80 px-2.5 py-1 sm:px-3.5 sm:py-1.5">
          <div className="flex h-7 w-7 items-center justify-center rounded border border-amber-400/40 bg-amber-500/10 text-amber-300 sm:h-8 sm:w-8">
            <Shield className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
          </div>
          <div className="flex flex-col leading-none">
            <span className="text-[11px] font-bold tracking-wide text-stone-100 sm:text-xs">
              {playerRankLabel}
            </span>
            <span className="mt-1 text-[9px] text-amber-300/85">القوات النظامية</span>
            <div className="mt-1 h-[2.5px] w-14 overflow-hidden rounded-full bg-stone-700/80 sm:w-20">
              <div className="h-full w-3/4 rounded-full bg-gradient-to-l from-amber-300 to-amber-500" />
            </div>
          </div>
        </div>

        {/* Center: Category Tabs */}
        <nav
          aria-label="أقسام الترسانة"
          className="flex items-center overflow-hidden rounded-lg border border-stone-500/30 bg-[#191d1b]/95 p-0.5"
        >
          {LOADOUT_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative px-2.5 py-1.5 text-[11px] font-bold transition-all sm:px-5 sm:py-1.5 sm:text-xs ${
                  isActive
                    ? 'bg-gradient-to-t from-amber-500/25 via-amber-400/10 to-transparent text-amber-200'
                    : 'text-stone-300/80 hover:bg-stone-700/40 hover:text-stone-100'
                }`}
              >
                {tab.label}
                {isActive && (
                  <span className="absolute inset-x-1 bottom-0 h-[2px] rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Left in RTL: Back Button */}
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1 rounded-md border border-stone-400/35 bg-[#1b1f1e]/85 px-2.5 py-1.5 text-[11px] font-bold text-stone-100 transition hover:border-amber-400/60 hover:bg-[#232826] sm:px-3.5 sm:text-xs"
        >
          <span>عودة</span>
          <ChevronLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        </button>
      </header>

      {/* LEFT SIDEBAR: Regular Army Primary Weapons List */}
      <aside
        dir="rtl"
        className="fixed left-2.5 top-[58px] bottom-2.5 z-30 flex w-[186px] flex-col rounded-lg border border-stone-500/35 bg-[#151817]/95 shadow-[0_12px_40px_rgba(0,0,0,0.68)] sm:left-4 sm:top-[68px] sm:bottom-4 sm:w-[222px] lg:left-5 lg:w-[248px]"
      >
        <div className="flex items-center justify-between border-b border-stone-500/25 px-2.5 py-2 sm:px-3">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              title="بحث"
              className={`rounded border p-1 transition ${
                searchOpen
                  ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                  : 'border-stone-500/30 bg-stone-800/60 text-stone-300 hover:border-stone-400/50'
              }`}
            >
              <Search className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            </button>
            <div className="rounded border border-stone-500/30 bg-stone-800/50 p-1 text-stone-400">
              <Filter className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            </div>
          </div>
          <h2 className="text-[12px] font-extrabold tracking-wide text-stone-100 sm:text-sm">
            ترسانة الأسلحة
          </h2>
        </div>

        {searchOpen && (
          <div className="border-b border-stone-500/20 px-2 py-1.5">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث عن سلاح..."
              className="w-full rounded border border-stone-500/40 bg-stone-900/80 px-2 py-1 text-[11px] text-stone-100 placeholder:text-stone-500 focus:border-amber-400/70 focus:outline-none"
            />
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-2 py-1.5 space-y-1.5 sm:px-2.5 sm:py-2 sm:space-y-2">
          {filteredWeapons.map((w) => {
            const isSelected = w.id === selectedWeapon;
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => {
                  setSelectedWeapon(w.id);
                  setActiveTab('weapons');
                }}
                data-weapon-option={w.id}
                className={`group relative flex w-full items-center justify-between gap-1.5 rounded-md border px-2 py-1.5 text-right transition-all sm:px-2.5 sm:py-2 ${
                  isSelected
                    ? 'border-amber-400/90 bg-gradient-to-l from-amber-500/24 via-amber-500/10 to-[#1f2320]/90 shadow-[0_0_16px_rgba(245,158,11,0.28)]'
                    : 'border-stone-600/35 bg-[#1b1f1e]/78 hover:border-stone-400/60 hover:bg-[#232826]/85'
                }`}
              >
                {/* Silhouette on the left inside RTL button */}
                <div className="flex w-[44%] flex-col items-start justify-center">
                  <TacticalWeaponSilhouetteSvg weaponId={w.id} />
                  <div className="mt-0.5 flex items-center gap-0.5">
                    {[0, 1, 2, 3].map((seg) => (
                      <span
                        key={seg}
                        className={`h-[2.5px] w-2.5 rounded-[1px] sm:w-3 ${
                          seg < w.tierSegments
                            ? isSelected
                              ? 'bg-amber-300'
                              : 'bg-stone-300/75'
                            : 'bg-stone-700/80'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                {/* Title & Class */}
                <div className="flex min-w-0 flex-1 flex-col items-end justify-center leading-tight">
                  <span
                    className={`truncate text-[11px] font-extrabold sm:text-[12.5px] ${
                      isSelected ? 'text-amber-100' : 'text-stone-100'
                    }`}
                  >
                    {w.titleAr}
                  </span>
                  <span
                    className={`mt-0.5 truncate text-[9.5px] sm:text-[10px] ${
                      isSelected ? 'text-amber-200/85' : 'text-stone-400'
                    }`}
                  >
                    {w.categoryAr}
                  </span>
                </div>

                {isSelected && (
                  <span
                    className="h-6 w-[2.5px] shrink-0 rounded-full bg-amber-300 shadow-[0_0_8px_rgba(251,191,36,0.95)]"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
          {filteredWeapons.length === 0 && (
            <p className="py-6 text-center text-[11px] text-stone-400">
              لا توجد أسلحة مطابقة للبحث
            </p>
          )}
        </div>
      </aside>

      {/* WEAPON STATS & SECONDARY CARD (Tucked bottom-left of stage so center soldier stays clear) */}
      <div
        dir="rtl"
        className="pointer-events-auto fixed bottom-2.5 left-[200px] z-30 hidden w-[210px] flex-col gap-1.5 sm:bottom-4 sm:left-[246px] sm:flex md:w-[228px] lg:left-[274px] lg:w-[248px]"
      >
        <div className="relative rounded-md border border-stone-500/35 bg-[#151817]/95 px-2.5 py-2 lg:px-3 lg:py-2.5">
          <CornerBrackets className="opacity-70" />
          <div className="mb-1.5 flex items-baseline justify-between gap-2 border-b border-stone-500/20 pb-1">
            <span className="text-[10px] text-stone-400">{selectedEntry.categoryAr}</span>
            <span className="text-sm font-black tracking-wide text-stone-100 lg:text-base">
              {selectedEntry.shortName}
            </span>
          </div>

          <div className="space-y-1.5">
            <StatBarRow label="الضرر" value={selectedEntry.damage} />
            <StatBarRow label="المدى" value={selectedEntry.range} />
            <StatBarRow label="الدقة" value={selectedEntry.accuracy} />
            <StatBarRow label="معدل الإطلاق" value={selectedEntry.fireRate} />
          </div>

          <div className="mt-2 grid grid-cols-2 gap-1">
            {selectedEntry.attachments.map((att, idx) => {
              const isOpticActive = att.kind === 'optic' && previewOptic === 'reddot';
              return (
                <button
                  key={att.id}
                  type="button"
                  onClick={() => {
                    if (att.kind === 'optic' && selectedEntry.id !== 'at4' && selectedEntry.id !== 'm24') {
                      setPreviewOptic((prev) => (prev === 'reddot' ? 'iron' : 'reddot'));
                    }
                  }}
                  className={`flex items-center justify-end gap-1 rounded border px-1.5 py-0.5 text-[9.5px] transition ${
                    isOpticActive
                      ? 'border-amber-400/50 bg-amber-500/15 text-amber-100'
                      : 'border-stone-600/40 bg-stone-800/55 text-stone-200/90'
                  } ${idx === 2 ? 'col-span-2 justify-center' : ''}`}
                >
                  <span className="truncate">{att.label}</span>
                  {att.kind === 'optic' ? (
                    <Crosshair className="h-2.5 w-2.5 shrink-0 text-amber-300/90" />
                  ) : att.kind === 'grip' ? (
                    <Grip className="h-2.5 w-2.5 shrink-0 text-stone-300" />
                  ) : (
                    <VolumeX className="h-2.5 w-2.5 shrink-0 text-stone-300" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Secondary Weapon Card */}
        <div className="flex items-center justify-between gap-2 rounded-md border border-stone-500/35 bg-[#151817]/95 px-2.5 py-1.5">
          <div className="w-[46%]">
            <TacticalWeaponSilhouetteSvg weaponId="m9" />
          </div>
          <div className="flex flex-col items-end leading-tight">
            <span className="text-[9px] text-stone-400">السلاح الثانوي:</span>
            <span className="text-[11px] font-extrabold text-stone-100">مسدس M9</span>
          </div>
        </div>
      </div>

      {/* Subtle Center Bottom Drag Hint */}
      <div className="pointer-events-none fixed bottom-3 inset-x-0 z-20 hidden items-center justify-center lg:flex">
        <span className="rounded-full border border-stone-500/25 bg-black/75 px-3 py-1 text-[10px] text-stone-300/90">
          اسحب على الشاشة لتدوير الجندي ومعاينة مسكة السلاح
        </span>
      </div>

      {/* BOTTOM-RIGHT ACTION BAR */}
      <div
        dir="rtl"
        className="fixed bottom-2.5 right-2.5 z-30 flex flex-wrap items-center gap-2 sm:bottom-4 sm:right-5 sm:gap-2.5"
      >
        <button
          type="button"
          onClick={handleEquipDefault}
          className="rounded-md border border-stone-400/35 bg-[#1c201f]/95 px-3 py-2 text-[11px] font-bold text-stone-100 transition hover:border-stone-300/60 hover:bg-[#272c2a] sm:px-4 sm:py-2.5 sm:text-xs"
        >
          تجهيز العتاد الافتراضي
        </button>

        <button
          type="button"
          onClick={handleConfirm}
          disabled={isConfirming}
          data-loadout-confirm="true"
          className="flex items-center justify-center gap-1.5 rounded-md border border-amber-300/90 bg-gradient-to-l from-amber-500 via-amber-400 to-yellow-400 px-5 py-2 text-xs font-black text-stone-950 shadow-[0_0_24px_rgba(245,158,11,0.45)] transition hover:brightness-110 active:scale-[0.98] disabled:opacity-75 sm:min-w-[146px] sm:px-7 sm:py-2.5 sm:text-sm"
        >
          <span>{isConfirming ? 'جاري النشر...' : 'تأكيد'}</span>
          <ChevronsRight className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
        </button>
      </div>
    </div>
  );
};
