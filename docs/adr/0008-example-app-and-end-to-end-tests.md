# 8. Example app and end-to-end tests

- Status: Accepted
- Date: 2026-12-30

## Context

The example app runs the plugin on a real device or emulator, and the end-to-end tests drive it.

## Decision

- The end-to-end tests run against a debug build served by Metro: the plugin turns itself off in release builds, and Rozenite runs inside Metro (`e2e/e2e.config.ts`).
- The example's tracker has no collector. Its endpoint is the Android emulator's alias for the host (`UNUSED_COLLECTOR_ON_ANDROID_EMULATOR_HOST` in `example/src/tracker.ts`), and the plugin captures each event before delivery. With no collector, events the tracker queued in earlier runs come back, so the tests drop them first.
- `VALIDATOR_CASES` in `example/src/validator-cases.ts` are the same cases as `packages/plugin/src/react-native/validation/run-validator.test.ts`, run against React Native's own `URL` class instead of a stub.
- The changesets status workflow skips release pull requests (`changeset-release/*`), which never carry changesets.

## Considered options

Other options were not recorded.

## Consequences

- The validator cases are listed twice, in the unit test and the example app. Nothing checks that the two lists stay the same.
