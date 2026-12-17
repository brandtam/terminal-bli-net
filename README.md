# Terminal

[Open Terminal](https://terminal.bli.net) to explore a retro desktop in your browser. Write a note, record a clip, dial into a bulletin board or tune in to a show. The TV schedule changes every half hour. When a show is on, you can chat with its characters.

## Visit it

1. Double-click **Terminal HD** to browse files. Click the clock to change the time zone.
2. Open **Computer Store** in the Dock. Pick a box such as TV Guide, add it to the cart and check out. The store uses pretend money.
3. Open **My Shelf**, install the app and launch it from the desktop or **Terminal HD → Applications**. Try **Dialer** for the bulletin boards. It needs WebAssembly enabled in your browser.

## Keep your files

Terminal HD belongs to this browser profile and site. Production, staging and localhost each have a separate disk. The manifest, text and preferences live in localStorage. IndexedDB holds binary file bodies such as recordings.

Click the desktop to activate Finder and choose **Special → Backup Terminal HD…** before clearing site data or switching browsers. **Special → Restore Terminal HD…** replaces the destination disk. Back up that disk first. Keep exports private because they can contain conversations and recordings. Sign in again after restoring. Treat older signed-in exports as sensitive.

Online features also use servers. Chat sends messages to an AI provider. Dialer accounts, online posts and uploaded files are separate from your local disk. A backup cannot restore those server records.

## Run it yourself

Use Node 26 and the pnpm version in [package.json](package.json). From a clone of this repository:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open <http://localhost:5173> or the address Vite prints. You can use the desktop without Cloudflare credentials, AI keys or Rust. The [local development guide](docs/development.md) covers the database, live boards, chat, testing and Rust builds.

## Write an app

Start with [Hello World](examples/hello-world/README.md) or follow [Writing an app](docs/writing-an-app.md). A basic app has a window component, a manifest entry and a way to launch it. The guide covers document handlers, Store distribution and the services the desktop supplies.

## Engineering workflow

Run `pnpm start-here` for a terminal-friendly guide. Terminal uses SvelteKit for the desktop, lazy Rust WebAssembly modules for selected operations and Cloudflare Workers for online services.

| I want to…                        | Start here                                                                                                       |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Make a first contribution         | [Start Here](docs/start-here.md) · [Contributing](CONTRIBUTING.md)                                               |
| Add a show or change a schedule   | [Catalog guide](docs/development.md#shows-and-channels)                                                          |
| Trace an app launch or disk write | [Architecture](docs/terminalos-architecture.md) · [Decisions](docs/adr/)                                         |
| Change a Rust module              | [Build and verify Wasm](docs/development.md#rust-and-webassembly) · [Measurements](docs/adr/0009-hybrid-rust.md) |
| Report a vulnerability privately  | [Security policy](SECURITY.md)                                                                                   |
| See what shipped                  | [Changelog](CHANGELOG.md) · [Releases](https://github.com/brandtam/terminal-bli-net/releases)                    |

## Release

A merge to `main` deploys to staging. Each PR that changes what people see carries a changeset, a short patch note that the release copies into the [changelog](CHANGELOG.md) word for word. A release PR collects pending changesets and bumps the version. After that merge passes staging, pushing the annotated release tag starts production. GitHub Actions deploys the companion Worker, applies pending D1 migrations, deploys the web Worker and checks the build and catalog. Production success publishes the GitHub Release.

See [Changesets and releases](docs/changesets.md) for the commands, one-time setup and recovery. The [release map](docs/changeset-architecture.html) is a standalone HTML file you can open locally.

## Disclaimer

Terminal is an unofficial, non-commercial fan/parody project. The chat characters are AI parodies inspired by fictional TV characters; they are not the real people, actors, or studios, and this project is not affiliated with or endorsed by any rights holder. All trademarks and character rights belong to their respective owners.

The MIT license below covers the project's **own source code only** — not the names, likenesses, or marks of any third-party characters, shows, or networks referenced in the bundled sample content.

## License

[MIT](LICENSE.md)
