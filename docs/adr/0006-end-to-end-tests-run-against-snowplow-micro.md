# 6. End-to-end tests run against Snowplow Micro, with a fake collector for failures

- Status: Proposed
- Date: 2026-12-31

## Context

The end-to-end tests must show each delivery state on a real device, and check that the panel's Valid schema and Invalid agree with what Snowplow's pipeline decides (spec, "Tests"). The panel spike (Task 12a) ran with no collector, so its events stayed Queued. Snowplow Micro validates events as the pipeline does, but it answers 200 to every request, so it never produces Waiting for retry or Failed.

## Decision

- `e2e/e2e.config.ts` starts three services before Metro: `schemas` serves `example/snowplow` on port 8099, `micro` runs `snowplow/snowplow-micro:4.4.0` in Docker on port 9090 and reads its schemas from `schemas`, and `fakeCollector` is a `node:http` server on port 9091 that answers with the status a test sets (500 or 400).
- The example app's `app` tracker sends to Micro. Its `flaky` tracker sends to the fake collector.
- Tests compare the panel with Micro's good and bad events, matched by event ID.

## Considered options

- **No collector**, as in the spike. Rejected: events never leave Queued, and nothing checks the panel against the pipeline.
- **Only a fake collector.** Rejected: the tests could not compare the panel's verdict with Snowplow's, and the fake would need to reimplement the collector.
- **Micro for every state.** Not possible: Micro always answers 200.

## Consequences

- `pnpm e2e` needs Docker, locally and in CI, and network access to Docker Hub and Iglu Central.
- The end-to-end tests and the fidelity recorder start Micro through one private package, `packages/snowplow-micro-testing`, which pins its version. After bumping it, re-record the fidelity cases.
- On Linux, Micro reaches the host through `host.docker.internal` only with `--add-host=host.docker.internal:host-gateway`, and the schema server must listen on `0.0.0.0`.
