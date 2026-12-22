import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronsRight,
  Clock,
  Crosshair,
  Globe,
  Lock,
  LockOpen,
  Map as MapIcon,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Swords,
  Users,
  X,
} from 'lucide-react';
import {
  MultiplayerRoomSummary,
  SoldierClassId,
  UniformColorId,
  WeaponId,
} from '../types/controls';
import {
  PLAYER_NAME_MAX_LENGTH,
  ROOM_MAX_PLAYERS,
  TEAM_MAX_PLAYERS,
  canJoinRoom,
  clampPlayerNameInput,
  validatePlayerName,
  validateRoomName,
} from '../multiplayer/roomLogic';
import {
  measureRtdbPingMs,
  subscribeToRooms,
} from '../multiplayer/firebaseSync';
import aerialMapImg from '../assets/images/game_map_aerial_1797681581115.jpg';

interface MultiplayerLobbyOverlayProps {
  playerId: string;
  playerName: string;
  onPlayerNameChange: (name: string) => void;
  selectedWeapon: WeaponId;
  onSelectWeapon: (weaponId: WeaponId, classId: SoldierClassId) => void;
  selectedUniform: UniformColorId;
  onSelectUniform: (colorId: UniformColorId) => void;
  hasArmor: boolean;
  onToggleArmor: () => void;
  hasBackpack: boolean;
  onToggleBackpack: () => void;
  onBack: () => void;
  onCreateRoom: (roomName: string) => Promise<void>;
  onJoinRoom: (room: MultiplayerRoomSummary) => Promise<void>;
  isConnecting: boolean;
  lobbyError: string | null;
  onClearError: () => void;
}

const HANGAR_BACKDROP_SRC = '/assets/aistudio/image_2e1bda79_af8272f1.jpg';

const CornerBrackets: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`pointer-events-none absolute inset-0 ${className}`} aria-hidden="true">
    <span className="absolute left-0 top-0 h-3.5 w-3.5 border-l-2 border-t-2 border-stone-300/45" />
    <span className="absolute right-0 top-0 h-3.5 w-3.5 border-r-2 border-t-2 border-stone-300/45" />
    <span className="absolute bottom-0 left-0 h-3.5 w-3.5 border-b-2 border-l-2 border-stone-300/45" />
    <span className="absolute bottom-0 right-0 h-3.5 w-3.5 border-b-2 border-r-2 border-stone-300/45" />
  </div>
);

const SignalBars: React.FC<{ pingMs: number | null; compact?: boolean }> = ({
  pingMs,
  compact = false,
}) => {
  const tone =
    pingMs === null
      ? { color: 'text-stone-400', bar: 'bg-stone-500', bars: 2 }
      : pingMs <= 60
        ? { color: 'text-emerald-400', bar: 'bg-emerald-400', bars: 4 }
        : pingMs <= 110
          ? { color: 'text-amber-400', bar: 'bg-amber-400', bars: 3 }
          : { color: 'text-red-400', bar: 'bg-red-400', bars: 2 };

  return (
    <span
      dir="ltr"
      className={`inline-flex items-center gap-1.5 font-mono font-bold tabular-nums ${tone.color} ${
        compact ? 'text-[11px]' : 'text-xs'
      }`}
    >
      <span className="inline-flex items-end gap-[2px] h-3" aria-hidden="true">
        {[1, 2, 3, 4].map((lvl) => (
          <span
            key={lvl}
            className={`w-[2.5px] rounded-[0.5px] ${
              lvl <= tone.bars ? tone.bar : 'bg-stone-600/60'
            }`}
            style={{ height: `${lvl * 25}%` }}
          />
        ))}
      </span>
      <span>{pingMs !== null ? `${pingMs} ms` : '-- ms'}</span>
    </span>
  );
};

export const MultiplayerLobbyOverlay: React.FC<MultiplayerLobbyOverlayProps> = ({
  playerId,
  playerName,
  onPlayerNameChange,
  onBack,
  onCreateRoom,
  onJoinRoom,
  isConnecting,
  lobbyError,
  onClearError,
}) => {
  const [rooms, setRooms] = useState<MultiplayerRoomSummary[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [openOnlyFilter, setOpenOnlyFilter] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pingMs, setPingMs] = useState<number | null>(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [roomNameInput, setRoomNameInput] = useState('');
  const [roomNameError, setRoomNameError] = useState<string | null>(null);

  const [profileExpanded, setProfileExpanded] = useState(false);
  const [editNameInput, setEditNameInput] = useState(playerName);
  const [nameWarning, setNameWarning] = useState<string | null>(null);
  const warningTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setEditNameInput(playerName);
  }, [playerName]);

  useEffect(() => {
    return () => {
      if (warningTimerRef.current !== null) {
        window.clearTimeout(warningTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const unsub = subscribeToRooms(
      (activeRooms) => {
        setRooms(activeRooms);
      },
      () => {}
    );
    return unsub;
  }, []);

  useEffect(() => {
    if (rooms.length === 0) {
      setSelectedRoomId(null);
      return;
    }
    if (!selectedRoomId || !rooms.some((r) => r.id === selectedRoomId)) {
      const firstOpen = rooms.find((r) => canJoinRoom(r)) ?? rooms[0];
      setSelectedRoomId(firstOpen.id);
    }
  }, [rooms, selectedRoomId]);

  useEffect(() => {
    let mounted = true;
    const pollPing = async () => {
      const rtt = await measureRtdbPingMs(playerId);
      if (mounted && rtt !== null) setPingMs(rtt);
    };
    void pollPing();
    const id = window.setInterval(() => void pollPing(), 4500);
    return () => {
      mounted = false;
      window.clearInterval(id);
    };
  }, [playerId]);

  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rooms.filter((room) => {
      if (openOnlyFilter && !canJoinRoom(room)) return false;
      if (!q) return true;
      return room.name.toLowerCase().includes(q);
    });
  }, [rooms, searchQuery, openOnlyFilter]);

  const selectedRoom = useMemo(
    () =>
      filteredRooms.find((r) => r.id === selectedRoomId) ??
      rooms.find((r) => r.id === selectedRoomId) ??
      filteredRooms[0] ??
      null,
    [filteredRooms, rooms, selectedRoomId]
  );

  const selectedJoinable = selectedRoom ? canJoinRoom(selectedRoom) : false;

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      const rtt = await measureRtdbPingMs(playerId);
      if (rtt !== null) setPingMs(rtt);
    } finally {
      window.setTimeout(() => setIsRefreshing(false), 380);
    }
  };

  const showTempNameWarning = (msg: string) => {
    setNameWarning(msg);
    if (warningTimerRef.current !== null) {
      window.clearTimeout(warningTimerRef.current);
    }
    warningTimerRef.current = window.setTimeout(() => {
      setNameWarning(null);
      warningTimerRef.current = null;
    }, 2000);
  };

  const handleNameInputChange = (raw: string) => {
    const { value, overflowed } = clampPlayerNameInput(raw);
    setEditNameInput(value);
    if (overflowed) {
      showTempNameWarning(`الحد الأقصى للاسم ${PLAYER_NAME_MAX_LENGTH} أحرف فقط`);
    } else if (nameWarning && value.length <= PLAYER_NAME_MAX_LENGTH) {
      setNameWarning(null);
    }
  };

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validatePlayerName(editNameInput);
    if (!check.valid) {
      showTempNameWarning(check.error || 'يرجى كتابة اسم صالح');
      return;
    }
    setNameWarning(null);
    onPlayerNameChange(check.cleaned);
    setProfileExpanded(false);
  };

  const handleConfirmCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateRoomName(roomNameInput);
    if (!check.valid) {
      setRoomNameError(check.error || 'يرجى كتابة اسم الغرفة');
      return;
    }
    setRoomNameError(null);
    setShowCreateModal(false);
    await onCreateRoom(check.cleaned);
  };

  const effectiveSelectedMax = selectedRoom
    ? Math.min(ROOM_MAX_PLAYERS, selectedRoom.maxPlayers || ROOM_MAX_PLAYERS)
    : ROOM_MAX_PLAYERS;
  const selectedBlue = selectedRoom?.blueCount ?? 0;
  const selectedRed = selectedRoom?.redCount ?? 0;

  return (
    <div
      dir="rtl"
      data-testid="multiplayer-lobby"
      className="fixed inset-0 z-40 h-full w-full overflow-hidden flex flex-col bg-[#101211] text-stone-100 select-none"
    >
      {/* Atmospheric Military Hangar Backdrop */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <img
          src={HANGAR_BACKDROP_SRC}
          alt=""
          className="h-full w-full object-cover opacity-48 blur-[2.5px]"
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
              'radial-gradient(circle at 50% 42%, rgba(24,27,25,0.42) 0%, rgba(14,16,15,0.82) 60%, rgba(9,10,10,0.94) 100%)',
          }}
        />
        <div
          className="absolute inset-0 opacity-[0.12]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(212,175,55,0.22) 1px, transparent 1px), linear-gradient(90deg, rgba(212,175,55,0.22) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
      </div>

      {/* TOP HEADER BAR */}
      <header className="relative z-30 shrink-0 flex items-center justify-between gap-2 border-b border-stone-500/25 bg-[#121514]/78 px-3 py-2 sm:px-6 sm:py-2.5 [@media(max-height:520px)]:py-1.5">
        {/* Right in RTL: Rank / Player Badge */}
        <div className="relative flex items-center gap-2 rounded-md border border-stone-500/35 bg-[#1a1e1c]/88 px-2.5 py-1 sm:px-3.5 sm:py-1.5">
          <div className="flex h-7 w-7 items-center justify-center rounded border border-amber-400/40 bg-amber-500/10 text-amber-300 sm:h-8 sm:w-8">
            <Shield className="h-4 w-4" />
          </div>
          <div className="flex flex-col leading-none">
            <span className="text-[11px] font-bold text-stone-100 sm:text-xs">الترسانة</span>
            <span
              data-testid="lobby-player-name"
              className="mt-0.5 max-w-[92px] truncate text-[10px] font-bold text-amber-300/90 sm:max-w-[120px]"
            >
              {playerName}
            </span>
            <div className="mt-1 h-[2.5px] w-14 overflow-hidden rounded-full bg-stone-700/80 sm:w-20">
              <div className="h-full w-3/4 rounded-full bg-gradient-to-l from-amber-300 to-amber-500" />
            </div>
          </div>
          <button
            type="button"
            data-testid="lobby-edit-name-btn"
            onClick={() => {
              setEditNameInput(playerName);
              setNameWarning(null);
              setProfileExpanded((v) => !v);
            }}
            aria-label="تعديل الاسم"
            title="تعديل اسم اللاعب (10 أحرف كحد أقصى)"
            className="mr-1 rounded border border-stone-500/40 bg-[#232826] p-1 text-amber-300 transition hover:border-amber-400/70 cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>

          {/* Inline Name Editor Popover */}
          {profileExpanded && (
            <form
              dir="rtl"
              onSubmit={handleSaveName}
              className="absolute right-0 top-full z-50 mt-1.5 w-64 space-y-2 rounded-lg border-2 border-amber-400/80 bg-[#171a18]/98 p-3 shadow-[0_18px_40px_rgba(0,0,0,0.9)]"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-amber-300">
                  اسم اللاعب (حد أقصى {PLAYER_NAME_MAX_LENGTH} أحرف)
                </span>
                <span className="font-mono text-[11px] text-stone-400 tabular-nums">
                  {editNameInput.length}/{PLAYER_NAME_MAX_LENGTH}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  id="lobby-inline-name-input"
                  data-testid="lobby-inline-name-input"
                  type="text"
                  value={editNameInput}
                  onChange={(e) => handleNameInputChange(e.target.value)}
                  placeholder="أدخل الاسم..."
                  autoFocus
                  className="min-w-0 flex-1 rounded border border-stone-500/50 bg-[#222624] px-2.5 py-1.5 text-xs font-bold text-stone-100 focus:border-amber-400 focus:outline-none"
                />
                <button
                  type="submit"
                  data-testid="lobby-save-name-btn"
                  className="flex items-center gap-1 rounded border border-amber-300 bg-gradient-to-b from-amber-400 to-amber-600 px-2.5 py-1.5 text-xs font-extrabold text-stone-950 cursor-pointer hover:brightness-110"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>حفظ</span>
                </button>
              </div>
              {nameWarning && (
                <p
                  role="alert"
                  data-testid="lobby-name-warning"
                  className="rounded border border-red-400/40 bg-red-500/15 px-2 py-1 text-[11px] font-bold text-red-300"
                >
                  {nameWarning}
                </p>
              )}
            </form>
          )}
        </div>

        {/* Center Title */}
        <div className="min-w-0 flex flex-col items-center text-center">
          <h1 className="truncate text-base font-black tracking-wide text-stone-100 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)] sm:text-2xl [@media(max-height:520px)]:text-base">
            اللعب الجماعي - الغرف
          </h1>
          <div className="mt-1 hidden items-center gap-2 text-[10px] font-bold text-amber-300/90 sm:flex [@media(max-height:520px)]:hidden">
            <span className="h-px w-8 bg-gradient-to-l from-amber-400/80 to-transparent" />
            <span>السعة: {TEAM_MAX_PLAYERS} لاعبين لكل معسكر ({ROOM_MAX_PLAYERS} إجمالي)</span>
            <span className="h-px w-8 bg-gradient-to-r from-amber-400/80 to-transparent" />
          </div>
        </div>

        {/* Left in RTL: Back Button */}
        <button
          type="button"
          onClick={onBack}
          disabled={isConnecting}
          aria-label="عودة"
          className="flex items-center gap-1 rounded-md border border-stone-400/35 bg-[#1b1f1e]/88 px-3 py-1.5 text-xs font-bold text-stone-100 transition hover:border-amber-400/70 hover:bg-[#232826] sm:px-4 sm:py-2 sm:text-sm cursor-pointer disabled:opacity-50"
        >
          <span>عودة</span>
          <ChevronLeft className="h-4 w-4 text-amber-300" />
        </button>
      </header>

      {/* MAIN TWO-COLUMN CONTENT */}
      <main className="relative z-20 flex-1 min-h-0 flex flex-col md:flex-row [@media(max-height:520px)]:flex-row gap-3 sm:gap-4 px-3 py-2.5 sm:px-6 sm:py-4 [@media(max-height:520px)]:px-3 [@media(max-height:520px)]:py-2 overflow-hidden">
        {/* RIGHT IN RTL (First child): Search/Filter Toolbar + Rooms Table */}
        <section className="flex-1 min-h-0 flex flex-col gap-2">
          {/* Toolbar */}
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-1 min-w-[180px] max-w-md">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="البحث عن غرفة..."
                  className="w-full rounded-md border border-stone-500/40 bg-[#171a19]/88 py-1.5 pr-8 pl-3 text-xs font-semibold text-stone-100 placeholder:text-stone-500 focus:border-amber-400/75 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => setOpenOnlyFilter((v) => !v)}
                className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  openOnlyFilter
                    ? 'border-amber-400/80 bg-amber-500/20 text-amber-200'
                    : 'border-stone-500/40 bg-[#171a19]/88 text-stone-200 hover:border-stone-400/60'
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" />
                <span>{openOnlyFilter ? 'المفتوحة فقط' : 'فلترة'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleRefresh()}
                aria-label="تحديث القائمة"
                title="تحديث"
                className="flex h-[32px] w-[32px] items-center justify-center rounded-md border border-stone-500/40 bg-[#171a19]/88 text-stone-200 transition hover:border-amber-400/70 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin text-amber-300' : ''}`} />
              </button>
            </div>

            <div data-testid="ping-readout" className="hidden items-center gap-2 rounded-md border border-stone-500/30 bg-[#171a19]/80 px-2.5 py-1 text-[11px] sm:flex">
              <span className="text-stone-400">البنق:</span>
              <SignalBars pingMs={pingMs} compact />
            </div>
          </div>

          {/* Rooms Table Card */}
          <div className="relative flex-1 min-h-0 flex flex-col rounded-md border border-stone-500/38 bg-[#151817]/86 shadow-[0_14px_40px_rgba(0,0,0,0.72)] overflow-hidden">
            <CornerBrackets />

            <div className="shrink-0 flex items-center justify-between border-b border-stone-500/25 px-3.5 py-2 sm:px-4">
              <h2 className="text-sm font-extrabold text-stone-100 sm:text-base">
                قائمة الغرف
              </h2>
              <span className="rounded border border-stone-600/50 bg-stone-800/60 px-2 py-0.5 text-[10px] font-bold text-stone-300 tabular-nums">
                {filteredRooms.length} غرفة
              </span>
            </div>

            {/* Table Column Headers */}
            <div className="shrink-0 grid grid-cols-[1.5fr_0.85fr_1.1fr_0.9fr_0.8fr_34px] items-center gap-2 border-b border-stone-500/20 bg-[#1b1f1e]/85 px-3.5 py-2 text-[10.5px] font-bold text-stone-400 sm:text-[11px]">
              <span className="text-right">اسم الغرفة</span>
              <span className="hidden text-center sm:block">الخريطة</span>
              <span className="hidden text-center md:block">نمط اللعبة</span>
              <span className="text-center">اللاعبون</span>
              <span className="text-center">البنق</span>
              <span className="flex justify-center" aria-label="الحالة">
                <Lock className="h-3 w-3" />
              </span>
            </div>

            {/* Rows */}
            <div
              data-testid="rooms-list"
              className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1.5"
            >
              {filteredRooms.length === 0 ? (
                <div className="flex h-full min-h-[150px] flex-col items-center justify-center gap-2.5 px-4 py-8 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full border border-stone-500/40 bg-[#1e2220] text-amber-300">
                    <Users className="h-6 w-6" />
                  </div>
                  <p className="text-sm font-bold text-stone-200">
                    {rooms.length === 0
                      ? 'لا توجد غرف نشطة حالياً'
                      : 'لا توجد غرف مطابقة للبحث'}
                  </p>
                  <p className="text-xs text-stone-400">
                    {rooms.length === 0
                      ? `أنشئ غرفة جديدة للبدء — الحد الأقصى ${TEAM_MAX_PLAYERS} لاعبين لكل معسكر (${ROOM_MAX_PLAYERS} إجمالي)`
                      : 'جرّب مسح نص البحث أو إيقاف فلتر الغرف المفتوحة'}
                  </p>
                </div>
              ) : (
                filteredRooms.map((room) => {
                  const joinable = canJoinRoom(room);
                  const isSelected = selectedRoom?.id === room.id;
                  const maxPlayers = Math.min(ROOM_MAX_PLAYERS, room.maxPlayers || ROOM_MAX_PLAYERS);
                  return (
                    <button
                      key={room.id}
                      type="button"
                      data-testid="room-row"
                      onClick={() => setSelectedRoomId(room.id)}
                      onDoubleClick={() => {
                        if (joinable && !isConnecting) void onJoinRoom(room);
                      }}
                      className={`group grid w-full grid-cols-[1.5fr_0.85fr_1.1fr_0.9fr_0.8fr_34px] items-center gap-2 rounded-md border px-3 py-2.5 text-right transition-all cursor-pointer ${
                        isSelected
                          ? 'border-amber-400/95 bg-gradient-to-l from-amber-500/22 via-amber-500/10 to-[#202421]/92 shadow-[0_0_16px_rgba(245,158,11,0.26)]'
                          : 'border-stone-600/35 bg-[#1b1f1e]/78 hover:border-stone-400/60 hover:bg-[#232826]/86'
                      }`}
                    >
                      <div className="min-w-0">
                        <div
                          className={`truncate text-xs font-extrabold sm:text-[13px] ${
                            isSelected ? 'text-amber-100' : 'text-stone-100'
                          }`}
                        >
                          {room.name}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[9.5px] font-semibold text-stone-400 sm:hidden">
                          <span>الفلوجة</span>
                          <span>•</span>
                          <span>تقدم وتأمين</span>
                        </div>
                      </div>

                      <span className="hidden truncate text-center text-[11px] font-semibold text-stone-300 sm:block">
                        الفلوجة
                      </span>

                      <span className="hidden truncate text-center text-[11px] font-semibold text-stone-300 md:block">
                        تقدم وتأمين (AAS)
                      </span>

                      <div className="flex flex-col items-center justify-center leading-tight">
                        <span
                          dir="ltr"
                          className={`font-mono text-xs font-bold tabular-nums ${
                            joinable ? 'text-stone-100' : 'text-red-300'
                          }`}
                        >
                          {room.playerCount} / {maxPlayers}
                        </span>
                        <span className="text-[9px] text-stone-400 tabular-nums">
                          {room.blueCount ?? 0}/{TEAM_MAX_PLAYERS} · {room.redCount ?? 0}/{TEAM_MAX_PLAYERS}
                        </span>
                      </div>

                      <div className="flex justify-center">
                        <SignalBars pingMs={pingMs} compact />
                      </div>

                      <div className="flex justify-center">
                        {joinable ? (
                          <LockOpen className="h-3.5 w-3.5 text-stone-300/85" />
                        ) : (
                          <Lock className="h-3.5 w-3.5 text-red-400" />
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </section>

        {/* LEFT IN RTL (Second child): Room Info Sidebar + CTAs */}
        <aside className="shrink-0 w-full md:w-[270px] lg:w-[300px] [@media(max-height:520px)]:w-[248px] flex flex-col gap-1.5 min-h-0">
          <div className="shrink-0 flex items-center justify-between px-0.5">
            <h2 className="text-sm font-extrabold text-stone-100 sm:text-base">
              معلومات الغرفة
            </h2>
            <span className="text-[10px] font-bold text-amber-300/90 tabular-nums">
              {TEAM_MAX_PLAYERS} × {TEAM_MAX_PLAYERS}
            </span>
          </div>

          <div className="relative flex-1 min-h-0 flex flex-col rounded-md border border-stone-500/38 bg-[#151817]/88 p-3 shadow-[0_14px_40px_rgba(0,0,0,0.72)] overflow-hidden">
            <CornerBrackets />

            {/* Scrollable info area */}
            <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pl-0.5">
              {/* Selected room heading */}
              <div className="leading-tight">
                <h3 className="truncate text-sm font-black text-stone-100 sm:text-base">
                  {selectedRoom ? selectedRoom.name : 'لا توجد غرفة محددة'}
                </h3>
                <p className="mt-0.5 text-[11px] font-semibold text-stone-400">
                  الفلوجة · المعسكرين
                </p>
              </div>

              {/* Aerial Map Thumbnail */}
              <div className="relative aspect-[16/9] w-full overflow-hidden rounded border border-stone-500/40 bg-[#0d0f0e] [@media(max-height:520px)]:hidden">
                <img
                  src={aerialMapImg}
                  alt="خريطة المعركة الجوية"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-2.5 py-1.5">
                  <span className="text-[10.5px] font-bold text-stone-100">
                    الخريطة: الفلوجة
                  </span>
                </div>
              </div>

              {/* Metadata rows matching screenshot */}
              <div className="space-y-1.5 text-[11px] text-stone-200">
                <div className="flex items-center justify-between gap-2 border-b border-stone-500/15 pb-1">
                  <span className="flex items-center gap-1.5 text-stone-400">
                    <Crosshair className="h-3.5 w-3.5 shrink-0" />
                    نمط اللعبة:
                  </span>
                  <span className="font-bold text-stone-100">تقدم وتأمين (AAS)</span>
                </div>

                <div className="flex items-center justify-between gap-2 border-b border-stone-500/15 pb-1">
                  <span className="flex items-center gap-1.5 text-stone-400">
                    <Users className="h-3.5 w-3.5 shrink-0" />
                    الحد الأقصى:
                  </span>
                  <span className="font-bold text-amber-300 tabular-nums">
                    {effectiveSelectedMax} لاعب ({TEAM_MAX_PLAYERS} لكل معسكر)
                  </span>
                </div>

                {selectedRoom && (
                  <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                    <div className="rounded border border-sky-400/30 bg-sky-500/10 px-2 py-1 text-center">
                      <div className="text-[9.5px] font-bold text-sky-200">القوات النظامية</div>
                      <div dir="ltr" className="font-mono text-[11px] font-extrabold text-sky-100 tabular-nums">
                        {selectedBlue} / {TEAM_MAX_PLAYERS}
                      </div>
                    </div>
                    <div className="rounded border border-red-400/30 bg-red-500/10 px-2 py-1 text-center">
                      <div className="text-[9.5px] font-bold text-red-200">القوات المتمردة</div>
                      <div dir="ltr" className="font-mono text-[11px] font-extrabold text-red-100 tabular-nums">
                        {selectedRed} / {TEAM_MAX_PLAYERS}
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 border-b border-stone-500/15 pb-1">
                  <span className="flex items-center gap-1.5 text-stone-400">
                    <Swords className="h-3.5 w-3.5 shrink-0" />
                    النيران الصديقة:
                  </span>
                  <span className="font-bold text-stone-100">مغلق</span>
                </div>

                <div className="flex items-center justify-between gap-2 border-b border-stone-500/15 pb-1">
                  <span className="flex items-center gap-1.5 text-stone-400">
                    <Globe className="h-3.5 w-3.5 shrink-0" />
                    المنطقة:
                  </span>
                  <span className="font-bold text-stone-100">الشرق الأوسط</span>
                </div>

                <div className="flex items-center justify-between gap-2 border-b border-stone-500/15 pb-1">
                  <span className="flex items-center gap-1.5 text-stone-400">
                    <Clock className="h-3.5 w-3.5 shrink-0" />
                    الحالة:
                  </span>
                  <span
                    className={`font-bold ${
                      !selectedRoom
                        ? 'text-stone-400'
                        : selectedJoinable
                          ? 'text-emerald-300'
                          : 'text-red-300'
                    }`}
                  >
                    {!selectedRoom
                      ? 'بانتظار غرفة'
                      : selectedJoinable
                        ? 'قيد الانتظار'
                        : 'ممتلئة'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-stone-400">البنق:</span>
                  <SignalBars pingMs={pingMs} compact />
                </div>
              </div>

              {lobbyError && (
                <div
                  role="alert"
                  className="flex items-center justify-between gap-2 rounded border border-red-400/60 bg-red-500/15 px-2.5 py-1.5 text-[11px] font-bold text-red-200"
                >
                  <span>{lobbyError}</span>
                  <button
                    type="button"
                    onClick={onClearError}
                    aria-label="إغلاق التنبيه"
                    className="text-red-300 hover:text-white cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Bottom CTAs */}
            <div className="shrink-0 mt-2.5 space-y-2 border-t border-stone-500/20 pt-2.5">
              <button
                type="button"
                data-testid="open-create-room-btn"
                disabled={isConnecting}
                onClick={() => {
                  setRoomNameInput('');
                  setRoomNameError(null);
                  setShowCreateModal(true);
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-md border border-stone-400/40 bg-[#232724]/90 py-2 text-xs font-extrabold text-stone-100 transition hover:border-amber-400/70 hover:bg-[#2b302c] sm:py-2.5 sm:text-sm cursor-pointer disabled:opacity-50"
              >
                <Plus className="h-4 w-4 text-amber-300" />
                <span>إنشاء غرفة</span>
              </button>

              <button
                type="button"
                data-testid="join-selected-room-btn"
                disabled={!selectedRoom || !selectedJoinable || isConnecting}
                onClick={() => {
                  if (selectedRoom && selectedJoinable) {
                    void onJoinRoom(selectedRoom);
                  }
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-md border border-amber-300/90 bg-gradient-to-l from-amber-500 via-amber-400 to-yellow-400 py-2.5 text-xs font-black text-stone-950 shadow-[0_0_22px_rgba(245,158,11,0.4)] transition hover:brightness-110 active:scale-[0.985] sm:py-3 sm:text-sm cursor-pointer disabled:opacity-45 disabled:shadow-none disabled:cursor-not-allowed"
              >
                <span>
                  {!selectedRoom
                    ? 'اختر غرفة للانضمام'
                    : selectedJoinable
                      ? 'انضمام للغرفة'
                      : 'الغرفة ممتلئة'}
                </span>
                <ChevronsRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </aside>
      </main>

      {/* CREATE ROOM MODAL */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <form
            dir="rtl"
            onSubmit={handleConfirmCreate}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm space-y-4 rounded-lg border-2 border-amber-400/80 bg-[#171a18]/98 p-4 text-stone-100 shadow-[0_18px_48px_rgba(0,0,0,0.9)] sm:p-5"
          >
            <div className="flex items-center justify-between border-b border-stone-500/30 pb-2.5">
              <div>
                <h3 className="text-base font-extrabold text-amber-300 sm:text-lg">
                  إنشاء غرفة جديدة
                </h3>
                <p className="text-[11px] font-semibold text-stone-400">
                  السعة: {TEAM_MAX_PLAYERS} لاعبين لكل معسكر ({ROOM_MAX_PLAYERS} إجمالي)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="إغلاق"
                className="rounded border border-stone-500/40 bg-[#232724] p-1 text-stone-200 cursor-pointer hover:border-amber-400/60"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="mp-room-name-input"
                className="block text-xs font-bold text-stone-100 sm:text-sm"
              >
                اسم الغرفة (إجباري)
              </label>
              <input
                id="mp-room-name-input"
                type="text"
                value={roomNameInput}
                onChange={(e) => {
                  setRoomNameInput(e.target.value);
                  if (roomNameError) setRoomNameError(null);
                }}
                placeholder="مثال: معركة الفلوجة - 1"
                maxLength={28}
                autoFocus
                className="w-full rounded-md border border-stone-500/50 bg-[#222624] px-3 py-2 text-sm font-bold text-stone-100 placeholder:text-stone-500 focus:border-amber-400 focus:outline-none"
              />
              {roomNameError && (
                <p
                  role="alert"
                  className="rounded border border-red-400/40 bg-red-500/15 px-2 py-1 text-xs font-bold text-red-300"
                >
                  {roomNameError}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={isConnecting}
                className="flex-1 rounded-md border border-amber-300 bg-gradient-to-l from-amber-500 via-amber-400 to-yellow-400 py-2.5 text-sm font-black text-stone-950 hover:brightness-110 cursor-pointer disabled:opacity-50"
              >
                تأكيد / دخول
              </button>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-md border border-stone-500/45 bg-[#232724] px-4 py-2.5 text-sm font-bold text-stone-300 hover:text-stone-100 cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
