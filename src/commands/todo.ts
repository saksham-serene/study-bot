import { MAX_TASKS } from '../config';
import { db } from '../db';
import { option, publicReply, reply, type Interaction, type InteractionResponse } from '../types';

interface Task { id: number; text: string; done: number }

async function listTasks(guildId: string, userId: string): Promise<Task[]> {
  const res = await db().execute({
    sql: 'SELECT id, text, done FROM tasks WHERE guild_id = ? AND user_id = ? ORDER BY id',
    args: [guildId, userId],
  });
  return res.rows as unknown as Task[];
}

function render(tasks: Task[], heading: string): string {
  if (tasks.length === 0) return `${heading}\nYour to-do list is empty. Add something with \`/add-task\`.`;
  const doneCount = tasks.filter((t) => t.done).length;
  const lines = tasks.map((t, n) => (t.done ? `${n + 1}. ✅ ~~${t.text}~~` : `${n + 1}. ⬜ ${t.text}`));
  return [heading, ...lines, `-# ${doneCount}/${tasks.length} done`].join('\n');
}

const ids = (i: Interaction) => ({ guildId: i.guild_id!, userId: i.member!.user.id });

/** Picks task #n (as numbered in /todo). */
async function nth(i: Interaction) {
  const { guildId, userId } = ids(i);
  const n = option<number>(i, 'number')!;
  const tasks = await listTasks(guildId, userId);
  return { tasks, n, task: tasks[n - 1] as Task | undefined };
}

export async function todo(i: Interaction): Promise<InteractionResponse> {
  const { guildId, userId } = ids(i);
  const tasks = await listTasks(guildId, userId);
  if (option<boolean>(i, 'share')) {
    return publicReply({ content: render(tasks, `📝 **<@${userId}>'s to-do list**`) });
  }
  return reply(render(tasks, '📝 **Your to-do list**'));
}

export async function addTask(i: Interaction): Promise<InteractionResponse> {
  const { guildId, userId } = ids(i);
  const text = option<string>(i, 'task')!.replace(/\s+/g, ' ').trim();
  if (!text) return reply('The task can\'t be empty.');

  const tasks = await listTasks(guildId, userId);
  if (tasks.length >= MAX_TASKS) {
    return reply(`You have ${MAX_TASKS} tasks already. Use \`/clear-done\` or \`/remove-task\` to make room.`);
  }
  const res = await db().execute({
    sql: 'INSERT INTO tasks (guild_id, user_id, text, created_at) VALUES (?, ?, ?, ?)',
    args: [guildId, userId, text, Date.now()],
  });
  tasks.push({ id: Number(res.lastInsertRowid), text, done: 0 });
  return reply(render(tasks, '➕ **Task added.**'));
}

export async function done(i: Interaction): Promise<InteractionResponse> {
  const { tasks, n, task } = await nth(i);
  if (!task) return reply(`There's no task #${n}. Check the numbers with \`/todo\`.`);
  if (task.done) return reply(`Task #${n} is already done.`);
  await db().execute({ sql: 'UPDATE tasks SET done = 1, done_at = ? WHERE id = ?', args: [Date.now(), task.id] });
  task.done = 1;
  const remaining = tasks.filter((t) => !t.done).length;
  return reply(render(tasks, remaining ? `✅ **Nice! Task #${n} done.**` : '🎉 **Everything done!**'));
}

export async function removeTask(i: Interaction): Promise<InteractionResponse> {
  const { tasks, n, task } = await nth(i);
  if (!task) return reply(`There's no task #${n}. Check the numbers with \`/todo\`.`);
  await db().execute({ sql: 'DELETE FROM tasks WHERE id = ?', args: [task.id] });
  return reply(render(tasks.filter((t) => t.id !== task.id), `🗑️ **Removed task #${n}.**`));
}

export async function clearDone(i: Interaction): Promise<InteractionResponse> {
  const { guildId, userId } = ids(i);
  const res = await db().execute({
    sql: 'DELETE FROM tasks WHERE guild_id = ? AND user_id = ? AND done = 1',
    args: [guildId, userId],
  });
  const tasks = await listTasks(guildId, userId);
  return reply(render(tasks, `🧹 **Cleared ${res.rowsAffected} finished task(s).**`));
}
