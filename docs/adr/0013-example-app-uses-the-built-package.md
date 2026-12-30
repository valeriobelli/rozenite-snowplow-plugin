# 13. The example app uses the built package

- Status: Accepted
- Date: 2026-12-30

## Context

The example app imported the plugin by relative path (`../../packages/plugin/react-native`), so it ran the TypeScript source. Apps install the published package: Metro resolves `rozenite-snowplow-plugin` through the `exports` map to `dist/`, built by `rozenite build`. A broken `exports` map, a missing file in `dist/` or a build that drops the release guard would not show in the example.

## Decision

- The example imports `rozenite-snowplow-plugin`, linked by `workspace:*`, so it runs `dist/` as an app would.
- The example's `start`, `android`, `ios` and `typecheck` scripts run `pnpm -w build` first. The build takes a few seconds.
- `example/src/validator-cases.ts` still imports the validator by path from `packages/plugin/src/`. The validator is internal and not exported, and these cases check its behaviour on Hermes, not the public API.

## Considered options

- **A source export condition** (for example a custom condition read by TypeScript's `customConditions` and Metro's `unstable_conditionNames`). Rejected: no build step, but the example would still not run what apps install.
- **Export the validator for the cases.** Rejected: it would add an internal module to the public API.

## Consequences

- Changes to the plugin reach a running example only after a rebuild: run `pnpm dev` to rebuild on change.
- The release-bundle test (`entry/release-bundle.test.ts`) still bundles the source entry, so it checks the source, not `dist/`.
