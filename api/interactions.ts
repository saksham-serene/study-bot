import { config } from '../src/config';
import { route } from '../src/router';
import { InteractionType, ResponseType, reply, type Interaction } from '../src/types';
import { verifyDiscordRequest } from '../src/verify';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Discord sends every slash command and button click here. */
export async function POST(request: Request): Promise<Response> {
  const body = await request.text();
  const valid = verifyDiscordRequest(
    body,
    request.headers.get('x-signature-ed25519'),
    request.headers.get('x-signature-timestamp'),
    config.publicKey,
  );
  if (!valid) return new Response('Invalid request signature', { status: 401 });

  const interaction = JSON.parse(body) as Interaction;
  if (interaction.type === InteractionType.PING) return json({ type: ResponseType.PONG });

  try {
    return json(await route(interaction));
  } catch (err) {
    console.error('Interaction failed', interaction.data?.name ?? interaction.data?.custom_id, err);
    return json(reply('⚠️ Something went wrong. Please try again in a moment.'));
  }
}

export function GET(): Response {
  return new Response('Study bot is running. Discord interactions are sent here with POST.');
}
