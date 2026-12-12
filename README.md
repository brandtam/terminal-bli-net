# Terminal

A retro desktop you visit in a browser. It looks like what the inside of a computer looked like before screens got slick — striped title bars, chunky icons, draggable windows.

Open TV Guide to see what's on. Channels run shows on a schedule like mid-80s cable. If a show is airing, you can chat with the characters — they know what episode they're in.

Built with SvelteKit, deployed on Cloudflare Workers.

## Visit it

It's live at **[terminal.bli.net](https://terminal.bli.net)** — open it and poke around. Drag windows, open the TV Guide, dig through Terminal HD. Nothing to install.

## Run it yourself

You don't have to use the hosted version. Use the latest Node 26 LTS patch and the pnpm 12 release declared in `package.json`. The checkout includes verified browser modules.

```bash
pnpm install --frozen-lockfile
pnpm dev          # http://localhost:5173
```

Wrangler follows its stable release channel. The Cloudflare adapter stays on the 8.x line that accepts our separate adapter configuration and custom Worker entry. TypeScript stays on the version supported by typescript-eslint.

Dev, check, unit tests and production builds verify the Rust sources and checked-in modules against `wasm.lock`. For Rust changes install rustup, then run `cargo install wasm-bindgen-cli --version 0.2.130 --locked` from this checkout. Run `pnpm wasm` after edits. Generate release artifacts on macOS ARM64, where CI checks byte equality, and commit `src/lib/generated` and `wasm.lock` together. Linux builds can produce different bytes with the same tool versions. See [ADR 0009](docs/adr/0009-hybrid-rust.md) for measurements and verification.

No API keys are needed to boot the desktop. Vite emulates KV, D1 and R2 locally. Run `pnpm exec wrangler d1 migrations apply dialer-db --local` before testing database-backed Dialer routes. For live board sockets use `pnpm build && pnpm preview` because Vite cannot host the board Durable Object. Chat also needs a provider key and the local reminder Worker for spend enforcement.

## Coming back later

Run the project help command:

```bash
pnpm start-here
```

It prints the branch, PR, change-set, and release workflow, plus the docs map.
`pnpm help` is pnpm's own help, so this repo also exposes the same guide as
`pnpm run help`.

## Engineering workflow

The normal loop is:

1. Branch from `main`.
2. Build the feature or fix.
3. Run the relevant checks.
4. Open a PR.
5. Add a change set before merge when the PR is release-worthy.
6. Merge PRs into `main`.
7. Prepare a release from accumulated change sets.

```bash
git fetch origin
git switch main
git pull --ff-only
git switch -c feature/<short-name>
pnpm test:unit
pnpm lint
pnpm build
```

Before merging a release-worthy PR, use the agent skill:

```text
$write-change-set
```

When enough PRs have merged and you are ready to release:

```text
$prepare-release
```

Codex skills use `$skill-name`, not slash commands.

## Useful commands

| Task                        | Command                               |
| --------------------------- | ------------------------------------- |
| Project orientation         | `pnpm start-here`                     |
| Start dev server            | `pnpm dev`                            |
| Type and Svelte checks      | `pnpm check`                          |
| Unit tests                  | `pnpm test:unit`                      |
| Browser tests               | `pnpm test`                           |
| Lint and format check       | `pnpm lint`                           |
| Production build            | `pnpm build`                          |
| Preview pending change sets | `pnpm changeset:status`               |
| Validate current PR note    | `pnpm changeset:check-pr`             |
| Preview release mutation    | `pnpm changeset:version -- --dry-run` |
| Consume change sets         | `pnpm changeset:version -- --yes`     |
| Cloudflare deploy           | `pnpm deploy-cloudflare`              |

## Write an app

Apps are first-class here. Adding one is a single manifest entry plus a zero-prop Svelte component — you never edit OS code.

Clone the **[Hello World example](examples/hello-world/)** to get a working app on your desktop in a few minutes, or read **[Writing an app](docs/writing-an-app.md)** for the full walkthrough — every manifest field, the context your component receives, and the document-handler pattern.

The short version:

1. Add a zero-prop Svelte window under `src/lib/apps/<app>/`.
2. Add a `defineApp({...})` entry in `src/lib/terminalos/apps/manifests.ts`.
3. Use a fixed window for normal apps, or a prefix window plus `opens` for document handlers.
4. Add Computer Store data for store apps.
5. Run the app conformance and catalog tests through `pnpm test:unit`.

## Architecture docs

- [TerminalOS architecture](docs/terminalos-architecture.md) maps the browser OS layers, storage model, window host, app manifest/add-on contract, and current follow-ups.
- [Start Here](docs/start-here.md) is the command-line workflow guide printed by `pnpm start-here`.
- [ChangeSet Architecture](docs/changeset-architecture.html) describes the implemented change-set system, agent skills, release commands, archived notes, tags, and GitHub Releases.
- [Feature-readiness PRD](docs/prd/terminalos-feature-readiness.md) defines the remaining work before the next app/game push.
- [Changeset and release process](docs/changesets.md) explains how release-worthy PRs become changelog entries, version bumps, tags, and GitHub Releases.
- [ADRs](docs/adr/) record load-bearing decisions, including manifest-driven apps, LaunchServices document routing, backup/restore atomicity, and blob body lifecycle.

Terminal HD stores its filesystem manifest and preferences in localStorage, with binary file bodies in IndexedDB. Clearing browser site data removes both; use the in-OS backup/restore flow before clearing storage.

## Deploy

`pnpm deploy-cloudflare` builds the main Worker, applies all pending remote Dialer D1 migrations without prompting, then deploys the Worker. A build or migration failure stops the command. Use `pnpm deploy-cloudflare:dry` to build and check the bundle without changing D1 or publishing. A failed Worker upload leaves successful migrations in place, so keep migrations compatible with the previous Worker.

For Workers Builds, set the **build command** to `pnpm build` and the **production deploy command** on `main` to `pnpm run deploy-cloudflare:production`. Give the production build token D1 write access. Keep the preview command separate. Plain `wrangler deploy` bypasses the D1 step. PR verification applies SQL only to a local simulator.

Secrets (`ANTHROPIC_API_KEY`, optionally `OPENAI_API_KEY`, `TURNSTILE_SECRET`) are set via `wrangler secret put`. The KV namespace is bound in `wrangler.jsonc` — self-hosters swap in their own id from `wrangler kv namespace create KV`.

### Hybrid build rollout

Workers Builds needs only the Node and pnpm versions above. Run `pnpm build` then `pnpm preview` to exercise the packaged Worker locally with remote bindings disabled.

Before sending traffic to the new main Worker (before merge if main deploys automatically):

1. Confirm the production deploy command above is configured to apply `0009_dialer_tickets_and_lookup.sql`. For a first rollout using a different command, apply it separately with `pnpm exec wrangler d1 migrations apply dialer-db --remote`.
2. Deploy the companion first with `pnpm exec wrangler deploy --config workers/reminder-agent/wrangler.jsonc`. The service bindings route requests to its deployed version.
3. Verify that `PUBLIC_TURNSTILE_SITE_KEY` and the required `TURNSTILE_SECRET` form a working pair for chat and registration.

Keep new Dialer schema changes in one migration per PR. Leave released migrations intact. The combined 0009 uses a fresh filename and accepts databases with either draft migration already applied.

Dialer moderation defaults to `hold`. To enable automated review set `DIALER_MODERATION` to `live`, provision `ANTHROPIC_API_KEY` and add it to `secrets.required`. Images and text over 6,000 characters stay hidden pending manual review. Switch all traffic to the new Worker together. It rejects pre-upgrade session digests, including tokens in old exports. Callers sign in once again. Old Workers, including a rollback, can still accept old credentials until those rows expire. Keep prior backups private.

Dialer requires browser WebAssembly for its state machine and image uploads. A browser policy disabling WebAssembly prevents Dialer from launching. The desktop and backup codecs remain usable.

## Release notes

Release-worthy PRs include one `.changeset/*.md` file. The agent-first workflow is:

```text
$write-change-set
```

For manual validation, preview pending release notes with:

```bash
pnpm changeset:status
```

For release-worthy PRs, validate the branch-local changeset with
`pnpm changeset:check-pr`.

When preparing a release, use:

```text
$prepare-release
```

For manual release preparation, run `pnpm changeset:version -- --dry-run`, then
`pnpm changeset:version -- --yes` from a clean working tree. Consumed changesets
are archived under `.changeset/released/<version>/`.

## Disclaimer

Terminal is an unofficial, non-commercial fan/parody project. The chat characters are AI parodies inspired by fictional TV characters; they are not the real people, actors, or studios, and this project is not affiliated with or endorsed by any rights holder. All trademarks and character rights belong to their respective owners.

The MIT license below covers the project's **own source code only** — not the names, likenesses, or marks of any third-party characters, shows, or networks referenced in the bundled sample content.

## License

[MIT](LICENSE.md)
