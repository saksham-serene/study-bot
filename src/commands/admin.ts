import { db } from '../db';
import { vcCategories } from '../sessions';
import { option, reply, type Interaction, type InteractionResponse } from '../types';

const ADMINISTRATOR = 1n << 3n;
const MANAGE_GUILD = 1n << 5n;

/** /set-vc channel type */
export async function setVc(i: Interaction): Promise<InteractionResponse> {
  const perms = BigInt(i.member?.permissions ?? '0');
  if (!(perms & (ADMINISTRATOR | MANAGE_GUILD))) {
    return reply('You need the **Manage Server** permission to do this.');
  }

  const guildId = i.guild_id!;
  const channelId = option<string>(i, 'channel')!;
  const type = option<'study' | 'chill' | 'none'>(i, 'type')!;

  if (type === 'none') {
    await db().execute({
      sql: 'DELETE FROM vc_channels WHERE channel_id = ? AND guild_id = ?',
      args: [channelId, guildId],
    });
  } else {
    await db().execute({
      sql: `INSERT INTO vc_channels (channel_id, guild_id, category) VALUES (?, ?, ?)
            ON CONFLICT (channel_id) DO UPDATE SET category = excluded.category`,
      args: [channelId, guildId, type],
    });
  }

  const map = await vcCategories(guildId);
  const list = (c: string) => [...map].filter(([, cat]) => cat === c).map(([id]) => `<#${id}>`).join(', ') || '—';
  return reply([
    type === 'none' ? `Stopped tracking <#${channelId}>.` : `<#${channelId}> is now a **${type}** VC.`,
    '',
    `📚 **Study VCs:** ${list('study')}`,
    `🎧 **Chill VCs:** ${list('chill')}`,
  ].join('\n'));
}
