import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Crown,
  ExternalLink,
  Flame,
  LogIn,
  Search,
  ShoppingBag,
  Sparkles,
  Swords,
  Trophy,
  UserCheck,
  Zap,
} from 'lucide-react';
import type {
  ActivePage,
  CoinflipGame,
  DiceDuelMode,
  DiceRoom,
  JackpotRound,
  PetItem,
  UserProfile,
} from '../types';
import { formatGems } from '../data/mockData';
import {
  GAME_COINFLIP_IMG,
  GAME_DICE_IMG,
  GAME_JACKPOT_IMG,
  HERO_BANNER_IMG,
} from '../data/mediaAssets';
import { computeLevelProgress, filterAndSortRapPets } from '../lib/arenaMath';
import { getEffectiveRole } from '../lib/staffUtils';
import { playClick } from '../lib/soundFx';
import { AvatarImage, GemIcon, PetThumbnail } from './Icons';

interface HomeViewProps {
  user: UserProfile | null;
  isOwner: boolean;
  petRapTotal: number;
  avatars: Record<number, string>;
  rooms: DiceRoom[];
  coinflips: CoinflipGame[];
  activeJackpot: JackpotRound | null;
  liveRapPets: PetItem[];
  rapSource: 'biggames' | 'fallback';
  onNavigate: (page: ActivePage, duelMode?: DiceDuelMode) => void;
  onOpenProfile: () => void;
  onOpenAuth: () => void;
  onOpenDeposit: () => void;
  onOpenDiscordInfo: () => void;
  onOpenRules: () => void;
  onOpenSettings: () => void;
}

export function HomeView({
  user,
  isOwner,
  petRapTotal,
  avatars,
  rooms,
  coinflips,
  activeJackpot,
  liveRapPets,
  rapSource,
  onNavigate,
  onOpenProfile,
  onOpenAuth,
  onOpenDeposit,
  onOpenDiscordInfo,
  onOpenRules,
  onOpenSettings,
}: HomeViewProps) {
  const [rapSearch, setRapSearch] = useState('');
  const [rapRarity, setRapRarity] = useState<'All' | 'Titanic' | 'Huge' | 'Exclusive'>('All');

  const avatarSrc = user ? user.avatarUrl || avatars[user.id] : undefined;
  const levelInfo = computeLevelProgress(user?.totalWagered || 0);
  const effectiveRole = user ? getEffectiveRole(user) : 'Player';
  const roleTextColor =
    effectiveRole === 'Owner'
      ? 'text-amber-400'
      : effectiveRole === 'Admin'
        ? 'text-rose-400'
        : effectiveRole === 'Moderator'
          ? 'text-emerald-400'
          : effectiveRole === 'Helper'
            ? 'text-cyan-400'
            : effectiveRole === 'VIP'
              ? 'text-purple-400'
              : 'text-sky-400';

  const activeDuelsCount = rooms.filter((r) => r.status !== 'completed').length;
  const activeDuelsValue = rooms
    .filter((r) => r.status !== 'completed')
    .reduce((acc, r) => acc + r.totalValue, 0);

  const activeFlipsCount = coinflips.filter((g) => g.status !== 'completed').length;
  const activeFlipsValue = coinflips
    .filter((g) => g.status !== 'completed')
    .reduce((acc, g) => acc + g.totalValue, 0);

  const potValue = activeJackpot?.totalValue || 0;
  const potPlayers = activeJackpot ? new Set(activeJackpot.entries.map((e) => e.uid)).size : 0;

  const tickerPets = useMemo(() => liveRapPets.slice(0, 12), [liveRapPets]);
  const featuredPet = useMemo(() => {
    const withImg = liveRapPets.filter((p) => Boolean(p.imageUrl));
    return (
      withImg.find((p) => p.name.toLowerCase() === 'titanic cat') ||
      withImg.find((p) => p.name.toLowerCase().includes('balloon')) ||
      withImg[0] ||
      null
    );
  }, [liveRapPets]);
  const filteredRapPets = useMemo(
    () => filterAndSortRapPets(liveRapPets, rapSearch, rapRarity).slice(0, 12),
    [liveRapPets, rapSearch, rapRarity]
  );

  const scrollToRapCatalog = () => {
    const el = document.getElementById('rap-catalog');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="max-w-6xl mx-auto p-3.5 sm:p-5 space-y-4 pb-20 md:pb-10">
      {/* Top 1 Trillion Christmas / Weekly Wager Race Banner */}
      <section className="rounded-2xl bg-gradient-to-r from-[#1c212e] via-[#272219] to-[#19202e] border border-amber-400/25 px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/35 flex items-center justify-center shrink-0">
            <Trophy className="w-5 h-5 text-amber-300" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-extrabold uppercase tracking-wide text-amber-300">
              1 Trillion Christmas Wager Race
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Wager in any 99flip PvP mode to climb the live leaderboard. Top players win the prize pool.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            playClick();
            onNavigate('wager-race');
          }}
          className="btn-gold inline-flex items-center gap-1.5 font-extrabold text-xs px-4 py-2 rounded-xl cursor-pointer whitespace-nowrap shrink-0"
        >
          <span>View leaderboard</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </section>

      {/* Main Hero Grid: Welcome & Level Card + Live Arena Card */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 relative rounded-2xl overflow-hidden border border-white/[0.1] bg-[#0f1422] shadow-2xl">
          <img
            src={HERO_BANNER_IMG}
            alt="99flip Arena"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-right opacity-30 scale-[1.03]"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#090d16] via-[#0e1424]/92 to-[#10182b]/60"
          />
          <div
            aria-hidden="true"
            className="absolute inset-y-0 w-44 bg-gradient-to-r from-transparent via-white/8 to-transparent animate-hero-sheen pointer-events-none"
          />

          <div className="relative z-10 p-4 sm:p-5 flex flex-col justify-between h-full gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div className="max-w-lg space-y-2.5">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-sky-300 font-mono-num">
                  <span>{rapSource === 'biggames' ? 'Big Games RAP Live' : 'PS99 RAP Index'}</span>
                  <span className="text-slate-600">·</span>
                  <span>100% PvP Only</span>
                  <span className="text-slate-600">·</span>
                  <span className="text-emerald-300">Zero House Edge</span>
                </div>

                <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white uppercase leading-tight">
                  {user ? `Welcome Back to 99flip` : 'Welcome to 99flip'}
                </h1>
                <p className="text-xs sm:text-sm text-slate-300 max-w-md leading-relaxed">
                  Battle real players in Classic &amp; Color Dice Duels, Ruby vs Sapphire Coinflip, and Jackpot Vault with real PS99 pets &amp; Gems.
                </p>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      playClick();
                      user ? onOpenDeposit() : onOpenAuth();
                    }}
                    className="btn-emerald inline-flex items-center gap-2 font-extrabold text-xs uppercase tracking-wide px-4 py-2.5 rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    <Zap className="w-4 h-4" />
                    <span>{user ? 'Deposit' : 'Sign In & Play'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playClick();
                      scrollToRapCatalog();
                    }}
                    className="btn-primary inline-flex items-center gap-2 font-bold text-xs uppercase tracking-wide px-4 py-2.5 rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    <span>RAP Index</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playClick();
                      onNavigate('wager-race');
                    }}
                    className="btn-surface inline-flex items-center gap-2 font-bold text-xs uppercase tracking-wide px-4 py-2.5 rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    <Trophy className="w-4 h-4 text-amber-400" />
                    <span>Leaderboard</span>
                  </button>
                </div>
              </div>

              {featuredPet?.imageUrl && (
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    scrollToRapCatalog();
                  }}
                  title={`${featuredPet.name} (${formatGems(featuredPet.value)} RAP)`}
                  className="hidden sm:flex flex-col items-center gap-1.5 shrink-0 group cursor-pointer focus-visible:outline-none"
                >
                  <div className="relative w-28 h-28 flex items-center justify-center animate-gem-float">
                    <div
                      aria-hidden="true"
                      className="absolute inset-2 rounded-full bg-sky-400/20 blur-xl group-hover:bg-sky-400/35 transition-colors"
                    />
                    <img
                      src={featuredPet.imageUrl}
                      alt={featuredPet.name}
                      referrerPolicy="no-referrer"
                      className="relative w-24 h-24 rounded-2xl object-contain border border-sky-400/25 shadow-xl drop-shadow-[0_10px_20px_rgba(56,189,248,0.35)] group-hover:scale-105 transition-transform duration-200"
                    />
                  </div>
                  <span className="font-mono-num text-[10px] font-bold text-slate-300 group-hover:text-white whitespace-nowrap">
                    {featuredPet.name}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right Hero Column: Live PvP Status + Discord CTA */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          <div className="vault-card rounded-2xl p-5 flex-1 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                  Live PvP Tables
                </span>
                <span className="font-mono-num text-[11px] text-amber-300">5% Event Tax</span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl bg-[#0e121b] border border-white/[0.06] p-3">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">Active Tables</p>
                  <p className="font-mono-num text-lg font-extrabold text-white mt-0.5">
                    {activeDuelsCount + activeFlipsCount + (potPlayers > 0 ? 1 : 0)}
                  </p>
                </div>
                <div className="rounded-xl bg-[#0e121b] border border-white/[0.06] p-3">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">Live Pot</p>
                  <p className="font-mono-num text-lg font-extrabold text-amber-300 mt-0.5">
                    {formatGems(activeDuelsValue + activeFlipsValue + potValue)}
                  </p>
                </div>
              </div>

              {user && (
                <div className="rounded-xl bg-[#0e121b] border border-white/[0.06] px-3.5 py-2.5 flex items-center justify-between text-xs">
                  <span className="text-slate-400">Vault Balance</span>
                  <span className="font-mono-num font-bold text-emerald-400">
                    {formatGems(user.gems + petRapTotal)}
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                playClick();
                onOpenDiscordInfo();
              }}
              className="btn-discord w-full inline-flex items-center justify-center gap-2 font-bold text-xs px-4 py-3 rounded-xl cursor-pointer"
            >
              <span>Join 99flip Discord</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Restored Welcome / Player Profile Banner Card */}
      <section className="rounded-2xl bg-[#101724] border border-slate-800/90 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-5 shadow-xl">
        {user ? (
          <>
            <div className="flex items-center gap-4 min-w-0 flex-1">
              <div className="relative shrink-0">
                <AvatarImage src={avatarSrc} username={user.username} sizeClass="w-16 h-16" />
              </div>
              <div className="min-w-0 flex-1 max-w-md">
                <p className="text-xs text-slate-400">Welcome to 99flip,</p>
                <div className="flex items-center gap-2 mt-0.5">
                  <h2 className="font-display text-lg font-bold text-white truncate">
                    {user.username}
                  </h2>
                  {isOwner && (
                    <Crown className="w-4 h-4 text-amber-400 shrink-0" aria-label="Site Owner" />
                  )}
                  {user.isVerified && (
                    <UserCheck
                      className="w-4 h-4 text-sky-400 shrink-0"
                      aria-label="Verified Account"
                    />
                  )}
                </div>

                <div className="mt-2.5">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className={`font-semibold ${roleTextColor}`}>{effectiveRole}</span>
                    <span className="font-mono-num text-slate-300 font-semibold">
                      Lvl {levelInfo.level}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-500 to-blue-400 transition-all duration-300"
                      style={{ width: `${Math.max(0, Math.min(100, levelInfo.xpPercent))}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 mt-1 font-mono-num">
                    <span>
                      {levelInfo.xpPercent}% to Lvl {levelInfo.level + 1}
                    </span>
                    <span className="inline-flex items-center gap-1 text-amber-300">
                      <GemIcon className="w-3 h-3" />
                      RAP: {formatGems(petRapTotal)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0 self-start sm:self-center flex-wrap">
              <button
                type="button"
                onClick={() => {
                  playClick();
                  onOpenProfile();
                }}
                className="bg-[#172133] hover:bg-[#1f2d45] border border-slate-700 text-slate-100 text-sm font-semibold px-5 py-2.5 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                View profile
              </button>
            </div>
          </>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 w-full">
            <div>
              <p className="text-xs text-slate-400">Welcome to 99flip,</p>
              <h2 className="font-display text-lg font-bold text-white mt-0.5">
                Sign in &amp; Link Roblox to Track Your Level &amp; RAP
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Sign in with Discord or Roblox to sync your Gems, Pets, Level progress, and Arena stats.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                playClick();
                onOpenAuth();
              }}
              className="inline-flex items-center gap-2 bg-[#172133] hover:bg-[#1f2d45] border border-slate-700 text-slate-100 text-sm font-semibold px-5 py-2.5 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
            >
              <LogIn className="w-4 h-4 text-sky-400" />
              <span>Sign In</span>
            </button>
          </div>
        )}
      </section>

      {/* Live PS99 Big Games RAP Ticker Strip */}
      {tickerPets.length > 0 && (
        <div className="vault-card rounded-xl py-2.5 overflow-hidden">
          <div className="flex items-center w-max animate-marquee">
            {[...tickerPets, ...tickerPets].map((pet, idx) => (
              <div
                key={`mq-${pet.id}-${idx}`}
                className="flex items-center gap-2.5 px-4 border-r border-white/[0.06] shrink-0"
              >
                <PetThumbnail pet={pet} sizeClass="w-7 h-7" />
                <span className="text-xs font-semibold text-slate-200 whitespace-nowrap">
                  {pet.name}
                </span>
                <span className="font-mono-num text-xs font-bold text-amber-300 whitespace-nowrap">
                  {formatGems(pet.value)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3-Card PvP Arena Modes Grid (Strictly existing 99flip games) */}
      <section className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="w-5 h-5 text-rose-500" />
            <h2 className="font-display text-lg font-bold text-white">PvP Arena Modes</h2>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => {
                playClick();
                onNavigate('dice-duels', 'color');
              }}
              className="text-purple-300 hover:text-purple-200 font-semibold cursor-pointer"
            >
              Open Color Dice →
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => {
              playClick();
              onNavigate('dice-duels', 'classic');
            }}
            className="group vault-card vault-card-interactive text-left rounded-2xl hover:border-rose-500/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
          >
            <div className="relative h-36 sm:h-40 overflow-hidden bg-[#10141f]">
              <img
                src={GAME_DICE_IMG}
                alt="Dice Duels"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#161b26] via-[#161b26]/25 to-transparent"
              />
              <span className="absolute top-3 left-3 text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-md bg-rose-500/20 border border-rose-500/40 text-rose-300 backdrop-blur-sm">
                Classic &amp; Color Dice
              </span>
            </div>
            <div className="p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold text-white">Dice Duels</h3>
                <p className="text-xs text-slate-400 mt-0.5 truncate">
                  {activeDuelsCount > 0
                    ? `${activeDuelsCount} Live · ${formatGems(activeDuelsValue)} Pot`
                    : 'Auto-roll Classic & Color Dice PvP'}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-400 group-hover:translate-x-0.5 transition-transform shrink-0">
                Play <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              playClick();
              onNavigate('coinflip');
            }}
            className="group vault-card vault-card-interactive text-left rounded-2xl hover:border-sky-500/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            <div className="relative h-36 sm:h-40 overflow-hidden bg-[#10141f]">
              <img
                src={GAME_COINFLIP_IMG}
                alt="Coinflip"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#161b26] via-[#161b26]/25 to-transparent"
              />
              <span className="absolute top-3 left-3 text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-md bg-sky-500/20 border border-sky-500/40 text-sky-300 backdrop-blur-sm">
                1v1 PvP Flip
              </span>
            </div>
            <div className="p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold text-white">Coinflip</h3>
                <p className="text-xs text-slate-400 mt-0.5 truncate">
                  {activeFlipsCount > 0
                    ? `${activeFlipsCount} Open · ${formatGems(activeFlipsValue)} Pot`
                    : 'Ruby vs Sapphire 3D PvP toss'}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-sky-400 group-hover:translate-x-0.5 transition-transform shrink-0">
                Play <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              playClick();
              onNavigate('jackpot');
            }}
            className="group vault-card vault-card-interactive text-left rounded-2xl hover:border-amber-500/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 sm:col-span-2 lg:col-span-1"
          >
            <div className="relative h-36 sm:h-40 overflow-hidden bg-[#10141f]">
              <img
                src={GAME_JACKPOT_IMG}
                alt="Jackpot Vault"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#161b26] via-[#161b26]/25 to-transparent"
              />
              <span className="absolute top-3 left-3 text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-md bg-amber-500/20 border border-amber-500/40 text-amber-300 backdrop-blur-sm">
                Multi-Player PvP Pot
              </span>
            </div>
            <div className="p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold text-white">Jackpot Vault</h3>
                <p className="text-xs text-slate-400 mt-0.5 truncate">
                  {potValue > 0
                    ? `${potPlayers} Players · ${formatGems(potValue)} Pot`
                    : 'Live multi-player PvP prize reel'}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-400 group-hover:translate-x-0.5 transition-transform shrink-0">
                Play <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </button>
        </div>
      </section>

      {/* Searchable Live Big Games RAP Catalog */}
      {liveRapPets.length > 0 && (
        <section id="rap-catalog" className="space-y-3.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <h2 className="font-display text-base font-bold text-white">
                Live Big Games RAP Index
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 min-w-[140px] sm:flex-none">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={rapSearch}
                  onChange={(e) => setRapSearch(e.target.value)}
                  placeholder="Search Huge / Titanic..."
                  className="bg-[#161b26] border border-white/[0.08] focus:border-blue-500 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none w-full sm:w-52"
                />
              </div>

              <div className="flex items-center bg-[#161b26] border border-white/[0.08] rounded-lg p-0.5 text-[11px] font-semibold">
                {(['All', 'Titanic', 'Huge'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => {
                      playClick();
                      setRapRarity(tab);
                    }}
                    className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                      rapRarity === tab
                        ? 'bg-blue-500/20 text-blue-300'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  playClick();
                  user ? onOpenDeposit() : onOpenAuth();
                }}
                className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer ml-1"
              >
                Deposit Pets →
              </button>
            </div>
          </div>

          {filteredRapPets.length === 0 ? (
            <div className="vault-card rounded-xl p-8 text-center text-xs text-slate-400">
              No PS99 pets match &quot;{rapSearch}&quot;.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {filteredRapPets.map((pet) => (
                <div
                  key={`showcase-${pet.id}`}
                  className="vault-card rounded-xl p-3 flex flex-col items-center text-center gap-2 hover:border-white/15 transition-colors"
                >
                  <PetThumbnail pet={pet} sizeClass="w-12 h-12" />
                  <div className="w-full min-w-0">
                    <p className="text-xs font-bold text-white truncate">{pet.name}</p>
                    <p className="text-[10px] text-slate-400">{pet.rarity}</p>
                  </div>
                  <div className="inline-flex items-center gap-1 font-mono-num text-xs font-bold text-amber-300">
                    <GemIcon className="w-3 h-3 shrink-0" />
                    <span>{formatGems(pet.value)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Multi-Column Site Footer matching Video */}
      <footer className="mt-8 rounded-2xl bg-[#131722] border border-white/[0.06] p-6 sm:p-7 space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-6">
          <div className="col-span-2 md:col-span-2 space-y-2.5">
            <div className="flex items-center gap-2">
              <Swords className="w-5 h-5 text-sky-400" />
              <span className="font-display text-lg font-extrabold text-white">
                99<span className="text-sky-400">flip</span>
              </span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed max-w-sm">
              99flip is a 100% PvP Pet Simulator 99 arena for Dice Duels, Color Dice, Coinflip, and Jackpot Vault. Independently operated and not affiliated with BIG Games or Roblox Corporation.
            </p>
            <p className="text-[11px] text-slate-500">
              Tickets &amp; support: <span className="text-slate-300 font-medium">99flip Discord</span>
            </p>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-300">Games</h3>
            <ul className="space-y-1.5 text-xs text-slate-400">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('dice-duels', 'classic')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Dice Duels
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('dice-duels', 'color')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Color Dice
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('coinflip')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Coinflip
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('jackpot')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Jackpot Vault
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-300">Platform</h3>
            <ul className="space-y-1.5 text-xs text-slate-400">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('rewards')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Promo Codes
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('wager-race')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  1T Wager Race
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('fairness')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Provably Fair
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={scrollToRapCatalog}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  PS99 RAP Index
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-300">Community</h3>
            <ul className="space-y-1.5 text-xs text-slate-400">
              <li>
                <button
                  type="button"
                  onClick={onOpenDiscordInfo}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Discord Server
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenRules}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Chat Rules
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Preferences
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => (user ? onOpenProfile() : onOpenAuth())}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  {user ? 'Your Profile' : 'Sign In'}
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-4 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>© {new Date().getFullYear()} 99flip. All rights reserved.</span>
          <span>PS99 Pets &amp; Gems · 100% Player vs Player</span>
        </div>
      </footer>
    </div>
  );
}
