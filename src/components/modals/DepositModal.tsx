import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  Mail,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldCheck,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { PetItem, SiteConfig, TradeRequest } from '../../types';
import { DISCORD_INVITE_URL, formatGems } from '../../data/mockData';
import {
  fetchDiscordConfigStatus,
  prepareDirectDiscordTabFlow,
  type DiscordConfigStatus,
  type DiscordSessionPayload,
} from '../../lib/discordOAuth';
import {
  DEPOSIT_CHECKING_SECONDS,
  DEPOSIT_MAIL_TIMER_SECONDS,
  canClickDepositDone,
  computeCheckingProgressPercent,
  formatCountdownClock,
} from '../../lib/depositTimer';
import { lookupRobloxAccount } from '../../lib/robloxAuth';
import { AvatarImage, GemIcon, PetThumbnail } from '../Icons';
import { ModalShell } from './ModalShell';

interface DepositModalProps {
  open: boolean;
  onClose: () => void;
  siteConfig: SiteConfig;
  robloxUsername: string;
  discordId?: string;
  discordUsername?: string;
  discordGuildJoined?: boolean;
  discordGuildJoinError?: string | null;
  liveRapPets: PetItem[];
  userTrades: TradeRequest[];
  onVerifyDiscord: () => Promise<void>;
  onDiscordSessionConnected?: (payload: DiscordSessionPayload) => Promise<void> | void;
  onRetryGuildJoin?: () => Promise<void>;
  onCreateDepositRequest: (
    items: PetItem[],
    gemAmount: number,
    note: string
  ) => Promise<{ ticketUrl?: string | null; ticketError?: string | null } | void>;
  onCancelTrade: (tradeId: string) => Promise<void>;
}

const GEM_PRESETS = [
  { label: '10M', value: 10_000_000 },
  { label: '50M', value: 50_000_000 },
  { label: '100M', value: 100_000_000 },
  { label: '500M', value: 500_000_000 },
  { label: '1B', value: 1_000_000_000 },
];

export function DepositModal({
  open,
  onClose,
  siteConfig,
  robloxUsername,
  discordId,
  discordUsername,
  discordGuildJoined,
  discordGuildJoinError,
  liveRapPets,
  userTrades,
  onVerifyDiscord,
  onDiscordSessionConnected,
  onRetryGuildJoin,
  onCreateDepositRequest,
  onCancelTrade,
}: DepositModalProps) {
  const [step, setStep] = useState<'select' | 'send' | 'checking' | 'not_found'>('select');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [gemInput, setGemInput] = useState('0');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [mailSecondsLeft, setMailSecondsLeft] = useState(DEPOSIT_MAIL_TIMER_SECONDS);
  const [checkingSecondsLeft, setCheckingSecondsLeft] = useState(DEPOSIT_CHECKING_SECONDS);
  const [ticketRequestDone, setTicketRequestDone] = useState(false);
  const [verifyingDiscord, setVerifyingDiscord] = useState(false);
  const [retryingJoin, setRetryingJoin] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [copiedUser, setCopiedUser] = useState(false);
  const [copiedCallback, setCopiedCallback] = useState(false);
  const [holderAvatarUrl, setHolderAvatarUrl] = useState<string>('');
  const [lastTicketUrl, setLastTicketUrl] = useState<string | null>(null);
  const [lastTicketNotice, setLastTicketNotice] = useState<string | null>(null);
  const [configStatus, setConfigStatus] = useState<DiscordConfigStatus | null>(null);
  const [directDiscordHref, setDirectDiscordHref] = useState('/api/auth/start');
  const startDiscordTabPollRef = useRef<(() => void) | null>(null);
  const onDiscordConnectedRef = useRef(onDiscordSessionConnected);
  onDiscordConnectedRef.current = onDiscordSessionConnected;

  const holderUsername = siteConfig.holderRobloxUsername?.trim() || 'littlechimp_og';

  useEffect(() => {
    if (!open) return;
    let active = true;
    let stopTabFlow: (() => void) | null = null;

    fetchDiscordConfigStatus()
      .then((status) => {
        if (active) setConfigStatus(status);
      })
      .catch(() => {});

    if (!discordId) {
      prepareDirectDiscordTabFlow((payload) => {
        if (!active) return;
        void Promise.resolve(onDiscordConnectedRef.current?.(payload));
      })
        .then((flow) => {
          if (!active) {
            flow.stop();
            return;
          }
          stopTabFlow = flow.stop;
          startDiscordTabPollRef.current = flow.startPolling;
          setDirectDiscordHref(flow.href);
        })
        .catch(() => {});
    }

    if (siteConfig.holderRobloxUsername) {
      lookupRobloxAccount(siteConfig.holderRobloxUsername)
        .then((result) => {
          if (active && result.ok && typeof result.data.user.avatarUrl === 'string') {
            setHolderAvatarUrl(result.data.user.avatarUrl);
          }
        })
        .catch(() => {});
    }
    return () => {
      active = false;
      startDiscordTabPollRef.current = null;
      stopTabFlow?.();
    };
  }, [open, discordId, siteConfig.holderRobloxUsername]);

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return liveRapPets
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.rarity.toLowerCase().includes(q))
      .slice(0, 24);
  }, [liveRapPets, search]);

  const selectedPets = useMemo(
    () => liveRapPets.filter((p) => selectedIds.includes(p.id)),
    [liveRapPets, selectedIds]
  );

  const selectedTotalRap = selectedPets.reduce((acc, p) => acc + p.value, 0);
  const parsedGems = Math.max(0, Math.round(Number(gemInput) || 0));
  const totalDepositValue = selectedTotalRap + parsedGems;

  const depositTrades = userTrades.filter((t) => t.type === 'deposit');
  const isDiscordLinked = Boolean(discordId);

  const togglePet = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 15 ? [...prev, id] : prev
    );
  };

  const handleDiscordVerifyClick = async () => {
    setVerifyError(null);
    setVerifyingDiscord(true);
    try {
      await onVerifyDiscord();
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Discord verification failed.');
    } finally {
      setVerifyingDiscord(false);
    }
  };

  const handleRetryJoinClick = async () => {
    if (!onRetryGuildJoin) return;
    setVerifyError(null);
    setRetryingJoin(true);
    try {
      await onRetryGuildJoin();
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Could not auto-join Discord server.');
    } finally {
      setRetryingJoin(false);
    }
  };

  // 1 minute 15 seconds countdown timer during Step 2 (Mail to holder)
  useEffect(() => {
    if (!open || step !== 'send') return;
    if (mailSecondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setMailSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, step, mailSecondsLeft > 0]);

  // 20-second "Checking..." countdown after clicking Done
  useEffect(() => {
    if (!open || step !== 'checking') return;
    if (checkingSecondsLeft <= 0) {
      if (ticketRequestDone) {
        setStep('not_found');
      }
      return;
    }
    const timer = window.setInterval(() => {
      setCheckingSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, step, checkingSecondsLeft, ticketRequestDone]);

  const handleProceedToSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDiscordLinked || !siteConfig.queueOpen) return;
    if (selectedPets.length === 0 && parsedGems <= 0 && !note.trim()) return;
    setMailSecondsLeft(DEPOSIT_MAIL_TIMER_SECONDS);
    setStep('send');
  };

  const handleRestartMailTimer = () => {
    setMailSecondsLeft(DEPOSIT_MAIL_TIMER_SECONDS);
  };

  const handleConfirmSent = async () => {
    if (!canClickDepositDone(mailSecondsLeft, submitting) || !siteConfig.queueOpen || !isDiscordLinked) {
      return;
    }
    setSubmitting(true);
    setTicketRequestDone(false);
    setLastTicketUrl(null);
    setLastTicketNotice(null);
    setCheckingSecondsLeft(DEPOSIT_CHECKING_SECONDS);
    setStep('checking');

    const itemsToSubmit = [...selectedPets];
    const gemsToSubmit = parsedGems;
    const noteToSubmit = note.trim();

    try {
      const result = await onCreateDepositRequest(itemsToSubmit, gemsToSubmit, noteToSubmit);
      if (result && typeof result === 'object') {
        setLastTicketUrl(result.ticketUrl || null);
        setLastTicketNotice(result.ticketError || null);
      }
      setSelectedIds([]);
      setGemInput('0');
      setNote('');
    } catch (err) {
      setLastTicketNotice(
        err instanceof Error ? err.message : 'Please check the Discord server for your ticket.'
      );
    } finally {
      setSubmitting(false);
      setTicketRequestDone(true);
    }
  };

  const resetAndClose = () => {
    setStep('select');
    setMailSecondsLeft(DEPOSIT_MAIL_TIMER_SECONDS);
    setCheckingSecondsLeft(DEPOSIT_CHECKING_SECONDS);
    setTicketRequestDone(false);
    setCopiedUser(false);
    setVerifyError(null);
    onClose();
  };

  const copyHolderUsername = () => {
    navigator.clipboard?.writeText(holderUsername).catch(() => {});
    setCopiedUser(true);
    setTimeout(() => setCopiedUser(false), 2000);
  };

  const callbackUrlDisplay =
    configStatus?.redirectUri ||
    (typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback');

  const copyCallbackUri = () => {
    navigator.clipboard?.writeText(callbackUrlDisplay).catch(() => {});
    setCopiedCallback(true);
    setTimeout(() => setCopiedCallback(false), 1800);
  };

  return (
    <ModalShell
      open={open}
      onClose={resetAndClose}
      title="Deposit PS99 Pets or Gems"
      subtitle="Discord-verified deposit queue with private Owner tickets."
      maxWidthClass="max-w-2xl"
    >
      <div className="p-4 sm:p-6 space-y-5">
        {/* Mandatory Pre-Deposit Discord Verification Gate */}
        {!isDiscordLinked ? (
          <div className="rounded-2xl bg-[#080c14] border border-[#5865F2]/40 p-4 sm:p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#5865F2]/20 border border-[#5865F2]/40 flex items-center justify-center mx-auto">
              <MessageSquare className="w-6 h-6 text-[#7c88ff]" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#8ea1ff]">
                Step 1 · Required Before Deposit
              </p>
              <h3 className="font-display text-lg font-bold text-white mt-1">
                Verify &amp; Link Your Discord Account
              </h3>
              <p className="text-xs text-slate-400 mt-1.5 max-w-md mx-auto leading-relaxed">
                Before depositing, link your Discord account so we can connect your progress (allowing Discord login anytime), automatically add you to our Discord server, and open a private Owner ticket for your deposit.
              </p>
            </div>

            {configStatus && !configStatus.oauthConfigured && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 p-3.5 text-left text-xs text-amber-200 space-y-2">
                <div className="flex items-start gap-2">
                  <Wrench className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-amber-300">Discord OAuth Secrets Missing</p>
                    <p className="text-[11px] text-amber-100/80 mt-0.5">
                      Set <code className="font-mono-num text-white">DISCORD_CLIENT_ID</code> and{' '}
                      <code className="font-mono-num text-white">DISCORD_CLIENT_SECRET</code> in Secrets and add this exact Redirect URI in Discord:
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 bg-[#101724] border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                  <code className="font-mono-num text-[11px] text-sky-300 truncate select-all">
                    {callbackUrlDisplay}
                  </code>
                  <button
                    type="button"
                    onClick={copyCallbackUri}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 hover:text-white cursor-pointer shrink-0"
                  >
                    {copiedCallback ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCallback ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            )}

            {verifyError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center justify-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{verifyError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={handleDiscordVerifyClick}
                disabled={verifyingDiscord}
                className="bg-[#5865F2] hover:bg-[#6975ff] disabled:opacity-50 text-white text-sm font-semibold px-6 py-3 rounded-xl inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                {verifyingDiscord ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <MessageSquare className="w-4 h-4" />
                )}
                <span>
                  {verifyingDiscord
                    ? 'Verifying Discord...'
                    : 'Verify Discord & Auto-Join Server'}
                </span>
              </button>
              <a
                href={directDiscordHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => startDiscordTabPollRef.current?.()}
                className="inline-flex items-center gap-1.5 bg-[#141a30] hover:bg-[#1b2342] border border-[#5865F2]/40 text-[#9aa8ff] text-xs font-semibold px-4 py-3 rounded-xl"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Discord in New Tab</span>
              </a>
              <a
                href={DISCORD_INVITE_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 bg-[#101724] hover:bg-[#172133] border border-slate-700 text-slate-200 text-xs font-semibold px-4 py-3 rounded-xl"
              >
                <span>Discord Server</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        ) : (
          <>
            {step === 'select' && (
              <>
                {/* Linked Discord + Holder Account Banner */}
                <div className="rounded-xl bg-[#080c14] border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <AvatarImage
                      src={holderAvatarUrl}
                      username={siteConfig.holderRobloxUsername}
                      sizeClass="w-11 h-11"
                    />
                    <div>
                      <p className="text-xs font-bold text-white">
                        Official Holder:{' '}
                        <span className="text-amber-300 font-mono-num">
                          @{siteConfig.holderRobloxUsername}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Roblox @{robloxUsername || 'unlinked'} · Discord{' '}
                        <span className="text-[#8ea1ff] font-semibold">@{discordUsername}</span>{' '}
                        {discordGuildJoined ? '· In Server ✓' : '· Linked ✓'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {!discordGuildJoined && onRetryGuildJoin && (
                      <button
                        type="button"
                        onClick={handleRetryJoinClick}
                        disabled={retryingJoin}
                        title={discordGuildJoinError || 'Retry Discord Server Auto-Join'}
                        className="inline-flex items-center gap-1 bg-[#5865F2] hover:bg-[#6975ff] disabled:opacity-50 text-white text-[11px] font-semibold px-2.5 py-1.5 rounded-lg cursor-pointer"
                      >
                        {retryingJoin ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3 h-3" />
                        )}
                        <span>Retry Auto-Join</span>
                      </button>
                    )}
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                        siteConfig.queueOpen
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                          : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                      }`}
                    >
                      {siteConfig.queueOpen ? 'Queue Open' : 'Queue Paused'}
                    </span>
                    {siteConfig.tradeServerUrl && (
                      <a
                        href={siteConfig.tradeServerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold px-3 py-1.5 rounded-lg"
                      >
                        <span>Join Server</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>

                {verifyError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{verifyError}</span>
                  </div>
                )}

                <form onSubmit={handleProceedToSend} className="space-y-4">
                  {/* Gems Deposit Input */}
                  <div className="rounded-xl bg-[#080c14] border border-slate-800 p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-white flex items-center gap-1.5">
                        <GemIcon className="w-3.5 h-3.5" />
                        <span>Deposit PS99 Gems (Diamonds)</span>
                      </label>
                      {parsedGems > 0 && (
                        <span className="font-mono-num text-xs font-bold text-sky-400">
                          +{formatGems(parsedGems)} Gems
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        value={gemInput}
                        onChange={(e) => setGemInput(e.target.value)}
                        placeholder="Enter Gem amount (e.g. 50000000)..."
                        className="flex-1 min-w-[160px] bg-[#101724] border border-slate-700 rounded-xl px-3.5 py-2 text-xs font-mono-num text-white focus:outline-none focus:border-sky-500"
                      />
                      {GEM_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setGemInput(String(preset.value))}
                          className="px-2.5 py-2 rounded-lg bg-[#101724] border border-slate-700 hover:border-sky-500 text-xs font-mono-num font-bold text-slate-300 hover:text-white cursor-pointer"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Select Pets from Live Big Games Catalog */}
                  <div className="flex items-center justify-between gap-3">
                    <label className="text-xs font-bold text-white">
                      Or Select PS99 Pets to Deposit (Optional)
                    </label>
                    {totalDepositValue > 0 && (
                      <span className="inline-flex items-center gap-1 text-xs font-mono-num font-bold text-sky-400">
                        <GemIcon className="w-3.5 h-3.5" />
                        Total: {formatGems(totalDepositValue)}
                      </span>
                    )}
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search live Big Games PS99 pets..."
                      className="w-full bg-[#080c14] border border-slate-700 rounded-xl pl-8 pr-3 py-2 text-xs text-white focus:outline-none focus:border-sky-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-44 overflow-y-auto pr-1">
                    {filteredCatalog.map((pet) => {
                      const selected = selectedIds.includes(pet.id);
                      return (
                        <button
                          key={pet.id}
                          type="button"
                          onClick={() => togglePet(pet.id)}
                          className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 cursor-pointer transition-colors ${
                            selected
                              ? 'bg-rose-500/15 border-rose-500'
                              : 'bg-[#080c14] border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          <PetThumbnail pet={pet} sizeClass="w-9 h-9" />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-white truncate">{pet.name}</p>
                            <p className="font-mono-num text-[11px] text-amber-300">
                              {formatGems(pet.value)}
                            </p>
                          </div>
                          {selected && <Check className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>

                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={180}
                    placeholder="Optional note (e.g. 'Sending via PS99 Mailbox' or 'In Trading Plaza')..."
                    className="w-full bg-[#080c14] border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-sky-500"
                  />

                  <button
                    type="submit"
                    disabled={
                      !siteConfig.queueOpen ||
                      (selectedPets.length === 0 && parsedGems <= 0 && note.trim().length === 0)
                    }
                    className="w-full bg-[#e11d48] hover:bg-[#f43f5e] disabled:opacity-40 text-white font-semibold text-sm py-3 rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <span>
                      {siteConfig.queueOpen
                        ? 'Deposit Selected Items'
                        : 'Trade Queue Currently Paused'}
                    </span>
                  </button>
                </form>
              </>
            )}

            {step === 'send' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setStep('select')}
                    className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to selection</span>
                  </button>

                  <div
                    data-testid="deposit-mail-timer"
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border font-mono-num text-xs font-extrabold ${
                      mailSecondsLeft <= 0
                        ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                        : mailSecondsLeft <= 15
                          ? 'bg-amber-500/15 border-amber-500/45 text-amber-300 animate-pulse'
                          : 'bg-sky-500/15 border-sky-500/35 text-sky-300'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>
                      {mailSecondsLeft > 0
                        ? `Time left: ${formatCountdownClock(mailSecondsLeft)}`
                        : '00:00 — Expired'}
                    </span>
                  </div>
                </div>

                {/* Live 1:15 Timer Bar */}
                <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-1000 ${
                      mailSecondsLeft <= 0
                        ? 'bg-rose-500'
                        : mailSecondsLeft <= 15
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                    }`}
                    style={{
                      width: `${Math.round((mailSecondsLeft / DEPOSIT_MAIL_TIMER_SECONDS) * 100)}%`,
                    }}
                  />
                </div>

                <div className="rounded-2xl bg-[#080c14] border border-amber-500/40 p-5 flex flex-col items-center text-center space-y-3">
                  <AvatarImage
                    src={holderAvatarUrl}
                    username={holderUsername}
                    sizeClass="w-20 h-20"
                  />
                  <div>
                    <p className="text-xs font-semibold text-amber-300 uppercase tracking-wider">
                      Step 2 · Mail in Pet Simulator 99 (1:15 Limit)
                    </p>
                    <h3 className="font-display text-lg font-bold text-white mt-1">
                      Mail your item to @{holderUsername}
                    </h3>
                    <p className="text-xs text-slate-400 mt-1 max-w-md leading-relaxed">
                      Open Pet Simulator 99 and mail your{' '}
                      {selectedPets.length > 0 && (
                        <strong className="text-white">{selectedPets.length} pet(s)</strong>
                      )}
                      {selectedPets.length > 0 && parsedGems > 0 && ' and '}
                      {parsedGems > 0 && (
                        <strong className="text-white">{formatGems(parsedGems)} Gems</strong>
                      )}
                      {selectedPets.length === 0 && parsedGems <= 0 && (
                        <strong className="text-white">item(s)</strong>
                      )}{' '}
                      via the <strong className="text-white">PS99 Mailbox</strong> to{' '}
                      <strong className="text-amber-300">@{holderUsername}</strong> before the{' '}
                      <strong className="text-sky-300">1:15 timer</strong> runs out, then click{' '}
                      <strong className="text-white">Done</strong>.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={copyHolderUsername}
                      className="inline-flex items-center gap-1.5 bg-[#101724] hover:bg-[#172133] border border-slate-700 text-xs font-semibold text-white px-3.5 py-2 rounded-xl cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5 text-sky-400" />
                      <span>{copiedUser ? 'Copied!' : `Copy ${holderUsername}`}</span>
                    </button>
                    {siteConfig.tradeServerUrl && (
                      <a
                        href={siteConfig.tradeServerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold px-3.5 py-2 rounded-xl"
                      >
                        <span>Join Trade Server</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                {mailSecondsLeft <= 0 ? (
                  <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-200">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <span>
                        Your <strong>1:15</strong> deposit window expired. You cannot click Done after time runs out — restart the timer to try again.
                      </span>
                    </div>
                    <button
                      type="button"
                      data-testid="deposit-restart-timer-btn"
                      onClick={handleRestartMailTimer}
                      className="inline-flex items-center justify-center gap-1.5 bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/45 text-rose-200 font-bold px-3 py-1.5 rounded-lg whitespace-nowrap cursor-pointer shrink-0"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Restart 1:15</span>
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 flex items-start gap-2.5 text-xs text-amber-200/90">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>
                      Include <strong className="text-white">@{robloxUsername || discordUsername}</strong> in your PS99 mail message and click <strong>Done</strong> within{' '}
                      <strong className="font-mono-num text-white">{formatCountdownClock(mailSecondsLeft)}</strong> so we can check your deposit and create your private Discord ticket.
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  data-testid="deposit-done-btn"
                  disabled={!canClickDepositDone(mailSecondsLeft, submitting)}
                  onClick={handleConfirmSent}
                  className="w-full bg-[#e11d48] hover:bg-[#f43f5e] disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-semibold text-sm py-3 rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
                  <span>
                    {mailSecondsLeft > 0
                      ? `Done — I Mailed It to @${holderUsername}`
                      : 'Time Expired (1:15 Limit Reached)'}
                  </span>
                </button>
              </div>
            )}

            {step === 'checking' && (
              <div
                data-testid="deposit-checking-panel"
                className="rounded-2xl bg-[#080c14] border border-sky-500/35 p-6 text-center space-y-4"
              >
                <div className="w-14 h-14 rounded-2xl bg-sky-500/15 border border-sky-500/35 flex items-center justify-center mx-auto">
                  <Loader2 className="w-7 h-7 text-sky-400 animate-spin" />
                </div>
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
                    Checking Deposit · {checkingSecondsLeft}s
                  </p>
                  <h3 className="font-display text-lg font-bold text-white">
                    Checking PS99 Mailbox...
                  </h3>
                  <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                    {checkingSecondsLeft > 13
                      ? `Scanning incoming mailbox items sent to @${holderUsername}...`
                      : checkingSecondsLeft > 6
                        ? 'Verifying item details and checking pending mail delivery...'
                        : 'Finalizing mailbox lookup & syncing with Owner ticket queue...'}
                  </p>
                </div>

                <div className="max-w-sm mx-auto space-y-1.5">
                  <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all duration-1000"
                      style={{
                        width: `${Math.max(5, computeCheckingProgressPercent(checkingSecondsLeft))}%`,
                      }}
                    />
                  </div>
                  <p className="text-[11px] font-mono-num text-slate-400">
                    {computeCheckingProgressPercent(checkingSecondsLeft)}% · Please wait ({checkingSecondsLeft}s remaining)
                  </p>
                </div>
              </div>
            )}

            {step === 'not_found' && (
              <div
                data-testid="deposit-not-found-panel"
                className="rounded-2xl bg-[#080c14] border border-rose-500/40 p-6 text-center space-y-4"
              >
                <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center mx-auto">
                  <AlertCircle className="w-6 h-6 text-rose-400" />
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-rose-400">
                    Error · Manual Owner Verification Ready
                  </p>
                  <h3 className="font-display text-lg font-bold text-white mt-1">
                    Couldn&apos;t Find the Item You Deposited
                  </h3>
                  <p className="text-xs text-slate-300 mt-2 max-w-md mx-auto leading-relaxed">
                    Error: Couldn&apos;t find the item you deposited. Please check the Discord server — I&apos;ve already made a ticket for you and the owners will instantly check it out!
                  </p>
                </div>

                {lastTicketNotice && (
                  <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">
                    Ticket note: {lastTicketNotice}
                  </p>
                )}

                <div className="rounded-xl bg-[#101724] border border-slate-800 p-4 space-y-2.5">
                  <p className="text-xs text-slate-300 flex items-center justify-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>
                      {lastTicketUrl
                        ? 'Your private Discord deposit ticket is open and the owners have been pinged!'
                        : 'Your deposit ticket has been queued for the owners in Discord!'}
                    </span>
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <a
                      href={lastTicketUrl || DISCORD_INVITE_URL}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 bg-[#5865F2] hover:bg-[#6975ff] text-white text-xs font-semibold px-4 py-2.5 rounded-xl"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>{lastTicketUrl ? 'Open My Discord Ticket' : 'Check Discord Server'}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setMailSecondsLeft(DEPOSIT_MAIL_TIMER_SECONDS);
                        setStep('select');
                      }}
                      className="bg-[#172133] hover:bg-[#1f2d45] border border-slate-700 text-slate-200 text-xs font-semibold px-4 py-2.5 rounded-xl cursor-pointer"
                    >
                      Back to Deposits
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* Live Deposit Queue Status */}
        {depositTrades.length > 0 && (
          <div className="pt-3 border-t border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-300">Your Deposit Requests</h3>
              <a
                href={DISCORD_INVITE_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-400 hover:text-sky-300"
              >
                <ShieldCheck className="w-3 h-3" />
                <span>Discord Server</span>
              </a>
            </div>
            <div className="space-y-2 max-h-40 overflow-y-auto">
              {depositTrades.map((t) => {
                const petVal = t.items.reduce((a, p) => a + p.value, 0);
                const summaryParts: string[] = [];
                if (t.items.length > 0) summaryParts.push(`${t.items.length} pet(s) (${formatGems(petVal)} RAP)`);
                if (t.gemAmount > 0) summaryParts.push(`${formatGems(t.gemAmount)} Gems`);
                const summary = summaryParts.length > 0 ? summaryParts.join(' + ') : t.note || 'Custom Deposit Request';

                return (
                  <div
                    key={t.id}
                    className="rounded-xl bg-[#080c14] border border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-white truncate">{summary}</p>
                      <p className="text-[11px] text-slate-400">
                        {t.createdAtText} · Holder @{siteConfig.holderRobloxUsername}
                        {t.handledVia === 'discord' ? ' · Confirmed via Discord' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                          t.status === 'completed'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : t.status === 'in_trade'
                              ? 'bg-sky-500/15 text-sky-400'
                              : t.status === 'declined'
                                ? 'bg-rose-500/15 text-rose-400'
                                : 'bg-amber-500/15 text-amber-400'
                        }`}
                      >
                        {t.status === 'pending' && <Clock className="w-3 h-3" />}
                        {t.status === 'declined' && <XCircle className="w-3 h-3" />}
                        {t.status.replace('_', ' ')}
                      </span>
                      {t.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => onCancelTrade(t.id)}
                          className="text-[11px] text-slate-400 hover:text-rose-400 cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
}
