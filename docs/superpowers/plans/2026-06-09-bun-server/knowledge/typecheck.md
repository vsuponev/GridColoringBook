# Type-check

**NEVER run `tsc` without `--noEmit`** (emitting `.js` shadows breaks Vite — see `docs/kb/GOTCHAS.md`).

Frontend / shared (uses `tsconfig.json`):
```
bunx tsc --noEmit
```

Server (uses the server tsconfig with Bun types, no DOM lib):
```
bunx tsc -p tsconfig.server.json --noEmit
```

Run the matching one(s) for the files a task touched. A task that changes both client and server code runs both.
Expected: no output, exit 0.
