import React, { useState } from 'react';
import { BookOpen, ExternalLink, History, Loader2, MessageSquare, Settings } from 'lucide-react';
import type { TransactionRecord } from '../../types';
import { DISCORD_INVITE_URL, formatGems } from '../../data/mockData';
import { DISCORD_LOGO_IMG } from '../../data/mediaAssets';
import { ModalShell } from './ModalShell';

export function TransactionHistoryModal({
  open,
  onClose,
  transactions,
}: {
  open: boolean;
  onClose: () => void;
  transactions: TransactionRecord[];
}) {
  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Transaction History"
      subtitle="Cloud-synced PS99 deposits, withdrawals, player tips, and wager settlements."
      maxWidthClass="max-w-xl"
    >
      <div className="p-6 divide-y divide-slate-800/80 max-h-96 overflow-y-auto">
        {transactions.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            <History className="w-6 h-6 mx-auto mb-2 text-slate-500" />
            No transactions recorded yet.
          </div>
        ) : (
          transactions.map((tx) => (
            <div key={tx.id} className="py-3 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <p className="text-xs font-semibold text-white truncate">{tx.description}</p>
                  {(tx.type === 'tip_sent' || tx.type === 'tip_received') && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-300 shrink-0">
                      TIP
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {tx.timestamp} · <span className="text-emerald-400">{tx.status}</span>
                </p>
              </div>
              <span
                className={`font-mono-num text-xs font-bold shrink-0 ${
                  tx.amount >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatGems(tx.amount, true)}
              </span>
            </div>
          ))
        )}
      </div>
    </ModalShell>
  );
}

export function SettingsModal({
  open,
  onClose,
  isOwner,
  showHolidayLights,
  onToggleHolidayLights,
  chatOpen,
  onToggleChat,
}: {
  open: boolean;
  onClose: () => void;
  isOwner: boolean;
  showHolidayLights: boolean;
  onToggleHolidayLights: () => void;
  chatOpen: boolean;
  onToggleChat: () => void;
}) {
  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Site Settings"
      subtitle="Customize your 99flip viewing experience."
      maxWidthClass="max-w-md"
    >
      <div className="p-6 space-y-4">
        {isOwner && (
          <div className="flex items-center justify-between bg-[#080c14] border border-slate-800 rounded-xl p-4">
            <div className="flex items-center gap-3">
              <Settings className="w-4 h-4 text-sky-400" />
              <div>
                <p className="text-xs font-bold text-white">Header String Lights (Global)</p>
                <p className="text-[11px] text-slate-400">Toggle accent lights under navbar</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleHolidayLights}
              className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                showHolidayLights ? 'bg-sky-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                  showHolidayLights ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        )}

        <div className="flex items-center justify-between bg-[#080c14] border border-slate-800 rounded-xl p-4">
          <div>
            <p className="text-xs font-bold text-white">Live Chat Sidebar</p>
            <p className="text-[11px] text-slate-400">Show community chat on the right side</p>
          </div>
          <button
            type="button"
            onClick={onToggleChat}
            className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
              chatOpen ? 'bg-sky-500' : 'bg-slate-700'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                chatOpen ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

export function ChatRulesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const rules = [
    'Do not beg for pets, gems, or tips in live chat.',
    'No spamming, excessive caps, or posting external phishing links.',
    'Respect all players and moderators at all times.',
    'Trade strictly through the official Owner trade queue listed in the Deposit modal.',
  ];
  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="99flip Chat Rules"
      maxWidthClass="max-w-md"
    >
      <div className="p-6 space-y-3">
        {rules.map((r, idx) => (
          <div
            key={idx}
            className="flex items-start gap-3 bg-[#080c14] border border-slate-800 rounded-xl p-3 text-xs text-slate-300"
          >
            <BookOpen className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
            <span>{r}</span>
          </div>
        ))}
      </div>
    </ModalShell>
  );
}

export function DiscordModal({
  open,
  onClose,
  discordUsername,
  discordGuildJoined,
  onVerifyDiscord,
}: {
  open: boolean;
  onClose: () => void;
  discordUsername?: string | null;
  discordGuildJoined?: boolean;
  onVerifyDiscord?: () => Promise<void>;
}) {
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleVerify = async () => {
    if (!onVerifyDiscord) return;
    setError(null);
    setVerifying(true);
    try {
      await onVerifyDiscord();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Discord verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="99flip Community Discord"
      maxWidthClass="max-w-md"
    >
      <div className="p-6 space-y-4 text-center">
        <div className="flex flex-col items-center gap-2">
          <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-sky-400/50 shadow-lg shadow-sky-950/60 bg-[#080c14]">
            <img
              src={DISCORD_LOGO_IMG}
              alt="99flip Discord Server Logo"
              className="w-full h-full object-cover scale-[1.06]"
            />
          </div>
          <a
            href={DISCORD_LOGO_IMG}
            download="99flip-discord-logo.jpg"
            className="text-[11px] font-semibold text-sky-400 hover:text-sky-300 underline-offset-2 hover:underline"
          >
            Download Server Icon
          </a>
        </div>
        <p className="text-xs text-slate-300 leading-relaxed">
          Verify your Discord account to auto-join our server for PS99 giveaways, live promo drops, and private Owner deposit &amp; withdrawal tickets.
        </p>

        {discordUsername && (
          <div className="rounded-xl bg-[#5865F2]/15 border border-[#5865F2]/40 px-4 py-2.5 text-xs text-indigo-200 flex items-center justify-between">
            <span>
              Linked as <strong className="text-white">@{discordUsername}</strong>
            </span>
            <span className={discordGuildJoined ? 'text-emerald-400 font-semibold' : 'text-amber-300'}>
              {discordGuildJoined ? 'In Server ✓' : 'Verified'}
            </span>
          </div>
        )}

        {error && (
          <p className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300">
            {error}
          </p>
        )}

        <div className="rounded-xl bg-[#080c14] border border-slate-800 p-4 font-mono-num text-sm font-bold text-sky-400">
          {DISCORD_INVITE_URL}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          {onVerifyDiscord && (!discordUsername || !discordGuildJoined) && (
            <button
              type="button"
              onClick={handleVerify}
              disabled={verifying}
              className="btn-discord inline-flex items-center gap-2 disabled:opacity-50 text-white text-xs font-bold px-4 py-2.5 rounded-xl cursor-pointer"
            >
              {verifying ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <MessageSquare className="w-3.5 h-3.5" />
              )}
              <span>{verifying ? 'Verifying...' : 'Verify & Auto-Join'}</span>
            </button>
          )}
          <a
            href={DISCORD_INVITE_URL}
            target="_blank"
            rel="noreferrer"
            onClick={onClose}
            className="btn-surface inline-flex items-center gap-2 text-slate-200 text-xs font-semibold px-4 py-2.5 rounded-xl cursor-pointer"
          >
            <span>Open Invite</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    </ModalShell>
  );
}
