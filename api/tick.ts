import { timingSafeEqual } from 'node:crypto';
import { config } from '../src/config';
import { runTick } from '../src/sessions';

function authorized(request: Request): boolean {
  const expected = Buffer.from(`Bearer ${config.cronSecret}`);
  const given = Buffer.from(request.headers.get('authorization') ?? '');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Called every minute by cron-job.org: counts VC time and ends finished sessions. */
async function handle(request: Request): Promise<Response> {
  if (!authorized(request)) return new Response('Unauthorized', { status: 401 });
  const result = await runTick();
  return new Response(JSON.stringify(result), { headers: { 'Content-Type': 'application/json' } });
}

export const GET = handle;
export const POST = handle;
