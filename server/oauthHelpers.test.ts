import test from 'node:test';
import assert from 'node:assert/strict';
import {
  consumeOAuthState,
  consumePendingClaim,
  consumePendingClaimByProof,
  createDiscordSessionToken,
  createOAuthState,
  createPendingClaim,
  createRobloxChallengeToken,
  createRobloxSessionToken,
  deleteDiscordSession,
  deleteRobloxSession,
  getAppUrl,
  getDiscordSession,
  getRedirectUri,
  getRobloxSession,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  resolveRequestOrigin,
  sha256Hex,
  verifyRobloxChallengeToken,
} from './oauthHelpers.ts';

test('OAuth state succeeds with matching cookie nonce and is single-use', () => {
  const proof = 'client-proof-123';
  const { state, nonce } = createOAuthState(sha256Hex(proof));

  const first = consumeOAuthState(state, nonce);
  assert.equal(first.status, 'valid');

  const replay = consumeOAuthState(state, nonce);
  assert.equal(replay.status, 'invalid');
});

test('OAuth state falls back to proof verification when 3P iframe cookie is blocked', () => {
  const proof = 'browser-bound-secret-proof';
  const proofHash = sha256Hex(proof);
  const { state } = createOAuthState(proofHash);

  const consumed = consumeOAuthState(state, undefined);
  assert.equal(consumed.status, 'needs_proof');
  if (consumed.status === 'needs_proof') {
    assert.equal(consumed.proofHash, proofHash);
  }
});

test('OAuth state rejects wrong cookie nonce even when proofHash is set', () => {
  const { state } = createOAuthState(sha256Hex('proof'));
  const result = consumeOAuthState(state, 'tampered-nonce');
  assert.equal(result.status, 'invalid');
});

test('Pending claim activates session only with matching clientProof and is single-use', () => {
  const proof = 'my-unique-proof-hex';
  const sessionId = 'sess-abc-123';
  const claimCode = createPendingClaim(sha256Hex(proof), sessionId, {
    accessToken: 'discord-tok',
    discordUser: {
      id: '123456789012345678',
      username: 'ps99player',
      globalName: 'PS99 Player',
      avatarUrl: 'https://cdn.discordapp.com/embed/avatars/0.png',
    },
    guildJoinStatus: 'joined',
  });

  // Session should NOT be active before claim
  assert.equal(getDiscordSession(sessionId), null);

  // Wrong proof fails and consumes claim
  const bad = consumePendingClaim(claimCode, 'wrong-proof');
  assert.equal(bad, null);
  assert.equal(getDiscordSession(sessionId), null);

  // Fresh claim with valid proof succeeds
  const claimCode2 = createPendingClaim(sha256Hex(proof), sessionId, {
    accessToken: 'discord-tok',
    discordUser: {
      id: '123456789012345678',
      username: 'ps99player',
      globalName: 'PS99 Player',
      avatarUrl: 'https://cdn.discordapp.com/embed/avatars/0.png',
    },
    guildJoinStatus: 'joined',
  });
  const good = consumePendingClaim(claimCode2, proof);
  assert.ok(good);
  assert.equal(good.session.discordUser.username, 'ps99player');
  assert.ok(getDiscordSession(sessionId));

  // Replay fails
  assert.equal(consumePendingClaim(claimCode2, proof), null);
  deleteDiscordSession(sessionId);
});

test('getAppUrl and getRedirectUri handle placeholder MY_APP_URL safely', () => {
  const prev = process.env['APP_URL'];
  process.env['APP_URL'] = 'MY_APP_URL';
  assert.equal(getAppUrl(), 'http://localhost:3000');
  assert.equal(getRedirectUri('/auth/callback'), 'http://localhost:3000/auth/callback');
  assert.equal(isAllowedRequestOrigin('http://localhost:3000'), true);

  process.env['APP_URL'] = 'https://ais-dev-example.run.app/';
  assert.equal(getAppUrl(), 'https://ais-dev-example.run.app');
  assert.equal(getRedirectUri('/auth/callback'), 'https://ais-dev-example.run.app/auth/callback');
  assert.equal(isAllowedRequestOrigin('https://ais-dev-example.run.app'), true);
  assert.equal(isAllowedRequestOrigin('https://evil.example.com'), false);

  if (prev === undefined) delete process.env['APP_URL'];
  else process.env['APP_URL'] = prev;
});

test('resolveRequestOrigin and getRedirectUri prefer configured APP_URL and fall back to custom proxy headers when unset', () => {
  const prevApp = process.env['APP_URL'];
  const prevRender = process.env['RENDER_EXTERNAL_URL'];

  process.env['APP_URL'] = 'MY_APP_URL';
  process.env['RENDER_EXTERNAL_URL'] = 'https://ps99flips.onrender.com/';
  assert.equal(getAppUrl(), 'https://ps99flips.onrender.com');
  assert.equal(
    getRedirectUri('/auth/callback'),
    'https://ps99flips.onrender.com/auth/callback'
  );

  // When no configured URL env is set, custom hosted domain with x-forwarded-host is used
  delete process.env['RENDER_EXTERNAL_URL'];
  const customReq = {
    headers: {
      'x-forwarded-host': 'ps99flip.com',
      'x-forwarded-proto': 'https',
    },
  };
  assert.equal(resolveRequestOrigin(customReq), 'https://ps99flip.com');
  assert.equal(getRedirectUri('/auth/callback', customReq), 'https://ps99flip.com/auth/callback');
  assert.equal(isAllowedRequestOrigin('https://ps99flip.com', customReq), true);
  assert.equal(isAllowedRequestOrigin('https://evil.example.com', customReq), false);

  // When APP_URL IS configured, getRedirectUri strictly matches APP_URL even behind proxy headers
  process.env['APP_URL'] = 'https://ais-pre-example.run.app';
  const aiStudioReq = {
    headers: { host: 'localhost:3000' },
  };
  assert.equal(resolveRequestOrigin(aiStudioReq), 'https://ais-pre-example.run.app');
  assert.equal(
    getRedirectUri('/auth/callback', customReq),
    'https://ais-pre-example.run.app/auth/callback'
  );

  // Invalid/injected host headers are ignored safely
  const spoofedReq = {
    headers: {
      'x-forwarded-host': 'evil.com/steal',
      'x-forwarded-proto': 'https',
    },
  };
  assert.equal(resolveRequestOrigin(spoofedReq), 'https://ais-pre-example.run.app');

  if (prevApp === undefined) delete process.env['APP_URL'];
  else process.env['APP_URL'] = prevApp;
  if (prevRender === undefined) delete process.env['RENDER_EXTERNAL_URL'];
  else process.env['RENDER_EXTERNAL_URL'] = prevRender;
});

test('consumePendingClaimByProof activates session when opener and 3P cookies are unavailable', () => {
  const proof = 'client-proof-hex-abcdef1234567890';
  const sessionId = 'sess-proof-999';
  createPendingClaim(sha256Hex(proof), sessionId, {
    accessToken: 'discord-tok-proof',
    discordUser: {
      id: '987654321098765432',
      username: 'proofuser',
      globalName: 'Proof User',
      avatarUrl: 'https://cdn.discordapp.com/embed/avatars/1.png',
    },
    guildJoinStatus: 'skipped',
  });

  assert.equal(getDiscordSession(sessionId), null);
  const claimed = consumePendingClaimByProof(proof);
  assert.ok(claimed);
  assert.equal(claimed.session.discordUser.username, 'proofuser');
  assert.ok(getDiscordSession(sessionId));

  // Single-use
  assert.equal(consumePendingClaimByProof(proof), null);
  deleteDiscordSession(sessionId);
});

test('OAuth state preserves exact redirectUri and callback HTML handles opener-less success/error', () => {
  const proofHash = sha256Hex('proof-xyz');
  const { state, nonce } = createOAuthState(proofHash, 'https://ps99flip.com/auth/callback');
  const consumed = consumeOAuthState(state, nonce);
  assert.equal(consumed.status, 'valid');
  if (consumed.status === 'valid') {
    assert.equal(consumed.redirectUri, 'https://ps99flip.com/auth/callback');
  }

  const okHtml = renderOAuthCallbackHtml(true, undefined, 'claim-123');
  assert.ok(okHtml.includes('#discord_claim=claim-123'));
  assert.ok(okHtml.includes('ps99_discord_oauth'));

  const errHtml = renderOAuthCallbackHtml(
    false,
    'Invalid redirect_uri',
    undefined,
    'https://ps99flip.com/auth/callback'
  );
  assert.ok(errHtml.includes('Discord Auth Error'));
  assert.ok(errHtml.includes('https://ps99flip.com/auth/callback'));
  assert.ok(errHtml.includes('Back to 99flip'));
});

test('createDiscordSessionToken hydrates across serverless instances and respects revocation', () => {
  const token = createDiscordSessionToken({
    accessToken: 'tok-serverless',
    discordUser: {
      id: '555666777888999000',
      username: 'vercelplayer',
      globalName: 'Vercel Player',
      avatarUrl: 'https://cdn.discordapp.com/embed/avatars/2.png',
    },
    guildJoinStatus: 'already_member',
  });
  assert.ok(token.startsWith('dsess.'));

  const hydrated = getDiscordSession(token);
  assert.ok(hydrated);
  assert.equal(hydrated.discordUser.username, 'vercelplayer');
  assert.equal(hydrated.guildJoinStatus, 'already_member');

  deleteDiscordSession(token);
  assert.equal(getDiscordSession(token), null);
});

test('consumePendingClaim succeeds cleanly right after consumePendingClaimByProof without false 403 race', () => {
  const proof = 'race-proof-secret-abcdef123456';
  const sessionId = createDiscordSessionToken({
    accessToken: 'tok-race',
    discordUser: {
      id: '111222333444555666',
      username: 'racetester',
      globalName: 'Race Tester',
      avatarUrl: 'https://cdn.discordapp.com/embed/avatars/3.png',
    },
    guildJoinStatus: 'already_member',
  });
  const claimCode = createPendingClaim(sha256Hex(proof), sessionId, {
    accessToken: 'tok-race',
    discordUser: {
      id: '111222333444555666',
      username: 'racetester',
      globalName: 'Race Tester',
      avatarUrl: 'https://cdn.discordapp.com/embed/avatars/3.png',
    },
    guildJoinStatus: 'already_member',
  });

  // Proof poll finishes 10ms before popup postMessage calls /api/auth/claim
  const polled = consumePendingClaimByProof(proof);
  assert.ok(polled);
  assert.equal(consumePendingClaimByProof(proof), null);

  const claimed = consumePendingClaim(claimCode, proof);
  assert.ok(claimed);
  assert.equal(claimed.session.discordUser.username, 'racetester');

  // Replaying consumePendingClaim fails cleanly
  assert.equal(consumePendingClaim(claimCode, proof), null);
  deleteDiscordSession(sessionId);
});

test('Roblox challenge tokens and session tokens verify across serverless instances and respect userId/revocation', () => {
  const challengeToken = createRobloxChallengeToken({
    userId: 5221750203,
    username: 'littlechimp_og',
    displayName: 'littlechimp_og',
    avatarUrl: 'https://tr.rbxcdn.com/example.png',
    code: '99flip-titanic-5049',
  });
  assert.ok(challengeToken.startsWith('rchl.'));

  const verified = verifyRobloxChallengeToken(challengeToken, 5221750203);
  assert.ok(verified);
  assert.equal(verified.code, '99flip-titanic-5049');
  assert.equal(verifyRobloxChallengeToken(challengeToken, 999999), null);

  const sessionToken = createRobloxSessionToken({
    robloxId: 5221750203,
    robloxUsername: 'littlechimp_og',
    displayName: 'littlechimp_og',
    avatarUrl: 'https://tr.rbxcdn.com/example.png',
    verificationMethod: 'Roblox Bio Verified (open-cloud-v2)',
  });
  assert.ok(sessionToken.startsWith('rsess.'));
  const session = getRobloxSession(sessionToken);
  assert.ok(session);
  assert.equal(session.robloxUsername, 'littlechimp_og');

  deleteRobloxSession(sessionToken);
  assert.equal(getRobloxSession(sessionToken), null);
});


