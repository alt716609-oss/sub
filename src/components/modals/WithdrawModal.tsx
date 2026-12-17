import React, { useState } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, Download, Loader2, Package } from 'lucide-react';
import type { PetItem, SiteConfig } from '../../types';
import { formatGems } from '../../data/mockData';
import { GemIcon } from '../Icons';
import { ModalShell } from './ModalShell';

export interface WithdrawResult {
  ok: boolean;
  error?: string;
}

interface WithdrawModalProps {
  open: boolean;
  onClose: () => void;
  siteConfig: SiteConfig;
  gemsAvailable: number;
  selectedPets: PetItem[];
  onWithdrawGems: (amount: number) => Promise<WithdrawResult>;
  onWithdrawPets: (petIds: string[]) => Promise<WithdrawResult>;
}

export function WithdrawModal({
  open,
  onClose,
  siteConfig,
  gemsAvailable,
  selectedPets,
  onWithdrawGems,
  onWithdrawPets,
}: WithdrawModalProps) {
  const [mode, setMode] = useState<'choose' | 'gems' | 'done'>('choose');
  const [gemAmount, setGemAmount] = useState('10000000');
  const [submitting, setSubmitting] = useState(false);
  const [doneText, setDoneText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const resetClose = () => {
    setMode('choose');
    setDoneText('');
    setErrorMsg(null);
    setSubmitting(false);
    onClose();
  };

  const handleWithdrawItems = async () => {
    if (selectedPets.length === 0 || submitting || !siteConfig.queueOpen) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await onWithdrawPets(selectedPets.map((p) => p.id));
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not queue pet withdrawal.');
        return;
      }
      setDoneText(
        `Queued withdrawal of ${selectedPets.length} PS99 pet(s). Trade @${siteConfig.holderRobloxUsername} in PS99 to claim!`
      );
      setMode('done');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdrawGemsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Math.round(Number(gemAmount));
    if (!Number.isFinite(val) || val <= 0 || val > gemsAvailable || submitting || !siteConfig.queueOpen) {
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await onWithdrawGems(val);
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not queue Gem withdrawal.');
        return;
      }
      setDoneText(
        `Queued ${formatGems(val)} Gems withdrawal. @${siteConfig.holderRobloxUsername} will fulfill your Roblox trade or mailbox delivery.`
      );
      setMode('done');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={resetClose}
      title="Withdraw from Vault"
      subtitle={`Fulfilled by @${siteConfig.holderRobloxUsername} via Roblox trade queue.`}
      maxWidthClass="max-w-md"
    >
      <div className="p-6 space-y-3">
        {errorMsg && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {mode === 'choose' && (
          <>
            <button
              type="button"
              onClick={handleWithdrawItems}
              disabled={selectedPets.length === 0 || submitting || !siteConfig.queueOpen}
              className="w-full text-left rounded-xl bg-[#080c14] hover:bg-[#151e30] disabled:opacity-50 border border-slate-800 p-4 flex items-center justify-between gap-3 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center text-slate-200">
                  {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Package className="w-5 h-5" />}
                </div>
                <div>
                  <p className="text-sm font-bold text-white">Withdraw Selected Pets</p>
                  <p className="text-xs text-slate-400">
                    {selectedPets.length > 0
                      ? `${selectedPets.length} pet(s) selected`
                      : 'Select pets inside your Vault first'}
                  </p>
                </div>
              </div>
              <Download className="w-4 h-4 text-slate-400" />
            </button>

            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setMode('gems');
              }}
              disabled={!siteConfig.queueOpen}
              className="w-full text-left rounded-xl bg-[#080c14] hover:bg-[#151e30] disabled:opacity-50 border border-slate-800 p-4 flex items-center justify-between gap-3 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center">
                  <GemIcon className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-white">Withdraw Gems</p>
                  <p className="text-xs text-slate-400 font-mono-num">
                    Available: {formatGems(gemsAvailable)}
                  </p>
                </div>
              </div>
              <Download className="w-4 h-4 text-slate-400" />
            </button>
          </>
        )}

        {mode === 'gems' && (
          <form onSubmit={handleWithdrawGemsSubmit} className="space-y-4">
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setMode('choose');
              }}
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Gem Amount (Available: {formatGems(gemsAvailable)})
              </label>
              <input
                type="number"
                min={1}
                max={gemsAvailable}
                value={gemAmount}
                onChange={(e) => setGemAmount(e.target.value)}
                className="w-full bg-[#080c14] border border-slate-700 rounded-xl px-4 py-2.5 text-sm font-mono-num text-white focus:outline-none focus:border-sky-500"
              />
            </div>
            <button
              type="submit"
              disabled={submitting || Number(gemAmount) <= 0 || Number(gemAmount) > gemsAvailable}
              className="w-full bg-[#e11d48] hover:bg-[#f43f5e] disabled:opacity-50 text-white text-sm font-semibold py-3 rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Queue Gem Withdrawal</span>
            </button>
          </form>
        )}

        {mode === 'done' && (
          <div className="py-4 text-center space-y-3">
            <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
            <p className="text-sm font-semibold text-white">{doneText}</p>
            <button
              type="button"
              onClick={resetClose}
              className="bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold px-5 py-2.5 rounded-xl cursor-pointer"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </ModalShell>
  );
}
