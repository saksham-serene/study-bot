import { MAX_SESSION_MINUTES, MAX_TASK_LENGTH, MIN_SESSION_MINUTES } from '../config';

const STRING = 3, INTEGER = 4, BOOLEAN = 5, USER = 6, CHANNEL = 7;
const GUILD_VOICE = 2, GUILD_STAGE_VOICE = 13;
const MANAGE_GUILD = String(1 << 5);

const category = {
  name: 'category', description: 'Study or chill', type: STRING, required: true,
  choices: [{ name: 'Study', value: 'study' }, { name: 'Chill', value: 'chill' }],
};
const period = {
  name: 'period', description: 'Time range', type: STRING, required: true,
  choices: [
    { name: 'Today', value: 'daily' },
    { name: 'This month', value: 'monthly' },
    { name: 'All time', value: 'alltime' },
  ],
};

/** Server-only commands (not usable in DMs). */
const guildOnly = { contexts: [0], integration_types: [0] };

export const commands = [
  {
    name: 'start', description: 'Start a focus timer. You must be in a study or chill VC.',
    options: [{
      name: 'minutes', description: `Session length (${MIN_SESSION_MINUTES}-${MAX_SESSION_MINUTES} minutes)`,
      type: INTEGER, required: true, min_value: MIN_SESSION_MINUTES, max_value: MAX_SESSION_MINUTES,
    }],
  },
  {
    name: 'end',
    description: 'Leave your current session (if you started it, this ends it for everyone)',
  },
  {
    name: 'leaderboard', description: 'Top members by VC time',
    options: [category, period],
  },
  {
    name: 'stats', description: "See someone's VC time",
    options: [
      category, period,
      { name: 'user', description: 'Whose stats (default: you)', type: USER, required: false },
    ],
  },
  {
    name: 'todo', description: 'View your to-do list',
    options: [{ name: 'share', description: 'Show it to everyone in the channel', type: BOOLEAN, required: false }],
  },
  {
    name: 'add-task', description: 'Add a task to your to-do list',
    options: [{ name: 'task', description: 'What do you need to do?', type: STRING, required: true, max_length: MAX_TASK_LENGTH }],
  },
  {
    name: 'done', description: 'Check off a task',
    options: [{ name: 'number', description: 'Task number from /todo', type: INTEGER, required: true, min_value: 1 }],
  },
  {
    name: 'remove-task', description: 'Delete a task from your list',
    options: [{ name: 'number', description: 'Task number from /todo', type: INTEGER, required: true, min_value: 1 }],
  },
  {
    name: 'clear-done', description: 'Remove all checked-off tasks from your list',
  },
  {
    name: 'set-vc', description: 'Admin: mark a voice channel as study or chill (or stop tracking it)',
    default_member_permissions: MANAGE_GUILD,
    options: [
      {
        name: 'channel', description: 'Voice channel', type: CHANNEL, required: true,
        channel_types: [GUILD_VOICE, GUILD_STAGE_VOICE],
      },
      {
        name: 'type', description: 'Category', type: STRING, required: true,
        choices: [
          { name: 'Study', value: 'study' },
          { name: 'Chill', value: 'chill' },
          { name: 'Stop tracking', value: 'none' },
        ],
      },
    ],
  },
].map((c) => ({ ...c, ...guildOnly }));
