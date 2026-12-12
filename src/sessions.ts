import { config } from './config';
import { db } from './db';
import { getVoiceState, sendMessage } from './discord';
import { discordTime, formatDuration, localDate } from './time';

export type Category = 'study' | 'chill';

export interface Session {
  id: number;
  guild_id: string;
  channel_id: string;
  text_channel_id: string;
  category: Category;
  starter_id: string;
  started_at: number;
  ends_at: number;
  ended_at: number | null;
  status: 'active' | 'done';
}

export interface Participant {
  session_id: number;
  user_id: string;
  joined_at: number;
  last_counted_at: number;
  seconds: number;
  in_vc: number;
  left_at: number | null;
}

/** Never credit more than this for one check, e.g. if the scheduler skipped a few runs. */
const MAX_GAP_MS = 120_000;
/** Skip participants checked less than this long ago (protects against double scheduler calls). */
const MIN_CHECK_GAP_MS = 50_000;

// ---------- database reads ----------

export async function vcCategories(guildId: string): Promise<Map<string, Category>> {
  const res = await db().execute({
    sql: 'SELECT channel_id, category FROM vc_channels WHERE guild_id = ?',
    args: [guildId],
  });
  return new Map(res.rows.map((r) => [String(r.channel_id), r.category as Category]));
}

export async function getSession(id: number): Promise<Session | null> {
  const res = await db().execute({ sql: 'SELECT * FROM sessions WHERE id = ?', args: [id] });
  return (res.rows[0] as unknown as Session) ?? null;
}

export async function getParticipants(sessionId: number): Promise<Participant[]> {
  const res = await db().execute({
    sql: 'SELECT * FROM session_participants WHERE session_id = ? ORDER BY joined_at',
    args: [sessionId],
  });
  return res.rows as unknown as Participant[];
}

/** The active session this user is currently part of, if any. */
export async function activeSessionForUser(guildId: string, userId: string): Promise<Session | null> {
  const res = await db().execute({
    sql: `SELECT s.* FROM sessions s
          JOIN session_participants p ON p.session_id = s.id
          WHERE p.user_id = ? AND p.left_at IS NULL AND s.status = 'active' AND s.guild_id = ?
          LIMIT 1`,
    args: [userId, guildId],
  });
  return (res.rows[0] as unknown as Session) ?? null;
}

// ---------- time counting ----------

export async function addTime(
  guildId: string, userId: string, category: Category, seconds: number, atMs: number,
) {
  await db().batch([
    {
      sql: `INSERT INTO daily_stats (guild_id, category, date, user_id, seconds) VALUES (?, ?, ?, ?, ?)
            ON CONFLICT (guild_id, category, date, user_id) DO UPDATE SET seconds = seconds + excluded.seconds`,
      args: [guildId, category, localDate(atMs), userId, seconds],
    },
    {
      sql: `INSERT INTO user_totals (guild_id, category, user_id, seconds) VALUES (?, ?, ?, ?)
            ON CONFLICT (guild_id, category, user_id) DO UPDATE SET seconds = seconds + excluded.seconds`,
      args: [guildId, category, userId, seconds],
    },
  ], 'write');
}

/**
 * Checks whether the participant is in a VC of the session's category right now and, if so,
 * credits the time since their last check. Updates `p` in place.
 */
export async function creditParticipant(
  s: Session, p: Participant, now: number, vcMap: Map<string, Category>,
): Promise<void> {
  const until = Math.min(now, s.ends_at);
  if (until <= p.last_counted_at) return;

  let inVc: boolean;
  try {
    const vs = await getVoiceState(s.guild_id, p.user_id);
    inVc = !!vs && vcMap.get(vs.channelId) === s.category && !(config.ignoreDeafened && vs.selfDeaf);
  } catch (err) {
    console.error(`Voice check failed for ${p.user_id}; will retry next run`, err);
    return;
  }

  const seconds = inVc ? Math.round(Math.min(until - p.last_counted_at, MAX_GAP_MS) / 1000) : 0;

  // Only the run that moves last_counted_at forward gets to add the time, so two
  // overlapping runs can never count the same minute twice.
  const res = await db().execute({
    sql: `UPDATE session_participants SET last_counted_at = ?, seconds = seconds + ?, in_vc = ?
          WHERE session_id = ? AND user_id = ? AND last_counted_at = ?`,
    args: [until, seconds, inVc ? 1 : 0, s.id, p.user_id, p.last_counted_at],
  });
  if (res.rowsAffected !== 1) return;

  if (seconds > 0) await addTime(s.guild_id, p.user_id, s.category, seconds, until);
  p.last_counted_at = until;
  p.seconds += seconds;
  p.in_vc = inVc ? 1 : 0;
}

async function mapLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  const queue = [...items];
  const workers = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) await fn(queue.shift()!);
  });
  await Promise.all(workers);
}

// ---------- messages ----------

const title = (c: Category) => (c === 'study' ? '📚 Study' : '🎧 Chill');

export function timerMessage(s: Session, participants: Participant[]) {
  const active = participants.filter((p) => p.left_at === null);
  const names = active.slice(0, 40).map((p) => `<@${p.user_id}>`).join(', ') || '—';
  return {
    content: [
      `${title(s.category)} **session** started by <@${s.starter_id}> in <#${s.channel_id}>`,
      `⏳ Ends ${discordTime(s.ends_at, 'R')} (at ${discordTime(s.ends_at, 't')})`,
      `👥 **Joined (${active.length}):** ${names}`,
      `-# Only time spent in a ${s.category} VC counts. Click **Join** to study along.`,
    ].join('\n'),
    allowed_mentions: { parse: [] },
    components: [{
      type: 1,
      components: [
        { type: 2, style: 3, label: 'Join', emoji: { name: '✋' }, custom_id: `join:${s.id}` },
        { type: 2, style: 4, label: 'Leave / End', custom_id: `end:${s.id}` },
      ],
    }],
  };
}

export function endedTimerMessage(s: Session) {
  return {
    content: `${title(s.category)} **session** by <@${s.starter_id}> — ✅ ended.`,
    allowed_mentions: { parse: [] },
    components: [],
  };
}

function summaryMessage(s: Session, participants: Participant[], endedAt: number) {
  const planned = Math.round((s.ends_at - s.started_at) / 60000);
  const early = endedAt < s.ends_at;
  // Ping only the people who are still in the session and were in the VC at the last check.
  const ping = participants.filter((p) => p.left_at === null && p.in_vc === 1).map((p) => p.user_id).slice(0, 40);
  const lines = participants
    .slice()
    .sort((a, b) => b.seconds - a.seconds)
    .map((p) => `• <@${p.user_id}> — **${formatDuration(p.seconds)}**${p.left_at !== null ? ' (left early)' : ''}`);
  // Keep under Discord's 2000-character message limit.
  if (lines.length > 25) lines.splice(25, lines.length - 25, `…and ${lines.length - 25} more`);

  const header = [
    early
      ? `🛑 **Session ended early** by <@${s.starter_id}> (planned ${planned} min)`
      : `⏰ **Session over!** (${planned} min ${s.category} session)`,
  ];
  if (ping.length) header.push(`${ping.map((id) => `<@${id}>`).join(' ')} take a break ☕`);

  return {
    content: [...header, '', '**Time counted:**', ...lines].join('\n'),
    allowed_mentions: { users: ping },
  };
}

// ---------- ending sessions ----------

/**
 * Credits everyone a final time, marks the session done and returns the summary message.
 * Returns null if someone else already ended it.
 */
export async function finalizeSession(s: Session, now: number) {
  const participants = await getParticipants(s.id);
  const vcMap = await vcCategories(s.guild_id);
  await mapLimit(participants.filter((p) => p.left_at === null), 5, (p) => creditParticipant(s, p, now, vcMap));

  const endedAt = Math.min(now, s.ends_at);
  const claim = await db().execute({
    sql: `UPDATE sessions SET status = 'done', ended_at = ? WHERE id = ? AND status = 'active'`,
    args: [endedAt, s.id],
  });
  if (claim.rowsAffected !== 1) return null;
  return summaryMessage(s, participants, endedAt);
}

/** Runs every minute: counts time for everyone in a session and ends finished sessions. */
export async function runTick(now = Date.now()) {
  const res = await db().execute(`SELECT * FROM sessions WHERE status = 'active'`);
  const sessions = res.rows as unknown as Session[];
  const vcMaps = new Map<string, Map<string, Category>>();
  let checked = 0;
  let finished = 0;

  for (const s of sessions) {
    try {
      if (now >= s.ends_at) {
        const summary = await finalizeSession(s, now);
        if (summary) {
          finished++;
          await sendMessage(s.text_channel_id, summary).catch((err) =>
            console.error(`Couldn't post the end message for session ${s.id}`, err));
        }
        continue;
      }

      let vcMap = vcMaps.get(s.guild_id);
      if (!vcMap) vcMaps.set(s.guild_id, (vcMap = await vcCategories(s.guild_id)));
      const due = (await getParticipants(s.id))
        .filter((p) => p.left_at === null && now - p.last_counted_at >= MIN_CHECK_GAP_MS);
      await mapLimit(due, 5, (p) => creditParticipant(s, p, now, vcMap!));
      checked += due.length;
    } catch (err) {
      console.error(`Tick failed for session ${s.id}`, err);
    }
  }
  return { activeSessions: sessions.length, checked, finished };
}
