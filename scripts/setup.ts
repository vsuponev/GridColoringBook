#!/usr/bin/env bun
/**
 * One-shot installer: generate a `.env` for the Grid Coloring Book server.
 *
 * - Mints a random high port (IANA dynamic range 49152-65535) into GCB_PORT,
 *   but ONLY if GCB_PORT is not already present in `.env`. Re-running never
 *   clobbers an existing port, so the URL stays stable across reboots/reinstalls.
 * - With `--token`, also mints a GCB_AUTH_TOKEN (UUID) if absent.
 * - Appends only the newly-generated keys; existing lines/comments are preserved verbatim.
 *
 * Usage:
 *   bun run setup            # generate GCB_PORT only (if absent)
 *   bun run setup --token    # also generate GCB_AUTH_TOKEN (if absent)
 */

import { chmodSync } from 'node:fs';

const ENV_PATH = '.env';

const PORT_MIN = 49152; // IANA dynamic/private range start
const PORT_MAX = 65535; // 16-bit max

/** Random integer in [PORT_MIN, PORT_MAX] via Web Crypto (un-guessable). */
function randomPort(): number {
  const buf = new Uint16Array(1);
  crypto.getRandomValues(buf);
  const span = PORT_MAX - PORT_MIN + 1;
  return PORT_MIN + (buf[0]! % span);
}

/**
 * Parse a `.env` text body into the set of keys it already defines.
 * Only `KEY=...` lines count; blank lines and `#` comments are ignored.
 */
function parseExistingKeys(text: string): Set<string> {
  const keys = new Set<string>();
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    keys.add(trimmed.slice(0, eq).trim());
  }
  return keys;
}

async function main(): Promise<void> {
  const wantToken = Bun.argv.includes('--token');

  const envFile = Bun.file(ENV_PATH);
  const existingText = (await envFile.exists()) ? await envFile.text() : '';
  const existingKeys = parseExistingKeys(existingText);

  const additions: string[] = [];

  // --- GCB_PORT (idempotent) ---
  let port: string;
  if (existingKeys.has('GCB_PORT')) {
    port = '(existing)';
    console.log('GCB_PORT already set in .env — keeping it (re-run is a no-op).');
  } else {
    const chosen = randomPort();
    port = String(chosen);
    additions.push(`GCB_PORT=${chosen}`);
    console.log(`Generated GCB_PORT=${chosen}`);
  }

  // --- GCB_AUTH_TOKEN (optional, idempotent) ---
  if (wantToken) {
    if (existingKeys.has('GCB_AUTH_TOKEN')) {
      console.log('GCB_AUTH_TOKEN already set in .env — keeping it.');
    } else {
      const token = crypto.randomUUID();
      additions.push(`GCB_AUTH_TOKEN=${token}`);
      console.log('Generated GCB_AUTH_TOKEN (a fresh UUID).');
    }
  }

  if (additions.length > 0) {
    // Preserve every existing line verbatim; append only the new keys.
    const needsNewline = existingText.length > 0 && !existingText.endsWith('\n');
    const block = (needsNewline ? '\n' : '') + additions.join('\n') + '\n';
    await Bun.write(ENV_PATH, existingText + block);
    // The .env may hold GCB_AUTH_TOKEN (a shared secret) — restrict to owner-only.
    // No-op on filesystems without POSIX modes (e.g. Windows dev boxes); the mode
    // that matters is on the Linux server. Best-effort: never fail setup over this.
    try {
      chmodSync(ENV_PATH, 0o600);
    } catch {
      /* platform without POSIX permissions — ignore */
    }
    console.log(`Wrote ${additions.length} new key(s) to ${ENV_PATH} (mode 600).`);
  } else {
    console.log(`${ENV_PATH} already complete — nothing to write.`);
  }

  if (port === '(existing)') {
    console.log('Server URL uses the port already in .env (http://localhost:<GCB_PORT>).');
  } else {
    console.log(`Server URL: http://localhost:${port}`);
  }
}

await main();
