import { config } from './config';

const API = 'https://discord.com/api/v10';

export class DiscordError extends Error {
  constructor(public status: number, public body: string) {
    super(`Discord API ${status}: ${body}`);
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Calls the Discord REST API as the bot. Retries short rate limits. */
export async function discord<T = any>(
  path: string,
  init: { method?: string; body?: unknown } = {},
  attempt = 0,
): Promise<T> {
  const res = await fetch(API + path, {
    method: init.method ?? 'GET',
    headers: {
      Authorization: `Bot ${config.botToken}`,
      'Content-Type': 'application/json',
      'User-Agent': 'DiscordBot (study-bot, 1.0)',
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });

  if (res.status === 429 && attempt < 3) {
    const data = (await res.json().catch(() => ({}))) as { retry_after?: number };
    await sleep(Math.min((data.retry_after ?? 1) * 1000, 5000));
    return discord<T>(path, init, attempt + 1);
  }
  if (!res.ok) throw new DiscordError(res.status, await res.text());
  if (res.status === 204) return null as T;
  return (await res.json()) as T;
}

export interface VoiceInfo {
  channelId: string;
  selfDeaf: boolean;
}

/** Which voice channel a user is in right now, or null if they're not in voice. */
export async function getVoiceState(guildId: string, userId: string): Promise<VoiceInfo | null> {
  try {
    const vs = await discord<{ channel_id: string | null; self_deaf?: boolean }>(
      `/guilds/${guildId}/voice-states/${userId}`,
    );
    if (!vs?.channel_id) return null;
    return { channelId: vs.channel_id, selfDeaf: !!vs.self_deaf };
  } catch (err) {
    // 404 = "Unknown Voice State": the user is not in a voice channel.
    if (err instanceof DiscordError && err.status === 404) return null;
    throw err;
  }
}

export function sendMessage(channelId: string, body: Record<string, unknown>) {
  return discord(`/channels/${channelId}/messages`, { method: 'POST', body });
}
