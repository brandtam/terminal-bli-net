---
type: minor
category: Changed
---

Open the desktop sooner and protect Terminal HD, Dialer and chat

- Use Finder while TV listings load, skip startup, retry listings and stop late camera streams.
- Preserve unreadable disks, reject invalid backups, roll back failed saves and detect conflicting tabs. Track body sizes in IndexedDB.
- Keep Dialer sessions on the local disk outside exports and use short-lived socket tickets. Callers sign in again once because the server rejects tokens from old exports.
- Load Rust on demand for Dialer navigation, image conversion and backup compatibility. Dialer needs WebAssembly enabled. Node builds verify bundled modules. Only regeneration requires Rust and wasm-bindgen.
- Build on Node 26 LTS and pnpm 12 with updated Wrangler, SvelteKit and Workers tooling. Preview runs the packaged Worker locally.
- Protect chat budgets across timeouts and retries, rotate reminder links and limit retained history.
- Require production Turnstile and apply Dialer migrations 0009 and 0010. Upload approval and credits commit together. Moderation defaults to hold, with images and long text requiring manual review.
