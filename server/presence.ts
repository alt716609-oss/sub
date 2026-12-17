export interface OnlinePlayerSummary {
  uid: string;
  username: string;
  avatarUrl?: string;
  level: number;
  rank: string;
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

export interface PresenceHeartbeatInput {
  /** Unique per-tab identifier (falls back to clientId for backwards compatibility) */
  tabId?: string;
  /** Persistent per-browser identifier for guest deduplication across tabs */
  browserId?: string;
  /** Legacy alias for browserId/clientId */
  clientId?: string;
  page?: string;
  /** Whether this tab currently has an active SSE stream open */
  hasStream?: boolean;
  user?: {
    uid: string;
    username: string;
    avatarUrl?: string;
    level?: number;
    rank?: string;
  } | null;
}

export interface PresenceLeaveInput {
  tabId?: string;
  browserId?: string;
  clientId?: string;
  uid?: string;
  logout?: boolean;
}

interface TabPresenceRecord {
  tabId: string;
  browserId: string;
  uid?: string;
  username?: string;
  avatarUrl?: string;
  level: number;
  rank: string;
  page?: string;
  hasStream: boolean;
  lastSeenMs: number;
}

export const DEFAULT_PRESENCE_TTL_MS = 35_000;
const MAX_TAB_ENTRIES = 10_000;

function sanitizeId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

function sanitizePage(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  return cleaned || undefined;
}

type PresenceListener = (summary: OnlinePresenceSummary) => void;

export class PresenceTracker {
  private readonly tabs = new Map<string, TabPresenceRecord>();
  private readonly listeners = new Set<PresenceListener>();
  private readonly ttlMs: number;
  private lastBroadcastFingerprint = '';

  constructor(ttlMs = DEFAULT_PRESENCE_TTL_MS) {
    this.ttlMs = Math.max(5_000, ttlMs);
  }

  subscribe(listener: PresenceListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private buildFingerprint(summary: OnlinePresenceSummary): string {
    const uids = summary.onlinePlayers.map((p) => `${p.uid}:${p.username}`).join(',');
    return `${summary.onlineCount}|${summary.signedInCount}|${summary.guestCount}|${uids}`;
  }

  private emitIfChanged(summary: OnlinePresenceSummary): void {
    const fp = this.buildFingerprint(summary);
    if (fp === this.lastBroadcastFingerprint) return;
    this.lastBroadcastFingerprint = fp;
    for (const listener of this.listeners) {
      try {
        listener(summary);
      } catch {
        // Ignore individual listener stream errors
      }
    }
  }

  prune(nowMs = Date.now()): boolean {
    const cutoff = nowMs - this.ttlMs;
    let removed = false;
    for (const [tabId, entry] of this.tabs.entries()) {
      // Keep active SSE stream tabs alive longer (2x TTL), prune stale non-stream tabs at TTL
      const entryCutoff = entry.hasStream ? nowMs - this.ttlMs * 2 : cutoff;
      if (entry.lastSeenMs < entryCutoff) {
        this.tabs.delete(tabId);
        removed = true;
      }
    }
    return removed;
  }

  heartbeat(input: PresenceHeartbeatInput, nowMs = Date.now()): OnlinePresenceSummary {
    this.prune(nowMs);

    const legacyId = sanitizeId(input.clientId);
    const browserId = sanitizeId(input.browserId) || legacyId;
    const tabId = sanitizeId(input.tabId) || legacyId || browserId;
    const page = sanitizePage(input.page);
    const uid =
      input.user && typeof input.user.uid === 'string'
        ? input.user.uid.trim().slice(0, 128)
        : '';

    const effectiveTabId = tabId || (uid ? `u_${uid}` : '');
    const effectiveBrowserId = browserId || effectiveTabId;

    if (effectiveTabId) {
      const existing = this.tabs.get(effectiveTabId);
      if (uid) {
        const username = String(input.user?.username || existing?.username || 'Player').slice(0, 32);
        const avatarUrl =
          typeof input.user?.avatarUrl === 'string' && input.user.avatarUrl
            ? input.user.avatarUrl.slice(0, 512)
            : existing?.avatarUrl;
        const level = Math.max(1, Math.round(Number(input.user?.level) || existing?.level || 1));
        const rank = String(input.user?.rank || existing?.rank || 'Player').slice(0, 24);

        this.tabs.set(effectiveTabId, {
          tabId: effectiveTabId,
          browserId: effectiveBrowserId,
          uid,
          username,
          avatarUrl,
          level,
          rank,
          page: page ?? existing?.page,
          hasStream: input.hasStream ?? existing?.hasStream ?? false,
          lastSeenMs: nowMs,
        });

        // Promote any sibling tabs in the same browser so closing this tab doesn't revert them to phantom guests
        for (const [otherTabId, other] of this.tabs.entries()) {
          if (otherTabId !== effectiveTabId && other.browserId === effectiveBrowserId) {
            this.tabs.set(otherTabId, {
              ...other,
              uid,
              username,
              avatarUrl: avatarUrl || other.avatarUrl,
              level: Math.max(level, other.level),
              rank,
            });
          }
        }
      } else if (existing?.uid) {
        // Tab is already bound to a signed-in user: refresh without demoting or creating a duplicate guest
        this.tabs.set(effectiveTabId, {
          ...existing,
          page: page ?? existing.page,
          hasStream: input.hasStream ?? existing.hasStream,
          lastSeenMs: nowMs,
        });
      } else {
        // Check if a sibling tab in the same browser is already signed in
        let siblingSignedIn: TabPresenceRecord | undefined;
        for (const other of this.tabs.values()) {
          if (other.browserId === effectiveBrowserId && other.uid) {
            siblingSignedIn = other;
            break;
          }
        }
        if (siblingSignedIn?.uid) {
          this.tabs.set(effectiveTabId, {
            tabId: effectiveTabId,
            browserId: effectiveBrowserId,
            uid: siblingSignedIn.uid,
            username: siblingSignedIn.username,
            avatarUrl: siblingSignedIn.avatarUrl,
            level: siblingSignedIn.level,
            rank: siblingSignedIn.rank,
            page: page ?? existing?.page,
            hasStream: input.hasStream ?? existing?.hasStream ?? false,
            lastSeenMs: nowMs,
          });
        } else {
          this.tabs.set(effectiveTabId, {
            tabId: effectiveTabId,
            browserId: effectiveBrowserId,
            level: 1,
            rank: 'Guest',
            page: page ?? existing?.page,
            hasStream: input.hasStream ?? existing?.hasStream ?? false,
            lastSeenMs: nowMs,
          });
        }
      }
    }

    if (this.tabs.size > MAX_TAB_ENTRIES) {
      const sorted = Array.from(this.tabs.values()).sort(
        (a, b) => a.lastSeenMs - b.lastSeenMs
      );
      const excess = this.tabs.size - MAX_TAB_ENTRIES;
      for (let i = 0; i < excess; i++) {
        this.tabs.delete(sorted[i].tabId);
      }
    }

    const summary = this.getSummary(nowMs);
    this.emitIfChanged(summary);
    return summary;
  }

  leave(input: PresenceLeaveInput, nowMs = Date.now()): OnlinePresenceSummary {
    this.prune(nowMs);

    const legacyId = sanitizeId(input.clientId);
    const tabId = sanitizeId(input.tabId);
    const browserId = sanitizeId(input.browserId);
    const uid = typeof input.uid === 'string' ? input.uid.trim().slice(0, 128) : '';

    if (input.logout) {
      // Explicit logout: clear uid from matching browser/tab entries so user transitions cleanly to guest
      for (const [key, entry] of this.tabs.entries()) {
        const matchesBrowser = Boolean(browserId && entry.browserId === browserId);
        const matchesTab = Boolean(tabId && entry.tabId === tabId);
        const matchesUid = Boolean(uid && entry.uid === uid);
        if (matchesTab || matchesBrowser || matchesUid) {
          this.tabs.set(key, {
            ...entry,
            uid: undefined,
            username: undefined,
            avatarUrl: undefined,
            level: 1,
            rank: 'Guest',
            lastSeenMs: nowMs,
          });
        }
      }
    } else if (tabId) {
      // Closing a single tab removes ONLY that tab — other open tabs of the same user stay online!
      this.tabs.delete(tabId);
    } else if (legacyId) {
      // Legacy caller without tabId: remove matching tabId or browserId
      this.tabs.delete(legacyId);
      for (const [key, entry] of this.tabs.entries()) {
        if (entry.browserId === legacyId) {
          this.tabs.delete(key);
        }
      }
    } else if (uid) {
      for (const [key, entry] of this.tabs.entries()) {
        if (entry.uid === uid) {
          this.tabs.delete(key);
        }
      }
    }

    const summary = this.getSummary(nowMs);
    this.emitIfChanged(summary);
    return summary;
  }

  isUserOnline(uid: string, nowMs = Date.now()): boolean {
    if (!uid) return false;
    this.prune(nowMs);
    for (const entry of this.tabs.values()) {
      if (entry.uid === uid) return true;
    }
    return false;
  }

  getSummary(nowMs = Date.now()): OnlinePresenceSummary {
    this.prune(nowMs);

    const usersByUid = new Map<string, OnlinePlayerSummary>();
    const signedInBrowsers = new Set<string>();
    const guestBrowsers = new Set<string>();

    // First pass: collect all signed-in users and their browsers
    for (const entry of this.tabs.values()) {
      if (entry.uid) {
        signedInBrowsers.add(entry.browserId);
        const prev = usersByUid.get(entry.uid);
        if (!prev || entry.lastSeenMs >= prev.lastSeenMs) {
          usersByUid.set(entry.uid, {
            uid: entry.uid,
            username: entry.username || prev?.username || 'Player',
            avatarUrl: entry.avatarUrl || prev?.avatarUrl,
            level: Math.max(prev?.level || 1, entry.level),
            rank: entry.rank || prev?.rank || 'Player',
            page: entry.page || prev?.page,
            lastSeenMs: entry.lastSeenMs,
          });
        }
      }
    }

    // Second pass: count unique guest browsers that do NOT already have a signed-in tab
    for (const entry of this.tabs.values()) {
      if (!entry.uid && !signedInBrowsers.has(entry.browserId)) {
        guestBrowsers.add(entry.browserId);
      }
    }

    const onlinePlayers = Array.from(usersByUid.values()).sort(
      (a, b) => b.level - a.level || a.username.localeCompare(b.username)
    );
    const signedInCount = onlinePlayers.length;
    const guestCount = guestBrowsers.size;

    return {
      onlineCount: signedInCount + guestCount,
      signedInCount,
      guestCount,
      onlinePlayers: onlinePlayers.slice(0, 100),
      updatedAtMs: nowMs,
    };
  }

  clear(): void {
    this.tabs.clear();
    this.lastBroadcastFingerprint = '';
  }
}

const globalPresenceRef = globalThis as typeof globalThis & {
  __ps99PresenceTracker?: PresenceTracker;
};

export function getGlobalPresenceTracker(): PresenceTracker {
  if (!globalPresenceRef.__ps99PresenceTracker) {
    globalPresenceRef.__ps99PresenceTracker = new PresenceTracker(DEFAULT_PRESENCE_TTL_MS);
  }
  return globalPresenceRef.__ps99PresenceTracker;
}
