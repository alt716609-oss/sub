import React, { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Coins,
  Crown,
  Eye,
  Filter,
  History,
  Plus,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import type { CoinflipGame } from '../types';
import { formatGems } from '../data/mockData';
import { COINFLIP_RUBY_IMG, COINFLIP_SAPPHIRE_IMG } from '../data/mediaAssets';
import { playClick } from '../lib/soundFx';
import { isBotMatch } from '../lib/testBot';
import { AvatarImage, GemIcon, PetThumbnail } from './Icons';

interface CoinflipViewProps {
  games: CoinflipGame[];
  currentUid?: string;
  canForceWin?: boolean;
  avatars: Record<number, string>;
  onCreateGame: () => void;
  onJoinGame: (game: CoinflipGame) => void;
  onForceWinGame?: (game: CoinflipGame) => void;
  onCancelGame: (game: CoinflipGame) => void;
  onViewGame: (game: CoinflipGame) => void;
}

export function CoinflipView({
  games,
  currentUid,
  canForceWin = false,
  avatars,
  onCreateGame,
  onJoinGame,
  onForceWinGame,
  onCancelGame,
  onViewGame,
}: CoinflipViewProps) {
  const [tab, setTab] = useState<'active' | 'history' | 'top-wins'>('active');
  const [waitingOnly, setWaitingOnly] = useState(false);
  const [sortDesc, setSortDesc] = useState(true);

  const displayedGames = useMemo(() => {
    let list = [...games];
    if (tab === 'active') {
      list = list.filter((g) => g.status !== 'completed');
      if (waitingOnly) {
        list = list.filter((g) => g.status === 'waiting');
      }
    } else if (tab === 'history') {
      list = list.filter((g) => g.status === 'completed');
    } else if (tab === 'top-wins') {
      list = list
        .filter((g) => g.status === 'completed')
        .sort((a, b) => b.totalValue - a.totalValue);
      return list;
    }

    list.sort((a, b) => (sortDesc ? b.totalValue - a.totalValue : a.totalValue - b.totalValue));
    return list;
  }, [games, tab, waitingOnly, sortDesc]);

  const activeCount = games.filter((g) => g.status !== 'completed').length;
  const totalActiveValue = games
    .filter((g) => g.status !== 'completed')
    .reduce((acc, g) => acc + g.totalValue, 0);
  const totalItems = games
    .filter((g) => g.status !== 'completed')
    .reduce(
      (acc, g) => acc + g.leftPlayer.pets.length + (g.rightPlayer?.pets.length || 0),
      0
    );

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-5 lg:p-6 space-y-5 pb-20 md:pb-8">
      {/* Pure PvP Coinflip Arena Banner */}
      <section className="vault-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="flex items-center -space-x-2.5 shrink-0">
            <img
              src={COINFLIP_RUBY_IMG}
              alt="Heads Ruby"
              className="w-11 h-11 rounded-full object-cover border-2 border-amber-300/80 shadow-md"
            />
            <img
              src={COINFLIP_SAPPHIRE_IMG}
              alt="Tails Sapphire"
              className="w-11 h-11 rounded-full object-cover border-2 border-sky-300/80 shadow-md"
            />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display text-xl font-bold text-white">PvP Coinflip Arena</h1>
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300">
                <ShieldCheck className="w-3 h-3" />
                100% PvP · 5% Tax
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Pick Heads (Ruby) or Tails (Sapphire) and wager PS99 Pets &amp; Gems against real players.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            playClick();
            onCreateGame();
          }}
          className="btn-emerald inline-flex items-center gap-2 text-xs sm:text-sm font-extrabold uppercase tracking-wide px-5 py-3 rounded-xl cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Create Coinflip</span>
        </button>
      </section>

      {/* Live Flip Ticker Strip */}
      {games.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {games.slice(0, 4).map((game) => (
            <button
              key={`cf-ticker-${game.id}`}
              type="button"
              onClick={() => {
                playClick();
                onViewGame(game);
              }}
              className="vault-card vault-card-interactive rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer text-left hover:border-sky-500/50"
            >
              <div className="flex items-center -space-x-2 shrink-0">
                <AvatarImage
                  src={game.leftPlayer.avatarUrl || avatars[game.leftPlayer.userId]}
                  username={game.leftPlayer.username}
                  sizeClass="w-7 h-7"
                />
                {game.rightPlayer ? (
                  <AvatarImage
                    src={game.rightPlayer.avatarUrl || avatars[game.rightPlayer.userId]}
                    username={game.rightPlayer.username}
                    sizeClass="w-7 h-7"
                  />
                ) : (
                  <div
                    className={`w-7 h-7 rounded-lg border flex items-center justify-center text-[11px] font-bold ${
                      game.creatorSide === 'Ruby'
                        ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                        : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                    }`}
                  >
                    ?
                  </div>
                )}
              </div>
              <div className="min-w-0 text-right">
                <div className="flex items-center justify-end gap-1">
                  <GemIcon className="w-3 h-3" />
                  <span className="font-mono-num text-xs font-bold text-white">
                    {formatGems(game.totalValue)}
                  </span>
                </div>
                <span
                  className={`text-[10px] font-semibold ${
                    game.status === 'waiting' ? 'text-emerald-400' : 'text-slate-400'
                  }`}
                >
                  {game.status === 'waiting'
                    ? `Open (${game.creatorSide === 'Ruby' ? 'Tails · Sapphire' : 'Heads · Ruby'})`
                    : `${game.winnerSide === 'Ruby' ? 'Heads' : 'Tails'} Won`}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              playClick();
              setTab('active');
            }}
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'active'
                ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                : 'bg-[#101724] border-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            <Coins className="w-3.5 h-3.5" />
            <span>Open &amp; Live</span>
          </button>
          <button
            type="button"
            onClick={() => {
              playClick();
              setTab(tab === 'history' ? 'active' : 'history');
            }}
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'history'
                ? 'bg-sky-500/15 border-sky-500/40 text-sky-400'
                : 'bg-[#101724] border-slate-800 text-slate-300 hover:text-white'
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
                : 'bg-[#101724] border-slate-800 text-slate-300 hover:text-white'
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
                : 'bg-[#101724] border-slate-800 text-slate-300 hover:text-white'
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
            className="inline-flex items-center gap-1.5 bg-[#101724] border border-slate-800 hover:border-slate-700 text-slate-200 text-xs font-semibold px-3.5 py-2.5 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowDownUp className="w-3.5 h-3.5 text-slate-400" />
            <span>{sortDesc ? 'Highest to Lowest' : 'Lowest to Highest'}</span>
          </button>
        </div>
      </div>

      {/* Stats Summary Line */}
      <div className="flex flex-wrap items-center gap-6 px-1 text-xs text-slate-400">
        <div className="flex items-center gap-1.5">
          <Coins className="w-4 h-4 text-sky-400" />
          <span className="font-mono-num font-bold text-white">{activeCount}</span>
          <span>Live PvP Coinflips</span>
        </div>
        <div className="flex items-center gap-1.5">
          <GemIcon className="w-3.5 h-3.5" />
          <span className="font-mono-num font-bold text-white">{formatGems(totalActiveValue)}</span>
          <span>Total Value</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="font-mono-num font-bold text-white">{totalItems}</span>
          <span>Vaulted Pets</span>
        </div>
      </div>

      {/* Coinflip Lobby List */}
      <div className="space-y-3">
        {displayedGames.length === 0 ? (
          <div className="vault-card rounded-2xl p-8 text-center space-y-3">
            <Coins className="w-7 h-7 text-slate-600 mx-auto" />
            <p className="text-sm font-semibold text-white">
              {games.length === 0
                ? 'No Live PvP Coinflips posted yet'
                : 'No Coinflip games match this filter.'}
            </p>
            <p className="text-xs text-slate-400">
              Create a 100% PvP Coinflip with Vault Pets or Gems so another player can join your flip.
            </p>
          </div>
        ) : (
          displayedGames.map((game) => {
            const botMatch = isBotMatch(game);
            const isCreator = Boolean(currentUid && game.createdByUid === currentUid && !botMatch);
            const oppositeSide = game.creatorSide === 'Ruby' ? 'Sapphire' : 'Ruby';
            const winnerName =
              game.winnerUid === game.leftPlayer.uid
                ? game.leftPlayer.username
                : game.rightPlayer?.username;

            return (
              <div
                key={game.id}
                className="vault-card vault-card-interactive animate-card-enter rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-sky-500/40"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="relative">
                      <AvatarImage
                        src={game.leftPlayer.avatarUrl || avatars[game.leftPlayer.userId]}
                        username={game.leftPlayer.username}
                        sizeClass="w-11 h-11"
                      />
                      <span
                        className={`absolute -bottom-1 -right-1 w-4 h-4 rounded-full border-2 border-[#101724] ${
                          game.creatorSide === 'Ruby' ? 'bg-rose-500' : 'bg-sky-500'
                        }`}
                        title={`${game.creatorSide} Side`}
                      />
                    </div>

                    <span className="text-xs font-bold text-slate-500">VS</span>

                    {game.rightPlayer ? (
                      <div className="relative">
                        <AvatarImage
                          src={game.rightPlayer.avatarUrl || avatars[game.rightPlayer.userId]}
                          username={game.rightPlayer.username}
                          sizeClass="w-11 h-11"
                        />
                        <span
                          className={`absolute -bottom-1 -right-1 w-4 h-4 rounded-full border-2 border-[#101724] ${
                            oppositeSide === 'Ruby' ? 'bg-rose-500' : 'bg-sky-500'
                          }`}
                          title={`${oppositeSide} Side`}
                        />
                      </div>
                    ) : (
                      <div
                        className={`w-11 h-11 rounded-lg border border-dashed flex items-center justify-center text-xs font-bold ${
                          oppositeSide === 'Ruby'
                            ? 'bg-rose-500/10 border-rose-500/40 text-rose-300'
                            : 'bg-sky-500/10 border-sky-500/40 text-sky-300'
                        }`}
                      >
                        {oppositeSide === 'Ruby' ? 'R' : 'S'}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto">
                    {game.leftPlayer.pets.slice(0, 3).map((pet, i) => (
                      <PetThumbnail key={`${game.id}-lp-${i}`} pet={pet} sizeClass="w-10 h-10" />
                    ))}
                    {game.leftPlayer.gemAmount > 0 && (
                      <div className="h-10 px-2.5 rounded-lg bg-[#080c14] border border-sky-500/30 flex items-center gap-1 shrink-0">
                        <GemIcon className="w-3.5 h-3.5" />
                        <span className="font-mono-num text-[11px] font-bold text-sky-300">
                          {formatGems(game.leftPlayer.gemAmount)}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <GemIcon className="w-4 h-4 shrink-0" />
                      <span className="font-mono-num text-base font-bold text-white">
                        {formatGems(game.totalValue)}
                      </span>
                      {botMatch && (
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border bg-amber-500/15 border-amber-400/40 text-amber-300">
                          Test Bot
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 truncate mt-0.5">
                      {game.leftPlayer.username} ({game.creatorSide})
                      {game.rightPlayer
                        ? ` vs ${game.rightPlayer.username} (${oppositeSide})`
                        : ' · Waiting'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between md:justify-end gap-4 shrink-0">
                  <div className="text-left md:text-right">
                    <p className="text-xs font-bold text-slate-300 tracking-wide">
                      50 / 50 PVP
                    </p>
                    <p className="font-mono-num text-xs mt-0.5">
                      {game.status === 'waiting' ? (
                        <span className="text-slate-400">
                          Open {oppositeSide === 'Ruby' ? 'Heads (Ruby)' : 'Tails (Sapphire)'} (±10%)
                        </span>
                      ) : (
                        <span className="text-emerald-400 font-semibold">
                          {winnerName} won ({game.winnerSide === 'Ruby' ? 'Heads' : 'Tails'})
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {game.status === 'waiting' && !isCreator && (
                      <button
                        type="button"
                        onClick={() => {
                          playClick();
                          onJoinGame(game);
                        }}
                        className={`text-xs font-extrabold uppercase tracking-wide px-4 py-2.5 rounded-xl cursor-pointer whitespace-nowrap ${
                          oppositeSide === 'Ruby' ? 'btn-ruby' : 'btn-primary'
                        }`}
                      >
                        Join {oppositeSide === 'Ruby' ? 'Heads' : 'Tails'}
                      </button>
                    )}
                    {game.status === 'waiting' && !isCreator && canForceWin && onForceWinGame && (
                      <button
                        type="button"
                        onClick={() => {
                          playClick();
                          onForceWinGame(game);
                        }}
                        className="btn-gold inline-flex items-center gap-1.5 text-slate-950 text-xs font-extrabold uppercase tracking-wide px-3.5 py-2.5 rounded-xl cursor-pointer whitespace-nowrap"
                      >
                        <Crown className="w-3.5 h-3.5" />
                        <span>Force Win</span>
                      </button>
                    )}
                    {game.status === 'waiting' && isCreator && (
                      <button
                        type="button"
                        onClick={() => {
                          playClick();
                          onCancelGame(game);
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
                        onViewGame(game);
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
          })
        )}
      </div>
    </div>
  );
}
