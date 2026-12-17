---
name: prepare-release
description: Cut a Terminal release from the pending changesets. Preview the version and changelog, open the release PR, then after it merges push the vX.Y.Z tag that deploys terminal.bli.net and publishes the GitHub Release. Use when the user asks to prepare, cut, ship, tag or publish a release, or to turn pending changesets into the changelog.
---

# Prepare Release

Terminal releases in two steps, each a script that is a **dry run unless given `--yes`**:
`pnpm release` (`scripts/release.ts`) and `pnpm release:tag` (`scripts/release-tag.ts`). The
scripts do the work and guard the preconditions. This skill runs them in order, shows the user
what each will do, and gets a yes before every `--yes`. The full flow is in `docs/changesets.md`
("Release maintainer workflow", "What deploys" and "Recovery").

Never edit `CHANGELOG.md`, the version, or `.changeset/released/` by hand, and never run the
underlying git steps yourself: the scripts are the release.

## Which step

A release PR that has merged but isn't tagged yet means Step 2: when the user asks to tag, ship or
publish it, or `pnpm release:tag` finds an untagged release, do the checks below and go straight
to Step 2. Otherwise start at Step 1.

## Before anything

From the repo root:

1. `git switch main && git pull --ff-only`, and check the tree is clean. Releases ship what is
   already merged. The scripts refuse any other branch, a dirty tree, or a main out of step with
   origin.
2. Deploy Terminal on main is green: `gh run list --branch main --workflow deploy.yml --limit 5`.
   If the latest run failed, say so and stop until it's fixed.
3. Staging has what is about to ship. Every merge to main deploys it (Deploy Terminal → `deploy`,
   in the `staging` environment, at the `STAGING_ORIGIN` address). Suggest the user tries it
   there first, checking **About Terminal**. Their call.

## Step 1: the release PR

1. `ls .changeset/*.md` (README.md doesn't count). None pending → stop: "There are no pending
   changesets, so there is nothing to release." Step 2 doesn't need pending notes.
2. `pnpm release` (dry run). Show the user:
   - the pending changesets,
   - the version change (`1.1.0 → 1.2.0 (minor)`): the highest type wins, major > minor > patch,
   - the changelog preview, word for word, since that is exactly what will publish.
3. If a note reads badly, fix it in its `.changeset/*.md` through a normal PR first. Don't edit
   the generated changelog.
4. Ask: "Open the vX.Y.Z release PR?" Only on a yes: `pnpm release --yes`. It makes
   `release/vX.Y.Z`, uses up the changesets (prepends `CHANGELOG.md`, bumps `package.json`, moves
   the notes to `.changeset/released/<version>/`), commits `chore(release): vX.Y.Z`, pushes and
   opens a PR labelled `skip-changeset`.
5. Check that PR's diff holds only those files, then give the user its link. They merge it once
   `verify`, `reproduce-wasm` and `changeset present` are green. Don't merge it yourself unless
   they ask.

## Step 2: the tag (production)

After the release PR has merged:

1. `git switch main && git pull --ff-only`.
2. `pnpm release:tag` (dry run). It shows the tag, the release commit it goes on and the notes.
   It refuses if main has no unreleased release commit or the tag exists (tags never move).
3. Tell the user plainly: pushing `vX.Y.Z` **is** the release. It deploys the companion Worker,
   applies pending D1 migrations and deploys https://terminal.bli.net straight away, with no
   further approval unless an environment reviewer is set. Ask: "Push vX.Y.Z and deploy
   production?"
4. Only on a yes: `pnpm release:tag --yes`.
5. Follow the deploy: `gh run watch "$(gh run list --workflow deploy.yml --event push --limit 1 --json databaseId --jq '.[0].databaseId')"`.
   When it succeeds the `publish GitHub Release` job publishes the release from the changelog
   section. Confirm with `gh release view vX.Y.Z`, that https://terminal.bli.net shows the new
   version in **About Terminal**, and that
   `pnpm exec wrangler d1 migrations list dialer-db --remote` lists no pending migrations.

## When something goes wrong

- **The release PR failed CI:** fix it on `main` through a normal PR, then close the release PR,
  delete its branch, and start Step 1 again.
- **The production deploy failed:** the tag is pushed and stays. Find the first failed step in
  the run's log, and read "Recovery" in `docs/changesets.md`: the deploy is not atomic, so earlier
  steps may be live. If it was setup (a missing secret or variable), fix it and re-run the failed
  job. If it was the code, ship a patch release. Never move or reuse a tag.
- **The deploy said the tag is stale:** a newer release merged first. Tag that one instead.
- **`release` stopped after pushing the branch** (for example `gh` failed): the branch exists on
  origin, so a re-run refuses. Open the PR by hand with the `skip-changeset` label, or delete the
  branch and re-run.

## Boundaries

- Never pass `--yes` without the user's yes for that step, in this conversation.
- Never create, move or delete tags, or publish GitHub Releases, by hand.
- Never deploy by hand. Production deploys only from a `vX.Y.Z` tag through Deploy Terminal.
- No pending changesets means no new release PR. Don't invent notes to make one.
