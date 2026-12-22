import React, { useMemo } from 'react';
import {
  TACTICAL_AIRFIELD,
  TACTICAL_GRAND_CITY,
  TACTICAL_REBEL_CAMP,
  TACTICAL_REGULAR_CAMP,
  TACTICAL_ROUNDABOUT,
  TACTICAL_WORLD_HEIGHT,
  TACTICAL_WORLD_WIDTH,
  getTacticalCurvedRoadZ,
  toTacticalSvgX,
  toTacticalSvgZ,
} from '../multiplayer/tacticalMap';

interface TacticalMapBlueprintSvgProps {
  idPrefix: string;
  variant?: 'opaque' | 'transparent';
}

function buildPolylinePath(pts: ReadonlyArray<[number, number]>, offsetX = 0, offsetZ = 0): string {
  if (pts.length === 0) return '';
  return pts
    .map(([px, pz], i) => {
      const sx = toTacticalSvgX(px + offsetX);
      const sz = toTacticalSvgZ(pz + offsetZ);
      return `${i === 0 ? 'M' : 'L'} ${sx.toFixed(1)},${sz.toFixed(1)}`;
    })
    .join(' ');
}

function buildSmoothCurvePath(pts: ReadonlyArray<[number, number]>, offsetX = 0, offsetZ = 0): string {
  if (pts.length < 2) return '';
  const mapped = pts.map(([px, pz]) => [toTacticalSvgX(px + offsetX), toTacticalSvgZ(pz + offsetZ)] as const);
  let d = `M ${mapped[0][0].toFixed(1)},${mapped[0][1].toFixed(1)}`;
  for (let i = 1; i < mapped.length - 1; i++) {
    const cx = mapped[i][0];
    const cz = mapped[i][1];
    const nx = (cx + mapped[i + 1][0]) * 0.5;
    const nz = (cz + mapped[i + 1][1]) * 0.5;
    d += ` Q ${cx.toFixed(1)},${cz.toFixed(1)} ${nx.toFixed(1)},${nz.toFixed(1)}`;
  }
  const last = mapped[mapped.length - 1];
  d += ` L ${last[0].toFixed(1)},${last[1].toFixed(1)}`;
  return d;
}

/**
 * Shared 1:1 West-to-East Master Blueprint SVG (viewBox 0 0 1860 1160):
 * - Left (-X): External Airfield + 250m×250m Regular Forces Camp
 * - Center-West: Curved S-Highway + Palm Entry Roundabout
 * - Center: Tilted Grand City ("المدينة الكبيرة") + Radial Highways + 4 Oasis Parks
 * - Right (+X): East Y-Split Highway + Fortified Rebel Camp ("معسكر المتمردين")
 */
export const TacticalMapBlueprintSvg: React.FC<TacticalMapBlueprintSvgProps> = React.memo(
  ({ idPrefix, variant = 'opaque' }) => {
    const isTransparent = variant === 'transparent';

    const curvedRoadD = useMemo(() => {
      const startX = TACTICAL_REGULAR_CAMP.maxX;
      const endX = TACTICAL_ROUNDABOUT.x - (TACTICAL_ROUNDABOUT.outerRadius - 2.5);
      const pts: Array<[number, number]> = [];
      for (let wx = startX; wx <= endX; wx += 6) {
        pts.push([wx, getTacticalCurvedRoadZ(wx)]);
      }
      pts.push([endX, getTacticalCurvedRoadZ(endX)]);
      return buildPolylinePath(pts);
    }, []);

    const roundaboutConnectorD = useMemo(() => {
      const x0 = TACTICAL_ROUNDABOUT.x + TACTICAL_ROUNDABOUT.outerRadius - 3.5;
      const x1 = 154;
      const pts: Array<[number, number]> = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        const s = t * t * (3 - 2 * t);
        pts.push([x0 + (x1 - x0) * t, TACTICAL_ROUNDABOUT.z * (1 - s)]);
      }
      return buildPolylinePath(pts);
    }, []);

    const cityBlockRects = useMemo(() => {
      const rects: Array<{ x: number; y: number; w: number; d: number; key: string }> = [];
      const us = TACTICAL_GRAND_CITY.avU;
      const vs = TACTICAL_GRAND_CITY.avV;
      const cosT = Math.cos(TACTICAL_GRAND_CITY.tiltRad);
      const sinT = Math.sin(TACTICAL_GRAND_CITY.tiltRad);
      for (let i = 0; i < us.length - 1; i++) {
        for (let j = 0; j < vs.length - 1; j++) {
          const u0 = us[i] + 10;
          const u1 = us[i + 1] - 10;
          const v0 = vs[j] + 10;
          const v1 = vs[j + 1] - 10;
          const cu = (u0 + u1) * 0.5;
          const cv = (v0 + v1) * 0.5;
          const w = u1 - u0;
          const d = v1 - v0;
          if (w < 16 || d < 16) continue;

          // Skip blocks occupied by parks, civic dome, central plaza, or east industrial zone
          const hitsPark = TACTICAL_GRAND_CITY.parks.some(
            (pk) => Math.abs(cu - pk.u) < pk.w * 0.5 + 4 && Math.abs(cv - pk.v) < pk.d * 0.5 + 4
          );
          const hitsCivic =
            Math.abs(cu - TACTICAL_GRAND_CITY.civicLandmark.u) < TACTICAL_GRAND_CITY.civicLandmark.w * 0.5 + 4 &&
            Math.abs(cv - TACTICAL_GRAND_CITY.civicLandmark.v) < TACTICAL_GRAND_CITY.civicLandmark.d * 0.5 + 4;
          const hitsIndustrial = cu > 192;
          const wx = TACTICAL_GRAND_CITY.centerX + cu * cosT + cv * sinT;
          const wz = -cu * sinT + cv * cosT;
          const hitsPlaza = Math.hypot(wx - TACTICAL_GRAND_CITY.centerX, wz) < 42;
          const hitsEntry = wx < 165 || wx > 820;
          if (hitsPark || hitsCivic || hitsIndustrial || hitsPlaza || hitsEntry) continue;

          rects.push({ x: u0, y: v0, w, d, key: `cb_${i}_${j}` });
        }
      }
      return rects;
    }, []);

    const rebelPolyPoints = useMemo(() => {
      const { minX, maxX, minZ, maxZ, chamfer: ch } = TACTICAL_REBEL_CAMP;
      const pts: Array<[number, number]> = [
        [minX + ch, minZ],
        [maxX - ch, minZ],
        [maxX, minZ + ch],
        [maxX, maxZ - ch],
        [maxX - ch, maxZ],
        [minX + ch, maxZ],
        [minX, maxZ - ch],
        [minX, minZ + ch],
      ];
      return pts.map(([x, z]) => `${toTacticalSvgX(x)},${toTacticalSvgZ(z)}`).join(' ');
    }, []);

    const gradId = `${idPrefix}-desert-grad`;
    const gridId = `${idPrefix}-tac-grid`;
    const asphaltFill = isTransparent ? 'rgba(100, 116, 139, 0.42)' : '#55514B';
    const roadEdge = isTransparent ? 'rgba(148, 163, 184, 0.25)' : '#8D7D63';
    const dirtColor = isTransparent ? 'rgba(202, 168, 112, 0.34)' : '#B89B71';
    const stripeColor = isTransparent ? 'rgba(250, 204, 21, 0.5)' : '#D5B254';
    const blockFill = isTransparent ? 'rgba(226, 232, 240, 0.32)' : '#C4AF90';
    const blockStroke = isTransparent ? 'rgba(226, 232, 240, 0.55)' : '#7D6A50';
    const parkFill = isTransparent ? 'rgba(34, 197, 94, 0.36)' : '#5C7C46';

    const cxSvg = toTacticalSvgX(TACTICAL_GRAND_CITY.centerX);
    const czSvg = toTacticalSvgZ(TACTICAL_GRAND_CITY.centerZ);

    return (
      <svg
        viewBox={`0 0 ${TACTICAL_WORLD_WIDTH} ${TACTICAL_WORLD_HEIGHT}`}
        preserveAspectRatio="xMidYMid meet"
        className="w-full h-full block"
        aria-hidden="true"
      >
        <defs>
          {!isTransparent && (
            <radialGradient id={gradId} cx="50%" cy="50%" r="72%">
              <stop offset="0%" stopColor="#B89F7A" />
              <stop offset="55%" stopColor="#9D835F" />
              <stop offset="100%" stopColor="#705B3E" />
            </radialGradient>
          )}
          <pattern id={gridId} width="186" height="193.33" patternUnits="userSpaceOnUse">
            <path
              d="M 186 0 L 0 0 0 193.33"
              fill="none"
              stroke={isTransparent ? 'rgba(148,163,184,0.14)' : 'rgba(242,244,240,0.11)'}
              strokeWidth="1.4"
            />
          </pattern>
        </defs>

        {/* Desert Terrain Base */}
        {!isTransparent && (
          <rect
            x="0"
            y="0"
            width={TACTICAL_WORLD_WIDTH}
            height={TACTICAL_WORLD_HEIGHT}
            fill={`url(#${gradId})`}
          />
        )}

        {/* Desert Dirt Flank Loops (Grand City outer loops + Rebel Camp flank tracks) */}
        {TACTICAL_GRAND_CITY.dirtLoops.map((pts, idx) => (
          <path
            key={`dl_${idx}`}
            d={buildSmoothCurvePath(pts, TACTICAL_GRAND_CITY.centerX, TACTICAL_GRAND_CITY.centerZ)}
            fill="none"
            stroke={dirtColor}
            strokeWidth="8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        <path
          d={buildSmoothCurvePath([
            [TACTICAL_REBEL_CAMP.minX - 24, -26],
            [TACTICAL_REBEL_CAMP.minX - 10, -90],
            [TACTICAL_REBEL_CAMP.minX + 32, -104],
            [TACTICAL_REBEL_CAMP.maxX - 32, -104],
            [TACTICAL_REBEL_CAMP.maxX + 12, -88],
            [TACTICAL_REBEL_CAMP.maxX + 20, 0],
            [TACTICAL_REBEL_CAMP.maxX + 12, 88],
            [TACTICAL_REBEL_CAMP.maxX - 30, 104],
            [TACTICAL_REBEL_CAMP.minX + 32, 104],
            [TACTICAL_REBEL_CAMP.minX - 10, 90],
            [TACTICAL_REBEL_CAMP.minX - 24, 26],
          ])}
          fill="none"
          stroke={dirtColor}
          strokeWidth="7.5"
          strokeLinecap="round"
        />

        {/* Radiating Outer Highways from Grand City (NW, SE, NE, East Connector) */}
        {TACTICAL_GRAND_CITY.outerHighways.map((pts, idx) => {
          const d = buildSmoothCurvePath(
            pts,
            TACTICAL_GRAND_CITY.centerX,
            TACTICAL_GRAND_CITY.centerZ
          );
          return (
            <React.Fragment key={`ohw_${idx}`}>
              <path d={d} fill="none" stroke={roadEdge} strokeWidth="20" strokeLinecap="round" />
              <path d={d} fill="none" stroke={asphaltFill} strokeWidth="14" strokeLinecap="round" />
            </React.Fragment>
          );
        })}

        {/* East Y-Split Highway to Rebel Camp */}
        <path
          d={buildPolylinePath([
            [934, 0],
            [TACTICAL_REBEL_CAMP.minX - 18, 0],
          ])}
          fill="none"
          stroke={roadEdge}
          strokeWidth="22"
        />
        <path
          d={buildPolylinePath([
            [934, 0],
            [TACTICAL_REBEL_CAMP.minX - 18, 0],
          ])}
          fill="none"
          stroke={asphaltFill}
          strokeWidth="16"
        />
        <path
          d={buildPolylinePath([[970, -4], [TACTICAL_REBEL_CAMP.minX - 24, -26]])}
          fill="none"
          stroke={asphaltFill}
          strokeWidth="10.5"
          strokeLinecap="round"
        />
        <path
          d={buildPolylinePath([[970, 4], [TACTICAL_REBEL_CAMP.minX - 24, 26]])}
          fill="none"
          stroke={asphaltFill}
          strokeWidth="10.5"
          strokeLinecap="round"
        />
        <circle
          cx={toTacticalSvgX(TACTICAL_REBEL_CAMP.minX - 22)}
          cy={toTacticalSvgZ(0)}
          r="21"
          fill={dirtColor}
        />

        {/* Grand City Tilted Grid Group (exact SVG rotation matching Three.js +0.44 rad) */}
        <g transform={`translate(${cxSvg}, ${czSvg}) rotate(${TACTICAL_GRAND_CITY.tiltSvgDeg.toFixed(2)})`}>
          {/* Soft urban ground pad */}
          <rect
            x="-315"
            y="-295"
            width="630"
            height="585"
            rx="16"
            fill={isTransparent ? 'rgba(148, 130, 100, 0.14)' : 'rgba(162, 138, 104, 0.55)'}
          />

          {/* Tilted Streets Grid */}
          {TACTICAL_GRAND_CITY.avU.map((au) => {
            const isMain = au === -285 || au === 0 || au === 192;
            const w = au === -285 ? 18 : isMain ? 14 : 11;
            return (
              <rect
                key={`gu_${au}`}
                x={au - w * 0.5}
                y="-286"
                width={w}
                height="572"
                fill={asphaltFill}
              />
            );
          })}
          {TACTICAL_GRAND_CITY.avV.map((av) => {
            const isMain = av === -80 || av === 14;
            const w = isMain ? 14 : 11;
            return (
              <rect
                key={`gv_${av}`}
                x="-295"
                y={av - w * 0.5}
                width="590"
                height={w}
                fill={asphaltFill}
              />
            );
          })}

          {/* Palm Dots flanking the West Bounding Boulevard */}
          {[-250, -210, -170, -130, -90, -50, 50, 90, 130, 170, 210, 248].map((pz) => (
            <React.Fragment key={`bp_${pz}`}>
              <circle cx="-300" cy={pz} r="5" fill={parkFill} />
              <circle cx="-270" cy={pz} r="5" fill={parkFill} />
            </React.Fragment>
          ))}

          {/* Residential Sandstone Blocks */}
          {cityBlockRects.map((r) => (
            <rect
              key={r.key}
              x={r.x}
              y={r.y}
              width={r.w}
              height={r.d}
              rx="2"
              fill={blockFill}
              stroke={blockStroke}
              strokeWidth="1.2"
            />
          ))}

          {/* 4 Signature Green Oasis Parks */}
          {TACTICAL_GRAND_CITY.parks.map((pk, idx) => (
            <g key={`pk_${idx}`}>
              <rect
                x={pk.u - pk.w * 0.5}
                y={pk.v - pk.d * 0.5}
                width={pk.w}
                height={pk.d}
                rx="4"
                fill={parkFill}
                stroke={isTransparent ? 'rgba(134, 239, 172, 0.55)' : '#405B2E'}
                strokeWidth="1.6"
              />
              <line
                x1={pk.u - pk.w * 0.5 + 3}
                y1={pk.v}
                x2={pk.u + pk.w * 0.5 - 3}
                y2={pk.v}
                stroke={isTransparent ? 'rgba(226, 232, 240, 0.45)' : '#CBB898'}
                strokeWidth="3.5"
              />
              <line
                x1={pk.u}
                y1={pk.v - pk.d * 0.5 + 3}
                x2={pk.u}
                y2={pk.v + pk.d * 0.5 - 3}
                stroke={isTransparent ? 'rgba(226, 232, 240, 0.45)' : '#CBB898'}
                strokeWidth="3.5"
              />
              {pk.fountain && (
                <>
                  <circle cx={pk.u} cy={pk.v} r="11" fill={isTransparent ? 'rgba(226,232,240,0.45)' : '#CBB898'} />
                  <circle cx={pk.u} cy={pk.v} r="6.5" fill={isTransparent ? 'rgba(56,189,248,0.65)' : '#3980A0'} />
                </>
              )}
            </g>
          ))}

          {/* Domed Civic Landmark */}
          <g>
            <rect
              x={TACTICAL_GRAND_CITY.civicLandmark.u - TACTICAL_GRAND_CITY.civicLandmark.w * 0.5}
              y={TACTICAL_GRAND_CITY.civicLandmark.v - TACTICAL_GRAND_CITY.civicLandmark.d * 0.5}
              width={TACTICAL_GRAND_CITY.civicLandmark.w}
              height={TACTICAL_GRAND_CITY.civicLandmark.d}
              rx="3"
              fill={isTransparent ? 'rgba(226, 232, 240, 0.58)' : '#DED3C0'}
              stroke={blockStroke}
              strokeWidth="1.6"
            />
            <circle
              cx={TACTICAL_GRAND_CITY.civicLandmark.u}
              cy={TACTICAL_GRAND_CITY.civicLandmark.v}
              r="11"
              fill={isTransparent ? 'rgba(255, 255, 255, 0.72)' : '#EFE7D8'}
              stroke={blockStroke}
              strokeWidth="1.4"
            />
          </g>

          {/* East Industrial District Warehouses & Water Tower */}
          {TACTICAL_GRAND_CITY.warehouses.map((wh, idx) => (
            <rect
              key={`wh_${idx}`}
              x={wh.u - wh.w * 0.5}
              y={wh.v - wh.d * 0.5}
              width={wh.w}
              height={wh.d}
              fill={isTransparent ? 'rgba(148, 163, 184, 0.52)' : '#6D7A83'}
              stroke={isTransparent ? 'rgba(255, 255, 255, 0.5)' : '#3E474E'}
              strokeWidth="1.4"
            />
          ))}
          <circle
            cx={TACTICAL_GRAND_CITY.waterTower.u}
            cy={TACTICAL_GRAND_CITY.waterTower.v}
            r={TACTICAL_GRAND_CITY.waterTower.r}
            fill={isTransparent ? 'rgba(226, 232, 240, 0.75)' : '#D6CFC0'}
            stroke="#3E474E"
            strokeWidth="1.5"
          />
        </g>

        {/* Grand Central East-West Spine Highway (Z = 0) & Central Tactical Plaza B */}
        <rect
          x={toTacticalSvgX(118)}
          y={toTacticalSvgZ(-11)}
          width="816"
          height="22"
          fill={roadEdge}
        />
        <rect
          x={toTacticalSvgX(118)}
          y={toTacticalSvgZ(-9)}
          width="816"
          height="18"
          fill={asphaltFill}
        />
        <line
          x1={toTacticalSvgX(126)}
          y1={toTacticalSvgZ(0)}
          x2={toTacticalSvgX(930)}
          y2={toTacticalSvgZ(0)}
          stroke={stripeColor}
          strokeWidth="1.5"
          strokeDasharray="12 10"
        />
        <circle
          cx={toTacticalSvgX(TACTICAL_GRAND_CITY.centerX)}
          cy={toTacticalSvgZ(TACTICAL_GRAND_CITY.centerZ)}
          r={TACTICAL_GRAND_CITY.centralPlazaRadius + 4}
          fill={roadEdge}
        />
        <circle
          cx={toTacticalSvgX(TACTICAL_GRAND_CITY.centerX)}
          cy={toTacticalSvgZ(TACTICAL_GRAND_CITY.centerZ)}
          r={TACTICAL_GRAND_CITY.centralPlazaRadius}
          fill={asphaltFill}
        />

        {/* Curved Desert Highway & Palm-Lined Entry Roundabout */}
        <path d={curvedRoadD} fill="none" stroke={roadEdge} strokeWidth="19" strokeLinecap="round" />
        <path d={curvedRoadD} fill="none" stroke={asphaltFill} strokeWidth="13" strokeLinecap="round" />
        <path
          d={curvedRoadD}
          fill="none"
          stroke={stripeColor}
          strokeWidth="1.3"
          strokeDasharray="9 8"
        />
        <path d={roundaboutConnectorD} fill="none" stroke={asphaltFill} strokeWidth="15" strokeLinecap="round" />
        <circle
          cx={toTacticalSvgX(TACTICAL_ROUNDABOUT.x)}
          cy={toTacticalSvgZ(TACTICAL_ROUNDABOUT.z)}
          r={TACTICAL_ROUNDABOUT.outerRadius + 2}
          fill={roadEdge}
        />
        <circle
          cx={toTacticalSvgX(TACTICAL_ROUNDABOUT.x)}
          cy={toTacticalSvgZ(TACTICAL_ROUNDABOUT.z)}
          r={TACTICAL_ROUNDABOUT.outerRadius}
          fill={asphaltFill}
        />
        <circle
          cx={toTacticalSvgX(TACTICAL_ROUNDABOUT.x)}
          cy={toTacticalSvgZ(TACTICAL_ROUNDABOUT.z)}
          r={TACTICAL_ROUNDABOUT.innerRadius}
          fill={parkFill}
          stroke={isTransparent ? 'rgba(226, 232, 240, 0.7)' : '#CFC6B6'}
          strokeWidth="1.6"
        />

        {/* LEFT (-X): Unified 450m × 320m Regular Army Base (image_e4381605_7e16860e.jpg) */}
        <g>
          {/* Single Reinforced Security Perimeter */}
          <rect
            x={toTacticalSvgX(TACTICAL_REGULAR_CAMP.minX)}
            y={toTacticalSvgZ(TACTICAL_REGULAR_CAMP.minZ)}
            width={TACTICAL_REGULAR_CAMP.maxX - TACTICAL_REGULAR_CAMP.minX}
            height={TACTICAL_REGULAR_CAMP.maxZ - TACTICAL_REGULAR_CAMP.minZ}
            fill={isTransparent ? 'rgba(30, 58, 138, 0.28)' : '#444E49'}
            stroke="#3B82F6"
            strokeWidth="3.4"
            rx="4"
          />
          {/* 4 Corner Watchtowers */}
          {[
            [TACTICAL_REGULAR_CAMP.minX, TACTICAL_REGULAR_CAMP.minZ],
            [TACTICAL_REGULAR_CAMP.maxX, TACTICAL_REGULAR_CAMP.minZ],
            [TACTICAL_REGULAR_CAMP.maxX, TACTICAL_REGULAR_CAMP.maxZ],
            [TACTICAL_REGULAR_CAMP.minX, TACTICAL_REGULAR_CAMP.maxZ],
          ].map(([wx, wz], i) => (
            <rect
              key={`wt_${i}`}
              x={toTacticalSvgX(wx) - 5}
              y={toTacticalSvgZ(wz) - 5}
              width="10"
              height="10"
              fill={isTransparent ? '#60A5FA' : '#7D877E'}
              stroke="#1E293B"
              strokeWidth="1.2"
            />
          ))}

          {/* Runway 01/19 inside West wall */}
          <rect
            x={toTacticalSvgX(TACTICAL_AIRFIELD.runwayCenterX - TACTICAL_AIRFIELD.runwayHalfWidth)}
            y={toTacticalSvgZ(-TACTICAL_AIRFIELD.runwayHalfLength)}
            width={TACTICAL_AIRFIELD.runwayHalfWidth * 2}
            height={TACTICAL_AIRFIELD.runwayHalfLength * 2}
            fill={isTransparent ? 'rgba(30, 41, 59, 0.65)' : '#2D302E'}
            stroke={isTransparent ? 'rgba(148, 163, 184, 0.65)' : '#7D7B74'}
            strokeWidth="1.6"
          />
          <line
            x1={toTacticalSvgX(TACTICAL_AIRFIELD.runwayCenterX)}
            y1={toTacticalSvgZ(-TACTICAL_AIRFIELD.runwayHalfLength + 18)}
            x2={toTacticalSvgX(TACTICAL_AIRFIELD.runwayCenterX)}
            y2={toTacticalSvgZ(TACTICAL_AIRFIELD.runwayHalfLength - 18)}
            stroke={stripeColor}
            strokeWidth="1.8"
            strokeDasharray="14 12"
          />
          {/* 3 Taxiway Connectors into Central Apron */}
          {TACTICAL_AIRFIELD.connectorZ.map((cz) => (
            <rect
              key={`conn_${cz}`}
              x={toTacticalSvgX(TACTICAL_AIRFIELD.runwayCenterX + TACTICAL_AIRFIELD.runwayHalfWidth)}
              y={toTacticalSvgZ(cz - 9)}
              width={
                TACTICAL_AIRFIELD.apronMinX + 4 -
                (TACTICAL_AIRFIELD.runwayCenterX + TACTICAL_AIRFIELD.runwayHalfWidth)
              }
              height="18"
              fill={asphaltFill}
            />
          ))}

          {/* Central Rounded 2×3 Aviation & Vehicle Apron */}
          <rect
            x={toTacticalSvgX(TACTICAL_AIRFIELD.apronMinX)}
            y={toTacticalSvgZ(TACTICAL_AIRFIELD.apronMinZ)}
            width={TACTICAL_AIRFIELD.apronMaxX - TACTICAL_AIRFIELD.apronMinX}
            height={TACTICAL_AIRFIELD.apronMaxZ - TACTICAL_AIRFIELD.apronMinZ}
            rx="16"
            fill={isTransparent ? 'rgba(71, 85, 105, 0.42)' : '#8E887B'}
            stroke={isTransparent ? 'rgba(203, 213, 225, 0.45)' : '#5C5852'}
            strokeWidth="1.4"
          />
          {TACTICAL_REGULAR_CAMP.apronBays.map((bay, i) => (
            <rect
              key={`bay_${i}`}
              x={toTacticalSvgX(bay.cx - bay.w * 0.5)}
              y={toTacticalSvgZ(bay.cz - bay.d * 0.5)}
              width={bay.w}
              height={bay.d}
              rx="8"
              fill={isTransparent ? 'rgba(148, 163, 184, 0.25)' : '#B0A99A'}
              stroke={isTransparent ? 'rgba(226, 232, 240, 0.35)' : '#7D776A'}
              strokeWidth="1"
            />
          ))}

          {/* Helipad Circles: 2× Black Hawk & 2× Osprey */}
          {[...TACTICAL_REGULAR_CAMP.blackhawkPads, ...TACTICAL_REGULAR_CAMP.ospreyPads].map((hp, i) => (
            <circle
              key={`hp_${i}`}
              cx={toTacticalSvgX(hp.x)}
              cy={toTacticalSvgZ(hp.z)}
              r={hp.r}
              fill={isTransparent ? 'rgba(51, 65, 85, 0.55)' : '#383C3A'}
              stroke={isTransparent ? 'rgba(250, 204, 21, 0.7)' : '#D4AF37'}
              strokeWidth="1.5"
            />
          ))}

          {/* East Gate Road & N-S Support Road */}
          <rect
            x={toTacticalSvgX(TACTICAL_AIRFIELD.apronMaxX - 4)}
            y={toTacticalSvgZ(-TACTICAL_REGULAR_CAMP.ewRoadWidth * 0.5)}
            width={TACTICAL_REGULAR_CAMP.maxX - (TACTICAL_AIRFIELD.apronMaxX - 4)}
            height={TACTICAL_REGULAR_CAMP.ewRoadWidth}
            fill={asphaltFill}
          />
          <rect
            x={toTacticalSvgX(TACTICAL_REGULAR_CAMP.nsRoadX - TACTICAL_REGULAR_CAMP.nsRoadWidth * 0.5)}
            y={toTacticalSvgZ(TACTICAL_REGULAR_CAMP.minZ + 18)}
            width={TACTICAL_REGULAR_CAMP.nsRoadWidth}
            height={TACTICAL_REGULAR_CAMP.maxZ - TACTICAL_REGULAR_CAMP.minZ - 36}
            fill={asphaltFill}
          />

          {/* North Row: ATC Complex + 2 Large South-Facing Arched Hangars */}
          <rect
            x={toTacticalSvgX(TACTICAL_REGULAR_CAMP.atcComplex.cx - TACTICAL_REGULAR_CAMP.atcComplex.w * 0.5)}
            y={toTacticalSvgZ(TACTICAL_REGULAR_CAMP.atcComplex.cz - TACTICAL_REGULAR_CAMP.atcComplex.d * 0.5)}
            width={TACTICAL_REGULAR_CAMP.atcComplex.w}
            height={TACTICAL_REGULAR_CAMP.atcComplex.d}
            fill={isTransparent ? 'rgba(148, 163, 184, 0.5)' : '#A4A39B'}
            stroke="#3B423D"
            strokeWidth="1.4"
          />
          {TACTICAL_AIRFIELD.hangars.map((h, i) => (
            <rect
              key={`hg_${i}`}
              x={toTacticalSvgX(h.cx - h.w * 0.5)}
              y={toTacticalSvgZ(h.cz - h.d * 0.5)}
              width={h.w}
              height={h.d}
              rx="2"
              fill={isTransparent ? 'rgba(96, 165, 250, 0.5)' : '#8E979B'}
              stroke="#3B423D"
              strokeWidth="1.5"
            />
          ))}

          {/* East Support: Warehouse & HMMWV Motor Pool */}
          <rect
            x={toTacticalSvgX(TACTICAL_REGULAR_CAMP.eastWarehouse.cx - TACTICAL_REGULAR_CAMP.eastWarehouse.w * 0.5)}
            y={toTacticalSvgZ(TACTICAL_REGULAR_CAMP.eastWarehouse.cz - TACTICAL_REGULAR_CAMP.eastWarehouse.d * 0.5)}
            width={TACTICAL_REGULAR_CAMP.eastWarehouse.w}
            height={TACTICAL_REGULAR_CAMP.eastWarehouse.d}
            fill={isTransparent ? 'rgba(148, 163, 184, 0.45)' : '#7D878E'}
            stroke="#3B423D"
            strokeWidth="1.2"
          />
          <rect
            x={toTacticalSvgX(TACTICAL_REGULAR_CAMP.humveePool.cx - TACTICAL_REGULAR_CAMP.humveePool.w * 0.5)}
            y={toTacticalSvgZ(TACTICAL_REGULAR_CAMP.humveePool.cz - TACTICAL_REGULAR_CAMP.humveePool.d * 0.5)}
            width={TACTICAL_REGULAR_CAMP.humveePool.w}
            height={TACTICAL_REGULAR_CAMP.humveePool.d}
            fill={isTransparent ? 'rgba(148, 163, 184, 0.35)' : '#A6A092'}
            stroke="#6C675B"
            strokeWidth="1.2"
          />

          {/* South Row: 3× Barracks Tents + Support Ops + Fuel Depot + Ammo Bunker */}
          {TACTICAL_REGULAR_CAMP.barracksTents.map((t, i) => (
            <rect
              key={`bt_${i}`}
              x={toTacticalSvgX(t.cx - t.w * 0.5)}
              y={toTacticalSvgZ(t.cz - t.d * 0.5)}
              width={t.w}
              height={t.d}
              fill={isTransparent ? 'rgba(101, 163, 13, 0.45)' : '#5B634A'}
              stroke="#363B2C"
              strokeWidth="1.2"
            />
          ))}
          {[
            { ...TACTICAL_REGULAR_CAMP.southOps, f: '#C2B7A3' },
            { ...TACTICAL_REGULAR_CAMP.fuelDepot, f: '#9CA6A9' },
            { ...TACTICAL_REGULAR_CAMP.ammoBunker, f: '#7E7D78' },
          ].map((b, i) => (
            <rect
              key={`sb_${i}`}
              x={toTacticalSvgX(b.cx - b.w * 0.5)}
              y={toTacticalSvgZ(b.cz - b.d * 0.5)}
              width={b.w}
              height={b.d}
              fill={isTransparent ? 'rgba(226, 232, 240, 0.5)' : b.f}
              stroke="#3B423D"
              strokeWidth="1.2"
            />
          ))}
        </g>

        {/* RIGHT (+X): Chamfered, Bermed Rebel Camp ("معسكر المتمردين") */}
        <g>
          <polygon
            points={rebelPolyPoints}
            fill={isTransparent ? 'rgba(127, 29, 29, 0.30)' : '#8E7350'}
            stroke="#EF4444"
            strokeWidth="3.6"
          />
          <polygon
            points={rebelPolyPoints}
            fill="none"
            stroke={isTransparent ? 'rgba(252, 165, 165, 0.5)' : '#B9986E'}
            strokeWidth="1.4"
            strokeDasharray="6 4"
          />
          {/* Rebel Camp Warehouse (blue-grey corrugated metal landmark) */}
          <rect
            x={toTacticalSvgX(TACTICAL_REBEL_CAMP.warehouse.cx - TACTICAL_REBEL_CAMP.warehouse.w * 0.5)}
            y={toTacticalSvgZ(TACTICAL_REBEL_CAMP.warehouse.cz - TACTICAL_REBEL_CAMP.warehouse.d * 0.5)}
            width={TACTICAL_REBEL_CAMP.warehouse.w}
            height={TACTICAL_REBEL_CAMP.warehouse.d}
            fill={isTransparent ? 'rgba(100, 149, 179, 0.65)' : '#5B7284'}
            stroke={isTransparent ? '#FFFFFF' : '#354552'}
            strokeWidth="1.6"
          />
          {/* Rebel Courtyard Compounds */}
          {TACTICAL_REBEL_CAMP.compounds.map((cmp, idx) => (
            <rect
              key={`rc_${idx}`}
              x={toTacticalSvgX(cmp.cx - cmp.w * 0.5)}
              y={toTacticalSvgZ(cmp.cz - cmp.d * 0.5)}
              width={cmp.w}
              height={cmp.d}
              fill={isTransparent ? 'rgba(226, 232, 240, 0.45)' : '#C8B08E'}
              stroke="#524230"
              strokeWidth="1.1"
            />
          ))}
        </g>

        {/* Subtle Tactical Grid Overlay */}
        <rect
          x="0"
          y="0"
          width={TACTICAL_WORLD_WIDTH}
          height={TACTICAL_WORLD_HEIGHT}
          fill={`url(#${gridId})`}
        />
      </svg>
    );
  }
);

TacticalMapBlueprintSvg.displayName = 'TacticalMapBlueprintSvg';
