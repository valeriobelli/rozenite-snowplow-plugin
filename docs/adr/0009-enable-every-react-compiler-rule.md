# 9. Enable every React Compiler rule

- Status: Accepted
- Date: 2026-12-30

## Context

Oxlint runs React Compiler's validation passes as lint rules ([React Compiler support](https://oxc.rs/blog/2026-08-18-react-compiler-support)). The `correctness`, `suspicious` and `perf` categories that `oxlint.config.ts` enables already turn on 18 of them. The other five sit in the `restriction` category: `unsupported-syntax`, which upstream's `recommended` preset includes, and `invariant`, `rule-suppression`, `syntax` and `todo`, which it leaves off.

## Decision

- `oxlint.config.ts` turns on the five `restriction` rules as errors, so every React Compiler rule that Oxlint implements runs.
- `todo` and `invariant` report code that the compiler cannot handle yet or that trips its internal checks. A finding from either means rewriting the code until the compiler accepts it.

## Considered options

- **Only upstream's `recommended` preset**, which leaves four of the five off. Rejected: the panel and the device hook are small, and keeping them fully compilable costs little now.

## Consequences

- The build does not run React Compiler; these rules only keep the code ready for it.
- A compiler gap reported by `todo` can block a change that is correct React. The fix is to rewrite the code or report the gap upstream, not to turn the rule off.
