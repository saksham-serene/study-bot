import { createClient, type Client } from '@libsql/client';
import { config } from './config';

let client: Client | undefined;

export function db(): Client {
  client ??= createClient({ url: config.dbUrl, authToken: config.dbToken });
  return client;
}
