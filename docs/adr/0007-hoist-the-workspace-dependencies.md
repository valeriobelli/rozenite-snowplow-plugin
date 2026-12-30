# 7. Hoist the workspace's dependencies

- Status: Accepted
- Date: 2026-12-30

## Context

The example app is a bare React Native app inside the pnpm workspace. React Native's Gradle and CocoaPods scripts look for packages in `node_modules` folders, not in pnpm's store.

## Decision

- `pnpm-workspace.yaml` sets `nodeLinker: hoisted`.
- `example/metro.config.js` adds the root `node_modules` to `resolver.nodeModulesPaths` and watches the workspace root, because dependencies are hoisted to the root and the example's `rozenite-snowplow-plugin` link points into `packages/plugin` ([ADR 0013](0013-example-app-uses-the-built-package.md)).

## Considered options

Other options were not recorded.

## Consequences

- React Native's Android build finds the hoisted `react-native` through Node: `example/android/app/build.gradle` sets `reactNativeDir` and `cliFile` from `require.resolve('react-native/package.json')`.
- A dev dependency in `packages/plugin` can be hoisted next to the example's own copy of a package, which is why the tracker config is typed locally ([ADR 0002](0002-type-the-tracker-config-locally.md)).
