import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, Crown, Dices, Loader2, Palette, Plus } from 'lucide-react';
import type { CoinSide, DiceColor, DiceDuelMode, PetItem } from '../../types';
import { formatGems } from '../../data/mockData';
import { COINFLIP_RUBY_IMG, COINFLIP_SAPPHIRE_IMG } from '../../data/mediaAssets';
import { DICE_COLORS, pickRemainingColors } from '../../lib/arenaMath';
import { GemIcon, PetThumbnail } from '../Icons';
import { ModalShell } from './ModalShell';

interface PvPWagerModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  submitLabel: string;
  inventory: PetItem[];
  gemsAvailable: number;
  showMatchTarget?: boolean;
  initialDuelMode?: DiceDuelMode;
  duelModeForJoin?: DiceDuelMode;
  takenDiceColors?: DiceColor[];
  showSideSelector?: boolean;
  lockedSide?: CoinSide;
  requiredWager?: number; // When joining a Dice Duel or Coinflip, target wager (+/- 10% allowed)
  isJoinMode?: boolean;
  canForceWin?: boolean;
  defaultForceWin?: boolean;
  onOpenDeposit: () => void;
  onSubmit: (payload: {
    pets: PetItem[];
    gemAmount: number;
    firstTo: 3 | 5;
    duelMode: DiceDuelMode;
    diceColors: [DiceColor, DiceColor];
    side: CoinSide;
    forceWin?: boolean;
  }) => Promise<boolean>;
}

const CHIP_STYLES: Record<DiceColor, { active: string; dot: string }> = {
  Red: { active: 'bg-rose-500/20 border-rose-500 text-rose-200', dot: 'bg-rose-500' },
  Green: { active: 'bg-emerald-500/20 border-emerald-500 text-emerald-200', dot: 'bg-emerald-500' },
  Purple: { active: 'bg-purple-500/20 border-purple-500 text-purple-200', dot: 'bg-purple-500' },
  Blue: { active: 'bg-sky-500/20 border-sky-500 text-sky-200', dot: 'bg-sky-500' },
  Gold: { active: 'bg-amber-500/20 border-amber-500 text-amber-200', dot: 'bg-amber-400' },
  Cyan: { active: 'bg-cyan-500/20 border-cyan-500 text-cyan-200', dot: 'bg-cyan-400' },
};

export function PvPWagerModal({
  open,
  onClose,
  title,
  subtitle,
  submitLabel,
  inventory,
  gemsAvailable,
  showMatchTarget = false,
  initialDuelMode = 'classic',
  duelModeForJoin,
  takenDiceColors = [],
  showSideSelector = false,
  lockedSide,
  requiredWager,
  isJoinMode = false,
  canForceWin = false,
  defaultForceWin = false,
  onOpenDeposit,
  onSubmit,
}: PvPWagerModalProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [gemInput, setGemInput] = useState<string>('0');
  const [firstTo, setFirstTo] = useState<3 | 5>(3);
  const [duelMode, setDuelMode] = useState<DiceDuelMode>(initialDuelMode);
  const [diceColors, setDiceColors] = useState<[DiceColor, DiceColor]>(['Red', 'Green']);
  const [side, setSide] = useState<CoinSide>('Ruby');
  const [submittingAction, setSubmittingAction] = useState<null | 'normal' | 'force'>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setSelectedIds([]);
      setGemInput('0');
      setSubmitError(null);
      setSubmittingAction(null);
      return;
    }
    setSubmitError(null);
    setDuelMode(duelModeForJoin || initialDuelMode || 'classic');
    if (takenDiceColors.length > 0) {
      setDiceColors(pickRemainingColors(takenDiceColors));
    } else {
      setDiceColors(['Red', 'Green']);
    }

    if (requiredWager && gemsAvailable >= requiredWager) {
      setGemInput(String(requiredWager));
    } else {
      setGemInput('0');
    }
  }, [open, requiredWager, gemsAvailable, initialDuelMode, duelModeForJoin]);

  const showColorPicker =
    (showMatchTarget && duelMode === 'color') || duelModeForJoin === 'color';

  const handleToggleDiceColor = (color: DiceColor) => {
    if (takenDiceColors.includes(color)) return;
    setDiceColors((prev) => {
      if (prev.includes(color)) return prev; // Always keep 2 colors selected; click a 3rd to cycle oldest out
      return [prev[1], color];
    });
  };

  const togglePet = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const chosenPets = useMemo(
    () => inventory.filter((p) => selectedIds.includes(p.id)),
    [inventory, selectedIds]
  );

  const petsValue = chosenPets.reduce((acc, p) => acc + p.value, 0);
  const parsedGems = Math.max(0, Math.min(gemsAvailable, Math.round(Number(gemInput) || 0)));
  const totalWager = petsValue + parsedGems;

  const minRequired = requiredWager ? Math.max(1, Math.floor(requiredWager * 0.9)) : 1;
  const maxRequired = requiredWager ? Math.ceil(requiredWager * 1.1) : Number.MAX_SAFE_INTEGER;
  const wagerValid = requiredWager
    ? totalWager >= minRequired && totalWager <= maxRequired
    : totalWager > 0;

  const handleSubmit = async (forceWin = false) => {
    if (!wagerValid || submittingAction) return;
    setSubmitError(null);
    setSubmittingAction(forceWin ? 'force' : 'normal');
    try {
      const ok = await onSubmit({
        pets: chosenPets,
        gemAmount: parsedGems,
        firstTo,
        duelMode,
        diceColors,
        side: lockedSide || side,
        forceWin: Boolean(forceWin && isJoinMode && canForceWin),
      });
      if (ok) {
        onClose();
      } else {
        setSubmitError('Could not submit wager. Check your balance or try again.');
      }
    } finally {
      setSubmittingAction(null);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      maxWidthClass="max-w-xl"
    >
      <div className="p-4 sm:p-6 space-y-5">
        {submitError && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{submitError}</span>
          </div>
        )}

        {isJoinMode && canForceWin && defaultForceWin && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-400/40 px-3.5 py-2.5 text-xs text-amber-200 flex items-center gap-2">
            <Crown className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              <strong className="text-amber-300">Owner Force Win ready:</strong> Pick your wager and click <strong className="text-white">Force Win</strong> below to win automatically.
            </span>
          </div>
        )}

        {/* Duel Type & Match Target (Creating Dice Duel) */}
        {showMatchTarget && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-300">Duel Mode</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDuelMode('classic')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                    duelMode === 'classic'
                      ? 'bg-rose-500/15 border-rose-500 text-rose-300'
                      : 'bg-[#080c14] border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <Dices className="w-3.5 h-3.5" />
                  <span>Classic Dice</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDuelMode('color')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                    duelMode === 'color'
                      ? 'bg-purple-500/20 border-purple-500 text-purple-200'
                      : 'bg-[#080c14] border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>Color Dice</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-300">Match Target</span>
              <div className="flex items-center gap-2">
                {([3, 5] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setFirstTo(n)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                      firstTo === n
                        ? 'bg-rose-500/15 border-rose-500 text-rose-300'
                        : 'bg-[#080c14] border-slate-800 text-slate-400'
                    }`}
                  >
                    First to {n}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Color Dice Duel Color Picker */}
        {showColorPicker && (
          <div className="rounded-xl bg-[#080c14] border border-purple-500/30 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-purple-200">
                Pick 2 Target Colors
              </span>
              <span className="text-[11px] text-slate-400">
                3 arena dice auto-roll · most color hits wins round
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {DICE_COLORS.map((color) => {
                const isTaken = takenDiceColors.includes(color);
                const isSelected = diceColors.includes(color);
                return (
                  <button
                    key={color}
                    type="button"
                    disabled={isTaken}
                    onClick={() => handleToggleDiceColor(color)}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs font-bold transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                      isSelected
                        ? CHIP_STYLES[color].active
                        : 'bg-[#101724] border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-full ${CHIP_STYLES[color].dot}`} />
                      <span>{color}</span>
                    </span>
                    {isTaken ? (
                      <span className="text-[9px] uppercase text-slate-500">Taken</span>
                    ) : isSelected ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Optional Coinflip Side */}
        {showSideSelector && (
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-slate-300">Choose Your Coin Side</span>
            <div className="grid grid-cols-2 gap-2.5">
              {(['Ruby', 'Sapphire'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setSide(opt)}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    side === opt
                      ? opt === 'Ruby'
                        ? 'bg-rose-500/15 border-rose-500 text-rose-200'
                        : 'bg-sky-500/15 border-sky-500 text-sky-200'
                      : 'bg-[#080c14] border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <img
                    src={opt === 'Ruby' ? COINFLIP_RUBY_IMG : COINFLIP_SAPPHIRE_IMG}
                    alt={opt === 'Ruby' ? 'Heads Ruby' : 'Tails Sapphire'}
                    className="w-6 h-6 rounded-full object-cover border border-white/25 shrink-0"
                  />
                  <span>{opt === 'Ruby' ? 'Heads · Ruby' : 'Tails · Sapphire'}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {lockedSide && (
          <div className="px-3.5 py-2 rounded-xl bg-[#080c14] border border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-400">Joining Side</span>
            <span
              className={`inline-flex items-center gap-2 font-bold ${
                lockedSide === 'Ruby' ? 'text-rose-400' : 'text-sky-400'
              }`}
            >
              <img
                src={lockedSide === 'Ruby' ? COINFLIP_RUBY_IMG : COINFLIP_SAPPHIRE_IMG}
                alt={lockedSide}
                className="w-5 h-5 rounded-full object-cover border border-white/25"
              />
              <span>{lockedSide === 'Ruby' ? 'Heads (Ruby)' : 'Tails (Sapphire)'}</span>
            </span>
          </div>
        )}

        {requiredWager !== undefined && (
          <div className="px-3.5 py-2.5 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-between text-xs">
            <span className="text-sky-200">Required Match Range (±10%)</span>
            <span className="font-mono-num font-bold text-white">
              {formatGems(minRequired)} – {formatGems(maxRequired)}
            </span>
          </div>
        )}

        {/* Pets Selector */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300">
              Vaulted PS99 Pets ({inventory.length})
            </span>
            {inventory.length === 0 && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDeposit();
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-rose-400 hover:text-rose-300 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Deposit Pets</span>
              </button>
            )}
          </div>

          {inventory.length === 0 ? (
            <div className="rounded-xl bg-[#080c14] border border-slate-800 p-4 text-center text-xs text-slate-400">
              No pets in vault — you can still wager using Gems below or deposit PS99 pets.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 max-h-48 overflow-y-auto pr-1">
              {inventory.map((pet) => {
                const active = selectedIds.includes(pet.id);
                return (
                  <button
                    key={pet.id}
                    type="button"
                    onClick={() => togglePet(pet.id)}
                    className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 cursor-pointer transition-colors ${
                      active
                        ? 'bg-rose-500/10 border-rose-500'
                        : 'bg-[#080c14] border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <PetThumbnail pet={pet} sizeClass="w-9 h-9" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-white truncate">{pet.name}</p>
                      <p className="font-mono-num text-[11px] text-sky-400">
                        {formatGems(pet.value)} RAP
                      </p>
                    </div>
                    {active && <Check className="w-4 h-4 text-rose-400 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Gems Wager Input */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">Add Gems to Wager</span>
            <span className="font-mono-num text-slate-400">
              Available: <strong className="text-white">{formatGems(gemsAvailable)}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={0}
              max={gemsAvailable}
              value={gemInput}
              onChange={(e) => setGemInput(e.target.value)}
              placeholder="0"
              className="flex-1 bg-[#080c14] border border-slate-700 rounded-xl px-3.5 py-2 text-xs font-mono-num text-white focus:outline-none focus:border-sky-500"
            />
            {requiredWager !== undefined && (
              <button
                type="button"
                disabled={gemsAvailable < Math.max(0, requiredWager - petsValue)}
                onClick={() =>
                  setGemInput(String(Math.max(0, requiredWager - petsValue)))
                }
                className="px-2.5 py-2 rounded-lg bg-sky-600/20 border border-sky-500/40 text-sky-300 text-[11px] font-bold cursor-pointer disabled:opacity-40"
              >
                Exact
              </button>
            )}
            <button
              type="button"
              onClick={() => setGemInput(String(Math.floor(gemsAvailable * 0.25)))}
              className="px-2.5 py-2 rounded-lg bg-[#080c14] border border-slate-700 text-slate-300 text-[11px] font-bold cursor-pointer hover:border-slate-500"
            >
              25%
            </button>
            <button
              type="button"
              onClick={() => setGemInput(String(Math.floor(gemsAvailable * 0.5)))}
              className="px-2.5 py-2 rounded-lg bg-[#080c14] border border-slate-700 text-slate-300 text-[11px] font-bold cursor-pointer hover:border-slate-500"
            >
              50%
            </button>
            <button
              type="button"
              onClick={() => setGemInput(String(gemsAvailable))}
              className="px-2.5 py-2 rounded-lg bg-[#080c14] border border-slate-700 text-slate-300 text-[11px] font-bold cursor-pointer hover:border-slate-500"
            >
              MAX
            </button>
          </div>
        </div>

        {/* Footer Total & Submit */}
        <div className="flex items-center justify-between pt-3 border-t border-slate-800">
          <div>
            <p className="text-[11px] text-slate-400">
              Total Wager <span className="text-slate-500">· 5% PvP Tax on Pot</span>
            </p>
            <div className="flex items-center gap-1.5 font-mono-num text-base font-bold text-white">
              <GemIcon className="w-4 h-4" />
              <span>{formatGems(totalWager)}</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!wagerValid || Boolean(submittingAction)}
              onClick={() => handleSubmit(false)}
              className="btn-ruby disabled:opacity-40 text-white text-xs font-bold px-5 py-2.5 rounded-xl inline-flex items-center gap-2 cursor-pointer"
            >
              {submittingAction === 'normal' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{submitLabel}</span>
            </button>
            {isJoinMode && canForceWin && (
              <button
                type="button"
                disabled={!wagerValid || Boolean(submittingAction)}
                onClick={() => handleSubmit(true)}
                className="btn-gold disabled:opacity-40 text-slate-950 text-xs font-extrabold px-4 py-2.5 rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
              >
                {submittingAction === 'force' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Crown className="w-3.5 h-3.5" />
                )}
                <span>Force Win</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </ModalShell>
  );
}
