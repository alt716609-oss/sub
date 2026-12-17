import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Crown,
  Dices,
  Eye,
  Filter,
  History,
  Palette,
  Plus,
  ShieldCheck,
  Swords,
  Trophy,
} from 'lucide-react';
import type { DiceColor, DiceDuelMode, DiceRoom } from '../types';
import { formatGems } from '../data/mockData';
import { playClick } from '../lib/soundFx';
import { isBotMatch } from '../lib/testBot';
import { AvatarImage, GemIcon, PetThumbnail } from './Icons';

interface DiceDuelsViewProps {
  rooms: DiceRoom[];
  currentUid?: string;
  canForceWin?: boolean;
  avatars: Record<number, string>;
  initialModeFilter?: 'all' | DiceDuelMode;
  onCreateRoom: (mode?: DiceDuelMode) => void;
  onJoinRoom: (room: DiceRoom) => void;
  onForceWinRoom?: (room: DiceRoom) => void;
  onCancelRoom: (room: DiceRoom) => void;
  onViewRoom: (room: DiceRoom) => void;
  onOpenFairness?: () => void;
}

const COLOR_DOT_BG: Record<DiceColor, string> = {
  Red: 'bg-rose-500',
  Green: 'bg-emerald-500',
  Purple: 'bg-purple-500',
  Blue: 'bg-sky-500',
  Gold: 'bg-amber-400',
  Cyan: 'bg-cyan-400',
};

export function DiceDuelsView({
  rooms,
  currentUid,
  canForceWin = false,
  avatars,
  initialModeFilter = 'all',
  onCreateRoom,
  onJoinRoom,
  onForceWinRoom,
  onCancelRoom,
  onViewRoom,
  onOpenFairness,
}: DiceDuelsViewProps) {
  const [tab, setTab] = useState<'active' | 'history' | 'top-wins'>('active');
  const [modeFilter, setModeFilter] = useState<'all' | DiceDuelMode>(initialModeFilter);
  const [waitingOnly, setWaitingOnly] = useState(false);
  const [sortDesc, setSortDesc] = useState(true);

  useEffect(() => {
    setModeFilter(initialModeFilter);
  }, [initialModeFilter]);

  const displayedRooms = useMemo(() => {
    let list = [...rooms];

    if (modeFilter !== 'all') {
      list = list.filter((r) => (r.mode || 'classic') === modeFilter);
    }

    if (tab === 'active') {
      list = list.filter((r) => r.status !== 'completed');
      if (waitingOnly) {
        list = list.filter((r) => r.status === 'waiting');
      }
    } else if (tab === 'history') {
      list = list.filter((r) => r.status === 'completed');
    } else if (tab === 'top-wins') {
      list = list.filter((r) => r.status === 'completed').sort((a, b) => b.totalValue - a.totalValue);
      return list;
    }

    list.sort((a, b) => (sortDesc ? b.totalValue - a.totalValue : a.totalValue - b.totalValue));
    return list;
  }, [rooms, tab, modeFilter, waitingOnly, sortDesc]);

  const openRooms = useMemo(
    () => displayedRooms.filter((r) => r.status !== 'completed'),
    [displayedRooms]
  );
  const recentRooms = useMemo(
    () =>
      tab === 'active'
        ? rooms
            .filter((r) => r.status === 'completed' && (modeFilter === 'all' || (r.mode || 'classic') === modeFilter))
            .slice(0, 10)
        : displayedRooms,
    [rooms, displayedRooms, tab, modeFilter]
  );

  const activeRoomsCount = rooms.filter((r) => r.status !== 'completed').length;
  const totalActiveValue = rooms
    .filter((r) => r.status !== 'completed')
    .reduce((acc, r) => acc + r.totalValue, 0);

  const renderRoomRow = (room: DiceRoom) => {
    const botMatch = isBotMatch(room);
    const isCreator = Boolean(currentUid && room.createdByUid === currentUid && !botMatch);
    const isColorMode = (room.mode || 'classic') === 'color';
    const leftGems =
      room.leftPlayer.gemAmount ??
      (room.leftPlayer.pets.length === 0 ? room.leftPlayer.wagerValue : 0);

    return (
      <div
        key={room.id}
        className={`vault-card vault-card-interactive animate-card-enter rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
          isColorMode ? 'hover:border-purple-500/45' : 'hover:border-sky-500/45'
        }`}
      >
        <div className="flex items-center gap-4 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <AvatarImage
              src={room.leftPlayer.avatarUrl || avatars[room.leftPlayer.userId]}
              username={room.leftPlayer.username}
              sizeClass="w-11 h-11"
            />
            <span className="text-xs font-bold text-slate-500">VS</span>
            {room.rightPlayer ? (
              <AvatarImage
                src={room.rightPlayer.avatarUrl || avatars[room.rightPlayer.userId]}
                username={room.rightPlayer.username}
                sizeClass="w-11 h-11"
              />
            ) : (
              <div className="w-11 h-11 rounded-lg bg-[#0e121b] border border-dashed border-white/15 flex items-center justify-center text-sm font-bold text-slate-500">
                ?
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {room.leftPlayer.pets.slice(0, 3).map((pet, i) => (
              <PetThumbnail key={`${room.id}-lp-${i}`} pet={pet} sizeClass="w-10 h-10" />
            ))}
            {leftGems > 0 && (
              <div className="h-10 px-2.5 rounded-lg bg-[#0e121b] border border-sky-500/30 flex items-center gap-1 shrink-0">
                <GemIcon className="w-3.5 h-3.5" />
                <span className="font-mono-num text-[11px] font-bold text-sky-300">
                  {formatGems(leftGems)}
                </span>
              </div>
            )}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <GemIcon className="w-4 h-4 shrink-0" />
                <span className="font-mono-num text-base font-bold text-white">
                  {formatGems(room.leftPlayer.wagerValue)}
                </span>
              </div>
              <span
                className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${
                  isColorMode
                    ? 'bg-purple-500/15 border-purple-500/40 text-purple-300'
                    : 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                }`}
              >
                {isColorMode ? 'Color Dice' : 'Classic'}
              </span>
              {botMatch && (
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border bg-amber-500/15 border-amber-400/40 text-amber-300">
                  Test Bot
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-400 truncate mt-0.5">
              <span className="truncate">
                {room.leftPlayer.username}
                {room.rightPlayer ? ` vs ${room.rightPlayer.username}` : ' · Waiting'}
              </span>
              {isColorMode && room.leftPlayer.colors && (
                <span className="inline-flex items-center gap-1 shrink-0">
                  {room.leftPlayer.colors.map((c) => (
                    <span
                      key={`lc-${c}`}
                      title={c}
                      className={`w-2.5 h-2.5 rounded-full ${COLOR_DOT_BG[c]}`}
                    />
                  ))}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between md:justify-end gap-4 shrink-0">
          <div className="text-left md:text-right">
            <p className="text-xs font-bold text-slate-300 tracking-wide">
              FIRST TO {room.firstTo}
            </p>
            <p className="font-mono-num text-xs text-slate-400 mt-0.5">
              {room.status === 'waiting'
                ? 'Open Slot (±10%)'
                : room.status === 'live'
                  ? `Auto-Rolling · ${room.leftScore}-${room.rightScore}`
                  : `Score ${room.leftScore} - ${room.rightScore}`}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {room.status === 'waiting' && !isCreator && (
              <button
                type="button"
                onClick={() => {
                  playClick();
                  onJoinRoom(room);
                }}
                className="btn-emerald text-xs font-extrabold uppercase tracking-wide px-4 py-2.5 rounded-xl cursor-pointer whitespace-nowrap"
              >
                Join
              </button>
            )}
            {room.status === 'waiting' && !isCreator && canForceWin && onForceWinRoom && (
              <button
                type="button"
                onClick={() => {
                  playClick();
                  onForceWinRoom(room);
                }}
                className="btn-gold inline-flex items-center gap-1.5 text-slate-950 text-xs font-extrabold uppercase tracking-wide px-3.5 py-2.5 rounded-xl cursor-pointer whitespace-nowrap"
              >
                <Crown className="w-3.5 h-3.5" />
                <span>Force Win</span>
              </button>
            )}
            {room.status === 'waiting' && isCreator && (
              <button
                type="button"
                onClick={() => {
                  playClick();
                  onCancelRoom(room);
                }}
                className="bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-xs font-semibold px-3.5 py-2.5 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                playClick();
                onViewRoom(room);
              }}
              className="btn-surface inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide px-3.5 py-2.5 rounded-xl cursor-pointer whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>View</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-5 lg:p-6 space-y-5 pb-20 md:pb-8">
      {/* Header matching Video */}
      <section className="vault-card rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-purple-500/15 border border-purple-500/35 flex items-center justify-center shrink-0">
            {modeFilter === 'color' ? (
              <Palette className="w-6 h-6 text-purple-400" />
            ) : (
              <Dices className="w-6 h-6 text-rose-400" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display text-xl font-bold text-white">
                {modeFilter === 'color'
                  ? 'Color Dice'
                  : modeFilter === 'classic'
                    ? 'Classic Dice Duels'
                    : 'Dice Duels & Color Dice'}
              </h1>
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300">
                <ShieldCheck className="w-3 h-3" />
                100% PvP · 5% Tax
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Pick your colors or roll classic high-sum with PS99 Pets &amp; Gems. Matches auto-roll live.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onOpenFairness && (
            <button
              type="button"
              onClick={() => {
                playClick();
                onOpenFairness();
              }}
              className="inline-flex items-center gap-1.5 bg-[#1a2030] hover:bg-[#232b40] border border-white/[0.08] text-slate-200 text-xs font-bold uppercase tracking-wide px-3.5 py-2.5 rounded-xl transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Fairness</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              playClick();
              onCreateRoom(modeFilter === 'color' ? 'color' : 'classic');
            }}
            className="btn-emerald inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide px-4 py-2.5 rounded-xl cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Create Game</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playClick();
              onCreateRoom(modeFilter === 'color' ? 'classic' : 'color');
            }}
            className="btn-surface inline-flex items-center gap-1.5 !border-purple-500/40 !text-purple-200 text-xs font-bold px-3.5 py-2.5 rounded-xl cursor-pointer whitespace-nowrap"
          >
            <Palette className="w-4 h-4 text-purple-400" />
            <span>{modeFilter === 'color' ? 'Create Classic' : 'Create Color'}</span>
          </button>
        </div>
      </section>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-[#161b26] border border-white/[0.07] rounded-xl p-1 text-xs font-semibold">
            {(
              [
                { id: 'all', label: 'All Modes' },
                { id: 'classic', label: 'Classic' },
                { id: 'color', label: 'Color Dice' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  playClick();
                  setModeFilter(opt.id);
                }}
                className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  modeFilter === opt.id
                    ? opt.id === 'color'
                      ? 'bg-purple-500/20 text-purple-300'
                      : 'bg-blue-500/20 text-blue-300'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              playClick();
              setTab(tab === 'history' ? 'active' : 'history');
            }}
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'history'
                ? 'bg-sky-500/15 border-sky-500/40 text-sky-400'
                : 'bg-[#161b26] border-white/[0.07] text-slate-300 hover:text-white'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>History</span>
          </button>
          <button
            type="button"
            onClick={() => {
              playClick();
              setTab(tab === 'top-wins' ? 'active' : 'top-wins');
            }}
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'top-wins'
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-400'
                : 'bg-[#161b26] border-white/[0.07] text-slate-300 hover:text-white'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>Top Wins</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              playClick();
              setTab('active');
              setWaitingOnly((w) => !w);
            }}
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
              waitingOnly
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                : 'bg-[#161b26] border-white/[0.07] text-slate-300 hover:text-white'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Waiting Only</span>
          </button>
          <button
            type="button"
            onClick={() => {
              playClick();
              setSortDesc((s) => !s);
            }}
            className="inline-flex items-center gap-1.5 bg-[#161b26] border border-white/[0.07] hover:border-white/15 text-slate-200 text-xs font-semibold px-3.5 py-2.5 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowDownUp className="w-3.5 h-3.5 text-slate-400" />
            <span>{sortDesc ? 'Highest First' : 'Lowest First'}</span>
          </button>
        </div>
      </div>

      {/* OPEN GAMES Section */}
      {tab === 'active' && (
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Open Games ({openRooms.length})
            </h2>
            <span className="font-mono-num text-xs text-slate-400">
              {activeRoomsCount} Active · {formatGems(totalActiveValue)} Pot
            </span>
          </div>

          {openRooms.length === 0 ? (
            <div className="vault-card rounded-2xl p-8 text-center space-y-2">
              <Swords className="w-7 h-7 text-slate-600 mx-auto" />
              <p className="text-sm font-bold text-white">No open games</p>
              <p className="text-xs text-slate-400">
                Create a game and wait for another player to match your wager.
              </p>
            </div>
          ) : (
            <div className="space-y-3">{openRooms.map(renderRoomRow)}</div>
          )}
        </section>
      )}

      {/* RECENT GAMES Section */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            {tab === 'top-wins' ? 'Top Wins' : 'Recent Games'} ({recentRooms.length})
          </h2>
        </div>

        {recentRooms.length === 0 ? (
          <div className="vault-card rounded-2xl p-6 text-center text-xs text-slate-400">
            No completed games recorded yet.
          </div>
        ) : (
          <div className="space-y-3">{recentRooms.map(renderRoomRow)}</div>
        )}
      </section>
    </div>
  );
}
