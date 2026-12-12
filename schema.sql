-- Voice channels the bot tracks, and whether each is a study or chill VC.
CREATE TABLE IF NOT EXISTS vc_channels (
  channel_id TEXT PRIMARY KEY,
  guild_id   TEXT NOT NULL,
  category   TEXT NOT NULL CHECK (category IN ('study', 'chill'))
);
CREATE INDEX IF NOT EXISTS idx_vc_guild ON vc_channels (guild_id);

-- One row per /start timer.
CREATE TABLE IF NOT EXISTS sessions (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id        TEXT    NOT NULL,
  channel_id      TEXT    NOT NULL,   -- the VC the starter was in
  text_channel_id TEXT    NOT NULL,   -- where the timer was posted and the end ping goes
  category        TEXT    NOT NULL,
  starter_id      TEXT    NOT NULL,
  started_at      INTEGER NOT NULL,   -- ms since epoch
  ends_at         INTEGER NOT NULL,
  ended_at        INTEGER,
  status          TEXT    NOT NULL DEFAULT 'active'  -- active | done
);
CREATE INDEX IF NOT EXISTS idx_sessions_status ON sessions (status);

-- Who joined each session and how much time they've been credited.
CREATE TABLE IF NOT EXISTS session_participants (
  session_id      INTEGER NOT NULL REFERENCES sessions (id),
  user_id         TEXT    NOT NULL,
  joined_at       INTEGER NOT NULL,
  last_counted_at INTEGER NOT NULL,   -- time is counted up to here
  seconds         INTEGER NOT NULL DEFAULT 0,
  in_vc           INTEGER NOT NULL DEFAULT 1,  -- in the right VC at the last check?
  left_at         INTEGER,
  PRIMARY KEY (session_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_participants_user ON session_participants (user_id, left_at);

-- Time per user, per category, per day. Daily and monthly leaderboards read this.
CREATE TABLE IF NOT EXISTS daily_stats (
  guild_id TEXT    NOT NULL,
  category TEXT    NOT NULL,
  date     TEXT    NOT NULL,          -- YYYY-MM-DD in the configured timezone
  user_id  TEXT    NOT NULL,
  seconds  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, category, date, user_id)
);

-- Running all-time totals, so all-time leaderboards stay cheap after years of data.
CREATE TABLE IF NOT EXISTS user_totals (
  guild_id TEXT    NOT NULL,
  category TEXT    NOT NULL,
  user_id  TEXT    NOT NULL,
  seconds  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, category, user_id)
);

CREATE TABLE IF NOT EXISTS tasks (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id   TEXT    NOT NULL,
  user_id    TEXT    NOT NULL,
  text       TEXT    NOT NULL,
  done       INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  done_at    INTEGER
);
CREATE INDEX IF NOT EXISTS idx_tasks_user ON tasks (guild_id, user_id, id);
