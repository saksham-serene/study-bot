import { db } from '../db';
import type { Category } from '../sessions';
import { formatDuration, localDate, monthName, monthStart } from '../time';
import { option, publicReply, type Interaction, type InteractionResponse } from '../types';

type Period = 'daily' | 'monthly' | 'alltime';
interface Row { user_id: string; seconds: number }

const COLORS: Record<Category, number> = { study: 0x5865f2, chill: 0x57f287 };
const MEDALS = ['🥇', '🥈', '🥉'];

function periodLabel(period: Period, now: number): string {
  if (period === 'daily') return `Today (${localDate(now)})`;
  if (period === 'monthly') return monthName(now);
  return 'All time';
}

/** Everyone's total for the category and period, highest first. */
async function totals(guildId: string, category: Category, period: Period, now: number): Promise<Row[]> {
  if (period === 'alltime') {
    const res = await db().execute({
      sql: `SELECT user_id, seconds FROM user_totals
            WHERE guild_id = ? AND category = ? AND seconds > 0 ORDER BY seconds DESC`,
      args: [guildId, category],
    });
    return res.rows as unknown as Row[];
  }
  const from = period === 'daily' ? localDate(now) : monthStart(now);
  const res = await db().execute({
    sql: `SELECT user_id, SUM(seconds) AS seconds FROM daily_stats
          WHERE guild_id = ? AND category = ? AND date >= ? AND date <= ?
          GROUP BY user_id HAVING SUM(seconds) > 0 ORDER BY seconds DESC`,
    args: [guildId, category, from, localDate(now)],
  });
  return res.rows as unknown as Row[];
}

export async function leaderboard(i: Interaction): Promise<InteractionResponse> {
  const category = option<Category>(i, 'category')!;
  const period = option<Period>(i, 'period')!;
  const userId = i.member!.user.id;
  const now = Date.now();

  const rows = await totals(i.guild_id!, category, period, now);
  const top = rows.slice(0, 10).map((r, n) =>
    `${MEDALS[n] ?? `**${n + 1}.**`} <@${r.user_id}> — ${formatDuration(r.seconds)}`);

  const myIndex = rows.findIndex((r) => r.user_id === userId);
  const footer = myIndex === -1
    ? 'You have no time logged for this period yet.'
    : `Your rank: #${myIndex + 1} of ${rows.length} · ${formatDuration(rows[myIndex].seconds)}`;

  return publicReply({
    embeds: [{
      title: `🏆 ${category === 'study' ? 'Study' : 'Chill'} leaderboard — ${periodLabel(period, now)}`,
      description: top.length ? top.join('\n') : 'Nobody has logged time yet. Be the first with `/start`!',
      color: COLORS[category],
      footer: { text: footer },
    }],
  });
}

export async function stats(i: Interaction): Promise<InteractionResponse> {
  const category = option<Category>(i, 'category')!;
  const period = option<Period>(i, 'period')!;
  const userId = option<string>(i, 'user') ?? i.member!.user.id;
  const guildId = i.guild_id!;
  const now = Date.now();

  const rows = await totals(guildId, category, period, now);
  const index = rows.findIndex((r) => r.user_id === userId);
  const total = index === -1 ? 0 : rows[index].seconds;

  const fields = [
    { name: 'Total time', value: formatDuration(total), inline: true },
    { name: 'Rank', value: index === -1 ? '—' : `#${index + 1} of ${rows.length}`, inline: true },
  ];

  if (period !== 'daily') {
    const res = await db().execute({
      sql: `SELECT COUNT(*) AS days FROM daily_stats
            WHERE guild_id = ? AND category = ? AND user_id = ? AND seconds > 0 AND date >= ?`,
      args: [guildId, category, userId, period === 'monthly' ? monthStart(now) : '0000-00-00'],
    });
    const days = Number(res.rows[0]?.days ?? 0);
    fields.push(
      { name: 'Active days', value: String(days), inline: true },
      { name: 'Average per active day', value: days ? formatDuration(total / days) : '—', inline: true },
    );
  }

  return publicReply({
    embeds: [{
      title: `📊 ${category === 'study' ? 'Study' : 'Chill'} stats — ${periodLabel(period, now)}`,
      description: `<@${userId}>`,
      color: COLORS[category],
      fields,
    }],
  });
}
