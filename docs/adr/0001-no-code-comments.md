# 1. Keep the why out of code comments

- Status: Accepted
- Date: 2026-12-30

## Context

The repository had 274 comments in 76 JavaScript and TypeScript files, plus more in its JSONC and YAML configs. They were tautologies that repeat the code, stale comments that describe code that has since changed, excuses that justify a shortcut so it can stay and be copied, and reasons that explain a non-obvious constraint a later change must respect. Only reasons carry information. Next to code they are hard to find, nobody reviews them as a set, and they go stale without any warning.

## Decision

- Source files carry no comments. The _what_ is written as names: extract a function, name a constant, split a branch.
- Each reason has exactly one home, listed in `docs/adr/README.md`: an ADR, a test named after the behaviour, a test or an `// upstream: <pinned https link> <reason>` note for an upstream quirk, or `docs/tooling.md` for a tool setting.
- `@ts-expect-error`, `@ts-ignore` and bundler annotations such as `/*#__PURE__*/` are not allowed: each one carries prose or hides a type hole. A lint directive names its rules and carries no description.
- The lint rule `lint/no-comments.ts` enforces this in every JavaScript and TypeScript file, tests and scripts included ([tooling notes](../tooling.md#lint-oxlintconfigts)).

## Considered options

- **Allow short _why_ comments next to the code**, kept in check by an `AGENTS.md` rule and a review skill that sorts comments into the four kinds above. Rejected: nothing enforces it, so noise comes back one comment at a time.
- **Product behaviour in OpenSpec specs**. Not adopted as the only home: tests name the behaviour they check and fail when it changes, while a spec can drift.
- **No comments, enforced by a lint rule.** Chosen.

## Consequences

- The rule does not reach JSONC or YAML. The workflows keep their `permissions` notes, which zizmor's `undocumented-permissions` audit expects next to each grant.
- The `upstream:` notes describe an upstream at the version they link. Bumping that dependency means re-reading them; nothing checks that.
