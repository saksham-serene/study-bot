function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export const config = {
  get appId() { return required('DISCORD_APP_ID'); },
  get publicKey() { return required('DISCORD_PUBLIC_KEY'); },
  get botToken() { return required('DISCORD_BOT_TOKEN'); },
  get cronSecret() { return required('CRON_SECRET'); },
  get dbUrl() { return required('TURSO_DATABASE_URL'); },
  get dbToken() { return process.env.TURSO_AUTH_TOKEN; },
  /** Timezone that decides where "today" and "this month" start. */
  get timezone() { return process.env.TIMEZONE || 'Asia/Kolkata'; },
  /** If "true", users who are self-deafened don't earn time. */
  get ignoreDeafened() { return process.env.IGNORE_DEAFENED === 'true'; },
};

export const MIN_SESSION_MINUTES = 5;
export const MAX_SESSION_MINUTES = 180;
export const MAX_TASKS = 50;
export const MAX_TASK_LENGTH = 200;
