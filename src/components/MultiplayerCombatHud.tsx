import React from 'react';
import { Clock, Trophy, Users, X } from 'lucide-react';
import {
  CapturePointId,
  CapturePointsMap,
  MultiplayerKillFeedEvent,
  MultiplayerScoreboardEntry,
  TeamId,
} from '../types/controls';
import {
  TEAM_WIN_SCORE,
  buildTeamScoreboard,
  formatMatchClock,
  getPingTier,
} from '../multiplayer/roomLogic';

export interface ActiveCaptureHudState {
  pointId: CapturePointId;
  progress: number;
  capturingTeam: TeamId | null;
  contested: boolean;
}

interface MultiplayerCombatHudProps {
  visible: boolean;
  roomName?: string;
  localPlayerId: string;
  myTeam: TeamId;
  killFeed: MultiplayerKillFeedEvent[];
  scoreboard: MultiplayerScoreboardEntry[];
  scoreboardOpen: boolean;
  capturePoints: CapturePointsMap;
  activeCaptureZone: ActiveCaptureHudState | null;
  remainingMatchSec: number;
  blueScore?: number;
  redScore?: number;
  dominationTeam?: TeamId | null;
  dominationRemainingSec?: number | null;
  ac130Active?: boolean;
  onCloseScoreboard: () => void;
}

function CaptureMiniPill({
  id,
  owner,
  progress,
}: {
  id: CapturePointId;
  owner: 'neutral' | 'blue' | 'red';
  progress: number;
}) {
  const color =
    owner === 'blue' ? '#3B82F6' : owner === 'red' ? '#EF4444' : '#FFFFFF';
  return (
    <div
      data-testid={`hud-cap-${id}`}
      style={{
        backgroundColor: 'rgba(26, 29, 24, 0.86)',
        borderColor: color,
      }}
      className="relative w-7 h-7 sm:w-8 sm:h-8 rounded border-2 flex items-center justify-center font-black text-xs sm:text-sm"
    >
      <span style={{ color }}>{id}</span>
      {progress > 0 && progress < 100 && (
        <span
          style={{
            backgroundColor: '#D4AF37',
            width: `${Math.min(100, Math.round(progress))}%`,
          }}
          className="absolute bottom-0 left-0 h-0.5 transition-all"
        />
      )}
    </div>
  );
}

function TeamScoreColumn({
  title,
  teamColorHex,
  teamBgTint,
  totalKills,
  entries,
}: {
  title: string;
  teamColorHex: string;
  teamBgTint: string;
  totalKills: number;
  entries: MultiplayerScoreboardEntry[];
}) {
  return (
    <div
      style={{
        backgroundColor: '#242821',
        borderColor: teamColorHex,
      }}
      className="rounded-lg border flex flex-col min-h-0 overflow-hidden"
    >
      {/* Team Header */}
      <div
        style={{ backgroundColor: teamBgTint, borderColor: teamColorHex }}
        className="px-3 py-2 border-b flex items-center justify-between gap-2"
      >
        <span
          style={{ color: teamColorHex }}
          className="text-xs sm:text-sm font-black"
        >
          {title} ({entries.length})
        </span>
        <span className="text-[11px] font-bold text-[#F2F4F0] tabular-nums">
          إجمالي القتل: {totalKills}
        </span>
      </div>

      {/* Table Header */}
      <div className="grid grid-cols-[1fr_44px_38px_38px_52px_48px] gap-1 px-2.5 py-1.5 text-[10px] sm:text-[11px] font-bold text-[#A8B0A0] border-b border-[#4A5243]">
        <span>الاسم</span>
        <span className="text-center">الحالة</span>
        <span className="text-center">قتل</span>
        <span className="text-center">موت</span>
        <span className="text-center">النقاط</span>
        <span className="text-center">البينغ</span>
      </div>

      {/* Players Rows */}
      <div className="flex-1 overflow-y-auto tactical-scroll divide-y divide-[#4A5243]/50 max-h-[48dvh]">
        {entries.length === 0 ? (
          <div className="py-5 text-center text-xs text-[#A8B0A0]">
            لا يوجد لاعبون في هذا الفريق
          </div>
        ) : (
          entries.map((entry) => {
            const pingTier = getPingTier(entry.pingMs);
            return (
              <div
                key={entry.id}
                data-testid="mp-scoreboard-row"
                style={{
                  backgroundColor: entry.isLocal
                    ? 'rgba(212, 175, 55, 0.16)'
                    : 'transparent',
                }}
                className="grid grid-cols-[1fr_44px_38px_38px_52px_48px] gap-1 items-center px-2.5 py-1.5 text-[11px] sm:text-xs"
              >
                <span
                  className={`truncate font-bold ${
                    entry.isLocal ? 'text-[#E6C25A]' : 'text-[#F2F4F0]'
                  }`}
                >
                  {entry.name}
                </span>

                <span
                  className={`text-center text-[10px] font-bold ${
                    entry.alive ? 'text-[#22C55E]' : 'text-[#F87171]'
                  }`}
                >
                  {entry.alive ? 'حي' : 'ميت'}
                </span>

                <span className="text-center font-mono font-bold text-[#F2F4F0] tabular-nums">
                  {entry.kills}
                </span>

                <span className="text-center font-mono font-semibold text-[#A8B0A0] tabular-nums">
                  {entry.deaths}
                </span>

                <span className="text-center font-mono font-extrabold text-[#E6C25A] tabular-nums">
                  {entry.score}
                </span>

                <span
                  style={{ color: pingTier.hex }}
                  className="text-center font-mono text-[10px] font-bold tabular-nums"
                >
                  {entry.pingMs !== null ? `${entry.pingMs}` : '--'}
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export const MultiplayerCombatHud: React.FC<MultiplayerCombatHudProps> = ({
  visible,
  roomName,
  localPlayerId,
  killFeed,
  scoreboard,
  scoreboardOpen,
  capturePoints,
  activeCaptureZone,
  remainingMatchSec,
  blueScore = 0,
  redScore = 0,
  dominationTeam = null,
  dominationRemainingSec = null,
  ac130Active = false,
  onCloseScoreboard,
}) => {
  if (!visible) return null;

  const { blue, red, blueTotalKills, redTotalKills } =
    buildTeamScoreboard(scoreboard);
  const safeBlueScore = Math.max(0, Math.round(blueScore));
  const safeRedScore = Math.max(0, Math.round(redScore));
  const dominationActive =
    (dominationTeam === 'blue' || dominationTeam === 'red') &&
    typeof dominationRemainingSec === 'number' &&
    dominationRemainingSec >= 0;
  const dominationClockLabel = dominationActive
    ? `${String(Math.max(0, Math.round(dominationRemainingSec!))).padStart(2, '0')}s`
    : '';

  return (
    <>
      {/* Top Match Timer + Team Scores + A / B / C Tactical Objectives Strip (Zero backdrop-filter over gameplay canvas) */}
      <div
        dir="ltr"
        data-testid="mp-objectives-bar"
        className={`pointer-events-none fixed left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 sm:gap-1.5 ${
          ac130Active ? 'top-[54px]' : 'top-[168px] min-[560px]:top-[72px]'
        }`}
      >
        <div
          data-testid="mp-blue-score-pill"
          style={{
            backgroundColor: 'rgba(22, 34, 52, 0.88)',
            borderColor: '#3B82F6',
          }}
          className="h-7 sm:h-8 px-2 rounded border flex items-center gap-1 text-[11px] sm:text-xs font-black text-[#93C5FD] tabular-nums shadow-[0_3px_10px_rgba(0,0,0,0.65)]"
        >
          <span>{safeBlueScore}</span>
          <span className="text-[9px] text-[#60A5FA]/80">/{TEAM_WIN_SCORE}</span>
        </div>

        <CaptureMiniPill
          id="A"
          owner={capturePoints.A.owner}
          progress={capturePoints.A.progress}
        />
        <CaptureMiniPill
          id="B"
          owner={capturePoints.B.owner}
          progress={capturePoints.B.progress}
        />

        <div
          data-testid="mp-match-timer"
          style={{
            backgroundColor: 'rgba(26, 29, 24, 0.88)',
            borderColor: remainingMatchSec <= 30 ? '#EF4444' : '#D4AF37',
          }}
          className="h-7 sm:h-8 px-2 rounded border flex items-center gap-1 text-xs sm:text-sm font-black text-[#F2F4F0] tabular-nums shadow-[0_3px_10px_rgba(0,0,0,0.65)]"
        >
          <Clock
            className={`w-3.5 h-3.5 ${
              remainingMatchSec <= 30 ? 'text-[#EF4444]' : 'text-[#D4AF37]'
            }`}
          />
          <span>{formatMatchClock(remainingMatchSec)}</span>
        </div>

        <CaptureMiniPill
          id="C"
          owner={capturePoints.C.owner}
          progress={capturePoints.C.progress}
        />

        <div
          data-testid="mp-red-score-pill"
          style={{
            backgroundColor: 'rgba(48, 20, 22, 0.88)',
            borderColor: '#EF4444',
          }}
          className="h-7 sm:h-8 px-2 rounded border flex items-center gap-1 text-[11px] sm:text-xs font-black text-[#FCA5A5] tabular-nums shadow-[0_3px_10px_rgba(0,0,0,0.65)]"
        >
          <span>{safeRedScore}</span>
          <span className="text-[9px] text-[#F87171]/80">/{TEAM_WIN_SCORE}</span>
        </div>
      </div>

      {/* Total Domination 30-Second Emergency Countdown Banner */}
      {dominationActive && (
        <div
          dir="rtl"
          role="status"
          aria-live="polite"
          data-testid="mp-total-domination-banner"
          style={{
            backgroundColor: 'rgba(127, 29, 29, 0.92)',
            borderColor: '#D4AF37',
          }}
          className={`pointer-events-none fixed left-1/2 -translate-x-1/2 z-30 rounded-md border-2 px-3.5 py-1 text-xs sm:text-sm font-black text-[#FDE68A] shadow-[0_6px_20px_rgba(239,68,68,0.45)] whitespace-nowrap tabular-nums ${
            ac130Active ? 'top-[90px]' : 'top-[108px]'
          }`}
        >
          <span>سيطرة كاملة - إنهاء المعركة خلال: </span>
          <span className="text-white" dir="ltr">
            {dominationClockLabel}
          </span>
        </div>
      )}

      {/* Live Zone Capture Progress Bar when standing inside A, B, or C */}
      {activeCaptureZone && (
        <div
          dir="rtl"
          data-testid="mp-zone-capture-bar"
          style={{
            backgroundColor: 'rgba(26, 29, 24, 0.90)',
            borderColor: activeCaptureZone.contested
              ? '#EAB308'
              : activeCaptureZone.capturingTeam === 'red'
                ? '#EF4444'
                : '#3B82F6',
          }}
          className={`pointer-events-none fixed left-1/2 -translate-x-1/2 z-30 w-[230px] sm:w-[270px] rounded-md border px-3 py-1.5 shadow-[0_6px_18px_rgba(0,0,0,0.72)] ${
            dominationActive ? 'top-[142px]' : 'top-[108px]'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-extrabold text-[#F2F4F0] mb-1">
            <span>
              {activeCaptureZone.contested
                ? `النقطة ${activeCaptureZone.pointId} — متنازع عليها!`
                : `جاري السيطرة على النقطة ${activeCaptureZone.pointId}`}
            </span>
            <span className="tabular-nums text-[#E6C25A]">
              {Math.round(activeCaptureZone.progress)}%
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-[#111410] overflow-hidden border border-[#4A5243]">
            <div
              className="h-full transition-all duration-150"
              style={{
                width: `${Math.max(2, Math.min(100, activeCaptureZone.progress))}%`,
                backgroundColor:
                  activeCaptureZone.capturingTeam === 'red' ? '#EF4444' : '#3B82F6',
              }}
            />
          </div>
        </div>
      )}

      {/* Sleek Top Kill Feed Strip (3-second TTL per kill) */}
      {killFeed.length > 0 && (
        <div
          dir="rtl"
          data-testid="mp-kill-feed"
          aria-live="polite"
          className={`pointer-events-none fixed left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1 max-w-[90vw] ${
            dominationActive ? 'top-[192px]' : 'top-[154px]'
          }`}
        >
          {killFeed.slice(-4).map((item) => {
            const localIsKiller = item.killerId === localPlayerId;
            const localIsVictim = item.victimId === localPlayerId;
            return (
              <div
                key={item.id}
                data-testid="mp-kill-feed-item"
                style={{ backgroundColor: 'rgba(26, 29, 24, 0.88)' }}
                className={`px-3 py-1 rounded-md border text-[11px] sm:text-xs font-bold flex items-center gap-1.5 shadow-[0_4px_14px_rgba(0,0,0,0.65)] whitespace-nowrap ${
                  localIsKiller
                    ? 'border-[#D4AF37] text-[#E6C25A]'
                    : localIsVictim
                      ? 'border-[#EF4444] text-[#F87171]'
                      : 'border-[#4A5243] text-[#F2F4F0]'
                }`}
              >
                <span className="truncate max-w-[110px] sm:max-w-[150px] font-extrabold">
                  {item.killerName}
                </span>
                <span aria-hidden="true" className="text-xs leading-none">
                  🔫
                </span>
                <span className="truncate max-w-[110px] sm:max-w-[150px]">
                  {item.victimName}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* 2-Column Blue vs Red Tactical Scoreboard Modal */}
      {scoreboardOpen && (
        <div
          dir="rtl"
          data-testid="mp-scoreboard-modal"
          onClick={onCloseScoreboard}
          style={{ backgroundColor: 'rgba(10, 12, 10, 0.72)' }}
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: 'rgba(26, 29, 24, 0.96)',
              borderColor: '#D4AF37',
            }}
            className="w-full max-w-4xl max-h-[86dvh] flex flex-col rounded-xl border-2 p-3.5 sm:p-5 text-[#F2F4F0] shadow-[0_20px_54px_rgba(0,0,0,0.92)]"
          >
            {/* Header */}
            <div className="shrink-0 flex items-center justify-between border-b border-[#4A5243] pb-2.5 mb-3">
              <div className="flex items-center gap-2 min-w-0">
                <Trophy className="w-5 h-5 text-[#D4AF37] shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-lg font-extrabold text-[#E6C25A] truncate">
                    لوحة النتائج التكتيكية
                  </h2>
                  {roomName && (
                    <div className="text-[11px] font-semibold text-[#A8B0A0] truncate">
                      {roomName} • الوقت المتبقي {formatMatchClock(remainingMatchSec)}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2.5 py-0.5 rounded bg-[#242821] border border-[#4A5243] text-xs font-bold text-[#F2F4F0] flex items-center gap-1 tabular-nums">
                  <Users className="w-3.5 h-3.5 text-[#D4AF37]" />
                  {scoreboard.length} / 20
                </span>
                <button
                  type="button"
                  onClick={onCloseScoreboard}
                  aria-label="إغلاق لوحة النتائج"
                  className="min-w-[36px] min-h-[36px] rounded-lg bg-[#242821] border border-[#4A5243] text-[#F2F4F0] hover:border-[#D4AF37] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 2-Column Split: Blue Team vs Red Team */}
            <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-3 overflow-y-auto tactical-scroll">
              <TeamScoreColumn
                title="الفريق الأزرق"
                teamColorHex="#3B82F6"
                teamBgTint="rgba(59, 130, 246, 0.14)"
                totalKills={blueTotalKills}
                entries={blue}
              />
              <TeamScoreColumn
                title="الفريق الأحمر"
                teamColorHex="#EF4444"
                teamBgTint="rgba(239, 68, 68, 0.14)"
                totalKills={redTotalKills}
                entries={red}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
};
