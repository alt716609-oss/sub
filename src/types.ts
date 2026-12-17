export type ActivePage =
  | 'home'
  | 'dice-duels'
  | 'coinflip'
  | 'jackpot'
  | 'wager-race'
  | 'fairness'
  | 'rewards'
  | 'profile'
  | 'owner-panel';

export interface RainPoolState {
  active: boolean;
  potGems: number;
  endsAtMs: number;
  participantsCount: number;
  joined: boolean;
  startedBy?: string | null;
  lastWinnerUsername?: string | null;
  lastPotGems?: number;
}

export type DiceColor = 'Red' | 'Green' | 'Purple' | 'Blue' | 'Gold' | 'Cyan';

export type DiceDuelMode = 'classic' | 'color';

export type CoinSide = 'Ruby' | 'Sapphire';

export type PetRarity = 'Titanic' | 'Huge' | 'Exclusive';

export interface PetItem {
  id: string;
  name: string;
  rarity: PetRarity;
  value: number; // Live RAP value in Gems
  imageUrl?: string;
  accentColor: string;
}

export interface DuelPlayer {
  uid: string;
  userId: number;
  username: string;
  level: number;
  rank: 'Owner' | 'Player';
  avatarUrl?: string;
  colors: [DiceColor, DiceColor];
  wagerValue: number;
  pets: PetItem[];
  gemAmount?: number;
}

export interface DuelRoundRoll {
  rollNumber: number;
  leftValues: [number, number];
  rightValues: [number, number];
  rolledColors?: DiceColor[];
  leftHits?: number;
  rightHits?: number;
  winner: 'left' | 'right' | 'tie';
}

export interface DuelRound {
  roundNumber: number;
  rolls: DuelRoundRoll[];
  roundWinner: 'left' | 'right';
}

export interface DiceRoom {
  id: string;
  createdByUid: string;
  status: 'waiting' | 'live' | 'completed';
  mode?: DiceDuelMode;
  firstTo: number;
  leftScore: number;
  rightScore: number;
  totalValue: number;
  seedCommitment: string;
  clientSeed: string;
  createdAtMs: number;
  leftPlayer: DuelPlayer;
  rightPlayer: DuelPlayer | null;
  rounds: DuelRound[];
}

export interface CoinflipPlayer {
  uid: string;
  userId: number;
  username: string;
  level: number;
  rank: 'Owner' | 'Player';
  avatarUrl?: string;
  side: CoinSide;
  wagerValue: number;
  pets: PetItem[];
  gemAmount: number;
}

export interface CoinflipGame {
  id: string;
  createdByUid: string;
  status: 'waiting' | 'completed';
  creatorSide: CoinSide;
  totalValue: number;
  seedCommitment: string;
  clientSeed: string;
  leftPlayer: CoinflipPlayer;
  rightPlayer: CoinflipPlayer | null;
  winnerSide: CoinSide | null;
  winnerUid: string | null;
  createdAtMs: number;
}

export interface JackpotEntry {
  uid: string;
  userId: number;
  username: string;
  avatarUrl?: string;
  color: string;
  wagerValue: number;
  pets: PetItem[];
  gemAmount: number;
}

export interface JackpotRound {
  id: string;
  status: 'waiting' | 'completed';
  totalValue: number;
  endsAtMs: number;
  seedCommitment: string;
  entries: JackpotEntry[];
  winnerUid: string | null;
  winnerUsername: string | null;
  createdAtMs: number;
}

export type UserRole = 'Owner' | 'Admin' | 'Moderator' | 'Helper' | 'VIP' | 'Player';

export interface UserPermissions {
  canMute?: boolean;
  canWarn?: boolean;
  canBan?: boolean;
  canManageInventory?: boolean;
  canManageTrades?: boolean;
  canManageRoles?: boolean;
  canAccessOwnerPanel?: boolean;
}

export interface UserWarning {
  id: string;
  reason: string;
  issuedBy: string;
  issuedAtMs: number;
  sentToDiscord?: boolean;
  discordDeliveryNote?: string;
}

export interface UserProfile {
  uid: string;
  id: number; // Roblox userId (0 if not yet linked)
  robloxId: number;
  username: string;
  robloxUsername: string;
  displayName: string;
  level: number;
  xpPercent: number;
  rank: UserRole;
  role?: UserRole;
  permissions?: UserPermissions;
  isMuted?: boolean;
  mutedUntilMs?: number;
  muteReason?: string;
  isBanned?: boolean;
  banReason?: string;
  warnings?: UserWarning[];
  authProvider?: 'discord' | 'roblox';
  avatarUrl: string;
  gems: number;
  inventory: PetItem[];
  totalWagered: number;
  netProfit: number;
  biggestWin: number;
  played: number;
  won: number;
  lost: number;
  isVerified: boolean;
  verificationMethod?: string;
  discordId?: string;
  discordUsername?: string;
  discordAvatarUrl?: string;
  discordGuildJoined?: boolean;
}

export interface ChatMessage {
  id: string;
  uid: string;
  userId: number;
  username: string;
  level: number;
  rankColor: string;
  avatarUrl?: string;
  text: string;
  timestamp: string;
  isOwner?: boolean;
  isAnnouncement?: boolean;
  replyTo?: {
    username: string;
    snippet: string;
  } | null;
}

export interface TradeRequest {
  id: string;
  uid: string;
  robloxId: number;
  robloxUsername: string;
  type: 'deposit' | 'withdraw_items' | 'withdraw_gems';
  note?: string;
  items: PetItem[];
  gemAmount: number;
  status: 'pending' | 'in_trade' | 'completed' | 'declined';
  handledBy?: string;
  handledVia?: 'onsite' | 'discord';
  discordId?: string;
  discordUsername?: string;
  ticketChannelId?: string;
  ticketUrl?: string;
  createdAtText: string;
}

export interface DiscordBotStatus {
  oauthConfigured: boolean;
  botConfigured: boolean;
  guildConfigured: boolean;
  botOnline: boolean;
  botTag: string | null;
  botId: string | null;
  guildId: string | null;
  guildName: string | null;
  botInviteUrl: string | null;
  ownerOnlyTickets: boolean;
  error: string | null;
}

export interface TransactionRecord {
  id: string;
  uid: string;
  type:
    | 'deposit'
    | 'withdraw_gems'
    | 'withdraw_items'
    | 'duel_win'
    | 'duel_loss'
    | 'coinflip_win'
    | 'coinflip_loss'
    | 'jackpot_win'
    | 'jackpot_loss'
    | 'promo'
    | 'owner_grant'
    | 'tip_sent'
    | 'tip_received';
  description: string;
  amount: number;
  status: 'Confirmed' | 'Pending';
  timestamp: string;
}

export interface LeaderboardEntry {
  uid: string;
  robloxId: number;
  username: string;
  avatarUrl?: string;
  level: number;
  totalWagered: number;
}

export interface SiteConfig {
  holderRobloxUsername: string;
  tradeServerUrl: string;
  queueOpen: boolean;
  showHolidayLights: boolean;
}

export interface PromoCodeDoc {
  code: string;
  amount: number;
  active: boolean;
}

export interface NotificationItem {
  id: string;
  title: string;
  detail: string;
  time: string;
  read: boolean;
}

export interface TaxDropRecord {
  id: string;
  matchType: 'duel' | 'coinflip' | 'jackpot';
  matchId: string;
  reportedByUid: string;
  winnerUid: string;
  winnerUsername: string;
  potValue: number;
  taxGems: number;
  taxPets: PetItem[];
  claimed: boolean;
}

export interface TaxTreasuryHistoryItem {
  id: string;
  action: 'take' | 'giveaway' | 'event' | 'collect';
  summary: string;
  gemsDelta: number;
  petsCount: number;
  createdAtMs: number;
}

export interface TaxTreasuryState {
  gems: number;
  pets: PetItem[];
  totalTaxGemsCollected: number;
  totalTaxPetsCollected: number;
  giveawaysCount: number;
  eventsCreated: number;
  history: TaxTreasuryHistoryItem[];
}

export interface OnlinePlayerSummary {
  uid: string;
  username: string;
  avatarUrl?: string;
  level: number;
  rank: string;
  role?: string;
  page?: string;
  lastSeenMs: number;
}

export interface OnlinePresenceSummary {
  onlineCount: number;
  signedInCount: number;
  guestCount: number;
  onlinePlayers: OnlinePlayerSummary[];
  updatedAtMs: number;
}

export interface TipRecord {
  id: string;
  idempotencyKey: string;
  fromUid: string;
  fromUsername: string;
  toUid: string;
  toUsername: string;
  amount: number;
  note?: string;
  createdAtMs: number;
}

export interface TipRecipientSummary {
  uid: string;
  robloxId: number;
  username: string;
  displayName: string;
  avatarUrl: string;
  level: number;
  rank: UserRole;
  isOnline: boolean;
}

export interface StorageDiagnostics {
  mode: 'postgres' | 'kv' | 'disk' | 'ephemeral_tmp';
  durableAcrossDeploys: boolean;
  label: string;
  recommendation: string | null;
}


