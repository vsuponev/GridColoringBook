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

// 3. Ship the binary, then set the execute bit (scp does not preserve/set it,
//    so without this systemd fails with 203/EXEC "Permission denied").
console.log(`[3/6] Copying dist-server/gcb -> ${host}:${dir}/gcb ...`);
await $`scp dist-server/gcb ${host}:${dir}/gcb`;
await $`ssh ${host} chmod +x ${dir}/gcb`;

// 4. Ship the static frontend. Remove the remote dir first so a re-deploy
//    replaces it wholesale instead of nesting a dist/dist inside it.
console.log(`[4/6] Copying dist/ -> ${host}:${dir}/dist ...`);
await $`ssh ${host} rm -rf ${dir}/dist`;
await $`scp -r dist ${host}:${dir}/dist`;

// 5. Seed the remote .env ONLY on first install (never overwrite the pinned port/token).
console.log('[5/6] Checking remote .env ...');
const hasEnv = await $`ssh ${host} test -f ${dir}/.env`.nothrow();
if (hasEnv.exitCode === 0) {
  console.log('      remote .env present — leaving it untouched.');
} else {
  console.log(`      remote .env missing — copying local .env -> ${host}:${dir}/.env`);
  await $`scp .env ${host}:${dir}/.env`;
  // .env may hold GCB_AUTH_TOKEN — restrict to owner-only on the server.
  await $`ssh ${host} chmod 600 ${dir}/.env`;
}

// 6. Restart the systemd service.
console.log('[6/6] Restarting gcb service ...');
await $`ssh ${host} sudo systemctl restart gcb`;

console.log('Deploy complete.');
