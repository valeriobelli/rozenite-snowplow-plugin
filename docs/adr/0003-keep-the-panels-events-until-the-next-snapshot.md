# 3. Keep the panel's events until the next snapshot

- Status: Accepted
- Date: 2026-12-30

## Context

Rozenite's bridge does not buffer or replay messages, so a snapshot request sent before the app's client is ready is lost (design spec, "Connection"). When the app reloads, its device hook mounts again and announces `plugin-mounted`.

## Decision

- The panel asks for a snapshot every `SNAPSHOT_RETRY_MS` until one arrives, and asks again on `plugin-mounted` (`useSnapshot` in `packages/plugin/src/ui/use-device.ts`).
- On `plugin-mounted` the status stays `ready` and the old events stay on screen until the new snapshot replaces them. This avoids a blank flash on every app reload. The app answers within one round trip, so the old list is never up for long.
- The panel waits longer than the app's 5-second registry timeout, so a slow registry is reported by the app, not as silence.

## Considered options

Other options were not recorded.

## Consequences

- For up to one round trip after a reload, the panel can show events the reloaded app no longer holds.
