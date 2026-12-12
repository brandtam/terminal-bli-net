# Exact spend enforcement via a Durable Object ledger

The public chat endpoint enforces every dollar ceiling through a single
authoritative Spend Ledger that reserves worst-case cost before a call and
uses reported usage when available. The guarantee depends on configured prices
and token bounds covering every provider attempt.

## Context

The chat endpoint spends real LLM money on behalf of anonymous visitors. Spend
and rate limits were tracked in Cloudflare KV with read-modify-write counters
(`src/lib/server/spend.ts`). KV has no atomic increment and is eventually
consistent, which produces two failures for a money ceiling:

1. **Lost updates.** Concurrent requests read the same counter and overwrite
   each other, so recorded spend _undercounts_ real spend.
2. **Stale reads under burst.** A flood of requests within KV's propagation
   window all read a pre-cap value and all pass the gate.

The gate also recorded cost _after_ the stream finished, so N requests could
pass the check before any of them recorded — overshoot independent of the KV
weakness above. And `isProviderOverBudget` returned "available" when KV was
missing, i.e. it failed _open_: an infrastructure problem removed the cap.

The owner's requirement is explicit: the cap must be **exact**, not "probably
fine." A fuzzy guarantee was rejected. At the same time, this codebase is meant
to read as a reference example, so the design is held to a principal-engineer
bar: a clean seam, real tests on the invariant, and observability.

At the time of this decision, the site used Cloudflare Pages and relied on a
separate Worker to host `ReminderAgent`. [ADR 0008](0008-app-owned-api-routes.md)
moved the site to Workers. The ledger and reminder agent still share the
companion Worker.

Alternatives considered:

- **Keep KV, add a global daily backstop.** Cheaper, no new infrastructure, and
  with a Turnstile Gate in front the realistic overshoot is a few dollars. But
  the ceiling stays approximate (±a few dollars), which the owner explicitly
  rejected.
- **Per-IP sharded counters in many DO instances.** Scales better, but per-IP
  shards cannot enforce a single _global_ dollar ceiling without cross-shard
  aggregation — the opposite of what an exact global cap needs.
- **Single global DO counter (chosen).** Exact and simple, at the cost of a
  global serialization point.

## Decision

Introduce a **Spend Ledger** as the single authority for every dollar ceiling,
behind one port with two adapters.

**Port.** `SpendLedger` exposes `reserve`, `reconcile`, `release`, and
`status`. The chat route depends only on this interface.

**Adapters.**

- **`DurableObjectSpendLedger`** (production) — backed by one global Durable
  Object instance living in the existing `terminal-reminder-agent` Worker,
  reached from the web Worker via `SPEND_LEDGER.fetch()`. Its single-instance
  serialization is what makes counts exact.
- **`InMemorySpendLedger`** (isolated development and tests) — see the binding rules below.

**Reserve-then-reconcile.** On admission the ledger debits the request's
worst-case cost (derived from conservative input tokens, `maxTokens`, cache-aware
input rates, and the model's output price) as a **Reservation**. If the route is
willing to fail over across providers, the reserve call creates one Reservation
per fallback candidate that also fits the daily and monthly ceilings; the route
streams only those reserved providers. When the stream finishes,
**Reconciliation** swaps each used estimate for actual cost and releases unused
fallback holds. Ceilings therefore reflect money _committed_, not only money
_spent_, which closes the check-before/record-after gap. The design deliberately
errs safe: when reservations fill a ceiling, requests are refused or fallbacks
are omitted even if actual spend would have fit. This protects the caps only while pricing and token bounds cover actual costs.

**Streaming and fallback.** Both adapters select the core's commit policy for
every reservation, including holds restored from the existing `ledger` snapshot.
The core's refund policy is only for provisional holds with no provider work.
Before dispatch the stream records each attempted provider. SDK retries are
disabled so each attempt uses its own reserved budget. The route keeps draining
via `waitUntil` after disconnect. It releases only unattempted fallbacks and
charges the full hold if an attempt ends without reliable final usage, even if
the provider may have rejected it for free. Anthropic error and end share one
terminal action.

**Lost settlements.** After the initial 60 seconds a hold still counts against
both caps. A ten-minute grace period allows delayed usage to replace the
estimate. On the next admission after grace, the ledger folds unresolved holds
into committed totals at full value to limit snapshot growth. A lost release can
therefore reduce available budget for the rest of the billing period. This is
internal accounting and does not determine the provider's invoice.

**Replay and UTC rollover.** The live reservation ID authorizes one settlement
or release. The DO persists its removal with the totals in one snapshot. Unknown
or consumed IDs are ignored, including after eviction and compaction. A delayed
settlement uses the original provider and UTC buckets. The latest daily bucket
marks the admission date so out-of-order calls cannot erase newer totals or
reopen a closed budget. No storage migration or second authority is required.
Deploy the ledger Worker first so the chat route can rely on these semantics.

**Runtime choice.** Keep the Worker in TypeScript. A local Node 22 Vitest probe
ran 60,000 sequential two-provider admissions with one reconciliation, one
release and three core snapshots per request in 294 ms (about 5 microseconds
per cycle). This excludes RPC, persistent storage, network and concurrent
backlogs. Each cycle still needs three durable writes and provider streaming
regardless of the arithmetic language. The workerd regression exercises real
storage and two evictions. Profile those boundaries and snapshot size under
load before considering a Rust/WASM core. The probe gives no production latency
estimate or Rust speed comparison.

**Scope split.** The ledger owns all _dollar_ ceilings — the global Daily
Circuit Breaker and the per-provider Monthly Provider Cap — exactly. Its daily
request backstop counts every ledger-adjudicated chat attempt, including
over-budget refusals, so a valid session cannot hammer the global Durable Object
for free after a dollar cap trips. The per-IP _rate_ throttle remains in KV: it
is a fairness control, not a money guarantee, and approximate counting there is
acceptable. Chat and subscription counters derive the UTC hour key and TTL
from one timestamp, with a 60-second floor. The next hour uses a new key.

**Fail closed.** [The factory](../../src/lib/server/spend-ledger/factory.ts)
always uses a configured service binding. An unreachable binding denies new
spend. A missing binding permits an in-memory ledger only in development or
tests with `SPEND_LEDGER_REQUIRED` unset or different from `true`. The web
Worker sets it to `true`, so local chat with the checked-in configuration
also needs the companion Worker.

**Turnstile.** Before consulting the ledger, the production chat route
requires a verified challenge or a valid signed chat session token. A token
lasts 30 minutes and can cover multiple requests. Each request still needs
its own budget decision.

## Consequences

- Concurrent admissions count outstanding holds, even when usage arrives late.
  Provider invoices remain external to the ledger.
- A single global DO instance serializes every chat request through the companion Worker.
  At hobby traffic this is invisible; it would become a throughput bottleneck at
  serious scale, at which point the ledger would shard (e.g. time-bucketed
  instances) — a known, deferred evolution.
- The chat route gains a hard dependency on the ledger Worker. That dependency is
  the reason fail-closed and Reservation expiry are part of this decision, not
  afterthoughts.
- The `SpendLedger` port makes the money authority swappable and unit-testable
  without Workers. The load-bearing invariant — concurrent requests can never
  push committed spend past a ceiling — is covered by concurrency tests against
  the in-memory adapter, plus a Workers-pool test for the DO adapter.
- The ledger emits structured reserve/commit/refund/deny events so the cap can be
  observed working in production.
- Within chat accounting, KV handles the per-IP rate throttle only. The old `spend.ts` dollar logic
  is superseded by the ledger; its pricing table (`MODEL_PRICING_USD_PER_MILLION`)
  is retained and reused for worst-case and actual cost.
