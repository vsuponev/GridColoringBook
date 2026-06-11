## KB rules
Each module directory listed in the Architecture section contains an `INDEX.md`
describing its purpose, key abstractions, concurrency model, resource lifecycle,
gotchas, and dependencies. Use these to navigate the codebase, understand module
responsibilities, and locate relevant code.

- `docs/kb/CONVENTIONS.md` — development patterns, strict layering, immutability, coding standards.
- `docs/kb/GOTCHAS.md` — cross-cutting traps: the `tsc` no-emit rule, undo/state pitfalls, touch-canvas, image-import calibration.
- `docs/kb/CROSS_CUTTING.md` — patterns spanning modules: the `Document` contract, canvas paint, undo grouping, theming.
- `docs/kb/BUILD.md` — commands, path aliases, dependencies, LAN preview / deployment.
- `docs/kb/TESTING.md` — Vitest setup, running single tests, the property-based model suite.

**When the KB is enough**: architectural questions ("what lives where", module boundaries, dependencies, concurrency model), high-level modification recipes ("which files to touch to add an X"), and pointers into documented comment blocks.

**When to skip the KB and read source directly**: questions needing exact constants (the OkLab matching weights), the precise palette order, line-numbered sequences, or any "what are the exact contents of region R" lookup. The KB summarizes these and loses precision. Treat it as a routing aid that bottoms out in source.

When changing a module's public API or its concurrency/lifecycle model, update its `INDEX.md` in the same commit.
