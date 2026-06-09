# Shared Interfaces

**Version:** 1.0 — every signature crossing a task boundary appears here verbatim. Tasks MUST match these
exactly (names, params, return types). If a task needs to change one, update this file in that task and note it.

---

## Shared types — `shared/types.ts`
**Produced by:** T02 · **Consumed by:** T04, T05, T06, T08, T09, T11, T13, T14, T15

```typescript
// ALREADY EXISTS (do not redefine):
//   export type PaletteColor = { name: string; rgb: string };
//   export type CellMap = Record<string, number>;
//   export type Document = { version: 1; title: string; cols: number; rows: number; palette: PaletteColor[]; cells: CellMap };
//   export type DrawingMeta = { id: string; title: string; updatedAt: number; cols: number; rows: number };

// T02 ADDS (relocated from src/data/mockDrawings.ts):
export type StoredDrawing = { id: string; doc: Document; updatedAt: number };
```

## Config — `server/config.ts`
**Produced by:** T03 · **Consumed by:** T07, T10, T12

```typescript
export type AppConfig = {
  port: number;          // 1..65535
  dbPath: string;        // e.g. "./data/gcb.sqlite" or ":memory:"
  staticDir: string;     // e.g. "./dist"
  authToken: string | null;  // null => auth disabled
};

// Reads from `env` (defaults to Bun.env). Throws Error with a clear message on invalid values.
// Defaults: port 47174, dbPath "./data/gcb.sqlite", staticDir "./dist", authToken null.
export function loadConfig(env?: Record<string, string | undefined>): AppConfig;
```

## Validation — `server/validate.ts`
**Produced by:** T04 · **Consumed by:** T11

```typescript
export class ValidationError extends Error {}  // message is human-readable

// Validates an arbitrary parsed-JSON value against the Document schema.
// Returns the value typed as Document on success; throws ValidationError otherwise.
export function validateDocument(input: unknown): Document;
```

## Seed data — `server/seed.ts`
**Produced by:** T05 · **Consumed by:** T06

```typescript
import type { Document } from '../shared/types';
// Exactly 6 sample drawings (the shapes relocated from src/data/mockDrawings.ts), each a valid Document.
export const SEED_DOCUMENTS: Document[];
```

## Database — `server/db.ts`
**Produced by:** T06 · **Consumed by:** T11, T12

```typescript
import { Database } from 'bun:sqlite';
import type { Document, DrawingMeta, StoredDrawing } from '../shared/types';

// Opens the DB at `path` (":memory:" for tests), applies PRAGMAs (WAL, synchronous=NORMAL),
// runs migrate(), then seedIfEmpty(). Returns the live Database.
export function openDb(path: string): Database;

export function migrate(db: Database): void;        // CREATE TABLE IF NOT EXISTS drawings(...)
export function seedIfEmpty(db: Database): void;    // inserts SEED_DOCUMENTS iff table empty

export function listDrawingsMeta(db: Database): DrawingMeta[];          // ORDER BY updated_at DESC; never reads payload
export function getDrawingRow(db: Database, id: string): StoredDrawing | null;
export function insertDrawing(db: Database, doc: Document): { id: string; updatedAt: number };          // mints crypto.randomUUID()
export function updateDrawing(db: Database, id: string, doc: Document): { id: string; updatedAt: number } | null;  // null if id absent
export function deleteDrawingRow(db: Database, id: string): boolean;    // false if id absent
```

DB schema (created by `migrate`):
```sql
CREATE TABLE IF NOT EXISTS drawings (
  id         TEXT    PRIMARY KEY,
  title      TEXT    NOT NULL,
  updated_at INTEGER NOT NULL,
  cols       INTEGER NOT NULL,
  rows       INTEGER NOT NULL,
  payload    TEXT    NOT NULL   -- JSON.stringify(Document)
);
```

## Auth — `server/auth.ts`
**Produced by:** T07 · **Consumed by:** T12

```typescript
import type { AppConfig } from './config';
// Returns a 401 Response (JSON {error}) if config.authToken is set and the request lacks a matching
// `Authorization: Bearer <token>` (constant-time compare). Returns null if auth disabled or token matches.
export function checkAuth(req: Request, config: AppConfig): Response | null;
```

## Static files — `server/static.ts`
**Produced by:** T10 · **Consumed by:** T12

```typescript
import type { AppConfig } from './config';
// Serves a file from config.staticDir matching the request path; falls back to index.html (SPA) for
// unknown non-asset paths; 404 if index.html itself is missing. Uses Bun.file.
export function serveStatic(req: Request, config: AppConfig): Promise<Response>;
```

## API router — `server/routes/drawings.ts`
**Produced by:** T11 · **Consumed by:** T12

```typescript
import { Database } from 'bun:sqlite';
// Handles /api/drawings and /api/drawings/:id (GET/POST/PUT/DELETE). Returns a Response, or null if the
// request path is not an /api route (so the caller falls through to static serving).
export function handleApi(db: Database, req: Request): Promise<Response | null>;
```

Endpoint contract (all JSON; error body `{ error: string }`):
| Method/path | Body | Success | Errors |
|---|---|---|---|
| `GET /api/drawings` | — | `200` `DrawingMeta[]` | — |
| `POST /api/drawings` | `Document` | `201` `{ id, updatedAt }` | `400` |
| `GET /api/drawings/:id` | — | `200` `StoredDrawing` | `404` |
| `PUT /api/drawings/:id` | `Document` | `200` `{ id, updatedAt }` | `400`,`404` |
| `DELETE /api/drawings/:id` | — | `204` (empty) | `404` |

## Composition root — `server/index.ts`
**Produced by:** T12 · **Consumed by:** T19 (dev), T20 (deploy/compile), T21 (docs)

```typescript
import { Database } from 'bun:sqlite';
import type { AppConfig } from './config';
// Pure, testable request handler: checkAuth → handleApi → serveStatic, with a top-level try/catch → 500.
export function createFetchHandler(db: Database, config: AppConfig): (req: Request) => Promise<Response>;

// When run as the entrypoint (import.meta.main): loadConfig() → openDb() → Bun.serve({ port, fetch, error })
// binding host "0.0.0.0", logging the URL.
```

## HTTP client — `src/api/client.ts`
**Produced by:** T08 · **Consumed by:** T09

```typescript
import type { Document, DrawingMeta, StoredDrawing } from 'shared/types';

export class ApiError extends Error { constructor(message: string, status: number); status: number; }

export function listDrawings(): Promise<DrawingMeta[]>;
export function getDrawing(id: string): Promise<StoredDrawing | null>;   // null on 404
export function createDrawing(doc: Document): Promise<{ id: string; updatedAt: number }>;
export function saveDrawing(id: string, doc: Document): Promise<{ updatedAt: number }>;
export function deleteDrawing(id: string): Promise<void>;

// Auth token helpers (localStorage key "gcb:token"); on a 401 the client clears the token and
// dispatches window event "gcb:unauthorized" so the app can reopen the auth modal.
export function getAuthToken(): string | null;
export function setAuthToken(token: string): void;
export function clearAuthToken(): void;
```

All requests use **relative** URLs (`/api/...`) and inject `Authorization: Bearer <token>` when a token is set.

## Reactive store — `src/state/drawingsStore.ts`
**Produced by:** T09 · **Consumed by:** T13, T14, T15 · **Replaces:** `src/state/store.ts` (deleted in T16)

```typescript
import type { Document, DrawingMeta, StoredDrawing } from 'shared/types';

export type AsyncStatus = 'loading' | 'success' | 'error';

// Subscribes to list invalidations; refetches the meta list. Used by the Gallery.
export function useDrawings(): { data: DrawingMeta[]; status: AsyncStatus; error: Error | null; refetch: () => void };

// Fetches one full drawing once per id (and on id change). Used by the Editor loader and Print.
export function useDrawing(id: string): { data: StoredDrawing | null; status: AsyncStatus; error: Error | null };

// Mutations: call client.ts, then invalidate the list so useDrawings refetches.
export function createDrawing(doc: Document): Promise<string>;            // resolves to the new id
export function saveDrawing(id: string, doc: Document): Promise<void>;
export function deleteDrawing(id: string): Promise<void>;
export function duplicateDrawing(id: string): Promise<string | null>;    // GET source + POST copy; null if source 404
```

> NOTE: `client.ts` and `drawingsStore.ts` both export `createDrawing`/`saveDrawing`/`deleteDrawing`. They are
> different modules: the store wraps the client and adds reactivity. **Route/component code imports only from
> `~/state/drawingsStore`**, never from `~/api/client` directly.

## GalleryCard props — `src/components/GalleryCard.tsx`
**Changed by:** T13

```typescript
type Props = {
  meta: DrawingMeta;   // {id,title,updatedAt,cols,rows} — was previously `{id, doc, updatedAt}`
  tilt?: number;
  onContextMenu?: (e: React.MouseEvent | React.PointerEvent) => void;
};
// Resolves its thumbnail itself: read localStorage "gcb:thumb:<id>:<updatedAt>"; on hit draw the cached PNG,
// on miss call getDrawing(id) (via drawingsStore? NO — thumbnails need the full doc; use api client getDrawing),
// renderThumbnail(doc, 240), then cache. Size label uses meta.cols × meta.rows.
```

> EXCEPTION to the "components import only drawingsStore" rule: GalleryCard may import `getDrawing` from
> `~/api/client` for its on-demand thumbnail fetch (a read that must not invalidate/trigger list refetches).

## Editor split — `src/routes/Editor.tsx`
**Changed by:** T14

```typescript
// Default route component becomes a loader:
export function Editor(): JSX.Element;          // uses useDrawing(id); renders loading / not-found / <EditorView/>
// Inner component holds today's editor body, seeded from a concrete doc:
function EditorView(props: { id: string; initialDoc: Document }): JSX.Element;   // mounted with key={id}
```
