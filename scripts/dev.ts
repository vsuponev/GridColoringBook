/**
 * Dev orchestrator: runs the Vite frontend (:5173) and the Bun API server
 * (`bun --watch server/index.ts`, on $GCB_PORT) side by side, with shared
 * stdio. Ctrl-C (SIGINT) tears both down; if either child exits on its own,
 * the other is killed so no orphan process is left behind.
 *
 * Bun-only script (uses Bun.spawn / Bun.env). Launched by `bun run dev`.
 */

// The Bun API server's port — matches server/config.ts's loadConfig default
// and the Vite proxy fallback in vite.config.ts, so dev stays in lockstep.
const apiPort = Bun.env.GCB_PORT ?? '47174';

/** Kill a child process if it is still running. */
function stop(child: { kill: () => void }): void {
  child.kill();
}

const frontend = Bun.spawn(['bunx', 'vite'], {
  stdio: ['inherit', 'inherit', 'inherit'],
  onExit() {
    stop(api);
    process.exit(0);
  },
});

const api = Bun.spawn(['bun', '--watch', 'server/index.ts'], {
  stdio: ['inherit', 'inherit', 'inherit'],
  onExit() {
    stop(frontend);
    process.exit(0);
  },
});

process.on('SIGINT', () => {
  stop(frontend);
  stop(api);
  process.exit(0);
});

console.log(`Frontend (Vite):  http://localhost:5173`);
console.log(`API (Bun server): http://localhost:${apiPort}`);
