import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  Client,
  EmbedBuilder,
  GatewayIntentBits,
  PermissionFlagsBits,
  type ButtonInteraction,
  type OverwriteResolvable,
  type TextChannel,
} from 'discord.js';
import {
  applyTradeStatusChange,
  getBotSettings,
  getTradeTicket,
  saveTradeTicket,
  type DiscordTicketTrade,
} from './discordStore.ts';

const globalBotRef = globalThis as typeof globalThis & {
  __ps99DiscordClient?: Client;
  __ps99DiscordBooting?: Promise<void> | null;
  __ps99DiscordError?: string | null;
};

function formatCompactGems(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000_000) return `${(val / 1_000_000_000_000).toFixed(2)}T`;
  if (abs >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
  return String(Math.round(val));
}

function readCleanEnv(name: string): string {
  const raw = (process.env[name] || '').trim();
  if (
    (raw.startsWith('"') && raw.endsWith('"')) ||
    (raw.startsWith("'") && raw.endsWith("'"))
  ) {
    return raw.slice(1, -1).trim();
  }
  return raw;
}

function getCleanBotToken(): string {
  return readCleanEnv('DISCORD_BOT_TOKEN').replace(/^Bot\s+/i, '').trim();
}

function getOwnerIdsFromEnv(): string[] {
  const raw = readCleanEnv('DISCORD_OWNER_USER_IDS');
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^\d{15,22}$/.test(s));
}

function getOwnerRoleIdFromEnv(): string | null {
  const raw = readCleanEnv('DISCORD_OWNER_ROLE_ID');
  return /^\d{15,22}$/.test(raw) ? raw : null;
}

function getGuildIdFromEnv(): string | null {
  const raw = readCleanEnv('DISCORD_GUILD_ID');
  return /^\d{15,22}$/.test(raw) ? raw : null;
}

function getCategoryIdFromEnv(): string | null {
  const raw = readCleanEnv('DISCORD_TICKET_CATEGORY_ID');
  return /^\d{15,22}$/.test(raw) ? raw : null;
}

function buildTicketEmbed(trade: DiscordTicketTrade, holderUsername: string): EmbedBuilder {
  const petRap = trade.items.reduce((acc, p) => acc + p.value, 0);
  const totalValue = petRap + Math.max(0, trade.gemAmount);

  const colorMap: Record<DiscordTicketTrade['status'], number> = {
    pending: 0xf59e0b,
    in_trade: 0x38bdf8,
    completed: 0x10b981,
    declined: 0xf43f5e,
  };

  const statusTextMap: Record<DiscordTicketTrade['status'], string> = {
    pending: '⏳ Pending Owner Verification',
    in_trade: '🔄 In-Trade / Checking Mail',
    completed: `✅ Confirmed & Credited (${trade.handledVia === 'discord' ? 'via Discord' : 'Onsite'}${trade.handledBy ? ` by ${trade.handledBy}` : ''})`,
    declined: `❌ Declined (${trade.handledVia === 'discord' ? 'via Discord' : 'Onsite'}${trade.handledBy ? ` by ${trade.handledBy}` : ''})`,
  };

  const itemLines =
    trade.items.length > 0
      ? trade.items
          .slice(0, 12)
          .map((p) => `• **${p.name}** — ${formatCompactGems(p.value)} RAP`)
          .join('\n')
      : 'None';

  const typeLabel =
    trade.type === 'deposit'
      ? 'PS99 Deposit Ticket'
      : trade.type === 'withdraw_gems'
        ? 'PS99 Gem Withdrawal Ticket'
        : 'PS99 Pet Withdrawal Ticket';

  const embed = new EmbedBuilder()
    .setColor(colorMap[trade.status])
    .setTitle(`💎 ${typeLabel}`)
    .setDescription(
      `Private Owner ticket for **@${trade.robloxUsername}** (<@${trade.discordId}>).\n` +
        `Holder Account: **@${holderUsername}**`
    )
    .addFields(
      { name: 'Roblox Account', value: `@${trade.robloxUsername} (ID: ${trade.robloxId || 'Unlinked'})`, inline: true },
      { name: 'Discord Account', value: `<@${trade.discordId}> (@${trade.discordUsername})`, inline: true },
      { name: 'Status', value: statusTextMap[trade.status], inline: false },
      { name: 'PS99 Gems', value: trade.gemAmount > 0 ? `${formatCompactGems(trade.gemAmount)} Gems` : '0 Gems', inline: true },
      { name: 'Total Ticket Value', value: `${formatCompactGems(totalValue)} Value`, inline: true },
      { name: `Selected Pets (${trade.items.length})`, value: itemLines.slice(0, 1000), inline: false }
    )
    .setFooter({ text: `Ticket ID: ${trade.id}` })
    .setTimestamp(trade.updatedAtMs);

  if (trade.note) {
    embed.addFields({ name: 'Player Note', value: trade.note.slice(0, 200), inline: false });
  }

  return embed;
}

function buildTicketActionRow(trade: DiscordTicketTrade): ActionRowBuilder<ButtonBuilder> {
  const isFinished = trade.status === 'completed' || trade.status === 'declined';

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`ps99_approve:${trade.id}`)
      .setLabel(trade.type === 'deposit' ? 'Confirm & Credit' : 'Mark Sent & Complete')
      .setStyle(ButtonStyle.Success)
      .setEmoji('✅')
      .setDisabled(isFinished),
    new ButtonBuilder()
      .setCustomId(`ps99_intrade:${trade.id}`)
      .setLabel('In-Trade')
      .setStyle(ButtonStyle.Primary)
      .setEmoji('🔄')
      .setDisabled(isFinished || trade.status === 'in_trade'),
    new ButtonBuilder()
      .setCustomId(`ps99_decline:${trade.id}`)
      .setLabel('Decline')
      .setStyle(ButtonStyle.Danger)
      .setEmoji('❌')
      .setDisabled(isFinished),
    new ButtonBuilder()
      .setCustomId(`ps99_close:${trade.id}`)
      .setLabel('Close Ticket')
      .setStyle(ButtonStyle.Secondary)
      .setEmoji('🔒')
  );

  return row;
}

function isInteractionOwner(interaction: ButtonInteraction): boolean {
  const ownerIds = getOwnerIdsFromEnv();
  if (ownerIds.includes(interaction.user.id)) return true;

  if (interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) return true;
  if (interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return true;

  const ownerRoleId = getOwnerRoleIdFromEnv();
  if (ownerRoleId && interaction.member && 'roles' in interaction.member) {
    const roles = interaction.member.roles;
    if (Array.isArray(roles) && roles.includes(ownerRoleId)) return true;
    if ('cache' in roles && roles.cache.has(ownerRoleId)) return true;
  }

  return false;
}

async function handleButtonInteraction(interaction: ButtonInteraction): Promise<void> {
  if (!interaction.customId.startsWith('ps99_')) return;

  if (!isInteractionOwner(interaction)) {
    await interaction.reply({
      content: 'Only server Owners or Administrators can confirm, decline, or close deposit tickets.',
      ephemeral: true,
    });
    return;
  }

  const [action, tradeId] = interaction.customId.split(':');
  if (!tradeId) {
    await interaction.reply({ content: 'Invalid ticket reference.', ephemeral: true });
    return;
  }

  if (action === 'ps99_close') {
    await interaction.reply({ content: '🔒 Closing private ticket channel in 3 seconds...', ephemeral: false });
    setTimeout(() => {
      interaction.channel?.delete(`Ticket ${tradeId} closed by ${interaction.user.tag}`).catch(() => {});
    }, 3000);
    return;
  }

  const existingTrade = getTradeTicket(tradeId);
  if (!existingTrade) {
    await interaction.reply({
      content: 'This ticket record is no longer in the server store (server may have restarted). Confirm it from the onsite Owner Panel.',
      ephemeral: true,
    });
    return;
  }

  const mappedAction =
    action === 'ps99_approve'
      ? 'completed'
      : action === 'ps99_intrade'
        ? 'in_trade'
        : action === 'ps99_decline'
          ? 'declined'
          : null;

  if (!mappedAction) return;

  const updated = applyTradeStatusChange(
    tradeId,
    mappedAction,
    interaction.user.username,
    'discord'
  );
  if (!updated) {
    await interaction.reply({ content: 'Could not update ticket.', ephemeral: true });
    return;
  }

  const holder = process.env['PS99_HOLDER_USERNAME'] || 'littlechimp_og';
  await interaction.update({
    embeds: [buildTicketEmbed(updated, holder)],
    components: [buildTicketActionRow(updated)],
  });

  if (mappedAction === 'completed') {
    await interaction.followUp({
      content: `✅ **Confirmed by @${interaction.user.username}** — Credited onsite for **@${updated.robloxUsername}** (<@${updated.discordId}>).`,
      ephemeral: false,
    });
  } else if (mappedAction === 'declined') {
    await interaction.followUp({
      content: `❌ **Declined by @${interaction.user.username}** for **@${updated.robloxUsername}**.`,
      ephemeral: false,
    });
  }
}

export async function initDiscordBot(): Promise<void> {
  const token = getCleanBotToken();
  if (!token) {
    globalBotRef.__ps99DiscordError = null;
    return;
  }

  // Vercel serverless lambdas are short-lived HTTP handlers; avoid persistent Gateway WebSockets.
  if (process.env['VERCEL']) {
    globalBotRef.__ps99DiscordError = null;
    return;
  }

  if (globalBotRef.__ps99DiscordClient?.isReady()) return;
  if (globalBotRef.__ps99DiscordBooting) return globalBotRef.__ps99DiscordBooting;

  globalBotRef.__ps99DiscordBooting = (async () => {
    try {
      const client = new Client({
        intents: [GatewayIntentBits.Guilds],
      });

      client.on('interactionCreate', async (interaction) => {
        if (!interaction.isButton()) return;
        try {
          await handleButtonInteraction(interaction);
        } catch (err) {
          console.error('Discord button interaction error:', err);
        }
      });

      client.on('error', (err) => {
        console.error('Discord bot client error:', err);
        globalBotRef.__ps99DiscordError = err.message;
      });

      await client.login(token);
      globalBotRef.__ps99DiscordClient = client;
      globalBotRef.__ps99DiscordError = null;
      console.log(`Discord bot connected as ${client.user?.tag || 'unknown'}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Discord bot failed to connect.';
      globalBotRef.__ps99DiscordError = msg;
      console.error('Discord bot login failed:', msg);
    } finally {
      globalBotRef.__ps99DiscordBooting = null;
    }
  })();

  return globalBotRef.__ps99DiscordBooting;
}

export function getDiscordBotStatus(): {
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
} {
  const clientId = readCleanEnv('DISCORD_CLIENT_ID');
  const clientSecret = readCleanEnv('DISCORD_CLIENT_SECRET');
  const botToken = getCleanBotToken();
  const guildId = getGuildIdFromEnv();
  const client = globalBotRef.__ps99DiscordClient;
  const guild = client?.isReady() && guildId ? client.guilds.cache.get(guildId) || null : null;

  // Permissions: ManageChannels (0x10) + ViewChannel (0x400) + SendMessages (0x800) + ManageRoles (0x10000000) + CreateInstantInvite (0x1) + EmbedLinks (0x4000)
  const permissionsInt = '268454929';
  const botInviteUrl = clientId
    ? `https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(clientId)}&permissions=${permissionsInt}&scope=bot%20applications.commands`
    : null;

  const isServerlessRestMode = Boolean(process.env['VERCEL'] && botToken && guildId);
  return {
    oauthConfigured: Boolean(clientId && clientSecret),
    botConfigured: Boolean(botToken),
    guildConfigured: Boolean(guildId),
    botOnline: Boolean(client?.isReady()) || isServerlessRestMode,
    botTag: client?.user?.tag || (isServerlessRestMode ? 'Discord REST Ready' : null),
    botId: client?.user?.id || null,
    guildId,
    guildName: guild?.name || null,
    botInviteUrl,
    ownerOnlyTickets: getBotSettings().ownerOnlyTickets,
    error: globalBotRef.__ps99DiscordError || null,
  };
}

export async function addDiscordUserToGuild(
  discordUserId: string,
  userAccessToken: string
): Promise<{ status: 'joined' | 'already_member' | 'skipped' | 'error'; error?: string }> {
  const botToken = getCleanBotToken();
  const guildId = getGuildIdFromEnv();

  const checkUserAlreadyInGuild = async (): Promise<boolean> => {
    if (!guildId || !userAccessToken) return false;
    try {
      const guildsRes = await fetch('https://discord.com/api/v10/users/@me/guilds', {
        headers: {
          Authorization: `Bearer ${userAccessToken}`,
        },
      });
      if (!guildsRes.ok) return false;
      const guilds = (await guildsRes.json()) as Array<{ id?: string }>;
      return Array.isArray(guilds) && guilds.some((g) => g?.id === guildId);
    } catch {
      return false;
    }
  };

  if (!botToken || !guildId) {
    if (await checkUserAlreadyInGuild()) {
      return { status: 'already_member' };
    }
    return { status: 'skipped' };
  }

  try {
    const res = await fetch(
      `https://discord.com/api/v10/guilds/${guildId}/members/${discordUserId}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bot ${botToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          access_token: userAccessToken,
        }),
      }
    );

    if (res.status === 201) {
      return { status: 'joined' };
    }
    if (res.status === 204) {
      return { status: 'already_member' };
    }

    if (await checkUserAlreadyInGuild()) {
      return { status: 'already_member' };
    }

    const errText = await res.text().catch(() => '');
    if (res.status === 401) {
      return {
        status: 'error',
        error:
          'DISCORD_BOT_TOKEN was rejected by Discord (401 Unauthorized). Go to Discord Developer Portal → Bot → Reset Token, update DISCORD_BOT_TOKEN in your host Environment Variables (no quotes or "Bot " prefix), and Redeploy—or use Invite.',
      };
    }
    return {
      status: 'error',
      error: `Discord guild join failed (${res.status}): ${errText.slice(0, 140)}`,
    };
  } catch (err) {
    if (await checkUserAlreadyInGuild()) {
      return { status: 'already_member' };
    }
    return {
      status: 'error',
      error: err instanceof Error ? err.message : 'Network error adding member to server.',
    };
  }
}

async function createDepositTicketChannelViaRest(
  trade: DiscordTicketTrade,
  holderUsername: string,
  botToken: string,
  guildId: string
): Promise<{ channelId?: string; messageId?: string; ticketUrl?: string; error?: string }> {
  try {
    const botSettings = getBotSettings();
    const viewSendReadAllow = String(
      PermissionFlagsBits.ViewChannel |
        PermissionFlagsBits.SendMessages |
        PermissionFlagsBits.ReadMessageHistory
    );
    const botAllow = String(
      PermissionFlagsBits.ViewChannel |
        PermissionFlagsBits.SendMessages |
        PermissionFlagsBits.EmbedLinks |
        PermissionFlagsBits.ManageChannels |
        PermissionFlagsBits.ReadMessageHistory
    );
    const permissionOverwrites: Array<{ id: string; type: 0 | 1; allow?: string; deny?: string }> = [
      {
        id: guildId,
        type: 0,
        deny: String(PermissionFlagsBits.ViewChannel),
      },
    ];

    // Add bot user itself if resolvable via @me
    const meRes = await fetch('https://discord.com/api/v10/users/@me', {
      headers: { Authorization: `Bot ${botToken}` },
    }).catch(() => null);
    if (meRes?.ok) {
      const me = (await meRes.json().catch(() => null)) as { id?: string } | null;
      if (me?.id) {
        permissionOverwrites.push({ id: me.id, type: 1, allow: botAllow });
      }
    }

    const ownerRoleId = getOwnerRoleIdFromEnv();
    if (ownerRoleId) {
      permissionOverwrites.push({ id: ownerRoleId, type: 0, allow: viewSendReadAllow });
    }
    for (const ownerId of getOwnerIdsFromEnv()) {
      permissionOverwrites.push({ id: ownerId, type: 1, allow: viewSendReadAllow });
    }
    if (!botSettings.ownerOnlyTickets && /^\d{15,22}$/.test(trade.discordId)) {
      permissionOverwrites.push({ id: trade.discordId, type: 1, allow: viewSendReadAllow });
    }

    const safeUser =
      (trade.robloxUsername || trade.discordUsername || 'player')
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '')
        .slice(0, 18) || 'player';
    const shortSuffix = trade.id.slice(-4).toLowerCase().replace(/[^a-z0-9]/g, 'x');
    const prefix = trade.type === 'deposit' ? 'depo' : 'withdraw';
    const channelName = `${prefix}-${safeUser}-${shortSuffix}`;
    const categoryId = getCategoryIdFromEnv();

    const chRes = await fetch(`https://discord.com/api/v10/guilds/${guildId}/channels`, {
      method: 'POST',
      headers: {
        Authorization: `Bot ${botToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: channelName,
        type: ChannelType.GuildText,
        ...(categoryId ? { parent_id: categoryId } : {}),
        topic: `99flip ${trade.type} ticket ${trade.id} | Roblox: @${trade.robloxUsername} | Discord: @${trade.discordUsername}`,
        permission_overwrites: permissionOverwrites,
      }),
    });

    if (!chRes.ok) {
      const errTxt = await chRes.text().catch(() => '');
      saveTradeTicket(trade);
      return { error: `Discord REST channel create failed (${chRes.status}): ${errTxt.slice(0, 140)}` };
    }
    const channel = (await chRes.json()) as { id?: string };
    if (!channel?.id) {
      saveTradeTicket(trade);
      return { error: 'Discord did not return a ticket channel ID.' };
    }

    const ownerPingParts: string[] = [];
    if (ownerRoleId) ownerPingParts.push(`<@&${ownerRoleId}>`);
    for (const oid of getOwnerIdsFromEnv()) ownerPingParts.push(`<@${oid}>`);

    const msgRes = await fetch(`https://discord.com/api/v10/channels/${channel.id}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bot ${botToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        content:
          ownerPingParts.length > 0
            ? `${ownerPingParts.join(' ')} New **PS99 ${trade.type === 'deposit' ? 'Deposit' : 'Withdrawal'}** from **@${trade.robloxUsername}** (<@${trade.discordId}>)`
            : `New **PS99 ${trade.type === 'deposit' ? 'Deposit' : 'Withdrawal'}** from **@${trade.robloxUsername}** (<@${trade.discordId}>)`,
        embeds: [buildTicketEmbed(trade, holderUsername).toJSON()],
        components: [buildTicketActionRow(trade).toJSON()],
      }),
    });

    const msgData = msgRes.ok ? ((await msgRes.json().catch(() => null)) as { id?: string } | null) : null;
    const ticketUrl = `https://discord.com/channels/${guildId}/${channel.id}`;
    trade.ticketChannelId = channel.id;
    trade.ticketMessageId = msgData?.id;
    trade.ticketUrl = ticketUrl;
    saveTradeTicket(trade);

    return {
      channelId: channel.id,
      messageId: msgData?.id,
      ticketUrl,
    };
  } catch (err) {
    saveTradeTicket(trade);
    return {
      error: err instanceof Error ? err.message : 'Failed to create Discord ticket channel via REST.',
    };
  }
}

export async function createDepositTicketChannel(
  trade: DiscordTicketTrade,
  holderUsername: string
): Promise<{ channelId?: string; messageId?: string; ticketUrl?: string; error?: string }> {
  const botToken = getCleanBotToken();
  const guildId = getGuildIdFromEnv();
  if (!botToken || !guildId) {
    saveTradeTicket(trade);
    return {
      error: !guildId
        ? 'DISCORD_GUILD_ID is not set in Environment Variables yet.'
        : 'DISCORD_BOT_TOKEN is not set in Environment Variables yet.',
    };
  }

  if (process.env['VERCEL']) {
    return createDepositTicketChannelViaRest(trade, holderUsername, botToken, guildId);
  }

  await initDiscordBot();
  const client = globalBotRef.__ps99DiscordClient;

  if (!client?.isReady()) {
    return createDepositTicketChannelViaRest(trade, holderUsername, botToken, guildId);
  }

  try {
    const guild = await client.guilds.fetch(guildId);
    if (!guild) {
      saveTradeTicket(trade);
      return { error: 'Discord bot is not inside the configured DISCORD_GUILD_ID server.' };
    }

    const botSettings = getBotSettings();
    const permissionOverwrites: OverwriteResolvable[] = [
      {
        id: guild.id, // @everyone hidden
        deny: [PermissionFlagsBits.ViewChannel],
      },
    ];

    if (client.user) {
      permissionOverwrites.push({
        id: client.user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.EmbedLinks,
          PermissionFlagsBits.ManageChannels,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      });
    }

    const ownerRoleId = getOwnerRoleIdFromEnv();
    if (ownerRoleId) {
      permissionOverwrites.push({
        id: ownerRoleId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      });
    }

    for (const ownerId of getOwnerIdsFromEnv()) {
      permissionOverwrites.push({
        id: ownerId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      });
    }

    if (!botSettings.ownerOnlyTickets && /^\d{15,22}$/.test(trade.discordId)) {
      permissionOverwrites.push({
        id: trade.discordId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      });
    }

    const safeUser = (trade.robloxUsername || trade.discordUsername || 'player')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 18) || 'player';
    const shortSuffix = trade.id.slice(-4).toLowerCase().replace(/[^a-z0-9]/g, 'x');
    const prefix = trade.type === 'deposit' ? 'depo' : 'withdraw';
    const channelName = `${prefix}-${safeUser}-${shortSuffix}`;

    const categoryId = getCategoryIdFromEnv();
    const channel = (await guild.channels.create({
      name: channelName,
      type: ChannelType.GuildText,
      parent: categoryId || undefined,
      topic: `99flip ${trade.type} ticket ${trade.id} | Roblox: @${trade.robloxUsername} | Discord: @${trade.discordUsername}`,
      permissionOverwrites,
    })) as TextChannel;

    const ownerPingParts: string[] = [];
    if (ownerRoleId) ownerPingParts.push(`<@&${ownerRoleId}>`);
    for (const oid of getOwnerIdsFromEnv()) ownerPingParts.push(`<@${oid}>`);

    const msg = await channel.send({
      content:
        ownerPingParts.length > 0
          ? `${ownerPingParts.join(' ')} New **PS99 ${trade.type === 'deposit' ? 'Deposit' : 'Withdrawal'}** from **@${trade.robloxUsername}** (<@${trade.discordId}>)`
          : `New **PS99 ${trade.type === 'deposit' ? 'Deposit' : 'Withdrawal'}** from **@${trade.robloxUsername}** (<@${trade.discordId}>)`,
      embeds: [buildTicketEmbed(trade, holderUsername)],
      components: [buildTicketActionRow(trade)],
    });

    const ticketUrl = `https://discord.com/channels/${guild.id}/${channel.id}`;
    trade.ticketChannelId = channel.id;
    trade.ticketMessageId = msg.id;
    trade.ticketUrl = ticketUrl;
    saveTradeTicket(trade);

    return {
      channelId: channel.id,
      messageId: msg.id,
      ticketUrl,
    };
  } catch (err) {
    console.error('Failed to create Discord ticket channel:', err);
    saveTradeTicket(trade);
    return {
      error: err instanceof Error ? err.message : 'Failed to create Discord ticket channel.',
    };
  }
}

export async function syncTicketStatusToDiscord(
  tradeId: string,
  nextStatus: 'in_trade' | 'completed' | 'declined',
  handledBy: string,
  holderUsername: string
): Promise<void> {
  const updated = applyTradeStatusChange(tradeId, nextStatus, handledBy, 'onsite');
  if (!updated || !updated.ticketChannelId || !updated.ticketMessageId) return;

  const client = globalBotRef.__ps99DiscordClient;
  if (!client?.isReady() || process.env['VERCEL']) {
    const botToken = getCleanBotToken();
    if (!botToken) return;
    try {
      await fetch(
        `https://discord.com/api/v10/channels/${updated.ticketChannelId}/messages/${updated.ticketMessageId}`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bot ${botToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            embeds: [buildTicketEmbed(updated, holderUsername).toJSON()],
            components: [buildTicketActionRow(updated).toJSON()],
          }),
        }
      );

      if (nextStatus === 'completed') {
        await fetch(`https://discord.com/api/v10/channels/${updated.ticketChannelId}/messages`, {
          method: 'POST',
          headers: {
            Authorization: `Bot ${botToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            content: `✅ **Confirmed Onsite by @${handledBy}** — Credited for **@${updated.robloxUsername}**.`,
          }),
        });
      } else if (nextStatus === 'declined') {
        await fetch(`https://discord.com/api/v10/channels/${updated.ticketChannelId}/messages`, {
          method: 'POST',
          headers: {
            Authorization: `Bot ${botToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            content: `❌ **Declined Onsite by @${handledBy}** for **@${updated.robloxUsername}**.`,
          }),
        });
      }
    } catch (err) {
      console.error('Failed to sync onsite trade status via Discord REST:', err);
    }
    return;
  }

  try {
    const channel = await client.channels.fetch(updated.ticketChannelId);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return;
    const message = await channel.messages.fetch(updated.ticketMessageId);
    if (!message) return;

    await message.edit({
      embeds: [buildTicketEmbed(updated, holderUsername)],
      components: [buildTicketActionRow(updated)],
    });

    if (nextStatus === 'completed') {
      await channel.send(
        `✅ **Confirmed Onsite by @${handledBy}** — Credited for **@${updated.robloxUsername}**.`
      );
    } else if (nextStatus === 'declined') {
      await channel.send(
        `❌ **Declined Onsite by @${handledBy}** for **@${updated.robloxUsername}**.`
      );
    }
  } catch (err) {
    console.error('Failed to sync onsite trade status back to Discord:', err);
  }
}

export async function sendDiscordWarningDM(
  discordId: string,
  opts: { targetUsername: string; reason: string; issuedBy: string }
): Promise<{ sent: boolean; error?: string }> {
  const botToken = getCleanBotToken();
  if (!botToken) {
    return { sent: false, error: 'DISCORD_BOT_TOKEN is not configured.' };
  }
  if (!/^\d{15,22}$/.test(discordId)) {
    return { sent: false, error: 'User has not linked a valid Discord ID.' };
  }

  try {
    const dmChannelRes = await fetch('https://discord.com/api/v10/users/@me/channels', {
      method: 'POST',
      headers: {
        Authorization: `Bot ${botToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ recipient_id: discordId }),
    });
    if (!dmChannelRes.ok) {
      const txt = await dmChannelRes.text().catch(() => '');
      return {
        sent: false,
        error: `Could not open Discord DM (${dmChannelRes.status}): ${txt.slice(0, 120)}`,
      };
    }

    const dmChannel = (await dmChannelRes.json()) as { id?: string };
    if (!dmChannel?.id) {
      return { sent: false, error: 'Discord did not return a DM channel ID.' };
    }

    const msgRes = await fetch(`https://discord.com/api/v10/channels/${dmChannel.id}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bot ${botToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        embeds: [
          {
            color: 0xf59e0b,
            title: '⚠️ Official Warning from 99flip Staff',
            description: `Account **@${opts.targetUsername}** received a moderation warning.`,
            fields: [
              { name: 'Reason', value: opts.reason.slice(0, 400), inline: false },
              { name: 'Issued By', value: `@${opts.issuedBy}`, inline: true },
            ],
            timestamp: new Date().toISOString(),
          },
        ],
      }),
    });

    if (!msgRes.ok) {
      const txt = await msgRes.text().catch(() => '');
      return {
        sent: false,
        error:
          msgRes.status === 403
            ? 'User has Discord DMs disabled from server bots.'
            : `Discord DM send failed (${msgRes.status}): ${txt.slice(0, 120)}`,
      };
    }

    return { sent: true };
  } catch (err) {
    return {
      sent: false,
      error: err instanceof Error ? err.message : 'Network error sending Discord DM.',
    };
  }
}

