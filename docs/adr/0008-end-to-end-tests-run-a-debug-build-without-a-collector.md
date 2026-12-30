# 8. End-to-end tests run a debug build without a collector

- Status: Accepted
- Date: 2026-12-30

## Context

The example app runs the plugin on an emulator, and the end-to-end tests drive it. The plugin turns itself off in release builds, and Rozenite runs inside Metro.

## Decision

- The end-to-end tests run against a debug build served by Metro (`e2e/e2e.config.ts`).
- The example's tracker has no collector. Its endpoint is the Android emulator's alias for the host (`UNUSED_COLLECTOR_ON_ANDROID_EMULATOR_HOST` in `example/src/tracker.ts`), and the plugin captures each event before delivery.

## Considered options

Other options were not recorded.

## Consequences

- The tests never check a release build; the release-bundle unit test covers what a release leaves out.
- With no collector, events the tracker queued in earlier runs come back, so the tests drop them first.
