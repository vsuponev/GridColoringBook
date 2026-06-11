# Knowledge base — maintenance guide

This document is for developers and tech leads maintaining the knowledge base. **It is
NOT read by Claude Code agents** — agent rules live in `CLAUDE.md` (root) and the files
it references. Edit this file to change *how the KB is maintained*; edit the
agent-facing files to change *what the agent sees*.

## Audience separation

| Audience | Files | Where to edit |
|---|---|---|
| **Agent-facing** (loaded into agent context) | root `CLAUDE.md`, `docs/kb/KB_RULES.md`, all module `INDEX.md`, `BUILD.md`, `TESTING.md`, `CONVENTIONS.md`, `GOTCHAS.md`, `CROSS_CUTTING.md` | Edit for terse, accurate, load-bearing facts. Every token costs context budget. |
| **Human-facing** (never loaded by the agent) | this `README.md`, the project root `README.md` | Edit freely; no token budget. |

`CLAUDE.md`'s `## Knowledge base` section is an inlined copy of `KB_RULES.md`. If you
change one, change the other (or re-run `/kb:init`).

## Ownership

| File | Owner |
|---|---|
| root `CLAUDE.md` | tech lead (structure), any dev (content within sections) |
| `docs/kb/KB_RULES.md` | tech lead |
| `docs/kb/CONVENTIONS.md`, `GOTCHAS.md`, `CROSS_CUTTING.md` | tech lead review recommended |
| `docs/kb/BUILD.md`, `TESTING.md` | any developer |
| module `INDEX.md` | the developer changing that module, in the same PR |

## When to update a module's `INDEX.md`

Update it **in the same commit** when you:
- change a module's **public interface** (add/remove/rename exported types or functions);
- change its **concurrency model** (sync ↔ async, new shared state, new effects/listeners);
- change its **resource lifecycle** (new timers, listeners, object URLs, persistence);
- add or remove a **dependency** on another module.

Do **not** update it for: internal refactors that keep the public surface, bug fixes,
or test-only changes.

## Quality checklist for an `INDEX.md` change

- [ ] Does the concurrency-model section let a reader predict thread/async/effect behavior without opening the source?
- [ ] No duplication of inline doc comments or self-evident signatures — only what the code can't tell you.
- [ ] Under ~800 tokens; if it grew past that, split into cluster `.md` files.
- [ ] Every gotcha names a specific identifier (type, function, file, or constant), not a generic warning.
- [ ] Dependency links (`[[name]]`) point at real module slugs.

## Quarterly review

- Re-run the design-spec section pointers in `CLAUDE.md` against the actual spec; the
  spec evolves and the KB must not drift from it.
- Spot-check a few agent tasks ("which files to add tool X", "where is the palette
  defined") and confirm the KB routes correctly; fix any stale `INDEX.md`.
- Prune `GOTCHAS.md`: delete entries whose underlying trap has been designed away
  (e.g. if a lint rule starts catching the `tsc` emit problem).

## Anti-patterns

- **Don't** restate JSDoc / signatures the agent can read from source.
- **Don't** pad sections with obvious information to look thorough.
- **Don't** let any `INDEX.md` exceed ~800 tokens — decompose instead.
- **Don't** put coding rules or type/function names in `KB_RULES.md`; those belong in
  the files it references.
