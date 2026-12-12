export interface CommandOption {
  name: string;
  type: number;
  value?: string | number | boolean;
}

export interface Interaction {
  type: number;
  id: string;
  token: string;
  guild_id?: string;
  channel_id?: string;
  member?: { user: { id: string; username: string }; permissions: string };
  data?: {
    name?: string;
    options?: CommandOption[];
    custom_id?: string;
  };
}

export interface InteractionResponse {
  type: number;
  data?: Record<string, unknown>;
}

export const InteractionType = { PING: 1, COMMAND: 2, COMPONENT: 3 } as const;
export const ResponseType = { PONG: 1, MESSAGE: 4, UPDATE_MESSAGE: 7 } as const;
const EPHEMERAL = 64;

/** A reply only the user who ran the command can see. Never pings anyone. */
export function reply(content: string, extra: Record<string, unknown> = {}): InteractionResponse {
  return {
    type: ResponseType.MESSAGE,
    data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] }, ...extra },
  };
}

export function publicReply(data: Record<string, unknown>): InteractionResponse {
  return { type: ResponseType.MESSAGE, data: { allowed_mentions: { parse: [] }, ...data } };
}

export function option<T extends string | number | boolean>(i: Interaction, name: string): T | undefined {
  return i.data?.options?.find((o) => o.name === name)?.value as T | undefined;
}
