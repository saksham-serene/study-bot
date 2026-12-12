import { createPublicKey, verify, type KeyObject } from 'node:crypto';

// DER header that turns a raw 32-byte Ed25519 key into an SPKI public key.
const SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
let cached: { hex: string; key: KeyObject } | undefined;

/** Checks the Ed25519 signature Discord attaches to every interaction request. */
export function verifyDiscordRequest(
  rawBody: string,
  signature: string | null,
  timestamp: string | null,
  publicKeyHex: string,
): boolean {
  if (!signature || !timestamp) return false;
  try {
    if (cached?.hex !== publicKeyHex) {
      const der = Buffer.concat([SPKI_PREFIX, Buffer.from(publicKeyHex, 'hex')]);
      cached = { hex: publicKeyHex, key: createPublicKey({ key: der, format: 'der', type: 'spki' }) };
    }
    return verify(null, Buffer.from(timestamp + rawBody), cached.key, Buffer.from(signature, 'hex'));
  } catch {
    return false;
  }
}
