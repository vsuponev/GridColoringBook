# Type-check

**NEVER run `tsc` without `--noEmit`** (emitting `.js` shadows breaks Vite — see `docs/kb/GOTCHAS.md`).

Bun/bunx need `~/.bun/bin` on PATH — see `run-bun-commands.md`. Prefix shown inline below (PowerShell).

Frontend / shared (uses `tsconfig.json`):
```
$env:Path = "$env:USERPROFILE\.bun\bin;$env:Path"; bunx tsc --noEmit
```

Server (uses the server tsconfig with Bun types, no DOM lib):
```
$env:Path = "$env:USERPROFILE\.bun\bin;$env:Path"; bunx tsc -p tsconfig.server.json --noEmit
```

Run the matching one(s) for the files a task touched. A task that changes both client and server code runs both.
Expected: no output, exit 0.
