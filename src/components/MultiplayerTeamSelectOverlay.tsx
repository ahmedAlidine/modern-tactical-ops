import React, { useEffect, useState } from 'react';
import { ChevronRight, Clock, Shield, Truck, Users, Wifi } from 'lucide-react';
import { SyncedPlayerState, TeamId } from '../types/controls';
import { TEAM_MAX_PLAYERS, countTeamPlayers } from '../multiplayer/roomLogic';

export interface MultiplayerTeamSelectOverlayProps {
  roomName: string;
  myTeam: TeamId;
  allPlayers: Record<string, SyncedPlayerState>;
  pingMs: number | null;
  onSelectTeam: (team: TeamId) => Promise<void>;
  onBack: () => void;
}

const TEAM_SELECT_ART_SRC = '/assets/aistudio/image_614d9fed_684187f6.jpg';
const ART_W = 1344;
const ART_H = 756;

interface SoldierPortraitCropProps {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  alt: string;
}

const SoldierPortraitCrop: React.FC<SoldierPortraitCropProps> = ({
  sx,
  sy,
  sw,
  sh,
  alt,
}) => (
  <div
    className="relative mx-auto overflow-hidden select-none pointer-events-none"
    style={{
      aspectRatio: `${sw} / ${sh}`,
      maskImage:
        'radial-gradient(ellipse 92% 96% at 50% 50%, #000 72%, transparent 100%)',
      WebkitMaskImage:
        'radial-gradient(ellipse 92% 96% at 50% 50%, #000 72%, transparent 100%)',
    }}
  >
    <img
      src={TEAM_SELECT_ART_SRC}
      alt={alt}
      draggable={false}
      style={{
        position: 'absolute',
        width: `${(ART_W / sw) * 100}%`,
        maxWidth: 'none',
        height: 'auto',
        left: `${(-sx / sw) * 100}%`,
        top: `${(-sy / sh) * 100}%`,
      }}
    />
  </div>
);

function RegularArmyCrest() {
  return (
    <svg viewBox="0 0 48 48" className="w-9 h-9 sm:w-11 sm:h-11 shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)]" aria-hidden="true">
      <path
        d="M24 6c2 4 6 5 11 4-1 5-4 8-8 9 3 1 5 2 7 5-3 1-5 1-7-1-1 3-2 7-3 12-1-5-2-9-3-12-2 2-4 2-7 1 2-3 4-4 7-5-4-1-7-4-8-9 5 1 9 0 11-4z"
        fill="#d9c698"
        stroke="#27323b"
        strokeWidth="1.2"
      />
      <circle cx="24" cy="18" r="2.2" fill="#f5e7bf" />
    </svg>
  );
}

function RebelForceCrest() {
  return (
    <svg viewBox="0 0 48 48" className="w-9 h-9 sm:w-11 sm:h-11 shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)]" aria-hidden="true">
      <circle cx="24" cy="24" r="15" fill="none" stroke="#c8b39a" strokeWidth="1.6" strokeOpacity="0.85" />
      <path d="M13 34L35 12M35 34L13 12" stroke="#d8c3a5" strokeWidth="2.4" strokeLinecap="round" />
      <polygon points="24,10 27,18 35,18 28,23 31,31 24,26 17,31 20,23 13,18 21,18" fill="#cbb18e" stroke="#2f1816" strokeWidth="1" />
    </svg>
  );
}

function CornerBrackets({ active }: { active?: boolean }) {
  const color = active ? 'border-[#f7d97e]' : 'border-white/50';
  return (
    <>
      <span aria-hidden="true" className={`pointer-events-none absolute -top-px -left-px w-3.5 h-3.5 border-t-2 border-l-2 ${color}`} />
      <span aria-hidden="true" className={`pointer-events-none absolute -top-px -right-px w-3.5 h-3.5 border-t-2 border-r-2 ${color}`} />
      <span aria-hidden="true" className={`pointer-events-none absolute -bottom-px -left-px w-3.5 h-3.5 border-b-2 border-l-2 ${color}`} />
      <span aria-hidden="true" className={`pointer-events-none absolute -bottom-px -right-px w-3.5 h-3.5 border-b-2 border-r-2 ${color}`} />
    </>
  );
}

export const MultiplayerTeamSelectOverlay: React.FC<MultiplayerTeamSelectOverlayProps> = ({
  roomName,
  myTeam,
  allPlayers,
  pingMs,
  onSelectTeam,
  onBack,
}) => {
  const [countdownSec, setCountdownSec] = useState(24);
  const [busyTeam, setBusyTeam] = useState<TeamId | null>(null);
  const [hoveredTeam, setHoveredTeam] = useState<TeamId | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const { blueCount, redCount } = countTeamPlayers(allPlayers);
  const maxPerTeam = TEAM_MAX_PLAYERS;
  const blueFull = blueCount >= maxPerTeam;
  const redFull = redCount >= maxPerTeam;

  useEffect(() => {
    const id = window.setInterval(() => {
      setCountdownSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (countdownSec !== 0 || busyTeam !== null) return;
    const fallbackTeam: TeamId =
      myTeam === 'blue' && blueFull && !redFull
        ? 'red'
        : myTeam === 'red' && redFull && !blueFull
          ? 'blue'
          : myTeam;
    void handlePickTeam(fallbackTeam);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countdownSec]);

  const handlePickTeam = async (targetTeam: TeamId) => {
    if (busyTeam !== null) return;
    if (targetTeam === 'blue' && blueFull && myTeam !== 'blue') {
      setNotice('المعسكر الأول مكتمل العدد حالياً');
      return;
    }
    if (targetTeam === 'red' && redFull && myTeam !== 'red') {
      setNotice('المعسكر الثاني مكتمل العدد حالياً');
      return;
    }
    setNotice(null);
    setBusyTeam(targetTeam);
    try {
      await onSelectTeam(targetTeam);
    } finally {
      setBusyTeam(null);
    }
  };

  const formattedCountdown = `00:${String(countdownSec).padStart(2, '0')}`;
  const blueFillPct = Math.min(100, Math.round((blueCount / Math.max(1, maxPerTeam)) * 100));
  const redFillPct = Math.min(100, Math.round((redCount / Math.max(1, maxPerTeam)) * 100));
  const blueHighlighted = hoveredTeam === 'blue' || (hoveredTeam === null && myTeam === 'blue');
  const redHighlighted = hoveredTeam === 'red' || (hoveredTeam === null && myTeam === 'red');

  return (
    <div
      dir="ltr"
      data-testid="multiplayer-team-select-overlay"
      className="fixed inset-0 z-50 h-full w-full overflow-hidden flex flex-col justify-between bg-[#0f1314] text-[#f2ece0] select-none"
    >
      {/* Atmospheric blurred command-map backdrop */}
      <img
        src={TEAM_SELECT_ART_SRC}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-110 blur-[10px] brightness-[0.38] saturate-[0.75]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: [
            'radial-gradient(ellipse 80% 70% at 50% 48%, rgba(20,25,26,0.28) 0%, rgba(10,13,14,0.86) 100%)',
            'linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px)',
            'linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)',
          ].join(', '),
          backgroundSize: '100% 100%, 48px 48px, 48px 48px',
        }}
      />

      {/* Top Header Bar */}
      <header className="relative z-20 shrink-0 px-3 pt-2.5 pb-1 sm:px-6 sm:pt-4 [@media(max-height:520px)]:pt-2 [@media(max-height:520px)]:pb-1 flex items-center justify-between gap-2">
        {/* Left: Back Button */}
        <button
          type="button"
          data-testid="team-select-back-btn"
          onClick={onBack}
          className="h-9 sm:h-10 [@media(max-height:520px)]:h-8 px-3 sm:px-4 rounded-md bg-[rgba(22,25,26,0.82)] border border-white/22 hover:border-[#f0b429]/80 text-[#f3efe3] text-xs sm:text-sm font-bold flex items-center gap-1 cursor-pointer transition-colors shrink-0"
        >
          <span>عودة</span>
          <ChevronRight className="w-4 h-4 text-[#f0b429]" />
        </button>

        {/* Center Title */}
        <div dir="rtl" className="min-w-0 flex flex-col items-center text-center">
          <h1 className="text-xl sm:text-3xl [@media(max-height:520px)]:text-lg font-extrabold text-[#fff8e8] tracking-wide drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
            اختيار الفريق
          </h1>
          <p className="text-[10.5px] sm:text-xs [@media(max-height:520px)]:hidden font-semibold text-[#c9c6bc] truncate max-w-[260px] sm:max-w-lg mt-0.5">
            {roomName ? `غرفة: ${roomName} • ` : ''}نمط اللعبة: تقدم وتأمين (AAS) • {maxPerTeam} لاعبين لكل معسكر
          </p>
        </div>

        {/* Right: Countdown & Signal */}
        <div className="flex items-center gap-2 shrink-0">
          <div
            dir="rtl"
            className="h-9 sm:h-10 [@media(max-height:520px)]:h-8 px-2.5 sm:px-3.5 rounded-md bg-[rgba(26,22,14,0.88)] border border-[#e0aa3a]/80 flex items-center gap-1.5 text-[11px] sm:text-xs font-extrabold text-[#ffe49e] shadow-[0_0_16px_rgba(224,170,58,0.22)] tabular-nums whitespace-nowrap"
          >
            <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#f5c452] shrink-0" />
            <span className="hidden sm:inline">يبدأ النزول خلال:</span>
            <span dir="ltr" className="font-mono">{formattedCountdown}</span>
          </div>
          <div
            title={pingMs !== null ? `${pingMs} ms` : 'متصل'}
            className="hidden sm:flex h-10 w-10 [@media(max-height:520px)]:h-8 [@media(max-height:520px)]:w-8 rounded-md bg-[rgba(22,25,26,0.82)] border border-white/16 items-center justify-center text-[#d8e0dc]"
          >
            <Wifi className="w-4 h-4" />
          </div>
        </div>
      </header>

      {/* Main Dual Faction Cards: STRICTLY Left = Red (Camp 2), Right = Blue (Camp 1) */}
      <main className="relative z-20 flex-1 min-h-0 px-3 sm:px-6 [@media(max-height:520px)]:px-4 flex flex-col items-center justify-center gap-2 sm:gap-3 overflow-hidden">
        {notice && (
          <div
            dir="rtl"
            role="alert"
            className="px-4 py-1.5 rounded-md bg-[#331b1a]/95 border border-[#f87171]/80 text-xs sm:text-sm font-bold text-[#fecaca] shadow-lg"
          >
            {notice}
          </div>
        )}

        <div
          dir="ltr"
          className="w-full max-w-[780px] grid grid-cols-2 gap-3 sm:gap-6 items-stretch max-h-full"
        >
          {/* LEFT CARD: القوات المتمردة (Red Team — المعسكر الثاني / الشمالي) */}
          <article
            data-testid="team-card-red"
            onMouseEnter={() => setHoveredTeam('red')}
            onMouseLeave={() => setHoveredTeam(null)}
            className={`relative flex flex-col justify-between rounded-md bg-[rgba(24,27,28,0.95)] border shadow-[0_18px_42px_rgba(0,0,0,0.72)] transition-all overflow-hidden ${
              redHighlighted
                ? 'border-[#d6a342]/75'
                : 'border-white/18'
            }`}
          >
            <CornerBrackets active={redHighlighted} />

            {/* Crimson Header Strip */}
            <div
              dir="rtl"
              style={{
                background:
                  'linear-gradient(90deg, rgba(78,31,29,0.95) 0%, rgba(102,42,38,0.92) 50%, rgba(72,29,27,0.95) 100%)',
              }}
              className="shrink-0 px-2.5 py-2 sm:px-4 sm:py-3 [@media(max-height:520px)]:py-1.5 border-b border-white/12 flex items-center gap-2 sm:gap-3"
            >
              <RebelForceCrest />
              <div className="min-w-0">
                <h2 className="text-sm sm:text-xl [@media(max-height:520px)]:text-sm font-extrabold text-[#fff4eb] leading-tight truncate">
                  القوات المتمردة
                </h2>
                <p className="text-[10px] sm:text-xs [@media(max-height:520px)]:text-[10px] font-semibold text-[#e6cbc7] truncate">
                  المعسكر الثاني • قوات الدفاع المحلية
                </p>
              </div>
            </div>

            {/* Soldier Portrait */}
            <div className="flex-1 min-h-0 flex items-center justify-center px-2 pt-2 sm:pt-3 [@media(max-height:520px)]:pt-1 bg-[radial-gradient(ellipse_at_center,rgba(56,52,46,0.28)_0%,transparent_72%)]">
              <div className="w-[104px] sm:w-[168px] md:w-[186px] [@media(max-height:520px)]:w-[86px]">
                <SoldierPortraitCrop
                  sx={398}
                  sy={250}
                  sw={186}
                  sh={300}
                  alt="جندي القوات المتمردة"
                />
              </div>
            </div>

            {/* Stats & Join CTA */}
            <div dir="rtl" className="shrink-0 px-2.5 pb-2.5 sm:px-4 sm:pb-4 [@media(max-height:520px)]:pb-2 space-y-2 sm:space-y-2.5 [@media(max-height:520px)]:space-y-1.5">
              <div className="space-y-1 [@media(max-height:520px)]:space-y-0.5 text-[10px] sm:text-xs text-[#dbd6c8]">
                <div className="flex items-center gap-1.5 truncate">
                  <Truck className="w-3.5 h-3.5 text-[#c8bfaa] shrink-0" />
                  <span className="truncate">المركبات المتاحة: شاحنات خفيفة وقذائف</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#c8bfaa] shrink-0" />
                    <span>اللاعبون:</span>
                  </div>
                  <span dir="ltr" data-testid="team-red-count" className="font-mono font-bold text-[#fff4d9] tabular-nums">
                    {redCount} / {maxPerTeam}
                  </span>
                </div>
              </div>

              {/* Slim Gold Capacity Bar */}
              <div dir="ltr" className="w-full h-1.5 rounded-full bg-black/55 border border-white/12 overflow-hidden">
                <div
                  style={{ width: `${redFillPct}%` }}
                  className="h-full rounded-full bg-gradient-to-r from-[#8f6420] via-[#d9a23b] to-[#f8da82] transition-all duration-300"
                />
              </div>

              <button
                type="button"
                data-testid="join-team-red-btn"
                disabled={busyTeam !== null || (redFull && myTeam !== 'red')}
                onClick={() => void handlePickTeam('red')}
                className={`relative w-full min-h-[38px] sm:min-h-[46px] [@media(max-height:520px)]:min-h-[34px] rounded-md border text-xs sm:text-base font-extrabold transition-all cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
                  redHighlighted
                    ? 'bg-gradient-to-b from-[#e0ab3e] via-[#c78b22] to-[#9a6513] border-[#fbe190] text-[#19150c] shadow-[0_6px_22px_rgba(229,169,52,0.42)] hover:brightness-110'
                    : 'bg-[rgba(72,59,36,0.68)] border-[#b79147]/70 text-[#f3e6c4] hover:border-[#f0c762] hover:bg-[rgba(110,88,46,0.8)]'
                }`}
              >
                {busyTeam === 'red' ? 'جاري الدخول...' : redFull && myTeam !== 'red' ? 'الفريق مكتمل' : 'انضمام'}
              </button>
            </div>
          </article>

          {/* RIGHT CARD: القوات النظامية (Blue Team — المعسكر الأول / الجنوبي) */}
          <article
            data-testid="team-card-blue"
            onMouseEnter={() => setHoveredTeam('blue')}
            onMouseLeave={() => setHoveredTeam(null)}
            className={`relative flex flex-col justify-between rounded-md bg-[rgba(24,27,28,0.95)] border shadow-[0_18px_42px_rgba(0,0,0,0.72)] transition-all overflow-hidden ${
              blueHighlighted
                ? 'border-[#e5b349]/85'
                : 'border-white/18'
            }`}
          >
            <CornerBrackets active={blueHighlighted} />

            {/* Steel-Blue Header Strip */}
            <div
              dir="rtl"
              style={{
                background:
                  'linear-gradient(90deg, rgba(39,59,75,0.95) 0%, rgba(56,82,102,0.92) 50%, rgba(35,53,67,0.95) 100%)',
              }}
              className="shrink-0 px-2.5 py-2 sm:px-4 sm:py-3 [@media(max-height:520px)]:py-1.5 border-b border-white/12 flex items-center gap-2 sm:gap-3"
            >
              <RegularArmyCrest />
              <div className="min-w-0">
                <h2 className="text-sm sm:text-xl [@media(max-height:520px)]:text-sm font-extrabold text-[#f2f8fc] leading-tight truncate">
                  القوات النظامية
                </h2>
                <p className="text-[10px] sm:text-xs [@media(max-height:520px)]:text-[10px] font-semibold text-[#c6d6e3] truncate">
                  المعسكر الأول • الجيش النظامي المشترك
                </p>
              </div>
            </div>

            {/* Soldier Portrait */}
            <div className="flex-1 min-h-0 flex items-center justify-center px-2 pt-2 sm:pt-3 [@media(max-height:520px)]:pt-1 bg-[radial-gradient(ellipse_at_center,rgba(54,66,72,0.32)_0%,transparent_72%)]">
              <div className="w-[104px] sm:w-[168px] md:w-[186px] [@media(max-height:520px)]:w-[86px]">
                <SoldierPortraitCrop
                  sx={770}
                  sy={248}
                  sw={186}
                  sh={302}
                  alt="جندي القوات النظامية"
                />
              </div>
            </div>

            {/* Stats & Join CTA */}
            <div dir="rtl" className="shrink-0 px-2.5 pb-2.5 sm:px-4 sm:pb-4 [@media(max-height:520px)]:pb-2 space-y-2 sm:space-y-2.5 [@media(max-height:520px)]:space-y-1.5">
              <div className="space-y-1 [@media(max-height:520px)]:space-y-0.5 text-[10px] sm:text-xs text-[#dbd6c8]">
                <div className="flex items-center gap-1.5 truncate">
                  <Shield className="w-3.5 h-3.5 text-[#c8bfaa] shrink-0" />
                  <span className="truncate">المركبات المتاحة: مدرعات وهامفي</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#c8bfaa] shrink-0" />
                    <span>اللاعبون:</span>
                  </div>
                  <span dir="ltr" data-testid="team-blue-count" className="font-mono font-bold text-[#fff4d9] tabular-nums">
                    {blueCount} / {maxPerTeam}
                  </span>
                </div>
              </div>

              {/* Slim Gold Capacity Bar */}
              <div dir="ltr" className="w-full h-1.5 rounded-full bg-black/55 border border-white/12 overflow-hidden">
                <div
                  style={{ width: `${blueFillPct}%` }}
                  className="h-full rounded-full bg-gradient-to-r from-[#8f6420] via-[#d9a23b] to-[#f8da82] transition-all duration-300"
                />
              </div>

              <button
                type="button"
                data-testid="join-team-blue-btn"
                disabled={busyTeam !== null || (blueFull && myTeam !== 'blue')}
                onClick={() => void handlePickTeam('blue')}
                className={`relative w-full min-h-[38px] sm:min-h-[46px] [@media(max-height:520px)]:min-h-[34px] rounded-md border text-xs sm:text-base font-extrabold transition-all cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
                  blueHighlighted
                    ? 'bg-gradient-to-b from-[#e0ab3e] via-[#c78b22] to-[#9a6513] border-[#fbe190] text-[#19150c] shadow-[0_6px_22px_rgba(229,169,52,0.42)] hover:brightness-110'
                    : 'bg-[rgba(72,59,36,0.68)] border-[#b79147]/70 text-[#f3e6c4] hover:border-[#f0c762] hover:bg-[rgba(110,88,46,0.8)]'
                }`}
              >
                {busyTeam === 'blue' ? 'جاري الدخول...' : blueFull && myTeam !== 'blue' ? 'الفريق مكتمل' : 'انضمام'}
              </button>
            </div>
          </article>
        </div>
      </main>

      {/* Bottom Helper Caption */}
      <footer className="relative z-20 shrink-0 pb-2.5 sm:pb-4 [@media(max-height:520px)]:pb-1.5 text-center">
        <p dir="rtl" className="text-[11px] sm:text-sm font-semibold text-[#c9c6bc] drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
          اختر أحد الفصيلين للانضمام إلى المعركة
        </p>
      </footer>
    </div>
  );
};
