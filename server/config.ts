export type AppConfig = {
  port: number; // 1..65535
  dbPath: string; // e.g. "./data/gcb.sqlite" or ":memory:"
  staticDir: string; // e.g. "./dist"
  authToken: string | null; // null => auth disabled
};

const DEFAULT_PORT = 47174;
const DEFAULT_DB_PATH = './data/gcb.sqlite';
const DEFAULT_STATIC_DIR = './dist';

const MIN_PORT = 1;
const MAX_PORT = 65535;

/**
 * Parse a port string into a validated integer in [MIN_PORT, MAX_PORT].
 * Rejects non-numeric, partially-numeric, non-integer, and out-of-range values.
 */
function parsePort(raw: string): number {
  // Require the entire trimmed string to be a base-10 integer (no decimals,
  // no trailing junk). Number() of "80abc" is NaN; Number() of "80.5" is 80.5.
  const trimmed = raw.trim();
  const value = Number(trimmed);
  if (trimmed === '' || !Number.isInteger(value)) {
    throw new Error(
      `Invalid GCB_PORT: ${JSON.stringify(raw)} is not an integer.`,
    );
  }
  if (value < MIN_PORT || value > MAX_PORT) {
    throw new Error(
      `Invalid GCB_PORT: ${value} is out of range (${MIN_PORT}..${MAX_PORT}).`,
    );
  }
  return value;
}

/**
 * Build an AppConfig from the given environment map.
 * Defaults to Bun.env so callers in production use `loadConfig()` with no args.
 */
export function loadConfig(env: Record<string, string | undefined> = Bun.env): AppConfig {
  const rawPort = env.GCB_PORT;
  const port = rawPort === undefined || rawPort.trim() === '' ? DEFAULT_PORT : parsePort(rawPort);

  const rawDbPath = env.GCB_DB_PATH;
  const dbPath = rawDbPath && rawDbPath.length > 0 ? rawDbPath : DEFAULT_DB_PATH;

  const rawStaticDir = env.GCB_STATIC_DIR;
  const staticDir = rawStaticDir && rawStaticDir.length > 0 ? rawStaticDir : DEFAULT_STATIC_DIR;

  const rawToken = env.GCB_AUTH_TOKEN?.trim();
  const authToken = rawToken && rawToken.length > 0 ? rawToken : null;

  return { port, dbPath, staticDir, authToken };
}
