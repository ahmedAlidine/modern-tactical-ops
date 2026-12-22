import React, { useMemo } from 'react';
import { Lock } from 'lucide-react';
import {
  CapturePointsMap,
  SpawnPointId,
  SyncedPlayerState,
  TeamId,
} from '../types/controls';
import {
  TACTICAL_MAP_NODES,
  getTacticalNodeLabel,
  worldToMapPercent,
  worldYawToMapDeg,
} from '../multiplayer/tacticalMap';
import { isSpawnPointAvailable } from '../multiplayer/roomLogic';
import { TacticalMapBlueprintSvg } from './TacticalMapBlueprintSvg';

interface TacticalMapCanvasProps {
  myTeam: TeamId;
  localPlayerId: string;
  capturePoints: CapturePointsMap;
  selectedSpawn: SpawnPointId;
  onSelectSpawn: (spawnId: SpawnPointId) => void;
  allPlayers: Record<string, SyncedPlayerState>;
}

export const TacticalMapCanvas: React.FC<TacticalMapCanvasProps> = ({
  myTeam,
  localPlayerId,
  capturePoints,
  selectedSpawn,
  onSelectSpawn,
  allPlayers,
}) => {
  // Strictly teammates only — never display enemy positions on deploy map
  const friendlyArrows = useMemo(() => {
    return Object.values(allPlayers)
      .filter((p) => {
        const team = p.team === 'red' ? 'red' : 'blue';
        return team === myTeam && (p.isDeployed ?? true) && p.hp > 0;
      })
      .map((p) => {
        const { u, v } = worldToMapPercent(p.x, p.z);
        const deg = worldYawToMapDeg(p.yaw);
        return {
          id: p.id,
          name: p.name,
          isLocal: p.id === localPlayerId,
          u,
          v,
          deg,
        };
      });
  }, [allPlayers, localPlayerId, myTeam]);

  const nodes = Object.values(TACTICAL_MAP_NODES);

  return (
    <div
      dir="ltr"
      data-testid="tactical-deploy-map"
      className="relative w-full h-full min-h-0 rounded-lg border border-[#4A5243] overflow-hidden bg-[#5d4c35] shadow-[inset_0_0_40px_rgba(0,0,0,0.65)] flex items-center justify-center"
    >
      {/* Aspect-locked inner frame so HTML % markers align pixel-for-pixel with the 1860×1160 SVG */}
      <div
        className="relative w-full max-h-full"
        style={{ aspectRatio: '1860 / 1160' }}
      >
        <TacticalMapBlueprintSvg idPrefix="deploy" />

        {/* Teammate-Only Directional Arrows */}
        {friendlyArrows.map((arrow) => {
          const teamHex = myTeam === 'blue' ? '#3B82F6' : '#EF4444';
          return (
            <div
              key={`ally_${arrow.id}`}
              data-testid="map-friendly-arrow"
              title={arrow.name}
              style={{
                left: `${arrow.u}%`,
                top: `${arrow.v}%`,
                transform: `translate(-50%, -50%) rotate(${arrow.deg}deg)`,
              }}
              className="pointer-events-none absolute z-10"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M12 2 L20 20 L12 16 L4 20 Z"
                  fill={arrow.isLocal ? '#D4AF37' : teamHex}
                  stroke="#F2F4F0"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          );
        })}

        {/* Interactive Base & Capture Point Markers */}
        {nodes.map((node) => {
          const { u, v } = worldToMapPercent(node.x, node.z);
          const available = isSpawnPointAvailable(node.id, myTeam, capturePoints);
          const isSelected = selectedSpawn === node.id;
          const dynamicLabel = getTacticalNodeLabel(node.id, myTeam);
          const placeLabelAbove = v > 78 || node.id === 'A';

          const cp = node.captureId ? capturePoints[node.captureId] : undefined;
          let markerColor = '#FFFFFF';
          if (node.kind === 'blue_base') markerColor = '#3B82F6';
          else if (node.kind === 'red_base') markerColor = '#EF4444';
          else if (cp?.owner === 'blue') markerColor = '#3B82F6';
          else if (cp?.owner === 'red') markerColor = '#EF4444';

          const statusSub =
            node.kind === 'capture'
              ? cp?.owner === 'neutral'
                ? cp.progress > 0
                  ? `جاري السيطرة (${Math.round(cp.progress)}%)`
                  : 'نقطة محايدة'
                : cp?.owner === myTeam
                  ? isSelected
                    ? 'نقطة الانتشار المحددة'
                    : 'تحت سيطرة فريقك'
                  : 'تحت سيطرة العدو (مقفل)'
              : node.kind === (myTeam === 'blue' ? 'blue_base' : 'red_base')
                ? isSelected
                  ? 'نقطة الانتشار المحددة'
                  : 'القاعدة الرئيسية'
                : 'مقفل (قاعدة الخصم)';

          return (
            <button
              key={node.id}
              type="button"
              data-testid={`map-node-${node.id}`}
              disabled={!available}
              onClick={() => available && onSelectSpawn(node.id)}
              style={{ left: `${u}%`, top: `${v}%` }}
              className={`absolute z-20 -translate-x-1/2 -translate-y-1/2 group flex items-center ${
                placeLabelAbove ? 'flex-col-reverse' : 'flex-col'
              } ${available ? 'cursor-pointer' : 'cursor-not-allowed'}`}
            >
              {/* Outer Selection Crosshair Ring */}
              <div className="relative flex items-center justify-center">
                {isSelected && (
                  <span
                    style={{ borderColor: markerColor }}
                    className="absolute w-12 h-12 sm:w-14 sm:h-14 rounded-full border-2 animate-pulse shadow-[0_0_22px_rgba(212,175,55,0.65)]"
                  />
                )}

                <div
                  style={{
                    backgroundColor: 'rgba(26, 29, 24, 0.92)',
                    borderColor: markerColor,
                    boxShadow: isSelected ? `0 0 18px ${markerColor}` : '0 4px 12px rgba(0,0,0,0.8)',
                  }}
                  className="w-8 h-8 sm:w-10 sm:h-10 rounded-full border-2 flex items-center justify-center relative"
                >
                  {node.kind === 'capture' && cp && cp.progress > 0 && cp.progress < 100 && (
                    <svg
                      viewBox="0 0 36 36"
                      className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
                      aria-hidden="true"
                    >
                      <circle
                        cx="18"
                        cy="18"
                        r="16"
                        fill="none"
                        stroke={cp.capturingTeam === 'red' ? '#EF4444' : '#3B82F6'}
                        strokeWidth="3"
                        strokeDasharray={`${Math.round(cp.progress)}, 100`}
                      />
                    </svg>
                  )}

                  {!available && node.kind !== 'capture' ? (
                    <Lock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#F87171]" />
                  ) : !available && cp?.owner !== 'neutral' ? (
                    <Lock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#F87171]" />
                  ) : (
                    <span
                      style={{ color: markerColor }}
                      className="text-xs sm:text-sm font-black tracking-tight"
                    >
                      {node.code}
                    </span>
                  )}
                </div>
              </div>

              {/* Label Tag */}
              <div
                dir="rtl"
                style={{
                  backgroundColor: isSelected ? 'rgba(26, 29, 24, 0.96)' : 'rgba(26, 29, 24, 0.88)',
                  borderColor: isSelected ? '#D4AF37' : markerColor,
                }}
                className={`${
                  placeLabelAbove ? 'mb-1' : 'mt-1'
                } px-1.5 sm:px-2 py-0.5 rounded border text-center whitespace-nowrap shadow-[0_3px_10px_rgba(0,0,0,0.85)]`}
              >
                <div className="text-[10px] sm:text-[11px] font-extrabold text-[#F2F4F0] leading-tight">
                  {dynamicLabel.labelAr}
                </div>
                <div
                  className="text-[9px] font-bold leading-tight"
                  style={{
                    color: available ? '#E6C25A' : cp?.owner === 'neutral' ? '#FFFFFF' : '#F87171',
                  }}
                >
                  {statusSub}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Side Orientation Stamps */}
      <div className="pointer-events-none absolute top-2 left-2.5 px-2 py-0.5 rounded bg-[#1A1D18]/80 border border-[#3B82F6]/70 text-[10px] font-bold text-blue-200">
        غرب · معسكر القوات النظامية
      </div>
      <div className="pointer-events-none absolute top-2 right-16 px-2 py-0.5 rounded bg-[#1A1D18]/80 border border-[#EF4444]/70 text-[10px] font-bold text-red-200">
        شرق · معسكر المتمردين
      </div>

      {/* Compass Rose top-right */}
      <div className="pointer-events-none absolute top-2.5 right-2.5 w-11 h-11 rounded-full bg-[#1A1D18]/75 border border-[#4A5243] flex items-center justify-center text-[10px] font-extrabold text-[#E6C25A]">
        <span className="absolute -top-0.5">N</span>
        <span className="absolute -bottom-0.5 text-[#A8B0A0] text-[8px]">S</span>
        <span className="absolute left-1 text-[#A8B0A0] text-[8px]">W</span>
        <span className="absolute right-1 text-[#A8B0A0] text-[8px]">E</span>
        <div className="w-4 h-4 rotate-45 border border-[#D4AF37]/70" />
      </div>
    </div>
  );
};
