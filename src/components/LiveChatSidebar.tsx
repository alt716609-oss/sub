import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Clock,
  Crown,
  Loader2,
  MessageSquare,
  Reply,
  Send,
  Smile,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type { ChatMessage, RainPoolState, UserProfile } from '../types';
import { formatGems } from '../data/mockData';
import { playClick } from '../lib/soundFx';
import { formatMuteRemaining, isUserActivelyMuted } from '../lib/staffUtils';
import { AvatarImage, GemIcon } from './Icons';

interface LiveChatSidebarProps {
  messages: ChatMessage[];
  user: UserProfile | null;
  avatars: Record<number, string>;
  rainPool: RainPoolState;
  joiningRain?: boolean;
  onJoinRain: () => void;
  onSendMessage: (text: string, replyTo?: { username: string; snippet: string }) => void;
  onInspectPlayer: (username: string, uid: string, userId: number, isOwner?: boolean) => void;
  onOpenRules: () => void;
  onOpenAuth: () => void;
  onCloseDrawer?: () => void;
  onlineCount?: number;
}

const QUICK_EMOJIS = ['🔥', '💎', '🎲', '👑', '😭', 'GG', '🍀', '🤝'];

function formatCountdownMmSs(targetMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function LiveChatSidebar({
  messages,
  user,
  avatars,
  rainPool,
  joiningRain = false,
  onJoinRain,
  onSendMessage,
  onInspectPlayer,
  onOpenRules,
  onOpenAuth,
  onCloseDrawer,
  onlineCount = 1,
}: LiveChatSidebarProps) {
  const [input, setInput] = useState('');
  const [replyTo, setReplyTo] = useState<{ username: string; snippet: string } | null>(null);
  const [slowmodeLeft, setSlowmodeLeft] = useState(0);
  const [ignoredUsers, setIgnoredUsers] = useState<string[]>([]);
  const [showEmoji, setShowEmoji] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const feedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [messages.length]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (slowmodeLeft <= 0) return;
    const timer = setInterval(() => {
      setSlowmodeLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [slowmodeLeft]);

  const activelyMuted = isUserActivelyMuted(user, nowMs);
  const isBanned = Boolean(user?.isBanned);
  const chatBlocked = activelyMuted || isBanned;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    if (chatBlocked) return;
    const trimmed = input.trim();
    if (!trimmed || slowmodeLeft > 0) return;
    onSendMessage(trimmed, replyTo || undefined);
    setInput('');
    setReplyTo(null);
    setSlowmodeLeft(3);
    setShowEmoji(false);
  };

  const visibleMessages = messages.filter((m) => !ignoredUsers.includes(m.username));
  const countdownText = formatCountdownMmSs(rainPool.endsAtMs, nowMs);

  return (
    <aside className="w-[min(88vw,340px)] sm:w-80 xl:w-[340px] shrink-0 bg-[#0c101b]/95 backdrop-blur-md border-l border-white/[0.08] flex flex-col h-full">
      {/* Chat Header */}
      <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-sky-400" />
          <h2 className="font-display text-sm font-bold text-white">Live Chat</h2>
          <span
            title={`${Math.max(1, onlineCount)} online now`}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-500/30 text-[10px] font-mono-num font-bold text-emerald-300"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span data-testid="chat-online-count">{Math.max(1, onlineCount)}</span>
            <span className="font-sans font-semibold text-emerald-200/85">online</span>
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400 font-mono-num">
          <button
            type="button"
            onClick={onOpenRules}
            className="text-[11px] font-semibold text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            Rules
          </button>
          {onCloseDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              aria-label="Close Live Chat"
              className="lg:hidden w-7 h-7 rounded-lg bg-[#1c2230] hover:bg-[#252d40] text-slate-300 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Owner-Only Rain Pool Card (hidden when inactive) */}
      {rainPool.active && rainPool.potGems > 0 && rainPool.endsAtMs > nowMs && (
        <div className="p-3 border-b border-white/[0.06]">
          <div className="rounded-xl bg-gradient-to-br from-[#23264a] via-[#1b2038] to-[#151a2b] border border-amber-400/35 p-3 shadow-lg space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span className="font-display text-xs font-extrabold uppercase tracking-wide text-white">
                    {formatGems(rainPool.potGems)} Owner Rain
                  </span>
                </div>
                <div className="flex items-center gap-2 mt-1 text-[11px] text-indigo-200/80 font-mono-num">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3 text-sky-300" />
                    Drops in {countdownText}
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3 h-3 text-indigo-300" />
                    {rainPool.participantsCount}
                  </span>
                </div>
              </div>

              <GemIcon className="w-6 h-6 shrink-0" />
            </div>

            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] text-indigo-200/75 truncate">
                {rainPool.startedBy
                  ? `Hosted by @${rainPool.startedBy}`
                  : rainPool.lastWinnerUsername
                    ? `Last winner: @${rainPool.lastWinnerUsername}`
                    : 'Free Owner Gems drop'}
              </p>
              <button
                type="button"
                onClick={() => {
                  playClick();
                  if (!user) {
                    onOpenAuth();
                  } else if (!rainPool.joined) {
                    onJoinRain();
                  }
                }}
                disabled={joiningRain || rainPool.joined}
                className={`inline-flex items-center gap-1 text-[11px] font-bold px-3 py-1.5 rounded-lg cursor-pointer shrink-0 ${
                  rainPool.joined
                    ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-300'
                    : 'btn-gold'
                }`}
              >
                {joiningRain ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : rainPool.joined ? (
                  <Check className="w-3 h-3" />
                ) : null}
                <span>{rainPool.joined ? 'Entered' : 'Join'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Messages Feed */}
      <div ref={feedRef} className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
        {visibleMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4">
            <MessageSquare className="w-7 h-7 text-slate-600 mb-2" />
            <p className="text-xs font-semibold text-slate-300">No chat messages yet</p>
            <p className="text-[11px] text-slate-500 mt-1">
              Sign in with Discord or Roblox and start the live community chat.
            </p>
          </div>
        ) : (
          visibleMessages.map((msg) => {
            const avatarSrc = msg.avatarUrl || avatars[msg.userId];
            const displayLevel = msg.level > 0 ? msg.level : 1;
            return (
              <div
                key={msg.id}
                className={`group rounded-xl p-2.5 transition-colors border ${
                  msg.isAnnouncement
                    ? 'bg-amber-500/10 border-amber-500/35'
                    : 'bg-[#171c28] hover:bg-[#1d2333] border-white/[0.05]'
                }`}
              >
                {msg.replyTo && (
                  <div className="mb-1.5 pl-2 border-l border-slate-600 text-[11px] text-slate-400 truncate">
                    Replied to <span className="text-sky-400 font-medium">@{msg.replyTo.username}</span>{' '}
                    {msg.replyTo.snippet}
                  </div>
                )}

                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    onClick={() => onInspectPlayer(msg.username, msg.uid, msg.userId, msg.isOwner)}
                    className="cursor-pointer shrink-0"
                  >
                    <AvatarImage src={avatarSrc} username={msg.username} sizeClass="w-8 h-8" />
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[10px] font-bold font-mono-num px-1.5 py-0.5 rounded bg-[#232a3b] text-slate-300 shrink-0">
                          {displayLevel}
                        </span>
                        {msg.isOwner && (
                          <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-label="Owner" />
                        )}
                        <button
                          type="button"
                          onClick={() => onInspectPlayer(msg.username, msg.uid, msg.userId, msg.isOwner)}
                          className="text-xs font-bold hover:underline truncate cursor-pointer"
                          style={{ color: msg.isOwner ? '#fbbf24' : msg.rankColor }}
                        >
                          {msg.username}
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] text-slate-500 font-mono-num">{msg.timestamp}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setReplyTo({
                              username: msg.username,
                              snippet: msg.text.slice(0, 36),
                            })
                          }
                          title={`Reply to ${msg.username}`}
                          className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 text-slate-400 hover:text-sky-400 transition-opacity cursor-pointer"
                        >
                          <Reply className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-slate-200 mt-1 leading-relaxed break-words">
                      {msg.text}
                    </p>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Chat Composer */}
      <div className="p-3 border-t border-white/[0.06] bg-[#0e121c]">
        {replyTo && (
          <div className="mb-2 px-2.5 py-1.5 rounded-lg bg-[#192030] border border-white/[0.08] flex items-center justify-between text-xs text-slate-300">
            <span className="truncate">
              Replying to <strong className="text-sky-400">@{replyTo.username}</strong>
            </span>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {showEmoji && (
          <div className="mb-2 p-2 rounded-lg bg-[#192030] border border-white/[0.08] flex items-center justify-between gap-1">
            {QUICK_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => setInput((prev) => `${prev}${prev ? ' ' : ''}${em}`)}
                className="px-1.5 py-1 rounded hover:bg-white/[0.08] text-xs cursor-pointer transition-colors"
              >
                {em}
              </button>
            ))}
          </div>
        )}

        {chatBlocked && (
          <div className="mb-2 rounded-lg bg-rose-500/10 border border-rose-500/35 px-3 py-2 text-[11px] text-rose-300">
            {isBanned ? (
              <p>
                <strong>Account Suspended:</strong> {user?.banReason || 'Banned by staff.'}
              </p>
            ) : (
              <p>
                <strong>Muted ({formatMuteRemaining(user?.mutedUntilMs, nowMs)}):</strong>{' '}
                {user?.muteReason || 'Chat access temporarily restricted.'}
              </p>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <div className="relative flex-1">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={180}
              disabled={chatBlocked}
              placeholder={
                !user
                  ? 'Sign in to chat...'
                  : isBanned
                    ? 'Account suspended'
                    : activelyMuted
                      ? 'You are muted in chat'
                      : 'Enter message...'
              }
              className="w-full bg-[#171d2c] border border-white/[0.08] focus:border-blue-500 disabled:opacity-50 rounded-xl pl-3 pr-9 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none transition-colors"
            />
            <button
              type="button"
              disabled={chatBlocked}
              onClick={() => setShowEmoji((s) => !s)}
              aria-label="Toggle emoji picker"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 disabled:opacity-40 cursor-pointer"
            >
              <Smile className="w-4 h-4" />
            </button>
          </div>
          <button
            type="submit"
            disabled={chatBlocked || slowmodeLeft > 0 || (Boolean(user) && input.trim().length === 0)}
            aria-label="Send message"
            className="btn-primary w-10 h-10 rounded-xl disabled:bg-[#1a2030] disabled:bg-none disabled:border-white/[0.08] disabled:shadow-none disabled:text-slate-500 flex items-center justify-center cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>

        <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
          <span className="font-mono-num">
            {isBanned
              ? 'Suspended'
              : activelyMuted
                ? `Muted (${formatMuteRemaining(user?.mutedUntilMs, nowMs)})`
                : slowmodeLeft > 0
                  ? `Send again in ${slowmodeLeft}s`
                  : 'Ready to chat'}
          </span>
          <button
            type="button"
            onClick={onOpenRules}
            className="flex items-center gap-1 text-slate-400 hover:text-slate-200 cursor-pointer transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Chat Rules</span>
          </button>
        </div>

        {ignoredUsers.length > 0 && (
          <button
            type="button"
            onClick={() => setIgnoredUsers([])}
            className="mt-1 text-[11px] text-sky-400 hover:underline cursor-pointer"
          >
            Clear ignored list
          </button>
        )}
      </div>
    </aside>
  );
}
