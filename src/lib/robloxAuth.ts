export interface RobloxSessionPayload {
  connected: boolean;
  sessionToken?: string;
  robloxUser?: {
    id: number;
    username: string;
    displayName: string;
    avatarUrl: string;
    verificationMethod?: string;
  };
  profile?: any;
  trades?: any[];
  transactions?: any[];
  backupToken?: string;
  profileWasMissing?: boolean;
}

const ROBLOX_SESSION_STORAGE_KEY = 'ps99_roblox_sid';
const DISCORD_SESSION_STORAGE_KEY_FOR_ROBLOX = 'ps99_discord_sid';

function readStoredDiscordHeader(): Record<string, string> {
  try {
    if (typeof window === 'undefined') return {};
    const tok =
      window.localStorage.getItem(DISCORD_SESSION_STORAGE_KEY_FOR_ROBLOX) ||
      window.sessionStorage.getItem(DISCORD_SESSION_STORAGE_KEY_FOR_ROBLOX);
    return tok ? { 'X-Discord-Session': tok } : {};
  } catch {
    return {};
  }
}

let memoryRobloxSessionToken: string | null = (() => {
  try {
    if (typeof window === 'undefined') return null;
    const fromLocal = window.localStorage.getItem(ROBLOX_SESSION_STORAGE_KEY);
    if (fromLocal) return fromLocal;
    const fromSession = window.sessionStorage.getItem(ROBLOX_SESSION_STORAGE_KEY);
    if (fromSession) {
      window.localStorage.setItem(ROBLOX_SESSION_STORAGE_KEY, fromSession);
      return fromSession;
    }
    return null;
  } catch {
    return null;
  }
})();

export function getRobloxSessionToken(): string | null {
  return memoryRobloxSessionToken;
}

export function setRobloxSessionToken(token: string | null): void {
  memoryRobloxSessionToken = token;
  try {
    if (typeof window !== 'undefined') {
      if (token) {
        window.localStorage.setItem(ROBLOX_SESSION_STORAGE_KEY, token);
        window.sessionStorage.setItem(ROBLOX_SESSION_STORAGE_KEY, token);
      } else {
        window.localStorage.removeItem(ROBLOX_SESSION_STORAGE_KEY);
        window.sessionStorage.removeItem(ROBLOX_SESSION_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearRobloxSessionToken(): void {
  setRobloxSessionToken(null);
}

export function buildRobloxHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  if (memoryRobloxSessionToken) {
    headers['X-Roblox-Session'] = memoryRobloxSessionToken;
  }
  return headers;
}

export async function fetchRobloxAuthStatus(): Promise<RobloxSessionPayload> {
  const res = await fetch('/api/roblox/auth/status', {
    credentials: 'include',
    headers: buildRobloxHeaders(readStoredDiscordHeader()),
  });
  if (!res.ok) return { connected: false };
  const parsed = await parseApiResponse<RobloxSessionPayload>(res, '/api/roblox/auth/status');
  return parsed.ok && parsed.data ? parsed.data : { connected: false };
}

export interface ParsedApiResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  errorMessage: string | null;
  transient: boolean;
}

export function parseApiResponseBody<T = Record<string, any>>(
  rawText: string,
  status: number,
  ok: boolean,
  contentType?: string | null,
  endpointLabel = 'API'
): ParsedApiResult<T> {
  const trimmed = rawText.trim();
  const looksLikeHtml =
    (contentType || '').toLowerCase().includes('text/html') ||
    trimmed.startsWith('<!') ||
    trimmed.toLowerCase().startsWith('<html');

  let data: T | null = null;
  if (trimmed && !looksLikeHtml) {
    try {
      data = JSON.parse(trimmed) as T;
    } catch {
      data = null;
    }
  }

  if (ok && data !== null) {
    return { ok: true, status, data, errorMessage: null, transient: false };
  }

  const jsonErr =
    data && typeof data === 'object' && typeof (data as Record<string, unknown>).error === 'string'
      ? String((data as Record<string, unknown>).error)
      : data && typeof data === 'object' && typeof (data as Record<string, unknown>).message === 'string'
        ? String((data as Record<string, unknown>).message)
        : null;

  if (jsonErr) {
    return {
      ok: false,
      status,
      data,
      errorMessage: jsonErr,
      transient: status === 429 || status >= 500,
    };
  }

  if (looksLikeHtml) {
    if (status === 502 || status === 503 || status === 504) {
      return {
        ok: false,
        status,
        data: null,
        errorMessage: `Server gateway temporarily unavailable (HTTP ${status}). Please wait a few seconds and try again.`,
        transient: true,
      };
    }
    return {
      ok: false,
      status,
      data: null,
      errorMessage: `Backend endpoint ${endpointLabel} returned a webpage instead of API data (HTTP ${status}). Make sure the full-stack Node server is running (npm start).`,
      transient: false,
    };
  }

  return {
    ok: false,
    status,
    data,
    errorMessage: `Request to ${endpointLabel} failed (HTTP ${status || 'unknown'}).`,
    transient: status === 0 || status === 429 || status >= 500,
  };
}

async function parseApiResponse<T = Record<string, any>>(
  res: Response,
  endpointLabel: string
): Promise<ParsedApiResult<T>> {
  const rawText = await res.text();
  return parseApiResponseBody<T>(
    rawText,
    res.status,
    res.ok,
    res.headers.get('content-type'),
    endpointLabel
  );
}

export interface RobloxLookupUser {
  id: number;
  name: string;
  displayName: string;
  hasVerifiedBadge: boolean;
  created: string | null;
  avatarUrl: string | null;
}

export interface RobloxLookupResponse {
  user: RobloxLookupUser;
  challengeCode: string;
  challengeToken?: string;
  error?: string;
}

export async function lookupRobloxAccount(
  rawUsername: string
): Promise<{ ok: true; data: RobloxLookupResponse } | { ok: false; error: string }> {
  const username = rawUsername.trim().replace(/^@+/, '');
  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch('/api/roblox/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username }),
        signal: controller.signal,
      });
      const parsed = await parseApiResponse<RobloxLookupResponse>(res, '/api/roblox/lookup');
      if (parsed.ok && parsed.data?.user) {
        return { ok: true, data: parsed.data };
      }
      if (parsed.transient && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 450));
        continue;
      }
      return {
        ok: false,
        error: parsed.errorMessage || 'Could not find Roblox user.',
      };
    } catch (err) {
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 450));
        continue;
      }
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return {
        ok: false,
        error: isAbort
          ? 'Roblox lookup timed out. Please try again.'
          : 'Could not reach the 99flip backend server to look up this Roblox account. Make sure the server is running and try again.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return { ok: false, error: 'Could not find Roblox user.' };
}

export async function verifyRobloxBioRequest(payload: {
  userId: number;
  challengeCode: string;
  challengeToken?: string;
  signIn: boolean;
}): Promise<{ ok: true; data: any } | { ok: false; error: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14000);
  try {
    const res = await fetch('/api/roblox/verify-bio', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...readStoredDiscordHeader() },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const parsed = await parseApiResponse<any>(res, '/api/roblox/verify-bio');
    if (parsed.data) {
      return { ok: true, data: parsed.data };
    }
    return {
      ok: false,
      error: parsed.errorMessage || 'Error contacting Roblox Bio Verification API.',
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      error: isAbort
        ? 'Roblox Bio Verification timed out. Please try again.'
        : 'Could not reach the 99flip backend server for bio verification.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function logoutRobloxSession(): Promise<void> {
  try {
    await fetch('/api/roblox/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: buildRobloxHeaders(),
    });
  } catch {
    // Ignore network logout errors
  } finally {
    clearRobloxSessionToken();
  }
}

