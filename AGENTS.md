## General rules

### No code comments

Why: `docs/adr/0001-no-code-comments.md`. `pnpm lint` reports any comment, directive or `upstream:` note that breaks the rules, and says how to fix it.

- Name functions and constants after what they hold or do, so the code reads without comments.
- Put each _why_ in its home: behaviour in a test named after it, an upstream quirk in a test, a tool setting in a comment above it in its config file. If no test can reach a quirk, write `// upstream: <pinned https link> <reason>` directly above the code. Fetch each link and check it before you use it.
- Config files may hold comments: YAML, JSONC and the `*.config.*` files except `packages/plugin/rozenite.config.ts`. A comment gives the reason for the setting below it. Do not describe what the setting does, and do not record how it got there: that goes in the commit message.
- When you bump a dependency that an `upstream:` note links, open the link at the new version. Check that the cited lines still say what the note claims, then update the version and line numbers. Rewrite or remove a note whose claim no longer holds.
- Never use a comment to excuse a shortcut. Fix the shortcut, or open a GitHub issue for it.

### Tool settings

When you change a config file in a way whose reason the file cannot show, add or update the comment above the setting in the same commit. Delete a comment whose reason no longer holds.

### Architecture decisions

`docs/adr/README.md` sets when an ADR is due, its format and its lifecycle. Read it before you write or change one.

- Most changes need no ADR. Write one only for a decision that is costly to reverse, had real options, reaches beyond one feature, and whose reason the code, tests and spec cannot show.
- Never write an ADR for a tool setting, feature behaviour, a default, or research notes. If you are unsure, do not write one; mention the decision in your summary so a human can ask for one.
- Write it with the code it shapes, as `Status: Proposed`, not after the fact. Only a human reviewer sets it to `Accepted`.
- ADRs are append-only once accepted. Before you rename a symbol or move a file, `grep` for it in `docs/adr/`.

### Keep `pnpm fallow` passing

`pnpm fallow` runs the plugin tests with coverage, then fails on dead code, duplication, import cycles and complex functions. A function's change risk (CRAP) grows with its complexity and shrinks with its test coverage. When a function goes over the limit, cover it with tests or split it into smaller functions. Do not raise the thresholds or add `fallow-ignore` comments to pass.

### Prefer decoding using Effect Schema

oxlint rejects `as` casts from `unknown`. Narrow unsafe data by decoding it with Effect Schema instead.

- Import Effect by subpath (`effect/Schema`, `effect/Option`): React Native's Babel preset cannot compile the `effect` barrel.
- Decoding drops undeclared keys. To keep the whole object, check it with `Schema.is` instead.

```typescript
import * as Option from 'effect/Option'
import * as Schema from 'effect/Schema'

const decodeBar = Schema.decodeUnknownOption(Schema.String)

declare const bar: unknown

const foo = decodeBar(bar)

if (Option.isNone(foo)) {
  setError('MaybeFoo must be a string')

  return
}
```

### Device async code returns Effects

Why: `docs/adr/0007-device-async-code-runs-on-effect.md`.

- Return an `Effect` from async device code. Run it only at a boundary: `guard` for callbacks, `openChecks` for event checks, `Effect.runPromise` where the bridge needs a Promise.
- Keep outcomes such as `failed` or `missing` as values. Leave the error channel to bugs, which the boundary logs.
- Do not add an `AbortController` or a run counter: interrupting the fiber cancels the work.

### Prefer bail out

Whenever using if, prefer bail out in the opposite condition to make code more linear

#### Incorrect

```typescript
if (foo) {
  bar()
}
```

#### Correct

```typescript
if (!foo) {
  return
}

bar()
```

### Prefer separated Component's props definition

#### Bad

```typescript
const Component = (props: { foo: string; bar: number }) => {
  ...
}
```

#### Correct

```typescript
interface Props {
  foo: string
  bar: number
}

const Component = (props: Props) => {
  ...
}
```
