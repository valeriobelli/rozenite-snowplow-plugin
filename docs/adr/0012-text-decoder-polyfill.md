# 12. TextDecoder polyfill in the example app

- Status: Accepted
- Date: 2026-12-30

## Context

Effect's Schema creates a `TextDecoder` with the `fatal` and `ignoreBOM` options when it loads. Hermes in React Native 0.86 (`hermes-android` 250829098.0.17) has `TextEncoder` but no `TextDecoder`, so the app must install one before the plugin loads. `packages/plugin/react-native.ts` turns the plugin off when it is missing. The example used `@bacons/text-decoder@0.0.0`: one unversioned release from 2024, about 34 thousand downloads a week.

## Decision

- The example installs `TextDecoder` from `@exodus/bytes/encoding-lite.js` in `example/src/install-text-decoder.ts`, the first import of `example/index.js`. It sets the global only when it is missing.
- `encoding-lite.js` keeps UTF-8, UTF-16 and the single-byte encodings and leaves out the legacy multi-byte ones. Its README recommends it as a React Native global polyfill.

## Considered options

- **`@exodus/bytes`.** Chosen: MIT, no runtime dependencies, about 88 million downloads a week, released in 2026, tested on Hermes, and the replacement that `whatwg-encoding` points to. It supports `fatal` and `ignoreBOM`.
- **Our own UTF-8 decoder.** Rejected: a spec-conformant decoder with `fatal`, `ignoreBOM` and streaming is easy to get subtly wrong, and every app would still have to copy it.
- **`fast-text-encoding`.** Rejected: it throws on `fatal: true`, and its last release was in 2022.
- **`text-encoding` and `@sinonjs/text-encoding`.** Rejected: both are deprecated.
- **Keep `@bacons/text-decoder`.** Rejected: it has a single `0.0.0` release and little use.

## Consequences

- Metro warns that `@exodus/bytes` imports `utf16.native.js`, which its `exports` map does not list, and falls back to file resolution. The bundle works; the fix belongs upstream.
