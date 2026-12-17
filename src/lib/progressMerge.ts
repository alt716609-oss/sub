import type { PetItem } from '../types';

export interface ServerSavedProfile {
  discordId?: string;
  discordUsername?: string;
  discordAvatarUrl?: string;
  guildJoined?: boolean;
  firebaseUid?: string;
  mergedIntoFirebaseUid?: string;
  robloxId?: number;
  robloxUsername?: string;
  displayName?: string;
  avatarUrl?: string;
  gems?: number;
  inventory?: PetItem[];
  totalWagered?: number;
  netProfit?: number;
  biggestWin?: number;
  played?: number;
  won?: number;
  lost?: number;
  isVerified?: boolean;
  verificationMethod?: string;
}

export interface FirestoreUserSnapshot {
  uid: string;
  robloxId?: number;
  robloxUsername?: string;
  displayName?: string;
  avatarUrl?: string;
  gems?: number;
  inventory?: PetItem[];
  totalWagered?: number;
  netProfit?: number;
  biggestWin?: number;
  played?: number;
  won?: number;
  lost?: number;
  isVerified?: boolean;
  verificationMethod?: string;
  discordId?: string;
  discordUsername?: string;
  discordAvatarUrl?: string;
  discordGuildJoined?: boolean;
}

export interface MergedFirestorePatch {
  patch: Record<string, unknown>;
  mergedBalances: boolean;
}

export function computeMergedFirestorePatch(
  fbUid: string,
  existing: FirestoreUserSnapshot | null,
  serverProfile: ServerSavedProfile | null | undefined
): MergedFirestorePatch | null {
  if (!serverProfile || !fbUid) return null;

  const patch: Record<string, unknown> = {};
  const alreadyMerged = serverProfile.mergedIntoFirebaseUid === fbUid;

  const existingGems = Math.max(0, Math.round(Number(existing?.gems) || 0));
  const serverGems = Math.max(0, Math.round(Number(serverProfile.gems) || 0));
  const existingInv = Array.isArray(existing?.inventory) ? existing.inventory : [];
  const serverInv = Array.isArray(serverProfile.inventory) ? serverProfile.inventory : [];
  const existingWagered = Math.max(0, Math.round(Number(existing?.totalWagered) || 0));
  const serverWagered = Math.max(0, Math.round(Number(serverProfile.totalWagered) || 0));
  const existingPlayed = Math.max(0, Math.round(Number(existing?.played) || 0));
  const serverPlayed = Math.max(0, Math.round(Number(serverProfile.played) || 0));

  const serverHasProgress =
    serverGems > 0 || serverInv.length > 0 || serverWagered > 0 || serverPlayed > 0;

  let mergedBalances = false;

  if (!alreadyMerged && serverHasProgress) {
    if (serverGems > 0) {
      patch.gems = existingGems + serverGems;
      mergedBalances = true;
    }

    if (serverInv.length > 0) {
      const seenIds = new Set(existingInv.map((p) => p.id));
      const newPets = serverInv.filter((p) => p && p.id && !seenIds.has(p.id));
      if (newPets.length > 0) {
        patch.inventory = [...existingInv, ...newPets].slice(0, 100);
        mergedBalances = true;
      }
    }

    if (serverWagered > 0) {
      patch.totalWagered = existingWagered + serverWagered;
      mergedBalances = true;
    }
    if (serverPlayed > 0) {
      patch.played = existingPlayed + serverPlayed;
      patch.won = Math.max(0, Math.round(Number(existing?.won) || 0)) + Math.max(0, Math.round(Number(serverProfile.won) || 0));
      patch.lost = Math.max(0, Math.round(Number(existing?.lost) || 0)) + Math.max(0, Math.round(Number(serverProfile.lost) || 0));
      patch.netProfit = Math.round(Number(existing?.netProfit) || 0) + Math.round(Number(serverProfile.netProfit) || 0);
      patch.biggestWin = Math.max(
        Math.max(0, Math.round(Number(existing?.biggestWin) || 0)),
        Math.max(0, Math.round(Number(serverProfile.biggestWin) || 0))
      );
      mergedBalances = true;
    }
  }

  // Always preserve verified identity & account links if Firestore doesn't have them yet
  const existingRobloxId = Number(existing?.robloxId) || 0;
  const serverRobloxId = Number(serverProfile.robloxId) || 0;
  if (existingRobloxId <= 0 && serverRobloxId > 0) {
    patch.robloxId = Math.round(serverRobloxId);
    if (serverProfile.robloxUsername) {
      patch.robloxUsername = String(serverProfile.robloxUsername).slice(0, 32);
    }
    if (serverProfile.displayName) {
      patch.displayName = String(serverProfile.displayName).slice(0, 48);
    }
    if (serverProfile.avatarUrl) {
      patch.avatarUrl = String(serverProfile.avatarUrl).slice(0, 512);
    }
  }

  if (!existing?.isVerified && serverProfile.isVerified) {
    patch.isVerified = true;
    if (serverProfile.verificationMethod) {
      patch.verificationMethod = String(serverProfile.verificationMethod).slice(0, 64);
    }
  }

  if (!existing?.discordId && serverProfile.discordId) {
    patch.discordId = String(serverProfile.discordId).slice(0, 32);
    if (serverProfile.discordUsername) {
      patch.discordUsername = String(serverProfile.discordUsername).slice(0, 64);
    }
    if (serverProfile.discordAvatarUrl) {
      patch.discordAvatarUrl = String(serverProfile.discordAvatarUrl).slice(0, 512);
    }
    if (typeof serverProfile.guildJoined === 'boolean') {
      patch.discordGuildJoined = serverProfile.guildJoined;
    }
  }

  if (Object.keys(patch).length === 0) {
    return null;
  }

  return { patch, mergedBalances };
}
