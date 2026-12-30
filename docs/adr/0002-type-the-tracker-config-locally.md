# 2. Type the tracker config locally

- Status: Accepted
- Date: 2026-12-30

## Context

`withSnowplowDevTools` takes the config an app passes to `newTracker` from `@snowplow/react-native-tracker` and returns it with the plugin's hooks added. Importing the tracker's `Configuration` type would need a dev dependency on the React Native tracker in `packages/plugin`. A removed comment recorded that, with the hoisted workspace ([ADR 0007](0007-hoist-the-workspace-dependencies.md)), this dependency makes pnpm hoist a second React next to the example app's. That was not reproduced when this ADR was written.

## Decision

- `TrackerConfig` in `packages/plugin/src/react-native/capture/with-snowplow-dev-tools.ts` declares only the fields the plugin reads or wraps.
- `example/src/devtools-config.typecheck.ts`, where the tracker is already a dependency, checks with `tsc` that the tracker's real `Configuration` fits `TrackerConfig` and comes back unchanged. Nothing runs or imports that file.

## Considered options

Other options were not recorded.

## Consequences

- A tracker release that renames or retypes a wrapped field fails the example's typecheck, not the plugin's.
