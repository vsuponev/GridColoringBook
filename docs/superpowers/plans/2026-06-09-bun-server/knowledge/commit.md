# Commit

Stage exactly the files the task created/modified (listed in the task's Scope), then commit with a
conventional-commit message. Every commit ends with the co-author trailer.

```
git add <files from this task's Scope>
git commit -m "<type>(<scope>): <summary>

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

- `<type>`: `feat` | `test` | `refactor` | `chore` | `docs`.
- The work happens on the `feat/bun-server` branch (already created). Do NOT commit to `master`.
- Do NOT `git add -A` / `git add .` — there is unrelated in-flight work in the tree (KB `INDEX.md` files,
  `CLAUDE.md` edits). Stage only this task's files by explicit path.
