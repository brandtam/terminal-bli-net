# Changesets and releases

A push to `main` deploys **staging** after verification. A release PR follows the same path. **Pushing the reviewed version tag starts production.** GitHub Actions publishes the GitHub Release after production passes its smoke checks.

- [Writing a PR](#pr-author-workflow) · [Changeset format](#changeset-format)
- [Preparing a release](#release-maintainer-workflow) · [Recovery](#recovery)
- [Setting up a new installation](#deployment-setup) · [Visual workflow](changeset-architecture.html)

## PR author workflow

Include one note per PR that changes the user experience, public documentation, app-author APIs, storage or deployment. Update the same note as the PR evolves. Leave [released notes](../.changeset/released/) and previous [changelog](../CHANGELOG.md) entries intact.

From the repository root on your feature branch, use the interactive prompt or write a file by hand using the example below.

```sh
git fetch origin
pnpm changeset:add
pnpm changeset:check-pr
pnpm changeset:status
```

- `changeset:check-pr` requires a valid pending note on this branch. It compares against `origin/main` and includes staged, unstaged and untracked notes. Commit the file so CI can see it. With a different base, use `node scripts/changesets.mjs validate --branch-only --require-pending --since origin/your-base`. Fetch enough history for Git to find a common ancestor.
- `changeset:status` previews all pending notes and the proposed version. `pnpm changeset:check` validates all pending files and also succeeds when none exist.
- For test-only work or an internal refactor with no release impact, explain the omission and apply `skip-changeset`. The [changeset check](../.github/workflows/changeset.yml) reads the PR labels and compares against its actual base. The [verification workflow](../.github/workflows/verify.yml) still validates all pending files.

## Changeset format

Save a file such as `.changeset/finder-folder-shortcuts.md`. Use a lowercase, hyphenated name. The example is ready to copy.

```markdown
---
type: minor
category: Added
---

Open a saved folder directly from a Finder shortcut.

Existing shortcuts keep their names and desktop positions.
```

The [parser](../scripts/lib/changesets.mjs) reads one field per line. **Leave inline comments out of field values.** The first line of prose is the public summary, limited to 120 characters. Include only details you want published. Mention any action a user or operator must take. Review changes to storage, restore or app contracts against the guides and in-app text.

| Type | Choose it for | Default category |
| --- | --- | --- |
| `patch` | Compatible fixes, security patches, documentation corrections | `Fixed` |
| `minor` | New apps, workflows or compatible API additions, deprecations | `Added` |
| `major` | Broken public contracts, removed workflows or storage changes requiring user action | `Changed` |

The highest pending type determines the version bump. A category controls placement independently. Choose from `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, `Security`, `Migration Notes`, `Known Issues` and `Upgrade Notes`.

Optional `issue` and `pr` values are printed beside the summary. Setting `area` on even one file groups the whole release by area, with unscoped notes under **Other**. Use a token like `platform` or `app:dialer`.

## Release maintainer workflow

Use a clean checkout with [the project toolchain](start-here.md), an authenticated GitHub CLI (`gh auth status`), permission to push branches and manage PRs and labels, and permission to create release tags. For a new installation, complete [deployment setup](#deployment-setup) first.

### 1. Preview the release

```sh
git switch main
git pull --ff-only
pnpm install --frozen-lockfile
git status -sb
git log -1 --oneline
pnpm release
```

Check that local `main` matches `origin/main` and that [Deploy Terminal](https://github.com/brandtam/terminal-bli-net/actions/workflows/deploy.yml) passed for this commit on staging. Review the proposed version and every public note. If there are no pending changesets, there is no release to prepare.

### 2. Open and merge the release PR

```sh
pnpm release --yes
```

[The release script](../scripts/release.mjs) switches to `release/vX.Y.Z`, updates `package.json` and `CHANGELOG.md`, moves the notes to `.changeset/released/X.Y.Z/`, commits and pushes, then opens a PR with `skip-changeset`. Review the diff and all checks, including `verify` and `reproduce-wasm`, even when GitHub only requires `changeset present`. Merge after review.

### 3. Verify the merged commit on staging

```sh
git switch main
git pull --ff-only
git status -sb
git log -1 --oneline
pnpm release:tag
```

[The tag preview](../scripts/release-tag.mjs) prints the proposed tag and commit. Compare both with the release PR merge on `main` and the successful **staging** run for that exact SHA. The script cannot check the live site for you. Open the staging URL from `STAGING_ORIGIN`, check the version in **About Terminal** and exercise the changed workflow.

Stop if the commit differs, the staging run failed or more changesets arrived. Reconcile the branch and prepare another release PR if new notes are pending. Never tag an unreviewed local commit.

### 4. Release to production

**Run only when ready to go live.** The next command creates and pushes an annotated tag. There is no separate approval unless an environment reviewer is configured.

```sh
pnpm release:tag --yes
```

Watch the tag run in [Deploy Terminal](https://github.com/brandtam/terminal-bli-net/actions/workflows/deploy.yml). Confirm the deploy and publish jobs pass. Check [production](https://terminal.bli.net) in a fresh browser, verify **About Terminal** and test the changed workflow. Check the [GitHub Release](https://github.com/brandtam/terminal-bli-net/releases) for the matching tag and changelog. The following production check is read-only.

```sh
pnpm exec wrangler d1 migrations list dialer-db --remote
```

Expect no pending migrations. Do not move or delete published tags.

## What deploys

[Deploy Terminal](../.github/workflows/deploy.yml) reuses [Verify Terminal](../.github/workflows/verify.yml). A staging run checks the current tip of `main`. A production run checks an annotated `vX.Y.Z` tag on main history, a matching package version, release archive and changelog heading, and no pending notes. A passing PR alone does not deploy anything.

After verification, the [deployment script](../scripts/deploy-ci.js) runs these operations in order for the selected environment.

1. Deploy the companion Worker with the reminder agent and spend ledger.
2. Apply pending [Dialer migrations](../migrations/dialer/) to that environment's remote D1 database.
3. Deploy the web Worker and assets.

The workflow compares the live `/_app/version.json` with the SvelteKit build ID and checks that `/api/data` contains channels and bots. The build ID differs from the package version shown in **About Terminal**. Only a successful tag deployment runs the separate publish job, which uses the tagged changelog section and skips an existing release.

## Recovery

Find the failed step in Actions before retrying. The deployment is not atomic.

| Failure | What to check |
| --- | --- |
| Release branch pushed but no PR | Check for an existing PR. If absent, review the pushed branch and open its PR to `main` with `skip-changeset`. |
| Verification, identity or build | No Worker deployment has started in this run. Check the commit, tag, archive and failing test. |
| Companion, D1 or web deploy | Earlier steps may already be live. Inspect both Workers and list pending migrations on the affected database. A Worker rollback does not undo SQL. |
| Live smoke check | The web Worker may already be serving traffic. Check the build ID and catalog at the target origin before retrying. |
| Publish only | Production is already live. Check the Releases page, then rerun the failed publication job if needed. |

For a transient error, retry the failed jobs on the same verified commit after confirming no newer release supersedes it. For a code or schema fix, ship a new patch through the same flow. Keep SQL compatible with the previous web Worker. A rollback to a version before 1.1.0 can re-enable legacy Dialer credentials.

## Deployment setup

This is one-time work for operators. A routine release uses the existing environments. If you fork the project, replace the production names, IDs, domains, sender and public keys in both Wrangler configs and the hardcoded production smoke-test origin in the workflow before enabling deployments.

1. **Choose one deployment path.** Disconnect automatic Git builds on both production Workers in Cloudflare. A direct deploy can bypass tag checks and D1 migrations. Keep staging separate from production data and secrets.
2. **Provision isolated resources.** Production uses the checked-in [web](../wrangler.jsonc) and [companion](../workers/reminder-agent/wrangler.jsonc) configs. Staging configs are generated during deployment. Set up these resources in the target account.

   | Resource | Production | Staging |
   | --- | --- | --- |
   | Web Worker | `terminal-bli-net` | `terminal-bli-net-staging` |
   | Service-only Worker | `terminal-reminder-agent` | `terminal-reminder-agent-staging` |
   | D1 | `dialer-db` | `dialer-db-staging` |
   | R2 | `dialer-files` | `dialer-files-staging` |
   | KV | Namespace bound as `KV` | Separate namespace with its own ID |

3. **Prepare runtime secrets in Cloudflare.** Create private placeholder Workers if needed before the first deployment. Set a distinct random `EMAIL_SECRET` on each companion and authorize the reminder sender. Give each web Worker a `TURNSTILE_SECRET` matching its own widget and hostname. The web config requires this before deploy. Add provider keys on the relevant web Worker for chat. Keep real credentials out of the repo, logs and changesets.
4. **Protect the release path.** In GitHub, restrict the `staging` environment to the `main` branch and `production` to `v*` tags. Protect tag creation, updates and deletion, allowing authorized release maintainers to create tags. Require the `changeset present` check on PRs to main. If a second approval is needed before deployment, configure environment reviewers.
5. **Set deployment credentials.** In each GitHub environment save `CLOUDFLARE_ACCOUNT_ID` and its own `CLOUDFLARE_API_TOKEN` as environment secrets. The deployed configuration uses account-level write permissions for Workers Scripts, Workers KV Storage, Workers R2 Storage and D1. These tokens can affect other resources in the same account, including production. Separate token names alone do not enforce isolation. Limit access to workflows, rotate each token separately and use separate accounts for stronger isolation.
6. **Set the five staging environment variables.** The web Worker is publicly reachable on its staging hostname after deployment. Use isolated test data. Keep the staging mailbox dedicated to testing.

   | Variable | Value |
   | --- | --- |
   | `STAGING_D1_ID` | UUID of the staging database |
   | `STAGING_KV_ID` | 32-character hex ID of the staging namespace |
   | `STAGING_ORIGIN` | Public staging HTTPS origin without a path or trailing slash, e.g. `https://terminal-bli-net-staging.example.workers.dev` |
   | `STAGING_TURNSTILE_SITE_KEY` | Public key of the staging widget |
   | `STAGING_EMAIL_RECIPIENT` | One verified destination allowed to receive staging reminders |

Use a push to `main` to exercise staging first. Confirm the web app, Turnstile and intended reminder delivery separately. The automated smoke test only checks the build and catalog.
