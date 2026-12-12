# Start Here

Run `pnpm start-here` or `pnpm run help` to print this guide. Use Node 26 and
the pnpm version declared in package.json. Run commands from the repository root.

## First Five Minutes

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the URL Vite prints (usually http://localhost:5173). Double-click Terminal HD.
Try Computer Store → My Shelf → Install to see the app lifecycle. No keys or Rust
toolchain are needed to explore. Stop Vite with Ctrl+C.

## Feature Branch Workflow

Start with a clean checkout. Replace the example branch name with your own.

```sh
git status
git switch main
git pull --ff-only
git switch -c docs/first-guide
```

Run the checks for your change. Install Chromium once before the browser suite.

```sh
pnpm check
pnpm lint
pnpm test:unit
pnpm exec playwright install chromium --only-shell
pnpm test
```

For a change to user behavior, app authoring, storage, deployment or public docs,
include one changeset for the PR. Review the note as it will appear in the release.

```sh
pnpm changeset:add
pnpm changeset:check-pr
git status --short
```

Stage the intended files, commit and push with `git push -u origin HEAD`.
Open a PR to main. See [Contributing](../CONTRIBUTING.md) for targeted checks
and [changesets](changesets.md) for the skip policy.

## Adding Apps

Follow [Hello World](../examples/hello-world/README.md) for the first window.
The [app guide](writing-an-app.md) explains manifest registration, launch paths,
documents, storage and testing.

## Release Workflow

1. Merge reviewed PRs to main. Verify the Deploy Terminal run for that commit on staging.
2. On updated main, preview with `pnpm release`. Use `pnpm release --yes` to open a release PR.
3. Review and merge it. Verify staging again and update local main.
4. Preview with `pnpm release:tag`. Verify the version and commit before authorizing production.

Follow the [release guide](changesets.md#release-maintainer-workflow) for the tag push,
production checks and recovery. The tag starts deployment.

## Docs Map

- [Development](development.md) covers local services, bot data, checks and Rust.
- [Architecture](terminalos-architecture.md) maps the desktop and Workers.
- [Decision records](adr/) explain the contracts behind the implementation.
- [Release map](changeset-architecture.html) opens locally in a browser.
