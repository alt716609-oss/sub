import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Gift,
  History,
  Loader2,
  LogIn,
  LogOut,
  ShieldCheck,
  Swords,
  Trophy,
  UserCheck,
  Wallet,
} from 'lucide-react';
import type { DiceRoom, LeaderboardEntry, UserProfile } from '../types';
import { formatGems } from '../data/mockData';
import { computeLevelProgress } from '../lib/arenaMath';
import { playClick } from '../lib/soundFx';
import { AvatarImage, GemIcon } from './Icons';

const PRIZE_TIERS = [20_000_000_000, 12_000_000_000, 8_000_000_000, 4_500_000_000, 2_500_000_000, 1_500_000_000];

export function WagerRaceView({
  leaderboard,
  avatars,
}: {
  leaderboard: LeaderboardEntry[];
  avatars: Record<number, string>;
}) {
  return (
    <div className="max-w-4xl mx-auto p-5 lg:p-6 space-y-5 pb-20 md:pb-8">
      <div className="vault-card rounded-2xl p-6">
        <div className="flex items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-5 h-5 text-amber-400" />
            <div>
              <h1 className="font-display text-xl font-bold text-white">1T Weekly Wager Race</h1>
              <p className="text-xs text-slate-400">Live player standings synced from verified arena wagers</p>
            </div>
          </div>
          <span className="font-mono-num text-sm font-bold text-amber-400">Live Season</span>
        </div>

        {leaderboard.length === 0 ? (
          <div className="rounded-xl bg-[#0e121b] border border-white/[0.06] p-10 text-center space-y-3">
            <Trophy className="w-7 h-7 text-slate-600 mx-auto" />
            <p className="text-sm font-semibold text-white">No wagers recorded yet</p>
            <p className="text-xs text-slate-400">
              Play Live PvP Dice Duels, Coinflip, or Jackpot to climb the weekly 99flip leaderboard.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {leaderboard.map((row, idx) => {
              const rank = idx + 1;
              const prize = PRIZE_TIERS[idx] || 0;
              const lvl = computeLevelProgress(row.totalWagered).level;
              return (
                <div key={row.uid} className="py-3.5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span
                      className={`w-7 text-center font-mono-num text-sm font-bold ${
                        rank === 1
                          ? 'text-amber-400'
                          : rank === 2
                            ? 'text-slate-200'
                            : rank === 3
                              ? 'text-orange-400'
                              : 'text-slate-500'
                      }`}
                    >
                      #{rank}
                    </span>
                    <AvatarImage
                      src={row.avatarUrl || avatars[row.robloxId]}
                      username={row.username}
                      sizeClass="w-9 h-9"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{row.username}</p>
                      <p className="text-xs text-slate-400 font-mono-num">Lvl {lvl}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-6 shrink-0 text-right font-mono-num">
                    <div>
                      <p className="text-[11px] text-slate-400">Wagered</p>
                      <p className="text-sm font-bold text-white">{formatGems(row.totalWagered)}</p>
                    </div>
                    {prize > 0 && (
                      <div>
                        <p className="text-[11px] text-slate-400">Prize</p>
                        <p className="text-sm font-bold text-emerald-400">{formatGems(prize)}</p>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function FairnessView() {
  const [serverSeed, setServerSeed] = useState('');
  const [clientSeed, setClientSeed] = useState('');
  const [nonce, setNonce] = useState('1');
  const [hash, setHash] = useState('');

  const computeHash = async () => {
    if (!serverSeed.trim() || !clientSeed.trim()) return;
    const msg = `${serverSeed}:${clientSeed}:${nonce}`;
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(msg));
    const hex = Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    setHash(hex);
  };

  return (
    <div className="max-w-3xl mx-auto p-5 lg:p-6 space-y-5 pb-20 md:pb-8">
      <div className="vault-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-emerald-400" />
          <h1 className="font-display text-xl font-bold text-white">Provably Fair Verifier</h1>
        </div>
        <p className="text-xs text-slate-400 leading-relaxed">
          Every Dice Duel, Color Dice, Coinflip, and Jackpot Vault round commits a SHA-256 server seed hash before outcomes are drawn. Verify any round outcome below using standard Web Crypto SHA-256.
        </p>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Server Seed</label>
            <input
              type="text"
              value={serverSeed}
              onChange={(e) => setServerSeed(e.target.value)}
              placeholder="Paste server seed..."
              className="w-full bg-[#0e121b] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs font-mono-num text-white focus:outline-none focus:border-blue-500"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Client Seed</label>
              <input
                type="text"
                value={clientSeed}
                onChange={(e) => setClientSeed(e.target.value)}
                placeholder="Paste client seed..."
                className="w-full bg-[#0e121b] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs font-mono-num text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Nonce</label>
              <input
                type="text"
                value={nonce}
                onChange={(e) => setNonce(e.target.value)}
                className="w-full bg-[#0e121b] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs font-mono-num text-white focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={computeHash}
            className="btn-primary text-white text-xs font-bold px-5 py-2.5 rounded-xl cursor-pointer"
          >
            Compute SHA-256 Hash
          </button>
          {hash && (
            <div className="p-3 rounded-xl bg-[#0e121b] border border-emerald-500/30 font-mono-num text-xs text-emerald-300 break-all">
              {hash}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function RewardsView({
  onRedeemCode,
}: {
  onRedeemCode: (code: string) => Promise<{ ok: boolean; message: string }>;
}) {
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || submitting) return;
    setSubmitting(true);
    try {
      const res = await onRedeemCode(code.trim());
      setFeedback(res);
      if (res.ok) setCode('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto p-5 lg:p-6 space-y-5 pb-20 md:pb-8">
      <div className="vault-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Gift className="w-5 h-5 text-emerald-400" />
          <h1 className="font-display text-xl font-bold text-white">Promo Codes &amp; Rewards</h1>
        </div>
        <p className="text-xs text-slate-400">
          Enter an active 99flip promo code created by the Owner to claim Gems directly to your account.
        </p>
        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Enter promo code..."
            className="flex-1 bg-[#0e121b] border border-white/[0.08] rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
          />
          <button
            type="submit"
            disabled={submitting}
            className="btn-emerald disabled:opacity-50 text-slate-950 text-sm font-extrabold px-5 py-2.5 rounded-xl cursor-pointer inline-flex items-center gap-1.5"
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Redeem</span>
          </button>
        </form>
        {feedback && (
          <div
            className={`p-3 rounded-xl border text-xs font-medium flex items-center gap-2 ${
              feedback.ok
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            {feedback.ok && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>{feedback.message}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function ProfileFullView({
  profile,
  isOwnProfile,
  petRapTotal,
  completedMatches,
  avatars,
  onBack,
  onOpenWallet,
  onOpenAuth,
  onViewMatch,
  onLogout,
}: {
  profile: UserProfile | null;
  isOwnProfile: boolean;
  petRapTotal: number;
  completedMatches: DiceRoom[];
  avatars: Record<number, string>;
  onBack: () => void;
  onOpenWallet: () => void;
  onOpenAuth: () => void;
  onViewMatch: (room: DiceRoom) => void;
  onLogout: () => void;
}) {
  const [copiedLink, setCopiedLink] = useState(false);

  if (!profile) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <div className="vault-card rounded-2xl p-8 text-center space-y-4">
          <h1 className="font-display text-xl font-bold text-white">Sign In to View Profile</h1>
          <p className="text-xs text-slate-400">
            Connect with Discord or Roblox Bio Verification to track your level, profit ratio, and full match history.
          </p>
          <button
            type="button"
            onClick={() => {
              playClick();
              onOpenAuth();
            }}
            className="btn-primary inline-flex items-center gap-2 text-white text-xs font-bold px-5 py-2.5 rounded-xl cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign In</span>
          </button>
        </div>
      </div>
    );
  }

  const avatarSrc = profile.avatarUrl || avatars[profile.id];
  const levelInfo = computeLevelProgress(profile.totalWagered);
  const totalWonValue = Math.max(0, Math.round(profile.totalWagered + profile.netProfit));
  const plRatio =
    profile.totalWagered > 0 ? Math.max(0, totalWonValue / profile.totalWagered).toFixed(2) : '0.00';
  const winRate = profile.played > 0 ? Math.round((profile.won / profile.played) * 100) : 0;

  const userMatches = completedMatches
    .filter(
      (r) =>
        r.leftPlayer.uid === profile.uid ||
        r.rightPlayer?.uid === profile.uid ||
        r.leftPlayer.username === profile.username ||
        r.rightPlayer?.username === profile.username
    )
    .slice(0, 15);

  const handleCopyProfileLink = () => {
    const url = `${window.location.origin}/?player=${encodeURIComponent(profile.username)}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const scrollToMatches = () => {
    const el = document.getElementById('profile-match-history');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-5 lg:p-6 space-y-5 pb-20 md:pb-8">
      {/* Header Identity Card */}
      <section className="vault-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={() => {
                playClick();
                onBack();
              }}
              aria-label="Back to Home"
              className="w-9 h-9 rounded-xl bg-[#0e121b] border border-white/[0.08] hover:border-white/20 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <AvatarImage src={avatarSrc} username={profile.username} sizeClass="w-16 h-16" />

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display text-xl sm:text-2xl font-extrabold text-white truncate">
                  {profile.username}
                </h1>
                <span className="font-mono-num text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-400/15 border border-amber-400/35 text-amber-300">
                  {levelInfo.level}
                </span>
                {profile.rank === 'Owner' && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/35 text-amber-300">
                    <Crown className="w-3 h-3" />
                    Owner
                  </span>
                )}
                {profile.isVerified && (
                  <UserCheck className="w-4 h-4 text-sky-400 shrink-0" />
                )}
              </div>
              <p className="text-xs text-slate-400 mt-1">
                @{profile.robloxUsername || profile.username} ·{' '}
                {profile.verificationMethod || 'Verified Player'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                playClick();
                scrollToMatches();
              }}
              className="btn-surface inline-flex items-center gap-1.5 text-slate-200 text-xs font-bold uppercase tracking-wide px-3.5 py-2 rounded-xl cursor-pointer"
            >
              <History className="w-3.5 h-3.5 text-sky-400" />
              <span>Game History</span>
            </button>

            <button
              type="button"
              onClick={() => {
                playClick();
                handleCopyProfileLink();
              }}
              className="btn-surface inline-flex items-center gap-1.5 text-slate-200 text-xs font-bold uppercase tracking-wide px-3.5 py-2 rounded-xl cursor-pointer"
            >
              {copiedLink ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span>{copiedLink ? 'Copied Link' : 'Copy Profile Link'}</span>
            </button>

            {isOwnProfile && (
              <button
                type="button"
                onClick={() => {
                  playClick();
                  onLogout();
                }}
                className="btn-ruby inline-flex items-center gap-1.5 text-white text-xs font-bold uppercase tracking-wide px-3.5 py-2 rounded-xl cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Log Out</span>
              </button>
            )}
          </div>
        </div>

        {/* Level XP Progress Bar */}
        <div className="rounded-xl bg-[#0e121b] border border-white/[0.06] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-mono-num">
            <span className="font-bold uppercase tracking-wider text-slate-300">
              Level {levelInfo.level} / 200 · XP Wagered
            </span>
            <span className="font-bold text-amber-300">{levelInfo.xpPercent}%</span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-[#1a2030] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-400 via-yellow-400 to-emerald-400 transition-all duration-300"
              style={{ width: `${Math.max(3, levelInfo.xpPercent)}%` }}
            />
          </div>
          <p className="text-[11px] font-mono-num text-slate-400">
            {formatGems(levelInfo.remainingToNext)} Gems wagered to reach Level {levelInfo.level + 1}
          </p>
        </div>

        {/* 6 Detailed Stat Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <div className="rounded-xl bg-[#0e121b] border border-white/[0.06] p-4 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Wagered</p>
            <div className="flex items-center gap-1.5 font-mono-num text-xl font-extrabold text-white">
              <GemIcon className="w-4 h-4" />
              <span>{formatGems(profile.totalWagered)}</span>
            </div>
            <p className="text-[11px] text-slate-500">Lifetime value entered into PvP</p>
          </div>

          <div className="rounded-xl bg-[#0e121b] border border-white/[0.06] p-4 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Matches Played</p>
            <p className="font-mono-num text-xl font-extrabold text-white">{profile.played}</p>
            <p className="text-[11px] text-slate-500">
              {profile.won} won · {profile.lost} lost
            </p>
          </div>

          <div className="rounded-xl bg-[#0e121b] border border-white/[0.06] p-4 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Won</p>
            <div className="flex items-center gap-1.5 font-mono-num text-xl font-extrabold text-emerald-400">
              <GemIcon className="w-4 h-4" />
              <span>{formatGems(totalWonValue)}</span>
            </div>
            <p className="text-[11px] text-slate-500">Payouts from winning matches</p>
          </div>

          <div className="rounded-xl bg-[#0e121b] border border-white/[0.06] p-4 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Profit</p>
            <div className="flex items-center gap-1.5 font-mono-num text-xl font-extrabold">
              <GemIcon className="w-4 h-4" />
              <span className={profile.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                {formatGems(profile.netProfit, true)}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">Total won minus total wagered</p>
          </div>

          <div className="rounded-xl bg-[#0e121b] border border-white/[0.06] p-4 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Profit / Loss Ratio</p>
            <p className="font-mono-num text-xl font-extrabold text-sky-300">{plRatio}x</p>
            <p className="text-[11px] text-slate-500">Return factor across all matches</p>
          </div>

          <div className="rounded-xl bg-[#0e121b] border border-white/[0.06] p-4 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Win / Loss</p>
            <p className="font-mono-num text-xl font-extrabold text-white">
              {profile.won} - {profile.lost}
            </p>
            <p className="text-[11px] text-emerald-400 font-semibold">{winRate}% win rate</p>
          </div>
        </div>

        {/* Vault Balance & Withdraw Readiness Banner */}
        <div className="rounded-xl bg-[#0e121b] border border-white/[0.06] p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Vault Status &amp; Wager Requirement
            </p>
            <p className="text-sm font-bold text-white mt-0.5">
              None · <span className="text-emerald-400">Ready to withdraw anytime</span>
            </p>
            {isOwnProfile && (
              <p className="text-xs text-slate-400 mt-0.5 font-mono-num">
                Gems: {formatGems(profile.gems)} · Pets RAP: {formatGems(petRapTotal)}
              </p>
            )}
          </div>

          {isOwnProfile && (
            <button
              type="button"
              onClick={() => {
                playClick();
                onOpenWallet();
              }}
              className="btn-emerald inline-flex items-center gap-1.5 text-slate-950 text-xs font-extrabold uppercase tracking-wide px-4 py-2.5 rounded-xl cursor-pointer"
            >
              <Wallet className="w-4 h-4" />
              <span>Open Wallet</span>
            </button>
          )}
        </div>
      </section>

      {/* Match History Section */}
      <section id="profile-match-history" className="vault-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Swords className="w-4 h-4 text-sky-400" />
            <h2 className="font-display text-base font-bold text-white">Recent PvP Matches</h2>
          </div>
          <span className="text-xs text-slate-400 font-mono-num">
            {userMatches.length} recent
          </span>
        </div>

        {userMatches.length === 0 ? (
          <div className="rounded-xl bg-[#0e121b] border border-white/[0.06] p-8 text-center text-xs text-slate-400">
            No completed matches recorded yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {userMatches.map((match) => {
              const isLeft =
                match.leftPlayer.uid === profile.uid ||
                match.leftPlayer.username === profile.username;
              const opponent = isLeft ? match.rightPlayer : match.leftPlayer;
              const won = isLeft
                ? match.leftScore > match.rightScore
                : match.rightScore > match.leftScore;
              const wager = isLeft
                ? match.leftPlayer.wagerValue
                : match.rightPlayer?.wagerValue || 0;
              const netResult = won ? wager : -wager;

              return (
                <div
                  key={match.id}
                  className="rounded-xl bg-[#0e121b] border border-white/[0.06] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <AvatarImage
                      src={opponent?.avatarUrl || (opponent ? avatars[opponent.userId] : undefined)}
                      username={opponent?.username || 'Opponent'}
                      sizeClass="w-10 h-10"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">
                        vs <span className="text-sky-400">@{opponent?.username || 'Opponent'}</span>
                      </p>
                      <p className="text-[11px] text-slate-400 font-mono-num">
                        {(match.mode || 'classic') === 'color' ? 'Color Dice' : 'Classic Dice'} · Wager{' '}
                        {formatGems(wager)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right font-mono-num">
                      <p
                        className={`text-[10px] font-bold uppercase ${
                          netResult >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {netResult >= 0 ? 'Profit' : 'Loss'}
                      </p>
                      <p
                        className={`text-xs font-bold ${
                          netResult >= 0 ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {formatGems(netResult, true)}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        playClick();
                        onViewMatch(match);
                      }}
                      className="btn-surface text-xs font-bold text-slate-200 px-3.5 py-2 rounded-lg cursor-pointer"
                    >
                      View
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
