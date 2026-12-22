import React from 'react';
import { WeaponId } from '../types/controls';
import { WEAPON_SPECS } from '../scene/weaponsModel';

export function TacticalWeaponSilhouetteSvg({ weaponId }: { weaponId: WeaponId }) {
  const cls = WEAPON_SPECS[weaponId]?.weaponClass;

  if (weaponId === 'thompson' || cls === 'smg') {
    // Tactical SMG silhouette
    return (
      <svg viewBox="0 0 126 38" className="w-full h-7 sm:h-8 drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]" aria-hidden="true">
        <rect x="6" y="13" width="18" height="3.5" rx="1" fill="#8d9685" />
        <rect x="4" y="11" width="5" height="12" rx="1" fill="#6b7365" />
        <rect x="24" y="11" width="44" height="9" rx="1.5" fill="#9aa392" stroke="#1e221b" strokeWidth="1" />
        <rect x="68" y="12.5" width="40" height="5.8" rx="1.5" fill="#7c8575" stroke="#1e221b" strokeWidth="0.9" />
        <path d="M51 20 L57 20 L60 32 L54 32 Z" fill="#8e9787" stroke="#1e221b" strokeWidth="0.9" />
        <path d="M35 20 L41 20 L38 30 L32 30 Z" fill="#6b7365" />
        <rect x="38" y="7" width="16" height="4" rx="1" fill="#6b7365" stroke="#1e221b" strokeWidth="0.7" />
        <circle cx="46" cy="9" r="1.2" fill="#D4AF37" />
      </svg>
    );
  }

  if (cls === 'pistol') {
    // Handgun / Revolver silhouette
    return (
      <svg viewBox="0 0 126 38" className="w-full h-7 sm:h-8 drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]" aria-hidden="true">
        <rect x="30" y="9" width="60" height="8" rx="1.5" fill="#a2ab9a" stroke="#1e221b" strokeWidth="1" />
        <rect x="34" y="17" width="48" height="3.5" rx="1" fill="#7c8575" />
        <path d="M32 17 L44 17 L40 34 L27 33 Z" fill="#6b7365" stroke="#1e221b" strokeWidth="0.9" />
        <path d="M46 17 L56 17 L54 24 L45 24 Z" fill="none" stroke="#858e7e" strokeWidth="1.4" />
        <rect x="85" y="7.2" width="4" height="2" rx="0.5" fill="#D4AF37" />
      </svg>
    );
  }

  if (cls === 'shotgun') {
    // Tactical / Lever Shotgun silhouette
    return (
      <svg viewBox="0 0 126 38" className="w-full h-7 sm:h-8 drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]" aria-hidden="true">
        <path d="M4 17 L24 14 L26 21 L7 27 Z" fill="#7c6348" stroke="#1e221b" strokeWidth="1" />
        <rect x="24" y="13" width="38" height="8" rx="1.2" fill="#9ea796" stroke="#1e221b" strokeWidth="1" />
        <rect x="62" y="13.2" width="56" height="3.2" rx="0.8" fill="#879080" />
        <rect x="62" y="17.2" width="42" height="3.6" rx="1" fill="#6d7567" />
        <rect x="70" y="16.8" width="22" height="4.8" rx="1.2" fill="#83674c" />
        <circle cx="116" cy="12.5" r="1.2" fill="#D4AF37" />
      </svg>
    );
  }

  if (weaponId === 'scarl') {
    // FN SCAR-H FDE Battle Rifle silhouette
    return (
      <svg viewBox="0 0 126 38" className="w-full h-7 sm:h-8 drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]" aria-hidden="true">
        {/* Ugg-boot folding FDE stock */}
        <path d="M5 13 L26 12 L27 21 L12 24 L5 23 Z" fill="#a88e6b" stroke="#221c15" strokeWidth="0.9" />
        <rect x="3" y="13" width="3.5" height="10" rx="0.8" fill="#2c2926" />
        {/* Monolithic FDE upper receiver */}
        <rect x="25" y="10.8" width="54" height="8.8" rx="1.1" fill="#b79c77" stroke="#221c15" strokeWidth="1" />
        <rect x="28" y="18.2" width="32" height="4.2" rx="0.7" fill="#9a8261" />
        {/* Heavy barrel & flash hider */}
        <rect x="79" y="13.5" width="34" height="3.2" rx="0.7" fill="#3a3d40" />
        <rect x="111" y="12.5" width="7" height="5.2" rx="0.7" fill="#27292c" />
        {/* Straight 7.62mm magazine & pistol grip */}
        <path d="M56 21 L63 21 L64 33 L57 33 Z" fill="#9d8564" stroke="#221c15" strokeWidth="0.9" />
        <path d="M36 21 L42 21 L39 30.5 L33 30.5 Z" fill="#33302c" />
        {/* Top rail optic & front gas block */}
        <rect x="44" y="6.8" width="18" height="4" rx="0.9" fill="#36393c" stroke="#18191b" strokeWidth="0.7" />
        <circle cx="53" cy="8.8" r="1.2" fill="#D4AF37" />
        <rect x="73" y="8" width="5" height="3" rx="0.5" fill="#7c684c" />
      </svg>
    );
  }

  if (weaponId === 'm1garand' || cls === 'ar' || cls === 'dmr') {
    // Assault / Battle Rifle silhouette
    return (
      <svg viewBox="0 0 126 38" className="w-full h-7 sm:h-8 drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]" aria-hidden="true">
        <path d="M4 12 L22 12 L24 21 L6 24 Z" fill="#7e8777" stroke="#1e221b" strokeWidth="1" />
        <rect x="22" y="13.5" width="10" height="4" fill="#687062" />
        <rect x="32" y="11" width="46" height="8.5" rx="1.2" fill="#9ea796" stroke="#1e221b" strokeWidth="1" />
        <rect x="78" y="13.8" width="38" height="3.2" rx="0.8" fill="#879080" />
        <rect x="114" y="12.8" width="6" height="5.2" rx="0.7" fill="#61695b" />
        <path d="M56 19.5 L62 19.5 L65 32 L58 32 Z" fill="#868f7f" stroke="#1e221b" strokeWidth="0.9" />
        <path d="M39 19.5 L45 19.5 L42 30 L36 30 Z" fill="#6d7567" />
        <rect x="44" y="6.8" width="16" height="4.2" rx="1" fill="#707869" stroke="#1e221b" strokeWidth="0.8" />
        <circle cx="52" cy="8.9" r="1.3" fill="#D4AF37" />
      </svg>
    );
  }

  if (weaponId === 'kar98k' || cls === 'sniper') {
    // Sniper Rifle silhouette
    return (
      <svg viewBox="0 0 126 38" className="w-full h-7 sm:h-8 drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]" aria-hidden="true">
        <rect x="4" y="14" width="54" height="8" rx="1" fill="#9ea796" stroke="#1e221b" strokeWidth="1" />
        <rect x="58" y="15.5" width="54" height="3.2" rx="0.8" fill="#879080" />
        <path d="M111 13 L122 14 L122 20 L111 21 Z" fill="#6f7869" stroke="#1e221b" strokeWidth="0.8" />
        <rect x="40" y="22" width="12" height="9" rx="1" fill="#7d8676" />
        <path d="M26 22 L31 22 L29 30 L24 30 Z" fill="#6a7264" />
        <rect x="28" y="7" width="38" height="4.8" rx="1.2" fill="#737c6d" stroke="#1e221b" strokeWidth="0.8" />
        <rect x="64" y="5.8" width="8" height="7.2" rx="1" fill="#8f9888" />
        <rect x="24" y="6.2" width="6" height="6.2" rx="1" fill="#8f9888" />
        <rect x="44" y="4.5" width="4" height="3" fill="#D4AF37" />
        <path d="M96 18.5 L90 31 M98 18.5 L104 31" stroke="#858e7e" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }

  if (weaponId === 'bazooka') {
    // RPG-7 Anti-Armor Rocket Launcher
    return (
      <svg viewBox="0 0 126 38" className="w-full h-7 sm:h-8 drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]" aria-hidden="true">
        <rect x="14" y="14" width="76" height="7.5" rx="1.5" fill="#7c876c" stroke="#1e221b" strokeWidth="1" />
        <path d="M3 10 L15 14 L15 21.5 L3 25.5 Z" fill="#6b7365" stroke="#1e221b" strokeWidth="1" />
        <rect x="33" y="12.5" width="24" height="10.5" rx="1.2" fill="#8b5a2b" stroke="#1e221b" strokeWidth="0.7" />
        <path d="M90 14 L96 14 L104 10.5 L117 17.7 L104 25 L96 21.5 L90 21.5 Z" fill="#929e80" stroke="#1e221b" strokeWidth="1" />
        <rect x="116" y="16.7" width="7" height="2" rx="0.5" fill="#cbd5e1" />
        <rect x="46" y="21.5" width="5.5" height="9" rx="1" fill="#6b7365" />
        <rect x="66" y="21.5" width="5" height="8" rx="1" fill="#6b7365" />
        <rect x="52" y="8.5" width="11" height="5" rx="1" fill="#7c8575" stroke="#1e221b" strokeWidth="0.7" />
      </svg>
    );
  }

  if (weaponId === 'at4') {
    // M136 AT4 84mm HEAT Anti-Armor Launcher
    return (
      <svg viewBox="0 0 126 38" className="w-full h-7 sm:h-8 drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]" aria-hidden="true">
        {/* Main 84mm olive-drab launch tube */}
        <rect x="15" y="13.5" width="90" height="10.5" rx="1.6" fill="#6b744d" stroke="#1b1f18" strokeWidth="1" />
        {/* Flared rear venturi cone & dark rubber ring */}
        <path d="M5 10 L17 13.5 L17 24 L5 27.5 Z" fill="#525a3c" stroke="#1b1f18" strokeWidth="1" />
        <rect x="3" y="9.5" width="3.8" height="18.5" rx="1.4" fill="#232629" stroke="#111315" strokeWidth="0.8" />
        {/* Flared front blast guard & black rubber lip */}
        <path d="M104 13.5 L117 11 L117 26.5 L104 24 Z" fill="#2b2f33" stroke="#111315" strokeWidth="1" />
        <rect x="115" y="10.5" width="4" height="16.5" rx="1.2" fill="#181a1c" />
        {/* Signature yellow-and-black live-round hazard bands */}
        <rect x="88" y="13.5" width="6.5" height="10.5" fill="#eab308" />
        <rect x="94.5" y="13.5" width="2.8" height="10.5" fill="#18181b" />
        <rect x="33" y="13.5" width="3.2" height="10.5" fill="#eab308" />
        <rect x="50" y="15.5" width="18" height="3.2" rx="0.5" fill="#eab308" opacity="0.85" />
        {/* Top firing rod housing & pop-up sights */}
        <rect x="44" y="9.5" width="34" height="4" rx="1" fill="#323732" stroke="#141614" strokeWidth="0.7" />
        <rect x="53" y="6.8" width="6" height="3" rx="0.6" fill="#3b403b" />
        <rect x="76" y="7.2" width="4" height="2.6" rx="0.5" fill="#eab308" />
        {/* Underside shoulder stop & foregrip */}
        <rect x="41" y="24" width="6.5" height="5.5" rx="1" fill="#26292c" />
        <rect x="70" y="24" width="5.5" height="5" rx="1" fill="#26292c" />
      </svg>
    );
  }

  if (weaponId === 'jokr') {
    // FGM-148 Javelin Guided Anti-Armor Missile Launcher
    return (
      <svg viewBox="0 0 126 38" className="w-full h-7 sm:h-8 drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]" aria-hidden="true">
        {/* Thick Launch Tube + Protective End Caps */}
        <rect x="10" y="12" width="96" height="12" rx="2.5" fill="#8e9682" stroke="#1e221b" strokeWidth="1" />
        <rect x="6" y="10.5" width="9" height="15" rx="2" fill="#666e5e" stroke="#1e221b" strokeWidth="1" />
        <rect x="104" y="10.5" width="10" height="15" rx="2" fill="#666e5e" stroke="#1e221b" strokeWidth="1" />
        {/* CLU Thermal Command Launch Unit on left/top */}
        <rect x="34" y="5" width="24" height="8" rx="1.5" fill="#7a8272" stroke="#1e221b" strokeWidth="0.9" />
        <circle cx="53" cy="9" r="2.2" fill="#D4AF37" />
        <rect x="44" y="24" width="16" height="6" rx="1.2" fill="#6d7567" />
        <rect x="74" y="13" width="18" height="10" rx="1" fill="#727a6a" />
      </svg>
    );
  }

  // M249 SAW heavy squad machine gun
  return (
    <svg viewBox="0 0 126 38" className="w-full h-7 sm:h-8 drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]" aria-hidden="true">
      <path d="M4 15 L24 13 L26 22 L6 26 Z" fill="#818a79" stroke="#1e221b" strokeWidth="1" />
      <rect x="24" y="11" width="44" height="9" rx="1.2" fill="#9ea796" stroke="#1e221b" strokeWidth="1" />
      <rect x="68" y="12" width="38" height="6" rx="1" fill="#868f7f" />
      <rect x="106" y="13.5" width="12" height="3" fill="#6a7264" />
      <rect x="44" y="20" width="18" height="11" rx="1.5" fill="#838e73" stroke="#1e221b" strokeWidth="1" />
      <rect x="46" y="18" width="10" height="2.5" fill="#D4AF37" />
      <path d="M31 20 L36 20 L34 29 L29 29 Z" fill="#6b7365" />
      <path d="M98 18 L92 31 M100 18 L106 31" stroke="#899282" strokeWidth="2.1" strokeLinecap="round" />
      <rect x="38" y="7.5" width="14" height="3.5" rx="0.8" fill="#71796a" stroke="#1e221b" strokeWidth="0.7" />
    </svg>
  );
}

export function TacticalCrestIcon({ className = 'w-6 h-7 shrink-0' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 40" className={className} aria-hidden="true">
      <path
        d="M18 3 L32 10 L29 27 L18 37 L7 27 L4 10 Z"
        fill="#1A1D18"
        stroke="#D4AF37"
        strokeWidth="2.2"
      />
      <path
        d="M11 25 L18 11 L25 25"
        fill="none"
        stroke="#E6C25A"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="18" cy="23" r="2.2" fill="#F2F4F0" />
    </svg>
  );
}

export function TacticalPingIndicator({
  pingMs,
  testId = 'ping-readout',
}: {
  pingMs: number | null;
  testId?: string;
}) {
  const rounded = pingMs !== null && Number.isFinite(pingMs) ? Math.max(1, Math.round(pingMs)) : null;
  const color =
    rounded === null
      ? '#A8B0A0'
      : rounded < 80
        ? '#22C55E'
        : rounded <= 150
          ? '#EAB308'
          : '#EF4444';
  const activeBars =
    rounded === null ? 3 : rounded < 80 ? 4 : rounded <= 150 ? 3 : 1;

  return (
    <div className="pointer-events-none flex items-center justify-end gap-1.5">
      <div className="flex items-end gap-[2px] h-3.5" aria-hidden="true">
        {[1, 2, 3, 4].map((bar) => (
          <span
            key={bar}
            style={{
              height: `${bar * 3 + 2}px`,
              backgroundColor: bar <= activeBars ? color : 'rgba(242, 244, 240, 0.22)',
            }}
            className="w-[3px] rounded-[1px]"
          />
        ))}
      </div>
      <span
        data-testid={testId}
        style={{ color }}
        className="text-xs sm:text-sm font-bold tabular-nums drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]"
      >
        {rounded !== null ? `${rounded} ms` : '-- ms'}
      </span>
    </div>
  );
}
