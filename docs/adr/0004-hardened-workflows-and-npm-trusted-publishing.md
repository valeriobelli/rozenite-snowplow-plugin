# 4. Hardened workflows and npm trusted publishing

- Status: Accepted
- Date: 2026-12-30

## Context

`zizmor --persona pedantic .github` reported 16 findings, and the release workflow published from the same job that built the package, with `registry-url` set up for a token. The repository will be public, so pull requests from forks will run the workflows, and npm can link each release to the workflow run that built it.

## Decision

- **No findings, no ignores.** Every workflow passes `zizmor --persona pedantic` without an ignore. The rules this takes are in [`docs/tooling.md`](../tooling.md#workflows-github).
- **The release splits build from publish**, as the Changesets automation guide recommends for trusted publishing:
  - `select-mode` runs the required checks and decides between `version` and `publish`.
  - `version` opens the release pull request.
  - `pack` builds the plugin and packs it with `changesets/action/pack`. It can only read the repository.
  - `publish` downloads the tarballs and publishes them with `changesets/action/publish`. It is the only job with `id-token: write`, and it runs in the `Release` environment.
- **npm trusted publishing (OIDC), no npm token.** `changeset publish` calls `pnpm publish` in a pnpm workspace, and pnpm 12 exchanges the GitHub OIDC token with npm on its own and attaches provenance to a public package from a public repository. No `NPM_TOKEN` or `NODE_AUTH_TOKEN` exists.

## Considered options

- **One publish job that builds and publishes.** Rejected: the build would run with `id-token: write`, so any dependency's build script could publish.
- **Shell out to `npm publish`.** Not needed: pnpm 12 supports trusted publishing, and npm's own minimum (CLI 11.5.1, Node 22.14.0) would only matter for `npm publish`.

## Consequences

- On npmjs.com, the package's trusted publisher must be GitHub Actions, user `valeriobelli`, repository `rozenite-snowplow-plugin`, workflow `release.yml` and environment `Release`. Renaming the workflow file or the environment breaks publishing until the trusted publisher changes too.
- A new trusted publisher expires if it has not published within 2 days, so it should be added just before the first release pull request is merged.
- A release takes three jobs instead of two, and installs dependencies once more.
