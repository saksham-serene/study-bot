import { setVc } from './commands/admin';
import { end, join, start } from './commands/session';
import { leaderboard, stats } from './commands/stats';
import { addTask, clearDone, done, removeTask, todo } from './commands/todo';
import { InteractionType, reply, type Interaction, type InteractionResponse } from './types';

const commands: Record<string, (i: Interaction) => Promise<InteractionResponse>> = {
  start,
  end: (i) => end(i),
  leaderboard,
  stats,
  todo,
  'add-task': addTask,
  done,
  'remove-task': removeTask,
  'clear-done': clearDone,
  'set-vc': setVc,
};

export async function route(i: Interaction): Promise<InteractionResponse> {
  if (!i.guild_id || !i.member) return reply('This bot only works inside a server.');

  if (i.type === InteractionType.COMMAND) {
    const handler = commands[i.data?.name ?? ''];
    return handler ? handler(i) : reply('Unknown command.');
  }

  if (i.type === InteractionType.COMPONENT) {
    const [action, id] = (i.data?.custom_id ?? '').split(':');
    const sessionId = Number(id);
    if (action === 'join') return join(i, sessionId);
    if (action === 'end') return end(i, sessionId);
  }

  return reply('Unknown action.');
}
