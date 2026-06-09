# Grid Coloring Book — Design Spec

**Date:** 2026-05-20
**Status:** Finalized
**Sibling project:** [`../../GridColoringPages`](../../../../../GridColoringPages) — the Qt 6 desktop app this rewrites. The `.gcp` file format and feature set carry over; differences are called out in §13.

> **⚠ Backend superseded (2026-06-09):** the server is now **Bun-native** (`Bun.serve` + `bun:sqlite`,
> single `--compile` binary + systemd), not Fastify + `better-sqlite3` + Node + Docker. See
> [`2026-06-09-bun-server-backend-design.md`](2026-06-09-bun-server-backend-design.md), which supersedes the
> §2 backend/storage/deployment/runtime rows, §3 architecture, §9 deployment, and §11 backend testing below.
> Everything else here (frontend, `.gcp` format §4, tools §6, UX §15) remains canonical.

## 1. Purpose

A web app for creating **color-by-coordinates puzzle worksheets** — same product as the desktop `GridColoringPages`, redelivered as a self-hosted web app that runs comfortably on a Raspberry Pi and is reachable from any device on the home network.

The kid paints cells on a grid. The printed worksheet is a *blank* grid + a coordinate legend (`dark red — G1, F2, H2, …`) so a second kid can solve it back into a picture.

Three reasons to rebuild:
- One installation, many devices (tablet, laptop, phone) — no per-device install.
- Browser print pipeline removes the per-OS print plumbing the desktop app needs.
- Drawings live in one place (the Pi) instead of scattered across laptops.

## 2. Tech stack

| Concern | Choice | Why |
|---|---|---|
| Language | **TypeScript** everywhere (frontend + backend) | One toolchain, shared types between client and server |
| Frontend framework | **React 19 + Vite** | Fast HMR, small bundle, no SSR ceremony needed for a paint app. SvelteKit / Next.js were considered; both bring features we don't need (file-system routing, SSR). |
| State | React local state + a small `useUndoStack` hook | No Redux / Zustand needed for a single-document editor |
| Backend | **Fastify** + TypeScript | Smallest fast Node framework; runs fine on a Pi; better DX than Express for typed handlers |
| Storage | **SQLite** via `better-sqlite3` | Single-file DB, ARM-native, no separate server process. Each drawing is one row whose payload is the canonical `.gcp` JSON. |
| PDF | **`pdf-lib`** in the browser | Pi-side puppeteer would be too heavy; client-side PDF generation is fine because layout work isn't expensive |
| Print | `window.print()` + a dedicated `@media print` stylesheet that renders the puzzle worksheet | Browsers handle paper sizes and printer drivers natively |
| Image export | `<canvas>` `.toBlob('image/png')` | Built-in, no library needed |
| Deployment | **Docker Compose** with one image (Node 22 + static assets) on the Pi | One command to deploy/update; works on ARM64 |
| Runtime | Node 22 LTS | Long-term support; ARM64 builds available |

**Single Node process** serves both the API and the built static assets. No separate Nginx layer in front; for a home-LAN app, Fastify's static plugin is enough.

## 3. Architecture

```
┌──────────────────── Raspberry Pi (ARM64) ────────────────────┐
│                                                              │
│   ┌────────────────────  Node process  ─────────────────────┐│
│   │                                                         ││
│   │  Fastify              ┌──────────────────────────┐      ││
│   │  ├ GET  /api/drawings │ better-sqlite3           │      ││
│   │  ├ GET  /api/drawings/:id        gcb.sqlite      │      ││
│   │  ├ PUT  /api/drawings/:id        (one row per    │      ││
│   │  ├ POST /api/drawings            drawing,        │      ││
│   │  ├ DELETE /api/drawings/:id      payload is the  │      ││
│   │  └ GET  /*  static React bundle  canonical .gcp  │      ││
│   │                                  JSON)           │      ││
│   │                       └──────────────────────────┘      ││
│   └─────────────────────────────────────────────────────────┘│
└───────────────────────────┬──────────────────────────────────┘
                            │ HTTP (LAN)
       ┌────────────────────┼────────────────────┐
       │                    │                    │
   ┌───▼───┐            ┌───▼───┐            ┌───▼───┐
   │tablet │            │laptop │            │ phone │
   │(touch)│            │(mouse)│            │ (read)│
   └───────┘            └───────┘            └───────┘
```

### Frontend modules (`src/`)

| Module | Responsibility |
|---|---|
| `model/document.ts` | Pure data: `Document` type, palette, sparse `Record<string, number>` cell map (`"col,row"` key). Provides immutable update helpers. |
| `model/coords.ts` | `columnLabel(idx)`, `cellLabel({col,row})` — same Excel-style scheme as desktop. |
| `model/friendly-names.ts` | Same translation table as desktop (`teal` → "blue-green", etc.). |
| `model/gcp.ts` | `.gcp` JSON parser/serializer, mirrors the desktop format. |
| `hooks/useUndoStack.ts` | Generic undo/redo for stroke-grouped cell edits. |
| `render/paintEditor.ts` / `paintPuzzle.ts` | Canvas2D paint routines, mirror of `Renderer::paintEditor` / `paintPuzzle`. Take a `CanvasRenderingContext2D` so the same code targets screen `<canvas>`, off-screen `OffscreenCanvas` for PNG export, and a `pdf-lib` page draw context (via a small adapter). |
| `components/GridCanvas.tsx` | `<canvas>` editor; mouse + touch + pointer events; routes to current tool. |
| `components/PalettePanel.tsx` | 4-column grid of swatch buttons with two-tone selection ring. |
| `components/Toolbar.tsx` | Emoji tool buttons (🖌 🧽 🪣 💧), undo/redo (⟲ ⟳), print/PDF (🖨 📄). |
| `components/Gallery.tsx` | List of saved drawings (thumbnails). |
| `components/ResizeDialog.tsx` / `NewDialog.tsx` | Modal dialogs. |
| `api/client.ts` | Tiny typed fetch wrapper over the REST endpoints. |
| `App.tsx` | Top-level routing between Gallery and Editor views. |

### Backend modules (`server/`)

| Module | Responsibility |
|---|---|
| `index.ts` | Fastify bootstrap, static plugin pointing at `dist/`, API plugin. |
| `db.ts` | `better-sqlite3` connection + migration on startup. Single table `drawings(id TEXT PK, title TEXT, updated_at INTEGER, payload TEXT)`. |
| `routes/drawings.ts` | CRUD: list / get / create / update / delete. Payload validation via `zod`. |
| `config.ts` | Reads `GCB_PORT`, `GCB_DB_PATH`, `GCB_AUTH_TOKEN` from env. |
| `auth.ts` | Optional bearer-token guard (skipped if `GCB_AUTH_TOKEN` is unset). |

Shared types between client and server live in `shared/types.ts` (compiled into both bundles).

## 4. Data model & `.gcp` format

The canonical document shape (TypeScript):

```ts
type PaletteColor = { name: string; rgb: string };  // rgb: "#rrggbb"
type CellMap     = Record<string, number>;          // "col,row" -> palette idx
type Document    = {
  version: 1;
  title: string;
  cols: number;
  rows: number;
  palette: PaletteColor[];
  cells: CellMap;
};
```

This is **identical** to the desktop `.gcp` schema. A drawing created in the desktop app loads in the web app and vice-versa. The server stores this object verbatim as the `payload` column in SQLite.

The server adds two metadata fields outside the payload — `id` (UUID) and `updated_at` (epoch ms) — used for the gallery view only. Round-tripping the `payload` is lossless.

## 5. UI surfaces

### Gallery view (route `/`)
- Grid of drawing cards (~200×200 thumbnails, see §7 for caching).
- Each card: title, `updated_at` ("2 hours ago"), tap to open.
- Default sort: `updated_at` desc. No search/filter in v1 — the gallery is sized for ~200 entries and a kid's mental model is "scroll until I see it".
- Top bar: "+ New" button and an "Import `.gcp`" button (file input).
- Long-press / right-click a card → context menu (Rename, Duplicate, Delete, Export `.gcp`).

### Editor view (route `/d/:id`)
- Layout identical to the desktop app at a high level: toolbar (top), canvas (center), palette grid (right). On phones / portrait tablets, palette collapses to a horizontal strip below the canvas.
- Toolbar order: 🖌 🧽 🪣 💧 │ ⟲ ⟳ │ 🖨 📄 │ ☰ (gallery / save / rename / resize).
- Status bar at the bottom: hover cell coord, title, dimensions.

### Print view (route `/d/:id/print`)
- Dedicated page that renders the **puzzle worksheet** (title + empty grid + legend) using a `@media print` stylesheet so `window.print()` produces a clean A4 page.
- Client-side PDF export uses the same paint routine, drawing into a `pdf-lib` page via a small `PdfDrawContext` adapter that implements the subset of `CanvasRenderingContext2D` the renderer uses (`fillRect`, `strokeRect`, `fillText`, `setLineDash`, font/fill/stroke style). This avoids the SVG-to-PDF detour and guarantees screen↔PDF parity.

## 6. Tools & features (parity with desktop)

- **Paint** — drag to paint cells with the active color.
- **Erase** — drag with the Erase tool active, or right-click on desktop, or long-press on touch.
- **Bucket fill** — 4-connected flood fill.
- **Eyedropper** — pick a cell's color.
- **Undo / Redo** — one entry per mouse/touch stroke. `Ctrl+Z`, `Ctrl+Y` (or `Ctrl+Shift+Z`).
- **16 default colors** with this canonical-to-friendly mapping (originally lifted from desktop `friendly_names.cpp`; one entry — `aqua` — was relabeled from "cyan" to "light blue" because the web app's audience skews younger and "cyan" isn't kid vocabulary. Canonical names are unchanged, so `.gcp` files still round-trip with the desktop):

| Canonical | Hex | Friendly (UI label) |
|---|---|---|
| black | `#000000` | black |
| white | `#ffffff` | white |
| gray | `#808080` | gray |
| silver | `#c0c0c0` | light gray |
| maroon | `#800000` | dark red |
| red | `#ff0000` | red |
| olive | `#808000` | dark yellow |
| yellow | `#ffff00` | yellow |
| green | `#008000` | dark green |
| lime | `#00ff00` | green |
| teal | `#008080` | blue-green |
| aqua | `#00ffff` | light blue |
| navy | `#000080` | dark blue |
| blue | `#0000ff` | blue |
| purple | `#800080` | dark purple |
| fuchsia | `#ff00ff` | pink |

The canonical name is what gets stored in `.gcp`; the friendly name is what appears in the palette tooltip, the toolbar status, and the printed legend. Custom palette entries use their user-provided name as both canonical and friendly.
- **Add / Edit / Remove** palette entries via dialogs (color picker + name field).
- **Grid resize** — single dialog with two spinboxes; warns if cells would be discarded.
- **Print worksheet** — blank grid + coordinate legend.
- **Export PDF** — same layout as print, to file.
- **Export PNG** — colored canvas snapshot, no legend.
- **Save / Save As** — saves to the server; "Save As" duplicates the row with a new title.

## 7. Web-specific features

- **Touch input** — `pointer*` events (unifying mouse, touch, pen). Single-touch drag = paint with the active tool. **Long-press = erase** (300 ms threshold; visual ring grows around the touch point during the press). The canvas itself sets `touch-action: none` so the browser does not intercept gestures over it (no double-tap zoom, no scroll, no native long-press menu). The Erase, Bucket, and Eyedropper tools are also reachable as explicit toolbar buttons, so touch users never depend on a gesture. Pinch-zoom of the surrounding page still works — it's the user-agent default outside the canvas.
- **Multi-device persistence** — every save is server-side; opening the same drawing on a different device reflects the latest state. No live collaboration (see §12).
- **Responsive layout** — single breakpoint at viewport width 900 px; below that, palette docks under the canvas instead of beside it.
- **Gallery thumbnails** — generated client-side by replaying `paintEditor` into an `OffscreenCanvas`, then cached as base64 PNG in `localStorage` under the key `gcb:thumb:<id>:<updated_at>`. The `updated_at` suffix means a stale thumbnail becomes unreachable as soon as the drawing is edited elsewhere, so we never serve a wrong picture. On cache miss, the gallery renders the thumbnail live and writes it back.
- **Auth UX** — when `GCB_AUTH_TOKEN` is enabled server-side, the client opens a modal on first load asking for the family password, stores it in `localStorage`, and sends `Authorization: Bearer <token>` on every API call. A 401 response reopens the modal and clears the stored token.
- **PWA shell** — explicitly **out of scope for v1**. Offline editing would require sync conflict handling we don't want to build, and the home-LAN setup is already an effective "always available" surface.

## 8. `.gcp` import / export

Gallery has an "Import `.gcp`" button (file input) — uploads the file payload to the server and creates a new drawing. "Export `.gcp`" downloads the canonical payload as `<title>.gcp`. Together with the round-trip guarantee in §4, this is the desktop-↔-web migration path.

## 9. Auth & deployment

- **Auth** is optional and off by default. If `GCB_AUTH_TOKEN` is set in the env, every `/api/*` request must carry `Authorization: Bearer <token>`. The browser asks for the token once on first load and stores it in `localStorage`. This is "shared family password" — sufficient for the home-LAN threat model.
- **No TLS in v1.** The Pi runs the app on plain HTTP on the LAN. Users wanting external access add their own reverse proxy.
- **Deployment**: one `docker-compose.yml` with one service (`gcb`), one volume (`/data` for the SQLite file). `docker compose up -d` on the Pi is the install. Image is multi-arch (`linux/arm64,linux/amd64`).

## 10. Performance budget

- Cold load on a Pi 4 over LAN: target < 2 s to interactive.
- Bundle size: under 300 KB gzipped (React + the model). PDF lib lazy-loaded only when Export PDF is invoked.
- A bucket fill on a 50×50 grid: < 50 ms (apply + redraw + undo-stack push).
- Drawing count: tested up to 200 drawings in the gallery (no pagination needed below that).

## 11. Testing strategy

- **`vitest`** for the pure-model layer (`document`, `coords`, `friendly-names`, `gcp`) — fast, headless, no DOM.
- **`vitest` + `jsdom`** or **`@testing-library/react`** for component tests on the palette and the gallery — verify markup, click behaviors, undo/redo state.
- **`playwright`** for one end-to-end smoke: open the app, create a drawing, paint a cell, save, reload, verify it's there.
- Backend: `vitest` for `routes/drawings.ts` against an in-memory SQLite (`:memory:` via `better-sqlite3`).
- No tests for the paint routines' rendered pixels in v1 — the desktop project taught that pixel-band assertions are useful but expensive to maintain; defer until a regression motivates them.

## 12. Out of scope for v1 (YAGNI)

- Real-time collaboration / live cursors.
- Account systems (email/password, OAuth).
- Offline editing with conflict resolution.
- PWA / installable web app shell.
- Mobile native apps.
- Layered drawings, transparency, blend modes.
- Non-cell tools (lines, rectangles, freehand brush thicker than one cell).
- Hex / isometric grid shapes.
- Server-side PDF generation (heavy on Pi; client-side is fine).
- Image-to-puzzle import (turn a photo into a coordinate puzzle automatically) — interesting but a separate project.
- Localization beyond storing UTF-8 strings.

## 13. Differences from the desktop version

| Concern | Desktop (`GridColoringPages`) | Web (`GridColoringBook`) |
|---|---|---|
| Persistence | Per-device `.gcp` files via OS file dialogs | Server-side SQLite; cross-device |
| Print | `QPrinter` + `QPrintDialog` | `window.print()` + print stylesheet |
| PDF | `QPrinter::PdfFormat` | `pdf-lib` in browser |
| Input | Mouse only | Pointer events (mouse + touch + pen) |
| Tools | Toolbar buttons (emoji) | Same emoji toolbar; matching shortcuts |
| Auth | None (local app) | Optional shared bearer token |
| Distribution | `windeployqt` folder, Windows only | Docker image, multi-arch |
| Update | Replace folder on each device | Pull new image, restart container |
| Undo scope | Cell mutations only | **Same** in v1 |

## 14. Risks

- **PDF fidelity from `pdf-lib`** — fonts are the trickiest part. The legend must wrap exactly like on screen. Mitigation: bundle a single sans-serif TTF (Inter) and use it for both screen and PDF so metrics match.
- **Touch precision on small grids** — at 16×16 on a phone screen, individual cells may be < 24 px wide. Mitigation: enforce a minimum on-screen cell size (28 px) and allow horizontal scrolling rather than auto-shrinking.
- **SQLite + Docker on the Pi SD card** — heavy write workloads kill cards. Reality check: this app writes once per save (manual action), so write rate is negligible.
- **Browser print page-break behavior with the legend** — long legends may split mid-line. Mitigation: `page-break-inside: avoid` on each color row.
- **Long-press conflicting with mobile context menus** — some browsers show a long-press menu over images / canvas. Mitigation already in §7: `touch-action: none` on the canvas plus `preventDefault()` on `contextmenu`.

## 15. Visual & UX direction

This section guides the visual design pass (frontend-design). The functional spec above defines *what*; this defines *how it should feel*.

### Audience and tone
- **Primary user:** a kid roughly 6–10 years old, using a tablet or laptop, sometimes a phone.
- **Secondary user:** a parent setting things up, browsing the gallery to print a puzzle for the *other* kid.
- **Tone:** playful but not childish. No cartoon characters, no comic-book typography, no rainbow gradients. Closer to a **modern picture-book or Montessori workbook** than a kid-app store template. The kid should feel respected; the parent should not wince.

### Design pillars
1. **Tactile** — buttons feel pressable; cells feel paintable. Generous padding, rounded corners (8–12 px), subtle elevation. No hairline borders or compressed UI.
2. **Quiet chrome, loud canvas** — the drawing is the hero. Toolbar, palette, status bar fade into the background until the user looks for them. Neutral surface (warm off-white in light mode, soft charcoal in dark mode); the only saturated colors on screen come from the palette swatches and the painted cells.
3. **Forgiving** — undo is one tap away and always reachable. Destructive actions (Delete, Resize-that-crops) require an undoable confirmation, not a modal "Are you sure?".
4. **Print-first content** — even on screen, the puzzle worksheet should look like something you could imagine on paper.

### Surfaces

**Gallery** — a "shelf of drawings", not a file manager.
- Cards on a warm neutral grid background, soft shadow, rounded corners.
- Thumbnail fills most of the card; title sits below in a friendly sans (Inter / Nunito / Quicksand range).
- New card is a dashed-outline tile with a large `+`, same size as the others — looks like an empty slot waiting for a drawing.
- Empty state (no drawings yet): a single oversized "+ New drawing" card, centered.

**Editor** — a focused workspace.
- Three regions: top toolbar (compact, ~48 px), main canvas (centered, fills remaining space), palette (right side on desktop / tablet landscape; bottom strip on phone / tablet portrait).
- Canvas sits on a checker-tinted "paper" background so painted white cells are visible against the workspace.
- Active tool and active color are both indicated with a **two-tone selection ring** (matches the desktop's existing affordance — outer ring is the highlight color, inner ring is the swatch). Same ring shape on the tool button and the palette swatch — it's the app's signature affordance.
- Hover/focus cell coordinate ("G7") shown in the status bar in a monospace face so the column letters and row numbers stay tidy.

**Print view** — clean, paper-bound, no chrome.
- Title centered at top, grid centered in the page, legend below the grid in two columns of swatch + label + cell coords.
- Black-on-white only; the legend swatch is the only color on the page. Heavy enough cell borders to survive a cheap inkjet.

### Components frontend-design will produce
- `Toolbar` — emoji-iconed buttons (🖌 🧽 🪣 💧 ⟲ ⟳ 🖨 📄 ☰) plus a title affordance.
- `PalettePanel` — 4-column grid of swatches; each swatch shows its friendly name as a tooltip; an `+ Add` slot trails the list.
- `ColorEditDialog` — color picker (HTML `<input type="color">`) + name field + Save/Cancel.
- `GridCanvas` — `<canvas>` with the editor paint behavior; the visual styling is the workspace background, cell border weight, and selection ring drawn over the active hover cell.
- `GalleryCard` — thumbnail + title + relative time; long-press / right-click menu.
- `NewDialog` / `ResizeDialog` — title + 2 spinboxes (cols, rows) + Save/Cancel.
- `AuthDialog` — single password field, "Remember me" implied. Only appears when the server is configured with a token.
- `StatusBar` — hover cell coord, title, dimensions; monospace where it helps.
- `PrintWorksheet` — pure presentational component used by `/d/:id/print`.

### Motion
- Transitions ≤ 150 ms ease-out for hover, focus, and toolbar state changes.
- Paint feedback is immediate (no transition on cell fill — a kid drags fast).
- Toolbar tool-switch: subtle ring animation (200 ms) so the kid sees what they just picked.
- No page transitions between Gallery and Editor; treat as a fade-through, ≤ 200 ms.

### Accessibility
- All interactive controls reachable by keyboard; visible focus ring.
- Color is *never* the only signal — every palette swatch has a tooltip with its friendly name, and the legend on the printed worksheet uses the friendly name as the primary label.
- Minimum hit target 44×44 CSS px on touch; 28×28 on mouse.
- Respects `prefers-reduced-motion`: skip the tool-switch ring animation; keep transitions at 0 ms.
- Respects `prefers-color-scheme`: light mode and dark mode both ship in v1.
