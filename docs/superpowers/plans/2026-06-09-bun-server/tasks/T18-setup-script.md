# Task T18: .env setup script

## References
- Read: ../shared/architecture.md, ../shared/conventions.md, ../shared/interfaces.md
- Read: ../knowledge/typecheck.md (server type-check), ../knowledge/commit.md
- Spec: ../../../specs/2026-06-09-bun-server-backend-design.md §4 (Configuration & environment — the "Random enough" port paragraph)

## Dependencies
- Depends on: T01 (creates `tsconfig.server.json`, which `include`s `scripts/`, and adds the `setup` script to `package.json`). T18's type-check gate uses `tsconfig.server.json`.
- Depended on by: T21 (docs/README references `bun run setup` as the install step). No code task imports this script — it is a one-shot CLI entrypoint run via `bun run setup`.

## Scope
**Files:**
- Create: `scripts/setup.ts`

**BOUNDARY — you MUST NOT modify any files outside this list.**
Do NOT touch `package.json` (the `setup` script entry is added by T01), `tsconfig.server.json` (created by T01), `.env.example` (created by T01), `.gitignore` (already ignores `.env` — done in T01), `server/config.ts`, or any file under `src/`, `shared/`, `server/`. This task adds exactly one file. If `bunx tsc -p tsconfig.server.json --noEmit` fails *solely* because `tsconfig.server.json` does not exist yet (T01 not landed), that is acceptable; the authoritative gate is that the type-check passes once T01 is in place. Do NOT create `tsconfig.server.json` yourself.

## Positive Constraints (DO)
- Write a Bun script (`#!/usr/bin/env bun` shebang) runnable as `bun run setup` (alias for `bun scripts/setup.ts`, defined by T01).
- Read the existing `.env` (at the repo root, resolved relative to the current working directory as `'.env'`) if it exists; parse it into a key→raw-line map so existing keys are detected. If `.env` does not exist, treat it as empty.
- **Idempotency is the core requirement:** generate `GCB_PORT` ONLY if it is absent from the existing `.env`. If `GCB_PORT` is already present, keep its existing value verbatim and DO NOT regenerate it — re-running the script must never change an already-chosen port (this preserves bookmark/URL stability across reboots and re-installs, per spec §4).
- Generate the port as a random integer in the IANA dynamic range **49152–65535 inclusive**, using `crypto.getRandomValues(new Uint16Array(1))` mapped into the range. `Uint16Array` yields `[0, 65535]`; map it as `49152 + (raw % (65535 - 49152 + 1))` so the result is in `[49152, 65535]`.
- Support a `--token` flag (read from `Bun.argv`). When `--token` is passed, also generate `GCB_AUTH_TOKEN` ONLY if absent — use `crypto.randomUUID()`. When `--token` is NOT passed, do not add or touch `GCB_AUTH_TOKEN` at all.
- Write the merged result back to `.env` by appending only the newly-generated keys to the existing content (preserving every existing key/line verbatim), so the operation is idempotent and never clobbers existing keys.
- `console.log` the chosen port and the resulting local URL (`http://localhost:<port>`), and whether a token was generated, kept, or skipped — so the operator can see the outcome.
- Use Bun APIs only (`Bun.file`, `Bun.write`, `Bun.argv`, `crypto.*`) — no `node:fs`, no `dotenv`, no extra deps.

## Negative Constraints (DO NOT)
- DO NOT overwrite or rewrite existing `.env` keys. Appending new keys to existing content is the only mutation allowed; never re-serialize and drop comments or reorder existing lines.
- DO NOT regenerate `GCB_PORT` (or `GCB_AUTH_TOKEN`) when it already exists — re-running must be a no-op for keys already set.
- DO NOT use `Math.random()` for the port or token — use the Web Crypto API (`crypto.getRandomValues` / `crypto.randomUUID`) for an un-guessable value (spec §4).
- DO NOT generate `GCB_AUTH_TOKEN` unless `--token` was passed.
- DO NOT add `GCB_DB_PATH` / `GCB_STATIC_DIR` to `.env` — they have sensible defaults in `config.ts`; the setup script only mints the port (and optionally the token).
- DO NOT import from `server/config.ts` or any server module — this is a standalone installer script.
- DO NOT use `process.env` or `node:*`; use `Bun.*` and Web Crypto.
- DO NOT add a unit test for this script — it is a one-shot installer with side effects on the real `.env`; testing it would require mounting/clobbering the working tree. Verification is a type-check only (per the plan's pure-script rule).

## Implementation Steps

This task has no testable pure behavior to assert in a unit test (it is a one-shot CLI installer that mutates the real `.env`). Per the plan format for config/script-only tasks, the TDD test cycle is replaced by a `tsc --noEmit` verification step.

- [ ] **Step 1: Create `scripts/setup.ts`** with the FULL contents below. It parses the existing `.env`, mints `GCB_PORT` only if absent, optionally mints `GCB_AUTH_TOKEN` (when `--token` is passed) only if absent, appends only the new keys, and logs the outcome.

```ts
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
    console.log(`Wrote ${additions.length} new key(s) to ${ENV_PATH}.`);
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
```

  > Note on idempotency: re-running `bun run setup` after a port has been written never regenerates `GCB_PORT` — the existing-keys check short-circuits, the value is logged as `(existing)`, and nothing is rewritten. The same holds for `GCB_AUTH_TOKEN` under `--token`. This is the spec §4 "stable across reboots" guarantee, enforced in code.

  > Note on `buf[0]!`: the non-null assertion is needed because `Uint16Array` indexing types as `number | undefined` under `noUncheckedIndexedAccess`-aware tooling; `crypto.getRandomValues` always fills index 0, so the assertion is sound. (If the project tsconfig does not enable `noUncheckedIndexedAccess`, the `!` is harmless.)

- [ ] **Step 2: Type-check the script under the server tsconfig.** This is the verification gate (the task has no unit test).
  - Command: `bunx tsc -p tsconfig.server.json --noEmit`
  - Expected: no output, exit 0. (`tsconfig.server.json` `include`s `scripts/`, supplies `bun-types` for `Bun.file`/`Bun.write`/`Bun.argv`, and a no-DOM lib; `crypto` is available as a Bun/global type. The `await main()` top-level await is valid under the ESNext module target.)
  - If this fails ONLY because `tsconfig.server.json` does not exist yet (T01 not landed), that is acceptable — re-run after T01 lands; do NOT create the tsconfig here.

- [ ] **Step 3: Smoke-check idempotency manually (no test file, no commit of artifacts).** Run the script twice in a scratch directory to confirm it never clobbers an existing port, then discard the scratch `.env`. This is a manual sanity check; it produces no committed files.
  - Commands (Bash; the second run must NOT change the port):
    ```
    rm -f /tmp/gcb-setup-check/.env && mkdir -p /tmp/gcb-setup-check
    (cd /tmp/gcb-setup-check && bun /c/work/GridColoringBook/scripts/setup.ts)
    (cd /tmp/gcb-setup-check && bun /c/work/GridColoringBook/scripts/setup.ts)
    cat /tmp/gcb-setup-check/.env
    ```
  - Expected: the first run prints `Generated GCB_PORT=<N>` and writes one line `GCB_PORT=<N>`; the second run prints `GCB_PORT already set in .env — keeping it (re-run is a no-op).` and writes nothing new; `cat` shows exactly one `GCB_PORT=<N>` line with the SAME `<N>` both times.
  - Optional token check: `(cd /tmp/gcb-setup-check && bun /c/work/GridColoringBook/scripts/setup.ts --token)` then `cat /tmp/gcb-setup-check/.env` — expect a `GCB_AUTH_TOKEN=<uuid>` line appended once, the port unchanged. Re-running with `--token` adds nothing.
  - Clean up the scratch dir afterward: `rm -rf /tmp/gcb-setup-check`. (Do NOT touch the repo's own `.env` — it is gitignored and must not be created/committed by this task.)

- [ ] **Step 4: Commit ONLY this task's file.**
  - Commands:
    ```
    git add scripts/setup.ts
    git commit -m "feat(server): add .env setup script with random port

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
    ```
  - Do NOT use `git add -A` / `git add .` — there is unrelated in-flight work in the tree (KB `INDEX.md` files, `CLAUDE.md` edits). Commit on the `feat/bun-server` branch, never `master`. Confirm with `git status --short` that only `scripts/setup.ts` is staged.

## Acceptance Criteria
- [ ] `scripts/setup.ts` exists, is a standalone Bun script (`#!/usr/bin/env bun`), and imports nothing from `server/` or `src/` (no deps beyond Bun globals + Web Crypto).
- [ ] Running it generates `GCB_PORT` as a random integer in `[49152, 65535]` via `crypto.getRandomValues(new Uint16Array(1))`, and writes it to `.env` ONLY if `GCB_PORT` is absent.
- [ ] Re-running NEVER clobbers an existing `GCB_PORT` (idempotent): an already-set port is preserved verbatim and logged as kept; no rewrite occurs.
- [ ] With `--token`, it additionally generates `GCB_AUTH_TOKEN` via `crypto.randomUUID()` ONLY if absent; without `--token` it never touches `GCB_AUTH_TOKEN`.
- [ ] Existing `.env` content (lines/comments/other keys) is preserved verbatim; only newly-generated keys are appended.
- [ ] It `console.log`s the chosen port and the resulting `http://localhost:<port>` URL.
- [ ] Uses only `Bun.*` + Web Crypto; no `node:*`, no `process.env`, no `dotenv` or other deps added.
- [ ] `bunx tsc -p tsconfig.server.json --noEmit` passes (exit 0, no output) once T01 has landed.
- [ ] No files outside Scope (`scripts/setup.ts`) were created or modified; `git add -A` / `git add .` was NOT used; the commit is on `feat/bun-server`, not `master`; the co-author trailer is present.
- [ ] Matches shared/interfaces.md exactly (this task defines no cross-task code signatures — it is a CLI entrypoint; the constraint is satisfied by introducing none).
