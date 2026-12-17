import { isOwnerUser } from '../data/mockData';
import type { PetItem, UserPermissions, UserProfile, UserRole } from '../types';

export const USER_ROLES: UserRole[] = [
  'Player',
  'VIP',
  'Helper',
  'Moderator',
  'Admin',
  'Owner',
];

export const PERMISSION_KEYS: Array<{ key: keyof UserPermissions; label: string }> = [
  { key: 'canMute', label: 'Mute Chat' },
  { key: 'canWarn', label: 'Warn Players' },
  { key: 'canBan', label: 'Ban Players' },
  { key: 'canManageInventory', label: 'Add/Remove Items & Gems' },
  { key: 'canManageTrades', label: 'Manage Trade Queue' },
  { key: 'canManageRoles', label: 'Edit Roles & Perms' },
  { key: 'canAccessOwnerPanel', label: 'Staff Panel Access' },
];

export function normalizeUserRole(raw: unknown): UserRole {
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

export function getRoleDefaultPermissions(role: UserRole): UserPermissions {
  switch (role) {
    case 'Owner':
      return {
        canMute: true,
        canWarn: true,
        canBan: true,
        canManageInventory: true,
        canManageTrades: true,
        canManageRoles: true,
        canAccessOwnerPanel: true,
      };
    case 'Admin':
      return {
        canMute: true,
        canWarn: true,
        canBan: true,
        canManageInventory: true,
        canManageTrades: true,
        canManageRoles: true,
        canAccessOwnerPanel: true,
      };
    case 'Moderator':
      return {
        canMute: true,
        canWarn: true,
        canBan: true,
        canManageInventory: false,
        canManageTrades: false,
        canManageRoles: false,
        canAccessOwnerPanel: true,
      };
    case 'Helper':
      return {
        canMute: true,
        canWarn: true,
        canBan: false,
        canManageInventory: false,
        canManageTrades: false,
        canManageRoles: false,
        canAccessOwnerPanel: true,
      };
    default:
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
}

export function getEffectiveRole(
  user?: Pick<UserProfile, 'uid' | 'rank' | 'role' | 'robloxUsername' | 'isVerified'> | null,
  email?: string | null
): UserRole {
  if (!user) return 'Player';
  if (isOwnerUser(user.robloxUsername, email, user.rank, user.isVerified, user.uid)) {
    return 'Owner';
  }
  if (user.role) return normalizeUserRole(user.role);
  return normalizeUserRole(user.rank);
}

export function hasStaffCapability(
  user: Pick<UserProfile, 'uid' | 'rank' | 'role' | 'permissions' | 'robloxUsername' | 'isVerified'> | null | undefined,
  cap: keyof UserPermissions,
  email?: string | null
): boolean {
  if (!user) return false;
  if (isOwnerUser(user.robloxUsername, email, user.rank, user.isVerified, user.uid)) {
    return true;
  }
  const role = getEffectiveRole(user, email);
  if (role === 'Owner') return true;
  const defaults = getRoleDefaultPermissions(role);
  if (user.permissions && typeof user.permissions[cap] === 'boolean') {
    return Boolean(user.permissions[cap]);
  }
  return Boolean(defaults[cap]);
}

export function canOpenStaffPanel(
  user: Pick<UserProfile, 'uid' | 'rank' | 'role' | 'permissions' | 'robloxUsername' | 'isVerified'> | null | undefined,
  email?: string | null
): boolean {
  if (!user) return false;
  if (isOwnerUser(user.robloxUsername, email, user.rank, user.isVerified, user.uid)) {
    return true;
  }
  return PERMISSION_KEYS.some(({ key }) => hasStaffCapability(user, key, email));
}

export function isUserActivelyMuted(
  user: Pick<UserProfile, 'isMuted' | 'mutedUntilMs'> | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!user?.isMuted) return false;
  if (!user.mutedUntilMs || user.mutedUntilMs === 0) return true;
  return user.mutedUntilMs > nowMs;
}

export function formatMuteRemaining(mutedUntilMs?: number, nowMs = Date.now()): string {
  if (!mutedUntilMs || mutedUntilMs <= 0) return 'Permanent mute';
  const diffSec = Math.max(0, Math.floor((mutedUntilMs - nowMs) / 1000));
  if (diffSec <= 0) return 'Expired';
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  if (hrs > 0) return `${hrs}h ${mins}m left`;
  if (mins > 0) return `${mins}m ${secs}s left`;
  return `${secs}s left`;
}

export function removePetFromInventory(inventory: PetItem[], petId: string): PetItem[] {
  return inventory.filter((p) => p.id !== petId);
}

export function addPetToInventory(inventory: PetItem[], pet: PetItem): PetItem[] {
  return [pet, ...inventory].slice(0, 100);
}
