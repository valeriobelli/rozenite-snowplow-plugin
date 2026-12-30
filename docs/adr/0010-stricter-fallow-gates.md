# 10. Stricter fallow gates

- Status: Accepted
- Date: 2026-12-30

## Context

fallow already failed CI on dead code, duplication, import cycles and complex functions (ADR 0006), with its default limits of cyclomatic complexity 20 and cognitive complexity 15. With those limits, 4 functions were above 10. The rule that the panel imports only types from device code lived in `oxlint.config.ts` as `no-restricted-imports` patterns (ADR 0005), and nothing reported runtime files that no test imports.

## Decision

- **Complexity.** `health.maxCyclomatic` and `health.maxCognitive` are 10, McCabe's classic limit. A function over it is split or tested, never ignored.
- **Boundaries.** `.fallowrc.jsonc` defines five zones. A file belongs to the first zone that matches it, so test files inside device folders belong to `tests`.
  - `tests`: test files, `src/test-support/` and the release-bundle fixture. They may import every other zone.
  - `entry`: `react-native.ts` and `sdk.ts`. They may import `device` and `shared`.
  - `device`: `src/react-native/`. It may import `shared`.
  - `panel`: `src/ui/` and `rozenite.config.ts`. It may import `shared`, and only types from `device`.
  - `shared`: `src/shared/`. It may import only types from `device`.
- The panel and device rules move from oxlint to these zones. oxlint keeps banning `@rozenite/ui` and `react-dom` in device code, because zones cover files, not packages.
- **Coverage gaps.** `untested-file` and `untested-export` are errors. They are off, through `overrides`, only for files that no unit test can import:
  - the example app, which the end-to-end tests drive;
  - `rozenite.config.ts`, which Rozenite loads;
  - the release-bundle fixture, which a test bundles, not imports;
  - the spike `src/ui/panel.tsx`, until the real panel and its tests replace it.

## Considered options

- **Cyclomatic and cognitive limits of 8 or 6.** Rejected: they flagged 7 and 15 functions, and splitting further makes small helpers multiply.
- **Keep the default limits.** Rejected: 4 functions had grown past 10.
- **A file length limit (`maxFileLines`).** Not adopted: oxlint's `max-lines` already caps files at 300 lines.
- **A function length limit (`maxUnitSize`).** Not adopted: fallow reports long functions as refactoring hints and does not fail on them.

## Consequences

- `pnpm fallow` now also fails when an import crosses a zone, or when new runtime code has no test that imports it.
- `boundaries.coverage.requireAllFiles` fails on a plugin file that matches no zone, so a new folder in `packages/plugin/src/` needs a zone. The example app, `e2e/`, `scripts/`, `lint/` and the config files are allowed to match none.
