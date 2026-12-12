// Creates the database tables (safe to run again; existing data is kept).
import { readFileSync } from 'node:fs';
import { db } from '../src/db.js';

const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
await db().executeMultiple(schema);
const tables = await db().execute(`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`);
console.log('Database ready. Tables:', tables.rows.map((r) => r.name).join(', '));
