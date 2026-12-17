import crypto from 'node:crypto';

const CIPHER_PREFIX = 'encv1:';

function deriveVaultKey(): Buffer {
  const rawSecret =
    process.env['OAUTH_STATE_SECRET'] ||
    process.env['DISCORD_CLIENT_SECRET'] ||
    process.env['DISCORD_BOT_TOKEN'] ||
    'ps99flip-local-dev-vault-key';
  return crypto
    .createHash('sha256')
    .update(`99flip:member-vault:v1:${rawSecret.trim()}`)
    .digest();
}

export function encryptVaultSecret(plaintext: string): string {
  if (!plaintext) return '';
  const key = deriveVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${CIPHER_PREFIX}${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptVaultSecret(payload: string | undefined | null): string | null {
  if (!payload || typeof payload !== 'string') return null;
  if (!payload.startsWith(CIPHER_PREFIX)) return null;
  try {
    const rest = payload.slice(CIPHER_PREFIX.length);
    const parts = rest.split('.');
    if (parts.length !== 3) return null;
    const iv = Buffer.from(parts[0], 'base64url');
    const tag = Buffer.from(parts[1], 'base64url');
    const data = Buffer.from(parts[2], 'base64url');
    if (iv.length !== 12 || tag.length !== 16) return null;
    const key = deriveVaultKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}
