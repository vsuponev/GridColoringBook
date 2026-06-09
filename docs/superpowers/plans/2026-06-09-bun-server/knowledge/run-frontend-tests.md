# Run frontend / model tests (Vitest)

All frontend + pure-model tests run under Vitest (Node environment, jsdom not used).

Bun/bunx need `~/.bun/bin` on PATH — see `run-bun-commands.md`. Prefix shown inline (PowerShell).

All:
```
$env:Path = "$env:USERPROFILE\.bun\bin;$env:Path"; bun run test
```

A single file:
```
$env:Path = "$env:USERPROFILE\.bun\bin;$env:Path"; bunx vitest run src/api/client.test.ts
```

A single test by name:
```
$env:Path = "$env:USERPROFILE\.bun\bin;$env:Path"; bunx vitest run src/api/client.test.ts -t "should throw ApiError when the server returns 500"
```

Expected: Vitest summary with all tests passing (exit 0). Do NOT use `bun test` for these — Vitest config
(aliases, setup polyfill) is required and `bun test` would not apply it.
