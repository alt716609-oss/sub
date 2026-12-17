import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PresenceTracker } from './presence.ts';

test('PresenceTracker deduplicates multi-tab guests and signed-in users without double counting', () => {
  const tracker = new PresenceTracker(30_000);
  const t0 = 1_000_000;

  // Visitor A opens 2 tabs as guest (same browserId, different tabIds) -> counts as 1
  tracker.heartbeat({ browserId: 'browser_a', tabId: 'tab_a1', page: 'home' }, t0);
  const s1 = tracker.heartbeat({ browserId: 'browser_a', tabId: 'tab_a2', page: 'coinflip' }, t0 + 100);
  assert.equal(s1.onlineCount, 1);
  assert.equal(s1.guestCount, 1);
  assert.equal(s1.signedInCount, 0);

  // Visitor A signs in on tab_a1 while tab_a2 is still open -> MUST still be 1 total (0 guests, 1 signed in)!
  const s2 = tracker.heartbeat(
    {
      browserId: 'browser_a',
      tabId: 'tab_a1',
      page: 'home',
      user: { uid: 'discord_1', username: 'Alice', level: 12, rank: 'Player' },
    },
    t0 + 200
  );
  assert.equal(s2.onlineCount, 1);
  assert.equal(s2.signedInCount, 1);
  assert.equal(s2.guestCount, 0);
  assert.equal(s2.onlinePlayers[0]?.username, 'Alice');

  // Unauthenticated race heartbeat on tab_a1 MUST NOT demote Alice or create a duplicate guest
  const sRace = tracker.heartbeat({ browserId: 'browser_a', tabId: 'tab_a1', page: 'jackpot' }, t0 + 300);
  assert.equal(sRace.onlineCount, 1);
  assert.equal(sRace.signedInCount, 1);
  assert.equal(sRace.guestCount, 0);

  // Same signed-in user opens a phone browser -> still 1 unique signed-in player
  const s3 = tracker.heartbeat(
    {
      browserId: 'browser_a_phone',
      tabId: 'tab_phone_1',
      page: 'coinflip',
      user: { uid: 'discord_1', username: 'Alice', level: 12, rank: 'Player' },
    },
    t0 + 400
  );
  assert.equal(s3.onlineCount, 1);
  assert.equal(s3.signedInCount, 1);

  // Closing 1 tab (tab_a1) keeps Alice online because her phone tab is still open!
  const sCloseOne = tracker.leave({ tabId: 'tab_a1', browserId: 'browser_a' }, t0 + 500);
  assert.equal(sCloseOne.onlineCount, 1);
  assert.equal(sCloseOne.signedInCount, 1);
  assert.equal(tracker.isUserOnline('discord_1', t0 + 500), true);

  // Second visitor Bob joins as guest -> 2 total (1 signed-in + 1 guest)
  const s4 = tracker.heartbeat({ browserId: 'browser_b', tabId: 'tab_b1', page: 'dice-duels' }, t0 + 600);
  assert.equal(s4.onlineCount, 2);
  assert.equal(s4.signedInCount, 1);
  assert.equal(s4.guestCount, 1);
});

test('PresenceTracker handles instant tab leave, explicit logout, TTL expiry, and real-time listeners', () => {
  const tracker = new PresenceTracker(20_000);
  const t0 = 5_000_000;
  const observedCounts: number[] = [];
  const unsubscribe = tracker.subscribe((summary) => observedCounts.push(summary.onlineCount));

  tracker.heartbeat(
    {
      browserId: 'browser_1',
      tabId: 'tab_1',
      user: { uid: 'roblox_99', username: 'Bob', level: 5, rank: 'VIP' },
    },
    t0
  );
  tracker.heartbeat({ browserId: 'browser_2', tabId: 'tab_2' }, t0 + 500);
  assert.deepEqual(observedCounts, [1, 2]);

  // Explicit logout transitions Bob to guest immediately without lingering as signed-in
  const afterLogout = tracker.leave(
    { browserId: 'browser_1', tabId: 'tab_1', uid: 'roblox_99', logout: true },
    t0 + 1_000
  );
  assert.equal(afterLogout.onlineCount, 2);
  assert.equal(afterLogout.signedInCount, 0);
  assert.equal(afterLogout.guestCount, 2);
  assert.equal(tracker.isUserOnline('roblox_99', t0 + 1_000), false);

  // Closing tab_2 drops count immediately from 2 -> 1
  const afterLeave = tracker.leave({ tabId: 'tab_2', browserId: 'browser_2' }, t0 + 1_500);
  assert.equal(afterLeave.onlineCount, 1);

  // After TTL passes with no heartbeat, remaining tab expires cleanly to 0
  const afterExpiry = tracker.getSummary(t0 + 25_000);
  assert.equal(afterExpiry.onlineCount, 0);

  unsubscribe();
});
