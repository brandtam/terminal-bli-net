# Changeset and Release Process

Terminal uses the shared release kit. Its four scripts under `scripts/` and `scripts/lib/` stay identical to the kit assets. The kit ends at the annotated tag. GitHub Actions owns staging, production and GitHub Releases.

## Why This Exists

Git commit history is written for developers. A changelog is written for humans
trying to understand what changed between releases. Terminal needs both:

- Git history preserves implementation steps.
- Changesets preserve release intent at PR time.
- `CHANGELOG.md` preserves public release history.
- Git tags and GitHub Releases preserve immutable release snapshots.

## File Layout

```text
.changeset/
  README.md
  add-some-feature.md          # pending release note
  released/
    1.1.0/
      previous-feature.md      # archived release note
CHANGELOG.md                   # generated and edited public ledger
scripts/changesets.mjs          # CLI entry point
scripts/lib/changesets.mjs      # parser, validator, versioning, changelog writer
```

## PR Author Workflow

1. Build the feature or fix.
2. Ask the agent to write or update one changeset for the PR:

```text
$write-change-set
```

3. Run `pnpm changeset:check-pr` when the PR is release-worthy, or
   `pnpm changeset:check` for a general validation pass.
4. Include the changeset in the PR.

Manual fallback:

```bash
pnpm changeset:add
```

or create the file manually in `.changeset/`.

The changeset should describe the final state of the PR, not every intermediate
step. If the PR changes while under review, update the same changeset.

## Reviewer Workflow

Reviewers should check:

- A visible behavior change has a changeset.
- The `type` matches the SemVer impact.
- The `category` will land in the right changelog section.
- The first line is clear to someone who did not read the diff.
- Storage, backup, restore, document routing, or app/add-on contract changes also
  update docs and in-app copy where needed.

For internal-only work explain the omission and apply the `skip-changeset` label. The changeset check reads live labels. The normal verification job still validates all pending notes.

For PRs marked `major`, `minor`, or `patch`, use:

```bash
pnpm changeset:check-pr
```

That command validates branch-local changesets and fails if none are present.

It compares the branch against `origin/main`, so that ref must exist locally —
run `git fetch origin` first. On a shallow clone, a fork, or a remote not named
`origin`, the diff cannot resolve and the command fails even when a valid
changeset is present. When this workflow runs in CI, fetch enough history (or
point it at the right base ref) before calling `check-pr`.

## Release Maintainer Workflow

1. Merge feature PRs. Each push to main runs verification and deploys staging. Check staging before preparing the release.
2. From clean main matching origin/main, run `pnpm release`. Review all pending notes and the highest SemVer bump. Run `pnpm release --yes` to open `release/vX.Y.Z` with the version bump, changelog and archived changesets. GitHub CLI needs push, PR and label access. This PR carries `skip-changeset` because it consumes the notes.
3. Review and merge the release PR. Switch back to main, pull with `git pull --ff-only` and confirm staging passed for that commit. If more changesets landed, prepare the next release PR before tagging.
4. Run `pnpm release:tag` for a dry run. Check the commit and version. **`pnpm release:tag --yes` pushes the annotated tag and starts production.** Never move a published tag.

Deploy Terminal reuses the full verification workflow. A tag must be annotated, match the package version, point to main history and have an archived release with no pending notes. Each environment serializes deployments. The companion goes first so the spend ledger is ready before the web Worker uses it. Wrangler applies pending D1 SQL before deploying the web Worker. The live check compares the built SvelteKit version with `/_app/version.json` and checks the catalog at `/api/data`. Only a successful production deploy publishes the matching changelog section, in a separate job with write access and no Cloudflare credentials.

## Deployment setup

Complete these steps before merging the pipeline.

- Turn off any Workers Builds production deployment on main, including any separate companion deployment. Keep branch previews isolated from production data. Direct Wrangler deployments bypass the release checks.
- Create GitHub environments `staging` (main branch only) and `production` (version tags only). Protect `v*` tags against unauthorized creation, updates and deletion. Require the `changeset present` check on PRs.
- In each environment set secrets `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. Scope the token to the target account and resources for both Worker deployments, bindings and D1 migrations. Use separate credentials. Keep Worker runtime secrets in Cloudflare.
- Production uses the checked-in Wrangler configs, `dialer-db`, `dialer-files` and `https://terminal.bli.net`. Provision the staging D1 database `dialer-db-staging`, R2 bucket `dialer-files-staging` and a separate KV namespace. Staging uses `terminal-bli-net-staging` and `terminal-reminder-agent-staging` with their own Durable Objects. The companion is service-only.
- Set staging environment variables `STAGING_D1_ID`, `STAGING_KV_ID`, `STAGING_ORIGIN` (the staging Worker's public HTTPS origin without a trailing slash), `STAGING_TURNSTILE_SITE_KEY` and `STAGING_EMAIL_RECIPIENT` (one approved test mailbox). Staging reminder links and the catalog point to staging. Email delivery is restricted to the test address.
- Provision a distinct `EMAIL_SECRET` on each companion. On each web Worker configure `TURNSTILE_SECRET` matching its public key and hostname, plus provider keys for chat. Verify Turnstile and check reminder sender authorization separately. Never copy production sessions, databases or secrets into staging.

## Recovery

Check the failed Actions step before retrying. An earlier successful Worker deployment or D1 migration remains applied. Keep SQL additive and compatible with the previous Worker. Re-run failed jobs for the same commit after resolving an infrastructure issue. Existing GitHub Releases are skipped. Fix application or schema issues through a new patch release. Avoid rolling back to a Worker that accepts legacy portable login tokens.

## Changeset Format

```markdown
---
type: minor
category: Added
issue: #123
---

Add folder-addressable Finder windows

- Desktop folder aliases now open the folder the user clicked.
- Existing Finder and Trash window ids remain compatible with saved layouts.
```

The first body line becomes the changelog summary. Remaining lines are kept
as details.

## SemVer Policy

Terminal's public surface includes user workflows, browser persistence behavior,
backup/restore behavior, the app manifest contract, AppContext, document routing,
deployment expectations, and documented app-author APIs.

Use `major` for:

- Breaking app/add-on manifest or AppContext contracts.
- Storage or backup format changes that require user action or cannot be safely
  restored.
- Removed public workflows or released apps.
- Dropped documented browser/runtime support.

Use `minor` for:

- New apps, windows, document handlers, menus, settings, or workflows.
- Backward-compatible app/add-on contract additions.
- Deprecations that warn before removal.
- Substantial visible improvements.

Use `patch` for:

- Bug fixes.
- Security fixes that preserve public contracts.
- Visual, copy, or browser compatibility fixes.
- Runtime/dependency fixes that preserve behavior.

## Changelog Policy

`CHANGELOG.md` is the public release ledger. Keep entries reverse chronological.
Each version should include a date and only the sections that have content.

Preferred sections:

- `Added`
- `Changed`
- `Deprecated`
- `Removed`
- `Fixed`
- `Security`
- `Migration Notes`
- `Known Issues`
- `Upgrade Notes`

## Source References

The workflow is tailored for this repository and informed by:

- [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
- [Semantic Versioning](https://semver.org/spec/v2.0.0.html)
- [GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)
- [GitHub generated release notes](https://docs.github.com/en/repositories/releasing-projects-on-github/automatically-generated-release-notes)
- [Changesets concepts](https://github.com/changesets/changesets/blob/main/docs/intro-to-using-changesets.md)
