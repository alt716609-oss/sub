import crypto from 'node:crypto';
import type { PromoCodeDoc, SiteConfig, TaxTreasuryState } from '../src/types.ts';
import type { RegisteredUserSnapshot, StoredPromoCode } from './discordStore.ts';

const globalSecretRef = globalThis as typeof globalThis & {
  __ps99RuntimeSigningSecret?: string;
};

function getBackupSigningKey(): Buffer {
  const configured =
    (process.env['OAUTH_STATE_SECRET'] || '').trim() ||
    (process.env['DISCORD_CLIENT_SECRET'] || '').trim() ||
    (process.env['DISCORD_BOT_TOKEN'] || '').trim();
  const base =
    configured ||
    (globalSecretRef.__ps99RuntimeSigningSecret ??= crypto.randomBytes(32).toString('hex'));
  return crypto.createHash('sha256').update(`99flip-backup-v1:${base}`, 'utf8').digest();
}

function signBackupPayload(payload: object, prefix: string): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getBackupSigningKey())
    .update(`${prefix}${encoded}`, 'utf8')
    .digest('base64url');
  return `${prefix}${encoded}.${sig}`;
}

function verifyBackupPayload<T>(token: unknown, prefix: string): T | null {
  if (typeof token !== 'string' || !token.startsWith(prefix)) return null;
  const body = token.slice(prefix.length);
  const dotIdx = body.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = body.slice(0, dotIdx);
  const sig = body.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getBackupSigningKey())
    .update(`${prefix}${encoded}`, 'utf8')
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

export interface SignedUserBackupPayload {
  v: 1;
  kind: 'user_progress';
  user: RegisteredUserSnapshot;
  signedAtMs: number;
}

export interface SignedOwnerDirectoryBackupPayload {
  v: 1;
  kind: 'owner_directory';
  users: RegisteredUserSnapshot[];
  siteConfig?: SiteConfig;
  promoCodes?: Array<PromoCodeDoc | StoredPromoCode>;
  taxTreasury?: TaxTreasuryState;
  signedAtMs: number;
}

const USER_BACKUP_PREFIX = 'ps99ub1.';
const OWNER_BACKUP_PREFIX = 'ps99ob1.';

export function createSignedUserBackupToken(user: RegisteredUserSnapshot): string {
  const payload: SignedUserBackupPayload = {
    v: 1,
    kind: 'user_progress',
    user,
    signedAtMs: Date.now(),
  };
  return signBackupPayload(payload, USER_BACKUP_PREFIX);
}

export function verifySignedUserBackupToken(token: unknown): SignedUserBackupPayload | null {
  const parsed = verifyBackupPayload<SignedUserBackupPayload>(token, USER_BACKUP_PREFIX);
  if (!parsed || parsed.v !== 1 || parsed.kind !== 'user_progress' || !parsed.user?.uid) {
    return null;
  }
  return parsed;
}

export function createSignedOwnerDirectoryBackupToken(input: {
  users: RegisteredUserSnapshot[];
  siteConfig?: SiteConfig;
  promoCodes?: Array<PromoCodeDoc | StoredPromoCode>;
  taxTreasury?: TaxTreasuryState;
}): string {
  const payload: SignedOwnerDirectoryBackupPayload = {
    v: 1,
    kind: 'owner_directory',
    users: input.users.slice(0, 400),
    siteConfig: input.siteConfig,
    promoCodes: input.promoCodes?.slice(0, 100),
    taxTreasury: input.taxTreasury,
    signedAtMs: Date.now(),
  };
  return signBackupPayload(payload, OWNER_BACKUP_PREFIX);
}

export function verifySignedOwnerDirectoryBackupToken(
  token: unknown
): SignedOwnerDirectoryBackupPayload | null {
  const parsed = verifyBackupPayload<SignedOwnerDirectoryBackupPayload>(
    token,
    OWNER_BACKUP_PREFIX
  );
  if (!parsed || parsed.v !== 1 || parsed.kind !== 'owner_directory' || !Array.isArray(parsed.users)) {
    return null;
  }
  return parsed;
}
