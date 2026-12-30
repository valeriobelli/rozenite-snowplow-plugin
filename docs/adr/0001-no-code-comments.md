# 1. Keep the why out of code comments

- Status: Accepted
- Date: 2026-12-30

## Context

The repository had 274 comments in 76 JavaScript and TypeScript files, plus more in its JSONC and YAML configs. They are of four kinds:

- **Tautologies**, which repeat what the code already says.
- **Stale comments**, which describe code that has since changed.
- **Excuses**, which justify a shortcut so it can stay and be copied.
- **Reasons**, which explain a non-obvious constraint that a later change must respect.

Only reasons carry information. Next to code they are hard to find, nobody reviews them as a set, and they go stale without any warning.

## Decision

- Source files carry no comments. The _what_ is written as names: extract a function, name a constant, split a branch.
- Each reason has exactly one home:
  - **Architectural decision** → an ADR in `docs/adr/`, only when it meets the bar in `docs/adr/README.md`.
  - **Behaviour** → a test whose name states the behaviour, and the feature's spec.
  - **Quirk of an upstream** (React Native, Hermes, Metro, Rozenite, Snowplow, a library) → a test that fails when the quirk changes. Where no test can reach it, one line directly above the code: `// upstream: <https link> <reason>`, with the link pinned so it cannot change under the note.
  - **Tool setting** (lint, fallow, workflows, JSONC or YAML that cannot hold a linted note) → `docs/tooling.md`.
- `@ts-expect-error`, `@ts-ignore` and bundler annotations such as `/*#__PURE__*/` are not allowed: each one carries prose or hides a type hole. A lint directive names its rules and carries no description; its reason goes in an `upstream:` note above it or in `docs/tooling.md`.
- `lint/no-comments.ts` enforces this in every JavaScript and TypeScript file, tests and scripts included, and defines the exact shapes allowed. `lint/oxlint.comments.config.ts` runs it over the whole repository, and `lint/no-comments-repo.test.ts` checks that no file turns it off.

## Considered options

- **Allow short _why_ comments next to the code**, kept in check by an `AGENTS.md` rule and a review skill that sorts comments into the four kinds above. Rejected: nothing enforces it, so noise comes back one comment at a time.
- **Product behaviour in OpenSpec specs**. Not adopted as the only home: tests name the behaviour they check and fail when it changes, while a spec can drift. The design specs in `docs/superpowers/specs/` describe features; they do not replace the tests.
- **No comments, enforced by a lint rule, with tests, `upstream:` notes, `docs/tooling.md` and ADRs as the homes.** Chosen.

## Consequences

- Existing comments stay listed in `lint/comment-baseline.json` until they are moved or deleted. The rule fails when a file gains a comment, and when a file drops below its baseline without the baseline being lowered.
- The rule does not reach JSONC or YAML. The workflows keep their `permissions` notes, which zizmor's `undocumented-permissions` audit expects next to each grant.
- The `upstream:` notes describe an upstream at the version they link. Bumping that dependency means re-reading them; nothing checks that.
