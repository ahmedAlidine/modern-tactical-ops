import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, ChevronLeft, Clock } from 'lucide-react';
import {
  CapturePointsMap,
  SoldierClassId,
  SpawnPointId,
  SyncedPlayerState,
  TeamId,
  WeaponId,
} from '../types/controls';
import {
  canSwitchTeam,
  countTeamPlayers,
  formatMatchClock,
  isSpawnPointAvailable,
} from '../multiplayer/roomLogic';
import { getTacticalNodeLabel } from '../multiplayer/tacticalMap';
import {
  TacticalCrestIcon,
  TacticalPingIndicator,
} from './TacticalWeaponIcons';
import { TacticalMapCanvas } from './TacticalMapCanvas';

interface MultiplayerDeployOverlayProps {
  roomName: string;
  playerName: string;
  localPlayerId: string;
  myTeam: TeamId;
  selectedWeapon: WeaponId;
  onSelectWeapon: (weaponId: WeaponId, classId: SoldierClassId) => void;
  selectedSpawn: SpawnPointId;
  onSelectSpawn: (spawnId: SpawnPointId) => void;
  capturePoints: CapturePointsMap;
  allPlayers: Record<string, SyncedPlayerState>;
  pingMs: number | null;
  remainingMatchSec: number;
  isFirstDeploy: boolean;
  onSwitchTeam: (targetTeam: TeamId) => Promise<void>;
  onDeploy: () => Promise<void>;
  onLeaveRoom: () => void;
}

const PANEL_STYLE: React.CSSProperties = {
  backgroundColor: 'rgba(26, 29, 24, 0.95)',
  borderColor: '#4A5243',
};

const CTA_GOLD_STYLE: React.CSSProperties = {
  background: 'linear-gradient(180deg, #C59B27 0%, #9E7A18 100%)',
  borderColor: '#D4AF37',
  color: '#FFFFFF',
};

export const MultiplayerDeployOverlay: React.FC<MultiplayerDeployOverlayProps> = ({
  roomName,
  playerName,
  localPlayerId,
  myTeam,
  selectedSpawn,
  onSelectSpawn,
  capturePoints,
  allPlayers,
  pingMs,
  remainingMatchSec,
  onSwitchTeam,
  onDeploy,
  onLeaveRoom,
}) => {
  const [teamWarning, setTeamWarning] = useState<string | null>(null);
  const [deployBusy, setDeployBusy] = useState(false);
  const [switchBusy, setSwitchBusy] = useState(false);
  const warnTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (warnTimerRef.current !== null) window.clearTimeout(warnTimerRef.current);
    };
  }, []);

  const { blueCount, redCount } = countTeamPlayers(allPlayers);
  const switchCheck = canSwitchTeam(myTeam, blueCount, redCount);
  const spawnValid = isSpawnPointAvailable(selectedSpawn, myTeam, capturePoints);
  const selectedSpawnLabel = getTacticalNodeLabel(selectedSpawn, myTeam);

  useEffect(() => {
    if (!spawnValid) {
      onSelectSpawn(myTeam === 'red' ? 'red_base' : 'blue_base');
    }
  }, [spawnValid, myTeam, onSelectSpawn]);

  const showSwitchWarning = (msg: string) => {
    setTeamWarning(msg);
    if (warnTimerRef.current !== null) window.clearTimeout(warnTimerRef.current);
    warnTimerRef.current = window.setTimeout(() => {
      setTeamWarning(null);
      warnTimerRef.current = null;
    }, 3200);
  };

  const handleTeamSwitchClick = async () => {
    if (switchBusy) return;
    const check = canSwitchTeam(myTeam, blueCount, redCount);
    if (!check.allowed) {
      showSwitchWarning(check.reason || 'تعذر تبديل الفريق حالياً');
      return;
    }
    setTeamWarning(null);
    setSwitchBusy(true);
    try {
      await onSwitchTeam(check.targetTeam);
    } finally {
      setSwitchBusy(false);
    }
  };

  const handleDeployClick = async () => {
    if (deployBusy || !spawnValid) return;
    setDeployBusy(true);
    try {
      await onDeploy();
    } finally {
      setDeployBusy(false);
    }
  };

  const renderMapAndActions = () => (
    <div className="flex flex-col min-h-0 h-full gap-1.5 sm:gap-2">
      {/* Team Switcher & Live Counts Bar */}
      <div
        dir="rtl"
        style={PANEL_STYLE}
        className="shrink-0 rounded-lg border px-2.5 py-1.5 sm:px-3 sm:py-2 [@media(max-height:520px)]:py-1 flex flex-wrap items-center justify-between gap-1.5"
      >
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] sm:text-xs font-bold text-[#A8B0A0]">فريقك:</span>
          <span
            data-testid="deploy-my-team"
            style={{
              backgroundColor:
                myTeam === 'blue' ? 'rgba(59, 130, 246, 0.2)' : 'rgba(239, 68, 68, 0.2)',
              borderColor: myTeam === 'blue' ? '#3B82F6' : '#EF4444',
              color: myTeam === 'blue' ? '#93C5FD' : '#FCA5A5',
            }}
            className="px-2 py-0.5 rounded border text-[11px] sm:text-xs font-extrabold"
          >
            {myTeam === 'blue' ? 'الفريق الأزرق' : 'الفريق الأحمر'}
          </span>

          <div
            data-testid="deploy-team-counts"
            className="flex items-center gap-2 text-[11px] sm:text-xs font-extrabold tabular-nums px-2 py-0.5 rounded bg-[#242821] border border-[#4A5243]"
          >
            <span className="text-[#3B82F6]">الأزرق {blueCount}</span>
            <span className="text-[#A8B0A0] text-[10px]">VS</span>
            <span className="text-[#EF4444]">الأحمر {redCount}</span>
          </div>
        </div>

        <button
          type="button"
          data-testid="deploy-switch-team-btn"
          disabled={switchBusy}
          onClick={() => void handleTeamSwitchClick()}
          style={{
            backgroundColor: '#242821',
            borderColor: switchCheck.allowed ? '#D4AF37' : '#4A5243',
            color: switchCheck.allowed ? '#E6C25A' : '#A8B0A0',
          }}
          className="px-2.5 py-1 rounded border text-[11px] sm:text-xs font-extrabold flex items-center gap-1.5 hover:brightness-110 cursor-pointer transition-all"
        >
          <ArrowLeftRight className="w-3.5 h-3.5" />
          <span>تبديل الفريق</span>
        </button>

        {teamWarning && (
          <div
            role="alert"
            data-testid="deploy-team-warning"
            style={{
              backgroundColor: 'rgba(248, 113, 113, 0.12)',
              borderColor: '#F87171',
              color: '#F87171',
            }}
            className="w-full rounded border px-2.5 py-1 text-[11px] font-bold"
          >
            {teamWarning}
          </div>
        )}
      </div>

      {/* Real Interactive 2D Tactical Map (Bounded frame above bottom control bar) */}
      <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
        <TacticalMapCanvas
          myTeam={myTeam}
          localPlayerId={localPlayerId}
          capturePoints={capturePoints}
          selectedSpawn={selectedSpawn}
          onSelectSpawn={onSelectSpawn}
          allPlayers={allPlayers}
        />
      </div>

      {/* Bottom Spawn Summary & Gold DEPLOY CTA in a separate row directly below map */}
      <div
        dir="rtl"
        style={PANEL_STYLE}
        className="shrink-0 relative z-30 rounded-lg border px-2.5 py-1.5 sm:px-3 sm:py-2 [@media(max-height:520px)]:py-1.5 flex flex-col sm:flex-row [@media(max-height:520px)]:flex-row items-stretch sm:items-center [@media(max-height:520px)]:items-center justify-between gap-2"
      >
        <div className="flex items-center justify-between sm:justify-start gap-2.5">
          <div className="flex items-center gap-1.5 px-2 py-1 rounded bg-[#242821] border border-[#4A5243] text-[11px] sm:text-xs font-bold text-[#F2F4F0] tabular-nums">
            <Clock className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>{formatMatchClock(remainingMatchSec)}</span>
          </div>

          <div className="text-right">
            <div className="text-[11px] font-bold text-[#A8B0A0]">
              نقطة الانتشار:{' '}
              <span className="text-[#E6C25A] font-extrabold">
                {selectedSpawnLabel.shortLabelAr}
              </span>
            </div>
            <div className="text-[10px] font-semibold text-[#F2F4F0] [@media(max-height:520px)]:hidden">
              {spawnValid ? 'الانتشار جاهز' : 'اختر نقطة صالحة لفريقك'}
            </div>
          </div>
        </div>

        <button
          type="button"
          data-testid="deploy-confirm-btn"
          disabled={deployBusy || !spawnValid}
          onClick={() => void handleDeployClick()}
          style={spawnValid ? CTA_GOLD_STYLE : undefined}
          className={`px-5 sm:px-8 py-2 sm:py-2.5 [@media(max-height:520px)]:py-1.5 rounded-md border text-xs sm:text-sm font-extrabold shadow-[0_6px_20px_rgba(197,155,39,0.35)] transition-all ${
            spawnValid
              ? 'cursor-pointer hover:brightness-110 active:scale-[0.985]'
              : 'bg-[#242821] border-[#4A5243] text-[#A8B0A0] cursor-not-allowed'
          }`}
        >
          {deployBusy ? 'جاري النشر...' : 'انتشار / رسبن (DEPLOY)'}
        </button>
      </div>
    </div>
  );

  return (
    <div
      dir="ltr"
      data-testid="multiplayer-deploy-overlay"
      className="fixed inset-0 z-40 h-full w-full flex flex-col justify-between bg-[#111410]/92 select-none overflow-hidden"
    >
      {/* Top Header Bar */}
      <header className="shrink-0 px-3 pt-2 pb-1.5 sm:px-6 sm:pt-3 [@media(max-height:520px)]:py-1 flex items-start justify-between gap-2 border-b border-[#4A5243]/60 bg-[#1A1D18]/85">
        <button
          type="button"
          data-testid="deploy-back-lobby-btn"
          onClick={onLeaveRoom}
          style={PANEL_STYLE}
          className="shrink-0 h-9 sm:h-10 [@media(max-height:520px)]:h-8 px-3 sm:px-4 rounded-md border text-[#F2F4F0] text-xs sm:text-sm font-bold hover:border-[#D4AF37] active:scale-[0.97] transition-all flex items-center gap-1 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4 text-[#D4AF37]" />
          <span>رجوع</span>
        </button>

        <div className="min-w-0 flex flex-col items-center text-center">
          <h1
            dir="rtl"
            className="truncate text-sm sm:text-2xl [@media(max-height:520px)]:text-sm font-extrabold text-[#E6C25A] drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]"
          >
            شاشة الانتشار - خريطة المعركة
          </h1>
          <span
            dir="rtl"
            className="text-[11px] font-semibold text-[#A8B0A0] truncate max-w-[220px] sm:max-w-md"
          >
            {roomName}
          </span>
        </div>

        <div className="shrink-0 flex flex-col items-end gap-1">
          <div
            dir="rtl"
            style={{
              backgroundColor: 'rgba(26, 29, 24, 0.92)',
              borderColor: '#D4AF37',
            }}
            className="flex items-center gap-2 rounded-md border-2 px-2.5 py-1 sm:px-3 sm:py-1.5 [@media(max-height:520px)]:py-0.5"
          >
            <TacticalCrestIcon className="w-5 h-6 shrink-0" />
            <span className="text-xs sm:text-sm font-extrabold text-[#F2F4F0] truncate max-w-[85px] sm:max-w-[130px]">
              <span className="hidden sm:inline text-[#E6C25A]">الاسم: </span>
              {playerName}
            </span>
          </div>
          <TacticalPingIndicator pingMs={pingMs} testId="deploy-ping-readout" />
        </div>
      </header>

      {/* Full-Width Tactical Map (Weapon selection removed; soldier FN SCAR only) */}
      <div className="flex-1 min-h-0 flex flex-col p-2.5 sm:p-4 [@media(max-height:520px)]:p-2">
        <section className="flex-1 min-h-0">{renderMapAndActions()}</section>
      </div>
    </div>
  );
};
