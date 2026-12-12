# Start Here

Use this when returning to the repo after time away.

```bash
pnpm start-here
```

`pnpm help` is pnpm's own built-in help, so this repo uses `pnpm start-here` and
`pnpm run help` for project help.

## First Five Minutes

Use the latest Node 26 LTS patch and the pnpm 12 release declared in `package.json`. Only Rust changes require the [Rust build tools](../README.md#run-it-yourself). See [ADR 0009](adr/0009-hybrid-rust.md) for browser parity checks.

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Open <http://localhost:5173>. No API keys are needed to boot the OS. See the README for local chat and Worker bindings.

Check the current work:

```bash
git status
pnpm test:unit
```

## Feature Branch Workflow

```bash
git fetch origin
git switch main
git pull --ff-only
git switch -c feature/<short-name>
```

Build the change, then run the relevant checks:

```bash
pnpm test:unit
pnpm lint
pnpm build
```

For release-worthy changes, add one note describing the final PR.

```bash
pnpm changeset:add
pnpm changeset:check-pr
```

Then commit, push, and open the PR:

```bash
git status
git add <files>
git commit -m "<summary>"
git push -u origin HEAD
gh pr create
```

## Adding Apps

Apps are manifest-driven. You normally do not edit OS routing code.

1. Add a zero-prop Svelte window under `src/lib/apps/<app>/`.
2. Add a `defineApp({...})` entry in `src/lib/terminalos/apps/manifests.ts`.
3. Use an exact window for fixed apps, or a prefix window plus `opens` for document handlers.
4. Add Computer Store data for store apps.
5. Run the app conformance and catalog tests through `pnpm test:unit`.

Read `docs/writing-an-app.md` for the full walkthrough.

## Release Workflow

A push to main verifies and deploys staging. Start from a clean, up-to-date main after the feature PRs merge.

```bash
git switch main
git pull --ff-only
pnpm release              # Preview the version and changelog
pnpm release --yes        # Open release/vX.Y.Z as a PR
```

Review and merge that PR. Check staging for the merged commit before pushing the production tag.

```bash
git switch main
git pull --ff-only
pnpm release:tag          # Preview the annotated tag
pnpm release:tag --yes    # Push the tag and start production deployment
```

Watch Deploy Terminal in GitHub Actions. A successful deployment and smoke check publishes the GitHub Release. See [setup and recovery](changesets.md#deployment-setup).

## Docs Map

- `docs/terminalos-architecture.md` explains the OS architecture.
- `docs/writing-an-app.md` explains how to add apps and document handlers.
- `docs/changeset-architecture.html` explains the implemented ChangeSet system.
- `docs/changesets.md` is the compact changeset and release process.
- `.changeset/README.md` documents the change-set file format.
- `docs/adr/` records load-bearing architecture decisions.
