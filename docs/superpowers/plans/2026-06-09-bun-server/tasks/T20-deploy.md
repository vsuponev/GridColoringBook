# Task T20: Deploy script + systemd unit

## References
- Read: ../shared/architecture.md, ../shared/conventions.md, ../shared/interfaces.md
- Read: ../knowledge/typecheck.md, ../knowledge/commit.md
- Spec: ../../../specs/2026-06-09-bun-server-backend-design.md §11 (Deployment)

## Dependencies
- Depends on:
  - T12 (`server/index.ts` — the composition-root entrypoint that `bun run compile` cross-compiles into `dist-server/gcb`; the deploy script ships that binary)
  - (transitively) T01 (`package.json` defines the `build` and `compile` scripts the deploy script invokes, and `tsconfig.server.json` includes `scripts/` so `scripts/deploy.ts` type-checks under the Bun config)
- Depended on by: none

## Scope
**Files:**
- Create: `scripts/deploy.ts`
- Create: `gcb.service`
- Modify: `docs/kb/BUILD.md`

**BOUNDARY — you MUST NOT modify any files outside this list.** In particular do NOT touch `package.json`,
`tsconfig.server.json`, `server/index.ts`, any other file under `server/`, `scripts/setup.ts`,
`scripts/dev.ts`, `.env.example`, the in-flight `INDEX.md` / `CLAUDE.md` / `docs/kb/` changes other than
`docs/kb/BUILD.md`, or anything else. This task owns exactly the three files listed above.

## Positive Constraints (DO)
- DO write `scripts/deploy.ts` as a Bun script using `Bun.$` (the shell API) for `build`, `compile`, `scp`,
  `ssh`, and the remote `systemctl restart`. It runs under Bun (it is included by `tsconfig.server.json`),
  never bundled.
- DO make the SSH host and remote directory configurable via env with the EXACT names and defaults:
  `GCB_DEPLOY_HOST` (default `pi@raspberrypi.local`) and `GCB_DEPLOY_DIR` (default `/opt/gcb`). Read them via
  `Bun.env`.
- DO perform the deploy in this order: (1) `bun run build` (frontend → `dist/`), (2) `bun run compile`
  (server → `dist-server/gcb`), (3) `scp dist-server/gcb` to `<host>:<dir>/gcb`, (4) `scp -r dist/` to
  `<host>:<dir>/dist`, (5) copy `.env` to the remote ONLY if the remote lacks one (probe with
  `ssh <host> test -f <dir>/.env`), (6) `ssh <host> sudo systemctl restart gcb`.
- DO echo human-readable progress before each phase (`console.log`) so the operator can follow the deploy.
- DO use relative imports if any are needed (there are none here — the script is self-contained).
- DO write `gcb.service` as a committed systemd unit with the EXACT directives from the design §11 /
  task guidance (see Step). It is installed once on the Pi to `/etc/systemd/system/gcb.service`.
- DO append a new "Bun server deployment" section to `docs/kb/BUILD.md` documenting build+compile, first-time
  install, the update flow, and backup.

## Negative Constraints (DO NOT)
- DO NOT regenerate or overwrite the remote `.env`: it is copied ONLY on first install (when the remote
  `test -f` probe shows it is absent). The install's pinned `GCB_PORT` / `GCB_AUTH_TOKEN` must survive every
  redeploy (design §4: the port is "stable across reboots").
- DO NOT hardcode the host or dir — they come from `GCB_DEPLOY_HOST` / `GCB_DEPLOY_DIR` with the defaults
  above.
- DO NOT add an HTTP framework, `dotenv`, `concurrently`, or any deploy library — `Bun.$` is the whole
  toolchain.
- DO NOT embed `dist/` into the binary; the design ships it beside `gcb` for independent update cadence.
- DO NOT change `package.json` scripts; the `deploy` script entry (`bun scripts/deploy.ts`) was added by T01.
- DO NOT use `git add -A` / `git add .` — stage only this task's three files by explicit path.

## Implementation Steps

This task has no runtime unit behavior to assert (it is a deploy script, a static systemd unit, and docs).
Per the plan format, the TDD test cycle is replaced by a `tsc --noEmit` verification step under the server
tsconfig (which includes `scripts/`).

- [ ] **Step 1: Create `gcb.service`.** Write this file EXACTLY. It is the systemd unit installed once on the
  Pi. `WorkingDirectory=/opt/gcb` makes the default `GCB_DB_PATH=./data/gcb.sqlite` resolve to
  `/opt/gcb/data/gcb.sqlite`; `EnvironmentFile=/opt/gcb/.env` supplies the pinned port/token;
  `Restart=on-failure` recovers from crashes; the `network-online.target` ordering makes the LAN bind reliable
  at boot; running as `pi` matches the deploy SSH user.

  ```ini
  [Unit]
  Description=Grid Coloring Book server
  After=network-online.target
  Wants=network-online.target

  [Service]
  Type=simple
  User=pi
  WorkingDirectory=/opt/gcb
  EnvironmentFile=/opt/gcb/.env
  ExecStart=/opt/gcb/gcb
  Restart=on-failure
  RestartSec=2

  [Install]
  WantedBy=multi-user.target
  ```

- [ ] **Step 2: Create `scripts/deploy.ts`.** Write this file EXACTLY. It uses `Bun.$` for every shell step,
  reads `GCB_DEPLOY_HOST` / `GCB_DEPLOY_DIR` from `Bun.env`, builds + cross-compiles locally, ships the binary
  and `dist/`, conditionally seeds the remote `.env`, and restarts the service.

  ```typescript
  #!/usr/bin/env bun
  // Deploy Grid Coloring Book to the Raspberry Pi over SSH.
  //   bun run deploy
  // Configurable via env:
  //   GCB_DEPLOY_HOST  SSH target           (default: pi@raspberrypi.local)
  //   GCB_DEPLOY_DIR   remote install dir   (default: /opt/gcb)
  import { $ } from 'bun';

  const host = Bun.env.GCB_DEPLOY_HOST ?? 'pi@raspberrypi.local';
  const dir = Bun.env.GCB_DEPLOY_DIR ?? '/opt/gcb';

  console.log(`Deploying to ${host}:${dir}`);

  // 1. Build the frontend (-> dist/).
  console.log('[1/6] Building frontend (bun run build)...');
  await $`bun run build`;

  // 2. Cross-compile the server binary (-> dist-server/gcb).
  console.log('[2/6] Compiling server binary (bun run compile)...');
  await $`bun run compile`;

  // 3. Ship the binary.
  console.log(`[3/6] Copying dist-server/gcb -> ${host}:${dir}/gcb ...`);
  await $`scp dist-server/gcb ${host}:${dir}/gcb`;

  // 4. Ship the static frontend (recursive).
  console.log(`[4/6] Copying dist/ -> ${host}:${dir}/dist ...`);
  await $`scp -r dist ${host}:${dir}/dist`;

  // 5. Seed the remote .env ONLY on first install (never overwrite the pinned port/token).
  console.log('[5/6] Checking remote .env ...');
  const hasEnv = await $`ssh ${host} test -f ${dir}/.env`.nothrow();
  if (hasEnv.exitCode === 0) {
    console.log('      remote .env present — leaving it untouched.');
  } else {
    console.log(`      remote .env missing — copying local .env -> ${host}:${dir}/.env`);
    await $`scp .env ${host}:${dir}/.env`;
  }

  // 6. Restart the systemd service.
  console.log('[6/6] Restarting gcb service ...');
  await $`ssh ${host} sudo systemctl restart gcb`;

  console.log('Deploy complete.');
  ```

  > Note on `Bun.$`: `$`...`` runs the command and throws on a non-zero exit (so a failed `build`, `compile`,
  > `scp`, or `restart` aborts the deploy). The `.env` probe uses `.nothrow()` so a missing file (`test -f`
  > exit 1) is a normal branch, not a thrown error — we then `scp` the local `.env`. Interpolated values
  > (`${host}`, `${dir}`) are passed as shell-escaped arguments by `Bun.$`, so spaces/metacharacters are safe.

- [ ] **Step 3: Append the "Bun server deployment" section to `docs/kb/BUILD.md`.** The current file ends with
  the `## Build output & deployment` block (last line: the `start.bat` sentence). Use this exact Edit to add
  the new section AFTER that block.

  Find (the final paragraph of the existing file):
  ```
  `vite build` produces a static SPA in `dist/`, servable by any static host. The
  intended target is a Raspberry Pi reachable over the home LAN; `npm run preview` binds
  all interfaces and prints the LAN URL. `start.bat` is a Windows convenience launcher
  that builds then runs the LAN preview (and warns about the Windows firewall prompt on
  first run).
  ```
  Replace with:
  ```
  `vite build` produces a static SPA in `dist/`, servable by any static host. The
  intended target is a Raspberry Pi reachable over the home LAN; `npm run preview` binds
  all interfaces and prints the LAN URL. `start.bat` is a Windows convenience launcher
  that builds then runs the LAN preview (and warns about the Windows firewall prompt on
  first run).

  ## Bun server deployment

  Production runs one Bun process that serves both `/api/*` (SQLite-backed CRUD) and the
  static `dist/` (SPA fallback) on `0.0.0.0:$GCB_PORT`. It ships as a single cross-compiled
  binary (`dist-server/gcb`) plus the `dist/` folder beside it, run under systemd on a
  Raspberry Pi 4 (`aarch64`). Bun has **no 32-bit ARM build** — the host must be `aarch64`.

  ### Build + compile (on the dev box)
  ```
  bun run build      # tsc --noEmit && vite build → dist/
  bun run compile    # bun build server/index.ts --compile --target=bun-linux-arm64 → dist-server/gcb
  ```
  `bun run deploy` runs both of these for you before shipping; run them by hand only to
  test the artifacts locally.

  ### First-time install (once, on the Pi)
  Deploy host/dir are configurable via `GCB_DEPLOY_HOST` (default `pi@raspberrypi.local`)
  and `GCB_DEPLOY_DIR` (default `/opt/gcb`).
  ```
  # on the Pi:
  sudo mkdir -p /opt/gcb && sudo chown pi:pi /opt/gcb

  # on the dev box — produce a pinned .env (random high port, optional token):
  bun run setup           # writes ./.env  (see scripts/setup.ts / .env.example)

  # ship everything (the deploy script copies the local .env only because the Pi has none yet):
  bun run deploy

  # on the Pi — install and enable the unit so it survives reboots:
  sudo cp /opt/gcb/dist/../gcb.service /etc/systemd/system/gcb.service   # or scp gcb.service first
  sudo systemctl daemon-reload
  sudo systemctl enable --now gcb
  systemctl status gcb
  ```
  `gcb.service` sets `WorkingDirectory=/opt/gcb`, so the default `GCB_DB_PATH=./data/gcb.sqlite`
  resolves to `/opt/gcb/data/gcb.sqlite`; `EnvironmentFile=/opt/gcb/.env` supplies the pinned
  port/token; it runs as `pi` and restarts on failure.

  ### Updates
  ```
  bun run deploy     # build + compile + scp gcb + scp -r dist + (skip .env) + systemctl restart gcb
  ```
  - **Frontend-only change:** the binary is unchanged; resyncing `dist/` is enough (the server
    serves it live from disk via `Bun.file`, so a restart is optional). A quick path:
    `rsync -a dist/ pi@raspberrypi.local:/opt/gcb/dist/`.
  - **Server change:** recompile, `scp` the new `gcb` binary, and `systemctl restart gcb`.
    `bun run deploy` does all of this.
  - The deploy script copies the local `.env` **only when the Pi has none** — an update never
    overwrites the install's pinned port/token.

  ### Backup
  The entire data set is one SQLite file. WAL checkpoints on a clean shutdown, so a copy is a
  complete, consistent backup:
  ```
  scp pi@raspberrypi.local:/opt/gcb/data/gcb.sqlite ./gcb-backup.sqlite
  ```
  ```

- [ ] **Step 4: Type-check the server project (includes `scripts/`).** This is the verification step in lieu
  of a unit test. Command (from `../knowledge/typecheck.md`):
  ```
  bunx tsc -p tsconfig.server.json --noEmit
  ```
  Expected: no output, exit 0. (`tsconfig.server.json` includes `scripts/` with `bun-types`, so `Bun.env` and
  the `bun` `$` import resolve. `gcb.service` and `docs/kb/BUILD.md` are not TypeScript and are not type-checked.)

  > If `tsc` complains that `import { $ } from 'bun'` or `Bun.env` is unknown, STOP and report it as an
  > inconsistency — `bun-types` (added by T01) provides both; do NOT add a workaround or `// @ts-expect-error`.

- [ ] **Step 5: Commit ONLY this task's files.** Stage by explicit path; never `git add -A`.
  ```
  git add scripts/deploy.ts gcb.service docs/kb/BUILD.md
  git commit -m "chore(deploy): Bun SSH deploy script, systemd unit, and BUILD docs

  Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
  ```
  - Work happens on `feat/bun-server`; never commit to `master`.
  - Confirm no unrelated files were staged:
  ```
  git status --short
  ```
  Expected: the commit includes exactly `scripts/deploy.ts`, `gcb.service`, and `docs/kb/BUILD.md` — nothing
  else (the in-flight `INDEX.md` / `CLAUDE.md` / other `docs/kb/` changes stay untouched).

## Acceptance Criteria
- [ ] `scripts/deploy.ts` uses `Bun.$` and reads `GCB_DEPLOY_HOST` (default `pi@raspberrypi.local`) and
  `GCB_DEPLOY_DIR` (default `/opt/gcb`) from `Bun.env`.
- [ ] The deploy order is: `bun run build` → `bun run compile` → `scp dist-server/gcb` → `scp -r dist` →
  conditional `.env` copy (gated on `ssh <host> test -f <dir>/.env`, copied only when absent) →
  `ssh <host> sudo systemctl restart gcb`, with `console.log` progress before each phase.
- [ ] An existing remote `.env` is never overwritten (the `test -f` branch leaves it untouched).
- [ ] `gcb.service` has `[Unit] After=network-online.target` + `Wants=network-online.target`; `[Service]`
  `WorkingDirectory=/opt/gcb`, `EnvironmentFile=/opt/gcb/.env`, `ExecStart=/opt/gcb/gcb`, `Restart=on-failure`,
  `User=pi`; `[Install] WantedBy=multi-user.target`.
- [ ] `docs/kb/BUILD.md` gains a "Bun server deployment" section documenting build+compile, first-time install
  (mkdir `/opt/gcb`, copy files, `.env` placement, install `gcb.service` to `/etc/systemd/system`,
  `systemctl enable --now gcb`), the update flow (frontend = resync `dist/`; server = recompile + scp +
  restart), and backup (scp the sqlite file). The rest of `BUILD.md` is unchanged.
- [ ] `bunx tsc -p tsconfig.server.json --noEmit` passes (no output, exit 0).
- [ ] The commit stages ONLY this task's three files (no files outside Scope modified); `git add -A` /
  `git add .` was NOT used; the commit is on `feat/bun-server`, not `master`; the co-author trailer is present.
- [ ] Matches shared/interfaces.md exactly (this task defines no cross-task code signatures — it consumes the
  T12 entrypoint via the `compile` script and introduces no new interface).
