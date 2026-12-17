import assert from 'node:assert/strict';
import test from 'node:test';
import { computeMergedFirestorePatch } from './progressMerge.ts';

test('merges Discord/Roblox saved gems, pets, stats, and verification into a fresh Firebase user', () => {
  const result = computeMergedFirestorePatch(
    'fb_user_1',
    {
      uid: 'fb_user_1',
      robloxId: 0,
      robloxUsername: 'Player',
      gems: 0,
      inventory: [],
      totalWagered: 0,
      played: 0,
      isVerified: false,
    },
    {
      robloxId: 987654,
      robloxUsername: 'CoolPetPlayer',
      displayName: 'Cool Pet',
      avatarUrl: 'https://tr.rbxcdn.com/avatar.png',
      gems: 250_000_000,
      inventory: [
        {
          id: 'pet-1',
          name: 'Huge Hippomelon',
          rarity: 'Huge',
          value: 65_000_000,
          accentColor: '#38bdf8',
        },
      ],
      totalWagered: 120_000_000,
      netProfit: 45_000_000,
      biggestWin: 90_000_000,
      played: 4,
      won: 3,
      lost: 1,
      isVerified: true,
      verificationMethod: 'Roblox Bio Verified (open-cloud-v2)',
      discordId: '123456789012345678',
      discordUsername: 'coolpet',
    }
  );

  assert.ok(result);
  assert.equal(result.mergedBalances, true);
  assert.equal(result.patch.gems, 250_000_000);
  assert.equal((result.patch.inventory as any[]).length, 1);
  assert.equal(result.patch.robloxId, 987654);
  assert.equal(result.patch.robloxUsername, 'CoolPetPlayer');
  assert.equal(result.patch.isVerified, true);
  assert.equal(result.patch.discordId, '123456789012345678');
  assert.equal(result.patch.played, 4);
  assert.equal(result.patch.won, 3);
  assert.equal(result.patch.lost, 1);
});

test('never double-credits balances when mergedIntoFirebaseUid already matches fbUid', () => {
  const result = computeMergedFirestorePatch(
    'fb_user_1',
    {
      uid: 'fb_user_1',
      robloxId: 987654,
      robloxUsername: 'CoolPetPlayer',
      gems: 250_000_000,
      inventory: [
        {
          id: 'pet-1',
          name: 'Huge Hippomelon',
          rarity: 'Huge',
          value: 65_000_000,
          accentColor: '#38bdf8',
        },
      ],
      totalWagered: 120_000_000,
      played: 4,
      isVerified: true,
    },
    {
      mergedIntoFirebaseUid: 'fb_user_1',
      robloxId: 987654,
      robloxUsername: 'CoolPetPlayer',
      gems: 250_000_000,
      inventory: [
        {
          id: 'pet-1',
          name: 'Huge Hippomelon',
          rarity: 'Huge',
          value: 65_000_000,
          accentColor: '#38bdf8',
        },
      ],
      totalWagered: 120_000_000,
      played: 4,
      isVerified: true,
    }
  );

  assert.equal(result, null);
});

test('deduplicates pets when merging server inventory into existing Firestore inventory', () => {
  const result = computeMergedFirestorePatch(
    'fb_user_2',
    {
      uid: 'fb_user_2',
      robloxId: 0,
      gems: 100,
      inventory: [
        {
          id: 'pet-shared',
          name: 'Huge Corgi',
          rarity: 'Huge',
          value: 50,
          accentColor: '#f43f5e',
        },
      ],
    },
    {
      gems: 250,
      inventory: [
        {
          id: 'pet-shared',
          name: 'Huge Corgi',
          rarity: 'Huge',
          value: 50,
          accentColor: '#f43f5e',
        },
        {
          id: 'pet-new',
          name: 'Titanic Dragon',
          rarity: 'Titanic',
          value: 5000,
          accentColor: '#f59e0b',
        },
      ],
    }
  );

  assert.ok(result);
  assert.equal(result.mergedBalances, true);
  assert.equal(result.patch.gems, 350);
  const inv = result.patch.inventory as any[];
  assert.equal(inv.length, 2);
  assert.deepEqual(
    inv.map((p) => p.id),
    ['pet-shared', 'pet-new']
  );
});
