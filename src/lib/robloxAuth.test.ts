import test from 'node:test';
import assert from 'node:assert/strict';
import { parseApiResponseBody } from './robloxAuth';

test('parseApiResponseBody returns parsed JSON on 200 OK', () => {
  const result = parseApiResponseBody<{ user: { id: number }; challengeCode: string }>(
    JSON.stringify({ user: { id: 5221750203 }, challengeCode: '99flip-lucky-1234' }),
    200,
    true,
    'application/json',
    '/api/roblox/lookup'
  );
  assert.equal(result.ok, true);
  assert.equal(result.data?.user.id, 5221750203);
  assert.equal(result.errorMessage, null);
});

test('parseApiResponseBody preserves JSON error message on 404/500', () => {
  const result = parseApiResponseBody(
    JSON.stringify({ error: 'Roblox user "badname" was not found.' }),
    404,
    false,
    'application/json',
    '/api/roblox/lookup'
  );
  assert.equal(result.ok, false);
  assert.equal(result.errorMessage, 'Roblox user "badname" was not found.');
  assert.equal(result.transient, false);
});

test('parseApiResponseBody detects 502 HTML gateway error as transient', () => {
  const result = parseApiResponseBody(
    '<!doctype html><html><body>502 Bad Gateway</body></html>',
    502,
    false,
    'text/html',
    '/api/roblox/lookup'
  );
  assert.equal(result.ok, false);
  assert.equal(result.transient, true);
  assert.match(result.errorMessage || '', /HTTP 502/);
});

test('parseApiResponseBody detects static SPA HTML fallback on API route', () => {
  const result = parseApiResponseBody(
    '<!doctype html><html><head><title>99flip</title></head></html>',
    200,
    true,
    'text/html',
    '/api/roblox/lookup'
  );
  assert.equal(result.ok, false);
  assert.equal(result.transient, false);
  assert.match(result.errorMessage || '', /full-stack Node server/i);
});
