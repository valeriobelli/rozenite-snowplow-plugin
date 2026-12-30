# 7. Hardened workflows and npm trusted publishing

- Status: Accepted
- Date: 2026-12-30

## Context

`zizmor --persona pedantic .github` reported 16 findings: workflows and jobs without `permissions`, checkouts that kept their git credentials, jobs without a `name`, same-repository actions called as `./…`, and an ignore on the publish job's checkout. The release workflow published from the same job that built the package, and set up `registry-url` for a token. The repository becomes public, so pull requests from forks will run the workflows, and npm can link each release to the workflow run that built it.

## Decision

- **No findings, no ignores.** Every workflow resets `permissions` to `{}` and every job grants only what it uses, each grant with a note. Every checkout sets `persist-credentials: false`. Every job has a `name`. Same-repository actions are called as `$/.github/actions/…`, so they run at the workflow's commit and not from whatever is on disk.
- **The release splits build from publish**, as the Changesets automation guide recommends for trusted publishing:
  - `select-mode` decides between `version` and `publish`; the required checks run beside it in `checks.yml`.
  - `version` opens the release pull request.
  - `pack` builds the plugin and packs it with `changesets/action/pack`. It can only read the repository.
  - `publish` downloads the tarballs and publishes them with `changesets/action/publish`. It is the only job with `id-token: write`, and it runs in the `Release` environment.
- **npm trusted publishing (OIDC), no npm token.** `changeset publish` calls `pnpm publish` in a pnpm workspace, and pnpm 12 exchanges the GitHub OIDC token with npm on its own and attaches provenance to a public package from a public repository. No `NPM_TOKEN` or `NODE_AUTH_TOKEN` exists, and `actions/setup-node` gets no `registry-url`, because that only writes an `.npmrc` for a token. The registry comes from `publishConfig.registry`.
- **Git credentials are not needed for the release.** `changesets/action/version` and `changesets/action/publish` push commits, tags and releases through the GitHub API with the job's token, not through `git push`.
- **`fetch-depth: 0` in `version` and `publish`.** In `version`, Changesets walks the history to find the commit that added each changeset; in a shallow clone it runs `git fetch --deepen`, which fails without stored credentials. In `publish`, Changesets checks which release tags already exist, and a shallow checkout has no tags. `pack` needs neither and keeps the shallow default.
- **No dependency cache in any job.** The setup action keeps the pnpm store cache off by default and sets `package-manager-cache: false`, so a cache written by a pull request cannot reach the release jobs.
- **The changesets status comment skips pull requests from forks.** Their token cannot comment, so the job would fail on every outside contribution.

## Considered options

- **One publish job that builds and publishes.** Rejected: the build would run with `id-token: write`, so any dependency's build script could publish.
- **Keep the `# zizmor: ignore[artipacked]` on the publish checkout.** Rejected: nothing in the job uses the stored credentials.
- **Shell out to `npm publish`.** Not needed: pnpm 12 supports trusted publishing, and npm's own minimum (CLI 11.5.1, Node 22.14.0) would only matter for `npm publish`.
- **`pull_request_target` for the changesets comment, to cover forks.** Rejected: it runs with write access, and the comment is not worth that risk.

## Consequences

- On npmjs.com, the package's trusted publisher must be GitHub Actions, user `valeriobelli`, repository `rozenite-snowplow-plugin`, workflow `release.yml` and environment `Release`. Renaming the workflow file or the environment breaks publishing until the trusted publisher changes too.
- A new trusted publisher expires if it has not published within 2 days, so it should be added just before the first release pull request is merged.
- Pull requests from forks get no changesets status comment.
- A release takes three jobs instead of two, and installs dependencies once more.
