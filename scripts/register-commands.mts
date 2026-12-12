// Registers the slash commands with Discord. Run again whenever commands change.
// With DISCORD_GUILD_ID set, commands appear in that server instantly;
// without it they are registered globally (can take up to an hour to show).
import { commands } from '../src/commands/definitions.js';

const appId = process.env.DISCORD_APP_ID;
const token = process.env.DISCORD_BOT_TOKEN;
const guildId = process.env.DISCORD_GUILD_ID;
if (!appId || !token) throw new Error('Set DISCORD_APP_ID and DISCORD_BOT_TOKEN in .env first.');

const url = guildId
  ? `https://discord.com/api/v10/applications/${appId}/guilds/${guildId}/commands`
  : `https://discord.com/api/v10/applications/${appId}/commands`;

const res = await fetch(url, {
  method: 'PUT',
  headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(commands),
});
if (!res.ok) {
  console.error(`Failed (${res.status}):`, await res.text());
  process.exit(1);
}
const registered = (await res.json()) as { name: string }[];
console.log(`Registered ${registered.length} commands${guildId ? ` in server ${guildId}` : ' globally'}:`,
  registered.map((c) => '/' + c.name).join(', '));
