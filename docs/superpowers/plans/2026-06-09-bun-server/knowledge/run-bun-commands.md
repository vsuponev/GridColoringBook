# Running bun / bunx (Windows PATH gotcha — READ FIRST)

Bun 1.3.14 was installed via the official Windows installer to `%USERPROFILE%\.bun\bin`. The agent tool
shells (PowerShell **and** Git Bash) were started before that install, so they carry a STALE PATH and do NOT
find `bun`/`bunx` directly (`command not found` / "not recognized"). **Prepend the bin dir to PATH at the
start of every command that calls `bun` or `bunx`.**

PowerShell (preferred on this Windows box):
```
$env:Path = "$env:USERPROFILE\.bun\bin;$env:Path"; bun --version
```

Git Bash:
```
export PATH="$HOME/.bun/bin:$PATH"; bun --version
```

Examples (PowerShell):
```
$env:Path = "$env:USERPROFILE\.bun\bin;$env:Path"; bunx tsc --noEmit
$env:Path = "$env:USERPROFILE\.bun\bin;$env:Path"; bunx tsc -p tsconfig.server.json --noEmit
$env:Path = "$env:USERPROFILE\.bun\bin;$env:Path"; bun test server/db.test.ts
$env:Path = "$env:USERPROFILE\.bun\bin;$env:Path"; bun run test
```

Verified working: `bun 1.3.14`; `bunx tsc --noEmit` and `bunx tsc -p tsconfig.server.json --noEmit` both exit 0.
