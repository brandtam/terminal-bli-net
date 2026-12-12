---
type: minor
category: Changed
---

Open the desktop sooner and protect Terminal HD, Dialer and chat

- Use Finder while TV listings load, skip startup, retry listings and stop late camera streams.
- Preserve unreadable disks, reject invalid backups, roll back failed saves and detect conflicting tabs. Refresh stale tabs before backup retries. Track body sizes in IndexedDB.
- Save Dialer logins after progress writes succeed, outside exports, and use short-lived socket tickets. Callers sign in again once because the server rejects tokens from old exports.
- Load Rust on demand for Dialer navigation, image conversion and backup compatibility. Dialer needs WebAssembly enabled. Node builds verify bundled modules. Only regeneration requires Rust and wasm-bindgen.
- Build on Node 26 LTS and pnpm 12 with updated Wrangler, SvelteKit and Workers tooling. Vite uses local KV, D1 and R2 bindings. Preview runs the packaged Worker locally.
- Protect chat budgets across timeouts and retries, rotate reminder links and limit retained history.
- Merge to staging, prepare a release PR with `pnpm release --yes`, then push the version tag with `pnpm release:tag --yes` after merge. Disable direct production builds on main and provision the GitHub environments before cutover. The workflow deploys the ledger Worker, applies D1 migrations and deploys Terminal before publishing release notes.
- Verify Turnstile in both environments. Upload approval and credits commit together. Moderation defaults to hold, with images and long text requiring manual review.
