# TerminalOS Architecture

Terminal runs a desktop inside one SvelteKit page. Finder and the installed apps use a local disk. The TV catalog, chat, reminders and shared Dialer boards use Cloudflare Workers. Start with [Writing an app](writing-an-app.md) for a walkthrough or follow a request below to find the code that owns it.

## Layer map

| When you want to change… | Start here |
| --- | --- |
| Desktop startup, icons, drag and drop | [Desktop.svelte](../src/lib/components/Desktop.svelte) |
| Window state, launch policy, menus and system dialogs | [OsApiClass](../src/lib/os/os-api.svelte.ts) and [MenuBar](../src/lib/components/MenuBar.svelte) |
| App declarations, windows and store listings | [Manifest types](../src/lib/terminalos/apps/app-manifest.ts) and [MANIFESTS](../src/lib/terminalos/apps/manifests.ts) |
| File operations, undo, disk watchers and installation | [TerminalFS](../src/lib/terminalos/filesystem/terminal-fs.ts) |
| Browser preferences and backup coverage | [Persistence helpers](../src/lib/persistence.ts) and [backup registry](../src/lib/terminalos/filesystem/backup.ts) |
| Server requests, scheduled jobs and Durable Objects | [API routes](../src/routes/api/), [web Worker](../src/worker/) and [companion Worker](../workers/reminder-agent/src/index.ts) |

## Startup

1. Desktop opens Terminal HD. Only an absent manifest starts a new disk. A read or validation error stops startup and offers a retry, preserving the stored data.
2. The OS restores preferences and saved windows. It drops unknown window IDs and windows for uninstalled store apps. A first visit with no restored windows opens Welcome. Only first visits wait for the skippable startup animation.
3. [Guide loading](../src/lib/os/guide-catalog.ts) runs independently of local windows. A tab can reuse a validated catalog from `sessionStorage` for the same build. Otherwise it fetches `/api/data`. A failed request leaves Finder usable and TV Guide offers a retry.

A fresh desktop loads no WebAssembly. Restoring a saved Dialer window can load its module on startup.

## App manifest contract

[ADR 0004](adr/0004-manifest-driven-app-architecture.md) defines the manifest as the source for app identity. [The catalog](../src/lib/terminalos/apps/app-catalog.ts) derives library entries, menus, icons, window ownership and launch strategies. Code uses a closed `AppId` union derived from manifests. Disk records accept strings so older installations can still contain retired IDs.

### App lifecycle

- **Listing.** The Computer Store derives boxes and shelves from each manifest's `store` block. Aisle presentation stays in [store-data.ts](../src/lib/apps/computer-store/store-data.ts). See [ADR 0007](adr/0007-manifest-derived-store-catalog.md) for listing and sprite checks.
- **Ownership.** System apps are always owned. The Computer Store handles purchases and returns through `volume.ownedApps`.
- **Installation.** My Shelf installs an app file in Applications and optionally creates a Desktop alias. The presence of an app file identifies an installation. `TerminalFS.installApp()` checks the catalog and duplicate installations. The purchase policy belongs to the UI.
- **Launch.** Call `os.launchApp(appId, payload)`. It checks installation for store apps and opens the default exact app window or calls the manifest's custom handler. TextEdit, Stickies and Chatrbot use custom handlers. A launch strategy of `none` does nothing. The Dock lists installed apps by ID, including apps with custom handlers. Direct `os.openWindow(id)` calls also enforce installation.

### Window host

`matchWindow(id)` searches specs in manifest order. An exact match can supply static arguments. A prefix match passes the entire suffix under the key named by `match.arg`. [WindowHost](../src/lib/components/WindowHost.svelte) resolves the window, sets context and lazy-loads a zero-prop Svelte component. On unmount it runs registered cleanup callbacks and drops the cached resolution.

`getAppContext()` supplies `os` (including shared audio), `fs`, a window handle with `args`, `focus()` and `close()`, lifecycle hooks, app storage and the public Turnstile site key. All apps share a page. The storage namespace prevents accidental collisions but offers no isolation. `capabilities` is reserved. See [ADR 0006](adr/0006-app-context-services.md).

## Document routing

Desktop and Finder use [openFilesystemNode](../src/lib/os/filesystem-open.ts) to resolve aliases and classify the target.

- **Folder.** `os.openFolder(id)` addresses `finder:<folderId>` or `trash`. Finder passes `replaceWindowId` to navigate in place or focus an existing destination. Desktop can open a separate window.
- **App file.** `os.launchApp()` applies the launch policy above.
- **Document.** `os.openDocument()` calls [resolveOpenTarget](../src/lib/os/window-host.ts). It tries a prefix handler declared by `opensWith`, then the body's content type, the file type and finally the raw file ID. If no window claims the resulting ID, the OS shows an alert.

For example, Recorder creates a clip and Player opens it in `player:<fileId>`. The creator's `appId` does not select a document handler. Declare `opens` on the handler's window. Duplicate type claims fail at module load. See [ADR 0003](adr/0003-launchservices-document-routing.md).

## Filesystem and storage

Terminal HD keeps the volume, node graph and inline text under `terminalos.manifest` in localStorage. [IndexedDB](../src/lib/terminalos/filesystem/storage/indexeddb-adapter.ts) holds immutable blob bodies and a transactional byte total. Copies can share a body until a file replaces it. Garbage collection preserves references from both live nodes and undo state.

- **Save.** TerminalFS snapshots a batch, checks the stored revision, writes queued bodies, then commits the manifest. A failed commit rolls the batch back. Ordinary edits wait for an active save. A stale tab refreshes after rejection. Web Locks serialize writers across tabs where supported. See [ADR 0002](adr/0002-blob-body-lifecycle.md).
- **Export.** The OS supplies tweaks, conversations, timezone and window layout. A backup can contain private chat history. Device logins and sound settings stay local. New app storage keys need a deliberate backup decision.
- **Restore.** Preview and restore validate the disk graph and body data before replacing the disk. The OS applies included preferences after the filesystem succeeds. A restore replaces the entire volume and rotates the local login scope. Returned storage errors trigger rollback, but a browser crash can interrupt the two-store operation. Keep the original backup. See [ADR 0001](adr/0001-restore-command-atomicity.md).

## Browser compute

[Rust crates](../crates/) compile to [generated browser modules](../src/lib/generated/). Dialer uses Rust for navigation decisions and loads its CGA dither and PNG encoder for image work. TypeScript keeps input, Unicode text, rendering, credentials and I/O. Dialer requires WebAssembly. [Backup codecs](../src/lib/terminalos/filesystem/storage/base64.ts) prefer native typed-array methods, can load Rust for encoding and validation, and retain browser fallbacks. Disk graph validation stays in TypeScript. [ADR 0009](adr/0009-hybrid-rust.md) records the measurements.

## Workers and trust boundaries

The [web Worker entry](../src/worker/index.ts) delegates HTTP to SvelteKit, re-exports Durable Objects and dispatches scheduled work. [ADR 0008](adr/0008-app-owned-api-routes.md) specifies route ownership.

- **Dialer.** [Dialer routes](../src/routes/api/dialer/) use [server-side handlers](../src/lib/server/dialer/) for D1 records, R2 image bodies and board Durable Objects. The server verifies credentials independently of local installation. A board socket uses a single-use ticket scoped to the board and issuing session, valid for 30 seconds. Device credentials stay out of portable progress. The deployed moderation default is `hold`.
- **Chat.** The [chat route](../src/routes/api/chat/+server.ts) checks the schedule, rate limit and Turnstile gate before requesting budget. The `SPEND_LEDGER` service binding reaches the companion Worker's global ledger Durable Object. A production outage of the ledger blocks new spend. See [ADR 0005](adr/0005-exact-spend-enforcement.md) and the [cost glossary](../CONTEXT.md).
- **Reminders.** `REMINDER_SERVICE` reaches the same companion Worker for subscriptions and confirmation. The companion manages reminder state and sends email. Its service bindings and secrets are separate from the browser app.

## Verification

[App tests](../src/lib/terminalos/apps/) check catalog consistency, launch behavior and API ownership. [Window tests](../src/lib/os/window-host.test.ts) cover handler selection. [Browser tests](../tests/) exercise installation, document opening, warm startup, multiple tabs and storage failures. Follow the [development guide](development.md) for local commands and the [release guide](changesets.md) for staging and production.
