import type { OnlinePresenceSummary } from '../types';

const BROWSER_ID_STORAGE_KEY = 'ps99_presence_client_id';
const USER_BACKUP_STORAGE_KEY = 'ps99_signed_progress_backup_v1';
const OWNER_BACKUP_STORAGE_KEY = 'ps99_owner_directory_backup_v1';

let fallbackBrowserId: string | null = null;
let inMemoryTabId: string | null = null;

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

/** Unique per-browser-tab ID so closing 1 of 2 open tabs does not disconnect the user */
export function getPresenceTabId(): string {
  if (typeof window === 'undefined') return 'ssr_tab';
  if (!inMemoryTabId) {
    inMemoryTabId = generateId('t');
  }
  return inMemoryTabId;
}

/** Persistent per-browser ID used to deduplicate multiple open tabs of the same visitor */
export function getOrCreatePresenceClientId(): string {
  if (typeof window === 'undefined') {
    return 'ssr_client';
  }
  try {
    const existing = window.localStorage.getItem(BROWSER_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const generated = generateId('c');
    window.localStorage.setItem(BROWSER_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    if (!fallbackBrowserId) {
      fallbackBrowserId = generateId('c');
    }
    return fallbackBrowserId;
  }
}

export async function sendPresenceHeartbeat(
  page: string,
  headers: Record<string, string>
): Promise<OnlinePresenceSummary | null> {
  try {
    const browserId = getOrCreatePresenceClientId();
    const tabId = getPresenceTabId();
    const res = await fetch('/api/presence/heartbeat', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify({ clientId: browserId, browserId, tabId, page }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as OnlinePresenceSummary;
    if (typeof data?.onlineCount === 'number') {
      return data;
    }
    return null;
  } catch {
    return null;
  }
}

export function sendPresenceLeaveBeacon(logout = false): void {
  if (typeof window === 'undefined') return;
  const browserId = getOrCreatePresenceClientId();
  const tabId = getPresenceTabId();
  const payload = JSON.stringify({ clientId: browserId, browserId, tabId, logout });
  try {
    if (!logout && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'text/plain;charset=UTF-8' });
      navigator.sendBeacon('/api/presence/leave', blob);
      return;
    }
  } catch {
    // Fallback to keepalive fetch
  }
  try {
    void fetch('/api/presence/leave', {
      method: 'POST',
      keepalive: true,
      credentials: 'include',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: payload,
    });
  } catch {
    // Ignore unload errors
  }
}

/**
 * Opens a real-time Server-Sent Events stream for instant online counter updates (< 50ms)
 * and immediate server-side disconnect detection when the tab closes.
 */
export function connectPresenceStream(
  page: string,
  onUpdate: (summary: OnlinePresenceSummary) => void
): () => void {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
    return () => {};
  }
  const browserId = getOrCreatePresenceClientId();
  const tabId = getPresenceTabId();
  const qs = new URLSearchParams({
    tabId,
    browserId,
    page: page || 'home',
  });
  let closed = false;
  let source: EventSource | null = null;

  try {
    source = new EventSource(`/api/presence/stream?${qs.toString()}`, {
      withCredentials: true,
    });
    source.onmessage = (event) => {
      if (closed || !event.data) return;
      try {
        const parsed = JSON.parse(event.data) as OnlinePresenceSummary;
        if (typeof parsed?.onlineCount === 'number') {
          onUpdate(parsed);
        }
      } catch {
        // Ignore keepalive or malformed frame
      }
    };
  } catch {
    // Fallback polling in App.tsx handles environments without EventSource
  }

  return () => {
    closed = true;
    if (source) {
      try {
        source.close();
      } catch {
        // Ignore close errors
      }
      source = null;
    }
  };
}

interface StoredBackupMap {
  [uid: string]: {
    token: string;
    score: number;
    savedAtMs: number;
  };
}

function readBackupMap(): StoredBackupMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(USER_BACKUP_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as StoredBackupMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveSignedUserBackupToken(uid: string, token: string, progressScore: number): void {
  if (typeof window === 'undefined' || !uid || !token) return;
  try {
    const map = readBackupMap();
    const existing = map[uid];
    // Never overwrite a rich saved backup with a 0-progress empty shell after a container wipe!
    if (existing && existing.score > 0 && progressScore <= 0) {
      return;
    }
    map[uid] = {
      token,
      score: Math.max(0, progressScore),
      savedAtMs: Date.now(),
    };
    window.localStorage.setItem(USER_BACKUP_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function getSavedUserBackupToken(uid: string): { token: string; score: number } | null {
  if (!uid) return null;
  const map = readBackupMap();
  const entry = map[uid];
  if (!entry?.token) return null;
  return { token: entry.token, score: entry.score || 0 };
}

export function saveSignedOwnerDirectoryBackup(token: string, usersCount: number): void {
  if (typeof window === 'undefined' || !token) return;
  try {
    const existing = getSavedOwnerDirectoryBackup();
    // Never overwrite a multi-user backup with a smaller/empty snapshot after a container wipe
    if (existing && existing.usersCount > usersCount && usersCount <= 1) {
      return;
    }
    window.localStorage.setItem(
      OWNER_BACKUP_STORAGE_KEY,
      JSON.stringify({
        token,
        usersCount,
        savedAtMs: Date.now(),
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function getSavedOwnerDirectoryBackup(): { token: string; usersCount: number } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(OWNER_BACKUP_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: string; usersCount?: number };
    if (!parsed?.token) return null;
    return {
      token: parsed.token,
      usersCount: Number(parsed.usersCount) || 0,
    };
  } catch {
    return null;
  }
}
