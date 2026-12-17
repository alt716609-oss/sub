import crypto from 'node:crypto';
import {
  consumeStoredPendingProofClaim,
  saveStoredPendingProofClaim,
} from './discordStore.ts';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const CLAIM_TTL_MS = 2 * 60 * 1000; // 2 minutes
const MAX_PENDING_STATES = 1000;
const MAX_PENDING_CLAIMS = 1000;
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
const MAX_SESSIONS = 5000;

export interface DiscordUserIdentity {
  id: string;
  username: string;
  globalName: string;
  avatarUrl: string;
  email?: string | null;
}

export interface DiscordOAuthSession {
  accessToken: string;
  refreshToken?: string;
  discordUser: DiscordUserIdentity;
  guildJoinStatus: 'joined' | 'already_member' | 'skipped' | 'error';
  guildJoinError?: string;
  expiresAt: number;
}

export interface RobloxAuthSession {
  robloxId: number;
  robloxUsername: string;
  displayName: string;
  avatarUrl: string;
  verificationMethod: string;
  expiresAt: number;
}

export interface RequestLike {
  headers?: Record<string, string | string[] | undefined>;
  protocol?: string;
  secure?: boolean;
}

interface PendingStateEntry {
  nonceHash: string;
  proofHash: string | null;
  redirectUri?: string;
  expiresAt: number;
}

interface PendingClaimEntry {
  proofHash: string | null;
  sessionId: string;
  sessionPayload: Omit<DiscordOAuthSession, 'expiresAt'>;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __ps99OAuthPendingStates?: Map<string, PendingStateEntry>;
  __ps99OAuthConsumedStates?: Map<string, number>;
  __ps99OAuthPendingClaims?: Map<string, PendingClaimEntry>;
  __ps99OAuthConsumedClaims?: Map<string, number>;
  __ps99OAuthPendingProofClaims?: Map<string, PendingClaimEntry & { claimCode: string }>;
  __ps99OAuthProofActivatedClaims?: Map<
    string,
    { claimCode: string; sessionId: string; session: DiscordOAuthSession; expiresAt: number }
  >;
  __ps99OAuthSessions?: Map<string, DiscordOAuthSession>;
  __ps99OAuthRevokedSessions?: Map<string, number>;
  __ps99RobloxSessions?: Map<string, RobloxAuthSession>;
  __ps99RobloxRevokedSessions?: Map<string, number>;
  __ps99RuntimeSigningSecret?: string;
};

const pendingStates = (globalStore.__ps99OAuthPendingStates ??= new Map());
const consumedStates = (globalStore.__ps99OAuthConsumedStates ??= new Map());
const pendingClaims = (globalStore.__ps99OAuthPendingClaims ??= new Map());
const consumedClaims = (globalStore.__ps99OAuthConsumedClaims ??= new Map());
const pendingProofClaims = (globalStore.__ps99OAuthPendingProofClaims ??= new Map());
const proofActivatedClaims = (globalStore.__ps99OAuthProofActivatedClaims ??= new Map());
const sessions = (globalStore.__ps99OAuthSessions ??= new Map());
const revokedSessions = (globalStore.__ps99OAuthRevokedSessions ??= new Map());
const robloxSessions = (globalStore.__ps99RobloxSessions ??= new Map());
const revokedRobloxSessions = (globalStore.__ps99RobloxRevokedSessions ??= new Map());

function getStatelessSigningKey(): Buffer {
  const configured =
    (process.env['OAUTH_STATE_SECRET'] || '').trim() ||
    (process.env['DISCORD_CLIENT_SECRET'] || '').trim() ||
    (process.env['DISCORD_BOT_TOKEN'] || '').trim();
  const base =
    configured ||
    (globalStore.__ps99RuntimeSigningSecret ??= crypto.randomBytes(32).toString('hex'));
  return crypto.createHash('sha256').update(`99flip-oauth-v1:${base}`, 'utf8').digest();
}

function signHmacToken(payload: object): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getStatelessSigningKey())
    .update(encoded, 'utf8')
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyHmacToken<T>(token: string, expectedPrefix = ''): T | null {
  const raw = expectedPrefix ? (token.startsWith(expectedPrefix) ? token.slice(expectedPrefix.length) : '') : token;
  if (!raw) return null;
  const dotIdx = raw.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = raw.slice(0, dotIdx);
  const sig = raw.slice(dotIdx + 1);
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getStatelessSigningKey())
    .update(encoded, 'utf8')
    .digest('base64url');
  const aBuf = Buffer.from(sig, 'utf8');
  const bBuf = Buffer.from(expectedSig, 'utf8');
  if (aBuf.length !== bBuf.length || !crypto.timingSafeEqual(aBuf, bBuf)) {
    return null;
  }
  try {
    return JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

function encryptSignedPayload(payload: object, prefix: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getStatelessSigningKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(payload), 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${prefix}${iv.toString('base64url')}.${encrypted.toString('base64url')}.${tag.toString('base64url')}`;
}

function decryptSignedPayload<T>(token: string, prefix: string): T | null {
  if (!token.startsWith(prefix)) return null;
  const body = token.slice(prefix.length);
  const parts = body.split('.');
  if (parts.length !== 3) return null;
  try {
    const iv = Buffer.from(parts[0], 'base64url');
    const encrypted = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getStatelessSigningKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
    return JSON.parse(decrypted) as T;
  } catch {
    return null;
  }
}

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';
export const ROBLOX_SESSION_COOKIE_NAME = 'ps99_roblox_session';

function normalizeOrigin(raw: string | undefined): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed === 'MY_APP_URL') {
    return null;
  }
  const withScheme =
    /^https?:\/\//i.test(trimmed)
      ? trimmed
      : /^(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(trimmed)
        ? `http://${trimmed}`
        : `https://${trimmed}`;
  try {
    return new URL(withScheme).origin;
  } catch {
    return null;
  }
}

function getHeaderValue(req: RequestLike | undefined, name: string): string | undefined {
  const val = req?.headers?.[name.toLowerCase()];
  if (typeof val === 'string') return val;
  if (Array.isArray(val) && typeof val[0] === 'string') return val[0];
  return undefined;
}

function sanitizePublicHost(rawHost: string | undefined): string | null {
  if (!rawHost) return null;
  const first = rawHost.split(',')[0]?.trim().toLowerCase() || '';
  if (!first || !/^[a-z0-9.-]+(:\d{1,5})?$/.test(first)) {
    return null;
  }
  const hostOnly = first.split(':')[0] || '';
  if (!hostOnly || hostOnly === 'localhost' || hostOnly === '127.0.0.1' || hostOnly === '0.0.0.0') {
    return null;
  }
  return first;
}

export function getConfiguredOrigin(): string | null {
  const flyApp = (process.env['FLY_APP_NAME'] || '').trim();
  const candidates = [
    process.env['APP_URL'],
    process.env['PUBLIC_URL'],
    process.env['SITE_URL'],
    process.env['RENDER_EXTERNAL_URL'],
    process.env['RAILWAY_PUBLIC_DOMAIN'],
    process.env['VERCEL_PROJECT_PRODUCTION_URL'],
    process.env['VERCEL_URL'],
    flyApp ? `https://${flyApp}.fly.dev` : undefined,
  ];
  for (const candidate of candidates) {
    const origin = normalizeOrigin(candidate);
    if (origin) return origin;
  }
  return null;
}

export function getAppUrl(): string {
  return getConfiguredOrigin() || 'http://localhost:3000';
}

export function resolveRequestOrigin(req?: RequestLike): string {
  const forwardedHost = sanitizePublicHost(getHeaderValue(req, 'x-forwarded-host'));
  const directHost = sanitizePublicHost(getHeaderValue(req, 'host'));
  const publicHost = forwardedHost || directHost;
  if (publicHost) {
    const rawProto = getHeaderValue(req, 'x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
    const proto = rawProto === 'http' || rawProto === 'https' ? rawProto : 'https';
    const origin = normalizeOrigin(`${proto}://${publicHost}`);
    if (origin) return origin;
  }
  return getAppUrl();
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(
  originHeader: string | undefined,
  req?: RequestLike
): boolean {
  if (!originHeader) return false;
  if (originHeader === getExpectedOrigin()) return true;
  if (req && originHeader === resolveRequestOrigin(req)) return true;
  const extraAllowed = (process.env['ALLOWED_ORIGINS'] || '')
    .split(',')
    .map((s) => normalizeOrigin(s))
    .filter((s): s is string => Boolean(s));
  if (extraAllowed.includes(originHeader)) return true;
  const hostHeader = (getHeaderValue(req, 'host') || '').split(',')[0]?.trim().toLowerCase();
  if (
    hostHeader &&
    /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(hostHeader) &&
    (originHeader === `http://${hostHeader}` || originHeader === `https://${hostHeader}`)
  ) {
    return true;
  }
  if (
    (!process.env['APP_URL'] || process.env['APP_URL'] === 'MY_APP_URL') &&
    originHeader === 'http://localhost:3000'
  ) {
    return true;
  }
  return false;
}

export function getRedirectUri(callbackPath = '/auth/callback', req?: RequestLike): string {
  const configured = getConfiguredOrigin();
  if (configured) {
    return `${configured}${callbackPath}`;
  }
  return `${resolveRequestOrigin(req)}${callbackPath}`;
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  return aBuf.length === bBuf.length && crypto.timingSafeEqual(aBuf, bBuf);
}

export function createOAuthState(
  proofHash?: string | null,
  redirectUri?: string
): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  for (const [key, exp] of consumedStates.entries()) {
    if (exp <= now) consumedStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const normalizedProofHash =
    typeof proofHash === 'string' && /^[a-f0-9]{64}$/i.test(proofHash)
      ? proofHash.toLowerCase()
      : null;

  const nonce = crypto.randomBytes(32).toString('hex');
  const nonceHash = sha256Hex(nonce);
  const expiresAt = now + STATE_TTL_MS;
  const state = `st_${signHmacToken({
    jti: crypto.randomBytes(12).toString('hex'),
    nh: nonceHash,
    ph: normalizedProofHash,
    ru: redirectUri,
    exp: expiresAt,
  })}`;

  pendingStates.set(state, {
    nonceHash,
    proofHash: normalizedProofHash,
    redirectUri,
    expiresAt,
  });
  return { state, nonce };
}

export type StateConsumeResult =
  | { status: 'valid'; proofHash: string | null; redirectUri?: string }
  | { status: 'needs_proof'; proofHash: string; redirectUri?: string }
  | { status: 'invalid' };

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): StateConsumeResult {
  if (!incomingState) return { status: 'invalid' };
  const now = Date.now();
  const stateDigest = sha256Hex(incomingState);
  if (consumedStates.has(stateDigest)) {
    return { status: 'invalid' };
  }

  let entry = pendingStates.get(incomingState);
  if (entry) {
    pendingStates.delete(incomingState);
  } else {
    // Cross-instance serverless fallback: verify HMAC signature on state token
    const verified = verifyHmacToken<{
      nh: string;
      ph: string | null;
      ru?: string;
      exp: number;
    }>(incomingState, 'st_');
    if (!verified || typeof verified.nh !== 'string' || typeof verified.exp !== 'number') {
      return { status: 'invalid' };
    }
    entry = {
      nonceHash: verified.nh,
      proofHash: verified.ph || null,
      redirectUri: verified.ru,
      expiresAt: verified.exp,
    };
  }

  consumedStates.set(stateDigest, Math.max(now + 60_000, entry.expiresAt));
  if (entry.expiresAt <= now) return { status: 'invalid' };

  if (cookieNonce) {
    if (timingSafeHexEqual(entry.nonceHash, sha256Hex(cookieNonce))) {
      return { status: 'valid', proofHash: entry.proofHash, redirectUri: entry.redirectUri };
    }
    return { status: 'invalid' };
  }

  // Fallback for browsers blocking 3P iframe cookies: require matching clientProof via /api/auth/claim
  if (entry.proofHash) {
    return { status: 'needs_proof', proofHash: entry.proofHash, redirectUri: entry.redirectUri };
  }

  return { status: 'invalid' };
}

export function createDiscordSessionToken(
  payload: Omit<DiscordOAuthSession, 'expiresAt'>
): string {
  const sid = crypto.randomBytes(16).toString('hex');
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const fullPayload = {
    sid,
    at: payload.accessToken,
    rt: payload.refreshToken,
    du: payload.discordUser,
    gj: payload.guildJoinStatus,
    ge: payload.guildJoinError,
    exp: expiresAt,
  };
  const token = encryptSignedPayload(fullPayload, 'dsess.');
  saveDiscordSession(token, payload);
  return token;
}

export function createPendingClaim(
  proofHash: string | null,
  sessionId: string,
  sessionPayload: Omit<DiscordOAuthSession, 'expiresAt'>
): string {
  const now = Date.now();
  for (const [key, entry] of pendingClaims.entries()) {
    if (entry.expiresAt <= now) pendingClaims.delete(key);
  }
  for (const [key, exp] of consumedClaims.entries()) {
    if (exp <= now) consumedClaims.delete(key);
  }
  for (const [key, entry] of pendingProofClaims.entries()) {
    if (entry.expiresAt <= now) pendingProofClaims.delete(key);
  }
  for (const [key, entry] of proofActivatedClaims.entries()) {
    if (entry.expiresAt <= now) proofActivatedClaims.delete(key);
  }
  while (pendingClaims.size >= MAX_PENDING_CLAIMS) {
    const oldestKey = pendingClaims.keys().next().value;
    if (!oldestKey) break;
    pendingClaims.delete(oldestKey);
  }
  while (pendingProofClaims.size >= MAX_PENDING_CLAIMS) {
    const oldestKey = pendingProofClaims.keys().next().value;
    if (!oldestKey) break;
    pendingProofClaims.delete(oldestKey);
  }

  const expiresAt = now + CLAIM_TTL_MS;
  const claimCode = encryptSignedPayload(
    {
      jti: crypto.randomBytes(12).toString('hex'),
      ph: proofHash,
      sid: sessionId,
      sp: sessionPayload,
      exp: expiresAt,
    },
    'dclm.'
  );

  pendingClaims.set(claimCode, {
    proofHash,
    sessionId,
    sessionPayload,
    expiresAt,
  });
  if (proofHash) {
    const proofEntry = {
      claimCode,
      proofHash,
      sessionId,
      sessionPayload,
      expiresAt,
    };
    pendingProofClaims.set(proofHash, proofEntry);
    saveStoredPendingProofClaim(proofEntry);
  }
  return claimCode;
}

export function consumePendingClaim(
  claimCode: string | undefined,
  clientProof: string | undefined
): { sessionId: string; session: DiscordOAuthSession } | null {
  if (!claimCode || !clientProof) return null;
  const now = Date.now();
  const claimDigest = sha256Hex(claimCode);
  if (consumedClaims.has(claimDigest)) {
    return null;
  }

  const incomingProofHash = sha256Hex(clientProof);
  let entry = pendingClaims.get(claimCode);
  if (entry) {
    pendingClaims.delete(claimCode);
    if (entry.proofHash) {
      pendingProofClaims.delete(entry.proofHash);
      consumeStoredPendingProofClaim(entry.proofHash);
    }
  } else {
    // Check if claim-by-proof already activated this claimCode moments ago (eliminates polling race!)
    const preActivated = proofActivatedClaims.get(incomingProofHash);
    if (preActivated && preActivated.claimCode === claimCode && preActivated.expiresAt > now) {
      consumedClaims.set(claimDigest, preActivated.expiresAt);
      proofActivatedClaims.delete(incomingProofHash);
      return { sessionId: preActivated.sessionId, session: preActivated.session };
    }

    // Cross-instance serverless fallback: decrypt signed claimCode
    const decoded = decryptSignedPayload<{
      ph: string | null;
      sid: string;
      sp: Omit<DiscordOAuthSession, 'expiresAt'>;
      exp: number;
    }>(claimCode, 'dclm.');
    if (!decoded || typeof decoded.sid !== 'string' || typeof decoded.exp !== 'number') {
      return null;
    }
    entry = {
      proofHash: decoded.ph || null,
      sessionId: decoded.sid,
      sessionPayload: decoded.sp,
      expiresAt: decoded.exp,
    };
  }

  consumedClaims.set(claimDigest, Math.max(now + 60_000, entry.expiresAt));
  if (entry.expiresAt <= now) return null;

  if (entry.proofHash) {
    if (!timingSafeHexEqual(entry.proofHash, incomingProofHash)) {
      return null;
    }
  }

  saveDiscordSession(entry.sessionId, entry.sessionPayload);
  const activated = getDiscordSession(entry.sessionId);
  if (!activated) return null;
  return { sessionId: entry.sessionId, session: activated };
}

export function consumePendingClaimByProof(
  clientProof: string | undefined
): { sessionId: string; session: DiscordOAuthSession } | null {
  if (!clientProof || clientProof.length < 16) return null;
  const now = Date.now();
  const proofHash = sha256Hex(clientProof);
  const memEntry = pendingProofClaims.get(proofHash);
  const storedEntry = consumeStoredPendingProofClaim(proofHash);
  const entry = memEntry || storedEntry;
  if (!entry) return null;
  pendingProofClaims.delete(proofHash); // Single-use for /api/auth/claim-by-proof
  pendingClaims.delete(entry.claimCode);
  if (entry.expiresAt <= now) return null;

  saveDiscordSession(entry.sessionId, entry.sessionPayload);
  const activated = getDiscordSession(entry.sessionId);
  if (!activated) return null;
  // Allow finishSuccess's single follow-up /api/auth/claim call with the matching claimCode & proof to succeed cleanly
  proofActivatedClaims.set(proofHash, {
    claimCode: entry.claimCode,
    sessionId: entry.sessionId,
    session: activated,
    expiresAt: Math.min(entry.expiresAt, now + 45_000),
  });
  return { sessionId: entry.sessionId, session: activated };
}

export function saveDiscordSession(
  sessionId: string,
  payload: Omit<DiscordOAuthSession, 'expiresAt'>
): void {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  sessions.set(sessionId, {
    ...payload,
    expiresAt: now + SESSION_TTL_MS,
  });
}

export function getDiscordSession(sessionId: string | undefined): DiscordOAuthSession | null {
  if (!sessionId) return null;
  const now = Date.now();
  if (revokedSessions.has(sha256Hex(sessionId))) {
    return null;
  }
  const entry = sessions.get(sessionId);
  if (entry) {
    if (entry.expiresAt <= now) {
      sessions.delete(sessionId);
      return null;
    }
    return entry;
  }

  // Cross-instance serverless fallback: decrypt signed Discord session token
  const decoded = decryptSignedPayload<{
    at: string;
    rt?: string;
    du: DiscordUserIdentity;
    gj: DiscordOAuthSession['guildJoinStatus'];
    ge?: string;
    exp: number;
  }>(sessionId, 'dsess.');
  if (!decoded || typeof decoded.exp !== 'number' || decoded.exp <= now || !decoded.du?.id) {
    return null;
  }
  const hydrated: DiscordOAuthSession = {
    accessToken: decoded.at,
    refreshToken: decoded.rt,
    discordUser: decoded.du,
    guildJoinStatus: decoded.gj,
    guildJoinError: decoded.ge,
    expiresAt: decoded.exp,
  };
  sessions.set(sessionId, hydrated);
  return hydrated;
}

export function deleteDiscordSession(sessionId: string | undefined): void {
  if (!sessionId) return;
  sessions.delete(sessionId);
  revokedSessions.set(sha256Hex(sessionId), Date.now() + SESSION_TTL_MS);
}

export interface RobloxChallengePayload {
  userId: number;
  username: string;
  displayName: string;
  avatarUrl: string;
  code: string;
  exp: number;
}

export function createRobloxChallengeToken(
  payload: Omit<RobloxChallengePayload, 'exp'>
): string {
  const full: RobloxChallengePayload = {
    ...payload,
    exp: Date.now() + 20 * 60 * 1000,
  };
  return encryptSignedPayload(full, 'rchl.');
}

export function verifyRobloxChallengeToken(
  token: string | undefined,
  expectedUserId: number
): RobloxChallengePayload | null {
  if (!token || !token.startsWith('rchl.')) return null;
  const decoded = decryptSignedPayload<RobloxChallengePayload>(token, 'rchl.');
  if (
    !decoded ||
    decoded.userId !== expectedUserId ||
    typeof decoded.code !== 'string' ||
    !decoded.code ||
    typeof decoded.exp !== 'number' ||
    decoded.exp <= Date.now()
  ) {
    return null;
  }
  return decoded;
}

export function createRobloxSessionToken(
  payload: Omit<RobloxAuthSession, 'expiresAt'>
): string {
  const sid = crypto.randomBytes(12).toString('hex');
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const fullPayload = {
    sid,
    rid: payload.robloxId,
    run: payload.robloxUsername,
    dn: payload.displayName,
    av: payload.avatarUrl,
    vm: payload.verificationMethod,
    exp: expiresAt,
  };
  const token = encryptSignedPayload(fullPayload, 'rsess.');
  saveRobloxSession(token, payload);
  return token;
}

export function saveRobloxSession(
  sessionId: string,
  payload: Omit<RobloxAuthSession, 'expiresAt'>
): void {
  const now = Date.now();
  for (const [key, entry] of robloxSessions.entries()) {
    if (entry.expiresAt <= now) robloxSessions.delete(key);
  }
  while (robloxSessions.size >= MAX_SESSIONS) {
    const oldestKey = robloxSessions.keys().next().value;
    if (!oldestKey) break;
    robloxSessions.delete(oldestKey);
  }
  robloxSessions.set(sessionId, {
    ...payload,
    expiresAt: now + SESSION_TTL_MS,
  });
}

export function getRobloxSession(sessionId: string | undefined): RobloxAuthSession | null {
  if (!sessionId) return null;
  const now = Date.now();
  if (revokedRobloxSessions.has(sha256Hex(sessionId))) {
    return null;
  }
  const entry = robloxSessions.get(sessionId);
  if (entry) {
    if (entry.expiresAt <= now) {
      robloxSessions.delete(sessionId);
      return null;
    }
    return entry;
  }

  // Cross-instance serverless fallback: decrypt signed Roblox session token
  const decoded = decryptSignedPayload<{
    rid: number;
    run: string;
    dn: string;
    av: string;
    vm: string;
    exp: number;
  }>(sessionId, 'rsess.');
  if (!decoded || typeof decoded.exp !== 'number' || decoded.exp <= now || !decoded.rid) {
    return null;
  }
  const hydrated: RobloxAuthSession = {
    robloxId: decoded.rid,
    robloxUsername: decoded.run,
    displayName: decoded.dn,
    avatarUrl: decoded.av,
    verificationMethod: decoded.vm,
    expiresAt: decoded.exp,
  };
  robloxSessions.set(sessionId, hydrated);
  return hydrated;
}

export function deleteRobloxSession(sessionId: string | undefined): void {
  if (!sessionId) return;
  robloxSessions.delete(sessionId);
  revokedRobloxSessions.set(sha256Hex(sessionId), Date.now() + SESSION_TTL_MS);
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string,
  claimCode?: string,
  redirectUriUsed?: string
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', claimCode: claimCode || null }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Discord verified! Returning you to 99flip...'
    : errorMessage || 'Discord authentication failed. You can close this window and try again.';
  const escapeHtml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const redirectHint =
    !success && redirectUriUsed
      ? `<div class="hint"><strong>Redirect URI used:</strong><code>${escapeHtml(redirectUriUsed)}</code></div>`
      : '';

  const fallbackHref =
    success && claimCode ? `/#discord_claim=${encodeURIComponent(claimCode)}` : '/';

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>99flip · Discord Verification</title>
    <style>
      body { background: #070b12; color: #e2e8f0; font-family: system-ui, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; text-align: center; padding: 24px; box-sizing: border-box; }
      .card { background: #0e1523; border: 1px solid rgba(255,255,255,0.1); border-radius: 16px; padding: 28px 32px; max-width: 440px; width: 100%; box-shadow: 0 24px 60px rgba(0,0,0,0.6); }
      .badge { display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; border-radius: 12px; margin-bottom: 14px; font-size: 20px; background: ${success ? 'rgba(16,185,129,0.16)' : 'rgba(244,63,94,0.16)'}; color: ${success ? '#34d399' : '#fb7185'}; border: 1px solid ${success ? 'rgba(16,185,129,0.35)' : 'rgba(244,63,94,0.35)'}; }
      h1 { font-size: 17px; margin: 0 0 8px; color: #ffffff; }
      p { font-size: 13px; color: #94a3b8; margin: 0; line-height: 1.5; word-break: break-word; }
      .hint { margin-top: 14px; padding: 10px 12px; border-radius: 10px; background: #080c14; border: 1px solid rgba(255,255,255,0.08); text-align: left; font-size: 11px; color: #cbd5e1; }
      .hint code { display: block; margin-top: 4px; color: #38bdf8; word-break: break-all; font-family: ui-monospace, monospace; }
      .btn { display: inline-block; margin-top: 16px; padding: 9px 16px; border-radius: 10px; background: #1e293b; color: #f8fafc; font-size: 12px; font-weight: 600; text-decoration: none; border: 1px solid rgba(255,255,255,0.12); cursor: pointer; }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="badge">${success ? '✓' : '!'}</div>
      <h1>${success ? 'Discord Verified' : 'Discord Auth Error'}</h1>
      <p>${escapeHtml(statusText)}</p>
      ${redirectHint}
      ${
        success
          ? `<a class="btn" href="${escapeHtml(fallbackHref)}" onclick="window.close();return false;">Done · Close Window</a>`
          : `<a class="btn" href="/">Back to 99flip</a>`
      }
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        var delivered = false;
        try {
          if (typeof BroadcastChannel !== 'undefined') {
            var ch = new BroadcastChannel('ps99_discord_oauth');
            ch.postMessage(msg);
            ch.close();
          }
        } catch (e) {}
        if (window.opener) {
          try {
            window.opener.postMessage(msg, window.location.origin);
            delivered = true;
          } catch (e) {}
          if (msg.type === 'OAUTH_AUTH_SUCCESS' || delivered) {
            setTimeout(function () { window.close(); }, 150);
          }
        } else if (msg.type === 'OAUTH_AUTH_SUCCESS') {
          setTimeout(function () {
            try { window.close(); } catch (e) {}
          }, 900);
        }
      })();
    </script>
  </body>
</html>`;
}

