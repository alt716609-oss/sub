import React, { useMemo, useState } from 'react';
import { ArrowDownUp, Check, Clock, Download, Plus, Search, Send, X } from 'lucide-react';
import type { PetItem, TradeRequest } from '../../types';
import { formatGems } from '../../data/mockData';
import { GemIcon, PetThumbnail } from '../Icons';
import { ModalShell } from './ModalShell';

interface WalletModalProps {
  open: boolean;
  onClose: () => void;
  inventory: PetItem[];
  gemsAvailable: number;
  selectedIds: string[];
  activeTrades: TradeRequest[];
  onToggleSelect: (id: string) => void;
  onSelectAll: () => void;
  onOpenDeposit: () => void;
  onOpenWithdraw: () => void;
  onOpenTip?: () => void;
}

export function WalletModal({
  open,
  onClose,
  inventory,
  gemsAvailable,
  selectedIds,
  activeTrades,
  onToggleSelect,
  onSelectAll,
  onOpenDeposit,
  onOpenWithdraw,
  onOpenTip,
}: WalletModalProps) {
  const [search, setSearch] = useState('');
  const [highToLow, setHighToLow] = useState(true);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...inventory]
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.rarity.toLowerCase().includes(q))
      .sort((a, b) => (highToLow ? b.value - a.value : a.value - b.value));
  }, [inventory, search, highToLow]);

  const selectedValue = inventory
    .filter((p) => selectedIds.includes(p.id))
    .reduce((acc, p) => acc + p.value, 0);

  const totalVaultRap = inventory.reduce((acc, p) => acc + p.value, 0);
  const openQueueCount = activeTrades.filter((t) => t.status === 'pending' || t.status === 'in_trade').length;

  return (
    <ModalShell open={open} onClose={onClose} maxWidthClass="max-w-3xl">
      <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 font-display font-extrabold text-xs">
              99
            </div>
            <h2 className="font-display text-base font-bold text-white">99flip Vault</h2>
            {openQueueCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-[11px] font-semibold text-amber-300">
                <Clock className="w-3 h-3" />
                {openQueueCount} in queue
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close wallet"
            className="sm:hidden btn-surface w-8 h-8 rounded-lg text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2 flex-1 sm:max-w-md">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search your vault..."
              className="w-full bg-[#080c14] border border-slate-700/80 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
            />
          </div>
          <button
            type="button"
            onClick={() => setHighToLow((s) => !s)}
            className="btn-surface inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200 px-3 py-2 rounded-xl cursor-pointer whitespace-nowrap"
          >
            <ArrowDownUp className="w-3.5 h-3.5 text-slate-400" />
            <span>{highToLow ? 'High → Low' : 'Low → High'}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close wallet"
          className="hidden sm:flex btn-surface w-8 h-8 rounded-lg text-slate-300 hover:text-white items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Sub-header stats bar */}
      <div className="px-4 sm:px-6 py-3 bg-[#0c121d] border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="flex flex-wrap items-center gap-4 sm:gap-5">
          <div>
            <p className="text-[10px] font-semibold tracking-wider text-amber-400 uppercase">
              Total Pet RAP
            </p>
            <div className="flex items-center gap-1.5 mt-0.5">
              <GemIcon className="w-3.5 h-3.5" />
              <span className="font-mono-num text-sm font-bold text-white">
                {formatGems(totalVaultRap)}
              </span>
            </div>
          </div>

          <div>
            <p className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              Selected Value
            </p>
            <div className="flex items-center gap-1.5 mt-0.5">
              <GemIcon className="w-3.5 h-3.5" />
              <span className="font-mono-num text-sm font-bold text-white">
                {formatGems(selectedValue)}
              </span>
            </div>
          </div>

          <div>
            <p className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              Items
            </p>
            <p className="font-mono-num text-sm font-bold text-white mt-0.5">
              {inventory.length}/100
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenDeposit}
            className="btn-emerald inline-flex items-center gap-1.5 text-slate-950 text-xs font-extrabold px-3.5 py-2 rounded-xl cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Deposit</span>
          </button>

          {onOpenTip && (
            <button
              type="button"
              onClick={onOpenTip}
              className="btn-surface inline-flex items-center gap-1.5 text-emerald-300 hover:text-emerald-200 !border-emerald-500/35 text-xs font-bold px-3.5 py-2 rounded-xl cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Tip Gems</span>
            </button>
          )}
        </div>

        <div className="text-right">
          <p className="text-[10px] font-semibold tracking-wider text-sky-400 uppercase">
            Gems Available
          </p>
          <div className="flex items-center justify-end gap-1.5 mt-0.5">
            <GemIcon className="w-3.5 h-3.5" />
            <span className="font-mono-num text-sm font-bold text-white">
              {formatGems(gemsAvailable)}
            </span>
          </div>
        </div>
      </div>

      {/* Inventory Body */}
      <div className="p-4 sm:p-6 min-h-[240px]">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <p className="text-sm font-semibold text-slate-300">
              {inventory.length === 0 ? 'No PS99 pets in your vault yet.' : 'No matching pets found.'}
            </p>
            {inventory.length === 0 && (
              <button
                type="button"
                onClick={onOpenDeposit}
                className="mt-4 bg-[#172133] hover:bg-[#1f2d45] border border-slate-700 text-white text-xs font-semibold px-4 py-2.5 rounded-xl transition-colors cursor-pointer"
              >
                Queue your first PS99 deposit
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {filtered.map((pet) => {
              const isSelected = selectedIds.includes(pet.id);
              return (
                <button
                  key={pet.id}
                  type="button"
                  onClick={() => onToggleSelect(pet.id)}
                  className={`relative text-left rounded-xl p-3 border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-rose-500/10 border-rose-500 ring-1 ring-rose-500/40'
                      : 'bg-[#080c14] border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-semibold text-slate-400">{pet.rarity}</span>
                    <div
                      className={`w-5 h-5 rounded-md border flex items-center justify-center ${
                        isSelected
                          ? 'bg-rose-500 border-rose-500 text-white'
                          : 'border-slate-700 bg-slate-900'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3" />}
                    </div>
                  </div>
                  <div className="flex justify-center py-1">
                    <PetThumbnail pet={pet} sizeClass="w-14 h-14" />
                  </div>
                  <p className="text-xs font-semibold text-white truncate mt-2">{pet.name}</p>
                  <div className="flex items-center gap-1 mt-1">
                    <GemIcon className="w-3 h-3" />
                    <span className="font-mono-num text-xs font-bold text-sky-300">
                      {formatGems(pet.value)} RAP
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="px-6 py-4 border-t border-white/[0.07] bg-[#0a0e18] flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onSelectAll}
          disabled={inventory.length === 0}
          className="btn-surface disabled:opacity-40 text-slate-200 text-xs font-semibold px-4 py-2.5 rounded-xl cursor-pointer"
        >
          {selectedIds.length === inventory.length && inventory.length > 0
            ? 'Deselect All'
            : 'Select All'}
        </button>
        <button
          type="button"
          onClick={onOpenWithdraw}
          className="btn-ruby inline-flex items-center gap-1.5 text-white text-xs font-bold px-4 py-2.5 rounded-xl cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Withdraw</span>
        </button>
      </div>
    </ModalShell>
  );
}
