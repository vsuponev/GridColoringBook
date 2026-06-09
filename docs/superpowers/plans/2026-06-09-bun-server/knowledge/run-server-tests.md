# Run server tests (bun test)

Server tests import `bun:sqlite` / `Bun.*`, so they MUST run under the Bun test runner, not Vitest.

All server tests:
```
bun test server
```

A single file:
```
bun test server/db.test.ts
```

A single test by name:
```
bun test server/db.test.ts -t "seeds 6 drawings when empty"
```

Notes:
- Use an in-memory DB in tests: `openDb(':memory:')` (or `new Database(':memory:')`). Never write to disk.
- Bun discovers `*.test.ts` by filename convention; no include config needed.
- Expected: bun:test summary, all passing, exit 0.
