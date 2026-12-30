# 3. Only the oldest mount talks to the panel

- Status: Accepted
- Date: 2026-12-30

## Context

An app can mount `useSnowplowDevTools` more than once. Each mount opens a Rozenite client on the same channel.

## Decision

- Per session, only the oldest mounted hook sends changes to the panel and registers the agent tools (`isOldestMount` and `runOnOldestMount` in `packages/plugin/src/react-native/bridge/connection.ts`, `useIsOldestMount` in `bridge/oldest-mount.ts`).
- When the oldest mount unmounts, the next one takes over, so the tools stay registered.

## Considered options

Other options were not recorded.

## Consequences

- Each change is sent once and each agent call is answered once, whatever the number of mounts.
- The agent tools are registered on one client per channel that is never closed (`usePluginAgentTools` in `bridge/agent-tools.ts`), not through `useRozenitePluginAgentTool`. Closing any Rozenite client closes the channel all clients share, which then stops following DevTools reconnects; with one client per mount, the hand-over would stop working at the next reconnect. Another plugin in the same app that closes a client can still cause this.
