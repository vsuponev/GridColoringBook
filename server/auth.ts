import { timingSafeEqual } from 'node:crypto';
import type { AppConfig } from './config';

const UNAUTHORIZED_BODY = JSON.stringify({ error: 'unauthorized' });

function unauthorized(): Response {
  return new Response(UNAUTHORIZED_BODY, {
    status: 401,
    headers: { 'content-type': 'application/json' },
  });
}

/**
 * Optional bearer guard. If `config.authToken` is null, auth is disabled and this returns null.
 * Otherwise the request must carry `Authorization: Bearer <token>` matching `config.authToken`,
 * compared in constant time. Returns a 401 Response on any mismatch/absence, or null when allowed.
 */
export function checkAuth(req: Request, config: AppConfig): Response | null {
  if (config.authToken === null) return null;

  const header = req.headers.get('authorization');
  if (header === null) return unauthorized();

  const prefix = 'Bearer ';
  if (!header.startsWith(prefix)) return unauthorized();
  const presented = header.slice(prefix.length);

  const expectedBuf = Buffer.from(config.authToken);
  const presentedBuf = Buffer.from(presented);

  // timingSafeEqual throws on unequal lengths; reject length mismatch before comparing.
  if (presentedBuf.length !== expectedBuf.length) return unauthorized();
  if (!timingSafeEqual(presentedBuf, expectedBuf)) return unauthorized();

  return null;
}
