# Tooling

Why the tool settings are what they are. Config files hold no comments ([ADR 0001](adr/0001-no-code-comments.md)), so their reasons live here. This page is kept current: when you change a setting, change its entry here in the same commit.

## Lint (`oxlint.config.ts`)

The config enables the `correctness`, `pedantic`, `perf` and `suspicious` categories, plus the rules and overrides below.

- **Functional style.** `eslint-plugin-functional` bans `let`, loops, classes, and `throw` and mutation outside tests. State that must change, such as a timer, a flag or the current config, lives in a `Map` or `Set` with one fixed key, because the rules allow mutating those. The root `eslint` devDependency exists because oxlint loads this plugin, which needs it.
- **Unicorn.** oxlint files the listed `unicorn/*` rules under style or restriction, which are not enabled, so the config turns them on one by one. `no-else-return` stands in for `unicorn/no-useless-else`, which oxlint lacks. `unicorn/no-array-callback-reference` is off: it rejects point-free calls such as `xs.map(parseIgluUri)`, the style the functional rules push towards.
- **Types.** `typescript/consistent-type-definitions` asks for interfaces for object shapes; type aliases stay for unions and mapped or derived types. `typescript/prefer-readonly-parameter-types` is off: library types such as `OutputUnit` cannot be deeply readonly, and `functional/immutable-data` already forbids mutation. `react/react-in-jsx-scope` is off because the JSX runtime is automatic.
- **Device code** (`packages/plugin/src/react-native/**`, `src/shared/**`, `react-native.ts`):
  - The globals `URL` and `TextDecoder` are restricted. React Native 0.76's `URL` class throws on property reads, and Hermes before React Native 0.88 has no `TextDecoder` ([ADR 0005](adr/0005-apps-on-react-native-0-87-or-older-polyfill-text-decoder.md)).
  - `toSorted` is banned and `unicorn/no-array-sort` is off: Hermes has `toReversed`, `toSpliced` and `with` from React Native 0.74, but `toSorted` only in Hermes V1 (checked in the `hermes-2024-11-12-RNv0.76.2` tag and on `main` on 28 December 2026). Code sorts a copy instead, `[...xs].sort()`.
  - `@rozenite/ui` and `react-dom` are banned, so the panel's packages never end up in the app bundle. fallow's zones cover files, not packages ([ADR 0003](adr/0003-enforce-module-boundaries.md)).
- **React Compiler.** The five React Compiler rules in the `restriction` category are errors, so every compiler rule that Oxlint implements runs ([React Compiler support](https://oxc.rs/blog/2026-08-18-react-compiler-support)). A finding from `todo` or `invariant` means rewriting the code until the compiler accepts it, or reporting the gap upstream, not turning the rule off. The build does not run the compiler; the rules keep the code ready for it.
- **Comments** ([ADR 0001](adr/0001-no-code-comments.md)). `lint/no-comments.ts` defines the allowed shapes, `lint/oxlint.comments.config.ts` runs it over the whole repository (`pnpm lint:comments`), and `lint/no-comments-repo.test.ts` checks that no file turns it off. `lint/comment-baseline.json` lists the comments a file may still hold: the rule fails when a file gains a comment, and when it drops below its baseline without the baseline being lowered.
- **Default exports** are allowed only where a tool loads one: Rozenite loads panels and its config, Vitest and oxlint load their configs, and oxlint loads JS plugins such as `lint/no-comments.ts`.
- **Stylesheets** may be imported for their side effect only (`import/no-unassigned-import` allows `**/*.css`).
- **Tests**, the fidelity cases and `e2e/**` may mutate, use classes, `let` and `throw`, and throw bare `Error`s: they stub globals, build fixtures step by step and simulate failures.

## fallow (`.fallowrc.jsonc`)

- **Rules.** The checks knip failed on (`unused-file` to `unresolved-catalog-reference`) are errors, where fallow only warns by default. So are `code-duplication`, `dev-dependency-in-production`, `stale-suppression`, `complexity` and `coverage-gaps`. Import cycles fail by default.
- **Complexity.** `health.maxCyclomatic` and `health.maxCognitive` are 10, McCabe's classic limit. A function over it is split or tested; the limits are not raised and `fallow-ignore` is not used. Limits of 8 or 6 flagged 7 and 15 functions and made small helpers multiply; the defaults (20 and 15) had let 4 functions grow past 10.
- **Measured coverage.** `pnpm fallow` runs the plugin tests with coverage first. Vitest writes `packages/plugin/coverage/coverage-final.json`, and `health.coverage` points fallow at it, so each function's change risk (CRAP) uses measured coverage. `pnpm exec fallow` alone falls back to estimated coverage and reports false complexity findings. Test files never get measured coverage.
- **Coverage gaps.** `untested-file` and `untested-export` are off, through `overrides`, only for files no unit test can import: the example app, which the end-to-end tests drive; `rozenite.config.ts`, which Rozenite loads; and the release-bundle fixture, which a test bundles.
- **Entries.** `example/src/*.typecheck.ts` are type tests that `tsc` checks and nothing imports. The others are the public entry (`react-native.ts`), the SDK (`sdk.ts`), the release-bundle fixture and the panel Rozenite builds (`rozenite.config.ts`, `src/ui/panel.tsx`).
- **Support entries.** `scripts/*.mjs`, the e2e config and tests, and `lint/` are tools, so their imports may come from devDependencies.
- **`ignoreExportsUsedInFile`** for types and interfaces: types such as `RawError` are exported as part of a module's contract and used by its other exports.
- **Ignored dependencies.** In the example, `@react-native/babel-preset` loads `@babel/preset-env` and `@babel/runtime`. In `packages/plugin`, the panel HTML that `@rozenite/vite-plugin` generates imports `react-native-web`.
- **Not used:** `maxFileLines`, because oxlint's `max-lines` already caps files at 300 lines; `maxUnitSize`, because fallow reports long functions as hints and does not fail on them.

## Example app

- The example imports `rozenite-snowplow-plugin` through `workspace:*`, so Metro resolves it through the `exports` map to `dist/`, as in an app. A broken `exports` map or a file missing from `dist/` shows in the example. A relative import of the source, or a custom export condition, would hide it.
- The example's `start`, `android`, `ios` and `typecheck` scripts run `pnpm -w build` first. Run `pnpm dev` to rebuild on change.
- `example/src/validator-cases.ts` imports the validator by path from `packages/plugin/src/`, because the validator is internal and not exported.

## Tests

- `VALIDATOR_CASES` in `example/src/validator-cases.ts` are the same cases as `packages/plugin/src/react-native/validation/run-validator.test.ts`, run on Hermes against React Native's own `URL` class instead of a stub. Nothing checks that the two lists stay the same.
- `example/src/devtools-config.typecheck.ts` checks with `tsc` that the tracker's real `Configuration` fits the plugin's own `TrackerConfig` and comes back unchanged, because `packages/plugin` does not depend on `@snowplow/react-native-tracker`. A tracker release that renames or retypes a wrapped field fails the example's typecheck, not the plugin's.
- The panel tests render `VirtualizedDataTable` inside `react-virtuoso`'s `VirtuosoMockContext`, because happy-dom has no layout and the table renders no rows without it. `react-virtuoso` is a devDependency only for that, and must resolve to the same copy `@rozenite/ui` uses, or the mock has no effect.
- The release-bundle test (`entry/release-bundle.test.ts`) bundles the source entry with Metro and reads the indexed source map that Metro 0.88 returns, so it checks the source, not `dist/`.

## Workflows (`.github/`)

- Independent checks run as GitHub Actions `parallel` steps in one job, so the dependencies are installed once. CI runs all its checks in one group; the release's `select-mode` job runs the required checks (lint, comments, the comment rule's tests, typecheck) beside `changesets/action/select-mode`.
- Neither workflow has a separate build step. `pnpm typecheck` builds the plugin first, through the example's `typecheck` script, because the example type-checks against `dist/`. A build step in the same `parallel` group would write `dist/` at the same time.
- The required checks are listed in both `ci.yml` and `release.yml`, because a composite action cannot contain `parallel` steps.
- zizmor supports `parallel` steps from 1.27.0, and marks the support as experimental.
- The changesets status workflow skips release pull requests (`changeset-release/*`), which never carry changesets, and pull requests from forks, whose token cannot comment. It does not use `pull_request_target` to reach forks: that runs with write access, and the comment is not worth the risk.
- The release jobs and trusted publishing are a decision: [ADR 0004](adr/0004-hardened-workflows-and-npm-trusted-publishing.md). zizmor (`--persona pedantic`) reports no findings and nothing is ignored, which takes these rules:
  - Every workflow resets `permissions` to `{}`, and every job grants only what it uses, each grant with a note.
  - Every checkout sets `persist-credentials: false`. The release needs no git credentials: `changesets/action/version` and `changesets/action/publish` push commits, tags and releases through the GitHub API with the job's token.
  - Every job has a `name`.
  - Same-repository actions are called as `$/.github/actions/…`, so they run at the workflow's commit and not from whatever is on disk.
- `version` and `publish` check out with `fetch-depth: 0`. In `version`, Changesets walks the history to find the commit that added each changeset; in a shallow clone it runs `git fetch --deepen`, which fails without stored credentials. In `publish`, Changesets checks which release tags already exist, and a shallow checkout has no tags. `pack` needs neither and keeps the shallow default.
- No job uses a dependency cache. The setup action keeps the pnpm store cache off by default and sets `package-manager-cache: false`, so a cache written by a pull request cannot reach the release jobs.
- `e2e.yml` starts on every pull request and decides in a `changes` job whether the end-to-end job runs, instead of filtering with `on.pull_request.paths`. A required check whose workflow never starts stays pending and blocks the merge; a skipped job counts as passed. `changes` checks out with `fetch-depth: 0` to diff against the base. Unit tests, fidelity cases and Markdown under `packages/plugin` do not count as changes; everything under `example/` and `e2e/` does.
- The emulator boots in a `background` step while the example app builds and the Micro image downloads in a `parallel` group. The last step `cancel`s it: the implicit `wait-all` before cleanup would otherwise wait for the emulator forever.
- `sdkmanager` installs the newest revision of the emulator and of the system image: it cannot pin a revision. Pinning would mean downloading both archives by URL and checking their checksums.
- The e2e report upload sets `include-hidden-files`, because `actions/upload-artifact` skips dot folders such as `e2e/.e2e/` by default.
- `actions/setup-node` gets no `registry-url`, because that only writes an `.npmrc` for a token. The registry comes from `publishConfig.registry`.
