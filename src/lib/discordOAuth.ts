import { buildRobloxHeaders } from './robloxAuth';

export function isTrustedOAuthOrigin(origin: string): boolean {
  return origin === window.location.origin;
}

export interface DiscordSessionPayload {
  connected: boolean;
  discordUser?: {
    id: string;
    username: string;
    globalName: string;
    avatarUrl: string;
    email?: string | null;
  };
  guildJoinStatus?: 'joined' | 'already_member' | 'skipped' | 'error';
  guildJoinError?: string | null;
  profile?: any;
  trades?: any[];
  transactions?: any[];
  backupToken?: string;
  profileWasMissing?: boolean;
}

export interface DiscordConfigStatus {
  oauthConfigured: boolean;
  botConfigured: boolean;
  guildConfigured: boolean;
  botOnline: boolean;
  ownerOnlyTickets: boolean;
  redirectUri: string;
}

// Session token persisted in localStorage so reloads & new tabs retain login even when iframe cookies are blocked
const DISCORD_SESSION_STORAGE_KEY = 'ps99_discord_sid';

let memoryDiscordSessionToken: string | null = (() => {
  try {
    if (typeof window === 'undefined') return null;
    const fromLocal = window.localStorage.getItem(DISCORD_SESSION_STORAGE_KEY);
    if (fromLocal) return fromLocal;
    const fromSession = window.sessionStorage.getItem(DISCORD_SESSION_STORAGE_KEY);
    if (fromSession) {
      window.localStorage.setItem(DISCORD_SESSION_STORAGE_KEY, fromSession);
      return fromSession;
    }
    return null;
  } catch {
    return null;
  }
})();

export function getDiscordSessionToken(): string | null {
  return memoryDiscordSessionToken;
}

export function setDiscordSessionToken(token: string | null): void {
  memoryDiscordSessionToken = token;
  try {
    if (typeof window !== 'undefined') {
      if (token) {
        window.localStorage.setItem(DISCORD_SESSION_STORAGE_KEY, token);
        window.sessionStorage.setItem(DISCORD_SESSION_STORAGE_KEY, token);
      } else {
        window.localStorage.removeItem(DISCORD_SESSION_STORAGE_KEY);
        window.sessionStorage.removeItem(DISCORD_SESSION_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearDiscordSessionToken(): void {
  setDiscordSessionToken(null);
}

export function buildDiscordHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  if (memoryDiscordSessionToken) {
    headers['X-Discord-Session'] = memoryDiscordSessionToken;
  }
  return headers;
}

async function sha256HexClient(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return '';
}

function randomProofHex(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function fetchDiscordConfigStatus(): Promise<DiscordConfigStatus | null> {
  try {
    const res = await fetch('/api/discord/config-status', { credentials: 'include' });
    if (!res.ok) return null;
    return (await res.json()) as DiscordConfigStatus;
  } catch {
    return null;
  }
}

export async function fetchDiscordAuthStatus(): Promise<DiscordSessionPayload> {
  const res = await fetch('/api/auth/status', {
    credentials: 'include',
    headers: buildRobloxHeaders(buildDiscordHeaders()),
  });
  if (!res.ok) return { connected: false };
  return (await res.json()) as DiscordSessionPayload;
}

export async function retryDiscordGuildJoin(): Promise<DiscordSessionPayload> {
  const res = await fetch('/api/discord/retry-join', {
    method: 'POST',
    credentials: 'include',
    headers: buildDiscordHeaders({ 'Content-Type': 'application/json' }),
  });
  const data = (await res.json().catch(() => ({}))) as DiscordSessionPayload & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Could not auto-join Discord server.');
  }
  return data;
}

const DISCORD_PROOF_STORAGE_KEY = 'ps99_discord_proof';

function savePendingProof(proof: string | null): void {
  try {
    if (typeof window !== 'undefined') {
      if (proof) window.sessionStorage.setItem(DISCORD_PROOF_STORAGE_KEY, proof);
      else window.sessionStorage.removeItem(DISCORD_PROOF_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function readPendingProof(): string | null {
  try {
    return typeof window !== 'undefined'
      ? window.sessionStorage.getItem(DISCORD_PROOF_STORAGE_KEY)
      : null;
  } catch {
    return null;
  }
}

export async function claimPendingDiscordHashSession(): Promise<DiscordSessionPayload | null> {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash || '';
  if (!hash.startsWith('#discord_claim=')) return null;
  const claimCode = decodeURIComponent(hash.slice('#discord_claim='.length));
  window.history.replaceState(null, '', window.location.pathname + window.location.search);

  const clientProof = readPendingProof() || '';
  savePendingProof(null);
  if (!claimCode || !clientProof) {
    const status = await fetchDiscordAuthStatus().catch(() => ({ connected: false }));
    return status.connected ? status : null;
  }

  const claimRes = await fetch('/api/auth/claim', {
    method: 'POST',
    credentials: 'include',
    headers: buildRobloxHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ claimCode, clientProof }),
  });
  const claimData = (await claimRes.json().catch(() => ({}))) as DiscordSessionPayload & {
    sessionToken?: string;
  };
  if (claimRes.ok && claimData.connected) {
    if (claimData.sessionToken) {
      setDiscordSessionToken(claimData.sessionToken);
    }
    return claimData;
  }
  return null;
}

export async function startDiscordOAuthPopup(): Promise<DiscordSessionPayload> {
  // Open popup synchronously inside click gesture so browsers never block it
  const popup = window.open(
    '',
    'discord_oauth_popup',
    'width=540,height=740,menubar=no,toolbar=no'
  );
  if (!popup) {
    throw new Error('Popup was blocked. Please allow popups for this site to verify Discord.');
  }

  try {
    popup.document.title = '99flip · Connecting to Discord';
    popup.document.body.innerHTML =
      '<div style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#070b12;color:#e2e8f0;font-family:system-ui,sans-serif;text-align:center;"><div style="padding:24px 28px;background:#0e1523;border:1px solid rgba(255,255,255,0.1);border-radius:16px;"><p style="margin:0 0 6px;font-weight:700;font-size:15px;">Connecting to Discord...</p><p style="margin:0;font-size:12px;color:#94a3b8;">Preparing secure OAuth verification</p></div></div>';
  } catch {
    // Ignore cross-origin frame write errors
  }

  const clientProof = randomProofHex();
  savePendingProof(clientProof);
  const proofHash = await sha256HexClient(clientProof);

  let authUrl: string;
  try {
    const query = proofHash ? `?proofHash=${encodeURIComponent(proofHash)}` : '';
    const urlRes = await fetch(`/api/auth/url${query}`, { credentials: 'include' });
    const urlData = (await urlRes.json()) as { url?: string; error?: string };
    if (!urlRes.ok || !urlData.url) {
      throw new Error(urlData.error || 'Discord OAuth is not configured yet.');
    }
    authUrl = urlData.url;
  } catch (err) {
    savePendingProof(null);
    try {
      popup.close();
    } catch {
      // Ignore
    }
    throw err;
  }

  // Navigate the synchronously-opened popup to Discord's authorize URL directly
  popup.location.href = authUrl;

  return new Promise<DiscordSessionPayload>((resolve, reject) => {
    let settled = false;
    let channel: BroadcastChannel | null = null;
    let closeGraceTimer: number | null = null;
    let proofPollTimer: number | null = null;
    let pollTimer: number | null = null;
    let timeoutTimer: number | null = null;

    const cleanup = () => {
      window.removeEventListener('message', handleMessage);
      if (proofPollTimer !== null) {
        window.clearInterval(proofPollTimer);
        proofPollTimer = null;
      }
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
      if (timeoutTimer !== null) {
        window.clearTimeout(timeoutTimer);
        timeoutTimer = null;
      }
      if (closeGraceTimer !== null) {
        window.clearTimeout(closeGraceTimer);
        closeGraceTimer = null;
      }
      if (channel) {
        try {
          channel.close();
        } catch {
          // Ignore
        }
        channel = null;
      }
    };

    const finishSuccess = async (claimCode?: string | null) => {
      if (settled) return;
      settled = true;
      cleanup();
      savePendingProof(null);
      try {
        if (claimCode) {
          const claimRes = await fetch('/api/auth/claim', {
            method: 'POST',
            credentials: 'include',
            headers: buildRobloxHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ claimCode, clientProof }),
          });
          const claimData = (await claimRes.json().catch(() => ({}))) as DiscordSessionPayload & {
            sessionToken?: string;
            error?: string;
          };
          if (claimRes.ok && claimData.connected) {
            if (claimData.sessionToken) {
              setDiscordSessionToken(claimData.sessionToken);
            }
            resolve(claimData);
            return;
          }
        }

        // Fallback if claim-by-proof already activated the session concurrently
        const proofRes = await fetch('/api/auth/claim-by-proof', {
          method: 'POST',
          credentials: 'include',
          headers: buildRobloxHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ clientProof }),
        }).catch(() => null);
        if (proofRes?.ok) {
          const proofData = (await proofRes.json().catch(() => ({}))) as DiscordSessionPayload & {
            sessionToken?: string;
          };
          if (proofData.connected) {
            if (proofData.sessionToken) {
              setDiscordSessionToken(proofData.sessionToken);
            }
            resolve(proofData);
            return;
          }
        }

        const status = await fetchDiscordAuthStatus();
        if (!status.connected) {
          reject(
            new Error(
              'Discord session could not be verified. Please allow popups/cookies or try again.'
            )
          );
          return;
        }
        resolve(status);
      } catch {
        reject(new Error('Failed to check Discord verification status.'));
      }
    };

    const finishError = (msg: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      savePendingProof(null);
      reject(new Error(msg));
    };

    const handlePayload = (data: any) => {
      if (data?.type === 'OAUTH_AUTH_SUCCESS') {
        void finishSuccess(typeof data?.claimCode === 'string' ? data.claimCode : null);
      } else if (data?.type === 'OAUTH_AUTH_ERROR') {
        finishError(data?.error || 'Discord authentication failed.');
      }
    };

    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (event.source !== popup) return;
      handlePayload(event.data);
    };

    window.addEventListener('message', handleMessage);

    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel('ps99_discord_oauth');
        channel.onmessage = (event) => handlePayload(event.data);
      }
    } catch {
      // Ignore BroadcastChannel errors
    }

    let pollInFlight = false;
    const claimByProofIfReady = async (): Promise<boolean> => {
      if (settled || pollInFlight) return false;
      pollInFlight = true;
      try {
        const res = await fetch('/api/auth/claim-by-proof', {
          method: 'POST',
          credentials: 'include',
          headers: buildRobloxHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ clientProof }),
        });
        if (!res.ok) return false;
        const data = (await res.json().catch(() => ({}))) as DiscordSessionPayload & {
          sessionToken?: string;
        };
        if (data.connected) {
          if (data.sessionToken) {
            setDiscordSessionToken(data.sessionToken);
          }
          if (!settled) {
            settled = true;
            cleanup();
            savePendingProof(null);
            try {
              if (!popup.closed) popup.close();
            } catch {
              // Ignore
            }
            resolve(data);
          }
          return true;
        }
      } catch {
        // Ignore transient poll errors while user completes Discord consent
      } finally {
        pollInFlight = false;
      }
      return false;
    };

    proofPollTimer = window.setInterval(() => {
      void claimByProofIfReady();
    }, 1100);

    pollTimer = window.setInterval(() => {
      if (!popup.closed || settled || closeGraceTimer !== null) return;
      // Grace period so postMessage / BroadcastChannel / proof-claim delivers before erroring
      closeGraceTimer = window.setTimeout(async () => {
        if (settled) return;
        const claimed = await claimByProofIfReady();
        if (claimed || settled) return;
        try {
          const status = await fetchDiscordAuthStatus();
          if (status.connected) {
            if (!settled) {
              settled = true;
              cleanup();
              savePendingProof(null);
              resolve(status);
            }
            return;
          }
        } catch {
          // Ignore transient status error
        }
        finishError('Discord verification window was closed before completing. Try the "Open Discord in New Tab" button below.');
      }, 1500);
    }, 400);

    timeoutTimer = window.setTimeout(() => {
      finishError('Discord verification timed out. Please try again.');
    }, 180_000);
  });
}

/**
 * Generates a direct `/api/auth/start?proofHash=...` URL suitable for `<a target="_blank">`
 * alongside a `startPolling` callback that claims the Discord session once triggered.
 */
export async function prepareDirectDiscordTabFlow(
  onConnected: (payload: DiscordSessionPayload) => void
): Promise<{ href: string; startPolling: () => void; stop: () => void }> {
  const clientProof = randomProofHex();
  savePendingProof(clientProof);
  const proofHash = await sha256HexClient(clientProof);
  const href = proofHash
    ? `/api/auth/start?proofHash=${encodeURIComponent(proofHash)}`
    : '/api/auth/start';

  let stopped = false;
  let started = false;
  let inFlight = false;
  let timer: number | null = null;
  let maxTimeout: number | null = null;

  const stop = () => {
    stopped = true;
    if (timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
    if (maxTimeout !== null) {
      window.clearTimeout(maxTimeout);
      maxTimeout = null;
    }
  };

  const check = async () => {
    if (stopped || inFlight) return;
    inFlight = true;
    try {
      const res = await fetch('/api/auth/claim-by-proof', {
        method: 'POST',
        credentials: 'include',
        headers: buildRobloxHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ clientProof }),
      });
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as DiscordSessionPayload & {
          sessionToken?: string;
        };
        if (data.connected) {
          savePendingProof(null);
          if (data.sessionToken) {
            setDiscordSessionToken(data.sessionToken);
          }
          stop();
          onConnected(data);
        }
      }
    } catch {
      // Ignore transient polling errors
    } finally {
      inFlight = false;
    }
  };

  const startPolling = () => {
    if (stopped || started) return;
    started = true;
    timer = window.setInterval(() => {
      void check();
    }, 1300);
    maxTimeout = window.setTimeout(stop, 300_000);
  };

  return { href, startPolling, stop };
}
