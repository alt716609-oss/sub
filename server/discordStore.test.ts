import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, describe, it } from 'node:test';
import {
  adjustStoredUserGems,
  advanceDuelRoomServer,
  applyTradeStatusChange,
  cancelCoinflipServer,
  consumeStoredPendingProofClaim,
  createCoinflipServer,
  createDuelRoomServer,
  createPromoCodeServer,
  ensureStoreHydrated,
  exportFullStoreBackup,
  findStoredUserByUid,
  flushStoreToRemote,
  getArenaSnapshot,
  getAuthorizedOAuthMemberVaultStats,
  getDiscordProfile,
  getLeaderboardServer,
  getRobloxProfile,
  getStorageMode,
  getStoredRainState,
  getTaxTreasuryServer,
  importAndMergeStoreBackup,
  joinCoinflipServer,
  joinDuelRoomServer,
  joinJackpotServer,
  finalizeJackpotRoundServer,
  linkDiscordAndRobloxAccount,
  listAllStoredUsers,
  listAuthorizedOAuthMemberBackups,
  listDiscordTransactions,
  listPublicTipRecipients,
  listRobloxTransactions,
  listTradesForDiscord,
  listUserTipHistory,
  MIN_TIP_GEMS,
  modifyStoredUserInventory,
  recordServerBackupSnapshot,
  redeemPromoCodeServer,
  restoreOwnerDirectoryFromBackupIfWiped,
  restoreUserFromBackupIfWiped,
  saveAuthorizedOAuthMemberBackup,
  saveStoredPendingProofClaim,
  saveStoredRainState,
  saveTradeTicket,
  sendGemTipServer,
  updateAuthorizedOAuthMemberTokens,
  updateStoredUserFields,
  upsertDiscordProfile,
  upsertRobloxProfile,
} from './discordStore.ts';
import {
  createSignedOwnerDirectoryBackupToken,
  createSignedUserBackupToken,
  verifySignedOwnerDirectoryBackupToken,
  verifySignedUserBackupToken,
} from './backupTokens.ts';
import { decryptVaultSecret, encryptVaultSecret } from './memberVaultCrypto.ts';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps99flip-store-test-'));

function resetStoreMemoryOnly() {
  (globalThis as Record<string, unknown>).__ps99DiscordStore = undefined;
}

function resetStoreDiskAndMemory() {
  resetStoreMemoryOnly();
  if (fs.existsSync(tmpDir)) {
    for (const entry of fs.readdirSync(tmpDir)) {
      fs.rmSync(path.join(tmpDir, entry), { recursive: true, force: true });
    }
  }
}

describe('server/discordStore unified identity, progress persistence, and arena economy', () => {
  beforeEach(() => {
    process.env['PS99_DATA_DIR'] = tmpDir;
    resetStoreDiskAndMemory();
  });

  after(() => {
    resetStoreMemoryOnly();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('restores linked Roblox account, Owner rank, Gems, Pets, and trades when re-logging in with Discord after logout/restart', () => {
    // 1. User logs in with Discord
    upsertDiscordProfile('990011223344556677', {
      discordUsername: 'chimp_disc',
      discordDisplayName: 'Chimp',
      discordAvatarUrl: 'https://cdn.discordapp.com/avatars/1/a.png',
      guildJoined: true,
    });

    // 2. Links their Roblox account (littlechimp_og -> gets Owner rank)
    const linked = linkDiscordAndRobloxAccount('990011223344556677', {
      robloxId: 777001,
      robloxUsername: 'littlechimp_og',
      displayName: 'LittleChimp',
      avatarUrl: 'https://tr.rbxcdn.com/avatar1.png',
      isVerified: true,
      verificationMethod: 'Verified (Public Bio)',
    });

    assert.equal(linked.canonicalUid, 'discord_990011223344556677');
    assert.equal(linked.robloxId, 777001);
    assert.equal(linked.robloxUsername, 'littlechimp_og');
    assert.equal(linked.rank, 'Owner');

    // 3. Earns Gems, receives a Pet, and completes a deposit trade
    adjustStoredUserGems(linked.canonicalUid!, 250_000);
    modifyStoredUserInventory(linked.canonicalUid!, 'add', {
      id: 'pet-huge-cat-1',
      name: 'Huge Hell Rock',
      rarity: 'Huge',
      value: 45_000_000,
      accentColor: '#f43f5e',
    });

    saveTradeTicket({
      id: 'tr-test-1',
      uid: linked.canonicalUid!,
      discordId: '990011223344556677',
      discordUsername: 'chimp_disc',
      robloxId: 777001,
      robloxUsername: 'littlechimp_og',
      type: 'deposit',
      items: [],
      gemAmount: 100_000,
      status: 'pending',
      settledInFirebase: false,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    });
    applyTradeStatusChange('tr-test-1', 'completed', 'Owner', 'discord');

    // 4. Simulate full logout + server reboot (clear in-memory cache & reload from JSON disk)
    resetStoreMemoryOnly();

    // 5. User logs back in with Discord ONLY
    const reLoggedIn = upsertDiscordProfile('990011223344556677', {
      discordUsername: 'chimp_disc',
      discordDisplayName: 'Chimp',
      discordAvatarUrl: 'https://cdn.discordapp.com/avatars/1/a.png',
    });

    assert.equal(reLoggedIn.robloxId, 777001);
    assert.equal(reLoggedIn.robloxUsername, 'littlechimp_og');
    assert.equal(reLoggedIn.gems, 350_000);
    assert.equal(reLoggedIn.inventory.length, 1);
    assert.equal(reLoggedIn.inventory[0].id, 'pet-huge-cat-1');
    assert.equal(reLoggedIn.rank, 'Owner');
    assert.equal(listTradesForDiscord('990011223344556677').length, 1);
    assert.equal(listDiscordTransactions('990011223344556677').length >= 1, true);

    // 6. Logging in via Roblox Bio Verification resolves the exact same progress
    const viaRoblox = getRobloxProfile(777001);
    assert.ok(viaRoblox);
    assert.equal(viaRoblox!.canonicalUid, 'discord_990011223344556677');
    assert.equal(viaRoblox!.gems, 350_000);
    assert.equal(listRobloxTransactions(777001).length >= 1, true);
  });

  it('merges pre-existing unlinked Discord and Roblox accounts once without overwriting or double-counting', () => {
    const robloxFirst = upsertRobloxProfile(888002, {
      robloxUsername: 'GemGrinder',
      displayName: 'GemGrinder',
      gems: 50_000,
      inventory: [
        {
          id: 'pet-a',
          name: 'Huge Happy Rock',
          rarity: 'Huge',
          value: 40_000_000,
          accentColor: '#38bdf8',
        },
      ],
      played: 3,
      won: 2,
      lost: 1,
      totalWagered: 90_000,
    });
    assert.equal(robloxFirst.gems, 50_000);

    upsertDiscordProfile('112233445566778899', {
      discordUsername: 'grinder_dc',
      discordDisplayName: 'Grinder',
      gems: 20_000,
      inventory: [
        {
          id: 'pet-b',
          name: 'Titanic Cat',
          rarity: 'Titanic',
          value: 2_000_000_000,
          accentColor: '#f59e0b',
        },
      ],
      played: 1,
      won: 1,
      totalWagered: 15_000,
    });

    const unified = linkDiscordAndRobloxAccount('112233445566778899', {
      robloxId: 888002,
      robloxUsername: 'GemGrinder',
      isVerified: true,
    });

    assert.equal(unified.gems, 70_000);
    assert.equal(unified.inventory.length, 2);
    assert.equal(unified.played, 4);
    assert.equal(unified.won, 3);
    assert.equal(unified.totalWagered, 105_000);

    // Re-upserting either side after linking must NOT double-count balances
    const afterDiscordReauth = upsertDiscordProfile('112233445566778899', {
      discordUsername: 'grinder_dc',
    });
    const afterRobloxReauth = upsertRobloxProfile(888002, {
      robloxUsername: 'GemGrinder',
    });
    assert.equal(afterDiscordReauth.gems, 70_000);
    assert.equal(afterRobloxReauth.gems, 70_000);
    assert.equal(getDiscordProfile('112233445566778899')?.inventory.length, 2);
  });

  it('settles CoinFlip, Dice Duel, Jackpot, 5% Tax Vault, and Promo Codes atomically on disk', () => {
    const p1 = upsertDiscordProfile('100000000000000001', {
      discordUsername: 'p1',
      robloxId: 1001,
      robloxUsername: 'PlayerOne',
      gems: 1_000_000,
      isVerified: true,
    });
    const p2 = upsertRobloxProfile(1002, {
      robloxUsername: 'PlayerTwo',
      gems: 1_000_000,
      isVerified: true,
    });

    const uid1 = p1.canonicalUid!;
    const uid2 = p2.canonicalUid!;

    // Coinflip create + cancel refunds full gems
    const cfCancel = createCoinflipServer(uid1, { pets: [], gemAmount: 100_000, side: 'Ruby' });
    assert.equal(findStoredUserByUid(uid1)!.gems, 900_000);
    cancelCoinflipServer(uid1, cfCancel.id);
    assert.equal(findStoredUserByUid(uid1)!.gems, 1_000_000);

    // Live Coinflip completion takes 5% PvP tax into Tax Vault
    const cfLive = createCoinflipServer(uid1, { pets: [], gemAmount: 100_000, side: 'Ruby' });
    const cfDone = joinCoinflipServer(uid2, cfLive.id, false, { pets: [], gemAmount: 100_000 });
    assert.equal(cfDone.status, 'completed');
    const treasuryAfterCf = getTaxTreasuryServer();
    assert.equal(treasuryAfterCf.gems, 10_000); // 5% of 200,000 = 10,000

    // Winner received 190,000 -> total combined player gems = 2,000,000 - 10,000 = 1,990,000
    const sumAfterCf = findStoredUserByUid(uid1)!.gems + findStoredUserByUid(uid2)!.gems;
    assert.equal(sumAfterCf, 1_990_000);

    // Dice Duel create -> join -> advance to completion
    const room = createDuelRoomServer(uid1, {
      pets: [],
      gemAmount: 50_000,
      firstTo: 3,
      duelMode: 'classic',
      diceColors: ['Red', 'Green'],
    });
    joinDuelRoomServer(uid2, room.id, false, {
      pets: [],
      gemAmount: 50_000,
      diceColors: ['Purple', 'Blue'],
    });
    let currentRoom = advanceDuelRoomServer(room.id);
    for (let i = 0; i < 12 && currentRoom && currentRoom.status !== 'completed'; i++) {
      currentRoom = advanceDuelRoomServer(room.id);
    }
    assert.equal(currentRoom?.status, 'completed');
    assert.equal(getTaxTreasuryServer().gems, 15_000); // +5,000 from 100,000 duel pot

    // Jackpot join + finalize
    const jp1 = joinJackpotServer(uid1, { pets: [], gemAmount: 40_000 });
    joinJackpotServer(uid2, { pets: [], gemAmount: 60_000 });
    const jpDone = finalizeJackpotRoundServer(jp1.id);
    assert.equal(jpDone?.status, 'completed');
    assert.equal(getTaxTreasuryServer().gems, 20_000); // +5,000 from 100,000 jackpot pot

    // Promo code redemption grants once only
    createPromoCodeServer('LAUNCH50K', 50_000);
    const r1 = redeemPromoCodeServer(uid1, 'LAUNCH50K');
    const r2 = redeemPromoCodeServer(uid1, 'LAUNCH50K');
    assert.equal(r1.ok, true);
    assert.equal(r2.ok, false);

    // Reload from disk and verify arena leaderboard + treasury survived reboot
    resetStoreMemoryOnly();
    const snapshot = getArenaSnapshot(true);
    assert.equal(snapshot.leaderboard.length, 2);
    assert.equal(snapshot.taxTreasury?.gems, 20_000);
  });

  it('hydrates and flushes state to Vercel KV REST across serverless cold starts (including Rain & OAuth claims)', async () => {
    const remoteKvMap = new Map<string, string>();
    const origFetch = globalThis.fetch;
    process.env['KV_REST_API_URL'] = 'https://mock-kv.upstash.io';
    process.env['KV_REST_API_TOKEN'] = 'mock-kv-token';

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('https://mock-kv.upstash.io/get/')) {
        const key = decodeURIComponent(url.split('/get/')[1] || '');
        return new Response(JSON.stringify({ result: remoteKvMap.get(key) ?? null }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === 'https://mock-kv.upstash.io' && init?.method === 'POST') {
        const cmd = JSON.parse(String(init.body || '[]')) as string[];
        if (cmd[0] === 'SET') {
          remoteKvMap.set(cmd[1], cmd[2]);
          return new Response(JSON.stringify({ result: 'OK' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    try {
      assert.equal(getStorageMode(), 'kv');

      // Lambda 1 writes user profile, rain pool, and OAuth claim
      const user = upsertDiscordProfile('880011223344556677', {
        discordUsername: 'vercel_tester',
        robloxId: 999111,
        robloxUsername: 'VercelPlayer',
        gems: 2_500_000,
        isVerified: true,
      });
      saveStoredRainState({
        active: true,
        potGems: 500_000,
        endsAtMs: Date.now() + 60_000,
        startedBy: 'littlechimp_og',
        participants: [{ uid: user.canonicalUid!, username: 'VercelPlayer' }],
      });
      saveStoredPendingProofClaim({
        claimCode: 'dclm.test',
        proofHash: 'abcd1234',
        sessionId: 'dsess.test',
        sessionPayload: {
          accessToken: 'at',
          discordUser: {
            id: '880011223344556677',
            username: 'vercel_tester',
            globalName: 'Vercel',
            avatarUrl: '',
          },
          guildJoinStatus: 'joined',
        },
        expiresAt: Date.now() + 60_000,
      });
      await flushStoreToRemote();
      assert.equal(remoteKvMap.has('ps99flip:store:v1'), true);

      // Simulate Lambda 2 cold start (wiped memory + wiped disk)
      resetStoreDiskAndMemory();
      (globalThis as Record<string, unknown>).__ps99RemoteHydratedAt = 0;

      await ensureStoreHydrated(true);

      const restored = getDiscordProfile('880011223344556677');
      assert.equal(restored?.gems, 2_500_000);
      assert.equal(restored?.robloxUsername, 'VercelPlayer');

      const restoredRain = getStoredRainState();
      assert.equal(restoredRain.active, true);
      assert.equal(restoredRain.potGems, 500_000);
      assert.equal(restoredRain.participants.length, 1);

      const restoredClaim = consumeStoredPendingProofClaim('abcd1234');
      assert.equal(restoredClaim?.sessionId, 'dsess.test');
    } finally {
      globalThis.fetch = origFetch;
      delete process.env['KV_REST_API_URL'];
      delete process.env['KV_REST_API_TOKEN'];
      (globalThis as Record<string, unknown>).__ps99RemoteHydratedAt = 0;
      (globalThis as Record<string, unknown>).__ps99RemoteDirty = false;
    }
  });

  it('supports Owner Force Win across Coinflip, Classic & Color Dice Duels, and Jackpot without leaking secrets in snapshots', () => {
    const owner = upsertDiscordProfile('999000111222333444', {
      discordUsername: 'owner_dc',
      robloxId: 555001,
      robloxUsername: 'littlechimp_og',
      gems: 5_000_000,
      isVerified: true,
    });
    const player = upsertRobloxProfile(555002, {
      robloxUsername: 'ChallengerOne',
      gems: 5_000_000,
      isVerified: true,
    });

    const ownerUid = owner.canonicalUid!;
    const playerUid = player.canonicalUid!;

    // Non-owner forceWin attempt is ignored by store even if passed directly
    const cfNonOwner = createCoinflipServer(ownerUid, { pets: [], gemAmount: 100_000, side: 'Ruby' });
    const cfNonOwnerDone = joinCoinflipServer(playerUid, cfNonOwner.id, false, {
      pets: [],
      gemAmount: 100_000,
      forceWin: true,
    });
    assert.equal(cfNonOwnerDone.status, 'completed');

    // 1. Coinflip Force Win guarantees Owner wins
    for (let i = 0; i < 6; i++) {
      const cf = createCoinflipServer(playerUid, { pets: [], gemAmount: 50_000, side: i % 2 === 0 ? 'Ruby' : 'Sapphire' });
      const done = joinCoinflipServer(ownerUid, cf.id, true, {
        pets: [],
        gemAmount: 50_000,
        forceWin: true,
      });
      assert.equal(done.status, 'completed');
      assert.equal(done.winnerUid, ownerUid);
    }

    // 2. Classic Dice Duel Force Win guarantees Owner reaches firstTo and wins
    const classicRoom = createDuelRoomServer(playerUid, {
      pets: [],
      gemAmount: 50_000,
      firstTo: 3,
      duelMode: 'classic',
      diceColors: ['Red', 'Green'],
    });
    joinDuelRoomServer(ownerUid, classicRoom.id, true, {
      pets: [],
      gemAmount: 50_000,
      diceColors: ['Purple', 'Blue'],
      forceWin: true,
    });

    // Public snapshot must NOT leak forcedDuelWinners
    const snapDuringDuel = getArenaSnapshot(true) as Record<string, unknown>;
    assert.equal('forcedDuelWinners' in snapDuringDuel, false);
    assert.equal('forcedJackpotWinners' in snapDuringDuel, false);

    let classicState = advanceDuelRoomServer(classicRoom.id);
    for (let i = 0; i < 10 && classicState && classicState.status !== 'completed'; i++) {
      classicState = advanceDuelRoomServer(classicRoom.id);
    }
    assert.equal(classicState?.status, 'completed');
    assert.equal(classicState?.rightScore, 3);
    assert.equal((classicState?.leftScore ?? 0) >= 1 && (classicState?.leftScore ?? 0) < 3, true);

    // 3. Color Dice Duel Force Win guarantees Owner wins while looking natural (opponent wins 1-2 rounds)
    const colorRoom = createDuelRoomServer(playerUid, {
      pets: [],
      gemAmount: 50_000,
      firstTo: 3,
      duelMode: 'color',
      diceColors: ['Red', 'Green'],
    });
    joinDuelRoomServer(ownerUid, colorRoom.id, true, {
      pets: [],
      gemAmount: 50_000,
      diceColors: ['Purple', 'Blue'],
      forceWin: true,
    });
    let colorState = advanceDuelRoomServer(colorRoom.id);
    for (let i = 0; i < 10 && colorState && colorState.status !== 'completed'; i++) {
      colorState = advanceDuelRoomServer(colorRoom.id);
    }
    assert.equal(colorState?.status, 'completed');
    assert.equal(colorState?.rightScore, 3);
    assert.equal((colorState?.leftScore ?? 0) >= 1 && (colorState?.leftScore ?? 0) < 3, true);

    // 4. Jackpot Force Win guarantees Owner wins pot when round finalizes
    const jpRound = joinJackpotServer(playerUid, { pets: [], gemAmount: 900_000 }, false);
    joinJackpotServer(ownerUid, { pets: [], gemAmount: 10_000, forceWin: true }, true);
    const snapBeforeFinalize = getArenaSnapshot(true) as Record<string, unknown>;
    assert.equal('forcedJackpotWinners' in snapBeforeFinalize, false);

    const jpDone = finalizeJackpotRoundServer(jpRound.id);
    assert.equal(jpDone?.status, 'completed');
    assert.equal(jpDone?.winnerUid, ownerUid);
  });

  it('prevents an empty deploy file with a future updatedAtMs from blocking remote KV hydration or wiping players', async () => {
    const remoteKvMap = new Map<string, string>();
    const origFetch = globalThis.fetch;
    process.env['KV_REST_API_URL'] = 'https://mock-kv-future.upstash.io';
    process.env['KV_REST_API_TOKEN'] = 'mock-kv-token';

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('https://mock-kv-future.upstash.io/get/')) {
        const key = decodeURIComponent(url.split('/get/')[1] || '');
        return new Response(JSON.stringify({ result: remoteKvMap.get(key) ?? null }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === 'https://mock-kv-future.upstash.io' && init?.method === 'POST') {
        const cmd = JSON.parse(String(init.body || '[]')) as string[];
        if (cmd[0] === 'SET') {
          remoteKvMap.set(cmd[1], cmd[2]);
          return new Response(JSON.stringify({ result: 'OK' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    try {
      // Seed real production player in remote KV
      const seeded = upsertDiscordProfile('777111222333444555', {
        discordUsername: 'whale_player',
        robloxId: 444999,
        robloxUsername: 'WhalePlayer',
        gems: 500_000_000,
        totalWagered: 50_000_000,
        played: 12,
        won: 8,
        isVerified: true,
      });
      assert.ok((seeded.level || 0) > 1);
      await flushStoreToRemote();

      // Simulate redeploy with an empty local JSON file stamped with a future timestamp (e.g. year 2099)
      resetStoreDiskAndMemory();
      (globalThis as Record<string, unknown>).__ps99RemoteHydratedAt = 0;
      (globalThis as Record<string, unknown>).__ps99HasHydratedRemoteOnce = false;
      fs.writeFileSync(
        path.join(tmpDir, 'discord-store.json'),
        JSON.stringify({
          profilesByDiscordId: {},
          profilesByRobloxId: {},
          registeredUsersByUid: {},
          updatedAtMs: Date.now() + 1000 * 60 * 60 * 24 * 365,
        }),
        'utf8'
      );

      // Hydrate on cold start — MUST load the real KV data instead of keeping the empty future-dated file!
      await ensureStoreHydrated(true);
      const restored = getDiscordProfile('777111222333444555');
      assert.equal(restored?.gems, 500_000_000);
      assert.equal(restored?.totalWagered, 50_000_000);
      assert.ok((restored?.level || 0) > 1);
      assert.equal(listAllStoredUsers().length, 1);
      assert.ok((listAllStoredUsers()[0]?.level || 0) > 1);
      assert.ok((getLeaderboardServer()[0]?.level || 0) > 1);
    } finally {
      globalThis.fetch = origFetch;
      delete process.env['KV_REST_API_URL'];
      delete process.env['KV_REST_API_TOKEN'];
      (globalThis as Record<string, unknown>).__ps99RemoteHydratedAt = 0;
      (globalThis as Record<string, unknown>).__ps99HasHydratedRemoteOnce = false;
      (globalThis as Record<string, unknown>).__ps99RemoteDirty = false;
    }
  });

  it('recovers wiped player progress, level, and Owner Panel directory via signed backup tokens and blocks tampered/replay restores', () => {
    process.env['OAUTH_STATE_SECRET'] = 'test-deploy-persistent-secret';
    try {
      const owner = upsertDiscordProfile('101010101010101010', {
        discordUsername: 'owner_disc',
        robloxId: 10001,
        robloxUsername: 'littlechimp_og',
        gems: 9_000_000,
        totalWagered: 25_000_000,
        played: 6,
        won: 4,
        isVerified: true,
      });
      const player = upsertRobloxProfile(20002, {
        robloxUsername: 'HighLevelPlayer',
        gems: 75_000_000,
        totalWagered: 80_000_000,
        played: 20,
        won: 11,
        inventory: [
          {
            id: 'pet-titanic-1',
            name: 'Titanic Cat',
            rarity: 'Titanic',
            value: 5_000_000_000,
            accentColor: '#f59e0b',
          },
        ],
        isVerified: true,
      });

      const allBefore = listAllStoredUsers();
      assert.equal(allBefore.length, 2);
      const playerSnap = allBefore.find((u) => u.uid === player.canonicalUid)!;
      assert.ok((playerSnap.level || 0) > 1);

      const userBackupToken = createSignedUserBackupToken(playerSnap);
      const ownerDirToken = createSignedOwnerDirectoryBackupToken({ users: allBefore });

      // Tampering must fail verification
      assert.equal(verifySignedUserBackupToken(`${userBackupToken}tamper`), null);
      assert.equal(verifySignedOwnerDirectoryBackupToken(`${ownerDirToken}tamper`), null);

      const verifiedUser = verifySignedUserBackupToken(userBackupToken);
      assert.ok(verifiedUser);

      // Simulate full container wipe on Render Free deploy
      resetStoreDiskAndMemory();
      assert.equal(listAllStoredUsers().length, 0);

      // User reconnects with fresh empty shell record, then auto-restores signed backup
      upsertRobloxProfile(20002, { robloxUsername: 'HighLevelPlayer', isVerified: true });
      const restoreRes = restoreUserFromBackupIfWiped(verifiedUser!.user);
      assert.equal(restoreRes.restored, true);
      assert.equal(restoreRes.user?.gems, 75_000_000);
      assert.equal(restoreRes.user?.totalWagered, 80_000_000);
      assert.equal(restoreRes.user?.inventory.length, 1);
      assert.equal(restoreRes.user?.level, playerSnap.level);

      // Anti-replay: once user has live progress (e.g. spends gems), re-submitting old token MUST be rejected
      adjustStoredUserGems(player.canonicalUid!, -10_000_000);
      assert.equal(findStoredUserByUid(player.canonicalUid!)?.gems, 65_000_000);
      const replayRes = restoreUserFromBackupIfWiped(verifiedUser!.user);
      assert.equal(replayRes.restored, false);
      assert.equal(findStoredUserByUid(player.canonicalUid!)?.gems, 65_000_000);

      // Full wipe + Owner directory restore brings ALL players back onto the Owner Panel list
      resetStoreDiskAndMemory();
      const verifiedDir = verifySignedOwnerDirectoryBackupToken(ownerDirToken);
      assert.ok(verifiedDir);
      const dirRes = restoreOwnerDirectoryFromBackupIfWiped({
        users: verifiedDir!.users,
      });
      assert.equal(dirRes.restoredUsersCount, 2);
      const afterDirRestore = listAllStoredUsers();
      assert.equal(afterDirRestore.length, 2);
      assert.equal(afterDirRestore.find((u) => u.uid === owner.canonicalUid)?.gems, 9_000_000);
      assert.equal(afterDirRestore.find((u) => u.uid === player.canonicalUid)?.level, playerSnap.level);

      // Full JSON export + import after wipe preserves everything
      const exported = exportFullStoreBackup();
      resetStoreDiskAndMemory();
      assert.equal(listAllStoredUsers().length, 0);
      const imported = importAndMergeStoreBackup(exported);
      assert.equal(imported.usersCount, 2);
      assert.equal(findStoredUserByUid(player.canonicalUid!)?.gems, 75_000_000);
    } finally {
      delete process.env['OAUTH_STATE_SECRET'];
    }
  });

  it('executes atomic Gem tips with exact conservation, idempotency protection, and blocks every dupe vector', () => {
    process.env['OAUTH_STATE_SECRET'] = 'test-tip-anti-dupe-secret';
    try {
      const sender = upsertDiscordProfile('202020202020202020', {
        discordUsername: 'rich_sender',
        robloxId: 30001,
        robloxUsername: 'RichSender',
        gems: 10_000_000,
        isVerified: true,
      });
      const receiver = upsertRobloxProfile(30002, {
        robloxUsername: 'LuckyReceiver',
        gems: 2_000_000,
        isVerified: true,
      });
      const bannedUser = upsertRobloxProfile(30003, {
        robloxUsername: 'BannedPlayer',
        gems: 500_000,
        isVerified: true,
      });
      updateStoredUserFields(bannedUser.canonicalUid!, { isBanned: true, banReason: 'Scam' });

      const senderUid = sender.canonicalUid!;
      const receiverUid = receiver.canonicalUid!;
      const baseNow = Date.now() + 10_000;

      // Public recipients list excludes self & banned users and marks online players first
      const recipients = listPublicTipRecipients(senderUid, '', new Set([receiverUid]));
      assert.equal(recipients.length, 1);
      assert.equal(recipients[0].uid, receiverUid);
      assert.equal(recipients[0].isOnline, true);

      // 1. Valid atomic tip transfer
      const tip1 = sendGemTipServer({
        senderUid,
        recipientUsername: '@LuckyReceiver',
        amount: 2_500_000,
        note: 'GG nice duel!',
        idempotencyKey: 'tip_valid_key_0001',
        announceInChat: true,
        nowMs: baseNow,
      });
      assert.equal(tip1.ok, true);
      if (tip1.ok) {
        assert.equal(tip1.idempotentReplay, false);
        assert.equal(tip1.sender.gems, 7_500_000);
        assert.equal(tip1.recipient.gems, 4_500_000);
        // Exact balance conservation
        assert.equal(tip1.sender.gems + tip1.recipient.gems, 12_000_000);
        // Must NEVER inflate totalWagered or level
        assert.equal(tip1.sender.totalWagered, 0);
        assert.equal(tip1.recipient.totalWagered, 0);
      }

      // Tip history & transactions recorded for both players
      assert.equal(listUserTipHistory(senderUid).length, 1);
      assert.equal(listUserTipHistory(receiverUid).length, 1);
      assert.equal(listDiscordTransactions('202020202020202020').some((t) => t.type === 'tip_sent'), true);
      assert.equal(listRobloxTransactions(30002).some((t) => t.type === 'tip_received'), true);

      // 2. Idempotency replay (double-click / network retry) MUST NOT transfer twice
      const replay = sendGemTipServer({
        senderUid,
        recipientUid: receiverUid,
        amount: 2_500_000,
        idempotencyKey: 'tip_valid_key_0001',
        nowMs: baseNow + 100,
      });
      assert.equal(replay.ok, true);
      if (replay.ok) {
        assert.equal(replay.idempotentReplay, true);
      }
      assert.equal(findStoredUserByUid(senderUid)?.gems, 7_500_000);
      assert.equal(findStoredUserByUid(receiverUid)?.gems, 4_500_000);

      // 3. Cooldown spam (< 3s with a new idempotency key) MUST be rejected
      const spamRes = sendGemTipServer({
        senderUid,
        recipientUid: receiverUid,
        amount: 10_000,
        idempotencyKey: 'tip_spam_key_0002',
        nowMs: baseNow + 1_000,
      });
      assert.equal(spamRes.ok, false);
      if (!spamRes.ok) assert.equal(spamRes.status, 429);

      // 4. Reject every invalid / exploit payload with ZERO balance mutation
      const exploitCases: Array<{ label: string; amount: number; toUid?: string; toName?: string; key?: unknown }> = [
        { label: 'negative', amount: -100_000, toUid: receiverUid, key: 'tip_exp_neg_001' },
        { label: 'zero', amount: 0, toUid: receiverUid, key: 'tip_exp_zero_002' },
        { label: 'below_min', amount: MIN_TIP_GEMS - 1, toUid: receiverUid, key: 'tip_exp_min_003' },
        { label: 'float', amount: 10_000.5, toUid: receiverUid, key: 'tip_exp_flt_004' },
        { label: 'NaN', amount: Number.NaN, toUid: receiverUid, key: 'tip_exp_nan_005' },
        { label: 'Infinity', amount: Number.POSITIVE_INFINITY, toUid: receiverUid, key: 'tip_exp_inf_006' },
        { label: 'string_coerced', amount: '10000' as unknown as number, toUid: receiverUid, key: 'tip_exp_str_007' },
        { label: 'over_balance', amount: 7_500_001, toUid: receiverUid, key: 'tip_exp_ovr_008' },
        { label: 'self_uid', amount: 10_000, toUid: senderUid, key: 'tip_exp_slf_009' },
        { label: 'self_username', amount: 10_000, toName: 'RichSender', key: 'tip_exp_slfn_010' },
        { label: 'banned_recipient', amount: 10_000, toUid: bannedUser.canonicalUid!, key: 'tip_exp_ban_011' },
        { label: 'bot_recipient', amount: 10_000, toUid: 'bot_test_arena_1', key: 'tip_exp_bot_012' },
        { label: 'bad_key', amount: 10_000, toUid: receiverUid, key: 'short' },
      ];

      let tick = baseNow + 10_000;
      for (const c of exploitCases) {
        tick += 5_000;
        const res = sendGemTipServer({
          senderUid,
          recipientUid: c.toUid,
          recipientUsername: c.toName,
          amount: c.amount,
          idempotencyKey: c.key,
          nowMs: tick,
        });
        assert.equal(res.ok, false, `Expected exploit case "${c.label}" to fail`);
      }

      // Balances must remain untouched after all exploit attempts
      assert.equal(findStoredUserByUid(senderUid)?.gems, 7_500_000);
      assert.equal(findStoredUserByUid(receiverUid)?.gems, 4_500_000);

      // 5. Anti-Backup-Replay Dupe:
      // Grab a valid signed backup token while sender has 7.5M Gems, then tip ALL 7.5M Gems away (balance = 0).
      // Re-submitting that old backup token MUST be rejected because the sender already has tip/transaction history!
      const preDrainSnap = findStoredUserByUid(senderUid)!;
      const oldBackupToken = createSignedUserBackupToken(preDrainSnap);
      const verifiedOld = verifySignedUserBackupToken(oldBackupToken);
      assert.ok(verifiedOld);

      const drainTip = sendGemTipServer({
        senderUid,
        recipientUid: receiverUid,
        amount: 7_500_000,
        idempotencyKey: 'tip_drain_all_0099',
        nowMs: tick + 10_000,
      });
      assert.equal(drainTip.ok, true);
      assert.equal(findStoredUserByUid(senderUid)?.gems, 0);
      assert.equal(findStoredUserByUid(receiverUid)?.gems, 12_000_000);

      const dupeRestoreAttempt = restoreUserFromBackupIfWiped(verifiedOld!.user);
      assert.equal(dupeRestoreAttempt.restored, false);
      assert.equal(findStoredUserByUid(senderUid)?.gems, 0);
      assert.equal(findStoredUserByUid(receiverUid)?.gems, 12_000_000);

      // 6. Banned sender cannot tip
      updateStoredUserFields(receiverUid, { isBanned: true, banReason: 'Suspended' });
      const bannedSenderTip = sendGemTipServer({
        senderUid: receiverUid,
        recipientUid: senderUid,
        amount: 100_000,
        idempotencyKey: 'tip_banned_sender_0100',
        nowMs: tick + 20_000,
      });
      assert.equal(bannedSenderTip.ok, false);
      if (!bannedSenderTip.ok) assert.equal(bannedSenderTip.status, 403);
    } finally {
      delete process.env['OAUTH_STATE_SECRET'];
    }
  });

  it('encrypts OAuth member backup tokens at rest, supports token rotation, and strips tokens from JSON exports', () => {
    process.env['OAUTH_STATE_SECRET'] = 'test-member-vault-encryption-secret';
    try {
      // 1. Direct AES-256-GCM encryption & tamper rejection
      const cipher1 = encryptVaultSecret('discord_access_secret_token_123');
      const cipher2 = encryptVaultSecret('discord_access_secret_token_123');
      assert.ok(cipher1.startsWith('encv1:'));
      assert.notEqual(cipher1, cipher2); // unique random IV each time
      assert.equal(decryptVaultSecret(cipher1), 'discord_access_secret_token_123');
      assert.equal(decryptVaultSecret(`${cipher1}tampered`), null);
      assert.equal(decryptVaultSecret('plaintext-not-encrypted'), null);

      // 2. Save OAuth-verified member into persistent backup vault
      const stored = saveAuthorizedOAuthMemberBackup({
        discordId: '555666777888999000',
        discordUsername: 'loyal_member',
        discordDisplayName: 'Loyal Member',
        accessToken: 'at_initial_token',
        refreshToken: 'rt_initial_token',
        expiresInSeconds: 604_800,
        scope: 'identify email guilds guilds.join',
        sourceGuildId: '111222333444555666',
      });
      assert.ok(stored);
      assert.ok(stored!.encryptedAccessToken.startsWith('encv1:'));
      assert.equal(stored!.encryptedAccessToken.includes('at_initial_token'), false);
      assert.equal(stored!.encryptedRefreshToken?.includes('rt_initial_token'), false);

      recordServerBackupSnapshot({
        guildId: '111222333444555666',
        guildName: '99flip Official',
        memberCount: 142,
        savedAuthorizedCount: 1,
        savedByDiscordId: '101010101010101010',
        savedByUsername: 'littlechimp_og',
        savedAtMs: Date.now(),
      });

      // 3. Reload from disk and verify decrypted tokens & stats survive restart
      resetStoreMemoryOnly();
      const stats = getAuthorizedOAuthMemberVaultStats();
      assert.equal(stats.totalSaved, 1);
      assert.equal(stats.activeCount, 1);
      assert.equal(stats.withRefreshTokenCount, 1);
      assert.equal(stats.lastSnapshot?.guildName, '99flip Official');

      const members = listAuthorizedOAuthMemberBackups();
      assert.equal(members.length, 1);
      assert.equal(members[0].accessToken, 'at_initial_token');
      assert.equal(members[0].refreshToken, 'rt_initial_token');

      // 4. Token rotation during restore updates both access & refresh tokens
      updateAuthorizedOAuthMemberTokens('555666777888999000', {
        accessToken: 'at_rotated_token',
        refreshToken: 'rt_rotated_token',
        expiresInSeconds: 604_800,
        lastRestoreStatus: 'added',
      });
      const afterRotate = listAuthorizedOAuthMemberBackups();
      assert.equal(afterRotate[0].accessToken, 'at_rotated_token');
      assert.equal(afterRotate[0].refreshToken, 'rt_rotated_token');
      assert.equal(afterRotate[0].lastRestoreStatus, 'added');

      // 5. Public/Owner JSON store export MUST NEVER contain OAuth member tokens
      const exported = exportFullStoreBackup() as Record<string, unknown>;
      assert.equal(
        Object.keys((exported.savedOAuthMembersByDiscordId as Record<string, unknown>) || {}).length,
        0
      );
      const serializedExport = JSON.stringify(exported);
      assert.equal(serializedExport.includes('at_rotated_token'), false);
      assert.equal(serializedExport.includes('rt_rotated_token'), false);
      assert.equal(serializedExport.includes('encv1:'), false);
    } finally {
      delete process.env['OAUTH_STATE_SECRET'];
    }
  });
});



