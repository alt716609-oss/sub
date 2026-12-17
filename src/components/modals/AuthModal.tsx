import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Gamepad2,
  Loader2,
  Lock,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { DISCORD_INVITE_URL } from '../../data/mockData';
import {
  fetchDiscordConfigStatus,
  prepareDirectDiscordTabFlow,
  type DiscordConfigStatus,
  type DiscordSessionPayload,
} from '../../lib/discordOAuth';
import {
  lookupRobloxAccount,
  setRobloxSessionToken,
  verifyRobloxBioRequest,
  type RobloxSessionPayload,
} from '../../lib/robloxAuth';
import { playClick } from '../../lib/soundFx';
import { AvatarImage } from '../Icons';
import { ModalShell } from './ModalShell';

interface LookedUpUser {
  id: number;
  name: string;
  displayName: string;
  hasVerifiedBadge: boolean;
  created: string | null;
  avatarUrl: string | null;
}

interface DiagnosticItem {
  endpoint: string;
  status: number;
  bioReturned: boolean;
  note: string;
}

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  isSignedIn: boolean;
  discordUsername?: string | null;
  discordAvatarUrl?: string | null;
  discordGuildJoined?: boolean;
  discordGuildJoinStatus?: 'joined' | 'already_member' | 'skipped' | 'error';
  discordGuildJoinError?: string | null;
  robloxId?: number;
  robloxUsername?: string | null;
  isRobloxVerified?: boolean;
  verificationMethod?: string;
  onDiscordSignIn: () => Promise<void>;
  onDiscordSessionConnected?: (payload: DiscordSessionPayload) => Promise<void> | void;
  onRobloxBioSignIn: (payload: RobloxSessionPayload) => Promise<void>;
  onRetryGuildJoin: () => Promise<void>;
  onLinkRoblox: (data: {
    robloxId: number;
    robloxUsername: string;
    displayName: string;
    avatarUrl: string;
    isVerified: boolean;
    verificationMethod: string;
  }) => Promise<void>;
}

export function AuthModal({
  open,
  onClose,
  isSignedIn,
  discordUsername,
  discordAvatarUrl,
  discordGuildJoined,
  discordGuildJoinStatus,
  discordGuildJoinError,
  robloxId,
  robloxUsername,
  isRobloxVerified,
  verificationMethod,
  onDiscordSignIn,
  onDiscordSessionConnected,
  onRobloxBioSignIn,
  onRetryGuildJoin,
  onLinkRoblox,
}: AuthModalProps) {
  const [signingInDiscord, setSigningInDiscord] = useState(false);
  const [retryingJoin, setRetryingJoin] = useState(false);
  const [showSafestDetails, setShowSafestDetails] = useState(false);
  const [robloxSignInMode, setRobloxSignInMode] = useState(false);

  const [usernameInput, setUsernameInput] = useState('');
  const [loadingLookup, setLoadingLookup] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [savingLink, setSavingLink] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lookedUp, setLookedUp] = useState<LookedUpUser | null>(null);
  const [challengeCode, setChallengeCode] = useState<string>('');
  const [challengeToken, setChallengeToken] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [copiedCallback, setCopiedCallback] = useState(false);
  const [diagnostics, setDiagnostics] = useState<DiagnosticItem[]>([]);
  const [bioHiddenNotice, setBioHiddenNotice] = useState<string | null>(null);
  const [verifiedNotice, setVerifiedNotice] = useState<{
    username: string;
    robloxId: number;
    avatarUrl?: string;
    isDirectSignIn: boolean;
  } | null>(null);
  const [configStatus, setConfigStatus] = useState<DiscordConfigStatus | null>(null);
  const [directDiscordHref, setDirectDiscordHref] = useState('/api/auth/start');
  const startDiscordTabPollRef = useRef<(() => void) | null>(null);
  const onDiscordConnectedRef = useRef(onDiscordSessionConnected);
  onDiscordConnectedRef.current = onDiscordSessionConnected;

  useEffect(() => {
    if (!open) return;
    let active = true;
    let stopTabFlow: (() => void) | null = null;

    fetchDiscordConfigStatus()
      .then((status) => {
        if (active) setConfigStatus(status);
      })
      .catch(() => {});

    if (!discordUsername) {
      prepareDirectDiscordTabFlow((payload) => {
        if (!active) return;
        void Promise.resolve(onDiscordConnectedRef.current?.(payload));
      })
        .then((flow) => {
          if (!active) {
            flow.stop();
            return;
          }
          stopTabFlow = flow.stop;
          startDiscordTabPollRef.current = flow.startPolling;
          setDirectDiscordHref(flow.href);
        })
        .catch(() => {});
    }

    return () => {
      active = false;
      startDiscordTabPollRef.current = null;
      stopTabFlow?.();
    };
  }, [open, discordUsername]);

  const handleReset = () => {
    setLookedUp(null);
    setChallengeCode('');
    setChallengeToken('');
    setError(null);
    setDiagnostics([]);
    setBioHiddenNotice(null);
  };

  const handleCloseModal = () => {
    setVerifiedNotice(null);
    setRobloxSignInMode(false);
    handleReset();
    onClose();
  };

  const handleDiscordClick = async () => {
    playClick();
    setError(null);
    setSigningInDiscord(true);
    try {
      await onDiscordSignIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Discord sign-in failed. Please try again.');
    } finally {
      setSigningInDiscord(false);
    }
  };

  const handleRetryJoinClick = async () => {
    playClick();
    setError(null);
    setRetryingJoin(true);
    try {
      await onRetryGuildJoin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not auto-join Discord server.');
    } finally {
      setRetryingJoin(false);
    }
  };

  const handleCopyCallback = () => {
    const uri =
      configStatus?.redirectUri ||
      (typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '');
    if (!uri) return;
    navigator.clipboard?.writeText(uri).catch(() => {});
    setCopiedCallback(true);
    setTimeout(() => setCopiedCallback(false), 1800);
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    playClick();
    setError(null);
    setBioHiddenNotice(null);
    setDiagnostics([]);
    setLoadingLookup(true);
    try {
      const result = await lookupRobloxAccount(usernameInput);
      if (result.ok === false) {
        setError(result.error);
        return;
      }
      setLookedUp(result.data.user);
      setChallengeCode(result.data.challengeCode);
      setChallengeToken(result.data.challengeToken || '');
    } finally {
      setLoadingLookup(false);
    }
  };

  const handleVerifyBio = async () => {
    if (!lookedUp) return;
    playClick();
    setVerifying(true);
    setError(null);
    setBioHiddenNotice(null);
    const isDirectSignIn = !isSignedIn;
    try {
      const result = await verifyRobloxBioRequest({
        userId: lookedUp.id,
        challengeCode,
        challengeToken: challengeToken || undefined,
        signIn: isDirectSignIn,
      });
      if (result.ok === false) {
        setError(result.error);
        return;
      }
      const data = result.data;
      if (Array.isArray(data.diagnostics)) {
        setDiagnostics(data.diagnostics);
      }

      if (data.verified) {
        setSavingLink(true);
        if (typeof data.sessionToken === 'string' && data.sessionToken) {
          setRobloxSessionToken(data.sessionToken);
        }
        const verifiedSummary = {
          username: lookedUp.name,
          robloxId: lookedUp.id,
          avatarUrl: lookedUp.avatarUrl || undefined,
          isDirectSignIn,
        };
        if (isDirectSignIn && data.connected) {
          await onRobloxBioSignIn(data as RobloxSessionPayload);
          setSavingLink(false);
          setRobloxSignInMode(false);
          handleReset();
          setVerifiedNotice(verifiedSummary);
          return;
        }

        await onLinkRoblox({
          robloxId: lookedUp.id,
          robloxUsername: lookedUp.name,
          displayName: lookedUp.displayName,
          avatarUrl: lookedUp.avatarUrl || '',
          isVerified: true,
          verificationMethod: `Verified (${data.method})`,
        });
        setSavingLink(false);
        handleReset();
        setVerifiedNotice(verifiedSummary);
        return;
      }

      if (data.reason === 'BIO_HIDDEN_BY_ROBLOX_2026_API') {
        if (isDirectSignIn) {
          setError(
            'Roblox hid this bio from public checks. Set your Roblox About visibility to Everyone or sign in with Discord first.'
          );
        } else {
          setBioHiddenNotice(data.message);
        }
      } else {
        setError(data.message || data.error || 'Verification code not found in your Roblox bio.');
      }
    } catch {
      setError('Error contacting Roblox Bio Verification API.');
    } finally {
      setVerifying(false);
      setSavingLink(false);
    }
  };

  const handleCopy = () => {
    navigator.clipboard?.writeText(challengeCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleRefreshPhrase = async () => {
    if (!lookedUp || loadingLookup) return;
    playClick();
    setError(null);
    setLoadingLookup(true);
    try {
      const result = await lookupRobloxAccount(lookedUp.name);
      if (result.ok === false) {
        setError(result.error);
        return;
      }
      setChallengeCode(result.data.challengeCode);
      setChallengeToken(result.data.challengeToken || '');
    } finally {
      setLoadingLookup(false);
    }
  };

  const handleLookupLink = async () => {
    if (!lookedUp || savingLink) return;
    playClick();
    setSavingLink(true);
    setError(null);
    try {
      await onLinkRoblox({
        robloxId: lookedUp.id,
        robloxUsername: lookedUp.name,
        displayName: lookedUp.displayName,
        avatarUrl: lookedUp.avatarUrl || '',
        isVerified: true,
        verificationMethod: 'Roblox Account Linked',
      });
      const verifiedSummary = {
        username: lookedUp.name,
        robloxId: lookedUp.id,
        avatarUrl: lookedUp.avatarUrl || undefined,
        isDirectSignIn: false,
      };
      handleReset();
      setVerifiedNotice(verifiedSummary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save Roblox link.');
    } finally {
      setSavingLink(false);
    }
  };

  const callbackUrlDisplay =
    configStatus?.redirectUri ||
    (typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback');

  const needsSetupBox = Boolean(configStatus && !configStatus.oauthConfigured);

  const renderRobloxVerificationForm = (isDirectSignIn: boolean) =>
    !lookedUp ? (
      <form
        onSubmit={handleLookup}
        className={`space-y-4 ${isSignedIn ? 'pt-2 border-t border-slate-800/80' : ''}`}
      >
        {isDirectSignIn && (
          <div className="flex items-center justify-between gap-2 pb-1">
            <button
              type="button"
              onClick={() => {
                playClick();
                setRobloxSignInMode(false);
                handleReset();
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>All Sign-In Methods</span>
            </button>
            <span className="text-[11px] font-semibold text-emerald-400">
              No Roblox password needed
            </span>
          </div>
        )}

        {isDirectSignIn && (
          <div className="rounded-xl bg-[#080c14] border border-slate-800 p-3.5 text-xs text-slate-300 leading-relaxed space-y-1">
            <p className="font-bold text-white">Sign In with Roblox Bio Verification</p>
            <p className="text-[11px] text-slate-400">
              Paste a one-time phrase into your Roblox About bio to verify ownership. All Gems, PS99 Pets, and match stats save automatically under your account—and if you link Discord, logging in with Discord brings you right back into this Roblox account. Remember to remove the phrase from your bio once verification finishes.
            </p>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1.5">
            Roblox Username
          </label>
          <input
            type="text"
            value={usernameInput}
            onChange={(e) => setUsernameInput(e.target.value)}
            placeholder="e.g. littlechimp_og"
            required
            className="w-full bg-[#080c14] border border-slate-700 focus:border-sky-500 rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none"
          />
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={loadingLookup || usernameInput.trim().length < 3}
          className="btn-emerald w-full disabled:opacity-50 text-slate-950 text-sm font-extrabold py-3 rounded-xl flex items-center justify-center gap-2 cursor-pointer"
        >
          {loadingLookup ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Gamepad2 className="w-4 h-4" />
          )}
          <span>
            {loadingLookup
              ? 'Searching Roblox...'
              : isDirectSignIn
                ? 'Continue to Bio Code'
                : 'Look Up Roblox Account'}
          </span>
        </button>
      </form>
    ) : (
      <div className={`space-y-4 ${isSignedIn ? 'pt-2 border-t border-slate-800/80' : ''}`}>
        {isDirectSignIn && (
          <button
            type="button"
            onClick={() => {
              playClick();
              setRobloxSignInMode(false);
              handleReset();
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>All Sign-In Methods</span>
          </button>
        )}

        <div className="rounded-xl bg-[#080c14] border border-slate-800 p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <AvatarImage
              src={lookedUp.avatarUrl || undefined}
              username={lookedUp.name}
              sizeClass="w-12 h-12"
            />
            <div className="min-w-0">
              <p className="text-sm font-bold text-white truncate">{lookedUp.displayName}</p>
              <p className="text-xs text-slate-400 font-mono-num">
                @{lookedUp.name} · ID {lookedUp.id}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="text-xs text-sky-400 hover:underline cursor-pointer shrink-0"
          >
            Change
          </button>
        </div>

        <div className="rounded-xl bg-[#080c14] border border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white">
              Paste this phrase into your Roblox About / Bio
            </span>
            <a
              href={`https://www.roblox.com/users/${lookedUp.id}/profile`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300"
            >
              <span>Open Profile</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#101724] border border-slate-700 rounded-xl px-3.5 py-2.5">
            <code className="font-mono-num text-xs font-bold text-sky-300 select-all break-words">
              {challengeCode}
            </code>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleRefreshPhrase}
                disabled={loadingLookup}
                title="Generate a different word phrase"
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-white disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingLookup ? 'animate-spin' : ''}`} />
                <span>New Phrase</span>
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-lg bg-amber-500/10 border border-amber-500/35 px-3 py-2 text-[11px] text-amber-200 leading-relaxed">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              <strong className="text-amber-300">Reminder:</strong> Once verification completes, remember to remove this verification code from your Roblox About / Bio!
            </span>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {bioHiddenNotice && !isDirectSignIn && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200 space-y-2.5">
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{bioHiddenNotice}</p>
            </div>
            <button
              type="button"
              onClick={handleLookupLink}
              disabled={savingLink}
              className="w-full bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs py-2.5 rounded-lg transition-colors cursor-pointer"
            >
              {savingLink
                ? 'Linking Account...'
                : `Link @${lookedUp.name} via Lookup`}
            </button>
          </div>
        )}

        {diagnostics.length > 0 && (
          <div className="rounded-xl bg-[#080c14] border border-slate-800 p-3 space-y-1.5">
            <p className="text-[11px] font-semibold text-slate-300">
              Roblox API Verification Check
            </p>
            {diagnostics.map((d, i) => (
              <div key={i} className="text-[11px] text-slate-400 flex items-start gap-2">
                <span className="font-mono-num text-slate-500 shrink-0">[{d.status}]</span>
                <span>
                  <strong className="text-slate-300">{d.endpoint}:</strong> {d.note}
                </span>
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={handleVerifyBio}
          disabled={verifying || savingLink}
          className="btn-emerald w-full disabled:opacity-50 text-slate-950 text-sm font-extrabold py-3 rounded-xl flex items-center justify-center gap-2 cursor-pointer"
        >
          {verifying || savingLink ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <CheckCircle2 className="w-4 h-4" />
          )}
          <span>
            {verifying
              ? 'Checking Roblox Bio...'
              : isDirectSignIn
                ? 'Verify Bio & Sign In'
                : 'Verify Bio & Link'}
          </span>
        </button>
      </div>
    );

  return (
    <ModalShell
      open={open}
      onClose={handleCloseModal}
      title={
        verifiedNotice
          ? 'Roblox Account Verified'
          : isSignedIn
            ? 'Account Verification & Links'
            : 'Sign In to 99flip'
      }
      subtitle={
        verifiedNotice
          ? 'Your Roblox account and progress are now saved permanently.'
          : isSignedIn
            ? 'Manage Discord login & Roblox bio link — your progress stays saved even after logging out.'
            : 'Sign in with Discord or Roblox Bio Verification. All Gems, Pets & stats are saved permanently.'
      }
      maxWidthClass="max-w-lg"
    >
      <div className="p-4 sm:p-6 space-y-5">
        {verifiedNotice ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 p-4 flex items-center gap-3.5">
              <AvatarImage
                src={verifiedNotice.avatarUrl}
                username={verifiedNotice.username}
                sizeClass="w-12 h-12"
              />
              <div className="min-w-0">
                <p className="text-sm font-bold text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="truncate">@{verifiedNotice.username} Verified &amp; Linked!</span>
                </p>
                <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                  Your Gems, PS99 Pets, and match stats stay saved across logouts. Next time you log in with Discord (or Roblox), you will return directly to this Roblox account.
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-amber-500/15 border border-amber-400/50 p-4 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <p className="font-bold text-amber-300">
                    Important: Remove the Verification Code from Your Roblox Bio
                  </p>
                  <p className="text-amber-100/90 leading-relaxed">
                    Verification is complete—you no longer need the phrase in your Roblox About / Bio. Open your Roblox profile and delete the verification code from your bio right now so nobody else sees it.
                  </p>
                </div>
              </div>
              <a
                href={`https://www.roblox.com/users/${verifiedNotice.robloxId}/profile`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300 hover:text-amber-200 underline"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Roblox Profile to Clean Up Bio</span>
              </a>
            </div>

            <button
              type="button"
              onClick={() => {
                playClick();
                handleCloseModal();
              }}
              className="btn-emerald w-full text-slate-950 text-sm font-extrabold py-3 rounded-xl cursor-pointer"
            >
              Done — Continue to 99flip
            </button>
          </div>
        ) : (
          <>
        {needsSetupBox && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 p-3.5 text-xs text-amber-200 space-y-2">
            <div className="flex items-start gap-2">
              <Wrench className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-amber-300">Discord OAuth Secrets Missing</p>
                <p className="text-[11px] text-amber-100/80 mt-0.5 leading-relaxed">
                  Add <code className="font-mono-num text-white">DISCORD_CLIENT_ID</code> and{' '}
                  <code className="font-mono-num text-white">DISCORD_CLIENT_SECRET</code> in your host Environment Variables / Secrets, and register this Redirect URI in the Discord Developer Portal:
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 bg-[#080c14] border border-amber-500/30 rounded-lg px-2.5 py-2">
              <code className="font-mono-num text-[11px] text-sky-300 truncate select-all">
                {callbackUrlDisplay}
              </code>
              <button
                type="button"
                onClick={handleCopyCallback}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 hover:text-white cursor-pointer shrink-0"
              >
                {copiedCallback ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {!isSignedIn ? (
          robloxSignInMode ? (
            renderRobloxVerificationForm(true)
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl bg-[#080c14] border border-slate-800 p-4 text-xs text-slate-300 leading-relaxed space-y-1.5">
                <p>
                  <strong className="text-white">Discord Login (Recommended):</strong> Sign in once, link your Roblox account, and every future Discord login automatically restores your linked Roblox account, Gems, PS99 Pets, and match stats.
                </p>
                <p className="text-slate-400">
                  Or sign in directly with <strong className="text-slate-200">Roblox Bio Verification</strong> (no password needed — remembers your progress forever).
                </p>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                  {!needsSetupBox &&
                    (error.toLowerCase().includes('discord') ||
                      error.toLowerCase().includes('redirect') ||
                      error.toLowerCase().includes('oauth')) && (
                      <div className="pt-2 border-t border-rose-500/20 space-y-1.5">
                        <p className="text-[11px] text-rose-200/90">
                          Make sure this exact Redirect URI is saved in Discord Developer Portal → OAuth2 → Redirects:
                        </p>
                        <div className="flex items-center justify-between gap-2 bg-[#080c14] border border-rose-500/30 rounded-lg px-2.5 py-1.5">
                          <code className="font-mono-num text-[11px] text-sky-300 truncate select-all">
                            {callbackUrlDisplay}
                          </code>
                          <button
                            type="button"
                            onClick={handleCopyCallback}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-300 hover:text-white cursor-pointer shrink-0"
                          >
                            {copiedCallback ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-400" />
                                <span className="text-emerald-400">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                </div>
              )}

              <div className="space-y-2.5">
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={handleDiscordClick}
                    disabled={signingInDiscord}
                    className="btn-discord w-full disabled:opacity-50 text-white text-sm font-bold py-3 px-4 rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {signingInDiscord ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <MessageSquare className="w-4 h-4" />
                    )}
                    <span>
                      {signingInDiscord ? 'Verifying Discord...' : 'Continue with Discord'}
                    </span>
                  </button>

                  <a
                    href={directDiscordHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => startDiscordTabPollRef.current?.()}
                    className="btn-surface w-full text-[#9aa8ff] text-xs font-semibold py-2 px-3 rounded-xl flex items-center justify-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Discord OAuth in New Tab (if popup closes early)</span>
                  </a>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    setError(null);
                    setRobloxSignInMode(true);
                  }}
                  disabled={signingInDiscord}
                  className="btn-emerald w-full disabled:opacity-50 text-slate-950 text-sm font-extrabold py-3 rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Gamepad2 className="w-4 h-4" />
                  <span>Sign in with Roblox Bio Verification</span>
                </button>

                <div className="pt-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      playClick();
                      setShowSafestDetails((prev) => !prev);
                    }}
                    aria-expanded={showSafestDetails}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{showSafestDetails ? 'Hide security details' : 'Account security details'}</span>
                  </button>
                </div>

                {showSafestDetails && (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 text-xs text-emerald-100 space-y-1.5 animate-modal-enter">
                    <div className="flex items-start gap-2">
                      <Lock className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <ul className="text-[11px] text-emerald-100/85 space-y-1 list-disc pl-4">
                        <li>Zero Roblox password or cookie ever asked — OAuth2 &amp; one-time bio check only.</li>
                        <li>Linking your Roblox account to Discord restores your Roblox account &amp; progress every time you sign in with Discord.</li>
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )
        ) : (
          <div className="space-y-4">
            {/* Persistent Connection Status Cards */}
            <div className="space-y-2">

              {error &&
                (error.toLowerCase().includes('discord') ||
                  error.toLowerCase().includes('redirect') ||
                  error.toLowerCase().includes('oauth') ||
                  error.toLowerCase().includes('popup')) && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 space-y-2">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                    <div className="pt-2 border-t border-rose-500/20 space-y-1.5">
                      <p className="text-[11px] text-rose-200/90">
                        Required Discord OAuth2 Redirect URI:
                      </p>
                      <div className="flex items-center justify-between gap-2 bg-[#080c14] border border-rose-500/30 rounded-lg px-2.5 py-1.5">
                        <code className="font-mono-num text-[11px] text-sky-300 truncate select-all">
                          {callbackUrlDisplay}
                        </code>
                        <button
                          type="button"
                          onClick={handleCopyCallback}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-300 hover:text-white cursor-pointer shrink-0"
                        >
                          {copiedCallback ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-400" />
                              <span className="text-emerald-400">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

              {discordUsername ? (
                <div className="rounded-xl bg-[#5865F2]/15 border border-[#5865F2]/40 p-3 text-xs text-indigo-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {discordAvatarUrl ? (
                        <img
                          src={discordAvatarUrl}
                          alt={discordUsername}
                          referrerPolicy="no-referrer"
                          className="w-7 h-7 rounded-full border border-[#7c88ff]/50 shrink-0"
                        />
                      ) : (
                        <MessageSquare className="w-4 h-4 text-[#7c88ff] shrink-0" />
                      )}
                      <span className="truncate">
                        Discord: <strong className="text-white">@{discordUsername}</strong>
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-[11px] font-semibold ${
                          discordGuildJoined ? 'text-emerald-400' : 'text-amber-300'
                        }`}
                      >
                        {discordGuildJoined ? 'In Server ✓' : 'Verified'}
                      </span>
                      <button
                        type="button"
                        onClick={handleDiscordClick}
                        disabled={signingInDiscord}
                        className="text-[11px] text-indigo-300 hover:text-white underline cursor-pointer"
                      >
                        {signingInDiscord ? 'Syncing...' : 'Re-verify'}
                      </button>
                    </div>
                  </div>

                  {!discordGuildJoined && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#5865F2]/30">
                      <p className="text-[11px] text-amber-200/90 flex-1 min-w-[180px]">
                        {discordGuildJoinError ||
                          (discordGuildJoinStatus === 'skipped'
                            ? 'Bot token or guild ID not set yet — use the invite link or retry after setup.'
                            : 'Not yet added to our Discord server.')}
                      </p>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={handleRetryJoinClick}
                          disabled={retryingJoin}
                          className="inline-flex items-center gap-1 bg-[#5865F2] hover:bg-[#6975ff] disabled:opacity-50 text-white text-[11px] font-semibold px-2.5 py-1.5 rounded-lg cursor-pointer"
                        >
                          {retryingJoin ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3 h-3" />
                          )}
                          <span>Retry Auto-Join</span>
                        </button>
                        <a
                          href={DISCORD_INVITE_URL}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 bg-[#080c14] hover:bg-slate-900 border border-slate-700 text-slate-200 text-[11px] font-semibold px-2.5 py-1.5 rounded-lg"
                        >
                          <span>Invite</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl bg-[#080c14] border border-indigo-500/35 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white">Link Discord (Required for Deposits)</p>
                      <p className="text-[11px] text-slate-400">
                        Auto-joins our server &amp; enables Discord login for your progress.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleDiscordClick}
                      disabled={signingInDiscord}
                      className="bg-[#5865F2] hover:bg-[#6975ff] disabled:opacity-50 text-white text-xs font-semibold px-3.5 py-2 rounded-lg flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      {signingInDiscord ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <MessageSquare className="w-3.5 h-3.5" />
                      )}
                      <span>{signingInDiscord ? 'Linking...' : 'Verify Discord'}</span>
                    </button>
                  </div>
                  <a
                    href={directDiscordHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => startDiscordTabPollRef.current?.()}
                    className="w-full bg-[#141a30] hover:bg-[#1b2342] border border-[#5865F2]/35 text-[#9aa8ff] text-[11px] font-semibold py-1.5 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Open Discord OAuth in New Tab</span>
                  </a>
                </div>
              )}

              {robloxId && robloxId > 0 && isRobloxVerified && (
                <div className="px-3.5 py-2.5 rounded-xl bg-sky-500/10 border border-sky-500/30 text-xs text-sky-200 flex items-center justify-between gap-2">
                  <span className="truncate">
                    Roblox: <strong className="text-white">@{robloxUsername}</strong>{' '}
                    <span className="text-slate-400 font-mono-num">({robloxId})</span>
                  </span>
                  <span className="text-[11px] font-semibold text-emerald-400 shrink-0">
                    {verificationMethod || 'Bio Verified ✓'}
                  </span>
                </div>
              )}
            </div>

            {renderRobloxVerificationForm(false)}
          </div>
        )}
          </>
        )}
      </div>
    </ModalShell>
  );
}
