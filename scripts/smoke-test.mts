// End-to-end test against a local SQLite file with a fake Discord API.
// Run with `npm test`. Doesn't touch Turso or Discord.
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';

rmSync('test.db', { force: true });
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const rawPublicKey = publicKey.export({ format: 'der', type: 'spki' }).subarray(12).toString('hex');

Object.assign(process.env, {
  TURSO_DATABASE_URL: 'file:test.db', DISCORD_APP_ID: 'app', DISCORD_BOT_TOKEN: 'token',
  DISCORD_PUBLIC_KEY: rawPublicKey, CRON_SECRET: 'secret', TIMEZONE: 'Asia/Kolkata',
});

// ---- fake Discord API ----
const voice = new Map<string, string>(); // userId -> channelId
const posted: any[] = [];
globalThis.fetch = (async (url: string, init?: RequestInit) => {
  const m = String(url).match(/voice-states\/(\w+)$/);
  if (m) {
    const ch = voice.get(m[1]);
    return ch ? Response.json({ channel_id: ch, self_deaf: false }) : new Response('{"code":10065}', { status: 404 });
  }
  if (String(url).endsWith('/messages')) { posted.push(JSON.parse(String(init?.body))); return Response.json({ id: 'm1' }); }
  throw new Error('Unexpected fetch ' + url);
}) as typeof fetch;

const { db } = await import('../src/db.js');
const { route } = await import('../src/router.js');
const { runTick } = await import('../src/sessions.js');
const { POST: interactionsPOST } = await import('../api/interactions.js');
const { GET: tickGET } = await import('../api/tick.js');
await db().executeMultiple(readFileSync('schema.sql', 'utf8'));

const G = 'guild1';
const cmd = (user: string, name: string, options: Record<string, unknown> = {}, perms = '0') => route({
  type: 2, id: 'i', token: 't', guild_id: G, channel_id: 'text1',
  member: { user: { id: user, username: user }, permissions: perms },
  data: { name, options: Object.entries(options).map(([n, value]) => ({ name: n, type: 3, value: value as any })) },
});
const click = (user: string, custom_id: string) => route({
  type: 3, id: 'i', token: 't', guild_id: G, channel_id: 'text1',
  member: { user: { id: user, username: user }, permissions: '0' }, data: { custom_id },
});
const text = (r: any) => r.data?.content ?? JSON.stringify(r.data?.embeds);
let step = 0;
const ok = (msg: string) => console.log(`✔ ${++step}. ${msg}`);

// ---- signature check ----
const body = JSON.stringify({ type: 1 });
const ts = '12345';
const sig = sign(null, Buffer.from(ts + body), privateKey).toString('hex');
const pong = await interactionsPOST(new Request('http://x', { method: 'POST', body, headers: { 'x-signature-ed25519': sig, 'x-signature-timestamp': ts } }));
assert.equal(pong.status, 200); assert.deepEqual(await pong.json(), { type: 1 });
const bad = await interactionsPOST(new Request('http://x', { method: 'POST', body, headers: { 'x-signature-ed25519': '00'.repeat(64), 'x-signature-timestamp': ts } }));
assert.equal(bad.status, 401);
ok('Signature verification accepts real Discord pings and rejects forged ones');

assert.equal((await tickGET(new Request('http://x'))).status, 401);
assert.equal((await tickGET(new Request('http://x', { headers: { authorization: 'Bearer secret' } }))).status, 200);
ok('/api/tick requires the secret');

// ---- admin ----
assert.match(text(await cmd('alice', 'set-vc', { channel: 'vcStudy', type: 'study' })), /Manage Server/);
assert.match(text(await cmd('admin', 'set-vc', { channel: 'vcStudy', type: 'study' }, String(1 << 5))), /now a \*\*study\*\*/);
await cmd('admin', 'set-vc', { channel: 'vcChill', type: 'chill' }, String(1 << 3));
ok('/set-vc only works for admins');

// ---- sessions ----
assert.match(text(await cmd('alice', 'start', { minutes: 25 })), /Join a study or chill VC/);
voice.set('alice', 'vcStudy');
const started = await cmd('alice', 'start', { minutes: 25 });
assert.match(text(started), /Study\*? \*\*session\*\* started by <@alice>/);
const sessionId = Number((started.data as any).components[0].components[0].custom_id.split(':')[1]);
assert.match(text(await cmd('alice', 'start', { minutes: 25 })), /already in a session/);
ok('/start requires being in a tracked VC and allows one session at a time');

assert.match(text(await click('bob', `join:${sessionId}`)), /Join a study VC first/);
voice.set('bob', 'vcChill');
assert.match(text(await click('bob', `join:${sessionId}`)), /Join a study VC first/);
voice.set('bob', 'vcStudy');
const joined = await click('bob', `join:${sessionId}`);
assert.equal(joined.type, 7); assert.match(text(joined), /Joined \(2\)/);
voice.set('carol', 'vcStudy');
await click('carol', `join:${sessionId}`);
ok('Join button checks the user is in a VC of the right category');

// Simulate the minutes passing by moving everyone's clock back, then running ticks.
const s0 = Date.now();
async function shiftBack(ms: number) {
  await db().batch([
    { sql: 'UPDATE sessions SET started_at = started_at - ?, ends_at = ends_at - ?', args: [ms, ms] },
    { sql: 'UPDATE session_participants SET joined_at = joined_at - ?, last_counted_at = last_counted_at - ?', args: [ms, ms] },
  ], 'write');
}
await shiftBack(60_000);
let r = await runTick(s0);
assert.equal(r.checked, 3);
assert.equal((await runTick(s0)).checked, 0); // a duplicate call right after counts nothing
ok('Tick credits each participant once; duplicate scheduler calls are ignored');

voice.delete('carol'); // carol leaves the VC but not the session
await shiftBack(60_000);
await runTick(s0);
const secs = async (u: string) => Number((await db().execute({ sql: 'SELECT seconds FROM session_participants WHERE user_id = ?', args: [u] })).rows[0].seconds);
assert.equal(await secs('alice'), 120);
assert.equal(await secs('carol'), 60);
ok('Only time actually spent in the VC is counted (carol: 1 min of 2)');

assert.match(text(await cmd('bob', 'end')), /You left the session/);
assert.equal(await secs('bob'), 120);
ok('/end by a participant leaves the session and keeps their time');

// Let the session run out and the tick end it.
await shiftBack(25 * 60_000);
r = await runTick(s0);
assert.equal(r.finished, 1);
const summary = posted.at(-1);
assert.match(summary.content, /Session over!/);
assert.deepEqual(summary.allowed_mentions.users, ['alice']); // carol isn't in VC, bob left
assert.match(summary.content, /<@bob> — \*\*2m\*\* \(left early\)/);
assert.match(text(await click('dave', `join:${sessionId}`)), /already ended/);
ok('Session ends on time, pings only people still in the VC, and lists everyone\'s time');

// Starter ends a new session early via the button.
const s2 = await cmd('alice', 'start', { minutes: 30 });
const id2 = Number((s2.data as any).components[0].components[0].custom_id.split(':')[1]);
const endBtn = await click('alice', `end:${id2}`);
assert.equal(endBtn.type, 7); assert.match(text(endBtn), /ended/);
assert.match(posted.at(-1).content, /ended early/);
ok('Starter can end a session early with the button');

// ---- stats ----
const lb = await cmd('bob', 'leaderboard', { category: 'study', period: 'daily' });
const desc = (lb.data as any).embeds[0].description as string;
assert.match(desc, /🥇 <@alice> — 4m/);
assert.match((lb.data as any).embeds[0].footer.text, /Your rank: #2 of 3/);
for (const period of ['monthly', 'alltime']) {
  const e = (await cmd('bob', 'leaderboard', { category: 'study', period })).data as any;
  assert.match(e.embeds[0].description, /🥇 <@alice> — 4m/);
}
assert.match(text(await cmd('bob', 'leaderboard', { category: 'chill', period: 'alltime' })), /Nobody has logged time/);
const st = (await cmd('bob', 'stats', { category: 'study', period: 'monthly', user: 'carol' })).data as any;
assert.equal(st.embeds[0].fields[0].value, '1m');
assert.equal(st.embeds[0].fields[2].value, '1');
ok('/leaderboard and /stats for daily, monthly and all time');

// ---- todo ----
assert.match(text(await cmd('alice', 'todo')), /empty/);
await cmd('alice', 'add-task', { task: 'Physics ch 3' });
await cmd('alice', 'add-task', { task: '  Maths   PYQs ' });
assert.match(text(await cmd('alice', 'done', { number: 1 })), /1\. ✅ ~~Physics ch 3~~\n2\. ⬜ Maths PYQs/);
assert.match(text(await cmd('alice', 'done', { number: 5 })), /no task #5/);
assert.match(text(await cmd('alice', 'done', { number: 2 })), /Everything done/);
assert.match(text(await cmd('alice', 'clear-done')), /Cleared 2/);
assert.match(text(await cmd('bob', 'todo')), /empty/);
const shared = await cmd('alice', 'todo', { share: true });
assert.equal((shared.data as any).flags, undefined);
ok('/todo, /add-task, /done, /remove-task, /clear-done');

console.log('\nAll checks passed.');
db().close();
