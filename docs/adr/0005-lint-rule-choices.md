# 5. Lint rule choices

- Status: Accepted
- Date: 2026-12-30

## Context

`oxlint.config.ts` enables the `correctness`, `pedantic`, `perf` and `suspicious` categories, plus rules and overrides whose reasons the config cannot show.

## Decision

- **Functional style.** `eslint-plugin-functional` bans `let`, loops, classes, and `throw` and mutation outside tests. State that must change, such as a timer, a flag or the current config, lives in a `Map` or `Set` with one fixed key, because the rules allow mutating those.
- **Unicorn.** oxlint files the listed `unicorn/*` rules under style or restriction, which are not enabled, so the config turns them on one by one. `no-else-return` stands in for `unicorn/no-useless-else`, which oxlint lacks. `unicorn/no-array-callback-reference` is off: it rejects point-free calls such as `xs.map(parseIgluUri)`, the style the functional rules push towards.
- **Types.** `typescript/consistent-type-definitions` asks for interfaces for object shapes; type aliases stay for unions and mapped or derived types. `typescript/prefer-readonly-parameter-types` is off: library types such as `OutputUnit` cannot be deeply readonly, and `functional/immutable-data` already forbids mutation. `react/react-in-jsx-scope` is off because the JSX runtime is automatic.
- **Device code** (`packages/plugin/src/react-native/**`, `src/shared/**`, `react-native.ts`):
  - The globals `URL` and `TextDecoder` are restricted. React Native 0.76's `URL` class throws on property reads, and Hermes before React Native 0.88 has no `TextDecoder`.
  - `toSorted` is banned and `unicorn/no-array-sort` is off: Hermes has `toReversed`, `toSpliced` and `with` from React Native 0.74, but `toSorted` only in Hermes V1 (checked in the `hermes-2024-11-12-RNv0.76.2` tag and on `main` on 28 December 2026). Code sorts a copy instead, `[...xs].sort()`.
  - Imports from the panel are banned, so the panel never ends up in the app bundle.
- **Panel code** (`packages/plugin/src/ui/**`) may import the device's types, never its values, which would pull app runtime into the panel. Panel tests may import device values: they run the real device hook against the panel's, and they never ship.
- **Default exports** are allowed only where a tool loads one: Rozenite loads panels and its config, Vitest and oxlint load their configs, and oxlint loads JS plugins such as `lint/no-comments.ts`.
- **Stylesheets** may be imported for their side effect only (`import/no-unassigned-import` allows `**/*.css`).
- **Tests**, the fidelity cases and `e2e/**` may mutate, use classes, `let` and `throw`, and throw bare `Error`s: they stub globals, build fixtures step by step and simulate failures.

## Considered options

Other options were not recorded.

## Consequences

- The `Map`-with-one-key pattern reads oddly to newcomers; this ADR is its explanation.
