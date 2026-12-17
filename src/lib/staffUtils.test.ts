import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addPetToInventory,
  canOpenStaffPanel,
  formatMuteRemaining,
  getRoleDefaultPermissions,
  hasStaffCapability,
  isUserActivelyMuted,
  removePetFromInventory,
} from './staffUtils';
import { isOwnerUser } from '../data/mockData';

test('isOwnerUser grants access to verified Roblox littlechimp_og and owner emails', () => {
  assert.equal(isOwnerUser('littlechimp_og', null, 'Player', true, 'roblox_12345'), true);
  assert.equal(isOwnerUser('littlechimp_og', null, 'Player', false, 'roblox_12345'), true);
  assert.equal(isOwnerUser('littlechimp_og', null, 'Player', false, 'discord_999'), false);
  assert.equal(isOwnerUser('OtherUser', 'nadirgamer119@gmail.com', 'Player'), true);
  assert.equal(isOwnerUser('OtherUser', 'random@example.com', 'Player'), false);
});

test('role default permissions and explicit overrides work correctly', () => {
  const modUser = {
    uid: 'u1',
    rank: 'Moderator' as const,
    role: 'Moderator' as const,
    permissions: { ...getRoleDefaultPermissions('Moderator'), canManageInventory: true },
    robloxUsername: 'HelperGuy',
    isVerified: true,
  };
  assert.equal(hasStaffCapability(modUser, 'canMute'), true);
  assert.equal(hasStaffCapability(modUser, 'canManageInventory'), true);
  assert.equal(hasStaffCapability(modUser, 'canManageRoles'), false);
  assert.equal(canOpenStaffPanel(modUser), true);

  const regularPlayer = {
    uid: 'u2',
    rank: 'Player' as const,
    role: 'Player' as const,
    robloxUsername: 'Guest99',
    isVerified: false,
  };
  assert.equal(canOpenStaffPanel(regularPlayer), false);
});

test('mute status evaluates permanent and timed expiry accurately', () => {
  const now = 1_000_000;
  assert.equal(isUserActivelyMuted({ isMuted: true, mutedUntilMs: 0 }, now), true);
  assert.equal(isUserActivelyMuted({ isMuted: true, mutedUntilMs: now + 60_000 }, now), true);
  assert.equal(isUserActivelyMuted({ isMuted: true, mutedUntilMs: now - 1000 }, now), false);
  assert.equal(formatMuteRemaining(0, now), 'Permanent mute');
  assert.equal(formatMuteRemaining(now + 125_000, now), '2m 5s left');
});

test('inventory add and remove helpers update pet lists cleanly', () => {
  const petA = {
    id: 'p1',
    name: 'Huge Cat',
    rarity: 'Huge' as const,
    value: 50_000_000,
    accentColor: '#38bdf8',
  };
  const petB = {
    id: 'p2',
    name: 'Titanic Cat',
    rarity: 'Titanic' as const,
    value: 5_000_000_000,
    accentColor: '#f59e0b',
  };
  const added = addPetToInventory([petA], petB);
  assert.equal(added.length, 2);
  assert.equal(added[0].id, 'p2');
  const removed = removePetFromInventory(added, 'p1');
  assert.equal(removed.length, 1);
  assert.equal(removed[0].id, 'p2');
});
