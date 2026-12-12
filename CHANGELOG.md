# Changelog

All notable changes to Terminal will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
this project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 1.1.0 - 2026-12-12

### Added

Add an archived changeset and changelog workflow

- Add a repo-native `pnpm changeset` CLI for creating, validating, previewing, and consuming release notes.
- Author each changeset with a `type`, a `category`, and optional `pr` and `issue` references.
- Add `pnpm start-here` and `pnpm run help` so returning maintainers can rediscover the branch, PR, change-set, and release workflow from the terminal.
- Generate Keep a Changelog-style release entries from pending `.changeset/*.md` files.
- Archive consumed changesets under `.changeset/released/<version>/` so release-intent notes remain inspectable after a changelog entry is created.
- Document PR author, reviewer, and release maintainer responsibilities for the new workflow.

---

Make the AppContext seams real: OS audio at `os.audio`, a working lifecycle handle, and per-app storage

- Add an OS-owned voice layer at `os.audio` — one shared, lazily-created AudioContext with era-correct synthesized voices (`beep`, `blip`, `error`, and a low-level `tone` supporting square/pulse/triangle/noise). It unlocks on the first user gesture, suspends whenever the tab is hidden, and honors one persisted OS-level mute/volume setting; no audio assets, and apps never guard a sound call.
- Alert dialogs now play the system error buzz and menu-bar picks a short blip, both behind the mute setting.
- Activate `lifecycle` on AppContext: `onCleanup(cb)` runs OS-owned teardown when a window closes (catching what components forget), and reactive `focused`/`hidden` let apps pause work on blur or when the tab hides.
- Activate `storage` on AppContext: a small per-app key-value handle (`get`/`set`/`delete`) namespaced `terminal.app.<appId>.<key>` in localStorage. Scoping is by convention, not a sandbox — no security claim. `capabilities` stays a reserved seam.
- Document the contracts in ADR 0006 and the "Writing an app" guide.

---

`os.audio.line()`: a raw line into the OS audio layer for apps that outgrow the chip voices

- Apps whose sound is the product — continuous tones, scheduled frequency sweeps, filtered noise — can take `os.audio.line()` instead of minting their own context: the one shared `AudioContext` plus a fresh `GainNode` routed under the master gain, so the OS mute/volume setting and hidden-tab suspend govern the app's whole graph for free. `close()` detaches it on window close; the call returns `null` before the first user gesture. The chip voices (`beep`/`blip`/`error`/`tone`) stay the default vocabulary. Documented in ADR 0006 (amended) and the "Writing an app" audio guide.
- The "Writing an app" type notes gain a rendering gotcha: column-aligned text in VT323 needs `font-variant-ligatures: none` — the font ships `fi`/`fl`/`ff` ligatures that collapse two characters into one cell and silently skew ASCII boxes.

---

The Dialer is live — file areas, the hunt, a door game, node chat, moderation, and the release

- **The whole town answers now.** Three public boards — The Rusty Diskette (555-2323), Night Circuit (555-8008), and The Foundry (555-4477) — each with their own sysop, boards, files, and voice, plus a fourth number nobody posts. Dial the breadcrumb chain (Grapevine post → Night Circuit → the scanlog → The Foundry → wf-7's ghost-site story → a credential) and it terminates at PROJECT LODESTONE: a DOE seismic terminal that has been listening, unattended, since 1983 — 300 baud only, exactly as the scanlog warns; dial faster and the carrier won't train. It logs your handle in the visitors book and registers you as an event. That's the screenshot.
- **File areas, for real.** Every board has a file area backed by D1 (text inline) and R2 (dithered images). Upload `.txt`/`.md` in the line editor or an image the client dithers to 16-color CGA before it leaves your machine; the server verifies the PNG rather than re-dithering it. Downloads run a fake XMODEM progress bar at baud speed and spend a ratio credit — upload one to unlock three, refused in-fiction at zero. Three uploads a day.
- **The community layer can be moderated — on your terms.** AI moderation is off by default (`DIALER_MODERATION` unset = open: writes publish immediately, zero LLM calls). Flip the var to `live` and every post and upload passes an LLM check before it's visible: a rejection is refused in the sysop's voice, and if the seam is down the write is held hidden rather than published (never fail-open once live). `hold` is the kill switch — no LLM calls, every write queues hidden until you go live again. Live spend is hard-capped at `DIALER_MODERATION_DAILY_CAP` calls per day (default 300) on top of the per-caller limits. A nightly Workers cron re-audits held content (live mode only), hard-deletes what's condemned (R2 object first, then the row, then orphan R2 objects), trims the score tables, resets the daily budgets, and — when it cleaned anything — leaves a canon-voiced "took out the trash" note on the board.
- **`[W]ho's online`, `[C]hat`, and the clock.** The board's Durable Object now runs node chat (ephemeral, like a real node) alongside presence, and enforces the 45-minute daily connect-time budget: warnings at 10 and 1 minutes, and `TIME'S UP` drops carrier. Used minutes flush to D1 so the budget survives a redial.
- **The hunt.** Any `555-XXXX` you see on screen — canon or a real caller's post — is filed in the Phonebook as `?UNVERIFIED?`; dialing it in verifies it. The Autodialer sweeps a 100-number block of the exchange (one a night — the phone company notices), printing `VOICE / BUSY / NO ANSWER / CARRIER` and filing found carriers. There's a tiny door game (Grim Corridor) with a real server-side high-score table, a hidden Back Room reached by typing `WEATHER` at the menu, and `[Y]ell for sysop` answers in the sysop's voice.
- **Persistence and preferences.** Progress (handle, found numbers, verified systems, scanlogs, door score) lives in AppData `progress.json`, alongside a human-readable `PHONEBOOK.TXT` for anyone browsing in Finder. A new Preferences dialog sets default baud and phosphor tint (amber/green/white) and reaches the OS master volume/mute; the menu bar's Hang Up, Phonebook, and Autodialer reach the window through a module store. The whole single-player spine — the chain, LODESTONE, the door, the Back Room — works fully offline in LOCAL MODE.
- **Storage.** Five new D1 migrations seed the two new boards' canon and file areas, add `canon`/`pinned_rank` to `files`, and add the `meta` counter table; self-hosters run `wrangler d1 migrations apply dialer-db --remote` (0004–0008) with the deploy. Moderation (when switched to `live`) rides the existing site LLM key; no new secrets. The app flips from `coming-soon` to released — zero OS edits, entirely a manifest entry, its components, and its own `/api/dialer/*` routes.

---

The Dialer slice 2: live boards — real callers post next to the canon

- The Rusty Diskette's message boards are now a real, shared space. Claim a handle and password right on the board (period-correct interrogation, questionnaire included), read topics and threads served from D1, and post — new topics and replies — from an in-terminal line editor (`/S` saves, `/A` aborts). Canon posts are seeded rows in the same store, pinned and immutable, so authored fiction and real callers share one render path.
- Server side: `GET/POST /api/dialer/boards/[board]/topics` and `.../topics/[id]/posts`, a one-post-a-minute cooldown enforced per handle ("ONE POST A MINUTE. THE DRIVE IS OLD."), section validation against the locked board sections, and two D1 migrations — `0002` adds `topics.section`, a seed slug, and `pinned_rank` (the authored fiction order the pinned block lists in, online and LOCAL MODE alike), `0003` seeds The Rusty Diskette's canon (generated from the content module and locked by a snapshot test). Self-hosters: run `wrangler d1 migrations apply dialer-db --remote` with the deploy.
- Sessions persist in AppData `progress.json` — hang up, call back tomorrow, and the board greets you by name. LOCAL MODE (server unreachable or kill switch) still browses full canon as GUEST and refuses posting in-fiction; a trunk probe races the modem handshake so the answer is ready by `CONNECT`.
- You can always hang up, like it's 1987: `ALT-H` drops the line from anywhere in a call (it's on the new ProComm-style status bar), and the Hayes `+++` escape — guard time and all — works too, with `ATH`, `ATO`, and `AT` answered the way a Smartmodem would. Every trunk request now carries a 15-second deadline, so a line that stops answering degrades to LOCAL MODE instead of stranding the caller mid-screen.

---

Dialer trunk line: the first app-owned server side (ADR 0008)

- The deployed Worker now boots from a hand-written entry (`src/worker/index.ts`) that wraps the SvelteKit worker and adds Durable Object exports and a cron dispatch table — the registration points every future server-backed app plugs into.
- New Dialer backend foundation: D1 schema + reserved canon handles (`migrations/dialer/0001_init.sql`), handle/password registration (Turnstile-gated) and login with brute-force lockout at `/api/dialer/auth/*`, bearer sessions (hashed at rest, 30-day sliding), a per-board `DialerBoardNode` Durable Object (presence, caller counter, BUSY at 8 callers), and a nightly cron that resets daily budgets and prunes expired sessions.
- A kill switch (`DIALER_FORCE_LOCAL` secret) turns every `/api/dialer/*` route into a 503 without a deploy; clients degrade to LOCAL MODE.
- The Dialer appears in the Computer Store as a COMING SOON box; the app itself ships separately.
- New guardrail test: every `src/routes/api/` directory must be a manifest app id or an allowlisted OS route.

### Upgrade Notes

Self-hosters redeploying this version need new Cloudflare resources and one config change:

1. `wrangler d1 create dialer-db` — paste the returned id into `d1_databases[].database_id` in `wrangler.jsonc`.
2. Use `wrangler d1 migrations apply dialer-db --local` for development. The deployment workflow applies remote migrations.
3. `wrangler r2 bucket create dialer-files`.
4. The SvelteKit adapter now builds against `wrangler.adapter.jsonc`; deploys keep using `wrangler.jsonc`, whose `main` is `src/worker/index.ts`.
5. Full-stack local dev (Durable Objects + cron) is `pnpm build && wrangler dev --test-scheduled`; plain `pnpm dev` emulates KV, D1 and R2 but cannot host the board Durable Object.

---

Add the six-app concept exploration pack under `docs/apps-exploration/`

- Six new app concepts, each with a build-ready PRD and a self-contained interactive HTML demo: GlyphDraw (ANSI art studio), MicroTracker (chiptune tracker), The Dialer (fictional dial-up BBS universe), Pixel Pal (desktop pet), Turtle Garden (LOGO turtle art toy), and 1-Bit Booth (dithered photo booth).
- A browsable `index.html` so a reviewer can click through every demo from disk, no build or network needed.
- A system review (`review.md`) capturing the major gaps found before the six-app push: no shared audio layer, CDN font and archive.org dependencies, store-catalog/icon modularity leaks, inert AppContext seams, missing game-loop infrastructure, the mobile lockout, and silent disk-full failures.
- Four concepts revised after hands-on review of the demos, with each PRD updated to match:
  - The Dialer graduates from offline fiction to a hybrid: canon boards seeded into a real community layer (D1 + R2 + Durable Objects), with handle/password identity, upload/download ratios, daily time limits, who's-online chat, the Autodialer exchange sweeper, and the Back Room hidden area.
  - Turtle Garden makes the program the artifact: an editable program pane beside the canvas, spells that load their source for editing, an adjustable pixel-size control, and period-correct flat phosphor rendering by default (neon glow becomes opt-in).
  - 1-Bit Booth gains eight film stocks, auto-exposure (AGC), an INVERT toggle, and an old-computing-aesthetic guardrail in the spec.
  - MicroTracker gets the full effect column (arpeggio, pitch slides, channel volume) with per-sub-column hex editing, per-channel level knobs with a dedicated gain stage, a mute that silences ringing notes, variable pattern length (16-1024 rows), BPM 60-240, and a bundled-songs plan with a gitignored seam for personal song data.

---

Make the desktop usable on tablets

- Touch now covers every core desktop gesture: icons and Finder items open classic-Mac style (tap to select, tap again to open), a long-press opens the right-click menu on browsers that never send `contextmenu` for touch (iOS Safari), and dragging or resizing windows no longer loses the gesture to the browser's pan.
- The small-screen wall now judges coarse-pointer devices by the device, not the current orientation, so rotating a tablet to portrait no longer replaces a running session with the "open this on a laptop" page. Phones stay walled in both orientations — including landscape phones that used to slip past the old width-only check.
- With a menu open, tapping another menu on touch now switches to it instead of closing it.
- The wall copy now says a tablet works, landscape best.

### Changed

Derive the Computer Store catalog from app manifests and open the icon set

- App manifests carry an optional `store` block (aisle, publisher, tagline, box art, box copy); the store's `APPS`, `CATEGORIES`, and aisle membership derive from it. Adding a store app is one manifest entry — no second edit into `store-data.ts`.
- Apps can ship their own pixel icon via `iconSprite` (rows of palette chars) — no `PixelIcon` glyph edit needed. Unknown icon kinds now draw a generic fallback instead of rendering blank, and the six coming-soon games got distinct sprites.
- The Dock and My Shelf draw pixel icons instead of raw emoji strings; the emoji stays as a text fallback.
- Drift tests: a released non-system app must declare a `store` block or an explicit omission, and every icon must resolve to a known kind or a valid sprite. See ADR 0007.

---

Open the desktop sooner and protect Terminal HD, Dialer and chat

- Use Finder while TV listings load, skip startup, retry listings and stop late camera streams.
- Preserve unreadable disks, reject invalid backups, roll back failed saves and detect conflicting tabs. Refresh stale tabs before backup retries. Track body sizes in IndexedDB.
- Save Dialer logins after progress writes succeed, outside exports, and use short-lived socket tickets. Callers sign in again once because the server rejects tokens from old exports.
- Load Rust on demand for Dialer navigation, image conversion and backup compatibility. Dialer needs WebAssembly enabled. Node builds verify bundled modules. Only regeneration requires Rust and wasm-bindgen.
- Build on Node 26 LTS and pnpm 12 with updated Wrangler, SvelteKit and Workers tooling. Vite uses local KV, D1 and R2 bindings. Preview runs the packaged Worker locally.
- Protect chat budgets across timeouts, retries and incomplete usage reports. Limit incoming chat, Dialer and subscription JSON to 256 KiB. Rotate reminder links, limit retained history and preserve full character greetings.
- Keep recordings separate during rapid restarts. Fall back to the embedded player after a 10-second VCR lookup timeout. STOP then PLAY retries the lookup. Handle deep folders and alias chains without overflowing the stack. Reinstall clears legacy preferences too.
- Give queued recordings, notes and text documents distinct filenames. Keep numbering new notes after moving older ones to other folders.
- Merge to staging, prepare a release PR with `pnpm release --yes`, then push the version tag with `pnpm release:tag --yes` after merge. Disable direct production builds on main and provision the GitHub environments before cutover. The workflow deploys the ledger Worker, applies D1 migrations and deploys Terminal before publishing release notes.
- Verify Turnstile in both environments. Upload approval and credits commit together. Enforce board capacity across simultaneous joins and reject malformed PNG uploads. Moderation requires a working counter for live checks and defaults to hold, with images and long text requiring manual review.

### Fixed

Surface storage failures instead of losing state silently — the disk now says "disk full"

- A localStorage quota failure while saving preferences, window layout, or the disk manifest now raises a retro "Disk Full" dialog (once per session) with a shortcut to the Trash, instead of silently dropping the write.
- Terminal OS checks the browser's storage estimate on boot and after every new file lands on disk; crossing ~80% of the quota shows a one-time "Disk Almost Full" warning. Browsers that don't report an estimate are handled quietly.
- System Maintenance gains a Disk Capacity panel: a browser-storage gauge plus live Terminal HD numbers (files, folders, text bytes, clip/blob bytes, total).
- Camera: the clip limit is now honestly 30 seconds — the code allowed 60 while the About box promised 10. Camera also warns before saving a clip that would nearly fill the disk, offering Save Anyway or Discard.

---

Retro polish: Firefox scrollbars, idle work, design-system docs

- Firefox now gets ink-on-paper scrollbars via `scrollbar-color` instead of default OS bars.
- The OS clock pauses its 1-second tick while the tab is hidden and resyncs the moment you return.
- The TV Guide stops its auto-scroll animation loop entirely while paused instead of idling on requestAnimationFrame.
- `docs/writing-an-app.md` gains a "Look and feel" section covering the brand tokens, typography, spacing, motion, and the PixelIcon system.

---

Bundle all typefaces instead of loading them from Google Fonts

- VT323, Press Start 2P, Pixelify Sans, and Caveat now ship as self-hosted woff2 files under `/fonts/`, so the OS renders identically offline and no request leaves for `fonts.googleapis.com`.
- Dropped the Inter download entirely; nothing in the UI used it.

---

Computer Store aisle boxes shrink to fit the shelf

With six titles in an aisle the centered shelf row overflowed the store window on both sides, and the closeup's clipping made the outermost boxes unclickable — TV Guide in ENTERTAINMENT couldn't be picked up at the default window size. Boxes now scale down (like the counter and detail views already do) so every title on the shelf stays reachable.

### Security

Enforce exact LLM spend on the public chat endpoint behind a proof-of-human gate

- Add a Spend Ledger that makes every configured dollar ceiling exact: a request reserves its worst-case cost before streaming and reconciles to actual cost after, so concurrent requests can never overshoot a cap.
- Enforce the ceilings in a single global Durable Object (in the reminder Worker, reached over a required `SPEND_LEDGER` service binding); the chat route depends only on the `SpendLedger` port, with an in-memory adapter for development.
- Fail closed in production: if the spend authority is missing, misconfigured, or unreachable, requests are refused rather than allowed to spend.
- Reserve a full provider fallback plan up front, with cache-aware worst-case input pricing, so transient provider failover cannot create unreserved or cross-provider spend.
- Gate chat with Cloudflare Turnstile — verify a token on the first message of a session, then issue a 30-minute signed session token so later messages aren't re-challenged. The gate is config-activated (`PUBLIC_TURNSTILE_SITE_KEY` + the `TURNSTILE_SECRET` Pages secret), fails open when unconfigured, and distinguishes invalid tokens from verifier outages.
- Show a graceful in-voice "off the air" message when a daily or monthly ceiling is hit, instead of a raw error.
- Emit structured observability events for every ledger decision (reserve, commit, refund, expire, deny).
- Retire the superseded KV monthly-spend counters; the per-IP rate throttle and the model pricing table are unchanged.

---

Harden bundled parody content and dependency advisories before public release

- Replace bundled bot photo placeholders with original generated pixel-art SVG avatars and render them in chat windows.
- Add fan-project disclaimers and contributor/security guidance for bundled parody content.
- Update the agent dependency stack and patched transitive overrides so the dependency audit reports no known vulnerabilities.

---

Close a chat spend-cap bypass and repair reminder email links

- Keep reading the provider stream after a client disconnects, so a hung-up request settles to its actual cost instead of counting as $0 against the spend ceilings.
- Point the reminder Worker's confirm link and catalog fetch at `terminal.bli.net`; `bli.net` no longer serves the app, so new subscribers could not confirm and reminder runs could not load the schedule.

### Upgrade Notes

Move the deploy from Cloudflare Pages to Cloudflare Workers

- The site now ships as a Worker with static assets (`main` + `assets` in `wrangler.jsonc`) instead of a Pages project. This is the ADR 0008 prerequisite: a Workers deploy can export Durable Object classes and run cron triggers, which upcoming apps need.
- Self-hosters redeploying from this version:
  - Configure the staging and production environments in GitHub Actions. Deploy production by pushing the reviewed release tag.
  - Bind KV in `wrangler.jsonc` — dashboard-only bindings are dropped by `wrangler deploy`. Create one with `wrangler kv namespace create KV` and put its id in `kv_namespaces`.
  - Re-set secrets on the Worker with `wrangler secret put` (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `TURNSTILE_SECRET` as applicable); Pages-scoped secrets do not carry over.
  - Move any custom domain from the Pages project to the Worker, then delete the Pages project.
  - Branch previews now come from Workers preview URLs (`preview_urls` is enabled) rather than `*.pages.dev` branch aliases.

## 1.0.0 - 2026-06-03

### Added

**Establish the Terminal baseline release**

- Browser-resident TerminalOS desktop with Finder, Dock, menu bar, window manager, app host, Computer Store, and Terminal HD.
- Manifest-driven app registration for system and store apps, including app metadata, windows, menus, About panels, and document handlers.
- Local browser persistence using localStorage for the filesystem manifest/preferences and IndexedDB for blob-backed file bodies.
- Backup/restore, document routing, and app/add-on architecture documentation.
