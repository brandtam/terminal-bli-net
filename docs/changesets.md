# Changesets and releases

A push to `main` deploys **staging** after verification. A release PR follows the same path. **Pushing the reviewed version tag starts production.** GitHub Actions publishes the GitHub Release after production passes its smoke checks.

- [Writing a PR](#pr-author-workflow) · [Changeset format](#changeset-format)
- [Preparing a release](#release-maintainer-workflow) · [Recovery](#recovery)
- [Setting up a new installation](#deployment-setup) · [Visual workflow](changeset-architecture.html)

The release tooling is release-kit v2 from [brandtam/skills](https://github.com/brandtam/skills) (`setup-release-kit`). It has no dependencies: Node 22.18 or newer runs the TypeScript scripts directly. Everything specific to Terminal is in [`release.config.ts`](../release.config.ts): the product name and the areas. The scripts are copied verbatim, so change them in the kit, not here. Terminal deploys with its own [Deploy Terminal](../.github/workflows/deploy.yml) workflow and [deployment script](../scripts/deploy-ci.js), not the kit's static-site deploys, so `scripts/deploy.ts` is unused here.

| File | What it does |
| --- | --- |
| [`scripts/changesets.ts`](../scripts/changesets.ts) | `changeset:*` commands |
| [`scripts/release.ts`](../scripts/release.ts) | `pnpm release`: the release PR |
| [`scripts/release-tag.ts`](../scripts/release-tag.ts) | `pnpm release:tag`: the tag that ships |
| [`scripts/release-notes.ts`](../scripts/release-notes.ts) | The tag check before production and the GitHub Release text |
| [`.github/workflows/changeset.yml`](../.github/workflows/changeset.yml) | The `changeset present` check on every PR |
| [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) | Verification, then staging or production, then the GitHub Release |

## PR author workflow

Include one note per PR that changes what players or app authors see: the desktop and its apps, public documentation, app-author APIs, storage or deployment. Update the same note as the PR evolves. Leave [released notes](../.changeset/released/) and previous [changelog](../CHANGELOG.md) entries intact.

From the repository root on your feature branch, use the interactive prompt or write a file by hand using the example below. The `write-changeset` skill writes the note in this shape.

```sh
git fetch origin
pnpm changeset:add
pnpm changeset:check-pr
pnpm changeset:status
```

- `changeset:check-pr` requires a valid pending note on this branch. It compares against `origin/main` and includes staged, unstaged and untracked notes. Commit the file so CI can see it. With a different base, use `node scripts/changesets.ts validate --branch-only --require-pending --since origin/your-base`. Fetch enough history for Git to find a common ancestor.
- `changeset:status` previews all pending notes and the proposed version. `pnpm changeset:check` validates all pending files and also succeeds when none exist.
- For test-only work, an internal refactor, CI, tooling or lockfile churn, explain the omission and apply `skip-changeset`. The [changeset check](../.github/workflows/changeset.yml) reads the PR labels and compares against its actual base. The [verification workflow](../.github/workflows/verify.yml) still validates all pending files.

## Changeset format

Save a file such as `.changeset/finder-folder-shortcuts.md`. Use a lowercase, hyphenated name. The example is ready to copy.

```markdown
---
type: minor
area: desktop
---

- Added Finder shortcuts that open a saved folder directly
- Fixed an issue that resulted in shortcuts losing their desktop position after a restore
```

The changeset **is** the changelog entry. `CHANGELOG.md` and the GitHub Release copy its lines word for word, written as patch notes:

- **One line per change**, starting with `Added`, `Fixed`, `Improved`, `Changed` or `Removed`. Fixes say what people saw go wrong: "Fixed an issue that resulted in …", "Fixed multiple issues with …, including:".
- One sentence, no full stop, 200 characters at most. Indent `  - ` sub-points under a line that lists rather than writing a longer line.
- About the **result**, never the implementation: "Improved how quickly Terminal HD opens", not "Memoize the disk manifest". Mention any action a user or operator must take, such as applying a D1 migration.

The [check](../scripts/lib/changesets.ts) enforces the shape. A field may carry a trailing `# comment`.

| Type | Choose it for |
| --- | --- |
| `patch` | Bug fixes, copy or visual fixes, documentation corrections |
| `minor` | New apps, workflows or compatible API additions |
| `major` | Broken public contracts, removed workflows or storage changes requiring user action |

The highest pending type determines the version bump. **Area** is the part of Terminal the change touches, and the heading its lines print under, in this order:

| Area | Heading | Covers |
| --- | --- | --- |
| `desktop` | Desktop | Terminal HD, Finder, windows, the Dock and menu bar, Trash, backups and System Maintenance |
| `shows` | Shows and Chat | The TV schedule, channels, shows and chatting with their characters |
| `dialer` | Dialer | The bulletin boards, file areas, the hunt and door games |
| `store` | Computer Store | The Computer Store, My Shelf and installing apps |
| `apps` | Apps | The apps themselves: TextEdit, Stickies, Camera, Player, VCR, the games and the rest |
| `developers` | Developers | Writing an app, running Terminal yourself, self-hosting, deploys and the guides |
| `general` | General | Anything else: the site itself, speed across the product |

A new part of Terminal gets a row here and a line in `areas` in [`release.config.ts`](../release.config.ts). Set `headline: true` on the one or two changes that matter most in a release. Their lines print first, under **Headline Changes**, instead of under their area. A PR that visibly changes two areas carries one note per area, since each file has one `area`.

Releases up to 1.1.0 used the older format, grouped by Keep a Changelog category. Their [changelog](../CHANGELOG.md) entries and [released notes](../.changeset/released/) stay as they are.

## Release maintainer workflow

Use a clean checkout with [the project toolchain](start-here.md), an authenticated GitHub CLI (`gh auth status`), permission to push branches and manage PRs and labels, and permission to create release tags. For a new installation, complete [deployment setup](#deployment-setup) first. The `prepare-release` skill runs both steps, showing each preview and asking before each `--yes`.

### 1. Preview the release

```sh
git switch main
git pull --ff-only
pnpm install --frozen-lockfile
git status -sb
git log -1 --oneline
pnpm release
```

[The release script](../scripts/release.ts) refuses any branch but a clean `main` that matches `origin/main`. Check that [Deploy Terminal](https://github.com/brandtam/terminal-bli-net/actions/workflows/deploy.yml) passed for this commit on staging. Review the proposed version and every public line, word for word. If a line reads badly, fix its `.changeset/*.md` through a normal PR first. If there are no pending changesets, there is no release to prepare.

### 2. Open and merge the release PR

```sh
pnpm release --yes
```

The script switches to `release/vX.Y.Z`, bumps `package.json`, adds the dated entry to the top of `CHANGELOG.md` (Headline Changes first, then each area in order), moves the notes to `.changeset/released/X.Y.Z/`, commits `chore(release): vX.Y.Z` and pushes, then opens a PR with `skip-changeset`. Review the diff and all checks, including `verify` and `reproduce-wasm`, even when GitHub only requires `changeset present`. Merge after review.

### 3. Verify the merged commit on staging

```sh
git switch main
git pull --ff-only
git status -sb
git log -1 --oneline
pnpm release:tag
```

[The tag preview](../scripts/release-tag.ts) finds the release commit, the newest merge on `main` that bumped the version and changed `CHANGELOG.md`, and prints the tag, that commit and the notes it will publish. It checks that the release used up every note it was cut with, that its notes match the released changesets word for word and that the tag is new. A PR merged after the release, or while the release PR was open, doesn't block the tag. Its changeset stays pending for the next release.

Compare the commit with the release PR merge on `main` and the successful **staging** run for it. The script cannot check the live site for you. Open the staging URL from `STAGING_ORIGIN`, check the version in **About Terminal** and exercise the changed workflow. Stop if the staging run failed. Never tag an unreviewed local commit.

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

[Deploy Terminal](../.github/workflows/deploy.yml) reuses [Verify Terminal](../.github/workflows/verify.yml). A staging run checks the current tip of `main`. A production run first runs `node scripts/release-notes.ts verify vX.Y.Z`: the tag must be annotated, match `package.json`, sit on a release commit whose `CHANGELOG.md` section matches its released changesets word for word, and still be the newest release on `main`. An older tag pushed after a newer release fails before any credentials are used. A passing PR alone does not deploy anything.

After verification, the [deployment script](../scripts/deploy-ci.js) runs these operations in order for the selected environment.

1. Deploy the companion Worker with the reminder agent and spend ledger.
2. Apply pending [Dialer migrations](../migrations/dialer/) to that environment's remote D1 database.
3. Deploy the web Worker and assets.

The workflow compares the live `/_app/version.json` with the SvelteKit build ID and checks that `/api/data` contains channels and bots. The build ID differs from the package version shown in **About Terminal**. Only a successful tag deployment runs the separate publish job, the one place that publishes a GitHub Release. It prints the tagged `CHANGELOG.md` section with `node scripts/release-notes.ts notes vX.Y.Z`, with no fallback to notes generated from commits, publishes a draft release of that tag if one exists and skips an already published one.

## Recovery

Find the failed step in Actions before retrying. The deployment is not atomic.

| Failure | What to check |
| --- | --- |
| Release branch pushed but no PR | Check for an existing PR. If absent, review the pushed branch and open its PR to `main` with `skip-changeset`. |
| Verification, identity or build | No Worker deployment has started in this run. Check the commit, tag, archive and failing test. A tag that is not the newest release on `main` is stale: tag the newer release instead. |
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
4. **Protect the release path.** In GitHub, restrict the `staging` environment to the `main` branch and `production` to `v*` tags. Protect tag creation, updates and deletion, allowing authorized release maintainers to create tags. Require the `changeset present` check on PRs to main, and create the `skip-changeset` label if it is missing. The kit's [one-time setup](https://github.com/brandtam/skills/blob/main/skills/setup-release-kit/SETUP.md) Part B steps 5 and 6 have the commands. If a second approval is needed before deployment, configure environment reviewers.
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
