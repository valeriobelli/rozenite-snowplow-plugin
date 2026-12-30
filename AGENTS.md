NON NEGOTIABLE: Create comments that explain why, not the what. Do not over comment, just when it's strictly necessary.

## General rules

### No code comments

Why: `docs/adr/0001-no-code-comments.md`. `pnpm lint` reports any comment, directive or `upstream:` note that breaks the rules, and says how to fix it.

- Name functions and constants after what they hold or do, so the code reads without comments.
- Put each _why_ in its home: a decision in an ADR, behaviour in a test named after it, an upstream quirk in a test. If no test can reach a quirk, write `// upstream: <pinned https link> <reason>` directly above the code. Fetch each link and check it before you use it.
- JSONC and YAML are not linted. Write no comments there, except the `permissions` notes in `.github/workflows/*.yml`.
- When you bump a dependency that an `upstream:` note links, open the link at the new version. Check that the cited lines still say what the note claims, then update the version and line numbers. Rewrite or remove a note whose claim no longer holds.
- When you remove comments from a file listed in `lint/comment-baseline.json`, lower its count, or delete the entry when it reaches 0.
- Never use a comment to excuse a shortcut. Fix the shortcut, or open a GitHub issue for it.

### Architecture decisions

- An ADR in `docs/adr/` has the sections Context, Decision, Considered options and Consequences. Record the choice and the reason the code and tests do not show. Name its files, and only the symbols a reader needs; do not walk through helpers.
- List only options that a commit, PR, issue, spec or removed comment records. Otherwise write "Other options were not recorded."
- ADRs are append-only. To change a decision, add a new ADR with `- Supersedes: 000N` and set the old one to `Status: Superseded by 000M`.
- In place, only update the status line, a stale reference, or a file path or symbol name that a rename changed. Before you rename a symbol or move a file, `grep` for it in `docs/adr/`.

### Keep `pnpm fallow` passing

`pnpm fallow` runs the plugin tests with coverage, then fails on dead code, duplication, import cycles and complex functions. A function's change risk (CRAP) grows with its complexity and shrinks with its test coverage. When a function goes over the limit, cover it with tests or split it into smaller functions. Do not raise the thresholds or add `fallow-ignore` comments to pass.

### Prefer decoding using Effect Schema

When interacting with unsafe data types, decode them with Effect Schema to narrow down data.

- Import Effect by subpath (`effect/Schema`, `effect/Option`): React Native's Babel preset cannot compile the `effect` barrel.
- Decoding drops undeclared keys. To keep the whole object, check it with `Schema.is` instead.

#### Incorrect

```typescript
declare const bar: unknown
const foo = bar as string
```

#### Correct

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

### Prefer bail out

Whenever using if, prefer bail out in the opposite condition to make code more linear

#### Incorrect

```typescript
if (foo) {
  bar()
}
```

### Correct

```typescript
if (!foo) {
  return
}

bar()
```

### Padding between in TypeScript and JavaScript files

Padding between lines should be applied to let the code be more readeable.

#### Incorrect

```typescript
console.log('foo)
const foo = 'bar'
function Foo() {
  const bar = () => {
    const zoom = 'bar'
    return zoom
  }
  return bar()
}
```

#### Correct

```typescript
console.log('foo)

const foo = 'bar'

function Foo() {
  const bar = () => {
    const zoom = 'bar'

    return zoom
  }

  return bar()
}
```

### Prefer arrow functions for components

#### Bad

```typescript
function Component() {
  return (
    <div>bar</div>
  )
}

function Component() {
  const memoizedValue = useMemo(() => 'bar', [])

  return (
    <div>{memoizedValue}</div>
  )
}
```

#### Correct

```typescript
const Component = () => <div>bar</div>

const Component = () => {
  const memoizedValue = useMemo(() => 'bar', [])

  return (
    <div>{memoizedValue}</div>
  )
}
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
