import type { PetItem, SiteConfig } from '../types';

export const OWNER_USERNAME = 'littlechimp_og';
export const OWNER_EMAIL = 'nadirgamer119@gmail.com';
export const OWNER_EMAILS = ['nadirgamer119@gmail.com', 'nadireditor85@gmail.com'] as const;
export const DISCORD_INVITE_URL = 'https://discord.gg/8MktVrUhY';

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  holderRobloxUsername: OWNER_USERNAME,
  tradeServerUrl: '',
  queueOpen: true,
  showHolidayLights: false,
};

export function isOwnerUser(
  username?: string | null,
  email?: string | null,
  rank?: string | null,
  isVerified?: boolean,
  uid?: string | null
): boolean {
  if (email && OWNER_EMAILS.includes(email.trim().toLowerCase() as (typeof OWNER_EMAILS)[number])) {
    return true;
  }
  if (rank === 'Owner') return true;
  if (
    username &&
    username.trim().toLowerCase() === OWNER_USERNAME &&
    (Boolean(isVerified) || Boolean(uid && uid.startsWith('roblox_')))
  ) {
    return true;
  }
  return false;
}

export function formatGems(value: number, showSign = false): string {
  const safeVal = Number.isFinite(value) ? value : 0;
  const sign = safeVal < 0 ? '-' : showSign && safeVal > 0 ? '+' : '';
  const abs = Math.abs(safeVal);
  if (abs >= 1_000_000_000_000) {
    const formatted = (abs / 1_000_000_000_000).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
    return `${sign}${formatted}T`;
  }
  if (abs >= 1_000_000_000) {
    const formatted = (abs / 1_000_000_000).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
    return `${sign}${formatted}B`;
  }
  if (abs >= 1_000_000) {
    const formatted = (abs / 1_000_000).toFixed(1).replace(/\.0$/, '');
    return `${sign}${formatted}M`;
  }
  if (abs >= 1_000) {
    const formatted = (abs / 1_000).toFixed(1).replace(/\.0$/, '');
    return `${sign}${formatted}K`;
  }
  return `${sign}${Math.round(abs).toLocaleString()}`;
}

export function sanitizePetForFirestore(pet: PetItem): PetItem {
  const clean: PetItem = {
    id: String(pet.id),
    name: String(pet.name),
    rarity: pet.rarity === 'Titanic' ? 'Titanic' : pet.rarity === 'Exclusive' ? 'Exclusive' : 'Huge',
    value: Math.max(0, Math.round(Number(pet.value) || 0)),
    accentColor: pet.accentColor || '#38bdf8',
  };
  if (pet.imageUrl && typeof pet.imageUrl === 'string') {
    clean.imageUrl = pet.imageUrl;
  }
  return clean;
}
