import type {
  DiceColor,
  DuelRound,
  DuelRoundRoll,
  JackpotEntry,
  PetItem,
} from '../types';

export const PVP_TAX_RATE = 0.05; // 5% PvP fee → Owner-only Tax Inventory

export const DICE_COLORS: readonly DiceColor[] = [
  'Red',
  'Green',
  'Purple',
  'Blue',
  'Gold',
  'Cyan',
] as const;

export interface PvpTaxSplit {
  winnerGems: number;
  taxGems: number;
  winnerPets: PetItem[];
  taxPets: PetItem[];
  totalPotValue: number;
  taxValue: number;
}

/**
 * Computes PvP winnings payout and 5% house tax split for a completed PvP match.
 * Zero house bets: the site only collects the PvP tax into the Owner-only Tax Inventory.
 */
export function computePvpTaxSplit(
  totalGemPot: number,
  allPetPot: PetItem[],
  taxRate: number = PVP_TAX_RATE
): PvpTaxSplit {
  const safeGems = Math.max(0, Math.round(Number(totalGemPot) || 0));
  const safeRate = Math.min(0.2, Math.max(0, taxRate));
  const petsValue = allPetPot.reduce((acc, p) => acc + Math.max(0, Math.round(p.value || 0)), 0);
  const totalPotValue = safeGems + petsValue;

  const targetTaxValue = Math.floor(totalPotValue * safeRate);
  const taxGems =
    safeGems > 0 && targetTaxValue > 0 ? Math.min(safeGems, targetTaxValue) : 0;
  const winnerGems = Math.max(0, safeGems - taxGems);

  let winnerPets = [...allPetPot];
  const taxPets: PetItem[] = [];

  if (taxGems < targetTaxValue && allPetPot.length >= 3 && totalPotValue > 0) {
    let minIdx = -1;
    let minVal = Number.POSITIVE_INFINITY;
    for (let i = 0; i < allPetPot.length; i++) {
      const v = Math.max(0, Math.round(allPetPot[i].value || 0));
      if (v > 0 && v < minVal) {
        minVal = v;
        minIdx = i;
      }
    }
    const maxSinglePetTax = Math.floor(totalPotValue * 0.12);
    if (minIdx !== -1 && minVal <= maxSinglePetTax) {
      taxPets.push(allPetPot[minIdx]);
      winnerPets = allPetPot.filter((_, idx) => idx !== minIdx);
    }
  }

  const taxValue = taxGems + taxPets.reduce((acc, p) => acc + Math.max(0, Math.round(p.value || 0)), 0);
  return {
    winnerGems,
    taxGems,
    winnerPets,
    taxPets,
    totalPotValue,
    taxValue,
  };
}

export interface MatchPayoutSummary {
  grossPotValue: number;
  taxValue: number;
  netWinnerTotal: number;
  split: PvpTaxSplit;
}

export function computeMatchPayoutSummary(
  totalGemPot: number,
  allPetPot: PetItem[]
): MatchPayoutSummary {
  const split = computePvpTaxSplit(totalGemPot, allPetPot);
  const netWinnerTotal = Math.max(0, split.totalPotValue - split.taxValue);
  return {
    grossPotValue: split.totalPotValue,
    taxValue: split.taxValue,
    netWinnerTotal,
    split,
  };
}

function rollDiePip(rng: () => number): number {
  return Math.min(6, Math.max(1, Math.floor(rng() * 6) + 1));
}

function rollDieColor(rng: () => number): DiceColor {
  const idx = Math.min(DICE_COLORS.length - 1, Math.max(0, Math.floor(rng() * DICE_COLORS.length)));
  return DICE_COLORS[idx];
}

export function pickRemainingColors(taken: readonly DiceColor[]): [DiceColor, DiceColor] {
  const takenSet = new Set(taken);
  const avail = DICE_COLORS.filter((c) => !takenSet.has(c));
  if (avail.length >= 2) return [avail[0], avail[1]];
  if (avail.length === 1) return [avail[0], DICE_COLORS.find((c) => c !== avail[0]) || 'Blue'];
  return ['Purple', 'Blue'];
}

/**
 * Generates one complete auto-rolled Classic Dice Duel round (2v2 highest sum, re-rolls ties).
 */
export function rollClassicDuelRound(
  roundNumber: number,
  rng: () => number = Math.random
): DuelRound {
  const rolls: DuelRoundRoll[] = [];
  for (let attempt = 1; attempt <= 6; attempt++) {
    const l1 = rollDiePip(rng);
    const l2 = rollDiePip(rng);
    const r1 = rollDiePip(rng);
    const r2 = rollDiePip(rng);
    const leftSum = l1 + l2;
    const rightSum = r1 + r2;

    if (leftSum !== rightSum) {
      const winner: 'left' | 'right' = leftSum > rightSum ? 'left' : 'right';
      rolls.push({
        rollNumber: attempt,
        leftValues: [l1, l2],
        rightValues: [r1, r2],
        winner,
      });
      return { roundNumber, rolls, roundWinner: winner };
    }

    if (attempt < 6) {
      rolls.push({
        rollNumber: attempt,
        leftValues: [l1, l2],
        rightValues: [r1, r2],
        winner: 'tie',
      });
    } else {
      const winner: 'left' | 'right' = rng() < 0.5 ? 'left' : 'right';
      rolls.push({
        rollNumber: attempt,
        leftValues: [l1, l2],
        rightValues: [r1, r2],
        winner,
      });
      return { roundNumber, rolls, roundWinner: winner };
    }
  }

  return {
    roundNumber,
    rolls,
    roundWinner: 'left',
  };
}

/**
 * Generates one complete auto-rolled Color Dice Duel round.
 * Three colored arena dice are rolled each turn; each die matching a player's 2 picked colors
 * scores 1 hit for that player. Higher hit count wins the round (ties auto-reroll).
 */
export function rollColorDuelRound(
  roundNumber: number,
  leftColors: readonly DiceColor[],
  rightColors: readonly DiceColor[],
  rng: () => number = Math.random
): DuelRound {
  const leftSet = new Set(leftColors);
  const rightSet = new Set(rightColors);
  const rolls: DuelRoundRoll[] = [];

  for (let attempt = 1; attempt <= 8; attempt++) {
    const c1 = rollDieColor(rng);
    const c2 = rollDieColor(rng);
    const c3 = rollDieColor(rng);
    const rolledColors: DiceColor[] = [c1, c2, c3];

    const p1 = rollDiePip(rng);
    const p2 = rollDiePip(rng);
    const p3 = rollDiePip(rng);

    const leftHits = rolledColors.filter((c) => leftSet.has(c)).length;
    const rightHits = rolledColors.filter((c) => rightSet.has(c)).length;

    if (leftHits !== rightHits) {
      const winner: 'left' | 'right' = leftHits > rightHits ? 'left' : 'right';
      rolls.push({
        rollNumber: attempt,
        leftValues: [p1, p2],
        rightValues: [p3, leftHits],
        rolledColors,
        leftHits,
        rightHits,
        winner,
      });
      return { roundNumber, rolls, roundWinner: winner };
    }

    if (attempt < 8) {
      rolls.push({
        rollNumber: attempt,
        leftValues: [p1, p2],
        rightValues: [p3, leftHits],
        rolledColors,
        leftHits,
        rightHits,
        winner: 'tie',
      });
    } else {
      const winner: 'left' | 'right' = rng() < 0.5 ? 'left' : 'right';
      rolls.push({
        rollNumber: attempt,
        leftValues: [p1, p2],
        rightValues: [p3, leftHits],
        rolledColors,
        leftHits,
        rightHits,
        winner,
      });
      return { roundNumber, rolls, roundWinner: winner };
    }
  }

  return {
    roundNumber,
    rolls,
    roundWinner: 'left',
  };
}

export function pickWeightedJackpotWinner(
  entries: JackpotEntry[],
  rng: () => number = Math.random
): JackpotEntry {
  if (entries.length === 0) {
    throw new Error('Cannot draw winner from empty Jackpot pot.');
  }
  const total = entries.reduce((acc, e) => acc + Math.max(0, e.wagerValue), 0);
  let ticket = rng() * total;
  for (const e of entries) {
    ticket -= Math.max(0, e.wagerValue);
    if (ticket <= 0) return e;
  }
  return entries[entries.length - 1];
}

export function filterAndSortRapPets(
  pets: PetItem[],
  search: string,
  rarity: 'All' | 'Titanic' | 'Huge' | 'Exclusive'
): PetItem[] {
  const q = search.trim().toLowerCase();
  return pets
    .filter((p) => {
      if (rarity !== 'All' && p.rarity !== rarity) return false;
      if (q && !p.name.toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => b.value - a.value);
}

export interface LevelProgress {
  level: number;
  xpPercent: number;
  currentLevelThreshold: number;
  nextLevelThreshold: number;
  remainingToNext: number;
}

/**
 * Computes player level and XP progress dynamically from totalWagered (Gems/RAP),
 * keeping Firestore level/xpPercent fields rule-compliant while giving live progression.
 */
export function computeLevelProgress(totalWagered: number): LevelProgress {
  const safe = Math.max(0, Math.floor(Number(totalWagered) || 0));
  if (safe <= 0) {
    return {
      level: 1,
      xpPercent: 0,
      currentLevelThreshold: 0,
      nextLevelThreshold: 5_000_000,
      remainingToNext: 5_000_000,
    };
  }

  let level = 1;
  let threshold = 0;
  let step = 5_000_000;
  while (level < 200 && safe >= threshold + step) {
    threshold += step;
    level += 1;
    step = Math.round(step * 1.25);
  }

  const nextThreshold = threshold + step;
  const span = Math.max(1, nextThreshold - threshold);
  const progress = Math.max(0, safe - threshold);
  const xpPercent = level >= 200 ? 100 : Math.min(99, Math.floor((progress / span) * 100));
  const remainingToNext = level >= 200 ? 0 : Math.max(0, nextThreshold - safe);

  return {
    level,
    xpPercent,
    currentLevelThreshold: threshold,
    nextLevelThreshold: nextThreshold,
    remainingToNext,
  };
}
