import React from 'react';
import { ArrowRight, Send } from 'lucide-react';
import type { DiceRoom, UserProfile } from '../../types';
import { formatGems } from '../../data/mockData';
import { computeLevelProgress } from '../../lib/arenaMath';
import { playClick } from '../../lib/soundFx';
import { AvatarImage, GemIcon } from '../Icons';
import { ModalShell } from './ModalShell';

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  profile: UserProfile | null;
  currentUid?: string;
  completedMatches: DiceRoom[];
  avatars: Record<number, string>;
  onViewMatch: (room: DiceRoom) => void;
  onOpenFullProfile?: () => void;
  onTipPlayer?: (recipient: { uid: string; username: string }) => void;
}

export function ProfileModal({
  open,
  onClose,
  profile,
  currentUid,
  completedMatches,
  avatars,
  onViewMatch,
  onOpenFullProfile,
  onTipPlayer,
}: ProfileModalProps) {
  if (!profile) return null;

  const avatarSrc = profile.avatarUrl || avatars[profile.id];
  const levelInfo = computeLevelProgress(profile.totalWagered);

  const userMatches = completedMatches
    .filter(
      (r) =>
        r.leftPlayer.uid === profile.uid ||
        r.rightPlayer?.uid === profile.uid ||
        r.leftPlayer.username === profile.username ||
        r.rightPlayer?.username === profile.username
    )
    .slice(0, 10);

  return (
    <ModalShell open={open} onClose={onClose} maxWidthClass="max-w-2xl">
      <div className="p-6 space-y-5">
        {/* Header with Avatar, Username, Level & Rank */}
        <div className="flex items-center justify-between gap-4 pr-6">
          <div className="flex items-center gap-3.5 min-w-0">
            <AvatarImage src={avatarSrc} username={profile.username} sizeClass="w-14 h-14" />
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-white truncate">
                {profile.username}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 font-mono-num">
                Lvl {levelInfo.level} ·{' '}
                <span
                  className={`font-semibold ${
                    profile.rank === 'Owner' ? 'text-amber-400' : 'text-sky-400'
                  }`}
                >
                  {profile.rank}
                </span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onTipPlayer && profile.uid && profile.uid !== currentUid && (
              <button
                type="button"
                onClick={() => {
                  playClick();
                  onClose();
                  onTipPlayer({ uid: profile.uid, username: profile.username });
                }}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300 hover:text-emerald-200 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Tip</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="text-xs font-semibold text-slate-400 hover:text-white px-3 py-1.5 rounded-lg bg-white/[0.06] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

        {/* XP Bar */}
        <div className="rounded-xl bg-[#0e121b] border border-white/[0.06] p-3.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-mono-num">
            <span className="font-bold text-slate-300">Level {levelInfo.level} / 200</span>
            <span className="text-amber-300 font-bold">{levelInfo.xpPercent}%</span>
          </div>
          <div className="w-full h-2 rounded-full bg-[#1a2030] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400"
              style={{ width: `${Math.max(4, levelInfo.xpPercent)}%` }}
            />
          </div>
          <p className="text-[11px] font-mono-num text-slate-400">
            {formatGems(levelInfo.remainingToNext)} to level {levelInfo.level + 1}
          </p>
        </div>

        {/* 6-Stat Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className="rounded-xl bg-[#0e121b] border border-white/[0.06] p-3.5">
            <p className="text-[11px] text-slate-400">Total wagered</p>
            <div className="flex items-center gap-1.5 mt-1">
              <GemIcon className="w-3.5 h-3.5" />
              <span className="font-mono-num text-base font-bold text-white">
                {formatGems(profile.totalWagered)}
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-[#0e121b] border border-white/[0.06] p-3.5">
            <p className="text-[11px] text-slate-400">Net profit</p>
            <div className="flex items-center gap-1.5 mt-1">
              <GemIcon className="w-3.5 h-3.5" />
              <span
                className={`font-mono-num text-base font-bold ${
                  profile.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatGems(profile.netProfit, true)}
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-[#0e121b] border border-white/[0.06] p-3.5">
            <p className="text-[11px] text-slate-400">Biggest win</p>
            <div className="flex items-center gap-1.5 mt-1">
              <GemIcon className="w-3.5 h-3.5" />
              <span className="font-mono-num text-base font-bold text-emerald-400">
                {formatGems(profile.biggestWin, true)}
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-[#0e121b] border border-white/[0.06] p-3.5">
            <p className="text-[11px] text-slate-400">Played</p>
            <p className="font-mono-num text-base font-bold text-white mt-1">{profile.played}</p>
          </div>

          <div className="rounded-xl bg-[#0e121b] border border-white/[0.06] p-3.5">
            <p className="text-[11px] text-slate-400">Won</p>
            <p className="font-mono-num text-base font-bold text-emerald-400 mt-1">
              {profile.won}
            </p>
          </div>

          <div className="rounded-xl bg-[#0e121b] border border-white/[0.06] p-3.5">
            <p className="text-[11px] text-slate-400">Lost</p>
            <p className="font-mono-num text-base font-bold text-rose-400 mt-1">{profile.lost}</p>
          </div>
        </div>

        {/* Real Completed Matches List */}
        <div>
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-sm font-bold text-white">Recent matches</h3>
            <span className="text-xs text-slate-400">Live completed wagers</span>
          </div>

          {userMatches.length === 0 ? (
            <div className="rounded-xl bg-[#0e121b] border border-white/[0.06] p-6 text-center text-xs text-slate-400">
              No completed matches yet.
            </div>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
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
                    className="rounded-xl bg-[#0e121b] border border-white/[0.06] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <AvatarImage
                        src={opponent?.avatarUrl || (opponent ? avatars[opponent.userId] : undefined)}
                        username={opponent?.username || 'Opponent'}
                        sizeClass="w-9 h-9"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">
                          vs <span className="text-sky-400">@{opponent?.username || 'Opponent'}</span>
                        </p>
                        <p className="text-[11px] text-slate-400 font-mono-num mt-0.5">
                          Wager {formatGems(wager)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {match.rounds.map((rd, i) => {
                        const roundWon = isLeft
                          ? rd.roundWinner === 'left'
                          : rd.roundWinner === 'right';
                        return (
                          <span
                            key={i}
                            title={roundWon ? 'Round Won' : 'Round Lost'}
                            className={`w-2.5 h-2.5 rounded-full ${
                              roundWon ? 'bg-emerald-400' : 'bg-rose-500'
                            }`}
                          />
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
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
                          onClose();
                          onViewMatch(match);
                        }}
                        className="bg-[#1b2232] hover:bg-[#242e44] border border-white/[0.08] text-xs font-semibold text-slate-200 px-3 py-1.5 rounded-lg cursor-pointer"
                      >
                        View
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {onOpenFullProfile && (
          <button
            type="button"
            onClick={() => {
              playClick();
              onClose();
              onOpenFullProfile();
            }}
            className="w-full inline-flex items-center justify-center gap-2 bg-[#1c2334] hover:bg-[#242d42] border border-white/[0.08] text-white text-xs font-extrabold uppercase tracking-wider py-3 rounded-xl transition-colors cursor-pointer"
          >
            <span>View Full Profile</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </ModalShell>
  );
}
