import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DICE_COLORS,
  PVP_TAX_RATE,
  computeLevelProgress,
  computeMatchPayoutSummary,
  computePvpTaxSplit,
  filterAndSortRapPets,
  pickRemainingColors,
  pickWeightedJackpotWinner,
  rollClassicDuelRound,
  rollColorDuelRound,
} from './arenaMath.ts';
import type { JackpotEntry, PetItem } from '../types.ts';

test('computePvpTaxSplit takes exact 5% gem tax without over-taxing small pet pots', () => {
  const petA: PetItem = { id: 'p1', name: 'Huge Happy Rock', rarity: 'Huge', value: 50_000_000, accentColor: '#fff' };
  const petB: PetItem = { id: 'p2', name: 'Huge Hell Rock', rarity: 'Huge', value: 50_000_000, accentColor: '#fff' };

  const gemOnly = computePvpTaxSplit(20_000_000, []);
  assert.equal(gemOnly.taxGems, 1_000_000);
  assert.equal(gemOnly.winnerGems, 19_000_000);
  assert.equal(gemOnly.taxPets.length, 0);
  assert.equal(PVP_TAX_RATE, 0.05);

  const twoPetOnly = computePvpTaxSplit(0, [petA, petB]);
  assert.equal(twoPetOnly.taxGems, 0);
  assert.equal(twoPetOnly.taxPets.length, 0);
  assert.equal(twoPetOnly.winnerPets.length, 2);

  // Multi-pet pot with >= 3 pets and a small <= 12% pet sends that pet to Owner Tax Inventory
  const smallPet: PetItem = { id: 'p3', name: 'Exclusive Owl', rarity: 'Exclusive', value: 5_000_000, accentColor: '#fff' };
  const multiPet = computePvpTaxSplit(0, [petA, petB, smallPet]);
  assert.equal(multiPet.taxPets.length, 1);
  assert.equal(multiPet.taxPets[0].id, 'p3');
  assert.equal(multiPet.winnerPets.length, 2);
});

test('rollClassicDuelRound auto-rolls 2v2 dice and resolves ties cleanly', () => {
  // First attempt ties (6+1 = 7 vs 3+4 = 7), second attempt left wins (6+6 vs 1+2)
  const seq = [
    0.99, 0.01, 0.49, 0.65, // attempt 1: [6,1]=7 vs [3,4]=7 -> tie
    0.99, 0.99, 0.01, 0.25, // attempt 2: [6,6]=12 vs [1,2]=3 -> left
  ];
  let idx = 0;
  const rd = rollClassicDuelRound(1, () => seq[idx++] ?? 0.5);
  assert.equal(rd.roundNumber, 1);
  assert.equal(rd.rolls.length, 2);
  assert.equal(rd.rolls[0].winner, 'tie');
  assert.equal(rd.rolls[1].winner, 'left');
  assert.equal(rd.roundWinner, 'left');
});

test('rollColorDuelRound awards round based on matching 3 rolled dice colors', () => {
  // Left picked Red, Green (indices 0, 1); Right picked Purple, Blue (indices 2, 3)
  // Roll 3 colors: Red (0.01 -> 0), Red (0.01 -> 0), Purple (0.4 -> 2) => leftHits=2, rightHits=1 -> left wins
  const seq = [
    0.01, 0.01, 0.4, // 3 colors: Red, Red, Purple
    0.2, 0.5, 0.8,   // 3 pip faces
  ];
  let idx = 0;
  const rd = rollColorDuelRound(2, ['Red', 'Green'], ['Purple', 'Blue'], () => seq[idx++] ?? 0.1);
  assert.equal(rd.roundNumber, 2);
  assert.equal(rd.roundWinner, 'left');
  assert.equal(rd.rolls[0].leftHits, 2);
  assert.equal(rd.rolls[0].rightHits, 1);
  assert.deepEqual(rd.rolls[0].rolledColors, ['Red', 'Red', 'Purple']);
});

test('pickRemainingColors avoids taken creator colors', () => {
  const picked = pickRemainingColors(['Red', 'Green']);
  assert.equal(picked.length, 2);
  assert.ok(!['Red', 'Green'].includes(picked[0]));
  assert.ok(!['Red', 'Green'].includes(picked[1]));
  assert.notEqual(picked[0], picked[1]);
  assert.equal(DICE_COLORS.length, 6);
});

test('pickWeightedJackpotWinner selects proportional winner from live PvP entries', () => {
  const entries: JackpotEntry[] = [
    { uid: 'u1', userId: 1, username: 'Alpha', color: '#f43f5e', wagerValue: 1_000_000, pets: [], gemAmount: 1_000_000 },
    { uid: 'u2', userId: 2, username: 'Beta', color: '#38bdf8', wagerValue: 9_000_000, pets: [], gemAmount: 9_000_000 },
  ];
  assert.equal(pickWeightedJackpotWinner(entries, () => 0.05).uid, 'u1');
  assert.equal(pickWeightedJackpotWinner(entries, () => 0.5).uid, 'u2');
});

test('filterAndSortRapPets filters by search query and rarity descending by value', () => {
  const sample: PetItem[] = [
    { id: '1', name: 'Huge Happy Rock', rarity: 'Huge', value: 45_000_000, accentColor: '#fff' },
    { id: '2', name: 'Titanic Hippomelon', rarity: 'Titanic', value: 8_200_000_000, accentColor: '#fff' },
    { id: '3', name: 'Huge Hell Rock', rarity: 'Huge', value: 52_000_000, accentColor: '#fff' },
  ];

  const hugeRock = filterAndSortRapPets(sample, 'rock', 'Huge');
  assert.equal(hugeRock.length, 2);
  assert.equal(hugeRock[0].name, 'Huge Hell Rock');

  const titanic = filterAndSortRapPets(sample, '', 'Titanic');
  assert.equal(titanic.length, 1);
  assert.equal(titanic[0].name, 'Titanic Hippomelon');
});

test('computeLevelProgress calculates deterministic levels and XP bars from totalWagered', () => {
  const start = computeLevelProgress(0);
  assert.equal(start.level, 1);
  assert.equal(start.xpPercent, 0);
  assert.equal(start.remainingToNext, 5_000_000);

  const midFirst = computeLevelProgress(2_500_000);
  assert.equal(midFirst.level, 1);
  assert.equal(midFirst.xpPercent, 50);

  const higher = computeLevelProgress(1_000_000_000);
  assert.ok(higher.level > 5);
  assert.ok(higher.xpPercent >= 0 && higher.xpPercent <= 99);
});

test('computeMatchPayoutSummary computes gross pot, 5% tax, and net winner payout for mixed pots', () => {
  const pet: PetItem = { id: 'p-mix', name: 'Huge Hell Rock', rarity: 'Huge', value: 80_000_000, accentColor: '#fff' };
  const summary = computeMatchPayoutSummary(20_000_000, [pet]);
  assert.equal(summary.grossPotValue, 100_000_000);
  // 5% of 100M pot = 5M tax taken from the 20M gems
  assert.equal(summary.taxValue, 5_000_000);
  assert.equal(summary.split.taxGems, 5_000_000);
  assert.equal(summary.split.winnerGems, 15_000_000);
  assert.equal(summary.netWinnerTotal, 95_000_000);
});

