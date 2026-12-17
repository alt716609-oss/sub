import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Ban,
  Bot,
  Check,
  CheckCircle2,
  Coins,
  Crown,
  Database,
  Dices,
  Download,
  ExternalLink,
  Eye,
  Gift,
  Lock,
  Megaphone,
  MessageSquareOff,
  Package,
  Palette,
  PartyPopper,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Server,
  ShieldAlert,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
  UserCog,
  Users,
  Vault,
} from 'lucide-react';
import type {
  CoinSide,
  CoinflipGame,
  DiceColor,
  DiceRoom,
  DiscordBotStatus,
  JackpotRound,
  PetItem,
  RainPoolState,
  SiteConfig,
  StorageDiagnostics,
  TaxTreasuryState,
  TradeRequest,
  UserPermissions,
  UserProfile,
  UserRole,
} from '../types';
import { formatGems } from '../data/mockData';
import { DICE_COLORS, computeLevelProgress } from '../lib/arenaMath';
import { playClick, playGemGrant, playSuccessChime } from '../lib/soundFx';
import {
  PERMISSION_KEYS,
  USER_ROLES,
  formatMuteRemaining,
  getEffectiveRole,
  getRoleDefaultPermissions,
  hasStaffCapability,
  isUserActivelyMuted,
} from '../lib/staffUtils';
import { isBotMatch, isBotUid, sanitizeBotDisplayName, type TestBotGameType } from '../lib/testBot';
import { AvatarImage, GemIcon, PetThumbnail } from './Icons';

export interface TestBotPostPayload {
  gameType: TestBotGameType;
  botName: string;
  gemAmount: number;
  pets: PetItem[];
  coinSide: CoinSide;
  firstTo: 3 | 5;
  diceColors: [DiceColor, DiceColor];
  grantGemsToOwner: boolean;
}

interface OwnerPanelViewProps {
  user: UserProfile;
  isCallerOwner?: boolean;
  callerEmail?: string | null;
  petRapTotal: number;
  liveRapPets: PetItem[];
  rapSource: 'biggames' | 'fallback';
  rooms: DiceRoom[];
  coinflips?: CoinflipGame[];
  activeJackpot?: JackpotRound | null;
  allUsers: UserProfile[];
  allTrades: TradeRequest[];
  siteConfig: SiteConfig;
  taxTreasury: TaxTreasuryState;
  getFirebaseToken?: () => Promise<string | null>;
  getAuthHeaders?: () => Promise<Record<string, string>>;
  onUpdateSiteConfig: (next: SiteConfig) => Promise<void>;
  onProcessTrade: (trade: TradeRequest, action: 'in_trade' | 'completed' | 'declined') => Promise<void>;
  onAdjustUserGems: (targetUid: string, delta: number, reason: string) => Promise<void>;
  onSpawnPetForUser: (targetUid: string, pet: PetItem) => Promise<void>;
  onRemoveUserPet: (targetUid: string, petId: string) => Promise<void>;
  onUpdateUserRolePermissions: (
    targetUid: string,
    role: UserRole,
    permissions: UserPermissions
  ) => Promise<void>;
  onMuteUser: (
    targetUid: string,
    muted: boolean,
    durationMinutes: number,
    reason: string
  ) => Promise<void>;
  onBanUser: (targetUid: string, banned: boolean, reason: string) => Promise<void>;
  onWarnUser: (
    targetUid: string,
    reason: string,
    sendDiscordDm: boolean
  ) => Promise<{ ok: boolean; note: string }>;
  onTakeTaxToOwner: (gems: number, petIds: string[]) => Promise<void>;
  onGiveawayFromTax: (
    targetUid: string,
    gems: number,
    petIds: string[],
    announce: boolean
  ) => Promise<void>;
  onCreateTaxEvent: (code: string, eventTitle: string, gemAmount: number) => Promise<void>;
  onBroadcastChat: (text: string) => Promise<void>;
  onClearChat: () => Promise<void>;
  onDeleteRoom: (roomId: string) => Promise<void>;
  onAddPromoCode: (code: string, amount: number) => Promise<void>;
  onPostTestBotMatch?: (payload: TestBotPostPayload) => Promise<{ ok: boolean; message: string }>;
  onClearTestBotMatches?: () => Promise<number>;
  onJoinBotDiceRoom?: (room: DiceRoom) => void;
  onJoinBotCoinflip?: (game: CoinflipGame) => void;
  onOpenJackpotTab?: () => void;
  rainPool?: RainPoolState;
  onStartRain?: (potGems: number, durationMinutes: number) => Promise<{ ok: boolean; message: string }>;
  onStopRain?: () => Promise<void>;
  onlineCount?: number;
  onlineUids?: string[];
  storageDiagnostics?: StorageDiagnostics | null;
  onExportBackup?: () => Promise<void>;
  onImportBackup?: (rawJson: string) => Promise<{ usersCount: number; tradesCount: number; promoCodesCount: number }>;
}

type PanelTab = 'test-bot' | 'users' | 'trades' | 'tax' | 'broadcast';

const BOT_COLOR_DOT: Record<DiceColor, string> = {
  Red: 'bg-rose-500',
  Green: 'bg-emerald-500',
  Purple: 'bg-purple-500',
  Blue: 'bg-sky-500',
  Gold: 'bg-amber-400',
  Cyan: 'bg-cyan-400',
};

export function OwnerPanelView({
  user,
  isCallerOwner = false,
  callerEmail = null,
  petRapTotal,
  liveRapPets,
  rapSource,
  rooms,
  coinflips = [],
  activeJackpot = null,
  allUsers,
  allTrades,
  siteConfig,
  taxTreasury,
  getFirebaseToken,
  getAuthHeaders,
  onUpdateSiteConfig,
  onProcessTrade,
  onAdjustUserGems,
  onSpawnPetForUser,
  onRemoveUserPet,
  onUpdateUserRolePermissions,
  onMuteUser,
  onBanUser,
  onWarnUser,
  onTakeTaxToOwner,
  onGiveawayFromTax,
  onCreateTaxEvent,
  onBroadcastChat,
  onClearChat,
  onDeleteRoom,
  onAddPromoCode,
  onPostTestBotMatch,
  onClearTestBotMatches,
  onJoinBotDiceRoom,
  onJoinBotCoinflip,
  onOpenJackpotTab,
  rainPool,
  onStartRain,
  onStopRain,
  onlineCount = 1,
  onlineUids = [],
  storageDiagnostics = null,
  onExportBackup,
  onImportBackup,
}: OwnerPanelViewProps) {
  const callerRole = getEffectiveRole(user, callerEmail);
  const effectiveIsOwner = isCallerOwner || callerRole === 'Owner';
  const canManageRoles =
    effectiveIsOwner || hasStaffCapability(user, 'canManageRoles', callerEmail);
  const canManageInventory =
    effectiveIsOwner || hasStaffCapability(user, 'canManageInventory', callerEmail);
  const canManageTrades =
    effectiveIsOwner || hasStaffCapability(user, 'canManageTrades', callerEmail);
  const canMute = effectiveIsOwner || hasStaffCapability(user, 'canMute', callerEmail);
  const canWarn = effectiveIsOwner || hasStaffCapability(user, 'canWarn', callerEmail);
  const canBan = effectiveIsOwner || hasStaffCapability(user, 'canBan', callerEmail);

  const [activeTab, setActiveTab] = useState<PanelTab>(effectiveIsOwner ? 'test-bot' : 'users');

  // Test Bot Builder State (Owner Only)
  const [botGameType, setBotGameType] = useState<TestBotGameType>('coinflip');
  const [botName, setBotName] = useState('VaultBot_99');
  const [botGemInput, setBotGemInput] = useState('1000000000');
  const [botCoinSide, setBotCoinSide] = useState<CoinSide>('Ruby');
  const [botFirstTo, setBotFirstTo] = useState<3 | 5>(3);
  const [botDiceColors, setBotDiceColors] = useState<[DiceColor, DiceColor]>(['Red', 'Gold']);
  const [botSelectedPets, setBotSelectedPets] = useState<PetItem[]>([]);
  const [botPetQuery, setBotPetQuery] = useState('');
  const [grantGemsToOwner, setGrantGemsToOwner] = useState(true);
  const [botBusy, setBotBusy] = useState(false);
  const [botFeedback, setBotFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Users & Inspector State
  const [targetUid, setTargetUid] = useState(user.uid);
  const [userSearch, setUserSearch] = useState('');
  const [inspectorTab, setInspectorTab] = useState<'roles' | 'inventory' | 'moderation'>('roles');
  const [customGems, setCustomGems] = useState('1000000000');
  const [petSearch, setPetSearch] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('Player');
  const [editPerms, setEditPerms] = useState<UserPermissions>(getRoleDefaultPermissions('Player'));
  const [roleBusy, setRoleBusy] = useState(false);
  const [roleNotice, setRoleNotice] = useState<string | null>(null);
  const [muteDuration, setMuteDuration] = useState<number>(60);
  const [muteReason, setMuteReason] = useState('');
  const [banReason, setBanReason] = useState('');
  const [warnReason, setWarnReason] = useState('');
  const [warnSendDiscord, setWarnSendDiscord] = useState(true);
  const [modBusy, setModBusy] = useState(false);
  const [modNotice, setModNotice] = useState<string | null>(null);

  // Trades, Holder & Discord Bot State
  const [holderInput, setHolderInput] = useState(siteConfig.holderRobloxUsername);
  const [serverUrlInput, setServerUrlInput] = useState(siteConfig.tradeServerUrl);
  const [configSavedNotice, setConfigSavedNotice] = useState<string | null>(null);
  const [robloxConfig, setRobloxConfig] = useState<{
    openCloudConfigured: boolean;
    cookieConfigured: boolean;
  } | null>(null);
  const [botStatus, setBotStatus] = useState<DiscordBotStatus | null>(null);
  const [botLoading, setBotLoading] = useState(false);
  const [botUpdating, setBotUpdating] = useState(false);

  // Tax Vault State (Owner Only)
  const [taxTab, setTaxTab] = useState<'take' | 'giveaway' | 'event'>('take');
  const [taxGemsInput, setTaxGemsInput] = useState('0');
  const [selectedTaxPetIds, setSelectedTaxPetIds] = useState<string[]>([]);
  const [giveawayTargetUid, setGiveawayTargetUid] = useState(user.uid);
  const [giveawayAnnounce, setGiveawayAnnounce] = useState(true);
  const [eventTitleInput, setEventTitleInput] = useState('99flip Tax Drop Event');
  const [eventCodeInput, setEventCodeInput] = useState('');
  const [eventGemsInput, setEventGemsInput] = useState('1000000');
  const [taxBusy, setTaxBusy] = useState(false);
  const [taxNotice, setTaxNotice] = useState<string | null>(null);

  // Broadcast, Rain & Promo State
  const [announcement, setAnnouncement] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [promoAmount, setPromoAmount] = useState('250000000');
  const [promoNotice, setPromoNotice] = useState<string | null>(null);
  const [rainPotInput, setRainPotInput] = useState('250000000');
  const [rainDurationInput, setRainDurationInput] = useState<number>(15);
  const [rainBusy, setRainBusy] = useState(false);
  const [rainFeedback, setRainFeedback] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupNotice, setBackupNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const onlineUidSet = useMemo(() => new Set(onlineUids), [onlineUids]);

  useEffect(() => {
    if (!effectiveIsOwner && (activeTab === 'test-bot' || activeTab === 'tax')) {
      setActiveTab('users');
    }
  }, [effectiveIsOwner, activeTab]);

  const resolveHeaders = useCallback(async (): Promise<Record<string, string>> => {
    if (getAuthHeaders) return getAuthHeaders();
    if (getFirebaseToken) {
      const token = await getFirebaseToken();
      if (token) return { Authorization: `Bearer ${token}` };
    }
    return {};
  }, [getAuthHeaders, getFirebaseToken]);

  const loadDiscordBotStatus = useCallback(async () => {
    setBotLoading(true);
    try {
      const headers = await resolveHeaders();
      const res = await fetch('/api/discord/bot-status', {
        credentials: 'include',
        headers,
      });
      if (res.ok) {
        const data = (await res.json()) as DiscordBotStatus;
        setBotStatus(data);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setBotLoading(false);
    }
  }, [resolveHeaders]);

  useEffect(() => {
    setHolderInput(siteConfig.holderRobloxUsername);
    setServerUrlInput(siteConfig.tradeServerUrl);
  }, [siteConfig.holderRobloxUsername, siteConfig.tradeServerUrl]);

  useEffect(() => {
    fetch('/api/roblox/config-status')
      .then((r) => r.json())
      .then((d) => setRobloxConfig(d))
      .catch(() => {});
  }, []);

  useEffect(() => {
    void loadDiscordBotStatus();
  }, [loadDiscordBotStatus]);

  useEffect(() => {
    if (allUsers.length > 0 && !allUsers.some((u) => u.uid === giveawayTargetUid)) {
      const nonOwner = allUsers.find((u) => u.uid !== user.uid);
      setGiveawayTargetUid(nonOwner?.uid || allUsers[0].uid);
    }
  }, [allUsers, giveawayTargetUid, user.uid]);

  const directoryUsers = useMemo(() => {
    const map = new Map<string, UserProfile>();
    map.set(user.uid, user);
    for (const u of allUsers) map.set(u.uid, u);
    return Array.from(map.values());
  }, [allUsers, user]);

  const filteredDirectoryUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return directoryUsers.filter((u) => {
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        u.robloxUsername.toLowerCase().includes(q) ||
        (u.discordUsername || '').toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q) ||
        getEffectiveRole(u).toLowerCase().includes(q)
      );
    });
  }, [directoryUsers, userSearch]);

  const filteredPets = useMemo(() => {
    const q = petSearch.trim().toLowerCase();
    return liveRapPets
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.rarity.toLowerCase().includes(q))
      .slice(0, 14);
  }, [liveRapPets, petSearch]);

  const filteredBotPets = useMemo(() => {
    const q = botPetQuery.trim().toLowerCase();
    return liveRapPets
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.rarity.toLowerCase().includes(q))
      .slice(0, 10);
  }, [liveRapPets, botPetQuery]);

  const activeQueueTrades = allTrades.filter(
    (t) => t.status === 'pending' || t.status === 'in_trade'
  );

  const activeBotRooms = useMemo(
    () => rooms.filter((r) => isBotMatch(r) && r.status === 'waiting'),
    [rooms]
  );
  const activeBotCoinflips = useMemo(
    () => coinflips.filter((c) => isBotMatch(c) && c.status === 'waiting'),
    [coinflips]
  );
  const activeBotJackpotEntries = useMemo(
    () => (activeJackpot ? activeJackpot.entries.filter((e) => isBotUid(e.uid)) : []),
    [activeJackpot]
  );
  const totalBotMatches =
    activeBotRooms.length + activeBotCoinflips.length + (activeBotJackpotEntries.length > 0 ? 1 : 0);

  const selectedTarget = directoryUsers.find((u) => u.uid === targetUid) || user;

  useEffect(() => {
    const nextRole = getEffectiveRole(selectedTarget);
    setEditRole(nextRole);
    setEditPerms({
      ...getRoleDefaultPermissions(nextRole),
      ...(selectedTarget.permissions || {}),
    });
    setRoleNotice(null);
    setModNotice(null);
  }, [selectedTarget.uid, selectedTarget.role, selectedTarget.rank, selectedTarget.permissions]);

  const taxPetRapTotal = useMemo(
    () => taxTreasury.pets.reduce((sum, p) => sum + (Number(p.value) || 0), 0),
    [taxTreasury.pets]
  );

  const botGemValue = Math.max(0, Math.round(Number(botGemInput) || 0));
  const botPetsValue = botSelectedPets.reduce((s, p) => s + p.value, 0);
  const botTotalWager = botGemValue + botPetsValue;

  const handleToggleBotPet = (pet: PetItem) => {
    playClick();
    setBotSelectedPets((prev) => {
      if (prev.some((p) => p.id === pet.id)) {
        return prev.filter((p) => p.id !== pet.id);
      }
      if (prev.length >= 4) return prev;
      return [...prev, pet];
    });
  };

  const handleToggleBotDiceColor = (color: DiceColor) => {
    playClick();
    setBotDiceColors((prev) => {
      if (prev.includes(color)) return prev;
      return [prev[1], color];
    });
  };

  const handlePostTestBotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveIsOwner || !onPostTestBotMatch || botBusy) return;
    if (botTotalWager <= 0) {
      setBotFeedback({ ok: false, text: 'Enter Gems or attach at least 1 pet for the bot wager.' });
      return;
    }
    setBotBusy(true);
    setBotFeedback(null);
    try {
      const res = await onPostTestBotMatch({
        gameType: botGameType,
        botName: sanitizeBotDisplayName(botName),
        gemAmount: botGemValue,
        pets: botSelectedPets,
        coinSide: botCoinSide,
        firstTo: botFirstTo,
        diceColors: botDiceColors,
        grantGemsToOwner,
      });
      setBotFeedback({ ok: res.ok, text: res.message });
      if (res.ok) {
        if (grantGemsToOwner) playGemGrant();
        else playSuccessChime();
      }
    } finally {
      setBotBusy(false);
    }
  };

  const handleQuickGiveSelfGems = async (amount: number, label: string) => {
    if (!effectiveIsOwner) return;
    playGemGrant();
    await onAdjustUserGems(user.uid, amount, `Owner Test Bot Self-Grant (${label})`);
    setBotFeedback({ ok: true, text: `Added ${formatGems(amount)} Gems to @${user.username}.` });
  };

  const handleClearBotMatchesClick = async () => {
    if (!effectiveIsOwner || !onClearTestBotMatches || botBusy) return;
    playClick();
    setBotBusy(true);
    try {
      const cleared = await onClearTestBotMatches();
      setBotFeedback({
        ok: true,
        text:
          cleared > 0
            ? `Cleared ${cleared} active Test Bot match${cleared === 1 ? '' : 'es'}.`
            : 'No waiting Test Bot matches to clear.',
      });
    } finally {
      setBotBusy(false);
    }
  };

  const handleToggleTicketVisibility = async () => {
    if (!botStatus) return;
    setBotUpdating(true);
    try {
      const headers = await resolveHeaders();
      const nextOwnerOnly = !botStatus.ownerOnlyTickets;
      const res = await fetch('/api/discord/bot-settings', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ ownerOnlyTickets: nextOwnerOnly }),
      });
      if (res.ok) {
        setBotStatus((prev) => (prev ? { ...prev, ownerOnlyTickets: nextOwnerOnly } : prev));
      }
    } finally {
      setBotUpdating(false);
    }
  };

  const handleSaveHolderConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateSiteConfig({
      ...siteConfig,
      holderRobloxUsername: holderInput.trim() || 'littlechimp_og',
      tradeServerUrl: serverUrlInput.trim(),
    });
    setConfigSavedNotice('Saved Holder Roblox username & private server URL.');
    setTimeout(() => setConfigSavedNotice(null), 3000);
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = announcement.trim();
    if (!text) return;
    await onBroadcastChat(text);
    setAnnouncement('');
    playSuccessChime();
  };

  const toggleTaxPet = (id: string) => {
    setSelectedTaxPetIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handlePickRandomWinner = () => {
    const pool = directoryUsers.filter((u) => u.uid !== user.uid);
    const candidates = pool.length > 0 ? pool : directoryUsers;
    if (candidates.length === 0) return;
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    setGiveawayTargetUid(picked.uid);
  };

  const handleTakeTaxSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (taxBusy) return;
    const gemsAmt = Math.max(0, Math.min(taxTreasury.gems, Math.round(Number(taxGemsInput) || 0)));
    const validPetIds = selectedTaxPetIds.filter((id) => taxTreasury.pets.some((p) => p.id === id));
    if (gemsAmt <= 0 && validPetIds.length === 0) return;
    setTaxBusy(true);
    try {
      await onTakeTaxToOwner(gemsAmt, validPetIds);
      setTaxGemsInput('0');
      setSelectedTaxPetIds([]);
      setTaxNotice(`Transferred ${formatGems(gemsAmt)} Gems & ${validPetIds.length} Pet(s) to your Vault.`);
    } finally {
      setTaxBusy(false);
    }
  };

  const handleGiveawaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (taxBusy || !giveawayTargetUid) return;
    const gemsAmt = Math.max(0, Math.min(taxTreasury.gems, Math.round(Number(taxGemsInput) || 0)));
    const validPetIds = selectedTaxPetIds.filter((id) => taxTreasury.pets.some((p) => p.id === id));
    if (gemsAmt <= 0 && validPetIds.length === 0) return;
    setTaxBusy(true);
    try {
      await onGiveawayFromTax(giveawayTargetUid, gemsAmt, validPetIds, giveawayAnnounce);
      const winner = directoryUsers.find((u) => u.uid === giveawayTargetUid);
      setTaxGemsInput('0');
      setSelectedTaxPetIds([]);
      setTaxNotice(`Sent giveaway to @${winner?.username || 'Player'} from Tax Inventory!`);
    } finally {
      setTaxBusy(false);
    }
  };

  const handleCreateEventSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (taxBusy) return;
    const code = eventCodeInput.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const title = eventTitleInput.trim() || '99flip Tax Event';
    const gemsAmt = Math.max(0, Math.min(taxTreasury.gems, Math.round(Number(eventGemsInput) || 0)));
    if (!code || gemsAmt <= 0) return;
    setTaxBusy(true);
    try {
      await onCreateTaxEvent(code, title, gemsAmt);
      setEventCodeInput('');
      setTaxNotice(`Event "${title}" launched! Promo code ${code} (${formatGems(gemsAmt)} Gems) funded from Tax Inventory.`);
    } finally {
      setTaxBusy(false);
    }
  };

  const handleSaveRolePermissions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageRoles || roleBusy) return;
    setRoleBusy(true);
    setRoleNotice(null);
    try {
      await onUpdateUserRolePermissions(selectedTarget.uid, editRole, editPerms);
      setRoleNotice(`Saved role "${editRole}" & permissions for @${selectedTarget.username}.`);
    } catch (err) {
      setRoleNotice(err instanceof Error ? err.message : 'Failed to update role.');
    } finally {
      setRoleBusy(false);
    }
  };

  const handleMuteToggle = async (muteState: boolean) => {
    if (!canMute || modBusy) return;
    setModBusy(true);
    setModNotice(null);
    try {
      await onMuteUser(selectedTarget.uid, muteState, muteDuration, muteReason.trim());
      setModNotice(
        muteState
          ? `Muted @${selectedTarget.username}${muteDuration > 0 ? ` for ${muteDuration}m` : ' permanently'}.`
          : `Unmuted @${selectedTarget.username}.`
      );
      if (muteState) setMuteReason('');
    } catch (err) {
      setModNotice(err instanceof Error ? err.message : 'Mute action failed.');
    } finally {
      setModBusy(false);
    }
  };

  const handleBanToggle = async (banState: boolean) => {
    if (!canBan || modBusy) return;
    setModBusy(true);
    setModNotice(null);
    try {
      await onBanUser(selectedTarget.uid, banState, banReason.trim());
      setModNotice(
        banState ? `Banned @${selectedTarget.username}.` : `Unbanned @${selectedTarget.username}.`
      );
      if (banState) setBanReason('');
    } catch (err) {
      setModNotice(err instanceof Error ? err.message : 'Ban action failed.');
    } finally {
      setModBusy(false);
    }
  };

  const handleSendWarningSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWarn || modBusy || !warnReason.trim()) return;
    setModBusy(true);
    setModNotice(null);
    try {
      const result = await onWarnUser(selectedTarget.uid, warnReason.trim(), warnSendDiscord);
      setModNotice(result.note);
      if (result.ok) setWarnReason('');
    } catch (err) {
      setModNotice(err instanceof Error ? err.message : 'Failed to issue warning.');
    } finally {
      setModBusy(false);
    }
  };

  const selectedTargetPetRap = selectedTarget.inventory.reduce(
    (sum, p) => sum + (Number(p.value) || 0),
    0
  );
  const selectedTargetMuted = isUserActivelyMuted(selectedTarget);

  const visibleTabs: Array<{
    id: PanelTab;
    label: string;
    badge?: string | number;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    ...(effectiveIsOwner
      ? [
          {
            id: 'test-bot' as const,
            label: 'Test Bot',
            badge: totalBotMatches > 0 ? totalBotMatches : 'Owner',
            icon: Bot,
          },
        ]
      : []),
    { id: 'users', label: 'Users & Roles', badge: directoryUsers.length, icon: Users },
    ...(canManageTrades
      ? [
          {
            id: 'trades' as const,
            label: 'Trades & Bot',
            badge: activeQueueTrades.length > 0 ? activeQueueTrades.length : undefined,
            icon: ArrowLeftRight,
          },
        ]
      : []),
    ...(effectiveIsOwner
      ? [
          {
            id: 'tax' as const,
            label: 'Tax Vault',
            badge: taxTreasury.gems > 0 ? formatGems(taxTreasury.gems) : undefined,
            icon: Vault,
          },
        ]
      : []),
    ...(canMute || canManageRoles || effectiveIsOwner
      ? [{ id: 'broadcast' as const, label: 'Broadcast & Rooms', icon: Megaphone }]
      : []),
  ];

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-5 lg:p-6 space-y-5 pb-20 md:pb-8">
      {/* Compact Command Header */}
      <div className="vault-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 border-amber-500/30">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center shadow-lg shadow-amber-950/30">
            <Crown className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display text-lg sm:text-xl font-extrabold text-white">
                {effectiveIsOwner ? 'Owner Command Center' : 'Staff Moderation Desk'}
              </h1>
              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300">
                {effectiveIsOwner ? 'Owner' : callerRole}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Signed in as <strong className="text-amber-300">@{user.username}</strong> · {directoryUsers.length} users ·{' '}
              <span className="text-emerald-300 font-semibold font-mono-num">{Math.max(1, onlineCount)} online now</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-5 font-mono-num text-right">
          <div>
            <p className="text-[10px] uppercase text-emerald-400 font-bold">Online</p>
            <p className="text-sm font-bold text-emerald-300">{Math.max(1, onlineCount)}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase text-amber-400 font-bold">Your Pet RAP</p>
            <p className="text-sm font-bold text-white">{formatGems(petRapTotal)}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase text-sky-400 font-bold">Your Gems</p>
            <p className="text-sm font-bold text-white">{formatGems(user.gems)}</p>
          </div>
        </div>
      </div>

      {/* Primary Section Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {visibleTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                playClick();
                setActiveTab(tab.id);
              }}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border whitespace-nowrap cursor-pointer transition-all ${
                active
                  ? tab.id === 'test-bot'
                    ? 'bg-emerald-500/18 border-emerald-400/50 text-emerald-200 shadow-lg shadow-emerald-950/30'
                    : 'bg-sky-500/18 border-sky-400/50 text-white shadow-lg shadow-sky-950/30'
                  : 'bg-[#0c111d] border-white/[0.08] text-slate-400 hover:text-white hover:border-white/20'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-black/35 text-slate-200">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OWNER-ONLY TEST BOT */}
      {activeTab === 'test-bot' && effectiveIsOwner && (
        <div className="space-y-5 animate-card-enter">
          <div className="vault-card rounded-2xl p-5 sm:p-6 space-y-5 border-emerald-500/30">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center">
                  <Bot className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-display text-base sm:text-lg font-extrabold text-white">
                      Owner Test Bot Sandbox
                    </h2>
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300">
                      <Lock className="w-2.5 h-2.5" />
                      Owner Only
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    Post any bot match, fund yourself gems automatically, and test real PvP animations solo. Hidden from regular players.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {[
                  { label: '+100M Gems', amt: 100_000_000 },
                  { label: '+1B Gems', amt: 1_000_000_000 },
                  { label: '+10B Gems', amt: 10_000_000_000 },
                ].map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => void handleQuickGiveSelfGems(q.amt, q.label)}
                    className="btn-surface px-3 py-1.5 rounded-lg text-[11px] font-mono-num font-bold text-emerald-300 cursor-pointer"
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handlePostTestBotSubmit} className="space-y-4">
              {/* Game Type Selector */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {(
                  [
                    { id: 'coinflip', label: 'Coinflip', icon: Coins },
                    { id: 'classic-dice', label: 'Classic Dice', icon: Dices },
                    { id: 'color-dice', label: 'Color Dice', icon: Palette },
                    { id: 'jackpot', label: 'Jackpot Vault', icon: Sparkles },
                  ] as const
                ).map((g) => {
                  const Icon = g.icon;
                  const active = botGameType === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        playClick();
                        setBotGameType(g.id);
                      }}
                      className={`p-3 rounded-xl border text-left flex items-center gap-2.5 cursor-pointer transition-all ${
                        active
                          ? 'bg-emerald-500/15 border-emerald-400/60 text-white shadow-md shadow-emerald-950/30'
                          : 'bg-[#080c14] border-white/[0.07] text-slate-400 hover:text-white'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-emerald-400' : ''}`} />
                      <span className="text-xs font-bold">{g.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-3 rounded-xl bg-[#080c14] border border-white/[0.07] p-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Bot Display Name
                    </label>
                    <input
                      type="text"
                      value={botName}
                      onChange={(e) => setBotName(e.target.value)}
                      placeholder="VaultBot_99"
                      maxLength={24}
                      className="w-full bg-[#0d1322] border border-white/[0.08] rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-400"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-slate-300">
                        Bot Gem Wager
                      </label>
                      <span className="font-mono-num text-[11px] text-emerald-300 font-bold">
                        {formatGems(botGemValue)}
                      </span>
                    </div>
                    <input
                      type="number"
                      min={0}
                      value={botGemInput}
                      onChange={(e) => setBotGemInput(e.target.value)}
                      className="w-full bg-[#0d1322] border border-white/[0.08] rounded-xl px-3.5 py-2 text-xs font-mono-num text-white focus:outline-none focus:border-emerald-400"
                    />
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {[
                        { label: '0', val: 0 },
                        { label: '10M', val: 10_000_000 },
                        { label: '100M', val: 100_000_000 },
                        { label: '1B', val: 1_000_000_000 },
                        { label: '10B', val: 10_000_000_000 },
                      ].map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => {
                            playClick();
                            setBotGemInput(String(p.val));
                          }}
                          className="btn-surface px-2.5 py-1 rounded-lg text-[11px] font-mono-num font-bold text-slate-200 cursor-pointer"
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {botGameType === 'coinflip' && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                        Bot Coin Side (You join opposite side)
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {(['Ruby', 'Sapphire'] as const).map((side) => (
                          <button
                            key={side}
                            type="button"
                            onClick={() => {
                              playClick();
                              setBotCoinSide(side);
                            }}
                            className={`py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                              botCoinSide === side
                                ? side === 'Ruby'
                                  ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                                  : 'bg-sky-500/20 border-sky-400 text-sky-200'
                                : 'bg-[#0d1322] border-white/[0.07] text-slate-400'
                            }`}
                          >
                            {side === 'Ruby' ? 'Heads (Ruby)' : 'Tails (Sapphire)'}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {(botGameType === 'classic-dice' || botGameType === 'color-dice') && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-300">Match Target</span>
                        <div className="flex gap-2">
                          {([3, 5] as const).map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => {
                                playClick();
                                setBotFirstTo(n);
                              }}
                              className={`px-3 py-1 rounded-lg border text-xs font-bold cursor-pointer ${
                                botFirstTo === n
                                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                  : 'bg-[#0d1322] border-white/[0.07] text-slate-400'
                              }`}
                            >
                              First to {n}
                            </button>
                          ))}
                        </div>
                      </div>

                      {botGameType === 'color-dice' && (
                        <div>
                          <span className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                            Bot&apos;s 2 Dice Colors
                          </span>
                          <div className="grid grid-cols-3 gap-1.5">
                            {DICE_COLORS.map((c) => {
                              const picked = botDiceColors.includes(c);
                              return (
                                <button
                                  key={c}
                                  type="button"
                                  onClick={() => handleToggleBotDiceColor(c)}
                                  className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer ${
                                    picked
                                      ? 'bg-purple-500/20 border-purple-400 text-white'
                                      : 'bg-[#0d1322] border-white/[0.07] text-slate-400'
                                  }`}
                                >
                                  <span className={`w-2 h-2 rounded-full ${BOT_COLOR_DOT[c]}`} />
                                  <span>{c}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Optional Bot Pets Selector */}
                <div className="space-y-3 rounded-xl bg-[#080c14] border border-white/[0.07] p-4 flex flex-col">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-300">
                      Optional Bot PS99 Pets ({botSelectedPets.length}/4)
                    </span>
                    {botSelectedPets.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setBotSelectedPets([])}
                        className="text-[11px] text-rose-400 hover:underline cursor-pointer"
                      >
                        Clear Pets
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={botPetQuery}
                      onChange={(e) => setBotPetQuery(e.target.value)}
                      placeholder="Attach Huge/Titanic pets to bot..."
                      className="w-full bg-[#0d1322] border border-white/[0.08] rounded-xl pl-8 pr-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-400"
                    />
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1 flex-1">
                    {filteredBotPets.map((pet) => {
                      const active = botSelectedPets.some((p) => p.id === pet.id);
                      return (
                        <button
                          key={`botpet-${pet.id}`}
                          type="button"
                          onClick={() => handleToggleBotPet(pet)}
                          className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-left cursor-pointer ${
                            active
                              ? 'bg-emerald-500/15 border-emerald-400/60 text-white'
                              : 'bg-[#0d1322] border-white/[0.06] text-slate-300 hover:border-white/20'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <PetThumbnail pet={pet} sizeClass="w-7 h-7" />
                            <div className="min-w-0">
                              <p className="text-[11px] font-semibold truncate">{pet.name}</p>
                              <p className="font-mono-num text-[10px] text-amber-300">
                                {formatGems(pet.value)} RAP
                              </p>
                            </div>
                          </div>
                          {active && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Submit Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.07]">
                <label className="inline-flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={grantGemsToOwner}
                    onChange={(e) => setGrantGemsToOwner(e.target.checked)}
                    className="rounded border-slate-600 bg-[#080c14] accent-emerald-500"
                  />
                  <span>
                    Also give me <strong className="font-mono-num text-emerald-300">{formatGems(botTotalWager)}</strong> Gems to join immediately
                  </span>
                </label>

                <div className="flex items-center gap-2.5">
                  {totalBotMatches > 0 && onClearTestBotMatches && (
                    <button
                      type="button"
                      disabled={botBusy}
                      onClick={() => void handleClearBotMatchesClick()}
                      className="btn-ruby px-4 py-2.5 rounded-xl text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Clear Bot Matches ({totalBotMatches})</span>
                    </button>
                  )}

                  <button
                    type="submit"
                    disabled={botBusy || botTotalWager <= 0}
                    className="btn-emerald px-5 py-2.5 rounded-xl text-xs font-extrabold text-slate-950 inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Bot className="w-4 h-4" />
                    <span>{botBusy ? 'Posting...' : `Post Bot Match (${formatGems(botTotalWager)})`}</span>
                  </button>
                </div>
              </div>

              {botFeedback && (
                <div
                  className={`rounded-xl px-4 py-2.5 border text-xs font-semibold ${
                    botFeedback.ok
                      ? 'bg-emerald-500/12 border-emerald-500/40 text-emerald-300'
                      : 'bg-rose-500/12 border-rose-500/40 text-rose-300'
                  }`}
                >
                  {botFeedback.text}
                </div>
              )}
            </form>
          </div>

          {/* Active Test Bot Matches Ready to Join */}
          <div className="vault-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-white">
                Waiting Test Bot Matches ({totalBotMatches})
              </h3>
              <span className="text-[11px] text-slate-400">
                Visible only to Owner — click Join Now to test animations
              </span>
            </div>

            {totalBotMatches === 0 ? (
              <p className="text-xs text-slate-400 py-3">
                No waiting Test Bot matches right now. Post one above to test Coinflip, Dice Duels, or Jackpot.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {activeBotCoinflips.map((cf) => (
                  <div
                    key={cf.id}
                    className="rounded-xl bg-[#080c14] border border-emerald-500/25 px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">
                        Coinflip · {cf.leftPlayer.username} ({cf.creatorSide})
                      </p>
                      <p className="text-[11px] font-mono-num text-emerald-300">
                        {formatGems(cf.leftPlayer.wagerValue)} Gems
                      </p>
                    </div>
                    {onJoinBotCoinflip && (
                      <button
                        type="button"
                        onClick={() => {
                          playClick();
                          onJoinBotCoinflip(cf);
                        }}
                        className="btn-emerald px-3 py-1.5 rounded-lg text-[11px] font-extrabold text-slate-950 inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Play className="w-3 h-3" />
                        <span>Join</span>
                      </button>
                    )}
                  </div>
                ))}

                {activeBotRooms.map((room) => (
                  <div
                    key={room.id}
                    className="rounded-xl bg-[#080c14] border border-sky-500/25 px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">
                        {(room.mode || 'classic') === 'color' ? 'Color Dice' : 'Classic Dice'} · {room.leftPlayer.username}
                      </p>
                      <p className="text-[11px] font-mono-num text-sky-300">
                        {formatGems(room.leftPlayer.wagerValue)} · First to {room.firstTo}
                      </p>
                    </div>
                    {onJoinBotDiceRoom && (
                      <button
                        type="button"
                        onClick={() => {
                          playClick();
                          onJoinBotDiceRoom(room);
                        }}
                        className="btn-primary px-3 py-1.5 rounded-lg text-[11px] font-bold text-white inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Play className="w-3 h-3" />
                        <span>Join</span>
                      </button>
                    )}
                  </div>
                ))}

                {activeBotJackpotEntries.length > 0 && activeJackpot && (
                  <div className="rounded-xl bg-[#080c14] border border-amber-500/25 px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">
                        Jackpot Vault · {activeBotJackpotEntries.length} bot entr{activeBotJackpotEntries.length === 1 ? 'y' : 'ies'}
                      </p>
                      <p className="text-[11px] font-mono-num text-amber-300">
                        Pot: {formatGems(activeJackpot.totalValue)} Gems
                      </p>
                    </div>
                    {onOpenJackpotTab && (
                      <button
                        type="button"
                        onClick={() => {
                          playClick();
                          onOpenJackpotTab();
                        }}
                        className="btn-gold px-3 py-1.5 rounded-lg text-[11px] font-extrabold text-slate-950 inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Play className="w-3 h-3" />
                        <span>Open Vault</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: USERS, ROLES, INVENTORY & MODERATION */}
      {activeTab === 'users' && (
        <section className="vault-card rounded-2xl p-5 space-y-4 animate-card-enter">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left: Users List */}
            <div className="lg:col-span-5 space-y-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search user, @discord, role, or UID..."
                  className="w-full bg-[#080c14] border border-white/[0.08] rounded-xl pl-8 pr-3 py-2 text-xs text-white focus:outline-none focus:border-sky-500"
                />
              </div>

              <div className="max-h-[470px] overflow-y-auto space-y-1.5 pr-1">
                {filteredDirectoryUsers.length === 0 ? (
                  <div className="rounded-xl bg-[#080c14] border border-white/[0.06] p-4 text-center text-xs text-slate-400">
                    No users matched your search.
                  </div>
                ) : (
                  filteredDirectoryUsers.map((u) => {
                    const uRole = getEffectiveRole(u);
                    const isSelected = u.uid === selectedTarget.uid;
                    const uMuted = isUserActivelyMuted(u);
                    const uOnline = onlineUidSet.has(u.uid) || u.uid === user.uid;
                    const uLevel = Math.max(1, u.level || computeLevelProgress(u.totalWagered || 0).level);
                    const providerTag =
                      u.authProvider === 'discord' || u.uid.startsWith('discord_')
                        ? 'Discord'
                        : u.authProvider === 'roblox' || u.uid.startsWith('roblox_')
                          ? 'Roblox'
                          : 'Google';
                    return (
                      <button
                        key={u.uid}
                        type="button"
                        onClick={() => setTargetUid(u.uid)}
                        className={`w-full text-left rounded-xl p-2.5 border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                          isSelected
                            ? 'bg-sky-500/15 border-sky-400/60 text-white'
                            : 'bg-[#080c14] border-white/[0.06] hover:border-white/20 text-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="relative shrink-0">
                            <AvatarImage src={u.avatarUrl} username={u.username} sizeClass="w-8 h-8" />
                            {uOnline && (
                              <span
                                title="Online now"
                                className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#080c14]"
                              />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-bold truncate">@{u.username}</span>
                              <span className="text-[9px] font-mono-num font-bold px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-200">
                                Lvl {uLevel}
                              </span>
                              <span
                                className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${
                                  uRole === 'Owner'
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : uRole === 'Admin'
                                      ? 'bg-rose-500/20 text-rose-300'
                                      : uRole === 'Moderator' || uRole === 'Helper'
                                        ? 'bg-sky-500/20 text-sky-300'
                                        : 'bg-slate-800 text-slate-400'
                                }`}
                              >
                                {uRole}
                              </span>
                              {u.isBanned && (
                                <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-rose-600/30 text-rose-300">
                                  BANNED
                                </span>
                              )}
                              {uMuted && (
                                <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-600/30 text-amber-200">
                                  MUTED
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] text-slate-400 truncate font-mono-num">
                              {providerTag}
                              {u.discordUsername ? ` · Discord @${u.discordUsername}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="text-right font-mono-num shrink-0">
                          <p className="text-[11px] font-bold text-sky-300">{formatGems(u.gems)}</p>
                          <p className="text-[10px] text-slate-400">
                            {u.inventory.length} pet{u.inventory.length === 1 ? '' : 's'}
                          </p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right: Inspector */}
            <div className="lg:col-span-7 rounded-xl bg-[#080c14] border border-white/[0.07] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.07]">
                <div className="flex items-center gap-3 min-w-0">
                  <AvatarImage
                    src={selectedTarget.avatarUrl}
                    username={selectedTarget.username}
                    sizeClass="w-10 h-10"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-bold text-white truncate">
                        @{selectedTarget.username}
                      </p>
                      <span className="text-[10px] font-mono-num font-bold px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-200">
                        Lvl {Math.max(1, selectedTarget.level || computeLevelProgress(selectedTarget.totalWagered || 0).level)}
                      </span>
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">
                        {getEffectiveRole(selectedTarget)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 truncate font-mono-num">
                      UID: {selectedTarget.uid}
                      {selectedTarget.discordUsername
                        ? ` · Discord: @${selectedTarget.discordUsername}`
                        : ''}
                    </p>
                  </div>
                </div>

                <div className="text-right font-mono-num text-xs">
                  <p className="text-sky-300 font-bold">{formatGems(selectedTarget.gems)} Gems</p>
                  <p className="text-amber-300">
                    {selectedTarget.inventory.length} Pets · {formatGems(selectedTargetPetRap)} RAP
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'roles', label: 'Roles & Permissions', icon: UserCog },
                    {
                      id: 'inventory',
                      label: `Gems & Pets (${selectedTarget.inventory.length})`,
                      icon: Package,
                    },
                    {
                      id: 'moderation',
                      label: `Mute / Ban / Warn (${selectedTarget.warnings?.length || 0})`,
                      icon: ShieldAlert,
                    },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setInspectorTab(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                        inspectorTab === tab.id
                          ? 'bg-sky-500/20 border-sky-500/60 text-sky-200'
                          : 'bg-[#101724] border-white/[0.07] text-slate-400 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {inspectorTab === 'roles' && (
                <form onSubmit={handleSaveRolePermissions} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                        Assigned Role
                      </label>
                      <select
                        value={editRole}
                        disabled={!canManageRoles}
                        onChange={(e) => {
                          const nextR = e.target.value as UserRole;
                          setEditRole(nextR);
                          setEditPerms(getRoleDefaultPermissions(nextR));
                        }}
                        className="w-full bg-[#101724] border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-sky-500 disabled:opacity-50"
                      >
                        {USER_ROLES.filter((r) => r !== 'Owner' || effectiveIsOwner).map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-end">
                      <button
                        type="submit"
                        disabled={!canManageRoles || roleBusy}
                        className="btn-primary w-full disabled:opacity-50 text-white text-xs font-bold px-4 py-2 rounded-xl cursor-pointer"
                      >
                        {roleBusy ? 'Saving...' : 'Save Role & Permissions'}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {PERMISSION_KEYS.map(({ key: capKey, label }) => (
                      <label
                        key={capKey}
                        className="flex items-center gap-2.5 bg-[#101724] border border-white/[0.07] rounded-xl px-3 py-2 text-xs text-slate-200 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          disabled={!canManageRoles || editRole === 'Owner'}
                          checked={Boolean(editPerms[capKey])}
                          onChange={(e) =>
                            setEditPerms((prev) => ({
                              ...prev,
                              [capKey]: e.target.checked,
                            }))
                          }
                          className="rounded border-slate-600 bg-[#080c14]"
                        />
                        <span className="truncate">{label}</span>
                      </label>
                    ))}
                  </div>

                  {!canManageRoles && (
                    <p className="text-[11px] text-amber-300">
                      You do not have permission to edit user roles.
                    </p>
                  )}
                  {roleNotice && <p className="text-xs text-emerald-400">{roleNotice}</p>}
                </form>
              )}

              {inspectorTab === 'inventory' && (
                <div className="space-y-4">
                  {/* Single Unified Gem Adjustment Section */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { label: '+100M', val: 100_000_000 },
                        { label: '+1B', val: 1_000_000_000 },
                        { label: '+10B', val: 10_000_000_000 },
                        { label: '-100M', val: -100_000_000 },
                        { label: '-1B', val: -1_000_000_000 },
                      ].map((btn) => (
                        <button
                          key={`inv-${btn.label}`}
                          type="button"
                          disabled={!canManageInventory}
                          onClick={() =>
                            void onAdjustUserGems(
                              selectedTarget.uid,
                              btn.val,
                              `Owner Gem ${btn.label}`
                            )
                          }
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono-num font-bold border cursor-pointer disabled:opacity-45 ${
                            btn.val >= 0
                              ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/20'
                              : 'bg-rose-500/12 border-rose-500/35 text-rose-300 hover:bg-rose-500/20'
                          }`}
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>

                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!canManageInventory) return;
                        const val = Math.round(Number(customGems));
                        if (!Number.isFinite(val) || val === 0) return;
                        await onAdjustUserGems(
                          selectedTarget.uid,
                          val,
                          'Owner Panel Gem Adjustment'
                        );
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="number"
                        value={customGems}
                        disabled={!canManageInventory}
                        onChange={(e) => setCustomGems(e.target.value)}
                        placeholder="Custom Gem amount..."
                        className="flex-1 bg-[#101724] border border-white/[0.08] rounded-xl px-3 py-1.5 text-xs font-mono-num text-white focus:outline-none focus:border-sky-500"
                      />
                      <button
                        type="submit"
                        disabled={!canManageInventory}
                        className="btn-primary disabled:opacity-45 text-white text-xs font-bold px-3.5 py-1.5 rounded-xl cursor-pointer"
                      >
                        Apply Gems
                      </button>
                    </form>
                  </div>

                  {/* Current Vault Pets */}
                  <div className="space-y-2 border-t border-white/[0.07] pt-3">
                    <span className="text-xs font-semibold text-slate-300 block">
                      Vault Pets ({selectedTarget.inventory.length})
                    </span>
                    {selectedTarget.inventory.length === 0 ? (
                      <p className="text-xs text-slate-500">0 pets in vault.</p>
                    ) : (
                      <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                        {selectedTarget.inventory.map((pet) => (
                          <div
                            key={pet.id}
                            className="flex items-center justify-between gap-2 bg-[#101724] border border-white/[0.06] rounded-xl px-3 py-1.5"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <PetThumbnail pet={pet} sizeClass="w-7 h-7" />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-white truncate">{pet.name}</p>
                                <p className="font-mono-num text-[10px] text-amber-300">
                                  {formatGems(pet.value)} RAP
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={!canManageInventory}
                              onClick={() => void onRemoveUserPet(selectedTarget.uid, pet.id)}
                              className="text-rose-400 hover:text-rose-300 text-[11px] font-semibold cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Spawn PS99 Pet */}
                  <div className="space-y-2 border-t border-white/[0.07] pt-3">
                    <span className="text-xs font-semibold text-slate-300 block">
                      Spawn PS99 Pet → @{selectedTarget.username}
                    </span>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={petSearch}
                        onChange={(e) => setPetSearch(e.target.value)}
                        placeholder="Search Huge or Titanic pet..."
                        className="w-full bg-[#101724] border border-white/[0.08] rounded-xl pl-8 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-sky-500"
                      />
                    </div>
                    <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                      {filteredPets.map((pet) => (
                        <div
                          key={pet.id}
                          className="flex items-center justify-between gap-2 bg-[#101724] border border-white/[0.06] rounded-xl px-2.5 py-1.5"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <PetThumbnail pet={pet} sizeClass="w-7 h-7" />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-white truncate">{pet.name}</p>
                              <p className="font-mono-num text-[10px] text-amber-300">
                                {formatGems(pet.value)} RAP
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={!canManageInventory}
                            onClick={() => void onSpawnPetForUser(selectedTarget.uid, pet)}
                            className="btn-primary inline-flex items-center gap-1 disabled:opacity-45 text-white text-[11px] font-bold px-2.5 py-1 rounded-lg cursor-pointer shrink-0"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Spawn</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {inspectorTab === 'moderation' && (
                <div className="space-y-4">
                  {modNotice && (
                    <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-3 py-2 text-xs text-emerald-300">
                      {modNotice}
                    </div>
                  )}

                  <div className="rounded-xl bg-[#101724] border border-white/[0.06] p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        <MessageSquareOff className="w-3.5 h-3.5 text-amber-400" />
                        <span>Chat Mute</span>
                      </span>
                      {selectedTargetMuted && (
                        <span className="text-[11px] font-semibold text-amber-300">
                          Active ({formatMuteRemaining(selectedTarget.mutedUntilMs)})
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        value={muteDuration}
                        disabled={!canMute}
                        onChange={(e) => setMuteDuration(Number(e.target.value))}
                        className="bg-[#080c14] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value={15}>15 Minutes</option>
                        <option value={60}>1 Hour</option>
                        <option value={1440}>24 Hours</option>
                        <option value={0}>Permanent</option>
                      </select>
                      <input
                        type="text"
                        value={muteReason}
                        disabled={!canMute}
                        onChange={(e) => setMuteReason(e.target.value)}
                        placeholder="Mute reason..."
                        className="bg-[#080c14] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-white"
                      />
                      {selectedTargetMuted ? (
                        <button
                          type="button"
                          disabled={!canMute || modBusy}
                          onClick={() => void handleMuteToggle(false)}
                          className="btn-emerald disabled:opacity-50 text-slate-950 text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                        >
                          Unmute
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!canMute || modBusy}
                          onClick={() => void handleMuteToggle(true)}
                          className="btn-gold disabled:opacity-50 text-slate-950 text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                        >
                          Mute
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#101724] border border-white/[0.06] p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Ban className="w-3.5 h-3.5 text-rose-400" />
                        <span>Account Ban</span>
                      </span>
                      {selectedTarget.isBanned && (
                        <span className="text-[11px] font-semibold text-rose-300">Banned</span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={banReason}
                        disabled={!canBan}
                        onChange={(e) => setBanReason(e.target.value)}
                        placeholder="Ban reason..."
                        className="sm:col-span-2 bg-[#080c14] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-white"
                      />
                      {selectedTarget.isBanned ? (
                        <button
                          type="button"
                          disabled={!canBan || modBusy}
                          onClick={() => void handleBanToggle(false)}
                          className="btn-emerald disabled:opacity-50 text-slate-950 text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                        >
                          Unban
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!canBan || modBusy || getEffectiveRole(selectedTarget) === 'Owner'}
                          onClick={() => void handleBanToggle(true)}
                          className="btn-ruby disabled:opacity-50 text-white text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                        >
                          Ban
                        </button>
                      )}
                    </div>
                  </div>

                  <form
                    onSubmit={handleSendWarningSubmit}
                    className="rounded-xl bg-[#101724] border border-white/[0.06] p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-300" />
                        <span>Warn User</span>
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {selectedTarget.discordUsername
                          ? `Discord: @${selectedTarget.discordUsername}`
                          : 'No Discord linked'}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={warnReason}
                      disabled={!canWarn}
                      onChange={(e) => setWarnReason(e.target.value)}
                      placeholder="Write warning message..."
                      className="w-full bg-[#080c14] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={warnSendDiscord}
                          disabled={!canWarn}
                          onChange={(e) => setWarnSendDiscord(e.target.checked)}
                          className="rounded border-slate-600 bg-[#080c14]"
                        />
                        <span>Send Discord DM</span>
                      </label>
                      <button
                        type="submit"
                        disabled={!canWarn || modBusy || !warnReason.trim()}
                        className="btn-gold inline-flex items-center gap-1.5 disabled:opacity-50 text-slate-950 text-xs font-bold px-3.5 py-1.5 rounded-lg cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Send Warning</span>
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          </div>

          {effectiveIsOwner && (
            <div className="rounded-xl bg-[#080c14] border border-white/[0.08] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-400/35 flex items-center justify-center shrink-0">
                    <Database className="w-4 h-4 text-sky-300" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-xs font-bold text-white">Data Persistence &amp; Deploy Backups</h3>
                      {storageDiagnostics && (
                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${
                            storageDiagnostics.durableAcrossDeploys
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                              : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                          }`}
                        >
                          {storageDiagnostics.durableAcrossDeploys ? 'Durable' : 'Auto-Recovery Active'}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {storageDiagnostics?.label || 'Checking active storage backend...'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {onExportBackup && (
                    <button
                      type="button"
                      disabled={backupBusy}
                      onClick={async () => {
                        setBackupBusy(true);
                        setBackupNotice(null);
                        try {
                          await onExportBackup();
                          setBackupNotice({ ok: true, text: 'Downloaded full player, gems, levels & Owner list backup JSON.' });
                        } catch (err) {
                          setBackupNotice({
                            ok: false,
                            text: err instanceof Error ? err.message : 'Failed to export backup.',
                          });
                        } finally {
                          setBackupBusy(false);
                        }
                      }}
                      className="btn-surface inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold text-sky-200 cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Backup JSON</span>
                    </button>
                  )}

                  {onImportBackup && (
                    <label className="btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold text-white cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{backupBusy ? 'Restoring...' : 'Restore Backup JSON'}</span>
                      <input
                        type="file"
                        accept="application/json,.json"
                        className="hidden"
                        disabled={backupBusy}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          setBackupBusy(true);
                          setBackupNotice(null);
                          try {
                            const text = await file.text();
                            const res = await onImportBackup(text);
                            setBackupNotice({
                              ok: true,
                              text: `Restored & merged ${res.usersCount} users, ${res.tradesCount} trades, and ${res.promoCodesCount} promo codes!`,
                            });
                          } catch (err) {
                            setBackupNotice({
                              ok: false,
                              text: err instanceof Error ? err.message : 'Failed to import backup JSON.',
                            });
                          } finally {
                            setBackupBusy(false);
                          }
                        }}
                      />
                    </label>
                  )}
                </div>
              </div>

              {storageDiagnostics?.recommendation && (
                <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-[11px] text-amber-200 leading-relaxed">
                  {storageDiagnostics.recommendation}
                </div>
              )}

              {backupNotice && (
                <div
                  className={`rounded-lg px-3 py-2 text-[11px] border ${
                    backupNotice.ok
                      ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                      : 'bg-rose-500/12 border-rose-500/35 text-rose-300'
                  }`}
                >
                  {backupNotice.text}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: TRADES, HOLDER & DISCORD BOT */}
      {activeTab === 'trades' && canManageTrades && (
        <div className="space-y-5 animate-card-enter">
          <div className="vault-card rounded-2xl p-5 space-y-4 border-[#5865F2]/35">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#5865F2]/15 border border-[#5865F2]/40 flex items-center justify-center">
                  <Bot className="w-5 h-5 text-[#8ea1ff]" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-white">
                    Discord Bot &amp; Private Tickets
                  </h2>
                  <p className="text-xs text-slate-400">
                    Auto-joins verified players and manages deposit/withdrawal ticket channels.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadDiscordBotStatus()}
                  disabled={botLoading}
                  className="btn-surface inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-200 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${botLoading ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
                {botStatus?.botInviteUrl && (
                  <a
                    href={botStatus.botInviteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-discord inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-white"
                  >
                    <span>Invite Bot</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl bg-[#080c14] border border-white/[0.06] p-3">
                <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">OAuth2</p>
                <p className={`text-xs font-bold mt-1 ${botStatus?.oauthConfigured ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {botStatus?.oauthConfigured ? 'Configured' : 'Missing'}
                </p>
              </div>
              <div className="rounded-xl bg-[#080c14] border border-white/[0.06] p-3">
                <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Bot Token</p>
                <p className={`text-xs font-bold mt-1 ${botStatus?.botConfigured ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {botStatus?.botConfigured ? 'Configured' : 'Missing'}
                </p>
              </div>
              <div className="rounded-xl bg-[#080c14] border border-white/[0.06] p-3">
                <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Server</p>
                <p className={`text-xs font-bold mt-1 truncate ${botStatus?.guildConfigured ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {botStatus?.guildName || (botStatus?.guildConfigured ? botStatus.guildId : 'Missing ID')}
                </p>
              </div>
              <div className="rounded-xl bg-[#080c14] border border-white/[0.06] p-3">
                <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Status</p>
                <p className={`text-xs font-bold mt-1 truncate ${botStatus?.botOnline ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {botStatus?.botOnline ? `Online (${botStatus.botTag || 'Bot'})` : 'Offline'}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#080c14] border border-white/[0.06] p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-white flex items-center gap-1.5">
                  {botStatus?.ownerOnlyTickets ?? true ? (
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                  ) : (
                    <Eye className="w-3.5 h-3.5 text-sky-400" />
                  )}
                  <span>Ticket Visibility</span>
                </p>
                <p className="text-[11px] text-slate-400">
                  {botStatus?.ownerOnlyTickets ?? true
                    ? 'Owners Only — hidden from regular players.'
                    : 'Owners + Depositor — visible to depositing player.'}
                </p>
              </div>
              <button
                type="button"
                disabled={!botStatus || botUpdating}
                onClick={() => void handleToggleTicketVisibility()}
                className="btn-surface px-3.5 py-2 rounded-xl text-xs font-bold text-amber-300 cursor-pointer disabled:opacity-50"
              >
                {botStatus?.ownerOnlyTickets ?? true ? 'Mode: Owners Only' : 'Mode: Owners + Depositor'}
              </button>
            </div>
          </div>

          <div className="vault-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-rose-400" />
                <h2 className="font-display text-base font-bold text-white">
                  Trade Queue ({activeQueueTrades.length} Active)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onUpdateSiteConfig({ ...siteConfig, queueOpen: !siteConfig.queueOpen })}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                  siteConfig.queueOpen
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                }`}
              >
                Queue: {siteConfig.queueOpen ? 'OPEN' : 'PAUSED'}
              </button>
            </div>

            <form onSubmit={handleSaveHolderConfig} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={holderInput}
                onChange={(e) => setHolderInput(e.target.value)}
                placeholder="Roblox Holder Username"
                className="bg-[#080c14] border border-white/[0.08] rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-sky-500"
              />
              <input
                type="url"
                value={serverUrlInput}
                onChange={(e) => setServerUrlInput(e.target.value)}
                placeholder="Private Server URL..."
                className="bg-[#080c14] border border-white/[0.08] rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-sky-500"
              />
              <button
                type="submit"
                className="btn-primary text-white text-xs font-bold px-4 py-2 rounded-xl cursor-pointer"
              >
                Save Holder Settings
              </button>
            </form>
            {configSavedNotice && <p className="text-xs text-emerald-400">{configSavedNotice}</p>}

            {activeQueueTrades.length === 0 ? (
              <div className="rounded-xl bg-[#080c14] border border-white/[0.06] p-6 text-center text-xs text-slate-400">
                No pending deposit or withdrawal requests right now.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {activeQueueTrades.map((trade) => (
                  <div
                    key={trade.id}
                    className="rounded-xl bg-[#080c14] border border-white/[0.06] p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-white">@{trade.robloxUsername}</span>
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-sky-500/15 text-sky-300">
                          {trade.type.replace('_', ' ')}
                        </span>
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">
                          {trade.status.replace('_', ' ')}
                        </span>
                        {trade.ticketUrl && (
                          <a
                            href={trade.ticketUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-800 text-sky-300"
                          >
                            <span>Ticket</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                      </div>
                      <p className="text-xs text-slate-300">
                        {[
                          trade.items.length > 0
                            ? trade.items.map((p) => `${p.name} (${formatGems(p.value)})`).join(', ')
                            : null,
                          trade.gemAmount > 0 ? `${formatGems(trade.gemAmount)} Gems` : null,
                        ]
                          .filter(Boolean)
                          .join(' + ') || 'Custom Request'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {trade.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => void onProcessTrade(trade, 'in_trade')}
                          className="btn-primary text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                        >
                          Start Trade
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void onProcessTrade(trade, 'completed')}
                        className="btn-emerald text-slate-950 text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                      >
                        Complete
                      </button>
                      <button
                        type="button"
                        onClick={() => void onProcessTrade(trade, 'declined')}
                        className="btn-ruby text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: TAX VAULT */}
      {activeTab === 'tax' && effectiveIsOwner && (
        <section className="vault-card rounded-2xl p-5 space-y-4 border-emerald-500/35 animate-card-enter">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center">
                <Vault className="w-5 h-5 text-emerald-400" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-white">PvP Tax Inventory (5% Fee)</h2>
                <p className="text-xs text-slate-400">
                  Take taxed gems/pets to your vault, run a player giveaway, or fund a community event code.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4 font-mono-num text-right">
              <div>
                <p className="text-[10px] uppercase text-emerald-400 font-bold">Tax Gems</p>
                <p className="text-base font-extrabold text-white">{formatGems(taxTreasury.gems)}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-amber-300 font-bold">
                  Taxed Pets ({taxTreasury.pets.length})
                </p>
                <p className="text-base font-extrabold text-white">{formatGems(taxPetRapTotal)}</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="rounded-xl bg-[#080c14] border border-white/[0.06] px-3 py-2">
              <span className="text-[10px] uppercase text-slate-400">Total Tax Gems</span>
              <p className="font-mono-num font-bold text-emerald-400 mt-0.5">
                {formatGems(taxTreasury.totalTaxGemsCollected)}
              </p>
            </div>
            <div className="rounded-xl bg-[#080c14] border border-white/[0.06] px-3 py-2">
              <span className="text-[10px] uppercase text-slate-400">Total Tax Pets</span>
              <p className="font-mono-num font-bold text-white mt-0.5">
                {taxTreasury.totalTaxPetsCollected}
              </p>
            </div>
            <div className="rounded-xl bg-[#080c14] border border-white/[0.06] px-3 py-2">
              <span className="text-[10px] uppercase text-slate-400">Giveaways Sent</span>
              <p className="font-mono-num font-bold text-sky-400 mt-0.5">
                {taxTreasury.giveawaysCount}
              </p>
            </div>
            <div className="rounded-xl bg-[#080c14] border border-white/[0.06] px-3 py-2">
              <span className="text-[10px] uppercase text-slate-400">Events Funded</span>
              <p className="font-mono-num font-bold text-amber-300 mt-0.5">
                {taxTreasury.eventsCreated}
              </p>
            </div>
          </div>

          {taxTreasury.pets.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-300">
                  Taxed Pets ({selectedTaxPetIds.length} selected)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedTaxPetIds(taxTreasury.pets.map((p) => p.id))}
                    className="text-sky-400 font-semibold cursor-pointer"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedTaxPetIds([])}
                    className="text-slate-400 font-semibold cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-40 overflow-y-auto pr-1">
                {taxTreasury.pets.map((pet) => {
                  const picked = selectedTaxPetIds.includes(pet.id);
                  return (
                    <button
                      key={pet.id}
                      type="button"
                      onClick={() => toggleTaxPet(pet.id)}
                      className={`p-2 rounded-xl border text-left flex items-center gap-2 cursor-pointer ${
                        picked
                          ? 'bg-emerald-500/15 border-emerald-500 text-white'
                          : 'bg-[#080c14] border-white/[0.06] text-slate-300'
                      }`}
                    >
                      <PetThumbnail pet={pet} sizeClass="w-8 h-8" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-semibold truncate">{pet.name}</p>
                        <p className="font-mono-num text-[10px] text-amber-300">
                          {formatGems(pet.value)}
                        </p>
                      </div>
                      {picked && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.07] pt-3">
            {(
              [
                { id: 'take', label: 'Take to My Vault', icon: Vault },
                { id: 'giveaway', label: 'Giveaway to Player', icon: Gift },
                { id: 'event', label: 'Make Event Drop', icon: PartyPopper },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTaxTab(t.id);
                    setTaxNotice(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                    taxTab === t.id
                      ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                      : 'bg-[#080c14] border-white/[0.06] text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {taxTab === 'take' && (
            <form onSubmit={handleTakeTaxSubmit} className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-2.5 items-center">
              <input
                type="number"
                min={0}
                max={taxTreasury.gems}
                value={taxGemsInput}
                onChange={(e) => setTaxGemsInput(e.target.value)}
                placeholder="Tax Gems to take..."
                className="bg-[#080c14] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs font-mono-num text-white focus:outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={() => setTaxGemsInput(String(taxTreasury.gems))}
                className="btn-surface px-3 py-2.5 rounded-xl text-xs font-bold text-slate-300 cursor-pointer"
              >
                Max Gems
              </button>
              <button
                type="submit"
                disabled={taxBusy || (Number(taxGemsInput) <= 0 && selectedTaxPetIds.length === 0)}
                className="btn-emerald disabled:opacity-45 text-slate-950 text-xs font-extrabold px-4 py-2.5 rounded-xl cursor-pointer"
              >
                Take to My Vault
              </button>
            </form>
          )}

          {taxTab === 'giveaway' && (
            <form onSubmit={handleGiveawaySubmit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2.5">
                <select
                  value={giveawayTargetUid}
                  onChange={(e) => setGiveawayTargetUid(e.target.value)}
                  className="bg-[#080c14] border border-white/[0.08] rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  {directoryUsers.map((u) => (
                    <option key={`gw-${u.uid}`} value={u.uid}>
                      @{u.username} — {formatGems(u.gems)} Gems
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handlePickRandomWinner}
                  className="btn-surface inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sky-300 text-xs font-bold cursor-pointer"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>Random Player</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-2.5 items-center">
                <input
                  type="number"
                  min={0}
                  max={taxTreasury.gems}
                  value={taxGemsInput}
                  onChange={(e) => setTaxGemsInput(e.target.value)}
                  placeholder="Tax Gems..."
                  className="bg-[#080c14] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs font-mono-num text-white"
                />
                <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none px-2">
                  <input
                    type="checkbox"
                    checked={giveawayAnnounce}
                    onChange={(e) => setGiveawayAnnounce(e.target.checked)}
                    className="rounded border-slate-700 bg-[#080c14]"
                  />
                  <span>Announce in Chat</span>
                </label>
                <button
                  type="submit"
                  disabled={taxBusy || (Number(taxGemsInput) <= 0 && selectedTaxPetIds.length === 0)}
                  className="btn-ruby disabled:opacity-45 text-white text-xs font-bold px-4 py-2.5 rounded-xl cursor-pointer"
                >
                  Send Giveaway
                </button>
              </div>
            </form>
          )}

          {taxTab === 'event' && (
            <form onSubmit={handleCreateEventSubmit} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <input
                type="text"
                value={eventTitleInput}
                onChange={(e) => setEventTitleInput(e.target.value)}
                placeholder="Event Name"
                className="bg-[#080c14] border border-white/[0.08] rounded-xl px-3 py-2.5 text-xs text-white"
              />
              <input
                type="text"
                value={eventCodeInput}
                onChange={(e) => setEventCodeInput(e.target.value)}
                placeholder="Code (e.g. TAXDROP)"
                className="bg-[#080c14] border border-white/[0.08] rounded-xl px-3 py-2.5 text-xs uppercase text-white"
              />
              <input
                type="number"
                min={1}
                max={taxTreasury.gems}
                value={eventGemsInput}
                onChange={(e) => setEventGemsInput(e.target.value)}
                placeholder="Gems"
                className="bg-[#080c14] border border-white/[0.08] rounded-xl px-3 py-2.5 text-xs font-mono-num text-white"
              />
              <button
                type="submit"
                disabled={taxBusy || taxTreasury.gems <= 0 || !eventCodeInput.trim()}
                className="btn-gold disabled:opacity-45 text-slate-950 text-xs font-extrabold px-4 py-2.5 rounded-xl cursor-pointer"
              >
                Launch Drop
              </button>
            </form>
          )}

          {taxNotice && <p className="text-xs text-emerald-400 font-medium">{taxNotice}</p>}
        </section>
      )}

      {/* TAB 5: BROADCAST, RAIN, PROMOS, ROOMS & API STATUS */}
      {activeTab === 'broadcast' && (
        <div className="space-y-5 animate-card-enter">
          {effectiveIsOwner && onStartRain && (
            <div className="vault-card rounded-2xl p-5 space-y-4 border-amber-400/30">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center">
                    <Sparkles className="w-4 h-4 text-amber-300" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-base font-bold text-white">
                        Owner-Only Rain Pool
                      </h2>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${
                          rainPool?.active
                            ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                            : 'bg-slate-800 border-white/10 text-slate-400'
                        }`}
                      >
                        {rainPool?.active ? 'Live Now' : 'Off'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">
                      Players cannot see or join any Rain Pool unless you launch one here.
                    </p>
                  </div>
                </div>

                {rainPool?.active && onStopRain && (
                  <button
                    type="button"
                    disabled={rainBusy}
                    onClick={async () => {
                      playClick();
                      setRainBusy(true);
                      try {
                        await onStopRain();
                        setRainFeedback('Rain Pool ended and winner drawn.');
                      } finally {
                        setRainBusy(false);
                      }
                    }}
                    className="btn-ruby text-xs font-bold px-3.5 py-2 rounded-xl cursor-pointer disabled:opacity-50"
                  >
                    End &amp; Draw Now
                  </button>
                )}
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (rainBusy) return;
                  const amt = Math.round(Number(rainPotInput) || 0);
                  if (amt < 1000) {
                    setRainFeedback('Enter at least 1,000 Gems.');
                    return;
                  }
                  setRainBusy(true);
                  setRainFeedback(null);
                  try {
                    const res = await onStartRain(amt, rainDurationInput);
                    setRainFeedback(res.message);
                    if (res.ok) playSuccessChime();
                  } finally {
                    setRainBusy(false);
                  }
                }}
                className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-2.5 items-center"
              >
                <input
                  type="number"
                  min={1000}
                  value={rainPotInput}
                  onChange={(e) => setRainPotInput(e.target.value)}
                  placeholder="Rain Pot (Gems)"
                  className="bg-[#080c14] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs font-mono-num text-white focus:outline-none focus:border-amber-400"
                />
                <div className="flex items-center gap-1.5">
                  {[
                    { label: '50M', v: 50_000_000 },
                    { label: '250M', v: 250_000_000 },
                    { label: '1B', v: 1_000_000_000 },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        playClick();
                        setRainPotInput(String(p.v));
                      }}
                      className="btn-surface px-2.5 py-2 rounded-xl text-[11px] font-mono-num font-bold cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                  <select
                    value={rainDurationInput}
                    onChange={(e) => setRainDurationInput(Number(e.target.value))}
                    className="bg-[#080c14] border border-white/[0.08] rounded-xl px-2.5 py-2 text-xs text-white"
                  >
                    <option value={5}>5m</option>
                    <option value={15}>15m</option>
                    <option value={30}>30m</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={rainBusy}
                  className="btn-gold text-slate-950 text-xs font-extrabold px-4 py-2.5 rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {rainBusy ? 'Launching...' : 'Launch Rain'}
                </button>
              </form>

              {rainPool?.active && (
                <p className="text-xs font-mono-num text-emerald-300">
                  Active Pot: {formatGems(rainPool.potGems)} Gems · {rainPool.participantsCount} entered
                </p>
              )}
              {rainFeedback && (
                <p className="text-xs text-amber-300 font-medium">{rainFeedback}</p>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="vault-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Megaphone className="w-4 h-4 text-amber-400" />
                  <h2 className="font-display text-base font-bold text-white">Chat &amp; Broadcast</h2>
                </div>
                <button
                  type="button"
                  onClick={() => void onClearChat()}
                  className="inline-flex items-center gap-1 text-xs text-rose-400 hover:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Chat</span>
                </button>
              </div>

              <form onSubmit={handleBroadcast} className="flex gap-2">
                <input
                  type="text"
                  value={announcement}
                  onChange={(e) => setAnnouncement(e.target.value)}
                  placeholder="Send highlighted Owner announcement..."
                  className="flex-1 bg-[#080c14] border border-white/[0.08] rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                />
                <button
                  type="submit"
                  className="btn-gold text-slate-950 text-xs font-extrabold px-4 py-2 rounded-xl cursor-pointer"
                >
                  Broadcast
                </button>
              </form>

              {canManageInventory && (
                <div className="pt-3 border-t border-white/[0.07] space-y-2.5">
                  <div className="flex items-center gap-2">
                    <Gift className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-xs font-bold text-white">Create Cloud Promo Code</h3>
                  </div>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const code = promoCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
                      const amt = Math.round(Number(promoAmount));
                      if (!code || !Number.isFinite(amt) || amt <= 0) return;
                      await onAddPromoCode(code, amt);
                      setPromoNotice(`Promo code "${code}" active for ${formatGems(amt)} Gems.`);
                      setPromoCode('');
                    }}
                    className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                  >
                    <input
                      type="text"
                      value={promoCode}
                      onChange={(e) => setPromoCode(e.target.value)}
                      placeholder="CODE (e.g. CHIMP)"
                      className="bg-[#080c14] border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="number"
                      value={promoAmount}
                      onChange={(e) => setPromoAmount(e.target.value)}
                      placeholder="Gems"
                      className="bg-[#080c14] border border-white/[0.08] rounded-xl px-3 py-2 text-xs font-mono-num text-white"
                    />
                    <button
                      type="submit"
                      className="btn-emerald text-slate-950 text-xs font-extrabold px-3 py-2 rounded-xl cursor-pointer"
                    >
                      Create Code
                    </button>
                  </form>
                  {promoNotice && <p className="text-[11px] text-emerald-400">{promoNotice}</p>}
                </div>
              )}
            </div>

            <div className="vault-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-sky-400" />
                <h2 className="font-display text-base font-bold text-white">
                  Live Dice Duel Rooms ({rooms.length})
                </h2>
              </div>

              {rooms.length === 0 ? (
                <p className="text-xs text-slate-400">No rooms created yet.</p>
              ) : (
                <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                  {rooms.slice(0, 12).map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between bg-[#080c14] border border-white/[0.06] rounded-lg px-3 py-1.5 text-xs"
                    >
                      <span className="text-slate-300 truncate">
                        {r.leftPlayer.username} ({formatGems(r.leftPlayer.wagerValue)}) · {r.status}
                      </span>
                      <button
                        type="button"
                        onClick={() => void onDeleteRoom(r.id)}
                        className="text-rose-400 hover:text-rose-300 text-[11px] font-semibold cursor-pointer shrink-0"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* API Diagnostics */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="vault-card rounded-2xl p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Server className="w-5 h-5 text-sky-400 shrink-0" />
                <div>
                  <p className="text-xs font-bold text-white">Big Games PS99 RAP &amp; Images</p>
                  <p className="text-[11px] text-slate-400">
                    {rapSource === 'biggames'
                      ? `Connected (${liveRapPets.length} live pets)`
                      : 'Using fallback RAP feed'}
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold text-emerald-400">Live</span>
            </div>

            <div className="vault-card rounded-2xl p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-white">Roblox Bio API Secrets</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Open Cloud Key:{' '}
                  <span className={robloxConfig?.openCloudConfigured ? 'text-emerald-400' : 'text-amber-400'}>
                    {robloxConfig?.openCloudConfigured ? 'Configured' : 'Not set'}
                  </span>{' '}
                  · Cookie:{' '}
                  <span className={robloxConfig?.cookieConfigured ? 'text-emerald-400' : 'text-amber-400'}>
                    {robloxConfig?.cookieConfigured ? 'Configured' : 'Not set'}
                  </span>
                </p>
              </div>
              <CheckCircle2
                className={`w-5 h-5 shrink-0 ${
                  robloxConfig?.openCloudConfigured || robloxConfig?.cookieConfigured
                    ? 'text-emerald-400'
                    : 'text-slate-500'
                }`}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
