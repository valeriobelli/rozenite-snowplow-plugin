# 1. Keep the why out of code comments

- Status: Accepted
- Date: 2026-12-31

## Context

The repository had 274 comments in 76 JavaScript and TypeScript files, plus more in its JSONC and YAML configs. They were tautologies that repeat the code, stale comments that describe code that has since changed, excuses that justify a shortcut so it can stay and be copied, and reasons that explain a non-obvious constraint a later change must respect. Only reasons carry information. Next to code they are hard to find, nobody reviews them as a set, and they go stale without any warning. Config files differ: a setting has no name to carry its reason, and a reason kept in another document must be updated by hand when the setting changes.

## Decision

- Source files carry no comments. The _what_ is written as names: extract a function, name a constant, split a branch.
- Config files may carry comments: YAML, JSONC and the `*.config.*` files, except `packages/plugin/rozenite.config.ts`, which is mostly fixture code. A comment gives the reason for the setting below it, not what the setting does or how it got there; history goes in the commit message.
- Every other reason has exactly one home, listed in `docs/adr/README.md`: an ADR, a test named after the behaviour, or a test or an `// upstream: <pinned https link> <reason>` note for an upstream quirk.
- `@ts-expect-error`, `@ts-ignore` and bundler annotations such as `/*#__PURE__*/` are not allowed: each one carries prose or hides a type hole. A lint directive names its rules and carries no description.
- The lint rule `lint/no-comments.ts` enforces this in every other JavaScript and TypeScript file, tests and scripts included. `lint/oxlint.comments.config.ts` runs it over the repository, `lint/no-comments-repo.test.ts` checks that no file turns it off, and `lint/comment-baseline.json` lists the comments a file may still hold.

## Considered options

- **Allow short _why_ comments next to the code**, kept in check by an `AGENTS.md` rule and a review skill that sorts comments into the four kinds above. Rejected: nothing enforces it, so noise comes back one comment at a time.
- **Product behaviour in specs only.** Not adopted: tests name the behaviour they check and fail when it changes, while a spec can drift.
- **Tool settings explained in `docs/tooling.md`.** Tried and dropped: nothing kept it in step with the settings, and it collected history that belongs in commit messages.
- **No comments in source files, enforced by a lint rule, and reasons as comments in config files.** Chosen.

## Consequences

- Nothing checks that a config comment gives a reason, or that it still holds after the setting changes. Review has to.
- The `upstream:` notes describe an upstream at the version they link. Bumping that dependency means re-reading them; nothing checks that.
