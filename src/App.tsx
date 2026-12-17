import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActivePage,
  ChatMessage,
  CoinSide,
  CoinflipGame,
  DiceColor,
  DiceDuelMode,
  DiceRoom,
  JackpotRound,
  LeaderboardEntry,
  NotificationItem,
  OnlinePresenceSummary,
  PetItem,
  RainPoolState,
  SiteConfig,
  StorageDiagnostics,
  TaxTreasuryState,
  TradeRequest,
  TransactionRecord,
  UserPermissions,
  UserProfile,
  UserRole,
  UserWarning,
} from './types';
import {
  DEFAULT_SITE_CONFIG,
  OWNER_USERNAME,
  formatGems,
  isOwnerUser,
  sanitizePetForFirestore,
} from './data/mockData';
import {
  buildDiscordHeaders,
  claimPendingDiscordHashSession,
  clearDiscordSessionToken,
  fetchDiscordAuthStatus,
  retryDiscordGuildJoin,
  startDiscordOAuthPopup,
  type DiscordSessionPayload,
} from './lib/discordOAuth';
import {
  buildRobloxHeaders,
  clearRobloxSessionToken,
  fetchRobloxAuthStatus,
  logoutRobloxSession,
  type RobloxSessionPayload,
} from './lib/robloxAuth';
import { computeLevelProgress } from './lib/arenaMath';
import {
  connectPresenceStream,
  getOrCreatePresenceClientId,
  getPresenceTabId,
  getSavedOwnerDirectoryBackup,
  getSavedUserBackupToken,
  saveSignedOwnerDirectoryBackup,
  saveSignedUserBackupToken,
  sendPresenceHeartbeat,
  sendPresenceLeaveBeacon,
} from './lib/presenceClient';
import {
  canOpenStaffPanel,
  hasStaffCapability,
  isUserActivelyMuted,
  normalizeUserRole,
} from './lib/staffUtils';
import {
  filterCoinflipsForViewer,
  filterJackpotForViewer,
  filterRoomsForViewer,
  isBotMatch,
} from './lib/testBot';
import { isSfxMuted, playClick, playGemGrant, playSuccessChime, setSfxMuted } from './lib/soundFx';
import { AmbientBackdrop } from './components/AmbientBackdrop';
import { CelebrationBurst } from './components/CelebrationBurst';
import { Navbar } from './components/Navbar';
import { NAV_ITEMS } from './components/LeftSidebar';
import { LiveChatSidebar } from './components/LiveChatSidebar';
import { HomeView } from './components/HomeView';
import { DiceDuelsView } from './components/DiceDuelsView';
import { CoinflipView } from './components/CoinflipView';
import { JackpotView } from './components/JackpotView';
import {
  FairnessView,
  ProfileFullView,
  RewardsView,
  WagerRaceView,
} from './components/OtherViews';
import { OwnerPanelView, type TestBotPostPayload } from './components/OwnerPanelView';
import { WalletModal } from './components/modals/WalletModal';
import { DepositModal } from './components/modals/DepositModal';
import { WithdrawModal } from './components/modals/WithdrawModal';
import { ProfileModal } from './components/modals/ProfileModal';
import { DiceMatchModal } from './components/modals/DiceMatchModal';
import { CoinflipMatchModal } from './components/modals/CoinflipMatchModal';
import { PvPWagerModal } from './components/modals/PvPWagerModal';
import { AuthModal } from './components/modals/AuthModal';
import {
  ChatRulesModal,
  DiscordModal,
  SettingsModal,
  TransactionHistoryModal,
} from './components/modals/UtilityModals';
import { TipModal, type TipSendPayload, type TipSendResult } from './components/modals/TipModal';

function mapRawPermissions(raw: unknown): UserPermissions | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const mapped: UserPermissions = {};
  if (typeof r.canMute === 'boolean') mapped.canMute = r.canMute;
  if (typeof r.canWarn === 'boolean') mapped.canWarn = r.canWarn;
  if (typeof r.canBan === 'boolean') mapped.canBan = r.canBan;
  if (typeof r.canManageInventory === 'boolean') mapped.canManageInventory = r.canManageInventory;
  if (typeof r.canManageTrades === 'boolean') mapped.canManageTrades = r.canManageTrades;
  if (typeof r.canManageRoles === 'boolean') mapped.canManageRoles = r.canManageRoles;
  if (typeof r.canAccessOwnerPanel === 'boolean') mapped.canAccessOwnerPanel = r.canAccessOwnerPanel;
  return mapped;
}

function mapRawWarnings(raw: unknown): UserWarning[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .filter((w): w is Record<string, unknown> => Boolean(w && typeof w === 'object'))
    .map((w) => ({
      id: String(w.id || `warn-${Date.now()}`),
      reason: String(w.reason || ''),
      issuedBy: String(w.issuedBy || 'Staff'),
      issuedAtMs: Number(w.issuedAtMs || w.createdAtMs || Date.now()),
      sentToDiscord: Boolean(w.sentToDiscord),
      discordDeliveryNote:
        typeof w.discordDeliveryNote === 'string'
          ? w.discordDeliveryNote
          : typeof w.discordDmError === 'string'
            ? w.discordDmError
            : undefined,
    }));
}

function mapUserDocToProfile(
  uid: string,
  d: Record<string, unknown>,
  defaultProvider: 'discord' | 'roblox' = 'discord'
): UserProfile {
  const roleVal = d.role || d.rank;
  const normalizedRole = normalizeUserRole(roleVal);
  const canonicalUid =
    typeof d.canonicalUid === 'string' && d.canonicalUid ? d.canonicalUid : uid;
  const totalWagered = Math.max(0, Math.round(Number(d.totalWagered) || 0));
  const levelProgress = computeLevelProgress(totalWagered);
  return {
    uid: canonicalUid,
    authProvider:
      d.authProvider === 'discord'
        ? 'discord'
        : d.authProvider === 'roblox'
          ? 'roblox'
          : canonicalUid.startsWith('roblox_')
            ? 'roblox'
            : defaultProvider,
    id: Number(d.robloxId || 0),
    robloxId: Number(d.robloxId || 0),
    username: String(d.robloxUsername || d.username || 'Player'),
    robloxUsername: String(d.robloxUsername || d.username || 'Player'),
    displayName: String(d.displayName || d.robloxUsername || d.username || 'Player'),
    level: levelProgress.level,
    xpPercent: levelProgress.xpPercent,
    rank: normalizedRole,
    role: normalizedRole,
    permissions: mapRawPermissions(d.permissions),
    avatarUrl: String(d.avatarUrl || ''),
    gems: Math.max(0, Math.round(Number(d.gems) || 0)),
    inventory: Array.isArray(d.inventory) ? (d.inventory as PetItem[]) : [],
    totalWagered,
    netProfit: Math.round(Number(d.netProfit) || 0),
    biggestWin: Math.max(0, Math.round(Number(d.biggestWin) || 0)),
    played: Math.max(0, Math.round(Number(d.played) || 0)),
    won: Math.max(0, Math.round(Number(d.won) || 0)),
    lost: Math.max(0, Math.round(Number(d.lost) || 0)),
    isVerified: Boolean(d.isVerified),
    verificationMethod: typeof d.verificationMethod === 'string' ? d.verificationMethod : undefined,
    discordId: typeof d.discordId === 'string' && d.discordId ? d.discordId : undefined,
    discordUsername:
      typeof d.discordUsername === 'string' && d.discordUsername ? d.discordUsername : undefined,
    discordAvatarUrl:
      typeof d.discordAvatarUrl === 'string' && d.discordAvatarUrl ? d.discordAvatarUrl : undefined,
    discordGuildJoined:
      typeof d.discordGuildJoined === 'boolean'
        ? d.discordGuildJoined
        : typeof d.guildJoined === 'boolean'
          ? d.guildJoined
          : undefined,
    isMuted: Boolean(d.isMuted),
    mutedUntilMs: Number(d.mutedUntilMs || 0),
    muteReason: typeof d.muteReason === 'string' && d.muteReason ? d.muteReason : undefined,
    isBanned: Boolean(d.isBanned),
    banReason: typeof d.banReason === 'string' && d.banReason ? d.banReason : undefined,
    warnings: mapRawWarnings(d.warnings),
  };
}

function mapServerTrades(
  rawTrades: unknown,
  fallbackUid: string,
  fallbackUsername: string,
  fallbackRobloxId: number
): TradeRequest[] {
  if (!Array.isArray(rawTrades)) return [];
  return rawTrades.map((t: any) => ({
    id: String(t.id),
    uid: String(t.uid || t.firebaseUid || fallbackUid),
    robloxId: Number(t.robloxId || fallbackRobloxId || 0),
    robloxUsername: String(t.robloxUsername || fallbackUsername || 'Player'),
    type: t.type,
    note: typeof t.note === 'string' ? t.note : undefined,
    items: Array.isArray(t.items) ? t.items : [],
    gemAmount: Math.max(0, Math.round(Number(t.gemAmount) || 0)),
    status: t.status || 'pending',
    handledBy: typeof t.handledBy === 'string' ? t.handledBy : undefined,
    handledVia: t.handledVia === 'discord' ? 'discord' : t.handledVia === 'onsite' ? 'onsite' : undefined,
    discordId: typeof t.discordId === 'string' ? t.discordId : undefined,
    discordUsername: typeof t.discordUsername === 'string' ? t.discordUsername : undefined,
    ticketChannelId: typeof t.ticketChannelId === 'string' ? t.ticketChannelId : undefined,
    ticketUrl: typeof t.ticketUrl === 'string' ? t.ticketUrl : undefined,
    createdAtText: t.createdAtMs
      ? new Date(Number(t.createdAtMs)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : 'Just now',
  }));
}

function mapServerTransactions(rawTx: unknown, uid: string): TransactionRecord[] {
  if (!Array.isArray(rawTx)) return [];
  return rawTx.map((tx: any) => ({
    id: String(tx.id),
    uid,
    type: tx.type || 'deposit',
    description: String(tx.description || ''),
    amount: Math.round(Number(tx.amount) || 0),
    status: tx.status === 'Pending' ? 'Pending' : 'Confirmed',
    timestamp: tx.createdAtMs
      ? new Date(Number(tx.createdAtMs)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : 'Just now',
  }));
}

type WagerModalState =
  | null
  | { mode: 'create-duel'; duelMode?: DiceDuelMode }
  | { mode: 'join-duel'; room: DiceRoom; forceWin?: boolean }
  | { mode: 'create-coinflip' }
  | { mode: 'join-coinflip'; game: CoinflipGame; forceWin?: boolean }
  | { mode: 'join-jackpot'; forceWin?: boolean };

const DEFAULT_TAX_TREASURY: TaxTreasuryState = {
  gems: 0,
  pets: [],
  totalTaxGemsCollected: 0,
  totalTaxPetsCollected: 0,
  giveawaysCount: 0,
  eventsCreated: 0,
  history: [],
};

export default function App() {
  const [activePage, setActivePage] = useState<ActivePage>('home');
  const [diceModeFilter, setDiceModeFilter] = useState<'all' | DiceDuelMode>('all');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [avatars, setAvatars] = useState<Record<number, string>>({});
  const [liveRapPets, setLiveRapPets] = useState<PetItem[]>([]);
  const [rapSource, setRapSource] = useState<'biggames' | 'fallback'>('fallback');
  const [selectedPetIds, setSelectedPetIds] = useState<string[]>([]);

  const [rooms, setRooms] = useState<DiceRoom[]>([]);
  const [coinflips, setCoinflips] = useState<CoinflipGame[]>([]);
  const [jackpots, setJackpots] = useState<JackpotRound[]>([]);
  const [serverChatMessages, setServerChatMessages] = useState<ChatMessage[]>([]);
  const [rainPool, setRainPool] = useState<RainPoolState>({
    active: false,
    startedBy: null,
    potGems: 0,
    endsAtMs: 0,
    participantsCount: 0,
    joined: false,
  });
  const [joiningRain, setJoiningRain] = useState(false);
  const [userTrades, setUserTrades] = useState<TradeRequest[]>([]);
  const [serverDirectoryUsers, setServerDirectoryUsers] = useState<UserProfile[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  // Layout & Modals State
  const [chatOpen, setChatOpen] = useState(true);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [walletOpen, setWalletOpen] = useState(false);
  const [depositOpen, setDepositOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [inspectedProfile, setInspectedProfile] = useState<UserProfile | null>(null);
  const [profilePageTarget, setProfilePageTarget] = useState<UserProfile | null>(null);
  const [activeMatchRoomId, setActiveMatchRoomId] = useState<string | null>(null);
  const [activeCoinflipId, setActiveCoinflipId] = useState<string | null>(null);
  const [wagerModal, setWagerModal] = useState<WagerModalState>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [transactionsOpen, setTransactionsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [discordOpen, setDiscordOpen] = useState(false);
  const [tipOpen, setTipOpen] = useState(false);
  const [tipRecipient, setTipRecipient] = useState<{ uid?: string; username?: string } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [discordSession, setDiscordSession] = useState<DiscordSessionPayload | null>(null);
  const [robloxSession, setRobloxSession] = useState<RobloxSessionPayload | null>(null);
  const [discordTickets, setDiscordTickets] = useState<TradeRequest[]>([]);
  const [celebrationTrigger, setCelebrationTrigger] = useState(0);
  const [sfxMuted, setSfxMutedState] = useState<boolean>(() => isSfxMuted());
  const [taxTreasury, setTaxTreasury] = useState<TaxTreasuryState>(DEFAULT_TAX_TREASURY);
  const [onlinePresence, setOnlinePresence] = useState<OnlinePresenceSummary>({
    onlineCount: 1,
    signedInCount: 0,
    guestCount: 1,
    onlinePlayers: [],
    updatedAtMs: 0,
  });
  const [onlineUids, setOnlineUids] = useState<string[]>([]);
  const [storageDiagnostics, setStorageDiagnostics] = useState<StorageDiagnostics | null>(null);

  const autoLinkAttemptedRef = useRef<string | null>(null);
  const restoredUserUidsRef = useRef<Set<string>>(new Set());
  const restoredOwnerDirRef = useRef<boolean>(false);

  const triggerCelebration = () => setCelebrationTrigger((c) => c + 1);
  const handleToggleSfx = () => setSfxMutedState(setSfxMuted(!sfxMuted));

  const isOwner = useMemo(
    () =>
      isOwnerUser(
        user?.robloxUsername,
        null,
        user?.rank,
        user?.isVerified,
        user?.uid
      ),
    [user?.robloxUsername, user?.rank, user?.isVerified, user?.uid]
  );

  const canForceWin = useMemo(
    () =>
      Boolean(
        user &&
          isOwner &&
          user.robloxUsername?.trim().toLowerCase() === OWNER_USERNAME &&
          (user.robloxId > 0 || user.uid.startsWith('roblox_')) &&
          (user.isVerified || user.uid.startsWith('roblox_'))
      ),
    [user, isOwner]
  );

  const canAccessPanel = useMemo(
    () => canOpenStaffPanel(user, null),
    [user]
  );

  const canSubscribeTrades = useMemo(
    () => isOwner || hasStaffCapability(user, 'canManageTrades', null),
    [isOwner, user]
  );

  const mergedDirectoryUsers = useMemo(() => {
    const map = new Map<string, UserProfile>();
    for (const su of serverDirectoryUsers) {
      map.set(su.uid, su);
    }
    if (user) {
      map.set(user.uid, user);
    }
    return Array.from(map.values());
  }, [serverDirectoryUsers, user]);

  const buildAuthHeaders = async (
    extra: Record<string, string> = {}
  ): Promise<Record<string, string>> => buildRobloxHeaders(buildDiscordHeaders(extra));

  const inventory = user?.inventory || [];
  const petRapTotal = useMemo(
    () => inventory.reduce((sum, pet) => sum + (Number(pet.value) || 0), 0),
    [inventory]
  );

  const activeMatchRoom = useMemo(
    () => rooms.find((r) => r.id === activeMatchRoomId) || null,
    [rooms, activeMatchRoomId]
  );

  const activeCoinflip = useMemo(
    () => coinflips.find((g) => g.id === activeCoinflipId) || null,
    [coinflips, activeCoinflipId]
  );

  const activeJackpot = useMemo(
    () => jackpots.find((j) => j.status === 'waiting') || null,
    [jackpots]
  );

  const recentJackpots = useMemo(
    () => jackpots.filter((j) => j.status === 'completed'),
    [jackpots]
  );

  const completedRooms = useMemo(
    () => rooms.filter((r) => r.status === 'completed'),
    [rooms]
  );

  const visibleRooms = useMemo(
    () => filterRoomsForViewer(rooms, isOwner),
    [rooms, isOwner]
  );

  const visibleCoinflips = useMemo(
    () => filterCoinflipsForViewer(coinflips, isOwner),
    [coinflips, isOwner]
  );

  const visibleCompletedRooms = useMemo(
    () => filterRoomsForViewer(completedRooms, isOwner),
    [completedRooms, isOwner]
  );

  const visibleActiveJackpot = useMemo(
    () => filterJackpotForViewer(activeJackpot, isOwner),
    [activeJackpot, isOwner]
  );

  const notify = (title: string, detail: string) => {
    setNotifications((prev) => [
      {
        id: `notif-${Date.now()}`,
        title,
        detail,
        time: 'Just now',
        read: false,
      },
      ...prev.slice(0, 19),
    ]);
    setToastMsg(`${title}: ${detail}`);
    setTimeout(() => {
      setToastMsg((curr) => (curr === `${title}: ${detail}` ? null : curr));
    }, 4000);
  };

  // Enrich pet RAP & images locally without writing to third-party DBs
  const enrichPetsWithRap = useCallback(
    (pets: PetItem[]): PetItem[] => {
      if (liveRapPets.length === 0 || pets.length === 0) return pets;
      const byName = new Map(liveRapPets.map((p) => [p.name.toLowerCase(), p]));
      return pets.map((item) => {
        const liveMatch = byName.get(item.name.toLowerCase());
        if (!liveMatch) return item;
        return {
          ...item,
          value: liveMatch.value || item.value,
          imageUrl: liveMatch.imageUrl || item.imageUrl,
        };
      });
    },
    [liveRapPets]
  );

  const computeProfileProgressScore = (profile: UserProfile): number =>
    Math.max(0, profile.gems) +
    Math.max(0, profile.totalWagered) +
    Math.max(0, profile.played) * 100 +
    profile.inventory.length * 1000;

  const syncStoredUserIntoState = useCallback(
    (updatedRaw: unknown) => {
      if (!updatedRaw || typeof updatedRaw !== 'object') return;
      const rec = updatedRaw as Record<string, unknown>;
      const mapped = mapUserDocToProfile(
        String(rec.canonicalUid || rec.uid || ''),
        rec,
        discordSession?.connected ? 'discord' : 'roblox'
      );
      if (!mapped.uid) return;
      mapped.inventory = enrichPetsWithRap(mapped.inventory);
      setServerDirectoryUsers((prev) => {
        const idx = prev.findIndex((u) => u.uid === mapped.uid);
        if (idx === -1) return [mapped, ...prev];
        const next = [...prev];
        next[idx] = mapped;
        return next;
      });
      setUser((prev) => {
        if (!prev || prev.uid !== mapped.uid) return prev;
        return {
          ...prev,
          ...mapped,
          discordGuildJoined: prev.discordGuildJoined ?? mapped.discordGuildJoined,
        };
      });
    },
    [discordSession?.connected, enrichPetsWithRap]
  );

  const maybePersistAndRecoverUserBackup = useCallback(
    (mappedUser: UserProfile, backupToken?: string, profileWasMissing?: boolean) => {
      const score = computeProfileProgressScore(mappedUser);
      if (backupToken) {
        saveSignedUserBackupToken(mappedUser.uid, backupToken, score);
      }
      const looksWiped =
        (Boolean(profileWasMissing) || score <= 0) &&
        mappedUser.gems === 0 &&
        mappedUser.totalWagered === 0 &&
        mappedUser.played === 0 &&
        mappedUser.inventory.length === 0;
      if (!looksWiped || restoredUserUidsRef.current.has(mappedUser.uid)) {
        return;
      }
      const savedBackup = getSavedUserBackupToken(mappedUser.uid);
      if (!savedBackup || savedBackup.score <= 0) {
        return;
      }
      restoredUserUidsRef.current.add(mappedUser.uid);
      void fetch('/api/auth/restore-backup', {
        method: 'POST',
        credentials: 'include',
        headers: buildRobloxHeaders(buildDiscordHeaders({ 'Content-Type': 'application/json' })),
        body: JSON.stringify({ backupToken: savedBackup.token }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.restored && data?.user) {
            syncStoredUserIntoState(data.user);
            notify(
              'Progress Restored',
              `Automatically restored your saved Gems, Pets, and Level after the site update!`
            );
          }
        })
        .catch(() => {
          restoredUserUidsRef.current.delete(mappedUser.uid);
        });
    },
    [syncStoredUserIntoState]
  );

  const applyDiscordSessionAsUser = useCallback(
    (session: DiscordSessionPayload) => {
      if (!session.connected || !session.discordUser) return;
      const p = (session.profile || {}) as Record<string, unknown>;
      const dUser = session.discordUser;
      const uid =
        typeof p.canonicalUid === 'string' && p.canonicalUid
          ? p.canonicalUid
          : `discord_${dUser.id}`;
      const mappedUser = mapUserDocToProfile(
        uid,
        {
          ...p,
          robloxUsername: String(p.robloxUsername || dUser.username || 'Player'),
          displayName: String(p.displayName || dUser.globalName || dUser.username || 'Player'),
          avatarUrl: String(p.avatarUrl || dUser.avatarUrl || ''),
          isVerified: p.isVerified ?? true,
          verificationMethod: String(p.verificationMethod || 'Discord Verified'),
          discordId: dUser.id,
          discordUsername: dUser.username,
          discordAvatarUrl: dUser.avatarUrl,
          discordGuildJoined:
            session.guildJoinStatus === 'joined' ||
            session.guildJoinStatus === 'already_member' ||
            Boolean(p.guildJoined),
        },
        'discord'
      );
      mappedUser.inventory = enrichPetsWithRap(mappedUser.inventory);
      setUser(mappedUser);
      setUserTrades(
        mapServerTrades(
          session.trades,
          mappedUser.uid,
          mappedUser.username,
          mappedUser.robloxId
        )
      );
      setTransactions(mapServerTransactions(session.transactions, mappedUser.uid));
      maybePersistAndRecoverUserBackup(mappedUser, session.backupToken, session.profileWasMissing);
    },
    [enrichPetsWithRap, maybePersistAndRecoverUserBackup]
  );

  const applyRobloxSessionAsUser = useCallback(
    (session: RobloxSessionPayload) => {
      if (!session.connected || !session.robloxUser) return;
      const p = (session.profile || {}) as Record<string, unknown>;
      const rUser = session.robloxUser;
      const uid =
        typeof p.canonicalUid === 'string' && p.canonicalUid
          ? p.canonicalUid
          : `roblox_${rUser.id}`;
      const mappedUser = mapUserDocToProfile(
        uid,
        {
          ...p,
          robloxId: Number(p.robloxId || rUser.id),
          robloxUsername: String(p.robloxUsername || rUser.username || 'Player'),
          displayName: String(p.displayName || rUser.displayName || rUser.username || 'Player'),
          avatarUrl: String(p.avatarUrl || rUser.avatarUrl || ''),
          isVerified: p.isVerified ?? true,
          verificationMethod: String(
            p.verificationMethod || rUser.verificationMethod || 'Roblox Bio Verified'
          ),
        },
        'roblox'
      );
      mappedUser.inventory = enrichPetsWithRap(mappedUser.inventory);
      setUser(mappedUser);
      setUserTrades(
        mapServerTrades(session.trades, mappedUser.uid, mappedUser.username, mappedUser.robloxId)
      );
      setTransactions(mapServerTransactions(session.transactions, mappedUser.uid));
      maybePersistAndRecoverUserBackup(mappedUser, session.backupToken, session.profileWasMissing);
    },
    [enrichPetsWithRap, maybePersistAndRecoverUserBackup]
  );

  const refreshArenaState = useCallback(async () => {
    try {
      const res = await fetch('/api/arena/state', {
        credentials: 'include',
        headers: buildRobloxHeaders(
          buildDiscordHeaders({
            'X-Client-Id': getOrCreatePresenceClientId(),
            'X-Tab-Id': getPresenceTabId(),
          })
        ),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data?.rooms)) setRooms(data.rooms);
      if (Array.isArray(data?.coinflips)) setCoinflips(data.coinflips);
      if (Array.isArray(data?.jackpots)) setJackpots(data.jackpots);
      if (Array.isArray(data?.leaderboard)) setLeaderboard(data.leaderboard);
      if (data?.presence && typeof data.presence.onlineCount === 'number') {
        const p = data.presence as OnlinePresenceSummary;
        setOnlinePresence(p);
        if (Array.isArray(p.onlinePlayers)) {
          setOnlineUids(p.onlinePlayers.map((pl) => pl.uid));
        }
      }
      if (data?.siteConfig) {
        setSiteConfig({
          holderRobloxUsername: String(data.siteConfig.holderRobloxUsername || OWNER_USERNAME),
          tradeServerUrl: typeof data.siteConfig.tradeServerUrl === 'string' ? data.siteConfig.tradeServerUrl : '',
          queueOpen: data.siteConfig.queueOpen !== false,
          showHolidayLights: data.siteConfig.showHolidayLights === true,
        });
      }
      if (data?.taxTreasury) {
        setTaxTreasury({
          gems: Math.max(0, Math.round(Number(data.taxTreasury.gems) || 0)),
          pets: Array.isArray(data.taxTreasury.pets) ? data.taxTreasury.pets : [],
          totalTaxGemsCollected: Math.max(
            0,
            Math.round(Number(data.taxTreasury.totalTaxGemsCollected) || 0)
          ),
          totalTaxPetsCollected: Math.max(
            0,
            Math.round(Number(data.taxTreasury.totalTaxPetsCollected) || 0)
          ),
          giveawaysCount: Math.max(0, Math.round(Number(data.taxTreasury.giveawaysCount) || 0)),
          eventsCreated: Math.max(0, Math.round(Number(data.taxTreasury.eventsCreated) || 0)),
          history: Array.isArray(data.taxTreasury.history) ? data.taxTreasury.history : [],
        });
      }
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  const refreshActiveSession = useCallback(async () => {
    try {
      const [latestDiscord, latestRoblox] = await Promise.all([
        fetchDiscordAuthStatus().catch(() => ({ connected: false }) as DiscordSessionPayload),
        fetchRobloxAuthStatus().catch(() => ({ connected: false }) as RobloxSessionPayload),
      ]);
      if (latestDiscord.connected) {
        setDiscordSession(latestDiscord);
        applyDiscordSessionAsUser(latestDiscord);
      }
      if (latestRoblox.connected) {
        setRobloxSession(latestRoblox);
        if (!latestDiscord.connected) {
          applyRobloxSessionAsUser(latestRoblox);
        }
      }
    } catch {
      // Ignore transient refresh errors
    }
  }, [applyDiscordSessionAsUser, applyRobloxSessionAsUser]);

  // Fetch live Big Games PS99 RAP catalog + real PNG images (with automatic retry on transient mobile failure/fallback)
  useEffect(() => {
    let active = true;
    let retryTimer: number | null = null;
    let attempts = 0;

    const loadRapCatalog = () => {
      attempts += 1;
      fetch('/api/ps99/rap')
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
        .then((data) => {
          if (!active) return;
          if (Array.isArray(data?.pets) && data.pets.length > 0) {
            const palette = ['#f43f5e', '#38bdf8', '#a855f7', '#f59e0b', '#10b981'];
            const mapped: PetItem[] = data.pets.map((p: any, idx: number) => ({
              id: String(p.id),
              name: String(p.name),
              rarity: p.rarity === 'Titanic' ? 'Titanic' : p.rarity === 'Exclusive' ? 'Exclusive' : 'Huge',
              value: Math.round(Number(p.value) || 0),
              imageUrl: typeof p.imageUrl === 'string' ? p.imageUrl : undefined,
              accentColor: palette[idx % palette.length],
            }));
            setLiveRapPets(mapped);
            const isBigGames = data.source === 'biggames';
            setRapSource(isBigGames ? 'biggames' : 'fallback');
            if (!isBigGames && attempts < 3) {
              retryTimer = window.setTimeout(loadRapCatalog, 5000);
            }
          } else if (attempts < 3) {
            retryTimer = window.setTimeout(loadRapCatalog, 3500);
          }
        })
        .catch(() => {
          if (active && attempts < 3) {
            retryTimer = window.setTimeout(loadRapCatalog, 3500);
          }
        });
    };

    loadRapCatalog();

    return () => {
      active = false;
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
      }
    };
  }, []);

  // Re-enrich current user inventory when RAP catalog finishes loading
  useEffect(() => {
    if (liveRapPets.length === 0) return;
    setUser((prev) => {
      if (!prev || prev.inventory.length === 0) return prev;
      const enriched = enrichPetsWithRap(prev.inventory);
      return { ...prev, inventory: enriched };
    });
  }, [liveRapPets, enrichPetsWithRap]);

  // Restore Discord & Roblox sessions on mount (including hash claim fallback if popup opener was severed)
  useEffect(() => {
    claimPendingDiscordHashSession()
      .then((claimed) => {
        if (claimed?.connected) {
          setDiscordSession(claimed);
          applyDiscordSessionAsUser(claimed);
          return;
        }
        return fetchDiscordAuthStatus().then((status) => {
          if (status.connected) {
            setDiscordSession(status);
            applyDiscordSessionAsUser(status);
          }
        });
      })
      .catch(() => {});

    fetchRobloxAuthStatus()
      .then((status) => {
        if (status.connected) {
          setRobloxSession(status);
        }
      })
      .catch(() => {});
  }, [applyDiscordSessionAsUser]);

  // Apply Roblox session when active without Discord
  useEffect(() => {
    if (discordSession?.connected || !robloxSession?.connected) return;
    applyRobloxSessionAsUser(robloxSession);
  }, [discordSession?.connected, robloxSession, applyRobloxSessionAsUser]);

  // Auto-link Discord + Roblox if both sessions exist concurrently and aren't linked yet
  useEffect(() => {
    if (!discordSession?.connected || !robloxSession?.connected) return;
    const dId = discordSession.discordUser?.id;
    const rUser = robloxSession.robloxUser;
    if (!dId || !rUser || !rUser.id) return;
    const linkedRobloxId = Number(discordSession.profile?.robloxId || 0);
    if (linkedRobloxId === rUser.id) return;

    const pairKey = `${dId}:${rUser.id}`;
    if (autoLinkAttemptedRef.current === pairKey) return;
    autoLinkAttemptedRef.current = pairKey;

    fetch('/api/discord/link-roblox', {
      method: 'POST',
      credentials: 'include',
      headers: buildRobloxHeaders(buildDiscordHeaders({ 'Content-Type': 'application/json' })),
      body: JSON.stringify({
        robloxId: rUser.id,
        robloxUsername: rUser.username,
        displayName: rUser.displayName,
        avatarUrl: rUser.avatarUrl,
        isVerified: true,
        verificationMethod: rUser.verificationMethod || 'Roblox Bio Verified',
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.ok && data?.profile) {
          const mergedSession: DiscordSessionPayload = {
            ...discordSession,
            profile: data.profile,
            trades: data.trades || discordSession.trades,
            transactions: data.transactions || discordSession.transactions,
          };
          setDiscordSession(mergedSession);
          applyDiscordSessionAsUser(mergedSession);
        }
      })
      .catch(() => {
        autoLinkAttemptedRef.current = null;
      });
  }, [discordSession, robloxSession, applyDiscordSessionAsUser]);

  // Poll active user's unified session profile/trades/transactions (Discord or Roblox)
  useEffect(() => {
    if (!discordSession?.connected && !robloxSession?.connected) return;
    const timer = window.setInterval(() => {
      void refreshActiveSession();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [discordSession?.connected, robloxSession?.connected, refreshActiveSession]);

  // Poll live arena state, leaderboard, site config, chat, and rain pool from server
  useEffect(() => {
    let active = true;

    const loadServerChat = async () => {
      try {
        const res = await fetch('/api/discord/chat', {
          credentials: 'include',
          headers: buildRobloxHeaders(buildDiscordHeaders()),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (active && Array.isArray(data?.messages)) {
          setServerChatMessages(data.messages);
        }
      } catch {
        // Ignore transient chat poll errors
      }
    };

    const loadRainStatus = async () => {
      try {
        const res = await fetch('/api/rain/status', {
          credentials: 'include',
          headers: buildRobloxHeaders(buildDiscordHeaders()),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (active && data && (typeof data.active === 'boolean' || typeof data.potGems === 'number')) {
          setRainPool({
            active: Boolean(data.active),
            startedBy: typeof data.startedBy === 'string' ? data.startedBy : null,
            potGems: Math.max(0, Math.round(Number(data.potGems) || 0)),
            endsAtMs: Math.max(0, Math.round(Number(data.endsAtMs) || 0)),
            participantsCount: Math.max(0, Math.round(Number(data.participantsCount) || 0)),
            joined: Boolean(data.joined),
            lastWinnerUsername:
              typeof data.lastWinnerUsername === 'string' ? data.lastWinnerUsername : null,
            lastPotGems: Math.max(0, Math.round(Number(data.lastPotGems) || 0)),
          });
        }
      } catch {
        // Ignore transient rain poll errors
      }
    };

    void refreshArenaState();
    void loadServerChat();
    void loadRainStatus();

    const arenaTimer = window.setInterval(() => void refreshArenaState(), 3500);
    const chatTimer = window.setInterval(() => void loadServerChat(), 4500);
    const rainTimer = window.setInterval(() => void loadRainStatus(), 10000);
    return () => {
      active = false;
      window.clearInterval(arenaTimer);
      window.clearInterval(chatTimer);
      window.clearInterval(rainTimer);
    };
  }, [discordSession?.connected, robloxSession?.connected, isOwner, refreshArenaState]);

  // Real-time online players presence via SSE stream + heartbeat fallback + clean tab-leave beacon
  useEffect(() => {
    let active = true;
    const applySummary = (summary: OnlinePresenceSummary) => {
      if (!active) return;
      setOnlinePresence(summary);
      if (Array.isArray(summary.onlinePlayers)) {
        setOnlineUids(summary.onlinePlayers.map((pl) => pl.uid));
      }
    };

    const disconnectStream = connectPresenceStream(activePage, applySummary);

    const beat = async () => {
      const headers = buildRobloxHeaders(buildDiscordHeaders());
      const summary = await sendPresenceHeartbeat(activePage, headers);
      if (active && summary) {
        applySummary(summary);
      }
    };

    void beat();
    const timer = window.setInterval(() => {
      void beat();
    }, 20_000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void beat();
      }
    };
    const handleUnload = () => {
      sendPresenceLeaveBeacon(false);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      active = false;
      disconnectStream();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [activePage, user?.uid]);

  const combinedChatMessages = useMemo(() => {
    const lbMap = new Map(leaderboard.map((entry) => [entry.uid, entry]));
    return serverChatMessages
      .map((msg) => {
        const wagered =
          user?.uid === msg.uid
            ? user.totalWagered
            : lbMap.get(msg.uid)?.totalWagered || 0;
        const lvl = computeLevelProgress(wagered).level;
        return {
          ...msg,
          level: Math.max(1, lvl, msg.level || 1),
        };
      })
      .slice(-60);
  }, [serverChatMessages, leaderboard, user?.uid, user?.totalWagered]);

  // Poll Registered Users Directory & Discord tickets for Owner/Staff
  useEffect(() => {
    if (!user || !canAccessPanel) {
      setServerDirectoryUsers([]);
      setDiscordTickets([]);
      return;
    }

    let cancelled = false;
    const fetchDirectoryAndTickets = async () => {
      try {
        const headers = await buildAuthHeaders();
        if (cancelled) return;

        const usersRes = await fetch('/api/owner/users', {
          credentials: 'include',
          headers,
        }).catch(() => null);
        if (usersRes?.ok && !cancelled) {
          const uData = await usersRes.json().catch(() => null);
          if (uData?.storageDiagnostics) {
            setStorageDiagnostics(uData.storageDiagnostics as StorageDiagnostics);
          }
          if (Array.isArray(uData?.onlineUids)) {
            setOnlineUids(uData.onlineUids as string[]);
          }
          if (Array.isArray(uData?.users)) {
            const mappedUsers = uData.users.map((u: Record<string, unknown>) =>
              mapUserDocToProfile(String(u.canonicalUid || u.uid || ''), u, 'discord')
            );
            setServerDirectoryUsers(mappedUsers);

            if (isOwner) {
              if (typeof uData.ownerDirectoryBackupToken === 'string' && uData.ownerDirectoryBackupToken) {
                saveSignedOwnerDirectoryBackup(uData.ownerDirectoryBackupToken, mappedUsers.length);
              }
              // Auto-recover Owner Panel directory if deploy wiped ephemeral storage
              if (mappedUsers.length <= 1 && !restoredOwnerDirRef.current) {
                const savedDir = getSavedOwnerDirectoryBackup();
                if (savedDir && savedDir.usersCount > mappedUsers.length) {
                  restoredOwnerDirRef.current = true;
                  const restoreRes = await fetch('/api/owner/restore-directory-backup', {
                    method: 'POST',
                    credentials: 'include',
                    headers: { ...headers, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ownerDirectoryBackupToken: savedDir.token }),
                  }).catch(() => null);
                  if (restoreRes?.ok && !cancelled) {
                    const rData = await restoreRes.json().catch(() => null);
                    const restoredTotal = Number(rData?.restoredUsersCount ?? rData?.restoredCount ?? 0);
                    if (restoredTotal > 0 && Array.isArray(rData?.users)) {
                      setServerDirectoryUsers(
                        rData.users.map((u: Record<string, unknown>) =>
                          mapUserDocToProfile(String(u.canonicalUid || u.uid || ''), u, 'discord')
                        )
                      );
                      notify(
                        'Owner Directory Restored',
                        `Restored ${restoredTotal} player account(s), gems, and levels after the site update!`
                      );
                    }
                  }
                }
              }
            }
          }
        }

        if (!canSubscribeTrades) return;

        const res = await fetch('/api/discord/admin/tickets', {
          credentials: 'include',
          headers,
        }).catch(() => null);
        if (!res?.ok || cancelled) return;
        const data = await res.json();
        const rawTickets: any[] = Array.isArray(data?.tickets) ? data.tickets : [];
        setDiscordTickets(mapServerTrades(rawTickets, '', '', 0));
      } catch {
        // Ignore transient poll errors
      }
    };

    void fetchDirectoryAndTickets();
    const timer = window.setInterval(() => {
      void fetchDirectoryAndTickets();
    }, 8000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [user?.uid, isOwner, canAccessPanel, canSubscribeTrades, activePage]);

  // Fetch Roblox avatar headshots for visible players
  useEffect(() => {
    const idSet = new Set<number>();
    if (user?.robloxId && user.robloxId > 0) idSet.add(user.robloxId);
    for (const r of rooms) {
      if (r.leftPlayer.userId > 0) idSet.add(r.leftPlayer.userId);
      if (r.rightPlayer && r.rightPlayer.userId > 0) idSet.add(r.rightPlayer.userId);
    }
    for (const c of coinflips) {
      if (c.leftPlayer.userId > 0) idSet.add(c.leftPlayer.userId);
      if (c.rightPlayer && c.rightPlayer.userId > 0) idSet.add(c.rightPlayer.userId);
    }
    for (const j of jackpots) {
      for (const e of j.entries) {
        if (e.userId > 0) idSet.add(e.userId);
      }
    }
    for (const m of serverChatMessages) {
      if (m.userId > 0) idSet.add(m.userId);
    }
    for (const l of leaderboard) {
      if (l.robloxId > 0) idSet.add(l.robloxId);
    }
    const missing = Array.from(idSet).filter((id) => !avatars[id]);
    if (missing.length === 0) return;

    fetch(`/api/roblox/avatars?userIds=${missing.slice(0, 30).join(',')}`)
      .then((res) => res.json())
      .then((data) => {
        if (data?.avatars) {
          setAvatars((prev) => ({ ...prev, ...data.avatars }));
        }
      })
      .catch(() => {});
  }, [user?.robloxId, rooms, coinflips, jackpots, serverChatMessages, leaderboard, avatars]);

  const handleRobloxBioSignIn = async (status: RobloxSessionPayload) => {
    setRobloxSession(status);
    if (!status.connected || !status.robloxUser) return;
    if (discordSession?.connected) {
      const latest = await fetchDiscordAuthStatus().catch(() => null);
      if (latest?.connected) {
        setDiscordSession(latest);
        applyDiscordSessionAsUser(latest);
      } else {
        applyRobloxSessionAsUser(status);
      }
    } else {
      applyRobloxSessionAsUser(status);
    }
    playSuccessChime();
    triggerCelebration();
    notify(
      'Roblox Bio Verified',
      `Signed in as @${status.robloxUser.username} · Saved progress loaded.`
    );
  };

  const applyConnectedDiscordPayload = async (status: DiscordSessionPayload) => {
    setDiscordSession(status);
    if (!status.connected || !status.discordUser) return;

    applyDiscordSessionAsUser(status);
    void refreshArenaState();

    const dUser = status.discordUser;
    const linkedRobloxName =
      typeof status.profile?.robloxUsername === 'string' && Number(status.profile?.robloxId) > 0
        ? `@${status.profile.robloxUsername}`
        : null;
    const joinNote =
      status.guildJoinStatus === 'joined'
        ? 'Added to our Discord server!'
        : status.guildJoinStatus === 'already_member'
          ? 'Already in our Discord server!'
          : 'Discord verified!';
    playSuccessChime();
    triggerCelebration();
    notify(
      'Discord Connected',
      linkedRobloxName
        ? `@${dUser.username} · Restored linked Roblox ${linkedRobloxName}!`
        : `@${dUser.username} · ${joinNote}`
    );
  };

  const handleDiscordSignIn = async () => {
    const status = await startDiscordOAuthPopup();
    await applyConnectedDiscordPayload(status);
  };

  const handleRetryDiscordJoin = async () => {
    const status = await retryDiscordGuildJoin();
    setDiscordSession((prev) => ({ ...(prev || {}), ...status }));
    const joined =
      status.guildJoinStatus === 'joined' ||
      status.guildJoinStatus === 'already_member' ||
      Boolean(status.profile?.guildJoined);

    if (status.connected) {
      applyDiscordSessionAsUser(status);
    }

    if (joined) {
      playSuccessChime();
      triggerCelebration();
      notify('Discord Joined', 'You were added to our community Discord server.');
    } else if (status.guildJoinError) {
      throw new Error(status.guildJoinError);
    }
  };

  const handleLinkRoblox = async (data: {
    robloxId: number;
    robloxUsername: string;
    displayName: string;
    avatarUrl: string;
    isVerified: boolean;
    verificationMethod: string;
  }) => {
    if (discordSession?.connected) {
      const res = await fetch('/api/discord/link-roblox', {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(data),
      });
      const resData = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(resData.error || 'Failed to link Roblox account.');
      }
      const nextDiscord: DiscordSessionPayload = {
        ...discordSession,
        profile: resData.profile || discordSession.profile,
        trades: resData.trades || discordSession.trades,
        transactions: resData.transactions || discordSession.transactions,
      };
      setDiscordSession(nextDiscord);
      applyDiscordSessionAsUser(nextDiscord);
      void refreshArenaState();
      playSuccessChime();
      triggerCelebration();
      notify(
        'Roblox Linked',
        `@${data.robloxUsername} linked — Discord login will always load this Roblox account.`
      );
      return;
    }

    if (robloxSession?.connected) {
      const latest = await fetchRobloxAuthStatus().catch(() => null);
      if (latest?.connected) {
        setRobloxSession(latest);
        applyRobloxSessionAsUser(latest);
      }
      playSuccessChime();
      notify('Roblox Verified', `@${data.robloxUsername} confirmed on your session.`);
    }
  };

  const handleAdjustUserGemsByOwner = async (
    targetUid: string,
    delta: number,
    reason: string
  ) => {
    if (!hasStaffCapability(user, 'canManageInventory', null)) return;
    const roundedDelta = Math.round(delta);
    try {
      const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/owner/users/${encodeURIComponent(targetUid)}/gems`, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ delta: roundedDelta, reason }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(d?.error || 'Failed to adjust Gems.');
      }
      if (d?.user) syncStoredUserIntoState(d.user);
      await refreshActiveSession();
      notify('Staff Economy', `Adjusted Gems by ${formatGems(roundedDelta, true)}.`);
    } catch (err) {
      notify('Staff Economy Error', err instanceof Error ? err.message : 'Unable to adjust Gems.');
    }
  };

  const handleSpawnPetForUser = async (targetUid: string, pet: PetItem) => {
    if (!hasStaffCapability(user, 'canManageInventory', null)) return;
    const uniquePet = sanitizePetForFirestore({
      ...pet,
      id: `${pet.id}-spawn-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    });
    try {
      const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/owner/users/${encodeURIComponent(targetUid)}/inventory`, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ action: 'add', pet: uniquePet }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(d?.error || 'Failed to add pet.');
      }
      if (d?.user) syncStoredUserIntoState(d.user);
      await refreshActiveSession();
      notify('Pet Added', `${uniquePet.name} (${formatGems(uniquePet.value)} RAP) added.`);
    } catch (err) {
      notify('Inventory Error', err instanceof Error ? err.message : 'Unable to spawn pet.');
    }
  };

  const handleRemoveUserPet = async (targetUid: string, petId: string) => {
    if (!hasStaffCapability(user, 'canManageInventory', null)) return;
    try {
      const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/owner/users/${encodeURIComponent(targetUid)}/inventory`, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ action: 'remove', petId }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(d?.error || 'Failed to remove pet.');
      }
      if (d?.user) syncStoredUserIntoState(d.user);
      await refreshActiveSession();
      notify('Pet Removed', 'Removed selected pet from user inventory.');
    } catch (err) {
      notify('Inventory Error', err instanceof Error ? err.message : 'Unable to remove pet.');
    }
  };

  const handleUpdateUserRolePermissions = async (
    targetUid: string,
    role: UserRole,
    permissions: UserPermissions
  ) => {
    if (!hasStaffCapability(user, 'canManageRoles', null)) {
      throw new Error('Role management permission required.');
    }
    const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`/api/owner/users/${encodeURIComponent(targetUid)}/role`, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ role, permissions }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(d?.error || 'Failed to update role.');
    }
    if (d?.user) syncStoredUserIntoState(d.user);
    notify('Role Updated', `Updated user role to ${role}.`);
  };

  const handleMuteUser = async (
    targetUid: string,
    muted: boolean,
    durationMinutes: number,
    reason: string
  ) => {
    if (!hasStaffCapability(user, 'canMute', null)) {
      throw new Error('Mute permission required.');
    }
    const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`/api/owner/users/${encodeURIComponent(targetUid)}/mute`, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ muted, durationMinutes, reason }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(d?.error || 'Failed to update mute status.');
    }
    if (d?.user) syncStoredUserIntoState(d.user);
    notify('Moderation', muted ? 'User muted in chat.' : 'User unmuted.');
  };

  const handleBanUser = async (targetUid: string, banned: boolean, reason: string) => {
    if (!hasStaffCapability(user, 'canBan', null)) {
      throw new Error('Ban permission required.');
    }
    const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`/api/owner/users/${encodeURIComponent(targetUid)}/ban`, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ banned, reason }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(d?.error || 'Failed to update ban status.');
    }
    if (d?.user) syncStoredUserIntoState(d.user);
    notify('Moderation', banned ? 'User banned.' : 'User unbanned.');
  };

  const handleWarnUser = async (
    targetUid: string,
    reason: string,
    sendDiscordDm: boolean
  ): Promise<{ ok: boolean; note: string }> => {
    if (!hasStaffCapability(user, 'canWarn', null)) {
      return { ok: false, note: 'Warn permission required.' };
    }
    const targetUser = mergedDirectoryUsers.find((u) => u.uid === targetUid);
    const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`/api/owner/users/${encodeURIComponent(targetUid)}/warn`, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({
        reason,
        sendDiscordDm,
        discordId: targetUser?.discordId,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, note: d?.error || 'Failed to issue warning.' };
    }
    if (d?.user) syncStoredUserIntoState(d.user);

    const dmNote = sendDiscordDm
      ? d?.dmResult?.sent
        ? ' · Discord DM sent!'
        : ` · Discord DM not sent (${d?.dmResult?.error || 'unavailable'}).`
      : '';
    const note = `Warning logged for @${targetUser?.username || 'Player'}${dmNote}`;
    notify('Warning Issued', note);
    return { ok: true, note };
  };

  const handleJoinRain = async () => {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    setJoiningRain(true);
    try {
      const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/rain/join', {
        method: 'POST',
        credentials: 'include',
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify('Rain Pool', data?.error || 'Could not join the Rain Pool.');
        return;
      }
      setRainPool(data);
      playSuccessChime();
      triggerCelebration();
      notify('Rain Pool Joined', `Entered the ${formatGems(data.potGems)} Rain Pool!`);
    } catch {
      notify('Rain Pool', 'Network error while joining the Rain Pool.');
    } finally {
      setJoiningRain(false);
    }
  };

  const handleStartRain = async (
    potGems: number,
    durationMinutes: number
  ): Promise<{ ok: boolean; message: string }> => {
    if (!isOwner) {
      return { ok: false, message: 'Only the Owner can launch a Rain Pool.' };
    }
    try {
      const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/rain/start', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ potGems, durationMinutes }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, message: data?.error || 'Could not launch Rain Pool.' };
      }
      setRainPool(data);
      notify('Owner Rain Launched', `${formatGems(potGems)} Gems Rain is live for ${durationMinutes}m.`);
      return { ok: true, message: `Rain Pool launched for ${formatGems(potGems)} Gems (${durationMinutes}m)!` };
    } catch {
      return { ok: false, message: 'Network error launching Rain Pool.' };
    }
  };

  const handleStopRain = async () => {
    if (!isOwner) return;
    try {
      const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/rain/stop', {
        method: 'POST',
        credentials: 'include',
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setRainPool(data);
        notify('Owner Rain Ended', 'Rain Pool stopped and winner finalized.');
      }
    } catch {
      // Ignore transient stop error
    }
  };

  const handleSendChat = async (
    text: string,
    replyTo?: { username: string; snippet: string }
  ) => {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    if (user.isBanned) {
      notify('Suspended', `Account is banned${user.banReason ? `: ${user.banReason}` : '.'}`);
      return;
    }
    if (isUserActivelyMuted(user)) {
      notify('Muted', `You are muted from chat${user.muteReason ? ` (${user.muteReason})` : '.'}`);
      return;
    }
    try {
      const res = await fetch('/api/discord/chat', {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          text: text.slice(0, 200),
          replyTo: replyTo || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify('Chat Error', data?.error || 'Unable to send chat message.');
        return;
      }
      if (data?.message) {
        setServerChatMessages((prev) => [...prev.slice(-59), data.message]);
      }
    } catch {
      notify('Chat Error', 'Unable to reach live chat server.');
    }
  };

  const handleBroadcastChat = async (text: string) => {
    if (!user || !canAccessPanel) return;
    try {
      const res = await fetch('/api/discord/chat', {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ text: text.slice(0, 200), isAnnouncement: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.message) {
        setServerChatMessages((prev) => [...prev.slice(-59), data.message]);
        notify('Announcement Sent', 'Live chat announcement posted.');
      }
    } catch {
      notify('Chat Error', 'Could not post announcement.');
    }
  };

  const handleClearChat = async () => {
    if (!canAccessPanel) return;
    try {
      const res = await fetch('/api/discord/chat/clear', {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
      });
      if (res.ok) {
        setServerChatMessages([]);
        notify('Chat Cleared', 'All chat messages removed.');
      }
    } catch {
      notify('Chat Error', 'Could not clear live chat.');
    }
  };

  const handleInspectPlayer = (
    username: string,
    targetUid: string,
    userId: number,
    targetIsOwner?: boolean
  ) => {
    if (user && (targetUid === user.uid || username === user.username)) {
      setInspectedProfile(user);
      return;
    }
    const lbEntry = leaderboard.find((l) => l.uid === targetUid);
    const inspectedWagered = lbEntry?.totalWagered || 0;
    const inspectedLvl = computeLevelProgress(inspectedWagered);
    setInspectedProfile({
      uid: targetUid,
      id: userId,
      robloxId: userId,
      username,
      robloxUsername: username,
      displayName: username,
      level: inspectedLvl.level,
      xpPercent: inspectedLvl.xpPercent,
      rank: targetIsOwner ? 'Owner' : 'Player',
      avatarUrl: avatars[userId] || lbEntry?.avatarUrl || '',
      gems: 0,
      inventory: [],
      totalWagered: inspectedWagered,
      netProfit: 0,
      biggestWin: 0,
      played: 0,
      won: 0,
      lost: 0,
      isVerified: true,
    });
  };

  const handleCreateDepositRequest = async (
    items: PetItem[],
    gemAmount: number,
    note: string
  ): Promise<{ ticketUrl?: string | null; ticketError?: string | null }> => {
    const resolvedDiscordId = user?.discordId || discordSession?.discordUser?.id || '';
    const resolvedDiscordUsername =
      user?.discordUsername || discordSession?.discordUser?.username || '';
    if (!user && !resolvedDiscordId) {
      return { ticketUrl: null, ticketError: 'Please sign in with Discord before opening a deposit ticket.' };
    }
    const cleanItems = items.map(sanitizePetForFirestore);
    const roundedGems = Math.max(0, Math.round(Number(gemAmount) || 0));
    const tradeId = `tr-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

    let ticketUrl: string | null = null;
    let ticketError: string | null = null;

    try {
      const ticketRes = await fetch('/api/discord/tickets/create', {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          tradeId,
          type: 'deposit',
          items: cleanItems,
          gemAmount: roundedGems,
          note: note.slice(0, 200),
          robloxId: user?.robloxId || 0,
          robloxUsername: user?.robloxUsername || user?.username || resolvedDiscordUsername || 'Player',
          discordId: resolvedDiscordId,
          discordUsername: resolvedDiscordUsername,
          holderRobloxUsername: siteConfig.holderRobloxUsername || 'littlechimp_og',
        }),
      });
      const ticketData = await ticketRes.json().catch(() => ({}));
      ticketUrl = typeof ticketData?.ticketUrl === 'string' ? ticketData.ticketUrl : null;
      ticketError =
        typeof ticketData?.ticketError === 'string'
          ? ticketData.ticketError
          : !ticketRes.ok && typeof ticketData?.error === 'string'
            ? ticketData.error
            : null;
      await refreshActiveSession();
    } catch {
      ticketError = 'Could not reach Discord ticket service.';
    }

    if (!ticketError || ticketUrl) {
      notify(
        'Deposit Ticket Opened',
        ticketUrl
          ? `Private Discord ticket opened for @${siteConfig.holderRobloxUsername || 'littlechimp_og'}.`
          : `Trade or PS99 Mail @${siteConfig.holderRobloxUsername || 'littlechimp_og'} to confirm.`
      );
    }
    return { ticketUrl, ticketError };
  };

  const handleCancelTrade = async (tradeId: string) => {
    try {
      await fetch('/api/discord/tickets/cancel', {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ tradeId }),
      });
      await refreshActiveSession();
    } catch {
      notify('Cancel Error', 'Could not cancel request.');
    }
  };

  const handleWithdrawGems = async (amount: number): Promise<{ ok: boolean; error?: string }> => {
    if (!user || amount <= 0 || amount > user.gems) {
      return { ok: false, error: 'Insufficient Gems balance.' };
    }
    const rounded = Math.round(amount);
    const tradeId = `tr-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

    const res = await fetch('/api/discord/tickets/create', {
      method: 'POST',
      credentials: 'include',
      headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        tradeId,
        type: 'withdraw_gems',
        items: [],
        gemAmount: rounded,
        robloxId: user.robloxId,
        robloxUsername: user.username,
        holderRobloxUsername: siteConfig.holderRobloxUsername,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const errorText = err.error || 'Could not queue withdrawal.';
      notify('Withdraw Failed', errorText);
      return { ok: false, error: errorText };
    }
    await refreshActiveSession();
    notify('Withdrawal Queued', `Requested ${formatGems(rounded)} Gems from @${siteConfig.holderRobloxUsername}.`);
    return { ok: true };
  };

  const handleWithdrawPets = async (petIds: string[]): Promise<{ ok: boolean; error?: string }> => {
    if (!user || petIds.length === 0) {
      return { ok: false, error: 'Select at least one pet from your Vault.' };
    }
    const withdrawn = user.inventory.filter((p) => petIds.includes(p.id)).map(sanitizePetForFirestore);
    if (withdrawn.length === 0) {
      return { ok: false, error: 'Selected pets could not be found.' };
    }
    const tradeId = `tr-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

    const res = await fetch('/api/discord/tickets/create', {
      method: 'POST',
      credentials: 'include',
      headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        tradeId,
        type: 'withdraw_items',
        items: withdrawn,
        gemAmount: 0,
        robloxId: user.robloxId,
        robloxUsername: user.username,
        holderRobloxUsername: siteConfig.holderRobloxUsername,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const errorText = err.error || 'Could not queue withdrawal.';
      notify('Withdraw Failed', errorText);
      return { ok: false, error: errorText };
    }
    setSelectedPetIds([]);
    await refreshActiveSession();
    notify('Pet Withdrawal Queued', `Trade @${siteConfig.holderRobloxUsername} in PS99 for ${withdrawn.length} pet(s).`);
    return { ok: true };
  };

  const handleProcessTradeByOwner = async (
    trade: TradeRequest,
    action: 'in_trade' | 'completed' | 'declined'
  ) => {
    if (!hasStaffCapability(user, 'canManageTrades', null) || !user) return;
    try {
      const authHdrs = await buildAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/discord/tickets/sync-status', {
        method: 'POST',
        credentials: 'include',
        headers: authHdrs,
        body: JSON.stringify({
          tradeId: trade.id,
          action,
          handledBy: user.username,
          holderRobloxUsername: siteConfig.holderRobloxUsername,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d?.error || 'Could not update trade status.');
      }

      const ticketRefresh = await fetch('/api/discord/admin/tickets', {
        credentials: 'include',
        headers: await buildAuthHeaders(),
      }).catch(() => null);
      if (ticketRefresh?.ok) {
        const td = await ticketRefresh.json().catch(() => null);
        if (Array.isArray(td?.tickets)) {
          setDiscordTickets(mapServerTrades(td.tickets, '', '', 0));
        }
      }
      await refreshActiveSession();
      notify('Trade Updated', `@${trade.robloxUsername} request marked ${action.replace('_', ' ')}.`);
    } catch (err) {
      notify('Trade Error', err instanceof Error ? err.message : 'Unable to process trade.');
    }
  };

  const handleUpdateSiteConfig = async (next: SiteConfig) => {
    if (!hasStaffCapability(user, 'canManageTrades', null) && !isOwner) return;
    try {
      const res = await fetch('/api/arena/site-config', {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          holderRobloxUsername: next.holderRobloxUsername.trim() || OWNER_USERNAME,
          tradeServerUrl: next.tradeServerUrl.trim(),
          queueOpen: next.queueOpen,
          showHolidayLights: next.showHolidayLights,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d?.siteConfig) {
        setSiteConfig(d.siteConfig);
        notify('Settings Saved', 'Site configuration updated.');
      }
    } catch {
      notify('Settings Error', 'Could not update site settings.');
    }
  };

  const handleOpenJoinDuel = (room: DiceRoom, forceWin = false) => {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    const isBotHostedForOwner = isOwner && isBotMatch(room);
    if (room.status !== 'waiting' || (room.createdByUid === user.uid && !isBotHostedForOwner)) {
      setActiveMatchRoomId(room.id);
      return;
    }
    setWagerModal({ mode: 'join-duel', room, forceWin: Boolean(forceWin && canForceWin) });
  };

  const handlePostTestBotMatch = async (
    payload: TestBotPostPayload
  ): Promise<{ ok: boolean; message: string }> => {
    if (!isOwner || !user) {
      return { ok: false, message: 'Test Bot is strictly restricted to the Owner account.' };
    }
    try {
      const res = await fetch('/api/arena/test-bot/post', {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.user) syncStoredUserIntoState(data.user);
      await refreshArenaState();
      if (data?.ok) {
        playGemGrant();
      }
      return {
        ok: Boolean(data?.ok),
        message: String(data?.message || (res.ok ? 'Posted Test Bot match!' : 'Failed to post Test Bot match.')),
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Failed to post Test Bot match.',
      };
    }
  };

  const handleClearTestBotMatches = async (): Promise<number> => {
    if (!isOwner) return 0;
    try {
      const res = await fetch('/api/arena/test-bot/clear', {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
      });
      const data = await res.json().catch(() => ({}));
      const count = Number(data?.count || 0);
      await refreshArenaState();
      notify('Test Bot Cleared', `Removed ${count} waiting Test Bot match(es).`);
      return count;
    } catch {
      return 0;
    }
  };

  const handleCreateDuel = async (payload: {
    pets: PetItem[];
    gemAmount: number;
    firstTo: 3 | 5;
    duelMode: DiceDuelMode;
    diceColors: [DiceColor, DiceColor];
  }): Promise<boolean> => {
    if (!user) {
      setAuthOpen(true);
      return false;
    }
    if (user.isBanned) {
      notify('Account Suspended', 'Banned accounts cannot create PvP duels.');
      return false;
    }
    try {
      const res = await fetch('/api/arena/duels/create', {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.room) {
        notify('Cannot Create Duel', data?.error || 'Unable to create room.');
        return false;
      }
      if (data?.user) syncStoredUserIntoState(data.user);
      await refreshArenaState();
      setActiveMatchRoomId(data.room.id);
      notify(
        data.room.mode === 'color' ? 'Color Dice Duel Created' : 'Classic Dice Duel Created',
        `Room opened for ${formatGems(data.room.totalValue)} — auto-rolls once opponent joins.`
      );
      return true;
    } catch (err) {
      notify('Cannot Create Duel', err instanceof Error ? err.message : 'Unable to create room.');
      return false;
    }
  };

  const handleJoinDuel = async (
    room: DiceRoom,
    payload: {
      pets: PetItem[];
      gemAmount: number;
      diceColors: [DiceColor, DiceColor];
      forceWin?: boolean;
    }
  ): Promise<boolean> => {
    if (!user) return false;
    if (user.isBanned) {
      notify('Account Suspended', 'Banned accounts cannot join PvP duels.');
      return false;
    }
    try {
      const res = await fetch(`/api/arena/duels/${encodeURIComponent(room.id)}/join`, {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          ...payload,
          forceWin: Boolean(payload.forceWin && canForceWin),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.room) {
        notify('Cannot Join Duel', data?.error || 'Unable to join room.');
        return false;
      }
      if (data?.user) syncStoredUserIntoState(data.user);
      await refreshArenaState();
      setActiveMatchRoomId(room.id);
      return true;
    } catch (err) {
      notify('Cannot Join Duel', err instanceof Error ? err.message : 'Unable to join room.');
      return false;
    }
  };

  const handleCancelDuel = async (room: DiceRoom) => {
    if (!user) return;
    try {
      const res = await fetch(`/api/arena/duels/${encodeURIComponent(room.id)}/cancel`, {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify('Cannot Cancel', data?.error || 'Unable to cancel duel.');
        return;
      }
      if (data?.user) syncStoredUserIntoState(data.user);
      await refreshArenaState();
      if (activeMatchRoomId === room.id) setActiveMatchRoomId(null);
      notify('Duel Canceled', 'Your wagered Pets & Gems were returned.');
    } catch (err) {
      notify('Cannot Cancel', err instanceof Error ? err.message : 'Unable to cancel duel.');
    }
  };

  const handleAdvanceAutoRound = async (room: DiceRoom) => {
    if (!user) return;
    try {
      const res = await fetch(`/api/arena/duels/${encodeURIComponent(room.id)}/advance`, {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ expectedRoundsCount: room.rounds.length }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.user) {
        syncStoredUserIntoState(data.user);
      }
      await refreshArenaState();
      if (data?.room?.status === 'completed') {
        await refreshActiveSession();
      }
    } catch {
      // Ignore transient advance error
    }
  };

  const handleTakeTaxToOwner = async (gems: number, petIds: string[]) => {
    if (!isOwner || !user) return;
    try {
      const res = await fetch('/api/arena/tax/take', {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ gems, petIds }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify('Tax Vault Error', data?.error || 'Could not claim tax assets.');
        return;
      }
      if (data?.user) syncStoredUserIntoState(data.user);
      await refreshArenaState();
      await refreshActiveSession();
      playSuccessChime();
      notify('Tax Vault Claimed', 'Transferred selected tax assets to your Vault.');
    } catch {
      notify('Tax Vault Error', 'Network error claiming tax assets.');
    }
  };

  const handleGiveawayFromTax = async (
    targetUid: string,
    gems: number,
    petIds: string[],
    announce: boolean
  ) => {
    if (!isOwner || !user) return;
    try {
      const res = await fetch('/api/arena/tax/giveaway', {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ targetUid, gems, petIds, announce }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify('Giveaway Error', data?.error || 'Could not send giveaway.');
        return;
      }
      await refreshArenaState();
      playSuccessChime();
      notify('Tax Giveaway Sent', `Delivered to @${data.recipientName || 'Player'}!`);
    } catch {
      notify('Giveaway Error', 'Network error sending giveaway.');
    }
  };

  const handleCreateTaxEvent = async (
    rawCode: string,
    eventTitle: string,
    gemAmount: number
  ) => {
    if (!isOwner || !user) return;
    try {
      const res = await fetch('/api/arena/tax/event', {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ code: rawCode, eventTitle, gemAmount }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify('Tax Event Error', data?.error || 'Unable to launch event.');
        return;
      }
      await refreshArenaState();
      playSuccessChime();
      notify('Tax Event Launched', `Code ${data.code} live for ${formatGems(data.amount)} Gems.`);
    } catch {
      notify('Tax Event Error', 'Network error launching event.');
    }
  };

  const handleDeleteRoom = async (roomId: string) => {
    if (!isOwner) return;
    try {
      await fetch(`/api/arena/duels/${encodeURIComponent(roomId)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: await buildAuthHeaders(),
      });
      if (activeMatchRoomId === roomId) setActiveMatchRoomId(null);
      await refreshArenaState();
    } catch {
      // Ignore transient delete error
    }
  };

  const handleCreateCoinflip = async (payload: {
    pets: PetItem[];
    gemAmount: number;
    side: CoinSide;
  }): Promise<boolean> => {
    if (!user) {
      setAuthOpen(true);
      return false;
    }
    if (user.isBanned) {
      notify('Account Suspended', 'Banned accounts cannot create coinflips.');
      return false;
    }
    try {
      const res = await fetch('/api/arena/coinflips/create', {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.flip) {
        notify('Cannot Create Coinflip', data?.error || 'Unable to post coinflip.');
        return false;
      }
      if (data?.user) syncStoredUserIntoState(data.user);
      await refreshArenaState();
      setActiveCoinflipId(data.flip.id);
      notify(
        'Coinflip Posted',
        `Waiting on ${payload.side} side for ${formatGems(data.flip.totalValue)}.`
      );
      return true;
    } catch (err) {
      notify('Cannot Create Coinflip', err instanceof Error ? err.message : 'Unable to post.');
      return false;
    }
  };

  const handleJoinCoinflip = async (
    game: CoinflipGame,
    payload: { pets: PetItem[]; gemAmount: number; forceWin?: boolean }
  ): Promise<boolean> => {
    if (!user) return false;
    if (user.isBanned) {
      notify('Account Suspended', 'Banned accounts cannot join coinflips.');
      return false;
    }
    try {
      const res = await fetch(`/api/arena/coinflips/${encodeURIComponent(game.id)}/join`, {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          ...payload,
          forceWin: Boolean(payload.forceWin && canForceWin),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.flip) {
        notify('Cannot Join Coinflip', data?.error || 'Unable to join.');
        return false;
      }
      if (data?.user) syncStoredUserIntoState(data.user);
      await refreshArenaState();
      await refreshActiveSession();
      setActiveCoinflipId(game.id);
      return true;
    } catch (err) {
      notify('Cannot Join Coinflip', err instanceof Error ? err.message : 'Unable to join.');
      return false;
    }
  };

  const handleCancelCoinflip = async (game: CoinflipGame) => {
    if (!user) return;
    try {
      const res = await fetch(`/api/arena/coinflips/${encodeURIComponent(game.id)}/cancel`, {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify('Cannot Cancel', data?.error || 'Unable to cancel flip.');
        return;
      }
      if (data?.user) syncStoredUserIntoState(data.user);
      await refreshArenaState();
      if (activeCoinflipId === game.id) setActiveCoinflipId(null);
      notify('Coinflip Canceled', 'Your wagered Pets & Gems were returned.');
    } catch (err) {
      notify('Cannot Cancel', err instanceof Error ? err.message : 'Unable to cancel flip.');
    }
  };

  const handleJoinJackpot = async (payload: {
    pets: PetItem[];
    gemAmount: number;
    forceWin?: boolean;
  }): Promise<boolean> => {
    if (!user) {
      setAuthOpen(true);
      return false;
    }
    if (user.isBanned) {
      notify('Account Suspended', 'Banned accounts cannot enter jackpot rounds.');
      return false;
    }
    try {
      const res = await fetch('/api/arena/jackpot/join', {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          ...payload,
          forceWin: Boolean(payload.forceWin && canForceWin),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.round) {
        notify('Cannot Join Pot', data?.error || 'Unable to join Jackpot.');
        return false;
      }
      if (data?.user) syncStoredUserIntoState(data.user);
      await refreshArenaState();
      const totalAdded = Math.round(
        payload.pets.reduce((a, p) => a + p.value, 0) + Math.max(0, Math.round(payload.gemAmount))
      );
      notify('Entered Jackpot Pot', `Added ${formatGems(totalAdded)} to the live vault pot!`);
      return true;
    } catch (err) {
      notify('Cannot Join Pot', err instanceof Error ? err.message : 'Unable to join Jackpot.');
      return false;
    }
  };

  const handleFinalizeJackpot = async (round: JackpotRound) => {
    if (!user) return;
    try {
      const res = await fetch(`/api/arena/jackpot/${encodeURIComponent(round.id)}/finalize`, {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.user) {
        syncStoredUserIntoState(data.user);
      }
      await refreshArenaState();
      await refreshActiveSession();
    } catch {
      // Ignore transient finalize error
    }
  };

  const handleAddPromoCode = async (code: string, amount: number) => {
    if (!isOwner) return;
    try {
      const res = await fetch('/api/arena/promo/create', {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ code, amount }),
      });
      if (res.ok) {
        notify('Promo Created', `Promo code ${code.trim().toUpperCase()} is now live.`);
      }
    } catch {
      notify('Promo Error', 'Could not create promo code.');
    }
  };

  const handleRedeemCode = async (
    rawCode: string
  ): Promise<{ ok: boolean; message: string }> => {
    if (!user) {
      setAuthOpen(true);
      return { ok: false, message: 'Please sign in first to redeem promo codes.' };
    }
    const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!code) return { ok: false, message: 'Enter a valid promo code.' };

    try {
      const res = await fetch('/api/arena/promo/redeem', {
        method: 'POST',
        credentials: 'include',
        headers: await buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ code }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        return { ok: false, message: data?.message || 'Unable to redeem promo code.' };
      }
      if (data?.user) syncStoredUserIntoState(data.user);
      await refreshActiveSession();
      playSuccessChime();
      triggerCelebration();
      return { ok: true, message: data.message || `Claimed +${formatGems(data.reward)} Gems!` };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to redeem promo code.',
      };
    }
  };

  const handleNavigatePage = (page: ActivePage, duelMode?: DiceDuelMode) => {
    if (page === 'dice-duels') {
      setDiceModeFilter(duelMode || 'all');
    }
    if (page === 'profile') {
      setProfilePageTarget(user);
    }
    setActivePage(page);
  };

  const handleExportBackup = async () => {
    const headers = await buildAuthHeaders();
    const res = await fetch('/api/owner/backup/export', {
      credentials: 'include',
      headers,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err?.error || 'Could not export backup.');
    }
    const payload = await res.json();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `99flip-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    notify('Backup Exported', 'Full player, gems, levels & Owner directory JSON downloaded.');
  };

  const handleImportBackup = async (
    rawJson: string
  ): Promise<{ usersCount: number; tradesCount: number; promoCodesCount: number }> => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new Error('Selected file is not valid JSON.');
    }
    const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch('/api/owner/backup/import', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(parsed),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      throw new Error(data?.error || 'Failed to restore backup.');
    }
    if (Array.isArray(data.users)) {
      setServerDirectoryUsers(
        data.users.map((u: Record<string, unknown>) =>
          mapUserDocToProfile(String(u.canonicalUid || u.uid || ''), u, 'discord')
        )
      );
    }
    await refreshArenaState();
    await refreshActiveSession();
    notify('Backup Restored', `Merged ${data.usersCount || 0} players and preserved levels & gems.`);
    return {
      usersCount: Number(data.usersCount || 0),
      tradesCount: Number(data.tradesCount || 0),
      promoCodesCount: Number(data.promoCodesCount || 0),
    };
  };

  const openTipModal = (recipient?: { uid?: string; username?: string }) => {
    setTipRecipient(recipient || null);
    setTipOpen(true);
  };

  const handleSendTip = async (payload: TipSendPayload): Promise<TipSendResult> => {
    try {
      const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/tips/send', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        return {
          ok: false,
          error: typeof data?.error === 'string' ? data.error : 'Unable to send Gem tip.',
        };
      }
      if (data.user) {
        syncStoredUserIntoState(data.user);
        const updatedUid = String(data.user.canonicalUid || data.user.uid || user?.uid || '');
        if (updatedUid && typeof data.backupToken === 'string' && data.backupToken) {
          const score =
            Math.max(0, Number(data.user.gems) || 0) +
            Math.max(0, Number(data.user.totalWagered) || 0) +
            Math.max(0, Number(data.user.played) || 0) * 100 +
            (Array.isArray(data.user.inventory) ? data.user.inventory.length : 0) * 1000;
          saveSignedUserBackupToken(updatedUid, data.backupToken, score);
        }
      }
      void refreshArenaState();
      void refreshActiveSession();
      if (!data.idempotentReplay) {
        playGemGrant();
        const toName = data?.tip?.toUsername || data?.recipient?.username || payload.recipientUsername;
        notify('Tip Sent', `Sent ${formatGems(payload.amount)} Gems to @${toName}.`);
      }
      return {
        ok: true,
        idempotentReplay: Boolean(data.idempotentReplay),
        tip: data.tip,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Network error sending tip.',
      };
    }
  };

  const handleFullLogout = () => {
    autoLinkAttemptedRef.current = null;
    sendPresenceLeaveBeacon(true);
    fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: buildDiscordHeaders(),
    }).catch(() => {});
    clearDiscordSessionToken();
    setDiscordSession(null);
    logoutRobloxSession().catch(() => {});
    clearRobloxSessionToken();
    setRobloxSession(null);
    setUser(null);
    setUserTrades([]);
    setTransactions([]);
    setProfilePageTarget(null);
    if (activePage === 'owner-panel' || activePage === 'profile') {
      setActivePage('home');
    }
  };

  return (
    <div className="relative h-screen supports-[height:100dvh]:h-[100dvh] w-full max-w-full overflow-hidden flex flex-col bg-[#090c14] text-slate-100">
      <AmbientBackdrop />
      <CelebrationBurst triggerKey={celebrationTrigger} />

      {/* Top Bar */}
      <Navbar
        activePage={activePage}
        user={user}
        isOwner={canAccessPanel}
        staffPanelLabel={isOwner ? 'Owner Panel' : 'Staff Panel'}
        petRapTotal={petRapTotal}
        petCount={inventory.length}
        avatars={avatars}
        notifications={notifications}
        showHolidayLights={siteConfig.showHolidayLights}
        sfxMuted={sfxMuted}
        chatOpen={chatOpen}
        onToggleSfx={handleToggleSfx}
        onToggleDesktopChat={() => setChatOpen((s) => !s)}
        onToggleMobileChat={() => setMobileChatOpen((s) => !s)}
        onNavigate={handleNavigatePage}
        onOpenWallet={() => setWalletOpen(true)}
        onOpenProfileModal={() => setInspectedProfile(user)}
        onOpenFullProfile={() => {
          setProfilePageTarget(user);
          setActivePage('profile');
        }}
        onOpenTransactions={() => setTransactionsOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenOwnerPanel={() => setActivePage('owner-panel')}
        onOpenDiscordInfo={() => setDiscordOpen(true)}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleFullLogout}
        onMarkAllRead={() =>
          setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
        }
        onOpenTip={openTipModal}
        onlineCount={onlinePresence.onlineCount}
        signedInCount={onlinePresence.signedInCount}
        guestCount={onlinePresence.guestCount}
        onlinePlayers={onlinePresence.onlinePlayers}
      />

      {user?.isBanned && (
        <div className="relative z-30 shrink-0 bg-rose-600/20 border-b border-rose-500/40 px-4 py-2 text-center text-xs font-semibold text-rose-200">
          Your 99flip account is suspended
          {user.banReason ? `: ${user.banReason}` : '.'}
        </div>
      )}

      {toastMsg && (
        <div className="fixed bottom-16 md:bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-[#0e1424]/95 backdrop-blur-md border border-emerald-500/50 text-xs font-semibold text-white shadow-2xl">
          {toastMsg}
        </div>
      )}

      {/* Main Content + Right Live Chat */}
      <div className="relative z-10 flex-1 min-h-0 flex overflow-hidden">
        {/* Scrollable Center Viewport */}
        <main className="flex-1 min-w-0 overflow-y-auto bg-transparent">
          {activePage === 'home' && (
            <HomeView
              user={user}
              isOwner={isOwner}
              petRapTotal={petRapTotal}
              avatars={avatars}
              rooms={visibleRooms}
              coinflips={visibleCoinflips}
              activeJackpot={visibleActiveJackpot}
              liveRapPets={liveRapPets}
              rapSource={rapSource}
              onNavigate={handleNavigatePage}
              onOpenProfile={() => {
                setProfilePageTarget(user);
                setActivePage('profile');
              }}
              onOpenAuth={() => setAuthOpen(true)}
              onOpenDeposit={() => setDepositOpen(true)}
              onOpenDiscordInfo={() => setDiscordOpen(true)}
              onOpenRules={() => setRulesOpen(true)}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          )}

          {activePage === 'dice-duels' && (
            <DiceDuelsView
              rooms={visibleRooms}
              currentUid={user?.uid}
              canForceWin={canForceWin}
              avatars={avatars}
              initialModeFilter={diceModeFilter}
              onCreateRoom={(duelMode) =>
                user
                  ? setWagerModal({ mode: 'create-duel', duelMode })
                  : setAuthOpen(true)
              }
              onJoinRoom={(room) => handleOpenJoinDuel(room, false)}
              onForceWinRoom={(room) => handleOpenJoinDuel(room, true)}
              onCancelRoom={handleCancelDuel}
              onViewRoom={(room) => setActiveMatchRoomId(room.id)}
              onOpenFairness={() => setActivePage('fairness')}
            />
          )}

          {activePage === 'coinflip' && (
            <CoinflipView
              games={visibleCoinflips}
              currentUid={user?.uid}
              canForceWin={canForceWin}
              avatars={avatars}
              onCreateGame={() =>
                user ? setWagerModal({ mode: 'create-coinflip' }) : setAuthOpen(true)
              }
              onJoinGame={(game) =>
                user ? setWagerModal({ mode: 'join-coinflip', game }) : setAuthOpen(true)
              }
              onForceWinGame={(game) =>
                user && canForceWin
                  ? setWagerModal({ mode: 'join-coinflip', game, forceWin: true })
                  : undefined
              }
              onCancelGame={handleCancelCoinflip}
              onViewGame={(game) => setActiveCoinflipId(game.id)}
            />
          )}

          {activePage === 'jackpot' && (
            <JackpotView
              activeRound={visibleActiveJackpot}
              recentRounds={recentJackpots}
              user={user}
              canForceWin={canForceWin}
              avatars={avatars}
              onJoinPot={() =>
                user ? setWagerModal({ mode: 'join-jackpot' }) : setAuthOpen(true)
              }
              onForceWinPot={() =>
                user && canForceWin
                  ? setWagerModal({ mode: 'join-jackpot', forceWin: true })
                  : undefined
              }
              onFinalizeRound={handleFinalizeJackpot}
              onCelebrate={triggerCelebration}
            />
          )}

          {activePage === 'wager-race' && (
            <WagerRaceView
              leaderboard={leaderboard}
              avatars={avatars}
            />
          )}

          {activePage === 'fairness' && <FairnessView />}

          {activePage === 'rewards' && <RewardsView onRedeemCode={handleRedeemCode} />}

          {activePage === 'profile' && (
            <ProfileFullView
              profile={profilePageTarget || user}
              isOwnProfile={!profilePageTarget || profilePageTarget.uid === user?.uid}
              petRapTotal={petRapTotal}
              completedMatches={visibleCompletedRooms}
              avatars={avatars}
              onBack={() => setActivePage('home')}
              onOpenWallet={() => setWalletOpen(true)}
              onOpenAuth={() => setAuthOpen(true)}
              onViewMatch={(room) => setActiveMatchRoomId(room.id)}
              onLogout={handleFullLogout}
            />
          )}

          {activePage === 'owner-panel' && user && canAccessPanel && (
            <OwnerPanelView
              user={user}
              isCallerOwner={isOwner}
              callerEmail={null}
              petRapTotal={petRapTotal}
              liveRapPets={liveRapPets}
              rapSource={rapSource}
              rooms={rooms}
              coinflips={coinflips}
              activeJackpot={activeJackpot}
              allUsers={mergedDirectoryUsers}
              allTrades={discordTickets}
              siteConfig={siteConfig}
              taxTreasury={taxTreasury}
              getAuthHeaders={() => buildAuthHeaders()}
              onUpdateSiteConfig={handleUpdateSiteConfig}
              onProcessTrade={handleProcessTradeByOwner}
              onAdjustUserGems={handleAdjustUserGemsByOwner}
              onSpawnPetForUser={handleSpawnPetForUser}
              onRemoveUserPet={handleRemoveUserPet}
              onUpdateUserRolePermissions={handleUpdateUserRolePermissions}
              onMuteUser={handleMuteUser}
              onBanUser={handleBanUser}
              onWarnUser={handleWarnUser}
              onTakeTaxToOwner={handleTakeTaxToOwner}
              onGiveawayFromTax={handleGiveawayFromTax}
              onCreateTaxEvent={handleCreateTaxEvent}
              onBroadcastChat={handleBroadcastChat}
              onClearChat={handleClearChat}
              onDeleteRoom={handleDeleteRoom}
              onAddPromoCode={handleAddPromoCode}
              onPostTestBotMatch={handlePostTestBotMatch}
              onClearTestBotMatches={handleClearTestBotMatches}
              onJoinBotDiceRoom={handleOpenJoinDuel}
              onJoinBotCoinflip={(game) =>
                user ? setWagerModal({ mode: 'join-coinflip', game }) : setAuthOpen(true)
              }
              onOpenJackpotTab={() => setActivePage('jackpot')}
              rainPool={rainPool}
              onStartRain={handleStartRain}
              onStopRain={handleStopRain}
              onlineCount={onlinePresence.onlineCount}
              onlineUids={onlineUids}
              storageDiagnostics={storageDiagnostics}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
            />
          )}
        </main>

        {/* Right Live Chat Sidebar (Desktop) */}
        {chatOpen && (
          <div className="hidden lg:flex h-full">
            <LiveChatSidebar
              messages={combinedChatMessages}
              user={user}
              avatars={avatars}
              rainPool={rainPool}
              joiningRain={joiningRain}
              onJoinRain={handleJoinRain}
              onSendMessage={handleSendChat}
              onInspectPlayer={handleInspectPlayer}
              onOpenRules={() => setRulesOpen(true)}
              onOpenAuth={() => setAuthOpen(true)}
              onlineCount={onlinePresence.onlineCount}
            />
          </div>
        )}
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden relative z-30 shrink-0 min-h-12 pb-[env(safe-area-inset-bottom)] bg-[#141824]/95 backdrop-blur-md border-t border-white/[0.06] flex items-center justify-around px-1"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={`mob-${item.id}`}
              type="button"
              onClick={() => {
                playClick();
                handleNavigatePage(item.id);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1 rounded-lg text-[10px] font-semibold transition-colors cursor-pointer ${
                active ? 'text-emerald-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile / Tablet Live Chat Slide-over Drawer (root z-50 above header & mobile bar) */}
      {mobileChatOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-xs">
          <div
            className="flex-1"
            onClick={() => setMobileChatOpen(false)}
            aria-hidden="true"
          />
          <div className="h-full max-w-full shadow-2xl">
            <LiveChatSidebar
              messages={combinedChatMessages}
              user={user}
              avatars={avatars}
              rainPool={rainPool}
              joiningRain={joiningRain}
              onJoinRain={handleJoinRain}
              onSendMessage={handleSendChat}
              onInspectPlayer={handleInspectPlayer}
              onOpenRules={() => setRulesOpen(true)}
              onOpenAuth={() => {
                setMobileChatOpen(false);
                setAuthOpen(true);
              }}
              onCloseDrawer={() => setMobileChatOpen(false)}
              onlineCount={onlinePresence.onlineCount}
            />
          </div>
        </div>
      )}

      {/* Modals */}
      <WalletModal
        open={walletOpen}
        onClose={() => setWalletOpen(false)}
        inventory={inventory}
        gemsAvailable={user?.gems || 0}
        selectedIds={selectedPetIds}
        activeTrades={userTrades}
        onToggleSelect={(id) =>
          setSelectedPetIds((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
          )
        }
        onSelectAll={() =>
          setSelectedPetIds((prev) =>
            prev.length === inventory.length ? [] : inventory.map((p) => p.id)
          )
        }
        onOpenDeposit={() => {
          setWalletOpen(false);
          setDepositOpen(true);
        }}
        onOpenWithdraw={() => {
          setWalletOpen(false);
          setWithdrawOpen(true);
        }}
        onOpenTip={() => {
          setWalletOpen(false);
          openTipModal();
        }}
      />

      <DepositModal
        open={depositOpen}
        onClose={() => setDepositOpen(false)}
        siteConfig={siteConfig}
        robloxUsername={user?.robloxUsername || ''}
        discordId={user?.discordId || discordSession?.discordUser?.id}
        discordUsername={user?.discordUsername || discordSession?.discordUser?.username}
        discordGuildJoined={
          user?.discordGuildJoined ||
          discordSession?.guildJoinStatus === 'joined' ||
          discordSession?.guildJoinStatus === 'already_member'
        }
        discordGuildJoinError={discordSession?.guildJoinError}
        liveRapPets={liveRapPets}
        userTrades={userTrades}
        onVerifyDiscord={handleDiscordSignIn}
        onDiscordSessionConnected={applyConnectedDiscordPayload}
        onRetryGuildJoin={handleRetryDiscordJoin}
        onCreateDepositRequest={handleCreateDepositRequest}
        onCancelTrade={handleCancelTrade}
      />

      <WithdrawModal
        open={withdrawOpen}
        onClose={() => setWithdrawOpen(false)}
        siteConfig={siteConfig}
        gemsAvailable={user?.gems || 0}
        selectedPets={inventory.filter((p) => selectedPetIds.includes(p.id))}
        onWithdrawGems={handleWithdrawGems}
        onWithdrawPets={handleWithdrawPets}
      />

      <ProfileModal
        open={Boolean(inspectedProfile)}
        onClose={() => setInspectedProfile(null)}
        profile={inspectedProfile}
        currentUid={user?.uid}
        completedMatches={visibleCompletedRooms}
        avatars={avatars}
        onViewMatch={(room) => setActiveMatchRoomId(room.id)}
        onOpenFullProfile={() => {
          if (inspectedProfile) {
            setProfilePageTarget(inspectedProfile);
            setInspectedProfile(null);
            setActivePage('profile');
          }
        }}
        onTipPlayer={(rec) => openTipModal(rec)}
      />

      <DiceMatchModal
        open={Boolean(activeMatchRoom)}
        onClose={() => setActiveMatchRoomId(null)}
        room={activeMatchRoom}
        currentUid={user?.uid}
        isOwner={isOwner}
        avatars={avatars}
        onAdvanceAutoRound={handleAdvanceAutoRound}
        onCelebrate={triggerCelebration}
      />

      <CoinflipMatchModal
        open={Boolean(activeCoinflip)}
        onClose={() => setActiveCoinflipId(null)}
        game={activeCoinflip}
        currentUid={user?.uid}
        avatars={avatars}
        onCelebrate={triggerCelebration}
      />

      <PvPWagerModal
        open={Boolean(wagerModal)}
        onClose={() => setWagerModal(null)}
        title={
          wagerModal?.mode === 'create-duel'
            ? 'Create PvP Dice Duel'
            : wagerModal?.mode === 'join-duel'
              ? wagerModal.room.mode === 'color'
                ? 'Join Color Dice Duel'
                : 'Join Classic Dice Duel'
              : wagerModal?.mode === 'create-coinflip'
                ? 'Create PvP Coinflip'
                : wagerModal?.mode === 'join-coinflip'
                  ? 'Join PvP Coinflip'
                  : 'Join Jackpot Vault Pot'
        }
        subtitle={
          wagerModal?.mode === 'join-duel' || wagerModal?.mode === 'join-coinflip'
            ? 'Match the opponent wager (±10%) with PS99 Pets and/or Gems. Rounds roll automatically!'
            : wagerModal?.mode === 'join-jackpot'
              ? 'Deposit PS99 Pets and/or Gems into the live multi-player PvP pot (5% tax).'
              : 'Wager PS99 Pets and/or Gems — 100% PvP (5% fee goes to Owner Tax Vault).'
        }
        submitLabel={
          wagerModal?.mode === 'create-duel'
            ? 'Post Duel Room'
            : wagerModal?.mode === 'join-duel'
              ? 'Join & Auto-Roll'
              : wagerModal?.mode === 'create-coinflip'
                ? 'Post Coinflip'
                : wagerModal?.mode === 'join-coinflip'
                  ? 'Join & Flip Coin'
                  : 'Deposit Into Pot'
        }
        inventory={inventory}
        gemsAvailable={user?.gems || 0}
        showMatchTarget={wagerModal?.mode === 'create-duel'}
        initialDuelMode={wagerModal?.mode === 'create-duel' ? wagerModal.duelMode : 'classic'}
        duelModeForJoin={wagerModal?.mode === 'join-duel' ? (wagerModal.room.mode || 'classic') : undefined}
        takenDiceColors={
          wagerModal?.mode === 'join-duel' && wagerModal.room.mode === 'color'
            ? wagerModal.room.leftPlayer.colors
            : []
        }
        showSideSelector={wagerModal?.mode === 'create-coinflip'}
        lockedSide={
          wagerModal?.mode === 'join-coinflip'
            ? wagerModal.game.creatorSide === 'Ruby'
              ? 'Sapphire'
              : 'Ruby'
            : undefined
        }
        requiredWager={
          wagerModal?.mode === 'join-duel'
            ? wagerModal.room.leftPlayer.wagerValue
            : wagerModal?.mode === 'join-coinflip'
              ? wagerModal.game.leftPlayer.wagerValue
              : undefined
        }
        isJoinMode={
          wagerModal?.mode === 'join-duel' ||
          wagerModal?.mode === 'join-coinflip' ||
          wagerModal?.mode === 'join-jackpot'
        }
        canForceWin={canForceWin}
        defaultForceWin={
          (wagerModal?.mode === 'join-duel' ||
            wagerModal?.mode === 'join-coinflip' ||
            wagerModal?.mode === 'join-jackpot') &&
          Boolean(wagerModal.forceWin)
        }
        onOpenDeposit={() => setDepositOpen(true)}
        onSubmit={async (payload) => {
          if (!wagerModal) return false;
          if (wagerModal.mode === 'create-duel') {
            return handleCreateDuel(payload);
          } else if (wagerModal.mode === 'join-duel') {
            return handleJoinDuel(wagerModal.room, payload);
          } else if (wagerModal.mode === 'create-coinflip') {
            return handleCreateCoinflip(payload);
          } else if (wagerModal.mode === 'join-coinflip') {
            return handleJoinCoinflip(wagerModal.game, payload);
          } else if (wagerModal.mode === 'join-jackpot') {
            return handleJoinJackpot(payload);
          }
          return false;
        }}
      />

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        isSignedIn={Boolean(discordSession?.connected || robloxSession?.connected)}
        discordUsername={user?.discordUsername || discordSession?.discordUser?.username}
        discordAvatarUrl={user?.discordAvatarUrl || discordSession?.discordUser?.avatarUrl}
        discordGuildJoined={
          user?.discordGuildJoined ||
          discordSession?.guildJoinStatus === 'joined' ||
          discordSession?.guildJoinStatus === 'already_member'
        }
        discordGuildJoinStatus={discordSession?.guildJoinStatus}
        discordGuildJoinError={discordSession?.guildJoinError}
        robloxId={user?.robloxId || robloxSession?.robloxUser?.id}
        robloxUsername={user?.robloxUsername || robloxSession?.robloxUser?.username}
        isRobloxVerified={Boolean(user?.isVerified)}
        verificationMethod={user?.verificationMethod}
        onDiscordSignIn={handleDiscordSignIn}
        onDiscordSessionConnected={applyConnectedDiscordPayload}
        onRobloxBioSignIn={handleRobloxBioSignIn}
        onRetryGuildJoin={handleRetryDiscordJoin}
        onLinkRoblox={handleLinkRoblox}
      />

      <TransactionHistoryModal
        open={transactionsOpen}
        onClose={() => setTransactionsOpen(false)}
        transactions={transactions}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        isOwner={isOwner}
        showHolidayLights={siteConfig.showHolidayLights}
        onToggleHolidayLights={() =>
          handleUpdateSiteConfig({
            ...siteConfig,
            showHolidayLights: !siteConfig.showHolidayLights,
          })
        }
        chatOpen={chatOpen}
        onToggleChat={() => setChatOpen((s) => !s)}
      />

      <ChatRulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />

      <DiscordModal
        open={discordOpen}
        onClose={() => setDiscordOpen(false)}
        discordUsername={user?.discordUsername || discordSession?.discordUser?.username}
        discordGuildJoined={
          user?.discordGuildJoined ||
          discordSession?.guildJoinStatus === 'joined' ||
          discordSession?.guildJoinStatus === 'already_member'
        }
        onVerifyDiscord={handleDiscordSignIn}
      />

      <TipModal
        open={tipOpen}
        onClose={() => setTipOpen(false)}
        user={user}
        onlinePlayers={onlinePresence.onlinePlayers}
        initialRecipient={tipRecipient}
        getAuthHeaders={() => buildAuthHeaders()}
        onSendTip={handleSendTip}
        onOpenAuth={() => {
          setTipOpen(false);
          setAuthOpen(true);
        }}
      />
    </div>
  );
}
