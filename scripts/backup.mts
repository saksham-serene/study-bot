// Dumps every table to backups/backup-YYYY-MM-DD.json.
// Run by the weekly GitHub Action; you can also run it locally with `npm run backup`.
import { mkdirSync, writeFileSync } from 'node:fs';
import { db } from '../src/db.js';

const TABLES = ['vc_channels', 'sessions', 'session_participants', 'daily_stats', 'user_totals', 'tasks'];

const dump: Record<string, unknown[]> = {};
for (const table of TABLES) {
  const res = await db().execute(`SELECT * FROM ${table}`);
  dump[table] = res.rows.map((row) => Object.fromEntries(res.columns.map((c) => [c, row[c]])));
  console.log(`${table}: ${dump[table].length} rows`);
}

mkdirSync('backups', { recursive: true });
const file = `backups/backup-${new Date().toISOString().slice(0, 10)}.json`;
writeFileSync(file, JSON.stringify({ createdAt: new Date().toISOString(), tables: dump }));
console.log('Saved', file);
