# Conventions

These follow the existing codebase (see `docs/kb/CONVENTIONS.md`) — match it, don't invent.

## Language / module style
- TypeScript, ESM (`"type": "module"`). `import` with explicit extensions NOT required (bundler/Bun resolution).
- `verbatimModuleSyntax` is on: use `import type { … }` for type-only imports.
- Path aliases: `~/*` → `src/*`, `shared/*` → `shared/*`. **Server code uses RELATIVE imports** within
  `server/` and `import type { … } from '../shared/types'` for shared types. The **one sanctioned alias use
  server-side** is `server/seed.ts` reusing the pure model via `~/model/document` (so the canonical palette /
  `emptyDocument` aren't duplicated). To support that, `tsconfig.server.json` DOES define `~`/`shared` paths
  so the import resolves under both `tsc` and the Bun runtime. It does NOT broadly `include` `src/model`
  (`src/model/imageImport.ts` is DOM-dependent and would break the no-DOM server check) — tsc type-checks
  `document.ts` via import-following instead. Do not reach for the alias elsewhere in `server/`; relative
  imports are the default.
- Immutability for `Document`: never mutate in place; build new objects (model helpers already do this).

## Naming
- Files: `camelCase.ts` for modules (matches existing `store.ts`, `coords.ts`), `PascalCase.tsx` for React components.
- Functions: `camelCase`. Types/interfaces/React components: `PascalCase`.
- Test files: `<module>.test.ts(x)` colocated next to the source (matches existing `imageImport.test.ts`).

## Error handling
- **Server:** handlers return `Response` objects. Domain/validation failures throw typed errors
  (`ValidationError`); the composition root's `error` hook and per-route try/catch map them to status codes
  (`400`/`404`/`401`/`500`). Error response body is always `{ "error": string }` (JSON). Never leak stack traces.
- **Client:** `client.ts` throws `ApiError { status }` on non-2xx (except `getDrawing` → `null` on 404). Hooks
  surface `error`; routes render loading/error/not-found states.

## Testing
- TDD: write the failing test first, watch it fail, implement minimally, watch it pass, commit.
- Server tests use an **in-memory DB** (`openDb(':memory:')` or `new Database(':memory:')`) — never touch disk.
- Test names: `should <expected> when <condition>`.
- Use the real `Document` shape via `emptyDocument(...)` from `~/model/document` (or a small local factory in
  server tests that imports from `../shared/types`) rather than ad-hoc object literals, so tests stay valid as
  the type evolves.

## Commits
- One commit per task (after its tests pass). Conventional-commit prefixes: `feat:`, `test:`, `refactor:`,
  `chore:`, `docs:`. Scope by area where useful (`feat(server): …`, `refactor(client): …`).
- Co-author trailer on every commit (see `../knowledge/commit.md`).

## Bun specifics
- Read env via `Bun.env.X` (auto-loaded `.env`/`.env.local`); do NOT add `dotenv`.
- `bun:sqlite` `Database` API is synchronous: `db.query(sql).all()/.get()/.run()`, `db.prepare(...)`,
  `db.transaction(fn)`. Use prepared statements; never string-concat user input into SQL.
- IDs: `crypto.randomUUID()`. Timestamps: `Date.now()`.
