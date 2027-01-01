# rozenite-snowplow-plugin

A [Rozenite](https://www.rozenite.dev/) DevTools plugin that shows a React Native app's Snowplow events in React Native DevTools and flags the ones the pipeline would reject because they break their schema.

This repository holds the plugin, an example app and the end-to-end tests. To use the plugin, read the [package README](packages/plugin/README.md). This page is for contributors.

## Repository layout

| Path                               | What it holds                                                                                               |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `packages/plugin`                  | The published package, `rozenite-snowplow-plugin`.                                                          |
| `packages/plugin/src/react-native` | Device code: capture, validation, registries and the bridge. It runs in the app.                            |
| `packages/plugin/src/shared`       | Code shared by the app and the panel: types, the bridge protocol and the agent tools.                       |
| `packages/plugin/src/ui`           | The panel, built only from `@rozenite/ui`. It runs in React Native DevTools.                                |
| `packages/plugin/react-native.ts`  | The public entry, with the production guard.                                                                |
| `packages/plugin/sdk.ts`           | The `rozenite-snowplow-plugin/sdk` entry: typed agent tool descriptors.                                     |
| `packages/plugin/fidelity`         | Fidelity cases: what Snowplow Micro answers for each, and the script that records it.                       |
| `packages/snowplow-micro-testing`  | Private: runs Snowplow Micro in Docker for the fidelity recorder and the end-to-end tests.                  |
| `example`                          | A bare React Native app that uses the plugin through the workspace.                                         |
| `e2e`                              | End-to-end tests, run on an Android emulator.                                                               |
| `lint`                             | The comment lint rule and its tests.                                                                        |
| `docs`                             | [Architecture decision records](docs/adr/README.md), and the design spec and plan under `docs/superpowers`. |
| `.changeset`                       | Changesets configuration and pending release notes.                                                         |

The [design spec](docs/superpowers/specs/2026-12-24-rozenite-snowplow-plugin-design.md) is the source of truth for the plugin's behaviour.

## Requirements

- Node 24 (see `.node-version`)
- pnpm 12.31.0 (the `packageManager` field in `package.json`; Corepack picks it up)

## Getting started

```sh
git clone https://github.com/valeriobelli/rozenite-snowplow-plugin.git
cd rozenite-snowplow-plugin
pnpm install
```

`pnpm install` also installs the Git hooks (lefthook).

## Scripts

Run them from the repository root.

| Command                                       | What it does                                                                                                      |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `pnpm install`                                | Installs the dependencies and the Git hooks.                                                                      |
| `pnpm build`                                  | Builds the plugin.                                                                                                |
| `pnpm dev`                                    | Starts the Rozenite dev host and rebuilds on change. The host shows every state of the panel without an app.      |
| `pnpm --filter rozenite-snowplow-plugin test` | Runs the plugin's unit tests.                                                                                     |
| `pnpm test:lint`                              | Runs the tests of the comment lint rule.                                                                          |
| `pnpm lint`                                   | Runs oxlint on the code, then the comment rule. Warnings fail the run.                                            |
| `pnpm typecheck`                              | Type-checks every package, the end-to-end tests and the lint rule.                                                |
| `pnpm format:check`                           | Checks the formatting. `pnpm format` writes it.                                                                   |
| `pnpm fallow`                                 | Runs the plugin tests with coverage, then checks for dead code, duplication, import cycles and complex functions. |
| `pnpm test:dist`                              | After `pnpm build`, checks with Metro that release bundles of the plugin leave out device code.                   |
| `pnpm start:example`                          | Builds the plugin and starts Metro for the example app.                                                           |
| `pnpm android:example`                        | Builds the plugin, then builds and runs the example app on Android.                                               |
| `pnpm ios:example`                            | Builds the plugin, then builds and runs the example app on iOS.                                                   |

To run the example app, start Metro with `pnpm start:example` in one terminal, then run `pnpm android:example` or `pnpm ios:example` in another.

The example's `app` tracker sends to Snowplow Micro and reads its schemas from `example/snowplow`. Start both before you track events:

```sh
pnpm --filter snowplow-plugin-example schemas
pnpm --filter snowplow-plugin-example collector
```

`collector` runs Micro in Docker on port 9090; `schemas` serves the schemas on port 8099.

The example resolves the plugin through its `exports` map to `dist/`, as an app would, so its scripts build the plugin first. Run `pnpm dev` to rebuild it on change.

The config files carry the reasons for their settings as comments.

## Contributing

Contributions are welcome. For anything big, open an issue first.

Before you open a pull request, run `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm fallow`, `pnpm --filter rozenite-snowplow-plugin test`, `pnpm build` and `pnpm test:dist`. CI runs them as required checks.

### End-to-end tests

```sh
pnpm e2e
```

The command builds the plugin, starts the example app's Metro server, and runs the tests against the app on an Android emulator and against the real panel in Chromium. You need:

- Docker (the tests run Snowplow Micro in a container)
- the Android SDK
- an Android emulator, booted

The tests start their own Metro, and they fail if port 8081 is taken. Stop any running Metro first.

CI runs them on pull requests that change the library, the example app or the tests. iOS is a manual check before each release.

### Commit messages

Use `<type>: <message>`, with no scope. The allowed types are:

| Type       | For                                                  |
| ---------- | ---------------------------------------------------- |
| `feat`     | A new feature                                        |
| `fix`      | A bug fix                                            |
| `docs`     | Documentation                                        |
| `refactor` | A change that neither fixes a bug nor adds a feature |
| `deps`     | Dependency updates                                   |
| `test`     | Tests                                                |
| `ci`       | CI and workflows                                     |
| `build`    | The build and release                                |
| `revert`   | A revert                                             |

Example: `fix: keep the key out of the export`. The header is at most 100 characters. commitlint checks each commit in the Git hook. Pull requests are squashed, so the pull request title becomes the commit message: use the same format.

### Changesets

A change that users of the package will see needs a changeset:

```sh
pnpm exec changeset
```

Commit the file it creates in `.changeset`. The release workflow turns pending changesets into a release pull request titled `build: version packages`. Merging it publishes the package to npm from GitHub Actions with trusted publishing. The example app is ignored by Changesets.

## Licence

[MIT](packages/plugin/LICENSE). The project is not affiliated with Snowplow.
