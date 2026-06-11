# Build

Frontend-only Vite SPA. No backend; the store is an in-browser stub.

## Commands
```
npm install            # install dependencies
npm run dev            # Vite dev server on port 5173
npm run build          # tsc --noEmit, then vite build → dist/
npm run preview        # serve dist/ on the LAN (host: true, port 4173, strictPort)
npm run test           # vitest run (one shot)
npm run test:watch     # vitest in watch mode
npx tsc --noEmit       # type-check only
```

There is **no lint or format tool** configured.

> **Never run `tsc` without `--noEmit`** (and never `tsc -b`). It emits `.js` files
> beside the `.tsx` sources, which Vite then prefers, silently serving stale modules.
> See `GOTCHAS.md`.

## Path aliases
`~/` → `src/` and `shared/` → `shared/`. Declared in **three** files that must stay in
sync: `tsconfig.json`, `vite.config.ts`, and `vitest.config.ts`.

## Dependencies worth noting
- `react-router-dom` 7 — client routing for the three routes.
- React 19, Vite 6, TypeScript 5.7, Vitest 2.
- No domain libraries: image quantization, OkLab math, and PNG/`.gcp` export are all
  hand-rolled in `src/model` and `src/render`.

## Build output & deployment
`vite build` produces a static SPA in `dist/`, servable by any static host. The
intended target is a Raspberry Pi reachable over the home LAN; `npm run preview` binds
all interfaces and prints the LAN URL. `start.bat` is a Windows convenience launcher
that builds then runs the LAN preview (and warns about the Windows firewall prompt on
first run).
