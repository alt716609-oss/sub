import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  Client,
  EmbedBuilder,
  GatewayIntentBits,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type OverwriteResolvable,
  type TextChannel,
} from 'discord.js';
import {
  applyTradeStatusChange,
  ensureStoreHydrated,
  flushStoreToRemote,
  getAuthorizedOAuthMemberVaultStats,
  getBotSettings,
  getStorageDiagnostics,
  getTradeTicket,
  listAuthorizedOAuthMemberBackups,
  recordServerBackupSnapshot,
  saveTradeTicket,
  updateAuthorizedOAuthMemberTokens,
  type DiscordTicketTrade,
} from './discordStore.ts';

const globalBotRef = globalThis as typeof globalThis & {
  __ps99DiscordClient?: Client;
  __ps99DiscordBooting?: Promise<void> | null;
  __ps99DiscordError?: string | null;
  __ps99RestoreInProgress?: boolean;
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

function isInteractionOwner(
  interaction: ButtonInteraction | ChatInputCommandInteraction
): boolean {
  const ownerIds = getOwnerIdsFromEnv();
  if (ownerIds.includes(interaction.user.id)) return true;

  if (interaction.guild?.ownerId && interaction.guild.ownerId === interaction.user.id) {
    return true;
  }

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

function getAppPublicUrl(): string {
  const raw = readCleanEnv('APP_URL') || readCleanEnv('RENDER_EXTERNAL_URL');
  if (raw && /^https?:\/\//i.test(raw)) {
    return raw.replace(/\/+$/, '');
  }
  return 'https://nine9flip.onrender.com';
}

function buildSlashCommandDefinitions() {
  return [
    new SlashCommandBuilder()
      .setName('backup-save')
      .setDescription('Owner only: Snapshot and save all verified members into persistent backup storage')
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    new SlashCommandBuilder()
      .setName('backup-status')
      .setDescription('Owner only: Check how many verified members are saved and ready to restore')
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    new SlashCommandBuilder()
      .setName('backup-restore')
      .setDescription('Owner only: Move/restore all saved verified members into this or another server')
      .addStringOption((opt) =>
        opt
          .setName('server_id')
          .setDescription('Target Discord Server ID (leave blank to restore into THIS server)')
          .setRequired(false)
      )
      .addIntegerOption((opt) =>
        opt
          .setName('limit')
          .setDescription('Optional maximum number of members to move in this run (1–5000)')
          .setMinValue(1)
          .setMaxValue(5000)
          .setRequired(false)
      )
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    new SlashCommandBuilder()
      .setName('verify-panel')
      .setDescription('Owner only: Post a 99flip Verify button so server members get saved into your backup vault')
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  ].map((cmd) => cmd.toJSON());
}

async function registerBotSlashCommands(client: Client): Promise<void> {
  if (!client.application) return;
  const payload = buildSlashCommandDefinitions();
  try {
    await client.application.commands.set(payload);
  } catch (err) {
    console.warn('Global slash command sync warning:', err instanceof Error ? err.message : err);
  }

  // Also sync directly to every guild the bot is currently in so commands appear instantly
  for (const guild of client.guilds.cache.values()) {
    try {
      await guild.commands.set(payload);
    } catch (err) {
      console.warn(
        `Guild slash command sync warning (${guild.id}):`,
        err instanceof Error ? err.message : err
      );
    }
  }
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function refreshDiscordOAuthToken(refreshToken: string): Promise<{
  ok: true;
  accessToken: string;
  refreshToken?: string;
  expiresInSeconds: number;
} | {
  ok: false;
  revoked: boolean;
  error: string;
}> {
  const clientId = readCleanEnv('DISCORD_CLIENT_ID');
  const clientSecret = readCleanEnv('DISCORD_CLIENT_SECRET');
  if (!clientId || !clientSecret) {
    return { ok: false, revoked: false, error: 'DISCORD_CLIENT_ID or DISCORD_CLIENT_SECRET missing.' };
  }

  try {
    const res = await fetch('https://discord.com/api/v10/oauth2/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      }),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      const revoked = res.status === 400 || res.status === 401 || /invalid_grant/i.test(txt);
      return {
        ok: false,
        revoked,
        error: `Refresh failed (${res.status}): ${txt.slice(0, 120)}`,
      };
    }

    const data = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!data?.access_token) {
      return { ok: false, revoked: true, error: 'Discord did not return an access_token.' };
    }

    return {
      ok: true,
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresInSeconds: Number(data.expires_in) || 604_800,
    };
  } catch (err) {
    return {
      ok: false,
      revoked: false,
      error: err instanceof Error ? err.message : 'Network error refreshing OAuth token.',
    };
  }
}

async function addMemberToTargetGuild(
  targetGuildId: string,
  discordUserId: string,
  userAccessToken: string,
  botToken: string,
  retryCount = 0
): Promise<{ status: 'added' | 'already_member' | 'unauthorized' | 'failed'; error?: string }> {
  try {
    const res = await fetch(
      `https://discord.com/api/v10/guilds/${targetGuildId}/members/${discordUserId}`,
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

    if (res.status === 201) return { status: 'added' };
    if (res.status === 204) return { status: 'already_member' };

    if (res.status === 429 && retryCount < 2) {
      const retryBody = (await res.json().catch(() => null)) as { retry_after?: number } | null;
      const retryHeader = Number(res.headers.get('retry-after') || 0);
      const waitSec = Math.min(15, Math.max(1, Number(retryBody?.retry_after || retryHeader || 2)));
      await sleepMs(Math.ceil(waitSec * 1000) + 250);
      return addMemberToTargetGuild(
        targetGuildId,
        discordUserId,
        userAccessToken,
        botToken,
        retryCount + 1
      );
    }

    const errText = await res.text().catch(() => '');
    if (res.status === 401 || res.status === 403 || /invalid.*token|missing.*scope/i.test(errText)) {
      return {
        status: 'unauthorized',
        error: `(${res.status}) ${errText.slice(0, 120)}`,
      };
    }

    return {
      status: 'failed',
      error: `(${res.status}) ${errText.slice(0, 120)}`,
    };
  } catch (err) {
    return {
      status: 'failed',
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

async function handleSlashCommandInteraction(
  interaction: ChatInputCommandInteraction
): Promise<void> {
  const cmd = interaction.commandName;
  if (!['backup-save', 'backup-status', 'backup-restore', 'verify-panel'].includes(cmd)) {
    return;
  }

  if (!isInteractionOwner(interaction)) {
    await interaction.reply({
      content: 'Only server Owners or Administrators can run backup and restore commands.',
      ephemeral: true,
    });
    return;
  }

  await ensureStoreHydrated(true);

  if (cmd === 'verify-panel') {
    const siteUrl = getAppPublicUrl();
    const embed = new EmbedBuilder()
      .setColor(0xf59e0b)
      .setTitle('🛡️ 99flip Member Verification & Server Backup')
      .setDescription(
        'Click **Verify with Discord** below to link your account on **99flip**.\n\n' +
          '• Unlocks instant Deposits, Withdrawals, and Private Tickets\n' +
          '• Automatically backs up your server membership so Owners can restore you if we ever move servers'
      )
      .setFooter({ text: '99flip Official Verification • Secured by Discord OAuth2' })
      .setTimestamp();

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setLabel('Verify with Discord on 99flip')
        .setStyle(ButtonStyle.Link)
        .setEmoji('✅')
        .setURL(siteUrl)
    );

    const ch = interaction.channel;
    if (ch && ch.isTextBased() && !ch.isDMBased() && 'send' in ch) {
      await ch.send({ embeds: [embed], components: [row] });
      await interaction.reply({
        content: '✅ Posted the Verification Panel in this channel. Every member who signs in via Discord on 99flip is automatically saved in your encrypted backup vault.',
        ephemeral: true,
      });
    } else {
      await interaction.reply({ embeds: [embed], components: [row] });
    }
    return;
  }

  if (cmd === 'backup-save') {
    await interaction.deferReply({ ephemeral: true });
    const guild = interaction.guild;
    const stats = getAuthorizedOAuthMemberVaultStats();
    const diag = getStorageDiagnostics();

    const snapshot = recordServerBackupSnapshot({
      guildId: guild?.id || getGuildIdFromEnv() || 'unknown',
      guildName: guild?.name || 'Discord Server',
      memberCount: guild?.memberCount || 0,
      savedAuthorizedCount: stats.activeCount,
      savedByDiscordId: interaction.user.id,
      savedByUsername: interaction.user.tag || interaction.user.username,
      savedAtMs: Date.now(),
    });
    await flushStoreToRemote();

    const embed = new EmbedBuilder()
      .setColor(0x10b981)
      .setTitle('💾 Server Member Backup Saved')
      .setDescription(
        `Synced and saved backup snapshot for **${snapshot.guildName}** to persistent database storage (**${diag.mode.toUpperCase()}**).`
      )
      .addFields(
        { name: 'Restorable Verified Members', value: `**${stats.activeCount}** members`, inline: true },
        { name: 'Long-Term Refresh Tokens', value: `**${stats.withRefreshTokenCount}** active`, inline: true },
        { name: 'Server Member Count', value: `${snapshot.memberCount}`, inline: true },
        {
          name: 'Storage Persistence',
          value: diag.durableAcrossRedeploys
            ? `✅ Durable (${diag.mode})`
            : '⚠️ Local Disk Only (Add DATABASE_URL)',
          inline: false,
        },
        {
          name: 'How Members Are Saved',
          value:
            'Discord only allows bots to move members who authorized `guilds.join` via OAuth2. Every member who logs in on 99flip is saved automatically. Run `/verify-panel` so everyone in your server verifies once!',
          inline: false,
        }
      )
      .setFooter({ text: `Saved by ${snapshot.savedByUsername}` })
      .setTimestamp(snapshot.savedAtMs);

    await interaction.editReply({ embeds: [embed] });
    return;
  }

  if (cmd === 'backup-status') {
    const stats = getAuthorizedOAuthMemberVaultStats();
    const diag = getStorageDiagnostics();
    const lastSnap = stats.lastSnapshot
      ? `**${stats.lastSnapshot.guildName}** — <t:${Math.floor(stats.lastSnapshot.savedAtMs / 1000)}:R> by ${stats.lastSnapshot.savedByUsername}`
      : 'No snapshot saved yet (run `/backup-save`)';

    const embed = new EmbedBuilder()
      .setColor(0x38bdf8)
      .setTitle('📊 Member Backup Vault Status')
      .addFields(
        { name: 'Restorable Members', value: `**${stats.activeCount}** ready`, inline: true },
        { name: 'With Refresh Tokens', value: `**${stats.withRefreshTokenCount}**`, inline: true },
        { name: 'Revoked / Expired', value: `${stats.revokedCount}`, inline: true },
        { name: 'Total Linked Profiles', value: `${stats.linkedDiscordProfilesCount}`, inline: true },
        {
          name: 'Database Mode',
          value: diag.durableAcrossRedeploys ? `✅ ${diag.mode.toUpperCase()}` : `⚠️ ${diag.mode}`,
          inline: true,
        },
        { name: 'Last Snapshot', value: lastSnap, inline: false },
        {
          name: 'How to Move Everyone to a New Server',
          value:
            '1. Invite this bot to the new server (with **Create Instant Invite** permission).\n' +
            '2. Run `/backup-restore` inside the new server (or pass its `server_id`).',
          inline: false,
        }
      )
      .setTimestamp();

    await interaction.reply({ embeds: [embed], ephemeral: true });
    return;
  }

  if (cmd === 'backup-restore') {
    if (globalBotRef.__ps99RestoreInProgress) {
      await interaction.reply({
        content: '⏳ A member restore is already running right now. Please wait for it to finish.',
        ephemeral: true,
      });
      return;
    }

    const botToken = getCleanBotToken();
    if (!botToken) {
      await interaction.reply({
        content: '❌ DISCORD_BOT_TOKEN is missing on the server.',
        ephemeral: true,
      });
      return;
    }

    const rawServerId = (interaction.options.getString('server_id') || '').trim();
    const targetGuildId = rawServerId || interaction.guildId || '';
    if (!/^\d{15,22}$/.test(targetGuildId)) {
      await interaction.reply({
        content: '❌ Please run `/backup-restore` inside a server or provide a valid numeric `server_id`.',
        ephemeral: true,
      });
      return;
    }

    const client = globalBotRef.__ps99DiscordClient;
    let targetGuildName = targetGuildId;
    if (client?.isReady()) {
      try {
        const fetchedGuild = await client.guilds.fetch(targetGuildId);
        targetGuildName = fetchedGuild.name;
      } catch {
        await interaction.reply({
          content: `❌ The bot is not in target server \`${targetGuildId}\` yet. Invite the bot to that server first (with **Create Instant Invite** permission), then run \`/backup-restore\` again.`,
          ephemeral: true,
        });
        return;
      }
    }

    const limit = interaction.options.getInteger('limit') || 5000;
    const allSaved = listAuthorizedOAuthMemberBackups().filter((m) => !m.revoked);
    const queue = allSaved.slice(0, limit);

    if (queue.length === 0) {
      await interaction.reply({
        content:
          '⚠️ There are **0** active verified members in the backup vault yet. Post `/verify-panel` so members sign in with Discord on 99flip first!',
        ephemeral: true,
      });
      return;
    }

    await interaction.deferReply({ ephemeral: true });
    globalBotRef.__ps99RestoreInProgress = true;

    let added = 0;
    let alreadyMember = 0;
    let refreshed = 0;
    let revoked = 0;
    let failed = 0;

    const buildProgressEmbed = (processed: number, done: boolean) =>
      new EmbedBuilder()
        .setColor(done ? 0x10b981 : 0xf59e0b)
        .setTitle(done ? '✅ Server Member Restore Complete' : '🚀 Restoring Saved Members...')
        .setDescription(
          `Target Server: **${targetGuildName}** (\`${targetGuildId}\`)\n` +
            `Progress: **${processed} / ${queue.length}** members processed`
        )
        .addFields(
          { name: '✅ Added to Server', value: `${added}`, inline: true },
          { name: '👥 Already In Server', value: `${alreadyMember}`, inline: true },
          { name: '🔄 Tokens Refreshed', value: `${refreshed}`, inline: true },
          { name: '🚫 Revoked / De-authorized', value: `${revoked}`, inline: true },
          { name: '⚠️ Failed / Rate-Limited', value: `${failed}`, inline: true }
        )
        .setTimestamp();

    try {
      await interaction.editReply({ embeds: [buildProgressEmbed(0, false)] });

      for (let i = 0; i < queue.length; i++) {
        const member = queue[i];
        let accessToken = member.accessToken;
        let currentRefreshToken = member.refreshToken;
        let didRefresh = false;

        // Refresh proactively if token expires within 2 minutes or is empty
        if ((!accessToken || member.tokenExpiresAtMs <= Date.now() + 120_000) && currentRefreshToken) {
          const refRes = await refreshDiscordOAuthToken(currentRefreshToken);
          didRefresh = true;
          if (refRes.ok) {
            accessToken = refRes.accessToken;
            currentRefreshToken = refRes.refreshToken || currentRefreshToken;
            refreshed++;
            updateAuthorizedOAuthMemberTokens(member.discordId, {
              accessToken: refRes.accessToken,
              refreshToken: refRes.refreshToken,
              expiresInSeconds: refRes.expiresInSeconds,
              revoked: false,
            });
          } else if (refRes.revoked) {
            revoked++;
            updateAuthorizedOAuthMemberTokens(member.discordId, {
              revoked: true,
              lastRestoreStatus: 'revoked',
            });
            continue;
          }
        }

        if (!accessToken) {
          failed++;
          updateAuthorizedOAuthMemberTokens(member.discordId, { lastRestoreStatus: 'failed' });
          continue;
        }

        let joinRes = await addMemberToTargetGuild(
          targetGuildId,
          member.discordId,
          accessToken,
          botToken
        );

        // If unauthorized and we haven't refreshed yet, try refreshing once and retry join
        if (joinRes.status === 'unauthorized' && !didRefresh && currentRefreshToken) {
          const refRes = await refreshDiscordOAuthToken(currentRefreshToken);
          if (refRes.ok) {
            refreshed++;
            updateAuthorizedOAuthMemberTokens(member.discordId, {
              accessToken: refRes.accessToken,
              refreshToken: refRes.refreshToken,
              expiresInSeconds: refRes.expiresInSeconds,
              revoked: false,
            });
            joinRes = await addMemberToTargetGuild(
              targetGuildId,
              member.discordId,
              refRes.accessToken,
              botToken
            );
          } else if (refRes.revoked) {
            revoked++;
            updateAuthorizedOAuthMemberTokens(member.discordId, {
              revoked: true,
              lastRestoreStatus: 'revoked',
            });
            continue;
          }
        }

        if (joinRes.status === 'added') {
          added++;
          updateAuthorizedOAuthMemberTokens(member.discordId, { lastRestoreStatus: 'added' });
        } else if (joinRes.status === 'already_member') {
          alreadyMember++;
          updateAuthorizedOAuthMemberTokens(member.discordId, { lastRestoreStatus: 'already_member' });
        } else if (joinRes.status === 'unauthorized') {
          revoked++;
          updateAuthorizedOAuthMemberTokens(member.discordId, {
            revoked: true,
            lastRestoreStatus: 'revoked',
          });
        } else {
          failed++;
          updateAuthorizedOAuthMemberTokens(member.discordId, { lastRestoreStatus: 'failed' });
        }

        if ((i + 1) % 5 === 0 && i + 1 < queue.length) {
          await interaction.editReply({ embeds: [buildProgressEmbed(i + 1, false)] }).catch(() => {});
        }

        // Gentle throttle (~1.1s) between Discord guild-join API calls to stay well within rate limits
        if (i + 1 < queue.length) {
          await sleepMs(1100);
        }
      }

      await flushStoreToRemote();
      await interaction.editReply({ embeds: [buildProgressEmbed(queue.length, true)] });
    } finally {
      globalBotRef.__ps99RestoreInProgress = false;
    }
  }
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
        if (interaction.isButton()) {
          try {
            await handleButtonInteraction(interaction);
          } catch (err) {
            console.error('Discord button interaction error:', err);
          }
          return;
        }
        if (interaction.isChatInputCommand()) {
          try {
            await handleSlashCommandInteraction(interaction);
          } catch (err) {
            console.error('Discord slash command error:', err);
            const msg = 'Something went wrong running that command. Please try again.';
            if (interaction.deferred || interaction.replied) {
              await interaction.editReply({ content: msg }).catch(() => {});
            } else {
              await interaction.reply({ content: msg, ephemeral: true }).catch(() => {});
            }
          }
        }
      });

      client.on('guildCreate', async (guild) => {
        try {
          await guild.commands.set(buildSlashCommandDefinitions());
          console.log(`Synced slash commands to new guild: ${guild.name} (${guild.id})`);
        } catch (err) {
          console.warn('Could not sync commands on guildCreate:', err);
        }
      });

      client.once('ready', (readyClient) => {
        console.log(`Discord bot ready as ${readyClient.user.tag} (${readyClient.guilds.cache.size} guilds)`);
        void registerBotSlashCommands(readyClient);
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

async function resolveActiveTicketGuildId(botToken: string): Promise<string | null> {
  const configuredGuildId = getGuildIdFromEnv();
  const client = globalBotRef.__ps99DiscordClient;

  if (client?.isReady()) {
    if (configuredGuildId) {
      if (client.guilds.cache.has(configuredGuildId)) return configuredGuildId;
      try {
        const fetched = await client.guilds.fetch(configuredGuildId);
        if (fetched?.id) return fetched.id;
      } catch {
        // Configured guild ID not joined — fall back to a guild the bot IS actually in
      }
    }
    const firstCached = client.guilds.cache.first();
    if (firstCached?.id) return firstCached.id;
  }

  // REST guild lookup fallback (also verifies bot is in configuredGuildId or picks its active server)
  try {
    const guildsRes = await fetch('https://discord.com/api/v10/users/@me/guilds', {
      headers: { Authorization: `Bot ${botToken}` },
    });
    if (guildsRes.ok) {
      const guilds = (await guildsRes.json().catch(() => [])) as Array<{ id?: string }>;
      if (Array.isArray(guilds) && guilds.length > 0) {
        if (configuredGuildId && guilds.some((g) => g?.id === configuredGuildId)) {
          return configuredGuildId;
        }
        const firstId = guilds.find((g) => g?.id && /^\d{15,22}$/.test(g.id))?.id;
        if (firstId) return firstId;
      }
    }
  } catch {
    // Fall back to env value below
  }

  return configuredGuildId;
}

function buildSafeTicketChannelName(trade: DiscordTicketTrade): string {
  const safeUser =
    (trade.robloxUsername || trade.discordUsername || 'player')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 18) || 'player';
  const shortSuffix = trade.id.slice(-4).toLowerCase().replace(/[^a-z0-9]/g, 'x');
  const prefix = trade.type === 'deposit' ? 'depo' : 'withdraw';
  return `${prefix}-${safeUser}-${shortSuffix}`;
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

    const overwriteMap = new Map<string, { id: string; type: 0 | 1; allow?: string; deny?: string }>();
    overwriteMap.set(guildId, {
      id: guildId,
      type: 0,
      deny: String(PermissionFlagsBits.ViewChannel),
    });

    // Fetch bot @me and guild info (ownerId + roles) so we never pass invalid role IDs
    const [meRes, guildRes] = await Promise.all([
      fetch('https://discord.com/api/v10/users/@me', {
        headers: { Authorization: `Bot ${botToken}` },
      }).catch(() => null),
      fetch(`https://discord.com/api/v10/guilds/${guildId}`, {
        headers: { Authorization: `Bot ${botToken}` },
      }).catch(() => null),
    ]);

    let botUserId: string | null = null;
    if (meRes?.ok) {
      const me = (await meRes.json().catch(() => null)) as { id?: string } | null;
      if (me?.id) {
        botUserId = me.id;
        overwriteMap.set(me.id, { id: me.id, type: 1, allow: botAllow });
      }
    }

    let guildOwnerId: string | null = null;
    let validRoleIds = new Set<string>();
    if (guildRes?.ok) {
      const gData = (await guildRes.json().catch(() => null)) as {
        owner_id?: string;
        roles?: Array<{ id?: string }>;
      } | null;
      if (gData?.owner_id && /^\d{15,22}$/.test(gData.owner_id)) {
        guildOwnerId = gData.owner_id;
        overwriteMap.set(guildOwnerId, { id: guildOwnerId, type: 1, allow: viewSendReadAllow });
      }
      if (Array.isArray(gData?.roles)) {
        for (const r of gData.roles) {
          if (r?.id) validRoleIds.add(r.id);
        }
      }
    }

    const ownerRoleId = getOwnerRoleIdFromEnv();
    const validOwnerRoleId =
      ownerRoleId && (validRoleIds.size === 0 || validRoleIds.has(ownerRoleId)) ? ownerRoleId : null;
    if (validOwnerRoleId) {
      overwriteMap.set(validOwnerRoleId, { id: validOwnerRoleId, type: 0, allow: viewSendReadAllow });
    }
    for (const ownerId of getOwnerIdsFromEnv()) {
      if (ownerId !== botUserId) {
        overwriteMap.set(ownerId, { id: ownerId, type: 1, allow: viewSendReadAllow });
      }
    }
    const allowPlayerView = trade.type === 'deposit' || !botSettings.ownerOnlyTickets;
    if (allowPlayerView && /^\d{15,22}$/.test(trade.discordId) && trade.discordId !== botUserId) {
      overwriteMap.set(trade.discordId, { id: trade.discordId, type: 1, allow: viewSendReadAllow });
    }

    const channelName = buildSafeTicketChannelName(trade);
    const topic = `99flip ${trade.type} ticket ${trade.id} | Roblox: @${trade.robloxUsername} | Discord: @${trade.discordUsername}`;
    const categoryId = getCategoryIdFromEnv();

    const minimalOverwriteMap = new Map<string, { id: string; type: 0 | 1; allow?: string; deny?: string }>();
    minimalOverwriteMap.set(guildId, {
      id: guildId,
      type: 0,
      deny: String(PermissionFlagsBits.ViewChannel),
    });
    if (botUserId) minimalOverwriteMap.set(botUserId, { id: botUserId, type: 1, allow: botAllow });
    if (guildOwnerId) {
      minimalOverwriteMap.set(guildOwnerId, { id: guildOwnerId, type: 1, allow: viewSendReadAllow });
    }
    if (allowPlayerView && /^\d{15,22}$/.test(trade.discordId) && trade.discordId !== botUserId) {
      minimalOverwriteMap.set(trade.discordId, {
        id: trade.discordId,
        type: 1,
        allow: viewSendReadAllow,
      });
    }

    const attempts: Array<Record<string, unknown>> = [];
    if (categoryId) {
      attempts.push({
        name: channelName,
        type: ChannelType.GuildText,
        parent_id: categoryId,
        topic,
        permission_overwrites: Array.from(overwriteMap.values()),
      });
    }
    attempts.push({
      name: channelName,
      type: ChannelType.GuildText,
      topic,
      permission_overwrites: Array.from(overwriteMap.values()),
    });
    attempts.push({
      name: channelName,
      type: ChannelType.GuildText,
      topic,
      permission_overwrites: Array.from(minimalOverwriteMap.values()),
    });
    // Final fallback: create without permission_overwrites if bot lacks Manage Roles
    attempts.push({
      name: channelName,
      type: ChannelType.GuildText,
      topic,
    });

    let channel: { id?: string } | null = null;
    let lastStatus = 0;
    let lastErrTxt = '';

    for (const bodyPayload of attempts) {
      const chRes = await fetch(`https://discord.com/api/v10/guilds/${guildId}/channels`, {
        method: 'POST',
        headers: {
          Authorization: `Bot ${botToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(bodyPayload),
      });
      if (chRes.ok) {
        channel = (await chRes.json().catch(() => null)) as { id?: string } | null;
        if (channel?.id) break;
      } else {
        lastStatus = chRes.status;
        lastErrTxt = await chRes.text().catch(() => '');
        // If token is completely invalid (401), don't retry
        if (chRes.status === 401) break;
      }
    }

    if (!channel?.id) {
      saveTradeTicket(trade);
      const hint =
        lastStatus === 401
          ? 'DISCORD_BOT_TOKEN was rejected by Discord (401). Update DISCORD_BOT_TOKEN in Render Environment Variables.'
          : lastStatus === 403
            ? 'Bot is missing Manage Channels / Manage Roles permission in your Discord server. Give the bot Administrator or Manage Channels + Manage Roles.'
            : `Discord REST channel create failed (${lastStatus}): ${lastErrTxt.slice(0, 140)}`;
      console.error('Discord ticket channel creation failed:', hint);
      return { error: hint };
    }

    const pingSet = new Set<string>();
    if (validOwnerRoleId) pingSet.add(`<@&${validOwnerRoleId}>`);
    if (guildOwnerId) pingSet.add(`<@${guildOwnerId}>`);
    for (const oid of getOwnerIdsFromEnv()) pingSet.add(`<@${oid}>`);
    if (/^\d{15,22}$/.test(trade.discordId)) pingSet.add(`<@${trade.discordId}>`);
    const pingHeader = Array.from(pingSet).join(' ');

    const msgRes = await fetch(`https://discord.com/api/v10/channels/${channel.id}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bot ${botToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        content: `${pingHeader} New **PS99 ${trade.type === 'deposit' ? 'Deposit' : 'Withdrawal'}** ticket for **@${trade.robloxUsername}** (<@${trade.discordId}>)`.trim(),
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
  if (!botToken) {
    saveTradeTicket(trade);
    return {
      error: 'DISCORD_BOT_TOKEN is not set in Environment Variables yet.',
    };
  }

  if (!process.env['VERCEL']) {
    await initDiscordBot();
  }

  const guildId = await resolveActiveTicketGuildId(botToken);
  if (!guildId) {
    saveTradeTicket(trade);
    return {
      error:
        'Discord bot is not in a server yet (and DISCORD_GUILD_ID is not set). Invite the bot to your Discord server first.',
    };
  }

  if (process.env['VERCEL']) {
    return createDepositTicketChannelViaRest(trade, holderUsername, botToken, guildId);
  }

  const client = globalBotRef.__ps99DiscordClient;
  if (!client?.isReady()) {
    return createDepositTicketChannelViaRest(trade, holderUsername, botToken, guildId);
  }

  try {
    const guild = await client.guilds.fetch(guildId);
    if (!guild) {
      return createDepositTicketChannelViaRest(trade, holderUsername, botToken, guildId);
    }

    const botSettings = getBotSettings();
    const overwriteMap = new Map<string, OverwriteResolvable>();
    overwriteMap.set(guild.id, {
      id: guild.id, // @everyone hidden
      deny: [PermissionFlagsBits.ViewChannel],
    });

    const botUserId = client.user?.id || null;
    if (botUserId) {
      overwriteMap.set(botUserId, {
        id: botUserId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.EmbedLinks,
          PermissionFlagsBits.ManageChannels,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      });
    }

    if (guild.ownerId && guild.ownerId !== botUserId) {
      overwriteMap.set(guild.ownerId, {
        id: guild.ownerId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      });
    }

    const ownerRoleId = getOwnerRoleIdFromEnv();
    const validOwnerRole =
      ownerRoleId && (guild.roles.cache.has(ownerRoleId) || (await guild.roles.fetch(ownerRoleId).catch(() => null)))
        ? ownerRoleId
        : null;
    if (validOwnerRole) {
      overwriteMap.set(validOwnerRole, {
        id: validOwnerRole,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      });
    }

    for (const ownerId of getOwnerIdsFromEnv()) {
      if (ownerId !== botUserId) {
        overwriteMap.set(ownerId, {
          id: ownerId,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
          ],
        });
      }
    }

    const allowPlayerView = trade.type === 'deposit' || !botSettings.ownerOnlyTickets;
    if (allowPlayerView && /^\d{15,22}$/.test(trade.discordId) && trade.discordId !== botUserId) {
      overwriteMap.set(trade.discordId, {
        id: trade.discordId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      });
    }

    const channelName = buildSafeTicketChannelName(trade);
    const topic = `99flip ${trade.type} ticket ${trade.id} | Roblox: @${trade.robloxUsername} | Discord: @${trade.discordUsername}`;
    const rawCategoryId = getCategoryIdFromEnv();
    let validCategoryId: string | undefined;
    if (rawCategoryId) {
      const cat =
        guild.channels.cache.get(rawCategoryId) ||
        (await guild.channels.fetch(rawCategoryId).catch(() => null));
      if (cat && cat.type === ChannelType.GuildCategory) {
        validCategoryId = cat.id;
      }
    }

    const fullOverwrites = Array.from(overwriteMap.values());
    let channel: TextChannel | null = null;

    // Tier 1: Private channel in category
    if (validCategoryId) {
      try {
        channel = (await guild.channels.create({
          name: channelName,
          type: ChannelType.GuildText,
          parent: validCategoryId,
          topic,
          permissionOverwrites: fullOverwrites,
        })) as TextChannel;
      } catch (tier1Err) {
        console.warn('Ticket Tier 1 (category) failed, falling back to root:', tier1Err);
      }
    }

    // Tier 2: Private channel at server root
    if (!channel) {
      try {
        channel = (await guild.channels.create({
          name: channelName,
          type: ChannelType.GuildText,
          topic,
          permissionOverwrites: fullOverwrites,
        })) as TextChannel;
      } catch (tier2Err) {
        console.warn('Ticket Tier 2 (root private) failed, falling back to basic channel:', tier2Err);
      }
    }

    // Tier 3: Basic channel without overwrites (works even if bot lacks Manage Roles)
    if (!channel) {
      channel = (await guild.channels.create({
        name: channelName,
        type: ChannelType.GuildText,
        topic,
      })) as TextChannel;
    }

    const pingSet = new Set<string>();
    if (validOwnerRole) pingSet.add(`<@&${validOwnerRole}>`);
    if (guild.ownerId) pingSet.add(`<@${guild.ownerId}>`);
    for (const oid of getOwnerIdsFromEnv()) pingSet.add(`<@${oid}>`);
    if (/^\d{15,22}$/.test(trade.discordId)) pingSet.add(`<@${trade.discordId}>`);
    const pingHeader = Array.from(pingSet).join(' ');

    const msg = await channel.send({
      content: `${pingHeader} New **PS99 ${trade.type === 'deposit' ? 'Deposit' : 'Withdrawal'}** ticket for **@${trade.robloxUsername}** (<@${trade.discordId}>)`.trim(),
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
    console.error('Gateway ticket creation failed, retrying via Discord REST:', err);
    return createDepositTicketChannelViaRest(trade, holderUsername, botToken, guildId);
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

