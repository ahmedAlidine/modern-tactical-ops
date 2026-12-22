import React from 'react';
import { Award, Medal, RotateCw, Trophy } from 'lucide-react';
import {
  CapturePointsMap,
  MultiplayerScoreboardEntry,
  TeamId,
} from '../types/controls';
import {
  MATCH_LOSS_COINS,
  MATCH_WIN_COINS,
  getTopThreeMvp,
  resolveMatchWinner,
} from '../multiplayer/roomLogic';

interface MatchEndMvpOverlayProps {
  visible: boolean;
  myTeam: TeamId;
  capturePoints: CapturePointsMap;
  scoreboard: MultiplayerScoreboardEntry[];
  blueScore?: number;
  redScore?: number;
  countdownSec: number;
  onStartNewRound: () => void;
  onReturnLobby: () => void;
}

const MEDAL_STYLES = [
  {
    rankLabel: '#1',
    titleAr: 'المركز الأول (MVP)',
    borderHex: '#D4AF37',
    bgTint: 'rgba(212, 175, 55, 0.16)',
    textHex: '#E6C25A',
    heightClass: 'sm:order-2 sm:-translate-y-3 sm:min-h-[195px]',
  },
  {
    rankLabel: '#2',
    titleAr: 'المركز الثاني',
    borderHex: '#CBD5E1',
    bgTint: 'rgba(203, 213, 225, 0.12)',
    textHex: '#E2E8F0',
    heightClass: 'sm:order-1 sm:min-h-[170px]',
  },
  {
    rankLabel: '#3',
    titleAr: 'المركز الثالث',
    borderHex: '#CD7F32',
    bgTint: 'rgba(205, 127, 50, 0.14)',
    textHex: '#F3B27A',
    heightClass: 'sm:order-3 sm:min-h-[162px]',
  },
];

export const MatchEndMvpOverlay: React.FC<MatchEndMvpOverlayProps> = ({
  visible,
  myTeam,
  capturePoints,
  scoreboard,
  blueScore,
  redScore,
  countdownSec,
  onStartNewRound,
  onReturnLobby,
}) => {
  if (!visible) return null;

  const result = resolveMatchWinner(capturePoints, scoreboard, {
    blueScore,
    redScore,
  });
  const top3 = getTopThreeMvp(scoreboard);

  const isDraw = result.winner === 'draw';
  const didWin = !isDraw && result.winner === myTeam;
  const headlineText = isDraw
    ? 'تعادل تكتيكي'
    : didWin
      ? 'انتصار'
      : 'هزيمة';
  const headlineColor = isDraw
    ? '#E6C25A'
    : didWin
      ? '#D4AF37'
      : '#EF4444';

  return (
    <div
      dir="rtl"
      data-testid="mp-match-end-mvp"
      style={{ backgroundColor: 'rgba(10, 12, 10, 0.80)' }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
    >
      <div
        style={{
          backgroundColor: 'rgba(26, 29, 24, 0.96)',
          borderColor: headlineColor,
        }}
        className="w-full max-w-3xl rounded-xl border-2 p-4 sm:p-6 text-[#F2F4F0] shadow-[0_24px_64px_rgba(0,0,0,0.92)] space-y-5"
      >
        {/* Result Banner */}
        <div className="text-center space-y-1.5 border-b border-[#4A5243] pb-4">
          <div className="flex items-center justify-center gap-2">
            <Trophy style={{ color: headlineColor }} className="w-7 h-7" />
            <h1
              data-testid="mvp-outcome-headline"
              style={{ color: headlineColor }}
              className="text-2xl sm:text-4xl font-black tracking-tight"
            >
              {headlineText}
            </h1>
          </div>

          <p className="text-xs sm:text-sm font-bold text-[#A8B0A0]">
            {result.winReason === 'domination'
              ? result.winner === 'blue'
                ? 'استحوذ الفريق الأزرق على النقاط الثلاث (A / B / C) لمدة 20 ثانية وحسم الفوز!'
                : 'استحوذ الفريق الأحمر على النقاط الثلاث (A / B / C) لمدة 20 ثانية وحسم الفوز!'
              : result.winReason === 'score_limit'
                ? `وصل ${result.winner === 'blue' ? 'الفريق الأزرق' : 'الفريق الأحمر'} إلى 500 نقطة وحسم المعركة!`
                : 'انتهى وقت الجولة — حُسمت النتيجة بأعلى مجموع نقاط وأداء قتالي'}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1 text-xs sm:text-sm font-extrabold tabular-nums">
            <span className="text-[#3B82F6]">
              الأزرق: {result.blueScore} نقطة ({result.bluePoints} سيطرة • {result.blueKills} قتل)
            </span>
            <span className="text-[#4A5243]">|</span>
            <span className="text-[#EF4444]">
              الأحمر: {result.redScore} نقطة ({result.redPoints} سيطرة • {result.redKills} قتل)
            </span>
          </div>

          <div className="pt-1 flex justify-center">
            <span
              data-testid="mvp-coin-reward-badge"
              style={{
                backgroundColor: didWin
                  ? 'rgba(212, 175, 55, 0.18)'
                  : 'rgba(148, 163, 184, 0.14)',
                borderColor: didWin ? '#D4AF37' : '#64748B',
                color: didWin ? '#FDE68A' : '#CBD5E1',
              }}
              className="px-3 py-1 rounded-md border text-xs font-extrabold tabular-nums"
            >
              مكافأة نهاية المعركة: +{didWin ? MATCH_WIN_COINS : MATCH_LOSS_COINS} عملة
            </span>
          </div>
        </div>

        {/* Top 3 MVP Podium */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-center gap-2 text-xs sm:text-sm font-extrabold text-[#E6C25A]">
            <Award className="w-4 h-4 text-[#D4AF37]" />
            <span>منصة تكريم أفضل 3 لاعبين (MVP)</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 items-end gap-3 pt-2">
            {top3.map((player, idx) => {
              const style = MEDAL_STYLES[idx] ?? MEDAL_STYLES[2];
              const teamColor = player.team === 'blue' ? '#3B82F6' : '#EF4444';
              return (
                <div
                  key={player.id}
                  data-testid={`mvp-card-${idx + 1}`}
                  style={{
                    backgroundColor: style.bgTint,
                    borderColor: style.borderHex,
                  }}
                  className={`rounded-lg border-2 p-3.5 flex flex-col justify-between gap-2 shadow-[0_10px_28px_rgba(0,0,0,0.65)] ${style.heightClass}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      style={{ color: style.textHex }}
                      className="text-lg font-black tabular-nums"
                    >
                      {style.rankLabel}
                    </span>
                    <Medal
                      style={{ color: style.borderHex }}
                      className="w-5 h-5 shrink-0"
                    />
                  </div>

                  <div>
                    <div
                      style={{ color: style.textHex }}
                      className="text-[11px] font-bold"
                    >
                      {style.titleAr}
                    </div>
                    <div className="text-sm sm:text-base font-black text-[#F2F4F0] truncate mt-0.5">
                      {player.name}
                    </div>
                    <div
                      style={{ color: teamColor }}
                      className="text-[11px] font-extrabold"
                    >
                      {player.team === 'blue' ? 'الفريق الأزرق' : 'الفريق الأحمر'}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1 pt-2 border-t border-[#4A5243]/70 text-center tabular-nums">
                    <div>
                      <div className="text-[10px] text-[#A8B0A0]">النقاط</div>
                      <div className="text-xs font-black text-[#E6C25A]">
                        {player.score}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#A8B0A0]">القتل</div>
                      <div className="text-xs font-black text-[#F2F4F0]">
                        {player.kills}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#A8B0A0]">الاستحواذ</div>
                      <div className="text-xs font-black text-[#F2F4F0]">
                        {player.captures}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Countdown + Actions */}
        <div className="pt-2 border-t border-[#4A5243] flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-xs sm:text-sm font-bold text-[#A8B0A0] tabular-nums">
            ستبدأ الجولة الجديدة تلقائياً خلال{' '}
            <span className="text-[#E6C25A] font-black">{countdownSec} ث</span>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              data-testid="mvp-new-round-btn"
              onClick={onStartNewRound}
              style={{
                background: 'linear-gradient(180deg, #C59B27 0%, #9E7A18 100%)',
                borderColor: '#D4AF37',
                color: '#FFFFFF',
              }}
              className="flex-1 sm:flex-initial px-5 py-2.5 rounded-md border text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 hover:brightness-110 cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
              <span>جولة جديدة الآن</span>
            </button>

            <button
              type="button"
              data-testid="mvp-return-lobby-btn"
              onClick={onReturnLobby}
              className="px-4 py-2.5 rounded-md bg-[#242821] border border-[#4A5243] text-xs sm:text-sm font-bold text-[#A8B0A0] hover:text-[#F2F4F0] cursor-pointer"
            >
              العودة للوبي
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
