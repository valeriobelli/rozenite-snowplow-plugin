# 6. The device's async code runs on Effect, over plain fetch

- Status: Accepted
- Date: 2027-01-01

## Context

The device code fetched schemas, deduplicated requests and cancelled stale checks by hand: an `AbortController` and an in-flight map per resolver generation, a run counter and a pending map in validation, and `abandoned` results to drop late answers. Every callback ran inside a `try/catch` that discarded the error. `effect` was already a dependency, for Schema. React Native's global `URL` is non-standard on every version up to 0.89.1 (`Libraries/Blob/URL.js`), and Effect's HttpClient builds a `URL` for every request (`effect/http/Url.ts`).

## Decision

Async code in `packages/plugin/src/react-native` (`registry/`, `session/`, `errors/`) returns Effects, calls plain `fetch`, and takes its dependencies as plain arguments.

## Considered options

- **Keep the promise chains.** Rejected: cancellation and deduplication stay hand-written, and errors stay invisible.
- **Effect's `FetchHttpClient`.** Rejected: on bare React Native 0.76 to 0.79 every request fails, and on 0.80 to 0.83 every URL gets a trailing `/`, which Iglu Central answers with 404. Apps would need a `URL` polyfill.
- **HttpClient over `fetch` with `HttpClient.makeWith`.** Rejected: 33.8 kB more, all of it in APIs Effect marks unstable, for retries and decoding we can get without it.
- **Effect services (`Context.Service`, `Layer`).** Rejected: 4.7 to 7.9 kB more, and no test seam that plain arguments lack.

## Consequences

- Development bundles grow by about 27.5 kB minified. Release bundles must keep Effect out: `release-bundle.test.ts` and `release-bundle-dist.test.ts` fail otherwise.
