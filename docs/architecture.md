# BankFlow Architecture

Status: Approved for Milestone 1
Last updated: 2026-12-21

## 1. Purpose and scope

BankFlow is a banking microservices application. Milestone 1 builds the two services
that every later feature depends on: **Accounts** (who owns an account and what state it
is in) and **Ledger** (where the money is recorded).

### In scope (Milestone 1)

- Account creation, lookup, and lifecycle transitions (active, frozen, closed).
- Double-entry ledger with immutable journal entries and postings.
- Account balance and posting history queries.
- Event-driven integration between Accounts and Ledger through RabbitMQ.
- Local Docker Compose environment running both services, two Postgres databases, and
  RabbitMQ.
- Jest + Supertest test coverage for HTTP and integration behavior.

### Out of scope (deferred)

- Customer onboarding, authentication, and authorization. Accounts carry an opaque
  `ownerRef` string until a Customer & Auth service exists.
- Transfers, payments, deposits, and withdrawals. Milestone 1 exposes journal-entry
  posting as the primitive those features will build on.
- Notifications and fraud checks. The Ledger already publishes
  `ledger.journal_entry.posted.v1` so consumers can be added without schema changes.
- Multi-currency conversion. Each account has one currency; cross-currency entries are
  rejected.
- High availability, Kubernetes deployment, and production hardening.

## 2. Technology choices

| Concern            | Choice                                                                  |
| ------------------ | ----------------------------------------------------------------------- |
| Language / runtime | TypeScript. Bun for installs and scripts; Node.js runtime for services. |
| Framework          | NestJS                                                                  |
| Monorepo           | Nx with Bun workspaces. Every service builds and deploys independently. |
| Database           | PostgreSQL 17, one database per service                                 |
| ORM / migrations   | Drizzle ORM (`drizzle-orm/node-postgres`, `pg` driver) + drizzle-kit    |
| Messaging          | RabbitMQ (topic exchange, durable queues, dead-letter queue)            |
| Local environment  | Docker Compose                                                          |
| Testing            | Jest + Supertest; integration tests against real Postgres and RabbitMQ  |
| Validation         | zod at HTTP boundaries; shared contract schemas                         |
| Logging            | Structured JSON logs with correlation IDs                               |

Bun is not the service runtime. Drizzle therefore uses the Node `pg` driver rather than
its Bun SQL driver.

## 3. System overview

```
               HTTP clients (curl, tests, future gateway)
                     |                       |
                     v                       v
            +-----------------+     +-----------------+
            | accounts-service|     | ledger-service  |
            |   :3001         |     |   :3002         |
            +--------+--------+     +--------+--------+
                     |                       ^
                     | writes outbox         | consumes account events
                     v                       |
            +-----------------+     +--------+--------+
            |  RabbitMQ       |     |  RabbitMQ       |
            |  bankflow.events|---->|  queues         |
            +--------+--------+     +-----------------+
                     ^
                     | relay publishes
            +--------+--------+     +-----------------+
            | accounts-db     |     | ledger-db       |
            | (Postgres)      |     | (Postgres)      |
            +-----------------+     +-----------------+
```

Each service owns exactly one database and no service reads another service's tables.
The only runtime coupling is through HTTP APIs and RabbitMQ events. Compile-time
coupling is limited to shared libraries described in section 9.

## 4. Domain model

### 4.1 Accounts service

An **Account** is a record that an owner holds an account of a given type and currency.
It does not hold money; the Ledger does.

Fields:

| Field           | Type      | Notes                                                   |
| --------------- | --------- | ------------------------------------------------------- |
| `id`            | uuid      | Primary key                                             |
| `accountNumber` | string    | Unique, generated on creation                           |
| `ownerRef`      | string    | Opaque reference to a future customer record            |
| `type`          | enum      | `CHECKING` or `SAVINGS`                                 |
| `currency`      | char(3)   | ISO 4217 code, uppercase                                |
| `status`        | enum      | `ACTIVE`, `FROZEN`, `CLOSED`                            |
| `version`       | integer   | Incremented on every state change; used for event order |
| `createdAt`     | timestamp |                                                         |
| `updatedAt`     | timestamp |                                                         |

Status transitions:

```
ACTIVE  -> FROZEN
ACTIVE  -> CLOSED
FROZEN  -> ACTIVE
FROZEN  -> CLOSED
CLOSED  -> (terminal)
```

Any other transition is rejected with a conflict error. Status changes and account
creation happen in one database transaction that also writes the outbox row, so a
committed state change always has a corresponding event queued for publishing.

### 4.2 Ledger service

The Ledger is a standard **double-entry** book. Money is never modified; it is moved by
appending entries.

Entities:

- **LedgerAccount** — a ledger-side account that money can be posted to.
  - `id` (uuid)
  - `externalAccountId` — the Accounts service account id this mirrors, unique and
    nullable. System accounts have no external account.
  - `type` — `ASSET`, `LIABILITY`, `EQUITY`, `INCOME`, or `EXPENSE`.
  - `currency` (char(3))
  - `status` — `ACTIVE` or `CLOSED`, projected from the Accounts service.
  - `aggregateVersion` — last applied Accounts account version; older events are
    ignored.
- **JournalEntry** — one balanced movement of money.
  - `id` (uuid)
  - `idempotencyKey` — unique; repeated requests with the same key return the original
    entry.
  - `description`
  - `occurredAt`, `createdAt`
- **Posting** — one leg of a journal entry.
  - `id` (uuid)
  - `journalEntryId` (FK)
  - `ledgerAccountId` (FK)
  - `direction` — `DEBIT` or `CREDIT`
  - `amount` — integer minor units (for example, 1050 = 10.50), strictly greater than 0
  - `currency` — must equal the ledger account currency

Customer deposit accounts are `LIABILITY` accounts because the bank owes the customer
the balance. Their normal balance is therefore credit-normal.

#### Invariants

1. **Positive amounts only.** `amount > 0`. Debts are represented by direction, never by
   a negative amount.
2. **One currency per entry.** Every posting in a journal entry uses the entry's
   currency, and every ledger account in the entry must have that currency.
3. **Balanced entries.** For each journal entry, `sum(debits) == sum(credits)` in minor
   units. An entry with no postings or with only one side is rejected.
4. **Immutable history.** Journal entries and postings are append-only. There is no
   update or delete path. A mistake is corrected by posting a reversing entry that
   swaps the debits and credits.
5. **Defense in depth.** The service checks invariants in a transaction. The database
   also enforces them: `CHECK (amount > 0)`, uniqueness on idempotency keys, and a
   deferred constraint trigger that verifies the entry balances before commit.
6. **Serialized account updates.** Posting locks the affected `ledger_accounts` rows
   with `SELECT ... FOR UPDATE` inside the transaction so concurrent postings cannot
   interleave balance checks.

#### Balance

The balance of a ledger account is derived from its postings:

- Debit-normal accounts (`ASSET`, `EXPENSE`): `sum(debits) - sum(credits)`
- Credit-normal accounts (`LIABILITY`, `EQUITY`, `INCOME`): `sum(credits) - sum(debits)`

For Milestone 1 the balance is computed with an aggregate query over an index on
`postings(ledger_account_id)`. A materialized balance table is a later optimization and
must remain derivable from postings.

## 5. API contracts

All errors use one envelope:

```json
{
  "code": "ACCOUNT_NOT_FOUND",
  "message": "Account does not exist",
  "details": {},
  "correlationId": "..."
}
```

### 5.1 Accounts service (port 3001)

| Method | Path                     | Description                                           |
| ------ | ------------------------ | ----------------------------------------------------- |
| POST   | `/accounts`              | Create an account. Requires `Idempotency-Key` header. |
| GET    | `/accounts/:id`          | Fetch one account.                                    |
| GET    | `/accounts?ownerRef=...` | List accounts for an owner reference.                 |
| POST   | `/accounts/:id/status`   | Apply a status transition (`{ "status": "..." }`).    |

`POST /accounts` request body: `{ "ownerRef": "...", "type": "CHECKING", "currency": "USD" }`.

### 5.2 Ledger service (port 3002)

| Method | Path                            | Description                                            |
| ------ | ------------------------------- | ------------------------------------------------------ |
| POST   | `/journal-entries`              | Post a balanced entry. Requires `Idempotency-Key`.     |
| GET    | `/journal-entries/:id`          | Fetch an entry with its postings.                      |
| GET    | `/ledger-accounts/:id/balance`  | Derived balance for a ledger account.                  |
| GET    | `/ledger-accounts/:id/postings` | Cursor-paginated posting history for a ledger account. |

`POST /journal-entries` request body:

```json
{
  "description": "Initial funding",
  "postings": [
    { "ledgerAccountId": "...", "direction": "DEBIT", "amount": 10000 },
    { "ledgerAccountId": "...", "direction": "CREDIT", "amount": 10000 }
  ]
}
```

Posting checks, in order: request shape, idempotency key reuse, balanced entry, all
ledger accounts exist, all accounts are active, currencies match, and the row locks
succeed.

## 6. Events and messaging

### 6.1 Transactional outbox

A service never publishes to RabbitMQ directly while handling a request. Instead, in
the same database transaction as the state change, it inserts a row into its
`outbox_events` table. A relay process in the same service polls unpublished rows,
publishes them to RabbitMQ, and marks them published.

This guarantees that a committed state change is eventually announced, and that no
event is announced for a transaction that rolled back. Delivery is **at least once**:
a crash between publishing and marking the row causes a duplicate publish, which
consumers must tolerate.

### 6.2 Event envelope

Every event shares the same envelope so consumers can deduplicate and order messages:

```json
{
  "eventId": "uuid",
  "eventType": "accounts.account.opened",
  "version": 1,
  "producer": "accounts-service",
  "aggregateType": "account",
  "aggregateId": "uuid",
  "aggregateVersion": 1,
  "occurredAt": "2026-12-21T10:00:00.000Z",
  "correlationId": "uuid",
  "causationId": "uuid-or-null",
  "payload": {}
}
```

- `eventId` is the deduplication key. It is also the AMQP `messageId`.
- `aggregateVersion` increases on every change to an aggregate. Consumers ignore events
  whose version is not greater than the version they have stored, which protects
  against out-of-order redelivery.
- `correlationId` follows a request from HTTP into the event and any resulting events.

### 6.3 Events published in Milestone 1

| Event                                | Producer         | Payload                                                      |
| ------------------------------------ | ---------------- | ------------------------------------------------------------ |
| `accounts.account.opened.v1`         | accounts-service | `accountId`, `accountNumber`, `ownerRef`, `type`, `currency` |
| `accounts.account.status_changed.v1` | accounts-service | `accountId`, `previousStatus`, `status`                      |
| `ledger.journal_entry.posted.v1`     | ledger-service   | `journalEntryId`, `description`, `postings` summary          |

### 6.4 RabbitMQ topology

- Exchange: `bankflow.events`, type `topic`, durable.
- Routing key: `<producer>.<aggregate>.<event>.v<version>`, for example
  `accounts.account.opened.v1`.
- One durable queue per consuming service, for example `ledger-service.account-events`,
  bound to the routing keys it cares about.
- Each queue has a dead-letter exchange and queue. A consumer retries a bounded number
  of times; a message that still fails is dead-lettered with its failure reason so it
  can be inspected and replayed.
- Publisher confirms are enabled. The relay does not mark an outbox row published
  until the broker confirms it.
- Consumers use manual acknowledgement and publish acknowledgements only after the
  database transaction commits.

### 6.5 Idempotent consumers

A consumer processes an event and records its side effect in one database transaction,
including an insert into `processed_events(consumer, event_id)`. A duplicate delivery
hits the unique constraint, the transaction is skipped, and the message is
acknowledged. The consumer name is part of the key so each service deduplicates
independently.

### 6.6 Ledger projection of accounts

When the Ledger receives `accounts.account.opened.v1`, it creates a `LIABILITY`
ledger account linked by `externalAccountId`. When it receives
`accounts.account.status_changed.v1`, it updates the projected status if the event's
`aggregateVersion` is newer than the stored one.

This projection is eventually consistent. Until the event is consumed, the Ledger
does not know the new account exists, so posting to it fails with
`LEDGER_ACCOUNT_NOT_FOUND`. Clients may retry after a short delay. For status
changes, there is a brief window where the Ledger still sees the previous status.
Milestone 1 accepts this in exchange for decoupling. If strict synchronous
validation is required later, the Ledger can add a read-through call to the Accounts
service before committing an entry; the projection stays in place either way.

## 7. Data consistency and failure handling

- **State + event atomicity** comes from writing state and the outbox row in one
  transaction.
- **Money correctness** comes from database constraints, append-only postings, and
  serialized updates per ledger account.
- **Duplicate requests** are resolved by `Idempotency-Key`. The key, a hash of the
  request body, and the stored response live in an `idempotency_keys` table. Reusing a
  key with a different body is rejected with `IDEMPOTENCY_KEY_CONFLICT`; reusing it with
  the same body returns the original response.
- **Broker outage**: the API keeps working because it only writes to the outbox. The
  relay publishes when RabbitMQ returns. Outbox rows are never dropped.
- **Consumer failure**: retries with backoff, then dead-letter. Dead-lettered messages
  are visible in the RabbitMQ management UI and can be replayed once the bug is fixed.
- **Timestamp and ordering**: all timestamps are UTC. `aggregateVersion` guards
  ordering within an aggregate.

## 8. Local infrastructure (Docker Compose)

`infra/docker-compose.yml` defines:

| Service            | Image / build                  | Notes                                                   |
| ------------------ | ------------------------------ | ------------------------------------------------------- |
| `accounts-db`      | `postgres:17-alpine`           | Database `bankflow_accounts`, named volume, healthcheck |
| `ledger-db`        | `postgres:17-alpine`           | Database `bankflow_ledger`, named volume, healthcheck   |
| `rabbitmq`         | `rabbitmq:4-management-alpine` | Management UI on 15672, healthcheck                     |
| `accounts-service` | built from its Dockerfile      | Runs migrations, then starts on 3001                    |
| `ledger-service`   | built from its Dockerfile      | Runs migrations, then starts on 3002                    |

Both service containers depend on the healthy state of the databases and RabbitMQ.
Configuration comes from environment variables documented in `.env.example`; real
secrets stay in an untracked `.env`.

Each service exposes `/health/live` (process is running) and `/health/ready` (database
and RabbitMQ are reachable). Services shut down gracefully, finishing in-flight work
and closing connections.

## 9. Repository layout, build, and deployment

```
bankflow-ai/
  nx.json
  package.json            # Bun workspaces: apps/*, libs/*
  tsconfig.base.json
  bun.lock
  apps/
    accounts-service/
      project.json
      Dockerfile
      drizzle/            # numbered SQL migrations
      src/
    ledger-service/
      project.json
      Dockerfile
      drizzle/
      src/
  libs/
    contracts/            # event schemas, DTO schemas, error codes, API types
    messaging/            # outbox writer and relay, RabbitMQ topology, dedupe helper
    platform/             # env validation, logging, health, correlation IDs, error filter
  infra/
    docker-compose.yml
    .env.example
  docs/
    architecture.md
```

### Independent build and deployment

- Each service has its own Nx `build`, `test`, `lint`, and `migrate` targets.
- Each service has its own multi-stage Dockerfile. The build stage uses Bun to install
  dependencies and run the Nx build for that app only. The runtime stage is
  `node:24-alpine` and contains that service's compiled output and production
  dependencies.
- Shared libraries are internal workspace packages consumed at build time. They are
  compiled into, or installed alongside, each service's own artifact. No shared code
  runs as a separate deployment, and no service imports another service's source.
- Nx project tags and `@nx/enforce-module-boundaries` enforce the dependency rules:
  apps may import libs, libs may not import apps, and no app may import another app.

### Migrations

Each service owns its schema and migrations. Migrations are SQL files managed by
drizzle-kit, including custom SQL for triggers and constraints. Running migrations is
an explicit step that executes before the service starts, not something a request path
triggers.

## 10. Testing strategy

| Level       | Tooling                    | What it covers                                                                                      |
| ----------- | -------------------------- | --------------------------------------------------------------------------------------------------- |
| Unit        | Jest                       | Domain rules: status transitions, entry balancing, balance math, envelope validation                |
| HTTP / API  | Jest + Supertest           | Endpoints, validation, error envelope, idempotency behavior                                         |
| Integration | Jest + Supertest           | Real Postgres and RabbitMQ: outbox relay, consumer dedupe, projection, dead-lettering               |
| End-to-end  | Jest + Supertest + Compose | Account created through Accounts appears in Ledger projection; posting succeeds; balance is correct |

Integration tests use a real Postgres database and a real RabbitMQ broker, never
mocks, because the invariants and delivery behavior are the point of the system.
Tests create isolated data and clean up after themselves.

## 11. Observability

- Structured JSON logs including `service`, `correlationId`, and identifiers.
- Each HTTP request accepts or generates a correlation ID, returns it in the response
  header, and propagates it into outbox events and downstream logs.
- Health endpoints separate liveness from readiness.
- The RabbitMQ management UI provides queue depth, consumer status, and dead-letter
  inspection locally.

## 12. Security notes for Milestone 1

Milestone 1 has no authentication or authorization. It is a local development system
and must not hold real customer data. No secrets are committed; `.env.example` documents
required variables without values. Inputs are validated at the HTTP boundary and all
queries use parameterized access through Drizzle.

## 13. Deferred decisions

- How customer accounts are funded (system accounts and initial deposits) — Milestone 2.
- Transfer/saga orchestration and holds — Milestone 2.
- Auth, roles, and customer identity — Milestone 2.
- Materialized balances and snapshotting — when posting volume justifies it.
- Kubernetes manifests, CI pipeline, and environment promotion — after Milestone 1.

## 14. Decision log

| Decision                  | Choice                                       | Reason                                                                  |
| ------------------------- | -------------------------------------------- | ----------------------------------------------------------------------- |
| Monorepo tooling          | Nx + Bun workspaces, Node runtime            | Fast installs and task orchestration; Node for NestJS compatibility     |
| Data access               | Drizzle ORM with `pg`                        | Typed queries and SQL-first migrations without ORM magic; works on Node |
| Data ownership            | Database per service                         | No cross-service table access; services evolve independently            |
| Integration               | Transactional outbox + RabbitMQ              | Reliable at-least-once delivery without distributed transactions        |
| Money representation      | Integer minor units                          | Avoids floating-point errors                                            |
| Ledger model              | Double-entry, append-only                    | Auditability and correctness; corrections via reversing entries         |
| Account state propagation | Async projection, versioned                  | Decouples services; trade-off documented in section 6.6                 |
| Testing                   | Jest + Supertest against real infrastructure | Framework-native HTTP testing and behavior that matches production      |
