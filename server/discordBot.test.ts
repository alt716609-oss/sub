import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, describe, it } from 'node:test';
import { createDepositTicketChannel } from './discordBot.ts';
import type { DiscordTicketTrade } from './discordStore.ts';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps99flip-bot-ticket-test-'));

function makeSampleTrade(overrides: Partial<DiscordTicketTrade> = {}): DiscordTicketTrade {
  return {
    id: 'tr-1700000000-abcd',
    uid: 'discord_555666777888999000',
    discordId: '555666777888999000',
    discordUsername: 'owner_tester',
    robloxId: 777001,
    robloxUsername: 'littlechimp_og',
    type: 'deposit',
    items: [],
    gemAmount: 50_000_000,
    status: 'pending',
    settledInFirebase: true,
    createdAtMs: Date.now(),
    updatedAtMs: Date.now(),
    ...overrides,
  };
}

describe('server/discordBot resilient ticket creation', () => {
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    process.env['PS99_DATA_DIR'] = tmpDir;
    process.env['VERCEL'] = '1'; // Force REST path deterministically without Gateway WebSocket
    process.env['DISCORD_BOT_TOKEN'] = 'mock-bot-token-xyz';
    delete process.env['DISCORD_GUILD_ID'];
    delete process.env['DISCORD_TICKET_CATEGORY_ID'];
    delete process.env['DISCORD_OWNER_ROLE_ID'];
    delete process.env['DISCORD_OWNER_USER_IDS'];
    (globalThis as Record<string, unknown>).__ps99DiscordStore = undefined;
  });

  after(() => {
    globalThis.fetch = origFetch;
    delete process.env['VERCEL'];
    delete process.env['DISCORD_BOT_TOKEN'];
    delete process.env['DISCORD_GUILD_ID'];
    delete process.env['DISCORD_TICKET_CATEGORY_ID'];
    delete process.env['DISCORD_OWNER_ROLE_ID'];
    delete process.env['DISCORD_OWNER_USER_IDS'];
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('auto-detects the bot server when DISCORD_GUILD_ID is unset and deduplicates owner+depositor overwrites', async () => {
    process.env['DISCORD_OWNER_USER_IDS'] = '555666777888999000'; // Same as trade.discordId!
    let capturedOverwrites: Array<{ id: string }> = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/users/@me/guilds')) {
        return new Response(JSON.stringify([{ id: '111222333444555666', name: '99flip Server' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/users/@me')) {
        return new Response(JSON.stringify({ id: '999888777666555444' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/guilds/111222333444555666')) {
        return new Response(
          JSON.stringify({
            id: '111222333444555666',
            owner_id: '555666777888999000',
            roles: [{ id: '111222333444555666' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.endsWith('/guilds/111222333444555666/channels') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body || '{}')) as {
          permission_overwrites?: Array<{ id: string }>;
        };
        capturedOverwrites = body.permission_overwrites || [];
        return new Response(JSON.stringify({ id: '222333444555666777' }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/channels/222333444555666777/messages') && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: '333444555666777888' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const result = await createDepositTicketChannel(makeSampleTrade(), 'littlechimp_og');
    assert.equal(result.error, undefined);
    assert.equal(result.channelId, '222333444555666777');
    assert.equal(result.ticketUrl, 'https://discord.com/channels/111222333444555666/222333444555666777');

    // Every overwrite ID MUST be unique (no duplicate 555666777888999000)
    const ids = capturedOverwrites.map((o) => o.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(ids.includes('555666777888999000'), true);
  });

  it('falls back cleanly when category is invalid and bot lacks Manage Roles (403 on overwrites)', async () => {
    process.env['DISCORD_GUILD_ID'] = '111222333444555666';
    process.env['DISCORD_TICKET_CATEGORY_ID'] = '999999999999999999';
    let channelPostCalls = 0;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/users/@me/guilds')) {
        return new Response(JSON.stringify([{ id: '111222333444555666' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/users/@me')) {
        return new Response(JSON.stringify({ id: '999888777666555444' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/guilds/111222333444555666')) {
        return new Response(JSON.stringify({ id: '111222333444555666', roles: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/guilds/111222333444555666/channels') && init?.method === 'POST') {
        channelPostCalls++;
        const body = JSON.parse(String(init.body || '{}')) as Record<string, unknown>;
        if ('parent_id' in body) {
          return new Response(JSON.stringify({ message: 'Invalid parent_id' }), { status: 400 });
        }
        if ('permission_overwrites' in body) {
          return new Response(JSON.stringify({ message: 'Missing Permissions (Manage Roles)' }), {
            status: 403,
          });
        }
        return new Response(JSON.stringify({ id: '444555666777888999' }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/channels/444555666777888999/messages') && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: '777888999000111222' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const result = await createDepositTicketChannel(makeSampleTrade(), 'littlechimp_og');
    assert.equal(result.error, undefined);
    assert.equal(result.channelId, '444555666777888999');
    assert.equal(channelPostCalls >= 3, true);
  });
});
