# Testing

Test framework is **Vitest 2**, running in the `node` environment (no jsdom).

## Running
```
npm run test                                   # run all tests once
npm run test:watch                             # watch mode
npx vitest run src/model/imageImport.test.ts   # a single file
npx vitest run -t "palette identity"           # a single test by name
```

## Organization
- Include globs: `src/**/*.test.ts` and `shared/**/*.test.ts`.
- Tests are **co-located** with their source (e.g. `src/model/imageImport.test.ts`).
- `test/setup.ts` is the only setup file; it polyfills a minimal `ImageData` so the
  pure model can run under Node without jsdom.

## What is covered
Today only the pure model layer is tested — specifically `imageImport`. There is no
component or end-to-end suite yet (the spec plans `@testing-library/react` and
Playwright, but neither is wired up).

## Conventions
Tests are data-driven (`describe`/`it` tables) and lean heavily on **property / sweep**
tests that assert algorithm invariants rather than hand-picked points: every palette
color round-trips to its own index, every grayscale byte resolves to a neutral, and
the OkLab matching constants are *derived from palette geometry, not tuned*. When you
change `imageImport` or `DEFAULT_PALETTE`, run these — the calibration tests fail
loudly if the chroma weight or noise floor drifts out of its valid band.
