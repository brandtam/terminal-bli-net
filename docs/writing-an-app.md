# Writing an app for Terminal

Start with [Hello World](../examples/hello-world/README.md) to add a window you can launch from the Desktop. It includes a component, the full manifest entry and the catalog test changes. See [local setup](development.md) for the toolchain. You can build a desktop app without Cloudflare credentials or a Rust compiler.

Choose the shipped example closest to your project.

| Goal | Read alongside the app’s entry in [manifests.ts](../src/lib/terminalos/apps/manifests.ts) |
| --- | --- |
| Show live OS state in one window | [Stats](../src/lib/apps/stats/StatsWindow.svelte) |
| Create a document or open an existing one | [TextEdit launch handler](../src/lib/apps/textedit/textedit-launch.ts) |
| Open a recording in a separate window | [Media Player](../src/lib/apps/player/MediaPlayerWindow.svelte) |
| Keep local progress separate from sign-in state | [Dialer persistence](../src/lib/apps/dialer/persistence.ts) |

## Register a window

Put each zero-prop window component in `src/lib/apps/<app-id>/`. Add one `defineApp(...)` to `MANIFESTS`. A fixed window needs an exact ID and `role: 'app'` to serve as the default launch target. This is the window entry from Stats, which already owns the ID `stats`.

```ts
{
	match: { kind: 'exact', id: 'stats' },
	role: 'app',
	title: () => 'Stats.app',
	size: () => ({ w: 360, h: 360 }),
	component: serverRender
		? unavailableOnServer
		: () => import('$lib/apps/stats/StatsWindow.svelte')
}
```

Keep the dynamic import behind the existing `serverRender` guard. The desktop loads the window on demand, and server rendering can skip its stylesheet. Keep large dependencies, including optional Wasm modules, out of top-level manifest imports. See [ADR 0009](adr/0009-hybrid-rust.md).

### The manifest fields

Use [TerminalAppManifest and WindowSpec](../src/lib/terminalos/apps/app-manifest.ts) for exact types.

- Give `id` a unique, stable string literal. It contributes to the `AppId` union and appears on saved disks. Set `name`, `fileName`, `description` and a library `category` of `system`, `entertainment`, `productivity` or `utilities`.
- Set `icon` for text fallback and `iconKind` for a [shared pixel glyph](../src/lib/components/PixelIcon.svelte). To supply your own artwork, also set `iconSprite` to equal-width rows using the [sprite palette](../src/lib/components/pixel-sprite.ts). The sprite takes precedence.
- Use `menus(os)` for frontmost menus and `aboutSpec` for the shared About dialog. A nonempty `aboutSpec.title` registers the app with the menu system. Open the dialog with `os.openAbout(id)`. Use `statusExtra(os)` for optional status indicators.
- Choose `isSystem`, `removable` and `desktopAliasByDefault` explicitly. Set `removable: false` to protect the app file. A Desktop alias needs a target file in Applications.

### The window spec

Each entry in `windows` supplies a `match`, a lazy `component` loader and two functions, `title` and `size`. Both functions receive `{ args, fs }` before the window mounts. Return `{ w, h }` with optional `minW` and `minH` for geometry.

- An exact match can include static `args`, as Finder does for the root and Trash.
- A prefix match parses the rest of the window ID into a named argument. Use this for per-document state.
- An exact `role: 'prefs'` window is the Preferences target. The other roles are `app`, `about` and `chrome`. Set `chromeless: true` only for windows that draw their own frame, such as Stickies.

## Making your app launchable

**System app.** Set `isSystem: true` and omit `status` and `store`. Terminal HD seeds the app on a fresh disk. Reloading a saved disk preserves its files. If you cannot find a newly added app, open the dev URL in a fresh browser profile so you can keep your regular data.

**Store app.** Set `isSystem: false`, `removable: true` and `status: 'released'`. Add a `store` field in the same manifest. For example, a utility might use this listing.

```ts
store: {
	category: 'business',
	publisher: 'Desk Tools',
	tagline: 'Count anything.',
	boxIcon: 'chart',
	back: 'Keep a running total in a small window.',
	inside: ['Counter', 'Reset button'],
	reqs: 'Terminal OS 1.1'
}
```

The aisle (`business`, `games` or `ent`) is independent of the library category. Choose a [store box glyph](../src/lib/apps/computer-store/PixelIcon.svelte). Optional fields include `sticker` and `shelfOrder`. The [store catalog](../src/lib/apps/computer-store/store-data.ts) derives boxes and aisle membership from manifests. See [ADR 0007](adr/0007-manifest-derived-store-catalog.md).

Try the full path on a fresh disk. Buy the app in **Computer Store**, install it from **My Shelf**, then open it in **Terminal HD → Applications**. Ownership puts the app on the shelf. Installation creates the app file. Use `os.launchApp(id)` for new launch surfaces so the OS can check installation and invoke custom launch behavior.

## What your component gets: AppContext

Call `getAppContext()` from `$lib/os/os-context` during component initialization. The [context type](../src/lib/os/os-context.ts) describes the available handles.

| Handle | Use |
| --- | --- |
| `os` | Launch apps, show alerts, open documents or read live state. The local desktop can appear before TV listings arrive. |
| `window` | Read `id` and `args`, call `focus()` or `close()`. Alias this handle to `appWindow` if you also use the browser’s `window`. |
| `lifecycle` | Read `focused` and `hidden` reactively. Register cleanup callbacks for timers, observers and media streams with `onCleanup`. Release resources that arrive after close, too. |
| `storage` | Store small JSON preferences with `get(key, fallback)`, `set(key, value)` and `delete(key)`. Windows of one app share these keys. |
| `fs` | Use [TerminalFS](../src/lib/terminalos/filesystem/terminal-fs.ts) for user files, app data and binary bodies. |

The `terminal.app.<app-id>.<key>` namespace is a convention. All apps share the page and can read browser storage. The optional `capabilities` field enforces no permissions.

### Saving data

For disk-backed progress, call `fs.getAppDataFolder(id)`. Use `createTextFile` or `writeText` for text and `createBlobFile` for binary data. Await mutations and check `result.ok` before using `result.value` or showing “Saved”. On failure, preserve the draft and show `result.error.message`. A concurrent tab can change the disk, so refresh stale data before retrying.

Decide which data should travel with a disk. Files participate in Terminal HD backups. Arbitrary app storage keys do **not** automatically travel. Record persistent keys in the [backup coverage registry](../src/lib/terminalos/filesystem/backup.ts), implement export and restore for portable preferences, and test a round trip. Keep credentials out of portable files and preferences. `pnpm lint:backup` checks the central persistence keys and manifest, so it cannot catch every dynamically named app key.

### Sound: `os.audio`

Use `beep()`, `blip()`, `error()` or `tone({ wave: 'pulse', freq: 220, dur: 90, gain: 0.7 })` on the [shared synth](../src/lib/os/audio.svelte.ts). Frequency is in Hz and duration in milliseconds. For continuous audio, call `os.audio.line()` from a user gesture handler. Handle a null result. Create nodes on `line.ctx`, connect to `line.out` and register cleanup to stop your sources and call `line.close()`. The OS manages master volume, mute and hidden-tab suspension.

## Opening documents (the file → window path)

Give the document window a prefix match and declare the types it opens. For example, Player already claims these types on its document window.

```ts
match: { kind: 'prefix', prefix: 'player:', arg: 'fileId' },
opens: { contentTypes: ['video/webm', 'video/mp4'], fileTypes: ['recording'] }
```

A window named `player:42` receives `window.args.fileId` equal to `'42'`. Pick an unclaimed type for your own handler. A duplicate claim throws when the [routing tables](../src/lib/os/window-host.ts) load.

Call `os.openDocument(file)`. It tries the explicit `opensWith` app’s prefix handler, the body’s content type, the file type, then the raw file ID. Keep Finder and Desktop independent of individual handlers. See [ADR 0003](adr/0003-launchservices-document-routing.md).

If launching the app itself should create or select a document, use `launch: { kind: 'custom', handler: launchMyApp }`. An app with only prefix windows has no default fixed target. Player instead declares a separate fixed launch window.

## Adding a server endpoint

Put routes under `src/routes/api/<app-id>/` and server logic in `src/lib/server/<app-id>/`. Verify credentials, permissions and inputs on the server. A client’s install state cannot authorize a request. Design the app to remain usable when the endpoint is unavailable. See [ADR 0008](adr/0008-app-owned-api-routes.md) for binding names, Durable Object exports and cron registration. Keep staging resources separate from production.

## Look and feel

Use [brand tokens](../src/lib/themes/brand.css) for color, spacing and typography. Use the display face for chrome, the UI face for controls and the body face for terminal text. For aligned character cells, disable font ligatures. Use square corners and stepped motion.

## Test it

Update the expected ID lists in [app-catalog.test.ts](../src/lib/terminalos/apps/app-catalog.test.ts) as described in [Hello World](../examples/hello-world/README.md). The conformance tests check every registered window and sprite. The zero-OS-edit test uses a separate fixture to exercise the host. Add tests for your own interactions, failure paths and data.

```bash
pnpm check
pnpm test:unit
pnpm lint:backup
pnpm lint
pnpm test
```

See [development](development.md) for browser test setup, [TerminalOS architecture](terminalos-architecture.md) for host behavior and [the contribution guide](../CONTRIBUTING.md) for changesets and pull requests.
