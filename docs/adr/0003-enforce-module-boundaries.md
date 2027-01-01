# 3. Enforce the module boundaries

- Status: Proposed
- Date: 2027-01-01

## Context

The plugin ships two programs from one package: device code that runs inside the app, and a panel that runs in DevTools. A value import from the panel would pull the panel into the app bundle, and one from the device would pull app runtime into the panel. The two talk only through Rozenite messages, which React Native sends as JSON.

## Decision

`.fallowrc.jsonc` defines six zones. A file belongs to the first zone that matches it, so test files inside device folders belong to `tests`.

- `tests`: test files, `src/test-support/` and the release-bundle fixture. They may import every other zone.
- `entry`: `react-native.ts` and `sdk.ts`. They may import `device` and `shared`.
- `device`: `src/react-native/`. It may import `shared`.
- `panel`: `src/ui/` and `rozenite.config.ts`. It may import `shared`.
- `shared`: `src/shared/`. It imports no other zone.
- `fidelity`: `fidelity/`, the recorded Snowplow Micro verdicts and their recorder. It has no rule, so fallow lets it import any zone.

The messages and the types they carry are Effect schemas in `src/shared/types.ts` and `src/shared/protocol.ts`, and their TypeScript types are derived from them. The device builds messages of those types, and the panel decodes them with the same schemas, so neither side imports the other, not even for types.

## Considered options

- **`no-restricted-imports` patterns in oxlint.** Replaced: path patterns miss new folders, while `boundaries.coverage.requireAllFiles` fails on a plugin file that matches no zone.
- **Message types in device code, imported type-only by `panel` and `shared`.** Replaced: the panel's schemas repeated the types by hand. A field added to a type but not to its schema passed `tsc`, and the panel's decoder dropped it without an error.

## Consequences

- `pnpm fallow` fails when an import crosses a zone, type-only imports included.
- A new message or field is written once, as a schema in `src/shared/`. The exception is `rozenite.config.ts`: Rozenite runs it without `require`, so its simulated device checks the panel's messages by hand.
- The public types that `react-native.ts` and `sdk.ts` export, such as `CapturedEvent`, come from Effect schemas, so their declaration files import types from `effect`, a dependency of the package.
- A new folder in `packages/plugin/src/` needs a zone. The example app, `e2e/`, `lint/`, `packages/snowplow-micro-testing/` and the root config files may match none.
- Zones cover files, not packages, so oxlint still bans `@rozenite/ui` and `react-dom` in device code.
