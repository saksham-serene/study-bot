import { db } from '../db';
import { getVoiceState, sendMessage } from '../discord';
import {
  activeSessionForUser, creditParticipant, endedTimerMessage, finalizeSession,
  getParticipants, getSession, timerMessage, vcCategories, type Participant, type Session,
} from '../sessions';
import { discordTime, formatDuration } from '../time';
import { option, publicReply, reply, ResponseType, type Interaction, type InteractionResponse } from '../types';

/** /start minutes */
export async function start(i: Interaction): Promise<InteractionResponse> {
  const guildId = i.guild_id!;
  const userId = i.member!.user.id;
  const minutes = option<number>(i, 'minutes')!;
  const now = Date.now();

  const [vcMap, existing, voice] = await Promise.all([
    vcCategories(guildId),
    activeSessionForUser(guildId, userId),
    getVoiceState(guildId, userId),
  ]);

  if (vcMap.size === 0) return reply('No VCs are set up yet. An admin needs to run `/set-vc` first.');
  if (existing) {
    return reply(`You're already in a session (ends ${discordTime(existing.ends_at)}). Use \`/end\` to leave it first.`);
  }
  const category = voice ? vcMap.get(voice.channelId) : undefined;
  if (!voice || !category) return reply('Join a study or chill VC first, then run `/start` again.');

  const endsAt = now + minutes * 60_000;
  const results = await db().batch([
    {
      sql: `INSERT INTO sessions (guild_id, channel_id, text_channel_id, category, starter_id, started_at, ends_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [guildId, voice.channelId, i.channel_id!, category, userId, now, endsAt],
    },
    {
      sql: `INSERT INTO session_participants (session_id, user_id, joined_at, last_counted_at)
            VALUES (last_insert_rowid(), ?, ?, ?)`,
      args: [userId, now, now],
    },
  ], 'write');

  const session: Session = {
    id: Number(results[0].lastInsertRowid), guild_id: guildId, channel_id: voice.channelId,
    text_channel_id: i.channel_id!, category, starter_id: userId, started_at: now, ends_at: endsAt,
    ended_at: null, status: 'active',
  };
  const me: Participant = {
    session_id: session.id, user_id: userId, joined_at: now, last_counted_at: now,
    seconds: 0, in_vc: 1, left_at: null,
  };
  return publicReply(timerMessage(session, [me]));
}

/** "Join" button on a timer message. */
export async function join(i: Interaction, sessionId: number): Promise<InteractionResponse> {
  const userId = i.member!.user.id;
  const now = Date.now();
  const s = await getSession(sessionId);
  if (!s || s.status !== 'active' || now >= s.ends_at) return reply('This session has already ended.');

  const [participants, existing, voice, vcMap] = await Promise.all([
    getParticipants(s.id),
    activeSessionForUser(s.guild_id, userId),
    getVoiceState(s.guild_id, userId),
    vcCategories(s.guild_id),
  ]);

  if (existing?.id === s.id) return reply("You're already in this session.");
  if (existing) return reply('You\'re already in another session. Use `/end` to leave it first.');
  if (!voice || vcMap.get(voice.channelId) !== s.category) {
    return reply(`Join a ${s.category} VC first, then click **Join** again.`);
  }

  const previous = participants.find((p) => p.user_id === userId);
  if (previous) {
    // Rejoining after leaving: keep the time they already earned.
    await db().execute({
      sql: `UPDATE session_participants SET left_at = NULL, last_counted_at = ?, in_vc = 1
            WHERE session_id = ? AND user_id = ?`,
      args: [now, s.id, userId],
    });
    previous.left_at = null;
  } else {
    await db().execute({
      sql: `INSERT INTO session_participants (session_id, user_id, joined_at, last_counted_at)
            VALUES (?, ?, ?, ?)`,
      args: [s.id, userId, now, now],
    });
    participants.push({
      session_id: s.id, user_id: userId, joined_at: now, last_counted_at: now,
      seconds: 0, in_vc: 1, left_at: null,
    });
  }
  return { type: ResponseType.UPDATE_MESSAGE, data: timerMessage(s, participants) };
}

/**
 * /end, or the "Leave / End" button.
 * The starter ends the session for everyone; anyone else just leaves it.
 */
export async function end(i: Interaction, sessionId?: number): Promise<InteractionResponse> {
  const fromButton = sessionId !== undefined;
  const guildId = i.guild_id!;
  const userId = i.member!.user.id;
  const now = Date.now();

  const s = fromButton ? await getSession(sessionId) : await activeSessionForUser(guildId, userId);
  if (!s || s.status !== 'active') {
    return reply(fromButton ? 'This session has already ended.' : "You're not in a session right now.");
  }

  const participants = await getParticipants(s.id);
  const me = participants.find((p) => p.user_id === userId && p.left_at === null);
  if (!me) return reply("You're not part of this session.");

  if (userId === s.starter_id) {
    const summary = await finalizeSession(s, now);
    if (!summary) return reply('This session has already ended.');
    if (!fromButton) return publicReply(summary);
    // A button click can only update the timer message, so post the summary separately.
    await sendMessage(s.text_channel_id, summary).catch((err) => console.error(err));
    return { type: ResponseType.UPDATE_MESSAGE, data: endedTimerMessage(s) };
  }

  await creditParticipant(s, me, now, await vcCategories(s.guild_id));
  await db().execute({
    sql: 'UPDATE session_participants SET left_at = ? WHERE session_id = ? AND user_id = ?',
    args: [now, s.id, userId],
  });
  me.left_at = now;

  if (fromButton) return { type: ResponseType.UPDATE_MESSAGE, data: timerMessage(s, participants) };
  return reply(`You left the session. Time counted: **${formatDuration(me.seconds)}**.`);
}
