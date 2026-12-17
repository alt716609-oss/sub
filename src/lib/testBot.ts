import type {
  CoinSide,
  CoinflipGame,
  DiceColor,
  DiceDuelMode,
  DiceRoom,
  JackpotEntry,
  JackpotRound,
  PetItem,
} from '../types';

export const TEST_BOT_PREFIX = 'bot_';

export type TestBotGameType = 'coinflip' | 'classic-dice' | 'color-dice' | 'jackpot';

export function isBotUid(uid?: string | null): boolean {
  return typeof uid === 'string' && uid.startsWith(TEST_BOT_PREFIX);
}

export function isBotMatch(
  match:
    | {
        leftPlayer?: { uid?: string | null } | null;
        rightPlayer?: { uid?: string | null } | null;
      }
    | null
    | undefined
): boolean {
  if (!match) return false;
  return isBotUid(match.leftPlayer?.uid) || isBotUid(match.rightPlayer?.uid);
}

export function filterRoomsForViewer(rooms: DiceRoom[], viewerIsOwner: boolean): DiceRoom[] {
  if (viewerIsOwner) return rooms;
  return rooms.filter((r) => !isBotMatch(r));
}

export function filterCoinflipsForViewer(
  games: CoinflipGame[],
  viewerIsOwner: boolean
): CoinflipGame[] {
  if (viewerIsOwner) return games;
  return games.filter((g) => !isBotMatch(g));
}

export function filterJackpotForViewer(
  round: JackpotRound | null,
  viewerIsOwner: boolean
): JackpotRound | null {
  if (!round) return null;
  if (viewerIsOwner) return round;
  const humanEntries = round.entries.filter((e) => !isBotUid(e.uid));
  if (humanEntries.length === 0) return null;
  if (humanEntries.length === round.entries.length) return round;
  return {
    ...round,
    entries: humanEntries,
    totalValue: humanEntries.reduce((sum, e) => sum + Math.max(0, Math.round(e.wagerValue || 0)), 0),
  };
}

export function computeTestBotGemGrant(
  wagerValue: number,
  giveMatchingGems: boolean,
  extraGems = 0
): number {
  const safeWager = Math.max(0, Math.round(Number(wagerValue) || 0));
  const safeExtra = Math.max(0, Math.round(Number(extraGems) || 0));
  return (giveMatchingGems ? safeWager : 0) + safeExtra;
}

export function sanitizeBotDisplayName(rawName: string): string {
  const cleaned = (rawName || '').trim().replace(/\s+/g, ' ').slice(0, 28);
  return cleaned || '99flip TestBot';
}

export function createTestBotUid(seedNum = Date.now()): string {
  return `${TEST_BOT_PREFIX}testbot_${seedNum}`;
}

export function buildTestBotCoinflipPayload(params: {
  ownerUid: string;
  botName: string;
  side: CoinSide;
  gemAmount: number;
  pets: PetItem[];
  seedCommitment: string;
  flipId?: string;
  botUid?: string;
}): {
  id: string;
  createdByUid: string;
  status: 'waiting';
  creatorSide: CoinSide;
  totalValue: number;
  seedCommitment: string;
  clientSeed: string;
  leftPlayer: {
    uid: string;
    userId: number;
    username: string;
    level: number;
    rank: 'Player';
    avatarUrl: string;
    side: CoinSide;
    wagerValue: number;
    pets: PetItem[];
    gemAmount: number;
  };
  rightPlayer: null;
  winnerSide: null;
  winnerUid: null;
} {
  const cleanGems = Math.max(0, Math.round(Number(params.gemAmount) || 0));
  const cleanPets = Array.isArray(params.pets) ? params.pets : [];
  const petsValue = cleanPets.reduce((sum, p) => sum + Math.max(0, Math.round(p.value || 0)), 0);
  const wagerValue = cleanGems + petsValue;
  if (wagerValue <= 0) {
    throw new Error('Test bot wager must be greater than 0.');
  }

  const now = Date.now();
  const flipId = params.flipId || `cf-${now}-${Math.floor(Math.random() * 9999)}`;
  const botUid = params.botUid || createTestBotUid(now);
  const botUsername = sanitizeBotDisplayName(params.botName);

  return {
    id: flipId,
    createdByUid: params.ownerUid,
    status: 'waiting',
    creatorSide: params.side,
    totalValue: wagerValue,
    seedCommitment: params.seedCommitment,
    clientSeed: `botcf-${Math.floor(Math.random() * 99999)}`,
    leftPlayer: {
      uid: botUid,
      userId: 0,
      username: botUsername,
      level: 0,
      rank: 'Player',
      avatarUrl: '',
      side: params.side,
      wagerValue,
      pets: cleanPets,
      gemAmount: cleanGems,
    },
    rightPlayer: null,
    winnerSide: null,
    winnerUid: null,
  };
}

export function buildTestBotDicePayload(params: {
  ownerUid: string;
  botName: string;
  mode: DiceDuelMode;
  firstTo: 3 | 5;
  colors?: [DiceColor, DiceColor];
  gemAmount: number;
  pets: PetItem[];
  seedCommitment: string;
  roomId?: string;
  botUid?: string;
}): {
  id: string;
  createdByUid: string;
  status: 'waiting';
  mode: DiceDuelMode;
  firstTo: 3 | 5;
  leftScore: 0;
  rightScore: 0;
  totalValue: number;
  seedCommitment: string;
  clientSeed: string;
  leftPlayer: {
    uid: string;
    userId: number;
    username: string;
    level: number;
    rank: 'Player';
    avatarUrl: string;
    colors: [DiceColor, DiceColor];
    wagerValue: number;
    pets: PetItem[];
    gemAmount: number;
  };
  rightPlayer: null;
  rounds: [];
} {
  const cleanGems = Math.max(0, Math.round(Number(params.gemAmount) || 0));
  const cleanPets = Array.isArray(params.pets) ? params.pets : [];
  const petsValue = cleanPets.reduce((sum, p) => sum + Math.max(0, Math.round(p.value || 0)), 0);
  const wagerValue = cleanGems + petsValue;
  if (wagerValue <= 0) {
    throw new Error('Test bot wager must be greater than 0.');
  }

  const now = Date.now();
  const roomId = params.roomId || `room-${now}-${Math.floor(Math.random() * 9999)}`;
  const botUid = params.botUid || createTestBotUid(now);
  const botUsername = sanitizeBotDisplayName(params.botName);
  const colors: [DiceColor, DiceColor] =
    params.colors && params.colors[0] !== params.colors[1]
      ? params.colors
      : ['Red', 'Gold'];

  return {
    id: roomId,
    createdByUid: params.ownerUid,
    status: 'waiting',
    mode: params.mode,
    firstTo: params.firstTo === 5 ? 5 : 3,
    leftScore: 0,
    rightScore: 0,
    totalValue: wagerValue,
    seedCommitment: params.seedCommitment,
    clientSeed: `botdice-${Math.floor(Math.random() * 99999)}`,
    leftPlayer: {
      uid: botUid,
      userId: 0,
      username: botUsername,
      level: 0,
      rank: 'Player',
      avatarUrl: '',
      colors,
      wagerValue,
      pets: cleanPets,
      gemAmount: cleanGems,
    },
    rightPlayer: null,
    rounds: [],
  };
}

export function buildTestBotJackpotEntry(params: {
  botName: string;
  gemAmount: number;
  pets: PetItem[];
  color?: string;
  botUid?: string;
}): JackpotEntry {
  const cleanGems = Math.max(0, Math.round(Number(params.gemAmount) || 0));
  const cleanPets = Array.isArray(params.pets) ? params.pets : [];
  const petsValue = cleanPets.reduce((sum, p) => sum + Math.max(0, Math.round(p.value || 0)), 0);
  const wagerValue = cleanGems + petsValue;
  if (wagerValue <= 0) {
    throw new Error('Test bot jackpot wager must be greater than 0.');
  }

  return {
    uid: params.botUid || createTestBotUid(Date.now()),
    userId: 0,
    username: sanitizeBotDisplayName(params.botName),
    avatarUrl: '',
    color: params.color || '#f59e0b',
    wagerValue,
    pets: cleanPets,
    gemAmount: cleanGems,
  };
}
