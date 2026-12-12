# Terminal OS glossary

See the [architecture map](docs/terminalos-architecture.md) for code paths and the [decision records](docs/adr/) for design tradeoffs.

## Desktop and storage

- **App manifest** — a declaration in `MANIFESTS` that supplies identity, launch behavior, windows, menus, icon and optional Computer Store listing.
- **Ownership** — a store app is on My Shelf. **Installation** means Terminal HD contains its app file. A user can own an app without installing it.
- **Window ID** — the address of a window. An exact ID can open one shared window. A prefix such as `player:` carries an argument such as a file ID.
- **Disk manifest** — the localStorage record of Terminal HD's volume and nodes. Blob bodies live in IndexedDB.
- **Backup** — a portable image of Terminal HD that can include preferences and conversations. A restored disk gets a new local scope. Dialer logins and chat verification tokens are device-local.

## Cost control

These terms describe the [public chat endpoint](src/routes/api/chat/+server.ts). Dialer moderation has its own review limit. See [ADR 0005](docs/adr/0005-exact-spend-enforcement.md) for accounting assumptions.

- **Spend Ledger** — the authority for chat spending. A single Durable Object per deployment serializes admissions and settlements. KV provides a separate approximate per-IP throttle.
- **Reservation** — a hold for one provider's estimated worst-case cost. An admitted request can reserve several providers for fallback. Every hold counts against both daily and monthly headroom.
- **Reconciliation** — settling a live hold once against the original provider and UTC buckets. The route releases unattempted fallbacks and charges attempted calls at full reservation value when reliable usage is missing. A 60-second hold retains its budget through a ten-minute settlement grace period. A later admission commits unresolved holds at full value.
- **Daily Circuit Breaker** — shared dollar and request ceilings for a UTC day. The request counter includes ledger refusals for insufficient dollar headroom.
- **Monthly Provider Cap** — the dollar ceiling for one provider in a UTC month. A candidate that cannot fit is skipped. If no candidate fits, the request is denied.
- **Turnstile Gate** — chat accepts a verified challenge or a valid signed chat session token. The token lasts 30 minutes. This check alone does not grant budget.
- **Fail Closed** — production denies chat spend when the ledger is missing or unreachable. The [factory](src/lib/server/spend-ledger/factory.ts) permits an in-memory substitute only in development or tests when the binding is absent and `SPEND_LEDGER_REQUIRED` is not `true`. The checked-in web Worker configuration requires the binding.
