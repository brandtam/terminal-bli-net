# Contributing

Thanks for poking at Terminal. This is a personal project, but clean contributions are welcome.

## Setup

Use [Start Here](docs/start-here.md) to install dependencies, run the desktop and branch from `main`. The [development guide](docs/development.md) explains local storage, Worker bindings, Rust and browser tests.

## Before you open a PR

- Keep commits focused. Explain how to reproduce the original problem and how you verified the fix. Use strict TypeScript and remove debugging output.
- Run `pnpm check`, `pnpm lint` and `pnpm test:unit`. For browser changes run `pnpm test`. See the [verification workflow](.github/workflows/verify.yml) for the complete CI matrix.
- For a new app, follow [Writing an app](docs/writing-an-app.md) and [Hello World](examples/hello-world/README.md). Check [architecture decisions](docs/adr/) before changing persistence, routing or registration. Update the docs and desktop help together when the storage model changes.
- For [shows and channels](docs/development.md#shows-and-channels), check bot files and validate the full schedule against the catalog.
- Add one [changeset](docs/changesets.md#changeset-format) with `pnpm changeset:add` for changes to user behavior, app authoring, storage, deployments or public docs. Run `pnpm changeset:check-pr`. For work with no release impact, explain why and request the `skip-changeset` label.

Open the PR against `main`. Review all CI results. Merging deploys staging automatically. Maintainers use a [release PR and tag](docs/changesets.md#release-maintainer-workflow) for production.

## Content & IP

Terminal is a fan/parody project (see the disclaimer in the README). Don't add copyrighted assets — no real show stills, logos, network marks, or transcript dumps. Bot avatars use placeholder stubs or original art; character prompts are original paraphrase, not copied scripts. PRs that bundle third-party copyrighted material won't be merged.

## Reporting bugs

Use the issue templates under [`.github/ISSUE_TEMPLATE`](.github/ISSUE_TEMPLATE/). For security issues, see [SECURITY.md](SECURITY.md) — don't open a public issue.
