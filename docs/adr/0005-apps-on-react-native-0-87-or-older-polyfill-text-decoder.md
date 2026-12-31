# 5. Apps on React Native 0.87 or older polyfill TextDecoder with @exodus/bytes

- Status: Accepted
- Date: 2026-12-30

## Context

Effect's Schema creates a `TextDecoder` with the `fatal` and `ignoreBOM` options when it loads, and `packages/plugin/react-native.ts` turns the plugin off when the global is missing. Hermes has `TextDecoder` from React Native 0.88; on 0.87 and older it has only `TextEncoder`. On React Native 0.89.1 the native one handles both options (checked on an Android emulator on 30 December 2026).

## Decision

- The example app, on React Native 0.89, installs no polyfill.
- On React Native 0.87 and older, apps install `TextDecoder` from `@exodus/bytes/encoding-lite.js` in a module that `index.js` imports before the plugin, setting the global only when it is missing. The plugin's warning names it. `encoding-lite.js` keeps UTF-8, UTF-16 and the single-byte encodings and leaves out the legacy multi-byte ones; its README recommends it as a React Native global polyfill.

## Considered options

- **`@exodus/bytes`.** Recommended: MIT, no runtime dependencies, widely used, tested on Hermes, and supports `fatal` and `ignoreBOM`. With React Native 0.86 the example ran on it, and Effect Schema loaded.
- **Our own UTF-8 decoder.** Rejected: a spec-conformant decoder with `fatal`, `ignoreBOM` and streaming is easy to get subtly wrong, and every app would still have to copy it.
- **`fast-text-encoding`.** Rejected: it throws on `fatal: true`, and its last release was in 2022.
- **`text-encoding` and `@sinonjs/text-encoding`.** Rejected: both are deprecated.
- **`@bacons/text-decoder`**, which the example used on React Native 0.86. Rejected: it has a single `0.0.0` release and little use.

## Consequences

- Metro warns that `@exodus/bytes` imports `utf16.native.js`, which its `exports` map does not list, and falls back to file resolution. The bundle works; the fix belongs upstream.
- Nothing in this repository runs the plugin on React Native 0.87 or older, so the polyfill path is checked only by the plugin's guard.
