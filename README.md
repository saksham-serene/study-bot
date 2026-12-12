# Study Bot

A Discord bot for study servers:

- **Focus timers** (`/start 25`) with a live countdown and a **Join** button. When the timer ends, the bot pings everyone still in the VC.
- **Real time tracking.** Every minute the bot checks each participant. Only minutes actually spent in a study or chill VC count.
- **Leaderboards and stats** for today, this month and all time, separately for study and chill.
- **Personal to-do lists.**

It runs for free on **Vercel** (code), **Turso** (database) and **cron-job.org** (the once-a-minute check). No credit card is needed.

## Commands

| Command | What it does |
|---|---|
| `/start minutes` | Start a 5–180 minute session. You must be in a tracked VC. |
| `/end` | Leave your session. If you started it, it ends for everyone. |
| `/leaderboard category period` | Top 10 and your rank |
| `/stats category period [user]` | Total time, rank, active days, average per day |
| `/todo [share]` | Your to-do list (only you see it, unless `share` is on) |
| `/add-task task` | Add a task |
| `/done number` | Check off task #number |
| `/remove-task number` | Delete a task |
| `/clear-done` | Remove all checked-off tasks |
| `/set-vc channel type` | Admin only: mark a VC as study or chill, or stop tracking it |

## How time is counted

- Users join a session with `/start` or the **Join** button. Sitting in a VC without joining a session doesn't count.
- Every minute the bot checks each participant. If they're in a VC of the session's category (any study VC for a study session), they get credit for that minute.
- Leaving the VC pauses counting, and coming back resumes it. The count is accurate to within about 1 minute.
- If the scheduler misses some runs, at most 2 minutes are credited per check, so an outage can't hand out free hours.

The bot always appears **offline** in the member list. That's normal for this kind of bot: it only responds to commands and doesn't keep a live connection to Discord.

---

## Deployment guide

Before you start, install Node.js 22 or newer and git, and create free accounts at GitHub, Vercel, Turso and cron-job.org.

### 1. Create the Discord app
1. Go to <https://discord.com/developers/applications>, click **New Application** and give it a name.
2. On **General Information**, copy the **Application ID** and **Public Key**.
3. On **Bot**, click **Reset Token** and copy the token. Keep it secret.
4. On **Installation**, choose **Guild Install** only. Select the scopes `bot` and `applications.commands`, and the permissions **View Channels**, **Send Messages**, **Embed Links** and **Connect**. Open the install link and add the bot to your server.

**Connect is required.** Discord only tells the bot who is in a VC if the bot is allowed to connect to that VC. The bot never actually joins.

### 2. Create the database (Turso)
1. Sign up at <https://turso.tech> and create a database. Pick the region closest to you, for example Mumbai (`aws-ap-south-1`) if available.
2. Copy the **database URL** (`libsql://...`) and create a **token**.

### 3. Set up locally
```bash
cd study-bot
cp .env.example .env      # then fill in every value
npm install
npm run db:init           # creates the tables in Turso
npm run register          # registers the slash commands in your server
```
For `CRON_SECRET`, use any long random string, for example from <https://www.uuidgenerator.net>.

### 4. Deploy to Vercel
1. Push this folder to a **private** GitHub repository.
2. In Vercel, click **Add New → Project** and import the repository. You can keep all the default settings.
3. Before deploying, add every variable from `.env` under **Environment Variables**. You can skip `DISCORD_GUILD_ID`.
4. Deploy. Open `https://<your-project>.vercel.app/api/interactions`; you should see "Study bot is running".
5. **Optional, for faster replies:** go to Settings → Functions → Region and choose the region closest to your Turso database.

### 5. Connect Discord to Vercel
In the Discord Developer Portal, go to **General Information → Interactions Endpoint URL**, enter `https://<your-project>.vercel.app/api/interactions` and save. Discord sends a test request, and the save only succeeds if the bot answers correctly.

### 6. Start the once-a-minute check (cron-job.org)
1. Go to cron-job.org and click **Create cronjob**.
2. Set the URL to `https://<your-project>.vercel.app/api/tick` and the schedule to **every 1 minute**.
3. Under **Advanced → Headers**, add `Authorization` with the value `Bearer <your CRON_SECRET>`.
4. Save. In the job's history you should see successful results like `{"activeSessions":0,...}`.

### 7. Configure your server
In Discord:
1. Run `/set-vc` for each study VC and each chill VC.
2. Join a study VC and run `/start 5`.
3. After a minute or two, check `/stats category:Study period:Today`. After 5 minutes the end ping should arrive.

### 8. Backups (recommended)
In GitHub, go to **Settings → Secrets and variables → Actions** and add the secrets `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. The workflow in `.github/workflows/backup.yml` then saves a JSON copy of the database every week, and each copy is kept for 90 days. To make one now, go to **Actions → Weekly database backup → Run workflow**. Download a copy now and then and keep it somewhere safe.

---

## Updating the bot
- **Code changes:** `git push`, and Vercel redeploys automatically.
- **Changed commands** (in `src/commands/definitions.ts`): also run `npm run register`.
- **Tests:** `npm test` runs every feature against a local test database with a fake Discord API.

## Free-tier usage
For a server of about 1,000 members:

| Service | Expected use | What this bot uses |
|---|---|---|
| Vercel Hobby | About 45k scheduled calls per month plus your commands | Well within the free limits |
| Turso free | About 3 writes per participant per minute | About 20 people studying at once on average means about 2.6M writes per month, within the free write limit |
| cron-job.org | One job, every minute | Free |

Free plans can change. Check each service's pricing page once in a while. Everything here is standard (a SQLite database and a plain Node.js app), so any piece can be moved elsewhere.

## Project layout
```
api/interactions.ts   Discord sends commands and button clicks here
api/tick.ts           the once-a-minute job (counts time, ends sessions)
src/sessions.ts       core logic: crediting time, timer and summary messages
src/commands/         one file per command group
schema.sql            database tables
scripts/              db:init, register, backup, smoke test
```
