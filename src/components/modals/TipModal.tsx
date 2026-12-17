import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Coins,
  History,
  Loader2,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import type { OnlinePlayerSummary, TipRecipientSummary, TipRecord, UserProfile } from '../../types';
import { formatGems } from '../../data/mockData';
import { playClick } from '../../lib/soundFx';
import { AvatarImage, GemIcon } from '../Icons';
import { ModalShell } from './ModalShell';

const MIN_TIP_GEMS = 1_000;
const PRESET_AMOUNTS = [
  { label: '10K', value: 10_000 },
  { label: '100K', value: 100_000 },
  { label: '1M', value: 1_000_000 },
  { label: '10M', value: 10_000_000 },
];

export interface TipSendPayload {
  recipientUid?: string;
  recipientUsername: string;
  amount: number;
  note?: string;
  idempotencyKey: string;
  announceInChat: boolean;
}

export interface TipSendResult {
  ok: boolean;
  error?: string;
  idempotentReplay?: boolean;
  tip?: TipRecord;
}

interface TipModalProps {
  open: boolean;
  onClose: () => void;
  user: UserProfile | null;
  onlinePlayers: OnlinePlayerSummary[];
  initialRecipient?: { uid?: string; username?: string } | null;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onSendTip: (payload: TipSendPayload) => Promise<TipSendResult>;
  onOpenAuth: () => void;
}

function generateTipIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `tip_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `tip_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
}

function formatTipTime(ms: number): string {
  if (!ms) return 'Just now';
  try {
    return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return 'Just now';
  }
}

export function TipModal({
  open,
  onClose,
  user,
  onlinePlayers,
  initialRecipient,
  getAuthHeaders,
  onSendTip,
  onOpenAuth,
}: TipModalProps) {
  const [tab, setTab] = useState<'send' | 'history'>('send');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRecipient, setSelectedRecipient] = useState<{
    uid?: string;
    username: string;
    avatarUrl?: string;
    level?: number;
    isOnline?: boolean;
  } | null>(null);
  const [amountInput, setAmountInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [announceInChat, setAnnounceInChat] = useState(true);
  const [recipients, setRecipients] = useState<TipRecipientSummary[]>([]);
  const [loadingRecipients, setLoadingRecipients] = useState(false);
  const [tipHistory, setTipHistory] = useState<TipRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Per-intent idempotency key: stays identical across double-clicks / retries until
  // recipient or amount changes or the tip completes cleanly.
  const idempotencyKeyRef = useRef<string>(generateTipIdempotencyKey());

  const rotateIdempotencyKey = () => {
    idempotencyKeyRef.current = generateTipIdempotencyKey();
  };

  // Sync initial recipient whenever modal opens
  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setTab('send');
    rotateIdempotencyKey();
    if (initialRecipient?.username) {
      const cleanName = initialRecipient.username.replace(/^@+/, '').trim();
      setSelectedRecipient({
        uid: initialRecipient.uid,
        username: cleanName,
        isOnline: onlinePlayers.some(
          (p) =>
            (initialRecipient.uid && p.uid === initialRecipient.uid) ||
            p.username.toLowerCase() === cleanName.toLowerCase()
        ),
      });
      setSearchQuery(cleanName);
    } else {
      setSelectedRecipient(null);
      setSearchQuery('');
    }
  }, [open, initialRecipient?.uid, initialRecipient?.username]);

  // Fetch matching recipients whenever modal opens or search changes
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoadingRecipients(true);
      try {
        const headers = await getAuthHeaders();
        const qs = new URLSearchParams();
        if (searchQuery.trim()) qs.set('q', searchQuery.trim());
        const res = await fetch(`/api/tips/recipients?${qs.toString()}`, {
          credentials: 'include',
          headers,
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data?.recipients)) {
          setRecipients(data.recipients as TipRecipientSummary[]);
        }
      } catch {
        // Ignore transient search error
      } finally {
        if (!cancelled) setLoadingRecipients(false);
      }
    }, searchQuery.trim() ? 150 : 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, searchQuery, getAuthHeaders]);

  // Fetch user's recent tip history when viewing history tab or after opening
  const loadTipHistory = async () => {
    if (!user) {
      setTipHistory([]);
      return;
    }
    setLoadingHistory(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/tips/history', {
        credentials: 'include',
        headers,
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data?.tips)) {
        setTipHistory(data.tips as TipRecord[]);
      }
    } catch {
      // Ignore transient error
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (!open || !user) return;
    void loadTipHistory();
  }, [open, user?.uid, tab]);

  const parsedAmount = useMemo(() => {
    const digitsOnly = amountInput.replace(/[^0-9]/g, '');
    if (!digitsOnly) return 0;
    const n = Number(digitsOnly);
    return Number.isSafeInteger(n) && n > 0 ? n : 0;
  }, [amountInput]);

  const effectiveRecipientName = (
    selectedRecipient?.username || searchQuery.replace(/^@+/, '').trim()
  ).trim();

  const availableGems = Math.max(0, Math.floor(user?.gems || 0));

  const setSafeAmount = (val: number) => {
    const clamped = Math.max(0, Math.floor(val));
    setAmountInput(clamped > 0 ? String(clamped) : '');
    setErrorMsg(null);
    setSuccessMsg(null);
    rotateIdempotencyKey();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!user) {
      onOpenAuth();
      return;
    }
    if (!effectiveRecipientName) {
      setErrorMsg('Select a player or enter their @username to tip.');
      return;
    }
    if (!Number.isSafeInteger(parsedAmount) || parsedAmount < MIN_TIP_GEMS) {
      setErrorMsg(`Minimum tip is ${formatGems(MIN_TIP_GEMS)} Gems.`);
      return;
    }
    if (parsedAmount > availableGems) {
      setErrorMsg(`Insufficient Gems. You have ${formatGems(availableGems)} Gems available.`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await onSendTip({
        recipientUid: selectedRecipient?.uid,
        recipientUsername: effectiveRecipientName,
        amount: parsedAmount,
        note: noteInput.trim() || undefined,
        idempotencyKey: idempotencyKeyRef.current,
        announceInChat,
      });

      if (!res.ok) {
        setErrorMsg(res.error || 'Could not complete tip transfer.');
        return;
      }

      const toName = res.tip?.toUsername || effectiveRecipientName;
      setSuccessMsg(
        `Sent ${formatGems(parsedAmount)} Gems to @${toName}!`
      );
      setAmountInput('');
      setNoteInput('');
      rotateIdempotencyKey();
      void loadTipHistory();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send tip.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell open={open} onClose={onClose} maxWidthClass="max-w-lg">
      {/* Header */}
      <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3 bg-[#0e1320]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400 shrink-0">
            <Send className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-white leading-tight truncate">
              Tip Players
            </h2>
            <p className="text-[11px] text-slate-400 truncate">
              Instant, server-verified Gem transfers · Zero fee
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Tip Modal"
          className="btn-surface w-8 h-8 rounded-lg text-slate-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Mode Tabs */}
      <div className="px-5 pt-3.5 flex items-center justify-between gap-2">
        <div className="inline-flex p-1 rounded-xl bg-[#0a0e17] border border-white/[0.07]">
          <button
            type="button"
            onClick={() => {
              playClick();
              setTab('send');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              tab === 'send'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Coins className="w-3.5 h-3.5" />
            <span>Send Tip</span>
          </button>
          <button
            type="button"
            onClick={() => {
              playClick();
              setTab('history');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              tab === 'history'
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/35'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Recent Tips</span>
          </button>
        </div>

        {user && (
          <div className="text-right">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Available Gems
            </p>
            <div className="inline-flex items-center gap-1.5 font-mono-num text-xs font-bold text-white">
              <GemIcon className="w-3.5 h-3.5" />
              <span data-testid="tip-available-gems">{formatGems(availableGems)}</span>
            </div>
          </div>
        )}
      </div>

      {tab === 'send' ? (
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {!user && (
            <div className="rounded-xl bg-sky-500/10 border border-sky-500/30 p-3.5 flex items-center justify-between gap-3">
              <p className="text-xs text-sky-200">
                Sign in with Discord or Roblox to send Gem tips to other players.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
                className="btn-primary px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                Sign In
              </button>
            </div>
          )}

          {/* Recipient Search + Quick Pick */}
          <div className="space-y-2">
            <label
              htmlFor="tip-recipient-input"
              className="flex items-center justify-between text-xs font-semibold text-slate-300"
            >
              <span>Recipient Player</span>
              {selectedRecipient && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRecipient(null);
                    setSearchQuery('');
                    rotateIdempotencyKey();
                  }}
                  className="text-[11px] text-sky-400 hover:text-sky-300 cursor-pointer"
                >
                  Change
                </button>
              )}
            </label>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="tip-recipient-input"
                data-testid="tip-recipient-input"
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSelectedRecipient(null);
                  setErrorMsg(null);
                  setSuccessMsg(null);
                  rotateIdempotencyKey();
                }}
                placeholder="Search or enter @username..."
                maxLength={40}
                className="w-full bg-[#090d16] border border-white/[0.1] focus:border-emerald-400/70 rounded-xl pl-9 pr-3 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none transition-colors"
              />
            </div>

            {selectedRecipient && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                <div className="flex items-center gap-2 min-w-0">
                  <UserCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-xs font-bold text-white truncate">
                    @{selectedRecipient.username}
                  </span>
                  {selectedRecipient.level ? (
                    <span className="text-[10px] font-mono-num font-bold text-amber-300 bg-amber-500/10 border border-amber-500/25 px-1.5 py-0.5 rounded">
                      Lvl {selectedRecipient.level}
                    </span>
                  ) : null}
                </div>
                {selectedRecipient.isOnline && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    Online
                  </span>
                )}
              </div>
            )}

            {/* Quick Recipient List */}
            {!selectedRecipient && (
              <div className="max-h-36 overflow-y-auto rounded-xl bg-[#090d16] border border-white/[0.07] divide-y divide-white/[0.05]">
                {loadingRecipients ? (
                  <div className="py-4 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Loading players...</span>
                  </div>
                ) : recipients.length === 0 ? (
                  <div className="py-4 px-3 text-center text-xs text-slate-400">
                    {searchQuery.trim()
                      ? `No matching players found for "${searchQuery.trim()}".`
                      : 'No other registered players yet. Type an exact @username to tip.'}
                  </div>
                ) : (
                  recipients.slice(0, 8).map((rec) => (
                    <button
                      key={rec.uid}
                      type="button"
                      onClick={() => {
                        playClick();
                        setSelectedRecipient({
                          uid: rec.uid,
                          username: rec.username,
                          avatarUrl: rec.avatarUrl,
                          level: rec.level,
                          isOnline: rec.isOnline,
                        });
                        setSearchQuery(rec.username);
                        setErrorMsg(null);
                        setSuccessMsg(null);
                        rotateIdempotencyKey();
                      }}
                      className="w-full px-3 py-2 hover:bg-white/[0.05] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarImage
                          src={rec.avatarUrl || undefined}
                          username={rec.username}
                          sizeClass="w-7 h-7"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">
                            @{rec.username}
                          </p>
                          <p className="text-[10px] font-mono-num text-slate-400">
                            Lvl {rec.level} · {rec.rank}
                          </p>
                        </div>
                      </div>
                      {rec.isOnline ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-1.5 py-0.5 rounded shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                          Online
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-500 shrink-0">Offline</span>
                      )}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Amount Input + Quick Presets */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="tip-amount-input" className="font-semibold text-slate-300">
                Gem Amount
              </label>
              <span className="font-mono-num text-[11px] text-slate-400">
                Min {formatGems(MIN_TIP_GEMS)}
              </span>
            </div>

            <div className="relative">
              <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                <GemIcon className="w-4 h-4" />
              </div>
              <input
                id="tip-amount-input"
                data-testid="tip-amount-input"
                type="text"
                inputMode="numeric"
                value={amountInput}
                onChange={(e) => {
                  const cleaned = e.target.value.replace(/[^0-9]/g, '').slice(0, 14);
                  setAmountInput(cleaned);
                  setErrorMsg(null);
                  setSuccessMsg(null);
                  rotateIdempotencyKey();
                }}
                placeholder="Enter whole Gems (e.g. 100000)"
                className="w-full bg-[#090d16] border border-white/[0.1] focus:border-emerald-400/70 rounded-xl pl-9 pr-20 py-2.5 font-mono-num text-sm font-bold text-white placeholder-slate-500 focus:outline-none transition-colors"
              />
              {parsedAmount > 0 && (
                <span className="absolute right-3 top-1/2 -translate-y-1/2 font-mono-num text-xs font-bold text-emerald-300 pointer-events-none">
                  {formatGems(parsedAmount)}
                </span>
              )}
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
              {PRESET_AMOUNTS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    playClick();
                    setSafeAmount(preset.value);
                  }}
                  className="btn-surface py-1.5 rounded-lg font-mono-num text-[11px] font-bold text-slate-200 hover:text-white cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                disabled={availableGems < MIN_TIP_GEMS}
                onClick={() => {
                  playClick();
                  setSafeAmount(Math.floor(availableGems * 0.25));
                }}
                className="btn-surface disabled:opacity-40 py-1.5 rounded-lg font-mono-num text-[11px] font-bold text-sky-300 cursor-pointer"
              >
                25%
              </button>
              <button
                type="button"
                disabled={availableGems < MIN_TIP_GEMS}
                onClick={() => {
                  playClick();
                  setSafeAmount(Math.floor(availableGems * 0.5));
                }}
                className="btn-surface disabled:opacity-40 py-1.5 rounded-lg font-mono-num text-[11px] font-bold text-sky-300 cursor-pointer"
              >
                50%
              </button>
              <button
                type="button"
                disabled={availableGems < MIN_TIP_GEMS}
                onClick={() => {
                  playClick();
                  setSafeAmount(availableGems);
                }}
                className="btn-surface disabled:opacity-40 py-1.5 rounded-lg font-mono-num text-[11px] font-bold text-amber-300 cursor-pointer"
              >
                MAX
              </button>
            </div>
          </div>

          {/* Optional Note + Chat Announcement */}
          <div className="space-y-2.5">
            <input
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value.slice(0, 80))}
              placeholder="Optional note (max 80 chars)..."
              maxLength={80}
              className="w-full bg-[#090d16] border border-white/[0.08] focus:border-sky-400/60 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none"
            />
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={announceInChat}
                onChange={(e) => setAnnounceInChat(e.target.checked)}
                className="rounded border-slate-600 bg-[#090d16] text-emerald-500 focus:ring-emerald-500"
              />
              <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Announce tip in Live Chat</span>
            </label>
          </div>

          {/* Feedback Banners */}
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-200"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-3.5 py-2.5 flex items-start gap-2 text-xs text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Anti-dupe info footer + Submit */}
          <div className="pt-1 space-y-2.5">
            <button
              type="submit"
              data-testid="tip-submit-btn"
              disabled={submitting || !user || parsedAmount < MIN_TIP_GEMS || !effectiveRecipientName}
              className="w-full btn-emerald disabled:opacity-45 disabled:cursor-not-allowed py-3 rounded-xl text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Processing Atomic Transfer...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>
                    {parsedAmount >= MIN_TIP_GEMS && effectiveRecipientName
                      ? `Send ${formatGems(parsedAmount)} Gems to @${effectiveRecipientName}`
                      : 'Send Gem Tip'}
                  </span>
                </>
              )}
            </button>
            <p className="flex items-center justify-center gap-1.5 text-[10px] text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400/80 shrink-0" />
              <span>Protected by atomic server locks &amp; unique transfer IDs. Tips do not count toward wager levels.</span>
            </p>
          </div>
        </form>
      ) : (
        <div className="p-5">
          {!user ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Sign in to view your sent and received tips.
            </div>
          ) : loadingHistory ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading tip history...</span>
            </div>
          ) : tipHistory.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <History className="w-6 h-6 mx-auto text-slate-500" />
              <p className="text-xs text-slate-400">No tips sent or received yet.</p>
            </div>
          ) : (
            <div className="max-h-80 overflow-y-auto divide-y divide-white/[0.06]">
              {tipHistory.map((tip) => {
                const isSent = tip.fromUid === user.uid;
                return (
                  <div
                    key={tip.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                          isSent
                            ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                            : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                        }`}
                      >
                        {isSent ? (
                          <ArrowUpRight className="w-4 h-4" />
                        ) : (
                          <ArrowDownLeft className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">
                          {isSent ? `Tipped @${tip.toUsername}` : `Tip from @${tip.fromUsername}`}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {formatTipTime(tip.createdAtMs)}
                          {tip.note ? ` · "${tip.note}"` : ''}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`font-mono-num text-xs font-bold shrink-0 ${
                        isSent ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {isSent ? '-' : '+'}
                      {formatGems(tip.amount)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </ModalShell>
  );
}
