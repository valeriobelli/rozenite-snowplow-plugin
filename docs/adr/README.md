# Architecture decision records

An ADR records one architecturally significant decision: why one option won over the others, at the time it was made. Most reasons belong somewhere else.

## Where a reason goes

| The reason explains | Its home |
|---|---|
| How a feature behaves | A test named after the behaviour, and the feature's spec in `docs/superpowers/specs/` |
| A quirk of React Native, Hermes, Metro, Rozenite, Snowplow or a library | A test that fails when the quirk changes, or an `// upstream:` note ([ADR 0001](0001-no-code-comments.md)) |
| A tool setting: a lint rule, a fallow option, a workflow detail | [`docs/tooling.md`](../tooling.md) |
| A rule for writing code in this repository | `AGENTS.md`, linking the ADR that gives the reason when there is one |
| A decision that passes the test below | An ADR |

## When to write an ADR

Write one only when the decision meets all of these:

1. **It is costly to reverse.** It shapes the structure, the public API, a dependency, the release process or security, and changing it later means touching many files, users' apps or published versions.
2. **There were real options.** At least two options could work, and someone could reasonably have picked the other one.
3. **The code cannot say why.** A reader would ask "why is it like this?", and no name, test or spec answers it.
4. **It reaches beyond one feature or one file.**

Do not write one for:

- a default, or the only sensible option;
- a choice that one commit can undo;
- a tool setting, however unusual (put it in `docs/tooling.md`);
- feature behaviour (put it in a test and the spec);
- research notes, version tables or how-to steps.

When unsure, do not write one. A reviewer can ask for one later.

## When to write it

- Write it when the decision is made, in the same pull request as the code it shapes. It starts as `Status: Proposed` and becomes `Accepted` once the pull request is approved, before it merges.
- Decide at the last responsible moment: once the options are known and waiting longer would block work or cost more.
- Do not write an ADR after the fact to explain code that already exists, unless a reader keeps asking why it is like that.

## Format

Keep it under about 30 lines.

```markdown
# N. Title that states the decision

- Status: Proposed | Accepted | Superseded by 000M
- Date: YYYY-MM-DD
- Supersedes: 000N (only when it does)

## Context

The forces at play, in a few lines. Facts only, with their source.

## Decision

What was decided. Name the files, and only the symbols a reader needs.

## Considered options

Only options that a commit, pull request, issue, spec or removed comment records. Otherwise: "Other options were not recorded."

## Consequences

What becomes easier or harder, and what someone must remember.
```

## Lifecycle

- An accepted ADR does not change. To change the decision, add a new ADR with `- Supersedes: 000N` and set the old one to `Status: Superseded by 000M`.
- In place, only update the status line, a stale reference, or a file path or symbol name that a rename changed.
- Numbers are never reused. Numbers 0003, 0005, 0006 and 0009 were removed on 30 December 2026, before the first release, because they recorded tool settings and feature behaviour, not decisions. That content now lives in `docs/tooling.md`, the design spec and the tests.

## Index

| ADR | Decision |
|---|---|
| [0001](0001-no-code-comments.md) | Keep the why out of code comments |
| [0002](0002-type-the-tracker-config-locally.md) | Type the tracker config locally |
| [0004](0004-only-the-oldest-mount-talks-to-the-panel.md) | Only the oldest mount talks to the panel |
| [0007](0007-hoist-the-workspace-dependencies.md) | Hoist the workspace's dependencies |
| [0008](0008-end-to-end-tests-run-a-debug-build-without-a-collector.md) | End-to-end tests run a debug build without a collector |
| [0010](0010-enforce-module-boundaries.md) | Enforce the module boundaries |
| [0011](0011-hardened-workflows-and-npm-trusted-publishing.md) | Hardened workflows and npm trusted publishing |
| [0012](0012-text-decoder-polyfill.md) | TextDecoder polyfill |
| [0013](0013-example-app-uses-the-built-package.md) | The example app uses the built package |
