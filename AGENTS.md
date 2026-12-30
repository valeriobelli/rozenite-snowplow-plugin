NON NEGOTIABLE: Create comments that explain why, not the what. Do not over comment, just when it's strictly necessary.

## General rules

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
