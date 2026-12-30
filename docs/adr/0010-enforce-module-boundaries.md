# 10. Enforce the module boundaries

- Status: Accepted
- Date: 2026-12-30

## Context

The plugin ships two programs from one package: device code that runs inside the app, and a panel that runs in DevTools. A value import from the panel would pull the panel into the app bundle, and one from the device would pull app runtime into the panel. These rules lived in `oxlint.config.ts` as `no-restricted-imports` patterns.

## Decision

`.fallowrc.jsonc` defines five zones. A file belongs to the first zone that matches it, so test files inside device folders belong to `tests`.

- `tests`: test files, `src/test-support/` and the release-bundle fixture. They may import every other zone.
- `entry`: `react-native.ts` and `sdk.ts`. They may import `device` and `shared`.
- `device`: `src/react-native/`. It may import `shared`.
- `panel`: `src/ui/` and `rozenite.config.ts`. It may import `shared`, and only types from `device`.
- `shared`: `src/shared/`. It may import only types from `device`.

## Considered options

- **`no-restricted-imports` patterns in oxlint.** Replaced: path patterns miss new folders, while `boundaries.coverage.requireAllFiles` fails on a plugin file that matches no zone.

## Consequences

- `pnpm fallow` fails when an import crosses a zone.
- A new folder in `packages/plugin/src/` needs a zone. The example app, `e2e/`, `scripts/`, `lint/` and the config files may match none.
- Zones cover files, not packages, so oxlint still bans `@rozenite/ui` and `react-dom` in device code.
