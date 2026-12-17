import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import fs from 'node:fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import {
  ROBLOX_SESSION_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  consumePendingClaim,
  consumePendingClaimByProof,
  createDiscordSessionToken,
  createOAuthState,
  createPendingClaim,
  createRobloxChallengeToken,
  createRobloxSessionToken,
  deleteDiscordSession,
  deleteRobloxSession,
  getDiscordSession,
  getRedirectUri,
  getRobloxSession,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  resolveRequestOrigin,
  saveDiscordSession,
  saveRobloxSession,
  verifyRobloxChallengeToken,
} from './server/oauthHelpers.ts';
import { verifyFirebaseBearerToken } from './server/firebaseJwt.ts';
import { computeLevelProgress } from './src/lib/arenaMath.ts';
import { getGlobalPresenceTracker } from './server/presence.ts';
import {
  createSignedOwnerDirectoryBackupToken,
  createSignedUserBackupToken,
  verifySignedOwnerDirectoryBackupToken,
  verifySignedUserBackupToken,
} from './server/backupTokens.ts';
import {
  adjustStoredUserGems,
  advanceDuelRoomServer,
  appendChatMessageServer,
  appendUserTransaction,
  applyTradeStatusChange,
  cancelCoinflipServer,
  cancelDuelRoomServer,
  clearChatMessagesServer,
  clearTestBotMatchesServer,
  createCoinflipServer,
  createDuelRoomServer,
  createPromoCodeServer,
  createTaxEventServer,
  deleteDuelRoomByOwnerServer,
  ensureStoreHydrated,
  exportFullStoreBackup,
  finalizeJackpotRoundServer,
  findStoredUserByUid,
  flushStoreToRemote,
  getArenaSnapshot,
  getBotSettings,
  getDiscordProfile,
  getRobloxProfile,
  getSiteConfigServer,
  getStorageDiagnostics,
  getStorageMode,
  getStoredRainState,
  getTaxTreasuryServer,
  getTradeTicket,
  giveawayFromTaxServer,
  importAndMergeStoreBackup,
  joinCoinflipServer,
  joinDuelRoomServer,
  joinJackpotServer,
  linkDiscordAndRobloxAccount,
  listAllStoredUsers,
  listAllTicketTrades,
  listChatMessagesServer,
  listDiscordTransactions,
  listPromoCodesServer,
  listPublicTipRecipients,
  listRobloxTransactions,
  listTradesForDiscord,
  listTradesForRoblox,
  listUserTipHistory,
  markTradeSettledInFirebase,
  modifyStoredUserInventory,
  postTestBotMatchServer,
  redeemPromoCodeServer,
  restoreOwnerDirectoryFromBackupIfWiped,
  restoreUserFromBackupIfWiped,
  sendGemTipServer,
  MIN_TIP_GEMS,
  MAX_TIP_GEMS,
  sanitizeStoredPet,
  saveAuthorizedOAuthMemberBackup,
  saveStoredRainState,
  saveTradeTicket,
  takeTaxToOwnerServer,
  updateBotSettings,
  updateSiteConfigServer,
  updateStoredUserFields,
  upsertDiscordProfile,
  upsertRegisteredUserSnapshot,
  upsertRobloxProfile,
  type DiscordTicketTrade,
  type StoredUserPermissions,
  type StoredUserRole,
  type StoredUserWarning,
} from './server/discordStore.ts';
import {
  addDiscordUserToGuild,
  createDepositTicketChannel,
  getDiscordBotStatus,
  initDiscordBot,
  sendDiscordWarningDM,
  syncTicketStatusToDiscord,
} from './server/discordBot.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const OWNER_EMAILS = ['nadirgamer119@gmail.com', 'nadireditor85@gmail.com'] as const;
const OWNER_ROBLOX_USERNAME = 'littlechimp_og';

function readCleanEnv(name: string): string {
  const raw = (process.env[name] || '').trim();
  if (
    (raw.startsWith('"') && raw.endsWith('"')) ||
    (raw.startsWith("'") && raw.endsWith("'"))
  ) {
    return raw.slice(1, -1).trim();
  }
  return raw;
}

function isOwnerEmailServer(email?: string | null, emailVerified?: boolean): boolean {
  if (!email || !emailVerified) return false;
  return OWNER_EMAILS.includes(email.trim().toLowerCase() as (typeof OWNER_EMAILS)[number]);
}

function defaultPermissionsForRoleServer(role: StoredUserRole): StoredUserPermissions {
  if (role === 'Owner' || role === 'Admin') {
    return {
      canMute: true,
      canWarn: true,
      canBan: true,
      canManageInventory: true,
      canManageTrades: true,
      canManageRoles: true,
      canAccessOwnerPanel: true,
    };
  }
  if (role === 'Moderator') {
    return {
      canMute: true,
      canWarn: true,
      canBan: true,
      canManageInventory: false,
      canManageTrades: false,
      canManageRoles: false,
      canAccessOwnerPanel: true,
    };
  }
  if (role === 'Helper') {
    return {
      canMute: true,
      canWarn: true,
      canBan: false,
      canManageInventory: false,
      canManageTrades: false,
      canManageRoles: false,
      canAccessOwnerPanel: true,
    };
  }
  return {
    canMute: false,
    canWarn: false,
    canBan: false,
    canManageInventory: false,
    canManageTrades: false,
    canManageRoles: false,
    canAccessOwnerPanel: false,
  };
}

function normalizeRoleServer(raw: unknown): StoredUserRole {
  if (
    raw === 'Owner' ||
    raw === 'Admin' ||
    raw === 'Moderator' ||
    raw === 'Helper' ||
    raw === 'VIP' ||
    raw === 'Player'
  ) {
    return raw;
  }
  return 'Player';
}

function userHasCapabilityServer(
  role: StoredUserRole,
  perms: StoredUserPermissions | undefined,
  cap: keyof StoredUserPermissions
): boolean {
  if (role === 'Owner') return true;
  if (perms && typeof perms[cap] === 'boolean') return Boolean(perms[cap]);
  return Boolean(defaultPermissionsForRoleServer(role)[cap]);
}

const isRenderRuntime = Boolean(process.env['RENDER'] || process.env['RENDER_EXTERNAL_URL']);
const isAiStudioContainer =
  !isRenderRuntime &&
  Boolean(process.env['APP_URL'] && /^https:\/\/ais-(dev|pre)-/i.test(process.env['APP_URL']));
const PORT = isAiStudioContainer ? 3000 : Number(process.env['PORT'] || 3000) || 3000;
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '5mb' }));
app.use(express.text({ type: 'text/plain', limit: '64kb' }));
app.use(cookieParser());

// Hydrate durable Postgres/KV/disk store before handlers execute, and flush remote writes before sending JSON on mutations.
app.use(['/api', '/auth'], async (req, res, next) => {
  await ensureStoreHydrated();
  const method = (req.method || 'GET').toUpperCase();
  const mode = getStorageMode();
  if (
    (mode === 'postgres' || mode === 'kv') &&
    (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE')
  ) {
    const origJson = res.json.bind(res);
    res.json = ((body?: unknown) => {
      void flushStoreToRemote().finally(() => {
        origJson(body);
      });
      return res;
    }) as express.Response['json'];
  }
  next();
});

app.get(['/api/health', '/healthz'], (_req, res) => {
  const status = getDiscordBotStatus();
  const diagnostics = getStorageDiagnostics();
  const presence = getGlobalPresenceTracker().getSummary();
  res.json({
    ok: true,
    runtime: process.env['VERCEL'] ? 'vercel-serverless' : isRenderRuntime ? 'render-node' : 'node',
    storageMode: diagnostics.mode,
    storageDiagnostics: diagnostics,
    onlineCount: presence.onlineCount,
    registeredUsersCount: listAllStoredUsers().length,
    oauthConfigured: status.oauthConfigured,
    botConfigured: status.botConfigured,
    guildConfigured: status.guildConfigured,
  });
});

// Live Online Players Presence Endpoints (Real-time SSE + Heartbeat + Leave Beacon)
app.get('/api/presence', (_req, res) => {
  res.json(getGlobalPresenceTracker().getSummary());
});

app.get('/api/presence/stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const tabId = typeof req.query.tabId === 'string' ? req.query.tabId : '';
  const browserId = typeof req.query.browserId === 'string' ? req.query.browserId : '';
  const page = typeof req.query.page === 'string' ? req.query.page : undefined;
  const caller = await resolveActiveCaller(req).catch(() => null);
  const tracker = getGlobalPresenceTracker();

  const sendEvent = (summary: ReturnType<typeof tracker.getSummary>) => {
    try {
      res.write(`data: ${JSON.stringify(summary)}\n\n`);
    } catch {
      // Ignore closed stream writes
    }
  };

  const initialSummary = tracker.heartbeat({
    tabId,
    browserId,
    page,
    hasStream: true,
    user: caller
      ? {
          uid: caller.uid,
          username: caller.username,
          avatarUrl: caller.stored?.avatarUrl || undefined,
          level: computeLevelProgress(caller.stored?.totalWagered || 0).level,
          rank: caller.role || 'Player',
        }
      : null,
  });
  sendEvent(initialSummary);

  const unsubscribe = tracker.subscribe(sendEvent);
  const keepAliveTimer = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
      if (tabId) {
        tracker.heartbeat({ tabId, browserId, hasStream: true });
      }
    } catch {
      // Stream closed
    }
  }, 20_000);

  let cleanedUp = false;
  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    clearInterval(keepAliveTimer);
    unsubscribe();
    if (tabId) {
      tracker.leave({ tabId, browserId });
    }
  };

  req.on('close', cleanup);
  req.on('aborted', cleanup);
});

app.post('/api/presence/heartbeat', async (req, res) => {
  const clientId = typeof req.body?.clientId === 'string' ? req.body.clientId : '';
  const browserId = typeof req.body?.browserId === 'string' ? req.body.browserId : clientId;
  const tabId = typeof req.body?.tabId === 'string' ? req.body.tabId : clientId;
  const page = typeof req.body?.page === 'string' ? req.body.page : undefined;
  const caller = await resolveActiveCaller(req).catch(() => null);
  const summary = getGlobalPresenceTracker().heartbeat({
    clientId,
    browserId,
    tabId,
    page,
    user: caller
      ? {
          uid: caller.uid,
          username: caller.username,
          avatarUrl: caller.stored?.avatarUrl || undefined,
          level: computeLevelProgress(caller.stored?.totalWagered || 0).level,
          rank: caller.role || 'Player',
        }
      : null,
  });
  res.json(summary);
});

app.post('/api/presence/leave', async (req, res) => {
  let parsedBody: Record<string, unknown> = {};
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      parsedBody = JSON.parse(req.body) as Record<string, unknown>;
    } catch {
      parsedBody = {};
    }
  } else if (req.body && typeof req.body === 'object') {
    parsedBody = req.body as Record<string, unknown>;
  }
  const clientId = typeof parsedBody.clientId === 'string' ? parsedBody.clientId : '';
  const browserId = typeof parsedBody.browserId === 'string' ? parsedBody.browserId : clientId;
  const tabId = typeof parsedBody.tabId === 'string' ? parsedBody.tabId : '';
  const logout = Boolean(parsedBody.logout);
  const caller = await resolveActiveCaller(req).catch(() => null);
  const summary = getGlobalPresenceTracker().leave({
    clientId,
    browserId,
    tabId,
    uid: caller?.uid,
    logout,
  });
  res.json(summary);
});

// Zero-Dupe Serialized Player Tipping Endpoints
let tipMutationTail: Promise<void> = Promise.resolve();
function withSerializedTipLock<T>(task: () => Promise<T>): Promise<T> {
  const run = tipMutationTail.then(task, task);
  tipMutationTail = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

app.get('/api/tips/recipients', async (req, res) => {
  const caller = await resolveActiveCaller(req).catch(() => null);
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const presence = getGlobalPresenceTracker().getSummary();
  const onlineUids = new Set(presence.onlinePlayers.map((p) => p.uid));
  const recipients = listPublicTipRecipients(caller?.uid, q, onlineUids);
  res.json({
    ok: true,
    minTipGems: MIN_TIP_GEMS,
    maxTipGems: MAX_TIP_GEMS,
    recipients,
  });
});

app.get('/api/tips/history', async (req, res) => {
  const caller = await resolveActiveCaller(req);
  if (!caller) {
    res.status(401).json({ error: 'Sign in required to view tip history.' });
    return;
  }
  res.json({
    ok: true,
    tips: listUserTipHistory(caller.uid),
  });
});

app.post('/api/tips/send', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin, req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const caller = await resolveActiveCaller(req);
  if (!caller) {
    res.status(401).json({ error: 'Please sign in before tipping another player.' });
    return;
  }

  try {
    const result = await withSerializedTipLock(async () => {
      const storageMode = getStorageMode();
      if (storageMode === 'postgres' || storageMode === 'kv') {
        await ensureStoreHydrated(true);
      }

      const rawAmount = req.body?.amount;
      const numericAmount = typeof rawAmount === 'number' ? rawAmount : Number.NaN;
      const transfer = sendGemTipServer({
        senderUid: caller.uid,
        recipientUid: typeof req.body?.recipientUid === 'string' ? req.body.recipientUid : undefined,
        recipientUsername:
          typeof req.body?.recipientUsername === 'string' ? req.body.recipientUsername : undefined,
        amount: numericAmount,
        note: typeof req.body?.note === 'string' ? req.body.note : undefined,
        idempotencyKey: req.body?.idempotencyKey,
        announceInChat: req.body?.announceInChat !== false,
      });

      if (transfer.ok && !transfer.idempotentReplay && (storageMode === 'postgres' || storageMode === 'kv')) {
        await flushStoreToRemote();
      }
      return transfer;
    });

    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }

    res.json({
      ok: true,
      idempotentReplay: result.idempotentReplay,
      tip: result.tip,
      user: result.sender,
      recipient: {
        uid: result.recipient.uid,
        username: result.recipient.robloxUsername || result.recipient.displayName || 'Player',
        gems: result.recipient.gems,
      },
      backupToken: createSignedUserBackupToken(result.sender),
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to process tip transfer.',
    });
  }
});

function isHttpsRequest(req: express.Request): boolean {
  return Boolean(req.secure || resolveRequestOrigin(req).startsWith('https://'));
}

function getBaseCookieOptions(req: express.Request) {
  const isHttps = isHttpsRequest(req);
  return {
    httpOnly: true,
    secure: isHttps,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    path: '/',
  };
}

function getStateCookieOptions(req: express.Request) {
  const isHttps = isHttpsRequest(req);
  return {
    httpOnly: true,
    secure: isHttps,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    path: '/auth/callback',
  };
}

const VALID_DISCORD_SID_RE =
  /^(?:[a-f0-9]{32,128}|dsess\.[a-zA-Z0-9_-]{8,128}\.[a-zA-Z0-9_-]{8,2048}\.[a-zA-Z0-9_-]{8,128})$/i;

function getDiscordSessionId(req: express.Request): string | undefined {
  const cookieSid = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof cookieSid === 'string' && VALID_DISCORD_SID_RE.test(cookieSid)) {
    return cookieSid;
  }
  const headerSid = req.headers['x-discord-session'];
  if (typeof headerSid === 'string' && VALID_DISCORD_SID_RE.test(headerSid.trim())) {
    return headerSid.trim();
  }
  return undefined;
}


const VALID_ROBLOX_SID_RE =
  /^(?:[a-f0-9]{32,128}|rsess\.[a-zA-Z0-9_-]{8,128}\.[a-zA-Z0-9_-]{8,2048}\.[a-zA-Z0-9_-]{8,128})$/i;

function getRobloxSessionId(req: express.Request): string | undefined {
  const cookieSid = req.cookies?.[ROBLOX_SESSION_COOKIE_NAME];
  if (typeof cookieSid === 'string' && VALID_ROBLOX_SID_RE.test(cookieSid)) {
    return cookieSid;
  }
  const headerSid = req.headers['x-roblox-session'];
  if (typeof headerSid === 'string' && VALID_ROBLOX_SID_RE.test(headerSid.trim())) {
    return headerSid.trim();
  }
  return undefined;
}

interface ChallengeRecord {
  userId: number;
  username: string;
  displayName: string;
  avatarUrl: string;
  code: string;
  createdAt: number;
}

interface Ps99RapPet {
  id: string;
  name: string;
  rarity: 'Titanic' | 'Huge' | 'Exclusive';
  value: number;
  variant: 'Normal' | 'Golden' | 'Rainbow' | 'Shiny';
  imageUrl: string;
}

const verificationChallenges = new Map<number, ChallengeRecord>();
const avatarCache = new Map<number, { url: string; cachedAt: number }>();
const lookupCache = new Map<
  string,
  {
    user: {
      id: number;
      name: string;
      displayName: string;
      hasVerifiedBadge: boolean;
      created: string | null;
      isBanned: boolean;
      avatarUrl: string | null;
    };
    cachedAt: number;
  }
>();
const imageCache = new Map<string, { buffer: Buffer; contentType: string; cachedAt: number }>();
let rapCache: { pets: Ps99RapPet[]; updatedAt: number; source: 'biggames' | 'fallback' } | null = null;

const SAFE_BIO_WORDS = [
  'acorn',
  'apple',
  'baker',
  'beach',
  'berry',
  'breeze',
  'brook',
  'cabin',
  'cedar',
  'cherry',
  'cloud',
  'clover',
  'comet',
  'coral',
  'daisy',
  'dolphin',
  'feather',
  'forest',
  'garden',
  'harbor',
  'hazel',
  'island',
  'lantern',
  'lemon',
  'maple',
  'meadow',
  'melon',
  'moon',
  'mountain',
  'ocean',
  'olive',
  'orange',
  'otter',
  'panda',
  'pebble',
  'pine',
  'planet',
  'rabbit',
  'rainbow',
  'river',
  'robin',
  'shadow',
  'silver',
  'sky',
  'snow',
  'spring',
  'star',
  'summer',
  'sunny',
  'sunset',
  'tulip',
  'turtle',
  'valley',
  'willow',
  'winter',
];

function generateChallengeCode(): string {
  const pool = [...SAFE_BIO_WORDS];
  const picked: string[] = [];
  for (let i = 0; i < 5 && pool.length > 0; i++) {
    const idx = crypto.randomInt(0, pool.length);
    picked.push(pool.splice(idx, 1)[0]);
  }
  return picked.join(' ');
}

function extractAssetId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const match = raw.match(/(\d{5,15})/);
  return match ? match[1] : null;
}

async function fetchJsonWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 10000
): Promise<{ ok: boolean; status: number; data: any }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': '99flip-Web/1.0',
        ...(options.headers || {}),
      },
    });
    const text = await res.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { raw: text };
    }
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

async function getRobloxAvatarUrl(userId: number): Promise<string | null> {
  const cached = avatarCache.get(userId);
  if (cached && Date.now() - cached.cachedAt < 1000 * 60 * 30) {
    return cached.url;
  }

  try {
    const thumbRes = await fetchJsonWithTimeout(
      `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${userId}&size=150x150&format=Png&isCircular=false`
    );
    const url = thumbRes.data?.data?.[0]?.imageUrl;
    if (typeof url === 'string' && url.startsWith('http')) {
      avatarCache.set(userId, { url, cachedAt: Date.now() });
      return url;
    }
  } catch {
    // Client handles fallback
  }
  return null;
}

// 1. Proxy Big Games PS99 pet images cleanly on same-origin
app.get('/api/ps99/image/:assetId', async (req, res) => {
  const assetId = req.params.assetId;
  if (!/^\d{5,15}$/.test(assetId)) {
    res.status(400).send('Invalid asset ID');
    return;
  }

  const cached = imageCache.get(assetId);
  if (cached && Date.now() - cached.cachedAt < 1000 * 60 * 60 * 6) {
    res.setHeader('Content-Type', cached.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(cached.buffer);
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const upstream = await fetch(`https://ps99.biggamesapi.io/image/${assetId}`, {
      signal: controller.signal,
      headers: { 'User-Agent': '99flip-Web/1.0' },
    });
    if (!upstream.ok) {
      res.status(404).send('Image not found');
      return;
    }
    const contentType = upstream.headers.get('content-type') || 'image/png';
    const arrayBuffer = await upstream.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (imageCache.size > 400) {
      const oldestKey = imageCache.keys().next().value;
      if (oldestKey) imageCache.delete(oldestKey);
    }
    imageCache.set(assetId, { buffer, contentType, cachedAt: Date.now() });

    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buffer);
  } catch {
    res.status(502).send('Failed to fetch pet image');
  } finally {
    clearTimeout(timer);
  }
});

// 2. Live PS99 RAP + Official Pet Thumbnails from Big Games APIs
app.get('/api/ps99/rap', async (_req, res) => {
  const maxAgeMs = rapCache?.source === 'biggames' ? 1000 * 60 * 10 : 1000 * 30;
  if (rapCache && Date.now() - rapCache.updatedAt < maxAgeMs) {
    res.json(rapCache);
    return;
  }

  try {
    const [rapRes, colRes] = await Promise.all([
      fetchJsonWithTimeout('https://biggamesapi.io/api/rap', {}, 10000),
      fetchJsonWithTimeout('https://ps99.biggamesapi.io/api/collection/Pets', {}, 10000),
    ]);

    const iconByName = new Map<string, string>();
    if (colRes.ok && Array.isArray(colRes.data?.data)) {
      for (const item of colRes.data.data) {
        const name = item?.configName || item?.configData?.name;
        const thumbId =
          extractAssetId(item?.configData?.thumbnail) ||
          extractAssetId(item?.configData?.icon) ||
          extractAssetId(item?.configData?.goldenThumbnail);
        if (typeof name === 'string' && thumbId) {
          iconByName.set(name.toLowerCase(), `/api/ps99/image/${thumbId}`);
        }
      }
    }

    if (rapRes.ok && Array.isArray(rapRes.data?.data)) {
      const seen = new Set<string>();
      const pets: Ps99RapPet[] = [];

      for (const entry of rapRes.data.data) {
        if (entry?.category !== 'Pet') continue;
        const rawName = entry?.configData?.id;
        const val = Number(entry?.value);
        if (typeof rawName !== 'string' || !Number.isFinite(val) || val <= 0) continue;

        const pt = entry.configData?.pt;
        const sh = Boolean(entry.configData?.sh);
        if (pt || sh) continue;

        const isTitanic = rawName.startsWith('Titanic ');
        const isHuge = rawName.startsWith('Huge ');
        if (!isTitanic && !isHuge) continue;
        if (seen.has(rawName)) continue;

        const imageUrl = iconByName.get(rawName.toLowerCase());
        if (!imageUrl) continue; // Only include pets with verified real Big Games artwork

        seen.add(rawName);
        pets.push({
          id: rawName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          name: rawName,
          rarity: isTitanic ? 'Titanic' : 'Huge',
          value: Math.round(val),
          variant: 'Normal',
          imageUrl,
        });
      }

      if (pets.length > 0) {
        pets.sort((a, b) => b.value - a.value);
        rapCache = {
          pets: pets.slice(0, 150),
          updatedAt: Date.now(),
          source: 'biggames',
        };
        res.json(rapCache);
        return;
      }
    }
  } catch {
    // Fall through to verified fallback
  }

  const fallbackPets: Ps99RapPet[] = [
    {
      id: 'titanic-cat',
      name: 'Titanic Cat',
      rarity: 'Titanic',
      value: 14_500_000_000,
      variant: 'Normal',
      imageUrl: '/api/ps99/image/15281989079',
    },
    {
      id: 'titanic-hubert',
      name: 'Titanic Hubert',
      rarity: 'Titanic',
      value: 12_800_000_000,
      variant: 'Normal',
      imageUrl: '/api/ps99/image/15281989328',
    },
    {
      id: 'huge-happy-rock',
      name: 'Huge Happy Rock',
      rarity: 'Huge',
      value: 45_000_000,
      variant: 'Normal',
      imageUrl: '/api/ps99/image/15281989661',
    },
    {
      id: 'huge-hell-rock',
      name: 'Huge Hell Rock',
      rarity: 'Huge',
      value: 52_000_000,
      variant: 'Normal',
      imageUrl: '/api/ps99/image/15281989477',
    },
    {
      id: 'huge-crowned-corgi',
      name: 'Huge Crowned Corgi',
      rarity: 'Huge',
      value: 89_200_000,
      variant: 'Normal',
      imageUrl: '/api/ps99/image/15281989661',
    },
    {
      id: 'huge-peacock',
      name: 'Huge Peacock',
      rarity: 'Huge',
      value: 68_000_000,
      variant: 'Normal',
      imageUrl: '/api/ps99/image/15281989520',
    },
  ];
  rapCache = { pets: fallbackPets, updatedAt: Date.now(), source: 'fallback' };
  res.json(rapCache);
});

// 3. Check whether server-side Roblox secrets are configured (booleans only)
app.get('/api/roblox/config-status', (_req, res) => {
  res.json({
    openCloudConfigured: Boolean(process.env.ROBLOX_OPEN_CLOUD_API_KEY?.trim()),
    cookieConfigured: Boolean(process.env.ROBLOX_COOKIE?.trim()),
  });
});

// 4. Lookup Roblox User by Username
app.post('/api/roblox/lookup', async (req, res) => {
  try {
    const rawUsername =
      typeof req.body?.username === 'string'
        ? req.body.username.trim().replace(/^@+/, '')
        : '';
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(rawUsername)) {
      res.status(400).json({
        error: 'Please enter a valid Roblox username (3–20 letters, numbers, or underscores).',
      });
      return;
    }

    const cacheKey = rawUsername.toLowerCase();
    const cachedLookup = lookupCache.get(cacheKey);
    if (cachedLookup && Date.now() - cachedLookup.cachedAt < 1000 * 60 * 5) {
      const code = generateChallengeCode();
      verificationChallenges.set(cachedLookup.user.id, {
        userId: cachedLookup.user.id,
        username: cachedLookup.user.name,
        displayName: cachedLookup.user.displayName,
        avatarUrl: cachedLookup.user.avatarUrl || '',
        code,
        createdAt: Date.now(),
      });
      const challengeToken = createRobloxChallengeToken({
        userId: cachedLookup.user.id,
        username: cachedLookup.user.name,
        displayName: cachedLookup.user.displayName,
        avatarUrl: cachedLookup.user.avatarUrl || '',
        code,
      });
      res.json({
        user: cachedLookup.user,
        challengeCode: code,
        challengeToken,
      });
      return;
    }

    let matched: {
      id: number;
      name: string;
      displayName?: string;
      hasVerifiedBadge?: boolean;
    } | null = null;
    let upstreamStatus = 0;

    try {
      const lookupRes = await fetchJsonWithTimeout('https://users.roblox.com/v1/usernames/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          usernames: [rawUsername],
          excludeBannedUsers: false,
        }),
      });
      upstreamStatus = lookupRes.status;
      if (lookupRes.ok && Array.isArray(lookupRes.data?.data) && lookupRes.data.data.length > 0) {
        matched = lookupRes.data.data[0];
      }
    } catch {
      upstreamStatus = 0;
    }

    // Fallback to Users Search endpoint if POST /usernames/users was rate-limited or failed
    if (!matched && (upstreamStatus === 0 || upstreamStatus === 429 || upstreamStatus >= 500)) {
      try {
        const searchRes = await fetchJsonWithTimeout(
          `https://users.roblox.com/v1/users/search?keyword=${encodeURIComponent(rawUsername)}&limit=10`
        );
        upstreamStatus = searchRes.status || upstreamStatus;
        if (searchRes.ok && Array.isArray(searchRes.data?.data)) {
          const exact = searchRes.data.data.find(
            (u: any) => typeof u?.name === 'string' && u.name.toLowerCase() === cacheKey
          );
          if (exact) {
            matched = exact;
          }
        }
      } catch {
        // Keep upstreamStatus as-is
      }
    }

    if (!matched) {
      if (upstreamStatus === 0 || upstreamStatus === 429 || upstreamStatus >= 500) {
        // Avoid 502/503/504 because reverse proxies intercept them with HTML pages
        res.status(500).json({
          error:
            upstreamStatus === 429
              ? 'Roblox API is temporarily rate-limited. Please wait a few seconds and try again.'
              : 'Unable to reach Roblox Users API right now. Please try again in a few seconds.',
        });
        return;
      }
      res.status(404).json({
        error: `Roblox user "${rawUsername}" was not found.`,
      });
      return;
    }

    const userId = Number(matched.id);

    const [profileOutcome, avatarOutcome] = await Promise.allSettled([
      fetchJsonWithTimeout(`https://users.roblox.com/v1/users/${userId}`),
      getRobloxAvatarUrl(userId),
    ]);

    const profileRes = profileOutcome.status === 'fulfilled' ? profileOutcome.value : null;
    const avatarUrl = avatarOutcome.status === 'fulfilled' ? avatarOutcome.value : null;

    const userPayload = {
      id: userId,
      name: matched.name,
      displayName: matched.displayName || matched.name,
      hasVerifiedBadge: Boolean(matched.hasVerifiedBadge),
      created: profileRes?.data?.created || null,
      isBanned: Boolean(profileRes?.data?.isBanned),
      avatarUrl,
    };

    if (lookupCache.size > 500) {
      const oldestKey = lookupCache.keys().next().value;
      if (oldestKey) lookupCache.delete(oldestKey);
    }
    lookupCache.set(cacheKey, { user: userPayload, cachedAt: Date.now() });

    const code = generateChallengeCode();
    verificationChallenges.set(userId, {
      userId,
      username: matched.name,
      displayName: matched.displayName || matched.name,
      avatarUrl: avatarUrl || '',
      code,
      createdAt: Date.now(),
    });
    const challengeToken = createRobloxChallengeToken({
      userId,
      username: matched.name,
      displayName: matched.displayName || matched.name,
      avatarUrl: avatarUrl || '',
      code,
    });

    res.json({
      user: userPayload,
      challengeCode: code,
      challengeToken,
    });
  } catch {
    // Avoid 502/503/504 because reverse proxies intercept them with HTML pages
    res.status(500).json({
      error: 'Unable to reach Roblox Users API right now. Please try again.',
    });
  }
});

// 5. Verify Roblox Bio using 2026-compatible Roblox APIs
app.post('/api/roblox/verify-bio', async (req, res) => {
  try {
    const userId = Number(req.body?.userId);
    const clientCode = typeof req.body?.challengeCode === 'string' ? req.body.challengeCode.trim() : '';
    const challengeToken = typeof req.body?.challengeToken === 'string' ? req.body.challengeToken.trim() : '';

    if (!Number.isInteger(userId) || userId <= 0) {
      res.status(400).json({ verified: false, error: 'Invalid Roblox user ID.' });
      return;
    }

    const tokenData = verifyRobloxChallengeToken(challengeToken, userId);
    const stored = verificationChallenges.get(userId);
    const expectedCode = tokenData?.code || clientCode || stored?.code || '';
    if (!expectedCode) {
      res.status(400).json({
        verified: false,
        error: 'Verification session expired. Please look up your username again.',
      });
      return;
    }

    const diagnostics: Array<{ endpoint: string; status: number; bioReturned: boolean; note: string }> = [];
    let resolvedBio: string | null = null;
    let resolvedMethod: string | null = null;

    const openCloudKey = process.env.ROBLOX_OPEN_CLOUD_API_KEY?.trim();
    if (openCloudKey) {
      const ocRes = await fetchJsonWithTimeout(`https://apis.roblox.com/cloud/v2/users/${userId}`, {
        headers: { 'x-api-key': openCloudKey },
      });
      const aboutText = typeof ocRes.data?.about === 'string' ? ocRes.data.about : null;
      diagnostics.push({
        endpoint: 'Open Cloud v2 (/cloud/v2/users/{id})',
        status: ocRes.status,
        bioReturned: aboutText !== null && aboutText.length > 0,
        note: ocRes.ok
          ? aboutText
            ? 'Bio fetched via Open Cloud v2.'
            : 'Open Cloud v2 responded, but user bio is empty or restricted by user privacy settings.'
          : 'Open Cloud v2 key rejected or insufficient scope.',
      });
      if (aboutText !== null) {
        resolvedBio = aboutText;
        resolvedMethod = 'open-cloud-v2';
      }
    } else {
      diagnostics.push({
        endpoint: 'Open Cloud v2 (/cloud/v2/users/{id})',
        status: 401,
        bioReturned: false,
        note: 'ROBLOX_OPEN_CLOUD_API_KEY not set in server secrets.',
      });
    }

    if (resolvedBio === null) {
      const robloxCookie = process.env.ROBLOX_COOKIE?.trim();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (robloxCookie) {
        headers['Cookie'] = robloxCookie.startsWith('.ROBLOSECURITY=')
          ? robloxCookie
          : `.ROBLOSECURITY=${robloxCookie}`;
      }

      const ppRes = await fetchJsonWithTimeout(
        'https://apis.roblox.com/profile-platform-api/v1/profiles/get',
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            includeComponentOrdering: true,
            profileId: String(userId),
            profileType: 'User',
            components: [{ component: 'About' }],
          }),
        }
      );

      const aboutComp = ppRes.data?.components?.About;
      const ppBio =
        typeof aboutComp?.about === 'string'
          ? aboutComp.about
          : typeof aboutComp?.description === 'string'
            ? aboutComp.description
            : null;

      diagnostics.push({
        endpoint: 'Profile Platform API (/profile-platform-api/v1/profiles/get)',
        status: ppRes.status,
        bioReturned: ppBio !== null && ppBio.length > 0,
        note:
          ppBio !== null
            ? 'Bio fetched via Profile Platform About component.'
            : robloxCookie
              ? 'Profile Platform returned no About component (user bio may be restricted).'
              : 'Requires authenticated .ROBLOSECURITY session since Roblox 2026 privacy update.',
      });

      if (ppBio !== null) {
        resolvedBio = ppBio;
        resolvedMethod = 'profile-platform';
      }
    }

    if (resolvedBio === null) {
      const v1Res = await fetchJsonWithTimeout(`https://users.roblox.com/v1/users/${userId}`);
      const legacyDesc = typeof v1Res.data?.description === 'string' ? v1Res.data.description : null;
      diagnostics.push({
        endpoint: 'Legacy Users v1 (/v1/users/{id})',
        status: v1Res.status,
        bioReturned: legacyDesc !== null && legacyDesc.length > 0,
        note:
          legacyDesc === null
            ? 'Roblox removed public "description" from unauthenticated users.v1 responses (Aug–Dec 2026 privacy update).'
            : 'Legacy description field returned.',
      });

      if (legacyDesc !== null) {
        resolvedBio = legacyDesc;
        resolvedMethod = 'users-v1';
      }
    }

    if (resolvedBio === null) {
      res.json({
        verified: false,
        reason: 'BIO_HIDDEN_BY_ROBLOX_2026_API',
        message:
          'Roblox hid public bio descriptions from unauthenticated API calls in their late-2026 privacy update. Add ROBLOX_OPEN_CLOUD_API_KEY (or ROBLOX_COOKIE) in Environment Variables / Secrets for live bio reading, or verify via account lookup below.',
        diagnostics,
      });
      return;
    }

    const normalizeBioText = (value: string) => value.toLowerCase().replace(/\s+/g, ' ').trim();
    const normalizedBio = normalizeBioText(resolvedBio);
    const normalizedCode = normalizeBioText(expectedCode);
    const matched = Boolean(normalizedCode) && normalizedBio.includes(normalizedCode);

    if (matched) {
      verificationChallenges.delete(userId);
      const wantSignIn = Boolean(req.body?.signIn);
      const discordSid = getDiscordSessionId(req);
      const discordSession = getDiscordSession(discordSid);
      const robloxUsername = tokenData?.username || stored?.username || `Player_${userId}`;
      const displayName = tokenData?.displayName || stored?.displayName || robloxUsername;
      const avatarUrl =
        tokenData?.avatarUrl || stored?.avatarUrl || (await getRobloxAvatarUrl(userId)) || '';
      const methodLabel = `Roblox Bio Verified (${resolvedMethod})`;

      if (discordSession) {
        const linkedProfile = linkDiscordAndRobloxAccount(
          discordSession.discordUser.id,
          {
            robloxId: userId,
            robloxUsername,
            displayName,
            avatarUrl,
            isVerified: true,
            verificationMethod: methodLabel,
          },
          discordSession.discordUser
        );
        const sessionPayload = {
          robloxId: userId,
          robloxUsername: linkedProfile.robloxUsername,
          displayName: linkedProfile.displayName,
          avatarUrl: linkedProfile.avatarUrl,
          verificationMethod: methodLabel,
        };
        const sessionId = createRobloxSessionToken(sessionPayload);
        res.cookie(ROBLOX_SESSION_COOKIE_NAME, sessionId, {
          ...getBaseCookieOptions(req),
          maxAge: 14 * 24 * 60 * 60 * 1000,
        });

        res.json({
          verified: true,
          method: resolvedMethod,
          bioSnippet: resolvedBio.slice(0, 180),
          diagnostics,
          connected: true,
          sessionToken: sessionId,
          robloxUser: {
            id: userId,
            username: linkedProfile.robloxUsername,
            displayName: linkedProfile.displayName,
            avatarUrl: linkedProfile.avatarUrl,
            verificationMethod: methodLabel,
          },
          profile: linkedProfile,
          trades: listTradesForDiscord(discordSession.discordUser.id),
          transactions: listDiscordTransactions(discordSession.discordUser.id),
        });
        return;
      }

      if (wantSignIn) {
        const isRobloxOwner = robloxUsername.toLowerCase() === OWNER_ROBLOX_USERNAME;
        const profile = upsertRobloxProfile(userId, {
          robloxId: userId,
          robloxUsername,
          displayName,
          avatarUrl,
          rank: isRobloxOwner ? 'Owner' : undefined,
          role: isRobloxOwner ? 'Owner' : undefined,
          permissions: isRobloxOwner ? defaultPermissionsForRoleServer('Owner') : undefined,
          isVerified: true,
          verificationMethod: methodLabel,
        });

        const sessionPayload = {
          robloxId: userId,
          robloxUsername: profile.robloxUsername,
          displayName: profile.displayName,
          avatarUrl: profile.avatarUrl,
          verificationMethod: methodLabel,
        };
        const sessionId = createRobloxSessionToken(sessionPayload);
        res.cookie(ROBLOX_SESSION_COOKIE_NAME, sessionId, {
          ...getBaseCookieOptions(req),
          maxAge: 14 * 24 * 60 * 60 * 1000,
        });

        res.json({
          verified: true,
          method: resolvedMethod,
          bioSnippet: resolvedBio.slice(0, 180),
          diagnostics,
          connected: true,
          sessionToken: sessionId,
          robloxUser: {
            id: userId,
            username: profile.robloxUsername,
            displayName: profile.displayName,
            avatarUrl: profile.avatarUrl,
            verificationMethod: methodLabel,
          },
          profile,
          trades: listTradesForRoblox(userId),
          transactions: listRobloxTransactions(userId),
        });
        return;
      }

      res.json({
        verified: true,
        method: resolvedMethod,
        bioSnippet: resolvedBio.slice(0, 180),
        diagnostics,
      });
      return;
    }

    const bioLooksTagged = /#{3,}/.test(resolvedBio);
    res.json({
      verified: false,
      reason: bioLooksTagged ? 'BIO_TAGGED_BY_ROBLOX' : 'CODE_NOT_FOUND',
      message: bioLooksTagged
        ? 'Roblox filtered part of your bio into "###". Click "New Phrase" and paste ONLY the plain words into an empty Roblox bio, then Save.'
        : `Phrase "${expectedCode}" was not found in your Roblox bio yet. Save your Roblox bio and click Verify again (or check that your Bio visibility is set to Everyone).`,
      currentBio: resolvedBio.slice(0, 180),
      diagnostics,
    });
  } catch {
    // Avoid 502/503/504 because reverse proxies intercept them with HTML pages
    res.status(500).json({
      verified: false,
      error: 'Failed to verify Roblox bio due to an upstream API error.',
    });
  }
});

// 5b. Roblox Bio Sign-In Session Status + Saved Progress
app.get('/api/roblox/auth/status', (req, res) => {
  const sid = getRobloxSessionId(req);
  const session = getRobloxSession(sid);
  if (!session) {
    res.json({ connected: false });
    return;
  }

  let profile = getRobloxProfile(session.robloxId);
  const profileWasMissing = !profile;
  if (!profile) {
    profile = upsertRobloxProfile(session.robloxId, {
      robloxUsername: session.robloxUsername,
      displayName: session.displayName,
      avatarUrl: session.avatarUrl,
      isVerified: true,
      verificationMethod: session.verificationMethod,
    });
  }
  const canonicalUid = profile.canonicalUid || `roblox_${session.robloxId}`;
  const storedSnap = findStoredUserByUid(canonicalUid);
  const backupToken = storedSnap ? createSignedUserBackupToken(storedSnap) : undefined;

  res.json({
    connected: true,
    profileWasMissing,
    backupToken,
    robloxUser: {
      id: session.robloxId,
      username: profile?.robloxUsername || session.robloxUsername,
      displayName: profile?.displayName || session.displayName,
      avatarUrl: profile?.avatarUrl || session.avatarUrl,
      verificationMethod: profile?.verificationMethod || session.verificationMethod,
    },
    profile,
    trades: listTradesForRoblox(session.robloxId),
    transactions: listRobloxTransactions(session.robloxId),
  });
});

// 5c. Roblox Session Logout
app.post('/api/roblox/auth/logout', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin, req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = getRobloxSessionId(req);
  deleteRobloxSession(sid);
  res.clearCookie(ROBLOX_SESSION_COOKIE_NAME, getBaseCookieOptions(req));
  res.json({ ok: true });
});

// 5d. Sync Firebase / Discord Profile Progress to Roblox ID Backup Store
app.post('/api/roblox/sync-profile', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin, req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const robloxSid = getRobloxSessionId(req);
  const robloxSession = getRobloxSession(robloxSid);
  const fbToken = await verifyFirebaseBearerToken(req.headers.authorization);
  const discordSid = getDiscordSessionId(req);
  const discordSession = getDiscordSession(discordSid);

  if (!robloxSession && !fbToken && !discordSession) {
    res.status(401).json({ error: 'Authentication required to sync Roblox progress.' });
    return;
  }

  const body = req.body || {};
  const robloxId = Math.round(Number(body.robloxId || robloxSession?.robloxId || 0));
  if (!Number.isInteger(robloxId) || robloxId <= 0) {
    res.status(400).json({ error: 'Valid robloxId is required.' });
    return;
  }

  const existing = getRobloxProfile(robloxId);
  const hasExistingProgress =
    Boolean(existing) &&
    ((existing?.gems || 0) > 0 ||
      (existing?.inventory?.length || 0) > 0 ||
      (existing?.totalWagered || 0) > 0);

  const incomingGems = Math.max(0, Math.round(Number(body.gems) || 0));
  const incomingInv = Array.isArray(body.inventory)
    ? body.inventory.slice(0, 100).map(sanitizeStoredPet)
    : [];

  const isRobloxOwner =
    Boolean(robloxSession && robloxSession.robloxUsername.toLowerCase() === OWNER_ROBLOX_USERNAME) ||
    isOwnerEmailServer(fbToken?.email, fbToken?.emailVerified);
  const resolvedRole: StoredUserRole = isRobloxOwner
    ? 'Owner'
    : normalizeRoleServer(existing?.role || existing?.rank || 'Player');

  const nextProfile = upsertRobloxProfile(robloxId, {
    discordId:
      typeof body.discordId === 'string' && body.discordId
        ? body.discordId.slice(0, 32)
        : discordSession?.discordUser.id || existing?.discordId,
    discordUsername:
      typeof body.discordUsername === 'string' && body.discordUsername
        ? body.discordUsername.slice(0, 64)
        : discordSession?.discordUser.username || existing?.discordUsername,
    discordAvatarUrl:
      typeof body.discordAvatarUrl === 'string' && body.discordAvatarUrl
        ? body.discordAvatarUrl.slice(0, 512)
        : discordSession?.discordUser.avatarUrl || existing?.discordAvatarUrl,
    firebaseUid: fbToken?.uid || existing?.firebaseUid,
    mergedIntoFirebaseUid:
      typeof body.mergedIntoFirebaseUid === 'string' && body.mergedIntoFirebaseUid
        ? body.mergedIntoFirebaseUid.slice(0, 128)
        : existing?.mergedIntoFirebaseUid,
    robloxId,
    robloxUsername:
      typeof body.robloxUsername === 'string' && body.robloxUsername.trim()
        ? body.robloxUsername.trim().slice(0, 32)
        : existing?.robloxUsername || robloxSession?.robloxUsername || 'Player',
    displayName:
      typeof body.displayName === 'string' && body.displayName.trim()
        ? body.displayName.trim().slice(0, 48)
        : existing?.displayName || robloxSession?.displayName || 'Player',
    avatarUrl:
      typeof body.avatarUrl === 'string' && body.avatarUrl.trim()
        ? body.avatarUrl.trim().slice(0, 512)
        : existing?.avatarUrl || robloxSession?.avatarUrl || '',
    rank: resolvedRole,
    role: resolvedRole,
    permissions: isRobloxOwner
      ? defaultPermissionsForRoleServer('Owner')
      : existing?.permissions,
    gems:
      incomingGems > 0 || !hasExistingProgress || Boolean(body.forceOverwrite)
        ? incomingGems
        : existing!.gems,
    inventory:
      incomingInv.length > 0 || !hasExistingProgress || Boolean(body.forceOverwrite)
        ? incomingInv
        : existing!.inventory,
    totalWagered: Math.max(Math.round(Number(body.totalWagered) || 0), existing?.totalWagered || 0),
    netProfit:
      typeof body.netProfit === 'number' && (body.played > 0 || !hasExistingProgress)
        ? Math.round(body.netProfit)
        : existing?.netProfit || 0,
    biggestWin: Math.max(Math.round(Number(body.biggestWin) || 0), existing?.biggestWin || 0),
    played: Math.max(Math.round(Number(body.played) || 0), existing?.played || 0),
    won: Math.max(Math.round(Number(body.won) || 0), existing?.won || 0),
    lost: Math.max(Math.round(Number(body.lost) || 0), existing?.lost || 0),
    isVerified: Boolean(body.isVerified) || Boolean(existing?.isVerified),
    verificationMethod:
      typeof body.verificationMethod === 'string' && body.verificationMethod
        ? body.verificationMethod.slice(0, 64)
        : existing?.verificationMethod || 'Roblox Bio Verified',
  });

  res.json({
    ok: true,
    profile: nextProfile,
    trades: listTradesForRoblox(robloxId),
  });
});

// 6. Batch fetch real Roblox avatar headshots
app.get('/api/roblox/avatars', async (req, res) => {
  try {
    const rawIds = typeof req.query.userIds === 'string' ? req.query.userIds : '';
    const ids = rawIds
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0)
      .slice(0, 30);

    if (ids.length === 0) {
      res.json({ avatars: {} });
      return;
    }

    const result: Record<number, string> = {};
    const missing: number[] = [];

    for (const id of ids) {
      const cached = avatarCache.get(id);
      if (cached && Date.now() - cached.cachedAt < 1000 * 60 * 30) {
        result[id] = cached.url;
      } else {
        missing.push(id);
      }
    }

    if (missing.length > 0) {
      const thumbRes = await fetchJsonWithTimeout(
        `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${missing.join(',')}&size=150x150&format=Png&isCircular=false`
      );
      if (Array.isArray(thumbRes.data?.data)) {
        for (const item of thumbRes.data.data) {
          if (item?.targetId && typeof item?.imageUrl === 'string') {
            avatarCache.set(Number(item.targetId), { url: item.imageUrl, cachedAt: Date.now() });
            result[Number(item.targetId)] = item.imageUrl;
          }
        }
      }
    }

    res.json({ avatars: result });
  } catch {
    res.json({ avatars: {} });
  }
});

function buildDiscordAuthorizeUrl(req: express.Request, proofHash: string | null) {
  const clientId = readCleanEnv('DISCORD_CLIENT_ID');
  const clientSecret = readCleanEnv('DISCORD_CLIENT_SECRET');
  if (!clientId || !clientSecret) {
    return {
      error: !clientId
        ? 'DISCORD_CLIENT_ID is not configured on the server.'
        : 'DISCORD_CLIENT_SECRET is not configured on the server.',
    } as const;
  }

  const botToken = readCleanEnv('DISCORD_BOT_TOKEN').replace(/^Bot\s+/i, '').trim();
  const guildId = readCleanEnv('DISCORD_GUILD_ID');
  const hasGuildAutoJoin = Boolean(botToken && /^\d{15,22}$/.test(guildId));

  const redirectUri = getRedirectUri('/auth/callback', req);
  const { state, nonce } = createOAuthState(proofHash, redirectUri);

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: hasGuildAutoJoin ? 'identify email guilds guilds.join' : 'identify email guilds',
    state,
    prompt: 'consent',
  });

  return {
    url: `https://discord.com/oauth2/authorize?${params.toString()}`,
    redirectUri,
    nonce,
  } as const;
}

// 7. Discord OAuth2 Authorization URL (returns Discord authorize URL for popup)
app.get(['/api/auth/url', '/api/auth/discord/url'], (req, res) => {
  const proofHash = typeof req.query['proofHash'] === 'string' ? req.query['proofHash'].trim() : null;
  const built = buildDiscordAuthorizeUrl(req, proofHash);
  if ('error' in built) {
    res.status(500).json({ error: built.error });
    return;
  }
  res.cookie(STATE_COOKIE_NAME, built.nonce, {
    ...getStateCookieOptions(req),
    maxAge: 10 * 60 * 1000,
  });
  res.json({ url: built.url, redirectUri: built.redirectUri });
});

// 7b. Direct Redirect Start Route (for <a target="_blank"> fallback when popups/iframes intercept window.open)
app.get(['/api/auth/start', '/auth/discord/start'], (req, res) => {
  const proofHash = typeof req.query['proofHash'] === 'string' ? req.query['proofHash'].trim() : null;
  const built = buildDiscordAuthorizeUrl(req, proofHash);
  if ('error' in built) {
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml(false, built.error));
    return;
  }
  res.cookie(STATE_COOKIE_NAME, built.nonce, {
    ...getStateCookieOptions(req),
    maxAge: 10 * 60 * 1000,
  });
  res.redirect(302, built.url);
});

// 8. Discord OAuth2 Callback (register BOTH /auth/callback and /auth/callback/)
app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const errorDesc =
    typeof req.query['error_description'] === 'string' ? req.query['error_description'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;
  const fallbackRedirectUri = getRedirectUri('/auth/callback', req);

  res.clearCookie(STATE_COOKIE_NAME, getStateCookieOptions(req));

  if (error || !code) {
    res
      .status(400)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          false,
          errorDesc || error || 'Missing Discord authorization code.',
          undefined,
          fallbackRedirectUri
        )
      );
    return;
  }

  const stateResult = consumeOAuthState(state, stateNonce);
  if (stateResult.status === 'invalid') {
    res
      .status(400)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          false,
          'Invalid or expired OAuth state. Please close this window and try signing in again.',
          undefined,
          fallbackRedirectUri
        )
      );
    return;
  }

  const redirectUri = stateResult.redirectUri || fallbackRedirectUri;
  const clientId = readCleanEnv('DISCORD_CLIENT_ID');
  const clientSecret = readCleanEnv('DISCORD_CLIENT_SECRET');
  if (!clientId || !clientSecret) {
    res
      .status(500)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          false,
          'Discord OAuth secrets (DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET) are not configured on the server.',
          undefined,
          redirectUri
        )
      );
    return;
  }

  try {
    const tokenResp = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
      }),
    });

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
      error_description?: string;
      error?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      const rawErr = tokenData.error_description || tokenData.error || `Discord returned HTTP ${tokenResp.status}.`;
      if (tokenResp.status === 401 || tokenData.error === 'invalid_client' || tokenData.error === 'unauthorized_client') {
        throw new Error(
          'Discord returned Unauthorized (invalid_client). Double-check DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET in your host Environment Variables / Secrets (no quotes or extra spaces).'
        );
      }
      if (tokenData.error === 'invalid_grant' || rawErr.toLowerCase().includes('redirect_uri')) {
        throw new Error(
          `Discord rejected redirect URI or expired code (${rawErr}). Add ${redirectUri} under Discord Developer Portal → OAuth2 → Redirects.`
        );
      }
      throw new Error(rawErr);
    }

    const userResp = await fetch('https://discord.com/api/users/@me', {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        Accept: 'application/json',
      },
    });
    const rawUser = (await userResp.json()) as {
      id?: string;
      username?: string;
      global_name?: string;
      avatar?: string;
      email?: string;
    };
    if (!userResp.ok || !rawUser.id || !rawUser.username) {
      throw new Error('Failed to fetch Discord user profile.');
    }

    const avatarUrl = rawUser.avatar
      ? `https://cdn.discordapp.com/avatars/${rawUser.id}/${rawUser.avatar}.png?size=256`
      : `https://cdn.discordapp.com/embed/avatars/${Number(BigInt(rawUser.id) >> 22n) % 6}.png`;

    // Automatically add user to your Discord Server (requires DISCORD_BOT_TOKEN + DISCORD_GUILD_ID)
    const joinResult = await addDiscordUserToGuild(rawUser.id, tokenData.access_token);

    const discordIdentity = {
      id: rawUser.id,
      username: rawUser.username,
      globalName: rawUser.global_name || rawUser.username,
      avatarUrl,
      email: rawUser.email || null,
    };

    const activeRobloxSid = getRobloxSessionId(req);
    const activeRobloxSession = getRobloxSession(activeRobloxSid);

    const existingDiscordProfile = getDiscordProfile(rawUser.id);
    const linkFromCookieRoblox =
      activeRobloxSession &&
      (!existingDiscordProfile?.robloxId || existingDiscordProfile.robloxId === activeRobloxSession.robloxId);

    upsertDiscordProfile(rawUser.id, {
      discordUsername: discordIdentity.username,
      discordDisplayName: discordIdentity.globalName,
      discordAvatarUrl: discordIdentity.avatarUrl,
      guildJoined: joinResult.status === 'joined' || joinResult.status === 'already_member',
      isVerified: true,
      ...(linkFromCookieRoblox
        ? {
            robloxId: activeRobloxSession!.robloxId,
            robloxUsername: activeRobloxSession!.robloxUsername,
            displayName: activeRobloxSession!.displayName,
            avatarUrl: activeRobloxSession!.avatarUrl,
            verificationMethod: activeRobloxSession!.verificationMethod,
          }
        : {}),
    });

    // Save encrypted guilds.join OAuth2 authorization so Owner bot commands (/backup-save, /backup-restore) can restore verified members
    saveAuthorizedOAuthMemberBackup({
      discordId: rawUser.id,
      discordUsername: discordIdentity.username,
      discordDisplayName: discordIdentity.globalName,
      avatarUrl: discordIdentity.avatarUrl,
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      expiresInSeconds: tokenData.expires_in,
      scope: tokenData.scope,
      sourceGuildId: readCleanEnv('DISCORD_GUILD_ID') || undefined,
    });

    const sessionPayload = {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      discordUser: discordIdentity,
      guildJoinStatus: joinResult.status,
      guildJoinError: joinResult.error,
    };
    const sessionId = createDiscordSessionToken(sessionPayload);

    const claimCode = createPendingClaim(stateResult.proofHash, sessionId, sessionPayload);

    if (stateResult.status === 'valid') {
      saveDiscordSession(sessionId, sessionPayload);
      res.cookie(SESSION_COOKIE_NAME, sessionId, {
        ...getBaseCookieOptions(req),
        maxAge: 14 * 24 * 60 * 60 * 1000,
      });
    }

    await flushStoreToRemote();
    res.type('html').send(renderOAuthCallbackHtml(true, undefined, claimCode));
  } catch (err) {
    console.error('Discord OAuth callback error:', err);
    // Avoid 502/503/504 because AI Studio proxy intercepts them
    res
      .status(500)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          false,
          err instanceof Error ? err.message : 'Discord token exchange failed.',
          undefined,
          redirectUri
        )
      );
  }
});

function resolveDiscordResponseWithOptionalRobloxLink(
  req: express.Request,
  discordUser: { id: string; username: string; globalName: string; avatarUrl: string; email?: string | null }
) {
  let profile = getDiscordProfile(discordUser.id);
  const robloxSession = getRobloxSession(getRobloxSessionId(req));
  if (robloxSession && (!profile || !profile.robloxId)) {
    profile = linkDiscordAndRobloxAccount(
      discordUser.id,
      {
        robloxId: robloxSession.robloxId,
        robloxUsername: robloxSession.robloxUsername,
        displayName: robloxSession.displayName,
        avatarUrl: robloxSession.avatarUrl,
        isVerified: true,
        verificationMethod: robloxSession.verificationMethod,
      },
      discordUser
    );
  }
  return {
    profile,
    trades: listTradesForDiscord(discordUser.id),
    transactions: listDiscordTransactions(discordUser.id),
  };
}

// 8b. Claim Discord session using browser-bound proof (works even if 3P iframe cookies are blocked)
app.post('/api/auth/claim', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin, req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const claimCode = typeof req.body?.claimCode === 'string' ? req.body.claimCode.trim() : '';
  const clientProof = typeof req.body?.clientProof === 'string' ? req.body.clientProof.trim() : '';
  const claimed = consumePendingClaim(claimCode, clientProof);

  if (!claimed) {
    res.status(403).json({ error: 'Invalid or expired Discord verification claim.' });
    return;
  }

  res.cookie(SESSION_COOKIE_NAME, claimed.sessionId, {
    ...getBaseCookieOptions(req),
    maxAge: 14 * 24 * 60 * 60 * 1000,
  });

  const resolved = resolveDiscordResponseWithOptionalRobloxLink(req, claimed.session.discordUser);

  res.json({
    connected: true,
    sessionToken: claimed.sessionId,
    discordUser: claimed.session.discordUser,
    guildJoinStatus: claimed.session.guildJoinStatus,
    guildJoinError: claimed.session.guildJoinError || null,
    ...resolved,
  });
});

// 8c. Pollable Claim by Browser Proof (for COOP / partitioned iframe fallback when opener/BroadcastChannel fails)
app.post('/api/auth/claim-by-proof', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin, req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const clientProof = typeof req.body?.clientProof === 'string' ? req.body.clientProof.trim() : '';
  const claimed = consumePendingClaimByProof(clientProof);
  if (!claimed) {
    res.json({ connected: false });
    return;
  }

  res.cookie(SESSION_COOKIE_NAME, claimed.sessionId, {
    ...getBaseCookieOptions(req),
    maxAge: 14 * 24 * 60 * 60 * 1000,
  });

  const resolved = resolveDiscordResponseWithOptionalRobloxLink(req, claimed.session.discordUser);

  res.json({
    connected: true,
    sessionToken: claimed.sessionId,
    discordUser: claimed.session.discordUser,
    guildJoinStatus: claimed.session.guildJoinStatus,
    guildJoinError: claimed.session.guildJoinError || null,
    ...resolved,
  });
});

// 9. Discord Session Status + Saved Progress
app.get('/api/auth/status', (req, res) => {
  const sid = getDiscordSessionId(req);
  const session = getDiscordSession(sid);
  if (!session) {
    res.json({ connected: false });
    return;
  }

  const existedBefore = Boolean(getDiscordProfile(session.discordUser.id));
  const resolved = resolveDiscordResponseWithOptionalRobloxLink(req, session.discordUser);
  const canonicalUid =
    resolved.profile?.canonicalUid || `discord_${session.discordUser.id}`;
  const storedSnap = findStoredUserByUid(canonicalUid);
  const backupToken = storedSnap ? createSignedUserBackupToken(storedSnap) : undefined;

  res.json({
    connected: true,
    profileWasMissing: !existedBefore,
    backupToken,
    discordUser: session.discordUser,
    guildJoinStatus: session.guildJoinStatus,
    guildJoinError: session.guildJoinError || null,
    ...resolved,
  });
});

// 9b. Tamper-Proof Player Progress Auto-Restore (recovers player gems/pets/level if an ephemeral host wiped disk)
app.post('/api/auth/restore-backup', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin, req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const caller = await resolveActiveCaller(req);
  if (!caller) {
    res.status(401).json({ error: 'Sign in required.' });
    return;
  }

  const verified = verifySignedUserBackupToken(req.body?.backupToken);
  if (!verified) {
    res.status(400).json({ error: 'Invalid or expired backup signature.' });
    return;
  }

  // Ensure the backup strictly belongs to the authenticated caller (matching uid, discordId, or robloxId)
  const matchesCaller =
    verified.user.uid === caller.uid ||
    (Boolean(caller.discordId) && verified.user.discordId === caller.discordId) ||
    (caller.robloxId > 0 && verified.user.robloxId === caller.robloxId);
  if (!matchesCaller) {
    res.status(403).json({ error: 'Backup does not match your account.' });
    return;
  }

  const result = restoreUserFromBackupIfWiped({
    ...verified.user,
    uid: caller.uid,
  });
  res.json({
    ok: true,
    restored: result.restored,
    user: result.user,
    backupToken: createSignedUserBackupToken(result.user),
  });
});

// 10. Discord Session Logout (strict Origin CSRF validation)
app.post('/api/auth/logout', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin, req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = getDiscordSessionId(req);
  deleteDiscordSession(sid);
  res.clearCookie(SESSION_COOKIE_NAME, getBaseCookieOptions(req));
  res.json({ ok: true });
});

// 11. Public Discord Bot & OAuth Config Status (booleans + public redirectUri only)
app.get('/api/discord/config-status', (req, res) => {
  const status = getDiscordBotStatus();
  res.json({
    oauthConfigured: status.oauthConfigured,
    botConfigured: status.botConfigured,
    guildConfigured: status.guildConfigured,
    botOnline: status.botOnline,
    ownerOnlyTickets: status.ownerOnlyTickets,
    redirectUri: getRedirectUri('/auth/callback', req),
  });
});

// 11b. Retry Auto-Join Discord Server for active Discord session
app.post('/api/discord/retry-join', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin, req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = getDiscordSessionId(req);
  const session = getDiscordSession(sid);
  if (!session) {
    res.status(401).json({ error: 'Discord session not active.' });
    return;
  }
  const joinResult = await addDiscordUserToGuild(session.discordUser.id, session.accessToken);
  session.guildJoinStatus = joinResult.status;
  session.guildJoinError = joinResult.error;
  const refreshedToken = createDiscordSessionToken({
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    discordUser: session.discordUser,
    guildJoinStatus: joinResult.status,
    guildJoinError: joinResult.error,
  });
  res.cookie(SESSION_COOKIE_NAME, refreshedToken, {
    ...getBaseCookieOptions(req),
    maxAge: 14 * 24 * 60 * 60 * 1000,
  });
  upsertDiscordProfile(session.discordUser.id, {
    guildJoined: joinResult.status === 'joined' || joinResult.status === 'already_member',
  });
  const profile = getDiscordProfile(session.discordUser.id);
  res.json({
    connected: true,
    sessionToken: refreshedToken,
    discordUser: session.discordUser,
    guildJoinStatus: joinResult.status,
    guildJoinError: joinResult.error || null,
    profile,
    trades: listTradesForDiscord(session.discordUser.id),
    transactions: listDiscordTransactions(session.discordUser.id),
  });
});

async function resolveActiveCaller(req: express.Request) {
  const fbToken = await verifyFirebaseBearerToken(req.headers.authorization);
  const discordSid = getDiscordSessionId(req);
  const discordSession = getDiscordSession(discordSid);
  const robloxSid = getRobloxSessionId(req);
  const robloxSession = getRobloxSession(robloxSid);

  if (!fbToken && !discordSession && !robloxSession) {
    return null;
  }

  const dProfile = discordSession ? getDiscordProfile(discordSession.discordUser.id) : null;
  const rProfile = robloxSession ? getRobloxProfile(robloxSession.robloxId) : null;

  const uid =
    dProfile?.canonicalUid ||
    rProfile?.canonicalUid ||
    (discordSession
      ? `discord_${discordSession.discordUser.id}`
      : robloxSession
        ? `roblox_${robloxSession.robloxId}`
        : fbToken!.uid);

  const stored =
    findStoredUserByUid(uid) ||
    (discordSession ? findStoredUserByUid(`discord_${discordSession.discordUser.id}`) : null) ||
    (robloxSession ? findStoredUserByUid(`roblox_${robloxSession.robloxId}`) : null);

  const isEmailOwner = isOwnerEmailServer(fbToken?.email, fbToken?.emailVerified);
  const isRobloxOwner =
    Boolean(robloxSession) &&
    robloxSession!.robloxUsername.trim().toLowerCase() === OWNER_ROBLOX_USERNAME;
  const isLinkedDiscordOwner = Boolean(
    (dProfile?.robloxId || stored?.robloxId || 0) > 0 &&
      (dProfile || stored)?.robloxUsername?.trim().toLowerCase() === OWNER_ROBLOX_USERNAME &&
      (dProfile?.isVerified || stored?.isVerified)
  );

  const isOwner = isEmailOwner || isRobloxOwner || isLinkedDiscordOwner || stored?.role === 'Owner';
  const isPrimaryOwner =
    isEmailOwner ||
    isRobloxOwner ||
    isLinkedDiscordOwner ||
    Boolean(
      stored &&
        stored.robloxId > 0 &&
        stored.isVerified &&
        stored.robloxUsername?.trim().toLowerCase() === OWNER_ROBLOX_USERNAME
    );
  const role: StoredUserRole = isOwner
    ? 'Owner'
    : normalizeRoleServer(stored?.role || stored?.rank || 'Player');
  const permissions: StoredUserPermissions = isOwner
    ? defaultPermissionsForRoleServer('Owner')
    : stored?.permissions || defaultPermissionsForRoleServer(role);

  const username =
    stored?.robloxUsername ||
    dProfile?.robloxUsername ||
    robloxSession?.robloxUsername ||
    discordSession?.discordUser.username ||
    'Player';

  return {
    uid: stored?.uid || uid,
    username,
    robloxId: stored?.robloxId || dProfile?.robloxId || robloxSession?.robloxId || 0,
    discordId: stored?.discordId || discordSession?.discordUser.id || '',
    isOwner,
    isPrimaryOwner,
    role,
    permissions,
    stored,
    discordSession,
    robloxSession,
  };
}

async function resolveStaffCaller(
  req: express.Request,
  requiredCap?: keyof StoredUserPermissions
): Promise<{
  uid: string;
  username: string;
  isOwner: boolean;
  role: StoredUserRole;
  permissions: StoredUserPermissions;
  allowed: boolean;
} | null> {
  const active = await resolveActiveCaller(req);
  if (!active) return null;

  const allowed = requiredCap
    ? active.isOwner || userHasCapabilityServer(active.role, active.permissions, requiredCap)
    : active.isOwner || userHasCapabilityServer(active.role, active.permissions, 'canAccessOwnerPanel');

  return {
    uid: active.uid,
    username: active.username,
    isOwner: active.isOwner,
    role: active.role,
    permissions: active.permissions,
    allowed,
  };
}

// 12. Owner & Staff Discord Bot Status & Invite Link
app.get('/api/discord/bot-status', async (req, res) => {
  const caller = await resolveStaffCaller(req, 'canAccessOwnerPanel');
  if (!caller || !caller.allowed) {
    res.status(403).json({ error: 'Staff or Owner authentication required.' });
    return;
  }
  await initDiscordBot();
  res.json(getDiscordBotStatus());
});

// 13. Owner & Trade-Staff Bot Settings Update (ticket visibility toggle)
app.post('/api/discord/bot-settings', async (req, res) => {
  const caller = await resolveStaffCaller(req, 'canManageTrades');
  if (!caller || !caller.allowed) {
    res.status(403).json({ error: 'Trade manager or Owner authentication required.' });
    return;
  }
  const ownerOnlyTickets = Boolean(req.body?.ownerOnlyTickets);
  const updated = updateBotSettings({ ownerOnlyTickets });
  res.json({ ok: true, settings: updated });
});

// 14. Sync Firebase Profile <-> Discord Progress Snapshot
app.post('/api/discord/sync-profile', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin, req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = getDiscordSessionId(req);
  const session = getDiscordSession(sid);
  if (!session) {
    res.status(401).json({ error: 'Discord session not active.' });
    return;
  }

  const fbToken = await verifyFirebaseBearerToken(req.headers.authorization);
  const body = req.body || {};

  const existing = getDiscordProfile(session.discordUser.id);
  const hasExistingProgress =
    Boolean(existing) &&
    ((existing?.gems || 0) > 0 ||
      (existing?.inventory?.length || 0) > 0 ||
      (existing?.totalWagered || 0) > 0 ||
      (existing?.robloxId || 0) > 0);

  const incomingGems = Math.max(0, Math.round(Number(body.gems) || 0));
  const incomingInv = Array.isArray(body.inventory)
    ? body.inventory.slice(0, 100).map(sanitizeStoredPet)
    : [];

  const robloxSession = getRobloxSession(getRobloxSessionId(req));
  const requestedRobloxUsername =
    typeof body.robloxUsername === 'string' && body.robloxUsername.trim()
      ? body.robloxUsername.trim().slice(0, 32)
      : '';
  const hasVerifiedOwnerProof =
    isOwnerEmailServer(fbToken?.email, fbToken?.emailVerified) ||
    robloxSession?.robloxUsername.trim().toLowerCase() === OWNER_ROBLOX_USERNAME ||
    Boolean(
      existing?.isVerified &&
        existing?.robloxUsername?.trim().toLowerCase() === OWNER_ROBLOX_USERNAME
    );
  const nextRobloxUsername =
    requestedRobloxUsername &&
    (requestedRobloxUsername.toLowerCase() !== OWNER_ROBLOX_USERNAME || hasVerifiedOwnerProof)
      ? requestedRobloxUsername
      : existing?.robloxUsername || session.discordUser.username;
  const nextIsVerified =
    nextRobloxUsername.toLowerCase() === OWNER_ROBLOX_USERNAME
      ? hasVerifiedOwnerProof || Boolean(existing?.isVerified && (existing?.robloxId || 0) > 0)
      : Boolean(body.isVerified) || Boolean(existing?.isVerified);
  const isOwnerCaller = hasVerifiedOwnerProof;
  const resolvedRole: StoredUserRole = isOwnerCaller
    ? 'Owner'
    : normalizeRoleServer(existing?.role || existing?.rank);

  // Only overwrite stored balances if incoming has real profile data or no existing progress
  const nextProfile = upsertDiscordProfile(session.discordUser.id, {
    discordUsername: session.discordUser.username,
    discordDisplayName: session.discordUser.globalName,
    discordAvatarUrl: session.discordUser.avatarUrl,
    firebaseUid: fbToken?.uid || existing?.firebaseUid,
    mergedIntoFirebaseUid:
      typeof body.mergedIntoFirebaseUid === 'string' && body.mergedIntoFirebaseUid
        ? body.mergedIntoFirebaseUid.slice(0, 128)
        : existing?.mergedIntoFirebaseUid,
    robloxId: Number(body.robloxId) > 0 ? Math.round(Number(body.robloxId)) : existing?.robloxId || 0,
    robloxUsername: nextRobloxUsername,
    displayName:
      typeof body.displayName === 'string' && body.displayName.trim()
        ? body.displayName.trim().slice(0, 48)
        : existing?.displayName || session.discordUser.globalName,
    avatarUrl:
      typeof body.avatarUrl === 'string' && body.avatarUrl.trim()
        ? body.avatarUrl.trim().slice(0, 512)
        : existing?.avatarUrl || session.discordUser.avatarUrl,
    rank: resolvedRole,
    role: resolvedRole,
    permissions: isOwnerCaller ? defaultPermissionsForRoleServer('Owner') : existing?.permissions,
    gems:
      incomingGems > 0 || !hasExistingProgress || Boolean(body.forceOverwrite)
        ? incomingGems
        : existing!.gems,
    inventory:
      incomingInv.length > 0 || !hasExistingProgress || Boolean(body.forceOverwrite)
        ? incomingInv
        : existing!.inventory,
    totalWagered: Math.max(
      Math.round(Number(body.totalWagered) || 0),
      existing?.totalWagered || 0
    ),
    netProfit:
      typeof body.netProfit === 'number' && (body.played > 0 || !hasExistingProgress)
        ? Math.round(body.netProfit)
        : existing?.netProfit || 0,
    biggestWin: Math.max(
      Math.round(Number(body.biggestWin) || 0),
      existing?.biggestWin || 0
    ),
    played: Math.max(Math.round(Number(body.played) || 0), existing?.played || 0),
    won: Math.max(Math.round(Number(body.won) || 0), existing?.won || 0),
    lost: Math.max(Math.round(Number(body.lost) || 0), existing?.lost || 0),
    isVerified: nextIsVerified,
    verificationMethod:
      typeof body.verificationMethod === 'string' && body.verificationMethod
        ? body.verificationMethod.slice(0, 64)
        : existing?.verificationMethod || 'Discord Verified',
  });

  upsertRegisteredUserSnapshot({
    uid: nextProfile.canonicalUid || `discord_${session.discordUser.id}`,
    authProvider: 'discord',
    robloxId: nextProfile.robloxId,
    robloxUsername: nextProfile.robloxUsername,
    displayName: nextProfile.displayName,
    avatarUrl: nextProfile.avatarUrl,
    rank: nextProfile.rank,
    role: nextProfile.role,
    permissions: nextProfile.permissions,
    gems: nextProfile.gems,
    inventory: nextProfile.inventory,
    totalWagered: nextProfile.totalWagered,
    netProfit: nextProfile.netProfit,
    biggestWin: nextProfile.biggestWin,
    played: nextProfile.played,
    won: nextProfile.won,
    lost: nextProfile.lost,
    isVerified: nextProfile.isVerified,
    verificationMethod: nextProfile.verificationMethod,
    discordId: session.discordUser.id,
    discordUsername: session.discordUser.username,
    discordAvatarUrl: session.discordUser.avatarUrl,
    discordGuildJoined: nextProfile.guildJoined,
  });

  res.json({
    ok: true,
    profile: nextProfile,
    trades: listTradesForDiscord(session.discordUser.id),
    transactions: listDiscordTransactions(session.discordUser.id),
  });
});

// 15. Link Roblox Account for Discord-Authenticated Users (unifies Discord & Roblox progress)
app.post('/api/discord/link-roblox', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin, req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = getDiscordSessionId(req);
  const session = getDiscordSession(sid);
  if (!session) {
    res.status(401).json({ error: 'Discord session required.' });
    return;
  }

  const fbToken = await verifyFirebaseBearerToken(req.headers.authorization);
  const robloxSession = getRobloxSession(getRobloxSessionId(req));
  const robloxId = Math.max(
    0,
    Math.round(Number(req.body?.robloxId || robloxSession?.robloxId || 0))
  );
  const robloxUsername =
    typeof req.body?.robloxUsername === 'string' && req.body.robloxUsername.trim()
      ? req.body.robloxUsername.trim().slice(0, 32)
      : robloxSession?.robloxUsername || '';
  const displayName =
    typeof req.body?.displayName === 'string' && req.body.displayName.trim()
      ? req.body.displayName.trim().slice(0, 48)
      : robloxSession?.displayName || robloxUsername;
  const avatarUrl =
    typeof req.body?.avatarUrl === 'string' && req.body.avatarUrl.trim()
      ? req.body.avatarUrl.trim().slice(0, 512)
      : robloxSession?.avatarUrl || '';
  const verificationMethod =
    typeof req.body?.verificationMethod === 'string' && req.body.verificationMethod.trim()
      ? req.body.verificationMethod.trim().slice(0, 64)
      : robloxSession?.verificationMethod || 'Roblox Account Linked';

  if (!robloxUsername) {
    res.status(400).json({ error: 'Valid Roblox username is required.' });
    return;
  }

  if (robloxUsername.trim().toLowerCase() === OWNER_ROBLOX_USERNAME) {
    const existingDiscordProfile = getDiscordProfile(session.discordUser.id);
    const hasOwnerProof =
      isOwnerEmailServer(fbToken?.email, fbToken?.emailVerified) ||
      robloxSession?.robloxUsername.trim().toLowerCase() === OWNER_ROBLOX_USERNAME ||
      Boolean(
        existingDiscordProfile?.isVerified &&
          existingDiscordProfile?.robloxUsername.trim().toLowerCase() === OWNER_ROBLOX_USERNAME
      );
    if (!hasOwnerProof) {
      res.status(403).json({
        error: 'Roblox Bio Verification is required to link the Owner Roblox account.',
      });
      return;
    }
  }

  const profile = linkDiscordAndRobloxAccount(
    session.discordUser.id,
    {
      robloxId,
      robloxUsername,
      displayName,
      avatarUrl,
      isVerified: true,
      verificationMethod,
    },
    session.discordUser
  );

  res.json({
    ok: true,
    profile,
    trades: listTradesForDiscord(session.discordUser.id),
    transactions: listDiscordTransactions(session.discordUser.id),
  });
});

// 16. Create Private Discord Ticket Channel (or onsite queue for Roblox-verified withdrawals)
app.post('/api/discord/tickets/create', async (req, res) => {
  await ensureStoreHydrated();
  const caller = await resolveActiveCaller(req);

  if (!req.headers.authorization && !isAllowedRequestOrigin(req.headers.origin, req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  if (!caller) {
    res.status(401).json({ error: 'Please sign in with Discord or Roblox first.' });
    return;
  }

  let storedUser = caller.stored;
  if (!storedUser && caller.discordSession?.discordUser?.id) {
    upsertDiscordProfile(caller.discordSession.discordUser.id, {
      discordUsername: caller.discordSession.discordUser.username,
      discordDisplayName: caller.discordSession.discordUser.globalName,
      discordAvatarUrl: caller.discordSession.discordUser.avatarUrl,
    });
    storedUser = findStoredUserByUid(`discord_${caller.discordSession.discordUser.id}`);
  } else if (!storedUser && caller.robloxSession?.robloxId) {
    upsertRobloxProfile(caller.robloxSession.robloxId, {
      robloxUsername: caller.robloxSession.robloxUsername,
      displayName: caller.robloxSession.displayName,
      avatarUrl: caller.robloxSession.avatarUrl,
      isVerified: true,
    });
    storedUser = findStoredUserByUid(`roblox_${caller.robloxSession.robloxId}`);
  }

  if (!storedUser) {
    res.status(401).json({ error: 'Please sign in with Discord or Roblox first.' });
    return;
  }

  const rawType = req.body?.type;
  const type: DiscordTicketTrade['type'] =
    rawType === 'withdraw_gems' || rawType === 'withdraw_items' ? rawType : 'deposit';

  const discordId =
    caller.discordId ||
    caller.discordSession?.discordUser?.id ||
    storedUser.discordId ||
    (typeof req.body?.discordId === 'string' ? req.body.discordId.trim().slice(0, 32) : '');
  const discordUsername =
    caller.discordSession?.discordUser.username ||
    storedUser.discordUsername ||
    (typeof req.body?.discordUsername === 'string'
      ? req.body.discordUsername.trim().slice(0, 64)
      : '');

  if (type === 'deposit' && (!discordId || !/^\d{15,22}$/.test(discordId))) {
    res.status(400).json({
      error: 'Please link and verify your Discord account before opening a deposit ticket.',
    });
    return;
  }

  const items = Array.isArray(req.body?.items)
    ? req.body.items.slice(0, 25).map(sanitizeStoredPet)
    : [];
  const gemAmount = Math.max(0, Math.round(Number(req.body?.gemAmount) || 0));
  const note =
    typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 200) : undefined;
  const holderRobloxUsername =
    typeof req.body?.holderRobloxUsername === 'string' && req.body.holderRobloxUsername.trim()
      ? req.body.holderRobloxUsername.trim().slice(0, 32)
      : getSiteConfigServer().holderRobloxUsername || OWNER_ROBLOX_USERNAME;

  const robloxId = Math.max(0, Math.round(Number(req.body?.robloxId) || storedUser.robloxId || 0));
  const robloxUsername =
    typeof req.body?.robloxUsername === 'string' && req.body.robloxUsername.trim()
      ? req.body.robloxUsername.trim().slice(0, 32)
      : storedUser.robloxUsername || discordUsername || 'Player';

  const tradeId =
    typeof req.body?.tradeId === 'string' && /^[a-zA-Z0-9_-]{4,128}$/.test(req.body.tradeId)
      ? req.body.tradeId
      : `tr-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

  if (type === 'withdraw_gems') {
    if (gemAmount <= 0 || storedUser.gems < gemAmount) {
      res.status(400).json({ error: 'Insufficient Gems balance.' });
      return;
    }
    updateStoredUserFields(storedUser.uid, { gems: storedUser.gems - gemAmount });
    appendUserTransaction(storedUser.uid, {
      id: `tx-wd-${tradeId}`,
      discordId,
      robloxId,
      type: 'withdraw_gems',
      description: `Queued Gem Withdrawal (${gemAmount.toLocaleString()})`,
      amount: -gemAmount,
      status: 'Pending',
      createdAtMs: Date.now(),
    });
  } else if (type === 'withdraw_items') {
    const ids = new Set(items.map((p: { id: string }) => p.id));
    const remaining = storedUser.inventory.filter((p) => !ids.has(p.id));
    if (items.length === 0 || storedUser.inventory.length - remaining.length !== items.length) {
      res.status(400).json({ error: 'Selected pets are no longer in your vault.' });
      return;
    }
    const val = items.reduce((a: number, p: { value?: number }) => a + (Number(p.value) || 0), 0);
    updateStoredUserFields(storedUser.uid, { inventory: remaining });
    appendUserTransaction(storedUser.uid, {
      id: `tx-wd-${tradeId}`,
      discordId,
      robloxId,
      type: 'withdraw_items',
      description: `Queued Item Withdrawal (${items.length} PS99 pets)`,
      amount: -val,
      status: 'Pending',
      createdAtMs: Date.now(),
    });
  }

  const trade: DiscordTicketTrade = {
    id: tradeId,
    uid: storedUser.uid,
    discordId: discordId || '',
    discordUsername: discordUsername || storedUser.robloxUsername || 'Player',
    robloxId,
    robloxUsername,
    type,
    note,
    items,
    gemAmount,
    status: 'pending',
    settledInFirebase: true,
    createdAtMs: Date.now(),
    updatedAtMs: Date.now(),
  };

  if (discordId && /^\d{15,22}$/.test(discordId)) {
    const ticketRes = await createDepositTicketChannel(trade, holderRobloxUsername);
    await flushStoreToRemote();
    res.json({
      ok: true,
      trade: getTradeTicket(tradeId) || trade,
      ticketChannelId: ticketRes.channelId || null,
      ticketUrl: ticketRes.ticketUrl || null,
      ticketError: ticketRes.error || null,
    });
    return;
  }

  saveTradeTicket(trade);
  await flushStoreToRemote();
  res.json({
    ok: true,
    trade,
    ticketChannelId: null,
    ticketUrl: null,
    ticketError: null,
  });
});

// 17. Cancel Pending Ticket (User-Owned)
app.post('/api/discord/tickets/cancel', async (req, res) => {
  const caller = await resolveActiveCaller(req);

  if (!req.headers.authorization && !isAllowedRequestOrigin(req.headers.origin, req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  if (!caller) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const tradeId = typeof req.body?.tradeId === 'string' ? req.body.tradeId.trim() : '';
  const trade = getTradeTicket(tradeId);
  if (!trade) {
    res.status(404).json({ error: 'Ticket not found.' });
    return;
  }

  const ownsByUid = trade.uid === caller.uid;
  const ownsByDiscord = Boolean(caller.discordId && trade.discordId === caller.discordId);
  const ownsByRoblox = Boolean(caller.robloxId > 0 && trade.robloxId === caller.robloxId);
  if (!ownsByUid && !ownsByDiscord && !ownsByRoblox) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  await syncTicketStatusToDiscord(
    tradeId,
    'declined',
    trade.robloxUsername || 'Player',
    getSiteConfigServer().holderRobloxUsername || OWNER_ROBLOX_USERNAME
  );
  res.json({ ok: true, trade: getTradeTicket(tradeId) });
});

// 18. Staff/Owner List All Discord Tickets
app.get('/api/discord/admin/tickets', async (req, res) => {
  const caller = await resolveStaffCaller(req, 'canManageTrades');
  if (!caller || !caller.allowed) {
    res.status(403).json({ error: 'Owner or Trade Staff authentication required.' });
    return;
  }
  res.json({ tickets: listAllTicketTrades(), botSettings: getBotSettings() });
});

// 19. Staff/Owner Sync Onsite Trade Approval/Decline Back to Discord Ticket Channel
app.post('/api/discord/tickets/sync-status', async (req, res) => {
  const caller = await resolveStaffCaller(req, 'canManageTrades');
  if (!caller || !caller.allowed) {
    res.status(403).json({ error: 'Owner or Trade Staff authentication required.' });
    return;
  }

  const tradeId = typeof req.body?.tradeId === 'string' ? req.body.tradeId.trim() : '';
  const action = req.body?.action;
  const handledBy =
    typeof req.body?.handledBy === 'string' && req.body.handledBy.trim()
      ? req.body.handledBy.trim().slice(0, 32)
      : caller.username || 'Owner';
  const holderRobloxUsername =
    typeof req.body?.holderRobloxUsername === 'string' && req.body.holderRobloxUsername.trim()
      ? req.body.holderRobloxUsername.trim().slice(0, 32)
      : 'littlechimp_og';

  if (!tradeId || (action !== 'in_trade' && action !== 'completed' && action !== 'declined')) {
    res.status(400).json({ error: 'Invalid tradeId or action.' });
    return;
  }

  await syncTicketStatusToDiscord(tradeId, action, handledBy, holderRobloxUsername);
  res.json({ ok: true, trade: getTradeTicket(tradeId) });
});

// 20. Staff/Owner Mark Discord-Confirmed Ticket as Settled in Firestore
app.post('/api/discord/tickets/mark-settled', async (req, res) => {
  const caller = await resolveStaffCaller(req, 'canManageTrades');
  if (!caller || !caller.allowed) {
    res.status(403).json({ error: 'Owner or Trade Staff authentication required.' });
    return;
  }

  const tradeId = typeof req.body?.tradeId === 'string' ? req.body.tradeId.trim() : '';
  const updated = markTradeSettledInFirebase(tradeId);
  res.json({ ok: Boolean(updated), trade: updated });
});

// 20b. Owner / Staff Registered Users Directory, Roles, Inventory Editor & Moderation
app.get('/api/owner/users', async (req, res) => {
  const caller = await resolveStaffCaller(req, 'canAccessOwnerPanel');
  if (!caller || !caller.allowed) {
    res.status(403).json({ error: 'Owner or Staff authentication required.' });
    return;
  }
  const users = listAllStoredUsers();
  const presence = getGlobalPresenceTracker().getSummary();
  const storageDiagnostics = getStorageDiagnostics();
  const ownerDirectoryBackupToken = caller.isOwner
    ? createSignedOwnerDirectoryBackupToken({
        users,
        siteConfig: getSiteConfigServer(),
        promoCodes: listPromoCodesServer(),
        taxTreasury: getTaxTreasuryServer(),
      })
    : undefined;

  res.json({
    users,
    onlineUids: presence.onlinePlayers.map((p) => p.uid),
    onlineCount: presence.onlineCount,
    storageDiagnostics,
    ownerDirectoryBackupToken,
  });
});

app.post('/api/owner/restore-directory-backup', async (req, res) => {
  const caller = await resolveStaffCaller(req, 'canAccessOwnerPanel');
  if (!caller || !caller.allowed || !caller.isOwner) {
    res.status(403).json({ error: 'Owner authentication required.' });
    return;
  }
  const verified = verifySignedOwnerDirectoryBackupToken(
    req.body?.ownerDirectoryBackupToken || req.body?.backupToken
  );
  if (!verified) {
    res.status(400).json({ error: 'Invalid owner directory backup signature.' });
    return;
  }
  const result = restoreOwnerDirectoryFromBackupIfWiped({
    users: verified.users,
    siteConfig: verified.siteConfig,
    promoCodes: verified.promoCodes,
    taxTreasury: verified.taxTreasury,
  });
  res.json({
    ok: true,
    ...result,
    restoredCount: result.restoredUsersCount,
    users: listAllStoredUsers(),
  });
});

app.get('/api/owner/backup/export', async (req, res) => {
  const caller = await resolveStaffCaller(req, 'canAccessOwnerPanel');
  if (!caller || !caller.allowed || !caller.isOwner) {
    res.status(403).json({ error: 'Owner authentication required.' });
    return;
  }
  res.json(exportFullStoreBackup());
});

app.post('/api/owner/backup/import', async (req, res) => {
  const caller = await resolveStaffCaller(req, 'canAccessOwnerPanel');
  if (!caller || !caller.allowed || !caller.isOwner) {
    res.status(403).json({ error: 'Owner authentication required.' });
    return;
  }
  try {
    const summary = importAndMergeStoreBackup(req.body?.backup ?? req.body);
    res.json({
      ok: true,
      ...summary,
      users: listAllStoredUsers(),
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to import backup.',
    });
  }
});

app.post('/api/owner/users/sync', async (req, res) => {
  const fbToken = await verifyFirebaseBearerToken(req.headers.authorization);
  const caller = await resolveStaffCaller(req);
  if (!fbToken && !caller) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const sanitizeSnapshotInput = (u: any, allowRoleFields: boolean) => {
    const uid = typeof u?.uid === 'string' ? u.uid.trim().slice(0, 128) : '';
    if (!uid) return null;
    const uname = typeof u?.robloxUsername === 'string' && u.robloxUsername.trim()
      ? u.robloxUsername.trim().slice(0, 32)
      : typeof u?.username === 'string' && u.username.trim()
        ? u.username.trim().slice(0, 32)
        : 'Player';
    const isOwnerTarget =
      (fbToken && uid === fbToken.uid && isOwnerEmailServer(fbToken.email, fbToken.emailVerified)) ||
      (Boolean(u?.isVerified) && uname.toLowerCase() === OWNER_ROBLOX_USERNAME);
    const existing = findStoredUserByUid(uid);

    return upsertRegisteredUserSnapshot({
      uid,
      authProvider:
        u?.authProvider === 'roblox' || uid.startsWith('roblox_')
          ? 'roblox'
          : 'discord',
      robloxId: Math.max(0, Math.round(Number(u?.robloxId) || 0)),
      robloxUsername: uname,
      displayName: typeof u?.displayName === 'string' ? u.displayName.slice(0, 48) : uname,
      avatarUrl: typeof u?.avatarUrl === 'string' ? u.avatarUrl.slice(0, 512) : '',
      email: typeof u?.email === 'string' ? u.email.slice(0, 120) : undefined,
      rank: isOwnerTarget
        ? 'Owner'
        : allowRoleFields && u?.role
          ? normalizeRoleServer(u.role)
          : existing?.role || normalizeRoleServer(u?.rank),
      role: isOwnerTarget
        ? 'Owner'
        : allowRoleFields && u?.role
          ? normalizeRoleServer(u.role)
          : existing?.role || normalizeRoleServer(u?.rank),
      permissions: isOwnerTarget
        ? defaultPermissionsForRoleServer('Owner')
        : allowRoleFields && u?.permissions
          ? u.permissions
          : existing?.permissions,
      gems: Math.max(0, Math.round(Number(u?.gems) || 0)),
      inventory: Array.isArray(u?.inventory) ? u.inventory.slice(0, 100).map(sanitizeStoredPet) : [],
      totalWagered: Math.max(0, Math.round(Number(u?.totalWagered) || 0)),
      netProfit: Math.round(Number(u?.netProfit) || 0),
      biggestWin: Math.max(0, Math.round(Number(u?.biggestWin) || 0)),
      played: Math.max(0, Math.round(Number(u?.played) || 0)),
      won: Math.max(0, Math.round(Number(u?.won) || 0)),
      lost: Math.max(0, Math.round(Number(u?.lost) || 0)),
      isVerified: Boolean(u?.isVerified),
      verificationMethod: typeof u?.verificationMethod === 'string' ? u.verificationMethod.slice(0, 64) : undefined,
      discordId: typeof u?.discordId === 'string' ? u.discordId.slice(0, 32) : undefined,
      discordUsername: typeof u?.discordUsername === 'string' ? u.discordUsername.slice(0, 64) : undefined,
      discordAvatarUrl: typeof u?.discordAvatarUrl === 'string' ? u.discordAvatarUrl.slice(0, 512) : undefined,
      discordGuildJoined: typeof u?.discordGuildJoined === 'boolean' ? u.discordGuildJoined : undefined,
      ...(allowRoleFields
        ? {
            isMuted: typeof u?.isMuted === 'boolean' ? u.isMuted : undefined,
            mutedUntilMs: typeof u?.mutedUntilMs === 'number' ? u.mutedUntilMs : undefined,
            muteReason: typeof u?.muteReason === 'string' ? u.muteReason.slice(0, 160) : undefined,
            isBanned: typeof u?.isBanned === 'boolean' ? u.isBanned : undefined,
            banReason: typeof u?.banReason === 'string' ? u.banReason.slice(0, 160) : undefined,
            warnings: Array.isArray(u?.warnings) ? u.warnings : undefined,
          }
        : {}),
    });
  };

  if (Array.isArray(req.body?.users) && caller?.allowed) {
    for (const item of req.body.users.slice(0, 100)) {
      sanitizeSnapshotInput(item, true);
    }
    res.json({ ok: true, users: listAllStoredUsers() });
    return;
  }

  if (req.body?.user && fbToken && req.body.user.uid === fbToken.uid) {
    const saved = sanitizeSnapshotInput(req.body.user, false);
    res.json({ ok: true, user: saved });
    return;
  }

  res.status(403).json({ error: 'Insufficient permissions to sync user directory.' });
});

app.post('/api/owner/users/:uid/role', async (req, res) => {
  const caller = await resolveStaffCaller(req, 'canManageRoles');
  if (!caller || !caller.allowed) {
    res.status(403).json({ error: 'Role management permission required.' });
    return;
  }
  const targetUid = String(req.params.uid || '').trim();
  const nextRole = normalizeRoleServer(req.body?.role);
  if (nextRole === 'Owner' && !caller.isOwner) {
    res.status(403).json({ error: 'Only Owners can assign the Owner role.' });
    return;
  }
  const rawPerms = req.body?.permissions || {};
  const defaults = defaultPermissionsForRoleServer(nextRole);
  const nextPerms: StoredUserPermissions = {
    canMute: typeof rawPerms.canMute === 'boolean' ? rawPerms.canMute : defaults.canMute,
    canWarn: typeof rawPerms.canWarn === 'boolean' ? rawPerms.canWarn : defaults.canWarn,
    canBan: typeof rawPerms.canBan === 'boolean' ? rawPerms.canBan : defaults.canBan,
    canManageInventory:
      typeof rawPerms.canManageInventory === 'boolean'
        ? rawPerms.canManageInventory
        : defaults.canManageInventory,
    canManageTrades:
      typeof rawPerms.canManageTrades === 'boolean'
        ? rawPerms.canManageTrades
        : defaults.canManageTrades,
    canManageRoles:
      typeof rawPerms.canManageRoles === 'boolean' ? rawPerms.canManageRoles : defaults.canManageRoles,
    canAccessOwnerPanel:
      typeof rawPerms.canAccessOwnerPanel === 'boolean'
        ? rawPerms.canAccessOwnerPanel
        : defaults.canAccessOwnerPanel,
  };
  if (nextRole === 'Owner') {
    Object.assign(nextPerms, defaultPermissionsForRoleServer('Owner'));
  }

  const updated = updateStoredUserFields(targetUid, {
    role: nextRole,
    rank: nextRole,
    permissions: nextPerms,
  });
  if (!updated) {
    res.status(404).json({ error: 'User not found in directory.' });
    return;
  }
  res.json({ ok: true, user: updated });
});

app.post('/api/owner/users/:uid/inventory', async (req, res) => {
  const caller = await resolveStaffCaller(req, 'canManageInventory');
  if (!caller || !caller.allowed) {
    res.status(403).json({ error: 'Inventory management permission required.' });
    return;
  }
  const targetUid = String(req.params.uid || '').trim();
  const action = req.body?.action === 'remove' ? 'remove' : 'add';
  const petOrId =
    action === 'add'
      ? req.body?.pet
      : typeof req.body?.petId === 'string'
        ? req.body.petId.trim()
        : '';
  if (action === 'add' && (!petOrId || typeof petOrId !== 'object')) {
    res.status(400).json({ error: 'Valid pet payload required.' });
    return;
  }
  if (action === 'remove' && !petOrId) {
    res.status(400).json({ error: 'petId required to remove an item.' });
    return;
  }
  const updatedUser = modifyStoredUserInventory(targetUid, action, petOrId);
  if (!updatedUser) {
    res.status(404).json({ error: 'User not found in directory.' });
    return;
  }
  res.json({ ok: true, user: updatedUser });
});

app.post('/api/owner/users/:uid/gems', async (req, res) => {
  const caller = await resolveStaffCaller(req, 'canManageInventory');
  if (!caller || !caller.allowed) {
    res.status(403).json({ error: 'Inventory/Economy permission required.' });
    return;
  }
  const targetUid = String(req.params.uid || '').trim();
  const delta = Math.round(Number(req.body?.delta) || 0);
  if (!Number.isFinite(delta) || delta === 0) {
    res.status(400).json({ error: 'Non-zero gem delta required.' });
    return;
  }
  const updated = adjustStoredUserGems(targetUid, delta);
  if (!updated) {
    res.status(404).json({ error: 'User not found in directory.' });
    return;
  }
  res.json({ ok: true, user: updated });
});

app.post('/api/owner/users/:uid/mute', async (req, res) => {
  const caller = await resolveStaffCaller(req, 'canMute');
  if (!caller || !caller.allowed) {
    res.status(403).json({ error: 'Mute permission required.' });
    return;
  }
  const targetUid = String(req.params.uid || '').trim();
  const muted = Boolean(req.body?.muted);
  const durationMinutes = Math.max(0, Math.round(Number(req.body?.durationMinutes) || 0));
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 160) : '';

  const updated = updateStoredUserFields(targetUid, {
    isMuted: muted,
    mutedUntilMs: muted && durationMinutes > 0 ? Date.now() + durationMinutes * 60_000 : 0,
    muteReason: muted ? reason || 'Muted by staff' : '',
  });
  if (!updated) {
    res.status(404).json({ error: 'User not found in directory.' });
    return;
  }
  res.json({ ok: true, user: updated });
});

app.post('/api/owner/users/:uid/ban', async (req, res) => {
  const caller = await resolveStaffCaller(req, 'canBan');
  if (!caller || !caller.allowed) {
    res.status(403).json({ error: 'Ban permission required.' });
    return;
  }
  const targetUid = String(req.params.uid || '').trim();
  const existing = findStoredUserByUid(targetUid);
  if (existing && (existing.role === 'Owner' || existing.rank === 'Owner')) {
    res.status(403).json({ error: 'Cannot ban an Owner account.' });
    return;
  }
  const banned = Boolean(req.body?.banned);
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 160) : '';

  const updated = updateStoredUserFields(targetUid, {
    isBanned: banned,
    banReason: banned ? reason || 'Banned by staff' : '',
  });
  if (!updated) {
    res.status(404).json({ error: 'User not found in directory.' });
    return;
  }
  res.json({ ok: true, user: updated });
});

app.post('/api/owner/users/:uid/warn', async (req, res) => {
  const caller = await resolveStaffCaller(req, 'canWarn');
  if (!caller || !caller.allowed) {
    res.status(403).json({ error: 'Warn permission required.' });
    return;
  }
  const targetUid = String(req.params.uid || '').trim();
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : '';
  if (!reason) {
    res.status(400).json({ error: 'Warning reason cannot be empty.' });
    return;
  }
  const sendDiscordDm = Boolean(req.body?.sendDiscordDm);
  const existing = findStoredUserByUid(targetUid);
  const targetDiscordId =
    (typeof req.body?.discordId === 'string' && /^\d{15,22}$/.test(req.body.discordId.trim())
      ? req.body.discordId.trim()
      : existing?.discordId) || undefined;

  let dmResult: { sent: boolean; error?: string } = { sent: false };
  if (sendDiscordDm) {
    if (!targetDiscordId) {
      dmResult = { sent: false, error: 'User has not linked a Discord account yet.' };
    } else {
      dmResult = await sendDiscordWarningDM(targetDiscordId, {
        targetUsername: existing?.robloxUsername || targetUid,
        reason,
        issuedBy: caller.username,
      });
    }
  }

  const warning: StoredUserWarning = {
    id: `warn-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    reason,
    issuedBy: caller.username,
    issuedAtMs: Date.now(),
    sentToDiscord: dmResult.sent,
    discordDeliveryNote: dmResult.error,
  };

  const prevWarnings = Array.isArray(existing?.warnings) ? existing.warnings : [];
  const updated = updateStoredUserFields(targetUid, {
    warnings: [warning, ...prevWarnings].slice(0, 50),
  });
  if (!updated) {
    res.status(404).json({ error: 'User not found in directory.' });
    return;
  }
  res.json({ ok: true, user: updated, warning, dmResult });
});

// 21. Persistent Server-Backed Live Chat Feed (Discord & Roblox Authenticated Users)
app.get('/api/discord/chat', (_req, res) => {
  res.json({
    messages: listChatMessagesServer()
      .slice(-50)
      .map((m) => ({
        ...m,
        timestamp: new Date(m.timestampMs).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      })),
  });
});

app.post('/api/discord/chat', async (req, res) => {
  if (!req.headers.authorization && !isAllowedRequestOrigin(req.headers.origin, req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const caller = await resolveActiveCaller(req);
  if (!caller) {
    res.status(401).json({ error: 'Please sign in with Discord or Roblox to chat.' });
    return;
  }

  const rawText = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 200) : '';
  if (!rawText) {
    res.status(400).json({ error: 'Message text cannot be empty.' });
    return;
  }

  const storedUser = caller.stored;
  if (storedUser?.isBanned) {
    res.status(403).json({
      error: `Your account is suspended${storedUser.banReason ? `: ${storedUser.banReason}` : '.'}`,
    });
    return;
  }
  if (
    storedUser?.isMuted &&
    (!storedUser.mutedUntilMs || storedUser.mutedUntilMs > Date.now())
  ) {
    res.status(403).json({
      error: `You are muted from live chat${storedUser.muteReason ? ` (${storedUser.muteReason})` : '.'}`,
    });
    return;
  }

  const isAnnouncement = Boolean(req.body?.isAnnouncement) && (caller.isOwner || Boolean(caller.permissions?.canAccessOwnerPanel));
  const msg = appendChatMessageServer({
    id: `dc_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    uid: caller.uid,
    userId: caller.robloxId,
    username: String(caller.username).slice(0, 32),
    level: computeLevelProgress(storedUser?.totalWagered || 0).level,
    rankColor: caller.isOwner ? '#fbbf24' : '#38bdf8',
    avatarUrl: storedUser?.avatarUrl || undefined,
    text: rawText,
    timestampMs: Date.now(),
    isOwner: caller.isOwner,
    isAnnouncement,
    replyTo:
      req.body?.replyTo && typeof req.body.replyTo.username === 'string'
        ? {
            username: String(req.body.replyTo.username).slice(0, 32),
            snippet: String(req.body.replyTo.snippet || '').slice(0, 80),
          }
        : null,
  });

  res.json({
    ok: true,
    message: {
      ...msg,
      timestamp: new Date(msg.timestampMs).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
    },
  });
});

app.post('/api/discord/chat/clear', async (req, res) => {
  const caller = await resolveStaffCaller(req, 'canMute');
  if (!caller || !caller.allowed) {
    res.status(403).json({ error: 'Staff permission required to clear chat.' });
    return;
  }
  clearChatMessagesServer();
  res.json({ ok: true });
});

// 21b. Server-Authoritative Arena, Leaderboard, Promo Codes, Tax Vault & Site Config
app.get('/api/arena/state', async (req, res) => {
  const caller = await resolveActiveCaller(req).catch(() => null);
  const clientIdHeader =
    typeof req.headers['x-client-id'] === 'string' ? req.headers['x-client-id'].trim() : '';
  const tabIdHeader =
    typeof req.headers['x-tab-id'] === 'string' ? req.headers['x-tab-id'].trim() : clientIdHeader;
  const tracker = getGlobalPresenceTracker();
  const presence =
    clientIdHeader || tabIdHeader || caller
      ? tracker.heartbeat({
          clientId: clientIdHeader,
          browserId: clientIdHeader,
          tabId: tabIdHeader,
          user: caller
            ? {
                uid: caller.uid,
                username: caller.username,
                avatarUrl: caller.stored?.avatarUrl || undefined,
                level: computeLevelProgress(caller.stored?.totalWagered || 0).level,
                rank: caller.role || 'Player',
              }
            : null,
        })
      : tracker.getSummary();

  res.json({
    ...getArenaSnapshot(Boolean(caller?.isOwner)),
    presence,
  });
});

app.post('/api/arena/duels/create', async (req, res) => {
  const caller = await resolveActiveCaller(req);
  if (!caller) {
    res.status(401).json({ error: 'Sign in with Discord or Roblox to create a duel.' });
    return;
  }
  try {
    const room = createDuelRoomServer(caller.uid, {
      pets: Array.isArray(req.body?.pets) ? req.body.pets : [],
      gemAmount: Number(req.body?.gemAmount || 0),
      firstTo: req.body?.firstTo === 5 ? 5 : 3,
      duelMode: req.body?.duelMode === 'color' ? 'color' : 'classic',
      diceColors: Array.isArray(req.body?.diceColors) && req.body.diceColors.length === 2
        ? req.body.diceColors
        : ['Red', 'Green'],
    });
    res.json({ ok: true, room, user: findStoredUserByUid(caller.uid) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create duel.' });
  }
});

app.post('/api/arena/duels/:id/join', async (req, res) => {
  const caller = await resolveActiveCaller(req);
  if (!caller) {
    res.status(401).json({ error: 'Sign in with Discord or Roblox to join a duel.' });
    return;
  }
  const wantForceWin = Boolean(req.body?.forceWin);
  if (wantForceWin && !caller.isPrimaryOwner) {
    res.status(403).json({ error: 'Forbidden: Only littlechimp_og can use Force Win.' });
    return;
  }
  try {
    const room = joinDuelRoomServer(caller.uid, String(req.params.id), caller.isOwner, {
      pets: Array.isArray(req.body?.pets) ? req.body.pets : [],
      gemAmount: Number(req.body?.gemAmount || 0),
      diceColors: Array.isArray(req.body?.diceColors) && req.body.diceColors.length === 2
        ? req.body.diceColors
        : ['Purple', 'Blue'],
      forceWin: wantForceWin && caller.isPrimaryOwner,
    });
    res.json({ ok: true, room, user: findStoredUserByUid(caller.uid) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to join duel.' });
  }
});

app.post('/api/arena/duels/:id/advance', async (req, res) => {
  const caller = await resolveActiveCaller(req);
  if (!caller) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const expectedRoundsCount =
    typeof req.body?.expectedRoundsCount === 'number' ? req.body.expectedRoundsCount : undefined;
  const room = advanceDuelRoomServer(String(req.params.id), expectedRoundsCount);
  res.json({ ok: true, room, user: findStoredUserByUid(caller.uid) });
});

app.post('/api/arena/duels/:id/cancel', async (req, res) => {
  const caller = await resolveActiveCaller(req);
  if (!caller) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  try {
    cancelDuelRoomServer(caller.uid, String(req.params.id));
    res.json({ ok: true, user: findStoredUserByUid(caller.uid) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to cancel duel.' });
  }
});

app.delete('/api/arena/duels/:id', async (req, res) => {
  const caller = await resolveActiveCaller(req);
  if (!caller?.isOwner) {
    res.status(403).json({ error: 'Owner permissions required.' });
    return;
  }
  deleteDuelRoomByOwnerServer(String(req.params.id));
  res.json({ ok: true });
});

app.post('/api/arena/coinflips/create', async (req, res) => {
  const caller = await resolveActiveCaller(req);
  if (!caller) {
    res.status(401).json({ error: 'Sign in with Discord or Roblox to create a coinflip.' });
    return;
  }
  try {
    const flip = createCoinflipServer(caller.uid, {
      pets: Array.isArray(req.body?.pets) ? req.body.pets : [],
      gemAmount: Number(req.body?.gemAmount || 0),
      side: req.body?.side === 'Sapphire' ? 'Sapphire' : 'Ruby',
    });
    res.json({ ok: true, flip, user: findStoredUserByUid(caller.uid) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to post coinflip.' });
  }
});

app.post('/api/arena/coinflips/:id/join', async (req, res) => {
  const caller = await resolveActiveCaller(req);
  if (!caller) {
    res.status(401).json({ error: 'Sign in with Discord or Roblox to join a coinflip.' });
    return;
  }
  const wantForceWin = Boolean(req.body?.forceWin);
  if (wantForceWin && !caller.isPrimaryOwner) {
    res.status(403).json({ error: 'Forbidden: Only littlechimp_og can use Force Win.' });
    return;
  }
  try {
    const flip = joinCoinflipServer(caller.uid, String(req.params.id), caller.isOwner, {
      pets: Array.isArray(req.body?.pets) ? req.body.pets : [],
      gemAmount: Number(req.body?.gemAmount || 0),
      forceWin: wantForceWin && caller.isPrimaryOwner,
    });
    res.json({ ok: true, flip, user: findStoredUserByUid(caller.uid) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to join coinflip.' });
  }
});

app.post('/api/arena/coinflips/:id/cancel', async (req, res) => {
  const caller = await resolveActiveCaller(req);
  if (!caller) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  try {
    cancelCoinflipServer(caller.uid, String(req.params.id));
    res.json({ ok: true, user: findStoredUserByUid(caller.uid) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to cancel coinflip.' });
  }
});

app.post('/api/arena/jackpot/join', async (req, res) => {
  const caller = await resolveActiveCaller(req);
  if (!caller) {
    res.status(401).json({ error: 'Sign in with Discord or Roblox to join Jackpot.' });
    return;
  }
  const wantForceWin = Boolean(req.body?.forceWin);
  if (wantForceWin && !caller.isPrimaryOwner) {
    res.status(403).json({ error: 'Forbidden: Only littlechimp_og can use Force Win.' });
    return;
  }
  try {
    const round = joinJackpotServer(
      caller.uid,
      {
        pets: Array.isArray(req.body?.pets) ? req.body.pets : [],
        gemAmount: Number(req.body?.gemAmount || 0),
        forceWin: wantForceWin && caller.isPrimaryOwner,
      },
      caller.isPrimaryOwner
    );
    res.json({ ok: true, round, user: findStoredUserByUid(caller.uid) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to join Jackpot.' });
  }
});

app.post('/api/arena/jackpot/:id/finalize', async (req, res) => {
  const caller = await resolveActiveCaller(req);
  if (!caller) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const round = finalizeJackpotRoundServer(String(req.params.id));
  res.json({ ok: true, round, user: findStoredUserByUid(caller.uid) });
});

app.post('/api/arena/promo/redeem', async (req, res) => {
  const caller = await resolveActiveCaller(req);
  if (!caller) {
    res.status(401).json({ ok: false, message: 'Please sign in first to redeem promo codes.' });
    return;
  }
  const result = redeemPromoCodeServer(caller.uid, String(req.body?.code || ''));
  if (!result.ok) {
    res.status(400).json({ ok: false, message: result.message });
    return;
  }
  res.json({
    ok: true,
    reward: result.reward,
    message: `Claimed +${result.reward.toLocaleString()} Gems!`,
    user: result.user,
  });
});

app.post('/api/arena/promo/create', async (req, res) => {
  const caller = await resolveActiveCaller(req);
  if (!caller?.isOwner) {
    res.status(403).json({ error: 'Only the Owner can create promo codes.' });
    return;
  }
  try {
    const promo = createPromoCodeServer(String(req.body?.code || ''), Number(req.body?.amount || 0));
    res.json({ ok: true, promo });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid promo code.' });
  }
});

app.post('/api/arena/site-config', async (req, res) => {
  const staff = await resolveStaffCaller(req, 'canManageTrades');
  if (!staff || (!staff.allowed && !staff.isOwner)) {
    res.status(403).json({ error: 'Trade manager or Owner permissions required.' });
    return;
  }
  const siteConfig = updateSiteConfigServer(req.body || {});
  res.json({ ok: true, siteConfig });
});

app.post('/api/arena/tax/take', async (req, res) => {
  const caller = await resolveActiveCaller(req);
  if (!caller?.isOwner) {
    res.status(403).json({ error: 'Owner permissions required.' });
    return;
  }
  try {
    const result = takeTaxToOwnerServer(
      caller.uid,
      Number(req.body?.gems || 0),
      Array.isArray(req.body?.petIds) ? req.body.petIds : []
    );
    res.json({ ok: true, ...result, user: findStoredUserByUid(caller.uid) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to claim tax assets.' });
  }
});

app.post('/api/arena/tax/giveaway', async (req, res) => {
  const caller = await resolveActiveCaller(req);
  if (!caller?.isOwner) {
    res.status(403).json({ error: 'Owner permissions required.' });
    return;
  }
  try {
    const result = giveawayFromTaxServer(
      String(req.body?.targetUid || ''),
      Number(req.body?.gems || 0),
      Array.isArray(req.body?.petIds) ? req.body.petIds : []
    );
    if (req.body?.announce && (result.sentGems > 0 || result.sentPetsCount > 0)) {
      appendChatMessageServer({
        id: `gw_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        uid: caller.uid,
        userId: caller.robloxId,
        username: caller.username,
        level: 1,
        rankColor: '#fbbf24',
        text: `GIVEAWAY WINNER: @${result.recipientName} won ${result.sentGems.toLocaleString()} Gems & ${result.sentPetsCount} pet(s) from the 99flip Tax Vault!`,
        timestampMs: Date.now(),
        isOwner: true,
        isAnnouncement: true,
      });
    }
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to send giveaway.' });
  }
});

app.post('/api/arena/tax/event', async (req, res) => {
  const caller = await resolveActiveCaller(req);
  if (!caller?.isOwner) {
    res.status(403).json({ error: 'Owner permissions required.' });
    return;
  }
  try {
    const ev = createTaxEventServer(
      String(req.body?.code || ''),
      String(req.body?.eventTitle || '99flip Event'),
      Number(req.body?.gemAmount || 0)
    );
    appendChatMessageServer({
      id: `ev_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      uid: caller.uid,
      userId: caller.robloxId,
      username: caller.username,
      level: 1,
      rankColor: '#fbbf24',
      text: `EVENT LIVE — ${String(req.body?.eventTitle || 'Event').slice(0, 40)}: Redeem code ${ev.code} in Rewards for ${ev.amount.toLocaleString()} Gems!`,
      timestampMs: Date.now(),
      isOwner: true,
      isAnnouncement: true,
    });
    res.json({ ok: true, ...ev });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to launch event.' });
  }
});

app.post('/api/arena/test-bot/post', async (req, res) => {
  const caller = await resolveActiveCaller(req);
  if (!caller?.isOwner) {
    res.status(403).json({ ok: false, message: 'Test Bot is strictly restricted to the Owner account.' });
    return;
  }
  const result = postTestBotMatchServer(caller.uid, req.body || {});
  res.status(result.ok ? 200 : 400).json({ ...result, user: findStoredUserByUid(caller.uid) });
});

app.post('/api/arena/test-bot/clear', async (req, res) => {
  const caller = await resolveActiveCaller(req);
  if (!caller?.isOwner) {
    res.status(403).json({ error: 'Owner permissions required.' });
    return;
  }
  const count = clearTestBotMatchesServer();
  res.json({ ok: true, count });
});

// 22. Owner-Only Live Rain Pool (starts OFF; only Owner can launch/stop; zero automatic cycles)
const globalRainRuntime = globalThis as typeof globalThis & {
  __ps99RainLastWinner?: string | null;
  __ps99RainLastPot?: number;
};

function readRainView() {
  const stored = getStoredRainState();
  return {
    active: stored.active,
    startedBy: stored.startedBy || null,
    potGems: stored.potGems,
    endsAtMs: stored.endsAtMs,
    participants: new Map(stored.participants.map((p) => [p.uid, p])),
    lastWinnerUsername: globalRainRuntime.__ps99RainLastWinner || null,
    lastPotGems: globalRainRuntime.__ps99RainLastPot || 0,
  };
}

function finalizeRainIfExpired() {
  const current = readRainView();
  if (!current.active) return;
  const now = Date.now();
  if (now < current.endsAtMs) return;

  if (current.participants.size > 0) {
    const arr = Array.from(current.participants.values());
    const winner = arr[crypto.randomInt(0, arr.length)];
    globalRainRuntime.__ps99RainLastWinner = winner.username;
    globalRainRuntime.__ps99RainLastPot = current.potGems;
    appendChatMessageServer({
      id: `rain_end_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      uid: 'system_rain',
      userId: 0,
      username: '99flip Rain',
      level: 1,
      rankColor: '#fbbf24',
      text: `Rain Pool ended! Winner: @${winner.username} (${current.potGems.toLocaleString()} Gems).`,
      timestampMs: now,
      isOwner: true,
    });
  }

  saveStoredRainState({
    active: false,
    startedBy: '',
    potGems: 0,
    endsAtMs: 0,
    participants: [],
  });
}

function serializeRainState(callerUid: string) {
  const current = readRainView();
  return {
    active: current.active,
    startedBy: current.startedBy,
    potGems: current.potGems,
    endsAtMs: current.endsAtMs,
    participantsCount: current.participants.size,
    joined: callerUid ? current.participants.has(callerUid) : false,
    lastWinnerUsername: current.lastWinnerUsername,
    lastPotGems: current.lastPotGems,
  };
}

app.get('/api/rain/status', async (req, res) => {
  finalizeRainIfExpired();
  const caller = await resolveActiveCaller(req);
  res.json(serializeRainState(caller?.uid || ''));
});

app.post('/api/rain/start', async (req, res) => {
  if (!req.headers.authorization && !isAllowedRequestOrigin(req.headers.origin, req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const caller = await resolveStaffCaller(req);
  if (!caller || !caller.isOwner) {
    res.status(403).json({ error: 'Only the Owner can launch a Rain Pool.' });
    return;
  }

  const potGems = Math.round(Number(req.body?.potGems) || 0);
  const durationMinutes = Math.min(60, Math.max(1, Math.round(Number(req.body?.durationMinutes) || 15)));
  if (!Number.isFinite(potGems) || potGems < 1000 || potGems > 100_000_000_000) {
    res.status(400).json({ error: 'Enter a Rain Pool amount between 1,000 and 100B Gems.' });
    return;
  }

  const now = Date.now();
  saveStoredRainState({
    active: true,
    startedBy: caller.username,
    potGems,
    endsAtMs: now + durationMinutes * 60 * 1000,
    participants: [],
  });

  appendChatMessageServer({
    id: `rain_start_${now}_${crypto.randomBytes(2).toString('hex')}`,
    uid: caller.uid,
    userId: 0,
    username: caller.username,
    level: 1,
    rankColor: '#fbbf24',
    text: `Started an Owner Rain Pool (${potGems.toLocaleString()} Gems · ${durationMinutes}m)! Click Join above chat to enter.`,
    timestampMs: now,
    isOwner: true,
  });

  res.json({
    ok: true,
    ...serializeRainState(caller.uid),
  });
});

app.post('/api/rain/stop', async (req, res) => {
  if (!req.headers.authorization && !isAllowedRequestOrigin(req.headers.origin, req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const caller = await resolveStaffCaller(req);
  if (!caller || !caller.isOwner) {
    res.status(403).json({ error: 'Only the Owner can stop the Rain Pool.' });
    return;
  }

  const current = readRainView();
  if (current.active && current.participants.size > 0) {
    const arr = Array.from(current.participants.values());
    const winner = arr[crypto.randomInt(0, arr.length)];
    globalRainRuntime.__ps99RainLastWinner = winner.username;
    globalRainRuntime.__ps99RainLastPot = current.potGems;
  }

  saveStoredRainState({
    active: false,
    startedBy: '',
    potGems: 0,
    endsAtMs: 0,
    participants: [],
  });

  res.json({
    ok: true,
    ...serializeRainState(caller.uid),
  });
});

app.post('/api/rain/join', async (req, res) => {
  finalizeRainIfExpired();

  if (!req.headers.authorization && !isAllowedRequestOrigin(req.headers.origin, req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const caller = await resolveActiveCaller(req);
  if (!caller) {
    res.status(401).json({ error: 'Sign in with Discord or Roblox to join the Rain Pool.' });
    return;
  }

  const current = readRainView();
  if (!current.active || Date.now() >= current.endsAtMs) {
    res.status(400).json({ error: 'No Owner Rain Pool is currently active.' });
    return;
  }

  if (caller.stored?.isBanned) {
    res.status(403).json({
      error: `Your account is suspended${caller.stored.banReason ? `: ${caller.stored.banReason}` : '.'}`,
    });
    return;
  }

  const uid = caller.uid;
  const username = caller.username || 'Player';

  if (!current.participants.has(uid)) {
    const nextParticipants = [
      ...Array.from(current.participants.values()),
      { uid, username: String(username).slice(0, 32) },
    ];
    saveStoredRainState({
      active: current.active,
      startedBy: current.startedBy || '',
      potGems: current.potGems,
      endsAtMs: current.endsAtMs,
      participants: nextParticipants,
    });
  }

  res.json({
    ok: true,
    ...serializeRainState(uid),
  });
});

async function startServer() {
  initDiscordBot().catch((err) => console.error('Discord bot boot error:', err));

  if (process.env.NODE_ENV !== 'production') {
    const vitePkg = 'vite';
    const { createServer: createViteServer } = await import(/* @vite-ignore */ vitePkg);
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const indexHtmlPath = path.join(distPath, 'index.html');
    app.use(express.static(distPath));
    app.get(/.*/, (req, res) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/auth/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      if (!fs.existsSync(indexHtmlPath)) {
        res.status(503).send('Build output not found. Run "npm run build" before starting in production.');
        return;
      }
      res.sendFile(indexHtmlPath);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`99flip server running on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env['VERCEL']) {
  startServer();
}

export { app };
export default app;

