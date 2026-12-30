# 6. fallow configuration

- Status: Accepted
- Date: 2026-12-30

## Context

fallow replaced knip. `.fallowrc.jsonc` cannot carry its reasons, because JSONC holds no comments (ADR 0001).

## Decision

- **Rules.** The checks knip failed on (`unused-file` to `unresolved-catalog-reference`) are errors, where fallow only warns by default. So are the checks knip lacks: `code-duplication`, `dev-dependency-in-production`, `stale-suppression` and `complexity`. Import cycles fail by default.
- **Measured coverage.** `pnpm fallow` runs the plugin tests with coverage first. Vitest writes `packages/plugin/coverage/coverage-final.json` (`coverage.reporter: ['json']`), and `health.coverage` points fallow at it, so each function's change risk (CRAP) uses measured coverage instead of an estimate. CI runs `pnpm fallow` as one step.
- **Entries.** `example/src/*.typecheck.ts` are type tests that `tsc` checks and nothing imports. The other entries are the public entry (`react-native.ts`), the SDK (`sdk.ts`), the release-bundle fixture (`release-bundle-entry.ts`) and the panel Rozenite builds (`rozenite.config.ts`, `src/ui/panel.tsx`).
- **Support entries.** `scripts/*.mjs`, the e2e config and tests, and `lint/` are tools, so their imports may come from devDependencies.
- **`ignoreExportsUsedInFile`** for types and interfaces: types such as `RawError` are exported as part of a module's contract and used by its other exports.
- **Ignored dependencies.** In the example, `@react-native/babel-preset` loads `@babel/preset-env` and `@babel/runtime`, and the example imports the plugin by path, not by package name. In `packages/plugin`, the panel HTML that `@rozenite/vite-plugin` generates imports `react-native-web`.

## Considered options

- **Keep knip.** Rejected: fallow covers knip's checks and adds the ones listed above.
- **Raise thresholds or add `fallow-ignore` comments** to pass the complexity gate. Rejected: tests or smaller functions lower the risk instead of hiding it.

## Consequences

- `pnpm fallow` takes as long as the test suite. `pnpm exec fallow` alone falls back to estimated coverage and reports false complexity findings.
- Test files never get measured coverage (Vitest always leaves them out), so their scores stay estimates.
