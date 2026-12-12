# Local development

Start in a clone of the repository. Use Node 26 from [.node-version](../.node-version) and the pnpm version in [package.json](../package.json). Check with `node -v` and `pnpm -v`. The ordinary build verifies the shipped WebAssembly files. You only need Rust to change or independently reproduce them.

## Choose a local server

| What you want to exercise | Run from the repository root | What to expect |
| --- | --- | --- |
| Desktop, app windows and menus | `pnpm install --frozen-lockfile`, then `pnpm dev` | Vite with hot reload, usually on port 5173. No provider keys needed. |
| Dialer API with local data | Apply local migrations below, then `pnpm dev` | Local D1, R2 and KV. Vite cannot host the board Durable Object. |
| Live board sockets and the bundled Worker | Apply local migrations, then `pnpm build && pnpm preview` | Wrangler runs locally on port 4173. Rebuild after source changes. |
| Automated full-stack check | `pnpm build && pnpm smoke:worker` | A local Miniflare test with migrated D1 and simulated Turnstile. No live accounts needed. |

Stop servers with Ctrl+C. A different port, hostname or browser profile has its own Terminal HD. Use a disposable profile for a first-run test. Clearing site data erases the local disk. See [backup instructions](../README.md#keep-your-files).

### Dialer database

Run this once for a fresh local database and again when a migration lands.

```sh
pnpm exec wrangler d1 migrations apply dialer-db --local
```

Use the default local state directory for both migration and preview. The Playwright suite uses a separate directory and starts its own preview server, so free port 4173 first. Do not use `--remote` for development. Keep new schema work in one migration per PR under [migrations/dialer](../migrations/dialer/). Leave released migrations intact.

Install Dialer from Computer Store via My Shelf. WebAssembly must be enabled. A successful launch only tests the client. Use the Worker smoke test to check the server. Registration and chat require a working Turnstile pair outside Vite development. Serving a production bundle on localhost does not bypass those checks.

### Chat and reminders

Most contributors can use the tests without any credentials. The [environment reference](../.env.example) groups settings by Worker. To exercise a live provider, use dedicated development credentials and expect billable requests.

1. In the repository root, put one provider key in a gitignored `.dev.vars` file. Use `OPENAI_API_KEY` or `ANTHROPIC_API_KEY`. Keep secrets out of public variables and PRs.
2. In your local [web Worker config](../wrangler.jsonc), temporarily add the **name** of that provider key to the existing `secrets.required` list. For example, use `"required": ["TURNSTILE_SECRET", "OPENAI_API_KEY"]` for OpenAI. Keep the value only in `.dev.vars`. Wrangler filters out undeclared provider keys, so the file alone is insufficient. Keep this edit out of commits and undo just that addition after testing. Check `git diff -- wrangler.jsonc` before staging changes.
3. Start the companion Worker in a separate terminal from the repo root. It hosts the spend ledger and reminder agent.

   ```sh
   pnpm exec wrangler dev --local --config workers/reminder-agent/wrangler.jsonc --port 8788
   ```

4. Start or restart `pnpm dev` in another terminal. Open TV Guide and choose an airing show. If the ledger is unavailable, check the companion terminal and the `SPEND_LEDGER` binding. The checked-in web configuration requires that service even when you have a provider key. Leave spend enforcement enabled.
5. For reminder work, use the [companion tests](../workers/reminder-agent/test/) first. Real confirmation links require a separate companion `EMAIL_SECRET`, matching content and confirmation URLs, and a configured sender. The checked-in companion URLs point at production. Use isolated test destinations and local overrides before trying delivery.

[Web Worker configuration](../wrangler.jsonc) defines the service bindings and default models. [Companion configuration](../workers/reminder-agent/wrangler.jsonc) defines the email binding and spend ceilings. The [deployment guide](changesets.md#deployment-setup) separates Worker secrets from GitHub deployment tokens. Dialer moderation defaults to `hold`, so new community content can stay hidden. Automated text review requires `DIALER_MODERATION=live`, an Anthropic key and the moderation counter. Require `ANTHROPIC_API_KEY` in the web Worker’s `secrets.required` when enabling live review. Images and text over 6,000 characters stay held.

## Shows and channels

Use [a show directory](../bots/seinfeld/) and [a channel](../channels/ch1-beacon.json) as schema examples. Write original descriptions, prompts and artwork. Keep the [content policy](../CONTRIBUTING.md#content--ip) in mind.

1. Put the show metadata in `bots/<slug>/_meta.json`. Include the episode list. Each season and episode pair must be unique within the show.
2. Add one JSON file per character with a globally unique ID and a `group` matching the show slug. The prompt needs `# Character`, `# Voice`, `# Examples` with a `User:` exchange, and `# Format`. Images served under `/bots/` belong in [static/bots](../static/bots/).
3. Edit `channels/<channel>.json`. Each day has 48 consecutive half-hour slots. Slot 0 starts at midnight in the selected time zone. Every slot needs a valid `showSlug`, `season` and `episode`. A null slot is invalid.
4. Run both checks. The linter checks character and group files. The catalog tests load the real data and check relationships across files.

```sh
pnpm lint:bots
pnpm exec vitest run src/lib/server/content-catalog.test.ts
```

Open `/api/data` on your local server. Look for your channel and public character fields. The [catalog loader](../src/lib/server/content-catalog.ts) omits prompts from this response. Open TV Guide in a fresh tab to avoid a cached listing. Check the current half hour against the desktop clock.

## Verification

| Change | Useful checks |
| --- | --- |
| Any PR | `pnpm check`, `pnpm lint`, `pnpm test:unit`, `pnpm build` |
| Browser behavior | `pnpm exec playwright install chromium --only-shell` once, then `pnpm test` |
| Storage or preferences | `pnpm lint:backup` plus the filesystem and browser tests. Update the [backup registry](../src/lib/terminalos/filesystem/backup.ts) for new keys. |
| Worker bindings | `node scripts/smoke-dev.mjs` for the Vite adapter, then `pnpm build && pnpm smoke:worker` |
| Release notes | `pnpm changeset:check-pr` on a branch with a pending note |

The [CI workflow](../.github/workflows/verify.yml) has the full matrix. Unit tests include workerd projects. The browser suite builds the app and measures warm Finder readiness and initial transfer size.

## Rust and WebAssembly

Svelte owns the windows. Rust covers Dialer transitions, CGA image processing and part of the backup codec. A normal desktop boot does not fetch these modules. See [ADR 0009](adr/0009-hybrid-rust.md) for the boundaries and benchmark methodology.

With rustup installed, run these commands from the repository root. The [toolchain file](../rust-toolchain.toml) selects Rust, Clippy, rustfmt and the Wasm target.

```sh
rustup show active-toolchain
cargo install wasm-bindgen-cli --version 0.2.130 --locked
cargo fmt --all --check
cargo clippy --locked --workspace --all-targets -- -D warnings
cargo clippy --locked --workspace --target wasm32-unknown-unknown -- -D warnings
cargo test --locked --workspace
```

After changing a crate or generator input, run `pnpm wasm`. Commit [generated modules](../src/lib/generated/) and [wasm.lock](../wasm.lock) together with the source. Never edit the hashes by hand. Produce release artifacts on macOS ARM64. There, `node scripts/build-wasm.js --rebuild` checks byte equality. Linux can produce different bytes and CI exercises its local rebuild separately.

For performance work, install Chromium, make sure baseline commit `5b4f585` exists locally, then run `pnpm build && pnpm bench:port`. Compare like hardware and browsers.
